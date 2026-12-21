// ======================================================
// src/colors.js —— DRRR 头像主色 → 名字颜色
//   同一房间出现相近主色时自动生成可区分的变体，结果按「账号 + 房间」持久化。
// ======================================================
'use strict';

const { loadJSONFile, saveJSONFile } = require('./store');

// DRRR 官方登录页可选头像（含 admin）↔ 主色（取官方头像 SVG 的主色相并调到深色背景可读）
const ICON_BASE_COLORS = {
    setton: '#9aa0aa',
    'setton-2x': '#9aa0aa',
    kanra: '#f5a623',
    'kanra-2x': '#f5a623',
    zaika: '#e8534b',
    'zaika-2x': '#e46a76',
    tanaka: '#5aa9f0',
    'tanaka-2x': '#5aa9f0',
    zawa: '#4caf6e',
    kakka: '#b6a84a',
    eight: '#a55eea',
    gg: '#e86aa6',
    bakyura: '#9ccc65',
    'bakyura-2x': '#9ccc65',
    'junsui-2x': '#c99a6b',
    'san-2x': '#8583e6',
    'kyo-2x': '#4dbdea',
    'sharo-2x': '#7fc4f0',
    'saki-2x': '#f5c84c',
    'kuromu-2x': '#d06be8',
    'gaki-2x': '#5fc27a',
    'ya-2x': '#9aa3b2',
    'rotchi-2x': '#d4e34a',
    admin: '#ff7a8a'
};

// ---------- 颜色工具 ----------
function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

function hexToHsl(hex) {
    let h = String(hex || '').replace('#', '').trim();
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return { h: 260, s: 60, l: 62 };
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const d = max - min;
    let hue = 0;
    if (d) {
        if (max === r) hue = ((g - b) / d) % 6;
        else if (max === g) hue = (b - r) / d + 2;
        else hue = (r - g) / d + 4;
        hue *= 60;
        if (hue < 0) hue += 360;
    }
    const l = (max + min) / 2;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    return { h: hue, s: s * 100, l: l * 100 };
}

function hslToHex(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s = clamp(s, 0, 100) / 100;
    l = clamp(l, 0, 100) / 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    const to = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
    return '#' + to(r) + to(g) + to(b);
}

function hashHue(str) {
    let h = 2166136261;
    for (const ch of String(str || '')) {
        h ^= ch.codePointAt(0);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0) % 360;
}

/** 头像 icon code → 主色 hex；未知 icon 用哈希色相兜底 */
function iconBaseColor(icon) {
    const key = String(icon || '').trim().toLowerCase();
    if (ICON_BASE_COLORS[key]) return ICON_BASE_COLORS[key];
    return hslToHex(hashHue(key || 'default'), 62, 64);
}

// 同色相变体：按序号给出差异（明度/饱和度为主，色相只做很小偏移，保持“同色相”观感）
const VARIANTS = [
    { l: 0, s: 0, h: 0 },
    { l: +13, s: +8, h: +6 },
    { l: -13, s: +10, h: -6 },
    { l: +22, s: -12, h: -10 },
    { l: -20, s: -8, h: +10 },
    { l: +30, s: +4, h: +15 },
    { l: -27, s: +16, h: -15 },
    { l: +9, s: -22, h: +20 },
    { l: -6, s: -20, h: -20 },
    { l: +38, s: -16, h: -4 }
];

/** 同主色的第 idx 位（0 起）使用的名字颜色 */
function variantColor(baseHex, idx) {
    const n = Math.max(0, Number(idx) || 0);
    if (n === 0) return baseHex;
    const base = hexToHsl(baseHex);
    const v = VARIANTS[n % VARIANTS.length];
    const round = Math.floor(n / VARIANTS.length);
    const l = clamp(base.l + v.l + round * (round % 2 ? -6 : 6), 34, 82);
    const s = clamp(base.s + v.s, 30, 96);
    return hslToHex(base.h + v.h, s, l);
}

// ================= 按账号 + 房间保存的颜色分配表 =================
class NameColors {
    /** @param {string} file 绝对路径（data/accounts/<id>/colors.json） */
    constructor(file) {
        this.file = file;
        const raw = loadJSONFile(file, { rooms: {} });
        this.data = raw && typeof raw === 'object' ? raw : { rooms: {} };
        if (!this.data.rooms || typeof this.data.rooms !== 'object') this.data.rooms = {};
        this._dirty = false;
        this._timer = null;
        this._normalizeAll();
    }

    /** 旧数据迁移：颜色改为按「用户名」持久化，并合并同一人不同登录会话的旧 id 条目 */
    _normalizeAll() {
        for (const rid of Object.keys(this.data.rooms || {})) this._normalizeRoom(rid);
    }

    _normalizeRoom(rid) {
        const r0 = this.data.rooms[rid];
        if (!r0 || typeof r0 !== 'object') { delete this.data.rooms[rid]; return; }
        const oldEntries = r0.entries && typeof r0.entries === 'object' ? r0.entries : {};
        const oldOrder = Array.isArray(r0.order) ? r0.order : [];
        const keys = Array.from(new Set([...oldOrder, ...Object.keys(oldEntries)]));
        const order = [];
        const entries = {};
        let changed = false;
        for (const oldKey of keys) {
            const e = oldEntries[oldKey];
            if (!e || typeof e !== 'object') { changed = true; continue; }
            const nm = String(e.name || '').trim();
            const key = nm ? 'name:' + nm.toLowerCase() : oldKey;
            if (key !== oldKey) changed = true;
            const ids = [];
            if (Array.isArray(e.ids)) {
                for (const id of e.ids) {
                    const s = String(id || '').toLowerCase();
                    if (s && !ids.includes(s)) ids.push(s);
                }
            } else if (e.id) {
                const s = String(e.id).toLowerCase();
                if (s && !ids.includes(s)) ids.push(s);
                changed = true;
            }
            if (oldKey.startsWith('id:')) {
                const s = oldKey.slice(3).toLowerCase();
                if (s && !ids.includes(s)) ids.push(s);
            }
            const icon = e.icon || '';
            const base = e.base || iconBaseColor(icon);
            const color = e.color || base;
            if (!entries[key]) {
                order.push(key);
                entries[key] = { icon, name: nm || e.name || '', base, color, ids };
            } else {
                for (const id of ids) {
                    if (!entries[key].ids.includes(id)) entries[key].ids.push(id);
                }
                changed = true;
            }
        }
        if (order.length !== oldOrder.length) changed = true;
        if (changed) {
            r0.order = order;
            r0.entries = entries;
            this._markDirty();
        } else {
            // 仍补全 ids 字段结构（不改变颜色）
            r0.entries = entries;
        }
    }

    _room(roomId) {
        const rid = String(roomId || 'room');
        if (!this.data.rooms[rid] || typeof this.data.rooms[rid] !== 'object') {
            this.data.rooms[rid] = { order: [], entries: {} };
        }
        const r = this.data.rooms[rid];
        if (!Array.isArray(r.order)) r.order = [];
        if (!r.entries || typeof r.entries !== 'object') r.entries = {};
        return r;
    }

    static keyOf(user) {
        if (!user) return '';
        // 以用户名为主键：DRRR 每次重新登录都会换用户 id，用 id 会导致同一个人
        // 重进房间/重启后被分到不同变体颜色；同名时再以 ids 记录历史/当前 id。
        const nm = String(user.name || '').trim().toLowerCase();
        if (nm) return 'name:' + nm;
        if (user.id) return 'id:' + String(user.id).toLowerCase();
        return '';
    }

    _markDirty() {
        this._dirty = true;
        if (this._timer) return;
        this._timer = setTimeout(() => { this.flush(); }, 1500);
        if (this._timer.unref) this._timer.unref();
    }

    flush() {
        // 注意：必须先清掉定时器引用，否则首次落盘后 _markDirty 会误以为已有定时器，
        // 后续新分配的名字颜色就再也不会写盘（重启后颜色丢失/不一致）。
        if (this._timer) { clearTimeout(this._timer); this._timer = null; }
        if (!this._dirty) return;
        if (saveJSONFile(this.file, this.data)) this._dirty = false;
    }

    /**
     * 为房间里的某个用户分配/取得名字颜色（首次出现时按顺序固定下来）
     * @param {string|number} roomId
     * @param {{id?:string,name?:string,icon?:string}} user
     * @returns {string} hex
     */
    assign(roomId, user) {
        const key = NameColors.keyOf(user);
        if (!key) return iconBaseColor(user && user.icon);
        const room = this._room(roomId);
        const icon = String((user && user.icon) || '').trim();
        const base = iconBaseColor(icon);
        const uid = user && user.id ? String(user.id).toLowerCase() : '';
        const existing = room.entries[key];
        if (existing) {
            let dirty = false;
            if (!Array.isArray(existing.ids)) { existing.ids = []; dirty = true; }
            if (uid && !existing.ids.includes(uid)) { existing.ids.push(uid); dirty = true; }
            if (user && user.name && existing.name !== user.name) { existing.name = user.name; dirty = true; }
            // 只有拿到明确的新头像且与旧头像不同才改色；缺 icon 的历史消息不覆盖已有颜色
            if (icon && String(existing.icon || '').toLowerCase() !== icon.toLowerCase()) {
                const sameBase = room.order
                    .filter(k => k !== key && room.entries[k] && room.entries[k].base === base).length;
                existing.icon = icon;
                existing.base = base;
                existing.color = variantColor(base, sameBase);
                dirty = true;
            }
            if (dirty) this._markDirty();
            return existing.color;
        }
        const sameBase = room.order.filter(k => room.entries[k] && room.entries[k].base === base).length;
        const color = variantColor(base, sameBase);
        room.order.push(key);
        room.entries[key] = {
            icon,
            name: (user && user.name) || '',
            base,
            color,
            ids: uid ? [uid] : []
        };
        this._markDirty();
        return color;
    }

    /** 某房间已分配的 { byId, byName } 颜色表 */
    roomColors(roomId) {
        const room = this._room(roomId);
        const byId = {}, byName = {};
        for (const k of room.order) {
            const e = room.entries[k];
            if (!e) continue;
            if (k.startsWith('id:')) byId[k.slice(3)] = e.color;
            if (k.startsWith('name:')) byName[k.slice(5)] = e.color;
            if (e.name) byName[String(e.name).toLowerCase()] = e.color;
            if (Array.isArray(e.ids)) {
                for (const id of e.ids) if (id) byId[String(id).toLowerCase()] = e.color;
            }
        }
        return { byId, byName };
    }
}

module.exports = {
    ICON_BASE_COLORS, iconBaseColor, variantColor, iconColors: ICON_BASE_COLORS,
    hexToHsl, hslToHex, NameColors
};
