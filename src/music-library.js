// 收藏 / 播放历史音乐库条目的纯规范化工具（无 I/O、无网络）。
// 身份只信任「歌名 + 歌手」；source/id 仅作为网易/QQ 的匹配提示，lastUrl 仅作为带时效的快速播放缓存，
// 三者都不再是“必须照发的播放信息”。旧记录（带 url/shareURL/id 等）可在迁移时统一归一化。
'use strict';

const LIBRARY_URL_MAX_LEN = 4096;

function cleanText(v) {
    return String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
}

/** 收藏/历史身份键的归一化：NFKC 统一全/半角、忽略大小写与多余空白；保留括号中的版本信息（不删 (Live) 等） */
function libraryNormText(v) {
    return String(v == null ? '' : v).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** 把 DRRR/搜索结果的 artist / artists / ar 统一成字符串（数组用 ' & ' 连接，与搜索结果的 artist 格式一致） */
function libraryArtistText(raw) {
    if (Array.isArray(raw)) {
        return raw.map(a => (typeof a === 'string' ? a : (a && (a.name || a.nickname)) || ''))
            .map(cleanText).filter(Boolean).join(' & ');
    }
    if (raw && typeof raw === 'object') return cleanText(raw.name || raw.nickname || '');
    return cleanText(raw);
}

/** 音乐库去重/星标身份键：歌名 + 歌手（不含 source/id/url，搜索页与收藏/历史同一首歌可互相识别） */
function librarySongKey(entry) {
    if (!entry || typeof entry !== 'object') return '';
    const rawName = entry.name != null ? entry.name : (entry.song != null ? entry.song : entry.title);
    const name = libraryNormText(rawName);
    if (!name) return '';
    return name + '\u0001' + libraryNormText(entry.artist);
}

// DRRR direct np 的 name 是点歌时传入的「歌名 - 歌手」；按最后一个 ' - ' 拆，避免歌名自身带 ' - ' 时拆错。
function splitCombinedSongName(raw) {
    const s = cleanText(raw);
    const idx = s.lastIndexOf(' - ');
    if (idx <= 0) return { name: s, artist: '' };
    const name = cleanText(s.slice(0, idx));
    const artist = cleanText(s.slice(idx + 3));
    if (!name || !artist) return { name: s, artist: '' };
    return { name, artist };
}

function normalizeStoredUrl(raw) {
    let s = String(raw == null ? '' : raw).trim();
    if (!s || s.length > LIBRARY_URL_MAX_LEN) return '';
    if (s.startsWith('//')) s = 'https:' + s;
    else if (s.startsWith('/')) s = 'https://drrr.com' + s;
    if (!/^https?:\/\//i.test(s)) return '';
    return s;
}

/**
 * 旧记录 / 新记录 / 搜索结果 / DRRR np → 统一的音乐库条目：
 *   { name, artist, at, [source, id], [lastUrl, lastUrlAt] }
 * - artist 可来自 artist/artists/ar 或 np.info.artists；都为空且 name 是「歌名 - 歌手」时按最后一个 ' - ' 拆分；
 * - source/id 只有网易数字 ID 或 QQ mid 才保留（旧 direct/第三方来源的直接链接不产生假 ID）；
 * - lastUrl 取 lastUrl，其次旧 url/playURL；不取可能只是页面的 shareURL 作为音频缓存。
 */
function normalizeLibraryEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const rawName = raw.name != null ? raw.name : (raw.song != null ? raw.song : raw.title);
    let name = cleanText(rawName);
    if (!name) return null;
    let artist = libraryArtistText(raw.artist != null ? raw.artist : (raw.artists != null ? raw.artists : raw.ar));
    if (!artist && raw.info && typeof raw.info === 'object') {
        artist = libraryArtistText(raw.info.artists != null ? raw.info.artists : (raw.info.singer != null ? raw.info.singer : raw.info.artist));
    }
    // 某些 np 同时给了顶部 artist 和已经拼接成「歌名 - 歌手」的 name：去掉尾部重复的歌手
    if (artist && name) {
        const suffix = ' - ' + artist;
        if (name.length > suffix.length && name.slice(-suffix.length).toLowerCase() === suffix.toLowerCase()) {
            const stripped = cleanText(name.slice(0, -suffix.length));
            if (stripped) name = stripped;
        }
    }
    if (!artist) {
        const split = splitCombinedSongName(name);
        if (split.artist) { name = split.name; artist = split.artist; }
    }
    if (!name) return null;
    const at = Number(raw.at) || 0;
    const out = { name, artist, at };
    const src = String(raw.source || '').trim().toLowerCase();
    const id = raw.id == null ? '' : String(raw.id).trim();
    if (src === 'netease' && /^\d+$/.test(id)) { out.source = 'netease'; out.id = id; }
    else if ((src === 'qqmusic' || src === 'qq') && id && id !== '[object Object]') { out.source = 'qqmusic'; out.id = id; }
    let lastUrl = normalizeStoredUrl(raw.lastUrl);
    if (!lastUrl) lastUrl = normalizeStoredUrl(raw.playURL != null ? raw.playURL : raw.url);
    if (lastUrl) {
        out.lastUrl = lastUrl;
        out.lastUrlAt = Number(raw.lastUrlAt) || at || 0;
    }
    return out;
}

/** 合并同一首歌的两个条目：base 保留原顺序/展示名，extra 只补缺失的匹配提示与更新的可播缓存，at 取较新。 */
function mergeLibraryEntry(base, extra) {
    if (!base || typeof base !== 'object') return extra || base;
    if (!extra || typeof extra !== 'object') return base;
    if (!base.artist && extra.artist) base.artist = extra.artist;
    if (!base.source && extra.source && extra.id) { base.source = extra.source; base.id = extra.id; }
    const baseAt = Number(base.lastUrlAt) || 0;
    const extraAt = Number(extra.lastUrlAt) || 0;
    // 同毫秒内先后记录（自己点歌成功 + 轮询 np）时后合并的条目视为更新，避免旧直链把新确认地址顶掉。
    if (extra.lastUrl && (!base.lastUrl || extraAt >= baseAt)) {
        base.lastUrl = extra.lastUrl;
        base.lastUrlAt = extraAt;
    }
    const ta = Number(extra.at) || 0;
    if (ta && ta > (Number(base.at) || 0)) base.at = ta;
    return base;
}

/**
 * 加载/迁移收藏或历史列表：
 *   1) 逐条 normalize；旧 direct 行的「歌名 - 歌手」自动拆回 name/artist；
 *   2) 同一 source:id 的旧记录中，有歌手的条目给缺歌手的网易 np 条目补全歌手（离线可做，不依赖网络）；
 *   3) 按「歌名+歌手」去重合并：旧版 onHistory(netease:id) 与旧版 np(direct 直链) 双写的同一首歌合为一条，
 *      同时保留网易/QQ ID 提示与最近一次可播地址缓存；原数组靠前的（较新的）条目保留位置。
 * 返回只含新字段的数组；无输入返回 []。这里不写文件、不发起网络。
 */
function normalizeMusicLibrary(rawList) {
    if (!Array.isArray(rawList)) return [];
    const items = [];
    for (const raw of rawList) {
        const e = normalizeLibraryEntry(raw);
        if (e) items.push(e);
    }
    const artistByHint = new Map();
    for (const e of items) {
        if (e.artist && e.source && e.id) {
            const k = e.source + ':' + e.id;
            if (!artistByHint.has(k)) artistByHint.set(k, e.artist);
        }
    }
    for (const e of items) {
        if (!e.artist && e.source && e.id) {
            const a = artistByHint.get(e.source + ':' + e.id);
            if (a) e.artist = a;
        }
    }
    const out = [];
    const index = new Map();
    for (const e of items) {
        const k = librarySongKey(e);
        if (!k) continue;
        if (index.has(k)) mergeLibraryEntry(index.get(k), e);
        else { index.set(k, e); out.push(e); }
    }
    return out;
}

/** 只保留规范字段的浅拷贝，供写盘/快照（防止调用方把过期临时字段混入新记录）。 */
function cloneLibraryEntry(entry) {
    const e = normalizeLibraryEntry(entry);
    return e || null;
}

module.exports = {
    LIBRARY_URL_MAX_LEN,
    cleanText,
    libraryNormText,
    libraryArtistText,
    librarySongKey,
    splitCombinedSongName,
    normalizeStoredUrl,
    normalizeLibraryEntry,
    mergeLibraryEntry,
    normalizeMusicLibrary,
    cloneLibraryEntry
};
