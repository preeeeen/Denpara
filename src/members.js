// ======================================================
// src/members.js —— 统一成员权限（主人 / 保护 / 点歌 / AI 回复）
//   accounts[].members = [{ name, tripcode, tags: ['master'|'protect'|'music'|'aiReply'] }]
//   · 气泡式成员是结构化数据：名字与 Tripcode 各占一个字段，不解析文本分隔符
//   · 有 Tripcode 的成员只按 Tripcode 认人；没有 Tripcode 的成员按名字完全一致匹配
//   · 「主人」必须绑定 Tripcode，并自动拥有保护 / 点歌 / AI 回复权限
//   · 本模块只做纯函数：规范化、校验、匹配与权限判定；不读写配置或文件
// ======================================================
'use strict';

const MEMBER_TAGS = Object.freeze({
    MASTER: 'master',
    PROTECT: 'protect',
    MUSIC: 'music',
    AI_REPLY: 'aiReply'
});
const MEMBER_TAG_ORDER = Object.freeze([MEMBER_TAGS.MASTER, MEMBER_TAGS.PROTECT, MEMBER_TAGS.MUSIC, MEMBER_TAGS.AI_REPLY]);
const MAX_MEMBERS = 500;

function cleanName(value) {
    return String(value == null ? '' : value).trim();
}

function cleanTripcode(value) {
    return String(value == null ? '' : value).trim().replace(/^#+/, '').trim();
}

function normalizeTagList(raw) {
    const set = new Set();
    if (Array.isArray(raw)) {
        for (const t of raw) {
            const s = String(t == null ? '' : t).trim();
            if (MEMBER_TAG_ORDER.includes(s)) set.add(s);
        }
    }
    return MEMBER_TAG_ORDER.filter(t => set.has(t));
}

/** 合并用的身份键：有 Tripcode 用 Tripcode，否则用名字 */
function memberIdentityKey(name, tripcode) {
    const tc = cleanTripcode(tripcode);
    if (tc) return 'tc:' + tc;
    const nm = cleanName(name);
    return nm ? 'name:' + nm : '';
}

/** 宽容规范化（加载配置 / 迁移 / 展示用）：丢弃坏项、合并同身份条目、主人标签必须有 Tripcode */
function sanitizeMembers(raw) {
    const out = [];
    if (!Array.isArray(raw)) return out;
    const byKey = new Map();
    for (const item of raw) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const name = cleanName(item.name);
        const tripcode = cleanTripcode(item.tripcode);
        if (!name && !tripcode) continue;
        let tags = normalizeTagList(item.tags);
        if (!tripcode) tags = tags.filter(t => t !== MEMBER_TAGS.MASTER);
        const key = memberIdentityKey(name, tripcode);
        if (!key) continue;
        let m = byKey.get(key);
        if (!m) {
            if (out.length >= MAX_MEMBERS) break;
            m = { name, tripcode, tags: [] };
            byKey.set(key, m);
            out.push(m);
        } else {
            if (!m.name && name) m.name = name;
            if (!m.tripcode && tripcode) m.tripcode = tripcode;
        }
        for (const tag of tags) {
            if (!m.tags.includes(tag)) m.tags.push(tag);
        }
    }
    for (const m of out) m.tags = normalizeTagList(m.tags);
    return out;
}

/** 严格校验（/api/members 保存用）：返回 { ok:true, value } 或 { ok:false, error } */
function validateMembers(raw) {
    if (!Array.isArray(raw)) return { ok: false, error: '成员名单格式不正确（应为数组）' };
    if (raw.length > MAX_MEMBERS) return { ok: false, error: '成员名单最多 ' + MAX_MEMBERS + ' 条' };
    const out = [];
    const byKey = new Map();
    for (let i = 0; i < raw.length; i++) {
        const item = raw[i];
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
            return { ok: false, error: '成员第 ' + (i + 1) + ' 条格式不正确' };
        }
        if (item.name !== undefined && typeof item.name !== 'string') {
            return { ok: false, error: '成员第 ' + (i + 1) + ' 条的名字必须为字符串' };
        }
        if (item.tripcode !== undefined && typeof item.tripcode !== 'string') {
            return { ok: false, error: '成员第 ' + (i + 1) + ' 条的 Tripcode 必须为字符串' };
        }
        if (item.tags !== undefined && !Array.isArray(item.tags)) {
            return { ok: false, error: '成员第 ' + (i + 1) + ' 条的权限标签必须为数组' };
        }
        const name = cleanName(item.name);
        const tripcode = cleanTripcode(item.tripcode);
        if (!name && !tripcode) return { ok: false, error: '成员第 ' + (i + 1) + ' 条至少填写名字或 Tripcode' };
        const rawTags = Array.isArray(item.tags) ? item.tags : [];
        for (const t of rawTags) {
            if (typeof t !== 'string' || !MEMBER_TAG_ORDER.includes(t.trim())) {
                return { ok: false, error: '成员第 ' + (i + 1) + ' 条包含未知权限标签' };
            }
        }
        const tags = normalizeTagList(rawTags);
        if (!tags.length) return { ok: false, error: '成员第 ' + (i + 1) + ' 条至少勾选一个权限标签' };
        if (tags.includes(MEMBER_TAGS.MASTER) && !tripcode) {
            return { ok: false, error: '成员第 ' + (i + 1) + ' 条的「主人」标签必须填写 Tripcode' };
        }
        const key = memberIdentityKey(name, tripcode);
        const existing = byKey.get(key);
        if (existing) {
            if (!existing.name && name) existing.name = name;
            if (!existing.tripcode && tripcode) existing.tripcode = tripcode;
            for (const t of tags) {
                if (!existing.tags.includes(t)) existing.tags.push(t);
            }
        } else {
            const m = { name, tripcode, tags: tags.slice() };
            byKey.set(key, m);
            out.push(m);
        }
    }
    for (const m of out) m.tags = normalizeTagList(m.tags);
    return { ok: true, value: out };
}

/** 单条成员是否命中指定权限标签 */
function memberHasTag(member, user, tag) {
    if (!member || !user || !tag) return false;
    const tags = Array.isArray(member.tags) ? member.tags : [];
    if (!tags.includes(tag)) return false;
    const tc = cleanTripcode(member.tripcode);
    if (tc) {
        const userTc = cleanTripcode(user.tripcode);
        return !!userTc && tc === userTc;
    }
    if (tag === MEMBER_TAGS.MASTER) return false;
    const nm = cleanName(member.name);
    const userName = cleanName(user.name);
    return !!(nm && userName && nm === userName);
}

/** 成员列表中是否存在命中该标签的条目 */
function hasMemberTag(members, user, tag) {
    const arr = Array.isArray(members) ? members : [];
    return arr.some(m => memberHasTag(m, user, tag));
}

function isMasterUser(members, user) {
    return hasMemberTag(members, user, MEMBER_TAGS.MASTER);
}

/** 受保护：不会被 bot 踢出 / 封禁 / 被自动安保处理；主人自动受保护 */
function isProtectedUser(members, user) {
    return hasMemberTag(members, user, MEMBER_TAGS.MASTER)
        || hasMemberTag(members, user, MEMBER_TAGS.PROTECT);
}

/** 点歌权限：musicAuthOnly 关闭时所有人可用；开启时仅主人或带「点歌」标签的成员 */
function canUseMusic(members, user, musicAuthOnly) {
    if (musicAuthOnly !== true) return true;
    return hasMemberTag(members, user, MEMBER_TAGS.MASTER)
        || hasMemberTag(members, user, MEMBER_TAGS.MUSIC);
}

/** AI 回复范围：replyOnly 关闭时所有人可回复；开启时仅主人或带「AI 回复」标签的成员 */
function canAiReply(members, user, replyOnly) {
    if (replyOnly !== true) return true;
    return hasMemberTag(members, user, MEMBER_TAGS.MASTER)
        || hasMemberTag(members, user, MEMBER_TAGS.AI_REPLY);
}

/** 从 talk 对象提取身份（tripcode 优先 from.tripcode，旧数据回退 talk.tripcode） */
function userFromTalk(talk) {
    const from = (talk && talk.from) || {};
    return {
        name: String(from.name || ''),
        tripcode: String(from.tripcode || (talk && talk.tripcode) || '')
    };
}

/** 合并两组成员（同身份条目合并标签；结果已规范化） */
function mergeMembers(base, additions) {
    return sanitizeMembers([
        ...(Array.isArray(base) ? base : []),
        ...(Array.isArray(additions) ? additions : [])
    ]);
}

/** 旧配置迁移：保护白名单 + 主人 Tripcode + 指令白名单 + 旧回复名单 → 成员气泡数组 */
function membersFromLegacy(legacy) {
    const src = legacy && typeof legacy === 'object' ? legacy : {};
    const out = [];
    const add = (name, tripcode, tags) => out.push({ name: cleanName(name), tripcode: cleanTripcode(tripcode), tags: tags.slice() });
    for (const e of Array.isArray(src.whitelist) ? src.whitelist : []) {
        if (!e || typeof e !== 'object') continue;
        if (cleanName(e.name) || cleanTripcode(e.tripcode)) add(e.name, e.tripcode, [MEMBER_TAGS.PROTECT, MEMBER_TAGS.AI_REPLY]);
    }
    for (const tc of Array.isArray(src.replyTripcodes) ? src.replyTripcodes : []) {
        if (cleanTripcode(tc)) add('', tc, [MEMBER_TAGS.PROTECT, MEMBER_TAGS.AI_REPLY]);
    }
    for (const nm of Array.isArray(src.replyNames) ? src.replyNames : []) {
        if (cleanName(nm)) add(nm, '', [MEMBER_TAGS.PROTECT, MEMBER_TAGS.AI_REPLY]);
    }
    const masterRaw = String(src.masterTripcode == null ? '' : src.masterTripcode);
    for (const tc of masterRaw.split(',')) {
        if (cleanTripcode(tc)) add('', tc, [MEMBER_TAGS.MASTER]);
    }
    const cw = src.commandWhitelist && typeof src.commandWhitelist === 'object' ? src.commandWhitelist : null;
    if (cw) {
        for (const e of Array.isArray(cw.entries) ? cw.entries : []) {
            if (!e || typeof e !== 'object') continue;
            if (cleanName(e.name) || cleanTripcode(e.tripcode)) add(e.name, e.tripcode, [MEMBER_TAGS.MUSIC]);
        }
    }
    return sanitizeMembers(out);
}

module.exports = {
    MEMBER_TAGS,
    MEMBER_TAG_ORDER,
    MAX_MEMBERS,
    cleanName,
    cleanTripcode,
    sanitizeMembers,
    validateMembers,
    memberHasTag,
    hasMemberTag,
    isMasterUser,
    isProtectedUser,
    canUseMusic,
    canAiReply,
    userFromTalk,
    mergeMembers,
    membersFromLegacy
};
