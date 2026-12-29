// ======================================================
// src/banlist.js —— 房间黑名单
//   数据存 data/banlist.json；客户端是房主时自动封禁名单内成员。
// ======================================================
'use strict';

const { loadJSON, saveJSON } = require('./store');

const ID_RE = /^[a-f0-9]{32}$/i;
// DRRR 官方管理员（不可踢/封）
const DRRR_ADMINS = ['L/CaT//Hsk', '8MN05FVq2M', 'UNZ/.jERuU'];

function isUserId(v) {
    return ID_RE.test(String(v == null ? '' : v).trim());
}
function nameOf(v) {
    return String(v == null ? '' : v).trim();
}
function nameKey(v) {
    return nameOf(v).toLowerCase();
}

// ================= 名单存储 =================
class BanList {
    /**
     * @param {{file?:string, log?:(line:string)=>void}} [opts]
     */
    constructor(opts = {}) {
        this.file = opts.file || 'banlist.json';
        this.log = typeof opts.log === 'function' ? opts.log : () => { };
        this.names = [];
        this.ids = [];
        this.known = {};   // id → 名字（封禁时记下，方便人走了以后按名字找回 ID）
        this.reload();
    }

    reload() {
        const raw = loadJSON(this.file, {});
        let names = [], ids = [];
        if (Array.isArray(raw)) {
            names = raw;
        } else if (raw && typeof raw === 'object') {
            if (Array.isArray(raw.names)) names = names.concat(raw.names);
            if (Array.isArray(raw.ids)) ids = ids.concat(raw.ids);
            // 兼容旧格式 { list: [...] }（全部当名字/ID 自动识别）
            if (Array.isArray(raw.list)) names = names.concat(raw.list);
        }
        this.names = [];
        this.ids = [];
        this.known = {};
        for (const n of names) this._push(n);
        for (const id of ids) this._push(id);
        if (raw && typeof raw === 'object' && raw.known && typeof raw.known === 'object') {
            for (const [id, name] of Object.entries(raw.known)) {
                if (isUserId(id) && nameOf(name)) this.known[id.toLowerCase()] = nameOf(name);
            }
        }
        return this;
    }

    save() {
        try {
            return saveJSON(this.file, { names: this.names, ids: this.ids, known: this.known });
        } catch (e) {
            this.log('⚠️ 黑名单保存失败：' + e.message);
            return false;
        }
    }

    /** 记住 id ↔ 名字（封禁时调用；最多保留最近 500 条） */
    remember(id, name) {
        const key = nameOf(id).toLowerCase();
        const n = nameOf(name);
        if (!isUserId(key) || !n) return false;
        if (this.known[key] === n) return false;
        this.known[key] = n;
        const keys = Object.keys(this.known);
        if (keys.length > 500) {
            for (const k of keys.slice(0, keys.length - 500)) delete this.known[k];
        }
        this.save();
        return true;
    }

    findNameById(id) {
        const key = nameOf(id).toLowerCase();
        return (key && this.known[key]) || '';
    }

    findIdByName(name) {
        const key = nameKey(name);
        if (!key) return '';
        for (const [id, n] of Object.entries(this.known)) {
            if (nameKey(n) === key) return id;
        }
        return '';
    }

    /** 内部：加入一条（自动识别 32 位 ID），不落盘 */
    _push(value) {
        const v = nameOf(value);
        if (!v) return false;
        if (isUserId(v)) {
            const id = v.toLowerCase();
            if (this.ids.includes(id)) return false;
            this.ids.push(id);
            return true;
        }
        const key = nameKey(v);
        if (this.names.some(x => nameKey(x) === key)) return false;
        this.names.push(v);
        return true;
    }

    /**
     * 加入名单（名字或 32 位 ID）
     * @returns {{ok:boolean, kind:'name'|'id'|'', value:string, reason?:string}}
     */
    add(value) {
        const v = nameOf(value);
        if (!v) return { ok: false, kind: '', value: v, reason: '内容为空' };
        const kind = isUserId(v) ? 'id' : 'name';
        const added = this._push(v);
        if (added) this.save();
        return {
            ok: added,
            kind,
            value: kind === 'id' ? v.toLowerCase() : v,
            reason: added ? '' : '已在名单中'
        };
    }

    /**
     * 把一名用户加入黑名单：名字与已知的 32 位 ID 可以一起写入。
     * 名字用于展示/按名字兜底，ID 用于对方改名重进后仍能命中。
     * @param {{id?:string, name?:string}} [user]
     * @returns {{ok:boolean, added:number, idAdded:boolean, nameAdded:boolean, id:string, name:string, reason?:string}}
     */
    addUser(user = {}) {
        const rawId = nameOf(user && user.id);
        const name = nameOf(user && user.name);
        const id = rawId ? rawId.toLowerCase() : '';
        if (rawId && !isUserId(rawId)) {
            return { ok: false, added: 0, idAdded: false, nameAdded: false, id: rawId, name, reason: '用户 ID 需为 32 位十六进制' };
        }
        if (!id && !name) {
            return { ok: false, added: 0, idAdded: false, nameAdded: false, id, name, reason: '内容为空' };
        }
        let nameAdded = false, idAdded = false;
        if (name) nameAdded = this.add(name).ok;
        if (id) idAdded = this.add(id).ok;
        if (id && name) this.remember(id, name);
        return {
            ok: true,
            added: (nameAdded ? 1 : 0) + (idAdded ? 1 : 0),
            idAdded,
            nameAdded,
            id,
            name
        };
    }

    /**
     * 把一名用户移出黑名单：名字与已知 32 位 ID 可以一起移除。
     * @param {{id?:string, name?:string}} [user]
     * @returns {{ok:boolean, removed:number, idRemoved:boolean, nameRemoved:boolean, id:string, name:string, reason?:string}}
     */
    removeUser(user = {}) {
        const rawId = nameOf(user && user.id);
        const name = nameOf(user && user.name);
        const id = rawId ? rawId.toLowerCase() : '';
        if (rawId && !isUserId(rawId)) {
            return { ok: false, removed: 0, idRemoved: false, nameRemoved: false, id: rawId, name, reason: '用户 ID 需为 32 位十六进制' };
        }
        if (!id && !name) {
            return { ok: false, removed: 0, idRemoved: false, nameRemoved: false, id, name, reason: '内容为空' };
        }
        let nameRemoved = false, idRemoved = false;
        if (name) nameRemoved = this.remove(name).ok;
        if (id) idRemoved = this.remove(id).ok;
        return {
            ok: true,
            removed: (nameRemoved ? 1 : 0) + (idRemoved ? 1 : 0),
            idRemoved,
            nameRemoved,
            id,
            name
        };
    }

    /** 从名单移除（名字或 32 位 ID） */
    remove(value) {
        const v = nameOf(value);
        if (!v) return { ok: false, kind: '', value: v };
        if (isUserId(v)) {
            const id = v.toLowerCase();
            const i = this.ids.indexOf(id);
            if (i < 0) return { ok: false, kind: 'id', value: id, reason: '不在名单中' };
            this.ids.splice(i, 1);
            this.save();
            return { ok: true, kind: 'id', value: id };
        }
        const i = this.names.findIndex(x => nameKey(x) === nameKey(v));
        if (i < 0) return { ok: false, kind: 'name', value: v, reason: '不在名单中' };
        const [removed] = this.names.splice(i, 1);
        this.save();
        return { ok: true, kind: 'name', value: removed };
    }

    /** 判断一个房间成员是否在名单里 */
    has(user) {
        if (!user) return { hit: false };
        const id = nameOf(user.id).toLowerCase();
        if (id && this.ids.includes(id)) return { hit: true, by: 'id' };
        const key = nameKey(user.name);
        if (key && this.names.some(x => nameKey(x) === key)) return { hit: true, by: 'name' };
        return { hit: false };
    }

    /** 面板文本域内容（每行一个） */
    lines() {
        return [...this.names, ...this.ids];
    }

    /** 面板保存：整段文本（每行一个名字或 ID，# 开头忽略） */
    setFromLines(text) {
        const names = [], ids = [];
        const seenNames = new Set(), seenIds = new Set();
        for (const raw of String(text == null ? '' : text).split(/\r?\n/)) {
            const v = nameOf(raw);
            if (!v || v.startsWith('#')) continue;
            if (isUserId(v)) {
                const id = v.toLowerCase();
                if (!seenIds.has(id)) { seenIds.add(id); ids.push(id); }
            } else {
                const k = nameKey(v);
                if (!seenNames.has(k)) { seenNames.add(k); names.push(v); }
            }
        }
        this.names = names;
        this.ids = ids;
        this.save();
        return this.snapshot();
    }

    snapshot() {
        return {
            names: [...this.names],
            ids: [...this.ids],
            lines: this.lines(),
            count: this.names.length + this.ids.length
        };
    }

    get size() { return this.names.length + this.ids.length; }
}

// ================= 封禁执行 =================
/**
 * 白名单匹配规则：
 *   · 有 tripcode：主要校验 tripcode（名字变化也仍受保护）
 *   · 无 tripcode：只校验名字（完全一致）
 */
function whitelistMatches(entry, user) {
    if (!entry || !user) return false;
    const tc = String(entry.tripcode || '').trim();
    const nm = String(entry.name || '').trim();
    if (!tc && !nm) return false;
    if (tc) return String(user.tripcode || '') === tc;
    return String(user.name || '') === nm;
}

/** 用户是否命中白名单（entries 为 [{ name, tripcode }] 数组） */
function isWhitelisted(entries, user) {
    const arr = Array.isArray(entries) ? entries : [];
    if (!arr.length || !user) return false;
    return arr.some(e => whitelistMatches(e, user));
}

class BanEnforcer {
    /**
     * @param {object} opts
     * @param {import('./drrr').DrrrClient} opts.client
     * @param {BanList} opts.list
     * @param {(line:string)=>void} [opts.log]
     * @param {(user:object)=>boolean} [opts.isWhitelisted] 实时保护判定（统一成员权限）
     * @param {Array<{name:string, tripcode?:string}>} [opts.whitelist]
     * @param {import('./room-actions').RoomActions} [opts.roomActions] 房间管理动作唯一执行层
     */
    constructor(opts = {}) {
        this.client = opts.client;
        this.list = opts.list;
        this.log = typeof opts.log === 'function' ? opts.log : () => { };
        this.whitelist = Array.isArray(opts.whitelist) ? opts.whitelist : [];
        this._isWhitelisted = typeof opts.isWhitelisted === 'function'
            ? opts.isWhitelisted
            : (user) => isWhitelisted(this.whitelist, user);
        this.roomActions = opts.roomActions || null;
        this._busy = false;
        this._pending = false;
    }

    /** 用户是否在白名单内 */
    isWhitelisted(user) {
        return !!this._isWhitelisted(user);
    }

    /** bot 当前是否是房主（只有房主才能封人） */
    isHost(room) {
        const r = room || this.client.room;
        const me = this.client.profile && this.client.profile.id;
        return !!(r && me && r.host && r.host.id === me);
    }

    /** 房间里命中名单的成员（排除自己与官方管理员） */
    hits(room) {
        const r = room || this.client.room;
        if (!r) return [];
        const me = this.client.profile && this.client.profile.id;
        return (r.users || []).filter(u => {
            if (!u || !u.id || u.id === me) return false;
            if (u.tripcode && DRRR_ADMINS.includes(u.tripcode)) return false;
            if (this.isWhitelisted(u)) return false;   // 白名单内的人不封
            return this.list.has(u).hit;
        });
    }

    /** 在房间里按名字/ID 找成员 */
    findUser(value) {
        const room = this.client.room;
        const users = (room && room.users) || [];
        const v = nameOf(value);
        if (!v) return null;
        if (isUserId(v)) {
            const id = v.toLowerCase();
            return users.find(u => nameOf(u.id).toLowerCase() === id) || null;
        }
        const key = nameKey(v);
        return users.find(u => nameKey(u.name) === key) || null;
    }

    /**
     * 扫描当前房间并封掉名单内的人（不是房主时直接跳过）
     * 串行执行：上一次没跑完时只记一个「再扫一次」标记
     */
    async scan(room) {
        if (this._busy) { this._pending = true; return; }
        const r = room || this.client.room;
        if (!this.isHost(r)) return;
        const targets = this.hits(r);
        if (!targets.length) return;

        this._busy = true;
        try {
            for (const u of targets) {
                if (!this.isHost()) break;   // 中途丢了房主就别再发指令了
                await this.banUser(u, '黑名单');
            }
        } finally {
            this._busy = false;
            if (this._pending) {
                this._pending = false;
                setTimeout(() => { this.scan().catch(() => { }); }, 1500);
            }
        }
    }

    /**
     * 封一个人（用户对象或 32 位 ID；传名字需要客户端在房间里能查到）
     * @returns {Promise<boolean>} 是否成功发出封禁
     */
    async banUser(userOrId, reason) {
        const user = userOrId && typeof userOrId === 'object'
            ? userOrId
            : { id: isUserId(userOrId) ? String(userOrId).toLowerCase() : '', name: nameOf(userOrId) };
        const id = nameOf(user.id);
        const name = nameOf(user.name);
        const key = id || nameKey(name);
        if (!key) return false;
        if (!this.roomActions) return false;
        const label = name || id;
        const r = await this.roomActions.banRoomMember(userOrId, {
            source: 'enforcer',
            reason: reason || ''
        });
        if (r && r.ok) {
            this.log(`⛔ 已封禁黑名单用户：${label}${reason ? `（${reason}）` : ''}`);
            return true;
        }
        if (r && r.code === 'WHITELISTED') this.log(`🛡 跳过封禁：${label} 在白名单内`);
        else if (r && r.code === 'ADMIN_PROTECTED') this.log(`🛡 跳过封禁：${label} 是官方管理员`);
        else if (r && r.code === 'COOLDOWN') return false;
        else this.log(`❌ 封禁 ${label} 失败：${(r && r.error) || '未知错误'}`);
        return false;
    }
}

module.exports = { BanList, BanEnforcer, DRRR_ADMINS, isUserId, whitelistMatches, isWhitelisted };