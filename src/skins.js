// ======================================================
// src/skins.js —— 皮肤包扫描、校验与静态资源解析
//   · 内置皮肤包：src/skins/<文件夹>/
//   · 用户皮肤包：data/skins/<文件夹>/ 或 data/skins/<名称>.zip
//   · 每个包根目录必须有 skin.json；CSS 与素材以包目录为根用相对路径引用
//   · 包内只提供静态资源，本模块不加载/执行任何皮肤脚本
//   · 安全：id 白名单、CSS/资源路径不得越出包目录、只按扩展名白名单提供资源
// ======================================================
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { extractZipBuffer } = require('./updater');

/** 基础配色主题 id（定义在 app.js 的 CORE_THEMES 与 public/style.css）不允许被皮肤包复用 */
const RESERVED_CORE_IDS = new Set(['aurora', 'ocean', 'forest', 'sunset', 'amber', 'dawn']);
const SKIN_ID_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const MAX_MANIFEST_BYTES = 64 * 1024;
const MAX_CSS_BYTES = 8 * 1024 * 1024;
const MAX_ZIP_BYTES = 64 * 1024 * 1024;
const ZIP_CACHE_DIR_NAME = '.unpacked';

/** 允许作为皮肤资源直接提供/引用的扩展名（不接受 .html/.js 等可执行文档） */
const MIME_BY_EXT = {
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf'
};

const README_TEXT = `Denpara 皮肤文件夹（data/skins）
================================

把一个皮肤包文件夹，或皮肤包的 .zip，放到本目录，然后打开面板左下角「🎨 皮肤·字体」
即可自动识别（打开弹层时会重新扫描；新增皮肤也会出现在配色主题列表末尾）。

皮肤包结构（文件夹根目录，或 zip 的根目录/唯一顶层文件夹）：

  skin.json        皮肤清单（必须）
  skin.css         皮肤样式（文件名由 skin.json 的 css 指定，必须）
  其他素材         可选：图片、SVG、字体等，在 skin.css 里用相对路径引用

skin.json 示例：
{
  "id": "my-skin",
  "name": "我的皮肤",
  "desc": "一句话描述",
  "colors": ["#8b5cf6", "#ec4899", "#22d3ee"],
  "bg": "#0d0b12",
  "css": "skin.css",
  "author": "你的名字",
  "version": "1.0.0"
}

字段说明：
  id       必填，1–40 位小写字母/数字/_/-，全局唯一；不能使用内置配色主题 id
           （aurora / ocean / forest / sunset / amber / dawn），也不能与已有皮肤重复
  name     必填，显示名称（最多 60 字）
  desc     选填，一句话说明（最多 160 字）
  colors   选填，3 个 #RGB / #RRGGBB 颜色，用于主题卡片渐变缩略图
  bg       选填，主题卡片背景色，默认 #0d0b12
  css      必填，包内 CSS 相对路径；样式规则应使用 :root[data-theme="你的id"] 限定作用域
  order    选填，数字，排序权重（越小越靠前；内置皮肤包为 1–5）
  author   选填，作者（最多 80 字）
  version  选填，版本号（最多 40 字）

注意：
  · 皮肤包只支持 CSS 与静态素材，不会执行 JavaScript；无效包会被跳过。
  · 资源路径只能指向包内，不能使用 ../ 或绝对路径；可用的资源类型：
    css / svg / png / jpg / jpeg / gif / webp / avif / ico / woff / woff2 / ttf / otf
  · 删除皮肤包后刷新页面即可移除；已选中的皮肤如果被删除，会自动回到默认配色主题。
  · zip 会在首次识别时解压到本目录的 .unpacked/ 缓存；zip 更新后会自动重新解压。
`;

function normalizeManifestText(value, max, fieldName) {
    const s = value == null ? '' : String(value).trim();
    if (s.length > max) throw new Error(fieldName + ' 不能超过 ' + max + ' 个字符');
    return s;
}

/** 包内相对路径（POSIX 分隔符）；不允许绝对路径、空段、. 或 .. */
function normalizeRelativePath(value, fieldName) {
    const s = String(value == null ? '' : value).trim().replace(/\\/g, '/');
    if (!s) throw new Error(fieldName + ' 不能为空');
    if (s.startsWith('/') || /^[A-Za-z]:/.test(s)) throw new Error(fieldName + ' 必须是包内相对路径');
    const parts = s.split('/');
    if (parts.some(p => !p || p === '.' || p === '..')) throw new Error(fieldName + ' 包含非法路径');
    return parts.join('/');
}

/**
 * 校验并规范化 skin.json 的字段（不访问文件系统）。
 * 返回可直接用于扫描结果的结构；校验失败抛出带中文原因的错误。
 */
function normalizeSkinManifest(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('skin.json 必须是 JSON 对象');

    const id = String(raw.id == null ? '' : raw.id).trim();
    if (!SKIN_ID_RE.test(id)) throw new Error('id 须为 1–40 位小写字母/数字/_/-，且以字母或数字开头');
    if (RESERVED_CORE_IDS.has(id)) throw new Error('id 与内置配色主题冲突（' + id + '）');

    const name = normalizeManifestText(raw.name, 60, 'name');
    if (!name) throw new Error('name 不能为空');
    const desc = normalizeManifestText(raw.desc, 160, 'desc');

    let colors = ['#8b8b8b', '#b5b5b5', '#e0e0e0'];
    if (raw.colors !== undefined) {
        if (!Array.isArray(raw.colors) || raw.colors.length !== 3) throw new Error('colors 须为 3 个 #RGB/#RRGGBB 颜色');
        colors = raw.colors.map(c => String(c == null ? '' : c).trim());
        if (colors.some(c => !COLOR_RE.test(c))) throw new Error('colors 须为 3 个 #RGB/#RRGGBB 颜色');
    }

    let bg = '#0d0b12';
    if (raw.bg !== undefined) {
        bg = String(raw.bg == null ? '' : raw.bg).trim();
        if (!COLOR_RE.test(bg)) throw new Error('bg 须为 #RGB/#RRGGBB 颜色');
    }

    const css = normalizeRelativePath(raw.css, 'css');
    if (!/\.css$/i.test(css)) throw new Error('css 必须是 .css 文件');

    let order = 1000;
    if (raw.order !== undefined && raw.order !== null) {
        const n = Number(raw.order);
        if (!Number.isFinite(n)) throw new Error('order 必须是数字');
        order = n;
    }

    const version = normalizeManifestText(raw.version, 40, 'version');
    const author = normalizeManifestText(raw.author, 80, 'author');

    return { id, name, desc, colors, bg, css, order, version, author };
}

/** 在解压目录中查找皮肤包根目录：根目录优先，其次唯一的嵌套 skin.json（最多向下 2 层） */
function findPackRoot(dir, depth = 0) {
    if (fs.existsSync(path.join(dir, 'skin.json'))) return dir;
    if (depth >= 2) return null;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return null; }
    const hits = [];
    for (const ent of entries) {
        if (!ent.isDirectory() || ent.name.startsWith('.') || ent.name === '__MACOSX') continue;
        const found = findPackRoot(path.join(dir, ent.name), depth + 1);
        if (found) hits.push(found);
    }
    return hits.length === 1 ? hits[0] : null;
}

class SkinStore {
    /**
     * @param {object} opts
     * @param {string} [opts.builtinDir] 内置皮肤包目录（默认 src/skins）
     * @param {string} [opts.userDir] 用户皮肤包目录（默认 data/skins）
     */
    constructor(opts = {}) {
        this.builtinDir = path.resolve(opts.builtinDir || path.join(__dirname, 'skins'));
        this.userDir = path.resolve(opts.userDir || path.join(__dirname, '..', 'data', 'skins'));
        this.zipCacheDir = path.join(this.userDir, ZIP_CACHE_DIR_NAME);
        this._packs = new Map();
        this._last = { skins: [], errors: [] };
        this._scanned = false;
    }

    /** 创建用户皮肤文件夹；首次创建时写入格式说明（不覆盖已有说明） */
    ensureUserDir() {
        fs.mkdirSync(this.userDir, { recursive: true });
        const readme = path.join(this.userDir, 'README.txt');
        try { fs.writeFileSync(readme, README_TEXT, { encoding: 'utf8', flag: 'wx' }); }
        catch (e) { if (!e || e.code !== 'EEXIST') { /* 说明写入失败不影响皮肤识别 */ } }
    }

    _listEntries(dir, errors, errorText) {
        try {
            return fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
        } catch (e) {
            if (!e || e.code !== 'ENOENT') errors.push(errorText);
            return [];
        }
    }

    _addPack(root, source, label, errors, byId) {
        let realRoot;
        try { realRoot = fs.realpathSync(root); } catch { errors.push(label + '：目录不可读'); return; }
        let rootStat;
        try { rootStat = fs.statSync(realRoot); } catch { errors.push(label + '：目录不可读'); return; }
        if (!rootStat.isDirectory()) { errors.push(label + '：不是文件夹'); return; }

        const manifestPath = path.join(realRoot, 'skin.json');
        let raw;
        let manifestMtime = 0;
        try {
            const mst = fs.statSync(manifestPath);
            if (!mst.isFile()) { errors.push(label + '：skin.json 不是文件'); return; }
            manifestMtime = Number(mst.mtimeMs) || 0;
            if (mst.size > MAX_MANIFEST_BYTES) { errors.push(label + '：skin.json 超过 64KB'); return; }
            raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, ''));
        } catch (e) {
            errors.push(label + (e && e.code === 'ENOENT' ? '：缺少 skin.json' : '：skin.json 无法解析'));
            return;
        }

        let meta;
        try { meta = normalizeSkinManifest(raw); }
        catch (e) { errors.push(label + '：' + ((e && e.message) || 'skin.json 无效')); return; }

        if (byId.has(meta.id)) {
            errors.push(label + '：皮肤 id "' + meta.id + '" 与已有皮肤冲突，已跳过');
            return;
        }

        const cssAbs = path.resolve(realRoot, ...meta.css.split('/'));
        if (!(cssAbs === realRoot || cssAbs.startsWith(realRoot + path.sep))) {
            errors.push(label + '：css 路径越出皮肤包目录');
            return;
        }
        let cssStat;
        let cssReal;
        try {
            cssStat = fs.statSync(cssAbs);
            if (!cssStat.isFile()) { errors.push(label + '：css 不是文件（' + meta.css + '）'); return; }
            if (cssStat.size > MAX_CSS_BYTES) { errors.push(label + '：css 超过 8MB'); return; }
            cssReal = fs.realpathSync(cssAbs);
        } catch {
            errors.push(label + '：css 文件不存在（' + meta.css + '）');
            return;
        }
        if (!(cssReal === realRoot || cssReal.startsWith(realRoot + path.sep))) {
            errors.push(label + '：css 路径越出皮肤包目录');
            return;
        }

        const rev = Math.max(0, Math.round(Math.max(Number(cssStat.mtimeMs) || 0, manifestMtime)));
        const cssUrl = '/skins/' + encodeURIComponent(meta.id) + '/'
            + meta.css.split('/').map(encodeURIComponent).join('/') + '?v=' + rev;
        byId.set(meta.id, {
            id: meta.id,
            name: meta.name,
            desc: meta.desc,
            colors: meta.colors,
            bg: meta.bg,
            css: meta.css,
            order: meta.order,
            version: meta.version,
            author: meta.author,
            source,
            dir: realRoot,
            cssUrl
        });
    }

    /** 把一个 zip 解压到缓存目录，返回皮肤包根目录；失败时记录原因并返回 null */
    _ensureZipPack(zipName, errors) {
        const zipPath = path.join(this.userDir, zipName);
        let st;
        try { st = fs.statSync(zipPath); } catch { errors.push('皮肤压缩包 ' + zipName + '：无法读取'); return null; }
        if (!st.isFile()) return null;
        if (st.size > MAX_ZIP_BYTES) { errors.push('皮肤压缩包 ' + zipName + '：超过 64MB，未解压'); return null; }

        let tag;
        try {
            tag = crypto.createHash('sha1')
                .update(zipName + '|' + st.size + '|' + Math.round(Number(st.mtimeMs) || 0))
                .digest('hex').slice(0, 12);
        } catch {
            errors.push('皮肤压缩包 ' + zipName + '：无法识别');
            return null;
        }
        const target = path.join(this.zipCacheDir, 'zip-' + tag);
        try {
            if (fs.existsSync(target) && fs.statSync(target).isDirectory()) return target;
        } catch { /* 缓存不可读时重新解压 */ }

        let buf;
        try { buf = fs.readFileSync(zipPath); }
        catch { errors.push('皮肤压缩包 ' + zipName + '：无法读取'); return null; }

        const tmp = path.join(this.zipCacheDir, '.tmp-' + process.pid + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8));
        try {
            fs.mkdirSync(this.zipCacheDir, { recursive: true });
            extractZipBuffer(buf, tmp);
            const packRoot = findPackRoot(tmp);
            if (!packRoot) throw new Error('压缩包内找不到 skin.json（应位于根目录或唯一顶层文件夹）');
            try { fs.renameSync(packRoot, target); }
            catch (e) {
                // 另一个并发扫描可能已经解压好了；否则继续抛出
                if (!(fs.existsSync(target) && fs.statSync(target).isDirectory())) throw e;
            }
            if (fs.existsSync(tmp)) { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* 忽略 */ } }
            return target;
        } catch (e) {
            try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* 忽略 */ }
            errors.push('皮肤压缩包 ' + zipName + '：' + ((e && e.message) || '解压失败'));
            return null;
        }
    }

    _cleanupZipCache(keepDirs) {
        let entries;
        try { entries = fs.readdirSync(this.zipCacheDir, { withFileTypes: true }); } catch { return; }
        const now = Date.now();
        for (const ent of entries) {
            if (!ent.isDirectory()) continue;
            const full = path.join(this.zipCacheDir, ent.name);
            if (keepDirs.has(full)) continue;
            if (ent.name.startsWith('.tmp-')) {
                // 并发扫描可能正在解压；只清理明显过期的临时目录
                try { if (now - fs.statSync(full).mtimeMs < 60 * 60 * 1000) continue; } catch { continue; }
            }
            try { fs.rmSync(full, { recursive: true, force: true }); } catch { /* 忽略 */ }
        }
    }

    /**
     * 扫描内置/用户皮肤目录。
     * 每次调用都重新读取 skin.json，新放进去的皮肤包无需重启服务。
     * @returns {{skins: Array<object>, errors: string[]}}
     */
    scan() {
        const errors = [];
        const byId = new Map();
        const keepZipDirs = new Set();

        try { this.ensureUserDir(); }
        catch { errors.push('无法创建或读取皮肤文件夹（data/skins）'); }

        for (const ent of this._listEntries(this.builtinDir, errors, '无法读取内置皮肤包目录')) {
            if (ent.name.startsWith('.') || !ent.isDirectory()) continue;
            this._addPack(path.join(this.builtinDir, ent.name), 'builtin', '内置皮肤包 ' + ent.name, errors, byId);
        }

        for (const ent of this._listEntries(this.userDir, errors, '无法读取皮肤文件夹（data/skins）')) {
            if (ent.name.startsWith('.')) continue;
            if (ent.isDirectory()) {
                this._addPack(path.join(this.userDir, ent.name), 'user', '皮肤包 ' + ent.name, errors, byId);
            } else if (ent.isFile() && /\.zip$/i.test(ent.name)) {
                const extracted = this._ensureZipPack(ent.name, errors);
                if (extracted) {
                    keepZipDirs.add(extracted);
                    this._addPack(extracted, 'user', '皮肤包 ' + ent.name, errors, byId);
                }
            }
        }

        const skins = Array.from(byId.values()).sort((a, b) => {
            if (a.order !== b.order) return a.order - b.order;
            if (a.source !== b.source) return a.source === 'builtin' ? -1 : 1;
            return a.id.localeCompare(b.id);
        });
        this._packs = new Map(skins.map(s => [s.id, s]));
        this._cleanupZipCache(keepZipDirs);
        this._last = { skins, errors };
        this._scanned = true;
        return { skins, errors };
    }

    /** 给浏览器/API 的公开皮肤列表（不暴露服务器上的目录路径） */
    clientView() {
        const { skins, errors } = this.scan();
        return {
            ok: true,
            skins: skins.map(s => ({
                id: s.id,
                name: s.name,
                desc: s.desc,
                colors: s.colors.slice(),
                bg: s.bg,
                cssUrl: s.cssUrl,
                source: s.source,
                version: s.version,
                author: s.author,
                order: s.order
            })),
            errors,
            folder: 'data/skins'
        };
    }

    /**
     * 解析 /skins/<id>/<相对路径> 对应的真实文件。
     * 只允许包内存在的、白名单类型的文件；越界/不存在/不支持的扩展名返回 null。
     */
    resolveAsset(id, relPath) {
        if (!this._scanned) this.scan();
        let pack = this._packs.get(String(id == null ? '' : id));
        if (!pack) {
            this.scan();
            pack = this._packs.get(String(id == null ? '' : id));
        }
        if (!pack) return null;

        let rel;
        try { rel = normalizeRelativePath(relPath, 'asset'); } catch { return null; }
        const ext = path.extname(rel).toLowerCase();
        if (!Object.prototype.hasOwnProperty.call(MIME_BY_EXT, ext)) return null;

        const full = path.resolve(pack.dir, ...rel.split('/'));
        if (!(full === pack.dir || full.startsWith(pack.dir + path.sep))) return null;
        let real;
        let st;
        try {
            real = fs.realpathSync(full);
            st = fs.statSync(real);
        } catch { return null; }
        if (!(real === pack.dir || real.startsWith(pack.dir + path.sep))) return null;
        if (!st.isFile()) return null;
        return { file: real, mime: MIME_BY_EXT[ext], size: st.size };
    }
}

module.exports = {
    SkinStore,
    normalizeSkinManifest,
    findPackRoot,
    RESERVED_CORE_IDS,
    MIME_BY_EXT
};
