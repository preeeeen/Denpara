// ======================================================
// src/public/bot-commands.js —— Bot 指令触发词定义、解析与校验（前后端共享）
// 浏览器暴露 window.BotCommands；Node 可 require（UMD，无依赖）。
// ======================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.BotCommands = factory();
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const MAX_ALIAS_LENGTH = 24;
    const MAX_ALIASES_PER_COMMAND = 10;
    const MAX_REPLY_LENGTH = 140;
    const MAX_COMMAND_WHITELIST_ENTRIES = 200;
    const ALIAS_SPLIT_RE = /[,，\r\n]+/;
    const DEFAULT_HOST_HANDOVER_REPLY = '恭迎{user}登基喵~';

    // DRRR 官方原生命令前缀（与 talk.js DRRR_COMMAND_RE 保持一致；这些不能作为自定义触发词）
    const NATIVE_COMMANDS = [
        'mc', 'me', 'milkcookies', 'roll', 'leave', 'share',
        'skip', 'start', 'stop', 'clear', 'next', 'add', 'shuffle'
    ];

    // 逻辑指令定义：id 稳定可读；defaults 仅用于展示与“与其他默认指令冲突”校验；
    // 旧默认指令的宽松匹配（斜杠/空白/大小写/兼容别名）见下方 legacy 匹配函数。
    const COMMANDS = [
        // ---- 主人指令 ----
        { id: 'host-handover', group: 'master', label: '移交房主', defaults: ['/房主'], argMode: 'none', note: '仅主人，必须带斜杠', replyable: true },
        { id: 'room-name', group: 'master', label: '修改房名', defaults: ['/房名'], argMode: 'optional', note: '用法：/房名 新名字；不带参数查看当前值', replyable: true },
        { id: 'room-desc', group: 'master', label: '修改简介', defaults: ['/简介'], argMode: 'optional', note: '用法：/简介 新简介；不带参数查看当前值', replyable: true },
        { id: 'room-limit', group: 'master', label: '修改人数上限', defaults: ['/人数'], argMode: 'optional', note: '用法：/人数 30；不带参数查看当前值', replyable: true },
        { id: 'ban', group: 'master', label: '封禁', defaults: ['/封禁'], argMode: 'optional', note: '用法：/封禁 名字或ID', replyable: true },
        { id: 'unban', group: 'master', label: '解封', defaults: ['/解封'], argMode: 'optional', note: '用法：/解封 名字或ID', replyable: true },
        { id: 'ban-list', group: 'master', label: '查看黑名单', defaults: ['/黑名单'], argMode: 'none' },
        { id: 'lookup-id', group: 'master', label: '查询用户ID', defaults: ['/查ID', '/找ID'], argMode: 'optional', note: '用法：/查ID 名字' },
        { id: 'model-on', group: 'master', label: '开启模型', defaults: ['/开启模型'], argMode: 'none', note: '默认也兼容不带 / 的写法', replyable: true },
        { id: 'model-off', group: 'master', label: '关闭模型', defaults: ['/关闭模型'], argMode: 'none', note: '默认也兼容不带 / 的写法', replyable: true },
        { id: 'hourly-on', group: 'master', label: '开启报时', defaults: ['/开启报时'], argMode: 'none', note: '默认也兼容不带 / 的写法', replyable: true },
        { id: 'hourly-off', group: 'master', label: '关闭报时', defaults: ['/关闭报时'], argMode: 'none', note: '默认也兼容不带 / 的写法', replyable: true },
        { id: 'welcome-on', group: 'master', label: '开启欢迎/送别', defaults: ['/开启欢迎'], argMode: 'none', note: '默认也兼容不带 / 的写法', replyable: true },
        { id: 'welcome-off', group: 'master', label: '关闭欢迎/送别', defaults: ['/关闭欢迎'], argMode: 'none', note: '默认也兼容不带 / 的写法', replyable: true },
        { id: 'interject-on', group: 'master', label: '开启插嘴', defaults: ['/开启插嘴'], argMode: 'none', note: '默认也兼容不带 / 的写法', replyable: true },
        { id: 'interject-off', group: 'master', label: '关闭插嘴', defaults: ['/关闭插嘴'], argMode: 'none', note: '默认也兼容不带 / 的写法', replyable: true },
        // ---- 点歌指令（公开） ----
        { id: 'song', group: 'music', label: '点播歌曲', defaults: ['/点播'], argMode: 'colon', note: '后接歌名，可加 : 或 ：；受音乐自动播放开关限制', replyable: true },
        { id: 'album', group: 'music', label: '点播专辑', defaults: ['/点播专辑', '/点专辑'], argMode: 'colon', note: '后接专辑名，可加 : 或 ：；受音乐自动播放开关限制', replyable: true },
        { id: 'album-stop', group: 'music', label: '结束专辑', defaults: ['/结束专辑', '/停止专辑', '/取消专辑'], argMode: 'none', replyable: true },
        { id: 'album-resume', group: 'music', label: '继续专辑', defaults: ['/继续专辑', '/继续播放专辑', '/接着专辑', '/接着播放专辑'], argMode: 'none', replyable: true },
        { id: 'fm-start', group: 'music', label: '开始 FM 漫游', defaults: ['/FM漫游'], argMode: 'none', note: 'FM 大小写不敏感', replyable: true },
        { id: 'fm-stop', group: 'music', label: '结束 FM 漫游', defaults: ['/FM结束', '/FM停止', '/FM关掉', '/FM停'], argMode: 'none', note: 'FM 大小写不敏感', replyable: true }
    ];

    const COMMAND_MAP = {};
    const DEFAULT_ALIAS_OWNER = {};
    for (const cmd of COMMANDS) {
        COMMAND_MAP[cmd.id] = cmd;
        for (const d of cmd.defaults) {
            const k = aliasKey(d);
            if (!Object.prototype.hasOwnProperty.call(DEFAULT_ALIAS_OWNER, k)) DEFAULT_ALIAS_OWNER[k] = cmd.id;
        }
    }

    const GROUPS = [
        { key: 'master', title: '主人指令' },
        { key: 'music', title: '点歌指令（公开）' }
    ];

    function hasOwn(obj, key) {
        return Object.prototype.hasOwnProperty.call(obj, key);
    }

    /** 只把 ASCII A-Z 转小写，保留其它字符（满足 ASCII 大小写不敏感） */
    function asciiLower(s) {
        return String(s == null ? '' : s).replace(/[A-Z]/g, ch => ch.toLowerCase());
    }

    /** 规范化别名展示形式：去掉首尾空白，开头的全角斜杠统一为 /，其余大小写原样保留 */
    function normalizeAliasText(value) {
        return String(value == null ? '' : value).trim().replace(/^／/, '/');
    }

    /** 比较用 key：规范化斜杠 + ASCII 小写 */
    function aliasKey(alias) {
        return asciiLower(normalizeAliasText(alias));
    }

    /** 解析 UI 输入（字符串按中英文逗号/换行分隔）或数组，去掉空白项 */
    function splitAliasInput(value) {
        if (Array.isArray(value)) {
            return value.map(v => String(v == null ? '' : v).trim()).filter(Boolean);
        }
        return String(value == null ? '' : value)
            .split(ALIAS_SPLIT_RE)
            .map(s => s.trim())
            .filter(Boolean);
    }

    /** 是否与 DRRR 原生命令冲突（与 talk.js parseDrrrCommand 的识别规则一致） */
    function isNativeConflict(alias) {
        const key = aliasKey(alias);
        if (!key.startsWith('/')) return false;
        const body = asciiLower(key.slice(1));
        for (const name of NATIVE_COMMANDS) {
            if (!body.startsWith(name)) continue;
            const next = body.charAt(name.length);
            if (!next || !/[a-z]/.test(next)) return true;
        }
        return false;
    }

    /** 单个别名的格式/长度/冲突校验；通过返回空字符串，否则返回中文错误 */
    function aliasFormatError(alias) {
        const a = normalizeAliasText(alias);
        if (!a.startsWith('/')) return '触发词「' + a + '」必须以 / 或 ／ 开头';
        if (a.length <= 1) return '触发词不能只有斜杠';
        if (Array.from(a).length > MAX_ALIAS_LENGTH) {
            return '触发词「' + a + '」超过长度上限（最多 ' + MAX_ALIAS_LENGTH + ' 个字符）';
        }
        if (/[\s\u3000]/.test(a)) return '触发词「' + a + '」不能包含空白';
        if (/[,，]/.test(a)) return '触发词「' + a + '」不能包含逗号';
        if (/[:：]/.test(a)) return '触发词「' + a + '」不能包含冒号';
        if (isNativeConflict(a)) return '触发词「' + a + '」与 DRRR 原生命令冲突';
        return '';
    }

    /** 严格校验（保存配置用）：返回 { ok:true, value } 或 { ok:false, error } */
    function validateCommandAliases(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return { ok: false, error: '自定义触发词格式不正确（应为按指令 ID 分组的对象）' };
        }
        const value = {};
        const seenAll = new Map(); // aliasKey -> { id, alias }
        for (const id of Object.keys(raw)) {
            if (!hasOwn(COMMAND_MAP, id)) {
                return { ok: false, error: '未知指令 ID：' + id };
            }
            const cmd = COMMAND_MAP[id];
            const arr = raw[id];
            if (!Array.isArray(arr)) {
                return { ok: false, error: '指令「' + cmd.label + '」的别名格式不正确（应为字符串数组）' };
            }
            const list = [];
            const seenLocal = new Set();
            for (const item of arr) {
                if (typeof item !== 'string') {
                    return { ok: false, error: '指令「' + cmd.label + '」的别名必须是字符串' };
                }
                if (!item.trim()) {
                    return { ok: false, error: '指令「' + cmd.label + '」的别名不能为空' };
                }
                const alias = normalizeAliasText(item);
                const fmtErr = aliasFormatError(alias);
                if (fmtErr) return { ok: false, error: '指令「' + cmd.label + '」：' + fmtErr };
                const key = aliasKey(alias);
                if (seenLocal.has(key)) continue; // 同一指令内部重复去重
                const owner = hasOwn(DEFAULT_ALIAS_OWNER, key) ? DEFAULT_ALIAS_OWNER[key] : '';
                if (owner && owner !== id) {
                    return { ok: false, error: '触发词「' + alias + '」与指令「' + COMMAND_MAP[owner].label + '」的默认指令冲突' };
                }
                if (seenAll.has(key)) {
                    const other = COMMAND_MAP[seenAll.get(key).id];
                    return { ok: false, error: '触发词「' + alias + '」与指令「' + other.label + '」的自定义触发词重复' };
                }
                seenLocal.add(key);
                list.push(alias);
                seenAll.set(key, { id, alias });
            }
            if (list.length > MAX_ALIASES_PER_COMMAND) {
                return { ok: false, error: '指令「' + cmd.label + '」最多设置 ' + MAX_ALIASES_PER_COMMAND + ' 个触发词' };
            }
            if (list.length) value[id] = list;
        }
        return { ok: true, value };
    }

    /** 宽容规范化（加载旧配置用）：丢弃非法/冲突/未知项，不让配置加载失败 */
    function sanitizeCommandAliases(raw) {
        const out = {};
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
        const seenAll = new Set();
        for (const cmd of COMMANDS) {
            if (!hasOwn(raw, cmd.id)) continue;
            let items = raw[cmd.id];
            if (typeof items === 'string') items = splitAliasInput(items);
            if (!Array.isArray(items)) continue;
            const list = [];
            const seenLocal = new Set();
            for (const item of items) {
                if (typeof item !== 'string' || !item.trim()) continue;
                const alias = normalizeAliasText(item);
                if (aliasFormatError(alias)) continue;
                const key = aliasKey(alias);
                if (seenLocal.has(key)) continue;
                const owner = hasOwn(DEFAULT_ALIAS_OWNER, key) ? DEFAULT_ALIAS_OWNER[key] : '';
                if (owner && owner !== cmd.id) continue;
                if (seenAll.has(key)) continue;
                seenLocal.add(key);
                list.push(alias);
                seenAll.add(key);
                if (list.length >= MAX_ALIASES_PER_COMMAND) break;
            }
            if (list.length) out[cmd.id] = list;
        }
        return out;
    }

    /** 运行时取某条指令的自定义别名；未自定义或数据非法返回 []（回退默认行为） */
    function getCustomAliases(commandAliases, id) {
        if (!commandAliases || typeof commandAliases !== 'object' || Array.isArray(commandAliases)) return [];
        const arr = commandAliases[id];
        if (!Array.isArray(arr)) return [];
        const out = [];
        const seen = new Set();
        for (const item of arr) {
            if (typeof item !== 'string' || !item.trim()) continue;
            const alias = normalizeAliasText(item);
            if (aliasFormatError(alias)) continue;
            const key = aliasKey(alias);
            if (seen.has(key)) continue;
            seen.add(key);
            out.push(alias);
        }
        return out;
    }

    // ---------------- 旧默认指令的宽松匹配（保持原逻辑，不回归） ----------------

    function legacyMasterCandidates(t) {
        const out = [];
        const slash = /^[/／]/.test(t);
        const body = t.replace(/^[/／]\s*/, '');

        // /房主 必须带斜杠
        if (slash && /^房主$/.test(body)) {
            out.push({ id: 'host-handover', arg: '', alias: '/房主' });
        }

        // 房名 / 简介 / 人数（旧逻辑允许不带斜杠，参数可选）
        const mr = body.match(/^(房名|简介|人数)(?:\s+([\s\S]+))?$/);
        if (mr) {
            const id = mr[1] === '房名' ? 'room-name' : (mr[1] === '简介' ? 'room-desc' : 'room-limit');
            out.push({ id, arg: mr[2] || '', alias: '/' + mr[1] });
        }

        // 黑名单指令（旧逻辑仅在 banlist 存在时处理，调用方再检查 banlist）
        const mb = body.match(/^(封禁|解封)(?:\s+([\s\S]+))?$/);
        if (mb) out.push({ id: mb[1] === '封禁' ? 'ban' : 'unban', arg: mb[2] || '', alias: '/' + mb[1] });
        if (/^黑名单$/.test(body)) out.push({ id: 'ban-list', arg: '', alias: '/黑名单' });
        const mi = body.match(/^(?:查|找)\s*id(?:\s+([\s\S]+))?$/i);
        if (mi) out.push({ id: 'lookup-id', arg: mi[1] || '', alias: '/查ID' });

        // 开发者开关指令（旧 DEV_COMMANDS：斜杠可选、全角斜杠、开启/模型间可有空白）
        const dev = [
            { id: 'model-on', re: /^[/／]?\s*开启\s*模型$/ },
            { id: 'model-off', re: /^[/／]?\s*关闭\s*模型$/ },
            { id: 'hourly-on', re: /^[/／]?\s*开启\s*报时$/ },
            { id: 'hourly-off', re: /^[/／]?\s*关闭\s*报时$/ },
            { id: 'welcome-on', re: /^[/／]?\s*开启\s*欢迎$/ },
            { id: 'welcome-off', re: /^[/／]?\s*关闭\s*欢迎$/ },
            { id: 'interject-on', re: /^[/／]?\s*开启\s*插嘴$/ },
            { id: 'interject-off', re: /^[/／]?\s*关闭\s*插嘴$/ }
        ];
        for (const d of dev) {
            if (d.re.test(t)) out.push({ id: d.id, arg: '', alias: COMMAND_MAP[d.id].defaults[0] });
        }
        return out;
    }

    function legacyMusicCandidates(t) {
        const out = [];
        // FM 指令：旧正则不要求结尾（保留旧宽松行为），FM 大小写不敏感
        if (/^[\/／]\s*[Ff][Mm]\s*(结束|停止|关掉|停)/.test(t)) {
            out.push({ id: 'fm-stop', arg: '', alias: '/FM结束' });
        }
        if (/^[\/／]\s*[Ff][Mm]\s*漫游/.test(t)) {
            out.push({ id: 'fm-start', arg: '', alias: '/FM漫游' });
        }
        // 专辑停止 / 继续（旧正则）
        if (/^[\/／]\s*(结束|停止|取消)专辑\s*$/.test(t)) {
            out.push({ id: 'album-stop', arg: '', alias: '/结束专辑' });
        }
        if (/^[\/／]\s*(继续|接着)(播放)?专辑\s*$/.test(t)) {
            out.push({ id: 'album-resume', arg: '', alias: '/继续专辑' });
        }
        // 点播专辑 / 点播（旧正则，参数可紧贴；旧逻辑里专辑先匹配并直接返回，
        // 因此命中专辑形态时不再回退成单曲，避免自定义专辑后 /点播专辑 x 误点成歌名「专辑 x」）
        const am = t.match(/^[\/／]\s*点(?:播)?专辑\s*[:：]?\s*(.+)$/);
        if (am) {
            out.push({ id: 'album', arg: am[1], alias: '/点播专辑' });
            return out;
        }
        const sm = t.match(/^[\/／]\s*点播\s*[:：]?\s*(.+)$/);
        if (sm) out.push({ id: 'song', arg: sm[1], alias: '/点播' });
        return out;
    }

    // ---------------- 自定义别名匹配 ----------------

    /** 自定义别名匹配：整词/空白边界；参数原样返回；点播类允许紧跟可选冒号 */
    function matchCustomAlias(alias, input, argMode) {
        const aChars = Array.from(alias);
        const normInput = String(input == null ? '' : input).replace(/^／/, '/');
        const chars = Array.from(normInput);
        if (chars.length < aChars.length) return null;
        const head = chars.slice(0, aChars.length).join('');
        if (asciiLower(head) !== aliasKey(alias)) return null;
        const rest = chars.slice(aChars.length).join('');
        if (argMode === 'none') {
            return rest === '' ? { arg: '' } : null;
        }
        if (argMode === 'optional') {
            if (rest === '') return { arg: '' };
            if (!/^\s/.test(rest)) return null;
            const arg = rest.replace(/^\s+/, '');
            return arg ? { arg } : null;
        }
        if (argMode === 'colon') {
            if (rest === '') return null;
            if (!/^[\s:：]/.test(rest)) return null;
            let r = rest.replace(/^\s+/, '');
            if (r.charAt(0) === ':' || r.charAt(0) === '：') {
                r = r.slice(1).replace(/^\s+/, '');
            }
            return r ? { arg: r } : null;
        }
        return null;
    }

    /**
     * 匹配某条消息命中的逻辑指令。
     * @param {string} text 聊天文本
     * @param {object} commandAliases accounts[].ai.commandAliases
     * @param {'master'|'music'} [group]
     * @returns {null|{id:string,arg:string,alias:string}}
     */
    function matchCommand(text, commandAliases, group) {
        const t = String(text == null ? '' : text).trim();
        if (!t) return null;
        const aliases = (commandAliases && typeof commandAliases === 'object' && !Array.isArray(commandAliases))
            ? commandAliases : {};
        const candidates = [];

        const legacy = group === 'music' ? legacyMusicCandidates(t) : legacyMasterCandidates(t);
        for (const lc of legacy) {
            const cmd = COMMAND_MAP[lc.id];
            if (!cmd || (group && cmd.group !== group)) continue;
            // 该逻辑指令配置了自定义别名 => 旧默认写法全部停用
            if (getCustomAliases(aliases, cmd.id).length) continue;
            const alias = lc.alias || cmd.defaults[0];
            candidates.push({ id: lc.id, arg: lc.arg || '', alias, len: Array.from(alias).length });
        }

        for (const cmd of COMMANDS) {
            if (group && cmd.group !== group) continue;
            const custom = getCustomAliases(aliases, cmd.id);
            if (!custom.length) continue;
            for (const alias of custom) {
                const r = matchCustomAlias(alias, t, cmd.argMode);
                if (r) candidates.push({ id: cmd.id, arg: r.arg, alias, len: Array.from(alias).length });
            }
        }

        if (!candidates.length) return null;
        candidates.sort((a, b) => b.len - a.len);
        const best = candidates[0];
        return { id: best.id, arg: best.arg, alias: best.alias };
    }

    function getCommand(id) {
        return hasOwn(COMMAND_MAP, id) ? COMMAND_MAP[id] : null;
    }

    function commandsByGroup(group) {
        return COMMANDS.filter(c => c.group === group);
    }

    // ---------------- 自定义指令回复（可回复的主人指令 + 点歌指令） ----------------

    function isReplyable(id) {
        return !!(hasOwn(COMMAND_MAP, id) && COMMAND_MAP[id].replyable);
    }

    /** 默认回复表：仅 host-handover 预填默认文案，其余可回复指令为空字符串 */
    function defaultCommandReplies() {
        const out = {};
        for (const cmd of COMMANDS) {
            if (!cmd.replyable) continue;
            out[cmd.id] = cmd.id === 'host-handover' ? DEFAULT_HOST_HANDOVER_REPLY : '';
        }
        return out;
    }

    /** 严格校验（保存/预设用）：允许空字符串；返回只含提交的键的 { ok:true, value } 或 { ok:false, error } */
    function validateCommandReplies(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return { ok: false, error: '自定义指令回复格式不正确（应为按指令 ID 分组的对象）' };
        }
        const value = {};
        for (const id of Object.keys(raw)) {
            if (!hasOwn(COMMAND_MAP, id)) {
                return { ok: false, error: '未知指令 ID：' + id };
            }
            const cmd = COMMAND_MAP[id];
            if (!cmd.replyable) {
                return { ok: false, error: '指令「' + cmd.label + '」不支持自定义指令回复' };
            }
            const v = raw[id];
            if (typeof v !== 'string') {
                return { ok: false, error: '指令「' + cmd.label + '」的自定义回复必须是字符串' };
            }
            const s = v.trim();
            if (Array.from(s).length > MAX_REPLY_LENGTH) {
                return { ok: false, error: '指令「' + cmd.label + '」的自定义回复超过长度上限（最多 ' + MAX_REPLY_LENGTH + ' 个字符）' };
            }
            value[id] = s;
        }
        return { ok: true, value };
    }

    /** 宽容规范化（加载旧配置用）：保证所有可回复 id 都存在字符串，显式空字符串保持不变 */
    function sanitizeCommandReplies(raw) {
        const out = defaultCommandReplies();
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
        for (const cmd of COMMANDS) {
            if (!cmd.replyable) continue;
            if (!hasOwn(raw, cmd.id)) continue;
            const v = raw[cmd.id];
            if (typeof v !== 'string') continue;
            const s = v.trim();
            out[cmd.id] = Array.from(s).slice(0, MAX_REPLY_LENGTH).join('');
        }
        return out;
    }

    /**
     * 渲染回复模板：替换 {user} 为发指令者名字；传入 vars 时按 vars 里的键替换对应占位符
     * （点歌成功回复提供 {song}=歌名、{artist}=歌手；未提供的键保持原样，旧模板兼容）。模板首尾 trim。
     */
    function renderCommandReply(template, userName, vars) {
        let out = String(template == null ? '' : template).trim()
            .split('{user}').join(String(userName == null ? '' : userName));
        if (vars && typeof vars === 'object') {
            for (const key of Object.keys(vars)) {
                if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key)) continue;
                const val = vars[key];
                if (val === undefined || val === null) continue;
                out = out.split('{' + key + '}').join(String(val));
            }
        }
        return out;
    }

    // ---------------- 自定义失败回复（22 条指令独立开关 + 模板，默认关闭留白） ----------------
    // 位置：accounts[].ai.commandFailureReplies = { [commandId]: { enabled:boolean, text:string } }。
    // 关闭：该指令失败/无权限/用法错误/未在运行时不发送任何失败回复。
    // 开启：非空模板用普通消息替代原失败提示；留空沿用原默认失败提示（原本没有提示的保持不回复）。

    function defaultCommandFailureReplies() {
        const out = {};
        for (const cmd of COMMANDS) out[cmd.id] = { enabled: false, text: '' };
        return out;
    }

    /** 所有已知逻辑指令都可以配置失败回复（含只读查询的失败分支） */
    function isFailureReplyable(id) {
        return hasOwn(COMMAND_MAP, id);
    }

    /** 严格校验（保存/Bot 预设/前端用）：只接受已知指令 ID，每项必须为 {enabled:boolean,text:string} */
    function validateCommandFailureReplies(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return { ok: false, error: '自定义失败回复格式不正确（应为按指令 ID 分组的对象）' };
        }
        const value = {};
        for (const id of Object.keys(raw)) {
            if (!hasOwn(COMMAND_MAP, id)) {
                return { ok: false, error: '未知指令 ID：' + id };
            }
            const cmd = COMMAND_MAP[id];
            const item = raw[id];
            if (!item || typeof item !== 'object' || Array.isArray(item)) {
                return { ok: false, error: '指令「' + cmd.label + '」的失败回复格式不正确（应为 {enabled, text}）' };
            }
            if (typeof item.enabled !== 'boolean') {
                return { ok: false, error: '指令「' + cmd.label + '」的失败回复开关必须为布尔值' };
            }
            if (typeof item.text !== 'string') {
                return { ok: false, error: '指令「' + cmd.label + '」的失败回复内容必须是字符串' };
            }
            const s = item.text.trim();
            if (Array.from(s).length > MAX_REPLY_LENGTH) {
                return { ok: false, error: '指令「' + cmd.label + '」的失败回复超过长度上限（最多 ' + MAX_REPLY_LENGTH + ' 个字符）' };
            }
            value[id] = { enabled: item.enabled, text: s };
        }
        return { ok: true, value };
    }

    /** 宽容规范化（加载旧配置/快照用）：22 键齐全，显式关闭/空串保留，坏项回退关闭空串 */
    function sanitizeCommandFailureReplies(raw) {
        const out = defaultCommandFailureReplies();
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
        for (const cmd of COMMANDS) {
            if (!hasOwn(raw, cmd.id)) continue;
            const item = raw[cmd.id];
            if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
            out[cmd.id].enabled = item.enabled === true;
            if (typeof item.text === 'string') {
                out[cmd.id].text = Array.from(item.text.trim()).slice(0, MAX_REPLY_LENGTH).join('');
            }
        }
        return out;
    }

    // ---------------- Bot 指令白名单（独立于保护白名单） ----------------
    // 位置：accounts[].ai.commandWhitelist = { enabled:boolean, entries:[{name,tripcode}] }。
    // 只控制 bot 是否执行聊天指令，不参与保护白名单/封禁豁免/AI 回复筛选。

    function defaultCommandWhitelist() {
        return { enabled: false, entries: [] };
    }

    /** 规范化单条指令白名单身份；有 Tripcode 时只按 Tripcode 匹配，无 Tripcode 才按名字完全一致匹配 */
    function normalizeCommandWhitelistEntry(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        const nameRaw = raw.name === undefined ? '' : raw.name;
        const tcRaw = raw.tripcode === undefined ? '' : raw.tripcode;
        if (typeof nameRaw !== 'string' || typeof tcRaw !== 'string') return null;
        const name = nameRaw.trim();
        const tripcode = tcRaw.trim().replace(/^#/, '').trim();
        if (!name && !tripcode) return null;
        return { name, tripcode };
    }

    /** 严格校验（保存 / Bot 预设用）：返回 {ok:true, value} 或 {ok:false, error} */
    function validateCommandWhitelist(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
            return { ok: false, error: '指令白名单格式不正确' };
        }
        if (typeof raw.enabled !== 'boolean') {
            return { ok: false, error: '指令白名单开关必须为布尔值' };
        }
        if (!Array.isArray(raw.entries)) {
            return { ok: false, error: '指令白名单名单格式不正确（应为数组）' };
        }
        const entries = [];
        const seen = new Set();
        for (let i = 0; i < raw.entries.length; i++) {
            const item = raw.entries[i];
            if (!item || typeof item !== 'object' || Array.isArray(item)) {
                return { ok: false, error: '指令白名单第 ' + (i + 1) + ' 条格式不正确（应为 {name, tripcode}）' };
            }
            const nameRaw = item.name === undefined ? '' : item.name;
            const tcRaw = item.tripcode === undefined ? '' : item.tripcode;
            if (typeof nameRaw !== 'string' || typeof tcRaw !== 'string') {
                return { ok: false, error: '指令白名单第 ' + (i + 1) + ' 条的 name/tripcode 必须为字符串' };
            }
            const entry = normalizeCommandWhitelistEntry({ name: nameRaw, tripcode: tcRaw });
            if (!entry) {
                return { ok: false, error: '指令白名单第 ' + (i + 1) + ' 条为空（至少填写名字或 Tripcode）' };
            }
            const key = entry.name + '\u0000' + entry.tripcode;
            if (seen.has(key)) continue;
            seen.add(key);
            entries.push(entry);
            if (entries.length > MAX_COMMAND_WHITELIST_ENTRIES) {
                return { ok: false, error: '指令白名单最多 ' + MAX_COMMAND_WHITELIST_ENTRIES + ' 条' };
            }
        }
        return { ok: true, value: { enabled: raw.enabled, entries } };
    }

    /** 宽容规范化（加载旧配置用）：坏条目丢弃，缺省/坏数据回退为关闭的空名单 */
    function sanitizeCommandWhitelist(raw) {
        const out = defaultCommandWhitelist();
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
        out.enabled = raw.enabled === true;
        if (!Array.isArray(raw.entries)) return out;
        const seen = new Set();
        for (const item of raw.entries) {
            const entry = normalizeCommandWhitelistEntry(item);
            if (!entry) continue;
            const key = entry.name + '\u0000' + entry.tripcode;
            if (seen.has(key)) continue;
            seen.add(key);
            out.entries.push(entry);
            if (out.entries.length >= MAX_COMMAND_WHITELIST_ENTRIES) break;
        }
        return out;
    }

    /** 运行时判断发言人是否允许发指令：未开启白名单恒 true；开启后空名单/无匹配一律 false */
    function isCommandAllowed(talk, whitelist) {
        if (!whitelist || typeof whitelist !== 'object' || whitelist.enabled !== true) return true;
        const list = Array.isArray(whitelist.entries) ? whitelist.entries : [];
        if (!list.length) return false;
        const from = (talk && talk.from) || {};
        const name = String(from.name || '').trim();
        const tripcode = String(from.tripcode || (talk && talk.tripcode) || '').trim().replace(/^#/, '');
        if (!name && !tripcode) return false;
        for (const raw of list) {
            const entry = normalizeCommandWhitelistEntry(raw);
            if (!entry) continue;
            if (entry.tripcode) {
                if (tripcode && tripcode === entry.tripcode) return true;
            } else if (name && name === entry.name) {
                return true;
            }
        }
        return false;
    }

    return {
        MAX_ALIAS_LENGTH,
        MAX_ALIASES_PER_COMMAND,
        MAX_REPLY_LENGTH,
        MAX_COMMAND_WHITELIST_ENTRIES,
        DEFAULT_HOST_HANDOVER_REPLY,
        NATIVE_COMMANDS,
        GROUPS,
        COMMANDS,
        normalizeAliasText,
        aliasKey,
        splitAliasInput,
        isNativeConflict,
        aliasFormatError,
        validateCommandAliases,
        sanitizeCommandAliases,
        getCustomAliases,
        matchCommand,
        matchCustomAlias,
        getCommand,
        commandsByGroup,
        isReplyable,
        defaultCommandReplies,
        validateCommandReplies,
        sanitizeCommandReplies,
        renderCommandReply,
        defaultCommandFailureReplies,
        isFailureReplyable,
        validateCommandFailureReplies,
        sanitizeCommandFailureReplies,
        defaultCommandWhitelist,
        validateCommandWhitelist,
        sanitizeCommandWhitelist,
        isCommandAllowed
    };
});
