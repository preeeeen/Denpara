// ======================================================
// src/server.js —— 本地控制面板服务器（多账号）
//   提供面板静态资源、账号/房间/聊天记录/AI/音乐/字体等本地 API 与 SSE 推送。
// ======================================================
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { normalizeDevice } = require('./drrr');
const { normalizeAttachmentUrl, extractImageUrl, parseDrrrCommand } = require('./talk');
const { normalizeBackground, normalizeAiList, normalizeStringList, COMPOSE_MODES, normalizeComposeMode, nextComposeMode, normalizeHourlyStyle, normalizePollIntervalMs, POLL_INTERVAL_MIN_MS, POLL_INTERVAL_MAX_MS } = require('./config');
const { validateCommandAliases, sanitizeCommandAliases, validateCommandReplies, sanitizeCommandReplies, validateCommandFailureReplies, sanitizeCommandFailureReplies } = require('./public/bot-commands.js');
const { validateCustomEvents, sanitizeCustomEvents } = require('./public/bot-events.js');
const Members = require('./members');
const { loadJSONFile, saveJSONFile } = require('./store');
const { Updater } = require('./updater');
const { LanShareServer, hashPassword } = require('./lanshare');
const { WatchBridge } = require('./watch');
const { ImageHost, imageHostPublicView, normalizeImageHostConfig, normalizeImageHostRoot } = require('./imagehost');
const { SkinStore } = require('./skins');
const { applyProxy, publicProxyView, validateProxyPatch } = require('./proxy');

const PUBLIC_DIR = path.join(__dirname, 'public');

/**
 * 合并图床配置（_applySave 用）：
 * - 未出现的字段保持原值（局部保存不会清掉其他字段）；
 * - 字符串字段只接受字符串；headers / extraFields 传空字符串视为「删除该键」；
 * - urlTemplate 支持只改其中一项。
 */
function mergeImageHostConfig(cur, patch) {
    const base = (cur && typeof cur === 'object') ? JSON.parse(JSON.stringify(cur)) : {};
    const next = Object.assign({}, base);
    const p = (patch && typeof patch === 'object') ? patch : {};
    for (const k of ['enabled', 'uploadOnPaste', 'allowPrivate']) {
        if (p[k] !== undefined) next[k] = p[k] === true || p[k] === 'true' || p[k] === 1 || p[k] === 'on';
    }
    for (const k of ['type', 'method', 'fileField', 'maxBytes', 'timeoutMs']) {
        if (p[k] !== undefined) next[k] = p[k];
    }
    if (!next.custom || typeof next.custom !== 'object' || Array.isArray(next.custom)) next.custom = {};
    const pc = p.custom;
    if (pc && typeof pc === 'object' && !Array.isArray(pc)) {
        for (const k of ['url', 'method', 'fileField', 'respUrlPath']) {
            if (pc[k] !== undefined) next.custom[k] = String(pc[k] == null ? '' : pc[k]);
        }
        if (pc.maxBytes !== undefined) next.custom.maxBytes = pc.maxBytes;
        if (pc.allowPrivate !== undefined) next.custom.allowPrivate = pc.allowPrivate === true;
        const pickObj = (src, curObj) => {
            const out = (curObj && typeof curObj === 'object' && !Array.isArray(curObj)) ? { ...curObj } : {};
            if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
            for (const [key, val] of Object.entries(src)) {
                if (!key) continue;
                if (val === '' || val === null) delete out[key];
                else out[key] = String(val);
            }
            return out;
        };
        if (pc.extraFields !== undefined) next.custom.extraFields = pickObj(pc.extraFields, next.custom.extraFields);
        if (pc.headers !== undefined) next.custom.headers = pickObj(pc.headers, next.custom.headers);
        // 面板「请求头」文本框：非空值覆盖、空值保持原值、整行删除才真正删除该键
        if (Array.isArray(pc.headersDelete)) {
            const curH = (next.custom.headers && typeof next.custom.headers === 'object') ? next.custom.headers : {};
            for (const k of pc.headersDelete) {
                if (!k || typeof k !== 'string') continue;
                const keep = pc.headers && typeof pc.headers === 'object' && Object.prototype.hasOwnProperty.call(pc.headers, k) && String(pc.headers[k] || '').trim() !== '';
                if (!keep) delete curH[k];
            }
            next.custom.headers = curH;
        }
    }
    if (p.urlTemplate && typeof p.urlTemplate === 'object' && !Array.isArray(p.urlTemplate)) {
        const curT = (next.urlTemplate && typeof next.urlTemplate === 'object') ? next.urlTemplate : {};
        next.urlTemplate = { ...curT };
        for (const k of ['value', 'format', 'field']) {
            if (p.urlTemplate[k] !== undefined) next.urlTemplate[k] = String(p.urlTemplate[k] == null ? '' : p.urlTemplate[k]);
        }
    }
    const n = normalizeImageHostRoot(next);
    delete n.custom.maxBytes;
    return JSON.parse(JSON.stringify(n));
}

class PanelServer {
    /**
     * @param {object} opts
     * @param {number} opts.port
     * @param {string} opts.host
     * @param {import('./accounts').AccountManager} opts.manager
     */
    constructor(opts) {
        this.port = opts.port;
        this.host = opts.host || '127.0.0.1';
        this.manager = opts.manager;
        this.sseClients = new Map();   // res -> accountId (或 '*' 全局)
        this.soundClients = new Set(); // 全局提示音订阅（所有账号的 talk 事件，轻量只推送提示音所需数据）
        this.server = null;
        // 在线更新：根目录取 manager 的 rootDir，测试时可以注入 opts.updater 或 opts.updateOptions
        const rootDir = this.manager.rootDir || path.join(__dirname, '..');
        const dataDir = this.manager.dataDir || path.join(rootDir, 'data');
        // 皮肤包：内置包在 src/skins/，用户包在 data/skins/（可放文件夹或 .zip，见 src/skins.js）
        this.skins = new SkinStore({
            builtinDir: path.join(__dirname, 'skins'),
            userDir: path.join(dataDir, 'skins')
        });
        try { this.skins.ensureUserDir(); } catch { /* 启动时不阻塞；/api/skins 会重试并报告 */ }
        this.updater = opts.updater || new Updater(Object.assign({
            rootDir,
            dataDir
        }, opts.updateOptions || {}));
        this._updateExitScheduled = false;
        // 局域网分享（可选）：独立模块 src/lanshare.js，只绑定内网地址反代本面板
        this.lanShareServer = null;
        this._lanShareChain = Promise.resolve();
        this.lanShareError = '';
        // 仅测试/特殊部署可注入：让分享服务也绑定 127.0.0.1（正常分享拒绝回环地址）
        this._lanShareAllowLoopback = opts.lanShareAllowLoopback === true;
        this._lanShareHost = opts.lanShareHost || '';
        this._lanShareLogger = opts.lanShareLogger;
        // 一起看视频（独立模块 src/watch.js）：本地配置/媒体代理/B 站解析 + 转发独立同步服务
        this.watch = new WatchBridge({
            dataDir,
            allowLoopbackProxy: opts.watchAllowLoopbackProxy === true,
            logger: opts.watchLogger
        });
        // 图床上传（独立模块 src/imagehost.js）：全局 client.imageHost，自建上传接口
        this.imageHost = new ImageHost(
            () => (this.manager.config && this.manager.config.client && this.manager.config.client.imageHost) || {},
            { rootDir, log: opts.imageHostLogger }
        );
    }

    start() {
        return new Promise((resolve, reject) => {
            this.server = http.createServer((req, res) => this._route(req, res));
            this.server.on('error', (e) => {
                if (e.code === 'EADDRINUSE') reject(new Error(`端口 ${this.port} 被占用，请在 config.json 修改 client.panelPort`));
                else reject(e);
            });
            this.server.listen(this.port, this.host, () => {
                this._syncLanShare().catch(() => { }).finally(() => resolve());
            });
        });
    }

    async stop() {
        this.lanShareError = '';
        const share = this.lanShareServer;
        this.lanShareServer = null;
        if (share) { try { await share.stop(); } catch { } }
        const server = this.server;
        this.server = null;
        if (server) await new Promise((resolve) => { try { server.close(() => resolve()); } catch { resolve(); } });
    }

    // ---------- 局域网分享 ----------

    _lanShareCfg() {
        const c = (this.manager && this.manager.config && this.manager.config.client) || {};
        const raw = c.lanShare && typeof c.lanShare === 'object' ? c.lanShare : {};
        const port = Number(raw.port);
        let credential = null;
        if (raw.credential && typeof raw.credential === 'object') {
            const salt = String(raw.credential.salt || '').toLowerCase();
            const hash = String(raw.credential.hash || '').toLowerCase();
            if (/^[0-9a-f]{32}$/.test(salt) && /^[0-9a-f]{64}$/.test(hash)) credential = { salt, hash };
        }
        return {
            enabled: raw.enabled === true,
            port: Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : 8787,
            requirePassword: raw.requirePassword !== false,
            credential
        };
    }

    _panelActualPort() {
        try {
            const a = this.server && this.server.address();
            if (a && typeof a === 'object' && a.port) return a.port;
        } catch { /* 忽略 */ }
        return Number(this.port) || 5151;
    }

    _lanShareStatus() {
        const cfg = this._lanShareCfg();
        const srv = this.lanShareServer;
        const st = srv ? srv.status() : { running: false, host: '', port: 0, url: '', sessions: [] };
        return {
            enabled: cfg.enabled,
            running: !!st.running,
            host: st.host || '',
            port: cfg.port,
            url: (st.running && st.port) ? `http://${(st.host || '').includes(':') ? '[' + st.host + ']' : st.host}:${st.port}/` : '',
            requirePassword: cfg.requirePassword,
            hasPassword: !!cfg.credential,
            sessions: st.sessions || [],
            error: this.lanShareError || ''
        };
    }

    _syncLanShare() {
        const run = () => this._applyLanShareRuntime();
        this._lanShareChain = this._lanShareChain.then(run, run);
        return this._lanShareChain;
    }

    async _applyLanShareRuntime() {
        const cfg = this._lanShareCfg();
        const old = this.lanShareServer;
        this.lanShareServer = null;
        if (old) { try { await old.stop(); } catch { } }
        this.lanShareError = '';
        if (!cfg.enabled) return;
        if (cfg.requirePassword && !cfg.credential) {
            this.lanShareError = '已开启密码保护，但还没有设置访问密码';
            throw new Error(this.lanShareError);
        }
        let srv;
        try {
            srv = new LanShareServer({
                upstream: `http://127.0.0.1:${this._panelActualPort()}`,
                host: this._lanShareHost || undefined,
                port: cfg.port,
                passwordEnabled: cfg.requirePassword,
                credential: cfg.requirePassword ? cfg.credential : null,
                ttlMinutes: 0,
                allowLoopback: this._lanShareAllowLoopback,
                logger: this._lanShareLogger
            });
            await srv.start();
        } catch (e) {
            this.lanShareError = (e && e.message) || String(e);
            throw e;
        }
        this.lanShareServer = srv;
    }

    async _saveLanShare(body) {
        const c = this.manager.config.client || (this.manager.config.client = {});
        const prevRaw = c.lanShare && typeof c.lanShare === 'object' ? JSON.parse(JSON.stringify(c.lanShare)) : null;
        const cur = this._lanShareCfg();
        const enabled = body.enabled === true;
        const portNum = body.port === undefined ? cur.port : Number(body.port);
        if (!Number.isInteger(portNum) || portNum < 1024 || portNum > 65535) {
            throw new Error('分享端口需为 1024–65535 的整数');
        }
        const requirePassword = body.requirePassword === true;
        const newPwd = typeof body.password === 'string' ? body.password : '';
        let credential = cur.credential;
        if (!requirePassword) credential = null;
        else if (newPwd) credential = hashPassword(newPwd);
        if (enabled && requirePassword && !credential) {
            throw new Error('已勾选「访问需要密码」，请设置访问密码');
        }
        const next = { enabled, port: portNum, requirePassword, credential: requirePassword ? credential : null };
        c.lanShare = next;
        this.manager.saveConfig();
        try {
            await this._syncLanShare();
        } catch (e) {
            // 启动失败（端口占用/无内网地址等）：回滚配置与运行状态，避免一直停在错误配置上
            c.lanShare = prevRaw || { enabled: false, port: 8787, requirePassword: true, credential: null };
            this.manager.saveConfig();
            await this._syncLanShare().catch(() => { });
            if (!this.lanShareError) this.lanShareError = (e && e.message) || String(e);
            throw new Error(this.lanShareError);
        }
        return this._lanShareStatus();
    }

    /** 向订阅指定账号的面板推送 SSE 事件 */
    broadcast(accountId, event, data) {
        // 实时 talk 附带当前所有本地账号的 profile id：前端据此排除“自己面板其它账号”的消息。
        // 不能按显示名判断——同名但不同 user id（例如手机另登的账号）是别人，必须提醒。
        let outData = data;
        if (event === 'talk' && data && typeof data === 'object') {
            const ownAccountIds = this._ownAccountProfileIds();
            if (ownAccountIds.length) outData = { ...data, ownAccountIds };
        }
        const payload = `event: ${event}\ndata: ${JSON.stringify(outData)}\n\n`;
        for (const [res, sub] of this.sseClients) {
            if (sub !== accountId && sub !== '*') continue;
            try { res.write(payload); } catch { }
        }
        // 提示音单独走全局流：面板需要听到所有已开启提示音账号的新消息/进出事件，
        // 而普通聊天 UI 仍然只订阅当前查看的账号。
        if (event === 'talk' && outData && this.soundClients.size) {
            let roomId = '';
            try {
                const rt = this.manager && this.manager.runtimes ? this.manager.runtimes.get(accountId) : null;
                if (rt && typeof rt.colorRoomId === 'function') roomId = String(rt.colorRoomId() || '');
            } catch { /* 忽略 */ }
            const soundPayload = `event: sound-talk\ndata: ${JSON.stringify({ accountId, roomId, talk: outData })}\n\n`;
            for (const soundRes of this.soundClients) {
                try { soundRes.write(soundPayload); } catch { }
            }
        }
    }

    /** 当前所有已登录本地账号的 DRRR profile id（用于实时 talk 附带 ownAccountIds） */
    _ownAccountProfileIds() {
        const out = new Set();
        try {
            const runtimes = this.manager && this.manager.runtimes;
            if (runtimes && typeof runtimes.values === 'function') {
                for (const rt of runtimes.values()) {
                    const id = rt && rt.client && rt.client.profile && rt.client.profile.id;
                    if (id) out.add(String(id));
                }
            }
        } catch { /* 忽略 */ }
        return Array.from(out);
    }

    /** 全局事件（账号列表变化等） */
    broadcastAll(event, data) {
        const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
        for (const res of this.sseClients.keys()) {
            try { res.write(payload); } catch { }
        }
    }

    /** 某账号当前是否正被至少一个面板页面查看 */
    isWatched(accountId) {
        for (const sub of this.sseClients.values()) {
            if (sub === accountId || sub === '*') return true;
        }
        return false;
    }

    _json(res, code, obj) {
        const body = JSON.stringify(obj);
        res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(body);
    }

    async _body(req) {
        return new Promise((resolve, reject) => {
            const chunks = [];
            req.on('data', c => chunks.push(c));
            req.on('end', () => {
                try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
                catch (e) { reject(e); }
            });
            req.on('error', reject);
        });
    }

    /** 带体积上限的 JSON 读取（图床 base64 上传用）；超限立即销毁请求并报错 */
    _bodyLimited(req, limit) {
        const max = Math.max(1024, Number(limit) || 12 * 1024 * 1024);
        return new Promise((resolve, reject) => {
            const chunks = [];
            let size = 0;
            let done = false;
            const fail = (e) => { if (done) return; done = true; try { req.destroy(); } catch { } reject(e); };
            req.on('data', c => {
                size += c.length;
                if (size > max) { fail(new Error('请求体积超过上限')); return; }
                chunks.push(c);
            });
            req.on('end', () => {
                if (done) return;
                done = true;
                try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
                catch (e) { reject(e); }
            });
            req.on('error', (e) => fail(e));
        });
    }

    /** 是否为本机回环请求（读本机 QQ 缓存的接口只允许本机面板访问） */
    _isLocalRequest(req) {
        const a = String((req && req.socket && req.socket.remoteAddress) || '').toLowerCase();
        return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
    }

    /** 启动独立的重启辅助进程：等待旧进程退出、端口释放后，用新代码重新启动 index.js */
    _spawnUpdateRestartHelper() {
        if (this._updateExitScheduled) throw new Error('客户端已经在重启中');
        const root = this.updater.rootDir;
        const port = Number(this.port) || 5151;
        const script = [
            "'use strict';",
            "const { spawn } = require('child_process');",
            "const fs = require('fs'), path = require('path'), net = require('net');",
            `const pid = ${Number(process.pid)}, root = ${JSON.stringify(root)}, port = ${port};`,
            "const wait = ms => new Promise(r => setTimeout(r, ms));",
            "function log(m) { try { fs.mkdirSync(path.join(root, 'data'), { recursive: true }); fs.appendFileSync(path.join(root, 'data', 'update-restart.log'), '[' + new Date().toISOString() + '] ' + m + '\\n'); } catch {} }",
            "function alive() { try { process.kill(pid, 0); return true; } catch { return false; } }",
            "function portFree() { return new Promise(resolve => { let done = false; const s = net.connect({ host: '127.0.0.1', port }); const fin = v => { if (done) return; done = true; try { s.destroy(); } catch {} resolve(v); }; s.once('connect', () => fin(false)); s.once('error', () => fin(true)); setTimeout(() => fin(false), 400); }); }",
            "function launch() {",
            "    try {",
            "        fs.mkdirSync(path.join(root, 'data'), { recursive: true });",
            "        const out = fs.openSync(path.join(root, 'data', 'real-out.log'), 'a');",
            "        const err = fs.openSync(path.join(root, 'data', 'real-err.log'), 'a');",
            "        const child = spawn(process.execPath, ['index.js'], { cwd: root, detached: true, windowsHide: true, stdio: ['ignore', out, err] });",
            "        child.on('error', e => log('启动新版本失败：' + e.message));",
            "        log('已拉起新版本进程 PID ' + child.pid + '（旧 PID ' + pid + '）');",
            "        child.unref();",
            "        try { fs.closeSync(out); fs.closeSync(err); } catch {}",
            "    } catch (e) { log('重启失败：' + e.message); }",
            "}",
            "(async () => {",
            "    const started = Date.now();",
            "    while (alive() && Date.now() - started < 30000) await wait(150);",
            "    await wait(250);",
            "    for (let i = 0; i < 100; i++) { if (await portFree()) break; await wait(200); }",
            "    launch();",
            "    setTimeout(() => process.exit(0), 200);",
            "})().catch(e => { log('重启辅助进程出错：' + (e && e.message || e)); process.exit(1); });",
            "setTimeout(() => { log('重启辅助进程超时退出'); process.exit(0); }, 60000);"
        ].join('\n');
        const child = spawn(process.execPath, ['-e', script], { cwd: root, detached: true, stdio: 'ignore', windowsHide: true });
        child.on('error', () => { });
        child.unref();
    }

    /** 已经返回响应后，稍等片刻让响应发完，再停止账号（落盘）并退出；由辅助进程拉起新版本 */
    _exitForUpdate() {
        if (this._updateExitScheduled) return;
        this._updateExitScheduled = true;
        setTimeout(() => {
            try { this.manager.stopAll(); } catch { }
            try { if (this.server) this.server.close(); } catch { }
            process.exit(0);
        }, 900);
    }

    _static(res, file) {
        let file2 = file === '/' ? 'index.html' : file.replace(/^\/+/, '');
        if (file2.startsWith('public/')) file2 = file2.slice('public/'.length);
        const full = path.join(PUBLIC_DIR, file2);
        if (!full.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('forbidden'); }
        fs.readFile(full, (err, buf) => {
            if (err) { res.writeHead(404); return res.end('not found'); }
            const ext = path.extname(full).toLowerCase();
            const mime = {
                '.html': 'text/html; charset=utf-8',
                '.js': 'text/javascript; charset=utf-8',
                '.css': 'text/css; charset=utf-8',
                '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
                '.gif': 'image/gif', '.webp': 'image/webp',
                '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2',
                '.ttf': 'font/ttf', '.otf': 'font/otf',
                '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4'
            }[ext] || 'application/octet-stream';
            res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
            res.end(buf);
        });
    }

    _htmlAttr(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
            .replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    /** 首页：head 中动态注入当前扫描到的全部皮肤包 CSS（含 data-skin-style 标记，前端刷新时复用） */
    _serveIndex(res) {
        fs.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8', (err, html) => {
            if (err) { res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('index.html 读取失败'); }
            let links = '';
            try {
                const { skins } = this.skins.scan();
                links = skins.map(s => '<link rel="stylesheet" data-skin-style="' + this._htmlAttr(s.id)
                    + '" href="' + this._htmlAttr(s.cssUrl) + '">').join('\n');
            } catch { /* 扫描异常不阻塞面板；前端仍会请求 /api/skins */ }
            const marker = '<!--DENPARA_SKIN_STYLES-->';
            const injected = html.includes(marker)
                ? html.replace(marker, links)
                : html.replace('</head>', links + '\n</head>');
            res.writeHead(200, {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'no-store'
            });
            res.end(injected);
        });
    }

    /** 皮肤包静态资源：/skins/<id>/<包内相对路径>（只提供白名单静态类型，见 src/skins.js） */
    _serveSkinAsset(res, url) {
        const rest = url.pathname.slice('/skins/'.length);
        const slash = rest.indexOf('/');
        if (slash <= 0) { res.writeHead(404); return res.end('not found'); }
        let id;
        let rel;
        try {
            id = decodeURIComponent(rest.slice(0, slash));
            rel = rest.slice(slash + 1).split('/').map(decodeURIComponent).join('/');
        } catch {
            res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
            return res.end('bad request');
        }
        const hit = this.skins.resolveAsset(id, rel);
        if (!hit) { res.writeHead(404); return res.end('not found'); }
        fs.readFile(hit.file, (err, buf) => {
            if (err) { res.writeHead(404); return res.end('not found'); }
            res.writeHead(200, {
                'Content-Type': hit.mime,
                'Content-Length': buf.length,
                'Cache-Control': 'no-store',
                'X-Content-Type-Options': 'nosniff',
                // 皮肤资源本身不应作为可执行文档运行（SVG 被直接打开时也不允许脚本）
                'Content-Security-Policy': "default-src 'none'"
            });
            res.end(buf);
        });
    }

    // ---------- 导入字体（保存在客户端 data/fonts/，随客户端目录一起迁移） ----------
    _fontsDir() {
        return path.join(this.manager.dataDir || path.join(__dirname, '..', 'data'), 'fonts');
    }
    _fontsManifestFile() {
        return path.join(this._fontsDir(), 'index.json');
    }
    _loadFontsManifest() {
        const raw = loadJSONFile(this._fontsManifestFile(), []);
        if (!Array.isArray(raw)) return [];
        return raw.filter(f => f && typeof f === 'object' && f.name && f.file)
            .map(f => ({
                name: String(f.name),
                file: String(f.file),
                family: String(f.family || ''),
                addedAt: Number(f.addedAt) || 0,
                size: Number(f.size) || 0
            }));
    }
    _saveFontsManifest(list) {
        if (!saveJSONFile(this._fontsManifestFile(), list)) throw new Error('写入字体索引失败');
    }
    _fontListPublic(list) {
        return (list || []).map(f => ({ name: f.name, family: f.family, addedAt: f.addedAt, size: f.size }));
    }
    _fontFamilyId(name) {
        let h = 0;
        const s = String(name || 'font');
        for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
        return 'DRRRUser_' + Math.abs(h).toString(36) + '_' + s.replace(/[^\w\u4e00-\u9fa5]/g, '_').slice(0, 16);
    }

    /** 解析目标账号运行时（accountId 来自 body 或 ?account=；缺省取第一个账号） */
    _rt(url, body) {
        const id = (body && (body.accountId || body.account)) || url.searchParams.get('account') || '';
        if (id) return this.manager.getRuntime(String(id));
        const first = this.manager.config.accounts[0];
        return first ? this.manager.getRuntime(first.id) : null;
    }

    async _route(req, res) {
        const url = new URL(req.url, `http://${this.host}:${this.port}`);
        const p = url.pathname;
        try {
            if (req.method === 'GET' && (p === '/' || p === '/index.html' || p === '/public/index.html')) {
                return this._serveIndex(res);
            }
            if (req.method === 'GET' && p === '/api/skins') {
                return this._json(res, 200, this.skins.clientView());
            }
            if (req.method === 'GET' && p.startsWith('/skins/')) {
                return this._serveSkinAsset(res, url);
            }
            if (req.method === 'GET' && p.startsWith('/public/')) {
                return this._static(res, p);
            }
            if (req.method === 'GET' && p === '/favicon.ico') { return this._static(res, 'denpara.png'); }

            // ---- 一起看视频（独立模块 src/watch.js：本地路由 + 转发同步服务；不改动现有账号/音乐等接口）----
            if (p.startsWith('/api/watch') && await this.watch.handle(req, res, url)) return;

            // ---- SSE ----
            if (req.method === 'GET' && p === '/api/sound-stream') {
                res.writeHead(200, {
                    'Content-Type': 'text/event-stream; charset=utf-8',
                    'Cache-Control': 'no-store',
                    'Connection': 'keep-alive',
                    'Access-Control-Allow-Origin': '*'
                });
                res.write('retry: 3000\n\n');
                this.soundClients.add(res);
                req.on('close', () => this.soundClients.delete(res));
                return;
            }
            if (req.method === 'GET' && p === '/api/stream') {
                const rt = this._rt(url);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                res.writeHead(200, {
                    'Content-Type': 'text/event-stream',
                    'Cache-Control': 'no-store',
                    'Connection': 'keep-alive',
                    'Access-Control-Allow-Origin': '*'
                });
                res.write(`event: state\ndata: ${JSON.stringify(rt.snapshot())}\n\n`);
                res.write(`event: logback\ndata: ${JSON.stringify(rt.ai.aiLogBuf.slice(-100))}\n\n`);
                res.write(`event: logbackTalks\ndata: ${JSON.stringify(rt.recentHistory(80))}\n\n`);
                this.sseClients.set(res, rt.id);
                req.on('close', () => this.sseClients.delete(res));
                return;
            }

            // ---- 图床上传（全局 client.imageHost；自建上传接口）----
            if (p.startsWith('/api/imagehost')) {
                if (req.method === 'GET' && p === '/api/imagehost/status') {
                    if (!this.manager.config.client) this.manager.config.client = {};
                    const imageHost = imageHostPublicView(this.manager.config.client.imageHost);
                    return this._json(res, 200, { ok: true, ...this.imageHost.status(), imageHost });
                }
                if (req.method === 'POST' && p === '/api/imagehost/upload') {
                    let body;
                    try { body = await this._bodyLimited(req, (this.imageHost.cfg().maxBytes * 2) + 1024 * 1024); }
                    catch (e) { return this._json(res, 413, { ok: false, error: (e && e.message) || '请求体积过大' }); }
                    const r = await this.imageHost.uploadFromDataUrl(body && body.dataUrl);
                    // 失败统一用 200 + { ok:false, error, status }：前端 post() 只按 HTTP 200 解析，
                    // 若返回 400，浏览器层会把 JSON 丢掉，面板就永远看不到 error 原文。
                    return this._json(res, 200, r);
                }
                if (req.method === 'POST' && p === '/api/imagehost/upload-local') {
                    // 读的是面板所在机器的 QQ 缓存：只允许本机页面/回环访问，不做局域网转发
                    if (!this._isLocalRequest(req)) {
                        return this._json(res, 403, { ok: false, error: '只能从本机面板读取 QQ 缓存图片' });
                    }
                    // 只接 JSON：跨站 text/plain 简单请求不能触发本地文件读取，JSON 预检本服务不响应
                    const ctype = String(req.headers['content-type'] || '').toLowerCase();
                    if (!ctype.startsWith('application/json')) {
                        return this._json(res, 415, { ok: false, error: '请求必须使用 application/json' });
                    }
                    let body;
                    try { body = await this._bodyLimited(req, 64 * 1024); }
                    catch (e) { return this._json(res, 413, { ok: false, error: (e && e.message) || '请求体积过大' }); }
                    const r = await this.imageHost.uploadFromLocalPath(body && body.path);
                    return this._json(res, 200, r);
                }
                if (req.method === 'POST' && p === '/api/imagehost/test') {
                    let body = {};
                    try { body = await this._bodyLimited(req, 256 * 1024); } catch { body = {}; }
                    const r = await this.imageHost.test(body && body.dataUrl);
                    return this._json(res, 200, r);
                }
                return this._json(res, 404, { ok: false, error: '未知的图床接口' });
            }
            // ---- 导入字体（保存在 data/fonts/，换客户端时随 data/ 一起迁移）----
            if (p === '/api/fonts/file') {
                if (req.method !== 'GET') return this._json(res, 405, { ok: false, error: 'method not allowed' });
                const name = url.searchParams.get('name') || '';
                const item = this._loadFontsManifest().find(f => f.name === name);
                if (!item) return this._json(res, 404, { ok: false, error: '字体不存在' });
                const dir = path.resolve(this._fontsDir());
                const full = path.resolve(dir, item.file);
                if (!full.startsWith(dir + path.sep)) return this._json(res, 400, { ok: false, error: '字体路径无效' });
                return fs.readFile(full, (err, buf) => {
                    if (err) return this._json(res, 404, { ok: false, error: '字体文件不存在' });
                    const ext = path.extname(full).toLowerCase();
                    const mime = { '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2' }[ext] || 'application/octet-stream';
                    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
                    res.end(buf);
                });
            }
            if (p === '/api/fonts') {
                if (req.method === 'GET') {
                    const list = this._loadFontsManifest();
                    return this._json(res, 200, { ok: true, fonts: this._fontListPublic(list), dir: 'data/fonts' });
                }
                if (req.method === 'POST') {
                    const body = await this._body(req);
                    const action = body.action || 'add';
                    const list = this._loadFontsManifest();
                    if (action === 'add') {
                        let name = String(body.name == null ? '' : body.name).trim();
                        name = name.replace(/\.(ttf|otf|woff|woff2)$/i, '').trim();
                        if (!name) return this._json(res, 400, { ok: false, error: '字体名称不能为空' });
                        if (name.length > 80) return this._json(res, 400, { ok: false, error: '字体名称不能超过 80 个字符' });
                        if (/[\\/:*?"<>|\r\n]/.test(name)) return this._json(res, 400, { ok: false, error: '字体名称包含非法字符' });
                        if (list.some(f => f.name === name)) return this._json(res, 409, { ok: false, error: '已存在同名字体，请先删除或重命名文件' });
                        let ext = String(body.ext || '').toLowerCase();
                        if (ext && !ext.startsWith('.')) ext = '.' + ext;
                        if (!['.ttf', '.otf', '.woff', '.woff2'].includes(ext)) {
                            return this._json(res, 400, { ok: false, error: '仅支持 .ttf / .otf / .woff / .woff2 字体文件' });
                        }
                        const b64 = String(body.data || '').replace(/^data:[^;]+;base64,/, '');
                        if (!b64) return this._json(res, 400, { ok: false, error: '字体内容为空' });
                        let buf;
                        try { buf = Buffer.from(b64, 'base64'); } catch { return this._json(res, 400, { ok: false, error: '字体数据无效' }); }
                        if (!buf.length) return this._json(res, 400, { ok: false, error: '字体内容为空' });
                        if (buf.length > 20 * 1024 * 1024) return this._json(res, 400, { ok: false, error: '字体文件不能超过 20MB' });
                        const dir = this._fontsDir();
                        fs.mkdirSync(dir, { recursive: true });
                        const file = `font-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}${ext}`;
                        const full = path.join(dir, file);
                        fs.writeFileSync(full, buf);
                        const font = {
                            name,
                            file,
                            family: String(body.family || '').trim() || this._fontFamilyId(name),
                            addedAt: Number(body.addedAt) || Date.now(),
                            size: buf.length
                        };
                        list.push(font);
                        try { this._saveFontsManifest(list); }
                        catch (e) { try { fs.unlinkSync(full); } catch { } return this._json(res, 500, { ok: false, error: e.message }); }
                        return this._json(res, 200, { ok: true, font: { name: font.name, family: font.family, addedAt: font.addedAt, size: font.size }, fonts: this._fontListPublic(list) });
                    }
                    if (action === 'delete') {
                        const name = String(body.name == null ? '' : body.name).trim();
                        const item = list.find(f => f.name === name);
                        if (!item) return this._json(res, 200, { ok: true, fonts: this._fontListPublic(list) });
                        const next = list.filter(f => f !== item);
                        const dir = path.resolve(this._fontsDir());
                        const full = path.resolve(dir, item.file);
                        if (full.startsWith(dir + path.sep)) { try { fs.unlinkSync(full); } catch { } }
                        this._saveFontsManifest(next);
                        return this._json(res, 200, { ok: true, fonts: this._fontListPublic(next) });
                    }
                    return this._json(res, 400, { ok: false, error: '未知 action（add / delete）' });
                }
            }

            // ---- 客户端全局设置（所有账号 / 房间共享）----
            if (req.method === 'POST' && p === '/api/client/config') {
                const body = await this._body(req);
                let nextPollIntervalMs = null;
                if (body.pollIntervalMs !== undefined) {
                    const n = Number(body.pollIntervalMs);
                    if (!Number.isFinite(n) || !Number.isInteger(n) || n < POLL_INTERVAL_MIN_MS || n > POLL_INTERVAL_MAX_MS) {
                        return this._json(res, 400, { ok: false, error: '兼容轮询间隔需为 5–3600 秒之间的整数' });
                    }
                    nextPollIntervalMs = n;
                }
                const c = this.manager.config.client || (this.manager.config.client = {});
                let nextProxy = null;
                if (body.proxy !== undefined) {
                    const pr = validateProxyPatch(body.proxy, c.proxy);
                    if (!pr.ok) return this._json(res, 400, { ok: false, error: pr.error });
                    nextProxy = pr.proxy;
                }
                if (body.syncListen !== undefined) c.syncListen = !!body.syncListen;
                if (body.soundEffects !== undefined) c.soundEffects = !!body.soundEffects;
                if (body.muteKnockSound !== undefined) c.muteKnockSound = !!body.muteKnockSound;
                if (body.mentionSound !== undefined) c.mentionSound = !!body.mentionSound;
                if (body.chatQuote !== undefined) c.chatQuote = !!body.chatQuote;
                if (body.useDenparaAvatar !== undefined) c.useDenparaAvatar = !!body.useDenparaAvatar;
                if (body.imageHost !== undefined && body.imageHost && typeof body.imageHost === 'object' && !Array.isArray(body.imageHost)) {
                    c.imageHost = mergeImageHostConfig(c.imageHost, body.imageHost);
                }
                if (nextPollIntervalMs !== null) this.manager.applyPollInterval(nextPollIntervalMs);
                if (nextProxy) {
                    c.proxy = nextProxy;
                    applyProxy(nextProxy, { force: true });
                }
                this.manager.saveConfig();
                for (const id of this.manager.runtimes.keys()) this.manager.pushState(id);
                return this._json(res, 200, { ok: true, client: { pollIntervalMs: normalizePollIntervalMs(c.pollIntervalMs), proxy: publicProxyView(c.proxy), syncListen: c.syncListen !== false, soundEffects: c.soundEffects !== false, muteKnockSound: c.muteKnockSound === true, mentionSound: c.mentionSound !== false, chatQuote: c.chatQuote !== false, useDenparaAvatar: c.useDenparaAvatar === true } });
            }

            // ---- 局域网分享（独立内网端口的开关/端口/密码；主面板只在本机操作）----
            if (req.method === 'GET' && p === '/api/lanshare') {
                return this._json(res, 200, { ok: true, lanShare: this._lanShareStatus() });
            }
            if (req.method === 'POST' && p === '/api/lanshare') {
                const body = await this._body(req);
                try {
                    const lanShare = await this._saveLanShare(body || {});
                    return this._json(res, 200, { ok: true, lanShare });
                } catch (e) {
                    return this._json(res, 400, { ok: false, error: (e && e.message) || String(e), lanShare: this._lanShareStatus() });
                }
            }

            // ---- 检查更新 / 下载更新：GitHub 分支版本号 + 敏感信息复制 + 覆盖程序文件 ----
            if (req.method === 'GET' && p === '/api/update/status') {
                return this._json(res, 200, { ok: true, ...this.updater.getStatus() });
            }
            if (req.method === 'POST' && p === '/api/update/check') {
                try {
                    const r = await this.updater.checkForUpdates();
                    return this._json(res, 200, r);
                } catch (e) {
                    return this._json(res, 400, { ok: false, error: (e && e.message) || String(e) });
                }
            }
            if (req.method === 'POST' && p === '/api/update/install') {
                let frozen = false;
                try {
                    const r = await this.updater.installUpdate({
                        onBeforeActivate: () => {
                            try { this.manager.stopAll(); } finally { frozen = true; }
                        }
                    });
                    if (!r || !r.ok) return this._json(res, 400, r || { ok: false, error: '更新失败' });
                    if (!r.updated) return this._json(res, 200, { ...r, restarting: false });
                    let restarting = false;
                    let restartError = '';
                    if (this.updater.restart !== false) {
                        try {
                            this._spawnUpdateRestartHelper();
                            this.updater.markRestarting();
                            restarting = true;
                        } catch (e) { restartError = (e && e.message) || String(e); }
                    }
                    this._json(res, 200, { ...r, restarting, restartError });
                    if (restarting) this._exitForUpdate();
                    return;
                } catch (e) {
                    let restarting = false;
                    if (frozen && this.updater.restart !== false) {
                        // 账号循环已为落盘而停止；如果后续复制/覆盖失败，旧目录已回滚，重启旧版本恢复运行
                        try { this._spawnUpdateRestartHelper(); restarting = true; } catch { }
                    }
                    this._json(res, 400, { ok: false, error: (e && e.message) || String(e), restarting, state: this.updater.getStatus() });
                    if (restarting) this._exitForUpdate();
                    return;
                }
            }

            // ---- 账号列表 / 增删改状态 ----
            if (req.method === 'GET' && p === '/api/accounts') {
                return this._json(res, 200, { ok: true, accounts: this.manager.listAccounts() });
            }
            if (req.method === 'POST' && p === '/api/accounts') {
                const body = await this._body(req);
                const action = body.action || 'add';
                if (action === 'add') {
                    const acc = this.manager.addAccount({
                        type: body.type === 'bot' ? 'bot' : 'chat',
                        label: body.label || '',
                        account: body.account || {},
                        avatarPalette: body.avatarPalette || (body.account && body.account.avatarPalette) || ''
                    });
                    return this._json(res, 200, { ok: true, account: acc, accounts: this.manager.listAccounts() });
                }
                if (action === 'remove') {
                    const r = this.manager.removeAccount(String(body.id || ''));
                    return this._json(res, r.ok ? 200 : 400, { ...r, accounts: this.manager.listAccounts() });
                }
                if (action === 'mode') {
                    const mode = body.mode === 'standby' ? 'half' : body.mode;
                    if (!['online', 'half', 'full', 'offline'].includes(mode)) {
                        return this._json(res, 400, { ok: false, error: '未知状态' });
                    }
                    const r = this.manager.setMode(String(body.id || ''), mode);
                    return this._json(res, r.ok ? 200 : 400, { ...r, accounts: this.manager.listAccounts() });
                }
                if (action === 'read') {
                    return this._json(res, 200, this.manager.markRead(String(body.id || '')));
                }
                if (action === 'reorder') {
                    const r = this.manager.reorderAccounts(body.ids || []);
                    return this._json(res, 200, r);
                }
                if (action === 'background') {
                    const r = this.manager.setBackground(String(body.id || ''), body.background || {
                        colorOn: body.colorOn, color: body.color, textOn: body.textOn,
                        textColor: body.textColor, textOpacity: body.textOpacity, textSize: body.textSize,
                        mode: body.mode
                    });
                    return this._json(res, r.ok ? 200 : 400, r);
                }
                if (action === 'avatar') {
                    const r = this.manager.setAvatarPalette(String(body.id || ''), body.paletteId);
                    return this._json(res, r.ok ? 200 : 400, r);
                }
                if (action === 'sound') {
                    const r = this.manager.setAccountSoundEffects(String(body.id || ''), !!body.enabled);
                    return this._json(res, r.ok ? 200 : 400, r);
                }
                if (action === 'label') {
                    const cfg = this.manager.getAccountConfig(String(body.id || ''));
                    if (!cfg) return this._json(res, 400, { ok: false, error: '账号不存在' });
                    cfg.label = String(body.label || '').trim() || cfg.account.name || cfg.label || cfg.id;
                    this.manager.saveConfig();
                    this.manager.accountsChanged();
                    this.manager.pushState(cfg.id);
                    return this._json(res, 200, { ok: true, accounts: this.manager.listAccounts() });
                }
                return this._json(res, 400, { ok: false, error: '未知 action' });
            }

            // ---- 状态 ----
            if (req.method === 'GET' && p === '/api/state') {
                const rt = this._rt(url);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                return this._json(res, 200, rt.snapshot());
            }

            // ---- 分页历史 ----
            if (req.method === 'GET' && p === '/api/history/rooms') {
                const rt = this._rt(url);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                return this._json(res, 200, { ok: true, rooms: rt.listHistoryRooms(), activeRoom: rt.activeRoomKey || '' });
            }
            if (req.method === 'GET' && p === '/api/history/log') {
                // 前端聊天记录查看器：只读返回某个房间的全部聊天记录（查看器格式，含名字/TC/时间/颜色），不触发导出下载
                const rt = this._rt(url);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                const roomKey = url.searchParams.get('room') || '';
                return this._json(res, 200, { ok: true, ...rt.exportRich(roomKey) });
            }
            if (req.method === 'GET' && p === '/api/history') {
                const rt = this._rt(url);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                const beforeTs = Number(url.searchParams.get('beforeTs') || 0);
                const beforeRaw = url.searchParams.get('before');
                const before = beforeRaw === null || beforeRaw === '' ? null : Number(beforeRaw);
                const limit = Number(url.searchParams.get('limit') || 100);
                const room = url.searchParams.get('room') || '';
                return this._json(res, 200, { ok: true, ...rt.getHistory({ beforeTs, before, limit, room }) });
            }

            // ---- 发送 ----
            if (req.method === 'POST' && p === '/api/send') {
                const body = await this._body(req);
                const rt = this._rt(url, body);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                if (rt.mode !== 'online' && rt.mode !== 'half') {
                    return this._json(res, 400, { ok: false, error: rt.mode === 'full' ? '账号处于全静默，禁止发送消息' : '账号已下线' });
                }
                let text = String(body.text || '').trim();
                let attachmentUrl = normalizeAttachmentUrl(body.url || '');
                if (!attachmentUrl && text) attachmentUrl = extractImageUrl(text);
                if (attachmentUrl && !/^https?:\/\//i.test(attachmentUrl)) {
                    if (/^\/\//.test(attachmentUrl)) attachmentUrl = 'https:' + attachmentUrl;
                    else if (/^www\./i.test(attachmentUrl)) attachmentUrl = 'https://' + attachmentUrl;
                    else return this._json(res, 400, { ok: false, error: 'URL 需要以 http:// 或 https:// 开头' });
                }
                if (!text && !attachmentUrl) return this._json(res, 400, { ok: false, error: '消息为空' });
                const composeMode = body.mode === undefined || body.mode === null || body.mode === ''
                    ? '' : String(body.mode).trim().toLowerCase();
                if (composeMode && !COMPOSE_MODES.includes(composeMode)) {
                    return this._json(res, 400, { ok: false, error: '未知的发言模式' });
                }
                if (composeMode === 'action' && (body.to || attachmentUrl)) {
                    return this._json(res, 400, { ok: false, error: '动作模式（/me）只能发送公开文字消息，不能私聊或附带链接' });
                }
                let to = body.to || null;
                let toName = String(body.toName || '').trim();
                if (to) {
                    if (!/^[a-f0-9]{32}$/i.test(to)) {
                        const u = await rt.client.findUser(to, true);
                        if (!u) return this._json(res, 400, { ok: false, error: `找不到用户 ${to}` });
                        if (!toName) toName = u.name || String(body.to);
                        to = u.id;
                    } else {
                        const users = (rt.client.room && rt.client.room.users) || [];
                        const hit = users.find(u => u.id === to);
                        if (hit && !toName) toName = hit.name || '';
                        else if (!toName && typeof body.to === 'string' && body.to !== to) toName = String(body.to);
                    }
                } else {
                    toName = '';
                }
                let outboundText = text;
                if (composeMode === 'action' && !parseDrrrCommand(outboundText)) {
                    outboundText = '/me ' + outboundText.replace(/\s+/g, ' ').trim();
                }
                // DRRR 本体硬性要求「带附件时正文不能为空」，否则整条被拒。
                // 面板只贴了图、没打字时补一个「.」占位（用户可见，也能看出这是配图文案）。
                if (attachmentUrl && !outboundText.trim()) outboundText = '.';
                const sendOpts = { to, toName, url: attachmentUrl, reliable: true };
                if (composeMode === 'normal') sendOpts.forceQuiet = false;
                else if (composeMode === 'quiet') sendOpts.forceQuiet = true;
                else if (composeMode === 'action') sendOpts.forceQuiet = false;
                else sendOpts.forceQuiet = body.quiet === undefined ? null : !!body.quiet;
                // reliable：发完等房间回显确认真的上了墙；限速/网络错误/未确认时自动重发（同一 X-Request-ID 幂等）
                const sent = await rt.ai.sendAsBot(outboundText, sendOpts);
                return this._json(res, 200, {
                    ok: true, url: attachmentUrl,
                    confirmed: !sent || sent.confirmed !== false,
                    alreadySent: !!(sent && sent.alreadySent),
                    attempts: (sent && Number(sent.attempts)) || 1,
                    talkId: (sent && sent.talkId) || '',
                    mentionIds: (sent && Array.isArray(sent.mentionIds)) ? sent.mentionIds : [],
                    native: (sent && sent.native) || '',
                    feedback: (sent && sent.feedback) || '',
                    left: !!(sent && sent.left)
                });
            }

            // ---- AI 配置预设（全局；每个预设包含人设 / 模型与 API / 触发规则等）----
            if (p === '/api/ai/presets') {
                if (req.method === 'GET') {
                    return this._json(res, 200, { ok: true, presets: this._loadAiPresets().map(preset => this._presetSummary(preset)) });
                }
                if (req.method === 'POST') {
                    const body = await this._body(req);
                    const action = body.action || '';
                    const rt = this._rt(url, body);
                    if (action === 'save' || action === 'apply') {
                        if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                        if (rt.type !== 'bot') return this._json(res, 400, { ok: false, error: '只有 bot 账号可以使用 AI 预设' });
                    }
                    try {
                        if (action === 'save') {
                            const name = String(body.name || '').trim().slice(0, 60);
                            if (!name) return this._json(res, 400, { ok: false, error: '预设名称不能为空' });
                            const presetAi = this._preparePresetAi(body.ai, rt);
                            if (!presetAi.ais.length) return this._json(res, 400, { ok: false, error: '预设里至少要包含一个 AI' });
                            const list = this._loadAiPresets();
                            const now = Date.now();
                            let item = list.find(x => x && x.name === name);
                            if (item) {
                                item.updatedAt = now;
                                item.ai = presetAi;
                            } else {
                                item = {
                                    id: 'preset-' + now.toString(36) + '-' + Math.random().toString(36).slice(2, 6),
                                    name, createdAt: now, updatedAt: now, ai: presetAi
                                };
                                list.unshift(item);
                            }
                            this._saveAiPresets(list);
                            // 保存预设时，顺手把当前表单的 AI 配置同步到当前账号，避免还要再点一遍保存
                            this._applySave(rt, { ai: presetAi });
                            return this._json(res, 200, { ok: true, applied: true, preset: this._presetSummary(item), presets: list.map(x => this._presetSummary(x)) });
                        }
                        if (action === 'apply') {
                            const item = this._loadAiPresets().find(x => x && x.id === String(body.id || ''));
                            if (!item) return this._json(res, 404, { ok: false, error: '预设不存在' });
                            const presetAi = this._preparePresetAi(item.ai, rt);
                            if (!presetAi.ais.length) return this._json(res, 400, { ok: false, error: '预设里没有可用的 AI' });
                            this._applySave(rt, { ai: presetAi });
                            return this._json(res, 200, { ok: true, applied: true, preset: this._presetSummary(item) });
                        }
                        if (action === 'delete') {
                            const id = String(body.id || '');
                            const list = this._loadAiPresets();
                            const next = list.filter(x => x && x.id !== id);
                            this._saveAiPresets(next);
                            return this._json(res, 200, { ok: true, presets: next.map(x => this._presetSummary(x)) });
                        }
                        return this._json(res, 400, { ok: false, error: '未知 action（save / apply / delete）' });
                    } catch (e) {
                        return this._json(res, 400, { ok: false, error: e.message });
                    }
                }
            }

            // ---- Bot 配置预设（全局独立文件 data/bot-presets.json；与 AI 预设完全分离）----
            if (p === '/api/bot/presets') {
                if (req.method === 'GET') {
                    return this._json(res, 200, { ok: true, presets: this._loadBotPresets().map(preset => this._botPresetSummary(preset)) });
                }
                if (req.method === 'POST') {
                    const body = await this._body(req);
                    const action = body.action || '';
                    const rt = this._rt(url, body);
                    if (action === 'save' || action === 'apply') {
                        if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                        if (rt.type !== 'bot') return this._json(res, 400, { ok: false, error: '只有 bot 账号可以使用 Bot 预设' });
                    }
                    try {
                        if (action === 'save') {
                            const name = String(body.name || '').trim();
                            if (!name) return this._json(res, 400, { ok: false, error: 'Bot 预设名称不能为空' });
                            if (name.length > 60) return this._json(res, 400, { ok: false, error: 'Bot 预设名称不能超过 60 个字符' });
                            const presetAi = this._prepareBotPreset(body.ai, rt);
                            const list = this._loadBotPresets();
                            const now = Date.now();
                            let item = list.find(x => x && x.name === name);
                            if (item) {
                                item.updatedAt = now;
                                item.ai = presetAi;
                            } else {
                                item = {
                                    id: 'bot-preset-' + now.toString(36) + '-' + Math.random().toString(36).slice(2, 6),
                                    name, createdAt: now, updatedAt: now, ai: presetAi
                                };
                                list.unshift(item);
                            }
                            this._saveBotPresets(list);
                            // 保存预设时同步应用到当前账号（只写 Bot 字段）
                            this._applySave(rt, { ai: presetAi });
                            return this._json(res, 200, { ok: true, applied: true, preset: this._botPresetSummary(item), presets: list.map(x => this._botPresetSummary(x)) });
                        }
                        if (action === 'apply') {
                            const item = this._loadBotPresets().find(x => x && x.id === String(body.id || ''));
                            if (!item) return this._json(res, 404, { ok: false, error: 'Bot 预设不存在' });
                            const presetAi = this._prepareBotPreset(item.ai, rt);
                            this._applySave(rt, { ai: presetAi });
                            return this._json(res, 200, { ok: true, applied: true, preset: this._botPresetSummary(item) });
                        }
                        if (action === 'delete') {
                            const id = String(body.id || '');
                            const list = this._loadBotPresets();
                            if (!list.some(x => x && x.id === id)) return this._json(res, 404, { ok: false, error: 'Bot 预设不存在' });
                            const next = list.filter(x => x && x.id !== id);
                            this._saveBotPresets(next);
                            return this._json(res, 200, { ok: true, presets: next.map(x => this._botPresetSummary(x)) });
                        }
                        return this._json(res, 400, { ok: false, error: '未知 action（save / apply / delete）' });
                    } catch (e) {
                        return this._json(res, (e && e.statusCode) || 400, { ok: false, error: e.message });
                    }
                }
            }

            // ---- AI 控制 / 保存配置 ----
            if (req.method === 'POST' && p === '/api/ai') {
                const body = await this._body(req);
                const rt = this._rt(url, body);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                const a = body.action;
                const cfg = rt.cfg;

                if (a === 'enable') {
                    if (rt.type !== 'bot') return this._json(res, 400, { ok: false, error: '聊天账号没有 AI 引擎' });
                    cfg.ai.enabled = true;
                    this.manager.saveConfig();
                    this.manager.pushState(rt.id);
                    return this._json(res, 200, { ok: true });
                }
                if (a === 'disable') {
                    if (rt.type !== 'bot') return this._json(res, 400, { ok: false, error: '聊天账号没有 AI 引擎' });
                    cfg.ai.enabled = false;
                    this.manager.saveConfig();
                    this.manager.pushState(rt.id);
                    return this._json(res, 200, { ok: true });
                }
                if (a === 'autoSend') {
                    if (rt.type !== 'bot') return this._json(res, 400, { ok: false, error: '聊天账号没有 AI 引擎' });
                    cfg.ai.autoSend = !(cfg.ai.autoSend !== false);
                    this.manager.saveConfig();
                    this.manager.pushState(rt.id);
                    return this._json(res, 200, { ok: true, autoSend: cfg.ai.autoSend });
                }
                if (a === 'meMode') {
                    const curOn = rt.type === 'bot' ? (cfg.ai.meMode !== false) : (cfg.ai.meMode === true);
                    cfg.ai.meMode = !curOn;
                    this.manager.saveConfig();
                    this.manager.pushState(rt.id);
                    return this._json(res, 200, { ok: true, meMode: cfg.ai.meMode });
                }
                if (a === 'composeMode') {
                    let next;
                    if (body.mode !== undefined) {
                        next = String(body.mode || '').trim().toLowerCase();
                        if (!COMPOSE_MODES.includes(next)) return this._json(res, 400, { ok: false, error: '未知的发言模式' });
                    } else {
                        next = nextComposeMode(cfg.ai.composeMode, cfg.ai.meMode === true);
                    }
                    cfg.ai.composeMode = next;
                    this.manager.saveConfig();
                    this.manager.pushState(rt.id);
                    return this._json(res, 200, { ok: true, composeMode: next });
                }
                if (a === 'clear') {
                    rt.ai.clearMemory();
                    return this._json(res, 200, { ok: true });
                }
                if (a === 'diaryCheck') {
                    try {
                        const r = await rt.ai.checkMissingDiaries({ reason: '手动' });
                        return this._json(res, 200, { ok: true, ...r });
                    } catch (e) {
                        return this._json(res, 400, { ok: false, error: e.message });
                    }
                }
                if (a === 'summary') {
                    rt.ai.triggerDailySummary({ force: true, label: '手动' }).catch(() => { });
                    return this._json(res, 200, { ok: true });
                }
                if (a === 'relogin') {
                    rt.requestRelogin('🔄 手动重新登录...');
                    return this._json(res, 200, { ok: true });
                }
                if (a === 'save') {
                    const pl = body.payload || {};
                    const needRelogin = this._applySave(rt, pl);
                    return this._json(res, 200, { ok: true, relogin: needRelogin });
                }
                return this._json(res, 400, { ok: false, error: '未知 action' });
            }

            // ---- 管理 ----
            if (req.method === 'POST' && p === '/api/mod') {
                const body = await this._body(req);
                const rt = this._rt(url, body);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                const method = { kick: 'kickMember', ban: 'banRoomMember', unban: 'unbanRoomMember', host: 'transferHost' }[body.action];
                if (!method) return this._json(res, 400, { ok: false, error: '未知 action' });
                try {
                    const r = await rt.roomActions[method](body.name, { source: 'ui' });
                    if (!r.ok) return this._json(res, 400, { ok: false, error: r.error, code: r.code });
                    return this._json(res, 200, { ok: true, code: r.code, target: r.target });
                } catch (e) {
                    return this._json(res, 400, { ok: false, error: e.message });
                }
            }

            // ---- 大厅 / 房间 ----
            if (req.method === 'GET' && p === '/api/lounge') {
                const rt = this._rt(url);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                // 未登录/全静默的账号没有 DRRR 会话，直接请求大厅只会得到 HTTP 401；这里给出明确原因并尽量自动补登录
                if (rt.mode === 'offline' || rt.mode === 'full') {
                    return this._json(res, 400, {
                        ok: false,
                        error: rt.mode === 'full' ? '账号处于全静默（不登录/不收发），请先切换为在线或半静默再打开大厅' : '账号已下线，请先上线再打开大厅'
                    });
                }
                if (!rt.client.profile || !rt.client.sessionValid) {
                    if (!rt._loginInFlight) rt._ensureLoggedIn().catch(() => { });
                    return this._json(res, 400, {
                        ok: false,
                        error: rt._loginInFlight ? '账号正在登录（解 PoW 中），请稍候再打开大厅' : '账号尚未登录，正在尝试登录，请稍候再试'
                    });
                }
                try {
                    const lounge = await rt.client.loungeJSON(true);
                    const rooms = (lounge.rooms || []).map(r => {
                        const roomId = r.roomId || r.id || '';
                        const mapUser = (u) => {
                            if (!u) return null;
                            let color = '';
                            try { color = roomId ? rt.colorBook.assign(roomId, u) : ''; } catch { /* 忽略 */ }
                            return {
                                id: u.id || '',
                                name: u.name || '',
                                icon: u.icon || '',
                                tripcode: u.tripcode || '',
                                device: u.device || '',
                                color
                            };
                        };
                        const host = mapUser(r.host);
                        const users = (Array.isArray(r.users) ? r.users : []).map(mapUser).filter(Boolean);
                        return {
                            roomId,
                            name: r.name || '',
                            language: r.language || '',
                            total: r.total,
                            limit: r.limit,
                            host: host ? host.name : '',
                            hostUser: host,
                            since: Number(r.since) || 0,
                            description: String(r.description || ''),
                            musicRoom: !!r.musicRoom,
                            gameRoom: !!r.gameRoom,
                            adultRoom: !!r.adultRoom,
                            staticRoom: !!r.staticRoom,
                            users
                        };
                    });
                    return this._json(res, 200, { ok: true, rooms });
                } catch (e) {
                    const msg = String((e && e.message) || '');
                    if (/HTTP\s+(401|403)\b/.test(msg)) {
                        // 会话已过期：走显式重登流程（一次性），不再唤醒周期任务
                        rt.requestRelogin('🔐 读取大厅时发现登录会话已失效（' + msg + '），自动重新登录...');
                        return this._json(res, 400, { ok: false, error: '登录会话已失效，正在自动重新登录，请稍候再打开大厅' });
                    }
                    return this._json(res, 400, { ok: false, error: e.message });
                }
            }
            if (req.method === 'POST' && p === '/api/room') {
                const body = await this._body(req);
                const rt = this._rt(url, body);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                if (rt.mode === 'offline' || rt.mode === 'full') {
                    return this._json(res, 400, { ok: false, error: rt.mode === 'full' ? '账号处于全静默，暂不可操作房间' : '账号已下线，请先上线' });
                }
                try {
                    if (body.action === 'create') {
                        const nm = String(body.name || '').trim();
                        if (!nm) return this._json(res, 400, { ok: false, error: '请填写房间名' });
                        if (rt.client.currentRoom) await rt.manualLeave({ stayOut: true });
                        const theme = ['description', 'dark', 'light'].includes(body.theme) ? body.theme : 'dark';
                        const music = body.music !== false;
                        const r = await rt.client.createRoom({
                            name: nm,
                            description: body.description,
                            limit: body.limit,
                            language: body.language,
                            theme,
                            music,
                            musicFullMode: music && body.musicFullMode === true,
                            adult: body.adult === true,
                            hidden: body.hidden === true
                        });
                        rt._afterEnterRoom();
                        return this._json(res, 200, { ok: true, room: { id: rt.roomKey(r.room), name: (r.room && r.room.name) || nm } });
                    }
                    if (body.action === 'leave') {
                        await rt.manualLeave();
                        return this._json(res, 200, { ok: true });
                    }
                    if (body.action === 'join') {
                        if (!body.id) return this._json(res, 400, { ok: false, error: '缺少房间 ID' });
                        await rt.manualJoin(body.id);
                        return this._json(res, 200, { ok: true });
                    }
                    if (body.action === 'update') {
                        const r = await rt.roomActions.updateRoom({
                            name: body.name, description: body.description, limit: body.limit,
                            djMode: body.djMode, knockLimit: body.knockLimit, historyMarker: body.historyMarker,
                            welcomeMessage: body.welcomeMessage, forbiddenKeyword: body.forbiddenKeyword
                        }, { source: 'ui' });
                        if (!r.ok) return this._json(res, 400, { ok: false, error: r.error, code: r.code, changed: r.changed, partial: r.partial });
                        return this._json(res, 200, { ...r, ok: true });
                    }
                    if (body.action === 'refreshWelcome') {
                        const r = await rt.refreshRoomWelcome();
                        if (!r.ok) return this._json(res, 400, { ok: false, code: r.code, error: r.error });
                        return this._json(res, 200, { ok: true, welcomeMessage: r.welcomeMessage, welcomeLoaded: r.welcomeLoaded });
                    }
                    if (body.action === 'refreshForbiddenKeyword') {
                        const r = await rt.refreshRoomForbiddenKeyword();
                        if (!r.ok) return this._json(res, 400, { ok: false, code: r.code, error: r.error });
                        return this._json(res, 200, { ok: true, forbiddenKeyword: r.forbiddenKeyword, forbiddenKeywordLoaded: r.forbiddenKeywordLoaded });
                    }
                    return this._json(res, 400, { ok: false, error: '未知 action' });
                } catch (e) {
                    return this._json(res, 400, { ok: false, error: e.message });
                }
            }

            // ---- 房间名/简介预设（全局 data/room-presets.json；保存/应用/删除仅当前房主）----
            if (p === '/api/room/presets') {
                if (req.method === 'GET') {
                    const rt = this._rt(url);
                    if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                    return this._json(res, 200, { ok: true, presets: this._loadRoomPresets().map(x => this._roomPresetSummary(x)) });
                }
                if (req.method === 'POST') {
                    const body = await this._body(req);
                    const rt = this._rt(url, body);
                    if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                    const action = String(body.action || '');
                    if (!['save', 'apply', 'delete'].includes(action)) {
                        return this._json(res, 400, { ok: false, error: '未知 action（save / apply / delete）' });
                    }
                    if (rt.mode === 'offline' || rt.mode === 'full') {
                        return this._json(res, 400, { ok: false, error: rt.mode === 'full' ? '账号处于全静默，暂不可操作房间预设' : '账号已下线，请先上线' });
                    }
                    if (!this._isRoomHost(rt)) {
                        return this._json(res, 403, { ok: false, error: '只有当前房间的房主才能管理房间预设' });
                    }
                    try {
                        if (action === 'save') {
                            const fields = this._normalizeRoomPresetInput(body);
                            const list = this._loadRoomPresets();
                            const now = Date.now();
                            let item = list.find(x => x.name === fields.name);
                            const created = !item;
                            if (item) {
                                item.roomName = fields.roomName;
                                item.description = fields.description;
                                item.forbiddenKeyword = fields.forbiddenKeyword;
                                item.updatedAt = now;
                            } else {
                                item = {
                                    id: 'room-preset-' + now.toString(36) + '-' + Math.random().toString(36).slice(2, 6),
                                    ...fields, createdAt: now, updatedAt: now
                                };
                                list.unshift(item);
                            }
                            this._saveRoomPresets(list.map(x => this._roomPresetSummary(x)));
                            return this._json(res, 200, { ok: true, created, preset: this._roomPresetSummary(item), presets: list.map(x => this._roomPresetSummary(x)) });
                        }
                        if (action === 'apply') {
                            const id = String(body.id || '');
                            const list = this._loadRoomPresets();
                            const item = list.find(x => x.id === id);
                            if (!item) return this._json(res, 404, { ok: false, error: '房间预设不存在' });
                            const fields = this._normalizeRoomPresetInput(item);
                            const patch = { name: fields.roomName, description: fields.description };
                            const keywordLoaded = !!(rt.client && rt.client.roomForbiddenKeywordLoaded);
                            const currentKeyword = String((rt.client && rt.client.roomForbiddenKeyword) || '');
                            if (!keywordLoaded || currentKeyword !== fields.forbiddenKeyword) {
                                patch.forbiddenKeyword = fields.forbiddenKeyword;
                            }
                            const r = await rt.roomActions.updateRoom(patch, { source: 'ui' });
                            if (!r.ok) {
                                const status = r.code === 'NOT_HOST' ? 403 : 400;
                                const error = r.code === 'NOT_HOST' ? '只有当前房间的房主才能管理房间预设' : r.error;
                                return this._json(res, status, { ok: false, error, code: r.code });
                            }
                            return this._json(res, 200, { ...r, ok: true, applied: true, preset: this._roomPresetSummary(item) });
                        }
                        if (action === 'delete') {
                            const id = String(body.id || '');
                            const list = this._loadRoomPresets();
                            if (!list.some(x => x.id === id)) return this._json(res, 404, { ok: false, error: '房间预设不存在' });
                            const next = list.filter(x => x.id !== id);
                            this._saveRoomPresets(next.map(x => this._roomPresetSummary(x)));
                            return this._json(res, 200, { ok: true, deleted: true, presets: next.map(x => this._roomPresetSummary(x)) });
                        }
                    } catch (e) {
                        return this._json(res, (e && e.statusCode) || 400, { ok: false, error: (e && e.message) || String(e) });
                    }
                }
            }

            // ---- 成员权限（统一白名单：主人 / 保护 / 点歌 / AI 回复）----
            if (req.method === 'POST' && p === '/api/members') {
                const body = await this._body(req);
                const rt = this._rt(url, body);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                if (rt.type !== 'bot') return this._json(res, 400, { ok: false, error: '聊天账号没有成员权限' });
                if (body.action !== 'set') return this._json(res, 400, { ok: false, error: '未知 action（set）' });
                const result = Members.validateMembers(body.members);
                if (!result.ok) return this._json(res, 400, { ok: false, error: result.error });
                rt.cfg.members = result.value;
                this.manager.saveConfig();
                this.manager.pushState(rt.id);
                return this._json(res, 200, {
                    ok: true,
                    members: result.value.map(m => ({ name: m.name, tripcode: m.tripcode, tags: m.tags.slice() }))
                });
            }

            // ---- 黑名单 ----
            if (req.method === 'GET' && p === '/api/banlist') {
                const rt = this._rt(url);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                const b = rt.ai.banlist;
                return this._json(res, 200, { ok: true, ...(b ? b.snapshot() : { names: [], ids: [], lines: [], count: 0 }) });
            }
            if (req.method === 'POST' && p === '/api/banlist') {
                const body = await this._body(req);
                const rt = this._rt(url, body);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                const b = rt.ai.banlist;
                if (!b) return this._json(res, 400, { ok: false, error: '黑名单未启用' });
                if (body.action === 'add') {
                    // 快捷加入：{id, name} 可只传其一，一次请求同时记下名字与 32 位 ID。
                    if (body.id !== undefined || body.name !== undefined) {
                        const r = b.addUser({ id: body.id, name: body.name });
                        if (!r.ok) return this._json(res, 400, { ok: false, error: r.reason || '加入黑名单失败' });
                        return this._json(res, 200, {
                            ok: true,
                            added: r.added,
                            idAdded: r.idAdded,
                            nameAdded: r.nameAdded,
                            ...b.snapshot()
                        });
                    }
                    const r = b.add(body.value);
                    return this._json(res, 200, { ok: true, ...r, ...b.snapshot() });
                }
                if (body.action === 'remove') {
                    // 快捷移出：{id, name} 可只传其一，与 add 的扩展字段对称。
                    if (body.id !== undefined || body.name !== undefined) {
                        const r = b.removeUser({ id: body.id, name: body.name });
                        if (!r.ok) return this._json(res, 400, { ok: false, error: r.reason || '移出黑名单失败' });
                        return this._json(res, 200, {
                            ok: true,
                            removed: r.removed,
                            idRemoved: r.idRemoved,
                            nameRemoved: r.nameRemoved,
                            ...b.snapshot()
                        });
                    }
                    const r = b.remove(body.value);
                    return this._json(res, 200, { ok: true, ...r, ...b.snapshot() });
                }
                if (body.action === 'set') {
                    const s = b.setFromLines(body.text);
                    return this._json(res, 200, { ok: true, ...s });
                }
                return this._json(res, 400, { ok: false, error: '未知 action（add / remove / set）' });
            }

            // ---- 音乐 ----
            if (req.method === 'GET' && p === '/api/music/search') {
                try {
                    const keyword = url.searchParams.get('keyword') || '';
                    const offset = Number(url.searchParams.get('offset') || 0);
                    if (!keyword.trim()) return this._json(res, 400, { ok: false, error: '关键词为空' });
                    const { searchSongsPage } = require('./music');
                    const songs = await searchSongsPage(keyword.trim(), offset, 20);
                    return this._json(res, 200, { ok: true, songs });
                } catch (e) {
                    return this._json(res, 400, { ok: false, error: e.message });
                }
            }
            if (req.method === 'GET' && p === '/api/music/cover') {
                try {
                    const { resolveSongCover } = require('./music');
                    const data = await resolveSongCover({
                        source: url.searchParams.get('source') || '',
                        id: url.searchParams.get('id') || '',
                        name: url.searchParams.get('name') || '',
                        artist: url.searchParams.get('artist') || ''
                    });
                    return this._json(res, 200, data);
                } catch (e) {
                    return this._json(res, 200, { ok: true, cover: '', error: e.message });
                }
            }
            if (req.method === 'POST' && p === '/api/music/play') {
                const body = await this._body(req);
                const rt = this._rt(url, body);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                // 所有手动点播统一加入官方原生队列；收藏/历史只信任歌名(+歌手)与有效来源 ID，再按 ID/严格同名重新找源入队。
                if (body.fromLibrary === true) {
                    if (!body.song || typeof body.song !== 'object' || !String(body.song.name || '').trim()) {
                        return this._json(res, 400, { ok: false, error: '缺少歌曲信息' });
                    }
                    const r = await rt.music.enqueueLibrarySong(body.song);
                    return this._json(res, r.ok ? 200 : 400, r);
                }
                if (!body.song || (!body.song.id && !body.song.shareURL)) return this._json(res, 400, { ok: false, error: '缺少歌曲信息' });
                const r = await rt.music.enqueueSong(body.song);
                return this._json(res, r.ok ? 200 : 400, r);
            }
            if (req.method === 'POST' && p === '/api/music/fav') {
                const body = await this._body(req);
                const rt = this._rt(url, body);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                if (!body.song || (!body.song.id && !body.song.name)) return this._json(res, 400, { ok: false, error: '缺少歌曲信息' });
                const r = (body.action === 'remove')
                    ? rt.removeMusicFavorite(body.song)
                    : rt.addMusicFavorite(body.song);
                return this._json(res, 200, { ok: true, ...r });
            }
            if (req.method === 'POST' && p === '/api/music/fm') {
                const body = await this._body(req);
                const rt = this._rt(url, body);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                if (body.on && !rt.music.fmRoamAllowed) {
                    return this._json(res, 400, { ok: false, error: 'FM 漫游总开关未开启，请先在音乐点播中打开' });
                }
                try {
                    if (body.on) await rt.music.startFm(null);
                    else await rt.music.stopFm(null);
                    return this._json(res, 200, { ok: true });
                } catch (e) {
                    return this._json(res, 400, { ok: false, error: e.message });
                }
            }
            if (req.method === 'POST' && p === '/api/music/auth') {
                const body = await this._body(req);
                const rt = this._rt(url, body);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                if (!rt.musicProvider) return this._json(res, 400, { ok: false, error: '当前账号不支持官方音乐登录' });
                const action = String(body.action || 'start');
                const provider = String(body.provider || '');
                if (action !== 'start') return this._json(res, 400, { ok: false, error: '未知 action' });
                if (provider !== 'netease' && provider !== 'qq') {
                    return this._json(res, 400, { ok: false, error: '不支持的平台（当前支持网易云音乐、QQ 音乐）' });
                }
                try {
                    const r = provider === 'netease'
                        ? await rt.musicProvider.startNeteaseLogin()
                        : await rt.musicProvider.startQqLogin(body.channel);
                    return this._json(res, 200, { ok: true, ...r });
                } catch (e) {
                    return this._json(res, 400, { ok: false, error: (e && e.message) || '获取登录二维码失败', code: e && e.code });
                }
            }
            if (req.method === 'POST' && p === '/api/music/config') {
                const body = await this._body(req);
                const rt = this._rt(url, body);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                if (body.autoPlay !== undefined) rt.music.cfg.autoPlay = !!body.autoPlay;
                if (body.directMode !== undefined) rt.music.cfg.directMode = !!body.directMode;
                if (body.fmRoam !== undefined) {
                    rt.music.cfg.fmRoam = !!body.fmRoam;
                    if (!rt.music.cfg.fmRoam) await rt.music.stopFm(null, 'FM 漫游总开关已关闭');
                }
                if (body.requestCooldownSec !== undefined) {
                    const n = Number(body.requestCooldownSec);
                    if (Number.isFinite(n) && n >= 0) rt.music.cfg.requestCooldownSec = n;
                }
                this.manager.saveConfig();
                this.manager.pushState(rt.id);
                return this._json(res, 200, { ok: true });
            }

            // ---- 导出 ----
            if (req.method === 'GET' && p === '/api/export') {
                const rt = this._rt(url);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                const roomKey = url.searchParams.get('room') || '';
                const fmt = url.searchParams.get('format') === 'json' ? 'json' : 'txt';
                // 查看器格式 JSON：含头像颜色、名字、Tripcode、设备、时间，可由聊天记录查看器直接导入
                const c = fmt === 'json' ? JSON.stringify(rt.exportRich(roomKey), null, 2) : rt.exportText(roomKey);
                const meta = roomKey ? rt.chatIndex.rooms[roomKey] : null;
                const roomPart = meta && meta.name ? '_' + String(meta.name).replace(/[^\w\u4e00-\u9fa5-]/g, '_').slice(0, 24) : '';
                const fname = `ChatLog_${(rt.label || rt.id).replace(/[^\w\u4e00-\u9fa5-]/g, '_')}${roomPart}_${Date.now()}.${fmt}`;
                res.writeHead(200, {
                    'Content-Type': fmt === 'json' ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
                    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fname)}`
                });
                return res.end(c);
            }

            // ---- 查看 ----
            if (req.method === 'POST' && p === '/api/view') {
                const body = await this._body(req);
                const rt = this._rt(url, body);
                if (!rt) return this._json(res, 404, { ok: false, error: '账号不存在' });
                if (body.kind === 'profiles') {
                    let str = '=== 人物印象表 ===\n\n';
                    const entries = Object.entries((rt.ai._mem && rt.ai._mem.profiles) || {});
                    if (!entries.length) str += '暂无记录。';
                    else entries.forEach(([n, p2]) => { str += `【${n}】\n${p2}\n\n`; });
                    if (rt.ai._mem && rt.ai._mem.summary) str += `\n=== 对话摘要 ===\n${rt.ai._mem.summary}`;
                    return this._json(res, 200, { ok: true, text: str });
                }
                if (body.kind === 'daily') {
                    const arr = rt.ai.dailyLogs || [];
                    return this._json(res, 200, { ok: true, text: arr.length ? arr.join('\n\n') : '暂无。' });
                }
                if (body.kind === 'diaries') {
                    const arr = rt.ai.aiDiaries || [];
                    return this._json(res, 200, { ok: true, text: arr.length ? arr.join('\n\n') : '暂无。' });
                }
                return this._json(res, 400, { ok: false, error: '未知 kind' });
            }

            res.writeHead(404); res.end('not found');
        } catch (e) {
            try { this._json(res, (e && e.statusCode) || 500, { ok: false, error: e.message }); } catch { }
        }
    }

    // ---------- AI 配置预设 ----------
    _presetsFile() {
        return path.join(this.manager.dataDir || path.join(__dirname, '..', 'data'), 'ai-presets.json');
    }

    _loadAiPresets() {
        const raw = loadJSONFile(this._presetsFile(), []);
        return Array.isArray(raw) ? raw.filter(p => p && p.id && p.ai && typeof p.ai === 'object') : [];
    }

    _saveAiPresets(list) {
        if (!saveJSONFile(this._presetsFile(), list)) throw new Error('写入 AI 预设文件失败');
    }

    _presetSummary(p) {
        const ai = (p && p.ai) || {};
        const ais = Array.isArray(ai.ais) ? ai.ais : [];
        return {
            id: p && p.id || '',
            name: p && p.name || '',
            createdAt: Number(p && p.createdAt) || 0,
            updatedAt: Number(p && p.updatedAt) || 0,
            aiCount: ais.length,
            models: ais.map(a => ({
                name: (a && a.name) || '',
                type: (a && a.provider && a.provider.type) || '',
                model: (a && a.provider && a.provider.model) || ''
            })),
            personaLength: String(ai.persona || '').length
        };
    }

    // ---------- 房间名/简介预设（全局；保存/应用/删除仅当前房主） ----------
    _roomPresetsFile() {
        return path.join(this.manager.dataDir || path.join(__dirname, '..', 'data'), 'room-presets.json');
    }

    _isRoomHost(rt) {
        const c = rt && rt.client;
        return !!(c && c.room && c.profile && c.room.host && c.room.host.id != null && c.profile.id != null && c.room.host.id === c.profile.id);
    }

    _normalizeRoomPresetInput(src) {
        const bad = (msg) => {
            const e = new Error(msg);
            e.statusCode = 400;
            return e;
        };
        if (!src || typeof src !== 'object' || Array.isArray(src)) throw bad('房间预设格式不正确');
        if (typeof src.name !== 'string') throw bad('预设名称不能为空');
        const name = src.name.trim();
        if (!name) throw bad('预设名称不能为空');
        if (name.length > 60) throw bad('预设名称不能超过 60 个字符');
        if (typeof src.roomName !== 'string') throw bad('房间名不能为空');
        const roomName = src.roomName.trim();
        if (!roomName) throw bad('房间名不能为空');
        if (roomName.length > 20) throw bad('房间名不能超过 20 个字符');
        if (src.description != null && typeof src.description !== 'string') throw bad('房间简介格式不正确');
        const description = String(src.description == null ? '' : src.description).replace(/\r\n?/g, '\n').trim();
        if (description.length > 1000) throw bad('房间简介不能超过 1000 个字符');
        if (src.forbiddenKeyword != null && typeof src.forbiddenKeyword !== 'string') throw bad('名称违禁词格式不正确');
        const forbiddenKeyword = String(src.forbiddenKeyword == null ? '' : src.forbiddenKeyword).trim();
        if (forbiddenKeyword && (forbiddenKeyword.length < 2 || forbiddenKeyword.length > 20)) {
            throw bad('名称违禁词需为 2–20 个字符（留空表示关闭）');
        }
        return { name, roomName, description, forbiddenKeyword };
    }

    _normalizeRoomPresetRecord(p) {
        if (!p || typeof p !== 'object' || Array.isArray(p) || typeof p.id !== 'string' || !p.id) return null;
        try {
            const fields = this._normalizeRoomPresetInput(p);
            return {
                id: p.id,
                ...fields,
                createdAt: Number(p.createdAt) || 0,
                updatedAt: Number(p.updatedAt) || 0
            };
        } catch { return null; }
    }

    _loadRoomPresets() {
        const raw = loadJSONFile(this._roomPresetsFile(), []);
        if (!Array.isArray(raw)) return [];
        const seen = new Set();
        const out = [];
        for (const item of raw) {
            const rec = this._normalizeRoomPresetRecord(item);
            if (!rec || seen.has(rec.id)) continue;
            seen.add(rec.id);
            out.push(rec);
        }
        return out;
    }

    _saveRoomPresets(list) {
        if (!saveJSONFile(this._roomPresetsFile(), list)) throw new Error('写入房间预设文件失败');
    }

    _roomPresetSummary(p) {
        return {
            id: p.id,
            name: p.name,
            roomName: p.roomName,
            description: p.description,
            forbiddenKeyword: p.forbiddenKeyword || '',
            createdAt: Number(p.createdAt) || 0,
            updatedAt: Number(p.updatedAt) || 0
        };
    }

    /** 把面板/预设里的 Bot 配置整理成可安全应用到账号的 ai 字段（只含纯 Bot 配置，不含 AI/账号/音乐/名单） */
    _botPresetsFile() {
        return path.join(this.manager.dataDir || path.join(__dirname, '..', 'data'), 'bot-presets.json');
    }

    _loadBotPresets() {
        const raw = loadJSONFile(this._botPresetsFile(), []);
        return Array.isArray(raw) ? raw.filter(p => p && p.id && p.name && p.ai && typeof p.ai === 'object') : [];
    }

    _saveBotPresets(list) {
        if (!saveJSONFile(this._botPresetsFile(), list)) throw new Error('写入 Bot 预设文件失败');
    }

    _botPresetSummary(p) {
        const ai = (p && p.ai) || {};
        const aliases = ai.commandAliases && typeof ai.commandAliases === 'object' && !Array.isArray(ai.commandAliases) ? ai.commandAliases : {};
        let aliasCount = 0;
        for (const k of Object.keys(aliases)) {
            if (Array.isArray(aliases[k])) aliasCount += aliases[k].length;
        }
        const replies = ai.commandReplies && typeof ai.commandReplies === 'object' && !Array.isArray(ai.commandReplies) ? ai.commandReplies : {};
        let replyCount = 0;
        for (const k of Object.keys(replies)) {
            if (typeof replies[k] === 'string' && replies[k].trim()) replyCount++;
        }
        const toggles = ai.toggles && typeof ai.toggles === 'object' ? ai.toggles : {};
        const failureReplies = sanitizeCommandFailureReplies(ai.commandFailureReplies);
        let failureReplyCount = 0;
        for (const k of Object.keys(failureReplies)) {
            if (failureReplies[k] && failureReplies[k].enabled === true) failureReplyCount++;
        }
        const legacyCw = ai.commandWhitelist && typeof ai.commandWhitelist === 'object' ? ai.commandWhitelist : null;
        const musicAuthOnly = ai.musicAuthOnly !== undefined ? ai.musicAuthOnly === true : !!(legacyCw && legacyCw.enabled === true);
        const ce = sanitizeCustomEvents(ai.customEvents);
        return {
            id: (p && p.id) || '',
            name: (p && p.name) || '',
            createdAt: Number(p && p.createdAt) || 0,
            updatedAt: Number(p && p.updatedAt) || 0,
            aliasCount,
            replyCount,
            failureReplyCount,
            musicAuthOnly,
            eventEnabled: ce.enabled === true,
            eventCount: ce.rules.length, // 规则总条数（与 Bot 预设存储的 customEvents.rules 一致）
            guard: toggles.guard === true,
            hourly: toggles.hourly === true
        };
    }

    _prepareBotPreset(src, rt) {
        const bad = (msg) => {
            const e = new Error(msg);
            e.statusCode = 400;
            return e;
        };
        if (!src || typeof src !== 'object' || Array.isArray(src)) throw bad('Bot 预设格式不正确');
        const s = src;
        const cur = (rt && rt.cfg && rt.cfg.ai) || {};
        const curToggles = (cur.toggles && typeof cur.toggles === 'object') ? cur.toggles : {};

        if (s.toggles !== undefined && (!s.toggles || typeof s.toggles !== 'object' || Array.isArray(s.toggles))) {
            throw bad('Bot 预设的开关格式不正确');
        }
        const st = s.toggles && typeof s.toggles === 'object' ? s.toggles : {};
        const pickBool = (v, fallback, label) => {
            if (v === undefined) return !!fallback;
            if (typeof v !== 'boolean') throw bad(label + '必须为布尔值');
            return v;
        };
        const toggles = {
            guard: pickBool(st.guard, curToggles.guard !== false, '脏话安保开关'),
            hourly: pickBool(st.hourly, curToggles.hourly === true, '定时播报开关')
        };

        let bannedWords;
        if (s.bannedWords === undefined) bannedWords = String(cur.bannedWords || '');
        else if (typeof s.bannedWords !== 'string') throw bad('违禁词必须为字符串');
        else bannedWords = s.bannedWords;

        let hourlyMode;
        if (s.hourlyMode === undefined) hourlyMode = cur.hourlyMode === 'interval' ? 'interval' : 'fixed';
        else if (s.hourlyMode === 'fixed' || s.hourlyMode === 'interval') hourlyMode = s.hourlyMode;
        else throw bad('定时播报模式不正确（应为 fixed 或 interval）');

        let hourlyStyle;
        if (s.hourlyStyle === undefined) {
            hourlyStyle = normalizeHourlyStyle(cur.hourlyStyle, cur.meMode !== false ? 'quiet' : 'normal');
        }
        else if (['normal', 'quiet', 'action'].includes(s.hourlyStyle)) hourlyStyle = s.hourlyStyle;
        else throw bad('播报样式不正确（应为 normal、quiet 或 action）');

        let hourlyIntervalMin;
        if (s.hourlyIntervalMin === undefined) {
            const n = Number(cur.hourlyIntervalMin);
            hourlyIntervalMin = Number.isFinite(n) && n >= 1 ? n : 30;
        } else {
            const n = Number(s.hourlyIntervalMin);
            if (!Number.isFinite(n) || n < 1) throw bad('播报间隔需为不小于 1 的分钟数');
            hourlyIntervalMin = n;
        }

        let hourlyJitterMin;
        if (s.hourlyJitterMin === undefined) {
            const n = Number(cur.hourlyJitterMin);
            hourlyJitterMin = Number.isFinite(n) && n >= 0 ? Math.min(10080, n) : 0;
        } else {
            const n = Number(s.hourlyJitterMin);
            if (!Number.isFinite(n) || n < 0) throw bad('随机抖动需为不小于 0 的分钟数');
            if (n > 10080) throw bad('随机抖动不能超过 10080 分钟');
            hourlyJitterMin = n;
        }

        let hourlyMessages;
        if (s.hourlyMessages === undefined) {
            hourlyMessages = normalizeStringList(cur.hourlyMessages);
        } else {
            if (!Array.isArray(s.hourlyMessages)) throw bad('播报内容需为字符串数组');
            for (const item of s.hourlyMessages) {
                if (typeof item !== 'string') throw bad('播报内容需为字符串数组');
            }
            hourlyMessages = normalizeStringList(s.hourlyMessages);
        }
        if (toggles.hourly && !hourlyMessages.length) throw bad('启用定时播报时至少需要一条播报内容');

        let commandAliases;
        if (s.commandAliases !== undefined) {
            const vr = validateCommandAliases(s.commandAliases);
            if (!vr.ok) throw bad(vr.error);
            commandAliases = vr.value;
        } else {
            commandAliases = sanitizeCommandAliases(cur.commandAliases);
        }

        let commandReplies;
        if (s.commandReplies !== undefined) {
            const vr = validateCommandReplies(s.commandReplies);
            if (!vr.ok) throw bad(vr.error);
            // 存档始终包含全部可回复指令键；显式空字符串保持为空，缺失键按默认补齐
            commandReplies = sanitizeCommandReplies(vr.value);
        } else {
            commandReplies = sanitizeCommandReplies(cur.commandReplies);
        }

        let commandFailureReplies;
        if (s.commandFailureReplies !== undefined) {
            const vf = validateCommandFailureReplies(s.commandFailureReplies);
            if (!vf.ok) throw bad(vf.error);
            // 存档始终包含全部 24 条指令键；缺键补默认关闭空串，显式关闭/文本保留
            commandFailureReplies = sanitizeCommandFailureReplies(Object.assign({}, sanitizeCommandFailureReplies(cur.commandFailureReplies), vf.value));
        } else {
            commandFailureReplies = sanitizeCommandFailureReplies(cur.commandFailureReplies);
        }

        let musicAuthOnly;
        if (s.musicAuthOnly !== undefined) {
            if (typeof s.musicAuthOnly !== 'boolean') throw bad('点歌授权开关必须为布尔值');
            musicAuthOnly = s.musicAuthOnly === true;
        } else if (s.commandWhitelist !== undefined) {
            // 旧 Bot 预设：只迁移「仅授权成员可点歌」开关；名单条目不再进入预设（成员权限归账号管理）
            const cw = s.commandWhitelist;
            if (cw && typeof cw === 'object' && !Array.isArray(cw) && cw.enabled !== undefined) {
                if (typeof cw.enabled !== 'boolean') throw bad('点歌授权开关必须为布尔值');
                musicAuthOnly = cw.enabled === true;
            } else {
                musicAuthOnly = cur.musicAuthOnly === true;
            }
        } else {
            musicAuthOnly = cur.musicAuthOnly === true;
        }

        let customEvents;
        if (s.customEvents !== undefined) {
            const se = s.customEvents;
            if (!se || typeof se !== 'object' || Array.isArray(se)) throw bad('自定义事件格式不正确');
            const curEv = sanitizeCustomEvents(cur.customEvents);
            const merged = {
                enabled: se.enabled !== undefined ? se.enabled : curEv.enabled,
                rules: se.rules !== undefined ? se.rules : curEv.rules
            };
            const ve = validateCustomEvents(merged);
            if (!ve.ok) throw bad(ve.error);
            customEvents = ve.value;
        } else {
            customEvents = sanitizeCustomEvents(cur.customEvents);
        }

        return {
            toggles,
            bannedWords,
            hourlyMode,
            hourlyStyle,
            hourlyIntervalMin,
            hourlyJitterMin,
            hourlyMessages,
            commandAliases,
            commandReplies,
            commandFailureReplies,
            musicAuthOnly,
            customEvents
        };
    }

    /** 把面板/预设里的 AI 配置整理成可安全应用到账号的 ai 字段（不含权限、白名单和定时播报） */
    _preparePresetAi(src, rt) {
        const s = (src && typeof src === 'object') ? src : {};
        const cur = (rt && rt.cfg && rt.cfg.ai) || {};
        const incomingAis = Array.isArray(s.ais) ? s.ais.filter(a => a && typeof a === 'object' && a.provider) : [];
        if (!incomingAis.length) return { ais: [] };

        const oldAis = Array.isArray(cur.ais) ? cur.ais : [];
        const normalized = normalizeAiList(incomingAis, {
            baseUrl: cur.apiBase, apiKey: cur.apiKey, model: cur.model,
            persona: cur.persona, options: cur.options
        });
        for (const entry of normalized) {
            const old = oldAis.find(x => x && x.id === entry.id) || oldAis.find(x => x && x.name === entry.name);
            if (old && old.provider && (!entry.provider.apiKey || /^••••/.test(String(entry.provider.apiKey)))) {
                entry.provider.apiKey = old.provider.apiKey || '';
            }
            if (/^••••/.test(String(entry.provider.apiKey || ''))) entry.provider.apiKey = '';
        }
        const seenIds = new Set();
        for (const entry of normalized) {
            while (seenIds.has(entry.id)) entry.id = entry.id + '-' + Math.random().toString(36).slice(2, 5);
            seenIds.add(entry.id);
        }

        const pickBool = (v, fallback) => (v !== undefined ? !!v : !!fallback);
        const pickNum = (v, fallback) => {
            const n = Number(v !== undefined ? v : fallback);
            return Number.isFinite(n) ? n : fallback;
        };
        const ai = { ais: normalized };
        ai.persona = s.persona !== undefined ? String(s.persona) : (cur.persona || '');
        ai.enabled = pickBool(s.enabled, cur.enabled);
        ai.autoSend = pickBool(s.autoSend, cur.autoSend);
        ai.meMode = pickBool(s.meMode, cur.meMode);
        ai.interjectChance = Math.max(0, Math.min(100, pickNum(s.interjectChance, cur.interjectChance ?? 10)));
        ai.interjectAdaptive = pickBool(s.interjectAdaptive, cur.interjectAdaptive !== false);
        ai.diaryTime = s.diaryTime !== undefined ? (String(s.diaryTime || '23:57').trim() || '23:57') : (cur.diaryTime || '23:57');
        ai.nicknames = normalizeStringList(s.nicknames !== undefined ? s.nicknames : cur.nicknames);
        ai.mentionOnly = pickBool(s.mentionOnly, cur.mentionOnly);
        ai.replyOnly = pickBool(s.replyOnly, cur.replyOnly);
        ai.ignoreBots = pickBool(s.ignoreBots, cur.ignoreBots);
        ai.ignoreDM = pickBool(s.ignoreDM, cur.ignoreDM);
        ai.cooldownSec = Math.max(0, pickNum(s.cooldownSec, cur.cooldownSec ?? 0));
        ai.globalCooldownSec = Math.max(0, pickNum(s.globalCooldownSec, cur.globalCooldownSec ?? 0));
        ai.contextMessages = Math.max(0, Math.min(200, pickNum(s.contextMessages, cur.contextMessages ?? 10)));
        ai.maxReplyChars = Math.max(1, Math.min(4000, pickNum(s.maxReplyChars, cur.maxReplyChars ?? 200)));
        ai.ignoreStaleSec = Math.max(0, pickNum(s.ignoreStaleSec, cur.ignoreStaleSec ?? 0));

        const st = s.trigger && typeof s.trigger === 'object' ? s.trigger : {};
        const ct = cur.trigger && typeof cur.trigger === 'object' ? cur.trigger : {};
        ai.trigger = {
            mention: pickBool(st.mention, ct.mention !== false),
            prefixes: normalizeStringList(st.prefixes !== undefined ? st.prefixes : ct.prefixes),
            all: pickBool(st.all, ct.all),
            probability: Math.max(0, Math.min(1, pickNum(st.probability, ct.probability ?? 0)))
        };

        const prompts = s.prompts && typeof s.prompts === 'object' ? s.prompts : {};
        const curPrompts = cur.prompts && typeof cur.prompts === 'object' ? cur.prompts : {};
        ai.prompts = {};
        for (const k of ['welcome', 'farewell', 'interject']) {
            const v = prompts[k] !== undefined ? prompts[k] : curPrompts[k];
            if (v !== undefined) ai.prompts[k] = String(v);
        }
        const toggles = s.toggles && typeof s.toggles === 'object' ? s.toggles : {};
        const curToggles = cur.toggles && typeof cur.toggles === 'object' ? cur.toggles : {};
        ai.toggles = {};
        // 旧预设可能带 guard；脏话安保现属 Bot 配置，AI 预设忽略 guard，避免应用预设改动安保
        for (const k of ['welcome', 'leave', 'interject', 'diary']) {
            const v = toggles[k] !== undefined ? toggles[k] : curToggles[k];
            if (v !== undefined) ai.toggles[k] = !!v;
        }
        if (!Object.keys(ai.prompts).length) delete ai.prompts;
        if (!Object.keys(ai.toggles).length) delete ai.toggles;
        return ai;
    }

    /** 应用面板保存的配置；返回是否需要重新登录 */
    _applySave(rt, pl) {
        const cfg = rt.cfg;
        const isBot = rt.type === 'bot';

        // ---- AI / 功能配置 ----
        if (pl.ai && typeof pl.ai === 'object') {
            const src = pl.ai;
            if (isBot) {
                const ai = cfg.ai;
                // 自定义触发词 / 指令回复严格校验：必须在修改任何其它 AI 字段前完成，非法时整体拒绝
                let nextCommandAliases;
                if (Object.prototype.hasOwnProperty.call(src, 'commandAliases') && src.commandAliases !== undefined) {
                    const vr = validateCommandAliases(src.commandAliases);
                    if (!vr.ok) {
                        const e = new Error(vr.error);
                        e.statusCode = 400;
                        throw e;
                    }
                    nextCommandAliases = vr.value;
                }
                let nextCommandReplies;
                if (Object.prototype.hasOwnProperty.call(src, 'commandReplies') && src.commandReplies !== undefined) {
                    const vr = validateCommandReplies(src.commandReplies);
                    if (!vr.ok) {
                        const e = new Error(vr.error);
                        e.statusCode = 400;
                        throw e;
                    }
                    nextCommandReplies = sanitizeCommandReplies(Object.assign({}, sanitizeCommandReplies(ai.commandReplies), vr.value));
                }
                let nextCommandFailureReplies;
                if (Object.prototype.hasOwnProperty.call(src, 'commandFailureReplies') && src.commandFailureReplies !== undefined) {
                    const vf = validateCommandFailureReplies(src.commandFailureReplies);
                    if (!vf.ok) {
                        const e = new Error(vf.error);
                        e.statusCode = 400;
                        throw e;
                    }
                    nextCommandFailureReplies = sanitizeCommandFailureReplies(Object.assign({}, sanitizeCommandFailureReplies(ai.commandFailureReplies), vf.value));
                }
                let nextCustomEvents;
                if (Object.prototype.hasOwnProperty.call(src, 'customEvents') && src.customEvents !== undefined) {
                    const rawEv = src.customEvents;
                    if (!rawEv || typeof rawEv !== 'object' || Array.isArray(rawEv)) {
                        const e = new Error('自定义事件格式不正确（应为对象）');
                        e.statusCode = 400;
                        throw e;
                    }
                    const curEv = sanitizeCustomEvents(ai.customEvents);
                    const mergedEv = {
                        enabled: rawEv.enabled !== undefined ? rawEv.enabled : curEv.enabled,
                        rules: rawEv.rules !== undefined ? rawEv.rules : curEv.rules
                    };
                    const ve = validateCustomEvents(mergedEv);
                    if (!ve.ok) {
                        const e = new Error(ve.error);
                        e.statusCode = 400;
                        throw e;
                    }
                    nextCustomEvents = ve.value;
                }
                if (src.apiKey === '') delete src.apiKey;
                if (src.apiKey && !/^••••/.test(String(src.apiKey))) ai.apiKey = String(src.apiKey).trim();
                if (src.apiBase !== undefined) ai.apiBase = String(src.apiBase || '').trim();
                if (src.model !== undefined) ai.model = String(src.model || '').trim();
                if (Array.isArray(src.ais) && src.ais.length) {
                    const oldList = Array.isArray(ai.ais) ? ai.ais : [];
                    const normalized = normalizeAiList(src.ais, {
                        baseUrl: ai.apiBase, apiKey: ai.apiKey, model: ai.model,
                        persona: ai.persona, options: ai.options
                    });
                    for (const entry of normalized) {
                        const old = oldList.find(x => x && x.id === entry.id) || oldList.find(x => x && x.name === entry.name);
                        if (old && old.provider) {
                            if (!entry.provider.apiKey || /^••••/.test(String(entry.provider.apiKey))) {
                                entry.provider.apiKey = old.provider.apiKey || '';
                            }
                        }
                        if (/^••••/.test(String(entry.provider.apiKey || ''))) entry.provider.apiKey = '';
                    }
                    const seenIds = new Set();
                    for (const entry of normalized) {
                        while (seenIds.has(entry.id)) entry.id = entry.id + '-' + Math.random().toString(36).slice(2, 5);
                        seenIds.add(entry.id);
                    }
                    ai.ais = normalized;
                    const first = normalized[0];
                    if (first) {
                        ai.apiKey = first.provider.apiKey || '';
                        ai.apiBase = first.provider.baseUrl || first.provider.url || '';
                        ai.model = first.provider.model || '';
                        ai.options = first.provider.options && typeof first.provider.options === 'object' ? first.provider.options : {};
                    }
                }
                for (const k of ['mentionOnly', 'replyOnly', 'musicAuthOnly', 'ignoreBots', 'ignoreDM']) {
                    if (src[k] !== undefined) ai[k] = !!src[k];
                }
                for (const k of ['cooldownSec', 'globalCooldownSec', 'ignoreStaleSec']) {
                    if (src[k] !== undefined) {
                        const n = Number(src[k]);
                        if (Number.isFinite(n)) ai[k] = Math.max(0, n);
                    }
                }
                if (src.contextMessages !== undefined) {
                    const n = Number(src.contextMessages);
                    if (Number.isFinite(n)) ai.contextMessages = Math.max(0, Math.min(200, n));
                }
                if (src.maxReplyChars !== undefined) {
                    const n = Number(src.maxReplyChars);
                    if (Number.isFinite(n)) ai.maxReplyChars = Math.max(1, Math.min(4000, n));
                }
                if (src.trigger && typeof src.trigger === 'object') {
                    ai.trigger = ai.trigger || {};
                    if (src.trigger.mention !== undefined) ai.trigger.mention = !!src.trigger.mention;
                    if (src.trigger.all !== undefined) ai.trigger.all = !!src.trigger.all;
                    if (src.trigger.probability !== undefined) {
                        const n = Number(src.trigger.probability);
                        if (Number.isFinite(n)) ai.trigger.probability = Math.max(0, Math.min(1, n));
                    }
                    if (src.trigger.prefixes !== undefined) {
                        const raw = src.trigger.prefixes;
                        ai.trigger.prefixes = normalizeStringList(typeof raw === 'string' ? raw.split(/[,，]/) : raw);
                    }
                }
                if (src.persona !== undefined) ai.persona = String(src.persona);
                if (src.bannedWords !== undefined) ai.bannedWords = String(src.bannedWords);
                if (src.hourlyIntervalMin !== undefined) {
                    const n = Number(src.hourlyIntervalMin);
                    if (Number.isFinite(n) && n > 0) ai.hourlyIntervalMin = n;
                }
                if (src.hourlyMode !== undefined) ai.hourlyMode = src.hourlyMode === 'interval' ? 'interval' : 'fixed';
                if (src.hourlyStyle !== undefined) ai.hourlyStyle = normalizeHourlyStyle(src.hourlyStyle, ai.hourlyStyle || 'normal');
                if (src.hourlyJitterMin !== undefined) {
                    const n = Number(src.hourlyJitterMin);
                    if (Number.isFinite(n) && n >= 0) ai.hourlyJitterMin = Math.min(10080, n);
                }
                if (src.hourlyMessages !== undefined) ai.hourlyMessages = normalizeStringList(src.hourlyMessages);
                if (src.interjectChance !== undefined) {
                    const n = Number(src.interjectChance);
                    if (Number.isFinite(n)) ai.interjectChance = Math.max(0, Math.min(100, n));
                }
                if (src.interjectAdaptive !== undefined) ai.interjectAdaptive = !!src.interjectAdaptive;
                if (src.diaryTime !== undefined) ai.diaryTime = String(src.diaryTime || '23:57').trim() || '23:57';
                if (src.meMode !== undefined) ai.meMode = !!src.meMode;
                if (src.composeMode !== undefined) ai.composeMode = normalizeComposeMode(src.composeMode, ai.meMode === true);
                if (src.autoSend !== undefined) ai.autoSend = !!src.autoSend;
                if (src.enabled !== undefined) ai.enabled = !!src.enabled;
                if (Array.isArray(src.nicknames)) {
                    const seen = new Set();
                    ai.nicknames = src.nicknames
                        .map(v => String(v == null ? '' : v).trim())
                        .filter(v => v && !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()));
                }
                if (src.prompts && typeof src.prompts === 'object') {
                    ai.prompts = ai.prompts || {};
                    for (const k of ['welcome', 'farewell', 'interject']) {
                        if (src.prompts[k] !== undefined) ai.prompts[k] = String(src.prompts[k]);
                    }
                }
                if (src.toggles && typeof src.toggles === 'object') {
                    ai.toggles = ai.toggles || {};
                    for (const k of ['welcome', 'leave', 'hourly', 'interject', 'guard', 'diary']) {
                        if (src.toggles[k] !== undefined) ai.toggles[k] = !!src.toggles[k];
                    }
                }
                if (nextCommandAliases !== undefined) ai.commandAliases = nextCommandAliases;
                if (nextCommandReplies !== undefined) ai.commandReplies = nextCommandReplies;
                if (nextCommandFailureReplies !== undefined) ai.commandFailureReplies = nextCommandFailureReplies;
                if (nextCustomEvents !== undefined) ai.customEvents = nextCustomEvents;
            } else {
                // 聊天账号：只允许非 AI 的定时播报配置
                const ai = cfg.ai || (cfg.ai = { enabled: false, toggles: {} });
                ai.enabled = false;
                delete ai.prompts;
                delete ai.commandAliases;
                delete ai.commandReplies;
                delete ai.commandFailureReplies;
                delete ai.commandWhitelist;
                delete ai.musicAuthOnly;
                delete ai.customEvents;
                if (src.meMode !== undefined) ai.meMode = !!src.meMode;
                if (src.composeMode !== undefined) ai.composeMode = normalizeComposeMode(src.composeMode, ai.meMode === true);
                if (src.toggles && src.toggles.hourly !== undefined) {
                    ai.toggles = ai.toggles || {};
                    ai.toggles.hourly = !!src.toggles.hourly;
                }
                if (src.hourlyIntervalMin !== undefined) {
                    const n = Number(src.hourlyIntervalMin);
                    if (Number.isFinite(n) && n > 0) ai.hourlyIntervalMin = n;
                }
                if (src.hourlyMode !== undefined) ai.hourlyMode = src.hourlyMode === 'interval' ? 'interval' : 'fixed';
                if (src.hourlyStyle !== undefined) ai.hourlyStyle = normalizeHourlyStyle(src.hourlyStyle, ai.hourlyStyle || 'normal');
                if (src.hourlyJitterMin !== undefined) {
                    const n = Number(src.hourlyJitterMin);
                    if (Number.isFinite(n) && n >= 0) ai.hourlyJitterMin = Math.min(10080, n);
                }
                if (src.hourlyMessages !== undefined) ai.hourlyMessages = normalizeStringList(src.hourlyMessages);
            }
        }

        // ---- 账号登录字段 ----
        let needRelogin = false;
        let targetRoomChanged = false;
        const acc = cfg.account || (cfg.account = {});
        if (pl.account && typeof pl.account === 'object') {
            const src = pl.account;
            if (src.name !== undefined) {
                const nm = String(src.name).trim();
                if (nm.length > 10) { const e = new Error('用户名不能超过 10 个字符'); e.statusCode = 400; throw e; }
            }
            const same = (v, cur) => v === undefined || String(v) === String(cur === undefined ? '' : cur);
            const nameSame = same(src.name, acc.name);
            const iconSame = same(src.icon, acc.icon);
            const langSame = same(src.language, acc.language);
            const tripSame = src.tripcode === undefined || src.tripcode === '' || String(src.tripcode) === String(acc.tripcode || '');
            const rawDevice = src.device === undefined ? undefined : normalizeDevice(src.device);
            const deviceSame = rawDevice === undefined || String(rawDevice) === String(acc.device || 'desktop');
            if (!(nameSame && iconSame && langSame && tripSame && deviceSame)) {
                if (!nameSame) acc.name = String(src.name).trim();
                if (!iconSame) acc.icon = String(src.icon || 'kanra');
                if (!langSame) acc.language = String(src.language || 'zh-CN');
                if (!tripSame) acc.tripcode = String(src.tripcode);
                if (!deviceSame) acc.device = rawDevice;
                rt.client.name = acc.name || '';
                rt.client.tripcode = acc.tripcode || '';
                rt.client.icon = acc.icon || 'kanra';
                rt.client.language = acc.language || 'zh-CN';
                rt.client.setDevice(acc.device);
                rt.client.room = null;
                rt.client.sessionValid = false;
                rt.joinAttemptedOnce = false;
                rt.lastJoinAttempt = 0;
                rt.needTalkBaseline = true;
                rt.lastUsers = null;
                rt.presence.clear();
                rt.requestRelogin('🔄 账号配置已更新，正在重新登录并回房...');
                needRelogin = true;
            }
        }
        if (pl.forceRelogin) {
            rt.requestRelogin('🔄 配置要求重新登录，正在重登并回房...');
            needRelogin = true;
        }

        // ---- 目标房间 ----
        if (pl.room && typeof pl.room === 'object') {
            const r = cfg.room || (cfg.room = {});
            if (pl.room.id !== undefined) r.id = String(pl.room.id || '').trim();
            if (pl.room.name !== undefined) r.name = String(pl.room.name || '').trim();
            if (pl.room.autoJoinFirstRoom !== undefined) r.autoJoinFirstRoom = !!pl.room.autoJoinFirstRoom;
            if (pl.room.autoRejoin !== undefined) r.autoRejoin = !!pl.room.autoRejoin;
            rt.forceRejoin = true;
            targetRoomChanged = true;
        }

        // ---- 音乐 ----
        if (pl.music && typeof pl.music === 'object') {
            const m = cfg.music || (cfg.music = {});
            if (pl.music.autoPlay !== undefined) m.autoPlay = !!pl.music.autoPlay;
            if (pl.music.directMode !== undefined) m.directMode = !!pl.music.directMode;
            if (pl.music.fmRoam !== undefined) m.fmRoam = !!pl.music.fmRoam;
            if (pl.music.requestCooldownSec !== undefined) {
                const n = Number(pl.music.requestCooldownSec);
                if (Number.isFinite(n) && n >= 0) m.requestCooldownSec = n;
            }
            if (m.fmRoam !== true && rt.music && rt.music.fm && rt.music.fm.enabled) {
                Promise.resolve(rt.music.stopFm(null, 'FM 漫游总开关已关闭')).catch(() => { });
            }
        }

        // ---- 聊天区背景（颜色背景 / 账号名文字可叠加）----
        if (pl.background && typeof pl.background === 'object') {
            cfg.background = normalizeBackground(pl.background, cfg.background);
        }

        // ---- 显示名 ----
        if (pl.label !== undefined) {
            cfg.label = String(pl.label || '').trim() || cfg.account.name || cfg.label || cfg.id;
        } else if (cfg.type === 'chat') {
            cfg.label = cfg.label || cfg.account.name || '聊天账号';
        }

        // ---- 客户端全局项 ----
        if (pl.client && typeof pl.client === 'object') {
            const c = this.manager.config.client || (this.manager.config.client = {});
            if (pl.client.proxy !== undefined) {
                const pr = validateProxyPatch(pl.client.proxy, c.proxy);
                if (!pr.ok) {
                    const e = new Error(pr.error);
                    e.statusCode = 400;
                    throw e;
                }
                c.proxy = pr.proxy;
            }
            if (pl.client.pollIntervalMs !== undefined) {
                const n = Number(pl.client.pollIntervalMs);
                if (Number.isFinite(n) && n > 0) c.pollIntervalMs = normalizePollIntervalMs(n);
            }
            if (pl.client.panelHost !== undefined) c.panelHost = String(pl.client.panelHost || '127.0.0.1');
            if (pl.client.mentionSound !== undefined) c.mentionSound = !!pl.client.mentionSound;
            if (pl.client.imageHost !== undefined) {
                if (!pl.client.imageHost || typeof pl.client.imageHost !== 'object' || Array.isArray(pl.client.imageHost)) {
                    const e = new Error('图床配置格式不正确');
                    e.statusCode = 400;
                    throw e;
                }
                c.imageHost = mergeImageHostConfig(c.imageHost, pl.client.imageHost);
            }
            this.manager.applyPollInterval(c.pollIntervalMs);
            applyProxy(c.proxy);
        }

        this.manager.saveConfig();
        this.manager.accountsChanged();
        this.manager.pushState(rt.id);
        // 目标房间变更/开启自动回房后，立即触发一次显式启动流程；已在房时只做一次校准。
        if (targetRoomChanged && !needRelogin) rt.requestStart('config-room', { resetRetry: true });
        return needRelogin;
    }
}

module.exports = { PanelServer };
