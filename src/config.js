// ======================================================
// src/config.js —— 多账号配置默认值与合并工具
// ======================================================
'use strict';

const { DEFAULT_PERSONA, DEFAULT_API_BASE } = require('./ai');
const personal = require('./personal');
const { isAvatarPaletteId } = require('./public/avatar-palettes.js');
const BotCommands = require('./public/bot-commands.js');
const BotEvents = require('./public/bot-events.js');
const Members = require('./members.js');

/** 头像配色预设 id（空 = 默认配色「深海」；非法值归一化为空） */
function normalizeAvatarPalette(v) {
    const s = String(v == null ? '' : v).trim();
    return isAvatarPaletteId(s) ? s : '';
}

/** 账号运行模式（持久化到 config.json，重启后保持）：online / half / full / offline；旧版 standby 迁移为 half，非法值回落 online */
function normalizeAccountMode(mode) {
    if (mode === 'standby') return 'half';
    return ['online', 'half', 'full', 'offline'].includes(mode) ? mode : 'online';
}

/** 兼容保留的旧“房间轮询间隔”（毫秒）：默认 12 秒，5 秒～1 小时；仍保存/回传，但不再驱动周期房间请求 */
const DEFAULT_POLL_INTERVAL_MS = 12000;
const POLL_INTERVAL_MIN_MS = 5000;
const POLL_INTERVAL_MAX_MS = 3600000;
function normalizePollIntervalMs(value, fallback = DEFAULT_POLL_INTERVAL_MS) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return fallback;
    return Math.min(POLL_INTERVAL_MAX_MS, Math.max(POLL_INTERVAL_MIN_MS, Math.round(n)));
}

function defaultAccountInfo() {
    return { name: '', tripcode: '', icon: 'kanra', language: 'zh-CN', device: 'desktop' };
}

function defaultRoom() {
    return { id: '', name: '', autoJoinFirstRoom: false, autoRejoin: true };
}

/** 音乐设置：autoPlay = 是否响应聊天里的「/点播 歌名」；聊天账号默认关闭，bot 账号默认开启；fmRoam = FM 漫游总开关，默认关闭 */
function defaultMusic(autoPlay = true) {
    return { autoPlay: !!autoPlay, directMode: true, requestCooldownSec: 5, fmRoam: false };
}

/** 账号聊天区背景：颜色背景（模式 1）与右下角账号名文字（模式 2）可叠加，各自独立开关 */
function defaultBackground() {
    return {
        colorOn: false,
        color: '#14121a',
        textOn: false,
        textColor: '',      // 空 = 自动（比背景稍暗但可见）
        textOpacity: 0.9,   // 0 ~ 1
        textSize: 42        // px
    };
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
function normalizeHex(v, fallback = '') {
    const s = String(v || '').trim();
    return HEX_RE.test(s) ? s.toLowerCase() : fallback;
}

// 对话框左下角的发言模式：大字普通消息 / 轻言轻语（loudness=3） / /me 动作消息。
// 旧配置没有 composeMode 时沿用 ai.meMode（bot 默认轻言轻语，chat 默认大字）。
const COMPOSE_MODES = ['normal', 'quiet', 'action'];
function normalizeComposeMode(value, legacyMeMode = false) {
    const v = String(value == null ? '' : value).trim().toLowerCase();
    if (COMPOSE_MODES.includes(v)) return v;
    return legacyMeMode ? 'quiet' : 'normal';
}
function nextComposeMode(value, legacyMeMode = false) {
    const cur = normalizeComposeMode(value, legacyMeMode);
    return COMPOSE_MODES[(COMPOSE_MODES.indexOf(cur) + 1) % COMPOSE_MODES.length];
}

// 定时播报样式：普通大字 / 轻言轻语（loudness=3） / /me 动作消息。
// 旧配置没有 hourlyStyle 时按旧 meMode 的语义迁移（bot 默认轻言轻语，chat 默认普通）。
const HOURLY_STYLES = ['normal', 'quiet', 'action'];
function normalizeHourlyStyle(value, fallback = 'normal') {
    const v = String(value == null ? '' : value).trim().toLowerCase();
    if (HOURLY_STYLES.includes(v)) return v;
    const fb = String(fallback == null ? '' : fallback).trim().toLowerCase();
    return HOURLY_STYLES.includes(fb) ? fb : 'normal';
}

/** 规范化背景设置：兼容旧版 {mode:'default'|'color'|'text'}，新版权限为 colorOn / textOn 叠加 */
function normalizeBackground(raw, fallback) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const fb = fallback && typeof fallback === 'object' ? fallback : defaultBackground();
    const legacyMode = ['default', 'color', 'text'].includes(src.mode) ? src.mode : '';
    const fbLegacy = ['default', 'color', 'text'].includes(fb.mode) ? fb.mode : '';
    const colorOn = src.colorOn !== undefined
        ? !!src.colorOn
        : (legacyMode ? (legacyMode === 'color' || legacyMode === 'text') : !!fb.colorOn);
    const textOn = src.textOn !== undefined
        ? !!src.textOn
        : (legacyMode ? legacyMode === 'text' : !!fb.textOn);
    const color = normalizeHex(src.color, normalizeHex(fb.color, '#14121a'));
    const textColor = src.textColor !== undefined
        ? normalizeHex(src.textColor, '')
        : normalizeHex(fb.textColor, '');
    let opacity = src.textOpacity !== undefined ? Number(src.textOpacity) : Number(fb.textOpacity);
    if (!Number.isFinite(opacity)) opacity = 0.9;
    opacity = Math.max(0, Math.min(1, opacity));
    let size = src.textSize !== undefined ? Number(src.textSize) : Number(fb.textSize);
    if (!Number.isFinite(size)) size = 42;
    size = Math.max(8, Math.min(200, Math.round(size)));
    return { colorOn, color, textOn, textColor, textOpacity: opacity, textSize: size };
}

function defaultBotAI() {
    return {
        apiKey: '',
        apiBase: DEFAULT_API_BASE,
        model: 'glm-4-flash',
        options: {},          // 额外请求体参数（例如豆包: { thinking: { type: 'disabled' } }）
        // 多 AI 列表；旧配置没有 ais 时会从上面的单模型字段自动合成一项。
        ais: [],
        nicknames: [],        // 昵称列表：被点名也会触发回复
        persona: DEFAULT_PERSONA,
        trigger: { mention: true, prefixes: ['/聊'], all: false, probability: 0 },
        mentionOnly: false,
        replyOnly: false,      // AI 只回复主人与成员表里带「AI 回复」标签的成员
        musicAuthOnly: false,  // 仅主人与成员表里带「点歌」标签的成员可使用点歌/音乐指令
        cooldownSec: 0,
        globalCooldownSec: 0,
        contextMessages: 10,
        maxReplyChars: 200,
        ignoreStaleSec: 0,
        ignoreBots: false,
        ignoreDM: false,
        prompts: {
            welcome: '有个叫 "{name}" 的新人进房了。请结合ta的名字，自然而然地吐槽一句，或顺势抖个关于这个名字的冷知识/冷幽默。禁止使用“冷知识：”前缀，字数50字以内。',
            farewell: '有个叫 "{name}" 的人离开了。请结合当前心情，简短地吐槽一句或道个别，字数30字以内。',
            interject: '大家正在聊天，还没人理你。请根据聊天上下文，主动插一句话吐槽或搭话。字数20字以内。'
        },
        toggles: { welcome: false, leave: false, hourly: false, interject: false, guard: true, diary: true },
        bannedWords: '傻逼,垃圾,操你妈,狗东西,fuck',
        hourlyIntervalMin: 30,
        hourlyMode: 'fixed',       // fixed = 本地 0 点起整点网格；interval = 从现在起算
        hourlyJitterMin: 2,        // 仅 interval 模式生效
        hourlyStyle: 'quiet',      // 定时播报样式：normal / quiet / action；旧配置缺省时跟 meMode 迁移
        hourlyMessages: [personal.DEFAULT_HOURLY_PROMPT], // 播报内容池：每行一条，随机抽取一条发送
        interjectChance: 10,
        interjectAdaptive: true,   // 自适应回复：按最近真人消息活跃度调整主动插嘴概率
        diaryTime: '23:57',       // 每天写「日总结 + AI 日记」的时间（24 小时制 HH:MM）
        meMode: true,
        composeMode: 'quiet',   // 输入框左下角发言模式；旧配置缺省时跟随 meMode
        autoSend: true,
        enabled: true,
        commandAliases: {},      // 自定义触发词：{ [commandId]: ['/custom', ...] }，空 = 使用默认指令
        commandReplies: BotCommands.defaultCommandReplies(), // 自定义指令回复：{ [commandId]: 模板字符串 }，空 = 使用默认回执
        commandFailureReplies: BotCommands.defaultCommandFailureReplies(), // 失败回复：{ [commandId]: {enabled,text} }，默认全关留白
        customEvents: BotEvents.defaultCustomEvents() // 自定义事件：{ enabled, rules:[...] }；纯 Bot，独立于 AI 引擎/成员权限/安保
    };
}

function defaultChatAI() {
    // 聊天账号：无 API / 模型 / 人设 / 欢迎 / 插嘴 / 日结，仅保留非 AI 的定时播报
    return {
        enabled: false,
        meMode: false,
        composeMode: 'normal',  // 输入框左下角发言模式（大字 / 轻言轻语 / /me）
        toggles: { hourly: false },
        hourlyIntervalMin: 30,
        hourlyMode: 'fixed',
        hourlyJitterMin: 2,
        hourlyStyle: 'normal',
        hourlyMessages: [personal.DEFAULT_HOURLY_PROMPT]
    };
}

/** 规范化单个 AI 条目（provider 保留所有额外字段，方便 webhook/custom 等高级配置） */
function normalizeAiEntry(raw, idx, legacy = {}) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const p = src.provider && typeof src.provider === 'object' && !Array.isArray(src.provider) ? src.provider : {};
    const provider = { ...p };
    const type = String(provider.type || legacy.type || 'openai').trim() || 'openai';
    provider.type = type;
    if (provider.apiKey === undefined) provider.apiKey = legacy.apiKey || '';
    if (provider.baseUrl === undefined && provider.url === undefined) {
        provider.baseUrl = legacy.baseUrl || (type === 'openai' ? DEFAULT_API_BASE : '');
    }
    if (provider.model === undefined) provider.model = legacy.model || (type === 'openai' ? 'glm-4-flash' : '');
    if (provider.options === undefined) provider.options = legacy.options && typeof legacy.options === 'object' ? legacy.options : {};
    return {
        id: String(src.id || `ai-${idx + 1}`).trim() || `ai-${idx + 1}`,
        name: String(src.name || `AI ${idx + 1}`).trim() || `AI ${idx + 1}`,
        enabled: src.enabled !== false,
        persona: String(src.persona || '').trim(),
        provider
    };
}

/** 规范化 AI 列表；空/缺失时用旧的单模型字段合成一项，保证旧配置能直接继续用 */
function normalizeAiList(list, legacy = {}) {
    const arr = Array.isArray(list) ? list.filter(x => x && typeof x === 'object' && x.provider) : [];
    if (!arr.length) {
        arr.push({
            id: 'default',
            name: '默认 AI',
            enabled: true,
            persona: legacy.persona || DEFAULT_PERSONA,
            provider: {
                type: 'openai',
                baseUrl: legacy.baseUrl || DEFAULT_API_BASE,
                apiKey: legacy.apiKey || '',
                model: legacy.model || 'glm-4-flash',
                options: legacy.options && typeof legacy.options === 'object' ? legacy.options : {}
            }
        });
    }
    return arr.map((x, i) => normalizeAiEntry(x, i));
}

function normalizeStringList(v) {
    if (!Array.isArray(v)) return [];
    const out = [];
    for (const item of v) {
        const s = String(item == null ? '' : item).trim();
        if (s && !out.includes(s)) out.push(s);
    }
    return out;
}

function defaultBotAccount(id = '') {
    return {
        id,
        type: 'bot',
        label: '',
        mode: 'online',       // 运行模式：online / half / full / offline（切换时写入 config.json，重启后保持）
        avatarPalette: '',   // 左侧头像配色预设 id（空 = 默认配色「深海」）
        soundEffects: true,  // 账号级消息提示音开关（配合全局 client.soundEffects 总开关）
        account: defaultAccountInfo(),
        room: defaultRoom(),
        background: defaultBackground(),
        ai: defaultBotAI(),
        music: defaultMusic(),
        members: []   // 统一成员权限：[{ name, tripcode, tags: ['master'|'protect'|'music'|'aiReply'] }]
    };
}

function defaultChatAccount(id = '') {
    return {
        id,
        type: 'chat',
        label: '',
        mode: 'online',       // 运行模式：online / half / full / offline（切换时写入 config.json，重启后保持）
        avatarPalette: '',   // 左侧头像配色预设 id（空 = 默认配色「深海」）
        soundEffects: true,  // 账号级消息提示音开关（配合全局 client.soundEffects 总开关）
        account: defaultAccountInfo(),
        room: defaultRoom(),
        background: defaultBackground(),
        ai: defaultChatAI(),
        music: defaultMusic(personal.CHAT_MUSIC_AUTOPLAY_DEFAULT)
    };
}

function defaultRootConfig() {
    return {
        version: 2,
        client: {
            pollIntervalMs: DEFAULT_POLL_INTERVAL_MS, panelPort: 5151, panelHost: '127.0.0.1', syncListen: true, soundEffects: true, muteKnockSound: false, mentionSound: true, chatQuote: true, useDenparaAvatar: false,
            // 全局网络代理：默认直连；mode = off / system（跟随系统代理）/ manual（手动，url 如 http://127.0.0.1:7890）
            proxy: { mode: 'off', url: '' },
            // 局域网分享：默认关闭；开启后在独立内网端口反代面板，访客只读白名单+脱敏；credential 只存 scrypt 哈希
            lanShare: { enabled: false, port: 8787, requirePassword: true, credential: null },
            // 图床（全局共用）：默认关闭；开启后粘贴/拖拽/选图自动上传，直链填进 URL 栏。
            // 默认地址是 Denpara 专用接口（2o7，公开免密钥），开启即可用，不需要再填任何东西。
            imageHost: {
                enabled: false, type: 'denpara', uploadOnPaste: true, maxBytes: 10 * 1024 * 1024, timeoutMs: 30000,
                custom: { url: 'https://img.2o7.space/api/denpara/v1/upload', method: 'multipart', fileField: 'file', extraFields: {}, headers: {}, respUrlPath: 'url', allowPrivate: false },
                urlTemplate: { value: '', format: '', field: 'format' }
            }
        },
        accounts: []
    };
}

/** 深度合并：以 defaults 的结构为基准，保留 loaded 中的额外字段 */
function deepMerge(defaults, loaded) {
    if (!loaded || typeof loaded !== 'object') return defaults;
    if (Array.isArray(defaults)) return Array.isArray(loaded) ? loaded : defaults;
    const out = { ...defaults };
    if (typeof loaded === 'object' && !Array.isArray(loaded)) {
        for (const k of Object.keys(loaded)) {
            if (!(k in defaults)) out[k] = loaded[k];
        }
    }
    for (const k of Object.keys(defaults)) {
        if (loaded[k] === undefined) continue;
        if (typeof defaults[k] === 'object' && defaults[k] !== null && !Array.isArray(defaults[k])
            && typeof loaded[k] === 'object' && loaded[k] !== null && !Array.isArray(loaded[k])) {
            out[k] = deepMerge(defaults[k], loaded[k]);
        } else {
            out[k] = loaded[k];
        }
    }
    return out;
}

/** 规范化账号对象（按类型套用默认值，补齐新字段；保留旧配置其它字段） */
function normalizeAccountConfig(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const srcAi = src.ai && typeof src.ai === 'object' ? src.ai : {};
    const type = src.type === 'chat' ? 'chat' : 'bot';
    const defaults = type === 'chat' ? defaultChatAccount(src.id || '') : defaultBotAccount(src.id || '');
    const rawBg = src.background && typeof src.background === 'object' ? src.background : null;
    const acc = deepMerge(defaults, src);
    acc.type = type;
    acc.mode = normalizeAccountMode(acc.mode);
    if (!acc.id) acc.id = src.id || '';
    if (!acc.ai || typeof acc.ai !== 'object') acc.ai = {};
    if (type === 'bot') {
        // 统一成员权限：旧 whitelist / masterTripcode / commandWhitelist / replyTripcodes / replyNames
        // 只在首次迁移（账号配置里还没有 members）时并入；迁移后旧字段一律不再保存。
        const hadMembers = Object.prototype.hasOwnProperty.call(src, 'members') && Array.isArray(src.members);
        if (hadMembers) {
            acc.members = Members.sanitizeMembers(src.members);
        } else {
            acc.members = Members.membersFromLegacy({
                whitelist: src.whitelist,
                replyTripcodes: srcAi.replyTripcodes,
                replyNames: srcAi.replyNames,
                masterTripcode: srcAi.masterTripcode,
                commandWhitelist: srcAi.commandWhitelist
            });
        }
        acc.ai.musicAuthOnly = srcAi.musicAuthOnly === true
            || (!hadMembers && !!(srcAi.commandWhitelist && typeof srcAi.commandWhitelist === 'object' && srcAi.commandWhitelist.enabled === true));
        delete acc.whitelist;
        delete acc.ai.masterTripcode;
        delete acc.ai.commandWhitelist;
        delete acc.ai.replyTripcodes;
        delete acc.ai.replyNames;
        delete acc.ai.guestTripcodes;
        acc.ai.ais = normalizeAiList(acc.ai.ais, {
            type: 'openai',
            baseUrl: acc.ai.apiBase || DEFAULT_API_BASE,
            apiKey: acc.ai.apiKey || '',
            model: acc.ai.model || 'glm-4-flash',
            persona: acc.ai.persona || DEFAULT_PERSONA,
            options: acc.ai.options
        });
        const trig = acc.ai.trigger && typeof acc.ai.trigger === 'object' ? acc.ai.trigger : {};
        const rawPrefixes = trig.prefixes !== undefined ? trig.prefixes : ['/聊'];
        acc.ai.trigger = {
            mention: trig.mention !== false,
            prefixes: normalizeStringList(typeof rawPrefixes === 'string' ? rawPrefixes.split(/[,，]/) : rawPrefixes),
            all: trig.all === true,
            probability: Math.max(0, Math.min(1, Number(trig.probability) || 0))
        };
        acc.ai.mentionOnly = acc.ai.mentionOnly === true;
        acc.ai.replyOnly = acc.ai.replyOnly === true;
        acc.ai.ignoreBots = acc.ai.ignoreBots === true;
        acc.ai.ignoreDM = acc.ai.ignoreDM === true;
        for (const k of ['cooldownSec', 'globalCooldownSec', 'ignoreStaleSec']) {
            acc.ai[k] = Math.max(0, Number(acc.ai[k]) || 0);
        }
        acc.ai.contextMessages = Math.max(0, Math.min(200, Number(acc.ai.contextMessages ?? 10) || 0));
        acc.ai.maxReplyChars = Math.max(1, Math.min(4000, Number(acc.ai.maxReplyChars ?? 200) || 200));
        // 自定义触发词：加载旧配置时宽容规范化（丢弃非法/未知/冲突项，不阻塞加载）；只在有内容时保留键
        acc.ai.commandAliases = BotCommands.sanitizeCommandAliases(acc.ai.commandAliases);
        // 自定义指令回复：仅可回复指令保留字符串键；显式空字符串保持为空，不填回默认
        acc.ai.commandReplies = BotCommands.sanitizeCommandReplies(acc.ai.commandReplies);
        // 自定义失败回复：24 条指令逐项开关 + 模板；默认全部关闭留白，加载时宽容清洗
        acc.ai.commandFailureReplies = BotCommands.sanitizeCommandFailureReplies(acc.ai.commandFailureReplies);
        // 自定义事件（仅 bot；声明式安全子集）：加载旧配置时宽容清洗
        acc.ai.customEvents = BotEvents.sanitizeCustomEvents(acc.ai.customEvents);
        // AI 日记自动生成开关：缺省开启（保持旧版到点自动日结/日记的行为）
        acc.ai.toggles = acc.ai.toggles && typeof acc.ai.toggles === 'object' && !Array.isArray(acc.ai.toggles)
            ? acc.ai.toggles : {};
        acc.ai.toggles.diary = acc.ai.toggles.diary !== false;
    }
    acc.ai.hourlyMode = acc.ai.hourlyMode === 'interval' ? 'interval' : 'fixed';
    acc.ai.hourlyJitterMin = Math.max(0, Math.min(10080, Number(acc.ai.hourlyJitterMin ?? 2) || 0));
    // 旧版「单条提示词」统一迁移到播报内容池（prompts.hourly 不再保留）
    const rawAi = src.ai && typeof src.ai === 'object' ? src.ai : {};
    const rawHadPool = Array.isArray(rawAi.hourlyMessages);
    acc.ai.composeMode = normalizeComposeMode(rawAi.composeMode, acc.ai.meMode === true);
    // 定时播报样式兼容旧 meMode：bot 旧语义是 meMode !== false 时为轻言轻语，chat 仅 === true 时才是。
    const legacyQuiet = type === 'bot' ? (acc.ai.meMode !== false) : (acc.ai.meMode === true);
    acc.ai.hourlyStyle = normalizeHourlyStyle(rawAi.hourlyStyle, legacyQuiet ? 'quiet' : 'normal');
    const legacyHourly = acc.ai.prompts && typeof acc.ai.prompts === 'object'
        ? String(acc.ai.prompts.hourly || '').trim() : '';
    acc.ai.hourlyMessages = normalizeStringList(acc.ai.hourlyMessages);
    if (legacyHourly && (!rawHadPool || !acc.ai.hourlyMessages.length)) acc.ai.hourlyMessages = [legacyHourly];
    if (!Array.isArray(acc.ai.nicknames)) {
        acc.ai.nicknames = typeof acc.ai.nicknames === 'string'
            ? acc.ai.nicknames.split(/[,，]/).map(s => s.trim()).filter(Boolean)
            : [];
    }
    if (type === 'chat') {
        // 聊天账号强制无 AI
        acc.ai.enabled = false;
        delete acc.ai.apiKey;
        delete acc.ai.apiBase;
        delete acc.ai.model;
        delete acc.ai.options;
        delete acc.ai.ais;
        delete acc.ai.masterTripcode;
        delete acc.ai.guestTripcodes;
        delete acc.ai.nicknames;
        delete acc.ai.persona;
        delete acc.ai.trigger;
        delete acc.ai.mentionOnly;
        delete acc.ai.replyOnly;
        delete acc.ai.cooldownSec;
        delete acc.ai.globalCooldownSec;
        delete acc.ai.contextMessages;
        delete acc.ai.maxReplyChars;
        delete acc.ai.ignoreStaleSec;
        delete acc.ai.ignoreBots;
        delete acc.ai.ignoreDM;
        delete acc.ai.bannedWords;
        delete acc.ai.interjectChance;
        delete acc.ai.interjectAdaptive;
        delete acc.ai.diaryTime;
        delete acc.ai.commandAliases;   // 自定义触发词仅 bot 账号
        delete acc.ai.commandReplies;   // 自定义指令回复仅 bot 账号
        delete acc.ai.commandFailureReplies; // 自定义失败回复仅 bot 账号
        delete acc.ai.commandWhitelist; // 指令白名单仅 bot 账号
        delete acc.ai.musicAuthOnly;    // 点歌授权开关仅 bot 账号
        delete acc.ai.customEvents;    // 自定义事件仅 bot 账号
        acc.ai.meMode = acc.ai.meMode === true;   // 旧字段兼容：聊天账号已无独立开关，定时播报改用 hourlyStyle
        delete acc.ai.autoSend;
        delete acc.ai.prompts;
        acc.ai.toggles = { hourly: !!(acc.ai.toggles && acc.ai.toggles.hourly) };
        delete acc.whitelist;   // 白名单仅 bot 账号
        delete acc.members;     // 成员权限仅 bot 账号
    } else {
        delete acc.ai.replyTripcodes;
        delete acc.ai.replyNames;
        if (acc.ai.prompts && typeof acc.ai.prompts === 'object') {
            delete acc.ai.prompts.hourly;
            if (!Object.keys(acc.ai.prompts).length) delete acc.ai.prompts;
        }
    }
    if (type === 'bot') acc.members = Members.sanitizeMembers(acc.members);
    else delete acc.members;
    // 用合并前的原始 background 规范化，避免旧版 {mode:'color'|'text'} 被默认新字段覆盖而失效
    acc.background = normalizeBackground(rawBg, defaultBackground());
    delete acc.avatarColor;   // 旧版自定义底色字段已废弃，统一改为头像配色预设
    acc.avatarPalette = normalizeAvatarPalette(acc.avatarPalette);
    acc.soundEffects = acc.soundEffects !== false;   // 旧配置没有该字段时默认开启
    if (!acc.label) acc.label = acc.account.name || (type === 'chat' ? '聊天账号' : 'AI 账号');
    return acc;
}

module.exports = {
    defaultAccountInfo, defaultRoom, defaultMusic, defaultBackground,
    defaultBotAI, defaultChatAI, defaultBotAccount, defaultChatAccount,
    defaultRootConfig, deepMerge, normalizeAccountConfig, normalizeBackground, normalizeHex,
    normalizeAvatarPalette, isAvatarPaletteId, normalizeAiList, normalizeAiEntry, normalizeStringList,
    COMPOSE_MODES, normalizeComposeMode, nextComposeMode, HOURLY_STYLES, normalizeHourlyStyle,
    DEFAULT_POLL_INTERVAL_MS, POLL_INTERVAL_MIN_MS, POLL_INTERVAL_MAX_MS, normalizePollIntervalMs
};
