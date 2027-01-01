// 点歌模块：网易主选、原唱优先；直链模式先 .icu → GD → 网易官方，最后 QQ 同名同歌手兜底；FM 自动推相似。
'use strict';

const { toSimplified, variants } = require('./hanconv');
const BotCommands = require('./public/bot-commands.js');
const Members = require('./members');
const { normalizeLibraryEntry, librarySongKey, libraryArtistText } = require('./music-library');
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

// 可被 config.music.* 覆盖的 API 基地址
let API_ENHANCED = 'https://api.shadowsee.icu';
let MUSIC_API = 'https://music.shadowsee.icu';
let QQ_API = 'https://qm.shadowsee.icu';
let GD_API = 'https://music-api.gdstudio.xyz';
let SIMI_PROXY_BASE = '';
const QUALITY = 'standard';
const MATCH_THRESHOLD = 65;
const PAGE_SIZE = 20;
const SEARCH_LIMIT = 50;
const DETAIL_BATCH = 50;
const DETAIL_CACHE_MS = 30 * 60 * 1000;
const FM_HISTORY_MAX = 60;
const FM_NEAR_END_SEC = 15;
const FM_SONG_KEY_PREFIX = 'fm-song|';
const QUEUE_ECHO_TIMEOUT_MS = 12000;
const QUEUE_RESERVATION_TTL_MS = 2 * 60 * 1000;
const QUEUE_ITEM_MAX = 200;
// 官方队列失败自动换源重试 / FM 兜底（2026-12-30）
const QUEUE_RETRY_MAX = 2;
const QUEUE_RETRY_WINDOW_MS = 10 * 60 * 1000;
const QUEUE_RETRY_DEBOUNCE_MS = 1500;
const QUEUE_LEDGER_TTL_MS = 15 * 60 * 1000;
const QUEUE_LEDGER_MAX = 60;
const QUEUE_FM_WATCH_MS = 10000;
const QUEUE_FM_WATCH_REARM_MS = 2000;
const QUEUE_FM_RECOVERY_COOLDOWN_MS = 8000;
const QUEUE_DEFERRED_START_TTL_MS = 10 * 60 * 1000;
const QUEUE_MISSING_INFO_RE = /(?:Song from play queue is missing information\.?|播放队列中的歌曲缺少信息)/i;
const QUEUE_DEFERRED_RE = /(?:A miracle happened,\s*a song has been deferred\.?|歌曲已被延后|已延后)/i;
// DJ 模式（dj_mode）下仅房主可点歌：官方对非房主的 add-to-playlist 回 HTTP 200 +「无房主权限。」且不广播 playlist-add。
const QUEUE_PERMISSION_DENIED_TEXT = '无房主权限。';
const QUEUE_PERMISSION_WARNING_RE = /无房主权限|只有房主|仅房主|房主才|没有权限|权限不足|permission|only\s+(?:the\s+)?(?:host|owner|room\s*owner)|host\s+only/i;
const PROBE_CACHE_MS = 5 * 60 * 1000;
// 收藏/历史重播：lastUrl 只是快速通道缓存。超过 TTL 没再确认过就不探测、直接重新找源；
// 每次探测与“旧链接快播”的 np 确认都用短预算，避免失效链接拖慢回退到搜索结果。
const REPLAY_URL_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const REPLAY_URL_PROBE_TIMEOUT_MS = 2500;
const REPLAY_CACHE_CONFIRM_MS = 6000;
const NET_EASE_MAX_TRIES = 4;
const QQ_MAX_TRIES = 3;
const VERSION_WORDS = /^(?:live|现场|演唱会|伴奏|纯音乐|instrumental|cover|翻唱|remix|混音|dj|acoustic|不插电|demo|小样|正式版|重制|remaster|版|版本|片段|试听|live版|现场版|伴奏版|钢琴版|吉他版|女声版|男声版|粤语版|国语版|英文版|中文版)$/i;

// 单曲点歌唯一入口：/点播 歌名
const REQUEST_TRIGGERS = /^[\/／]\s*点播\s*[:：]?\s*(.+)$/;

function stripEm(t) { return String(t || '').replace(/<[^>]*>/g, ''); }

// 去掉歌名括号后缀，如「晴天 (钢琴版)」→「晴天」
function baseName(name) {
    return String(name || '').replace(/[（(【\[].*?[）)】\]]/g, '').trim();
}

// 归一化：NFKC + 繁→简 + 小写 + 去标点，用于匹配打分
function normText(text) {
    let s = String(text || '').normalize('NFKC');
    s = toSimplified(s).toLowerCase();
    s = s.replace(/[\s\u3000\-_·・'"“”‘’《》〈〉()（）\[\]【】!！?？,，.。、\/\\|:：;；~～+&]+/g, '');
    s = s.replace(/[^\p{L}\p{N}]/gu, '');
    return s;
}

async function jget(url, timeoutMs = 15000) {
    const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
}

// =============== 匹配打分 ===============

// 去掉点歌口语和首尾语气词，避免把「那首」「谢谢」当歌手名
function cleanKeyword(text) {
    let s = String(text || '').trim();
    s = s.replace(/^[\s"'“”‘’「」『』]+|[\s"'“”‘’「」『』]+$/g, '');
    s = s.replace(/^(?:请|麻烦|帮我|帮忙|给我|为我|我想听|我要听|想听|我要点|点首歌|点歌|点播|来一首|来首|来首歌|放一首|放首|放首歌|放歌|播放|一首|那首|这首|一首歌|首歌)\s*[:：]?\s*/i, '');
    s = s.replace(/[，,。.!！?？、\/\\|\s]*(?:吧|呗|呀|啊|哦|嘛|谢谢|行吗|好吗|可以吗|好不好)\s*$/g, '');
    return s.trim();
}

function tokenize(text) {
    let s = cleanKeyword(text);
    s = s.replace(/[，,。\.!！?？、\/\\|\-—_~～:：;；+&]+/g, ' ').replace(/\s+/g, ' ').trim();
    const out = [];
    s.split(/\s+/).forEach(p => {
        if (!p) return;
        if (p.includes('的')) p.split('的').forEach(x => { const t = x.trim(); if (t) out.push(t); });
        else out.push(p.trim());
    });
    return out.length ? out : [s];
}

function isVersionToken(token) {
    return VERSION_WORDS.test(String(token || ''));
}

// 判断 token 像不像版本描述（英文必须整词匹配，避免「betcover」被误伤）
function looksLikeVersion(token) {
    const t = String(token || '').toLowerCase();
    if (!t) return false;
    if (/^[\x00-\x7F]+$/.test(t)) {
        return /^(?:live|covers?|remix|remaster(?:ed)?|instrumental|acoustic|demo|dj|ver|version|type[ab]|off.?vocal|karaoke|piano|another)$/.test(t);
    }
    return /(?:live|现场|演唱会|伴奏|纯音乐|instrumental|cover|翻唱|remix|混音|dj|acoustic|不插电|demo|小样|版|版本|片段|试听)/i.test(t);
}

// 拆分「A & B / A、B / A feat. B」歌手列表
function splitArtists(artist) {
    return String(artist || '')
        .split(/\s*(?:&|＆|,|，|\/|、|;|；|\bfeat\.?\b|\bft\.?\b|\bwith\b)\s*/i)
        .map(a => normText(baseName(a)) || normText(a))
        .filter(Boolean);
}

function nameConsistent(a, b) {
    const aFull = normText(a && a.name);
    const bFull = normText(b && b.name);
    const aBase = normText(baseName(a && a.name));
    const bBase = normText(baseName(b && b.name));
    if (aFull && bFull && aFull === bFull) return true;
    return !!(aBase && bBase && aBase === bBase);
}

// 提取括号里的版本词（Live / 伴奏 / 翻唱 等）
function variantTag(name) {
    const m = String(name || '').match(/[（(【\[]([^）)】\]]+)[）)】\]]/);
    if (!m) return '';
    const t = m[1];
    if (!/(?:live|现场|演唱会|伴奏|纯音乐|instrumental|cover|翻唱|remix|混音|dj|acoustic|不插电|demo|小样|版|版本|片段|试听)/i.test(t)) return '';
    return normText(t).replace(/版$/, '');
}

function versionConsistent(a, b) {
    const va = variantTag(a && a.name);
    const vb = variantTag(b && b.name);
    if (va && vb) return va === vb || va.includes(vb) || vb.includes(va);
    return !va && !vb;
}

// 歌手集合是否与参照完全一致（QQ 兜底专用，宁可不放也不放错）
function artistConsistent(a, b) {
    const sa = new Set(splitArtists(a && a.artist));
    const sb = new Set(splitArtists(b && b.artist));
    if (!sa.size || !sb.size || sa.size !== sb.size) return false;
    for (const x of sa) if (!sb.has(x)) return false;
    return true;
}

function charOverlap(a, b) {
    const sa = new Set(normText(a).split(''));
    const sb = new Set(normText(b).split(''));
    if (!sa.size || !sb.size) return 0;
    let n = 0;
    sa.forEach(c => { if (sb.has(c)) n++; });
    return n / Math.max(sa.size, sb.size);
}

// 热度：优先 /song/detail 的 pop
function songPop(song) {
    const raw = song && (song.popularity !== undefined ? song.popularity : song.pop);
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
}

// 候选池里出现过的所有歌手名
function buildArtistIndex(pool) {
    const set = new Set();
    for (const s of pool || []) {
        for (const a of splitArtists(s && s.artist)) set.add(a);
    }
    return set;
}

// 查询词在各候选标题里的出现频率（用于区分标题词 vs 歌手词）
function buildTitleStats(pool, tokens) {
    const keys = [...new Set((tokens || []).map(normText).filter(Boolean))];
    const counts = new Map(keys.map(t => [t, 0]));
    let total = 0;
    for (const s of pool || []) {
        total++;
        const full = normText(s && s.name);
        const base = normText(baseName(s && s.name));
        for (const t of keys) {
            if ((full && full.includes(t)) || (base && base.includes(t))) {
                counts.set(t, (counts.get(t) || 0) + 1);
            }
        }
    }
    return { counts, total };
}

// 同一录音去重键：同名 + 同版本 + 同歌手
function candidateKey(song) {
    const artists = splitArtists(song && song.artist).sort().join(',');
    return `${normText(baseName(song && song.name))}|${variantTag(song && song.name)}|${artists}`;
}

// 候选是否包含参照歌曲的全部歌手（允许多出 feat.）
function artistContains(ref, cand) {
    const sa = new Set(splitArtists(ref && ref.artist));
    const sb = new Set(splitArtists(cand && cand.artist));
    if (!sa.size || !sb.size) return false;
    for (const x of sa) if (!sb.has(x)) return false;
    return true;
}

// 查询词与候选标题是否有可靠字面关系（用于决定是否拉翻唱原曲）
function queryTitleRelated(query, song) {
    const q = normText(cleanKeyword(query));
    if (!q) return false;
    const full = normText(song && song.name);
    const base = normText(baseName(song && song.name));
    return !!((full && (q.includes(full) || full.includes(q)))
        || (base && (q.includes(base) || base.includes(q))));
}

// 翻唱识别与查询变体意图
const COVER_TITLE_RE = /(?:cover\s*by|covered\s+by|翻自|翻唱|cover\s*[:：]|原唱\s*[:：]|翻版|(?:^|[\s\-–—])cover(?:\s|$|[)）]))/i;
const QUERY_VARIANT_CJK_RE = /(?:现场|演唱会|伴奏|纯音乐|翻唱|混音|不插电|小样|片段|试听|版本|版)/;
const QUERY_VARIANT_ASCII_RE = /\b(?:live|covers?|covered|remix|remaster(?:ed)?|instrumental|acoustic|demo|dj|karaoke|off.?vocal)\b/i;
const QUERY_COVER_CJK_RE = /(?:翻唱|翻自|翻版|翻录)/;
const ORIGINAL_INTENT_RE = /(?:原唱|原版|原曲)/;
const ORIGINAL_INTENT_WORD_RE = /^(?:原唱(?:版本|版)?|原版|原曲)$/;

// 用户是否主动要了 live/伴奏/纯音乐（用于决定是否排除这类候选）
const LIVE_VARIANT_ASCII_RE = /\b(?:live|instrumental|karaoke|off.?vocal|acoustic|unplugged|cover|covered|remix|dj|demo)\b/i;
const LIVE_VARIANT_CJK_RE = /(?:现场|演唱会|伴奏|纯音乐|不插电|翻唱|翻自|混音|小样|片段|试听|钢琴版|吉他版|女声版|男声版|童声版|粤语版|国语版|英文版|中文版)/;

function stripOriginalIntent(text) {
    return String(text || '').replace(/(?:原唱(?:版本|版)?|原版|原曲)/g, ' ');
}

function queryWantsOriginal(query) {
    return ORIGINAL_INTENT_RE.test(String(query || ''));
}

function queryWantsVariant(q) {
    // “原唱/原版/原曲”是想要原版，不是想要翻唱、现场版或某个改编版。
    const s = stripOriginalIntent(q);
    return QUERY_VARIANT_CJK_RE.test(s) || QUERY_VARIANT_ASCII_RE.test(s);
}

function isCoverTitle(name) {
    return COVER_TITLE_RE.test(String(name || ''));
}

// 是否 live/伴奏/纯音乐/翻唱/remix 等变体版本（标题层面判定）
function isLiveOrAccompaniment(name) {
    const s = String(name || '');
    // 英文必须整词匹配，避免 Alive / Discover 里的 live / cover 被误判成版本标记。
    return LIVE_VARIANT_ASCII_RE.test(s) || LIVE_VARIANT_CJK_RE.test(s);
}

// 用户是否在查询里主动写了 live/现场/伴奏 等
function queryWantsLive(query) {
    return queryWantsVariant(query);
}

function wantsCover(keyword) {
    const s = String(keyword || '');
    return QUERY_COVER_CJK_RE.test(s) || /\bcover(?:ed)?\b/i.test(s);
}

// 去掉「cover by.xxx / 翻自 xxx」等翻唱元数据，只留真正歌名
function titleCore(name) {
    let s = String(name || '');
    s = s.replace(/[（(【\[]\s*(?:cover|翻唱|翻自|原唱)[^）)】\]]*[）)】\]]/ig, '');
    s = s.replace(/(?:cover\s*by|covered\s+by|翻自|翻唱|原唱)\s*[:：.]?\s*[^()（）\[\]【】]*$/i, '');
    s = s.replace(/[\s\-–—]*\bcover\b\s*$/i, '');
    return s.trim();
}

// 匹配打分：歌名 + 歌手 + 版本 + 原唱 + 热度；翻唱/live 降权，歌手词不被标题吞掉
function matchInfo(song, tokens, raw, ctx = {}) {
    const query = cleanKeyword(raw || (Array.isArray(tokens) ? tokens.join(' ') : ''));
    const rawN = normText(query);
    const originId = String((song && song.originSongId) || '');
    const metaCover = Number(song && song.originCoverType) === 2
        || !!(originId && originId !== String((song && song.id) || ''));
    const coverTitle = isCoverTitle(song && song.name) || metaCover;
    // 只有可信的“原唱”元数据才算原唱；标题明写翻唱/来源指向另一首歌时不算。
    const isOriginal = Number(song && song.originCoverType) === 1 && !coverTitle;
    const queryWantsCover = wantsCover(query);
    const queryOriginal = queryWantsOriginal(query);
    const liveAcc = isLiveOrAccompaniment(song && song.name);
    const queryLive = queryWantsLive(query);
    const wantsVariant = queryWantsVariant(query);
    // 默认点歌就尽量选原唱；明确找翻唱/现场/伴奏等版本，或要求翻唱时，不强行拉回录音室原唱。
    const preferOriginal = isOriginal && !queryWantsCover && (queryOriginal || !wantsVariant);
    // 用户没点 cover 时，翻唱标题里的「cover by.原歌手」不算进歌名匹配
    const titleForMatch = (coverTitle && !queryWantsCover) ? titleCore(song && song.name) : (song && song.name);
    const fullN = normText(titleForMatch);
    const baseN = normText(baseName(titleForMatch)) || fullN;
    const artistN = normText(song && song.artist);
    const tokensN = (Array.isArray(tokens) && tokens.length ? tokens : tokenize(query))
        .map(normText).filter(t => t && t.length <= 80);

    const aliasKeys = [...new Set(
        [].concat(song && song.alias || [], song && song.transNames || [])
            .map(a => normText(a))
            .concat([].concat(song && song.alias || [], song && song.transNames || []).map(a => normText(baseName(a))))
            .filter(Boolean)
    )];
    const mainKeys = [...new Set([fullN, baseN].filter(Boolean))];
    const nameKeys = [...new Set([...mainKeys, ...aliasKeys])];

    // 歌名重合度
    let nameScore = 0;
    let exactName = false;
    if (rawN && mainKeys.includes(rawN)) {
        nameScore = 1;
        exactName = true;
    }
    if (!exactName) {
        for (const t of tokensN) {
            if (mainKeys.includes(t)) { nameScore = 1; exactName = true; break; }
        }
    }
    if (!exactName && aliasKeys.length) {
        if ((rawN && aliasKeys.includes(rawN)) || tokensN.some(t => aliasKeys.includes(t))) {
            nameScore = 0.94;
            exactName = true;
        }
    }
    if (!exactName && rawN.length >= 2) {
        const key = mainKeys.find(k => k && (k.includes(rawN) || rawN.includes(k)));
        if (key) {
            const ratio = Math.min(rawN.length, key.length) / Math.max(rawN.length, key.length);
            if (ratio >= 0.4) nameScore = Math.min(0.92, Math.max(0.65, ratio));
        }
    }
    if (!nameScore) {
        const partial = tokensN.find(t => t.length >= 2
            && mainKeys.some(k => k.startsWith(t) || k.endsWith(t) || k.includes(t)));
        if (partial) nameScore = Math.max(nameScore, 0.75);
    }
    if (!nameScore) {
        const qLen = tokensN.reduce((n, t) => n + t.length, 0);
        let hitLen = 0;
        for (const t of tokensN) {
            if (mainKeys.some(k => k.includes(t))) hitLen += t.length;
        }
        const coverage = qLen ? hitLen / qLen : 0;
        const overlap = Math.max(charOverlap(rawN, fullN), charOverlap(rawN, baseN));
        if (coverage >= 0.6) nameScore = Math.min(0.9, coverage * 0.9);
        else if (overlap >= 0.8 && rawN.length >= 3) nameScore = Math.min(0.85, overlap * 0.85);
    }

    // 查询里额外的词视为歌手线索
    const artistKeySet = ctx.artistIndex || null;
    const hintArtistSet = ctx.hintArtists || null;
    const titleStats = ctx.titleStats || null;
    const isTitleWord = (t, i) => {
        if (tokensN.length <= 1) return true;
        if (i === tokensN.length - 1 && artistKeySet && artistKeySet.has(t)) return false;
        if (!titleStats || !titleStats.total) return false;
        return ((titleStats.counts.get(t) || 0) / titleStats.total) >= 0.6;
    };
    const extraTokens = [];
    for (let i = 0; i < tokensN.length; i++) {
        const t = tokensN[i];
        if (ORIGINAL_INTENT_WORD_RE.test(t)) continue;
        if (isVersionToken(t) || looksLikeVersion(t)) continue;
        const knownArtist = (hintArtistSet && hintArtistSet.has(t))
            || (artistKeySet && artistKeySet.has(t) && !isTitleWord(t, i));
        if (!knownArtist) {
            if (nameKeys.some(k => k === t)) continue;
            const ascii = /^[\x00-\x7F]+$/.test(t);
            if (ascii && nameKeys.some(k => k.includes(t))) continue;
            if (!ascii && baseN.includes(t)) continue;
        }
        extraTokens.push(t);
    }
    const artistTokens = extraTokens.filter(t => t.length >= 2);
    const candArtists = splitArtists(song && song.artist);
    let artistHits = 0;
    if (artistTokens.length) {
        for (const t of artistTokens) {
            if (artistN.includes(t)
                || (artistN.length >= 2 && t.includes(artistN))
                || candArtists.some(a => a.includes(t) || t.includes(a))) {
                artistHits++;
            }
        }
    }
    const artistScore = artistTokens.length ? artistHits / artistTokens.length : 0;
    const requiresArtist = artistTokens.length > 0 && !(queryWantsCover && coverTitle);
    const artistExact = artistTokens.length > 0
        && candArtists.length === artistTokens.length
        && artistTokens.every(t => candArtists.includes(t));

    // 附加分与惩罚
    let bonus = 0;
    if (exactName && fullN && rawN === fullN) bonus += 4;
    if (artistN && rawN.includes(artistN)) bonus += 6;
    if (artistTokens.length && artistHits === artistTokens.length) bonus += 8;
    if (artistExact) bonus += 10;
    const variant = fullN !== baseN;
    const coverPenalty = coverTitle && !queryWantsCover ? 60 : 0;
    const coverBonus = coverTitle && queryWantsCover ? 80 : 0;
    const penalty = (variant && !wantsVariant ? 15 : 0) + coverPenalty;
    const livePenalty = liveAcc && !queryLive ? 30 : 0;
    const originalBonus = preferOriginal ? 30 : 0;
    const popBonus = songPop(song) * 0.08;
    const albumBonus = (song && song.album && normText(song.album) === normText(baseName(song.name))) ? 2 : 0;

    const score = nameScore * 100 + artistScore * 25 + bonus + originalBonus + popBonus + albumBonus + coverBonus - penalty - livePenalty;
    const qualified = rawN.length >= 2
        && nameScore >= 0.6
        && (!requiresArtist || artistScore > 0)
        && (!liveAcc || queryLive)      // 用户没要 live 时，live/伴奏版直接不合格
        && score >= MATCH_THRESHOLD;

    return {
        score, nameScore, artistScore, artistHits, artistTokens, artistExact,
        exactName, requiresArtist, qualified,
        coverTitle, queryWantsCover, coverPenalty, coverBonus,
        liveAcc, queryLive, livePenalty,
        metaCover, isOriginal, queryOriginal, preferOriginal, originalBonus,
        query, rawN, fullN, baseN, artistN
    };
}

function scoreMatch(song, tokens, raw) {
    return matchInfo(song, tokens, raw).score;
}

// =============== QQ 音乐 ===============
async function qqSearchSongsRaw(keyword, num, page) {
    try {
        const d = await jget(`${QQ_API}/api/search?keyword=${encodeURIComponent(keyword)}&type=song&num=${num}&page=${page || 1}&t=${Date.now()}`);
        return (d && d.data && d.data.list) || [];
    } catch { return []; }
}

function qqSongToStandard(s) {
    const mid = s.mid || s.songmid || s.id || '';
    const albumMid = (s.album && s.album.mid) || s.albummid || s.album_mid || '';
    return {
        id: String(mid),
        // title 比 name 多带版本后缀（如 (Live)/(开门live版)），QQ 等价曲校验必须用它
        name: stripEm(s.title || s.name || s.songname || ''),
        artist: (s.singer || []).map(x => (typeof x === 'string' ? x : x.name)).map(stripEm).join(' & '),
        cover: albumMid ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albumMid}.jpg` : '',
        duration: Number(s.interval || s.duration || 0),
        album: (s.album && s.album.name) || s.albumname || '',
        source: 'qqmusic',
        fee: 0
    };
}

// QQ 官方匿名 vkey 接口：uin=0 无 cookie 拿 128k 直链
async function resolveQQAnonymous(mid) {
    const key = String(mid || '');
    if (!key) return null;
    try {
        const payload = {
            req_1: {
                module: "vkey.GetVkeyServer",
                method: "CgiGetVkey",
                param: {
                    guid: "10000",
                    songmid: [key],
                    songtype: [0],
                    uin: "0",
                    loginflag: 1,
                    platform: "20"
                }
            },
            comm: { uin: "0", format: "json", ct: 24, cv: 0, g_tk: 5381 }
        };
        const url = `https://u.y.qq.com/cgi-bin/musicu.fcg?format=json&g_tk=5381&data=${encodeURIComponent(JSON.stringify(payload))}`;
        const d = await jget(url, 12000);
        const purl = d && d.req_1 && d.req_1.data && d.req_1.data.midurlinfo
            && d.req_1.data.midurlinfo[0] && d.req_1.data.midurlinfo[0].purl;
        if (!purl) return null;
        const sip = (d && d.req_1 && d.req_1.data && d.req_1.data.sip && d.req_1.data.sip[0])
            || "https://dl.stream.qqmusic.qq.com/";
        const fullUrl = String(sip) + String(purl);
        const p = await probeAudioUrl(fullUrl);
        return p.ok ? p.url : null;
    } catch { return null; }
}

// 解析 QQ 歌曲：320k → 匿名 128k → 页面 URL
async function resolveQQ(song) {
    const mid = String((song && song.id) || '');
    if (!mid) return { url: null, reason: '缺少歌曲 ID' };

    // ① shadowsee 320k
    try {
        const d = await jget(`${QQ_API}/api/song/url?mid=${encodeURIComponent(mid)}&quality=320&vip=1`);
        if (d && d.code === 0 && d.data && d.data[mid]) {
            return {
                url: `${QQ_API}/api/song/url?mid=${encodeURIComponent(mid)}&quality=320&redirect=1&vip=1`,
                tag: 'QQ-320'
            };
        }
    } catch { }

    // ② 匿名 128k 兜底（官方 vkey）
    const anon = await resolveQQAnonymous(mid);
    if (anon) return { url: anon, tag: 'QQ-匿名128k' };

    return { url: null, reason: '无地址（可能 VIP，匿名 128k 也失败）' };
}

// =============== 网易云 ===============
function normalizeNeteaseSong(s) {
    return {
        id: String(s.id), name: s.name || '',
        artist: (s.ar || []).map(a => a.name).join(' & '),
        cover: s.al && s.al.picUrl ? s.al.picUrl + '?param=100y100' : '',
        duration: (s.dt || 0) / 1000, source: 'netease',
        fee: s.fee === undefined ? 0 : s.fee,
        album: (s.al && s.al.name) || '',
        popularity: s.pop === undefined ? null : s.pop,
        alias: Array.isArray(s.alia) ? s.alia.slice() : [],
        transNames: Array.isArray(s.tns) ? s.tns.slice() : [],
        originCoverType: s.originCoverType,
        originSongId: (s.originSongSimpleData && s.originSongSimpleData.songId)
            ? String(s.originSongSimpleData.songId) : null,
        originSongName: (s.originSongSimpleData && s.originSongSimpleData.name) || '',
        originArtists: (s.originSongSimpleData && s.originSongSimpleData.artists || []).map(a => a.name).join(' & '),
        trackNo: s.no,
        publishTime: s.publishTime,
        // 官方版权字段：st<0 无版权，pl===0 不可播（cloudsearch/song-detail 都返回）
        privilege: s.privilege ? {
            st: Number(s.privilege.st),
            pl: Number(s.privilege.pl),
            fee: Number(s.privilege.fee),
            maxbr: Number(s.privilege.maxbr),
            freeTrialPrivilege: s.privilege.freeTrialPrivilege || null
        } : null
    };
}

// =============== 歌曲详情补全（/song/detail） ===============
// originCoverType: 1=原唱, 2=翻唱, 0=未知；originSongSimpleData.songId 指向原曲
const detailCache = new Map();

function detailCacheGet(id) {
    const hit = detailCache.get(String(id));
    if (!hit) return null;
    if (Date.now() - hit.at > DETAIL_CACHE_MS) { detailCache.delete(String(id)); return null; }
    return hit.detail;
}

function detailCacheSet(id, detail) {
    detailCache.set(String(id), { at: Date.now(), detail });
    if (detailCache.size > 500) {
        const now = Date.now();
        for (const [k, v] of detailCache) if (now - v.at > DETAIL_CACHE_MS) detailCache.delete(k);
    }
    return detail;
}

function applyDetail(song, d) {
    if (!song || !d) return song;
    if (d.name) song.name = d.name;
    if (d.ar && d.ar.length) song.artist = d.ar.map(a => a.name).join(' & ');
    if (d.al) {
        song.album = d.al.name || song.album || '';
        if (d.al.picUrl) song.cover = d.al.picUrl + '?param=100y100';
    }
    if (d.dt) song.duration = d.dt / 1000;
    if (d.fee !== undefined) song.fee = d.fee;
    if (d.pop !== undefined) song.popularity = d.pop;
    if (Array.isArray(d.alia) && d.alia.length) song.alias = d.alia.slice();
    if (Array.isArray(d.tns) && d.tns.length) song.transNames = d.tns.slice();
    if (d.originCoverType !== undefined) song.originCoverType = d.originCoverType;
    song.originSongId = (d.originSongSimpleData && d.originSongSimpleData.songId)
        ? String(d.originSongSimpleData.songId) : song.originSongId || null;
    song.originSongName = (d.originSongSimpleData && d.originSongSimpleData.name) || song.originSongName || '';
    song.originArtists = (d.originSongSimpleData && d.originSongSimpleData.artists || [])
        .map(a => a.name).join(' & ') || song.originArtists || '';
    if (d.no !== undefined) song.trackNo = d.no;
    if (d.publishTime !== undefined) song.publishTime = d.publishTime;
    // 详情接口比搜索接口更权威，privilege 覆盖过去
    if (d.privilege) {
        song.privilege = {
            st: Number(d.privilege.st),
            pl: Number(d.privilege.pl),
            fee: Number(d.privilege.fee),
            maxbr: Number(d.privilege.maxbr),
            freeTrialPrivilege: d.privilege.freeTrialPrivilege || null
        };
    }
    return song;
}

// 批量取 /song/detail，失败时静默降级（没有元数据也能继续点歌）
async function fetchSongDetails(ids) {
    const out = new Map();
    const uniq = [...new Set((ids || []).map(String).filter(Boolean))];
    const missing = [];
    for (const id of uniq) {
        const hit = detailCacheGet(id);
        if (hit) out.set(id, hit);
        else missing.push(id);
    }
    for (let i = 0; i < missing.length; i += DETAIL_BATCH) {
        const batch = missing.slice(i, i + DETAIL_BATCH);
        try {
            const d = await jget(`${API_ENHANCED}/song/detail?ids=${batch.join(',')}`, 15000);
            for (const s of (d && d.songs) || []) {
                const id = String(s.id);
                detailCacheSet(id, s);
                out.set(id, s);
            }
        } catch { /* 元数据接口挂了不影响点歌 */ }
    }
    return out;
}

// 补全候选元数据，并把翻唱指向的原曲加入候选池
async function enrichSongs(songs, opts = {}) {
    const list = songs || [];
    const valid = list.filter(Boolean);
    if (!valid.length) return list;
    const details = await fetchSongDetails(valid.map(s => s.id));
    for (const s of valid) {
        const d = details.get(String(s.id));
        if (d) applyDetail(s, d);
    }

    if (!opts.wantsCover) {
        const known = new Set(valid.map(s => String(s.id)));
        const originIds = [];
        for (const s of valid) {
            if (!s.originSongId) continue;
            if (!queryTitleRelated(opts.query || '', s)) continue;
            const oid = String(s.originSongId);
            if (known.has(oid) || originIds.includes(oid)) continue;
            originIds.push(oid);
            if (originIds.length >= 8) break;
        }
        if (originIds.length) {
            const od = await fetchSongDetails(originIds);
            for (const id of originIds) {
                if (known.has(id)) continue;
                const d = od.get(id);
                if (!d) continue;
                const song = normalizeNeteaseSong(d);
                known.add(song.id);
                list.push(song);
            }
        }
    }
    return list;
}

async function getNeteaseDuration(id) {
    try {
        const d = await jget(`${API_ENHANCED}/song/detail?ids=${id}`);
        return ((d && d.songs && d.songs[0] && d.songs[0].dt) || 0) / 1000;
    } catch { return 0; }
}

// =============== 网易匿名可播性探测 ===============
const probeCache = new Map();

function cachedProbe(id) {
    const key = String(id);
    const hit = probeCache.get(key);
    if (!hit) return null;
    if (Date.now() - hit.at > PROBE_CACHE_MS) { probeCache.delete(key); return null; }
    return hit.value;
}

function cacheProbe(id, value) {
    probeCache.set(String(id), { at: Date.now(), value });
    if (probeCache.size > 200) {
        const now = Date.now();
        for (const [k, v] of probeCache) if (now - v.at > PROBE_CACHE_MS) probeCache.delete(k);
    }
    return value;
}

// 检查 outer/url 是否真跳到 CDN 音频（不是 404/登录页）
async function checkOuterUrl(id) {
    const url = neteaseOuterUrl(id);
    try {
        const r = await fetch(url, {
            method: 'GET',
            redirect: 'manual',
            cache: 'no-store',
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
            signal: AbortSignal.timeout(10000)
        });
        const loc = r.headers.get('location') || '';
        try { if (r.body) await r.body.cancel(); } catch { }
        if (r.status >= 300 && r.status < 400) {
            if (!loc) return { ok: false, reason: '官方外链无跳转' };
            if (/music\.163\.com\/(?:404|login)|\/login\b|signin|passport/i.test(loc)) {
                return { ok: false, reason: '官方外链需登录或已失效' };
            }
            try {
                const u = new URL(loc, 'https://music.163.com');
                if (/(^|\.)music\.163\.com$/i.test(u.hostname) && !/^\/song\/media\//.test(u.pathname)) {
                    return { ok: false, reason: '官方外链跳回网易页面（可能需要登录）' };
                }
            } catch { }
            return { ok: true, url, direct: loc };
        }
        if (r.status === 200) {
            const ct = String(r.headers.get('content-type') || '').toLowerCase();
            if (/audio|mpeg|octet-stream|ogg/.test(ct)) return { ok: true, url };
            return { ok: false, reason: '官方外链返回网页而非音频' };
        }
        if (r.status === 403) return { ok: false, reason: '官方外链 403（可能需要登录）' };
        return { ok: false, reason: `官方外链 HTTP ${r.status}` };
    } catch (e) {
        return { ok: false, reason: '官方外链请求失败: ' + e.message };
    }
}

// song/url/v1：识别「只有试听片段」的歌曲
async function anonymousUrlProbe(id, song) {
    try {
        const d = await jget(`${API_ENHANCED}/song/url/v1?id=${encodeURIComponent(id)}&level=${QUALITY}&unblock=false&randomCNIP=true`);
        const info = d && d.data && d.data[0];
        if (!info) return { ok: false, reason: '匿名接口无数据', soft: true };
        const code = info.code === undefined ? d.code : info.code;
        if (code !== undefined && Number(code) !== 200) {
            return { ok: false, reason: `匿名接口 code=${code}` };
        }
        if (!info.url) return { ok: false, reason: '无匿名直链', soft: true };
        if (info.freeTrialInfo
            || (info.freeTimeTrialPrivilege
                && (info.freeTimeTrialPrivilege.resConsumable || info.freeTimeTrialPrivilege.userConsumable))) {
            return { ok: false, reason: '仅试听片段' };
        }
        const expected = (Number(song && song.duration) || 0) * 1000;
        const got = Number(info.time) || 0;
        if (expected > 90000 && got > 0 && got < expected * 0.5) {
            return { ok: false, reason: '仅试听片段' };
        }
        return { ok: true, direct: info.url };
    } catch (e) {
        return { ok: false, reason: '匿名接口不可用: ' + e.message, soft: true };
    }
}

// 判定网易云歌曲是否匿名可播：privilege 快筛 + outer/url + song/url/v1
async function probeNetease(song) {
    const id = String((song && song.id) || '');
    if (!id) return { playable: false, reason: '缺少歌曲 ID' };
    const hit = cachedProbe(id);
    if (hit) return hit;

    // privilege 快筛：官方字段明确不可播直接跳过
    const priv = song && song.privilege;
    if (priv) {
        if (Number(priv.st) < 0) {
            return cacheProbe(id, { playable: false, reason: `无版权(st=${priv.st})` });
        }
        if (priv.pl !== undefined && priv.pl !== null && Number(priv.pl) === 0) {
            return cacheProbe(id, { playable: false, reason: '不可播放(pl=0)' });
        }
    }

    const [outer, urlProbe] = await Promise.all([
        checkOuterUrl(id),
        anonymousUrlProbe(id, song)
    ]);

    let value;
    if (!outer.ok) {
        value = { playable: false, reason: outer.reason || urlProbe.reason || '官方外链不可用' };
    } else if (urlProbe.ok === false && !urlProbe.soft) {
        value = { playable: false, reason: urlProbe.reason };
    } else {
        value = {
            playable: true,
            url: outer.url,
            direct: outer.direct || urlProbe.direct || ''
        };
    }
    return cacheProbe(id, value);
}

async function resolveNetease(song) {
    const p = await probeNetease(song);
    return p.playable
        ? { url: p.url, directUrl: p.direct }
        : { url: null, reason: p.reason };
}

// =============== .icu 兜底 ===============
const icuCache = new Map();

// 验证 URL 是 HTTPS 音频且带 CORS（DRRR 加载需要）。
// budget 可选：{ timeoutMs, deadline }，用于收藏/历史旧链接快路（总耗时不超过 timeoutMs，含重定向）。
async function probeAudioUrl(url, depth = 0, budget = null) {
    if (!url || depth > 3) return { ok: false, reason: '无效音频地址' };
    try {
        let perTry = 10000;
        if (budget) {
            const remain = Number(budget.deadline) - Date.now();
            if (!(remain > 0)) return { ok: false, reason: '探测超时' };
            perTry = Math.max(200, Math.min(Number(budget.timeoutMs) || 10000, remain));
        }
        const r = await fetch(url, {
            method: 'GET',
            redirect: 'manual',
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
                'Range': 'bytes=0-1',
                'Origin': 'https://drrr.com'
            },
            signal: AbortSignal.timeout(perTry)
        });
        const ct = String(r.headers.get('content-type') || '').toLowerCase();
        const acao = String(r.headers.get('access-control-allow-origin') || '');
        const loc = r.headers.get('location') || '';
        try { if (r.body) await r.body.cancel(); } catch { }

        if (r.status === 200 || r.status === 206) {
            const audio = /audio|mpeg|octet-stream/.test(ct);
            const corsOk = acao === '*' || /drrr\.com/i.test(acao);
            if (audio && corsOk) return { ok: true, url };
            return { ok: false, reason: audio ? '音频缺少 CORS' : '不是音频' };
        }
        if (r.status >= 300 && r.status < 400 && loc) {
            let next = loc;
            if (next.startsWith('//')) next = 'https:' + next;
            else if (next.startsWith('http://')) next = 'https://' + next.slice(7);
            if (!/^https:\/\//i.test(next)) return { ok: false, reason: '重定向不是 HTTPS' };
            return probeAudioUrl(next, depth + 1, budget);
        }
        return { ok: false, reason: `HTTP ${r.status}` };
    } catch (e) {
        return { ok: false, reason: e.message };
    }
}

// 收藏/历史重播专用的旧地址快检：总预算固定，出错都当作“旧地址不可用”，调用方随后重新找源。
async function probeReplayUrl(url, timeoutMs = REPLAY_URL_PROBE_TIMEOUT_MS) {
    const u = String(url || '').trim();
    if (!/^https?:\/\//i.test(u)) return { ok: false, reason: '不是有效地址' };
    const ms = Math.max(300, Number(timeoutMs) || REPLAY_URL_PROBE_TIMEOUT_MS);
    return probeAudioUrl(u, 0, { timeoutMs: ms, deadline: Date.now() + ms });
}

/** 房间 np 确认真正播放后得到的音频地址（存成收藏/历史的 lastUrl 缓存；只收绝对 http(s)） */
function playedAudioUrlOf(np) {
    let s = String((np && (np.playURL || np.url)) || '').trim();
    if (!s) return '';
    if (s.startsWith('//')) s = 'https:' + s;
    else if (s.startsWith('/')) s = 'https://drrr.com' + s;
    if (!/^https?:\/\//i.test(s) || s.length > 4096) return '';
    return s;
}

function normalizeAudioUrl(raw) {
    let u = String(raw || '').split('#')[0].trim();
    if (!u) return '';
    if (u.startsWith('//')) u = 'https:' + u;
    else if (u.startsWith('http://')) u = 'https://' + u.slice(7);
    return /^https:\/\//i.test(u) ? u : '';
}

/**
 * 判断房间 np 是否真的是完整版本（供官方补源的成功判定使用）。
 * - trail=true 始终是试听；
 * - Apple 的试听 np 可能没有 trail，但 duration=30、duration_full=235.267，因此必须比较时长；
 * - 缺失 duration_full 时用选中歌曲的完整时长作为参考；缺失双方时长时按“未发现试听证据”通过。
 */
function assessPlaybackCompleteness(np, expected) {
    if (!np || typeof np !== 'object') return { complete: false, reason: '没有房间播放数据' };
    if (!np.playURL && !np.url) return { complete: false, reason: '房间播放数据没有可播地址' };
    if (np.trail === true || np.trail === 'true') return { complete: false, reason: '房间返回试听版本' };
    const duration = Number(np.duration) || 0;
    const full = Number(np.duration_full) || 0;
    const expectedDuration = Number(expected && expected.duration) || 0;
    const reference = full > 0 ? full : expectedDuration;
    if (duration > 0 && reference > 0) {
        const minimum = Math.max(reference * 0.9, reference - 10);
        if (duration + 0.5 < minimum) {
            return {
                complete: false,
                reason: `可播时长 ${Math.round(duration)}s，完整时长约 ${Math.round(reference)}s`
            };
        }
    }
    return { complete: true, reason: '' };
}

async function resolveIcu(song) {
    const id = String((song && song.id) || '');
    if (!id) return { ok: false, reason: '缺少歌曲 ID' };
    const hit = icuCache.get(id);
    if (hit && Date.now() - hit.at < PROBE_CACHE_MS) return hit.value;

    let value;
    try {
        const r = await fetch(`${MUSIC_API}/song`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: id, level: QUALITY, type: 'json' }),
            signal: AbortSignal.timeout(20000)
        });
        if (!r.ok) {
            value = { ok: false, reason: `ICU HTTP ${r.status}` };
        } else {
            const d = await r.json();
            const playUrl = normalizeAudioUrl(d && d.data && d.data.play_url_s);
            const directUrl = normalizeAudioUrl(d && d.data && d.data.url);

            let chosen = null;
            for (const candidate of [directUrl, playUrl]) {
                if (!candidate) continue;
                const p = await probeAudioUrl(candidate);
                if (p.ok) { chosen = p; break; }
            }

            if (d && d.success && chosen) {
                value = { ok: true, url: chosen.url, direct: chosen.url, playUrl };
            } else {
                value = { ok: false, reason: 'ICU 地址不可播（403/HTTP 混合内容/CORS）' };
            }
        }
    } catch (e) {
        value = { ok: false, reason: 'ICU 请求失败: ' + e.message };
    }
    icuCache.set(id, { at: Date.now(), value });
    if (icuCache.size > 200) {
        const now = Date.now();
        for (const [k, v] of icuCache) if (now - v.at > PROBE_CACHE_MS) icuCache.delete(k);
    }
    return value;
}

// .icu 候选：只使用验证过的 HTTPS 音频直链
function icuCandidates(icu, song) {
    if (!icu || !icu.ok || !icu.url) return [];
    return [{ url: icu.url, tag: 'ICU直链', song }];
}

// =============== GD Studio 直链解析 ===============
const gdCache = new Map();

async function resolveGd(song) {
    const id = String((song && song.id) || '');
    if (!id) return { ok: false, reason: '缺少歌曲 ID' };
    if (song && song.source && song.source !== 'netease') {
        return { ok: false, reason: 'GD 直链仅支持网易 ID' };
    }
    const hit = gdCache.get(id);
    if (hit && Date.now() - hit.at < PROBE_CACHE_MS) return hit.value;

    let value;
    try {
        let url = '';
        let lastErr = '';
        for (const br of [320, 128]) {
            try {
                const raw = await proxiedGet(`${GD_API}/api.php?types=url&source=netease&id=${id}&br=${br}`, 15000);
                const d = JSON.parse(raw);
                url = normalizeAudioUrl(d && d.url);
                if (url) break;
            } catch (e) {
                lastErr = e.message;
                if (/未找到可用代理/.test(lastErr)) break;
            }
        }
        if (!url) {
            value = { ok: false, reason: lastErr ? 'GD 请求失败: ' + lastErr : 'GD 无直链' };
        } else {
            const p = await probeAudioUrl(url);
            value = p.ok
                ? { ok: true, url: p.url, direct: p.url, playUrl: '' }
                : { ok: false, reason: 'GD 直链不可播（403/CORS/HTTP）' };
        }
    } catch (e) {
        value = { ok: false, reason: 'GD 请求失败: ' + e.message };
    }
    gdCache.set(id, { at: Date.now(), value });
    if (gdCache.size > 200) {
        const now = Date.now();
        for (const [k, v] of gdCache) if (now - v.at > PROBE_CACHE_MS) gdCache.delete(k);
    }
    return value;
}

// GD Studio 候选
function gdCandidates(gd, song) {
    if (!gd || !gd.ok || !gd.url) return [];
    return [{ url: gd.url, tag: 'GD直链', song }];
}

// =============== 搜索（网易云 / QQ 分开，点歌时网易优先） ===============
// 网易官方旧搜索接口兜底（频控：全局限速 + 60s 退避 + 5min 缓存）
const neDirect = {
    lastAt: 0,
    cooldownUntil: 0,
    cache: new Map()
};
const NE_DIRECT_GAP_MS = 1500;
const NE_DIRECT_COOLDOWN_MS = 60000;
const NE_CACHE_TTL_MS = 5 * 60 * 1000;

function neCacheGet(key) {
    const hit = neDirect.cache.get(key);
    if (!hit) return null;
    if (Date.now() - hit.at > NE_CACHE_TTL_MS) { neDirect.cache.delete(key); return null; }
    return hit.list;
}

function neCacheSet(key, list) {
    neDirect.cache.set(key, { at: Date.now(), list });
    if (neDirect.cache.size > 120) {
        const now = Date.now();
        for (const [k, v] of neDirect.cache) if (now - v.at > NE_CACHE_TTL_MS) neDirect.cache.delete(k);
    }
}

async function searchNeteaseDirect(keyword, offset = 0, limit = PAGE_SIZE) {
    const key = `${keyword}|${offset}|${limit}`;
    const cached = neCacheGet(key);
    if (cached) return cached;
    if (Date.now() < neDirect.cooldownUntil) return [];
    const gap = Date.now() - neDirect.lastAt;
    if (gap >= 0 && gap < NE_DIRECT_GAP_MS) {
        await new Promise(r => setTimeout(r, NE_DIRECT_GAP_MS - gap));
    }
    neDirect.lastAt = Date.now();
    try {
        const d = await jget(`https://music.163.com/api/search/get/web?s=${encodeURIComponent(keyword)}&type=1&limit=${limit}&offset=${offset}`, 12000);
        if (d && (d.code === 405 || /频繁/.test(d.msg || d.message || ''))) {
            neDirect.cooldownUntil = Date.now() + NE_DIRECT_COOLDOWN_MS;
            return [];
        }
        const songs = (d && d.result && d.result.songs) || [];
        const list = songs.map(s => ({
            id: String(s.id), name: s.name || '',
            artist: (s.artists || []).map(a => a.name).join(' & '),
            cover: s.album && s.album.picUrl ? s.album.picUrl + '?param=100y100' : '',
            duration: (s.duration || 0) / 1000, source: 'netease',
            fee: s.fee === undefined ? 0 : s.fee
        })).filter(x => x.id && x.name);
        neCacheSet(key, list);
        return list;
    } catch (e) {
        if (/timeout|aborted|fetch failed/i.test(e.message || '')) {
            neDirect.cooldownUntil = Date.now() + 10000;
        }
        return [];
    }
}

async function searchNetease(keyword, offset = 0, limit = PAGE_SIZE) {
    const cacheKey = `enh|${keyword}|${offset}|${limit}`;
    const cached = neCacheGet(cacheKey);
    if (cached) return cached;
    try {
        const d = await jget(`${API_ENHANCED}/cloudsearch?keywords=${encodeURIComponent(keyword)}&limit=${limit}&offset=${offset}&type=1`);
        const list = ((d && d.result && d.result.songs) || []).map(normalizeNeteaseSong).filter(s => s.id && s.name);
        if (list.length) { neCacheSet(cacheKey, list); return list; }
    } catch { }
    return searchNeteaseDirect(keyword, offset, limit);
}

// =============== 专辑搜索 / 曲目 ===============
async function searchAlbums(keyword, limit = 8) {
    const cacheKey = `alb|${keyword}|${limit}`;
    const cached = neCacheGet(cacheKey);
    if (cached) return cached;
    try {
        const d = await jget(`${API_ENHANCED}/cloudsearch?keywords=${encodeURIComponent(keyword)}&limit=${limit}&type=10`);
        const albums = ((d && d.result && d.result.albums) || []).map(a => ({
            id: String(a.id), name: a.name || '',
            artist: (a.artist && a.artist.name) || (a.artists || []).map(x => x.name).join(' & ') || '',
            cover: a.picUrl ? a.picUrl + '?param=100y100' : '',
            size: a.size || 0, source: 'netease'
        })).filter(x => x.id && x.name);
        if (albums.length) { neCacheSet(cacheKey, albums); return albums; }
    } catch { }
    if (Date.now() < neDirect.cooldownUntil) return [];
    const gap = Date.now() - neDirect.lastAt;
    if (gap >= 0 && gap < NE_DIRECT_GAP_MS) await new Promise(r => setTimeout(r, NE_DIRECT_GAP_MS - gap));
    neDirect.lastAt = Date.now();
    try {
        const d = await jget(`https://music.163.com/api/search/get/web?s=${encodeURIComponent(keyword)}&type=10&limit=${limit}`, 12000);
        if (d && (d.code === 405 || /频繁/.test(d.msg || d.message || ''))) {
            neDirect.cooldownUntil = Date.now() + NE_DIRECT_COOLDOWN_MS;
            return [];
        }
        const albums = ((d && d.result && d.result.albums) || []).map(a => ({
            id: String(a.id), name: a.name || '',
            artist: (a.artist && a.artist.name) || (a.artists || []).map(x => x.name).join(' & ') || '',
            cover: a.picUrl || (a.artist && a.artist.img1v1Url) || '',
            size: a.size || 0, source: 'netease'
        })).filter(x => x.id && x.name);
        neCacheSet(cacheKey, albums);
        return albums;
    } catch (e) {
        if (/timeout|aborted|fetch failed/i.test(e.message || '')) neDirect.cooldownUntil = Date.now() + 10000;
        return [];
    }
}

// 专辑曲目兼容映射（新/旧结构都认）
function normalizeAlbumSong(s) {
    if (!s) return null;
    if (s.ar || s.al || s.dt !== undefined) return normalizeNeteaseSong(s);
    return {
        id: String(s.id), name: s.name || '',
        artist: (s.artists || []).map(a => a.name).join(' & '),
        cover: s.album && s.album.picUrl ? s.album.picUrl + '?param=100y100' : '',
        duration: (s.duration || 0) / 1000, source: 'netease',
        fee: s.fee === undefined ? 0 : s.fee
    };
}

// 专辑曲目列表（.icu /album → 旧接口 /api/album/<id>）
async function getAlbumTracks(albumId) {
    const cacheKey = `albtr|${albumId}`;
    const cached = neCacheGet(cacheKey);
    if (cached) return cached;
    let songs = [];
    try {
        const d = await jget(`${API_ENHANCED}/album?id=${albumId}`);
        songs = (d && (d.songs || (d.album && d.album.songs))) || [];
    } catch { }
    if (!songs.length) {
        if (Date.now() < neDirect.cooldownUntil) return [];
        const gap = Date.now() - neDirect.lastAt;
        if (gap >= 0 && gap < NE_DIRECT_GAP_MS) await new Promise(r => setTimeout(r, NE_DIRECT_GAP_MS - gap));
        neDirect.lastAt = Date.now();
        try {
            const d = await jget(`https://music.163.com/api/album/${albumId}`, 12000);
            if (d && (d.code === 405 || /频繁/.test(d.msg || d.message || ''))) {
                neDirect.cooldownUntil = Date.now() + NE_DIRECT_COOLDOWN_MS;
                return [];
            }
            songs = (d && ((d.album && d.album.songs) || d.songs)) || [];
        } catch (e) {
            if (/timeout|aborted|fetch failed/i.test(e.message || '')) neDirect.cooldownUntil = Date.now() + 10000;
            return [];
        }
    }
    const tracks = songs.map(normalizeAlbumSong).filter(s => s && s.id && s.name);
    neCacheSet(cacheKey, tracks);
    return tracks;
}

async function searchQQ(keyword, offset = 0, limit = PAGE_SIZE) {
    const page = Math.floor(offset / limit) + 1;
    try {
        return (await qqSearchSongsRaw(keyword, limit, page)).map(qqSongToStandard).filter(s => s.id && s.name);
    } catch { return []; }
}

async function searchSongsPage(keyword, offset, limit) {
    const [ne, qq] = await Promise.all([
        searchNetease(keyword, offset, limit),
        searchQQ(keyword, offset, limit)
    ]);
    const seen = new Set();
    const merged = [];
    [...ne, ...qq].forEach(s => {
        const k = `${s.name.toLowerCase()}|${s.artist.toLowerCase()}`;
        if (seen.has(k)) return;
        seen.add(k);
        merged.push(s);
    });
    return merged;
}

// 对候选池按「歌名 + 歌手 + 原唱/热度」排序
function rankSongs(pool, keyword, opts = {}) {
    const raw = cleanKeyword(keyword);
    const tokens = tokenize(raw);
    const artistIndex = opts.artistIndex || buildArtistIndex(pool);
    const hintArtists = opts.hintArtists || null;
    const titleStats = opts.titleStats || buildTitleStats(pool, tokens);
    return (pool || []).map((song, idx) => {
        const info = matchInfo(song, tokens, raw, { artistIndex, hintArtists, titleStats });
        return { song, score: info.score, info, idx };
    }).sort((a, b) =>
        Number(b.info.qualified) - Number(a.info.qualified)
        || Number(a.info.liveAcc) - Number(b.info.liveAcc)   // 非 live 排前
        || b.info.score - a.info.score
        || Number(b.info.preferOriginal) - Number(a.info.preferOriginal)
        || songPop(b.song) - songPop(a.song)
        || Number(b.info.exactName) - Number(a.info.exactName)
        || a.idx - b.idx
    );
}

// 网易候选：合格 + 同一录音去重
function pickNeteaseCandidates(songs, keyword, limit = NET_EASE_MAX_TRIES, opts = {}) {
    const seen = new Set();
    const out = [];
    for (const x of rankSongs(songs, keyword, opts)) {
        if (!x.info.qualified) continue;
        const key = candidateKey(x.song);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(x);
        if (out.length >= limit) break;
    }
    return out;
}

// QQ 结果中筛出与参照曲「名字 + 歌手 + 版本」完全一致的版本
function qqEquivalentCandidates(ref, songs, limit = QQ_MAX_TRIES) {
    const seen = new Set();
    const out = [];
    for (const s of (songs || [])) {
        const id = String(s.id);
        if (seen.has(id)) continue;
        if (!nameConsistent(ref, s)) continue;
        if (!versionConsistent(ref, s)) continue;
        if (!artistConsistent(ref, s)) continue;
        seen.add(id);
        out.push(s);
    }
    out.sort((a, b) =>
        Math.abs((Number(a.duration) || 0) - (Number(ref.duration) || 0))
        - Math.abs((Number(b.duration) || 0) - (Number(ref.duration) || 0))
    );
    return out.slice(0, limit);
}

async function findQqEquivalents(ref, limit = QQ_MAX_TRIES) {
    if (!ref || !ref.name) return [];
    const queries = [];
    const searchName = baseName(ref.name) || ref.name;
    if (ref.artist) queries.push(`${searchName} ${ref.artist}`);
    queries.push(searchName);
    if (searchName !== ref.name) queries.push(ref.name);
    const pool = [];
    const seen = new Set();
    const lists = await Promise.all([...new Set(queries)].map(q => searchQQ(q, 0, PAGE_SIZE)));
    for (const list of lists) {
        for (const s of list) {
            const id = String(s.id);
            if (seen.has(id)) continue;
            seen.add(id);
            pool.push(s);
        }
    }
    return qqEquivalentCandidates(ref, pool, limit);
}

// 用歌手目录反查网易云歌曲（.icu 挂了走官方旧接口）
async function findNeteaseByArtist(ref, limit = 3) {
    if (!ref || !ref.name || !ref.artist) return [];
    const refArtists = splitArtists(ref.artist);
    const artistQuery = (refArtists[0] || String(ref.artist)).trim() || String(ref.artist);
    const artistNorm = normText(artistQuery);
    const pickArtist = (list) => {
        const arr = list || [];
        return arr.find(a => normText(a.name) === artistNorm)
            || arr.find(a => (a.alias || a.alia || []).some(x => normText(x) === artistNorm))
            || arr.find(a => {
                const n = normText(a.name);
                return n && (artistNorm.includes(n) || n.includes(artistNorm));
            }) || null;
    };
    let artistId = null;
    try {
        const d = await jget(`${API_ENHANCED}/cloudsearch?keywords=${encodeURIComponent(artistQuery)}&type=100&limit=10`);
        const best = pickArtist((d && d.result && d.result.artists) || []);
        if (best) artistId = best.id;
    } catch { }
    if (!artistId) {
        try {
            const d = await jget(`https://music.163.com/api/search/get/web?s=${encodeURIComponent(artistQuery)}&type=100&limit=10`, 12000);
            const best = pickArtist((d && d.result && d.result.artists) || []);
            if (best) artistId = best.id;
        } catch { }
    }
    if (!artistId) return [];
    try {
        const d = await jget(`${API_ENHANCED}/artist/songs?id=${artistId}&order=hot&limit=100`);
        const songs = ((d && d.songs) || []).map(normalizeNeteaseSong);
        const matches = filterArtistMatches(ref, songs);
        if (matches.length) {
            matches.sort((a, b) =>
                (Number(a.fee) === 0 ? 0 : 1) - (Number(b.fee) === 0 ? 0 : 1)
                || Math.abs((Number(a.duration) || 0) - (Number(ref.duration) || 0))
                - Math.abs((Number(b.duration) || 0) - (Number(ref.duration) || 0))
            );
            return matches.slice(0, limit);
        }
    } catch { }
    try {
        const d = await jget(`https://music.163.com/api/artist/top/song?id=${artistId}&order=hot&limit=100`, 12000);
        const songs = ((d && d.songs) || []).map(normalizeNeteaseSong);
        const matches = filterArtistMatches(ref, songs);
        matches.sort((a, b) =>
            (Number(a.fee) === 0 ? 0 : 1) - (Number(b.fee) === 0 ? 0 : 1)
            || Math.abs((Number(a.duration) || 0) - (Number(ref.duration) || 0))
            - Math.abs((Number(b.duration) || 0) - (Number(ref.duration) || 0))
        );
        return matches.slice(0, limit);
    } catch { return []; }
}

// 歌手目录反查的候选过滤（新/旧接口共用）
function filterArtistMatches(ref, songs) {
    return songs.filter(s =>
        nameConsistent(ref, s)
        && versionConsistent(ref, s)
        && artistContains(ref, s)
    );
}

// 收藏/历史重播：候选池里只保留与保存的「歌名+歌手」严格一致（同名、同版本、同歌手集合）的候选。
// 旧记录可能没有歌手（条目 identity 只有歌名），此时至少要求同名同版本，不凭排名猜不同歌手。
function filterLibrarySongMatches(entry, songs) {
    if (!entry || !entry.name) return [];
    return (songs || []).filter(s => {
        if (!s || !s.name) return false;
        if (!nameConsistent(entry, s)) return false;
        if (!versionConsistent(entry, s)) return false;
        const artist = String(entry.artist || '').trim();
        if (artist) return artistConsistent(entry, s);
        return normText(entry.name) === normText(s.name);
    });
}

// =============== FM 相似歌推荐 ===============
const simiBreaker = { until: 0 };

// 本地代理探测（顺序：config → 环境变量 → Windows 注册表）
let proxyAddrCache = { at: 0, value: null, manual: false };
let manualProxyAddr = null;

function parseProxyStr(s) {
    const str = String(s || '').trim();
    if (!str) return null;
    const m = str.match(/(?:^[a-z0-9]+:\/\/)?((?:\d{1,3}(?:\.\d{1,3}){3})|(?:\[[0-9a-f:]+\])|(?:[\w.-]+)):(\d{2,5})/i);
    if (!m) return null;
    return { host: m[1].replace(/^\[|\]$/g, ''), port: Number(m[2]) };
}

async function queryWinSystemProxy() {
    if (process.platform !== 'win32') return null;
    try {
        const { execFile } = require('child_process');
        const run = (args) => new Promise((res, rej) =>
            execFile('reg', args, { windowsHide: true, timeout: 5000 }, (e, so) => e ? rej(e) : res(String(so))));
        const en = await run(['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings', '/v', 'ProxyEnable']);
        if (!/0x1\b/.test(en)) return null;
        const sv = await run(['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings', '/v', 'ProxyServer']);
        const m = sv.match(/ProxyServer\s+REG_SZ\s+(\S+)/);
        return m ? parseProxyStr(m[1]) : null;
    } catch { return null; }
}

async function getProxyAddr() {
    if (manualProxyAddr) return parseProxyStr(manualProxyAddr);
    if (Date.now() - proxyAddrCache.at < 10 * 60 * 1000) return proxyAddrCache.value;
    proxyAddrCache.at = Date.now();
    proxyAddrCache.value = null;
    const envP = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
    if (envP) proxyAddrCache.value = parseProxyStr(envP);
    if (!proxyAddrCache.value) proxyAddrCache.value = await queryWinSystemProxy();
    return proxyAddrCache.value;
}

// 通过 HTTP 代理 CONNECT 隧道发 HTTPS GET
function proxiedGet(url, timeoutMs = 10000) {
    return getProxyAddr().then(proxy => new Promise((resolve, reject) => {
        if (!proxy) return reject(new Error('未找到可用代理（config.proxy 或系统代理）'));
        const u = new URL(url);
        const rq = http.request({
            host: proxy.host, port: proxy.port, method: 'CONNECT',
            path: `${u.hostname}:443`,
            headers: { Host: `${u.hostname}:443` },
            timeout: timeoutMs
        });
        rq.on('connect', (res, sock) => {
            if (res.statusCode !== 200) { sock.destroy(); return reject(new Error('代理 CONNECT ' + res.statusCode)); }
            const hq = https.request({
                host: u.hostname, path: u.pathname + u.search, method: 'GET',
                headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept': 'application/json' },
                socket: sock, servername: u.hostname, timeout: timeoutMs
            }, rs => {
                let buf = '';
                rs.setEncoding('utf8');
                rs.on('data', c => {
                    buf += c;
                    if (buf.length > 3 * 1024 * 1024) { rs.destroy(); reject(new Error('响应过大')); }
                });
                rs.on('end', () => resolve(buf));
            });
            hq.on('error', e => reject(e));
            hq.on('timeout', () => hq.destroy(new Error('代理请求超时')));
            hq.end();
        });
        rq.on('error', e => reject(e));
        rq.on('timeout', () => rq.destroy(new Error('代理连接超时')));
        rq.end();
    }));
}

function fmSongTitle(song) {
    if (!song || typeof song !== 'object') return '';
    return normText(song.name != null ? song.name : (song.title != null ? song.title : song.song));
}

// 歌手 token：按 & , 、 / 拆开分别 normText，使「Pandora」与「Pandora & K-Slim」能被识别为同一参与歌手。
function fmArtistTokens(song) {
    if (!song || typeof song !== 'object') return [];
    const raw = song.artist != null && song.artist !== ''
        ? song.artist
        : (song.artists != null && song.artists !== '' ? song.artists : song.ar);
    return String(libraryArtistText(raw) || '')
        .split(/[&,，、\/]+/)
        .map(x => normText(x))
        .filter(Boolean);
}

/** FM 历史判重 key：source:id（兼容旧记录）+ 同名同歌手的每个歌手 token；缺歌手写通配 `*`。 */
function fmHistoryKeys(song) {
    if (!song || typeof song !== 'object') return [];
    const keys = [];
    const src = normQueueSource(song.source) || 'netease';
    const id = song.id == null ? '' : String(song.id).trim();
    if (id) keys.push(`${src}:${id}`);
    const title = fmSongTitle(song);
    if (title) {
        const tokens = Array.from(new Set(fmArtistTokens(song)));
        if (tokens.length) for (const t of tokens) keys.push(`${FM_SONG_KEY_PREFIX}${title}|${t}`);
        else keys.push(`${FM_SONG_KEY_PREFIX}${title}|*`);
    }
    return keys;
}

/**
 * 候选是否和已播历史是同一首歌：同名且歌手 token 有交集（任一为空则按同名）。
 * 同一首歌在网易常有多条不同 ID 的发行版本（如 Aqua《My Oh My》两条），不能只按 source:id 判重。
 */
function fmSongSeen(playedHistory, song) {
    if (!Array.isArray(playedHistory) || !playedHistory.length) return false;
    const title = fmSongTitle(song);
    if (!title) return false;
    const prefix = `${FM_SONG_KEY_PREFIX}${title}|`;
    const tokens = fmArtistTokens(song);
    for (const key of playedHistory) {
        if (typeof key !== 'string' || !key.startsWith(prefix)) continue;
        const artist = key.slice(prefix.length);
        if (artist === '*' || tokens.length === 0 || tokens.includes(artist)) return true;
    }
    return false;
}

function pickFromPool(list, playedHistory) {
    if (!list || list.length === 0) return null;
    const recent = new Set(playedHistory);
    const fresh = list.filter(s => s && !fmSongSeen(playedHistory, s)
        && !(s.id && recent.has(`${normQueueSource(s.source) || 'netease'}:${s.id}`)));
    if (fresh.length === 0) return null;
    return fresh[Math.floor(Math.random() * fresh.length)];
}

// 歌手是否重合（多人也算；任一方向子串包含即算）
function artistOverlap(a, b) {
    const norm = s => String(s || '').toLowerCase().replace(/\s+/g, '');
    const split = s => String(s || '').split(/[&,\/、]/).map(x => norm(x)).filter(Boolean);
    const la = split(a), lb = split(b);
    return la.some(x => lb.some(y =>
        x && y && (x.includes(y) || y.includes(x))
    ));
}

async function searchPlaylists(keyword, limit = 6) {
    const d = await jget(`${API_ENHANCED}/search?type=1000&keywords=${encodeURIComponent(keyword)}&limit=${limit}`);
    return (d && d.result && d.result.playlists) || [];
}

async function getPlaylistTracks(pid) {
    const d = await jget(`${API_ENHANCED}/playlist/detail?id=${encodeURIComponent(String(pid))}`, 25000);
    const pl = d && (d.playlist || (d.result && d.result.playlist));
    return (pl && pl.tracks) || [];
}

// 歌单相似歌：搜包含种子歌的歌单，抽跨歌手歌
async function getPlaylistSimilar(song, playedHistory) {
    const seedArtist = song.artist || '';
    const recent = new Set(playedHistory);

    let playlists = [];
    for (const kw of [`${song.name} ${seedArtist}`.trim(), song.name]) {
        try { playlists = await searchPlaylists(kw, 6); } catch { }
        if (playlists.length > 0) break;
    }
    if (playlists.length === 0) return null;

    const shuffled = playlists.slice().sort(() => Math.random() - 0.5).slice(0, 3);
    const pool = [];
    for (const p of shuffled) {
        try {
            const tracks = await getPlaylistTracks(p.id);
            pool.push(...tracks);
        } catch { }
    }
    if (pool.length === 0) return null;

    const eligible = pool.filter(t => {
        if (!t || !t.id) return false;
        if (String(t.id) === String(song.id)) return false;
        const artist = (t.ar || []).map(a => a.name).join(' & ');
        if (artistOverlap(artist, seedArtist)) return false;
        if (isCoverTitle(t.name)) return false;
        if (/(?:钢琴|纯音乐|伴奏|铃声|现场|变速|改编|翻唱|instrumental|karaoke|piano\s*ver|(?:^|[\s\-–—()（）])live(?:[\s\-–—()（）]|$)|remix|slowed|reverb|sped\s*up|\d\.\d×)/i.test(t.name)) return false;
        const seedCore = normText(song.name || '');
        if (seedCore && normText(t.name).includes(seedCore)) return false;
        const cand = { name: t.name, artist, source: 'netease', id: t.id };
        return !recent.has(`netease:${t.id}`) && !fmSongSeen(playedHistory, cand);
    });
    if (eligible.length === 0) return null;

    const pick = pickFromPool(eligible.map(normalizeNeteaseSong), playedHistory);
    if (!pick) return null;
    return Object.assign(pick, { _tag: '相似·歌单' });
}

async function getFmNextSong(song, playedHistory) {
    // 种子本身也视为“已播”：即使调用方还没把当前 np 写进历史，也不能把它（含同名同歌手的其他发行版本）再选回来。
    const recentHistory = (Array.isArray(playedHistory) ? playedHistory : []).concat(fmHistoryKeys(song));
    let neId = null;
    if (song.source === 'netease') neId = song.id;
    else {
        try {
            const results = await searchNetease(`${song.name} ${song.artist}`, 0, 10);
            if (results.length > 0) neId = results[0].id;
        } catch { }
    }

    if (neId) {
        // ① simi 相似歌（网易官方推荐，匿名直连 + 代理备用）
        let simiSongs = null, simiTag = '';
        try {
            const d = await jget(`${API_ENHANCED}/simi/song?id=${neId}`);
            simiSongs = (d && d.songs) || [];
            if (simiSongs.length > 0) simiTag = '相似·网易';
        } catch { }
        if ((!simiSongs || simiSongs.length === 0) && Date.now() >= simiBreaker.until) {
            try {
                if (SIMI_PROXY_BASE) {
                    const raw = await proxiedGet(`${SIMI_PROXY_BASE}/simi?songid=${neId}`, 10000);
                    const d = JSON.parse(raw);
                    simiSongs = (d && d.songs) || [];
                    simiTag = '相似·代理';
                    simiBreaker.until = 0;
                }
            } catch (e) {
                simiBreaker.until = Date.now() + 10 * 60 * 1000;
            }
        }
        if (simiSongs && simiSongs.length > 0) {
            const recent = new Set(recentHistory);
            const feeOf = s => (s.privilege && s.privilege.fee !== undefined ? s.privilege.fee : (s.fee === undefined ? 0 : s.fee));
            const pick = simiSongs.find(s => {
                if (!s || !s.id) return false;
                if (String(s.id) === String(neId)) return false;
                if (recent.has(`netease:${s.id}`)) return false;
                const artist = ((s.artists || s.ar || [])).map(a => a.name).join(' & ');
                if (fmSongSeen(recentHistory, { name: s.name, artist, source: 'netease', id: s.id })) return false;
                if (isCoverTitle(s.name)) return false;
                return !/(?:live|现场|演唱会|伴奏|纯音乐|instrumental|remix|混音|dj|acoustic|不插电|demo|钢琴|翻唱)/i.test(s.name);
            });
            if (pick) {
                return {
                    id: String(pick.id), name: pick.name,
                    artist: ((pick.artists || pick.ar || [])).map(a => a.name).join(' & '),
                    cover: (pick.al && pick.al.picUrl) || (pick.album && pick.album.picUrl) || '',
                    duration: (pick.duration || pick.dt || 0) / 1000,
                    source: 'netease', fee: feeOf(pick),
                    _tag: simiTag
                };
            }
        }

        // ② 歌单相似歌
        const simSong = await getPlaylistSimilar(song, recentHistory);
        if (simSong) return simSong;

        // ③ 同歌手热门（兜底）
        try {
            const detail = await jget(`${API_ENHANCED}/song/detail?ids=${neId}`);
            const artistId = detail && detail.songs && detail.songs[0] && detail.songs[0].ar && detail.songs[0].ar[0] && detail.songs[0].ar[0].id;
            if (artistId) {
                const d = await jget(`${API_ENHANCED}/artist/songs?id=${artistId}&order=hot&limit=50`);
                const list = ((d && d.songs) || []).filter(s => String(s.id) !== String(neId));
                if (list.length > 0) {
                    const pick = pickFromPool(list.map(normalizeNeteaseSong), recentHistory);
                    if (pick) return Object.assign(pick, { _tag: '同歌手' });
                }
            }
        } catch { }
    }

    // ④ QQ 兜底
    if (song.source === 'qqmusic' && song.artist) {
        try {
            const raw = await qqSearchSongsRaw(song.artist, 30, 1);
            const list = raw.filter(s => String(s.mid || s.songmid || s.id) !== String(song.id));
            const pick = pickFromPool(list.map(qqSongToStandard), recentHistory);
            if (pick) return Object.assign(pick, { _tag: 'QQ兜底' });
        } catch { }
    }
    return null;
}

// =============== 音乐管理器 ===============
function neteaseOuterUrl(id) { return `https://music.163.com/song/media/outer/url?id=${encodeURIComponent(String(id))}`; }
function qqPageUrl(mid) { return `https://y.qq.com/n/ryqq/songDetail/${encodeURIComponent(String(mid))}`; }

// 官方原生队列的 source 命名兼容：队列事件里的 QQ 可能在 np/页面里写作 qqmusic / tencent / qq。
function normQueueSource(src) {
    const s = String(src == null ? '' : src).trim().toLowerCase();
    if (!s) return '';
    if (s === 'qq' || s === 'qqmusic' || s === 'tencent' || s === 'tencent_music') return 'qqmusic';
    if (s === 'netease' || s === 'netease_music' || s === '163') return 'netease';
    return s;
}

function queueArtistText(music) {
    if (!music || typeof music !== 'object') return '';
    const info = music.info && typeof music.info === 'object' ? music.info : null;
    const raw = (info && (info.artists || info.artist || info.singer)) || music.artists || music.artist || music.ar || '';
    if (Array.isArray(raw)) {
        return raw.map(x => {
            if (typeof x === 'string') return x;
            if (x && typeof x === 'object') return String(x.name || x.nickname || x.title || '').trim();
            return '';
        }).filter(Boolean).join(' & ');
    }
    if (raw && typeof raw === 'object') return String(raw.name || raw.nickname || raw.title || '').trim();
    return String(raw || '').trim();
}

function queueSongTitle(song) {
    return String(song && (song.name || song.title || song.song) || '').trim();
}

function queueMusicMatches(a, b) {
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
    const aId = a.id == null ? '' : String(a.id);
    const bId = b.id == null ? '' : String(b.id);
    if (aId && bId && aId === bId) {
        const as = normQueueSource(a.source), bs = normQueueSource(b.source);
        if (!as || !bs || as === bs) return true;
    }
    const an = normText(a.name), bn = normText(b.name);
    return !!an && an === bn;
}

// 交给 DRRR 服务器解析的歌曲页面（非直链，服务器会自行取播放地址）。
function queuePageUrlForSong(song) {
    if (!song) return '';
    const src = normQueueSource(song.source);
    const id = song.id == null ? '' : String(song.id);
    const share = String(song.shareURL || '').trim();
    if (src === 'netease' && id) {
        if (/^https?:\/\/music\.163\.com\/(?:#\/)?song\b/i.test(share)) return share;
        return `https://music.163.com/song?id=${encodeURIComponent(id)}`;
    }
    if (src === 'qqmusic' && id) {
        if (/^https?:\/\/(?:y\.qq\.com|i\.y\.qq\.com)\//i.test(share)) return share;
        return qqPageUrl(id);
    }
    if (/^https?:\/\//i.test(share)) return share;
    return '';
}

// 队列失败重试/延后标记用的歌曲身份。只信任「歌名 + 歌手」，source/id/shareURL 仅作为解析提示。
function queueSongIdentity(song) {
    if (!song || typeof song !== 'object') return null;
    const entry = normalizeLibraryEntry(song) || {};
    const name = String(entry.name || queueSongTitle(song) || '').trim();
    const artist = String(entry.artist || '').trim();
    if (!name) return null;
    const src = normQueueSource(entry.source || song.source);
    const id = entry.id != null ? String(entry.id)
        : (song.id != null && (src === 'netease' || src === 'qqmusic') ? String(song.id) : '');
    return {
        name,
        artist,
        source: src,
        id,
        shareURL: String(song.shareURL || '').trim()
    };
}

function queueIdentityKey(song) {
    const s = queueSongIdentity(song);
    if (!s || !s.name || !s.artist) return '';
    return librarySongKey({ name: s.name, artist: s.artist });
}

// 队列事件里的 name 常是「歌名 - 歌手」而原歌曲对象只有歌名；优先按归一化身份比较，缺歌手时退回原有匹配。
function queueSongsSame(a, b) {
    const ka = queueIdentityKey(a);
    const kb = queueIdentityKey(b);
    if (ka && kb && ka === kb) return true;
    return queueMusicMatches(a, b);
}

class MusicManager {
    constructor(opts) {
        this.client = opts.client;
        this.config = opts.config;
        this.log = opts.log || (() => { });
        this.emit = opts.emit || (() => { });
        const mc = (this.config && this.config.music) || {};
        const trimBase = (v) => String(v || '').trim().replace(/\/+$/, '');
        if (mc.apiBase) API_ENHANCED = trimBase(mc.apiBase);
        if (mc.qqApiBase) QQ_API = trimBase(mc.qqApiBase);
        if (mc.icuApiBase) MUSIC_API = trimBase(mc.icuApiBase);
        if (mc.gdApiBase) GD_API = trimBase(mc.gdApiBase);
        SIMI_PROXY_BASE = trimBase(mc.simiProxyUrl || process.env.DENPARA_SIMI_PROXY_URL || '');
        manualProxyAddr = (opts.config && (opts.config.proxy
            || (opts.config.music && opts.config.music.simiProxy))) || null;
        this._sendMe = opts.sendMe || null;
        this._onShared = opts.onShared || null;
        this._onHistory = opts.onHistory || null;
        this.provider = opts.provider || null;
        this._probeAnonymous = typeof opts.probeAnonymous === 'function' ? opts.probeAnonymous : null;
        // 由 AccountRuntime 注入：等待本账号的 np 变化事件（纯内存 wait），点歌确认不再请求房间接口
        this._waitForNpChange = typeof opts.waitForNpChange === 'function' ? opts.waitForNpChange : null;
        this.dataDir = opts.dataDir || null;
        this.isSending = false;
        this._requestAt = new Map();
        this.lastPlayed = null;
        // 官方原生队列的本机镜像：只记录本机看到的 playlist-add / music 事件，不代表服务器完整队列。
        this.queue = { items: [], serverCount: null, updatedAt: 0, currentSig: '' };
        this._queueReservations = [];
        this._queueWaiters = new Map();
        this._queueSeq = 0;
        this._enqueueChain = Promise.resolve();
        this._userEnqueueDepth = 0;
        // 官方队列失败处理：只记录本机最近入队的歌曲/链接，用于“缺少信息”换源重试与“已延后”的 FM 兜底。
        const failTiming = (opts.queueFailureTiming && typeof opts.queueFailureTiming === 'object') ? opts.queueFailureTiming : {};
        const timingMs = (v, fallback, min) => {
            const n = Number(v);
            return Number.isFinite(n) && n > 0 ? Math.max(min, n) : fallback;
        };
        this._queueRetryDebounceMs = timingMs(failTiming.retryDebounceMs, QUEUE_RETRY_DEBOUNCE_MS, 20);
        this._queueDeferredGraceMs = timingMs(failTiming.deferredGraceMs, QUEUE_FM_WATCH_MS, 40);
        this._queueFmWatchMs = timingMs(failTiming.fmWatchMs, QUEUE_FM_WATCH_MS, 40);
        this._queueFmWatchRearmMs = timingMs(failTiming.fmWatchRearmMs, QUEUE_FM_WATCH_REARM_MS, 10);
        this._queueFmRecoveryCooldownMs = timingMs(failTiming.fmRecoveryCooldownMs, QUEUE_FM_RECOVERY_COOLDOWN_MS, 50);
        this._queueLedger = [];
        this._queueLedgerSeq = 0;
        this._queueEpoch = 0;
        this._queueRetryTimers = new Map();
        this._queueRetryInFlight = new Set();
        this._queueRetries = new Map();
        this._pendingDeferred = new Map();
        this._lastQueueClear = { at: 0, head: null };
        this._lastQueueFailureAt = 0;
        this._lastQueueFailureSong = null;
        this._musicStartSeq = 0;
        this._fmFailureWatch = null;
        this._fmRecoveryAt = 0;
        this.fm = {
            enabled: false, seed: null, timer: null, failCount: 0, playedHistory: [],
            adding: false, addedForNpSig: '', lastNpSig: ''
        };
        this._fmNextProvider = typeof opts.fmNextSong === 'function' ? opts.fmNextSong : getFmNextSong;
        this.albumQ = null;
        this._albumTimer = null;
        this._albumTicking = false;
        this._albumPlaying = false;
        this._albumTickMs = 7000;
        this._albumStatePath = opts.albumStatePath || path.join(__dirname, '..', 'data', 'album-resume.json');
    }

    // 以 /me 小字样式发送房间通知
    async _notify(text) {
        if (this._sendMe) {
            try { await this._sendMe(text); return; } catch { }
        }
        try { await this.client.sendMe(text); } catch { }
    }

    /** 取渲染后的点歌指令自定义自动回复；不可回复、留空或渲染后为空返回 '' */
    _commandReplyText(commandId, talk, vars = null) {
        if (!BotCommands.isReplyable(commandId)) return '';
        const ai = this.config && this.config.ai;
        const replies = ai && ai.commandReplies;
        if (!replies || typeof replies !== 'object' || Array.isArray(replies)) return '';
        const tpl = replies[commandId];
        if (typeof tpl !== 'string') return '';
        const trimmed = tpl.trim();
        if (!trimmed) return '';
        const userName = String((talk && talk.from && talk.from.name) || '');
        return BotCommands.renderCommandReply(trimmed, userName, vars).trim();
    }

    /** 发送点歌指令自定义回复：普通公开消息，遵守 ai.meMode（未注入 sendAsBot 时直接按 meMode 发送） */
    async _sendCustomCommandReply(commandId, talk, vars = null) {
        const custom = this._commandReplyText(commandId, talk, vars);
        if (!custom) return false;
        try {
            if (typeof this._sendAsBot === 'function') {
                await this._sendAsBot(custom);
            } else {
                const ai = (this.config && this.config.ai) || {};
                await this.client.sendMessage(custom, { quiet: ai.meMode !== false });
            }
        } catch (e) {
            this.log(`⚠️ 自定义点歌指令回复发送失败: ${e.message}`);
        }
        return true;
    }

    /** 取渲染后的自定义失败回复；未开启或模板留空返回 '' */
    _commandFailureReplyText(commandId, talk) {
        if (!BotCommands.isFailureReplyable(commandId)) return '';
        const ai = this.config && this.config.ai;
        const all = ai && ai.commandFailureReplies;
        const item = all && typeof all === 'object' && !Array.isArray(all) ? all[commandId] : null;
        if (!item || typeof item !== 'object' || item.enabled !== true || typeof item.text !== 'string') return '';
        const trimmed = item.text.trim();
        if (!trimmed) return '';
        const userName = String((talk && talk.from && talk.from.name) || '');
        return BotCommands.renderCommandReply(trimmed, userName).trim();
    }

    /**
     * 点歌指令失败回复（逐指令开关）：
     * - 未开启：完全不回复（含原来会发的错误提示）
     * - 开启且模板非空：用普通公开消息替代原错误提示，遵守 ai.meMode
     * - 开启但模板留空：回退原 fallbackText（原错误提示）；fallbackText 为空时保持静默
     * @returns {Promise<boolean>} 是否实际发送了任意失败回复
     */
    async _sendCommandFailure(commandId, talk, fallbackText) {
        const ai = (this.config && this.config.ai) || {};
        const all = ai.commandFailureReplies;
        const item = all && typeof all === 'object' && !Array.isArray(all) ? all[commandId] : null;
        if (!item || typeof item !== 'object' || item.enabled !== true) return false;
        const custom = this._commandFailureReplyText(commandId, talk);
        if (custom) {
            try {
                if (typeof this._sendAsBot === 'function') {
                    await this._sendAsBot(custom);
                } else {
                    await this.client.sendMessage(custom, { quiet: ai.meMode !== false });
                }
            } catch (e) {
                this.log(`⚠️ 自定义点歌失败回复发送失败: ${e.message}`);
            }
            return true;
        }
        const fb = String(fallbackText == null ? '' : fallbackText);
        if (!fb) return false;
        try { await this.client.sendMessage(fb, { quiet: true }); } catch { }
        return true;
    }

    get cfg() {
        if (!this.config.music) this.config.music = { autoPlay: true, directMode: true, requestCooldownSec: 5, fmRoam: false };
        return this.config.music;
    }

    /** FM 漫游总开关：只有显式开启（music.fmRoam === true）才允许启动/继续 FM；默认关闭 */
    get fmRoamAllowed() {
        return this.cfg.fmRoam === true;
    }

    // 点歌冷却按发言人隔离；requestCooldownSec=0 真正关闭冷却（旧版行为）。
    _allowSongRequest(talk) {
        const raw = this.cfg.requestCooldownSec;
        const sec = (raw === undefined || raw === null || raw === '') ? 5 : Number(raw);
        const waitMs = Number.isFinite(sec) && sec > 0 ? sec * 1000 : 0;
        if (!waitMs) return true;
        const f = (talk && talk.from) || {};
        const key = String(f.id || f.name || 'unknown');
        const now = Date.now();
        if (!(this._requestAt instanceof Map)) this._requestAt = new Map();
        const last = this._requestAt.get(key) || 0;
        if (now - last < waitMs) return false;
        this._requestAt.set(key, now);
        if (this._requestAt.size > 500) {
            for (const [k, at] of this._requestAt) if (now - at >= waitMs) this._requestAt.delete(k);
        }
        return true;
    }

    get fmStatus() {
        const titles = new Set();
        for (const key of this.fm.playedHistory) {
            if (typeof key !== 'string' || !key.startsWith(FM_SONG_KEY_PREFIX)) continue;
            const title = key.slice(FM_SONG_KEY_PREFIX.length).split('|')[0];
            if (title) titles.add(title);
        }
        return {
            enabled: this.fm.enabled,
            seed: this.fm.seed ? `${this.fm.seed.name} - ${this.fm.seed.artist}` : null,
            played: titles.size
        };
    }

    _thirdPartyEnabled() {
        return this.cfg.directMode !== false;
    }

    // 关闭第三方直链后只发官方页面/官方匿名地址；仍保留“网易优先、QQ 最后兜底”。
    async _playOfficialOnly(song, fmTag) {
        let lastError = '';
        if (song.source === 'netease' && song.id) {
            const page = `https://music.163.com/song?id=${encodeURIComponent(String(song.id))}`;
            const r = await this._playCandidates([{ url: page, tag: '网易页面', song }], fmTag);
            if (r.ok) return r;
            lastError = r.error;

            const qqs = await findQqEquivalents(song, QQ_MAX_TRIES);
            if (!qqs.length) return { ok: false, error: lastError || '官方网易页面未能播放' };
            for (const q of qqs) {
                const official = await this._tryOfficialFull(q, fmTag);
                if (official.ok) return official.result;
            }
            const anonCandidates = [];
            for (const q of qqs) {
                const url = await resolveQQAnonymous(q.id);
                if (url) anonCandidates.push({ url, tag: 'QQ-匿名128k', song: Object.assign({}, q, { _tag: fmTag }) });
            }
            if (anonCandidates.length) {
                const ar = await this._playCandidates(anonCandidates, fmTag);
                if (ar.ok) return ar;
                lastError = ar.error;
            }
            const pr = await this._playCandidates(
                qqs.map(q => ({ url: qqPageUrl(q.id), tag: 'QQ等价', song: Object.assign({}, q, { _tag: fmTag }) })),
                fmTag
            );
            return pr.ok ? pr : { ok: false, error: lastError || pr.error || '网易页面和 QQ 官方链接均未能播放' };
        }
        if (song.source === 'qqmusic' && song.id) {
            const anon = await resolveQQAnonymous(song.id);
            if (anon) {
                const ar = await this._playCandidates([{ url: anon, tag: 'QQ-匿名128k', song }], fmTag);
                if (ar.ok) return ar;
                lastError = ar.error;
            }
            const pr = await this._playCandidates([{ url: qqPageUrl(song.id), tag: 'QQ页面', song }], fmTag);
            return pr.ok ? pr : { ok: false, error: lastError || pr.error || 'QQ 官方链接未能播放' };
        }
        if (song.shareURL) {
            return await this._playCandidates([{ url: song.shareURL, tag: '分享页', song }], fmTag);
        }
        return { ok: false, error: '没有可用的官方点播链接' };
    }

    // 只用匿名接口判断“是否拿不到完整播放/仅试听”：不改变选歌，也不把官方源用于普通完整曲。
    async _hasAnonymousFullPlayback(song) {
        if (this._probeAnonymous) {
            try { return !!(await this._probeAnonymous(song)); } catch { return false; }
        }
        if (!song) return false;
        if (song.source === 'netease') {
            try {
                const p = await probeNetease(song);
                return !!(p && p.playable);
            } catch { return false; }
        }
        if (song.source === 'qqmusic') {
            try { return !!(await resolveQQAnonymous(song.id)); } catch { return false; }
        }
        return false;
    }

    /**
     * 对已经选定的歌曲，尝试“官方优先补源”（仅当对应平台有登录态且匿名拿不到完整源）：
     * A. 官方 Socket RPC 取真实播放地址 → 提交房间 → np 完整确认；
     * B. 提交原始歌曲页面 → 房间解析 → np 完整确认；
     * 两者都失败后返回 attempted:true，由调用方继续原播放链。
     * 不改变选歌结果，也不接受试听版本当作成功。
     */
    async _tryOfficialFull(song, fmTag) {
        const provider = this.provider;
        if (!provider || typeof provider.isLoggedIn !== 'function' || !song) {
            return { attempted: false, ok: false };
        }
        if (!song.id) return { attempted: false, ok: false };
        if (!provider.isLoggedIn(song.source)) return { attempted: false, ok: false };
        if (await this._hasAnonymousFullPlayback(song)) return { attempted: false, ok: false };

        const label = song.source === 'netease' ? '网易云' : (song.source === 'qqmusic' ? 'QQ 音乐' : '');
        if (!label) return { attempted: false, ok: false };
        this.log(`🌐 匿名无完整源，优先尝试官方 ${label}：${song.name} - ${song.artist}`);
        let lastError = '';
        let directUrl = '';
        if (song.source === 'netease') {
            try {
                const data = await provider.requestNeteaseSong(song.id, QUALITY);
                directUrl = normalizeAudioUrl(data && data.url);
                if (!directUrl) lastError = '官方网易云未返回可用的 HTTPS 地址';
            } catch (e) {
                lastError = (e && e.message) || '官方网易云解析失败';
                this.log(`⚠️ 官方网易云 RPC 失败：${String(lastError).slice(0, 140)}`);
            }
        } else if (song.source === 'qqmusic') {
            try {
                const data = await provider.requestQqSong(song.id, '320');
                if (data && data.preview) {
                    lastError = '官方 QQ 音乐只返回了试听版本';
                } else {
                    directUrl = normalizeAudioUrl(data && data.url);
                    if (!directUrl) lastError = '官方 QQ 音乐未返回可用的 HTTPS 地址';
                }
            } catch (e) {
                lastError = (e && e.message) || '官方 QQ 音乐解析失败';
                this.log(`⚠️ 官方 QQ 音乐 RPC 失败：${String(lastError).slice(0, 140)}`);
            }
        }
        if (directUrl) {
            const a = await this._playCandidates([
                { url: directUrl, tag: song.source === 'netease' ? '官方网易' : '官方QQ', song }
            ], fmTag, { requireComplete: true });
            if (a.ok) return { attempted: true, ok: true, result: a };
            lastError = a.error || lastError;
            this.log(`⚠️ 官方直链未取得完整播放：${String(lastError || '').slice(0, 140)}`);
        }

        // B：官方 RPC 失败、未返回地址或房间验证不是完整版本时，交原始歌曲页给 DRRR 房间解析。
        const page = song.source === 'netease'
            ? `https://music.163.com/song?id=${encodeURIComponent(String(song.id))}`
            : qqPageUrl(song.id);
        const b = await this._playCandidates([
            { url: page, tag: '官方页面', song }
        ], fmTag, { requireComplete: true });
        if (b.ok) return { attempted: true, ok: true, result: b };
        lastError = b.error || lastError;
        this.log(`↩️ 官方未取得完整播放，回退原播放链：${song.name} - ${song.artist}`);
        return { attempted: true, ok: false, error: lastError || '官方源未取得完整播放' };
    }

    // 解析并点播（directMode=true）：选定网易歌曲后先第三方 .icu → GD 直链，再同曲网易官方外链/页面 → 同歌手 → QQ。
    // music.directMode=false 时跳过第三方直链，只走官方页面和 QQ 官方兜底；每层都确认 np。
    async play(song) {
        if (this.isSending) return { ok: false, error: '上一首歌还在处理中，稍候' };
        if (!this.client.room) return { ok: false, error: '不在房间里' };
        if (!song || (!song.id && !song.shareURL)) return { ok: false, error: '缺少歌曲信息' };
        this.isSending = true;
        try {
            return await this._playInner(song);
        } finally {
            this.isSending = false;
        }
    }

    // 已持有 isSending 锁时使用（play / 收藏历史重播共用）；调用方负责 finally 释放。
    async _playInner(song) {
        try {
            const fmTag = song && song._tag;
            const official = await this._tryOfficialFull(song, fmTag);
            if (official.ok) return official.result;
            if (!this._thirdPartyEnabled()) {
                return await this._playOfficialOnly(song, fmTag);
            }

            if (song.source === 'netease') {
                let lastError = '';
                // directMode=true：先试第三方直链（网易歌曲身份已选定，这里只选更稳的播放地址）。
                // 第三方都不可用时仍回到同曲的网易官方外链/页面，最后才轮到 QQ。
                const icu = await resolveIcu(song);
                if (icu.ok) {
                    this.log(`🧰 优先尝试 .icu 直链：${song.name} - ${song.artist}`);
                    const r = await this._playCandidates(icuCandidates(icu, song), fmTag);
                    if (r.ok) return r;
                    lastError = r.error;
                    this.log(`⚠️ .icu 直链未生效：${r.error}`);
                } else {
                    this.log(`⏭️ .icu 也无播放地址：${icu.reason}`);
                }

                const gd = await resolveGd(song);
                if (gd.ok) {
                    this.log(`🧰 尝试 GD Studio 直链：${song.name} - ${song.artist}`);
                    const r = await this._playCandidates(gdCandidates(gd, song), fmTag);
                    if (r.ok) return r;
                    lastError = r.error;
                    this.log(`⚠️ GD 直链未生效：${r.error}`);
                } else {
                    this.log(`⏭️ GD 也无播放地址：${gd.reason}`);
                }

                // 第三方直链未成功后，回退同曲的网易官方匿名外链和官方页面。
                const probe = await probeNetease(song);
                if (probe.playable) {
                    const r = await this._playCandidates([
                        { url: probe.url, tag: '网易外链', song }
                    ], fmTag);
                    if (r.ok) return r;
                    lastError = r.error;
                } else {
                    lastError = lastError || probe.reason;
                    this.log(`⏭️ 网易「${song.name} - ${song.artist}」不可匿名播放：${probe.reason}`);
                }
                const page = `https://music.163.com/song?id=${encodeURIComponent(String(song.id))}`;
                const pageResult = await this._playCandidates([{ url: page, tag: '网易页面', song }], fmTag);
                if (pageResult.ok) return pageResult;
                lastError = lastError || pageResult.error;

                // 同歌手录音室版
                const alts = await findNeteaseByArtist(song, 3);
                for (const alt of alts) {
                    if (String(alt.id) === String(song.id)) continue;
                    if (isCoverTitle(alt.name)
                        || /(?:live|现场|演唱会|伴奏|纯音乐|instrumental|remix|混音|dj|acoustic|不插电|demo|钢琴|翻唱)/i.test(alt.name)) continue;
                    const official = await this._tryOfficialFull(alt, fmTag);
                    if (official.ok) return official.result;
                    const p = await probeNetease(alt);
                    if (p.playable) {
                        const r = await this._playCandidates([
                            { url: p.url, tag: '网易外链', song: alt }
                        ], fmTag);
                        if (r.ok) return r;
                        lastError = r.error;
                    }
                }

                // QQ 兜底：先匿名 128k，再页面
                const qqs = await findQqEquivalents(song, QQ_MAX_TRIES);
                if (qqs.length) {
                    this.log(`🔁 尝试 QQ 同名同歌手版本（${qqs.length} 首）`);
                    for (const q of qqs) {
                        const official = await this._tryOfficialFull(q, fmTag);
                        if (official.ok) return official.result;
                    }
                    const anonCandidates = [];
                    for (const q of qqs) {
                        const a = await resolveQQ({ id: q.id, source: 'qqmusic' });
                        if (a && a.url) {
                            anonCandidates.push({
                                url: a.url, tag: a.tag || 'QQ匿名',
                                song: Object.assign({}, q, { _tag: fmTag })
                            });
                        }
                    }
                    if (anonCandidates.length) {
                        const r = await this._playCandidates(anonCandidates, fmTag);
                        if (r.ok) return r;
                        this.log(`⚠️ QQ 匿名 128k 未生效，改发页面 URL`);
                    }
                    const r = await this._playCandidates(
                        qqs.map(q => ({
                            url: qqPageUrl(q.id), tag: 'QQ等价',
                            song: Object.assign({}, q, { _tag: fmTag })
                        })),
                        fmTag
                    );
                    if (r.ok) return r;
                    return { ok: false, error: r.error || 'QQ 同名同歌手版本也未能播放' };
                }
                return {
                    ok: false,
                    error: lastError || '没有可播放的网易版本，第三方直链、官方和 QQ 均无可用地址'
                };
            }

            if (song.source === 'qqmusic') {
                let lastError = '';
                const ne = await findNeteaseByArtist(song, 1);
                if (ne.length) {
                    const neSong = ne[0];
                    const official = await this._tryOfficialFull(neSong, fmTag);
                    if (official.ok) return official.result;
                    const icu = await resolveIcu(neSong);
                    if (icu.ok) {
                        this.log(`🧰 QQ 曲目优先用网易 .icu 直链：${neSong.name} - ${neSong.artist}`);
                        const r = await this._playCandidates(icuCandidates(icu, neSong), fmTag);
                        if (r.ok) return r;
                        lastError = r.error;
                    }
                    const gd = await resolveGd(neSong);
                    if (gd.ok) {
                        this.log(`🧰 QQ 曲目改用 GD Studio 直链：${neSong.name} - ${neSong.artist}`);
                        const r = await this._playCandidates(gdCandidates(gd, neSong), fmTag);
                        if (r.ok) return r;
                        lastError = r.error;
                    }
                    const probe = await probeNetease(neSong);
                    if (probe.playable) {
                        const r = await this._playCandidates([
                            { url: probe.url, tag: '网易外链', song: neSong }
                        ], fmTag);
                        if (r.ok) return r;
                        lastError = r.error;
                    }
                }
                // QQ 直链：匿名 128k → 页面
                const a = await resolveQQ(song);
                if (a && a.url) {
                    const r = await this._playCandidates([
                        { url: a.url, tag: a.tag || 'QQ匿名', song }
                    ], fmTag);
                    if (r.ok) return r;
                    lastError = r.error;
                }
                const r = await this._playCandidates([
                    { url: qqPageUrl(song.id), tag: 'QQ页面', song }
                ], fmTag);
                if (r.ok) return r;
                return { ok: false, error: lastError || r.error || 'QQ 页面需要登录，无法直接播放' };
            }

            if (song.shareURL) {
                return await this._playCandidates([
                    { url: song.shareURL, tag: '分享页', song }
                ], fmTag);
            }
            return { ok: false, error: '没有可用的点播链接' };
        } catch (e) {
            this.log(`⚠️ 点播链异常（${song.name}）：${String(e.message).slice(0, 100)}`);
            return { ok: false, error: e.message };
        }
    }

    // 依次尝试候选 URL 并用 np 确认真正开始播放；opts.confirmTimeoutMs 仅用于旧链接快播缩短确认预算。
    async _playCandidates(candidates, fmTag, opts = {}) {
        const list = (candidates || []).filter(c => c && c.url && c.song);
        if (!list.length) return { ok: false, error: '没有可用的点播链接' };

        let beforeSig = this._npSig(this._currentNp());
        let lastError = '';
        for (const c of list) {
            const song = c.song;
            const displayName = `${song.name} - ${song.artist}`;
            const r = await this.client.playMusic(c.url, displayName)
                .catch(e => ({ status: 0, body: e.message }));
            const bad = r.status === 0 || r.status >= 400;
            if (bad) {
                lastError = r.status === 0 ? r.body : `HTTP ${r.status}`;
                this.log(`⚠️ 点播请求异常（${c.tag}：${lastError}），先确认服务器是否其实已开始播放...`);
            } else if (r.body && String(r.body).trim()) {
                this.log(`⚠️ ${c.tag} 服务器回复（HTTP 200）：${String(r.body).trim().slice(0, 120)}`);
                lastError = String(r.body).trim().slice(0, 120);
            }
            const confirmDefault = bad ? 5000 : 12000;
            const confirmMs = Number(opts && opts.confirmTimeoutMs) > 0 ? Number(opts.confirmTimeoutMs) : confirmDefault;
            const np = await this._confirmPlay(song, beforeSig, confirmMs);
            if (np) {
                if (opts && opts.requireComplete) {
                    const complete = assessPlaybackCompleteness(np, song);
                    if (!complete.complete) {
                        lastError = complete.reason || '房间返回的不是完整版本';
                        this.log(`⚠️ ${c.tag} 只返回试听/不完整版本（${complete.reason || '时长不足'}），继续回退...`);
                        beforeSig = this._npSig(np);
                        continue;
                    }
                }
                if ((c.tag === 'QQ等价' || c.tag === 'QQ页面')
                    && !np.playURL && String(np.source || '') === 'tencent') {
                    lastError = 'QQ 页面需要登录，DRRR 无法直接播放';
                    this.log(`⚠️ ${c.tag} 房间 np 已变化，但没有 playURL（QQ 需要登录），不算真正播放`);
                    continue;
                }
                const playedUrl = playedAudioUrlOf(np);
                const actual = Object.assign({}, song);
                if (playedUrl) actual._playedUrl = playedUrl;
                // 对齐底部音乐栏「打开源」的链接优先级，供聊天歌曲信息卡/分享补全使用
                const shareLink = String((np && (np.shareURL || np.url || np.playURL)) || song.shareURL || '').trim();
                if (shareLink && !actual.shareURL) actual.shareURL = shareLink;
                if ((actual.id === undefined || actual.id === null || actual.id === '') && np && np.id != null) actual.id = String(np.id);
                if (!actual.source && np && np.source) actual.source = String(np.source);
                if (fmTag) actual._tag = fmTag;
                const tagTxt = ['网易外链', 'QQ页面', '分享页', 'QQ-320', 'QQ-匿名128k'].includes(c.tag) ? '' : `（${c.tag}）`;
                this.log(`🎵 已点播: ${displayName}${actual._tag ? `（FM:${actual._tag}）` : ''}${tagTxt}`);
                this._onPlayed(actual);
                if (this._onShared) {
                    try { this._onShared(actual); } catch { }
                }
                return {
                    ok: true, name: displayName,
                    title: String(song.name || ''), artist: String(song.artist || ''),
                    source: String(actual.source || song.source || ''),
                    id: actual.id == null ? '' : String(actual.id),
                    playedUrl
                };
            }
            if (bad) continue;
            const st = this._lastConfirmStats || { ok: 0, fail: 0 };
            if (st.ok === 0 && st.fail > 0) {
                lastError = '房间接口不稳定（限流/520），无法确认播放状态';
                this.log(`⚠️ ${c.tag} 验证期间房间接口一直失败（${st.fail} 次），无法确认是否已播放`);
            } else {
                lastError = '服务器未开始播放';
                this.log(`⚠️ ${c.tag} 未生效（房间没有开始播放），尝试下一个来源...`);
            }
        }
        return { ok: false, error: lastError || 'DRRR 未接受点播（可能版权受限）' };
    }

    // ---------- 收藏 / 播放历史重播（只信任歌名+歌手，lastUrl 仅快速缓存） ----------
    async _probeReplayUrl(url) {
        return probeReplayUrl(url, REPLAY_URL_PROBE_TIMEOUT_MS);
    }

    /**
     * 收藏/历史条目重播：
     *   0) lastUrl 快路（仅 directMode 开启且缓存未超过 TTL）：带总超时的 Range 探测 → 通过后仍由 _playCandidates + np 确认；
     *   1) 有网易/QQ 的 source+id 匹配提示：按 ID 重新解析音源（最准，不走搜索）；
     *   2) 兜底按「歌名+歌手」重新搜索网易（再 QQ），严格过滤同名/同歌手/同版本后走原有音源链；
     * 任何失败都回退下一步，绝不把旧链接当成唯一依据，也不会播放不匹配的候选。
     * 返回值额外带 via ('cache'|'id'|'search')、playedUrl、source、id 供账号层刷新条目缓存。
     */
    async replayLibrarySong(raw) {
        if (this.isSending) return { ok: false, error: '上一首歌还在处理中，稍候' };
        if (!this.client.room) return { ok: false, error: '不在房间里' };
        const entry = normalizeLibraryEntry(raw);
        if (!entry) return { ok: false, error: '缺少歌曲信息' };
        this.isSending = true;
        try {
            let lastError = '';
            let cacheDead = false;
            let cacheStale = false;
            const now = Date.now();
            if (entry.lastUrl) {
                const lastAt = Number(entry.lastUrlAt) || 0;
                const tooOld = lastAt > 0 && now - lastAt > REPLAY_URL_CACHE_TTL_MS;
                if (!this._thirdPartyEnabled()) {
                    // 第三方直链优先已关闭：不把可能由第三方解析出的旧直链绕过设置直接发出去，按 ID/搜索走官方链。
                } else if (tooOld) {
                    cacheStale = true;
                    this.log(`⏭️ 旧播放地址缓存太久未确认（>${Math.round(REPLAY_URL_CACHE_TTL_MS / 3600000)}h），跳过探测直接重新找源：${entry.name} - ${entry.artist}`);
                } else {
                    const probe = await this._probeReplayUrl(entry.lastUrl);
                    if (probe.ok) {
                        this.log(`⚡ 旧播放地址仍可访问，先尝试快速重播：${entry.name} - ${entry.artist}`);
                        const cachedSong = { name: entry.name, artist: entry.artist, source: entry.source || '', id: entry.id || '' };
                        const r = await this._playCandidates(
                            [{ url: entry.lastUrl, tag: '旧链接快播', song: cachedSong }],
                            undefined,
                            { confirmTimeoutMs: REPLAY_CACHE_CONFIRM_MS }
                        );
                        if (r.ok) return Object.assign({}, r, { via: 'cache', playedUrl: r.playedUrl || entry.lastUrl });
                        cacheDead = true;
                        lastError = r.error || lastError;
                        this.log(`⚠️ 旧播放地址未生效（${r.error || '未知原因'}），改按 ID/歌名重新找源`);
                    } else {
                        cacheDead = true;
                        this.log(`⏭️ 旧播放地址失效（${probe.reason || '不可用'}），改按 ID/歌名重新找源：${entry.name} - ${entry.artist}`);
                    }
                }
            }

            const hint = { name: entry.name, artist: entry.artist || '', source: entry.source || '', id: entry.id || '' };
            if ((hint.source === 'netease' || hint.source === 'qqmusic') && hint.id) {
                const r = await this._playInner(hint);
                if (r && r.ok) return Object.assign({}, r, { via: 'id' });
                lastError = (r && r.error) || lastError;
            }

            const sr = await this._replayByLibrarySearch(entry);
            if (sr && sr.ok) return Object.assign({}, sr, { via: 'search' });
            lastError = (sr && sr.error) || lastError;
            return { ok: false, error: lastError || `「${entry.name}」没有找到可播放的来源`, cacheDead, cacheStale };
        } catch (e) {
            this.log(`⚠️ 收藏/历史重播异常（${entry.name}）：${String(e.message).slice(0, 100)}`);
            return { ok: false, error: e.message };
        } finally {
            this.isSending = false;
        }
    }

    // 按保存的「歌名+歌手」重新搜索：网易优先，严格同名/同歌手/同版本；网易没有或全部失败再搜 QQ 同名同歌手。
    async _replayByLibrarySearch(entry) {
        const name = String((entry && entry.name) || '').trim();
        const artist = String((entry && entry.artist) || '').trim();
        if (!name) return { ok: false, error: '缺少歌名' };
        const query = cleanKeyword(`${name} ${artist}`.trim()) || name;
        const wantsCoverQuery = wantsCover(query);
        let lastError = '';

        const nePool = [];
        const neSeen = new Set();
        const neLists = await Promise.all(variants(query).map(q => searchNetease(q, 0, SEARCH_LIMIT).catch(() => [])));
        for (const list of neLists) {
            for (const s of (list || [])) {
                const id = String(s.id);
                if (id && !neSeen.has(id)) { neSeen.add(id); nePool.push(s); }
            }
        }
        if (nePool.length) {
            try { await enrichSongs(nePool, { query, wantsCover: wantsCoverQuery }); } catch { /* 元数据失败照常按搜索结果匹配 */ }
            const picks = [];
            for (const x of rankSongs(nePool, query)) {
                if (!filterLibrarySongMatches(entry, [x.song]).length) continue;
                picks.push(x.song);
                if (picks.length >= NET_EASE_MAX_TRIES) break;
            }
            for (const cand of picks) {
                const r = await this._playInner(cand);
                if (r && r.ok) return r;
                lastError = (r && r.error) || lastError;
            }
        }

        const qqPool = [];
        const qqSeen = new Set();
        const qqLists = await Promise.all(variants(query).map(q => searchQQ(q, 0, PAGE_SIZE).catch(() => [])));
        for (const list of qqLists) {
            for (const s of (list || [])) {
                const id = String(s.id);
                if (id && !qqSeen.has(id)) { qqSeen.add(id); qqPool.push(s); }
            }
        }
        if (qqPool.length) {
            const picksQQ = [];
            for (const x of rankSongs(qqPool, query)) {
                if (!filterLibrarySongMatches(entry, [x.song]).length) continue;
                picksQQ.push(x.song);
                if (picksQQ.length >= QQ_MAX_TRIES) break;
            }
            for (const cand of picksQQ) {
                const r = await this._playInner(cand);
                if (r && r.ok) return r;
                lastError = (r && r.error) || lastError;
            }
        }
        return { ok: false, error: lastError || `没有找到「${name}${artist ? ' - ' + artist : ''}」的同名同歌手可播放版本` };
    }

    // 兼容旧调用名：只读由 WebSocket/一次性快照维护的缓存，不发 HTTP 请求。
    _currentNp() {
        try { return this._cachedNp(); } catch { return null; }
    }

    // 读房间状态缓存里的 np（不发请求）
    _cachedNp() {
        const room = this.client && this.client.room;
        return (room && (room.np || room.music)) || null;
    }

    _npSig(np) {
        if (!np) return '';
        return [np.time, np.id, np.playURL, np.name]
            .map(v => (v === undefined || v === null ? '' : String(v))).join('|');
    }

    _npMatches(np, song) {
        if (!np) return false;
        const npId = String(np.id || '');
        const songId = String(song.id || '');
        if (songId && npId && npId === songId) return true;
        const a = normText(np.name);
        const b = normText(song.name);
        if (!a || !b) return false;
        return a.includes(b) || b.includes(a);
    }

    /** 兼容测试：无运行时事件注入时，用本地缓存变化等待（不发 HTTP） */
    _awaitNpChangeLocal(beforeSig, timeoutMs) {
        const t0 = Date.now();
        const want = String(beforeSig || '');
        return new Promise(resolve => {
            const tick = () => {
                const np = this._cachedNp();
                if (this._npSig(np) !== want) return resolve(np || null);
                if (Date.now() - t0 >= timeoutMs) return resolve(null);
                setTimeout(tick, Math.min(250, Math.max(20, timeoutMs)));
            };
            tick();
        });
    }

    _awaitNpChange(beforeSig, timeoutMs) {
        if (this._waitForNpChange) {
            return Promise.resolve(this._waitForNpChange(String(beforeSig || ''), Math.max(1, Number(timeoutMs) || 1)))
                .catch(() => null);
        }
        return this._awaitNpChangeLocal(beforeSig, Math.max(1, Number(timeoutMs) || 1));
    }

    // 确认服务器 np 真的变成目标歌：等待 WebSocket/快照驱动的 np 变化，不再请求 /room?api=json
    async _confirmPlay(song, beforeSig, timeoutMs = 6000) {
        const t0 = Date.now();
        const budget = Math.max(1, Number(timeoutMs) || 6000);
        let ok = 0;
        this._lastConfirmStats = { ok: 0, fail: 0 };
        let baseline = String(beforeSig || '');
        while (Date.now() - t0 < budget) {
            const np = this._currentNp();
            const sig = this._npSig(np);
            ok++;
            if (np && sig !== baseline && this._npMatches(np, song)) {
                this._lastConfirmStats = { ok, fail: 0 };
                return np;
            }
            // 已经变成了另一首（不是目标）：以新签名作为基线，继续等下一次变化，避免立即重复返回同一首。
            if (sig !== baseline) baseline = sig;
            const remain = budget - (Date.now() - t0);
            if (remain <= 0) break;
            const changed = await this._awaitNpChange(baseline, remain);
            if (!changed) {
                // 快照可能暂时没有 np（或本次等待超时）；未超预算时继续等下一次音乐事件。
                if (Date.now() - t0 >= budget) break;
                continue;
            }
            if (this._npMatches(changed, song)) {
                this._lastConfirmStats = { ok, fail: 0 };
                return changed;
            }
            baseline = this._npSig(changed);
        }
        this._lastConfirmStats = { ok, fail: 0 };
        return null;
    }

    async _findQqEquivalents(song, limit = QQ_MAX_TRIES) {
        return findQqEquivalents(song, limit);
    }

    // ================= 官方原生播放队列（本机镜像） =================
    /** 暴露给面板的只读队列状态（不含任何凭据/内部 URL）。 */
    queueStatus() {
        const items = (this.queue.items || []).map(it => ({
            uid: String(it.uid || ''),
            name: String(it.name || ''),
            artist: String(it.artist || ''),
            source: String(it.source || ''),
            id: it.id == null ? '' : String(it.id),
            origin: String(it.origin || 'external'),
            addedBy: String(it.addedBy || ''),
            at: Number(it.at) || 0,
            fmStopped: it.fmStopped === true
        }));
        const serverCount = Number.isFinite(this.queue.serverCount) ? Math.max(0, Number(this.queue.serverCount)) : null;
        return {
            items,
            count: items.length,
            serverCount,
            unknownCount: serverCount == null ? 0 : Math.max(0, serverCount - items.length),
            updatedAt: Number(this.queue.updatedAt) || 0
        };
    }

    /** 离房/换房时清空本机镜像；官方队列本身由房间服务器持有，不受影响。 */
    resetRoomQueue() {
        this._clearFmTimer();
        this._queueEpoch++;
        this._clearQueueFailureTimers();
        this._clearFmFailureWatch();
        this._queueRetries.clear();
        this._queueRetryInFlight.clear();
        this._pendingDeferred.clear();
        this._queueLedger = [];
        this._lastQueueClear = { at: 0, head: null };
        this._lastQueueFailureSong = null;
        this.queue.items = [];
        this.queue.serverCount = null;
        this.queue.updatedAt = Date.now();
        this.queue.currentSig = '';
        for (const [, w] of this._queueWaiters) {
            try { clearTimeout(w.timer); } catch { }
            try { w.resolve(null); } catch { }
        }
        this._queueWaiters.clear();
        this._queueReservations = [];
        this.fm.addedForNpSig = '';
        this.fm.lastNpSig = '';
    }

    _pushQueueState() {
        this.queue.updatedAt = Date.now();
        try { this.emit('state'); } catch { }
    }

    /** AccountRuntime 在实时 talk 去重后、self 过滤前通知本机镜像（自己的 playlist-add/music 也要记录）。 */
    observeRoomTalk(talk) {
        if (!talk || typeof talk !== 'object') return;
        const type = String(talk.type || '');
        if (type === 'playlist-add') this._observeQueueAdd(talk);
        else if (type === 'music') this._handleCurrentMusic(talk.music, { source: 'music-event', playlist: talk.playlist });
        else if (type === 'system') {
            this._observeQueueSystem(talk);
            this._observeQueueFailure(talk);
        }
        else if (type === 'playlist') this._observeQueueMeta(talk);
    }

    /** AccountRuntime 每次应用 np（快照/加入/重连/事件）后调用；队列镜像与 FM 调度都从实际房间 np 驱动。 */
    observeCurrentNp(npNow, opts = {}) {
        const sig = this._npSig(npNow);
        if (!npNow || typeof npNow !== 'object') {
            if (this.queue.currentSig !== sig) {
                this.queue.currentSig = '';
                this.queue.updatedAt = Date.now();
                this._observeFmNp(null);
                try { this.emit('state'); } catch { }
            }
            return;
        }
        if (sig !== this.queue.currentSig) {
            this._handleCurrentMusic(npNow, { source: opts.source || 'np', playlist: null });
        } else {
            this._observeFmNp(npNow);
        }
    }

    _registerReservation(song, opts = {}) {
        const now = Date.now();
        this._queueReservations = this._queueReservations.filter(r => now - (r.at || 0) < QUEUE_RESERVATION_TTL_MS);
        const res = {
            id: 'qres-' + (++this._queueSeq),
            song: Object.assign({}, song),
            origin: opts.origin === 'fm' ? 'fm' : 'user',
            addedBy: String(opts.addedBy || ''),
            at: now,
            consumed: false
        };
        this._queueReservations.push(res);
        return res;
    }

    _removeReservation(res) {
        if (!res) return;
        const i = this._queueReservations.indexOf(res);
        if (i >= 0) this._queueReservations.splice(i, 1);
    }

    _matchReservation(music) {
        if (!music || typeof music !== 'object') return null;
        const now = Date.now();
        this._queueReservations = this._queueReservations.filter(r => now - (r.at || 0) < QUEUE_RESERVATION_TTL_MS);
        for (const res of this._queueReservations) {
            if (res.consumed) continue;
            if (queueMusicMatches(music, res.song)) return res;
        }
        return null;
    }

    _waitQueueEcho(res, timeoutMs) {
        return new Promise(resolve => {
            const timer = setTimeout(() => {
                this._queueWaiters.delete(res);
                resolve(null);
            }, Math.max(500, Number(timeoutMs) || QUEUE_ECHO_TIMEOUT_MS));
            if (timer.unref) timer.unref();
            this._queueWaiters.set(res, { resolve, timer });
        });
    }

    _resolveQueueWaiter(res, payload) {
        if (!res) return;
        const w = this._queueWaiters.get(res);
        if (!w) return;
        this._queueWaiters.delete(res);
        try { clearTimeout(w.timer); } catch { }
        try { w.resolve(payload); } catch { }
    }

    _queueItemFromMusic(music, res, uid, talkFrom) {
        const name = String((music && music.name) || (res && res.song && res.song.name) || '').trim() || '未知歌曲';
        const artist = queueArtistText(music) || String(res && res.song && res.song.artist || '').trim();
        const source = normQueueSource((music && music.source) || (res && res.song && res.song.source));
        const idRaw = music && music.id != null ? music.id : (res && res.song ? res.song.id : null);
        return {
            uid: String(uid || (res && res.id) || ('q' + (++this._queueSeq))),
            name, artist, source,
            id: idRaw == null ? '' : String(idRaw),
            origin: res ? res.origin : 'external',
            addedBy: String(talkFrom || (res && res.addedBy) || ''),
            at: Date.now(),
            duration: Number(music && music.duration) || 0,
            durationFull: Number(music && music.duration_full) || 0,
            fmStopped: false,
            announced: false
        };
    }

    _observeQueueAdd(talk) {
        const music = talk && talk.music && typeof talk.music === 'object' ? talk.music : null;
        if (!music) return;
        const uid = String(talk.id || ('q' + (++this._queueSeq)));
        if (this.queue.items.some(it => it.uid === uid)) return;
        const res = this._matchReservation(music);
        const fromName = talk.from && typeof talk.from === 'object' ? talk.from.name : '';
        const item = this._queueItemFromMusic(music, res, uid, fromName);
        if (res) {
            res.consumed = true;
            this._removeReservation(res);
            this._resolveQueueWaiter(res, { kind: 'playlist-add', item });
        }
        if (res && res.ledger) {
            res.ledger.uid = item.uid;
            res.ledger.echoedAt = Date.now();
            if (res.ledger.outcome === 'pending') res.ledger.outcome = 'queued';
        }
        this.queue.items.push(item);
        if (this.queue.items.length > QUEUE_ITEM_MAX) this.queue.items.splice(0, this.queue.items.length - QUEUE_ITEM_MAX);
        this._pushQueueState();
    }

    _observeQueueMeta(talk) {
        const pl = talk && talk.playlist;
        if (pl && typeof pl === 'object' && Number.isFinite(Number(pl.count))) {
            this.queue.serverCount = Math.max(0, Number(pl.count));
            this._pushQueueState();
        }
    }

    _observeQueueSystem(talk) {
        const msg = String(talk && (talk.message || talk.rawMessage) || '');
        if (!msg) return;
        const skipped = /已跳到下一首歌|跳到下一首歌|Skipped to next song|Skipped\s+\d+\s+songs/i.test(msg);
        if (skipped) {
            this._onQueueSkipObserved();
            return;
        }
        const cleared = /播放列表已清空|播放列表清空|播放队列已清空|playlist\s+(?:cleared|has been cleared)/i.test(msg);
        const ended = /播放列表已结束|播放列表结束|playlist\s+(?:ended|has ended)/i.test(msg);
        if (!cleared && !ended) return;
        if (ended) {
            // 清空前记住“下一步本应起播”的队首，供紧随其后的 deferred 消息定位歌曲。
            const headItem = this.queue.items && this.queue.items[0];
            this._lastQueueClear = { at: Date.now(), head: headItem ? Object.assign({}, headItem) : null };
        }
        this.queue.items = [];
        this.queue.serverCount = 0;
        this.queue.updatedAt = Date.now();
        if (cleared) {
            this._queueEpoch++;
            this._cancelPendingQueueRetries('clear', { clearDeferred: true });
            this._lastQueueClear = { at: 0, head: null };
            // 清空后若 FM 仍在运行，当前歌仍可在接近结尾时重新补一首。
            this.fm.addedForNpSig = '';
            this._scheduleFmCheck(this._currentNp());
        } else {
            this.fm.addedForNpSig = '';
        }
        try { this.emit('state'); } catch { }
    }

    _handleCurrentMusic(music, opts = {}) {
        if (!music || typeof music !== 'object') return;
        const sig = this._npSig(music);
        const prevSig = this.queue.currentSig;
        let matched = null;
        const idx = this.queue.items.findIndex(it => queueMusicMatches(it, music));
        if (idx >= 0) {
            matched = this.queue.items.splice(idx, 1)[0];
            this._markLedgerStartedByUid(matched.uid, sig);
        } else {
            const res = this._matchReservation(music);
            if (res) {
                matched = this._queueItemFromMusic(music, res, res.id);
                res.consumed = true;
                this._removeReservation(res);
                this._resolveQueueWaiter(res, { kind: 'music', item: matched });
                this._markLedgerStarted(res.ledger, matched.uid, sig);
            }
        }
        const pl = opts.playlist;
        if (pl && typeof pl === 'object' && Number.isFinite(Number(pl.count))) {
            this.queue.serverCount = Math.max(0, Number(pl.count));
        } else if (opts.source === 'music-event') {
            this.queue.serverCount = null;
        }
        this.queue.currentSig = sig;
        this.queue.updatedAt = Date.now();
        const newMusic = sig !== prevSig;
        if (newMusic) {
            this._musicStartSeq++;
            this._clearFmFailureWatch();
        }
        this._observeFmNp(music);
        if (matched && matched.origin === 'fm' && !matched.fmStopped && this.fm.enabled && !matched.announced) {
            matched.announced = true;
            this._announceFm(music, matched);
        }
        if (newMusic && opts.source === 'music-event') this._onDeferredMusicStarted(music, matched);
        try { this.emit('state'); } catch { }
    }

    // ================= 官方队列失败：同歌换源重试 & FM 兜底（2026-12-30） =================
    _noteQueueAttempt(song, res, attempt, opts, displayName) {
        const ident = queueSongIdentity(song) || {
            name: queueSongTitle(song) || '未知歌曲',
            artist: String((song && song.artist) || '').trim(),
            source: normQueueSource(song && song.source),
            id: song && song.id != null ? String(song.id) : '',
            shareURL: String((song && song.shareURL) || '').trim()
        };
        const rec = {
            seq: ++this._queueLedgerSeq,
            uid: '',
            resId: res ? String(res.id || '') : '',
            song: ident,
            key: queueIdentityKey(ident),
            displayName: String(displayName || ident.name || ''),
            url: String((attempt && attempt.url) || ''),
            direct: !!(attempt && attempt.direct),
            kind: String((attempt && attempt.kind) || 'other'),
            origin: opts && opts.origin === 'fm' ? 'fm' : 'user',
            addedBy: String((opts && opts.addedBy) || ''),
            at: Date.now(),
            echoedAt: 0,
            startedAt: 0,
            outcome: 'pending'
        };
        this._queueLedger.push(rec);
        this._pruneQueueLedger();
        return rec;
    }

    _pruneQueueLedger(now = Date.now()) {
        this._queueLedger = (this._queueLedger || []).filter(e => e && now - (e.at || 0) <= QUEUE_LEDGER_TTL_MS);
        if (this._queueLedger.length > QUEUE_LEDGER_MAX) this._queueLedger = this._queueLedger.slice(-QUEUE_LEDGER_MAX);
        for (const [k, d] of this._pendingDeferred) {
            if (!d || now - (d.at || 0) > QUEUE_DEFERRED_START_TTL_MS) this._pendingDeferred.delete(k);
        }
        for (const [k, st] of this._queueRetries) {
            if (!st) { this._queueRetries.delete(k); continue; }
            st.times = (st.times || []).filter(t => now - t < QUEUE_RETRY_WINDOW_MS);
            if (!st.times.length) this._queueRetries.delete(k);
        }
    }

    _findLedgerByUid(uid) {
        const id = String(uid || '');
        if (!id) return null;
        for (let i = this._queueLedger.length - 1; i >= 0; i--) {
            if (this._queueLedger[i] && this._queueLedger[i].uid === id) return this._queueLedger[i];
        }
        return null;
    }

    _markLedgerStarted(entry, uid, sig) {
        if (!entry) return;
        if (uid) entry.uid = String(uid);
        // 失败/延后条目留给重试与判重使用，不因后来起播而抹掉它的尝试记录。
        if (entry.outcome === 'failed' || entry.outcome === 'deferred') return;
        entry.outcome = 'playing';
        entry.startedAt = Date.now();
        entry.startedSig = String(sig || '');
    }

    _markLedgerStartedByUid(uid, sig) {
        this._markLedgerStarted(this._findLedgerByUid(uid), uid, sig);
    }

    _queueRetryState(key) {
        const now = Date.now();
        let st = this._queueRetries.get(key);
        if (!st) { st = { times: [] }; this._queueRetries.set(key, st); }
        st.times = (st.times || []).filter(t => now - t < QUEUE_RETRY_WINDOW_MS);
        return st;
    }

    _queueRetryAllowed(key) {
        return this._queueRetryState(key).times.length < QUEUE_RETRY_MAX;
    }

    _markQueueRetryAttempt(key) {
        this._queueRetryState(key).times.push(Date.now());
    }

    _retryCount(key) {
        return this._queueRetryState(key).times.length;
    }

    _triedQueueTargets(key) {
        const now = Date.now();
        return (this._queueLedger || []).filter(e => e && e.key === key
            && now - (e.at || 0) < QUEUE_RETRY_WINDOW_MS
            && (e.outcome === 'failed' || e.outcome === 'deferred'))
            .map(e => ({ kind: e.kind || '', url: String(e.url || '') }));
    }

    _pickMissingInfoLedger(now = Date.now()) {
        this._pruneQueueLedger(now);
        const active = this._queueLedger.filter(e => e
            && (e.outcome === 'pending' || e.outcome === 'queued' || e.outcome === 'playing'));
        const curNp = this._currentNp();
        let curEntry = null;
        if (curNp) {
            for (const e of active) {
                if (!e.song || !queueSongsSame(e.song, curNp)) continue;
                if (!curEntry || (e.startedAt || e.at || 0) > (curEntry.startedAt || curEntry.at || 0)) curEntry = e;
            }
        }
        const curRecent = !!(curEntry && (now - (curEntry.startedAt || curEntry.at || 0) <= 20 * 1000));
        const headItem = this.queue.items && this.queue.items[0];
        let headEntry = headItem ? this._findLedgerByUid(headItem.uid) : null;
        if (headEntry && !active.includes(headEntry)) headEntry = null;
        if (curEntry && curRecent) return curEntry;
        if (headEntry) return headEntry;
        if (curEntry) return curEntry;
        return null;
    }

    _observeQueueFailure(talk) {
        const raw = String((talk && talk.rawMessage) || '');
        const disp = String((talk && (talk.message || talk.text)) || '');
        const text = raw + '\n' + disp;
        if (!text.trim()) return;
        const missing = QUEUE_MISSING_INFO_RE.test(text);
        const deferred = !missing && QUEUE_DEFERRED_RE.test(text);
        if (!missing && !deferred) return;
        const now = Date.now();
        this._lastQueueFailureAt = now;
        this._pruneQueueLedger(now);
        const fmOn = !!(this.fm.enabled && this.fmRoamAllowed);

        if (missing) {
            const entry = this._pickMissingInfoLedger(now);
            let watchDelay = fmOn ? this._queueFmWatchMs : 0;
            if (entry) {
                entry.outcome = 'failed';
                entry.failedAt = now;
                entry.failedSeq = this._musicStartSeq;
                this._lastQueueFailureSong = Object.assign({}, entry.song);
                if (entry.origin === 'fm' && !fmOn) {
                    watchDelay = 0; // FM 已关闭：不再自动重试它的歌
                } else if (entry.key && this._queueRetryAllowed(entry.key)) {
                    this._scheduleSameSongRetry(entry, 'missing-info');
                } else {
                    if (!entry.key) this.log(`⚠️ 队列歌曲缺少歌手信息，不自动换源重试：${entry.displayName || entry.song.name}`);
                    else this.log(`⚠️ 同一首歌自动换源已达上限，不再重试：${entry.displayName || entry.song.name}`);
                    if (fmOn) watchDelay = Math.min(watchDelay || 1000, 1000);
                }
            }
            if (fmOn && watchDelay) {
                this._armFmFailureWatch('missing-info', watchDelay, { song: entry ? entry.song : null, seq: this._musicStartSeq });
            }
            return;
        }

        // deferred：原歌仍留在官方播放列表里，不再加同一首；FM 开启时只在迟迟不起播时补一首不同的相似歌。
        const recentClear = this._lastQueueClear && (now - this._lastQueueClear.at <= 5000) ? this._lastQueueClear : null;
        const head = recentClear ? recentClear.head : null;
        const entry = head ? this._findLedgerByUid(head.uid) : null;
        const song = entry ? entry.song : (head ? queueSongIdentity(head) : null);
        const item = head ? Object.assign({}, head) : null;
        if (entry) {
            entry.outcome = 'deferred';
            entry.deferredAt = now;
        }
        const key = entry && entry.key ? entry.key : (item ? queueIdentityKey(item) : '');
        if (key) {
            this._pendingDeferred.set(key, {
                key,
                at: now,
                song: song || null,
                item,
                origin: entry ? entry.origin : ((item && item.origin) || 'external'),
                addedBy: entry ? entry.addedBy : ((item && item.addedBy) || ''),
                announced: false,
                ledger: entry || null
            });
        }
        if (song) this._lastQueueFailureSong = Object.assign({}, song);
        if (entry && entry.song && entry.song.artist) {
            try { this._rememberFmSong(entry.song); } catch { }
        }
        if (fmOn) {
            this._armFmFailureWatch('deferred', this._queueDeferredGraceMs, { song: song || null, seq: this._musicStartSeq });
        }
    }

    /** 用户手动再点一首正处于“已延后”等待中的歌时提示可能播两遍（只写日志，不阻止入队）。 */
    _warnDeferredReAdd(song, opts, displayName) {
        try {
            if (!opts || opts.origin === 'fm' || opts.forceTarget) return;
            const key = queueIdentityKey(song);
            if (!key) return;
            const d = this._pendingDeferred.get(key);
            if (!d || Date.now() - (d.at || 0) > QUEUE_DEFERRED_START_TTL_MS) return;
            this.log(`⚠️ 这首歌仍在官方播放列表里等待延后起播，再次加入可能会播放两遍：${displayName || (d.song && d.song.name) || ''}`);
        } catch { /* 提示失败不影响入队 */ }
    }

    _scheduleSameSongRetry(entry, label) {
        if (!entry || !entry.key) return;
        const key = entry.key;
        if (this._queueRetryTimers.has(key) || this._queueRetryInFlight.has(key)) return;
        const epoch = this._queueEpoch;
        const timer = setTimeout(() => {
            this._queueRetryTimers.delete(key);
            if (epoch !== this._queueEpoch) return;
            this._serializeEnqueue(() => this._withUserEnqueue(() => this._performSameSongRetry(entry, label, epoch))).catch(() => { });
        }, this._queueRetryDebounceMs);
        if (timer.unref) timer.unref();
        this._queueRetryTimers.set(key, timer);
    }

    _removeFailedMirrorItem(entry) {
        if (!entry || !entry.uid) return;
        const idx = this.queue.items.findIndex(it => it && it.uid === entry.uid);
        if (idx < 0) return;
        this.queue.items.splice(idx, 1);
        this.queue.updatedAt = Date.now();
        try { this.emit('state'); } catch { }
    }

    async _performSameSongRetry(entry, label, epoch) {
        if (!entry || !entry.key) return { ok: false, skipped: true };
        if (epoch !== undefined && epoch !== this._queueEpoch) return { ok: false, skipped: true };
        if (entry.origin === 'fm' && !(this.fm.enabled && this.fmRoamAllowed)) return { ok: false, skipped: true };
        if (this._queueRetryInFlight.has(entry.key)) return { ok: false, skipped: true };
        if (entry.failedSeq != null && this._musicStartSeq !== entry.failedSeq) return { ok: false, skipped: true };
        if (!this._queueRetryAllowed(entry.key)) {
            if (this.fm.enabled && this.fmRoamAllowed) this._armFmFailureWatch('missing-info', 600, { song: entry.song, seq: this._musicStartSeq });
            return { ok: false, skipped: true };
        }
        this._queueRetryInFlight.add(entry.key);
        try {
            this._removeFailedMirrorItem(entry);
            const target = await this._findAlternateQueueTarget(entry);
            if (epoch !== undefined && epoch !== this._queueEpoch) return { ok: false, skipped: true };
            if (entry.failedSeq != null && this._musicStartSeq !== entry.failedSeq) return { ok: false, skipped: true };
            if (!target) {
                this.log(`⚠️ 未找到同一首歌的可用备用链接：${entry.displayName || entry.song.name}`);
                if (this.fm.enabled && this.fmRoamAllowed) this._armFmFailureWatch('missing-info', 600, { song: entry.song, seq: this._musicStartSeq });
                return { ok: false, error: '没有备用链接' };
            }
            this._markQueueRetryAttempt(entry.key);
            this.log(`🔁 官方提示队列歌曲缺少信息，换源重试同一首（${this._retryCount(entry.key)}/${QUEUE_RETRY_MAX}）：${entry.displayName || entry.song.name}（${target.label || target.kind || '备用链接'}）`);
            const r = await this._enqueueByPageCandidate(entry.song, {
                origin: entry.origin === 'fm' ? 'fm' : 'user',
                addedBy: entry.addedBy || '',
                forceTarget: target,
                retryOf: entry.key
            });
            if (epoch !== undefined && epoch !== this._queueEpoch) return r || { ok: false };
            if (entry.failedSeq != null && this._musicStartSeq !== entry.failedSeq) return r || { ok: false };
            if (r && r.ok) {
                if (this.fm.enabled && this.queue.currentSig) this.fm.addedForNpSig = this.queue.currentSig;
                if (this.fm.enabled && this.fmRoamAllowed) this._armFmFailureWatch('missing-info', this._queueFmWatchMs, { song: entry.song, seq: this._musicStartSeq });
            } else {
                this.log(`⚠️ 自动换源重试入队失败：${(r && r.error) || '未知原因'}`);
                if (this.fm.enabled && this.fmRoamAllowed) this._armFmFailureWatch('missing-info', 600, { song: entry.song, seq: this._musicStartSeq });
            }
            return r || { ok: false };
        } catch (e) {
            this.log(`⚠️ 自动换源重试异常：${String((e && e.message) || e)}`);
            if (this.fm.enabled && this.fmRoamAllowed) this._armFmFailureWatch('missing-info', 600, { song: entry.song, seq: this._musicStartSeq });
            return { ok: false, error: String((e && e.message) || e) };
        } finally {
            this._queueRetryInFlight.delete(entry.key);
        }
    }

    /** 给失败歌曲找下一条“同一首歌”的备用链接：同平台官页 → 另一平台严格同歌官页 → 其他直链。 */
    async _findAlternateQueueTarget(entry) {
        const song = entry && entry.song;
        if (!song || !queueSongIdentity(song) || !queueIdentityKey(song)) return null;
        const key = entry.key || queueIdentityKey(song);
        if (!key) return null;
        const tried = this._triedQueueTargets(key);
        const triedKinds = new Set(tried.map(x => x.kind).filter(Boolean));
        const triedUrls = new Set(tried.map(x => String(x.url || '').trim()).filter(Boolean));
        const src = normQueueSource(song.source);
        const identity = queueSongIdentity(song);
        const displayName = identity.name + (identity.artist ? ' - ' + identity.artist : '');
        const mkPage = (s, kind, label) => {
            const url = queuePageUrlForSong(s);
            if (!url || triedUrls.has(String(url).trim()) || triedKinds.has(kind)) return null;
            const ident = queueSongIdentity(s);
            if (!ident || !ident.name) return null;
            return {
                url,
                direct: false,
                displayName: ident.name + (ident.artist ? ' - ' + ident.artist : ''),
                pageUrl: url,
                kind,
                label
            };
        };

        // ① 同平台官方页面
        let target = mkPage(song, 'page:' + (src || 'other'), '同平台官方页面');
        if (target) return target;

        // ② 另一平台的严格同一首歌官方页面（只收歌名/歌手/版本一致的候选，不用同名翻唱/现场顶替）
        if (src === 'netease') {
            let qqs = [];
            try { qqs = await this._findQqEquivalents(song, QQ_MAX_TRIES); } catch { qqs = []; }
            for (const q of filterLibrarySongMatches(song, qqs || [])) {
                target = mkPage(q, 'page:qqmusic', 'QQ 同歌官方页面');
                if (target) return target;
            }
        } else if (src === 'qqmusic') {
            let matches = [];
            try {
                const q = [song.name, song.artist].filter(Boolean).join(' ');
                const lists = await Promise.all(variants(q).map(x => searchNetease(x, 0, SEARCH_LIMIT)));
                const pool = [];
                const seen = new Set();
                for (const list of lists) {
                    for (const s of (list || [])) {
                        const id = String(s.id);
                        if (seen.has(id)) continue;
                        seen.add(id);
                        pool.push(s);
                    }
                }
                await enrichSongs(pool, { query: q });
                const ranked = rankSongs(pool, q).map(x => x.song);
                matches = filterLibrarySongMatches(song, ranked).slice(0, NET_EASE_MAX_TRIES);
            } catch { matches = []; }
            for (const s of matches) {
                target = mkPage(s, 'page:netease', '网易同歌官方页面');
                if (target) return target;
            }
        }

        const mkDirect = (url, kind, label) => {
            const u = String(url || '').trim();
            if (!u || triedUrls.has(u) || triedKinds.has(kind)) return null;
            return { url: u, direct: true, displayName, pageUrl: queuePageUrlForSong(song), kind, label };
        };
        // ③ 其他没试过的直链来源
        if (src === 'netease') {
            if (!triedKinds.has('direct:icu')) {
                try {
                    const icu = await resolveIcu(song);
                    if (icu && icu.ok && icu.url) {
                        target = mkDirect(icu.url, 'direct:icu', '.icu 直链');
                        if (target) return target;
                    }
                } catch { /* 继续 GD */ }
            }
            if (!triedKinds.has('direct:gd')) {
                try {
                    const gd = await resolveGd(song);
                    if (gd && gd.ok && gd.url) {
                        target = mkDirect(gd.url, 'direct:gd', 'GD 直链');
                        if (target) return target;
                    }
                } catch { /* 继续官方直链 */ }
            }
        } else if (src === 'qqmusic') {
            if (!triedKinds.has('direct:qq')) {
                try {
                    const q = await resolveQQ({ id: song.id, source: 'qqmusic' });
                    if (q && q.url) {
                        target = mkDirect(q.url, 'direct:qq', 'QQ 直链');
                        if (target) return target;
                    }
                } catch { /* 继续官方直链 */ }
            }
        }
        if (!triedKinds.has('direct:provider')) {
            try {
                const official = await this._providerFullUrl(song);
                if (official) {
                    target = mkDirect(official, 'direct:provider', '官方登录直链');
                    if (target) return target;
                }
            } catch { /* 无官方登录直链 */ }
        }

        const share = String(song.shareURL || '').trim();
        if (share && !triedUrls.has(share) && !triedKinds.has('share:other')) {
            return { url: share, direct: false, displayName, pageUrl: '', kind: 'share:other', label: '原分享链接' };
        }
        return null;
    }

    _clearQueueFailureTimers() {
        for (const t of this._queueRetryTimers.values()) {
            try { clearTimeout(t); } catch { }
        }
        this._queueRetryTimers.clear();
    }

    _clearFmFailureWatch() {
        if (this._fmFailureWatch && this._fmFailureWatch.timer) {
            try { clearTimeout(this._fmFailureWatch.timer); } catch { }
        }
        this._fmFailureWatch = null;
    }

    _cancelPendingQueueRetries(reason, opts = {}) {
        this._clearQueueFailureTimers();
        this._clearFmFailureWatch();
        if (opts && opts.clearInFlight) this._queueRetryInFlight.clear();
        if (opts && opts.clearDeferred) this._pendingDeferred.clear();
    }

    _onQueueSkipObserved() {
        // “缺少信息”的一批系统消息通常先到 “Skipped to next song.” 再到 “missing information”，
        // 同一时间簇内的 skip 不能把随后要安排的重试取消掉；只有之后真正的手动跳过才取消。
        if (Date.now() - (this._lastQueueFailureAt || 0) < 400) return;
        this._cancelPendingQueueRetries('skip');
    }

    _onDeferredMusicStarted(music, matched) {
        if (!this._pendingDeferred.size) return;
        const now = Date.now();
        for (const [key, d] of Array.from(this._pendingDeferred.entries())) {
            if (!d) { this._pendingDeferred.delete(key); continue; }
            if (now - (d.at || 0) > QUEUE_DEFERRED_START_TTL_MS) { this._pendingDeferred.delete(key); continue; }
            const item = d.item || d.song;
            if (!item || !queueSongsSame(item, music)) continue;
            this._pendingDeferred.delete(key);
            if (d.ledger && d.ledger.outcome === 'deferred') d.ledger.outcome = 'playing';
            if (d.origin === 'fm' && !d.announced && this.fm.enabled) {
                const already = matched && matched.origin === 'fm' && matched.announced === true;
                if (!already) {
                    d.announced = true;
                    try {
                        this._announceFm(music, {
                            name: (d.item && d.item.name) || (d.song && d.song.name) || '',
                            artist: (d.item && d.item.artist) || (d.song && d.song.artist) || ''
                        });
                    } catch { /* 公告失败不影响播放 */ }
                }
            }
        }
    }

    _isSongPendingOrDeferred(song) {
        try {
            if (!song) return false;
            const key = queueIdentityKey(song);
            if (key && this._pendingDeferred.has(key)) return true;
            return (this.queue.items || []).some(it => queueSongsSame(it, song));
        } catch { return false; }
    }

    _armFmFailureWatch(label, delayMs, opts = {}) {
        if (!this.fm.enabled || !this.fmRoamAllowed) return;
        this._clearFmFailureWatch();
        const seq = Number.isFinite(opts.seq) ? opts.seq : this._musicStartSeq;
        const tries = Number(opts.tries) || 0;
        const delay = Math.max(40, Number(delayMs) || this._queueFmWatchMs);
        const timer = setTimeout(() => {
            this._fmFailureWatch = null;
            this._runFmFailureWatch(label, seq, tries, opts).catch(() => { });
        }, delay);
        if (timer.unref) timer.unref();
        this._fmFailureWatch = { timer, label, seq, tries };
    }

    async _runFmFailureWatch(label, seq, tries, opts = {}) {
        if (seq !== this._musicStartSeq) return; // 已经有新歌起播，FM 正常调度已接手
        if (!this.fm.enabled || !this.fmRoamAllowed) return;
        const wait = () => {
            if (tries >= 20) return;
            this._armFmFailureWatch(label, this._queueFmWatchRearmMs, Object.assign({}, opts, { seq, tries: tries + 1 }));
        };
        if (this.fm.adding || this.albumQ || this._queueRetryInFlight.size > 0) { wait(); return; }
        if (Date.now() - (this._fmRecoveryAt || 0) < this._queueFmRecoveryCooldownMs) { wait(); return; }
        await this._fmRecoverAfterFailure(label, opts);
    }

    /** 失败后让 FM 继续：不依赖当前 np 的时长/剩余时间，直接让 FM 选一首不同的相似歌。 */
    async _fmRecoverAfterFailure(label, opts = {}) {
        if (!this.fm.enabled || !this.fmRoamAllowed || !this.client || !this.client.room) return { ok: false, skipped: true };
        if (this.fm.adding || this.albumQ) return { ok: false, skipped: true };
        const failed = (opts && opts.song) || this._lastQueueFailureSong;
        const watchSeq = (opts && Number.isFinite(opts.seq)) ? opts.seq : this._musicStartSeq;
        const seed = (failed && this._fmSeedFromNp(failed)) || this._fmSeedFromNp(this._currentNp()) || this.fm.seed;
        if (!seed) return { ok: false, error: '没有可用的 FM 种子' };
        // 失败/延后中的歌视为这一轮已经排过，避免兜底又选到同一首制造重复。
        try { if (failed) this._rememberFmSong(failed); } catch { }
        for (const d of this._pendingDeferred.values()) {
            if (d && d.song) { try { this._rememberFmSong(d.song); } catch { } }
        }
        this.fm.adding = true;
        try {
            if (this.queue.currentSig) this.fm.addedForNpSig = this.queue.currentSig;
            let next = null;
            for (let attempt = 0; attempt < 2; attempt++) {
                try { next = await this._fmNextProvider(seed, this.fm.playedHistory); } catch { next = null; }
                if (!this.fm.enabled || !this.fmRoamAllowed) return { ok: false, skipped: true };
                if (this._musicStartSeq !== watchSeq) return { ok: false, skipped: true };
                if (!next) break;
                if (!this._isSongPendingOrDeferred(next)) break;
                // provider 偶尔会给出已排队/延后中的歌：记入历史后再选一次，避免制造重复。
                this.log(`⚠️ FM 失败兜底选到了已排队的歌，改选下一首：${next.name || ''}`);
                try { this._rememberFmSong(next); } catch { }
                next = null;
            }
            if (!next) {
                this.fm.failCount++;
                this.log(`⚠️ FM 失败兜底未找到相似歌曲（${this.fm.failCount}/3）`);
                if (this.fm.failCount >= 3) await this.stopFm(null, '连续 3 次找不到相似歌，FM 已自动停止');
                return { ok: false, error: '未找到相似歌曲' };
            }
            const r = await this._enqueueFmSong(next);
            if (!r || !r.ok) {
                this.fm.failCount++;
                this.log(`⚠️ FM 失败兜底加入队列失败（${this.fm.failCount}/3）：${(r && r.error) || ''}`);
                if (this.fm.failCount >= 3) await this.stopFm(null, 'FM 连续失败，已自动停止');
                return r || { ok: false };
            }
            this.fm.failCount = 0;
            this._fmRecoveryAt = Date.now();
            const nextArtist = r.artist || next.artist || '';
            this.log(`♻️ ${label === 'deferred' ? '歌曲已延后未起播' : '队列歌曲失败'}，FM 自动补一首不同的相似歌：${r.title || r.name || next.name || ''}${nextArtist ? ' - ' + nextArtist : ''}`);
            return r;
        } finally {
            this.fm.adding = false;
        }
    }

    // ---------- 入队（所有手动点播、FM 补位都走这里） ----------
    /**
     * DJ 模式（dj_mode）开启且明确不是房主时返回官方原文「无房主权限。」；
     * 房间资料/身份尚未同步时返回空串，交给服务器裁决（绝不能用未知状态误拦房主或其他人）。
     */
    _queuePermissionError() {
        const room = this.client && this.client.room;
        if (!room || typeof room !== 'object') return '';
        const djRaw = room.djMode !== undefined ? room.djMode : room.dj_mode;
        if (!(djRaw === true || djRaw === 'true' || djRaw === 1)) return '';
        const hostId = room.host && typeof room.host === 'object' ? room.host.id : room.host;
        const selfId = this.client.profile && this.client.profile.id;
        if (!hostId || !selfId) return '';
        return String(hostId) === String(selfId) ? '' : QUEUE_PERMISSION_DENIED_TEXT;
    }

    /** 本地入队权限预检（DJ 模式 + 非房主）：直接返回官方同文案，不再搜索/解析/等待回显。 */
    _queueAccessDenied() {
        const error = this._queuePermissionError();
        if (!error) return null;
        this.log(`❌ 无法加入官方队列：${error}（房间开启了 DJ 模式，仅房主可以点歌/分享音乐）`);
        return { ok: false, error, rejected: true };
    }

    _serializeEnqueue(fn) {
        const run = this._enqueueChain.then(fn);
        this._enqueueChain = run.catch(() => { });
        return run;
    }

    async _withUserEnqueue(fn) {
        this._userEnqueueDepth++;
        try { return await fn(); } finally { this._userEnqueueDepth = Math.max(0, this._userEnqueueDepth - 1); }
    }

    enqueueQuery(keyword, opts = {}) {
        const o = Object.assign({ origin: 'user' }, opts);
        return this._serializeEnqueue(() => this._withUserEnqueue(() => this._enqueueByQuery(keyword, o)));
    }

    enqueueSong(song, opts = {}) {
        const o = Object.assign({ origin: 'user' }, opts);
        return this._serializeEnqueue(() => this._withUserEnqueue(() => this._enqueueSongNow(song, o)));
    }

    enqueueLibrarySong(entry, opts = {}) {
        const o = Object.assign({ origin: 'user' }, opts);
        return this._serializeEnqueue(() => this._withUserEnqueue(() => this._enqueueLibraryNow(entry, o)));
    }

    async _enqueueSongNow(song, opts) {
        if (!this.client.room) return { ok: false, error: '不在房间里' };
        const name = queueSongTitle(song);
        if (!name) return { ok: false, error: '缺少歌曲信息' };
        if (queuePageUrlForSong(song)) return this._enqueueByPageCandidate(song, opts);
        const query = [name, String(song.artist || '').trim()].filter(Boolean).join(' ');
        return this._enqueueByQuery(query, Object.assign({}, opts, { strictEntry: song }));
    }

    async _enqueueLibraryNow(entry, opts) {
        if (!this.client.room) return { ok: false, error: '不在房间里' };
        const norm = normalizeLibraryEntry(entry) || entry || {};
        const song = {
            name: String(norm.name || '').trim(),
            artist: String(norm.artist || '').trim(),
            source: norm.source || '',
            id: norm.id || ''
        };
        if (!song.name) return { ok: false, error: '缺少歌曲信息' };
        let lastError = '';
        if (queuePageUrlForSong(song)) {
            const r = await this._enqueueByPageCandidate(song, opts);
            if (r.ok) return r;
            if (r.rejected) return r;
            lastError = r.error || '';
        }
        const query = [song.name, song.artist].filter(Boolean).join(' ');
        const r = await this._enqueueByQuery(query, Object.assign({}, opts, { strictEntry: song }));
        if (r.ok) return r;
        return { ok: false, error: r.error || lastError || '没有找到可加入队列的版本' };
    }

    /** 官方登录态可用时，向同一 Socket 的 Provider 取完整直链（不提交房间、不试听）。 */
    async _providerFullUrl(song) {
        const provider = this.provider;
        if (!provider || !song || !song.id || typeof provider.isLoggedIn !== 'function') return '';
        const source = normQueueSource(song.source);
        let loggedIn = false;
        try { loggedIn = !!provider.isLoggedIn(source); } catch { loggedIn = false; }
        if (!loggedIn) return '';
        try {
            if (source === 'netease' && typeof provider.requestNeteaseSong === 'function') {
                const r = await provider.requestNeteaseSong(song.id, 'standard');
                return normalizeAudioUrl(r && r.url);
            }
            if (source === 'qqmusic' && typeof provider.requestQqSong === 'function') {
                const r = await provider.requestQqSong(song.id, '320');
                if (!r || r.preview === true) return '';
                return normalizeAudioUrl(r.url);
            }
        } catch { /* 官方 RPC 失败时继续页面兜底 */ }
        return '';
    }

    /**
     * 官方页面对 VIP/非版权曲可能只给 30~45 秒试听；入队前先判断：
     * - 页面匿名能拿到完整曲 -> 直接交歌曲页（保留官方元数据与自动切歌）；
     * - 页面不完整 -> directMode 时先取 .icu/GD 完整直链；再取官方登录 RPC 直链；
     * - 仍没有完整直链 -> 回退歌曲页，由官方服务器按登录态/规则解析（可能为试听）。
     * 返回 { url, direct, displayName, pageUrl }；单元测试可覆写本方法避免联网。
     */
    async _resolveQueueTarget(song) {
        const pageUrl = queuePageUrlForSong(song);
        const title = queueSongTitle(song) || '未知歌曲';
        const artist = String((song && song.artist) || '').trim();
        const displayName = title + (artist ? ' - ' + artist : '');
        const source = normQueueSource(song && song.source);
        const fallback = { url: pageUrl, direct: false, displayName, pageUrl, kind: 'page:' + (source || 'other') };
        if (!pageUrl || !song || !song.id) return fallback;

        if (source === 'netease') {
            let pageFull = false;
            try { pageFull = await this._hasAnonymousFullPlayback(song); } catch { pageFull = false; }
            if (pageFull) return fallback;
            if (this._thirdPartyEnabled()) {
                try {
                    const icu = await resolveIcu(song);
                    if (icu && icu.ok && icu.url) {
                        this.log(`🎯 页面仅试听，入队改用完整直链(.icu)：${title}${artist ? ' - ' + artist : ''}`);
                        return { url: icu.url, direct: true, displayName, pageUrl, kind: 'direct:icu' };
                    }
                } catch { /* 继续 GD */ }
                try {
                    const gd = await resolveGd(song);
                    if (gd && gd.ok && gd.url) {
                        this.log(`🎯 页面仅试听，入队改用完整直链(GD)：${title}${artist ? ' - ' + artist : ''}`);
                        return { url: gd.url, direct: true, displayName, pageUrl, kind: 'direct:gd' };
                    }
                } catch { /* 继续官方登录 */ }
            }
            const official = await this._providerFullUrl(song);
            if (official) {
                this.log(`🎯 页面仅试听，入队改用官方登录直链：${title}${artist ? ' - ' + artist : ''}`);
                return { url: official, direct: true, displayName, pageUrl, kind: 'direct:provider' };
            }
            this.log(`⚠️ 未找到完整直链，按官方页面入队（可能为试听）：${title}${artist ? ' - ' + artist : ''}`);
            return fallback;
        }

        if (source === 'qqmusic') {
            // QQ 页面匿名解析常给试听，directMode 开启时优先直接取完整直链。
            if (this._thirdPartyEnabled()) {
                try {
                    const q = await resolveQQ({ id: song.id, source: 'qqmusic' });
                    if (q && q.url) {
                        this.log(`🎯 QQ 页面改用完整直链：${title}${artist ? ' - ' + artist : ''}`);
                        return { url: q.url, direct: true, displayName, pageUrl, kind: 'direct:qq' };
                    }
                } catch { /* 继续官方登录/页面 */ }
            }
            const official = await this._providerFullUrl(song);
            if (official) {
                this.log(`🎯 QQ 页面改用官方登录直链：${title}${artist ? ' - ' + artist : ''}`);
                return { url: official, direct: true, displayName, pageUrl, kind: 'direct:provider' };
            }
            return fallback;
        }

        return fallback;
    }

    async _enqueueByPageCandidate(song, opts = {}) {
        const denied = this._queueAccessDenied();
        if (denied) return denied;
        // forceTarget 只供失败重试使用：跳过 _resolveQueueTarget，直接提交已选好的备用链接，且不再自动回退页面。
        const forced = opts && opts.forceTarget && typeof opts.forceTarget === 'object' ? opts.forceTarget : null;
        const target = forced || await this._resolveQueueTarget(song, opts);
        if (!target || !target.url) return { ok: false, error: '没有可加入队列的歌曲页面' };
        if (!this.client || typeof this.client.enqueueMusic !== 'function') {
            return { ok: false, error: '当前客户端不支持官方队列入队' };
        }
        const title = queueSongTitle(song) || '未知歌曲';
        const artist = String(song.artist || '').trim();
        const displayName = target.displayName || (title + (artist ? ' - ' + artist : ''));
        this._warnDeferredReAdd(song, opts, displayName);
        const source = normQueueSource(song.source);
        const attempts = [{
            url: target.url,
            direct: target.direct === true,
            kind: target.kind || (target.direct === true ? 'direct:other' : 'page:' + (source || 'other'))
        }];
        if (!forced && target.direct === true && target.pageUrl && target.pageUrl !== target.url) {
            attempts.push({ url: target.pageUrl, direct: false, kind: 'page:' + (source || 'other') });
        }
        let lastError = '';
        for (const attempt of attempts) {
            // 直链入队时服务器用我们提交的 name 作为 np.name；reservation 也要用同一显示名才能匹配回显。
            const reservationSong = attempt.direct ? Object.assign({}, song, { name: displayName }) : song;
            const res = this._registerReservation(reservationSong, opts);
            const ledger = this._noteQueueAttempt(song, res, attempt, opts, displayName);
            res.ledger = ledger;
            const wait = this._waitQueueEcho(res, QUEUE_ECHO_TIMEOUT_MS);
            let http = null;
            try {
                http = await this.client.enqueueMusic(attempt.url, displayName, 'last');
            } catch (e) {
                http = { ok: false, error: String((e && e.message) || e || '入队异常') };
            }
            if (!http || !http.ok) {
                this._removeReservation(res);
                this._resolveQueueWaiter(res, null);
                ledger.outcome = 'enqueue-failed';
                lastError = (http && http.error) || '加入官方队列失败';
                // 官方明确拒绝（如 DJ 模式非房主「无房主权限。」）不是直链本身的问题，换页面也不会成功，直接返回官方原文。
                const permissionReject = !!(http && http.warning && QUEUE_PERMISSION_WARNING_RE.test(lastError));
                if (!forced && !permissionReject && attempt.direct && attempts.length > 1) {
                    this.log(`⚠️ 完整直链入队失败，回退官方页面：${title}（${lastError}）`);
                    continue;
                }
                this.log(`❌ 无法加入官方队列：${title}（${lastError}）`);
                return permissionReject ? { ok: false, error: lastError, rejected: true } : { ok: false, error: lastError };
            }
            const echo = await wait;
            if (!echo) this.log(`⚠️ 已提交官方队列但未在 ${Math.round(QUEUE_ECHO_TIMEOUT_MS / 1000)} 秒内收到回显：${title}`);
            else this.log(`🎵 已加入官方队列：${title}${artist ? ' - ' + artist : ''}`);
            return {
                ok: true, queued: true, confirmed: !!echo, direct: attempt.direct,
                title, artist, name: displayName,
                source: normQueueSource(song.source), id: song.id == null ? '' : String(song.id)
            };
        }
        return { ok: false, error: lastError || '加入官方队列失败' };
    }

    async _enqueueByQuery(keyword, opts = {}) {
        if (!this.client.room) return { ok: false, error: '不在房间里' };
        const query = cleanKeyword(keyword);
        if (!query) return { ok: false, error: '关键词为空' };
        const denied = this._queueAccessDenied();
        if (denied) return denied;
        const strict = opts.strictEntry || null;
        const wantsCoverQuery = wantsCover(query);

        const nePool = [];
        const neSeen = new Set();
        const neLists = await Promise.all(variants(query).map(q => searchNetease(q, 0, SEARCH_LIMIT)));
        for (const list of neLists) {
            for (const s of list) {
                const id = String(s.id);
                if (neSeen.has(id)) continue;
                neSeen.add(id);
                nePool.push(s);
            }
        }
        await enrichSongs(nePool, { query, wantsCover: wantsCoverQuery });

        let neCandidates = [];
        if (strict) {
            const ranked = rankSongs(nePool, query).map(x => x.song);
            neCandidates = filterLibrarySongMatches(strict, ranked).slice(0, NET_EASE_MAX_TRIES).map(song => ({ song }));
        } else {
            neCandidates = pickNeteaseCandidates(nePool, query, NET_EASE_MAX_TRIES);
        }
        if (neCandidates.length) {
            this.log(`🎵 官方队列候选: ${neCandidates.map(x => `${x.song.name} - ${x.song.artist}`).join(' / ')}`);
        }
        let lastError = '';
        for (const cand of neCandidates) {
            const r = await this._enqueueByPageCandidate(cand.song, opts);
            if (r.ok) return r;
            if (r.rejected) return r;
            lastError = r.error || lastError;
        }

        const ref = (neCandidates[0] && neCandidates[0].song) || null;
        if (ref) {
            let qqs = await findQqEquivalents(ref, QQ_MAX_TRIES);
            if (strict) qqs = filterLibrarySongMatches(strict, qqs);
            for (const q of qqs) {
                const r = await this._enqueueByPageCandidate(q, opts);
                if (r.ok) return r;
                if (r.rejected) return r;
                lastError = r.error || lastError;
            }
        }

        // QQ 直接搜索：没有网易参考时按既有规则使用；收藏/历史严格条目在网易无匹配时也允许 QQ 兜底。
        if (!ref || strict) {
            const qqPool = [];
            const qqSeen = new Set();
            const qqLists = await Promise.all(variants(query).map(q => searchQQ(q, 0, PAGE_SIZE)));
            for (const list of qqLists) {
                for (const s of list) {
                    const id = String(s.id);
                    if (qqSeen.has(id)) continue;
                    qqSeen.add(id);
                    qqPool.push(s);
                }
            }
            const ranked = rankSongs(qqPool, query);
            const qq = strict
                ? filterLibrarySongMatches(strict, ranked.map(x => x.song)).slice(0, QQ_MAX_TRIES)
                : ranked.filter(x => x.info.qualified).slice(0, QQ_MAX_TRIES).map(x => x.song);
            for (const q of qq) {
                const r = await this._enqueueByPageCandidate(q, opts);
                if (r.ok) return r;
                if (r.rejected) return r;
                lastError = r.error || lastError;
            }
            if (!ref && !neCandidates.length && !qq.length && !lastError) {
                return { ok: false, error: !nePool.length && !qqPool.length ? `未找到「${query}」` : `「${query}」匹配度过低` };
            }
        }
        return { ok: false, error: lastError || `「${query}」没有可加入队列的版本` };
    }

    async _enqueueFmSong(song) {
        const opts = { origin: 'fm', addedBy: 'FM' };
        if (queuePageUrlForSong(song)) return this._enqueueByPageCandidate(song, opts);
        const query = [queueSongTitle(song), String(song && song.artist || '').trim()].filter(Boolean).join(' ');
        return this._enqueueByQuery(query, Object.assign({}, opts, { strictEntry: song }));
    }

    async skipRoomQueue() {
        if (!this.client.room) return { ok: false, error: '不在房间里' };
        if (!this._currentNp() && !this.queue.items.length) return { ok: false, error: '当前没有正在播放的音乐' };
        try {
            await this.client.sendMessage('/skip');
            this._cancelPendingQueueRetries('skip');
            this.log('⏭️ 已请求官方跳过当前歌曲');
            return { ok: true };
        } catch (e) {
            return { ok: false, error: String((e && e.message) || e || '跳过失败').slice(0, 120) };
        }
    }

    async clearRoomQueue() {
        if (!this.client.room) return { ok: false, error: '不在房间里' };
        try {
            await this.client.sendMessage('/clear');
            this._queueEpoch++;
            this._cancelPendingQueueRetries('clear', { clearDeferred: true });
            this._lastQueueClear = { at: 0, head: null };
            this.log('🧹 已请求官方清空播放列表');
            return { ok: true };
        } catch (e) {
            return { ok: false, error: String((e && e.message) || e || '清空队列失败').slice(0, 120) };
        }
    }

    // ================= FM 漫游（空档补位） =================
    _onPlayed(song) {
        if (this._onHistory) {
            try { this._onHistory(song); } catch { /* 忽略历史记录异常 */ }
        }
        this._rememberFmSong(song);
        this.lastPlayed = {
            id: String(song.id), name: song.name, artist: song.artist,
            source: normQueueSource(song.source) || 'netease', fee: Number(song.fee) || 0,
            duration: Number(song.duration) || 0
        };
    }

    /** 写入 FM 判重历史（source:id + 同名同歌手 key），去重并限长。 */
    _rememberFmSong(song) {
        const history = this.fm.playedHistory;
        for (const key of fmHistoryKeys(song)) {
            if (!history.includes(key)) history.push(key);
        }
        while (history.length > FM_HISTORY_MAX) history.shift();
    }

    _clearFmTimer() {
        if (this.fm.timer) {
            clearTimeout(this.fm.timer);
            this.fm.timer = null;
        }
    }

    _fmSeedFromNp(np) {
        if (!np || typeof np !== 'object') return null;
        const rawName = String(np.name || '').trim();
        if (!rawName) return null;
        const rawArtist = queueArtistText(np);
        // np 的 name 可能已是「歌名 - 歌手」（尤其直链/旧队列），先按音乐库同一规则拆出歌手，
        // 否则「同名同歌手」判重会因整串歌名不同而失效。
        const entry = normalizeLibraryEntry({ name: rawName, artist: rawArtist, artists: np.artists, ar: np.ar, source: np.source, id: np.id });
        return {
            id: np.id == null ? '' : String(np.id),
            name: (entry && entry.name) || rawName,
            artist: (entry && entry.artist) || rawArtist,
            source: normQueueSource(np.source) || 'netease',
            fee: 0,
            duration: Number(np.duration) || 0
        };
    }

    _observeFmNp(np) {
        const sig = this._npSig(np);
        if (!np) {
            if (this.fm.lastNpSig !== '') {
                this.fm.lastNpSig = '';
                this.fm.addedForNpSig = '';
                this._clearFmTimer();
            }
            return;
        }
        if (sig === this.fm.lastNpSig) return;
        this.fm.lastNpSig = sig;
        this.fm.addedForNpSig = '';
        const seed = this._fmSeedFromNp(np);
        if (seed) {
            this.lastPlayed = Object.assign({}, seed);
        }
        if (!this.fm.enabled || !this.fmRoamAllowed) {
            this._clearFmTimer();
            return;
        }
        if (seed) this.fm.seed = Object.assign({}, seed);
        if (seed) this._rememberFmSong(seed);
        this._scheduleFmCheck(np);
    }

    _scheduleFmCheck(np) {
        this._clearFmTimer();
        if (!this.fm.enabled || !this.fmRoamAllowed || !np || !this._fmSeedFromNp(np)) return;
        const duration = Number(np.duration) || 0;
        const start = Number(np.time) || 0;
        if (duration <= 0 || start <= 0) return;
        const sig = this._npSig(np);
        if (this.fm.addedForNpSig && this.fm.addedForNpSig === sig) return;
        const nowSec = Date.now() / 1000;
        const remaining = start + duration - nowSec;
        if (remaining < -5) return;
        const delayMs = remaining <= FM_NEAR_END_SEC + 1 ? 800 : Math.max(800, (remaining - FM_NEAR_END_SEC) * 1000);
        this.fm.timer = setTimeout(() => {
            this.fm.timer = null;
            this._fmNext().catch(() => { });
        }, delayMs);
        if (this.fm.timer.unref) this.fm.timer.unref();
    }

    _announceFm(music, item) {
        const title = String((music && music.name) || (item && item.name) || '').trim();
        if (!title) return;
        const artist = queueArtistText(music) || String((item && item.artist) || '').trim();
        let titleOnly = title;
        if (artist && title.endsWith(' - ' + artist)) {
            titleOnly = title.slice(0, title.length - artist.length - 3).trim() || title;
        }
        const text = `📻 FM漫游：《${titleOnly}》${artist ? ' - ' + artist : ''}`;
        this.log(`📻 FM 播放：${title}${artist ? ' - ' + artist : ''}`);
        Promise.resolve(this._notify(text)).catch(() => { });
    }

    _queueHasPending() {
        return !!(this.queue.items && this.queue.items.length) || this._userEnqueueDepth > 0;
    }

    async _fmNext() {
        if (!this.fm.enabled || !this.fmRoamAllowed || !this.client.room) return { ok: false, skipped: true };
        if (this.fm.adding || this.albumQ) return { ok: false, skipped: true };
        const np = this._currentNp();
        if (!np) return { ok: false, skipped: true };
        const duration = Number(np.duration) || 0;
        const start = Number(np.time) || 0;
        if (duration <= 0 || start <= 0) return { ok: false, skipped: true };
        const remaining = start + duration - Date.now() / 1000;
        if (remaining > FM_NEAR_END_SEC + 3) {
            this._scheduleFmCheck(np);
            return { ok: false, skipped: true };
        }
        if (remaining < -5) return { ok: false, skipped: true };
        const sig = this._npSig(np);
        if (this.fm.addedForNpSig && this.fm.addedForNpSig === sig) return { ok: false, skipped: true };
        if (this._queueHasPending()) return { ok: false, skipped: true };
        const seed = this._fmSeedFromNp(np) || this.fm.seed;
        if (!seed) return { ok: false, skipped: true };
        this.fm.adding = true;
        try {
            let next = null;
            try { next = await this._fmNextProvider(seed, this.fm.playedHistory); } catch { next = null; }
            if (!this.fm.enabled || !this.fmRoamAllowed) return { ok: false, skipped: true };
            if (!next) {
                this.fm.failCount++;
                this.log(`⚠️ FM 未找到相似歌曲（${this.fm.failCount}/3）`);
                if (this.fm.failCount >= 3) await this.stopFm(null, '连续 3 次找不到相似歌，FM 已自动停止');
                return { ok: false, error: '未找到相似歌曲' };
            }
            if (this._queueHasPending()) return { ok: false, skipped: true };
            const r = await this._enqueueFmSong(next);
            if (!r.ok) {
                this.fm.failCount++;
                this.log(`⚠️ FM 下一首加入队列失败（${this.fm.failCount}/3）：${r.error || ''}`);
                if (this.fm.failCount >= 3) await this.stopFm(null, 'FM 连续失败，已自动停止');
                return r;
            }
            this.fm.failCount = 0;
            this.fm.addedForNpSig = sig;
            return r;
        } finally {
            this.fm.adding = false;
        }
    }

    async startFm(byName, opts = {}) {
        if (!this.fmRoamAllowed) {
            this.log('📻 FM 漫游总开关未开启，忽略开启请求');
            return false;
        }
        if (this.albumQ) await this.stopAlbum(null, 'FM 漫游接管');
        this.fm.enabled = true;
        this.fm.playedHistory = [];
        this.fm.failCount = 0;
        this.fm.lastNpSig = '';
        this.fm.addedForNpSig = '';
        const currentSeed = this._fmSeedFromNp(this._currentNp());
        if (currentSeed) {
            this.fm.seed = currentSeed;
            this.lastPlayed = Object.assign({}, currentSeed);
        } else if (!this.fm.seed && this.lastPlayed) {
            this.fm.seed = Object.assign({}, this.lastPlayed);
        }
        const intro = this.fm.seed
            ? `📻 FM漫游已开启（${byName ? '发起者：' + byName : ''}）！当前种子：「${this.fm.seed.name}」，没人点歌时会在快结束时把相似歌加入队列~ 发「/FM结束」停止`
            : `📻 FM漫游已开启（${byName ? '发起者：' + byName : ''}）！请点一首歌作为种子，没人点歌时会在快结束时补相似歌~ 发「/FM结束」停止`;
        this.log(`📻 FM 漫游已开启${byName ? '（' + byName + '）' : ''}`);
        // 自定义点歌指令回复替代默认开启通知；面板按钮/自动流程不传 opts，仍发原 /me 通知
        if (!(opts && opts.suppressReply)) {
            try { await this._notify(intro); } catch { }
        }
        this._observeFmNp(this._currentNp());
        this.emit('state');
        return true;
    }

    async stopFm(byName, reason, opts = {}) {
        const wasRunning = this.fm.enabled;
        this._clearFmTimer();
        this._clearFmFailureWatch();
        this.fm.enabled = false;
        this.fm.seed = null;
        this.fm.failCount = 0;
        this.fm.playedHistory = [];
        this.fm.addedForNpSig = '';
        this.fm.lastNpSig = '';
        for (const it of this.queue.items) {
            if (it.origin === 'fm') it.fmStopped = true;
        }
        if (wasRunning) {
            const msg = byName ? `📻 FM漫游已结束（${byName} 停止）` : `📻 FM漫游已结束${reason ? '（' + reason + '）' : ''}`;
            this.log('📻 FM 已停止' + (reason ? '：' + reason : ''));
            if (!(opts && opts.suppressReply)) {
                try { await this._notify(msg); } catch { }
            }
        }
        this.emit('state');
        return wasRunning;
    }

    // ================= 专辑连播 =================
    async quickPlayAlbum(query) {
        if (this.isSending) return { ok: false, error: '正在处理上一首，稍候' };
        if (!this.client.room) return { ok: false, error: '不在房间里' };
        const q = cleanKeyword(query);
        if (!q) return { ok: false, error: '专辑关键词为空' };
        if (this.queue.items.length) {
            return { ok: false, error: '官方播放列表里还有待播歌曲，请先发送 /清空队列 再开始专辑连播' };
        }

        if (this.fm && this.fm.enabled) await this.stopFm(null, '开始专辑连播');

        const albums = await searchAlbums(q, 8);
        if (!albums.length) return { ok: false, error: '没找到相关专辑' };

        const tokens = tokenize(q);
        let best = null, bestScore = -1;
        for (const a of albums) {
            const s = scoreMatch({ name: a.name, artist: a.artist }, tokens, q);
            if (s > bestScore) { bestScore = s; best = a; }
        }
        if (!best || bestScore < 0.3) {
            const names = albums.slice(0, 3).map(a => `《${a.name}》${a.artist}`).join(' / ');
            return { ok: false, error: `没找到足够匹配的专辑（候选：${names}）` };
        }

        const tracks = await getAlbumTracks(best.id);
        if (!tracks.length) return { ok: false, error: `《${best.name}》拿不到曲目列表` };
        if (tracks.length > 30) tracks.length = 30;

        this.albumQ = {
            id: best.id, name: best.name, artist: best.artist,
            tracks, idx: 0, curTitle: '', curId: '', startedBy: ''
        };
        this.log(`💿 专辑连播启动：《${best.name}》- ${best.artist}（${tracks.length} 首）`);
        this._startAlbumTimer();
        await this._albumPlayNext();
        return { ok: true, name: best.name, count: tracks.length };
    }

    _startAlbumTimer() {
        if (this._albumTimer) return;
        this._albumTimer = setInterval(() => {
            this._albumTick().catch(() => { });
        }, this._albumTickMs);
    }

    _stopAlbumTimer() {
        if (this._albumTimer) { clearInterval(this._albumTimer); this._albumTimer = null; }
    }

    // 记录「当前播到第几首」，重启/被打断后能从这首接着播
    _saveAlbumState(q, idx) {
        try {
            fs.mkdirSync(path.dirname(this._albumStatePath), { recursive: true });
            const data = {
                id: String(q.id || ''), name: q.name, artist: q.artist,
                startedBy: q.startedBy || '', idx, savedAt: Date.now(),
                tracks: (q.tracks || []).map(t => ({
                    id: String(t.id || ''), name: t.name, artist: t.artist,
                    duration: Number(t.duration) || 0, fee: Number(t.fee) || 0,
                    source: t.source || 'netease', shareURL: t.shareURL || '', cover: t.cover || ''
                }))
            };
            fs.writeFileSync(this._albumStatePath, JSON.stringify(data, null, 2), 'utf8');
        } catch (e) { this.log(`⚠️ 保存专辑进度失败：${e.message}`); }
    }

    _loadAlbumState() {
        try { return JSON.parse(fs.readFileSync(this._albumStatePath, 'utf8')); } catch { return null; }
    }

    _clearAlbumState() {
        try { fs.unlinkSync(this._albumStatePath); } catch { }
    }

    // 继续上次没放完的专辑
    async resumeAlbum(byName) {
        if (this.albumQ) return { ok: false, error: '专辑连播正在进行中（发 /结束专辑 可停止）' };
        if (this.isSending) return { ok: false, error: '上一首还在处理中，稍候' };
        if (!this.client.room) return { ok: false, error: '不在房间里' };
        if (this.queue.items.length) {
            return { ok: false, error: '官方播放列表里还有待播歌曲，请先发送 /清空队列 再继续专辑' };
        }
        const st = this._loadAlbumState();
        if (!st || !Array.isArray(st.tracks) || !st.tracks.length) return { ok: false, error: '没有可继续的专辑' };
        const idx = Number(st.idx) || 0;
        if (idx < 0 || idx >= st.tracks.length) {
            this._clearAlbumState();
            return { ok: false, error: '上一张专辑已经播完' };
        }
        const tracks = st.tracks.map(t => ({
            id: String(t.id || ''), name: t.name, artist: t.artist,
            duration: Number(t.duration) || 0, fee: Number(t.fee) || 0,
            source: t.source || 'netease', shareURL: t.shareURL || '', cover: t.cover || ''
        }));
        this.albumQ = {
            id: st.id, name: st.name, artist: st.artist,
            tracks, idx, curTitle: '', curId: '', startedBy: byName || st.startedBy || ''
        };
        this.log(`💿 继续专辑：《${st.name}》从第 ${idx + 1}/${tracks.length} 首接着播${byName ? `（${byName}）` : ''}`);
        this._startAlbumTimer();
        await this._albumPlayNext();
        return { ok: true, name: st.name, idx, count: tracks.length };
    }

    // 停止专辑连播
    async stopAlbum(from, reason, opts = {}) {
        if (!this.albumQ) return false;
        const name = this.albumQ.name;
        const finished = reason === '全部播完';
        this.albumQ = null;
        this._stopAlbumTimer();
        if (finished) this._clearAlbumState();
        this.log(`💿 专辑连播停止：《${name}》${reason ? `（${reason}）` : ''}`);
        if (!(opts && opts.suppressReply)) {
            this._notify(`⏹️ 专辑连播《${name}》已停止${reason ? `（${reason}）` : ''}${finished ? '' : '，发 /继续专辑 可接着播'}`).catch(() => { });
        }
        return true;
    }

    // np 是不是「别人的歌」（打断判定用，只认歌名）
    _albumIsOther(np, q) {
        if (!np || !q || !q.curTitle) return false;
        if (!String(np.name || '').trim()) return false;
        return !this._npMatches(np, { id: q.curId, name: q.curTitle });
    }

    // 播放队列当前指向的一首（成功后立刻落计时，避免重复起播）
    async _albumPlayNext() {
        if (!this.albumQ) return;
        if (this._albumPlaying) return;
        this._albumPlaying = true;
        try {
            while (this.albumQ) {
                const q = this.albumQ;
                const i = q.idx;
                if (i >= q.tracks.length) { await this.stopAlbum(null, '全部播完'); return; }
                if (this.isSending) return;
                const song = q.tracks[i];
                this.log(`💿 专辑连播 ${i + 1}/${q.tracks.length}: ${song.name} - ${song.artist}${song.fee ? `（VIP fee=${song.fee}）` : ''}`);
                let r = { ok: false, error: '' };
                try { r = await this.play(song); } catch (e) { r = { ok: false, error: e.message }; }
                if (this.albumQ !== q) return;

                if (r.ok) {
                    const dur = Number(song.duration) || 0;
                    q.startedAt = Date.now();
                    q.curDurMs = dur > 0 ? dur * 1000 + 8000 : 5 * 60 * 1000;
                    q.curTitle = song.name;
                    q.curId = String(song.id || '');
                    q.retries = 0;
                    this._saveAlbumState(q, i);
                    this._notify(`🎵 《${q.name}》 ${i + 1}/${q.tracks.length}：${song.name} - ${song.artist}`).catch(() => { });
                    if (dur <= 0) {
                        getNeteaseDuration(song.id).then(d => {
                            if (this.albumQ === q && q.idx === i && q.curTitle === song.name && Number(d) > 0) {
                                q.curDurMs = Number(d) * 1000 + 8000;
                            }
                        }).catch(() => { });
                    }
                    return;
                }

                const transient = /还在处理中|房间接口不稳定|fetch failed|timeout|aborted|网络|限速|稍候/i.test(String(r.error || ''));
                if (transient && (q.retries || 0) < 2) {
                    q.retries = (q.retries || 0) + 1;
                    q.startedAt = 0;
                    q.curDurMs = 0;
                    q.curTitle = '';
                    this.log(`🔁 专辑重试 ${song.name}（${q.retries}/2）：${String(r.error).slice(0, 80)}`);
                    return;
                }

                this.log(`⏭️ 专辑跳过 ${song.name} - ${song.artist}：${String(r.error).slice(0, 100)}`);
                this._notify(`⏭️ 跳过 ${song.name} - ${song.artist}（${String(r.error).slice(0, 60)}）`).catch(() => { });
                q.idx++;
                q.retries = 0;
                q.startedAt = 0;
                q.curDurMs = 0;
                q.curTitle = '';
                if (q.idx >= q.tracks.length) { await this.stopAlbum(null, '全部播完'); return; }
            }
        } finally {
            this._albumPlaying = false;
        }
    }

    // 专辑队列心跳：计时到点切下一首；np 变成别人的歌停止队列
    async _albumTick() {
        const q = this.albumQ;
        if (!q) { this._stopAlbumTimer(); return; }
        if (this._albumTicking) return;
        if (this.isSending) return;
        if (!this.client.room) return;
        this._albumTicking = true;
        try {
            if (!this.albumQ) return;
            if (!this.albumQ.startedAt) {
                await this._albumPlayNext();
                return;
            }
            let np = null;
            try { np = this._cachedNp(); } catch { np = null; }
            if (this._albumIsOther(np, q)) {
                // np 由 WebSocket 音乐事件/重连快照直接维护；不再为二次确认发 roomJSON。
                await this.stopAlbum(null, '被其他点播打断');
                return;
            }
            const elapsed = Date.now() - q.startedAt;
            if (q.curDurMs && elapsed >= q.curDurMs) {
                q.idx++;
                q.startedAt = 0;
                q.curDurMs = 0;
                q.curTitle = '';
                await this._albumPlayNext();
            }
        } finally {
            this._albumTicking = false;
        }
    }

    // 聊天消息入口：FM / 专辑 / 点歌
    async handleChat(talk) {
        if (talk.type !== 'message' || talk.self) return false;
        const text = String(talk.message || '').trim();
        if (!text) return false;
        const from = talk.from ? talk.from.name : '';
        // 触发词解析（旧默认宽松写法 + 账号自定义别名）由共享模块完成；
        // 某条指令配置自定义别名后，该指令的旧默认写法全部停用。
        const commandAliases = (this.config && this.config.ai && this.config.ai.commandAliases) || {};
        const hit = BotCommands.matchCommand(text, commandAliases, 'music');
        if (!hit) return false;
        // 成员权限：开启「仅授权成员可点歌」后只允许主人与带「点歌」标签的成员；关闭时保持公开。
        const aiCfg = (this.config && this.config.ai) || {};
        if (aiCfg.musicAuthOnly === true && !Members.canUseMusic(this.config && this.config.members, Members.userFromTalk(talk), true)) {
            this.log(`🚫 仅授权成员可点歌，忽略 ${from || '未知用户'} 的点歌指令（${hit.id}）`);
            return true;
        }

        if (hit.id === 'fm-stop') {
            const custom = this._commandReplyText('fm-stop', talk);
            try {
                const stopped = await this.stopFm(from, undefined, { suppressReply: !!custom });
                if (stopped) {
                    if (custom) await this._sendCustomCommandReply('fm-stop', talk);
                } else {
                    // FM 本来就没在运行：算失败/无实际动作，按失败的独立开关决定是否回复
                    await this._sendCommandFailure('fm-stop', talk, '');
                }
            } catch (e) {
                this.log(`⚠️ 点歌指令执行失败（fm-stop）：${String(e.message).slice(0, 120)}`);
                await this._sendCommandFailure('fm-stop', talk, '');
            }
            return true;
        }
        if (hit.id === 'fm-start') {
            if (!this.fmRoamAllowed) {
                this.log(`🚫 FM 漫游总开关未开启，忽略 ${from || '未知用户'} 的开启请求`);
                await this._sendCommandFailure('fm-start', talk, '');
                return true;
            }
            const custom = this._commandReplyText('fm-start', talk);
            try {
                await this.startFm(from, { suppressReply: !!custom });
                if (custom) await this._sendCustomCommandReply('fm-start', talk);
            } catch (e) {
                this.log(`⚠️ 点歌指令执行失败（fm-start）：${String(e.message).slice(0, 120)}`);
                await this._sendCommandFailure('fm-start', talk, '');
            }
            return true;
        }

        if (hit.id === 'queue-skip') {
            const custom = this._commandReplyText('queue-skip', talk);
            try {
                const r = await this.skipRoomQueue();
                if (r.ok) {
                    if (custom) await this._sendCustomCommandReply('queue-skip', talk);
                } else {
                    await this._sendCommandFailure('queue-skip', talk, `❌ ${from ? '@' + from + ' ' : ''}跳过失败：${r.error || '当前没有可跳过的音乐'}`);
                }
            } catch (e) {
                this.log(`⚠️ 点歌指令执行失败（queue-skip）：${String(e.message).slice(0, 120)}`);
                await this._sendCommandFailure('queue-skip', talk, `❌ 跳过失败：${String((e && e.message) || e).slice(0, 80)}`);
            }
            return true;
        }
        if (hit.id === 'queue-clear') {
            const custom = this._commandReplyText('queue-clear', talk);
            try {
                const r = await this.clearRoomQueue();
                if (r.ok) {
                    if (custom) await this._sendCustomCommandReply('queue-clear', talk);
                } else {
                    await this._sendCommandFailure('queue-clear', talk, `❌ ${from ? '@' + from + ' ' : ''}清空队列失败：${r.error || '不在房间里'}`);
                }
            } catch (e) {
                this.log(`⚠️ 点歌指令执行失败（queue-clear）：${String(e.message).slice(0, 120)}`);
                await this._sendCommandFailure('queue-clear', talk, `❌ 清空队列失败：${String((e && e.message) || e).slice(0, 80)}`);
            }
            return true;
        }

        if (hit.id === 'album-stop') {
            const custom = this._commandReplyText('album-stop', talk);
            try {
                const stopped = await this.stopAlbum(from, undefined, { suppressReply: !!custom });
                if (stopped) {
                    if (custom) await this._sendCustomCommandReply('album-stop', talk);
                } else {
                    // 没有正在播放的专辑可停：算失败/无实际动作，按失败开关决定是否回复
                    await this._sendCommandFailure('album-stop', talk, '');
                }
            } catch (e) {
                this.log(`⚠️ 点歌指令执行失败（album-stop）：${String(e.message).slice(0, 120)}`);
                await this._sendCommandFailure('album-stop', talk, '');
            }
            return true;
        }
        if (hit.id === 'album-resume') {
            const rr = await this.resumeAlbum(from).catch(e => ({ ok: false, error: e.message }));
            if (!rr.ok) {
                await this._sendCommandFailure('album-resume', talk, `❌ ${from ? '@' + from + ' ' : ''}继续专辑失败：${rr.error}`);
            } else {
                await this._sendCustomCommandReply('album-resume', talk);
            }
            return true;
        }
        if (hit.id === 'album') {
            if (this.cfg.autoPlay === false) return false;
            const keyword = String(hit.arg || '').trim();
            if (!keyword) return false;
            if (!this._allowSongRequest(talk)) {
                await this._sendCommandFailure('album', talk, '');
                return true;
            }
            this.log(`💿 ${from || '有人'} 点播专辑: ${keyword}`);
            const ar = await this.quickPlayAlbum(keyword).catch(e => ({ ok: false, error: e.message }));
            if (!ar.ok) {
                await this._sendCommandFailure('album', talk, `❌ ${from ? '@' + from + ' ' : ''}专辑连播失败：${ar.error}`);
            } else {
                await this._sendCustomCommandReply('album', talk);
            }
            return true;
        }

        if (hit.id === 'song') {
            if (this.cfg.autoPlay === false) return false;
            const keyword = String(hit.arg || '').trim();
            if (!keyword || keyword === '歌' || keyword === '一首歌' || keyword === '首歌') return false;
            if (!this._allowSongRequest(talk)) {
                await this._sendCommandFailure('song', talk, '');
                return true;
            }

            this.log(`🎵 ${from || '有人'} 点播（加入官方队列）: ${keyword}`);
            const r = await this.enqueueQuery(keyword, { addedBy: from });
            if (!r.ok) {
                await this._sendCommandFailure('song', talk, `❌ ${from ? '@' + from + ' ' : ''}点播失败：${r.error}`);
            } else {
                // 点歌成功回复支持 {song}=歌名、{artist}=歌手（取实际播放版本；旧调用/测试桩只返回 name 时回退 name）
                await this._sendCustomCommandReply('song', talk, {
                    song: String(r.title != null && r.title !== '' ? r.title : (r.name || '')).trim(),
                    artist: String(r.artist || '').trim()
                });
            }
            return true;
        }
        return false;
    }

    // 网易云主选、原唱优先；选定后直链模式先 .icu/GD，再同曲官方地址，最后 QQ 同名同歌手兜底。
    async quickPlay(keyword) {
        if (this.isSending) return { ok: false, error: '上一首歌还在处理中，稍候' };
        this.isSending = true;
        try {
            return await this._quickPlayInner(keyword);
        } finally {
            this.isSending = false;
        }
    }

    async _quickPlayInner(keyword) {
        const query = cleanKeyword(keyword);
        if (!query) return { ok: false, error: '关键词为空' };

        // ① 网易云搜索（简繁都查，合并去重）
        const wantsCoverQuery = wantsCover(query);
        const nePool = [];
        const neSeen = new Set();
        const neLists = await Promise.all(variants(query).map(q => searchNetease(q, 0, SEARCH_LIMIT)));
        for (const list of neLists) {
            for (const s of list) {
                const id = String(s.id);
                if (neSeen.has(id)) continue;
                neSeen.add(id);
                nePool.push(s);
            }
        }

        await enrichSongs(nePool, { query, wantsCover: wantsCoverQuery });

        // 选歌身份只由网易云决定：QQ 不参与原唱裁决，也不能改写或清空网易候选。
        // 只有下面整段网易链路全部失败（或网易没有高置信度候选）后，才进入 QQ 兜底。
        const neCandidates = pickNeteaseCandidates(nePool, query, NET_EASE_MAX_TRIES);
        const ref = (neCandidates[0] && neCandidates[0].song) || null;
        if (!neCandidates.length && nePool.length) {
            this.log('🔎 网易结果与查询匹配不足，不按搜索原始顺序猜歌；转 QQ 兜底');
        }

        if (neCandidates.length) {
            this.log(`🔎 网易候选: ${neCandidates.map(x => {
                const tag = x.info.isOriginal ? ' [原唱]' : (x.info.metaCover ? ' [翻唱]' : '');
                return `${x.song.name} - ${x.song.artist}${tag}`;
            }).join(' / ')}`);
        }

        let lastError = '';
        const thirdParty = this._thirdPartyEnabled();
        for (const cand of neCandidates) {
            const official = await this._tryOfficialFull(cand.song);
            if (official.ok) return official.result;
            if (!thirdParty) {
                const page = `https://music.163.com/song?id=${encodeURIComponent(String(cand.song.id))}`;
                const r = await this._playCandidates([{ url: page, tag: '网易页面', song: cand.song }]);
                if (r.ok) return r;
                lastError = r.error;
                continue;
            }
            // directMode=true：选定的网易候选先试第三方直链，失败后再走同曲官方外链/页面。
            const icu = await resolveIcu(cand.song);
            if (icu.ok) {
                this.log(`🧰 优先使用 .icu 直链：${cand.song.name} - ${cand.song.artist}`);
                const r = await this._playCandidates(icuCandidates(icu, cand.song));
                if (r.ok) return r;
                lastError = r.error;
                this.log(`⚠️ .icu 直链未生效：${r.error}`);
            } else {
                this.log(`⏭️ .icu 无播放地址：${icu.reason}`);
                lastError = icu.reason;
            }

            const gd = await resolveGd(cand.song);
            if (gd.ok) {
                this.log(`🧰 使用 GD Studio 直链：${cand.song.name} - ${cand.song.artist}`);
                const r = await this._playCandidates(gdCandidates(gd, cand.song));
                if (r.ok) return r;
                lastError = r.error;
                this.log(`⚠️ GD 直链未生效：${r.error}`);
            } else if (lastError) {
                this.log(`⏭️ GD 也无播放地址：${gd.reason}`);
            }

            const probe = await probeNetease(cand.song);
            if (probe.playable) {
                const r = await this._playCandidates([
                    { url: probe.url, tag: '网易外链', song: cand.song }
                ]);
                if (r.ok) return r;
                lastError = r.error;
            } else {
                lastError = lastError || probe.reason;
                this.log(`⏭️ 网易候选「${cand.song.name} - ${cand.song.artist}」不可匿名播放：${probe.reason}`);
            }

            const page = `https://music.163.com/song?id=${encodeURIComponent(String(cand.song.id))}`;
            const pageResult = await this._playCandidates([{ url: page, tag: '网易页面', song: cand.song }]);
            if (pageResult.ok) return pageResult;
            lastError = lastError || pageResult.error;
        }

        // ② QQ 同名同歌手兜底
        if (ref) {
            const qqs = await findQqEquivalents(ref, QQ_MAX_TRIES);
            if (qqs.length) {
                this.log(`🔁 网易第三方直链与官方地址都失败，尝试 QQ 同名同歌手版本（${qqs.length} 首）`);
                for (const q of qqs) {
                    const official = await this._tryOfficialFull(q);
                    if (official.ok) return official.result;
                }
                // 官方匿名 128k 优先（directMode=false 时不请求第三方 QQ 解析）
                const anonCandidates = [];
                for (const q of qqs) {
                    let a = null;
                    if (thirdParty) a = await resolveQQ({ id: q.id, source: 'qqmusic' });
                    else {
                        const officialUrl = await resolveQQAnonymous(q.id);
                        if (officialUrl) a = { url: officialUrl, tag: 'QQ-匿名128k' };
                    }
                    if (a && a.url) {
                        anonCandidates.push({ url: a.url, tag: a.tag || 'QQ匿名', song: q });
                    }
                }
                if (anonCandidates.length) {
                    const r = await this._playCandidates(anonCandidates);
                    if (r.ok) return r;
                    lastError = r.error;
                    this.log(`⚠️ QQ 匿名 128k 未生效，改发页面 URL`);
                }
                const r = await this._playCandidates(
                    qqs.map(q => ({ url: qqPageUrl(q.id), tag: 'QQ等价', song: q }))
                );
                if (r.ok) return r;
                lastError = r.error;
            } else {
                this.log(`⚠️ QQ 未找到「${ref.name} - ${ref.artist}」同名同歌手版本`);
            }
            return {
                ok: false,
                error: lastError || `「${query}」没有可匿名播放的版本`
            };
        }

        // ③ QQ 直接搜（同样要求高重合度）
        let qqPool = [];
        let qqCandidates = [];
        const qqSeen = new Set();
        const qqLists = await Promise.all(variants(query).map(q => searchQQ(q, 0, PAGE_SIZE)));
        for (const list of qqLists) {
            for (const s of list) {
                const id = String(s.id);
                if (qqSeen.has(id)) continue;
                qqSeen.add(id);
                qqPool.push(s);
            }
        }
        const qqRanked = rankSongs(qqPool, query);
        qqCandidates = qqRanked
            .filter(x => x.info.qualified)
            .slice(0, QQ_MAX_TRIES);

        const qqTop = qqRanked.find(x => x.info.qualified);
        if (thirdParty && qqTop) {
            const neByArtist = await findNeteaseByArtist(qqTop.song, 1);
            if (neByArtist.length) {
                const neSong = neByArtist[0];
                this.log(`🧭 按 QQ 线索反查网易：${neSong.name} - ${neSong.artist}`);
                const official = await this._tryOfficialFull(neSong);
                if (official.ok) return official.result;
                const icu = await resolveIcu(neSong);
                if (icu.ok) {
                    this.log(`🧰 优先使用 .icu 直链：${neSong.name} - ${neSong.artist}`);
                    const r = await this._playCandidates(icuCandidates(icu, neSong));
                    if (r.ok) return r;
                    lastError = r.error;
                }
                const gd = await resolveGd(neSong);
                if (gd.ok) {
                    this.log(`🧰 使用 GD Studio 直链：${neSong.name} - ${neSong.artist}`);
                    const r = await this._playCandidates(gdCandidates(gd, neSong));
                    if (r.ok) return r;
                    lastError = r.error;
                }
                const probe = await probeNetease(neSong);
                if (probe.playable) {
                    const r = await this._playCandidates([
                        { url: probe.url, tag: '网易外链', song: neSong }
                    ]);
                    if (r.ok) return r;
                    lastError = r.error;
                }
            }
        }

        if (qqCandidates.length) {
            this.log(`🔎 QQ候选: ${qqCandidates.map(x => `${x.song.name} - ${x.song.artist}`).join(' / ')}`);
            for (const x of qqCandidates) {
                const official = await this._tryOfficialFull(x.song);
                if (official.ok) return official.result;
            }
            // 匿名 128k 优先
            const anonCandidates = [];
            for (const x of qqCandidates) {
                let a = null;
                if (thirdParty) a = await resolveQQ({ id: x.song.id, source: 'qqmusic' });
                else {
                    const officialUrl = await resolveQQAnonymous(x.song.id);
                    if (officialUrl) a = { url: officialUrl, tag: 'QQ-匿名128k' };
                }
                if (a && a.url) anonCandidates.push({ url: a.url, tag: a.tag || 'QQ匿名', song: x.song });
            }
            if (anonCandidates.length) {
                const r = await this._playCandidates(anonCandidates);
                if (r.ok) return r;
                lastError = r.error;
            }
            const r = await this._playCandidates(
                qqCandidates.map(x => ({ url: qqPageUrl(x.song.id), tag: 'QQ页面', song: x.song }))
            );
            if (r.ok) return r;
            lastError = r.error;
        }

        if (!nePool.length && !qqPool.length && !lastError) {
            return { ok: false, error: `未找到「${query}」` };
        }
        if (!neCandidates.length && !qqCandidates.length && !lastError) {
            return { ok: false, error: `「${query}」匹配度过低` };
        }
        return { ok: false, error: lastError || `「${query}」没有可匿名播放的版本` };
    }

    nowPlaying() {
        const room = this.client.room;
        return (room && (room.np || room.music)) || null;
    }
}

// =============== 歌曲封面（与搜索使用同一组音源） ===============
const _songCoverCache = new Map();
const SONG_COVER_HIT_TTL_MS = 10 * 60 * 1000;
const SONG_COVER_MISS_TTL_MS = 60 * 1000;

function pickCoverCandidate(list, opts) {
    const arr = Array.isArray(list) ? list : [];
    const id = String(opts.id || '').trim();
    const name = String(opts.name || '').trim();
    const artist = String(opts.artist || '').trim();
    if (!arr.length) return null;
    if (id) {
        const byId = arr.find(s => s && String(s.id) === id);
        if (byId) return byId;
    }
    if (!name) return null;
    const sameName = arr.filter(s => s && nameConsistent(s, { name }));
    if (!sameName.length) return null;
    if (artist) {
        const exact = sameName.find(s => artistConsistent(s, { artist }));
        if (exact) return exact;
    }
    return sameName[0];
}

/**
 * 按网易云 / QQ 音乐（与搜索相同源）解析专辑封面。
 * 有 source+id 时优先按原音源查询，再按歌名+歌手匹配；找不到返回空 cover，由前端不显示封面。
 */
async function resolveSongCover(opts = {}) {
    const source = String(opts.source || '').trim().toLowerCase();
    const id = String(opts.id || '').trim();
    const name = String(opts.name || '').trim();
    const artist = String(opts.artist || '').trim();
    if (!name && !id) return { ok: true, cover: '' };
    const cacheKey = [source, id, name, artist].join('|');
    const cached = _songCoverCache.get(cacheKey);
    if (cached && Date.now() - cached.at <= cached.ttl) return cached.data;
    const remember = (data, ttl) => {
        _songCoverCache.set(cacheKey, { at: Date.now(), ttl, data });
        if (_songCoverCache.size > 300) {
            const now = Date.now();
            for (const [k, v] of _songCoverCache) if (now - v.at > v.ttl) _songCoverCache.delete(k);
        }
        return data;
    };
    const isQQ = /qq/i.test(source);
    const isNe = !source || /netease|^(?:wy|163)$/.test(source);
    const toResult = (hit) => ({
        ok: true,
        cover: String((hit && hit.cover) || '').trim(),
        name: String((hit && hit.name) || name || ''),
        artist: String((hit && hit.artist) || artist || ''),
        album: String((hit && hit.album) || ''),
        source: String((hit && hit.source) || (isQQ ? 'qqmusic' : 'netease')),
        id: String((hit && hit.id) || id || '')
    });

    if (isNe && id && /^\d+$/.test(id)) {
        try {
            const details = await fetchSongDetails([id]);
            const d = details.get(id);
            if (d) {
                const song = normalizeNeteaseSong(d);
                if (song.cover) return remember(toResult(song), SONG_COVER_HIT_TTL_MS);
            }
        } catch { /* 详情失败继续按歌名搜索 */ }
    }

    const keyword = [name, artist].filter(Boolean).join(' ').trim();
    if (keyword) {
        let candidates = [];
        try {
            if (isQQ) candidates = await searchQQ(keyword, 0, 10);
            else if (isNe) candidates = await searchNetease(keyword, 0, 10);
            else {
                const [ne, qq] = await Promise.all([searchNetease(keyword, 0, 10), searchQQ(keyword, 0, 10)]);
                candidates = [...ne, ...qq];
            }
        } catch { candidates = []; }
        const hit = pickCoverCandidate(candidates, { id, name, artist });
        if (hit && hit.cover) return remember(toResult(hit), SONG_COVER_HIT_TTL_MS);
    }
    return remember({ ok: true, cover: '' }, SONG_COVER_MISS_TTL_MS);
}

module.exports = {
    MusicManager,
    searchSongsPage, searchNetease, searchQQ, resolveSongCover,
    resolveNetease, resolveQQ, resolveQQAnonymous, probeNetease, resolveIcu, resolveGd,
    searchAlbums, getAlbumTracks,
    matchInfo, scoreMatch, tokenize, cleanKeyword,
    isCoverTitle, isLiveOrAccompaniment, queryWantsLive, wantsCover, titleCore,
    rankSongs, pickNeteaseCandidates, qqEquivalentCandidates, findQqEquivalents,
    findNeteaseByArtist, enrichSongs, fetchSongDetails,
    buildArtistIndex, candidateKey, artistContains, songPop,
    nameConsistent, artistConsistent, versionConsistent,
    getNeteaseDuration, getFmNextSong, normText, baseName,
    filterLibrarySongMatches, probeReplayUrl, playedAudioUrlOf,
    assessPlaybackCompleteness,
    REPLAY_URL_CACHE_TTL_MS, REPLAY_URL_PROBE_TIMEOUT_MS, REPLAY_CACHE_CONFIRM_MS
};
