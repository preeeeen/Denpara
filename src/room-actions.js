// ======================================================
// src/room-actions.js —— 房间管理动作唯一执行层
//   面板 / 主人指令 / 自定义事件 / 保安 / 黑名单扫描都通过这里执行
//   updateRoom / kick / ban / unban / handover；DrrrClient 仍负责协议、限速重试与回读确认。
// ======================================================
'use strict';

const { DRRR_ADMINS, isUserId } = require('./banlist');

const ROOM_NAME_MAX = 20;
const ROOM_DESC_MAX = 1000;
const ROOM_WELCOME_MAX = 140;
const ROOM_FORBIDDEN_KEYWORD_MIN = 2;
const ROOM_FORBIDDEN_KEYWORD_MAX = 20;
const ROOM_LIMIT_MIN = 2;
const ROOM_LIMIT_MAX = 50;
const DEFAULT_BAN_COOLDOWN_MS = 30000;

function cleanText(value) {
    return String(value == null ? '' : value).trim();
}

function userKey(value) {
    return cleanText(value).toLowerCase();
}

class RoomActions {
    /**
     * @param {object} opts
     * @param {import('./drrr').DrrrClient} opts.client
     * @param {import('./banlist').BanList} [opts.banlist]
     * @param {(user:object)=>boolean} [opts.isWhitelisted]
     * @param {()=>Array} [opts.getChatLogs]
     * @param {(line:string)=>void} [opts.log]
     * @param {()=>void} [opts.requestStateRefresh]
     * @param {()=>number} [opts.now]
     * @param {number} [opts.banCooldownMs]
     */
    constructor(opts = {}) {
        this.client = opts.client;
        this.banlist = opts.banlist || null;
        this.isWhitelisted = typeof opts.isWhitelisted === 'function' ? opts.isWhitelisted : (() => false);
        this.getChatLogs = typeof opts.getChatLogs === 'function' ? opts.getChatLogs : (() => []);
        this.log = typeof opts.log === 'function' ? opts.log : (() => { });
        this.requestStateRefresh = typeof opts.requestStateRefresh === 'function' ? opts.requestStateRefresh : (() => { });
        const cooldown = Number(opts.banCooldownMs);
        this.banCooldownMs = Number.isFinite(cooldown) && cooldown >= 0 ? cooldown : DEFAULT_BAN_COOLDOWN_MS;
        this._now = typeof opts.now === 'function' ? opts.now : (() => Date.now());
        this._banCooldown = new Map();
    }

    // ---------------- 结果工具 ----------------
    _ok(extra) {
        return Object.assign({ ok: true, code: 'OK', changed: [], error: '' }, extra || {});
    }

    _fail(code, error, extra) {
        return Object.assign({ ok: false, code: String(code || 'ROOM_ACTION_FAILED'), error: String(error == null ? '' : error) }, extra || {});
    }

    _publicTarget(target) {
        if (!target) return { id: '', name: '' };
        return { id: String(target.id || ''), name: String(target.name || '') };
    }

    _notifyChanged() {
        try { this.requestStateRefresh(); } catch { /* 状态推送失败不影响动作结果 */ }
    }

    _currentRoom() {
        return (this.client && this.client.room) || null;
    }

    _roomUsers() {
        const room = this._currentRoom();
        return room && Array.isArray(room.users) ? room.users : [];
    }

    // ---------------- 身份 / 房间信息 ----------------
    /** 是否当前是房间房主 */
    isHost(room) {
        const r = room || this._currentRoom();
        const meId = userKey(this.client && this.client.profile && this.client.profile.id);
        const hostId = userKey(r && r.host && r.host.id);
        return !!(r && meId && hostId && meId === hostId);
    }

    /** 读取房间封禁列表（仅含带 ID 的条目，兼容 banned / bans 与字符串数组） */
    roomBanned(room) {
        const r = room || this._currentRoom();
        const raw = r && (r.banned || r.bans);
        let arr = [];
        if (Array.isArray(raw)) arr = raw;
        else if (raw && typeof raw === 'object') arr = Object.values(raw);
        return arr.map(x => typeof x === 'string'
            ? { id: x, name: '' }
            : { id: String((x && x.id) || ''), name: String((x && x.name) || '') })
            .filter(x => x.id);
    }

    /** 在当前房间成员里按名字或 32 位 ID 查找 */
    findRoomUser(raw) {
        const v = cleanText(raw && typeof raw === 'object' ? (raw.id || raw.name) : raw);
        if (!v) return null;
        const byId = isUserId(v);
        const key = userKey(v);
        return this._roomUsers().find(u => u && (
            byId
                ? userKey(u.id) === key
                : (userKey(u.name) === key || userKey(u.id) === key)
        )) || null;
    }

    /**
     * 把「名字或 32 位 ID」解析成 { id, name, from }
     * 顺序：房间成员 → 房间封禁列表 → 本地记录 → 聊天记录。
     * 与原 AIBrain._resolveIdentity 语义一致。
     */
    resolveIdentity(value) {
        const raw = cleanText(value && typeof value === 'object' ? (value.id || value.name) : value);
        if (!raw) return { id: '', name: '', from: '' };
        const byId = isUserId(raw);
        const key = userKey(raw);
        const match = (x) => byId
            ? userKey(x && x.id) === key
            : userKey(x && x.name) === key;

        const u = this._roomUsers().find(match);
        if (u && u.id) return { id: String(u.id), name: String(u.name || ''), from: '房间成员' };

        const b = this.roomBanned().find(match);
        if (b && b.id) return { id: String(b.id), name: String(b.name || ''), from: '房间封禁列表' };

        if (this.banlist) {
            if (byId) {
                const n = this.banlist.findNameById(raw);
                if (n) return { id: raw.toLowerCase(), name: n, from: '本地记录' };
            } else {
                const id = this.banlist.findIdByName(raw);
                if (id) return { id, name: raw, from: '本地记录' };
            }
        }

        const logs = this.getChatLogs() || [];
        for (let i = logs.length - 1; i >= 0; i--) {
            const f = logs[i] && logs[i].from;
            if (!f || !f.id) continue;
            if (byId ? userKey(f.id) === key : userKey(f.name) === key) {
                return { id: String(f.id), name: String(f.name || ''), from: '聊天记录' };
            }
        }
        return byId ? { id: raw.toLowerCase(), name: '', from: '' } : { id: '', name: raw, from: '' };
    }

    /** 把字符串/对象目标归一为 { id, name, tripcode, inRoom, raw } */
    _targetInfo(input) {
        let id = '';
        let name = '';
        let tripcode = '';
        let raw = '';
        if (input && typeof input === 'object') {
            id = cleanText(input.id);
            name = cleanText(input.name);
            tripcode = cleanText(input.tripcode);
            if (id && !isUserId(id)) {
                if (!name) name = id;
                id = '';
            }
            raw = name || id;
            if (!name && id) {
                const who = this.resolveIdentity(id);
                name = who.name || '';
            }
            if (!id && name) {
                const who = this.resolveIdentity(name);
                id = who.id || '';
            }
        } else {
            raw = cleanText(input);
            const who = this.resolveIdentity(raw);
            id = who.id || '';
            name = who.name || '';
        }
        if (id) id = id.toLowerCase();
        const roomUser = this.findRoomUser(id || name);
        if (roomUser) {
            if (roomUser.id) id = String(roomUser.id);
            if (roomUser.name) name = String(roomUser.name);
            if (!tripcode) tripcode = String(roomUser.tripcode || '');
        }
        return { id, name, tripcode, inRoom: !!roomUser, raw };
    }

    /** 返回保护原因：self / admin / whitelist；空串表示允许操作。allowWhitelist 仅用于房主面板的明确手动操作覆盖 */
    _protectReason(target, opts = {}) {
        if (!target) return '';
        const meId = userKey(this.client && this.client.profile && this.client.profile.id);
        if (target.id && meId && userKey(target.id) === meId) return 'self';
        if (target.tripcode && DRRR_ADMINS.includes(String(target.tripcode))) return 'admin';
        if (!(opts && opts.allowWhitelist === true) && this.isWhitelisted(target)) return 'whitelist';
        return '';
    }

    _protectFail(reason, actionLabel, target) {
        const label = target.name || target.id || '该用户';
        if (reason === 'self') return this._fail('SELF_TARGET', `不能对自己执行${actionLabel}操作`, { target: this._publicTarget(target) });
        if (reason === 'admin') return this._fail('ADMIN_PROTECTED', `🛡 ${label} 是官方管理员，不能${actionLabel}`, { target: this._publicTarget(target) });
        return this._fail('WHITELISTED', `🛡 ${label} 在白名单内，不能${actionLabel}`, { target: this._publicTarget(target) });
    }

    _mapClientError(e, target) {
        const code = (e && e.code) ? String(e.code) : 'ROOM_ACTION_FAILED';
        const error = String((e && e.message) || e || '操作失败');
        const extra = { target: this._publicTarget(target) };
        return this._fail(code, error, extra);
    }

    // ---------------- 修改房间设置 ----------------
    /**
     * 校验收窄后的房间设置 patch；undefined/null 视为未提供。
     * @returns {{ok:true,value:object}|{ok:false,code:string,error:string}}
     */
    _normalizeRoomPatch(patch) {
        const src = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
        const out = {};
        if (src.name !== undefined && src.name !== null) {
            if (typeof src.name !== 'string') return this._fail('BAD_ROOM_NAME', '房间名必须是字符串');
            const name = src.name.trim();
            if (!name) return this._fail('BAD_ROOM_NAME', '房间名不能为空');
            if (name.length > ROOM_NAME_MAX) return this._fail('BAD_ROOM_NAME', `房间名不能超过 ${ROOM_NAME_MAX} 个字符`);
            out.name = name;
        }
        if (src.description !== undefined && src.description !== null) {
            if (typeof src.description !== 'string') return this._fail('BAD_ROOM_DESC', '房间简介必须是字符串');
            const description = src.description.trim();
            if (description.length > ROOM_DESC_MAX) return this._fail('BAD_ROOM_DESC', `房间简介不能超过 ${ROOM_DESC_MAX} 个字符`);
            out.description = description;
        }
        if (src.welcomeMessage !== undefined && src.welcomeMessage !== null) {
            if (typeof src.welcomeMessage !== 'string') return this._fail('BAD_ROOM_WELCOME', '房主打招呼必须是字符串');
            const welcomeMessage = src.welcomeMessage.trim();
            if (welcomeMessage.length > ROOM_WELCOME_MAX) return this._fail('BAD_ROOM_WELCOME', `房主打招呼不能超过 ${ROOM_WELCOME_MAX} 个字符`);
            out.welcomeMessage = welcomeMessage;
        }
        if (src.forbiddenKeyword !== undefined && src.forbiddenKeyword !== null) {
            if (typeof src.forbiddenKeyword !== 'string') return this._fail('BAD_ROOM_FORBIDDEN_KEYWORD', '名称违禁词必须是字符串');
            const forbiddenKeyword = src.forbiddenKeyword.trim();
            if (forbiddenKeyword && (forbiddenKeyword.length < ROOM_FORBIDDEN_KEYWORD_MIN || forbiddenKeyword.length > ROOM_FORBIDDEN_KEYWORD_MAX)) {
                return this._fail('BAD_ROOM_FORBIDDEN_KEYWORD', `名称违禁词需为 ${ROOM_FORBIDDEN_KEYWORD_MIN}–${ROOM_FORBIDDEN_KEYWORD_MAX} 个字符（留空表示关闭）`);
            }
            out.forbiddenKeyword = forbiddenKeyword;
        }
        if (src.limit !== undefined && src.limit !== null) {
            const n = Number(src.limit);
            if (!Number.isInteger(n) || n < ROOM_LIMIT_MIN || n > ROOM_LIMIT_MAX) {
                return this._fail('BAD_LIMIT', `人数上限需为 ${ROOM_LIMIT_MIN}–${ROOM_LIMIT_MAX} 的整数`);
            }
            out.limit = n;
        }
        if (src.djMode !== undefined) out.djMode = !!src.djMode;
        if (src.knockLimit !== undefined) out.knockLimit = !!src.knockLimit;
        if (src.historyMarker) out.historyMarker = true;
        if (!Object.keys(out).length) {
            return this._fail('EMPTY_UPDATE', '没有要修改的内容（name/description/limit/djMode/knockLimit/historyMarker/welcomeMessage/forbiddenKeyword 至少填一个）');
        }
        return { ok: true, value: out };
    }

    async updateRoom(patch, opts = {}) {
        const normalized = this._normalizeRoomPatch(patch);
        if (!normalized.ok) return normalized;
        if (!this._currentRoom()) return this._fail('NOT_IN_ROOM', '不在任何房间里');
        if (!this.isHost()) return this._fail('NOT_HOST', '只有房主才能修改房间设置');
        try {
            const r = await this.client.updateRoom(normalized.value);
            return this._ok({
                changed: Array.isArray(r && r.changed) ? r.changed : [],
                replies: Array.isArray(r && r.replies) ? r.replies : [],
                patch: (r && r.patch && typeof r.patch === 'object') ? r.patch : {},
                source: String((opts && opts.source) || '')
            });
        } catch (e) {
            // 多项修改可能已生效前几项：把当前内存房间里已经匹配目标的字段带回结果，供退避/刷新对账。
            const applied = this._appliedRoomFields(normalized.value);
            const fail = this._mapClientError(e, null);
            if (applied.length) {
                fail.changed = applied;
                fail.partial = true;
            }
            return fail;
        }
    }

    _appliedRoomFields(patch) {
        const room = this._currentRoom();
        if (!room || !patch) return [];
        const out = [];
        if (patch.name !== undefined && room.name === patch.name) out.push('room_name');
        if (patch.description !== undefined && String(room.description == null ? '' : room.description) === patch.description) out.push('room_description');
        if (patch.limit !== undefined && Number(room.limit) === patch.limit) out.push('room_limit');
        if (patch.djMode !== undefined) {
            const hasCur = room.djMode !== undefined || room.dj_mode !== undefined;
            const cur = room.djMode !== undefined ? room.djMode : room.dj_mode;
            if (hasCur && !!cur === patch.djMode) out.push('dj_mode');
        }
        if (patch.knockLimit !== undefined) {
            const hasCur = room.knockLimited !== undefined || room.knockLimit !== undefined || room.knock_limit !== undefined;
            const cur = room.knockLimited !== undefined ? room.knockLimited
                : (room.knockLimit !== undefined ? room.knockLimit : room.knock_limit);
            if (hasCur && !!cur === patch.knockLimit) out.push('knock_limit');
        }
        if (patch.welcomeMessage !== undefined && String(room.welcomeMessage == null ? '' : room.welcomeMessage) === patch.welcomeMessage) {
            out.push('welcome_message');
        }
        if (patch.forbiddenKeyword !== undefined && String(room.forbiddenKeyword == null ? '' : room.forbiddenKeyword) === patch.forbiddenKeyword) {
            out.push('forbidden_keyword');
        }
        return out;
    }

    // ---------------- 踢出 / 封禁 / 解封 / 移交房主 ----------------
    _banCooldownKey(target) {
        return String(target.id || userKey(target.name) || '').toLowerCase();
    }

    _banCooldownActive(key) {
        if (!key || this.banCooldownMs <= 0) return false;
        const last = this._banCooldown.get(key) || 0;
        return !!last && (this._now() - last) < this.banCooldownMs;
    }

    _touchBanCooldown(key) {
        if (!key || this.banCooldownMs <= 0) return;
        this._banCooldown.set(key, this._now());
    }

    async kickMember(targetInput, opts = {}) {
        if (!this._currentRoom()) return this._fail('NOT_IN_ROOM', '不在任何房间里');
        const target = this._targetInfo(targetInput);
        if (!target.id && !target.name) return this._fail('USER_NOT_FOUND', '找不到用户：' + String((opts && opts.raw) || target.raw || ''), { target: this._publicTarget(target) });
        // 白名单只拦截自动路径；房主在面板上明确手动踢出时允许覆盖白名单（白名单条目保留）
        const protect = this._protectReason(target, { allowWhitelist: opts && opts.source === 'ui' });
        if (protect) return this._protectFail(protect, '踢出', target);
        try {
            await this.client.kick(target.id || target.name);
            return this._ok({
                changed: ['kick'],
                target: this._publicTarget(target),
                room: { applied: true, action: 'kick' },
                source: String((opts && opts.source) || '')
            });
        } catch (e) {
            return this._mapClientError(e, target);
        } finally {
            this._notifyChanged();
        }
    }

    async banRoomMember(targetInput, opts = {}) {
        if (!this._currentRoom()) return this._fail('NOT_IN_ROOM', '不在任何房间里');
        const target = this._targetInfo(targetInput);
        if (!target.id && !target.name) return this._fail('USER_NOT_FOUND', '找不到用户：' + String((opts && opts.raw) || target.raw || ''), { target: this._publicTarget(target) });
        const protect = this._protectReason(target);
        if (protect) return this._protectFail(protect, '封禁', target);
        const key = this._banCooldownKey(target);
        if (this._banCooldownActive(key)) {
            return this._fail('COOLDOWN', `封禁冷却中，请稍后再试（同一目标 ${Math.round(this.banCooldownMs / 1000)} 秒内只尝试一次）`, { target: this._publicTarget(target) });
        }
        this._touchBanCooldown(key);
        const callTarget = target.id || target.name;
        try {
            await this.client.ban(callTarget);
            if (this.banlist && target.id && target.name) {
                try { this.banlist.remember(target.id, target.name); } catch { /* 记录 ID↔名字失败不影响封禁结果 */ }
            }
            return this._ok({
                changed: ['ban'],
                target: this._publicTarget(target),
                room: { applied: true, action: 'ban' },
                source: String((opts && opts.source) || '')
            });
        } catch (e) {
            return this._mapClientError(e, target);
        } finally {
            this._notifyChanged();
        }
    }

    async unbanRoomMember(targetInput, opts = {}) {
        if (!this._currentRoom()) return this._fail('NOT_IN_ROOM', '不在任何房间里');
        const target = this._targetInfo(targetInput);
        if (!target.id) {
            return this._fail('ID_NOT_FOUND', `没找到 ${target.name || target.raw || ''} 对应的 ID（只有客户端在线期间进过房/说过话的人才有记录）`, { target: this._publicTarget(target) });
        }
        if (!target.name) {
            return this._fail('NAME_NOT_FOUND', '房间解封需要目标用户名，请用名字解封', { target: this._publicTarget(target) });
        }
        try {
            await this.client.unbanUser(target.id, target.name);
            return this._ok({
                changed: ['unban'],
                target: this._publicTarget(target),
                room: { applied: true, action: 'unban' },
                source: String((opts && opts.source) || '')
            });
        } catch (e) {
            return this._mapClientError(e, target);
        } finally {
            this._notifyChanged();
        }
    }

    async transferHost(targetInput, opts = {}) {
        if (!this._currentRoom()) return this._fail('NOT_IN_ROOM', '不在任何房间里');
        const target = this._targetInfo(targetInput);
        if (!target.id && !target.name) return this._fail('USER_NOT_FOUND', '找不到用户：' + String((opts && opts.raw) || target.raw || ''), { target: this._publicTarget(target) });
        if (!this.isHost()) return this._fail('NOT_HOST', '只有房主才能转让房主');
        if (!target.inRoom && !target.id) return this._fail('USER_NOT_FOUND', `找不到用户：${target.name || target.id}`, { target: this._publicTarget(target) });
        const room = this._currentRoom();
        if (target.id && room && room.host && userKey(room.host.id) === userKey(target.id)) {
            return this._fail('ALREADY_HOST', '目标已经是房主', { target: this._publicTarget(target) });
        }
        try {
            await this.client.handover(target.id || target.name);
            return this._ok({
                changed: ['handover'],
                target: this._publicTarget(target),
                room: { applied: true, action: 'handover' },
                source: String((opts && opts.source) || '')
            });
        } catch (e) {
            return this._mapClientError(e, target);
        }
    }
}

module.exports = {
    RoomActions,
    ROOM_NAME_MAX,
    ROOM_DESC_MAX,
    ROOM_WELCOME_MAX,
    ROOM_LIMIT_MIN,
    ROOM_LIMIT_MAX,
    DEFAULT_BAN_COOLDOWN_MS
};