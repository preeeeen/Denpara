// ======================================================
// src/drrr.js —— DRRR API 客户端（无浏览器）
//   登录 / 大厅 / 进房 / 房间状态 / 发言 / 管理接口封装。
// ======================================================
'use strict';

// 优先 IPv4，避免 IPv6 链路卡死导致登录/房间请求/WebSocket 超时。
const dns = require('dns');
try { dns.setDefaultResultOrder('ipv4first'); } catch { }

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { solvePoWAsync, runPowJob, buildAnswer } = require('./pow');
const { normalizeAttachmentUrl, parseDrrrCommand } = require('./talk');

const BASE = 'https://drrr.com';
const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const SESSION_COOKIE = 'drrr-session-1';

// 登录时由服务器按 User-Agent 判定设备图标，登录后修改无效。
const DEVICE_UAS = {
    desktop: DEFAULT_UA,
    mobile: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    tablet: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    tv: 'Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) AppleWebKit/537.36 (KHTML, like Gecko) 76.0.3809.146/6.0 TV Safari/537.36',
    console: 'Mozilla/5.0 (PlayStation; PlayStation 5/2.26) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.0 Safari/605.1.15',
    glass: 'Mozilla/5.0 (Linux; Android 11; Glass 1) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/90.0.4430.91 Mobile Safari/537.36',
    watch: 'Mozilla/5.0 (Apple Watch; CPU WatchOS 10_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/10.0 Mobile/15E148 Safari/604.1',
    bot: 'DRRRBot/1.0 (+https://drrr.com)'
};
const DEVICE_LABELS = {
    desktop: '电脑（iMac 图标）',
    mobile: '手机（iPhone 图标）',
    tablet: '平板（iPad 图标）',
    tv: '电视（TV 图标）',
    console: '游戏机（手柄图标）',
    glass: '眼镜（Glass 图标）',
    watch: '手表（Watch 图标）',
    bot: 'Bot（扳手图标）'
};
function normalizeDevice(value) {
    const key = String(value == null ? '' : value).trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(DEVICE_UAS, key) ? key : 'desktop';
}

/** 判断是否是临时网络错误（适合重试），而不是 HTTP 业务错误 */
function isTransientNetworkError(e) {
    if (!e) return false;
    const msg = String(e.message || e);
    const code = e.code || (e.cause && e.cause.code) || '';
    if (e.name === 'TimeoutError' || e.name === 'AbortError') return true;
    if (/fetch failed|network|socket hang up|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ECONNREFUSED|UND_ERR/i.test(msg)) return true;
    return ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ENOTFOUND', 'ECONNREFUSED', 'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT'].includes(code);
}

/** 可重试的瞬时 HTTP 状态：429/408 与 5xx（含 Cloudflare 520）；401/403/404 等业务错误不重试 */
function isTransientHttpStatus(status) {
    const s = Number(status);
    return s === 408 || s === 425 || s === 429 || (s >= 500 && s <= 599);
}

/** 解析 Retry-After（秒数或 HTTP 日期）为毫秒；缺失/非法返回 0 */
function parseRetryAfterMs(value, now = Date.now()) {
    if (value === undefined || value === null) return 0;
    const s = String(value).trim();
    if (!s) return 0;
    if (/^\d+(?:\.\d+)?$/.test(s)) {
        const ms = Number(s) * 1000;
        return Number.isFinite(ms) && ms > 0 ? Math.ceil(ms) : 0;
    }
    const at = Date.parse(s);
    if (!Number.isFinite(at)) return 0;
    return Math.max(0, at - now);
}

// 房间状态读取 / 房主管理动作遇到瞬时故障（Cloudflare 520 等）时的有限退避间隔（毫秒）
const ROOM_TRANSIENT_RETRY_DELAYS_MS = [1500, 3000, 5000];

class DrrrError extends Error {
    constructor(message, code, detail) {
        super(message);
        this.code = code || 'DRRR_ERROR';
        this.detail = detail;
    }
}

class CookieJar {
    constructor() { this.map = new Map(); }
    absorb(res) {
        const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
        for (const line of raw) {
            const [pair] = line.split(';');
            const idx = pair.indexOf('=');
            if (idx > 0) {
                const name = pair.slice(0, idx).trim();
                const val = pair.slice(idx + 1).trim();
                if (val && val !== '""') this.map.set(name, val);
            }
        }
    }
    header() {
        return Array.from(this.map.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
    }
    hasSession() { return this.map.has(SESSION_COOKIE); }
    clear() { this.map.clear(); }
}

class DrrrClient {
    /**
     * @param {object} opts
     * @param {string} opts.name        DRRR 用户名（账号名）
     * @param {string} [opts.tripcode]  DRRR 口令（tripcode）
     * @param {string} [opts.icon]      头像标识（默认 kanra）
     * @param {string} [opts.language]  界面语言（默认 zh-CN）
     * @param {string} [opts.device]    登录设备（desktop/mobile/tablet/tv/console/glass/watch/bot）
     * @param {(line:string)=>void} [opts.log] 日志函数
     */
    constructor(opts) {
        this.name = opts.name;
        this.tripcode = opts.tripcode || '';
        this.icon = opts.icon || 'kanra';
        this.language = opts.language || 'zh-CN';
        this.device = normalizeDevice(opts.device);
        this.userAgent = DEVICE_UAS[this.device];
        this.log = opts.log || (() => { });
        this.jar = new CookieJar();
        this.profile = null;   // 登录后的 profile {id,name,tripcode,icon,...}
        this.room = null;      // 最近一次快照/事件更新的房间状态
        this.sessionValid = false;
        this.sessionPath = opts.sessionPath || '';
        this._lastSavedCookie = '';
        this._lastSaveAt = 0;
        this._selfEchoes = [];   // 最近收到的“自己发出的 talk”回显（用于送达确认）
        this.onRoomMetaChanged = typeof opts.onRoomMetaChanged === 'function' ? opts.onRoomMetaChanged : null; // 房名/简介等修改成功后立即通知运行时
        this.roomWelcomeMessage = '';    // 当前房间的房主打招呼（仅房主可从房间状态读取）
        this.roomWelcomeLoaded = false;  // 是否已从服务器读到当前房间的打招呼设置
        this.roomForbiddenKeyword = '';    // 当前房间的名称违禁词（仅房主可从房间状态读取）
        this.roomForbiddenKeywordLoaded = false; // 是否已从服务器读到当前房间的名称违禁词
    }

    _sessionIdentity() {
        return {
            name: String(this.name || '').trim(),
            tripcodeHash: crypto.createHash('sha256').update(String(this.tripcode || '')).digest('hex').slice(0, 20),
            icon: this.icon || 'kanra',
            device: this.device,
            language: this.language || 'zh-CN'
        };
    }

    /** 保存会话（cookie + profile）到账号数据目录，重启后可直接复用，省去重新解登录 PoW */
    saveSession(force = false) {
        if (!this.sessionPath || !this.jar.hasSession() || !this.profile) return false;
        const now = Date.now();
        const cookie = this.jar.header();
        if (!force && cookie === this._lastSavedCookie && now - this._lastSaveAt < 60000) return false;
        try {
            const dir = path.dirname(this.sessionPath);
            fs.mkdirSync(dir, { recursive: true });
            const data = {
                version: 1,
                ...this._sessionIdentity(),
                cookie: Array.from(this.jar.map.entries()),
                profile: this.profile,
                savedAt: now
            };
            const tmp = this.sessionPath + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
            fs.renameSync(tmp, this.sessionPath);
            this._lastSavedCookie = cookie;
            this._lastSaveAt = now;
            return true;
        } catch {
            return false;
        }
    }

    /** 恢复会话；账号名/tripcode/头像/设备不一致时拒绝，避免用错账号的 cookie */
    restoreSession() {
        if (!this.sessionPath) return false;
        let data;
        try { data = JSON.parse(fs.readFileSync(this.sessionPath, 'utf8')); } catch { return false; }
        if (!data || !Array.isArray(data.cookie) || !data.cookie.length || !data.profile) return false;
        const want = this._sessionIdentity();
        if (String(data.name || '').trim() !== want.name) return false;
        if (String(data.tripcodeHash || '') !== want.tripcodeHash) return false;
        if (String(data.icon || 'kanra') !== want.icon) return false;
        if (String(data.device || 'desktop') !== want.device) return false;
        const jar = new CookieJar();
        for (const pair of data.cookie) {
            if (Array.isArray(pair) && pair[0]) jar.map.set(String(pair[0]), String(pair[1] || ''));
        }
        if (!jar.hasSession()) return false;
        this.jar = jar;
        this.profile = data.profile;
        this.sessionValid = true;
        this._lastSavedCookie = jar.header();
        this._lastSaveAt = Date.now();
        this.log(`♻️ 已恢复上次登录会话（${data.profile.name || this.name}），免重新登录`);
        return true;
    }

    /** 切换登录设备（只影响之后发起的登录请求；必须重新登录才会生效） */
    setDevice(device) {
        this.device = normalizeDevice(device);
        this.userAgent = DEVICE_UAS[this.device];
        return this.device;
    }

    // ---------- 基础请求 ----------
    async _fetch(url, { method = 'GET', body = null, redirect = 'follow', extraHeaders = {}, accept = 'json', timeoutMs = 30000 } = {}) {
        const ACCEPT_JSON = 'application/json, text/javascript, */*; q=0.01';
        const ACCEPT_HTML = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8';
        const headers = Object.assign({
            'User-Agent': this.userAgent || DEFAULT_UA,
            'Accept': accept === 'html' ? ACCEPT_HTML : ACCEPT_JSON,
            'Accept-Language': 'zh-CN,zh;q=0.9'
        }, extraHeaders);
        const cookie = this.jar.header();
        if (cookie) headers['Cookie'] = cookie;
        if (body) headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
        const signal = timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : undefined;
        return fetch(url, { method, headers, body: body || undefined, redirect, signal });
    }

    async _text(res) { try { return await res.text(); } catch { return ''; } }

    _sleep(ms) { return new Promise(r => setTimeout(r, Math.max(0, Number(ms) || 0))); }

    // ---------- 登录 ----------
    _parseHomeChallenge(html) {
        const pick = (re) => {
            const m = html.match(re);
            return m ? m[1] : null;
        };
        const nonce = pick(/name="nonce"\s+value="([^"]+)"/);
        const timestamp = pick(/name="timestamp"\s+value="([^"]+)"/);
        const difficulty = pick(/name="difficulty"\s+value="([^"]+)"/);
        const token = pick(/name="token"\s+data-value="([^"]+)"/) || '';
        if (!nonce || !timestamp || !difficulty) {
            // 保存登录页，便于排查拦截页或页面结构变更。
            try {
                const fs = require('fs');
                const path = require('path');
                const dir = path.join(__dirname, '..', 'data');
                fs.mkdirSync(dir, { recursive: true });
                fs.writeFileSync(path.join(dir, 'debug-home.html'), html);
            } catch { }
            throw new DrrrError('登录页解析失败：找不到 challenge 参数（可能被 Cloudflare 拦截或页面结构变更，见 data/debug-home.html）', 'CHALLENGE_PARSE');
        }
        return { nonce, timestamp, difficulty, token };
    }

    async login(opts = {}) {
        // 官方用户名上限为 10 个字符
        const name = String(this.name || '').trim();
        if (!name) throw new DrrrError('账号名不能为空（config.json 的 account.name 或面板"配置"里填写）', 'NAME_EMPTY');
        if (name.length > 10) throw new DrrrError(`账号名过长（官方上限 10 字符，当前 ${name.length}）`, 'NAME_TOO_LONG');
        this.name = name;

        // 网络抖动 / Cloudflare 偶发拦截 / challenge 被拒 → 整体重试一轮
        let lastErr = null;
        for (let round = 0; round < 2; round++) {
            try {
                return await this._loginRound(round, opts);
            } catch (e) {
                if (e.code === 'NAME_EMPTY' || e.code === 'NAME_TOO_LONG') throw e;
                if (e.code === 'POW_PREEMPTED') {
                    // 被手动进房抢占线程：不算失败，重新拉登录挑战再排队
                    this.sessionValid = false;
                    this.jar.clear();
                    this.log('🔁 登录 PoW 被更高优先级任务打断，重新排队...');
                    round--;
                    await new Promise(r => setTimeout(r, 200));
                    continue;
                }
                lastErr = e;
                this.sessionValid = false;
                this.jar.clear();
                if (round === 0) {
                    this.log(`⚠️ 登录失败：${e.message} —— 8 秒后重新登录...`);
                    await new Promise(r => setTimeout(r, 8000));
                }
            }
        }
        throw lastErr;
    }

    async _loginRound(roundNo, opts = {}) {
        this.log(roundNo > 0 ? '🔑 重新开始登录流程...' : '🔑 开始登录流程...');
        this.jar.clear();

        // 1. 拉登录页，拿 challenge 与预置会话（网络错误 / Cloudflare 拦截时自动重试）
        let res = null, html = '';
        for (let attempt = 0; attempt < 4; attempt++) {
            try {
                res = await this._fetch(BASE + '/', { accept: 'html', timeoutMs: 60000 });
                html = await this._text(res);
                this.jar.absorb(res);
                if (res.status >= 500 || res.status === 403 || res.status === 429) {
                    throw new DrrrError(`登录页 HTTP ${res.status}`, 'HOME_HTTP');
                }
                if (html.includes('name="nonce"')) break;
                this.log(`⚠️ 登录页异常（第 ${attempt + 1} 次尝试），稍后重试...`);
            } catch (e) {
                this.log(`⚠️ 登录页连接失败（第 ${attempt + 1} 次）：${e.message}，稍后重试...`);
            }
            await new Promise(r => setTimeout(r, Math.min(15000, 3000 * (attempt + 1))));
        }
        if (!html || !html.includes('name="nonce"')) {
            this._parseHomeChallenge(html || '');   // 失败时保存 debug-home.html 并抛出错误
            throw new DrrrError('登录页解析失败', 'CHALLENGE_PARSE');
        }
        const ch = this._parseHomeChallenge(html);

        // 2. 解 PoW（多线程）
        this.log(`🧩 解登录 PoW（difficulty=${ch.difficulty}）...`);
        let loginPowLoggedAt = 0;
        const result = await solvePoWAsync(ch.nonce, ch.timestamp, ch.difficulty, undefined, {
            onProgress: ({ hashes, ms }) => {
                const now = Date.now();
                if (now - loginPowLoggedAt < 10000) return;
                loginPowLoggedAt = now;
                this.log(`⏳ 登录 PoW 求解中：已用 ${Math.round(ms / 1000)}s，${hashes} 次哈希（${Math.round(hashes / Math.max(1, ms / 1000) / 1000)}k/s）`);
            },
            priority: typeof opts.priority === 'function' ? opts.priority : (opts.priority || 2)   // 排队期间可被提升（手动进房把登录提到 3）；与自动进房同级时按先来后到
        });
        this.log(`✅ PoW 完成：counter=${result.counter}（${result.hashes} 次哈希，${result.ms}ms）`);
        const challenged = buildAnswer(ch.nonce, ch.timestamp, ch.difficulty, result);

        // 3. 提交登录表单（官方表单字段原样）
        const form = new URLSearchParams({
            name: this.name,
            tripcode: this.tripcode,
            token: ch.token,
            nonce: ch.nonce,
            timestamp: ch.timestamp,
            difficulty: String(ch.difficulty),
            challenged: challenged,
            credit_token: '',
            credit_client: '',
            icon: this.icon,
            language: this.language,
            login: 'ENTER'
        });
        // 登录页 GET 会先发一个匿名 drrr-session-1，因此 Cookie 存在不代表登录成功。
        // 登录 POST 被拒（例如 HTTP 406：Tripcode 太简单）时必须把服务端原因直接报出，
        // 不能继续拿匿名 Cookie 去请求 lounge，再把连锁的 401 当成登录失败原因。
        const beforeSession = this.jar.map.get(SESSION_COOKIE) || '';
        res = await this._fetch(BASE + '/', { method: 'POST', body: form.toString(), redirect: 'manual', timeoutMs: 60000 });
        this.jar.absorb(res);
        const loc = res.headers.get('location') || '';

        if (res.status >= 300 && res.status < 400) {
            this.log(`↪️ 登录提交 → HTTP ${res.status} ${loc || '(无跳转)'}`);
        } else {
            const body = await this._text(res);
            let payload = null;
            try { payload = JSON.parse(body); } catch { }
            const serverError = payload && typeof payload.error === 'string' ? payload.error.trim().slice(0, 200) : '';
            // 非 3xx：可能 challenge 被拒（返回登录页）或限流页
            if (body.includes('name="nonce"')) {
                throw new DrrrError('登录被拒：返回了登录页（challenge 可能已过期或校验失败）', 'LOGIN_REJECTED');
            }
            if (serverError) {
                this.log(`↪️ 登录提交被拒 → HTTP ${res.status}：${serverError}`);
                throw new DrrrError(`登录被拒（HTTP ${res.status}）：${serverError}`, 'LOGIN_REJECTED');
            }
            if (res.status < 200 || res.status >= 300) {
                throw new DrrrError(`登录被拒：登录提交返回 HTTP ${res.status}`, 'LOGIN_REJECTED');
            }
            this.log(`↪️ 登录提交 → HTTP ${res.status}（无跳转）${payload && payload.message === 'ok' ? '：ok' : ''}`);
        }

        if (!this.jar.hasSession() || (this.jar.map.get(SESSION_COOKIE) || '') === beforeSession) {
            throw new DrrrError('登录失败：未取得会话 Cookie（drrr-session-1）', 'NO_SESSION');
        }

        // 4. 拉取个人资料验证登录态
        let lounge;
        try {
            lounge = await this.loungeJSON(true, { timeoutMs: 60000 });
        } catch (e) {
            throw new DrrrError(`登录后验证失败：${e.message}`, 'LOGIN_VERIFY');
        }
        if (!lounge || !lounge.profile) {
            throw new DrrrError('登录后未能获取 profile', 'NO_PROFILE');
        }
        this.profile = lounge.profile;
        this.sessionValid = true;
        this.saveSession(true);
        this.log(`✅ 登录成功：${this.profile.name}（id=${this.profile.id}）`);
        return this.profile;
    }

    /** 会话失效时自动重登 */
    async ensureSession() {
        if (this.sessionValid && this.jar.hasSession()) return;
        this.log('♻️ 会话失效，自动重新登录...');
        this.sessionValid = false;
        await this.login();
    }

    // ---------- 大厅 ----------
    async loungeJSON(flush = false, { timeoutMs = 30000 } = {}) {
        const res = await this._fetch(`${BASE}/lounge?api=json`, {
            extraHeaders: flush ? { 'Cache-Control': 'no-store' } : {},
            timeoutMs
        });
        this.jar.absorb(res);
        const text = await this._text(res);
        if (res.status !== 200) throw new DrrrError(`lounge HTTP ${res.status}`, 'LOUNGE_HTTP');
        let data;
        try { data = JSON.parse(text); } catch {
            throw new DrrrError('lounge 返回非 JSON（可能需要重新登录）', 'LOUNGE_HTML', text.slice(0, 120));
        }
        if (data && data.profile) {
            this.profile = data.profile;
            this.sessionValid = true;
            this.saveSession();
        }
        return data;
    }

    /**
     * 进房挑战来自 lounge?api=json 顶层 challenge 字段。
     */
    async getLoungeChallenge() {
        const lounge = await this.loungeJSON(true, { timeoutMs: 60000 });
        const ch = lounge && lounge.challenge;
        if (!ch || !ch.nonce) throw new DrrrError('大厅数据中没有 challenge 字段（接口可能变更）', 'JOIN_CHALLENGE');
        return {
            nonce: String(ch.nonce), timestamp: String(ch.timestamp), difficulty: Number(ch.difficulty),
            expires: ch.expires === undefined ? null : ch.expires
        };
    }

    /** 进入房间（官方 post_room_join：POST /room，表单 id + challenged） */
    async joinRoom(roomId, opts = {}) {
        await this.ensureSession();
        const priority = opts && opts.priority ? opts.priority : 2;

        // challenge 有有效期：先在 PoW 队列拿到名额，再拉取最新 challenge 并求解。
        const { ch, result } = await runPowJob(async () => {
            const ch = await this.getLoungeChallenge();
            this.log(`🧩 解进房 PoW（difficulty=${ch.difficulty}${ch.expires !== null ? `，expires=${ch.expires}` : ''}）...`);
            let joinPowLoggedAt = 0;
            const result = await solvePoWAsync(ch.nonce, ch.timestamp, ch.difficulty, undefined, {
                onProgress: ({ hashes, ms }) => {
                    const now = Date.now();
                    if (now - joinPowLoggedAt < 10000) return;
                    joinPowLoggedAt = now;
                    this.log(`⏳ 进房 PoW 求解中：已用 ${Math.round(ms / 1000)}s，${hashes} 次哈希（${Math.round(hashes / Math.max(1, ms / 1000) / 1000)}k/s）`);
                },
                direct: true
            });
            this.log(`✅ PoW 完成：counter=${result.counter}（${result.hashes} 次哈希，${result.ms}ms）`);
            return { ch, result };
        }, priority);
        const challenged = buildAnswer(ch.nonce, ch.timestamp, ch.difficulty, result);
        const form = new URLSearchParams({ id: String(roomId), challenged });
        const res = await this._fetch(`${BASE}/room`, { method: 'POST', body: form.toString(), timeoutMs: 60000 });
        this.jar.absorb(res);
        const text = await this._text(res);
        if (res.status >= 400) throw new DrrrError(`进房失败 HTTP ${res.status}: ${text.slice(0, 150)}`, 'JOIN_HTTP');

        // 服务器拒绝进房时可能返回 {"error":"...","url":"..."}（HTTP 仍为 200），
        //   最常见的是「已存在相同名称」：上一次会话的实时连接还挂在房间里。
        //   以前这里忽略 body，只报“未获取到房间状态”，看不出真正原因。
        let body = null;
        try { body = JSON.parse(text); } catch { /* 非 JSON 属正常进房 */ }
        if (body && body.error) {
            const errText = String(body.error);
            if (!opts.retried && /相同名称|同名|already/i.test(errText)) {
                this.log(`⚠️ 房间内已有同名用户（旧会话残留）：${errText}，先清退再重进...`);
                await this.leaveRoom().catch(() => { });
                await new Promise(r => setTimeout(r, 2000));
                return this.joinRoom(roomId, { retried: true, priority: opts.priority });
            }
            throw new DrrrError(`进房被拒绝：${errText}`, 'JOIN_REJECTED');
        }

        // 进房后立即拉一次房间状态确认；DRRR/网络抖动时这一步可能超时，
        // 但 POST /room 已经成功（服务器端确实进房了），不能因此报「进房失败」误导用户。
        let st = null;
        try {
            st = await this.roomJSON(true, { timeoutMs: 60000 });
        } catch (e) {
            this.log(`⚠️ 进房后读取房间状态失败：${e.message}（进房请求已提交，等待一次性快照重试或实时连接确认）`);
        }
        if (!st) return this.room || null;
        if (!st.room) throw new DrrrError('进房后未获取到房间状态（可能未加入成功，challenged 校验可能失败）', 'JOIN_VERIFY');
        this._selfEchoes = [];
        this.log(`✅ 已进入房间：${st.room.name}`);
        return st.room;
    }

    /**
     * 创建房间（与 DRRR 本体 /create_room 表单一致）
     * POST https://drrr.com/create_room
     * 表单：name / description / limit / language / theme / music / music_full_mode /
     * adult / conceal / submit；成功后自动处于新房间（读取 room JSON 确认）
     * topic 主题支持 description / dark / light；缺省保留旧行为 dark。
     */
    async createRoom(opts = {}) {
        await this.ensureSession();
        const name = String(opts.name || '').trim().slice(0, 50);
        if (!name) throw new DrrrError('房间名不能为空', 'CREATE_NAME');
        const lim = Math.max(2, Math.min(50, Number(opts.limit) || 10));
        const theme = ['description', 'dark', 'light'].includes(opts.theme) ? opts.theme : 'dark';
        const music = !!opts.music;
        const musicFullMode = music && !!opts.musicFullMode;
        const adult = !!opts.adult;
        const conceal = !!opts.hidden;
        const form = new URLSearchParams({
            name,
            description: String(opts.description || '').trim().slice(0, 140),
            limit: String(lim),
            language: String(opts.language || this.language || 'zh-CN'),
            theme,
            music: music ? 'true' : 'false',
            music_full_mode: musicFullMode ? 'true' : 'false',
            adult: adult ? 'true' : 'false',
            conceal: conceal ? 'true' : 'false',
            submit: '创建房间'
        });
        const res = await this._fetch(`${BASE}/create_room`, {
            method: 'POST', body: form.toString(), redirect: 'manual', timeoutMs: 60000
        });
        this.jar.absorb(res);
        const text = await this._text(res);
        if (res.status >= 500) throw new DrrrError(`创建房间失败 HTTP ${res.status}: ${text.slice(0, 120)}`, 'CREATE_HTTP');
        let room = null;
        for (let i = 0; i < 3 && !room; i++) {
            if (i > 0) await new Promise(r => setTimeout(r, 3000));
            try {
                const st = await this.roomJSON(true, { keepRoomOnHtml: true });
                room = (st && st.room) || null;
            } catch { /* 建房后短时限速/抖动，重试读取房间 */ }
        }
        if (!room) {
            const brief = text.replace(/\s+/g, ' ').trim().slice(0, 140);
            throw new DrrrError(`创建房间未生效（可能被限速或参数不合法）${brief ? '：' + brief : ''}`, 'CREATE_FAILED');
        }
        this.log(`🏠 已创建房间：${room.name || name}`);
        return { ok: true, room };
    }

    /** 离开房间（官方表单 data={'leave':'leave'}） */
    async leaveRoom() {
        const res = await this._postRoom({ leave: 'leave' });
        this.room = null;
        this._selfEchoes = [];
        this.log('🚪 已离开房间');
        return res;
    }

    // ---------- 房间状态 ----------
    async roomJSON(flush = false, { keepRoomOnHtml = false, timeoutMs = 30000 } = {}) {
        const res = await this._fetch(`${BASE}/room?api=json`, {
            extraHeaders: flush ? { 'Cache-Control': 'no-store' } : {},
            timeoutMs
        });
        this.jar.absorb(res);
        const text = await this._text(res);
        if (res.status !== 200) {
            const err = new DrrrError(`room HTTP ${res.status}`, 'ROOM_HTTP');
            err.status = res.status;
            err.retryAfterMs = parseRetryAfterMs(res.headers.get('retry-after'));
            throw err;
        }
        let data;
        try { data = JSON.parse(text); } catch {
            // 返回 HTML 说明会话或房间状态异常（例如被踢回大厅）；
            // 房间快照/重连校验时保留房间状态，避免单次异常被误判为被踢。
            if (!keepRoomOnHtml) this.room = null;
            throw new DrrrError('room 返回非 JSON（会话或房间状态异常）', 'ROOM_HTML', text.slice(0, 120));
        }
        if (data && data.profile) {
            this.profile = data.profile;
            this.sessionValid = true;
            this.saveSession();
        }
        this.room = (data && data.room) || null;
        return data;
    }

    /** roomJSON 抛出的错误是否属于可重试的瞬时故障（网络 / 429 / 5xx / 临时 HTML 页）；401/403/404 等不重试 */
    _isTransientRoomError(e) {
        if (!e) return false;
        if (isTransientNetworkError(e)) return true;
        if (e.code === 'ROOM_HTML' || e.code === 'ROOM_STATE_HTML') return true;
        if (e.code === 'ROOM_HTTP' || e.code === 'ROOM_STATE_HTTP') {
            const status = Number(e.status || ((String(e.message || '').match(/HTTP\s+(\d{3})/i) || [])[1]));
            return isTransientHttpStatus(status);
        }
        return false;
    }

    /**
     * 带有限退避重试的 roomJSON：Cloudflare 偶发 520/5xx、网络抖动或临时 HTML 页时重试，
     * 非瞬时错误（401/403/404 等）立即抛出。重试期间始终保留 this.room，
     * 只有最终仍是 HTML 且调用方未要求保留时才清空它。
     */
    async _roomJSONRetry(flush = false, { keepRoomOnHtml = false, timeoutMs = 30000, retryDelaysMs = ROOM_TRANSIENT_RETRY_DELAYS_MS } = {}) {
        const delays = Array.isArray(retryDelaysMs) ? retryDelaysMs : [];
        let lastErr = null;
        for (let attempt = 0; attempt <= delays.length; attempt++) {
            try {
                return await this.roomJSON(flush, { keepRoomOnHtml: true, timeoutMs });
            } catch (e) {
                lastErr = e;
                if (!this._isTransientRoomError(e) || attempt >= delays.length) break;
                const waitMs = Math.max(0, Number(delays[attempt]) || 0);
                this.log(`⚠️ 读取房间状态偶发失败（${String(e.message || e).slice(0, 80)}），${(waitMs / 1000).toFixed(1)}s 后重试（${attempt + 1}/${delays.length}）...`);
                if (waitMs > 0) await this._sleep(waitMs);
            }
        }
        if (lastErr && lastErr.code === 'ROOM_HTML' && !keepRoomOnHtml) this.room = null;
        throw lastErr;
    }

    /**
     * 官方房间状态（GET /json.php）：除房间/成员外还带房主的 welcome_message、
     * forbidden_keyword 以及新成员的一次性 welcome {id, content}；这些字段不在 /room?api=json 里。
     * 不覆盖 this.room，调用方按需应用欢迎语字段。
     */
    async roomState(flush = false, { timeoutMs = 15000 } = {}) {
        const extraHeaders = { 'X-Requested-With': 'XMLHttpRequest', Referer: `${BASE}/room/` };
        if (flush) extraHeaders['Cache-Control'] = 'no-store';
        const res = await this._fetch(`${BASE}/json.php`, { extraHeaders, timeoutMs });
        this.jar.absorb(res);
        const text = await this._text(res);
        if (res.status !== 200) {
            const err = new DrrrError(`room state HTTP ${res.status}`, 'ROOM_STATE_HTTP');
            err.status = res.status;
            throw err;
        }
        let data;
        try { data = JSON.parse(text); } catch {
            throw new DrrrError('room state 返回非 JSON', 'ROOM_STATE_HTML', text.slice(0, 120));
        }
        if (!data || typeof data !== 'object' || data.error) {
            throw new DrrrError(`room state 错误：${String((data && data.error) || '空响应').slice(0, 120)}`, 'ROOM_STATE_ERROR');
        }
        if (data.profile) {
            this.profile = data.profile;
            this.sessionValid = true;
            this.saveSession();
        }
        return data;
    }

    /** 带有限退避的 roomState（用于写入后回读确认与打招呼按需读取；普通读取每次只取一次） */
    async _roomStateRetry(flush = false, { timeoutMs = 15000, retryDelaysMs = ROOM_TRANSIENT_RETRY_DELAYS_MS } = {}) {
        const delays = Array.isArray(retryDelaysMs) ? retryDelaysMs : [];
        let lastErr = null;
        for (let attempt = 0; attempt <= delays.length; attempt++) {
            try {
                return await this.roomState(flush, { timeoutMs });
            } catch (e) {
                lastErr = e;
                if (!this._isTransientRoomError(e) || attempt >= delays.length) break;
                const waitMs = Math.max(0, Number(delays[attempt]) || 0);
                if (waitMs > 0) await this._sleep(waitMs);
            }
        }
        throw lastErr;
    }

    // ---------- 发言 / 管理 ----------
    /**
     * 发言请求不是幂等的：网络错误时服务器可能已经把消息发出去了，只是响应丢了。
     * 直接重试会造成「同一句连发两遍」。这里先回查房间消息确认，再决定是否重试。
     */
    async _sentAlready(params) {
        if (!Object.prototype.hasOwnProperty.call(params, 'message')) return false;
        const rawText = String(params.message || '');
        const native = parseDrrrCommand(rawText);
        const want = rawText.replace(/^\/me\s+/, '').trim();
        if (!want && !native) return false;

        // 给服务器一点时间把 talk 写进房间状态
        await new Promise(r => setTimeout(r, 500));

        let st;
        try {
            st = await this.roomJSON(true, { keepRoomOnHtml: true, timeoutMs: 8000 });
        } catch { return null; }   // null = 无法确认
        const talks = (st && st.room && st.room.talks) || [];
        const myId = this.profile && this.profile.id;
        const myName = this.profile && this.profile.name;
        const now = Date.now();

        return talks.some(t => {
            if (!t || !t.from) return false;
            if (myId && t.from.id && t.from.id !== myId) return false;
            if (!myId && t.from.name && t.from.name !== myName) return false;
            const raw = Number(t.time) || 0;
            const ms = raw > 1e12 ? raw : raw * 1000;   // DRRR talk.time 是秒级浮点
            const recent = !ms || (now - ms) >= -5000 && (now - ms) < 60000;
            if (!recent) return false;
            if (native) return this._nativeEchoMatches(native, t.type || 'message', t.content || '');
            return String(t.message || '').trim() === want;
        });
    }

    async _postRoom(params, { retries = 2, verifyApplied = null, transientAttempt = 0 } = {}) {
        await this.ensureSession();
        const form = new URLSearchParams();
        for (const [k, v] of Object.entries(params)) form.append(k, String(v));
        const body = form.toString();
        // 管理类动作（kick/ban/unban/new_host）的“是否已生效”回读回调：
        // 网络错误或 Cloudflare 520 等 5xx 时源站可能已处理但响应丢失 → 先回读确认再决定是否重试。
        const verifyIfPossible = async () => {
            if (typeof verifyApplied !== 'function') return null;
            try {
                const r = await verifyApplied();
                return r === true ? true : r === false ? false : null;
            } catch { return null; }
        };

        let res;
        for (let attempt = 0; ; attempt++) {
            try {
                res = await this._fetch(`${BASE}/room/?ajax=1&api=json`, {
                    method: 'POST', body, timeoutMs: 15000
                });
                break;
            } catch (e) {
                if (await verifyIfPossible() === true) {
                    this.log('✅ 请求响应异常，但回读房间状态确认已生效');
                    return { ok: true, confirmed: true, alreadyApplied: true };
                }
                if (attempt < retries && isTransientNetworkError(e)) {
                    // 发言类请求：先确认上一条是否已经上墙，避免重复发送
                    if (Object.prototype.hasOwnProperty.call(params, 'message')) {
                        const sent = await this._sentAlready(params);
                        if (sent === true) {
                            this.log('✅ 网络异常但上一条已发送成功，跳过重试（防止复读）');
                            return { alreadySent: true };
                        }
                        if (sent === null) {
                            this.log('⚠️ 无法确认上一条是否发送成功，为避免复读跳过重试');
                            throw e;
                        }
                    }
                    const wait = Math.min(8, 1 + attempt * 2);
                    this.log(`⚠️ 请求网络错误，${wait}s 后重试（${attempt + 1}/${retries}）：${e.message}`);
                    await this._sleep(wait * 1000);
                    continue;
                }
                throw e;
            }
        }
        this.jar.absorb(res);
        const text = await this._text(res);

        // 限速：官方会返回"等待秒数"（纯数字文本）或 429/503
        if (res.status === 429 || res.status === 503 || /^\s*\d+\s*$/.test(text)) {
            if (res.status === 503 && await verifyIfPossible() === true) {
                this.log('✅ 服务器返回 HTTP 503，但回读房间状态确认已生效');
                return { ok: true, confirmed: true, alreadyApplied: true };
            }
            const waitSec = /^\s*\d+\s*$/.test(text) ? parseInt(text, 10) : 3;
            if (retries > 0) {
                this.log(`⏳ 被限速，等待 ${waitSec}s 后重试...`);
                await this._sleep((waitSec + 0.5) * 1000);
                return this._postRoom(params, { retries: retries - 1, verifyApplied, transientAttempt });
            }
            throw new DrrrError(`限速重试耗尽（等待 ${waitSec}s）`, 'RATE_LIMITED');
        }
        // Cloudflare 520/522/524 等瞬时 5xx：幂等的管理型请求先回读核验，再有限退避重试
        if (typeof verifyApplied === 'function' && res.status >= 500) {
            if (await verifyIfPossible() === true) {
                this.log(`✅ 服务器返回 HTTP ${res.status}，但回读房间状态确认已生效`);
                return { ok: true, confirmed: true, alreadyApplied: true };
            }
            if (retries > 0) {
                const idx = Math.max(0, Number(transientAttempt) || 0);
                const waitMs = ROOM_TRANSIENT_RETRY_DELAYS_MS[Math.min(idx, ROOM_TRANSIENT_RETRY_DELAYS_MS.length - 1)];
                this.log(`⏳ 请求遇到 HTTP ${res.status}，${(waitMs / 1000).toFixed(1)}s 后重试（剩余 ${retries} 次）...`);
                await this._sleep(waitMs);
                return this._postRoom(params, { retries: retries - 1, verifyApplied, transientAttempt: idx + 1 });
            }
        }
        if (res.status >= 400) throw new DrrrError(`POST room HTTP ${res.status}: ${text.slice(0, 150)}`, 'ROOM_POST_HTTP');
        try { return JSON.parse(text); } catch { return { raw: text }; }
    }

    /**
     * 点歌（与官方音乐扩展 sendToDrrr 一致：POST /room/?ajax=1，表单 music/url/name）
     * 只能传歌曲页面/官方外链，DRRR 服务器自行解析播放地址；CDN 直链会被丢弃
     */
    async playMusic(url, name) {
        await this.ensureSession();
        const form = new URLSearchParams({
            music: 'music',
            url: String(url),
            name: String(name || '')
        });
        const post = () => this._fetch(`${BASE}/room/?ajax=1`, {
            method: 'POST', body: form.toString(), timeoutMs: 30000
        });
        // 官方限流：HTTP 200 + 正文「等一会，你发送的太快了」（或纯数字等待秒数）
        const isRateLimited = (status, text) =>
            status === 429 || status === 503
            || /^\s*\d+\s*$/.test(text)
            || /太快|等一会|稍等|等待|too\s+(fast|many)|slow\s*down/i.test(text);

        let res, text = '';
        for (let attempt = 0; attempt < 3; attempt++) {
            res = await post();
            this.jar.absorb(res);
            text = await this._text(res);
            if (!isRateLimited(res.status, text)) break;
            const num = (text.match(/\d+/) || [])[0];
            const waitSec = Math.min(30, Math.max(3, num ? parseInt(num, 10) : 10));
            this.log(`⏳ 点歌太频繁，等待 ${waitSec}s 后重试（${attempt + 1}/3）...`);
            await new Promise(r => setTimeout(r, (waitSec + 0.5) * 1000));
            if (attempt === 2) return { status: 429, body: text.slice(0, 300) };
        }
        return { status: res.status, body: text.slice(0, 300) };
    }

    /**
     * 官方原生播放队列加歌（与官方网页的 add-to-playlist 表单一致）。
     * 只提交歌曲页面（网易/QQ 等），由 DRRR 服务器解析和排期，不直接播放。
     * @param {string} url 歌曲页面 URL
     * @param {string} name 歌名 - 歌手（页面解析后服务器通常会回填自己的标题）
     * @param {'first'|'last'} [order] 官方 Play Next / Add to Queue
     */
    async enqueueMusic(url, name, order = 'last') {
        await this.ensureSession();
        const form = new URLSearchParams({
            music: 'music',
            url: String(url),
            name: String(name || ''),
            'add-to-playlist': order === 'first' ? 'first' : 'last'
        });
        const requestId = 'music-' + crypto.randomBytes(8).toString('hex');
        let last = { ok: false, error: '入队请求失败' };
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                const res = await this._fetch(`${BASE}/room/?ajax=1`, {
                    method: 'POST', body: form.toString(), timeoutMs: 30000,
                    extraHeaders: { 'X-Request-ID': requestId, 'X-Retry-Count': String(attempt) }
                });
                this.jar.absorb(res);
                const text = await this._text(res);
                const rateLimited = res.status === 429 || res.status === 503
                    || /^\s*\d+\s*$/.test(text)
                    || /太快|等一会|稍等|too\s+(fast|many)|slow\s*down|rate.?limit/i.test(text);
                if (rateLimited) {
                    const num = (text.match(/\d+/) || [])[0];
                    const waitSec = Math.min(15, Math.max(2, num ? parseInt(num, 10) : 5));
                    last = { ok: false, error: `入队被限速，等待 ${waitSec}s 后重试` };
                    if (attempt < 2) await this._sleep((waitSec + 0.5) * 1000);
                    continue;
                }
                if (res.status >= 400) {
                    last = { ok: false, error: `入队失败 HTTP ${res.status}: ${text.replace(/\s+/g, ' ').slice(0, 120)}` };
                    continue;
                }
                if (/<html|<!doctype/i.test(text) || /登录|login|not\s+in\s+a\s+room|不在.*房间/i.test(text.slice(0, 200))) {
                    last = { ok: false, error: `入队失败：${text.replace(/\s+/g, ' ').slice(0, 120)}` };
                    continue;
                }
                // 官方成功入队是 HTTP 200/208 空正文（实测 drrr.com 成功返回 0 字节）；非空正文是官方拒绝/警告，
                // 例如 DJ 模式下非房主会回「无房主权限。」——此时服务器不会广播 playlist-add，不能当成功去等回显。
                const warning = text.trim();
                if (warning && res.status !== 208) {
                    let message = warning;
                    try {
                        const json = JSON.parse(warning);
                        if (json && typeof json === 'object' && (json.error || json.message)) message = String(json.error || json.message);
                    } catch { /* 纯文本警告 */ }
                    message = message.replace(/\s+/g, ' ').slice(0, 160);
                    return { ok: false, status: res.status, error: message, warning: true, body: message, accepted: false };
                }
                return { ok: true, status: res.status, body: warning.slice(0, 200), accepted: res.status === 208 };
            } catch (e) {
                last = { ok: false, error: `入队网络错误：${String((e && e.message) || e).slice(0, 120)}` };
                if (attempt < 2) await this._sleep(1500 + attempt * 1000);
            }
        }
        return last;
    }

    /**
     * 发言（quiet=true 时带 loudness=3 悄悄话样式；to 为用户 id 时为私聊；url 为 DRRR 网页端附件 URL）
     * mention：被 @ 的成员 id（数组或逗号分隔字符串），对应官方前端的 mention 表单字段。
     * reliable=true 时走“回显确认 + 幂等自动重发”（面板手动发言用），返回发送结果对象。
     */
    async sendMessage(text, { to = null, quiet = false, url = '', mention = '', reliable = false, verifyTimeoutMs = 2000, maxAttempts = 4 } = {}) {
        if (text == null) return;
        text = String(text);
        const max = 140;
        if (text.length > max) text = text.slice(0, max - 3) + '...';
        const params = { message: text };
        if (to) params.to = to;
        if (quiet) params.loudness = 3;
        const attachUrl = String(url || '').trim();
        if (attachUrl) params.url = attachUrl;
        const mentionIds = Array.isArray(mention) ? mention.filter(Boolean).join(',') : String(mention || '').trim();
        if (mentionIds) params.mention = mentionIds;
        if (reliable) return this._sendMessageReliable(params, { verifyTimeoutMs, maxAttempts });
        return this._postRoom(params);
    }

    /** 账号运行时每收到一条“自己发出的 talk”回显就调用这里（socket 实时与 HTTP 快照两条路都会到） */
    noteSelfEcho(talk) {
        if (!talk) return;
        const item = {
            at: Date.now(),
            id: String(talk.id || ''),
            type: String(talk.type || 'message'),
            message: String(talk.rawMessage != null ? talk.rawMessage : (talk.message || '')),
            content: String(talk.content || ''),
            url: String(talk.url || '')
        };
        this._selfEchoes.push(item);
        if (this._selfEchoes.length > 200) this._selfEchoes.splice(0, this._selfEchoes.length - 200);
    }

    _normSendText(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

    /**
     * 原生命令的“成功回显”长什么样（与普通 message 不同）：
     *  /me /mc /milkcookies → type:'me'，正文在 content；/roll → type:'roll'；/share → type:'music'。
     * 其他游戏房指令类型未知，只把它当作非普通 message 事件。
     */
    _nativeEchoMatches(native, type, content) {
        if (!native) return false;
        const t = String(type || 'message');
        if (native.kind === 'me') return t === 'me' && this._normSendText(content || '') === this._normSendText(native.action);
        if (native.kind === 'roll') return t === 'roll';
        if (native.kind === 'share') return t === 'music';
        return t !== 'message' && t !== 'me' && t !== 'roll' && t !== 'music';
    }

    /** 统计当前房间里（已收到的回显 + 最近一次房间快照）与本次待发内容相符的自己的消息条数 */
    _sentCount(params) {
        const wantRaw = String(params.message == null ? '' : params.message);
        const native = parseDrrrCommand(wantRaw);
        const want = this._normSendText(wantRaw);
        const wantMe = /^\/me\s+/i.test(wantRaw) ? this._normSendText(wantRaw.replace(/^\/me\s+/i, '')) : '';
        const wantUrl = normalizeAttachmentUrl(params.url || '');
        const matches = (message, content, url, type) => {
            if (native) return this._nativeEchoMatches(native, type || 'message', content || '');
            if (type === 'me') {
                if (!wantMe) return false;
                return this._normSendText(content || '') === wantMe || this._normSendText(message || '') === wantMe;
            }
            if (type && type !== 'message') return false;
            if (want) return this._normSendText(message) === want;
            return !!wantUrl && normalizeAttachmentUrl(url || '') === wantUrl;
        };
        const seen = new Set();
        let count = 0;
        const consider = (id, message, content, url, type) => {
            if (!matches(message, content, url, type)) return;
            const key = id ? 'id:' + id : ('m:' + this._normSendText(message) + '|' + (url || ''));
            if (seen.has(key)) return;
            seen.add(key);
            count++;
        };
        for (const e of this._selfEchoes) consider(e.id, e.message, e.content, e.url, e.type);
        const myId = (this.profile && this.profile.id) || '';
        const talks = (this.room && Array.isArray(this.room.talks)) ? this.room.talks : [];
        if (myId) {
            for (const t of talks) {
                if (!t || !t.from || t.from.id !== myId) continue;
                consider(t.id, t.message, t.content, t.url, t.type || 'message');
            }
        }
        return count;
    }

    /** 等待“本次发言”的房间回显（数量比发送前多 1 条）；期间最多做一次强制房间快照探测 */
    async _waitForSent(params, beforeCount, timeoutMs) {
        const deadline = Date.now() + Math.max(0, Number(timeoutMs) || 0);
        const started = Date.now();
        let probed = false;
        for (;;) {
            if (this._sentCount(params) > beforeCount) return true;
            const now = Date.now();
            if (now >= deadline) break;
            if (!probed && now - started >= 350) {
                probed = true;
                try {
                    await this.roomJSON(true, { keepRoomOnHtml: true, timeoutMs: Math.min(8000, Math.max(1500, deadline - now)) });
                } catch { /* 探测失败不影响后续重发判断 */ }
                continue;
            }
            await new Promise(r => setTimeout(r, Math.min(90, Math.max(10, deadline - now))));
        }
        return this._sentCount(params) > beforeCount;
    }

    _sendRetryAfterMs(res, text) {
        let h = null;
        try { h = res && res.headers && res.headers.get ? res.headers.get('retry-after') : null; } catch { h = null; }
        if (h != null && String(h).trim() !== '') {
            const n = Number(h);
            if (Number.isFinite(n) && n >= 0) return Math.max(500, n * 1000);
            const at = Date.parse(h);
            if (Number.isFinite(at)) return Math.max(500, at - Date.now());
        }
        if (/^\s*\d+\s*$/.test(String(text || ''))) return Math.max(1000, parseInt(text, 10) * 1000);
        return null;
    }

    /**
     * 可靠发言：带官方同款 X-Request-ID / X-Retry-Count 头（同一请求号重复提交时服务器返回 208 去重）；
     * 发送后等待房间回显确认真的上了墙，没确认/被限速/网络错误时自动重发。
     * 返回 { confirmed, accepted?, alreadySent?, attempts, requestId }
     */
    async _sendMessageReliable(params, { verifyTimeoutMs = 2000, maxAttempts = 4 } = {}) {
        await this.ensureSession();
        const native = parseDrrrCommand(params.message == null ? '' : params.message);
        const requestId = 'send-' + crypto.randomBytes(8).toString('hex');
        const before = this._sentCount(params);
        const form = new URLSearchParams();
        for (const [k, v] of Object.entries(params)) form.append(k, String(v));
        const body = form.toString();
        let lastErr = null;
        let accepted = false;
        const total = Math.max(1, Number(maxAttempts) || 4);
        for (let attempt = 1; attempt <= total; attempt++) {
            let res = null, text = '', netErr = null;
            try {
                res = await this._fetch(`${BASE}/room/?ajax=1&api=json`, {
                    method: 'POST', body, timeoutMs: 15000,
                    extraHeaders: { 'X-Request-ID': requestId, 'X-Retry-Count': String(attempt - 1) }
                });
                this.jar.absorb(res);
                text = await this._text(res);
            } catch (e) { netErr = e; }

            if (netErr) {
                lastErr = netErr;
                const brief = String(netErr.message || netErr).slice(0, 80);
                this.log(`⚠️ 发言网络异常（第 ${attempt}/${total} 次）：${brief}`);
                // 网络异常时请求可能已送达：先等回显，确认已上墙就不再重发
                if (await this._waitForSent(params, before, 1200)) {
                    this.log('✅ 网络异常但已确认发言送达，跳过重发（防复读）');
                    return { alreadySent: true, confirmed: true, attempts: attempt, requestId };
                }
                if (!isTransientNetworkError(netErr) || attempt >= total) break;
                await new Promise(r => setTimeout(r, Math.min(8000, 600 * attempt)));
                continue;
            }

            const status = res.status;
            const retryAfterRaw = this._sendRetryAfterMs(res, text);
            const data = (() => { try { return JSON.parse(text); } catch { return null; } })();
            const dataIsContainer = !!(data && typeof data === 'object');
            if (data && typeof data === 'object' && typeof data.redirect === 'string' && data.redirect !== 'room') {
                throw new DrrrError(`发言失败：已不在房间或会话失效（${data.redirect}）`, 'SEND_DROPPED');
            }
            if (status === 401 || status === 403) {
                this.sessionValid = false;
                throw new DrrrError(`发言被拒（HTTP ${status}），登录状态可能已失效`, 'SEND_UNAUTHORIZED');
            }

            const waitRateLimited = async (waitMs, why) => {
                lastErr = new DrrrError(`发言被限速（${why}）`, 'RATE_LIMITED');
                this.log(`⏳ 发言被限速（${why}）${attempt < total ? `，${Math.ceil(waitMs / 1000)}s 后自动重新发送（第 ${attempt}/${total} 次）...` : '，重试次数已用尽'}`);
                if (await this._waitForSent(params, before, 300)) {
                    this.log('✅ 已确认发言送达，无需重发');
                    return { alreadySent: true, confirmed: true, attempts: attempt, requestId };
                }
                if (attempt >= total) return null;
                await new Promise(r => setTimeout(r, waitMs));
                return 'retry';
            };

            if (status === 429 || status === 503 || retryAfterRaw != null) {
                const waitMs = retryAfterRaw != null ? retryAfterRaw + 300 : Math.min(15000, 2500 * attempt);
                const rr = await waitRateLimited(waitMs, status === 429 || status === 503 ? `HTTP ${status}` : `等待 ${Math.ceil(waitMs / 1000)}s`);
                if (rr === 'retry') continue;
                if (rr) return rr;
                break;
            }
            if (status === 208) {
                this.log('✅ 服务器已确认该发言此前已处理（重复请求已去重）');
                return { alreadySent: true, confirmed: true, attempts: attempt, requestId };
            }
            if (status >= 500) {
                lastErr = new DrrrError(`服务器错误 HTTP ${status}`, 'SEND_HTTP');
                this.log(`⚠️ 发言服务器错误 HTTP ${status}，稍后自动重发（第 ${attempt}/${total} 次）...`);
                if (await this._waitForSent(params, before, 500)) return { alreadySent: true, confirmed: true, attempts: attempt, requestId };
                if (attempt >= total) break;
                await new Promise(r => setTimeout(r, Math.min(8000, 800 * attempt)));
                continue;
            }
            if (status >= 400) {
                throw new DrrrError(`发言失败 HTTP ${status}: ${String(text).slice(0, 120)}`, 'SEND_HTTP');
            }
            // 有些限速/拒绝以 HTTP 200 + 纯文本返回（JSON 对象可能是成功回执，不能把消息正文里的“稍等”等误判为限速）
            if (!dataIsContainer && (/^\s*\d+\s*$/.test(text) || /slow\s*down|too\s+fast|too\s+many|太快|等一会|稍等/i.test(text))) {
                const waitMs = retryAfterRaw != null ? retryAfterRaw + 300 : Math.min(15000, 3000 * attempt);
                const rr = await waitRateLimited(waitMs, '服务器提示发言过快');
                if (rr === 'retry') continue;
                if (rr) return rr;
                break;
            }

            // 原生命令被服务器拒绝/无可执行对象时，会用纯文本直接反馈原因
            // （例如 /roll player → “没有可以摇号的用户。”）。这是明确答复，不能当“没回显”去重发。
            const feedback = (!dataIsContainer && typeof text === 'string') ? text.trim() : '';
            if (native && feedback) {
                return { confirmed: true, accepted: true, attempts: attempt, requestId, feedback, native: native.kind };
            }
            // /me、/mc、/milkcookies 与游戏房指令：HTTP 2xx 空响应即已被服务器接收；
            // 其回显只在实时连接里出现（room.talks 不保存 /me），不要再等回显或重发。
            if (native && native.kind !== 'roll' && native.kind !== 'share') {
                return { confirmed: true, accepted: true, attempts: attempt, requestId, native: native.kind };
            }
            // 普通发言成功时 DRRR 返回 2xx 空响应（或 JSON 回执）；非空纯文本 / JSON error 是服务器的拒绝文案
            // （例如带附件但正文为空 → “Message is empty!”）。不能当成功反复重发并把“只有本地乐观气泡”留给用户。
            const serverError = (data && typeof data === 'object' && typeof data.error === 'string') ? data.error.trim() : '';
            if (!native && (feedback || serverError)) {
                if (await this._waitForSent(params, before, 800)) {
                    return { confirmed: true, attempts: attempt, requestId, feedback: feedback || serverError };
                }
                throw new DrrrError(`发言被服务器拒绝：${String(feedback || serverError).slice(0, 160)}`, 'SEND_REJECTED');
            }

            // 2xx：服务器接受了；等房间回显确认真的上了墙
            accepted = true;
            if (await this._waitForSent(params, before, verifyTimeoutMs)) {
                return { confirmed: true, attempts: attempt, requestId };
            }
            lastErr = new DrrrError('服务器已响应但未检测到发言回显', 'SEND_UNCONFIRMED');
            this.log(`⚠️ 服务器已接受发言但暂未检测到回显，自动重发确认（第 ${attempt}/${total} 次）...`);
            if (attempt >= total) break;
            await new Promise(r => setTimeout(r, 400));
        }
        if (accepted) {
            this.log('⚠️ 发言已提交，但未检测到房间回显；为避免误报失败按已提交处理');
            return { confirmed: false, accepted: true, attempts: total, requestId };
        }
        throw lastErr || new DrrrError('发言失败：多次自动重发仍未成功', 'SEND_FAILED');
    }

    /** /me 动作消息（官方限制长度 112+4） */
    async sendMe(text) {
        let t = String(text || '');
        if (t.length > 112) t = t.slice(0, 109) + '...';
        return this._postRoom({ message: '/me ' + t });
    }

    async kick(nameOrId) { return this._mod('kick', nameOrId); }
    async ban(nameOrId) { return this._mod('ban', nameOrId); }
    async unban(nameOrId) { return this._mod('unban', nameOrId); }

    async handover(nameOrId) {
        const res = await this._mod('new_host', nameOrId);
        // 转让成功后立即更新本地房间的 host 并通过 onRoomMetaChanged 推送 state，
        // 不要等下一次快照（DRRR 偶发 520/超时会拖很久，侧边栏会一直显示旧房主/自己仍是房主）。
        try { await this._applyLocalHostAfterHandover(nameOrId); } catch { /* 本地同步失败不影响已成功的转让 */ }
        return res;
    }

    /**
     * 转让房主成功后把 this.room.host 换成新房主，并通知运行时刷新本账号及同房间其他本地账号。
     * 目标优先从当前 room.users 取完整资料；找不到时回读一次房间状态；仍找不到且传入的是 32 位 ID 时
     * 先用该 ID 占位（侧边栏“房主”标记与 selfIsHost 都按 host.id 判断），等下一次快照补全资料。
     */
    async _applyLocalHostAfterHandover(nameOrId) {
        const raw = String(nameOrId == null ? '' : nameOrId).trim();
        if (!raw) return false;
        const isId = /^[a-f0-9]{32}$/i.test(raw);
        const findTarget = () => {
            const room = this.room;
            if (!room || typeof room !== 'object') return null;
            const users = Array.isArray(room.users) ? room.users : [];
            const hit = isId
                ? users.find(u => u && String(u.id || '').toLowerCase() === raw.toLowerCase())
                : users.find(u => u && String(u.name || '') === raw);
            return hit && hit.id ? hit : null;
        };
        let target = findTarget();
        if (!target) {
            try {
                await this._roomJSONRetry(true, { keepRoomOnHtml: true });
                target = findTarget();
            } catch { /* 回读失败则放弃完整资料，按下面规则处理 */ }
        }
        let host = null;
        if (target) {
            host = {
                id: String(target.id),
                name: String(target.name || ''),
                icon: String(target.icon || ''),
                tripcode: String(target.tripcode || ''),
                device: String(target.device || '')
            };
        } else if (isId) {
            host = { id: raw.toLowerCase(), name: '', icon: '', tripcode: '', device: '' };
        } else {
            return false;
        }
        const room = this.room;
        if (room && typeof room === 'object') {
            // 保留 room.host 上可能存在的房间级附加字段，只覆盖成员身份字段（name 明确覆盖，避免残留旧房主名字）
            room.host = { ...(room.host && typeof room.host === 'object' ? room.host : {}), ...host };
        }
        if (typeof this.onRoomMetaChanged === 'function') {
            try { this.onRoomMetaChanged({ host: { ...host } }); } catch { /* 通知失败不影响转让结果 */ }
        }
        return true;
    }

    /**
     * DRRR 的 unban 需要 id + 当时的名字；被封的人通常不在 users 里，所以单独处理。
     */
    async unbanUser(id, name) {
        await this.ensureSession();
        const params = { unban: id };
        if (name) params.userName = name;
        return this._postRoom(params, { retries: 3, verifyApplied: () => this._modVerifyApplied('unban', id) });
    }

    /**
     * 房主修改房间设置（房名 / 简介 / 人数上限 / 原版房间选项 / 原生打招呼 / 名称违禁词）。
     * 每项成功后立即更新内存里的 room 并通知运行时，面板/同房间账号无需等下一次快照。
     * 遇到 Cloudflare 520 等瞬时故障：读取房间状态有限退避重试；写入后回读确认是否已生效，
     * 已生效按成功处理（不重复改、不误报失败），未生效才重试（设置均为幂等赋值）。
     * @returns {Promise<{changed: string[], replies: string[], patch: object}>}
     */
    async updateRoom({ name, description, limit, djMode, knockLimit, historyMarker, welcomeMessage, forbiddenKeyword } = {}) {
        await this.ensureSession();
        const st = await this._roomJSONRetry();
        if (!st.room) throw new DrrrError('不在任何房间里', 'NOT_IN_ROOM');
        const hostId = st.room.host && st.room.host.id;
        if (!hostId || hostId !== (this.profile && this.profile.id)) {
            throw new DrrrError('只有房主才能修改房间设置', 'NOT_HOST');
        }

        const ops = [];
        const nameStr = name == null ? '' : String(name).trim();
        if (nameStr) ops.push({ field: 'room_name', value: nameStr, verify: 'text' });
        if (description != null) ops.push({ field: 'room_description', value: String(description).trim(), verify: 'text' });
        if (limit != null) {
            const n = parseInt(limit, 10);
            if (!(n >= 2 && n <= 50)) throw new DrrrError('人数上限需在 2~50 之间', 'BAD_LIMIT');
            ops.push({ field: 'room_limit', value: String(n), verify: 'text' });
        }
        if (djMode !== undefined) ops.push({ field: 'dj_mode', value: djMode ? 'true' : 'false', verify: 'option' });
        if (knockLimit !== undefined) ops.push({ field: 'knock_limit', value: knockLimit ? 'true' : 'false', verify: 'option' });
        if (historyMarker) ops.push({ field: 'history_marker', value: '1', verify: 'option' });
        if (welcomeMessage !== undefined && welcomeMessage !== null) {
            const welcome = String(welcomeMessage).trim();
            if (welcome.length > 140) throw new DrrrError('房主打招呼不能超过 140 个字符', 'BAD_ROOM_WELCOME');
            ops.push({ field: 'welcome_message', value: welcome, verify: 'welcome' });
        }
        if (forbiddenKeyword !== undefined && forbiddenKeyword !== null) {
            const keyword = String(forbiddenKeyword).trim();
            if (keyword && (keyword.length < 2 || keyword.length > 20)) {
                throw new DrrrError('名称违禁词需为 2–20 个字符（留空表示关闭）', 'BAD_ROOM_FORBIDDEN_KEYWORD');
            }
            ops.push({ field: 'forbidden_keyword', value: keyword, verify: 'forbidden' });
        }
        if (!ops.length) throw new DrrrError('没有要修改的内容（name/description/limit/djMode/knockLimit/historyMarker/welcomeMessage/forbiddenKeyword 至少填一个）', 'EMPTY_UPDATE');

        const changed = [], replies = [];
        const patch = {};
        const applyPatch = (p) => {
            Object.assign(patch, p);
            const room = this.room;
            if (room) {
                if (p.name !== undefined) room.name = p.name;
                if (p.description !== undefined) room.description = p.description;
                if (p.limit !== undefined) room.limit = p.limit;
                if (p.djMode !== undefined) { room.djMode = p.djMode; room.dj_mode = p.djMode; }
                if (p.knockLimit !== undefined) { room.knockLimit = p.knockLimit; room.knock_limit = p.knockLimit; room.knockLimited = p.knockLimit; }
                if (p.welcomeMessage !== undefined) room.welcomeMessage = p.welcomeMessage;
                if (p.forbiddenKeyword !== undefined) room.forbiddenKeyword = p.forbiddenKeyword;
            }
            if (p.welcomeMessage !== undefined) {
                this.roomWelcomeMessage = p.welcomeMessage;
                this.roomWelcomeLoaded = true;
            }
            if (p.forbiddenKeyword !== undefined) {
                this.roomForbiddenKeyword = p.forbiddenKeyword;
                this.roomForbiddenKeywordLoaded = true;
            }
            if (this.onRoomMetaChanged) { try { this.onRoomMetaChanged({ ...p }); } catch { /* 通知失败不影响已确认的修改 */ } }
        };
        for (let oi = 0; oi < ops.length; oi++) {
            const op = ops[oi];
            const field = op.field, value = op.value;
            // 官方限流文案："Slow down, you're posting too fast!"（HTTP 200！）→ 等待重试
            let text = '', ok = false;
            for (let attempt = 1; attempt <= 4 && !ok; attempt++) {
                let res;
                try {
                    const form = new URLSearchParams({ [field]: value });
                    res = await this._fetch(`${BASE}/room/?ajax=1&api=json`, { method: 'POST', body: form.toString(), timeoutMs: 30000 });
                } catch (e) {
                    // 网络抖动/超时：服务器可能其实已处理 → 先回读确认，未生效再等 5s 重试
                    if (await this._roomUpdateApplied(field, value) === true) {
                        this.log(`✅ 房间设置请求网络异常（${String(e.message).slice(0, 40)}），但回读确认 ${field} 已生效`);
                        ok = true;
                        text = '已回读确认生效';
                        break;
                    }
                    if (attempt < 4) {
                        this.log(`⏳ 房间设置请求网络异常（${String(e.message).slice(0, 40)}），等待 5s 重试（${attempt}/4）...`);
                        await this._sleep(5000);
                        continue;
                    }
                    throw new DrrrError(`网络异常：${String(e.message).slice(0, 60)}`, 'ROOM_UPDATE_NET');
                }
                this.jar.absorb(res);
                text = (await this._text(res)).trim();
                if (res.status === 429 || res.status === 503 || /^\s*\d+\s*$/.test(text)
                    || /slow\s*down|too\s*fast|太快|等一会/i.test(text)) {
                    if (attempt < 4) {
                        // 密集重试会刷新限速窗口，需要拉开间隔等待。
                        const waits = [10000, 20000, 35000];
                        this.log(`⏳ 房间设置被限速，等待 ${waits[attempt - 1] / 1000}s 重试（${attempt}/4）...`);
                        await this._sleep(waits[attempt - 1]);
                        continue;
                    }
                    throw new DrrrError(`被限速：${text.slice(0, 60)}`, 'RATE_LIMITED');
                }
                // Cloudflare 520 等瞬时 5xx：可能源站已处理但响应丢失 → 先回读确认，未生效再有限退避重试
                if (res.status >= 500) {
                    if (await this._roomUpdateApplied(field, value) === true) {
                        this.log(`✅ 房间设置请求返回 HTTP ${res.status}，但回读确认 ${field} 已生效`);
                        ok = true;
                        text = '已回读确认生效';
                        break;
                    }
                    if (attempt < 4) {
                        const waits = [1500, 3000, 5000];
                        const waitMs = waits[attempt - 1];
                        this.log(`⏳ 房间设置请求遇到 HTTP ${res.status}，等待 ${waitMs / 1000}s 重试（${attempt}/4）...`);
                        await this._sleep(waitMs);
                        continue;
                    }
                    throw new DrrrError(`HTTP ${res.status}: ${text.slice(0, 100)}`, 'ROOM_UPDATE_HTTP');
                }
                if (res.status >= 400) {
                    throw new DrrrError(`HTTP ${res.status}: ${text.slice(0, 100)}`, 'ROOM_UPDATE_HTTP');
                }
                // 200 但正文不是预期文案 → 可能在告知失败原因（如 Room name is too long / 非房主）
                const accepted = op.verify === 'text'
                    ? /modified|changed/i.test(text)
                    : op.verify === 'welcome'
                    ? /(?:welcome\s+message\s+is\s+(?:saved|modified|changed|not\s+modified)|欢迎语(?:已保存|已修改|已更改|未更改))/i.test(text)
                    : op.verify === 'forbidden'
                    ? /(?:forbidden\s+keyword.*(?:changed|now\s+off|not\s+modified|saved)|违禁词.*(?:修改|更改|关闭))/i.test(text)
                    : !/not\s+(the\s+)?host|only\s+host|error|fail|invalid|denied|forbidden|not\s+allowed|无权|不能|失败|错误|不是房主|仅房主/i.test(text);
                if (!accepted) {
                    throw new DrrrError(`服务器未接受（${field}）：${text.slice(0, 100)}`, 'ROOM_UPDATE_REJECTED');
                }
                ok = true;
            }
            changed.push(field);
            replies.push(text.slice(0, 120));
            if (field === 'room_name') applyPatch({ name: nameStr });
            else if (field === 'room_description') applyPatch({ description: value });
            else if (field === 'room_limit') applyPatch({ limit: Number(value) });
            else if (field === 'dj_mode') applyPatch({ djMode: value === 'true' });
            else if (field === 'knock_limit') applyPatch({ knockLimit: value === 'true' });
            else if (field === 'welcome_message') applyPatch({ welcomeMessage: value });
            else if (field === 'forbidden_keyword') applyPatch({ forbiddenKeyword: value });
            // 只在两项之间等待；最后一项成功后立即返回，避免白白多等 5 秒
            if (oi < ops.length - 1) await this._sleep(5000);   // 连改多项时留足间隔，避免 "Slow down"
        }
        return { changed, replies, patch };
    }

    /**
     * 回读房间状态，确认某项设置是否已经等于目标值（Cloudflare 520 等异常后判断请求是否其实已生效）。
     * 读不到房间状态或该操作没有可回读的字段（history_marker）时返回 false（无法确认，按未生效处理）。
     */
    async _roomUpdateApplied(field, value) {
        if (field === 'history_marker') return false;
        if (field === 'welcome_message') {
            try {
                const st = await this._roomStateRetry(true);
                return !!(st && typeof st.welcome_message === 'string' && st.welcome_message === String(value));
            } catch { return false; }
        }
        if (field === 'forbidden_keyword') {
            try {
                const st = await this._roomStateRetry(true);
                return !!(st && typeof st.forbidden_keyword === 'string' && st.forbidden_keyword === String(value));
            } catch { return false; }
        }
        let room = null;
        try {
            const st = await this._roomJSONRetry(true, { keepRoomOnHtml: true });
            room = st && st.room;
        } catch { return false; }
        if (!room) return false;
        value = String(value);
        if (field === 'room_name') return String(room.name == null ? '' : room.name) === value;
        if (field === 'room_description') return String(room.description == null ? '' : room.description) === value;
        if (field === 'room_limit') return Number(room.limit) === Number(value);
        if (field === 'dj_mode') {
            const cur = room.djMode !== undefined ? room.djMode : room.dj_mode;
            return cur !== undefined && !!cur === (value === 'true');
        }
        if (field === 'knock_limit') {
            const cur = room.knockLimited !== undefined ? room.knockLimited
                : (room.knock_limit !== undefined ? room.knock_limit : room.knockLimit);
            return cur !== undefined && !!cur === (value === 'true');
        }
        return false;
    }

    async _mod(action, nameOrId, { retries = 3 } = {}) {
        await this.ensureSession();
        let id = nameOrId;
        if (!/^[a-f0-9]{32}$/i.test(String(nameOrId))) {
            const u = await this.findUser(nameOrId, true);
            if (!u) throw new DrrrError(`找不到用户：${nameOrId}`, 'USER_NOT_FOUND');
            id = u.id;
        }
        const params = { [action]: id };
        if (action === 'unban') params.userName = nameOrId;
        return this._postRoom(params, { retries, verifyApplied: () => this._modVerifyApplied(action, id) });
    }

    /**
     * 回读房间状态判断管理动作（kick/ban/unban/new_host）是否其实已经生效。
     * 返回 true=已生效、false=确认未生效、null=无法判断（字段缺失/读取失败）；不会伪造成功。
     */
    async _modVerifyApplied(action, targetId) {
        const st = await this._roomJSONRetry(true, { keepRoomOnHtml: true });
        const room = st && st.room;
        if (!room) return null;
        const id = String(targetId || '').toLowerCase();
        if (!id) return null;
        const users = Array.isArray(room.users) ? room.users : null;
        const inRoom = !!(users && users.some(u => u && String(u.id || '').toLowerCase() === id));
        const rawBanned = room.banned !== undefined ? room.banned : room.bans;
        const hasBannedField = rawBanned !== undefined && rawBanned !== null;
        const bannedList = (() => {
            const arr = Array.isArray(rawBanned) ? rawBanned : (rawBanned && typeof rawBanned === 'object' ? Object.values(rawBanned) : []);
            return arr.map(x => typeof x === 'string' ? x : ((x && x.id) || '')).map(x => String(x).toLowerCase()).filter(Boolean);
        })();
        const hostId = String((room.host && room.host.id) || '').toLowerCase();
        const me = String((this.profile && this.profile.id) || '').toLowerCase();
        if (action === 'kick') {
            if (!users) return null;
            return !inRoom;
        }
        if (action === 'ban') {
            if (bannedList.includes(id)) return true;
            if (!users) return null;
            if (inRoom) return false;
            // 房间 JSON 带 banned 字段时必须确实在封禁列表里才算成功；旧格式没有该字段时只能按已离开判定
            return hasBannedField ? null : true;
        }
        if (action === 'new_host') {
            if (!hostId) return null;
            if (hostId === id) return true;
            if (hostId === me) return false;
            return null;
        }
        if (action === 'unban') {
            if (!hasBannedField) return null;
            return !bannedList.includes(id);
        }
        return null;
    }

    async findUser(name, flush = false) {
        if (!name) return null;
        const st = await this._roomJSONRetry(flush, { keepRoomOnHtml: true });
        const users = (st && st.room && st.room.users) || [];
        return users.find(u => u.name === name) || null;
    }

    get currentRoom() { return this.room; }
}

module.exports = { DrrrClient, DrrrError, CookieJar, BASE, DEVICE_UAS, DEVICE_LABELS, normalizeDevice, parseRetryAfterMs };
