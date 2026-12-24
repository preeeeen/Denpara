'use strict';

/**
 * Denpara 一起看视频 —— 本地面板桥接模块（零依赖、独立于账号/房间/音乐等核心逻辑）
 *
 * 只做三件事：
 * 1. 保存本地「一起看」配置（data/watch.json：同步服务地址、启用开关、访问令牌、昵称、上次房间号）。
 * 2. 把面板对 `/api/watch/*`（除本地路由外）的请求转发给独立同步服务 src/watch-sync-server.js，
 *    面板只访问同源地址，不直接跨域请求同步服务。
 * 3. 本机媒体代理 `/api/watch/proxy`（带 Referer/UA 拉 B 站/直链流，防 SSRF）与
 *    B 站解析 `/api/watch/resolve`（只返回流地址给本机 <video>，不中转、不上传 Cookie）。
 *
 * 本地保留路由（不会转发给同步服务）：
 *   GET  /api/watch/state | /api/watch/config
 *   POST /api/watch/connect | /api/watch/config
 *   GET  /api/watch/proxy?url=...&referer=...
 *   POST /api/watch/resolve { url | bvid, cid? }
 * 其余 `/api/watch/*`（rooms / stream / time / health ...）原样转发到同步服务。
 *
 * 集成方式（server.js）：
 *   const { WatchBridge } = require('./watch');
 *   this.watch = new WatchBridge({ dataDir: this.manager.dataDir });
 *   // _route 内：if (p.startsWith('/api/watch') && await this.watch.handle(req, res, url)) return;
 */

const http = require('node:http');
const https = require('node:https');
const dns = require('node:dns');
const fs = require('node:fs');
const path = require('node:path');
const { loadJSONFile, saveJSONFile } = require('./store');

const DEFAULT_SYNC_URL = 'http://127.0.0.1:8790';

// ======================================================
// 一起看同步服务锁定配置（固定值直接填在这两个常量里）
// - 填写 LOCKED_WATCH_SYNC_URL 后进入锁定模式：面板/API 不显示也不能修改地址与令牌，
//   地址与令牌只由本地面板进程转发时使用，不写入 data/watch.json。
// - 留空则不在代码层锁定，沿用 data/watch.json 且可在面板配置。
// - 例：LOCKED_WATCH_SYNC_URL = 'https://watch.example.com/rnd-xxxx';
//       LOCKED_WATCH_ACCESS_TOKEN = '服务端 --token 设置的令牌';
// ======================================================
const LOCKED_WATCH_SYNC_URL = 'https://watch.2o7.space/338ef2f55bcfb74f509f75e292e645ec';
const LOCKED_WATCH_ACCESS_TOKEN = '02d9809174d1db51ac834c62b54e42ecb77a5b5c60c7475cd20e30c265af1167';

const MAX_LOCAL_BODY = 64 * 1024;
const MAX_SYNC_BODY = 32 * 1024;
const MAX_URL_LENGTH = 2048;
const BVID_RE = /BV[0-9A-Za-z]{10}/;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const BILI_REFERER = 'https://www.bilibili.com/';
const QUALITY_LABELS = {
    16: '360P', 32: '480P', 64: '720P', 80: '1080P', 112: '1080P+', 116: '1080P60', 120: '4K', 125: 'HDR', 126: 'Dolby'
};

function safeJson(res, code, obj) {
    let body;
    try { body = JSON.stringify(obj); } catch { body = '{"ok":false,"error":"响应序列化失败"}'; }
    res.writeHead(code, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
    });
    res.end(body);
}

function cleanToken(value) {
    return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 256);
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
            if (size > limit) { fail(413, '请求体过大'); try { req.destroy(); } catch { } return; }
            chunks.push(c);
        });
        req.on('end', () => { if (!done) { done = true; resolve(Buffer.concat(chunks)); } });
        req.on('error', (e) => fail(400, e.message || '读取请求失败'));
    });
}

async function readJson(req, limit = MAX_LOCAL_BODY) {
    const buf = await readBody(req, limit);
    const text = buf.toString('utf8').trim();
    if (!text) return {};
    let obj;
    try { obj = JSON.parse(text); } catch { const e = new Error('JSON 格式错误'); e.statusCode = 400; throw e; }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        const e = new Error('请求体必须是 JSON 对象'); e.statusCode = 400; throw e;
    }
    return obj;
}

function parseHttpUrl(raw, maxLen = MAX_URL_LENGTH) {
    if (typeof raw !== 'string' || !raw.trim()) throw new Error('缺少链接');
    if (raw.length > maxLen) throw new Error('链接过长');
    let u;
    try { u = new URL(raw.trim()); } catch { throw new Error('链接格式无效'); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('仅支持 http / https 链接');
    if (u.username || u.password) throw new Error('链接不能包含账号密码');
    return u;
}

// ---------- SSRF 防护 ----------

function ipv4Parts(ip) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip || ''));
    if (!m) return null;
    const p = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
    if (p.some((n) => n > 255)) return null;
    return p;
}

function isPrivateIPv4(ip) {
    const p = ipv4Parts(ip);
    if (!p) return false;
    const [a, b, c] = p;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;        // CGNAT
    if (a === 169 && b === 254) return true;                   // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && c === 100) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a >= 224) return true;                                 // multicast / reserved / broadcast
    return false;
}

function normalizeIpString(ip) {
    let s = String(ip || '').trim().toLowerCase();
    if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1);
    // IPv4-mapped IPv6，例如 ::ffff:127.0.0.1
    const mapped = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(s);
    if (mapped) s = mapped[1];
    return s;
}

function isPrivateIp(ip) {
    const s = normalizeIpString(ip);
    if (!s) return true;
    if (ipv4Parts(s)) return isPrivateIPv4(s);
    if (!s.includes(':')) return true;
    if (s === '::' || s === '::1' || s === '0:0:0:0:0:0:0:1' || s === '0:0:0:0:0:0:0:0') return true;
    if (/^f[cd][0-9a-f]{2}:/.test(s)) return true;             // fc00::/7
    if (/^fe[89ab][0-9a-f]:/.test(s)) return true;             // fe80::/10
    if (/^ff[0-9a-f]{2}:/.test(s)) return true;                // multicast
    if (/^2001:db8:/.test(s)) return true;                     // documentation
    return false;
}

/** 校验目标 URL 只指向公网 http/https（可测试地允许回环） */
async function assertPublicUrl(raw, opts = {}) {
    const u = parseHttpUrl(raw);
    const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const allowLoopback = opts.allowLoopback === true;
    const isLocalName = host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local');
    if (isLocalName && !allowLoopback) throw new Error('不允许访问本机或内网地址');
    const literalIsIp = !!ipv4Parts(host) || host.includes(':');
    if (literalIsIp) {
        if (!allowLoopback && isPrivateIp(host)) throw new Error('不允许访问内网或保留地址');
        return u;
    }
    // DNS 解析后逐个校验，防止域名指向内网（含 DNS rebinding 的基本防护）
    let list;
    try {
        list = await dns.promises.lookup(host, { all: true, verbatim: true });
    } catch {
        const e = new Error('域名解析失败');
        e.statusCode = 502;
        throw e;
    }
    if (!Array.isArray(list) || !list.length) {
        const e = new Error('域名解析失败');
        e.statusCode = 502;
        throw e;
    }
    for (const rec of list) {
        if (!allowLoopback && isPrivateIp(rec.address)) throw new Error('不允许访问内网或保留地址');
    }
    return u;
}

// ---------- B 站解析（纯函数，便于测试） ----------

/** 从输入文本/链接里提取 BV 号（b23.tv 短链由调用方异步展开） */
function extractBvidFromText(text) {
    const s = String(text || '');
    const m = BVID_RE.exec(s);
    return m ? m[0] : '';
}

function normMediaUrl(u) {
    const s = String(u || '').trim();
    if (!s) return '';
    if (s.startsWith('//')) return 'https:' + s;
    return s;
}

function qualityLabel(id) {
    const n = Number(id) || 0;
    return QUALITY_LABELS[n] || (n ? `${n}P` : '默认');
}

function parseBilibiliView(json) {
    if (!json || json.code !== 0 || !json.data || typeof json.data !== 'object') {
        const msg = (json && json.message) || '视频不存在或接口返回异常';
        throw new Error(msg);
    }
    const d = json.data;
    const bvid = String(d.bvid || '');
    if (!BVID_RE.test(bvid)) throw new Error('视频 BV 号无效');
    const pages = Array.isArray(d.pages) ? d.pages.map((p) => ({
        cid: Math.max(0, Math.floor(Number(p.cid) || 0)),
        page: Math.floor(Number(p.page) || 0),
        part: String(p.part || '')
    })).filter((p) => p.cid > 0) : [];
    return {
        bvid,
        cid: Math.max(0, Math.floor(Number(d.cid) || 0)),
        title: String(d.title || bvid).slice(0, 120),
        duration: Math.max(0, Number(d.duration) || 0),
        pages
    };
}

function pickDashAudio(dash) {
    const audios = Array.isArray(dash && dash.audio) ? dash.audio : [];
    let best = null;
    for (const a of audios) {
        if (!a) continue;
        if (!best || (Number(a.bandwidth) || 0) > (Number(best.bandwidth) || 0)) best = a;
    }
    return best;
}

function parseBilibiliPlayUrl(json, view) {
    if (!json || json.code !== 0 || !json.data || typeof json.data !== 'object') {
        const msg = (json && json.message) || '播放地址解析失败';
        const e = new Error(msg);
        e.statusCode = 502;
        throw e;
    }
    const data = json.data;
    const dash = data.dash;
    const out = [];
    if (dash && Array.isArray(dash.video) && dash.video.length) {
        const audio = pickDashAudio(dash);
        const audioUrl = audio ? normMediaUrl(audio.baseUrl || audio.base_url || (audio.backupUrl && audio.backupUrl[0]) || (audio.backup_url && audio.backup_url[0])) : '';
        const audioBackupUrls = audio && Array.isArray(audio.backupUrl || audio.backup_url)
            ? (audio.backupUrl || audio.backup_url).map(normMediaUrl).filter(Boolean)
            : [];
        const bestById = new Map();
        for (const v of dash.video) {
            if (!v) continue;
            const id = Math.floor(Number(v.id) || 0);
            const url = normMediaUrl(v.baseUrl || v.base_url || (v.backupUrl && v.backupUrl[0]) || (v.backup_url && v.backup_url[0]));
            if (!id || !url) continue;
            const bw = Number(v.bandwidth) || 0;
            const prev = bestById.get(id);
            if (!prev || bw > prev.bandwidth) {
                bestById.set(id, {
                    id,
                    label: qualityLabel(id),
                    url,
                    backupUrls: Array.isArray(v.backupUrl || v.backup_url)
                        ? (v.backupUrl || v.backup_url).map(normMediaUrl).filter(Boolean)
                        : [],
                    bandwidth: bw,
                    audioUrl,
                    audioBackupUrls
                });
            }
        }
        for (const q of Array.from(bestById.values()).sort((a, b) => a.id - b.id)) out.push(q);
    }
    if (!out.length && Array.isArray(data.durl) && data.durl.length) {
        // 旧版推进式（单文件 mp4/flv）兜底：没有独立音轨
        const durl = data.durl[0];
        const url = normMediaUrl(durl && (durl.url || (durl.backup_url && durl.backup_url[0])));
        if (url) {
            out.push({
                id: Math.floor(Number(data.quality) || 0),
                label: qualityLabel(data.quality),
                url,
                backupUrls: Array.isArray(durl.backup_url) ? durl.backup_url.map(normMediaUrl).filter(Boolean) : [],
                bandwidth: 0,
                audioUrl: '',
                audioBackupUrls: []
            });
        }
    }
    if (!out.length) {
        const e = new Error('没有可用的视频流地址（可能需要登录或稍后再试）');
        e.statusCode = 502;
        throw e;
    }
    return {
        kind: 'bilibili',
        bvid: view.bvid,
        cid: view.cid,
        title: view.title,
        duration: view.duration || Math.max(0, Number(data.timelength) / 1000 || 0),
        qualities: out
    };
}

class WatchBridge {
    /**
     * @param {object} [opts]
     * @param {string} [opts.dataDir] 数据目录（保存 watch.json）
     * @param {Function} [opts.fetchImpl] 测试可注入 fetch
     * @param {object} [opts.logger] 默认 console
     * @param {boolean} [opts.allowLoopbackProxy] 仅测试用：允许代理请求回环/内网地址
     * @param {object} [opts.lockedSync] 仅测试用：覆盖本文件顶部的锁定同步服务配置 `{url, token}`
     */
    constructor(opts = {}) {
        this.dataDir = opts.dataDir || path.join(__dirname, '..', 'data');
        this.configFile = path.join(this.dataDir, 'watch.json');
        this.fetchImpl = opts.fetchImpl || ((...args) => fetch(...args));
        this.logger = opts.logger === undefined ? console : opts.logger;
        this.allowLoopbackProxy = opts.allowLoopbackProxy === true;
        this._configCache = null;
        this._initLockedConfig(opts.lockedSync);
    }

    /**
     * 代码层锁定同步服务：填本文件顶部 LOCKED_WATCH_SYNC_URL 后进入锁定模式，
     * 地址与访问令牌只由本地面板进程持有并转发，不写入 data/watch.json，也不经面板/API 回显或修改。
     */
    _initLockedConfig(override) {
        this.locked = false;
        this._lockedSyncUrl = '';
        this._lockedAccessToken = '';
        const src = (override && typeof override === 'object') ? override : null;
        const rawUrl = src
            ? (typeof src.url === 'string' ? src.url.trim() : '')
            : String(LOCKED_WATCH_SYNC_URL || '').trim();
        if (!rawUrl) return;
        this.locked = true;
        try {
            const u = parseHttpUrl(rawUrl, 400);
            this._lockedSyncUrl = (u.origin + u.pathname).replace(/\/+$/, '') || u.origin;
        } catch (e) {
            this._lockedSyncUrl = DEFAULT_SYNC_URL;
            this._log('watch.js 的 LOCKED_WATCH_SYNC_URL 无效，已回退默认地址');
        }
        this._lockedAccessToken = cleanToken(src ? src.token : LOCKED_WATCH_ACCESS_TOKEN);
    }

    _log(msg) {
        if (this.logger && typeof this.logger.log === 'function') this.logger.log(`[Watch] ${msg}`);
    }

    _loadConfig() {
        if (this._configCache) return this._configCache;
        const raw = loadJSONFile(this.configFile, {});
        const cfg = {
            syncUrl: DEFAULT_SYNC_URL,
            nickname: '',
            lastRoomId: '',
            enabled: true,
            accessToken: '',
            locked: this.locked === true
        };
        if (raw && typeof raw === 'object') {
            if (typeof raw.syncUrl === 'string' && raw.syncUrl.trim()) {
                try {
                    const u = parseHttpUrl(raw.syncUrl, 400);
                    cfg.syncUrl = (u.origin + u.pathname).replace(/\/+$/, '') || u.origin;
                } catch { /* 旧/坏配置回退默认值 */ }
            }
            if (typeof raw.nickname === 'string') cfg.nickname = raw.nickname.trim().slice(0, 24);
            if (typeof raw.lastRoomId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(raw.lastRoomId.trim())) cfg.lastRoomId = raw.lastRoomId.trim();
            if (typeof raw.enabled === 'boolean') cfg.enabled = raw.enabled;
            if (typeof raw.accessToken === 'string') cfg.accessToken = cleanToken(raw.accessToken);
        }
        if (this.locked) {
            cfg.syncUrl = this._lockedSyncUrl;
            cfg.accessToken = this._lockedAccessToken;
        }
        this._configCache = cfg;
        return cfg;
    }

    _saveConfig() {
        const cfg = this._loadConfig();
        const locked = cfg.locked === true;
        const ok = saveJSONFile(this.configFile, {
            syncUrl: locked ? '' : cfg.syncUrl,
            nickname: cfg.nickname,
            lastRoomId: cfg.lastRoomId,
            enabled: cfg.enabled !== false,
            accessToken: locked ? '' : (cfg.accessToken || ''),
            updatedAt: Date.now()
        });
        if (!ok) this._log('保存 data/watch.json 失败');
    }

    _statePayload() {
        const cfg = this._loadConfig();
        return {
            ok: true,
            config: {
                syncUrl: cfg.locked ? '' : cfg.syncUrl,
                nickname: cfg.nickname,
                lastRoomId: cfg.lastRoomId,
                enabled: cfg.enabled !== false,
                hasAccessToken: !!cfg.accessToken,
                locked: cfg.locked === true
            },
            features: { proxy: true, resolve: true },
            time: Date.now()
        };
    }

    async handle(req, res, url) {
        const p = url.pathname;
        if (!p.startsWith('/api/watch')) return false;
        try {
            if (p === '/api/watch/config' || p === '/api/watch/state') {
                if (req.method === 'GET') { safeJson(res, 200, this._statePayload()); return true; }
                if (req.method === 'POST' && p === '/api/watch/config') {
                    await this._handleConnect(req, res);
                    return true;
                }
                safeJson(res, 405, { ok: false, error: 'method not allowed' });
                return true;
            }
            if (p === '/api/watch/connect') {
                if (req.method !== 'POST') { safeJson(res, 405, { ok: false, error: 'method not allowed' }); return true; }
                await this._handleConnect(req, res);
                return true;
            }
            if (p === '/api/watch/proxy') {
                if (req.method !== 'GET' && req.method !== 'HEAD') { safeJson(res, 405, { ok: false, error: 'method not allowed' }); return true; }
                await this._handleProxy(req, res, url);
                return true;
            }
            if (p === '/api/watch/resolve') {
                if (req.method !== 'POST') { safeJson(res, 405, { ok: false, error: 'method not allowed' }); return true; }
                await this._handleResolve(req, res);
                return true;
            }
            // 其余 /api/watch/* 转发给独立同步服务
            await this._proxySync(req, res, url);
            return true;
        } catch (e) {
            if (!res.headersSent) {
                safeJson(res, (e && e.statusCode) || 500, { ok: false, error: (e && e.message) || '内部错误' });
            } else {
                try { res.end(); } catch { }
            }
            return true;
        }
    }

    async _handleConnect(req, res) {
        const body = await readJson(req, MAX_LOCAL_BODY);
        const cfg = this._loadConfig();
        if (cfg.locked && (body.syncUrl !== undefined || body.accessToken !== undefined || body.clearAccessToken === true)) {
            return safeJson(res, 403, { ok: false, error: '同步服务地址与访问令牌已在代码层锁定，不可在面板修改' });
        }
        if (body.syncUrl !== undefined) {
            let u;
            try { u = parseHttpUrl(body.syncUrl, 400); } catch (e) {
                return safeJson(res, 400, { ok: false, error: '同步服务地址无效：' + (e.message || e) });
            }
            cfg.syncUrl = (u.origin + u.pathname).replace(/\/+$/, '') || u.origin;
        }
        if (body.nickname !== undefined) cfg.nickname = String(body.nickname || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 24);
        if (body.enabled !== undefined) cfg.enabled = body.enabled !== false;
        if (body.clearAccessToken === true) cfg.accessToken = '';
        if (body.accessToken !== undefined) {
            const token = String(body.accessToken == null ? '' : body.accessToken).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 256);
            if (token) cfg.accessToken = token;
        }
        if (body.lastRoomId !== undefined) {
            const id = String(body.lastRoomId || '').trim();
            cfg.lastRoomId = /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : '';
        }
        this._saveConfig();
        return safeJson(res, 200, this._statePayload());
    }

    // ---------- 同步服务反向转发 ----------

    async _proxySync(req, res, url) {
        const cfg = this._loadConfig();
        let base;
        try { base = parseHttpUrl(cfg.syncUrl, 400); } catch { return safeJson(res, 400, { ok: false, error: '同步服务地址无效' }); }
        const isStream = /^\/api\/watch\/rooms\/[^/]+\/stream$/.test(url.pathname);
        const method = req.method === 'HEAD' ? 'HEAD' : (req.method === 'POST' ? 'POST' : 'GET');
        let bodyBuf = null;
        if (method === 'POST') {
            bodyBuf = await readBody(req, MAX_SYNC_BODY);
        }
        const headers = {};
        if (req.headers['content-type']) headers['content-type'] = String(req.headers['content-type']);
        if (req.headers['x-watch-token']) headers['x-watch-token'] = String(req.headers['x-watch-token']);
        if (cfg.accessToken) headers['x-watch-access'] = cfg.accessToken;
        headers.accept = isStream ? 'text/event-stream' : 'application/json';
        headers['accept-encoding'] = 'identity';
        headers.host = base.host;
        if (bodyBuf) headers['content-length'] = bodyBuf.length;

        const mod = base.protocol === 'https:' ? https : http;
        const upstreamPath = (base.pathname.replace(/\/+$/, '') || '') + url.pathname + url.search;
        const upReq = mod.request({
            hostname: base.hostname,
            port: base.port || (base.protocol === 'https:' ? 443 : 80),
            method,
            path: upstreamPath,
            headers
        }, (upRes) => {
            const status = upRes.statusCode || 502;
            const ctype = String(upRes.headers['content-type'] || '');
            if (ctype.includes('text/event-stream')) {
                if (!res.headersSent) {
                    res.writeHead(status, {
                        'Content-Type': ctype || 'text/event-stream; charset=utf-8',
                        'Cache-Control': 'no-store',
                        'Connection': 'keep-alive',
                        'X-Accel-Buffering': 'no'
                    });
                    if (typeof res.flushHeaders === 'function') res.flushHeaders();
                }
                upRes.on('data', (chunk) => {
                    if (!res.writableEnded) { try { res.write(chunk); } catch { } }
                });
                upRes.on('end', () => { try { res.end(); } catch { } });
                upRes.on('error', () => { try { res.end(); } catch { } });
                return;
            }
            const outHeaders = {
                'Content-Type': ctype || 'application/json; charset=utf-8',
                'Cache-Control': 'no-store',
                'X-Content-Type-Options': 'nosniff'
            };
            if (upRes.headers['content-length'] !== undefined) outHeaders['Content-Length'] = upRes.headers['content-length'];
            if (!res.headersSent) res.writeHead(status, outHeaders);
            upRes.pipe(res);
            upRes.on('error', () => { try { res.end(); } catch { } });
        });

        if (!isStream) {
            upReq.setTimeout(20000, () => {
                try { upReq.destroy(new Error('同步服务响应超时')); } catch { }
            });
        }
        upReq.on('error', (e) => {
            if (!res.headersSent) {
                safeJson(res, 502, {
                    ok: false,
                    error: '无法连接一起看同步服务：' + ((e && e.message) || '连接失败') + '（请检查网络是否可用，或稍后重试）'
                });
            } else {
                try { res.end(); } catch { }
            }
        });
        res.on('close', () => { try { upReq.destroy(); } catch { } });
        if (bodyBuf) upReq.end(bodyBuf); else upReq.end();
    }

    // ---------- 本机媒体代理（带 Referer / Range / 防 SSRF） ----------

    _refererFor(target) {
        const host = target.hostname.toLowerCase();
        if (/(^|\.)bilivideo\.(com|cn)$/.test(host) || /(^|\.)akamaized\.net$/.test(host) || /(^|\.)hdslb\.com$/.test(host)) {
            return BILI_REFERER;
        }
        return '';
    }

    async _handleProxy(req, res, url) {
        const raw = url.searchParams.get('url') || '';
        const refererRaw = url.searchParams.get('referer') || '';
        let target;
        try {
            target = await assertPublicUrl(raw, { allowLoopback: this.allowLoopbackProxy });
        } catch (e) {
            return safeJson(res, (e && e.statusCode) || 400, { ok: false, error: (e && e.message) || '链接无效' });
        }
        let referer = this._refererFor(target);
        if (refererRaw) {
            try {
                const r = parseHttpUrl(refererRaw, 400);
                referer = r.href;
            } catch { /* 忽略无效 Referer，用默认值 */ }
        }
        this._pipeMedia(req, res, target, referer, 0);
    }

    _pipeMedia(req, res, target, referer, redirects) {
        const mod = target.protocol === 'https:' ? https : http;
        const headers = {
            'User-Agent': UA,
            'Accept': '*/*',
            'Accept-Language': 'zh-CN,zh;q=0.9',
            'Accept-Encoding': 'identity'
        };
        if (referer) headers.Referer = referer;
        if (req.headers.range) headers.Range = String(req.headers.range);
        const method = req.method === 'HEAD' ? 'HEAD' : 'GET';
        const upReq = mod.request({
            hostname: target.hostname,
            port: target.port || (target.protocol === 'https:' ? 443 : 80),
            method,
            path: target.pathname + target.search,
            headers
        }, (upRes) => {
            const status = upRes.statusCode || 502;
            if ([301, 302, 303, 307, 308].includes(status) && upRes.headers.location && redirects < 4) {
                let nextUrl;
                try { nextUrl = new URL(upRes.headers.location, target); } catch { nextUrl = null; }
                upRes.resume();
                if (!nextUrl) return safeJson(res, 502, { ok: false, error: '重定向地址无效' });
                assertPublicUrl(nextUrl.href, { allowLoopback: this.allowLoopbackProxy }).then((validated) => {
                    this._pipeMedia(req, res, validated, referer, redirects + 1);
                }).catch((e) => {
                    if (!res.headersSent) safeJson(res, 403, { ok: false, error: (e && e.message) || '重定向目标不允许访问' });
                });
                return;
            }
            const outHeaders = {
                'Cache-Control': 'no-store',
                'X-Content-Type-Options': 'nosniff'
            };
            for (const key of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']) {
                if (upRes.headers[key] !== undefined) outHeaders[key] = upRes.headers[key];
            }
            if (!res.headersSent) res.writeHead(status, outHeaders);
            if (method === 'HEAD') { upRes.resume(); return res.end(); }
            upRes.pipe(res);
            upRes.on('error', () => { try { res.end(); } catch { } });
        });
        upReq.setTimeout(30000, () => { try { upReq.destroy(new Error('上游响应超时')); } catch { } });
        upReq.on('error', (e) => {
            if (!res.headersSent) safeJson(res, 502, { ok: false, error: '视频源请求失败：' + ((e && e.message) || '连接失败') });
            else { try { res.end(); } catch { } }
        });
        res.on('close', () => { try { upReq.destroy(); } catch { } });
        upReq.end();
    }

    // ---------- B 站解析（只返回本机可代理的流地址；不携带/上传 Cookie） ----------

    async _fetchJson(url, timeoutMs = 12000) {
        const headers = {
            'User-Agent': UA,
            'Referer': BILI_REFERER,
            'Origin': 'https://www.bilibili.com',
            'Accept': 'application/json, text/plain, */*',
            'Accept-Language': 'zh-CN,zh;q=0.9'
        };
        const opts = { headers };
        if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') opts.signal = AbortSignal.timeout(timeoutMs);
        const resp = await this.fetchImpl(url, opts);
        if (!resp || !resp.ok) {
            const e = new Error('B 站接口请求失败（HTTP ' + (resp && resp.status) + '）');
            e.statusCode = 502;
            throw e;
        }
        return resp.json();
    }

    async _expandB23(input) {
        let u;
        try { u = new URL(input); } catch { return ''; }
        if (!/(^|\.)b23\.tv$/.test(u.hostname) && !/(^|\.)bili2233\.cn$/.test(u.hostname)) return '';
        try {
            const resp = await this.fetchImpl(u.href, {
                method: 'GET',
                redirect: 'follow',
                headers: { 'User-Agent': UA, 'Referer': BILI_REFERER }
            });
            const finalUrl = resp && resp.url ? String(resp.url) : '';
            try { if (resp && resp.body && typeof resp.body.cancel === 'function') await resp.body.cancel(); } catch { }
            return extractBvidFromText(finalUrl);
        } catch { return ''; }
    }

    async _handleResolve(req, res) {
        const body = await readJson(req, MAX_LOCAL_BODY);
        const input = String(body.url || body.bvid || '').trim();
        if (!input) return safeJson(res, 400, { ok: false, error: '缺少视频链接或 BV 号' });
        if (input.length > 500) return safeJson(res, 400, { ok: false, error: '输入过长' });

        // 直链（非 B 站）直接回显，方便前端统一调用
        if (/^https?:\/\//i.test(input)) {
            let parsed;
            try { parsed = parseHttpUrl(input, MAX_URL_LENGTH); } catch (e) {
                return safeJson(res, 400, { ok: false, error: e.message || '链接无效' });
            }
            const host = parsed.hostname.toLowerCase();
            const isBili = /(^|\.)bilibili\.com$/.test(host) || /(^|\.)b23\.tv$/.test(host) || /(^|\.)bili2233\.cn$/.test(host);
            if (!isBili && !extractBvidFromText(input)) {
                const name = (() => { try { return decodeURIComponent(parsed.pathname.split('/').pop() || ''); } catch { return ''; } })();
                return safeJson(res, 200, { ok: true, kind: 'url', url: parsed.href, title: name.slice(0, 120) || '直链视频' });
            }
        }

        let bvid = extractBvidFromText(input);
        if (!bvid && /^https?:\/\//i.test(input)) bvid = await this._expandB23(input);
        if (!bvid || !/^BV[0-9A-Za-z]{10}$/.test(bvid)) {
            return safeJson(res, 400, { ok: false, error: '未识别到 BV 号，请粘贴 B 站视频链接或 BV 号' });
        }

        let viewJson;
        try {
            viewJson = await this._fetchJson('https://api.bilibili.com/x/web-interface/view?bvid=' + encodeURIComponent(bvid));
        } catch (e) {
            return safeJson(res, (e && e.statusCode) || 502, { ok: false, error: 'B 站视频信息获取失败：' + ((e && e.message) || e) });
        }
        let view;
        try {
            view = parseBilibiliView(viewJson);
        } catch (e) {
            return safeJson(res, 502, { ok: false, error: 'B 站解析失败：' + (e.message || e) });
        }
        const wantedCid = Math.floor(Number(body.cid) || 0);
        if (wantedCid > 0 && view.cid !== wantedCid) {
            const page = view.pages.find((p) => p.cid === wantedCid);
            if (page) {
                // 保留 view 的标题/时长，分 P 用指定 cid
                view.cid = page.cid;
            }
        }
        if (!view.cid) return safeJson(res, 502, { ok: false, error: 'B 站解析失败：缺少 cid' });

        let playJson;
        try {
            const playUrl = 'https://api.bilibili.com/x/player/playurl?bvid=' + encodeURIComponent(view.bvid)
                + '&cid=' + encodeURIComponent(String(view.cid))
                + '&qn=64&fnval=16&fourk=1';
            playJson = await this._fetchJson(playUrl);
        } catch (e) {
            return safeJson(res, (e && e.statusCode) || 502, { ok: false, error: 'B 站播放地址获取失败：' + ((e && e.message) || e) });
        }
        let result;
        try {
            result = parseBilibiliPlayUrl(playJson, view);
        } catch (e) {
            return safeJson(res, (e && e.statusCode) || 502, { ok: false, error: 'B 站解析失败：' + (e.message || e) });
        }
        return safeJson(res, 200, { ok: true, ...result, pages: view.pages });
    }
}

module.exports = {
    WatchBridge,
    DEFAULT_SYNC_URL,
    parseHttpUrl,
    extractBvidFromText,
    parseBilibiliView,
    parseBilibiliPlayUrl,
    cleanToken,
    assertPublicUrl,
    isPrivateIp,
    isPrivateIPv4,
    qualityLabel,
    UA,
    BILI_REFERER
};
