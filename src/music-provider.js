// ======================================================
// src/music-provider.js —— DRRR 官方音乐 Provider 登录态与 Socket RPC
//   复用当前账号的 /conn/ Socket；二维码和登录成功/过期事件都与官方前端一致。
//   凭据只保存在 data/accounts/<id>/music-auth.json，不写日志、不进入快照或 API 响应。
// ======================================================
'use strict';

const fs = require('fs');
const path = require('path');
const qrcode = require('./vendor/qrcode-generator');

const AUTH_FILE = 'music-auth.json';
const AUTH_VERSION = 1;
const AUTH_TIMEOUT_MS = 20000;
const RPC_TIMEOUT_MS = 15000;

class MusicProviderError extends Error {
    constructor(code, message) {
        super(message);
        this.name = 'MusicProviderError';
        this.code = code;
    }
}

function safeMessage(data, fallback) {
    const raw = data && typeof data === 'object' ? data.message : '';
    return String(raw == null ? '' : raw)
        .replace(/https?:\/\/\S+/gi, '[链接]')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 180) || fallback;
}

function qrDataUrl(text) {
    const value = String(text == null ? '' : text);
    if (!value) throw new MusicProviderError('MUSIC_QR_EMPTY', '官方没有返回二维码内容');
    try {
        const qr = qrcode(0, 'M');
        qr.addData(value, 'Byte');
        qr.make();
        return qr.createDataURL(6, 4);
    } catch {
        throw new MusicProviderError('MUSIC_QR_FAILED', '生成登录二维码失败');
    }
}

class MusicProvider {
    constructor({ socket, dataDir, log, onChange }) {
        this.socket = socket;
        this.dataDir = dataDir;
        this.log = typeof log === 'function' ? log : (() => { });
        this.onChange = typeof onChange === 'function' ? onChange : (() => { });
        this.auth = { netease: { cookie: '', at: 0 }, qq: { token: '', at: 0 } };
        this._loginSeq = { netease: 0, qq: 0 };
        this._pending = new Set();
        this._load();
        this._unlisten = socket && typeof socket.onEvent === 'function'
            ? socket.onEvent((name, data) => this._handleEvent(name, data))
            : () => { };
    }

    _authPath() {
        return path.join(this.dataDir, AUTH_FILE);
    }

    _load() {
        try {
            const raw = JSON.parse(fs.readFileSync(this._authPath(), 'utf8').replace(/^\uFEFF/, ''));
            const ne = raw && raw.netease && typeof raw.netease.cookie === 'string' ? raw.netease.cookie.trim() : '';
            const qq = raw && raw.qq && typeof raw.qq.token === 'string' ? raw.qq.token.trim() : '';
            this.auth = {
                netease: { cookie: ne, at: Number(raw && raw.netease && raw.netease.at) || 0 },
                qq: { token: qq, at: Number(raw && raw.qq && raw.qq.at) || 0 }
            };
        } catch { /* 文件不存在或损坏时保持未登录 */ }
    }

    _save() {
        const payload = { version: AUTH_VERSION };
        if (this.auth.netease.cookie) payload.netease = { cookie: this.auth.netease.cookie, at: this.auth.netease.at };
        if (this.auth.qq.token) payload.qq = { token: this.auth.qq.token, at: this.auth.qq.at };
        try {
            fs.mkdirSync(this.dataDir, { recursive: true });
            const file = this._authPath();
            const tmp = file + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
            try { fs.chmodSync(tmp, 0o600); } catch { /* Windows / 文件系统不支持时忽略 */ }
            fs.renameSync(tmp, file);
            try { fs.chmodSync(file, 0o600); } catch { /* 同上 */ }
            return true;
        } catch {
            this.log('⚠️ 音乐登录态保存失败（不影响当前会话，但重启后需要重新登录）');
            return false;
        }
    }

    /** 可安全暴露给面板/SSE 的状态；绝不包含 cookie / token。 */
    publicStatus() {
        return {
            neteaseLoggedIn: !!this.auth.netease.cookie,
            qqLoggedIn: !!this.auth.qq.token,
            neteaseLoginSeq: this._loginSeq.netease,
            qqLoginSeq: this._loginSeq.qq
        };
    }

    isLoggedIn(source) {
        if (source === 'netease') return !!this.auth.netease.cookie;
        if (source === 'qqmusic') return !!this.auth.qq.token;
        return false;
    }

    /** 每次 Socket 连接成功后，重发本地保存的音乐登录态（与官方前端一致）。 */
    onSocketConnected() {
        if (!this.socket || !this.socket.connected) return;
        if (this.auth.netease.cookie) {
            // 官方前端发送的是 cookie 字符串本身（登录成功事件才是 {cookie} 对象）。
            this.socket.emitEvent('netease-cookie', this.auth.netease.cookie).catch(() => { });
        }
        if (this.auth.qq.token) {
            this.socket.emitEvent('qq-session', this.auth.qq.token).catch(() => { });
        }
    }

    /** Socket 断开时让所有等待中的 RPC/登录尽快失败，不留下悬空定时器。 */
    onSocketDisconnected() {
        for (const p of [...this._pending]) this._settleError(p, new MusicProviderError('MUSIC_DISCONNECTED', '实时连接已断开'));
    }

    close() {
        try { this._unlisten(); } catch { }
        this.onSocketDisconnected();
    }

    _requireSocket() {
        if (!this.socket || !this.socket.connected) {
            throw new MusicProviderError('MUSIC_NOT_CONNECTED', '请先让账号进入房间并保持实时连接');
        }
    }

    _emitAndWait(event, payload, watchers, timeoutMs) {
        this._requireSocket();
        return new Promise((resolve, reject) => {
            const pending = {
                watchers,
                resolve: (v) => { this._pending.delete(pending); resolve(v); },
                reject: (e) => { this._pending.delete(pending); reject(e); },
                timer: null
            };
            pending.timer = setTimeout(() => {
                pending.reject(new MusicProviderError('MUSIC_RPC_TIMEOUT', '等待官方音乐服务响应超时'));
            }, Math.max(1000, Number(timeoutMs) || AUTH_TIMEOUT_MS));
            if (pending.timer && typeof pending.timer.unref === 'function') pending.timer.unref();
            this._pending.add(pending);
            Promise.resolve()
                .then(() => this.socket.emitEvent(event, payload))
                .then((sent) => {
                    if (!sent) pending.reject(new MusicProviderError('MUSIC_NOT_CONNECTED', '实时连接不可用'));
                })
                .catch(() => pending.reject(new MusicProviderError('MUSIC_RPC_SEND_FAILED', '发送音乐请求失败')));
        });
    }

    _settleError(pending, err) {
        if (!pending || !this._pending.has(pending)) return;
        if (pending.timer) clearTimeout(pending.timer);
        pending.reject(err);
    }

    _settleEvent(pending, name, data) {
        if (!pending || !this._pending.has(pending)) return;
        if (pending.timer) clearTimeout(pending.timer);
        pending.resolve({ event: name, data });
    }

    _handleEvent(name, data) {
        // 先更新登录态，再结算等待者，保证登录成功立即出二维码/返回时本地状态已落盘。
        if (name === 'netease-login-success') {
            const cookie = data && typeof data.cookie === 'string' ? data.cookie : '';
            if (cookie) {
                this._loginSeq.netease++;
                this._setNetease(cookie, true);
            }
        } else if (name === 'netease-login-expired') {
            if (this.auth.netease.cookie) {
                this.auth.netease = { cookie: '', at: 0 };
                this._save();
                this.log('🔐 网易云音乐登录已过期，请重新扫码登录');
                this.onChange();
            }
        } else if (name === 'netease-login-failed') {
            this.log('⚠️ 网易云音乐登录失败：' + safeMessage(data, '官方未说明原因'));
        } else if (name === 'qq-login-success') {
            const token = data && typeof data.token === 'string' ? data.token : '';
            if (token) {
                this._loginSeq.qq++;
                this._setQq(token, true);
            }
        } else if (name === 'qq-login-expired') {
            if (this.auth.qq.token) {
                this.auth.qq = { token: '', at: 0 };
                this._save();
                this.log('🔐 QQ 音乐登录已过期，请重新扫码登录');
                this.onChange();
            }
        } else if (name === 'qq-session-rotated') {
            const token = data && typeof data.token === 'string' ? data.token : '';
            if (token && token !== this.auth.qq.token) this._setQq(token);
        } else if (name === 'qq-login-failed') {
            this.log('⚠️ QQ 音乐登录失败：' + safeMessage(data, '官方未说明原因'));
        }

        for (const pending of [...this._pending]) {
            for (const watcher of pending.watchers) {
                if (watcher.event !== name) continue;
                let matched = false;
                try { matched = !watcher.match || !!watcher.match(data); } catch { matched = false; }
                if (matched) {
                    this._settleEvent(pending, name, data);
                    break;
                }
            }
        }
    }

    _setNetease(cookie, forceNotify) {
        const before = this.auth.netease.cookie;
        const value = String(cookie).trim();
        this.auth.netease = { cookie: value, at: Date.now() };
        this._save();
        if (forceNotify || !before) this.log('🔐 网易云音乐扫码登录成功');
        if (forceNotify || !before) this.onChange();
    }

    _setQq(token, forceNotify) {
        const before = this.auth.qq.token;
        const value = String(token).trim();
        this.auth.qq = { token: value, at: Date.now() };
        this._save();
        if (forceNotify || !before) this.log('🔐 QQ 音乐扫码登录成功');
        if (forceNotify || !before) this.onChange();
    }

    async startNeteaseLogin() {
        this._requireSocket();
        const r = await this._emitAndWait('netease-login', {}, [
            { event: 'netease-login-qr', match: (d) => !!(d && typeof d.qr_img_url === 'string' && d.qr_img_url) },
            { event: 'netease-login-success', match: () => true },
            { event: 'netease-login-failed', match: () => true }
        ], AUTH_TIMEOUT_MS);
        if (r.event === 'netease-login-failed') {
            throw new MusicProviderError('MUSIC_LOGIN_FAILED', safeMessage(r.data, '网易云音乐登录失败'));
        }
        if (r.event === 'netease-login-success') {
            if (!this.auth.netease.cookie) throw new MusicProviderError('MUSIC_LOGIN_FAILED', '官方未返回网易云音乐登录状态');
            return { provider: 'netease', loggedIn: true };
        }
        return { provider: 'netease', qrDataUrl: qrDataUrl(r.data.qr_img_url) };
    }

    async startQqLogin(channel) {
        this._requireSocket();
        const ch = channel === 'wechat' ? 'wechat' : 'qq';
        const r = await this._emitAndWait('qq-login', { channel: ch }, [
            { event: 'qq-login-qr', match: (d) => !!(d && String(d.channel || ch) === ch && typeof d.qr_img === 'string' && d.qr_img.startsWith('data:image/')) },
            { event: 'qq-login-success', match: () => true },
            { event: 'qq-login-failed', match: () => true }
        ], AUTH_TIMEOUT_MS);
        if (r.event === 'qq-login-failed') {
            throw new MusicProviderError('MUSIC_LOGIN_FAILED', safeMessage(r.data, 'QQ 音乐登录失败'));
        }
        if (r.event === 'qq-login-success') {
            if (!this.auth.qq.token) throw new MusicProviderError('MUSIC_LOGIN_FAILED', '官方未返回 QQ 音乐登录状态');
            return { provider: 'qq', channel: ch, loggedIn: true };
        }
        return { provider: 'qq', channel: ch, qrDataUrl: r.data.qr_img };
    }

    async requestNeteaseSong(id, level = 'standard') {
        this._requireSocket();
        if (!this.auth.netease.cookie) throw new MusicProviderError('MUSIC_LOGIN_REQUIRED', '网易云音乐未登录');
        const songId = String(id || '');
        if (!songId) throw new MusicProviderError('MUSIC_BAD_SONG', '缺少网易云歌曲 ID');
        const r = await this._emitAndWait('netease-song', { id: songId, level: String(level || 'standard') }, [
            { event: 'netease-song-response', match: (d) => !!d && String(d.id) === songId },
            { event: 'netease-song-failed', match: () => true }
        ], RPC_TIMEOUT_MS);
        if (r.event === 'netease-song-failed') {
            throw new MusicProviderError('MUSIC_RPC_FAILED', safeMessage(r.data, '官方网易云解析失败'));
        }
        if (!r.data || typeof r.data.url !== 'string' || !r.data.url) {
            throw new MusicProviderError('MUSIC_NO_URL', '官方网易云未返回播放地址');
        }
        return r.data;
    }

    async requestQqSong(songmid, quality = '320') {
        this._requireSocket();
        if (!this.auth.qq.token) throw new MusicProviderError('MUSIC_LOGIN_REQUIRED', 'QQ 音乐未登录');
        const mid = String(songmid || '');
        if (!mid) throw new MusicProviderError('MUSIC_BAD_SONG', '缺少 QQ 音乐歌曲 ID');
        const r = await this._emitAndWait('qq-song', { songmid: mid, quality: String(quality || '320') }, [
            // 官方前端对成功响应不按 songmid 过滤，只对失败事件核对 songmid；这里兼容两种形态。
            { event: 'qq-song-response', match: (d) => !!d && (d.songmid == null || String(d.songmid) === mid) },
            { event: 'qq-song-failed', match: (d) => !d || d.songmid == null || String(d.songmid) === mid }
        ], RPC_TIMEOUT_MS);
        if (r.event === 'qq-song-failed') {
            throw new MusicProviderError('MUSIC_RPC_FAILED', safeMessage(r.data, '官方 QQ 音乐解析失败'));
        }
        const d = r.data || {};
        if (d.failed || !d.url) {
            throw new MusicProviderError('MUSIC_NO_URL', safeMessage(d, '官方 QQ 音乐未返回播放地址'));
        }
        return d;
    }
}

module.exports = { MusicProvider, MusicProviderError };
