// ======================================================
// src/public/bot-events.js —— Bot 自定义事件（声明式，安全子集；前后端共享）
// 事件 → 条件（发送者正则 / 内容正则）→ 动作；不做任意脚本 eval/浪语执行。
// 浏览器暴露 window.BotEvents；Node 可 require（UMD，无依赖）。
// ======================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.BotEvents = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const MAX_EVENT_RULES = 50;
    const MAX_EVENT_PATTERN_LENGTH = 200;
    const MAX_EVENT_TEXT_LENGTH = 140;
    const MAX_EVENT_NAME_LENGTH = 60;
    const MAX_EVENT_TARGET_LENGTH = 140;
    const MAX_PATTERN_INPUT_TEXT = 1000;
    const MAX_PATTERN_INPUT_USER = 200;
    const RULE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

    // 固定顺序的事件定义（无头/浏览器专属事件不实现）
    const EVENTS = [
        { key: 'message', label: '公聊消息' },
        { key: 'dm', label: '私聊消息' },
        { key: 'me', label: '/me 动作' },
        { key: 'join', label: '加入房间' },
        { key: 'leave', label: '离开房间' },
        { key: 'timeout', label: '连接超时' },
        { key: 'new-host', label: '新房主' },
        { key: 'kick', label: '成员被踢' },
        { key: 'ban', label: '成员被封禁' },
        { key: 'unban', label: '成员被解封' },
        { key: 'roll', label: '掷骰' },
        { key: 'music', label: '分享音乐' },
        { key: 'new-description', label: '修改房间主题' },
        { key: 'room-profile', label: '房间资料更新' }
    ];

    // 固定顺序的动作定义（安全子集，不含脚本/浪人杀/音乐队列控制）
    const ACTIONS = [
        { key: 'say', label: '公聊发言', needsText: true, needsTarget: false, textLabel: '发言内容模板', textPlaceholder: '例如：欢迎 {user} 来到 {room}' },
        { key: 'me', label: '/me 小字通知', needsText: true, needsTarget: false, textLabel: '通知内容模板', textPlaceholder: '例如：{user} 在 {time} 触发了规则' },
        { key: 'dm', label: '私聊发送者', needsText: true, needsTarget: false, textLabel: '私聊内容模板', textPlaceholder: '例如：你在 {room} 的消息匹配了规则' },
        { key: 'room-name', label: '修改房名', needsText: true, needsTarget: false, textLabel: '房名模板', textPlaceholder: '例如：{room} 新名字' },
        { key: 'room-desc', label: '修改房间简介', needsText: true, needsTarget: false, textLabel: '房间简介模板', textPlaceholder: '例如：欢迎来到 {room}' },
        { key: 'room-limit', label: '修改人数上限', needsText: true, needsTarget: false, textLabel: '人数上限模板', textPlaceholder: '例如：30（2~50 的整数）' },
        { key: 'kick', label: '踢出成员', needsText: false, needsTarget: true, targetPlaceholder: '目标名字或 ID，如 {target} 或 {user}' },
        { key: 'ban', label: '封禁成员', needsText: false, needsTarget: true, targetPlaceholder: '目标名字或 ID，如 {target} 或 {user}' },
        { key: 'unban', label: '解封成员', needsText: false, needsTarget: true, targetPlaceholder: '目标名字或 ID，如 {target} 或 {user}' },
        { key: 'handover', label: '转让房主', needsText: false, needsTarget: true, targetPlaceholder: '目标名字或 ID，如 {user}' }
    ];

    const EVENT_MAP = {};
    for (const ev of EVENTS) EVENT_MAP[ev.key] = ev;
    const ACTION_MAP = {};
    for (const ac of ACTIONS) ACTION_MAP[ac.key] = ac;

    const TEMPLATE_VAR_KEYS = new Set([
        'user', 'text', 'target', 'room', 'event', 'time', 'date',
        '1', '2', '3', '4', '5', '6', '7', '8', '9'
    ]);

    function hasOwn(obj, key) {
        return Object.prototype.hasOwnProperty.call(obj, key);
    }

    function isPlainObject(v) {
        return !!v && typeof v === 'object' && !Array.isArray(v)
            && Object.prototype.toString.call(v) === '[object Object]';
    }

    function charLen(s) {
        return Array.from(String(s == null ? '' : s)).length;
    }

    function clampChars(s, max) {
        const chars = Array.from(String(s == null ? '' : s));
        if (chars.length <= max) return chars.join('');
        return chars.slice(0, max).join('');
    }

    function defaultCustomEvents() {
        return { enabled: false, rules: [] };
    }

    // ---------------- 正则安全启发式 ----------------

    /**
     * 启发式判断明显易灾难回溯的正则：
     * 1) 自身含量词的分组又被外层层量词修饰，例如 (a+)+、(.*)*、([a-z]+)*；
     * 2) 被量词修饰的分支分组存在重叠/可空前缀，例如 (a|aa)+。
     * 保守拒绝，不做完整 ReDoS 求解。
     */
    function isUnsafeRegexPattern(pattern) {
        const p = String(pattern == null ? '' : pattern);
        if (!p) return false;
        const stack = []; // { hasQuantifier, contentStart }
        let i = 0;
        const quantAt = (idx) => {
            const ch = p[idx];
            if (ch === '*' || ch === '+' || ch === '?') return 1;
            if (ch === '{') {
                const m = p.slice(idx).match(/^\{\d+(?:,\d*)?\}/);
                if (m) return m[0].length;
            }
            return 0;
        };
        const markQuant = (len) => {
            if (stack.length) stack[stack.length - 1].hasQuantifier = true;
            i += len;
        };
        const hasOverlappingAlternation = (inner) => {
            // 按顶层 | 切分分支（忽略转义、字符类、嵌套分组里的 |）
            const branches = [];
            let cur = '';
            let depth = 0;
            for (let k = 0; k < inner.length; k++) {
                const ch = inner[k];
                if (ch === '\\') { cur += ch; if (k + 1 < inner.length) cur += inner[++k]; continue; }
                if (ch === '[') {
                    cur += ch;
                    k++;
                    while (k < inner.length) {
                        cur += inner[k];
                        if (inner[k] === '\\' && k + 1 < inner.length) { cur += inner[++k]; k++; continue; }
                        if (inner[k] === ']') break;
                        k++;
                    }
                    continue;
                }
                if (ch === '(') { depth++; cur += ch; continue; }
                if (ch === ')') { if (depth > 0) depth--; cur += ch; continue; }
                if (ch === '|' && depth === 0) { branches.push(cur); cur = ''; continue; }
                cur += ch;
            }
            branches.push(cur);
            if (branches.length < 2) return false;
            for (let a = 0; a < branches.length; a++) {
                const ba = branches[a];
                if (!ba) return true; // 可空分支 + 重复
                for (let b = a + 1; b < branches.length; b++) {
                    const bb = branches[b];
                    if (!bb) return true;
                    if (ba.startsWith(bb) || bb.startsWith(ba)) return true; // 重叠/前缀分支
                }
            }
            return false;
        };

        while (i < p.length) {
            const ch = p[i];
            if (ch === '\\') { i += 2; continue; }
            if (ch === '[') {
                i++;
                while (i < p.length) {
                    if (p[i] === '\\') { i += 2; continue; }
                    if (p[i] === ']') { i++; break; }
                    i++;
                }
                continue;
            }
            if (ch === '(') {
                let j = i + 1;
                if (p[j] === '?') {
                    j++;
                    if (p[j] === ':') j++;
                    else if (p[j] === '=' || p[j] === '!') j++;
                    else if (p[j] === '<') {
                        j++;
                        if (p[j] === '=' || p[j] === '!') j++;
                        else {
                            while (j < p.length && p[j] !== '>') j++;
                            if (p[j] === '>') j++;
                        }
                    }
                }
                stack.push({ hasQuantifier: false, contentStart: j });
                i = j;
                continue;
            }
            if (ch === ')') {
                const frame = stack.pop() || { hasQuantifier: false, contentStart: i + 1 };
                const closeIdx = i;
                const qLen = quantAt(i + 1);
                if (qLen > 0) {
                    if (frame.hasQuantifier) return true; // 分组内已含量词，分组本身又被量词修饰
                    const inner = p.slice(frame.contentStart, closeIdx);
                    if (hasOverlappingAlternation(inner)) return true;
                    if (stack.length) stack[stack.length - 1].hasQuantifier = true;
                    i += 1 + qLen;
                    continue;
                }
                // 未再被量词修饰的分组也把“内部已含量词”传给外层，避免漏掉 ((a+))+ 这类嵌套分组
                if (frame.hasQuantifier && stack.length) stack[stack.length - 1].hasQuantifier = true;
                i++;
                continue;
            }
            const qLen = quantAt(i);
            if (qLen > 0) {
                markQuant(qLen);
                continue;
            }
            i++;
        }
        return false;
    }

    // ---------------- 严格校验 / 宽容清洗 ----------------

    /**
     * 严格校验（保存 / Bot 预设 / 前端保存用）
     * @returns {{ok:true,value:object}|{ok:false,error:string}}
     */
    function validateCustomEvents(raw) {
        if (!isPlainObject(raw)) {
            return { ok: false, error: '自定义事件配置格式不正确（应为对象）' };
        }
        if (typeof raw.enabled !== 'boolean') {
            return { ok: false, error: '自定义事件总开关必须为布尔值' };
        }
        if (!Array.isArray(raw.rules)) {
            return { ok: false, error: '自定义事件规则列表必须为数组' };
        }
        if (raw.rules.length > MAX_EVENT_RULES) {
            return { ok: false, error: '自定义事件最多设置 ' + MAX_EVENT_RULES + ' 条规则' };
        }
        const rules = [];
        const seenIds = new Set();
        for (let i = 0; i < raw.rules.length; i++) {
            const r = raw.rules[i];
            const indexLabel = '自定义事件第 ' + (i + 1) + ' 条规则';
            if (!isPlainObject(r)) {
                return { ok: false, error: indexLabel + '格式不正确（应为对象）' };
            }
            let name = '';
            if (r.name !== undefined) {
                if (typeof r.name !== 'string') {
                    return { ok: false, error: indexLabel + '的规则名必须为字符串' };
                }
                name = r.name.trim();
                if (charLen(name) > MAX_EVENT_NAME_LENGTH) {
                    return { ok: false, error: indexLabel + '的规则名不能超过 ' + MAX_EVENT_NAME_LENGTH + ' 个字符' };
                }
            }
            const label = indexLabel + (name ? '「' + name + '」' : '');

            if (typeof r.id !== 'string') {
                return { ok: false, error: label + '的 id 必须为字符串' };
            }
            const id = r.id.trim();
            if (!RULE_ID_RE.test(id)) {
                return { ok: false, error: label + '的 id 格式不正确（仅允许字母、数字、下划线和连字符，最多 64 个字符）' };
            }
            if (seenIds.has(id)) {
                return { ok: false, error: label + '的 id「' + id + '」重复' };
            }
            seenIds.add(id);

            if (typeof r.enabled !== 'boolean') {
                return { ok: false, error: label + '的启用状态必须为布尔值' };
            }
            if (typeof r.event !== 'string' || !hasOwn(EVENT_MAP, r.event)) {
                return { ok: false, error: label + '的事件类型未知或缺失' };
            }
            if (typeof r.action !== 'string' || !hasOwn(ACTION_MAP, r.action)) {
                return { ok: false, error: label + '的动作类型未知或缺失' };
            }

            const normalizePattern = (field, display) => {
                const rawVal = r[field];
                if (rawVal === undefined) return { ok: true, value: '' };
                if (typeof rawVal !== 'string') {
                    return { ok: false, error: label + '的' + display + '必须为字符串' };
                }
                const pat = rawVal.trim();
                if (charLen(pat) > MAX_EVENT_PATTERN_LENGTH) {
                    return { ok: false, error: label + '的' + display + '不能超过 ' + MAX_EVENT_PATTERN_LENGTH + ' 个字符' };
                }
                if (pat) {
                    if (isUnsafeRegexPattern(pat)) {
                        return { ok: false, error: label + '的' + display + '存在危险的嵌套量词或重叠分支，已拒绝' };
                    }
                    try {
                        new RegExp(pat);
                    } catch (e) {
                        return { ok: false, error: label + '的' + display + '不合法：' + ((e && e.message) || '正则语法错误') };
                    }
                }
                return { ok: true, value: pat };
            };
            const up = normalizePattern('userPattern', '发送者正则');
            if (!up.ok) return up;
            const cp = normalizePattern('contentPattern', '内容正则');
            if (!cp.ok) return cp;

            if (r.text !== undefined && typeof r.text !== 'string') {
                return { ok: false, error: label + '的文本模板必须为字符串' };
            }
            if (r.target !== undefined && typeof r.target !== 'string') {
                return { ok: false, error: label + '的目标模板必须为字符串' };
            }

            const actionDef = ACTION_MAP[r.action];
            let text = '';
            let target = '';
            if (actionDef.needsText) {
                text = String(r.text === undefined ? '' : r.text).trim();
                if (!text) {
                    return { ok: false, error: label + '的动作「' + actionDef.label + '」必须填写文本模板' };
                }
                if (charLen(text) > MAX_EVENT_TEXT_LENGTH) {
                    return { ok: false, error: label + '的文本模板不能超过 ' + MAX_EVENT_TEXT_LENGTH + ' 个字符' };
                }
            } else if (actionDef.needsTarget) {
                target = String(r.target === undefined ? '' : r.target).trim();
                if (!target) {
                    return { ok: false, error: label + '的动作「' + actionDef.label + '」必须填写目标模板' };
                }
                if (charLen(target) > MAX_EVENT_TARGET_LENGTH) {
                    return { ok: false, error: label + '的目标模板不能超过 ' + MAX_EVENT_TARGET_LENGTH + ' 个字符' };
                }
            }

            rules.push({
                id,
                name,
                enabled: r.enabled,
                event: r.event,
                userPattern: up.value,
                contentPattern: cp.value,
                action: r.action,
                text,
                target
            });
        }
        return { ok: true, value: { enabled: raw.enabled, rules } };
    }

    /** 宽容清洗（加载旧配置用）：坏整体回退默认，坏规则跳过，不抛错 */
    function sanitizeCustomEvents(raw) {
        const out = defaultCustomEvents();
        if (!isPlainObject(raw)) return out;
        out.enabled = raw.enabled === true;
        if (!Array.isArray(raw.rules)) return out;
        const seenIds = new Set();
        for (const item of raw.rules) {
            if (out.rules.length >= MAX_EVENT_RULES) break;
            if (!isPlainObject(item)) continue;
            if (typeof item.id !== 'string') continue;
            const id = item.id.trim();
            if (!RULE_ID_RE.test(id) || seenIds.has(id)) continue;
            const vr = validateCustomEvents({ enabled: out.enabled, rules: [item] });
            if (!vr.ok || !vr.value || !vr.value.rules || !vr.value.rules.length) continue;
            const rule = vr.value.rules[0];
            if (seenIds.has(rule.id)) continue;
            seenIds.add(rule.id);
            out.rules.push(rule);
        }
        return out;
    }

    // ---------------- 事件映射 / 匹配 / 模板 ----------------

    /** 将归一化后的 talk 映射为事件 key；不匹配/系统事件返回 '' */
    function eventKeyForTalk(talk) {
        if (!talk || typeof talk !== 'object') return '';
        if (talk.self === true) return '';
        const type = talk.type;
        if (type === 'message') {
            return talk.secret ? 'dm' : 'message';
        }
        if (type === 'me') {
            if (talk.systemMe) return '';
            const hasContent = typeof talk.content === 'string' && talk.content.trim();
            const rawMsg = String(talk.message || talk.rawMessage || '');
            if (!hasContent && /^\s*\{\d+\}/.test(rawMsg)) return '';
            return 'me';
        }
        if (typeof type === 'string' && hasOwn(EVENT_MAP, type)) return type;
        return '';
    }

    /**
     * 匹配单条规则；input = { event, userName, tripcode, text }
     * @returns {null|{captures:string[]}}
     */
    function matchesCustomEventRule(rule, input) {
        try {
            if (!isPlainObject(rule)) return null;
            if (rule.enabled !== true) return null;
            const inp = (input && typeof input === 'object') ? input : {};
            if (rule.event !== inp.event) return null;
            const userName = clampChars(inp.userName == null ? '' : inp.userName, MAX_PATTERN_INPUT_USER);
            const tripcode = clampChars(inp.tripcode == null ? '' : inp.tripcode, MAX_PATTERN_INPUT_USER);
            const text = clampChars(inp.text == null ? '' : inp.text, MAX_PATTERN_INPUT_TEXT);

            const userPattern = typeof rule.userPattern === 'string' ? rule.userPattern : '';
            if (userPattern) {
                const tcBare = tripcode.replace(/^#/, '');
                if (!userName && !tripcode) return null;
                const re = new RegExp(userPattern);
                let ok = false;
                if (userName && re.test(userName)) ok = true;
                if (!ok && tripcode && re.test(tripcode)) ok = true;
                if (!ok && tcBare && tcBare !== tripcode && re.test(tcBare)) ok = true;
                if (!ok) return null;
            }

            const contentPattern = typeof rule.contentPattern === 'string' ? rule.contentPattern : '';
            const captures = [];
            if (contentPattern) {
                const re = new RegExp(contentPattern);
                const m = re.exec(text);
                if (!m) return null;
                for (let i = 1; i <= 9; i++) {
                    const v = m[i];
                    captures.push(v === undefined || v === null ? '' : String(v));
                }
            }
            return { captures };
        } catch (e) {
            return null;
        }
    }

    /** 单次纯文本占位符替换；未知占位符原样保留；不二次解释替换结果、不转义 HTML */
    function renderEventTemplate(template, vars) {
        const src = String(template == null ? '' : template);
        const v = (vars && typeof vars === 'object') ? vars : {};
        return src.replace(/\{([A-Za-z0-9]+)\}/g, (whole, key) => {
            if (!TEMPLATE_VAR_KEYS.has(key)) return whole;
            const val = v[key];
            if (val === undefined || val === null) return '';
            return String(val);
        });
    }

    function getEvent(key) {
        return (typeof key === 'string' && hasOwn(EVENT_MAP, key)) ? EVENT_MAP[key] : null;
    }

    function getAction(key) {
        return (typeof key === 'string' && hasOwn(ACTION_MAP, key)) ? ACTION_MAP[key] : null;
    }

    return {
        MAX_EVENT_RULES,
        MAX_EVENT_PATTERN_LENGTH,
        MAX_EVENT_TEXT_LENGTH,
        MAX_EVENT_NAME_LENGTH,
        MAX_EVENT_TARGET_LENGTH,
        EVENTS,
        ACTIONS,
        defaultCustomEvents,
        isUnsafeRegexPattern,
        validateCustomEvents,
        sanitizeCustomEvents,
        eventKeyForTalk,
        matchesCustomEventRule,
        renderEventTemplate,
        getEvent,
        getAction
    };
});
