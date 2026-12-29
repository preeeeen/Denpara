'use strict';

/**
 * Denpara 一起看 —— 搜索源配置（仅后端读取）
 *
 * 说明：
 * - 前端只会拿到 { id, name }，不会拿到这里的接口/解析地址。
 * - 想新增搜索源，在 WATCH_SEARCH_SOURCES 里追加一项即可：
 *     id         唯一标识（前端搜索与播放时回传）
 *     name       界面显示名（只显示名字，不显示链接）
 *     api        苹果 CMS V10 接口地址（type=apple 时必填，如 .../api.php/provide/vod/）
 *     parseMode  'direct' = 搜索结果里已经是 m3u8/直链
 *     parseUrl   可选：第三方解析接口模板，{url} 会替换为 encodeURIComponent(视频页链接)
 *     referer    请求接口时的 Referer
 */
const WATCH_SEARCH_SOURCES = [
    {
        // 苹果 CMS V10 直链源：以下均于 2026-12-26 实测搜索接口可返回列表，
        // 且播放地址能探到 m3u8（parseApplePlayUrls 会把含 m3u8 的线路排到前面）。
        id: 'iqy',
        name: '爱奇艺',
        type: 'apple',
        api: 'https://iqiyizyapi.com/api.php/provide/vod',
        parseMode: 'direct',
        parseUrl: '',
        referer: 'https://iqiyizyapi.com/'
    },
    {
        id: 'uku',
        name: 'U库',
        type: 'apple',
        // 基础接口比 /at/json/ 更稳定；搜索关键词可能偶发超时或空结果。
        api: 'https://api.ukuapi88.com/api.php/provide/vod',
        parseMode: 'direct',
        parseUrl: '',
        referer: 'https://api.ukuapi88.com/'
    },
    {
        id: 'zy360',
        name: '360资源',
        type: 'apple',
        api: 'https://360zyzz.com/api.php/provide/vod',
        parseMode: 'direct',
        parseUrl: '',
        referer: 'https://360zyzz.com/'
    },
    {
        id: 'hn',
        name: '红牛资源',
        type: 'apple',
        // 首条线路 hnyun 是 HTML 分享页，hnm3u8 线路才是直链 m3u8（解析时会自动排前）。
        api: 'https://www.hongniuzy2.com/api.php/provide/vod',
        parseMode: 'direct',
        parseUrl: '',
        referer: 'https://www.hongniuzy2.com/'
    },
    {
        id: 'hy',
        name: '虎牙资源',
        type: 'apple',
        // hym3u8 为直链 m3u8。
        api: 'https://www.huyaapi.com/api.php/provide/vod',
        parseMode: 'direct',
        parseUrl: '',
        referer: 'https://www.huyaapi.com/'
    },
    {
        id: 'hh',
        name: '豪华资源',
        type: 'apple',
        // hhm3u8 为直链 m3u8。
        api: 'https://hhzyapi.com/api.php/provide/vod',
        parseMode: 'direct',
        parseUrl: '',
        referer: 'https://hhzyapi.com/'
    },
    {
        id: 'md',
        name: '魔都动漫',
        type: 'apple',
        // 偶发超时，但搜索和 m3u8 探活可用。
        api: 'https://caiji.moduapi.cc/api.php/provide/vod',
        parseMode: 'direct',
        parseUrl: '',
        referer: 'https://caiji.moduapi.cc/'
    },
];

const HTML_ENTITIES = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    '#39': "'", '#34': '"'
};

function decodeEntities(s) {
    return String(s == null ? '' : s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (m, code) {
        const k = String(code || '').toLowerCase();
        if (HTML_ENTITIES[k] !== undefined) return HTML_ENTITIES[k];
        if (k.charAt(0) === '#') {
            const n = k.charAt(1) === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
            if (isFinite(n) && n > 0 && n <= 0x10ffff) {
                try { return String.fromCodePoint(n); } catch { return m; }
            }
        }
        return m;
    });
}

/** 去掉搜索接口标题里的 <em class="keyword"> 等高亮标签并还原实体。 */
function cleanSearchText(s) {
    return decodeEntities(String(s == null ? '' : s).replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
}

/** 只接受 http(s) 地址；苹果 CMS 的图片经常是 // 开头，补成 https。 */
function normalizeMediaUrl(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (s.indexOf('//') === 0) return 'https:' + s;
    if (/^https?:\/\//i.test(s)) return s;
    return '';
}

/** 苹果 CMS 播放地址常用 http，部分浏览器/网络环境会混合内容拦截；按参考插件规则补成 https。 */
function normalizePlayUrl(raw) {
    const s = normalizeMediaUrl(raw);
    return s ? s.replace(/^http:\/\//i, 'https://') : '';
}

function listWatchSearchSources() {
    return WATCH_SEARCH_SOURCES.map(function (s) {
        return { id: s.id, name: s.name };
    });
}

function getWatchSearchSource(id) {
    const key = String(id || '').trim();
    if (key) {
        const hit = WATCH_SEARCH_SOURCES.find(function (s) { return s.id === key; });
        if (hit) return hit;
        return null;
    }
    return WATCH_SEARCH_SOURCES[0] || null;
}

/** 拆分苹果 CMS 的 vod_play_from / vod_play_url（多线路 $$$，单线路多集 #，单集 名称$地址）。 */
function parseApplePlayUrls(fromRaw, urlRaw) {
    const MAX_EPISODES_PER_LINE = 300;
    const MAX_LINES = 10;
    const froms = String(fromRaw || '').split('$$$');
    const blocks = String(urlRaw || '').split('$$$');
    const out = [];
    for (let i = 0; i < blocks.length; i++) {
        const eps = [];
        const entries = String(blocks[i] || '').split('#');
        for (let j = 0; j < entries.length; j++) {
            const s = String(entries[j] || '').trim();
            if (!s) continue;
            const at = s.indexOf('$');
            const name = at < 0 ? '正片' : (s.slice(0, at).trim() || '正片');
            const rawUrl = at < 0 ? s : s.slice(at + 1).trim();
            if (rawUrl.length > 2048) continue;
            const url = normalizePlayUrl(rawUrl);
            if (!url) continue;
            eps.push({ name: name.slice(0, 80), url: url });
            if (eps.length >= MAX_EPISODES_PER_LINE) break;
        }
        if (eps.length) {
            out.push({ name: (cleanSearchText(froms[i]) || ('线路' + (i + 1))).slice(0, 80), episodes: eps });
        }
        if (out.length >= MAX_LINES) break;
    }
    // 有 m3u8 的线路优先，和参考插件保持一致。
    out.sort(function (a, b) {
        const am = a.episodes.some(function (e) { return /\.m3u8(\?|#|$)/i.test(e.url); }) ? 0 : 1;
        const bm = b.episodes.some(function (e) { return /\.m3u8(\?|#|$)/i.test(e.url); }) ? 0 : 1;
        return am - bm;
    });
    return out;
}

function parseAppleSearch(json, source, page) {
    const list = Array.isArray(json && json.list) ? json.list : null;
    if (!list) throw new Error((json && json.msg) || '影视接口返回格式异常');
    const items = [];
    for (let i = 0; i < list.length; i++) {
        const it = list[i] || {};
        const title = cleanSearchText(it.vod_name).slice(0, 200) || '未命名影视';
        const id = String(it.vod_id || it.vod_name || '').trim().slice(0, 100);
        if (!id) continue;
        const lines = parseApplePlayUrls(it.vod_play_from, it.vod_play_url);
        items.push({
            source: source.id,
            id: id,
            title: title,
            cover: normalizeMediaUrl(it.vod_pic),
            author: cleanSearchText(it.vod_remarks || it.vod_year || '').slice(0, 120),
            remarks: cleanSearchText(it.vod_remarks || '').slice(0, 120),
            typeName: cleanSearchText(it.type_name || '').slice(0, 80),
            duration: 0,
            url: '',
            lines: lines
        });
    }
    const pageCount = Math.max(1, Math.floor(Number(json.pagecount || json.page_count) || 1));
    const curPage = Math.max(1, Math.floor(Number(json.page) || page || 1));
    return {
        ok: true,
        source: source.id,
        page: curPage,
        hasMore: curPage < pageCount && items.length > 0,
        total: Math.max(0, Math.floor(Number(json.total) || items.length)),
        items: items
    };
}

/**
 * 按源搜索视频。
 * @param {object} source WATCH_SEARCH_SOURCES 中的一项
 * @param {string} query 关键词
 * @param {number} page 页码（从 1 开始）
 * @param {(url:string, timeoutMs?:number, referer?:string)=>Promise<any>} fetchJson 由 WatchBridge 注入
 */
async function searchWatchSource(source, query, page, fetchJson) {
    if (!source) throw new Error('未知的搜索源');
    const kw = String(query || '').trim();
    const pg = Math.max(1, Math.floor(Number(page) || 1));

    if (source.type === 'apple') {
        let base;
        try {
            base = new URL(source.api);
        } catch {
            throw new Error('影视接口地址配置无效');
        }
        const build = function (ac) {
            const u = new URL(base.toString());
            u.searchParams.set('ac', ac);
            u.searchParams.set('wd', kw);
            u.searchParams.set('pg', String(pg));
            return u.toString();
        };
        let json = await fetchJson(build('detail'), 12000, source.referer || '');
        if (!json || !Array.isArray(json.list)) {
            json = await fetchJson(build('videolist'), 12000, source.referer || '');
        }
        return parseAppleSearch(json, source, pg);
    }

    throw new Error('该搜索源尚未接入搜索实现');
}

/** 从解析接口返回的 JSON/文本里提取 m3u8 直链。 */
function extractM3u8FromText(text) {
    const raw = String(text == null ? '' : text).trim();
    if (!raw) return '';
    try {
        const json = JSON.parse(raw);
        const found = extractM3u8FromValue(json);
        if (found) return found;
    } catch { /* 不是 JSON，继续按文本匹配 */ }
    const m = raw.match(/https?:\/\/[^\s"'<>\\]+?\.m3u8(?:\?[^\s"'<>\\]*)?/i);
    if (m) return m[0].replace(/&amp;/g, '&');
    return '';
}

function extractM3u8FromValue(value, depth) {
    const d = depth || 0;
    if (d > 5 || value == null) return '';
    if (typeof value === 'string') {
        const s = value.trim();
        if (/^https?:\/\//i.test(s) && /\.m3u8(\?|#|$)/i.test(s)) return s;
        if (s.indexOf('{') !== -1 || s.indexOf('[') !== -1) {
            return extractM3u8FromText(s);
        }
        return '';
    }
    if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
            const f = extractM3u8FromValue(value[i], d + 1);
            if (f) return f;
        }
        return '';
    }
    if (typeof value === 'object') {
        const keys = ['url', 'playUrl', 'play_url', 'm3u8', 'm3u8Url', 'm3u8_url', 'src', 'data'];
        for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            if (Object.prototype.hasOwnProperty.call(value, k)) {
                const f = extractM3u8FromValue(value[k], d + 1);
                if (f) return f;
            }
        }
        for (const k of Object.keys(value)) {
            const f = extractM3u8FromValue(value[k], d + 1);
            if (f) return f;
        }
    }
    return '';
}

/**
 * 解析搜索结果对应的播放地址。
 * - 苹果 CMS / 直链（parseMode=direct）：返回 kind=url，前端按 m3u8/mp4 直链播放。
 * - 配置了 parseUrl：由后端调用解析接口并提取 m3u8 直链，返回 kind=url。
 */
async function resolveWatchSearchSource(source, pageUrl, fetchText, title) {
    if (!source) throw new Error('未知的搜索源');
    const cleanTitle = String(title || '').slice(0, 160);
    if (source.parseUrl) {
        const target = String(source.parseUrl).replace(/\{url\}/g, encodeURIComponent(String(pageUrl || '')));
        if (!/^https?:\/\//i.test(target)) throw new Error('解析接口地址配置无效');
        const text = await fetchText(target, 10000);
        const m3u8 = extractM3u8FromText(text);
        if (!m3u8) throw new Error('解析接口没有返回 m3u8 地址');
        return { ok: true, kind: 'url', url: m3u8, title: cleanTitle };
    }
    if (source.parseMode === 'direct') {
        return { ok: true, kind: 'url', url: pageUrl, title: cleanTitle };
    }
    throw new Error('该搜索源尚未接入解析实现');
}

module.exports = {
    WATCH_SEARCH_SOURCES,
    listWatchSearchSources,
    getWatchSearchSource,
    searchWatchSource,
    resolveWatchSearchSource,
    parseAppleSearch,
    parseApplePlayUrls,
    extractM3u8FromText,
    cleanSearchText
};