/* 聊天记录查看器（模块化，可整块移除；内部文件名沿用 temp-log-viewer.js）
 * 支持从 Denpara 面板读取已保存的房间聊天记录、搜索/过滤，也保留导入本地 JSON/TXT。
 * 只读预览，不改动原聊天记录；导出入口（当前房间 / 其他房间多选）也在这里。
 * 只在当前浏览器 localStorage 记忆上次选择的账号+房间 ID。 */
(function () {
    'use strict';

    const ROOT = (typeof window !== 'undefined') ? window : globalThis;
    if (ROOT.__DRRR_TEMP_LOG_VIEWER__) return;

    const NOTICE_TEXT = '可查看 Denpara 已保存的聊天记录，也可导入本地 JSON / TXT 文件（仅本次预览）；只读，不会修改或删除原记录。';
    const SYSTEM_TYPES = new Set(['join', 'leave', 'timeout', 'new-host', 'knock', 'system', 'system-me', 'user-profile', 'host', 'roll', 'kick', 'ban', 'unban']);
    const DEVICE_MAP = {
        bot: ['🔧', '机器人'], desktop: ['💻', '电脑'], mobile: ['📱', '手机'], tablet: ['📱', '平板'],
        tv: ['📺', '电视'], console: ['🎮', '游戏机'], glass: ['🥽', '眼镜'], watch: ['⌚', '手表']
    };
    const STYLE_ID = 'tempLogViewerStyle';
    const CHUNK_SIZE = 600;
    const SELECTION_KEY = 'denpara.tempLogViewer.selection.v1';
    const state = {
        open: false,
        fileName: '',
        roomName: '',
        entries: [],
        allEntries: [],
        rendered: 0,
        olderEnd: 0,
        loadingOlder: false,
        stickBottom: true,
        jumpActive: false,
        renderToken: 0,
        openToken: 0,
        roomCatalogToken: 0,
        roomLoadToken: 0,
        roomOptions: [],
        roomCatalogs: [],
        selectedIndex: -1,
        loadingRoom: false,
        pendingSender: '',
        search: { conditions: [], from: '', to: '' },
        searchTimer: null,
        source: null,
        els: {},
        bound: false,
        narrowBound: false
    };

    // ---------------- 纯解析函数（不依赖 DOM，便于单测） ----------------
    function pad2(n) { return String(n).padStart(2, '0'); }
    function dayKeyFromTs(ts) {
        const n = Number(ts);
        if (!Number.isFinite(n) || n <= 0) return '';
        const d = new Date(n);
        if (Number.isNaN(d.getTime())) return '';
        return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }
    function normalizeDayKey(raw) {
        const m = String(raw || '').trim().match(/^(\d{4})\s*[\/\-年.]\s*(\d{1,2})\s*[\/\-月.]\s*(\d{1,2})/);
        return m ? (m[1] + '-' + pad2(m[2]) + '-' + pad2(m[3])) : '';
    }
    function fmtDayKeyCN(key) {
        const m = String(key || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        return m ? (m[1] + '年' + Number(m[2]) + '月' + Number(m[3]) + '日') : '';
    }
    function entryDayKey(e) {
        if (!e) return '';
        const byTs = dayKeyFromTs(e.ts);
        return byTs || normalizeDayKey(e.date);
    }
    function parseFallbackTs(date, time) {
        const key = normalizeDayKey(date);
        const t = String(time || '').trim();
        if (!key || !t) return 0;
        const ms = Date.parse(key + ' ' + t);
        return Number.isFinite(ms) ? ms : 0;
    }

    function musicLabel(music) {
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

    function normalizeEntry(it) {
        if (!it || typeof it !== 'object') return null;
        const fromRaw = it.from;
        let from = null;
        if (fromRaw && typeof fromRaw === 'object') {
            from = {
                name: String(fromRaw.name || fromRaw.nickname || '').trim(),
                id: fromRaw.id || '',
                tripcode: String(fromRaw.tripcode || '').trim(),
                color: typeof fromRaw.color === 'string' ? fromRaw.color : '',
                device: fromRaw.device || ''
            };
        } else if (fromRaw != null && String(fromRaw).trim()) {
            from = { name: String(fromRaw).trim(), id: '', tripcode: '', color: '', device: '' };
        }
        let ts = Number(it.ts);
        if (!Number.isFinite(ts) || ts <= 0) ts = parseFallbackTs(it.date, it.time);
        else if (ts < 1e12) ts *= 1000; // 兼容秒级时间戳
        const dateKey = dayKeyFromTs(ts) || normalizeDayKey(it.date);

        let message = it.message != null ? String(it.message) : '';
        if (it.message == null && it.content != null) {
            const c = String(it.content);
            const mm = c.match(/^\[[^\]]*\]\s*[^:：]*[:：]\s?([\s\S]*)$/);
            message = mm ? mm[1] : c;
        }
        if (it.url && typeof it.url === 'string' && !message.includes(it.url)) {
            message = message ? message + ' ' + it.url : it.url;
        }
        const type = String(it.type || 'message');
        if (!message && it.music) {
            const label = musicLabel(it.music);
            if (label) message = '🎵 ' + label;
        }
        if (!message && type === 'room-switch') message = '已切换至房间';
        if (!message && type === 'self-join') message = '加入了房间';

        let to = '';
        let toUser = null;
        const rawToUser = (it.toUser && typeof it.toUser === 'object') ? it.toUser : ((it.to && typeof it.to === 'object') ? it.to : null);
        if (rawToUser) {
            toUser = {
                id: String(rawToUser.id || ''),
                name: String(rawToUser.name || rawToUser.nickname || ''),
                icon: String(rawToUser.icon || ''),
                tripcode: String(rawToUser.tripcode || rawToUser.tc || '').replace(/^#/, ''),
                device: String(rawToUser.device || '')
            };
        }
        if (it.to && typeof it.to === 'object') to = String(it.to.name || it.to.id || '');
        else if (it.to != null) to = String(it.to);
        const toName = it.toName != null ? String(it.toName) : '';

        return {
            type,
            from,
            message,
            ts,
            date: dateKey || String(it.date || ''),
            time: String(it.time || ''),
            self: !!it.self,
            to,
            toName,
            toUser,
            secret: !!it.secret,
            loudness: it.loudness,
            device: String(it.device || (from && from.device) || ''),
            music: it.music || null,
            playlist: it.playlist || null,
            url: typeof it.url === 'string' ? it.url : ''
        };
    }

    function deriveRoomName(entries) {
        let name = '';
        for (const e of (Array.isArray(entries) ? entries : [])) {
            const msg = String((e && e.message) || '');
            const m = msg.match(/房间【([^】]+)】/);
            if (m && m[1]) name = m[1].trim();
        }
        return name;
    }

    /** 纯文本导出格式：`[HH:MM:SS] 名字: 内容`（其余行视为上一条的续行或系统行）；支持跨天日期分隔行 */
    function parseTextLog(text) {
        const out = [];
        const lines = String(text == null ? '' : text).split(/\r?\n/);
        const re = /^\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*([^:：\n]{1,40}?)\s*[:：]\s?([\s\S]*)$/;
        const dateSepRe = /^[-=]{2,}\s*(\d{4}\s*[\/\-年.]\s*\d{1,2}\s*[\/\-月.]\s*\d{1,2}\s*日?)\s*[-=]{2,}$/;
        let current = null;
        let currentDate = '';
        for (const raw of lines) {
            const line = raw.replace(/\r$/, '');
            const t = line.trim();
            if (!t) continue;
            if (/^===.*===$/.test(t)) continue;
            // 跨天日期分隔：---------- 2026年12月21日 ----------
            const dm = t.match(dateSepRe);
            if (dm) {
                currentDate = normalizeDayKey(dm[1]);
                current = null;
                continue;
            }
            const m = line.match(re);
            if (m) {
                const time = m[1];
                const name = m[2].trim();
                const msg = m[3];
                const isSys = name === '系统' || name === '[系统]';
                current = normalizeEntry({
                    date: currentDate,
                    time,
                    type: isSys ? 'system' : 'message',
                    from: isSys ? { name: '系统' } : { name },
                    message: msg
                });
                out.push(current);
                continue;
            }
            if (current) current.message += (current.message ? '\n' : '') + line;
            else if (/^\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}/.test(t)) continue; // 导出文件第二行的日期/时间
            else {
                current = normalizeEntry({ date: currentDate, type: 'system', from: { name: '系统' }, message: line });
                out.push(current);
            }
        }
        return out.filter(Boolean);
    }

    /** 自动识别 JSON 聊天记录或导出 TXT，并尽量取出房间名与条数 */
    function parseLogData(text) {
        let s = String(text == null ? '' : text);
        if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1);
        const trimmed = s.trim();
        if (!trimmed) return { entries: [], roomName: '' };
        if (trimmed[0] === '[' || trimmed[0] === '{') {
            let data = null;
            try { data = JSON.parse(trimmed); } catch { data = null; }
            if (data != null) {
                const arr = Array.isArray(data) ? data : (Array.isArray(data.logs) ? data.logs : (Array.isArray(data.entries) ? data.entries : (Array.isArray(data.messages) ? data.messages : null)));
                if (!arr) throw new Error('JSON 结构不支持（需要聊天记录数组，或含 logs 数组的对象）');
                let roomName = '';
                if (!Array.isArray(data) && data && typeof data === 'object') {
                    const rn = data.roomName || data.room || data.room_name || '';
                    roomName = typeof rn === 'object' ? String(rn.name || rn.title || '') : String(rn || '');
                    roomName = roomName.trim();
                }
                const entries = arr.map(normalizeEntry).filter(Boolean);
                if (!roomName) roomName = deriveRoomName(entries);
                return { entries, roomName };
            }
        }
        const entries = parseTextLog(s);
        let roomName = '';
        // TXT 头：=== Denpara 聊天日志（账号 · 房间） ===（兼容旧版 DRRR AI 客户端）
        const hm = s.match(/^===\s*(?:DRRR|Denpara)[^\n]*?聊天日志（([^\n]*?)）\s*===/m);
        if (hm) {
            const bits = hm[1].split('·').map(x => x.trim()).filter(Boolean);
            if (bits.length >= 2) roomName = bits[bits.length - 1];
            else if (bits.length === 1) roomName = bits[0];
        }
        if (!roomName) roomName = deriveRoomName(entries);
        return { entries, roomName };
    }

    /** 自动识别 JSON 聊天记录或导出 TXT（返回条目数组，兼容旧调用） */
    function parseLogText(text) {
        return parseLogData(text).entries;
    }

    function deviceText(d) {
        if (!d) return '';
        const v = DEVICE_MAP[d];
        return v ? v[0] + ' ' + v[1] : String(d);
    }
    function deviceIcon(d) {
        if (!d) return '';
        const v = DEVICE_MAP[d];
        return v ? v[0] : '🔌';
    }
    function readableOn(hex) {
        const h = String(hex || '').replace('#', '');
        if (h.length !== 6) return '#fff';
        const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
        if (![r, g, b].every(Number.isFinite)) return '#fff';
        return ((0.299 * r + 0.587 * g + 0.114 * b) / 255) > 0.62 ? '#14121a' : '#fff';
    }
    function hashColor(name) {
        const palette = ['#f472b6', '#fb923c', '#facc15', '#4ade80', '#34d399', '#22d3ee', '#60a5fa', '#a78bfa', '#e879f9', '#f87171'];
        let h = 0;
        const s = String(name || '?');
        for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
        return palette[h % palette.length];
    }
    function colorOf(from, name) {
        const c = from && from.color;
        if (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.trim())) return c.trim();
        return hashColor(name);
    }
    function fmtTime(ts, fallback) {
        if (Number(ts) > 0) {
            try {
                return new Date(Number(ts)).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' });
            } catch { /* 忽略 */ }
        }
        const f = String(fallback || '').trim();
        const m = f.match(/^(\d{1,2}):(\d{2})/);
        return m ? (m[1].padStart(2, '0') + ':' + m[2]) : f;
    }
    function isNarrow() {
        try { return window.matchMedia('(max-width: 760px)').matches; } catch { return false; }
    }
    function stripExt(name) {
        return String(name || '').replace(/\.[a-z0-9]+$/i, '');
    }

    // ---------------- 搜索过滤 / 房间选择记忆（纯函数，便于单测） ----------------
    function tcKey(v) { return String(v == null ? '' : v).trim().replace(/^[#＃]+/, '').toLowerCase(); }
    function normalizeSearchConditionType(type) {
        const t = String(type == null ? '' : type).trim().toLowerCase();
        if (t === 'sender' || t === 'name' || t === 'username' || t === 'user') return 'sender';
        if (t === 'tc' || t === 'tripcode' || t === 'trip') return 'tc';
        return 'keyword';
    }
    function normalizeSearchConditionValue(type, value) {
        const v = String(value == null ? '' : value).trim().toLowerCase();
        return type === 'tc' ? tcKey(v) : v;
    }
    /** 多条搜索条件：每项为 {type:'keyword'|'sender'|'tc', value}；空白项忽略，重复项去重，保持输入顺序。 */
    function normalizeSearchConditions(list) {
        const out = [];
        const seen = new Set();
        for (const raw of (Array.isArray(list) ? list : [])) {
            let type = 'keyword';
            let value = raw;
            if (raw && typeof raw === 'object') {
                type = normalizeSearchConditionType(raw.type || raw.field);
                value = raw.value;
            }
            value = normalizeSearchConditionValue(type, value);
            if (!value) continue;
            const key = type + '\u0000' + value;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({ type, value });
        }
        return out;
    }
    function describeSearchCondition(condition) {
        const c = condition || {};
        const type = normalizeSearchConditionType(c.type);
        const value = normalizeSearchConditionValue(type, c.value);
        if (type === 'sender') return '用户名「' + value + '」';
        if (type === 'tc') return 'TC「' + value + '」';
        return '关键词「' + value + '」';
    }
    function normalizeSearchFilters(input) {
        const f = input || {};
        const from = normalizeDayKey(f.from);
        const to = normalizeDayKey(f.to);
        // 新搜索栏：conditions 是多条条件的并集（OR）。旧调用方仍只传 keyword/sender/tc，继续按原来的 AND 语义。
        if (Array.isArray(f.conditions)) {
            return { conditions: normalizeSearchConditions(f.conditions), from, to };
        }
        return {
            keyword: String(f.keyword == null ? '' : f.keyword).trim().toLowerCase(),
            sender: String(f.sender == null ? '' : f.sender).trim().toLowerCase(),
            tc: tcKey(f.tc),
            from,
            to
        };
    }
    function hasActiveSearch(filters) {
        const f = normalizeSearchFilters(filters);
        if (Array.isArray(f.conditions)) return !!(f.conditions.length || f.from || f.to);
        return !!(f.keyword || f.sender || f.tc || f.from || f.to);
    }
    function entryKeywordMatches(e, value) {
        if (!value) return true;
        const hay = [e.message, e.from && e.from.name, e.from && e.from.id, e.from && e.from.tripcode,
            e.to, e.toName, e.toUser && e.toUser.name, e.toUser && e.toUser.tripcode]
            .map(v => String(v == null ? '' : v).toLowerCase());
        return hay.some(v => v.includes(value));
    }
    function entrySenderMatches(e, value) {
        if (!value) return true;
        return String((e.from && e.from.name) || '').toLowerCase().includes(value);
    }
    function entryTcMatches(e, value) {
        if (!value) return true;
        const tcs = [e.from && e.from.tripcode, e.toUser && e.toUser.tripcode].map(tcKey);
        return tcs.some(v => v.includes(value));
    }
    function entryInDateRange(e, from, to) {
        if (!from && !to) return true;
        const day = entryDayKey(e);
        if (!day) return false;
        if (from && day < from) return false;
        if (to && day > to) return false;
        return true;
    }
    /** 单条条件：用户名只认发送者；TC 认发送者与私聊/事件对象；关键词范围与旧搜索一致。 */
    function entryMatchesCondition(e, condition) {
        if (!e || !condition) return false;
        const type = normalizeSearchConditionType(condition.type);
        const value = normalizeSearchConditionValue(type, condition.value);
        if (!value) return true;
        if (type === 'sender') return entrySenderMatches(e, value);
        if (type === 'tc') return entryTcMatches(e, value);
        return entryKeywordMatches(e, value);
    }
    function entryMatchesNormalized(e, f) {
        if (!e) return false;
        if (Array.isArray(f.conditions)) {
            if (!entryInDateRange(e, f.from, f.to)) return false;
            if (!f.conditions.length) return true;
            // 多条搜索合并：任一条件命中即保留；每条原记录只走一次，不按名字/TC 归并或改写。
            return f.conditions.some(c => entryMatchesCondition(e, c));
        }
        if (!entryInDateRange(e, f.from, f.to)) return false;
        return entryKeywordMatches(e, f.keyword) && entrySenderMatches(e, f.sender) && entryTcMatches(e, f.tc);
    }
    function entryMatchesFilters(e, rawFilters) {
        return entryMatchesNormalized(e, normalizeSearchFilters(rawFilters));
    }
    function filterEntries(entries, rawFilters) {
        const list = Array.isArray(entries) ? entries : [];
        const f = normalizeSearchFilters(rawFilters);
        if (!hasActiveSearch(f)) return list.slice();
        return list.filter(e => entryMatchesNormalized(e, f));
    }
    function readSavedSelection() {
        try {
            const raw = ROOT.localStorage && ROOT.localStorage.getItem(SELECTION_KEY);
            if (!raw) return null;
            const v = JSON.parse(raw);
            if (!v || typeof v !== 'object' || !v.accountId || !v.roomKey) return null;
            const byAccount = (v.byAccount && typeof v.byAccount === 'object') ? v.byAccount : {};
            return { accountId: String(v.accountId), roomKey: String(v.roomKey), byAccount };
        } catch { return null; }
    }
    function writeSavedSelection(accountId, roomKey) {
        try {
            const prev = readSavedSelection();
            const byAccount = { ...((prev && prev.byAccount) || {}) };
            byAccount[String(accountId)] = String(roomKey);
            const obj = { accountId: String(accountId), roomKey: String(roomKey), byAccount };
            ROOT.localStorage.setItem(SELECTION_KEY, JSON.stringify(obj));
            return obj;
        } catch { return null; }
    }
    function rememberedOptionIndex(options, saved) {
        const list = Array.isArray(options) ? options : [];
        if (!saved) return -1;
        let idx = -1;
        // 优先当前面板账号在本浏览器记住的上次房间，再退回全局上次选择
        let cur = '';
        try { cur = String((typeof S !== 'undefined' && S && S.accountId) || ''); } catch { cur = ''; }
        const roomKey = cur && saved.byAccount && saved.byAccount[cur];
        if (roomKey) idx = list.findIndex(o => o.accountId === cur && o.roomKey === String(roomKey));
        if (idx < 0) idx = list.findIndex(o => o.accountId === String(saved.accountId) && o.roomKey === String(saved.roomKey));
        return idx;
    }
    /**
     * 打开查看器时的默认选择：优先「当前面板账号 + 当前所在房间的聊天记录」，其次当前账号记住的上次房间，
     * 再次全局上次选择，最后第一条记录。纯函数便于 VM 单测。
     * @returns {{idx:number, fromCurrent:boolean, fromSaved:boolean}}
     */
    function pickInitialRoomIndex(options, saved, curAccountId, curRoomId) {
        const list = Array.isArray(options) ? options : [];
        const curAcc = String(curAccountId || '');
        if (curAcc) {
            let idx = list.findIndex(o => o && o.accountId === curAcc && o.isActive === true);
            if (idx < 0 && curRoomId) {
                idx = list.findIndex(o => o && o.accountId === curAcc && String(o.roomKey) === String(curRoomId));
            }
            if (idx >= 0) return { idx, fromCurrent: true, fromSaved: false };
            const rememberedRoom = saved && saved.byAccount && saved.byAccount[curAcc];
            if (rememberedRoom) {
                idx = list.findIndex(o => o && o.accountId === curAcc && String(o.roomKey) === String(rememberedRoom));
                if (idx >= 0) return { idx, fromCurrent: false, fromSaved: true };
            }
        }
        if (saved) {
            const idx = list.findIndex(o => o && o.accountId === String(saved.accountId) && o.roomKey === String(saved.roomKey));
            if (idx >= 0) return { idx, fromCurrent: false, fromSaved: true };
        }
        return { idx: list.length ? 0 : -1, fromCurrent: false, fromSaved: false };
    }

    // ---------------- 样式（自注入，删除本文件即一并消失） ----------------
    function cssText() {
        return `
#btnTempLog { font-size: 18px; border-style: solid; }
#tempLogMask {
    position: fixed; inset: 0; z-index: 260; display: none;
    align-items: center; justify-content: center; padding: 16px;
    background: rgba(0, 0, 0, .55);
}
#tempLogMask.open { display: flex; }
#tempLogMask.is-page { background: var(--bg); padding: 0; align-items: stretch; justify-content: flex-start; }
.temp-log-dialog {
    width: 440px; max-width: 94vw; padding: 18px;
    background: var(--panel-solid); border: 1px solid var(--line-strong); border-radius: 14px;
    box-shadow: var(--shadow); display: flex; flex-direction: column; gap: 12px;
}
.temp-log-dtitle { font-size: 15px; font-weight: 700; color: var(--acc2); }
.temp-log-notice { font-size: 13px; line-height: 1.6; color: var(--txt); }
.temp-log-err { font-size: 12px; line-height: 1.5; color: var(--bad); }
.temp-log-actions { display: flex; justify-content: flex-end; gap: 8px; }
/* 导出入口：放在导入旁边；下拉默认导出当前完整房间，其余房间收进多选面板 */
.temp-export-wrap { position: relative; display: inline-flex; }
.temp-export-caret { display: inline-block; margin-left: -2px; font-size: 9px; line-height: 1; opacity: .8; }
.temp-export-menu {
    position: absolute; top: calc(100% + 7px); right: 0; z-index: 40;
    width: 270px; max-width: min(320px, calc(100vw - 20px)); padding: 6px;
    display: flex; flex-direction: column; gap: 2px; text-align: left;
    background: var(--panel-solid); color: var(--txt);
    border: 1px solid var(--line-strong); border-radius: 11px; box-shadow: var(--shadow);
}
.temp-export-menu[hidden] { display: none !important; }
.temp-export-title { padding: 5px 8px 1px; font-size: 10.5px; font-weight: 700; color: var(--dim); letter-spacing: .02em; }
.temp-export-room { padding: 0 8px 5px; font-size: 12px; font-weight: 700; color: var(--txt); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.temp-export-room.is-local { color: var(--dim); font-weight: 500; }
#tempLogMask .temp-export-menu button.temp-export-item {
    display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
    width: 100%; height: auto; min-height: 0; margin: 0; padding: 7px 8px;
    border: 0; border-radius: 7px; background: transparent; box-shadow: none;
    color: var(--txt); font: inherit; font-size: 12px; line-height: 1.35;
    text-align: left; text-transform: none; white-space: normal; cursor: pointer; transform: none;
}
#tempLogMask .temp-export-menu button.temp-export-item:hover,
#tempLogMask .temp-export-menu button.temp-export-item:focus-visible { background: var(--hover); border: 0; box-shadow: none; outline: none; }
#tempLogMask .temp-export-menu button.temp-export-item:disabled { opacity: .42; cursor: not-allowed; }
#tempLogMask .temp-export-menu button.temp-export-item:disabled:hover { background: transparent; }
.tei-name { display: inline-flex; align-items: center; gap: 5px; color: var(--txt); font-size: 12px; font-weight: 700; line-height: 1.4; }
.tei-desc { color: var(--dim); font-size: 10.5px; font-weight: 400; line-height: 1.4; }
.tei-tag {
    display: inline-flex; align-items: center; height: 16px; padding: 0 5px; border-radius: 999px;
    color: var(--ok); background: rgba(var(--ok-rgb), .13); border: 1px solid rgba(var(--ok-rgb), .3);
    font-size: 9.5px; font-weight: 700; line-height: 1;
}
.temp-export-sep { height: 1px; margin: 4px 6px; background: var(--line); }
:root[data-theme="y2k"] #tempLogMask .temp-log-top .top-actions .tb-ico {
    display: inline-block; width: auto; height: auto; flex: 0 0 auto;
    font-size: 14px !important; line-height: 1; background: transparent !important;
    -webkit-mask-image: none !important; mask-image: none !important;
}
.temp-export-mask {
    position: fixed; inset: 0; z-index: 30; display: flex; align-items: center; justify-content: center;
    padding: 16px; background: rgba(0, 0, 0, .55);
}
.temp-export-mask[hidden] { display: none !important; }
.temp-export-dialog {
    width: 540px; max-width: 94vw; max-height: 86vh; display: flex; flex-direction: column; overflow: hidden;
    background: var(--panel-solid); color: var(--txt); border: 1px solid var(--line-strong);
    border-radius: 14px; box-shadow: var(--shadow);
}
.temp-export-dlg-head {
    display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-shrink: 0;
    padding: 12px 16px; border-bottom: 1px solid var(--line); color: var(--acc2); font-size: 14px;
}
.temp-export-dlg-head b { font-weight: 700; }
.temp-export-x {
    width: 28px; height: 28px; padding: 0; border: 0; border-radius: 7px;
    background: transparent; color: var(--dim); font-size: 16px; line-height: 1; cursor: pointer;
}
.temp-export-x:hover { color: var(--txt); background: var(--hover); }
.temp-export-dlg-body { padding: 14px 16px 16px; overflow-y: auto; }
.temp-export-note { margin-bottom: 8px; color: var(--dim); font-size: 11.5px; line-height: 1.55; }
.temp-export-dlg-body .export-rooms { max-height: 42vh; }
.temp-export-account { margin: 8px 2px 2px; color: var(--dim); font-size: 10.5px; font-weight: 700; letter-spacing: .02em; }
.temp-export-account:first-child { margin-top: 0; }
.temp-export-dlg-body .export-format-hint { line-height: 1.55; }
.temp-export-dlg-body .export-actions button { min-height: 32px; }
.temp-log-page { flex: 1; min-width: 0; min-height: 0; width: 100%; height: 100%; display: flex; flex-direction: column; background: var(--bg); }
header.temp-log-top {
    position: relative; z-index: 5;
    display: flex; align-items: center; gap: 10px; padding: 10px 16px;
    background: var(--panel); backdrop-filter: blur(20px);
    border-bottom: 1px solid var(--line); flex-shrink: 0; flex-wrap: wrap;
}
.temp-log-top .tmp-dot {
    width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0;
    background: #6b7280; box-shadow: 0 0 6px rgba(107, 114, 128, .5);
}
.temp-log-top .tmp-ident {
    display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
    min-width: 0; flex: 0 1 auto;
}
.temp-log-top .tmp-profile { font-size: 13px; font-weight: 600; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.temp-log-top .tmp-room { font-size: 12px; color: var(--dim); min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.temp-log-top .tmp-room b { color: var(--txt); }
.temp-log-chatbar {
    display: flex; align-items: center; gap: 10px; padding: 6px 16px;
    border-bottom: 1px solid var(--line); font-size: 11.5px; color: var(--dim); flex-shrink: 0;
}
.temp-log-chatbar button { padding: 3px 10px; font-size: 11.5px; }
.temp-log-chatbar .tmp-meta { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.temp-log-chatbar .tmp-mode-hint { font-size: 11px; color: var(--dim); }
.temp-log-list { flex: 1; min-height: 0; overflow-y: auto; padding: 10px 0 12px; display: flex; flex-direction: column; }
.temp-log-inner { display: flex; flex-direction: column; gap: 1px; min-height: 0; }
.temp-log-inner .talk.date-sep {
    display: flex; align-items: center; justify-content: center; width: 100%;
    padding: 10px 16px 6px; background: transparent;
}
.temp-log-inner .talk.date-sep:hover { background: transparent; }
.temp-log-inner .talk.date-sep .date-sep-line {
    display: inline-flex; align-items: center; justify-content: center; gap: 10px;
    font-size: 11.5px; font-weight: 500; letter-spacing: .06em;
    color: var(--dim); opacity: .82; text-align: center; white-space: nowrap;
}
.temp-log-inner .talk.date-sep .date-sep-line::before,
.temp-log-inner .talk.date-sep .date-sep-line::after {
    content: ''; display: inline-block; width: 36px; height: 1px; flex-shrink: 0;
    background: linear-gradient(90deg, transparent, var(--line-strong));
}
.temp-log-inner .talk.date-sep .date-sep-line::after { background: linear-gradient(90deg, var(--line-strong), transparent); }
.temp-log-empty { padding: 20px; text-align: center; color: var(--dim); font-size: 12px; }
.temp-log-server { display:flex; flex-direction:column; gap:8px; padding:11px; border:1px solid var(--line); border-radius:10px; background:var(--panel); }
.temp-log-server-title { font-size:12.5px; font-weight:700; color:var(--txt); }
.temp-log-pick-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.temp-log-pick-row select { flex:1 1 200px; min-width:0; max-width:100%; }
#tempLogRoomPick, #tempLogRoomSwitch, #tempLogSearchRows select, .temp-log-toolbar input {
    background:var(--panel-solid); color:var(--txt); border:1px solid var(--line-strong);
    border-radius:6px; padding:5px 8px; font:inherit; font-size:12px; outline:none;
}
#tempLogRoomPick:focus, #tempLogRoomSwitch:focus, #tempLogSearchRows select:focus, .temp-log-toolbar input:focus { border-color:var(--acc2); }
.temp-log-pick-hint { font-size:11.5px; line-height:1.55; color:var(--dim); }
.temp-log-or { font-size:11.5px; color:var(--dim); text-align:center; margin:1px 0; }
.temp-log-toolbar {
    display:flex; flex-direction:column; gap:6px; padding:8px 16px;
    border-bottom:1px solid var(--line); flex-shrink:0; background:var(--panel);
}
.temp-log-toolbar-row { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.temp-log-toolbar-row label { display:inline-flex; align-items:center; gap:5px; font-size:11.5px; color:var(--dim); white-space:nowrap; }
.temp-log-toolbar select { flex:1 1 220px; min-width:0; max-width:100%; }
.temp-log-toolbar input[type="search"], .temp-log-toolbar input[type="text"] { flex:1 1 150px; min-width:0; }
.temp-log-toolbar input[type="date"] { width:130px; max-width:100%; }
.temp-log-toolbar button { padding:4px 11px; font-size:11.5px; flex:0 0 auto; }
.temp-log-search-bar { align-items:flex-start; }
.temp-log-search-rows {
    display:flex; flex-direction:column; gap:5px; flex:1 1 360px; min-width:0; max-width:860px;
}
.temp-log-search-row { display:flex; align-items:center; gap:5px; min-width:0; }
#tempLogMask .temp-log-search-row select {
    flex:0 0 auto; width:88px; min-width:0; height:32px; margin:0; padding:4px 6px;
    background:var(--panel-solid); color:var(--txt); border:1px solid var(--line-strong);
    border-radius:6px; font:inherit; font-size:12px; line-height:1.2; outline:none; cursor:pointer;
}
#tempLogMask .temp-log-search-row select:focus { border-color:var(--acc2); }
#tempLogMask .temp-log-search-row input[type="text"] {
    flex:1 1 160px; width:auto; min-width:0; height:32px; margin:0; padding:5px 9px;
    background:var(--panel-solid); color:var(--txt); border:1px solid var(--line-strong);
    border-radius:6px; font:inherit; font-size:12px; line-height:1.2; outline:none;
}
#tempLogMask .temp-log-search-row input[type="text"]:focus { border-color:var(--acc2); }
#tempLogMask .temp-log-toolbar button.temp-log-search-add,
#tempLogMask .temp-log-toolbar button.temp-log-search-remove {
    display:inline-flex; align-items:center; justify-content:center; flex:0 0 auto;
    height:32px; margin:0; padding:0; border-radius:7px; cursor:pointer; line-height:1;
}
#tempLogMask .temp-log-toolbar button.temp-log-search-add {
    width:34px; color:var(--acc2); background:var(--panel-solid); border:1px solid var(--line-strong);
    font-size:20px; font-weight:700;
}
#tempLogMask .temp-log-toolbar button.temp-log-search-add:hover,
#tempLogMask .temp-log-toolbar button.temp-log-search-add:focus-visible {
    background:var(--hover); border-color:var(--acc2); color:var(--acc2); outline:none;
}
#tempLogMask .temp-log-toolbar button.temp-log-search-remove {
    width:30px; color:var(--dim); background:transparent; border:1px solid transparent;
    font-size:17px; font-weight:500;
}
#tempLogMask .temp-log-toolbar button.temp-log-search-remove:hover,
#tempLogMask .temp-log-toolbar button.temp-log-search-remove:focus-visible {
    color:var(--bad); background:var(--hover); border-color:var(--line); outline:none;
}
.temp-log-search-range { display:flex; align-items:center; gap:8px; flex:0 1 auto; flex-wrap:wrap; align-self:flex-start; min-height:32px; }
.temp-log-search-bar > button#tempLogSearchClear { align-self:flex-start; height:32px; }
.temp-log-search-status { font-size:11.5px; color:var(--dim); min-height:16px; line-height:1.45; }
.temp-log-search-status.active { color:var(--acc2); }
:root[data-theme="island"] header.temp-log-top {
    background: var(--island-content); backdrop-filter: none;
    border-bottom: 2px solid var(--island-border);
    box-shadow: 0 2px 0 rgba(189, 174, 160, .2);
    gap: 10px; padding: 10px 16px;
}
:root[data-theme="island"] .temp-log-top .tmp-profile { color: var(--island-title); font-weight: 800; }
:root[data-theme="island"] .temp-log-top .tmp-room { color: var(--dim); }
:root[data-theme="island"] .temp-log-top .tmp-room b { color: var(--island-title); font-weight: 700; }
:root[data-theme="island"] .temp-log-top .tmp-dot { background: var(--island-border-strong); border: 2px solid var(--island-card); box-shadow: 0 0 0 1px var(--island-border-strong); }
:root[data-theme="island"] .temp-log-chatbar {
    background: rgba(248, 248, 240, .8);
    border-bottom: 2px dashed var(--island-border); color: var(--dim); padding: 7px 16px;
}
:root[data-theme="island"] .temp-log-chatbar button { padding: 3px 12px; font-size: 11.5px; box-shadow: 0 1px 0 rgba(189, 174, 160, .45); }
:root[data-theme="island"] .temp-log-list { padding: 12px 0 16px; gap: 3px; }
:root[data-theme="island"] .temp-log-inner .talk.date-sep { padding: 10px 16px 6px; background: transparent; }
:root[data-theme="island"] .temp-log-inner .talk.date-sep:hover { background: transparent; }
:root[data-theme="island"] .temp-log-inner .talk.date-sep .date-sep-line { color: var(--dim); opacity: .9; font-weight: 600; }
:root[data-theme="island"] .temp-log-inner .talk.date-sep .date-sep-line::before { background: linear-gradient(90deg, transparent, var(--island-border-strong)); }
:root[data-theme="island"] .temp-log-inner .talk.date-sep .date-sep-line::after { background: linear-gradient(90deg, var(--island-border-strong), transparent); }
/* 长按搜索结果/任意消息跳到时间线位置时的短暂高亮 */
.temp-log-inner .talk.temp-log-jump-target {
    background: var(--acc-soft, rgba(168, 85, 247, .18));
    box-shadow: 0 0 0 2px var(--acc, #a855f7) inset;
    border-radius: 8px;
    transition: background .2s, box-shadow .2s;
}
@media (max-width: 760px) {
    header.temp-log-top { flex-wrap: nowrap; gap: 6px; padding: 8px 10px; }
    #tempLogMask .temp-export-menu { position: fixed; top: 58px; left: 10px; right: 10px; width: auto; max-width: none; }
    .temp-export-dlg-body .export-rooms { max-height: 38vh; }
    .temp-export-dlg-body .export-actions button { flex: 1 1 auto; }
    .temp-log-top .tmp-ident { max-width: 48%; min-width: 0; overflow: hidden; }
    .temp-log-top .tmp-profile, .temp-log-top .tmp-room { max-width: 100%; }
    .temp-log-top .top-actions { flex: 0 0 auto; width: auto; gap: 5px; margin-left: auto; justify-content: flex-end; flex-wrap: nowrap; }
    .temp-log-top .top-actions button { min-width: 34px; padding: 7px 9px; }
    .temp-log-top .top-actions .tb-txt { display: none; }
    .temp-log-chatbar { gap: 8px; padding: 5px 10px; }
    .temp-log-chatbar button {
        flex: 1 1 auto; min-width: 0; height: 22px; padding: 2px 10px;
        font-size: 11px; line-height: 1; border-radius: 6px;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .temp-log-chatbar .tmp-meta { flex: 0 0 auto; max-width: 58%; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .temp-log-chatbar .tmp-mode-hint { display: none; }
    .temp-log-dialog { padding: 14px; }
    .temp-log-list { padding: 6px 0 10px; gap: 1px; }
    .temp-log-toolbar { padding:6px 10px; gap:5px; }
    .temp-log-toolbar-row { gap:5px; }
    .temp-log-toolbar select { flex-basis:100%; }
    .temp-log-toolbar input[type="search"], .temp-log-toolbar input[type="text"] { flex:1 1 130px; }
    .temp-log-toolbar input[type="date"] { width:120px; }
    .temp-log-toolbar-row label { font-size:11px; }
    .temp-log-search-rows { flex:1 1 calc(100% - 40px); max-width:none; }
    .temp-log-search-bar > .temp-log-search-range { flex:1 1 auto; }
    #tempLogMask .temp-log-search-row select { width:80px; }
}`;
    }
    function injectStyle() {
        if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = cssText();
        document.head.appendChild(style);
    }

    // ---------------- DOM 与交互 ----------------
    function injectButton() {
        if (typeof document === 'undefined' || document.getElementById('btnTempLog')) return;
        const appearance = document.getElementById('btnAppearance');
        const railBottom = appearance ? appearance.parentElement : document.querySelector('.rail-bottom');
        if (!railBottom) return;
        const btn = document.createElement('button');
        btn.id = 'btnTempLog';
        btn.type = 'button';
        btn.title = '聊天记录（查看 / 导出）';
        btn.setAttribute('aria-label', '聊天记录（查看与导出）');
        btn.textContent = '🗒️';
        btn.addEventListener('click', open);
        // 位于皮肤栏（🎨）上方
        railBottom.insertBefore(btn, appearance || null);
    }

    function ensureDom() {
        if (state.els.mask || typeof document === 'undefined') return;
        const mask = document.createElement('div');
        mask.id = 'tempLogMask';
        mask.setAttribute('role', 'dialog');
        mask.setAttribute('aria-label', '聊天记录');
        mask.innerHTML =
            '<div class="temp-log-dialog" id="tempLogDialog">' +
                '<div class="temp-log-dtitle">🗒️ 聊天记录</div>' +
                '<div class="temp-log-notice">' + NOTICE_TEXT + '</div>' +
                '<div class="temp-log-err" id="tempLogErr" style="display:none"></div>' +
                '<div class="temp-log-server">' +
                    '<div class="temp-log-server-title">📚 查看 Denpara 已保存的聊天记录</div>' +
                    '<div class="temp-log-pick-row">' +
                        '<select id="tempLogRoomPick" aria-label="选择要预览的账号和房间"><option value="-1">正在读取已保存的房间…</option></select>' +
                        '<button type="button" class="primary" id="tempLogLoadRoom" disabled>打开所选记录</button>' +
                    '</div>' +
                    '<div class="temp-log-pick-hint" id="tempLogRoomPickHint">按账号和房间列出本机保存的聊天记录；只读预览，不会修改或删除原记录。点 🗒️ 默认打开当前账号当前房间的记录。</div>' +
                '</div>' +
                '<div class="temp-log-or">—— 或者导入电脑里的 JSON / TXT 文件（仅本次预览） ——</div>' +
                '<div class="temp-log-actions">' +
                    '<button type="button" id="tempLogCancel">取消</button>' +
                    '<button type="button" id="tempLogImport1">导入本地文件</button>' +
                '</div>' +
            '</div>' +
            '<div class="temp-log-page" id="tempLogPage" style="display:none">' +
                '<header class="temp-log-top">' +
                    '<span class="tmp-dot" title="只读预览"></span>' +
                    '<div class="tmp-ident">' +
                        '<span class="tmp-profile" id="tempLogProfile">🗒️ 聊天记录</span>' +
                        '<span class="tmp-room" id="tempLogRoomName">房间：<b>未导入</b></span>' +
                    '</div>' +
                    '<span class="spacer"></span>' +
                    '<div class="top-actions" role="group" aria-label="聊天记录操作">' +
                        '<div class="temp-export-wrap" id="tempLogExportWrap">' +
                            '<button type="button" id="tempLogExport" title="导出聊天记录" aria-label="导出聊天记录" aria-haspopup="menu" aria-expanded="false" aria-controls="tempLogExportMenu"><span class="tb-ico">⤴</span><span class="tb-txt">导出聊天记录</span><span class="temp-export-caret" aria-hidden="true">▾</span></button>' +
                            '<div class="temp-export-menu" id="tempLogExportMenu" role="menu" aria-label="导出聊天记录" hidden>' +
                                '<div class="temp-export-title">导出当前房间（完整记录）</div>' +
                                '<div class="temp-export-room" id="tempLogExportRoom"></div>' +
                                '<button type="button" class="temp-export-item" id="tempLogExportJson" role="menuitem"><span class="tei-name">JSON <span class="tei-tag">推荐</span></span><span class="tei-desc">可再次导入聊天记录里查看</span></button>' +
                                '<button type="button" class="temp-export-item" id="tempLogExportTxt" role="menuitem"><span class="tei-name">纯文本 TXT</span><span class="tei-desc">方便阅读和分享</span></button>' +
                                '<div class="temp-export-sep" role="separator"></div>' +
                                '<button type="button" class="temp-export-item" id="tempLogExportOther" role="menuitem"><span class="tei-name">导出其他房间…</span><span class="tei-desc">多选已保存的房间批量导出</span></button>' +
                            '</div>' +
                        '</div>' +
                        '<button type="button" id="tempLogImport2" title="导入本地文件" aria-label="导入本地文件"><span class="tb-ico">⤓</span><span class="tb-txt">导入本地文件</span></button>' +
                        '<button type="button" class="primary" id="tempLogClose" title="关闭" aria-label="关闭"><span class="tb-ico">✕</span><span class="tb-txt">关闭</span></button>' +
                    '</div>' +
                '</header>' +
                '<div class="temp-log-chatbar" id="tempLogChatBar">' +
                    '<button type="button" id="tempLogLoadOlder" disabled>⬆ 加载更早</button>' +
                    '<span class="tmp-meta" id="tempLogMeta">已显示 0 条 · 聊天记录完整保存（不设上限）</span>' +
                    '<span class="spacer"></span>' +
                    '<span class="tmp-mode-hint" id="tempLogModeHint">只读预览 · 不会修改原记录</span>' +
                '</div>' +
                '<div class="temp-log-toolbar" id="tempLogToolbar">' +
                    '<div class="temp-log-toolbar-row">' +
                        '<select id="tempLogRoomSwitch" title="切换已保存的房间记录" aria-label="切换已保存的房间记录"></select>' +
                        '<button type="button" id="tempLogRefreshRooms">🔄 刷新房间列表</button>' +
                    '</div>' +
                    '<div class="temp-log-toolbar-row temp-log-search-bar">' +
                        '<div class="temp-log-search-rows" id="tempLogSearchRows" role="group" aria-label="多条搜索条件（任一命中即合并显示）"></div>' +
                        '<button type="button" class="temp-log-search-add" id="tempLogSearchAdd" title="增加一条搜索（多条条件合并结果）" aria-label="增加一条搜索">＋</button>' +
                        '<div class="temp-log-search-range">' +
                            '<label>时间 <input type="date" id="tempLogSearchFrom" aria-label="起始日期"></label>' +
                            '<label>→ <input type="date" id="tempLogSearchTo" aria-label="结束日期"></label>' +
                        '</div>' +
                        '<button type="button" id="tempLogSearchClear">清除条件</button>' +
                    '</div>' +
                    '<div class="temp-log-search-status" id="tempLogSearchStatus" role="status"></div>' +
                '</div>' +
                '<div class="temp-log-list" id="tempLogList"><div class="temp-log-inner" id="tempLogInner"></div></div>' +
            '</div>' +
            '<div class="temp-export-mask" id="tempLogExportMask" hidden>' +
                '<div class="temp-export-dialog" role="dialog" aria-modal="true" aria-labelledby="tempLogExportDlgTitle">' +
                    '<div class="temp-export-dlg-head"><b id="tempLogExportDlgTitle">导出聊天记录</b><button type="button" class="temp-export-x" id="tempLogExportClose" title="关闭" aria-label="关闭导出窗口">✕</button></div>' +
                    '<div class="temp-export-dlg-body" id="tempLogExportDlgBody"></div>' +
                '</div>' +
            '</div>' +
            '<input type="file" id="tempLogFile" accept=".json,.txt,application/json,text/plain" style="display:none">';
        document.body.appendChild(mask);

        const els = {
            mask,
            dialog: mask.querySelector('#tempLogDialog'),
            err: mask.querySelector('#tempLogErr'),
            page: mask.querySelector('#tempLogPage'),
            profile: mask.querySelector('#tempLogProfile'),
            roomName: mask.querySelector('#tempLogRoomName'),
            meta: mask.querySelector('#tempLogMeta'),
            loadOlder: mask.querySelector('#tempLogLoadOlder'),
            inner: mask.querySelector('#tempLogInner'),
            list: mask.querySelector('#tempLogList'),
            fileInput: mask.querySelector('#tempLogFile'),
            roomPick: mask.querySelector('#tempLogRoomPick'),
            roomPickHint: mask.querySelector('#tempLogRoomPickHint'),
            loadRoom: mask.querySelector('#tempLogLoadRoom'),
            roomSwitch: mask.querySelector('#tempLogRoomSwitch'),
            refreshRooms: mask.querySelector('#tempLogRefreshRooms'),
            searchRows: mask.querySelector('#tempLogSearchRows'),
            searchAdd: mask.querySelector('#tempLogSearchAdd'),
            searchFrom: mask.querySelector('#tempLogSearchFrom'),
            searchTo: mask.querySelector('#tempLogSearchTo'),
            searchClear: mask.querySelector('#tempLogSearchClear'),
            searchStatus: mask.querySelector('#tempLogSearchStatus'),
            exportWrap: mask.querySelector('#tempLogExportWrap'),
            exportBtn: mask.querySelector('#tempLogExport'),
            exportMenu: mask.querySelector('#tempLogExportMenu'),
            exportRoom: mask.querySelector('#tempLogExportRoom'),
            exportJson: mask.querySelector('#tempLogExportJson'),
            exportTxt: mask.querySelector('#tempLogExportTxt'),
            exportOther: mask.querySelector('#tempLogExportOther'),
            exportMask: mask.querySelector('#tempLogExportMask'),
            exportDlgBody: mask.querySelector('#tempLogExportDlgBody'),
            exportClose: mask.querySelector('#tempLogExportClose')
        };
        state.els = els;

        const pick = () => { try { els.fileInput.click(); } catch { /* 忽略 */ } };
        mask.querySelector('#tempLogImport1').addEventListener('click', pick);
        mask.querySelector('#tempLogImport2').addEventListener('click', pick);
        mask.querySelector('#tempLogCancel').addEventListener('click', close);
        mask.querySelector('#tempLogClose').addEventListener('click', close);
        if (els.exportBtn) els.exportBtn.addEventListener('click', (ev) => {
            if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
            toggleExportMenu();
        });
        if (els.exportJson) els.exportJson.addEventListener('click', () => exportCurrentRoom('json'));
        if (els.exportTxt) els.exportTxt.addEventListener('click', () => exportCurrentRoom('txt'));
        if (els.exportOther) els.exportOther.addEventListener('click', () => openExportPicker());
        if (els.exportClose) els.exportClose.addEventListener('click', closeExportPicker);
        if (els.exportMask) els.exportMask.addEventListener('click', (ev) => {
            if (ev.target === els.exportMask) closeExportPicker();
        });
        if (els.loadRoom) els.loadRoom.addEventListener('click', onDialogLoadRoom);
        if (els.roomPick) els.roomPick.addEventListener('change', syncDialogLoadButton);
        if (els.roomSwitch) els.roomSwitch.addEventListener('change', onRoomSwitchChosen);
        if (els.refreshRooms) els.refreshRooms.addEventListener('click', () => { refreshRoomCatalog({ keepSelection: true }); });
        setSearchRows([]);
        for (const el of [els.searchFrom, els.searchTo]) {
            if (el) el.addEventListener('input', scheduleSearchApply);
            if (el) el.addEventListener('change', scheduleSearchApply);
        }
        if (els.searchAdd) els.searchAdd.addEventListener('click', addSearchRowFromButton);
        if (els.searchRows) {
            els.searchRows.addEventListener('input', scheduleSearchApply);
            els.searchRows.addEventListener('change', (ev) => {
                const target = ev.target;
                if (target && target.classList && target.classList.contains('temp-log-search-type')) {
                    updateSearchRowUi(target.closest ? target.closest('[data-search-row]') : null);
                }
                scheduleSearchApply();
            });
            els.searchRows.addEventListener('keydown', (ev) => {
                if (ev.key !== 'Enter' || !ev.target || ev.target.tagName !== 'INPUT') return;
                ev.preventDefault();
                if (state.searchTimer) { clearTimeout(state.searchTimer); state.searchTimer = null; }
                applySearch();
            });
            els.searchRows.addEventListener('click', (ev) => {
                const btn = ev.target && ev.target.closest ? ev.target.closest('.temp-log-search-remove') : null;
                if (!btn || !els.searchRows.contains(btn)) return;
                ev.preventDefault();
                removeSearchRow(btn);
            });
        }
        if (els.searchClear) els.searchClear.addEventListener('click', clearSearchFilters);
        if (els.loadOlder) els.loadOlder.addEventListener('click', onLoadOlderClick);
        mask.addEventListener('click', (ev) => {
            if (ev.target === mask && !mask.classList.contains('is-page')) close();
        });
        els.fileInput.addEventListener('change', onFileChosen);
        els.list.addEventListener('scroll', () => {
            const gap = els.list.scrollHeight - els.list.scrollTop - els.list.clientHeight;
            state.stickBottom = gap <= 24;
            if (state.open) updateChatBar();
        }, { passive: true });
        bindEntryLongPress(els.inner);
    }

    /** 长按任意一条聊天记录：跳回完整时间线并显示该条前后上下文（触屏约 520ms；移动超过 10px 取消）。 */
    function bindEntryLongPress(inner) {
        if (!inner || inner.dataset.lpBound) return;
        inner.dataset.lpBound = '1';
        let timer = null, sx = 0, sy = 0, target = null;
        const cancel = () => {
            if (timer) { clearTimeout(timer); timer = null; }
            target = null;
        };
        inner.addEventListener('pointerdown', (ev) => {
            if (ev.button !== undefined && ev.button !== 0 && ev.pointerType !== 'touch') return;
            const node = ev.target && ev.target.closest ? ev.target.closest('.talk[data-entry-index]') : null;
            if (!node) return;
            const idx = Number(node.dataset.entryIndex);
            if (!isFinite(idx) || idx < 0) return;
            cancel();
            sx = ev.clientX; sy = ev.clientY; target = node;
            timer = setTimeout(() => {
                timer = null;
                const t = target;
                target = null;
                if (t === node) jumpToEntryInTimeline(idx);
            }, 520);
        });
        inner.addEventListener('pointermove', (ev) => {
            if (!timer) return;
            if (Math.abs(ev.clientX - sx) > 10 || Math.abs(ev.clientY - sy) > 10) cancel();
        });
        inner.addEventListener('pointerup', cancel);
        inner.addEventListener('pointercancel', cancel);
        inner.addEventListener('pointerleave', cancel);
    }

    function bindGlobal() {
        if (state.bound || typeof window === 'undefined' || typeof document === 'undefined') return;
        state.bound = true;
        window.addEventListener('keydown', (ev) => {
            if (ev.key === 'Escape' && state.open) {
                if (isExportPickerOpen()) { ev.preventDefault(); ev.stopPropagation(); closeExportPicker(); return; }
                if (isExportMenuOpen()) { ev.preventDefault(); ev.stopPropagation(); closeExportMenu(); return; }
                ev.preventDefault();
                close();
            }
        }, true);
        document.addEventListener('click', (ev) => {
            if (!state.open || !isExportMenuOpen()) return;
            const wrap = state.els.exportWrap;
            if (wrap && typeof wrap.contains === 'function' && wrap.contains(ev.target)) return;
            closeExportMenu();
        });
        // 离开页面时清空内存引用
        window.addEventListener('pagehide', clearMemory);
        if (!state.narrowBound) {
            state.narrowBound = true;
            try {
                const mq = window.matchMedia('(max-width: 760px)');
                const onResize = () => updateChatBar();
                if (mq.addEventListener) mq.addEventListener('change', onResize);
                else if (mq.addListener) mq.addListener(onResize);
            } catch { /* 忽略 */ }
        }
        // 窗口尺寸变化（桌面 ↔ 窄屏）时，如果原本停在最底部，继续保持贴底
        window.addEventListener('resize', () => {
            if (!state.open || !state.stickBottom || !state.els.list) return;
            const list = state.els.list;
            list.scrollTop = list.scrollHeight;
            if (typeof requestAnimationFrame === 'function') {
                requestAnimationFrame(() => {
                    if (!state.open || !state.stickBottom || !state.els.list) return;
                    state.els.list.scrollTop = state.els.list.scrollHeight;
                });
            }
        });
    }

function viewerAtBottom() {
        const list = state.els.list;
        if (!list) return true;
        return list.scrollHeight - list.scrollTop - list.clientHeight <= 24;
    }
    /** 回到最新记录位置（快速定位到最底部；从“长按跳转”的局部时间线回到最新时重新渲染最新一段） */
    function scrollViewerToLatest() {
        const list = state.els.list;
        if (!list) return;
        if (state.jumpActive) {
            state.jumpActive = false;
            state.stickBottom = true;
            if (state.els.inner) state.els.inner.innerHTML = '';
            renderInitial(state.entries || state.allEntries, ++state.renderToken);
            return;
        }
        state.stickBottom = true;
        list.scrollTop = list.scrollHeight;
        updateChatBar();
    }
    /** 加载更早后，快速定位到此刻已加载的最早一条记录 */
    function scrollViewerToEarliest() {
        const list = state.els.list;
        const inner = state.els.inner;
        if (!list || !inner) return;
        const first = inner.firstElementChild;
        if (!first) return;
        state.stickBottom = false;
        list.scrollTop = Math.max(0, list.scrollTop + first.getBoundingClientRect().top - list.getBoundingClientRect().top - 6);
    }
    /** 按钮在最新位置 = 加载更早；离开最新位置或处于长按跳转的局部上下文 = 回到最新 */
    function onLoadOlderClick() {
        if (state.jumpActive || !viewerAtBottom()) { scrollViewerToLatest(); return; }
        loadOlder();
    }
    function updateChatBar() {
        const meta = state.els.meta;
        const active = hasActiveSearch(state.search);
        const total = (state.allEntries || state.entries || []).length;
        const matched = (state.entries || []).length;
        if (meta) {
            if (active) {
                meta.textContent = isNarrow()
                    ? ('匹配 ' + matched + '/' + total + ' · 显示 ' + state.rendered)
                    : ('已筛选：匹配 ' + matched + ' / 总 ' + total + ' 条 · 当前已显示 ' + state.rendered + ' 条（只读预览，原记录未改动）');
            } else if (isNarrow()) meta.textContent = '显示 ' + state.rendered + ' 条 · 只读预览';
            else meta.textContent = '已显示 ' + state.rendered + ' 条 · 共 ' + total + ' 条 · 聊天记录完整保存（不设上限）';
        }
        const status = state.els.searchStatus;
        if (status) {
            if (active) {
                const conditions = Array.isArray(state.search.conditions) ? state.search.conditions : [];
                const bits = conditions.map(describeSearchCondition);
                const mode = conditions.length > 1 ? '合并搜索（任一命中，已去重）：' : (conditions.length ? '搜索：' : '');
                const parts = [];
                if (bits.length) parts.push(mode + bits.join(' 或 '));
                if (state.search.from || state.search.to) parts.push('时间 ' + (state.search.from || '最早') + ' → ' + (state.search.to || '最新'));
                const identityNote = conditions.some(c => c.type === 'sender' || c.type === 'tc') ? ' · 每条按自身用户名与 TC 显示' : '';
                status.textContent = '已筛选：' + matched + ' / ' + total + ' 条 · ' + parts.join(' · ') + identityNote
                    + (isNarrow() ? ' · 长按可跳转' : ' · 长按任意消息可跳回完整时间线中的位置');
                status.classList.add('active');
            } else {
                status.textContent = total
                    ? ('显示全部 ' + total + ' 条（可输入关键词 / 用户名 / TC，点 ＋ 可添加多条搜索并合并去重；也可选择日期范围）')
                    : '选择房间后即可预览和搜索。';
                status.classList.remove('active');
            }
        }
        const btn = state.els.loadOlder;
        if (btn) {
            const busy = !!state.loadingOlder;
            const more = state.olderEnd > 0;
            if (busy) {
                btn.disabled = true;
                btn.textContent = '加载中…';
                btn.title = '正在加载更早记录';
            } else if (state.jumpActive || !viewerAtBottom()) {
                // 长按跳转后只渲染目标附近的一段，后面还有更新记录，优先提供“回到最新”。
                btn.disabled = false;
                btn.textContent = '回到最新';
                btn.title = state.jumpActive ? '当前只显示目标消息附近的上下文；点击回到最新记录' : '回到最新记录';
            } else {
                btn.disabled = !more;
                btn.textContent = isNarrow() ? '加载更早' : '⬆ 加载更早';
                btn.title = more ? '加载更早记录' : '没有更早记录了';
            }
        }
        const hint = state.els.profile;
        if (hint) hint.title = state.fileName || '聊天记录';
    }

    function setRoomTitle(roomName) {
        const el = state.els.roomName;
        if (!el) return;
        el.textContent = '';
        el.appendChild(document.createTextNode('房间：'));
        const b = document.createElement('b');
        b.textContent = roomName || '未知房间';
        el.appendChild(b);
        el.title = roomName || '';
    }

    function clearMemory() {
        state.renderToken++;
        state.roomLoadToken++;
        state.entries = [];
        state.allEntries = [];
        state.jumpActive = false;
        state.source = null;
        state.selectedIndex = -1;
        state.loadingRoom = false;
        state.fileName = '';
        state.roomName = '';
        state.rendered = 0;
        state.olderEnd = 0;
        state.loadingOlder = false;
        state.stickBottom = true;
        resetSearchInputs();
        if (state.els.inner) state.els.inner.innerHTML = '';
        updateChatBar();
        setRoomTitle('未导入');
    }

    function open(opts) {
        if (typeof document === 'undefined') return;
        const o = (opts && typeof opts === 'object' && typeof opts.sender === 'string') ? opts : {};
        state.pendingSender = String(o.sender || '').trim();
        ensureDom();
        closeExportMenu();
        closeExportPicker();
        state.open = true;
        state.fileName = '';
        state.roomName = '';
        state.entries = [];
        state.allEntries = [];
        state.source = null;
        state.selectedIndex = -1;
        state.loadingRoom = false;
        state.roomLoadToken++;
        state.rendered = 0;
        state.olderEnd = 0;
        state.loadingOlder = false;
        state.renderToken++;
        state.els.err.style.display = 'none';
        state.els.err.textContent = '';
        state.els.inner.innerHTML = '';
        resetSearchInputs();
        updateChatBar();
        setRoomTitle('未导入');
        state.els.fileInput.value = '';
        state.els.dialog.style.display = '';
        state.els.page.style.display = 'none';
        state.els.mask.classList.add('open');
        state.els.mask.classList.remove('is-page');
        state.els.list.scrollTop = 0;
        refreshRoomCatalog({ autoLoad: true });
    }

    function close() {
        closeExportMenu();
        closeExportPicker();
        state.pendingSender = '';
        state.open = false;
        clearMemory();
        state.renderToken++;
        if (state.els.fileInput) state.els.fileInput.value = '';
        if (state.els.err) { state.els.err.style.display = 'none'; state.els.err.textContent = ''; }
        if (state.els.mask) state.els.mask.classList.remove('open', 'is-page');
        if (state.els.dialog) state.els.dialog.style.display = '';
        if (state.els.page) state.els.page.style.display = 'none';
    }

    function readFileText(file) {
        if (file && typeof file.text === 'function') return file.text();
        return new Promise((resolve, reject) => {
            try {
                const fr = new FileReader();
                fr.onload = () => resolve(String(fr.result || ''));
                fr.onerror = () => reject(new Error('无法读取文件'));
                fr.readAsText(file, 'utf-8');
            } catch (e) { reject(e); }
        });
    }

    function onFileChosen(ev) {
        const input = ev.target;
        const file = input.files && input.files[0];
        if (!file) return;
        const reqToken = state.renderToken;
        readFileText(file).then((text) => {
            if (!state.open || reqToken !== state.renderToken) return;
            const parsed = parseLogData(text);
            const entries = parsed.entries;
            if (!entries.length) throw new Error('文件里没有可显示的聊天记录');
            const name = file.name || '未命名记录';
            state.pendingSender = '';
            showEntries(name, entries, parsed.roomName || stripExt(name));
        }).catch((err) => {
            if (state.els.err) {
                state.els.err.textContent = '读取失败：' + ((err && err.message) || '文件格式不正确');
                state.els.err.style.display = '';
            }
        }).finally(() => { input.value = ''; });
    }

    // ---------------- 从 Denpara 本地面板读取已保存房间记录 ----------------
    function viewerFetchJson(url) {
        const fn = (typeof fetch === 'function') ? fetch : ROOT.fetch;
        if (typeof fn !== 'function') return Promise.reject(new Error('当前环境不支持 fetch'));
        return fn(url, { headers: { Accept: 'application/json' }, cache: 'no-store' }).then((r) => {
            if (!r || !r.ok) throw new Error('HTTP ' + (r && r.status ? r.status : '?'));
            return r.json();
        }).then((j) => {
            if (!j || j.ok === false) throw new Error((j && j.error) || '读取失败');
            return j;
        });
    }
    function currentPanelAccountId() {
        try { return String((typeof S !== 'undefined' && S && S.accountId) || ''); } catch { return ''; }
    }
    function currentPanelRoomId() {
        try {
            const cur = currentPanelAccountId();
            if (cur && typeof S !== 'undefined' && S && S.accountId === cur && S.state && S.state.room) {
                return String(S.state.room.id || '');
            }
        } catch { /* 忽略 */ }
        return '';
    }
    function viewerToast(msg, ms) {
        try { if (typeof toast === 'function') { toast(msg, ms); return; } } catch { /* 忽略 */ }
        if (state.els.roomPickHint) state.els.roomPickHint.textContent = String(msg || '');
    }
    function escLogHtml(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function currentSavedSource() {
        const src = state.source;
        if (!src || !src.accountId || !src.roomKey) return null;
        return src;
    }
    function exportRoomLabel() {
        const src = currentSavedSource();
        return String(state.roomName || (src && src.roomKey) || '当前房间');
    }
    function isExportMenuOpen() {
        return !!(state.els.exportMenu && !state.els.exportMenu.hidden);
    }
    function isExportPickerOpen() {
        return !!(state.els.exportMask && !state.els.exportMask.hidden);
    }
    function closeExportMenu() {
        const menu = state.els.exportMenu, btn = state.els.exportBtn;
        if (menu) menu.hidden = true;
        if (btn) btn.setAttribute('aria-expanded', 'false');
    }
    function syncExportMenuState() {
        const src = currentSavedSource();
        const roomEl = state.els.exportRoom;
        const jsonBtn = state.els.exportJson, txtBtn = state.els.exportTxt, otherBtn = state.els.exportOther;
        if (roomEl) {
            roomEl.textContent = src ? exportRoomLabel() : '当前是导入的本地文件';
            roomEl.classList.toggle('is-local', !src);
            roomEl.title = src ? exportRoomLabel() : '';
        }
        if (jsonBtn) jsonBtn.disabled = !src;
        if (txtBtn) txtBtn.disabled = !src;
        const canOther = (state.roomOptions || []).length > 0;
        if (otherBtn) {
            otherBtn.disabled = !canOther;
            const desc = otherBtn.querySelector('.tei-desc');
            if (desc) desc.textContent = canOther ? '多选已保存的房间批量导出' : '还没有已保存的房间可导出';
        }
    }
    function toggleExportMenu() {
        const menu = state.els.exportMenu, btn = state.els.exportBtn;
        if (!menu) return;
        if (!menu.hidden) { closeExportMenu(); return; }
        syncExportMenuState();
        menu.hidden = false;
        if (btn) btn.setAttribute('aria-expanded', 'true');
    }
    /** 触发服务端 /api/export 下载；TXT/JSON 均为每个房间的完整已保存记录，和查看器里的筛选无关。 */
    function triggerExportDownload(accountId, roomKey, fmt) {
        const a = document.createElement('a');
        a.href = '/api/export?account=' + encodeURIComponent(accountId) + (roomKey ? '&room=' + encodeURIComponent(roomKey) : '') + '&format=' + encodeURIComponent(fmt);
        a.download = '';
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
    }
    function exportCurrentRoom(fmt) {
        const src = currentSavedSource();
        closeExportMenu();
        if (!src) {
            viewerToast('当前是导入的本地文件；请用「导出其他房间…」选择已保存的记录', 3600);
            return;
        }
        triggerExportDownload(src.accountId, src.roomKey, fmt === 'json' ? 'json' : 'txt');
        viewerToast('已开始导出「' + exportRoomLabel() + '」的完整记录（' + (fmt === 'json' ? 'JSON · 可再次导入查看' : '纯文本 TXT') + '）', 3600);
    }
    function closeExportPicker() {
        const m = state.els.exportMask;
        if (m) m.hidden = true;
        if (state.els.exportDlgBody) state.els.exportDlgBody.innerHTML = '';
    }
    function openExportPicker() {
        closeExportMenu();
        const options = Array.isArray(state.roomOptions) ? state.roomOptions : [];
        if (!options.length) { viewerToast('还没有已保存的房间可导出'); return; }
        const body = state.els.exportDlgBody;
        if (!body) return;
        const groups = new Map();
        options.forEach((o, i) => {
            const label = o.accountLabel || o.accountId || '账号';
            if (!groups.has(label)) groups.set(label, []);
            groups.get(label).push({ o, i });
        });
        let roomHtml = '';
        for (const [label, list] of groups) {
            roomHtml += '<div class="temp-export-account">' + escLogHtml(label) + '</div>';
            for (const { o, i } of list) {
                const when = o.updatedAt ? new Date(o.updatedAt).toLocaleString('zh-CN', { hour12: false }) : '';
                const name = o.roomName || o.roomKey || '未命名房间';
                roomHtml += '<label class="export-room">' +
                    '<input type="checkbox" class="export-room-chk" data-idx="' + i + '" checked>' +
                    '<span class="er-body"><span class="er-name">' + escLogHtml(name) + (o.isActive ? ' <span class="badge-act">当前房间</span>' : '') + '</span>' +
                    '<span class="er-meta">' + escLogHtml(String(o.count || 0)) + ' 条' + (when ? ' · 最近记录 ' + escLogHtml(when) : '') + '</span></span>' +
                '</label>';
            }
        }
        body.innerHTML =
            '<div class="temp-export-note">默认全选已保存的房间，可取消不想导出的项。导出的是每个房间的完整记录，不受查看器里的搜索筛选影响。</div>' +
            '<label class="export-all"><input type="checkbox" id="exportCheckAll" checked> 全选 / 取消全选（' + options.length + ' 个房间）</label>' +
            '<div class="export-rooms" id="exportRooms">' + roomHtml + '</div>' +
            '<div class="export-format-hint">JSON（推荐）：含头像颜色、名字、Tripcode、设备、时间，可重新导入聊天记录里查看。纯文本 TXT：原来的文本日志格式，方便阅读和分享。</div>' +
            '<div class="export-actions">' +
                '<button type="button" id="exportCancel">取消</button>' +
                '<button type="button" id="exportTxt" title="原来的纯文本日志格式">纯文本 TXT</button>' +
                '<button type="button" id="exportJson" class="primary" title="含头像颜色、名字、Tripcode、设备、时间，可重新导入聊天记录里查看">JSON（可再次导入）</button>' +
            '</div>';
        const chkAll = body.querySelector('#exportCheckAll');
        const roomChks = Array.from(body.querySelectorAll('.export-room-chk'));
        const syncAll = () => { if (chkAll) chkAll.checked = roomChks.length > 0 && roomChks.every(c => c.checked); };
        if (chkAll) chkAll.onchange = () => { roomChks.forEach(c => { c.checked = chkAll.checked; }); };
        roomChks.forEach(c => { c.onchange = syncAll; });
        const doBatchExport = (fmt) => {
            const sel = roomChks.filter(c => c.checked).map(c => options[Number(c.dataset.idx)]).filter(Boolean);
            if (!sel.length) { viewerToast('请至少选择一个要导出的房间'); return; }
            closeExportPicker();
            sel.forEach((o, i) => {
                setTimeout(() => {
                    triggerExportDownload(o.accountId, o.roomKey, fmt);
                    if (i === sel.length - 1) viewerToast('已开始导出 ' + sel.length + ' 个房间（' + (fmt === 'json' ? 'JSON · 可再次导入查看' : '纯文本 TXT') + '）', 3600);
                }, i * 400);
            });
        };
        const cancel = body.querySelector('#exportCancel');
        if (cancel) cancel.onclick = closeExportPicker;
        const bTxt = body.querySelector('#exportTxt'), bJson = body.querySelector('#exportJson');
        if (bTxt) bTxt.onclick = () => doBatchExport('txt');
        if (bJson) bJson.onclick = () => doBatchExport('json');
        state.els.exportMask.hidden = false;
    }
    function roomOptionLabel(o) {
        const when = o.updatedAt ? new Date(o.updatedAt).toLocaleString('zh-CN', { hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
        return (o.roomName || o.roomKey) + ' · ' + o.count + ' 条' + (when ? ' · 最近 ' + when : '') + (o.isActive ? ' · 当前房间' : '');
    }
    function fillRoomSelect(sel, options, includeLocalPlaceholder, selected) {
        if (!sel) return;
        sel.innerHTML = '';
        if (includeLocalPlaceholder) {
            const ph = document.createElement('option');
            ph.value = '-1';
            ph.textContent = '（本地文件 / 未选择已保存房间）';
            sel.appendChild(ph);
        }
        if (!options.length) {
            const o = document.createElement('option');
            o.value = '-1'; o.disabled = true; o.textContent = '还没有可用的已保存聊天记录';
            sel.appendChild(o); sel.value = '-1'; return;
        }
        let curGroup = null, groupEl = null;
        options.forEach((o, i) => {
            if (!groupEl || curGroup !== o.accountLabel) {
                curGroup = o.accountLabel;
                groupEl = document.createElement('optgroup');
                groupEl.label = o.accountLabel || o.accountId;
                sel.appendChild(groupEl);
            }
            const opt = document.createElement('option');
            opt.value = String(i);
            opt.textContent = roomOptionLabel(o);
            groupEl.appendChild(opt);
        });
        sel.value = (selected != null && selected >= 0 && selected < options.length) ? String(selected) : (includeLocalPlaceholder ? '-1' : '0');
    }
    function syncDialogLoadButton() {
        if (!state.els.loadRoom) return;
        const idx = Number(state.els.roomPick && state.els.roomPick.value);
        state.els.loadRoom.disabled = !!state.loadingRoom || !(idx >= 0 && state.roomOptions[idx]);
        if (state.loadingRoom && state.els.loadRoom) state.els.loadRoom.textContent = '加载中…';
        else if (state.els.loadRoom) state.els.loadRoom.textContent = '打开所选记录';
    }
    function syncRoomSelectors() {
        const idx = state.selectedIndex;
        if (state.els.roomPick && state.roomOptions.length) state.els.roomPick.value = idx >= 0 ? String(idx) : '0';
        if (state.els.roomSwitch) state.els.roomSwitch.value = idx >= 0 ? String(idx) : '-1';
        syncDialogLoadButton();
    }

    async function refreshRoomCatalog(opts = {}) {
        const token = ++state.roomCatalogToken;
        const openTokenAtStart = state.openToken;
        if (state.els.roomPick) {
            state.els.roomPick.innerHTML = '<option value="-1">正在读取已保存的房间…</option>';
            state.els.roomPick.value = '-1';
        }
        syncDialogLoadButton();
        if (state.els.roomPickHint) state.els.roomPickHint.textContent = '正在读取账号与房间记录索引…';
        try {
            const ar = await viewerFetchJson('/api/accounts');
            const accounts = Array.isArray(ar.accounts) ? ar.accounts : [];
            const catalogs = await Promise.all(accounts.map(async (acct) => {
                try {
                    const rr = await viewerFetchJson('/api/history/rooms?account=' + encodeURIComponent(acct.id));
                    return { accountId: String(acct.id), accountLabel: String(acct.label || acct.name || acct.id), rooms: Array.isArray(rr.rooms) ? rr.rooms : [], activeRoom: String(rr.activeRoom || ''), error: '' };
                } catch (e) {
                    return { accountId: String(acct.id), accountLabel: String(acct.label || acct.name || acct.id), rooms: [], activeRoom: '', error: (e && e.message) || '读取失败' };
                }
            }));
            if (token !== state.roomCatalogToken || !state.open) return;
            state.roomCatalogs = catalogs;
            const options = [];
            for (const c of catalogs) {
                for (const room of c.rooms) {
                    const key = String(room.key || room.id || '');
                    if (!key) continue;
                    options.push({
                        accountId: c.accountId, accountLabel: c.accountLabel, roomKey: key,
                        roomName: String(room.name || room.id || key), count: Number(room.count) || 0,
                        updatedAt: Number(room.updatedAt) || 0, isActive: c.activeRoom === key
                    });
                }
            }
            state.roomOptions = options;
            let idx = -1;
            let autoLoadIdx = -1;
            if (opts.keepSelection && state.source) idx = options.findIndex(o => o.accountId === state.source.accountId && o.roomKey === state.source.roomKey);
            if (idx < 0 && !opts.keepSelection) {
                // 点击🗒️聊天记录按钮：默认直接打开当前面板账号当前所在房间的记录（不再被上次记住的其他账号/房间抢走）
                const picked = pickInitialRoomIndex(options, readSavedSelection(), currentPanelAccountId(), currentPanelRoomId());
                idx = picked.idx;
                if (picked.fromCurrent || picked.fromSaved) autoLoadIdx = idx;
            } else if (idx < 0) {
                idx = rememberedOptionIndex(options, readSavedSelection());
                if (idx < 0 && options.length) idx = 0;
            }
            state.selectedIndex = idx;
            fillRoomSelect(state.els.roomPick, options, false, idx >= 0 ? idx : 0);
            fillRoomSelect(state.els.roomSwitch, options, true, idx);
            if (state.els.roomPickHint) {
                if (!options.length) state.els.roomPickHint.textContent = '还没有保存的聊天记录。可以继续用下面的「导入本地文件」。';
                else {
                    const errs = catalogs.filter(c => c.error);
                    state.els.roomPickHint.textContent = '共 ' + accounts.length + ' 个账号、' + options.length + ' 个房间记录。打开时默认跳到当前账号当前房间的记录；当前房间暂无记录时回退到该账号上次查看的房间。只读预览，不改动原记录。' + (errs.length ? '（' + errs.length + ' 个账号读取失败）' : '');
                }
            }
            syncDialogLoadButton();
            if (opts.autoLoad && state.openToken === openTokenAtStart) {
                if (autoLoadIdx >= 0 && options[autoLoadIdx]) await loadRoomOption(options[autoLoadIdx]);
            }
        } catch (e) {
            if (token !== state.roomCatalogToken || !state.open) return;
            state.roomOptions = [];
            fillRoomSelect(state.els.roomPick, [], false, -1);
            fillRoomSelect(state.els.roomSwitch, [], true, -1);
            if (state.els.roomPickHint) state.els.roomPickHint.textContent = '读取已保存聊天记录列表失败：' + ((e && e.message) || '未知错误') + '。仍可使用本地文件导入。';
            syncDialogLoadButton();
        }
    }
    async function loadRoomOption(opt) {
        if (!opt || state.loadingRoom) return;
        const token = ++state.roomLoadToken;
        state.loadingRoom = true;
        syncDialogLoadButton();
        if (state.els.roomPickHint) state.els.roomPickHint.textContent = '正在读取「' + (opt.roomName || opt.roomKey) + '」的聊天记录…';
        try {
            const data = await viewerFetchJson('/api/history/log?account=' + encodeURIComponent(opt.accountId) + '&room=' + encodeURIComponent(opt.roomKey));
            if (token !== state.roomLoadToken || !state.open) return;
            const logs = Array.isArray(data.logs) ? data.logs : [];
            const entries = logs.map(normalizeEntry).filter(Boolean);
            const roomName = String(data.roomName || opt.roomName || opt.roomKey || '未知房间');
            const idx = state.roomOptions.findIndex(o => o.accountId === opt.accountId && o.roomKey === opt.roomKey);
            state.selectedIndex = idx;
            writeSavedSelection(opt.accountId, opt.roomKey);
            showEntries((opt.accountLabel ? opt.accountLabel + ' · ' : '') + roomName, entries, roomName, { accountId: opt.accountId, accountLabel: opt.accountLabel || opt.accountId, roomKey: opt.roomKey });
            applyPendingSenderFilter();
        } catch (e) {
            if (token !== state.roomLoadToken) return;
            const msg = '读取聊天记录失败：' + ((e && e.message) || '未知错误');
            if (state.els.roomPickHint) state.els.roomPickHint.textContent = msg;
            viewerToast(msg);
        } finally {
            if (token === state.roomLoadToken) {
                state.loadingRoom = false;
                syncDialogLoadButton();
            }
        }
    }
    function onDialogLoadRoom() {
        const idx = Number(state.els.roomPick && state.els.roomPick.value);
        const opt = state.roomOptions[idx];
        if (opt) loadRoomOption(opt);
    }
    function onRoomSwitchChosen() {
        const idx = Number(state.els.roomSwitch && state.els.roomSwitch.value);
        const opt = state.roomOptions[idx];
        if (opt) loadRoomOption(opt);
        else syncRoomSelectors();
    }

    // ---------------- 搜索 / 过滤 ----------------
    const SEARCH_PLACEHOLDERS = {
        keyword: '关键词 / 消息 / 名字 / ID / TC…',
        sender: '用户名（可只输入一部分）',
        tc: 'TC（不含 #，可只输入一部分）'
    };
    const SEARCH_ARIA = {
        keyword: '关键词搜索',
        sender: '按用户名搜索',
        tc: '按 Tripcode 搜索'
    };
    function updateSearchRowUi(row) {
        if (!row) return;
        const sel = row.querySelector('.temp-log-search-type');
        const input = row.querySelector('.temp-log-search-value');
        const type = normalizeSearchConditionType(sel ? sel.value : '');
        if (sel) {
            sel.value = type;
            sel.title = '搜索字段：关键词 / 用户名 / TC';
        }
        if (input) {
            input.placeholder = SEARCH_PLACEHOLDERS[type];
            input.setAttribute('aria-label', SEARCH_ARIA[type]);
        }
        row.dataset.searchType = type;
    }
    function createSearchRow(type, value) {
        const row = document.createElement('div');
        row.className = 'temp-log-search-row';
        row.dataset.searchRow = '1';
        const sel = document.createElement('select');
        sel.className = 'temp-log-search-type';
        sel.setAttribute('aria-label', '搜索字段');
        for (const item of [['keyword', '关键词'], ['sender', '用户名'], ['tc', 'TC']]) {
            const opt = document.createElement('option');
            opt.value = item[0];
            opt.textContent = item[1];
            sel.appendChild(opt);
        }
        sel.value = normalizeSearchConditionType(type);
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'temp-log-search-value';
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.value = value == null ? '' : String(value);
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'temp-log-search-remove';
        rm.textContent = '×';
        rm.title = '移除此条搜索';
        rm.setAttribute('aria-label', '移除此条搜索');
        row.appendChild(sel);
        row.appendChild(input);
        row.appendChild(rm);
        updateSearchRowUi(row);
        return row;
    }
    function getSearchRows() {
        const box = state.els && state.els.searchRows;
        if (!box) return [];
        return Array.from(box.querySelectorAll('[data-search-row]')).map((row) => {
            const sel = row.querySelector('.temp-log-search-type');
            const input = row.querySelector('.temp-log-search-value');
            return {
                type: normalizeSearchConditionType(sel ? sel.value : ''),
                value: input ? input.value : ''
            };
        });
    }
    function appendSearchRow(type, value, focus) {
        const box = state.els && state.els.searchRows;
        if (!box) return null;
        const row = createSearchRow(type, value);
        box.appendChild(row);
        if (focus) {
            const input = row.querySelector('.temp-log-search-value');
            if (input) {
                try { input.focus(); } catch { /* 忽略 */ }
            }
        }
        return row;
    }
    /** 用给定条件重建搜索栏；空列表保留一条空白关键词行，避免界面没有搜索入口。 */
    function setSearchRows(conditions) {
        const box = state.els && state.els.searchRows;
        if (!box) return;
        box.innerHTML = '';
        let added = 0;
        for (const c of (Array.isArray(conditions) ? conditions : [])) {
            if (!c) continue;
            const type = normalizeSearchConditionType(c.type);
            const value = c.value == null ? '' : String(c.value);
            if (!value.trim()) continue;
            appendSearchRow(type, value, false);
            added++;
        }
        if (!added) appendSearchRow('keyword', '', false);
    }
    function addSearchRowFromButton() {
        if (!state.open || !state.els.searchRows) return;
        const rows = getSearchRows();
        const last = rows[rows.length - 1];
        // 新行沿用上一条的字段类型：连续添加多个用户名或 TC 时不用每次重选。
        appendSearchRow(last ? last.type : 'keyword', '', true);
    }
    function removeSearchRow(btn) {
        const row = btn && btn.closest ? btn.closest('[data-search-row]') : null;
        if (!row || !state.els.searchRows) return;
        row.remove();
        if (!getSearchRows().length) appendSearchRow('keyword', '', false);
        applySearch();
        if (state.els.searchAdd) {
            try { state.els.searchAdd.focus(); } catch { /* 忽略 */ }
        }
    }
    function readSearchInputs() {
        return normalizeSearchFilters({
            conditions: getSearchRows(),
            from: state.els.searchFrom && state.els.searchFrom.value,
            to: state.els.searchTo && state.els.searchTo.value
        });
    }
    function resetSearchInputs() {
        if (state.searchTimer) { clearTimeout(state.searchTimer); state.searchTimer = null; }
        for (const k of ['searchFrom', 'searchTo']) {
            if (state.els[k]) state.els[k].value = '';
        }
        setSearchRows([]);
        state.search = normalizeSearchFilters({ conditions: [], from: '', to: '' });
        if (state.els.searchStatus) { state.els.searchStatus.textContent = ''; state.els.searchStatus.classList.remove('active'); }
    }
    function scheduleSearchApply() {
        if (!state.open) return;
        if (state.searchTimer) clearTimeout(state.searchTimer);
        state.searchTimer = setTimeout(() => { state.searchTimer = null; applySearch(); }, 120);
    }
    function clearSearchFilters() {
        resetSearchInputs();
        applySearch();
    }
    function applySearch() {
        if (!state.open || !state.els.inner) return;
        if (state.searchTimer) { clearTimeout(state.searchTimer); state.searchTimer = null; }
        const filters = readSearchInputs();
        state.search = filters;
        state.entries = filterEntries(state.allEntries, filters);
        state.jumpActive = false;
        state.rendered = 0;
        state.olderEnd = state.entries.length;
        state.loadingOlder = false;
        state.stickBottom = true;
        state.els.inner.innerHTML = '';
        const token = ++state.renderToken;
        updateChatBar();
        renderInitial(state.entries, token);
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => {
                if (token !== state.renderToken || !state.els || !state.els.list) return;
                state.els.list.scrollTop = state.els.list.scrollHeight;
                state.stickBottom = true;
                updateChatBar();
            });
        }
    }

    /** 由用户卡「查看发言」打开时，首个成功加载的房间记录按发送者预筛选。 */
    function applyPendingSenderFilter() {
        const sender = String(state.pendingSender || '').trim();
        state.pendingSender = '';
        if (!sender || !state.open || !state.els.searchRows) return;
        setSearchRows([{ type: 'sender', value: sender }]);
        applySearch();
    }

    /**
     * 长按某条记录：清除搜索条件，把完整时间线定位到该条附近并短暂高亮。
     * 只渲染目标前后的一段，避免一次插入全部历史；需要更早时仍可用「加载更早」。
     */
    function jumpToEntryInTimeline(idx) {
        if (!state.open || !state.els || !state.els.inner) return;
        const all = state.allEntries || [];
        const target = Math.floor(Number(idx));
        if (!isFinite(target) || target < 0 || target >= all.length) return;
        if (state.searchTimer) { clearTimeout(state.searchTimer); state.searchTimer = null; }
        resetSearchInputs();
        state.entries = all;
        const token = ++state.renderToken;
        const inner = state.els.inner;
        inner.innerHTML = '';
        const start = Math.max(0, target - Math.floor(CHUNK_SIZE / 2));
        const end = Math.min(all.length, start + CHUNK_SIZE);
        inner.appendChild(buildChunk(all, start, end));
        state.olderEnd = start;
        state.rendered = end - start;
        state.stickBottom = false;
        state.jumpActive = end < all.length;
        refreshDateSeparators(inner);
        updateChatBar();
        const node = inner.querySelector('[data-entry-index="' + target + '"]');
        if (node) {
            node.classList.add('temp-log-jump-target');
            setTimeout(() => {
                if (token !== state.renderToken) return;
                try { node.scrollIntoView({ block: 'center' }); }
                catch { node.scrollIntoView(); }
            }, 0);
            setTimeout(() => { node.classList.remove('temp-log-jump-target'); }, 2600);
        }
        viewerToast('已定位到这条消息在时间线中的位置（附近为上下文）', 3000);
    }

    function showEntries(name, entries, roomName, source) {
        state.fileName = name;
        state.roomName = roomName || '';
        // 记录每条在完整时间线里的下标：搜索过滤后仍用同一对象引用，可据此长按跳回上下文。
        for (let i = 0; i < entries.length; i++) {
            if (entries[i] && typeof entries[i] === 'object') entries[i].__idx = i;
        }
        state.entries = entries;
        state.allEntries = entries;
        state.source = source || null;
        state.selectedIndex = source ? state.roomOptions.findIndex(o => o.accountId === source.accountId && o.roomKey === source.roomKey) : -1;
        state.openToken++;
        state.jumpActive = false;
        resetSearchInputs();
        state.rendered = 0;
        state.olderEnd = entries.length;
        state.loadingOlder = false;
        state.stickBottom = true;
        const token = ++state.renderToken;
        state.els.err.style.display = 'none';
        state.els.err.textContent = '';
        state.els.dialog.style.display = 'none';
        state.els.page.style.display = '';
        state.els.mask.classList.add('is-page');
        if (state.els.profile) state.els.profile.textContent = source ? ('🗒️ ' + (source.accountLabel || '已保存记录')) : '🗒️ 本地文件';
        setRoomTitle(roomName || name);
        syncRoomSelectors();
        state.els.inner.innerHTML = '';
        updateChatBar();
        renderInitial(entries, token);
        // 双保险：页面显示后的下一帧也定位到最底部（最后一条最新消息）
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => {
                if (token !== state.renderToken || !state.els.list) return;
                state.els.list.scrollTop = state.els.list.scrollHeight;
                state.stickBottom = true;
                updateChatBar();
            });
        }
    }

    function renderDateSepNode(dayKey) {
        const el = document.createElement('div');
        el.className = 'talk date-sep';
        el.dataset.date = dayKey;
        const line = document.createElement('span');
        line.className = 'date-sep-line';
        line.textContent = fmtDayKeyCN(dayKey) || dayKey;
        el.appendChild(line);
        return el;
    }

    /** 是否有更早消息由按钮控制：按当前已显示的条目重排居中的跨天日期分隔 */
    function refreshDateSeparators(inner) {
        if (!inner) return;
        Array.from(inner.children).forEach(n => { if (n.classList && n.classList.contains('date-sep')) n.remove(); });
        let prev = '';
        for (const node of Array.from(inner.children)) {
            const key = (node.dataset && node.dataset.day) || '';
            if (!key) continue;
            if (key !== prev) {
                inner.insertBefore(renderDateSepNode(key), node);
                prev = key;
            }
        }
    }

    function buildChunk(entries, start, end) {
        const frag = document.createDocumentFragment();
        for (let i = start; i < end; i++) {
            const node = renderEntry(entries[i]);
            if (node) frag.appendChild(node);
        }
        return frag;
    }

    /**
     * 从最后一条开始显示：先渲染最新一批并滚动到底部；更早的记录由「加载更早」按批插入顶部，
     * 加载后快速定位到此时已加载的最早一条记录（新规则，与主聊天界面一致）；离开最新处显示「回到最新」。关闭/重新导入后由 token 丢弃后续操作。
     */
    function renderInitial(entries, token) {
        if (token !== state.renderToken || !state.els.inner) return;
        const inner = state.els.inner;
        const list = state.els.list;
        if (!entries.length) {
            const empty = document.createElement('div');
            empty.className = 'temp-log-empty';
            empty.textContent = hasActiveSearch(state.search)
                ? '没有匹配的聊天记录，请调整关键词 / 用户名 / TC / 时间条件。'
                : '这个房间还没有可显示的聊天记录。';
            inner.appendChild(empty);
            state.olderEnd = 0;
            state.rendered = 0;
            updateChatBar();
            return;
        }
        const end = entries.length;
        const start = Math.max(0, end - CHUNK_SIZE);
        inner.appendChild(buildChunk(entries, start, end));
        state.olderEnd = start;
        state.rendered = end - start;
        refreshDateSeparators(inner);
        if (list) list.scrollTop = list.scrollHeight;   // 从最后一条（最底部）开始
        state.stickBottom = true;
        updateChatBar();
    }

    function loadOlder() {
        if (state.loadingOlder || state.olderEnd <= 0) return;
        const token = state.renderToken;
        state.loadingOlder = true;
        updateChatBar();
        setTimeout(() => {
            if (token !== state.renderToken || !state.els.inner) return;
            const inner = state.els.inner;
            const end = state.olderEnd;
            const start = Math.max(0, end - CHUNK_SIZE);
            inner.insertBefore(buildChunk(state.entries, start, end), inner.firstChild);
            state.olderEnd = start;
            state.rendered += (end - start);
            refreshDateSeparators(inner);
            state.loadingOlder = false;
            // 新规则：加载更早后快速定位到此刻已加载的最早一条记录
            scrollViewerToEarliest();
            updateChatBar();
        }, 0);
    }

    function renderEntry(m) {
        if (!m) return null;
        const el = document.createElement('div');
        if (typeof m.__idx === 'number') el.dataset.entryIndex = String(m.__idx);
        const dayKey = entryDayKey(m);
        if (dayKey) el.dataset.day = dayKey;
        if (m.type === 'room-switch') {
            el.className = 'talk room-sep';
            const line = document.createElement('div');
            line.className = 'room-sep-line';
            line.textContent = m.message || '已切换至房间';
            el.appendChild(line);
            return el;
        }
        if (m.type === 'self-join') {
            el.className = 'talk self-join';
            const line = document.createElement('div');
            line.className = 'self-join-line';
            line.textContent = m.message || '加入了房间';
            el.appendChild(line);
            return el;
        }
        const from = m.from || null;
        const fromName = (from && from.name) || '';
        const isPseudoSystem = !!(from && !from.id && from.name === '系统');
        const isSystem = SYSTEM_TYPES.has(m.type) || isPseudoSystem || (!fromName && m.type !== 'me');
        const isMe = m.type === 'me';
        const quiet = m.loudness === 3 && !isSystem;
        const dmToLabel = m.toName || m.to || '';
        // roll/kick 等的 to 是事件目标，不是私聊对象；只有普通消息/动作带 to 或明确 secret 才是私聊
        const isChatKind = (m.type === 'message' || m.type === 'me');
        const dm = !!(m.secret || (isChatKind && (m.to || m.toName))) && !isSystem;
        const timeStr = fmtTime(m.ts, m.time);
        let cls = 'talk';
        if (m.self) cls += ' self';
        if (quiet) cls += ' quiet';
        if (dm) cls += ' dm';
        if (isMe && !isSystem) cls += ' me';
        if (isSystem) cls += ' system';
        el.className = cls;
        if (dm) el.dataset.dm = '1';

        if (isSystem) {
            const line = document.createElement('div');
            line.className = 'sysline';
            let text = m.message || '';
            if (!text && fromName) text = '[' + m.type + '] ' + fromName;
            if (!text) text = '[' + m.type + ']';
            if (timeStr) {
                const ts = document.createElement('span');
                ts.className = 'tstamp';
                ts.textContent = timeStr;
                line.appendChild(ts);
                line.appendChild(document.createTextNode(' ' + text));
            } else line.textContent = text;
            el.appendChild(line);
            return el;
        }

        const userColor = colorOf(from, fromName);
        const avatar = document.createElement('div');
        avatar.className = 'msg-av';
        avatar.textContent = String(fromName || '?').trim().charAt(0).toUpperCase() || '?';
        avatar.title = fromName || '';
        if (dm) {
            avatar.style.background = readableOn(userColor);
            avatar.style.color = userColor;
        } else {
            avatar.style.background = userColor;
            avatar.style.color = readableOn(userColor);
        }
        el.appendChild(avatar);

        const who = document.createElement('div');
        who.className = 'who';
        const nm = document.createElement('span');
        nm.className = 'nm';
        nm.textContent = fromName || '未知';
        nm.style.color = userColor;
        who.appendChild(nm);
        const tc = String((from && from.tripcode) || '').trim().replace(/^#/, '');
        if (tc) {
            const t = document.createElement('span');
            t.className = 'dev tc';
            t.textContent = '#' + tc;
            t.title = 'Tripcode：' + tc;
            who.appendChild(t);
        }
        const devIcon = deviceIcon(m.device);
        if (devIcon) {
            const d = document.createElement('span');
            d.className = 'dev dev-icon';
            d.textContent = devIcon;
            d.title = '设备：' + deviceText(m.device) + (m.device ? '（' + m.device + '）' : '');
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
        bubble.textContent = m.message || '';
        el.appendChild(bubble);
        return el;
    }

    function initModule() {
        injectStyle();
        injectButton();
        ensureDom();
        bindGlobal();
    }

        ROOT.__DRRR_TEMP_LOG_VIEWER__ = {
        NOTICE_TEXT,
        open, close,
        parseLogText, parseLogData, parseTextLog, normalizeEntry,
            filterEntries, normalizeSearchFilters, normalizeSearchConditions, describeSearchCondition,
            entryMatchesFilters, hasActiveSearch, readSavedSelection,
            pickInitialRoomIndex,
            isOpen: () => state.open
    };

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initModule);
        else initModule();
    }
})();
