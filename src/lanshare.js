'use strict';

/**
 * Denpara 局域网分享模块（独立、零依赖、可单独运行）
 *
 * 设计目标：
 * - 只新增本文件，不改任何现有客户端代码；后续接入面板时也只需在启动入口里实例化本模块。
 * - 默认不改变主面板只监听 127.0.0.1 的行为。
 * - 另起一个仅绑定内网网卡 IP 的分享端口，把请求反向代理到本机主面板（upstream）。
 * - 访问门禁：可选「需要密码」（默认给出密码时开启）。
 *   需要密码时，手机打开分享链接先看到登录页，输入密码换取 HttpOnly 会话后才进入面板。
 * - 访客始终受限：只允许白名单里的 GET/POST，其余一律 403；JSON/SSE 响应统一脱敏，
 *   去掉 Token / Cookie / session / API Key / Tripcode 等敏感字段；去掉上游 CORS 通配。
 * - 自动关闭：超过 ttlMinutes 自动停止监听并作废全部会话。
 *
 * 单独运行：
 *   node src/lanshare.js --upstream http://127.0.0.1:3000 --port 8787
 *   node src/lanshare.js --upstream http://127.0.0.1:3000 --password 123456
 *   node src/lanshare.js --upstream http://127.0.0.1:3000 --no-password
 *   （不传 --password 且不传 --no-password 时，自动生成一个随机密码并打印到终端）
 *
 * 作为模块使用：
 *   const { LanShareServer } = require('./src/lanshare');
 *   const share = new LanShareServer({ upstream: 'http://127.0.0.1:3000', port: 8787, password: '123456' });
 *   await share.start();   // { host, port, url }
 *   share.status();        // 运行状态 + 在线设备（不含密码/session token）
 *   share.setPassword('new-pass'); / share.disablePassword();
 *   share.kick(sessionId); / share.kickAll();
 *   await share.stop();
 */

const http = require('node:http');
const https = require('node:https');
const crypto = require('node:crypto');
const os = require('node:os');
const { URL } = require('node:url');

const COOKIE_NAME = 'denpara_lan_share';
const DEFAULT_PORT = 8787;
const DEFAULT_TTL_MINUTES = 30;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 256 * 1024;
const MAX_JSON_BYTES = 4 * 1024 * 1024;
const MAX_FAILS = 5;
const FAIL_BLOCK_MS = 30 * 1000;

const REDACTED = '[REDACTED]';

/** 访客默认允许的路由白名单（其余一律 403；后续接入可按需通过 opts.allowed 覆盖） */
const DEFAULT_ALLOW = {
    GET: [
        /^\/$/,
        /^\/favicon\.ico$/,
        /^\/public\//,
        /^\/api\/stream$/,
        /^\/api\/sound-stream$/,
        /^\/api\/accounts$/,
        /^\/api\/state$/,
        /^\/api\/history$/,
        /^\/api\/history\/rooms$/,
        /^\/api\/history\/log$/,
        /^\/api\/lounge$/,
        /^\/api\/banlist$/,
        /^\/api\/music\/search$/,
        /^\/api\/music\/cover$/,
        /^\/api\/fonts$/,
        /^\/api\/fonts\/file$/,
        /^\/api\/skins$/,
        /^\/skins\//,
        /^\/api\/watch\/state$/,
        /^\/api\/watch\/config$/,
        /^\/api\/watch\/health$/,
        /^\/api\/watch\/time$/,
        /^\/api\/watch\/proxy$/,
        /^\/api\/watch\/danmaku$/,
        /^\/api\/watch\/search$/,
        /^\/api\/watch\/search\/sources$/,
        /^\/api\/watch\/drrr\/peek$/,
        /^\/api\/watch\/rooms\/[A-Za-z0-9_-]+\/stream$/,
        /^\/api\/watch\/rooms\/[A-Za-z0-9_-]+$/
    ],
    POST: [
        /^\/api\/send$/,
        /^\/api\/music\/play$/,
        /^\/api\/music\/fav$/,
        /^\/api\/music\/fm$/,
        /^\/api\/music\/config$/,
        /^\/api\/room$/,
        /^\/api\/accounts$/,
        /^\/api\/watch\/connect$/,
        /^\/api\/watch\/config$/,
        /^\/api\/watch\/resolve$/,
        /^\/api\/watch\/search\/parse$/,
        /^\/api\/watch\/drrr\/enter$/,
        /^\/api\/watch\/rooms\/[A-Za-z0-9_-]+\/(?:join|leave|heartbeat|ready|state|chat|playlist|kick)$/
    ]
};

/**
 * 默认白名单中这些 POST 路由再按 body.action 收敛：
 * 只放行访客在手机上常用且无敏感/破坏性的动作；
 * /api/room 不允许 update（房主改房名/简介等），/api/accounts 不允许 add/remove。
 */
const DEFAULT_POST_ACTIONS = new Map([
    ['/api/room', new Set(['create', 'leave', 'join'])],
    ['/api/accounts', new Set(['mode', 'read', 'reorder', 'background', 'avatar', 'sound', 'label'])]
]);

/**
 * 这些 POST 路由只允许携带指定字段（一起看分享端只能切换 enabled，不能改同步服务地址/令牌）。
 */
const DEFAULT_POST_FIELDS = new Map([
    ['/api/watch/connect', new Set(['enabled'])],
    ['/api/watch/config', new Set(['enabled'])],
    ['/api/watch/search/parse', new Set(['source', 'url', 'title'])]
]);

const SENSITIVE_KEY_EXACT = new Set([
    'tc', 'tripcode', 'trip_code', 'mastertc', 'master_tc', 'ownertc', 'owner_tc',
    'token', 'tokens', 'access_token', 'refresh_token', 'id_token',
    'cookie', 'cookies', 'set-cookie',
    'session', 'sessions', 'sessionid', 'session_id',
    'password', 'passwd', 'pwd', 'pass',
    'apikey', 'api_key', 'api-key',
    'secret', 'secrets', 'client_secret', 'app_secret',
    'authorization', 'auth',
    'credential', 'credentials',
    'privatekey', 'private_key', 'certfile', 'keyfile',
    'personal'
]);

function isSensitiveKey(key) {
    if (typeof key !== 'string' || !key) return false;
    const k = key.toLowerCase();
    // 一起看房间的房主控制令牌（仅用于控制同一同步房间的播放，不是账号凭据）；需原样返回给房主端
    if (k === 'hosttoken') return false;
    if (SENSITIVE_KEY_EXACT.has(k)) return true;
    // 组合字段：userToken / aiApiKey / masterTC / sessionId / cookieJar 等
    if (/(tripcode|password|passwd|token|cookie|session|secret|api[_-]?key|private[_-]?key|credential|authorization)/i.test(key)) return true;
    if (/^(master|owner|user|bot)?tc$/i.test(key)) return true;
    // 整个配置对象一律不交给访客
    if (k === 'config') return true;
    return false;
}

/** 生成可持久化的 scrypt 密码凭据（不保存明文） */
function hashPassword(password) {
    const salt = crypto.randomBytes(16);
    const hash = crypto.scryptSync(String(password), salt, 32, { N: 16384, r: 8, p: 1 });
    return { salt: salt.toString('hex'), hash: hash.toString('hex') };
}

/** 递归脱敏 JSON（返回新对象；不修改入参） */
function redactJson(value, depth = 0) {
    if (depth > 16) return REDACTED;
    if (Array.isArray(value)) return value.map((v) => redactJson(v, depth + 1));
    if (value && typeof value === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(value)) {
            const lk = k.toLowerCase();
            // secret 布尔值是「私聊消息」标记，不是敏感凭据；若替换成字符串会被前端当成真值把所有气泡画成私聊
            if (lk === 'secret' && typeof v === 'boolean') { out[k] = v; continue; }
            // tripcode 字段在前端用于显示「#xxx」；置空比占位字符串更安全且不会给每个用户显示 # [REDACTED]
            if (lk === 'tripcode') { out[k] = ''; continue; }
            if (isSensitiveKey(k)) out[k] = REDACTED;
            else out[k] = redactJson(v, depth + 1);
        }
        return out;
    }
    return value;
}

/**
 * `/api/watch/state` 的 config 只含同步服务公开开关与 hasAccessToken，不是账号配置；
 * 这里按白名单保留，避免被通用 `config -> [REDACTED]` 规则抹掉导致手机端一起看界面与电脑端不一致。
 */
function redactWatchStatePayload(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return redactJson(obj);
    const raw = obj.config && typeof obj.config === 'object' && !Array.isArray(obj.config) ? obj.config : null;
    if (!raw) return redactJson(obj);
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
        if (k === 'config') {
            out.config = {
                syncUrl: typeof raw.syncUrl === 'string' ? raw.syncUrl : '',
                nickname: typeof raw.nickname === 'string' ? raw.nickname : '',
                lastRoomId: typeof raw.lastRoomId === 'string' ? raw.lastRoomId : '',
                enabled: raw.enabled !== false,
                hasAccessToken: !!raw.hasAccessToken,
                locked: raw.locked === true
            };
        } else {
            out[k] = redactJson(v);
        }
    }
    return out;
}

/** 生成易读随机密码（去掉易混淆字符） */
function generatePassword(length = 8) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const n = Math.max(4, Math.min(32, Number(length) || 8));
    const bytes = crypto.randomBytes(n);
    let s = '';
    for (let i = 0; i < n; i++) s += chars[bytes[i] % chars.length];
    return s;
}

function isPrivateIPv4(ip) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip || ''));
    if (!m) return false;
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    return false;
}

function isLoopbackIPv4(ip) {
    return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(String(ip || ''));
}

function isPrivateIPv6(ip) {
    const s = String(ip || '').toLowerCase();
    return /^f[cd][0-9a-f]{2}:/.test(s) || /^fe[89ab][0-9a-f]:/.test(s);
}

/** 只允许内网网卡地址，拒绝 0.0.0.0 / :: / 公网地址 */
function isAllowedBindAddress(ip, allowLoopback) {
    if (!ip) return false;
    if (ip === '0.0.0.0' || ip === '::' || ip === '::0' || ip === '[::]') return false;
    if (allowLoopback && (ip === 'localhost' || isLoopbackIPv4(ip))) return true;
    return isPrivateIPv4(ip) || isPrivateIPv6(ip);
}

/** 网卡优先级：真实 Wi-Fi/以太网优先，虚拟网卡/VPN 靠后（避免绑定 vEthernet/WSL 等手机访问不到的地址） */
function interfacePriority(name) {
    const lower = String(name || '').toLowerCase();
    let score = 0;
    if (/(vethernet|hyper-v|wsl|docker|vmware|vmnet|virtualbox|vbox|virtual|loopback|tailscale|zerotier|wireguard|warp|clash|mihomo|tap|tun|vpn|ppp|utun|bluetooth|蓝牙)/i.test(lower)) score -= 100;
    if (/(wi-?fi|wlan|wireless|无线|以太网|ethernet|^eth\d|^en\d|^wl|^lan\d)/i.test(lower)) score += 50;
    return score;
}

/** 枚举本机可分享的内网地址（IPv4 优先；真实网卡优先于虚拟网卡） */
function listPrivateAddresses() {
    const out = [];
    const ifaces = os.networkInterfaces();
    let order = 0;
    for (const [name, list] of Object.entries(ifaces)) {
        for (const info of list || []) {
            if (!info || info.internal) continue;
            const family = typeof info.family === 'string' ? info.family : (info.family === 4 ? 'IPv4' : 'IPv6');
            if (family === 'IPv4' && isPrivateIPv4(info.address)) out.push({ name, address: info.address, family: 'IPv4', _score: interfacePriority(name), _order: order++ });
            else if (family === 'IPv6' && isPrivateIPv6(info.address)) out.push({ name, address: info.address, family: 'IPv6', _score: interfacePriority(name), _order: order++ });
        }
    }
    out.sort((a, b) => {
        if (a.family !== b.family) return a.family === 'IPv4' ? -1 : 1;
        if (a._score !== b._score) return b._score - a._score;
        return a._order - b._order;
    });
    return out.map(({ name, address, family }) => ({ name, address, family }));
}

function parseCookies(header) {
    const out = {};
    for (const part of String(header || '').split(';')) {
        const idx = part.indexOf('=');
        if (idx < 0) continue;
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        if (!k) continue;
        try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
    }
    return out;
}

function safeJsonStringify(value) {
    try { return JSON.stringify(value); } catch { return 'null'; }
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function readBody(req, limit) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        let done = false;
        const fail = (code, msg) => {
            if (done) return;
            done = true;
            const err = new Error(msg);
            err.statusCode = code;
            reject(err);
        };
        req.on('data', (c) => {
            if (done) return;
            size += c.length;
            if (size > limit) { fail(413, '请求体过大'); req.destroy(); return; }
            chunks.push(c);
        });
        req.on('end', () => { if (!done) { done = true; resolve(Buffer.concat(chunks)); } });
        req.on('error', (e) => fail(400, e.message || '读取请求失败'));
    });
}

function buildLoginPage({ passwordEnabled, errorMsg }) {
    // 极简内联页面：不依赖 /public 资源，未登录时也能显示
    return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<title>Denpara 局域网分享</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  html, body { margin: 0; min-height: 100%; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    background: radial-gradient(1200px 600px at 20% -10%, #1c4b66 0%, #0c1319 55%, #080b0f 100%);
    color: #e8f2f8; display: flex; align-items: center; justify-content: center;
    padding: 24px calc(18px + env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) calc(18px + env(safe-area-inset-left));
  }
  .card {
    width: 100%; max-width: 380px; border-radius: 18px; padding: 26px 22px 22px;
    background: rgba(18, 28, 38, .88); border: 1px solid rgba(255, 255, 255, .10);
    box-shadow: 0 24px 60px rgba(0, 0, 0, .45); backdrop-filter: blur(12px);
  }
  .badge { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: #8ecbe8; margin-bottom: 10px; }
  h1 { font-size: 21px; margin: 0 0 6px; letter-spacing: .5px; }
  p { margin: 0 0 18px; font-size: 13px; line-height: 1.6; color: #9fb1c0; }
  label { display: block; font-size: 12px; color: #b9c9d6; margin-bottom: 6px; }
  input[type=password] {
    width: 100%; height: 46px; border-radius: 11px; border: 1px solid rgba(255, 255, 255, .16);
    background: rgba(0, 0, 0, .32); color: #fff; padding: 0 13px; font-size: 17px; outline: none;
  }
  input[type=password]:focus { border-color: #4fb3dd; box-shadow: 0 0 0 3px rgba(79, 179, 221, .18); }
  button {
    width: 100%; height: 46px; margin-top: 14px; border: 0; border-radius: 11px; cursor: pointer;
    background: linear-gradient(135deg, #2d9dcc, #5bc0e6); color: #06202c; font-size: 16px; font-weight: 700;
  }
  button:disabled { opacity: .6; cursor: default; }
  .err { min-height: 20px; margin-top: 10px; font-size: 13px; color: #ff8b8b; }
  .hint { margin-top: 14px; font-size: 11px; color: #7f93a3; line-height: 1.5; }
</style>
</head>
<body>
  <form class="card" id="loginForm" autocomplete="off">
    <div class="badge">🔒 局域网分享</div>
    <h1>请输入访问密码</h1>
    <p>${passwordEnabled ? '验证通过后进入 Denpara 分享界面。密码由分享者提供。' : '当前分享未设置密码。'}</p>
    <label for="password">访问密码</label>
    <input id="password" name="password" type="password" inputmode="text" autocomplete="current-password" autofocus required>
    <button id="submitBtn" type="submit">进入</button>
    <div class="err" id="err">${errorMsg ? escapeHtml(errorMsg) : ''}</div>
    <div class="hint">仅限同一局域网访问；请勿在公共 Wi-Fi 下分享。会话仅保存在本机内存，分享停止后立即失效。</div>
  </form>
<script>
(function () {
  var form = document.getElementById('loginForm');
  var input = document.getElementById('password');
  var btn = document.getElementById('submitBtn');
  var err = document.getElementById('err');
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var pwd = input.value;
    if (!pwd) { err.textContent = '请输入密码'; return; }
    btn.disabled = true; err.textContent = '';
    fetch('/share/auth', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pwd })
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); })
      .then(function (res) {
        if (res.ok && res.data && res.data.ok) { location.replace('/'); return; }
        btn.disabled = false;
        var msg = (res.data && res.data.error) || ('验证失败（HTTP ' + res.status + '）');
        if (res.status === 429) msg = msg || '尝试过多，请稍后再试';
        err.textContent = msg;
        input.select();
      })
      .catch(function () { btn.disabled = false; err.textContent = '网络错误，请重试'; });
  });
})();
</script>
</body>
</html>`;
}

class LanShareServer {
    /**
     * @param {object} opts
     * @param {string} [opts.upstream='http://127.0.0.1:3000'] 本机主面板地址
     * @param {string} [opts.host] 绑定内网 IP；省略时自动选第一个私网 IPv4
     * @param {number} [opts.port=8787] 分享端口（0 表示随机空闲端口，测试用）
     * @param {string|null} [opts.password] 访问密码；提供即开启密码
     * @param {boolean} [opts.passwordEnabled] 显式开关；未提供时看是否传了 password
     * @param {{salt:string,hash:string}} [opts.credential] 已持久化的 scrypt 凭据（与 password 二选一）
     * @param {number} [opts.ttlMinutes=30] 自动关闭时间（<=0 表示不自动关闭）
     * @param {boolean} [opts.allowLoopback=false] 仅测试/开发用：允许绑定 127.0.0.1
     * @param {object} [opts.allowed] 自定义路由白名单，格式 { GET: RegExp[], POST: RegExp[] }
     * @param {object} [opts.logger] 默认 console；传 null 静默
     */
    constructor(opts = {}) {
        this.upstream = String(opts.upstream || 'http://127.0.0.1:3000');
        this.upstreamUrl = new URL(this.upstream);
        if (!/^https?:$/.test(this.upstreamUrl.protocol)) throw new Error('upstream 必须是 http:// 或 https:// 地址');
        this.requestedHost = opts.host || '';
        this.requestedPort = opts.port === undefined ? DEFAULT_PORT : Number(opts.port);
        if (!Number.isInteger(this.requestedPort) || this.requestedPort < 0 || this.requestedPort > 65535) throw new Error('端口无效');
        this.ttlMinutes = opts.ttlMinutes === undefined ? DEFAULT_TTL_MINUTES : Number(opts.ttlMinutes);
        if (!Number.isFinite(this.ttlMinutes)) this.ttlMinutes = DEFAULT_TTL_MINUTES;
        this.allowLoopback = opts.allowLoopback === true;
        this.logger = opts.logger === undefined ? console : opts.logger;
        this.allowed = opts.allowed || DEFAULT_ALLOW;

        this._cred = null;
        this._passwordEnabled = opts.passwordEnabled !== undefined ? opts.passwordEnabled === true : (typeof opts.password === 'string' && opts.password.length > 0);
        if (typeof opts.password === 'string' && opts.password.length > 0) this._setPasswordCred(opts.password);
        else if (opts.credential && typeof opts.credential === 'object') this._setCredential(opts.credential);
        if (this._passwordEnabled && !this._cred) throw new Error('已开启密码但未提供密码');

        this.server = null;
        this._boundHost = '';
        this._boundPort = 0;
        this._startedAt = 0;
        this._ttlTimer = null;
        this._sockets = new Set();
        this._sessions = new Map(); // token -> { id, ip, ua, createdAt, lastSeen, expiresAt }
        this._fails = new Map(); // ip -> { count, blockedUntil, windowStart }
    }

    // ---------- 密码 ----------

    _setPasswordCred(password) {
        this._cred = hashPassword(password);
    }

    _setCredential(cred) {
        const salt = String((cred && cred.salt) || '').toLowerCase();
        const hash = String((cred && cred.hash) || '').toLowerCase();
        if (!/^[0-9a-f]{32}$/.test(salt) || !/^[0-9a-f]{64}$/.test(hash)) {
            throw new Error('凭据格式无效');
        }
        this._cred = { salt, hash };
    }

    /** 导出可持久化的哈希凭据（不含明文密码）；未设置密码时返回 null */
    exportCredential() {
        if (!this._cred) return null;
        return { salt: this._cred.salt, hash: this._cred.hash };
    }

    _verifyPassword(password) {
        if (!this._cred) return false;
        let actual;
        try {
            actual = crypto.scryptSync(String(password), Buffer.from(this._cred.salt, 'hex'), 32, { N: 16384, r: 8, p: 1 });
        } catch { return false; }
        const expected = Buffer.from(this._cred.hash, 'hex');
        return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
    }

    setPassword(password) {
        if (typeof password !== 'string' || !password.length) throw new Error('密码不能为空');
        this._setPasswordCred(password);
        this._passwordEnabled = true;
        this.kickAll();
        this._fails.clear();
    }

    disablePassword() {
        this._cred = null;
        this._passwordEnabled = false;
        this.kickAll();
        this._fails.clear();
    }

    get passwordEnabled() { return this._passwordEnabled; }

    // ---------- 生命周期 ----------

    async start() {
        if (this.server) throw new Error('分享已经在运行');
        const host = this._resolveHost();
        const server = http.createServer((req, res) => {
            this._handle(req, res).catch((e) => {
                try {
                    if (!res.headersSent) this._json(res, (e && e.statusCode) || 500, { ok: false, error: (e && e.message) || '内部错误' });
                    else res.end();
                } catch { }
            });
        });
        server.on('connection', (socket) => {
            this._sockets.add(socket);
            socket.on('close', () => this._sockets.delete(socket));
        });
        this.server = server;
        await new Promise((resolve, reject) => {
            const onErr = (e) => { this.server = null; reject(e); };
            server.once('error', onErr);
            server.listen(this.requestedPort, host, () => {
                server.removeListener('error', onErr);
                resolve();
            });
        });
        const addr = server.address();
        this._boundHost = typeof addr === 'string' ? host : addr.address;
        this._boundPort = typeof addr === 'string' ? 0 : addr.port;
        this._startedAt = Date.now();
        if (this.ttlMinutes > 0) {
            this._ttlTimer = setTimeout(() => {
                this._log(`分享已到自动关闭时间（${this.ttlMinutes} 分钟），正在停止`);
                this.stop().catch(() => { });
            }, Math.round(this.ttlMinutes * 60 * 1000));
            if (typeof this._ttlTimer.unref === 'function') this._ttlTimer.unref();
        }
        const url = this._url();
        this._log(`已开启局域网分享：${url}（${this._passwordEnabled ? '需要密码' : '无密码'}，${this.ttlMinutes > 0 ? this.ttlMinutes + ' 分钟后自动关闭' : '不自动关闭'}）`);
        return { host: this._boundHost, port: this._boundPort, url };
    }

    async stop() {
        if (this._ttlTimer) { clearTimeout(this._ttlTimer); this._ttlTimer = null; }
        const server = this.server;
        this.server = null;
        this._boundHost = '';
        this._boundPort = 0;
        this._startedAt = 0;
        this._sessions.clear();
        this._fails.clear();
        for (const s of this._sockets) { try { s.destroy(); } catch { } }
        this._sockets.clear();
        if (server) {
            await new Promise((resolve) => {
                try { server.close(() => resolve()); } catch { resolve(); }
                // 兜底：close 在个别 keepalive 连接上可能不回调
                const t = setTimeout(resolve, 500);
                if (typeof t.unref === 'function') t.unref();
            });
        }
    }

    status() {
        return {
            running: !!this.server,
            host: this._boundHost,
            port: this._boundPort,
            url: this.server ? this._url() : '',
            passwordEnabled: this._passwordEnabled,
            startedAt: this._startedAt,
            expiresAt: this.server && this.ttlMinutes > 0 ? this._startedAt + Math.round(this.ttlMinutes * 60 * 1000) : 0,
            sessions: this._sessions.size
                ? Array.from(this._sessions.values()).map((s) => ({
                    id: s.id, ip: s.ip, ua: s.ua, createdAt: s.createdAt, lastSeen: s.lastSeen, expiresAt: s.expiresAt
                }))
                : []
        };
    }

    /** 踢出指定在线设备；返回是否找到并删除 */
    kickSession(id) {
        for (const [token, sess] of this._sessions) {
            if (sess.id === id) { this._sessions.delete(token); return true; }
        }
        return false;
    }

    kickAll() {
        const n = this._sessions.size;
        this._sessions.clear();
        return n;
    }

    // ---------- 内部工具 ----------

    _log(msg) {
        if (this.logger && typeof this.logger.log === 'function') this.logger.log(`[LanShare] ${msg}`);
    }

    _url() {
        const h = this._boundHost;
        const hostPart = h.includes(':') ? `[${h}]` : h;
        return `http://${hostPart}:${this._boundPort}/`;
    }

    _resolveHost() {
        if (this.requestedHost) {
            if (!isAllowedBindAddress(this.requestedHost, this.allowLoopback)) {
                throw new Error('只能绑定内网地址（拒绝 0.0.0.0 / 公网 IP）；测试可显式传 allowLoopback');
            }
            if (!this.allowLoopback && (this.requestedHost === 'localhost' || isLoopbackIPv4(this.requestedHost))) {
                throw new Error('不能绑定回环地址作为局域网分享地址');
            }
            return this.requestedHost;
        }
        const lan = listPrivateAddresses();
        if (lan.length) return lan[0].address;
        if (this.allowLoopback) return '127.0.0.1';
        throw new Error('未找到可用的内网 IP，请检查网络连接或显式传入 host');
    }

    _originAllowed(req) {
        const origin = req.headers.origin;
        if (!origin) return true;
        const host = String(req.headers.host || '');
        if (!host) return false;
        const lower = String(origin).toLowerCase().replace(/\/$/, '');
        const allowed = [`http://${host.toLowerCase()}`, `https://${host.toLowerCase()}`];
        return allowed.includes(lower);
    }

    _json(res, code, obj, extra = {}) {
        const body = safeJsonStringify(obj);
        const headers = {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Length': Buffer.byteLength(body),
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
            ...extra
        };
        res.writeHead(code, headers);
        res.end(body);
    }

    _sendLogin(res, code = 200, errorMsg = '') {
        const html = buildLoginPage({ passwordEnabled: this._passwordEnabled, errorMsg });
        res.writeHead(code, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': Buffer.byteLength(html),
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
            'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
        });
        res.end(html);
    }

    _cookies(req) { return parseCookies(req.headers.cookie); }

    _clientIp(req) {
        // 分享端口直连，不信任 X-Forwarded-For（避免伪造绕过限速）
        const a = req.socket && req.socket.remoteAddress || '';
        return String(a).replace(/^::ffff:/, '');
    }

    _getSession(req) {
        const token = this._cookies(req)[COOKIE_NAME];
        if (!token) return null;
        const sess = this._sessions.get(token);
        if (!sess) return null;
        if (Date.now() > sess.expiresAt) { this._sessions.delete(token); return null; }
        sess.lastSeen = Date.now();
        return sess;
    }

    _isAuthenticated(req) {
        if (!this._passwordEnabled) return true;
        return !!this._getSession(req);
    }

    _setSessionCookie(res, token, maxAgeSec) {
        res.setHeader('Set-Cookie', `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}`);
    }

    _clearSessionCookie(res) {
        res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
    }

    _isAllowed(method, pathname) {
        // 防止编码后的 .. / 反斜杠 / NUL 绕过白名单并打到上游静态文件
        let decoded = pathname;
        try { decoded = decodeURIComponent(pathname); } catch { return false; }
        if (decoded.includes('\0') || decoded.includes('\\')) return false;
        if (decoded.split('/').some((seg) => seg === '..' || seg === '.')) return false;
        const list = this.allowed[method];
        if (!Array.isArray(list)) return false;
        return list.some((re) => re.test(pathname));
    }

    /**
     * POST 动作/字段级白名单：
     * - /api/room、/api/accounts 解析 JSON body 校验 action；
     * - /api/watch/connect|config 只允许携带 enabled 字段（分享端不能改同步服务地址/令牌）；
     * - /api/watch/search/parse 只允许 source/url/title 三个字段。
     */
    _postActionAllowed(pathname, bodyBuf) {
        const actions = DEFAULT_POST_ACTIONS.get(pathname);
        const fields = DEFAULT_POST_FIELDS.get(pathname);
        if (!actions && !fields) return true;
        let body;
        try {
            body = bodyBuf && bodyBuf.length ? JSON.parse(bodyBuf.toString('utf8')) : {};
        } catch {
            return false;
        }
        const isObj = !!body && typeof body === 'object' && !Array.isArray(body);
        if (actions) {
            const action = isObj ? String(body.action || '') : '';
            if (!actions.has(action)) return false;
        }
        if (fields) {
            if (!isObj) return false;
            if (!Object.keys(body).every((k) => fields.has(k))) return false;
        }
        return true;
    }

    // ---------- 请求处理 ----------

    async _handle(req, res) {
        const url = new URL(req.url, 'http://share.local');
        const p = url.pathname;

        if (!this._originAllowed(req)) return this._json(res, 403, { ok: false, error: '不允许跨源访问' });
        const fetchSite = String(req.headers['sec-fetch-site'] || '');
        if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'same-site' && fetchSite !== 'none') {
            return this._json(res, 403, { ok: false, error: '不允许跨站请求' });
        }

        // 分享自身接口
        if (p === '/share/auth') {
            if (req.method !== 'POST') return this._json(res, 405, { ok: false, error: 'method not allowed' });
            return this._handleAuth(req, res);
        }
        if (p === '/share/logout') {
            if (req.method !== 'POST') return this._json(res, 405, { ok: false, error: 'method not allowed' });
            const token = this._cookies(req)[COOKIE_NAME];
            if (token) this._sessions.delete(token);
            this._clearSessionCookie(res);
            return this._json(res, 200, { ok: true });
        }
        if (p === '/share/session') {
            if (req.method !== 'GET') return this._json(res, 405, { ok: false, error: 'method not allowed' });
            const sess = this._getSession(req);
            return this._json(res, 200, {
                ok: true,
                passwordEnabled: this._passwordEnabled,
                authenticated: !this._passwordEnabled || !!sess,
                guest: true
            });
        }
        if (p === '/share/status') {
            // 分享自检/给登录页兜底，不含敏感信息
            if (req.method !== 'GET') return this._json(res, 405, { ok: false, error: 'method not allowed' });
            return this._json(res, 200, { ok: true, passwordEnabled: this._passwordEnabled, authRequired: this._passwordEnabled });
        }

        const authed = this._isAuthenticated(req);
        if (!authed) {
            if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
                return this._sendLogin(res, 200);
            }
            if (p.startsWith('/api/')) return this._json(res, 401, { ok: false, error: '需要输入访问密码', needAuth: true });
            if (req.method === 'GET' && p === '/favicon.ico') { res.writeHead(204); return res.end(); }
            return this._sendLogin(res, 401);
        }

        if (!this._isAllowed(req.method, p)) {
            return this._json(res, 403, { ok: false, error: '分享模式不允许该操作' });
        }
        return this._proxy(req, res, url);
    }

    async _handleAuth(req, res) {
        if (!this._passwordEnabled) {
            return this._json(res, 200, { ok: true });
        }
        const ip = this._clientIp(req);
        const now = Date.now();
        const f = this._fails.get(ip);
        if (f && f.blockedUntil && now < f.blockedUntil) {
            const retryAfter = Math.max(1, Math.ceil((f.blockedUntil - now) / 1000));
            res.setHeader('Retry-After', String(retryAfter));
            return this._json(res, 429, { ok: false, error: `尝试过于频繁，请 ${retryAfter} 秒后再试` });
        }
        let body;
        try {
            body = JSON.parse((await readBody(req, 4096)).toString('utf8') || '{}');
        } catch (e) {
            return this._json(res, e.statusCode || 400, { ok: false, error: '密码格式错误' });
        }
        const password = body && typeof body.password === 'string' ? body.password : '';
        if (!password) return this._json(res, 400, { ok: false, error: '请输入密码' });

        if (!this._verifyPassword(password)) {
            const rec = this._fails.get(ip) || { count: 0, windowStart: now, blockedUntil: 0 };
            if (now - rec.windowStart > 5 * 60 * 1000) { rec.count = 0; rec.windowStart = now; rec.blockedUntil = 0; }
            rec.count += 1;
            if (rec.count >= MAX_FAILS) rec.blockedUntil = now + FAIL_BLOCK_MS;
            this._fails.set(ip, rec);
            const wait = rec.blockedUntil > now ? Math.ceil((rec.blockedUntil - now) / 1000) : 0;
            return this._json(res, 401, { ok: false, error: wait ? `密码错误过多，请 ${wait} 秒后再试` : '密码错误' });
        }

        this._fails.delete(ip);
        const token = crypto.randomBytes(32).toString('hex');
        const createdAt = Date.now();
        const sess = {
            id: crypto.randomBytes(6).toString('hex'),
            token,
            ip,
            ua: String(req.headers['user-agent'] || '').slice(0, 200),
            createdAt,
            lastSeen: createdAt,
            expiresAt: createdAt + SESSION_TTL_MS
        };
        this._sessions.set(token, sess);
        this._setSessionCookie(res, token, Math.floor(SESSION_TTL_MS / 1000));
        return this._json(res, 200, { ok: true });
    }

    // ---------- 反向代理 + 脱敏 ----------

    _proxy(req, res, url) {
        const up = this.upstreamUrl;
        const headers = {};
        for (const [k, v] of Object.entries(req.headers)) {
            const lk = k.toLowerCase();
            if (['host', 'origin', 'referer', 'cookie', 'connection', 'proxy-connection', 'upgrade', 'keep-alive', 'transfer-encoding', 'te', 'trailer', 'content-length', 'accept-encoding', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip'].includes(lk)) continue;
            if (lk.startsWith('sec-fetch-')) continue;
            headers[k] = v;
        }
        headers.host = up.host;
        headers['accept-encoding'] = 'identity';

        const isPost = req.method === 'POST';
        const done = (bodyBuf) => {
            if (bodyBuf) headers['content-length'] = bodyBuf.length;
            const client = up.protocol === 'https:' ? https : http;
            const upReq = client.request({
                hostname: up.hostname,
                port: up.port || (up.protocol === 'https:' ? 443 : 80),
                method: req.method,
                path: url.pathname + url.search,
                headers
            }, (upRes) => this._relayResponse(req, res, upRes, url));
            upReq.on('error', (e) => {
                if (!res.headersSent) this._json(res, 502, { ok: false, error: '本机面板未启动或无法连接' });
                else { try { res.end(); } catch { } }
                void e;
            });
            res.on('close', () => { try { upReq.destroy(); } catch { } });
            if (bodyBuf) upReq.end(bodyBuf); else upReq.end();
        };

        if (isPost) {
            readBody(req, MAX_BODY_BYTES).then((bodyBuf) => {
                if (!this._postActionAllowed(url.pathname, bodyBuf)) {
                    if (!res.headersSent) this._json(res, 403, { ok: false, error: '分享模式不允许该操作' });
                    return;
                }
                done(bodyBuf);
            }).catch((e) => {
                if (!res.headersSent) this._json(res, e.statusCode || 400, { ok: false, error: e.message || '请求失败' });
            });
        } else {
            done(null);
        }
    }

    _relayResponse(req, res, upRes, url) {
        const status = upRes.statusCode || 502;
        const ctype = String(upRes.headers['content-type'] || '');
        const baseHeaders = {};
        for (const [k, v] of Object.entries(upRes.headers)) {
            const lk = k.toLowerCase();
            if (lk.startsWith('access-control-')) continue;
            // 不转发上游的 content-length：JSON/SSE 会重新计算脱敏后的响应长度，
            // 透传旧长度会导致重复 Content-Length 或长度不匹配，浏览器 fetch 直接失败（手机端所有 JSON 接口不可用）。
            if (['set-cookie', 'connection', 'keep-alive', 'transfer-encoding', 'proxy-authenticate', 'trailer', 'upgrade', 'content-length'].includes(lk)) continue;
            baseHeaders[k] = v;
        }
        baseHeaders['X-Content-Type-Options'] = 'nosniff';
        baseHeaders['Referrer-Policy'] = 'no-referrer';

        // SSE：逐行脱敏 data: JSON
        if (ctype.includes('text/event-stream')) {
            delete baseHeaders['content-type'];
            delete baseHeaders['Content-Type'];
            res.writeHead(status, {
                ...baseHeaders,
                'Content-Type': ctype || 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-store',
                'X-Accel-Buffering': 'no'
            });
            upRes.setEncoding('utf8');
            let buf = '';
            const flushLine = (rawLine) => {
                let line = rawLine;
                if (line.endsWith('\r')) line = line.slice(0, -1);
                if (line.startsWith('data:')) {
                    const payload = line.slice(5).trim();
                    if (payload && payload !== '[DONE]') {
                        try {
                            line = 'data: ' + JSON.stringify(redactJson(JSON.parse(payload)));
                        } catch { /* 非 JSON 数据行原样输出 */ }
                    }
                }
                res.write(line + '\n');
            };
            upRes.on('data', (chunk) => {
                if (res.writableEnded) return;
                buf += chunk;
                let idx;
                while ((idx = buf.indexOf('\n')) >= 0) {
                    flushLine(buf.slice(0, idx));
                    buf = buf.slice(idx + 1);
                }
            });
            upRes.on('end', () => {
                if (buf) flushLine(buf);
                try { res.end(); } catch { }
            });
            upRes.on('error', () => { try { res.end(); } catch { } });
            res.on('close', () => { try { upRes.destroy(); } catch { } });
            return;
        }

        // JSON：整包读取后递归脱敏
        if (ctype.includes('application/json')) {
            // 脱敏后正文长度会变化，必须丢掉上游原始的 content-length，只保留下方重算的值。
            // 注意 Node 的响应头对象区分大小写，这里两种写法都要清掉，避免同时发出两个 Content-Length。
            delete baseHeaders['content-length'];
            delete baseHeaders['Content-Length'];
            delete baseHeaders['content-type'];
            delete baseHeaders['Content-Type'];
            const chunks = [];
            let size = 0;
            let aborted = false;
            upRes.on('data', (c) => {
                if (aborted) return;
                size += c.length;
                if (size > MAX_JSON_BYTES) {
                    aborted = true;
                    try { upRes.destroy(); } catch { }
                    if (!res.headersSent) this._json(res, 502, { ok: false, error: '响应过大，已阻止' });
                    return;
                }
                chunks.push(c);
            });
            upRes.on('end', () => {
                if (aborted || res.headersSent) return;
                let obj;
                try {
                    obj = JSON.parse(Buffer.concat(chunks).toString('utf8'));
                } catch {
                    this._json(res, 502, { ok: false, error: '响应脱敏失败' });
                    return;
                }
                // 一起看状态与配置接口都携带同一个 config 白名单对象；/api/watch/connect|config
                // 的响应也必须走同一白名单，否则分享端会把 config 整块替换成 "[REDACTED]"，
                // 手机端拿不到 enabled/locked 等字段，表现为一起看开关失效或双端状态不一致。
                const watchConfigPaths = ['/api/watch/state', '/api/watch/connect', '/api/watch/config'];
                const redacted = (url && watchConfigPaths.includes(url.pathname))
                    ? redactWatchStatePayload(obj)
                    : redactJson(obj);
                const body = safeJsonStringify(redacted);
                res.writeHead(status, {
                    ...baseHeaders,
                    'Content-Type': 'application/json; charset=utf-8',
                    'Content-Length': Buffer.byteLength(body),
                    'Cache-Control': 'no-store'
                });
                res.end(body);
            });
            upRes.on('error', () => { if (!res.headersSent) this._json(res, 502, { ok: false, error: '上游响应错误' }); });
            return;
        }

        // 其它静态资源/图片/字体：直接透传（仍去掉 CORS 与 set-cookie）
        res.writeHead(status, baseHeaders);
        upRes.pipe(res);
        upRes.on('error', () => { try { res.end(); } catch { } });
        res.on('close', () => { try { upRes.destroy(); } catch { } });
        void url;
    }
}

function createLanShare(opts) {
    return new LanShareServer(opts);
}

// ---------- CLI ----------

function parseCli(argv) {
    const out = { upstream: 'http://127.0.0.1:3000', port: DEFAULT_PORT, host: '', password: undefined, noPassword: false, ttlMinutes: DEFAULT_TTL_MINUTES, allowLoopback: false };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        const next = () => {
            if (i + 1 >= argv.length) throw new Error(`参数 ${a} 缺少值`);
            return argv[++i];
        };
        if (a === '--upstream') out.upstream = next();
        else if (a === '--port') out.port = Number(next());
        else if (a === '--bind' || a === '--host') out.host = next();
        else if (a === '--password' || a === '-p') out.password = next();
        else if (a === '--no-password') out.noPassword = true;
        else if (a === '--ttl') out.ttlMinutes = Number(next());
        else if (a === '--allow-loopback') out.allowLoopback = true;
        else if (a === '--help' || a === '-h') out.help = true;
        else throw new Error(`未知参数：${a}`);
    }
    return out;
}

function cliHelp() {
    return [
        '用法: node src/lanshare.js --upstream http://127.0.0.1:<面板端口> [选项]',
        '',
        '选项:',
        '  --upstream <url>   本机面板地址（默认 http://127.0.0.1:3000）',
        '  --port <n>         分享端口（默认 ' + DEFAULT_PORT + '）',
        '  --bind <ip>        绑定内网 IP（默认自动选择本机私网 IPv4；拒绝 0.0.0.0）',
        '  --password <pwd>   设置访问密码（开启密码验证）',
        '  --no-password      不设密码（同一局域网打开直接进入访客视图）',
        '  --ttl <minutes>    自动关闭时间（默认 ' + DEFAULT_TTL_MINUTES + ' 分钟；0 表示不自动关闭）',
        '  --allow-loopback   仅本机测试用：允许绑定 127.0.0.1 / localhost',
        '  -h, --help         显示帮助'
    ].join('\n');
}

async function runCli(argv) {
    if (argv.includes('--help') || argv.includes('-h')) {
        console.log(cliHelp());
        return null;
    }
    const args = parseCli(argv);
    let password = args.password;
    let passwordEnabled;
    if (args.noPassword) {
        passwordEnabled = false;
        password = undefined;
    } else if (typeof password === 'string' && password.length > 0) {
        passwordEnabled = true;
    } else {
        password = generatePassword(8);
        passwordEnabled = true;
    }
    const share = new LanShareServer({
        upstream: args.upstream,
        host: args.host,
        port: args.port,
        password,
        passwordEnabled,
        ttlMinutes: args.ttlMinutes,
        allowLoopback: args.allowLoopback
    });
    const info = await share.start();
    if (passwordEnabled) console.log(`[LanShare] 访问密码：${password}`);
    else console.log('[LanShare] 未设置访问密码（仅访客权限；请只在可信局域网使用）');
    const addrs = listPrivateAddresses();
    if (addrs.length > 1) {
        console.log(`[LanShare] 其它可绑定地址：${addrs.map((a) => a.address).join(', ')}（用 --bind 指定）`);
    }
    void info;
    const shutdown = async () => {
        console.log('\n[LanShare] 正在停止分享...');
        await share.stop();
        process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    return share;
}

if (require.main === module) {
    runCli(process.argv.slice(2)).catch((e) => {
        console.error(`[LanShare] 启动失败：${(e && e.message) || e}`);
        process.exitCode = 1;
    });
}

module.exports = {
    LanShareServer,
    createLanShare,
    generatePassword,
    hashPassword,
    redactJson,
    isSensitiveKey,
    isAllowedBindAddress,
    listPrivateAddresses,
    DEFAULT_ALLOW,
    COOKIE_NAME
};