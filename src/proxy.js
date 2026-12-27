// ======================================================
// src/proxy.js —— Denpara 全局网络代理（config.client.proxy）
//   mode: 'off' 直连 / 'system' 跟随系统代理 / 'manual' 手动代理
//   运行时用 Node 的 http.setGlobalProxyFromEnv() 切换 fetch/http(s) 的全局代理；
//   该 API 自 Node v24.14 起提供，旧版本会在状态里标记 supported:false
//   （设置仍保存，升级 Node 后重启生效）。不修改系统代理、不影响其它程序。
// ======================================================
'use strict';

const http = require('http');
const { execFileSync } = require('child_process');

const PROXY_MODES = ['off', 'system', 'manual'];
const DEFAULT_NO_PROXY = ['localhost', '127.0.0.1', '::1'];

/** 规范化模式：未知值回落 off */
function normalizeProxyMode(value) {
    const m = String(value == null ? '' : value).trim().toLowerCase();
    return PROXY_MODES.includes(m) ? m : 'off';
}

/** 规范化配置（不做系统检测；url 原样保留，保存/应用时再校验） */
function normalizeProxyConfig(raw) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    return { mode: normalizeProxyMode(src.mode), url: String(src.url == null ? '' : src.url).trim() };
}

/** 校验并规范化代理地址（http/https；允许省略 http:// 的 host:port 简写） */
function parseProxyUrl(value) {
    let s = String(value == null ? '' : value).trim();
    if (!s) return { ok: false, error: '手动代理需要填写代理地址，例如 http://127.0.0.1:7890' };
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
        if (/^[^\s/?#]+:\d+$/.test(s)) s = 'http://' + s;
        else return { ok: false, error: '代理地址格式不正确，示例：http://127.0.0.1:7890' };
    }
    let u;
    try { u = new URL(s); } catch { return { ok: false, error: '代理地址格式不正确，示例：http://127.0.0.1:7890' }; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        return { ok: false, error: '代理仅支持 http:// 或 https:// 地址（SOCKS 代理请填代理软件提供的本地 HTTP 端口）' };
    }
    if (!u.hostname) return { ok: false, error: '代理地址格式不正确，示例：http://127.0.0.1:7890' };
    const auth = (u.username || u.password) ? (u.username + (u.password ? ':' + u.password : '') + '@') : '';
    return { ok: true, url: u.protocol + '//' + auth + u.host };
}

/** 对外展示用：隐藏代理 URL 里的密码 */
function maskProxyUrl(value) {
    const p = parseProxyUrl(value);
    if (!p.ok) return '';
    try {
        const u = new URL(p.url);
        if (!u.password) return p.url;
        return u.protocol + '//' + u.username + ':***@' + u.host;
    } catch { return p.url; }
}

/** 面板回填的是掩码地址：保存时若密码仍是 ***，沿用配置里的真实密码 */
function restoreMaskedProxyUrl(input, currentUrl) {
    const s = String(input == null ? '' : input).trim();
    const p = parseProxyUrl(s);
    if (!p.ok) return s;
    let u;
    try { u = new URL(p.url); } catch { return s; }
    if (u.password !== '***') return p.url;
    const cur = parseProxyUrl(currentUrl);
    if (!cur.ok) return p.url;
    try {
        const c = new URL(cur.url);
        if (c.host !== u.host || c.username !== u.username || !c.password) return p.url;
        return c.protocol + '//' + c.username + ':' + c.password + '@' + c.host;
    } catch { return p.url; }
}

/** 合并 NO_PROXY 列表（含默认本机地址；把系统设置里的 *.foo / <local> 规整成 NO_PROXY 可识别写法） */
function mergeNoProxy() {
    const out = [];
    const seen = new Set();
    const add = (raw) => {
        for (let s of String(raw == null ? '' : raw).split(/[,\s;]+/)) {
            s = s.trim();
            if (!s || s === '<local>') continue;
            if (/^\*\./.test(s)) s = s.slice(1);
            const k = s.toLowerCase();
            if (seen.has(k)) continue;
            seen.add(k);
            out.push(s);
        }
    };
    for (let i = 0; i < arguments.length; i++) add(arguments[i]);
    return out.join(',');
}

/** 解析 Windows 注册表 reg query 输出里的系统代理设置 */
function parseWindowsProxyReg(output) {
    const text = String(output || '');
    const enable = /ProxyEnable\s+REG_DWORD\s+0x([0-9a-fA-F]+)/.exec(text);
    const server = /ProxyServer\s+REG_SZ\s+([^\r\n]+)/.exec(text);
    const override = /ProxyOverride\s+REG_SZ\s+([^\r\n]*)/.exec(text);
    if (!enable || parseInt(enable[1], 16) !== 1 || !server) return null;
    const raw = server[1].trim();
    let chosen = '';
    if (raw.includes('=')) {
        const map = {};
        for (const part of raw.split(';')) {
            const i = part.indexOf('=');
            if (i > 0) map[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim();
        }
        chosen = map.https || map.http || '';
    } else {
        chosen = raw;
    }
    if (!chosen) return null;
    let url = chosen;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) {
        if (/^socks/i.test(url)) return null;   // SOCKS 协议不能直接作为 HTTP_PROXY
        url = 'http://' + url;
    }
    const p = parseProxyUrl(url);
    if (!p.ok) return null;
    return { url: p.url, noProxy: mergeNoProxy(DEFAULT_NO_PROXY, override ? override[1] : '') };
}

/** 解析 macOS scutil --proxy 输出 */
function parseMacProxyOutput(output) {
    const text = String(output || '');
    const get = (k) => {
        const m = new RegExp('^\\s*' + k + '\\s*:\\s*(.*)$', 'm').exec(text);
        return m ? m[1].trim() : '';
    };
    let host = '', port = '';
    if (get('HTTPSEnable') === '1' && get('HTTPSProxy')) {
        host = get('HTTPSProxy'); port = get('HTTPSPort');
    } else if (get('HTTPEnable') === '1' && get('HTTPProxy')) {
        host = get('HTTPProxy'); port = get('HTTPPort');
    }
    if (!host) return null;
    const raw = /:\d+$/.test(host) || !port ? host : host + ':' + port;
    let url = raw;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) {
        if (/^socks/i.test(url)) return null;
        url = 'http://' + url;
    }
    const p = parseProxyUrl(url);
    if (!p.ok) return null;
    return { url: p.url, noProxy: mergeNoProxy(DEFAULT_NO_PROXY) };
}

/** 读取环境变量里的代理设置（HTTPS 优先，其次 HTTP） */
function envProxy() {
    const raw = process.env.HTTPS_PROXY || process.env.https_proxy
        || process.env.HTTP_PROXY || process.env.http_proxy || '';
    if (!raw) return null;
    const p = parseProxyUrl(raw);
    if (!p.ok) return null;
    return { url: p.url, noProxy: mergeNoProxy(DEFAULT_NO_PROXY, process.env.NO_PROXY || process.env.no_proxy || ''), source: 'env' };
}

/** 检测系统代理：环境变量 → Windows 注册表 / macOS scutil；检测不到或仅 PAC 时返回 null */
function detectSystemProxy() {
    const fromEnv = envProxy();
    if (fromEnv) return fromEnv;
    try {
        if (process.platform === 'win32') {
            const out = execFileSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'], {
                encoding: 'utf8', windowsHide: true, timeout: 4000
            });
            const parsed = parseWindowsProxyReg(out);
            if (parsed) return { ...parsed, source: 'system' };
        } else if (process.platform === 'darwin') {
            const out = execFileSync('scutil', ['--proxy'], { encoding: 'utf8', timeout: 4000 });
            const parsed = parseMacProxyOutput(out);
            if (parsed) return { ...parsed, source: 'system' };
        }
    } catch { /* 读取失败按未检测到处理 */ }
    return null;
}

/** 运行时切换能力：Node v24.14+ 提供 http.setGlobalProxyFromEnv() */
function isProxyRuntimeSupported() {
    return typeof http.setGlobalProxyFromEnv === 'function';
}

function resolveProxyEnv(raw) {
    const cfg = normalizeProxyConfig(raw);
    if (cfg.mode === 'off') return { mode: 'off', source: 'off', env: null, url: '', noProxy: '' };
    if (cfg.mode === 'system') {
        const sys = detectSystemProxy();
        if (!sys) return { mode: 'system', source: 'system-none', env: null, url: '', noProxy: '' };
        return {
            mode: 'system', source: sys.source, url: sys.url, noProxy: sys.noProxy,
            env: { HTTPS_PROXY: sys.url, HTTP_PROXY: sys.url, NO_PROXY: sys.noProxy }
        };
    }
    const p = parseProxyUrl(cfg.url);
    if (!p.ok) return { mode: 'manual', source: 'invalid', env: null, url: '', noProxy: '', error: p.error };
    const noProxy = mergeNoProxy(DEFAULT_NO_PROXY);
    return {
        mode: 'manual', source: 'manual', url: p.url, noProxy,
        env: { HTTPS_PROXY: p.url, HTTP_PROXY: p.url, NO_PROXY: noProxy }
    };
}

let restorePrevious = null;
let statusCfg = null;
let currentStatus = null;

/**
 * 应用代理配置（运行时热生效）：先恢复上一次接管，再按新模式设置全局代理。
 * mode=off 会显式强制直连（覆盖启动时可能存在的环境变量代理）。返回对外可展示的状态。
 */
function applyProxy(raw, opts = {}) {
    const cfg = normalizeProxyConfig(raw);
    // 配置未变时默认不重启全局 dispatcher（避免每次账号保存都重置连接）；
    // 显式保存代理设置时传 force:true，可重新读取系统代理/环境变量。
    if (!opts.force && currentStatus && statusCfg && statusCfg.mode === cfg.mode && statusCfg.url === cfg.url) {
        return { ...currentStatus };
    }
    statusCfg = cfg;
    const supported = isProxyRuntimeSupported();
    const base = {
        mode: cfg.mode,
        url: maskProxyUrl(cfg.url),
        supported,
        active: false,
        source: 'off',
        effective: '',
        error: ''
    };
    if (!supported) {
        currentStatus = {
            ...base,
            source: cfg.mode === 'off' ? 'off' : 'unsupported',
            error: cfg.mode === 'off' ? '' : '当前 Node 版本不支持运行时切换代理（需 Node 24.14 及以上）'
        };
        return { ...currentStatus };
    }
    try {
        if (restorePrevious) {
            try { restorePrevious(); } catch { /* 忽略旧接管恢复失败 */ }
            restorePrevious = null;
        }
        const resolved = resolveProxyEnv(cfg);
        if (resolved.source === 'invalid') {
            restorePrevious = http.setGlobalProxyFromEnv({});
            currentStatus = { ...base, source: 'invalid', error: resolved.error };
            return { ...currentStatus };
        }
        if (!resolved.env) {
            // off 或 system 未检测到系统代理：显式传空配置，确保直连
            restorePrevious = http.setGlobalProxyFromEnv({});
            currentStatus = {
                ...base,
                source: resolved.source,
                active: false
            };
            return { ...currentStatus };
        }
        restorePrevious = http.setGlobalProxyFromEnv(resolved.env);
        currentStatus = {
            ...base,
            active: true,
            source: resolved.source,
            effective: maskProxyUrl(resolved.url)
        };
        return { ...currentStatus };
    } catch (e) {
        currentStatus = {
            ...base,
            source: 'error',
            error: '应用代理失败：' + String((e && e.message) || e)
        };
        return { ...currentStatus };
    }
}

/** 当前生效状态（供探测/调试；不保证与传入配置一致时以 currentStatus 为准） */
function getProxyStatus() {
    return currentStatus ? { ...currentStatus } : null;
}

/**
 * 面板/接口展示用视图：隐藏密码，带 supported/active/source/effective/error。
 * 与最近一次 applyProxy 的配置一致时返回真实生效状态，否则给出“未应用”基线。
 */
function publicProxyView(raw) {
    const cfg = normalizeProxyConfig(raw);
    const supported = isProxyRuntimeSupported();
    let st = null;
    if (currentStatus && statusCfg && statusCfg.mode === cfg.mode && statusCfg.url === cfg.url) st = currentStatus;
    if (!st) {
        st = {
            mode: cfg.mode, url: maskProxyUrl(cfg.url), supported, active: false,
            source: cfg.mode === 'off' ? 'off' : 'unknown', effective: '', error: ''
        };
    }
    return {
        mode: cfg.mode,
        url: maskProxyUrl(cfg.url),
        supported: st.supported !== false && supported,
        active: !!st.active,
        source: st.source || '',
        effective: st.effective || '',
        error: st.error || ''
    };
}

/**
 * 校验 POST 传进来的代理配置补丁，返回 {ok:true, proxy} 或 {ok:false, error}。
 * 支持只传 mode 或只传 url；面板回传的掩码密码（***）会按 currentConfig 还原。
 */
function validateProxyPatch(input, currentConfig) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return { ok: false, error: '代理配置格式不正确' };
    }
    const cur = normalizeProxyConfig(currentConfig);
    const mode = input.mode === undefined ? cur.mode : String(input.mode == null ? '' : input.mode).trim().toLowerCase();
    if (!PROXY_MODES.includes(mode)) return { ok: false, error: '代理模式需为 off / system / manual' };
    let rawUrl = input.url === undefined ? cur.url : String(input.url == null ? '' : input.url).trim();
    if (input.url !== undefined) rawUrl = restoreMaskedProxyUrl(rawUrl, cur.url);
    let url = '';
    if (rawUrl) {
        const p = parseProxyUrl(rawUrl);
        if (p.ok) url = p.url;
        else if (mode === 'manual') return { ok: false, error: p.error };
    }
    if (mode === 'manual' && !url) {
        return { ok: false, error: '手动代理需要填写代理地址，例如 http://127.0.0.1:7890' };
    }
    return { ok: true, proxy: { mode, url } };
}

module.exports = {
    PROXY_MODES, DEFAULT_NO_PROXY,
    normalizeProxyMode, normalizeProxyConfig, parseProxyUrl, maskProxyUrl, restoreMaskedProxyUrl, mergeNoProxy,
    parseWindowsProxyReg, parseMacProxyOutput, envProxy, detectSystemProxy,
    isProxyRuntimeSupported, resolveProxyEnv, applyProxy, getProxyStatus, publicProxyView, validateProxyPatch
};
