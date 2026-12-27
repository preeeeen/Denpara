// ======================================================
// src/ai.js —— AI 大脑（消息驱动、Node 直连 DRRR 与大模型 API）
// ======================================================
'use strict';

const { debouncedSaver } = require('./store');
const { BanEnforcer, isUserId, isWhitelisted } = require('./banlist');
const { RoomActions } = require('./room-actions');
const { normalizeAttachmentUrl, findMentionIds, parseDrrrCommand } = require('./talk');
const { callProvider } = require('./providers');
const personal = require('./personal');
const BotCommands = require('./public/bot-commands.js');
const BotEvents = require('./public/bot-events.js');

// ================= 常量 =================
const DEFAULT_PERSONA = personal.DEFAULT_PERSONA;
const DEFAULT_API_BASE = 'https://open.bigmodel.cn/api/paas/v4';
const DRRR_ADMINS = ['L/CaT//Hsk', '8MN05FVq2M', 'UNZ/.jERuU'];
const MAX_QUEUE = 5;

const RECONNECT_SILENT_MS = 5000;   // 离开 5s 内回来 → 静默
const RECONNECT_SOFT_MS = 60000;    // 60s 内回来 → 招呼
const RECONNECT_SILENCE_MS = 30000; // 重连后 30s 内忽略 join/leave

const MERGE_WINDOW_MS = 2000;

// 自适应插嘴：统计最近 3 分钟的真人消息频率，频率越高实际概率越低。
const INTERJECT_WINDOW_MS = 3 * 60 * 1000;
const INTERJECT_RATE_K = 8;   // 8 条/分时系数为 0.5

const RETRYABLE_STATUS = [429, 500, 502, 503, 504];

// 主人识别使用 Tripcode（config.ai.masterTripcode，多个用逗号分隔）。
function resolveAlias(name) { return name; }

// 开发者指令表：主人在聊天里发送即可（带不带 / 都行）
const DEV_COMMANDS = [
    { id: 'model-on', re: /^[/／]?\s*开启\s*模型$/, target: 'model', on: true, reply: '🤖 AI 模型已开启' },
    { id: 'model-off', re: /^[/／]?\s*关闭\s*模型$/, target: 'model', on: false, reply: '🤖 AI 模型已关闭' },
    { id: 'hourly-on', re: /^[/／]?\s*开启\s*报时$/, target: 'hourly', on: true, reply: '⏰ 定时播报已开启' },
    { id: 'hourly-off', re: /^[/／]?\s*关闭\s*报时$/, target: 'hourly', on: false, reply: '⏰ 定时播报已关闭' },
    { id: 'welcome-on', re: /^[/／]?\s*开启\s*欢迎$/, target: 'welcome', on: true, reply: '👋 欢迎/送别已开启' },
    { id: 'welcome-off', re: /^[/／]?\s*关闭\s*欢迎$/, target: 'welcome', on: false, reply: '👋 欢迎/送别已关闭' },
    { id: 'interject-on', re: /^[/／]?\s*开启\s*插嘴$/, target: 'interject', on: true, reply: '💬 概率插嘴已开启' },
    { id: 'interject-off', re: /^[/／]?\s*关闭\s*插嘴$/, target: 'interject', on: false, reply: '💬 概率插嘴已关闭' }
];

function escapeHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function nowTime() { return new Date().toLocaleTimeString('zh-CN', { hour12: false }); }
function nowDate() { return new Date().toLocaleDateString('zh-CN'); }
/**
 * 聊天记录要保留正文内部换行：历史消息的普通多行文本和 DRRR 引用（行首 >）都靠它还原。
 * 统一 CRLF/CR 为 LF，只去掉整条消息首尾空白；不要把内部换行压成空格。
 */
function normalizeChatLogText(value) {
    return String(value == null ? '' : value).replace(/\r\n?/g, '\n').trim();
}

// ================= AI 大脑 =================
class AIBrain {
    /**
     * @param {object} opts
     * @param {import('./drrr').DrrrClient} opts.client
     * @param {object} opts.config   全局配置（可变引用，面板可改）
     * @param {(event:string, data:*)=>void} opts.emit  向面板推送事件
     */
    constructor(opts) {
        this.client = opts.client;
        this.config = opts.config;
        this.emit = opts.emit || (() => { });
        this.saveConfigFn = typeof opts.saveConfig === 'function' ? opts.saveConfig : null;
        this.dataDir = opts.dataDir || null;

        const mem = this._mem = opts.memory; // 引用共享的 memory 对象
        mem.history = mem.history || [];
        mem.profiles = mem.profiles || {};
        mem.interactionCounts = mem.interactionCounts || {};
        mem.mood = mem.mood || "平静";
        mem.summary = mem.summary || "";
        this.memorySaver = debouncedSaver('memory.json', 5000, this.dataDir);

        // 聊天记录：完整保留（不设条数上限、不折叠/丢弃任何一条）
        this.chatLogs = Array.isArray(opts.chatLogs) ? opts.chatLogs : [];
        this.logSaver = debouncedSaver('chatlogs.json', 5000, this.dataDir);
        this.logSaver.mark(this.chatLogs);
        this.onChatLogPush = null;   // 可选回调：AccountRuntime 用来更新按房间索引

        this.dailyLogs = opts.dailyLogs || [];
        this.aiDiaries = opts.aiDiaries || [];

        this.aiLogBuf = [];      // AI 面板日志（环形缓冲）
        this.thought = '等待思考...';
        this.isSendingAI = false;
        this.mySentHistory = [];
        // 手动/AI 发出的 DRRR 原生命令（/roll、/me、/share 等）的待确认回显。
        // 这些指令的成功回显不是普通 message，面板也还没有乐观气泡；收到自己的对应事件后由 claimNativeEcho 放行显示。
        this._pendingNative = [];
        this.requestLeave = typeof opts.requestLeave === 'function' ? opts.requestLeave : null;

        this._askQueue = [];
        this._askRunning = false;
        this._msgBuffer = new Map();
        this._leaveTracker = new Map();
        this._lastReconnectTs = 0;
        this._chatMsgCounter = 0;
        this._humanMsgTimes = [];   // 最近真人消息时间戳（自适应插嘴用）
        this._bgMoodTs = 0;
        this._userCooldown = new Map();
        this._globalCooldownAt = 0;
        this._schedNextAt = 0;
        this._schedSig = '';
        this._lastHourlyMessage = '';
        this._customEventMutedUntil = Object.create(null); // 自定义事件管理动作触发的短期防循环抑制：eventKey -> 截止时间戳

        // 音乐模块（由 index.js 注入）
        this.music = opts.music || null;
        // 黑名单（由 index.js 注入；无界面，靠 /封禁 与面板名单维护）
        this.banlist = opts.banlist || null;
        // 状态刷新回调（面板 SSE）
        this.requestStateRefresh = opts.requestStateRefresh || (() => { });
        // 房间管理动作唯一执行层；生产由 AccountRuntime 注入，单独构造 AIBrain 时提供兼容默认实例
        this.roomActions = opts.roomActions || new RoomActions({
            client: this.client,
            banlist: this.banlist,
            isWhitelisted: (user) => this.isWhitelisted(user),
            getChatLogs: () => this.chatLogs || [],
            log: (line) => this.logLine(line),
            requestStateRefresh: this.requestStateRefresh
        });
        this.banEnforcer = this.banlist
            ? new BanEnforcer({
                client: this.client, list: this.banlist,
                whitelist: this.whitelist,
                log: (line) => this.logLine(line),
                roomActions: this.roomActions
            })
            : null;
    }

    get cfg() { return this.config.ai || (this.config.ai = {}); }
    get aiEnabled() { return !!this.cfg.enabled; }
    get profile() { return this.client.profile || { name: 'AI', id: '' }; }
    get whitelist() {
        const w = this.config.whitelist;
        return Array.isArray(w) ? w : (this.config.whitelist = []);
    }
    /** 用户是否在白名单内（白名单内的人不会被踢出或封禁） */
    isWhitelisted(user) {
        return isWhitelisted(this.whitelist, user);
    }

    // ---------- 自适应插嘴 ----------
    /** 清空活跃度窗口（进房/重连时调用） */
    resetInterjectActivity() {
        this._humanMsgTimes = [];
        this._chatMsgCounter = 0;
    }

    _pruneHumanMsgTimes(now = Date.now()) {
        const cutoff = now - INTERJECT_WINDOW_MS;
        let i = 0;
        while (i < this._humanMsgTimes.length && this._humanMsgTimes[i] < cutoff) i++;
        if (i > 0) this._humanMsgTimes.splice(0, i);
    }

    /** 记录一条真人消息（/me、私聊都算；系统消息不会走到这里） */
    _noteHumanMessage(now = Date.now()) {
        this._humanMsgTimes.push(now);
        this._pruneHumanMsgTimes(now);
    }

    /** 最近窗口内的真人消息频率（条/分钟） */
    _humanMsgRate(now = Date.now()) {
        this._pruneHumanMsgTimes(now);
        return this._humanMsgTimes.length / (INTERJECT_WINDOW_MS / 60000);
    }

    /** 频率越低系数越高：0 条/分 → 1，8 条/分 → 0.5，越高越接近 0 */
    _activityFactor(rate) {
        const r = Math.max(0, Number(rate) || 0);
        return 1 / (1 + (r / INTERJECT_RATE_K) ** 2);
    }

    /**
     * 实际插嘴概率（%）
     * - 自适应关闭：直接返回基础概率
     * - 自适应开启：基础概率 × 活跃度系数，因此房间越活跃概率越低
     */
    _effectiveInterjectChance(now = Date.now()) {
        const raw = Number(this.cfg.interjectChance);
        const base = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 10;
        if (this.cfg.interjectAdaptive === false) return base;
        return base * this._activityFactor(this._humanMsgRate(now));
    }

    // ---------- 主人识别（Tripcode） ----------
    get masterTripcodes() {
        return String(this.cfg.masterTripcode || '')
            .split(',').map(s => s.trim()).filter(Boolean);
    }
    /** 给 AI 上下文用的身份前缀 */
    _roleLabelFrom(from) {
        const tc = String((from && from.tripcode) || '');
        if (!tc) return '';
        if (this.masterTripcodes.includes(tc)) return '主人';
        return '';
    }

    /** 回复白名单（replyOnly）：复用统一保护白名单（有 Tripcode 校验 Tripcode，无则校验名字） */
    _aiReplyAllowed(talk) {
        if (!this.cfg.replyOnly) return true;
        const from = (talk && talk.from) || {};
        const user = {
            name: String(from.name || ''),
            tripcode: String(from.tripcode || (talk && talk.tripcode) || '')
        };
        return this.isWhitelisted(user);
    }

    /** 用户/全局冷却；通过时更新时间戳 */
    _canReplyNow(talk) {
        const now = Date.now();
        const from = (talk && talk.from) || {};
        const key = String(from.id || from.name || '');
        const userMs = Math.max(0, Number(this.cfg.cooldownSec) || 0) * 1000;
        const globalMs = Math.max(0, Number(this.cfg.globalCooldownSec) || 0) * 1000;
        if (userMs > 0 && key) {
            const last = this._userCooldown.get(key) || 0;
            if (now - last < userMs) return false;
        }
        if (globalMs > 0 && this._globalCooldownAt && now - this._globalCooldownAt < globalMs) return false;
        if (userMs > 0 && key) this._userCooldown.set(key, now);
        if (globalMs > 0) this._globalCooldownAt = now;
        return true;
    }
    isMaster(talk) {
        if (!talk || !talk.from) return false;
        const tc = talk.from.tripcode;
        if (!tc) return false;
        if (this.masterTripcodes.includes(String(tc))) {
            // 记住主人的名字，供对话上下文标注（名字可能变动，tripcode 是稳定标识）
            if (!this._masterNames) this._masterNames = new Set();
            if (talk.from.name) this._masterNames.add(talk.from.name);
            return true;
        }
        return false;
    }

    // ---------- 多 AI / Provider ----------
    /** 当前配置的 AI 列表（旧配置兜底为单模型） */
    _configuredAis() {
        if (Array.isArray(this.cfg.ais) && this.cfg.ais.length) return this.cfg.ais;
        if (this.cfg.apiBase || this.cfg.apiKey || this.cfg.model) {
            return [{
                id: 'default', name: '默认 AI', enabled: true,
                persona: this.cfg.persona || '',
                provider: {
                    type: 'openai',
                    baseUrl: this.cfg.apiBase || 'https://open.bigmodel.cn/api/paas/v4',
                    apiKey: this.cfg.apiKey || '',
                    model: this.cfg.model || 'glm-4-flash',
                    options: this.cfg.options || {}
                }
            }];
        }
        return [];
    }
    _activeAis() {
        return this._configuredAis().filter(a => a && a.enabled !== false && a.provider);
    }
    _primaryAi() {
        const active = this._activeAis();
        if (active.length) return active[0];
        const all = this._configuredAis();
        return all.find(a => a && a.provider) || null;
    }

    /** 把 messages 里的 system 段落拆出来，方便各 Provider 适配 */
    _splitSystemMessages(messages) {
        const sys = [];
        const conv = [];
        for (const m of (Array.isArray(messages) ? messages : [])) {
            if (!m) continue;
            const role = m.role === 'assistant' ? 'assistant' : (m.role === 'system' ? 'system' : 'user');
            const content = String(m.content == null ? '' : m.content);
            if (role === 'system') sys.push(content);
            else conv.push({ role, content });
        }
        return { system: sys.join('\n'), messages: conv };
    }

    /** 调一个 AI（不传 ai 时用第一个启用的 AI；所有后台任务也走这里） */
    async _chatOnce(messages, ai = null, meta = {}) {
        const target = ai || this._primaryAi();
        if (!target || !target.provider) throw new DrrrAIError('未配置可用的 AI');
        const { system, messages: conv } = this._splitSystemMessages(messages);
        const provider = target.provider;
        const timeoutMs = Number(provider.timeoutMs || this.cfg.timeoutMs || 20000);
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), timeoutMs);
        try {
            const reply = await callProvider(provider, {
                system,
                messages: conv,
                meta: {
                    botName: this.profile && this.profile.name || '',
                    sender: meta.sender || '',
                    text: meta.text || '',
                    roomId: (this.client.room && (this.client.room.roomId || this.client.room.id)) || '',
                    history: (this.chatLogs || []).slice(-10).map(m => ({
                        from: (m.from && m.from.name) || '系统',
                        self: !!m.self,
                        text: String(m.message || '')
                    }))
                },
                signal: ac.signal
            });
            return String(reply == null ? '' : reply);
        } catch (e) {
            if (e && (e.name === 'AbortError' || e.name === 'TimeoutError')) {
                throw new DrrrAIError(`AI 请求超时（${Math.round(timeoutMs / 1000)}s）`);
            }
            throw e;
        } finally {
            clearTimeout(timer);
        }
    }

    /** 按配置截断回复长度（maxReplyChars，默认 200） */
    _limitReply(text) {
        const raw = String(text == null ? '' : text);
        const max = Math.max(1, Number(this.cfg.maxReplyChars) || 200);
        const chars = Array.from(raw);
        if (chars.length <= max) return raw;
        return chars.slice(0, Math.max(1, max - 1)).join('') + '…';
    }

    // ---------- 主人开发者指令 ----------
    async _handleMasterCommand(text, talk) {
        const t = String(text || '').trim();
        // 触发词解析（含旧默认宽松写法与自定义别名）统一由共享 bot-commands 模块完成；
        // 自定义了某条指令的别名后，该指令的旧默认写法全部停用，命中后复用原有处理函数。
        const hit = BotCommands.matchCommand(t, this.cfg.commandAliases, 'master');
        if (!hit) return false;
        // Bot 指令白名单（独立于保护白名单）：开启后主人指令也必须由名单内成员发出；未开启时行为不变。
        if (!BotCommands.isCommandAllowed(talk, this.cfg.commandWhitelist)) {
            this.logLine(`🚫 指令白名单已开启，忽略 ${String((talk && talk.from && talk.from.name) || '未知用户')} 的主人指令`);
            return true;
        }

        // /房主 —— 把房主移交给发送指令的开发者（仅主人）
        if (hit.id === 'host-handover') return this._handoverHost(talk);

        // /房名 <名> /简介 <简介> /人数 <n> —— 房主时修改房间设置（仅主人）
        if (hit.id === 'room-name') return this._roomSetting('房名', hit.arg, 'room-name', talk);
        if (hit.id === 'room-desc') return this._roomSetting('简介', hit.arg, 'room-desc', talk);
        if (hit.id === 'room-limit') return this._roomSetting('人数', hit.arg, 'room-limit', talk);

        // /封禁 <名字|ID> /解封 <名字|ID> /黑名单 /查ID <名字> —— 黑名单（仅主人）
        if (hit.id === 'ban' || hit.id === 'unban' || hit.id === 'ban-list' || hit.id === 'lookup-id') {
            if (!this.banlist) return false;
            if (hit.id === 'ban') return this._handleBanCommand('封禁', hit.arg, talk);
            if (hit.id === 'unban') return this._handleBanCommand('解封', hit.arg, talk);
            if (hit.id === 'ban-list') return this._showBanList();
            return this._lookupId(hit.arg, talk);
        }

        // /开启模型 等开发者开关指令（默认也兼容不带斜杠 / 全角斜杠写法）
        const dev = DEV_COMMANDS.find(c => c.id === hit.id);
        if (dev) return this._execDevCommand(dev, talk);
        return false;
    }

    // ---------- Bot 自定义事件（声明式安全子集，纯 Bot 运行，独立于 AI 引擎） ----------
    _muteCustomEvent(keys, ms = 4000) {
        const muted = this._customEventMutedUntil || (this._customEventMutedUntil = Object.create(null));
        const until = Date.now() + Math.max(0, Number(ms) || 0);
        for (const k of keys || []) {
            if (k) muted[k] = until;
        }
    }

    /**
     * 按存储顺序执行所有匹配的自定义事件规则。
     * @param {object} talk 归一化 talk
     * @param {string} eventKey 事件 key
     * @param {object} [room] 当前房间
     */
    async _runCustomEvents(talk, eventKey, room) {
        const cfg = this.cfg;
        const ce = cfg && cfg.customEvents;
        if (!ce || ce.enabled !== true || !Array.isArray(ce.rules) || !ce.rules.length) return;

        const muted = this._customEventMutedUntil || (this._customEventMutedUntil = Object.create(null));
        if (muted[eventKey] && muted[eventKey] > Date.now()) return;

        const from = (talk && talk.from) || {};
        const userName = String(from.name || '');
        const tripcode = String(from.tripcode || (talk && talk.tripcode) || '');
        const text = String((talk && (
            (talk.type === 'me' && typeof talk.content === 'string' && talk.content.trim())
            || talk.message || talk.rawMessage || talk.content
        )) || '');
        const toUser = (talk && talk.toUser && typeof talk.toUser === 'object') ? talk.toUser : null;
        const to = talk && talk.to;
        const targetName = String(
            (toUser && toUser.name)
            || (talk && talk.toName)
            || (typeof to === 'string' ? to : (to && to.name))
            || ''
        ).trim();
        const targetId = String((toUser && toUser.id) || '').trim();
        const r = room || (this.client && this.client.room) || null;
        const roomName = String((r && r.name) || '');
        const d = new Date();
        const pad2 = (n) => String(n).padStart(2, '0');
        const baseVars = {
            user: userName,
            text,
            target: targetName,
            room: roomName,
            event: eventKey,
            time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`,
            date: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
        };

        for (const rule of ce.rules) {
            if (!rule || rule.enabled !== true) continue;
            const ruleName = String((rule && rule.name) || (rule && rule.id) || '未命名规则');
            let matched;
            try {
                matched = BotEvents.matchesCustomEventRule(rule, { event: eventKey, userName, tripcode, text });
            } catch (e) {
                this.logLine(`⚠️ 自定义事件「${ruleName}」匹配异常: ${String((e && e.message) || e).slice(0, 120)}`);
                continue;
            }
            if (!matched) continue;
            const captures = Array.isArray(matched.captures) ? matched.captures : [];
            const vars = Object.assign({}, baseVars);
            for (let i = 0; i < 9; i++) vars[String(i + 1)] = captures[i] == null ? '' : String(captures[i]);
            try {
                await this._executeCustomEventAction(rule, {
                    talk, eventKey, room: r, roomName, userName, tripcode, text,
                    targetName, targetId, from, vars, captures
                });
            } catch (e) {
                this.logLine(`⚠️ 自定义事件「${ruleName}」→ ${String((rule && rule.action) || '?')}（${eventKey}）执行失败: ${String((e && e.message) || e).slice(0, 120)}`);
            }
        }
    }

    /** 执行单条已命中的自定义事件动作；不抛异常时由调用方统一 try/catch 并继续后续规则 */
    async _executeCustomEventAction(rule, ctx) {
        const action = BotEvents.getAction(rule && rule.action);
        const name = String((rule && rule.name) || (rule && rule.id) || '未命名规则');
        if (!action) {
            this.logLine(`⚠️ 自定义事件「${name}」动作未知：${String((rule && rule.action) || '')}`);
            return;
        }
        const template = action.needsText ? rule.text : (action.needsTarget ? rule.target : '');
        const out = BotEvents.renderEventTemplate(template, (ctx && ctx.vars) || {}).trim();
        if (!out) {
            this.logLine(`⚠️ 自定义事件「${name}」→ ${action.label}（${ctx.eventKey}）模板渲染为空，跳过`);
            return;
        }
        const logDone = () => this.logLine(`⚡ 自定义事件「${name}」→ ${action.label}（${ctx.eventKey}）`);
        const mute = (keys) => this._muteCustomEvent(keys, 4000);

        switch (rule.action) {
            case 'say':
                logDone();
                await this.sendAsBot(out);
                return;
            case 'me':
                logDone();
                await this.sendMeAsBot(out);
                return;
            case 'dm': {
                const from = (ctx && ctx.from) || (ctx && ctx.talk && ctx.talk.from) || {};
                const fromId = String(from.id || '').trim();
                if (!fromId) {
                    this.logLine(`⚠️ 自定义事件「${name}」→ 私聊：发送者没有 ID，跳过`);
                    return;
                }
                logDone();
                await this.sendAsBot(out, { to: fromId, toName: String(from.name || '') });
                return;
            }
            case 'room-name':
                mute(['new-description', 'room-profile']);
                {
                    const r = await this.roomActions.updateRoom({ name: out }, { source: 'event' });
                    if (!r.ok) {
                        this.logLine(`⚠️ 自定义事件「${name}」→ 修改房名（${ctx.eventKey}）失败：${String(r.error || '').slice(0, 120)}`);
                        return;
                    }
                }
                logDone();
                return;
            case 'room-desc':
                mute(['new-description', 'room-profile']);
                {
                    const r = await this.roomActions.updateRoom({ description: out }, { source: 'event' });
                    if (!r.ok) {
                        this.logLine(`⚠️ 自定义事件「${name}」→ 修改房间简介（${ctx.eventKey}）失败：${String(r.error || '').slice(0, 120)}`);
                        return;
                    }
                }
                logDone();
                return;
            case 'room-limit': {
                if (!/^\d+$/.test(out)) {
                    this.logLine(`⚠️ 自定义事件「${name}」→ 修改人数上限：不是 2~50 的整数，跳过`);
                    return;
                }
                const n = Number(out);
                if (!Number.isInteger(n) || n < 2 || n > 50) {
                    this.logLine(`⚠️ 自定义事件「${name}」→ 修改人数上限：${out.slice(0, 20)} 不是 2~50 的整数，跳过`);
                    return;
                }
                mute(['new-description', 'room-profile']);
                {
                    const r = await this.roomActions.updateRoom({ limit: n }, { source: 'event' });
                    if (!r.ok) {
                        this.logLine(`⚠️ 自定义事件「${name}」→ 修改人数上限（${ctx.eventKey}）失败：${String(r.error || '').slice(0, 120)}`);
                        return;
                    }
                }
                logDone();
                return;
            }
            case 'kick':
            case 'ban':
            case 'unban':
            case 'handover': {
                const target = out;
                if (rule.action === 'kick') {
                    mute(['kick']);
                } else if (rule.action === 'ban') {
                    mute(['ban']);
                } else if (rule.action === 'unban') {
                    mute(['unban']);
                } else {
                    mute(['new-host']);
                }
                const r = rule.action === 'kick' ? await this.roomActions.kickMember(target, { source: 'event' })
                    : rule.action === 'ban' ? await this.roomActions.banRoomMember(target, { source: 'event' })
                        : rule.action === 'unban' ? await this.roomActions.unbanRoomMember(target, { source: 'event' })
                            : await this.roomActions.transferHost(target, { source: 'event' });
                if (!r.ok) {
                    if (r.code === 'WHITELISTED') {
                        this.logLine(`🛡 自定义事件「${name}」→ ${rule.action}：${target.slice(0, 40)} 在白名单内，跳过`);
                    } else {
                        this.logLine(`⚠️ 自定义事件「${name}」→ ${action.label}（${ctx.eventKey}）失败：${String(r.error || '').slice(0, 120)}`);
                    }
                    return;
                }
                logDone();
                return;
            }
            default:
                this.logLine(`⚠️ 自定义事件「${name}」动作不受支持：${String((rule && rule.action) || '')}`);
        }
    }

    /** 取渲染后的自定义指令回复；不可回复、未配置或渲染后为空返回 '' */
    _commandReplyText(commandId, talk) {
        if (!BotCommands.isReplyable(commandId)) return '';
        const replies = this.cfg && this.cfg.commandReplies;
        if (!replies || typeof replies !== 'object' || Array.isArray(replies)) return '';
        const tpl = replies[commandId];
        if (typeof tpl !== 'string') return '';
        const trimmed = tpl.trim();
        if (!trimmed) return '';
        const userName = String((talk && talk.from && talk.from.name) || '');
        return BotCommands.renderCommandReply(trimmed, userName).trim();
    }

    /** 取渲染后的自定义失败回复；未开启、不可配置或模板留空返回 '' */
    _commandFailureReplyText(commandId, talk) {
        if (!BotCommands.isFailureReplyable(commandId)) return '';
        const all = this.cfg && this.cfg.commandFailureReplies;
        const item = all && typeof all === 'object' && !Array.isArray(all) ? all[commandId] : null;
        if (!item || typeof item !== 'object' || item.enabled !== true || typeof item.text !== 'string') return '';
        const trimmed = item.text.trim();
        if (!trimmed) return '';
        const userName = String((talk && talk.from && talk.from.name) || '');
        return BotCommands.renderCommandReply(trimmed, userName).trim();
    }

    /**
     * 指令失败/无权限/用法错误等非成功回执：
     * - 单条指令未开启失败回复：完全静默（连原默认错误提示也不发）
     * - 已开启且模板非空：用普通消息发送自定义失败回复（同成功回复，遵守 ai.meMode）
     * - 已开启但模板留空/渲染为空：沿用原 fallbackText（/me），没有原提示则保持静默
     * @returns {Promise<boolean>} 是否实际发送了任意失败回复
     */
    async _sendCommandFailure(commandId, talk, fallbackText) {
        const all = this.cfg && this.cfg.commandFailureReplies;
        const item = all && typeof all === 'object' && !Array.isArray(all) ? all[commandId] : null;
        if (!item || typeof item !== 'object' || item.enabled !== true) return false;
        const custom = this._commandFailureReplyText(commandId, talk);
        if (custom && this._cleanReply(custom)) {
            try {
                await this.sendAsBot(custom);
            } catch (e) {
                this.logLine(`⚠️ 自定义失败回复发送失败: ${e.message}`);
            }
            return true;
        }
        const fb = String(fallbackText == null ? '' : fallbackText);
        if (!fb) return false;
        await this.sendMeAsBot(fb).catch(() => { });
        return true;
    }

    /** 成功回执：有非空自定义模板则用普通消息（遵守 meMode）替代默认 /me 回执；否则原回执 */
    async _sendCommandResult(commandId, talk, fallbackText) {
        const custom = this._commandReplyText(commandId, talk);
        if (custom && this._cleanReply(custom)) {
            try {
                await this.sendAsBot(custom);
            } catch (e) {
                this.logLine(`⚠️ 自定义指令回复发送失败: ${e.message}`);
            }
            return;
        }
        await this.sendMeAsBot(fallbackText).catch(() => { });
    }

    /** /房主：我是房主时移交给我主人（开发者） */
    async _handoverHost(talk) {
        const from = talk && talk.from;
        if (!from || !from.id) return true;
        const room = this.client.room;
        const hostId = room && room.host && room.host.id;
        const me = this.profile && this.profile.id;
        if (hostId !== me) {
            await this._sendCommandFailure('host-handover', talk, '我现在不是房主，交接不了');
            return true;
        }
        if (hostId === from.id) {
            await this._sendCommandFailure('host-handover', talk, '你已经是房主啦');
            return true;
        }
        const r = await this.roomActions.transferHost(from.id, { source: 'command' });
        if (r.ok) {
            this.logLine(`👑 房主已移交给 ${from.name}`);
            await this._sendCommandResult('host-handover', talk, `👑 房主已移交给 ${from.name}`);
        } else {
            this.logLine(`⚠️ 房主移交失败: ${r.error}`);
            await this._sendCommandFailure('host-handover', talk, `房主移交失败：${String(r.error || '').slice(0, 80)}`);
        }
        return true;
    }

    /** /房名 /简介 /人数：我是房主时修改房间设置（无参数 = 报当前值） */
    async _roomSetting(kind, val, commandId, talk) {
        const cmdId = commandId || (kind === '房名' ? 'room-name' : (kind === '简介' ? 'room-desc' : 'room-limit'));
        const room = this.client.room;
        const isHost = room && room.host && room.host.id === (this.profile && this.profile.id);
        if (!isHost) {
            await this._sendCommandFailure(cmdId, talk, '我只有当上房主才能改房间设置');
            return true;
        }
        val = String(val || '').trim();
        if (!val) {
            const cur = kind === '房名' ? room.name
                : kind === '简介' ? (room.description || '（空）')
                    : String(room.limit);
            await this.sendMeAsBot(`当前${kind}：${cur}`).catch(() => { });
            return true;
        }
        const patch = kind === '房名' ? { name: val }
            : kind === '简介' ? { description: val }
                : { limit: val };
        const r = await this.roomActions.updateRoom(patch, { source: 'command' });
        if (r.ok) {
            this.logLine(`🛠️ 房间设置已修改（${kind}）: ${(r.replies || []).join(' | ')}`);
            await this._sendCommandResult(cmdId, talk, `✅ ${kind}已修改：${val.slice(0, 40)}`);
        } else {
            this.logLine(`⚠️ 房间设置修改失败（${kind}）: ${r.error}`);
            await this._sendCommandFailure(cmdId, talk, `${kind}修改失败：${String(r.error || '').slice(0, 80)}`);
        }
        return true;
    }

    /** /封禁 <名字|32位ID>、/解封 <名字|32位ID>：维护黑名单（仅主人） */
    async _handleBanCommand(action, arg, talk) {
        const raw = String(arg || '').trim();
        const cmdId = action === '解封' ? 'unban' : 'ban';
        if (!raw) {
            await this._sendCommandFailure(cmdId, talk, `用法：/${action} 名字 或 32位用户ID`);
            return true;
        }

        if (action === '解封') {
            const who = this._resolveIdentity(raw);
            let removed = false;
            const tryRemove = (v) => { if (v && this.banlist.remove(v).ok) removed = true; };
            tryRemove(raw);
            tryRemove(who.id);
            tryRemove(who.name);

            const isHost = this.roomActions ? this.roomActions.isHost() : false;
            const room = this.client.room;
            const hasBannedField = !!(room && (Array.isArray(room.banned) || Array.isArray(room.bans)));
            const banned = this._roomBanned(room);
            const isBanned = !!(who.id && banned.some(x => x.id.toLowerCase() === who.id.toLowerCase()));

            let msg;
            let customOk = false;
            if (!isHost) {
                msg = (removed ? `✅ 已从本地名单移除：${who.name || raw}` : `ℹ️ ${who.name || raw} 不在本地名单里`)
                    + '；我当前不是房主，房间封禁要房主才能解';
                customOk = removed;
            } else if (!who.id) {
                msg = `ℹ️ 没找到 ${raw} 对应的 ID（只有客户端在线期间进过房/说过话的人才有记录）`;
            } else if (!who.name) {
                msg = `✅ 已从本地名单移除${removed ? '' : '（本来就不在）'}；但找不到该 ID 的名字，房间解封需要名字，请用 /解封 名字`;
                customOk = removed;
            } else if (hasBannedField && !isBanned) {
                msg = removed ? `✅ 已从本地名单移除：${who.name}（房间封禁列表里没有这个人）` : `ℹ️ ${who.name} 不在本地名单，也不在房间封禁列表里`;
                customOk = removed;
            } else {
                const r = await this.roomActions.unbanRoomMember({ id: who.id, name: who.name }, { source: 'command' });
                if (r.ok) {
                    msg = `✅ 已解封 ${who.name}（本地名单 + 房间封禁）`;
                    customOk = true;
                } else {
                    msg = `✅ 已从本地名单移除；房间解封失败：${String(r.error || '').slice(0, 50)}`;
                }
            }

            this.logLine(`📋 黑名单解封：${raw}（${who.id ? 'id=' + who.id : '无ID'}${who.name ? '，名字=' + who.name : ''}）`);
            if (customOk) await this._sendCommandResult('unban', talk, msg);
            else await this._sendCommandFailure('unban', talk, msg);
            this.requestStateRefresh();
            return true;
        }

        // 封禁：先入名单（持久化），人若在房间里且我是房主则立刻封。
        // 人已经离房时，从聊天记录/本地记录里找回已知 ID，与名字一起写入名单；
        // 有显式 32 位 ID 时直接按 ID 记，对方改名重进也能命中。
        const target = this.roomActions ? this.roomActions.findRoomUser(raw) : null;
        if (target && this.isWhitelisted(target)) {
            // 白名单内的人：不加入黑名单、不封禁
            await this._sendCommandFailure('ban', talk, `🛡 ${target.name || raw} 在白名单内，不能封禁`);
            return true;
        }
        const rawIsId = isUserId(raw);
        const who = this._resolveIdentity(raw);
        const identity = target
            ? { id: target.id || '', name: target.name || '' }
            : { id: who.id || '', name: rawIsId ? (who.name || '') : raw };
        const add = this.banlist.addUser(identity);
        const isHost = this.roomActions ? this.roomActions.isHost() : false;
        let msg;
        let customOk = false;
        if (!add.ok) {
            msg = `⚠️ 加入黑名单失败：${add.reason || '内容为空'}`;
        } else if (target && isHost) {
            const r = await this.roomActions.banRoomMember(target, { source: 'command' });
            if (r.ok) {
                msg = `⛔ 已封禁 ${target.name}`;
                this.logLine(`⛔ 已封禁黑名单用户：${target.name || target.id}（主人指令）`);
                customOk = true;
            } else {
                msg = '⚠️ 已加入黑名单，但封禁失败（详见日志）';
                this.logLine(`❌ 封禁 ${target.name || target.id} 失败：${r.error || '未知错误'}`);
            }
        } else if (target) {
            msg = add.added > 0
                ? `📋 已加入黑名单：${raw}（我当前不是房主，暂时封不了）`
                : `ℹ️ ${raw} 已在黑名单里（我当前不是房主）`;
            customOk = add.added > 0;
        } else if (add.added > 0) {
            msg = `📋 已加入黑名单：${raw}（不在房间，进房即封）`;
            customOk = true;
        } else {
            msg = `ℹ️ ${raw} 已在黑名单里`;
        }
        this.logLine(`📋 黑名单${add.added > 0 ? '加入' : '已存在'}：${raw}${target ? '（目标在房间）' : (identity.id ? '（已记录ID）' : '')}`);
        if (customOk) await this._sendCommandResult('ban', talk, msg);
        else await this._sendCommandFailure('ban', talk, msg);
        this.requestStateRefresh();
        return true;
    }

    /** /黑名单：查看当前名单（/me 有长度限制，过长截断） */
    async _showBanList() {
        const s = this.banlist.snapshot();
        if (!s.count) {
            await this.sendMeAsBot('📋 黑名单是空的').catch(() => { });
            return true;
        }
        const arr = [...s.names, ...s.ids.map(id => 'ID:' + id.slice(0, 6) + '…')];
        let text = `📋 黑名单 ${s.count} 条：` + arr.join('、');
        if (text.length > 100) text = text.slice(0, 98) + '…';
        await this.sendMeAsBot(text).catch(() => { });
        return true;
    }

    /** 房间封禁列表（DRRR 的 room.banned / room.bans，字段缺失时返回 []） */
    _roomBanned(room) {
        if (this.roomActions && typeof this.roomActions.roomBanned === 'function') {
            return this.roomActions.roomBanned(room);
        }
        return [];
    }

    /**
     * 把「名字或 32 位 ID」解析成 { id, name, from }
     * 顺序：房间成员 → 房间封禁列表 → 本地记录（封禁时记下的 id↔名字）→ 聊天记录
     * 人已经退房时，靠后两者仍能找到 ID / 名字
     */
    _resolveIdentity(value) {
        if (this.roomActions && typeof this.roomActions.resolveIdentity === 'function') {
            return this.roomActions.resolveIdentity(value);
        }
        const raw = String(value || '').trim();
        return isUserId(raw) ? { id: raw.toLowerCase(), name: '', from: '' } : { id: '', name: raw, from: '' };
    }

    /** /查ID <名字>：查 32 位用户 ID（人退房后也能从记录里查到） */
    async _lookupId(arg, talk) {
        const raw = String(arg || '').trim();
        if (!raw) {
            await this._sendCommandFailure('lookup-id', talk, '用法：/查ID 名字');
            return true;
        }
        const key = raw.toLowerCase();
        const results = [];
        const seen = new Set();
        const push = (id, name, from) => {
            const k = String(id || '').toLowerCase();
            if (!k || seen.has(k)) return;
            seen.add(k);
            results.push({ id: k, name: name || '', from });
        };

        for (const u of ((this.client.room && this.client.room.users) || [])) {
            if (String(u.name || '').toLowerCase() === key) push(u.id, u.name, '房间成员');
        }
        for (const b of this._roomBanned()) {
            if (String(b.name || '').toLowerCase() === key) push(b.id, b.name, '封禁列表');
        }
        const knownId = this.banlist.findIdByName(raw);
        if (knownId) push(knownId, raw, '本地记录');
        for (let i = this.chatLogs.length - 1; i >= 0; i--) {
            const f = this.chatLogs[i] && this.chatLogs[i].from;
            if (f && f.id && String(f.name || '').toLowerCase() === key) push(f.id, f.name, '聊天记录');
        }

        if (!results.length) {
            await this._sendCommandFailure('lookup-id', talk, `🔍 没找到 ${raw} 的 ID（只有客户端在线期间进过房/说过话的人才有记录）`);
            return true;
        }
        const first = results[0];
        let msg = `🔍 ${first.name || raw} 的 ID：${first.id}（${first.from}）`;
        if (results.length > 1) msg += `，另有 ${results.length - 1} 个同名记录`;
        if (msg.length > 100) msg = msg.slice(0, 98) + '…';
        this.logLine(`🔍 查ID ${raw} → ${first.id}（共 ${results.length} 条）`);
        await this.sendMeAsBot(msg).catch(() => { });
        return true;
    }

    /** 兜底扫描：房主时把名单内仍在房间的人封掉（index.js 每轮轮询调用） */
    enforceBanlist(room) {
        if (!this.banEnforcer) return;
        this.banEnforcer.scan(room).catch(e => this.logLine(`⚠️ 黑名单扫描失败：${e.message}`));
    }

    async _execDevCommand(cmd, talk) {
        const cfg = this.cfg;
        if (cmd.target === 'model') {
            cfg.enabled = cmd.on;
        } else if (cmd.target === 'hourly') {
            cfg.toggles.hourly = cmd.on;
        } else if (cmd.target === 'welcome') {
            cfg.toggles.welcome = cmd.on;
            cfg.toggles.leave = cmd.on;
        } else if (cmd.target === 'interject') {
            cfg.toggles.interject = cmd.on;
        }
        this.saveConfigNow();
        this.logLine(`🛠️ 主人指令已执行：${cmd.reply}`);
        // 有自定义回复时用普通消息替代默认 /me 回执（遵守 meMode）；否则保留原回执
        try { await this._sendCommandResult(cmd.id, talk, cmd.reply); } catch { }
        this.requestStateRefresh();
        return true;
    }

    saveConfigNow() {
        if (this.saveConfigFn) { try { this.saveConfigFn(); return; } catch { } }
        const { saveJSON, ROOT_DIR } = require('./store');
        saveJSON('config.json', this.config, ROOT_DIR);
    }

    // ---------- 日志 ----------
    logLine(line) {
        const t = nowTime();
        this.aiLogBuf.push({ t, line });
        if (this.aiLogBuf.length > 300) this.aiLogBuf.shift();
        console.log(`[${t}] ${line}`);
        this.emit('log', { t, line });
    }
    setThought(text) {
        this.thought = text;
        this.emit('thought', { text });
    }

    // ---------- 聊天记录 ----------
    /** 定时播报（连续多条时只保留首尾） */
    _isSpaceBroadcast(text) {
        return personal.isSpaceBroadcast(text);
    }

    /** 整理一组聊天记录：连续定时播报只保留第一条和最后一条（用于加载旧记录 / 生成日记） */
    _collapseSpaceBroadcasts(entries) {
        if (!Array.isArray(entries)) return [];
        const out = [];
        for (const l of entries || []) {
            const isBc = !!(l && l.self && this._isSpaceBroadcast(l.message));
            if (isBc && out.length) {
                const prev = out[out.length - 1];
                const prevBc = !!(prev && prev.self && this._isSpaceBroadcast(prev.message));
                if (prevBc) {
                    const beforePrev = out[out.length - 2];
                    const prevIsRunFirst = !beforePrev || !(beforePrev.self && this._isSpaceBroadcast(beforePrev.message));
                    // 上一条已经是连续段的最后一条 → 用当前这条替换它，段首保留
                    if (!prevIsRunFirst) out.pop();
                }
            }
            out.push(l);
        }
        return out;
    }

    /**
     * 记录一条消息/系统事件；meta 用于面板按真实类型渲染（join/leave/me/system 等）
     */
    pushChatLog(senderName, text, isSelf, meta = {}) {
        const ts = Number.isFinite(Number(meta.ts)) && Number(meta.ts) > 0 ? Number(meta.ts) : Date.now();
        const d = new Date(ts);
        const timeStr = d.toLocaleTimeString('zh-CN', { hour12: false });
        const dateStr = d.toLocaleDateString('zh-CN');
        const message = String(text == null ? '' : text);
        const from = meta.from || (senderName ? { name: senderName } : null);
        const entry = {
            id: meta.id || undefined,
            date: dateStr,
            time: timeStr,
            ts,
            content: `[${timeStr}] ${senderName || '系统'}: ${message}`,
            self: !!isSelf,
            type: meta.type || 'message',
            from,
            message
        };
        if (meta.to) entry.to = meta.to;
        if (meta.secret) entry.secret = true;
        if (meta.loudness !== undefined && meta.loudness !== null) entry.loudness = meta.loudness;
        const device = meta.device || (from && from.device) || '';
        if (device) entry.device = device;
        if (meta.url) entry.url = String(meta.url);
        if (meta.music) entry.music = meta.music;
        if (meta.playlist) entry.playlist = meta.playlist;
        if (meta.toName) entry.toName = String(meta.toName);
        if (meta.toUser && typeof meta.toUser === 'object') {
            entry.toUser = {
                id: String(meta.toUser.id || ''),
                name: String(meta.toUser.name || ''),
                icon: String(meta.toUser.icon || ''),
                tripcode: String(meta.toUser.tripcode || ''),
                device: String(meta.toUser.device || '')
            };
        }
        this.chatLogs.push(entry);
        this.logSaver.mark(this.chatLogs);
        if (typeof this.onChatLogPush === 'function') {
            try { this.onChatLogPush(entry); } catch { /* 忽略索引异常 */ }
        }
    }

    /**
     * 切换聊天记录落盘目标（按房间分文件）：先把旧房间记录落盘，再切到新房间数组/文件
     * @param {Array} logs 新房间的日志数组
     * @param {string} relFile 相对 dataDir 的 JSON 文件路径（如 chatlogs/room-xxx.json）
     */
    setChatLogTarget(logs, relFile = 'chatlogs.json') {
        try { if (this.logSaver) this.logSaver.stop(); } catch { /* 忽略 */ }
        this.chatLogs = Array.isArray(logs) ? logs : [];
        this.logSaver = debouncedSaver(relFile, 5000, this.dataDir);
        this.logSaver.mark(this.chatLogs);
        this.logSaver.start();
    }

    markExtraDirty() {
        const { saveJSON } = require('./store');
        saveJSON('extra.json', { dailyLogs: this.dailyLogs.slice(-60), aiDiaries: this.aiDiaries.slice(-60) }, this.dataDir || undefined);
    }

    startSavers() {
        this.memorySaver.mark(this._mem);
        this.memorySaver.start();
        this.logSaver.start();
    }
    stopSavers() {
        this.memorySaver.stop();
        this.logSaver.stop();
    }
    saveMemoryNow() { this.memorySaver.mark(this._mem); this.memorySaver.flush(); }

    /** 把「欢迎 / 送别 / 插嘴」这类主动行为写进上下文，避免下一次回复像没发生过 */
    _rememberEvent(kind, eventText, replyText, max = 20) {
        if (!replyText) return;
        this._mem.history.push({ role: 'user', content: `[系统事件:${kind}] ${eventText}` });
        this._mem.history.push({ role: 'assistant', content: String(replyText) });
        if (this._mem.history.length > max) this._mem.history = this._mem.history.slice(-max);
        this.saveMemoryNow();
    }

    // ================= 消息入口（由轮询循环/实时连接调用） =================
    /** 本账号用于“被点名”的名字集合：用户名 + 昵称（config.ai.nicknames） */
    _myNames() {
        const out = [];
        const add = (v) => {
            const s = String(v == null ? '' : v).trim();
            if (s && !out.some(x => x.toLowerCase() === s.toLowerCase())) out.push(s);
        };
        if (this.profile && this.profile.name) add(this.profile.name);
        const raw = this.cfg && this.cfg.nicknames;
        if (Array.isArray(raw)) raw.forEach(add);
        else if (typeof raw === 'string') raw.split(/[,，]/).forEach(add);
        return out;
    }

    /** 文本里是否点到我的名字或任一昵称 */
    _mentionsMe(text) {
        const s = String(text == null ? '' : text);
        return this._myNames().some(n => s.includes(n));
    }

    /** 去掉正文里的称呼（用户名 + 昵称）与开头的 @/冒号/箭头 */
    _cleanIncoming(text) {
        let s = String(text == null ? '' : text);
        const names = this._myNames().slice().sort((a, b) => b.length - a.length);
        for (const n of names) s = s.split(n).join(' ');
        return s.replace(/@/g, '').replace(/^[:：\s]+/, '').replace(/^[►▶\s]+/, '').trim();
    }

    async handleTalk(talk, room, opts = {}) {
        const type = talk.type;
        const from = talk.from || talk.user || null;
        // /me 的正文在 content；message 只是 "{1} {2}" 模板
        const meContent = type === 'me' && typeof talk.content === 'string' ? talk.content.trim() : '';
        const text = String(meContent || (talk.message ?? talk.msg ?? talk.content ?? ''));
        const isSelf = !!(from && this.profile && from.id === this.profile.id);

        // 自身消息：发送时已记录，这里跳过（防止轮询回显造成重复）
        if (isSelf && !(opts && opts.history)) return;

        // 系统 /me（没有真实 content，只有 {1} 之类的模板）：不记录、不回复
        const isSystemMe = !!talk.systemMe || (type === 'me' && !meContent && /^\s*\{\d+\}/.test(text));
        if (isSystemMe) return;

        // 空系统事件（没有发送者也没有正文）：不记录，避免聊天记录里出现空行 / [system]
        const hasFrom = !!(from && (from.id || from.name));
        if (!hasFrom && !String(text || talk.rawMessage || '').trim()) return;

        // 记录（AI 关闭/聊天账号也照常记录 —— 聊天记录是客户端本职，所有可见类型都记）
        // join/leave/timeout 的原始 message 经常为空，面板会显示成空行；这里补成可读文案，
        // 保证「喊名字/插嘴/欢迎」等会触发 AI 的事件在记录面板里有完整上下文。
        // 只有给模型/日志摘要等单行场景才压换行；落盘聊天记录必须保留原始换行。
        let logText = normalizeChatLogText(text || talk.rawMessage || '');
        if (type === 'join' && from && from.name) logText = logText || `👉 ${from.name} 加入了房间`;
        else if (type === 'leave' && from && from.name) logText = logText || `👈 ${from.name} 离开了房间`;
        else if (type === 'timeout' && from && from.name) logText = logText || `⏱️ ${from.name} 连接超时`;
        else if (type === 'new-host' && from && from.name) logText = logText || `👑 房主转移给 ${from.name}`;
        else if (!logText) logText = `[${type}]`;
        const fromMeta = from ? {
            id: from.id || '',
            name: from.name || '',
            icon: from.icon || '',
            tripcode: from.tripcode || talk.tripcode || '',
            device: talk.device || from.device || '',
            color: from.color || talk.color || ''
        } : null;
        this.pushChatLog(from ? from.name : '系统', logText, isSelf && !!(opts && opts.history), {
            id: talk.id || undefined,
            type,
            from: fromMeta,
            ts: talk.time,
            to: talk.to || '',
            toName: talk.toName || (talk.to ? String(talk.to) : ''),
            toUser: talk.toUser || null,
            secret: !!talk.secret,
            loudness: talk.loudness,
            device: talk.device || (fromMeta && fromMeta.device) || '',
            url: talk.url || '',
            music: talk.music || null,
            playlist: talk.playlist || null
        });
        // 半静默：只记录与推送给面板，不做 AI / 音乐指令 / 安保处理
        if (opts && opts.recordOnly) return;

        // 系统 /me（没有真实 content，只有 {1} 之类的模板）不需要回复
        if (type === 'me' && (talk.systemMe || !from || !from.name || (!meContent && /^\s*\{\d+\}/.test(text)))) return;

        // ---- Bot 自定义事件（声明式安全子集；独立于 AI 开关/自动回复/指令白名单/安保） ----
        // 在聊天记录之后执行；recordOnly/历史回放已在上方提前返回，不会触发事件。
        if (!(opts && opts.history)) {
            const eventKey = BotEvents.eventKeyForTalk(talk);
            if (eventKey) {
                try {
                    await this._runCustomEvents(talk, eventKey, room);
                } catch (e) {
                    this.logLine(`⚠️ 自定义事件异常: ${String((e && e.message) || e).slice(0, 120)}`);
                }
            }
        }

        const isMaster = this.isMaster(talk);

        // ---- 黑名单：房主时，名单内的人进房/说话 → 立即封禁（主人与官方管理员除外；白名单内的人不封） ----
        if (!isMaster && this.banEnforcer && from && from.id
            && (type === 'join' || type === 'message' || type === 'me')) {
            const r = room || this.client.room;
            if (this.banEnforcer.isHost(r) && this.banlist.has(from).hit && !this.isWhitelisted(from)) {
                this.logLine(`⛔ 黑名单用户 ${from.name} 出现，立即封禁`);
                this.banEnforcer.banUser(from, '黑名单').catch(() => { });
                return;   // 不欢迎、不进安保/音乐/AI 流程
            }
        }

        // ---- 主人开发者指令（最高优先级，无视 AI 开关/安保） ----
        if (isMaster && type === 'message') {
            const handled = await this._handleMasterCommand(text, talk);
            if (handled) return;
        }

        // ---- 音乐模块（点歌 / FM 指令，独立于 AI 开关；主人免疫安保） ----
        const guardOn = !!(this.cfg.toggles && this.cfg.toggles.guard);
        if (this.music && type === 'message') {
            if (!isMaster && guardOn && from) {
                if (this._guard(from, text)) return;
            }
            const musicHandled = await this.music.handleChat(talk).catch(e => {
                this.logLine(`⚠️ 音乐模块异常: ${e.message}`);
                return false;
            });
            if (musicHandled) return;
        } else if (!isMaster && type === 'message') {
            // ---- 安保 ----
            if (guardOn && from) {
                if (this._guard(from, text)) return;
            }
        }

        if (!this.aiEnabled) return;

        const myName = this.profile.name;

        // ---- 超时断开 ----
        if (type === 'timeout') {
            if (from && from.name) {
                this._recordLeave(resolveAlias(from.name), 'timeout');
                this.logLine(`⏱️ ${from.name} 超时断开（回来时不欢迎）`);
            }
            return;
        }

        // ---- 重连静默期：忽略 join/leave ----
        if ((type === 'join' || type === 'leave') && Date.now() - this._lastReconnectTs < RECONNECT_SILENCE_MS) {
            const remain = Math.round((RECONNECT_SILENCE_MS - (Date.now() - this._lastReconnectTs)) / 1000);
            this.logLine(`🔇 重连静默期（剩余 ${remain}s），跳过 ${from ? from.name : ''} 的 ${type}`);
            return;
        }

        // ---- 离开 ----
        if (type === 'leave' && from && from.name) {
            const guest = resolveAlias(from.name);
            this._recordLeave(guest, 'leave');
            if (this.cfg.toggles && this.cfg.toggles.leave) this._farewell(guest);
            return;
        }

        // ---- 加入 ----
        if (type === 'join' && from && from.name) {
            const guest = resolveAlias(from.name);
            if (!guest || guest === myName) return;
            const rejoin = this._checkRejoin(guest);
            if (rejoin.isRejoin && rejoin.silent) {
                this.logLine(`🔇 ${guest} 重连（${Math.round(rejoin.elapsed / 1000)}s，静默处理）`);
                return;
            }
            if (rejoin.isRejoin) {
                this.logLine(`👋 ${guest} 回来了（${Math.round(rejoin.elapsed / 1000)}s 前离开）`);
                if (this.cfg.toggles && this.cfg.toggles.welcome) this._welcome(guest, true);
                return;
            }
            if (this.cfg.toggles && this.cfg.toggles.welcome) this._welcome(guest, false);
            return;
        }

        // ---- 真人消息 ----
        if (type !== 'message' && type !== 'me') return;

        // 自适应插嘴：/me 与私聊都计入活跃度，系统消息不会走到这里
        this._noteHumanMessage();

        const isDM = !!talk.secret;
        let cleanMsg = this._cleanIncoming(text);
        if (!cleanMsg) return;
        if (this.mySentHistory.includes(cleanMsg.replace(/\s+/g, ''))) return;
        if (isDM && this.cfg.ignoreDM) return;
        if (this.cfg.ignoreBots && String((from && from.device) || talk.device || '').toLowerCase() === 'bot') return;
        const ignoreStaleSec = Math.max(0, Number(this.cfg.ignoreStaleSec) || 0);
        const rawTs = Number(talk.time) || 0;
        if (ignoreStaleSec > 0 && rawTs > 0) {
            const tsMs = rawTs < 1e12 ? rawTs * 1000 : rawTs;
            if (Date.now() - tsMs > ignoreStaleSec * 1000) return;
        }
        if (!this._aiReplyAllowed(talk)) return;

        // 点名：用户名 或 任意昵称（config.ai.nicknames）
        const mentionsMe = this._mentionsMe(text);
        const trig = this.cfg.trigger && typeof this.cfg.trigger === 'object' ? this.cfg.trigger : {};
        const prefixes = Array.isArray(trig.prefixes) ? trig.prefixes : [];
        const mentionOnly = this.cfg.mentionOnly === true;
        let aiText = cleanMsg;
        let triggered = false;
        let triggerVia = '';

        if (isDM) {
            triggered = !mentionOnly;
            triggerVia = triggered ? 'DM' : '';
        } else if (mentionOnly) {
            triggered = mentionsMe;
            triggerVia = triggered ? 'mention' : '';
        } else {
            if (trig.mention !== false && mentionsMe) { triggered = true; triggerVia = 'mention'; }
            if (!triggered) {
                for (const rawPrefix of prefixes) {
                    const prefix = String(rawPrefix || '');
                    if (prefix && cleanMsg.startsWith(prefix)) {
                        const rest = cleanMsg.slice(prefix.length).trim();
                        if (rest) { aiText = rest; triggered = true; triggerVia = 'prefix'; }
                        break;
                    }
                }
            }
            if (!triggered && !/^[/／]/.test(cleanMsg)) {
                if (trig.all) { triggered = true; triggerVia = 'all'; }
                else if (Number(trig.probability) > 0 && Math.random() < Number(trig.probability)) {
                    triggered = true; triggerVia = 'random';
                }
            }
        }

        // ---- @ 我 / 昵称点名 / 前缀 / 全部 / 随机 / 私聊 → 合并后请求 AI ----
        if (triggered) {
            if (this._canReplyNow(talk)) {
                this._bufferChatMessage(from ? from.name : '路人', aiText);
            } else {
                this.logLine(`⏳ 冷却中，跳过 ${from ? from.name : '路人'} 的 AI 触发`);
            }
        } else if (!mentionOnly && this.cfg.toggles && this.cfg.toggles.interject) {
            this._chatMsgCounter++;
            if (this._chatMsgCounter >= 5) {
                this._chatMsgCounter = 0;
                const chance = this._effectiveInterjectChance();
                if (Math.random() * 100 < chance) {
                    const rate = this._humanMsgRate();
                    this.logLine(`📈 活跃度 ${rate.toFixed(1)} 条/分 → 插嘴概率 ${chance.toFixed(1)}%`);
                    const p = (this.cfg.prompts && this.cfg.prompts.interject || '') +
                        `\n最近的聊天内容：\n${this.chatLogs.slice(-4).map(m => m.content).join('\n')}\n${from ? from.name : ''}: ${cleanMsg}`;
                    this._queueAsk(p, "interject", "System");
                }
            }
        }
    }

    // ---------- 安保 ----------
    _guardState() {
        if (!this._guardData) {
            this._guardData = { violations: {}, userMsgs: {}, banCooldown: {} };
        }
        return this._guardData;
    }
    _guard(from, text) {
        const st = this._guardState();
        const name = from.name;
        if (DRRR_ADMINS.includes(from.tripcode)) return false;
        if (this.isWhitelisted(from)) return false;   // 白名单内的人不受脏话安保/刷屏约束
        const words = String(this.cfg.bannedWords || '').split(',').map(w => w.trim()).filter(Boolean);
        let isViolation = false, reason = "";
        for (const word of words) {
            if (word && text.toLowerCase().includes(word.toLowerCase())) { isViolation = true; reason = `不雅词汇 (${word})`; break; }
        }
        const now = Date.now();
        if (!st.userMsgs[name]) st.userMsgs[name] = [];
        st.userMsgs[name] = st.userMsgs[name].filter(t => now - t < 3000);
        st.userMsgs[name].push(now);
        if (st.userMsgs[name].length >= 3) { isViolation = true; reason = "过度刷屏"; st.userMsgs[name] = []; }
        if (isViolation) {
            this.logLine(`🚨 触发安保: [${name}] ${reason}`);
            this._executeGuardAction(name, from.id, reason);
            return true;
        }
        return false;
    }
    _executeGuardAction(name, id, reason) {
        const st = this._guardState();
        if (st.banCooldown[name] && Date.now() - st.banCooldown[name] < 5000) return;
        st.banCooldown[name] = Date.now();
        if (!st.violations[name]) st.violations[name] = 0;
        st.violations[name]++;
        const action = st.violations[name] > 2 ? 'ban' : 'kick';
        this.logLine(`🚨 正在尝试${action === 'ban' ? '封禁' : '踢出'} ${name}...`);
        (async () => {
            const target = { id: id || '', name };
            const r = action === 'ban'
                ? await this.roomActions.banRoomMember(target, { source: 'guard' })
                : await this.roomActions.kickMember(target, { source: 'guard' });
            if (r.ok) {
                this.logLine(`✅ 已${action === 'ban' ? '封禁' : '踢出'} ${name}`);
            } else {
                this.logLine(`❌ ${action} 失败: ${r.error || '未知错误'}`);
            }
        })();
    }

    // ---------- 重连抑制 ----------
    _recordLeave(name, reason) {
        if (!name) return;
        this._leaveTracker.set(name, { ts: Date.now(), reason });
    }
    _checkRejoin(name) {
        const entry = this._leaveTracker.get(name);
        if (!entry) return { isRejoin: false };
        const elapsed = Date.now() - entry.ts;
        this._leaveTracker.delete(name);
        if (entry.reason === 'timeout') return { isRejoin: true, silent: true, elapsed, reason: 'timeout' };
        if (elapsed < RECONNECT_SILENT_MS) return { isRejoin: true, silent: true, elapsed, reason: 'leave' };
        if (elapsed < RECONNECT_SOFT_MS) return { isRejoin: true, silent: false, elapsed, reason: 'leave' };
        return { isRejoin: false };
    }

    // ---------- 任务队列 ----------
    _queueAsk(userMessage, type, senderName) {
        if (type === 'interject') {
            if (this._askRunning) { this.logLine("⏸️ 正在思考，跳过插嘴"); return; }
            this.askAPI(userMessage, type, senderName).catch(e => this.logLine(`❌ ${e.message}`));
            return;
        }
        if (this._askQueue.length >= MAX_QUEUE) {
            this.logLine(`⚠️ 队列已满（${MAX_QUEUE}），丢弃来自 ${senderName} 的请求`);
            return;
        }
        this._askQueue.push({ userMessage, type, senderName });
        if (!this._askRunning) this._processQueue();
    }
    async _processQueue() {
        if (this._askRunning) return;
        this._askRunning = true;
        while (this._askQueue.length > 0) {
            const task = this._askQueue.shift();
            try { await this.askAPI(task.userMessage, task.type, task.senderName); }
            catch (e) { this.logLine(`❌ 队列任务异常: ${e.message}`); }
        }
        this._askRunning = false;
    }

    // ---------- 连续消息合并 ----------
    _bufferChatMessage(senderName, cleanMsg) {
        const key = senderName;
        let entry = this._msgBuffer.get(key);
        if (entry) {
            entry.msgs.push(cleanMsg);
            clearTimeout(entry.timer);
        } else {
            entry = { msgs: [cleanMsg], timer: null };
            this._msgBuffer.set(key, entry);
        }
        entry.timer = setTimeout(() => {
            const current = this._msgBuffer.get(key);
            if (!current || current !== entry) return;
            this._msgBuffer.delete(key);
            const combined = entry.msgs.join(' / ');
            if (entry.msgs.length > 1) this.logLine(`📎 合并 ${senderName} 的 ${entry.msgs.length} 条消息`);
            this._queueAsk(combined, "chat", senderName);
        }, MERGE_WINDOW_MS);
    }

    // ---------- 大模型 API ----------
    getChatApiUrl() {
        let base = String(this.cfg.apiBase || DEFAULT_API_BASE).replace(/\/+$/, '');
        if (/\/chat\/completions$/i.test(base)) return base;
        if (/\/v\d+$/i.test(base)) return base + '/chat/completions';
        return base + '/v1/chat/completions';
    }

    async apiFetch(url, options, retry = 0) {
        const MAX_RETRY = 2;
        let res, text;
        try {
            res = await fetch(url, options);
            text = await res.text();
        } catch (e) {
            if (retry < MAX_RETRY) {
                const delay = 2000 * Math.pow(2, retry);
                this.logLine(`⏳ 网络错误，${Math.round(delay / 1000)}s 后重试 (${retry + 1}/${MAX_RETRY})`);
                await new Promise(r => setTimeout(r, delay));
                return this.apiFetch(url, options, retry + 1);
            }
            throw new DrrrAIError(`网络请求失败: ${e.message}`);
        }
        if (!res.ok && RETRYABLE_STATUS.includes(res.status) && retry < MAX_RETRY) {
            const delay = 2000 * Math.pow(2, retry);
            this.logLine(`⏳ HTTP ${res.status}，${Math.round(delay / 1000)}s 后重试 (${retry + 1}/${MAX_RETRY})`);
            await new Promise(r => setTimeout(r, delay));
            return this.apiFetch(url, options, retry + 1);
        }
        if (!res.ok) throw new DrrrAIError(`API HTTP ${res.status}: ${text.slice(0, 300)}`);
        try { return JSON.parse(text); } catch { throw new DrrrAIError(`API 返回非 JSON: ${text.slice(0, 200)}`); }
    }

    // ---------- 主对话 ----------
    async askAPI(userMessage, type, senderName) {
        if (!this.aiEnabled) return;
        const activeAis = this._activeAis();
        if (!activeAis.length) {
            this.logLine("❌ 没有启用的 AI，请在「配置 → AI 模型」里添加并启用");
            return;
        }
        const myName = this.profile.name;
        const recentCount = Math.max(0, Math.min(200, Number(this.cfg.contextMessages ?? 10) || 0));
        // 最近房间上下文（只剔除 AI 自己的话）
        const recentRoom = recentCount > 0
            ? this.chatLogs.slice(-recentCount).filter(m => !m.self).map(m => {
                const role = this._roleLabelFrom(m.from);
                return (role ? `[${role}] ` : '') + m.content;
            }).join('\n')
            : '';
        const resolvedName = resolveAlias(senderName);
        let contextMsg = `(对话对象: ${resolvedName || '未知'})\n`;
        if (recentRoom) contextMsg += `[最近的房间消息]\n${recentRoom}\n\n`;
        contextMsg += `[当前对话]\n${userMessage}`;
        const historySnapshot = this._mem.history.slice();
        const calibration = `\n【格式】先输出"思考：[内心独白]"，再输出"回复：[发送内容]"。\n【说话风格】像真人在聊天室打字：一条消息不超过30字，内容较长时用换行分成2-3条短句。\n【注意】[最近的房间消息]仅供参考背景，不要主动回应里面没 @ 你的话题；只回答[当前对话]的内容。`;

        this.logLine(`🧠 思考中...${activeAis.length > 1 ? `（${activeAis.length} 个 AI）` : ''}`);
        this.setThought("正在连接神经网络...");

        const replies = [];
        for (const ai of activeAis) {
            const aiLabel = ai.name || ai.id || 'AI';
            let prompt = this._buildPrompt(senderName, type, ai);
            if (historySnapshot.length > 0 && historySnapshot.length % 4 === 0) {
                prompt += "\n(提醒：严格保持角色设定)";
            }
            let messages;
            if (type === "interject") {
                messages = [
                    { role: "system", content: prompt + "\n插嘴群聊，直接输出一句吐槽，无前缀。" },
                    { role: "user", content: userMessage }
                ];
            } else {
                messages = [
                    { role: "system", content: prompt + calibration },
                    ...historySnapshot,
                    { role: "user", content: contextMsg }
                ];
            }

            let rawReply = '';
            try {
                rawReply = await this._chatOnce(messages, ai, { sender: resolvedName, text: userMessage });
            } catch (e) {
                this.logLine(`❌ [${aiLabel}] API 请求失败: ${e.message}`);
                this.setThought(`[${aiLabel}] 思考中断：${e.message}`);
                continue;
            }
            if (!rawReply) { this.logLine(`❌ [${aiLabel}] 返回为空`); continue; }

            let thinking = "", finalReply = rawReply;
            if (rawReply.includes("思考：") || rawReply.includes("思考:")) {
                const thoughtMatch = rawReply.match(/思考[：:]([\s\S]*?)(?=回复[：:]|$)/);
                const replyMatch = rawReply.match(/回复[：:]([\s\S]*)/);
                if (thoughtMatch) thinking = thoughtMatch[1].trim();
                if (replyMatch) finalReply = replyMatch[1].trim();
            }
            finalReply = this._limitReply(this._cleanReply(finalReply));
            if (!finalReply) {
                this.setThought(thinking || '（模型只返回了空回复）');
                this.logLine(`❌ [${aiLabel}] 回复为空（可能只有「回复：」前缀），已跳过发送`);
                continue;
            }
            this.setThought((activeAis.length > 1 ? `[${aiLabel}] ` : '') + (thinking || '（无思考内容，已直接回复）'));
            this.logLine(`📝${activeAis.length > 1 ? ` [${aiLabel}]` : ''} 回复(${finalReply.length}字): "${finalReply.slice(0, 60)}${finalReply.length > 60 ? '…' : ''}"`);
            replies.push(finalReply);
            if (this.cfg.autoSend !== false) {
                // 多个 AI 串行发送，避免消息交叉和触发发送限速
                await this.sendSplitMessage(finalReply).catch(() => { });
            } else {
                this.logLine("🔇 自动回复已关，内容仅记录不发送");
            }
        }

        if (!replies.length) return;

        if (type !== "interject") {
            this._mem.history.push({ role: "user", content: contextMsg });
            for (const reply of replies) this._mem.history.push({ role: "assistant", content: reply });
            if (this._mem.history.length > 20) this._mem.history = this._mem.history.slice(-20);
            this.saveMemoryNow();
            this._triggerBackgroundUpdates(resolvedName);
            this._summarizeIfNeeded().catch(() => { });
        } else {
            // 插嘴也是一次真实的发言：记进上下文，后续对话才不会像“没说过”
            for (const reply of replies) this._rememberEvent('插嘴', '根据最近的群聊主动插了一句话。', reply);
        }
    }

    _buildPrompt(senderName, type, ai = null) {
        const mem = this._mem;
        let prompt = String((ai && ai.persona) || this.cfg.persona || DEFAULT_PERSONA);
        if (mem.summary) prompt += `\n【之前对话摘要】${mem.summary}`;
        const resolvedName = resolveAlias(senderName);
        if (mem.mood && type !== "interject") prompt += `\n【心情】${mem.mood}`;
        if (mem.profiles[resolvedName] && type !== "interject") prompt += `\n【对 ${resolvedName} 的印象】${mem.profiles[resolvedName]}`;
        // 主人识别走 Tripcode；遇到主人时记住其名字，说话时在人设上下文里标注
        if (this._masterNames && senderName && this._masterNames.has(senderName)) {
            prompt += `\n【主人】现在和你说话的是你的主人（开发者），人设里提到的"主人"就是 TA。`;
        }
        return prompt;
    }

    _triggerBackgroundUpdates(senderName) {
        const mem = this._mem;
        const resolvedName = resolveAlias(senderName);
        const recentContext = mem.history.slice(-4).map(m => `${m.role === 'user' ? '对方' : 'AI'}: ${m.content}`).join('\n');
        const now = Date.now();
        if (!this._activeAis().length) return;

        if (!this._bgMoodTs || now - this._bgMoodTs > 30000) {
            this._bgMoodTs = now;
            this._chatOnce([
                { role: "system", content: "用两个词概括AI当前心情。只输出这两个词。" },
                { role: "user", content: recentContext }
            ]).then(reply => {
                const mood = String(reply || '').trim();
                if (mood && mood.length > 0 && mood.length < 15) { mem.mood = mood; this.saveMemoryNow(); }
            }).catch(() => { });
        }

        if (!mem.interactionCounts[resolvedName]) mem.interactionCounts[resolvedName] = 0;
        mem.interactionCounts[resolvedName]++;

        if (mem.interactionCounts[resolvedName] % 3 === 0) {
            const userHistory = mem.history
                .filter(m => m.role === 'user' && m.content.includes(resolvedName))
                .slice(-6).map(m => m.content).join('\n');
            const oldProfile = mem.profiles[resolvedName] || "无";
            const promptProfile = `根据用户"${resolvedName}"最近发言更新侧写。格式：【人物侧写:${resolvedName}】[特征] ≤30字 [语录] 最多2句原话。\n\n旧侧写：${oldProfile}\n发言：\n${userHistory}`;
            this._chatOnce([{ role: "user", content: promptProfile }]).then(reply => {
                const match = reply.match(/【人物侧写[:：](.*?)】(.*?)(?=\n|$)/);
                if (match) {
                    const n = resolveAlias(match[1].trim());
                    const p = match[2].trim();
                    if (n && p) { mem.profiles[n] = p; this.saveMemoryNow(); this.logLine(`👤 侧写更新: ${resolvedName}`); }
                }
            }).catch(() => { });
        }
    }

    async _summarizeIfNeeded() {
        const mem = this._mem;
        if (mem._summaryLock) return;
        if (mem.history.length <= 16) return;
        mem._summaryLock = true;
        try {
            if (!this._activeAis().length) return;
            const toSummarize = mem.history.slice(0, 10);
            const oldSummary = mem.summary || '';
            const text = toSummarize.map(m => `${m.role === 'user' ? '对方' : 'AI'}: ${m.content}`).join('\n');
            const prompt = `把以下对话压缩成不超过100字的摘要。用第一人称"我"指代AI，保留关键人物关系和话题。直接输出摘要。\n${oldSummary ? `已有摘要（合并进去）：${oldSummary}\n` : ''}\n对话：\n${text}`;
            const summary = await this._chatOnce([{ role: "user", content: prompt }]);
            if (summary && summary.length < 600) {
                mem.history = mem.history.slice(10);
                mem.summary = summary;
                this.saveMemoryNow();
                this.logLine(`📝 上下文已压缩（摘要 ${summary.length} 字，保留 ${mem.history.length} 条）`);
            }
        } catch (e) {
            this.logLine(`⚠️ 摘要失败: ${e.message}`);
        } finally { mem._summaryLock = false; }
    }

    // ---------- 欢迎 / 送别 ----------
    async _welcome(guestName, isRejoin) {
        if (!this.aiEnabled) return;
        if (!this._activeAis().length) return;
        if (this.cfg.autoSend === false) { this.logLine(`🚪 ${guestName} ${isRejoin ? '回来' : '进房'}（自动回复已关，跳过欢迎词）`); return; }
        this.logLine(`🚪 ${guestName} ${isRejoin ? '回来' : '进房'}...`);
        const persona = String(this.cfg.persona || DEFAULT_PERSONA);
        const recent = this.chatLogs.slice(-6).map(m => m.content).join('\n');
        const contextBlock = recent ? `\n\n[最近的房间消息]\n${recent}` : '';
        const prompt = isRejoin
            ? `${persona}${contextBlock}\n\n任务：有个叫 "${guestName}" 的人刚离开又回来了。请简短说一句"回来了？"之类的招呼，30字以内。`
            : `${persona}${contextBlock}\n\n有个叫 "${guestName}" 的新人进房了。请结合ta的名字吐槽或抖个机灵。禁止使用前缀，字数50字以内。`;
        let reply = '';
        try {
            reply = await this._chatOnce([
                { role: "system", content: prompt },
                { role: "user", content: isRejoin ? "请生成招呼语。" : "请生成欢迎词。" }
            ]);
        } catch (e) {
            this.logLine(`❌ 欢迎词失败: ${e.message}`);
        }
        const fallback = isRejoin ? `欢迎回来，${guestName}～` : `欢迎 ${guestName} 进房～`;
        const finalText = this._cleanReply(reply || fallback);
        try {
            if (reply) await this.sendSplitMessage(finalText);
            else await this.sendAsBot(finalText);
        } catch (e) {
            this.logLine(`❌ 欢迎词发送失败: ${e.message}`);
            return;
        }
        this._rememberEvent(isRejoin ? '欢迎回来' : '欢迎', `${guestName} ${isRejoin ? '回到房间' : '进入房间'}`, finalText);
    }

    async _farewell(guestName) {
        if (!this.aiEnabled) return;
        if (!this._activeAis().length) return;
        if (this.cfg.autoSend === false) { this.logLine(`🚪 ${guestName} 离开（自动回复已关，跳过送别词）`); return; }
        this.logLine(`🚪 ${guestName} 离开...`);
        const persona = String(this.cfg.persona || DEFAULT_PERSONA);
        const recent = this.chatLogs.slice(-6).map(m => m.content).join('\n');
        const contextBlock = recent ? `\n\n[最近的房间消息]\n${recent}` : '';
        const prompt = `${persona}${contextBlock}\n\n任务：有个叫 "${guestName}" 的人离开了。请简短吐槽一句或道个别，30字以内。`;
        try {
            const reply = this._cleanReply(await this._chatOnce([
                { role: "system", content: prompt },
                { role: "user", content: "请生成送别词。" }
            ]));
            if (reply) {
                // 发送后进入消息记录/面板
                try {
                    await this.sendSplitMessage(reply);
                } catch (sendErr) {
                    this.logLine(`❌ 送别词发送失败: ${sendErr.message}`);
                    return;
                }
                this._rememberEvent('送别', `${guestName} 离开房间`, reply);
            }
        } catch (e) { this.logLine(`❌ 送别词失败: ${e.message}`); }
    }

    // ---------- 分段发送 ----------
    /** 去掉模型偶尔带出的「回复：」前缀（支持全角/半角冒号、前后空白、重复前缀、Markdown 粗体） */
    _cleanReply(text) {
        let s = String(text == null ? '' : text).trim();
        let prev;
        do {
            prev = s;
            s = s.replace(/^(?:\*\*)?\s*回复\s*[：:]\s*(?:\*\*)?\s*/u, '').trim();
        } while (s !== prev);
        return s;
    }

    splitReply(text) {
        text = String(text || '').trim();
        if (!text) return [];
        if (text.length <= 8) return [text];
        const byLine = text.split(/\n+/).map(s => s.trim()).filter(Boolean);
        if (byLine.length >= 2) return byLine.slice(0, 4);
        if (text.length > 15) {
            const bySentence = text.match(/[^。！？.!?～~]+[。！？.!?～~]*/g);
            if (bySentence && bySentence.length > 1) {
                return bySentence.map(s => s.trim()).filter(Boolean).slice(0, 4);
            }
        }
        if (text.length > 15 && /[，,、；;]/.test(text)) {
            let byComma = text.split(/[，,、；;]/).map(s => s.trim()).filter(Boolean);
            if (byComma.length > 1) {
                if (byComma[0] && byComma[0].length < 4 && byComma.length > 1) {
                    byComma[1] = byComma[0] + '，' + byComma[1];
                    byComma.shift();
                }
                return byComma.slice(0, 4);
            }
        }
        return [text];
    }

    /** 发送 AI 回复（分段 + 延迟），并立即记录/推送（不依赖轮询回显） */
    async sendSplitMessage(text) {
        text = this._cleanReply(text);
        const parts = this.splitReply(text);
        if (parts.length === 0) return;
        for (let i = 0; i < parts.length; i++) {
            await this.sendAsBot(parts[i]);
            if (i < parts.length - 1) {
                const delay = 1500 + Math.random() * 800;
                await new Promise(r => setTimeout(r, delay));
            }
        }
    }

    _selfProfile() {
        const p = this.profile || {};
        return {
            id: p.id || '', name: p.name || '', icon: p.icon || '', tripcode: p.tripcode || '',
            device: (this.client && this.client.device) || '',
            color: p.color || ''
        };
    }

    /** 清理过期的原生命令待确认记录（例如服务器返回纯文本反馈后不会再有回显） */
    _prunePendingNative(now = Date.now()) {
        if (!Array.isArray(this._pendingNative)) this._pendingNative = [];
        if (this._pendingNative.some(p => now - p.at > 20000)) {
            this._pendingNative = this._pendingNative.filter(p => now - p.at <= 20000);
        }
    }

    _dropPendingNative(id) {
        if (!Array.isArray(this._pendingNative)) return;
        this._pendingNative = this._pendingNative.filter(p => p.id !== id);
    }

    /**
     * 由 AccountRuntime.processTalk 在收到“自己的回显”时调用。
     * 只有当前有待确认的原生命令、且回显类型匹配时才放行到面板显示，避免普通发言或音乐面板点歌出现重复气泡。
     */
    claimNativeEcho(talk) {
        if (!talk || !talk.self) return false;
        this._prunePendingNative();
        const type = String(talk.type || 'message');
        const idx = this._pendingNative.findIndex(p => {
            if (p.kind === 'me') {
                if (type !== 'me') return false;
                const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
                return norm(talk.content || talk.rawMessage || talk.message || '') === norm(p.action || '');
            }
            if (p.kind === 'roll') return type === 'roll';
            if (p.kind === 'share') return type === 'music';
            return type !== 'message' && type !== 'me' && type !== 'roll' && type !== 'music';
        });
        if (idx < 0) return false;
        this._pendingNative.splice(idx, 1);
        return true;
    }

    /**
     * DRRR 原生命令统一发送：不再乐观推送一条“/roll”样子的普通消息，也不再按普通 message 等回显；
     * 成功时等服务器回包（roll / me / music）后按真实事件显示，失败时返回服务器纯文本反馈。
     */
    async _sendNativeCommand(native, text, { verifyTimeoutMs = 2000, maxAttempts = 4 } = {}) {
        const now = Date.now();
        const talkId = 'self-cmd-' + now + '-' + Math.random().toString(36).slice(2, 6);
        this.isSendingAI = true;
        this.mySentHistory.push(String(text).replace(/\s+/g, ''));
        if (this.mySentHistory.length > 10) this.mySentHistory.shift();
        if (native.kind === 'leave') {
            try {
                if (typeof this.requestLeave === 'function') await this.requestLeave();
                else await this.client.leaveRoom();
                this.logLine('🚪 已执行原生命令 /leave，离开当前房间（不会自动回房）');
                return {
                    talkId, mentionIds: [], native: 'leave', confirmed: true, accepted: true,
                    attempts: 1, left: true, feedback: ''
                };
            } catch (e) {
                this.logLine(`❌ /leave 执行失败: ${e.message}`);
                throw e;
            } finally {
                setTimeout(() => { this.isSendingAI = false; }, 500);
            }
        }
        this._prunePendingNative(now);
        this._pendingNative.push({ id: talkId, kind: native.kind, raw: text, action: native.action, at: now });
        try {
            // 原生动作不使用轻言轻语 loudness / 附件 / mention，保持与网页端指令一致的提交方式
            const sr = await this.client.sendMessage(text, { reliable: true, verifyTimeoutMs, maxAttempts });
            const info = (sr && typeof sr === 'object') ? sr : {};
            const feedback = String(info.feedback || (typeof info.raw === 'string' ? info.raw : '') || '').trim();
            if (feedback) {
                this._dropPendingNative(talkId);
                this.logLine(`ℹ️ 原生命令反馈 ${text.slice(0, 40)} → ${feedback.slice(0, 120)}`);
            } else {
                this.logLine(`⌨️ 已发送原生命令 /${native.name}${native.rest ? ' ' + native.rest.trim().slice(0, 40) : ''}` +
                    `（${info.confirmed === false ? '已提交，未检测到回显' : '已确认'}）`);
            }
            return { talkId, mentionIds: [], ...info, native: native.kind, feedback };
        } catch (e) {
            this._dropPendingNative(talkId);
            this.logLine(`❌ 原生命令发送失败 ${text.slice(0, 40)}: ${e.message}`);
            throw e;
        } finally {
            setTimeout(() => { this.isSendingAI = false; }, 500);
        }
    }

    /**
     * 以当前账号身份发送（记录 + 推送 + 发送；quiet 遵循 轻言轻语；url 为图片/链接附件）。
     * reliable=true：面板手动发言使用——按正文里的 @名字 自动带上 mention，并等待送达确认/自动重发；
     * 会额外推送 talk-status 事件（sent / failed），面板据此标记气泡状态。
     */
    async sendAsBot(text, { to = null, toName = '', forceQuiet = null, url = '', reliable = false, verifyTimeoutMs = 2000, maxAttempts = 4 } = {}) {
        text = this._cleanReply(text);
        const attachUrl = normalizeAttachmentUrl(url);
        // DRRR 原生命令（/me、/mc、/roll、/leave、/share…）走独立发送/回显路径；
        // 私聊里、带附件 URL 时不当作聊天室指令（与官方网页行为一致，保持普通消息）。
        if (!to && !attachUrl) {
            const native = parseDrrrCommand(text);
            if (native) return await this._sendNativeCommand(native, text, { verifyTimeoutMs, maxAttempts });
        }
        const defaultMe = this.cfg && this.cfg.type !== 'chat';
        const meOn = this.cfg.meMode === undefined ? defaultMe : !!this.cfg.meMode;
        const quiet = forceQuiet === null ? meOn : !!forceQuiet;
        const now = Date.now();
        const talkId = 'self-' + now + '-' + Math.random().toString(36).slice(2, 6);
        const from = this._selfProfile();
        const message = String(text);
        // @ 生效：把正文里确实 @ 到的在线房间成员 id 作为 mention 表单字段发给 DRRR（与官方前端提交时的过滤逻辑一致）
        let mentionIds = [];
        if (!to) {
            const users = (this.client && this.client.room && Array.isArray(this.client.room.users)) ? this.client.room.users : [];
            try { mentionIds = findMentionIds(message, users); } catch { mentionIds = []; }
        }
        this.isSendingAI = true;
        this.mySentHistory.push(String(text).replace(/\s+/g, ''));
        if (this.mySentHistory.length > 10) this.mySentHistory.shift();
        this.pushChatLog(this.profile.name, normalizeChatLogText(message), true, {
            id: talkId,
            ts: now,
            type: 'message',
            from,
            to: to || '',
            toName: to ? String(toName || '') : '',
            secret: !!to,
            loudness: quiet ? 3 : null,
            device: from.device,
            url: attachUrl || undefined
        });
        this.emit('talk', {
            id: talkId,
            type: 'message',
            message,
            from,
            to: to || '',
            toName: to ? String(toName || '') : '',
            secret: !!to,
            loudness: quiet ? 3 : null,
            device: from.device,
            ...(attachUrl ? { url: attachUrl } : {}),
            self: true,
            time: now
        });
        try {
            const sr = await this.client.sendMessage(text, {
                to, quiet, url: attachUrl, mention: mentionIds,
                reliable, ...(reliable ? { verifyTimeoutMs, maxAttempts } : {})
            });
            const srInfo = (sr && typeof sr === 'object') ? sr : {};
            this.logLine(`💬 ${quiet ? '🤫' : ''}${attachUrl ? '🖼 ' : ''} ${String(text).slice(0, 60)}` +
                (reliable && srInfo.confirmed === false ? '（已提交，未检测到回显）' : ''));
            if (reliable) {
                this.emit('talk-status', {
                    id: talkId, status: 'sent',
                    confirmed: srInfo.confirmed !== false,
                    attempts: Number(srInfo.attempts) || 1,
                    alreadySent: !!srInfo.alreadySent
                });
            }
            return { talkId, mentionIds, ...srInfo };
        } catch (e) {
            this.logLine(`❌ 发送失败: ${e.message}`);
            if (reliable) this.emit('talk-status', { id: talkId, status: 'failed', error: String(e.message || e) });
            throw e;
        } finally {
            setTimeout(() => { this.isSendingAI = false; }, 500);
        }
    }

    /** 手动 /me 动作消息（最小号字样式：定时播报、指令回执等） */
    async sendMeAsBot(text) {
        const rawText = String(text);
        const logText = normalizeChatLogText(rawText);
        const clean = logText.replace(/\n+/g, ' ');
        const now = Date.now();
        const talkId = 'self-me-' + now + '-' + Math.random().toString(36).slice(2, 6);
        const from = this._selfProfile();
        this.pushChatLog(this.profile.name, logText, true, {
            id: talkId,
            ts: now,
            type: 'me',
            from,
            device: from.device
        });
        this.emit('talk', {
            id: talkId, type: 'me', message: String(text),
            from,
            device: from.device,
            self: true, time: now
        });
        await this.client.sendMe(text);
        this.logLine(`📢 已发送(/me): ${clean.slice(0, 40)}`);
    }

    // ---------- 定时播报（独立于 AI 引擎开关；bot 与聊天账号都可用） ----------
    _renderSchedule(tpl) {
        const d = new Date();
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        const week = '日一二三四五六'[d.getDay()];
        const cn = (hh + mm).replace(/[0-9]/g, s => '〇一二三四五六七八九'[Number(s)]);
        return String(tpl)
            .replaceAll('{time}', `${hh}:${mm}`)
            .replaceAll('{cn_time}', cn)
            .replaceAll('{hour}', hh)
            .replaceAll('{minute}', mm)
            .replaceAll('{weekday}', `周${week}`);
    }

    _nextScheduleAt(mode, intervalMin, jitterMin) {
        const intervalMs = Math.max(60000, intervalMin * 60000);
        if (mode === 'fixed') {
            const d = new Date();
            const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
            const elapsed = Date.now() - dayStart;
            const k = Math.floor(elapsed / intervalMs) + 1;
            return dayStart + k * intervalMs;
        }
        const jitterMs = Math.max(0, jitterMin * 60000);
        return Date.now() + Math.max(30000, intervalMs + (Math.random() * 2 - 1) * jitterMs);
    }

    /** 定时播报样式；旧配置缺 hourlyStyle 时沿用原 meMode 语义 */
    _resolveHourlyStyle() {
        const raw = String(this.cfg.hourlyStyle || '').trim().toLowerCase();
        if (raw === 'normal' || raw === 'quiet' || raw === 'action') return raw;
        const defaultMe = this.cfg.type !== 'chat';
        const meOn = this.cfg.meMode === undefined ? defaultMe : !!this.cfg.meMode;
        return meOn ? 'quiet' : 'normal';
    }

    checkHourlyBroadcast() {
        if (!this.cfg.toggles || !this.cfg.toggles.hourly) {
            this._schedNextAt = 0;
            this._schedSig = '';
            return;
        }
        const intervalMin = Math.max(1, Number(this.cfg.hourlyIntervalMin) || 30);
        const jitterMin = Math.max(0, Number(this.cfg.hourlyJitterMin) || 0);
        const mode = this.cfg.hourlyMode === 'interval' ? 'interval' : 'fixed';
        const sig = `${mode}|${intervalMin}|${jitterMin}`;
        if (sig !== this._schedSig) { this._schedSig = sig; this._schedNextAt = 0; }
        if (!this._schedNextAt) this._schedNextAt = this._nextScheduleAt(mode, intervalMin, jitterMin);
        if (Date.now() < this._schedNextAt) return;

        const pool = (Array.isArray(this.cfg.hourlyMessages) ? this.cfg.hourlyMessages : [])
            .map(s => String(s == null ? '' : s).trim()).filter(Boolean);
        this._schedNextAt = this._nextScheduleAt(mode, intervalMin, jitterMin);
        if (!pool.length) {
            this.logLine('⚠️ 定时播报已启用，但没有配置播报内容');
            return;
        }
        const candidates = pool.filter(m => m !== this._lastHourlyMessage);
        const list = candidates.length ? candidates : pool;
        const tpl = list[Math.floor(Math.random() * list.length)];
        this._lastHourlyMessage = tpl;
        const text = this._renderSchedule(tpl);
        if (!text) return;
        const style = this._resolveHourlyStyle();
        if (style === 'action') {
            const actionText = /^\/me(?:\s|$)/i.test(text) ? text : '/me ' + text;
            this.sendAsBot(actionText).catch(e => this.logLine(`❌ 定时播报失败: ${e.message}`));
        } else {
            this.sendAsBot(text, { forceQuiet: style === 'quiet' }).catch(e => this.logLine(`❌ 定时播报失败: ${e.message}`));
        }
    }

    // ---------- 日结 / 日记 ----------
    /** AI 日记自动生成开关（config.ai.toggles.diary；缺省开启，保持旧行为） */
    get diaryEnabled() {
        return !(this.cfg && this.cfg.toggles && this.cfg.toggles.diary === false);
    }

    /** 每天写日记的时间（config.ai.diaryTime，默认 23:57） */
    get diaryTime() {
        const raw = String((this.cfg && this.cfg.diaryTime) || '23:57').trim();
        const m = raw.match(/^(\d{1,2})\s*[:：]\s*(\d{1,2})$/);
        const h = m ? Number(m[1]) : 23;
        const mi = m ? Number(m[2]) : 57;
        return {
            hour: Math.min(23, Math.max(0, h || 0)),
            minute: Math.min(59, Math.max(0, mi || 0))
        };
    }

    /** 某天是否已经写过日记（aiDiaries 里的条目以 `--- 日期 ---` 开头） */
    hasDiary(dateStr) {
        return this.aiDiaries.some(t => String(t).startsWith(`--- ${dateStr} ---`));
    }

    /** 同一天只保留一份（补写/重写时替换，避免重复条目） */
    _replaceDated(list, dateStr, text) {
        const prefix = `--- ${dateStr} ---`;
        const i = list.findIndex(t => String(t).startsWith(prefix));
        if (i >= 0) list[i] = text;
        else list.push(text);
    }

    /** 聊天记录里出现过的日期（按时间从早到晚） */
    _chatLogDates() {
        const map = new Map();
        for (const l of this.chatLogs) {
            if (!l || !l.date) continue;
            const ts = Number(l.ts) || 0;
            if (!map.has(l.date) || ts < map.get(l.date)) map.set(l.date, ts);
        }
        return [...map.entries()].sort((a, b) => a[1] - b[1]).map(x => x[0]);
    }

    /**
     * 把某天的聊天记录整理成给模型阅读的文本；超长时按条数均匀抽样。
     */
    _buildDayTranscript(dayLogs, maxChars) {
        const limit = Math.max(2000, Number(maxChars) || Number(this.cfg && this.cfg.diaryMaxChars) || 24000);
        const lines = this._collapseSpaceBroadcasts(dayLogs).map(l => String((l && l.content) || '')).filter(Boolean);
        const full = lines.join('\n');
        if (full.length <= limit) return full;

        const avgLen = Math.max(1, full.length / Math.max(1, lines.length));
        const keep = Math.max(2, Math.floor(limit / avgLen));
        if (keep < lines.length) {
            const picked = [];
            const step = (lines.length - 1) / (keep - 1);
            for (let i = 0; i < keep; i++) {
                const idx = Math.round(i * step);
                if (!picked.length || picked[picked.length - 1] !== lines[idx]) picked.push(lines[idx]);
            }
            const sampled = `（全天共 ${lines.length} 条，以下为均匀抽样，已覆盖全天）\n${picked.join('\n')}`;
            if (sampled.length <= limit * 1.2) return sampled;
        }

        // 单条过长或抽样后仍超限：保留开头和结尾，中间标注省略
        const headLen = Math.floor(limit * 0.35);
        const tailLen = limit - headLen;
        const omitted = Math.max(0, full.length - headLen - tailLen);
        return `${full.slice(0, headLen)}\n…（中间省略约 ${omitted} 字）…\n${full.slice(-tailLen)}`;
    }

    /**
     * 生成某一天的总结与日记（默认今天；可指定 dateStr 补写历史）
     * @param {{dateStr?:string, force?:boolean, withProfiles?:boolean, scheduled?:boolean, label?:string}} [opts]
     * @returns {Promise<boolean>} 日记是否成功写入
     */
    async triggerDailySummary(opts = {}) {
        const day = opts.dateStr || nowDate();
        const label = opts.label || '';
        if (opts.scheduled && !this.diaryEnabled) { this.logLine('📔 自动 AI 日记已关闭，跳过日结'); return false; }
        if (!this.aiEnabled) { this.logLine("🔇 AI 未开启，跳过日结"); return false; }
        if (!this._activeAis().length) return false;
        if (opts.scheduled && this._mem.lastDiaryDate === day) {
            this.logLine(`📔 ${day} 的日记已写过，跳过`);
            return false;
        }
        if (!opts.force && this.hasDiary(day)) {
            this.logLine(`📔 ${day} 已有日记，跳过`);
            return false;
        }

        const dayLogs = this.chatLogs.filter(l => l.date === day);
        if (!dayLogs.length) { this.logLine(`💤 ${day} 没有聊天记录，跳过日结。`); return false; }

        this.logLine(`📝 正在生成 ${day} 的总结与日记${label ? `（${label}）` : ''}...`);
        const logText = this._buildDayTranscript(dayLogs);

        const existingProfilesStr = Object.keys(this._mem.profiles).length
            ? Object.entries(this._mem.profiles).map(([n, p]) => `【${n}】${p}`).join('\n')
            : "无";

        const promptSummary = `根据 ${day} 的聊天记录完成两项任务：
任务一：写"当日事件总结"（≤100字）。
任务二：提取主要发言人性格侧写+语言示例。
格式：
[总结]
（总结）
[侧写]
【人物侧写:名字】[特征] ... [语录] 1."..." 2."..."

已有侧写：
${existingProfilesStr}

聊天记录：
${logText}`;

        try {
            const reply = await this._chatOnce([{ role: "user", content: promptSummary }]);
            let summaryText = reply, profileText = "";
            if (reply.includes("[总结]") && reply.includes("[侧写]")) {
                const sumMatch = reply.match(/\[总结\]([\s\S]*?)(?=\[侧写\]|$)/);
                const profMatch = reply.match(/\[侧写\]([\s\S]*)/);
                if (sumMatch) summaryText = sumMatch[1].trim();
                if (profMatch) profileText = profMatch[1].trim();
            }
            this._replaceDated(this.dailyLogs, day, `--- ${day} ---\n${summaryText}`);
            if (this.dailyLogs.length > 60) this.dailyLogs = this.dailyLogs.slice(-60);
            if (opts.withProfiles !== false && profileText) {
                const matches = profileText.matchAll(/【人物侧写[:：](.*?)】(.*?)(?=\n|$)/g);
                for (const m of matches) {
                    const n = resolveAlias(m[1].trim());
                    const p = m[2].trim();
                    if (n && p) this._mem.profiles[n] = p;
                }
                this.saveMemoryNow();
            }
            this.markExtraDirty();
            this.logLine(`✅ ${day} 总结已保存`);
        } catch (e) { this.logLine(`❌ ${day} 总结失败: ${e.message}`); }

        const promptDiary = `${this.cfg.persona || DEFAULT_PERSONA}\n\n当前心情：${this._mem.mood}\n\n以该角色第一人称写 ${day} 这一天的私密日记，150-200字。直接输出日记内容。\n\n聊天记录：\n${logText}`;
        try {
            const diary = await this._chatOnce([{ role: "user", content: promptDiary }]);
            this._replaceDated(this.aiDiaries, day, `--- ${day} ---\n${diary}\n`);
            if (this.aiDiaries.length > 60) this.aiDiaries = this.aiDiaries.slice(-60);
            // 只有定时任务才记「今天写过了」，避免手动/补写把当天的 23:57 顶掉
            if (opts.scheduled) {
                this._mem.lastDiaryDate = day;
                this.saveMemoryNow();
            }
            this.markExtraDirty();
            this.logLine(`✅ ${day} 的 AI 日记已保存`);
            return true;
        } catch (e) { this.logLine(`❌ ${day} 日记失败: ${e.message}`); return false; }
    }

    /**
     * 检查漏写的日记：聊天记录里有但 aiDiaries 缺失时补写。
     * 只看最近 lookbackDays 天，每次最多补 maxPerRun 天。
     */
    async checkMissingDiaries({ reason = '', lookbackDays = 7, maxPerRun = 2 } = {}) {
        if (this._diaryBackfillBusy) return { written: 0, busy: true };
        if (!this.diaryEnabled) return { written: 0, disabled: true };
        if (!this.aiEnabled || !this._activeAis().length) return { written: 0 };
        this._diaryBackfillBusy = true;
        try {
            const today = nowDate();
            const recent = this._chatLogDates().filter(d => d !== today).slice(-lookbackDays);
            const missing = recent.filter(d => !this.hasDiary(d));
            if (!missing.length) {
                this.logLine(`📔 日记检查${reason ? `（${reason}）` : ''}：最近 ${recent.length} 天没有缺漏`);
                return { written: 0, missing: [] };
            }
            this.logLine(`📔 日记检查${reason ? `（${reason}）` : ''}：缺 ${missing.length} 天 → ${missing.join('、')}`);
            let written = 0;
            for (const d of missing.slice(0, maxPerRun)) {
                if (!this.aiEnabled) break;
                const ok = await this.triggerDailySummary({ dateStr: d, force: true, withProfiles: false, label: '补写' });
                if (ok) written++;
                await new Promise(r => setTimeout(r, 3000));
            }
            if (written) this.logLine(`📔 已补写 ${written} 天日记`);
            return { written, missing };
        } finally {
            this._diaryBackfillBusy = false;
            this._lastDiaryScanAt = Date.now();
        }
    }

    /** 固定时段（02:07 / 08:07 / 14:07 / 20:07）检查漏写日记；启动 3 分钟后也查一次 */
    checkMissingDiariesIfDue() {
        if (!this.diaryEnabled) return;
        if (!this.aiEnabled || !this._activeAis().length) return;
        if (!this._startupDiaryInit) {
            this._startupDiaryInit = true;
            this._startupDiaryAt = Date.now() + 180000;
            this._startupDiaryPending = true;
        }
        if (this._startupDiaryPending && Date.now() >= this._startupDiaryAt) {
            this._startupDiaryPending = false;
            this.checkMissingDiaries({ reason: '启动检查' }).catch(() => { });
            return;
        }
        const now = new Date();
        if (now.getMinutes() !== 7 || ![2, 8, 14, 20].includes(now.getHours())) return;
        if (Date.now() - (this._lastDiaryScanAt || 0) < 3600000) return;
        this._lastDiaryScanAt = Date.now();
        this.checkMissingDiaries({ reason: '定时检查' }).catch(() => { });
    }

    /** 每分钟检查：到点（默认 23:57）写当日总结与日记（当天已有也会用全天记录重写一份） */
    checkDailySummary() {
        if (!this.diaryEnabled) return;
        const t = this.diaryTime;
        const now = new Date();
        if (now.getHours() !== t.hour || now.getMinutes() !== t.minute) return;
        const last = this._lastDailySummary || 0;
        if (Date.now() - last < 60000 * 10) return;
        this._lastDailySummary = Date.now();
        const hhmm = `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`;
        this.triggerDailySummary({ scheduled: true, force: true, label: `每日 ${hhmm}` }).catch(() => { });
        setTimeout(() => this.checkMissingDiaries({ reason: '日结后检查' }).catch(() => { }), 15000);
    }

    clearMemory() {
        // 仅清空 AI 上下文/记忆，聊天记录完整保留
        this._mem.history = [];
        this._mem.mood = "平静";
        this._mem.interactionCounts = {};
        this._mem.summary = "";
        this.saveMemoryNow();
        this.logLine("🧹 已清空 AI 上下文（聊天记录保留）");
    }
}

class DrrrAIError extends Error { }

module.exports = { AIBrain, DEFAULT_PERSONA, DEFAULT_API_BASE, escapeHtml, resolveAlias };
