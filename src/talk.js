// ======================================================
// src/talk.js —— DRRR talk 规范化（纯函数）
//   将 /me、系统播报、音乐分享等整理为可读文本。
// ======================================================
'use strict';

function nameOf(v) {
    if (!v) return '';
    if (typeof v === 'string') return v.trim();
    if (typeof v === 'object') return String(v.name || v.nickname || '').trim();
    return '';
}

/**
 * 把 DRRR 用户引用整理成固定结构。
 * 服务器在 roll 的 to / kick·ban·unban 的 to 里可能给完整用户对象（带 id、icon、tripcode、device），
 * 也可能只给名字字符串；这里统一保留下来，供“点击系统消息里的名字看 Tripcode”使用。
 */
function normalizeUserRef(v) {
    if (!v) return null;
    if (typeof v === 'string') {
        const name = v.trim();
        return name ? { id: '', name, icon: '', tripcode: '', device: '' } : null;
    }
    if (typeof v !== 'object') return null;
    const name = nameOf(v);
    const id = String(v.id || '').trim();
    if (!name && !id && !v.tripcode) return null;
    return {
        id,
        name,
        icon: String(v.icon || '').trim(),
        tripcode: String(v.tripcode || v.tc || '').trim(),
        device: String(v.device || '').trim()
    };
}

// 官方前端认可的全部聊天原生命令（前缀支持 /、全角 ／、顿号 、）。
// 只匹配 DRRR 自身指令；像 /点播、/房名 这类本客户端自己的中文指令仍按普通消息/指令处理。
const DRRR_COMMAND_RE = /^(\/|／|、)(mc|me|milkcookies|roll|leave|share|skip|start|stop|clear|next|add|shuffle)(?![A-Za-z])([\s\S]*)$/;

/**
 * 解析 DRRR 原生命令。
 * @returns {null | { raw:string, prefix:string, name:string, kind:string, rest:string, action:string }}
 *   kind: 'me'（/me /mc /milkcookies 的别名统一为 me）| 'roll' | 'leave' | 'share' | 其他游戏房指令名
 */
function parseDrrrCommand(text) {
    const raw = String(text == null ? '' : text);
    const m = DRRR_COMMAND_RE.exec(raw);
    if (!m) return null;
    const prefix = m[1];
    const name = m[2];
    const rest = m[3];
    const kind = (name === 'mc' || name === 'me' || name === 'milkcookies') ? 'me' : name;
    return {
        raw,
        prefix,
        name,
        kind,
        rest,
        // /me、/mc、/milkcookies 的动作正文（去掉开头的空白）
        action: kind === 'me' ? rest.replace(/^\s+/, '') : ''
    };
}

/** 聊天里的 @ 提及；系统伪发送者不加 @ */
function mentionOf(name) {
    const n = String(name || '').trim();
    if (!n || n === '系统' || n === '?' || n === '有人') return '';
    return '@' + n;
}

/** 从 DRRR 的 music 对象里取歌手（兼容字符串 / 数组 / 对象） */
function musicArtistText(music) {
    if (!music || typeof music === 'string') return '';
    const raw = music.artists ?? music.artist ?? music.ar;
    if (Array.isArray(raw)) {
        return raw.map(a => (typeof a === 'string' ? a : ((a && (a.name || a.nickname)) || ''))).filter(Boolean).join(' / ');
    }
    if (raw && typeof raw === 'object') return String(raw.name || raw.nickname || '').trim();
    return String(raw || '').trim();
}

/** 歌曲显示名：歌名 - 歌手；名称里已包含歌手时不重复追加 */
function musicDisplayLabel(music) {
    if (!music) return '';
    if (typeof music === 'string') return music.trim();
    const name = String(music.name || music.song || music.title || '').trim();
    const artist = musicArtistText(music);
    if (!name) return artist;
    if (!artist || name.includes(artist)) return name;
    return `${name} - ${artist}`;
}

function playlistNameOf(playlist) {
    if (!playlist) return '';
    if (typeof playlist === 'string') return playlist.trim();
    return String(playlist.name || playlist.title || '').trim();
}

/** 去掉 URL 末尾误吞的标点/右括号 */
function trimUrlTail(raw) {
    let url = String(raw == null ? '' : raw);
    const trailingPunct = '.,!?;:，。！？、；：';
    const closingBrackets = '）】》」』”’';
    let guard = 0;
    while (url.length && guard++ < 200) {
        const last = url[url.length - 1];
        if (trailingPunct.includes(last) || closingBrackets.includes(last)) { url = url.slice(0, -1); continue; }
        if (last === ')' && (url.match(/\(/g) || []).length < (url.match(/\)/g) || []).length) { url = url.slice(0, -1); continue; }
        if (last === ']' && (url.match(/\[/g) || []).length < (url.match(/\]/g) || []).length) { url = url.slice(0, -1); continue; }
        if (last === '}' && (url.match(/\{/g) || []).length < (url.match(/\}/g) || []).length) { url = url.slice(0, -1); continue; }
        if (last === '>') {
            const lt = url.lastIndexOf('<');
            if (lt > url.lastIndexOf('http') && lt > url.lastIndexOf('www.')) { url = url.slice(0, -1); continue; }
        }
        break;
    }
    return url.trim();
}

const IMAGE_EXTS = /\.(?:png|jpe?g|gif|webp|bmp|avif|svg|jfif|heic)$/i;
const IMAGE_TYPES = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif', 'svg', 'jfif', 'heic'];

/** 判断 URL 是否指向图片（与前端 appendChatText 的识别规则保持一致） */
function isImageUrl(rawUrl) {
    const s = String(rawUrl == null ? '' : rawUrl).trim();
    if (!s) return false;
    try {
        const normalized = /^[a-z][a-z0-9+.-]*:\/\//i.test(s)
            ? s
            : (/^\/\//.test(s) ? 'https:' + s : 'https://' + s);
        const u = new URL(normalized);
        if (IMAGE_EXTS.test(u.pathname)) return true;
        if (/mmbiz_(?:gif|jpg|jpeg|png|webp)/i.test(u.pathname)) return true;
        for (const key of ['format', 'wx_fmt', 'fm', 'type', 'ext']) {
            const val = (u.searchParams.get(key) || '').toLowerCase().replace(/^image\//, '');
            if (IMAGE_TYPES.includes(val)) return true;
        }
        return false;
    } catch {
        return /\.(?:png|jpe?g|gif|webp|bmp|avif|svg|jfif|heic)(?:[?#]|$)/i.test(s);
    }
}

const URL_RE = /(https?:\/\/[A-Za-z0-9\-._~:/?#\[\]@!$&()*+,;=%\p{L}\p{N}\p{M}]+|www\.[A-Za-z0-9\-._~:/?#\[\]@!$&()*+,;=%\p{L}\p{N}\p{M}]+)/giu;

/** 从一段文本里找出第一个图片链接（用于把直接发送的图片链接转为 DRRR 附件 url 字段） */
function extractImageUrl(text) {
    const s = String(text == null ? '' : text);
    const re = new RegExp(URL_RE.source, 'giu');
    let m;
    while ((m = re.exec(s))) {
        let url = trimUrlTail(m[0]);
        if (!url) continue;
        if (/^www\./i.test(url)) url = 'https://' + url;
        else if (/^\/\//.test(url)) url = 'https:' + url;
        if (isImageUrl(url)) return url;
    }
    return '';
}

/** 统一处理 talk.url / 消息附件地址（兼容协议相对与站内相对地址） */
function normalizeAttachmentUrl(raw) {
    let s = '';
    if (typeof raw === 'string') s = raw.trim();
    else if (raw && typeof raw === 'object' && typeof raw.url === 'string') s = raw.url.trim();
    if (!s) return '';
    if (/^\/\//.test(s)) s = 'https:' + s;
    else if (/^\/(?!\/)/.test(s)) s = 'https://drrr.com' + s;
    return s;
}

/**
 * 从消息正文里找出被 @ 的房间成员 ID（供 DRRR 的 mention 字段使用）。
 * 官方前端提交时会把选中的成员 id 按“名字确实出现在正文里”过滤后放进 mention；
 * 这里直接按正文推导，手动输入 @名字 和候选栏选择都能生效。
 * 名字后面要求是空白 / 标点 / 结尾，避免 @Ann 误命中 @Anna。
 */
function findMentionIds(text, users) {
    const s = String(text == null ? '' : text);
    const out = [];
    if (!s || !Array.isArray(users)) return out;
    for (const u of users) {
        if (!u || !u.id || !u.name) continue;
        const name = String(u.name).trim();
        if (!name) continue;
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp('(^|[^A-Za-z0-9_])@' + escaped + '(?=$|\\s|[，。！？、,.!?;:：；~～…])');
        if (re.test(s) && !out.includes(String(u.id))) out.push(String(u.id));
    }
    return out;
}

/** 音乐 / 播放队列类事件：优先用附加的 music / playlist 对象拼出真实内容 */
function musicEventText(type, ctx) {
    const label = ctx.musicLabel !== undefined ? ctx.musicLabel : musicDisplayLabel(ctx.music);
    const plName = ctx.playlistName !== undefined ? ctx.playlistName : playlistNameOf(ctx.playlist);
    const actor = nameOf(ctx.from);
    const actorAt = mentionOf(actor) || '有人';
    if (type === 'music') {
        if (!label && !plName) return '';
        return `${actorAt} 分享了${label ? `「${label}」` : '歌曲'}${plName ? `（来自「${plName}」）` : ''}`;
    }
    if (type === 'playlist-add') {
        if (!label && !plName) return '';
        return `${actorAt} 把${label ? `「${label}」` : '歌曲'}加入了${plName ? `「${plName}」` : ''}播放队列`;
    }
    if (type === 'playlist') {
        if (!label && !plName) return '';
        return `${actorAt} 分享了歌单「${plName || label}」`;
    }
    return '';
}

/** room-profile 可能出现嵌套 profile/room 或平铺字段；合并为同一份房间资料用于展示 */
function roomProfileFields(t) {
    if (!t || typeof t !== 'object') return null;
    if (t.profile && typeof t.profile === 'object') return { ...t, ...t.profile };
    if (t.room && typeof t.room === 'object') return { ...t, ...t.room };
    return t;
}

/** room-profile 的可读摘要（房名/简介/人数上限/房主；无字段时返回空串） */
function roomProfileSummary(p) {
    if (!p || typeof p !== 'object') return '';
    const parts = [];
    const name = typeof p.name === 'string' ? p.name.trim() : '';
    if (name) parts.push(`房名「${name}」`);
    const desc = p.description !== undefined && p.description !== null ? String(p.description).trim() : '';
    if (desc) parts.push(`简介：${desc}`);
    if (p.limit !== undefined && p.limit !== null && Number.isFinite(Number(p.limit))) parts.push(`人数上限 ${Number(p.limit)}`);
    const host = p.host && typeof p.host === 'object' ? nameOf(p.host) : '';
    if (host) parts.push(`房主 ${host}`);
    return parts.join('；');
}

/** 事件/系统/分享模板 → 中文可读文本（不用于普通聊天的 message） */
function localizeEventText(raw, ctx = {}) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s) return '';
    const type = String(ctx.type || '');
    const actor = nameOf(ctx.from);
    const actorIsSystem = !actor || actor === '系统' || actor === '?';
    const actorText = actorIsSystem ? '有人' : actor;
    const actorAt = actorIsSystem ? '有人' : (mentionOf(actor) || actor);
    const rawTarget = nameOf(ctx.target);
    const target = rawTarget && rawTarget !== '系统' && rawTarget !== '?' ? rawTarget : '';
    const label = ctx.musicLabel !== undefined ? ctx.musicLabel : musicDisplayLabel(ctx.music);
    const plName = ctx.playlistName !== undefined ? ctx.playlistName : playlistNameOf(ctx.playlist);
    const desc = String(ctx.description || '').trim();
    const who = target || (!actorIsSystem ? actor : '') || '有人';
    const whoAt = who === '有人' ? '有人' : '@' + who;

    switch (s) {
        case 'Someone is knocking the door.':
            return '🚪 有人 在敲门';
        case '{1} logged in.':
            return `👉 ${actorText} 加入了房间`;
        case '{1} logged out.':
            return `👈 ${actorText} 离开了房间`;
        case '{1} timeout.':
            return `⏱️ ${actorText} 连接超时`;
        case '{1} lost the connection.':
            return `⏱️ ${who} 掉线了`;
        case '{1} is a new host.':
            return `👑 ${actorText} 成为了新房主`;
        case '{1} set the room topic: {2}':
            return `📝 ${actorAt} 修改了房间主题${desc ? '：' + desc : ''}`;
        case '{1} has rolled @{2}':
            return `🎲 ${actorAt} 掷出了 @${target || '有人'}`;
        case '{1} was kicked.':
            return `👢 ${whoAt} 被踢出了房间`;
        case '{1} was banned.':
            return `⛔ ${whoAt} 被封禁`;
        case '{1} was unbanned.':
            return `✅ ${whoAt} 被解封`;
        case 'Banned {1}.':
            return target ? `⛔ @${target} 被封禁` : '⛔ 封禁了一名成员';
        case 'Unbanned @{1}.':
            return target ? `✅ @${target} 被解封` : '✅ 解封了一名成员';
        case '{1} shared {2}':
            return `${actorAt} 分享了${label ? `「${label}」` : '歌曲'}`;
        case '{1} shared {2} from {3}':
            return `${actorAt} 分享了${label ? `「${label}」` : '歌曲'}${plName ? `（来自「${plName}」）` : ''}`;
        case '{1} added {2} to {3}':
            return `${actorAt} 把${label ? `「${label}」` : '歌曲'}加入了${plName ? `「${plName}」` : ''}播放队列`;
        case 'Song from play queue is missing information.':
            return '⚠️ 播放队列中的歌曲缺少信息';
        case 'Queue Stopped. /skip to continue.':
            return '⏹️ 播放队列已停止（发送 /skip 继续）';
        case 'Playlist finished':
            return '🎵 播放列表已结束';
        case 'Skipped to next song.':
            return '⏭️ 已跳到下一首歌';
        default:
            break;
    }

    // 未知但带 {1}/{2} 占位符的系统模板：绝不把原始占位符留给用户
    if (/\{\d+\}/.test(s)) {
        const args = [actorAt, target || label || desc || '…', plName || '…'];
        return s.replace(/\{(\d+)\}/g, (m, n) => {
            const v = args[Number(n) - 1];
            return v != null && String(v).trim() ? String(v) : '…';
        });
    }
    return s;
}

/** 根据 talk / 日志字段生成最终展示文本 */
function buildDisplayMessage(input = {}) {
    const type = String(input.type || 'message');
    const from = input.from || null;
    const text = input.text == null ? '' : String(input.text);
    const url = normalizeAttachmentUrl(input.url);
    const music = input.music || null;
    const playlist = input.playlist || null;
    const desc = String(input.description || '').trim();

    if (input.systemMe) return '';

    // DRRR 原生房主打招呼：room_state.welcome {id, content} 没有发送者，按系统提示展示；
    // 已本地化的聊天记录再次格式化时不重复加前缀。
    if (type === 'welcome') {
        const content = String(input.content !== undefined && input.content !== null ? input.content : text).trim();
        if (!content) return '';
        return content.startsWith('👋 房主打招呼：') ? content : '👋 房主打招呼：' + content;
    }

    if (type === 'message' || type === 'me') {
        let base = text;
        if (url && !base.includes(url)) base = base ? base + ' ' + url : url;
        return base;
    }

    if (type === 'music' || type === 'playlist-add' || type === 'playlist') {
        const special = musicEventText(type, {
            from, music, playlist,
            musicLabel: input.musicLabel,
            playlistName: input.playlistName
        });
        if (special) return special;
    }

    // 房间修改事件：服务器有时只给空正文/占位类型（room-profile 甚至没有发送者），
    // 统一生成可读文案，保证房主自己也能在聊天记录里读到修改内容。
    const localized = localizeEventText(text, {
        type, from,
        target: input.target,
        description: input.description,
        music, playlist,
        musicLabel: input.musicLabel,
        playlistName: input.playlistName
    });
    if (type === 'new-description') {
        if (localized && !/^(?:new-description|\[new-description\])$/i.test(localized.trim())) return localized;
        const name = nameOf(from);
        const who = !name || name === '系统' || name === '?' ? '有人' : (mentionOf(name) || name);
        return `📝 ${who} 修改了房间主题${desc ? '：' + desc : ''}`;
    }
    if (type === 'room-profile') {
        const summary = roomProfileSummary(input.profile);
        if (summary) return `📝 房间资料已更新：${summary}`;
        if (localized && !/^(?:room-profile|\[room-profile\])$/i.test(localized.trim())) return localized;
        return '📝 房间资料已更新';
    }

    return localizeEventText(text, {
        type, from,
        target: input.target,
        description: input.description,
        music, playlist,
        musicLabel: input.musicLabel,
        playlistName: input.playlistName
    });
}

function targetNameFromTalk(t, type, from) {
    const fromName = nameOf(from);
    const candidates = [];
    if (typeof t.to === 'string') candidates.push(t.to);
    else if (t.to && typeof t.to === 'object') candidates.push(nameOf(t.to));
    if (t.target) candidates.push(nameOf(t.target));
    if (t.user) {
        const un = nameOf(t.user);
        if (un && (un !== fromName || type === 'roll' || type === 'ban' || type === 'unban' || type === 'kick')) {
            candidates.push(un);
        }
    }
    return candidates.map(s => String(s || '').trim()).find(Boolean) || '';
}

function descriptionFromTalk(t) {
    return String(
        (t && t.description) ??
        (t && t.room && t.room.description) ??
        (t && t.profile && t.profile.description) ??
        ''
    ).trim();
}

/**
 * @param {object} t 原始 talk（来自 HTTP 快照或 WebSocket）
 * @param {string} [myId] 当前登录用户 id，用于标记 self
 */
function normalizeTalk(t, myId) {
    t = t || {};
    const rawFrom = t.from || t.user || null;
    const from = rawFrom && typeof rawFrom === 'object'
        ? rawFrom
        : (rawFrom ? { name: String(rawFrom) } : null);
    let toName = '';
    if (t.to) toName = typeof t.to === 'object' ? (t.to.name || '') : String(t.to);
    // DRRR 的 talk.time 是秒级浮点（如 1794565670.978332），统一转成毫秒时间戳
    const rawTime = Number(t.time);
    const type = t.type || 'message';
    // /me 的正文在 content 字段，message 只是 "{1} {2}" 模板；
    // 系统播报也可能复用 me 类型但没有 content，这类不需要 AI 回复。
    const rawContent = typeof t.content === 'string' ? t.content : '';
    const rawMessage = String(t.message ?? t.msg ?? '');
    let text = String(t.message ?? t.msg ?? t.content ?? '');
    let systemMe = false;
    if (type === 'me') {
        if (rawContent.trim()) {
            text = rawContent;
        } else if (/^\s*\{\d+\}/.test(text)) {
            systemMe = true;
            text = '';
        }
    }
    // drrr 会把消息附件（图片/链接）的 URL 单独放在 talk.url，message 只留正文
    const url = (type === 'message' || type === 'me') ? normalizeAttachmentUrl(t.url) : '';
    const music = (t.music && typeof t.music === 'object') ? t.music : (typeof t.music === 'string' ? t.music : null);
    const playlist = t.playlist || null;
    const target = targetNameFromTalk(t, type, from);
    const description = descriptionFromTalk(t);
    const profile = type === 'room-profile' ? roomProfileFields(t) : null;
    // 保留服务器给的完整目标用户（roll 被掷中者 / kick·ban·unban 被操作者 / 私聊对象）。
    // 之前这里只留了名字字符串，导致踢人、/roll 等事件无法在历史里查看到对方的 Tripcode。
    const toUser = normalizeUserRef(t.to);

    let display = '';
    if (systemMe) {
        display = '';
    } else if (type === 'message' || type === 'me') {
        display = text;
        if (url && !display.includes(url)) display = display ? display + ' ' + url : url;
    } else {
        display = buildDisplayMessage({ type, from, text, content: rawContent, target, description, music, playlist, profile });
        if (!display && rawMessage) {
            display = buildDisplayMessage({ type, from, text: rawMessage, content: rawContent, target, description, music, playlist, profile });
        }
    }

    const device = String(
        (from && from.device) || (t.user && t.user.device) || t.device || ''
    ).trim();
    return {
        id: t.id ? String(t.id) : '',
        type,
        message: display,
        rawMessage,
        content: rawContent,
        systemMe,
        url,
        music: music || null,
        playlist: playlist || null,
        from: from ? {
            id: from.id || '',
            name: from.name || '',
            icon: from.icon || '',
            tripcode: from.tripcode || t.tc || '',
            device
        } : null,
        to: toName,
        toName,
        toUser,
        secret: !!t.secret,
        loudness: t.loudness,
        device,
        tripcode: (from && from.tripcode) || t.tc || '',
        time: Number.isFinite(rawTime) && rawTime > 0
            ? Math.round(rawTime < 1e12 ? rawTime * 1000 : rawTime)
            : Date.now(),
        // 供 AI/日志使用的秒级时间（与原始 time 一致）
        rawTime: Number.isFinite(rawTime) && rawTime > 0 ? rawTime : Date.now() / 1000,
        intervals: Array.isArray(t.intervals) ? t.intervals.slice() : undefined,
        self: !!(from && myId && (from.id === myId || (from.name && t.__myName && from.name === t.__myName)))
    };
}

/** 从聊天记录条目里取出原始 message（兼容只有 content 的旧日志） */
function rawLogMessage(l) {
    if (!l) return '';
    if (l.message !== undefined && l.message !== null) return String(l.message);
    const c = String(l.content || '');
    const m = c.match(/^\[[^\]]*\]\s*[^:：]*[:：]\s?([\s\S]*)$/);
    return m ? m[1] : c;
}

/** 旧聊天记录里的英文模板 / 音乐分享占位符 → 可读文本（普通聊天内容不做替换） */
function formatLogMessage(l) {
    l = l || {};
    const type = String(l.type || 'message');
    const from = l.from || null;
    const raw = rawLogMessage(l);
    if (type === 'message' || type === 'me') {
        let text = raw;
        const url = normalizeAttachmentUrl(l.url);
        if (url && !text.includes(url)) text = text ? text + ' ' + url : url;
        return text;
    }
    const target = nameOf(l.to) || nameOf(l.target) || '';
    return buildDisplayMessage({
        type,
        from,
        text: raw,
        target,
        description: l.description || '',
        music: l.music || null,
        playlist: l.playlist || null,
        profile: l.type === 'room-profile' ? roomProfileFields(l) : null,
        url: l.url || ''
    });
}

module.exports = {
    normalizeTalk,
    normalizeUserRef,
    parseDrrrCommand,
    formatLogMessage,
    rawLogMessage,
    localizeEventText,
    musicDisplayLabel,
    playlistNameOf,
    normalizeAttachmentUrl,
    findMentionIds,
    trimUrlTail,
    isImageUrl,
    extractImageUrl,
    buildDisplayMessage,
    roomProfileFields,
    roomProfileSummary
};