// ======================================================
// src/conn.js —— DRRR 实时连接（Socket.IO v4 / engine.io v4）
//   WebSocket 优先，失败回退 polling；维持心跳与断线补发。
// ======================================================
'use strict';

// 优先 IPv4，避免 IPv6 链路卡死导致实时连接超时。
const dns = require('dns');
try { dns.setDefaultResultOrder('ipv4first'); } catch { }

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const REC = '\x1e';
const CONN_BASE = 'https://drrr.com/conn/';
const WS_URL = 'wss://drrr.com/conn/?EIO=4&transport=websocket&version=4.1';

class DrrrSocket {
    /**
     * @param {object} opts
     * @param {import('./drrr').DrrrClient} opts.client  （复用其 cookie jar）
     * @param {(line:string)=>void} [opts.log]
     * @param {(talk:object)=>void} [opts.onTalk]        实时消息（原始 talk 对象）
     * @param {(kind:string, data?:*)=>void} [opts.onControl]  控制事件（含本地 connected / disconnected）
     */
    constructor(opts) {
        this.client = opts.client;
        this.log = opts.log || (() => { });
        this.onTalk = opts.onTalk || (() => { });
        this.onRewind = opts.onRewind || null;   // rewind 批量补发（首次进房历史 / 断线补收）
        this.onControl = opts.onControl || (() => { });
        this.debugPackets = !!opts.debugPackets;
        this.sendConfig = opts.sendConfig === true;
        this.transport = opts.transport || 'auto';   // auto（WebSocket 优先，失败兜底 polling）| ws | polling
        this.running = false;
        this.connected = false;      // socket.io 命名空间已连接
        this.sid = null;
        this.lastTime = 0;           // 最新 talk.time（秒，浮点）——断线补发游标
        this.roomId = null;          // 当前绑定的房间（换房需要重连）
        this._abort = null;
        this._ws = null;
        this._wsFinish = null;
        this._forcedPolling = false;
        this._wsEverConnected = false;
        this._backoff = 1000;        // 断线后 1s 内重试，尽量缩短在线判定空窗
        this._generation = 0;        // 会话代数（防旧循环残留）
        this._eventListeners = new Set();   // 音乐 Provider 等自定义事件监听（不影响房间 talk 处理）
        this.stats = { connectedAt: 0, packets: 0, transport: 'none', wsConnects: 0, wsFailures: 0 };
    }

    /**
     * 监听服务端任意 Socket.IO 事件（含官方音乐 Provider 的 *-response / *-failed / 登录二维码事件）。
     * 返回取消监听函数。生产逻辑不依赖官方事件顺序；监听器异常不会中断房间事件处理。
     */
    onEvent(fn) {
        if (typeof fn !== 'function') return () => { };
        this._eventListeners.add(fn);
        return () => this._eventListeners.delete(fn);
    }

    /** 向服务端发送任意 Socket.IO 事件（仅连接可用时）；不随事件泄漏给日志。 */
    async emitEvent(event, payload) {
        if (!this.connected) return false;
        await this._send('42' + JSON.stringify([String(event), payload == null ? {} : payload]));
        return true;
    }

    _t() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

    /** 调试日志脱敏：音乐登录凭据、二维码内容和会话轮换都不得进入日志。 */
    _debugPacket(pkt) {
        const s = String(pkt);
        const sensitive = s.match(/"(netease-cookie|qq-session|netease-login-success|qq-login-success|netease-login-qr|qq-login-qr|qq-session-rotated)"/);
        if (sensitive) return `[${sensitive[1]} payload redacted]`;
        return s.slice(0, 200);
    }

    /** 启动（在房间里调用；重复调用忽略） */
    start(roomId, newestTime) {
        if (this.running && this.roomId === roomId) return;
        if (this.running) this.stop();
        this.running = true;
        this.roomId = roomId;
        this.lastTime = newestTime || 0;
        this._forcedPolling = false;
        this._wsEverConnected = false;
        this.stats.wsFailures = 0;
        this.stats.wsConnects = 0;
        this._backoff = 1000;
        this._loop();
    }

    stop() {
        this.running = false;
        this.connected = false;
        if (this._abort) { try { this._abort.abort(); } catch { } }
        const finish = this._wsFinish;
        this._wsFinish = null;
        if (finish) { try { finish('已停止'); } catch { } }
        else if (this._ws) { try { this._ws.close(); } catch { } }
    }

    updateLastTime(t) {
        const n = Number(t);
        if (Number.isFinite(n) && n > this.lastTime) this.lastTime = n;
    }

    async _loop() {
        const gen = ++this._generation;
        while (this.running && gen === this._generation) {
            const usePolling = this.transport === 'polling' || this._forcedPolling;
            try {
                if (usePolling) await this._session(gen);
                else await this._wsSession(gen);
            } catch (e) {
                this.stats.wsFailures = (this.stats.wsFailures || 0) + 1;
                // WebSocket 连续握手失败且从未成功过 → 自动改用 polling（兼容旧 Node / 特殊网络）
                if (this.transport === 'auto' && !this._forcedPolling
                    && !this._wsEverConnected && this.stats.wsFailures >= 3) {
                    this._forcedPolling = true;
                    this.log('🔌 WebSocket 连续失败，自动改用 polling 传输（仍可正常挂机）');
                }
                if (this.running && gen === this._generation) {
                    this.log(`🔌 实时连接断开：${e.message}，${Math.round(this._backoff / 1000)}s 后重连`);
                }
            }
            // 曾经连上后掉线才通知本地上层进入重连确认；初次握手失败由既有退避处理。
            const hadConnection = !!this.connected;
            this.connected = false;
            if (hadConnection && this.running && gen === this._generation) {
                try { this.onControl('disconnected', { retryInMs: this._backoff }); } catch { }
            }
            if (this.running && gen === this._generation) {
                await new Promise(r => setTimeout(r, this._backoff));
                this._backoff = Math.min(60000, this._backoff * 2);
            }
        }
    }

    /** WebSocket 传输（wss://drrr.com/conn/?EIO=4&transport=websocket） */
    async _wsSession(gen) {
        if (typeof WebSocket === 'undefined') {
            this._forcedPolling = true;
            throw new Error('当前 Node 不支持 WebSocket（需 Node 22+），改用 polling');
        }
        this.connected = false;
        this.stats.transport = 'websocket';
        this.stats.wsConnects++;

        const ws = new WebSocket(WS_URL, {
            headers: {
                'Cookie': this.client.jar.header(),
                'User-Agent': this.client.userAgent || UA,
                'Accept': '*/*',
                'Origin': 'https://drrr.com'
            }
        });
        this._ws = ws;

        let sessionDone = false;
        let resolveDone = null;
        const done = new Promise(r => { resolveDone = r; });
        let engineOpen = false;
        let lastPacketAt = Date.now();

        const finish = (why) => {
            if (sessionDone) return;
            sessionDone = true;
            if (why) this.log('🔌 WebSocket 会话结束：' + why);
            try { ws.close(); } catch { }
            if (this._ws === ws) this._ws = null;
            if (resolveDone) resolveDone();
        };
        this._wsFinish = finish;

        // 收包：第一帧是 Engine.IO open(0{...})，之后是 Socket.IO 包
        ws.addEventListener('message', (ev) => {
            if (!this.running || gen !== this._generation) { finish('连接已停止'); return; }
            lastPacketAt = Date.now();
            const text = typeof ev.data === 'string' ? ev.data : String(ev.data);
            for (const pkt of text.split(REC).filter(Boolean)) {
                if (!engineOpen && pkt.startsWith('0')) {
                    engineOpen = true;
                    try {
                        const open = JSON.parse(pkt.slice(1));
                        if (open.pingInterval) this.stats.pingInterval = open.pingInterval;
                        if (open.pingTimeout) this.stats.pingTimeout = open.pingTimeout;
                    } catch { }
                    // 官方 auth：{last_time}，用于断线补发
                    try {
                        ws.send('40' + JSON.stringify({ last_time: this.lastTime }));
                    } catch {
                        finish('发送连接包失败');
                        return;
                    }
                    continue;
                }
                if (!engineOpen) continue;
                const closed = this._handle(pkt, gen);
                if (closed) { finish('服务器要求断开'); return; }
                if (!this.running) { finish('连接已停止'); return; }
            }
        });
        ws.addEventListener('close', (ev) => {
            finish(`code=${ev.code}${ev.reason ? ' ' + ev.reason : ''}`);
        });
        ws.addEventListener('error', () => finish('WebSocket 错误'));

        try {
            await new Promise((resolve, reject) => {
                if (ws.readyState === 1) return resolve();
                const timer = setTimeout(() => reject(new Error('WebSocket 打开超时')), 20000);
                ws.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
                ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('WebSocket 连接失败')); }, { once: true });
                ws.addEventListener('close', () => { clearTimeout(timer); reject(new Error('WebSocket 连接被关闭')); }, { once: true });
            });
            if (!this.running || gen !== this._generation) { finish('连接已停止'); return; }

            const openDeadline = Date.now() + 15000;
            while (!engineOpen && this.running && gen === this._generation && Date.now() < openDeadline) {
                await new Promise(r => setTimeout(r, 100));
            }
            if (!engineOpen) { finish('等待 Engine.IO open 超时'); throw new Error('WebSocket 握手超时'); }

            const connDeadline = Date.now() + 15000;
            while (!this.connected && this.running && gen === this._generation && Date.now() < connDeadline) {
                await new Promise(r => setTimeout(r, 100));
            }
            if (!this.connected) { finish('等待 Socket.IO 连接确认超时'); throw new Error('Socket.IO 连接确认超时'); }

            this.stats.wsFailures = 0;
            this._wsEverConnected = true;
            this._backoff = 1000;
            this.stats.connectedAt = Date.now();
            this.log(`🔌 实时连接已建立（WebSocket · /conn/ · 断线补发自 ${new Date(this.lastTime * 1000).toLocaleTimeString('zh-CN', { hour12: false })}）`);

            // 心跳看门狗：长时间未收到服务器数据则判定连接失效并重连。
            const watchdog = setInterval(() => {
                if (!this.running || gen !== this._generation) return;
                const limit = (Number(this.stats.pingInterval) || 25000)
                    + (Number(this.stats.pingTimeout) || 20000) + 5000;
                if (Date.now() - lastPacketAt > limit) finish('心跳超时（长时间未收到服务器数据）');
            }, 5000);
            try {
                await done;
            } finally {
                clearInterval(watchdog);
            }
        } finally {
            if (this._ws === ws) this._ws = null;
            if (this._wsFinish === finish) this._wsFinish = null;
            if (!sessionDone) { try { ws.close(); } catch { } }
        }
    }

    /** 一次完整会话：握手 → 命名空间连接 → 收包循环 */
    async _session(gen) {
        // 1) engine.io 握手
        this.stats.transport = 'polling';
        const { open, rest } = await this._open();
        this.sid = open.sid;
        this._backoff = 1000;
        if (!this.running || gen !== this._generation) return;

        // 2) socket.io 命名空间连接（官方 auth：{last_time}）
        const auth = { last_time: this.lastTime };
        await this._send('40' + JSON.stringify(auth));

        // 3) 收包循环（长轮询挂起，服务器有包才回）
        this.stats.connectedAt = Date.now();
        this.log(`🔌 实时连接握手完成（Socket.IO · /conn/ · 断线补发自 ${new Date(this.lastTime * 1000).toLocaleTimeString('zh-CN', { hour12: false })}）`);
        for (const p of rest) {
            if (!this.running || gen !== this._generation) return;
            if (this._handle(p, gen)) return;
        }
        while (this.running && gen === this._generation) {
            const packets = await this._poll();
            for (const p of packets) {
                if (!this.running || gen !== this._generation) return;
                const closed = this._handle(p, gen);
                if (closed) return;
            }
        }
    }

    async _open() {
        const res = await this._req('GET', `?EIO=4&transport=polling&t=${this._t()}&version=4.1`, null, undefined, 20000);
        const text = await res.text();
        const packets = text.split(REC).filter(s => s.length > 0);
        const first = packets.shift() || '';
        const i = first.indexOf('{');
        if (!first.startsWith('0') || i < 0) {
            throw new Error('握手响应异常: ' + text.slice(0, 120));
        }
        const open = JSON.parse(first.slice(i));
        if (!open.sid) throw new Error('握手缺少 sid');
        this.stats.pingInterval = open.pingInterval;
        this.stats.pingTimeout = open.pingTimeout;
        return { open, rest: packets };
    }

    async _poll() {
        this._abort = new AbortController();
        const timer = setTimeout(() => { try { this._abort.abort(); } catch { } }, 90000);
        try {
            const res = await this._req('GET', `?EIO=4&transport=polling&sid=${this.sid}&t=${this._t()}&version=4.1`, this._abort.signal);
            const text = await res.text();
            if (!res.ok) throw new Error('poll HTTP ' + res.status + ' ' + text.slice(0, 100));
            if (!text) return [];
            return text.split(REC).filter(s => s.length > 0);
        } finally {
            clearTimeout(timer);
            this._abort = null;
        }
    }

    async _send(payload) {
        if (this.debugPackets) this.log(`📤 发: ${this._debugPacket(payload)}`);
        // WebSocket 传输：直接发帧
        if (this._ws && this._ws.readyState === 1) {
            try { this._ws.send(payload); return; } catch { }
        }
        const res = await this._req('POST', `?EIO=4&transport=polling&sid=${this.sid}&t=${this._t()}&version=4.1`, null, payload, 20000);
        if (!res.ok) throw new Error('send HTTP ' + res.status);
        await res.text().catch(() => { });
    }

    async _req(method, query, signal, body, timeoutMs) {
        const headers = {
            'Cookie': this.client.jar.header(),
            'User-Agent': this.client.userAgent || UA,
            'Accept': '*/*'
        };
        if (body !== undefined && body !== null) headers['Content-Type'] = 'text/plain;charset=UTF-8';
        const timeout = (!signal && timeoutMs) ? AbortSignal.timeout(timeoutMs) : undefined;
        return fetch(CONN_BASE + query, { method, headers, signal: signal || timeout, body });
    }

    /** 处理单个 engine.io 包；返回 true = 会话应结束 */
    _handle(pkt, gen) {
        this.stats.packets++;
        if (this.debugPackets) this.log(`📦 包: ${this._debugPacket(pkt)}`);
        const type = pkt[0];

        if (type === '2') { this._send('3').catch(() => { }); return false; }        // ping → pong
        if (type === '1') { this.log('🔌 服务器关闭了实时连接'); return true; }       // close
        if (type !== '4') return false;                                             // 其他（open 重复等）忽略

        // ---- socket.io 层 ----
        const sio = pkt.slice(1);
        if (sio[0] === '0') {                                                       // 40 = 连接确认
            if (!this.connected) {
                this.connected = true;
                this.stats.connectedAt = Date.now();
                this.log('🔌 Socket.IO 命名空间连接确认');
                // 可选：连接确认后向服务器发送推送通知设置。
                if (this.sendConfig) {
                    this._send('42' + JSON.stringify(['config', {
                        webpush_config: null,
                        push_all_messages: false
                    }])).catch(() => { });
                }
                this.onControl('connected');
            }
            return false;
        }
        if (sio[0] === '1') { this.onControl('sio-disconnect'); return true; }      // 41 = 服务器断开
        if (sio[0] === '4') {                                                       // 44 = 连接被拒
            this.log('⚠️ 实时连接被服务器拒绝: ' + sio.slice(1).slice(0, 150));
            return true;
        }
        if (sio[0] === '3') return false;                                           // 43 = 对我们 emit 的 ack，忽略
        if (sio[0] === '2') {                                                       // 42 = 事件（可能带 ack id：42<id>[...]）
            let rest = sio.slice(1);
            let ackId = '';
            const m = rest.match(/^(\d+)/);
            if (m) { ackId = m[1]; rest = rest.slice(m[1].length); }
            let arr;
            try { arr = JSON.parse(rest); } catch { return false; }
            const name = arr[0], data = arr[1];
            this._dispatch(name, data, ackId);
        }
        return false;
    }

    _dispatch(name, data, ackId) {
        // 带 ack id 的事件需要立即应答，否则服务器可能不会继续推送。
        if (ackId) this._send('43' + ackId + '[]').catch(() => { });
        for (const fn of this._eventListeners) {
            try { fn(name, data, ackId); } catch (e) {
                this.log(`⚠️ Socket 自定义事件监听异常（${String(name)}）：${String((e && e.message) || e).slice(0, 120)}`);
            }
        }
        switch (name) {
            case 'new-talk':
                if (data && data.time !== undefined) this.updateLastTime(data.time);
                this.onTalk(data);
                break;
            case 'rewind': {
                // 断线补发的消息打包在 rewind 列表中；首次进房时 last_time=1 会补发最近历史。
                const list = Array.isArray(data) ? data
                    : (data && Array.isArray(data.talks)) ? data.talks
                    : (data && Array.isArray(data.rewind)) ? data.rewind
                    : [];
                if (list.length) {
                    for (const t of list) {
                        if (t && t.time !== undefined) this.updateLastTime(t.time);
                    }
                    if (this.onRewind) this.onRewind(list);
                    else for (const t of list) this.onTalk(t);
                }
                this.onControl('rewind', data);
                break;
            }
            case 'rewind-done':
                if (data && data.now) this.updateLastTime(data.now);
                this.log('🔌 断线补发完成');
                this.onControl('rewind-done', data);
                break;
            case 'in-room':
                // 重连后服务端确认仍在原房间；把原始负载交给账号运行时校验房间 ID/恢复状态
                this.onControl('in-room', data);
                break;
            case 'leave':
                this.onControl('leave', data);
                break;
            case 'room-not-exist':
                this.onControl('room-not-exist');
                break;
            case 'not-in-any-room':
                this.onControl('not-in-any-room');
                break;
            case 'reload':
                this.onControl('reload');
                break;
            case 'version-update':
                // 服务器要求更新协议版本时停止重连。
                this.log('⛔ 服务器要求更新客户端（version-update: "Please update your client"）——实时连接已停止，请更新客户端');
                this.running = false;
                this.onControl('version-update', data);
                break;
            default:
                break; // 其余事件（音乐控制等）忽略
        }
    }
}

module.exports = { DrrrSocket };