'use strict';
/**
 * 图床上传（自建上传接口；全局 client.imageHost）
 *
 * 纯 Node 内置模块（node:fs/http/https/zlib/crypto），不引入 npm 依赖。
 * 只负责「把一张图传到用户自建的上传接口并拿回直链」，不碰 DRRR 协议：
 * 前端拿到 url 后填进发言框 URL 栏，`/api/send` 照旧把它当附件 url。
 *
 * 配置形态见 docs/dev/features/image-host.md；凭据只存在 config.json，不下发给面板。
 * SSRF 防护：默认禁止内网/回环/链路本地地址，allowPrivate=true 后才放行（图床在内网时用）。
 *
 * 响应 URL 取值（respUrlPath）支持：
 *   "data.url" / "data.links.url"   按点路径取值
 *   "$..url"                        递归取第一个 http(s) 字符串
 *   "url|data.url"                  多个候选路径，取第一个有值的
 * 取到的不是图片直链时，用直链改写模板改写（urlTemplate.value）：
 *   "https://i.example.com/{hash}.{ext}" / "https://cdn.example.com/{path}" / "https://cdn.example.com/{url}"
 */

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

/** 解压响应体（带体积上限，防压缩炸弹）；失败时返回空 Buffer */
function decompressLimited(buf, encoding, limit) {
    const enc = String(encoding || '').toLowerCase().trim();
    if (!buf || !buf.length || (enc !== 'gzip' && enc !== 'deflate' && enc !== 'br')) return buf || Buffer.alloc(0);
    try {
        return enc === 'gzip' ? zlib.gunzipSync(buf, { maxOutputLength: limit })
            : enc === 'deflate' ? zlib.inflateSync(buf, { maxOutputLength: limit })
                : zlib.brotliDecompressSync(buf, { maxOutputLength: limit });
    } catch {
        return Buffer.alloc(0);
    }
}

const RESP_LIMIT = 64 * 1024;
const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;
const CACHE_FILE = path.join('data', 'imagehost-cache.json');
const CACHE_LIMIT = 200;
const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif'];

// ============================================================
// 供应商默认值 / 迁移垫片（唯一的 2o7 相关代码，换图床只改这里或配置）
// ------------------------------------------------------------
// 模块本身对图床是「中立」的：上传全部由配置驱动
//   custom.url / method / fileField / extraFields / headers / respUrlPath / urlTemplate
// 代码里没有任何「按域名分支」的上传逻辑；下面三个常量只用于：
//   1) 配置留空时的默认地址；2) 旧 upload.php 地址自动迁移；3) 配置页「测试上传」的小图。
// 想换图床：只改 config.client.imageHost.custom（面板可改），无需动本文件。
// ============================================================
/** Denpara 专用图床（2O7）：公开、免密钥、按 IP 冷却、24 小时自动删除 */
const DENPARA_UPLOAD_URL = 'https://img.2o7.space/api/denpara/v1/upload';
/** 「测试上传」用的小图（48×48 紫色 PNG，123 字节）；1×1 会被旧版接口判为「图片高度太小」 */
const TEST_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAIAAADYYG7QAAAAQklEQVR4nO3OMQ0AIBAAsReKI/wy44JjaFIBnb3OVyYfCAkJCdUDISEhoXogJCQkVA+EhISE6oGQkJBQPRASEnrsAqwhxfEMcgieAAAAAElFTkSuQmCC';

/** 按文件魔数识别图片；返回 { mime, ext } 或 null（不接受 SVG） */
function sniffImage(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
        && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) {
        return { mime: 'image/png', ext: 'png' };
    }
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
    if (buf.toString('latin1', 0, 6) === 'GIF87a' || buf.toString('latin1', 0, 6) === 'GIF89a') return { mime: 'image/gif', ext: 'gif' };
    if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
    if (buf.toString('latin1', 0, 2) === 'BM') return { mime: 'image/bmp', ext: 'bmp' };
    if (buf.toString('latin1', 4, 8) === 'ftyp' && /avi[fs]/.test(buf.toString('latin1', 8, 12))) return { mime: 'image/avif', ext: 'avif' };
    return null;
}

/** 跳过 GIF 数据子块；返回下一个块的位置，损坏返回 -1 */
function skipGifSubBlocks(buf, pos) {
    let i = pos;
    while (i < buf.length) {
        const len = buf[i++];
        if (len === 0) return i;
        if (i + len > buf.length) return -1;
        i += len;
    }
    return -1;
}

/** 统计 GIF 图像描述符数量（帧数）；非 GIF、损坏或只有文件头时返回 0 */
function gifFrameCount(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 13) return 0;
    const sig = buf.toString('latin1', 0, 6);
    if (sig !== 'GIF87a' && sig !== 'GIF89a') return 0;
    const packed = buf[10];
    let i = 13 + ((packed & 0x80) ? 3 * (1 << ((packed & 7) + 1)) : 0);
    if (i > buf.length) return 0;
    let frames = 0;
    while (i < buf.length) {
        const c = buf[i++];
        if (c === 0x3b) break;
        if (c === 0x21) {
            if (i >= buf.length) break;
            i++; // 扩展标签
            i = skipGifSubBlocks(buf, i);
            if (i < 0) break;
        } else if (c === 0x2c) {
            if (i + 9 > buf.length) break;
            frames++;
            const lp = buf[i + 8];
            i += 9;
            if (lp & 0x80) {
                i += 3 * (1 << ((lp & 7) + 1));
                if (i > buf.length) break;
            }
            if (i >= buf.length) break;
            i++; // LZW 最小码长
            i = skipGifSubBlocks(buf, i);
            if (i < 0) break;
        } else {
            break;
        }
    }
    return frames;
}

/** 把剪贴板 HTML 里的 file:/// 路径归一化为 Windows 绝对路径；不接受相对路径/UNC */
function normalizeQqCacheCandidate(raw) {
    let s = String(raw == null ? '' : raw).trim();
    if (!s || s.indexOf('\0') !== -1) return '';
    if (/^file:/i.test(s)) {
        s = s.replace(/^file:\/\/(?:localhost)?/i, '');
        try { s = decodeURIComponent(s); } catch { return ''; }
        s = s.replace(/^\/+/, '');
    }
    s = s.replace(/\//g, '\\');
    if (!/^[A-Za-z]:\\/.test(s)) return '';
    try { return path.win32.resolve(s); } catch { return ''; }
}

// QQNT 缓存结构：<QQ数据目录>\<账号>\nt_qq\nt_data\(Pic|Emoji)\...\(Ori|Thumb)\<文件>
// 目前实际见到 Pic\<YYYY-MM>\Ori 与 Emoji\emoji-recv\<YYYY-MM>\Ori，扩展名可能是错误的 .jpg。
const QQ_CACHE_IMAGE_RE = /(?:^|[\\/])nt_qq[\\/]nt_data[\\/](?:Pic|Emoji)[\\/](?:[^\\/]+[\\/])*?(?:Ori|Thumb)[\\/][^\\/]+$/i;

/** 路径是否允许从本机 QQ 缓存直读（只做路径校验，不访问文件；调用方仍需 sniff 魔数） */
function isAllowedQqCachePath(raw) {
    const p = normalizeQqCacheCandidate(raw);
    return !!p && QQ_CACHE_IMAGE_RE.test(p);
}

/** 校验并归一化 QQ 缓存图片路径；不在允许目录则抛错 */
function resolveQqCacheImagePath(raw) {
    const p = normalizeQqCacheCandidate(raw);
    if (!p || !QQ_CACHE_IMAGE_RE.test(p)) {
        throw new Error('只能读取 QQ 缓存目录（nt_qq\\nt_data\\Pic 或 Emoji 下的 Ori/Thumb）中的图片');
    }
    return p;
}

/** 判断 URL 是否像图片直链（与 src/talk.js isImageUrl 的主判据一致） */
function looksLikeImageUrl(raw) {
    const s = String(raw || '').trim();
    if (!/^https?:\/\//i.test(s)) return false;
    try {
        const u = new URL(s);
        if (/\.(?:png|jpe?g|gif|webp|bmp|avif)$/i.test(u.pathname)) return true;
        for (const key of ['format', 'wx_fmt', 'fm', 'type', 'ext']) {
            const val = (u.searchParams.get(key) || '').toLowerCase().replace(/^image\//, '');
            if (val === 'jpeg' || IMAGE_EXTS.includes(val)) return true;
        }
        return false;
    } catch {
        return false;
    }
}

/** 判断是否是旧版 2o7 网页图床接口（需要 sign、返回 result 字段）；新版 Denpara 专用接口不需要 */
function isLegacy2o7Url(url) {
    const s = String(url || '');
    return /^https?:\/\/(?:www\.)?2o7\.space\//i.test(s) || /\/app\/upload\.php(?:\?|$)/i.test(s);
}

/** 规范化图床配置（默认值）；不含任何网络 I/O */
function normalizeImageHostConfig(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const custom = (src.custom && typeof src.custom === 'object') ? src.custom : {};
    const str = (v, d = '') => (typeof v === 'string' ? v : d).trim();
    const extra = {};
    if (custom.extraFields && typeof custom.extraFields === 'object' && !Array.isArray(custom.extraFields)) {
        for (const [k, v] of Object.entries(custom.extraFields)) {
            if (!k || (typeof v !== 'string' && typeof v !== 'number')) continue;
            extra[k] = String(v);
        }
    }
    const headers = {};
    if (custom.headers && typeof custom.headers === 'object' && !Array.isArray(custom.headers)) {
        for (const [k, v] of Object.entries(custom.headers)) {
            if (!k || typeof v !== 'string') continue;
            headers[k] = v;
        }
    }
    let urlTemplateField = 'format';
    let urlTemplateFormat = '';
    let urlTemplate = '';
    if (src.urlTemplate && typeof src.urlTemplate === 'object') {
        urlTemplate = str(src.urlTemplate.value);
        urlTemplateFormat = str(src.urlTemplate.format);
        const f = str(src.urlTemplate.field);
        if (f) urlTemplateField = f;
    }
    // 旧版 2o7 网页接口（/app/upload.php + sign）或地址留空时用 Denpara 专用接口，免密钥
    let url = str(custom.url);
    let respUrlPath = str(custom.respUrlPath);
    if (!url || isLegacy2o7Url(url)) {
        url = DENPARA_UPLOAD_URL;
        delete extra.sign;
        if (!respUrlPath || respUrlPath === 'data.url') respUrlPath = 'url';
    }
    return {
        enabled: src.enabled === true,
        type: str(src.type).toLowerCase() || 'denpara',
        uploadOnPaste: src.uploadOnPaste !== false,
        maxBytes: Math.max(1, Number(custom.maxBytes) || Number(src.maxBytes) || DEFAULT_MAX_BYTES),
        url,
        method: (str(custom.method) || 'multipart').toUpperCase(),
        fileField: str(custom.fileField) || 'file',
        extraFields: extra,
        headers,
        respUrlPath: respUrlPath || 'url',
        allowPrivate: custom.allowPrivate === true,
        timeoutMs: Math.max(3000, Number(src.timeoutMs) || 30000),
        urlTemplate,
        urlTemplateField,
        urlTemplateFormat
    };
}

/** 面板可见的配置（凭据/请求头值全部略去，只保留键名） */
function imageHostPublicView(cfg) {
    const c = normalizeImageHostConfig(cfg);
    return {
        enabled: c.enabled,
        type: c.type,
        uploadOnPaste: c.uploadOnPaste,
        maxBytes: c.maxBytes,
        url: c.url || DENPARA_UPLOAD_URL,
        method: c.method,
        fileField: c.fileField,
        extraFields: c.extraFields,
        headerKeys: Object.keys(c.headers),
        respUrlPath: c.respUrlPath,
        allowPrivate: c.allowPrivate,
        urlTemplate: c.urlTemplate
    };
}

/**
 * 规范化核心配置（config.js 默认值 + 面板保存共用）。
 * 与 normalizeImageHostConfig 不同，这里保留 config.json 的嵌套结构，不发任何请求。
 * 兼容旧版「扁平字段」写法（url/method/... 直接挂在 imageHost 下）。
 */
function normalizeImageHostRoot(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const custom = { ...src.custom };

    const LV = (key, def) => {
        const v = typeof custom[key] === 'string' ? custom[key] : (typeof src[key] === 'string' ? src[key] : '');
        return v.trim() || def;
    };
    // 上传地址缺失或仍是旧版 2o7 网页接口（/app/upload.php + sign）时用 Denpara 专用接口，免密钥
    const srcUrl = typeof custom.url === 'string' ? custom.url : (typeof src.url === 'string' ? src.url : '');
    let respUrlPath = LV('respUrlPath', '');
    const legacy = isLegacy2o7Url(srcUrl);
    if (!srcUrl.trim() || legacy) {
        custom.url = DENPARA_UPLOAD_URL;
        if (!respUrlPath || respUrlPath === 'data.url') respUrlPath = 'url';
    }
    custom.method = LV('method', 'multipart').toUpperCase();
    custom.fileField = LV('fileField', 'file');
    custom.respUrlPath = respUrlPath || 'url';
    if (legacy && custom.extraFields && typeof custom.extraFields === 'object') delete custom.extraFields.sign;
    for (const k of ['extraFields', 'headers']) {
        const obj = {};
        const s = (custom[k] && typeof custom[k] === 'object' && !Array.isArray(custom[k])) ? custom[k] : null;
        if (s) { for (const [key, val] of Object.entries(s)) { if (key && typeof val !== 'object') obj[key] = String(val); } }
        custom[k] = obj;
    }
    const al = (custom.allowPrivate !== undefined) ? custom.allowPrivate : src.allowPrivate;
    custom.allowPrivate = al === true;
    if (custom.maxBytes !== undefined) custom.maxBytes = Math.max(1, Number(custom.maxBytes) || DEFAULT_MAX_BYTES);

    const uRaw = (src.urlTemplate && typeof src.urlTemplate === 'object') ? src.urlTemplate : (typeof src.urlTemplate === 'string' ? { value: src.urlTemplate } : {});
    const urlTemplate = {
        value: typeof uRaw.value === 'string' ? uRaw.value.trim() : '',
        format: typeof uRaw.format === 'string' ? uRaw.format.trim() : '',
        field: typeof uRaw.field === 'string' && uRaw.field.trim() ? uRaw.field.trim() : 'format'
    };

    return {
        enabled: src.enabled === true,
        type: (typeof src.type === 'string' && src.type.trim() ? src.type.trim().toLowerCase() : 'denpara'),
        uploadOnPaste: src.uploadOnPaste !== false,
        maxBytes: Math.max(1, Number(src.maxBytes) || Number(custom.maxBytes) || DEFAULT_MAX_BYTES),
        timeoutMs: Math.max(3000, Number(src.timeoutMs) || 30000),
        custom,
        urlTemplate
    };
}

/** 从 JSON 对象里按点路径取值 */
function pickPath(obj, dotted) {
    let cur = obj;
    for (const seg of String(dotted || '').split('.')) {
        if (!seg) continue;
        if (cur == null) return undefined;
        cur = cur[seg];
    }
    return cur;
}

function isHttpUrl(s) {
    return typeof s === 'string' && /^https?:\/\//i.test(s.trim());
}

/** 递归找第一个 http(s) 字符串（$..url 模式） */
function findFirstHttp(obj, depth) {
    if (depth > 6 || obj == null) return undefined;
    if (typeof obj === 'string') return isHttpUrl(obj) ? obj.trim() : undefined;
    if (Array.isArray(obj)) {
        for (const v of obj) { const r = findFirstHttp(v, depth + 1); if (r) return r; }
        return undefined;
    }
    if (typeof obj === 'object') {
        for (const v of Object.values(obj)) { const r = findFirstHttp(v, depth + 1); if (r) return r; }
    }
    return undefined;
}

/** 从图床响应里取 URL；JSON 找不到时接受纯文本 URL */
function extractUrlFromResponse(json, respUrlPath, rawText) {
    if (json && typeof json === 'object') {
        const paths = String(respUrlPath || '').split('|').map(s => s.trim()).filter(Boolean);
        if (paths.includes('$..url')) paths.push('$..url');
        for (const p of paths) {
            if (p === '$..url') {
                const hit = findFirstHttp(json, 0);
                if (hit) return hit;
                continue;
            }
            const v = pickPath(json, p);
            if (isHttpUrl(v)) return v.trim();
            if (v != null && typeof v === 'object') {
                const hit = findFirstHttp(v, 0);
                if (hit) return hit;
            }
        }
    }
    const text = String(rawText || '').trim();
    if (isHttpUrl(text)) return text;
    return '';
}

/** 按直链模板改写：支持 {url} {hash} {ext} {mime} {path}；裸 {url} 返回原链接 */
function buildDirectUrl(template, { url, hash, ext, mime }) {
    const t = String(template || '').trim();
    if (!t || t === '{url}') return t ? String(url || '') : '';
    let parsed;
    try { parsed = new URL(url); } catch { return ''; }
    const fileBase = (parsed.pathname.split('/').pop() || '').replace(/\.[^./]*$/, '');
    return t
        .split('{url}').join(url)
        .split('{hash}').join(hash || fileBase)
        .split('{ext}').join(ext || '')
        .split('{mime}').join(mime || '')
        .split('{path}').join(parsed.pathname.replace(/^\/+/, ''));
}

// ---------------- 网络 ----------------

/** 判断 IP 字面量是否内网/回环/链路本地 */
function isPrivateAddress(ip) {
    const s = String(ip || '').replace(/^\[|\]$/g, '');
    if (!s) return true;
    if (s.includes(':')) {
        const l = s.toLowerCase();
        return l === '::1' || l === '::' || l.startsWith('fe80:') || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('::ffff:127.');
    }
    const p = s.split('.').map(Number);
    if (p.length !== 4 || p.some(n => !Number.isFinite(n))) return true;
    if (p[0] === 10 || p[0] === 127 || p[0] === 0) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true;
    return false;
}

/** 校验上传地址：只允许 http(s)；默认拒绝解析到内网的域名（防 SSRF） */
async function assertUploadUrl(raw, { allowPrivate = false } = {}) {
    let u;
    try { u = new URL(String(raw || '')); } catch { throw new Error('图床上传地址无效'); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('图床上传地址必须以 http:// 或 https:// 开头');
    if (allowPrivate) return u;
    const dns = require('node:dns').promises;
    let addrs;
    try { addrs = await dns.lookup(u.hostname, { all: true }); } catch { throw new Error('图床域名解析失败'); }
    if (!addrs || !addrs.length || addrs.some(a => isPrivateAddress(a.address))) {
        throw new Error('图床域名指向内网/回环地址，已拒绝（图床在内网时请在配置里显式开启 allowPrivate）');
    }
    return u;
}

function httpRequestOnce(urlObj, { method, headers, body, timeoutMs }) {
    const mod = urlObj.protocol === 'https:' ? https : http;
    return new Promise((resolve, reject) => {
        const req = mod.request({
            hostname: urlObj.hostname,
            port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
            method,
            path: urlObj.pathname + urlObj.search,
            headers,
            agent: false
        }, (res) => {
            const chunks = [];
            let size = 0;
            res.on('data', c => {
                size += c.length;
                if (size <= RESP_LIMIT) chunks.push(c);
            });
            res.on('end', () => resolve({
                status: res.statusCode || 0,
                headers: res.headers,
                buf: decompressLimited(Buffer.concat(chunks), res.headers['content-encoding'], RESP_LIMIT)
            }));
            res.on('error', reject);
        });
        req.setTimeout(timeoutMs, () => { try { req.destroy(new Error('图床请求超时')); } catch { } });
        req.on('error', reject);
        if (body) req.write(body);
        req.end();
    });
}

function isTransientStatus(status) {
    return status === 408 || status === 425 || status === 429 || (status >= 500 && status <= 599);
}

/** 带有限重试的请求（5xx/429/网络异常退避重试，最多 2 次） */
async function httpRequest(urlObj, opts) {
    const delays = [1000, 2500];
    let lastErr = null;
    for (let attempt = 0; attempt <= delays.length; attempt++) {
        try {
            const r = await httpRequestOnce(urlObj, opts);
            if (attempt < delays.length && isTransientStatus(r.status)) {
                lastErr = new Error('图床返回 HTTP ' + r.status);
                await new Promise(res => setTimeout(res, delays[attempt]));
                continue;
            }
            return r;
        } catch (e) {
            lastErr = e;
            if (attempt >= delays.length) throw e;
            await new Promise(res => setTimeout(res, delays[attempt]));
        }
    }
    throw lastErr || new Error('图床请求失败');
}

/** 无依赖构造 multipart body */
function buildMultipartBody(fields, fileField, file) {
    const boundary = '----DenparaImageHost' + crypto.randomBytes(12).toString('hex');
    const parts = [];
    for (const [k, v] of Object.entries(fields || {})) {
        parts.push(Buffer.from(
            '--' + boundary + '\r\n'
            + 'Content-Disposition: form-data; name="' + String(k).replace(/"/g, '') + '"\r\n\r\n'
            + String(v == null ? '' : v) + '\r\n', 'utf8'));
    }
    parts.push(Buffer.from(
        '--' + boundary + '\r\n'
        + 'Content-Disposition: form-data; name="' + String(fileField || 'file').replace(/"/g, '') + '"; filename="' + file.name + '"\r\n'
        + 'Content-Type: ' + file.mime + '\r\n\r\n', 'utf8'));
    parts.push(file.buf);
    parts.push(Buffer.from('\r\n--' + boundary + '--\r\n', 'utf8'));
    return { body: Buffer.concat(parts), contentType: 'multipart/form-data; boundary=' + boundary };
}

function tryJson(text) {
    try { return JSON.parse(text); } catch { return null; }
}

const PLACEHOLDER_B64 = '$b64';
const PLACEHOLDER_TS = '$ts';

/** 把 extraFields 里的占位符替换成实际值（JSON 模式用） */
function resolvePlaceholders(fields, buf, ts) {
    const out = {};
    for (const [k, v] of Object.entries(fields || {})) {
        if (v === PLACEHOLDER_B64) out[k] = buf.toString('base64');
        else if (v === PLACEHOLDER_TS) out[k] = ts;
        else out[k] = v;
    }
    return out;
}

// ---------------- 上传器 ----------------

class ImageHost {
    /**
     * @param {() => object} getConfig 返回最新 client.imageHost 配置
     * @param {{ rootDir?: string, log?: (line: string) => void }} [opts]
     */
    constructor(getConfig, opts = {}) {
        this.getConfig = typeof getConfig === 'function' ? getConfig : () => ({});
        this.rootDir = opts.rootDir || process.cwd();
        this.log = typeof opts.log === 'function' ? opts.log : () => { };
        this.cacheFile = path.join(this.rootDir, CACHE_FILE);
        this._cache = null;
    }

    cfg() { return normalizeImageHostConfig(this.getConfig()); }

    status() {
        const c = this.cfg();
        const usable = !!(c.enabled && c.url);
        return {
            enabled: c.enabled,
            usable,
            type: c.type,
            uploadOnPaste: c.uploadOnPaste,
            maxBytes: c.maxBytes,
            host: usable ? (() => { try { return new URL(c.url).host; } catch { return ''; } })() : ''
        };
    }

    _loadCache() {
        if (this._cache) return this._cache;
        this._cache = {};
        try {
            const obj = JSON.parse(fs.readFileSync(this.cacheFile, 'utf8'));
            if (obj && typeof obj === 'object' && !Array.isArray(obj)) this._cache = obj;
        } catch { /* 无缓存或损坏：忽略 */ }
        return this._cache;
    }

    _cacheGet(hash) {
        const c = this.cfg();
        const row = this._loadCache()[hash];
        if (!row || !row.url) return '';
        if (row.host && row.host !== c.url) return '';
        return String(row.url);
    }

    _cachePut(hash, url, ext) {
        const c = this.cfg();
        const map = this._loadCache();
        map[hash] = { url, host: c.url, ext, at: Date.now() };
        const keys = Object.keys(map);
        if (keys.length > CACHE_LIMIT) {
            keys.sort((a, b) => (map[a].at || 0) - (map[b].at || 0));
            for (const k of keys.slice(0, keys.length - CACHE_LIMIT)) delete map[k];
        }
        try {
            fs.mkdirSync(path.dirname(this.cacheFile), { recursive: true });
            const tmp = this.cacheFile + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify(map), 'utf8');
            fs.renameSync(tmp, this.cacheFile);
        } catch (e) { this.log('⚠️ 图床缓存写入失败：' + ((e && e.message) || e)); }
    }

    /** 解析 data URL → { buf, mime, ext }；非图片或超限抛错 */
    decodeDataUrl(dataUrl) {
        const c = this.cfg();
        const s = String(dataUrl || '');
        const m = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+)?(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i.exec(s);
        if (!m) throw new Error('图片数据格式无效（需要 base64 data URL）');
        const declared = (m[1] || '').toLowerCase();
        let buf;
        try { buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64'); } catch { throw new Error('图片数据解码失败'); }
        if (!buf.length) throw new Error('图片内容为空');
        if (buf.length > c.maxBytes) throw new Error('图片超过 ' + (Math.round(c.maxBytes / 1024 / 102.4) / 10) + 'MB，请先压缩');
        const sniffed = sniffImage(buf);
        if (!sniffed) throw new Error('只支持 PNG / JPEG / GIF / WebP / BMP / AVIF 图片');
        if (declared && declared !== sniffed.mime) throw new Error('图片实际格式与声明不符');
        return { buf, mime: sniffed.mime, ext: sniffed.ext };
    }

    /**
     * 上传一张图片（二进制）。
     * @returns {Promise<{ok:boolean,url?:string,thumb?:string,del?:string,bytes?:number,ext?:string,error?:string,cached?:boolean}>}
     */
    async upload({ buf, mime, ext, hash } = {}) {
        const c = this.cfg();
        if (!c.enabled) return { ok: false, error: '图床未启用' };
        if (!c.url) return { ok: false, error: '图床上传地址未填写' };
        if (!Buffer.isBuffer(buf) || !buf.length) return { ok: false, error: '图片内容为空' };
        if (buf.length > c.maxBytes) return { ok: false, error: '图片超过大小上限' };

        const sha = hash || crypto.createHash('sha256').update(buf).digest('hex');
        const cached = this._cacheGet(sha);
        if (cached) return { ok: true, url: cached, bytes: buf.length, ext, cached: true };

        let urlObj;
        try { urlObj = await assertUploadUrl(c.url, { allowPrivate: c.allowPrivate }); }
        catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }

        const fileName = sha.slice(0, 16) + '.' + (ext || 'png');
        const ts = Math.floor(Date.now() / 1000);
        const headers = {
            'User-Agent': 'Denpara-ImageHost/1.0',
            'Accept': 'application/json, text/plain, */*',
            ...c.headers
        };
        let body;
        let method = 'POST';
        try {
            if (c.method === 'MULTIPART' || c.method === 'FORM') {
                const mp = buildMultipartBody(resolvePlaceholders(c.extraFields, buf, ts), c.fileField, { buf, mime, name: fileName });
                body = mp.body;
                headers['Content-Type'] = mp.contentType;
                headers['Content-Length'] = String(body.length);
            } else if (c.method === 'BINARY' || c.method === 'RAW') {
                body = buf;
                headers['Content-Type'] = mime;
                headers['Content-Length'] = String(body.length);
            } else {
                const payload = JSON.stringify({ ...resolvePlaceholders(c.extraFields, buf, ts), data: buf.toString('base64'), filename: fileName, mime });
                body = Buffer.from(payload, 'utf8');
                headers['Content-Type'] = 'application/json; charset=utf-8';
                headers['Content-Length'] = String(body.length);
            }
        } catch (e) { return { ok: false, error: '构造上传请求失败：' + ((e && e.message) || e) }; }

        let res;
        try {
            res = await httpRequest(urlObj, { method, headers, body, timeoutMs: c.timeoutMs });
        } catch (e) {
            return { ok: false, error: '上传失败：' + ((e && e.message) || e) };
        }
        const text = res.buf.toString('utf8');
        const json = tryJson(text);
        // 兼容失败标记：
        //   旧版 2o7：HTTP 200 + {"result":"failed","code":400,"message":"…"}
        //   新版 Denpara 专用接口：HTTP 非 2xx + {"ok":false,"code":429,"error":"…"}（error 里可能自带 429，不能当 HTTP 码）
        //   通用：{"success":false} / {"ok":false} 且没有 url
        const found = extractUrlFromResponse(json, c.respUrlPath, text);
        if (res.status < 200 || res.status >= 300) {
            const msg = (json && typeof json === 'object' && typeof json.error === 'string' && json.error.trim())
                ? json.error.trim()
                : (() => {
                    const map = { 400: '没有选择图片、上传不完整或图片不合规', 403: '来源被拒绝或当前 IP 被禁止上传', 413: '图片超过 10 MiB', 415: '只支持 JPG / PNG / GIF / WebP', 429: '上传太频繁，请稍后再试', 507: '图床存储空间已满，稍后再试' };
                    return map[res.status] || ('图床返回 HTTP ' + res.status + (text ? '：' + text.slice(0, 160) : ''));
                })();
            return { ok: false, error: msg, status: res.status };
        }
        if (json && typeof json === 'object') {
            const okFlag = json.result !== undefined ? json.result : json.success;
            const explicitFail = okFlag === 'failed' || okFlag === false || json.ok === false;
            if (explicitFail || (json.code !== undefined && Number(json.code) >= 400 && !found)) {
                return { ok: false, error: String(json.error || json.message || json.msg || ('图床返回 code ' + json.code)) };
            }
        }
        if (!found) return { ok: false, error: '未能从图床响应中找到图片链接（请检查“响应取值路径”与“直链改写模板”）' };
        const finalUrl = looksLikeImageUrl(found) ? found : (buildDirectUrl(c.urlTemplate, { url: found, hash: sha, ext, mime }) || found);
        const pickStr = (...names) => {
            for (const n of names) if (json && typeof json[n] === 'string' && isHttpUrl(json[n])) return json[n].trim();
            return '';
        };
        const thumb = pickStr('thumb', 'thumb_url');
        const del = pickStr('delete_url', 'del', 'deleteUrl');
        const expiresAt = (json && typeof json.expires_at === 'string') ? json.expires_at.trim() : '';
        const expiresIn = Number(json && json.expires_in) || 0;
        this._cachePut(sha, finalUrl, ext);
        return { ok: true, url: finalUrl, thumb, del, expiresAt, expiresIn, bytes: buf.length, ext };
    }

    /** data URL 上传（面板入口） */
    async uploadFromDataUrl(dataUrl) {
        const c = this.cfg();
        if (!c.enabled) return { ok: false, error: '图床未启用' };
        let img;
        try { img = this.decodeDataUrl(dataUrl); }
        catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
        const gifMeta = img.mime === 'image/gif'
            ? (() => { const frames = gifFrameCount(img.buf); return { frames, animated: frames > 1 }; })()
            : {};
        const sha = crypto.createHash('sha256').update(img.buf).digest('hex');
        const cached = this._cacheGet(sha);
        if (cached) return { ok: true, url: cached, bytes: img.buf.length, ext: img.ext, cached: true, ...gifMeta };
        const r = await this.upload({ ...img, hash: sha });
        if (r.ok) this.log('🖼️ 图床上传成功：' + sha.slice(0, 8) + '…（' + img.buf.length + ' 字节 → ' + r.url + '）');
        else this.log('❌ 图床上传失败：' + sha.slice(0, 8) + '… ' + (r.error || ''));
        return r.ok ? { ...r, ...gifMeta } : r;
    }

    /**
     * 从 QQ 本地缓存路径读取原始图片字节并上传。
     * 只接受 QQNT 缓存目录结构；按文件魔数识别真实类型（QQ 会把 GIF 存成 .jpg），
     * 不做转码，因此多帧 GIF 原样保留。路径只允许读取本机 QQ 缓存中的图片文件。
     */
    async uploadFromLocalPath(rawPath) {
        const c = this.cfg();
        if (!c.enabled) return { ok: false, error: '图床未启用' };
        if (!c.url) return { ok: false, error: '图床上传地址未填写' };
        let full;
        try { full = resolveQqCacheImagePath(rawPath); }
        catch (e) { return { ok: false, localError: true, error: (e && e.message) || String(e) }; }
        let stat;
        try { stat = fs.statSync(full); }
        catch { return { ok: false, localError: true, error: 'QQ 缓存图片不存在或已被清理' }; }
        if (!stat.isFile()) return { ok: false, localError: true, error: 'QQ 缓存路径不是文件' };
        if (stat.size > c.maxBytes) {
            return { ok: false, error: '图片超过 ' + (Math.round(c.maxBytes / 1024 / 102.4) / 10) + 'MB，请先压缩' };
        }
        let real;
        try { real = fs.realpathSync(full); }
        catch { return { ok: false, localError: true, error: 'QQ 缓存图片无法读取' }; }
        if (!isAllowedQqCachePath(real)) return { ok: false, localError: true, error: 'QQ 缓存路径解析后不在允许目录内' };
        let buf;
        try { buf = fs.readFileSync(real); }
        catch { return { ok: false, localError: true, error: '读取 QQ 缓存图片失败' }; }
        if (buf.length > c.maxBytes) {
            return { ok: false, error: '图片超过 ' + (Math.round(c.maxBytes / 1024 / 102.4) / 10) + 'MB，请先压缩' };
        }
        const sniffed = sniffImage(buf);
        if (!sniffed) return { ok: false, localError: true, error: '缓存文件不是支持的图片格式（仅 PNG/JPEG/GIF/WebP/BMP/AVIF）' };
        const gifMeta = sniffed.mime === 'image/gif'
            ? (() => { const frames = gifFrameCount(buf); return { frames, animated: frames > 1 }; })()
            : {};
        const sha = crypto.createHash('sha256').update(buf).digest('hex');
        const cached = this._cacheGet(sha);
        if (cached) {
            return { ok: true, url: cached, bytes: buf.length, ext: sniffed.ext, cached: true, ...gifMeta };
        }
        const r = await this.upload({ ...sniffed, buf, hash: sha });
        if (r.ok) {
            this.log('🖼️ 图床缓存直传成功：' + sniffed.ext
                + (gifMeta.animated ? '（动图 ' + gifMeta.frames + ' 帧）' : '')
                + '，' + buf.length + ' 字节');
        } else {
            this.log('❌ 图床缓存直传失败：' + (r.error || ''));
        }
        return r.ok ? { ...r, ...gifMeta } : r;
    }

    /** 用内置 48×48 PNG 做一次真实上传（不写缓存），供配置页「测试」按钮使用。
     *  注意：旧版 2o7 会拒 1×1（「图片高度太小」），所以测试图用 48×48。 */
    async test(dataUrl) {
        if (!this.cfg().enabled) return { ok: false, error: '图床未启用' };
        const png = dataUrl || TEST_PNG_DATA_URL;
        const saved = this._cache;
        this._cache = {};
        try {
            return await this.uploadFromDataUrl(png);
        } finally {
            this._cache = saved;
        }
    }
}

module.exports = {
    ImageHost,
    DEFAULT_MAX_BYTES,
    normalizeImageHostConfig,
    imageHostPublicView,
    sniffImage,
    pickPath,
    extractUrlFromResponse,
    buildDirectUrl,
    looksLikeImageUrl,
    isPrivateAddress,
    assertUploadUrl,
    buildMultipartBody,
    resolvePlaceholders,
    DENPARA_UPLOAD_URL,
    TEST_PNG_DATA_URL,
    isLegacy2o7Url,
    normalizeImageHostRoot,
    gifFrameCount,
    isAllowedQqCachePath,
    resolveQqCacheImagePath
};
