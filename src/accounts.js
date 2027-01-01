// ======================================================
// src/accounts.js —— 多账号运行时与账号管理
//   每个账号独立持有 client / socket / ai / music / banlist / 聊天记录 / 颜色表。
// ======================================================
'use strict';

const fs = require('fs');
const path = require('path');
const { DrrrClient } = require('./drrr');
const { DrrrSocket } = require('./conn');
const { MusicProvider } = require('./music-provider');
const { AIBrain } = require('./ai');
const { MusicManager, fetchSongDetails } = require('./music');
const Members = require('./members');
const { normalizeLibraryEntry, librarySongKey, normalizeMusicLibrary, mergeLibraryEntry, libraryArtistText } = require('./music-library');
const { PresenceDeduper } = require('./presence');
const { BanList } = require('./banlist');
const { RoomActions } = require('./room-actions');
const { normalizeTalk, normalizeUserRef, formatLogMessage, rawLogMessage, buildDisplayMessage } = require('./talk');
const { NameColors, iconBaseColor } = require('./colors');
const { imageHostPublicView } = require('./imagehost');
const { normalizeProxyConfig, publicProxyView } = require('./proxy');
const personal = require('./personal');
const { loadJSON, saveJSON, loadJSONFile, saveJSONFile, ensureDir, accountDir, ROOT_DIR, DATA_DIR } = require('./store');
const {
    defaultRootConfig, defaultBotAccount, defaultChatAccount,
    normalizeAccountConfig, deepMerge,
    normalizeBackground, normalizeAvatarPalette, isAvatarPaletteId, normalizeComposeMode, normalizeHourlyStyle,
    normalizePollIntervalMs, DEFAULT_POLL_INTERVAL_MS
} = require('./config');
const BotCommands = require('./public/bot-commands.js');
const BotEvents = require('./public/bot-events.js');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const DEBUG_SOCKET = process.env.DRRR_DEBUG_SOCKET === '1';
const SCHEDULE_CHECK_INTERVAL_MS = 5000;         // 本地定时任务/黑名单兜底扫描，不依赖房间请求
const WELCOME_RETRY_BASE_MS = 30000;             // 进房读取打招呼失败后的首次重试等待（指数退避）
const WELCOME_RETRY_MAX_MS = 300000;             // 打招呼读取失败退避上限（5 分钟）
const WELCOME_RETRY_MAX_ATTEMPTS = 4;            // 进房打招呼读取最多尝试 4 次（含首次；有限、非周期）
const SOCKET_ROOM_VERIFY_GRACE_MS = 4000;        // 重连后等待 in-room/rewind-done 的窗口，超时才做一次快照校验
const ROOM_SNAPSHOT_RETRY_DELAYS_MS = [1500, 3000]; // 一次性快照遇到瞬时错误时最多再试两次（有限退避）
const RUNTIME_DRIVE_RETRY_MAX = 4;               // 启动/自动回房失败后的有限重试次数，不形成周期轮询
const RUNTIME_DRIVE_RETRY_BASE_MS = 5000;
const RUNTIME_DRIVE_RETRY_MAX_MS = 60000;
const NP_LOCAL_HEARTBEAT_MS = 1500;              // 本地 np 新鲜度心跳：只读本地连接状态，不访问 DRRR

const LEGACY_DATA_FILES = ['memory.json', 'chatlogs.json', 'extra.json', 'banlist.json', 'album-resume.json'];

// 进入房间载入历史消息时跳过的非展示/游戏噪音事件类型。
// 注意：join / leave / timeout / new-host / knock 是可见的房间动态，必须和实时记录一样进入历史；
// 早期这里把它们一并跳过，导致刚进房时 rewind 历史里看不到任何进出房间记录。
const HISTORY_SKIP_TYPES = new Set([
    'user-profile', 'player', 'alive', 'game_default', 'censor'
]);
// AIBrain.handleTalk 会为这些原始 message 可能为空的房间动态补出可读文案，不能在上游按空正文丢弃
const HISTORY_FALLBACK_TEXT_TYPES = new Set(['join', 'leave', 'timeout', 'new-host']);
// 自己账号作为 from 的房间动态/管理/队列事件：必须像其他成员的事件一样写入自己的账号聊天并显示系统提示；
// 只记录/推送，不交给 AI/主人指令/音乐（避免自己欢迎自己、自己对自己说送别或重复执行指令）。
const SELF_VISIBLE_EVENT_TYPES = new Set(['new-host', 'leave', 'timeout', 'kick', 'ban', 'unban', 'knock', 'new-description', 'room-profile', 'playlist-add']);
// 房主修改房间资料、自己把歌曲加入官方播放列表也是自己的可见事件：自己的聊天记录/查看器里同样要出现。
// 历史载入时也允许保留自己的这类事件（普通自身进房/发言仍由 self-join/乐观记录代表）。
const HISTORY_SELF_VISIBLE_TYPES = new Set(['new-description', 'room-profile', 'playlist-add']);
// 乐观记录（自己发送时本地先写入的 self-* 记录）与服务器回显去重：
// DRRR 重新登录/重进房间后自己账号的 user id 可能变化，历史里旧 id 的自己的消息会被误当成“别人”重新载入，
// 与之前保存的乐观记录重复。用 from.id + type + message + 时间窗口匹配，去掉服务器回显副本（保留乐观记录）。
const OPTIMISTIC_SELF_ID_RE = /^self-(me-)?\d+-/;
const OPTIMISTIC_ECHO_WINDOW_MS = 120000;   // 服务器回显最多晚于本地乐观记录 2 分钟
const OPTIMISTIC_ECHO_SKEW_MS = 5000;       // 允许本地/服务器时钟小偏差
// 房间 np：换歌 / 换房时立即广播；同 np 的本地新鲜度心跳约每 1.5 秒广播一次，不重推完整账号列表。
const ROOM_NP_HEARTBEAT_MS = 1500;
function isOptimisticSelfEntry(l) {
    return !!(l && l.self === true && OPTIMISTIC_SELF_ID_RE.test(String(l.id || '')));
}
/**
 * 去重已保存聊天记录里“自己的乐观记录 + 服务器历史回显”重复对（原地修改 logs，保留乐观记录与原始顺序）。
 * 只处理 type=message/me、from 是同一旧账号 id、正文完全相同、ts 在容差/窗口内的 non-self 回显；
 * 不合并用户真正连续发送的相同消息（每条乐观记录都保留），也不碰其他用户的消息。
 * @returns {number} 移除的重复回显条数
 */
function dedupeOptimisticEchoes(logs, { windowMs = OPTIMISTIC_ECHO_WINDOW_MS, skewMs = OPTIMISTIC_ECHO_SKEW_MS } = {}) {
    if (!Array.isArray(logs) || logs.length < 2) return 0;
    const index = new Map();
    for (const l of logs) {
        if (!isOptimisticSelfEntry(l)) continue;
        const fromId = l.from && l.from.id ? String(l.from.id).toLowerCase() : '';
        if (!fromId) continue;
        const type = String(l.type || 'message');
        if (type !== 'message' && type !== 'me') continue;
        const ts = Number(l.ts) || 0;
        if (!ts) continue;
        const key = fromId + '\u0000' + type + '\u0000' + String(l.message == null ? '' : l.message);
        let arr = index.get(key);
        if (!arr) { arr = []; index.set(key, arr); }
        arr.push(ts);
    }
    if (!index.size) return 0;
    let removed = 0;
    const out = [];
    for (const l of logs) {
        if (!l) continue;
        if (l.self !== true) {
            const type = String(l.type || 'message');
            if (type === 'message' || type === 'me') {
                const fromId = l.from && l.from.id ? String(l.from.id).toLowerCase() : '';
                const ts = Number(l.ts) || 0;
                const times = fromId ? index.get(fromId + '\u0000' + type + '\u0000' + String(l.message == null ? '' : l.message)) : null;
                if (times && ts && times.some(t => ts >= t - skewMs && ts <= t + windowMs)) {
                    removed++;
                    continue;
                }
            }
        }
        out.push(l);
    }
    if (removed) logs.splice(0, logs.length, ...out);
    return removed;
}

function nowTimeStr() {
    return new Date().toLocaleTimeString('zh-CN', { hour12: false });
}

/** 本地日期键 YYYY-MM-DD（导出 TXT / JSON 的跨天分隔共用） */
function dayKeyOfLog(l) {
    const ts = Number(l && l.ts) || 0;
    if (ts > 0) {
        const d = new Date(ts);
        if (!Number.isNaN(d.getTime())) {
            return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        }
    }
    const raw = String((l && l.date) || '').trim();
    const m = raw.match(/^(\d{4})[\/\-年.](\d{1,2})[\/\-月.](\d{1,2})/);
    return m ? (m[1] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[3]).padStart(2, '0')) : '';
}
function fmtDayKeyCN(key) {
    const m = String(key || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? (m[1] + '年' + Number(m[2]) + '月' + Number(m[3]) + '日') : '';
}

function makeId(prefix = 'acc') {
    return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/** 音乐分享跨账号校准：归一化歌名（用于把「歌名」和「歌名 - 歌手」匹配起来） */
function normMusicName(name) {
    return String(name || '')
        .toLowerCase()
        .replace(/[「」『』“”"']/g, '')
        .replace(/[（(][^）)]*[）)]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/** 房间 np 记录的签名（用于判断同房账号之间是否为同一首歌） */
function npSigOf(np) {
    if (!np || typeof np !== 'object') return '';
    return [np.id, np.name, np.time, np.playURL, np.url, np.duration].join('|');
}
function npTimeOf(np) {
    return np && typeof np === 'object' ? (Number(np.time) || 0) : 0;
}

/** 从 in-room 控制负载（数组/对象）提取房间 ID；仅用于校验重连是否还在原房间 */
function extractInRoomId(data) {
    const pick = (v) => {
        if (v == null) return '';
        if (typeof v === 'string' || typeof v === 'number') return String(v);
        if (Array.isArray(v)) { for (const x of v) { const r = pick(x); if (r) return r; } return ''; }
        if (typeof v === 'object') {
            for (const k of ['roomId', 'room_id', 'room']) {
                if (v[k] !== undefined) { const r = pick(v[k]); if (r) return r; }
            }
            for (const k of ['id', 'rooms']) {
                if (v[k] !== undefined) { const r = pick(v[k]); if (r) return r; }
            }
        }
        return '';
    };
    return pick(data);
}

/** 收藏/播放历史去重键：只按「歌名+歌手」身份（与前端 musicKeyOf 对应；source/id 不再是身份）。 */
function musicEntryKey(song) {
    return librarySongKey(song);
}

function copyIfMissing(src, dst) {
    try {
        if (fs.existsSync(src) && !fs.existsSync(dst)) {
            fs.mkdirSync(path.dirname(dst), { recursive: true });
            fs.copyFileSync(src, dst);
        }
    } catch { }
}

/** 房间键 → 安全的日志文件名（放在 chatlogs/ 下，加 room- 前缀避免与 index.json 冲突） */
function roomLogFileName(key) {
    const raw = String(key || 'room');
    let safe = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'room';
    if (safe !== raw) {
        let h = 0;
        for (let i = 0; i < raw.length; i++) h = ((h << 5) - h + raw.charCodeAt(i)) | 0;
        safe += '-' + Math.abs(h).toString(36);
    }
    return 'room-' + safe + '.json';
}

function normalizeMode(mode) {
    if (mode === 'standby') return 'half';   // 旧版「挂起」迁移为半静默
    return ['online', 'half', 'full', 'offline'].includes(mode) ? mode : '';
}

/** 把聊天记录条目整理成面板/SSE 可用的结构（兼容旧日志：模板本地化、附件 URL、音乐信息） */
function mapLogEntry(l, idx) {
    const ts = Number(l && l.ts) || 0;
    const from = l && l.from ? l.from : null;
    const type = (l && l.type) || 'message';
    const rawMessage = l && l.message !== undefined && l.message !== null ? l.message : null;
    const displayMessage = l ? formatLogMessage(l) : '';
    const entry = {
        key: (l && l.id) || ('log-' + ts + '-' + idx),
        id: (l && l.id) || '',
        ts,
        time: (l && l.time) || '',
        date: (l && l.date) || '',
        content: (l && l.content) || '',
        self: !!(l && l.self),
        type,
        from,
        message: displayMessage,
        rawMessage,
        to: (l && l.to) || '',
        toName: (l && l.toName) || '',
        toUser: (l && l.toUser && typeof l.toUser === 'object') ? l.toUser : null,
        secret: !!(l && l.secret),
        loudness: l ? l.loudness : undefined,
        device: (l && l.device) || (from && from.device) || '',
        url: (l && l.url) || '',
        music: (l && l.music) || null,
        playlist: (l && l.playlist) || null
    };
    return entry;
}

/** 聊天记录里的结构性分隔标记：它们锚定历史/本次进房位置，不参与按时间戳重排 */
function isSyntheticChatLogEntry(l) {
    return !!(l && (l.type === 'self-join' || l.type === 'room-switch'));
}

function chatLogTs(l) { return Number(l && l.ts) || 0; }

/**
 * 把聊天记录按结构标记（换房分隔 / 自己加入房间）分成若干段，每段普通消息按时间升序稳定排序。
 * 用于：① 修复旧版本 rewind 历史被追加在末尾导致的乱序；② 合并新到的历史记录。
 */
function sortChatLogSegments(logs) {
    if (!Array.isArray(logs)) return logs;
    const sortRun = (a, b) => {
        if (b - a < 2) return;
        const run = logs.slice(a, b).sort((x, y) => chatLogTs(x) - chatLogTs(y));
        for (let i = 0; i < run.length; i++) logs[a + i] = run[i];
    };
    let start = 0;
    for (let i = 0; i < logs.length; i++) {
        if (isSyntheticChatLogEntry(logs[i])) { sortRun(start, i); start = i + 1; }
    }
    sortRun(start, logs.length);
    return logs;
}

/**
 * 将新载入的历史记录合并进现有聊天记录：
 * - 移除刚追加到末尾的 newEntries，再按时间插入到当前进房标记（beforeMarkerId）之前的普通消息段；
 * - 不会跨过 self-join / room-switch 分隔标记，不会改动新实时消息和标记本身的相对结构。
 */
function mergeHistoryEntriesIntoChatLogs(logs, newEntries, beforeMarkerId = '') {
    if (!Array.isArray(logs) || !Array.isArray(newEntries) || !newEntries.length) return logs;
    const added = new Set(newEntries);
    const remaining = logs.filter(x => !added.has(x));
    let bound = remaining.length;
    if (beforeMarkerId) {
        const idx = remaining.findIndex(x => x && x.type === 'self-join' && String(x.id || '') === String(beforeMarkerId));
        if (idx >= 0) bound = idx;
    }
    let start = bound;
    while (start > 0 && !isSyntheticChatLogEntry(remaining[start - 1])) start--;
    const merged = remaining.slice(start, bound).concat(newEntries).sort((x, y) => chatLogTs(x) - chatLogTs(y));
    remaining.splice(start, bound - start, ...merged);
    logs.splice(0, logs.length, ...remaining);
    return logs;
}

/**
 * 修复旧版本已落盘的乱序记录（仅内存整理，不改内容）：
 * 1) 每段普通消息按时间戳排序；
 * 2) 旧版补写超时后迟到的历史会被追加在 self-join 之后，将明显早于本次进房标记（>60s）的条目移回标记之前。
 * 3) 反过来，进房状态确认失败后由一次性快照/rewind 补收的历史若被插进旧 self-join 之前，会明显晚于该标记（>60s），
 *    将其移到这个标记之后，交给所在时间段按 ts 排序，避免“已记录却埋进旧日期、最新聊天里看不到”。
 *    保留 60s 容差，避免因本地/服务器时钟小偏差误移正常新消息。
 */
function normalizeChatLogHistoryOrder(logs, toleranceMs = 60000) {
    if (!Array.isArray(logs) || logs.length < 2) return logs;
    sortChatLogSegments(logs);
    for (let pass = 0; pass < 200; pass++) {
        let moved = false;
        for (let i = 0; i < logs.length; i++) {
            if (!logs[i] || logs[i].type !== 'self-join') continue;
            const markerTs = chatLogTs(logs[i]);
            // 标记之前的普通条目不应明显晚于标记时间：这些是恢复进房时误并进旧时间段的新事件。
            let p = i - 1;
            while (p >= 0 && !isSyntheticChatLogEntry(logs[p])) p--;
            const before = logs.slice(p + 1, i);
            const late = before.filter(e => chatLogTs(e) > markerTs + toleranceMs);
            if (late.length) {
                const stayBefore = before.filter(e => chatLogTs(e) <= markerTs + toleranceMs);
                logs.splice(p + 1, i - p, ...stayBefore, logs[i], ...late);
                sortChatLogSegments(logs);
                moved = true;
                break;
            }
            let j = i + 1;
            while (j < logs.length && !isSyntheticChatLogEntry(logs[j])) j++;
            const after = logs.slice(i + 1, j);
            const early = after.filter(e => chatLogTs(e) < markerTs - toleranceMs);
            if (!early.length) continue;
            const stay = after.filter(e => chatLogTs(e) >= markerTs - toleranceMs);
            logs.splice(i, j - i, ...early, logs[i], ...stay);
            sortChatLogSegments(logs);
            moved = true;
            break;
        }
        if (!moved) break;
    }
    return logs;
}

// ============================================================================
// AccountRuntime
// ============================================================================
class AccountRuntime {
    /**
     * @param {object} opts
     * @param {AccountManager} opts.manager
     * @param {object} opts.cfg 账号配置对象（rootConfig.accounts 里的元素引用）
     * @param {object} opts.rootConfig 根配置引用（含 client 全局项）
     * @param {string} opts.dataDir 该账号独立数据目录（绝对路径）
     */
    constructor(opts) {
        this.manager = opts.manager;
        this.cfg = opts.cfg;
        this.rootConfig = opts.rootConfig;
        this.id = this.cfg.id;
        this.type = this.cfg.type === 'chat' ? 'chat' : 'bot';
        this.label = this.cfg.label || this.cfg.account.name || this.id;
        this.dataDir = opts.dataDir;
        ensureDir(this.dataDir);
        // 恢复上次保存的运行模式（config.json 的 mode 字段；旧配置无此字段时默认 online）
        this.mode = normalizeMode(this.cfg.mode) || 'online'; // online（在线）| half（半静默）| full（全静默）| offline（下线）
        this.stopped = false;
        this._loopStarted = false;
        this.unread = 0;

        // ---------- 持久化数据（每账号独立目录） ----------
        this.memory = loadJSON('memory.json', {}, this.dataDir);
        // 聊天记录按房间分文件：data/accounts/<id>/chatlogs/room-<roomKey>.json + index.json
        this.chatDir = path.join(this.dataDir, 'chatlogs');
        ensureDir(this.chatDir);
        this.chatIndexFile = path.join(this.chatDir, 'index.json');
        const rawIndex = loadJSONFile(this.chatIndexFile, null);
        this.chatIndex = rawIndex && typeof rawIndex === 'object' ? rawIndex : { rooms: {} };
        if (!this.chatIndex.rooms || typeof this.chatIndex.rooms !== 'object') this.chatIndex.rooms = {};
        this.roomLogs = new Map();          // roomKey -> 日志数组
        this._knownSelfIds = new Set();     // 本账号用过的 user id（含重登/重进房间前的旧 id），用于识别自己的旧回显
        this.activeRoomKey = '';
        this.activeRoomName = '';
        this._liveRoomKey = '';             // 本次运行中该账号实际待过的房间键（用于判断是否真的换了房间）
        this._chatIndexTimer = null;
        this._loadRoomLogs();
        const extra = loadJSON('extra.json', {}, this.dataDir);
        this.dailyLogs = Array.isArray(extra.dailyLogs) ? extra.dailyLogs : [];
        this.aiDiaries = Array.isArray(extra.aiDiaries) ? extra.aiDiaries : [];
        this.colorBook = new NameColors(path.join(this.dataDir, 'colors.json'));
        // 音乐收藏夹 / 播放历史（每账号独立，持久化）。加载时迁移旧字段：只信任「歌名+歌手」身份，
        // source/id 只作网易/QQ 匹配提示，lastUrl 只作带时效的可播缓存；旧 direct/onHistory 双写记录在此合并。
        const favPath = path.join(this.dataDir, 'music-favorites.json');
        const favRaw = loadJSONFile(favPath, []);
        const favNorm = normalizeMusicLibrary(favRaw).slice(0, 200);
        if (JSON.stringify(favRaw) !== JSON.stringify(favNorm)) {
            try { saveJSONFile(favPath, favNorm); } catch { /* 迁移写回失败不阻止加载规范化后的内存数据 */ }
        }
        this.musicFavorites = favNorm;
        const hisPath = path.join(this.dataDir, 'music-history.json');
        const hisRaw = loadJSONFile(hisPath, []);
        const hisNorm = normalizeMusicLibrary(hisRaw).slice(0, 200);
        if (JSON.stringify(hisRaw) !== JSON.stringify(hisNorm)) {
            try { saveJSONFile(hisPath, hisNorm); } catch { /* 同上 */ }
        }
        this.musicHistory = hisNorm;
        this._lastNpHistoryKey = '';

        // ---------- 兼容轮询字段/连接状态 ----------
        this.pollState = {
            loggedIn: false,
            inRoom: false,
            status: this.mode === 'offline' ? 'red' : 'gray',       // green / yellow / red / gray
            lastPollAt: 0,
            lastError: '',
            failCount: 0,
            roomIdle: false,                // 已确认不在房且不会自动回房：不再发房间请求
            pollIntervalMs: normalizePollIntervalMs((this.rootConfig.client || {}).pollIntervalMs),
            panelPort: (this.rootConfig.client || {}).panelPort || 5151,
            mode: this.mode
        };

        // ---------- 客户端 ----------
        const acc = this.cfg.account || {};
        this.client = new DrrrClient({
            name: acc.name,
            tripcode: acc.tripcode,
            icon: acc.icon,
            language: acc.language,
            device: acc.device,
            log: (line) => this._logLine(line),
            sessionPath: path.join(this.dataDir, 'session.json'),
            // 房主修改房名/简介等成功后：立即更新本账号与同房间的其他账号，并推送面板
            onRoomMetaChanged: (patch) => {
                try {
                    if (this.manager && typeof this.manager.applyRoomMetaChange === 'function') this.manager.applyRoomMetaChange(this, patch);
                    else this._applyRoomMetaPatch(patch);
                } catch { /* 忽略 */ }
            }
        });
        // 复用上次登录会话（登录 PoW 可省掉）；身份不匹配会自动忽略
        try { this.client.restoreSession(); } catch { /* 忽略损坏文件 */ }

        // ---------- 黑名单 / 音乐 / AI 大脑 ----------
        this.banlist = new BanList({
            file: path.join(this.dataDir, 'banlist.json'),
            log: (line) => this._logLine(line)
        });

        // 房间管理动作唯一执行层（updateRoom / kick / ban / unban / handover）
        this.roomActions = new RoomActions({
            client: this.client,
            banlist: this.banlist,
            isWhitelisted: (user) => !!(this.ai && typeof this.ai.isWhitelisted === 'function' && this.ai.isWhitelisted(user)),
            getChatLogs: () => (this.ai && this.ai.chatLogs) || [],
            log: (line) => this._logLine(line),
            requestStateRefresh: () => this.pushState()
        });

        this.music = new MusicManager({
            client: this.client,
            config: this.cfg,
            dataDir: this.dataDir,
            log: (line) => this._logLine(line),
            emit: (event) => { if (event === 'state') this.pushState(); },
            albumStatePath: path.join(this.dataDir, 'album-resume.json'),
            onHistory: (song) => this._recordMusicPlay(song),
            // 点歌确认等待本账号 WebSocket/快照带来的 np 变化，不再轮询 /room?api=json
            waitForNpChange: (beforeSig, timeoutMs) => this._waitForNpChange(beforeSig, timeoutMs)
        });

        this.ai = new AIBrain({
            client: this.client,
            config: this.cfg,
            memory: this.memory,
            chatLogs: [],
            dailyLogs: this.dailyLogs,
            aiDiaries: this.aiDiaries,
            music: this.music,
            banlist: this.banlist,
            dataDir: this.dataDir,
            saveConfig: () => this.manager.saveConfig(),
            requestStateRefresh: () => this.pushState(),
            requestLeave: () => this.nativeLeave(),
            emit: (event, data) => this.emit(event, data),
            roomActions: this.roomActions
        });
        this.music.log = (line) => this.ai.logLine(line);
        this.music._sendMe = (text) => this.ai.sendMeAsBot(text);   // FM 通知走 /me 小字并进消息记录
        this.music._sendAsBot = (text) => this.ai.sendAsBot(text);  // 点歌指令自定义回复走普通消息并遵守轻言轻语
        this.music._onShared = (song) => {
            try {
                const rid = this.colorRoomId();
                if (this.manager && rid) this.manager.rememberMusicShare(rid, song);
            } catch { /* 忽略 */ }
            try { this.pushSelfMusicShare(song); } catch (e) { this._logLine(`记录点歌分享失败：${e.message}`); }
        };
        // 聊天记录按房间落盘 + 索引更新
        this.ai.onChatLogPush = (entry) => this._onChatLogPushed(entry);
        {
            const lastKey = this.chatIndex.lastRoomKey;
            const meta = lastKey && this.chatIndex.rooms[lastKey];
            if (meta && this.roomLogs.has(lastKey)) {
                this.activeRoomKey = lastKey;
                this.activeRoomName = meta.name || lastKey;
                this.ai.setChatLogTarget(this.roomLogs.get(lastKey), 'chatlogs/' + (meta.file || roomLogFileName(lastKey)));
            } else {
                this.ai.setChatLogTarget([], 'chatlogs/room-empty.json');
            }
        }
        this.ai.startSavers();

        // ---------- 实时连接（Socket.IO /conn/） ----------
        this.socketStartedRoomId = null;
        this._socketHistoryLoading = false;   // 本次实时连接是否仍在等待服务端 rewind 历史补发
        this._socketHistoryAdded = 0;         // 本次历史补发累计新增条数（rewind 会分批推送，完成时统一通知面板）
        this._socketHistoryChunks = 0;
        this._histGate = null;                // 进房历史加载门控：历史加载完前缓存新消息，保证「切换提示 → 历史 → 自己加入位置 → 最新消息」顺序
        this._histGateSeq = 0;
        this._currentVisitSelfJoinId = '';    // 本次进房的 self-join 标记 id：迟到的历史应插入到它之前
        this.socketBlocked = false;   // 服务器要求更新客户端时不再重连
        this.forceRejoin = false;     // 被踢/房间消失后，允许提前重进（不等 60s 节流）
        this.socket = new DrrrSocket({
            client: this.client,
            debugPackets: DEBUG_SOCKET,
            log: (line) => this.ai.logLine(line),
            sendConfig: false,
            onTalk: (t) => this.handleSocketTalk(t),
            onRewind: (talks) => this.handleSocketRewind(talks),
            onControl: (kind, data) => this.handleSocketControl(kind, data)
        });
        // 官方音乐 Provider 登录态/RPC：复用当前账号的同一条 Socket，不另开连接。
        this.musicProvider = new MusicProvider({
            socket: this.socket,
            dataDir: this.dataDir,
            log: (line) => this.ai.logLine(line),
            onChange: () => {
                try { this.pushState(); } catch { /* 忽略 */ }
            }
        });
        this.music.provider = this.musicProvider;

        // ---------- 基线与去重 ----------
        this.seenTalkIds = new Set();
        this.seenTalkIdsOrder = [];
        this.needTalkBaseline = true;
        this.joinBaselineTime = 0;
        this._welcomeRoomKey = '';        // 当前打招呼状态所属房间
        this._welcomeStateRoomKey = '';   // 已成功读取过房间状态（含 welcome_message / welcome）的“房间键|身份”
        this._welcomeFetchErrorAt = 0;
        this._welcomeRetryKey = '';       // 读取失败退避所属的“房间键|身份”
        this._welcomeRetryCount = 0;      // 连续失败次数（成功/重新进房/换房/身份变化时清零）
        this._welcomeRetryAt = 0;         // 下次允许重试的时间
        this.roomHtmlFailures = 0;
        this.presence = new PresenceDeduper(20000);
        this.lastUsers = null;
        // 按房间记录每个成员已确认的在场状态（present/absent）：服务器事件通常比成员列表刷新更早，
        // 列表延迟 20~90 秒才移除/加入时，差分不能再报一次同样的进/出；只有真正反向转换才放行。
        this._presenceStates = new Map();
        // 最近见过的房间成员（仅本进程内存）： /roll、被踢等事件的目标若只回传名字，用这里补齐 Tripcode
        this._knownUsers = new Map();
        this._knownUserNames = new Map();
        // /leave 原生命令主动离房后，不自动回房；手动进房/切换模式/重启后恢复
        this._suppressAutoJoin = false;
        this.lastStateSig = '';
        this.lastNpSig = '';
        this.npObservedAt = 0;           // 当前 np 最近一次被快照/音乐事件确认，或由本地心跳续新的时间
        this.npVersion = 0;              // 本运行时的 np 观察版本：换房或 np 签名变化时递增
        this._lastNpRoomId = '';         // 上次成功观察 np 的房间，用于换房/重进后强制发一次新快照
        this._scheduleTimer = null;      // 本地定时任务/黑名单扫描定时器
        this._driveRetryTimer = null;    // 启动/自动回房失败的有限退避重试（非房间轮询）
        this._roomVerifyTimer = null;    // Socket 重连后等待 in-room/rewind-done 的有限宽限定时器
        this._welcomeRetryTimer = null;  // 进房问候/房主设置读取失败后的有限退避重试
        this._roomMetaRev = 0;          // 房间资料（房名/简介/人数等）本地确认版本，用于丢弃并发拿回的旧快照
        this._lastRoomMetaPatch = {};   // 最近一次本地确认/事件带来的房间资料变化

        // ---------- 一次性启动/回房与重连状态（不再有周期房间轮询） ----------
        this.joinAttemptedOnce = false;
        this.lastJoinAttempt = 0;
        this.loginBlockedUntil = 0;
        this._lastConfigWarnAt = 0;
        this._loopPromise = null;
        this._driveInFlight = null;          // 启动/登录/进房/回房的一次性流程（单飞）
        this._drivePending = false;
        this._driveRetryCount = 0;           // 当前失败序列已使用的有限重试次数
        this._snapshotInFlight = null;       // 房间快照单飞：进行中的 Promise
        this._roomConfirmed = false;         // WebSocket/成功快照已确认仍在房；false 时本地心跳不续新
        this._roomStateEpoch = 0;            // 清房/进房/换房时递增，用于丢弃在途旧快照
        this._npWaiters = [];                // 点歌确认等待 np 变化的内存等待者（超时自动清理）
        this._rewindNpCandidate = null;      // rewind 期间收集到的最新音乐，等 rewind-done 再应用
        this._joinInFlight = null;          // 正在进行的进房（含 PoW）Promise，避免重复请求并发解 PoW
        this._joinInFlightRoomId = '';
        this._loginInFlight = null;         // 正在进行的登录（含 PoW）Promise，避免自动登录与手动进房重复解 PoW
        this._roomIdle = false;             // 已确认不在房且没有自动回房路径
        this._everInRoom = false;           // 本运行时是否实际进过房间（区分“一直空房”和“刚变空房”）
        this._roomProbeDone = false;        // 本会话是否已用一次 roomJSON 探明房间状态
    }

    // ---------------- 按房间分文件的聊天记录 ----------------
    _loadRoomLogs() {
        if (!this._knownSelfIds) this._knownSelfIds = new Set();
        const rememberSelfIds = (arr) => {
            if (!Array.isArray(arr)) return;
            for (const l of arr) {
                if (l && l.self && l.from && l.from.id) this._knownSelfIds.add(String(l.from.id).toLowerCase());
            }
        };
        let cleanedAny = false;
        // 旧版单文件 chatlogs.json → 迁移为「旧记录（未分房间）」房间桶（保留原文件作备份）
        const legacyFile = path.join(this.dataDir, 'chatlogs.json');
        if (!this.chatIndex.legacyMigrated && fs.existsSync(legacyFile)) {
            const legacy = loadJSONFile(legacyFile, null);
            if (Array.isArray(legacy) && legacy.length && !this.chatIndex.rooms.legacy) {
                const name = '旧记录（未分房间）';
                try { dedupeOptimisticEchoes(legacy); } catch { /* 旧数据去重失败不影响加载 */ }
                rememberSelfIds(legacy);
                this.chatIndex.rooms.legacy = {
                    key: 'legacy', id: 'legacy', name, file: 'legacy.json',
                    count: legacy.length, updatedAt: Date.now()
                };
                saveJSONFile(path.join(this.chatDir, 'legacy.json'), legacy);
                this.roomLogs.set('legacy', legacy);
            }
            this.chatIndex.legacyMigrated = true;
            this._saveChatIndexNow();
        }
        for (const [key, meta] of Object.entries(this.chatIndex.rooms)) {
            if (!meta || typeof meta !== 'object') continue;
            if (this.roomLogs.has(key)) continue;
            const file = meta.file || roomLogFileName(key);
            const arr = loadJSONFile(path.join(this.chatDir, file), []);
            const list = Array.isArray(arr) ? arr : [];
            if (list.length > 1) {
                try { normalizeChatLogHistoryOrder(list); } catch { /* 旧数据整理失败不影响加载 */ }
                // 修复旧版本已落盘的重复：自己旧会话 id 的服务器回显与本地乐观记录重复时删除回显副本，并写回清理结果
                let removed = 0;
                try { removed = dedupeOptimisticEchoes(list); } catch { /* 去重失败保留原记录 */ }
                if (removed > 0) {
                    try { saveJSONFile(path.join(this.chatDir, file), list); cleanedAny = true; } catch { /* 写回失败仅内存去重 */ }
                }
            }
            rememberSelfIds(list);
            this.roomLogs.set(key, list);
            meta.count = this.roomLogs.get(key).length;
        }
        if (cleanedAny) {
            try { saveJSONFile(this.chatIndexFile, this.chatIndex); } catch { /* 忽略 */ }
        }
    }

    _saveChatIndexNow() {
        if (this.activeRoomKey) {
            const arr = this.roomLogs.get(this.activeRoomKey);
            const meta = this.chatIndex.rooms[this.activeRoomKey];
            if (meta && arr) meta.count = arr.length;
            this.chatIndex.lastRoomKey = this.activeRoomKey;
        }
        saveJSONFile(this.chatIndexFile, this.chatIndex);
    }

    _scheduleSaveChatIndex() {
        if (this._chatIndexTimer) return;
        this._chatIndexTimer = setTimeout(() => {
            this._chatIndexTimer = null;
            this._saveChatIndexNow();
        }, 1500);
        if (this._chatIndexTimer.unref) this._chatIndexTimer.unref();
    }

    _onChatLogPushed(entry) {
        try {
            if (entry && entry.self && entry.from && entry.from.id && this._knownSelfIds) {
                this._knownSelfIds.add(String(entry.from.id).toLowerCase());
            }
        } catch { /* 忽略 */ }
        const key = this.activeRoomKey;
        if (!key) return;
        const meta = this.chatIndex.rooms[key];
        if (!meta) return;
        const arr = this.roomLogs.get(key) || this.ai.chatLogs || [];
        meta.count = arr.length;
        meta.updatedAt = Date.now();
        if (this.activeRoomName) meta.name = this.activeRoomName;
        this.chatIndex.lastRoomKey = key;
        this._scheduleSaveChatIndex();
    }

    /**
     * 这条 non-self 的 message/me 是否是“自己旧会话 user id 的服务器回显”，且本地已有对应的乐观记录？
     * DRRR 重登/重进房间后 user id 可能变化，旧 id 的自己的历史消息会被 normalizeTalk 当成别人；
     * 命中时调用方应静默跳过（聊天记录里已经有本地乐观条目），避免重复显示/重复落盘/误触发 AI。
     */
    _isOptimisticEchoDuplicate(talk, logs) {
        if (!talk || talk.self) return false;
        if (talk.type !== 'message' && talk.type !== 'me') return false;
        const fromId = talk.from && talk.from.id ? String(talk.from.id).toLowerCase() : '';
        if (!fromId) return false;
        if (!this._knownSelfIds) this._knownSelfIds = new Set();
        if (this.client && this.client.profile && this.client.profile.id) {
            this._knownSelfIds.add(String(this.client.profile.id).toLowerCase());
        }
        if (!this._knownSelfIds.has(fromId)) return false;
        if (!Array.isArray(logs) || !logs.length) return false;
        const ts = Number(talk.time) || 0;
        if (!ts) return false;
        const type = String(talk.type || 'message');
        const msg = String(talk.message == null ? '' : talk.message);
        for (let i = logs.length - 1; i >= 0; i--) {
            const l = logs[i];
            if (!isOptimisticSelfEntry(l)) continue;
            if ((l.type || 'message') !== type) continue;
            if (!l.from || String(l.from.id || '').toLowerCase() !== fromId) continue;
            if (String(l.message == null ? '' : l.message) !== msg) continue;
            const lts = Number(l.ts) || 0;
            if (lts && ts >= lts - OPTIMISTIC_ECHO_SKEW_MS && ts <= lts + OPTIMISTIC_ECHO_WINDOW_MS) return true;
        }
        return false;
    }

    _roomBucketKey(room) {
        if (!room) return '';
        const rid = this.colorRoomId(room);
        return rid ? String(rid) : '';
    }

    _ensureRoomBucket(room) {
        const key = this._roomBucketKey(room);
        if (!key) return null;
        let meta = this.chatIndex.rooms[key];
        if (!meta) {
            meta = {
                key, id: key, name: (room && room.name) || key,
                file: roomLogFileName(key), count: 0, updatedAt: Date.now()
            };
            this.chatIndex.rooms[key] = meta;
        } else if (room && room.name && meta.name !== room.name) {
            meta.name = room.name;
            meta.updatedAt = Date.now();
        }
        let arr = this.roomLogs.get(key);
        if (!arr) {
            arr = loadJSONFile(path.join(this.chatDir, meta.file || roomLogFileName(key)), []);
            if (!Array.isArray(arr)) arr = [];
            try { dedupeOptimisticEchoes(arr); } catch { /* 忽略 */ }
            for (const l of arr) {
                if (l && l.self && l.from && l.from.id && this._knownSelfIds) this._knownSelfIds.add(String(l.from.id).toLowerCase());
            }
            this.roomLogs.set(key, arr);
        }
        meta.count = arr.length;
        return { key, arr, meta };
    }

    /**
     * 切换当前活跃房间桶（聊天记录/历史/AI 上下文跟着房间走）。
     * 进房/重进房间时只开启历史门控（保证「历史 → 自己加入了房间 → 最新消息」顺序）；
     * 只有同一账号本次运行中确实从旧房间换到新房间（announce + switched）时，
     * 才写入醒目的「已切换至房间【房间名】」分隔并通知面板显示换房占位。
     * 首次进房、断线重进同一房间、账号之间切换都不写该分隔。
     */
    _activateRoomBucket(room, { announce = false, switched = null } = {}) {
        const bucket = this._ensureRoomBucket(room);
        if (!bucket) return null;
        const { key, arr, meta } = bucket;
        const name = (room && room.name) || meta.name || key;
        meta.name = name;
        this.activeRoomName = name;
        const changed = this.activeRoomKey !== key;
        this.activeRoomKey = key;
        this.chatIndex.lastRoomKey = key;
        if (changed || this.ai.chatLogs !== arr) {
            if (this.ai) this.ai.setChatLogTarget(arr, 'chatlogs/' + (meta.file || roomLogFileName(key)));
        }
        let switchId = '';
        let didSwitch = false;
        if (announce) {
            didSwitch = switched === null ? (!!this._liveRoomKey && this._liveRoomKey !== key) : !!switched;
            if (didSwitch) switchId = this._pushRoomSwitchLog(name);
            // 先开启历史门控：期间的新消息缓存，历史完成后再补写「自己加入了房间」并放出最新消息
            this._beginRoomHistoryGate(room);
            this._liveRoomKey = key;
        }
        this._saveChatIndexNow();
        if (changed || switchId) this.emit('room', { id: meta.id || key, key, name, switchId, switched: didSwitch });
        return bucket;
    }

    _pushRoomSwitchLog(name) {
        if (!this.ai || !name) return '';
        const text = `已切换至房间【${name}】`;
        const arr = this.ai.chatLogs || [];
        const last = arr[arr.length - 1];
        if (last && last.type === 'room-switch' && last.message === text) return String(last.id || '');
        const id = 'room-switch-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
        this.ai.pushChatLog('系统', text, false, {
            id,
            type: 'room-switch',
            from: { name: '系统' },
            ts: Date.now()
        });
        return id;
    }

    /** 进房历史门控：立刻载入 room.talks 基线，缓存历史完成前的新消息，超时兜底完成 */
    _beginRoomHistoryGate(room) {
        if (!room) return null;
        if (this._histGate && this._histGate.timer) { clearTimeout(this._histGate.timer); this._histGate.timer = null; }
        const key = this._roomBucketKey(room) || '';
        this._currentVisitSelfJoinId = '';
        const gate = {
            seq: ++this._histGateSeq,
            key,
            done: false,
            pendingLive: [],
            pendingIds: new Set(),
            selfJoinLogged: false,
            selfJoinId: '',
            timer: null
        };
        this._histGate = gate;
        this.joinBaselineTime = this._newestTalkTime(room);
        this.lastUsers = null;
        this.presence.clear();
        this._reconcilePresenceStates(room, (room && room.users) || []);
        const talks = (room && room.talks) || [];
        const loaded = this._loadRoomHistory(talks, room, { silent: true, baseline: true });
        for (const t of talks) if (t && t.id) this.rememberTalkId(t.id);
        this.needTalkBaseline = false;
        if (loaded) this.ai.logLine(`📥 已进入房间，直接载入房间内已有消息 ${loaded} 条`);
        else if (talks.length) this.ai.logLine(`👀 已建立消息基线（跳过 ${talks.length} 条已有事件，监听启动）`);
        // Socket 已经一进房就启动；正常 rewind-done 会更快结束门控。
        // 网络异常时最多等 2 秒就先显示现有历史/基线，迟到的 rewind 会合并排序后再通知面板刷新。
        gate.timer = setTimeout(() => this._finalizeRoomHistory(gate, 'timeout'), 2000);
        if (gate.timer && typeof gate.timer.unref === 'function') gate.timer.unref();
        return gate;
    }

    /** 补写「自己加入了房间」位置标记（在房间历史之后、最新消息之前）；返回可随 history-done 下发的标记对象 */
    _appendSelfJoinLog() {
        const gate = this._histGate;
        if (gate) {
            if (gate.selfJoinLogged) return null;
            gate.selfJoinLogged = true;
        }
        if (!this.ai) return null;
        const profile = this.client.profile || {};
        const name = String(profile.name || (this.cfg && this.cfg.account && this.cfg.account.name) || '我');
        const ts = Date.now();
        const id = 'self-join-' + ts + '-' + Math.random().toString(36).slice(2, 6);
        const from = {
            id: profile.id || '',
            name,
            icon: profile.icon || '',
            color: profile.color || ''
        };
        const message = `👉 ${name} 加入了房间`;
        this.ai.pushChatLog(name, message, true, {
            id,
            type: 'self-join',
            from,
            ts
        });
        if (gate) gate.selfJoinId = id;
        return { id, type: 'self-join', from, message, self: true, time: ts };
    }

    /** 结束当前进房历史门控：写入自身加入位置、通知面板历史就绪，再按时间顺序放出缓存的新消息 */
    _finalizeRoomHistory(gate, reason) {
        if (!gate || gate.done) return;
        gate.done = true;
        if (gate.timer) { clearTimeout(gate.timer); gate.timer = null; }
        if (gate !== this._histGate) return;
        if (this.mode !== 'online' && this.mode !== 'half') { gate.pendingLive = []; return; }
        const selfJoin = this._appendSelfJoinLog();
        this._currentVisitSelfJoinId = (gate && gate.selfJoinId) || (selfJoin && selfJoin.id) || '';
        this.emit('history-done', { key: gate.key, room: gate.key, reason: reason || '', selfJoin });
        const queued = gate.pendingLive.slice().sort((a, b) => ((Number(a.time) || 0) - (Number(b.time) || 0)));
        gate.pendingLive = [];
        for (const t of queued) {
            if (this.mode !== 'online' && this.mode !== 'half') break;
            this.processTalk(t, this.client.room);
        }
    }

    /** 历史门控是否仍在进行（历史加载完前新消息只缓存、不记录/不推送） */
    _historyGateActive() {
        return !!(this._histGate && !this._histGate.done);
    }

    /** 把新消息放进当前历史门控缓存（按 id 去重） */
    _bufferLiveTalk(t) {
        const gate = this._histGate;
        if (!gate || gate.done || !t) return false;
        if (t.id) {
            if (gate.pendingIds.has(t.id) || this.seenTalkIds.has(t.id)) return true;
            gate.pendingIds.add(t.id);
        }
        gate.pendingLive.push(t);
        return true;
    }

    _bumpUnread() {
        // 正在被任何面板订阅查看的账号不累计未读（其它未查看账号累计角标）
        if (this.manager && this.manager.panel && typeof this.manager.panel.isWatched === 'function'
            && this.manager.panel.isWatched(this.id)) {
            if (this.unread) {
                this.unread = 0;
                this.manager.accountsChanged();
            }
            return;
        }
        this.unread = Math.min(999, (this.unread || 0) + 1);
        if (this.manager) this.manager.accountsChanged();
    }

    listHistoryRooms() {
        const out = [];
        for (const [key, meta] of Object.entries(this.chatIndex.rooms)) {
            if (!meta) continue;
            const arr = this.roomLogs.get(key) || [];
            if (!arr.length) continue;
            out.push({
                key,
                id: meta.id || key,
                name: meta.name || meta.id || key,
                count: arr.length,
                updatedAt: meta.updatedAt || 0
            });
        }
        out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        return out;
    }

    // ---------------- 日志 ----------------
    _logLine(line) {
        if (this.ai) { this.ai.logLine(line); return; }
        const t = nowTimeStr();
        console.log(`[${t}] [${this.label}] ${line}`);
    }

    // ---------------- 事件 / 状态推送 ----------------
    emit(event, data) {
        if (event === 'talk' && data) this._annotateTalk(data);
        if (this.manager) this.manager.broadcast(this.id, event, data);
    }

    pushState() {
        if (this.manager) this.manager.pushState(this.id);
    }

    /** 把房间资料 patch 写入指定 room 对象（只改内存，不推送）；返回是否有字段变化 */
    _applyRoomMetaPatchToRoom(room, patch) {
        if (!room || typeof room !== 'object' || !patch || typeof patch !== 'object') return false;
        let changed = false;
        if (patch.name !== undefined) {
            const v = String(patch.name == null ? '' : patch.name).trim();
            if (v && room.name !== v) { room.name = v; changed = true; }
        }
        if (patch.description !== undefined) {
            const v = String(patch.description == null ? '' : patch.description);
            if (String(room.description == null ? '' : room.description) !== v) { room.description = v; changed = true; }
        }
        if (patch.limit !== undefined && Number.isFinite(Number(patch.limit))) {
            const v = Number(patch.limit);
            if (Number(room.limit) !== v) { room.limit = v; changed = true; }
        }
        if (patch.djMode !== undefined) {
            const v = !!patch.djMode;
            if (room.djMode !== v || room.dj_mode !== v) { room.djMode = v; room.dj_mode = v; changed = true; }
        }
        if (patch.knockLimit !== undefined) {
            const v = !!patch.knockLimit;
            if (room.knockLimit !== v || room.knock_limit !== v || room.knockLimited !== v) {
                room.knockLimit = v; room.knock_limit = v; room.knockLimited = v; changed = true;
            }
        }
        if (patch.musicRoom !== undefined) {
            const v = !!patch.musicRoom;
            if (room.musicRoom !== v) { room.musicRoom = v; changed = true; }
        }
        if (patch.musicFullMode !== undefined) {
            const v = !!patch.musicFullMode;
            if (room.musicFullMode !== v) { room.musicFullMode = v; changed = true; }
        }
        if (patch.theme !== undefined) {
            const v = String(patch.theme == null ? '' : patch.theme);
            if (v && room.theme !== v) { room.theme = v; changed = true; }
        }
        if (patch.historyMarker !== undefined) {
            const v = String(patch.historyMarker == null ? '' : patch.historyMarker);
            if (String(room.history_marker == null ? '' : room.history_marker) !== v) { room.history_marker = v; changed = true; }
        }
        if (patch.policy && typeof patch.policy === 'object') {
            const a = JSON.stringify(room.policy || null);
            const b = JSON.stringify(patch.policy);
            if (a !== b) { room.policy = patch.policy; changed = true; }
        }
        if (patch.host && typeof patch.host === 'object' && patch.host.id) {
            const merged = { ...(room.host || {}), ...patch.host };
            const sig = (h) => h ? [h.id, h.name, h.icon, h.tripcode, h.device, h.room_id || h.roomId || ''].join('|') : '';
            if (sig(room.host) !== sig(merged)) {
                room.host = merged;
                changed = true;
            }
        }
        if (patch.welcomeMessage !== undefined) {
            const v = String(patch.welcomeMessage == null ? '' : patch.welcomeMessage);
            if (String(room.welcomeMessage == null ? '' : room.welcomeMessage) !== v) { room.welcomeMessage = v; changed = true; }
        }
        if (patch.forbiddenKeyword !== undefined) {
            const v = String(patch.forbiddenKeyword == null ? '' : patch.forbiddenKeyword);
            if (String(room.forbiddenKeyword == null ? '' : room.forbiddenKeyword) !== v) { room.forbiddenKeyword = v; changed = true; }
        }
        return changed;
    }

    /**
     * 房间资料本地已确认（房主修改成功）或收到 room-profile/new-description 事件：
     * 立即写回内存并推送 state，面板不必等下一次手动刷新/快照。
     * 同时递增版本号，在途的一次性快照若早于本次修改会被丢弃/重取。
     */
    _applyRoomMetaPatch(patch, opts = {}) {
        const room = (opts && opts.room) || (this.client && this.client.room);
        if (!room || !patch || typeof patch !== 'object' || !Object.keys(patch).length) return false;
        const changed = this._applyRoomMetaPatchToRoom(room, patch);
        this._lastRoomMetaPatch = { ...(this._lastRoomMetaPatch || {}), ...patch };
        this._roomMetaRev = (this._roomMetaRev || 0) + 1;
        if (patch.name !== undefined && this.activeRoomKey && this.activeRoomKey === this.roomKey(room) && this.activeRoomName !== (room.name || '')) {
            try { this._activateRoomBucket(room, { announce: false }); } catch { /* 忽略 */ }
        }
        try { this.pushState(); } catch { /* 忽略 */ }
        return changed;
    }

    /**
     * 应用一次房间 np 观察：快照、实时 music、rewind-done 或加入房间快照共用。
     * np 内容变化才递增 npVersion / 记录历史 / 校准同房账号；同曲的重复事件只是续新 npObservedAt。
     */
    _applyNpObservation(npNow, { source = 'snapshot', at = Date.now() } = {}) {
        const room = this.client && this.client.room;
        if (!room) return { changed: false, roomChanged: false };
        const rid = String(this.colorRoomId(room) || '');
        const sig = npSigOf(npNow);
        const changed = sig !== this.lastNpSig;
        const roomChanged = !this._lastNpRoomId || this._lastNpRoomId !== rid;
        if (changed || roomChanged) {
            this.lastNpSig = sig;
            this._lastNpRoomId = rid;
            this.npVersion = (Number(this.npVersion) || 0) + 1;
            if (changed && npNow && source !== 'local-heartbeat') {
                try { this._recordNpHistory(npNow); } catch { /* 忽略 */ }
            }
            if (changed && this.manager && rid) {
                try { this.manager.syncRoomNp(rid); } catch { /* 忽略 */ }
            }
        }
        if (npNow && typeof npNow === 'object') {
            room.np = npNow;
            if (room.music && typeof room.music === 'object') room.music = npNow;
        } else if (changed) {
            room.np = null;
            if (room.music !== undefined) room.music = null;
        }
        this.npObservedAt = Number(at) || Date.now();
        if (this.music && typeof this.music.observeCurrentNp === 'function') {
            try { this.music.observeCurrentNp(npNow || null, { source, at: this.npObservedAt }); } catch { /* 忽略队列/FM 镜像异常 */ }
        }
        if (changed || roomChanged) {
            try { this.pushState(); } catch { /* 忽略 */ }
        }
        if (this.manager) {
            try { this.manager.publishRoomNp(rid, { force: changed || roomChanged }); } catch { /* 忽略 */ }
            if (changed || roomChanged) {
                try { this.manager.accountsChanged(); } catch { /* 忽略 */ }
            }
        }
        this._resolveNpWaiters(npNow || null);
        return { changed, roomChanged };
    }

    /** 收到 user-profile 增量/全量：只维护成员表与在场状态，不进入聊天/AI/未读链路 */
    _applyUserProfileTalk(raw, room) {
        const r = room || this.client.room;
        if (!r || !raw || typeof raw !== 'object') return false;
        const listOf = (v) => Array.isArray(v) ? v : (v && typeof v === 'object' ? [v] : []);
        const norm = (u) => {
            if (u == null) return null;
            const ref = normalizeUserRef(u);
            if (!ref) return null;
            const out = { ...(typeof u === 'object' ? u : {}), ...ref };
            if (out.room_id !== undefined) out.room_id = String(out.room_id || '');
            return out;
        };
        const has = (k) => Object.prototype.hasOwnProperty.call(raw, k);
        const same = (u, v) => {
            if (!u || !v) return false;
            const uid = String(u.id || '').trim();
            const vid = String(v.id || '').trim();
            if (uid && vid) return uid === vid;
            const un = String(u.name || '').trim().toLowerCase();
            const vn = String(v.name || '').trim().toLowerCase();
            return !!un && un === vn;
        };
        if (!Array.isArray(r.users)) r.users = [];
        let changed = false;
        // all 必须是“存在该字段”时替换（空数组也是明确的清空结果），不能只用 truthy 判断。
        if (has('all')) {
            const rawAll = raw.all;
            if (Array.isArray(rawAll) || (rawAll && Array.isArray(rawAll.users))) {
                const arr = (Array.isArray(rawAll) ? rawAll : rawAll.users).map(norm).filter(Boolean);
                const prevSig = JSON.stringify(r.users.map(u => [u && u.id, u && u.name, u && u.icon, u && u.device]));
                const nextSig = JSON.stringify(arr.map(u => [u.id, u.name, u.icon, u.device]));
                if (prevSig !== nextSig) changed = true;
                r.users = arr;
            }
        }
        const removeList = has('-') ? listOf(raw['-']).map(norm).filter(Boolean) : [];
        for (const target of removeList) {
            const idx = r.users.findIndex(u => same(u, target));
            if (idx >= 0) {
                r.users.splice(idx, 1);
                changed = true;
            }
        }
        const upsert = (rawUser) => {
            const u = norm(rawUser);
            if (!u) return;
            this._rememberUser(u);
            const idx = r.users.findIndex(x => same(x, u));
            if (idx < 0) {
                r.users.push(u);
                changed = true;
            } else {
                const prev = r.users[idx];
                const merged = { ...prev, ...u };
                // 服务器 user-profile:set 为空图标字段时不要抹掉已有资料
                for (const k of ['name', 'icon', 'tripcode', 'device']) {
                    if (!String(u[k] == null ? '' : u[k]).trim() && String(prev[k] == null ? '' : prev[k]).trim()) merged[k] = prev[k];
                }
                const sig = (x) => JSON.stringify([x.id, x.name, x.icon, x.tripcode, x.device, x.room_id || '']);
                if (sig(prev) !== sig(merged)) {
                    r.users[idx] = merged;
                    changed = true;
                }
                if (merged.id) this._rememberUser(merged);
            }
        };
        for (const key of ['+', 'set']) {
            if (!has(key)) continue;
            for (const u of listOf(raw[key])) upsert(u);
        }
        if (changed) {
            r.total = r.users.length;
            for (const u of r.users) {
                if (u && u.id) this._rememberUser(u);
            }
            try { this.pushState(); } catch { /* 忽略 */ }
        }
        return changed;
    }

    /** 记录 rewind 中最新的音乐（按服务器时间）；等 rewind-done 后再一次性应用，避免旧歌回切 */
    _collectRewindNpCandidate(talks) {
        for (const t of (Array.isArray(talks) ? talks : [])) {
            if (!t) continue;
            const np = t.type === 'music' && t.music && typeof t.music === 'object'
                ? t.music
                : (t.type === 'room-profile' ? ((t.profile && t.profile.np) || t.np) : null);
            if (!np || typeof np !== 'object') continue;
            const tm = Number(t.time) || 0;
            if (!this._rewindNpCandidate || tm >= this._rewindNpCandidate.time) {
                this._rewindNpCandidate = { time: tm, music: np };
            }
        }
    }

    /** 重连后确认仍在房：恢复状态灯/本地心跳；不影响 np 内容（内容由 rewind-done 候选或快照更新） */
    _markRoomConfirmed(reason = '') {
        if (!this._isActive() || !this.client || !this.client.room) return;
        if (this._roomVerifyTimer) { clearTimeout(this._roomVerifyTimer); this._roomVerifyTimer = null; }
        if (this._driveRetryTimer) { clearTimeout(this._driveRetryTimer); this._driveRetryTimer = null; }
        this._roomConfirmed = true;
        this._driveRetryCount = 0;
        this.pollState.inRoom = true;
        this.pollState.status = this.mode === 'online' ? 'green' : 'gray';
        if (Number(this.npObservedAt) > 0) this.npObservedAt = Date.now();
        if (reason && DEBUG_SOCKET) this.ai.logLine(`🐞 房间资格已确认（${reason}）`);
    }

    _clearRoomVerifyTimer() {
        if (this._roomVerifyTimer) { clearTimeout(this._roomVerifyTimer); this._roomVerifyTimer = null; }
    }

    /**
     * 重连后等待服务端事件确认；宽限期到期仍没有 in-room/rewind-done，才做一次快照校验。
     * 计时器会被后续 connected/in-room/rewind-done/离房事件覆盖或取消，不形成周期任务。
     */
    _scheduleRoomVerify(reason = 'reconnect', delayMs = SOCKET_ROOM_VERIFY_GRACE_MS) {
        if (this.stopped || !this._isActive() || !this.client || !this.client.room) return;
        this._clearRoomVerifyTimer();
        const wait = Math.max(0, Number(delayMs) || 0);
        this._roomVerifyTimer = setTimeout(() => {
            this._roomVerifyTimer = null;
            if (this.stopped || !this._isActive() || !this.client.room || this._roomConfirmed) return;
            if (!this.socket || !this.socket.connected) return;
            this.refreshRoomSnapshot({ reason: 'reconnect', maxAttempts: 2, retryDelaysMs: ROOM_SNAPSHOT_RETRY_DELAYS_MS })
                .catch(e => { try { this.ai.logLine(`⚠️ 重连后房间校验异常：${(e && e.message) || e}`); } catch { } });
        }, wait);
        if (this._roomVerifyTimer && typeof this._roomVerifyTimer.unref === 'function') this._roomVerifyTimer.unref();
        if (DEBUG_SOCKET) this.ai.logLine(`🐞 重连校验倒计时 ${wait}ms（${reason}）`);
    }

    /** 清掉本地房间状态（不自动决定重进/待机）；一次快照或控制事件确认不在房后使用 */
    _clearLocalRoomState() {
        this._clearRuntimeTimers();
        try { if (this.socket && this.socket.running) this.socket.stop(); } catch { /* 忽略 */ }
        if (this.musicProvider) this.musicProvider.onSocketDisconnected();
        this.socketStartedRoomId = null;
        if (this.client) this.client.room = null;
        this._lastNpRoomId = '';
        this.npObservedAt = 0;
        this._roomConfirmed = false;
        this._rewindNpCandidate = null;
        this._roomStateEpoch++;
        this._resolveNpWaiters(null);
        this.needTalkBaseline = true;
        this.lastUsers = null;
        this.presence.clear();
        if (this.music && typeof this.music.resetRoomQueue === 'function') {
            try { this.music.resetRoomQueue(); } catch { /* 忽略 */ }
        }
        this.pollState.inRoom = false;
        this.lastStateSig = '';
    }

    /**
     * 已确认不在房：能自动回房则触发一次显式重进；否则进入待机。
     * 不再做 60 秒周期复核；重进失败由 requestStart 的有限退避负责。
     */
    _handleRoomAbsent(source = 'snapshot', detail = '') {
        const willRejoin = this._canAutoJoinNow();
        const suffix = detail ? `（${String(detail).slice(0, 120)}）` : '';
        this._clearLocalRoomState();
        this.pollState.status = 'yellow';
        if (source === 'socket') {
            this.ai.logLine(willRejoin ? `🚪 实时连接通知：已离开房间${suffix}，准备重进` : `🚪 实时连接通知：已离开房间${suffix}`);
        } else if (source === 'snapshot') {
            this.ai.logLine(willRejoin ? `🚪 房间快照确认不在房${suffix}，准备重进` : `🚪 房间快照确认不在房${suffix}`);
        }
        if (willRejoin) this.forceRejoin = true;
        this._noteRoomAbsent(source);
        if (willRejoin) this.requestStart('rejoin', { resetRetry: true });
        return !willRejoin;
    }

    /** 从 room-profile / new-description / new-host 原始 talk 提取房间资料变化（兼容 profile 嵌套或平铺字段） */
    _roomMetaPatchFromTalk(raw) {
        if (!raw || typeof raw !== 'object') return null;
        const type = raw.type;
        if (type !== 'room-profile' && type !== 'new-description' && type !== 'new-host') return null;
        const patch = {};
        if (type === 'new-host') {
            // 新版协议把新房主放在 user；旧包/官方文档里也可能在 from，二者兼容。
            const h = (raw.user && typeof raw.user === 'object' && raw.user.id)
                ? raw.user
                : (raw.from && typeof raw.from === 'object' && raw.from.id ? raw.from : null);
            if (!h || !h.id) return null;
            patch.host = {
                id: String(h.id),
                name: String(h.name || ''),
                icon: String(h.icon || ''),
                tripcode: String(h.tripcode || ''),
                device: String(h.device || '')
            };
            return patch;
        }
        if (type === 'new-description') {
            let desc;
            if (raw.description !== undefined) desc = raw.description;
            else if (raw.profile && typeof raw.profile === 'object' && raw.profile.description !== undefined) desc = raw.profile.description;
            else if (raw.room && typeof raw.room === 'object' && raw.room.description !== undefined) desc = raw.room.description;
            if (desc !== undefined) patch.description = String(desc == null ? '' : desc);
            return Object.keys(patch).length ? patch : null;
        }
        const p = raw.profile && typeof raw.profile === 'object' ? { ...raw, ...raw.profile } : raw;
        if (typeof p.name === 'string' && p.name.trim()) patch.name = p.name.trim();
        if (p.description !== undefined) patch.description = String(p.description == null ? '' : p.description);
        if (p.limit !== undefined && Number.isFinite(Number(p.limit))) patch.limit = Number(p.limit);
        // room-profile 每次都是完整资料：缺省的 djMode/knockLimited 就是默认 false。
        const dj = p.djMode !== undefined ? p.djMode : p.dj_mode;
        const kl = p.knockLimited !== undefined ? p.knockLimited : p.knockLimit;
        patch.djMode = !!dj;
        patch.knockLimit = !!kl;
        if (p.musicRoom !== undefined) patch.musicRoom = !!p.musicRoom;
        if (p.musicFullMode !== undefined) patch.musicFullMode = !!p.musicFullMode;
        if (typeof p.theme === 'string' && p.theme) patch.theme = p.theme;
        if (p.history_marker !== undefined) patch.historyMarker = p.history_marker;
        if (p.policy && typeof p.policy === 'object') patch.policy = { ...p.policy };
        if (typeof p.host === 'string' && p.host.trim()) {
            const id = p.host.trim();
            const users = (this.client && this.client.room && this.client.room.users) || [];
            const found = users.find(u => u && String(u.id || '') === id) || this._findKnownUser({ id });
            patch.host = found
                ? { ...found, id }
                : { id, name: '', icon: '', tripcode: '', device: '' };
        } else if (p.host && typeof p.host === 'object' && p.host.id) {
            patch.host = p.host;
        }
        return Object.keys(patch).length ? patch : null;
    }

    /** 房间的真实 DRRR 标识（排除房间名兜底；用于一起看等必须按真实房间隔离的绑定） */
    exactRoomId(room) {
        const r = room !== undefined ? room : this.client.room;
        if (!r) return '';
        const users = r.users || [];
        const anyUserRoom = users.map(u => u && (u.room_id || u.roomId)).find(Boolean);
        return String(r.roomId || r.id || (r.host && (r.host.room_id || r.host.roomId)) || anyUserRoom || '').trim();
    }

    /** 当前真正所在房间的颜色键；不在房间返回 ''（避免把颜色写进 this.id 这种伪房间桶） */
    colorRoomId(room) {
        const r = room !== undefined ? room : this.client.room;
        if (!r) return '';
        return this.exactRoomId(r) || String(r.name || '');
    }

    roomKey(room) {
        return this.colorRoomId(room) || this.id || 'room';
    }

    _annotateTalk(talk) {
        if (!talk || !talk.from) return;
        const from = talk.from;
        if (!from.id && !from.name) return;
        const roomId = this.colorRoomId();
        if (!roomId) return;
        const color = this.colorBook.assign(roomId, from);
        from.color = color;
        talk.color = color;
    }

    /** 自己通过面板点歌成功：回显的 self 音乐消息会被跳过，这里主动记录并推送到面板 */
    pushSelfMusicShare(song) {
        if (!song) return;
        const profile = this.client.profile || {};
        const roomId = this.colorRoomId();
        let color = '';
        if (roomId && (profile.id || profile.name)) {
            try { color = this.colorBook.assign(roomId, profile); } catch { /* 忽略 */ }
        }
        const device = String((this.client && this.client.device) || '').trim();
        const from = {
            id: profile.id || '',
            name: profile.name || (this.cfg.account && this.cfg.account.name) || '',
            icon: profile.icon || (this.cfg.account && this.cfg.account.icon) || '',
            tripcode: profile.tripcode || '',
            device,
            color
        };
        const artist = String(song.artist || '').trim();
        const music = {
            id: song.id != null ? song.id : '',
            name: String(song.name || ''),
            artist,
            artists: artist ? [artist] : [],
            source: song.source || 'netease',
            shareURL: song.shareURL || '',
            duration: Number(song.duration) || 0
        };
        const display = buildDisplayMessage({ type: 'music', from, music })
            || `@${from.name || '我'} 分享了「${music.name}${artist ? ' - ' + artist : ''}」`;
        const now = Date.now();
        const talkId = 'self-music-' + now + '-' + Math.random().toString(36).slice(2, 6);
        this.ai.pushChatLog(from.name || '我', display, true, {
            id: talkId,
            type: 'music',
            from,
            music,
            ts: now,
            device
        });
        this.emit('talk', {
            id: talkId,
            type: 'music',
            message: display,
            rawMessage: '{1} shared {2}',
            from,
            music,
            device,
            self: true,
            time: now
        });
    }

    /**
     * 记录一次播放（来自本账号点歌成功，或房间 np 变化）。
     * 只把 name/artist 当身份；source/id 仅网易/QQ 有效 ID 才存为匹配提示，lastUrl 只存本次确认播放到的地址缓存。
     * 自己点歌成功(_onPlayed)与 np 快照(_recordNpHistory)会先后记录同一首歌；统一键后只保留一条并合并最完整的提示。
     */
    _recordMusicPlay(song) {
        if (!song || typeof song !== 'object') return;
        const now = Date.now();
        const raw = Object.assign({}, song, {
            at: now,
            artist: (song.artist != null && song.artist !== '')
                ? song.artist
                : (song.artists != null ? song.artists : (song.ar != null ? song.ar : song.artist)),
            lastUrl: song._playedUrl || song.lastUrl || song.playURL || song.url || '',
            lastUrlAt: now
        });
        const entry = normalizeLibraryEntry(raw);
        if (!entry) return;
        entry.at = now;
        if (entry.lastUrl) entry.lastUrlAt = now;
        const key = librarySongKey(entry);
        const last = this.musicHistory[0];
        if (last && librarySongKey(last) === key && now - (Number(last.at) || 0) < 120000) {
            last.at = now;
            mergeLibraryEntry(last, entry);
            saveJSONFile(path.join(this.dataDir, 'music-history.json'), this.musicHistory);
            this.pushState();
            return;
        }
        this.musicHistory.unshift(entry);
        if (this.musicHistory.length > 200) this.musicHistory.length = 200;
        saveJSONFile(path.join(this.dataDir, 'music-history.json'), this.musicHistory);
        this.pushState();
    }

    /** 房间 np 变化时记录（别人点的歌也能进历史）；np 形状（info.artists / 「歌名 - 歌手」/ source / id）统一交给归一化。 */
    _recordNpHistory(np) {
        if (!np || typeof np !== 'object') return;
        this._recordMusicPlay(np);
    }

    addMusicFavorite(song) {
        if (!song || typeof song !== 'object') return { ok: false, error: '歌曲信息为空' };
        const now = Date.now();
        const entry = normalizeLibraryEntry(Object.assign({}, song, { at: now }));
        if (!entry) return { ok: false, error: '歌曲信息为空' };
        entry.at = now;
        const key = musicEntryKey(entry);
        const hit = this.musicFavorites.findIndex(x => musicEntryKey(x) === key);
        if (hit >= 0) this.musicFavorites.splice(hit, 1);
        else this.musicFavorites.unshift(entry);
        if (this.musicFavorites.length > 200) this.musicFavorites.length = 200;
        saveJSONFile(path.join(this.dataDir, 'music-favorites.json'), this.musicFavorites);
        this.pushState();
        return { ok: true, added: hit < 0, favorites: this.musicFavorites };
    }

    removeMusicFavorite(song) {
        const entry = normalizeLibraryEntry(song);
        const key = entry ? musicEntryKey(entry) : '';
        const before = this.musicFavorites.length;
        this.musicFavorites = key ? this.musicFavorites.filter(x => musicEntryKey(x) !== key) : this.musicFavorites;
        if (this.musicFavorites.length !== before) {
            saveJSONFile(path.join(this.dataDir, 'music-favorites.json'), this.musicFavorites);
            this.pushState();
        }
        return { ok: true, favorites: this.musicFavorites };
    }

    /**
     * 收藏/历史行点播：交给 MusicManager 先试旧链接缓存、再按 ID/歌名+歌手重新找源，
     * 成功后把实际匹配到的 canonical 歌名/歌手、网易/QQ 提示与本次可播地址写回同键条目（收藏和历史都更新）；
     * 若旧链接被证实失效/缓存过期且最终重播失败，只移除 lastUrl 缓存，保留歌名/歌手与 ID 提示。
     */
    async replayMusic(song) {
        const entry = normalizeLibraryEntry(song);
        if (!entry) return { ok: false, error: '缺少歌曲信息' };
        const r = await this.music.replayLibrarySong(entry);
        const key = librarySongKey(entry);
        const now = Date.now();
        let changed = false;
        const apply = (arr) => {
            for (const it of arr) {
                if (librarySongKey(it) !== key) continue;
                if (r && r.ok) {
                    const before = JSON.stringify(it);
                    const title = String(r.title || '').trim();
                    const artist = String(r.artist || '').trim();
                    if (title) it.name = title;
                    if (artist) it.artist = artist;
                    if ((r.source === 'netease' || r.source === 'qqmusic') && r.id) {
                        it.source = r.source;
                        it.id = String(r.id);
                    }
                    if (r.playedUrl) {
                        it.lastUrl = r.playedUrl;
                        it.lastUrlAt = now;
                    }
                    if (JSON.stringify(it) !== before) changed = true;
                } else if (r && (r.cacheDead || r.cacheStale)) {
                    if (it.lastUrl || it.lastUrlAt) {
                        delete it.lastUrl;
                        delete it.lastUrlAt;
                        changed = true;
                    }
                }
            }
        };
        apply(this.musicFavorites);
        apply(this.musicHistory);
        // 重播成功时 _onPlayed 可能已按 canonical 歌名写了一条新历史，这里归一化去重并保留最完整提示。
        if (changed || (r && r.ok)) {
            const nf = normalizeMusicLibrary(this.musicFavorites);
            const nh = normalizeMusicLibrary(this.musicHistory);
            if (JSON.stringify(nf) !== JSON.stringify(this.musicFavorites)) { this.musicFavorites = nf; changed = true; }
            if (JSON.stringify(nh) !== JSON.stringify(this.musicHistory)) { this.musicHistory = nh; changed = true; }
        }
        if (changed || (r && r.ok)) {
            try { saveJSONFile(path.join(this.dataDir, 'music-favorites.json'), this.musicFavorites); } catch { /* 忽略单次保存失败 */ }
            try { saveJSONFile(path.join(this.dataDir, 'music-history.json'), this.musicHistory); } catch { /* 同上 */ }
            try { this.pushState(); } catch { /* 忽略 */ }
        }
        return r;
    }

    /**
     * 旧网易 np 历史迁移时可能拿不到歌手（旧数据只有网易 ID 没存 info.artists）。
     * 按 source/id 批量查询一次网易详情补全 name/artist 并写回；失败静默，不影响重播（仍可直接按 ID 解析）。
     * loader 默认用 fetchSongDetails（批量 /song/detail），测试可注入假实现，不联网。
     */
    async hydrateLibraryArtists(loader = fetchSongDetails) {
        const ids = [];
        for (const arr of [this.musicFavorites, this.musicHistory]) {
            for (const e of arr) {
                if (!e.artist && e.source === 'netease' && e.id) ids.push(String(e.id));
            }
        }
        const uniq = [...new Set(ids)];
        if (!uniq.length) return 0;
        let details;
        try { details = await loader(uniq); } catch { return 0; }
        if (!details || typeof details.get !== 'function') return 0;
        let changed = 0;
        for (const arr of [this.musicFavorites, this.musicHistory]) {
            for (const e of arr) {
                if (e.artist || e.source !== 'netease' || !e.id) continue;
                const d = details.get(String(e.id));
                if (!d) continue;
                const artist = libraryArtistText(d.ar || d.artists || '');
                const name = String(d.name || '').trim();
                if (!artist) continue;
                if (name) e.name = name;
                e.artist = artist;
                changed++;
            }
        }
        if (changed) {
            this.musicFavorites = normalizeMusicLibrary(this.musicFavorites);
            this.musicHistory = normalizeMusicLibrary(this.musicHistory);
            try { saveJSONFile(path.join(this.dataDir, 'music-favorites.json'), this.musicFavorites); } catch { /* 忽略 */ }
            try { saveJSONFile(path.join(this.dataDir, 'music-history.json'), this.musicHistory); } catch { /* 忽略 */ }
            try { this.pushState(); } catch { /* 忽略 */ }
        }
        return changed;
    }

    toTalk(t) {
        return normalizeTalk(t, this.client.profile && this.client.profile.id);
    }

    // ---------------- 模式切换 ----------------
    /**
     * 四态：
     *   online  在线：事件驱动房间状态 + 一次性快照 + 实时连接 + AI + 记录 + 音乐/指令
     *   half    半静默：保活且能收发消息、记录并推送到面板；不触发 AI / 音乐 / 指令
     *   full    全静默：停止实时连接与收发、不收发消息；不主动退房，等被挤出或踢出
     *   offline 下线：停止保活，离开房间
     */
    setMode(mode) {
        const m = normalizeMode(mode);
        if (!m) return { ok: false, error: '未知模式' };
        mode = m;
        if (this.mode === mode) return { ok: true, mode };
        const prev = this.mode;
        this.mode = mode;
        this.pollState.mode = mode;
        if (mode === 'offline') {
            this._goOffline();
        } else if (mode === 'full') {
            this._goFull();
        } else {
            // online / half
            const label = mode === 'half' ? personal.HALF_MODE_LOG_LABEL : '在线：恢复实时连接、AI 回复、音乐与记录';
            this.ai.logLine(mode === 'half' ? `🔵 已切换为${label}` : `▶️ 已切换为${label}`);
            if (prev !== 'online' && prev !== 'half') {
                this._roomIdle = false;
                this.pollState.roomIdle = false;
                this._roomProbeDone = false;
                this._lastRoomCheckAt = 0;
                this.needTalkBaseline = true;
                this.joinBaselineTime = this._newestTalkTime(this.client.room);
                this.lastUsers = null;
                this.presence.clear();
                if (prev === 'offline') this.lastJoinAttempt = 0;
                // 从下线/全静默重新上线：恢复自动进房（之前的 /leave 抑制只针对本次主动离房）
                this._suppressAutoJoin = false;
                if (!this.client.room) this.lastJoinAttempt = 0;
                this.pollState.failCount = 0;
                this.pollState.lastError = '';
                if (this.client.room) this.pollState.status = mode === 'online' ? 'green' : 'gray';
            } else if (prev !== mode) {
                // online ↔ half：继续收发，仅切换 AI / 指令处理
                this.pollState.status = this._roomIdle ? 'yellow' : (mode === 'online' ? 'green' : 'gray');
                if (this.client.room && mode === 'online' && !this.socket.running && !this.socketBlocked) this.ensureSocket(this.client.room);
            }
        }
        // 持久化运行模式：重启后恢复为切换前的状态（半静默保持半静默、全静默保持全静默、下线保持下线）
        if (this.cfg) {
            this.cfg.mode = mode;
            if (this.manager && typeof this.manager.saveConfig === 'function') this.manager.saveConfig();
        }
        if (mode === 'online' || mode === 'half') {
            if (prev === 'offline' || prev === 'full' || !this.client.room) {
                this.requestStart('mode-change', { resetRetry: true });
            } else if (mode === 'online' && !this.socket.running && !this.socketBlocked) {
                this.ensureSocket(this.client.room);
            }
        }
        this.pushState();
        return { ok: true, mode };
    }

    /** 全静默：停止收发与实时连接，但不主动退房（留在房间里，等被挤出或踢出） */
    _goFull() {
        this._clearRuntimeTimers();
        this._roomConfirmed = false;
        this._resolveNpWaiters(null);
        try { this.socket.stop(); } catch { }
        this.socketStartedRoomId = null;
        this.pollState.status = 'gray';
        this.pollState.lastError = '';
        this.needTalkBaseline = true;
        this.lastUsers = null;
        this.presence.clear();
        this.ai.logLine('🟣 已切换为全静默：停止实时连接与收发（不主动退房，等被挤出或踢出）');
    }

    _goOffline() {
        this._clearRuntimeTimers();
        this._roomConfirmed = false;
        this._roomStateEpoch++;
        this._resolveNpWaiters(null);
        try { this.socket.stop(); } catch { }
        this.socketStartedRoomId = null;
        const c = this.client;
        // 尽力离开房间并停止保活（不阻塞面板响应）
        if (c.profile && c.sessionValid && c.currentRoom) {
            c.leaveRoom().then(() => {
                if (this.mode === 'offline') this.pushState();
            }).catch(() => { });
        }
        c.room = null;
        this._roomIdle = false;
        this.pollState.roomIdle = false;
        this.pollState.inRoom = false;
        this.pollState.status = 'red';
        this.pollState.lastError = '';
        this.needTalkBaseline = true;
        this.lastUsers = null;
        this.presence.clear();
        this.ai.logLine('⏹️ 已下线：停止保活');
    }

    _newestTalkTime(room) {
        let newest = 0;
        for (const t of ((room && room.talks) || [])) {
            const n = Number(t.time) || 0;
            if (n > newest) newest = n;
        }
        return newest;
    }

    /** 一次性运行定时器的统一清理（不触碰本地定时任务/音乐库补全计时器） */
    _clearRuntimeTimers() {
        if (this._driveRetryTimer) { clearTimeout(this._driveRetryTimer); this._driveRetryTimer = null; }
        if (this._roomVerifyTimer) { clearTimeout(this._roomVerifyTimer); this._roomVerifyTimer = null; }
        if (this._welcomeRetryTimer) { clearTimeout(this._welcomeRetryTimer); this._welcomeRetryTimer = null; }
    }

    /**
     * 等待 np 签名变化（点歌确认用，纯内存，不访问网络）。
     * 若当前缓存已经与 beforeSig 不同立即返回；超时返回 null。
     */
    _waitForNpChange(beforeSig, timeoutMs) {
        // 调用方（MusicManager._confirmPlay）在注册前已检查过当前缓存；这里只等待“下一次观察”，
        // 不比较签名格式（音乐模块的 _npSig 与账号模块的 npSigOf 字段顺序不同，不能混用）。
        return new Promise(resolve => {
            const waiter = { beforeSig: String(beforeSig || ''), resolve, timer: null };
            waiter.timer = setTimeout(() => {
                const i = this._npWaiters.indexOf(waiter);
                if (i >= 0) this._npWaiters.splice(i, 1);
                resolve(null);
            }, Math.max(1, Number(timeoutMs) || 1));
            this._npWaiters.push(waiter);
        });
    }

    _resolveNpWaiters(np) {
        if (!this._npWaiters || !this._npWaiters.length) return;
        const list = this._npWaiters.splice(0);
        for (const w of list) {
            if (w.timer) clearTimeout(w.timer);
            try { w.resolve(np || null); } catch { /* 忽略 */ }
        }
    }

    /**
     * 本地 np 新鲜度心跳：只在账号仍在房、Socket 在线且房间已确认时推进 npObservedAt。
     * 它不访问 DRRR，也不改 np/npVersion；断线或待确认期间自动停更，前端 30 秒后会判 stale。
     */
    _refreshLocalNpFreshness(now = Date.now()) {
        if (!this._isActive() || !this.client || !this.client.room) return false;
        if (!this.socket || !this.socket.connected || !this._roomConfirmed) return false;
        if (!(Number(this.npObservedAt) > 0)) return false;
        this.npObservedAt = now;
        return true;
    }

    _scheduleDriveRetry(reason, delayMs) {
        if (this.stopped || !this._isActive() || this._roomIdle) return false;
        if (this._driveRetryTimer) return true;
        if (this._driveRetryCount >= RUNTIME_DRIVE_RETRY_MAX) {
            this.ai.logLine(`⏸ ${reason || '自动恢复'}重试 ${RUNTIME_DRIVE_RETRY_MAX} 次仍失败；停止自动重试，等待手动重登/配置变更或连接事件`);
            return false;
        }
        const attempt = this._driveRetryCount++;
        const fallback = Math.min(RUNTIME_DRIVE_RETRY_MAX_MS, RUNTIME_DRIVE_RETRY_BASE_MS * Math.pow(2, attempt));
        const wait = Math.max(1000, Number(delayMs) || fallback);
        this.ai.logLine(`⏱ ${reason || '自动恢复'}失败，${Math.round(wait / 1000)} 秒后重试一次（${attempt + 1}/${RUNTIME_DRIVE_RETRY_MAX}）`);
        this._driveRetryTimer = setTimeout(() => {
            this._driveRetryTimer = null;
            this.requestStart('retry', { resetRetry: false });
        }, wait);
        if (this._driveRetryTimer && typeof this._driveRetryTimer.unref === 'function') this._driveRetryTimer.unref();
        return true;
    }

    /** 自动回房节流剩余时间；没有可用自动回房路径时返回 null */
    _autoJoinRetryDelayMs() {
        if (!this._canAutoJoinNow()) return null;
        const gap = this.forceRejoin ? 5000 : 60000;
        const elapsed = Date.now() - (this.lastJoinAttempt || 0);
        return Math.max(1000, gap - elapsed);
    }

    /** 本地定时检查：定时播报/日结/日记/黑名单兜底扫描，不依赖房间请求是否成功 */
    _checkScheduledTasks() {
        if (this.stopped || this.mode !== 'online' || !this.client || !this.client.room || !this.ai) return;
        const run = (label, fn) => {
            try { fn(); } catch (e) {
                try { this.ai.logLine(`❌ ${label}异常：${(e && e.message) || e}`); } catch { }
            }
        };
        run('定时播报', () => this.ai.checkHourlyBroadcast());
        run('黑名单扫描', () => this.ai.enforceBanlist(this.client.room));
        if (this.type === 'bot') {
            run('日结检查', () => this.ai.checkDailySummary());
            run('日记检查', () => this.ai.checkMissingDiariesIfDue());
        }
    }

    _startScheduleTicker() {
        if (this._scheduleTimer || this.stopped) return;
        this._scheduleTimer = setInterval(() => this._checkScheduledTasks(), SCHEDULE_CHECK_INTERVAL_MS);
        if (this._scheduleTimer && typeof this._scheduleTimer.unref === 'function') this._scheduleTimer.unref();
    }

    _stopScheduleTicker() {
        if (this._scheduleTimer) {
            clearInterval(this._scheduleTimer);
            this._scheduleTimer = null;
        }
    }

    /** 兼容旧设置/API：只保存配置值，不再驱动任何周期房间请求 */
    setPollIntervalMs(ms) {
        const next = normalizePollIntervalMs(ms);
        this.pollState.pollIntervalMs = next;
        return next;
    }

    /** 是否是可单独冷却的房间 429（不把网络超时、HTML 错误页和其他 HTTP 状态混进来） */
    _is429Error(e) {
        if (!e) return false;
        const status = Number(e.status || ((String(e.message || '').match(/HTTP\s+(\d{3})/i) || [])[1]));
        return status === 429 && (e.code === 'ROOM_HTTP' || e.code === 'ROOM_STATE_HTTP' || /(^|\s)room(?:\s+state)?\s+HTTP\s+429\b/i.test(String(e.message || '')));
    }

    /** 一次合法快照（即使返回不在房）即为成功：清失败计数 */
    _noteSnapshotSuccess() {
        this.pollState.failCount = 0;
        this.pollState.lastError = '';
        this.roomHtmlFailures = 0;
    }

    /** 当前配置/状态是否仍会自动回房（与 _ensureInRoom 的 shouldAttempt 条件一致） */
    _canAutoJoinNow() {
        if (this._suppressAutoJoin) return false;
        const roomCfg = (this.cfg && this.cfg.room) || {};
        const hasTarget = !!(roomCfg.id || roomCfg.name || roomCfg.autoJoinFirstRoom);
        return hasTarget && (!this.joinAttemptedOnce || roomCfg.autoRejoin !== false);
    }

    /** 确认不在房且不会自动回房：停止实时连接，保留登录态，等待手动进房/配置变更 */
    _enterRoomIdle(reason = '') {
        const wasIdle = this._roomIdle;
        this._clearRuntimeTimers();
        this._roomConfirmed = false;
        this._roomStateEpoch++;
        this.npObservedAt = 0;
        this._resolveNpWaiters(null);
        this._roomIdle = true;
        this.pollState.roomIdle = true;
        this.pollState.inRoom = false;
        this.pollState.status = 'yellow';
        this.pollState.lastError = '';
        try { if (this.socket && this.socket.running) this.socket.stop(); } catch { }
        this.socketStartedRoomId = null;
        if (!wasIdle) {
            this.ai.logLine(`💤 不在房间且不会自动进房，保持待机${reason ? '（' + reason + '）' : ''}；手动进房或配置目标房间后恢复`);
            try { this.pushState(); } catch { }
        }
        return true;
    }

    /** 目标房间/自动回房配置重新可用时退出待机（手动进房经 _afterEnterRoom 直接恢复，无需此日志） */
    _resumeRoomIdle(reason = '') {
        if (!this._roomIdle) return false;
        this._roomIdle = false;
        this.pollState.roomIdle = false;
        this._driveRetryCount = 0;
        // 待机期间不发任何请求，旧会话可能已在服务端过期；退出待机且不在房时强制重新登录
        if (!this.client.currentRoom && this.client.sessionValid) this.client.sessionValid = false;
        this.ai.logLine(`▶️ 恢复房间活动${reason ? '（' + reason + '）' : ''}`);
        return true;
    }

    /**
     * 统一处理“已确认当前不在房”。一次性快照或 Socket 控制事件就是权威结论，不再做 60 秒周期复核。
     * @returns {boolean} 是否已进入待机
     */
    _noteRoomAbsent(source = 'snapshot') {
        if (this._canAutoJoinNow()) {
            return false;
        }
        const reason = source === 'socket' ? '实时连接通知已离房'
            : source === 'leave' ? '主动离房'
            : source === 'probe' ? '房间状态探测为空'
            : source === 'session' ? '登录会话失效'
            : '房间状态为空';
        return this._enterRoomIdle(reason);
    }

    // ---------------- 启动 / 停止 ----------------
    start() {
        if (this._loopStarted || this.stopped) return;
        this._loopStarted = true;
        this._startScheduleTicker();
        // 旧版 np 历史可能只有网易 ID 没歌手：启动后闲时按 ID 批量补全一次（失败静默，不阻塞主循环）。
        if (!this._libraryHydrationStarted) {
            const need = [...this.musicFavorites, ...this.musicHistory].some(e => !e.artist && e.source === 'netease' && e.id);
            if (need) {
                this._libraryHydrationStarted = true;
                this._libraryHydrationTimer = setTimeout(() => {
                    this._libraryHydrationTimer = null;
                    this.hydrateLibraryArtists().catch(() => { });
                }, 1500);
                if (this._libraryHydrationTimer.unref) this._libraryHydrationTimer.unref();
            }
        }
        if (this.manager && typeof this.manager.startNpHeartbeat === 'function') this.manager.startNpHeartbeat();
        this._loopPromise = this.requestStart('start', { resetRetry: true }).catch(e => {
            this._logLine(`❌ 账号启动流程异常：${e && e.message || e}`);
        });
    }

    stop() {
        this.stopped = true;
        this._roomConfirmed = false;
        this._stopScheduleTicker();
        this._clearRuntimeTimers();
        this._resolveNpWaiters(null);
        if (this._libraryHydrationTimer) { clearTimeout(this._libraryHydrationTimer); this._libraryHydrationTimer = null; }
        try { this.socket.stop(); } catch { }
        if (this.musicProvider) this.musicProvider.onSocketDisconnected();
        try { this.client.saveSession(true); } catch { }
        try { this.ai.stopSavers(); } catch { }
        try { this.colorBook.flush(); } catch { }
    }

    destroy() { this.stop(); }

    /**
     * 重新登录并进房：清掉会话/房间状态、停掉 Socket，然后走一次性启动流程。
     * 不启动周期循环；失败由 requestStart 的有限退避重试处理。
     */
    requestRelogin(reason = '') {
        if (reason) this.ai.logLine(reason);
        this._clearRuntimeTimers();
        this._roomConfirmed = false;
        this._roomStateEpoch++;
        this.npObservedAt = 0;
        this._resolveNpWaiters(null);
        try { if (this.socket && this.socket.running) this.socket.stop(); } catch { }
        if (this.musicProvider) this.musicProvider.onSocketDisconnected();
        this.socketStartedRoomId = null;
        this.client.room = null;
        this._lastNpRoomId = '';
        this.client.sessionValid = false;
        this.joinAttemptedOnce = false;
        this.lastJoinAttempt = 0;
        this._suppressAutoJoin = false;
        this._roomProbeDone = false;
        this._lastRoomCheckAt = 0;
        this.needTalkBaseline = true;
        this.lastUsers = null;
        this.presence.clear();
        return this.requestStart('relogin', { resetRetry: true });
    }

    /**
     * 显式启动/同步入口（start、模式恢复、手动重登、配置保存、控制事件后的重进）。
     * 一次性完成登录→进房→首次快照，流程本身单飞；失败仅安排有限退避重试。
     */
    requestStart(reason = 'manual', opts = {}) {
        if (this.stopped || !this._isActive()) return Promise.resolve({ ok: false, code: 'NOT_ACTIVE' });
        if (opts && opts.resetRetry) {
            this._driveRetryCount = 0;
            if (this._driveRetryTimer) { clearTimeout(this._driveRetryTimer); this._driveRetryTimer = null; }
        }
        if (this._driveInFlight) {
            this._drivePending = true;
            return this._driveInFlight;
        }
        const p = (async () => {
            try {
                let result = null;
                do {
                    this._drivePending = false;
                    result = await this._driveOnce(reason);
                } while (this._drivePending && !this.stopped && this._isActive());
                return result;
            } catch (e) {
                const msg = String((e && e.message) || e);
                try { this.ai.logLine(`❌ 账号启动/同步流程异常：${msg}`); } catch { /* 忽略 */ }
                if (this._isActive() && !this._roomIdle) this._scheduleDriveRetry('流程异常', undefined);
                return { ok: false, code: 'DRIVE_ERROR', error: msg };
            }
        })();
        this._driveInFlight = p;
        p.finally(() => { if (this._driveInFlight === p) this._driveInFlight = null; }).catch(() => { });
        return p;
    }

    async _driveOnce(reason = 'manual') {
        if (this.stopped || !this._isActive()) return { ok: false, code: 'NOT_ACTIVE' };
        if (this._roomIdle && !this.client.currentRoom && !this._canAutoJoinNow()) return { ok: true, idle: true };
        if (this._roomIdle) this._resumeRoomIdle(this.client.currentRoom ? '已在房间' : '检测到可用的自动回房目标');
        // 1) 登录
        if (!this.client.profile || !this.client.sessionValid) {
            const accName = String((this.cfg.account || {}).name || '').trim();
            const canLogin = !!accName && accName.length <= 10;
            const ok = await this._ensureLoggedIn();
            if (!ok) {
                if (this._isActive() && canLogin) {
                    const wait = Math.max(1000, (this.loginBlockedUntil || 0) - Date.now());
                    this._scheduleDriveRetry('登录', wait || undefined);
                }
                return { ok: false, stage: 'login' };
            }
        }
        if (!this._isActive()) return { ok: false, code: 'NOT_ACTIVE' };
        // 2) 已在房则用一次性快照校准；不在房才走一次进房流程（含必要的会话房间探测）
        let entered = false;
        if (!this.client.room) {
            entered = await this._ensureInRoom();
            if (!entered) {
                if (this.client.room) return { ok: true, stage: 'snapshot' };
                if (this._isActive() && this._joinInFlight) return { ok: true, stage: 'join-in-flight' };
                if (this._isActive() && !this._roomIdle && this._canAutoJoinNow()) {
                    const delay = this._autoJoinRetryDelayMs();
                    if (delay != null) this._scheduleDriveRetry('自动回房', delay);
                }
                return { ok: false, stage: 'room' };
            }
        }
        if (!this._isActive()) return { ok: false, code: 'NOT_ACTIVE' };
        if (!this.client.room) {
            if (this._isActive() && !this._roomIdle && this._canAutoJoinNow()) {
                const delay = this._autoJoinRetryDelayMs();
                if (delay != null) this._scheduleDriveRetry('进房确认', delay);
            }
            return { ok: false, stage: 'room' };
        }
        // 3) 已在房（例如模式恢复/手动重登前残留的房间）做一次显式校准；
        //    刚由 join 进入的房间已由 _afterEnterRoom / 确认快照处理过，不重复请求。
        if (this.client.room && !entered) {
            const r = await this.refreshRoomSnapshot({ reason, maxAttempts: 2, retryDelaysMs: ROOM_SNAPSHOT_RETRY_DELAYS_MS });
            if (!r || !r.ok) {
                if (this._isActive() && !this._roomIdle && this.client.room) {
                    this._scheduleDriveRetry('房间快照', undefined);
                }
                return { ok: false, stage: 'snapshot', error: r && r.error };
            }
        }
        if (!this.client.room) return { ok: false, stage: 'room' };
        this._driveRetryCount = 0;
        return { ok: true, inRoom: true };
    }

    // ---------------- 进房 / 离房 ----------------
    async findRoomIdByName(name) {
        const lounge = await this.client.loungeJSON(true);
        const rooms = lounge.rooms || [];
        const hit = rooms.find(r => r.name && r.name.includes(name));
        return hit ? hit.roomId : null;
    }

    _afterEnterRoom() {
        if (this.socket.running) { this.socket.stop(); this.socketStartedRoomId = null; }
        if (this._roomVerifyTimer) { clearTimeout(this._roomVerifyTimer); this._roomVerifyTimer = null; }
        this._rewindNpCandidate = null;
        this._roomIdle = false;
        this.pollState.roomIdle = false;
        this._roomStateEpoch++;
        this._roomConfirmed = !!this.client.room;
        this._driveRetryCount = 0;
        this._everInRoom = true;
        this._roomProbeDone = true;
        this._suppressAutoJoin = false;
        this.needTalkBaseline = true;
        this.joinBaselineTime = this._newestTalkTime(this.client.room);
        this.lastUsers = null;
        this.presence.clear();
        if (this.music && typeof this.music.resetRoomQueue === 'function') {
            try { this.music.resetRoomQueue(); } catch { /* 忽略 */ }
        }
        this.forceRejoin = false;
        this.roomHtmlFailures = 0;
        this._alignWelcomeRoom(this.client.room);
        this._welcomeStateRoomKey = '';   // 每次真正进房都重新读取一次房间状态
        this._resetWelcomeRetry();        // 重新进房立即读取一次，不继承上次失败的退避
        this.pollState.inRoom = !!this.client.room;
        this.pollState.lastError = '';
        if (this.client.room) this.pollState.status = this.mode === 'online' ? 'green' : 'gray';
        this.ai._lastReconnectTs = Date.now();
        this.ai.resetInterjectActivity();
        this.lastStateSig = '';
        // 切换/进入房间：聊天记录按房间分文件；仅同一账号从旧房间换到新房间时写入换房分隔
        if (this.client.room) this._activateRoomBucket(this.client.room, { announce: true });
        // 进房快照本身就是一次有效的 np 观察（即使当前无音乐）；直接应用，不等待任何周期任务。
        if (this.client.room) this._applyNpObservation(this.client.room.np || this.client.room.music || null, { source: 'join' });
        // 进房后立即启动实时连接；欢迎语只在进房成功后按需读取一次（后续由失败退避/手动刷新负责）。
        if (this.client.room) {
            this.ensureSocket(this.client.room);
            this._syncRoomWelcome(this.client.room).catch(() => { });
        }
        this.pushState();
    }

    /** 房间键变化时清掉上一个房间的打招呼缓存；同一房间重进保留值，仅重新向服务器读取 */
    _alignWelcomeRoom(room) {
        const key = room ? (this.colorRoomId(room) || '') : '';
        if (key === this._welcomeRoomKey) return key;
        this._welcomeRoomKey = key;
        this._welcomeStateRoomKey = '';
        this._resetWelcomeRetry();
        if (this.client) {
            this.client.roomWelcomeMessage = '';
            this.client.roomWelcomeLoaded = false;
            this.client.roomForbiddenKeyword = '';
            this.client.roomForbiddenKeywordLoaded = false;
        }
        return key;
    }

    _resetWelcomeRetry() {
        if (this._welcomeRetryTimer) { clearTimeout(this._welcomeRetryTimer); this._welcomeRetryTimer = null; }
        this._welcomeRetryKey = '';
        this._welcomeRetryCount = 0;
        this._welcomeRetryAt = 0;
    }

    /** 进房问候读取失败后的有限退避重试（不依赖房间请求；仅非房主自动读取使用） */
    _scheduleWelcomeRetry(room, readKey, waitMs, failN) {
        if (this.stopped || !this._isActive() || !room) return;
        if (Number(failN) >= WELCOME_RETRY_MAX_ATTEMPTS) return;
        if (this._welcomeRetryTimer) { clearTimeout(this._welcomeRetryTimer); this._welcomeRetryTimer = null; }
        this._welcomeRetryTimer = setTimeout(() => {
            this._welcomeRetryTimer = null;
            if (this.stopped || !this._isActive() || this.client.room !== room) return;
            if (this._welcomeRetryKey !== readKey || this._welcomeRetryCount !== failN) return;
            this._syncRoomWelcome(room).catch(() => { });
        }, Math.max(1000, Number(waitMs) || WELCOME_RETRY_BASE_MS));
        if (this._welcomeRetryTimer && typeof this._welcomeRetryTimer.unref === 'function') this._welcomeRetryTimer.unref();
    }

    /**
     * 读取官方 /json.php 的打招呼字段（不做周期请求）：
     * - 房主不自动读取；展开「打招呼」面板时由 refreshRoomWelcome() 以 force 按需读取 welcome_message，
     *   之后在 Denpara 内的修改由 updateRoom 直接写回本地。
     * - 非房主进房/成功快照时读一次新成员专属的 welcome {id, content}；同一 id 由 seenTalkIds 去重。
     * - 非房主成功读取后记录已读键，重进房/换房/身份变化再读一次。
     * 读取失败不影响房间主流程：每次读取先做瞬时故障有限退避（由 _roomStateRetry 处理，1.5s/3s/5s）；
     * 非房主仍失败再按 30s/60s/120s 做外层退避（最多尝试 4 次，含首次；成功/重进房/换房/身份变化清零）。
     * 房主的 force 读取失败直接返回错误，由面板提示并允许收起后重开重试，不另排后台重试。
     * 返回 {ok:true, welcomeMessage, welcomeLoaded} 或 {ok:false, code, error}；快照流程忽略返回值。
     */
    async _syncRoomWelcome(room, { force = false } = {}) {
        if (!room || (this.mode !== 'online' && this.mode !== 'half')) {
            return { ok: false, code: 'NOT_ACTIVE', error: '账号未在线' };
        }
        const key = this._alignWelcomeRoom(room);
        if (!key) return { ok: false, code: 'NOT_IN_ROOM', error: '不在任何房间' };
        const myId = this.client.profile && this.client.profile.id;
        const isHost = !!(myId && room.host && room.host.id === myId);
        const readKey = key + '|' + (isHost ? 'host' : 'member');
        // 房主侧栏默认收起；welcome_message 只在展开「👋 打招呼」面板时按需读取，
        // 避免进房时为了一个未展开的输入框发 /json.php 并在 520 时刷错误日志。
        if (isHost && !force) {
            return { ok: true, skipped: true, welcomeMessage: this.client.roomWelcomeMessage || '', welcomeLoaded: !!this.client.roomWelcomeLoaded };
        }
        if (!force && this._welcomeStateRoomKey === readKey) {
            return { ok: true, skipped: true, welcomeMessage: this.client.roomWelcomeMessage || '', welcomeLoaded: !!this.client.roomWelcomeLoaded };
        }
        if (!force && this._welcomeRetryKey === readKey && Date.now() < (this._welcomeRetryAt || 0)) {
            return { ok: false, skipped: true, code: 'RETRY_WAIT', error: '读取失败，等待退避后重试' };
        }
        const revAtStart = this._roomMetaRev || 0;
        let st;
        try {
            // 瞬时 520/5xx/网络抖动先做一次有限退避（1.5s/3s/5s），不因单次上游抖动立刻记失败；
            // 兼容只实现 roomState 的测试桩/旧调用方。
            st = typeof this.client._roomStateRetry === 'function'
                ? await this.client._roomStateRetry(true, { timeoutMs: 10000 })
                : await this.client.roomState(true, { timeoutMs: 10000 });
        } catch (e) {
            const failN = (this._welcomeRetryKey === readKey ? (this._welcomeRetryCount || 0) : 0) + 1;
            const waitMs = Math.min(WELCOME_RETRY_MAX_MS, WELCOME_RETRY_BASE_MS * Math.pow(2, failN - 1));
            this._welcomeRetryKey = readKey;
            this._welcomeRetryCount = failN;
            this._welcomeRetryAt = Date.now() + waitMs;
            const now = Date.now();
            if (now - (this._welcomeFetchErrorAt || 0) > 30000) {
                this._welcomeFetchErrorAt = now;
                this.ai.logLine(isHost
                    ? `⚠️ 读取房主打招呼失败：${String((e && e.message) || e).slice(0, 100)}`
                    : `⚠️ 读取房主打招呼失败（${Math.round(waitMs / 1000)}s 后重试）：${String((e && e.message) || e).slice(0, 100)}`);
            }
            if (!isHost) this._scheduleWelcomeRetry(room, readKey, waitMs, failN);
            return { ok: false, code: 'WELCOME_FETCH_FAILED', error: String((e && e.message) || e) };
        }
        this._welcomeFetchErrorAt = 0;
        this._resetWelcomeRetry();
        if ((this.mode !== 'online' && this.mode !== 'half') || this.colorRoomId(this.client.room) !== key || (this._roomMetaRev || 0) !== revAtStart) {
            return { ok: false, code: 'STALE', error: '房间状态已变化，未应用本次读取' };
        }
        const hostNow = !!(myId && room.host && room.host.id === myId);
        if (hostNow && st && typeof st.welcome_message === 'string') {
            const value = st.welcome_message;
            const changed = !this.client.roomWelcomeLoaded
                || this.client.roomWelcomeMessage !== value
                || String(room.welcomeMessage == null ? '' : room.welcomeMessage) !== value;
            this.client.roomWelcomeMessage = value;
            this.client.roomWelcomeLoaded = true;
            room.welcomeMessage = value;
            if (changed) {
                this._roomMetaRev = (this._roomMetaRev || 0) + 1;
                this.pushState();
            }
        }
        // 成功读到一次即记录已读；非房主后续快照不再请求 /json.php，房主只在展开面板时 force 读取。
        // 读取期间若身份/房间/资料版本已变化则不记已读，下一次按新状态重读。
        if (hostNow === isHost) this._welcomeStateRoomKey = readKey;
        if (st && st.welcome && typeof st.welcome === 'object') this._emitRoomWelcome(st.welcome, room);
        return {
            ok: true,
            welcomeMessage: typeof this.client.roomWelcomeMessage === 'string' ? this.client.roomWelcomeMessage : '',
            welcomeLoaded: !!this.client.roomWelcomeLoaded
        };
    }

    /**
     * 房主展开「👋 打招呼」面板时按需刷新：仅当前在房间的房主可调用，强制立即读一次 /json.php，
     * 以同步在官方网页修改的欢迎语；这是房主唯一自动/按需读取 welcome_message 的入口。
     * 调用方仍应遵守未保存草稿不覆盖、切换账号/房间后丢弃旧响应。
     */
    async refreshRoomWelcome() {
        if (this.stopped || (this.mode !== 'online' && this.mode !== 'half')) {
            return { ok: false, code: 'NOT_ACTIVE', error: '账号未在线，无法读取房主打招呼' };
        }
        const room = this.client && this.client.room;
        if (!room) return { ok: false, code: 'NOT_IN_ROOM', error: '不在任何房间' };
        const myId = this.client.profile && this.client.profile.id;
        if (!(myId && room.host && room.host.id === myId)) {
            return { ok: false, code: 'NOT_HOST', error: '只有房主才能刷新房主打招呼' };
        }
        const r = await this._syncRoomWelcome(room, { force: true });
        if (!r.ok) return r;
        return { ok: true, welcomeMessage: r.welcomeMessage, welcomeLoaded: r.welcomeLoaded };
    }

    /**
     * 房主按需读取官方 /json.php 的 forbidden_keyword（不做周期请求）。
     * 仅当前在房且是房主的账号可调用；读取期间本地房间资料版本变化/换房时丢弃旧值。
     * 调用方：展开「名称违禁词」面板或打开房间预设弹窗时同步官方网页端的最新值。
     */
    async refreshRoomForbiddenKeyword() {
        if (this.stopped || (this.mode !== 'online' && this.mode !== 'half')) {
            return { ok: false, code: 'NOT_ACTIVE', error: '账号未在线，无法读取名称违禁词' };
        }
        const room = this.client && this.client.room;
        if (!room) return { ok: false, code: 'NOT_IN_ROOM', error: '不在任何房间' };
        const myId = this.client.profile && this.client.profile.id;
        if (!(myId && room.host && room.host.id === myId)) {
            return { ok: false, code: 'NOT_HOST', error: '只有房主才能读取名称违禁词' };
        }
        const key = this.colorRoomId(room) || '';
        const revAtStart = this._roomMetaRev || 0;
        let st;
        try {
            st = typeof this.client._roomStateRetry === 'function'
                ? await this.client._roomStateRetry(true, { timeoutMs: 10000 })
                : await this.client.roomState(true, { timeoutMs: 10000 });
        } catch (e) {
            return { ok: false, code: 'FORBIDDEN_FETCH_FAILED', error: String((e && e.message) || e) };
        }
        if (this.stopped || (this.mode !== 'online' && this.mode !== 'half')
            || this.colorRoomId(this.client.room) !== key
            || (this._roomMetaRev || 0) !== revAtStart) {
            return { ok: false, code: 'STALE', error: '房间状态已变化，未应用本次读取' };
        }
        const hostNow = !!(myId && room.host && room.host.id === myId);
        if (!hostNow) return { ok: false, code: 'NOT_HOST', error: '只有房主才能读取名称违禁词' };
        if (!st || typeof st.forbidden_keyword !== 'string') {
            return { ok: false, code: 'FORBIDDEN_FETCH_FAILED', error: '官方房间状态未返回名称违禁词' };
        }
        const value = st.forbidden_keyword;
        const changed = !this.client.roomForbiddenKeywordLoaded
            || this.client.roomForbiddenKeyword !== value
            || String(room.forbiddenKeyword == null ? '' : room.forbiddenKeyword) !== value;
        this.client.roomForbiddenKeyword = value;
        this.client.roomForbiddenKeywordLoaded = true;
        room.forbiddenKeyword = value;
        if (changed) {
            this._roomMetaRev = (this._roomMetaRev || 0) + 1;
            this.pushState();
        }
        return { ok: true, forbiddenKeyword: value, forbiddenKeywordLoaded: true };
    }

    /** 把官方 room_state.welcome 变成一条只显示一次的聊天记录（同一 id 走 processTalk 的 seenTalkIds 去重） */
    _emitRoomWelcome(welcome, room) {
        if (!welcome || typeof welcome !== 'object') return;
        const content = String(welcome.content == null ? '' : welcome.content).trim();
        if (!content) return;
        const id = String(welcome.id || '').trim() || `room-welcome-${content.length}-${content.slice(0, 24)}`;
        if (this.seenTalkIds && this.seenTalkIds.has(id)) return;
        const raw = {
            id,
            type: 'welcome',
            content,
            message: 'Welcome message from the room: {1}',
            time: Date.now() / 1000
        };
        // 进房历史门控尚未结束时先缓存，让问候显示在“自己加入了房间”之后，而不是插到进房标记之前。
        if (typeof this._historyGateActive === 'function' && this._historyGateActive()
            && typeof this._bufferLiveTalk === 'function' && this._bufferLiveTalk(raw)) return;
        this.processTalk(raw, room);
    }

    async joinConfiguredRoom() {
        const roomCfg = this.cfg.room || {};
        let roomId = roomCfg.id || '';
        if (!roomId && roomCfg.name) {
            this.ai.logLine(`🔍 按房间名查找：${roomCfg.name}`);
            roomId = await this.findRoomIdByName(roomCfg.name).catch(() => null);
            if (!roomId) { this.ai.logLine('❌ 未找到匹配的房间'); return false; }
        }
        if (!roomId && roomCfg.autoJoinFirstRoom) {
            const lounge = await this.client.loungeJSON(true).catch(() => null);
            const rooms = (lounge && lounge.rooms) || [];
            const avail = rooms.find(r => r.total < r.limit) || rooms[0];
            if (avail) { roomId = avail.roomId; this.ai.logLine(`🔄 自动进入第一个可用房间：${avail.name}`); }
        }
        if (!roomId) {
            this.ai.logLine('💡 未配置目标房间：打开面板（大厅按钮）手动进房，或在配置的「目标房间」里填写');
            return false;
        }
        await this._joinRoomShared(roomId);
        return !!this.client.room;
    }

    /**
     * 同一账号同时只允许一条进房流程（含 PoW）。
     * 同一房间的重复请求（自动进房还没完成时又从大厅点进入）复用同一个 Promise；
     * 不同房间的并发请求直接提示等待，避免同时起多组 PoW 线程把机器占满、谁都进不去。
     */
    _joinRoomShared(roomId, beforeJoin, joinOpts) {
        const id = String(roomId);
        if (this._joinInFlight) {
            if (this._joinInFlightRoomId === id) return this._joinInFlight;
            throw new Error(`正在进入房间 ${this._joinInFlightRoomId}（PoW 求解中），请稍候再试`);
        }
        const p = (async () => {
            if (beforeJoin) await beforeJoin();
            await this.client.joinRoom(id, joinOpts);
            this._afterEnterRoom();
            // POST /room 已成功但确认快照偶发 520/429 时：只做有限次一次性恢复，不进入周期请求。
            if (!this.client.room && this._isActive() && !this.stopped) {
                await this.refreshRoomSnapshot({ reason: 'join-confirm', maxAttempts: 3, handleAbsent: false }).catch(() => { });
            }
        })();
        this._joinInFlight = p;
        this._joinInFlightRoomId = id;
        const clear = () => {
            if (this._joinInFlight === p) {
                this._joinInFlight = null;
                this._joinInFlightRoomId = '';
            }
        };
        p.then(clear, clear);
        return p;
    }

    /** 面板手动进房（若当前已在房间，先自动退出当前房间再进入所选房间） */
    async manualJoin(roomId) {
        if (!roomId) throw new Error('缺少房间 ID');
        const id = String(roomId);
        this._suppressAutoJoin = false;
        if (this._joinInFlight) {
            if (this._joinInFlightRoomId === id) { await this._joinInFlight; return; }
            throw new Error(`正在进入房间 ${this._joinInFlightRoomId}（PoW 求解中），请稍候再试`);
        }
        // 未登录时复用账号主循环的同一个登录 Promise，避免和自动登录并发解两次登录 PoW
        // 待机账号长时间不发房间请求，旧会话可能已在服务端过期；手动进房前强制重新登录，避免拿失效 Cookie 空跑
        if (!this.client.profile || !this.client.sessionValid || this._roomIdle) await this._loginShared(3);
        if (this._joinInFlight) {
            if (this._joinInFlightRoomId === id) { await this._joinInFlight; return; }
            throw new Error(`正在进入房间 ${this._joinInFlightRoomId}（PoW 求解中），请稍候再试`);
        }
        const curRoom = this.client.room;
        const beforeJoin = curRoom ? async () => {
            const curId = curRoom.roomId || curRoom.id || '';
            this.ai.logLine(`🚪 先自动退出当前房间${curId ? ' ' + curId : ''}，再进入 ${id}`);
            await this.client.leaveRoom();
            this._clearLocalRoomState();
            this.pushState();
        } : null;
        await this._joinRoomShared(id, beforeJoin, { priority: 3 });   // 手动进房优先于排队中的登录/自动进房 PoW
    }

    /** 面板手动离房；stayOut=true 时只清房不自动重进（建房流程会紧接着创建新房） */
    async manualLeave(opts = {}) {
        await this.client.leaveRoom();
        try {
            const p = this.client.profile || {};
            const name = p.name || this.client.name || this.label || '当前账号';
            const now = Date.now();
            // 页面主动离房不会收到自己的 leave 回显；本地补一条系统提示写入当前房间聊天记录并推给面板，
            // 4 秒内若服务器已经回传/已写过同一次离房提示则不重复。
            if (!this._selfLeaveNoticeAt || now - this._selfLeaveNoticeAt > 4000) {
                this._selfLeaveNoticeAt = now;
                this._pushLocalSelfNotice('leave', `👈 ${name} 离开了房间`);
            }
        } catch { /* 提示失败不影响离房 */ }
        this._clearLocalRoomState();
        this._noteRoomAbsent('leave');
        this.pushState();
        if (!(opts && opts.stayOut) && !this._suppressAutoJoin && this._canAutoJoinNow()) {
            this.requestStart('manual-leave', { resetRetry: true });
        }
    }

    /** 由聊天里的 DRRR 原生命令 /leave 触发的主动离房：离房后不自动回房，直到手动进房/切回在线/重启 */
    async nativeLeave() {
        this._suppressAutoJoin = true;
        try {
            await this.manualLeave();
        } finally {
            this.forceRejoin = false;
        }
        this.ai.logLine('🚪 已按 /leave 主动离开房间：不会自动回房（可从大厅/目标房间手动重新进房）');
        return { ok: true, left: true };
    }

    // ---------------- talk 去重 / 处理 ----------------
    rememberTalkId(id) {
        if (!id || this.seenTalkIds.has(id)) return;
        this.seenTalkIds.add(id);
        this.seenTalkIdsOrder.push(id);
        while (this.seenTalkIdsOrder.length > 1000) {
            const old = this.seenTalkIdsOrder.shift();
            this.seenTalkIds.delete(old);
        }
    }

    /** 记住一名成员（合并非空字段；后续空 tripcode 不会覆盖已知 tripcode） */
    _rememberUser(u) {
        if (!u) return null;
        const raw = typeof u === 'string' ? { name: u } : u;
        if (typeof raw !== 'object') return null;
        const name = String(raw.name || '').trim();
        const id = String(raw.id || '').trim();
        if (!name && !id) return null;
        const prev = (id && this._knownUsers.get(id)) || (name && this._knownUserNames.get(name.toLowerCase())) || null;
        const next = {
            id: id || (prev && prev.id) || '',
            name: name || (prev && prev.name) || '',
            icon: String(raw.icon || (prev && prev.icon) || '').trim(),
            tripcode: String(raw.tripcode || (prev && prev.tripcode) || '').trim(),
            device: String(raw.device || (prev && prev.device) || '').trim()
        };
        if (next.id) this._knownUsers.set(next.id, next);
        if (next.name) this._knownUserNames.set(next.name.toLowerCase(), next);
        // 防止长期挂机时缓存无限增长
        while (this._knownUsers.size > 3000) this._knownUsers.delete(this._knownUsers.keys().next().value);
        while (this._knownUserNames.size > 3000) this._knownUserNames.delete(this._knownUserNames.keys().next().value);
        return next;
    }

    _findKnownUser(ref) {
        if (!ref) return null;
        const id = typeof ref === 'object' ? String(ref.id || '').trim() : '';
        if (id && this._knownUsers.has(id)) return this._knownUsers.get(id);
        const name = typeof ref === 'string' ? ref.trim() : String(ref.name || '').trim();
        if (name) return this._knownUserNames.get(name.toLowerCase()) || null;
        return null;
    }

    /** 合并一个用户引用的已知信息：保留原始非空字段，缺的用成员缓存补齐 */
    _mergeKnownUser(ref) {
        if (!ref) return null;
        const raw = typeof ref === 'string' ? { name: ref } : ref;
        if (!raw || typeof raw !== 'object') return null;
        const name = String(raw.name || '').trim();
        const id = String(raw.id || '').trim();
        if (!name && !id) return null;
        const known = this._findKnownUser(raw) || {};
        return {
            id: id || known.id || '',
            name: name || known.name || '',
            icon: String(raw.icon || known.icon || '').trim(),
            tripcode: String(raw.tripcode || raw.tc || known.tripcode || '').trim(),
            device: String(raw.device || known.device || '').trim()
        };
    }

    /** 补齐一条 talk 里系统事件参与者（from / toUser）的信息；已有字段不覆盖 */
    _enrichTalkUsers(talk, room) {
        if (!talk) return talk;
        const users = (room && Array.isArray(room.users)) ? room.users : [];
        for (const u of users) this._rememberUser(u);
        if (talk.from && typeof talk.from === 'object') {
            const merged = this._mergeKnownUser(talk.from);
            if (merged) {
                talk.from = { ...talk.from, ...merged, color: talk.from.color || '' };
                this._rememberUser(talk.from);
            }
        }
        const type = String(talk.type || '');
        // /roll 的被掷中者、kick/ban/unban 的被操作者放在 toUser；普通私聊的 to 不参与这里
        if (talk.toUser || type === 'roll' || type === 'kick' || type === 'ban' || type === 'unban') {
            const ref = talk.toUser || talk.toName || talk.to;
            const merged = this._mergeKnownUser(ref);
            if (merged) {
                talk.toUser = merged;
                if (!talk.toName) talk.toName = merged.name || '';
                this._rememberUser(merged);
            }
        }
        return talk;
    }

    /** 自己发出的原生命令回显（/roll、/me、/share 等）：只在有对应待确认指令时放行到面板并记录 */
    _acceptOwnNativeEcho(talk, room) {
        if (!talk) return;
        try {
            if (room) this._enrichTalkUsers(talk, room);
            if (this.ai && typeof this.ai.handleTalk === 'function') {
                this.ai.handleTalk(talk, room, { recordOnly: true, history: true })
                    .catch(e => this.ai.logLine(`❌ 原生命令回显记录异常: ${e.message}`));
            }
            this.emit('talk', talk);
        } catch (e) {
            this._logLine(`❌ 原生命令回显处理异常: ${e && e.message || e}`);
        }
    }

    /**
     * 本地主动动作（如面板离开房间）产生的自身系统提示：写入当前房间聊天记录并推给面板。
     * 只记录/推送（recordOnly + history:true 让 handleTalk 记成 self:true 的系统行），不触发 AI/指令/音乐。
     */
    _pushLocalSelfNotice(type, message) {
        try {
            const p = this.client.profile || {};
            const name = p.name || this.client.name || this.label || '当前账号';
            const id = 'local-' + type + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
            const from = {
                id: p.id || '', name, icon: p.icon || '',
                tripcode: p.tripcode || '', device: this.client.device || ''
            };
            const talk = {
                id, type: String(type || 'leave'), message: String(message || ''), rawMessage: '',
                from, to: '', toName: '', toUser: null, secret: false, self: true, time: Date.now()
            };
            if (this.ai && typeof this.ai.handleTalk === 'function') {
                const ret = this.ai.handleTalk(talk, this.client.room || null, { recordOnly: true, history: true });
                if (ret && typeof ret.catch === 'function') ret.catch(() => {});
            }
            this.emit('talk', talk);
            return talk;
        } catch { return null; }
    }

    /** 进出事件统一归为 join / leave 两类：timeout、kick、ban 与差分离房都是同一次“离开” */
    _presenceFamily(type) {
        const t = String(type || '');
        if (t === 'join') return 'join';
        if (t === 'leave' || t === 'timeout' || t === 'kick' || t === 'ban') return 'leave';
        return '';
    }

    /** 取进出事件对应的成员：join/leave/timeout 是 from；kick/ban 的被操作者保存在 toUser/toName */
    _presenceSubject(talk, family) {
        if (!talk) return null;
        const type = String(talk.type || '');
        if (family === 'leave' && (type === 'kick' || type === 'ban')) {
            if (talk.toUser && (talk.toUser.id || talk.toUser.name)) return talk.toUser;
            const nm = String(talk.toName || (typeof talk.to === 'string' ? talk.to : '') || '').trim();
            return nm ? { name: nm, id: '' } : null;
        }
        return talk.from && (talk.from.id || talk.from.name) ? talk.from : null;
    }

    /** 新的一次进出转换已接受：清掉相反方向的旧记录，再标记本方向 */
    _markPresence(family, subject) {
        if (!family || !subject) return;
        this.presence.forget(family === 'join' ? 'leave' : 'join', subject);
        this.presence.mark(family, subject);
    }

    _presenceStateMap(room, create = true) {
        const rid = this.colorRoomId(room) || this.roomKey(room) || '';
        if (!rid) return null;
        let map = this._presenceStates.get(rid);
        if (!map && create) {
            map = new Map();
            this._presenceStates.set(rid, map);
            while (this._presenceStates.size > 50) this._presenceStates.delete(this._presenceStates.keys().next().value);
        }
        return map || null;
    }

    _presenceSubjectKeys(subject) {
        const out = [];
        if (!subject) return out;
        if (subject.id) out.push('id:' + String(subject.id));
        if (subject.name) out.push('name:' + String(subject.name).trim().toLowerCase());
        return out;
    }

    /** 查询某成员在该房间最近一次已确认的状态：'present' | 'absent' | ''（未知） */
    _getPresenceState(room, subject) {
        const map = this._presenceStateMap(room, false);
        if (!map) return '';
        for (const key of this._presenceSubjectKeys(subject)) {
            const state = map.get(key);
            if (state) return state;
        }
        return '';
    }

    _setPresenceState(room, subject, state) {
        const map = this._presenceStateMap(room, true);
        if (!map) return;
        for (const key of this._presenceSubjectKeys(subject)) map.set(key, state);
        while (map.size > 3000) map.delete(map.keys().next().value);
    }

    /** 进房/重连建立成员列表基线：当前在列表的人标记在场，之前在场但已不在列表的人标记离场（不发提示） */
    _reconcilePresenceStates(room, users) {
        const map = this._presenceStateMap(room, true);
        if (!map) return;
        const list = Array.isArray(users) ? users : [];
        const ids = new Set(), names = new Set();
        for (const u of list) {
            if (!u) continue;
            if (u.id) ids.add(String(u.id));
            if (u.name) names.add(String(u.name).trim().toLowerCase());
            this._setPresenceState(room, u, 'present');
        }
        for (const key of Array.from(map.keys())) {
            if (key.startsWith('id:') && !ids.has(key.slice(3))) map.set(key, 'absent');
            else if (key.startsWith('name:') && !names.has(key.slice(5))) map.set(key, 'absent');
        }
    }

    /**
     * 实时成员动态 → 当前房间成员列表（供面板侧栏即时刷新）。
     * 旧实现这里只更新 presence 状态，room.users 要等下一轮 5s HTTP 快照，表现为聊天里已经显示
     * “离开了房间”，侧栏在线成员却还留着；进出/超时/kick/ban 被接受时应立刻同步列表。
     * @returns {boolean} 成员列表是否真的变化
     */
    _syncRoomUsersFromPresence(room, family, subject) {
        const r = room || this.client.room;
        if (!r || !subject || !Array.isArray(r.users)) return false;
        const sid = String(subject.id || '');
        const sname = String(subject.name || '').trim().toLowerCase();
        const same = (u) => {
            if (!u) return false;
            const uid = String(u.id || '');
            if (sid && uid) return uid === sid;
            return !!sname && String(u.name || '').trim().toLowerCase() === sname;
        };
        let changed = false;
        if (family === 'join') {
            if (!r.users.some(same)) {
                r.users.push({
                    id: subject.id || '',
                    name: subject.name || '',
                    icon: subject.icon || '',
                    tripcode: subject.tripcode || '',
                    device: subject.device || ''
                });
                changed = true;
            }
        } else if (family === 'leave') {
            const before = r.users.length;
            r.users = r.users.filter(u => !same(u));
            changed = r.users.length !== before;
        }
        if (changed) r.total = r.users.length;
        return changed;
    }

    /** 用户列表差分 → 合成 join/leave 事件（成员进出以 user-profile +/- 表达，差分法最可靠） */
    diffUsers(prev, cur) {
        const events = [];
        const prevIds = new Set((prev || []).map(u => u.id));
        const curIds = new Set((cur || []).map(u => u.id));
        for (const u of (cur || [])) {
            if (!prevIds.has(u.id)) events.push({ kind: 'join', user: u });
        }
        for (const u of (prev || [])) {
            if (!curIds.has(u.id)) events.push({ kind: 'leave', user: u });
        }
        return events;
    }

    /** 统一处理一条新 talk（HTTP 快照与实时连接共用，靠 id 去重） */
    processTalk(t, room) {
        if (this.mode !== 'online' && this.mode !== 'half') return;
        if (!t || !t.id) {
            if (DEBUG_SOCKET) this.ai.logLine('🐞 processTalk 丢弃：没有 id');
            return;
        }
        if (this.seenTalkIds.has(t.id)) {
            if (DEBUG_SOCKET) this.ai.logLine(`🐞 processTalk 丢弃：重复 id=${t.id}`);
            return;
        }
        this.rememberTalkId(t.id);
        const activeRoom = room || this.client.room;
        // 官方原生播放列表：在 realtime talk 去重后、self 过滤前维护本机镜像（自己的入队回显也要记录）。
        if (this.music && typeof this.music.observeRoomTalk === 'function'
            && (t.type === 'music' || t.type === 'playlist-add' || t.type === 'playlist' || t.type === 'system')) {
            try { this.music.observeRoomTalk(t); } catch { /* 忽略队列/FM 镜像异常 */ }
        }
        if (t.type === 'user-profile') {
            this._applyUserProfileTalk(t, activeRoom);
            return;
        }
        // 房间资料事件（房名/简介等）：立即写入当前房间状态并推送面板，同时通知同房间的其他本地账号；
        // 不再等下一轮 5 秒快照。room-profile 仍按原有流程展示/记录；自己的 self 事件也先应用资料变化。
        const roomMetaPatch = this._roomMetaPatchFromTalk(t);
        if (roomMetaPatch) {
            try { this._applyRoomMetaPatch(roomMetaPatch, { room: activeRoom }); } catch { /* 忽略 */ }
            try {
                if (this.manager && typeof this.manager.applyRoomMetaChange === 'function') {
                    this.manager.applyRoomMetaChange(this, roomMetaPatch, { skipSource: true });
                }
            } catch { /* 忽略 */ }
        }
        if (t.type === 'room-profile' && !this._rewindNpDepth) {
            const p = t.profile && typeof t.profile === 'object' ? t.profile : t;
            if (p && Object.prototype.hasOwnProperty.call(p, 'np')) {
                this._applyNpObservation(p.np || null, { source: 'room-profile' });
            }
        }
        const talk = this.toTalk(t);
        // 重登/重进房间后自己账号的 user id 变了：旧 id 的自己的消息回显不再被 normalizeTalk 标成 self，
        // 若本地已有对应乐观记录（self-*），静默跳过，避免同一条消息在聊天记录/面板出现两遍。
        if (!talk.self && this._isOptimisticEchoDuplicate(talk, (this.ai && this.ai.chatLogs) || [])) {
            try { this.client.noteSelfEcho(talk); } catch { /* 忽略 */ }
            if (DEBUG_SOCKET) this.ai.logLine(`🐞 processTalk 丢弃：旧会话自己的回显重复 type=${talk.type}`);
            return;
        }
        if (talk.type === 'music' && talk.music && typeof talk.music === 'object') {
            this._enrichMusicTalk(talk, activeRoom);
            if (!this._rewindNpDepth) this._applyNpObservation(talk.music, { source: 'music-event' });
        }
        if (talk.self) {
            // 自己的账号被转让房主(new-host)、自己离开/超时、自己作为房主 kick/ban/unban 等系统事件，
            // 以前一律按“自己的消息回显”丢弃，导致自己的账号聊天里没有任何提示（侧栏成员也不会即时更新）。
            // 这些类型继续走下面的成员同步 + emit('talk') + 只记录不触发 AI 的路径。
            const selfSystemEvent = SELF_VISIBLE_EVENT_TYPES.has(talk.type);
            if (!selfSystemEvent) {
            // 自己发出的消息会由服务器回显：交给 DrrrClient 做“手动发言是否真的上了墙”的送达确认
            try { this.client.noteSelfEcho(talk); } catch { /* 忽略 */ }
            // 自己发出的 DRRR 原生命令（/roll → roll、/me → me、/share → music）：
            // 有对应待确认指令时按真实事件记录并推送到面板，让发送者看到与其他人一致的效果；
            // 其他自己的普通消息/音乐面板点歌仍走原有的乐观回显，不重复显示。
            let claimed = false;
            try { claimed = !!(this.ai && typeof this.ai.claimNativeEcho === 'function' && this.ai.claimNativeEcho(talk)); } catch { claimed = false; }
            if (claimed) {
                this._acceptOwnNativeEcho(talk, activeRoom);
                return;
            }
            if (DEBUG_SOCKET) this.ai.logLine('🐞 processTalk 丢弃：self');
            return;                      // 自己的消息发送时已记录/推送
            }
            // 本地手动离房已经写过离房提示时，服务器随后回传的同一次 leave/timeout 不再重复提示
            if ((talk.type === 'leave' || talk.type === 'timeout')
                && this._selfLeaveNoticeAt && Date.now() - this._selfLeaveNoticeAt < 4000) {
                if (DEBUG_SOCKET) this.ai.logLine(`🐞 processTalk 丢弃：4s 内重复的自身 ${talk.type} 提示`);
                return;
            }
            if (talk.type === 'leave' || talk.type === 'timeout') this._selfLeaveNoticeAt = Date.now();
        }
        // 其他成员的事件：补齐参与者（from / roll·kick 等的 toUser）的 Tripcode 等信息
        this._enrichTalkUsers(talk, activeRoom);
        // 系统 /me（模板正文，无真实内容）：不展示/推送，也不交给 AI
        if (talk.type === 'me' && talk.systemMe) return;
        if (talk.from && (talk.from.id || talk.from.name)) {
            const cid = this.colorRoomId(activeRoom);
            if (cid) {
                const c = this.colorBook.assign(cid, talk.from);
                talk.from.color = c;
                talk.color = c;
            }
        }
        // 成员进出统一去重：服务器 join/leave/timeout/kick/ban 与成员列表差分产生的 leave 视为同一次在场状态转换，
        // 成员列表同步、AI 欢迎/送别/安保只执行一次；状态已更新后另行到达的独立服务器事件仍按原文记入聊天记录。
        const presenceFamily = this._presenceFamily(talk.type);
        let presenceChange = null;
        if (presenceFamily) {
            // 无用户信息的 join/leave/timeout 服务器系统消息交给成员列表差分处理
            if ((talk.type === 'join' || talk.type === 'leave' || talk.type === 'timeout')
                && (!talk.from || (!talk.from.id && !talk.from.name))) {
                if (DEBUG_SOCKET) this.ai.logLine(`🐞 processTalk 丢弃：无用户的 ${talk.type} 系统消息（交给差分）`);
                return;
            }
            const subject = this._presenceSubject(talk, presenceFamily);
            if (subject && (subject.id || subject.name)) {
                const want = presenceFamily === 'join' ? 'present' : 'absent';
                const prev = this._getPresenceState(activeRoom, subject);
                if (prev === want || this.presence.isDuplicate(presenceFamily, subject)) {
                    if (DEBUG_SOCKET) this.ai.logLine(`🐞 processTalk 丢弃：重复 ${talk.type}（${presenceFamily}）${subject.name || subject.id}`);
                    // 去重只抑制重复的成员列表同步/AI 副作用；服务器另行发出的独立事件（不同 talk.id，
                    // 例如封禁/踢出后紧跟的 leave 或 timeout）仍是聊天记录的一部分，必须只记录、推送面板。
                    this.emit('talk', talk);
                    this.ai.handleTalk(talk, activeRoom, { recordOnly: true, history: true })
                        .catch(e => this.ai.logLine(`❌ 消息处理异常: ${e.message}`));
                    return;
                }
                this._setPresenceState(activeRoom, subject, want);
                this._markPresence(presenceFamily, subject);
                presenceChange = { family: presenceFamily, subject };
            }
        }
        // 成员动态被接受后立即同步 room.users 并推送 state，侧栏在线成员与聊天时间线同时更新；
        // 不能等下一轮 roomJSON（DRRR 偶发 520/超时时可能拖很久）。
        if (presenceChange && this._syncRoomUsersFromPresence(activeRoom, presenceChange.family, presenceChange.subject)) {
            try { this.pushState(); } catch { /* 忽略 */ }
        }
        if (DEBUG_SOCKET) {
            this.ai.logLine(`🐞 processTalk 处理 [${talk.type}] ${talk.from ? talk.from.name : '系统'}: ${String(talk.message || '').slice(0, 60)}`);
        }
        // 新消息未读角标：真人发来的普通/动作消息（不含自己、系统、成员进出、音乐分享）
        if (talk.type === 'message' || (talk.type === 'me' && !talk.systemMe)) {
            const fn = talk.from && talk.from.name;
            if (fn && fn !== '系统' && fn !== '?') this._bumpUnread();
        }
        this.emit('talk', talk);
        const selfSystemEvent = !!talk.self && SELF_VISIBLE_EVENT_TYPES.has(talk.type);
        const aiOpts = { recordOnly: this.mode === 'half' || selfSystemEvent };
        if (selfSystemEvent) aiOpts.history = true;   // 允许 handleTalk 记录/落盘自己的系统事件行（self:true）
        this.ai.handleTalk(talk, activeRoom, aiOpts).catch(e => this.ai.logLine(`❌ 消息处理异常: ${e.message}`));
    }

    /** 音乐分享校准：DRRR 房间事件通常只带歌名、不带歌手；用本进程里点歌成功时的完整信息补全，
     *  让所有账号看到的分享文案一致（都带「歌名 - 歌手」） */
    _enrichMusicTalk(talk, room) {
        if (!talk || !talk.music || typeof talk.music !== 'object' || !this.manager) return;
        try {
            const rid = this.colorRoomId(room || this.client.room);
            const known = this.manager.findMusicShare(rid, talk.music);
            if (!known) return;
            let changed = false;
            const m = talk.music;
            const artistsRaw = m.artists;
            const hasArtist = !!(String(m.artist || '').trim()
                || (Array.isArray(artistsRaw) && artistsRaw.length)
                || (artistsRaw && typeof artistsRaw === 'object' && !Array.isArray(artistsRaw) && (artistsRaw.name || artistsRaw.nickname))
                || String(m.ar || '').trim());
            if (!hasArtist && known.artist) {
                m.artist = known.artist;
                m.artists = [known.artist];
                changed = true;
            }
            if (!m.name && known.name) { m.name = known.name; changed = true; }
            if (!m.source && known.source) { m.source = known.source; changed = true; }
            if ((m.id === undefined || m.id === null || m.id === '') && known.id) { m.id = known.id; changed = true; }
            if (!m.shareURL && known.shareURL) { m.shareURL = known.shareURL; changed = true; }
            if (changed) {
                const display = buildDisplayMessage({ type: 'music', from: talk.from, music: m, playlist: talk.playlist });
                if (display) talk.message = display;
            }
        } catch { /* 忽略 */ }
    }

    /**
     * 进入房间时直接载入房间内已有消息（参考 drrr-bot-share 的 rewind 历史逻辑）：
     * 只写入聊天记录并通知面板刷新，不触发 AI / 音乐 / 指令 / 黑名单 / 未读角标。
     * @param {Array} talks 原始 talk 列表（room.talks 或 socket rewind 补发）
     * @param {object} room 当前房间对象
     * @returns {number} 实际新增的历史消息条数
     */
    _loadRoomHistory(talks, room, opts = {}) {
        if (!Array.isArray(talks) || !talks.length) return 0;
        if (this.mode !== 'online' && this.mode !== 'half') return 0;
        const targetRoom = room || this.client.room;
        if (!targetRoom) return 0;
        const known = new Set();
        for (const l of (this.ai.chatLogs || [])) {
            if (l && l.id) known.add(String(l.id));
        }
        const logs = this.ai.chatLogs || [];
        const addedEntries = [];
        const ordered = talks
            .filter(t => t && t.id)
            .slice()
            .sort((a, b) => ((Number(a.time) || 0) - (Number(b.time) || 0)));
        let added = 0;
        for (const raw of ordered) {
            const id = String(raw.id);
            if (known.has(id)) { this.rememberTalkId(id); continue; }
            // 先标记已见：被跳过的系统事件也不应在后续快照里被当成新消息处理
            this.rememberTalkId(id);
            if (HISTORY_SKIP_TYPES.has(raw.type)) continue;
            let talk;
            try { talk = this.toTalk(raw); } catch { continue; }
            const ownRoomNotice = !!(talk && talk.self && HISTORY_SELF_VISIBLE_TYPES.has(talk.type));
            if (!talk || ((talk.self || raw.self) && !ownRoomNotice)) continue;
            if (this._isOptimisticEchoDuplicate(talk, logs)) { known.add(id); continue; }
            if (talk.type === 'me' && talk.systemMe) continue;
            // join/leave 等原始 message 可能为空，由 ai.handleTalk 按 from.name 补成可读文案；
            // 其它连 rawMessage/music 都没有的事件仍按旧逻辑跳过。
            if (!talk.message && !talk.rawMessage && !talk.music && !HISTORY_FALLBACK_TEXT_TYPES.has(talk.type)) continue;
            try {
                if (talk.type === 'music' && talk.music && typeof talk.music === 'object') {
                    this._enrichMusicTalk(talk, targetRoom);
                }
                if (talk.from && (talk.from.id || talk.from.name)) {
                    const cid = this.colorRoomId(targetRoom);
                    if (cid) {
                        const c = this.colorBook.assign(cid, talk.from);
                        talk.from.color = c;
                        talk.color = c;
                    }
                }
                const beforeLen = logs.length;
                this.ai.handleTalk(talk, targetRoom, { recordOnly: true, history: ownRoomNotice })
                    .catch(e => this.ai.logLine(`❌ 载入历史消息异常：${e.message}`));
                // handleTalk 在首个 await 之前已同步 pushChatLog；取出新追加的条目，稍后按时间合并进正确位置
                const pushed = logs.length > beforeLen ? logs.slice(beforeLen) : [];
                if (pushed.length) {
                    addedEntries.push(...pushed);
                    known.add(id);
                    added++;
                }
            } catch (e) {
                this.ai.logLine(`❌ 载入历史消息异常：${e.message}`);
            }
        }
        if (addedEntries.length) {
            try {
                mergeHistoryEntriesIntoChatLogs(logs, addedEntries, this._currentVisitSelfJoinId || '');
                // 同一房间可能已有多次历史进房（多个 self-join 标记）。迟到的 rewind 旧动态不能只停在
                // 最近两个标记之间：合并后再做一次旧历史回溯整理，把它们移回真正对应的旧进房标记之前，
                // 与普通消息按 ts 交错；实时消息仍在各自的标记之后。
                normalizeChatLogHistoryOrder(logs);
                // 兜底：历史载入合并后再清理一次“乐观记录 + 旧 id 回显”重复（保留乐观记录）
                try { dedupeOptimisticEchoes(logs); } catch { /* 忽略 */ }
            } catch { /* 排序失败保留加入结果 */ }
        }
        if (added && !(opts && opts.silent)) this.emit('history', { count: added });
        return added;
    }

    /** Socket 实时消息 */
    handleSocketTalk(t) {
        if (!t || (this.mode !== 'online' && this.mode !== 'half')) return;
        // 能收到本房间的 talk 本身就是仍在房的证据；重连宽限计时器可以直接取消。
        if (this.client && this.client.room && !this._roomConfirmed) this._markRoomConfirmed('socket-talk');
        if (DEBUG_SOCKET) {
            this.ai.logLine(`🐞 WS new-talk id=${t.id || '(无)'} type=${t.type} time=${t.time} from=${t.from ? t.from.name : ''} baseline=${this.needTalkBaseline} seen=${t.id ? this.seenTalkIds.has(t.id) : false}`);
        }
        if (this.needTalkBaseline) {
            // 基线期间不要一律丢弃：只丢“进房前”的历史消息。
            const tm = Number(t.time) || 0;
            if (!tm || tm <= this.joinBaselineTime) {
                if (t.id) this.rememberTalkId(t.id);
                if (DEBUG_SOCKET) this.ai.logLine('🐞 WS new-talk 丢弃：进房前历史消息');
                return;
            }
            if (this._historyGateActive()) { this._bufferLiveTalk(t); return; }
        } else if (this._historyGateActive()) {
            const tm = Number(t.time) || 0;
            if (!tm || tm <= this.joinBaselineTime) {
                if (t.id) this.rememberTalkId(t.id);
                if (DEBUG_SOCKET) this.ai.logLine('🐞 WS new-talk 丢弃：进房前历史消息');
                return;
            }
            this._bufferLiveTalk(t);
            return;
        }
        this.processTalk(t, this.client.room);
    }

    /** Socket rewind 补发：首次进房时作为房间历史载入；短暂断线重连时按实时消息补收 */
    handleSocketRewind(talks) {
        if (!Array.isArray(talks) || !talks.length) return;
        if (this.mode !== 'online' && this.mode !== 'half') return;
        // 历史补发期间不逐条切 np：只记录时间最新的一条，等 rewind-done 统一应用，避免旧歌把正在播的歌切回去。
        this._collectRewindNpCandidate(talks);
        if (this._socketHistoryLoading) {
            // 服务端会分多批推送 rewind；这里只累计、不逐批通知面板，rewind-done 时统一刷新
            this._socketHistoryChunks++;
            this._socketHistoryAdded += this._loadRoomHistory(talks, this.client.room, { silent: true });
            return;
        }
        this._rewindNpDepth = (this._rewindNpDepth || 0) + 1;
        try {
            for (const t of talks) this.handleSocketTalk(t);
        } finally {
            this._rewindNpDepth = Math.max(0, (this._rewindNpDepth || 1) - 1);
        }
    }

    /** Socket 控制事件（被踢/房间消失/断线等） */
    handleSocketControl(kind, data) {
        if (kind === 'disconnected') {
            if (this.musicProvider) this.musicProvider.onSocketDisconnected();
            this._roomConfirmed = false;
            this._clearRoomVerifyTimer();
            this._rewindNpCandidate = null;
            if (!this.stopped && this._isActive() && this.client.room) this.pollState.status = 'yellow';
            return;
        }
        if (kind === 'connected') {
            if (this.musicProvider) this.musicProvider.onSocketConnected();
            if (!this.stopped && this._isActive() && this.client.room) {
                // connected 只说明 Socket.IO 会话建立，不代表仍在房；等 in-room/rewind-done，超时才做一次快照。
                this._roomConfirmed = false;
                this._scheduleRoomVerify('connected', SOCKET_ROOM_VERIFY_GRACE_MS);
            }
            return;
        }
        if (kind === 'in-room') {
            if (!this.stopped && this._isActive() && this.client.room) {
                const got = extractInRoomId(data);
                const want = this.exactRoomId(this.client.room);
                if (!got || !want || got === want) {
                    // 正向信号：取消旧宽限，但从 in-room 到 rewind-done 之间仍允许短暂等待补发。
                    this._scheduleRoomVerify('in-room-await-rewind', SOCKET_ROOM_VERIFY_GRACE_MS);
                } else {
                    this._scheduleRoomVerify('in-room-mismatch', 500);
                }
            }
            return;
        }
        if (kind === 'version-update') {
            this.socketBlocked = true;
            this._roomConfirmed = false;
            this._clearRoomVerifyTimer();
            if (this.client.room) this.pollState.status = 'red';
            return;
        }
        if (kind === 'reload') {
            this.requestRelogin('🔄 服务器要求重新加载，正在重新登录并回房');
            return;
        }
        if (kind === 'rewind-done') {
            const wasHistory = this._socketHistoryLoading;
            const added = this._socketHistoryAdded;
            const chunks = this._socketHistoryChunks;
            this._socketHistoryLoading = false;
            this._socketHistoryAdded = 0;
            this._socketHistoryChunks = 0;
            if (wasHistory) {
                const gate = this._histGate;
                const curKey = this._roomBucketKey(this.client.room) || '';
                if (gate && gate.done && gate.key === curKey) {
                    // 历史门控已由 2 秒兜底完成：迟到的 rewind 已按时间合并到进房标记之前，
                    // 这里通知面板重新拉取一次（会保留未落定的实时消息），让补到的历史立刻显示出来。
                    if (added) {
                        this.ai.logLine(`📥 实时连接补载房间历史消息 ${added} 条`);
                        this.emit('history', { count: added });
                    }
                } else if (gate && !gate.done && gate.key === curKey) {
                    if (added) this.ai.logLine(`📥 实时连接补载房间历史消息 ${added} 条`);
                    this._finalizeRoomHistory(gate, 'rewind-done');
                } else if (added) {
                    this.ai.logLine(`📥 实时连接补载房间历史消息 ${added} 条`);
                    this.emit('history', { count: added });
                } else if (chunks) {
                    this.ai.logLine(`👀 实时连接历史补发（已存在或无可见消息，未重复记录）`);
                }
            }
            const cand = this._rewindNpCandidate;
            this._rewindNpCandidate = null;
            if (cand && cand.music && this.client.room) {
                const cur = this.client.room.np || this.client.room.music || null;
                // 如果实时链路已经先带来更新的歌，不能被随后到达的旧 rewind 回切。
                if (!cur || npTimeOf(cand.music) >= npTimeOf(cur)) {
                    this._applyNpObservation(cand.music, { source: 'rewind' });
                }
            }
            this._markRoomConfirmed('rewind-done');
            this.pollState.failCount = 0;
            return;
        }
        if (kind === 'leave' || kind === 'room-not-exist' || kind === 'not-in-any-room') {
            const reason = data && (data.reason || data.message) ? String(data.reason || data.message) : '';
            if (this.stopped || !this._isActive()) return;
            this._handleRoomAbsent('socket', reason);
        }
    }

    /** 进入房间后启动/保持实时连接 */
    ensureSocket(room) {
        if (this.socketBlocked) return;
        if (!room) {
            if (this.socket.running) { this.socket.stop(); this.socketStartedRoomId = null; }
            return;
        }
        const roomId = room.roomId || room.id;
        if (!roomId) return;
        if (this.socket.running && this.socketStartedRoomId === roomId) return;
        const newest = this._newestTalkTime(room);
        this.joinBaselineTime = newest;   // 面板进房/换房时也建立“进房前”时间基线
        this.socketStartedRoomId = roomId;
        // 参照 drrr-bot-share：首次进房/换房时用 last_time=1 连接，让服务端 rewind 补发房间内最近的历史消息；
        // 之后断线重连沿用已更新的 last_time，只补收离线期间的消息
        this._socketHistoryLoading = true;
        this.socket.start(roomId, 1);
    }

    /**
     * 一次性房间快照：显式启动/重连校验/进房确认失败时才调用。
     * - 单飞：同一运行时的并发调用复用同一个 Promise；
     * - 防抖由调用方（重连宽限/进房流程）保证，不设周期计时器；
     * - 仅对 429/瞬时网络错误做有限退避重试（最多 maxAttempts 次，默认一次）。
     */
    async refreshRoomSnapshot({ reason = 'manual', maxAttempts = 1, retryDelaysMs = ROOM_SNAPSHOT_RETRY_DELAYS_MS, timeoutMs = 12000, handleAbsent = true } = {}) {
        if (this.stopped || !this._isActive()) return { ok: false, code: 'NOT_ACTIVE' };
        if (this._snapshotInFlight) return this._snapshotInFlight;
        const attempts = Math.max(1, Math.min(3, Number(maxAttempts) || 1));
        const delays = Array.isArray(retryDelaysMs) ? retryDelaysMs : [];
        const p = (async () => {
            const epochAtStart = this._roomStateEpoch;
            let lastErr = null;
            for (let attempt = 0; attempt < attempts; attempt++) {
                if (this.stopped || !this._isActive()) return { ok: false, code: 'NOT_ACTIVE' };
                if (epochAtStart !== this._roomStateEpoch) return { ok: false, code: 'STALE' };
                try {
                    let data;
                    let metaRetries = 0;
                    for (;;) {
                        const metaRevAtStart = this._roomMetaRev || 0;
                        data = await this.client.roomJSON(true, { keepRoomOnHtml: true, timeoutMs });
                        if ((this._roomMetaRev || 0) === metaRevAtStart) break;
                        if (metaRetries++ < 2) continue;
                        if (data && data.room && typeof data.room === 'object') {
                            this._applyRoomMetaPatchToRoom(data.room, this._lastRoomMetaPatch || {});
                        }
                        break;
                    }
                    if (this.stopped || !this._isActive()) return { ok: false, code: 'NOT_ACTIVE' };
                    if (epochAtStart !== this._roomStateEpoch) return { ok: false, code: 'STALE' };
                    this.pollState.lastPollAt = Date.now();
                    this._noteSnapshotSuccess();
                    const room = data && data.room;
                    this.client.room = room || null;
                    this._alignWelcomeRoom(room);
                    this.pollState.inRoom = !!room;
                    if (!room) {
                        this.pollState.status = 'yellow';
                        if (handleAbsent) this._handleRoomAbsent('snapshot', reason);
                        else this._clearLocalRoomState();
                        return { ok: true, room: false, absent: true };
                    }
                    this.pollState.status = this.mode === 'online' ? 'green' : 'gray';
                    this._applyRoomSnapshot(data, { reason });
                    return { ok: true, room: true };
                } catch (e) {
                    lastErr = e;
                    if (this._is429Error(e)) {
                        this.pollState.failCount++;
                        this.pollState.lastError = String((e && e.message) || e);
                        const ra = Math.max(0, Number(e.retryAfterMs) || 0);
                        const wait = Math.min(10000, Math.max(1000, ra || 1500 * (attempt + 1)));
                        if (attempt < attempts - 1) {
                            this.ai.logLine(`⏳ 房间快照 429 限流，${Math.round(wait / 1000)} 秒后重试（${attempt + 1}/${attempts}）`);
                            await sleep(wait);
                            continue;
                        }
                        this.ai.logLine(`⏳ 房间快照 429 限流，本次 ${attempts} 次尝试后停止重试`);
                        this.pollState.status = 'red';
                        return { ok: false, code: 'RATE_LIMITED', error: String((e && e.message) || e) };
                    }
                    const status = Number(e && e.status);
                    const authFail = (e && e.code === 'ROOM_HTTP') && (status === 401 || status === 403
                        || /HTTP\s+(401|403)\b/.test(String((e && e.message) || '')));
                    if (authFail) {
                        this._invalidateSessionForSnapshot(e);
                        return { ok: false, code: 'AUTH', error: String((e && e.message) || e) };
                    }
                    const transient = !!(this.client && typeof this.client._isTransientRoomError === 'function'
                        && this.client._isTransientRoomError(e));
                    if (transient) {
                        this.pollState.failCount++;
                        this.pollState.lastError = String((e && e.message) || e);
                        if (attempt < attempts - 1) {
                            const wait = Math.max(0, Number(delays[attempt]) || 1500 * (attempt + 1));
                            this.ai.logLine(`⚠️ 读取房间快照失败（${String((e && e.message) || e).slice(0, 80)}），${Math.round(wait / 1000)} 秒后重试（${attempt + 1}/${attempts}）`);
                            await sleep(wait);
                            continue;
                        }
                        this._handleSnapshotTransientFailure(e);
                        return { ok: false, code: 'TRANSIENT', error: String((e && e.message) || e) };
                    }
                    this.pollState.failCount++;
                    this.pollState.lastError = String((e && e.message) || e);
                    this.pollState.status = 'red';
                    this.ai.logLine(`⚠️ 读取房间快照失败：${String((e && e.message) || e).slice(0, 120)}`);
                    return { ok: false, code: 'ERROR', error: String((e && e.message) || e) };
                }
            }
            return { ok: false, code: 'ERROR', error: String((lastErr && lastErr.message) || lastErr || '房间快照失败') };
        })();
        this._snapshotInFlight = p;
        p.finally(() => { if (this._snapshotInFlight === p) this._snapshotInFlight = null; }).catch(() => { });
        return p;
    }

    _invalidateSessionForSnapshot(e) {
        this.pollState.status = 'red';
        this.pollState.lastError = String((e && e.message) || e);
        this.ai.logLine(`🔐 ${this.pollState.lastError} —— 登录会话已失效，将自动重新登录`);
        this.requestRelogin('');
    }

    _handleSnapshotTransientFailure(e) {
        const code = String((e && e.code) || '');
        if (/ROOM_HTML|LOUNGE_HTML/.test(code)) {
            this.roomHtmlFailures++;
            if (this.roomHtmlFailures < 3) {
                this.ai.logLine(`⚠️ ${e.message}（第 ${this.roomHtmlFailures}/3 次，保留会话等待下一次显式确认）`);
            } else {
                this.roomHtmlFailures = 0;
                this.ai.logLine(`⚠️ ${e.message} —— 连续 3 次异常，将自动重新登录并回到房间`);
                this.requestRelogin('');
                return;
            }
        } else if (this.pollState.failCount === 1 || this.pollState.failCount % 15 === 0) {
            this.ai.logLine(`⚠️ 房间快照失败(${this.pollState.failCount})：${this.pollState.lastError}`);
        }
        this.pollState.status = 'red';
    }

    /** 把一份成功快照应用到当前房间运行态（只由 refreshRoomSnapshot 调用） */
    _applyRoomSnapshot(data, { reason = 'snapshot' } = {}) {
        const room = data && data.room;
        if (!room) return;
        this._rewindNpCandidate = null;
        const roomId = this.roomKey(room);
        // 快照发现已处于另一个房间（如被换房/房间重建）：切换记录分桶并插入醒目的房间分隔
        if (this.client.room) {
            if (this.activeRoomKey !== roomId) this._activateRoomBucket(room, { announce: true, switched: true });
            else if ((room.name || '') !== this.activeRoomName) this._activateRoomBucket(room, { announce: false });
        }

        // ---- 收集本轮新 talk（id 为十六进制字符串，Set 去重）；按服务器时间升序处理，保证与网页端顺序一致 ----
        const talks = room.talks || [];
        const fresh = [];
        const gating = this._historyGateActive();
        for (const t of talks) {
            if (!t.id) continue;
            if (this.seenTalkIds.has(t.id)) continue;
            if (gating) {
                const tm = Number(t.time) || 0;
                if (!tm || tm <= this.joinBaselineTime) { this.rememberTalkId(t.id); continue; }
                this._bufferLiveTalk(t);
            } else if (!this.needTalkBaseline) {
                fresh.push(t);
            }
        }
        fresh.sort((a, b) => ((Number(a.time) || 0) - (Number(b.time) || 0)));

        // ---- 用户列表与名字颜色（同主色后来者用同色相变体；按账号+房间持久化） ----
        const users = room.users || [];
        if (this.client.profile) {
            this.client.profile.color = this.colorBook.assign(roomId, this.client.profile);
        }
        for (const u of users) { this.colorBook.assign(roomId, u); this._rememberUser(u); }
        if (room.host) { room.host.color = this.colorBook.assign(roomId, room.host); this._rememberUser(room.host); }
        let joinLeaveEvents = [];
        if (!this.needTalkBaseline && !gating && this.lastUsers) {
            joinLeaveEvents = this.diffUsers(this.lastUsers, users);
        }
        this.lastUsers = users;

        // 首次进入房间 / 重新进房：直接把房间内已有消息载入聊天记录与面板（只记录，不触发 AI / 指令）
        if (this.needTalkBaseline) {
            this.needTalkBaseline = false;
            this._reconcilePresenceStates(room, users);
            if (!this._historyGateActive()) {
                // 进房确认 GET 遇 520/429 时 _afterEnterRoom 拿不到 room，没建门控；快照恢复后在这里补建，
                // 让本次恢复期间的历史/新消息落在新的 self-join 标记之前，而不是旧访问的时间段里。
                this._beginRoomHistoryGate(room);
            } else {
                const loaded = this._loadRoomHistory(talks, room);
                for (const t of talks) if (t && t.id) this.rememberTalkId(t.id);
                if (loaded) {
                    this.ai.logLine(`📥 已进入房间，直接载入房间内已有消息 ${loaded} 条`);
                } else {
                    this.ai.logLine(`👀 已建立消息基线（跳过 ${talks.length} 条已有事件，监听启动）`);
                }
            }
        } else {
            // talk 事件（消息/私聊/管理操作等）
            for (const t of fresh) {
                if (this.mode !== 'online' && this.mode !== 'half') break;
                this.processTalk(t, room);
            }
            // 差分出的 join/leave（若服务端 join/leave talk 已处理过，这里会去重跳过）
            for (const ev of joinLeaveEvents) {
                if (this.mode !== 'online' && this.mode !== 'half') break;
                const evFamily = this._presenceFamily(ev.kind);
                if (!evFamily) continue;
                const want = evFamily === 'join' ? 'present' : 'absent';
                if (this._getPresenceState(room, ev.user) === want) {
                    if (DEBUG_SOCKET) this.ai.logLine(`🐞 差分事件丢弃：重复 ${ev.kind}（${evFamily}）${ev.user.name}`);
                    continue;
                }
                this._setPresenceState(room, ev.user, want);
                this._markPresence(evFamily, ev.user);
                const talk = {
                    id: 'diff-' + ev.kind + '-' + ev.user.id + '-' + Date.now(),
                    type: ev.kind,
                    message: ev.kind === 'join'
                        ? `👉 ${ev.user.name} 加入了房间`
                        : `👈 ${ev.user.name} 离开了房间`,
                    from: {
                        id: ev.user.id, name: ev.user.name, icon: ev.user.icon,
                        tripcode: ev.user.tripcode || '', device: ev.user.device || '',
                        color: this.colorBook.assign(roomId, ev.user)
                    },
                    to: '', secret: false, loudness: null,
                    time: Date.now(),
                    self: false
                };
                this.rememberTalkId(talk.id);
                this.emit('talk', talk);
                this.ai.handleTalk(talk, room, { recordOnly: this.mode === 'half' }).catch(e => this.ai.logLine(`❌ 事件处理异常：${e.message}`));
            }
        }

        // 房间/成员/NP 变化时推送状态
        const sig = JSON.stringify([
            room.name, room.total, room.limit, room.description || '', room.host && room.host.id,
            (users || []).map(u => [u.id, u.name, u.icon, u.device || '']),
            (room.talks && room.talks.length) || 0,
            (room.np || room.music) ? [(room.np || room.music).id, (room.np || room.music).name, (room.np || room.music).playURL, (room.np || room.music).url, (room.np || room.music).time, (room.np || room.music).duration] : null
        ]);
        if (sig !== this.lastStateSig) {
            this.lastStateSig = sig;
            this.pushState();
        }

        // NP 观察与广播统一走一次入口；快照/事件之外的重复确认只延长新鲜度。
        this._applyNpObservation(room.np || room.music || null, { source: reason });
        // 维持实时连接（消息实时推送 + 断线重连），并标记本次快照确认了房间资格。
        this.ensureSocket(room);
        this._markRoomConfirmed('snapshot');
        // 欢迎语/房主设置只按“进房一次”读取；失败由自身有限退避计时器重试，不阻塞快照。
        this._syncRoomWelcome(room).catch(() => { });
    }

    // ---------------- 登录 / 进房（在线与挂起共用） ----------------
    /** 同一账号同时只解一次登录 PoW；自动重试与手动进房共用同一个 Promise */
    _loginShared(priority) {
        // 手动进房触发的登录可以把排队中的自动登录提升优先级（在真正分配 PoW 名额时才取值）
        if (priority) this._loginPriority = Math.max(this._loginPriority || 0, priority);
        if (this._loginInFlight) return this._loginInFlight;
        const p = (async () => {
            await this.client.login({ priority: () => this._loginPriority || 2 });
            this.pollState.loggedIn = true;
            this.loginBlockedUntil = 0;
            this._roomProbeDone = false;
            this._lastRoomCheckAt = 0;
            // 重登得到新会话，旧实时连接需要关闭
            if (this.socket.running) { this.socket.stop(); this.socketStartedRoomId = null; }
            this.lastStateSig = '';
            this.pushState();
        })();
        this._loginInFlight = p;
        const clear = () => {
            if (this._loginInFlight === p) {
                this._loginInFlight = null;
                this._loginPriority = 0;
            }
        };
        p.then(clear, clear);
        return p;
    }

    async _ensureLoggedIn() {
        if (this.client.profile && this.client.sessionValid) return true;
        const accName = String((this.cfg.account || {}).name || '').trim();
        if (!accName || accName.length > 10) {
            if (Date.now() - this._lastConfigWarnAt > 30000) {
                this._lastConfigWarnAt = Date.now();
                this.ai.logLine('⏳ 等待有效账号配置（用户名 ≤10 字符，可在面板「配置 → 账号」里填写并保存）');
            }
            return false;
        }
        if (Date.now() < this.loginBlockedUntil) return false;
        try {
            await this._loginShared();
            return true;
        } catch (e) {
            this.pollState.loggedIn = false;
            this.loginBlockedUntil = Date.now() + 60000;
            this.ai.logLine(`❌ 登录失败：${e.message} —— 60 秒后重试`);
            return false;
        }
    }

    async _ensureInRoom() {
        if (this.client.currentRoom) return true;
        if (this._suppressAutoJoin) return false;   // 已通过 /leave 主动离房，等待手动进房或重启
        if (this._joinInFlight) return false;   // 手动/自动进房正在求解 PoW，不重复发起
        // 恢复会话后先问一下服务器：可能仍然在房间里（避免白白重新解进房 PoW）
        // 每个会话只做一次有效探测；结果为空且没有自动回房路径时直接待机，不再周期空转。
        if (this.client.sessionValid && this.client.jar.hasSession() && !this._roomProbeDone
            && Date.now() - (this._lastRoomCheckAt || 0) > 30000) {
            this._lastRoomCheckAt = Date.now();
            try {
                // 探测与一次性快照共用瞬时故障有限退避；401/403 快速失败后按会话失效处理。
                const st = typeof this.client._roomJSONRetry === 'function'
                    ? await this.client._roomJSONRetry(true, {
                        keepRoomOnHtml: true, timeoutMs: 12000, retryDelaysMs: ROOM_SNAPSHOT_RETRY_DELAYS_MS
                    })
                    : await this.client.roomJSON(true, { keepRoomOnHtml: true });
                this._noteSnapshotSuccess();
                if (st && st.room) {
                    this._roomProbeDone = true;
                    this._afterEnterRoom();
                    this.pollState.loggedIn = true;
                    return true;
                }
                this._roomProbeDone = true;
                if (!this._canAutoJoinNow()) {
                    this._noteRoomAbsent('probe');
                    return false;
                }
            } catch (e) {
                const authFail = !!(e && e.code === 'ROOM_HTTP' && /HTTP\s+(401|403)\b/.test(String(e.message || '')));
                if (authFail) {
                    this.client.sessionValid = false;
                    this.ai.logLine(`🔐 房间探测会话失效：${String((e && e.message) || e).slice(0, 100)} —— 将重新登录`);
                } else {
                    this.ai.logLine(`⚠️ 房间探测失败：${String((e && e.message) || e).slice(0, 100)}`);
                }
                if (/ROOM_HTML/.test((e && e.code) || '')) {
                    this.roomHtmlFailures++;
                    if (this.roomHtmlFailures >= 3) this.client.sessionValid = false;
                }
                // 探测失败不能沿用“本轮会话已探测”门槛；否则下一次 5s 重试会跳过探测，
                // 无目标房间的账号也不会再排重试。清掉门槛后由统一驱动退避重新探测。
                this._roomProbeDone = false;
                this._lastRoomCheckAt = 0;
                this._scheduleDriveRetry('房间探测', undefined);
                return false;
            }
        }
        const roomCfg = this.cfg.room || {};
        const hasTarget = !!(roomCfg.id || roomCfg.name || roomCfg.autoJoinFirstRoom);
        const shouldAttempt = hasTarget && (!this.joinAttemptedOnce || roomCfg.autoRejoin !== false);
        const joinGapMs = this.forceRejoin ? 5000 : 60000;
        if (!shouldAttempt || Date.now() - this.lastJoinAttempt <= joinGapMs) return false;
        this.lastJoinAttempt = Date.now();
        if (this.forceRejoin) this.forceRejoin = false;
        try {
            if (await this.joinConfiguredRoom()) {
                this.joinAttemptedOnce = true;
                return true;
            }
        } catch (e) {
            if (e.code === 'POW_PREEMPTED') {
                // 被手动进房抢占线程：不算失败，稍后自动重试（不冷却 60 秒）
                this.ai.logLine('⏸ 自动进房 PoW 被手动进房抢占，稍后自动重试');
                this.lastJoinAttempt = 0;
                return false;
            }
            this.ai.logLine(`❌ 进房失败：${e.message}`);
            if (e.code === 'JOIN_REJECTED' && /相同名称|同名/.test(e.message || '')) {
                // 同名残留：断开旧实时连接，5 秒后快速重试（不干等 60 秒）
                if (this.socket.running) { this.socket.stop(); this.socketStartedRoomId = null; }
                this.forceRejoin = true;
            }
            if (/LOUNGE_HTML/.test(e.code || '') || /401|403/.test(e.message || '')) {
                this.client.sessionValid = false;
            }
        }
        return false;
    }

    // ---------------- 在线 / 半静默判定 ----------------
    _isActive() { return this.mode === 'online' || this.mode === 'half'; }

    /** 历史消息发送者没有颜色时，按头像主色补分配（持久化到 colors.json，重进/重启一致） */
    _mapLogEntry(l, idx, roomId) {
        const entry = mapLogEntry(l, idx);
        const from = entry.from;
        if (from && (from.id || from.name) && from.name !== '系统') {
            const rid = roomId !== undefined && roomId !== null ? String(roomId) : this.colorRoomId();
            if (rid) {
                const c = this.colorBook.assign(rid, from);
                entry.from = { ...from, color: c };
                entry.color = c;
            } else {
                // 尚未进房时只做展示色，不写进任何房间的持久化颜色表
                const fallback = from.color || (from.icon ? iconBaseColor(from.icon) : '');
                if (fallback) {
                    entry.from = { ...from, color: fallback };
                    entry.color = fallback;
                }
            }
        }
        // 兼容本次更新前已落盘的旧记录：当时 roll/kick/ban/unban 只保存了目标名字 toName，
        // 若该成员仍在本进程成员缓存里（例如刚进房就查看历史），补上结构化的 toUser 供点击看 TC。
        if (!entry.toUser && entry.toName && ['roll', 'kick', 'ban', 'unban'].includes(entry.type)) {
            const known = this._findKnownUser({ name: entry.toName });
            if (known) entry.toUser = { ...known };
        }
        if (entry.from && !entry.from.tripcode && entry.from.name && entry.from.name !== '系统') {
            const known = this._findKnownUser(entry.from);
            if (known && known.tripcode) entry.from = { ...entry.from, tripcode: known.tripcode };
        }
        return entry;
    }

    // ---------------- 快照 / 历史 / 导出 ----------------
    formatLogEntry(l, idx) { return this._mapLogEntry(l, idx); }

    /** 按房间键取日志桶（不传 = 当前活跃房间）；找不到返回 null */
    _resolveHistoryBucket(roomKey) {
        const key = roomKey ? String(roomKey) : '';
        if (!key || key === this.activeRoomKey) {
            return { key: this.activeRoomKey, logs: this.ai.chatLogs || [], name: this.activeRoomName || '' };
        }
        let meta = this.chatIndex.rooms[key];
        if (!meta) return null;
        let arr = this.roomLogs.get(key);
        if (!arr) {
            arr = loadJSONFile(path.join(this.chatDir, meta.file || roomLogFileName(key)), []);
            if (!Array.isArray(arr)) arr = [];
            this.roomLogs.set(key, arr);
        }
        return { key, logs: arr, name: meta.name || meta.id || key };
    }

    recentHistory(limit = 120) {
        const logs = this.ai.chatLogs || [];
        const start = Math.max(0, logs.length - limit);
        const roomId = this.colorRoomId();
        return logs.slice(start).map((l, i) => this._mapLogEntry(l, start + i, roomId));
    }

    getHistory({ beforeTs = 0, before = null, limit = 100, room = '' } = {}) {
        const bucket = this._resolveHistoryBucket(room);
        const logs = bucket ? bucket.logs : [];
        const lim = Math.max(1, Math.min(500, Number(limit) || 100));
        const total = logs.length;
        const hasCursor = before !== null && before !== undefined && before !== '' && Number.isFinite(Number(before));
        let start, end;
        if (hasCursor) {
            // 索引游标：稳定、不受同一毫秒多条记录影响
            end = Math.max(0, Math.min(total, Math.floor(Number(before))));
            start = Math.max(0, end - lim);
        } else if (Number(beforeTs) > 0) {
            // 兼容旧的时间游标
            let idx = -1;
            for (let i = total - 1; i >= 0; i--) {
                if ((Number(logs[i] && logs[i].ts) || 0) < Number(beforeTs)) { idx = i; break; }
            }
            if (idx < 0) return { items: [], hasMore: false, oldestTs: 0, beforeIdx: 0, total, room: bucket ? bucket.key : '' };
            end = idx + 1;
            start = Math.max(0, end - lim);
        } else {
            end = total;
            start = Math.max(0, total - lim);
        }
        const out = [];
        const roomId = bucket && bucket.key ? bucket.key : this.colorRoomId();
        for (let i = start; i < end; i++) out.push(this._mapLogEntry(logs[i], i, roomId));
        const hasMore = start > 0 && out.length > 0;
        return { items: out, hasMore, oldestTs: out.length ? out[0].ts : 0, beforeIdx: start, total, room: bucket ? bucket.key : '' };
    }

    exportText(roomKey = '') {
        const bucket = this._resolveHistoryBucket(roomKey);
        const logs = bucket ? bucket.logs : [];
        const lines = [];
        let prevDay = '';
        for (const l of logs) {
            const content = String((l && l.content) || '');
            let row;
            if (!l) row = content;
            else {
                const dayKey = dayKeyOfLog(l);
                if (dayKey && dayKey !== prevDay) {
                    lines.push(`---------- ${fmtDayKeyCN(dayKey) || dayKey} ----------`);
                    prevDay = dayKey;
                }
                const time = l.time || (l.ts ? new Date(l.ts).toLocaleTimeString('zh-CN', { hour12: false }) : '');
                const who = (l.from && l.from.name) || '系统';
                const raw = rawLogMessage(l);
                const display = formatLogMessage(l);
                if (display === raw && content) row = content;   // 普通消息/已经可读的记录原样导出
                else {
                    const body = String(display || '').replace(/\n+/g, ' ').trim();
                    const m = content.match(/^(\[[^\]]*\]\s*[^:：]*[:：]\s?)/);
                    if (m) row = m[1] + body;
                    else row = `[${time}] ${who}: ${body}`;
                }
            }
            lines.push(row);
        }
        const roomLabel = bucket && bucket.name ? ` · ${bucket.name}` : '';
        return `=== Denpara 聊天日志（${this.label}${roomLabel}） ===\n${new Date().toLocaleString()}\n\n` + lines.join('\n');
    }

    /**
     * 查看器格式导出：JSON，含头像颜色 / 名字 / Tripcode / 设备 / 时间 / 消息类型 / 私聊 / 轻言轻语 / 系统事件
     * 结构与 data/accounts/<id>/chatlogs/room-*.json 兼容并补充 from.color，可由聊天记录查看器（temp-log-viewer.js）直接导入
     */
    exportRich(roomKey = '') {
        const bucket = this._resolveHistoryBucket(roomKey);
        const logs = bucket ? bucket.logs : [];
        try { dedupeOptimisticEchoes(logs); } catch { /* 查看器导出前兜底去重 */ }
        const rid = bucket && bucket.key ? String(bucket.key) : this.colorRoomId();
        const out = [];
        const dateSeparators = [];
        let prevDay = '';
        for (let i = 0; i < logs.length; i++) {
            const l = logs[i];
            if (!l) continue;
            const m = this._mapLogEntry(l, i, rid);
            const dayKey = dayKeyOfLog(l) || (m.ts ? dayKeyOfLog(m) : '');
            if (dayKey && dayKey !== prevDay) {
                dateSeparators.push({ date: dayKey, label: fmtDayKeyCN(dayKey) || dayKey, beforeIndex: out.length });
                prevDay = dayKey;
            }
            const from = m.from && (m.from.id || m.from.name) ? {
                id: m.from.id || '',
                name: m.from.name || '',
                icon: m.from.icon || '',
                tripcode: m.from.tripcode || '',
                device: m.from.device || m.device || '',
                color: m.from.color || m.color || ''
            } : null;
            const e = {
                ts: m.ts || 0,
                date: m.date || '',
                dateKey: dayKey || '',
                time: m.time || '',
                type: m.type || 'message',
                from,
                message: m.message != null ? m.message : '',
                self: !!m.self,
                device: m.device || (from && from.device) || ''
            };
            if (m.to) e.to = m.to;
            if (m.toName) e.toName = m.toName;
            // 查看器搜索 TC 时也要能匹配被操作/私聊对象；导出 JSON 向后兼容地多带该字段
            if (m.toUser && typeof m.toUser === 'object') {
                e.toUser = {
                    id: m.toUser.id || '',
                    name: m.toUser.name || '',
                    icon: m.toUser.icon || '',
                    tripcode: m.toUser.tripcode || '',
                    device: m.toUser.device || ''
                };
            }
            if (m.secret) e.secret = true;
            if (m.loudness !== undefined && m.loudness !== null) e.loudness = m.loudness;
            if (m.url) e.url = m.url;
            if (m.music) e.music = m.music;
            if (m.playlist) e.playlist = m.playlist;
            out.push(e);
        }
        return {
            format: 'drrr-chatlog-v1',
            app: 'Denpara',
            account: this.label || this.id || '',
            roomName: (bucket && bucket.name) || '',
            roomKey: (bucket && bucket.key) || '',
            exportedAt: Date.now(),
            count: out.length,
            dateSeparators,
            logs: out
        };
    }

    snapshot() {
        const st = this.pollState;
        const room = this.client.room;
        const aiCfg = this.cfg.ai || {};
        const roomId = room ? this.roomKey(room) : '';
        const realRoomId = room ? this.exactRoomId(room) : '';
        const selfIsHost = !!(room && room.host && this.client.profile && room.host.id === this.client.profile.id);
        const colors = roomId ? this.colorBook.roomColors(roomId) : { byId: {}, byName: {} };
        const profile = this.client.profile ? {
            ...this.client.profile,
            color: roomId ? this.colorBook.assign(roomId, this.client.profile) : (this.client.profile.color || '')
        } : null;
        const host = (room && room.host) ? {
            ...room.host,
            room_id: room.host.room_id || room.host.roomId || '',
            color: this.colorBook.assign(roomId, room.host)
        } : null;
        const users = ((room && room.users) || []).map(u => ({
            id: u.id, name: u.name, icon: u.icon, tripcode: u.tripcode || '',
            device: u.device || '',
            room_id: u.room_id || u.roomId || '',
            color: this.colorBook.assign(roomId, u)
        }));
        const rootClient = this.rootConfig.client || {};
        const isBot = this.type === 'bot';
        const maskKey = (k) => (k ? '••••' + String(k).slice(-4) : '');
        const aiSnap = isBot ? {
            type: 'bot',
            enabled: !!aiCfg.enabled,
            autoSend: aiCfg.autoSend !== false,
            meMode: aiCfg.meMode !== false,
            composeMode: normalizeComposeMode(aiCfg.composeMode, aiCfg.meMode !== false),
            model: aiCfg.model || '',
            apiKey: maskKey(aiCfg.apiKey),
            ais: (Array.isArray(aiCfg.ais) ? aiCfg.ais : []).map(a => ({
                ...a,
                provider: { ...(a.provider || {}), apiKey: maskKey(a.provider && a.provider.apiKey) }
            })),
            nicknames: Array.isArray(aiCfg.nicknames) ? aiCfg.nicknames.slice() : [],
            trigger: aiCfg.trigger || {},
            mentionOnly: aiCfg.mentionOnly === true,
            replyOnly: aiCfg.replyOnly === true,
            musicAuthOnly: aiCfg.musicAuthOnly === true,
            cooldownSec: Number(aiCfg.cooldownSec) || 0,
            globalCooldownSec: Number(aiCfg.globalCooldownSec) || 0,
            contextMessages: Number(aiCfg.contextMessages ?? 10),
            maxReplyChars: Number(aiCfg.maxReplyChars ?? 200),
            ignoreStaleSec: Number(aiCfg.ignoreStaleSec) || 0,
            ignoreBots: aiCfg.ignoreBots === true,
            ignoreDM: aiCfg.ignoreDM === true,
            toggles: aiCfg.toggles || {},
            hourlyIntervalMin: aiCfg.hourlyIntervalMin || 30,
            hourlyMode: aiCfg.hourlyMode || 'fixed',
            hourlyJitterMin: Number(aiCfg.hourlyJitterMin ?? 2),
            hourlyStyle: normalizeHourlyStyle(aiCfg.hourlyStyle, aiCfg.meMode !== false ? 'quiet' : 'normal'),
            hourlyMessages: Array.isArray(aiCfg.hourlyMessages) ? aiCfg.hourlyMessages.slice() : [],
            interjectChance: aiCfg.interjectChance,
            interjectAdaptive: aiCfg.interjectAdaptive !== false,
            persona: aiCfg.persona || '',
            prompts: aiCfg.prompts || {},
            bannedWords: aiCfg.bannedWords || '',
            apiBase: aiCfg.apiBase || '',
            diaryTime: aiCfg.diaryTime || '23:57',
            commandAliases: BotCommands.sanitizeCommandAliases(aiCfg.commandAliases),
            commandReplies: BotCommands.sanitizeCommandReplies(aiCfg.commandReplies),
            commandFailureReplies: BotCommands.sanitizeCommandFailureReplies(aiCfg.commandFailureReplies),
            customEvents: BotEvents.sanitizeCustomEvents(aiCfg.customEvents)
        } : {
            type: 'chat',
            enabled: false,
            autoSend: false,
            meMode: aiCfg.meMode === true,
            composeMode: normalizeComposeMode(aiCfg.composeMode, aiCfg.meMode === true),
            apiKey: '',
            model: '',
            nicknames: [],
            toggles: { hourly: !!(aiCfg.toggles && aiCfg.toggles.hourly) },
            hourlyIntervalMin: aiCfg.hourlyIntervalMin || 30,
            hourlyMode: aiCfg.hourlyMode || 'fixed',
            hourlyJitterMin: Number(aiCfg.hourlyJitterMin ?? 2),
            hourlyStyle: normalizeHourlyStyle(aiCfg.hourlyStyle, aiCfg.meMode === true ? 'quiet' : 'normal'),
            hourlyMessages: Array.isArray(aiCfg.hourlyMessages) ? aiCfg.hourlyMessages.slice() : [],
            prompts: {},
            bannedWords: '',
            persona: '',
            diaryTime: ''
        };
        return {
            id: this.id,
            type: this.type,
            label: this.label,
            mode: this.mode,
            npObservedAt: Number(this.npObservedAt) || 0,
            npVersion: Number(this.npVersion) || 0,
            profile,
            loggedIn: st.loggedIn,
            inRoom: !!room,
            room: room ? {
                id: roomId,
                realId: realRoomId,
                name: room.name,
                description: room.description || '',
                welcomeMessage: typeof this.client.roomWelcomeMessage === 'string' ? this.client.roomWelcomeMessage : '',
                welcomeLoaded: !!this.client.roomWelcomeLoaded,
                forbiddenKeyword: selfIsHost && typeof this.client.roomForbiddenKeyword === 'string' ? this.client.roomForbiddenKeyword : '',
                forbiddenKeywordLoaded: !!(selfIsHost && this.client.roomForbiddenKeywordLoaded),
                host,
                total: room.total,
                limit: room.limit,
                np: room.np || room.music || null,
                users,
                selfIsHost,
                // DRRR 原版房间设置（房主面板同步显示）
                djMode: !!(room.djMode ?? room.dj_mode),
                knockLimited: !!(room.knockLimited ?? room.knock_limit ?? room.knockLimit),
                musicFullMode: !!(room.musicFullMode ?? room.music_full_mode)
            } : null,
            colors,
            ai: aiSnap,
            music: {
                autoPlay: this.music ? this.music.cfg.autoPlay !== false : true,
                directMode: this.music ? this.music.cfg.directMode !== false : true,
                fmRoam: this.music ? this.music.cfg.fmRoam === true : false,
                fm: this.music ? this.music.fmStatus : { enabled: false, seed: null, played: 0 },
                provider: this.musicProvider
                    ? this.musicProvider.publicStatus()
                    : { neteaseLoggedIn: false, qqLoggedIn: false },
                np: (room && (room.np || room.music)) || null,
                npObservedAt: Number(this.npObservedAt) || 0,
                npVersion: Number(this.npVersion) || 0,
                queue: this.music && typeof this.music.queueStatus === 'function'
                    ? this.music.queueStatus()
                    : { items: [], count: 0, serverCount: null, unknownCount: 0, updatedAt: 0 },
                favorites: this.musicFavorites.slice(0, 100),
                history: this.musicHistory.slice(0, 100)
            },
            account: {
                id: this.id,
                name: (this.cfg.account || {}).name || '',
                label: this.label,
                type: this.type,
                icon: (this.cfg.account || {}).icon || 'kanra',
                language: (this.cfg.account || {}).language || 'zh-CN',
                device: (this.cfg.account || {}).device || 'desktop',
                hasTripcode: !!(this.cfg.account || {}).tripcode
            },
            targetRoom: {
                id: (this.cfg.room || {}).id || '',
                name: (this.cfg.room || {}).name || '',
                autoJoinFirstRoom: !!(this.cfg.room || {}).autoJoinFirstRoom,
                autoRejoin: (this.cfg.room || {}).autoRejoin !== false
            },
            banlist: this.ai.banlist ? this.ai.banlist.snapshot() : { names: [], ids: [], lines: [], count: 0 },
            members: Members.sanitizeMembers(this.cfg.members),
            memory: {
                historyLen: ((this.ai._mem && this.ai._mem.history) || []).length,
                summaryLen: ((this.ai._mem && this.ai._mem.summary) || '').length,
                profilesCount: Object.keys((this.ai._mem && this.ai._mem.profiles) || {}).length,
                mood: (this.ai._mem && this.ai._mem.mood) || '平静'
            },
            poll: {
                ...st,
                mode: this.mode,
                loggedIn: !!(this.client.profile && this.client.sessionValid),
                inRoom: !!room,
                socketRunning: !!(this.socket && this.socket.running),
                accountId: this.id
            },
            client: {
                pollIntervalMs: normalizePollIntervalMs(this.pollState.pollIntervalMs),
                proxy: publicProxyView(rootClient.proxy),
                panelPort: Number(rootClient.panelPort) || 5151,
                panelHost: rootClient.panelHost || '127.0.0.1',
                syncListen: rootClient.syncListen !== false,
                soundEffects: rootClient.soundEffects !== false,
                muteKnockSound: rootClient.muteKnockSound === true,
                mentionSound: rootClient.mentionSound !== false,
                chatQuote: rootClient.chatQuote !== false,
                useDenparaAvatar: rootClient.useDenparaAvatar === true,
                // 图床配置（全局）：给配置页回填表单用；只有本机面板可见。
                // 请求头值不下发，只给键名（HttpOnly 类凭据原则）；地址本身是公开的专用接口。
                imageHost: (() => {
                    const raw = (rootClient.imageHost && typeof rootClient.imageHost === 'object') ? rootClient.imageHost : null;
                    if (!raw) return undefined;
                    const pub = imageHostPublicView(raw);
                    return {
                        enabled: pub.enabled,
                        type: pub.type,
                        uploadOnPaste: pub.uploadOnPaste,
                        maxBytes: pub.maxBytes,
                        custom: {
                            url: pub.url,
                            method: pub.method,
                            fileField: pub.fileField,
                            extraFields: pub.extraFields,
                            headers: Object.fromEntries(pub.headerKeys.map(k => [k, ''])),
                            respUrlPath: pub.respUrlPath,
                            allowPrivate: pub.allowPrivate
                        },
                        urlTemplate: { value: pub.urlTemplate || '', format: '', field: 'format' }
                    };
                })()
            },
            historyCount: (this.ai.chatLogs || []).length,
            background: normalizeBackground(this.cfg.background),
            avatarPalette: normalizeAvatarPalette(this.cfg.avatarPalette),
            soundEffects: this.cfg.soundEffects !== false,
            unread: this.unread || 0,
            thought: this.ai.thought
        };
    }
}

// ============================================================================
// AccountManager
// ============================================================================
/**
 * 识别旧版/1.2.6ppap 首次启动时自动塞入的空白占位聊天账号。
 * 只有「唯一账号 + acc- id + chat + 空 label/名字/Tripcode」才视为自动占位，
 * 用户真正创建或修改过的聊天账号不会被清理。
 */
function isPristineDefaultChatPlaceholder(acc) {
    if (!acc || typeof acc !== 'object' || acc.type !== 'chat') return false;
    if (!/^acc-/.test(String(acc.id || ''))) return false;
    const label = String(acc.label || '').trim();
    if (label && label !== '聊天账号') return false;
    const a = acc.account && typeof acc.account === 'object' ? acc.account : {};
    if (String(a.name || '').trim() || String(a.tripcode || '').trim()) return false;
    return true;
}

class AccountManager {
    /**
     * @param {{rootDir?:string, dataDir?:string}} [opts]
     */
    constructor(opts = {}) {
        this.rootDir = opts.rootDir || ROOT_DIR;
        this.dataDir = opts.dataDir || path.join(this.rootDir, 'data');
        this.accountsDir = path.join(this.dataDir, 'accounts');
        this.configFile = path.join(this.rootDir, 'config.json');
        this.config = defaultRootConfig();
        this.runtimes = new Map();
        this.musicShares = new Map();   // 跨账号点歌分享信息（用于补全歌名/歌手）
        this.panel = null;
        this._roomNpPublished = new Map(); // 房间级轻量 np 广播节流：roomId -> { sig, at }
        this._npHeartbeatTimer = null;     // 本地 np 新鲜度心跳（纯内存，不访问 DRRR）
        this._loaded = false;
    }

    accountDataDir(id) { return path.join(this.accountsDir, String(id).replace(/[^a-zA-Z0-9_-]/g, '_')); }

    /** 加载配置（必要时把旧单账号 config.json + data/* 迁移到多账号结构） */
    load() {
        if (this._loaded) return this.config;
        ensureDir(this.accountsDir);
        const raw = loadJSONFile(this.configFile, null);
        if (raw && Array.isArray(raw.accounts)) {
            this.config = this._normalizeRoot(raw);
            // 全新安装/旧版 1.2.6ppap 的自动占位账号不能挡住首次登录页：
            // 只有一个空白占位 chat 账号时清空，让前端进入首次登录页。
            if (this.config.accounts.length === 1 && isPristineDefaultChatPlaceholder(this.config.accounts[0])) {
                this.config.accounts = [];
            }
            // 规范化可能迁移了旧字段（如仅回复名单合并、旧版单条播报提示词迁移），立即写回
            this.saveConfig();
        } else if (raw && (raw.account || raw.ai || raw.room)) {
            this.config = this._migrateLegacy(raw);
        } else {
            this.config = defaultRootConfig();
            // 全新安装不预置空白账号：保持 accounts 为空，面板首次打开进入登录页，
            // 由用户输入名字/TC 创建第一个聊天账号（addAccount/POST /api/accounts 缺省仍为 chat）。
            this.saveConfig();
        }
        this._loaded = true;
        return this.config;
    }

    _normalizeRoot(raw) {
        const root = deepMerge(defaultRootConfig(), raw);
        root.version = 2;
        // 旧版默认 pollIntervalMs=2000 实际会被运行时钳到 5000ms；升级后统一迁到新默认 12 秒。
        // 用户通过隐藏设置显式选择的 5000/10000/... 不会被改动。
        if (raw.client && Number(raw.client.pollIntervalMs) === 2000) root.client.pollIntervalMs = DEFAULT_POLL_INTERVAL_MS;
        root.client.pollIntervalMs = normalizePollIntervalMs(root.client.pollIntervalMs);
        root.client.proxy = normalizeProxyConfig(root.client.proxy);
        root.client.useDenparaAvatar = root.client.useDenparaAvatar === true;
        root.accounts = (Array.isArray(root.accounts) ? root.accounts : [])
            .filter(a => a && typeof a === 'object')
            .map(a => {
                if (!a.id) a.id = makeId('acc');
                return normalizeAccountConfig(a);
            });
        // id 去重
        const seen = new Set();
        for (const a of root.accounts) {
            while (seen.has(a.id)) a.id = makeId('acc');
            seen.add(a.id);
        }
        return root;
    }

    _migrateLegacy(raw) {
        const root = defaultRootConfig();
        root.client = deepMerge(root.client, raw.client || {});
        if (Number(root.client.pollIntervalMs) === 2000) root.client.pollIntervalMs = DEFAULT_POLL_INTERVAL_MS;
        root.client.pollIntervalMs = normalizePollIntervalMs(root.client.pollIntervalMs);
        root.client.proxy = normalizeProxyConfig(root.client.proxy);
        root.client.useDenparaAvatar = root.client.useDenparaAvatar === true;
        const id = 'main';
        const acc = normalizeAccountConfig({
            id,
            type: 'bot',
            label: (raw.account && raw.account.name) || '主账号',
            account: raw.account || {},
            room: raw.room || {},
            ai: raw.ai || {},
            music: raw.music || {}
        });
        root.accounts.push(acc);
        // 备份旧配置（如尚未备份）
        try {
            const bak = path.join(this.rootDir, 'config.v1.bak.json');
            if (fs.existsSync(this.configFile) && !fs.existsSync(bak)) fs.copyFileSync(this.configFile, bak);
        } catch { }
        // 把旧 data/*.json 复制到账号独立目录（保留旧文件作备份）
        const destDir = this.accountDataDir(id);
        ensureDir(destDir);
        for (const f of LEGACY_DATA_FILES) copyIfMissing(path.join(this.dataDir, f), path.join(destDir, f));
        this.config = root;
        this.saveConfig();
        return root;
    }

    saveConfig() {
        try {
            return saveJSONFile(this.configFile, this.config);
        } catch (e) {
            console.error('[accounts] 保存配置失败：' + e.message);
            return false;
        }
    }

    setPanel(panel) { this.panel = panel; }

    broadcast(accountId, event, data) {
        if (this.panel) this.panel.broadcast(accountId, event, data);
    }

    pushState(accountId) {
        const rt = this.runtimes.get(accountId);
        if (rt && this.panel) this.panel.broadcast(accountId, 'state', rt.snapshot());
    }

    accountsChanged() {
        if (this.panel) this.panel.broadcastAll('accounts', this.listAccounts());
    }

    /**
     * 某个账号确认了房名/简介/人数等变化后：立即更新本账号及同一房间的所有其他本地账号并推送 state。
     * （以前只有下一轮 ≥5 秒快照/各自 socket 事件才更新，造成“同步很慢”）。
     * @param {AccountRuntime} source
     * @param {object} patch {name?,description?,limit?,djMode?,knockLimit?,host?}
     * @param {{skipSource?:boolean}} [opts] 由事件进入时源账号已自行应用，只需通知同房间其他账号
     */
    applyRoomMetaChange(source, patch, opts = {}) {
        if (!patch || typeof patch !== 'object' || !Object.keys(patch).length) return;
        const srcRoom = source && source.client ? source.client.room : null;
        const rid = source && srcRoom ? String(source.colorRoomId(srcRoom) || '') : '';
        if (!opts.skipSource && source && typeof source._applyRoomMetaPatch === 'function') {
            try { source._applyRoomMetaPatch(patch); } catch { /* 忽略 */ }
        }
        if (!rid) return;
        for (const rt of this.runtimes.values()) {
            if (!rt || rt === source || !rt.client || !rt.client.room) continue;
            if (String(rt.colorRoomId(rt.client.room) || '') !== rid) continue;
            if (typeof rt._applyRoomMetaPatch !== 'function') continue;
            try { rt._applyRoomMetaPatch(patch); } catch { /* 忽略 */ }
        }
        // 左侧账号列表/面板缓存的 roomName 也立即刷新，不必等下一次 np/成员变化才广播 accounts
        try { this.accountsChanged(); } catch { /* 忽略 */ }
    }

    listAccounts() {
        return this.config.accounts.map(a => {
            const rt = this.runtimes.get(a.id);
            const room = rt && rt.client ? rt.client.room : null;
            const bg = normalizeBackground(a.background);
            const npRaw = room ? (room.np || room.music || null) : null;
            return {
                id: a.id,
                type: a.type || 'bot',
                label: a.label || a.account.name || a.id,
                name: a.account.name || '',
                profileId: rt && rt.client && rt.client.profile && rt.client.profile.id ? String(rt.client.profile.id) : '',
                icon: a.account.icon || 'kanra',
                mode: rt ? rt.mode : 'online',
                loggedIn: !!(rt && rt.client.profile && rt.client.sessionValid),
                inRoom: !!(rt && rt.client.room),
                roomId: rt && room ? rt.roomKey(room) : '',
                roomRealId: rt && room ? rt.exactRoomId(room) : '',
                roomName: room ? (room.name || '') : '',
                unread: rt ? (rt.unread || 0) : 0,
                background: bg,
                avatarPalette: normalizeAvatarPalette(a.avatarPalette),
                soundEffects: a.soundEffects !== false,
                np: npRaw,
                npObservedAt: rt ? (Number(rt.npObservedAt) || 0) : 0,
                npVersion: rt ? (Number(rt.npVersion) || 0) : 0,
                status: rt ? rt.pollState.status : 'gray'
            };
        });
    }

    /** 调整左侧账号顺序（持久化到 config.json） */
    reorderAccounts(ids) {
        const list = Array.isArray(ids) ? ids.map(String) : [];
        const byId = new Map(this.config.accounts.map(a => [a.id, a]));
        const next = [];
        for (const id of list) {
            const acc = byId.get(id);
            if (acc && !next.includes(acc)) next.push(acc);
        }
        for (const acc of this.config.accounts) if (!next.includes(acc)) next.push(acc);
        this.config.accounts = next;
        this.saveConfig();
        this.accountsChanged();
        return { ok: true, accounts: this.listAccounts() };
    }

    /** 清除某账号未读角标 */
    markRead(id) {
        const rt = this.runtimes.get(String(id || ''));
        if (rt && rt.unread) {
            rt.unread = 0;
            this.accountsChanged();
        }
        return { ok: true, accounts: this.listAccounts() };
    }

    /** 设置账号聊天区背景（模式 1 颜色背景 + 模式 2 账号名文字可叠加） */
    setBackground(id, bg) {
        const cfg = this.getAccountConfig(String(id || ''));
        if (!cfg) return { ok: false, error: '账号不存在' };
        cfg.background = normalizeBackground(bg, cfg.background);
        this.saveConfig();
        this.accountsChanged();
        this.pushState(cfg.id);
        return { ok: true, background: cfg.background, accounts: this.listAccounts() };
    }

    /** 设置左侧账号头像配色预设（空 = 恢复默认配色「深海」） */
    setAvatarPalette(id, paletteId) {
        const cfg = this.getAccountConfig(String(id || ''));
        if (!cfg) return { ok: false, error: '账号不存在' };
        const raw = String(paletteId == null ? '' : paletteId).trim();
        if (raw && !isAvatarPaletteId(raw)) return { ok: false, error: '未知头像配色' };
        cfg.avatarPalette = raw;
        this.saveConfig();
        this.accountsChanged();
        this.pushState(cfg.id);
        return { ok: true, avatarPalette: cfg.avatarPalette, accounts: this.listAccounts() };
    }

    /** 设置单个账号的消息提示音开关（配合全局 client.soundEffects 总开关；立即写 config.json） */
    setAccountSoundEffects(id, enabled) {
        const cfg = this.getAccountConfig(String(id || ''));
        if (!cfg) return { ok: false, error: '账号不存在' };
        cfg.soundEffects = !!enabled;
        this.saveConfig();
        this.accountsChanged();
        this.pushState(cfg.id);
        return { ok: true, soundEffects: cfg.soundEffects, accounts: this.listAccounts() };
    }

    /** 兼容保留：保存并同步旧 pollIntervalMs 字段；不再驱动任何周期房间请求 */
    applyPollInterval(ms) {
        const next = normalizePollIntervalMs(ms);
        if (!this.config.client || typeof this.config.client !== 'object') this.config.client = {};
        this.config.client.pollIntervalMs = next;
        for (const rt of this.runtimes.values()) {
            if (!rt || typeof rt.setPollIntervalMs !== 'function') continue;
            rt.setPollIntervalMs(next);
        }
        return next;
    }

    /** 启动本地 np 新鲜度心跳；幂等，不访问 DRRR 房间接口 */
    startNpHeartbeat() {
        if (this._npHeartbeatTimer) return;
        this._npHeartbeatTimer = setInterval(() => {
            try { this._npHeartbeatTick(); } catch { /* 本地广播失败不影响连接 */ }
        }, NP_LOCAL_HEARTBEAT_MS);
        if (this._npHeartbeatTimer && typeof this._npHeartbeatTimer.unref === 'function') this._npHeartbeatTimer.unref();
    }

    stopNpHeartbeat() {
        if (this._npHeartbeatTimer) { clearInterval(this._npHeartbeatTimer); this._npHeartbeatTimer = null; }
    }

    _npHeartbeatTick() {
        const now = Date.now();
        const rooms = new Set();
        for (const rt of this.runtimes.values()) {
            if (!rt || rt.stopped || typeof rt._refreshLocalNpFreshness !== 'function') continue;
            const fresh = rt._refreshLocalNpFreshness(now);
            if (!fresh || !rt.client || !rt.client.room) continue;
            const rid = String(rt.colorRoomId(rt.client.room) || '');
            if (rid) rooms.add(rid);
        }
        for (const rid of rooms) {
            try { this.publishRoomNp(rid); } catch { /* 忽略单个房间失败 */ }
        }
    }

    /**
     * 向所有主面板 SSE 推轻量 room-np：{roomId,roomName,np,observedAt,version}。
     * 换歌/换房（force）立即发；同一 np 仅按 ROOM_NP_HEARTBEAT_MS 发新鲜度心跳，不重推整套账号列表。
     * panel.broadcastAll 仍是原接口；没有连接或没有面板时仅计算节流记录。
     */
    publishRoomNp(roomId, opts = {}) {
        const rid = String(roomId || '');
        if (!rid) return null;
        let bestRt = null;
        for (const rt of this.runtimes.values()) {
            if (!rt || rt.stopped || !(rt.mode === 'online' || rt.mode === 'half') || !rt.client || !rt.client.room) continue;
            if (String(rt.colorRoomId(rt.client.room) || '') !== rid) continue;
            if (!(Number(rt.npObservedAt) > 0)) continue;
            if (!bestRt || Number(rt.npObservedAt) >= Number(bestRt.npObservedAt)) bestRt = rt;
        }
        if (!bestRt) return null;
        const room = bestRt.client.room;
        const np = room.np || room.music || null;
        const sig = npSigOf(np);
        const now = Date.now();
        const last = this._roomNpPublished.get(rid);
        const changed = !last || last.sig !== sig;
        const heartbeatDue = !last || now - last.at >= ROOM_NP_HEARTBEAT_MS;
        if (!opts.force && !changed && !heartbeatDue) return null;
        const payload = {
            roomId: rid,
            roomName: String(room.name || ''),
            np,
            observedAt: Number(bestRt.npObservedAt) || 0,
            version: Number(bestRt.npVersion) || 0
        };
        this._roomNpPublished.set(rid, { sig, at: now });
        if (this.panel && typeof this.panel.broadcastAll === 'function') {
            try { this.panel.broadcastAll('room-np', payload); } catch { /* 面板断开时忽略 */ }
        }
        return payload;
    }

    /** 同房间多账号 np 校准：同房各账号观察时间不同会短暂出现新旧歌曲不一致，
     *  这里取时间戳最新的 np 记录同步给同房间其它账号，保证状态与同步听都是同一首 */
    syncRoomNp(roomId) {
        const rid = String(roomId || '');
        if (!rid) return;
        const entries = [];
        let best = null;
        let bestTime = -1;
        let bestRt = null;
        for (const rt of this.runtimes.values()) {
            if (!rt || !rt.client || !rt.client.room) continue;
            const room = rt.client.room;
            if (String(rt.roomKey(room)) !== rid) continue;
            const np = room.np || room.music || null;
            entries.push({ rt, room, np });
            const t = npTimeOf(np);
            if (np && (t > bestTime || (!best && t >= bestTime))) { best = np; bestTime = t; bestRt = rt; }
        }
        if (!best) return;
        const bestSig = npSigOf(best);
        for (const e of entries) {
            if (npSigOf(e.np) === bestSig) continue;
            // 没有 np 或比最新记录更旧 → 采用最新；比最新还新则保留（应由它来校准别人）
            if (e.np && npTimeOf(e.np) > bestTime) continue;
            e.room.np = best;
            e.rt.lastNpSig = bestSig;
            // 本地校准来的 np 沿用发现它的账号的观察时间；这是本地快照校准，不伪造一次新的后端观察。
            if (bestRt) {
                e.rt.npObservedAt = bestRt.npObservedAt;
                e.rt.npVersion = bestRt.npVersion;
            }
            try { e.rt.pushState(); } catch { /* 忽略 */ }
        }
    }

    /** 记住某次成功点歌的完整信息（歌名 + 歌手），供同房间其它账号的分享文案补全 */
    rememberMusicShare(roomId, song) {
        if (!roomId || !song) return;
        const name = String(song.name || '').trim();
        if (!name) return;
        const norm = normMusicName(name);
        if (!norm) return;
        const ttl = 30 * 60 * 1000;
        const now = Date.now();
        for (const [k, v] of this.musicShares) if (!v || now - (v.at || 0) > ttl) this.musicShares.delete(k);
        const rec = {
            id: song.id != null ? String(song.id) : '',
            name,
            artist: String(song.artist || '').trim(),
            source: String(song.source || '').trim(),
            shareURL: String(song.shareURL || '').trim(),
            at: now
        };
        this.musicShares.set(String(roomId) + '|n|' + norm, rec);
        if (rec.id) this.musicShares.set(String(roomId) + '|i|' + rec.id, rec);
    }

    /** 查找某房间的点歌分享信息：优先按归一化歌名（兼容 DRRR 只给歌名 / 已带歌手），再按 id */
    findMusicShare(roomId, music) {
        if (!roomId || !music || typeof music !== 'object') return null;
        const ttl = 30 * 60 * 1000;
        const now = Date.now();
        const rid = String(roomId);
        const name = String(music.name || music.song || music.title || '').trim();
        let rec = null;
        if (name) {
            const direct = normMusicName(name);
            rec = this.musicShares.get(rid + '|n|' + direct) || null;
            if (!rec) {
                const base = normMusicName(name.split(/\s+-\s+/)[0]);
                if (base && base !== direct) rec = this.musicShares.get(rid + '|n|' + base) || null;
            }
        }
        if (!rec && music.id != null) rec = this.musicShares.get(rid + '|i|' + String(music.id)) || null;
        if (rec && now - (rec.at || 0) > ttl) return null;
        return rec;
    }

    getRuntime(id) { return this.runtimes.get(id) || null; }

    getAccountConfig(id) { return this.config.accounts.find(a => a.id === id) || null; }

    /** 创建全部运行时（不启动循环） */
    initRuntimes() {
        for (const acc of this.config.accounts) this._createRuntime(acc);
    }

    _createRuntime(acc) {
        const rt = new AccountRuntime({
            manager: this,
            cfg: acc,
            rootConfig: this.config,
            dataDir: this.accountDataDir(acc.id)
        });
        this.runtimes.set(acc.id, rt);
        return rt;
    }

    startAll() {
        for (const rt of this.runtimes.values()) rt.start();
    }

    /** 添加账号（type: bot | chat，缺省为 chat） */
    addAccount(data = {}) {
        const type = data.type === 'bot' ? 'bot' : 'chat';
        const defaults = type === 'chat' ? defaultChatAccount('') : defaultBotAccount('');
        const id = data.id && !this.getAccountConfig(String(data.id)) ? String(data.id) : makeId(type === 'chat' ? 'chat' : 'acc');
        const merged = deepMerge(defaults, {
            id,
            type,
            label: data.label || data.name || '',
            account: data.account || {},
            avatarPalette: data.avatarPalette || (data.account && data.account.avatarPalette) || '',
            room: data.room || {},
            ai: data.ai || {},
            music: data.music || {}
        });
        const acc = normalizeAccountConfig(merged);
        acc.id = id;
        // 新账号用空 API Key（除非显式传入）
        if (type === 'bot' && acc.ai && (!data.ai || !data.ai.apiKey)) acc.ai.apiKey = '';
        if (!acc.label) acc.label = acc.account.name || (type === 'chat' ? '聊天账号' : 'AI 账号');
        this.config.accounts.push(acc);
        this.saveConfig();
        const rt = this._createRuntime(acc);
        rt.start();
        this.accountsChanged();
        this.pushState(acc.id);
        return acc;
    }

    /** 删除账号（保留磁盘上的数据目录作为备份；至少保留一个账号） */
    removeAccount(id) {
        if (this.config.accounts.length <= 1) return { ok: false, error: '至少保留一个账号' };
        const idx = this.config.accounts.findIndex(a => a.id === id);
        if (idx < 0) return { ok: false, error: '账号不存在' };
        const rt = this.runtimes.get(id);
        if (rt) { rt.destroy(); this.runtimes.delete(id); }
        this.config.accounts.splice(idx, 1);
        this.saveConfig();
        this.accountsChanged();
        return { ok: true, accounts: this.listAccounts(), removed: id };
    }

    setMode(id, mode) {
        const rt = this.runtimes.get(id);
        if (!rt) return { ok: false, error: '账号不存在' };
        const r = rt.setMode(mode);
        if (r.ok) this.accountsChanged();
        return { ...r, accounts: this.listAccounts() };
    }

    stopAll() {
        for (const rt of this.runtimes.values()) {
            try { rt.stop(); } catch { }
        }
        this.stopNpHeartbeat();
        this._roomNpPublished.clear();
    }
}

module.exports = {
    AccountRuntime, AccountManager, mapLogEntry,
    isSyntheticChatLogEntry, sortChatLogSegments, mergeHistoryEntriesIntoChatLogs, normalizeChatLogHistoryOrder,
    isOptimisticSelfEntry, dedupeOptimisticEchoes,
    normalizeMusicLibrary, musicEntryKey
};
