/* ============================================================
   Denpara 客户端面板前端（多账号）
   ============================================================ */
'use strict';

// ---------------- 基础工具 ----------------
const $ = (id) => document.getElementById(id);
function esc(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function toast(msg, ms = 2600) {
    const el = $('toast');
    if (!el) return;
    el.textContent = String(msg == null ? '' : msg);
    el.style.display = 'block';
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => { el.style.display = 'none'; }, ms);
}
async function apiGet(url) {
    try {
        const r = await fetch(url, { cache: 'no-store' });
        let j = null;
        try { j = await r.json(); } catch { j = { ok: false, error: '响应不是 JSON（HTTP ' + r.status + '）' }; }
        return j;
    } catch (e) {
        return { ok: false, error: e && e.message ? e.message : String(e) };
    }
}
async function post(url, body) {
    try {
        const r = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body || {})
        });
        let j = null;
        try { j = await r.json(); } catch { j = { ok: false, error: '响应不是 JSON（HTTP ' + r.status + '）' }; }
        return j;
    } catch (e) {
        return { ok: false, error: e && e.message ? e.message : String(e) };
    }
}
function accountUrl(path, accountId) {
    const id = accountId === undefined ? S.accountId : accountId;
    if (!id) return path;
    return path + (path.includes('?') ? '&' : '?') + 'account=' + encodeURIComponent(id);
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ---------------- 全局状态 ----------------
const S = {
    accounts: [],
    accountId: null,
    state: null,
    seenTalkKeys: new Set(),
    oldestTs: 0,
    olderCursor: null,
    hasMore: false,
    loadingOlder: false,
    es: null,
    historyReady: false,
    pendingTalks: [],
    roomLoading: null,        // 换房历史加载状态 { accountId, name, switchId, done, timer }
    showRoomSwitchHistory: false, // 仅同一账号本次真实换房时允许展示历史里的「已切换至房间」分隔
    roomLoadSeq: 0,
    talkStatuses: {},         // talkId -> { status:'sent'|'failed', ... }（手动发言送达状态）
    fontFaces: new Map(),   // family -> FontFace
    fonts: [],              // [{name, family, imported}]
    skins: [],              // 动态发现的皮肤包 [{id,name,desc,colors,bg,cssUrl,...}]
    skinErrors: [],         // 扫描皮肤包时跳过的无效包说明
    skinsLoaded: false,
    skinsLoading: null,
    nicknames: [],          // 配置抽屉临时昵称列表
    hostEditing: null,      // 房主行内编辑状态 { kind, accountId }
    hostSaving: false,
    welcomeEditKey: '',     // 房主打招呼草稿归属（账号 + 房间）；切换即丢弃旧草稿
    welcomeEditDirty: false, // 用户是否正在编辑打招呼（避免状态刷新覆盖输入）
    welcomePanelOpen: false, // 房主打招呼输入区是否展开（默认收起，只保留小按钮）
    welcomeRefreshSeq: 0,   // 展开面板按需刷新请求序号；只应用最新一次响应
    welcomeLoadError: '',   // 房主展开面板读取打招呼失败的提示（收起/换房/账号切换时清除）
    forbiddenEditKey: '',     // 房主名称违禁词草稿归属（账号 + 房间）；切换即丢弃旧草稿
    forbiddenEditDirty: false, // 用户是否正在编辑名称违禁词（避免状态刷新覆盖输入）
    forbiddenPanelOpen: false, // 房主名称违禁词输入区是否展开（默认收起）
    forbiddenRefreshSeq: 0,   // 展开面板/打开预设时按需刷新请求序号；只应用最新一次响应
    forbiddenLoading: false,  // 正在读取当前房间的名称违禁词
    forbiddenLoadError: '',   // 读取名称违禁词失败的提示
    diaryToggleSaving: false, // AI 日记自动生成开关请求中，防连点
    musicSongs: [],
    fmEnabled: false,
    fmRoamEnabled: false,
    musicAuthWait: null,      // 正在等待扫码的音乐平台 { accountId, provider, token, timer }
    loungeRooms: [],
    dmTarget: null,          // 正在私聊的对象 { id, name }
    composeSaving: false,    // 发言模式按钮请求中，防连点串状态
    avClickTimer: null,      // 头像单击（@提及）/ 双击（私聊）区分定时器
    histSeq: 0,
    dragAcctId: null,
    acctDragMoved: false,
    acctDragAt: 0,
    acctLongPressAt: 0,
    acctPendingRender: false,
    unreadNew: 0,           // 非最新位置时收到的新消息条数（聊天区右下角气泡）
    pendingSwitchUnread: 0, // 切换账号时记下的目标账号未读数（离开期间新到的消息；恢复旧位置后显示为气泡）
    stickBottom: true,      // 是否停在最新消息处（窗口尺寸变化时保持贴底）
    railFirstEntry: false,  // 手机端：初次进入尚未选择账号 → 左侧账号栏保持固定显示
    railPinned: false,      // 手机端：点击左上角账号名固定展开账号栏（挤窄聊天区）
    railOverlay: false,     // 手机端：右滑手势拉出的覆盖式账号栏（不挤占聊天区）
    selectedMember: null    // 手机端房间栏：当前展开操作条的成员（id 或名字）
};
const CURRENT_ACCOUNT_KEY = 'drrr-ai-current-account';
const THEME_KEY = 'drrr-panel-theme';
const FONT_KEY = 'drrr-panel-font';
const TRAYS_KEY = 'drrr-trays-open';
let trayThoughtText = '等待思考...'; // 思考内容只进入标题摘要，不再在日志/异常页签上方占一行
const SIDE_KEY = 'drrr-side-open';
const LOUNGE_DETAIL_KEY = 'drrr-lounge-detail';
// v2：默认改为 DRRR 原生排序；忽略旧版本可能遗留的 drrr-lounge-sort 旧偏好，确保升级后初始即原生排序
const LOUNGE_SORT_KEY = 'drrr-lounge-sort-v2';
const LOUNGE_LANG_KEY = 'drrr-lounge-lang';
const NP_VOL_KEY = 'drrr-np-volume';
const NP_VOL_DEFAULT = 0.3;
// 输入框左下角发言模式：正常普通消息 / 轻言轻语 / /me 动作消息。
// 按钮只显示一个字：响 / 轻 / 演；完整名称和说明放在悬停提示里。
const COMPOSE_MODES = ['normal', 'quiet', 'action'];
const COMPOSE_MODE_META = {
    normal: { label: '响', name: '响', hint: '普通消息，正常字号与音量' },
    quiet: { label: '轻', name: '轻言轻语', hint: '小声消息，字号更小、语气更轻' },
    action: { label: '演', name: '/me 动作', hint: '动作消息，显示为名字 + action + 动作内容' }
};
function normalizeComposeMode(mode, legacyMeMode) {
    const m = String(mode == null ? '' : mode).trim().toLowerCase();
    if (COMPOSE_MODES.includes(m)) return m;
    return legacyMeMode ? 'quiet' : 'normal';
}
function normalizeScheduleStyle(value, legacyQuiet) {
    const s = String(value == null ? '' : value).trim().toLowerCase();
    if (COMPOSE_MODES.includes(s)) return s;
    return legacyQuiet ? 'quiet' : 'normal';
}
function nextComposeMode(mode, legacyMeMode) {
    const cur = normalizeComposeMode(mode, legacyMeMode);
    return COMPOSE_MODES[(COMPOSE_MODES.indexOf(cur) + 1) % COMPOSE_MODES.length];
}
function composeModeFromState(st) {
    const ai = (st && st.ai) || {};
    const legacyMe = st && st.type === 'bot' ? ai.meMode !== false : ai.meMode === true;
    return normalizeComposeMode(ai.composeMode, legacyMe);
}
function scheduleStyleFromState(st) {
    const ai = (st && st.ai) || {};
    const legacyQuiet = st && st.type === 'bot' ? ai.meMode !== false : ai.meMode === true;
    return normalizeScheduleStyle(ai.hourlyStyle, legacyQuiet);
}
function renderComposeModeButton(st) {
    const bMe = $('btnMeMode');
    if (!bMe) return null;
    const mode = composeModeFromState(st);
    const meta = COMPOSE_MODE_META[mode];
    const nextMeta = COMPOSE_MODE_META[nextComposeMode(mode)];
    bMe.textContent = meta.label;
    bMe.dataset.mode = mode;
    bMe.classList.toggle('on', mode !== 'normal');
    bMe.style.display = '';
    bMe.disabled = !!S.composeSaving;
    bMe.title = '当前发言模式：' + meta.name + '（' + meta.hint + '）\n点击切换为：' + nextMeta.name;
    bMe.setAttribute('aria-label', '发言模式：' + meta.name + '；点击切换为' + nextMeta.name);
    const meWrap = $('composerInputWrap');
    if (meWrap) {
        meWrap.dataset.mode = mode;
        meWrap.classList.toggle('me-on', mode === 'quiet');
        meWrap.classList.toggle('has-me-btn', true);
    }
    return mode;
}

// ============================================================
// 外观：主题 / 字体（保存在当前浏览器本地）
//   基础配色主题在 CORE_THEMES；皮肤包由 /api/skins 动态发现（src/skins 内置 + data/skins 用户包）
// ============================================================
const CORE_THEMES = [
    { id: 'aurora', name: '星夜粉紫', desc: '粉紫流光 · 默认', colors: ['#a855f7', '#ec4899', '#38bdf8'], bg: '#0d0b12' },
    { id: 'ocean', name: '深海极光', desc: '清冷青蓝', colors: ['#22d3ee', '#3b82f6', '#a78bfa'], bg: '#050e17' },
    { id: 'forest', name: '森野薄荷', desc: '清新翠绿', colors: ['#4ade80', '#14b8a6', '#a3e635'], bg: '#06110c' },
    { id: 'sunset', name: '落日琥珀', desc: '暖橙晚霞', colors: ['#fb923c', '#f43f5e', '#fbbf24'], bg: '#120b08' },
    { id: 'amber', name: '暖茶古籍', desc: '琥珀 · 酒红 · 鼠尾草', colors: ['#d6a24a', '#a8563a', '#8fa98f'], bg: '#0f0c09' },
    { id: 'dawn', name: '晨雾暖茶', desc: '浅色 · 纸感阅读', colors: ['#a2472b', '#b07a2c', '#2f7b86'], bg: '#f4efe6' }
];
const SYSTEM_FONTS = [
    { name: '默认（系统无衬线）', stack: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", "PingFang SC", Roboto, sans-serif' },
    { name: '微软雅黑', stack: '"Microsoft YaHei", "PingFang SC", sans-serif' },
    { name: '宋体', stack: 'SimSun, "Songti SC", "Noto Serif CJK SC", serif' },
    { name: '楷体', stack: 'KaiTi, "Kaiti SC", STKaiti, serif' },
    { name: '黑体', stack: 'SimHei, "Heiti SC", sans-serif' },
    { name: '等线', stack: 'DengXian, "PingFang SC", sans-serif' },
    { name: '等宽（Consolas）', stack: 'Consolas, "Cascadia Mono", "Courier New", monospace' }
];
const DEFAULT_FONT = { family: SYSTEM_FONTS[0].stack, size: 13 };

function allThemes() {
    return CORE_THEMES.concat(Array.isArray(S.skins) ? S.skins : []);
}
function themeById(id) {
    const key = String(id == null ? '' : id);
    for (const t of allThemes()) if (t && t.id === key) return t;
    return null;
}
function savedThemeId() {
    try {
        const saved = localStorage.getItem(THEME_KEY);
        if (saved && themeById(saved)) return saved;
    } catch { /* 忽略 */ }
    return CORE_THEMES[0].id;
}
function applyTheme(id, persist) {
    const theme = themeById(id) || CORE_THEMES[0];
    document.documentElement.setAttribute('data-theme', theme.id);
    recolorChatNames();
    recolorMemberNames();
    applyChatBackground._sig = '';
    applyChatBgForCurrentAccount();
    if (persist) { try { localStorage.setItem(THEME_KEY, theme.id); } catch { /* 忽略 */ } }
    syncThemePicker();
}
function syncThemePicker() {
    const cur = document.documentElement.getAttribute('data-theme') || CORE_THEMES[0].id;
    document.querySelectorAll('#themeGrid .theme-card').forEach(btn => {
        const on = btn.getAttribute('data-theme-id') === cur;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-checked', on ? 'true' : 'false');
    });
}
function renderThemePicker() {
    const grid = $('themeGrid');
    if (!grid) return;
    grid.innerHTML = '';
    for (const t of allThemes()) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'theme-card';
        btn.setAttribute('role', 'radio');
        btn.setAttribute('data-theme-id', t.id);
        btn.setAttribute('aria-checked', 'false');
        const label = t.name + (t.desc ? ' — ' + t.desc : '');
        btn.setAttribute('aria-label', label);
        btn.title = label;
        btn.dataset.themeSource = t.source === 'user' ? 'user' : (t.source === 'builtin' ? 'builtin' : 'core');
        const cols = Array.isArray(t.colors) && t.colors.length ? t.colors : CORE_THEMES[0].colors;
        const sw = document.createElement('span');
        sw.className = 'theme-swatch';
        sw.style.background = 'linear-gradient(135deg, ' + cols[0] + ', ' + (cols[1] || cols[0]) + ' 55%, ' + (cols[2] || cols[1] || cols[0]) + ')';
        btn.append(sw);
        btn.onclick = () => applyTheme(t.id, true);
        grid.appendChild(btn);
    }
    syncThemePicker();
}

function renderSkinPackHint() {
    const el = $('skinPackHint');
    if (!el) return;
    let text = '皮肤包：把皮肤文件夹或 .zip 放到客户端 data/skins/，打开本页会自动识别。';
    if (S.skinErrors.length) {
        text = '皮肤包：已识别 ' + S.skins.length + ' 个，跳过 ' + S.skinErrors.length + ' 个无效包（' + S.skinErrors[0] + '）。';
    }
    el.textContent = text;
    el.title = S.skinErrors.length ? S.skinErrors.join('\n') : '';
    el.classList.toggle('skin-hint-warn', S.skinErrors.length > 0);
}
function ensureSkinStylesheets(skins) {
    const head = document.head || document.documentElement;
    if (!head) return;
    const wanted = new Map();
    for (const s of skins || []) if (s && s.id && s.cssUrl) wanted.set(s.id, s.cssUrl);
    const existing = new Map();
    document.querySelectorAll('link[data-skin-style]').forEach(link => existing.set(link.getAttribute('data-skin-style'), link));
    for (const [id, link] of existing) {
        if (!wanted.has(id)) { link.remove(); continue; }
        const href = wanted.get(id);
        if (link.getAttribute('href') !== href) link.setAttribute('href', href);
    }
    const watchCss = head.querySelector('link[href="/public/watch-together.css"]');
    for (const [id, href] of wanted) {
        if (existing.has(id)) continue;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.setAttribute('data-skin-style', id);
        link.href = href;
        head.insertBefore(link, watchCss || null);
    }
}
async function refreshSkins() {
    if (S.skinsLoading) return S.skinsLoading;
    const run = (async () => {
        const r = await apiGet('/api/skins');
        if (!r || !r.ok || !Array.isArray(r.skins)) return false;
        const seen = new Set();
        const skins = [];
        for (const s of r.skins) {
            if (!s || typeof s.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,39}$/.test(s.id) || seen.has(s.id)) continue;
            if (CORE_THEMES.some(t => t.id === s.id)) continue;
            if (typeof s.cssUrl !== 'string' || !s.cssUrl.startsWith('/skins/')) continue;
            seen.add(s.id);
            const colors = Array.isArray(s.colors) && s.colors.length === 3 ? s.colors.map(String) : CORE_THEMES[0].colors;
            skins.push({
                id: s.id,
                name: String(s.name || s.id),
                desc: String(s.desc || ''),
                colors,
                bg: typeof s.bg === 'string' ? s.bg : '#0d0b12',
                cssUrl: s.cssUrl,
                source: s.source === 'builtin' ? 'builtin' : 'user',
                version: String(s.version || ''),
                author: String(s.author || '')
            });
        }
        S.skins = skins;
        S.skinErrors = Array.isArray(r.errors) ? r.errors.map(String) : [];
        S.skinsLoaded = true;
        ensureSkinStylesheets(S.skins);
        const cur = document.documentElement.getAttribute('data-theme') || '';
        if (!themeById(cur)) applyTheme(savedThemeId(), true);
        renderThemePicker();
        renderSkinPackHint();
        return true;
    })();
    S.skinsLoading = run;
    try { return await run; } finally { S.skinsLoading = null; }
}

// ---------------- 字体（导入字体保存在客户端 data/fonts；主题/字号/已选字体存浏览器） ----------------
const LEGACY_FONT_DB = 'drrr-ai-fonts';
const LEGACY_FONT_STORE = 'fonts';
function legacyIdbOpen() {
    return new Promise((resolve, reject) => {
        if (!window.indexedDB) return reject(new Error('当前浏览器不支持 IndexedDB'));
        const req = indexedDB.open(LEGACY_FONT_DB, 1);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(LEGACY_FONT_STORE)) db.createObjectStore(LEGACY_FONT_STORE, { keyPath: 'name' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('IndexedDB 打开失败'));
    });
}
async function legacyIdbAll() {
    const db = await legacyIdbOpen();
    return new Promise((resolve, reject) => {
        if (!db.objectStoreNames.contains(LEGACY_FONT_STORE)) return resolve([]);
        const tx = db.transaction(LEGACY_FONT_STORE, 'readonly');
        const req = tx.objectStore(LEGACY_FONT_STORE).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error || new Error('读取旧版字体失败'));
    });
}
async function legacyIdbDelete(name) {
    const db = await legacyIdbOpen();
    return new Promise((resolve, reject) => {
        if (!db.objectStoreNames.contains(LEGACY_FONT_STORE)) return resolve();
        const tx = db.transaction(LEGACY_FONT_STORE, 'readwrite');
        tx.objectStore(LEGACY_FONT_STORE).delete(name);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('清理旧版字体记录失败'));
    });
}
function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
}
function legacyFontBuffer(rec) {
    const buf = rec && rec.buffer;
    if (buf instanceof ArrayBuffer) return buf;
    if (ArrayBuffer.isView(buf)) return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    return null;
}
function sniffFontExt(buffer) {
    const b = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
    if (b.length >= 4) {
        if (b[0] === 0x77 && b[1] === 0x4F && b[2] === 0x46 && b[3] === 0x46) return '.woff';
        if (b[0] === 0x77 && b[1] === 0x4F && b[2] === 0x46 && b[3] === 0x32) return '.woff2';
        if (b[0] === 0x4F && b[1] === 0x54 && b[2] === 0x54 && b[3] === 0x4F) return '.otf';
    }
    return '.ttf';
}
async function fetchFontBuffer(name) {
    const res = await fetch('/api/fonts/file?name=' + encodeURIComponent(name), { cache: 'no-store' });
    if (!res.ok) throw new Error('读取字体文件失败（HTTP ' + res.status + '）');
    return res.arrayBuffer();
}
async function registerFontFace(family, buffer) {
    const old = S.fontFaces.get(family);
    if (old) { try { document.fonts.delete(old); } catch { /* 忽略 */ } }
    const face = new FontFace(family, buffer);
    await face.load();
    document.fonts.add(face);
    S.fontFaces.set(family, face);
}
/** 把旧版浏览器 IndexedDB 的字体一次性迁移到客户端 data/fonts */
async function migrateLegacyFonts(serverFonts) {
    let recs = [];
    try { recs = await legacyIdbAll(); } catch { return { fonts: serverFonts, migrated: 0 }; }
    if (!recs.length) return { fonts: serverFonts, migrated: 0 };
    const list = serverFonts.slice();
    const known = new Set(list.map(f => f.name));
    let migrated = 0;
    for (const rec of recs) {
        if (!rec || !rec.name) continue;
        if (known.has(rec.name)) {
            try { await legacyIdbDelete(rec.name); } catch { /* 忽略 */ }
            continue;
        }
        const buffer = legacyFontBuffer(rec);
        if (!buffer || !buffer.byteLength) continue;
        try {
            const r = await post('/api/fonts', {
                action: 'add', name: rec.name, ext: sniffFontExt(buffer),
                data: arrayBufferToBase64(buffer), addedAt: Number(rec.addedAt) || Date.now()
            });
            if (!r || !r.ok || !r.font) continue;
            list.push(r.font);
            known.add(r.font.name);
            migrated++;
            try { await legacyIdbDelete(rec.name); } catch { /* 忽略 */ }
        } catch { /* 下次打开再尝试迁移 */ }
    }
    return { fonts: list, migrated };
}
async function loadImportedFonts() {
    let fonts = null;
    try {
        const r = await apiGet('/api/fonts');
        if (r && r.ok && Array.isArray(r.fonts)) fonts = r.fonts;
    } catch (e) {
        console.warn('读取客户端字体列表失败：', e && e.message);
    }
    if (fonts) {
        const m = await migrateLegacyFonts(fonts);
        fonts = m.fonts;
        if (m.migrated > 0) toast('已将 ' + m.migrated + ' 个浏览器字体迁移到客户端 data/fonts');
        for (const f of fonts) {
            try {
                const buffer = await fetchFontBuffer(f.name);
                await registerFontFace(f.family, buffer);
                S.fonts.push({ name: f.name, family: f.family, imported: true });
            } catch (e) {
                console.warn('加载导入字体失败', f.name, e && e.message);
            }
        }
        return;
    }
    // 服务端接口不可用时退回旧版 IndexedDB 直接读取
    try {
        const recs = await legacyIdbAll();
        for (const rec of recs) {
            const buffer = legacyFontBuffer(rec);
            if (!rec || !rec.family || !buffer) continue;
            try {
                await registerFontFace(rec.family, buffer);
                S.fonts.push({ name: rec.name, family: rec.family, imported: true });
            } catch (e) {
                console.warn('加载导入字体失败', rec.name, e && e.message);
            }
        }
    } catch (e) {
        console.warn('读取本地字体失败：', e && e.message);
    }
}

function currentFontSettings() {
    try {
        const raw = JSON.parse(localStorage.getItem(FONT_KEY) || 'null');
        if (raw && typeof raw === 'object') {
            return {
                family: typeof raw.family === 'string' && raw.family.trim() ? raw.family.trim() : DEFAULT_FONT.family,
                size: Math.max(11, Math.min(20, Number(raw.size) || DEFAULT_FONT.size))
            };
        }
    } catch { /* 忽略 */ }
    return { ...DEFAULT_FONT };
}
function applyFontSettings(family, size, persist) {
    const fam = String(family || '').trim() || DEFAULT_FONT.family;
    const sz = Math.max(11, Math.min(20, Number(size) || DEFAULT_FONT.size));
    document.documentElement.style.setProperty('--ui-font', fam);
    document.documentElement.style.setProperty('--ui-font-size', sz + 'px');
    const preview = $('fontPreview');
    if (preview) { preview.style.fontFamily = fam; preview.style.fontSize = (sz + 2) + 'px'; }
    const sel = $('fontSelect');
    if (sel && Array.from(sel.options).some(o => o.value === fam)) sel.value = fam;
    const sizeInput = $('fontSize');
    if (sizeInput && document.activeElement !== sizeInput) sizeInput.value = String(sz);
    const custom = $('fontCustom');
    if (custom && document.activeElement !== custom) {
        const isSystem = SYSTEM_FONTS.some(f => f.stack === fam) || S.fonts.some(f => ('"' + f.family + '", sans-serif') === fam);
        custom.value = isSystem ? '' : fam;
    }
    if (persist) {
        try { localStorage.setItem(FONT_KEY, JSON.stringify({ family: fam, size: sz })); } catch { /* 忽略 */ }
    }
}
function renderFontList() {
    const list = $('fontList');
    const sel = $('fontSelect');
    if (sel) {
        const cur = currentFontSettings();
        sel.innerHTML = '';
        for (const f of SYSTEM_FONTS) {
            const o = document.createElement('option');
            o.value = f.stack; o.textContent = f.name;
            sel.appendChild(o);
        }
        for (const f of S.fonts) {
            const o = document.createElement('option');
            o.value = '"' + f.family + '", sans-serif';
            o.textContent = '导入字体：' + f.name;
            sel.appendChild(o);
        }
        if (!Array.from(sel.options).some(o => o.value === cur.family)) {
            const o = document.createElement('option');
            o.value = cur.family; o.textContent = '自定义：' + cur.family;
            sel.appendChild(o);
        }
        sel.value = cur.family;
    }
    if (!list) return;
    list.innerHTML = '';
    if (!S.fonts.length) {
        const h = document.createElement('div');
        h.className = 'hint';
        h.textContent = '还没有导入本地字体。导入的字体保存在客户端 data/fonts/，换客户端时随 data/ 一起复制即可。';
        list.appendChild(h);
        return;
    }
    for (const f of S.fonts) {
        const row = document.createElement('div');
        row.className = 'font-item';
        const nm = document.createElement('span');
        nm.className = 'fname';
        nm.textContent = f.name;
        nm.style.fontFamily = '"' + f.family + '", sans-serif';
        const use = document.createElement('button');
        use.textContent = '使用';
        use.onclick = () => applyFontSettings('"' + f.family + '", sans-serif', currentFontSettings().size, true);
        const del = document.createElement('button');
        del.textContent = '删除';
        del.onclick = async () => {
            if (!(await uiConfirm('删除导入的字体「' + f.name + '」？（会从客户端 data/fonts 删除，所有浏览器共用）', { title: '删除字体', okText: '删除', danger: true }))) return;
            try {
                const r = await post('/api/fonts', { action: 'delete', name: f.name });
                if (!r || !r.ok) throw new Error((r && r.error) || '删除失败');
            } catch (e) { toast('删除失败：' + (e && e.message ? e.message : e)); return; }
            const face = S.fontFaces.get(f.family);
            if (face) { try { document.fonts.delete(face); } catch { /* 忽略 */ } }
            S.fontFaces.delete(f.family);
            S.fonts = S.fonts.filter(x => x.family !== f.family);
            const cur = currentFontSettings();
            if (cur.family.includes(f.family)) applyFontSettings(DEFAULT_FONT.family, cur.size, true);
            renderFontList();
            toast('已删除字体：' + f.name);
        };
        row.append(nm, use, del);
        list.appendChild(row);
    }
}
function bindAppearance() {
    renderThemePicker();
    renderSkinPackHint();
    refreshSkins();
    renderFontList();
    const cur = currentFontSettings();
    applyFontSettings(cur.family, cur.size, false);

    // ---- 局域网分享（皮肤弹层内；默认关闭，勾选才展开） ----
    function lanShareUiSyncPassword() {
        const reqChk = $('lanShareRequirePassword');
        const on = !reqChk || reqChk.checked;
        const wrap = $('lanSharePasswordField');
        const inp = $('lanSharePassword');
        if (wrap) wrap.style.display = on ? '' : 'none';
        if (inp) inp.disabled = !on;
    }
    function lanShareUiSetExpanded(on) {
        const box = $('lanShareFields');
        if (box) box.style.display = on ? 'flex' : 'none';
        lanShareUiSyncPassword();
    }
    function lanShareRenderStatus(st, opts2) {
        if (!st || typeof st !== 'object') return;
        const fill = !!(opts2 && opts2.fillInputs);
        if (fill) {
            if ($('lanShareEnabled')) $('lanShareEnabled').checked = st.enabled === true;
            if ($('lanSharePort')) $('lanSharePort').value = String(st.port || 8787);
            if ($('lanShareRequirePassword')) $('lanShareRequirePassword').checked = st.requirePassword !== false;
            if ($('lanSharePassword')) $('lanSharePassword').value = '';
            lanShareUiSetExpanded(st.enabled === true);
        }
        const stateEl = $('lanShareState');
        if (stateEl) stateEl.textContent = st.error ? ('⚠️ ' + st.error) : (st.running ? '✅ 分享中' : (st.enabled ? '' : '未开启'));
        const infoEl = $('lanShareInfo');
        if (infoEl) {
            if (st.running && st.url) {
                const n = st.sessions ? st.sessions.length : 0;
                const extra = st.requirePassword ? '手机首次进入需输入访问密码' : '当前未设密码：同一 Wi-Fi 设备可直接进入访客视图';
                infoEl.textContent = '分享地址：' + st.url + '（' + (n ? n + ' 台设备在线' : '暂无设备连接') + '；' + extra + '）';
            } else if (st.enabled && st.error) {
                infoEl.textContent = '分享未启动：' + st.error;
            } else {
                infoEl.textContent = '';
            }
        }
    }
    async function lanShareRefresh(fillInputs) {
        if (!$('lanShareFields')) return;
        const r = await apiGet('/api/lanshare');
        if (r && r.ok && r.lanShare) lanShareRenderStatus(r.lanShare, { fillInputs: !!fillInputs });
    }
    async function lanShareApply() {
        const enabled = !!($('lanShareEnabled') && $('lanShareEnabled').checked);
        const port = Number(($('lanSharePort') && $('lanSharePort').value) || 8787);
        const requirePassword = !!($('lanShareRequirePassword') && $('lanShareRequirePassword').checked);
        const password = $('lanSharePassword') ? $('lanSharePassword').value : '';
        const btn = $('btnApplyLanShare');
        const stateEl = $('lanShareState');
        if (stateEl) stateEl.textContent = '保存中…';
        if (btn) btn.disabled = true;
        try {
            const r = await post('/api/lanshare', { enabled, port, requirePassword, password });
            if (!r || !r.ok) {
                const msg = (r && r.error) || '保存失败';
                if (r && r.lanShare) lanShareRenderStatus(r.lanShare, { fillInputs: false });
                if (stateEl) stateEl.textContent = '⚠️ ' + msg;
                toast('局域网分享：' + msg);
                return;
            }
            if ($('lanSharePassword')) $('lanSharePassword').value = '';
            lanShareRenderStatus(r.lanShare, { fillInputs: true });
            toast(enabled ? (r.lanShare && r.lanShare.running ? '已开启局域网分享' : '已保存，但分享未启动') : '已关闭局域网分享');
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    const sel = $('fontSelect');
    if (sel) sel.onchange = () => applyFontSettings(sel.value, currentFontSettings().size, true);
    const sizeInput = $('fontSize');
    if (sizeInput) {
        sizeInput.value = String(cur.size);
        sizeInput.oninput = () => {
            const n = Number(sizeInput.value);
            if (Number.isFinite(n)) applyFontSettings(currentFontSettings().family, n, true);
        };
    }
    const applyCustom = () => {
        const v = $('fontCustom').value.trim();
        const size = currentFontSettings().size;
        if (!v) { applyFontSettings(DEFAULT_FONT.family, size, true); toast('已恢复默认字体'); return; }
        applyFontSettings(v, size, true);
        toast('已应用自定义字体族');
    };
    if ($('btnApplyCustomFont')) $('btnApplyCustomFont').onclick = applyCustom;
    if ($('fontCustom')) $('fontCustom').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); applyCustom(); } });
    if ($('btnImportFont')) $('btnImportFont').onclick = async () => {
        const inp = $('fontFile');
        const file = inp && inp.files && inp.files[0];
        if (!file) { toast('请先选择字体文件（.ttf / .otf / .woff / .woff2）'); return; }
        const name = file.name.replace(/\.[^.]+$/, '');
        if (!name) { toast('字体文件名无效'); return; }
        if (S.fonts.some(f => f.name === name)) { toast('已存在同名字体，请先删除或重命名文件'); return; }
        if (file.size > 20 * 1024 * 1024) { toast('字体文件不能超过 20MB'); return; }
        const btn = $('btnImportFont');
        btn.disabled = true; btn.textContent = '导入中…';
        try {
            const buffer = await file.arrayBuffer();
            try {
                const check = new FontFace('DRRRImportCheck', buffer);
                await check.load();
            } catch {
                throw new Error('无法解析字体文件，请确认是有效的 .ttf / .otf / .woff / .woff2');
            }
            const ext = (file.name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
            const r = await post('/api/fonts', {
                action: 'add', name, ext, data: arrayBufferToBase64(buffer), addedAt: Date.now()
            });
            if (!r || !r.ok || !r.font) throw new Error((r && r.error) || '保存字体失败');
            const family = r.font.family;
            await registerFontFace(family, buffer);
            S.fonts.push({ name, family, imported: true });
            inp.value = '';
            renderFontList();
            applyFontSettings('"' + family + '", sans-serif', currentFontSettings().size, true);
            toast('字体已保存到客户端 data/fonts 并应用：' + name);
        } catch (e) {
            toast('字体导入失败：' + (e && e.message ? e.message : e));
        } finally {
            btn.disabled = false; btn.textContent = '导入并应用';
        }
    };
    if ($('btnResetAppearance')) $('btnResetAppearance').onclick = () => {
        try { localStorage.removeItem(FONT_KEY); localStorage.removeItem(THEME_KEY); } catch { /* 忽略 */ }
        applyTheme(CORE_THEMES[0].id, false);
        applyFontSettings(DEFAULT_FONT.family, DEFAULT_FONT.size, false);
        const sizeInput = $('fontSize');
        if (sizeInput) sizeInput.value = String(DEFAULT_FONT.size);
        const custom = $('fontCustom');
        if (custom) custom.value = '';
        renderFontList();
        applyFontSettings(DEFAULT_FONT.family, DEFAULT_FONT.size, false);
        toast('已恢复默认外观（导入的字体仍保留，可继续使用）');
    };
    if ($('btnAppearance')) $('btnAppearance').onclick = () => {
        const m = $('appearanceMask');
        renderThemePicker(); renderSkinPackHint(); renderFontList();
        const c = currentFontSettings();
        applyFontSettings(c.family, c.size, false);
        lanShareRefresh(true);
        refreshSkins();
        m.classList.add('open');
    };
    // 局域网分享（左下角 🎨 皮肤·字体弹层内）：勾选才展开，默认关闭
    if ($('lanShareEnabled')) $('lanShareEnabled').onchange = () => {
        const on = !!$('lanShareEnabled').checked;
        lanShareUiSetExpanded(on);
        if (!on) lanShareApply();
    };
    if ($('lanShareRequirePassword')) $('lanShareRequirePassword').onchange = lanShareUiSyncPassword;
    if ($('btnApplyLanShare')) $('btnApplyLanShare').onclick = lanShareApply;
    if ($('appearanceMask')) $('appearanceMask').addEventListener('click', ev => {
        if (ev.target === $('appearanceMask')) $('appearanceMask').classList.remove('open');
    });
    window.addEventListener('storage', ev => {
        if (ev.key === THEME_KEY) applyTheme(savedThemeId(), false);
        if (ev.key === FONT_KEY) { const c = currentFontSettings(); applyFontSettings(c.family, c.size, false); }
    });
}

// ============================================================
// 左侧账号竖条
// ============================================================
const AVATAR_PALETTE_FALLBACK = { id: 'deep-sea', name: '深海', mode: 'dark', hue: 'blue', start: '#0F2027', end: '#203A43', text: '#7FDBFF' };
/** 文字色偏暗时配浅色阴影，偏亮时配深色阴影 */
function avatarShadowFor(fg) {
    const rgb = hexToRgb(fg);
    const lum = rgb ? (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255 : 1;
    return lum < 0.5 ? '0 1px 2px rgba(255, 255, 255, .35)' : '0 1px 2px rgba(0, 0, 0, .35)';
}
/** 账号头像配色预设：未选择 / 无效 id 时回退默认「深海」 */
function avatarPaletteOf(acc) {
    const lib = window.AvatarPalettes;
    if (!lib) return AVATAR_PALETTE_FALLBACK;
    return lib.resolveAvatarPalette(acc && acc.avatarPalette) ||
        lib.resolveAvatarPalette(lib.DEFAULT_AVATAR_PALETTE_ID) ||
        AVATAR_PALETTE_FALLBACK;
}
/** 预设渐变：linear-gradient(135deg, start, end) */
function avatarGradientOf(palette) {
    const lib = window.AvatarPalettes;
    return lib ? lib.avatarPaletteGradient(palette) : 'linear-gradient(135deg, ' + palette.start + ', ' + palette.end + ')';
}
/** 全局设置「使用 denpara 头像」：默认 false → 聊天界面使用 DRRR 原生 icon 头像 */
function useDenparaAvatarEnabled() {
    return !!(S.state && S.state.client && S.state.client.useDenparaAvatar === true);
}
/** 聊天界面当前应使用的原生头像 URL；开启 denpara 头像或头像缺失时返回空串，由调用方回退文字/配色头像 */
function nativeAvatarForChat(icon) {
    if (useDenparaAvatarEnabled()) return '';
    return nativeAvatarUrl(icon);
}
const PERSONAL = window.DRRR_PERSONAL || {};
const MODE_ORDER = ['online', 'half', 'full', 'offline'];
const MODE_LABEL = { online: '在线', half: '半静默', full: '全静默', offline: '下线', standby: '半静默' };
const MODE_DESC = {
    online: '在线（完整运行）',
    half: PERSONAL.halfModeDesc || '半静默（保活并收发消息）',
    full: '全静默（不保活 · 不收发 · 不退房）',
    offline: '下线（停止保活并离房）'
};
function normMode(mode) {
    if (mode === 'standby') return 'half';
    return MODE_ORDER.includes(mode) ? mode : 'online';
}
function accountById(id) {
    return (S.accounts || []).find(a => a && a.id === id) || null;
}
function accountLabelOf(acc) {
    if (!acc) return '';
    return String(acc.label || acc.name || acc.id || '').trim();
}

// ---- 聊天区背景（按账号独立保存：模式1 颜色背景、模式2 右下角账号名文字；两者可叠加） ----
function hexToRgb(hex) {
    const h = String(hex || '').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function rgbHex(r, g, b) {
    return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}
function pickHex(v, fallback) {
    const s = String(v || '').trim();
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}
/** 模式2 文字自动颜色：比背景稍暗但可见 */
function watermarkColor(hex) {
    const rgb = hexToRgb(hex) || [20, 18, 26];
    const lum = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
    const factor = lum > 0.3 ? 0.78 : 0.45;
    return rgbHex(rgb[0] * factor, rgb[1] * factor, rgb[2] * factor);
}
function themeBgHex() {
    try {
        const v = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
        if (/^#[0-9a-fA-F]{6}$/.test(v)) return v;
    } catch { /* 忽略 */ }
    return '#14121a';
}
function normalizeBg(bg, fallback) {
    const src = bg && typeof bg === 'object' ? bg : {};
    const fb = fallback && typeof fallback === 'object' ? fallback : {};
    const legacyMode = ['default', 'color', 'text'].includes(src.mode) ? src.mode : '';
    const colorOn = src.colorOn !== undefined
        ? !!src.colorOn
        : (legacyMode ? (legacyMode === 'color' || legacyMode === 'text') : !!fb.colorOn);
    const textOn = src.textOn !== undefined
        ? !!src.textOn
        : (legacyMode ? legacyMode === 'text' : !!fb.textOn);
    const color = pickHex(src.color, pickHex(fb.color, '#14121a'));
    const textColor = src.textColor !== undefined ? pickHex(src.textColor, '') : pickHex(fb.textColor, '');
    let textOpacity = src.textOpacity !== undefined ? Number(src.textOpacity) : (fb.textOpacity !== undefined ? Number(fb.textOpacity) : 0.9);
    if (!Number.isFinite(textOpacity)) textOpacity = 0.9;
    textOpacity = Math.max(0, Math.min(1, textOpacity));
    let textSize = src.textSize !== undefined ? Number(src.textSize) : (fb.textSize !== undefined ? Number(fb.textSize) : 42);
    if (!Number.isFinite(textSize)) textSize = 42;
    textSize = Math.max(8, Math.min(200, Math.round(textSize)));
    return { colorOn, color, textOn, textColor, textOpacity, textSize };
}
function applyChatBackground(bg, acc) {
    const wrap = $('talksWrap'), fx = $('chatFx');
    if (!wrap) return;
    const cur = normalizeBg(bg, acc && acc.background);
    const a = acc || accountById(S.accountId) || {};
    const accId = String(a.id || S.accountId || '');
    const name = accountLabelOf(a) || String((S.state && S.state.profile && S.state.profile.name) || '').trim() || '账号';
    const autoText = cur.textColor || watermarkColor(cur.colorOn ? cur.color : themeBgHex());
    const themeId = document.documentElement.getAttribute('data-theme') || '';
    const sig = JSON.stringify(cur) + '|' + accId + '|' + (cur.textOn ? name : '') + '|' + (cur.textOn ? autoText : '') + '|' + themeId;
    if (applyChatBackground._sig === sig) return;
    applyChatBackground._sig = sig;
    wrap.classList.toggle('bg-color', cur.colorOn);
    wrap.classList.toggle('bg-text', cur.textOn);
    wrap.style.backgroundColor = cur.colorOn ? cur.color : '';
    if (!fx) return;
    fx.innerHTML = '';
    if (cur.textOn) {
        const el = document.createElement('div');
        el.className = 'chat-fx-name';
        el.textContent = name;
        el.style.color = autoText;
        el.style.opacity = String(cur.textOpacity);
        el.style.fontSize = cur.textSize + 'px';
        fx.appendChild(el);
    }
}
function applyChatBgForCurrentAccount() {
    const acc = accountById(S.accountId);
    const st = S.state && S.state.id === S.accountId ? S.state : null;
    const bg = st && st.background ? st.background : (acc && acc.background);
    applyChatBackground(bg, acc || (st ? { id: st.id, label: st.label, name: st.account && st.account.name } : null));
}
function applyAccounts(arr) {
    if (!Array.isArray(arr)) return;
    S.accounts = arr;
    if (S.dragAcctId) S.acctPendingRender = true;
    else renderAccounts();
    applyChatBgForCurrentAccount();
    if (S.state && S.accountId) { try { updateNpBar(); } catch { /* 忽略 */ } }
    notifyWatchIconContext();
}
/** 当前查看账号/所在房间变化后，让一起看小电视图标按对应房间重算亮灯（多账号互不串灯）。 */
function notifyWatchIconContext() {
    try {
        const wt = window.WatchTogether;
        if (wt && typeof wt.refreshIcon === 'function') wt.refreshIcon();
    } catch { /* 忽略 */ }
}
async function loadAccounts() {
    const r = await apiGet('/api/accounts');
    if (r && r.ok && Array.isArray(r.accounts)) applyAccounts(r.accounts);
    return S.accounts;
}
/** 当前正在查看的账号清除未读角标（正在查看时服务端不会继续累计；这里清掉切换前积压的） */
async function markAccountRead(id) {
    if (!id) return;
    const a = accountById(id);
    if (!a || !(Number(a.unread) > 0)) return;
    a.unread = 0;
    if (!S.dragAcctId) renderAccounts();
    const r = await post('/api/accounts', { action: 'read', id });
    if (r && r.ok && Array.isArray(r.accounts)) applyAccounts(r.accounts);
}
async function finishAccountDrag() {
    const box = $('acctList');
    if (!box) return;
    const moved = !!S.acctDragMoved;
    S.acctDragAt = Date.now();
    S.dragAcctId = null;
    S.acctDragMoved = false;
    box.querySelectorAll('.acct.dragging').forEach(el => el.classList.remove('dragging'));
    if (!moved) {
        if (S.acctPendingRender) { S.acctPendingRender = false; renderAccounts(); }
        return;
    }
    const ids = Array.from(box.querySelectorAll('.acct')).map(el => el.dataset.id).filter(Boolean);
    const oldIds = S.accounts.map(a => a.id);
    if (ids.length === oldIds.length && ids.every((v, i) => v === oldIds[i])) {
        if (S.acctPendingRender) { S.acctPendingRender = false; renderAccounts(); }
        return;
    }
    const byId = new Map(S.accounts.map(a => [a.id, a]));
    S.accounts = ids.map(id => byId.get(id)).filter(Boolean);
    renderAccounts();
    const r = await post('/api/accounts', { action: 'reorder', ids });
    if (r && r.ok && Array.isArray(r.accounts)) {
        applyAccounts(r.accounts);
        toast('已调整账号顺序');
    } else {
        toast('调整账号顺序失败：' + ((r && r.error) || ''));
        await loadAccounts();
    }
    if (S.acctPendingRender) { S.acctPendingRender = false; renderAccounts(); }
}
function bindAccountDrag(btn, box) {
    btn.addEventListener('dragstart', ev => {
        S.dragAcctId = btn.dataset.id || '';
        S.acctDragMoved = false;
        btn.classList.add('dragging');
        try {
            ev.dataTransfer.effectAllowed = 'move';
            ev.dataTransfer.setData('text/plain', btn.dataset.id || '');
        } catch { /* 忽略 */ }
    });
    btn.addEventListener('dragover', ev => {
        if (!S.dragAcctId) return;
        const dragEl = box.querySelector('.acct.dragging');
        if (!dragEl || dragEl === btn) return;
        ev.preventDefault();
        try { ev.dataTransfer.dropEffect = 'move'; } catch { /* 忽略 */ }
        const rect = btn.getBoundingClientRect();
        const after = ev.clientY > rect.top + rect.height / 2;
        const ref = after ? btn.nextSibling : btn;
        if (ref !== dragEl && dragEl.nextSibling !== ref) {
            box.insertBefore(dragEl, ref);
            S.acctDragMoved = true;
        }
    });
    btn.addEventListener('drop', ev => {
        if (!S.dragAcctId) return;
        ev.preventDefault();
        finishAccountDrag();
    });
    btn.addEventListener('dragend', () => {
        if (S.dragAcctId) finishAccountDrag();
    });
}
function replayAcctPop(btn) {
    if (!btn) return;
    btn.classList.remove('just-selected');
    void btn.offsetWidth; // 强制重排以重启动画
    btn.classList.add('just-selected');
    setTimeout(() => { try { btn.classList.remove('just-selected'); } catch { /* 忽略 */ } }, 720);
}
function renderAccounts() {
    if (S.dragAcctId) { S.acctPendingRender = true; return; }
    const box = $('acctList');
    if (!box) return;
    box.innerHTML = '';
    const popId = S._acctPopId || '';
    S._acctPopId = '';
    for (const acc of S.accounts) {
        const mode = normMode(acc.mode);
        const btn = document.createElement('button');
        btn.type = 'button';
        const isActive = acc.id === S.accountId;
        btn.className = 'acct type-' + (acc.type === 'chat' ? 'chat' : 'bot') + ' mode-' + mode + (isActive ? ' active' : '');
        btn.dataset.id = acc.id;
        btn.draggable = true;
        const unread = Math.max(0, Number(acc.unread) || 0);
        const label = accountLabelOf(acc) || '?';
        btn.title = label + ' · ' + (acc.type === 'chat' ? '聊天账号' : 'bot账号') + ' · ' + (MODE_LABEL[mode] || mode) +
            (unread ? ' · 未读 ' + unread + ' 条' : '') + '\n拖动可调整顺序';
        const ring = document.createElement('span');
        ring.className = 'av-ring';
        const av = document.createElement('span');
        av.className = 'avatar';
        const nativeUrl = nativeAvatarForChat(acc.icon);
        if (nativeUrl) {
            av.classList.add('has-native-avatar');
            av.style.background = 'url("' + nativeUrl + '") center / contain no-repeat';
            av.style.color = 'transparent';
        } else {
            const avPalette = avatarPaletteOf(acc);
            av.style.setProperty('--avatar-bg', avatarGradientOf(avPalette));
            av.style.setProperty('--avatar-fg', avPalette.text);
            av.style.textShadow = avatarShadowFor(avPalette.text);
            const avText = document.createElement('span');
            avText.className = 'avatar-text';
            avText.textContent = Array.from(label)[0] || '?';
            av.appendChild(avText);
        }
        ring.appendChild(av);
        btn.appendChild(ring);
        const badge = document.createElement('span');
        badge.className = 'type-badge';
        badge.textContent = acc.type === 'chat' ? '💬' : '🤖';
        btn.appendChild(badge);
        if (unread > 0) {
            const ub = document.createElement('span');
            ub.className = 'unread';
            ub.textContent = unread > 99 ? '99+' : String(unread);
            ub.title = '未读消息 ' + unread + ' 条';
            btn.appendChild(ub);
        }
        const pendingAlert = pendingAlertForAccount(acc.id);
        if (pendingAlert) {
            const ab = document.createElement('span');
            ab.className = 'acct-alert' + (pendingAlert.mention && pendingAlert.dm ? ' both' : (pendingAlert.dm ? ' dm' : ' mention'));
            ab.textContent = pendingAlert.mention && pendingAlert.dm ? '@私' : (pendingAlert.dm ? '私' : '@');
            const alertBits = [];
            if (pendingAlert.mention) alertBits.push('有人@你');
            if (pendingAlert.dm) alertBits.push('有新私聊');
            ab.title = alertBits.join(' / ');
            btn.title += ' · ' + alertBits.join(' / ');
            btn.appendChild(ab);
        }
        btn.onclick = () => {
            if (Date.now() - (S.acctDragAt || 0) < 300) return;
            if (Date.now() - (S.acctLongPressAt || 0) < 700) return;
            if (acc.id === S.accountId) { if (isNarrowChatBar()) markMobileAccountEntered(); replayAcctPop(btn); return; }
            S._acctPopId = acc.id;
            markMobileAccountEntered();
            switchAccount(acc.id);
        };
        // 手机端长按头像打开状态菜单（桌面端沿用右键）
        let acctPress = null;
        let acctLongFiredAt = 0;
        const cancelAcctPress = () => {
            if (acctPress && acctPress.timer) clearTimeout(acctPress.timer);
            acctPress = null;
        };
        const markLongPress = () => {
            const now = Date.now();
            acctLongFiredAt = now;
            S.acctLongPressAt = now;
        };
        const openAcctMenuAt = (x, y) => {
            markLongPress();
            openAccountMenu({ clientX: x, clientY: y }, acc);
        };
        btn.addEventListener('touchstart', (ev) => {
            cancelAcctPress();
            acctLongFiredAt = 0;
            if (!isNarrowChatBar() || !ev.touches || ev.touches.length !== 1) return;
            const t = ev.touches[0];
            if (!t) return;
            acctPress = {
                x: t.clientX, y: t.clientY,
                timer: setTimeout(() => {
                    const p = acctPress;
                    acctPress = null;
                    if (p) openAcctMenuAt(p.x, p.y);
                }, 520)
            };
        }, { passive: true });
        btn.addEventListener('touchmove', (ev) => {
            if (!acctPress || !ev.touches || !ev.touches[0]) return;
            const t = ev.touches[0];
            if (Math.hypot(t.clientX - acctPress.x, t.clientY - acctPress.y) > 12) cancelAcctPress();
        }, { passive: true });
        const endAcctPress = () => {
            cancelAcctPress();
            // 长按菜单已打开：抬起/取消时刷新抑制时间，避免随后合成的 click 切账号
            if (acctLongFiredAt && Date.now() - acctLongFiredAt < 2000) markLongPress();
        };
        btn.addEventListener('touchend', endAcctPress, { passive: true });
        btn.addEventListener('touchcancel', endAcctPress, { passive: true });
        btn.oncontextmenu = (ev) => {
            ev.preventDefault();
            cancelAcctPress();
            if (Date.now() - (S.acctLongPressAt || 0) < 900) return;
            openAccountMenu(ev, acc);
        };
        bindAccountDrag(btn, box);
        box.appendChild(btn);
        if (isActive && popId && acc.id === popId) {
            btn.classList.add('just-selected');
            setTimeout(() => { try { btn.classList.remove('just-selected'); } catch { /* 忽略 */ } }, 720);
        }
    }
}
function closeCtxMenu() {
    const m = $('ctxMenu');
    if (m) { m.style.display = 'none'; m.innerHTML = ''; }
}
function openCtxMenu(x, y, items) {
    const m = $('ctxMenu');
    if (!m) return;
    m.innerHTML = '';
    for (const it of items) {
        if (it.sep) { const s = document.createElement('div'); s.className = 'ctx-sep'; m.appendChild(s); continue; }
        if (it.head) { const h = document.createElement('div'); h.className = 'ctx-head'; h.textContent = it.head; m.appendChild(h); continue; }
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = it.label;
        if (it.cls) b.className = it.cls;
        b.onclick = () => { closeCtxMenu(); try { it.onClick && it.onClick(); } catch (e) { toast(e.message); } };
        m.appendChild(b);
    }
    m.style.display = 'flex';
    m.style.left = '0px';
    m.style.top = '0px';
    const mw = Number(m.offsetWidth) || 180;
    const mh = Number(m.offsetHeight) || Math.min(300, 44 * items.length + 20);
    const vw = Number(window.innerWidth) || 1024;
    const vh = Number(window.innerHeight) || 768;
    const left = Math.max(4, Math.min(Number(x) || 0, vw - mw - 8));
    const top = Math.max(4, Math.min(Number(y) || 0, vh - mh - 8));
    m.style.left = Math.round(left) + 'px';
    m.style.top = Math.round(top) + 'px';
}
function openAccountMenu(ev, acc) {
    const items = [];
    const curMode = normMode(acc.mode);
    const soundOn = acc.soundEffects !== false;
    items.push({ head: (acc.label || acc.name || acc.id) });
    for (const mode of MODE_ORDER) {
        items.push({
            label: (curMode === mode ? '● ' : '○ ') + MODE_DESC[mode],
            cls: curMode === mode ? 'current' : '',
            onClick: () => setAccountMode(acc.id, mode)
        });
    }
    items.push({ sep: true });
    items.push({ label: '🎨 修改头像配色', onClick: () => openAvatarPaletteModal(acc) });
    items.push({ label: '🎨 修改背景', onClick: () => openBackgroundModal(acc) });
    items.push({ label: (soundOn ? '🔔 提示音：开（点击关闭）' : '🔕 提示音：关（点击开启）'), cls: soundOn ? 'current' : '', onClick: () => toggleAccountSound(acc) });
    items.push({ label: '✏️ 重命名', onClick: () => renameAccount(acc) });
    items.push({ label: '⚙ 打开配置', onClick: () => { if (S.accountId !== acc.id) switchAccount(acc.id).then(() => openConfig()); else openConfig(); } });
    items.push({ sep: true });
    items.push({ label: '🗑 删除账号', cls: 'danger', onClick: () => removeAccount(acc) });
    const x = ev && Number.isFinite(Number(ev.clientX)) ? Number(ev.clientX) : 12;
    const y = ev && Number.isFinite(Number(ev.clientY)) ? Number(ev.clientY) : 60;
    openCtxMenu(x, y, items);
}
/** 单个账号的消息提示音开关（写入该账号配置；全局总开关在配置抽屉「全局设置 → 音效」） */
async function toggleAccountSound(acc) {
    if (!acc || !acc.id) return;
    const enabled = acc.soundEffects === false;   // 当前关闭 → 点击开启；当前开启 → 点击关闭
    try {
        const r = await post('/api/accounts', { action: 'sound', id: acc.id, enabled });
        if (!r || !r.ok) { toast('保存账号提示音开关失败：' + ((r && r.error) || '未知错误')); return; }
        if (Array.isArray(r.accounts)) applyAccounts(r.accounts);
        if (S.state && S.state.id === acc.id) S.state.soundEffects = enabled;
        toast('账号「' + (accountLabelOf(acc) || acc.id) + '」提示音已' + (enabled ? '开启' : '关闭'));
        if (enabled && soundFxEnabled()) playSfx('bubble', 1, true);
    } catch (e) {
        toast('保存账号提示音开关失败：' + ((e && e.message) || e));
    }
}
/** 修改头像配色（账号级保存；色系选择器 + 50 组预设网格，点卡片即预览，保存后应用到左侧头像） */
function openAvatarPaletteModal(acc) {
    if (!acc) return;
    const api = window.AvatarPalettes;
    if (!api) { toast('头像配色数据未加载'); return; }
    const labelText = accountLabelOf(acc) || acc.id || '账号';
    const first = Array.from(labelText)[0] || '?';
    const saved = api.resolveAvatarPalette(acc.avatarPalette);
    let selectedId = saved ? saved.id : api.DEFAULT_AVATAR_PALETTE_ID;
    let currentHue = 'all';

    const body = document.createElement('div');
    body.className = 'av-picker';
    body.innerHTML =
        '<div class="av-picker-top">' +
            '<span id="avPalettePreview" class="av-picker-preview"></span>' +
            '<div class="av-picker-info">' +
                '<div class="av-picker-name" id="avPaletteName"></div>' +
                '<div class="av-picker-sub" id="avPaletteSub"></div>' +
                '<div class="av-picker-hint">账号「' + esc(labelText) + '」左侧头像配色（仅影响面板左侧头像；各账号独立保存）</div>' +
            '</div>' +
        '</div>' +
        '<div class="av-picker-toolbar">' +
            '<div class="hue-selector" id="avHueSelector">' +
                '<button type="button" class="hue-selector-trigger" id="avHueTrigger" aria-haspopup="listbox" aria-expanded="false">' +
                    '<span class="dot" id="avHueDot"></span>' +
                    '<span class="name" id="avHueName"></span>' +
                    '<span class="count" id="avHueCount"></span>' +
                    '<span class="arrow">▾</span>' +
                '</button>' +
                '<div class="hue-selector-menu" id="avHueMenu" role="listbox"></div>' +
            '</div>' +
            '<span class="av-picker-stat" id="avPaletteStat"></span>' +
        '</div>' +
        '<div class="palette-grid" id="avPaletteGrid"></div>' +
        '<div class="av-picker-actions">' +
            '<button type="button" id="avPaletteReset">恢复默认配色</button>' +
            '<span><button type="button" id="avPaletteCancel">取消</button> <button type="button" class="primary" id="avPaletteSave">💾 保存配色</button></span>' +
        '</div>';
    openFormModal('🎨 修改头像配色 · ' + labelText, body);

    const picker = body.querySelector('#avHueSelector');
    const trigger = body.querySelector('#avHueTrigger');
    const hueDot = body.querySelector('#avHueDot');
    const hueName = body.querySelector('#avHueName');
    const hueCount = body.querySelector('#avHueCount');
    const menu = body.querySelector('#avHueMenu');
    const grid = body.querySelector('#avPaletteGrid');
    const stat = body.querySelector('#avPaletteStat');
    const preview = body.querySelector('#avPalettePreview');
    const nameEl = body.querySelector('#avPaletteName');
    const subEl = body.querySelector('#avPaletteSub');
    preview.textContent = first;

    const setMenuOpen = (open) => {
        picker.classList.toggle('open', !!open);
        trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    };

    const renderMenu = () => {
        menu.innerHTML = api.HUE_ORDER.map(hue => {
            const meta = api.HUE_META[hue];
            const list = api.palettesByHue(hue);
            const swatches = list.slice(0, 3).map(() => '<span class="swatch"></span>').join('');
            return '<button type="button" class="hue-menu-item' + (hue === currentHue ? ' selected' : '') + '" data-hue="' + esc(hue) + '" role="option">' +
                '<span class="dot"></span>' +
                '<span class="name">' + esc(meta.name) + '</span>' +
                '<span class="swatches">' + swatches + '</span>' +
                '<span class="count">' + list.length + '</span>' +
            '</button>';
        }).join('');
        for (const item of menu.querySelectorAll('.hue-menu-item')) {
            const hue = item.dataset.hue;
            item.querySelector('.dot').style.setProperty('--hue-color', api.HUE_META[hue].color);
            const list = api.palettesByHue(hue).slice(0, 3);
            item.querySelectorAll('.swatch').forEach((node, i) => {
                node.style.setProperty('--swatch-bg', api.avatarPaletteGradient(list[i]));
            });
        }
    };

    const updateTrigger = () => {
        const meta = api.HUE_META[currentHue];
        hueDot.style.setProperty('--hue-color', meta.color);
        hueName.textContent = meta.name;
        hueCount.textContent = String(api.palettesByHue(currentHue).length);
    };

    const renderGrid = () => {
        const list = api.palettesByHue(currentHue);
        const sorted = [...list].sort((a, b) => {
            if (a.mode !== b.mode) return a.mode === 'dark' ? -1 : 1;
            return a.name.localeCompare(b.name, 'zh');
        });
        stat.textContent = '共 ' + sorted.length + ' 组';
        grid.innerHTML = sorted.map(p =>
            '<button type="button" class="palette-card' + (p.id === selectedId ? ' selected' : '') + '" data-id="' + esc(p.id) + '">' +
                '<span class="palette-preview">A</span>' +
                '<span class="palette-meta">' +
                    '<span class="name">' + esc(p.name) + '</span>' +
                    '<span class="mode-dot ' + p.mode + '" title="' + (p.mode === 'dark' ? '暗底亮字' : '亮底偏白字') + '"></span>' +
                '</span>' +
            '</button>'
        ).join('');
        for (const card of grid.querySelectorAll('.palette-card')) {
            const p = api.resolveAvatarPalette(card.dataset.id);
            if (!p) continue;
            const pv = card.querySelector('.palette-preview');
            pv.style.setProperty('--palette-bg', api.avatarPaletteGradient(p));
            pv.style.setProperty('--palette-text', p.text);
        }
    };

    const updatePreview = (palette) => {
        selectedId = palette.id;
        preview.style.setProperty('--palette-bg', api.avatarPaletteGradient(palette));
        preview.style.setProperty('--palette-text', palette.text);
        preview.style.textShadow = avatarShadowFor(palette.text);
        nameEl.textContent = palette.name + ' · ' + palette.id;
        subEl.textContent = palette.mode === 'dark' ? '暗底亮字' : '亮底偏白字';
        for (const card of grid.querySelectorAll('.palette-card')) {
            card.classList.toggle('selected', card.dataset.id === palette.id);
        }
    };

    const switchHue = (hue) => {
        currentHue = hue;
        renderMenu();
        updateTrigger();
        renderGrid();
        const list = api.palettesByHue(hue);
        if (list.length > 0) updatePreview(list[0]);
    };

    trigger.addEventListener('click', ev => {
        ev.stopPropagation();
        setMenuOpen(!picker.classList.contains('open'));
    });
    menu.addEventListener('click', ev => {
        const item = ev.target.closest ? ev.target.closest('.hue-menu-item') : null;
        if (!item) return;
        switchHue(item.dataset.hue);
        setMenuOpen(false);
    });
    grid.addEventListener('click', ev => {
        const card = ev.target.closest ? ev.target.closest('.palette-card') : null;
        if (!card) return;
        const palette = api.resolveAvatarPalette(card.dataset.id);
        if (palette) updatePreview(palette);
    });
    const onOutsideClick = (ev) => {
        if (!picker.contains(ev.target)) setMenuOpen(false);
    };
    const modalMask = $('modalMask');
    if (modalMask) modalMask.addEventListener('click', onOutsideClick);
    S.modalCleanup = () => { if (modalMask) modalMask.removeEventListener('click', onOutsideClick); };

    body.querySelector('#avPaletteReset').onclick = () => {
        currentHue = 'all';
        renderMenu();
        updateTrigger();
        renderGrid();
        updatePreview(api.resolveAvatarPalette(api.DEFAULT_AVATAR_PALETTE_ID));
    };
    body.querySelector('#avPaletteCancel').onclick = closeModal;
    body.querySelector('#avPaletteSave').onclick = async () => {
        const btn = body.querySelector('#avPaletteSave');
        btn.disabled = true; btn.textContent = '保存中…';
        const r = await post('/api/accounts', { action: 'avatar', id: acc.id, paletteId: selectedId });
        btn.disabled = false; btn.textContent = '💾 保存配色';
        if (!r || !r.ok) { toast('保存头像配色失败：' + ((r && r.error) || '')); return; }
        const chosen = api.resolveAvatarPalette(selectedId);
        closeModal();
        if (Array.isArray(r.accounts)) applyAccounts(r.accounts); else await loadAccounts();
        toast('已保存头像配色：' + (chosen ? chosen.name : selectedId));
    };

    renderMenu();
    updateTrigger();
    renderGrid();
    updatePreview(saved || api.resolveAvatarPalette(api.DEFAULT_AVATAR_PALETTE_ID));
}
/** 修改背景：模式1 颜色背景 + 模式2 右下角账号名文字（可叠加，账号级保存） */
function openBackgroundModal(acc) {
    if (!acc) return;
    const cur = normalizeBg(acc.background, null);
    const labelText = accountLabelOf(acc) || acc.id || '账号';
    const startTextColor = cur.textColor || watermarkColor(cur.colorOn ? cur.color : themeBgHex());
    const body = document.createElement('div');
    body.innerHTML =
        '<div class="hint" style="margin-bottom:8px">账号「' + esc(labelText) + '」的聊天区背景（仅影响聊天区，不改变整体皮肤；各账号独立保存）。模式 1 与模式 2 可以同时开启。</div>' +
        '<div class="bg-modes">' +
            '<label class="bg-mode"><input type="checkbox" id="bgColorOn"' + (cur.colorOn ? ' checked' : '') + '><span><b>模式 1 · 背景颜色</b><small>用下方所选颜色作为聊天区背景</small></span></label>' +
            '<label class="bg-mode"><input type="checkbox" id="bgTextOn"' + (cur.textOn ? ' checked' : '') + '><span><b>模式 2 · 账号名文字</b><small>在聊天区右下角 1/4 区域显示当前账号名（可自定义颜色 / 透明度 / 大小）</small></span></label>' +
        '</div>' +
        '<div class="field" style="margin-top:10px"><label>模式 1 · 背景颜色</label>' +
            '<div class="row-inline bg-color-row"><input type="color" id="bgColor" value="' + esc(cur.color) + '"><input type="text" id="bgColorHex" value="' + esc(cur.color) + '" maxlength="7" placeholder="#14121a"></div>' +
        '</div>' +
        '<div class="field" style="margin-top:10px" id="bgTextOpts"><label>模式 2 · 文字设置</label>' +
            '<div class="row-inline bg-color-row" style="margin-bottom:8px"><span class="hint" style="min-width:64px">文字颜色</span>' +
                '<input type="color" id="bgTextColor" value="' + esc(startTextColor) + '"><input type="text" id="bgTextColorHex" value="' + esc(startTextColor) + '" maxlength="7" placeholder="#14121a">' +
                '<button type="button" id="bgTextAuto" title="按背景自动计算：比背景稍暗但可见">自动</button></div>' +
            '<div class="row-inline bg-color-row" style="margin-bottom:8px"><span class="hint" style="min-width:64px">透明度</span>' +
                '<input type="range" id="bgTextOpacity" min="0" max="100" step="1" value="' + Math.round(cur.textOpacity * 100) + '" style="flex:1"><span id="bgTextOpacityVal" class="hint" style="min-width:42px;text-align:right">' + Math.round(cur.textOpacity * 100) + '%</span></div>' +
            '<div class="row-inline bg-color-row"><span class="hint" style="min-width:64px">大小</span>' +
                '<input type="range" id="bgTextSize" min="8" max="160" step="1" value="' + cur.textSize + '" style="flex:1"><span id="bgTextSizeVal" class="hint" style="min-width:42px;text-align:right">' + cur.textSize + 'px</span></div>' +
        '</div>' +
        '<div class="bg-preview" id="bgPreview"><div class="bg-preview-fx" id="bgPreviewFx"></div><span class="bg-preview-label">背景预览</span></div>' +
        '<div class="row-inline" style="margin-top:12px; justify-content:flex-end"><button type="button" id="bgCancel">取消</button><button type="button" class="primary" id="bgSave">💾 保存背景</button></div>';
    openFormModal('🎨 修改背景 · ' + labelText, body);
    const colorOn = body.querySelector('#bgColorOn'), textOn = body.querySelector('#bgTextOn');
    const colorInp = body.querySelector('#bgColor'), hexInp = body.querySelector('#bgColorHex');
    const textColorInp = body.querySelector('#bgTextColor'), textHexInp = body.querySelector('#bgTextColorHex');
    const opacityInp = body.querySelector('#bgTextOpacity'), sizeInp = body.querySelector('#bgTextSize');
    const opacityVal = body.querySelector('#bgTextOpacityVal'), sizeVal = body.querySelector('#bgTextSizeVal');
    const preview = body.querySelector('#bgPreview'), fx = body.querySelector('#bgPreviewFx');
    let manualTextColor = cur.textColor || '';   // 空 = 自动
    const currentBgColor = () => pickHex(hexInp.value, cur.color);
    const currentTextColor = () => manualTextColor || watermarkColor(colorOn.checked ? currentBgColor() : themeBgHex());
    const syncTextInputs = () => {
        const tc = currentTextColor();
        if (textColorInp.value !== tc) textColorInp.value = tc;
        if (textHexInp.value !== tc) textHexInp.value = tc;
    };
    const paintPreview = () => {
        const col = currentBgColor();
        const on1 = colorOn.checked, on2 = textOn.checked;
        preview.classList.toggle('is-text', on2);
        preview.classList.toggle('is-color', on1);
        preview.style.background = on1 ? col : 'var(--panel-2)';
        const pct = Math.max(0, Math.min(100, Number(opacityInp.value) || 0));
        const size = Math.max(8, Math.min(160, Number(sizeInp.value) || 42));
        opacityVal.textContent = pct + '%';
        sizeVal.textContent = size + 'px';
        fx.textContent = on2 ? labelText : '';
        fx.style.color = on2 ? currentTextColor() : '';
        fx.style.opacity = String(pct / 100);
        fx.style.fontSize = Math.max(8, Math.round(size * 0.5)) + 'px';
    };
    colorInp.oninput = () => { hexInp.value = colorInp.value; syncTextInputs(); paintPreview(); };
    hexInp.oninput = () => {
        let s = hexInp.value.trim();
        if (s && s[0] !== '#') s = '#' + s;
        if (/^#[0-9a-fA-F]{6}$/.test(s)) { colorInp.value = s.toLowerCase(); syncTextInputs(); paintPreview(); }
    };
    textColorInp.oninput = () => { manualTextColor = textColorInp.value.toLowerCase(); textHexInp.value = manualTextColor; paintPreview(); };
    textHexInp.oninput = () => {
        let s = textHexInp.value.trim();
        if (s && s[0] !== '#') s = '#' + s;
        if (/^#[0-9a-fA-F]{6}$/.test(s)) { manualTextColor = s.toLowerCase(); textColorInp.value = manualTextColor; paintPreview(); }
    };
    body.querySelector('#bgTextAuto').onclick = () => { manualTextColor = ''; syncTextInputs(); paintPreview(); };
    colorOn.onchange = () => { if (!manualTextColor) syncTextInputs(); paintPreview(); };
    textOn.onchange = () => { if (!manualTextColor) syncTextInputs(); paintPreview(); };
    opacityInp.oninput = paintPreview;
    sizeInp.oninput = paintPreview;
    body.querySelector('#bgCancel').onclick = closeModal;
    body.querySelector('#bgSave').onclick = async () => {
        const bg = normalizeBg({
            colorOn: colorOn.checked,
            color: currentBgColor(),
            textOn: textOn.checked,
            textColor: manualTextColor,
            textOpacity: Math.max(0, Math.min(1, (Number(opacityInp.value) || 0) / 100)),
            textSize: Math.max(8, Math.min(160, Number(sizeInp.value) || 42))
        }, null);
        const btn = body.querySelector('#bgSave');
        btn.disabled = true; btn.textContent = '保存中…';
        const r = await post('/api/accounts', { action: 'background', id: acc.id, background: bg });
        btn.disabled = false; btn.textContent = '💾 保存背景';
        if (!r || !r.ok) { toast('保存背景失败：' + ((r && r.error) || '')); return; }
        closeModal();
        if (Array.isArray(r.accounts)) applyAccounts(r.accounts); else await loadAccounts();
        if (acc.id === S.accountId) {
            const a = accountById(acc.id);
            applyChatBackground(r.background || bg, a || acc);
        }
        const on = [];
        if (bg.colorOn) on.push('模式 1 · 颜色');
        if (bg.textOn) on.push('模式 2 · 文字');
        toast('已保存背景：' + (on.length ? on.join(' + ') : '默认背景'));
    };
    syncTextInputs();
    paintPreview();
}
async function setAccountMode(id, mode) {
    mode = normMode(mode);
    const r = await post('/api/accounts', { action: 'mode', id, mode });
    if (!r.ok) { toast('切换状态失败：' + (r.error || '')); return; }
    if (Array.isArray(r.accounts)) applyAccounts(r.accounts);
    toast('账号状态已切换为：' + (MODE_LABEL[mode] || mode));
    if (id === S.accountId) setTimeout(refreshState, 400);
}
async function renameAccount(acc) {
    const cur = acc.label || acc.name || '';
    const label = await uiPrompt('设置账号显示名称（仅面板显示，不影响游戏内用户名）：', cur, { title: '重命名账号', okText: '保存' });
    if (label === null) return;
    const r = await post('/api/accounts', { action: 'label', id: acc.id, label: label.trim() });
    if (!r.ok) { toast('重命名失败：' + (r.error || '')); return; }
    if (Array.isArray(r.accounts)) applyAccounts(r.accounts);
    if (acc.id === S.accountId) refreshState();
    toast('已重命名');
}
async function removeAccount(acc) {
    if (S.accounts.length <= 1) { toast('至少保留一个账号'); return; }
    const name = acc.label || acc.name || acc.id;
    if (!(await uiConfirm('确定删除账号「' + name + '」？\n\n将停止该账号的运行；聊天记录等数据目录会保留在 data/accounts/' + acc.id + '/ 作为备份。', { title: '删除账号', okText: '删除', danger: true }))) return;
    const r = await post('/api/accounts', { action: 'remove', id: acc.id });
    if (!r.ok) { toast('删除失败：' + (r.error || '')); return; }
    if (Array.isArray(r.accounts)) applyAccounts(r.accounts);
    if (S.accountId === acc.id) {
        const next = S.accounts[0];
        if (next) await switchAccount(next.id);
    }
    toast('已删除账号：' + name);
}
function openAddAccountModal() {
    const body = document.createElement('div');
    body.innerHTML =
        '<div class="field"><label>账号类型</label>' +
        '<div class="checks" id="addTypeChecks">' +
        '<label><input type="radio" name="addType" value="chat" checked> 💬 聊天账号（无 AI，保留记录/播报/音乐/封禁）</label>' +
        '<label><input type="radio" name="addType" value="bot"> 🤖 bot账号（AI 对话 / 完整功能）</label>' +
        '</div></div>' +
        '<div class="field" style="margin-top:8px"><label>游戏内用户名（DRRR 用户名，≤10 字符，可稍后在配置里填写）</label><input type="text" id="addName" maxlength="10" placeholder="例如：Kanra"></div>' +
        '<div class="field" style="margin-top:8px"><label>Tripcode（可留空）</label><input type="password" id="addTrip" placeholder="登录 tripcode（可稍后填写）"></div>' +
        '<div class="field" style="margin-top:8px"><label>头像 Icon（DRRR 原生头像）</label>' + buildIconPickerHtml('kanra', { inputId: 'add-icon' }) + '</div>' +
        '<div class="hint" style="margin-top:10px">添加后会立即作为独立账号运行；可在左侧头像右键切换 在线 / 半静默 / 全静默 / 下线，或点 ⚙ 配置账号、API、人设和功能。</div>' +
        '<div class="row-inline" style="margin-top:12px; justify-content:flex-end"><button class="primary" id="addSubmit">添加账号</button></div>';
    openFormModal('➕ 添加账号', body);
    bindIconPickers(body);
    body.querySelector('#addSubmit').onclick = async () => {
        const typeEl = body.querySelector('input[name="addType"]:checked');
        const type = typeEl && typeEl.value === 'bot' ? 'bot' : 'chat';
        const name = body.querySelector('#addName').value.trim();
        const tripcode = body.querySelector('#addTrip').value;
        const iconEl = body.querySelector('#add-icon');
        const icon = (iconEl && iconEl.value) || 'kanra';
        if (name && name.length > 10) { toast('用户名不能超过 10 个字符'); return; }
        const btn = body.querySelector('#addSubmit');
        btn.disabled = true; btn.textContent = '添加中…';
        const r = await post('/api/accounts', {
            action: 'add', type,
            account: { name, tripcode, icon, language: 'zh-CN', device: 'desktop' }
        });
        btn.disabled = false; btn.textContent = '添加账号';
        if (!r.ok) { toast('添加失败：' + (r.error || '')); return; }
        closeModal();
        if (Array.isArray(r.accounts)) applyAccounts(r.accounts);
        else await loadAccounts();
        const newId = r.account && r.account.id;
        if (newId) {
            await switchAccount(newId);
            toast('已添加账号' + (name ? '：' + name : ''));
            setTimeout(openConfig, 300);
        }
    };
}

let loginGateBound = false;
let loginIconId = 'kanra';
let loginBusy = false;

/** 解析登录页第一行输入：名字中含 # 时，后半段既是 TC 输入框的默认值，也兼容直接写「名字#TC」。 */
function parseLoginNameInput(rawName, rawTc) {
    const raw = String(rawName || '').trim();
    const hash = raw.indexOf('#');
    const name = (hash >= 0 ? raw.slice(0, hash) : raw).trim();
    const inlineTc = hash >= 0 ? raw.slice(hash + 1).trim() : '';
    const tc = String(rawTc || '').trim();
    return { name, tripcode: tc || inlineTc };
}

function loginIconLabel(id) {
    if (typeof ICON_OPTIONS === 'undefined' || !Array.isArray(ICON_OPTIONS)) return id || 'kanra';
    const hit = ICON_OPTIONS.find(item => String(item[0]) === String(id));
    return hit ? hit[1] : String(id || 'kanra');
}

function updateLoginAvatarPreview() {
    const api = window.AvatarPalettes;
    const nameEl = $('loginName');
    const preview = $('loginAvatarPreview');
    const nameLabel = $('loginPaletteName');
    if (preview) {
        const avatarUrl = nativeAvatarUrl(loginIconId);
        preview.innerHTML = '';
        preview.classList.toggle('has-native-avatar', !!avatarUrl);
        if (avatarUrl) {
            const img = document.createElement('img');
            img.className = 'login-avatar-img';
            img.src = avatarUrl;
            img.alt = '';
            img.draggable = false;
            preview.appendChild(img);
            preview.style.background = '';
            preview.style.color = '';
        } else {
            const raw = nameEl ? nameEl.value : '';
            const parsed = parseLoginNameInput(raw, $('loginTc') ? $('loginTc').value : '');
            const letter = Array.from(parsed.name || 'D')[0] || 'D';
            preview.textContent = letter.toUpperCase();
            if (api) {
                const palette = api.resolveAvatarPalette(api.DEFAULT_AVATAR_PALETTE_ID);
                if (palette) {
                    preview.style.background = api.avatarPaletteGradient(palette);
                    preview.style.color = palette.text || '#fff';
                }
            }
        }
    }
    if (nameLabel) nameLabel.textContent = '头像 Icon：' + loginIconLabel(loginIconId);
}

function renderLoginIconGrid() {
    const grid = $('loginIconGrid');
    const opts = (typeof ICON_OPTIONS !== 'undefined' && Array.isArray(ICON_OPTIONS)) ? ICON_OPTIONS : [['kanra', 'kanra（橙）']];
    if (!grid) return;
    if (!opts.some(item => String(item[0]) === String(loginIconId))) loginIconId = String(opts[0][0]);
    grid.innerHTML = '';
    for (const [id, label] of opts) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'login-icon-btn' + (String(id) === String(loginIconId) ? ' selected' : '');
        btn.dataset.id = String(id);
        btn.title = String(label);
        btn.setAttribute('role', 'option');
        btn.setAttribute('aria-selected', String(id) === String(loginIconId) ? 'true' : 'false');
        const avatarUrl = nativeAvatarUrl(id);
        if (avatarUrl) {
            const img = document.createElement('img');
            img.className = 'login-icon-img';
            img.src = avatarUrl;
            img.alt = '';
            img.draggable = false;
            btn.appendChild(img);
        } else {
            const fallback = document.createElement('span');
            fallback.className = 'login-icon-img login-icon-fallback';
            fallback.textContent = String(label || id || '?').charAt(0).toUpperCase();
            btn.appendChild(fallback);
        }
        const nameEl = document.createElement('span');
        nameEl.className = 'login-icon-name';
        nameEl.textContent = String(label);
        btn.appendChild(nameEl);
        btn.addEventListener('click', () => {
            loginIconId = String(id);
            for (const item of grid.querySelectorAll('.login-icon-btn')) {
                const on = item.dataset.id === String(loginIconId);
                item.classList.toggle('selected', on);
                item.setAttribute('aria-selected', on ? 'true' : 'false');
            }
            updateLoginAvatarPreview();
        });
        grid.appendChild(btn);
    }
    updateLoginAvatarPreview();
}

function bindLoginGate() {
    if (loginGateBound) return;
    loginGateBound = true;
    const form = $('loginForm');
    const nameEl = $('loginName');
    const tcRow = $('loginTcRow');
    const tcEl = $('loginTc');
    const toggle = $('loginSettingsToggle');
    const panel = $('loginSettingsPanel');
    if (nameEl) {
        nameEl.addEventListener('input', () => {
            const showTc = nameEl.value.includes('#');
            if (tcRow) tcRow.hidden = !showTc;
            updateLoginAvatarPreview();
        });
        nameEl.addEventListener('keydown', ev => {
            if (ev.key === 'Enter') { ev.preventDefault(); if (form) form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true })); }
        });
    }
    if (toggle && panel) {
        toggle.addEventListener('click', () => {
            const open = panel.hidden;
            panel.hidden = !open;
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            toggle.textContent = open ? '⚙ 设置 · 收起头像 Icon' : '⚙ 设置 · 选择头像 Icon';
        });
    }
    if (form) {
        form.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            if (loginBusy) return;
            const { name, tripcode } = parseLoginNameInput(nameEl ? nameEl.value : '', tcEl ? tcEl.value : '');
            if (!name) { toast('请输入名字'); if (nameEl) nameEl.focus(); return; }
            if (name.length > 10) { toast('名字不能超过 10 个字符'); if (nameEl) nameEl.focus(); return; }
            loginBusy = true;
            const submit = $('loginSubmit');
            if (submit) { submit.disabled = true; submit.textContent = '创建中…'; }
            try {
                const r = await post('/api/accounts', {
                    action: 'add', type: 'chat',
                    account: { name, tripcode, icon: loginIconId || 'kanra', language: 'zh-CN', device: 'desktop' }
                });
                if (!r || !r.ok) { toast('创建账号失败：' + ((r && r.error) || '未知错误')); return; }
                if (Array.isArray(r.accounts)) applyAccounts(r.accounts); else await loadAccounts();
                const newId = (r.account && r.account.id) || (S.accounts[0] && S.accounts[0].id);
                hideLoginGate();
                S.railFirstEntry = false;
                if (newId) {
                    connectSoundStream();
                    await switchAccount(newId);
                    toast('欢迎你，' + name);
                }
            } catch (e) {
                toast('创建账号失败：' + ((e && e.message) || e));
            } finally {
                loginBusy = false;
                if (submit) { submit.disabled = false; submit.textContent = '进入 Denpara'; }
            }
        });
    }
}

function showLoginGate() {
    const gate = $('loginGate');
    if (!gate) return;
    bindLoginGate();
    renderLoginIconGrid();
    gate.hidden = false;
    document.body.classList.add('login-gate-open');
    const nameEl = $('loginName');
    if (nameEl) { try { nameEl.focus(); } catch { /* 忽略 */ } }
}

function hideLoginGate() {
    const gate = $('loginGate');
    if (gate) gate.hidden = true;
    document.body.classList.remove('login-gate-open');
}

async function switchAccount(id) {
    if (!id) return;
    if (id === S.accountId && S.es) return;
    closeCtxMenu();
    S.pendingSwitchUnread = 0;
    // 展开的配置栏在切换账号时缩回，避免把上一个账号的配置误存到新账号
    const dr = $('drawer');
    if (dr) dr.classList.remove('open');
    cfgDrawerAccountId = null;
    if (id !== S.accountId) {
        saveChatScrollPosition(S.accountId);
        flushPendingListsAutoSaves();
        flushPendingBotAutoSaves();
        S._acctPopId = id;
        // markAccountRead 会立刻清掉头像未读角标：先记下该账号离开期间累计的未读数，
        // 等历史加载完、若恢复到旧阅读位置（不贴底），用它点亮右下角的新消息气泡。
        const target = accountById(id);
        S.pendingSwitchUnread = Math.min(999, Math.max(0, Math.floor(Number(target && target.unread) || 0)));
    }
    S.accountId = id;
    try { localStorage.setItem(CURRENT_ACCOUNT_KEY, id); } catch { /* 忽略 */ }
    if (isNarrowChatBar()) markMobileAccountEntered();
    clearAccountAlertPending(id, { silent: true });
    renderAccounts();
    applyChatBgForCurrentAccount();
    markAccountRead(id);
    notifyWatchIconContext();
    connectStream(id);
}
function updateDmChip() {
    const chip = $('dmChip'), txt = $('dmChipText');
    if (!chip) return;
    if (S.dmTarget && S.dmTarget.name) {
        if (txt) txt.textContent = '私聊@' + S.dmTarget.name;
        chip.style.display = 'inline-flex';
        chip.title = '正在私聊 @' + S.dmTarget.name + '（仅显示标识，不会把胶囊文字发出）；点 × 退出私聊';
    } else {
        chip.style.display = 'none';
        if (txt) txt.textContent = '';
    }
}
function clearDmTarget() {
    S.dmTarget = null;
    updateDmChip();
}
function enterDm(name, id) {
    const nm = String(name || '').trim();
    if (!nm) return;
    S.dmTarget = { id: String(id || ''), name: nm };
    updateDmChip();
    const inp = $('msgInput');
    if (inp) { try { inp.focus(); } catch { /* 忽略 */ } }
    toast('已进入私聊：@' + nm + '（发送的消息会带私聊标识）');
}
function insertMention(name) {
    const nm = String(name || '').trim();
    const inp = $('msgInput');
    if (!nm || !inp) return;
    const token = '@' + nm + ' ';
    const start = typeof inp.selectionStart === 'number' ? inp.selectionStart : inp.value.length;
    const end = typeof inp.selectionEnd === 'number' ? inp.selectionEnd : inp.value.length;
    const before = inp.value.slice(0, start);
    const after = inp.value.slice(end);
    const sep = before && !/\s$/.test(before) ? ' ' : '';
    const add = sep + token;
    inp.value = before + add + after;
    const pos = (before + add).length;
    try { inp.focus(); inp.setSelectionRange(pos, pos); } catch { inp.focus(); }
    autoGrowComposer();
    hideMentionPopup();
}

// ---------------- 聊天引用（双击消息 / 复制自动加 >） ----------------
/** 全局引用开关；旧配置没有该字段时按开启处理。 */
function chatQuoteEnabled() {
    return !(S.state && S.state.client && S.state.client.chatQuote === false);
}
/**
 * 把一段原文整理成 DRRR Markdown 引用：
 *  - 每行（包括原消息内部的空行）都以 > 开头，多行引用才不会在中间断掉；
 *  - 末尾自动加一个换行，光标停在下一行可直接回复；
 *  - 空白内容不加多余的引用。
 */
function formatQuoteLines(text, trailingNewline) {
    const raw = String(text == null ? '' : text).replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '');
    if (!raw.trim()) return '';
    const quoted = raw.split('\n').map(line => line ? ('> ' + line) : '>').join('\n');
    return trailingNewline ? quoted + '\n' : quoted;
}
/** 在输入框当前光标/选区处插入引用块（不覆盖已有草稿），自动换好行并聚焦，可立即输入回复。 */
function insertQuoteIntoComposer(text) {
    if (!chatQuoteEnabled()) return false;
    const inp = $('msgInput');
    const block = formatQuoteLines(text, true);
    if (!inp || !block) return false;
    const val = String(inp.value || '');
    const start = typeof inp.selectionStart === 'number' ? inp.selectionStart : val.length;
    const end = typeof inp.selectionEnd === 'number' ? inp.selectionEnd : val.length;
    const before = val.slice(0, start);
    const after = val.slice(end);
    // 引用符号必须位于行首；如果光标前已有未换行的草稿，先补一个换行。
    const lead = before && !before.endsWith('\n') ? '\n' : '';
    let tail = after;
    // 引用块自身已以 \n 结束；若光标后的草稿也刚好以换行开头，只保留一个换行。
    if (tail.startsWith('\n')) tail = tail.slice(1);
    inp.value = before + lead + block + tail;
    const pos = (before + lead + block).length;
    try { inp.focus(); inp.setSelectionRange(pos, pos); } catch { /* 忽略 */ }
    resetMsgHistory();
    hideMentionPopup();
    autoGrowComposer();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => autoGrowComposer());
    return true;
}
/** 双击消息气泡：引用该条消息并停在引用后的新行；私聊消息会保持回复到原私聊对象，避免误发到公开房间。 */
function quoteTalkFromBubble(talk, text) {
    if (!chatQuoteEnabled() || !talk) return false;
    if (talk.type !== 'message' && talk.type !== 'me') return false;
    if (!String(text == null ? '' : text).trim()) return false;
    const dm = !!(talk.secret || talk.to || talk.toName);
    if (dm) {
        const dmToLabel = talk.toName || talkNameOf(talk.to) || (typeof talk.to === 'string' ? talk.to : '') || '';
        const targetName = talk.self ? dmToLabel : String((talk.from && talk.from.name) || '');
        let targetId = '';
        if (talk.self) {
            if (talk.to && typeof talk.to === 'object') targetId = talk.to.id || '';
            else if (talk.toUser && talk.toUser.id) targetId = talk.toUser.id;
            else if (/^[a-f0-9]{32}$/i.test(String(talk.to || ''))) targetId = String(talk.to);
        } else {
            targetId = (talk.from && talk.from.id) || '';
        }
        if (targetName) {
            S.dmTarget = { id: String(targetId || ''), name: targetName };
            updateDmChip();
        }
    } else if (S.dmTarget) {
        // 引用公开消息时自动退出私聊，防止回复误发给私聊对象。
        clearDmTarget();
    }
    const ok = insertQuoteIntoComposer(text);
    if (ok) toast('已引用并换行，可直接输入回复');
    return ok;
}
/** 复制消息气泡内选中的文字时，自动转成 DRRR 引用格式（仅开启引用且选区在同一气泡内）。 */
function handleChatQuoteCopy(ev) {
    if (!chatQuoteEnabled()) return;
    const sel = window.getSelection ? window.getSelection() : null;
    if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    let node = range.commonAncestorContainer;
    const el = node && node.nodeType === 1 ? node : (node && node.parentElement);
    const bubble = el && el.closest ? el.closest('.bubble.x') : null;
    if (!bubble) return;
    const text = sel.toString();
    const quoted = formatQuoteLines(text, true);
    if (!quoted || !ev.clipboardData) return;
    try {
        ev.clipboardData.setData('text/plain', quoted);
        ev.preventDefault();
    } catch { /* 剪贴板不可用时退回浏览器默认复制 */ }
}

// ---------------- 聊天栏 @ 提及候选栏 ----------------
// 在输入框里打 @ 时列出当前房间成员（排除自己）；点选/Enter/Tab 插入 “@名字 ”（带尾随空格），
// 发送时后端还会按正文里的 @名字 自动带上 DRRR 的 mention 成员 id，让 @ 真正生效。
const mentionState = { open: false, items: [], index: 0, start: 0, end: 0, query: '', sig: '' };

function hideMentionPopup() {
    const pop = $('mentionPopup');
    if (pop) { pop.style.display = 'none'; pop.innerHTML = ''; }
    mentionState.open = false;
    mentionState.items = [];
    mentionState.index = 0;
    mentionState.sig = '';
}

/** 光标前是否正处在一个 @查询 里；返回 @ 的位置、光标位置和查询词 */
function mentionQueryAtCaret() {
    const inp = $('msgInput');
    if (!inp) return null;
    if (typeof inp.selectionStart !== 'number' || inp.selectionStart !== inp.selectionEnd) return null;
    const pos = inp.selectionStart;
    const before = inp.value.slice(0, pos);
    const at = before.lastIndexOf('@');
    if (at < 0) return null;
    const prev = at > 0 ? before.charAt(at - 1) : '';
    if (prev && /[A-Za-z0-9_.\-]/.test(prev)) return null;   // 邮箱 / 链接里的 @ 不触发
    const query = before.slice(at + 1);
    if (/[\s\r\n]/.test(query)) return null;
    if (query.length > 32) return null;
    return { start: at, end: pos, query };
}

function mentionMembers(query) {
    const st = S.state;
    const users = (st && st.room && Array.isArray(st.room.users)) ? st.room.users : [];
    const myId = String((st && st.profile && st.profile.id) || '');
    const myName = String((st && st.profile && st.profile.name) || '');
    const q = String(query || '').toLowerCase();
    const seen = new Set();
    const list = [];
    for (const u of users) {
        if (!u || !u.name) continue;
        const id = String(u.id || '');
        const name = String(u.name).trim();
        if (!name) continue;
        if (myId && id === myId) continue;                       // 不列出自己
        if (!id && myName && name === myName) continue;
        if (seen.has(id || ('n:' + name))) continue;
        seen.add(id || ('n:' + name));
        const hit = !q || name.toLowerCase().includes(q)
            || String(u.tripcode || '').toLowerCase().includes(q)
            || id.toLowerCase().includes(q);
        if (!hit) continue;
        list.push({ id, name, tripcode: String(u.tripcode || ''), color: String(u.color || ''), prefix: name.toLowerCase().startsWith(q) });
    }
    list.sort((a, b) => (Number(b.prefix) - Number(a.prefix)));
    return list.slice(0, 30);
}

function positionMentionPopup() {
    const pop = $('mentionPopup'), inp = $('msgInput');
    if (!pop || !inp || pop.style.display === 'none') return;
    const r = inp.getBoundingClientRect();
    const gap = 6, pad = 8, maxH = 260;
    const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
    // 候选栏保持紧凑（不随宽屏输入框拉满），窄屏时随输入框/视口收缩
    const width = Math.min(Math.max(236, Math.min(r.width, 380)), Math.max(160, vw - pad * 2));
    const h = Math.min(pop.scrollHeight || 44, maxH);
    let left = r.left;
    if (left + width > vw - pad) left = vw - pad - width;
    if (left < pad) left = pad;
    let top = r.top - h - gap;
    if (top < pad) top = r.bottom + gap;   // 上方放不下就放到输入框下面
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
    pop.style.width = Math.round(width) + 'px';
    pop.style.maxHeight = maxH + 'px';
}

function paintMentionActive() {
    const pop = $('mentionPopup');
    if (!pop) return;
    pop.querySelectorAll('.mention-item').forEach((el, i) => {
        const on = i === mentionState.index;
        el.classList.toggle('active', on);
        el.setAttribute('aria-selected', on ? 'true' : 'false');
        if (on && el.scrollIntoView) { try { el.scrollIntoView({ block: 'nearest' }); } catch { /* 忽略 */ } }
    });
}

function updateMentionPopup() {
    const pop = $('mentionPopup');
    const inp = $('msgInput');
    if (!pop || !inp) return;
    const ctx = mentionQueryAtCaret();
    if (!ctx) { if (mentionState.open) hideMentionPopup(); else if (pop.style.display !== 'none') pop.style.display = 'none'; return; }
    const items = mentionMembers(ctx.query);
    if (!items.length) { hideMentionPopup(); return; }
    const sig = items.map(u => (u.id || u.name) + '/' + u.name + '/' + u.tripcode).join(',');
    if (mentionState.open && mentionState.sig === sig) {
        mentionState.start = ctx.start;
        mentionState.end = ctx.end;
        mentionState.query = ctx.query;
        positionMentionPopup();
        return;
    }
    const activeId = mentionState.items[mentionState.index] && mentionState.items[mentionState.index].id;
    const keep = items.findIndex(u => activeId && u.id === activeId);
    mentionState.open = true;
    mentionState.items = items;
    mentionState.index = keep >= 0 ? keep : 0;
    mentionState.start = ctx.start;
    mentionState.end = ctx.end;
    mentionState.query = ctx.query;
    mentionState.sig = sig;
    pop.innerHTML = '';
    items.forEach((u, i) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'mention-item' + (i === mentionState.index ? ' active' : '');
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', i === mentionState.index ? 'true' : 'false');
        row.title = '提及 @' + u.name + (u.tripcode ? ' #' + u.tripcode : '');
        const av = document.createElement('span');
        av.className = 'mention-av';
        av.textContent = (u.name || '?').trim().charAt(0).toUpperCase() || '?';
        if (u.color) { av.style.background = u.color; av.style.color = readableOn(u.color); }
        row.appendChild(av);
        const nm = document.createElement('span');
        nm.className = 'mention-name';
        nm.textContent = u.name;
        row.appendChild(nm);
        if (u.tripcode) {
            const tc = document.createElement('span');
            tc.className = 'mention-tc';
            tc.textContent = '#' + u.tripcode;
            row.appendChild(tc);
        }
        row.addEventListener('mousedown', ev => ev.preventDefault());   // 不让 textarea 失焦
        row.addEventListener('click', ev => { ev.preventDefault(); chooseMention(i); });
        row.addEventListener('mousemove', () => { if (mentionState.index !== i) { mentionState.index = i; paintMentionActive(); } });
        pop.appendChild(row);
    });
    pop.style.display = 'block';
    positionMentionPopup();
}

/** 用选中的成员替换正在输入的 @查询，插入 “@名字 ”（尾随空格使 @ 生效） */
function chooseMention(index) {
    const inp = $('msgInput');
    const u = mentionState.items[index];
    if (!inp || !u || !mentionState.open) return;
    const start = mentionState.start, end = mentionState.end;
    if (typeof start !== 'number' || typeof end !== 'number' || start < 0 || end < start) return;
    const before = inp.value.slice(0, start);
    const after = inp.value.slice(end);
    const token = '@' + u.name + ' ';
    inp.value = before + token + after;
    const pos = (before + token).length;
    try { inp.focus(); inp.setSelectionRange(pos, pos); } catch { inp.focus(); }
    hideMentionPopup();
    autoGrowComposer();
}

function moveMentionActive(delta) {
    if (!mentionState.open || !mentionState.items.length) return;
    const n = mentionState.items.length;
    mentionState.index = (mentionState.index + delta + n) % n;
    paintMentionActive();
}

// ---------------- 中文输入法组合态保护 ----------------
// Enter 在输入法里既可能是“确认英文/候选词”，也可能是“发送”。
// 不能只看 ev.isComposing：部分浏览器（尤其 Safari）会在 keydown 前就结束 composition；
// 因此同时维护 compositionstart/end 状态、keyCode/which=229，以及刚刚 compositionend 的短保护窗。
const IME_COMMIT_ENTER_GUARD_MS = 100;
function imeNowMs() {
    return (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
}
function bindImeGuard(input, state) {
    const st = state || { composing: false, endedAt: 0 };
    if (!input || !input.addEventListener) return st;
    input.addEventListener('compositionstart', () => { st.composing = true; st.endedAt = 0; });
    input.addEventListener('compositionend', () => { st.composing = false; st.endedAt = imeNowMs(); });
    input.addEventListener('blur', () => { st.composing = false; st.endedAt = 0; });
    return st;
}
function imeEventComposing(ev, state) {
    return !!(state && state.composing)
        || !!(ev && (ev.isComposing === true || ev.keyCode === 229 || ev.which === 229));
}
/**
 * 返回 Enter 键在输入法里的处理方式：
 *  - 'compose'：组合输入中，绝不能 preventDefault（交给输入法确认英文/候选词）；
 *  - 'commit'：compositionend 后紧跟的 Enter（Safari 等），不发送，仅拦掉可能产生的多余换行；
 *  - ''：正常按键，可以按业务处理。
 */
function imeEnterAction(ev, state) {
    if (!ev || ev.key !== 'Enter') return '';
    if (imeEventComposing(ev, state)) return 'compose';
    if (state && state.endedAt && imeNowMs() - state.endedAt <= IME_COMMIT_ENTER_GUARD_MS) return 'commit';
    return '';
}

function bindMentionPopup() {
    const inp = $('msgInput');
    if (!inp) return;
    const composerIme = bindImeGuard(inp, { composing: false, endedAt: 0 });
    inp.addEventListener('keydown', ev => {
        const imeEnter = imeEnterAction(ev, composerIme);
        if (imeEnter) {
            // 输入法确认键：不选候选、不加载历史、不发送。'commit' 的 Enter 已由 compositionend 确认过文字。
            if (imeEnter === 'commit') ev.preventDefault();
            return;
        }
        // 候选栏打开时：↑↓ 移动，Enter/Tab 选择（不会误发送），Esc 关闭
        if (mentionState.open && !imeEventComposing(ev, composerIme)) {
            if (ev.key === 'ArrowDown') { ev.preventDefault(); moveMentionActive(1); return; }
            if (ev.key === 'ArrowUp') { ev.preventDefault(); moveMentionActive(-1); return; }
            if (ev.key === 'Enter' || ev.key === 'Tab') { ev.preventDefault(); chooseMention(mentionState.index); return; }
            if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); hideMentionPopup(); return; }
        }
        // 输入历史：↑ 加载上一条自己发的消息（重复 ↑ 继续往上）；↓ 回到较新一条 / 原草稿
        const plainArrow = !imeEventComposing(ev, composerIme) && !ev.shiftKey && !ev.ctrlKey && !ev.altKey && !ev.metaKey;
        if (plainArrow && ev.key === 'ArrowUp' && canStartComposerHistory(inp)) {
            if (composerHistoryUp()) { ev.preventDefault(); return; }
        }
        if (plainArrow && ev.key === 'ArrowDown' && msgHistory.index !== -1) {
            if (composerHistoryDown()) { ev.preventDefault(); return; }
        }
        // Enter 发送；Shift+Enter 换行（输入法组合中不发送）
        if (ev.key === 'Enter' && !ev.shiftKey && !imeEventComposing(ev, composerIme)) { ev.preventDefault(); sendChat(); }
    });
    inp.addEventListener('input', ev => {
        autoGrowComposer();
        if (!imeEventComposing(ev, composerIme)) updateMentionPopup();
        if (msgHistory.index !== -1 && inp.value === '') resetMsgHistory();
    });
    inp.addEventListener('compositionend', () => updateMentionPopup());
    inp.addEventListener('keyup', ev => {
        if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight' || ev.key === 'Home' || ev.key === 'End') updateMentionPopup();
    });
    inp.addEventListener('click', () => updateMentionPopup());
    document.addEventListener('mousedown', ev => {
        if (!mentionState.open) return;
        const t = ev.target;
        if (t === inp || (t && t.closest && t.closest('#mentionPopup'))) return;
        hideMentionPopup();
    });
    window.addEventListener('resize', () => { if (mentionState.open) positionMentionPopup(); });
    window.addEventListener('blur', hideMentionPopup);
    const pop = $('mentionPopup');
    if (pop) pop.addEventListener('mousedown', ev => ev.preventDefault());
}

// ---------------- 输入历史（消息栏按 ↑ 加载上一条自己发的消息） ----------------
// 取自当前聊天区里已加载的自己发出的普通消息（原文按 talk key 记录在 selfTalkTexts，
// 避免链接被渲染成胶囊后取 textContent 丢失原 URL）。浏览历史时保存草稿，↓ 可回到草稿。
const msgHistory = { items: [], index: -1, draft: '' };
const selfTalkTexts = new Map();   // talk.key -> 自己发的普通消息原文

function resetMsgHistory() {
    msgHistory.items = [];
    msgHistory.index = -1;
    msgHistory.draft = '';
}
function rememberSelfTalkText(m) {
    if (!m || !m.self || m.type !== 'message' || !m.key) return;
    const txt = String(m.message == null ? '' : m.message);
    if (txt.trim()) selfTalkTexts.set(m.key, txt);
}
function collectOwnMessageHistory() {
    const box = $('talks');
    if (!box) return [];
    const dmName = (S.dmTarget && S.dmTarget.name) ? String(S.dmTarget.name) : '';
    const out = [];
    for (const el of box.querySelectorAll('.talk.self')) {
        if (el.classList.contains('system') || el.classList.contains('room-sep') || el.classList.contains('date-sep') || el.classList.contains('me')) continue;
        const bubble = el.querySelector('.bubble');
        if (!bubble) continue;
        const isDm = el.classList.contains('dm');
        // 私聊时只回自己的私聊对象的消息；普通模式下不把私聊内容带进公共发言
        if (dmName) {
            if (!isDm) continue;
            const toEl = el.querySelector('.dmto');
            if (toEl && !String(toEl.textContent || '').includes('@' + dmName)) continue;
        } else if (isDm) continue;
        const key = (el.dataset && el.dataset.key) || '';
        const txt = (key && selfTalkTexts.has(key)) ? selfTalkTexts.get(key) : String(bubble.textContent || '');
        const text = String(txt == null ? '' : txt);
        if (!text.trim()) continue;
        if (out.length && out[out.length - 1] === text) continue;   // 连续重复只保留一条
        out.push(text);
    }
    return out.slice(-200);
}
function setComposerHistoryValue(inp, text) {
    inp.value = String(text == null ? '' : text);
    const pos = inp.value.length;
    try { inp.focus(); inp.setSelectionRange(pos, pos); } catch { /* 忽略 */ }
    hideMentionPopup();
    autoGrowComposer();
}
/** 按 ↑：装载更上面一条自己的消息；返回 true 表示已处理（调用方要 preventDefault） */
function composerHistoryUp() {
    const inp = $('msgInput');
    if (!inp) return false;
    if (msgHistory.index === -1) {
        const items = collectOwnMessageHistory();
        if (!items.length) return false;
        msgHistory.items = items;
        msgHistory.draft = inp.value;
        msgHistory.index = items.length - 1;
    } else if (msgHistory.index > 0) {
        msgHistory.index--;
    }
    setComposerHistoryValue(inp, msgHistory.items[msgHistory.index]);
    return true;
}
/** 按 ↓：回到较新的历史消息；从最新一条继续 ↓ 恢复草稿并退出浏览 */
function composerHistoryDown() {
    if (msgHistory.index === -1) return false;
    const inp = $('msgInput');
    if (!inp) return false;
    if (msgHistory.index < msgHistory.items.length - 1) {
        msgHistory.index++;
        setComposerHistoryValue(inp, msgHistory.items[msgHistory.index]);
    } else {
        const draft = msgHistory.draft || '';
        msgHistory.index = -1;
        msgHistory.draft = '';
        msgHistory.items = [];
        setComposerHistoryValue(inp, draft);
    }
    return true;
}
/** 光标在第一行（不含多行文本的后续行）或正在浏览历史时，↑ 才用于历史；否则保留光标移动 */
function canStartComposerHistory(inp) {
    if (msgHistory.index !== -1) return true;
    if (!inp) return false;
    if (inp.selectionStart !== inp.selectionEnd) return false;
    if (!inp.value) return true;
    return !inp.value.slice(0, inp.selectionStart).includes('\n');
}

/** 只重置当前聊天显示（换房刷新 / 切账号时都复用），保留账号状态与其它面板 */
function resetTalkViewOnly() {
    clearRoomLoading();
    closeSysUserCard();
    S.histSeq++;
    S.seenTalkKeys = new Set();
    S.oldestTs = 0;
    S.olderCursor = null;
    S.hasMore = false;
    S.loadingOlder = false;
    S.showRoomSwitchHistory = false;
    S.historyReady = false;
    S.unreadNew = 0;
    S.stickBottom = true;
    S.pendingTalks = [];
    S.talkStatuses = {};
    selfTalkTexts.clear();
    resetMsgHistory();
    const talks = $('talks'); if (talks) talks.innerHTML = '';
    updateChatNewBtn();
    updateLoadOlderBtn();
}
function resetViewState() {
    S.state = null;
    if (roomPresetUi) closeModal();
    resetTalkViewOnly();
    S.hostEditing = null;
    S.hostSaving = false;
    S.welcomeEditKey = '';
    S.welcomeEditDirty = false;
    S.welcomePanelOpen = false;
    S.welcomeLoadError = '';
    S.forbiddenEditKey = '';
    S.forbiddenEditDirty = false;
    S.forbiddenPanelOpen = false;
    S.forbiddenLoading = false;
    S.forbiddenLoadError = '';
    S.forbiddenRefreshSeq = (S.forbiddenRefreshSeq || 0) + 1;
    npIdleExpanded = false;
    clearDmTarget();
    trayThoughtText = '等待思考...';
    const roomInfo = $('roomInfo');
    if (roomInfo) roomInfo.innerHTML = '<div class="side-title">房间</div><div class="hint">未连接</div>';
    const hostGreeting = $('hostGreeting');
    if (hostGreeting) hostGreeting.style.display = 'none';
    const hostForbidden = $('hostForbidden');
    if (hostForbidden) hostForbidden.style.display = 'none';
    resetLogState();
}
let streamSeq = 0;
// 全局提示音流：订阅所有账号的实时 talk 事件，按“账号提示音开关 + 全局总开关”决定是否播放。
// 当前查看账号仍由主 SSE 的 addLiveTalk 播放；这里只处理其他账号，避免同一条消息响两次。
let soundStream = null;
function connectSoundStream() {
    if (soundStream) { try { soundStream.close(); } catch { /* 忽略 */ } soundStream = null; }
    let es;
    try { es = new EventSource('/api/sound-stream'); } catch { return; }
    soundStream = es;
    S.soundES = es;
    es.addEventListener('sound-talk', ev => {
        if (es !== soundStream) return;
        let d = null;
        try { d = JSON.parse(ev.data); } catch { return; }
        if (!d || !d.accountId || !d.talk) return;
        // 当前正在看的账号走主 SSE（addLiveTalk），这里跳过避免重复
        if (String(d.accountId) === String(S.accountId || '')) return;
        try {
            const m = fromLiveTalk(d.talk);
            rememberChatAlertOwnIds(d.talk && d.talk.ownAccountIds);
            const alertInfo = detectChatAlert(d.talk, m, d.accountId);
            if (alertInfo && !chatAlertDedupeHit(d.accountId, m)) {
                triggerChatAlert({ accountId: d.accountId, roomId: d.roomId || '', m, info: alertInfo });
            }
            playTalkSound(d.talk, m, { accountId: String(d.accountId), roomId: String(d.roomId || ''), priority: !!alertInfo });
        } catch (e) { console.warn('提示音处理失败', e); }
    });
    es.onerror = () => { /* EventSource 会自动重连 */ };
}
function connectStream(id) {
    if (S.es) { try { S.es.close(); } catch { /* 忽略 */ } S.es = null; }
    resetViewState();
    const seq = ++streamSeq;
    const es = new EventSource('/api/stream?account=' + encodeURIComponent(id));
    S.es = es;
    const mine = () => seq === streamSeq && S.accountId === id;
    es.onopen = () => {
        // SSE 重连不会补发断开期间的 accounts 广播；顺手重取账号快照，让房间锁也能追上断线时的新歌。
        if (typeof loadAccounts === 'function') loadAccounts().catch(() => {});
    };
    es.addEventListener('state', ev => {
        if (!mine()) return;
        try { onState(JSON.parse(ev.data)); } catch (e) { console.warn('state 解析失败', e); }
    });
    es.addEventListener('talk', ev => {
        if (!mine()) return;
        try { onTalkEvent(JSON.parse(ev.data)); } catch (e) { console.warn('talk 解析失败', e); }
    });
    es.addEventListener('talk-status', ev => {
        if (!mine()) return;
        try { onTalkStatus(JSON.parse(ev.data)); } catch (e) { console.warn('talk-status 解析失败', e); }
    });
    es.addEventListener('logback', ev => {
        if (!mine()) return;
        try {
            const arr = JSON.parse(ev.data) || [];
            resetLogState({ keepTab: true });
            for (const l of arr) appendLogLine(l && l.line, l && l.t);
            updateTraysSummary();
        } catch { /* 忽略 */ }
    });
    es.addEventListener('log', ev => {
        if (!mine()) return;
        try { const d = JSON.parse(ev.data); appendLogLine(d && d.line, d && d.t); } catch { /* 忽略 */ }
    });
    es.addEventListener('thought', ev => {
        if (!mine()) return;
        try {
            const d = JSON.parse(ev.data);
            trayThoughtText = String((d && d.text) || '');
            updateTraysSummary();
        } catch { /* 忽略 */ }
    });
    es.addEventListener('room', ev => {
        if (!mine()) return;
        let info = null;
        try { info = JSON.parse(ev.data); } catch { /* 忽略 */ }
        const accItem = accountById(id);
        if (accItem && info) {
            accItem.roomId = String(info.key || info.id || '');
            accItem.roomName = info.name || '';
            accItem.inRoom = true;
        }
        // 只有同一账号真的换房才显示「已切换至房间【…】」；首次进房/重进同一房间仅显示历史加载占位
        resetTalkViewOnly();
        const rl = {
            accountId: id,
            token: ++S.roomLoadSeq,
            name: (info && info.name) || '',
            switchId: (info && info.switchId) || '',
            switched: !!(info && (info.switchId || info.switched)),
            done: false,
            timer: null
        };
        S.roomLoading = rl;
        renderRoomSwitchPlaceholder(rl);
        rl.timer = setTimeout(() => {
            if (S.roomLoading === rl && !rl.done) finishRoomHistoryLoad(rl);
        }, 4500);
        // 先进房后立刻显示一次已持久化/基线历史，避免等 socket rewind 或兜底超时才有内容；
        // 完整历史（含迟到 rewind）在 history-done/history 事件到达后会再次刷新。
        finishRoomHistoryLoad(rl);
        refreshState();
    });
    es.addEventListener('history-done', ev => {
        if (!mine()) return;
        const rl = S.roomLoading;
        if (rl && !rl.done) { finishRoomHistoryLoad(rl); return; }
        // 已经提前显示过基线/旧历史（或没有换房占位）：历史门控完成/Socket rewind 结束后再完整拉取一次，
        // 让补到的历史与「自己加入了房间」标记按正确时间顺序显示；期间新到的 talk 仍由 pendingTalks 保留。
        const pending = S.pendingTalks.slice();
        resetTalkViewOnly();
        S.pendingTalks = pending;
        loadHistory(id, seq, 300);
    });
    es.addEventListener('history', ev => {
        if (!mine()) return;
        // 进房后自动加载了房间历史（room.talks / socket rewind），重载当前房间记录（保留期间缓冲的新消息）
        const pending = S.pendingTalks.slice();
        resetTalkViewOnly();
        S.pendingTalks = pending;
        loadHistory(id, seq, 300);
    });
    es.addEventListener('accounts', ev => {
        try {
            const arr = JSON.parse(ev.data);
            if (!Array.isArray(arr)) return;
            applyAccounts(arr);
            const cur = accountById(S.accountId);
            if (cur && Number(cur.unread) > 0) markAccountRead(S.accountId);
        } catch { /* 忽略 */ }
    });
    es.addEventListener('room-np', ev => {
        if (es !== S.es) return;
        try { onRoomNpEvent(JSON.parse(ev.data)); } catch (e) { console.warn('room-np 解析失败', e); }
    });
    es.onerror = () => { /* EventSource 会自动重连 */ };
    loadHistory(id, seq, 300);
}
function clearRoomLoading() {
    const rl = S.roomLoading;
    if (rl && rl.timer) { clearTimeout(rl.timer); rl.timer = null; }
    S.roomLoading = null;
}
function renderRoomSwitchPlaceholder(rl) {
    const box = $('talks');
    if (!box) return;
    // 只有真正的换房才显示醒目的房间分隔；重进同一房间/首次进房不显示
    if (rl && rl.switched) {
        const sep = document.createElement('div');
        sep.className = 'talk room-sep';
        sep.dataset.roomLoading = 'sep';
        const line = document.createElement('div');
        line.className = 'room-sep-line';
        line.textContent = '已切换至房间【' + (rl.name || '房间') + '】';
        sep.appendChild(line);
        box.appendChild(sep);
    }
    const load = document.createElement('div');
    load.className = 'talk history-loading';
    load.dataset.roomLoading = 'loading';
    const ll = document.createElement('div');
    ll.className = 'history-loading-line';
    ll.textContent = '房间历史记录加载中…';
    load.appendChild(ll);
    box.appendChild(load);
    S.stickBottom = true;
    box.scrollTop = box.scrollHeight;
    updateLoadOlderBtn();
}
function finishRoomHistoryLoad(rl) {
    if (!rl || rl.done) return;
    rl.done = true;
    if (rl.timer) { clearTimeout(rl.timer); rl.timer = null; }
    loadHistory(rl.accountId, streamSeq, 300, { roomLoading: rl });
}
async function loadHistory(id, seq, limit, opts) {
    const rl = opts && opts.roomLoading ? opts.roomLoading : null;
    const hseq = ++S.histSeq;
    const r = await apiGet('/api/history?account=' + encodeURIComponent(id) + '&limit=' + (limit || 100));
    if (hseq !== S.histSeq || seq !== streamSeq || S.accountId !== id) return;
    if (rl && S.roomLoading !== rl) return;
    const talks = $('talks');
    if (rl && talks) {
        const loadingEl = talks.querySelector('[data-room-loading="loading"]');
        if (loadingEl) {
            if (!(r && r.ok && Array.isArray(r.items))) {
                const ll = loadingEl.querySelector('.history-loading-line');
                if (ll) ll.textContent = '房间历史记录加载失败，继续显示最新消息';
                loadingEl.classList.add('failed');
            } else {
                loadingEl.remove();
            }
        }
    }
    let historyLoaded = false;
    if (r && r.ok && Array.isArray(r.items)) {
        historyLoaded = true;
        const skipId = rl && rl.switchId ? String(rl.switchId) : '';
        // 账号切换/首次加载/重进同一房间时，不展示历史记录里旧的「已切换至房间」分隔；
        // 只有本次确实是同一账号从旧房间换到新房间（rl.switched）时才保留历史分隔。
        const allowPersistedSwitch = !!(rl && rl.switched);
        S.showRoomSwitchHistory = allowPersistedSwitch;
        for (const it of r.items) {
            if (it && it.type === 'room-switch' && !allowPersistedSwitch) continue;
            if (skipId && it && String(it.id || '') === skipId) continue;
            const m = fromHistoryItem(it);
            if (!m || S.seenTalkKeys.has(m.key)) continue;
            S.seenTalkKeys.add(m.key);
            rememberSelfTalkText(m);
            if (talks) talks.appendChild(renderTalkNode(m));
        }
        refreshDateSeparators(talks);
        S.oldestTs = Number(r.oldestTs) || 0;
        S.olderCursor = r.beforeIdx != null && Number.isFinite(Number(r.beforeIdx)) ? Number(r.beforeIdx) : null;
        S.hasMore = !!r.hasMore;
        recolorChatNames();
    }
    if (rl && S.roomLoading === rl) {
        if (rl.timer) { clearTimeout(rl.timer); rl.timer = null; }
        S.roomLoading = null;
    }
    S.historyReady = true;
    updateLoadOlderBtn();
    if (historyLoaded) restoreChatScrollPosition(id);
    else scrollTalksToBottom(true);
    const queued = S.pendingTalks.splice(0);
    for (const t of queued) addLiveTalk(t);
}
function refreshState() {
    if (!S.accountId) return;
    apiGet(accountUrl('/api/state')).then(st => { if (st && st.ok !== false && st.id) onState(st); });
}

// ============================================================
// 状态渲染（顶栏 / 房间 / 成员 / 房主）
// ============================================================
function onState(st) {
    if (!st || (S.accountId && st.id && st.id !== S.accountId)) return;
    S.state = st;
    notifyWatchIconContext();
    const mode = normMode(st.mode);
    if (roomPresetUi) syncRoomPresetUi(st);
    // 同步账号列表里的房间 / 状态 / 背景信息（供同步听同房判断、未读角标、背景切换使用）
    const acctCached = accountById(st.id);
    if (acctCached) {
        acctCached.mode = mode;
        acctCached.roomId = st.room ? String(st.room.id || '') : '';
        acctCached.roomName = st.room ? String(st.room.name || '') : '';
        acctCached.inRoom = !!st.room;
        if (st.background) acctCached.background = st.background;
        acctCached.np = st.room ? (st.room.np || null) : null;
        acctCached.npObservedAt = Number((st.music && st.music.npObservedAt) ?? st.npObservedAt ?? 0) || 0;
        acctCached.npVersion = Number((st.music && st.music.npVersion) ?? st.npVersion ?? 0) || 0;
    }
    const isBot = st.type === 'bot';
    const profileName = (st.profile && st.profile.name) || (st.account && st.account.name) || st.label || '未登录';
    const pn = $('profileName');
    if (pn) {
        pn.textContent = profileName;
        const tc = String((st.profile && st.profile.tripcode) || '');
        if (tc) {
            const tcEl = document.createElement('span');
            tcEl.className = 'ptc';
            tcEl.textContent = ' #' + tc;
            tcEl.title = 'Tripcode：' + tc;
            pn.appendChild(tcEl);
        }
        pn.title = profileName + (tc ? ' · Tripcode：' + tc : '') + (isNarrowChatBar() ? ' · 点击展开/收起账号栏' : '');
        pn.style.color = (st.profile && st.profile.color) || '';
        syncMobileRailUi();
    }
    // 聊天区背景（仅当前查看账号生效；切换账号时跟随各自设置）
    if (st.id === S.accountId) {
        const bgAcc = acctCached || { id: st.id, label: st.label, name: st.account && st.account.name };
        applyChatBackground(st.background || (bgAcc && bgAcc.background), bgAcc);
    }
    const dot = $('dot');
    if (dot) {
        dot.className = 'st-' + mode + ((mode === 'online' || mode === 'half') && st.poll && st.poll.status === 'yellow' ? ' st-warn' : ((mode === 'online' || mode === 'half') && st.poll && st.poll.status === 'red' ? ' st-bad' : ''));
        dot.title = '状态：' + (MODE_LABEL[mode] || mode) + (st.poll && st.poll.lastError ? ' · ' + st.poll.lastError : '');
    }
    const rn = $('roomName');
    if (rn && !hostEditingIn(rn)) renderTopRoom(st);
    const hint = $('acctModeHint');
    if (hint) {
        const bits = ['状态：' + (MODE_LABEL[mode] || mode)];
        if (mode === 'offline') {
            bits.push('已停止连接并离房');
        } else if (mode === 'full') {
            bits.push('已停止实时连接（不保活、不收发消息）');
            bits.push(st.inRoom || st.room ? '停留在房间，等待被挤出或踢出' : '未在房间');
        } else {
            bits.push(st.loggedIn || (st.poll && st.poll.loggedIn) ? '已登录' : '未登录');
            bits.push(st.inRoom ? '在房间' : '未进房');
            bits.push(mode === 'half' ? '保活并收发消息，只记录不触发 AI / 音乐 / 指令' : '完整运行');
        }
        if (st.type === 'bot' && !(st.ai && st.ai.enabled)) bits.push('AI引擎已关（定时播报仍有效）');
        if ((mode === 'online' || mode === 'half') && st.poll && st.poll.lastError) bits.push('最近错误：' + st.poll.lastError);
        hint.textContent = bits.join(' · ');
    }

    // ---- 仅 bot 账号显示的控制按钮 ----
    const botCtl = $('botControls');
    if (botCtl) botCtl.style.display = isBot ? '' : 'none';
    const aiViews = $('aiViews');
    if (aiViews) aiViews.style.display = isBot ? '' : 'none';
    const clearBtn = $('btnClear');
    if (clearBtn) clearBtn.style.display = isBot ? '' : 'none';
    if (isBot) {
        const aiOn = !!(st.ai && st.ai.enabled);
        const bAi = $('btnAI');
        if (bAi) { bAi.textContent = 'AI 引擎: ' + (aiOn ? '开' : '关'); bAi.className = aiOn ? 'on' : 'off'; bAi.title = 'AI 引擎开关（关闭后仍会记录聊天与执行定时播报）'; }
        const bAuto = $('btnAutoSend');
        const autoOn = !!(st.ai && st.ai.autoSend);
        if (bAuto) { bAuto.textContent = '自动回复: ' + (autoOn ? '开' : '关'); bAuto.className = autoOn ? 'on' : 'off'; bAuto.title = '是否自动调用 AI 回复消息'; }
    }
    // 输入框左下角三态发言模式：大（普通消息）/ 轻（loudness=3 小声样式）/ 演（/me 动作消息）
    renderComposeModeButton(st);
    const leaveBtn = $('btnLeave');
    if (leaveBtn) {
        leaveBtn.textContent = st.room ? (mode === 'full' ? '全静默中（不可操作）' : '离开房间') : (mode === 'full' ? '全静默中（再上线后操作）' : '未在房间');
        leaveBtn.disabled = mode === 'offline' || mode === 'full' || !st.room;
    }

    if (!hostEditingIn($('roomInfo'))) renderRoomInfo(st);
    renderHostOptions(st);
    renderMembers(st);
    recolorChatNames();
    updateNpBar();
    renderMusicDrawerFromState();
    updateHistoryMeta();
    if (mentionState.open) updateMentionPopup();
    // 正在查看该账号时清除未读角标
    if (st.id === S.accountId && Number(st.unread) > 0) markAccountRead(st.id);
}

function hostEditingIn(container) {
    return !!(S.hostEditing && S.hostEditing.el && container && container.contains(S.hostEditing.el));
}

function renderTopRoom(st) {
    const rn = $('roomName');
    if (!rn) return;
    if (!st.room) {
        const mode = normMode(st.mode);
        rn.textContent = mode === 'offline' ? '已下线' : (mode === 'full' ? '全静默（未在房间）' : '未在房间');
        return;
    }
    const r = st.room;
    const nameText = esc(r.name || r.id || '');
    const countText = esc(r.total) + '/' + esc(r.limit);
    if (r.selfIsHost) {
        rn.innerHTML = '房间：<span class="top-host-edit top-rname" data-host-edit="name" title="双击修改房间名">' + nameText + '</span> ' +
            '<span class="top-host-edit top-rcount" data-host-edit="limit" title="双击修改人数上限（2–50）">(' + countText + ')</span>';
    } else {
        rn.innerHTML = '房间：<b>' + nameText + '</b> <span style="color:var(--muted)">(' + countText + ')</span>';
    }
}

function renderRoomInfo(st) {
    const box = $('roomInfo');
    if (!box) return;
    if (!st.room) {
        const mode = normMode(st.mode);
        let extra = '';
        if (mode === 'offline') extra = '账号已下线：停止连接并离开房间，右键左侧头像可重新上线。';
        else if (mode === 'full') extra = '账号处于全静默：已停止实时连接（不保活、不收发消息），不会主动退房，等待被挤出或踢出。';
        else if (mode === 'half') extra = '账号处于半静默：保活并收发消息（只记录，不触发 AI / 音乐 / 指令）；尚未进入房间。';
        else if (st.targetRoom && (st.targetRoom.id || st.targetRoom.name)) extra = '未在房间。目标房间：' + (st.targetRoom.name || st.targetRoom.id) + '（自动进房中…）';
        else extra = '尚未设置目标房间，可在「⚙ 配置 → 账号」中填写房间 ID。';
        box.innerHTML = '<div class="side-title">房间</div><div class="hint">' + esc(extra) + '</div>';
        return;
    }
    const r = st.room;
    const host = r.host || {};
    const hostColor = host.color || '#fbbf24';
    const isHost = !!r.selfIsHost;
    const descText = r.description || '';
    let descHtml = '';
    if (descText || isHost) {
        descHtml = '<div class="rdesc' + (isHost ? ' host-edit' : '') + (descText ? '' : ' empty') + '"' +
            (isHost ? ' data-host-edit="description" title="双击修改房间简介"' : '') + '>' +
            esc(descText || '（无简介，双击添加）') + '</div>';
    }
    const roomId = String(r.realId || r.id || '').trim();
    const copyIdHtml = roomId
        ? '<button type="button" class="copy-room-id" data-copy-room-id="' + esc(roomId) + '" title="复制当前房间 ID">复制id</button>'
        : '';
    box.innerHTML =
        '<div class="side-title">房间</div>' +
        '<div class="rname-row"><div class="rname">' + (isHost
            ? '<span class="host-edit" data-host-edit="name" title="双击修改房间名">' + esc(r.name || r.id || '') + '</span>'
            : esc(r.name || r.id || '')) + '</div>' + copyIdHtml + '</div>' +
        descHtml +
        '<div class="hostline">房主：<b style="color:' + esc(hostColor) + '">' + esc(host.name || '未知') + '</b>' + (isHost ? ' <span style="color:var(--ok)">（你）</span>' : '') + '</div>' +
        '<div class="rline' + (isHost ? ' host-edit' : '') + '"' + (isHost ? ' data-host-edit="limit" title="双击修改人数上限（2–50）"' : '') + '>人数：' + esc(r.total) + ' / ' + esc(r.limit) + '</div>' +
        (isHost ? '<div class="room-host-tools">' +
            '<button type="button" class="room-preset-open" id="btnRoomPresets" aria-haspopup="dialog" title="管理房间名与简介预设">📋 房间预设</button>' +
            '<button type="button" class="room-greeting-toggle' + (S.welcomePanelOpen ? ' open' : '') + '" id="btnHostGreeting" aria-controls="hostGreeting" aria-expanded="' + (S.welcomePanelOpen ? 'true' : 'false') + '" title="设置新成员进房时看到一次的房主打招呼">' + (S.welcomePanelOpen ? '▾ 收起打招呼' : '👋 打招呼') + '</button>' +
            '<button type="button" class="room-forbidden-open' + (S.forbiddenPanelOpen ? ' open' : '') + '" id="btnRoomForbidden" aria-controls="hostForbidden" aria-expanded="' + (S.forbiddenPanelOpen ? 'true' : 'false') + '" title="设置名称中包含后不能进房或敲门的违禁词">' + (S.forbiddenPanelOpen ? '▾ 收起名称违禁词' : '🚫 名称违禁词') + '</button>' +
        '</div>' : '');
}
function beginHostEdit(kind, targetEl) {
    const st = S.state;
    if (!st || !st.room || !st.room.selfIsHost) return;
    if (S.hostEditing || S.hostSaving) {
        if (S.hostSaving) toast('正在保存房间设置，请稍候…');
        return;
    }
    let target = null;
    if (targetEl) target = targetEl.closest ? targetEl.closest('[data-host-edit="' + kind + '"]') : null;
    else {
        const box = $('roomInfo');
        target = box ? box.querySelector('[data-host-edit="' + kind + '"]') : null;
    }
    if (!target) return;
    const room = st.room;
    const edit = { kind, accountId: S.accountId, el: null };
    const input = document.createElement(kind === 'description' ? 'textarea' : 'input');
    input.className = 'host-inline-input';
    if (kind === 'name') {
        input.type = 'text';
        input.value = room.name || '';
        input.maxLength = 20;
        input.placeholder = '房间名';
        input.title = 'Enter 保存 · Esc 取消';
    } else if (kind === 'limit') {
        input.type = 'number';
        input.value = String(room.limit != null ? room.limit : '');
        input.min = 2; input.max = 50; input.step = 1;
        input.title = '人数上限 2–50 · Enter 保存 · Esc 取消';
    } else if (kind === 'description') {
        input.value = room.description || '';
        input.maxLength = 1000;
        input.rows = 4;
        input.placeholder = '房间简介（可留空）';
        input.title = 'Ctrl+Enter 保存 · Esc 取消';
        input.classList.add('host-inline-textarea');
    } else return;
    edit.el = input;
    S.hostEditing = edit;
    target.textContent = '';
    target.classList.add('editing');
    target.appendChild(input);
    let done = false;
    const finish = async (save) => {
        if (done) return;
        done = true;
        const raw = input.value;
        if (S.accountId !== edit.accountId) {
            if (S.hostEditing === edit) S.hostEditing = null;
            return;
        }
        if (S.hostEditing === edit) S.hostEditing = null;
        renderTopRoom(S.state);
        renderRoomInfo(S.state);
        if (save) await saveHostSettings(kind, raw);
    };
    input.addEventListener('keydown', ev => {
        ev.stopPropagation();
        if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
        else if (ev.key === 'Enter' && (kind !== 'description' || ev.ctrlKey || ev.metaKey)) {
            ev.preventDefault(); finish(true);
        }
    });
    input.addEventListener('blur', () => { finish(true); });
    input.addEventListener('dblclick', ev => ev.stopPropagation());
    try { input.focus(); if (kind !== 'description') input.select(); } catch { /* 忽略 */ }
}

// ============================================================
// 在线成员 / 房主操作
// ============================================================
async function memberAction(action, name, displayName) {
    if (!name) return;
    const shown = displayName || name;
    const label = action === 'kick' ? '踢出房间' : action === 'ban' ? '封禁' : action === 'host' ? '转让房主给' : action === 'unban' ? '解封' : action;
    if (action === 'kick' || action === 'ban' || action === 'host') {
        if (!(await uiConfirm('确定把「' + shown + '」' + label + '？', { title: '成员操作', okText: label, danger: action !== 'host' }))) return;
    }
    post('/api/mod', { action, name, accountId: S.accountId }).then(r => {
        if (!r.ok) { toast('操作失败：' + (r.error || '')); return; }
        toast('已执行：' + label + ' ' + shown);
        setTimeout(refreshState, 800);
    });
}
function copyText(text) {
    const t = String(text || '');
    if (!t) return;
    const done = () => toast('已复制：' + t);
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(done).catch(() => { fallbackCopy(t); done(); });
    } else { fallbackCopy(t); done(); }
}
function fallbackCopy(t) {
    try {
        const ta = document.createElement('textarea');
        ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    } catch { /* 忽略 */ }
}
/** 房主原版功能（与 DRRR 设置面板一致）：隐藏早期消息 / DJ 模式 / 限制敲门 */
function renderHostOptions(st) {
    renderHostGreeting(st);
    renderHostForbidden(st);
    const box = $('hostOptions');
    if (!box) return;
    const room = st && st.room;
    const isHost = !!(room && room.selfIsHost);
    box.style.display = isHost ? '' : 'none';
    if (!isHost) return;
    const dj = $('hostOptDj'), knock = $('hostOptKnock'), hide = $('hostOptHideEarly');
    const busy = !!S.hostSaving;
    if (dj) { dj.checked = !!(room.djMode ?? room.dj_mode); dj.disabled = busy; }
    if (knock) { knock.checked = !!(room.knockLimited ?? room.knock_limit ?? room.knockLimit); knock.disabled = busy; }
    if (hide) hide.disabled = busy;
}

function hostGreetingKey(st) {
    const room = st && st.room;
    if (!st || !room) return '';
    return String(st.id || '') + '\u0000' + String(room.realId || room.id || room.name || '');
}

/** 更新房主打招呼：房间信息里只放小按钮，输入区默认收起；未从服务器读到前禁用，默认值为空；草稿不被状态刷新覆盖 */
function renderHostGreeting(st) {
    const box = $('hostGreeting');
    if (!box) return;
    const room = st && st.room;
    const isHost = !!(room && room.selfIsHost);
    const toggle = $('btnHostGreeting');
    const updateToggle = () => {
        if (!toggle) return;
        toggle.classList.toggle('open', S.welcomePanelOpen);
        toggle.setAttribute('aria-expanded', S.welcomePanelOpen ? 'true' : 'false');
        toggle.textContent = S.welcomePanelOpen ? '▾ 收起打招呼' : '👋 打招呼';
    };
    if (!isHost) {
        S.welcomePanelOpen = false;
        S.welcomeEditKey = '';
        S.welcomeEditDirty = false;
        S.welcomeLoadError = '';
        box.style.display = 'none';
        updateToggle();
        return;
    }
    const input = $('welcomeMessage');
    const btn = $('welcomeSave');
    const count = $('welcomeCount');
    const hint = $('welcomeHint');
    if (!input || !btn) return;
    const key = hostGreetingKey(st);
    const loaded = room.welcomeLoaded !== false;
    if (S.welcomeEditKey !== key) {
        S.welcomeEditKey = key;
        S.welcomeEditDirty = false;
        S.welcomePanelOpen = false;
        S.welcomeLoadError = '';
        input.value = String(room.welcomeMessage == null ? '' : room.welcomeMessage);
    } else if (!S.welcomeEditDirty && document.activeElement !== input) {
        const saved = String(room.welcomeMessage == null ? '' : room.welcomeMessage);
        if (input.value !== saved) input.value = saved;
    }
    box.style.display = S.welcomePanelOpen ? '' : 'none';
    updateToggle();
    const busy = !!S.hostSaving || !loaded;
    input.disabled = busy;
    btn.disabled = busy || !S.welcomeEditDirty;
    if (count) count.textContent = input.value.length + ' / 140';
    if (hint) {
        if (!loaded) hint.textContent = S.welcomeLoadError
            ? ('读取失败：' + S.welcomeLoadError + '（收起后重新展开可重试）')
            : '正在读取当前房间的打招呼设置…';
        else if (!String(room.welcomeMessage || '')) hint.textContent = '当前未设置（留空保存即关闭）；保存后仅之后进房的成员能看到一次。';
        else hint.textContent = '新进房的成员会看到一次；清空保存即关闭。';
        hint.title = '显示给之后进入本房间的成员，只有对方本人能看到；留空保存即关闭。';
    }
}

function onWelcomeDraftInput() {
    const input = $('welcomeMessage');
    if (!input) return;
    S.welcomeEditDirty = true;
    const count = $('welcomeCount');
    if (count) count.textContent = input.value.length + ' / 140';
    const room = S.state && S.state.room;
    if ($('welcomeSave')) $('welcomeSave').disabled = !!S.hostSaving || !room || room.welcomeLoaded === false;
}

function hostForbiddenKey(st) {
    const room = st && st.room;
    if (!st || !room) return '';
    return String(st.id || '') + '\u0000' + String(room.realId || room.id || room.name || '');
}

/** 更新名称违禁词：房间信息里只放小按钮，输入区默认收起；未从服务器读到前禁用，草稿不被状态刷新覆盖 */
function renderHostForbidden(st) {
    const box = $('hostForbidden');
    if (!box) return;
    const room = st && st.room;
    const isHost = !!(room && room.selfIsHost);
    const toggle = $('btnRoomForbidden');
    const updateToggle = () => {
        if (!toggle) return;
        toggle.classList.toggle('open', S.forbiddenPanelOpen);
        toggle.setAttribute('aria-expanded', S.forbiddenPanelOpen ? 'true' : 'false');
        toggle.textContent = S.forbiddenPanelOpen ? '▾ 收起名称违禁词' : '🚫 名称违禁词';
    };
    if (!isHost) {
        S.forbiddenPanelOpen = false;
        S.forbiddenEditKey = '';
        S.forbiddenEditDirty = false;
        S.forbiddenLoading = false;
        S.forbiddenLoadError = '';
        S.forbiddenRefreshSeq = (S.forbiddenRefreshSeq || 0) + 1;
        box.style.display = 'none';
        updateToggle();
        return;
    }
    const input = $('forbiddenKeyword');
    const btn = $('forbiddenSave');
    const count = $('forbiddenCount');
    const hint = $('forbiddenHint');
    if (!input || !btn) return;
    const key = hostForbiddenKey(st);
    const saved = String(room.forbiddenKeyword == null ? '' : room.forbiddenKeyword);
    if (S.forbiddenEditKey !== key) {
        S.forbiddenEditKey = key;
        S.forbiddenEditDirty = false;
        S.forbiddenPanelOpen = false;
        S.forbiddenLoading = false;
        S.forbiddenLoadError = '';
        S.forbiddenRefreshSeq = (S.forbiddenRefreshSeq || 0) + 1;
        input.value = saved;
    } else if (!S.forbiddenEditDirty && document.activeElement !== input && input.value !== saved) {
        input.value = saved;
    }
    box.style.display = S.forbiddenPanelOpen ? '' : 'none';
    updateToggle();
    const loaded = room.forbiddenKeywordLoaded === true;
    const blocked = !!S.hostSaving || S.forbiddenLoading || !loaded || !!S.forbiddenLoadError;
    input.disabled = blocked;
    btn.disabled = blocked || !S.forbiddenEditDirty;
    if (count) count.textContent = input.value.length + ' / 20';
    if (hint) {
        if (S.forbiddenLoading) hint.textContent = '正在读取当前房间的名称违禁词…';
        else if (S.forbiddenLoadError) hint.textContent = '读取失败：' + S.forbiddenLoadError + '（收起后重新展开可重试）';
        else if (!loaded) hint.textContent = '尚未读取当前房间的名称违禁词。';
        else if (!saved) hint.textContent = '当前未设置（留空保存即关闭）；名字包含该词的人不能进房或敲门。';
        else hint.textContent = '名字包含该词的人不能进房或敲门；已在房内的成员不受影响。留空保存即关闭。';
        hint.title = '只对之后试图进房或敲门的人生效；已在房间里的成员不会被移出。留空保存即关闭。';
    }
}

function onForbiddenDraftInput() {
    const input = $('forbiddenKeyword');
    if (!input) return;
    S.forbiddenEditDirty = true;
    const count = $('forbiddenCount');
    if (count) count.textContent = input.value.length + ' / 20';
    const room = S.state && S.state.room;
    const blocked = !room || room.forbiddenKeywordLoaded !== true || S.forbiddenLoading || !!S.forbiddenLoadError || !!S.hostSaving;
    if ($('forbiddenSave')) $('forbiddenSave').disabled = blocked || !S.forbiddenEditDirty;
}

/**
 * 房主展开「🚫 名称违禁词」面板时，按需让后台再向官方读一次最新设置（只读这一次，不恢复后台周期请求）。
 * 只应用最新一次请求且账号/房间一致才生效；未保存草稿不覆盖，仍可继续编辑后保存。
 */
async function refreshHostForbiddenOnOpen() {
    const st0 = S.state;
    if (!st0 || !st0.room || !st0.room.selfIsHost || !S.accountId) return;
    const accId = S.accountId;
    const roomKey = hostForbiddenKey(st0);
    const seq = (S.forbiddenRefreshSeq || 0) + 1;
    S.forbiddenRefreshSeq = seq;
    S.forbiddenLoadError = '';
    S.forbiddenLoading = true;
    renderHostForbidden(st0);
    const r = await post('/api/room', { action: 'refreshForbiddenKeyword', accountId: accId });
    if (S.forbiddenRefreshSeq !== seq) return;
    S.forbiddenLoading = false;
    if (!S.state || S.accountId !== accId || hostForbiddenKey(S.state) !== roomKey || !S.state.room || !S.state.room.selfIsHost) return;
    if (!r || !r.ok) {
        S.forbiddenLoadError = String((r && r.error) || '未知错误');
        if (S.forbiddenPanelOpen) toast('读取名称违禁词失败：' + S.forbiddenLoadError);
        renderHostForbidden(S.state);
        return;
    }
    const room = S.state.room;
    if (!room) return;
    room.forbiddenKeyword = String(r.forbiddenKeyword == null ? '' : r.forbiddenKeyword);
    room.forbiddenKeywordLoaded = true;
    S.forbiddenLoadError = '';
    if (!S.forbiddenEditDirty) {
        const input = $('forbiddenKeyword');
        if (input) input.value = room.forbiddenKeyword;
    }
    renderHostForbidden(S.state);
}

/**
 * 房主展开「👋 打招呼」面板时，按需让后台再向官方读一次最新设置（只读这一次，不恢复后台周期请求）。
 * 只应用最新一次请求且账号/房间一致才生效；未保存草稿不覆盖，仍可继续编辑后保存。
 */
async function refreshHostWelcomeOnOpen() {
    const st0 = S.state;
    if (!st0 || !st0.room || !st0.room.selfIsHost || !S.accountId) return;
    const accId = S.accountId;
    const roomKey = hostGreetingKey(st0);
    const seq = (S.welcomeRefreshSeq || 0) + 1;
    S.welcomeRefreshSeq = seq;
    S.welcomeLoadError = '';
    if (!S.welcomeEditDirty) renderHostGreeting(st0);
    const r = await post('/api/room', { action: 'refreshWelcome', accountId: accId });
    if (S.welcomeRefreshSeq !== seq) return;
    if (!S.state || S.accountId !== accId || hostGreetingKey(S.state) !== roomKey) return;
    if (!r || !r.ok) {
        if (r && r.code !== 'STALE') {
            S.welcomeLoadError = String((r && r.error) || '未知错误');
            if (S.welcomePanelOpen) toast('刷新房主打招呼失败：' + S.welcomeLoadError);
            renderHostGreeting(S.state);
        }
        return;
    }
    const room = S.state.room;
    if (!room) return;
    room.welcomeMessage = String(r.welcomeMessage == null ? '' : r.welcomeMessage);
    room.welcomeLoaded = r.welcomeLoaded !== false;
    S.welcomeLoadError = '';
    if (!S.welcomeEditDirty) {
        const input = $('welcomeMessage');
        if (input) input.value = room.welcomeMessage;
    }
    renderHostGreeting(S.state);
}

function renderMembers(st) {
    const box = $('users');
    if (!box) return;
    box.innerHTML = '';
    const room = st.room;
    const users = (room && room.users) || [];
    const host = room && room.host;
    const selfId = st.profile && st.profile.id;
    const canManage = !!(room && room.selfIsHost);
    const cnt = $('memberCount');
    if (cnt) cnt.textContent = room ? (users.length + ' 人') : '';
    if (!room) {
        const e = document.createElement('div');
        e.className = 'hint';
        e.style.padding = '6px 8px';
        e.textContent = st.mode === 'offline' ? '账号已下线' : '尚未进入房间';
        box.appendChild(e);
        return;
    }
    if (!canManage) {
        const note = document.createElement('div');
        note.className = 'hint';
        note.style.padding = '4px 8px';
        note.textContent = '当前不是房主，只能查看成员（踢人 / 封禁 / 转让需要房主权限）';
        box.appendChild(note);
    }
    if (!users.length) {
        const e = document.createElement('div');
        e.className = 'hint';
        e.style.padding = '6px 8px';
        e.textContent = '还没有成员信息，收到房间事件或快照后会自动同步';
        box.appendChild(e);
        return;
    }
    for (const u of users) {
        const row = document.createElement('div');
        row.className = 'userrow';
        row.style.color = u.color || '';
        const memberKey = u.id || u.name;
        if (canManage && S.selectedMember && S.selectedMember === memberKey) row.classList.add('selected');
        const nm = document.createElement('span');
        nm.className = 'uname';
        nm.textContent = u.name || u.id;
        const rawNameColor = u.color || '';
        nm.dataset.rawNameColor = rawNameColor;
        nm.style.color = themeUserNameColor(rawNameColor, 'member');
        nm.title = (u.name || '') + (u.id ? '\nID: ' + u.id : '') + '\n双击：@ 提及';
        nm.addEventListener('dblclick', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            insertMention(u.name || u.id || '');
        });
        if (canManage) {
            nm.classList.add('tap-select');
            nm.onclick = (ev) => {
                ev.stopPropagation();
                if (!isMobileSideLayout()) return;
                const wasSelected = row.classList.contains('selected');
                box.querySelectorAll('.userrow.selected').forEach(r => r.classList.remove('selected'));
                if (wasSelected) {
                    S.selectedMember = null;
                } else {
                    row.classList.add('selected');
                    S.selectedMember = memberKey;
                }
            };
        }
        row.appendChild(nm);
        if (u.tripcode) {
            const t = document.createElement('span');
            t.className = 'dev tc';
            t.textContent = '#' + u.tripcode;
            t.title = 'Tripcode：' + u.tripcode;
            row.appendChild(t);
        }
        const isHost = host && (host.id === u.id || (host.name && host.name === u.name));
        if (isHost) {
            const tag = document.createElement('span');
            tag.className = 'tag';
            tag.textContent = '房主';
            row.appendChild(tag);
        }
        const dev = deviceText(u.device);
        if (dev) {
            const d = document.createElement('span');
            d.className = 'udev';
            d.textContent = dev;
            d.title = '设备：' + dev;
            row.appendChild(d);
        }
        const isSelf = !!(selfId && u.id === selfId) || !!(st.profile && st.profile.name && st.profile.name === u.name);
        if (canManage && !isSelf && u.id) {
            const ops = document.createElement('span');
            ops.className = 'ops';
            const mk = (text, cls, title, fn) => {
                const b = document.createElement('button');
                b.type = 'button'; b.textContent = text; if (cls) b.className = cls; b.title = title || '';
                b.onclick = (ev) => { ev.stopPropagation(); fn(); };
                return b;
            };
            ops.appendChild(mk('tc', 'op-tc', '复制该成员的 Tripcode', () => {
                if (!u.tripcode) { toast('该成员没有 Tripcode'); return; }
                copyText(u.tripcode);
            }));
            ops.appendChild(mk('踢', 'danger', '踢出房间', () => memberAction('kick', u.name)));
            ops.appendChild(mk('封', 'danger', '封禁', () => memberAction('ban', u.name)));
            ops.appendChild(mk('转', 'op-green', '转让房主（绿色“转”）', () => memberAction('host', u.name)));
            row.appendChild(ops);
        }
        box.appendChild(row);
    }
}
/** 与 CSS 手机端断点保持一致：窄屏或触屏（粗指针） */
function isMobileSideLayout() {
    try { return window.matchMedia('(max-width: 760px), (max-width: 960px) and (pointer: coarse)').matches; }
    catch { return false; }
}


// ============================================================
// 聊天内容渲染
// ============================================================
const DEVICE_MAP = {
    bot: ['🔧', '机器人'], desktop: ['💻', '电脑'], mobile: ['📱', '手机'], tablet: ['📱', '平板'],
    tv: ['📺', '电视'], console: ['🎮', '游戏机'], glass: ['🥽', '眼镜'], watch: ['⌚', '手表']
};
function deviceText(d) {
    if (!d) return '';
    const v = DEVICE_MAP[d];
    return v ? v[0] + ' ' + v[1] : String(d);
}
/** 聊天里设备只显示图标（不写文字名），完整名称放在 title 悬浮提示 */
function deviceIcon(d) {
    if (!d) return '';
    const v = DEVICE_MAP[d];
    return v ? v[0] : '🔌';
}
function fmtTalkTime(ts, fallback) {
    if (Number(ts) > 0) {
        try {
            return new Date(Number(ts)).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' });
        } catch { /* 忽略 */ }
    }
    return fallback || '';
}
/** 日期键：按本地时区 YYYY-MM-DD（用于跨天分隔与导出） */
function dayKeyOfTs(ts) {
    const n = Number(ts);
    if (!Number.isFinite(n) || n <= 0) return '';
    const d = new Date(n);
    if (Number.isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
/** 界面/导出用中文日期：2026年12月21日 */
function fmtChatDate(ts) {
    const n = Number(ts);
    if (!Number.isFinite(n) || n <= 0) return '';
    const d = new Date(n);
    if (Number.isNaN(d.getTime())) return '';
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
}
function renderDateSep(ts) {
    const el = document.createElement('div');
    el.className = 'talk date-sep';
    el.dataset.date = dayKeyOfTs(ts);
    const line = document.createElement('span');
    line.className = 'date-sep-line';
    line.textContent = fmtChatDate(ts) || String(el.dataset.date || '');
    el.appendChild(line);
    return el;
}
/** 依据聊天区里各条消息的时间戳重排居中的日期分隔（跨天 / 每天首条前显示） */
function refreshDateSeparators(box) {
    if (!box) return;
    Array.from(box.children).forEach(n => { if (n.classList && n.classList.contains('date-sep')) n.remove(); });
    let prevKey = '';
    for (const node of Array.from(box.children)) {
        const ts = Number(node.dataset && node.dataset.ts) || 0;
        const key = dayKeyOfTs(ts);
        if (!key) continue;
        if (key !== prevKey) {
            box.insertBefore(renderDateSep(ts), node);
            prevKey = key;
        }
    }
}
function colorForUser(from, fallbackName) {
    const st = S.state;
    const byId = (st && st.colors && st.colors.byId) || {};
    const byName = (st && st.colors && st.colors.byName) || {};
    // 以「成员列表」同一份颜色表（byId/byName）为准，保证聊天框与成员列表一致；
    // 只有当该用户尚未出现在房间颜色表里时，才退回消息自带的颜色。
    const uid = from && from.id ? String(from.id).toLowerCase() : '';
    if (uid && byId[uid]) return byId[uid];
    const nm = String((from && from.name) || fallbackName || '').toLowerCase();
    if (nm && byName[nm]) return byName[nm];
    if (from && from.color) return from.color;
    return '#c4b5fd';
}
// Riso 用户名保色相压深：纸底/侧栏底是浅色，成员颜色原本为深色主题调亮过，
// 亮黄等高亮度名字在内联 style.color 上会直接印到米色纸上；仅在 Riso 下按对比度压深。
const RISO_NAME_BACKGROUND = '#f2ecdf';
const RISO_MEMBER_BACKGROUND = '#ebe3d3';
const RISO_NAME_MIN_CONTRAST = 4.5;

function parseColorHex(hex) {
    let h = String(hex == null ? '' : hex).trim().replace(/^#/, '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}
function rgbLuminance(rgb) {
    const f = v => {
        const n = v / 255;
        return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(rgb.r) + 0.7152 * f(rgb.g) + 0.0722 * f(rgb.b);
}
function contrastRatio(rgb1, rgb2) {
    const l1 = rgbLuminance(rgb1), l2 = rgbLuminance(rgb2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
function rgbToHsl(rgb) {
    const r = rgb.r / 255, g = rgb.g / 255, b = rgb.b / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d) {
        if (max === r) h = ((g - b) / d) % 6;
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h *= 60;
        if (h < 0) h += 360;
    }
    const l = (max + min) / 2;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    return { h, s: s * 100, l: l * 100 };
}
function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s = Math.max(0, Math.min(100, s)) / 100;
    l = Math.max(0, Math.min(100, l)) / 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs((h / 60) % 2 - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
}
function rgbToHex(rgb) {
    const to = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + to(rgb.r) + to(rgb.g) + to(rgb.b);
}
function risoReadableNameColor(color, background, minContrast) {
    const fg = parseColorHex(color);
    const bg = parseColorHex(background);
    if (!fg || !bg) return color;
    const need = Number.isFinite(Number(minContrast)) ? Number(minContrast) : RISO_NAME_MIN_CONTRAST;
    if (contrastRatio(fg, bg) >= need) return color;
    const hsl = rgbToHsl(fg);
    let lo = 0, hi = hsl.l, bestL = 0;
    for (let i = 0; i < 18; i++) {
        const mid = (lo + hi) / 2;
        if (contrastRatio(hslToRgb(hsl.h, hsl.s, mid), bg) >= need) {
            bestL = mid;
            lo = mid;
        } else {
            hi = mid;
        }
    }
    let out = rgbToHex(hslToRgb(hsl.h, hsl.s, bestL));
    let parsed = parseColorHex(out);
    for (let i = 0; parsed && contrastRatio(parsed, bg) < need && bestL > 0 && i < 100; i++) {
        bestL = Math.max(0, bestL - 0.5);
        out = rgbToHex(hslToRgb(hsl.h, hsl.s, bestL));
        parsed = parseColorHex(out);
    }
    return out;
}
function themeUserNameColor(color, surface) {
    if (!color) return color;
    if (!document.documentElement || document.documentElement.getAttribute('data-theme') !== 'riso') return color;
    const bg = surface === 'member' ? RISO_MEMBER_BACKGROUND : RISO_NAME_BACKGROUND;
    return risoReadableNameColor(color, bg, RISO_NAME_MIN_CONTRAST);
}
function readableOn(hex) {
    const h = String(hex || '').replace('#', '');
    if (h.length !== 6) return '#fff';
    const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    if (![r, g, b].every(Number.isFinite)) return '#fff';
    return ((0.299 * r + 0.587 * g + 0.114 * b) / 255) > 0.62 ? '#14121a' : '#fff';
}
/** 状态/成员颜色更新后，把已渲染的聊天名字颜色重新对齐成员列表 */
function recolorChatNames() {
    const box = $('talks');
    if (!box) return;
    for (const nm of box.querySelectorAll('.who .nm')) {
        const from = {
            id: nm.dataset.uid || '',
            name: nm.dataset.name || '',
            color: nm.dataset.fallbackColor || ''
        };
        nm.style.color = themeUserNameColor(colorForUser(from, from.name), 'chat');
    }
    for (const av of box.querySelectorAll('.msg-av')) {
        const from = {
            id: av.dataset.uid || '',
            name: av.dataset.name || '',
            color: av.dataset.fallbackColor || ''
        };
        const nativeUrl = nativeAvatarForChat(av.dataset.icon || '');
        if (nativeUrl) {
            av.classList.add('has-native-avatar');
            av.style.background = 'url("' + nativeUrl + '") center / contain no-repeat';
            av.style.color = 'transparent';
            continue;
        }
        av.classList.remove('has-native-avatar');
        const c = colorForUser(from, from.name);
        // 私聊消息头像反色：文字色与背景色互换
        const dmTalk = av.closest ? av.closest('.talk.dm') : null;
        if (dmTalk) {
            av.style.background = readableOn(c);
            av.style.color = c;
        } else {
            av.style.background = c;
            av.style.color = readableOn(c);
        }
    }
}
/** 主题切换后按当前底色重算成员列表名字颜色；保留原始颜色以便切回深色主题时还原。 */
function recolorMemberNames() {
    const box = $('users');
    if (!box) return;
    for (const nm of box.querySelectorAll('.userrow .uname')) {
        let raw = nm.dataset.rawNameColor;
        if (raw == null) {
            raw = nm.style.color || '';
            nm.dataset.rawNameColor = raw;
        }
        nm.style.color = themeUserNameColor(raw, 'member');
    }
}

function trimUrlTail(raw) {
    let url = String(raw || '');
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
function isImageUrl(rawUrl) {
    try {
        const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(rawUrl) ? rawUrl : 'https://' + rawUrl);
        if (/\.(?:png|jpe?g|gif|webp|bmp|avif|svg|jfif|heic)$/i.test(u.pathname)) return true;
        if (/mmbiz_(?:gif|jpg|jpeg|png|webp)/i.test(u.pathname)) return true;
        const imgTypes = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif', 'svg', 'jfif', 'heic'];
        for (const key of ['format', 'wx_fmt', 'fm', 'type', 'ext']) {
            const val = (u.searchParams.get(key) || '').toLowerCase().replace(/^image\//, '');
            if (imgTypes.includes(val)) return true;
        }
        return false;
    } catch {
        return /\.(?:png|jpe?g|gif|webp|bmp|avif|svg|jfif|heic)(?:[?#]|$)/i.test(rawUrl);
    }
}
/** 单行/无引用文本：把链接变成胶囊；图片链接内联显示缩略图（失败回退为胶囊） */
function appendChatTextInline(container, text) {
    const re = /(https?:\/\/[A-Za-z0-9\-._~:/?#\[\]@!$&()*+,;=%\p{L}\p{N}\p{M}]+|www\.[A-Za-z0-9\-._~:/?#\[\]@!$&()*+,;=%\p{L}\p{N}\p{M}]+)/giu;
    let last = 0, m, imageCount = 0;
    while ((m = re.exec(text))) {
        const start = m.index;
        if (start > last) container.append(document.createTextNode(text.slice(last, start)));
        const raw = m[0];
        const url = trimUrlTail(raw);
        if (url) {
            const href = /^www\./i.test(url) ? 'https://' + url : url;
            let host = '链接';
            try { host = new URL(href).hostname.replace(/^www\./i, '') || host; } catch { /* 忽略 */ }
            const chip = (label) => {
                const link = document.createElement('a');
                link.className = 'chat-link chat-url-chip';
                link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer';
                link.textContent = label; link.title = href;
                return link;
            };
            const image = isImageUrl(url);
            if (image && imageCount < 4) {
                imageCount++;
                const wrap = document.createElement('a');
                wrap.className = 'chat-img-link';
                wrap.href = href; wrap.rel = 'noopener noreferrer';
                wrap.title = '点击放大查看';
                const img = document.createElement('img');
                img.className = 'chat-img';
                img.src = href; img.alt = '图片'; img.loading = 'lazy'; img.decoding = 'async';
                img.referrerPolicy = 'no-referrer';
                img.addEventListener('error', () => {
                    if (wrap.parentNode) wrap.replaceWith(chip('🖼 ' + host));
                });
                // 点击 → 客户端内放大；只有按住 Ctrl/Cmd/Shift 或中键才交给浏览器新开标签
                wrap.addEventListener('click', (ev) => {
                    if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey || ev.button === 1) return;
                    ev.preventDefault();
                    openImageViewer(href);
                });
                wrap.append(img);
                container.append(wrap);
            } else {
                container.append(chip((image ? '🖼 ' : '🔗 ') + host));
            }
            const tail = raw.slice(url.length);
            if (tail) container.append(document.createTextNode(tail));
        } else {
            container.append(document.createTextNode(raw));
        }
        last = start + raw.length;
    }
    if (last < text.length) container.append(document.createTextNode(text.slice(last)));
}

// ============================================================
// 聊天图片放大（客户端内查看：不开新标签页，不依赖图床）
// ============================================================
// 任何图片链接（自己的图床、别人的图床、任意网站）都走同一个查看器；
// 只读 img.src，不重新上传、不下载转存，纯前端显示。
const ImageViewer = {
    root: null, img: null, url: '',
    scale: 1, x: 0, y: 0,
    dragging: false, px: 0, py: 0, moved: false
};

/** 把当前缩放/位移写到 img 上，并更新百分比标签 */
function imageViewerApply() {
    const iv = ImageViewer;
    if (!iv.img) return;
    iv.img.style.transform = 'translate(' + iv.x + 'px,' + iv.y + 'px) scale(' + iv.scale + ')';
    iv.img.style.cursor = iv.dragging ? 'grabbing' : (iv.scale > 1 ? 'grab' : 'zoom-in');
    const lab = iv.root && iv.root.querySelector('.iv-scale');
    if (lab) lab.textContent = Math.round(iv.scale * 100) + '%';
}

/** 缩放（保留 0.1–8 倍；fit=1 表示「适应窗口」） */
function imageViewerZoom(scale) {
    const iv = ImageViewer;
    iv.scale = Math.max(0.1, Math.min(8, scale));
    if (iv.scale <= 1) { iv.x = 0; iv.y = 0; }
    imageViewerApply();
}

/** 1:1 实际像素（用 img 的渲染宽度反推基准宽度） */
function imageViewerActual() {
    const iv = ImageViewer;
    if (!iv.img) return 1;
    const rect = iv.img.getBoundingClientRect();
    const base = rect.width / iv.scale;
    const natural = iv.img.naturalWidth || base;
    return base > 0 ? Math.max(0.1, Math.min(8, natural / base)) : 1;
}

function closeImageViewer() {
    const iv = ImageViewer;
    if (!iv.root) return;
    iv.root.remove();
    iv.root = null; iv.img = null; iv.url = '';
    iv.scale = 1; iv.x = 0; iv.y = 0; iv.dragging = false;
    document.removeEventListener('keydown', imageViewerKey, true);
}

function imageViewerKey(ev) {
    const iv = ImageViewer;
    if (!iv.root) return;
    if (ev.key === 'Escape') { ev.preventDefault(); closeImageViewer(); return; }
    if (ev.key === '+' || ev.key === '=') { ev.preventDefault(); imageViewerZoom(iv.scale * 1.25); return; }
    if (ev.key === '-' || ev.key === '_') { ev.preventDefault(); imageViewerZoom(iv.scale / 1.25); return; }
    if (ev.key === '0') { ev.preventDefault(); imageViewerZoom(1); }
}

/** 打开图片查看器（同一时间只保留一个） */
function openImageViewer(url) {
    const href = String(url || '').trim();
    if (!href) return;
    closeImageViewer();
    const iv = ImageViewer;
    const root = document.createElement('div');
    root.className = 'img-viewer';
    root.innerHTML =
        '<div class="iv-stage"><img class="iv-img" alt="图片" referrerpolicy="no-referrer"></div>'
        + '<div class="iv-bar">'
        + '<button type="button" data-iv="out" title="缩小">－</button>'
        + '<span class="iv-scale">100%</span>'
        + '<button type="button" data-iv="in" title="放大">＋</button>'
        + '<button type="button" data-iv="fit" title="适应窗口">适应</button>'
        + '<button type="button" data-iv="actual" title="原始大小">1:1</button>'
        + '<button type="button" data-iv="open" title="在浏览器中打开">新标签</button>'
        + '<button type="button" data-iv="copy" title="复制图片链接">复制链接</button>'
        + '<button type="button" class="iv-x" data-iv="close" title="关闭">✕</button>'
        + '</div>'
        + '<div class="iv-hint">滚轮缩放 · 拖动移动 · 双击切换 1:1 · Esc 关闭</div>';
    document.body.appendChild(root);
    iv.root = root;
    iv.url = href;
    iv.scale = 1; iv.x = 0; iv.y = 0;
    const img = root.querySelector('.iv-img');
    iv.img = img;
    img.src = href;
    img.addEventListener('error', () => {
        const stage = root.querySelector('.iv-stage');
        if (stage) stage.innerHTML = '<div class="iv-bad">图片加载失败，可能已过期或需要登录<br><span>' + esc(href) + '</span></div>';
    });

    const stage = root.querySelector('.iv-stage');
    stage.addEventListener('mousedown', (ev) => {
        if (ev.button !== 0) return;
        if (iv.scale <= 1.001) return;   // 适应窗口时不拖动，避免整张图被拖歪
        iv.dragging = true; iv.moved = false;
        iv.px = ev.clientX; iv.py = ev.clientY;
        imageViewerApply();
        ev.preventDefault();
    });
    stage.addEventListener('mousemove', (ev) => {
        if (!iv.dragging) return;
        const dx = ev.clientX - iv.px, dy = ev.clientY - iv.py;
        if (Math.abs(dx) + Math.abs(dy) > 3) iv.moved = true;
        iv.x += dx; iv.y += dy;
        iv.px = ev.clientX; iv.py = ev.clientY;
        imageViewerApply();
    });
    stage.addEventListener('mouseup', () => { iv.dragging = false; imageViewerApply(); });
    stage.addEventListener('mouseleave', () => { iv.dragging = false; imageViewerApply(); });
    // 点空白处关闭；点图片本身不关（方便拖动/双击）
    stage.addEventListener('click', (ev) => {
        if (iv.moved) { iv.moved = false; return; }   // 刚拖过，不当作“点空白关闭”
        if (ev.target === stage || ev.target.classList.contains('iv-bad')) closeImageViewer();
    });
    // 双击图片：适应 ↔ 1:1
    img.addEventListener('dblclick', (ev) => {
        ev.preventDefault();
        imageViewerZoom(iv.scale > 1.01 ? 1 : imageViewerActual());
    });
    stage.addEventListener('wheel', (ev) => {
        ev.preventDefault();
        const factor = Math.exp(-(ev.deltaY || 0) / 420);
        imageViewerZoom(iv.scale * factor);
    }, { passive: false });

    root.querySelector('.iv-bar').addEventListener('click', (ev) => {
        const btn = ev.target.closest('[data-iv]');
        if (!btn) return;
        const act = btn.getAttribute('data-iv');
        if (act === 'in') imageViewerZoom(iv.scale * 1.25);
        else if (act === 'out') imageViewerZoom(iv.scale / 1.25);
        else if (act === 'fit') imageViewerZoom(1);
        else if (act === 'actual') imageViewerZoom(imageViewerActual());
        else if (act === 'close') closeImageViewer();
        else if (act === 'copy') copyText(href);
        else if (act === 'open') window.open(href, '_blank', 'noopener,noreferrer');
    });

    document.addEventListener('keydown', imageViewerKey, true);
    imageViewerApply();
}

/** 消息气泡文本：兼容 DRRR 的 Markdown 引用（行首 >）并沿用普通文本的换行与链接/图片胶囊。 */function appendChatText(container, text) {
    const lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    let i = 0;
    while (i < lines.length) {
        const qm = /^>\s?(.*)$/.exec(lines[i]);
        if (qm) {
            const quote = document.createElement('blockquote');
            quote.className = 'chat-quote';
            let first = true;
            while (i < lines.length) {
                const q = /^>\s?(.*)$/.exec(lines[i]);
                if (!q) break;
                if (!first) quote.append(document.createTextNode('\n'));
                appendChatTextInline(quote, q[1]);
                first = false;
                i++;
            }
            container.append(quote);
            continue;
        }
        appendChatTextInline(container, lines[i]);
        // 下一行是引用块时会自然另起一行，不再额外塞换行，避免 pre-wrap 下多出一个空行。
        if (i < lines.length - 1 && !/^>\s?/.test(lines[i + 1])) container.append(document.createTextNode('\n'));
        i++;
    }
}

// ============================================================
// 系统事件里的可点击用户名 → Tripcode 卡片
//   roll / kick / ban / unban 的 to 是“事件目标”而不是私聊对象；
//   进入、离开、掉线、被踢等系统行里的名字都可点击查看对方 Tripcode（有的话）。
// ============================================================
const SYS_NAME_BOUNDARY_RE = /[\s@,.:;!?，。：；！？、（）()\[\]【】「」『』<>《》~～…·\-_/\\|"'“”‘’]/;
function isSysNameBoundary(ch) {
    return !ch || SYS_NAME_BOUNDARY_RE.test(ch);
}
function isRealSysName(name) {
    const n = String(name || '').trim();
    return !!n && n !== '系统' && n !== '?' && n !== '有人' && n !== '未知';
}
/** 把某个系统事件参与者的各种来源（from / toUser / 当前成员列表）合并成一张用户资料 */
function resolveSysUserInfo(name, m) {
    const nm = String(name || '').trim();
    const out = { id: '', name: nm, icon: '', tripcode: '', device: '', color: '' };
    if (!nm) return out;
    const take = (u) => {
        if (!u || typeof u !== 'object') return;
        if (String(u.name || u.nickname || '').trim() !== nm) return;
        for (const k of ['id', 'icon', 'tripcode', 'device', 'color']) {
            if (out[k]) continue;
            const v = String(u[k] == null ? '' : u[k]).trim();
            if (v) out[k] = v;
        }
    };
    if (m) {
        take(m.from);
        take(m.toUser);
        take(m.user);
        if (m.to && typeof m.to === 'object') take(m.to);
    }
    const room = S.state && S.state.room;
    if (room) {
        take(room.host);
        for (const u of (room.users || [])) take(u);
    }
    out.tripcode = out.tripcode.replace(/^#/, '');
    return out;
}
/** 当前系统消息文本里可能出现、应可点击的用户（按名字长度倒序，避免短名字抢先匹配） */
function collectSysActors(m) {
    const type = String(m && m.type || '');
    const raw = [];
    const add = (v) => {
        const nm = typeof v === 'string' ? v.trim() : talkNameOf(v);
        if (!isRealSysName(nm)) return;
        if (!raw.includes(nm)) raw.push(nm);
    };
    if (type === 'roll') {
        add(m.from);
        add(m.toUser);
        add(m.toName || (typeof m.to === 'string' ? m.to : talkNameOf(m.to)));
    } else if (type === 'kick' || type === 'ban' || type === 'unban') {
        // 官方 writeBanKickUnban 把被踢/被封/解封的人放在 to；from 通常是“系统”
        add(m.toUser);
        add(m.toName || (typeof m.to === 'string' ? m.to : talkNameOf(m.to)));
        if (isRealSysName(talkNameOf(m.from))) add(m.from);
    } else {
        add(m.from);
        add(m.toUser);
    }
    return raw.map(name => ({ name, user: resolveSysUserInfo(name, m) }))
        .sort((a, b) => b.name.length - a.name.length);
}
let sysUserCardEl = null;
let sysUserCardAnchor = null;
function ensureSysUserCard() {
    let card = sysUserCardEl && document.body.contains(sysUserCardEl) ? sysUserCardEl : document.getElementById('sysUserCard');
    if (card) { sysUserCardEl = card; return card; }
    card = document.createElement('div');
    card.id = 'sysUserCard';
    card.className = 'user-pop-card';
    card.hidden = true;
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', '用户信息');
    // 静态结构，用户数据一律用 textContent 填入
    card.innerHTML =
        '<div class="uc-head">' +
            '<span class="uc-av" aria-hidden="true"></span>' +
            '<div class="uc-main">' +
                '<div class="uc-name"></div>' +
                '<div class="uc-tags" hidden></div>' +
                '<div class="uc-tc-row">' +
                    '<span class="uc-tc-label">Tripcode</span>' +
                    '<code class="uc-tc"></code>' +
                    '<span class="uc-none"></span>' +
                    '<button type="button" class="uc-copy" title="复制 Tripcode">复制</button>' +
                '</div>' +
            '</div>' +
        '</div>' +
        '<div class="uc-actions">' +
            '<button type="button" class="uc-act uc-history" hidden>查看发言</button>' +
            '<button type="button" class="uc-act uc-whitelist" hidden>加入白名单</button>' +
            '<button type="button" class="uc-act uc-master" hidden>设为主人</button>' +
            '<button type="button" class="uc-act uc-kick" hidden>踢出</button>' +
            '<button type="button" class="uc-act uc-ban" hidden>加入黑名单</button>' +
        '</div>' +
        '<div class="uc-foot">点击名字可再次关闭 · Esc 关闭</div>';
    card.addEventListener('click', (ev) => ev.stopPropagation());
    document.body.appendChild(card);
    sysUserCardEl = card;
    return card;
}
function closeSysUserCard() {
    if (sysUserCardAnchor) {
        sysUserCardAnchor.classList.remove('open');
        sysUserCardAnchor.setAttribute('aria-expanded', 'false');
    }
    sysUserCardAnchor = null;
    if (sysUserCardEl) sysUserCardEl.hidden = true;
}
/** 是否当前登录账号自己（自己不能被加入黑名单） */
function isSelfChatUser(user) {
    const me = (S.state && S.state.profile) || {};
    if (!user || !me) return false;
    if (user.id && me.id && String(user.id).toLowerCase() === String(me.id).toLowerCase()) return true;
    if (user.name && me.name && String(user.name) === String(me.name)) return true;
    return false;
}
/** 当前账号黑名单里是否已有这个用户（名字或 ID 任一命中） */
function banlistHasChatUser(user) {
    const b = S.state && S.state.banlist;
    if (!b || !user) return false;
    if (user.id && Array.isArray(b.ids) && b.ids.some(x => String(x || '').toLowerCase() === String(user.id).toLowerCase())) return true;
    if (user.name && Array.isArray(b.names) && b.names.some(x => String(x || '').toLowerCase() === String(user.name).toLowerCase())) return true;
    return false;
}
/** 成员权限标签：与后端 src/members.js 的标签值一致 */
const MEMBER_TAG_ORDER = ['master', 'protect', 'music', 'aiReply'];
const MEMBER_TAG_LABELS = { master: '主人', protect: '保护', music: '点歌', aiReply: 'AI 回复' };
function memberCleanText(v) { return String(v == null ? '' : v).trim(); }
function memberCleanTripcode(v) { return String(v == null ? '' : v).trim().replace(/^#+/, '').trim(); }
function memberNormalizeTags(tags) {
    const set = new Set(Array.isArray(tags) ? tags.map(t => String(t == null ? '' : t).trim()) : []);
    return MEMBER_TAG_ORDER.filter(t => set.has(t));
}
function memberIdentityKey(m) {
    const tc = memberCleanTripcode(m && m.tripcode);
    if (tc) return 'tc:' + tc;
    const nm = memberCleanText(m && m.name);
    return nm ? 'name:' + nm : '';
}
function memberCloneList(list) {
    return (Array.isArray(list) ? list : []).map(m => ({
        name: memberCleanText(m && m.name),
        tripcode: memberCleanTripcode(m && m.tripcode),
        tags: memberNormalizeTags(m && m.tags)
    }));
}
function stateMembers() {
    return (S.state && Array.isArray(S.state.members)) ? S.state.members : [];
}
/** 与后端 memberHasTag 一致：有 Tripcode 只按 Tripcode，否则按名字完全一致 */
function memberMatchesUser(m, user) {
    if (!m || !user) return false;
    const tags = memberNormalizeTags(m.tags);
    if (tags.includes('master') && !memberCleanTripcode(m.tripcode)) return false;
    const etc = memberCleanTripcode(m.tripcode);
    if (etc) {
        const utc = memberCleanTripcode(user.tripcode);
        return !!utc && etc === utc;
    }
    if (tags.includes('master')) return false;
    const enm = memberCleanText(m.name);
    const unm = memberCleanText(user.name);
    return !!(enm && unm && enm === unm);
}
function memberHasAnyTag(members, user, tag) {
    return (Array.isArray(members) ? members : []).some(m => {
        if (!m || !memberNormalizeTags(m.tags).includes(tag)) return false;
        return memberMatchesUser(m, user);
    });
}
function chatUserHasMemberTag(user, tag) {
    return memberHasAnyTag(stateMembers(), user, tag);
}
function chatUserWhitelisted(user) {
    return chatUserIsMaster(user) || chatUserHasMemberTag(user, 'protect');
}
function chatUserMatches(u, user) {
    if (!u || typeof u !== 'object' || !user) return false;
    if (user.id && u.id) return String(user.id).toLowerCase() === String(u.id).toLowerCase();
    return !!user.name && String(u.name || '') === String(user.name);
}
function chatUserInRoom(user) {
    const room = S.state && S.state.room;
    if (!room || !user) return false;
    if (Array.isArray(room.users) && room.users.some(u => chatUserMatches(u, user))) return true;
    return chatUserMatches(room.host, user);
}
function chatUserIsHost(user) {
    const room = S.state && S.state.room;
    return !!(room && chatUserMatches(room.host, user));
}
function chatUserIsMaster(user) {
    const st = S.state;
    if (!st || st.type !== 'bot' || !user || !memberCleanTripcode(user.tripcode)) return false;
    return chatUserHasMemberTag(user, 'master');
}
/** 用户卡片上的身份/状态标签 */
function buildChatUserTags(user) {
    const tags = [];
    if (!user) return tags;
    if (isSelfChatUser(user)) tags.push({ text: '你自己', kind: 'acc' });
    if (S.state) tags.push(chatUserInRoom(user) ? { text: '在场', kind: 'ok' } : { text: '不在房间', kind: 'muted' });
    if (chatUserIsHost(user)) tags.push({ text: '房主', kind: 'warn' });
    if (chatUserIsMaster(user)) {
        tags.push({ text: '主人', kind: 'acc' });
    } else if (S.state && S.state.type === 'bot') {
        if (chatUserHasMemberTag(user, 'protect')) tags.push({ text: '保护', kind: 'ok' });
        if (chatUserHasMemberTag(user, 'music')) tags.push({ text: '点歌', kind: 'ok' });
        if (chatUserHasMemberTag(user, 'aiReply')) tags.push({ text: 'AI 回复', kind: 'ok' });
    }
    if (banlistHasChatUser(user)) tags.push({ text: '黑名单', kind: 'bad' });
    return tags;
}
/**
 * 快捷增删黑名单后的响应同步：更新内存状态；配置抽屉干净时回填规范化文本，
 * 有未保存草稿时只把本次增删合并进草稿并重新排队保存，不覆盖其他编辑。
 */
function syncBanlistFromShortcut(r, opts) {
    if (!S.state || !r) return;
    const names = Array.isArray(r.names) ? r.names.slice() : [];
    const ids = Array.isArray(r.ids) ? r.ids.slice() : [];
    const lines = Array.isArray(r.lines) ? r.lines.slice() : names.concat(ids);
    S.state.banlist = { names, ids, lines, count: Number(r.count) || names.length + ids.length };
    const ta = $('cfgBanlist');
    if (!ta || listsAutoSave.accountId !== S.accountId) return;
    const keyOf = (v) => String(v == null ? '' : v).trim().toLowerCase();
    const beforeValue = String(ta.value || '');
    const baseline = listsAutoSave.lastSavedPayload.banlist;
    const dirty = !!(listsAutoSave.timers.banlist || listsAutoSave.inFlight.banlist || listsAutoSave.queued.banlist)
        || document.activeElement === ta
        || (baseline !== undefined && baseline !== JSON.stringify({ text: beforeValue }));
    if (!dirty) {
        const text = lines.join('\n');
        ta.value = text;
        listsAutoSave.lastSavedPayload.banlist = JSON.stringify({ text });
        return;
    }
    const o = opts || {};
    const removeKeys = new Set();
    if (o.remove) {
        if (o.remove.id) removeKeys.add(keyOf(o.remove.id));
        if (o.remove.name) removeKeys.add(keyOf(o.remove.name));
    }
    const addValues = [];
    if (o.add) {
        if (o.add.name) addValues.push(String(o.add.name).trim());
        if (o.add.id) addValues.push(String(o.add.id).trim());
    }
    const rows = beforeValue.split(/\r?\n/).map(v => v.trim()).filter(Boolean)
        .filter(v => !removeKeys.has(keyOf(v)));
    const seen = new Set(rows.map(keyOf));
    for (const v of addValues) {
        if (!v || seen.has(keyOf(v))) continue;
        seen.add(keyOf(v));
        rows.push(v);
    }
    ta.value = rows.join('\n');
    scheduleListsAutoSave('banlist');
}
/** 在聊天记录查看器里按发送者打开当前房间的发言记录 */
function viewChatUserHistory(user) {
    const name = String((user && user.name) || '').trim();
    if (!name) { toast('没有可用的用户名，无法筛选发言'); return; }
    const viewer = window.__DRRR_TEMP_LOG_VIEWER__;
    if (!viewer || typeof viewer.open !== 'function') { toast('聊天记录查看器尚未加载'); return; }
    closeSysUserCard();
    viewer.open({ sender: name });
}
/** 把聊天/系统消息里的用户加入黑名单（持久化；房主时由既有机制自动封禁） */
async function addChatUserToBlacklist(user) {
    if (!user) return;
    const payload = {
        id: String(user.id || '').trim(),
        name: String(user.name || '').trim(),
        tripcode: String(user.tripcode || '').replace(/^#/, '').trim()
    };
    if (!payload.id && !payload.name) return;
    if (isSelfChatUser(payload)) { toast('不能把自己加入黑名单'); return; }
    if (chatUserWhitelisted(payload)) { toast('🛡 ' + (payload.name || payload.id) + ' 受白名单保护，不能加入黑名单'); return; }
    const label = payload.name || payload.id;
    const ok = await uiConfirm('把「' + label + '」加入黑名单？房主时进房/发言会自动封禁。', { title: '加入黑名单', okText: '加入', danger: true });
    if (!ok) return;
    const body = { action: 'add', accountId: S.accountId };
    if (payload.id) body.id = payload.id;
    if (payload.name) body.name = payload.name;
    const r = await post('/api/banlist', body);
    if (!r || r.ok === false) {
        toast('加入黑名单失败：' + ((r && r.error) || '未知错误'));
        return;
    }
    syncBanlistFromShortcut(r, { add: payload });
    closeSysUserCard();
    toast((Number(r.added) > 0 ? '已加入黑名单：' : '已在黑名单：') + label);
}
/** 把用户移出黑名单（名字和已知 ID 一起移除） */
async function removeChatUserFromBlacklist(user) {
    if (!user) return;
    const payload = { id: String(user.id || '').trim(), name: String(user.name || '').trim() };
    if (!payload.id && !payload.name) return;
    const label = payload.name || payload.id;
    const ok = await uiConfirm('把「' + label + '」移出黑名单？', { title: '移出黑名单', okText: '移出', danger: true });
    if (!ok) return;
    const body = { action: 'remove', accountId: S.accountId };
    if (payload.id) body.id = payload.id;
    if (payload.name) body.name = payload.name;
    const r = await post('/api/banlist', body);
    if (!r || r.ok === false) {
        toast('移出黑名单失败：' + ((r && r.error) || '未知错误'));
        return;
    }
    syncBanlistFromShortcut(r, { remove: payload });
    closeSysUserCard();
    toast((Number(r.removed) > 0 ? '已移出黑名单：' : '不在黑名单：') + label);
}
/** 从用户卡片给成员气泡加/减「保护」标签（仅 bot 账号） */
async function toggleChatUserWhitelist(user) {
    const st = S.state;
    if (!st || st.type !== 'bot' || !user) return;
    const name = memberCleanText(user.name);
    const tc = memberCleanTripcode(user.tripcode);
    if (!name && !tc) { toast('没有可用的用户信息，无法操作保护白名单'); return; }
    if (isSelfChatUser({ name, tripcode: tc, id: user.id })) { toast('不能把自己加入或移出保护白名单'); return; }
    const target = { name, tripcode: tc };
    if (chatUserIsMaster(target)) { toast('主人自动拥有全部权限，无需加入或移出白名单'); return; }
    const currently = chatUserWhitelisted(target);
    const message = currently
        ? '把「' + (name || tc) + '」移出保护白名单？'
        : ('把「' + (name || tc) + '」加入保护白名单？' + (tc ? '' : '该用户没有 Tripcode，将按名字匹配，改名或同名的人也会受保护。'));
    const ok = await uiConfirm(message, { title: '保护白名单', okText: currently ? '移出' : '加入', danger: currently });
    if (!ok) return;
    try {
        await persistMembers((latest) => {
            const rows = memberCloneList(latest);
            if (currently) {
                for (const m of rows) {
                    if (!memberMatchesUser(m, target)) continue;
                    m.tags = memberNormalizeTags(m.tags).filter(t => t !== 'protect' && t !== 'master');
                }
                return rows.filter(m => memberNormalizeTags(m.tags).length > 0);
            }
            let hit = rows.find(m => memberIdentityKey(m) === memberIdentityKey(target));
            if (!hit) {
                hit = { name, tripcode: tc, tags: [] };
                rows.push(hit);
            }
            const tags = memberNormalizeTags(hit.tags);
            if (!tags.includes('protect')) tags.push('protect');
            hit.tags = memberNormalizeTags(tags);
            return rows;
        });
    } catch (e) {
        toast('保护白名单操作失败：' + ((e && e.message) || String(e)));
        return;
    }
    closeSysUserCard();
    toast((currently ? '已移出保护白名单：' : '已加入保护白名单：') + (name || tc));
}
/** 从聊天用户卡片把成员设为主人（必须有 Tripcode；主人自动拥有全部权限） */
async function setChatUserMaster(user) {
    const st = S.state;
    if (!st || st.type !== 'bot' || !user) return;
    const name = memberCleanText(user.name);
    const tc = memberCleanTripcode(user.tripcode);
    if (!tc) { toast('设为主人需要对方有 Tripcode'); return; }
    const target = { name, tripcode: tc };
    if (isSelfChatUser({ name, tripcode: tc, id: user.id })) { toast('不能把自己设为主人'); return; }
    if (chatUserIsMaster(target)) { toast('对方已经是主人'); return; }
    const label = name || ('#' + tc);
    const ok = await uiConfirm('把「' + label + '」设为主人？主人可执行 /房主、/封禁 等管理指令，并自动拥有保护、点歌、AI 回复权限。', { title: '设为主人', okText: '设为主人' });
    if (!ok) return;
    try {
        await persistMembers((latest) => {
            const rows = memberCloneList(latest);
            const key = memberIdentityKey(target);
            let hit = rows.find(m => memberIdentityKey(m) === key);
            if (!hit) {
                hit = { name, tripcode: tc, tags: [] };
                rows.push(hit);
            }
            hit.tags = memberNormalizeTags(hit.tags.concat('master'));
            return rows;
        });
    } catch (e) {
        toast('设为主人失败：' + ((e && e.message) || String(e)));
        return;
    }
    closeSysUserCard();
    toast('已设为主人：' + label);
}
function showSysUserCard(anchor, user) {
    const card = ensureSysUserCard();
    const u = user || {};
    const nm = u.name || (anchor && anchor.dataset.name) || '';
    const tc = String(u.tripcode || '').replace(/^#/, '').trim();
    const color = colorForUser(u, nm);
    const av = card.querySelector('.uc-av');
    if (av) {
        const nativeUrl = nativeAvatarForChat(u.icon);
        if (nativeUrl) {
            av.classList.add('has-native-avatar');
            av.textContent = '';
            av.style.background = 'url("' + nativeUrl + '") center / contain no-repeat';
            av.style.color = 'transparent';
        } else {
            av.classList.remove('has-native-avatar');
            av.textContent = String(nm || '?').trim().charAt(0).toUpperCase() || '?';
            av.style.background = color;
            av.style.color = readableOn(color);
        }
    }
    const nameEl = card.querySelector('.uc-name');
    if (nameEl) nameEl.textContent = nm || '未知用户';
    const tcEl = card.querySelector('.uc-tc');
    const noneEl = card.querySelector('.uc-none');
    const copyBtn = card.querySelector('.uc-copy');
    if (tcEl) { tcEl.textContent = tc ? '#' + tc : ''; tcEl.hidden = !tc; }
    if (noneEl) {
        noneEl.hidden = !!tc;
        noneEl.textContent = tc ? '' : ((u.id || u.icon || u.device) ? '该用户没有设置 Tripcode' : '未记录到该用户的 Tripcode');
    }
    if (copyBtn) {
        copyBtn.hidden = !tc;
        copyBtn.onclick = (ev) => { ev.stopPropagation(); copyText(tc); };
    }
    const target = { id: String(u.id || '').trim(), name: nm, tripcode: tc };
    const self = isSelfChatUser(target);
    const hasTarget = !!(target.id || target.name);
    const eligible = hasTarget && !self;
    const whitelisted = eligible && chatUserWhitelisted(target);
    const already = eligible && banlistHasChatUser(target);
    const inRoom = eligible && chatUserInRoom(target);
    const isHost = !!(S.state && S.state.room && S.state.room.selfIsHost);
    const isBot = !!(S.state && S.state.type === 'bot');

    const tagsBox = card.querySelector('.uc-tags');
    if (tagsBox) {
        tagsBox.textContent = '';
        const tags = buildChatUserTags(target);
        for (const tag of tags) {
            const el = document.createElement('span');
            el.className = 'uc-tag uc-tag-' + tag.kind;
            el.textContent = tag.text;
            tagsBox.appendChild(el);
        }
        tagsBox.hidden = !tags.length;
    }

    const historyBtn = card.querySelector('.uc-history');
    if (historyBtn) {
        historyBtn.hidden = !target.name;
        historyBtn.onclick = (ev) => {
            ev.stopPropagation();
            viewChatUserHistory(target);
        };
    }
    const whiteBtn = card.querySelector('.uc-whitelist');
    if (whiteBtn) {
        const canWhitelist = eligible && isBot && !!target.name;
        whiteBtn.hidden = !canWhitelist;
        whiteBtn.textContent = whitelisted ? '移出白名单' : '加入白名单';
        whiteBtn.onclick = (ev) => {
            ev.stopPropagation();
            if (whiteBtn.disabled) return;
            toggleChatUserWhitelist(target);
        };
    }
    const masterBtn = card.querySelector('.uc-master');
    if (masterBtn) {
        const canMaster = eligible && isBot && !!target.tripcode && !chatUserIsMaster(target);
        masterBtn.hidden = !canMaster;
        masterBtn.onclick = (ev) => {
            ev.stopPropagation();
            if (masterBtn.disabled) return;
            setChatUserMaster(target);
        };
    }
    const kickBtn = card.querySelector('.uc-kick');
    if (kickBtn) {
        const canKick = eligible && isHost && inRoom;
        kickBtn.hidden = !canKick;
        kickBtn.onclick = (ev) => {
            ev.stopPropagation();
            if (kickBtn.disabled) return;
            closeSysUserCard();
            memberAction('kick', target.id || target.name, target.name || target.id);
        };
    }
    const banBtn = card.querySelector('.uc-ban');
    if (banBtn) {
        banBtn.hidden = !eligible;
        if (already) {
            banBtn.disabled = false;
            banBtn.textContent = '移出黑名单';
        } else if (whitelisted) {
            banBtn.disabled = true;
            banBtn.textContent = '白名单内';
        } else {
            banBtn.disabled = !eligible;
            banBtn.textContent = '加入黑名单';
        }
        banBtn.onclick = (ev) => {
            ev.stopPropagation();
            if (banBtn.disabled) return;
            if (banlistHasChatUser(target)) removeChatUserFromBlacklist(target);
            else addChatUserToBlacklist(target);
        };
    }
    const actions = card.querySelector('.uc-actions');
    if (actions) {
        const buttons = [historyBtn, whiteBtn, kickBtn, banBtn].filter(Boolean);
        actions.hidden = !buttons.some(b => !b.hidden);
    }
    closeSysUserCard();
    sysUserCardAnchor = anchor;
    if (anchor) {
        anchor.classList.add('open');
        anchor.setAttribute('aria-expanded', 'true');
    }
    card.hidden = false;
    // 先显示再量尺寸，贴着名字下方（下方不够则翻到上方），并限制在视口内
    if (anchor && anchor.getBoundingClientRect) {
        const r = anchor.getBoundingClientRect();
        const cw = card.offsetWidth || 260;
        const ch = card.offsetHeight || 100;
        const gap = 8;
        let left = r.left + r.width / 2 - cw / 2;
        left = Math.max(gap, Math.min((window.innerWidth || cw) - cw - gap, left));
        let top = r.bottom + 6;
        if (top + ch > (window.innerHeight || 0) - gap) top = Math.max(gap, r.top - ch - 6);
        card.style.left = Math.round(left) + 'px';
        card.style.top = Math.round(top) + 'px';
    }
}
function toggleSysUserCard(anchor, user) {
    if (sysUserCardAnchor === anchor && sysUserCardEl && !sysUserCardEl.hidden) { closeSysUserCard(); return; }
    showSysUserCard(anchor, user);
}
function makeSysUserNameEl(actor) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sys-user';
    btn.textContent = actor.name;
    btn.dataset.name = actor.name;
    if (actor.user && actor.user.id) btn.dataset.uid = actor.user.id;
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', '查看 ' + actor.name + (actor.user && actor.user.tripcode ? ' 的 Tripcode' : ' 的用户信息'));
    btn.title = actor.user && actor.user.tripcode ? '点击查看 Tripcode #' + actor.user.tripcode : '点击查看用户信息';
    btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        toggleSysUserCard(btn, actor.user || { name: actor.name });
        if (btn.classList.contains('open')) {
            const copyBtn = sysUserCardEl && sysUserCardEl.querySelector('.uc-copy');
            if (copyBtn && !copyBtn.hidden) { try { copyBtn.focus({ preventScroll: true }); } catch { /* 忽略 */ } }
        }
    });
    return btn;
}
let songPopupAnchor = null;
let songPopupReqSeq = 0;

/** 从聊天事件里的 music 对象提取歌曲信息卡需要的字段。 */
function songPopupInfo(music) {
    if (!music) return null;
    if (typeof music === 'string') music = { name: music };
    const srcRaw = String(music.source || music.provider || music.platform || '').trim();
    const src = srcRaw.toLowerCase();
    let artist = music.artist ?? music.artists ?? music.ar ?? (music.info && (music.info.artists || music.info.singer || music.info.artist)) ?? '';
    if (Array.isArray(artist)) artist = artist.map(a => (typeof a === 'string' ? a : ((a && (a.name || a.nickname)) || ''))).filter(Boolean).join(' / ');
    else if (artist && typeof artist === 'object') artist = artist.name || artist.nickname || '';
    else artist = String(artist || '').trim();
    const name = String(music.name || music.song || music.title || '').trim();
    const album = String(music.album || (music.albumInfo && music.albumInfo.name) || (music.al && music.al.name) || '').trim();
    const cover = String(music.cover || music.pic || music.picture || music.albumCover || music.coverUrl ||
        (music.album && (music.album.picUrl || music.album.cover)) || (music.al && music.al.picUrl) || '').trim();
    // 与最下方音乐栏的「打开源」保持同一取链接顺序：shareURL → url → playURL
    const rawLink = music.shareURL || music.url || music.playURL || music.share || music.link ||
        (music.info && (music.info.shareURL || music.info.url || music.info.playURL)) || '';
    let link = String(rawLink || '').trim();
    if (link.startsWith('//')) link = 'https:' + link;
    else if (link.startsWith('/')) link = 'https://drrr.com' + link;
    if (link && !/^https?:\/\//i.test(link)) link = '';
    const lowerLink = link.toLowerCase();
    let sourceLabel = '';
    if (src === 'netease' || src === 'wy' || src === '163' || src.includes('netease') || /(^|\.)music\.163\.com\//.test(lowerLink)) sourceLabel = '网易云音乐';
    else if (src.includes('qq') || /(^|\.)y\.qq\.com\//.test(lowerLink) || /(^|\.)qq\.com\//.test(lowerLink)) sourceLabel = 'QQ 音乐';
    else if (srcRaw) sourceLabel = srcRaw;
    return {
        name: name || '未知歌曲',
        artist,
        album,
        cover,
        link,
        source: src,
        sourceLabel,
        id: music.id || music.songmid || music.mid || '',
        raw: music
    };
}
function closeSongPopup() {
    const old = $('songPopupCard');
    if (old) old.remove();
    songPopupAnchor = null;
}
function positionSongPopup(card, anchor) {
    if (!card || !anchor || !anchor.getBoundingClientRect) return;
    const r = anchor.getBoundingClientRect();
    const cw = card.offsetWidth || 280;
    const ch = card.offsetHeight || 160;
    const vw = window.innerWidth || document.documentElement.clientWidth || 800;
    const vh = window.innerHeight || document.documentElement.clientHeight || 600;
    const gap = 8, margin = 8;
    let left = r.left + r.width / 2 - cw / 2;
    left = Math.max(margin, Math.min(left, vw - cw - margin));
    let top = r.bottom + gap;
    if (top + ch + margin > vh) top = r.top - ch - gap;
    top = Math.max(margin, Math.min(top, vh - ch - margin));
    card.style.left = Math.round(left) + 'px';
    card.style.top = Math.round(top) + 'px';
}
function setSongPopupCover(coverBox, url, name) {
    if (!coverBox) return;
    coverBox.innerHTML = '';
    if (!url) { coverBox.hidden = true; return; }
    coverBox.hidden = false;
    const img = document.createElement('img');
    img.src = url;
    img.alt = name || '';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => {
        coverBox.hidden = true;
        coverBox.innerHTML = '';
    });
    coverBox.appendChild(img);
}
function openSongPopup(music, anchor) {
    const info = songPopupInfo(music);
    if (!info) return;
    // 再次点击同一歌名（同一锚点）视为点击该处收起卡片
    if (anchor && songPopupAnchor === anchor && $('songPopupCard')) {
        closeSongPopup();
        return;
    }
    closeSongPopup();
    const reqId = ++songPopupReqSeq;
    const card = document.createElement('div');
    card.id = 'songPopupCard';
    card.className = 'song-pop-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', '歌曲信息');

    const coverBox = document.createElement('div');
    coverBox.className = 'song-pop-cover';
    coverBox.hidden = true;
    card.appendChild(coverBox);
    if (info.cover) setSongPopupCover(coverBox, info.cover, info.name);

    const title = document.createElement('div');
    title.className = 'song-pop-title';
    title.textContent = info.name;
    title.title = info.name;
    card.appendChild(title);

    const artist = document.createElement('div');
    artist.className = 'song-pop-artist';
    artist.textContent = info.artist || '未知歌手';
    card.appendChild(artist);

    const meta = document.createElement('div');
    meta.className = 'song-pop-meta';
    if (info.album) {
        const album = document.createElement('span');
        album.textContent = '专辑：' + info.album;
        meta.appendChild(album);
    }
    const source = document.createElement('span');
    source.className = 'song-pop-source';
    source.appendChild(document.createTextNode('播放源：'));
    if (info.sourceLabel) source.appendChild(document.createTextNode(info.sourceLabel));
    if (info.link) {
        if (info.sourceLabel) source.appendChild(document.createTextNode(' · '));
        const a = document.createElement('a');
        a.href = info.link;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = info.link;
        a.title = info.link;
        a.className = 'song-pop-source-link';
        source.appendChild(a);
    } else if (!info.sourceLabel) {
        source.appendChild(document.createTextNode('未知来源'));
    }
    meta.appendChild(source);
    card.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'song-pop-actions';
    const favBtn = document.createElement('button');
    favBtn.type = 'button';
    favBtn.className = 'song-pop-fav';
    const syncFavBtn = () => {
        const on = isMusicFav(info.raw);
        favBtn.classList.toggle('on', on);
        favBtn.textContent = on ? '★ 已收藏' : '☆ 收藏';
        favBtn.title = on ? '点击取消收藏' : '点击加入收藏';
    };
    syncFavBtn();
    favBtn.addEventListener('click', async () => {
        await toggleMusicFavorite(info.raw, favBtn);
        syncFavBtn();
    });
    actions.appendChild(favBtn);
    card.appendChild(actions);

    card.addEventListener('click', ev => { if (ev && ev.stopPropagation) ev.stopPropagation(); });
    document.body.appendChild(card);
    songPopupAnchor = anchor || null;
    card.style.visibility = 'hidden';
    positionSongPopup(card, anchor);
    card.style.visibility = '';
    if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
            if (card.isConnected) positionSongPopup(card, anchor);
        });
    }

    // 封面与搜索使用同一组音源（网易云 / QQ 音乐）读取；没有封面就保持隐藏不占位
    if (!info.cover) {
        const qs = new URLSearchParams();
        if (info.source) qs.set('source', info.source);
        if (info.id) qs.set('id', String(info.id));
        if (info.name) qs.set('name', info.name);
        if (info.artist) qs.set('artist', info.artist);
        apiGet('/api/music/cover?' + qs.toString()).then(r => {
            if (!card.isConnected || reqId !== songPopupReqSeq) return;
            const cover = r && r.ok ? String(r.cover || '').trim() : '';
            if (cover) setSongPopupCover(coverBox, cover, info.name);
        }).catch(() => { /* 无封面就不显示 */ });
    }
}
function handleSongPopupEscape(ev) {
    if (ev.key === 'Escape') closeSongPopup();
}
function repositionSongPopup() {
    const card = $('songPopupCard');
    if (!card) return;
    if (!songPopupAnchor || !songPopupAnchor.isConnected) { closeSongPopup(); return; }
    positionSongPopup(card, songPopupAnchor);
}
document.addEventListener('keydown', handleSongPopupEscape);
document.addEventListener('click', (ev) => {
    const card = $('songPopupCard');
    if (!card) return;
    if (card.contains(ev.target)) return;
    closeSongPopup();
});
window.addEventListener('scroll', repositionSongPopup, true);
window.addEventListener('resize', repositionSongPopup);

/** 把音乐/加入队列系统行里的歌名替换成可点击按钮，点击在歌名旁打开漂浮歌曲信息卡。 */
function decorateMusicSongLink(root, m) {
    if (!root || !m || !m.music) return;
    if (m.type !== 'music' && m.type !== 'playlist-add') return;
    const label = talkMusicLabel(m.music);
    if (!label) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    let node = walker.nextNode();
    while (node) {
        const idx = node.nodeValue.indexOf(label);
        if (idx >= 0) {
            const before = node.nodeValue.slice(0, idx);
            const after = node.nodeValue.slice(idx + label.length);
            const frag = document.createDocumentFragment();
            if (before) frag.appendChild(document.createTextNode(before));
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'sys-song-link';
            btn.textContent = label;
            btn.title = '点击查看歌曲信息与收藏';
            btn.addEventListener('click', (ev) => {
                if (ev && ev.stopPropagation) ev.stopPropagation();
                openSongPopup(m.music, btn);
            });
            frag.appendChild(btn);
            if (after) frag.appendChild(document.createTextNode(after));
            if (node.parentNode) node.parentNode.replaceChild(frag, node);
            return;
        }
        node = walker.nextNode();
    }
}

/** 把系统行文本里的参与者名字替换成可点击按钮，其余保持纯文本 */
function appendInteractiveSysText(line, text, m, timeStr) {
    if (timeStr) {
        const ts = document.createElement('span');
        ts.className = 'tstamp';
        ts.textContent = timeStr;
        line.appendChild(ts);
        line.appendChild(document.createTextNode(' '));
    }
    const s = String(text == null ? '' : text);
    const actors = collectSysActors(m);
    let i = 0, buf = '';
    const flush = () => { if (buf) { line.appendChild(document.createTextNode(buf)); buf = ''; } };
    while (i < s.length) {
        let hit = null;
        for (const a of actors) {
            const n = a.name.length;
            if (!n || i + n > s.length) continue;
            if (s.startsWith(a.name, i) && isSysNameBoundary(s[i - 1]) && isSysNameBoundary(s[i + n])) { hit = a; break; }
        }
        if (hit) {
            flush();
            line.appendChild(makeSysUserNameEl(hit));
            i += hit.name.length;
        } else {
            buf += s[i];
            i++;
        }
    }
    flush();
    if (!line.childNodes.length) line.textContent = s;
}
document.addEventListener('click', (ev) => {
    if (!sysUserCardEl || sysUserCardEl.hidden) return;
    if (sysUserCardEl.contains(ev.target)) return;
    if (ev.target && ev.target.closest && ev.target.closest('.sys-user')) return;
    closeSysUserCard();
});
document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && sysUserCardEl && !sysUserCardEl.hidden) closeSysUserCard();
});
document.addEventListener('copy', handleChatQuoteCopy);
window.addEventListener('resize', closeSysUserCard);
window.addEventListener('scroll', () => { if (sysUserCardEl && !sysUserCardEl.hidden) closeSysUserCard(); }, true);

const SYSTEM_TYPES = new Set(['join', 'leave', 'timeout', 'new-host', 'knock', 'system', 'system-me', 'user-profile', 'host', 'roll', 'kick', 'ban', 'unban', 'room-profile', 'welcome']);
function talkNameOf(v) {
    if (!v) return '';
    if (typeof v === 'string') return v.trim();
    if (typeof v === 'object') return String(v.name || v.nickname || '').trim();
    return '';
}
function talkMentionOf(name) {
    const n = String(name || '').trim();
    if (!n || n === '系统' || n === '?' || n === '有人') return '';
    return '@' + n;
}
function talkPlaylistName(p) {
    if (!p) return '';
    if (typeof p === 'string') return p.trim();
    return String(p.name || p.title || '').trim();
}
function talkMusicLabel(music) {
    if (!music) return '';
    if (typeof music === 'string') return music.trim();
    let artist = music.artists ?? music.artist ?? music.ar;
    if (Array.isArray(artist)) artist = artist.map(a => (typeof a === 'string' ? a : ((a && (a.name || a.nickname)) || ''))).filter(Boolean).join(' / ');
    else if (artist && typeof artist === 'object') artist = artist.name || artist.nickname || '';
    else artist = String(artist || '').trim();
    const name = String(music.name || music.song || music.title || '').trim();
    if (!name) return artist;
    if (!artist || name.includes(artist)) return name;
    return name + ' - ' + artist;
}
function talkMusicEventText(type, m) {
    const label = talkMusicLabel(m.music);
    const plName = talkPlaylistName(m.playlist);
    const actor = talkNameOf(m.from);
    const actorAt = talkMentionOf(actor) || '有人';
    if (type === 'music') {
        if (!label && !plName) return '';
        return actorAt + ' 分享了' + (label ? '「' + label + '」' : '歌曲') + (plName ? '（来自「' + plName + '」）' : '');
    }
    if (type === 'playlist-add') {
        if (!label && !plName) return '';
        return actorAt + ' 把' + (label ? '「' + label + '」' : '歌曲') + '加入了' + (plName ? '「' + plName + '」' : '') + '播放队列';
    }
    if (type === 'playlist') {
        if (!label && !plName) return '';
        return actorAt + ' 分享了歌单「' + (plName || label) + '」';
    }
    return '';
}
function localizeTalkEventText(raw, m) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s) return '';
    const type = m.type || '';
    const actor = talkNameOf(m.from);
    const actorIsSystem = !actor || actor === '系统' || actor === '?';
    const actorText = actorIsSystem ? '有人' : actor;
    const actorAt = actorIsSystem ? '有人' : (talkMentionOf(actor) || actor);
    const rawTarget = talkNameOf(m.to);
    const target = rawTarget && rawTarget !== '系统' && rawTarget !== '?' ? rawTarget : '';
    const label = talkMusicLabel(m.music);
    const plName = talkPlaylistName(m.playlist);
    const desc = String(m.description || '').trim();
    const who = target || (!actorIsSystem ? actor : '') || '有人';
    const whoAt = who === '有人' ? '有人' : '@' + who;

    switch (s) {
        case 'Someone is knocking the door.': return '🚪 有人 在敲门';
        case '{1} logged in.': return '👉 ' + actorText + ' 加入了房间';
        case '{1} logged out.': return '👈 ' + actorText + ' 离开了房间';
        case '{1} timeout.': return '⏱️ ' + actorText + ' 连接超时';
        case '{1} lost the connection.': return '⏱️ ' + who + ' 掉线了';
        case '{1} is a new host.': return '👑 ' + actorText + ' 成为了新房主';
        case '{1} set the room topic: {2}': return '📝 ' + actorAt + ' 修改了房间主题' + (desc ? '：' + desc : '');
        case '{1} has rolled @{2}': return '🎲 ' + actorAt + ' 掷出了 @' + (target || '有人');
        case '{1} was kicked.': return '👢 ' + whoAt + ' 被踢出了房间';
        case '{1} was banned.': return '⛔ ' + whoAt + ' 被封禁';
        case '{1} was unbanned.': return '✅ ' + whoAt + ' 被解封';
        case 'Banned {1}.': return target ? '⛔ @' + target + ' 被封禁' : '⛔ 封禁了一名成员';
        case 'Unbanned @{1}.': return target ? '✅ @' + target + ' 被解封' : '✅ 解封了一名成员';
        case '{1} shared {2}': return actorAt + ' 分享了' + (label ? '「' + label + '」' : '歌曲');
        case '{1} shared {2} from {3}': return actorAt + ' 分享了' + (label ? '「' + label + '」' : '歌曲') + (plName ? '（来自「' + plName + '」）' : '');
        case '{1} added {2} to {3}': return actorAt + ' 把' + (label ? '「' + label + '」' : '歌曲') + '加入了' + (plName ? '「' + plName + '」' : '') + '播放队列';
        case 'Song from play queue is missing information.': return '⚠️ 播放队列中的歌曲缺少信息';
        case 'Queue Stopped. /skip to continue.': return '⏹️ 播放队列已停止（发送 /skip 继续）';
        case 'Playlist finished': return '🎵 播放列表已结束';
        case 'Skipped to next song.': return '⏭️ 已跳到下一首歌';
        default: break;
    }
    if (/\{\d+\}/.test(s)) {
        const args = [actorAt, target || label || desc || '…', plName || '…'];
        return s.replace(/\{(\d+)\}/g, (x, n) => {
            const v = args[Number(n) - 1];
            return v != null && String(v).trim() ? String(v) : '…';
        });
    }
    return s;
}
function finalizeTalkMessage(m) {
    const type = m.type || 'message';
    const fromName = talkNameOf(m.from);
    // 换房分隔条：原样保留后端写入的「已切换至房间【…】」
    if (type === 'room-switch') return String(m.message || '');
    if (type === 'self-join') return String(m.message || '加入了房间');
    if (type === 'message' || type === 'me') {
        let text = m.message || '';
        if (m.systemMe) return '';
        if (m.url && !text.includes(m.url)) text = text ? text + ' ' + m.url : m.url;
        return text;
    }
    const special = talkMusicEventText(type, m);
    if (special) return special;
    let text = localizeTalkEventText(m.message || '', m);
    if (!text) {
        if (type === 'join' && fromName) text = '👉 ' + fromName + ' 加入了房间';
        else if (type === 'leave' && fromName) text = '👈 ' + fromName + ' 离开了房间';
        else if (type === 'timeout' && fromName) text = '⏱️ ' + fromName + ' 连接超时';
        else if (type === 'new-host' && fromName) text = '👑 ' + fromName + ' 成为了新房主';
    }
    return text;
}
function fromLiveTalk(t) {
    const from = t.from && typeof t.from === 'object' ? t.from : (t.from ? { name: String(t.from) } : null);
    let ts = Number(t.time) || Date.now();
    if (ts > 0 && ts < 1e12) ts *= 1000; // 兼容秒级时间戳
    let message = t.message != null ? String(t.message) : '';
    if (t.type === 'me' && t.content && typeof t.content === 'string') message = t.content;
    const key = t.id ? 'id:' + t.id : 'live:' + ts + ':' + ((from && (from.id || from.name)) || '') + ':' + message.slice(0, 40);
    const type = t.type || 'message';
    const m = {
        key, id: t.id || '', ts, type, message, from, rawMessage: t.rawMessage || '',
        systemMe: !!t.systemMe, self: !!t.self, to: t.to || '', toName: t.toName || '',
        toUser: (t.toUser && typeof t.toUser === 'object') ? t.toUser : null,
        // 只有普通消息/动作带 to 才是私聊；roll/kick/ban 等的 to 是事件目标，绝不能标成私聊
        secret: !!t.secret || ((type === 'message' || type === 'me') && !!t.to && type !== 'room-switch'),
        loudness: t.loudness, device: t.device || (from && from.device) || '',
        url: typeof t.url === 'string' ? t.url : '', music: t.music || null, playlist: t.playlist || null,
        description: t.description || '',
        intervals: Array.isArray(t.intervals) ? t.intervals : null
    };
    m.message = finalizeTalkMessage(m);
    return m;
}
function fromHistoryItem(it) {
    if (!it) return null;
    let ts = Number(it.ts) || Date.now();
    if (ts > 0 && ts < 1e12) ts *= 1000;
    const from = it.from && typeof it.from === 'object' ? it.from : (it.from ? { name: String(it.from) } : null);
    let message = it.message != null ? String(it.message) : '';
    if (it.message == null && it.content) {
        const c = String(it.content);
        const mm = c.match(/^\[[^\]]*\]\s*[^:：]*[:：]\s?([\s\S]*)$/);
        message = mm ? mm[1] : c;
    }
    const key = it.id ? 'id:' + it.id : 'h:' + (it.key || (ts + ':' + message.slice(0, 40)));
    const type = it.type || 'message';
    const m = {
        key, id: it.id || '', ts, type, message, from, rawMessage: it.rawMessage || '',
        systemMe: false, self: !!it.self, to: it.to || '', toName: it.toName || '',
        toUser: (it.toUser && typeof it.toUser === 'object') ? it.toUser : null,
        secret: !!it.secret || ((type === 'message' || type === 'me') && !!it.to && type !== 'room-switch'),
        loudness: it.loudness, device: it.device || (from && from.device) || '',
        url: typeof it.url === 'string' ? it.url : '', music: it.music || null, playlist: it.playlist || null,
        description: it.description || ''
    };
    m.message = finalizeTalkMessage(m);
    return m;
}
function renderTalkNode(m) {
    const el = document.createElement('div');
    el.dataset.ts = String(m.ts || 0);
    el.dataset.key = m.key || '';

    // 自己加入房间的位置标记（在房间历史之后、最新消息之前）
    if (m.type === 'self-join') {
        el.className = 'talk self-join';
        const line = document.createElement('div');
        line.className = 'self-join-line';
        line.textContent = m.message || '加入了房间';
        el.appendChild(line);
        return el;
    }

    // 换房分隔：醒目的「已切换至房间【…】」（不属于系统消息，不参与普通灰条排版）
    if (m.type === 'room-switch') {
        el.className = 'talk room-sep';
        const line = document.createElement('div');
        line.className = 'room-sep-line';
        line.textContent = m.message || '已切换至房间';
        el.appendChild(line);
        return el;
    }

    const from = m.from;
    const fromName = (from && from.name) || (m.self && S.state && S.state.profile && S.state.profile.name) || '';
    const isPseudoSystem = !!(from && !from.id && from.name === '系统');
    const isSystem = SYSTEM_TYPES.has(m.type) || isPseudoSystem || (!fromName && !m.self && m.type !== 'me');
    const isMe = m.type === 'me';
    const quiet = m.loudness === 3 && !isSystem;
    const dmToLabel = m.toName || talkNameOf(m.to) || (typeof m.to === 'string' ? m.to : '') || '';
    const dm = !!(m.secret || m.to || m.toName) && !isSystem;
    let cls = 'talk';
    if (m.self) cls += ' self';
    if (quiet) cls += ' quiet';
    if (dm) cls += ' dm';
    if (isMe && !isSystem) cls += ' me';
    if (isSystem) cls += ' system';
    el.className = cls;
    if (dm) el.dataset.dm = '1';

    const timeStr = fmtTalkTime(m.ts, m.time || '');
    if (isSystem) {
        const line = document.createElement('div');
        line.className = 'sysline';
        let text = m.message || '';
        if (!text && fromName) {
            if (m.type === 'join') text = '👉 ' + fromName + ' 加入了房间';
            else if (m.type === 'leave') text = '👈 ' + fromName + ' 离开了房间';
            else if (m.type === 'timeout') text = '⏱️ ' + fromName + ' 连接超时';
            else if (m.type === 'new-host') text = '👑 房主转移给 ' + fromName;
            else text = '[' + m.type + ']';
        }
        if (m.type === 'join' && fromName && (!text || !/加入|登录/.test(text))) text = '👉 ' + fromName + ' 加入了房间';
        if (m.type === 'leave' && fromName && (!text || !/离开|退出|超时|掉线|断开|踢/.test(text))) text = '👈 ' + fromName + ' 离开了房间';
        if (m.type === 'timeout' && fromName && (!text || !/超时|掉线|断开/.test(text))) text = '⏱️ ' + fromName + ' 连接超时';
        if (!text) text = '[' + m.type + ']';
        appendInteractiveSysText(line, text, m, timeStr);
        el.appendChild(line);
        decorateMusicSongLink(el, m);
        return el;
    }

    const userColor = colorForUser(from, fromName);
    const avatar = document.createElement('div');
    avatar.className = 'msg-av';
    avatar.dataset.icon = (from && from.icon) || '';
    avatar.textContent = String(fromName || (m.self ? '我' : '?')).trim().charAt(0).toUpperCase() || '?';
    const avatarNativeUrl = nativeAvatarForChat(avatar.dataset.icon);
    if (avatarNativeUrl) {
        avatar.classList.add('has-native-avatar');
        avatar.style.background = 'url("' + avatarNativeUrl + '") center / contain no-repeat';
        avatar.style.color = 'transparent';
    } else {
        // 私聊消息头像反色（文字色 / 背景色互换）
        if (dm) {
            avatar.style.background = readableOn(userColor);
            avatar.style.color = userColor;
        } else {
            avatar.style.background = userColor;
            avatar.style.color = readableOn(userColor);
        }
    }
    avatar.title = (fromName || '') + '\n单击：在输入框插入 @' + (fromName || '') + ' · 双击：进入私聊';
    avatar.style.cursor = 'pointer';
    avatar.dataset.uid = (from && from.id) || '';
    avatar.dataset.name = fromName || '';
    if (from && from.color) avatar.dataset.fallbackColor = from.color;
    avatar.addEventListener('click', () => {
        if (!fromName) return;
        if (S.avClickTimer) clearTimeout(S.avClickTimer);
        S.avClickTimer = setTimeout(() => {
            S.avClickTimer = null;
            insertMention(fromName);
        }, 240);
    });
    avatar.addEventListener('dblclick', (ev) => {
        ev.preventDefault();
        if (S.avClickTimer) { clearTimeout(S.avClickTimer); S.avClickTimer = null; }
        if (!fromName) return;
        if (m.self) { toast('不能私聊自己'); return; }
        enterDm(fromName, (from && from.id) || '');
    });
    el.appendChild(avatar);

    const who = document.createElement('div');
    who.className = 'who';
    const nm = document.createElement('span');
    nm.className = 'nm';
    nm.textContent = fromName || (m.self ? '我' : '未知');
    nm.dataset.uid = (from && from.id) || '';
    nm.dataset.name = fromName || '';
    if (from && from.color) nm.dataset.fallbackColor = from.color;
    nm.style.color = themeUserNameColor(userColor, 'chat');
    if (fromName) {
        nm.classList.add('uc-trigger');
        nm.title = '点击查看用户信息 / 加入黑名单';
        nm.addEventListener('click', (ev) => {
            ev.stopPropagation();
            toggleSysUserCard(nm, { ...(from || {}), name: fromName });
        });
    }
    who.appendChild(nm);
    const tc = (from && from.tripcode) || '';
    if (tc) {
        const t = document.createElement('span');
        t.className = 'dev tc';
        t.textContent = '#' + tc;
        t.title = 'Tripcode：' + tc;
        who.appendChild(t);
    }
    const devRaw = m.device || (from && from.device) || '';
    const devIcon = deviceIcon(devRaw);
    if (devIcon) {
        const d = document.createElement('span');
        d.className = 'dev dev-icon';
        d.textContent = devIcon;
        d.title = '设备：' + deviceText(devRaw) + (devRaw ? '（' + devRaw + '）' : '');
        who.appendChild(d);
    }
    if (dm) {
        const toEl = document.createElement('span');
        toEl.className = 'dmto';
        toEl.textContent = '🔒 私聊' + (dmToLabel ? '@' + dmToLabel : '');
        toEl.title = '私聊消息' + (dmToLabel ? ' → @' + dmToLabel : '');
        who.appendChild(toEl);
    }
    if (isMe) {
        const act = document.createElement('span');
        act.className = 'qt';
        act.textContent = 'action';
        who.appendChild(act);
    }
    if (timeStr) {
        const ts = document.createElement('span');
        ts.className = 'tstamp';
        ts.textContent = timeStr;
        who.appendChild(ts);
    }
    el.appendChild(who);

    const bubble = document.createElement('div');
    bubble.className = 'bubble x';
    let text = m.message || '';
    if (isMe && !text) text = m.rawMessage && !/^\s*\{\d+\}/.test(m.rawMessage) ? m.rawMessage : '';
    appendChatText(bubble, text);
    if (m.type === 'message' || m.type === 'me') {
        bubble.title = '双击：引用并换行（可在配置 → 全局设置 → 聊天引用中关闭）';
        bubble.addEventListener('dblclick', (ev) => {
            if (!chatQuoteEnabled()) return;
            if (ev.target && ev.target.closest && ev.target.closest('a')) return;
            ev.preventDefault();
            try { window.getSelection().removeAllRanges(); } catch { /* 忽略 */ }
            quoteTalkFromBubble(m, text);
        });
    }
    el.appendChild(bubble);
    decorateChatAlertTalk(el, m);
    decorateMusicSongLink(el, m);
    return el;
}
function talksAtBottom(box) {
    box = box || $('talks');
    if (!box) return true;
    return box.scrollHeight - box.scrollTop - box.clientHeight <= 48;
}
function scrollTalksToBottom(force) {
    const box = $('talks');
    if (!box) return;
    if (force) box.scrollTop = box.scrollHeight;
    S.stickBottom = true;
    setUnreadNew(0);
}
/** 回到最新（快速定位到最底部最新消息） */
function scrollTalksToLatest() {
    const box = $('talks');
    if (!box) return;
    box.scrollTop = box.scrollHeight;
    S.stickBottom = true;
    setUnreadNew(0);
    updateLoadOlderBtn();
}
/**
 * 聊天区悬浮滚动条：不占消息布局宽度，滚轮时亮起、停顿后淡出。
 * 轨道可作为滚动条拖动，点击轨道跳转；VA-11 皮肤负责显示（其它主题由 CSS 隐藏）。
 * 原生滚动条保留给 JS 未就绪或窄屏/触屏场景。
 */
function bindChatScrollRail() {
    const wrap = $('talksWrap');
    const box = $('talks');
    const app = $('app');
    if (!wrap || !box || !app || $('chatScrollRail')) return;
    const rail = document.createElement('div');
    rail.id = 'chatScrollRail';
    rail.className = 'chat-scroll-rail';
    rail.setAttribute('role', 'scrollbar');
    rail.setAttribute('aria-label', '聊天记录滚动条');
    rail.setAttribute('aria-controls', 'talks');
    rail.setAttribute('aria-orientation', 'vertical');
    rail.setAttribute('aria-valuemin', '0');
    rail.setAttribute('aria-valuemax', '100');
    rail.setAttribute('aria-valuenow', '0');
    rail.tabIndex = -1;
    const thumb = document.createElement('div');
    thumb.className = 'chat-scroll-rail-thumb';
    rail.appendChild(thumb);
    wrap.appendChild(rail);
    app.classList.add('chat-rail-ready');

    const HIDE_AFTER_MS = 1400;
    let hideTimer = 0;
    let syncRaf = 0;
    let pointerIn = false;
    let focused = false;
    let drag = null;

    function measure() {
        const max = Math.max(0, box.scrollHeight - box.clientHeight);
        const track = Math.max(0, rail.clientHeight);
        const thumbH = track > 0 && box.clientHeight > 0
            ? Math.max(Math.min(34, track), Math.min(track, track * box.clientHeight / Math.max(1, box.scrollHeight)))
            : 0;
        return { max, track, thumbH, range: Math.max(0, track - thumbH) };
    }
    function paint() {
        const m = measure();
        const can = m.max > 1 && m.track > 0;
        rail.classList.toggle('is-scrollable', can);
        rail.tabIndex = can ? 0 : -1;
        rail.setAttribute('aria-disabled', can ? 'false' : 'true');
        if (!can) {
            thumb.style.height = '0px';
            rail.setAttribute('aria-valuenow', '0');
            rail.classList.remove('is-visible', 'is-dragging');
            return;
        }
        thumb.style.height = m.thumbH.toFixed(2) + 'px';
        const top = m.max > 0 ? Math.min(Math.max(box.scrollTop, 0), m.max) / m.max * m.range : 0;
        thumb.style.transform = 'translate3d(0,' + top.toFixed(2) + 'px,0)';
        rail.setAttribute('aria-valuenow', String(Math.round(m.max > 0 ? Math.min(1, Math.max(0, box.scrollTop / m.max)) * 100 : 0)));
    }
    function scheduleSync() {
        if (syncRaf) return;
        syncRaf = requestAnimationFrame(() => {
            syncRaf = 0;
            paint();
        });
    }
    function hideState() {
        return drag || pointerIn || focused;
    }
    function hideSoon() {
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => {
            if (!hideState()) rail.classList.remove('is-visible');
        }, HIDE_AFTER_MS);
    }
    function reveal() {
        if (!rail.classList.contains('is-scrollable')) return;
        rail.classList.add('is-visible');
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => {
            if (!hideState()) rail.classList.remove('is-visible');
        }, HIDE_AFTER_MS);
    }
    function endDrag(ev) {
        if (!drag) return;
        const pointerId = drag.pointerId;
        drag = null;
        rail.classList.remove('is-dragging');
        if (ev && pointerId != null) {
            try {
                if (rail.hasPointerCapture && rail.hasPointerCapture(pointerId)) rail.releasePointerCapture(pointerId);
            } catch { /* 忽略 */ }
        }
        if (!hideState()) {
            clearTimeout(hideTimer);
            hideTimer = setTimeout(() => {
                if (!hideState()) rail.classList.remove('is-visible');
            }, 600);
        }
        scheduleSync();
    }

    box.addEventListener('scroll', scheduleSync, { passive: true });
    box.addEventListener('wheel', () => {
        paint();
        reveal();
    }, { passive: true });
    box.addEventListener('load', scheduleSync, true);
    window.addEventListener('resize', scheduleSync, { passive: true });
    rail.addEventListener('wheel', ev => {
        if (!rail.classList.contains('is-scrollable')) return;
        const unit = ev.deltaMode === 1 ? 16 : (ev.deltaMode === 2 ? box.clientHeight : 1);
        box.scrollTop += ev.deltaY * unit;
        ev.preventDefault();
        paint();
        reveal();
        scheduleSync();
    }, { passive: false });
    rail.addEventListener('pointerenter', () => {
        pointerIn = true;
        if (!rail.classList.contains('is-scrollable')) return;
        paint();
        reveal();
    });
    rail.addEventListener('pointerleave', () => {
        pointerIn = false;
        if (!drag) hideSoon();
    });
    rail.addEventListener('pointerdown', ev => {
        if (ev.button !== 0 || !rail.classList.contains('is-scrollable')) return;
        ev.preventDefault();
        const m = measure();
        if (m.max <= 0 || m.range <= 0) return;
        const railRect = rail.getBoundingClientRect();
        const thumbRect = thumb.getBoundingClientRect();
        const onThumb = ev.clientY >= thumbRect.top - 2 && ev.clientY <= thumbRect.bottom + 2;
        let startTop = onThumb ? thumbRect.top - railRect.top : ev.clientY - railRect.top - m.thumbH / 2;
        startTop = Math.min(m.range, Math.max(0, startTop));
        if (!onThumb) box.scrollTop = m.max * (startTop / m.range);
        drag = { pointerId: ev.pointerId, startY: ev.clientY, startTop, max: m.max, range: m.range };
        try { rail.setPointerCapture(ev.pointerId); } catch { /* 忽略 */ }
        rail.classList.add('is-dragging');
        reveal();
        scheduleSync();
    });
    rail.addEventListener('pointermove', ev => {
        if (!drag || ev.pointerId !== drag.pointerId) return;
        const top = Math.min(drag.range, Math.max(0, drag.startTop + ev.clientY - drag.startY));
        box.scrollTop = drag.max * (top / drag.range);
        scheduleSync();
    });
    rail.addEventListener('pointerup', endDrag);
    rail.addEventListener('pointercancel', endDrag);
    rail.addEventListener('lostpointercapture', () => { if (drag) endDrag(null); });
    rail.addEventListener('keydown', ev => {
        if (!rail.classList.contains('is-scrollable')) return;
        const page = Math.max(48, box.clientHeight * .85);
        let next = null;
        if (ev.key === 'ArrowUp') next = box.scrollTop - 40;
        else if (ev.key === 'ArrowDown') next = box.scrollTop + 40;
        else if (ev.key === 'PageUp') next = box.scrollTop - page;
        else if (ev.key === 'PageDown') next = box.scrollTop + page;
        else if (ev.key === 'Home') next = 0;
        else if (ev.key === 'End') next = box.scrollHeight;
        if (next == null) return;
        ev.preventDefault();
        box.scrollTop = Math.max(0, next);
        paint();
        reveal();
        scheduleSync();
    });
    rail.addEventListener('focus', () => {
        focused = true;
        if (!rail.classList.contains('is-scrollable')) return;
        rail.classList.add('is-visible');
        clearTimeout(hideTimer);
        paint();
    });
    rail.addEventListener('blur', () => {
        focused = false;
        if (!drag && !pointerIn) hideSoon();
    });
    if (typeof MutationObserver === 'function') {
        new MutationObserver(scheduleSync).observe(box, { childList: true });
        const main = wrap.closest('main');
        if (main) new MutationObserver(scheduleSync).observe(main, { attributes: true, attributeFilter: ['class'] });
        new MutationObserver(scheduleSync).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }
    if (typeof ResizeObserver === 'function') new ResizeObserver(scheduleSync).observe(box);
    paint();
}
/** 记住聊天滚动位置（按账号）：切走时保存；切回时若原本不在底部则恢复原位，原本贴底则继续跟随新消息。 */
const CHAT_SCROLL_MEMORY_KEY = 'drrr-ai-chat-scroll-memory';
function readChatScrollMemory() {
    try {
        const raw = JSON.parse(localStorage.getItem(CHAT_SCROLL_MEMORY_KEY) || '{}');
        return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch { return {}; }
}
function saveChatScrollPosition(accountId) {
    if (!accountId || !S.historyReady) return;
    const box = $('talks');
    if (!box) return;
    try {
        const map = readChatScrollMemory();
        map[String(accountId)] = {
            stick: S.stickBottom === true || talksAtBottom(box),
            top: Math.max(0, box.scrollTop || 0),
            at: Date.now()
        };
        const keys = Object.keys(map);
        if (keys.length > 24) {
            keys.sort((a, b) => (Number(map[a] && map[a].at) || 0) - (Number(map[b] && map[b].at) || 0));
            for (let i = 0; i < keys.length - 24; i++) delete map[keys[i]];
        }
        localStorage.setItem(CHAT_SCROLL_MEMORY_KEY, JSON.stringify(map));
    } catch { /* 忽略 */ }
}
function restoreChatScrollPosition(accountId) {
    const box = $('talks');
    if (!box) return;
    const pendingUnread = Math.max(0, Math.floor(Number(S.pendingSwitchUnread) || 0));
    S.pendingSwitchUnread = 0;
    const map = readChatScrollMemory();
    const key = String(accountId || '');
    const mem = key ? map[key] : null;
    if (mem) {
        delete map[key];
        try { localStorage.setItem(CHAT_SCROLL_MEMORY_KEY, JSON.stringify(map)); } catch { /* 忽略 */ }
        if (mem.stick !== false) { scrollTalksToBottom(true); return; }
        const maxTop = Math.max(0, box.scrollHeight - box.clientHeight);
        box.scrollTop = Math.min(maxTop, Math.max(0, Number(mem.top) || 0));
        if (talksAtBottom(box)) {
            // 恢复后内容已经到底（例如历史只保留了最近 300 条被夹到最底）：按贴底处理
            box.scrollTop = box.scrollHeight;
            S.stickBottom = true;
            setUnreadNew(0);
        } else {
            S.stickBottom = false;
            // 旧位置不在底部：保持原阅读位置不自动跳下，并用切换前头像未读角标的数字显示气泡
            setUnreadNew(pendingUnread);
        }
        updateLoadOlderBtn();
        return;
    }
    scrollTalksToBottom(true);
}
/** 加载更早后，快速定位到此时已加载的最早一条记录 */
function scrollTalksToEarliest(box) {
    if (!box) return;
    const first = box.firstElementChild;
    if (!first) return;
    box.scrollTop = Math.max(0, box.scrollTop + first.getBoundingClientRect().top - box.getBoundingClientRect().top - 6);
    S.stickBottom = false;
}

// ============================================================
// 消息效果音（声音资源位于 /public/sounds/）
// ============================================================
const SFX_BASE = '/public/sounds/';
const SFX_FILES = {
    bubble: 'bubble.wav', whisper: 'whisper.wav', userin: 'userin.wav',
    userout: 'userout.wav', 'knock-mid': 'knock-mid.wav', 'knock-end': 'knock-end.wav',
    mention: 'mention.wav'
};
const SFX_VOLUME = 0.8;   // 与 DRRR 官方默认 soundeffectvol 一致
const SFX_POOL = new Map();
const SFX_SYSTEM_TYPES = new Set([
    'join', 'me', 'roll', 'kick', 'ban', 'unban', 'new-host', 'new-description',
    'playlist', 'playlist-add', 'player', 'alive', 'game_default'
]);

function soundFxEnabled() {
    return !(S.state && S.state.client && S.state.client.soundEffects === false);
}

/** 全局音效子开关：开启后只静音敲门声（不隐藏敲门消息/记录，不影响其它音效） */
function knockSoundMuted() {
    return !!(S.state && S.state.client && S.state.client.muteKnockSound === true);
}

/** 全局音效子开关：被 @ / 私聊时用专属提示音替代普通消息音（仍受总开关与账号级提示音约束） */
function mentionSoundEnabled() {
    return !(S.state && S.state.client && S.state.client.mentionSound === false);
}

/** 账号级提示音开关（左侧头像右键里设置）；找不到账号时按默认开启处理 */
function accountSoundEnabled(accountId) {
    const id = String(accountId || '');
    if (!id) return true;
    const acc = accountById(id);
    if (acc) return acc.soundEffects !== false;
    if (S.state && S.state.id === id) return S.state.soundEffects !== false;
    return true;
}

/** 官方 renderLoudness：没写 loudness 或 >=4 视为普通音量(5)，3/2/1 逐级衰减 */
function officialLoudness(v) {
    if (v === null || v === undefined || v === '') return 5;
    const n = Number(v);
    if (!Number.isFinite(n)) return 5;
    return n >= 4 ? 5 : (n >= 3 ? 3 : (n >= 2 ? 2 : 1));
}

function sfxAudio(name) {
    let pool = SFX_POOL.get(name);
    if (!pool) { pool = []; SFX_POOL.set(name, pool); }
    let a = pool.find(x => x.paused || x.ended);
    if (!a && pool.length < 4) {
        a = new Audio(SFX_BASE + (SFX_FILES[name] || (name + '.wav')));
        a.preload = 'auto';
        pool.push(a);
    }
    if (!a) a = pool[pool.length - 1];
    return a;
}

function playSfx(name, volumeScale, force) {
    if (!force && !soundFxEnabled()) return;
    // 开关可能在敲门的间隔定时器排队期间被打开：播放前再检查一次，避免剩余节拍漏响
    if (!force && String(name || '').startsWith('knock-') && knockSoundMuted()) return;
    if (!SFX_FILES[name]) return;
    try {
        const a = sfxAudio(name);
        a.volume = Math.max(0, Math.min(1, SFX_VOLUME * (Number.isFinite(Number(volumeScale)) ? Number(volumeScale) : 1)));
        try { a.currentTime = 0; } catch { /* 忽略 */ }
        const p = a.play();
        if (p && typeof p.catch === 'function') p.catch(() => { /* 浏览器自动播放策略拦截时静默 */ });
    } catch { /* 忽略 */ }
}

function preloadSfx() {
    for (const n of Object.keys(SFX_FILES)) { try { sfxAudio(n); } catch { /* 忽略 */ } }
}

// 提示音去重：同一房间多个已启用账号会各自收到同一条消息/同一次进出。
//  - id 键：服务器事件 id 相同的多个账号只响一次（包括自己发送时乐观事件与其他账号回显不一致的情况由语义键兜底）。
//  - 语义键：自己发的消息（乐观事件 id=self-*）与别的账号收到的服务器回显 id 不同，按 房间+类型+发送者+内容 短时间去重。
//  - 进出键：服务器 join/leave/timeout/kick 与差分离房可能 id 不同，按 房间+方向+成员 id 在较长窗口内只响一次。
const SOUND_RECENT = new Map();
const SOUND_ID_TTL_MS = 15000;
const SOUND_MESSAGE_TTL_MS = 2500;
const SOUND_PRESENCE_TTL_MS = 8000;
function soundDedupeHit(key, ttlMs) {
    const now = Date.now();
    const prev = SOUND_RECENT.get(key);
    if (prev && now - prev < ttlMs) return true;
    SOUND_RECENT.set(key, now);
    if (SOUND_RECENT.size > 600) {
        for (const [k, ts] of SOUND_RECENT) {
            if (now - ts > SOUND_ID_TTL_MS) SOUND_RECENT.delete(k);
        }
        while (SOUND_RECENT.size > 500) SOUND_RECENT.delete(SOUND_RECENT.keys().next().value);
    }
    return false;
}
function isDuplicateNotificationSound(roomId, m) {
    const rid = String(roomId || '');
    const type = String(m.type || 'message');
    if (m.id && soundDedupeHit('id|' + rid + '|' + String(m.id), SOUND_ID_TTL_MS)) return true;
    if (type === 'message' || type === 'me' || type === 'music') {
        const from = m.from || {};
        const who = String(from.id || from.name || '');
        let content = '';
        if (type === 'music') {
            const mu = m.music || {};
            content = String(mu.name || mu.song || mu.title || mu.id || m.message || '');
        } else if (type === 'me') {
            content = String(m.message || m.content || m.rawMessage || '');
        } else {
            content = String(m.message || '') + '|' + String(m.url || '');
        }
        content = content.replace(/\s+/g, ' ').trim().slice(0, 300);
        return soundDedupeHit('msg|' + rid + '|' + type + '|' + who + '|' + content, SOUND_MESSAGE_TTL_MS);
    }
    if (type === 'join' || type === 'leave' || type === 'timeout' || type === 'kick' || type === 'ban') {
        const family = type === 'join' ? 'join' : 'leave';
        const subject = (type === 'kick' || type === 'ban') ? (m.toUser || m.toName || m.to || {}) : (m.from || {});
        const who = typeof subject === 'string' ? subject : String(subject.id || subject.name || '');
        return soundDedupeHit('presence|' + rid + '|' + family + '|' + who, SOUND_PRESENCE_TTL_MS);
    }
    return false;
}

/**
 * 新到达的实时消息/自己的乐观消息 → 选对应官方音效。
 * @param {object} raw 原始 talk（knock 需要 intervals）
 * @param {object} m 前端规范化后的 talk
 * @param {{accountId?:string, roomId?:string}} [opts] 事件来源账号与房间（全局提示音流会带）
 */
function playTalkSound(raw, m, opts) {
    if (!m) return;
    const options = opts || {};
    const accountId = String(options.accountId || S.accountId || '');
    if (!soundFxEnabled() || !accountSoundEnabled(accountId)) return;
    const roomId = String(options.roomId || (S.state && S.state.room && S.state.room.id) || '');
    const type = String(m.type || 'message');
    const known = type === 'message' || type === 'music' || type === 'leave' || type === 'timeout' || type === 'knock' || SFX_SYSTEM_TYPES.has(type);
    if (!known) return;
    if (type === 'knock' && knockSoundMuted()) return;  // 提前返回：不排敲门节拍，也不占用提示音去重记录
    if (isDuplicateNotificationSound(roomId, m)) return;
    // 被 @ / 私聊：开关开启时用专属提示音替代普通消息音（只响一次，避免叠音）
    if (opts && opts.priority && mentionSoundEnabled()) { playSfx('mention', 1); return; }
    if (type === 'message') {
        const ld = officialLoudness(m.loudness);
        if (ld >= 5) playSfx('bubble', 1);
        else playSfx('whisper', ld >= 3 ? 1 : (ld === 2 ? 0.6 : 0.3));
        return;
    }
    if (type === 'music') { playSfx('bubble', 1); return; }
    if (type === 'leave' || type === 'timeout') { playSfx('userout', 1); return; }
    if (type === 'join') { playSfx('userin', 1); return; }
    if (type === 'knock') {
        const rawIntervals = (raw && Array.isArray(raw.intervals)) ? raw.intervals : (m.intervals || null);
        const intervals = (rawIntervals && rawIntervals.length ? rawIntervals : [160, 160])
            .map(n => Math.max(0, Number(n) || 0));
        const seq = [0].concat(intervals);
        let elapsed = 0;
        for (let k = 0; k < seq.length - 1; k++) {
            const startAt = elapsed + seq[k];
            const dur = seq[k + 1];
            setTimeout(() => playSfx(dur < 400 ? 'knock-mid' : 'knock-end', 1), startAt);
            elapsed += seq[k];
        }
        setTimeout(() => playSfx('knock-end', 1), elapsed + seq[seq.length - 1]);
        return;
    }
    if (SFX_SYSTEM_TYPES.has(type)) playSfx('userin', 1);
}

// ============================================================
// 被 @ / 私聊提醒（提醒条 + 账号标记 + 消息气泡高亮）
// 实时 talk 命中后：聊天区右上角弹出提醒条；非当前查看的账号头像加 @ / 私 标记；
// 命中的消息气泡在本会话内保持强调，点击提醒条会切账号并定位到那条消息。
// ============================================================
const CHAT_ALERT_TTL_MS = 9000;
const CHAT_ALERT_MAX_VISIBLE = 3;
const CHAT_ALERT_MAX_ITEMS = 12;
const CHAT_ALERT_FLASH_MS = 2400;
const CHAT_ALERT_RECENT_ID_TTL_MS = 15000;
const CHAT_ALERT_RECENT_MSG_TTL_MS = 3000;
const CHAT_ALERT_RECENT = new Map();
const chatAlertState = {
    items: [],
    seq: 0,
    pausedByPage: false,
    bound: false,
    footer: null,
    jumpSeq: 0,
    marks: new Map(),            // accountId -> Map(markId -> mark)
    pendingByAccount: new Map(), // accountId -> { mention, dm }
    ownProfileIds: new Set()     // 服务端随实时 talk 下发的本地账号 profile id（按身份排除自己账号，不按显示名）
};

function chatAlertPageForeground() {
    try {
        if (typeof document !== 'undefined' && document.hidden) return false;
        if (typeof document !== 'undefined' && typeof document.hasFocus === 'function') return document.hasFocus();
    } catch { /* 忽略 */ }
    return true;
}

/** 记住服务端实时 talk 附带的本地账号 profile id 集合（每次以最新列表为准） */
function rememberChatAlertOwnIds(ids) {
    if (!Array.isArray(ids)) return;
    const next = new Set();
    for (const raw of ids) {
        const id = String(raw || '').trim().toLowerCase();
        if (id) next.add(id);
    }
    if (next.size) chatAlertState.ownProfileIds = next;
}

/**
 * 发送者是否是本面板自己的某个账号（自己的消息、自己账号 Bot 的回复不提醒）。
 * 只按 DRRR user id / profile id 判断，绝不按显示名：同名但不同 user id 是另一个人（如手机另登的账号），必须提醒。
 */
function isOwnAccountChatSender(from) {
    if (!from) return false;
    const id = String(from.id || '').trim().toLowerCase();
    if (!id) return false;
    if (chatAlertState.ownProfileIds.has(id)) return true;
    if (S.state && S.state.profile && String(S.state.profile.id || '').trim().toLowerCase() === id) return true;
    return (S.accounts || []).some(a => a && String(a.profileId || '').trim().toLowerCase() === id);
}

function chatAlertAccountName(accountId) {
    const acc = accountById(accountId);
    const name = acc && acc.name ? String(acc.name).trim() : '';
    if (name) return name;
    if (S.state && String(S.accountId || '') === String(accountId || '') && S.state.profile) {
        return String(S.state.profile.name || '').trim();
    }
    return '';
}

/** 与发送端 findMentionIds 相同的边界规则：@名字 后面必须是空白/标点/结尾，避免 @Ann 误命中 @Anna */
function chatAlertTextMentionsMe(text, myName) {
    const name = String(myName || '').trim();
    // 链接里的 /@名字 不算点名（避免有人发链接时误报）
    const s = String(text == null ? '' : text)
        .replace(/https?:\/\/[^\s]+/gi, ' ')
        .replace(/(^|\s)www\.[^\s]+/gi, ' ');
    if (!name || !s) return false;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('(^|[^A-Za-z0-9_])@' + escaped + '(?=$|\\s|[，。！？、,.!?;:：；~～…])');
    return re.test(s);
}

/** 只取消息正文：不把附加的链接/图片 URL 参与 @ 匹配，/me 取动作正文（模板占位符不算） */
function chatAlertRawText(talk, m) {
    if (!talk || !m) return '';
    if (m.type === 'me') {
        const content = talk.content != null ? String(talk.content) : '';
        if (content.trim()) return content;
        const raw = talk.message != null ? String(talk.message) : '';
        return /^\s*\{\d+\}/.test(raw) ? '' : raw;
    }
    return talk.message != null ? String(talk.message) : (talk.msg != null ? String(talk.msg) : '');
}

/** 判断一条实时 talk 是否是对指定账号的 @ 或私聊；返回 null / { kind:'mention'|'dm' } */
function detectChatAlert(talk, m, accountId) {
    if (!talk || !m) return null;
    const type = String(m.type || '');
    if (type !== 'message' && type !== 'me') return null;
    if (m.self || m.systemMe) return null;
    const from = m.from || {};
    if (!from.name && !from.id) return null;
    if (isOwnAccountChatSender(from)) return null;
    const dm = !!(m.secret || m.to || m.toName);
    const mention = chatAlertTextMentionsMe(chatAlertRawText(talk, m), chatAlertAccountName(accountId));
    if (!dm && !mention) return null;
    // 同一条既私聊又 @ 只算一条，私聊优先
    return { kind: dm ? 'dm' : 'mention', dm, mention };
}

/** 其他账号走全局提示音流，可能收到重复回放；提醒条也要按 id / 语义去重 */
function chatAlertDedupeHit(accountId, m) {
    const now = Date.now();
    const aid = String(accountId || '');
    let hit = false;
    const check = (key, ttl) => {
        if (!key) return;
        const prev = CHAT_ALERT_RECENT.get(key);
        if (prev && now - prev < ttl) { hit = true; return; }
        CHAT_ALERT_RECENT.set(key, now);
    };
    if (m && m.id) check('id|' + aid + '|' + String(m.id), CHAT_ALERT_RECENT_ID_TTL_MS);
    const from = m && m.from ? m.from : {};
    const text = String(m && m.message || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    check('msg|' + aid + '|' + String(m && m.type || '') + '|' + String(from.id || from.name || '') + '|' + text, CHAT_ALERT_RECENT_MSG_TTL_MS);
    if (CHAT_ALERT_RECENT.size > 400) {
        const cutoff = now - CHAT_ALERT_RECENT_ID_TTL_MS;
        for (const [key, ts] of CHAT_ALERT_RECENT) {
            if (ts <= cutoff) CHAT_ALERT_RECENT.delete(key);
        }
        while (CHAT_ALERT_RECENT.size > 350) CHAT_ALERT_RECENT.delete(CHAT_ALERT_RECENT.keys().next().value);
    }
    return hit;
}

function chatAlertMarksFor(accountId) {
    const aid = String(accountId || '');
    let marks = chatAlertState.marks.get(aid);
    if (!marks) { marks = new Map(); chatAlertState.marks.set(aid, marks); }
    return marks;
}

/** 记录命中的消息（本会话有效），供之后历史渲染 / 切账号时继续给那条气泡加标记 */
function registerChatAlertMark(accountId, m, kind) {
    const aid = String(accountId || '');
    if (!aid || !m) return null;
    const marks = chatAlertMarksFor(aid);
    const markId = aid + '|' + String(m.key || (m.ts + ':' + ((m.from && m.from.name) || '')));
    let mark = marks.get(markId);
    if (mark) return mark;
    mark = {
        markId,
        accountId: aid,
        kind: kind === 'dm' ? 'dm' : 'mention',
        talkKey: String(m.key || ''),
        id: String(m.id || ''),
        ts: Number(m.ts) || 0,
        fromName: String((m.from && m.from.name) || ''),
        text: String(m.message || ''),
        createdAt: Date.now()
    };
    marks.set(markId, mark);
    while (marks.size > 300) marks.delete(marks.keys().next().value);
    return mark;
}

/** 找到一条消息对应的提醒标记；历史与实时 key 不同（无 id 消息）时按时间+发送者+正文兜底 */
function findChatAlertMark(accountId, m) {
    const aid = String(accountId || '');
    const marks = chatAlertState.marks.get(aid);
    if (!marks || !m) return null;
    const exact = marks.get(aid + '|' + String(m.key || ''));
    if (exact) return exact;
    const fromName = String((m.from && m.from.name) || '');
    const text = String(m.message || '').replace(/\s+/g, ' ').trim();
    let found = null;
    for (const mark of marks.values()) {
        if (!mark || mark.fromName !== fromName) continue;
        if (mark.ts && m.ts && Math.abs(Number(mark.ts) - Number(m.ts)) > 3000) continue;
        const markText = String(mark.text || '').replace(/\s+/g, ' ').trim();
        if (markText && text && markText !== text) continue;
        if (!found || Number(mark.createdAt) > Number(found.createdAt)) found = mark;
    }
    return found;
}

/** 给聊天气泡加 @你/私聊 标记与强调边框（每个气泡只加一次） */
function decorateChatAlertTalk(el, m) {
    if (!el || !m) return;
    const aid = S.accountId;
    if (!aid) return;
    const mark = findChatAlertMark(aid, m);
    if (!mark) return;
    el.dataset.alertMark = mark.markId;
    el.classList.add('chat-alert-marked');
    el.classList.add(mark.kind === 'dm' ? 'chat-alert-marked-dm' : 'chat-alert-marked-mention');
    const who = el.querySelector('.who');
    if (!who || who.querySelector('.chat-alert-tag')) return;
    const tag = document.createElement('span');
    tag.className = 'chat-alert-tag ' + (mark.kind === 'dm' ? 'is-dm' : 'is-mention');
    tag.textContent = mark.kind === 'dm' ? '私聊' : '@你';
    tag.title = mark.kind === 'dm' ? '私聊给你的消息' : '这条消息 @ 了你';
    const ts = who.querySelector('.tstamp');
    if (ts) who.insertBefore(tag, ts); else who.appendChild(tag);
}

function chatAlertAccountLabel(accountId) {
    const acc = accountById(accountId);
    return accountLabelOf(acc) || String(accountId || '');
}

function chatAlertRoomName(accountId, roomId) {
    const st = S.state;
    if (st && String(S.accountId || '') === String(accountId || '') && st.room) {
        if (!roomId || String(st.room.id || '') === String(roomId)) return String(st.room.name || '');
    }
    const acc = accountById(accountId);
    return String((acc && acc.roomName) || '');
}

function chatAlertClock(ts) {
    const d = new Date(Number(ts) || Date.now());
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function chatAlertContainer() {
    let box = $('chatAlerts');
    if (box) return box;
    const wrap = $('talksWrap');
    if (!wrap) return null;
    box = document.createElement('div');
    box.id = 'chatAlerts';
    box.className = 'chat-alerts';
    box.setAttribute('aria-live', 'polite');
    wrap.appendChild(box);
    return box;
}

function paintChatAlertNode(rec) {
    if (!rec || !rec.titleEl || !rec.metaEl) return;
    const who = rec.fromName || '有人';
    rec.titleEl.textContent = rec.kind === 'dm'
        ? (who + ' 私聊了你')
        : (who + ' 在' + (rec.roomName ? '「' + rec.roomName + '」' : '房间') + '@了你');
    const bits = ['账号「' + (rec.accountLabel || rec.accountId) + '」', chatAlertClock(rec.createdAt)];
    if (rec.count > 1) bits.push('共 ' + rec.count + ' 条');
    rec.metaEl.textContent = bits.join(' · ');
}

function buildChatAlertNode(rec) {
    const node = document.createElement('div');
    node.className = 'chat-alert chat-alert-' + rec.kind;
    node.dataset.alertUid = String(rec.uid);
    node.setAttribute('role', 'group');
    const main = document.createElement('button');
    main.type = 'button';
    main.className = 'chat-alert-main';
    main.title = '点击查看这条消息';
    const ico = document.createElement('span');
    ico.className = 'chat-alert-ico';
    ico.setAttribute('aria-hidden', 'true');
    ico.textContent = rec.kind === 'dm' ? '✉' : '@';
    const text = document.createElement('span');
    text.className = 'chat-alert-text';
    const title = document.createElement('span');
    title.className = 'chat-alert-title';
    const meta = document.createElement('span');
    meta.className = 'chat-alert-meta';
    text.appendChild(title);
    text.appendChild(meta);
    main.appendChild(ico);
    main.appendChild(text);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'chat-alert-close';
    close.setAttribute('aria-label', '关闭提醒');
    close.title = '关闭提醒';
    close.textContent = '×';
    node.appendChild(main);
    node.appendChild(close);
    rec.node = node;
    rec.titleEl = title;
    rec.metaEl = meta;
    main.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); activateChatAlert(rec); });
    close.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); dismissChatAlert(rec); });
    node.addEventListener('mouseenter', () => { rec.hovered = true; pauseChatAlertTimer(rec); });
    node.addEventListener('mouseleave', () => {
        rec.hovered = false;
        if (!chatAlertState.pausedByPage) scheduleChatAlertTimer(rec);
    });
    paintChatAlertNode(rec);
    return node;
}

function scheduleChatAlertTimer(rec) {
    if (!rec) return;
    if (rec.timer) { clearTimeout(rec.timer); rec.timer = null; }
    if (chatAlertState.pausedByPage || rec.hovered) return;
    rec.startedAt = Date.now();
    rec.timer = setTimeout(() => {
        rec.timer = null;
        dismissChatAlert(rec);
    }, Math.max(0, Number(rec.remaining) || 0));
}

function pauseChatAlertTimer(rec) {
    if (!rec || !rec.timer) return;
    clearTimeout(rec.timer);
    rec.timer = null;
    rec.remaining = Math.max(0, (Number(rec.remaining) || 0) - (Date.now() - (Number(rec.startedAt) || Date.now())));
}

function setChatAlertsPaused(paused) {
    const next = !!paused;
    if (chatAlertState.pausedByPage === next) return;
    chatAlertState.pausedByPage = next;
    for (const rec of chatAlertState.items) {
        if (next) pauseChatAlertTimer(rec);
        else if (!rec.hovered) scheduleChatAlertTimer(rec);
    }
}

function dismissChatAlert(rec) {
    if (!rec) return;
    if (rec.timer) { clearTimeout(rec.timer); rec.timer = null; }
    const idx = chatAlertState.items.indexOf(rec);
    if (idx >= 0) chatAlertState.items.splice(idx, 1);
    if (rec.node && rec.node.parentNode) rec.node.parentNode.removeChild(rec.node);
    updateChatAlertOverflow();
}

function updateChatAlertOverflow() {
    const box = chatAlertContainer();
    if (!box) return;
    chatAlertState.items.forEach((rec, i) => {
        if (rec.node) rec.node.hidden = i >= CHAT_ALERT_MAX_VISIBLE;
    });
    const overflow = Math.max(0, chatAlertState.items.length - CHAT_ALERT_MAX_VISIBLE);
    let footer = chatAlertState.footer;
    if (!footer || !footer.parentNode || footer.parentNode !== box) footer = box.querySelector('.chat-alert-more');
    if (overflow > 0) {
        if (!footer) {
            footer = document.createElement('div');
            footer.className = 'chat-alert-more';
            box.appendChild(footer);
        }
        footer.textContent = '还有 ' + overflow + ' 条提醒';
        footer.hidden = false;
        chatAlertState.footer = footer;
    } else if (footer) {
        footer.hidden = true;
    }
}

function addChatAlertBanner({ accountId, roomId, m, info, mark }) {
    const aid = String(accountId || '');
    if (!aid || !m || !info) return;
    const kind = info.kind;
    const from = m.from || {};
    const fromName = String(from.name || '').trim() || '有人';
    const rid = String(roomId || '');
    const mergeKey = kind === 'dm'
        ? (aid + '|dm|' + String(from.id || fromName))
        : (aid + '|mention|' + rid);
    const now = Date.now();
    let rec = chatAlertState.items.find(x => x && x.mergeKey === mergeKey);
    if (rec) {
        rec.count += 1;
        rec.markId = mark ? mark.markId : rec.markId;
        rec.remaining = CHAT_ALERT_TTL_MS;
        const idx = chatAlertState.items.indexOf(rec);
        if (idx > 0) { chatAlertState.items.splice(idx, 1); chatAlertState.items.unshift(rec); }
        const box = chatAlertContainer();
        if (box && rec.node) box.insertBefore(rec.node, box.firstChild);
        paintChatAlertNode(rec);
        scheduleChatAlertTimer(rec);
        updateChatAlertOverflow();
        return;
    }
    rec = {
        uid: ++chatAlertState.seq,
        mergeKey,
        accountId: aid,
        roomId: rid,
        kind,
        fromName,
        accountLabel: chatAlertAccountLabel(aid),
        roomName: chatAlertRoomName(aid, rid),
        count: 1,
        markId: mark ? mark.markId : '',
        createdAt: now,
        remaining: CHAT_ALERT_TTL_MS,
        startedAt: 0,
        timer: null,
        hovered: false,
        node: null,
        titleEl: null,
        metaEl: null
    };
    rec.node = buildChatAlertNode(rec);
    chatAlertState.items.unshift(rec);
    const box = chatAlertContainer();
    if (box) box.insertBefore(rec.node, box.firstChild);
    while (chatAlertState.items.length > CHAT_ALERT_MAX_ITEMS) {
        dismissChatAlert(chatAlertState.items[chatAlertState.items.length - 1]);
    }
    updateChatAlertOverflow();
    scheduleChatAlertTimer(rec);
}

function pendingAlertForAccount(accountId) {
    const p = chatAlertState.pendingByAccount.get(String(accountId || ''));
    return (p && (p.mention || p.dm)) ? p : null;
}

function clearAccountAlertPending(accountId, opts) {
    const aid = String(accountId || '');
    if (!aid || !chatAlertState.pendingByAccount.delete(aid)) return false;
    if (!(opts && opts.silent)) {
        try { renderAccounts(); } catch { /* 忽略 */ }
    }
    return true;
}

function noteAccountAlertPending(accountId, kind) {
    const aid = String(accountId || '');
    if (!aid) return;
    // 当前正在看且页面在前台：气泡高亮 + 提醒条足够，不在头像上留未看标记
    if (aid === String(S.accountId || '') && chatAlertPageForeground()) return;
    let p = chatAlertState.pendingByAccount.get(aid);
    if (!p) { p = { mention: false, dm: false }; chatAlertState.pendingByAccount.set(aid, p); }
    const key = kind === 'dm' ? 'dm' : 'mention';
    if (!p[key]) {
        p[key] = true;
        try { renderAccounts(); } catch { /* 忽略 */ }
    }
}

function triggerChatAlert({ accountId, roomId, m, info }) {
    const aid = String(accountId || '');
    if (!aid || !m || !info) return;
    const mark = registerChatAlertMark(aid, m, info.kind);
    addChatAlertBanner({ accountId: aid, roomId, m, info, mark });
    noteAccountAlertPending(aid, info.kind);
}

function findAlertTalkNode(rec) {
    const box = $('talks');
    if (!box || !rec || !rec.markId) return null;
    const nodes = box.querySelectorAll('.talk[data-alert-mark]');
    for (const el of nodes) {
        if (el.dataset && el.dataset.alertMark === rec.markId) return el;
    }
    return null;
}

function focusAlertTalkNode(el) {
    if (!el) return;
    try {
        if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch { try { el.scrollIntoView(); } catch { /* 忽略 */ } }
    el.classList.remove('chat-alert-flash');
    try { void el.offsetWidth; } catch { /* 忽略 */ }
    el.classList.add('chat-alert-flash');
    setTimeout(() => { try { el.classList.remove('chat-alert-flash'); } catch { /* 忽略 */ } }, CHAT_ALERT_FLASH_MS);
    const box = $('talks');
    if (box) {
        S.stickBottom = false;
        try { updateLoadOlderBtn(); } catch { /* 忽略 */ }
        setTimeout(() => {
            try {
                if ($('talks') === box) {
                    S.stickBottom = talksAtBottom(box);
                    updateLoadOlderBtn();
                }
            } catch { /* 忽略 */ }
        }, 380);
    }
}

function jumpToChatAlert(rec) {
    if (!rec) return;
    const token = ++chatAlertState.jumpSeq;
    const aid = String(rec.accountId || '');
    if (!aid) return;
    if (String(S.accountId || '') !== aid) {
        try { const p = switchAccount(aid); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch { /* 忽略 */ }
    }
    const attempt = (tries) => {
        if (token !== chatAlertState.jumpSeq) return;
        if (String(S.accountId || '') !== aid) {
            if (tries > 0) setTimeout(() => attempt(tries - 1), 150);
            return;
        }
        const el = findAlertTalkNode(rec);
        if (el) { focusAlertTalkNode(el); return; }
        if (tries > 0) { setTimeout(() => attempt(tries - 1), 150); return; }
        toast('没有在当前已加载的聊天记录里找到那条消息');
    };
    attempt(40);
}

function activateChatAlert(rec) {
    if (!rec) return;
    dismissChatAlert(rec);
    if (clearAccountAlertPending(rec.accountId, { silent: true })) {
        try { renderAccounts(); } catch { /* 忽略 */ }
    }
    jumpToChatAlert(rec);
}

function onChatAlertPageActive() {
    if (!chatAlertPageForeground()) return;
    setChatAlertsPaused(false);
    if (S.accountId && chatAlertState.pendingByAccount.has(String(S.accountId))) {
        chatAlertState.pendingByAccount.delete(String(S.accountId));
        try { renderAccounts(); } catch { /* 忽略 */ }
    }
}

/** 页面隐藏/失焦时暂停提醒条倒计时，回来后再继续；回到页面时清掉当前账号的未看标记 */
function bindChatAlertEvents() {
    if (chatAlertState.bound) return;
    chatAlertState.bound = true;
    chatAlertState.pausedByPage = !chatAlertPageForeground();
    window.addEventListener('blur', () => setChatAlertsPaused(true));
    window.addEventListener('focus', onChatAlertPageActive);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) setChatAlertsPaused(true);
        else if (chatAlertPageForeground()) onChatAlertPageActive();
    });
}

/** 手动发言的送达状态（来自服务端 talk-status 事件）：失败红标 / 重发成功提示 */
function applyTalkStatusToEl(el, d) {
    if (!el || !d) return;
    let note = el.querySelector('.send-status');
    if (d.status === 'failed') {
        el.classList.add('send-failed');
        if (!note) {
            note = document.createElement('span');
            note.className = 'send-status';
            const who = el.querySelector('.who') || el;
            who.appendChild(note);
        }
        note.textContent = '⚠ 未确认送达';
        note.title = String(d.error || '发送失败');
    } else if (d.status === 'sent') {
        el.classList.remove('send-failed');
        if (d.attempts > 1 || d.alreadySent) {
            if (!note) {
                note = document.createElement('span');
                note.className = 'send-status ok';
                const who = el.querySelector('.who') || el;
                who.appendChild(note);
            }
            note.className = 'send-status ok';
            note.textContent = d.alreadySent ? '✓ 已确认送达（去重）' : '✓ 自动重发后已确认送达';
            note.title = '共尝试 ' + (Number(d.attempts) || 1) + ' 次';
        } else if (note) {
            note.remove();
        }
    }
}

function onTalkStatus(d) {
    if (!d || !d.id) return;
    S.talkStatuses[d.id] = d;
    const box = $('talks');
    if (!box) return;
    const key = 'id:' + d.id;
    const el = Array.from(box.querySelectorAll('.talk')).find(x => x.dataset && x.dataset.key === key);
    if (el) applyTalkStatusToEl(el, d);
}

function addLiveTalk(t) {
    const m = fromLiveTalk(t);
    if (S.seenTalkKeys.has(m.key)) return;
    S.seenTalkKeys.add(m.key);
    rememberSelfTalkText(m);
    const box = $('talks');
    if (!box) return;
    const roomId = String((S.state && S.state.room && S.state.room.id) || '');
    rememberChatAlertOwnIds(t && t.ownAccountIds);
    const alertInfo = detectChatAlert(t, m, S.accountId);
    if (alertInfo) {
        try { triggerChatAlert({ accountId: S.accountId, roomId, m, info: alertInfo }); } catch (e) { console.warn('提醒处理失败', e); }
    }
    const near = talksAtBottom(box);
    const node = renderTalkNode(m);
    if (m.id && S.talkStatuses[m.id]) applyTalkStatusToEl(node, S.talkStatuses[m.id]);
    box.appendChild(node);
    while (box.children.length > 1200) box.removeChild(box.firstChild);
    refreshDateSeparators(box);
    if (near || m.self) {
        box.scrollTop = box.scrollHeight;
        S.stickBottom = true;
        setUnreadNew(0);
    } else {
        S.stickBottom = false;
        setUnreadNew((Number(S.unreadNew) || 0) + 1);
    }
    updateLoadOlderBtn();
    playTalkSound(t, m, { accountId: S.accountId || '', roomId, priority: !!alertInfo });
}
function onTalkEvent(t) {
    if (!S.historyReady) { S.pendingTalks.push(t); return; }
    addLiveTalk(t);
}
function isNarrowChatBar() {
    try { return window.matchMedia('(max-width: 760px), (max-width: 960px) and (pointer: coarse)').matches; } catch { return false; }
}
/**
 * 手机软键盘适配：把 #app / 抽屉等的高度跟随 visualViewport，并用 offsetTop 抵消 iOS 的视口平移，
 * 避免键盘弹出后挡住底部输入框；键盘/输入框增高让聊天区变矮时，原本贴底的聊天记录保持贴底。
 * 由 CSS 通过 --vvh / --vv-top 使用；非手机布局时清掉变量。
 */
function bindMobileKeyboardViewport() {
    const vv = window.visualViewport;
    const root = document.documentElement;
    if (!root) return;
    let raf = 0;
    // 聊天区“贴底”不能只按键盘状态判断：Android 的 interactive-widget=resizes-content 下
    // window.innerHeight 与 visualViewport.height 会一起变矮，旧逻辑的 kb 判定为 false，
    // 导致输入栏上移后消息区仍停在旧位置。只要原本停在最新消息，任何高度变化都要重新贴底。
    const pinTalksBottom = () => {
        const box = $('talks');
        if (!box || !S.stickBottom) return;
        box.scrollTop = box.scrollHeight;
    };
    const clearVars = () => {
        root.style.removeProperty('--vvh');
        root.style.removeProperty('--vv-top');
        root.classList.remove('kb-open');
    };
    const apply = () => {
        raf = 0;
        if (!isNarrowChatBar()) { clearVars(); return; }
        const layoutH = Math.round(Number(window.innerHeight) || Number(root.clientHeight) || 0);
        const vvh = Math.round((vv && Number(vv.height)) || layoutH);
        const top = Math.max(0, Math.round((vv && Number(vv.offsetTop)) || 0));
        if (vvh > 0) root.style.setProperty('--vvh', vvh + 'px');
        root.style.setProperty('--vv-top', top + 'px');
        const kb = layoutH > 0 && (layoutH - vvh) > 120;
        root.classList.toggle('kb-open', kb);
        pinTalksBottom();
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(pinTalksBottom);
    };
    const schedule = () => {
        if (typeof requestAnimationFrame !== 'function') { apply(); return; }
        if (raf) return;
        raf = requestAnimationFrame(apply);
    };
    if (vv) {
        vv.addEventListener('resize', schedule);
        vv.addEventListener('scroll', schedule);
    }
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', () => {
        schedule();
        setTimeout(schedule, 260);
        setTimeout(schedule, 650);
    });
    const isField = (t) => !!(t && t.matches && t.matches('textarea, input, select, [contenteditable="true"]'));
    document.addEventListener('focusin', (ev) => {
        const t = ev.target;
        const app = $('app');
        if (!isField(t) || !app || !app.contains(t)) return;
        schedule();
        setTimeout(schedule, 80);
        setTimeout(schedule, 280);
        setTimeout(schedule, 560);
    });
    document.addEventListener('focusout', (ev) => {
        if (!isField(ev.target)) return;
        setTimeout(schedule, 60);
        setTimeout(schedule, 280);
    });
    // 多行输入使输入框自身增高、日志/同步听栏开合等也会改变 #talks 高度：
    // ResizeObserver 在布局后、绘制前触发，原本贴底时立即重新贴底，避免旧消息被截在输入栏上方。
    if (typeof ResizeObserver === 'function') {
        const box = $('talks');
        if (box) {
            const ro = new ResizeObserver(() => {
                pinTalksBottom();
                if (typeof requestAnimationFrame === 'function') requestAnimationFrame(pinTalksBottom);
            });
            ro.observe(box);
        }
    }

    apply();
}
// ---------------- 手机端左侧账号栏（固定 / 点击名称固定拉开 / 右滑覆盖拉开） ----------------
/** 把开合状态同步到 #app 的类名：#rail-mobile / #rail-fixed / #rail-pinned / #rail-overlay-open */
function syncMobileRailUi() {
    const app = $('app');
    if (!app) return;
    const mobile = isNarrowChatBar();
    if (!mobile) { S.railPinned = false; S.railOverlay = false; }
    const fixed = mobile && !!S.railFirstEntry;
    const pinned = mobile && !fixed && !!S.railPinned;
    const overlay = mobile && !fixed && !pinned && !!S.railOverlay;
    app.classList.toggle('rail-mobile', mobile);
    app.classList.toggle('rail-fixed', fixed);
    app.classList.toggle('rail-pinned', pinned);
    app.classList.toggle('rail-overlay-open', overlay);
    const pn = $('profileName');
    if (pn) {
        const open = fixed || pinned || overlay;
        pn.classList.toggle('rail-toggle', mobile);
        pn.classList.toggle('is-open', open);
        if (mobile) {
            pn.setAttribute('role', 'button');
            pn.setAttribute('tabindex', '0');
            pn.setAttribute('aria-expanded', open ? 'true' : 'false');
            pn.setAttribute('aria-label', '账号栏：' + (open ? '已展开，点击收起' : '已收起，点击展开'));
        } else {
            pn.removeAttribute('role');
            pn.removeAttribute('tabindex');
            pn.removeAttribute('aria-expanded');
            pn.removeAttribute('aria-label');
        }
    }
    const bd = $('railBackdrop');
    if (bd) bd.setAttribute('aria-hidden', overlay ? 'false' : 'true');
}
/** 选择/进入账号后收起手机端账号栏（首次进入的固定状态也一并结束） */
function markMobileAccountEntered() {
    S.railFirstEntry = false;
    S.railPinned = false;
    S.railOverlay = false;
    syncMobileRailUi();
}
/** 点击左上角账号名：固定展开占位 / 再次点击收回（初次进入未选账号时保持固定） */
function toggleMobileRailPinned() {
    if (!isNarrowChatBar()) return;
    if (S.railFirstEntry) return;
    S.railOverlay = false;
    S.railPinned = !S.railPinned;
    if (S.railPinned) {
        const m = document.querySelector('main');
        if (m && m.classList.contains('side-open')) setSideOpen(false, true);
    }
    syncMobileRailUi();
}
function closeMobileRailOverlay() {
    if (!S.railOverlay) return false;
    S.railOverlay = false;
    syncMobileRailUi();
    return true;
}
function updateHistoryMeta() {
    const meta = $('chatMeta');
    if (!meta) return;
    if (!S.state) { meta.textContent = ''; return; }
    if (isNarrowChatBar()) {
        const mode = normMode(S.state.mode);
        meta.textContent = '显示 ' + S.seenTalkKeys.size + ' 条 · ' + (MODE_LABEL[mode] || mode);
    } else {
        meta.textContent = '已显示 ' + S.seenTalkKeys.size + ' 条 · 聊天记录完整保存（不设上限）';
    }
}
/** 非最新位置时的新消息气泡：数字为尚未查看的新消息条数 */
function updateChatNewBtn() {
    const b = $('btnChatNew');
    if (!b) return;
    const n = Math.max(0, Number(S.unreadNew) || 0);
    if (!n) {
        b.hidden = true;
        b.textContent = '';
        return;
    }
    b.hidden = false;
    b.textContent = n > 999 ? '999+' : String(n);
    b.title = n + ' 条新消息，点击回到最新';
    b.setAttribute('aria-label', n + ' 条新消息，点击回到最新');
}
function setUnreadNew(n) {
    const v = Math.max(0, Math.floor(Number(n) || 0));
    if (v === S.unreadNew) { updateChatNewBtn(); return; }
    S.unreadNew = v;
    updateChatNewBtn();
}
function updateLoadOlderBtn() {
    const b = $('btnLoadOlder');
    if (!b) return;
    const narrow = isNarrowChatBar();
    if (S.loadingOlder) {
        b.disabled = true;
        b.textContent = '加载中…';
        b.title = '正在加载更早记录';
    } else if (!S.historyReady) {
        b.disabled = true;
        b.textContent = narrow ? '加载更早' : '⬆ 加载更早';
        b.title = '';
    } else if (S.hasMore) {
        // 只要还有更早的记录可加载，按钮就保持「加载更早」；每次加载后定位到新加载的最早一条，
        // 可连续点击继续向前翻，直到确实没有更早记录。
        b.disabled = false;
        b.textContent = narrow ? '加载更早' : '⬆ 加载更早';
        b.title = '加载更早记录';
    } else if (S.stickBottom === false) {
        // 没有更早记录且当前不在最新位置：提供回到最新；回到最新后按钮恢复为「加载更早」。
        b.disabled = false;
        b.textContent = '回到最新';
        b.title = '回到最新消息';
    } else {
        b.disabled = true;
        b.textContent = narrow ? '加载更早' : '⬆ 加载更早';
        b.title = '没有更早记录了';
    }
    updateChatNewBtn();
    updateHistoryMeta();
}
/** 有更早记录时始终加载更早；没有更早记录且不在最新位置时才回到最新 */
function onLoadOlderClick() {
    if (S.loadingOlder) return;
    if (S.hasMore) { loadOlderTalks(); return; }
    if (S.stickBottom === false) { scrollTalksToLatest(); return; }
}
async function loadOlderTalks() {
    if (S.loadingOlder || !S.hasMore || !S.accountId) return;
    const id = S.accountId;
    const hseq = S.histSeq;
    S.loadingOlder = true;
    updateLoadOlderBtn();
    const r = await apiGet('/api/history?account=' + encodeURIComponent(id) +
        (S.olderCursor != null ? '&before=' + encodeURIComponent(S.olderCursor) : '&beforeTs=' + encodeURIComponent(S.oldestTs || 0)) + '&limit=100');
    if (S.accountId !== id || hseq !== S.histSeq) return;
    S.loadingOlder = false;
    if (r && r.ok && Array.isArray(r.items)) {
        const box = $('talks');
        const frag = document.createDocumentFragment();
        for (const it of r.items) {
            if (it && it.type === 'room-switch' && !S.showRoomSwitchHistory) continue;
            const m = fromHistoryItem(it);
            if (!m || S.seenTalkKeys.has(m.key)) continue;
            S.seenTalkKeys.add(m.key);
            rememberSelfTalkText(m);
            frag.appendChild(renderTalkNode(m));
        }
        if (box) {
            box.insertBefore(frag, box.firstChild);
            refreshDateSeparators(box);
            // 新规则：加载更早后快速定位到此刻已加载的最早一条记录
            scrollTalksToEarliest(box);
        }
        recolorChatNames();
        S.oldestTs = Number(r.oldestTs) || S.oldestTs;
        S.olderCursor = r.beforeIdx != null && Number.isFinite(Number(r.beforeIdx)) ? Number(r.beforeIdx) : null;
        S.hasMore = !!r.hasMore;
    } else {
        toast('加载更早记录失败：' + ((r && r.error) || ''));
    }
    updateLoadOlderBtn();
}

// ---------------- 日志 / 思考 ----------------
function nowHms() {
    return new Date().toLocaleTimeString('zh-CN', { hour12: false });
}
function setTraysOpen(open, persist) {
    const box = $('trays'), btn = $('traysToggle');
    if (!box) return;
    box.classList.toggle('open', !!open);
    if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (persist !== false) {
        try { localStorage.setItem(TRAYS_KEY, open ? '1' : '0'); } catch { /* 忽略 */ }
    }
    if (open) {
        const ailog = $('ailog'), errlog = $('ailogErr');
        if (ailog) ailog.scrollTop = ailog.scrollHeight;
        if (errlog) errlog.scrollTop = errlog.scrollHeight;
    }
    updateTraysSummary();
}
function initTrays() {
    const btn = $('traysToggle');
    if (btn) btn.onclick = () => setTraysOpen(!($('trays') && $('trays').classList.contains('open')), true);
    if ($('trayTabLog')) $('trayTabLog').onclick = () => setLogTab('log');
    if ($('trayTabErr')) $('trayTabErr').onclick = () => setLogTab('err');
    let open = false;
    try { open = localStorage.getItem(TRAYS_KEY) === '1'; } catch { /* 忽略 */ }
    setTraysOpen(open, false);
}
// 房间栏（右侧边抽屉）
function setSideOpen(open, persist) {
    const main = document.querySelector('main');
    const side = $('side');
    const btn = $('sideEdge');
    if (!main) return;
    // 打开右侧房间/配置抽屉时收起覆盖式账号栏，避免两个抽屉同时出现
    if (open && S.railOverlay) { S.railOverlay = false; syncMobileRailUi(); }
    main.classList.toggle('side-open', !!open);
    if (!open) {
        // 关掉抽屉后复原：收起点开的成员操作条
        S.selectedMember = null;
        document.querySelectorAll('#users .userrow.selected').forEach(r => r.classList.remove('selected'));
    }
    if (side) {
        side.setAttribute('aria-hidden', open ? 'false' : 'true');
        try { side.inert = !open; } catch { /* 忽略 */ }
    }
    if (btn) {
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.title = open ? '收起房间栏' : '展开房间栏（房间信息 / 成员）';
    }
    if (persist !== false) {
        try { localStorage.setItem(SIDE_KEY, open ? '1' : '0'); } catch { /* 忽略 */ }
    }
}
function initSideDrawer() {
    const btn = $('sideEdge');
    if (btn) btn.onclick = () => {
        const main = document.querySelector('main');
        setSideOpen(!(main && main.classList.contains('side-open')), true);
    };
    let open = false;
    try { open = localStorage.getItem(SIDE_KEY) === '1'; } catch { /* 忽略 */ }
    setSideOpen(open, false);
}

const LOG_LINE_LIMIT = 300;
const logState = {
    tab: 'log',
    errors: [],           // 最近 300 条异常原始记录（仅本次页面的显示层，不改服务端日志）
    errorGroups: [],      // 按稳定消息签名合并后的分组，按最近发生倒序
    errSeq: 0,
    expandedErrors: new Set()
};
/**
 * 日志分级只看行首级别标记或未带标记的纯文本日志，不能扫整行正文：
 * 💬/📝/ℹ️ 等业务日志的正文可能引用聊天/AI/命令原文（例如出现“异常”“失败”），
 * 曾经因此把成功发送日志误放进「异常」页签。⚠️/⏳/⏱/⏸/🔐/🚨/🔌/🔁 等归警告，
 * 其中带“异常/失败/错误”的升级为错误；❌ 恒为错误。
 */
function logLineSeverity(line) {
    const s = String(line == null ? '' : line).trimStart();
    if (!s) return '';
    const failWords = /异常|失败|错误/.test(s);
    if (s.startsWith('❌')) return 'err';
    if (/^(?:⚠️|⚠|⏳|⏱️?|⏸️?|🔐|🚨|🔌|🔁)/.test(s)) return failWords ? 'err' : 'warn';
    // 未带 emoji/级别前缀的普通文本日志（如“记录点歌分享失败”）沿用旧关键词判断；
    // 带业务内容前缀的日志一律不按正文关键词归入异常。
    if (/^[A-Za-z0-9\u4e00-\u9fff]/.test(s)) {
        if (failWords) return 'err';
        if (/被限速|超时/.test(s)) return 'warn';
    }
    return '';
}
/**
 * 重复异常的签名：只归一化重试次数/进度等易变计数，合并同一类连续报错。
 * 保留 HTTP 状态码、模型名、错误原因等关键内容，避免把不同故障错误合并。
 */
function logErrorSignature(line) {
    return String(line == null ? '' : line).trim()
        .replace(/第\s*\d+\s*\/\s*\d+\s*次/g, '第 N 次')
        .replace(/第\s*\d+\s*次/g, '第 N 次')
        .replace(/[（(]\s*\d+\s*\/\s*\d+\s*[）)]/g, '(N/M)')
        .replace(/失败\s*[（(]\s*\d+\s*[）)]/g, '失败(N)');
}
function rebuildLogErrorGroups() {
    const map = new Map();
    for (const row of logState.errors) {
        let g = map.get(row.key);
        if (!g) {
            g = { key: row.key, severity: row.severity, line: row.line, count: 0, firstT: row.t, lastT: row.t, lastSeq: row.seq, items: [] };
            map.set(row.key, g);
        }
        g.severity = row.severity;
        g.line = row.line;
        g.lastT = row.t;
        g.lastSeq = row.seq;
        g.count++;
        g.items.push(row);
    }
    logState.errorGroups = Array.from(map.values()).sort((a, b) => b.lastSeq - a.lastSeq);
}
function renderLogErrors() {
    const box = $('ailogErr');
    if (!box) return;
    const prevScroll = box.scrollTop;
    box.innerHTML = '';
    const groups = logState.errorGroups || [];
    if (!groups.length) {
        const empty = document.createElement('div');
        empty.className = 'log-err-empty';
        empty.textContent = '暂无异常记录';
        box.appendChild(empty);
        return;
    }
    for (const g of groups) {
        const wrap = document.createElement('div');
        wrap.className = 'log-err-group ' + (g.severity === 'err' ? 'is-err' : 'is-warn');
        const open = logState.expandedErrors.has(g.key);
        wrap.classList.toggle('open', open);

        const head = document.createElement('button');
        head.type = 'button';
        head.className = 'log-err-head';
        head.setAttribute('aria-expanded', open ? 'true' : 'false');
        head.title = open ? '收起同类异常详情' : '展开查看每次发生的时间和原始报错';
        const chev = document.createElement('span');
        chev.className = 'log-err-chev';
        chev.setAttribute('aria-hidden', 'true');
        chev.textContent = '▸';
        const msg = document.createElement('span');
        msg.className = 'log-err-msg';
        msg.textContent = g.line;
        const meta = document.createElement('span');
        meta.className = 'log-err-meta';
        meta.textContent = '×' + g.count + ' · ' + g.lastT;
        meta.title = '共 ' + g.count + ' 次，最近一次 ' + g.lastT;
        head.appendChild(chev);
        head.appendChild(msg);
        head.appendChild(meta);

        const detail = document.createElement('div');
        detail.className = 'log-err-detail';
        detail.hidden = !open;
        for (let i = g.items.length - 1; i >= 0; i--) {
            const it = g.items[i];
            const row = document.createElement('div');
            row.className = 'log-err-occ';
            const tm = document.createElement('span');
            tm.className = 'log-err-occ-time';
            tm.textContent = '[' + it.t + ']';
            const tx = document.createElement('span');
            tx.className = 'log-err-occ-text';
            tx.textContent = it.line;
            row.appendChild(tm);
            row.appendChild(tx);
            detail.appendChild(row);
        }
        head.addEventListener('click', () => {
            const next = !logState.expandedErrors.has(g.key);
            if (next) logState.expandedErrors.add(g.key);
            else logState.expandedErrors.delete(g.key);
            wrap.classList.toggle('open', next);
            detail.hidden = !next;
            head.setAttribute('aria-expanded', next ? 'true' : 'false');
            head.title = next ? '收起同类异常详情' : '展开查看每次发生的时间和原始报错';
        });
        wrap.appendChild(head);
        wrap.appendChild(detail);
        box.appendChild(wrap);
    }
    box.scrollTop = prevScroll;
}
function updateTraysErrorBadges() {
    const groupCount = (logState.errorGroups || []).length;
    const total = (logState.errors || []).length;
    const tabCount = $('trayTabErrCount');
    if (tabCount) {
        tabCount.hidden = !groupCount;
        tabCount.textContent = String(groupCount);
    }
    const tabErr = $('trayTabErr');
    if (tabErr) tabErr.title = groupCount ? ('有 ' + groupCount + ' 类异常，共 ' + total + ' 条记录') : '暂无异常记录';
    const badge = $('traysErrBadge');
    if (badge) {
        badge.hidden = !groupCount;
        badge.textContent = groupCount ? ('异常 ' + groupCount) : '';
        badge.title = groupCount ? ('最近日志中有 ' + groupCount + ' 类异常，共 ' + total + ' 条；展开后切到「异常」查看') : '';
    }
}
function setLogTab(tab) {
    logState.tab = tab === 'err' ? 'err' : 'log';
    const isErr = logState.tab === 'err';
    const logBtn = $('trayTabLog'), errBtn = $('trayTabErr');
    const logBox = $('ailog'), errBox = $('ailogErr');
    if (logBtn) { logBtn.classList.toggle('on', !isErr); logBtn.setAttribute('aria-selected', isErr ? 'false' : 'true'); }
    if (errBtn) { errBtn.classList.toggle('on', isErr); errBtn.setAttribute('aria-selected', isErr ? 'true' : 'false'); }
    if (logBox) logBox.hidden = isErr;
    if (errBox) errBox.hidden = !isErr;
}
/** 清空当前账号的日志显示层（账号切换/重新订阅时调用）；原始落盘与服务端缓冲不受影响。 */
function resetLogState(opts = {}) {
    logState.errors = [];
    logState.errorGroups = [];
    logState.errSeq = 0;
    logState.expandedErrors.clear();
    const box = $('ailog');
    if (box) box.innerHTML = '';
    renderLogErrors();
    setLogTab(opts.keepTab ? logState.tab : 'log');
    updateTraysSummary();
}
function updateTraysSummary() {
    const sum = $('traysSummary');
    if (sum) {
        const logs = $('ailog');
        const t = String(trayThoughtText || '').trim();
        const lastRow = logs && logs.lastElementChild ? String(logs.lastElementChild.textContent || '').trim() : '';
        const parts = [];
        if (t) parts.push('💭 ' + t);
        if (lastRow) parts.push('📜 ' + lastRow);
        const text = parts.join(' · ');
        sum.textContent = text;
        sum.title = text;
    }
    updateTraysErrorBadges();
}
function appendLogLine(line, t) {
    if (!line) return;
    const text = String(line);
    const stamp = t || nowHms();
    const severity = logLineSeverity(text);
    if (severity) {
        logState.errors.push({
            line: text,
            t: stamp,
            severity,
            key: logErrorSignature(text),
            seq: ++logState.errSeq
        });
        while (logState.errors.length > LOG_LINE_LIMIT) logState.errors.shift();
        rebuildLogErrorGroups();
        renderLogErrors();
        updateTraysSummary();
        return;
    }
    const box = $('ailog');
    if (!box) return;
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 50;
    const d = document.createElement('div');
    d.textContent = '[' + stamp + '] ' + text;
    box.appendChild(d);
    while (box.children.length > LOG_LINE_LIMIT) box.removeChild(box.firstChild);
    if (near) box.scrollTop = box.scrollHeight;
    updateTraysSummary();
}

function firstImageUrlInText(text) {
    const re = /(https?:\/\/[A-Za-z0-9\-._~:/?#\[\]@!$&()*+,;=%\p{L}\p{N}\p{M}]+|www\.[A-Za-z0-9\-._~:/?#\[\]@!$&()*+,;=%\p{L}\p{N}\p{M}]+)/giu;
    let m;
    while ((m = re.exec(String(text || '')))) {
        let url = trimUrlTail(m[0]);
        if (!url) continue;
        if (/^www\./i.test(url)) url = 'https://' + url;
        else if (/^\/\//.test(url)) url = 'https:' + url;
        if (isImageUrl(url)) return url;
    }
    return '';
}

// ---------------- 发送消息 ----------------
const COMPOSER_PLACEHOLDER_WIDE = '以此账号发言…（Enter 发送，Shift+Enter 换行，↑ 加载上一条）';
const COMPOSER_PLACEHOLDER_NARROW = '以此账号发言…';
/** 窄屏（手机）隐藏括号内的操作提示，只保留「以此账号发言…」 */
function updateComposerPlaceholder() {
    const inp = $('msgInput');
    if (!inp) return;
    inp.placeholder = isNarrowChatBar() ? COMPOSER_PLACEHOLDER_NARROW : COMPOSER_PLACEHOLDER_WIDE;
}
function autoGrowComposer() {
    const inp = $('msgInput');
    if (!inp || inp.tagName !== 'TEXTAREA') return;
    if (!inp.value) {
        // 空内容：清掉内联尺寸，回到 CSS 初始单行大小（修复长消息发送后输入框不回收）
        inp.style.height = '';
        inp.style.overflowY = 'hidden';
        return;
    }
    inp.style.height = 'auto';
    const max = 132;
    const h = Math.min(inp.scrollHeight || 24, max);
    inp.style.height = h + 'px';
    inp.style.overflowY = (inp.scrollHeight || 0) > max ? 'auto' : 'hidden';
}
// 发送队列：按发送时立刻清空输入框（不等网络），消息按顺序交给后端做“回显确认 + 自动重发”
const SEND_QUEUE = { items: [], running: false };
function resetComposerAfterSubmit() {
    const inp = $('msgInput');
    if (inp) {
        inp.value = '';
        inp.style.height = '';
        inp.style.width = '';
        inp.style.overflowY = 'hidden';
    }
    resetMsgHistory();
    const mediaInp = $('mediaUrl');
    if (mediaInp) mediaInp.value = '';
    const bar = $('composerMedia'), mb = $('btnMedia');
    if (bar) bar.style.display = 'none';
    if (mb) mb.classList.remove('open');
    updateMediaButton();
    autoGrowComposer();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => autoGrowComposer());
    hideMentionPopup();
}
/** 仅本机可见的指令反馈（服务器对 /roll player 等指令的纯文本答复），不写入房间，也不参与历史持久化 */
function showCommandFeedback(commandText, feedback) {
    const msg = String(feedback == null ? '' : feedback).trim();
    if (!msg) return;
    const box = $('talks');
    if (!box) { toast(msg, 3600); return; }
    const el = document.createElement('div');
    el.className = 'talk system command-feedback';
    el.dataset.ts = String(Date.now());
    const line = document.createElement('div');
    line.className = 'sysline';
    const cmd = document.createElement('span');
    cmd.className = 'cmd-echo';
    cmd.textContent = '⌨️ ' + String(commandText || '').trim().slice(0, 40);
    line.appendChild(cmd);
    line.appendChild(document.createTextNode(' → ' + msg));
    el.appendChild(line);
    box.appendChild(el);
    refreshDateSeparators(box);
    scrollTalksToLatest();
    toast('指令反馈：' + msg, 3600);
    appendLogLine('ℹ️ 指令反馈：' + msg);
}
async function pumpSendQueue() {
    if (SEND_QUEUE.running) return;
    SEND_QUEUE.running = true;
    try {
        while (SEND_QUEUE.items.length) {
            const payload = SEND_QUEUE.items[0];
            let r;
            try { r = await post('/api/send', payload); }
            catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
            SEND_QUEUE.items.shift();
            if (!r || !r.ok) {
                const msg = (r && r.error) || '未知错误';
                toast('发送失败（已自动重试仍未送达）：' + msg, 6500);
                appendLogLine('❌ 手动发言失败：' + msg);
            } else if (r.native && r.feedback) {
                // DRRR 原生命令被服务器拒绝/无可执行对象时的纯文本反馈（如 /roll player → 没有可以摇号的用户。）
                showCommandFeedback(payload.text, r.feedback);
            } else if (r.left) {
                toast('已按 /leave 离开房间；不会自动回房，可从大厅手动重新进房', 5200);
                appendLogLine('🚪 已执行 /leave：主动离开房间（不自动回房）');
            } else if (r.confirmed === false) {
                toast('消息已提交，但暂未检测到房间回显', 4200);
            }
        }
    } finally {
        SEND_QUEUE.running = false;
        if (SEND_QUEUE.items.length) pumpSendQueue();
    }
}
function sendChat() {
    const inp = $('msgInput');
    if (!inp) return;
    const text = inp.value.trim();
    if (!S.accountId) { toast('还没有选择账号'); return; }
    if (S.state && S.state.id !== S.accountId) return;
    const mediaInp = $('mediaUrl');
    let manualUrl = mediaInp ? mediaInp.value.trim() : '';
    if (manualUrl && !/^https?:\/\//i.test(manualUrl)) {
        if (/^www\./i.test(manualUrl)) manualUrl = 'https://' + manualUrl;
        else { toast('URL 需要以 http:// 或 https:// 开头'); return; }
    }
    if (!text && !manualUrl) {
        if (imageHostPending()) toast('图片还在上传，请稍等一秒再发送', 3000);
        return;
    }
    const imageUrl = manualUrl || firstImageUrlInText(text);
    const composeMode = composeModeFromState(S.state);
    if (composeMode === 'action' && (imageUrl || (S.dmTarget && S.dmTarget.name))) {
        toast('动作模式不能附带图片、链接或私聊');
        try { inp.focus(); } catch { /* 忽略 */ }
        return;
    }
    // DRRR 本体要求「带附件时正文不能为空」：空正文 + url 会返回 “Message is empty!” 且不入房，
    // 面板只贴图不打字时前端先补一个 "."（服务端 /api/send 也会兜底补，兼容旧面板或外部调用）。
    const sendText = imageUrl && !text ? '.' : text;
    // mode：normal=大字普通消息；quiet=loudness=3 轻言轻语；action=服务端自动加 /me 前缀的公开动作消息。
    const payload = { accountId: S.accountId, text: sendText, mode: composeMode };
    if (imageUrl) payload.url = imageUrl;
    // 私聊：胶囊只作为显示标识，不写入正文；发送时带上目标用户
    if (S.dmTarget && S.dmTarget.name) {
        const tid = String(S.dmTarget.id || '');
        payload.to = /^[a-f0-9]{32}$/i.test(tid) ? tid : S.dmTarget.name;
        payload.toName = S.dmTarget.name;
    }
    // 发送后立即清空发言框（以及已提交的 URL 栏），不等 /api/send 返回
    resetComposerAfterSubmit();
    try { inp.focus(); } catch { /* 忽略 */ }
    SEND_QUEUE.items.push(payload);
    pumpSendQueue();
}
// ---------------- 图床上传（粘贴/拖拽/选文件 → 自动上传并填入 URL 栏） ----------------
// 后端见 src/imagehost.js + /api/imagehost/*；QQ 缓存原图优先把 file:/// 路径交给后端直读，
// 其他本地图片转 base64 交给后端；拿回直链后填进 #mediaUrl（发送链路不变，DRRR 一次只带一张图）。
const ImageHostUI = {
    status: null,          // /api/imagehost/status 的最新结果
    queue: [],             // 待上传：{ id, file, name, thumbUrl, state, progress }
    seq: 0
};

/**
 * 本机面板没有该路由（纯文本 404）时，`post`/`apiGet` 只能报「响应不是 JSON（HTTP 404）」，
 * 容易被误读成图床地址写错。实际情况几乎都是：前端已刷新、后端进程还是旧版本（没有 /api/imagehost/*）。
 * 这里把这种错误改写成可执行的提示，图床相关的请求统一走这两个包装。
 */
function imageHostApiHint(j) {
    if (!j || typeof j.error !== 'string') return j;
    if (!/响应不是 JSON（HTTP 40[45]）/.test(j.error)) return j;
    return { ...j, ok: false, backendStale: true, error: '请完全退出并重新启动客户端' };
}

async function imageHostGet(path) {
    return imageHostApiHint(await apiGet(path));
}

async function imageHostPost(path, body) {
    return imageHostApiHint(await post(path, body));
}

function imageHostUsable() {
    return !!(ImageHostUI.status && ImageHostUI.status.enabled && ImageHostUI.status.usable);
}

/** 粘贴是否自动上传（配置里可关；状态没加载到时默认允许） */
ImageHostUI.pasteEnabled = function () {
    const ib = S.state && S.state.client && S.state.client.imageHost;
    if (ib && ib.uploadOnPaste === false) return false;
    return true;
};

async function refreshImageHostStatus(force) {
    if (!force && ImageHostUI.status && Date.now() - ImageHostUI.status.at < 30000) return ImageHostUI.status;
    const r = await imageHostGet('/api/imagehost/status');
    if (r && r.ok) {
        ImageHostUI.status = { ...r, at: Date.now() };
        updateImageHostUI();
    } else if (r && r.error) {
        ImageHostUI.status = { ...r, enabled: false, usable: false, error: r.error, at: Date.now() };
    }
    return ImageHostUI.status;
}

function updateImageHostUI() {
    const btn = $('btnImage');
    if (!btn) return;
    const usable = imageHostUsable();
    btn.classList.toggle('configured', usable);
    btn.title = usable
        ? '上传图片'
        : (ImageHostUI.status && ImageHostUI.status.enabled
            ? '请到设置 → 图床 补全上传接口'
            : '图床未启用');
}

/** 按文件头识别图片 MIME（与后端 sniffImage 的格式集合一致；仅前端兜底用） */
function sniffImageMimeFromBytes(bytes) {
    const b = bytes || [];
    if (!b || b.length < 12) return '';
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
        && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    const h6 = String.fromCharCode(b[0], b[1], b[2], b[3], b[4], b[5]);
    if (h6 === 'GIF87a' || h6 === 'GIF89a') return 'image/gif';
    if (String.fromCharCode(b[0], b[1], b[2], b[3]) === 'RIFF'
        && String.fromCharCode(b[8], b[9], b[10], b[11]) === 'WEBP') return 'image/webp';
    if (b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
    if (String.fromCharCode(b[4], b[5], b[6], b[7]) === 'ftyp'
        && /^avi[fs]$/.test(String.fromCharCode(b[8], b[9], b[10], b[11]))) return 'image/avif';
    return '';
}

/** 读文件为 base64 data URL；按实际字节修正 MIME（QQ 缓存常见 .jpg 扩展名 + GIF 内容） */
async function fileToDataUrl(file) {
    let realMime = '';
    try {
        const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
        realMime = sniffImageMimeFromBytes(head);
    } catch { /* 读不到文件头时沿用原类型 */ }
    // FileReader 会用 File.type 拼 data: 头；浏览器按 .jpg 给出 image/jpeg 时后端会判
    // “声明与实际格式不符”。用实际魔数重建 Blob，不改文件内容，只纠正声明的 MIME。
    const blob = realMime ? file.slice(0, file.size, realMime) : file;
    return new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || ''));
        fr.onerror = () => reject(fr.error || new Error('读取文件失败'));
        fr.readAsDataURL(blob);
    });
}

function shortUrl(u, n = 42) {
    const s = String(u || '');
    return s.length <= n ? s : s.slice(0, n - 1) + '…';
}

/** 把直链填进 URL 栏（展开媒体条 + 点亮 🔗 按钮） */
function fillImageUrl(url, { expand = true, toastMsg = true } = {}) {
    const inp = $('mediaUrl');
    if (!inp) return;
    if (expand) {
        const bar = $('composerMedia'), mb = $('btnMedia');
        if (bar) bar.style.display = 'flex';
        if (mb) mb.classList.add('open');
    }
    inp.value = url;
    updateMediaButton();
    if (toastMsg) toast('图片已上传，链接已填入', 3600);
}

/** 在 URL 栏上方追加/更新上传进度气泡 */
function imageQueueBubble() {
    const bar = $('composerMedia');
    if (!bar || !bar.parentNode) return null;
    let box = $('imageQueue');
    if (!box) {
        box = document.createElement('div');
        box.id = 'imageQueue';
        box.className = 'image-queue';
        bar.parentNode.insertBefore(box, bar);
    }
    return box;
}

function renderImageQueue() {
    const box = imageQueueBubble();
    if (!box) return;
    if (!ImageHostUI.queue.length) {
        box.style.display = 'none';
        box.innerHTML = '';
        return;
    }
    box.style.display = 'flex';
    box.innerHTML = ImageHostUI.queue.map(item => (
        '<div class="iq-item">'
        + (item.thumbUrl ? '<img src="' + esc(item.thumbUrl) + '" alt="">' : '<span class="iq-ph">🖼️</span>')
        + '<div class="iq-meta"><div class="iq-name">' + esc(shortUrl(item.name || 'image', 26)) + '</div>'
        + '<div class="iq-bar"><i style="width:' + (Number(item.progress) || 0) + '%"></i></div>'
        + '<div class="iq-stat">' + esc(item.state || '准备中…') + '</div></div>'
        + '</div>'
    )).join('');
}

/** 上传一个文件；成功后填入 URL 栏 */
async function uploadImageFile(file, { silent = false } = {}) {
    if (!file) return { ok: false, error: '空文件' };
    await refreshImageHostStatus();
    if (!imageHostUsable()) {
        const st = ImageHostUI.status || {};
        const err = st.backendStale
            ? st.error
            : (st.enabled
                ? '请到设置 → 图床 补全上传接口'
                : '请到设置 → 图床 开启');
        if (!silent) toast(err, 5200);
        return { ok: false, error: err };
    }
    const maxBytes = Number(ImageHostUI.status.maxBytes) || 10 * 1024 * 1024;
    if (file.size > maxBytes) {
        const err = '图片超过 ' + (Math.round(maxBytes / 1024 / 102.4) / 10) + 'MB，请先压缩';
        if (!silent) toast(err, 4200);
        return { ok: false, error: err };
    }
    const id = ++ImageHostUI.seq;
    const item = { id, name: file.name || ('image-' + id), state: '上传中…', progress: 15 };
    try { item.thumbUrl = URL.createObjectURL(file); } catch { /* 忽略 */ }
    // DRRR 一次只发一张图：队列只保留当前这张的进度
    ImageHostUI.queue = [item];
    renderImageQueue();
    let r;
    try {
        const dataUrl = await fileToDataUrl(file);
        item.progress = 45;
        renderImageQueue();
        r = await imageHostPost('/api/imagehost/upload', { dataUrl });
    } catch (e) {
        r = { ok: false, error: (e && e.message) || String(e) };
    }
    if (!r || !r.ok) {
        const err = String((r && r.error) || '上传失败');
        item.state = '失败：' + err;
        item.progress = 100;
        renderImageQueue();
        if (!silent) toast('上传失败：' + err, 5000);
        setTimeout(() => {
            ImageHostUI.queue = ImageHostUI.queue.filter(x => x.id !== id);
            renderImageQueue();
        }, 6000);
        return { ok: false, error: err };
    }
    item.state = '已上传';
    item.progress = 100;
    renderImageQueue();
    fillImageUrl(r.url, { expand: true, toastMsg: !silent });
    setTimeout(() => {
        ImageHostUI.queue = ImageHostUI.queue.filter(x => x.id !== id);
        renderImageQueue();
    }, 3500);
    return { ok: true, url: r.url };
}

/**
 * 上传 QQ 本地缓存里的原图：把剪贴板 HTML 里的 file:/// 路径交给本机后端直读原文件。
 * 这样不受浏览器位图（只有首帧）和扩展名/MIME 错误（.jpg 实际是 GIF）的影响。
 */
async function uploadImagePath(localPath, { silent = false } = {}) {
    if (!localPath) return { ok: false, error: '缺少图片路径' };
    if (composeModeFromState(S.state) === 'action') {
        if (!silent) toast('动作模式不能附带图片', 3600);
        return { ok: false, error: '动作模式不能附带图片' };
    }
    await refreshImageHostStatus();
    if (!imageHostUsable()) {
        const st = ImageHostUI.status || {};
        const err = st.backendStale
            ? st.error
            : (st.enabled ? '请到设置 → 图床 补全上传接口' : '请到设置 → 图床 开启');
        if (!silent) toast(err, 5200);
        return { ok: false, error: err };
    }
    const id = ++ImageHostUI.seq;
    let name = String(localPath).split(/[\\/]/).pop() || 'image';
    try { name = decodeURIComponent(name); } catch { /* 保留原始名称 */ }
    const item = { id, name, state: '上传中…', progress: 35 };
    // DRRR 一次只发一张图：队列只保留当前这张的进度
    ImageHostUI.queue = [item];
    renderImageQueue();
    let r;
    try {
        r = await imageHostPost('/api/imagehost/upload-local', { path: localPath });
    } catch (e) {
        r = { ok: false, error: (e && e.message) || String(e) };
    }
    if (!r || !r.ok) {
        const err = String((r && r.error) || '上传失败');
        item.state = '失败：' + err;
        item.progress = 100;
        renderImageQueue();
        if (!silent) toast('上传失败：' + err, 5000);
        setTimeout(() => {
            ImageHostUI.queue = ImageHostUI.queue.filter(x => x.id !== id);
            renderImageQueue();
        }, 6000);
        return { ok: false, error: err };
    }
    item.state = r.animated ? '已上传（动图）' : '已上传';
    item.progress = 100;
    renderImageQueue();
    fillImageUrl(r.url, { expand: true, toastMsg: !silent });
    setTimeout(() => {
        ImageHostUI.queue = ImageHostUI.queue.filter(x => x.id !== id);
        renderImageQueue();
    }, 3500);
    return { ok: true, url: r.url, animated: !!r.animated };
}

/**
 * 从剪贴板 HTML 里找出「原图链接」。
 * 场景：别人在网页/别的图床上右键复制图片，剪贴板同时带 <img src> 和图片二进制。
 * 这时应该直接用原链接，绝不能再上传一份到客户端图床（避免重复转存、占用配额）。
 */
function imageUrlFromClipboardHtml(html) {
    const s = String(html || '');
    if (!s) return '';
    const re = /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
    let m;
    while ((m = re.exec(s))) {
        let raw = String(m[1] || m[2] || m[3] || '').trim();
        if (!raw) continue;
        if (/^\/\//.test(raw)) raw = 'https:' + raw;
        if (!/^https?:\/\//i.test(raw)) continue;   // data:/blob:/相对路径都跳过
        if (!isImageUrl(raw)) continue;
        return raw;
    }
    return '';
}

/**
 * 从剪贴板 HTML 里找出本机图片路径（QQNT 右键复制图片时会写 <img src="file:///...">）。
 * 返回原始 file:// URI 或 Windows 绝对路径；真正的目录白名单与魔数校验由后端负责。
 */
function imageFilePathFromClipboardHtml(html) {
    const s = String(html || '');
    if (!s) return '';
    const re = /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
    let m;
    while ((m = re.exec(s))) {
        let raw = String(m[1] || m[2] || m[3] || '').trim();
        if (!raw) continue;
        raw = raw.replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;/g, "'");
        if (/^file:/i.test(raw)) return raw;
        if (/^[A-Za-z]:[\\/]/.test(raw)) return raw;
    }
    return '';
}

/** 拖拽链接时浏览器给的 text/uri-list（每行一个 URL，# 开头是注释） */
function imageUrlFromUriList(text) {
    const s = String(text || '');
    if (!s) return '';
    for (const line of s.split(/\r?\n/)) {
        let raw = line.trim();
        if (!raw || raw.startsWith('#')) continue;
        if (raw.startsWith('//')) raw = 'https:' + raw;
        if (!/^https?:\/\//i.test(raw)) continue;
        if (isImageUrl(raw)) return raw;
    }
    return '';
}

/** 从 DataTransfer / 剪贴板里取图片文件 */
function imageFilesFromDataTransfer(dt) {
    const files = [];
    if (!dt) return files;
    if (dt.files && dt.files.length) {
        for (const f of dt.files) if (f && /^image\//i.test(f.type || '') && f.size > 0) files.push(f);
        if (files.length) return files;
    }
    if (dt.items && dt.items.length) {
        for (const it of dt.items) {
            if (it.kind === 'file' && /^image\//i.test(it.type || '')) {
                const f = it.getAsFile();
                if (f) files.push(f);
            }
        }
    }
    return files;
}

/** 多张剪贴板图片时优先选真正的 GIF/原图，避免选到 QQ 同时提供的静态位图 */
async function preferredImageFile(files) {
    if (!files || !files.length) return null;
    if (files.length === 1) return files[0];
    let best = files[0];
    let bestScore = -1;
    for (const f of files.slice(0, 8)) {
        let mime = '';
        try {
            mime = sniffImageMimeFromBytes(new Uint8Array(await f.slice(0, 16).arrayBuffer()));
        } catch { /* 忽略读取失败 */ }
        const score = mime === 'image/gif' ? 3 : (mime === 'image/png' ? 1 : (mime ? 2 : 0));
        if (score > bestScore) { bestScore = score; best = f; }
    }
    return best;
}

/** 多图只发第一张，其余提示忽略 */
async function handleImageFiles(files) {
    if (!files || !files.length) return;
    if (composeModeFromState(S.state) === 'action') {
        toast('动作模式不能附带图片', 3600);
        return;
    }
    if (files.length > 1) toast('一次只能发一张图：已选择 1 张，其余 ' + (files.length - 1) + ' 张忽略', 3600);
    const chosen = await preferredImageFile(files);
    await uploadImageFile(chosen, { silent: false });
}

/** 发消息时若还在上传，给出提示 */
function imageHostPending() {
    return ImageHostUI.queue.some(x => x.state === '上传中…' || x.state === '准备中…');
}

function chooseImageFile() {
    const input = $('imageFileInput');
    if (input) input.click();
}

function bindImageHost() {
    // 选文件按钮
    const btn = $('btnImage');
    if (btn) btn.onclick = chooseImageFile;
    const input = $('imageFileInput');
    if (input) {
        input.onchange = () => {
            const files = imageFilesFromDataTransfer({ files: Array.from(input.files || []) });
            input.value = '';
            handleImageFiles(files);
        };
    }
    // 粘贴：只拦含图片的剪贴板内容，纯文本粘贴保持原样
    const inp = $('msgInput');
    if (inp) {
        inp.addEventListener('paste', (ev) => {
            if (!ImageHostUI.pasteEnabled()) return;
            const cd = ev.clipboardData;
            const files = imageFilesFromDataTransfer(cd);
            const html = cd.getData('text/html');
            const plainText = cd.getData('text/plain') || '';
            // 剪贴板里带原图链接（从网页/别的图床复制的图片）→ 直接用原链接，
            // 不再上传一份到客户端图床：避免重复转存、浪费 24 小时配额，也尊重原作者图床。
            const remote = imageUrlFromClipboardHtml(html);
            // QQNT 右键复制图片：HTML 里是 file:/// 本地缓存路径，浏览器同时给位图。
            // 纯文本/聊天记录粘贴不抢，只有带图片文件或“无正文的本地图片”才处理。
            const local = imageFilePathFromClipboardHtml(html);
            if (!files.length && !(local && !plainText.trim())) return;
            ev.preventDefault();
            if (remote) {
                fillImageUrl(remote, { expand: true, toastMsg: false });
                return;
            }
            if (local) {
                // 后端直读原文件：保留 QQ 缓存里的 GIF 动画，不经过浏览器位图/MIME。
                uploadImagePath(local, { silent: true }).then((r) => {
                    if (r && r.ok) {
                        toast(r.animated ? '动图已上传，链接已填入' : '图片已上传，链接已填入', 3600);
                        return;
                    }
                    // 只有缓存路径/读取/格式问题才回退；图床限流等错误不重复上传
                    if (files.length && r && r.localError) return handleImageFiles(files);
                    if (r && r.error) toast(r.error, 5200);
                }).catch(() => { });
                return;
            }
            handleImageFiles(files);
        });
    }
    // 拖拽：拖进发言区任意位置
    const composer = document.querySelector('.composer');
    if (composer) {
        let depth = 0;
        const show = (on) => composer.classList.toggle('img-drop', on);
        composer.addEventListener('dragenter', (ev) => {
            if (!ev.dataTransfer || !Array.from(ev.dataTransfer.types || []).includes('Files')) return;
            ev.preventDefault();
            depth++;
            show(true);
        });
        composer.addEventListener('dragover', (ev) => {
            if (!ev.dataTransfer || !Array.from(ev.dataTransfer.types || []).includes('Files')) return;
            ev.preventDefault();
            try { ev.dataTransfer.dropEffect = 'copy'; } catch { /* 忽略 */ }
        });
        composer.addEventListener('dragleave', () => {
            depth = Math.max(0, depth - 1);
            if (!depth) show(false);
        });
        composer.addEventListener('drop', (ev) => {
            depth = 0;
            show(false);
            const dt = ev.dataTransfer;
            const files = imageFilesFromDataTransfer(dt);
            if (!files.length) return;
            ev.preventDefault();
            // 从网页/别的图床把图片拖进来时，dataTransfer 同样带原图链接。
            // 和粘贴一致：优先用原链接，不再转存到客户端图床。
            const remote = imageUrlFromClipboardHtml(dt.getData('text/html')) || imageUrlFromUriList(dt.getData('text/uri-list'));
            if (remote) {
                fillImageUrl(remote, { expand: true, toastMsg: false });
                return;
            }
            handleImageFiles(files);
        });
    }
    refreshImageHostStatus();
}

function updateMediaButton() {
    const btn = $('btnMedia'), inp = $('mediaUrl');
    if (!btn) return;
    btn.classList.toggle('has-url', !!(inp && inp.value.trim()));
}
function bindMediaBar() {
    const btn = $('btnMedia'), bar = $('composerMedia'), inp = $('mediaUrl'), clear = $('mediaClear');
    if (!bar || !btn) return;
    btn.onclick = () => {
        const show = bar.style.display === 'none' || !bar.style.display;
        bar.style.display = show ? 'flex' : 'none';
        btn.classList.toggle('open', show);
        if (show && inp) inp.focus();
    };
    if (clear) clear.onclick = () => { if (inp) inp.value = ''; updateMediaButton(); if (inp) inp.focus(); };
    if (inp) {
        inp.addEventListener('input', updateMediaButton);
        const mediaIme = bindImeGuard(inp, { composing: false, endedAt: 0 });
        inp.addEventListener('keydown', (ev) => {
            const imeEnter = imeEnterAction(ev, mediaIme);
            if (imeEnter) {
                if (imeEnter === 'commit') ev.preventDefault();
                return;
            }
            if (ev.key === 'Enter') { ev.preventDefault(); sendChat(); }
        });
    }
    updateMediaButton();
}
// ============================================================
// 音乐同步听（npbar）
// ============================================================
// 音频里当前装载/播放的歌（可能属于当前查看账号，也可能是切账号时被保留的上一账号的歌）
let npActive = null;         // { accountId, info }
let npWantedPlay = false;
// 已同意过自动同步听的账号（localStorage 持久化；首次询问同意后写入）
let npConsent = null;
// 本次会话中拒绝过首次询问的账号（不再自动弹询问，只保留手动同步按钮）
const npDeclined = new Set();
const NP_CONSENT_KEY = 'drrr-np-consent';
// 切换账号/房间时“是否切换为当前房间歌曲”的选择按“账号 + 当前歌曲（含开始时间）”分别记住：
// switch=再遇到这一首歌时自动切过去；keep=再遇到这一首歌时保持当前。换到另一首歌（新的开始时间/key）会重新询问。
const NP_SWITCH_PREF_KEY = 'drrr-np-switch-pref';            // 旧版全局偏好 key：仅用于迁移时清理，避免继续压住其他房间的新歌
const NP_SONG_CHOICES_KEY = 'drrr-np-song-choices';           // { [accountId|songKey]: { choice:'switch'|'keep', at } }
let npSongChoices = null;
// 切换询问去重键（accountId|key），避免同一首歌重复弹窗
let npPromptedKey = '';
let npPromptBusy = '';   // 正在显示的音乐询问（防止 npTick 每秒重复弹窗）
// 超过歌曲时长后允许的极小容差（秒），避免刚好卡在末尾 1 秒内仍弹询问
const NP_END_GRACE_SEC = 0.25;
// 曾经在本地真正播放到结束的歌曲 key（服务器 np 可能滞后或缺少时长，记住它避免换房时再次提示/播放）
const npEndedKeys = new Map();
// 服务器对部分直链/直传音乐不给 duration；在弹窗或自动播放前异步探测音频元数据得到真实时长
const npDurationCache = new Map();      // url -> 秒
const npDurationFailedAt = new Map();   // url -> 上次探测失败/超时时间（短时间不反复探测）
const npDurationPending = new Map();    // url -> Promise<number>
const npAliveChecks = new Map();        // info.key -> { at, promise }
const npAutoPending = new Set();        // 防止元数据探测期间 npTick 重复触发自动切歌/自动播放
const NP_PROBE_TIMEOUT_MS = 5000;
// 同房间同曲的播放锚点连续容差：DRRR 的 np.time 是秒级时间，两个账号各自观察时可能相差 1～2 秒。
// 这种小幅时间差不是换歌，切账号时必须沿用正在播放的 audio 与 npActive.info，不能重设 currentTime。
const NP_SAME_TRACK_SKEW_SEC = 5;
// 后端成功观察 np 的时间超过此宽限仍未收到任何更新，就显示“暂时无法更新/正在重连”，不把旧快照当新歌。
// 后端正常每轮约数秒并会推送轻量心跳；30 秒足够跨过偶发网络抖动，又不会无限信任旧记录。
const NP_OBSERVATION_STALE_MS = 30000;
// 房间音乐锁：只影响本浏览器面板的播放选择，不停止后端各房间的 np 采集。
// 锁定目标按房间 ID 保存；房间名称只用于展示，不能作为身份。
const NP_ROOM_LOCK_KEY = 'drrr-np-room-lock';
let npRoomLockState;
let npPolicyRev = 0;              // 锁定/解锁时递增，丢弃旧策略下挂起的探测与弹窗回调
let npAudioIntentRev = 0;         // 每次装载/停止/发起播放时递增，旧 play() 回调不能覆盖新状态
let npIdleExpanded = false;       // 空闲收起时由用户手动展开（本次页面会话有效，切歌后恢复自动策略）
let npSwitchPrompt = null;        // 当前普通的“是否切换歌曲”询问；锁定时主动取消
let npLockedRetryNeeded = false;  // 锁定房间的自动播放被拦截/失败：保持锁定，下一次点击优先重试它
let npSyncListenKnown = true;      // 记住最近一次 state 的全局总闸；切账号 S.state 暂空时也不能误开
let npUnlockHoldKey = '';          // 显式“解除锁定但不切歌”后，暂不按普通规则自动改用当前查看房间
let npLockPopoverPinned = false;
let npLockHoverTimer = null;
let npLockHideTimer = null;
/** 一起看悬浮窗打开且总开关开启时，音乐全部暂停避让；只读标记，不改写音乐房间锁/播放偏好。 */
function watchMusicSuppressed() {
    try {
        const wt = window.WatchTogether;
        return !!(wt && typeof wt.isMusicSuppressed === 'function' && wt.isMusicSuppressed());
    } catch { return false; }
}
function npRoomLockWrite() {
    try {
        if (npRoomLockState) localStorage.setItem(NP_ROOM_LOCK_KEY, JSON.stringify(npRoomLockState));
        else localStorage.removeItem(NP_ROOM_LOCK_KEY);
    } catch { /* 本地存储不可用时保留本次页面会话语义 */ }
}
function npRoomLockGet() {
    if (npRoomLockState !== undefined) return npRoomLockState;
    npRoomLockState = null;
    try {
        const raw = JSON.parse(localStorage.getItem(NP_ROOM_LOCK_KEY) || 'null');
        if (raw && typeof raw === 'object' && raw.roomId) {
            const roomId = String(raw.roomId).trim();
            if (roomId) {
                npRoomLockState = {
                    roomId,
                    roomName: String(raw.roomName || roomId),
                    lockedAt: Number(raw.lockedAt) || Date.now()
                };
            }
        }
    } catch { /* 坏数据按未锁定处理 */ }
    return npRoomLockState;
}
/** 设置或清除锁定；状态变化时让旧策略的异步回调全部失效。 */
function npRoomLockSet(lock) {
    if (lock && lock.roomId) {
        npRoomLockState = {
            roomId: String(lock.roomId),
            roomName: String(lock.roomName || lock.roomId),
            lockedAt: Number(lock.lockedAt) || Date.now()
        };
    } else {
        npRoomLockState = null;
    }
    npRoomLockWrite();
    npPolicyRev++;
    npLockedRetryNeeded = false;
    npUnlockHoldKey = '';
    npPromptBusy = '';
    const prompt = npSwitchPrompt;
    npSwitchPrompt = null;
    if (prompt && prompt.open) {
        prompt.cancelled = true;
        try { uiDialogClose(false); } catch { /* 普通询问尚未打开时无需关闭 */ }
    }
}
/** 当前面板正在查看的房间 ID（来自状态快照，回退到账号列表）。 */
function npViewedRoomId() {
    const st = S.state;
    const room = st && st.room;
    const rid = room ? (room.id || room.roomId || '') : '';
    if (rid) return String(rid);
    const acc = accountById(S.accountId);
    return String((acc && acc.roomId) || '');
}
function npViewedRoomName() {
    const st = S.state;
    if (st && st.room && (st.room.name || st.room.id)) return String(st.room.name || st.room.id);
    const acc = accountById(S.accountId);
    return String((acc && (acc.roomName || acc.roomId)) || '');
}
/**
 * 汇总所有账号可用的房间音乐快照。当前查看账号的 S.state 更新更及时，用它覆盖账号列表缓存。
 * offline/full 不再刷新 np，保留的旧记录不能当作“还在播”。
 */
function npRoomObservationEntries() {
    const byId = new Map();
    for (const a of (S.accounts || [])) {
        if (!a || !a.id) continue;
        byId.set(String(a.id), {
            accountId: String(a.id),
            mode: String(a.mode || ''),
            roomId: String(a.roomId || ''),
            roomName: String(a.roomName || ''),
            np: a.np || null,
            npObservedAt: a.npObservedAt,
            npVersion: a.npVersion
        });
    }
    const st = S.state;
    if (st && st.id && (!S.accountId || String(st.id) === String(S.accountId))) {
        const prev = byId.get(String(st.id)) || { accountId: String(st.id) };
        const sm = st.music || {};
        const stObservedAt = sm.npObservedAt !== undefined ? sm.npObservedAt
            : (st.npObservedAt !== undefined ? st.npObservedAt : prev.npObservedAt);
        byId.set(String(st.id), {
            ...prev,
            mode: String(st.mode || prev.mode || ''),
            roomId: st.room ? String(st.room.id || st.room.roomId || '') : '',
            roomName: st.room ? String(st.room.name || '') : '',
            np: st.room ? (st.room.np || st.room.music || null) : null,
            npObservedAt: stObservedAt,
            npVersion: sm.npVersion !== undefined ? sm.npVersion : (st.npVersion !== undefined ? st.npVersion : prev.npVersion)
        });
    }
    return Array.from(byId.values()).filter(x => x.mode !== 'offline' && x.mode !== 'full');
}
/**
 * 锁定目标的完整可用性：
 * - unavailable：本地没有仍在线/半静默且位于该房间的账号（离线、退出、换房、被踢等）；
 * - stale：有账号在房，但一直没有新的后端观察（断网/房间读取失败/重连中），旧 np 不能拿来启动新播放；
 * - empty：刚刚确认房间没有可解析的音乐；
 * - active：有新鲜 np，取开始时间最新的一首（同房账号只差 1～2 秒时由调用方保留原锚点）。
 * 旧后端没有 npObservedAt 字段时按“仍在观察”兼容；显式 0（新版尚未首轮确认）按 stale。
 */
function npLockedTargetState(locked, nowMs) {
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    if (!locked || !locked.roomId) return { status: 'unlocked', info: null, observation: null, roomName: '' };
    const inRoom = [], fresh = [];
    let roomName = '';
    for (const ent of npRoomObservationEntries()) {
        if (String(ent.roomId || '') !== locked.roomId) continue;
        inRoom.push(ent);
        if (ent.roomName && !roomName) roomName = ent.roomName;
        const at = ent.npObservedAt;
        const legacy = at === undefined || at === null;
        const atNum = Number(at) || 0;
        if (legacy || (atNum > 0 && now - atNum <= NP_OBSERVATION_STALE_MS)) fresh.push(ent);
    }
    if (roomName && locked.roomName !== roomName) {
        locked.roomName = roomName;
        npRoomLockWrite();
    }
    if (!inRoom.length) {
        return { status: 'unavailable', info: null, observation: null, roomName: locked.roomName || locked.roomId, observers: 0 };
    }
    if (!fresh.length) {
        return { status: 'stale', info: null, observation: null, roomName: locked.roomName || locked.roomId, observers: inRoom.length };
    }
    let best = null, bestStart = -Infinity, observedAt = 0;
    for (const ent of fresh) {
        const info = npInfo(ent.np);
        if (!info) continue;
        const start = Number(info.start) || 0;
        if (!best || start > bestStart) {
            best = { accountId: ent.accountId, roomId: locked.roomId, info, observedAt: Number(ent.npObservedAt) || 0 };
            bestStart = start;
        }
        observedAt = Math.max(observedAt, Number(ent.npObservedAt) || 0);
    }
    if (best) return { status: 'active', info: best.info, observation: best, roomName: locked.roomName || locked.roomId, observedAt, observers: inRoom.length };
    return { status: 'empty', info: null, observation: null, roomName: locked.roomName || locked.roomId, observedAt, observers: inRoom.length };
}
/** 仅为 active 状态取最新可播放快照；stale 不会返回旧歌用于启动新播放。 */
function npLockedObservation(locked) {
    const target = npLockedTargetState(locked);
    return target.status === 'active' ? target.observation : null;
}
function npLockedActiveInfo(locked) {
    return (locked && npActive && npActive.roomId === locked.roomId && npActive.info) ? npActive.info : null;
}
function npLockedSongStillWanted(info, roomId) {
    const locked = npRoomLockGet();
    return !!(locked && locked.roomId === roomId && syncListenEnabled() && npActive &&
        npActive.roomId === roomId && npActive.info && npActive.info.key === info.key &&
        !npEnded(info, $('npAudio')));
}
/** 锁定房间的歌出现在后台：仅在仍锁定同一房间、同一首歌且未结束时开始播放。 */
function npAdoptLockedSong(info, roomId) {
    if (!info || !info.url) return;
    const guard = () => npLockedSongStillWanted(info, roomId);
    if (npEnded(info, $('npAudio'))) return;
    npAutoplayIfAlive(info, 'lock:' + roomId, guard, 'lock|' + roomId + '|' + info.key);
}
function npLockedStatusText(locked, target) {
    const ts = target || npLockedTargetState(locked);
    if (!syncListenEnabled()) return '全局同步听已关闭；锁定设置保留，开启后继续只收听从这间房。';
    if (ts.status === 'unavailable') return '无法获取音乐：本地没有在线账号位于这个房间。';
    if (ts.status === 'stale') return '暂时无法更新房间音乐，正在重连…';
    const audio = $('npAudio');
    const info = npLockedActiveInfo(locked) || ts.info;
    if (info) {
        if (npEnded(info, audio)) return '《' + info.title + '》已结束，正在等待下一首。';
        if (!info.url) return '《' + info.title + '》暂无可播放地址。';
        if (audio && !audio.paused) return '正在播放：《' + info.title + '》';
        if (npLockedRetryNeeded) return '《' + info.title + '》的自动播放被拦截或暂时失败，点击主按钮重试。';
        return '已暂停：《' + info.title + '》';
    }
    if (ts.status === 'empty') return '房间暂时没有音乐，正在等待…';
    return '正在等待音乐…';
}
function npLockPopoverFill(locked) {
    const pop = $('npLockPopover');
    if (!pop || !locked) return;
    const nameEl = $('npLockPopoverName'), statusEl = $('npLockPopoverStatus');
    if (nameEl) { nameEl.textContent = locked.roomName || locked.roomId; nameEl.title = locked.roomName || locked.roomId; }
    if (statusEl) statusEl.textContent = npLockedStatusText(locked);
}
function npLockPopoverPosition() {
    const pop = $('npLockPopover'), btn = $('npRoomLock');
    if (!pop || !btn || pop.hidden || typeof btn.getBoundingClientRect !== 'function') return;
    const rect = btn.getBoundingClientRect();
    const vw = (typeof window !== 'undefined' && Number(window.innerWidth)) || 1024;
    const vh = (typeof window !== 'undefined' && Number(window.innerHeight)) || 768;
    const margin = 8, gap = 8;
    pop.style.position = 'fixed';
    pop.style.left = margin + 'px';
    pop.style.top = margin + 'px';
    const pw = Number(pop.offsetWidth) || 280, ph = Number(pop.offsetHeight) || 150;
    let left = Number(rect.left) || margin;
    if (left + pw > vw - margin) left = vw - pw - margin;
    if (left < margin) left = margin;
    let top = (Number(rect.top) || 0) - ph - gap;
    if (top < margin) top = (Number(rect.bottom) || 0) + gap;
    if (top + ph > vh - margin) top = Math.max(margin, vh - ph - margin);
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
}
function npShowLockPopover(pinned) {
    const locked = npRoomLockGet(), pop = $('npLockPopover'), btn = $('npRoomLock');
    if (!locked || !pop) return;
    if (npLockHideTimer) { clearTimeout(npLockHideTimer); npLockHideTimer = null; }
    if (pinned) npLockPopoverPinned = true;
    pop.hidden = false;
    pop.classList.add('open');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    npLockPopoverFill(locked);
    npLockPopoverPosition();
}
function npHideLockPopover(force) {
    if (npLockPopoverPinned && !force) return;
    if (npLockHoverTimer) { clearTimeout(npLockHoverTimer); npLockHoverTimer = null; }
    if (npLockHideTimer) { clearTimeout(npLockHideTimer); npLockHideTimer = null; }
    if (force) npLockPopoverPinned = false;
    const pop = $('npLockPopover'), btn = $('npRoomLock');
    if (pop) { pop.hidden = true; pop.classList.remove('open'); }
    if (btn) btn.setAttribute('aria-expanded', 'false');
}
function npScheduleLockPopover(show, pinned) {
    if (show) {
        if (npLockHideTimer) { clearTimeout(npLockHideTimer); npLockHideTimer = null; }
        if (npLockHoverTimer) clearTimeout(npLockHoverTimer);
        npLockHoverTimer = setTimeout(() => { npLockHoverTimer = null; npShowLockPopover(!!pinned); }, pinned ? 0 : 180);
    } else {
        if (npLockHoverTimer) { clearTimeout(npLockHoverTimer); npLockHoverTimer = null; }
        if (npLockHideTimer) clearTimeout(npLockHideTimer);
        npLockHideTimer = setTimeout(() => { npLockHideTimer = null; npHideLockPopover(false); }, 160);
    }
}
function npRenderRoomLockButton(locked) {
    const btn = $('npRoomLock'), pop = $('npLockPopover');
    if (!btn) return;
    const on = !!locked;
    btn.classList.toggle('locked', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (on) {
        const name = locked.roomName || locked.roomId;
        btn.disabled = false;
        // 固定短文案；完整房名与状态用自定义信息框，悬停/键盘聚焦可看，点击/触屏可固定打开。
        const ico = btn.querySelector('.np-lock-ico');
        const lbl = btn.querySelector('.np-lock-label');
        if (ico && lbl) {
            ico.textContent = '🔒';
            lbl.textContent = ' 已锁定';
        } else {
            btn.textContent = '🔒 已锁定';
        }
        btn.removeAttribute('title');
        btn.setAttribute('aria-haspopup', 'dialog');
        btn.setAttribute('aria-expanded', pop && !pop.hidden ? 'true' : 'false');
        btn.setAttribute('aria-label', '已锁定房间：' + name + '。点击查看详情并选择是否解除锁定');
        if (pop && !pop.hidden) { npLockPopoverFill(locked); npLockPopoverPosition(); }
    } else {
        const rid = npViewedRoomId();
        if (pop && !pop.hidden) npHideLockPopover(true);
        btn.disabled = !rid;
        const ico = btn.querySelector('.np-lock-ico');
        const lbl = btn.querySelector('.np-lock-label');
        if (ico && lbl) {
            ico.textContent = '🔓';
            lbl.textContent = ' 锁定当前房间';
        } else {
            btn.textContent = '🔓 锁定当前房间';
        }
        btn.removeAttribute('aria-haspopup');
        btn.removeAttribute('aria-expanded');
        btn.title = rid ? '开启后只收听当前查看房间的音乐；即使切到别的房间也继续播放锁定房间，锁定期间的新歌会自动跟播。'
            : '当前没有正在查看的房间，暂时无法锁定。';
        btn.setAttribute('aria-label', '锁定当前房间');
    }
}
function npMusicBoxText() {
    const st = S.state || {};
    const audio = $('npAudio');
    const locked = npRoomLockGet();
    if (watchMusicSuppressed()) {
        return '一起看播放中，音乐已暂停避让；关闭一起看后恢复'
            + (locked ? '锁定房间【' + (locked.roomName || locked.roomId) + '】的音乐。' : '。');
    }
    if (!syncListenEnabled()) {
        return locked ? '🔇 同步听已关闭；房间锁定保留【' + (locked.roomName || locked.roomId) + '】，重新开启后继续只收听该房间'
            : '🔇 同步听已关闭；当前没有播放音乐';
    }
    if (locked) {
        const room = locked.roomName || locked.roomId;
        const target = npLockedTargetState(locked);
        const info = npLockedActiveInfo(locked);
        if (!info) {
            if (target.status === 'unavailable') return '⚠️ 已锁定【' + room + '】，但本地没有在线账号位于这个房间，无法获取音乐。';
            if (target.status === 'stale') return '⏳ 已锁定【' + room + '】，暂时无法更新房间音乐，正在重连…';
            if (target.status === 'active' && target.info && !target.info.url) return '🔒 已锁定【' + room + '】：《' + target.info.title + '》暂无可播放地址';
            return '🔒 已锁定【' + room + '】，暂时没有音乐，正在等待…';
        }
        if (target.status === 'stale') return '⏳ 已锁定【' + room + '】，暂时无法更新房间音乐，正在重连…（保留当前音轨）';
        if (npEnded(info, audio)) return '🔒 已锁定【' + room + '】：《' + info.title + '》已结束，正在等待下一首';
        if (!info.url) return '🔒 已锁定【' + room + '】：《' + info.title + '》暂无可播放地址';
        const paused = !!(audio && audio.paused);
        return '🔒 已锁定【' + room + '】：' + (paused ? '已暂停' : '正在播放') + '《' + info.title + '》' +
            npFmt(npPosition(info, audio)) + (info.dur ? ' / ' + npFmt(info.dur) : '') + (paused ? '' : '（同步中）');
    }
    const mu = st.music || {};
    const info = npInfo(mu.np || (st.room && st.room.np));
    if (!info) return '当前没有播放音乐（在下方搜索并点播，或在房间发送「/点播 歌名」）';
    const ended = npEnded(info, audio);
    return '♪ ' + (ended ? '已结束：' : '当前播放：') + info.title + (info.url ? '' : '（无可用播放地址）');
}
/**
 * 后端轻量 room-np 广播：同时承载“换歌”与同 np 的新鲜度心跳。
 * 只接受不早于当前观察时间的快照，直接更新账号列表（以及当前查看的 S.state）里的 np/observedAt，
 * 让房间锁在完整 accounts 列表到达前就能起播，也让后台账号的旧 np 按时间自然变旧。
 */
function onRoomNpEvent(data) {
    if (!data || !data.roomId) return;
    const rid = String(data.roomId);
    const at = Number(data.observedAt) || 0;
    if (!(at > 0)) return;
    const np = data.np || null;
    const ver = Number(data.version) || 0;
    let changed = false;
    for (const a of (S.accounts || [])) {
        if (!a || String(a.roomId || '') !== rid) continue;
        if (at < (Number(a.npObservedAt) || 0)) continue;
        a.np = np;
        a.npObservedAt = at;
        a.npVersion = ver;
        if (data.roomName) a.roomName = String(data.roomName);
        changed = true;
    }
    const st = S.state;
    if (st && st.room && String(st.room.id || st.room.roomId || '') === rid) {
        const sm = st.music || (st.music = {});
        if (at >= (Number(sm.npObservedAt) || 0)) {
            sm.np = np;
            sm.npObservedAt = at;
            sm.npVersion = ver;
            st.npObservedAt = at;
            st.npVersion = ver;
            st.room.np = np;
            if (st.room.music) st.room.music = np;
            const cached = accountById(st.id);
            if (cached) { cached.np = st.room.np || null; cached.npObservedAt = at; cached.npVersion = ver; }
            changed = true;
        }
    }
    if (!changed) return;
    try { updateNpBar(); } catch { /* 忽略 */ }
    const box = $('npBox');
    if (box && $('musicDrawer') && $('musicDrawer').classList.contains('open')) {
        try { box.textContent = npMusicBoxText(); } catch { /* 忽略 */ }
    }
}
function npChoiceKey(accountId, info) {
    return String(accountId || '') + '|' + String((info && info.key) || '');
}
function npSongChoiceMap() {
    if (npSongChoices) return npSongChoices;
    npSongChoices = {};
    try {
        const raw = JSON.parse(localStorage.getItem(NP_SONG_CHOICES_KEY) || '{}');
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
            for (const [k, v] of Object.entries(raw)) {
                const choice = v && typeof v === 'object' ? v.choice : v;
                if (choice === 'switch' || choice === 'keep') npSongChoices[k] = { choice, at: Number(v && v.at) || 0 };
            }
        }
        // 旧版保存的是全局偏好（不区分歌曲），会让别的房间之后的新歌也不提示；迁移时直接丢弃。
        localStorage.removeItem(NP_SWITCH_PREF_KEY);
    } catch { /* 忽略 */ }
    return npSongChoices;
}
function npSongChoiceGet(accountId, info) {
    const map = npSongChoiceMap();
    const ent = map[npChoiceKey(accountId, info)];
    return ent && (ent.choice === 'switch' || ent.choice === 'keep') ? ent.choice : '';
}
function npSongChoiceSet(accountId, info, choice) {
    if (choice !== 'switch' && choice !== 'keep') return;
    const map = npSongChoiceMap();
    map[npChoiceKey(accountId, info)] = { choice, at: Date.now() };
    const keys = Object.keys(map);
    if (keys.length > 300) {
        keys.sort((a, b) => (Number(map[a] && map[a].at) || 0) - (Number(map[b] && map[b].at) || 0));
        for (const k of keys.slice(0, keys.length - 300)) delete map[k];
    }
    try { localStorage.setItem(NP_SONG_CHOICES_KEY, JSON.stringify(map)); } catch { /* 忽略 */ }
}
function npRememberEndedKey(key) {
    const k = String(key || '');
    if (!k) return;
    npEndedKeys.set(k, Date.now());
    while (npEndedKeys.size > 200) npEndedKeys.delete(npEndedKeys.keys().next().value);
}
/** 异步探测音频元数据时长（不占用正在播放的 npAudio；同一 URL 只探测一次并缓存） */
function npProbeDuration(info) {
    if (!info) return Promise.resolve(0);
    if (info.dur > 0) return Promise.resolve(info.dur);
    const url = String(info.url || '');
    if (!url) return Promise.resolve(0);
    if (npDurationCache.has(url)) return Promise.resolve(npDurationCache.get(url));
    const failedAt = npDurationFailedAt.get(url) || 0;
    if (failedAt && Date.now() - failedAt < 60000) return Promise.resolve(0);
    if (npDurationPending.has(url)) return npDurationPending.get(url);
    const p = new Promise(resolve => {
        let done = false, probe = null, timer = null;
        const finish = (dur) => {
            if (done) return;
            done = true;
            try { clearTimeout(timer); } catch { /* 忽略 */ }
            try {
                if (probe) {
                    if (typeof probe.pause === 'function') probe.pause();
                    if (typeof probe.removeAttribute === 'function') probe.removeAttribute('src');
                    if (typeof probe.load === 'function') probe.load();
                }
            } catch { /* 忽略 */ }
            npDurationPending.delete(url);
            if (Number.isFinite(dur) && dur > 0) {
                npDurationCache.set(url, dur);
                while (npDurationCache.size > 300) npDurationCache.delete(npDurationCache.keys().next().value);
                resolve(dur);
            } else {
                npDurationFailedAt.set(url, Date.now());
                resolve(0);
            }
        };
        try {
            probe = new Audio();
            probe.preload = 'metadata';
            const onMeta = () => {
                const d = Number(probe && probe.duration);
                if (Number.isFinite(d) && d > 0) finish(d);
            };
            if (typeof probe.addEventListener === 'function') {
                probe.addEventListener('loadedmetadata', onMeta);
                probe.addEventListener('durationchange', onMeta);
                probe.addEventListener('error', () => finish(0));
            }
            timer = setTimeout(() => finish(0), NP_PROBE_TIMEOUT_MS);
            probe.src = url;
            try { if (typeof probe.load === 'function') probe.load(); } catch { /* 忽略 */ }
        } catch { finish(0); }
    });
    npDurationPending.set(url, p);
    return p;
}
/**
 * 在提示/自动播放前异步确认“当前房间这首歌还没结束”。
 * 已知时长的走同步时间判断；服务器缺 duration 的先用 npProbeDuration 探测真实时长，绝不在探测完成前弹窗。
 * 探测失败也无法证明还在播放时返回 false（不自动提示/播放，仍可手动点同步听）。
 */
function npIsAlive(info, audio) {
    if (!info) return Promise.resolve(false);
    if (npEnded(info, audio)) return Promise.resolve(false);
    if (info.dur > 0) return Promise.resolve(true);
    const ck = String(info.key || info.url || '');
    const cached = npAliveChecks.get(ck);
    if (cached && Date.now() - cached.at < NP_PROBE_TIMEOUT_MS + 8000) return cached.promise;
    const p = (async () => {
        const d = await npProbeDuration(info);
        if (!(d > 0)) return false;
        try { info.dur = d; } catch { /* 忽略 */ }
        // npEnded 现在能用真实时长判断：已到期/已播完会记入 endedKeys
        return !npEnded(info, audio);
    })();
    npAliveChecks.set(ck, { at: Date.now(), promise: p });
    while (npAliveChecks.size > 200) npAliveChecks.delete(npAliveChecks.keys().next().value);
    return p;
}
/**
 * 给 npbar 的“当前房间正在播放”提示用：只在该歌已确认还没结束时返回 true。
 * 缺时长时后台探测元数据并刷新横条，探测完成前先不显示，避免把已经结束的歌写成“正在播放”。
 */
function npViewedAliveForUi(info, audio) {
    if (!info || !info.url) return false;
    if (npEnded(info, audio)) return false;
    if (info.dur > 0) return true;
    const url = String(info.url || '');
    const failedAt = url ? (npDurationFailedAt.get(url) || 0) : 0;
    if (failedAt && Date.now() - failedAt < 60000) return false;
    const ck = 'ui|' + String(info.key || url);
    if (!npAutoPending.has(ck)) {
        npAutoPending.add(ck);
        npIsAlive(info, audio).then(() => {
            npAutoPending.delete(ck);
            try { updateNpBar(); } catch { /* 忽略 */ }
        }).catch(() => npAutoPending.delete(ck));
    }
    return false;
}
function npConsentSet() {
    if (npConsent) return npConsent;
    npConsent = new Set();
    try {
        const arr = JSON.parse(localStorage.getItem(NP_CONSENT_KEY) || '[]');
        if (Array.isArray(arr)) for (const x of arr) if (x) npConsent.add(String(x));
    } catch { /* 忽略 */ }
    return npConsent;
}
function npSetConsent(accountId, on) {
    if (!accountId) return;
    const set = npConsentSet();
    if (on) set.add(String(accountId)); else set.delete(String(accountId));
    try { localStorage.setItem(NP_CONSENT_KEY, JSON.stringify([...set])); } catch { /* 忽略 */ }
}
function npHasConsent(accountId) {
    return !!(accountId && npConsentSet().has(String(accountId)));
}
function npAccountLabel(accountId) {
    const a = (S.accounts || []).find(x => x && x.id === accountId);
    if (a) return a.label || (a.profile && a.profile.name) || a.name || accountId;
    if (S.state && S.state.id === accountId) return S.state.label || (S.state.profile && S.state.profile.name) || accountId;
    return accountId || '当前账号';
}
function npActiveInfo() { return npActive ? npActive.info : null; }
/** 同房间多账号 np 校准：同房账号里取开始时间最新的那首歌（兼容单个账号观察滞后），切账号/刷新时自动对齐为同一首 */
function roomSyncedNpInfo() {
    const st = S.state;
    const acctId = S.accountId || '';
    const acc = accountById(acctId);
    const curNp = (st && ((st.room && st.room.np) || (st.music && st.music.np))) || (acc && acc.np) || null;
    let best = npInfo(curNp);
    let bestStart = best ? best.start : -1;
    const roomId = String((st && st.room && (st.room.id || st.room.roomId)) || (acc && acc.roomId) || '');
    if (roomId) {
        for (const a of (S.accounts || [])) {
            if (!a || a.id === acctId || !a.np) continue;
            if (String(a.roomId || '') !== roomId) continue;
            if (a.mode === 'offline' || a.mode === 'full') continue;
            const info = npInfo(a.np);
            if (!info) continue;
            if (info.start > bestStart) { best = info; bestStart = info.start; }
        }
    }
    return best;
}
function viewedNpInfo() { return roomSyncedNpInfo(); }
function artistText(value) {
    if (Array.isArray(value)) return value.map(a => (typeof a === 'string' ? a : (a && a.name) || '')).filter(Boolean).join(' / ');
    if (value && typeof value === 'object') return value.name || '';
    return String(value || '').trim();
}
function songLabel(name, artist) {
    const n = String(name || '未知歌曲').trim();
    const a = artistText(artist);
    if (!a || n.includes(a)) return n;
    return n + ' - ' + a;
}
function npInfo(np) {
    if (!np) return null;
    let url = np.playURL || np.url || '';
    if (url && url.charAt(0) === '/') url = 'https://drrr.com' + url;
    else if (url && url.startsWith('//')) url = 'https:' + url;
    let title = np.name || np.song || np.title || (np.music && np.music.name) || (url ? '未知歌曲' : '');
    if (!title) return null;
    const info = np.info && typeof np.info === 'object' ? np.info : null;
    const artist = artistText(np.artists ?? np.artist
        ?? (np.music && (np.music.artists ?? np.music.artist))
        ?? (info && (info.artists ?? info.artist ?? info.singer)));
    title = songLabel(title, artist);
    const start = Number(np.time || 0);
    let dur = Number(np.duration || np.duration_full || 0);
    if (!(dur > 0) && url && npDurationCache.has(url)) dur = npDurationCache.get(url);
    return {
        url, title, start, dur,
        key: String(np.id || url || title) + '|' + start + '|' + (url ? '1' : '0'),
        share: np.shareURL || np.url || url
    };
}
/** 两个 np 是否只是同一场播放的不同时间快照（而不是换歌/重播）。 */
function npSameTrack(a, b) {
    if (!a || !b) return false;
    if (a.key && a.key === b.key) return true;
    const sameUrl = !!(a.url && b.url && a.url === b.url);
    const sameTitle = !!(a.title && b.title && a.title === b.title);
    if (!sameUrl && !sameTitle) return false;
    const sa = Number(a.start) || 0, sb = Number(b.start) || 0;
    if (!sa || !sb) return true;
    return Math.abs(sa - sb) <= NP_SAME_TRACK_SKEW_SEC;
}
function currentNp() {
    const st = S.state;
    if (!st) return null;
    return (st.room && st.room.np) || (st.music && st.music.np) || null;
}
function npRawPosition(info, audio) {
    if (info && info.start) return Math.max(0, Date.now() / 1000 - info.start);
    if (!audio) return 0;
    if (info && audio.dataset && audio.dataset.npKey !== info.key) return 0;
    return audio.currentTime || 0;
}
function npPosition(info, audio) {
    const a = audio || $('npAudio');
    const pos = npRawPosition(info, a);
    const limit = info && info.dur > 0 ? info.dur : Infinity;
    return Math.min(pos, limit);
}
/** 仅按歌曲时间判断是否已经播完：房间音乐开始时间 + 可播放时长 <= 当前时间（不依赖本地音频是否已装载） */
function npTimeExpired(info) {
    if (!info || !(info.dur > 0) || !(info.start > 0)) return false;
    return (Date.now() / 1000) >= info.start + info.dur + NP_END_GRACE_SEC;
}
function npEnded(info, audio) {
    if (!info) return false;
    if (info.key && npEndedKeys.has(info.key)) return true;
    const a = audio || $('npAudio');
    const same = !!(a && a.dataset && a.dataset.npKey === info.key);
    // 本地音频已经真正播完（即使服务器 np 没有给时长或时长偏长）
    if (same && a.ended) { npRememberEndedKey(info.key); return true; }
    // 房间/服务器给了时长：超过“开始时间 + 时长”即已结束（切账号/切房间时即使音频里还是别的歌也算）
    let dur = info.dur > 0 ? info.dur : 0;
    if (info.dur > 0 && npTimeExpired(info)) { npRememberEndedKey(info.key); return true; }
    // 服务器缺时长时，用已加载音频的 duration 兜底（同一首歌的本地元数据）
    if (!(dur > 0) && same) {
        const ad = Number(a.duration);
        if (Number.isFinite(ad) && ad > 0) dur = ad;
    }
    if (!(dur > 0)) return false;
    if (info.start && npRawPosition(info, a) >= dur) { npRememberEndedKey(info.key); return true; }
    if (same && (a.currentTime || 0) >= dur - 0.05) { npRememberEndedKey(info.key); return true; }
    return false;
}
function npFmt(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
function loadNpAudio(info, opts) {
    const audio = $('npAudio');
    if (!audio) return;
    npAudioIntentRev++;
    if (info && info.url) {
        if (audio.dataset) audio.dataset.npKey = info.key;
        if (audio.src !== info.url || (opts && opts.forceReload)) {
            audio.src = info.url;
            try { audio.load(); } catch { /* 忽略 */ }
        }
    } else {
        if (!audio.paused) audio.pause();
        audio.removeAttribute('src');
        try { audio.load(); } catch { /* 忽略 */ }
        if (audio.dataset) delete audio.dataset.npKey;
        npWantedPlay = false;
    }
}
function updateNpTime() {
    const info = npActiveInfo();
    const el = $('npTime');
    if (!el) return;
    if (!info) { el.textContent = ''; return; }
    el.textContent = npFmt(npPosition(info)) + (info.dur ? ' / ' + npFmt(info.dur) : '');
}
function syncListenEnabled() {
    const client = S.state && S.state.client;
    if (client && Object.prototype.hasOwnProperty.call(client, 'syncListen')) {
        npSyncListenKnown = client.syncListen !== false;
    }
    return npSyncListenKnown;
}
function setNpPlayButton(icon, text) {
    const b = $('npPlay');
    if (!b) return;
    const icoEl = b.querySelector('.np-ico');
    const txtEl = b.querySelector('.np-txt');
    if (icoEl) icoEl.textContent = icon; else b.textContent = icon;
    if (txtEl) txtEl.textContent = text;
    b.title = icon + (text ? ' ' + text : '');
}
function syncNpPlay() {
    if (!syncListenEnabled() || watchMusicSuppressed()) return;
    const info = npActiveInfo();
    if (!info || !info.url) return;
    const audio = $('npAudio');
    if (!audio) return;
    const attempt = ++npAudioIntentRev;
    if (audio.dataset) audio.dataset.npKey = info.key;
    if (audio.src !== info.url) {
        audio.src = info.url;
        try { audio.load(); } catch { /* 忽略 */ }
    }
    const pos = npPosition(info, audio);
    try { if (isFinite(pos) && Math.abs((audio.currentTime || 0) - pos) > 1) audio.currentTime = pos; } catch { /* 忽略 */ }
    audio.play().then(() => {
        if (attempt !== npAudioIntentRev) return;
        const lockedNow = npRoomLockGet();
        if (!syncListenEnabled() || watchMusicSuppressed() || !npActive || !npActive.info || npActive.info.key !== info.key ||
            (lockedNow && npActive.roomId !== lockedNow.roomId)) {
            try { audio.pause(); } catch { /* 忽略 */ }
            return;
        }
        npWantedPlay = true;
        npLockedRetryNeeded = false;
        setNpPlayButton('⏸', '暂停');
    }).catch(e => {
        if (attempt !== npAudioIntentRev) return;
        npWantedPlay = false;
        const locked = npRoomLockGet();
        setNpPlayButton('▶', '同步听');
        if (locked && npActive && npActive.roomId === locked.roomId) {
            npLockedRetryNeeded = true;
            try { updateNpBar(); } catch { /* 忽略 */ }
        }
        if (e && e.name === 'NotAllowedError') toast('浏览器拦截了自动播放，请点击「▶ 同步听」或页面任意处');
        else toast('同步听播放失败：' + ((e && e.message) || ''));
    });
}
/** 自动播放当前查看账号的歌，但先异步确认未结束（缺时长时等元数据探测完成） */
function npAutoplayIfAlive(info, accountId, isStillCurrent, pendingKey) {
    if (!info) return;
    const audio = $('npAudio');
    if (npEnded(info, audio)) return;
    const stillCurrent = typeof isStillCurrent === 'function'
        ? isStillCurrent
        : () => S.accountId === accountId && npActive && npActive.info && npActive.info.key === info.key;
    if (info.dur > 0) {
        if (stillCurrent()) syncNpPlay();
        return;
    }
    const ck = pendingKey || ('auto|' + accountId + '|' + info.key);
    if (npAutoPending.has(ck)) return;
    npAutoPending.add(ck);
    npIsAlive(info, audio).then(alive => {
        npAutoPending.delete(ck);
        if (alive && stillCurrent()) syncNpPlay();
    }).catch(() => npAutoPending.delete(ck));
}
/** 更新 npbar 里“当前查看房间正在播放什么歌曲 + 切换播放按钮”的显隐与文本 */
function setNpRoomNowUi(show, viewed) {
    const bar = $('npBar'), box = $('npRoomNow'), titleEl = $('npRoomNowTitle'), btn = $('npSwitchViewed');
    const labelEl = box ? box.querySelector('.np-room-label') : null;
    const locked = npRoomLockGet();
    const lockedOther = !!(show && locked && viewed && npViewedRoomId() !== locked.roomId);
    if (bar) bar.classList.toggle('has-room-now', !!show);
    if (box) {
        box.hidden = !show;
        if (labelEl) labelEl.textContent = lockedOther ? '正在查看（未播放）：' : '当前房间：';
        if (show && viewed) {
            const text = viewed.title || '未知歌曲';
            if (titleEl) titleEl.textContent = text;
            box.title = lockedOther ? '当前正在查看的房间在播：' + text + '（未播放；需先解除房间锁定）' : '当前房间正在播放：' + text;
            box.setAttribute('aria-label', box.title);
        }
    }
    if (btn) {
        btn.hidden = !show;
        btn.disabled = !show;
        if (show && viewed) {
            const text = viewed.title || '未知歌曲';
            btn.textContent = lockedOther ? '解锁并改听' : '切换播放';
            btn.title = lockedOther ? '先询问是否解除房间锁定，确认后改听当前房间正在播放的「' + text + '」'
                : '切换到当前房间正在播放的「' + text + '」并固定播放';
            btn.setAttribute('aria-label', btn.title);
        }
    }
}
/** 用户主动选择播放当前查看房间的歌：切换 npActive、固定为这首歌的选择并开始播放 */
function npPlayViewedNow(info) {
    if (!info || !info.url) return;
    const acct = S.accountId || '';
    npUnlockHoldKey = '';
    npActive = { accountId: acct, roomId: npViewedRoomId(), info };
    loadNpAudio(info);
    npPromptedKey = acct + '|' + info.key;
    if (acct) {
        npSongChoiceSet(acct, info, 'switch');
        npSetConsent(acct, true);
        npDeclined.delete(acct);
    }
    npWantedPlay = true;
    syncNpPlay();
}
/**
 * 同步听开启且当前没有在播（npActive 为空 / 上一首已结束）或当前正在收听的同一账号房间换新歌时：
 * 确认这首歌未结束后直接跟播，不再弹“是否播放”。调用前已设置 npActive/loadNpAudio。
 */
function npAdoptCurrentSong(info, accountId) {
    if (!info || !info.url) return;
    const audio = $('npAudio');
    if (npEnded(info, audio)) return;
    const commit = () => {
        if (S.accountId !== accountId) return;
        if (!npActive || !npActive.info || npActive.info.key !== info.key) return;
        if (npEnded(info, audio)) return;
        if (accountId) npSongChoiceSet(accountId, info, 'switch');
        npDeclined.delete(accountId);
        npAutoplayIfAlive(info, accountId);
    };
    if (info.dur > 0) { commit(); return; }
    const ck = 'adopt|' + accountId + '|' + info.key;
    if (npAutoPending.has(ck)) return;
    npAutoPending.add(ck);
    npIsAlive(info, audio).then(alive => {
        npAutoPending.delete(ck);
        if (alive) commit(); else try { updateNpBar(); } catch { /* 忽略 */ }
    }).catch(() => npAutoPending.delete(ck));
}
/** 锁定策略下只把锁定房间的 np 送入播放器；当前查看哪个房间完全不参与选歌。 */
function npApplyLockedPlayback(locked, audio) {
    const target = npLockedTargetState(locked);
    const observed = target.status === 'active' ? target.observation : null;
    const info = target.status === 'active' ? target.info : null;
    if (!info) {
        // 只是暂时没收到后端新观察：保留已经装载的锁定音轨（不新起歌），等心跳/重连恢复后继续核对。
        if (target.status === 'stale' && npActive && npActive.roomId === locked.roomId && npActive.info) {
            return { target, info: npActive.info, retainedStale: true };
        }
        npAudioIntentRev++;
        if (audio) {
            if (!audio.paused) audio.pause();
            if (audio.getAttribute('src')) { audio.removeAttribute('src'); try { audio.load(); } catch { /* 忽略 */ } }
            if (audio.dataset) delete audio.dataset.npKey;
        }
        npWantedPlay = false;
        npLockedRetryNeeded = false;
        npActive = null;
        return { target, info: null };
    }
    if (npActive && npActive.roomId === locked.roomId && npActive.info &&
        (npActive.info.key === info.key || npSameTrack(npActive.info, info))) {
        // 同房间多账号快照只是同一场播放的不同观察：保留原音频与计时锚点，不重载、不校时。
        return { target, info: npActive.info };
    }
    const replacingOtherSource = !!npActive;
    npActive = { accountId: observed.accountId || '', roomId: locked.roomId, info };
    npLockedRetryNeeded = false;
    loadNpAudio(info, { forceReload: replacingOtherSource });
    npAdoptLockedSong(info, locked.roomId);
    return { target, info };
}
/**
 * 锁定时的横条：主播放按钮永远只控制锁定房间的音轨（暂停/继续/重试/等待），
 * 不检查、不启动、不改听当前查看的房间；改听其他房间只由独立的次要「解锁并改听」按钮发起。
 */
function npRenderLockedBar(locked, viewed, audio, titleEl, playBtn, openEl, applied) {
    const info = npLockedActiveInfo(locked);
    const target = applied && applied.target ? applied.target : npLockedTargetState(locked);
    const viewedRoom = npViewedRoomId();
    const viewedIsOther = !!(viewed && viewed.url && viewedRoom && viewedRoom !== locked.roomId);
    // 次要提示与按钮：仅展示“正在查看的另一间房”并可显式请求解锁改听；与主按钮完全独立。
    const viewedAlive = viewedIsOther ? npViewedAliveForUi(viewed, audio) : false;
    setNpRoomNowUi(viewedAlive, viewed);
    if (info) {
        const ended = npEnded(info, audio);
        if (ended) {
            if (!audio.paused) { audio.pause(); npAudioIntentRev++; }
            npWantedPlay = false;
        }
        const playable = !!(info.url && !ended);
        playBtn.disabled = !playable;
        if (!playable) {
            setNpPlayButton('▶', '等待');
        } else if (audio.paused) {
            setNpPlayButton('▶', npLockedRetryNeeded ? '重试' : '继续');
        } else {
            setNpPlayButton('⏸', '暂停');
        }
        if (ended) {
            playBtn.title = '锁定房间的这首歌已结束，正在等待下一首';
        } else if (!info.url) {
            playBtn.title = '锁定房间的这首歌暂无可播放地址';
        } else if (npLockedRetryNeeded && audio.paused) {
            playBtn.title = '上次未能开始播放锁定房间的《' + info.title + '》，点击重试';
        } else if (audio.paused) {
            playBtn.title = '继续播放锁定房间的《' + info.title + '》（不会解除锁定）';
        } else {
            playBtn.title = '暂停锁定房间的《' + info.title + '》（保持锁定，不切到当前查看的房间）';
        }
        const suffix = ended ? '（已结束）' : (!info.url ? '（无可用播放地址）' : (target.status === 'stale' ? '（暂时无法更新）' : ''));
        titleEl.textContent = info.title + suffix;
        titleEl.title = info.title;
        if (openEl) {
            if (info.share) { openEl.style.display = ''; openEl.href = info.share; }
            else openEl.style.display = 'none';
        }
        updateNpTime();
        return;
    }
    playBtn.disabled = true;
    const room = locked.roomName || locked.roomId;
    if (target.status === 'unavailable') {
        titleEl.textContent = '⚠️ 没有在线账号位于锁定房间，无法获取音乐';
        titleEl.title = '锁定房间【' + room + '】目前没有本地在线账号在房，无法获取音乐；可点锁图标选择解除锁定';
        setNpPlayButton('⚠', '不可用');
        playBtn.title = titleEl.title;
    } else if (target.status === 'stale') {
        titleEl.textContent = '⏳ 暂时无法更新锁定房间的音乐，正在重连…';
        titleEl.title = '暂时没有收到房间【' + room + '】的新音乐观察，正在等待重连/心跳恢复';
        setNpPlayButton('⏳', '重连中');
        playBtn.title = titleEl.title;
    } else {
        titleEl.textContent = '🔒 已锁定，暂时没有音乐，正在等待…';
        titleEl.title = '正在等待房间【' + room + '】的音乐';
        setNpPlayButton('⏳', '等待');
        playBtn.title = '锁定房间暂时没有可播放的音乐，正在等待';
    }
    if (openEl) openEl.style.display = 'none';
    updateNpTime();
}
/**
 * 用户主动尝试收听正在查看的其他房间：先确认是否解除锁定，确认后解除并播放；
 * 取消/点击遮罩/Esc 均保持锁定与原音轨不变。返回 true 表示这次点击已由锁定流程处理。
 */
async function npRequestUnlockAndPlayViewed() {
    const locked = npRoomLockGet();
    if (!locked) return false;
    if (!syncListenEnabled()) { toast('全局同步听已关闭，请在音乐抽屉里开启'); return true; }
    const askedAcct = S.accountId || '';
    const askedRoom = npViewedRoomId();
    if (!askedRoom || askedRoom === locked.roomId) return false;
    const audio = $('npAudio');
    const viewed = viewedNpInfo();
    if (!viewed || !viewed.url) { toast('当前房间没有可播放的音乐'); return true; }
    const rev = npPolicyRev;
    const alive = await npIsAlive(viewed, audio);
    if (rev !== npPolicyRev) return true;
    if (!alive) { toast('当前房间这首歌已经播完了'); updateNpBar(); return true; }
    if (S.accountId !== askedAcct || npViewedRoomId() !== askedRoom) return true;
    const viewedNow = viewedNpInfo();
    if (!viewedNow || !viewedNow.url) { toast('当前房间没有可播放的音乐'); return true; }
    const ok = await uiConfirm(
        '当前已锁定收听房间【' + (locked.roomName || locked.roomId) + '】。\n' +
        '是否解除锁定，并改听当前房间【' + (npViewedRoomName() || askedRoom) + '】正在播放的《' + viewedNow.title + '》？\n' +
        '解除后将恢复普通同步听规则。',
        { title: '解除房间锁定并切换播放？', okText: '解除并切换', cancelText: '保持锁定' }
    );
    if (!ok) { updateNpBar(); return true; }
    if (rev !== npPolicyRev || !npRoomLockGet()) { updateNpBar(); return true; }
    if (S.accountId !== askedAcct || npViewedRoomId() !== askedRoom) { updateNpBar(); return true; }
    // 先记住“这个账号的这首歌选的是切换”，避免解除后的一个计时周期里普通逻辑再次弹问。
    npSongChoiceSet(askedAcct, viewedNow, 'switch');
    npRoomLockSet(null);
    const afterRev = npPolicyRev;
    const cur = viewedNpInfo();
    if (!cur || !cur.url) { updateNpBar(); return true; }
    // 确认期间当前房间可能已换歌：把真正要切到的这首歌也记为 switch，空档期同样不重复询问。
    npSongChoiceSet(askedAcct, cur, 'switch');
    const stillAlive = await npIsAlive(cur, audio);
    if (afterRev !== npPolicyRev || S.accountId !== askedAcct || npViewedRoomId() !== askedRoom) {
        updateNpBar();
        return true;
    }
    if (!stillAlive) { toast('当前房间这首歌已经播完了'); updateNpBar(); return true; }
    npPlayViewedNow(cur);
    updateNpBar();
    return true;
}
function npToggleCurrentRoomLock() {
    const previous = npRoomLockGet();
    if (previous) {
        // 显式解除只释放约束；保持当前音轨，不自动改听正在查看的房间，也不再弹一次普通询问。
        // 用 keep 偏好 + 临时保持键实现：直到用户手动播放/改听，或当前查看的歌曲发生变化。
        const acct = S.accountId || '';
        const viewed = viewedNpInfo();
        npRoomLockSet(null);
        if (acct && viewed && viewed.key) {
            npUnlockHoldKey = acct + '|' + viewed.key;
            npSongChoiceSet(acct, viewed, 'keep');
            npDeclined.add(acct);
        }
        npHideLockPopover(true);
        updateNpBar();
        toast('已解除房间锁定，当前播放保持不变');
        return;
    }
    const roomId = npViewedRoomId();
    if (!roomId) { toast('当前没有正在查看的房间，无法锁定'); return; }
    const roomName = npViewedRoomName() || roomId;
    npRoomLockSet({ roomId, roomName, lockedAt: Date.now() });
    updateNpBar();
    toast(syncListenEnabled() ? '已锁定房间【' + roomName + '】：只收听从这间房的音乐'
        : '已锁定房间【' + roomName + '】；全局同步听当前关闭，开启后生效');
}
/** 同步听栏锁图标：未锁定时开启；已锁定时只打开/收起信息框，不直接解除。 */
function npOnRoomLockButtonClick(ev) {
    if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
    if (!npRoomLockGet()) { npToggleCurrentRoomLock(); return; }
    if (npLockPopoverPinned) { npHideLockPopover(true); return; }
    if (npLockHoverTimer) { clearTimeout(npLockHoverTimer); npLockHoverTimer = null; }
    npShowLockPopover(true);
}
function npUnlockCurrentRoomFromPopover() {
    if (!npRoomLockGet()) { npHideLockPopover(true); return; }
    npToggleCurrentRoomLock();
}
/** npbar 的独立「切换播放」按钮：把固定播放切到当前查看房间的歌；锁定期间先走解除确认。 */
async function npSwitchToViewedSong() {
    if (!syncListenEnabled()) { toast('全局同步听已关闭，请在音乐抽屉里开启'); return; }
    const lockAtStart = npRoomLockGet();
    if (lockAtStart && npViewedRoomId() !== lockAtStart.roomId) {
        await npRequestUnlockAndPlayViewed();
        return;
    }
    npUnlockHoldKey = '';
    const askedAcct = S.accountId || '';
    const askedRoom = npViewedRoomId();
    const rev = npPolicyRev;
    const viewed = viewedNpInfo();
    if (!viewed || !viewed.url) { toast('当前房间没有可播放的音乐'); return; }
    const audio = $('npAudio');
    if (npEnded(viewed, audio)) { toast('当前房间这首歌已经播完了'); updateNpBar(); return; }
    // 缺时长的歌先确认未结束（通常横条显示按钮前已经探测成功，这里再防竞态）
    const alive = await npIsAlive(viewed, audio);
    if (rev !== npPolicyRev) { updateNpBar(); return; }
    if (!alive) { toast('当前房间这首歌已经播完了'); updateNpBar(); return; }
    if (S.accountId !== askedAcct || npViewedRoomId() !== askedRoom) return;
    const cur = viewedNpInfo();
    if (!cur || !cur.url || cur.key !== viewed.key) return;
    npPlayViewedNow(cur);
    updateNpBar();
}
/**
 * 同步听空闲态的轻量显示：
 * - off：播放中/锁定（同步听开启时）/避让/异常等有信息量的状态，维持原完整控制条；
 * - collapsed：无播放且无特殊状态时，收成一整行轻量条；全局同步听已关闭也走这里（显示“同步听已关闭”，点击可展开查看禁用控件）；
 * - expanded：用户在同一次空闲期间手动点开，保留完整控件，定时刷新不再自动收回。
 */
function npSetIdleUi(mode, statusText, collapsedAction) {
    const bar = $('npBar'), btn = $('npIdleToggle');
    if (!bar || !btn) return;
    const idle = mode === 'collapsed' || mode === 'expanded';
    bar.classList.toggle('np-idle', idle);
    bar.classList.toggle('np-idle-collapsed', mode === 'collapsed');
    if (!idle) {
        btn.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        return;
    }
    const status = statusText || '暂无播放';
    const textEl = $('npIdleText');
    if (textEl) textEl.textContent = status;
    const collapsed = mode === 'collapsed';
    btn.hidden = false;
    btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    btn.setAttribute('aria-label', collapsed ? ('展开同步听控制（房间锁、音量；' + status + '）') : '收起同步听控制');
    btn.title = collapsed ? ('展开同步听控制（房间锁、音量）· ' + status) : '收起同步听控制';
    const action = $('npIdleAction');
    if (action) action.textContent = collapsed ? (collapsedAction || '同步听') : '收起';
}
function updateNpBar() {
    const titleEl = $('npTitle'), playBtn = $('npPlay'), openEl = $('npOpen'), audio = $('npAudio');
    if (!titleEl || !playBtn || !audio) return;
    npSetIdleUi('off');
    const acct = S.accountId || '';
    const viewed = viewedNpInfo();
    const locked = npRoomLockGet();
    npRenderRoomLockButton(locked);
    if (watchMusicSuppressed()) {
        npIdleExpanded = false;
        // 一起看打开期间：无论当前查看哪个聊天房间、是否开启了音乐房间锁，全部房间音乐都暂停避让。
        // 保留 npRoomLockGet() 的锁定与 npSyncListenKnown；关闭一起看后由 syncWatchMusicHold 触发本函数恢复，
        // 恢复顺序仍遵循现有策略：有音乐房间锁时只恢复锁定房间，否则走普通同步听规则。
        npAudioIntentRev++;
        npUnlockHoldKey = '';
        setNpRoomNowUi(false);
        if (audio && !audio.paused) audio.pause();
        if (audio && audio.getAttribute('src')) {
            audio.removeAttribute('src');
            try { audio.load(); } catch { /* 忽略 */ }
        }
        if (audio && audio.dataset) delete audio.dataset.npKey;
        npWantedPlay = false;
        npLockedRetryNeeded = false;
        npActive = null;
        playBtn.disabled = true;
        setNpPlayButton('🎬', '一起看避让');
        titleEl.textContent = '🎬 正在一起看，音乐已暂停避让' + (locked ? '（保留锁定房间）' : '');
        titleEl.title = '一起看悬浮窗打开期间所有房间的音乐都会暂停；关闭悬浮窗或关闭一起看总开关后自动恢复'
            + (locked ? '，并优先恢复音乐房间锁定的【' + (locked.roomName || locked.roomId) + '】。' : '。');
        if (openEl) openEl.style.display = 'none';
        const heldBox = $('npBox');
        if (heldBox && $('musicDrawer') && $('musicDrawer').classList.contains('open')) {
            heldBox.textContent = npMusicBoxText();
        }
        updateNpTime();
        return;
    }
    if (!syncListenEnabled()) {
        // 全局同步听关闭时也收成和普通空闲一样的轻量条；点击可展开查看锁定/音量等禁用控件。
        // 不在这里重置 npIdleExpanded，避免每秒刷新把用户手动展开的控件又收回去；
        // 切换总开关（init 的 #m-sync-listen handler）和切账号/房间时才复位。
        npSetIdleUi(npIdleExpanded ? 'expanded' : 'collapsed',
            locked ? '同步听已关闭 · 保留锁定房间' : '同步听已关闭', '展开');
        npAudioIntentRev++;
        npUnlockHoldKey = '';
        setNpRoomNowUi(false);
        if (audio && !audio.paused) audio.pause();
        if (audio && audio.getAttribute('src')) { audio.removeAttribute('src'); try { audio.load(); } catch { /* 忽略 */ } }
        if (audio && audio.dataset) delete audio.dataset.npKey;
        npWantedPlay = false;
        npLockedRetryNeeded = false;
        npActive = null;
        playBtn.disabled = true;
        setNpPlayButton('🔇', '同步听已关闭');
        titleEl.textContent = locked ? '🔒 已锁定房间【' + (locked.roomName || locked.roomId) + '】· 同步听已关闭'
            : (viewed ? viewed.title + '（同步听已关闭）' : '当前没有播放');
        titleEl.title = locked ? '全局同步听总开关已关闭；房间锁定保留，重新开启后继续只收听锁定房间'
            : (viewed ? viewed.title : '');
        if (openEl) {
            if (viewed && viewed.share) { openEl.style.display = ''; openEl.href = viewed.share; }
            else openEl.style.display = 'none';
        }
        const npBox = $('npBox');
        if (npBox && $('musicDrawer') && $('musicDrawer').classList.contains('open')) {
            npBox.textContent = npMusicBoxText();
        }
        updateNpTime();
        return;
    }
    if (locked) {
        npIdleExpanded = false;
        const applied = npApplyLockedPlayback(locked, audio);
        // 房间可能在等待期间改名：用最新观测标签刷新按钮，但身份仍是 roomId。
        npRenderRoomLockButton(locked);
        npRenderLockedBar(locked, viewed, audio, titleEl, playBtn, openEl, applied);
        const pop = $('npLockPopover');
        if (pop && !pop.hidden) npLockPopoverFill(locked);
        return;
    }
    if (npUnlockHoldKey && (!viewed || npUnlockHoldKey !== acct + '|' + viewed.key)) npUnlockHoldKey = '';

    // ---- 决定 npActive（音频里该放哪首歌）----
    if (viewed) {
        const holdKeep = !!npUnlockHoldKey && npUnlockHoldKey === acct + '|' + viewed.key;
        if (holdKeep) {
            // 刚从锁图标显式解除并选择“保持当前播放”：本首不再自动跟播/追问；手动按主按钮或改听按钮会清除保持。
            npPromptedKey = acct + '|' + viewed.key;
        } else if (!npActive) {
            // 当前没有在播任何歌：同步听已开启时，当前查看房间有歌就直接播放（不询问）
            npActive = { accountId: acct, roomId: npViewedRoomId(), info: viewed };
            loadNpAudio(viewed);
            npAdoptCurrentSong(viewed, acct);
        } else if (npActive.accountId === acct) {
            if (npActive.info.key !== viewed.key) {
                if (npActive.info.url && !npEnded(npActive.info, audio) && npSameTrack(npActive.info, viewed)) {
                    // 同一场播放因秒级时间/快照观察差异变了 key：不是换歌，保留正在播放的音频和计时锚点。
                    // 若主动重设 currentTime，会把本来连续的音频拉回 1～2 秒。
                } else {
                    // 正在收听的同一账号房间换了新歌：直接跟播新歌（不再询问）
                    npActive = { accountId: acct, roomId: npViewedRoomId(), info: viewed };
                    loadNpAudio(viewed);
                    npAdoptCurrentSong(viewed, acct);
                }
            }
        } else if (npEnded(npActive.info, audio)) {
            // 之前固定播的其他账号歌曲已经结束，现在没有在播：直接播放当前查看房间未结束的歌（不再询问/不用先点同步听）
            npActive = { accountId: acct, roomId: npViewedRoomId(), info: viewed };
            loadNpAudio(viewed);
            npAdoptCurrentSong(viewed, acct);
        } else {
            // 正在听其他账号/房间的歌且当前曲目未结束：查看的房间若开始时是不同歌曲，再询问是否切换
            const ownerId = npActive.accountId;
            const ownerAcc = accountById(ownerId);
            const curAcc = accountById(acct);
            const ownerRoomId = String((ownerAcc && ownerAcc.roomId) || '');
            const curRoomId = String((S.state && S.state.room && S.state.room.id) || (curAcc && curAcc.roomId) || '');
            const pref = npSongChoiceGet(acct, viewed);
            if (ownerRoomId && curRoomId && ownerRoomId === curRoomId) {
                // 同一房间：本来就是同一首歌 → 不弹「是否切换为当前房间的歌曲」。
                if (npHasConsent(ownerId)) npSetConsent(acct, true);
                if (npActive.info.url && !npEnded(npActive.info, audio) && npSameTrack(npActive.info, viewed)) {
                    // 两个账号看到的是同一场播放：只把归属改到刚切到的账号。
                    // 绝不 loadNpAudio / syncNpPlay：保留同一个 <audio> 的播放进度、播放意图（含手动暂停）和原计时锚点。
                    npActive.accountId = acct;
                    npActive.roomId = npViewedRoomId();
                    npPromptedKey = acct + '|' + npActive.info.key;
                } else {
                    // 同房间但确实换了歌（例如别人提前切歌）：才采用当前房间的新歌。
                    const wasPlaying = !audio.paused;
                    npActive = { accountId: acct, roomId: npViewedRoomId(), info: viewed };
                    loadNpAudio(viewed);
                    npPromptedKey = acct + '|' + viewed.key;
                    if (wasPlaying && !npEnded(viewed, audio)) { npWantedPlay = true; npAutoplayIfAlive(viewed, acct); }
                }
            } else if (pref === 'switch' || pref === 'keep') {
                // 这首歌之前已做过选择：
                //  - 不再询问；
                //  - 也不自动切歌。尤其选过“切换”的歌只是当时把播放固定到它，不能浏览回旧房间/别的房间时又被自动切走。
                // 音频保持当前固定选中的歌；想听当前查看房间的歌时由用户手动点 npbar 的「同步听 / 切换并播放」。
                npPromptedKey = acct + '|' + viewed.key;
            } else {
                // 首次遇到不同房间的歌曲：只询问一次，之后记住选择（switch / keep）
                // 当前房间的歌若已超过可播放时长或本地已播完，默认已结束，不再弹询问窗口
                const promptKey = acct + '|' + viewed.key;
                if (!npEnded(viewed, audio) && !npPromptBusy && npPromptedKey !== promptKey) {
                    npPromptBusy = promptKey;
                    const promptRev = npPolicyRev;
                    const askedAcct = acct, askedView = viewed, ownerLabel = npAccountLabel(npActive.accountId), ownerTitle = npActive.info.title;
                    // 先异步确认当前房间这首歌还没结束，再弹窗询问
                    npIsAlive(askedView, audio).then(alive => {
                        if (npPromptBusy === promptKey) npPromptBusy = '';
                        if (promptRev !== npPolicyRev || npRoomLockGet()) return;
                        if (!alive) {
                            // 已结束/无法确认仍在播放：本次不弹窗；记录已检查，避免每秒重复探测
                            npPromptedKey = promptKey;
                            if (S.accountId === askedAcct) updateNpBar();
                            return;
                        }
                        if (S.accountId !== askedAcct || !npActive || !npActive.info || npActive.info.key === askedView.key) return;
                        npPromptedKey = promptKey;
                        const prompt = { open: true, cancelled: false };
                        npSwitchPrompt = prompt;
                        uiConfirm('账号「' + ownerLabel + '」正在播放「' + ownerTitle + '」。\n' +
                            '当前账号「' + npAccountLabel(askedAcct) + '」所在房间正在播放「' + askedView.title + '」，是否切换为当前房间的歌曲？\n' +
                            '（本次选择会被记住，之后不再重复询问；想听另一个房间时可用同步听按钮手动切换。）', { title: '切换播放歌曲', okText: '切换', cancelText: '保持当前' }).then(ok => {
                                prompt.open = false;
                                if (npSwitchPrompt === prompt) npSwitchPrompt = null;
                                npPromptBusy = '';
                                if (prompt.cancelled) return;
                                if (promptRev !== npPolicyRev || npRoomLockGet()) { updateNpBar(); return; }
                                npSongChoiceSet(askedAcct, askedView, ok ? 'switch' : 'keep');
                                if (ok && S.accountId === askedAcct && !npEnded(askedView, audio)) {
                                    npActive = { accountId: askedAcct, roomId: npViewedRoomId(), info: askedView };
                                    loadNpAudio(askedView);
                                    npDeclined.delete(askedAcct);
                                    syncNpPlay();
                                } else if (!ok) {
                                    npDeclined.add(askedAcct);
                                }
                                // 取消：npActive 不变，旧歌继续播放
                                updateNpBar();
                            });
                        });
                }
            }
        }
    }

    // ---- 根据 npActive 渲染 npbar ----
    const info = npActiveInfo();
    if (!info) {
        npSetIdleUi(npIdleExpanded ? 'expanded' : 'collapsed', '暂无播放');
        npAudioIntentRev++;
        setNpRoomNowUi(false);
        titleEl.textContent = '当前没有播放';
        playBtn.disabled = true; setNpPlayButton('▶', '同步听');
        if (openEl) openEl.style.display = 'none';
        if (!audio.paused) audio.pause();
        if (audio.getAttribute('src')) { audio.removeAttribute('src'); try { audio.load(); } catch { /* 忽略 */ } }
        if (audio.dataset) delete audio.dataset.npKey;
        npWantedPlay = false;
        npLockedRetryNeeded = false;
        updateNpTime();
        return;
    }
    // 正在固定播放/保留另一首歌时，查看的房间若在播不同的歌，在横条里写明“当前房间：歌名”并显示独立切换按钮
    const viewedIsOther = !!(viewed && viewed.url && (!npActive || npActive.info.key !== viewed.key));
    const viewedAlive = viewedIsOther ? npViewedAliveForUi(viewed, audio) : false;
    setNpRoomNowUi(viewedAlive, viewed);
    playBtn.disabled = !info.url;
    const ended = npEnded(info, audio);
    if (ended) {
        // 当前固定播放的歌已结束：等同于普通空闲，默认收成轻量条并保留歌名（已结束）状态，
        // 但允许像空闲态一样手动展开查看仍保留的控件；不重置 npIdleExpanded。
        npSetIdleUi(npIdleExpanded ? 'expanded' : 'collapsed', info.title + '（已结束）');
        // npPlay 只负责当前音轨，切换当前房间的歌由旁边的独立「切换播放」按钮完成
        playBtn.disabled = true;
        if (!audio.paused) { audio.pause(); npAudioIntentRev++; }
        npWantedPlay = false;
        setNpPlayButton('▶', '同步听');
    } else {
        // 真正进入下一首播放状态后，清掉上一次空闲/已结束期间的手动展开偏好；下一首结束再自动收起。
        npIdleExpanded = false;
    }
    titleEl.textContent = info.title + (ended ? '（已结束）' : '');
    titleEl.title = info.title;
    if (openEl) {
        if (info.share) { openEl.style.display = ''; openEl.href = info.share; }
        else openEl.style.display = 'none';
    }
    updateNpTime();
}
function npTick() {
    updateNpBar();
    const box = $('npBox');
    if (box && $('musicDrawer') && $('musicDrawer').classList.contains('open')) {
        box.textContent = npMusicBoxText();
        renderMusicQueueCurrentFromState();
    }
    const info = npActiveInfo();
    if (!info) return;
    if (npWantedPlay) {
        const audio = $('npAudio');
        if (audio && !audio.paused) {
            const pos = npPosition(info);
            if (Math.abs((audio.currentTime || 0) - pos) > 2.5) {
                try { audio.currentTime = pos; } catch { /* 忽略 */ }
            }
        }
    }
}
// ---------------- 同步听音量（默认 30%，每次调整写入 localStorage，刷新/下次打开沿用） ----------------
function clampNpVolume(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return NP_VOL_DEFAULT;
    return Math.round(Math.max(0, Math.min(1, n)) * 100) / 100;
}
function npSavedVolume() {
    try {
        const raw = localStorage.getItem(NP_VOL_KEY);
        if (raw !== null && raw !== '') return clampNpVolume(raw);
    } catch { /* 忽略 */ }
    return NP_VOL_DEFAULT;
}
function applyNpVolume(v, persist) {
    const vol = $('npVol'), audio = $('npAudio');
    const val = clampNpVolume(v);
    if (vol) vol.value = String(val);
    if (audio) audio.volume = val;
    const label = $('npVolVal');
    if (label) label.textContent = Math.round(val * 100) + '%';
    if (persist) {
        try { localStorage.setItem(NP_VOL_KEY, String(val)); } catch { /* 忽略 */ }
    }
    return val;
}
function bindNpBar() {
    const play = $('npPlay'), audio = $('npAudio'), vol = $('npVol');
    const idleToggle = $('npIdleToggle');
    if (idleToggle) idleToggle.onclick = () => {
        const bar = $('npBar');
        if (!bar || !bar.classList.contains('np-idle')) return;
        npIdleExpanded = !npIdleExpanded;
        updateNpBar();
    };
    if (play) play.onclick = () => {
        if (!syncListenEnabled()) { toast('全局同步听已关闭，请在音乐抽屉里开启'); return; }
        const a = $('npAudio');
        if (!a) return;
        npUnlockHoldKey = '';
        const locked = npRoomLockGet();
        if (locked) {
            const lockedInfo = npLockedActiveInfo(locked);
            if (!lockedInfo) {
                toast(npLockedStatusText(locked));
                updateNpBar();
                return;
            }
            if (!lockedInfo.url) { toast('锁定房间的这首歌暂无可播放地址'); updateNpBar(); return; }
            // 锁定后的主按钮只操作锁定房间这一条音轨：播放中→暂停；暂停/被拦截→继续或重试；结束→等待。
            // 它不读取当前查看房间的歌曲、不探测其是否结束、不弹解除确认。
            if (!a.paused) {
                npAudioIntentRev++;
                a.pause(); npWantedPlay = false;
                npLockedRetryNeeded = false;
                updateNpBar();
                return;
            }
            if (npEnded(lockedInfo, a)) { toast('锁定房间的这首歌已经结束，正在等待下一首'); updateNpBar(); return; }
            npWantedPlay = true;
            syncNpPlay();
            updateNpBar();
            return;
        }
        const info = npActiveInfo();
        const viewed = viewedNpInfo();
        // 普通同步听：正在播放 → 暂停
        if (info && !a.paused) {
            npAudioIntentRev++;
            a.pause(); npWantedPlay = false;
            setNpPlayButton('▶', '同步听');
            return;
        }
        // 未在播放：优先播当前查看账号的歌；没有则恢复 npActive（保留的旧歌）
        let target = (viewed && viewed.url) ? viewed : info;
        if (!target) { toast('当前没有可播放的音乐'); return; }
        if (viewed && viewed.url) {
            npActive = { accountId: S.accountId || '', roomId: npViewedRoomId(), info: viewed };
            loadNpAudio(viewed);
            npPromptedKey = (S.accountId || '') + '|' + viewed.key;
            // 手动点同步听切换：把这首歌记为已选中“播放”（固定播这首），之后回访其他房间不会又自动切走
            if (S.accountId) npSongChoiceSet(S.accountId, viewed, 'switch');
        }
        if (npEnded(target, a)) { toast('这首歌已经播完了'); return; }
        const ownerAcct = npActive ? npActive.accountId : (S.accountId || '');
        if (ownerAcct) { npSetConsent(ownerAcct, true); npDeclined.delete(ownerAcct); }
        npWantedPlay = true;
        syncNpPlay();
    };
    const lockBtn = $('npRoomLock');
    const lockPop = $('npLockPopover');
    if (lockBtn) {
        lockBtn.onclick = npOnRoomLockButtonClick;
        lockBtn.addEventListener('mouseenter', () => { if (npRoomLockGet()) npScheduleLockPopover(true, false); });
        lockBtn.addEventListener('mouseleave', () => { if (!npLockPopoverPinned) npScheduleLockPopover(false); });
        lockBtn.addEventListener('focus', () => { if (npRoomLockGet() && !npLockPopoverPinned) npShowLockPopover(false); });
        lockBtn.addEventListener('blur', () => { if (!npLockPopoverPinned) npScheduleLockPopover(false); });
    }
    if (lockPop) {
        const cancelHide = () => { if (npLockHideTimer) { clearTimeout(npLockHideTimer); npLockHideTimer = null; } };
        lockPop.addEventListener('mouseenter', cancelHide);
        lockPop.addEventListener('focusin', cancelHide);
        lockPop.addEventListener('mouseleave', () => { if (!npLockPopoverPinned) npScheduleLockPopover(false); });
        lockPop.addEventListener('focusout', () => { if (!npLockPopoverPinned) npScheduleLockPopover(false); });
    }
    const lockPopUnlock = $('npLockPopoverUnlock');
    if (lockPopUnlock) lockPopUnlock.onclick = (ev) => {
        if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
        npUnlockCurrentRoomFromPopover();
    };
    const lockPopClose = $('npLockPopoverClose');
    if (lockPopClose) lockPopClose.onclick = (ev) => {
        if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
        npHideLockPopover(true);
    };
    document.addEventListener('click', (ev) => {
        if (!npLockPopoverPinned || !lockPop || lockPop.hidden) return;
        const target = ev && ev.target;
        if (typeof lockPop.contains === 'function' && lockPop.contains(target)) return;
        if (lockBtn && typeof lockBtn.contains === 'function' && lockBtn.contains(target)) return;
        npHideLockPopover(true);
    });
    document.addEventListener('keydown', (ev) => {
        if (ev && (ev.key === 'Escape' || ev.key === 'Esc') && lockPop && !lockPop.hidden) npHideLockPopover(true);
    });
    window.addEventListener('resize', () => { if (lockPop && !lockPop.hidden) npLockPopoverPosition(); });
    const switchViewed = $('npSwitchViewed');
    if (switchViewed) switchViewed.onclick = (ev) => {
        if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
        npSwitchToViewedSong().catch(e => toast('切换播放失败：' + ((e && e.message) || e)));
    };
    if (vol && audio) {
        applyNpVolume(npSavedVolume(), false);
        vol.addEventListener('input', () => applyNpVolume(vol.value, true));
        vol.addEventListener('change', () => applyNpVolume(vol.value, true));
    } else if (audio) {
        audio.volume = npSavedVolume();
    }
    if (audio) {
        audio.addEventListener('ended', () => {
            try { if (audio.dataset && audio.dataset.npKey) npRememberEndedKey(audio.dataset.npKey); } catch { /* 忽略 */ }
            npAudioIntentRev++;
            npWantedPlay = false;
            npLockedRetryNeeded = false;
            setNpPlayButton('▶', '同步听');
            updateNpBar();
        });
        audio.addEventListener('error', () => {
            if (audio.getAttribute('src')) appendLogLine('同步听：音频加载失败（可能是音源限制或需要登录）');
        });
    }
    const reconcileNpRoomObservations = () => {
        if (!document.hidden) {
            try { updateNpBar(); } catch { /* 忽略 */ }
            if (typeof loadAccounts === 'function') loadAccounts().catch(() => {});
        }
    };
    document.addEventListener('visibilitychange', reconcileNpRoomObservations);
    window.addEventListener('online', reconcileNpRoomObservations);
    window.addEventListener('focus', reconcileNpRoomObservations);
    setInterval(npTick, 1000);
}

// ============================================================
// 通用模态
// ============================================================
// 内部对话框：替代浏览器原生 confirm / prompt（支持 Esc / Enter / 点遮罩）
const uiDialogState = { resolve: null, mode: '', lastFocus: null, busy: false };
function uiDialogClose(result) {
    const mask = $('uiDialogMask');
    if (mask) {
        mask.classList.remove('open');
        mask.setAttribute('aria-hidden', 'true');
    }
    const st = uiDialogState;
    st.busy = false;
    const resolve = st.resolve;
    st.resolve = null;
    st.mode = '';
    const last = st.lastFocus;
    st.lastFocus = null;
    if (last && typeof last.focus === 'function') { try { last.focus(); } catch { /* 忽略 */ } }
    if (typeof resolve === 'function') resolve(result);
}
/**
 * 打开内部对话框
 * @param {{mode?:string,title?:string,message?:string,defaultValue?:string,okText?:string,cancelText?:string,danger?:boolean,placeholder?:string}} opts
 * @returns {Promise<boolean|string|null>}
 */
function uiDialogOpen(opts = {}) {
    const mask = $('uiDialogMask');
    if (!mask) return Promise.resolve(opts.mode === 'prompt' ? null : false);
    // 已有对话未关闭：先按取消结束，避免 Promise 悬挂
    if (uiDialogState.resolve) uiDialogClose(opts.mode === 'prompt' ? null : false);
    return new Promise(resolve => {
        const st = uiDialogState;
        st.resolve = resolve;
        st.mode = opts.mode || 'confirm';
        st.busy = true;
        st.lastFocus = document.activeElement;
        const title = $('uiDialogTitle'), msg = $('uiDialogMsg'), input = $('uiDialogInput');
        const okBtn = $('uiDialogOk'), cancelBtn = $('uiDialogCancel');
        if (title) title.textContent = String(opts.title || (st.mode === 'prompt' ? '请输入' : '请确认'));
        if (msg) {
            msg.textContent = String(opts.message || '');
            msg.style.display = opts.message ? '' : 'none';
        }
        if (input) {
            if (st.mode === 'prompt') {
                input.style.display = '';
                input.value = opts.defaultValue == null ? '' : String(opts.defaultValue);
                input.placeholder = opts.placeholder ? String(opts.placeholder) : '';
            } else {
                input.style.display = 'none';
                input.value = '';
            }
        }
        if (okBtn) {
            okBtn.textContent = String(opts.okText || '确定');
            okBtn.classList.toggle('danger', !!opts.danger);
        }
        if (cancelBtn) {
            cancelBtn.style.display = opts.hideCancel ? 'none' : '';
            cancelBtn.textContent = String(opts.cancelText || '取消');
        }
        mask.classList.add('open');
        mask.setAttribute('aria-hidden', 'false');
        setTimeout(() => {
            if (!uiDialogState.resolve) return;
            if (st.mode === 'prompt' && input) {
                try { input.focus(); input.select(); } catch { /* 忽略 */ }
            } else if (okBtn) {
                try { okBtn.focus(); } catch { /* 忽略 */ }
            }
        }, 0);
    });
}
function uiConfirm(message, opts = {}) {
    return uiDialogOpen({ ...opts, mode: 'confirm', message }).then(v => v === true);
}
function uiPrompt(message, defaultValue = '', opts = {}) {
    return uiDialogOpen({ ...opts, mode: 'prompt', message, defaultValue }).then(v => (v === null || v === undefined ? null : String(v)));
}
function bindUiDialog() {
    const mask = $('uiDialogMask');
    if (!mask) return;
    const okBtn = $('uiDialogOk'), cancelBtn = $('uiDialogCancel'), input = $('uiDialogInput');
    const accept = () => {
        if (!uiDialogState.resolve) return;
        if (uiDialogState.mode === 'prompt') uiDialogClose(input ? input.value : '');
        else uiDialogClose(true);
    };
    const cancel = () => {
        if (!uiDialogState.resolve) return;
        uiDialogClose(uiDialogState.mode === 'prompt' ? null : false);
    };
    if (okBtn) okBtn.addEventListener('click', accept);
    if (cancelBtn) cancelBtn.addEventListener('click', cancel);
    mask.addEventListener('mousedown', ev => { if (ev.target === mask) cancel(); });
    document.addEventListener('keydown', ev => {
        if (!uiDialogState.resolve) return;
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); cancel(); return; }
        if (ev.key === 'Enter') {
            const t = ev.target;
            if (t && t.tagName === 'TEXTAREA') return;
            if (t && t.tagName === 'BUTTON' && t !== okBtn) return;
            ev.preventDefault(); ev.stopPropagation(); accept(); return;
        }
        if (ev.key === 'Tab') {
            // 简单焦点循环：输入框 ↔ 取消 ↔ 确定
            const list = [];
            if (input && input.style.display !== 'none') list.push(input);
            if (cancelBtn && cancelBtn.style.display !== 'none') list.push(cancelBtn);
            if (okBtn) list.push(okBtn);
            if (!list.length) return;
            const idx = list.indexOf(document.activeElement);
            ev.preventDefault();
            const next = ev.shiftKey ? (idx <= 0 ? list.length - 1 : idx - 1) : (idx >= list.length - 1 ? 0 : idx + 1);
            try { list[next].focus(); } catch { /* 忽略 */ }
        }
    }, true);
}
function runModalCleanup() {
    const fn = S.modalCleanup;
    S.modalCleanup = null;
    if (typeof fn === 'function') { try { fn(); } catch { /* 忽略 */ } }
}
function closeModal() {
    const m = $('modalMask');
    if (m) m.classList.remove('open');
    const modal = m && m.querySelector('.modal');
    if (modal) modal.classList.remove('wide', 'room-preset-modal');
    runModalCleanup();
    closeCtxMenu();
}
function openFormModal(title, nodeOrHtml, opts = {}) {
    runModalCleanup();
    $('mTitle').textContent = title || '';
    const b = $('mBody');
    b.innerHTML = '';
    b.style.whiteSpace = 'normal';
    b.style.fontFamily = 'inherit';
    if (typeof nodeOrHtml === 'string') b.innerHTML = nodeOrHtml;
    else if (nodeOrHtml) b.appendChild(nodeOrHtml);
    const modal = $('modalMask') && $('modalMask').querySelector('.modal');
    if (modal) {
        modal.classList.toggle('wide', !!(opts && opts.wide));
        modal.classList.toggle('room-preset-modal', !!(opts && opts.roomPreset));
    }
    $('modalMask').classList.add('open');
}
function openTextModal(title, text) {
    runModalCleanup();
    $('mTitle').textContent = title || '';
    const b = $('mBody');
    b.innerHTML = '';
    b.style.whiteSpace = 'pre-wrap';
    b.style.fontFamily = 'Consolas, "Microsoft YaHei", monospace';
    b.textContent = text || '';
    const modal = $('modalMask') && $('modalMask').querySelector('.modal');
    if (modal) modal.classList.remove('wide', 'room-preset-modal');
    $('modalMask').classList.add('open');
}

// ============================================================
// 配置抽屉（模块化：bot = 账号 → API 模型 → 人设 → 功能；chat = 账号 → 功能）
// ============================================================
const ICON_OPTIONS = [
    ['kanra', 'kanra（橙）'], ['zaika', 'zaika（红）'], ['tanaka', 'tanaka（蓝）'], ['zawa', 'zawa（绿）'],
    ['kakka', 'kakka（黄绿）'], ['eight', 'eight（紫）'], ['gg', 'gg（粉）'], ['bakyura', 'bakyura（青绿）'],
    ['setton', 'setton（灰）'],
    ['junsui-2x', 'junsui（棕）'], ['san-2x', 'san（蓝紫）'], ['kyo-2x', 'kyo（天蓝）'], ['sharo-2x', 'sharo（浅蓝）'],
    ['saki-2x', 'saki（金黄）'], ['kuromu-2x', 'kuromu（紫）'], ['gaki-2x', 'gaki（草绿）'], ['ya-2x', 'ya（灰蓝）'],
    ['rotchi-2x', 'rotchi（黄绿）'], ['kanra-2x', 'kanra-2x'], ['zaika-2x', 'zaika-2x'], ['tanaka-2x', 'tanaka-2x'],
    ['bakyura-2x', 'bakyura-2x'], ['setton-2x', 'setton-2x']
];
const LANG_OPTIONS = [['zh-CN', '中文（简体）'], ['zh-TW', '中文（繁體）'], ['ja-JP', '日本語'], ['en-US', 'English'], ['ko-KR', '한국어']];
function optionsHtml(list, current) {
    let html = '';
    let found = false;
    for (const [v, label] of list) {
        if (String(v) === String(current)) found = true;
        html += '<option value="' + esc(v) + '"' + (String(v) === String(current) ? ' selected' : '') + '>' + esc(label) + '</option>';
    }
    if (!found && current) html += '<option value="' + esc(current) + '" selected>' + esc(current) + '</option>';
    return html;
}
// ---- DRRR 原生头像（id 对应 drrr.com 官方头像 SVG，文件在 /public/avatars/） ----
function iconOptionLabel(id) {
    const key = String(id == null ? '' : id);
    const hit = ICON_OPTIONS.find(item => String(item[0]) === key);
    return hit ? hit[1] : key;
}
function nativeAvatarUrl(id) {
    const lib = window.DrrrAvatars;
    return lib && typeof lib.url === 'function' ? lib.url(id) : '';
}
function iconAvatarMarkup(id, cls) {
    const url = nativeAvatarUrl(id);
    const c = String(cls || 'native-avatar-img');
    if (url) return '<img class="' + esc(c) + '" src="' + esc(url) + '" alt="" draggable="false">';
    return '<span class="' + esc(c + ' native-avatar-missing') + '" aria-hidden="true">?</span>';
}
/** 配置抽屉 / 添加账号弹窗共用的头像 Icon 选择器（隐藏 input 保留原 id 供保存读取） */
function buildIconPickerHtml(currentId, opts) {
    const cur = String(currentId == null ? '' : currentId).trim() || 'kanra';
    const inputId = String((opts && opts.inputId) || 'cfg-icon');
    const known = ICON_OPTIONS.some(item => String(item[0]) === cur);
    const label = known ? iconOptionLabel(cur) : '未识别头像：' + cur;
    const hasNative = !!nativeAvatarUrl(cur);
    let grid = '';
    for (const [id, text] of ICON_OPTIONS) {
        const on = String(id) === cur;
        const url = nativeAvatarUrl(id);
        grid += '<button type="button" class="icon-picker-item' + (on ? ' selected' : '') + '" data-icon-id="' + esc(id) + '" role="option" aria-selected="' + (on ? 'true' : 'false') + '" title="' + esc(text) + '">' +
            (url ? '<img class="icon-picker-img" src="' + esc(url) + '" alt="" loading="lazy" draggable="false">' : '<span class="icon-picker-img icon-picker-fallback">?</span>') +
            '<span class="icon-picker-item-label">' + esc(text) + '</span>' +
        '</button>';
    }
    if (!known) {
        grid = '<button type="button" class="icon-picker-item selected" data-icon-id="' + esc(cur) + '" role="option" aria-selected="true" title="' + esc(label) + '">' +
            iconAvatarMarkup(cur, 'icon-picker-img') +
            '<span class="icon-picker-item-label">' + esc(label) + '</span>' +
        '</button>' + grid;
    }
    return '<div class="icon-picker" data-icon-picker>' +
        '<input type="hidden" class="icon-picker-value" id="' + esc(inputId) + '" value="' + esc(cur) + '">' +
        '<div class="icon-picker-head">' +
            '<span class="icon-picker-preview" data-icon-preview>' + iconAvatarMarkup(cur, 'icon-picker-preview-img') + '</span>' +
            '<span class="icon-picker-meta">' +
                '<b class="icon-picker-name" data-icon-name>' + esc(label) + '</b>' +
                '<span class="hint" data-icon-hint>' + (hasNative ? 'DRRR 原生头像' : '当前图标不在 DRRR 原生列表，点选下方头像后生效') + '</span>' +
            '</span>' +
        '</div>' +
        '<div class="icon-picker-grid" role="listbox" aria-label="DRRR 原生头像">' + grid + '</div>' +
    '</div>';
}
/** 绑定所有 [data-icon-picker]：点选后即时更新隐藏值、选中态、预览图与名称 */
function bindIconPickers(root) {
    const scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll('[data-icon-picker]').forEach(picker => {
        if (picker.getAttribute('data-icon-bound') === '1') return;
        picker.setAttribute('data-icon-bound', '1');
        const input = picker.querySelector('.icon-picker-value');
        picker.querySelectorAll('[data-icon-id]').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-icon-id') || '';
                if (input) input.value = id;
                picker.querySelectorAll('[data-icon-id]').forEach(b => {
                    const on = b === btn;
                    b.classList.toggle('selected', on);
                    b.setAttribute('aria-selected', on ? 'true' : 'false');
                });
                const pv = picker.querySelector('[data-icon-preview]');
                if (pv) pv.innerHTML = iconAvatarMarkup(id, 'icon-picker-preview-img');
                const nm = picker.querySelector('[data-icon-name]');
                if (nm) nm.textContent = iconOptionLabel(id);
                const hint = picker.querySelector('[data-icon-hint]');
                if (hint) hint.textContent = nativeAvatarUrl(id) ? 'DRRR 原生头像' : '未知图标';
            });
        });
    });
}
function chkHtml(id, label, on, title) {
    return '<label title="' + esc(title || '') + '"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '> ' + esc(label) + '</label>';
}
let cfgDrawerAccountId = null;

function cfgModuleHead(num, name, mod) {
    return '<button type="button" class="cfg-mod-head" data-cfg-toggle="' + mod + '">' +
        '<span class="cfg-num">' + num + '</span>' +
        '<span class="cfg-name">' + esc(name) + '</span>' +
        '<span class="cfg-caret">▾</span>' +
    '</button>';
}
function cfgModule(mod, headHtml, bodyHtml) {
    return '<div class="cfg-mod" data-cfg-mod="' + mod + '">' + headHtml +
        '<div class="cfg-mod-body" data-cfg-body="' + mod + '">' + bodyHtml + '</div></div>';
}
function featBar(key, label, on, editHtml) {
    const main =
        '<div class="feat-main">' +
            '<span class="feat-name" data-feat-expand="' + key + '">' + esc(label) + '</span>' +
            '<span class="feat-light' + (on ? ' on' : '') + '" data-feat-toggle="' + key + '" title="点击切换开关"></span>' +
        '</div>';
    const edit = editHtml ? '<div class="feat-edit" data-feat-edit="' + key + '">' + editHtml + '</div>' : '';
    return '<div class="feat-bar" data-feat="' + key + '">' + main + edit + '</div>';
}
/** bot 的 AI 行为开关与提示词（位于 AI 配置 → 行为页签）；点击亮灯仍即时 saveFeatureToggle */
function buildAiBehaviorBars(st) {
    const ai = st.ai || {};
    const tg = ai.toggles || {};
    const prompts = ai.prompts || {};
    const bars = [];
    bars.push(featBar('meMode', '轻言轻语', ai.meMode !== false, ''));
    bars.push(featBar('enabled', 'AI 引擎', ai.enabled !== false, ''));
    bars.push(featBar('autoSend', '自动回复', ai.autoSend !== false, ''));
    bars.push(featBar('welcome', '欢迎新人', !!tg.welcome,
        '<div class="field"><label>欢迎新人提示词（{name} 会替换为新人名字）</label><textarea id="cfg-p-welcome" rows="3">' + esc(prompts.welcome || '') + '</textarea></div>'));
    bars.push(featBar('leave', '送别离开', !!tg.leave,
        '<div class="field"><label>送别提示词（{name} 会替换为离开者名字）</label><textarea id="cfg-p-farewell" rows="3">' + esc(prompts.farewell || '') + '</textarea></div>'));
    bars.push(featBar('interject', '主动插嘴', !!tg.interject,
        '<div class="field"><label>主动插嘴概率（%）</label><input type="number" id="cfg-interject-chance" min="0" max="100" step="1" value="' + esc(Number.isFinite(Number(ai.interjectChance)) ? ai.interjectChance : 10) + '"></div>' +
        '<div class="field"><label>主动插嘴提示词</label><textarea id="cfg-p-interject" rows="3">' + esc(prompts.interject || '') + '</textarea></div>'));
    return bars.join('') +
        '<div class="field" style="margin-top:4px"><label>日结 / AI 日记时间（HH:MM）</label><input type="text" id="cfg-diary-time" value="' + esc(ai.diaryTime || '23:57') + '" placeholder="23:57"></div>' +
        '<div class="hint">这里的轻言轻语控制 AI 回复、欢迎/送别、插嘴、指令回复等自动消息；定时播报在 Bot 配置里单独选样式。日记/日结按上面的时间自动生成，也可在右侧栏「AI 日记」弹窗内单独关闭；轻言轻语、AI 引擎、自动回复、欢迎、送别、主动插嘴的亮灯点击即保存。修改提示词、概率或时间后请点下方「保存 AI 配置」。</div>';
}

function buildListSection(st, isBot) {
    const ai = st.ai || {};
    let html =
        '<div class="bot-autosave-bar" data-state="idle">' +
            '<span class="bot-autosave-note">⚡ 输入后自动保存</span>' +
            '<span class="bot-autosave-state" id="listsAutosaveState" role="status" aria-live="polite">修改任意一项后会自动保存</span>' +
        '</div>' +
        '<div class="field"><label>封禁名单（房主时生效；每行一个：用户名 / Tripcode / 32 位用户 ID）</label><textarea id="cfgBanlist" rows="5" placeholder="加载中…"></textarea></div>' +
        '<div class="hint">名单内的人进房或发言时会被自动封禁。</div>';
    if (isBot) {
        html +=
            '<div class="member-section" data-member-section="members">' +
                '<div class="member-head">' +
                    '<span class="sec-title">成员权限（白名单）</span>' +
                    '<span class="member-save-state" id="membersSaveState" role="status" aria-live="polite">修改后自动保存</span>' +
                    '<button type="button" class="member-add-btn" id="btnAddMember">＋ 添加成员</button>' +
                '</div>' +
                '<div class="member-policy">' +
                    '<label class="member-policy-row"><input type="checkbox" id="cfgMusicAuthOnly"' + (ai.musicAuthOnly === true ? ' checked' : '') + '><span class="member-policy-name">仅授权成员可点歌</span><span class="member-policy-hint">关闭时所有人可用；主人始终可用</span></label>' +
                    '<label class="member-policy-row"><input type="checkbox" id="cfgAiReplyOnly"' + (ai.replyOnly === true ? ' checked' : '') + '><span class="member-policy-name">AI 只回复授权成员</span><span class="member-policy-hint">开启后只回复主人和带「AI 回复」标签的成员</span></label>' +
                '</div>' +
                '<div id="memberChips" class="member-chips" aria-live="polite"></div>' +
                '<div class="hint">每个气泡是一个成员（名字和 Tripcode 是一个整体），点气泡编辑权限（勾选「主人」并保存即可设为主人，必须填写 Tripcode）；也可在聊天里点成员名字→「设为主人」。有 Tripcode 时只按 Tripcode 认人；没有 Tripcode 才按名字完全一致匹配。「主人」必须绑定 Tripcode，并自动拥有保护 / 点歌 / AI 回复权限；「保护」不会被 bot 自动踢出或封禁（房主仍可在面板手动踢出）。</div>' +
            '</div>';
    }
    return html;
}

function splitListText(v) {
    return String(v == null ? '' : v).split(/[,，、\n]/).map(s => s.trim()).filter(Boolean);
}

// ---------------- 名单自动保存（bot/chat 通用；字段各自防抖提交） ----------------
const LIST_SECTION_LABELS = { banlist: '封禁名单' };
const LIST_SECTION_KEYS = Object.keys(LIST_SECTION_LABELS);
const LIST_AUTOSAVE_DELAY_MS = 700;
const listsAutoSave = {
    session: 0,
    accountId: null,
    isBot: false,
    scopes: [],
    timers: Object.create(null),
    inFlight: Object.create(null),
    queued: Object.create(null),
    errors: Object.create(null),
    errorSeq: Object.create(null),
    rev: Object.create(null),
    lastSavedPayload: Object.create(null),
    lastSavedAt: 0,
    seq: 0
};

/** 读取封禁名单的保存载荷 */
function readListSectionPayload(scope) {
    if (scope === 'banlist') return { text: (($('cfgBanlist')) || {}).value || '' };
    throw new Error('未知的名单配置项');
}

/** 停止待执行的名单自动保存定时器，并让旧会话的请求结果失效（关闭/重开配置时调用） */
function resetListsAutoSave() {
    listsAutoSave.session++;
    listsAutoSave.accountId = null;
    listsAutoSave.isBot = false;
    listsAutoSave.scopes = [];
    for (const scope of LIST_SECTION_KEYS) {
        const t = listsAutoSave.timers[scope];
        if (t) clearTimeout(t);
    }
    listsAutoSave.timers = Object.create(null);
    listsAutoSave.inFlight = Object.create(null);
    listsAutoSave.queued = Object.create(null);
    listsAutoSave.errors = Object.create(null);
    listsAutoSave.errorSeq = Object.create(null);
    listsAutoSave.rev = Object.create(null);
    listsAutoSave.lastSavedPayload = Object.create(null);
    listsAutoSave.lastSavedAt = 0;
    listsAutoSave.seq = 0;
}

/** 根据各名单项的自动保存状态刷新顶部提示（错误优先，其次保存中/等待中/已保存） */
function renderListsAutoSaveStatus() {
    const el = $('listsAutosaveState');
    if (!el) return;
    let kind = 'idle';
    let text = '修改任意一项后会自动保存';
    let errScope = '';
    let errSeq = -1;
    for (const scope of listsAutoSave.scopes) {
        if (listsAutoSave.errors[scope] && (listsAutoSave.errorSeq[scope] || 0) > errSeq) {
            errSeq = listsAutoSave.errorSeq[scope] || 0;
            errScope = scope;
        }
    }
    if (errScope) {
        kind = 'error';
        text = '未保存（' + LIST_SECTION_LABELS[errScope] + '）：' + listsAutoSave.errors[errScope];
    } else if (listsAutoSave.scopes.some(s => listsAutoSave.inFlight[s])) {
        kind = 'saving';
        text = '正在自动保存…';
    } else if (listsAutoSave.scopes.some(s => listsAutoSave.timers[s])) {
        kind = 'pending';
        text = '等待自动保存…';
    } else if (listsAutoSave.lastSavedAt) {
        kind = 'saved';
        text = '已自动保存 ' + new Date(listsAutoSave.lastSavedAt).toLocaleTimeString('zh-CN', { hour12: false });
    }
    el.textContent = text;
    el.setAttribute('data-state', kind);
    const bar = el.closest ? el.closest('.bot-autosave-bar') : null;
    if (bar) bar.setAttribute('data-state', kind);
}

/** 登记一次名单编辑：重置该字段的防抖计时器，延迟后只保存该字段 */
function scheduleListsAutoSave(scope, delayMs) {
    if (!LIST_SECTION_LABELS[scope] || !listsAutoSave.scopes.includes(scope)) return;
    const timers = listsAutoSave.timers;
    if (timers[scope]) clearTimeout(timers[scope]);
    delete listsAutoSave.errors[scope];
    listsAutoSave.rev[scope] = (listsAutoSave.rev[scope] || 0) + 1;
    const wait = delayMs === undefined ? LIST_AUTOSAVE_DELAY_MS : Math.max(0, Number(delayMs) || 0);
    const session = listsAutoSave.session;
    timers[scope] = setTimeout(() => {
        timers[scope] = null;
        if (session !== listsAutoSave.session) return;
        flushListsAutoSave(scope, session);
    }, wait);
    renderListsAutoSaveStatus();
}

/** 真正提交一个名单字段的自动保存；保存期间的新编辑会被保留并在响应后继续保存 */
async function flushListsAutoSave(scope, session) {
    if (session !== listsAutoSave.session || !LIST_SECTION_LABELS[scope] || !listsAutoSave.scopes.includes(scope)) return;
    if (listsAutoSave.inFlight[scope]) { listsAutoSave.queued[scope] = true; return; }
    let payload;
    try {
        payload = readListSectionPayload(scope);
    } catch (e) {
        listsAutoSave.errors[scope] = (e && e.message) || String(e);
        listsAutoSave.errorSeq[scope] = ++listsAutoSave.seq;
        renderListsAutoSaveStatus();
        return;
    }
    const serialized = JSON.stringify(payload);
    if (listsAutoSave.lastSavedPayload[scope] === serialized) {
        delete listsAutoSave.errors[scope];
        renderListsAutoSaveStatus();
        return;
    }
    listsAutoSave.inFlight[scope] = true;
    listsAutoSave.queued[scope] = false;
    delete listsAutoSave.errors[scope];
    const revAtStart = listsAutoSave.rev[scope] || 0;
    const accountId = listsAutoSave.accountId || S.accountId;
    renderListsAutoSaveStatus();
    let r;
    try {
        r = await post('/api/banlist', { action: 'set', accountId, text: payload.text });
    } catch (e) {
        r = { ok: false, error: (e && e.message) || String(e) };
    }
    if (session !== listsAutoSave.session || S.accountId !== accountId) return;
    listsAutoSave.inFlight[scope] = false;
    if (!r || !r.ok) {
        listsAutoSave.errors[scope] = (r && r.error) || '未知错误';
        listsAutoSave.errorSeq[scope] = ++listsAutoSave.seq;
        if (listsAutoSave.queued[scope]) {
            listsAutoSave.queued[scope] = false;
            scheduleListsAutoSave(scope);
        } else {
            renderListsAutoSaveStatus();
        }
        return;
    }
    delete listsAutoSave.errors[scope];
    listsAutoSave.lastSavedPayload[scope] = serialized;
    listsAutoSave.lastSavedAt = Date.now();
    const newerDraft = (listsAutoSave.rev[scope] || 0) !== revAtStart || !!listsAutoSave.timers[scope] || !!listsAutoSave.queued[scope];
    syncListSectionAfterSave(scope, payload, !newerDraft, r);
    if (listsAutoSave.queued[scope]) {
        listsAutoSave.queued[scope] = false;
        scheduleListsAutoSave(scope, 0);
    } else {
        renderListsAutoSaveStatus();
    }
    if (session === listsAutoSave.session && S.accountId === accountId) {
        setTimeout(() => { if (session === listsAutoSave.session) refreshState(); }, 500);
    }
}

/** 名单自动保存成功后：同步内存状态；仅在当前没有更新草稿且用户不仍在该输入框时回填规范化值 */
function syncListSectionAfterSave(scope, payload, refill, r) {
    if (scope !== 'banlist') return;
    const field = $('cfgBanlist');
    const active = !!(field && document.activeElement === field);
    const shouldRefill = refill !== false && !active && !!field;
    const lines = Array.isArray(r && r.lines) ? r.lines
        : [].concat(Array.isArray(r && r.names) ? r.names : [], Array.isArray(r && r.ids) ? r.ids : []);
    if (S.state) {
        S.state.banlist = {
            names: Array.isArray(r && r.names) ? r.names.slice() : [],
            ids: Array.isArray(r && r.ids) ? r.ids.slice() : [],
            lines: lines.slice(),
            count: Number(r && r.count) || (Array.isArray(r && r.names) ? r.names.length : 0) + (Array.isArray(r && r.ids) ? r.ids.length : 0)
        };
    }
    if (shouldRefill) {
        field.value = lines.join('\n');
        listsAutoSave.lastSavedPayload.banlist = JSON.stringify({ text: field.value });
    }
}

/** 在名单模块上绑定文本框的自动保存委托监听 */
function bindListsAutoSave(root, isBot) {
    resetListsAutoSave();
    listsAutoSave.accountId = S.accountId;
    listsAutoSave.isBot = !!isBot;
    listsAutoSave.scopes = ['banlist'];
    for (const scope of listsAutoSave.scopes) {
        try { listsAutoSave.lastSavedPayload[scope] = JSON.stringify(readListSectionPayload(scope)); } catch { /* 初始表单读取失败时暂不设基线 */ }
    }
    renderListsAutoSaveStatus();
    if (!root) return;
    const onEdit = (ev) => {
        const t = ev.target;
        if (!t || !t.closest) return;
        if (t.closest('#cfgBanlist')) scheduleListsAutoSave('banlist');
    };
    root.addEventListener('input', onEdit);
    root.addEventListener('change', onEdit);
}

/** 关闭配置/切换账号前，把还在防抖等待中的名单修改立即提交 */
function flushPendingListsAutoSaves() {
    const timers = listsAutoSave.timers;
    const session = listsAutoSave.session;
    for (const scope of listsAutoSave.scopes.slice()) {
        if (!timers[scope]) continue;
        clearTimeout(timers[scope]);
        timers[scope] = null;
        flushListsAutoSave(scope, session);
    }
}

// ---------------- 成员权限（成员气泡 + 权限标签） ----------------
let membersSaveTail = Promise.resolve();

function setMembersSaveState(text, kind) {
    const el = $('membersSaveState');
    if (!el) return;
    el.textContent = text || '修改后自动保存';
    el.setAttribute('data-state', kind || 'idle');
}

/** 串行保存整份成员名单；buildNext(currentClonedList) 返回新的成员数组 */
function persistMembers(buildNext) {
    const run = async () => {
        const accountId = S.accountId;
        const current = memberCloneList(stateMembers());
        const next = memberCloneList(typeof buildNext === 'function' ? buildNext(current) : buildNext);
        const r = await post('/api/members', { action: 'set', accountId, members: next });
        if (!r || r.ok === false) throw new Error((r && r.error) || '保存成员权限失败');
        if (S.state && S.accountId === accountId) {
            S.state.members = memberCloneList(Array.isArray(r.members) ? r.members : next);
            renderMemberChips();
            setMembersSaveState('已自动保存 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }), 'saved');
        }
        return S.state ? stateMembers() : [];
    };
    const p = membersSaveTail.then(run, run);
    membersSaveTail = p.then(() => { }, () => { });
    return p;
}

function renderMemberChips() {
    const box = $('memberChips');
    if (!box) return;
    const list = stateMembers();
    if (!list.length) {
        box.innerHTML = '<div class="member-empty">还没有成员。点「＋ 添加成员」创建第一个权限气泡。</div>';
        return;
    }
    box.innerHTML = list.map((m, i) => {
        const tags = memberNormalizeTags(m && m.tags);
        const isMaster = tags.includes('master');
        const shown = isMaster ? ['master'] : tags;
        const badges = shown.map(t => '<span class="member-tag member-tag-' + t + '">' + esc(MEMBER_TAG_LABELS[t] || t) + '</span>').join('');
        const nm = memberCleanText(m && m.name);
        const tc = memberCleanTripcode(m && m.tripcode);
        const idPart = (nm ? '<span class="member-chip-name">' + esc(nm) + '</span>' : '') +
            (tc ? '<span class="member-chip-tc">#' + esc(tc) + '</span>' : (nm ? '<span class="member-chip-tc member-chip-notc">仅名字</span>' : ''));
        return '<button type="button" class="member-chip' + (isMaster ? ' is-master' : '') + '" data-member-index="' + i + '" title="点击编辑成员与权限">' +
            '<span class="member-chip-id">' + idPart + '</span>' +
            '<span class="member-chip-tags">' + badges + '</span>' +
        '</button>';
    }).join('');
}

function openMemberEditor(index) {
    const st = S.state;
    if (!st || st.type !== 'bot') return;
    const list = memberCloneList(stateMembers());
    const editing = Number.isInteger(index) && index >= 0 && index < list.length ? list[index] : null;
    const originalKey = editing ? memberIdentityKey(editing) : '';
    const initialTags = editing ? memberNormalizeTags(editing.tags) : [];
    const masterOn = initialTags.includes('master');
    const tagOptions = [
        ['master', '主人', '可执行管理指令，自动拥有其他全部权限（必须填写 Tripcode）'],
        ['protect', '保护', '不会被 bot 自动踢出或封禁'],
        ['music', '点歌', '开启「仅授权成员可点歌」时可用点歌/音乐指令'],
        ['aiReply', 'AI 回复', '开启「AI 只回复授权成员」时会被 AI 回复']
    ];
    const tagHtml = tagOptions.map(([key, label, hint]) => {
        const checked = key === 'master' ? masterOn : (masterOn ? true : initialTags.includes(key));
        return '<label class="member-edit-tag" data-member-edit-tag="' + key + '" title="' + esc(hint) + '">' +
            '<input type="checkbox" data-member-tag-input="' + key + '"' + (checked ? ' checked' : '') + '>' +
            '<span>' + esc(label) + '</span></label>';
    }).join('');
    const html =
        '<div class="member-edit">' +
            '<div class="field"><label for="memberEditName">名字（显示名；不要只靠名字当主人）</label><input type="text" id="memberEditName" maxlength="80" autocomplete="off" value="' + esc(editing ? editing.name : '') + '" placeholder="例如：小明"></div>' +
            '<div class="field"><label for="memberEditTc">Tripcode（可选；有 Tripcode 时只按 Tripcode 认人）</label><input type="text" id="memberEditTc" maxlength="200" autocomplete="off" value="' + esc(editing ? editing.tripcode : '') + '" placeholder="不带 # 号"></div>' +
            '<div class="field"><label>权限标签</label><div class="member-edit-tags">' + tagHtml + '</div></div>' +
            '<div class="hint">「主人」必须绑定 Tripcode，并自动拥有保护、点歌、AI 回复权限；其他标签互相独立。每个成员至少保留一个标签，全部取消时请直接删除成员气泡。</div>' +
            '<div class="member-edit-error" id="memberEditError" role="alert"></div>' +
            '<div class="member-edit-actions">' +
                (editing ? '<button type="button" class="danger" id="memberEditDelete">删除成员</button>' : '') +
                '<span class="member-edit-spacer"></span>' +
                '<button type="button" id="memberEditCancel">取消</button>' +
                '<button type="button" class="primary" id="memberEditSave">' + (editing ? '保存' : '添加') + '</button>' +
            '</div>' +
        '</div>';
    openFormModal(editing ? '编辑成员' : '添加成员', html);
    const body = $('mBody');
    if (!body) return;
    const errEl = $('memberEditError');
    const nameEl = $('memberEditName');
    const tcEl = $('memberEditTc');
    const saveBtn = $('memberEditSave');
    const delBtn = $('memberEditDelete');
    const cancelBtn = $('memberEditCancel');
    const tagInputs = Array.from(body.querySelectorAll('input[data-member-tag-input]'));
    const masterInput = tagInputs.find(el => el.getAttribute('data-member-tag-input') === 'master') || null;
    const otherInputs = tagInputs.filter(el => el !== masterInput);
    const preMaster = {};
    for (const el of otherInputs) {
        const key = el.getAttribute('data-member-tag-input');
        preMaster[key] = initialTags.includes(key);
        el.checked = masterOn ? true : preMaster[key];
        el.disabled = masterOn;
        const wrap = el.closest ? el.closest('.member-edit-tag') : null;
        if (masterOn && wrap) wrap.classList.add('is-auto');
    }
    function syncMasterState() {
        const on = !!(masterInput && masterInput.checked);
        for (const el of otherInputs) {
            const key = el.getAttribute('data-member-tag-input');
            const wrap = el.closest ? el.closest('.member-edit-tag') : null;
            if (on) {
                if (!el.disabled) preMaster[key] = el.checked;
                el.checked = true;
                el.disabled = true;
                if (wrap) wrap.classList.add('is-auto');
            } else {
                el.checked = !!preMaster[key];
                el.disabled = false;
                if (wrap) wrap.classList.remove('is-auto');
            }
        }
    }
    if (masterInput) masterInput.addEventListener('change', syncMasterState);
    const showErr = (msg) => { if (errEl) errEl.textContent = msg || ''; };
    const setBusy = (busy) => {
        for (const b of [saveBtn, delBtn, cancelBtn]) if (b) b.disabled = busy;
    };
    const collect = () => {
        const name = memberCleanText(nameEl ? nameEl.value : '');
        const tc = memberCleanTripcode(tcEl ? tcEl.value : '');
        const isMaster = !!(masterInput && masterInput.checked);
        const tags = isMaster ? ['master'] : memberNormalizeTags(otherInputs.filter(el => el.checked).map(el => el.getAttribute('data-member-tag-input')));
        if (!name && !tc) throw new Error('至少填写名字或 Tripcode');
        if (!tags.length) throw new Error('至少选择一个权限标签');
        if (isMaster && !tc) throw new Error('「主人」标签必须填写 Tripcode');
        return { name, tripcode: tc, tags };
    };
    if (cancelBtn) cancelBtn.onclick = () => closeModal();
    if (saveBtn) saveBtn.onclick = async () => {
        let member;
        try { member = collect(); } catch (e) { showErr(e.message); return; }
        showErr('');
        setBusy(true);
        try {
            await persistMembers((latest) => {
                const rows = memberCloneList(latest);
                const key = memberIdentityKey(member);
                const oldIdx = originalKey ? rows.findIndex(m => memberIdentityKey(m) === originalKey) : -1;
                if (editing && oldIdx < 0) throw new Error('该成员已被修改或删除，请关闭后重试');
                if (oldIdx >= 0) rows.splice(oldIdx, 1);
                const existingIdx = rows.findIndex(m => memberIdentityKey(m) === key);
                if (existingIdx >= 0) {
                    rows[existingIdx].tags = memberNormalizeTags(rows[existingIdx].tags.concat(member.tags));
                    if (!rows[existingIdx].name && member.name) rows[existingIdx].name = member.name;
                    if (!rows[existingIdx].tripcode && member.tripcode) rows[existingIdx].tripcode = member.tripcode;
                } else {
                    rows.push({ name: member.name, tripcode: member.tripcode, tags: member.tags });
                }
                return rows;
            });
        } catch (e) {
            setBusy(false);
            showErr((e && e.message) || String(e));
            return;
        }
        closeModal();
        toast(editing ? '已保存成员权限' : '已添加成员');
    };
    if (delBtn) delBtn.onclick = async () => {
        if (!editing) return;
        const label = editing.name || (editing.tripcode ? '#' + editing.tripcode : '该成员');
        const ok = await uiConfirm('把「' + label + '」从成员名单移除？', { title: '删除成员', okText: '删除', danger: true });
        if (!ok) return;
        showErr('');
        setBusy(true);
        try {
            await persistMembers((latest) => {
                const rows = memberCloneList(latest);
                const idx = rows.findIndex(m => memberIdentityKey(m) === originalKey);
                if (idx >= 0) rows.splice(idx, 1);
                return rows;
            });
        } catch (e) {
            setBusy(false);
            showErr((e && e.message) || String(e));
            return;
        }
        closeModal();
        toast('已删除成员');
    };
    if (nameEl) { try { nameEl.focus(); } catch { /* 忽略 */ } }
}

/** 名单模块的成员气泡与两个权限开关（徽标/气泡编辑即时保存） */
function bindMembersSection(root, isBot) {
    if (!isBot || !root) return;
    setMembersSaveState('修改后自动保存', 'idle');
    renderMemberChips();
    const addBtn = $('btnAddMember');
    if (addBtn) addBtn.onclick = () => openMemberEditor(-1);
    const chips = $('memberChips');
    if (chips) chips.onclick = (ev) => {
        const chip = ev.target && ev.target.closest ? ev.target.closest('.member-chip') : null;
        if (!chip) return;
        const idx = Number(chip.getAttribute('data-member-index'));
        if (Number.isInteger(idx) && idx >= 0) openMemberEditor(idx);
    };
    const bindPolicy = (id, key) => {
        const el = $(id);
        if (!el) return;
        el.onchange = async () => {
            const on = !!el.checked;
            el.disabled = true;
            const r = await post('/api/ai', { action: 'save', accountId: S.accountId, payload: { ai: { [key]: on } } });
            el.disabled = false;
            if (!r || !r.ok) {
                el.checked = !on;
                toast('保存开关失败：' + ((r && r.error) || '未知错误'));
                return;
            }
            if (S.state && S.state.ai) S.state.ai[key] = on;
            setMembersSaveState('已自动保存 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }), 'saved');
        };
    };
    bindPolicy('cfgMusicAuthOnly', 'musicAuthOnly');
    bindPolicy('cfgAiReplyOnly', 'replyOnly');
}

function aiTypeOptions(current) {
    return optionsHtml([
        ['openai', 'OpenAI 兼容'],
        ['anthropic', 'Anthropic'],
        ['gemini', 'Gemini'],
        ['webhook', 'Webhook'],
        ['custom', '自定义模块']
    ], current || 'openai');
}

function aiAddrPlaceholder(type) {
    if (type === 'webhook') return 'https://example.com/ai';
    if (type === 'custom') return '例如：./my-ai.js';
    if (type === 'anthropic') return 'https://api.anthropic.com';
    if (type === 'gemini') return 'https://generativelanguage.googleapis.com';
    return 'https://open.bigmodel.cn/api/paas/v4';
}

function buildAiCardHtml(a, idx) {
    const p = (a && a.provider) || {};
    const type = p.type || 'openai';
    const addr = type === 'webhook' ? (p.url || '') : (type === 'custom' ? (p.module || '') : (p.baseUrl || ''));
    const keyMask = p.apiKey ? '已保存 ' + p.apiKey + '（留空不修改）' : '未设置，可留空';
    const opts = p.options && Object.keys(p.options).length ? JSON.stringify(p.options, null, 2) : '';
    const headers = p.headers && Object.keys(p.headers).length ? JSON.stringify(p.headers, null, 2) : '';
    return '<div class="ai-card" data-ai-id="' + esc(a.id || ('ai-' + idx)) + '">' +
        '<div class="ai-card-head">' +
            '<span class="ai-index">' + (idx + 1) + '</span>' +
            '<label class="ai-enable"><input type="checkbox" class="ai-enabled"' + (a.enabled !== false ? ' checked' : '') + '> 启用</label>' +
            '<input type="text" class="ai-name" value="' + esc(a.name || ('AI ' + (idx + 1))) + '" placeholder="AI 名称">' +
            '<button type="button" class="ai-del" title="移除这个 AI">✕</button>' +
        '</div>' +
        '<div class="field row2 ai-row">' +
            '<div><label>类型</label><select class="ai-type">' + aiTypeOptions(type) + '</select></div>' +
            '<div><label>接口地址 / URL / 模块</label><input type="text" class="ai-addr" value="' + esc(addr) + '" placeholder="' + esc(aiAddrPlaceholder(type)) + '"></div>' +
        '</div>' +
        '<div class="field row2 ai-row">' +
            '<div><label>模型</label><input type="text" class="ai-model" value="' + esc(p.model || '') + '" placeholder="例如：doubao-seed-2-1-turbo-260628"></div>' +
            '<div><label>API Key <span class="ai-key-hint">留空不改</span></label><input type="password" class="ai-key" value="" autocomplete="new-password" placeholder="' + esc(keyMask) + '"></div>' +
        '</div>' +
        '<div class="field"><label>独立人设（留空 = 使用账号默认人设）</label><textarea class="ai-persona" rows="4" placeholder="可选：这个模型独立的人设">' + esc(a.persona || '') + '</textarea></div>' +
        '<details class="ai-adv"><summary>高级参数（模型选项 / 请求头 / 温度 / 最大 tokens）</summary>' +
            '<div class="field"><label>模型选项 options（JSON 对象，例如 {"thinking":{"type":"disabled"}}）</label><textarea class="ai-options" rows="2">' + esc(opts) + '</textarea></div>' +
            '<div class="field"><label>额外请求头 headers（JSON 对象，可选）</label><textarea class="ai-headers" rows="2">' + esc(headers) + '</textarea></div>' +
            '<div class="field row2">' +
                '<div><label>Temperature（0–2）</label><input type="number" class="ai-temp" step="0.1" min="0" max="2" value="' + (p.temperature !== undefined ? esc(p.temperature) : '') + '"></div>' +
                '<div><label>最大 tokens</label><input type="number" class="ai-max" step="1" min="1" value="' + (p.maxTokens !== undefined ? esc(p.maxTokens) : '') + '"></div>' +
            '</div>' +
        '</details>' +
    '</div>';
}

function renderAiCards() {
    const box = $('aiCards');
    if (!box) return;
    const list = Array.isArray(S.aiDraft) ? S.aiDraft : [];
    box.innerHTML = list.length ? list.map((a, i) => buildAiCardHtml(a, i)).join('')
        : '<div class="hint ai-empty">还没有 AI，点击下面「添加 AI」创建一个。</div>';
}

function collectAiCards() {
    const old = Array.isArray(S.aiDraft) ? S.aiDraft : [];
    const cards = Array.from(document.querySelectorAll('#aiCards .ai-card'));
    const out = [];
    const parseObj = (card, selector, label) => {
        const raw = (card.querySelector(selector).value || '').trim();
        if (!raw) return {};
        try {
            const v = JSON.parse(raw);
            if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('需要 JSON 对象');
            return v;
        } catch (e) {
            throw new Error(label + ' JSON 格式错误：' + e.message);
        }
    };
    for (const card of cards) {
        const id = card.getAttribute('data-ai-id') || ('ai-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5));
        const orig = old.find(x => x && x.id === id) || { id, provider: {} };
        const provider = { ...(orig.provider || {}) };
        const type = card.querySelector('.ai-type').value;
        const addr = card.querySelector('.ai-addr').value.trim();
        provider.type = type;
        if (type === 'webhook') { provider.url = addr; delete provider.baseUrl; delete provider.module; }
        else if (type === 'custom') { provider.module = addr; delete provider.baseUrl; delete provider.url; }
        else { provider.baseUrl = addr; delete provider.url; delete provider.module; }
        provider.model = card.querySelector('.ai-model').value.trim();
        const keyVal = card.querySelector('.ai-key').value.trim();
        if (keyVal) provider.apiKey = keyVal;
        else if (!provider.apiKey) provider.apiKey = '';
        provider.options = parseObj(card, '.ai-options', '模型选项');
        provider.headers = parseObj(card, '.ai-headers', '请求头');
        for (const [sel, key, label] of [['.ai-temp', 'temperature', 'Temperature'], ['.ai-max', 'maxTokens', '最大 tokens']]) {
            const raw = card.querySelector(sel).value.trim();
            if (!raw) { delete provider[key]; continue; }
            const n = Number(raw);
            if (!Number.isFinite(n)) throw new Error(label + ' 必须是数字');
            provider[key] = n;
        }
        out.push({
            ...orig,
            id,
            name: card.querySelector('.ai-name').value.trim() || ('AI ' + (out.length + 1)),
            enabled: card.querySelector('.ai-enabled').checked,
            persona: card.querySelector('.ai-persona').value,
            provider
        });
    }
    return out;
}

function bindAiEditor() {
    const box = $('aiCards');
    if (!box) return;
    renderAiCards();
    if ($('btnAddAi')) $('btnAddAi').onclick = () => {
        try {
            S.aiDraft = collectAiCards();
            const used = new Set(S.aiDraft.map(x => x.id));
            let id;
            do { id = 'ai-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5); } while (used.has(id));
            S.aiDraft.push({
                id, name: '新 AI', enabled: true, persona: '',
                provider: { type: 'openai', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash', apiKey: '', options: {} }
            });
            renderAiCards();
        } catch (e) { toast(e.message); }
    };
    box.addEventListener('click', (ev) => {
        const btn = ev.target.closest('.ai-del');
        if (!btn) return;
        try {
            S.aiDraft = collectAiCards();
            const card = btn.closest('.ai-card');
            const id = card && card.getAttribute('data-ai-id');
            S.aiDraft = S.aiDraft.filter(x => x.id !== id);
            renderAiCards();
        } catch (e) { toast(e.message); }
    });
    box.addEventListener('change', (ev) => {
        if (!ev.target.classList.contains('ai-type')) return;
        const card = ev.target.closest('.ai-card');
        const addr = card && card.querySelector('.ai-addr');
        if (addr) addr.placeholder = aiAddrPlaceholder(ev.target.value);
    });
}

function bindAiTabs() {
    const tabs = Array.from(document.querySelectorAll('.cfg-ai-tab'));
    if (!tabs.length) return;
    tabs.forEach(tab => {
        tab.onclick = () => {
            const target = tab.getAttribute('data-ai-tab');
            tabs.forEach(t => t.classList.toggle('active', t === tab));
            document.querySelectorAll('.cfg-ai-panel').forEach(panel => {
                panel.classList.toggle('active', panel.getAttribute('data-ai-panel') === target);
            });
        };
    });
}

function validateAiListForSave(list) {
    if (!Array.isArray(list) || !list.length) throw new Error('至少保留一个 AI');
    for (const a of list) {
        const p = (a && a.provider) || {};
        const type = String(p.type || 'openai');
        if (!String(a && a.name || '').trim()) throw new Error('AI 名称不能为空');
        if (type === 'webhook') {
            if (!p.url) throw new Error('Webhook 类型的「' + a.name + '」缺少 URL');
        } else if (type === 'custom') {
            if (!p.module) throw new Error('自定义模块「' + a.name + '」缺少模块路径');
        } else {
            if (!p.model) throw new Error('AI「' + a.name + '」缺少模型名称');
            if (!p.baseUrl) throw new Error('AI「' + a.name + '」缺少接口地址');
        }
    }
    return list;
}

function readRulesPayload() {
    const val = (id) => { const e = $(id); return e ? e.value : ''; };
    const checked = (id) => { const e = $(id); return !!(e && e.checked); };
    const prob = Number(val('cfg-trigger-prob'));
    const cooldown = Number(val('cfg-cooldown-sec'));
    const globalCooldown = Number(val('cfg-global-cooldown-sec'));
    const contextMessages = Number(val('cfg-context-messages'));
    const maxReplyChars = Number(val('cfg-max-reply-chars'));
    const ignoreStale = Number(val('cfg-ignore-stale'));
    if (!Number.isFinite(prob) || prob < 0 || prob > 100) throw new Error('随机回复概率需在 0–100 之间');
    for (const [v, label] of [[cooldown, '用户冷却'], [globalCooldown, '全局冷却'], [ignoreStale, '忽略过期消息']]) {
        if (!Number.isFinite(v) || v < 0) throw new Error(label + '需为不小于 0 的数字');
    }
    if (!Number.isFinite(contextMessages) || contextMessages < 0 || contextMessages > 200 || !Number.isInteger(contextMessages)) {
        throw new Error('上下文条数需为 0–200 的整数');
    }
    if (!Number.isFinite(maxReplyChars) || maxReplyChars < 1 || maxReplyChars > 4000) {
        throw new Error('回复最大字数需在 1–4000 之间');
    }
    return {
        mentionOnly: checked('cfg-mention-only'),
        ignoreDM: checked('cfg-ignore-dm'),
        ignoreBots: checked('cfg-ignore-bots'),
        interjectAdaptive: checked('cfg-interject-adaptive'),
        trigger: {
            mention: true,
            prefixes: splitListText(val('cfg-trigger-prefix')),
            all: checked('cfg-trigger-all'),
            probability: prob / 100
        },
        cooldownSec: cooldown,
        globalCooldownSec: globalCooldown,
        contextMessages: contextMessages,
        maxReplyChars: maxReplyChars,
        ignoreStaleSec: ignoreStale
    };
}

/** 读取 AI 行为页签：轻言轻语 / AI 引擎 / 自动回复 / 欢迎 / 送别 / 插嘴 / 日结时间（不含脏话安保与播报） */
function readAiBehaviorPayload() {
    const val = (id) => { const e = $(id); return e ? e.value : ''; };
    const featOn = (key) => {
        const el = document.querySelector('.feat-light[data-feat-toggle="' + key + '"]');
        if (el) return el.classList.contains('on');
        const ai = (S.state && S.state.ai) || {};
        if (key === 'enabled' || key === 'autoSend' || key === 'meMode') return ai[key] !== false;
        return !!(ai.toggles && ai.toggles[key]);
    };
    const chanceRaw = val('cfg-interject-chance').trim();
    let interjectChance = 10;
    if (chanceRaw !== '') {
        const n = Number(chanceRaw);
        if (!Number.isFinite(n)) throw new Error('主动插嘴概率需为数字');
        interjectChance = Math.max(0, Math.min(100, n));
    } else if (S.state && S.state.ai && Number.isFinite(Number(S.state.ai.interjectChance))) {
        interjectChance = Number(S.state.ai.interjectChance);
    }
    const toggles = {};
    for (const k of ['welcome', 'leave', 'interject']) toggles[k] = featOn(k);
    return {
        prompts: {
            welcome: val('cfg-p-welcome'),
            farewell: val('cfg-p-farewell'),
            interject: val('cfg-p-interject')
        },
        toggles,
        enabled: featOn('enabled'),
        autoSend: featOn('autoSend'),
        meMode: featOn('meMode'),
        interjectChance,
        diaryTime: val('cfg-diary-time').trim() || '23:57'
    };
}

/** 从当前配置表单里取一份预设的 AI 配置（模型/人设/规则/行为，不含脏话安保与定时播报） */
function collectAiPresetFromForm() {
    const val = (id) => { const e = $(id); return e ? e.value : ''; };
    const list = validateAiListForSave(collectAiCards());
    const rules = readRulesPayload();
    const behavior = readAiBehaviorPayload();
    return {
        persona: val('cfg-persona'),
        ais: list,
        ...behavior,
        nicknames: Array.isArray(S.nicknames) ? S.nicknames.slice() : [],
        ...rules
    };
}

let aiPresets = [];
function renderAiPresetList() {
    const box = $('aiPresetList');
    if (!box) return;
    if (!aiPresets.length) {
        box.innerHTML = '<div class="hint preset-empty">还没有保存的预设。保存当前 AI 配置后可以在这里一键调用。</div>';
        return;
    }
    box.innerHTML = aiPresets.map(p => {
        const models = (p.models || []).map(m => (m.name || 'AI') + (m.model ? '（' + m.model + '）' : '')).join('、');
        const when = p.updatedAt ? new Date(Number(p.updatedAt)).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
        return '<div class="preset-row" data-preset-id="' + esc(p.id || '') + '">' +
            '<div class="preset-info">' +
                '<div class="preset-name">' + esc(p.name || '未命名预设') + '</div>' +
                '<div class="preset-meta">' + esc(String(p.aiCount || 0) + ' 个 AI' + (models ? ' · ' + models : '') + (when ? ' · ' + when : '')) + '</div>' +
            '</div>' +
            '<div class="preset-ops">' +
                '<button type="button" class="primary preset-apply">应用</button>' +
                '<button type="button" class="preset-del">删除</button>' +
            '</div>' +
        '</div>';
    }).join('');
}
async function loadAiPresetsIntoDrawer(accountId) {
    const r = await apiGet('/api/ai/presets');
    if (cfgDrawerAccountId !== accountId) return;
    if (r && r.ok) aiPresets = Array.isArray(r.presets) ? r.presets : [];
    else aiPresets = [];
    renderAiPresetList();
}
function bindAiPresets() {
    const saveBtn = $('btnSavePreset');
    if (saveBtn) saveBtn.onclick = async () => {
        const nameEl = $('cfg-preset-name');
        const name = nameEl ? nameEl.value.trim() : '';
        if (!name) { toast('请填写预设名称'); return; }
        let ai;
        try { ai = collectAiPresetFromForm(); } catch (e) { toast(e.message); return; }
        const orig = saveBtn.textContent;
        saveBtn.disabled = true; saveBtn.textContent = '保存中…';
        try {
            const r = await post('/api/ai/presets', { action: 'save', accountId: S.accountId, name, ai });
            if (!r.ok) { toast('保存预设失败：' + (r.error || '')); return; }
            aiPresets = Array.isArray(r.presets) ? r.presets : aiPresets;
            renderAiPresetList();
            toast('已保存预设「' + name + '」，并同步到当前账号');
            refreshState();
            loadAccounts();
        } finally {
            saveBtn.disabled = false; saveBtn.textContent = orig;
        }
    };
    const box = $('aiPresetList');
    if (box) box.addEventListener('click', async (ev) => {
        const btn = ev.target.closest('button');
        if (!btn) return;
        const row = btn.closest('.preset-row');
        const id = row && row.getAttribute('data-preset-id');
        const item = aiPresets.find(p => p && p.id === id);
        if (!item) return;
        if (btn.classList.contains('preset-apply')) {
            if (!(await uiConfirm('应用预设「' + item.name + '」会覆盖当前账号的 AI 模型/API、人设、触发规则、提示词和 AI 行为开关，确定？', { title: '应用预设', okText: '应用' }))) return;
            btn.disabled = true;
            const r = await post('/api/ai/presets', { action: 'apply', accountId: S.accountId, id });
            btn.disabled = false;
            if (!r.ok) { toast('应用预设失败：' + (r.error || '')); return; }
            toast('已应用预设「' + item.name + '」');
            await openConfig();
            return;
        }
        if (btn.classList.contains('preset-del')) {
            if (!(await uiConfirm('删除预设「' + item.name + '」？', { title: '删除预设', okText: '删除', danger: true }))) return;
            const r = await post('/api/ai/presets', { action: 'delete', id });
            if (!r.ok) { toast('删除预设失败：' + (r.error || '')); return; }
            aiPresets = Array.isArray(r.presets) ? r.presets : aiPresets.filter(p => p.id !== id);
            renderAiPresetList();
            toast('已删除预设');
        }
    });
}

/** 定时播报表单字段（bot「Bot 配置」与 chat「定时播报」模块共用；不含保存按钮） */
function buildScheduleFields(st) {
    const ai = st.ai || {};
    const tg = ai.toggles || {};
    const mode = ai.hourlyMode === 'interval' ? 'interval' : 'fixed';
    const style = scheduleStyleFromState(st);
    return '<div class="checks">' + chkHtml('cfg-schedule-enabled', '启用定时播报', !!tg.hourly, '独立于 AI 引擎；账号在线时按规则发送') + '</div>' +
        '<div class="field"><label>播报样式</label><select id="cfg-schedule-style">' +
            optionsHtml([
                ['normal', '普通大字（默认）'],
                ['quiet', '轻言轻语（loudness=3，小字普通消息）'],
                ['action', '/me 动作消息（小字动作）']
            ], style) + '</select></div>' +
        '<div class="hint">只影响定时播报；手动发言仍使用输入框左下角的响 / 轻 / 演按钮。轻言轻语是普通消息的 loudness=3，/me 是动作消息，其他客户端显示形式不同。</div>' +
        '<div class="field row2">' +
            '<div><label>模式</label><select id="cfg-schedule-mode">' + optionsHtml([['fixed', '固定时刻网格（每 N 分钟整点）'], ['interval', '间隔 + 随机抖动']], mode) + '</select></div>' +
            '<div><label>间隔（分钟）</label><input type="number" id="cfg-hourly-min" min="1" step="1" value="' + esc(ai.hourlyIntervalMin || 30) + '"></div>' +
            '<div><label>抖动（分钟）</label><input type="number" id="cfg-schedule-jitter" min="0" step="1" value="' + esc(ai.hourlyJitterMin ?? 2) + '" title="仅 interval 模式生效"></div>' +
        '</div>' +
        '<div class="field"><label>播报内容池（每行一条，随机抽取，尽量不连续重复）</label><textarea id="cfg-schedule-messages" rows="5" placeholder="例如：&#10;{cn_time}，休息一下喵～&#10;{time} {weekday}，陪我说说话吧">' + esc((ai.hourlyMessages || []).join('\n')) + '</textarea></div>' +
        '<div class="hint">占位符：<code>{time}</code> 15:07 · <code>{cn_time}</code> 一五〇七 · <code>{hour}</code> 15 · <code>{minute}</code> 07 · <code>{weekday}</code> 周六</div>';
}

/** 读取并校验定时播报字段，返回可直接合并进 ai 的对象（校验规则与原定时播报模块一致） */
function readScheduleFieldsPayload() {
    const val = (id) => { const e = $(id); return e ? e.value : ''; };
    const checked = (id) => { const e = $(id); return !!(e && e.checked); };
    const interval = Number(val('cfg-hourly-min'));
    const jitter = Number(val('cfg-schedule-jitter') || 0);
    if (!Number.isFinite(interval) || interval < 1) throw new Error('播报间隔需为不小于 1 的分钟数');
    if (!Number.isFinite(jitter) || jitter < 0) throw new Error('随机抖动需为不小于 0 的分钟数');
    const messages = String(val('cfg-schedule-messages') || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const enabled = checked('cfg-schedule-enabled');
    if (enabled && !messages.length) throw new Error('启用定时播报时，至少填写一条播报内容');
    const styleEl = $('cfg-schedule-style');
    const hourlyStyle = styleEl
        ? normalizeScheduleStyle(styleEl.value, false)
        : (S.state ? scheduleStyleFromState(S.state) : 'normal');
    return {
        toggles: { hourly: enabled },
        hourlyMode: val('cfg-schedule-mode') === 'interval' ? 'interval' : 'fixed',
        hourlyStyle,
        hourlyIntervalMin: interval,
        hourlyJitterMin: jitter,
        hourlyMessages: messages
    };
}

function buildScheduleSection(st) {
    return buildScheduleFields(st) +
        '<div class="cfg-mod-actions"><button type="button" class="primary" data-cfg-save="schedule">💾 保存定时播报</button></div>';
}

/** Bot 配置 → 自定义触发词：两级原生 details 折叠；每条逻辑指令一行摘要，展开后编辑触发词、成功回复（可回复指令）与失败回复 */
function buildBotCommandsFields(st) {
    const lib = window.BotCommands;
    if (!lib || !Array.isArray(lib.COMMANDS) || !Array.isArray(lib.GROUPS)) return '';
    const ai = st.ai || {};
    const aliases = (ai.commandAliases && typeof ai.commandAliases === 'object' && !Array.isArray(ai.commandAliases))
        ? ai.commandAliases : {};
    const replies = (ai.commandReplies && typeof ai.commandReplies === 'object' && !Array.isArray(ai.commandReplies))
        ? ai.commandReplies : {};
    const failureReplies = (ai.commandFailureReplies && typeof ai.commandFailureReplies === 'object' && !Array.isArray(ai.commandFailureReplies))
        ? ai.commandFailureReplies : {};
    const isReplyable = (cmd) => (typeof lib.isReplyable === 'function' ? lib.isReplyable(cmd.id) : !!cmd.replyable);
    const groups = [];
    for (const group of lib.GROUPS) {
        const cmds = lib.commandsByGroup(group.key);
        const items = [];
        for (const cmd of cmds) {
            const cur = lib.getCustomAliases(aliases, cmd.id);
            const replyable = isReplyable(cmd);
            const replyVal = replyable && typeof replies[cmd.id] === 'string' ? replies[cmd.id] : '';
            const failure = failureReplies[cmd.id] && typeof failureReplies[cmd.id] === 'object' && !Array.isArray(failureReplies[cmd.id])
                ? failureReplies[cmd.id] : {};
            const failureOn = failure.enabled === true;
            const failureText = typeof failure.text === 'string' ? failure.text : '';
            const defaults = Array.isArray(cmd.defaults) ? cmd.defaults.join(' / ') : '';
            const desc = '默认：' + defaults + (cmd.note ? '（' + cmd.note + '）' : '');
            const status = [];
            if (cur.length) status.push('自定义触发词');
            if (replyable && replyVal.trim()) status.push('自定义回复');
            if (failureOn) status.push('失败回复');
            const statusText = status.length ? status.join('、') : '默认';
            let edit = '<div class="field"><label>自定义触发词 <span class="hint">留空使用默认：' + esc(defaults) + '</span></label>' +
                '<input type="text" id="bot-cmd-' + esc(cmd.id) + '" data-bot-command="' + esc(cmd.id) + '" value="' + esc(cur.join(', ')) + '" placeholder="留空使用默认；多个用逗号分隔"></div>';
            if (replyable) {
                const isSongCmd = cmd.id === 'song';
                const replyNote = cmd.group === 'music'
                    ? '点歌成功后自动回复；留空保留原提示（原本没有成功回执的则不额外发送）'
                    : '留空使用默认回执';
                const replyPlaceholder = cmd.group === 'music'
                    ? (isSongCmd
                        ? '留空不额外回复；可用 {user} 点歌人、{song} 歌名、{artist} 歌手'
                        : '留空不额外回复；可用 {user} 代表点歌的人')
                    : '留空使用默认回执；可用 {user} 代表发指令的人';
                const replyVarsHint = isSongCmd ? '{user}/{song}/{artist}' : '{user}';
                edit += '<div class="field"><label>自定义指令回复 <span class="hint">支持 ' + esc(replyVarsHint) + ' 占位符，' + esc(replyNote) + '</span></label>' +
                    '<input type="text" id="bot-reply-' + esc(cmd.id) + '" data-bot-reply="' + esc(cmd.id) + '" value="' + esc(replyVal) + '" placeholder="' + esc(replyPlaceholder) + '"></div>';
            }
            const failureNote = '关闭：指令失败、无权限、用法错误或未在运行时完全不回复（原失败/错误提示也不发送）；开启：失败时按下面内容回复，留空沿用原默认失败提示（原本没有提示的仍不回复）。';
            edit += '<div class="field bot-cmd-failure">' +
                '<label class="bot-cmd-failure-toggle"><input type="checkbox" id="bot-failure-on-' + esc(cmd.id) + '" data-bot-failure-enabled="' + esc(cmd.id) + '"' + (failureOn ? ' checked' : '') + '> 开启失败回复</label>' +
                '<input type="text" id="bot-failure-' + esc(cmd.id) + '" data-bot-failure-reply="' + esc(cmd.id) + '" value="' + esc(failureText) + '" placeholder="留空沿用原失败提示；可用 {user} 代表发指令的人">' +
                '<div class="hint">' + esc(failureNote) + '</div>' +
            '</div>';
            items.push('<details class="bot-cmd-item" data-bot-command-row="' + esc(cmd.id) + '">' +
                '<summary>' +
                    '<span class="bot-cmd-name">' + esc(cmd.label) + '</span>' +
                    '<span class="bot-cmd-default">' + esc(defaults) + '</span>' +
                    '<span class="bot-cmd-state' + (status.length ? ' custom' : '') + '">' + esc(statusText) + '</span>' +
                '</summary>' +
                '<div class="bot-cmd-edit">' +
                    '<div class="hint">' + esc(desc) + '</div>' +
                    edit +
                '</div>' +
            '</details>');
        }
        groups.push('<details class="bot-cmd-group" data-bot-group="' + esc(group.key) + '">' +
            '<summary>' + esc(group.title) + '（' + cmds.length + '）</summary>' +
            '<div class="bot-cmd-list">' + items.join('') + '</div>' +
        '</details>');
    }
    return '<div class="bot-cmd-groups">' + groups.join('') + '</div>' +
        '<div class="hint">点击指令行展开编辑；填写自定义触发词后该指令只按自定义触发词匹配（需以 / 或 ／ 开头，多个用中英文逗号或换行分隔），留空保持默认指令。成功回复留空保持原提示，八条点歌的成功回复默认全部留白。每条指令可独立开启失败回复（默认关闭）：关闭时失败、无权限、用法错误或未在运行不回复；开启后失败时有自定义内容用普通消息回复，留空沿用原默认失败提示。</div>';
}

/** 读取并校验 Bot 自定义触发词输入框；只返回非空指令项，空对象表示全部恢复默认 */
function readCommandAliasesPayload() {
    const lib = window.BotCommands;
    if (!lib || typeof lib.validateCommandAliases !== 'function') {
        throw new Error('Bot 指令触发词模块未加载，请刷新面板后重试');
    }
    const raw = {};
    for (const cmd of lib.COMMANDS) {
        const el = document.getElementById('bot-cmd-' + cmd.id);
        const list = lib.splitAliasInput(el ? el.value : '');
        if (list.length) raw[cmd.id] = list;
    }
    const r = lib.validateCommandAliases(raw);
    if (!r.ok) throw new Error(r.error);
    return r.value;
}

/** 读取并校验 Bot 自定义指令回复（仅可回复指令）；返回包含全部可回复键的规范对象（含空字符串） */
function readCommandRepliesPayload() {
    const lib = window.BotCommands;
    if (!lib || typeof lib.validateCommandReplies !== 'function') {
        throw new Error('Bot 指令回复模块未加载，请刷新面板后重试');
    }
    const raw = {};
    for (const cmd of lib.COMMANDS) {
        const replyable = typeof lib.isReplyable === 'function' ? lib.isReplyable(cmd.id) : !!cmd.replyable;
        if (!replyable) continue;
        const el = document.getElementById('bot-reply-' + cmd.id);
        raw[cmd.id] = el ? el.value : '';
    }
    const r = lib.validateCommandReplies(raw);
    if (!r.ok) throw new Error(r.error);
    return r.value;
}

/** 读取并校验 Bot 自定义失败回复（24 条指令逐项开关+模板）；返回全部指令键的规范对象 */
function readCommandFailureRepliesPayload() {
    const lib = window.BotCommands;
    if (!lib || typeof lib.validateCommandFailureReplies !== 'function') {
        throw new Error('Bot 失败回复模块未加载，请刷新面板后重试');
    }
    const raw = {};
    for (const cmd of lib.COMMANDS) {
        const chk = document.getElementById('bot-failure-on-' + cmd.id);
        const el = document.getElementById('bot-failure-' + cmd.id);
        raw[cmd.id] = { enabled: !!(chk && chk.checked), text: el ? el.value : '' };
    }
    const r = lib.validateCommandFailureReplies(raw);
    if (!r.ok) throw new Error(r.error);
    return r.value;
}

/** 单条自定义事件规则 HTML（默认收起；所有用户值经 esc 转义） */
function buildCustomEventRuleHtml(rule) {
    const lib = window.BotEvents;
    const r = rule && typeof rule === 'object' ? rule : {};
    const events = (lib && Array.isArray(lib.EVENTS)) ? lib.EVENTS : [];
    const actions = (lib && Array.isArray(lib.ACTIONS)) ? lib.ACTIONS : [];
    const ev = (lib && typeof lib.getEvent === 'function' && lib.getEvent(r.event)) || events.find(e => e.key === r.event) || null;
    const ac = (lib && typeof lib.getAction === 'function' && lib.getAction(r.action)) || actions.find(a => a.key === r.action) || null;
    const eventKey = ev ? ev.key : String(r.event || 'message');
    const actionKey = ac ? ac.key : String(r.action || 'say');
    const eventLabel = ev ? ev.label : eventKey;
    const actionLabel = ac ? ac.label : actionKey;
    const enabled = r.enabled !== false;
    const name = String(r.name == null ? '' : r.name);
    const id = String(r.id == null ? '' : r.id);
    const needsText = !!(ac && ac.needsText);
    const needsTarget = !!(ac && ac.needsTarget);
    const textLabel = (ac && ac.textLabel) || '文本模板';
    const textPlaceholder = (ac && ac.textPlaceholder) || '';
    const targetPlaceholder = (ac && ac.targetPlaceholder) || '';
    const maxName = (lib && lib.MAX_EVENT_NAME_LENGTH) || 60;
    const maxPattern = (lib && lib.MAX_EVENT_PATTERN_LENGTH) || 200;
    const maxText = (lib && lib.MAX_EVENT_TEXT_LENGTH) || 140;
    const maxTarget = (lib && lib.MAX_EVENT_TARGET_LENGTH) || 140;
    const hidden = ' style="display:none"';
    const eventOptions = optionsHtml(events.map(e => [e.key, e.label]), eventKey);
    const actionOptions = optionsHtml(actions.map(a => [a.key, a.label]), actionKey);
    return '<details class="bot-event-rule" data-bot-event-row data-event-id="' + esc(id) + '">' +
        '<summary>' +
            '<span class="bot-event-name">' + esc(name.trim() || '未命名规则') + '</span>' +
            '<span class="bot-event-meta"><span class="bot-event-event">' + esc(eventLabel) + '</span> → <span class="bot-event-action">' + esc(actionLabel) + '</span></span>' +
            '<span class="bot-event-state' + (enabled ? ' on' : '') + '">' + (enabled ? '启用' : '停用') + '</span>' +
        '</summary>' +
        '<div class="bot-event-edit">' +
            '<div class="bot-event-grid">' +
                '<label class="bot-event-check"><input type="checkbox" data-bot-event-field="enabled"' + (enabled ? ' checked' : '') + '> 启用规则</label>' +
                '<div class="field"><label>规则名（可选）</label><input type="text" data-bot-event-field="name" maxlength="' + maxName + '" value="' + esc(name) + '" placeholder="例如：欢迎新人"></div>' +
                '<div class="field"><label>事件</label><select data-bot-event-field="event">' + eventOptions + '</select></div>' +
                '<div class="field"><label>发送者正则</label><input type="text" data-bot-event-field="userPattern" maxlength="' + maxPattern + '" value="' + esc(r.userPattern || '') + '" placeholder="留空匹配所有人；匹配名字或 Tripcode，如 ^小明$"></div>' +
                '<div class="field"><label>内容正则</label><input type="text" data-bot-event-field="contentPattern" maxlength="' + maxPattern + '" value="' + esc(r.contentPattern || '') + '" placeholder="留空不限制；如 ^你好|早上好"></div>' +
                '<div class="field"><label>动作</label><select data-bot-event-field="action">' + actionOptions + '</select></div>' +
                '<div class="field" data-bot-event-text-field' + (needsText ? '' : hidden) + '><label data-bot-event-text-label>' + esc(textLabel) + '</label><input type="text" data-bot-event-field="text" maxlength="' + maxText + '" value="' + esc(r.text == null ? '' : r.text) + '" placeholder="' + esc(textPlaceholder) + '"' + (needsText ? '' : hidden) + '></div>' +
                '<div class="field" data-bot-event-target-field' + (needsTarget ? '' : hidden) + '><label data-bot-event-target-label>目标模板（名字或 ID）</label><input type="text" data-bot-event-field="target" maxlength="' + maxTarget + '" value="' + esc(r.target == null ? '' : r.target) + '" placeholder="' + esc(targetPlaceholder) + '"' + (needsTarget ? '' : hidden) + '></div>' +
            '</div>' +
            '<div class="hint">可用变量：<code>{user}</code> 发送者 · <code>{text}</code> 事件内容 · <code>{target}</code> 事件目标 · <code>{room}</code> 房间名 · <code>{event}</code> 事件 · <code>{time}</code> · <code>{date}</code> · <code>{1}</code>..<code>{9}</code>（内容正则的捕获组）</div>' +
            '<div class="bot-event-ops"><button type="button" class="danger" data-bot-event-delete>删除规则</button></div>' +
        '</div>' +
    '</details>';
}

/** Bot 配置 → 自定义事件（总开关 + 规则列表 + 添加按钮；仅 bot 账号渲染） */
function buildCustomEventsFields(st) {
    const lib = window.BotEvents;
    if (!lib || !Array.isArray(lib.EVENTS) || !Array.isArray(lib.ACTIONS)) {
        return '<div class="hint">自定义事件模块未加载，请刷新面板后重试。</div>';
    }
    const ai = st.ai || {};
    const ce = (typeof lib.sanitizeCustomEvents === 'function')
        ? lib.sanitizeCustomEvents(ai.customEvents)
        : (ai.customEvents && typeof ai.customEvents === 'object' ? ai.customEvents : { enabled: false, rules: [] });
    const rules = Array.isArray(ce.rules) ? ce.rules : [];
    return '<div class="checks">' +
            chkHtml('cfg-bot-events-enabled', '启用自定义事件', ce.enabled === true, '纯 Bot 功能，独立于 AI 引擎/自动回复/成员权限/安保；动作会直接执行，请谨慎授予管理动作') +
        '</div>' +
        '<div class="hint">纯 Bot 功能，独立于 AI 引擎和成员权限；可按事件条件自动执行公聊/私聊/房间设置/管理动作（踢出、封禁、解封、转让房主等），请谨慎配置。写入账号 Bot 配置并随 Bot 预设保存，不进入 AI 预设。</div>' +
        '<div id="botEventRules" class="bot-event-rules">' +
            (rules.length ? rules.map(r => buildCustomEventRuleHtml(r)).join('') : '<div class="hint bot-event-empty">还没有自定义事件规则，点击下方「添加规则」创建。</div>') +
        '</div>' +
        '<div class="bot-event-actions"><button type="button" id="btnAddBotEventRule">＋ 添加规则</button></div>';
}

function customEventRowField(row, name) {
    if (!row) return null;
    return row.querySelector('[data-bot-event-field="' + name + '"]');
}

function syncCustomEventRuleSummary(row) {
    if (!row) return;
    const lib = window.BotEvents;
    const nameEl = customEventRowField(row, 'name');
    const nameVal = String(nameEl ? nameEl.value : '').trim() || '未命名规则';
    const eventEl = customEventRowField(row, 'event');
    const actionEl = customEventRowField(row, 'action');
    const ev = lib && typeof lib.getEvent === 'function' ? lib.getEvent(eventEl ? eventEl.value : '') : null;
    const ac = lib && typeof lib.getAction === 'function' ? lib.getAction(actionEl ? actionEl.value : '') : null;
    const enabledEl = customEventRowField(row, 'enabled');
    const enabled = !!(enabledEl && enabledEl.checked);
    const set = (sel, text) => { const el = row.querySelector(sel); if (el) el.textContent = text; };
    set('.bot-event-name', nameVal);
    set('.bot-event-event', ev ? ev.label : '未知事件');
    set('.bot-event-action', ac ? ac.label : '未知动作');
    const stEl = row.querySelector('.bot-event-state');
    if (stEl) {
        stEl.textContent = enabled ? '启用' : '停用';
        stEl.classList.toggle('on', enabled);
    }
}

/** 根据当前动作切换文本/目标输入显隐与标签/placeholder */
function syncCustomEventRuleRow(row) {
    if (!row) return;
    const lib = window.BotEvents;
    const actionEl = customEventRowField(row, 'action');
    const action = lib && typeof lib.getAction === 'function' ? lib.getAction(actionEl ? actionEl.value : '') : null;
    const needsText = !!(action && action.needsText);
    const needsTarget = !!(action && action.needsTarget);
    const show = (el, on) => { if (el) el.style.display = on ? '' : 'none'; };
    const textInput = customEventRowField(row, 'text');
    const targetInput = customEventRowField(row, 'target');
    show(row.querySelector('[data-bot-event-text-field]'), needsText);
    show(textInput, needsText);
    show(row.querySelector('[data-bot-event-target-field]'), needsTarget);
    show(targetInput, needsTarget);
    if (textInput) textInput.placeholder = (action && action.textPlaceholder) || '';
    if (targetInput) targetInput.placeholder = (action && action.targetPlaceholder) || '';
    const textLabel = row.querySelector('[data-bot-event-text-label]');
    if (textLabel) textLabel.textContent = (action && action.textLabel) || '文本模板';
    syncCustomEventRuleSummary(row);
}

/** 重渲染规则容器（保持容器上的委托监听不变） */
function renderCustomEventRules(rules, openId) {
    const box = $('botEventRules');
    if (!box) return;
    const list = Array.isArray(rules) ? rules : [];
    if (!list.length) {
        box.innerHTML = '<div class="hint bot-event-empty">还没有自定义事件规则，点击下方「添加规则」创建。</div>';
        return;
    }
    box.innerHTML = list.map(r => buildCustomEventRuleHtml(r)).join('');
    if (openId) {
        box.querySelectorAll('[data-bot-event-row]').forEach(row => {
            if (row.getAttribute('data-event-id') === String(openId)) row.open = true;
        });
    }
}

/** 从当前 DOM 规则行收集宽松对象（用于添加规则时保留未保存编辑） */
function collectCustomEventRuleObjectsFromDom() {
    const out = [];
    const rows = document.querySelectorAll('#botEventRules [data-bot-event-row]');
    for (const row of Array.from(rows)) {
        const val = (name) => {
            const el = customEventRowField(row, name);
            return el ? String(el.value == null ? '' : el.value) : '';
        };
        const chk = customEventRowField(row, 'enabled');
        out.push({
            id: row.getAttribute('data-event-id') || '',
            name: val('name'),
            enabled: !!(chk && chk.checked),
            event: val('event'),
            userPattern: val('userPattern'),
            contentPattern: val('contentPattern'),
            action: val('action'),
            text: val('text'),
            target: val('target')
        });
    }
    return out;
}

/** 读取并严格校验自定义事件表单；空容器 = {enabled, rules:[]} */
function collectCustomEventsFromForm() {
    const lib = window.BotEvents;
    if (!lib || typeof lib.validateCustomEvents !== 'function') {
        throw new Error('自定义事件模块未加载，请刷新面板后重试');
    }
    const chk = $('cfg-bot-events-enabled');
    const enabled = !!(chk && chk.checked);
    const rules = collectCustomEventRuleObjectsFromDom();
    const r = lib.validateCustomEvents({ enabled, rules });
    if (!r.ok) throw new Error(r.error);
    return r.value;
}

/** 生成默认新规则（唯一合法 id） */
function newCustomEventRule() {
    const taken = new Set();
    document.querySelectorAll('#botEventRules [data-bot-event-row]').forEach(row => {
        const id = row.getAttribute('data-event-id');
        if (id) taken.add(id);
    });
    let id = '';
    for (let tries = 0; tries < 20; tries++) {
        const candidate = 'evt-' + Date.now().toString(36) + '-' + (Math.random().toString(36).slice(2, 8) || 'x');
        if (/^[A-Za-z0-9_-]{1,64}$/.test(candidate) && !taken.has(candidate)) { id = candidate; break; }
    }
    if (!id) {
        let n = 1;
        while (taken.has('evt-' + Date.now().toString(36) + '-' + n)) n++;
        id = 'evt-' + Date.now().toString(36) + '-' + n;
    }
    return { id, name: '', enabled: true, event: 'message', userPattern: '', contentPattern: '', action: 'say', text: '', target: '{user}' };
}

/** 绑定自定义事件新增/删除/动作切换（容器委托只绑一次，重渲染后仍有效） */
function bindCustomEvents() {
    const addBtn = $('btnAddBotEventRule');
    if (addBtn && addBtn.getAttribute('data-bot-event-bound') !== '1') {
        addBtn.setAttribute('data-bot-event-bound', '1');
        addBtn.addEventListener('click', () => {
            const rules = collectCustomEventRuleObjectsFromDom();
            const rule = newCustomEventRule();
            rules.push(rule);
            renderCustomEventRules(rules, rule.id);
            const row = document.querySelector('#botEventRules [data-bot-event-row][data-event-id="' + rule.id + '"]');
            if (row) {
                row.open = true;
                const nameInp = customEventRowField(row, 'name');
                if (nameInp && typeof nameInp.focus === 'function') nameInp.focus();
            }
        });
    }
    const box = $('botEventRules');
    if (box && box.getAttribute('data-bot-event-bound') !== '1') {
        box.setAttribute('data-bot-event-bound', '1');
        box.addEventListener('click', (ev) => {
            const t = ev.target;
            const btn = t && t.closest ? t.closest('[data-bot-event-delete]') : null;
            if (!btn) return;
            ev.preventDefault();
            const row = btn.closest('[data-bot-event-row]');
            if (!row) return;
            const parent = row.parentNode;
            if (parent) parent.removeChild(row);
            else if (typeof row.remove === 'function') row.remove();
            if (!box.querySelectorAll('[data-bot-event-row]').length) {
                box.innerHTML = '<div class="hint bot-event-empty">还没有自定义事件规则，点击下方「添加规则」创建。</div>';
            }
        });
        box.addEventListener('change', (ev) => {
            const t = ev.target;
            if (!t || !t.closest) return;
            const row = t.closest('[data-bot-event-row]');
            if (!row) return;
            if (t.getAttribute && t.getAttribute('data-bot-event-field') === 'action') syncCustomEventRuleRow(row);
            else syncCustomEventRuleSummary(row);
        });
        box.addEventListener('input', (ev) => {
            const t = ev.target;
            if (!t || !t.closest) return;
            const row = t.closest('[data-bot-event-row]');
            if (!row) return;
            if (t.getAttribute && (t.getAttribute('data-bot-event-field') === 'name' || t.getAttribute('data-bot-event-field') === 'event')) {
                syncCustomEventRuleSummary(row);
            }
        });
    }
}

let botPresets = [];
/** 从当前 Bot 配置表单收集一份独立 Bot 预设（含折叠的触发词/成功回复/失败回复与定时/安保/仅授权点歌开关/事件），并做与保存相同的前端校验 */
function collectBotPresetFromForm() {
    const val = (id) => { const e = $(id); return e ? e.value : ''; };
    const checked = (id) => { const e = $(id); return !!(e && e.checked); };
    const sched = readScheduleFieldsPayload();
    const commandAliases = readCommandAliasesPayload();
    const commandReplies = readCommandRepliesPayload();
    const commandFailureReplies = readCommandFailureRepliesPayload();
    const musicAuthOnlyEl = $('cfgMusicAuthOnly');
    const musicAuthOnly = musicAuthOnlyEl ? !!musicAuthOnlyEl.checked : !!(S.state && S.state.ai && S.state.ai.musicAuthOnly === true);
    const customEvents = collectCustomEventsFromForm();
    return {
        toggles: { ...sched.toggles, guard: checked('cfg-bot-guard') },
        bannedWords: val('cfg-banned'),
        hourlyMode: sched.hourlyMode,
        hourlyStyle: sched.hourlyStyle,
        hourlyIntervalMin: sched.hourlyIntervalMin,
        hourlyJitterMin: sched.hourlyJitterMin,
        hourlyMessages: sched.hourlyMessages,
        commandAliases,
        commandReplies,
        commandFailureReplies,
        musicAuthOnly,
        customEvents
    };
}
function renderBotPresetList() {
    const box = $('botPresetList');
    if (!box) return;
    if (!botPresets.length) {
        box.innerHTML = '<div class="hint preset-empty">还没有 Bot 预设。填好上面的 Bot 配置后，可以先在这里另存一份，方便以后一键套用。</div>';
        return;
    }
    box.innerHTML = botPresets.map(p => {
        const when = p.updatedAt ? new Date(Number(p.updatedAt)).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
        const meta = [
            '触发词 ' + (Number(p.aliasCount) || 0),
            '回复 ' + (Number(p.replyCount) || 0),
            '失败回复 ' + (Number(p.failureReplyCount) || 0),
            '仅授权点歌 ' + (p.musicAuthOnly ? '开' : '关'),
            '事件 ' + (p.eventEnabled ? '开(' + (Number(p.eventCount) || 0) + ')' : '关'),
            '安保 ' + (p.guard ? '开' : '关'),
            '播报 ' + (p.hourly ? '开' : '关')
        ];
        if (when) meta.push(when);
        return '<div class="preset-row" data-preset-id="' + esc(p.id || '') + '">' +
            '<div class="preset-info">' +
                '<div class="preset-name">' + esc(p.name || '未命名 Bot 预设') + '</div>' +
                '<div class="preset-meta">' + esc(meta.join(' · ')) + '</div>' +
            '</div>' +
            '<div class="preset-ops">' +
                '<button type="button" class="primary preset-apply">应用</button>' +
                '<button type="button" class="preset-del">删除</button>' +
            '</div>' +
        '</div>';
    }).join('');
}
async function loadBotPresetsIntoDrawer(accountId) {
    const r = await apiGet('/api/bot/presets');
    if (cfgDrawerAccountId !== accountId) return;
    if (r && r.ok) botPresets = Array.isArray(r.presets) ? r.presets : [];
    else botPresets = [];
    renderBotPresetList();
}
function bindBotPresets() {
    const saveBtn = $('btnSaveBotPreset');
    if (saveBtn) saveBtn.onclick = async () => {
        const nameEl = $('cfg-bot-preset-name');
        const name = nameEl ? nameEl.value.trim() : '';
        if (!name) { toast('请填写 Bot 预设名称'); return; }
        let ai;
        try { ai = collectBotPresetFromForm(); } catch (e) { toast(e.message); return; }
        const orig = saveBtn.textContent;
        saveBtn.disabled = true; saveBtn.textContent = '保存中…';
        try {
            const r = await post('/api/bot/presets', { action: 'save', accountId: S.accountId, name, ai });
            if (!r.ok) { toast('另存 Bot 预设失败：' + (r.error || '')); return; }
            botPresets = Array.isArray(r.presets) ? r.presets : botPresets;
            renderBotPresetList();
            toast('已另存为 Bot 预设「' + name + '」，并同步到当前账号');
            refreshState();
            loadAccounts();
        } finally {
            saveBtn.disabled = false; saveBtn.textContent = orig;
        }
    };
    const box = $('botPresetList');
    if (box) box.addEventListener('click', async (ev) => {
        const btn = ev.target.closest('button');
        if (!btn) return;
        const row = btn.closest('.preset-row');
        const id = row && row.getAttribute('data-preset-id');
        const item = botPresets.find(p => p && p.id === id);
        if (!item) return;
        if (btn.classList.contains('preset-apply')) {
            if (!(await uiConfirm('应用 Bot 预设「' + item.name + '」会覆盖当前账号的 Bot 配置（脏话安保、定时播报、自定义触发词、成功/失败回复、仅授权点歌开关和自定义事件规则），不会修改 AI 配置、API Key、人设、账号房间、成员权限标签或音乐，确定？', { title: '应用 Bot 预设', okText: '应用' }))) return;
            btn.disabled = true;
            const r = await post('/api/bot/presets', { action: 'apply', accountId: S.accountId, id });
            btn.disabled = false;
            if (!r.ok) { toast('应用 Bot 预设失败：' + (r.error || '')); return; }
            toast('已应用 Bot 预设「' + item.name + '」');
            const st = await apiGet(accountUrl('/api/state'));
            if (st && st.id) onState(st);
            await openConfig();
            return;
        }
        if (btn.classList.contains('preset-del')) {
            if (!(await uiConfirm('删除 Bot 预设「' + item.name + '」？', { title: '删除 Bot 预设', okText: '删除', danger: true }))) return;
            const r = await post('/api/bot/presets', { action: 'delete', id });
            if (!r.ok) { toast('删除 Bot 预设失败：' + (r.error || '')); return; }
            botPresets = Array.isArray(r.presets) ? r.presets : botPresets.filter(p => p.id !== id);
            renderBotPresetList();
            toast('已删除 Bot 预设');
        }
    });
}

function buildBotPresetSection() {
    return '<details class="bot-fold bot-preset-fold" data-bot-section="bot-presets">' +
        '<summary><span class="bot-fold-title">Bot 预设（另存 / 套用）</span></summary>' +
        '<div class="bot-fold-body">' +
        '<div class="hint">把上面填好的 Bot 配置另存为一份快照，方便以后一键套用；另存时也会同步到当前账号，不会改动 AI 配置、API Key、人设、账号房间、成员权限或音乐。上面的修改会自动保存；这里用于另存 / 套用整套配置。</div>' +
            '<div class="field row2 preset-save-row">' +
                '<div><label>预设名称</label><input type="text" id="cfg-bot-preset-name" maxlength="60" placeholder="例如：默认守房"></div>' +
                '<div style="flex:0 0 auto"><button type="button" class="bot-preset-save-btn" id="btnSaveBotPreset" title="把当前表单另存为 Bot 预设并同步到当前账号">另存为预设</button></div>' +
            '</div>' +
            '<div id="botPresetList" class="preset-list"><div class="hint">加载中…</div></div>' +
        '</div>' +
    '</details>';
}

/** bot「Bot 配置」：脏话安保 + 定时播报 + 自定义触发词 + 自定义事件 + 独立 Bot 预设；修改后自动保存 */
function buildBotConfigSection(st) {
    const ai = st.ai || {};
    const tg = ai.toggles || {};
    return '<div class="bot-autosave-bar" data-state="idle">' +
            '<span class="bot-autosave-note">⚡ 输入后自动保存</span>' +
            '<span class="bot-autosave-state" id="botAutosaveState" role="status" aria-live="polite">修改任意一项后会自动保存</span>' +
        '</div>' +
        '<details class="bot-fold" data-bot-section="guard" data-bot-fold="guard">' +
            '<summary><span class="bot-fold-title">脏话安保</span></summary>' +
            '<div class="bot-fold-body">' +
            '<div class="checks">' + chkHtml('cfg-bot-guard', '启用脏话安保', tg.guard !== false, '开启后按下面的违禁词执行安保策略') + '</div>' +
            '<div class="field"><label>违禁词（安保用，逗号 / 换行分隔）</label><textarea id="cfg-banned" rows="3">' + esc(ai.bannedWords || '') + '</textarea></div>' +
            '</div>' +
        '</details>' +
        '<details class="bot-fold" data-bot-section="schedule" data-bot-fold="schedule">' +
            '<summary><span class="bot-fold-title">定时播报</span></summary>' +
            '<div class="bot-fold-body">' +
            buildScheduleFields(st) +
            '</div>' +
        '</details>' +
        '<div data-bot-section="commands" style="margin-top:12px">' +
            '<div class="sec-title">自定义触发词</div>' +
            buildBotCommandsFields(st) +
        '</div>' +
        '<div data-bot-section="custom-events" style="margin-top:12px">' +
            '<div class="sec-title">自定义事件</div>' +
            buildCustomEventsFields(st) +
        '</div>' +
        buildBotPresetSection();
}

function buildRulesSection(st) {
    const ai = st.ai || {};
    const trig = ai.trigger || {};
    const pct = Math.round((Number(trig.probability) || 0) * 1000) / 10;
    return '<div class="checks">' +
            chkHtml('cfg-mention-only', '仅回复 @ / 点名', ai.mentionOnly === true, '开启后忽略前缀、全部消息和随机概率触发（私聊也会被忽略）') +
            chkHtml('cfg-trigger-all', '所有消息都回复', !!trig.all, '除命令外，每条真人消息都触发') +
            chkHtml('cfg-ignore-dm', '忽略私信', ai.ignoreDM === true, '私信不触发 AI，也不进入 AI 上下文') +
            chkHtml('cfg-ignore-bots', '忽略其他 bot 设备', ai.ignoreBots === true, '发送者设备为 bot 时忽略') +
            chkHtml('cfg-interject-adaptive', '自适应回复', ai.interjectAdaptive !== false, '自适应回复：按最近 3 分钟真人消息活跃度自动调整主动插嘴概率，房间越活跃实际概率越低；关闭时始终使用「主动插嘴概率」的基础值') +
        '</div>' +
        '<div class="field row2">' +
            '<div><label>触发前缀（逗号 / 换行分隔）</label><input type="text" id="cfg-trigger-prefix" value="' + esc((trig.prefixes || []).join(', ')) + '" placeholder="例如：/聊, !ai"></div>' +
            '<div><label>随机回复概率（%）</label><input type="number" id="cfg-trigger-prob" min="0" max="100" step="0.1" value="' + esc(pct) + '"></div>' +
        '</div>' +
        '<div class="field row2">' +
            '<div><label>用户冷却（秒）</label><input type="number" id="cfg-cooldown-sec" min="0" step="1" value="' + esc(Number(ai.cooldownSec) || 0) + '"></div>' +
            '<div><label>全局冷却（秒）</label><input type="number" id="cfg-global-cooldown-sec" min="0" step="1" value="' + esc(Number(ai.globalCooldownSec) || 0) + '"></div>' +
            '<div><label>上下文条数</label><input type="number" id="cfg-context-messages" min="0" max="200" step="1" value="' + esc(Number(ai.contextMessages ?? 10)) + '"></div>' +
        '</div>' +
        '<div class="field row2">' +
            '<div><label>回复最大字数</label><input type="number" id="cfg-max-reply-chars" min="1" max="4000" step="1" value="' + esc(Number(ai.maxReplyChars ?? 200)) + '"></div>' +
            '<div><label>忽略过期消息（秒，0=不限）</label><input type="number" id="cfg-ignore-stale" min="0" step="1" value="' + esc(Number(ai.ignoreStaleSec) || 0) + '"></div>' +
        '</div>' +
        '<div class="hint">这些规则只影响 AI 回复/插嘴触发；成员权限（受保护、可点歌、可被 AI 回复）统一在「名单 → 成员权限」维护。AI 引擎关闭、自动回复关闭或主人指令仍然优先生效。</div>';
}

// ---------------- 检查更新（配置抽屉 → 检查更新） ----------------
const UPDATE_UI = {
    status: null,          // /api/update/status 的最后结果
    lastCheck: null,       // 最近一次成功的检查结果
    checking: false,
    installing: false,
    waitingRestart: false,
    modalOpen: false,      // 启动检查发现新版本时的更新弹窗是否打开
    startupChecked: false, // 本次页面加载是否已做过启动自动检查
    dismissedVersion: '',  // 用户点过「暂不更新」的版本（仅本次页面生命周期内不再自动弹出）
    message: '',
    detail: '',
    error: '',
    pollTimer: null
};

function updateUiEls() {
    return {
        check: $('btnCheckUpdate'), install: $('btnInstallUpdate'),
        status: $('cfgUpdateStatus'), detail: $('cfgUpdateDetail'),
        current: $('cfgUpdateCurrent'), repo: $('cfgUpdateRepo')
    };
}

function formatUpdateBranches(info) {
    const rows = Array.isArray(info && info.branches) ? info.branches : [];
    if (!rows.length) return '';
    const shown = rows.slice(0, 12).map(b => String(b.branch || '?') + '（' + (b.version ? 'v' + b.version : '无版本号') + '）');
    return '已检查 ' + rows.length + ' 个分支：' + shown.join('、') + (rows.length > shown.length ? ' 等' : '') + '（仅版本号高于 v' + info.currentVersion + ' 的分支才会提示更新）';
}

/** 把 UPDATE_NOTES.md（轻量 Markdown）转成适合纯文本弹窗展示的简介：去掉重复标题与列表符号 */
function formatUpdateNotesForDisplay(text) {
    let s = String(text == null ? '' : text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
    if (!s) return '';
    const lines = s.split('\n');
    if (lines.length && /^#\s*Denpara\b/i.test(lines[0].trim())) lines.shift();
    while (lines.length && !lines[0].trim()) lines.shift();
    return lines.map(line => {
        const t = line.trim();
        if (/^#{1,6}\s+/.test(t)) return t.replace(/^#{1,6}\s+/, '');
        if (/^[-*]\s+/.test(t)) return '• ' + t.replace(/^[-*]\s+/, '');
        return line.replace(/\s+$/, '');
    }).join('\n').trim();
}

function updateUiStateInfo() {
    const st = UPDATE_UI.status || {};
    const info = UPDATE_UI.lastCheck && UPDATE_UI.lastCheck.ok ? UPDATE_UI.lastCheck : null;
    const serverInstalling = !!(st.installing || ['downloading', 'extracting', 'copying', 'activating'].includes(st.state));
    const busy = !!(UPDATE_UI.checking || UPDATE_UI.installing || UPDATE_UI.waitingRestart || serverInstalling);
    return { st, info, serverInstalling, busy };
}

function updateStatusText(info) {
    const st = UPDATE_UI.status || {};
    if (UPDATE_UI.checking || UPDATE_UI.installing || UPDATE_UI.waitingRestart) {
        return { msg: UPDATE_UI.message || st.message || '', detail: UPDATE_UI.detail || '' };
    }
    if (UPDATE_UI.error) return { msg: '⚠ ' + UPDATE_UI.error, detail: UPDATE_UI.detail || '' };
    if (UPDATE_UI.message) return { msg: UPDATE_UI.message, detail: UPDATE_UI.detail || '' };
    if (info && info.updateAvailable) {
        return {
            msg: '发现新版本 v' + info.latestVersion,
            detail: '当前 v' + info.currentVersion + ' → 最新 v' + info.latestVersion + ' · 分支：' + info.branch + (info.commit ? ' · ' + String(info.commit).slice(0, 8) : '')
        };
    }
    if (info) return { msg: '当前已是最新版本（v' + info.currentVersion + '）', detail: formatUpdateBranches(info) };
    if (st.state === 'error' && st.error) return { msg: '⚠ ' + st.error, detail: '' };
    return { msg: '点击「检查更新」在 GitHub 上查找版本号更高的分支。', detail: '' };
}

function updateModalBusy() {
    return !!(UPDATE_UI.installing || UPDATE_UI.waitingRestart);
}

function renderUpdateModal() {
    const mask = $('updateMask');
    if (!mask || !UPDATE_UI.modalOpen) return;
    const { st, info, serverInstalling } = updateUiStateInfo();
    const busy = updateModalBusy() || !!UPDATE_UI.checking || serverInstalling;
    const status = $('updateModalStatus'), detailEl = $('updateModalDetail');
    const later = $('btnUpdateLater'), now = $('btnUpdateNow'), close = $('updateModalClose');
    let msg = '', detail = '';
    if (UPDATE_UI.installing || UPDATE_UI.waitingRestart || UPDATE_UI.checking || serverInstalling) {
        msg = UPDATE_UI.message || st.message || '';
        detail = UPDATE_UI.detail || '';
    } else if (UPDATE_UI.error) {
        msg = '⚠ ' + UPDATE_UI.error;
        detail = UPDATE_UI.detail || '';
    } else if (UPDATE_UI.message) {
        msg = UPDATE_UI.message;
        detail = UPDATE_UI.detail || '';
    } else if (info && info.updateAvailable) {
        msg = '当前版本 v' + info.currentVersion + ' → 新版本 v' + info.latestVersion;
        detail = info.branch ? ('更新分支：' + info.branch + (info.commit ? ' · ' + String(info.commit).slice(0, 8) : '')) : '';
    } else if (info) {
        msg = '当前已是最新版本（v' + info.currentVersion + '）';
    }
    if (status) {
        status.textContent = msg;
        status.className = 'update-status' + (/^⚠/.test(msg) ? ' error' : ((info && info.updateAvailable && !busy) ? ' has-update' : ''));
        status.hidden = !msg;
    }
    if (detailEl) {
        detailEl.textContent = detail;
        detailEl.hidden = !detail;
    }
    if (now) {
        now.disabled = busy || !info || !info.updateAvailable;
        now.textContent = UPDATE_UI.installing ? '⏳ 正在更新…' : (UPDATE_UI.waitingRestart ? '⏳ 正在重启…' : ('⬇️ 立即更新' + (info && info.updateAvailable && info.latestVersion ? ' v' + info.latestVersion : '')));
        now.hidden = !!(info && !info.updateAvailable && !UPDATE_UI.waitingRestart);
    }
    if (later) {
        later.disabled = busy;
        later.textContent = UPDATE_UI.waitingRestart ? '正在重启…' : ((info && !info.updateAvailable) ? '关闭' : '暂不更新');
    }
    if (close) close.disabled = busy;
}

function openUpdateModal(info) {
    if (!info || !info.updateAvailable) return;
    const mask = $('updateMask');
    if (!mask) return;
    const ver = $('updateModalVersion'), cur = $('updateModalCurrent'), notes = $('updateModalNotes');
    if (ver) ver.textContent = '发现新版本 v' + info.latestVersion;
    if (cur) cur.textContent = '当前版本 v' + info.currentVersion;
    if (notes) {
        const text = formatUpdateNotesForDisplay(info.updateNotes);
        notes.textContent = text || '该版本没有附更新简介，建议直接更新到最新版本。';
    }
    UPDATE_UI.modalOpen = true;
    renderUpdateUi();
    mask.classList.add('open');
    mask.setAttribute('aria-hidden', 'false');
    const later = $('btnUpdateLater');
    if (later) { try { later.focus(); } catch { /* 忽略 */ } }
}

function dismissUpdateModal() {
    if (updateModalBusy()) return false;
    const info = UPDATE_UI.lastCheck;
    if (info && info.ok && info.updateAvailable && info.latestVersion) UPDATE_UI.dismissedVersion = String(info.latestVersion);
    const mask = $('updateMask');
    if (mask) { mask.classList.remove('open'); mask.setAttribute('aria-hidden', 'true'); }
    UPDATE_UI.modalOpen = false;
    return true;
}

function bindUpdateModal() {
    const mask = $('updateMask');
    if (!mask) return;
    mask.addEventListener('mousedown', ev => { if (ev.target === mask && !updateModalBusy()) dismissUpdateModal(); });
    const close = $('updateModalClose');
    if (close) close.onclick = () => { dismissUpdateModal(); };
    const later = $('btnUpdateLater');
    if (later) later.onclick = () => { dismissUpdateModal(); };
    const now = $('btnUpdateNow');
    if (now) now.onclick = onUpdateModalInstallClick;
    document.addEventListener('keydown', ev => {
        if (ev.key !== 'Escape' || !UPDATE_UI.modalOpen) return;
        if (uiDialogState && uiDialogState.resolve) return;
        if (updateModalBusy()) return;
        ev.preventDefault();
        ev.stopPropagation();
        dismissUpdateModal();
    }, true);
}

/** 启动/打开面板时自动检查一次更新；发现新版本时弹出更新说明弹窗，失败保持安静 */
async function checkForUpdateOnStartup() {
    if (UPDATE_UI.startupChecked) return;
    UPDATE_UI.startupChecked = true;
    if (UPDATE_UI.checking || UPDATE_UI.installing || UPDATE_UI.waitingRestart) return;
    UPDATE_UI.checking = true;
    UPDATE_UI.message = '正在 GitHub 上检查更新…';
    let r;
    try { r = await post('/api/update/check', {}); }
    catch (e) { r = { ok: false, error: String(e) }; }
    UPDATE_UI.checking = false;
    if (r && r.ok) {
        UPDATE_UI.lastCheck = r;
        UPDATE_UI.error = '';
        UPDATE_UI.message = '';
        UPDATE_UI.detail = '';
        UPDATE_UI.status = { ...(UPDATE_UI.status || {}), currentVersion: r.currentVersion, lastCheck: r, state: 'idle', message: '', error: '' };
        renderUpdateUi();
        if (r.updateAvailable && String(r.latestVersion) !== String(UPDATE_UI.dismissedVersion)) openUpdateModal(r);
    } else {
        // 启动自动检查失败不弹错误框、不打断使用；用户仍可在配置抽屉里手动检查
        UPDATE_UI.message = '';
    }
}

function renderUpdateUi() {
    renderUpdateModal();
    const els = updateUiEls();
    if (!els.check) return;
    const { st, info, busy } = updateUiStateInfo();
    if (els.current) els.current.textContent = st.currentVersion ? 'v' + st.currentVersion : '读取中…';
    if (els.repo && st.repo) els.repo.textContent = st.repo;
    els.check.disabled = busy;
    els.check.textContent = UPDATE_UI.checking ? '⏳ 正在检查…' : '🔄 检查更新';
    if (els.install) {
        els.install.hidden = !(info && info.updateAvailable) || UPDATE_UI.waitingRestart;
        els.install.disabled = busy || !info || !info.updateAvailable;
        els.install.textContent = UPDATE_UI.installing ? '⏳ 正在更新…' : ('⬇️ 下载并更新' + (info && info.updateAvailable ? ' v' + info.latestVersion : ''));
    }
    const { msg, detail } = updateStatusText(info);
    els.status.textContent = msg;
    els.status.className = 'update-status' + (/^⚠/.test(msg) ? ' error' : ((info && info.updateAvailable && !busy) ? ' has-update' : ''));
    els.detail.textContent = detail;
    els.detail.hidden = !detail;
}

async function loadUpdateStatusIntoDrawer() {
    const r = await apiGet('/api/update/status');
    if (!r || !r.ok) return;
    UPDATE_UI.status = r;
    if (!UPDATE_UI.checking && !UPDATE_UI.installing && !UPDATE_UI.waitingRestart) {
        if (r.lastCheck && r.lastCheck.ok) UPDATE_UI.lastCheck = r.lastCheck;
        if (r.state === 'error' && r.error && !UPDATE_UI.error) UPDATE_UI.error = r.error;
    }
    renderUpdateUi();
}

async function onCheckUpdateClick() {
    if (UPDATE_UI.checking || UPDATE_UI.installing || UPDATE_UI.waitingRestart) return;
    UPDATE_UI.checking = true;
    UPDATE_UI.error = '';
    UPDATE_UI.detail = '';
    UPDATE_UI.lastCheck = null;
    UPDATE_UI.message = '正在 GitHub 上检查更新…';
    renderUpdateUi();
    let r;
    try { r = await post('/api/update/check', {}); }
    catch (e) { r = { ok: false, error: String(e) }; }
    UPDATE_UI.checking = false;
    if (r && r.ok) {
        UPDATE_UI.lastCheck = r;
        UPDATE_UI.message = '';
        UPDATE_UI.error = '';
        UPDATE_UI.status = { ...(UPDATE_UI.status || {}), currentVersion: r.currentVersion, lastCheck: r, state: 'idle', message: '', error: '' };
        toast(r.updateAvailable ? ('发现新版本 v' + r.latestVersion) : '当前已是最新版本');
    } else {
        UPDATE_UI.error = (r && r.error) || '检查更新失败';
        UPDATE_UI.message = '';
    }
    renderUpdateUi();
}

function stopUpdatePolling() {
    if (UPDATE_UI.pollTimer) { clearInterval(UPDATE_UI.pollTimer); UPDATE_UI.pollTimer = null; }
}

function startUpdatePolling() {
    stopUpdatePolling();
    UPDATE_UI.pollTimer = setInterval(async () => {
        if (!UPDATE_UI.installing) return;
        const r = await apiGet('/api/update/status');
        if (!r || !r.ok || !UPDATE_UI.installing) return;
        UPDATE_UI.status = r;
        if (r.message) { UPDATE_UI.message = r.message; renderUpdateUi(); }
    }, 700);
}

async function waitForUpdateRestart(expectedVersion) {
    const started = Date.now();
    while (Date.now() - started < 120000) {
        await sleep(1000);
        let r = null;
        try {
            const resp = await fetch('/api/update/status', { cache: 'no-store' });
            if (resp.ok) r = await resp.json();
        } catch { /* 重启期间面板暂时断开，继续等待 */ }
        if (r && r.ok) {
            if (String(r.currentVersion) === String(expectedVersion)) {
                UPDATE_UI.waitingRestart = false;
                UPDATE_UI.status = r;
                UPDATE_UI.lastCheck = null;
                UPDATE_UI.error = '';
                UPDATE_UI.message = '更新完成：v' + expectedVersion + '，正在刷新面板…';
                UPDATE_UI.detail = '';
                renderUpdateUi();
                toast('更新完成：v' + expectedVersion + '，正在刷新面板…', 3500);
                setTimeout(() => { try { location.reload(); } catch { /* 忽略 */ } }, 1200);
                return;
            }
        } else {
            UPDATE_UI.detail = '正在等待新版本启动…';
            renderUpdateUi();
        }
    }
    UPDATE_UI.waitingRestart = false;
    UPDATE_UI.error = '更新已安装，但等待新版本启动超时，请手动重新启动客户端。';
    UPDATE_UI.message = '';
    renderUpdateUi();
}

async function onInstallUpdateClick() {
    if (UPDATE_UI.checking || UPDATE_UI.installing || UPDATE_UI.waitingRestart) return;
    const info = UPDATE_UI.lastCheck;
    if (!info || !info.updateAvailable) { toast('请先点击「检查更新」'); return; }
    const ok = await uiConfirm('发现新版本 v' + info.latestVersion + '（分支：' + info.branch + '）。\n\n将下载并安装更新，然后把当前版本的配置、data/ 等敏感信息全部复制到新版本。完成后客户端会自动重启。\n\n确定现在下载并更新吗？', { title: '下载并更新', okText: '下载并更新' });
    if (!ok) return;
    await runUpdateInstall(info);
}

async function onUpdateModalInstallClick() {
    if (UPDATE_UI.checking || UPDATE_UI.installing || UPDATE_UI.waitingRestart) return;
    const info = UPDATE_UI.lastCheck;
    if (!info || !info.updateAvailable) { toast('当前没有可安装的更新'); return; }
    await runUpdateInstall(info);
}

async function runUpdateInstall(info) {
    if (UPDATE_UI.checking || UPDATE_UI.installing || UPDATE_UI.waitingRestart) return;
    if (!info || !info.updateAvailable) { toast('当前没有可安装的更新'); return; }
    UPDATE_UI.installing = true;
    UPDATE_UI.error = '';
    UPDATE_UI.detail = '';
    UPDATE_UI.message = '正在下载并安装 v' + info.latestVersion + '，请勿关闭客户端…';
    renderUpdateUi();
    startUpdatePolling();
    let r;
    try { r = await post('/api/update/install', {}); }
    catch (e) { r = { ok: false, error: String(e) }; }
    stopUpdatePolling();
    UPDATE_UI.installing = false;
    if (r && r.ok && r.updated) {
        UPDATE_UI.lastCheck = { ...info, updateAvailable: false, latestVersion: null, currentVersion: r.toVersion };
        UPDATE_UI.status = { ...(UPDATE_UI.status || {}), currentVersion: r.toVersion };
        if (r.restarting) {
            UPDATE_UI.waitingRestart = true;
            UPDATE_UI.message = '已更新到 v' + r.toVersion + '，正在重启客户端…';
            UPDATE_UI.detail = '敏感信息已复制到新版本；新版本启动后本页面会自动刷新。';
            renderUpdateUi();
            toast('更新完成，正在重启客户端…', 4000);
            waitForUpdateRestart(r.toVersion);
        } else {
            UPDATE_UI.waitingRestart = false;
            UPDATE_UI.message = '已更新到 v' + r.toVersion + (r.restartError ? ('，但自动重启失败：' + r.restartError) : '，请手动重启客户端使新版本生效');
            UPDATE_UI.detail = '旧程序文件已备份到 ' + String(r.backupDir || 'data/updates/') + '；共复制 ' + ((r.copied && r.copied.totalFiles) || 0) + ' 个敏感文件。';
            renderUpdateUi();
            toast('更新已安装，请手动重启客户端', 5000);
        }
    } else if (r && r.ok && r.updated === false) {
        UPDATE_UI.lastCheck = { ...info, updateAvailable: false, latestVersion: null, currentVersion: (r.currentVersion || info.currentVersion) };
        UPDATE_UI.message = '';
        UPDATE_UI.error = '';
        renderUpdateUi();
        toast('当前已是最新版本');
    } else {
        UPDATE_UI.error = (r && r.error) || '更新失败';
        UPDATE_UI.message = '';
        renderUpdateUi();
        toast('更新失败：' + UPDATE_UI.error, 5000);
    }
}

function bindUpdateControls() {
    const check = $('btnCheckUpdate');
    if (!check) return;
    check.onclick = onCheckUpdateClick;
    const install = $('btnInstallUpdate');
    if (install) install.onclick = onInstallUpdateClick;
    renderUpdateUi();
    loadUpdateStatusIntoDrawer();
}

function buildConfigHtml(st, isBot) {
    const a = st.account || {};
    const room = st.targetRoom || {};
    const ai = st.ai || {};
    const deviceList = Object.entries(DEVICE_MAP).map(([k, v]) => [k, v[0] + ' ' + k + '（' + v[1] + '）']);

    const accBody =
        '<div class="field"><label>用户名（游戏内名称，最多 10 字符）</label><input type="text" id="cfg-name" maxlength="10" value="' + esc(a.name || '') + '" placeholder="例如：Kanra"></div>' +
        (isBot ?
            '<div class="field"><label>昵称（被点名时会触发回复；可多个，回车 / 逗号分隔）</label>' +
                '<div class="capsule-box" id="nickCapsules"><input class="capsule-input" id="nickInput" placeholder="输入昵称后回车添加…" autocomplete="off"></div>' +
            '</div>' : '') +
        '<div class="field"><label>登录 Tripcode（' + (a.hasTripcode ? '已设置，留空不修改' : '未设置，可留空') + '）</label><input type="password" id="cfg-tripcode" value="" autocomplete="new-password" placeholder="' + (a.hasTripcode ? '••••••（留空保持不变）' : '可选') + '"></div>' +
        '<div class="field"><label>头像 Icon（DRRR 原生头像）</label>' + buildIconPickerHtml(a.icon || 'kanra', { inputId: 'cfg-icon' }) + '</div>' +
        '<div class="field row2">' +
            '<div><label>设备（重新登录后生效）</label><select id="cfg-device">' + optionsHtml(deviceList, a.device || 'desktop') + '</select></div>' +
            '<div><label>语言</label><select id="cfg-language">' + optionsHtml(LANG_OPTIONS, a.language || 'zh-CN') + '</select></div>' +
        '</div>' +
        '<div class="sec-title">目标房间</div>' +
        '<div class="field row2">' +
            '<div><label>房间 ID</label><input type="text" id="cfg-room-id" value="' + esc(room.id || '') + '" placeholder="房间 ID"></div>' +
            '<div><label>房间名（不知道 ID 时按名字查找）</label><input type="text" id="cfg-room-name" value="' + esc(room.name || '') + '" placeholder="房间名"></div>' +
        '</div>' +
        '<div class="checks">' +
            chkHtml('cfg-auto-first', '自动进入大厅第一个房间', !!room.autoJoinFirstRoom, '没有填房间 ID / 名字时，自动进大厅第一个房间') +
            chkHtml('cfg-auto-rejoin', '掉线 / 被踢后自动回房', room.autoRejoin !== false, '关闭后只会在首次进房，之后离开不再自动回房') +
        '</div>' +
        '<div class="hint">修改用户名 / 头像 / 设备 / 语言 / Tripcode 会让该账号自动重新登录。</div>' +
        '<div class="cfg-mod-actions"><button type="button" class="primary" data-cfg-save="account">💾 保存账号</button></div>';

    const aiBody = isBot ?
        '<input type="hidden" id="cfg-persona" value="' + esc(ai.persona || '') + '">' +
        '<div class="hint">支持 OpenAI 兼容、Anthropic、Gemini、Webhook 和自定义模块；每个启用的 AI 都会独立回复，多个 AI 按顺序发送。每个模型的「独立人设」留空时使用账号默认人设。</div>' +
        '<div id="aiCards" class="ai-cards"></div>' +
        '<div class="ai-tools"><button type="button" id="btnAddAi">＋ 添加 AI</button><span class="hint">API Key 只保存在本机 config.json，面板只显示后四位。</span></div>' : '';

    const presetBody = isBot ?
        '<div class="hint">保存当前表单里的 AI 模型 / API Key / 独立人设 / 触发规则 / 提示词 / AI 行为开关，并同时保存到当前账号；应用预设只覆盖这些 AI 配置，不会改账号、房间、音乐、Bot 配置（脏话安保 / 定时播报）和成员权限。</div>' +
        '<div class="field row2 preset-save-row">' +
            '<div><label>预设名称</label><input type="text" id="cfg-preset-name" maxlength="60" placeholder="例如：猫娘 · 豆包"></div>' +
            '<div style="flex:0 0 auto"><button type="button" class="primary" id="btnSavePreset">💾 保存为预设</button></div>' +
        '</div>' +
        '<div id="aiPresetList" class="preset-list"><div class="hint">加载中…</div></div>' : '';

    const rulesBody = isBot ? buildRulesSection(st) : '';
    const aiConfigBody = isBot ?
        '<div class="cfg-ai-tabs" role="tablist" aria-label="AI 配置">' +
            '<button type="button" class="cfg-ai-tab active" data-ai-tab="models">模型</button>' +
            '<button type="button" class="cfg-ai-tab" data-ai-tab="rules">触发</button>' +
            '<button type="button" class="cfg-ai-tab" data-ai-tab="behavior">行为</button>' +
            '<button type="button" class="cfg-ai-tab" data-ai-tab="presets">预设</button>' +
        '</div>' +
        '<div class="cfg-ai-panel active" data-ai-panel="models">' + aiBody + '</div>' +
        '<div class="cfg-ai-panel" data-ai-panel="rules">' + rulesBody + '</div>' +
        '<div class="cfg-ai-panel" data-ai-panel="behavior">' + buildAiBehaviorBars(st) + '</div>' +
        '<div class="cfg-ai-panel" data-ai-panel="presets">' + presetBody + '</div>' +
        '<div class="cfg-mod-actions"><button type="button" class="primary" data-cfg-save="ai">💾 保存 AI 配置</button></div>' : '';

    const mods = [];
    let num = 1;
    mods.push(cfgModule('account', cfgModuleHead(num++, '账号', 'account'), accBody));
    const soundOn = !(st.client && st.client.soundEffects === false);
    const muteKnockOn = !!(st.client && st.client.muteKnockSound === true);
    const mentionSoundOn = !(st.client && st.client.mentionSound === false);
    const soundBody =
        '<div class="checks">' +
            chkHtml('cfg-sound-effects', '收到新消息时播放 DRRR 效果音（动画原版）', soundOn, '普通消息=气泡音；轻言轻语=耳语音（按音量衰减）；被 @ 或私聊默认使用专属提示音；成员进出等系统事件有对应音效。自己发送的消息也会播放；历史加载不播放。') +
            chkHtml('cfg-sound-mention', '被 @ 或私聊时播放专属提示音', mentionSoundOn, '开启后，实时收到别人 @ 你或私聊你的消息时，用同一个专属提示音代替气泡/耳语等普通消息音，只响一次；当前正在看的账号也会响。同样受上面的消息效果音总开关和该账号的提示音开关约束；关闭此项后，@ / 私聊恢复普通消息音。') +
            chkHtml('cfg-sound-mute-knock', '静音敲门声（开启后不播放敲门声）', muteKnockOn, '开启后收到“有人敲门”仍然正常显示消息并写入聊天记录，只是不播放 knock-mid / knock-end 敲门音效；关闭则恢复。此项受上面的消息效果音总开关约束，不影响普通消息、进出、点歌等其它音效。') +
        '</div>' +
        '<div class="hint sfx-account-note">🔔 <b>每个账号的提示音开关在左侧头像右键菜单里</b>（右键头像 →「🔔 提示音：开 / 关」），各账号可单独开启或关闭；被 @ / 私聊的专属提示音也遵守该账号开关，不会忽略静音。同房间多个已开启账号听到同一条消息只响一次。这里「消息效果音」是所有提示音的总开关，关闭后所有账号都不响。</div>' +
        '<div class="hint">所有账号共用，立即生效并写入 config.json；只影响本面板浏览器里的播放。' +
            ' <button type="button" id="btnTestSfx" class="sfx-test-btn">🔊 试听</button></div>';
    const chatQuoteOn = !(st.client && st.client.chatQuote === false);
    const chatQuoteBody =
        '<div class="checks">' +
            chkHtml('cfg-chat-quote', '启用聊天引用（双击消息 / 复制自动加引用符号）', chatQuoteOn, '开启后：双击普通或动作消息气泡，会在输入框当前光标处插入以 > 开头的引用（每行都加 >，末尾自动换行，可直接输入回复）；在气泡内选中文字复制时，剪贴板会自动变成 > 引用。私聊引用会自动保持回复到对应私聊对象，公开消息引用会自动退出私聊。关闭后双击/复制都恢复浏览器默认行为。') +
        '</div>' +
        '<div class="hint">所有账号共用，立即生效并写入 config.json。引用格式为 DRRR Markdown：每行行首一个 <code>&gt;</code>，官方网页会显示为灰框。单击头像插入 @、双击头像进入私聊的行为不受影响。</div>';
    const useDenparaAvatarOn = !!(st.client && st.client.useDenparaAvatar === true);
    const avatarBody =
        '<div class="checks">' +
            chkHtml('cfg-use-denpara-avatar', '使用denpara头像', useDenparaAvatarOn, '默认不勾选：聊天界面（左侧账号头像、消息头像、系统用户卡片）使用 DRRR 原生 icon 头像；勾选后改用 Denpara 头像（自定义头像配色 + 首字母）。') +
        '</div>' +
        '<div class="hint">所有账号共用，立即生效并写入 config.json。默认不勾选时，聊天界面显示所选 DRRR 原生 icon 头像；勾选后显示 Denpara 头像配色预设的首字母头像。可在左侧头像右键「🎨 修改头像配色」或「账号 → 头像 Icon」中调整。</div>';
    const globalGroup = (title, key, body) =>
        '<div class="cfg-global-group" data-cfg-group="' + key + '">' +
            '<div class="sec-title">' + title + '</div>' +
            '<div class="cfg-sub-section" data-cfg-section="' + key + '">' + body + '</div>' +
        '</div>';
    const pollIntervalSec = Math.max(5, Math.round((Number(st.client && st.client.pollIntervalMs) || 12000) / 1000));
    const pollBody =
        '<div class="cfg-global-group cfg-poll-group" data-cfg-group="poll" id="cfgPollGroup" hidden>' +
            '<div class="sec-title">房间轮询（兼容保留）</div>' +
            '<div class="field"><label for="cfgPollIntervalSec">房间轮询间隔（兼容保留，秒）</label>' +
                '<input type="number" id="cfgPollIntervalSec" min="5" max="3600" step="1" inputmode="numeric" value="' + esc(String(pollIntervalSec)) + '"></div>' +
            '<div class="cfg-mod-actions"><button type="button" id="btnSavePollInterval" class="primary">保存兼容值</button><span id="cfgPollIntervalMsg" class="hint" style="align-self:center"></span></div>' +
            '<div class="hint">仅为兼容旧版配置和接口保留：值仍会保存到 config.json 并回传，但不再驱动周期房间请求。房间状态改由实时事件与按需一次性快照维护，音乐新鲜度由本地心跳维持。</div>' +
        '</div>';
    const globalBody =
        globalGroup('音效', 'sound', soundBody) +
        globalGroup('头像', 'avatar', avatarBody) +
        globalGroup('聊天引用', 'chat', chatQuoteBody) +
        globalGroup('网络代理', 'proxy', buildProxySection(st)) +
        globalGroup('图床', 'imagehost', buildImageHostSection(st)) +
        pollBody;
    mods.push(cfgModule('global', cfgModuleHead(num++, '全局设置', 'global'), globalBody));
    if (isBot) {
        mods.push(cfgModule('ai', cfgModuleHead(num++, 'AI 配置', 'ai'), aiConfigBody));
        mods.push(cfgModule('bot', cfgModuleHead(num++, 'Bot 配置', 'bot'), buildBotConfigSection(st)));
    } else {
        mods.push(cfgModule('schedule', cfgModuleHead(num++, '定时播报', 'schedule'), buildScheduleSection(st)));
    }
    mods.push(cfgModule('lists', cfgModuleHead(num++, '名单（封禁' + (isBot ? ' / 成员权限' : '') + '）', 'lists'), buildListSection(st, isBot)));
    const updateBody =
        '<div class="update-box">' +
            '<div class="update-line">' +
                '<span>当前版本：<b id="cfgUpdateCurrent">读取中…</b></span>' +
                '<span class="update-source">来源：GitHub · <span id="cfgUpdateRepo">preeeeen/Denpara</span></span>' +
            '</div>' +
            '<div class="update-actions">' +
                '<button type="button" id="btnCheckUpdate" class="primary">🔄 检查更新</button>' +
                '<button type="button" id="btnInstallUpdate" class="primary update-install" hidden>⬇️ 下载并更新</button>' +
            '</div>' +
            '<div id="cfgUpdateStatus" class="update-status" role="status" aria-live="polite">点击「检查更新」在 GitHub 上查找版本号更高的分支。</div>' +
            '<div id="cfgUpdateDetail" class="update-detail" hidden></div>' +
            '<div class="hint">只检查版本号高于当前版本的分支，并自动选择其中版本号最高的分支。点击下载更新后，会把旧版本的敏感信息（config.json、整个 data/ 目录、个人化文件等）完整复制到新版本并逐文件校验，再替换程序文件；旧程序文件备份在 data/updates/，完成后客户端自动重启。</div>' +
        '</div>';
    mods.push(cfgModule('update', cfgModuleHead(num++, '检查更新', 'update'), updateBody));

    return '<div class="cfg-accordion">' + mods.join('') + '</div>' +
        '<div class="cfg-actions">' +
            '<button id="cfgRelogin">🔄 重新登录</button>' +
            '<button id="cfgCloseBtn">关闭</button>' +
        '</div>' +
        '<div class="hint">保存后立即写入 config.json；修改用户名 / 头像 / 设备 / 语言 / Tripcode 会自动重新登录。</div>';
}

/** 配置抽屉最右下角透明入口：点击显示/隐藏兼容轮询间隔设置；不进入任何预设或账号表单 */
function bindPollIntervalSecret(root) {
    const secret = $('btnConfigSecretCorner');
    const group = $('cfgPollGroup');
    if (!secret || !group) return;
    secret.onclick = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (group.hasAttribute('hidden')) {
            group.removeAttribute('hidden');
            const mod = root && root.querySelector ? root.querySelector('.cfg-mod[data-cfg-mod="global"]') : null;
            if (mod) mod.classList.add('open');
            try { group.scrollIntoView({ block: 'nearest' }); } catch { }
            const input = $('cfgPollIntervalSec');
            if (input) { try { input.focus({ preventScroll: true }); } catch { } }
        } else {
            group.setAttribute('hidden', '');
        }
    };
    const save = async () => {
        const input = $('cfgPollIntervalSec');
        const msg = $('cfgPollIntervalMsg');
        const btn = $('btnSavePollInterval');
        if (!input) return;
        const raw = String(input.value == null ? '' : input.value).trim();
        const sec = Number(raw);
        if (!/^\d+$/.test(raw) || !Number.isInteger(sec) || sec < 5 || sec > 3600) {
            if (msg) msg.textContent = '需为 5–3600 之间的整数秒';
            toast('兼容轮询间隔需为 5–3600 之间的整数秒');
            return;
        }
        if (btn) btn.disabled = true;
        if (msg) msg.textContent = '保存中…';
        const r = await post('/api/client/config', { pollIntervalMs: sec * 1000 });
        if (btn) btn.disabled = false;
        if (!r || !r.ok) {
            const err = (r && r.error) || '保存失败';
            if (msg) msg.textContent = '保存失败：' + err;
            toast('保存兼容轮询间隔失败：' + err);
            return;
        }
        const effectiveMs = Number(r.client && r.client.pollIntervalMs) || sec * 1000;
        if (S.state) S.state.client = { ...(S.state.client || {}), ...(r.client || {}), pollIntervalMs: effectiveMs };
        input.value = String(Math.round(effectiveMs / 1000));
        if (msg) msg.textContent = '已保存兼容值：' + Math.round(effectiveMs / 1000) + ' 秒';
        toast('兼容轮询间隔已保存为 ' + Math.round(effectiveMs / 1000) + ' 秒（不驱动周期请求）');
    };
    const btn = $('btnSavePollInterval');
    if (btn) btn.onclick = save;
    const input = $('cfgPollIntervalSec');
    if (input) input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); save(); }
    });
}

/** 网络代理状态提示文案（全局 client.proxy；mode = off / system / manual） */
function proxyStatusText(p) {
    p = p || {};
    if (p.supported === false) {
        return p.mode === 'off'
            ? '当前：直连（当前 Node 版本不支持运行时切换代理）'
            : '当前：未生效（需 Node 24.14 及以上才能运行时切换代理；设置已保存）';
    }
    if (p.mode === 'system') {
        if (p.active) return '当前：跟随系统代理' + (p.effective ? ' · ' + p.effective : '');
        return '当前：未检测到系统代理，按直连运行';
    }
    if (p.mode === 'manual') {
        if (p.active) return '当前：手动代理' + (p.effective ? ' · ' + p.effective : '');
        return '当前：手动代理未生效' + (p.error ? '（' + p.error + '）' : '');
    }
    return '当前：直连（未使用代理）';
}

/** 网络代理配置节（全局 client.proxy；运行时切换 fetch/http(s) 全局代理，不改系统代理） */
function buildProxySection(st) {
    const p = (st.client && st.client.proxy && typeof st.client.proxy === 'object') ? st.client.proxy : {};
    const mode = ['off', 'system', 'manual'].includes(p.mode) ? p.mode : 'off';
    const url = String(p.url || '');
    const opt = (v, label) => '<option value="' + v + '"' + (mode === v ? ' selected' : '') + '>' + label + '</option>';
    return '<div class="hint">所有账号共用。Denpara 自己的 HTTP 请求（房间快照、发言、更新检查、图床、音乐等）默认直连；网络需要代理时可在这里一键切换，不用改系统代理，也不用设置环境变量。</div>' +
        '<div class="field"><label for="cfgProxyMode">代理模式</label><select id="cfgProxyMode">' +
            opt('off', '直连（不使用代理）') +
            opt('system', '跟随系统代理（自动读取系统代理设置）') +
            opt('manual', '手动指定代理地址') +
        '</select></div>' +
        '<div class="field cfg-proxy-row" id="cfgProxyUrlRow"' + (mode === 'manual' ? '' : ' hidden') + '><label for="cfgProxyUrl">代理地址</label>' +
            '<input type="text" id="cfgProxyUrl" value="' + esc(url) + '" placeholder="http://127.0.0.1:7890" autocomplete="off" spellcheck="false"></div>' +
        '<div class="cfg-mod-actions"><button type="button" id="btnSaveProxy" class="primary">保存代理设置</button><span id="cfgProxyMsg" class="hint" style="align-self:center"></span></div>' +
        '<div class="hint" id="cfgProxyHint">' + esc(proxyStatusText(p)) + '</div>' +
        '<div class="hint">「跟随系统代理」读取 Windows / macOS 的系统代理设置（以及环境变量里的 HTTPS_PROXY / HTTP_PROXY）。带密码的代理地址在面板里以 *** 显示，修改其它项不会丢密码。运行时即时切换需要 Node 24.14 及以上；更老的 Node 保存后会提示升级，升级重启后生效。</div>';
}

/** 网络代理设置绑定：切换「直连 / 跟随系统」立即保存，手动模式填写地址后保存 */
function bindProxyConfig() {
    const sel = $('cfgProxyMode');
    const row = $('cfgProxyUrlRow');
    const input = $('cfgProxyUrl');
    const btn = $('btnSaveProxy');
    const msg = $('cfgProxyMsg');
    const hint = $('cfgProxyHint');
    if (!sel) return;
    const paintRow = () => {
        if (!row) return;
        if (sel.value === 'manual') row.removeAttribute('hidden');
        else row.setAttribute('hidden', '');
    };
    const save = async () => {
        const mode = sel.value;
        const url = input ? String(input.value || '').trim() : '';
        if (mode === 'manual' && !url) {
            if (msg) msg.textContent = '请填写代理地址，例如 http://127.0.0.1:7890';
            toast('请填写代理地址，例如 http://127.0.0.1:7890');
            if (input) { try { input.focus(); } catch { } }
            return;
        }
        if (btn) btn.disabled = true;
        if (msg) msg.textContent = '保存中…';
        const r = await post('/api/client/config', { proxy: { mode, url } });
        if (btn) btn.disabled = false;
        if (!r || !r.ok) {
            const err = (r && r.error) || '保存失败';
            if (msg) msg.textContent = '保存失败：' + err;
            toast('保存代理设置失败：' + err);
            return;
        }
        const p = (r.client && r.client.proxy) || { mode, url };
        if (S.state) S.state.client = { ...(S.state.client || {}), ...(r.client || {}) };
        if (input && p.url !== undefined) input.value = p.url;
        if (msg) msg.textContent = p.active ? '已保存并生效' : (p.supported === false ? '已保存（当前 Node 版本不支持，未生效）' : '已保存');
        if (hint) hint.textContent = proxyStatusText(p);
        if (p.supported === false) toast('已保存；当前 Node 版本不支持运行时切换代理，需 Node 24.14 及以上');
        else if (p.mode === 'system' && !p.active) toast('已保存：未检测到系统代理，当前按直连运行');
        else if (p.error) toast('已保存，但代理未生效：' + p.error);
        else toast('代理设置已保存' + (p.active ? '并生效' : ''));
    };
    sel.onchange = () => {
        paintRow();
        if (msg) msg.textContent = '';
        if (sel.value === 'manual') {
            if (input) { try { input.focus(); } catch { } }
            return;
        }
        // 直连 / 跟随系统：切换即保存，实现一键切换
        save();
    };
    if (btn) btn.onclick = save;
    if (input) input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); save(); }
    });
}

/** 图床配置节（全局 client.imageHost；自建上传接口，2o7 一日图床已在配置里填好示例） */
function buildImageHostSection(st) {
    const cfg = (st.client && st.client.imageHost && typeof st.client.imageHost === 'object') ? st.client.imageHost : {};
    const custom = cfg.custom || {};
    const headerKeys = Object.keys(custom.headers || {});
    // 供应商相关文案只在这里做「展示层」判断；上传逻辑本身完全由配置驱动（见 src/imagehost.js）。
    // 地址由后端 imageHostPublicView 补全，所以这里一定能拿到当前接口地址，不写死任何域名。
    const currentUrl = String(custom.url || '');
    const isDenpara = /\/api\/denpara\/v1\/upload$/i.test(currentUrl);
    const host = (() => { try { return currentUrl ? new URL(currentUrl).host : ''; } catch { return ''; } })();
    const hostLabel = cfg.enabled
        ? (cfg.enabled && host
            ? '已启用 · ' + (isDenpara ? 'Denpara 专用接口（2o7）' : host)
            : '已启用 · 使用默认接口')
        : '未启用';
    return '<div class="hint">所有账号共用。把图片 <b>粘贴</b> 到发言框、<b>拖进来</b>或点 🖼️ 选图，会自动上传并填入 URL 栏。DRRR 一次只能带一张图。</div>' +
        (isDenpara
            ? '<div class="hint">使用 <b>2o7 图床</b>：支持 JPG / PNG / GIF / WebP，单张不超过 10 MB，<b>链接公开，24 小时后自动删除</b>。同一 IP 60 秒内最多上传 5 次。</div>'
            : '<div class="hint">使用自建图床：格式、大小和有效期由图床决定，可在「高级」中修改上传参数。</div>') +
        '<div class="hint">当前状态：<b id="cfgIbState">' + esc(hostLabel) + '</b></div>' +
        '<div class="checks">' +
            chkHtml('cfg-ib-enabled', '启用图床自动上传', cfg.enabled === true, '关闭后不会自动上传图片。') +
            chkHtml('cfg-ib-paste', '粘贴图片时自动上传', cfg.uploadOnPaste !== false, '取消后只能点 🖼️ 选图上传。') +
        '</div>' +
        '<div class="cfg-mod-actions">' +
            '<button type="button" class="primary" data-cfg-save="imagehost">💾 保存图床设置</button> ' +
            '<button type="button" id="btnImageHostTest">🧪 测试上传</button>' +
            '<span id="cfg-ib-test" class="hint" style="margin-left:6px"></span>' +
        '</div>' +
        '<details class="cfg-adv"><summary>高级：换一个上传接口 / 自定义字段</summary>' +
        '<div class="hint">当前接口：<code>' + esc(currentUrl || '未设置') + '</code>。留空则使用默认接口。</div>' +
        '<div class="field"><label>上传接口地址</label>' +
            '<input type="text" id="cfg-ib-url" value="' + esc(custom.url || '') + '" placeholder="https://example.com/upload" spellcheck="false"></div>' +
        '<div class="field row2">' +
            '<div><label>请求方式</label><select id="cfg-ib-method">' +
                optionsHtml([['multipart', 'multipart/form-data'], ['json', 'JSON base64'], ['binary', '原始二进制']], String(custom.method || 'multipart').toLowerCase()) +
            '</select></div>' +
            '<div><label>文件字段名</label><input type="text" id="cfg-ib-file-field" value="' + esc(custom.fileField || 'file') + '" placeholder="file"></div>' +
        '</div>' +
        '<div class="field row2">' +
            '<div><label>大小上限 MB</label><input type="number" id="cfg-ib-max-mb" min="1" max="100" step="1" value="' + esc(String(Math.round((Number(cfg.maxBytes) || 10 * 1024 * 1024) / 1024 / 1024))) + '"></div>' +
            '<div><label>响应取值路径，多个用 | 分隔</label><input type="text" id="cfg-ib-resp-path" value="' + esc(custom.respUrlPath || 'url') + '" placeholder="url 或 data.url 或 $..url"></div>' +
        '</div>' +
        '<div class="field"><label>附加表单字段<br><span class="hint">每行一个 名称=值，$ts 替换为时间戳。默认接口不需要。</span></label>' +
            '<textarea id="cfg-ib-extra" rows="2" placeholder="留空即可">' + esc(Object.entries(custom.extraFields || {}).filter(([k]) => k !== 'directUrl').map(([k, v]) => k + '=' + v).join('\n')) + '</textarea></div>' +
        '<div class="field"><label>请求头<br><span class="hint">每行一个 名称=值，只保存在本机。</span></label>' +
            '<textarea id="cfg-ib-headers" rows="2" placeholder="留空即可">' + esc(headerKeys.map(k => k + '=').join('\n')) + '</textarea></div>' +
        '<div class="field"><label>直链改写模板<br><span class="hint">图床返回的不是图片直链时使用，支持 {url} {hash} {ext} {path}</span></label>' +
            '<input type="text" id="cfg-ib-url-template" value="' + esc((cfg.urlTemplate && cfg.urlTemplate.value) || '') + '" placeholder="https://cdn.example.com/{path}" spellcheck="false"></div>' +
        '<div class="checks">' +
            chkHtml('cfg-ib-allow-private', '允许上传到内网地址', custom.allowPrivate === true, '图床在局域网时再打开。') +
        '</div>' +
        '</details>';
}

/** 读取图床配置节 → 保存 payload */
/**
 * 绑定图床卡片上的「🧪 测试上传」。
 * 保存后立即真实上传一张内置 48×48 PNG（不写缓存），并把结果写到按钮旁。
 * 地址留空时自动用 Denpara 专用接口（免密钥），所以用户只需勾选「启用」。
 */
function bindConfigImageHost() {
    const ibTest = $('btnImageHostTest');
    if (!ibTest) return;
    ibTest.onclick = async () => {
        if (ibTest.disabled) return;
        const out = $('cfg-ib-test');
        const ib = collectImageHostPayload();
        // 地址留空 = 用后端默认专用接口（normalizeImageHostRoot 兜底），不在前端写死
        ib.enabled = true;
        ibTest.disabled = true;
        if (out) out.textContent = '保存并上传测试图…';
        try {
            const save = await imageHostPost('/api/client/config', { imageHost: ib });
            if (!save || !save.ok) { if (out) out.textContent = '保存失败：' + ((save && save.error) || ''); return; }
            await refreshState();
            ImageHostUI.status = null;
            const r = await imageHostPost('/api/imagehost/test', {});
            if (r && r.ok) {
                if (out) out.textContent = '✅ 上传成功：' + r.url;
                toast('图床测试成功', 3200);
                refreshImageHostStatus(true);
            } else if (r && r.backendStale) {
                // 关键区分：这不是图床的问题，是本机面板后端没加载 /api/imagehost/*（旧进程）
                if (out) out.textContent = '❌ ' + r.error;
                toast('请重启客户端', 6000);
            } else {
                if (out) out.textContent = '❌ 失败：' + ((r && r.error) || '未知错误');
            }
        } finally {
            ibTest.disabled = false;
        }
    };
}

function collectImageHostPayload() {
    const val = (id) => { const e = $(id); return e ? e.value : ''; };
    const checked = (id) => { const e = $(id); return !!(e && e.checked); };
    const parseLines = (text) => {
        const out = {};
        for (const line of String(text || '').split(/\r?\n/)) {
            const s = line.trim();
            if (!s) continue;
            const i = s.indexOf('=');
            if (i <= 0) continue;
            const k = s.slice(0, i).trim();
            const v = s.slice(i + 1).trim();
            if (k) out[k] = v;
        }
        return out;
    };
    const extra = parseLines(val('cfg-ib-extra'));
    // 请求头：已存在的键在文本框里只显示「名称=」（不回显值）。
    //   - 值非空 → 设置/覆盖
    //   - 值为空 → 保持原值不变
    //   - 整行被删掉 → 删除该请求头（headersDelete）
    const existingKeys = ((S.state && S.state.client && S.state.client.imageHost && S.state.client.imageHost.custom && S.state.client.imageHost.custom.headers) ? Object.keys(S.state.client.imageHost.custom.headers) : []);
    const headerRows = parseLines(val('cfg-ib-headers'));
    const headers = {};
    const headersDelete = [];
    for (const [k, v] of Object.entries(headerRows)) {
        if (v !== '') headers[k] = v;
    }
    for (const k of existingKeys) {
        const has = Object.prototype.hasOwnProperty.call(headerRows, k);
        if (!has) headersDelete.push(k);
    }
    const maxMb = Number(val('cfg-ib-max-mb'));
    const urlTemplate = val('cfg-ib-url-template').trim();
    return {
        enabled: checked('cfg-ib-enabled'),
        uploadOnPaste: checked('cfg-ib-paste'),
        maxBytes: (Number.isFinite(maxMb) && maxMb > 0 ? maxMb : 10) * 1024 * 1024,
        custom: {
            url: val('cfg-ib-url').trim(),
            method: val('cfg-ib-method') === 'json' ? 'json' : (val('cfg-ib-method') === 'binary' ? 'binary' : 'multipart'),
            fileField: val('cfg-ib-file-field').trim() || 'file',
            respUrlPath: val('cfg-ib-resp-path').trim() || 'url',
            extraFields: extra,
            headers,
            headersDelete,
            allowPrivate: checked('cfg-ib-allow-private')
        },
        urlTemplate: { value: urlTemplate }
    };
}

function renderNickCapsules() {
    const box = $('nickCapsules');
    if (!box) return;
    const inp = $('nickInput');
    box.querySelectorAll('.capsule').forEach(n => n.remove());
    S.nicknames.forEach((name, i) => {
        const c = document.createElement('span');
        c.className = 'capsule';
        const sp = document.createElement('span');
        sp.textContent = name;
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = '×'; b.title = '移除昵称';
        b.onclick = (ev) => { ev.stopPropagation(); S.nicknames.splice(i, 1); renderNickCapsules(); if (inp) inp.focus(); };
        c.append(sp, b);
        box.insertBefore(c, inp);
    });
}
function addNicknames(raw) {
    const parts = String(raw == null ? '' : raw).split(/[,，、\n]/).map(s => s.trim()).filter(Boolean);
    for (const p of parts) {
        if (!S.nicknames.some(n => n.toLowerCase() === p.toLowerCase())) S.nicknames.push(p);
    }
    renderNickCapsules();
}
function bindNickCapsules() {
    renderNickCapsules();
    const box = $('nickCapsules'), inp = $('nickInput');
    if (!box || !inp) return;
    box.addEventListener('click', () => inp.focus());
    inp.addEventListener('keydown', ev => {
        if (ev.key === 'Enter' || ev.key === ',' || ev.key === '，' || ev.key === '、') {
            ev.preventDefault();
            if (inp.value.trim()) { addNicknames(inp.value); inp.value = ''; }
        } else if (ev.key === 'Backspace' && !inp.value && S.nicknames.length) {
            S.nicknames.pop(); renderNickCapsules();
        }
    });
    inp.addEventListener('blur', () => {
        if (inp.value.trim()) { addNicknames(inp.value); inp.value = ''; }
    });
}
async function loadBanlistIntoDrawer(accountId) {
    const session = listsAutoSave.session;
    const revAtStart = listsAutoSave.rev.banlist || 0;
    const r = await apiGet('/api/banlist?account=' + encodeURIComponent(accountId));
    if (cfgDrawerAccountId !== accountId) return;
    if (session !== listsAutoSave.session || (listsAutoSave.rev.banlist || 0) !== revAtStart ||
        listsAutoSave.timers.banlist || listsAutoSave.inFlight.banlist || listsAutoSave.queued.banlist) return;
    const ta = $('cfgBanlist');
    if (!ta) return;
    if (r && r.ok) {
        const lines = [];
        for (const n of (r.names || [])) lines.push(n);
        for (const id of (r.ids || [])) lines.push(id);
        ta.value = lines.join('\n');
        listsAutoSave.lastSavedPayload.banlist = JSON.stringify({ text: ta.value });
    } else {
        ta.placeholder = '读取封禁名单失败：' + ((r && r.error) || '');
    }
}
async function openConfig() {
    if (!S.accountId) return;
    flushPendingListsAutoSaves();
    resetListsAutoSave();
    resetBotAutoSave();
    if (cfgDrawerAccountId !== S.accountId || !S.state || S.state.id !== S.accountId) {
        const st = await apiGet(accountUrl('/api/state'));
        if (!st || !st.id) { toast('读取账号配置失败：' + ((st && st.error) || '账号不存在')); return; }
        onState(st);
    }
    const st = S.state;
    if (!st || st.id !== S.accountId) { toast('读取账号配置失败'); return; }
    const isBot = st.type === 'bot';
    cfgDrawerAccountId = S.accountId;
    S.nicknames = Array.isArray(st.ai && st.ai.nicknames) ? st.ai.nicknames.slice() : [];
    S.aiDraft = Array.isArray(st.ai && st.ai.ais) ? JSON.parse(JSON.stringify(st.ai.ais)) : [];
    aiPresets = [];
    botPresets = [];
    $('drawerTitle').textContent = isBot ? '⚙ 配置 · bot账号' : '⚙ 配置 · 聊天账号';
    const body = $('drawerBody');
    body.innerHTML = buildConfigHtml(st, isBot);
    body.scrollTop = 0;
    bindIconPickers(body);
    bindPollIntervalSecret(body);
    bindProxyConfig();
    $('musicDrawer').classList.remove('open');
    $('drawer').classList.add('open');
    if (isBot) bindNickCapsules();
    if (isBot) bindAiTabs();
    if (isBot) bindAiEditor();
    if (isBot) bindAiPresets();
    if (isBot) loadAiPresetsIntoDrawer(S.accountId);
    if (isBot) bindBotPresets();
    if (isBot) bindCustomEvents();
    if (isBot) loadBotPresetsIntoDrawer(S.accountId);

    // 效果音开关（全局，点击即保存）
    const sfxChk = $('cfg-sound-effects');
    if (sfxChk) sfxChk.onchange = async () => {
        const on = !!sfxChk.checked;
        sfxChk.disabled = true;
        const r = await post('/api/client/config', { soundEffects: on });
        sfxChk.disabled = false;
        if (!r || !r.ok) {
            sfxChk.checked = !on;
            toast('保存音效开关失败：' + ((r && r.error) || ''));
            return;
        }
        if (S.state) S.state.client = { ...(S.state.client || {}), ...(r.client || {}), soundEffects: on };
        toast(on ? '已开启消息效果音' : '已关闭消息效果音');
        if (on) playSfx('bubble', 1);
    };
    const sfxTest = $('btnTestSfx');
    if (sfxTest) sfxTest.onclick = () => playSfx('bubble', 1, true);
    const muteKnockChk = $('cfg-sound-mute-knock');
    if (muteKnockChk) muteKnockChk.onchange = async () => {
        const on = !!muteKnockChk.checked;
        muteKnockChk.disabled = true;
        const r = await post('/api/client/config', { muteKnockSound: on });
        muteKnockChk.disabled = false;
        if (!r || !r.ok) {
            muteKnockChk.checked = !on;
            toast('保存敲门声音效设置失败：' + ((r && r.error) || ''));
            return;
        }
        if (S.state) S.state.client = { ...(S.state.client || {}), ...(r.client || {}), muteKnockSound: on };
        toast(on ? '已开启静音敲门声' : '已关闭静音敲门声，恢复播放敲门声');
    };
    const mentionSoundChk = $('cfg-sound-mention');
    if (mentionSoundChk) mentionSoundChk.onchange = async () => {
        const on = !!mentionSoundChk.checked;
        mentionSoundChk.disabled = true;
        const r = await post('/api/client/config', { mentionSound: on });
        mentionSoundChk.disabled = false;
        if (!r || !r.ok) {
            mentionSoundChk.checked = !on;
            toast('保存 @ / 私聊提示音开关失败：' + ((r && r.error) || ''));
            return;
        }
        if (S.state) S.state.client = { ...(S.state.client || {}), ...(r.client || {}), mentionSound: on };
        toast(on ? '已开启被 @ / 私聊专属提示音' : '已关闭被 @ / 私聊专属提示音，恢复普通消息音');
        if (on && soundFxEnabled()) playSfx('mention', 1, true);
    };
    const chatQuoteChk = $('cfg-chat-quote');
    if (chatQuoteChk) chatQuoteChk.onchange = async () => {
        const on = !!chatQuoteChk.checked;
        chatQuoteChk.disabled = true;
        const r = await post('/api/client/config', { chatQuote: on });
        chatQuoteChk.disabled = false;
        if (!r || !r.ok) {
            chatQuoteChk.checked = !on;
            toast('保存聊天引用开关失败：' + ((r && r.error) || ''));
            return;
        }
        if (S.state) S.state.client = { ...(S.state.client || {}), ...(r.client || {}), chatQuote: on };
        toast(on ? '已开启聊天引用' : '已关闭聊天引用');
    };
    const useDenparaAvatarChk = $('cfg-use-denpara-avatar');
    if (useDenparaAvatarChk) useDenparaAvatarChk.onchange = async () => {
        const on = !!useDenparaAvatarChk.checked;
        useDenparaAvatarChk.disabled = true;
        const r = await post('/api/client/config', { useDenparaAvatar: on });
        useDenparaAvatarChk.disabled = false;
        if (!r || !r.ok) {
            useDenparaAvatarChk.checked = !on;
            toast('保存头像显示设置失败：' + ((r && r.error) || ''));
            return;
        }
        if (S.state) S.state.client = { ...(S.state.client || {}), ...(r.client || {}), useDenparaAvatar: on };
        renderAccounts();
        recolorChatNames();
        toast(on ? '已切换为 Denpara 头像' : '已切换为 DRRR 原生头像');
    };

    // 图床「测试上传」：用内置 48×48 PNG 真实上传一次（先保存当前表单再测）
    bindConfigImageHost();

    // 模块折叠（点击模块名展开/收起）
    body.querySelectorAll('.cfg-mod-head').forEach(h => {
        h.onclick = () => {
            const mod = h.closest('.cfg-mod');
            if (mod) mod.classList.toggle('open');
        };
    });

    // 功能条：点击名称展开编辑内容，点击右侧亮灯切换开关（立即保存）
    body.querySelectorAll('.feat-name').forEach(n => {
        n.onclick = (ev) => {
            ev.stopPropagation();
            const bar = n.closest('.feat-bar');
            if (bar) bar.classList.toggle('open');
        };
    });
    body.querySelectorAll('.feat-light').forEach(lt => {
        lt.onclick = (ev) => {
            ev.stopPropagation();
            const key = lt.getAttribute('data-feat-toggle');
            const on = !lt.classList.contains('on');
            lt.classList.toggle('on', on);
            saveFeatureToggle(key, on, lt);
        };
    });

    // 各模块的保存按钮
    body.querySelectorAll('[data-cfg-save]').forEach(b => {
        b.onclick = () => saveConfigModule(b.getAttribute('data-cfg-save'), st, isBot);
    });
    if (isBot) {
        const botMod = body.querySelector('.cfg-mod[data-cfg-mod="bot"]');
        if (botMod) bindBotAutoSave(botMod);
    }
    const listsMod = body.querySelector('.cfg-mod[data-cfg-mod="lists"]');
    if (listsMod) bindListsAutoSave(listsMod, isBot);
    if (listsMod) bindMembersSection(listsMod, isBot);

    $('cfgRelogin').onclick = async () => {
        if (!(await uiConfirm('确定让当前账号重新登录并回房？', { title: '重新登录', okText: '重新登录' }))) return;
        const r = await post('/api/ai', { action: 'relogin', accountId: S.accountId });
        if (!r.ok) toast('重新登录失败：' + (r.error || '')); else toast('已触发重新登录');
    };
    $('cfgCloseBtn').onclick = () => {
        $('drawer').classList.remove('open');
        flushPendingListsAutoSaves();
        flushPendingBotAutoSaves();
        aiPresets = [];
        botPresets = [];
    };
    bindUpdateControls();
    loadBanlistIntoDrawer(S.accountId);
}

const BOT_SECTION_LABELS = {
    guard: '脏话安保',
    schedule: '定时播报',
    commands: '触发词与回复',
    events: '自定义事件'
};

const BOT_SECTION_KEYS = Object.keys(BOT_SECTION_LABELS);
const BOT_AUTOSAVE_DELAY_MS = 700;
const botAutoSave = {
    session: 0,
    accountId: null,
    timers: Object.create(null),
    inFlight: Object.create(null),
    queued: Object.create(null),
    errors: Object.create(null),
    errorSeq: Object.create(null),
    rev: Object.create(null),
    lastSavedPayload: Object.create(null),
    lastSavedAt: 0,
    seq: 0
};

/** 读取并校验某个 Bot 大项的当前表单，返回只含该大项的 ai 局部对象 */
function readBotSectionPayload(scope) {
    const val = (id) => { const e = $(id); return e ? e.value : ''; };
    const checked = (id) => { const e = $(id); return !!(e && e.checked); };
    if (scope === 'guard') {
        return { bannedWords: val('cfg-banned'), toggles: { guard: checked('cfg-bot-guard') } };
    }
    if (scope === 'schedule') return readScheduleFieldsPayload();
    if (scope === 'commands') {
        return {
            commandAliases: readCommandAliasesPayload(),
            commandReplies: readCommandRepliesPayload(),
            commandFailureReplies: readCommandFailureRepliesPayload()
        };
    }
    if (scope === 'events') return { customEvents: collectCustomEventsFromForm() };
    throw new Error('未知的 Bot 配置项');
}

/** 停止待执行的自动保存定时器，并让旧会话的请求结果失效（关闭/重开配置时调用） */
function resetBotAutoSave() {
    botAutoSave.session++;
    botAutoSave.accountId = null;
    for (const scope of BOT_SECTION_KEYS) {
        const t = botAutoSave.timers[scope];
        if (t) clearTimeout(t);
    }
    botAutoSave.timers = Object.create(null);
    botAutoSave.inFlight = Object.create(null);
    botAutoSave.queued = Object.create(null);
    botAutoSave.errors = Object.create(null);
    botAutoSave.errorSeq = Object.create(null);
    botAutoSave.rev = Object.create(null);
    botAutoSave.lastSavedPayload = Object.create(null);
    botAutoSave.lastSavedAt = 0;
    botAutoSave.seq = 0;
}

/** 根据各自动保存项的状态刷新顶部提示（错误优先，其次保存中/等待中/已保存） */
function renderBotAutoSaveStatus() {
    const el = $('botAutosaveState');
    if (!el) return;
    let kind = 'idle';
    let text = '修改任意一项后会自动保存';
    let errScope = '';
    let errSeq = -1;
    for (const scope of BOT_SECTION_KEYS) {
        if (botAutoSave.errors[scope] && (botAutoSave.errorSeq[scope] || 0) > errSeq) {
            errSeq = botAutoSave.errorSeq[scope] || 0;
            errScope = scope;
        }
    }
    if (errScope) {
        kind = 'error';
        text = '未保存（' + BOT_SECTION_LABELS[errScope] + '）：' + botAutoSave.errors[errScope];
    } else if (BOT_SECTION_KEYS.some(s => botAutoSave.inFlight[s])) {
        kind = 'saving';
        text = '正在自动保存…';
    } else if (BOT_SECTION_KEYS.some(s => botAutoSave.timers[s])) {
        kind = 'pending';
        text = '等待自动保存…';
    } else if (botAutoSave.lastSavedAt) {
        kind = 'saved';
        text = '已自动保存 ' + new Date(botAutoSave.lastSavedAt).toLocaleTimeString('zh-CN', { hour12: false });
    }
    el.textContent = text;
    el.setAttribute('data-state', kind);
    const bar = el.closest ? el.closest('.bot-autosave-bar') : null;
    if (bar) bar.setAttribute('data-state', kind);
}

/** 登记一次编辑：重置该大项的防抖计时器，延迟后只保存该大项 */
function scheduleBotAutoSave(scope, delayMs) {
    if (!BOT_SECTION_LABELS[scope]) return;
    const timers = botAutoSave.timers;
    if (timers[scope]) clearTimeout(timers[scope]);
    delete botAutoSave.errors[scope];
    botAutoSave.rev[scope] = (botAutoSave.rev[scope] || 0) + 1;
    const wait = delayMs === undefined ? BOT_AUTOSAVE_DELAY_MS : Math.max(0, Number(delayMs) || 0);
    const session = botAutoSave.session;
    timers[scope] = setTimeout(() => {
        timers[scope] = null;
        if (session !== botAutoSave.session) return;
        flushBotAutoSave(scope, session);
    }, wait);
    renderBotAutoSaveStatus();
}

/** 真正提交一个大项的自动保存；保存期间的新编辑会被保留并在响应后继续保存 */
async function flushBotAutoSave(scope, session) {
    if (session !== botAutoSave.session || !BOT_SECTION_LABELS[scope]) return;
    if (botAutoSave.inFlight[scope]) { botAutoSave.queued[scope] = true; return; }
    let ai;
    try {
        ai = readBotSectionPayload(scope);
    } catch (e) {
        botAutoSave.errors[scope] = (e && e.message) || String(e);
        botAutoSave.errorSeq[scope] = ++botAutoSave.seq;
        renderBotAutoSaveStatus();
        return;
    }
    const serialized = JSON.stringify(ai);
    if (botAutoSave.lastSavedPayload[scope] === serialized) {
        delete botAutoSave.errors[scope];
        renderBotAutoSaveStatus();
        return;
    }
    botAutoSave.inFlight[scope] = true;
    botAutoSave.queued[scope] = false;
    delete botAutoSave.errors[scope];
    const revAtStart = botAutoSave.rev[scope] || 0;
    const accountId = botAutoSave.accountId || S.accountId;
    renderBotAutoSaveStatus();
    let r;
    try {
        r = await post('/api/ai', { action: 'save', accountId, payload: { ai } });
    } catch (e) {
        r = { ok: false, error: (e && e.message) || String(e) };
    }
    if (session !== botAutoSave.session || S.accountId !== accountId) return;
    botAutoSave.inFlight[scope] = false;
    if (!r || !r.ok) {
        botAutoSave.errors[scope] = (r && r.error) || '未知错误';
        botAutoSave.errorSeq[scope] = ++botAutoSave.seq;
        if (botAutoSave.queued[scope]) {
            botAutoSave.queued[scope] = false;
            scheduleBotAutoSave(scope);
        } else {
            renderBotAutoSaveStatus();
        }
        return;
    }
    delete botAutoSave.errors[scope];
    botAutoSave.lastSavedPayload[scope] = serialized;
    botAutoSave.lastSavedAt = Date.now();
    const newerDraft = (botAutoSave.rev[scope] || 0) !== revAtStart || !!botAutoSave.timers[scope] || !!botAutoSave.queued[scope];
    syncBotSectionAfterSave(scope, ai, !newerDraft);
    if (botAutoSave.queued[scope]) {
        botAutoSave.queued[scope] = false;
        scheduleBotAutoSave(scope, 0);
    } else {
        renderBotAutoSaveStatus();
    }
    await loadAccounts();
    if (session === botAutoSave.session && S.accountId === accountId) {
        setTimeout(() => { if (session === botAutoSave.session) refreshState(); }, 500);
    }
}

/** 在 Bot 配置模块上绑定输入/选择/自定义事件增删的自动保存委托监听 */
function bindBotAutoSave(root) {
    resetBotAutoSave();
    botAutoSave.accountId = S.accountId;
    for (const scope of BOT_SECTION_KEYS) {
        try { botAutoSave.lastSavedPayload[scope] = JSON.stringify(readBotSectionPayload(scope)); } catch { /* 初始表单不合法时暂不设基线 */ }
    }
    renderBotAutoSaveStatus();
    if (!root) return;
    const scopeFromTarget = (target) => {
        if (!target || !target.closest) return '';
        const sec = target.closest('[data-bot-section]');
        if (!sec || (root.contains && !root.contains(sec))) return '';
        const key = sec.getAttribute('data-bot-section');
        if (key === 'guard') return 'guard';
        if (key === 'schedule') return 'schedule';
        if (key === 'commands') return 'commands';
        if (key === 'custom-events') return 'events';
        return '';
    };
    const onEdit = (ev) => {
        const scope = scopeFromTarget(ev.target);
        if (scope) scheduleBotAutoSave(scope);
    };
    root.addEventListener('input', onEdit);
    root.addEventListener('change', onEdit);
    root.addEventListener('click', (ev) => {
        const t = ev.target;
        if (!t || !t.closest) return;
        if (t.closest('#btnAddBotEventRule') || t.closest('[data-bot-event-delete]')) scheduleBotAutoSave('events');
    });
}

/** 关闭配置/切换账号前，把还在防抖等待中的修改立即提交，避免刚输入就关闭而丢改动 */
function flushPendingBotAutoSaves() {
    const timers = botAutoSave.timers;
    const session = botAutoSave.session;
    for (const scope of BOT_SECTION_KEYS) {
        if (!timers[scope]) continue;
        clearTimeout(timers[scope]);
        timers[scope] = null;
        flushBotAutoSave(scope, session);
    }
}

/** 分项自动保存成功后：更新内存状态；仅在当前没有更新草稿时回填本项规范化后的控件值 */
function syncBotSectionAfterSave(scope, ai, refill) {
    // 用户还在该大项里输入时不回写输入框，避免防抖保存打断光标/删掉刚输入的换行；
    // 服务端已经保存的是规范化值，重新打开配置时会按 S.state.ai 回填。
    let activeInScope = false;
    if (document.activeElement && document.querySelector) {
        const secKey = scope === 'events' ? 'custom-events' : scope;
        const sec = document.querySelector('[data-bot-section="' + secKey + '"]');
        activeInScope = !!(sec && sec.contains && sec.contains(document.activeElement));
    }
    const shouldRefill = refill !== false && !activeInScope;
    const stateAi = S.state && S.state.ai;
    if (scope === 'guard') {
        if (stateAi) {
            stateAi.bannedWords = String(ai.bannedWords || '');
            stateAi.toggles = { ...(stateAi.toggles || {}), guard: !!(ai.toggles && ai.toggles.guard) };
        }
        return;
    }
    if (scope === 'schedule') {
        const hourly = !!(ai.toggles && ai.toggles.hourly);
        const jitter = Math.max(0, Math.min(10080, Number(ai.hourlyJitterMin) || 0));
        const messages = Array.isArray(ai.hourlyMessages) ? ai.hourlyMessages.slice() : [];
        const hourlyStyle = normalizeScheduleStyle(ai.hourlyStyle, false);
        if (stateAi) {
            stateAi.toggles = { ...(stateAi.toggles || {}), hourly };
            stateAi.hourlyMode = ai.hourlyMode === 'interval' ? 'interval' : 'fixed';
            stateAi.hourlyStyle = hourlyStyle;
            stateAi.hourlyIntervalMin = ai.hourlyIntervalMin;
            stateAi.hourlyJitterMin = jitter;
            stateAi.hourlyMessages = messages;
        }
        if (shouldRefill) {
            const enabledEl = $('cfg-schedule-enabled');
            if (enabledEl) enabledEl.checked = hourly;
            const modeEl = $('cfg-schedule-mode');
            if (modeEl) modeEl.value = ai.hourlyMode === 'interval' ? 'interval' : 'fixed';
            const styleEl = $('cfg-schedule-style');
            if (styleEl) styleEl.value = hourlyStyle;
            const intervalEl = $('cfg-hourly-min');
            if (intervalEl && ai.hourlyIntervalMin !== undefined) intervalEl.value = String(ai.hourlyIntervalMin);
            const jitterEl = $('cfg-schedule-jitter');
            if (jitterEl) jitterEl.value = String(jitter);
            const msgEl = $('cfg-schedule-messages');
            if (msgEl) msgEl.value = messages.join('\n');
        }
        return;
    }
    if (scope === 'commands') {
        const lib = window.BotCommands;
        const normalized = ai.commandAliases || {};
        const normalizedReplies = ai.commandReplies || {};
        const normalizedFailureReplies = ai.commandFailureReplies || {};
        if (shouldRefill && lib && Array.isArray(lib.COMMANDS)) {
            for (const cmd of lib.COMMANDS) {
                const el = $('bot-cmd-' + cmd.id);
                if (el) el.value = (normalized[cmd.id] || []).join(', ');
                const rel = $('bot-reply-' + cmd.id);
                if (rel) rel.value = typeof normalizedReplies[cmd.id] === 'string' ? normalizedReplies[cmd.id] : '';
                const fOn = $('bot-failure-on-' + cmd.id);
                if (fOn) fOn.checked = !!(normalizedFailureReplies[cmd.id] && normalizedFailureReplies[cmd.id].enabled === true);
                const fEl = $('bot-failure-' + cmd.id);
                if (fEl) fEl.value = normalizedFailureReplies[cmd.id] && typeof normalizedFailureReplies[cmd.id].text === 'string' ? normalizedFailureReplies[cmd.id].text : '';
            }
        }
        if (stateAi) {
            stateAi.commandAliases = JSON.parse(JSON.stringify(normalized));
            stateAi.commandReplies = JSON.parse(JSON.stringify(normalizedReplies));
            stateAi.commandFailureReplies = JSON.parse(JSON.stringify(normalizedFailureReplies));
        }
        return;
    }
    if (scope === 'events') {
        const normalizedEvents = ai.customEvents || { enabled: false, rules: [] };
        if (shouldRefill) {
            const evChk = $('cfg-bot-events-enabled');
            if (evChk) evChk.checked = normalizedEvents.enabled === true;
            // 不重渲染规则列表：自动保存不应把正在编辑的规则折叠起来
        }
        if (stateAi) stateAi.customEvents = JSON.parse(JSON.stringify(normalizedEvents));
    }
}

async function saveFeatureToggle(key, on, el) {
    let payload;
    if (key === 'enabled') payload = { ai: { enabled: on } };
    else if (key === 'autoSend') payload = { ai: { autoSend: on } };
    else if (key === 'meMode') payload = { ai: { meMode: on } };
    else payload = { ai: { toggles: { [key]: on } } };
    const r = await post('/api/ai', { action: 'save', accountId: S.accountId, payload });
    if (!r.ok) {
        if (el) el.classList.toggle('on', !on);   // 回滚
        toast('保存失败：' + (r.error || ''));
        return false;
    }
    if (S.state && S.state.ai) {
        if (key === 'enabled' || key === 'autoSend' || key === 'meMode') S.state.ai[key] = !!on;
        else {
            S.state.ai.toggles = S.state.ai.toggles || {};
            S.state.ai.toggles[key] = !!on;
        }
    }
    toast(on ? '已开启' : '已关闭');
    return true;
}

async function saveConfigModule(module, st, isBot) {
    const val = (id) => { const e = $(id); return e ? e.value : ''; };
    const checked = (id) => { const e = $(id); return !!(e && e.checked); };
    // 同一模块的保存按钮统一进入忙碌态并恢复各自原文案
    const btns = Array.from(document.querySelectorAll('[data-cfg-save="' + module + '"]'));
    const origs = btns.map(b => b.textContent);
    const setBusy = (busy) => {
        btns.forEach((b, i) => { b.disabled = busy; b.textContent = busy ? '保存中…' : origs[i]; });
    };

    let payload;
    if (module === 'account') {
        const name = val('cfg-name').trim();
        if (name.length > 10) { toast('用户名不能超过 10 个字符'); return; }
        payload = {
            account: { name, icon: val('cfg-icon'), device: val('cfg-device'), language: val('cfg-language'), tripcode: val('cfg-tripcode') },
            room: { id: val('cfg-room-id').trim(), name: val('cfg-room-name').trim(), autoJoinFirstRoom: checked('cfg-auto-first'), autoRejoin: checked('cfg-auto-rejoin') }
        };
        if (isBot) payload.ai = { nicknames: S.nicknames.slice() };
    } else if (module === 'ai') {
        let list, rules, behavior;
        try { list = validateAiListForSave(collectAiCards()); } catch (e) { toast(e.message); return; }
        try { rules = readRulesPayload(); } catch (e) { toast(e.message); return; }
        try { behavior = readAiBehaviorPayload(); } catch (e) { toast(e.message); return; }
        S.aiDraft = JSON.parse(JSON.stringify(list));
        payload = { ai: { ais: list, persona: val('cfg-persona'), ...rules, ...behavior } };
    } else if (module === 'schedule') {
        try {
            payload = { ai: readScheduleFieldsPayload() };
        } catch (e) {
            toast(e.message);
            return;
        }
    } else if (module === 'imagehost') {
        const ib = collectImageHostPayload();
        setBusy(true);
        try {
            const r = await post('/api/client/config', { imageHost: ib });
            if (!r || !r.ok) { toast('图床设置保存失败：' + ((r && r.error) || '')); return; }
            // 读回服务端规范化后的配置（地址兜底为专用接口），再回填状态与表单
            await refreshState();
            ImageHostUI.status = null;
            await refreshImageHostStatus(true);
            const sb = buildImageHostSection(st || {});
            const box = document.querySelector('[data-cfg-section="imagehost"]');
            if (box) {
                box.innerHTML = sb;
                // 局部重绘会替换保存按钮，补回点击绑定（仍使用同一保存入口）
                const saveBtn = box.querySelector('[data-cfg-save="imagehost"]');
                if (saveBtn) saveBtn.onclick = () => saveConfigModule('imagehost', st, isBot);
            }
            bindConfigImageHost();
            toast(ib.enabled ? '图床设置已保存' : '图床已关闭');
        } finally {
            setBusy(false);
        }
        return;
    } else {
        return;
    }

    setBusy(true);
    try {
        const r = await post('/api/ai', { action: 'save', accountId: S.accountId, payload });
        if (!r.ok) { toast('保存失败：' + (r.error || '')); return; }
        toast(r.relogin ? '已保存；登录信息有变更，正在重新登录…' : '已保存');
        await loadAccounts();
        setTimeout(refreshState, 500);
    } finally {
        setBusy(false);
    }
}

// ============================================================
// 音乐抽屉（搜索 / 点播 / FM / 配置）
// ============================================================
function musicAuthProviderLabel(provider) {
    return provider === 'netease' ? '网易云音乐' : 'QQ 音乐';
}
function renderMusicAuthFromState(mu) {
    const p = (mu && mu.provider) || {};
    const ne = $('m-auth-netease-state');
    const qq = $('m-auth-qq-state');
    if (ne) {
        ne.textContent = p.neteaseLoggedIn ? '已登录' : '未登录';
        ne.classList.toggle('on', !!p.neteaseLoggedIn);
    }
    if (qq) {
        qq.textContent = p.qqLoggedIn ? '已登录' : '未登录';
        qq.classList.toggle('on', !!p.qqLoggedIn);
    }
    const wait = S.musicAuthWait;
    if (!wait) return;
    const clickedAccountChanged = String(wait.accountId) !== String(S.accountId);
    const loginSeq = wait.provider === 'netease' ? Number(p.neteaseLoginSeq) || 0 : Number(p.qqLoginSeq) || 0;
    const loggedIn = wait.provider === 'netease'
        ? (!!p.neteaseLoggedIn && loginSeq > (wait.baseSeq || 0))
        : (!!p.qqLoggedIn && loginSeq > (wait.baseSeq || 0));
    if (!loggedIn && !clickedAccountChanged) return;
    S.musicAuthWait = null;
    if (wait.timer) clearTimeout(wait.timer);
    if (!$('modalMask') || !$('modalMask').classList.contains('open')) return;
    const currentBody = $('mBody');
    if (!currentBody || currentBody.dataset.musicAuth !== wait.token) return;
    if (loggedIn) {
        closeModal();
        toast(musicAuthProviderLabel(wait.provider) + '登录成功');
    } else {
        closeModal();
    }
}
async function startMusicAuth(provider, channel, btn) {
    if (!S.accountId) { toast('还没有选择账号'); return; }
    const name = musicAuthProviderLabel(provider);
    const authButtons = Array.from(document.querySelectorAll('.music-auth-btn'));
    const oldLabel = btn ? btn.textContent : '';
    authButtons.forEach(b => { b.disabled = true; });
    if (btn) btn.textContent = '获取二维码…';
    try {
        const r = await post('/api/music/auth', {
            accountId: S.accountId, provider, action: 'start',
            ...(channel ? { channel } : {})
        });
        if (!r || !r.ok) {
            toast((r && r.error) || '获取登录二维码失败');
            return;
        }
        if (r.loggedIn) {
            toast(name + '登录成功');
            refreshState();
            return;
        }
        const currentMu = (S.state && S.state.id === S.accountId && S.state.music) || {};
        const currentProvider = currentMu.provider || {};
        if (!r.qrDataUrl) {
            toast(name + '没有返回登录二维码');
            return;
        }
        const token = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
        const box = document.createElement('div');
        box.className = 'music-qr-box';
        box.dataset.musicAuth = token;
        const img = document.createElement('img');
        img.alt = name + '登录二维码';
        img.src = r.qrDataUrl;
        const hint = document.createElement('div');
        hint.className = 'hint';
        hint.textContent = provider === 'netease'
            ? '请使用网易云音乐 App 扫码登录。登录成功后此窗口会自动关闭。'
            : (channel === 'wechat' ? '请使用微信扫码登录 QQ 音乐。登录成功后此窗口会自动关闭。' : '请使用手机 QQ 扫码登录 QQ 音乐。登录成功后此窗口会自动关闭。');
        const tip = document.createElement('div');
        tip.className = 'hint';
        tip.textContent = '二维码只用于本次登录；凭据仅保存在本机该账号的数据目录。';
        box.append(img, hint, tip);
        openFormModal('扫码登录 · ' + name, box);
        $('mBody').dataset.musicAuth = token;
        const wait = {
            accountId: S.accountId, provider, channel: channel || '', token, timer: null,
            baseSeq: Number(provider === 'netease' ? currentProvider.neteaseLoginSeq : currentProvider.qqLoginSeq) || 0
        };
        S.musicAuthWait = wait;
        S.modalCleanup = () => {
            if (S.musicAuthWait === wait) {
                if (wait.timer) clearTimeout(wait.timer);
                S.musicAuthWait = null;
            }
        };
        wait.timer = setTimeout(() => {
            if (S.musicAuthWait !== wait) return;
            S.musicAuthWait = null;
            const b = $('mBody');
            if (b && b.dataset.musicAuth === token) closeModal();
            toast('二维码已超时，请重新获取');
        }, 120000);
        renderMusicAuthFromState(currentMu);
    } catch (e) {
        toast('获取登录二维码失败：' + (e && e.message ? e.message : String(e)));
    } finally {
        authButtons.forEach(b => { b.disabled = false; });
        if (btn) btn.textContent = oldLabel;
    }
}
function musicQueueSourceLabel(src) {
    const s = String(src || '').toLowerCase();
    if (s === 'netease') return '网易云';
    if (s === 'qqmusic' || s === 'qq' || s === 'tencent') return 'QQ 音乐';
    if (s === 'direct') return '直链';
    return '';
}
function renderMusicQueueCurrentFromState() {
    const mu = (S.state && S.state.music) || {};
    const curBox = $('musicQueueCurrent');
    if (!curBox) return;
    curBox.innerHTML = '';
    const info = npInfo(mu.np || (S.state && S.state.room && S.state.room.np));
    const ico = document.createElement('span');
    ico.className = 'qico';
    ico.textContent = info ? '♪' : '·';
    const infoBox = document.createElement('div');
    infoBox.className = 'qinfo';
    const title = document.createElement('div');
    title.className = 'qtitle';
    const meta = document.createElement('div');
    meta.className = 'qmeta';
    if (info) {
        const ended = npEnded(info, $('npAudio'));
        title.textContent = info.title || '未知歌曲';
        meta.textContent = ended ? '已结束' : (info.url ? '正在播放' : '暂无可用播放地址');
    } else {
        title.textContent = '当前没有播放';
        meta.textContent = '在搜索页点播或发送 /点播 歌名，加入官方队列';
    }
    title.title = title.textContent;
    infoBox.append(title, meta);
    curBox.append(ico, infoBox);
}
function renderMusicQueueFromState() {
    const mu = (S.state && S.state.music) || {};
    const q = mu.queue && typeof mu.queue === 'object' ? mu.queue : {};
    const items = Array.isArray(q.items) ? q.items : [];
    const unknown = Math.max(0, Number(q.unknownCount) || 0);
    const countEl = $('musicQueueTabCount');
    if (countEl) countEl.textContent = (items.length + unknown) > 0 ? String(items.length + unknown) : '';
    renderMusicQueueCurrentFromState();
    const list = $('musicQueueList');
    if (!list) return;
    list.innerHTML = '';
    if (!items.length && !unknown) {
        const empty = document.createElement('div');
        empty.className = 'music-queue-empty';
        empty.textContent = '待播队列为空';
        list.appendChild(empty);
        return;
    }
    items.forEach((it, idx) => {
        const row = document.createElement('div');
        row.className = 'music-queue-row';
        const num = document.createElement('span');
        num.className = 'music-queue-idx';
        num.textContent = String(idx + 1);
        row.appendChild(num);
        const box = document.createElement('div');
        box.className = 'music-queue-info';
        const name = document.createElement('div');
        name.className = 'music-queue-name';
        name.textContent = it.name || '未知歌曲';
        name.title = name.textContent;
        const meta = document.createElement('div');
        meta.className = 'music-queue-meta';
        const bits = [];
        if (it.artist && !String(it.name || '').includes(it.artist)) bits.push(it.artist);
        const src = musicQueueSourceLabel(it.source);
        if (src) bits.push(src);
        if (it.addedBy) bits.push('由 ' + it.addedBy + ' 加入');
        meta.textContent = bits.join(' · ') || '房间队列';
        meta.title = meta.textContent;
        box.append(name, meta);
        row.appendChild(box);
        const origin = String(it.origin || 'external');
        const tag = document.createElement('span');
        if (origin === 'fm') {
            tag.className = 'music-queue-tag fm';
            tag.textContent = it.fmStopped ? 'FM 已停' : 'FM';
            tag.title = it.fmStopped ? 'FM 已停止；这首歌仍在官方队列中' : 'FM 漫游在空档加入';
        } else if (origin === 'external') {
            tag.className = 'music-queue-tag ext';
            tag.textContent = '外部';
            tag.title = '由其他客户端或本机加入前进入队列；顺序以官方服务器为准';
        } else {
            tag.className = 'music-queue-tag';
            tag.textContent = '点播';
            tag.title = '由点歌指令或面板点播加入';
        }
        row.appendChild(tag);
        list.appendChild(row);
    });
    if (unknown > 0) {
        const row = document.createElement('div');
        row.className = 'music-queue-row';
        const num = document.createElement('span');
        num.className = 'music-queue-idx';
        num.textContent = '…';
        row.appendChild(num);
        const box = document.createElement('div');
        box.className = 'music-queue-info';
        const name = document.createElement('div');
        name.className = 'music-queue-name';
        name.textContent = '另有 ' + unknown + ' 首未记录';
        const meta = document.createElement('div');
        meta.className = 'music-queue-meta';
        meta.textContent = '来自其他客户端或本机加入前，歌名无法从官方事件还原';
        box.append(name, meta);
        row.appendChild(box);
        const tag = document.createElement('span');
        tag.className = 'music-queue-tag ext';
        tag.textContent = '未知';
        row.appendChild(tag);
        list.appendChild(row);
    }
}
function renderMusicDrawerFromState() {
    const st = S.state;
    const auto = $('m-autoplay'), direct = $('m-direct'), fmRoamChk = $('m-fm-roam'), fmBtn = $('btnFm'), box = $('npBox');
    if (!st) return;
    const mu = st.music || {};
    const syncChk = $('m-sync-listen');
    if (syncChk && document.activeElement !== syncChk) {
        syncChk.checked = !(st.client && st.client.syncListen === false);
    }
    if (auto && document.activeElement !== auto) auto.checked = mu.autoPlay !== false;
    if (direct && document.activeElement !== direct) direct.checked = mu.directMode !== false;
    const fmRoam = mu.fmRoam === true;
    S.fmRoamEnabled = fmRoam;
    if (fmRoamChk && document.activeElement !== fmRoamChk) fmRoamChk.checked = fmRoam;
    const fmOn = fmRoam && !!(mu.fm && mu.fm.enabled);
    S.fmEnabled = fmOn;
    if (fmBtn) {
        fmBtn.classList.toggle('on', fmOn);
        fmBtn.classList.toggle('off', !fmOn);
        fmBtn.textContent = '📻 FM漫游';
        fmBtn.disabled = !fmRoam;
        fmBtn.title = !fmRoam
            ? 'FM 漫游总开关未开启（请先勾选上方「FM 漫游总开关」）'
            : (fmOn ? 'FM 漫游已开启（点击结束）' : 'FM 漫游未开启（点击开启）');
    }
    if (box) {
        // 锁定期间这里显示锁定房间的音轨/等待状态；其他房间的 np 仍加载，但只在同步听栏作“未播放”提示。
        box.textContent = npMusicBoxText();
    }
    renderMusicAuthFromState(mu);
    renderMusicLibrary();
    renderMusicQueueFromState();
}
// 收藏/历史身份键：只按「歌名+歌手」比较（与后端 src/music-library.js 的 librarySongKey 保持一致），
// 这样搜索结果（带网易/QQ id）与从房间 np 记录的历史（旧 direct 行）能互相识别收藏星标；
// 仅统一全/半角、大小写、多余空白，保留 (Live) 等括号版本信息。
function musicLibNormText(v) {
    return String(v == null ? '' : v).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}
function musicKeyOf(song) {
    if (!song) return '';
    const name = musicLibNormText(song.name != null ? song.name : (song.song != null ? song.song : song.title));
    if (!name) return '';
    return name + '\u0001' + musicLibNormText(song.artist);
}
function isMusicFav(song) {
    const favs = (S.state && S.state.music && S.state.music.favorites) || [];
    const key = musicKeyOf(song);
    return !!key && favs.some(x => musicKeyOf(x) === key);
}
function appendLibrarySongRow(box, song, showTime) {
    const row = document.createElement('div');
    row.className = 'songrow';
    const info = document.createElement('div');
    info.className = 'sinfo';
    const nm = document.createElement('div');
    nm.className = 'sname';
    nm.textContent = song.name || '未知歌曲';
    nm.title = nm.textContent;
    const meta = document.createElement('div');
    meta.className = 'smeta';
    const bits = [];
    if (song.artist) bits.push(song.artist);
    if (showTime && song.at) bits.push(new Date(Number(song.at)).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }));
    meta.textContent = bits.join(' · ') || '未知歌手';
    info.append(nm, meta);
    row.appendChild(info);
    const star = document.createElement('button');
    star.type = 'button';
    star.className = 'music-star' + (isMusicFav(song) ? ' on' : '');
    star.textContent = isMusicFav(song) ? '★' : '☆';
    star.title = isMusicFav(song) ? '取消收藏' : '加入收藏';
    star.onclick = () => toggleMusicFavorite(song, star);
    row.appendChild(star);
    const play = document.createElement('button');
    play.type = 'button';
    play.className = 'primary';
    play.style.cssText = 'padding:5px 12px;flex-shrink:0';
    play.textContent = '点播';
    play.onclick = () => {
        // 收藏/历史不再照发旧播放地址：交给后端 replay 流程（先快检旧地址缓存，失败再按 ID/歌名+歌手重新找源）。
        playSong(song, play, true);
    };
    row.appendChild(play);
    box.appendChild(row);
}
function renderMusicLibrary() {
    const mu = (S.state && S.state.music) || {};
    const favs = Array.isArray(mu.favorites) ? mu.favorites : [];
    const hist = Array.isArray(mu.history) ? mu.history : [];
    const favBox = $('musicFavList'), favHint = $('musicFavHint');
    const hisBox = $('musicHistoryList'), hisHint = $('musicHistoryHint');
    if (favBox) {
        favBox.innerHTML = '';
        favs.forEach(song => appendLibrarySongRow(favBox, song, false));
    }
    if (favHint) favHint.style.display = favs.length ? 'none' : '';
    if (hisBox) {
        hisBox.innerHTML = '';
        hist.forEach(song => appendLibrarySongRow(hisBox, song, true));
    }
    if (hisHint) hisHint.style.display = hist.length ? 'none' : '';
}
function switchMusicTab(tab) {
    const id = ['search', 'queue', 'fav', 'history'].includes(tab) ? tab : 'search';
    document.querySelectorAll('.music-tab').forEach(b => b.classList.toggle('active', b.getAttribute('data-music-tab') === id));
    document.querySelectorAll('.music-tab-panel').forEach(p => p.classList.toggle('active', p.id === 'musicTab' + id.charAt(0).toUpperCase() + id.slice(1)));
    if (id === 'queue') renderMusicQueueFromState();
}
async function toggleMusicFavorite(song, btn) {
    if (!S.accountId || !song) return;
    if (btn) btn.disabled = true;
    const r = await post('/api/music/fav', { accountId: S.accountId, song });
    if (btn) btn.disabled = false;
    if (!r.ok) { toast('收藏失败：' + (r.error || '')); return; }
    if (S.state && S.state.id === S.accountId) {
        S.state.music = S.state.music || {};
        S.state.music.favorites = Array.isArray(r.favorites) ? r.favorites : (S.state.music.favorites || []);
        renderMusicSongs();
        renderMusicLibrary();
    }
    toast(r.added ? '已加入收藏' : '已取消收藏');
}
function openMusicDrawer() {
    if (!S.state || S.state.id !== S.accountId) refreshState();
    flushPendingListsAutoSaves();
    $('drawer').classList.remove('open');
    renderMusicDrawerFromState();
    $('musicDrawer').classList.add('open');
}
async function musicSearch() {
    const inp = $('m-keyword'), list = $('musicList');
    const kw = inp ? inp.value.trim() : '';
    if (!kw) { toast('请输入歌名或歌手'); return; }
    if (list) list.innerHTML = '<div class="hint">搜索中…（网易云 + QQ 音乐）</div>';
    const r = await apiGet('/api/music/search?keyword=' + encodeURIComponent(kw));
    if (!r.ok) { if (list) list.innerHTML = '<div class="hint">搜索失败：' + esc(r.error || '') + '</div>'; return; }
    S.musicSongs = Array.isArray(r.songs) ? r.songs : [];
    renderMusicSongs();
}
function renderMusicSongs() {
    const list = $('musicList');
    if (!list) return;
    list.innerHTML = '';
    if (!S.musicSongs.length) {
        list.innerHTML = '<div class="hint">没有找到歌曲，换个关键词试试。</div>';
        return;
    }
    S.musicSongs.forEach((song, idx) => {
        const row = document.createElement('div');
        row.className = 'songrow';
        if (song.cover) {
            const img = document.createElement('img');
            img.src = song.cover; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
            img.style.cssText = 'width:34px;height:34px;border-radius:6px;object-fit:cover;flex-shrink:0;background:var(--hover)';
            img.onerror = () => { img.style.display = 'none'; };
            row.appendChild(img);
        }
        const info = document.createElement('div');
        info.className = 'sinfo';
        const nm = document.createElement('div');
        nm.className = 'sname';
        nm.textContent = song.name || '未知歌曲';
        nm.title = song.name || '';
        const meta = document.createElement('div');
        meta.className = 'smeta';
        const dur = Number(song.duration) || 0;
        meta.textContent = [song.artist || '', song.album || '', dur ? npFmt(dur) : ''].filter(Boolean).join(' · ');
        info.append(nm, meta);
        row.appendChild(info);
        const src = document.createElement('span');
        const isQQ = /qq/i.test(String(song.source || ''));
        src.className = 'badge ' + (isQQ ? 'qq' : 'ne');
        src.textContent = isQQ ? 'QQ' : '网易';
        row.appendChild(src);
        if (Number(song.fee) === 1 || Number(song.fee) === 4) {
            const vip = document.createElement('span');
            vip.className = 'badge vip';
            vip.textContent = 'VIP';
            row.appendChild(vip);
        }
        const star = document.createElement('button');
        star.type = 'button';
        star.className = 'music-star' + (isMusicFav(song) ? ' on' : '');
        star.textContent = isMusicFav(song) ? '★' : '☆';
        star.title = isMusicFav(song) ? '取消收藏' : '加入收藏';
        star.onclick = () => toggleMusicFavorite(song, star);
        row.appendChild(star);
        const play = document.createElement('button');
        play.type = 'button';
        play.className = 'primary';
        play.style.cssText = 'padding:5px 12px;flex-shrink:0';
        play.textContent = '点播';
        play.onclick = () => playSong(song, play);
        row.appendChild(play);
        list.appendChild(row);
    });
}
async function playSong(song, btn, fromLibrary) {
    if (!S.accountId || !song) return;
    if (btn) { btn.disabled = true; btn.textContent = '加入中…'; }
    const payload = fromLibrary
        ? { accountId: S.accountId, song, fromLibrary: true }
        : { accountId: S.accountId, song };
    const r = await post('/api/music/play', payload);
    if (btn) { btn.disabled = false; btn.textContent = '点播'; }
    if (!r.ok) { toast('点播失败：' + (r.error || '')); return; }
    toast('已加入队列：' + (song.name || '').slice(0, 30));
    setTimeout(refreshState, 1200);
    setTimeout(refreshState, 4000);
}

// ============================================================
// 大厅
// ============================================================
function loungeDetailOn() {
    try { return localStorage.getItem(LOUNGE_DETAIL_KEY) !== '0'; } catch { return true; }
}
/** 大厅排序模式：longest=时长最长→最短，shortest=时长最短→最长，region=按地区，native=保持 DRRR 原生顺序 */
function loungeSortMode() {
    let v = '';
    try { v = localStorage.getItem(LOUNGE_SORT_KEY) || ''; } catch { /* 忽略 */ }
    if (v === 'region' || v === 'shortest' || v === 'native' || v === 'longest') return v;
    return 'native';   // 默认：保持 DRRR 大厅原生顺序（旧值缺省/未知也回落到原生排序）
}
function nextLoungeSortMode(mode) {
    if (mode === 'longest') return 'shortest';
    if (mode === 'shortest') return 'region';
    if (mode === 'region') return 'native';
    return 'longest';
}
function updateLoungeSortButton() {
    const btn = $('btnLoungeSort');
    if (!btn) return;
    const mode = loungeSortMode();
    if (mode === 'native') {
        btn.textContent = '📋 DRRR 原生排序';
        btn.title = '当前保持 DRRR 大厅返回的原生顺序，点击切换为按开房时长：最长→最短';
    } else if (mode === 'region') {
        btn.textContent = '🌐 按地区排序';
        btn.title = '当前按地区（房间语言）排序，点击切换为 DRRR 原生排序';
    } else if (mode === 'shortest') {
        btn.textContent = '🕒 时长：最短→最长';
        btn.title = '当前按开房时长从最短到最长排序，点击切换为按地区排序';
    } else {
        btn.textContent = '🕒 时长：最长→最短';
        btn.title = '当前按开房时长从最长到最短排序，点击切换为最短→最长';
    }
}
/** 大厅语言筛选：保存所选语言代码数组；空数组 = 不筛选 */
function loungeLangFilter() {
    try {
        const raw = JSON.parse(localStorage.getItem(LOUNGE_LANG_KEY) || '[]');
        return Array.isArray(raw) ? raw.map(x => String(x || '').trim()).filter(Boolean) : [];
    } catch { return []; }
}
function saveLoungeLangFilter(list) {
    const clean = [...new Set((Array.isArray(list) ? list : []).map(x => String(x || '').trim()).filter(Boolean))];
    try { localStorage.setItem(LOUNGE_LANG_KEY, JSON.stringify(clean)); } catch { /* 忽略 */ }
    return clean;
}
function loungeLanguageName(code) {
    const c = String(code || '').trim().toLowerCase();
    const hit = LANG_OPTIONS.find(o => o[0].toLowerCase() === c);
    return hit ? hit[1] : String(code || '');
}
/** 固定语言候选（常用语言 + 当前大厅里出现的其他语言），不需要手动输入 */
function loungeLanguageOptions(rooms) {
    const out = LANG_OPTIONS.map(o => o[0]);
    for (const r of (Array.isArray(rooms) ? rooms : [])) {
        const code = String((r && r.language) || '').trim();
        if (code && !out.some(x => x.toLowerCase() === code.toLowerCase())) out.push(code);
    }
    return out;
}
function filterLoungeRooms(rooms, langs) {
    const arr = Array.isArray(rooms) ? rooms : [];
    const want = (Array.isArray(langs) ? langs : []).map(x => String(x || '').trim().toLowerCase()).filter(Boolean);
    if (!want.length) return arr.slice();
    return arr.filter(r => want.includes(String((r && r.language) || '').trim().toLowerCase()));
}
function sortedLoungeRooms(rooms, mode) {
    const arr = (Array.isArray(rooms) ? rooms : []).slice();
    const since = (r) => Number(r && r.since) || 0;
    if (mode === 'native') {
        // DRRR 原生顺序：保持大厅接口 rooms 数组的原始顺序，不做本地重排
        return arr;
    } else if (mode === 'region') {
        arr.sort((a, b) => {
            const ra = String((a && a.language) || '').trim().toLowerCase();
            const rb = String((b && b.language) || '').trim().toLowerCase();
            const byRegion = ra.localeCompare(rb, 'en', { sensitivity: 'base' });
            if (byRegion) return byRegion;
            return since(b) - since(a);
        });
    } else if (mode === 'shortest') {
        // 开房时长最短 → 最长：开房时间越晚（since 越大）时长越短
        arr.sort((a, b) => since(b) - since(a));
    } else {
        // 开房时长最长 → 最短：开房时间越早（since 越小）时长越长；缺时间的垫底
        arr.sort((a, b) => {
            const sa = since(a), sb = since(b);
            if (!sa && !sb) return 0;
            if (!sa) return 1;
            if (!sb) return -1;
            return sa - sb;
        });
    }
    return arr;
}
function updateLoungeLangButton() {
    const btn = $('btnLoungeLang');
    if (!btn) return;
    const sel = loungeLangFilter();
    btn.textContent = sel.length ? '＋ 语言 · ' + sel.length : '＋ 语言';
    btn.classList.toggle('on', sel.length > 0);
    btn.title = sel.length ? '语言筛选：' + sel.map(loungeLanguageName).join('、') + '（点击修改）' : '按语言筛选大厅房间（可多选）';
}
function renderLoungeLangMenu() {
    const menu = $('loungeLangMenu');
    if (!menu) return;
    const selected = loungeLangFilter();
    const selLower = new Set(selected.map(x => x.toLowerCase()));
    const rooms = Array.isArray(S.loungeRooms) ? S.loungeRooms : [];
    const options = loungeLanguageOptions(rooms);
    menu.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'lounge-lang-head';
    const title = document.createElement('span');
    title.textContent = '语言（可多选）';
    const clear = document.createElement('button');
    clear.type = 'button'; clear.className = 'lounge-lang-clear'; clear.textContent = '清空';
    clear.disabled = !selected.length;
    clear.onclick = (ev) => { ev.stopPropagation(); saveLoungeLangFilter([]); afterLoungeLangChange(); };
    head.append(title, clear);
    menu.appendChild(head);
    const chips = document.createElement('div');
    chips.className = 'lounge-lang-chips';
    for (const code of options) {
        const on = selLower.has(code.toLowerCase());
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'lang-cap' + (on ? ' on' : '');
        chip.textContent = (on ? '✓ ' : '') + code + ' ' + loungeLanguageName(code);
        chip.title = on ? '点击取消筛选：' + code : '只看 ' + code + ' 的房间';
        chip.setAttribute('aria-pressed', on ? 'true' : 'false');
        chip.onclick = (ev) => {
            ev.stopPropagation();
            const cur = loungeLangFilter();
            const idx = cur.findIndex(x => x.toLowerCase() === code.toLowerCase());
            if (idx >= 0) cur.splice(idx, 1); else cur.push(code);
            saveLoungeLangFilter(cur);
            afterLoungeLangChange();
        };
        chips.appendChild(chip);
    }
    menu.appendChild(chips);
    const hint = document.createElement('div');
    hint.className = 'lounge-lang-hint';
    hint.textContent = selected.length ? '只显示所选语言的房间' : '未选择语言 = 不筛选';
    menu.appendChild(hint);
}
function afterLoungeLangChange() {
    updateLoungeLangButton();
    renderLoungeLangMenu();
    renderLoungeRooms();
}
function toggleLoungeLangMenu(force) {
    const menu = $('loungeLangMenu');
    if (!menu) return;
    const open = force !== undefined ? !!force : !!menu.hidden;
    menu.hidden = !open;
    if (open) renderLoungeLangMenu();
}
function loungeTypeSymbols(rm) {
    const out = [];
    if (rm.musicRoom) out.push({ sym: '🎵', label: '音乐房' });
    if (rm.gameRoom) out.push({ sym: '🎮', label: '游戏房' });
    if (rm.adultRoom) out.push({ sym: '🔞', label: '成人房' });
    if (!out.length) out.push({ sym: '💬', label: '普通房' });
    return out;
}
function formatRoomAge(sinceSec) {
    const since = Number(sinceSec) || 0;
    if (!since) return '';
    const sec = Math.max(0, Math.floor(Date.now() / 1000 - since));
    if (sec < 60) return '刚刚';
    const min = Math.floor(sec / 60);
    if (min < 60) return min + ' 分钟';
    const hr = Math.floor(min / 60);
    if (hr < 24) return hr + ' 小时' + (min % 60 ? ' ' + (min % 60) + ' 分' : '');
    const day = Math.floor(hr / 24);
    if (day < 365) return day + ' 天' + (hr % 24 ? ' ' + (hr % 24) + ' 小时' : '');
    const yr = Math.floor(day / 365);
    const rem = day % 365;
    return yr + ' 年' + (rem ? ' ' + rem + ' 天' : '');
}
function renderLoungeRooms() {
    const list = $('loungeList');
    if (!list) return;
    const showDetail = $('loungeShowDetail') ? $('loungeShowDetail').checked : loungeDetailOn();
    const allRooms = Array.isArray(S.loungeRooms) ? S.loungeRooms : [];
    list.innerHTML = '';
    if (!allRooms.length) { list.innerHTML = '<div class="hint">大厅里暂时没有房间。</div>'; return; }
    const rooms = filterLoungeRooms(allRooms, loungeLangFilter());
    if (!rooms.length) {
        const hint = document.createElement('div');
        hint.className = 'hint';
        hint.textContent = '没有符合所选语言筛选的房间（大厅共 ' + allRooms.length + ' 个房间）。';
        list.appendChild(hint);
        const reset = document.createElement('button');
        reset.type = 'button';
        reset.textContent = '清空语言筛选';
        reset.style.alignSelf = 'flex-start';
        reset.onclick = () => { saveLoungeLangFilter([]); afterLoungeLangChange(); };
        list.appendChild(reset);
        return;
    }
    const sorted = sortedLoungeRooms(rooms, loungeSortMode());
    for (const rm of sorted.slice(0, 80)) {
        const row = document.createElement('div');
        row.className = 'lrow';
        const body = document.createElement('div');
        body.className = 'lbody';

        const top = document.createElement('div');
        top.className = 'ltop';
        const lang = document.createElement('span');
        lang.className = 'llang';
        lang.textContent = '[' + (rm.language || '?') + ']';
        lang.title = '语言：' + (rm.language || '未知');
        const nm = document.createElement('span');
        nm.className = 'lname';
        nm.textContent = rm.name || rm.roomId || '(无名房间)';
        nm.title = nm.textContent;
        const count = document.createElement('span');
        count.className = 'lcount';
        count.textContent = (rm.total != null ? rm.total : '?') + '/' + (rm.limit != null ? rm.limit : '?');
        top.append(lang, nm, count);
        body.appendChild(top);

        const meta = document.createElement('div');
        meta.className = 'lmeta';
        for (const tp of loungeTypeSymbols(rm)) {
            const s = document.createElement('span');
            s.className = 'ltype';
            s.textContent = tp.sym;
            s.title = tp.label;
            meta.appendChild(s);
        }
        const age = formatRoomAge(rm.since);
        if (age) {
            const a = document.createElement('span');
            a.className = 'lage';
            a.textContent = '⏳ ' + age;
            a.title = '开房时长';
            meta.appendChild(a);
        }
        if (rm.host) {
            const h = document.createElement('span');
            h.className = 'lhost';
            h.textContent = '房主 ' + rm.host;
            if (rm.hostUser && rm.hostUser.color) h.style.color = rm.hostUser.color;
            meta.appendChild(h);
        }
        body.appendChild(meta);

        if (showDetail) {
            if (rm.description) {
                const d = document.createElement('div');
                d.className = 'ldesc';
                d.textContent = rm.description;
                d.title = rm.description;
                body.appendChild(d);
            }
            const users = Array.isArray(rm.users) ? rm.users : [];
            if (users.length) {
                const ul = document.createElement('div');
                ul.className = 'lusers';
                for (const u of users) {
                    if (!u) continue;
                    const chip = document.createElement('span');
                    chip.className = 'luser';
                    chip.style.color = u.color || '#c4b5fd';
                    const un = document.createElement('span');
                    un.className = 'luname';
                    un.textContent = u.name || u.id || '?';
                    un.title = (u.name || '') + (u.id ? '\nID: ' + u.id : '');
                    chip.appendChild(un);
                    if (u.tripcode) {
                        const tc = document.createElement('span');
                        tc.className = 'ltc';
                        tc.textContent = '#' + u.tripcode;
                        tc.title = 'Tripcode：' + u.tripcode;
                        chip.appendChild(tc);
                    }
                    const devIcon = deviceIcon(u.device);
                    if (devIcon) {
                        const dev = document.createElement('span');
                        dev.className = 'ldev';
                        dev.textContent = devIcon;
                        dev.title = '设备：' + deviceText(u.device);
                        chip.appendChild(dev);
                    }
                    ul.appendChild(chip);
                }
                body.appendChild(ul);
            }
        }

        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'primary'; btn.textContent = '进入'; btn.style.cssText = 'padding:5px 12px;flex-shrink:0;align-self:center;';
        btn.onclick = async () => {
            if (!rm.roomId) { toast('该房间没有 roomId'); return; }
            btn.disabled = true; btn.textContent = '进入中…';
            const jr = await post('/api/room', { action: 'join', id: rm.roomId, accountId: S.accountId });
            if (!jr.ok) { btn.disabled = false; btn.textContent = '进入'; toast('进房失败：' + (jr.error || '')); return; }
            toast('正在进入房间：' + (rm.name || rm.roomId));
            $('loungeMask').classList.remove('open');
            setTimeout(refreshState, 1500);
            setTimeout(refreshState, 5000);
        };
        row.append(body, btn);
        list.appendChild(row);
    }
}
function openLoungeModal() {
    const mask = $('loungeMask');
    const list = $('loungeList');
    if (!list || !mask) return;
    const chk = $('loungeShowDetail');
    if (chk) chk.checked = loungeDetailOn();
    updateLoungeSortButton();
    updateLoungeLangButton();
    toggleLoungeLangMenu(false);
    list.innerHTML = '<div class="hint">加载中…</div>';
    mask.classList.add('open');
    loadLounge();
}
async function loadLounge() {
    const list = $('loungeList');
    if (!list) return;
    const id = S.accountId;
    const r = await apiGet('/api/lounge?account=' + encodeURIComponent(id));
    if (S.accountId !== id) return;
    if (!r.ok) { list.innerHTML = '<div class="hint">读取大厅失败：' + esc(r.error || '') + '</div>'; return; }
    S.loungeRooms = Array.isArray(r.rooms) ? r.rooms : [];
    // 大厅数据更新后同步刷新语言候选项（菜单开着时）
    const menu = $('loungeLangMenu');
    if (menu && !menu.hidden) renderLoungeLangMenu();
    renderLoungeRooms();
}
/** 创建房间（与 DRRR 本体 /create_room 一致：名称 / 简介 / 人数 / 语言 / 主题 / 音乐房 / 高品质模式 / 成人房 / 隐藏房） */
function openCreateRoomModal() {
    if (!S.accountId) { toast('还没有选择账号'); return; }
    if (S.state && (S.state.mode === 'offline' || S.state.mode === 'full')) {
        toast(S.state.mode === 'full' ? '全静默账号不可操作房间' : '账号已下线，请先上线');
        return;
    }
    const accLang = (S.state && S.state.account && S.state.account.language) || 'zh-CN';
    const body = document.createElement('div');
    body.innerHTML =
        '<div class="field"><label>房间名（必填，最多 20 字符）</label><input type="text" id="cr-name" maxlength="20" placeholder="例如：闲聊房间"></div>' +
        '<div class="field" style="margin-top:8px"><label>房间简介（最多 140 字符）</label><textarea id="cr-desc" rows="3" maxlength="140" placeholder="可留空"></textarea></div>' +
        '<div class="field row2" style="margin-top:8px">' +
            '<div><label>人数上限（2–20）</label><input type="number" id="cr-limit" min="2" max="20" step="1" value="10"></div>' +
            '<div><label>语言</label><select id="cr-lang">' + optionsHtml(LANG_OPTIONS, accLang) + '</select></div>' +
        '</div>' +
        '<div class="field" style="margin-top:10px"><label>房间主题</label>' +
            '<div class="checks">' +
                '<label><input type="radio" name="cr-theme" value="description" checked> 跟随描述</label>' +
                '<label><input type="radio" name="cr-theme" value="dark"> 深色</label>' +
                '<label><input type="radio" name="cr-theme" value="light"> 浅色</label>' +
            '</div>' +
        '</div>' +
        '<div class="checks" style="margin-top:10px">' +
            '<label><input type="checkbox" id="cr-music"> 🎵 音乐房（允许房间内播放音乐）</label>' +
        '</div>' +
        '<label style="margin:8px 0 0 22px; display:block"><input type="checkbox" id="cr-music-full" disabled> 高品质音乐模式（试听版本时按完整时长排队；官方说明仅适用于网易云/Apple Music）</label>' +
        '<div class="checks" style="margin-top:8px">' +
            '<label><input type="checkbox" id="cr-adult"> 🔞 成人房</label>' +
            '<label><input type="checkbox" id="cr-hidden"> 🙈 隐藏房间（测试版）</label>' +
        '</div>' +
        '<div class="hint" style="margin-top:8px">音乐房、高品质模式、成人房、隐藏房可以同时勾选；高品质模式需先勾选音乐房。</div>' +
        '<div class="hint" style="margin-top:8px">创建成功后会立即进入新房间（若当前在其它房间会先离开）；与 DRRR 网页端「创建房间」功能一致，可能触发官方的建房频率限制。</div>' +
        '<div class="row-inline" style="margin-top:12px; justify-content:flex-end"><button type="button" id="cr-cancel">取消</button><button type="button" class="primary" id="cr-submit">🏠 创建并进入</button></div>';
    openFormModal('🏠 创建房间', body);
    const submit = body.querySelector('#cr-submit');
    const cancel = body.querySelector('#cr-cancel');
    const musicChk = body.querySelector('#cr-music');
    const musicFullChk = body.querySelector('#cr-music-full');
    if (musicChk && musicFullChk) musicChk.onchange = () => {
        musicFullChk.disabled = !musicChk.checked;
        if (!musicChk.checked) musicFullChk.checked = false;
    };
    if (cancel) cancel.onclick = closeModal;
    if (submit) submit.onclick = async () => {
        const name = String(body.querySelector('#cr-name').value || '').trim();
        const description = String(body.querySelector('#cr-desc').value || '').trim();
        const limit = Number(body.querySelector('#cr-limit').value);
        const language = String(body.querySelector('#cr-lang').value || 'zh-CN');
        const themeEl = body.querySelector('input[name="cr-theme"]:checked');
        const theme = themeEl ? themeEl.value : 'description';
        const music = !!musicChk.checked;
        const musicFullMode = music && !!(musicFullChk && musicFullChk.checked);
        const adult = !!body.querySelector('#cr-adult').checked;
        const hidden = !!body.querySelector('#cr-hidden').checked;
        if (!name) { toast('请填写房间名'); return; }
        if (name.length > 20) { toast('房间名不能超过 20 个字符'); return; }
        if (description.length > 140) { toast('房间简介不能超过 140 个字符'); return; }
        if (!Number.isInteger(limit) || limit < 2 || limit > 20) { toast('人数上限需为 2–20 的整数'); return; }
        submit.disabled = true; submit.textContent = '创建中…（可能需要几秒）';
        const r = await post('/api/room', {
            action: 'create', accountId: S.accountId, name, description, limit, language,
            theme, music, musicFullMode, adult, hidden
        });
        submit.disabled = false; submit.textContent = '🏠 创建并进入';
        if (!r || !r.ok) { toast('创建房间失败：' + ((r && r.error) || '')); return; }
        closeModal();
        const lm = $('loungeMask'); if (lm) lm.classList.remove('open');
        toast('已创建房间：' + ((r.room && r.room.name) || name));
        setTimeout(refreshState, 800);
        setTimeout(refreshState, 3000);
        setTimeout(refreshState, 6000);
    };
}

// ============================================================
// 右侧按钮 / 顶栏 / 初始化
// ============================================================
async function aiAction(action, okMsg) {
    if (!S.accountId) return;
    const r = await post('/api/ai', { action, accountId: S.accountId });
    if (!r.ok) { toast('操作失败：' + (r.error || '')); return null; }
    if (okMsg) toast(typeof okMsg === 'function' ? okMsg(r) : okMsg);
    refreshState();
    return r;
}
async function cycleComposeMode() {
    if (!S.accountId || S.composeSaving) return;
    S.composeSaving = true;
    const btn = $('btnMeMode');
    if (btn) btn.disabled = true;
    let r = null;
    try {
        r = await post('/api/ai', { action: 'composeMode', accountId: S.accountId });
    } catch (e) {
        r = { ok: false, error: e && e.message ? e.message : String(e) };
    }
    S.composeSaving = false;
    if (btn) btn.disabled = false;
    if (!r || !r.ok) {
        toast('切换发言模式失败：' + ((r && r.error) || '未知错误'));
        return;
    }
    const mode = normalizeComposeMode(r.composeMode);
    if (S.state && S.state.id === S.accountId) {
        S.state.ai = S.state.ai || {};
        S.state.ai.composeMode = mode;
        renderComposeModeButton(S.state);
    }
    toast('发言模式：' + COMPOSE_MODE_META[mode].name);
    refreshState();
}
async function showView(kind, title) {
    if (!S.accountId) return;
    if (kind === 'diaries') return openDiaryModal(title);
    openTextModal(title, '加载中…');
    const r = await post('/api/view', { kind, accountId: S.accountId });
    const b = $('mBody');
    if (!b) return;
    b.textContent = r.ok ? (r.text || '暂无。') : ('加载失败：' + (r.error || ''));
}

let diaryModalSeq = 0;

function diaryAutoHintText(enabled, diaryTime) {
    const t = String(diaryTime || '23:57').trim() || '23:57';
    return enabled
        ? '开启：每天 ' + t + ' 自动生成日结与 AI 日记，并补写最近漏写的日期。'
        : '关闭：不再自动生成日结与 AI 日记；已有日记仍保留，可随时重新开启。';
}

function buildDiaryModalHtml(enabled, diaryTime) {
    return '<div class="diary-modal" id="diaryModalRoot">' +
        '<div class="diary-auto-row" id="diaryAutoRow">' +
            '<div class="diary-auto-copy">' +
                '<div class="diary-auto-title">自动生成 AI 日记</div>' +
                '<div class="diary-auto-desc" id="diaryAutoDesc">' + esc(diaryAutoHintText(enabled, diaryTime)) + '</div>' +
            '</div>' +
            '<label class="diary-switch" title="开启或关闭自动生成 AI 日记">' +
                '<input type="checkbox" id="diaryAutoToggle" role="switch" aria-label="自动生成 AI 日记"' + (enabled ? ' checked' : '') + '>' +
                '<span class="diary-switch-track" aria-hidden="true"></span>' +
            '</label>' +
        '</div>' +
        '<pre class="diary-text" id="diaryText">加载中…</pre>' +
    '</div>';
}

/** Bot 侧栏「AI 日记」弹窗：上方是自动生成开关，下方仍按纯文本展示现有日记 */
async function openDiaryModal(title) {
    if (!S.accountId) return;
    const st = S.state;
    if (!st || st.type !== 'bot' || !st.ai) { toast('仅 Bot 账号支持 AI 日记'); return; }
    const time = st.ai.diaryTime || '23:57';
    const enabled = !(st.ai.toggles && st.ai.toggles.diary === false);
    openFormModal(title || '📔 AI 日记', buildDiaryModalHtml(enabled, time));
    const seq = ++diaryModalSeq;
    S.modalCleanup = () => { if (diaryModalSeq === seq) diaryModalSeq++; };
    const sw = $('diaryAutoToggle');
    const row = $('diaryAutoRow');
    if (sw) {
        if (S.diaryToggleSaving) {
            sw.disabled = true;
            if (row) row.classList.add('saving');
        }
        sw.onchange = async () => {
            if (S.diaryToggleSaving) { sw.checked = !sw.checked; return; }
            const on = !!sw.checked;
            S.diaryToggleSaving = true;
            sw.disabled = true;
            if (row) row.classList.add('saving');
            const ok = await saveFeatureToggle('diary', on);
            S.diaryToggleSaving = false;
            const activeSw = $('diaryAutoToggle'), activeRow = $('diaryAutoRow'), activeDesc = $('diaryAutoDesc');
            if (!activeSw || !activeRow) return;
            activeSw.disabled = false;
            activeRow.classList.remove('saving');
            if (seq === diaryModalSeq) {
                if (!ok) activeSw.checked = !on;
            } else {
                const liveOn = !(S.state && S.state.ai && S.state.ai.toggles && S.state.ai.toggles.diary === false);
                activeSw.checked = liveOn;
            }
            if (activeDesc) activeDesc.textContent = diaryAutoHintText(activeSw.checked, (S.state && S.state.ai && S.state.ai.diaryTime) || time);
        };
    }
    try {
        const r = await post('/api/view', { kind: 'diaries', accountId: S.accountId });
        if (seq !== diaryModalSeq || !document.getElementById('diaryModalRoot')) return;
        const box = $('diaryText');
        if (box) box.textContent = r.ok ? (r.text || '暂无。') : ('加载失败：' + (r.error || ''));
    } catch (e) {
        if (seq !== diaryModalSeq || !document.getElementById('diaryModalRoot')) return;
        const box = $('diaryText');
        if (box) box.textContent = '加载失败：' + ((e && e.message) || e);
    }
}

async function saveHostSettings(kind, rawValue) {
    const st = S.state;
    if (!st || !st.room || !st.room.selfIsHost) { toast('当前账号不是房主'); return; }
    if (S.hostSaving) return;
    const room = st.room;
    const payload = { action: 'update', accountId: S.accountId };
    let value, okMsg;
    if (kind === 'name') {
        const name = String(rawValue == null ? '' : rawValue).trim();
        if (!name) { toast('房间名不能为空'); return; }
        if (name.length > 20) { toast('房间名不能超过 20 个字符'); return; }
        if (name === (room.name || '')) { toast('房间名没有变化'); return; }
        payload.name = name; value = name; okMsg = '房间名已更新为：' + name;
    } else if (kind === 'limit') {
        const limit = Number(rawValue);
        if (!Number.isInteger(limit) || limit < 2 || limit > 50) { toast('人数上限需为 2–50 的整数'); return; }
        if (limit === Number(room.limit)) { toast('人数上限没有变化'); return; }
        payload.limit = limit; value = limit; okMsg = '人数上限已更新为：' + limit;
    } else if (kind === 'description') {
        const description = String(rawValue == null ? '' : rawValue).trim();
        if (description.length > 1000) { toast('房间简介不能超过 1000 个字符'); return; }
        if (description === String(room.description || '')) { toast('房间简介没有变化'); return; }
        payload.description = description; value = description;
        okMsg = description ? '房间简介已更新' : '房间简介已清空';
    } else if (kind === 'welcome') {
        const welcome = String(rawValue == null ? '' : rawValue).trim();
        if (welcome.length > 140) { toast('房主打招呼不能超过 140 个字符'); return; }
        if (welcome === String(room.welcomeMessage || '')) {
            S.welcomeEditDirty = false;
            if ($('welcomeMessage')) $('welcomeMessage').value = welcome;
            renderHostGreeting(st);
            toast('房主打招呼没有变化');
            return;
        }
        payload.welcomeMessage = welcome; value = welcome;
        okMsg = welcome ? '房主打招呼已保存' : '房主打招呼已清空（已关闭）';
    } else if (kind === 'forbidden') {
        const keyword = String(rawValue == null ? '' : rawValue).trim();
        if (keyword && (keyword.length < 2 || keyword.length > 20)) {
            toast('名称违禁词需为 2–20 个字符（留空表示关闭）'); return;
        }
        if (room.forbiddenKeywordLoaded === true && keyword === String(room.forbiddenKeyword || '')) {
            S.forbiddenEditDirty = false;
            if ($('forbiddenKeyword')) $('forbiddenKeyword').value = keyword;
            renderHostForbidden(st);
            toast('名称违禁词没有变化');
            return;
        }
        payload.forbiddenKeyword = keyword; value = keyword;
        okMsg = keyword ? '名称违禁词已保存' : '名称违禁词已关闭';
    } else if (kind === 'dj') {
        payload.djMode = !!rawValue; value = !!rawValue;
        okMsg = 'DJ 模式已' + (value ? '开启（仅房主可以分享音乐）' : '关闭');
    } else if (kind === 'knock') {
        payload.knockLimit = !!rawValue; value = !!rawValue;
        okMsg = '限制敲门已' + (value ? '开启' : '关闭');
    } else if (kind === 'history-marker') {
        payload.historyMarker = true;
        okMsg = '已对新成员隐藏此前的早期消息';
    } else return;
    S.hostSaving = true;
    if (kind === 'welcome') renderHostGreeting(st);
    if (kind === 'forbidden') renderHostForbidden(st);
    toast('正在保存房间设置…（如触发官方限速会自动等待重试）');
    try {
        const r = await post('/api/room', payload);
        if (!r.ok) { toast('修改失败：' + (r.error || '')); return; }
        if (S.state && S.state.room && S.accountId === payload.accountId) {
            if (kind === 'name') S.state.room.name = value;
            else if (kind === 'limit') S.state.room.limit = value;
            else if (kind === 'description') S.state.room.description = value;
            else if (kind === 'welcome') {
                S.state.room.welcomeMessage = value;
                S.state.room.welcomeLoaded = true;
                S.welcomeEditDirty = false;
                if ($('welcomeMessage')) $('welcomeMessage').value = value;
            }
            else if (kind === 'forbidden') {
                S.state.room.forbiddenKeyword = value;
                S.state.room.forbiddenKeywordLoaded = true;
                S.forbiddenEditDirty = false;
                S.forbiddenLoadError = '';
                if ($('forbiddenKeyword')) $('forbiddenKeyword').value = value;
            }
            else if (kind === 'dj') S.state.room.djMode = value;
            else if (kind === 'knock') S.state.room.knockLimited = value;
            if (!S.hostEditing) {
                renderTopRoom(S.state);
                renderRoomInfo(S.state);
                renderHostOptions(S.state);
            }
        }
        const detail = r.replies && r.replies.length ? '（' + r.replies.join(' / ') + '）' : '';
        toast(okMsg + detail);
        setTimeout(refreshState, 1500);
        setTimeout(refreshState, 5000);
    } finally {
        S.hostSaving = false;
        if (S.state) renderHostOptions(S.state);
    }
}

// ============================================================
// 房主：房间名 / 简介预设（独立宽弹窗；保存/应用/删除仅房主）
// ============================================================
let roomPresetUi = null;
let roomPresetLoadSeq = 0;

function roomPresetRoomKey(st) {
    const r = st && st.room;
    return r ? String(r.realId || r.id || '') : '';
}
function roomPresetHostState() {
    const st = S.state;
    if (!st || !st.room || !st.room.selfIsHost) return null;
    const mode = normMode(st.mode);
    if (mode === 'offline' || mode === 'full') return null;
    return st;
}
function roomPresetTimeText(ts) {
    const n = Number(ts);
    if (!Number.isFinite(n) || n <= 0) return '';
    try {
        return new Date(n).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
    } catch { return ''; }
}
function roomPresetPreview(text, max) {
    const t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    const n = max || 80;
    return t.length > n ? t.slice(0, n - 1) + '…' : t;
}
function roomPresetCurrentHtml(st) {
    if (!st || !st.room) return '';
    const r = st.room;
    const acct = st.label || (st.account && st.account.name) || (st.profile && st.profile.name) || '当前账号';
    const desc = String(r.description || '');
    const kw = String(r.forbiddenKeyword || '');
    const kwLoaded = r.forbiddenKeywordLoaded === true;
    return '<div class="rp-current-head"><span class="rp-pill">👑 当前房主</span>' +
        '<b class="rp-current-name">' + esc(r.name || r.id || '未命名房间') + '</b>' +
        '<span class="rp-current-acct">账号：' + esc(acct) + '</span></div>' +
        '<div class="rp-current-desc' + (desc ? '' : ' empty') + '">' + esc(desc || '（当前房间没有简介）') + '</div>' +
        '<div class="rp-current-keyword"><span class="rp-row-label">名称违禁词</span><span' + (kwLoaded && kw ? '' : ' class="empty"') + '>' + (kwLoaded ? esc(kw || '（关闭）') : '读取中…') + '</span></div>';
}
function buildRoomPresetModalHtml() {
    return '<div class="rp-modal">' +
        '<div class="rp-current" id="rp-current"></div>' +
        '<div class="rp-status" id="rp-status" role="status" aria-live="polite"></div>' +
        '<div class="rp-cols">' +
            '<section class="rp-pane rp-editor" aria-label="保存预设">' +
                '<div class="rp-pane-head"><div class="rp-pane-title">添加 / 保存预设</div><div class="hint">新名称会添加新预设，同名会覆盖保存。</div></div>' +
                '<div class="field"><label for="rp-preset-name">预设名称（最多 60 字符）</label><input type="text" id="rp-preset-name" maxlength="60" autocomplete="off" placeholder="例如：周末闲聊"></div>' +
                '<div class="field"><label for="rp-room-name">房间名（最多 20 字符）</label><input type="text" id="rp-room-name" maxlength="20" autocomplete="off" placeholder="房间名"></div>' +
                '<div class="field"><label for="rp-room-desc">房间简介（最多 1000 字符，可留空）</label><textarea id="rp-room-desc" rows="5" maxlength="1000" placeholder="房间简介，可留空"></textarea></div>' +
                '<div class="field"><label for="rp-forbidden-keyword">名称违禁词（2–20 字符，可留空关闭）</label><input type="text" id="rp-forbidden-keyword" maxlength="20" autocomplete="off" spellcheck="false" placeholder="留空表示关闭"><div class="hint" id="rp-forbidden-hint">名字包含该词的人不能进房或敲门；已在房内的成员不受影响。留空表示关闭。</div></div>' +
                '<div class="rp-count" id="rp-count"></div>' +
                '<div class="rp-actions"><button type="button" id="rp-fill-current" title="把当前房间的房名、简介和名称违禁词填入表单，不改预设名称">读取当前房间</button><button type="button" id="rp-save" class="primary">保存为预设</button></div>' +
                '<div class="hint rp-tip">编辑已有预设可先点右侧「编辑」。修改预设名称后保存会新增一条，不会改动原预设。</div>' +
            '</section>' +
            '<section class="rp-pane rp-saved" aria-label="已保存的预设">' +
                '<div class="rp-pane-head rp-list-head"><div class="rp-pane-title">已保存的预设</div><span class="rp-count" id="rp-list-count"></span></div>' +
                '<div class="rp-list" id="rp-list"></div>' +
            '</section>' +
        '</div>' +
    '</div>';
}
function fillRoomPresetForm(name, roomName, description, forbiddenKeyword) {
    const n = $('rp-preset-name'), r = $('rp-room-name'), d = $('rp-room-desc'), k = $('rp-forbidden-keyword');
    if (n) n.value = name == null ? '' : String(name);
    if (r) r.value = roomName == null ? '' : String(roomName);
    if (d) d.value = description == null ? '' : String(description);
    if (k) k.value = forbiddenKeyword == null ? '' : String(forbiddenKeyword);
    if (roomPresetUi) roomPresetUi.forbiddenDirty = false;
    updateRoomPresetCount();
}
function updateRoomPresetCount() {
    const count = $('rp-count');
    if (!count) return;
    const r = $('rp-room-name'), d = $('rp-room-desc'), k = $('rp-forbidden-keyword');
    const rn = r ? r.value.length : 0;
    const dn = d ? d.value.length : 0;
    const kn = k ? k.value.length : 0;
    count.textContent = '房间名 ' + rn + ' / 20 · 简介 ' + dn + ' / 1000 · 名称违禁词 ' + kn + ' / 20';
}
function roomPresetMatchSig(st) {
    if (!st || !st.room) return null;
    return String(st.room.name || '') + '\u0000' + String(st.room.description || '') + '\u0000' +
        (st.room.forbiddenKeywordLoaded === true ? '1' : '0') + '\u0000' + String(st.room.forbiddenKeyword || '');
}
function setRoomPresetStatus(ui, text, kind) {
    if (roomPresetUi !== ui) return;
    const el = $('rp-status');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'rp-status' + (text ? ' on ' + (kind || 'info') : '');
}
function updateRoomPresetControls(ui) {
    if (roomPresetUi !== ui) return;
    const busy = !!ui.busy;
    ['rp-fill-current', 'rp-preset-name', 'rp-room-name', 'rp-room-desc', 'rp-forbidden-keyword'].forEach(id => { const el = $(id); if (el) el.disabled = busy; });
    const saveBtn = $('rp-save');
    if (saveBtn) saveBtn.disabled = busy || !!ui.listLoading;
}
function setRoomPresetBusy(ui, action, id) {
    ui.busy = !!action;
    ui.busyAction = action || '';
    ui.busyId = id || '';
    if (roomPresetUi !== ui) return;
    updateRoomPresetControls(ui);
    renderRoomPresetList(ui);
}
function renderRoomPresetList(ui) {
    if (roomPresetUi !== ui) return;
    const box = $('rp-list');
    if (!box) return;
    const count = $('rp-list-count');
    if (count) count.textContent = ui.listLoading ? '加载中…' : (ui.listError ? '' : (ui.presets.length ? ui.presets.length + ' 个' : ''));
    if (ui.listLoading) {
        ui.matchSig = null;
        box.innerHTML = '<div class="rp-empty"><div class="rp-empty-title">正在加载预设…</div></div>';
        return;
    }
    if (ui.listError) {
        ui.matchSig = null;
        box.innerHTML = '<div class="rp-empty rp-error"><div class="rp-empty-title">加载预设失败</div><div class="hint">' + esc(ui.listError) + '</div>' +
            '<button type="button" class="rp-retry" data-rp-action="retry">重试</button></div>';
        return;
    }
    const st = (S.state && S.accountId === ui.accountId) ? S.state : null;
    ui.matchSig = roomPresetMatchSig(st);
    if (!ui.presets.length) {
        box.innerHTML = '<div class="rp-empty"><div class="rp-empty-title">还没有房间预设</div>' +
            '<div class="hint">在左侧填好预设名称、房名、简介和名称违禁词，点「保存为预设」后就能在这里一键应用。</div></div>';
        return;
    }
    const curName = st && st.room ? String(st.room.name || '') : null;
    const curDesc = st && st.room ? String(st.room.description || '') : null;
    const curKwLoaded = !!(st && st.room && st.room.forbiddenKeywordLoaded === true);
    const curKw = curKwLoaded ? String(st.room.forbiddenKeyword || '') : null;
    box.innerHTML = ui.presets.map(p => {
        const id = String((p && p.id) || '');
        const pname = String((p && p.name) || '');
        const pRoom = String((p && p.roomName) || '');
        const pDesc = String((p && p.description) || '');
        const pKw = String((p && p.forbiddenKeyword) || '');
        const same = curName !== null && curName === pRoom && curDesc === pDesc && curKw !== null && curKw === pKw;
        const isApplying = ui.busyAction === 'apply' && ui.busyId === id;
        const isDeleting = ui.busyAction === 'delete' && ui.busyId === id;
        const when = roomPresetTimeText(p && (p.updatedAt || p.createdAt));
        const dis = ui.busy ? ' disabled' : '';
        const applyDis = (ui.busy || same) ? ' disabled' : '';
        const applyTitle = same ? '当前房间已与此预设一致' : '把此预设的房名、简介和名称违禁词应用到当前房间';
        return '<div class="rp-row' + (same ? ' is-current' : '') + '" data-rp-id="' + esc(id) + '">' +
            '<div class="rp-row-head"><div class="rp-row-name" title="' + esc(pname) + '">' + esc(pname) + '</div>' +
                (same ? '<span class="rp-pill rp-pill-current">当前使用中</span>' : '') + '</div>' +
            '<div class="rp-row-room"><span class="rp-row-label">房名</span><span class="rp-row-roomname">' + esc(pRoom) + '</span></div>' +
            '<div class="rp-row-desc' + (pDesc ? '' : ' empty') + '" title="' + esc(pDesc || '无简介') + '">' + esc(pDesc || '（无简介）') + '</div>' +
            '<div class="rp-row-keyword"><span class="rp-row-label">名称违禁词</span><span class="rp-row-keywordval' + (pKw ? '' : ' empty') + '">' + esc(pKw || '（关闭）') + '</span></div>' +
            '<div class="rp-row-foot"><span class="rp-row-meta">' + (when ? '更新于 ' + esc(when) : '') + '</span><div class="rp-row-ops">' +
                '<button type="button" class="primary rp-apply" data-rp-action="apply"' + applyDis + ' title="' + applyTitle + '">' + (isApplying ? '应用中…' : (same ? '已应用' : '应用')) + '</button>' +
                '<button type="button" class="rp-edit" data-rp-action="edit"' + dis + ' title="载入到左侧表单编辑">编辑</button>' +
                '<button type="button" class="rp-del" data-rp-action="delete"' + dis + ' title="只删除预设，不修改当前房间">' + (isDeleting ? '删除中…' : '删除') + '</button>' +
            '</div></div></div>';
    }).join('');
}
async function loadRoomPresets(ui) {
    if (roomPresetUi !== ui) return;
    const seq = ++roomPresetLoadSeq;
    ui.listLoading = true;
    ui.listError = '';
    updateRoomPresetControls(ui);
    renderRoomPresetList(ui);
    const r = await apiGet('/api/room/presets?account=' + encodeURIComponent(ui.accountId));
    if (roomPresetUi !== ui || seq !== roomPresetLoadSeq) return;
    ui.listLoading = false;
    if (r && r.ok) {
        ui.presets = Array.isArray(r.presets) ? r.presets : [];
        ui.listError = '';
    } else {
        ui.listError = (r && r.error) || '未知错误';
    }
    updateRoomPresetControls(ui);
    renderRoomPresetList(ui);
}
function updateRoomPresetForbiddenHint(ui) {
    if (roomPresetUi !== ui) return;
    const el = $('rp-forbidden-hint');
    if (!el) return;
    if (ui.forbiddenLoading) el.textContent = '正在读取当前房间的名称违禁词…';
    else if (ui.forbiddenError) el.textContent = '读取当前违禁词失败：' + ui.forbiddenError + '；仍可直接填写并保存预设。';
    else el.textContent = '名字包含该词的人不能进房或敲门；已在房内的成员不受影响。留空表示关闭。';
    el.className = 'hint' + (ui.forbiddenError ? ' rp-field-error' : '');
}
async function refreshRoomPresetForbidden(ui, opts = {}) {
    if (roomPresetUi !== ui) return { ok: false, error: '弹窗已关闭' };
    const fillIfClean = opts.fillIfClean !== false;
    ui.forbiddenLoading = true;
    ui.forbiddenError = '';
    updateRoomPresetForbiddenHint(ui);
    const r = await post('/api/room', { action: 'refreshForbiddenKeyword', accountId: ui.accountId });
    if (roomPresetUi !== ui) return r || { ok: false, error: '弹窗已关闭' };
    ui.forbiddenLoading = false;
    if (r && r.ok) {
        ui.forbiddenError = '';
        if (S.state && S.accountId === ui.accountId && S.state.room && roomPresetRoomKey(S.state) === ui.roomKey) {
            S.state.room.forbiddenKeyword = String(r.forbiddenKeyword == null ? '' : r.forbiddenKeyword);
            S.state.room.forbiddenKeywordLoaded = true;
            const cur = $('rp-current');
            if (cur) cur.innerHTML = roomPresetCurrentHtml(S.state);
        }
        if (fillIfClean && !ui.forbiddenDirty) {
            const input = $('rp-forbidden-keyword');
            if (input) input.value = String(r.forbiddenKeyword == null ? '' : r.forbiddenKeyword);
            updateRoomPresetCount();
        }
        renderRoomPresetList(ui);
    } else {
        ui.forbiddenError = String((r && r.error) || '未知错误');
    }
    updateRoomPresetForbiddenHint(ui);
    return r;
}
function bindRoomPresetModal(ui) {
    const nameEl = $('rp-preset-name'), roomNameEl = $('rp-room-name'), descEl = $('rp-room-desc'), keywordEl = $('rp-forbidden-keyword');
    [nameEl, roomNameEl, descEl].forEach(el => { if (el) el.addEventListener('input', updateRoomPresetCount); });
    if (keywordEl) {
        keywordEl.addEventListener('input', () => { ui.forbiddenDirty = true; updateRoomPresetCount(); });
    }
    const enterSave = (ev) => {
        if (ev.key === 'Enter' && !ev.isComposing) {
            ev.preventDefault();
            saveRoomPresetFromModal(ui);
        }
    };
    if (nameEl) nameEl.addEventListener('keydown', enterSave);
    if (roomNameEl) roomNameEl.addEventListener('keydown', enterSave);
    if (keywordEl) keywordEl.addEventListener('keydown', enterSave);
    if (descEl) descEl.addEventListener('keydown', ev => {
        if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey) && !ev.isComposing) {
            ev.preventDefault();
            saveRoomPresetFromModal(ui);
        }
    });
    const fillBtn = $('rp-fill-current');
    if (fillBtn) fillBtn.onclick = async () => {
        if (roomPresetUi !== ui || ui.busy) return;
        let st = roomPresetHostState();
        if (!st) { toast('只有当前房间的房主可以读取房间信息'); return; }
        if (st.room.forbiddenKeywordLoaded !== true) {
            const r = await refreshRoomPresetForbidden(ui, { fillIfClean: false });
            if (roomPresetUi !== ui) return;
            st = roomPresetHostState();
            if (!st) { setRoomPresetStatus(ui, '只有当前房间的房主可以读取房间信息', 'error'); return; }
            if (!r || !r.ok) {
                setRoomPresetStatus(ui, '读取当前名称违禁词失败：' + String((r && r.error) || '未知错误'), 'error');
                return;
            }
        }
        if (roomNameEl) roomNameEl.value = st.room.name || '';
        if (descEl) descEl.value = st.room.description || '';
        if (keywordEl) keywordEl.value = String(st.room.forbiddenKeyword || '');
        ui.forbiddenDirty = false;
        updateRoomPresetCount();
        setRoomPresetStatus(ui, '已读取当前房间的房名、简介和名称违禁词（预设名称保留）', 'info');
    };
    const saveBtn = $('rp-save');
    if (saveBtn) saveBtn.onclick = () => { saveRoomPresetFromModal(ui); };
    const list = $('rp-list');
    if (list) list.onclick = (ev) => {
        if (roomPresetUi !== ui) return;
        const btn = ev.target && ev.target.closest ? ev.target.closest('button[data-rp-action]') : null;
        if (!btn) return;
        const action = btn.getAttribute('data-rp-action');
        if (action === 'retry') { loadRoomPresets(ui); return; }
        const row = btn.closest('.rp-row');
        const id = row ? row.getAttribute('data-rp-id') : '';
        if (action === 'apply') applyRoomPresetFromModal(ui, id);
        else if (action === 'edit') editRoomPresetInForm(ui, id);
        else if (action === 'delete') deleteRoomPresetFromModal(ui, id);
    };
}
function openRoomPresetsModal() {
    const st = roomPresetHostState();
    if (!st) { toast('只有当前房间的房主可以使用房间预设'); return; }
    const ui = {
        accountId: S.accountId,
        roomKey: roomPresetRoomKey(st),
        presets: [],
        busy: false,
        busyAction: '',
        busyId: '',
        confirmBusy: false,
        listLoading: true,
        listError: '',
        matchSig: null,
        forbiddenDirty: false,
        forbiddenLoading: false,
        forbiddenError: ''
    };
    roomPresetLoadSeq++;
    openFormModal('📋 房间预设', buildRoomPresetModalHtml(), { wide: true, roomPreset: true });
    roomPresetUi = ui;
    S.modalCleanup = () => {
        if (roomPresetUi === ui) roomPresetUi = null;
        roomPresetLoadSeq++;
    };
    const cur = $('rp-current');
    if (cur) cur.innerHTML = roomPresetCurrentHtml(st);
    fillRoomPresetForm('', st.room.name || '', st.room.description || '', st.room.forbiddenKeyword || '');
    bindRoomPresetModal(ui);
    loadRoomPresets(ui);
    refreshRoomPresetForbidden(ui);
}
function syncRoomPresetUi(st) {
    const ui = roomPresetUi;
    if (!ui) return;
    const mode = st ? normMode(st.mode) : '';
    const hostOk = !!(st && st.id === ui.accountId && roomPresetRoomKey(st) === ui.roomKey &&
        st.room && st.room.selfIsHost && mode !== 'offline' && mode !== 'full');
    if (!hostOk) {
        closeModal();
        toast('已不再是该房间的房主或房间已切换，房间预设已关闭');
        return;
    }
    const cur = $('rp-current');
    if (cur) cur.innerHTML = roomPresetCurrentHtml(st);
    if (!ui.busy && !ui.listLoading && !ui.listError && ui.matchSig !== roomPresetMatchSig(st)) renderRoomPresetList(ui);
}
function readRoomPresetForm() {
    const nameEl = $('rp-preset-name'), roomEl = $('rp-room-name'), descEl = $('rp-room-desc'), keywordEl = $('rp-forbidden-keyword');
    if (!nameEl || !roomEl || !descEl || !keywordEl) return { error: '表单不可用，请关闭后重试' };
    const name = nameEl.value.trim();
    if (!name) return { error: '请填写预设名称', field: nameEl };
    if (name.length > 60) return { error: '预设名称不能超过 60 个字符', field: nameEl };
    const roomName = roomEl.value.trim();
    if (!roomName) return { error: '房间名不能为空', field: roomEl };
    if (roomName.length > 20) return { error: '房间名不能超过 20 个字符', field: roomEl };
    const description = descEl.value.replace(/\r\n?/g, '\n').trim();
    if (description.length > 1000) return { error: '房间简介不能超过 1000 个字符', field: descEl };
    const forbiddenKeyword = keywordEl.value.trim();
    if (forbiddenKeyword && (forbiddenKeyword.length < 2 || forbiddenKeyword.length > 20)) {
        return { error: '名称违禁词需为 2–20 个字符（留空表示关闭）', field: keywordEl };
    }
    return { value: { name, roomName, description, forbiddenKeyword } };
}
async function roomPresetConfirm(ui, message, opts) {
    if (roomPresetUi !== ui || ui.busy || ui.confirmBusy) return false;
    ui.confirmBusy = true;
    try {
        return await uiConfirm(message, opts || {});
    } finally {
        ui.confirmBusy = false;
    }
}
function editRoomPresetInForm(ui, id) {
    if (roomPresetUi !== ui || ui.busy) return;
    const item = ui.presets.find(p => p && p.id === id);
    if (!item) return;
    fillRoomPresetForm(item.name, item.roomName, item.description, item.forbiddenKeyword);
    setRoomPresetStatus(ui, '已载入预设「' + item.name + '」，可修改后保存覆盖。', 'info');
    const nameEl = $('rp-preset-name');
    if (nameEl) {
        try { nameEl.focus(); nameEl.scrollIntoView({ block: 'nearest' }); } catch { /* 忽略 */ }
    }
}
async function saveRoomPresetFromModal(ui) {
    if (roomPresetUi !== ui || ui.busy) return;
    if (ui.listLoading) {
        setRoomPresetStatus(ui, '正在加载预设列表，请稍候…', 'info');
        return;
    }
    const draft = readRoomPresetForm();
    if (draft.error) {
        setRoomPresetStatus(ui, draft.error, 'error');
        toast(draft.error);
        if (draft.field) { try { draft.field.focus(); } catch { /* 忽略 */ } }
        return;
    }
    const existing = ui.presets.find(p => p && p.name === draft.value.name);
    if (existing) {
        const ok = await roomPresetConfirm(ui, '已存在同名预设「' + existing.name + '」。\n保存会用当前填写的内容覆盖它（不会修改当前房间）。', { title: '覆盖保存预设', okText: '覆盖保存' });
        if (!ok || roomPresetUi !== ui || ui.busy) return;
    }
    setRoomPresetBusy(ui, 'save', '');
    setRoomPresetStatus(ui, '正在保存预设…', 'info');
    const r = await post('/api/room/presets', { action: 'save', accountId: ui.accountId, ...draft.value });
    if (roomPresetUi === ui && r && r.ok) {
        ui.presets = Array.isArray(r.presets) ? r.presets : ui.presets;
        ui.listLoading = false;
        ui.listError = '';
        roomPresetLoadSeq++;
    }
    setRoomPresetBusy(ui, '', '');
    if (!r || !r.ok) {
        const msg = (r && r.error) || '未知错误';
        setRoomPresetStatus(ui, '保存预设失败：' + msg, 'error');
        toast('保存预设失败：' + msg);
        return;
    }
    const savedName = (r.preset && r.preset.name) || draft.value.name;
    if (roomPresetUi === ui) {
        fillRoomPresetForm(draft.value.name, draft.value.roomName, draft.value.description, draft.value.forbiddenKeyword);
        setRoomPresetStatus(ui, (r.created === false ? '已更新预设「' : '已保存预设「') + savedName + '」', 'ok');
    }
    toast(r.created === false ? '已覆盖保存预设「' + savedName + '」' : '已保存房间预设「' + savedName + '」');
}
async function applyRoomPresetFromModal(ui, id) {
    if (roomPresetUi !== ui || ui.busy) return;
    const item = ui.presets.find(p => p && p.id === id);
    if (!item) return;
    const st = roomPresetHostState();
    if (!st) {
        setRoomPresetStatus(ui, '只有当前房间的房主可以应用预设', 'error');
        toast('只有当前房间的房主可以应用预设');
        return;
    }
    const oldName = String(st.room.name || '');
    const oldDesc = String(st.room.description || '');
    const oldKwLoaded = st.room.forbiddenKeywordLoaded === true;
    const oldKw = oldKwLoaded ? String(st.room.forbiddenKeyword || '') : '';
    const newKw = String(item.forbiddenKeyword || '');
    if (oldName === item.roomName && oldDesc === item.description && oldKwLoaded && oldKw === newKw) {
        toast('当前房间已与预设「' + item.name + '」一致');
        return;
    }
    const lines = [];
    if (oldName !== item.roomName) lines.push('房名：' + (oldName || '（空）') + ' → ' + item.roomName);
    if (oldDesc !== item.description) {
        const from = oldDesc ? '当前 ' + oldDesc.length + ' 字' : '当前无简介';
        const to = item.description ? '「' + roomPresetPreview(item.description, 80) + '」（' + item.description.length + ' 字）' : '（清空）';
        lines.push('简介：' + from + ' → ' + to);
    }
    if (!oldKwLoaded) {
        lines.push('名称违禁词：将设为' + (newKw ? '「' + newKw + '」' : '（关闭）'));
    } else if (oldKw !== newKw) {
        lines.push('名称违禁词：' + (oldKw || '（关闭）') + ' → ' + (newKw || '（关闭）'));
    }
    const ok = await roomPresetConfirm(ui,
        '确定把预设「' + item.name + '」应用到当前房间吗？\n\n' + lines.join('\n') +
        '\n\n会直接修改当前房间；房名、简介和名称违禁词依次保存，遇官方限速或网络抖动时可能需要等待。',
        { title: '应用房间预设', okText: '应用' });
    if (!ok || roomPresetUi !== ui || ui.busy) return;
    if (!roomPresetHostState()) {
        setRoomPresetStatus(ui, '只有当前房间的房主可以应用预设', 'error');
        toast('只有当前房间的房主可以应用预设');
        return;
    }
    setRoomPresetBusy(ui, 'apply', item.id);
    setRoomPresetStatus(ui, '正在应用预设「' + item.name + '」，请稍候…（遇官方限速会自动等待重试）', 'info');
    const r = await post('/api/room/presets', { action: 'apply', accountId: ui.accountId, id: item.id });
    const okRes = !!(r && r.ok);
    if (okRes && S.state && S.accountId === ui.accountId && S.state.room && roomPresetRoomKey(S.state) === ui.roomKey) {
        S.state.room.name = item.roomName;
        S.state.room.description = item.description;
        S.state.room.forbiddenKeyword = newKw;
        S.state.room.forbiddenKeywordLoaded = true;
        if (!S.hostEditing) {
            renderTopRoom(S.state);
            renderRoomInfo(S.state);
            renderHostOptions(S.state);
        }
    }
    setRoomPresetBusy(ui, '', '');
    if (okRes) {
        if (roomPresetUi === ui) {
            if (S.state) syncRoomPresetUi(S.state);
            if (roomPresetUi === ui) {
                fillRoomPresetForm(item.name, item.roomName, item.description, newKw);
                setRoomPresetStatus(ui, '已应用预设「' + item.name + '」', 'ok');
            }
        }
        toast('已应用房间预设「' + item.name + '」');
        setTimeout(refreshState, 1500);
        setTimeout(refreshState, 5000);
        return;
    }
    const msg = (r && r.error) || '未知错误';
    setRoomPresetStatus(ui, '应用预设失败：' + msg, 'error');
    toast('应用预设失败：' + msg);
    // 多项依次提交，可能只成功了前几项：立即拉取权威状态，避免界面停留在半应用状态。
    refreshState();
}
async function deleteRoomPresetFromModal(ui, id) {
    if (roomPresetUi !== ui || ui.busy) return;
    const item = ui.presets.find(p => p && p.id === id);
    if (!item) return;
    const ok = await roomPresetConfirm(ui, '确定删除预设「' + item.name + '」吗？\n\n只会删除这条预设，不会修改当前房间。', { title: '删除房间预设', okText: '删除', danger: true });
    if (!ok || roomPresetUi !== ui || ui.busy) return;
    setRoomPresetBusy(ui, 'delete', item.id);
    setRoomPresetStatus(ui, '正在删除预设「' + item.name + '」…', 'info');
    const r = await post('/api/room/presets', { action: 'delete', accountId: ui.accountId, id: item.id });
    if (roomPresetUi === ui && r && r.ok) {
        ui.presets = Array.isArray(r.presets) ? r.presets : ui.presets.filter(p => p && p.id !== item.id);
        roomPresetLoadSeq++;
    }
    setRoomPresetBusy(ui, '', '');
    if (!r || !r.ok) {
        const msg = (r && r.error) || '未知错误';
        setRoomPresetStatus(ui, '删除预设失败：' + msg, 'error');
        toast('删除预设失败：' + msg);
        return;
    }
    if (roomPresetUi === ui) {
        const nameEl = $('rp-preset-name');
        if (nameEl && nameEl.value.trim() === item.name) nameEl.value = '';
        setRoomPresetStatus(ui, '已删除预设「' + item.name + '」', 'ok');
    }
    toast('已删除房间预设「' + item.name + '」');
}

async function init() {
    // 先注册客户端 data/fonts 中的导入字体（旧 IndexedDB 字体会自动迁移），再应用已保存的字体设置
    await loadImportedFonts();
    bindAppearance();
    bindNpBar();
    bindMediaBar();
    bindMobileKeyboardViewport();
    // 顶栏状态栏按屏幕宽度切换精简文案（手机端：左侧细长条按钮 + 右侧「显示 N 条 · 状态」）
    updateComposerPlaceholder();
    updateLoadOlderBtn();
    bindChatScrollRail();
    bindChatAlertEvents();
    {
        let narrow = isNarrowChatBar();
        window.addEventListener('resize', () => {
            const now = isNarrowChatBar();
            if (now !== narrow) {
                narrow = now;
                // 尺寸变化后若原本停在最新位置，继续保持贴底
                if (S.stickBottom) { const box = $('talks'); if (box) box.scrollTop = box.scrollHeight; }
                updateComposerPlaceholder();
                updateLoadOlderBtn();
                syncMobileRailUi();
            }
        });
    }

    // 全局点击：关闭右键菜单 / data-close
    document.addEventListener('click', ev => {
        const t = ev.target;
        if (!(t && t.closest && t.closest('#ctxMenu'))) closeCtxMenu();
        const c = t && t.closest ? t.closest('[data-close]') : null;
        if (c) {
            const el = $(c.getAttribute('data-close'));
            if (el) el.classList.remove('open');
        }
    });
    window.addEventListener('keydown', ev => {
        if (ev.key === 'Escape') {
            hideMentionPopup();
            closeCtxMenu(); closeModal();
            toggleLoungeLangMenu(false);
            $('loungeMask').classList.remove('open');
            $('appearanceMask').classList.remove('open');
            flushPendingListsAutoSaves();
            $('drawer').classList.remove('open');
            $('musicDrawer').classList.remove('open');
            if (S.railOverlay || S.railPinned) { S.railOverlay = false; S.railPinned = false; syncMobileRailUi(); }
            if (document.querySelector('main.side-open')) setSideOpen(false, true);
        }
    });
    window.addEventListener('blur', closeCtxMenu);
    bindUiDialog();
    bindUpdateModal();
    if ($('modalMask')) $('modalMask').addEventListener('click', ev => { if (ev.target === $('modalMask')) closeModal(); });
    if ($('loungeMask')) $('loungeMask').addEventListener('click', ev => { if (ev.target === $('loungeMask')) $('loungeMask').classList.remove('open'); });
    if ($('appearanceMask')) $('appearanceMask').addEventListener('click', ev => { if (ev.target === $('appearanceMask')) $('appearanceMask').classList.remove('open'); });

    // 左侧竖条
    if ($('btnAddAcct')) $('btnAddAcct').onclick = openAddAccountModal;

    // 手机端：左上角账号名切换固定账号栏；遮罩关闭覆盖式拉开页；左缘右滑打开/左滑关闭
    if ($('profileName')) {
        $('profileName').addEventListener('click', () => { if (isNarrowChatBar()) toggleMobileRailPinned(); });
        $('profileName').addEventListener('keydown', ev => {
            if (!isNarrowChatBar()) return;
            if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggleMobileRailPinned(); }
        });
    }
    if ($('railBackdrop')) $('railBackdrop').addEventListener('click', () => { closeMobileRailOverlay(); });
    {
        let railSwipe = null;
        document.addEventListener('touchstart', ev => {
            if (!isNarrowChatBar() || !ev.touches || ev.touches.length !== 1) { railSwipe = null; return; }
            const t = ev.touches[0];
            if (!t) return;
            if (S.railOverlay && t.clientX <= 84) railSwipe = { mode: 'close', x: t.clientX, y: t.clientY };
            else if (!S.railFirstEntry && !S.railPinned && !S.railOverlay && t.clientX <= 30) railSwipe = { mode: 'open', x: t.clientX, y: t.clientY };
            else railSwipe = null;
        }, { passive: true });
        document.addEventListener('touchmove', ev => {
            if (!railSwipe || !ev.touches || !ev.touches.length) return;
            const t = ev.touches[0];
            const dx = t.clientX - railSwipe.x, dy = t.clientY - railSwipe.y;
            if (Math.abs(dy) > 46 && Math.abs(dy) >= Math.abs(dx)) { railSwipe = null; return; }
            if (railSwipe.mode === 'open' && dx >= 40) {
                railSwipe = null;
                const m = document.querySelector('main');
                if (m && m.classList.contains('side-open')) setSideOpen(false, true);
                S.railPinned = false;
                S.railOverlay = true;
                syncMobileRailUi();
            } else if (railSwipe.mode === 'close' && dx <= -34) {
                railSwipe = null;
                closeMobileRailOverlay();
            }
        }, { passive: true });
        document.addEventListener('touchend', () => { railSwipe = null; }, { passive: true });
        document.addEventListener('touchcancel', () => { railSwipe = null; }, { passive: true });
    }

    // 右侧房间栏：手机端从右缘向左滑展开，展开后在抽屉内向右滑收起
    {
        let sideSwipe = null;
        document.addEventListener('touchstart', ev => {
            if (!isNarrowChatBar() || !ev.touches || ev.touches.length !== 1) { sideSwipe = null; return; }
            const t = ev.touches[0];
            if (!t) { sideSwipe = null; return; }
            const main = document.querySelector('main');
            const open = !!(main && main.classList.contains('side-open'));
            if (!open && t.clientX >= window.innerWidth - 36) {
                sideSwipe = { mode: 'open', x: t.clientX, y: t.clientY };
            } else if (open) {
                const side = $('side');
                const rect = side && side.getBoundingClientRect();
                if (rect && t.clientX >= rect.left - 24) sideSwipe = { mode: 'close', x: t.clientX, y: t.clientY };
                else sideSwipe = null;
            } else {
                sideSwipe = null;
            }
        }, { passive: true });
        document.addEventListener('touchmove', ev => {
            if (!sideSwipe || !ev.touches || !ev.touches.length) return;
            const t = ev.touches[0];
            const dx = t.clientX - sideSwipe.x, dy = t.clientY - sideSwipe.y;
            if (Math.abs(dy) > 46 && Math.abs(dy) >= Math.abs(dx)) { sideSwipe = null; return; }
            if (sideSwipe.mode === 'open' && dx <= -36 && Math.abs(dx) > Math.abs(dy) * 1.2) {
                sideSwipe = null;
                setSideOpen(true, true);
            } else if (sideSwipe.mode === 'close' && dx >= 36 && Math.abs(dx) > Math.abs(dy) * 1.2) {
                sideSwipe = null;
                setSideOpen(false, true);
            }
        }, { passive: true });
        document.addEventListener('touchend', () => { sideSwipe = null; }, { passive: true });
        document.addEventListener('touchcancel', () => { sideSwipe = null; }, { passive: true });
    }

    // 顶栏
    if ($('btnConfig')) $('btnConfig').onclick = openConfig;
    if ($('btnDrawerClose')) $('btnDrawerClose').onclick = () => { flushPendingListsAutoSaves(); $('drawer').classList.remove('open'); };
    if ($('btnMusicClose')) $('btnMusicClose').onclick = () => $('musicDrawer').classList.remove('open');
    if ($('btnMusic')) $('btnMusic').onclick = openMusicDrawer;
    if ($('m-sync-listen')) $('m-sync-listen').onchange = async () => {
        const chk = $('m-sync-listen');
        const on = !!chk.checked;
        const r = await post('/api/client/config', { syncListen: on });
        if (!r.ok) {
            chk.checked = !on;
            toast('同步听设置失败：' + (r.error || ''));
            return;
        }
        if (S.state) S.state.client = { ...(S.state.client || {}), syncListen: on };
        npIdleExpanded = false;
        updateNpBar();
        toast(on ? '已开启全局同步听' : '已关闭全局同步听（所有房间）');
        refreshState();
    };
    document.querySelectorAll('.music-tab').forEach(b => {
        b.onclick = () => switchMusicTab(b.getAttribute('data-music-tab'));
    });
    if ($('btnLounge')) $('btnLounge').onclick = openLoungeModal;
    if ($('btnLoungeCreate')) $('btnLoungeCreate').onclick = openCreateRoomModal;

    // 聊天
    if ($('dmChipClear')) $('dmChipClear').onclick = clearDmTarget;
    if ($('btnLoadOlder')) $('btnLoadOlder').onclick = onLoadOlderClick;
    if ($('btnChatBottom')) $('btnChatBottom').onclick = scrollTalksToLatest;
    if ($('btnChatNew')) $('btnChatNew').onclick = () => scrollTalksToLatest();
    if ($('talks')) {
        let talkScrollRaf = 0;
        $('talks').addEventListener('scroll', () => {
            if (talkScrollRaf) return;
            talkScrollRaf = requestAnimationFrame(() => {
                talkScrollRaf = 0;
                const box = $('talks');
                if (!box) return;
                S.stickBottom = talksAtBottom(box);
                if (S.stickBottom && S.unreadNew) setUnreadNew(0);
                updateLoadOlderBtn();
            });
        }, { passive: true });
    }
    if ($('btnSend')) $('btnSend').onclick = sendChat;
    if ($('msgInput')) bindMentionPopup();
    if ($('btnImage') || $('msgInput')) bindImageHost();
    preloadSfx();

    // 右侧 bot 控制
    if ($('btnAI')) $('btnAI').onclick = () => {
        const on = !!(S.state && S.state.ai && S.state.ai.enabled);
        aiAction(on ? 'disable' : 'enable', on ? 'AI 引擎已关闭（聊天仍会记录，定时播报照常）' : 'AI 引擎已开启');
    };
    if ($('btnAutoSend')) $('btnAutoSend').onclick = () => aiAction('autoSend', r => '自动回复已' + (r && S.state && S.state.ai && S.state.ai.autoSend === false ? '关闭' : '切换'));
    if ($('btnMeMode')) $('btnMeMode').onclick = cycleComposeMode;
    if ($('btnSummary')) $('btnSummary').onclick = () => {
        if (S.state && S.state.mode === 'offline') { toast('账号已下线'); return; }
        aiAction('summary', '已触发日总结 / AI 日记生成');
    };
    if ($('btnClear')) $('btnClear').onclick = async () => {
        if (!(await uiConfirm('确定清空当前 bot 账号的 AI 上下文记忆？\n\n只清空 AI 记忆（_mem），不会删除聊天记录。', { title: '清空 AI 记忆', okText: '清空', danger: true }))) return;
        aiAction('clear', '已清空 AI 上下文记忆（聊天记录保留）');
    };
    if ($('btnLeave')) $('btnLeave').onclick = async () => {
        if (!S.accountId) return;
        const r = await post('/api/room', { action: 'leave', accountId: S.accountId });
        if (!r.ok) { toast('离开失败：' + (r.error || '')); return; }
        toast('正在离开房间…');
        setTimeout(refreshState, 1200);
    };
    if ($('btnProfiles')) $('btnProfiles').onclick = () => showView('profiles', '🧠 人物侧写');
    if ($('btnDaily')) $('btnDaily').onclick = () => showView('daily', '📅 日总结');
    if ($('btnDiaries')) $('btnDiaries').onclick = () => showView('diaries', '📔 AI 日记');

    // 房主：双击房间名 / 人数 / 简介行内修改（房间侧栏 + 顶栏）
    const hostEditDblclick = (ev) => {
        const target = ev.target && ev.target.closest ? ev.target.closest('[data-host-edit]') : null;
        if (!target) return;
        if (!S.state || !S.state.room || !S.state.room.selfIsHost) return;
        ev.preventDefault();
        beginHostEdit(target.getAttribute('data-host-edit'), target);
    };
    if ($('hostOptDj')) $('hostOptDj').onchange = (ev) => saveHostSettings('dj', !!ev.target.checked);
    if ($('hostOptKnock')) $('hostOptKnock').onchange = (ev) => saveHostSettings('knock', !!ev.target.checked);
    if ($('welcomeSave')) $('welcomeSave').onclick = () => {
        if (!S.welcomeEditDirty || S.hostSaving) return;
        saveHostSettings('welcome', $('welcomeMessage') ? $('welcomeMessage').value : '');
    };
    if ($('welcomeMessage')) {
        $('welcomeMessage').addEventListener('input', onWelcomeDraftInput);
        $('welcomeMessage').addEventListener('blur', () => {
            if (S.state && !S.welcomeEditDirty) renderHostGreeting(S.state);
        });
        $('welcomeMessage').addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
                ev.preventDefault();
                if (!S.welcomeEditDirty || S.hostSaving) return;
                saveHostSettings('welcome', ev.currentTarget.value);
            }
        });
    }
    if ($('forbiddenSave')) $('forbiddenSave').onclick = () => {
        if (!S.forbiddenEditDirty || S.hostSaving) return;
        saveHostSettings('forbidden', $('forbiddenKeyword') ? $('forbiddenKeyword').value : '');
    };
    if ($('forbiddenKeyword')) {
        $('forbiddenKeyword').addEventListener('input', onForbiddenDraftInput);
        $('forbiddenKeyword').addEventListener('blur', () => {
            if (S.state && !S.forbiddenEditDirty) renderHostForbidden(S.state);
        });
        $('forbiddenKeyword').addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter' && !ev.isComposing) {
                ev.preventDefault();
                if (!S.forbiddenEditDirty || S.hostSaving) return;
                saveHostSettings('forbidden', ev.currentTarget.value);
            }
        });
    }
    if ($('hostOptHideEarly')) $('hostOptHideEarly').onclick = async () => {
        const st = S.state;
        if (!st || !st.room || !st.room.selfIsHost) { toast('当前账号不是房主'); return; }
        if (!(await uiConfirm('确定对新成员隐藏早期消息？\n\n从现在起加入的成员将看不到此前发布的消息，此操作不可撤销。', { title: '隐藏早期消息', okText: '确定隐藏', danger: true }))) return;
        saveHostSettings('history-marker', true);
    };
    if ($('roomInfo')) {
        $('roomInfo').addEventListener('dblclick', hostEditDblclick);
        $('roomInfo').addEventListener('click', (ev) => {
            const greetingBtn = ev.target && ev.target.closest ? ev.target.closest('#btnHostGreeting') : null;
            if (greetingBtn) {
                ev.preventDefault();
                ev.stopPropagation();
                const st = S.state;
                if (!st || !st.room || !st.room.selfIsHost) { toast('当前账号不是房主'); return; }
                S.welcomePanelOpen = !S.welcomePanelOpen;
                if (!S.welcomePanelOpen) S.welcomeLoadError = '';
                if (S.welcomePanelOpen) {
                    S.forbiddenPanelOpen = false;
                    S.forbiddenLoading = false;
                    S.forbiddenLoadError = '';
                    S.forbiddenRefreshSeq = (S.forbiddenRefreshSeq || 0) + 1;
                    renderHostForbidden(st);
                }
                renderHostGreeting(st);
                if (S.welcomePanelOpen) {
                    const input = $('welcomeMessage');
                    if (input && !input.disabled) { try { input.focus(); } catch { /* 忽略 */ } }
                    refreshHostWelcomeOnOpen();
                }
                return;
            }
            const forbiddenBtn = ev.target && ev.target.closest ? ev.target.closest('#btnRoomForbidden') : null;
            if (forbiddenBtn) {
                ev.preventDefault();
                ev.stopPropagation();
                const st = S.state;
                if (!st || !st.room || !st.room.selfIsHost) { toast('当前账号不是房主'); return; }
                S.forbiddenPanelOpen = !S.forbiddenPanelOpen;
                if (S.forbiddenPanelOpen) {
                    S.welcomePanelOpen = false;
                    renderHostGreeting(st);
                } else {
                    S.forbiddenLoading = false;
                    S.forbiddenLoadError = '';
                    S.forbiddenRefreshSeq = (S.forbiddenRefreshSeq || 0) + 1;
                }
                renderHostForbidden(st);
                if (S.forbiddenPanelOpen) {
                    const input = $('forbiddenKeyword');
                    if (input && !input.disabled) { try { input.focus(); } catch { /* 忽略 */ } }
                    refreshHostForbiddenOnOpen();
                }
                return;
            }
            const presetBtn = ev.target && ev.target.closest ? ev.target.closest('#btnRoomPresets') : null;
            if (presetBtn) {
                ev.preventDefault();
                ev.stopPropagation();
                openRoomPresetsModal();
                return;
            }
            const btn = ev.target && ev.target.closest ? ev.target.closest('[data-copy-room-id]') : null;
            if (!btn) return;
            ev.preventDefault();
            ev.stopPropagation();
            const id = btn.getAttribute('data-copy-room-id') || '';
            if (!id) { toast('当前没有可复制的房间 ID'); return; }
            copyText(id);
        });
    }
    if ($('roomName')) $('roomName').addEventListener('dblclick', hostEditDblclick);

    // 音乐抽屉
    if ($('btnMusicSearch')) $('btnMusicSearch').onclick = musicSearch;
    if ($('m-keyword')) $('m-keyword').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); musicSearch(); } });
    if ($('m-auth-netease')) $('m-auth-netease').onclick = (ev) => startMusicAuth('netease', '', ev.currentTarget);
    if ($('m-auth-qq')) $('m-auth-qq').onclick = (ev) => startMusicAuth('qq', 'qq', ev.currentTarget);
    if ($('m-auth-wechat')) $('m-auth-wechat').onclick = (ev) => startMusicAuth('qq', 'wechat', ev.currentTarget);
    if ($('m-autoplay')) $('m-autoplay').onchange = async () => {
        const r = await post('/api/music/config', { accountId: S.accountId, autoPlay: $('m-autoplay').checked });
        if (!r.ok) { toast('保存失败：' + (r.error || '')); refreshState(); }
    };
    if ($('m-direct')) $('m-direct').onchange = async () => {
        const r = await post('/api/music/config', { accountId: S.accountId, directMode: $('m-direct').checked });
        if (!r.ok) { toast('保存失败：' + (r.error || '')); refreshState(); }
    };
    if ($('m-fm-roam')) $('m-fm-roam').onchange = async () => {
        const chk = $('m-fm-roam');
        const on = !!chk.checked;
        const r = await post('/api/music/config', { accountId: S.accountId, fmRoam: on });
        if (!r.ok) {
            chk.checked = !on;
            toast('保存失败：' + (r.error || ''));
            refreshState();
            return;
        }
        S.fmRoamEnabled = on;
        if (!on) S.fmEnabled = false;
        toast(on ? 'FM 漫游总开关已开启' : 'FM 漫游总开关已关闭');
        refreshState();
    };
    if ($('loungeShowDetail')) $('loungeShowDetail').onchange = () => {
        try { localStorage.setItem(LOUNGE_DETAIL_KEY, $('loungeShowDetail').checked ? '1' : '0'); } catch { /* 忽略 */ }
        renderLoungeRooms();
    };
    if ($('btnLoungeSort')) $('btnLoungeSort').onclick = () => {
        const next = nextLoungeSortMode(loungeSortMode());
        try { localStorage.setItem(LOUNGE_SORT_KEY, next); } catch { /* 忽略 */ }
        updateLoungeSortButton();
        renderLoungeRooms();
        toast(next === 'native' ? '已切换为 DRRR 原生排序' : (next === 'region' ? '已按地区排序' : (next === 'shortest' ? '按开房时长排序：最短 → 最长' : '按开房时长排序：最长 → 最短')));
    };
    if ($('btnLoungeLang')) $('btnLoungeLang').onclick = (ev) => {
        ev.stopPropagation();
        toggleLoungeLangMenu();
    };
    document.addEventListener('click', (ev) => {
        if (ev.target && ev.target.closest && ev.target.closest('.lounge-lang-filter')) return;
        toggleLoungeLangMenu(false);
    });
    updateLoungeSortButton();
    updateLoungeLangButton();
    if ($('btnFm')) $('btnFm').onclick = async () => {
        if (!S.accountId) return;
        if (!S.fmRoamEnabled) { toast('请先在音乐点播中勾选「FM 漫游总开关」'); return; }
        const on = !S.fmEnabled;
        const r = await post('/api/music/fm', { accountId: S.accountId, on });
        if (!r.ok) { toast('FM 操作失败：' + (r.error || '')); return; }
        toast(on ? 'FM 漫游已开启' : 'FM 漫游已结束');
        S.fmEnabled = on;
        setTimeout(refreshState, 800);
    };

    initTrays();
    initSideDrawer();
    await loadAccounts();
    // 启动/打开面板时自动检查更新；发现新版本会弹出更新说明弹窗
    checkForUpdateOnStartup();
    if (!S.accounts.length) {
        resetViewState();
        showLoginGate();
        return;
    }
    let wanted = null;
    try { wanted = localStorage.getItem(CURRENT_ACCOUNT_KEY); } catch { /* 忽略 */ }
    // 初次进入且本地没有已选账号 → 手机端左侧账号栏保持固定显示；选择账号后收起
    S.railFirstEntry = !wanted;
    S.accountId = wanted && S.accounts.some(a => a.id === wanted) ? wanted : S.accounts[0].id;
    renderAccounts();
    syncMobileRailUi();
    connectSoundStream();
    connectStream(S.accountId);
}

// 脚本在 </body> 前加载，DOM 已就绪
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
