'use strict';

/**
 * Denpara 一起看视频 —— 独立同步服务（零依赖、可单独运行）
 *
 * 设计目标（见 docs/dev/features/watch-together.md）：
 * - 只保存/转发房间元数据（video/paused/position/serverTime/rate/host/members），不中转任何视频字节。
 * - 视频流由每个观众的 Denpara 本地服务（src/watch.js）带 Referer 代理后喂给本机 <video>。
 * - 内存房间表 + SSE 下行 + HTTP POST 上行；可选定时快照落盘；房主掉线超时自动转让；空房间回收。
 * - 可由 Denpara 本地面板通过 HTTP 访问，也可独立部署到小机器（`node src/watch-sync-server.js --port 8790`）。
 *
 * 单独运行：
 *   node src/watch-sync-server.js --port 8790
 *   node src/watch-sync-server.js --bind 0.0.0.0 --port 8790 --persist data/watch-rooms.json
 *
 * 作为模块使用：
 *   const { WatchSyncServer } = require('./src/watch-sync-server');
 *   const sync = new WatchSyncServer({ port: 8790 });
 *   await sync.start();   // { host, port, url }
 *   await sync.stop();
 */

const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_PORT = 8790;
const MAX_JSON_BYTES = 16 * 1024;
const MAX_CHAT_BYTES = 4 * 1024;
const MAX_CHAT_TEXT = 300;
const MAX_CHAT_LOG = 60;
const MAX_PLAYLIST = 100;
const MAX_TITLE = 120;
const MAX_NAME = 24;
const MAX_URL = 2048;
const MAX_MEMBERS = 50;

const DEFAULTS = {
    host: '127.0.0.1',
    port: DEFAULT_PORT,
    persistFile: '',
    persistIntervalMs: 30 * 1000,
    waitReadyTimeoutMs: 8000,
    startLeadMs: 2000,
    forceStartLeadMs: 800,
    offlineTimeoutMs: 30 * 1000,
    emptyRoomTtlMs: 10 * 60 * 1000,
    sweepIntervalMs: 3000,
    maxRooms: 500,
    maxNewRoomsPerWindow: 60,
    maxMembersPerRoom: MAX_MEMBERS,
    maxTotalMembers: 5000,
    maxStreams: 1000,
    maxStreamsPerRoom: 120,
    maxStreamsPerMember: 3,
    maxStreamsPerIp: 32,
    maxConnections: 2000,
    rateLimitWindowMs: 60 * 1000,
    rateLimitMaxRequests: 600,
    rateLimitMaxWrites: 120,
    rateLimitMaxEnter: 60,
    chatMinIntervalMs: 250,
    trustProxy: false,
    disableManualRooms: false,
    log: true
};

const BVID_RE = /^BV[0-9A-Za-z]{10}$/;

function safeJsonStringify(value) {
    try { return JSON.stringify(value); } catch { return 'null'; }
}

function makeRoomId() {
    return 'w_' + crypto.randomBytes(4).toString('hex');
}

function makeMemberId() {
    return 'm_' + crypto.randomBytes(4).toString('hex');
}

function makeSecret() {
    return crypto.randomBytes(24).toString('hex');
}

/** 由 DRRR 房间标识推导稳定的一起看房间 ID（同一 DRRR 房间内所有人得到同一个房间，无需手动建房） */
function deriveDrrrRoomId(drrrRoomId) {
    const key = String(drrrRoomId == null ? '' : drrrRoomId).trim();
    if (!key) return '';
    return 'dr_' + crypto.createHash('sha256').update('denpara-watch:drrr-room:v1:' + key).digest('hex').slice(0, 24);
}

function normalizeBasePath(raw) {
    let s = String(raw == null ? '' : raw).trim();
    if (!s || s === '/') return '';
    if (!s.startsWith('/')) s = '/' + s;
    s = s.replace(/\/+$/, '');
    if (s.length < 2 || s.length > 128) throw new Error('base-path 长度需为 2~128 个字符');
    if (!/^\/[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*$/.test(s) || s.includes('..')) {
        throw new Error('base-path 只能由字母数字和 . _ ~ - 组成的路径段构成');
    }
    return s;
}

function tokenMatches(expected, actual) {
    const a = String(expected || '');
    const b = String(actual || '');
    if (!a || !b) return false;
    const ha = crypto.createHash('sha256').update(a).digest();
    const hb = crypto.createHash('sha256').update(b).digest();
    return crypto.timingSafeEqual(ha, hb);
}

function cleanText(value, maxLen) {
    return String(value == null ? '' : value)
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, maxLen);
}

function cleanName(value, fallback) {
    return cleanText(value, MAX_NAME) || fallback || '观众';
}

function cleanTitle(value) {
    return cleanText(value, MAX_TITLE) || '一起看';
}

function clampPosition(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(n, 24 * 60 * 60);
}

function clampRate(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 1;
    return Math.min(2, Math.max(0.25, n));
}

/** 校验并规范化房间里的视频元数据（不保存 B 站具体流地址） */
function sanitizeVideo(v) {
    if (v == null) return null;
    if (typeof v !== 'object') return null;
    const kind = v.kind === 'bilibili' ? 'bilibili' : (v.kind === 'url' ? 'url' : '');
    if (!kind) return null;
    if (kind === 'url') {
        let u;
        try { u = new URL(String(v.url || '').trim()); } catch { return null; }
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
        if (u.username || u.password) return null;
        const url = u.href.slice(0, MAX_URL);
        const title = cleanText(v.title, MAX_TITLE) || decodeURIComponentSafe(u.pathname.split('/').pop() || '') || '直链视频';
        return { kind: 'url', url, title, duration: clampPosition(v.duration) };
    }
    const bvid = String(v.bvid || '').trim();
    if (!BVID_RE.test(bvid)) return null;
    const cid = Math.max(0, Math.floor(Number(v.cid) || 0));
    const pageNum = Number(v.page);
    const page = Number.isSafeInteger(pageNum) && pageNum > 0 ? pageNum : 1;
    const url = `https://www.bilibili.com/video/${bvid}${page > 1 ? `?p=${page}` : ''}`;
    return {
        kind: 'bilibili',
        bvid,
        cid,
        title: cleanText(v.title, MAX_TITLE) || bvid,
        duration: clampPosition(v.duration),
        page,
        url
    };
}

function decodeURIComponentSafe(s) {
    try { return decodeURIComponent(s); } catch { return s; }
}

function sanitizePlaylist(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const item of list.slice(0, MAX_PLAYLIST)) {
        const video = sanitizeVideo(item);
        if (video) out.push(video);
    }
    return out;
}

/** 判断两个已规范化视频是否指向同一项（B 站同 BV、同分P且 cid 不冲突；直链同规范化 URL）。 */
function samePlaylistVideo(a, b) {
    if (!a || !b || a.kind !== b.kind) return false;
    if (a.kind === 'url') return a.url === b.url;
    if (a.bvid !== b.bvid) return false;
    if (a.page !== b.page) return false;
    return !a.cid || !b.cid || Number(a.cid) === Number(b.cid);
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

async function readJsonBody(req, limit = MAX_JSON_BYTES) {
    const buf = await readBody(req, limit);
    const text = buf.toString('utf8').trim();
    if (!text) return {};
    let obj;
    try { obj = JSON.parse(text); } catch { const e = new Error('JSON 格式错误'); e.statusCode = 400; throw e; }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        const e = new Error('请求体必须是 JSON 对象');
        e.statusCode = 400;
        throw e;
    }
    return obj;
}

const CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Watch-Token',
    'Access-Control-Max-Age': '600'
};

function sendJson(res, code, obj) {
    const body = safeJsonStringify(obj);
    res.writeHead(code, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        ...CORS_HEADERS
    });
    res.end(body);
}

function sendSseHead(res) {
    res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
        ...CORS_HEADERS
    });
    res.write('retry: 3000\n\n');
}

function sseSend(res, event, data) {
    try {
        res.write(`event: ${event}\ndata: ${safeJsonStringify(data)}\n\n`);
    } catch { /* 连接已断 */ }
}

function publicMember(m) {
    return { id: m.id, name: m.name, online: !!m.online, isHost: !!m.isHost, ready: !!m.ready, joinedAt: m.joinedAt };
}

function publicState(room) {
    const members = Array.from(room.members.values())
        .sort((a, b) => (a.joinedAt - b.joinedAt) || a.id.localeCompare(b.id))
        .map(publicMember);
    let onlineCount = 0;
    let readyCount = 0;
    for (const m of room.members.values()) {
        if (!m.online) continue;
        onlineCount++;
        if (m.ready) readyCount++;
    }
    return {
        roomId: room.id,
        title: room.title,
        video: room.video ? { ...room.video } : null,
        paused: !!room.paused,
        position: room.position,
        serverTime: room.serverTime,
        rate: room.rate,
        host: room.host,
        controlPolicy: room.controlPolicy,
        members,
        version: room.version,
        playlist: room.playlist.map((v) => ({ ...v })),
        autoNext: !!room.autoNext,
        allowViewerPlaylistAdd: !!room.allowViewerPlaylistAdd,
        ended: !!room.ended,
        waitForReady: !!room.waitForReady,
        waiting: !!room.waiting,
        playAt: Number(room.playAt) || 0,
        waitStartedAt: Number(room.waitStartedAt) || 0,
        waitDeadlineAt: Number(room.waitDeadlineAt) || 0,
        onlineCount,
        readyCount
    };
}

class WatchSyncServer {
    /**
     * @param {object} [opts]
     * @param {string} [opts.host='127.0.0.1']
     * @param {number} [opts.port=8790] 0 表示随机空闲端口（测试用）
     * @param {string} [opts.persistFile] 可选 JSON 快照文件；空字符串关闭
     * @param {string} [opts.basePath] 可选秘密路径前缀，如 /rnd-xxxx（所有接口只在该前缀下响应，其它路径一律 404）
     * @param {string} [opts.token] 可选访问令牌；设置后请求须带 X-Watch-Access 头，否则 403
     * @param {number} [opts.persistIntervalMs=30000]
     * @param {number} [opts.waitReadyTimeoutMs=8000] 新视频等待全员 ready 的最长时间
     * @param {number} [opts.startLeadMs=2000] 全员 ready/超时后到统一开播的提前量
     * @param {number} [opts.forceStartLeadMs=800] 强制立即开始的提前量
     * @param {number} [opts.offlineTimeoutMs=30000] 成员/房主离线多久后移除/转让
     * @param {number} [opts.emptyRoomTtlMs=600000] 空房间回收时间
     * @param {number} [opts.sweepIntervalMs=3000]
     * @param {number} [opts.maxRooms=500] 房间总数上限
     * @param {number} [opts.maxNewRoomsPerWindow=60] 全服务每限流窗口最多新建房间数
     * @param {number} [opts.maxMembersPerRoom=50] 单房间成员上限
     * @param {number} [opts.maxTotalMembers=5000] 所有房间成员总数上限
     * @param {number} [opts.maxStreams=1000] SSE 连接总数上限
     * @param {number} [opts.maxStreamsPerRoom=120] 单房间 SSE 连接上限
     * @param {number} [opts.maxStreamsPerMember=3] 单成员 SSE 连接上限
     * @param {number} [opts.maxStreamsPerIp=32] 单 IP 活跃 SSE 连接上限
     * @param {number} [opts.maxConnections=2000] Node HTTP 层最大 TCP 连接数
     * @param {number} [opts.rateLimitWindowMs=60000] 限流窗口
     * @param {number} [opts.rateLimitMaxRequests=600] 每 IP 每窗口总请求上限
     * @param {number} [opts.rateLimitMaxWrites=120] 每 IP 每窗口 POST 上限
     * @param {number} [opts.rateLimitMaxEnter=60] 每 IP 每窗口建房/进入绑定房间上限
     * @param {number} [opts.chatMinIntervalMs=250] 单成员聊天最小间隔
     * @param {boolean} [opts.trustProxy=false] 信任反向代理的 X-Forwarded-For 作为客户端 IP
     * @param {boolean} [opts.disableManualRooms=false] 禁用旧的手动建房接口 POST /api/watch/rooms
     * @param {boolean} [opts.log=true]
     * @param {object} [opts.logger] 默认 console
     */
    constructor(opts = {}) {
        this.host = opts.host || DEFAULTS.host;
        const port = opts.port === undefined ? DEFAULTS.port : Number(opts.port);
        if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('端口无效');
        this.port = port;
        this.persistFile = opts.persistFile || '';
        this.basePath = normalizeBasePath(opts.basePath);
        this.token = String(opts.token == null ? '' : opts.token).trim().slice(0, 256);
        this.persistIntervalMs = Math.max(1000, Number(opts.persistIntervalMs) || DEFAULTS.persistIntervalMs);
        this.waitReadyTimeoutMs = Math.max(100, Number.isFinite(Number(opts.waitReadyTimeoutMs))
            ? Number(opts.waitReadyTimeoutMs) : DEFAULTS.waitReadyTimeoutMs);
        this.startLeadMs = Math.max(0, Number.isFinite(Number(opts.startLeadMs))
            ? Number(opts.startLeadMs) : DEFAULTS.startLeadMs);
        this.forceStartLeadMs = Math.max(0, Number.isFinite(Number(opts.forceStartLeadMs))
            ? Number(opts.forceStartLeadMs) : DEFAULTS.forceStartLeadMs);
        this.offlineTimeoutMs = Math.max(100, Number(opts.offlineTimeoutMs) || DEFAULTS.offlineTimeoutMs);
        this.emptyRoomTtlMs = Math.max(100, Number(opts.emptyRoomTtlMs) || DEFAULTS.emptyRoomTtlMs);
        this.sweepIntervalMs = Math.max(50, Number(opts.sweepIntervalMs) || 1200);
        this.maxRooms = Math.max(1, Math.floor(Number(opts.maxRooms) || DEFAULTS.maxRooms));
        this.maxNewRoomsPerWindow = Math.max(1, Math.floor(Number(opts.maxNewRoomsPerWindow) || DEFAULTS.maxNewRoomsPerWindow));
        this.maxMembersPerRoom = Math.max(1, Math.floor(Number(opts.maxMembersPerRoom) || DEFAULTS.maxMembersPerRoom));
        this.maxTotalMembers = Math.max(1, Math.floor(Number(opts.maxTotalMembers) || DEFAULTS.maxTotalMembers));
        this.maxStreams = Math.max(1, Math.floor(Number(opts.maxStreams) || DEFAULTS.maxStreams));
        this.maxStreamsPerRoom = Math.max(1, Math.floor(Number(opts.maxStreamsPerRoom) || DEFAULTS.maxStreamsPerRoom));
        this.maxStreamsPerMember = Math.max(1, Math.floor(Number(opts.maxStreamsPerMember) || DEFAULTS.maxStreamsPerMember));
        this.maxStreamsPerIp = Math.max(1, Math.floor(Number(opts.maxStreamsPerIp) || DEFAULTS.maxStreamsPerIp));
        this.maxConnections = Math.max(1, Math.floor(Number(opts.maxConnections) || DEFAULTS.maxConnections));
        this.rateLimitWindowMs = Math.max(100, Math.floor(Number(opts.rateLimitWindowMs) || DEFAULTS.rateLimitWindowMs));
        this.rateLimitMaxRequests = Math.max(1, Math.floor(Number(opts.rateLimitMaxRequests) || DEFAULTS.rateLimitMaxRequests));
        this.rateLimitMaxWrites = Math.max(1, Math.floor(Number(opts.rateLimitMaxWrites) || DEFAULTS.rateLimitMaxWrites));
        this.rateLimitMaxEnter = Math.max(1, Math.floor(Number(opts.rateLimitMaxEnter) || DEFAULTS.rateLimitMaxEnter));
        this.chatMinIntervalMs = Math.max(0, Math.floor(Number(opts.chatMinIntervalMs) || DEFAULTS.chatMinIntervalMs));
        this.trustProxy = opts.trustProxy === true;
        this.disableManualRooms = opts.disableManualRooms === true;
        this.logEnabled = opts.log !== false;
        this.logger = opts.logger === undefined ? console : opts.logger;

        this.rooms = new Map();
        this._rateBuckets = new Map();
        this._streamCount = 0;
        this._streamIpCounts = new Map();
        this.server = null;
        this._boundHost = '';
        this._boundPort = 0;
        this._sweepTimer = null;
        this._persistTimer = null;
        this._waitTimers = new Map();
        this._startTimers = new Map();
        this._dirty = false;
    }

    // ---------- 生命周期 ----------

    async start() {
        if (this.server) throw new Error('同步服务已经在运行');
        this._loadSnapshot();
        const server = http.createServer((req, res) => {
            this._handle(req, res).catch((e) => {
                try {
                    if (!res.headersSent) sendJson(res, (e && e.statusCode) || 500, { ok: false, error: (e && e.message) || '内部错误' });
                    else res.end();
                } catch { }
            });
        });
        server.requestTimeout = 30000;
        server.headersTimeout = 15000;
        server.keepAliveTimeout = 10000;
        server.maxHeadersCount = 100;
        server.maxConnections = this.maxConnections;
        this.server = server;
        await new Promise((resolve, reject) => {
            const onErr = (e) => { this.server = null; reject(e); };
            server.once('error', onErr);
            server.listen(this.port, this.host, () => {
                server.removeListener('error', onErr);
                resolve();
            });
        });
        const addr = server.address();
        this._boundHost = typeof addr === 'string' ? this.host : addr.address;
        this._boundPort = typeof addr === 'string' ? 0 : addr.port;

        this._sweepTimer = setInterval(() => this._sweep(), this.sweepIntervalMs);
        if (typeof this._sweepTimer.unref === 'function') this._sweepTimer.unref();
        if (this.persistFile) {
            this._persistTimer = setInterval(() => {
                if (this._dirty) this._saveSnapshot();
            }, this.persistIntervalMs);
            if (typeof this._persistTimer.unref === 'function') this._persistTimer.unref();
        }
        this._log(`一起看同步服务已启动：${this.url()}（仅同步元数据，不中转视频）`);
        return { host: this._boundHost, port: this._boundPort, url: this.url() };
    }

    async stop() {
        if (this._sweepTimer) { clearInterval(this._sweepTimer); this._sweepTimer = null; }
        if (this._persistTimer) { clearInterval(this._persistTimer); this._persistTimer = null; }
        for (const timer of this._waitTimers.values()) clearTimeout(timer);
        this._waitTimers.clear();
        for (const timer of this._startTimers.values()) clearTimeout(timer);
        this._startTimers.clear();
        if (this.persistFile && this._dirty) {
            try { this._saveSnapshot(); } catch { }
        }
        for (const room of this.rooms.values()) {
            for (const res of room._conns) { try { res.end(); } catch { } }
            room._conns.clear();
            for (const m of room.members.values()) m.conns.clear();
        }
        this._streamCount = 0;
        this._streamIpCounts.clear();
        const server = this.server;
        this.server = null;
        this._boundHost = '';
        this._boundPort = 0;
        if (server) {
            await new Promise((resolve) => {
                try { server.close(() => resolve()); } catch { resolve(); }
                const t = setTimeout(resolve, 500);
                if (typeof t.unref === 'function') t.unref();
            });
        }
    }

    url() {
        const h = this._boundHost || this.host;
        const hostPart = h.includes(':') ? `[${h}]` : h;
        return `http://${hostPart}:${this._boundPort}${this.basePath || ''}/`;
    }

    /** 运行状态（不含任何 token/成员密钥） */
    status() {
        return {
            running: !!this.server,
            host: this._boundHost,
            port: this._boundPort,
            url: this.server ? this.url() : '',
            rooms: this.rooms.size,
            time: Date.now()
        };
    }

    _log(msg) {
        if (!this.logEnabled) return;
        if (this.logger && typeof this.logger.log === 'function') this.logger.log(`[WatchSync] ${msg}`);
    }

    // ---------- 限流 / 配额 ----------

    _clientIp(req) {
        const remote = String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
        if (this.trustProxy) {
            const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim().replace(/^::ffff:/, '');
            if (xff) return xff;
        }
        return remote || 'unknown';
    }

    _rateAllow(key, max) {
        const now = Date.now();
        let b = this._rateBuckets.get(key);
        if (!b || now - b.start >= this.rateLimitWindowMs) {
            b = { start: now, count: 0 };
            this._rateBuckets.set(key, b);
            if (this._rateBuckets.size > 10000) this._sweepRateBuckets();
        }
        if (b.count >= max) return false;
        b.count += 1;
        return true;
    }

    _sweepRateBuckets() {
        const now = Date.now();
        for (const [k, b] of this._rateBuckets) {
            if (now - b.start >= this.rateLimitWindowMs) this._rateBuckets.delete(k);
        }
    }

    _sendRateLimited(res) {
        return sendJson(res, 429, { ok: false, error: '请求过于频繁，请稍后再试' });
    }

    _totalMembers() {
        let n = 0;
        for (const room of this.rooms.values()) n += room.members.size;
        return n;
    }

    // ---------- 房间基础 ----------

    _newRoomId() {
        for (let i = 0; i < 10; i++) {
            const id = makeRoomId();
            if (!this.rooms.has(id)) return id;
        }
        return 'w_' + crypto.randomBytes(8).toString('hex');
    }

    _createRoomRecord(id, title, opts = {}, now = Date.now()) {
        return {
            id,
            title: cleanTitle(title),
            video: sanitizeVideo(opts.video),
            paused: opts.paused !== false,
            position: clampPosition(opts.position),
            serverTime: now,
            rate: clampRate(opts.rate),
            host: null,
            hostToken: '',
            controlPolicy: opts.controlPolicy === 'everyone' ? 'everyone' : 'host',
            version: 1,
            playlist: sanitizePlaylist(opts.playlist),
            autoNext: !!opts.autoNext,
            allowViewerPlaylistAdd: !!opts.allowViewerPlaylistAdd,
            ended: !!opts.ended,
            waitForReady: !!opts.waitForReady,
            waiting: false,
            playAt: 0,
            waitStartedAt: 0,
            waitDeadlineAt: 0,
            members: new Map(),
            chat: [],
            chatSeq: 0,
            createdAt: now,
            emptySince: 0,
            updatedAt: now,
            _conns: new Set()
        };
    }

    _getRoom(roomId) {
        return this.rooms.get(String(roomId || '')) || null;
    }

    _newMember(room, name, now) {
        const id = makeMemberId();
        const key = makeSecret();
        const m = {
            id,
            name,
            key,
            joinedAt: now,
            lastSeen: now,
            online: false,
            ready: false,
            isHost: false,
            conns: new Set()
        };
        room.members.set(id, m);
        return m;
    }

    _markDirty() { this._dirty = true; }

    _broadcast(room, event, data, exceptRes) {
        const payload = `event: ${event}\ndata: ${safeJsonStringify(data)}\n\n`;
        for (const res of room._conns) {
            if (res === exceptRes) continue;
            try { res.write(payload); } catch { }
        }
    }

    _broadcastState(room) {
        this._broadcast(room, 'state', publicState(room));
        this._markDirty();
    }

    _broadcastMembers(room) {
        const members = publicState(room).members;
        this._broadcast(room, 'members', members);
        this._markDirty();
    }

    _sendRole(member, room) {
        const payload = {
            memberId: member.id,
            isHost: member.id === room.host,
            hostToken: member.id === room.host ? room.hostToken : '',
            controlPolicy: room.controlPolicy
        };
        for (const res of member.conns) sseSend(res, 'role', payload);
    }

    // ---------- 等待开播 / Ready 屏障 ----------

    _clearWaitTimer(room) {
        const timer = this._waitTimers.get(room.id);
        if (timer) {
            clearTimeout(timer);
            this._waitTimers.delete(room.id);
        }
    }

    _clearStartTimer(room) {
        const timer = this._startTimers.get(room.id);
        if (timer) {
            clearTimeout(timer);
            this._startTimers.delete(room.id);
        }
    }

    _onlineCount(room) {
        let n = 0;
        for (const m of room.members.values()) if (m.online) n++;
        return n;
    }

    _allOnlineReady(room) {
        let online = 0;
        for (const m of room.members.values()) {
            if (!m.online) continue;
            online++;
            if (!m.ready) return false;
        }
        return online > 0;
    }

    /** 取消等待/待开播状态并释放定时器；不改播放时间线（调用方决定随后是暂停还是起播）。 */
    _cancelWaiting(room) {
        if (!room) return;
        this._clearWaitTimer(room);
        this._clearStartTimer(room);
        room.waiting = false;
        room.waitStartedAt = 0;
        room.waitDeadlineAt = 0;
        room.playAt = 0;
        for (const m of room.members.values()) m.ready = false;
    }

    _scheduleWaitTimeout(room) {
        this._clearWaitTimer(room);
        const timeout = Math.max(100, Number(this.waitReadyTimeoutMs) || DEFAULTS.waitReadyTimeoutMs);
        const timer = setTimeout(() => this._handleWaitTimeout(room.id), timeout);
        if (typeof timer.unref === 'function') timer.unref();
        this._waitTimers.set(room.id, timer);
    }

    /** 进入等待：冻结在 0 秒且暂停，等待在线成员逐个 ready 或超时。 */
    _beginWaiting(room, now) {
        if (!room || !room.video) return false;
        this._cancelWaiting(room);
        room.waiting = true;
        room.waitStartedAt = now;
        room.waitDeadlineAt = now + Math.max(100, Number(this.waitReadyTimeoutMs) || DEFAULTS.waitReadyTimeoutMs);
        room.playAt = 0;
        room.paused = true;
        room.position = 0;
        room.ended = false;
        room.serverTime = now;
        for (const m of room.members.values()) m.ready = false;
        this._scheduleWaitTimeout(room);
        return true;
    }

    /**
     * 结束等待/提前开始：约定未来 playAt 并保持暂停，到点由服务端定时器切为播放。
     * 这样旧客户端也能在 playAt 收到 paused:false 后正常起播，而不是提前播放或永久卡住。
     */
    _armWaitStart(room, now, forced) {
        if (!room || !room.video) return false;
        this._clearWaitTimer(room);
        this._clearStartTimer(room);
        const lead = forced ? this.forceStartLeadMs : this.startLeadMs;
        let playAt = now + Math.max(0, Number(lead) || 0);
        // 已经约定过更早的 playAt 时，「立即开始」只能提前/保持，不能把开播时间往后推。
        const existingPlayAt = Number(room.playAt) || 0;
        if (forced && existingPlayAt > 0 && existingPlayAt < playAt) playAt = existingPlayAt;
        room.waiting = false;
        room.waitStartedAt = 0;
        room.waitDeadlineAt = 0;
        room.playAt = playAt;
        room.paused = true;
        room.position = 0;
        room.ended = false;
        room.serverTime = now;
        for (const m of room.members.values()) m.ready = false;
        const timer = setTimeout(() => this._releaseWaitStart(room.id, playAt), Math.max(0, playAt - now));
        if (typeof timer.unref === 'function') timer.unref();
        this._startTimers.set(room.id, timer);
        return true;
    }

    /** playAt 到点：真正放行播放；position=0、serverTime=playAt，客户端按同一锚点起播。 */
    _releaseWaitStart(roomId, playAt) {
        const room = this.rooms.get(roomId);
        if (!room) return;
        if (Number(room.playAt) !== Number(playAt)) return;
        this._startTimers.delete(roomId);
        const now = Date.now();
        room.playAt = 0;
        room.waiting = false;
        room.waitStartedAt = 0;
        room.waitDeadlineAt = 0;
        room.paused = false;
        room.position = 0;
        room.ended = false;
        room.serverTime = Number(playAt) || now;
        room.version += 1;
        room.updatedAt = now;
        this._broadcastState(room);
        this._markDirty();
    }

    _handleWaitTimeout(roomId) {
        const room = this.rooms.get(roomId);
        if (!room || !room.waiting) return;
        this._waitTimers.delete(roomId);
        const now = Date.now();
        if (this._onlineCount(room) > 0) {
            this._armWaitStart(room, now, false);
        } else {
            // 所有人都离线时不制造“无人开播”的假起播，只退出等待并保持暂停。
            this._cancelWaiting(room);
        }
        room.version += 1;
        room.updatedAt = now;
        this._broadcastMembers(room);
        this._broadcastState(room);
        this._markDirty();
    }

    _maybeArmWaiting(room, now) {
        if (!room || !room.waiting) return false;
        if (!this._allOnlineReady(room)) return false;
        if (!this._armWaitStart(room, now, false)) return false;
        room.version += 1;
        room.updatedAt = now;
        this._markDirty();
        return true;
    }

    /** 上报/清理某个成员的 ready；返回是否改动了房间状态。 */
    _setMemberReady(room, member, ready, now) {
        if (!room || !member) return false;
        if (!room.waiting) {
            // 开播后晚到的 ready 不参与等待，也不留下陈旧标记。
            if (member.ready) {
                member.ready = false;
                return true;
            }
            return false;
        }
        const next = ready === true;
        if (member.ready === next) return false;
        member.ready = next;
        if (next && this._allOnlineReady(room)) {
            this._armWaitStart(room, now, false);
            room.version += 1;
            room.updatedAt = now;
        }
        this._markDirty();
        return true;
    }

    /** 把房主转给指定在线成员（或最早加入的在线成员）；生成新 hostToken 并只发给新 host 的 SSE 连接 */
    _transferHost(room, targetMemberId) {
        if (room.waiting || room.playAt > 0) this._cancelWaiting(room);
        const candidates = Array.from(room.members.values())
            .filter((m) => m.id !== room.host)
            .sort((a, b) => (Number(b.online) - Number(a.online)) || (a.joinedAt - b.joinedAt));
        const next = targetMemberId
            ? room.members.get(targetMemberId) || null
            : (candidates.find((m) => m.online) || candidates[0] || null);
        const oldHost = room.host ? room.members.get(room.host) : null;
        if (oldHost) oldHost.isHost = false;
        if (!next) {
            room.host = null;
            room.hostToken = '';
            return null;
        }
        room.host = next.id;
        room.hostToken = makeSecret();
        next.isHost = true;
        if (oldHost && oldHost !== next) {
            for (const res of oldHost.conns) {
                sseSend(res, 'role', { memberId: oldHost.id, isHost: false, hostToken: '', controlPolicy: room.controlPolicy });
            }
        }
        this._sendRole(next, room);
        return next;
    }

    /** 房间已无人时清空视频/播放列表/自动连播/片尾状态，避免残留状态继续被加载或随快照保存 */
    _clearRoomVideo(room) {
        if (!room) return false;
        const hasPlaylist = Array.isArray(room.playlist) && room.playlist.length > 0;
        const hasWait = !!(room.waiting || room.playAt > 0 || room.waitForReady);
        const hasViewerAdd = room.allowViewerPlaylistAdd === true;
        if (!room.video && !hasPlaylist && !room.autoNext && !room.ended && !hasWait && !hasViewerAdd) return false;
        this._cancelWaiting(room);
        room.waitForReady = false;
        room.video = null;
        room.playlist = [];
        room.autoNext = false;
        room.allowViewerPlaylistAdd = false;
        room.ended = false;
        room.paused = true;
        room.position = 0;
        room.rate = 1;
        const now = Date.now();
        room.version += 1;
        room.serverTime = now;
        room.updatedAt = now;
        return true;
    }

    _removeMember(room, memberId) {
        const m = room.members.get(memberId);
        if (!m) return false;
        for (const res of m.conns) {
            try { res.end(); } catch { }
            room._conns.delete(res);
        }
        m.conns.clear();
        room.members.delete(memberId);
        if (room.host === memberId) {
            this._transferHost(room);
        }
        if (room.members.size === 0) {
            room.emptySince = Date.now();
            if (this._clearRoomVideo(room)) this._markDirty();
        } else {
            this._maybeArmWaiting(room, Date.now());
        }
        return true;
    }

    // ---------- 路由 ----------

    async _handle(req, res) {
        const url = new URL(req.url, 'http://watch.local');
        const rawPath = url.pathname;
        if (req.method === 'OPTIONS') {
            res.writeHead(204, CORS_HEADERS);
            return res.end();
        }

        const ip = this._clientIp(req);
        if (!this._rateAllow('req|' + ip, this.rateLimitMaxRequests)) return this._sendRateLimited(res);

        let p = rawPath;
        if (this.basePath) {
            if (rawPath === this.basePath) p = '/';
            else if (rawPath.startsWith(this.basePath + '/')) p = rawPath.slice(this.basePath.length);
            else return sendJson(res, 404, { ok: false, error: 'not found' });
        }

        if (req.method === 'POST') {
            if (!this._rateAllow('post|' + ip, this.rateLimitMaxWrites)) return this._sendRateLimited(res);
            if (p === '/api/watch/drrr/enter' || p === '/api/watch/rooms') {
                if (!this._rateAllow('enter|' + ip, this.rateLimitMaxEnter)) return this._sendRateLimited(res);
            }
        }

        if (this.token) {
            const provided = String(req.headers['x-watch-access'] || '');
            if (!tokenMatches(this.token, provided)) return sendJson(res, 403, { ok: false, error: '访问令牌无效' });
        }

        if (req.method === 'GET' && p === '/') {
            const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>Denpara 一起看同步服务</title>'
                + '<body style="font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 16px;line-height:1.7">'
                + '<h2>📺 Denpara 一起看同步服务</h2>'
                + '<p>此服务只同步房间播放进度等元数据，不存储、不中转任何视频内容。</p>'
                + '<p>请在 Denpara 面板点击左侧 <b>📺</b> 按钮；同一 DRRR 房间成员会自动进入同一个一起看房间。</p>'
                + `<p>当前房间数：${this.rooms.size}</p></body></html>`;
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...CORS_HEADERS });
            return res.end(html);
        }

        if (req.method === 'GET' && (p === '/api/watch/health' || p === '/health')) {
            return sendJson(res, 200, { ok: true, service: 'denpara-watch-sync', time: Date.now(), rooms: this.rooms.size });
        }

        if (p === '/api/watch/time') {
            if (req.method !== 'GET' && req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'method not allowed' });
            return sendJson(res, 200, { ok: true, time: Date.now() });
        }

        if (p === '/api/watch/rooms') {
            if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'method not allowed' });
            return this._handleCreate(req, res);
        }

        if (p === '/api/watch/drrr/enter') {
            if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'method not allowed' });
            return this._handleDrrrEnter(req, res);
        }

        if (p === '/api/watch/drrr/peek') {
            if (req.method !== 'GET' && req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'method not allowed' });
            return this._handleDrrrPeek(req, res, url);
        }

        const m = /^\/api\/watch\/rooms\/([^/]+)(?:\/([^/]+))?$/.exec(p);
        if (m) {
            let roomId;
            try { roomId = decodeURIComponent(m[1]); } catch { return sendJson(res, 400, { ok: false, error: '房间号无效' }); }
            const room = this._getRoom(roomId);
            if (!room) return sendJson(res, 404, { ok: false, error: '房间不存在或已关闭' });
            const sub = m[2] || '';
            if (!sub && req.method === 'GET') {
                return sendJson(res, 200, { ok: true, state: publicState(room) });
            }
            if (sub === 'stream' && req.method === 'GET') return this._handleStream(req, res, url, room);
            if (sub === 'join' && req.method === 'POST') return this._handleJoin(req, res, room);
            if (sub === 'leave' && req.method === 'POST') return this._handleLeave(req, res, room);
            if (sub === 'kick' && req.method === 'POST') return this._handleKick(req, res, room);
            if (sub === 'state' && req.method === 'POST') return this._handleState(req, res, room);
            if (sub === 'chat' && req.method === 'POST') return this._handleChat(req, res, room);
            if (sub === 'heartbeat' && req.method === 'POST') return this._handleHeartbeat(req, res, room);
            if (sub === 'ready' && req.method === 'POST') return this._handleReady(req, res, room);
            if (sub === 'playlist' && req.method === 'POST') return this._handlePlaylistAppend(req, res, room);
            return sendJson(res, 404, { ok: false, error: '未知接口' });
        }

        return sendJson(res, 404, { ok: false, error: '未知接口' });
    }

    async _handleCreate(req, res) {
        if (this.disableManualRooms) return sendJson(res, 403, { ok: false, error: '手动建房接口已禁用，请使用 DRRR 房间自动进入' });
        const body = await readJsonBody(req);
        if (this.rooms.size >= this.maxRooms) return sendJson(res, 429, { ok: false, error: '房间数量已达上限，请稍后再试' });
        if (this._totalMembers() >= this.maxTotalMembers) return sendJson(res, 429, { ok: false, error: '服务成员数量已达上限，请稍后再试' });
        if (!this._rateAllow('newroom|global', this.maxNewRoomsPerWindow)) return sendJson(res, 429, { ok: false, error: '新建房间过于频繁，请稍后再试' });
        const now = Date.now();
        const id = this._newRoomId();
        const room = this._createRoomRecord(id, body.title, body, now);
        const member = this._newMember(room, cleanName(body.hostName || body.name, '房主'), now);
        room.host = member.id;
        room.hostToken = makeSecret();
        member.isHost = true;
        this.rooms.set(id, room);
        this._markDirty();
        this._log(`创建房间 ${id}（${room.title}）`);
        return sendJson(res, 200, {
            ok: true,
            roomId: id,
            memberId: member.id,
            memberKey: member.key,
            hostToken: room.hostToken,
            state: publicState(room)
        });
    }

    async _handleDrrrEnter(req, res) {
        const body = await readJsonBody(req);
        const raw = String(body.drrrRoomId == null ? '' : body.drrrRoomId).trim();
        if (!raw || raw.length > 512 || /[\u0000-\u001f\u007f]/.test(raw)) {
            return sendJson(res, 400, { ok: false, error: '缺少或无效的 DRRR 房间标识' });
        }
        const id = deriveDrrrRoomId(raw);
        const now = Date.now();
        let room = this.rooms.get(id);
        if (!room) {
            if (this.rooms.size >= this.maxRooms) return sendJson(res, 429, { ok: false, error: '房间数量已达上限，请稍后再试' });
            if (this._totalMembers() >= this.maxTotalMembers) return sendJson(res, 429, { ok: false, error: '服务成员数量已达上限，请稍后再试' });
            if (!this._rateAllow('newroom|global', this.maxNewRoomsPerWindow)) return sendJson(res, 429, { ok: false, error: '新建房间过于频繁，请稍后再试' });
            const title = cleanText(body.drrrRoomName, MAX_TITLE) || 'DRRR 房间 · 一起看';
            room = this._createRoomRecord(id, title, { paused: true, position: 0, rate: 1, controlPolicy: 'host' }, now);
            this.rooms.set(id, room);
            this._markDirty();
            this._log(`绑定 DRRR 房间创建一起看房间 ${id}（${room.title}）`);
        } else if (body.drrrRoomName) {
            const nextTitle = cleanText(body.drrrRoomName, MAX_TITLE);
            if (nextTitle && nextTitle !== room.title) {
                room.title = nextTitle;
                room.updatedAt = now;
                this._markDirty();
                this._broadcastState(room);
            }
        }
        return this._joinRoom(res, room, body);
    }

    async _handleDrrrPeek(req, res, url) {
        let raw = '';
        if (req.method === 'POST') {
            const body = await readJsonBody(req);
            raw = String(body.drrrRoomId == null ? '' : body.drrrRoomId);
        } else {
            raw = String(url.searchParams.get('drrrRoomId') || '');
        }
        raw = raw.trim();
        if (!raw || raw.length > 512 || /[\u0000-\u001f\u007f]/.test(raw)) {
            return sendJson(res, 400, { ok: false, error: '缺少或无效的 DRRR 房间标识' });
        }
        const id = deriveDrrrRoomId(raw);
        const room = this.rooms.get(id) || null;
        let online = 0;
        if (room) {
            for (const m of room.members.values()) if (m.online) online++;
        }
        const hasVideo = !!(room && room.video);
        const paused = !!(room && room.paused);
        const ended = !!(room && room.ended);
        const waiting = !!(room && room.waiting);
        const waitForReady = !!(room && room.waitForReady);
        const playAt = Number(room && room.playAt) || 0;
        return sendJson(res, 200, {
            ok: true,
            roomId: id,
            exists: !!room,
            hasVideo,
            paused,
            ended,
            waiting,
            waitForReady,
            playAt,
            playing: hasVideo && !paused && !ended,
            title: room ? room.title : '',
            online
        });
    }

    async _handleJoin(req, res, room) {
        const body = await readJsonBody(req);
        return this._joinRoom(res, room, body);
    }

    _joinRoom(res, room, body) {
        const now = Date.now();
        const key = String(body.key || '');
        const memberId = String(body.memberId || '');
        if (memberId) {
            // 仅允许带正确 memberKey 复用会话（例如页面刷新后重新拿回自己的身份）
            const old = room.members.get(memberId);
            if (old && tokenMatches(old.key, key)) {
                old.name = cleanName(body.name, old.name);
                old.lastSeen = now;
                old.online = false;
                old.ready = false;
                this._broadcastMembers(room);
                if (room.host === old.id) this._sendRole(old, room);
                return sendJson(res, 200, {
                    ok: true,
                    roomId: room.id,
                    memberId: old.id,
                    memberKey: old.key,
                    isHost: room.host === old.id,
                    hostToken: room.host === old.id ? room.hostToken : '',
                    state: publicState(room)
                });
            }
        }
        if (room.members.size >= this.maxMembersPerRoom) return sendJson(res, 400, { ok: false, error: '房间人数已满' });
        if (this._totalMembers() >= this.maxTotalMembers) return sendJson(res, 429, { ok: false, error: '服务成员数量已达上限，请稍后再试' });
        const name = cleanName(body.name, '观众');
        const member = this._newMember(room, name, now);
        let hostToken = '';
        if (!room.host || !room.members.has(room.host)) {
            room.host = member.id;
            room.hostToken = makeSecret();
            member.isHost = true;
            hostToken = room.hostToken;
        }
        this._broadcastMembers(room);
        this._broadcastState(room);
        return sendJson(res, 200, {
            ok: true,
            roomId: room.id,
            memberId: member.id,
            memberKey: member.key,
            isHost: room.host === member.id,
            hostToken,
            state: publicState(room)
        });
    }

    async _handleLeave(req, res, room) {
        const body = await readJsonBody(req);
        const memberId = String(body.memberId || '');
        const m = room.members.get(memberId);
        if (!m) return sendJson(res, 200, { ok: true });
        if (!tokenMatches(m.key, body.key)) return sendJson(res, 403, { ok: false, error: '成员凭据无效' });
        this._removeMember(room, memberId);
        if (room.members.size) {
            this._broadcastMembers(room);
            this._broadcastState(room);
        } else {
            this._markDirty();
        }
        return sendJson(res, 200, { ok: true });
    }

    /** 房主踢人：仅当前房主 token 可操作；踢出指定成员并通知其 SSE 连接。 */
    async _handleKick(req, res, room) {
        const body = await readJsonBody(req);
        const token = String(req.headers['x-watch-token'] || body.token || '');
        if (!tokenMatches(room.hostToken, token)) {
            return sendJson(res, 403, { ok: false, error: '只有房主可以踢人' });
        }
        const targetId = String(body.targetId || body.targetMemberId || '');
        if (!targetId) return sendJson(res, 400, { ok: false, error: '缺少要踢出的成员' });
        const target = room.members.get(targetId);
        if (!target) return sendJson(res, 404, { ok: false, error: '成员不存在或已被移除' });
        if (target.id === room.host) {
            return sendJson(res, 400, { ok: false, error: '房主不能踢出自己' });
        }
        for (const r of target.conns) {
            sseSend(r, 'kicked', { memberId: target.id, by: room.host, roomId: room.id });
        }
        const removed = this._removeMember(room, target.id);
        if (removed) {
            if (room.members.size) {
                this._broadcastMembers(room);
                this._broadcastState(room);
            } else {
                this._markDirty();
            }
        }
        return sendJson(res, 200, { ok: true, kicked: target.id, state: publicState(room) });
    }

    async _handleHeartbeat(req, res, room) {
        const body = await readJsonBody(req, MAX_CHAT_BYTES);
        const m = room.members.get(String(body.memberId || ''));
        if (!m) return sendJson(res, 404, { ok: false, error: '成员不存在' });
        if (body.key && !tokenMatches(m.key, body.key)) return sendJson(res, 403, { ok: false, error: '成员凭据无效' });
        const now = Date.now();
        m.lastSeen = now;
        if (body.ready !== undefined) {
            if (!tokenMatches(m.key, body.key)) return sendJson(res, 403, { ok: false, error: '成员凭据无效' });
            const staleWait = body.waitStartedAt !== undefined && body.waitStartedAt !== null
                && Number(body.waitStartedAt) !== Number(room.waitStartedAt);
            if (!staleWait && this._setMemberReady(room, m, body.ready === true, now)) {
                this._broadcastMembers(room);
                this._broadcastState(room);
            }
        }
        return sendJson(res, 200, { ok: true, time: m.lastSeen });
    }

    /** 等待开播期间成员上报开头缓冲就绪；全员就绪后由服务端约定未来 playAt。 */
    async _handleReady(req, res, room) {
        const body = await readJsonBody(req, MAX_CHAT_BYTES);
        const m = room.members.get(String(body.memberId || ''));
        if (!m) return sendJson(res, 404, { ok: false, error: '成员不存在' });
        if (!tokenMatches(m.key, body.key)) return sendJson(res, 403, { ok: false, error: '成员凭据无效' });
        const now = Date.now();
        m.lastSeen = now;
        // waitStartedAt 是当前等待轮次的幂等标识：旧轮次迟到的 ready 不能污染新一轮等待。
        const staleWait = body.waitStartedAt !== undefined && body.waitStartedAt !== null
            && Number(body.waitStartedAt) !== Number(room.waitStartedAt);
        if (staleWait) return sendJson(res, 200, { ok: true, stale: true, state: publicState(room) });
        if (this._setMemberReady(room, m, body.ready !== false, now)) {
            this._broadcastMembers(room);
            this._broadcastState(room);
        }
        return sendJson(res, 200, { ok: true, state: publicState(room) });
    }

    async _handleChat(req, res, room) {
        const body = await readJsonBody(req, MAX_CHAT_BYTES);
        const m = room.members.get(String(body.memberId || ''));
        if (!m) return sendJson(res, 404, { ok: false, error: '成员不存在' });
        if (!tokenMatches(m.key, body.key)) return sendJson(res, 403, { ok: false, error: '成员凭据无效' });
        const text = cleanText(body.text, MAX_CHAT_TEXT);
        if (!text) return sendJson(res, 400, { ok: false, error: '消息不能为空' });
        const now = Date.now();
        if (this.chatMinIntervalMs > 0 && m.lastChatAt && now - m.lastChatAt < this.chatMinIntervalMs) {
            return sendJson(res, 429, { ok: false, error: '发送太快，请稍后再试' });
        }
        m.lastChatAt = now;
        const msg = {
            id: 'c_' + (++room.chatSeq),
            memberId: m.id,
            name: m.name,
            text,
            serverTime: now
        };
        room.chat.push(msg);
        if (room.chat.length > MAX_CHAT_LOG) room.chat.splice(0, room.chat.length - MAX_CHAT_LOG);
        m.lastSeen = now;
        this._broadcast(room, 'chat', msg);
        this._markDirty();
        return sendJson(res, 200, { ok: true, message: msg });
    }

    async _handleState(req, res, room) {
        const body = await readJsonBody(req);
        const token = String(req.headers['x-watch-token'] || body.token || '');
        const memberId = String(body.memberId || '');
        const member = memberId ? room.members.get(memberId) : null;
        const isHostToken = tokenMatches(room.hostToken, token);
        const isEveryone = room.controlPolicy === 'everyone'
            && !!member && tokenMatches(member.key, body.key);
        // 播放列表与自动连播仅房主可管理；即使 everyone 策略也在修改任何字段前拒绝
        if ((body.playlist !== undefined || body.autoNext !== undefined) && !isHostToken) {
            return sendJson(res, 403, { ok: false, error: '只有房主可以管理播放列表和自动连播' });
        }
        // “允许观众加视频进播放列表”同样只归房主控制；everyone 控制策略也不得修改它。
        if (body.allowViewerPlaylistAdd !== undefined && !isHostToken) {
            return sendJson(res, 403, { ok: false, error: '只有房主可以设置是否允许观众添加视频到播放列表' });
        }
        if (!isHostToken && !isEveryone) {
            return sendJson(res, 403, { ok: false, error: '只有房主可以控制播放（或房间控制策略为所有人）' });
        }
        const hasVideoField = 'video' in body;
        let nextVideo = null;
        if (hasVideoField) {
            nextVideo = sanitizeVideo(body.video);
            if (body.video != null && !nextVideo) return sendJson(res, 400, { ok: false, error: '视频信息无效（仅支持 http/https 直链或 B 站 BV 号）' });
        }
        let transferTarget = null;
        if (body.transferHostTo !== undefined) {
            // 转让房主永远只认当前房主令牌；即使 controlPolicy 是 everyone 也绝不能静默忽略。
            if (!isHostToken) return sendJson(res, 403, { ok: false, error: '只有房主可以转让房主' });
            transferTarget = room.members.get(String(body.transferHostTo || ''));
            if (!transferTarget) return sendJson(res, 400, { ok: false, error: '目标成员不存在' });
            if (transferTarget.id === room.host) return sendJson(res, 400, { ok: false, error: '目标已是当前房主' });
            if (!transferTarget.online) return sendJson(res, 400, { ok: false, error: '目标成员不在线，无法转让房主' });
        }
        const now = Date.now();
        let changed = false;
        const terminalEnd = body.ended === true && !(hasVideoField && body.video != null);
        const timelineTouched = hasVideoField
            || body.paused !== undefined
            || body.position !== undefined
            || body.rate !== undefined
            || body.ended !== undefined;
        const timelineProvided = body.paused !== undefined
            || body.position !== undefined
            || body.rate !== undefined
            || body.ended === true;
        const waitWasActive = !!(room.waiting || room.playAt > 0);
        let enterWait = false;
        let waitSettingOff = false;

        if (body.title !== undefined) {
            room.title = cleanTitle(body.title);
            changed = true;
        }
        if (body.waitForReady !== undefined) {
            room.waitForReady = !!body.waitForReady;
            if (!room.waitForReady) waitSettingOff = true;
            changed = true;
        }
        if (hasVideoField) {
            room.video = nextVideo;
            if (body.position === undefined) room.position = 0;
            room.ended = false;
            // 新视频是一次新的开播：旧的等待/待开播状态与 ready 全部作废。
            if (room.waiting || room.playAt > 0) this._cancelWaiting(room);
            enterWait = !!(room.waitForReady && nextVideo);
            changed = true;
        }
        if (body.paused !== undefined) {
            room.paused = !!body.paused;
            if (!terminalEnd) room.ended = false;
            changed = true;
        }
        if (body.position !== undefined) {
            room.position = clampPosition(body.position);
            if (!terminalEnd) room.ended = false;
            changed = true;
        }
        if (body.rate !== undefined) {
            room.rate = clampRate(body.rate);
            if (!terminalEnd) room.ended = false;
            changed = true;
        }
        if (body.playlist !== undefined) {
            room.playlist = sanitizePlaylist(body.playlist);
            changed = true;
        }
        if (body.autoNext !== undefined) {
            room.autoNext = !!body.autoNext;
            changed = true;
        }
        if (body.allowViewerPlaylistAdd !== undefined) {
            room.allowViewerPlaylistAdd = !!body.allowViewerPlaylistAdd;
            changed = true;
        }
        if (body.controlPolicy !== undefined && isHostToken) {
            const nextPolicy = body.controlPolicy === 'everyone' ? 'everyone' : 'host';
            if (nextPolicy !== room.controlPolicy) {
                room.controlPolicy = nextPolicy;
                changed = true;
            }
        }
        if (transferTarget && transferTarget.id !== room.host) {
            this._transferHost(room, transferTarget.id);
            changed = true;
        }
        if (terminalEnd) {
            room.ended = true;
            room.paused = true;
            room.position = 0;
            changed = true;
        } else if (body.ended === false && room.ended) {
            room.ended = false;
            changed = true;
        }
        // 等待/待开播期间收到明确的播放、暂停、拖动、结束指令（旧客户端或强制操作）：
        // 放弃等待并照常应用该指令，避免旧客户端被新字段卡住。
        if (!enterWait && waitWasActive && timelineProvided) this._cancelWaiting(room);
        // 房主在等待期间关闭“新视频等待”：不再空等，转入普通开播提前量。
        if (waitSettingOff && room.waiting) {
            this._armWaitStart(room, now, false);
            changed = true;
        }
        if (enterWait) {
            this._beginWaiting(room, now);
            changed = true;
        }
        if (body.forceStart === true && (room.waiting || room.playAt > 0)) {
            this._armWaitStart(room, now, true);
            changed = true;
        }
        if (!changed) {
            return sendJson(res, 200, { ok: true, state: publicState(room) });
        }
        if (member) member.lastSeen = now;
        // 播放列表/标题/策略/房主等元数据变更不改播放时间线；先把仍在播放的房间进度推进到当前时刻，
        // 否则重置 serverTime 而 position 不动会让所有客户端下一次硬对齐跳回很久以前的位置。
        if (!timelineTouched && !room.paused && !room.ended && !room.waiting && !(room.playAt > 0)) {
            const elapsed = Math.max(0, now - room.serverTime);
            room.position = clampPosition(room.position + elapsed / 1000 * room.rate);
        }
        room.version += 1;
        room.serverTime = now;
        room.updatedAt = now;
        this._broadcastState(room);
        this._broadcastMembers(room);
        return sendJson(res, 200, { ok: true, state: publicState(room) });
    }

    /**
     * 追加一项视频到播放列表末尾：所有有效成员均可调用，但非房主必须由房主开启
     * allowViewerPlaylistAdd。此接口只追加、不接收完整列表/顺序，且不修改播放时间线。
     */
    async _handlePlaylistAppend(req, res, room) {
        const body = await readJsonBody(req);
        const member = room.members.get(String(body.memberId || ''));
        if (!member) return sendJson(res, 404, { ok: false, error: '成员不存在' });
        if (!tokenMatches(member.key, body.key)) return sendJson(res, 403, { ok: false, error: '成员凭据无效' });
        const isHost = member.id === room.host;
        if (!isHost && !room.allowViewerPlaylistAdd) {
            return sendJson(res, 403, { ok: false, error: '房主未允许观众添加视频到播放列表' });
        }
        const video = sanitizeVideo(body.video);
        if (!video) return sendJson(res, 400, { ok: false, error: '视频信息无效（仅支持 http/https 直链或 B 站 BV 号）' });
        if (room.playlist.length >= MAX_PLAYLIST) {
            return sendJson(res, 409, { ok: false, error: `播放列表已达上限（${MAX_PLAYLIST} 项）` });
        }
        if (room.playlist.some((item) => samePlaylistVideo(item, video))) {
            return sendJson(res, 409, { ok: false, error: '播放列表中已存在同源同分P的视频' });
        }
        room.playlist.push(video);
        const now = Date.now();
        member.lastSeen = now;
        // 只改播放列表元数据：播放中的房间先把进度推进到当前时刻，避免下一次状态应用回跳。
        if (!room.paused && !room.ended && !room.waiting && !(room.playAt > 0)) {
            const elapsed = Math.max(0, now - room.serverTime);
            room.position = clampPosition(room.position + elapsed / 1000 * room.rate);
        }
        room.version += 1;
        room.serverTime = now;
        room.updatedAt = now;
        this._broadcastState(room);
        return sendJson(res, 200, { ok: true, state: publicState(room) });
    }

    _handleStream(req, res, url, room) {
        const memberId = url.searchParams.get('memberId') || '';
        const key = url.searchParams.get('key') || '';
        const member = room.members.get(memberId);
        if (!member) return sendJson(res, 404, { ok: false, error: '成员不存在，请先加入房间' });
        if (!tokenMatches(member.key, key)) return sendJson(res, 403, { ok: false, error: '成员凭据无效' });
        if (this._streamCount >= this.maxStreams) return sendJson(res, 429, { ok: false, error: '同步服务连接数已达上限，请稍后再试' });
        if (room._conns.size >= this.maxStreamsPerRoom) return sendJson(res, 429, { ok: false, error: '该房间同步连接数已达上限' });
        if (member.conns.size >= this.maxStreamsPerMember) return sendJson(res, 429, { ok: false, error: '当前成员同步连接数过多，请关闭多余页面后重试' });
        const ip = this._clientIp(req);
        if ((this._streamIpCounts.get(ip) || 0) >= this.maxStreamsPerIp) return sendJson(res, 429, { ok: false, error: '当前网络同步连接数过多，请稍后再试' });
        const now = Date.now();
        this._streamCount += 1;
        this._streamIpCounts.set(ip, (this._streamIpCounts.get(ip) || 0) + 1);
        sendSseHead(res);
        member.conns.add(res);
        room._conns.add(res);
        member.online = true;
        member.lastSeen = now;
        member.isHost = room.host === member.id;

        // 初始全量
        sseSend(res, 'state', publicState(room));
        sseSend(res, 'members', publicState(room).members);
        sseSend(res, 'chat-log', { messages: room.chat.slice(-MAX_CHAT_LOG) });
        this._sendRole(member, room);
        this._broadcastMembers(room);
        this._broadcastState(room);

        // 心跳：注释保活（防 Cloudflare/反代 100s 空闲断连）+ 时间同步事件
        const ping = setInterval(() => {
            try {
                res.write(`: ping ${Date.now()}\n\n`);
                sseSend(res, 'tick', { serverTime: Date.now() });
            } catch { }
        }, 15000);
        if (typeof ping.unref === 'function') ping.unref();

        let cleaned = false;
        const cleanup = () => {
            if (cleaned) return;
            cleaned = true;
            clearInterval(ping);
            member.conns.delete(res);
            room._conns.delete(res);
            if (this._streamCount > 0) this._streamCount -= 1;
            const n = (this._streamIpCounts.get(ip) || 0) - 1;
            if (n > 0) this._streamIpCounts.set(ip, n); else this._streamIpCounts.delete(ip);
            if (member.conns.size === 0) {
                member.online = false;
                member.ready = false;
                member.lastSeen = Date.now();
                this._maybeArmWaiting(room, member.lastSeen);
                this._broadcastMembers(room);
                this._broadcastState(room);
            }
        };
        req.on('close', cleanup);
        req.on('error', cleanup);
    }

    // ---------- 定时清理 ----------

    _sweep() {
        const now = Date.now();
        this._sweepRateBuckets();
        let changedRooms = [];
        for (const [id, room] of this.rooms) {
            let changed = false;
            for (const [mid, m] of Array.from(room.members)) {
                if (m.online) continue;
                if (now - m.lastSeen > this.offlineTimeoutMs) {
                    const wasHost = room.host === mid;
                    for (const res of m.conns) { try { res.end(); } catch { } }
                    m.conns.clear();
                    room.members.delete(mid);
                    changed = true;
                    if (wasHost) this._transferHost(room);
                }
            }
            if (this._maybeArmWaiting(room, now)) changed = true;
            if (room.members.size === 0) {
                if (!room.emptySince) room.emptySince = now;
                const cleared = this._clearRoomVideo(room);
                if (cleared) { changed = true; this._markDirty(); }
                if (now - room.emptySince > this.emptyRoomTtlMs) {
                    this._clearWaitTimer(room);
                    this._clearStartTimer(room);
                    this.rooms.delete(id);
                    this._log(`回收空房间 ${id}`);
                    this._markDirty();
                    continue;
                }
            } else {
                room.emptySince = 0;
            }
            if (changed) changedRooms.push(room);
        }
        for (const room of changedRooms) {
            this._broadcastMembers(room);
            this._broadcastState(room);
        }
    }

    // ---------- 快照持久化（可选） ----------

    _saveSnapshot() {
        if (!this.persistFile) return;
        const rooms = [];
        for (const room of this.rooms.values()) {
            if (room.members.size === 0) continue;
            rooms.push({
                ...room,
                // 等待/ready/未来开播点都是瞬态；快照只保留“以后新视频等待”的偏好。
                waiting: false,
                waitStartedAt: 0,
                waitDeadlineAt: 0,
                playAt: 0,
                members: Array.from(room.members.values()).map(({ conns, ...rest }) => ({ ...rest, online: false, ready: false })),
                _conns: undefined
            });
        }
        const payload = { version: 1, savedAt: Date.now(), rooms };
        try {
            const dir = path.dirname(this.persistFile);
            if (dir && dir !== '.') fs.mkdirSync(dir, { recursive: true });
            const tmp = this.persistFile + '.tmp-' + process.pid;
            fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8');
            fs.renameSync(tmp, this.persistFile);
            this._dirty = false;
            this._log(`已保存 ${rooms.length} 个房间快照`);
        } catch (e) {
            this._log(`保存快照失败：${(e && e.message) || e}`);
        }
    }

    _loadSnapshot() {
        if (!this.persistFile) return;
        let raw;
        try { raw = JSON.parse(fs.readFileSync(this.persistFile, 'utf8')); } catch { return; }
        if (!raw || !Array.isArray(raw.rooms)) return;
        const now = Date.now();
        for (const r of raw.rooms) {
            if (!r || !r.id || !/^(?:w_|dr_)[0-9a-z_]+$/i.test(String(r.id))) continue;
            const room = {
                id: String(r.id),
                title: cleanTitle(r.title),
                video: sanitizeVideo(r.video),
                paused: r.paused !== false,
                position: clampPosition(r.position),
                serverTime: now,
                rate: clampRate(r.rate),
                host: r.host ? String(r.host) : null,
                hostToken: String(r.hostToken || ''),
                controlPolicy: r.controlPolicy === 'everyone' ? 'everyone' : 'host',
                version: Math.max(1, Math.floor(Number(r.version) || 1)),
                playlist: sanitizePlaylist(r.playlist),
                autoNext: !!r.autoNext,
                allowViewerPlaylistAdd: !!r.allowViewerPlaylistAdd,
                ended: !!r.ended,
                waitForReady: !!r.waitForReady,
                // 旧快照没有等待字段；即使新快照写入了瞬态字段，重启后也从暂停态重新开始，避免无人推进的等待。
                waiting: false,
                playAt: 0,
                waitStartedAt: 0,
                waitDeadlineAt: 0,
                members: new Map(),
                chat: Array.isArray(r.chat) ? r.chat.slice(-MAX_CHAT_LOG) : [],
                chatSeq: Math.floor(Number(r.chatSeq) || 0),
                createdAt: Number(r.createdAt) || now,
                emptySince: 0,
                updatedAt: now,
                _conns: new Set()
            };
            for (const m of (Array.isArray(r.members) ? r.members : [])) {
                if (!m || !m.id || !m.key) continue;
                room.members.set(String(m.id), {
                    id: String(m.id),
                    name: cleanName(m.name, '观众'),
                    key: String(m.key),
                    joinedAt: Number(m.joinedAt) || now,
                    lastSeen: now,
                    online: false,
                    ready: false,
                    isHost: room.host === String(m.id),
                    conns: new Set()
                });
            }
            if (room.host && !room.members.has(room.host)) room.host = null;
            if (!room.host && room.members.size) {
                // 快照过期后无房主：下次有人带 key 重连时由 join 兜底处理；这里直接选第一个成员并换 token
                const first = room.members.values().next().value;
                room.host = first.id;
                first.isHost = true;
                room.hostToken = makeSecret();
            }
            this.rooms.set(room.id, room);
        }
        if (this.rooms.size) this._log(`已恢复 ${this.rooms.size} 个房间快照`);
    }
}

function createWatchSyncServer(opts) {
    return new WatchSyncServer(opts);
}

// ---------- CLI ----------

function parseCli(argv) {
    const out = {
        host: DEFAULTS.host,
        port: DEFAULTS.port,
        persistFile: '',
        basePath: '',
        token: '',
        offlineTimeoutMs: DEFAULTS.offlineTimeoutMs,
        emptyRoomTtlMs: DEFAULTS.emptyRoomTtlMs,
        maxRooms: DEFAULTS.maxRooms,
        maxNewRoomsPerWindow: DEFAULTS.maxNewRoomsPerWindow,
        maxStreams: DEFAULTS.maxStreams,
        maxStreamsPerIp: DEFAULTS.maxStreamsPerIp,
        maxConnections: DEFAULTS.maxConnections,
        rateLimitMaxRequests: DEFAULTS.rateLimitMaxRequests,
        trustProxy: false,
        disableManualRooms: false,
        help: false
    };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        const next = () => {
            if (i + 1 >= argv.length) throw new Error(`参数 ${a} 缺少值`);
            return argv[++i];
        };
        if (a === '--port' || a === '-p') out.port = Number(next());
        else if (a === '--bind' || a === '--host') out.host = next();
        else if (a === '--persist') out.persistFile = next();
        else if (a === '--base-path') out.basePath = next();
        else if (a === '--token') out.token = next();
        else if (a === '--offline-timeout') out.offlineTimeoutMs = Number(next());
        else if (a === '--empty-ttl') out.emptyRoomTtlMs = Number(next());
        else if (a === '--max-rooms') out.maxRooms = Number(next());
        else if (a === '--max-new-rooms') out.maxNewRoomsPerWindow = Number(next());
        else if (a === '--max-streams') out.maxStreams = Number(next());
        else if (a === '--max-streams-per-ip') out.maxStreamsPerIp = Number(next());
        else if (a === '--max-connections') out.maxConnections = Number(next());
        else if (a === '--rate-limit') out.rateLimitMaxRequests = Number(next());
        else if (a === '--trust-proxy') out.trustProxy = true;
        else if (a === '--disable-manual-rooms') out.disableManualRooms = true;
        else if (a === '--help' || a === '-h') out.help = true;
        else throw new Error(`未知参数：${a}`);
    }
    return out;
}

function cliHelp() {
    return [
        '用法: node src/watch-sync-server.js [选项]',
        '',
        '选项:',
        '  --port <n>              监听端口（默认 ' + DEFAULT_PORT + '；0 表示随机）',
        '  --bind <ip>             监听地址（默认 127.0.0.1；部署到公网小机器可用 0.0.0.0）',
        '  --persist <file>        每 30 秒保存房间快照（如 data/watch-rooms.json；默认不落盘）',
        '  --base-path <path>      秘密路径前缀（如 /rnd-a1b2c3d4；所有接口只在该前缀下响应，其它路径 404）',
        '  --token <secret>        访问令牌（设置后所有请求须带 X-Watch-Access 头；客户端在 src/watch.js 顶部填 LOCKED_WATCH_SYNC_URL / LOCKED_WATCH_ACCESS_TOKEN 即可锁定内置配置）',
        '  --offline-timeout <ms>  成员/房主离线多久后移除/转让（默认 30000）',
        '  --empty-ttl <ms>        空房间回收时间（默认 600000）',
        '  --max-rooms <n>         房间总数上限（默认 500）',
        '  --max-new-rooms <n>     每限流窗口全服务最多新建房间数（默认 60，防批量刷空房）',
        '  --max-streams <n>       SSE 连接总数上限（默认 1000）',
        '  --max-streams-per-ip <n> 单 IP 活跃 SSE 连接上限（默认 32）',
        '  --max-connections <n>   HTTP 层最大 TCP 连接数（默认 2000）',
        '  --rate-limit <n>        每 IP 每分钟请求上限（默认 600）',
        '  --trust-proxy           信任反向代理的 X-Forwarded-For 作为客户端 IP（仅放在可信反代后启用）',
        '  --disable-manual-rooms  禁用旧的手动建房接口 POST /api/watch/rooms（前端已不再调用）',
        '  -h, --help              显示帮助'
    ].join('\n');
}

async function runCli(argv) {
    const args = parseCli(argv);
    if (args.help) { console.log(cliHelp()); return null; }
    const sync = new WatchSyncServer({
        host: args.host,
        port: args.port,
        persistFile: args.persistFile,
        basePath: args.basePath,
        token: args.token,
        offlineTimeoutMs: args.offlineTimeoutMs,
        emptyRoomTtlMs: args.emptyRoomTtlMs,
        maxRooms: args.maxRooms,
        maxNewRoomsPerWindow: args.maxNewRoomsPerWindow,
        maxStreams: args.maxStreams,
        maxStreamsPerIp: args.maxStreamsPerIp,
        maxConnections: args.maxConnections,
        rateLimitMaxRequests: args.rateLimitMaxRequests,
        trustProxy: args.trustProxy,
        disableManualRooms: args.disableManualRooms
    });
    await sync.start();
    const shutdown = async () => {
        console.log('\n[WatchSync] 正在停止同步服务...');
        await sync.stop();
        process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    return sync;
}

if (require.main === module) {
    runCli(process.argv.slice(2)).catch((e) => {
        console.error(`[WatchSync] 启动失败：${(e && e.message) || e}`);
        process.exitCode = 1;
    });
}

module.exports = {
    WatchSyncServer,
    createWatchSyncServer,
    sanitizeVideo,
    publicState,
    tokenMatches,
    deriveDrrrRoomId,
    cleanName,
    cleanTitle,
    normalizeBasePath,
    clampPosition,
    clampRate,
    parseCli,
    DEFAULT_PORT
};