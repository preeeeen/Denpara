// ======================================================
// src/updater.js —— Denpara 在线更新
//   1. 查询 GitHub 分支，只挑选版本号严格高于当前版本的分支（取最高版本）
//   2. 下载并安全解压该分支源码，校验 package / 代码语法
//   3. 把旧版本的敏感信息完整复制到新版本（配置 / data / 个人化文件 / 自定义模型模块）
//   4. 备份旧程序文件后原子覆盖程序（保留运行数据），由面板服务器负责重启
// 说明：本模块不依赖任何 npm 包，也没有外部命令行工具依赖。
// ======================================================
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const DEFAULT_REPO = 'preeeeen/Denpara';
const DEFAULT_API_BASE = 'https://api.github.com';
const DEFAULT_RAW_BASE = 'https://raw.githubusercontent.com';
const DEFAULT_ARCHIVE_BASE = 'https://codeload.github.com';
const UPDATE_DIR_NAME = 'updates';
const MAX_ARCHIVE_BYTES = 200 * 1024 * 1024;
const MAX_EXTRACTED_BYTES = 600 * 1024 * 1024;
const MAX_EXTRACTED_FILES = 6000;
const BACKUP_KEEP = 3;
const MAX_UPDATE_NOTES_CHARS = 12000;

// ---------------- 版本号比较（SemVer） ----------------

/** 解析版本号：支持 1.2.3 / v1.2.3 / 1.2.4.3 / 1.2.4.3-rc.1（忽略 +build 元数据），非法返回 null */
function parseSemver(v) {
    const m = String(v == null ? '' : v).trim().match(/^v?(\d+(?:\.\d+){2,})(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$/i);
    if (!m) return null;
    const parts = m[1].split('.').map(Number);
    if (parts.some(n => !Number.isSafeInteger(n))) return null;
    return {
        major: parts[0],
        minor: parts[1],
        patch: parts[2],
        parts,
        prerelease: m[2] ? m[2].split('.') : []
    };
}

/** 规范化成 x.y.z[.N…][-pre]；非法返回空字符串 */
function normalizeVersion(v) {
    const p = parseSemver(v);
    if (!p) return '';
    return p.parts.join('.') + (p.prerelease.length ? '-' + p.prerelease.join('.') : '');
}

/** 比较两个 SemVer：a>b 返回 1，a<b 返回 -1，相等返回 0；非法版本视为最小 */
function compareVersions(a, b) {
    const pa = parseSemver(a), pb = parseSemver(b);
    if (!pa && !pb) return 0;
    if (!pa) return -1;
    if (!pb) return 1;
    // 至少三段；四段修订号（如 1.2.4.3）按数字逐段比较，缺少的尾段按 0 处理（1.2.4.3 > 1.2.4）
    const n = Math.max(pa.parts.length, pb.parts.length);
    for (let i = 0; i < n; i++) {
        const x = pa.parts[i] || 0, y = pb.parts[i] || 0;
        if (x !== y) return x > y ? 1 : -1;
    }
    const ra = pa.prerelease, rb = pb.prerelease;
    if (!ra.length && !rb.length) return 0;
    if (!ra.length) return 1;      // 正式版 > 预发布版
    if (!rb.length) return -1;
    const preLen = Math.max(ra.length, rb.length);
    for (let i = 0; i < preLen; i++) {
        if (ra[i] === undefined) return -1;
        if (rb[i] === undefined) return 1;
        const x = ra[i], y = rb[i];
        const nx = /^\d+$/.test(x), ny = /^\d+$/.test(y);
        if (nx && ny) {
            if (Number(x) !== Number(y)) return Number(x) > Number(y) ? 1 : -1;
        } else if (nx !== ny) {
            return nx ? -1 : 1;    // 数字标识符 < 字母标识符
        } else if (x !== y) {
            return x > y ? 1 : -1;
        }
    }
    return 0;
}

/**
 * 从分支名提取版本号：例如 update/denpara-1.2.0、release/v1.2.4.1、v1.2.0、1.2.0-rc.1
 * 日期分支（2026-12-22）等不符合 x.y.z 的名字返回空字符串。
 */
function versionFromBranch(branch) {
    const s = String(branch == null ? '' : branch).trim();
    const m = s.match(/(?:^|[/_.@-])v?(\d+(?:\.\d+){2,})(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/i);
    if (!m) return '';
    return normalizeVersion(`${m[1]}${m[2] ? '-' + m[2] : ''}`);
}

// ---------------- GitHub 配置 ----------------

function cleanBase(v) { return String(v == null ? '' : v).trim().replace(/\\+$/, '').replace(/\/+$/, ''); }
function validRepo(v) { return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(String(v || '').trim()); }
function readPackageJson(dir) {
    try {
        const raw = fs.readFileSync(path.join(dir, 'package.json'), 'utf8').replace(/^\uFEFF/, '');
        const obj = JSON.parse(raw);
        return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : null;
    } catch { return null; }
}

/** 当前版本：package.json 为准；若上次更新使用了「分支名版本高于 package.json」的包，则沿用 last-update 记录 */
function readCurrentVersion(rootDir, record) {
    const pkg = readPackageJson(rootDir);
    const pkgVer = normalizeVersion(pkg && pkg.version) || '0.0.0';
    const rec = record || null;
    if (rec && parseSemver(rec.toVersion) && parseSemver(rec.packageVersion)
        && normalizeVersion(rec.packageVersion) === pkgVer
        && compareVersions(rec.toVersion, pkgVer) > 0) {
        return normalizeVersion(rec.toVersion);
    }
    return pkgVer;
}

// ---------------- 纯 JS ZIP 解压（防路径穿越 / 符号链接 / 压缩炸弹） ----------------

function extractZipBuffer(buf, outDir) {
    if (!Buffer.isBuffer(buf) || buf.length < 22) throw new Error('更新包不是有效的 ZIP 文件');
    const min = Math.max(0, buf.length - 0xFFFF - 22);
    let eocd = -1;
    for (let i = buf.length - 22; i >= min; i--) {
        if (buf.readUInt32LE(i) === 0x06054b50) {
            const commentLen = buf.readUInt16LE(i + 20);
            if (i + 22 + commentLen === buf.length) { eocd = i; break; }
        }
    }
    if (eocd < 0) throw new Error('更新包不是有效的 ZIP 文件（找不到目录结尾）');
    const total = buf.readUInt16LE(eocd + 10);
    const cdSize = buf.readUInt32LE(eocd + 12);
    const cdOffset = buf.readUInt32LE(eocd + 16);
    if (total === 0xFFFF || cdOffset === 0xFFFFFFFF || cdSize === 0xFFFFFFFF) throw new Error('暂不支持 ZIP64 格式的更新包');
    if (cdOffset + cdSize > buf.length) throw new Error('更新包 ZIP 目录损坏');
    const outRoot = path.resolve(outDir);
    fs.mkdirSync(outRoot, { recursive: true });
    let offset = cdOffset;
    let files = 0;
    let totalBytes = 0;
    for (let n = 0; n < total; n++) {
        if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== 0x02014b50) throw new Error('更新包 ZIP 目录损坏');
        const flags = buf.readUInt16LE(offset + 8);
        const method = buf.readUInt16LE(offset + 10);
        const compSize = buf.readUInt32LE(offset + 20);
        const uncompSize = buf.readUInt32LE(offset + 24);
        const nameLen = buf.readUInt16LE(offset + 28);
        const extraLen = buf.readUInt16LE(offset + 30);
        const commentLen = buf.readUInt16LE(offset + 32);
        const externalAttrs = buf.readUInt32LE(offset + 38);
        const localOffset = buf.readUInt32LE(offset + 42);
        if (offset + 46 + nameLen + extraLen + commentLen > buf.length) throw new Error('更新包 ZIP 目录损坏');
        const name = buf.subarray(offset + 46, offset + 46 + nameLen).toString('utf8').replace(/\\/g, '/');
        offset += 46 + nameLen + extraLen + commentLen;
        if (!name || name.endsWith('/')) continue;          // 目录条目
        if (flags & 0x1) throw new Error('更新包包含加密条目，拒绝解压');
        const mode = (externalAttrs >>> 16) & 0xFFFF;
        if ((mode & 0xF000) === 0xA000) throw new Error('更新包包含符号链接，拒绝解压');
        if (name.startsWith('/') || /^[A-Za-z]:/.test(name)) throw new Error('更新包包含非法绝对路径');
        const parts = name.split('/');
        if (parts.some(p => p === '..' || p === '' || p === '.')) throw new Error('更新包包含非法相对路径');
        if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('更新包 ZIP 文件头损坏');
        const localNameLen = buf.readUInt16LE(localOffset + 26);
        const localExtraLen = buf.readUInt16LE(localOffset + 28);
        const dataStart = localOffset + 30 + localNameLen + localExtraLen;
        const dataEnd = dataStart + compSize;
        if (dataEnd > buf.length) throw new Error('更新包 ZIP 文件数据不完整');
        let data;
        if (method === 0) {
            data = buf.subarray(dataStart, dataEnd);
        } else if (method === 8) {
            try { data = zlib.inflateRawSync(buf.subarray(dataStart, dataEnd)); }
            catch (e) { throw new Error('解压更新包失败：' + (e && e.message || e)); }
        } else {
            throw new Error('更新包使用了不支持的压缩方式（' + method + '）');
        }
        if (data.length !== uncompSize) throw new Error('更新包条目大小校验失败：' + name);
        files++;
        totalBytes += data.length;
        if (files > MAX_EXTRACTED_FILES || totalBytes > MAX_EXTRACTED_BYTES) throw new Error('更新包解压后体积异常，已中止');
        const dest = path.resolve(outRoot, ...parts);
        if (!(dest === outRoot || dest.startsWith(outRoot + path.sep))) throw new Error('更新包路径越界');
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, data);
        if (mode && (mode & 0o111)) { try { fs.chmodSync(dest, 0o755); } catch { } }
    }
    if (!files) throw new Error('更新包是空的');
    return { files, bytes: totalBytes };
}

/** GitHub 归档解压后通常有一层顶级目录（例如 Denpara-main/ 或 preeeeen-Denpara-<sha>/），定位真正的程序根目录 */
function locatePackageRoot(stageDir) {
    if (fs.existsSync(path.join(stageDir, 'package.json'))) return stageDir;
    const dirs = fs.readdirSync(stageDir, { withFileTypes: true }).filter(e => e.isDirectory());
    if (dirs.length === 1 && fs.existsSync(path.join(stageDir, dirs[0].name, 'package.json'))) return path.join(stageDir, dirs[0].name);
    throw new Error('更新包结构无效：找不到 package.json');
}

/** 对新版本的关键 JS 做 node --check 语法校验（不执行新版本代码） */
function syntaxCheckTree(treeRoot) {
    const files = [];
    const visit = (dir, relBase) => {
        for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
            if (ent.name === 'node_modules' || ent.name === '.git') continue;
            const rel = relBase ? relBase + '/' + ent.name : ent.name;
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) {
                if (!relBase && ent.name === 'data') continue;
                visit(full, rel);
            } else if (ent.isFile() && /\.js$/i.test(ent.name)) {
                files.push({ rel, full });
            }
        }
    };
    visit(treeRoot, '');
    for (const f of files) {
        const r = spawnSync(process.execPath, ['--check', f.full], { encoding: 'utf8', timeout: 20000, windowsHide: true });
        if (r.error) throw new Error('无法校验新版本代码（' + f.rel + '）：' + r.error.message);
        if (r.status !== 0) {
            const detail = String(r.stderr || '').trim().split(/\r?\n/).slice(0, 3).join(' ');
            throw new Error('新版本代码语法校验失败（' + f.rel + '）：' + detail);
        }
    }
    return files.length;
}

// ---------------- 敏感信息完整复制（旧版本 → 新版本） ----------------

function isSensitiveRootName(name) {
    return /^config(?:\.[^/\\]+)?\.json$/i.test(name) || /^\.env(?:\..+)?$/i.test(name);
}
function isInsideDir(parent, child) {
    const rel = path.relative(path.resolve(parent), path.resolve(child));
    return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}
function sha256File(file) {
    return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/** 复制单个文件并逐字节校验（SHA-256），遇到运行中的旧进程正好在写文件时重试 */
function copyFileVerified(src, dst, relLabel, retries = 3) {
    let lastErr = null;
    for (let i = 0; i < retries; i++) {
        try {
            fs.mkdirSync(path.dirname(dst), { recursive: true });
            fs.copyFileSync(src, dst);
            const h1 = sha256File(src);
            const h2 = sha256File(dst);
            if (h1 === h2) return { bytes: fs.statSync(dst).size, sha256: h2 };
            lastErr = new Error('复制后内容校验不一致');
        } catch (e) { lastErr = e; }
    }
    throw new Error('复制敏感文件失败（' + relLabel + '）：' + (lastErr && lastErr.message || '未知错误'));
}

/** 日志文件可能正被守护进程/旧进程持续追加，复制时不做“前后哈希必须相等”的强校验，避免正常追加导致更新失败 */
function copyFileBestEffort(src, dst, relLabel, retries = 3) {
    let lastErr = null;
    for (let i = 0; i < retries; i++) {
        try {
            fs.mkdirSync(path.dirname(dst), { recursive: true });
            fs.copyFileSync(src, dst);
            return { bytes: fs.statSync(dst).size, sha256: '' };
        } catch (e) { lastErr = e; }
    }
    throw new Error('复制日志文件失败（' + relLabel + '）：' + (lastErr && lastErr.message || '未知错误'));
}

/**
 * 把 oldRoot 里的敏感信息全部复制到 newRoot：
 *   - 根目录 config.json / config.*.json（含 config.v1.bak.json）与 .env*
 *   - data/ 全部（账号会话 session.json、聊天记录、记忆、黑名单、颜色、收藏/历史、专辑进度、
 *     ai-presets.json、字体、日志、watchdog-room.json 等；跳过本更新器自己的 data/updates 工作目录）
 *   - src/personal.js、src/public/personal.js（个人版差异文件）
 *   - config 中 provider.type=custom 且位于旧版本目录内的自定义模型模块
 * 复制后逐文件 SHA-256 校验；不打印、不返回文件内容。
 */
function copySensitiveInfo(oldRoot, newRoot) {
    oldRoot = path.resolve(oldRoot);
    newRoot = path.resolve(newRoot);
    if (oldRoot === newRoot) throw new Error('新版本目录不能与旧版本目录相同');
    if (!fs.existsSync(oldRoot)) throw new Error('旧版本目录不存在');
    fs.mkdirSync(newRoot, { recursive: true });
    const summary = { totalFiles: 0, totalBytes: 0, configFiles: 0, dataFiles: 0, personalFiles: 0, customModuleFiles: 0 };
    const add = (group, r) => { summary[group]++; summary.totalFiles++; summary.totalBytes += r.bytes; };

    // 1) 根目录配置 / 备份 / .env
    for (const ent of fs.readdirSync(oldRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        if (!ent.isFile() || !isSensitiveRootName(ent.name)) continue;
        const r = copyFileVerified(path.join(oldRoot, ent.name), path.join(newRoot, ent.name), ent.name);
        add('configFiles', r);
    }

    // 2) data/ 全量
    const oldData = path.join(oldRoot, 'data');
    if (fs.existsSync(oldData) && fs.statSync(oldData).isDirectory()) {
        const walk = (srcDir, dstDir, rel) => {
            fs.mkdirSync(dstDir, { recursive: true });
            for (const ent of fs.readdirSync(srcDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
                if (!rel && ent.name.toLowerCase() === UPDATE_DIR_NAME) continue;   // 更新器自己的暂存/备份目录
                const r2 = rel ? rel + '/' + ent.name : ent.name;
                const s = path.join(srcDir, ent.name), d = path.join(dstDir, ent.name);
                if (ent.isDirectory()) walk(s, d, r2);
                else if (ent.isFile()) add('dataFiles', /\.log$/i.test(ent.name)
                    ? copyFileBestEffort(s, d, 'data/' + r2)
                    : copyFileVerified(s, d, 'data/' + r2));
            }
        };
        walk(oldData, path.join(newRoot, 'data'), '');
    }

    // 3) 个人化差异文件
    for (const rel of ['src/personal.js', 'src/public/personal.js']) {
        const src = path.join(oldRoot, ...rel.split('/'));
        if (!fs.existsSync(src) || !fs.statSync(src).isFile()) continue;
        add('personalFiles', copyFileVerified(src, path.join(newRoot, ...rel.split('/')), rel));
    }

    // 4) 自定义模型模块（旧 config 引用且位于客户端目录内）
    let oldCfg = null;
    try { oldCfg = JSON.parse(fs.readFileSync(path.join(oldRoot, 'config.json'), 'utf8').replace(/^\uFEFF/, '')); } catch { }
    for (const acc of (oldCfg && Array.isArray(oldCfg.accounts) ? oldCfg.accounts : [])) {
        const ais = acc && acc.ai && Array.isArray(acc.ai.ais) ? acc.ai.ais : [];
        for (const ai of ais) {
            const p = ai && ai.provider;
            if (!p || String(p.type || '').toLowerCase() !== 'custom') continue;
            const mod = String(p.module || '').trim();
            if (!mod || /^env:/i.test(mod)) continue;
            const abs = path.isAbsolute(mod) ? path.resolve(mod) : path.resolve(oldRoot, mod);
            if (!isInsideDir(oldRoot, abs) || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue;
            const rel = path.relative(oldRoot, abs).replace(/\\/g, '/');
            if (rel === 'data' || rel.startsWith('data/') || rel.toLowerCase() === UPDATE_DIR_NAME) continue;   // 已随 data/ 复制
            add('customModuleFiles', copyFileVerified(abs, path.join(newRoot, ...rel.split('/')), rel));
        }
    }
    return summary;
}

// ---------------- 更新器 ----------------

class Updater {
    constructor(opts = {}) {
        this.rootDir = path.resolve(opts.rootDir || path.join(__dirname, '..'));
        this.dataDir = path.resolve(opts.dataDir || path.join(this.rootDir, 'data'));
        this.updatesDir = path.join(this.dataDir, UPDATE_DIR_NAME);
        this.recordFile = path.join(this.updatesDir, 'last-update.json');
        const repo = opts.repo || process.env.DENPARA_UPDATE_REPO || DEFAULT_REPO;
        this.repo = validRepo(repo) ? String(repo).trim() : DEFAULT_REPO;
        this.apiBase = cleanBase(opts.apiBase || process.env.DENPARA_UPDATE_API_BASE) || DEFAULT_API_BASE;
        this.rawBase = cleanBase(opts.rawBase || process.env.DENPARA_UPDATE_RAW_BASE) || DEFAULT_RAW_BASE;
        this.archiveBase = cleanBase(opts.archiveBase || process.env.DENPARA_UPDATE_ARCHIVE_BASE) || DEFAULT_ARCHIVE_BASE;
        this.fetchImpl = opts.fetchImpl || globalThis.fetch;
        this.token = opts.token !== undefined ? String(opts.token || '') : String(process.env.DENPARA_GITHUB_TOKEN || '');
        this.restart = opts.restart !== false;
        this.now = typeof opts.now === 'function' ? opts.now : () => Date.now();
        this.tmpRoot = opts.tmpRoot || os.tmpdir();
        this.retryDelayMs = Number.isFinite(Number(opts.retryDelayMs)) ? Math.max(0, Number(opts.retryDelayMs)) : 300;
        this._packageCache = new Map();   // `${branch}@${sha}` → { version }，同一分支提交内避免重复拉取 package.json
        this._notesCache = new Map();     // `${branch}@${sha}` → UPDATE_NOTES.md 文本（仅缓存成功结果）
        this.state = 'idle';
        this.message = '';
        this.lastError = '';
        this.lastCheck = null;
        this._checkPromise = null;
        this._installPromise = null;
    }

    _setState(state, message) { this.state = state; this.message = message || ''; }

    _readRecord() {
        try {
            const obj = JSON.parse(fs.readFileSync(this.recordFile, 'utf8'));
            return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : null;
        } catch { return null; }
    }

    getCurrentVersion() { return readCurrentVersion(this.rootDir, this._readRecord()); }

    getStatus() {
        return {
            currentVersion: this.getCurrentVersion(),
            repo: this.repo,
            state: this.state,
            message: this.message,
            busy: !!this._installPromise || !!this._checkPromise,
            checking: !!this._checkPromise,
            installing: !!this._installPromise,
            error: this.lastError || '',
            lastCheck: this.lastCheck,
            lastUpdate: this._readRecord()
        };
    }

    markRestarting() { this._setState('restarting', '更新已安装，正在重启客户端…'); }

    async _request(url, { headers = {}, timeoutMs = 20000 } = {}) {
        if (typeof this.fetchImpl !== 'function') throw new Error('当前 Node.js 不支持网络请求（需要 Node 22+）');
        const h = { 'User-Agent': 'Denpara-Updater', ...headers };
        if (this.token && url.startsWith(this.apiBase)) h.Authorization = 'Bearer ' + this.token;
        let signal;
        try { signal = AbortSignal.timeout(timeoutMs); } catch { signal = undefined; }
        return this.fetchImpl(url, { method: 'GET', headers: h, redirect: 'follow', signal });
    }

    async _httpError(r, what) {
        let detail = '';
        try {
            const t = await r.text();
            try { const j = JSON.parse(t); detail = (j && (j.message || j.error)) || ''; } catch { detail = String(t || '').slice(0, 120); }
        } catch { }
        let suffix = '';
        if (r.status === 403 || r.status === 429) {
            let remain = null;
            try { remain = r.headers && typeof r.headers.get === 'function' ? r.headers.get('x-ratelimit-remaining') : null; } catch { }
            if (remain === '0') suffix = '（GitHub API 匿名访问次数已用尽，请稍后再试）';
            else suffix = '（可能触发了 GitHub 访问频率限制，请稍后再试）';
        } else if (r.status === 404) suffix = '（未找到仓库或资源）';
        return new Error(`${what}失败（HTTP ${r.status}）${suffix}${detail ? '：' + String(detail).slice(0, 160) : ''}`);
    }

    /** 网络抖动 / 5xx 短暂重试；对 403/404/429 等确定性结果不重试，避免浪费 GitHub 限额 */
    async _requestRetry(url, opts = {}, attempts = 3) {
        let lastErr = null;
        for (let i = 0; i < attempts; i++) {
            try {
                const r = await this._request(url, opts);
                if (r && (r.ok || ![408, 500, 502, 503, 504].includes(r.status))) return r;
                lastErr = new Error('HTTP ' + (r && r.status));
            } catch (e) { lastErr = e; }
            if (i < attempts - 1 && this.retryDelayMs > 0) await new Promise(resolve => setTimeout(resolve, this.retryDelayMs * (i + 1)));
        }
        throw lastErr || new Error('网络请求失败');
    }

    async _fetchBranches() {
        const all = [];
        const seen = new Set();
        for (let page = 1; page <= 10; page++) {
            const url = `${this.apiBase}/repos/${this.repo}/branches?per_page=100&page=${page}&_=${this.now()}`;
            let r;
            try { r = await this._requestRetry(url, { headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, timeoutMs: 20000 }, 3); }
            catch (e) { throw new Error('无法连接 GitHub 检查更新：' + ((e && e.message) || e)); }
            if (!r || !r.ok) throw await this._httpError(r, '读取 GitHub 分支列表');
            let arr;
            try { arr = await r.json(); } catch { throw new Error('GitHub 返回的分支列表不是有效 JSON'); }
            if (!Array.isArray(arr)) throw new Error('GitHub 返回的分支列表格式异常');
            for (const b of arr) {
                if (!b || typeof b.name !== 'string' || !b.name || seen.has(b.name)) continue;
                seen.add(b.name);
                all.push({ name: b.name, sha: String((b.commit && b.commit.sha) || '') });
            }
            if (arr.length < 100) break;
        }
        return all;
    }

    _parseBranchPackageText(text) {
        const pkg = JSON.parse(String(text || '').replace(/^\uFEFF/, ''));
        if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) return null;
        if (pkg.name && String(pkg.name).toLowerCase() !== 'denpara') return null;
        const v = normalizeVersion(pkg.version);
        return v ? { version: v } : null;
    }

    async _fetchBranchPackage(branch, sha, options = {}) {
        const cacheKey = `${branch}@${sha || ''}`;
        if (!options.noCache && sha && this._packageCache.has(cacheKey)) return { ...this._packageCache.get(cacheKey) };
        const encoded = String(branch).split('/').map(encodeURIComponent).join('/');
        const url = `${this.rawBase}/${this.repo}/${encoded}/package.json?t=${this.now()}`;
        let rawUnavailable = false;
        try {
            // raw 只做一次短超时尝试（部分网络连不上 raw.githubusercontent.com，不能久等）
            const r = await this._requestRetry(url, { headers: { 'Cache-Control': 'no-cache' }, timeoutMs: 3000 }, 1);
            if (r && r.ok) {
                // raw 返回 200 时以它的内容为准（404 表示该分支没有 package.json；坏 JSON 视为无有效版本）
                const parsed = this._parseBranchPackageText(await r.text());
                if (parsed && sha) this._packageCache.set(cacheKey, parsed);
                return parsed;
            }
            if (!r || r.status !== 404) rawUnavailable = true;
        } catch { rawUnavailable = true; }
        if (!rawUnavailable) return null;
        // raw.githubusercontent.com 在部分网络下连接不稳定：回退到 GitHub API 的 contents 接口
        try {
            const apiUrl = `${this.apiBase}/repos/${this.repo}/contents/package.json?ref=${encodeURIComponent(sha || branch)}&_=${this.now()}`;
            const r = await this._requestRetry(apiUrl, { headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, timeoutMs: 15000 }, 2);
            if (!r || !r.ok) return null;
            const j = await r.json();
            if (!j || Array.isArray(j) || j.encoding !== 'base64' || typeof j.content !== 'string') return null;
            const parsed = this._parseBranchPackageText(Buffer.from(j.content.replace(/\s+/g, ''), 'base64').toString('utf8'));
            if (parsed && sha) this._packageCache.set(cacheKey, parsed);
            return parsed;
        } catch { return null; }
    }

    /** 规范化更新简介文本：去 BOM / 统一换行 / 截断超长内容，失败或空文件返回空串 */
    _parseUpdateNotesText(text) {
        let s = String(text == null ? '' : text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim();
        if (!s) return '';
        if (s.length > MAX_UPDATE_NOTES_CHARS) s = s.slice(0, MAX_UPDATE_NOTES_CHARS).trimEnd() + '\n…';
        return s;
    }

    /** 读取目标分支（优先钉在检查到的 commit）根目录的 UPDATE_NOTES.md；失败不抛错，返回空串 */
    async _fetchBranchUpdateNotes(branch, sha) {
        const cacheKey = `${branch}@${sha || ''}`;
        if (sha && this._notesCache.has(cacheKey)) return this._notesCache.get(cacheKey);
        const ref = String(sha || branch || '');
        if (!ref) return '';
        const encoded = ref.split('/').map(encodeURIComponent).join('/');
        const url = `${this.rawBase}/${this.repo}/${encoded}/UPDATE_NOTES.md?t=${this.now()}`;
        let rawUnavailable = false;
        try {
            // 与 package.json 相同的快速路径：raw 只试一次短超时
            const r = await this._requestRetry(url, { headers: { 'Cache-Control': 'no-cache' }, timeoutMs: 3000 }, 1);
            if (r && r.ok) {
                const notes = this._parseUpdateNotesText(await r.text());
                if (notes && sha) this._notesCache.set(cacheKey, notes);
                return notes;
            }
            if (!r || r.status !== 404) rawUnavailable = true;
        } catch { rawUnavailable = true; }
        if (!rawUnavailable) return '';
        // raw.githubusercontent.com 不通时回退 GitHub API contents 接口
        try {
            const apiUrl = `${this.apiBase}/repos/${this.repo}/contents/UPDATE_NOTES.md?ref=${encodeURIComponent(ref)}&_=${this.now()}`;
            const r = await this._requestRetry(apiUrl, { headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, timeoutMs: 15000 }, 2);
            if (!r || !r.ok) return '';
            const j = await r.json();
            if (!j || Array.isArray(j) || j.encoding !== 'base64' || typeof j.content !== 'string') return '';
            const notes = this._parseUpdateNotesText(Buffer.from(j.content.replace(/\s+/g, ''), 'base64').toString('utf8'));
            if (notes && sha) this._notesCache.set(cacheKey, notes);
            return notes;
        } catch { return ''; }
    }

    async _check(options = {}) {
        const current = this.getCurrentVersion();
        const branches = await this._fetchBranches();
        const rows = new Array(branches.length);
        let cursor = 0;
        const worker = async () => {
            while (true) {
                const i = cursor++;
                if (i >= branches.length) return;
                const b = branches[i];
                const nameVersion = versionFromBranch(b.name);
                const pkg = await this._fetchBranchPackage(b.name, b.sha);
                const pkgVersion = pkg ? normalizeVersion(pkg.version) : '';
                let version = '';
                if (nameVersion && (!pkgVersion || compareVersions(nameVersion, pkgVersion) >= 0)) version = nameVersion;
                else if (pkgVersion) version = pkgVersion;
                // 只有「版本号严格高于当前版本」的分支才是候选；当前版本及更低（包括 main/旧更新分支）一律不选中
                const newer = !!version && compareVersions(version, current) > 0;
                rows[i] = { branch: b.name, sha: b.sha, version: version || '', packageVersion: pkgVersion || '', newer };
            }
        };
        await Promise.all(Array.from({ length: Math.min(6, Math.max(1, branches.length)) }, worker));
        const list = rows.filter(Boolean);
        const candidates = list.filter(x => x.newer);
        candidates.sort((a, b) => (compareVersions(b.version, a.version) || ((a.branch === 'main' ? 0 : 1) - (b.branch === 'main' ? 0 : 1)) || a.branch.localeCompare(b.branch)));
        const best = candidates[0] || null;
        const updateNotes = best && options.withNotes !== false ? await this._fetchBranchUpdateNotes(best.branch, best.sha) : '';
        return {
            ok: true,
            currentVersion: current,
            latestVersion: best ? best.version : null,
            updateAvailable: !!best,
            branch: best ? best.branch : '',
            commit: best ? best.sha : '',
            packageVersion: best ? best.packageVersion : '',
            updateNotes: updateNotes || '',
            repo: this.repo,
            checkedAt: this.now(),
            checkedBranches: list.length,
            branches: list.map(x => ({ branch: x.branch, version: x.version, packageVersion: x.packageVersion, newer: x.newer }))
        };
    }

    async checkForUpdates() {
        if (this._installPromise) throw new Error('更新正在进行中，请稍候');
        if (this._checkPromise) return this._checkPromise;
        this._setState('checking', '正在 GitHub 上检查更新…');
        this._checkPromise = (async () => {
            try {
                const r = await this._check();
                this.lastCheck = r;
                this.lastError = '';
                this._setState('idle', r.updateAvailable ? `发现新版本 v${r.latestVersion}` : '当前已是最新版本');
                return r;
            } catch (e) {
                const msg = (e && e.message) || String(e);
                this.lastError = msg;
                this.lastCheck = { ok: false, error: msg, currentVersion: this.getCurrentVersion(), updateAvailable: false, checkedAt: this.now() };
                this._setState('error', '检查更新失败：' + msg);
                throw new Error(msg);
            } finally {
                this._checkPromise = null;
            }
        })();
        return this._checkPromise;
    }

    async _downloadArchive(target) {
        const ref = target.sha || target.branch;
        const url = `${this.archiveBase}/${this.repo}/zip/${String(ref).split('/').map(encodeURIComponent).join('/')}`;
        let r;
        try { r = await this._requestRetry(url, { headers: { Accept: 'application/zip' }, timeoutMs: 180000 }, 2); }
        catch (e) { throw new Error('下载更新包失败：无法连接 GitHub：' + ((e && e.message) || e)); }
        if (!r || !r.ok) throw await this._httpError(r, '下载更新包');
        let length = 0;
        try { length = Number(r.headers && typeof r.headers.get === 'function' ? r.headers.get('content-length') : 0) || 0; } catch { }
        if (length > MAX_ARCHIVE_BYTES) throw new Error('更新包过大，已拒绝下载');
        let buf;
        try { buf = Buffer.from(await r.arrayBuffer()); } catch (e) { throw new Error('读取更新包失败：' + ((e && e.message) || e)); }
        if (!buf.length) throw new Error('下载到的更新包为空');
        if (buf.length > MAX_ARCHIVE_BYTES) throw new Error('更新包过大，已拒绝保存');
        return buf;
    }

    _validateExtracted(treeRoot, target) {
        const pkg = readPackageJson(treeRoot);
        if (!pkg) throw new Error('新版本缺少有效的 package.json');
        if (pkg.name && String(pkg.name).toLowerCase() !== 'denpara') throw new Error('更新包不是 Denpara 程序');
        const pkgVer = normalizeVersion(pkg.version);
        if (!pkgVer) throw new Error('新版本的 package.json 版本号无效');
        if (target.packageVersion && pkgVer !== target.packageVersion) throw new Error('下载到的新版本与检查到的版本不一致，请重新检查更新');
        for (const rel of ['index.js', 'src/server.js', 'src/accounts.js', 'src/public/app.js']) {
            if (!fs.existsSync(path.join(treeRoot, ...rel.split('/')))) throw new Error('更新包不完整，缺少 ' + rel);
        }
        syntaxCheckTree(treeRoot);
        return { version: pkgVer, name: pkg.name || 'denpara' };
    }

    /** 用新版本程序文件替换当前目录中的程序文件；data/ 与敏感配置保持原处，旧程序文件备份到 data/updates/ */
    _activateProgram(treeRoot, meta) {
        const root = this.rootDir;
        const updatesDir = this.updatesDir;
        fs.mkdirSync(updatesDir, { recursive: true });
        const stamp = new Date(this.now()).toISOString().replace(/[:.]/g, '-');
        const backupDir = path.join(updatesDir, `backup-${meta.fromVersion}-to-${meta.toVersion}-${stamp}`);
        fs.mkdirSync(backupDir, { recursive: true });
        const stageEntries = fs.readdirSync(treeRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
        const swapped = [];      // { name, hadOld, dst, backup }
        let stageData = null;
        try {
            for (const ent of stageEntries) {
                const name = ent.name;
                if (name === 'data' && ent.isDirectory()) { stageData = path.join(treeRoot, name); continue; }
                if (name === 'node_modules' || name === '.git') continue;
                if (isSensitiveRootName(name)) continue;          // 运行中的 config/.env 不移动、不覆盖
                const src = path.join(treeRoot, name);
                const dst = path.join(root, name);
                let hadOld = false;
                try { fs.lstatSync(dst); hadOld = true; } catch { }
                if (hadOld) fs.renameSync(dst, path.join(backupDir, name));
                swapped.push({ name, hadOld, dst, backup: path.join(backupDir, name) });
                fs.cpSync(src, dst, { recursive: true, force: true, preserveTimestamps: true });
            }
            // 新版本自带的默认 data 文件：只在旧版本没有同名文件时补齐，绝不覆盖用户数据
            if (stageData) {
                const mergeMissing = (sDir, dDir, rel) => {
                    fs.mkdirSync(dDir, { recursive: true });
                    for (const ent of fs.readdirSync(sDir, { withFileTypes: true })) {
                        if (!rel && ent.name.toLowerCase() === UPDATE_DIR_NAME) continue;
                        const r2 = rel ? rel + '/' + ent.name : ent.name;
                        const s = path.join(sDir, ent.name), d = path.join(dDir, ent.name);
                        if (ent.isDirectory()) mergeMissing(s, d, r2);
                        else if (ent.isFile() && !fs.existsSync(d)) fs.copyFileSync(s, d);
                    }
                };
                mergeMissing(stageData, path.join(root, 'data'), '');
            }
        } catch (e) {
            // 回滚：删除写了一半的新文件，把备份移回原位
            for (const s of swapped.reverse()) {
                try { fs.rmSync(s.dst, { recursive: true, force: true }); } catch { }
                if (s.hadOld) { try { fs.renameSync(s.backup, s.dst); } catch { } }
            }
            try { fs.rmSync(backupDir, { recursive: true, force: true }); } catch { }
            throw new Error('写入新版本程序文件失败，已回滚旧版本：' + ((e && e.message) || e));
        }
        // 清理过旧的程序备份（只保留最近 BACKUP_KEEP 个）
        try {
            const backups = fs.readdirSync(updatesDir, { withFileTypes: true })
                .filter(e => e.isDirectory() && e.name.startsWith('backup-'))
                .map(e => ({ name: e.name, full: path.join(updatesDir, e.name), t: fs.statSync(path.join(updatesDir, e.name)).mtimeMs }))
                .sort((a, b) => b.t - a.t);
            for (const b of backups.slice(BACKUP_KEEP)) { try { fs.rmSync(b.full, { recursive: true, force: true }); } catch { } }
        } catch { }
        return backupDir;
    }

    _writeRecord(record) {
        fs.mkdirSync(this.updatesDir, { recursive: true });
        const tmp = this.recordFile + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(record, null, 2), 'utf8');
        fs.renameSync(tmp, this.recordFile);
    }

    async installUpdate(opts = {}) {
        if (this._installPromise) throw new Error('更新正在进行中，请稍候');
        const p = this._install(opts);
        this._installPromise = p;
        try { return await p; }
        finally { if (this._installPromise === p) this._installPromise = null; }
    }

    async _install(opts) {
        const fromVersion = this.getCurrentVersion();
        this._setState('checking', '正在检查可用的新版本…');
        let check;
        try { check = await this._check({ withNotes: false }); }
        catch (e) {
            const msg = (e && e.message) || String(e);
            this.lastError = msg; this._setState('error', '检查更新失败：' + msg);
            throw new Error(msg);
        }
        this.lastCheck = check;
        if (!check.updateAvailable) {
            this.lastError = ''; this._setState('idle', '当前已是最新版本');
            return { ok: true, updated: false, upToDate: true, currentVersion: fromVersion, message: `当前已是最新版本（v${fromVersion}）` };
        }
        const target = { branch: check.branch, sha: check.commit, version: check.latestVersion, packageVersion: check.packageVersion };
        const stamp = `v${fromVersion} → v${target.version}`;
        let stageOuter = null;
        try {
            this.lastError = '';
            this._setState('downloading', `正在下载 ${target.branch}（${stamp}）…`);
            const archive = await this._downloadArchive(target);
            const archiveSha256 = crypto.createHash('sha256').update(archive).digest('hex');
            this._setState('extracting', '正在解压并校验新版本…');
            fs.mkdirSync(this.tmpRoot, { recursive: true });
            stageOuter = fs.mkdtempSync(path.join(this.tmpRoot, 'denpara-update-'));
            const extractInfo = extractZipBuffer(archive, stageOuter);
            const treeRoot = locatePackageRoot(stageOuter);
            const pkgInfo = this._validateExtracted(treeRoot, target);

            // 第一次复制：下载/解压期间旧进程仍在运行，先做一份完整快照
            this._setState('copying', '正在把旧版本的敏感信息复制到新版本…');
            copySensitiveInfo(this.rootDir, treeRoot);

            // 冻结旧版本写入（由 PanelServer 传入：停止全部账号循环并落盘），再做最终一致性复制
            if (typeof opts.onBeforeActivate === 'function') await opts.onBeforeActivate();
            this._setState('copying', '正在复核并复制最新敏感信息到新版本…');
            const copied = copySensitiveInfo(this.rootDir, treeRoot);

            this._setState('activating', '正在应用新版本程序文件…');
            const backupDir = this._activateProgram(treeRoot, { fromVersion, toVersion: target.version });
            const record = {
                ok: true,
                fromVersion,
                toVersion: target.version,
                packageVersion: pkgInfo.version,
                branch: target.branch,
                commit: target.sha || '',
                repo: this.repo,
                installedAt: this.now(),
                archiveBytes: archive.length,
                archiveSha256,
                extractedFiles: extractInfo.files,
                backupDir: path.relative(this.rootDir, backupDir).replace(/\\/g, '/'),
                copied
            };
            this._writeRecord(record);
            this.lastCheck = null;
            this.lastError = '';
            this._setState('done', `已更新到 v${target.version}，重启后生效`);
            return {
                ok: true, updated: true, restartRequired: true,
                fromVersion, toVersion: target.version, packageVersion: pkgInfo.version,
                branch: target.branch, commit: target.sha || '', repo: this.repo,
                installedAt: record.installedAt, archiveSha256, copied,
                backupDir: record.backupDir
            };
        } catch (e) {
            const msg = (e && e.message) || String(e);
            this.lastError = msg;
            this._setState('error', '更新失败：' + msg);
            throw new Error(msg);
        } finally {
            if (stageOuter) { try { fs.rmSync(stageOuter, { recursive: true, force: true }); } catch { } }
        }
    }
}

module.exports = {
    Updater, DEFAULT_REPO,
    parseSemver, normalizeVersion, compareVersions, versionFromBranch,
    readPackageJson, readCurrentVersion,
    extractZipBuffer, locatePackageRoot, syntaxCheckTree,
    isSensitiveRootName, copySensitiveInfo
};
