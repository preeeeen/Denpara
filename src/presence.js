// ======================================================
// src/presence.js —— 成员进出事件去重
//   用「类型:用户」在短时间窗口内去重，避免重复触发欢迎/送别。
// ======================================================
'use strict';

class PresenceDeduper {
    /**
     * @param {number} windowMs 同一用户同一事件的去重窗口
     * @param {number} maxEntries 防止 Map 无限增长
     */
    constructor(windowMs = 20000, maxEntries = 200) {
        this.windowMs = windowMs;
        this.maxEntries = maxEntries;
        this.seen = new Map();
    }

    _key(kind, user) {
        const id = user && user.id ? String(user.id) : '';
        const name = user && user.name ? String(user.name) : '';
        if (!id && !name) return '';
        return `${kind}:${id || name}`;
    }

    isDuplicate(kind, user) {
        const key = this._key(kind, user);
        if (!key) return false;
        const ts = this.seen.get(key);
        return !!ts && Date.now() - ts < this.windowMs;
    }

    mark(kind, user) {
        const key = this._key(kind, user);
        if (!key) return;
        const now = Date.now();
        this.seen.set(key, now);
        if (this.seen.size > this.maxEntries) {
            for (const [k, ts] of this.seen) {
                if (now - ts > this.windowMs * 2) this.seen.delete(k);
            }
        }
    }

    /** 清除某用户某类事件的去重记录（例如离开后重新进房，应允许下一次离开再触发） */
    forget(kind, user) {
        const key = this._key(kind, user);
        if (key) this.seen.delete(key);
    }

    clear() {
        this.seen.clear();
    }
}

module.exports = { PresenceDeduper };
