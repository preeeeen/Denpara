/* ============================================================
   Denpara 一起看视频（前端独立模块）
   - 独立于 app.js 主体：本文件自行注入弹层 DOM，只依赖左侧 #btnWatch、面板当前的 DRRR 房间状态与同源 /api/watch/*
   - 自动绑定当前 DRRR 房间：同一 DRRR 房间内的成员打开即可一起看，无需手动创建/输入房间号
   - 同步服务由 src/watch-sync-server.js 提供；本地桥接/媒体代理/B 站解析在 src/watch.js
   - 播放源：直链 mp4 / HLS（浏览器原生支持）+ B 站（本机 resolve + 本机代理带 Referer，逐客户端直连）
   ============================================================ */
(function () {
    'use strict';

    var WT_KEY_SESSION = 'denpara.watch.session.v2';
    var WT_KEY_VOLUME = 'denpara.watch.volume';
    var WT_KEY_ROOM_LOCK = 'drrr-watch-room-lock';
    var WT_KEY_FLOAT_POS = 'denpara.watch.float.pos';
    var WT_KEY_FLOAT_SIZE = 'denpara.watch.float.size.v2';
    var WT_KEY_QUALITY = 'denpara.watch.quality.v1';
    var WT_KEY_DANMAKU = 'denpara.watch.danmaku.v1';
    var WT_KEY_AUTOSYNC = 'denpara.watch.autosync.v1';
    var WT_KEY_AUTONEXT_LOCAL = 'denpara.watch.autonext.local.v1';
    var WT_KEY_SIDE = 'denpara.watch.side.v1';
    var WT_KEY_SIDE_WIDTH = 'denpara.watch.side.width.v1';
    var WT_KEY_SIDE_POS = 'denpara.watch.side.pos.v1';
    var WT_KEY_SIDE_SIZE = 'denpara.watch.side.size.v1';
    var WT_KEY_PLAYLIST_OPEN = 'denpara.watch.playlist.open.v1';
    var WT_KEY_FAVORITES = 'denpara.watch.favorites.v1';
    var WT_KEY_FAVORITES_OPEN = 'denpara.watch.favorites.open.v1';
    var FLOAT_MIN_W = 560;
    var SIDE_MIN_W = 220;
    var SIDE_MAX_W = 760;
    var SIDE_DEFAULT_W = 320;
    var SIDE_DETACH_MIN_H = 160;
    var TICK_MS = 500;
    var PING_MS = 10000;
    var CONTEXT_POLL_MS = 1000;
    var WATCH_ICON_POLL_MS = 10000;
    var BIND_RETRY_MS = 5000;
    var CLOCK_SAMPLE_MAX_AGE_MS = 120000;
    var CLOCK_SAMPLE_MAX = 8;
    var RECONNECT_BASE_MS = 1000;
    var RECONNECT_MAX_MS = 15000;
    // 仅用于原生双轨回退：Chromium 会在后台标签页暂停无音轨纯视频元素，推帧保活避免画面停住。
    var FRAME_KEEPALIVE_MS = 1000;
    var DM_SCROLL_MS = 8000;
    var DM_FIXED_MS = 4000;
    var DM_OPACITY_MIN = 0.1;
    var DM_FONT_MIN = 12;
    var DM_FONT_MAX = 32;
    var MAX_PLAYLIST = 100;
    var MAX_FAVORITES = 100;
    var FAVORITE_TITLE_MAX = 120;
    var FAVORITE_URL_MAX = 2048;
    var PRELOAD_NEAR_END_MIN_SEC = 3;
    var PRELOAD_NEAR_END_MAX_SEC = 20;
    var PRELOAD_NEAR_END_RATIO = 0.2;
    var ENDING_SEGMENT_SEC = 3;
    var PENDING_NEXT_FALLBACK_MS = 5000;
    var END_STALL_WINDOW_SEC = 2;
    var END_STALL_MS = 1800;
    var STATE_REQUEST_TIMEOUT_MS = 5000;
    var PENDING_OP_DEADLINE_MS = 15000;
    var PENDING_OP_RETRY_BASE_MS = 1000;
    var PENDING_OP_RETRY_MAX_MS = 4000;

    var WT = {
        inited: false,
        modalEl: null,
        modalOpen: false,
        videoAspect: 16 / 9,
        sideOpen: true,
        detached: false,
        sideWidth: SIDE_DEFAULT_W,
        sidePos: null,
        sideSize: null,
        policyBusy: false,
        playlistPermBusy: false,
        pendingViewerAdd: null,
        playlistOpen: true,
        favOpen: true,
        searchOpen: false,
        searchSources: [],
        searchSourcesLoaded: false,
        searchSourceId: '',
        searchResults: {},
        searchExpanded: {},
        searchDetail: {},
        searchBusy: false,
        searchSeq: 0,
        searchPlayBusy: false,
        searchAddButtons: [],
        lastControlError: '',
        favorites: [],
        favSig: '',
        favLinkBusy: false,
        config: { syncUrl: '', nickname: '', lastRoomId: '', enabled: true, hasAccessToken: false, locked: false },
        healthOk: false,
        lock: null,
        lockLoaded: false,
        promptBusy: false,
        membersOpen: true,
        membersSig: '',
        transferBusyId: '',
        musicHold: false,
        binding: null,
        bindingBusy: false,
        bindSeq: 0,
        bindRetryAt: 0,
        bindCheckTimer: null,
        roomPeekActive: false,
        roomPeekRoomId: '',
        roomPeekTitle: '',
        iconPeekBusy: false,
        iconPeekDirty: false,
        iconRefreshTimer: null,
        iconPollTimer: null,
        searchPlayKey: '',
        overlayTapAt: 0,
        roomId: '',
        memberId: '',
        memberKey: '',
        hostToken: '',
        isHost: false,
        // state = 本机实际采用的播放时间线（房主/自动同步/手动同步时更新，手动自由播放时只由本机操作更新）；
        // roomState = 服务端最新权威房间状态（手动模式下仍持续接收，供「同步到房主」和偏差提示使用）。
        state: null,
        roomState: null,
        prevVersion: 0,
        initialStateApplied: false,
        autoSync: true,
        autoNextLocal: false,
        autoNextLegacyNotified: false,
        syncOffline: false,
        offlinePending: false,
        members: [],
        chat: [],
        es: null,
        connected: false,
        offset: 0,
        offsetSamples: [],
        pingBusy: false,
        clockEpoch: 0,
        reconnectTimer: null,
        reconnectAttempts: 0,
        reconnecting: false,
        reconnectFailedDuringAttempt: false,
        tickTimer: null,
        pingTimer: null,
        media: null,
        loadedKey: '',
        loadSeq: 0,
        resolveCache: new Map(),
        qualityPref: new Map(),
        partCache: new Map(),
        partBusy: false,
        dmEnabled: true,
        dmOpacity: 0.85,
        dmFontSize: 22,
        dmCid: 0,
        dmStatus: 'idle',
        dmError: '',
        dmItems: [],
        dmLayout: [],
        dmLayoutKey: '',
        dmCache: new Map(),
        dmRaf: 0,
        dmLastFrameKey: '',
        retryKey: '',
        endedKey: '',
        endedVersion: 0,
        endedRejectedKey: '',
        playedKey: '',
        lastEndedRejected: null,
        endStallKey: '',
        endStallPos: -1,
        endStallAt: 0,
        pendingNext: null,
        pendingNextTimer: null,
        pendingHardAlign: false,
        // 本机刚以暂停态公告的新视频 key；本机开头缓冲就绪后由 maybeAutoStartPendingVideo 提交播放。
        pendingStartKey: '',
        // 起播诊断：pendingStart 最近一次阻塞/被清除的原因，等待开播最近一次未就绪的快照（只存内存，不上报）。
        lastPendingStartBlock: null,
        lastPendingStartCleared: null,
        lastWaitReadyBlock: null,
        // 统一同步待办：video=新视频公告/起播；playback=房主乐观播放/暂停/拖动。
        pendingOps: { video: null, playback: null },
        opSeq: 0,
        lastSubmitOutcome: null,
        waitBusy: false,
        readyKey: '',
        readySending: false,
        readyRetryAt: 0,
        waitStartTimer: null,
        waitStartPlayAt: 0,
        preloads: new Map(),
        preloadDone: new Set(),
        playlistBusy: false,
        playlistDragging: false,
        playlistDragFrom: -1,
        playlistDragList: null,
        playlistDragRow: null,
        playlistDragOverEl: null,
        playlistSig: '',
        playlistRenderDeferred: false,
        volume: 0.8,
        muted: false,
        dragging: false,
        scrubTarget: 0,
        scrubRaf: 0,
        pendingGesture: false,
        stage: '空闲',
        syncBusy: false,
        loadingSource: false,
        loadingKey: '',
        mseFailed: {},
        frameKeepTimer: null,
        frameKeepCanvas: null,
        frameKeepCtx: null
    };

    function el(id) { return document.getElementById(id); }

    /** 读取/保存 B 站清晰度偏好：按 BV + cid（同一视频不同分P可各自记忆）存 localStorage，不跨页面共享播放状态。 */
    function loadQualityPrefs() {
        try {
            var raw = localStorage.getItem(WT_KEY_QUALITY);
            if (!raw) return;
            var obj = JSON.parse(raw);
            if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
            var keys = Object.keys(obj);
            for (var i = 0; i < keys.length; i++) {
                var k = String(keys[i]);
                var n = Number(obj[k]);
                if (/^BV[0-9A-Za-z]{10}:\d+$/.test(k) && isFinite(n) && n > 0) WT.qualityPref.set(k, Math.floor(n));
            }
        } catch (e) { /* 本地存储坏数据按无偏好处理 */ }
    }

    function saveQualityPrefs() {
        try {
            var entries = Array.from(WT.qualityPref.entries());
            if (entries.length > 100) entries = entries.slice(entries.length - 100);
            var obj = {};
            for (var i = 0; i < entries.length; i++) obj[String(entries[i][0])] = Number(entries[i][1]);
            localStorage.setItem(WT_KEY_QUALITY, JSON.stringify(obj));
        } catch (e) { /* 本地存储不可用时仍保留本次页面内存偏好 */ }
    }

    loadQualityPrefs();

    function loadDanmakuPrefs() {
        try {
            var raw = localStorage.getItem(WT_KEY_DANMAKU);
            if (!raw) return;
            var obj = JSON.parse(raw);
            if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
            if (typeof obj.enabled === 'boolean') WT.dmEnabled = obj.enabled;
            var op = Number(obj.opacity);
            if (isFinite(op) && op >= DM_OPACITY_MIN && op <= 1) WT.dmOpacity = op;
            var fs = Number(obj.fontSize);
            if (isFinite(fs)) WT.dmFontSize = Math.max(DM_FONT_MIN, Math.min(DM_FONT_MAX, Math.round(fs)));
        } catch (e) { /* 坏数据回退默认设置 */ }
    }

    function saveDanmakuPrefs() {
        try {
            localStorage.setItem(WT_KEY_DANMAKU, JSON.stringify({ enabled: !!WT.dmEnabled, opacity: WT.dmOpacity, fontSize: WT.dmFontSize }));
        } catch (e) { /* 本地存储不可用时仅当前页面生效 */ }
    }

    /** 自动同步房主：勾选=跟随房主的明确操作（硬 seek）；不勾选=本机自由播放，只点「同步到房主」才对齐。默认勾选。 */
    function loadAutoSyncPref() {
        try {
            var raw = localStorage.getItem(WT_KEY_AUTOSYNC);
            if (raw === '0') WT.autoSync = false;
            else if (raw === '1') WT.autoSync = true;
        } catch (e) { /* 本地存储不可用时保持默认 true */ }
    }

    function saveAutoSyncPref() {
        try { localStorage.setItem(WT_KEY_AUTOSYNC, WT.autoSync ? '1' : '0'); } catch (e) { /* 忽略 */ }
    }

    /** 旧同步服务状态没有 autoNext 时，房主在本机记住自动连播开关，避免被服务端快照每次重置。 */
    function loadAutoNextLocal() {
        try { WT.autoNextLocal = localStorage.getItem(WT_KEY_AUTONEXT_LOCAL) === '1'; } catch (e) { WT.autoNextLocal = false; }
    }

    function saveAutoNextLocal() {
        try { localStorage.setItem(WT_KEY_AUTONEXT_LOCAL, WT.autoNextLocal ? '1' : '0'); } catch (e) { /* 忽略 */ }
    }

    loadDanmakuPrefs();
    loadAutoSyncPref();
    loadAutoNextLocal();

    /** 一起看悬浮窗打开时，通知音乐模块暂停避让（不改写音乐房间锁）。 */
    function syncWatchMusicHold() {
        var hold = !!(WT.modalOpen && WT.config);
        if (WT.musicHold === hold) return;
        WT.musicHold = hold;
        try {
            if (typeof window.updateNpBar === 'function') window.updateNpBar();
        } catch (e) { /* 音乐模块异常不影响一起看 */ }
    }

    function wtNotify(msg, ms) {
        if (typeof window.toast === 'function') { window.toast(msg, ms || 2600); return; }
        var t = el('toast');
        if (!t) return;
        t.textContent = String(msg == null ? '' : msg);
        t.style.display = 'block';
        clearTimeout(wtNotify._timer);
        wtNotify._timer = setTimeout(function () { t.style.display = 'none'; }, ms || 2600);
    }
    function escHtml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function fmtTime(sec) {
        var n = Number(sec);
        if (!isFinite(n) || n < 0) n = 0;
        var s = Math.floor(n % 60);
        var m = Math.floor(n / 60) % 60;
        var h = Math.floor(n / 3600);
        var mm = (m < 10 ? '0' : '') + m;
        var ss = (s < 10 ? '0' : '') + s;
        return h > 0 ? h + ':' + mm + ':' + ss : mm + ':' + ss;
    }
    function fmtClock(ts) {
        try {
            var d = new Date(Number(ts) || Date.now());
            var hh = String(d.getHours()).padStart(2, '0');
            var mm = String(d.getMinutes()).padStart(2, '0');
            return hh + ':' + mm;
        } catch (e) { return ''; }
    }

    async function wtGet(url) {
        try {
            var r = await fetch(url, { cache: 'no-store' });
            var j = null;
            try { j = await r.json(); } catch (e) { j = { ok: false, error: '响应不是 JSON（HTTP ' + r.status + '）' }; }
            if (!j || typeof j !== 'object') j = { ok: false, error: '响应格式错误' };
            return j;
        } catch (e) {
            return { ok: false, error: e && e.message ? e.message : String(e) };
        }
    }
    /**
     * 带超时的 POST，返回结构化结果：
     * - { kind:'response', httpStatus, json }：拿到合法 JSON 对象；
     * - { kind:'unknown', reason:'timeout'|'network'|'parse', error }：超时/断网/非 JSON。
     * unknown 可能是“服务端已生效但回包丢了”，调用方不能直接回滚或丢弃待办。
     */
    async function wtPostOutcome(url, body, timeoutMs) {
        var controller = typeof AbortController === 'function' ? new AbortController() : null;
        var timer = null;
        var timeoutPromise = null;
        if (timeoutMs > 0) {
            timeoutPromise = new Promise(function (resolve) {
                timer = setTimeout(function () {
                    if (controller) { try { controller.abort(); } catch (e) { /* 忽略 */ } }
                    resolve({
                        kind: 'unknown', reason: 'timeout',
                        error: '同步请求超时（' + Math.round(timeoutMs / 1000) + ' 秒）'
                    });
                }, timeoutMs);
            });
        }
        var init = {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body || {})
        };
        if (controller) init.signal = controller.signal;
        var requestPromise = (async function () {
            try {
                var r = await fetch(url, init);
                var j = null;
                try { j = await r.json(); } catch (e) { j = null; }
                if (!j || typeof j !== 'object') {
                    return {
                        kind: 'unknown', reason: 'parse', httpStatus: r.status,
                        error: '响应不是 JSON（HTTP ' + r.status + '）'
                    };
                }
                return { kind: 'response', httpStatus: r.status, json: j };
            } catch (e) {
                return {
                    kind: 'unknown', reason: 'network',
                    error: e && e.message ? e.message : String(e)
                };
            }
        })();
        try {
            return timeoutPromise ? await Promise.race([requestPromise, timeoutPromise]) : await requestPromise;
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    async function wtPost(url, body, timeoutMs) {
        var res = await wtPostOutcome(url, body, timeoutMs || 0);
        if (res.kind === 'response') return res.json;
        return { ok: false, error: res.error || '请求失败' };
    }
    async function wtConfirm(msg, opts) {
        if (typeof window.uiConfirm === 'function') {
            try { return !!(await window.uiConfirm(msg, opts || {})); } catch (e) { return false; }
        }
        return Promise.resolve(true);
    }
    function proxyUrl(raw, referer) {
        var u = '/api/watch/proxy?url=' + encodeURIComponent(raw);
        if (referer) u += '&referer=' + encodeURIComponent(referer);
        return u;
    }

    // ---------------- 弹层 DOM ----------------

    function modalTemplate() {
        return '' +
            '<div class="wt-float" id="watchMask" role="dialog" aria-label="一起看视频">' +
            '  <div class="wt-stage-shell" id="wtStageShell">' +
            '    <div class="wt-video-wrap" id="wtVideoWrap">' +
            '      <video id="wtVideo" playsinline preload="auto"></video>' +
            '      <audio id="wtAudio" preload="auto"></audio>' +
            '      <div class="wt-preload-host" id="wtPreloadHost" aria-hidden="true"></div>' +
            '      <canvas class="wt-danmaku-canvas" id="wtDanmakuCanvas" aria-hidden="true"></canvas>' +
            '      <div class="wt-overlay" id="wtOverlay">等待房主选择视频</div>' +
            '      <button type="button" id="wtAddSearchPlaylist" class="wt-cover-add" hidden title="把当前搜索播放的视频追加到播放列表末尾">＋ 添加点播</button>' +
            '    </div>' +
            '    <div class="wt-controls" id="wtControls">' +
            '      <button type="button" id="wtPickToggle" class="wt-pick-toggle" aria-expanded="false" title="展开/收起点播栏">＋ 点播</button>' +
            '      <button type="button" id="wtPlayBtn" disabled title="播放">▶</button>' +
            '      <div class="wt-seek-wrap" id="wtSeekWrap">' +
            '        <div class="wt-seek-rail" aria-hidden="true">' +
            '          <div class="wt-seek-buf" id="wtSeekBuf"></div>' +
            '          <div class="wt-seek-played" id="wtSeekPlayed"></div>' +
            '        </div>' +
            '        <input type="range" id="wtSeek" min="0" max="1000" step="1" value="0" disabled>' +
            '      </div>' +
            '      <span class="wt-time" id="wtTime">00:00 / 00:00</span>' +
            '      <span class="wt-vol-group">' +
            '        <button type="button" id="wtMuteBtn" title="静音">🔊</button>' +
            '        <input type="range" id="wtVolume" min="0" max="1" step="0.01" value="0.8" title="音量">' +
            '      </span>' +
            '      <button type="button" id="wtFullBtn" title="全屏">⛶</button>' +
            '      <button type="button" id="wtExitFullBtn" class="wt-exit-full" title="退出全屏" hidden>⤢ 退出全屏</button>' +
            '    </div>' +
            '    <button type="button" id="wtSideExpand" class="wt-side-expand" hidden title="展开右侧栏">◂ 侧栏</button>' +
            '  </div>' +
            '  <aside class="wt-side" id="wtSide">' +
            '    <div class="wt-head" id="wtDragHandle" title="按住拖动窗口；双击标题分离/合并">' +
            '      <div class="wt-head-left">' +
            '        <span class="wt-title" title="双击分离/合并视频窗口与一起看窗口">⠿</span>' +
            '        <div class="wt-tabs" role="tablist" aria-label="右侧栏页面">' +
            '          <button type="button" id="wtTabWatch" class="wt-tab wt-on" role="tab" aria-selected="true" aria-controls="wtWatchPage" title="一起看页面">📺 一起看</button>' +
            '          <button type="button" id="wtTabSearch" class="wt-tab" role="tab" aria-selected="false" aria-controls="wtSearchPage" title="搜索视频页面">🔍 搜索</button>' +
            '        </div>' +
            '      </div>' +
            '      <span class="wt-head-right">' +
            '        <button type="button" id="wtSideCollapse" class="wt-side-collapse" title="收起右侧栏" aria-label="收起右侧栏">▸</button>' +
            '        <span class="wt-x" id="wtCloseX" role="button" tabindex="0" title="关闭一起看">✖</span>' +
            '      </span>' +
            '    </div>' +
            '    <div class="wt-body" id="wtWatchPage" role="tabpanel" aria-labelledby="wtTabWatch">' +
            '      <div class="wt-side-tools" id="wtSideTools">' +
            '        <button type="button" id="wtPickToggleSide" class="wt-pick-toggle" aria-expanded="false" title="展开/收起点播栏">＋ 点播</button>' +
            '      </div>' +
            '      <div class="wt-setup" id="wtSetup">' +
            '        <div class="wt-conn-box" id="wtConnBox">' +
            '          <div class="row-inline" id="wtUrlRow">' +
            '            <label for="wtSyncUrl">同步服务</label>' +
            '            <input type="text" id="wtSyncUrl" placeholder="http://127.0.0.1:8790" autocomplete="off" spellcheck="false">' +
            '            <button type="button" id="wtSaveConfig" title="保存同步服务地址并测试连接">保存并测试</button>' +
            '            <button type="button" id="wtTestConfig" title="测试同步服务是否可用">测试</button>' +
            '          </div>' +
            '          <div class="row-inline" id="wtTokenRow">' +
            '            <label for="wtAccessToken">访问令牌</label>' +
            '            <input type="password" id="wtAccessToken" maxlength="256" placeholder="可选；服务端 --token 设置后填写" autocomplete="new-password" spellcheck="false">' +
            '            <button type="button" id="wtClearToken" hidden title="清除已保存的访问令牌">清除令牌</button>' +
            '          </div>' +
            '          <div class="hint" id="wtConnState">同步服务只同步播放进度，不中转视频。</div>' +
            '          <div class="hint wt-binding" id="wtBindingHint">正在读取当前 DRRR 房间…</div>' +
            '        </div>' +
            '        <div class="wt-no-room" id="wtNoRoom" hidden>' +
            '          <b id="wtNoRoomTitle">当前面板账号还没有进入 DRRR 房间。</b><br>' +
            '          <span id="wtNoRoomMsg">请先在 Denpara 加入或创建任意 DRRR 房间，再打开这里——同一房间内的成员打开「📺」会自动进入同一个一起看房间，无需另外建房或输入房间号。</span>' +
            '        </div>' +
            '      </div>' +
            '      <div class="wt-room" id="wtRoomPanel" hidden>' +
            '        <div class="wt-bar">' +
            '          <span class="wt-room-name" id="wtRoomLabel"></span>' +
            '          <span class="wt-badge" id="wtRoleBadge">观众</span>' +
            '          <span class="wt-badge" id="wtOnlineBadge">0 人在线</span>' +
            '          <button type="button" id="wtMembersToggle" class="wt-members-toggle" aria-expanded="true" title="收起一起看成员列表">成员 ▾</button>' +
            '          <span class="spacer"></span>' +
            '          <button type="button" id="wtSwitchRoom" hidden title="解除房间锁定并切换到当前 DRRR 房间的一起看">切换到当前房间</button>' +
            '        </div>' +
            '        <div class="wt-status-line">' +
            '          <span class="wt-status-inline">' +
            '            <span class="wt-st wt-st-conn"><span class="wt-st-k">连接：</span><b id="wtStatus">未连接</b></span>' +
            '            <span class="wt-st wt-st-skew"><span class="wt-st-k">时间差：</span><b id="wtSkew">-</b></span>' +
            '            <span class="wt-st wt-st-sync"><span class="wt-st-k">同步：</span><b id="wtSyncStage">空闲</b></span>' +
            '            <span class="wt-st wt-st-ver"><span class="wt-st-k">版本：</span><b id="wtVersion">0</b></span>' +
            '          </span>' +
            '        </div>' +
            '        <div class="wt-now-watching" id="wtNowWatchingRow">' +
            '          <span class="wt-nw-k">正在一起看：</span><span class="wt-nw-title" id="wtNowWatching">等待房主选择视频</span>' +
            '        </div>' +
            '        <div class="hint wt-lock-hint" id="wtLockHint" hidden></div>' +
            '        <div class="wt-members-panel" id="wtMembersPanel">' +
            '          <div class="wt-members-tools">' +
            '            <label class="wt-policy-toggle" id="wtPolicyLabel" title="开启后所有一起看成员都可以换片、拖动进度和控制播放">' +
            '              <input type="checkbox" id="wtAllowEveryone"> 开放观众控制' +
            '            </label>' +
            '            <label class="wt-policy-toggle" id="wtViewerPlaylistAddLabel" title="开启后观众可以把视频追加到播放列表末尾；排序仍仅房主可改动" hidden>' +
            '              <input type="checkbox" id="wtAllowViewerPlaylistAdd" aria-label="允许观众加视频进播放列表"> 允许观众加点播' +
            '            </label>' +
            '          </div>' +
            '          <div class="wt-members-list" id="wtMembersList"></div>' +
            '        </div>' +
            '        <div class="wt-main">' +
            '          <div class="wt-stage">' +
            '            <div class="wt-sync-row">' +
            '              <label class="wt-auto-sync" id="wtAutoSyncLabel" title="勾选：房主播放/暂停、拖动、换片时自动硬对齐；不勾选：本机自由播放，只有点「同步到房主」才对齐"><input type="checkbox" id="wtAutoSync" checked> 自动同步房主</label>' +
            '              <button type="button" id="wtResync" title="立即对齐房主当前播放的视频、进度与播放状态">同步到房主</button>' +
            '              <span class="wt-drift-hint" id="wtDriftHint"></span>' +
            '            </div>' +
            '            <div class="wt-sync-row wt-wait-row" id="wtWaitRow" hidden>' +
            '              <label class="wt-auto-sync wt-wait-toggle" id="wtWaitReadyLabel" title="开启后，每次切换新视频都会先等待在线成员准备好开头缓冲，再统一开播"><input type="checkbox" id="wtWaitReady"> 新视频等待全员就绪</label>' +
            '              <span class="wt-wait-hint" id="wtWaitHint"></span>' +
            '              <button type="button" id="wtWaitForce" hidden title="不等剩余成员，直接约定一个很快的统一开播时间">立即开始</button>' +
            '            </div>' +
            '            <div class="wt-dm-bar" id="wtDanmakuBar" hidden>' +
            '              <label class="wt-dm-enable" title="只影响本机弹幕显示"><input type="checkbox" id="wtDanmakuEnabled" checked> 弹幕</label>' +
            '              <label class="wt-dm-opt" title="弹幕不透明度（只影响本机）">透明度 <input type="range" id="wtDanmakuOpacity" min="0.1" max="1" step="0.05" value="0.85"></label>' +
            '              <label class="wt-dm-opt" title="弹幕字号（只影响本机）">字号 <input type="range" id="wtDanmakuSize" min="12" max="32" step="1" value="22"></label>' +
            '              <span class="wt-dm-status" id="wtDanmakuStatus"></span>' +
            '            </div>' +
            '            <div class="wt-pick-box" id="wtPickBox" hidden>' +
            '              <div class="wt-source" id="wtSourceRow">' +
            '                <div class="wt-source-main">' +
            '                  <input type="text" id="wtSourceInput" placeholder="粘贴 mp4 / HLS 直链，或 B 站链接 / BV 号" autocomplete="off" spellcheck="false">' +
            '                  <button type="button" id="wtLoadSource" class="primary">播放此链接</button>' +
            '                </div>' +
            '                <div class="wt-source-actions">' +
            '                  <button type="button" id="wtAddPlaylist" title="把输入框中的视频加入播放列表">＋ 加入播放列表</button>' +
            '                  <button type="button" id="wtFavLink" title="把输入框中的视频收藏到本机（所有成员可用）">☆ 收藏链接</button>' +
            '                  <button type="button" id="wtReloadBili" hidden title="重新向 B 站获取播放地址">重新解析</button>' +
            '                  <select id="wtBiliPart" hidden title="选择 B 站视频分P（房主切换会同步全房）"></select>' +
            '                  <select id="wtQuality" hidden title="本机清晰度（只影响自己观看）"></select>' +
            '                </div>' +
            '              </div>' +
            '              <div class="hint" id="wtSourceHint">房主粘贴视频链接后即可同步播放；观众自动跟随。B 站清晰度仅影响自己本机画面。</div>' +
            '            </div>' +
            '            <div class="wt-playlist-box" id="wtPlaylistBox">' +
            '              <div class="wt-pl-head">' +
            '                <button type="button" id="wtPlaylistCollapse" class="wt-collapse-head" aria-expanded="true" title="收起播放列表"><span class="wt-collapse-arrow" id="wtPlaylistArrow">▾</span><span class="wt-collapse-title wt-pl-heading">播放列表</span><span class="wt-pl-count" id="wtPlaylistCount">0/100</span></button>' +
            '                <label class="wt-pl-autonext" id="wtAutoNextLabel" title="仅房主可修改；自然播完后自动播放列表下一项"><input type="checkbox" id="wtAutoNext"> 自动连播</label>' +
            '              </div>' +
            '              <div class="wt-pl-body" id="wtPlaylistBody">' +
            '                <div class="wt-pl-list" id="wtPlaylistList"></div>' +
            '                <div class="wt-pl-empty" id="wtPlaylistEmpty">播放列表为空</div>' +
            '                <div class="hint wt-pl-hint" id="wtPlaylistHint">房主可添加视频并拖动排序；自动连播默认关闭。</div>' +
            '              </div>' +
            '            </div>' +
            '            <div class="wt-fav-box" id="wtFavBox">' +
            '              <div class="wt-fav-head">' +
            '                <button type="button" id="wtFavCollapse" class="wt-collapse-head" aria-expanded="true" title="收起收藏"><span class="wt-collapse-arrow" id="wtFavArrow">▾</span><span class="wt-collapse-title">收藏</span><span class="wt-fav-count" id="wtFavCount">0/100</span></button>' +
            '              </div>' +
            '              <div class="wt-fav-body" id="wtFavBody">' +
            '                <div class="wt-fav-actions">' +
            '                  <button type="button" id="wtFavCurrent" disabled title="当前没有播放中的视频">☆ 收藏当前</button>' +
            '                </div>' +
            '                <div class="wt-fav-list" id="wtFavList"></div>' +
            '                <div class="wt-fav-empty" id="wtFavEmpty">暂无本地收藏</div>' +
            '                <div class="hint wt-fav-hint" id="wtFavHint">收藏仅保存在本机浏览器；房主可一键播放或加入播放列表。</div>' +
            '              </div>' +
            '            </div>' +
            '          </div>' +
            '        </div>' +
            '      </div>' +
            '    </div>' +
            '    <div class="wt-body wt-search-page" id="wtSearchPage" role="tabpanel" aria-labelledby="wtTabSearch" hidden>' +
            '      <div class="wt-search-panel" id="wtSearchPanel">' +
            '        <div class="wt-search-row">' +
            '          <input type="text" id="wtSearchInput" placeholder="输入影视 / 视频名称，回车搜索" autocomplete="off" spellcheck="false">' +
            '          <button type="button" id="wtSearchGo" class="primary">搜索</button>' +
            '          <button type="button" id="wtSearchClose" class="wt-search-close" title="返回一起看">✕</button>' +
            '        </div>' +
            '        <div class="wt-search-sources" id="wtSearchSources"></div>' +
            '        <div class="wt-search-empty" id="wtSearchEmpty">输入片名，选择上方搜索源搜索影视内容。</div>' +
            '      </div>' +
            '    </div>' +
            '    <div class="wt-side-resize" id="wtSideResize" title="拖动调整一起看窗口宽度" aria-hidden="true"></div>' +
            '    <div class="wt-side-resize-corner" id="wtSideResizeCorner" title="拖动调整一起看窗口大小" aria-hidden="true"></div>' +
            '  </aside>' +
            '  <div class="wt-resize" id="wtResizeHandle" title="拖动调整悬浮框大小" aria-hidden="true"></div>' +
            '</div>';
    }

    function ensureModal() {
        if (WT.modalEl && document.body.contains(WT.modalEl)) return;
        var host = document.createElement('div');
        host.innerHTML = modalTemplate();
        WT.modalEl = host.firstElementChild;
        document.body.appendChild(WT.modalEl);
        bindUi();
        bindFloatDrag();
        bindStageDrag();
        bindFloatResize();
        bindSideResize();
        bindTitleDblClick();
        restoreFloatSize();
        try {
            var savedVol = Number(localStorage.getItem(WT_KEY_VOLUME));
            if (isFinite(savedVol) && savedVol >= 0 && savedVol <= 1) WT.volume = savedVol;
        } catch (e) { /* 忽略 */ }
        var vol = el('wtVolume');
        if (vol) vol.value = String(WT.volume);
        applyVolume();
    }

    // ---------------- 悬浮框：拖动 / 缩放 / 位置与尺寸记忆 ----------------

    function setFloatPos(left, top) {
        var box = el('watchMask');
        if (!box) return;
        var w = box.offsetWidth || 760;
        var h = box.offsetHeight || 500;
        // 悬浮框（含放大后的视频/右栏）完整留在视口内；放大时若贴到右/下边缘会自动向左上回退。
        var maxLeft = Math.max(0, window.innerWidth - w);
        var maxTop = Math.max(0, window.innerHeight - h);
        left = Math.max(0, Math.min(maxLeft, left));
        top = Math.max(0, Math.min(maxTop, top));
        box.style.left = Math.round(left) + 'px';
        box.style.top = Math.round(top) + 'px';
        box.style.right = 'auto';
        box.style.bottom = 'auto';
    }

    function restoreFloatPos() {
        var box = el('watchMask');
        if (!box) return;
        var pos = null;
        try { pos = JSON.parse(localStorage.getItem(WT_KEY_FLOAT_POS) || 'null'); } catch (e) { pos = null; }
        if (pos && isFinite(pos.left) && isFinite(pos.top)) {
            setFloatPos(Number(pos.left), Number(pos.top));
        }
    }

    function activeVideoAspect() {
        var ar = Number(WT.videoAspect);
        return isFinite(ar) && ar >= 0.2 && ar <= 5 ? ar : 16 / 9;
    }

    /** 读取视频真实像素宽高，驱动左列视频外框比例；容器与视频同比例，object-fit:contain 不再额外产生黑边。 */
    function syncVideoAspect() {
        var v = el('wtVideo');
        if (!v) return;
        var vw = Number(v.videoWidth) || 0;
        var vh = Number(v.videoHeight) || 0;
        if (!(vw > 0 && vh > 0)) return;
        var ar = vw / vh;
        if (!(ar >= 0.2 && ar <= 5)) return;
        WT.videoAspect = ar;
        var wrap = el('wtVideoWrap');
        if (wrap && wrap.style) wrap.style.aspectRatio = vw + ' / ' + vh;
        var box = el('watchMask');
        if (box) {
            var cur = parseFloat(box.style.width) || box.offsetWidth || 0;
            if (cur > 0) setFloatWidth(cur);
        }
    }

    function resetVideoAspect() {
        WT.videoAspect = 16 / 9;
        var wrap = el('wtVideoWrap');
        if (wrap && wrap.style) wrap.style.aspectRatio = '';
    }

    function floatMaxWidth() {
        // 不设固定像素上限：以当前视频真实宽高比为准，让悬浮框加大到视口能容纳的最大无黑边尺寸。
        var maxViewportW = Math.max(120, window.innerWidth - 20);
        var box = el('watchMask');
        if (!box) return maxViewportW;
        var maxH = floatMaxHeight(box);
        var controls = el('wtControls');
        var controlsH = controls && controls.offsetHeight > 0 ? controls.offsetHeight : 32;
        var sideW = (!WT.detached && WT.sideOpen !== false && window.innerWidth > 760)
            ? Math.max(SIDE_MIN_W, Number(WT.sideWidth) || SIDE_DEFAULT_W)
            : 0;
        // 根高 = 视频高 + 控制条高 + 上下内边距/间距/边框(22)；根宽 = 视频宽 + 侧栏宽 + 左右内边距/边框(16)。
        var maxVideoH = Math.max(90, maxH - controlsH - 22);
        var byHeight = maxVideoH * activeVideoAspect() + sideW + 16;
        return Math.max(120, Math.min(maxViewportW, byHeight));
    }

    function floatMaxHeight(box) {
        var top = 68;
        if (box && box.style && box.style.top) {
            var parsedTop = parseFloat(box.style.top);
            if (isFinite(parsedTop)) top = Math.max(0, parsedTop);
        }
        return Math.max(180, window.innerHeight - top - 14);
    }

    /** 只设置悬浮框宽度；高度由视频真实宽高比 + 下方控制条自动撑开，保证视频画面按比例放大且无额外黑边。 */
    function setFloatWidth(width) {
        var box = el('watchMask');
        if (!box) return;
        var w = Number(width);
        if (!isFinite(w) || w <= 0) return;
        var maxW = floatMaxWidth();
        var minW = Math.min(FLOAT_MIN_W, maxW);
        box.style.width = Math.round(Math.max(minW, Math.min(maxW, w))) + 'px';
        box.style.height = '';
        if (box.style.left) {
            setFloatPos(parseFloat(box.style.left) || 0, parseFloat(box.style.top) || 0);
        }
    }

    function setFloatSize(width) {
        setFloatWidth(width);
    }

    function restoreFloatSize() {
        var box = el('watchMask');
        if (!box) return;
        var size = null;
        try { size = JSON.parse(localStorage.getItem(WT_KEY_FLOAT_SIZE) || 'null'); } catch (e) { size = null; }
        if (size && isFinite(size.width) && size.width > 0) {
            setFloatWidth(Number(size.width));
        }
    }

    function bindFloatResize() {
        var grip = el('wtResizeHandle');
        var box = el('watchMask');
        if (!grip || !box || grip.dataset.resizeBound) return;
        grip.dataset.resizeBound = '1';
        var rz = null;
        grip.addEventListener('pointerdown', function (ev) {
            if (ev.button !== undefined && ev.button !== 0) return;
            var rect = box.getBoundingClientRect();
            var wrap = el('wtVideoWrap');
            var wrapRect = wrap && wrap.getBoundingClientRect ? wrap.getBoundingClientRect() : null;
            var startW = rect.width || 760;
            rz = {
                w: startW,
                h: rect.height || 300,
                vw: (wrapRect && wrapRect.width) || Math.max(120, startW - 336),
                x: ev.clientX,
                y: ev.clientY
            };
            try { grip.setPointerCapture(ev.pointerId); } catch (e) { /* 忽略 */ }
            box.classList.add('wt-resizing');
            if (ev.preventDefault) ev.preventDefault();
            if (ev.stopPropagation) ev.stopPropagation();
        });
        grip.addEventListener('pointermove', function (ev) {
            if (!rz) return;
            // 以视频画面真实宽高比为基准：拖动时只按比例设定视频显示宽度，悬浮框高度随视频比例
            // 与下方控制条自动变化，因此不会出现宽度/高度失配导致的上下或左右黑框。
            var sx = (rz.w + (ev.clientX - rz.x)) / rz.w;
            var sy = (rz.h + (ev.clientY - rz.y)) / rz.h;
            var scale = Math.abs(sx - 1) >= Math.abs(sy - 1) ? sx : sy;
            if (!isFinite(scale) || scale <= 0.05) scale = 0.05;
            var targetVideoW = rz.vw * scale;
            setFloatWidth(rz.w + (targetVideoW - rz.vw));
        });
        function finishResize(ev) {
            if (!rz) return;
            rz = null;
            box.classList.remove('wt-resizing');
            try { if (ev && ev.pointerId !== undefined) grip.releasePointerCapture(ev.pointerId); } catch (e) { /* 忽略 */ }
            var rect = box.getBoundingClientRect();
            try { localStorage.setItem(WT_KEY_FLOAT_SIZE, JSON.stringify({ width: rect.width })); } catch (e) { /* 忽略 */ }
        }
        grip.addEventListener('pointerup', finishResize);
        grip.addEventListener('pointercancel', finishResize);
    }

    function bindFloatDrag() {
        var handle = el('wtDragHandle');
        var box = el('watchMask');
        if (!handle || !box || handle.dataset.dragBound) return;
        handle.dataset.dragBound = '1';
        var drag = null;
        handle.addEventListener('pointerdown', function (ev) {
            if (ev.button !== undefined && ev.button !== 0) return;
            var target = ev.target;
            if (target && target.closest && target.closest('button, [role="button"], input, select, textarea')) return;
            var onTitle = !!(target && target.closest && target.closest('.wt-title'));
            if (WT.detached === true) {
                var side = el('wtSide');
                if (!side) return;
                var srect = side.getBoundingClientRect();
                drag = {
                    mode: 'side',
                    dx: ev.clientX - srect.left,
                    dy: ev.clientY - srect.top,
                    w: srect.width || WT.sideWidth,
                    h: srect.height || 400,
                    sx: ev.clientX,
                    sy: ev.clientY,
                    moved: false,
                    onTitle: onTitle
                };
            } else {
                var rect = box.getBoundingClientRect();
                drag = {
                    mode: 'float',
                    dx: ev.clientX - rect.left,
                    dy: ev.clientY - rect.top,
                    sx: ev.clientX,
                    sy: ev.clientY,
                    moved: false,
                    onTitle: onTitle
                };
            }
            try { handle.setPointerCapture(ev.pointerId); } catch (e) { /* 忽略 */ }
            if (!onTitle && ev.preventDefault) ev.preventDefault();
        });
        handle.addEventListener('pointermove', function (ev) {
            if (!drag) return;
            if (!drag.moved) {
                if (Math.abs(ev.clientX - drag.sx) < 3 && Math.abs(ev.clientY - drag.sy) < 3) return;
                drag.moved = true;
                box.classList.add('wt-dragging');
            }
            if (drag.mode === 'side') {
                var c = clampSidePos(ev.clientX - drag.dx, ev.clientY - drag.dy, drag.w, drag.h);
                WT.sidePos = c;
                applyDetachedSideGeometry();
            } else {
                setFloatPos(ev.clientX - drag.dx, ev.clientY - drag.dy);
            }
        });
        function finishDrag(ev) {
            if (!drag) return;
            var mode = drag.mode;
            drag = null;
            box.classList.remove('wt-dragging');
            try { if (ev && ev.pointerId !== undefined) handle.releasePointerCapture(ev.pointerId); } catch (e) { /* 忽略 */ }
            if (mode === 'side') {
                saveSidePrefs();
                return;
            }
            var rect = box.getBoundingClientRect();
            try { localStorage.setItem(WT_KEY_FLOAT_POS, JSON.stringify({ left: rect.left, top: rect.top })); } catch (e) { /* 忽略 */ }
        }
        handle.addEventListener('pointerup', finishDrag);
        handle.addEventListener('pointercancel', finishDrag);
        window.addEventListener('resize', function () {
            if (!WT.modalOpen) return;
            if (WT.detached === true) applyDetachedSideGeometry();
            if (box.style.width) setFloatWidth(parseFloat(box.style.width) || box.offsetWidth || 760);
            if (!box.style.left) return;
            var rect = box.getBoundingClientRect();
            setFloatPos(rect.left, rect.top);
        });
    }

    /**
     * 侧栏收起或分离时，直接拖动视频窗口移动（按钮/输入/控制条/点播栏不触发）。
     * 等待/暂停时 `#wtOverlay` 覆盖整个画面，此时按位移区分「拖动窗口」与「点击播放」：
     * 移动超过阈值视为拖动，原地松开才交给点击播放。
     */
    function bindStageDrag() {
        var stage = el('wtStageShell');
        var box = el('watchMask');
        if (!stage || !box || stage.dataset.stageDragBound) return;
        stage.dataset.stageDragBound = '1';
        var drag = null;
        WT.overlayTapAt = 0;
        /** 供 overlay 的 onclick 调用：拖动结束后的补发 click 不应触发播放。 */
        WT.overlayTapGuard = function () {
            if (WT.overlayTapAt && Date.now() - WT.overlayTapAt < 600) { WT.overlayTapAt = 0; return true; }
            return false;
        };
        stage.addEventListener('pointerdown', function (ev) {
            // 合并状态下拖动视频区域与拖动标题一样移动整个悬浮框；分离后只移动视频窗口本身。
            if (ev.button !== undefined && ev.button !== 0) return;
            var target = ev.target;
            if (target && target.closest && target.closest('button, input, select, textarea, a, [role="button"], .wt-controls, .wt-pick-box, .wt-resize, .wt-side-expand')) return;
            var onOverlay = !!(target && target.closest && target.closest('.wt-overlay'));
            var rect = box.getBoundingClientRect();
            drag = { dx: ev.clientX - rect.left, dy: ev.clientY - rect.top, sx: ev.clientX, sy: ev.clientY, moved: false, overlay: onOverlay };
            try { stage.setPointerCapture(ev.pointerId); } catch (e) { /* 忽略 */ }
        });
        stage.addEventListener('pointermove', function (ev) {
            if (!drag) return;
            if (!drag.moved) {
                if (Math.abs(ev.clientX - drag.sx) < 4 && Math.abs(ev.clientY - drag.sy) < 4) return;
                drag.moved = true;
                box.classList.add('wt-dragging');
            }
            setFloatPos(ev.clientX - drag.dx, ev.clientY - drag.dy);
        });
        function finishDrag(ev) {
            if (!drag) return;
            var moved = drag.moved;
            var viaOverlay = drag.overlay;
            drag = null;
            box.classList.remove('wt-dragging');
            try { if (ev && ev.pointerId !== undefined) stage.releasePointerCapture(ev.pointerId); } catch (e) { /* 忽略 */ }
            if (viaOverlay) {
                // 遮罩上按下：无论拖动还是点击，都先记一个时间点，避免拖动后误触播放。
                WT.overlayTapAt = Date.now();
                if (!moved) userGesture();
            }
            if (!moved) return;
            var rect = box.getBoundingClientRect();
            try { localStorage.setItem(WT_KEY_FLOAT_POS, JSON.stringify({ left: rect.left, top: rect.top })); } catch (e) { /* 忽略 */ }
        }
        stage.addEventListener('pointerup', finishDrag);
        stage.addEventListener('pointercancel', finishDrag);
    }

    // ---------------- 全屏布局：右侧栏 / 折叠区开关（只影响布局，不碰播放器） ----------------

    function loadWatchUiPrefs() {
        try { WT.sideOpen = localStorage.getItem(WT_KEY_SIDE) !== '0'; } catch (e) { WT.sideOpen = true; }
        try {
            var sw = Number(localStorage.getItem(WT_KEY_SIDE_WIDTH));
            if (isFinite(sw) && sw >= SIDE_MIN_W && sw <= SIDE_MAX_W) WT.sideWidth = Math.round(sw);
        } catch (e) { /* 忽略 */ }
        try {
            var sp = JSON.parse(localStorage.getItem(WT_KEY_SIDE_POS) || 'null');
            if (sp && isFinite(sp.left) && isFinite(sp.top)) WT.sidePos = { left: Number(sp.left), top: Number(sp.top) };
        } catch (e) { /* 忽略 */ }
        try {
            var ss = JSON.parse(localStorage.getItem(WT_KEY_SIDE_SIZE) || 'null');
            if (ss && isFinite(ss.width) && isFinite(ss.height)) {
                WT.sideSize = {
                    width: Math.max(SIDE_MIN_W, Number(ss.width)),
                    height: Math.max(SIDE_DETACH_MIN_H, Number(ss.height))
                };
            }
        } catch (e) { /* 忽略 */ }
        try { WT.playlistOpen = localStorage.getItem(WT_KEY_PLAYLIST_OPEN) !== '0'; } catch (e) { WT.playlistOpen = true; }
        try { WT.favOpen = localStorage.getItem(WT_KEY_FAVORITES_OPEN) !== '0'; } catch (e) { WT.favOpen = true; }
    }

    function saveSidePrefs() {
        try { localStorage.setItem(WT_KEY_SIDE_WIDTH, String(Math.round(WT.sideWidth))); } catch (e) { /* 忽略 */ }
        try {
            if (WT.sidePos) localStorage.setItem(WT_KEY_SIDE_POS, JSON.stringify({ left: Math.round(WT.sidePos.left), top: Math.round(WT.sidePos.top) }));
        } catch (e) { /* 忽略 */ }
        try {
            if (WT.sideSize) localStorage.setItem(WT_KEY_SIDE_SIZE, JSON.stringify({ width: Math.round(WT.sideSize.width), height: Math.round(WT.sideSize.height) }));
        } catch (e) { /* 忽略 */ }
    }

    function clampSidePos(left, top, w, h) {
        w = Number(w) || (WT.sideSize && WT.sideSize.width) || WT.sideWidth || SIDE_DEFAULT_W;
        h = Number(h) || (WT.sideSize && WT.sideSize.height) || 400;
        var maxLeft = Math.max(0, window.innerWidth - w);
        var maxTop = Math.max(0, window.innerHeight - h);
        return {
            left: Math.round(Math.max(0, Math.min(maxLeft, Number(left) || 0))),
            top: Math.round(Math.max(0, Math.min(maxTop, Number(top) || 0)))
        };
    }

    /** 分离模式下的一起看窗口为独立 fixed 窗口；条条状态下只显示标题栏。 */
    function applyDetachedSideGeometry() {
        var side = el('wtSide');
        if (!side) return;
        if (WT.detached !== true) {
            side.style.position = '';
            side.style.left = '';
            side.style.top = '';
            side.style.width = '';
            side.style.height = '';
            side.style.right = '';
            side.style.bottom = '';
            return;
        }
        var mask = el('watchMask');
        var strip = WT.sideOpen === false;
        if (!WT.sideSize) {
            WT.sideSize = {
                width: Math.max(SIDE_MIN_W, Math.round(WT.sideWidth || SIDE_DEFAULT_W)),
                height: Math.max(240, Math.round((mask && mask.offsetHeight) || 480))
            };
        }
        if (!WT.sidePos) {
            var mrect = mask && mask.getBoundingClientRect ? mask.getBoundingClientRect() : { right: 600, top: 68 };
            var sw = WT.sideSize.width;
            var left = mrect.right + 10;
            if (left + sw > window.innerWidth - 8) left = Math.max(8, window.innerWidth - sw - 8);
            var top = Math.max(8, mrect.top || 68);
            if (top + WT.sideSize.height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - WT.sideSize.height - 8);
            WT.sidePos = { left: Math.round(left), top: Math.round(top) };
        }
        var w = strip ? Math.min(220, Math.max(120, window.innerWidth - 16)) : WT.sideSize.width;
        var h = strip ? 38 : WT.sideSize.height;
        var pos = clampSidePos(WT.sidePos.left, WT.sidePos.top, w, h);
        // 条条状态只临时按小尺寸夹回视口，不覆盖用户展开后的窗口位置。
        if (!strip) WT.sidePos = pos;
        side.style.position = 'fixed';
        side.style.left = pos.left + 'px';
        side.style.top = pos.top + 'px';
        side.style.right = 'auto';
        side.style.bottom = 'auto';
        if (strip) {
            side.style.width = '';
            side.style.height = '';
        } else {
            side.style.width = Math.round(WT.sideSize.width) + 'px';
            side.style.height = Math.round(WT.sideSize.height) + 'px';
        }
    }

    /** 点播栏归属：侧栏展开时留在侧栏内；侧栏收起时移到视频下方并排成一行。 */
    function applyPickBoxPlacement() {
        var box = el('wtPickBox');
        if (!box) return;
        var side = el('wtSide');
        var sideBody = el('wtWatchPage') || (side ? side.querySelector('.wt-body') : null);
        var stageShell = el('wtStageShell');
        var inline = WT.sideOpen === false;
        var parent = inline ? stageShell : sideBody;
        if (!parent) return;
        box.classList.toggle('wt-pick-inline', inline);
        if (box.parentNode === parent) return;
        if (inline) {
            var controls = el('wtControls');
            if (controls && controls.parentNode === parent && controls.nextSibling) parent.insertBefore(box, controls.nextSibling);
            else parent.appendChild(box);
        } else {
            var tools = el('wtSideTools');
            if (tools && tools.parentNode === parent) {
                if (tools.nextSibling) parent.insertBefore(box, tools.nextSibling);
                else parent.appendChild(box);
            } else {
                var first = parent.firstElementChild;
                if (first) parent.insertBefore(box, first); else parent.appendChild(box);
            }
        }
    }

    function applySidebarUi() {
        var mask = el('watchMask');
        var side = el('wtSide');
        var expand = el('wtSideExpand');
        var open = WT.sideOpen !== false;
        var detached = WT.detached === true;
        var strip = detached && !open;
        if (mask && mask.style && mask.style.setProperty) {
            mask.style.setProperty('--wt-side-w', Math.max(SIDE_MIN_W, Math.round(WT.sideWidth || SIDE_DEFAULT_W)) + 'px');
        }
        if (side) {
            side.hidden = !detached && !open;
            side.classList.toggle('wt-side-detached', detached);
            side.classList.toggle('wt-side-strip', strip);
            side.classList.toggle('wt-side-open', open);
        }
        if (expand) expand.hidden = open || detached;
        if (mask && mask.classList) {
            mask.classList.toggle('wt-side-closed', !open && !detached);
            mask.classList.toggle('wt-side-detached', detached);
            mask.classList.toggle('wt-side-strip', strip);
        }
        applyDetachedSideGeometry();
        var collapseBtn = el('wtSideCollapse');
        if (collapseBtn) {
            collapseBtn.textContent = strip ? '▾' : '▸';
            collapseBtn.title = strip ? '展开一起看窗口' : (detached ? '收起一起看窗口为条条' : '收起右侧栏');
            collapseBtn.setAttribute('aria-label', collapseBtn.title);
        }
        applyPickBoxPlacement();
        // 分离/合并/宽高变化后把悬浮框重新夹回视口
        if (mask && mask.classList && mask.classList.contains('open') && mask.style.left) {
            var l = parseFloat(mask.style.left), t = parseFloat(mask.style.top);
            if (isFinite(l) && isFinite(t)) setFloatPos(l, t);
        }
    }

    function setSideOpen(open) {
        var next = !!open;
        var prev = WT.sideOpen !== false;
        if (next === prev) return;
        var mask = el('watchMask');
        var rect = mask && mask.getBoundingClientRect ? mask.getBoundingClientRect() : null;
        WT.sideOpen = next;
        try { localStorage.setItem(WT_KEY_SIDE, WT.sideOpen ? '1' : '0'); } catch (e) { /* 忽略 */ }
        if (!WT.detached && rect && window.innerWidth > 760) {
            var w = rect.width || 760;
            applySidebarUi();
            setFloatWidth(next ? w + WT.sideWidth : Math.max(FLOAT_MIN_W, w - WT.sideWidth));
        } else {
            applySidebarUi();
        }
        saveSidePrefs();
    }

    function toggleDetached() {
        var mask = el('watchMask');
        if (!mask) return;
        var rect = mask.getBoundingClientRect();
        if (WT.detached !== true) {
            var wasOpen = WT.sideOpen !== false;
            var sideW = Math.max(SIDE_MIN_W, Math.round(WT.sideWidth || SIDE_DEFAULT_W));
            if (!WT.sideSize) {
                WT.sideSize = { width: sideW, height: Math.max(240, Math.round(rect.height || 480)) };
            }
            if (!WT.sidePos) {
                var sw = WT.sideSize.width;
                var left = rect.right + 10;
                if (left + sw > window.innerWidth - 8) left = Math.max(8, window.innerWidth - sw - 8);
                var top = Math.max(8, rect.top);
                if (top + WT.sideSize.height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - WT.sideSize.height - 8);
                WT.sidePos = { left: Math.round(left), top: Math.round(top) };
            }
            WT.detached = true;
            WT.sideOpen = true;
            if (wasOpen) {
                var shrink = sideW;
                var newW = Math.max(Math.min(FLOAT_MIN_W, Math.max(240, window.innerWidth - 20)), (rect.width || 760) - shrink);
                mask.style.width = Math.round(newW) + 'px';
                mask.style.height = '';
            }
            applySidebarUi();
            if (!mask.style.left) setFloatPos(rect.left, rect.top);
            saveSidePrefs();
            wtNotify('已分离视频窗口与一起看窗口：可分别拖动/调整大小；再次双击标题恢复合并', 3200);
        } else {
            var sizeW = (WT.sideSize && WT.sideSize.width) || WT.sideWidth || SIDE_DEFAULT_W;
            WT.sideWidth = Math.max(SIDE_MIN_W, Math.min(SIDE_MAX_W, Math.round(sizeW)));
            WT.detached = false;
            WT.sideOpen = true;
            var curW = rect.width || 760;
            applySidebarUi();
            setFloatWidth(curW + WT.sideWidth);
            saveSidePrefs();
            wtNotify('已重新合并视频窗口与一起看窗口', 2600);
        }
    }

    function bindTitleDblClick() {
        // 绑定在标题栏上并兼容 pointer capture 把 dblclick 重定向到标题栏的情况；
        // 双击「一起看」标题（或标题栏空白处）在合并/分离之间切换，按钮双击不触发。
        var root = WT.modalEl || document;
        var handle = root && root.querySelector ? root.querySelector('#wtDragHandle') : null;
        if (!handle || handle.dataset.dblBound) return;
        handle.dataset.dblBound = '1';
        handle.addEventListener('dblclick', function (ev) {
            var target = ev && ev.target;
            if (target && target.closest && target.closest('button, [role="button"], input, select, textarea')) return;
            var onTitle = target === handle || !!(target && target.closest && target.closest('.wt-title'));
            if (!onTitle) return;
            if (ev && ev.preventDefault) ev.preventDefault();
            if (ev && ev.stopPropagation) ev.stopPropagation();
            toggleDetached();
        });
    }

    /** 侧栏宽度/分离窗口大小拖动：合并时只改侧栏宽度并同步悬浮框宽度；分离时独立改变宽高。 */
    function bindSideResize() {
        var side = el('wtSide');
        var mask = el('watchMask');
        var grip = el('wtSideResize');
        var corner = el('wtSideResizeCorner');
        if (!side || !mask || !grip || grip.dataset.rzBound) return;
        grip.dataset.rzBound = '1';
        var rz = null;
        function start(ev, isCorner) {
            if (ev.button !== undefined && ev.button !== 0) return;
            if (WT.sideOpen === false && WT.detached !== true) return;
            var sideRect = side.getBoundingClientRect();
            var maskRect = mask.getBoundingClientRect();
            rz = {
                corner: !!isCorner && WT.detached === true,
                detached: WT.detached === true,
                x: ev.clientX,
                y: ev.clientY,
                sideW: sideRect.width || WT.sideWidth,
                sideH: sideRect.height || 400,
                left: sideRect.left,
                top: sideRect.top,
                floatW: maskRect.width || 760
            };
            try { grip.setPointerCapture(ev.pointerId); } catch (e) { /* 忽略 */ }
            if (isCorner && corner) { try { corner.setPointerCapture(ev.pointerId); } catch (e) { /* 忽略 */ } }
            mask.classList.add('wt-resizing');
            if (ev.preventDefault) ev.preventDefault();
            if (ev.stopPropagation) ev.stopPropagation();
        }
        grip.addEventListener('pointerdown', function (ev) { start(ev, false); });
        if (corner) corner.addEventListener('pointerdown', function (ev) { start(ev, true); });
        function onMove(ev) {
            if (!rz) return;
            var dx = ev.clientX - rz.x;
            var dy = ev.clientY - rz.y;
            if (!rz.detached) {
                var maxSide = Math.max(SIDE_MIN_W, Math.min(SIDE_MAX_W, window.innerWidth - 80));
                var newW = Math.max(SIDE_MIN_W, Math.min(maxSide, rz.sideW - dx));
                var diff = newW - rz.sideW;
                WT.sideWidth = Math.round(newW);
                if (mask.style && mask.style.setProperty) mask.style.setProperty('--wt-side-w', WT.sideWidth + 'px');
                // 移动端侧栏是覆盖层，不占用悬浮框宽度，只改变侧栏自身宽度。
                if (window.innerWidth > 760) setFloatWidth(rz.floatW + diff);
                return;
            }
            var maxW = Math.max(SIDE_MIN_W, window.innerWidth - 8);
            var sw = Math.max(SIDE_MIN_W, Math.min(maxW, rz.sideW - dx));
            var newLeft = rz.left + (rz.sideW - sw);
            if (rz.corner) {
                var maxH = Math.max(SIDE_DETACH_MIN_H, window.innerHeight - rz.top - 8);
                var sh = Math.max(SIDE_DETACH_MIN_H, Math.min(maxH, rz.sideH + dy));
                WT.sideSize = { width: Math.round(sw), height: Math.round(sh) };
            } else {
                WT.sideSize = {
                    width: Math.round(sw),
                    height: Math.round((WT.sideSize && WT.sideSize.height) || rz.sideH)
                };
            }
            WT.sidePos = { left: Math.round(newLeft), top: Math.round(rz.top) };
            applyDetachedSideGeometry();
        }
        function onUp(ev) {
            if (!rz) return;
            var wasDetached = rz.detached;
            rz = null;
            mask.classList.remove('wt-resizing');
            try { if (ev && ev.pointerId !== undefined) grip.releasePointerCapture(ev.pointerId); } catch (e) { /* 忽略 */ }
            try { if (ev && ev.pointerId !== undefined && corner) corner.releasePointerCapture(ev.pointerId); } catch (e) { /* 忽略 */ }
            if (!wasDetached) {
                try {
                    var rect = mask.getBoundingClientRect();
                    localStorage.setItem(WT_KEY_FLOAT_SIZE, JSON.stringify({ width: rect.width }));
                } catch (e) { /* 忽略 */ }
            }
            saveSidePrefs();
        }
        grip.addEventListener('pointermove', onMove);
        grip.addEventListener('pointerup', onUp);
        grip.addEventListener('pointercancel', onUp);
        if (corner) {
            corner.addEventListener('pointermove', onMove);
            corner.addEventListener('pointerup', onUp);
            corner.addEventListener('pointercancel', onUp);
        }
    }

    function applyPlaylistOpenUi() {
        var body = el('wtPlaylistBody');
        var btn = el('wtPlaylistCollapse');
        var arrow = el('wtPlaylistArrow');
        var open = WT.playlistOpen !== false;
        if (body) body.hidden = !open;
        if (btn) {
            btn.setAttribute('aria-expanded', open ? 'true' : 'false');
            btn.title = open ? '收起播放列表' : '展开播放列表';
        }
        if (arrow) arrow.textContent = open ? '▾' : '▸';
    }

    function setPlaylistOpen(open) {
        WT.playlistOpen = !!open;
        try { localStorage.setItem(WT_KEY_PLAYLIST_OPEN, WT.playlistOpen ? '1' : '0'); } catch (e) { /* 忽略 */ }
        applyPlaylistOpenUi();
    }

    function applyFavOpenUi() {
        var body = el('wtFavBody');
        var btn = el('wtFavCollapse');
        var arrow = el('wtFavArrow');
        var open = WT.favOpen !== false;
        if (body) body.hidden = !open;
        if (btn) {
            btn.setAttribute('aria-expanded', open ? 'true' : 'false');
            btn.title = open ? '收起收藏' : '展开收藏';
        }
        if (arrow) arrow.textContent = open ? '▾' : '▸';
    }

    function setFavOpen(open) {
        WT.favOpen = !!open;
        try { localStorage.setItem(WT_KEY_FAVORITES_OPEN, WT.favOpen ? '1' : '0'); } catch (e) { /* 忽略 */ }
        applyFavOpenUi();
    }

    // ---------------- 点播小框 ----------------

    function setPickOpen(open) {
        var box = el('wtPickBox');
        if (!box) return;
        box.hidden = !open;
        var toggles = [el('wtPickToggle'), el('wtPickToggleSide')];
        for (var i = 0; i < toggles.length; i++) {
            var btn = toggles[i];
            if (!btn) continue;
            btn.setAttribute('aria-expanded', open ? 'true' : 'false');
            btn.textContent = open ? '－ 点播' : '＋ 点播';
        }
        if (open) applyPickBoxPlacement();
    }

    // ---------------- 配置与健康检查 ----------------

    async function wtLoadState(fillInputs) {
        var r = await wtGet('/api/watch/state');
        if (r && r.ok && r.config) {
            WT.config = {
                syncUrl: r.config.syncUrl || '',
                nickname: r.config.nickname || '',
                lastRoomId: r.config.lastRoomId || '',
                enabled: true,
                hasAccessToken: !!r.config.hasAccessToken,
                locked: r.config.locked === true
            };
            if (fillInputs !== false) {
                if (el('wtSyncUrl') && !el('wtSyncUrl').dataset.dirty) el('wtSyncUrl').value = WT.config.syncUrl;
            }
            updateConfigUi();
            updateTokenUi();
            syncWatchMusicHold();
        } else if (r && r.error) {
            setConnState('读取本地配置失败：' + r.error, true);
        }
    }

    function updateConfigUi() {
        var locked = WT.config.locked === true;
        var urlRow = el('wtUrlRow');
        var tokenRow = el('wtTokenRow');
        if (urlRow) urlRow.hidden = locked;
        if (tokenRow) tokenRow.hidden = locked;
    }

    function updateTokenUi() {
        if (WT.config.locked === true) return;
        var input = el('wtAccessToken');
        var btn = el('wtClearToken');
        var has = !!WT.config.hasAccessToken;
        if (input) {
            input.placeholder = has
                ? '已设置（留空保持不变；输入新值可更换）'
                : '可选；服务端 --token 设置后填写';
            if (!input.dataset.dirty) input.value = '';
        }
        if (btn) btn.hidden = !has;
    }

    function setConnState(text, bad) {
        var node = el('wtConnState');
        if (!node) return;
        node.textContent = text;
        node.classList.toggle('wt-bad', !!bad);
        node.classList.toggle('wt-ok', !bad);
    }

    async function wtSaveConfig(silent) {
        if (WT.config.locked === true) {
            wtNotify('同步服务已由客户端内置配置锁定，不可在面板修改', 3000);
            return false;
        }
        var urlInput = el('wtSyncUrl');
        var tokenInput = el('wtAccessToken');
        var syncUrl = urlInput ? urlInput.value.trim() : '';
        if (!syncUrl) syncUrl = 'http://127.0.0.1:8790';
        var body = { syncUrl: syncUrl };
        var tokenVal = tokenInput ? tokenInput.value.trim() : '';
        if (tokenVal) body.accessToken = tokenVal;
        var r = await wtPost('/api/watch/connect', body);
        if (!r || !r.ok) {
            setConnState('保存失败：' + ((r && r.error) || '未知错误'), true);
            if (!silent) wtNotify('保存同步服务地址失败：' + ((r && r.error) || '未知错误'));
            return false;
        }
        if (r.config) WT.config = Object.assign({}, r.config, { enabled: true });
        if (urlInput) { urlInput.value = WT.config.syncUrl; urlInput.dataset.dirty = ''; }
        if (tokenInput) { tokenInput.value = ''; tokenInput.dataset.dirty = ''; }
        updateTokenUi();
        if (!silent) wtNotify('已保存同步服务配置');
        await wtCheckHealth(silent);
        return true;
    }

    async function wtCheckHealth(silent) {
        setConnState('正在测试同步服务…', false);
        var r = await wtGet('/api/watch/health?_=' + Date.now());
        if (r && r.ok) {
            WT.healthOk = true;
            var rooms = Number(r.rooms) || 0;
            setConnState('同步服务可用，当前' + rooms + '个房间。', false);
            return true;
        }
        WT.healthOk = false;
        var err = (r && r.error) || '无法连接';
        setConnState(WT.config.locked === true
            ? '同步服务暂不可用：' + err + '（请稍后重试或检查网络）'
            : '同步服务不可用：' + err + ' —— 可先在客户端目录运行：node src/watch-sync-server.js', true);
        if (!silent) wtNotify('同步服务连接失败');
        return false;
    }

    // ---------------- 房间：创建 / 加入 / 离开 / SSE ----------------

    function hashWantsOpen() {
        return /(?:^#|&)watch(?:=|$)/.test(String(location.hash || ''));
    }
    function setHashOpen() {
        try {
            var base = location.pathname + location.search;
            history.replaceState(null, '', base + '#watch=1');
        } catch (e) { /* 忽略 */ }
    }
    function clearHashOpen() {
        try {
            if (/(?:^#|&)watch(?:=|$)/.test(String(location.hash || ''))) {
                history.replaceState(null, '', location.pathname + location.search);
            }
        } catch (e) { /* 忽略 */ }
    }
    function readSessionMap() {
        try {
            var raw = sessionStorage.getItem(WT_KEY_SESSION);
            if (!raw) return {};
            var map = JSON.parse(raw);
            return (map && typeof map === 'object' && !Array.isArray(map)) ? map : {};
        } catch (e) { return {}; }
    }
    function sessionGet(key) {
        if (!key) return null;
        var map = readSessionMap();
        var s = map[key];
        if (!s || typeof s !== 'object' || !s.roomId || !s.memberId || !s.memberKey) return null;
        return s;
    }
    function sessionKeyOf() { return (WT.binding && WT.binding.key) ? WT.binding.key : ''; }
    function saveSession() {
        try {
            var key = sessionKeyOf();
            if (!key || !WT.roomId || !WT.memberId) return;
            var map = readSessionMap();
            map[key] = {
                roomId: WT.roomId,
                memberId: WT.memberId,
                memberKey: WT.memberKey,
                hostToken: WT.hostToken,
                isHost: WT.isHost,
                name: (WT.binding && WT.binding.memberName) || ''
            };
            var keys = Object.keys(map);
            if (keys.length > 12) {
                for (var i = 0; i < keys.length - 12; i++) delete map[keys[i]];
            }
            sessionStorage.setItem(WT_KEY_SESSION, JSON.stringify(map));
        } catch (e) { /* 忽略 */ }
    }

    // ---------------- 与当前 DRRR 房间自动绑定 ----------------

    function readDrrrContext() {
        // 当前查看账号的上下文：只使用真实 DRRR 房间 ID（room.realId），绝不用房间名兜底
        try {
            if (typeof S === 'undefined' || !S) return { ready: false };
            var st = S.state;
            if (!st || (S.accountId && st.id && String(st.id) !== String(S.accountId))) {
                return { ready: false, accountId: S.accountId || '' };
            }
            var room = st.room;
            var profile = st.profile || {};
            var fallbackName = String(profile.name || '').trim();
            if (!fallbackName && room && Array.isArray(room.users) && profile.id) {
                for (var i = 0; i < room.users.length; i++) {
                    var u = room.users[i];
                    if (u && u.id === profile.id && u.name) { fallbackName = String(u.name).trim(); break; }
                }
            }
            var displayName = fallbackName || '观众';
            var accountId = String(st.id || S.accountId || '');
            var mode = String(st.mode || '');
            if (!room) {
                return { ready: true, inRoom: false, accountId: accountId, mode: mode, name: displayName };
            }
            var realId = String(room.realId || '').trim();
            if (!realId) {
                return {
                    ready: true,
                    inRoom: false,
                    missingRealId: true,
                    accountId: accountId,
                    mode: mode,
                    name: displayName,
                    roomName: String(room.name || 'DRRR 房间')
                };
            }
            return {
                ready: true,
                inRoom: true,
                accountId: accountId,
                mode: mode,
                roomId: realId,
                roomName: String(room.name || 'DRRR 房间'),
                name: displayName,
                selfIsHost: !!room.selfIsHost
            };
        } catch (e) {
            return { ready: false };
        }
    }

    /** 汇总所有本地在线/半静默账号的房间观察；当前查看账号的 S.state 覆盖账号列表缓存。 */
    function readDrrrObservations() {
        var byId = new Map();
        try {
            if (typeof S === 'undefined' || !S) return [];
            var list = Array.isArray(S.accounts) ? S.accounts : [];
            for (var i = 0; i < list.length; i++) {
                var a = list[i];
                if (!a || !a.id) continue;
                byId.set(String(a.id), {
                    accountId: String(a.id),
                    mode: String(a.mode || ''),
                    inRoom: !!a.inRoom,
                    roomId: String(a.roomRealId || '').trim(),
                    roomName: String(a.roomName || ''),
                    name: ''
                });
            }
            var st = S.state;
            if (st && st.id && (!S.accountId || String(st.id) === String(S.accountId))) {
                var prev = byId.get(String(st.id)) || { accountId: String(st.id) };
                var room = st.room || null;
                var realId = room ? String(room.realId || '').trim() : '';
                var profileName = String((st.profile && st.profile.name) || '').trim();
                byId.set(String(st.id), {
                    accountId: String(st.id),
                    mode: String(st.mode || prev.mode || ''),
                    inRoom: !!room && !!realId,
                    roomId: realId,
                    roomName: room ? String(room.name || prev.roomName || '') : '',
                    name: profileName || prev.name || ''
                });
            }
        } catch (e) { /* 忽略 */ }
        var out = [];
        byId.forEach(function (ent) {
            if (ent.mode === 'offline' || ent.mode === 'full') return;
            out.push(ent);
        });
        return out;
    }

    function watchLockRead() {
        if (WT.lockLoaded) return WT.lock;
        WT.lockLoaded = true;
        WT.lock = null;
        try {
            var raw = JSON.parse(localStorage.getItem(WT_KEY_ROOM_LOCK) || 'null');
            if (raw && typeof raw === 'object' && raw.drrrRoomId) {
                var rid = String(raw.drrrRoomId).trim();
                if (rid && rid.length <= 512) {
                    WT.lock = {
                        drrrRoomId: rid,
                        drrrRoomName: String(raw.drrrRoomName || 'DRRR 房间'),
                        memberName: String(raw.memberName || ''),
                        lockedAt: Number(raw.lockedAt) || Date.now()
                    };
                }
            }
        } catch (e) { /* 坏数据按未锁定处理 */ }
        return WT.lock;
    }

    function watchLockSet(lock) {
        WT.lockLoaded = true;
        if (lock && lock.drrrRoomId) {
            WT.lock = {
                drrrRoomId: String(lock.drrrRoomId),
                drrrRoomName: String(lock.drrrRoomName || 'DRRR 房间'),
                memberName: String(lock.memberName || ''),
                lockedAt: Number(lock.lockedAt) || Date.now()
            };
        } else {
            WT.lock = null;
        }
        try {
            if (WT.lock) localStorage.setItem(WT_KEY_ROOM_LOCK, JSON.stringify(WT.lock));
            else localStorage.removeItem(WT_KEY_ROOM_LOCK);
        } catch (e) { /* 忽略 */ }
    }

    function lockHasLocalObserver(lock, obs) {
        if (!lock) return false;
        var list = obs || readDrrrObservations();
        for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].inRoom && list[i].roomId === lock.drrrRoomId) return true;
        }
        return false;
    }

    function lockObserverInfo(lock, obs) {
        var list = obs || readDrrrObservations();
        for (var i = 0; i < list.length; i++) {
            var e = list[i];
            if (e && e.inRoom && e.roomId === lock.drrrRoomId) return e;
        }
        return null;
    }

    function bindingKeyOf(lock) {
        return String(WT.config.syncUrl || '') + '|' + String((lock && lock.drrrRoomId) || '');
    }

    function setNoRoom(show, title, msg) {
        var box = el('wtNoRoom');
        if (!box) return;
        box.hidden = !show;
        if (title && el('wtNoRoomTitle')) el('wtNoRoomTitle').textContent = title;
        if (msg && el('wtNoRoomMsg')) el('wtNoRoomMsg').textContent = msg;
    }

    function updateLockUi() {
        var active = readDrrrContext();
        var lock = watchLockRead();
        var otherRoom = !!(lock && active.ready && active.inRoom && active.roomId && active.roomId !== lock.drrrRoomId);
        var hasObserver = lock ? lockHasLocalObserver(lock) : false;
        var hint = el('wtLockHint');
        var sw = el('wtSwitchRoom');
        var text = '';
        var bad = false;
        if (lock && active.ready) {
            if (otherRoom) {
                text = '一起看已锁定 DRRR 房间「' + (lock.drrrRoomName || lock.drrrRoomId) + '」，当前面板账号在「' + (active.roomName || active.roomId) + '」。切换账号/房间不会自动打断正在观看的视频。';
            } else if (active.missingRealId) {
                text = '当前 DRRR 房间缺少真实房间 ID，一起看保持在锁定房间「' + (lock.drrrRoomName || lock.drrrRoomId) + '」。';
                bad = true;
            } else if (!active.inRoom) {
                text = hasObserver
                    ? '当前面板账号不在 DRRR 房间；一起看仍锁定房间「' + (lock.drrrRoomName || lock.drrrRoomId) + '」。'
                    : '所有本地在线账号都不在 DRRR 房间；一起看仍保持在锁定房间「' + (lock.drrrRoomName || lock.drrrRoomId) + '」，可等待账号重新进房或点击「切换到当前房间」。';
                bad = !hasObserver;
            } else if (!hasObserver) {
                text = '锁定房间「' + (lock.drrrRoomName || lock.drrrRoomId) + '」目前没有本地在线账号在房；连接保持，媒体播放不受影响。';
                bad = true;
            }
        }
        if (hint) {
            if (text) {
                hint.textContent = text;
                hint.hidden = false;
                hint.classList.toggle('wt-bad', bad);
            } else {
                hint.hidden = true;
                hint.textContent = '';
                hint.classList.remove('wt-bad');
            }
        }
        if (sw) {
            sw.hidden = !(WT.modalOpen && otherRoom);
        }
    }

    async function wtSwitchLockToRoom(room, reason) {
        watchLockSet({
            drrrRoomId: room.roomId,
            drrrRoomName: room.roomName || 'DRRR 房间',
            memberName: room.name || '',
            lockedAt: Date.now()
        });
        WT.bindRetryAt = 0;
        await wtLeaveRoom(true);
        if (reason) wtNotify(reason, 2600);
        await wtSyncDrrrBinding(true);
    }

    /**
     * 只有在悬浮窗已打开时，用户再次点击小电视图标且当前查看的是另一个聊天房间，才询问是否切换一起看房间。
     * 普通的切账号/切聊天室由 wtSyncDrrrBinding 保持原锁定房间，不自动弹窗、不自动切走。
     */
    async function wtPromptSwitchToViewedRoom() {
        if (!WT.modalOpen) return false;
        if (WT.promptBusy) return false;
        var active = readDrrrContext();
        var lock = watchLockRead();
        if (!lock || !active.ready || !active.inRoom || !active.roomId || active.roomId === lock.drrrRoomId) return false;
        var oldName = lock.drrrRoomName || lock.drrrRoomId;
        var newName = active.roomName || active.roomId;
        WT.promptBusy = true;
        try {
            var ok = await wtConfirm(
                '当前一起看已锁定聊天房间【' + oldName + '】。\n' +
                '是否解除原来的房间锁定，并切换到当前聊天房间【' + newName + '】的一起看？\n' +
                '确认切换后原房间的观看将停止；取消则继续保持当前锁定与播放。',
                { title: '切换一起看房间？', okText: '解除并切换', cancelText: '保持当前' }
            );
            if (!ok) return false;
            var again = readDrrrContext();
            var curLock = watchLockRead();
            if (!WT.modalOpen || !curLock || curLock.drrrRoomId !== lock.drrrRoomId) return false;
            if (!again.ready || !again.inRoom || !again.roomId) return false;
            await wtSwitchLockToRoom({
                roomId: again.roomId,
                roomName: again.roomName,
                name: again.name
            }, '已切换到「' + (again.roomName || again.roomId) + '」的一起看');
            return true;
        } finally {
            WT.promptBusy = false;
        }
    }

    function setBindingHint(text, bad) {
        var node = el('wtBindingHint');
        if (!node) return;
        if (node.textContent !== text) node.textContent = text;
        node.classList.toggle('wt-bad', !!bad);
        node.classList.toggle('wt-ok', !bad);
    }

    function startContextPoll() {
        if (WT.bindCheckTimer) return;
        WT.bindCheckTimer = setInterval(function () {
            if (WT.modalOpen) wtSyncDrrrBinding(false);
        }, CONTEXT_POLL_MS);
    }
    function stopContextPoll() {
        if (WT.bindCheckTimer) { clearInterval(WT.bindCheckTimer); WT.bindCheckTimer = null; }
    }

    // ---------------- 左下角小电视图标：所在 DRRR 房间正在一起看时亮起 ----------------

    /** 房间状态是否正在播放：有视频、未暂停、未结束。 */
    function watchStatePlaying(st) {
        return !!(st && st.video && st.paused !== true && st.ended !== true);
    }

    /** peek 结果是否正在播放：新服务端直接给 playing；旧服务端没有该字段时回退 hasVideo。 */
    function peekResultPlaying(r) {
        if (!r || !r.ok || !r.exists) return false;
        if (typeof r.playing === 'boolean') return r.playing;
        return !!(r.hasVideo && r.paused !== true && r.ended !== true);
    }

    /**
     * 当前查看账号所在 DRRR 房间是否正在一起看：
     * - 悬浮窗打开且正绑定当前查看账号的房间：直接以本机房间状态是否正在播放为准；
     * - 悬浮窗未打开，或已锁定/打开的是别的房间：以该房间的 peek 结果为准。
     * 换账号后当前查看房间不同，旧房间的亮灯不能沿用。
     */
    function updateWatchIcon() {
        var btn = el('btnWatch');
        if (!btn) return;
        var ctx = readDrrrContext();
        var inRoom = !!(ctx.ready && ctx.inRoom && ctx.roomId);
        var on = false;
        if (inRoom) {
            var bindRoom = WT.binding && WT.binding.drrrRoomId ? String(WT.binding.drrrRoomId) : '';
            var localRoom = WT.modalOpen && WT.roomId && bindRoom && bindRoom === ctx.roomId;
            if (localRoom) on = watchStatePlaying(WT.state);
            else on = !!(WT.roomPeekActive === true && WT.roomPeekRoomId && WT.roomPeekRoomId === ctx.roomId);
        }
        btn.classList.toggle('wt-active', on);
        btn.title = on ? '所在房间正在一起看 · 点击进入' : '一起看视频';
    }

    /** 探测当前查看账号所在 DRRR 房间是否正在一起看（正在播放且有人在线）；不可用时保持熄灭。 */
    async function wtPeekIconStatus() {
        var ctx = readDrrrContext();
        var bindRoom = WT.binding && WT.binding.drrrRoomId ? String(WT.binding.drrrRoomId) : '';
        if (WT.modalOpen && WT.roomId && bindRoom && ctx.ready && ctx.inRoom && ctx.roomId === bindRoom) {
            updateWatchIcon();
            return;
        }
        var usable = (WT.config.locked === true || !!WT.config.syncUrl) && ctx.ready && ctx.inRoom && !!ctx.roomId;
        if (!usable) {
            if (WT.roomPeekActive || WT.roomPeekRoomId) {
                WT.roomPeekActive = false; WT.roomPeekRoomId = ''; WT.roomPeekTitle = '';
                updateWatchIcon();
            }
            updateWatchIcon();
            return;
        }
        if (WT.iconPeekBusy) { WT.iconPeekDirty = true; return; }
        WT.iconPeekBusy = true;
        try {
            var r = await wtGet('/api/watch/drrr/peek?drrrRoomId=' + encodeURIComponent(ctx.roomId));
            var cur = readDrrrContext();
            if (!cur.ready || !cur.inRoom || cur.roomId !== ctx.roomId) {
                // 探测期间切换了账号/房间：丢弃过期结果，并按当前房间立刻重探。
                WT.iconPeekDirty = true;
                updateWatchIcon();
                return;
            }
            var on = peekResultPlaying(r) && (Number(r.online) || 0) > 0;
            WT.roomPeekActive = on;
            WT.roomPeekRoomId = ctx.roomId;
            WT.roomPeekTitle = on ? String((r && r.title) || '') : '';
            updateWatchIcon();
        } finally {
            WT.iconPeekBusy = false;
            if (WT.iconPeekDirty) {
                WT.iconPeekDirty = false;
                try { wtPeekIconStatus(); } catch (e) { /* 忽略 */ }
            }
        }
    }

    function startWatchIconPoll() {
        if (WT.iconPollTimer) return;
        WT.iconPollTimer = setInterval(function () {
            if (typeof document !== 'undefined' && document.hidden) return;
            wtPeekIconStatus();
        }, WATCH_ICON_POLL_MS);
    }

    /** app.js 在切换账号/状态或账号列表刷新后调用：立即按当前查看账号重算亮灯并尽快重探。 */
    function refreshWatchIcon() {
        updateWatchIcon();
        if (WT.iconRefreshTimer) return;
        WT.iconRefreshTimer = setTimeout(function () {
            WT.iconRefreshTimer = null;
            wtPeekIconStatus();
        }, 60);
    }

    async function enterDrrrBinding(ctx, key, force) {
        var seq = ++WT.bindSeq;
        WT.bindingBusy = true;
        WT.bindRetryAt = 0;
        setBindingHint('正在加入锁定 DRRR 房间「' + ctx.roomName + '」的一起看…', false);
        try {
            var body = { drrrRoomId: ctx.roomId, drrrRoomName: ctx.roomName, name: ctx.name };
            var old = sessionGet(key);
            if (old && old.memberId && old.memberKey) { body.memberId = old.memberId; body.key = old.memberKey; }
            var r = await wtPost('/api/watch/drrr/enter', body);
            var curLock = watchLockRead();
            var stale = seq !== WT.bindSeq || !WT.modalOpen
                || !curLock || curLock.drrrRoomId !== ctx.roomId;
            if (stale) {
                if (r && r.ok && r.roomId && r.memberId && r.memberKey) {
                    wtPost('/api/watch/rooms/' + encodeURIComponent(r.roomId) + '/leave', { memberId: r.memberId, key: r.memberKey }).catch(function () {});
                }
                return false;
            }
            if (!r || !r.ok) {
                WT.binding = { key: key, drrrRoomId: ctx.roomId, drrrRoomName: ctx.roomName, memberName: ctx.name, syncUrl: WT.config.syncUrl };
                WT.bindRetryAt = Date.now() + BIND_RETRY_MS;
                var err = (r && r.error) || '未知错误';
                setBindingHint('加入锁定房间「' + ctx.roomName + '」的一起看失败：' + err + '（稍后自动重试）', true);
                if (force) wtNotify('一起看连接失败：' + err, 3600);
                return false;
            }
            WT.binding = { key: key, drrrRoomId: ctx.roomId, drrrRoomName: ctx.roomName, memberName: ctx.name, syncUrl: WT.config.syncUrl };
            enterRoom({
                roomId: r.roomId,
                memberId: r.memberId,
                memberKey: r.memberKey,
                hostToken: r.hostToken || '',
                isHost: !!r.isHost,
                name: ctx.name
            }, r.state);
            var hasObs = lockHasLocalObserver(curLock);
            setBindingHint(hasObs
                ? '已关联 DRRR 房间：' + ctx.roomName + '（同房间成员打开 📺 自动进入）'
                : '已保持锁定房间：' + ctx.roomName + '（当前没有本地在线账号在房，连接与播放保持）',
                !hasObs);
            if (force) wtNotify((r.isHost ? '已进入一起看（你是房主）：' : '已进入一起看：') + ctx.roomName, 2600);
            return true;
        } catch (e) {
            if (seq !== WT.bindSeq) return false;
            WT.binding = { key: key, drrrRoomId: ctx.roomId, drrrRoomName: ctx.roomName, memberName: ctx.name, syncUrl: WT.config.syncUrl };
            WT.bindRetryAt = Date.now() + BIND_RETRY_MS;
            setBindingHint('加入一起看失败：' + ((e && e.message) || e) + '（稍后自动重试）', true);
            if (force) wtNotify('一起看连接失败');
            return false;
        } finally {
            if (seq === WT.bindSeq) WT.bindingBusy = false;
        }
    }

    async function wtSyncDrrrBinding(force) {
        if (!WT.modalOpen) return;
        var active = readDrrrContext();
        if (!active.ready) {
            setBindingHint('正在读取当前 DRRR 房间状态…', false);
            return;
        }
        var obs = readDrrrObservations();
        var lock = watchLockRead();

        // 无锁定时：只有当前查看账号真实在房里才自动锁定（房间名/旧缓存不能作为房号）
        if (!lock) {
            if (active.missingRealId) {
                WT.bindSeq++;
                WT.bindingBusy = false;
                if (WT.roomId || WT.binding) await wtLeaveRoom(true);
                WT.binding = null;
                WT.bindRetryAt = 0;
                setNoRoom(true, '当前 DRRR 房间缺少真实房间 ID。', '请退出并重新进入该 DRRR 房间（让 Denpara 重新读取真实房间 ID），或换用已进入房间的账号后再打开 📺。');
                setBindingHint('当前 DRRR 房间缺少真实房间 ID，暂时无法自动加入一起看', true);
                updateLockUi();
                updateRoomUi();
                return;
            }
            if (!active.inRoom || !active.roomId) {
                WT.bindSeq++;
                WT.bindingBusy = false;
                if (WT.roomId || WT.binding) await wtLeaveRoom(true);
                WT.binding = null;
                WT.bindRetryAt = 0;
                setNoRoom(true, '当前面板账号还没有进入 DRRR 房间。', '请先在 Denpara 加入或创建任意 DRRR 房间，再打开这里——同一房间内的成员打开「📺」会自动进入同一个一起看房间，无需另外建房或输入房间号。');
                setBindingHint('当前账号尚未进入 DRRR 房间', true);
                updateLockUi();
                updateRoomUi();
                return;
            }
            watchLockSet({
                drrrRoomId: active.roomId,
                drrrRoomName: active.roomName,
                memberName: active.name,
                lockedAt: Date.now()
            });
            lock = WT.lock;
            obs = readDrrrObservations();
        }

        // 同步锁定房间展示名与角色名（只取仍在该房间的本地账号；当前查看账号优先）
        var lockChanged = false;
        var observer = lockObserverInfo(lock, obs);
        if (observer && observer.roomName && observer.roomName !== lock.drrrRoomName) {
            lock.drrrRoomName = observer.roomName;
            lockChanged = true;
        }
        if (active.inRoom && active.roomId === lock.drrrRoomId) {
            if (active.roomName && active.roomName !== lock.drrrRoomName) {
                lock.drrrRoomName = active.roomName;
                lockChanged = true;
            }
            if (active.name && active.name !== lock.memberName) {
                lock.memberName = active.name;
                lockChanged = true;
            }
        }
        if (lockChanged) watchLockSet(lock);

        // 切换到其他聊天房间/账号时只保持原一起看房间锁定并继续播放：这里不自动弹窗、不自动跟随。
        // 只有用户在另一个聊天房间再次点击小电视图标时，才由 wtPromptSwitchToViewedRoom() 询问是否切换。

        setNoRoom(false);
        updateLockUi();

        lock = watchLockRead();
        if (!lock) return;
        var key = bindingKeyOf(lock);
        var target = {
            roomId: lock.drrrRoomId,
            roomName: lock.drrrRoomName || 'DRRR 房间',
            name: lock.memberName || ''
        };
        if (active.inRoom && active.roomId === lock.drrrRoomId) {
            target.roomName = active.roomName || target.roomName;
            target.name = active.name || target.name;
        }
        if (!target.name) target.name = (observer && observer.name) || '观众';
        if (!force && WT.kickedKey && WT.kickedKey === key) {
            setNoRoom(true, '你已被房主移出一起看房间', '房主已将你移出当前一起看房间；重新点击 📺 可再次加入。');
            setBindingHint('已被房主移出当前一起看房间', true);
            updateRoomUi();
            return;
        }

        if (!force && WT.binding && WT.binding.key === key && WT.roomId) {
            WT.binding.drrrRoomName = target.roomName;
            if (target.name && WT.binding.memberName && WT.binding.memberName !== target.name) {
                WT.binding.memberName = target.name;
                await enterDrrrBinding(target, key, false);
                return;
            }
            var hasObs = lockHasLocalObserver(lock);
            setBindingHint(hasObs
                ? '已关联 DRRR 房间：' + target.roomName + '（同房间成员打开 📺 自动进入）'
                : '已保持锁定房间：' + target.roomName + '（当前没有本地在线账号在房，连接与播放保持）',
                !hasObs);
            updateRoomUi();
            return;
        }
        if (WT.bindingBusy) return;
        if (!force && WT.binding && WT.binding.key === key && Date.now() < WT.bindRetryAt) {
            setBindingHint('等待重试连接一起看…（锁定 DRRR 房间：' + target.roomName + '）', true);
            return;
        }
        if (WT.roomId && (!WT.binding || WT.binding.key !== key)) {
            await wtLeaveRoom(true);
        }
        await enterDrrrBinding(target, key, force);
    }

    async function wtLeaveRoom(silent) {
        var roomId = WT.roomId;
        var memberId = WT.memberId;
        var key = WT.memberKey;
        WT.bindSeq++;
        WT.bindingBusy = false;
        cancelWatchReconnect(true);
        WT.reconnecting = false;
        WT.reconnectFailedDuringAttempt = false;
        WT.dragging = false;
        cancelScrubPreview();
        stopSyncTimers();
        closeStream();
        stopMedia();
        WT.waitBusy = false;
        destroyAllPreloads();
        WT.preloadDone = new Set();
        clearPendingNext();
        WT.pendingHardAlign = false;
        clearPendingStart('leave-room');
        clearPlaybackOp('leave-room');
        resetPlaylistUiState();
        WT.roomId = ''; WT.memberId = ''; WT.memberKey = ''; WT.hostToken = '';
        WT.isHost = false; WT.state = null; WT.roomState = null; WT.prevVersion = 0; WT.initialStateApplied = false; WT.syncOffline = false; WT.offlinePending = false; WT.members = []; WT.chat = [];
        WT.loadedKey = ''; WT.media = null; WT.loadSeq++;
        WT.endedKey = ''; WT.endedVersion = 0;
        WT.endedRejectedKey = ''; WT.playedKey = '';
        WT.searchPlayKey = '';
        WT.binding = null;
        WT.bindRetryAt = 0;
        WT.dmItems = []; WT.dmLayout = []; WT.dmLayoutKey = ''; WT.dmCid = 0; WT.dmStatus = 'idle'; WT.dmError = '';
        clearDanmakuCanvas();
        syncDanmakuForVideo();
        resetVideoAspect();
        if (el('wtRoomPanel')) el('wtRoomPanel').hidden = true;
        updateRoomUi();
        if (roomId && memberId) {
            try {
                await wtPost('/api/watch/rooms/' + encodeURIComponent(roomId) + '/leave', { memberId: memberId, key: key });
            } catch (e) { /* 忽略 */ }
        }
        if (!silent) wtNotify('已离开房间');
    }

    function enterRoom(sess, initialState) {
        // 同房间重连（短暂 SSE/网络闪断后重新 enter）：一律保留当前媒体与本地时间线，不销毁 MSE/不清 src；
        // 房主/自动同步/手动观看者都只在同步层恢复，本地播放不中断。首次进房或切房仍走下方完整重置。
        var keepLocalOnReconnect = !!(WT.roomId && sess && WT.roomId === sess.roomId &&
            WT.media && WT.state && WT.state.video);
        WT.roomId = sess.roomId;
        WT.memberId = sess.memberId;
        WT.memberKey = sess.memberKey;
        WT.hostToken = sess.hostToken || '';
        WT.isHost = !!sess.isHost;
        if (keepLocalOnReconnect) {
            var wasOfflineReconnect = WT.offlinePending === true || WT.syncOffline === true;
            clearWaitStartTimer();
            WT.readyKey = '';
            WT.readySending = false;
            WT.readyRetryAt = 0;
            WT.waitBusy = false;
            WT.roomState = null;
            WT.members = []; WT.chat = [];
            // 保留本机时钟偏移与 WT.offset；新连接 onopen 会重新采样并更新。
            WT.offsetSamples = []; WT.pingBusy = false; WT.clockEpoch++;
            cancelWatchReconnect(true);
            if (el('wtNoRoom')) el('wtNoRoom').hidden = true;
            if (el('wtRoomPanel')) el('wtRoomPanel').hidden = false;
            saveSession();
            openStream();
            if (initialState) wtApplyState(initialState, undefined, wasOfflineReconnect);
            WT.offlinePending = false;
            updateRoomUi();
            return;
        }
        destroyAllPreloads();
        clearWaitStartTimer();
        WT.readyKey = '';
        WT.readySending = false;
        WT.readyRetryAt = 0;
        WT.waitBusy = false;
        WT.preloadDone = new Set();
        clearPendingNext();
        WT.pendingHardAlign = false;
        clearPendingStart('enter-room');
        clearPlaybackOp('enter-room');
        resetPlaylistUiState();
        WT.state = null; WT.roomState = null; WT.prevVersion = 0; WT.initialStateApplied = false; WT.syncOffline = false; WT.offlinePending = false; WT.members = []; WT.chat = [];
        WT.loadedKey = ''; WT.media = null; WT.offsetSamples = []; WT.offset = 0; WT.pingBusy = false; WT.clockEpoch++;
        WT.retryKey = ''; WT.stage = '空闲';
        WT.endedKey = ''; WT.endedVersion = 0;
        WT.endedRejectedKey = ''; WT.playedKey = '';
        WT.searchPlayKey = '';
        WT.resolveCache = new Map();
        cancelWatchReconnect(true);
        if (el('wtNoRoom')) el('wtNoRoom').hidden = true;
        if (el('wtRoomPanel')) el('wtRoomPanel').hidden = false;
        saveSession();
        openStream();
        if (initialState) wtApplyState(initialState);
        updateRoomUi();
    }

    function closeStream() {
        if (WT.es) {
            try { WT.es.close(); } catch (e) { /* 忽略 */ }
            WT.es = null;
        }
        WT.connected = false;
    }

    function cancelWatchReconnect(resetAttempts) {
        if (WT.reconnectTimer) {
            clearTimeout(WT.reconnectTimer);
            WT.reconnectTimer = null;
        }
        if (resetAttempts) WT.reconnectAttempts = 0;
    }

    function scheduleWatchReconnect() {
        if (WT.reconnectTimer || WT.reconnecting) return;
        if (!WT.modalOpen || !WT.roomId || !WT.binding) return;
        var attempt = Math.max(1, Number(WT.reconnectAttempts) || 1);
        var delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * Math.pow(2, Math.max(0, attempt - 1)));
        WT.reconnectTimer = setTimeout(function () {
            WT.reconnectTimer = null;
            reconnectWatchSession();
        }, delay);
    }

    /** 断线后不依赖 EventSource 的盲目重试：重新 enter 刷新成员身份、房主令牌并重建 SSE。 */
    async function reconnectWatchSession() {
        if (WT.reconnecting) return;
        if (!WT.modalOpen || !WT.roomId || !WT.binding) return;
        if (WT.bindingBusy) {
            WT.reconnectTimer = setTimeout(function () { WT.reconnectTimer = null; reconnectWatchSession(); }, 300);
            return;
        }
        WT.reconnecting = true;
        WT.reconnectFailedDuringAttempt = false;
        var ok = false;
        try {
            setStage((WT.media && WT.state && WT.state.video) ? '本机播放（同步离线）' : '重连中');
            ok = !!(await wtRefreshWatchIdentity());
        } catch (e) { ok = false; }
        WT.reconnecting = false;
        if (ok && !WT.reconnectFailedDuringAttempt) return;
        WT.reconnectFailedDuringAttempt = false;
        WT.reconnectAttempts = Math.min(10, (Number(WT.reconnectAttempts) || 0) + 1);
        scheduleWatchReconnect();
    }

    /** 浏览器恢复联网或页面重新可见且连接尚未恢复时，提前一次重连尝试。 */
    function nudgeWatchReconnect() {
        if (!WT.modalOpen || WT.connected || WT.reconnecting) return;
        if (!WT.roomId || !WT.binding) return;
        cancelWatchReconnect(false);
        WT.reconnectAttempts = 1;
        scheduleWatchReconnect();
    }

    function handleWatchStreamError(es) {
        if (WT.es !== es) return;
        WT.connected = false;
        WT.syncOffline = true;
        WT.offlinePending = true;
        // 离线期间不再按旧的 playAt 自行起播，重连后以服务端最新状态重新对齐/上报 ready。
        clearWaitStartTimer();
        WT.readyKey = '';
        WT.readySending = false;
        WT.readyRetryAt = 0;
        try { es.close(); } catch (e) { /* 忽略 */ }
        WT.es = null;
        WT.pingBusy = false;
        WT.clockEpoch++;
        if (WT.pingTimer) { clearInterval(WT.pingTimer); WT.pingTimer = null; }
        WT.offsetSamples = [];
        // 同步连接断开只影响“是否继续跟随房主”，绝不清媒体/暂停/弹窗遮挡本地画面；
        // 房主、自动同步观看者、手动观看者一律保持当前本地播放与时间线，后台重连。
        var hasLocalPlayback = !!(WT.media && WT.state && WT.state.video);
        if (hasLocalPlayback) {
            setSourceHint('同步连接已断开，本机播放继续；正在后台自动重连…');
            setStage('本机播放（同步离线）');
        } else {
            setOverlay('同步连接已断开，正在自动重连…');
            setSourceHint('同步连接已断开，正在自动重连…');
            setStage('重连中');
        }
        updateRoomUi();
        if (WT.reconnecting) {
            WT.reconnectFailedDuringAttempt = true;
            return;
        }
        if (WT.modalOpen && WT.roomId && WT.binding) {
            WT.reconnectAttempts = Math.min(10, (Number(WT.reconnectAttempts) || 0) + 1);
            scheduleWatchReconnect();
        }
    }

    function openStream() {
        closeStream();
        if (!WT.roomId || !WT.memberId || !WT.memberKey) return;
        var url = '/api/watch/rooms/' + encodeURIComponent(WT.roomId) + '/stream?memberId='
            + encodeURIComponent(WT.memberId) + '&key=' + encodeURIComponent(WT.memberKey);
        var es;
        try { es = new EventSource(url); } catch (e) {
            wtNotify('无法建立同步连接：' + (e && e.message ? e.message : e));
            return;
        }
        WT.es = es;
        es.onopen = function () {
            if (WT.es !== es) return;
            var recovered = WT.syncOffline === true;
            WT.connected = true;
            WT.syncOffline = false;
            cancelWatchReconnect(true);
            WT.reconnectFailedDuringAttempt = false;
            WT.offsetSamples = [];
            WT.pingBusy = false;
            startSyncTimer();
            updateRoomUi();
            if (recovered) {
                wtNotify('同步连接已恢复，本机播放未中断', 2400);
                if (WT.state && WT.state.video) syncPlayer(false);
            }
            reconcilePendingOps(WT.roomState);
            pumpPendingOps();
            measureOffset();
            startPingTimer();
        };
        es.onerror = function () {
            handleWatchStreamError(es);
        };
        es.addEventListener('state', function (ev) {
            if (WT.es !== es) return;
            var st = parseJson(ev.data);
            if (st) wtApplyState(st);
        });
        es.addEventListener('members', function (ev) {
            if (WT.es !== es) return;
            var list = parseJson(ev.data);
            if (Array.isArray(list)) {
                WT.members = list;
                syncHostFromMembers();
                updateBadges();
                updateWaitUi();
                updateControlsEnabled();
                renderPlaylist();
                refreshPreloads();
            }
        });
        es.addEventListener('chat-log', function (ev) {
            if (WT.es !== es) return;
            var d = parseJson(ev.data);
            WT.chat = d && Array.isArray(d.messages) ? d.messages : [];
        });
        es.addEventListener('chat', function (ev) {
            if (WT.es !== es) return;
            var msg = parseJson(ev.data);
            if (msg) { WT.chat.push(msg); if (WT.chat.length > 60) WT.chat.shift(); }
        });
        es.addEventListener('role', function (ev) {
            if (WT.es !== es) return;
            var d = parseJson(ev.data);
            if (!d || d.memberId !== WT.memberId) return;
            WT.isHost = !!d.isHost;
            if (d.isHost && d.hostToken) WT.hostToken = d.hostToken;
            if (!d.isHost) WT.hostToken = '';
            saveSession();
            updateRoomUi();
        });
        es.addEventListener('kicked', function (ev) {
            if (WT.es !== es) return;
            var d = parseJson(ev.data) || {};
            var keyNow = (WT.binding && WT.binding.key) ? WT.binding.key : '';
            WT.kickedKey = keyNow;
            closeStream();
            cancelWatchReconnect(true);
            var leaving = wtLeaveRoom(true);
            var afterLeave = function () {
                setNoRoom(true, '你已被房主移出一起看房间', '房主已将你移出当前一起看房间；重新点击 📺 可再次加入。');
                updateRoomUi();
            };
            if (leaving && typeof leaving.then === 'function') leaving.then(afterLeave); else afterLeave();
            wtNotify('你已被房主移出一起看房间' + (d.by ? '' : ''), 4200);
        });
        es.addEventListener('tick', function (ev) {
            if (WT.es !== es) return;
            // SSE 单向 tick 不参与 RTT 估算，仅用于在没有任何样本时给一个大概时间
            var d = parseJson(ev.data);
            if (d && typeof d.serverTime === 'number' && !WT.offsetSamples.length) {
                WT.offset = d.serverTime - Date.now();
            }
        });
        startSyncTimer();
    }

    function parseJson(s) {
        try { return JSON.parse(s); } catch (e) { return null; }
    }

    // ---------------- 同步状态 / 控制 ----------------

    function syncHostFromMembers() {
        var rs = WT.roomState || WT.state;
        if (rs && WT.members && WT.members.length) {
            var me = WT.members.find(function (m) { return m && m.id === WT.memberId; });
            if (me) {
                WT.isHost = rs.host === WT.memberId;
                if (!WT.isHost) WT.hostToken = '';
            }
        }
    }

    function canControl() {
        var rs = WT.roomState || WT.state;
        if (!rs) return false;
        return WT.isHost || rs.controlPolicy === 'everyone';
    }

    function viewerPlaylistAddSupported() {
        var rs = WT.roomState || WT.state;
        return !!(rs && Object.prototype.hasOwnProperty.call(rs, 'allowViewerPlaylistAdd'));
    }

    function roomAllowViewerPlaylistAdd() {
        var rs = WT.roomState || WT.state;
        return !!(rs && rs.allowViewerPlaylistAdd === true);
    }

    /** 房主始终可加点播；观众只有在房主开启“允许观众加点播”后可追加到末尾。 */
    function canAddToPlaylist() {
        if (!WT.roomId) return false;
        return !!WT.isHost || roomAllowViewerPlaylistAdd();
    }

    function updatePlaylistAddPermUi() {
        var cb = el('wtAllowViewerPlaylistAdd');
        var label = el('wtViewerPlaylistAddLabel');
        if (!cb) return;
        var supported = viewerPlaylistAddSupported() || !!WT.playlistPermBusy;
        var allow = roomAllowViewerPlaylistAdd();
        if (WT.playlistPermBusy && WT.pendingViewerAdd !== null) allow = WT.pendingViewerAdd === true;
        cb.checked = allow;
        var host = !!WT.isHost;
        cb.disabled = !host || !supported || !!WT.playlistPermBusy;
        if (label) {
            label.hidden = !supported;
            label.classList.toggle('wt-disabled', !host || !supported);
            label.title = !supported
                ? '同步服务版本较旧，暂不支持观众添加视频到播放列表'
                : (host
                    ? '开启后观众可以把视频追加到播放列表末尾；排序、移除和自动连播仍仅房主可改动'
                    : '只有房主可以设置是否允许观众添加视频到播放列表');
        }
    }

    function updatePolicyUi() {
        var cb = el('wtAllowEveryone');
        var label = el('wtPolicyLabel');
        if (cb) {
            var rs = WT.roomState || WT.state;
            var everyone = !!(rs && rs.controlPolicy === 'everyone');
            if (WT.policyBusy && WT.pendingPolicy) everyone = WT.pendingPolicy === 'everyone';
            cb.checked = everyone;
            var host = !!WT.isHost;
            cb.disabled = !host || !!WT.policyBusy;
            if (label) {
                label.classList.toggle('wt-disabled', !host);
                label.title = host
                    ? '开启后所有一起看成员都可以换片、拖动进度和控制播放；关闭后仅房主可控制'
                    : '只有房主可以设置是否向观众开放控制权限';
            }
        }
        updatePlaylistAddPermUi();
    }

    function updateBadges() {
        var role = el('wtRoleBadge');
        if (role) {
            var rsRole = WT.roomState || WT.state;
            var everyone = rsRole && rsRole.controlPolicy === 'everyone';
            role.textContent = WT.isHost ? '房主' : (everyone ? '观众（可控制）' : '观众');
            role.classList.toggle('wt-badge-host', WT.isHost);
        }
        var online = el('wtOnlineBadge');
        if (online) {
            var n = 0;
            for (var i = 0; i < WT.members.length; i++) if (WT.members[i] && WT.members[i].online) n++;
            online.textContent = n + ' 人在线';
        }
        updatePolicyUi();
        renderMembersPanel();
    }

    /** 一起看成员列表：显示在线/离线、房主、自己；仅当前房主可对其他在线成员发起转让。 */
    function renderMembersPanel(force) {
        var panel = el('wtMembersPanel');
        var list = el('wtMembersList');
        var btn = el('wtMembersToggle');
        var members = Array.isArray(WT.members) ? WT.members : [];
        var hasRoom = !!WT.roomId;
        if (btn) {
            btn.hidden = !hasRoom;
            btn.textContent = WT.membersOpen ? '成员 ▾' : '成员 ▸';
            btn.setAttribute('aria-expanded', String(!!(hasRoom && WT.membersOpen)));
            btn.title = WT.membersOpen ? '收起一起看成员列表' : '展开一起看成员列表';
        }
        if (panel) panel.hidden = !hasRoom || !WT.membersOpen;
        if (!panel || !list) return;
        var parts = [String(WT.roomId || ''), String(WT.memberId || ''), WT.isHost ? '1' : '0'];
        for (var i = 0; i < members.length; i++) {
            var x = members[i] || {};
            parts.push([x.id, x.name, x.online ? '1' : '0', x.isHost ? '1' : '0'].join('~'));
        }
        var sig = parts.join('|');
        if (!force && sig === WT.membersSig) return;
        WT.membersSig = sig;
        list.innerHTML = '';
        if (!hasRoom) return;
        if (!members.length) {
            var empty = document.createElement('div');
            empty.className = 'wt-members-empty';
            empty.textContent = '暂无成员';
            list.appendChild(empty);
            return;
        }
        var stateHost = (WT.roomState || WT.state) ? (WT.roomState || WT.state).host : '';
        var sorted = members.slice().sort(function (a, b) {
            var aSelf = a.id === WT.memberId, bSelf = b.id === WT.memberId;
            if (aSelf !== bSelf) return aSelf ? -1 : 1;
            var aHost = a.id === stateHost || !!a.isHost, bHost = b.id === stateHost || !!b.isHost;
            if (aHost !== bHost) return aHost ? -1 : 1;
            if (!!a.online !== !!b.online) return a.online ? -1 : 1;
            return (Number(a.joinedAt) || 0) - (Number(b.joinedAt) || 0);
        });
        var frag = document.createDocumentFragment();
        for (var j = 0; j < sorted.length; j++) {
            var m = sorted[j] || {};
            var isSelf = m.id === WT.memberId;
            var isHost = m.id === stateHost || !!m.isHost;
            var row = document.createElement('div');
            row.className = 'wt-member' + (m.online ? ' online' : ' offline') + (isSelf ? ' self' : '') + (isHost ? ' host' : '');
            row.setAttribute('data-member-id', String(m.id || ''));
            var dot = document.createElement('span');
            dot.className = 'wt-member-dot';
            dot.setAttribute('aria-hidden', 'true');
            row.appendChild(dot);
            var name = document.createElement('span');
            name.className = 'wt-member-name';
            name.textContent = String(m.name || '观众');
            name.title = name.textContent + (m.online ? '（在线）' : '（离线）');
            row.appendChild(name);
            if (isHost) {
                var hostTag = document.createElement('span');
                hostTag.className = 'wt-member-tag wt-member-tag-host';
                hostTag.textContent = '房主';
                row.appendChild(hostTag);
            }
            if (isSelf) {
                var selfTag = document.createElement('span');
                selfTag.className = 'wt-member-tag wt-member-tag-self';
                selfTag.textContent = '我';
                row.appendChild(selfTag);
            }
            if (!m.online) {
                var offTag = document.createElement('span');
                offTag.className = 'wt-member-tag wt-member-tag-off';
                offTag.textContent = '离线';
                row.appendChild(offTag);
            }
            if (WT.isHost && !isSelf && m.online && m.id) {
                var tbtn = document.createElement('button');
                tbtn.type = 'button';
                tbtn.className = 'wt-member-transfer';
                tbtn.setAttribute('data-member-id', String(m.id));
                tbtn.textContent = WT.transferBusyId === m.id ? '转让中…' : '转让房主';
                tbtn.disabled = !!WT.transferBusyId;
                tbtn.title = '把一起看房主转给「' + name.textContent + '」';
                tbtn.addEventListener('click', (function (target) {
                    return function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); if (ev && ev.stopPropagation) ev.stopPropagation(); wtTransferWatchHost(target); };
                })(m));
                row.appendChild(tbtn);
            }
            if (WT.isHost && !isSelf && m.id) {
                var kbtn = document.createElement('button');
                kbtn.type = 'button';
                kbtn.className = 'wt-member-kick';
                kbtn.setAttribute('data-member-id', String(m.id));
                kbtn.textContent = WT.kickBusyId === m.id ? '移出中…' : '踢出';
                kbtn.disabled = !!WT.kickBusyId || !!WT.transferBusyId;
                kbtn.title = '把「' + name.textContent + '」移出当前一起看房间';
                kbtn.addEventListener('click', (function (target) {
                    return function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); if (ev && ev.stopPropagation) ev.stopPropagation(); wtKickWatchMember(target); };
                })(m));
                row.appendChild(kbtn);
            }
            frag.appendChild(row);
        }
        list.appendChild(frag);
    }

    /** 转让房主忙碌状态只就地更新按钮，不整表重建，避免点击瞬间卡顿。 */
    function refreshMemberBusyUi() {
        var list = el('wtMembersList');
        if (!list) return;
        var btns = list.querySelectorAll ? list.querySelectorAll('.wt-member-transfer') : [];
        for (var i = 0; i < btns.length; i++) {
            var b = btns[i];
            var mid = b.getAttribute('data-member-id') || '';
            b.disabled = !!WT.transferBusyId || !!WT.kickBusyId;
            b.textContent = WT.transferBusyId && WT.transferBusyId === mid ? '转让中…' : '转让房主';
        }
        var kbtns = list.querySelectorAll ? list.querySelectorAll('.wt-member-kick') : [];
        for (var j = 0; j < kbtns.length; j++) {
            var kb = kbtns[j];
            var kmid = kb.getAttribute('data-member-id') || '';
            kb.disabled = !!WT.kickBusyId || !!WT.transferBusyId;
            kb.textContent = WT.kickBusyId && WT.kickBusyId === kmid ? '移出中…' : '踢出';
        }
    }

    async function wtKickWatchMember(member) {
        if (!WT.roomId || !member || !member.id) return;
        if (!WT.isHost) { wtNotify('只有当前一起看房主可以踢人', 3000); return; }
        if (WT.kickBusyId || WT.transferBusyId) return;
        var targetName = String(member.name || '观众');
        var ok = await wtConfirm(
            '确定把「' + targetName + '」移出当前一起看房间吗？\n被踢出的成员会断开一起看连接，可以重新点击 📺 再加入。',
            { title: '踢出一起看成员', okText: '踢出', cancelText: '取消', danger: true }
        );
        if (!ok) return;
        if (!WT.modalOpen || !WT.isHost || !WT.roomId) return;
        WT.kickBusyId = member.id;
        renderMembersPanel(true);
        try {
            var r = await wtPost('/api/watch/rooms/' + encodeURIComponent(WT.roomId) + '/kick', {
                memberId: WT.memberId,
                key: WT.memberKey,
                token: WT.hostToken,
                targetId: member.id
            }, 8000);
            if (r && r.ok) {
                if (r.state) wtApplyState(r.state);
                WT.members = (Array.isArray(WT.members) ? WT.members : []).filter(function (m) { return !m || m.id !== member.id; });
                updateBadges();
                wtNotify('已把「' + targetName + '」移出一起看房间', 2600);
            } else if (r && /只有房主/.test(String(r.error || ''))) {
                await wtRefreshWatchIdentity();
                wtNotify('一起看房主身份已更新，请重试', 3200);
            } else {
                wtNotify('踢人失败：' + ((r && r.error) || '未知错误'), 3600);
            }
        } finally {
            WT.kickBusyId = '';
            renderMembersPanel(true);
        }
    }

    async function wtTransferWatchHost(member) {
        if (!WT.roomId || !member || !member.id) return;
        if (!WT.isHost) { wtNotify('只有当前一起看房主可以转让房主', 3000); return; }
        if (WT.transferBusyId) return;
        var targetName = String(member.name || '观众');
        var ok = await wtConfirm(
            '确定把一起看房主转给「' + targetName + '」吗？\n转让后你会变为普通成员，只有新房主可以换片和控制播放；新房主也可以再转让房主。',
            { title: '转让一起看房主', okText: '确认转让', cancelText: '取消' }
        );
        if (!ok) return;
        if (!WT.modalOpen || !WT.isHost || !WT.state || !WT.memberId) { updateRoomUi(); return; }
        if (WT.transferBusyId) return;
        WT.transferBusyId = member.id;
        refreshMemberBusyUi();
        updateControlsEnabled();
        try {
            var done = await submitState({ transferHostTo: member.id });
            if (done) {
                var latest = WT.roomState || WT.state || {};
                if (latest.host && latest.host !== member.id) {
                    // 服务端返回成功但权威状态里的房主没变：不能提示成功，按最新身份刷新。
                    wtNotify('转让房主未生效，正在刷新房间身份…', 3200);
                    await wtRefreshWatchIdentity();
                } else {
                    wtNotify('已把一起看房主转给「' + targetName + '」', 3200);
                }
            }
        } finally {
            WT.transferBusyId = '';
            refreshMemberBusyUi();
            updateRoomUi();
        }
    }

    async function setWaitForReady(next) {
        if (!WT.roomId) return false;
        next = !!next;
        if (!canControl()) {
            wtNotify('只有可控制播放的成员可以设置等待开播', 3000);
            updateWaitUi();
            return false;
        }
        var rs = WT.roomState || WT.state || {};
        if (!waitFeatureSupported(rs)) {
            wtNotify('同步服务版本较旧，暂不支持等待开播；请先更新并重启同步服务', 3600);
            updateWaitUi();
            return false;
        }
        if (WT.waitBusy) { updateWaitUi(); return false; }
        var prev = rs.waitForReady === true;
        if (prev === next) { updateWaitUi(); return true; }
        WT.waitBusy = true;
        if (WT.roomState) WT.roomState = Object.assign({}, WT.roomState, { waitForReady: next });
        if (WT.state) WT.state = Object.assign({}, WT.state, { waitForReady: next });
        updateWaitUi();
        updateControlsEnabled();
        var ok = false;
        try {
            ok = await submitState({ waitForReady: next });
            if (!ok) {
                if (WT.roomState && WT.roomState.waitForReady === next) {
                    WT.roomState = Object.assign({}, WT.roomState, { waitForReady: prev });
                }
                if (WT.state && WT.state.waitForReady === next) {
                    WT.state = Object.assign({}, WT.state, { waitForReady: prev });
                }
            }
        } finally {
            WT.waitBusy = false;
            updateWaitUi();
            updateControlsEnabled();
        }
        if (ok) {
            wtNotify(next
                ? '已开启等待开播：下次切换新视频会先等在线成员准备好'
                : '已关闭等待开播：新视频将直接开始', 3200);
        }
        return ok;
    }

    async function forceWaitStart() {
        var rs = WT.roomState || WT.state || {};
        if (!canControl()) {
            wtNotify('只有可控制播放的成员可以强制开始', 3000);
            return false;
        }
        if (!waitStateActive(rs)) {
            wtNotify('当前没有等待中的开播屏障', 2600);
            return false;
        }
        if (WT.waitBusy) return false;
        WT.waitBusy = true;
        updateWaitUi();
        var ok = false;
        try {
            ok = await submitState({ forceStart: true });
        } finally {
            WT.waitBusy = false;
            updateWaitUi();
            updateControlsEnabled();
        }
        if (ok) wtNotify('已强制开始：即将按统一时间开播', 2600);
        return ok;
    }

    function updateRoomUi() {
        updateLockUi();
        renderMembersPanel();
        renderPlaylist();
        refreshPreloads();
        renderFavorites();
        var setup = el('wtSetup');
        if (setup) setup.hidden = !!WT.roomId;
        var panel = el('wtRoomPanel');
        if (panel) panel.hidden = !WT.roomId;
        if (!WT.roomId) return;
        var label = el('wtRoomLabel');
        if (label) {
            var ctxName = WT.binding && WT.binding.drrrRoomName ? WT.binding.drrrRoomName : '';
            var rs = WT.roomState || WT.state;
            var title = ctxName || (rs && rs.title ? rs.title : '');
            label.textContent = title || '未命名房间';
        }
        var stat = el('wtStatus');
        if (stat) stat.textContent = WT.connected ? '已连接' : '重连中…';
        var skew = el('wtSkew');
        if (skew) skew.textContent = Math.round(WT.offset) + ' ms';
        var stage = el('wtSyncStage');
        if (stage) stage.textContent = WT.stage || '空闲';
        var ver = el('wtVersion');
        if (ver) ver.textContent = String((WT.roomState || WT.state) ? (WT.roomState || WT.state).version : 0);
        var nowEl = el('wtNowWatching');
        if (nowEl) {
            var nowVideo = (WT.roomState || WT.state) && (WT.roomState || WT.state).video;
            var nowTitle = nowVideo ? (playlistTitleText(nowVideo) || '未命名视频') : '等待房主选择视频';
            nowEl.textContent = nowTitle;
            nowEl.title = nowTitle;
        }
        updateBadges();
        updateWaitUi();
        updateControlsEnabled();
        updateWatchIcon();
    }

    function updateControlsEnabled() {
        var can = canControl();
        var hasVideo = !!(WT.state && WT.state.video);
        var waitHold = waitStateActive(WT.state);
        // 输入框对所有房间成员可编辑（可用来解析并加入本地收藏）；真正换片仍只由可控成员执行。
        if (el('wtSourceInput')) el('wtSourceInput').disabled = false;
        if (el('wtLoadSource')) el('wtLoadSource').disabled = !can || !!(el('wtLoadSource').dataset.busy);
        var addBtn = el('wtAddPlaylist');
        if (addBtn) {
            var canAdd = canAddToPlaylist();
            addBtn.hidden = !canAdd;
            addBtn.disabled = !canAdd || WT.playlistBusy || !WT.roomId;
            addBtn.dataset.busy = WT.playlistBusy ? '1' : '';
            addBtn.textContent = WT.playlistBusy ? '解析中…' : '＋ 加入播放列表';
            addBtn.title = WT.isHost
                ? '把输入框中的视频加入播放列表'
                : '房主已允许观众添加：视频会追加到播放列表末尾';
        }
        if (el('wtPlayBtn')) el('wtPlayBtn').disabled = !hasVideo || waitHold;
        // 所有观看者都可以拖动自己的进度条（手动本地拖动；房主/可控成员仍提交房间状态）。
        if (el('wtSeek')) el('wtSeek').disabled = !hasVideo || waitHold;
        if (el('wtBiliPart')) el('wtBiliPart').disabled = !can || !!WT.partBusy;
        updateSearchAddButton();
        updateSearchAddButtons();
        updatePlaylistAddPermUi();
        updateSyncUi();
        updatePlayButtonLabel();
        renderFavorites();
    }

    /** 搜索点击播放后：当前视频不在播放列表且本账号可加列表（房主或已获授权观众）时，在视频封面显示「添加点播」。 */
    function searchAddTargetVideo() {
        if (!WT.roomId || !canAddToPlaylist()) return null;
        var cur = WT.state && WT.state.video;
        if (!cur) return null;
        var key = mediaSourceKey(cur);
        if (!key || !WT.searchPlayKey || key !== WT.searchPlayKey) return null;
        var list = roomPlaylist();
        for (var i = 0; i < list.length; i++) {
            if (samePlaylistVideo(list[i], cur)) return null;
        }
        return cur;
    }

    function updateSearchAddButton() {
        var btn = el('wtAddSearchPlaylist');
        if (!btn) return;
        var target = searchAddTargetVideo();
        var show = !!target;
        btn.hidden = !show;
        btn.disabled = !show || !!WT.playlistBusy;
        if (!show) return;
        var atLimit = roomPlaylist().length >= MAX_PLAYLIST;
        btn.disabled = atLimit || !!WT.playlistBusy;
        btn.title = atLimit
            ? '播放列表已达上限（' + MAX_PLAYLIST + ' 项）'
            : '把当前搜索播放的视频按点播顺序追加到播放列表末尾';
    }

    async function addCurrentSearchToPlaylist() {
        var video = searchAddTargetVideo();
        if (!video) { updateSearchAddButton(); return false; }
        if (!canAddToPlaylist()) { wtNotify('房主尚未允许观众添加视频到播放列表', 3000); return false; }
        if (WT.playlistBusy) return false;
        WT.playlistBusy = true;
        updateSearchAddButton();
        try {
            var ok = await appendPlaylistVideo(video);
            if (ok) wtNotify('已添加到播放列表末尾：' + playlistTitleText(video), 2600);
            return ok;
        } finally {
            WT.playlistBusy = false;
            updateSearchAddButton();
        }
    }

    function updateSyncUi() {
        var cb = el('wtAutoSync');
        var label = el('wtAutoSyncLabel');
        var btn = el('wtResync');
        var host = !!WT.isHost;
        if (cb) {
            cb.checked = host ? true : WT.autoSync !== false;
            cb.disabled = host;
        }
        if (label) {
            label.classList.toggle('wt-disabled', host);
            label.title = host
                ? '你是房主，时间线以你为准，无需自动同步'
                : '勾选：房主播放/暂停、拖动、换片时自动硬对齐；不勾选：本机自由播放，只有点「同步到房主」才对齐';
        }
        if (btn) {
            var rs = WT.roomState || WT.state;
            btn.disabled = host || !(rs && rs.video) || !WT.connected || WT.syncOffline || WT.offlinePending;
            btn.title = host
                ? '你是房主，时间线以你为准'
                : '立即对齐房主当前播放的视频、进度与播放状态（不改变自动同步开关）';
        }
        updateDriftHint();
        updateWaitUi();
    }

    /** 同步服务是否包含等待开播字段；旧服务缺字段时客户端完全退回原有播放逻辑。 */
    function waitFeatureSupported(st) {
        return !!(st && (Object.prototype.hasOwnProperty.call(st, 'waiting')
            || Object.prototype.hasOwnProperty.call(st, 'waitForReady')
            || Object.prototype.hasOwnProperty.call(st, 'playAt')));
    }

    function waitStateActive(st) {
        return !!(st && (st.waiting === true || (Number(st.playAt) || 0) > 0));
    }

    function waitReadyCounts(st) {
        var list = WT.members && WT.members.length ? WT.members
            : (st && Array.isArray(st.members) ? st.members : []);
        var online = 0, ready = 0;
        for (var i = 0; i < list.length; i++) {
            var m = list[i] || {};
            if (!m.online) continue;
            online++;
            if (m.ready) ready++;
        }
        if (!list.length && st) {
            online = Math.max(0, Number(st.onlineCount) || 0);
            ready = Math.max(0, Number(st.readyCount) || 0);
        }
        return { online: online, ready: ready };
    }

    function waitStartKeyOf(st) {
        if (!st || !st.video) return '';
        return mediaSourceKey(st.video) + '@' + (Number(st.waitStartedAt) || 0);
    }

    function updateWaitUi() {
        var row = el('wtWaitRow');
        var label = el('wtWaitReadyLabel');
        var cb = el('wtWaitReady');
        var hint = el('wtWaitHint');
        var force = el('wtWaitForce');
        var rs = WT.roomState || WT.state;
        var supported = waitFeatureSupported(rs);
        var control = canControl();
        var waiting = !!(rs && rs.waiting === true);
        var playAt = Number(rs && rs.playAt) || 0;
        var active = waiting || playAt > 0;
        var show = supported && !!(control || active);
        if (row) row.hidden = !show;
        if (label) {
            label.hidden = !control;
            label.classList.toggle('wt-disabled', !control);
        }
        if (cb) {
            cb.checked = !!(rs && rs.waitForReady === true);
            cb.disabled = !supported || !control || !!WT.waitBusy;
            cb.title = !supported
                ? '当前同步服务版本不支持等待开播'
                : (control
                    ? '开启后，切换新视频时等待在线成员准备好开头缓冲再统一开播；晚到成员默认按当前进度合流'
                    : '只有可控制播放的成员可以设置等待开播');
        }
        if (hint) {
            var text = '';
            var cls = '';
            if (supported) {
                if (waiting) {
                    var counts = waitReadyCounts(rs);
                    text = '等待开播：' + counts.ready + '/' + counts.online + ' 人已就绪';
                    var deadline = Number(rs.waitDeadlineAt) || 0;
                    if (deadline > 0) {
                        var left = Math.max(0, Math.ceil((deadline - serverNow()) / 1000));
                        text += left > 0 ? ' · 约 ' + left + ' 秒后自动开始' : ' · 即将自动开始';
                    }
                    cls = 'wt-wait-on';
                } else if (playAt > 0) {
                    var remain = Math.max(0, Math.ceil((playAt - serverNow()) / 1000));
                    text = remain > 0 ? '即将开播：' + remain + ' 秒后统一开始' : '即将开播…';
                    cls = 'wt-wait-go';
                } else if (control) {
                    text = (rs && rs.waitForReady === true)
                        ? '新视频开播前会等待在线成员准备好'
                        : '新视频将直接开始（不等待）';
                }
            }
            hint.textContent = text;
            hint.classList.toggle('wt-wait-on', cls === 'wt-wait-on');
            hint.classList.toggle('wt-wait-go', cls === 'wt-wait-go');
        }
        if (force) {
            force.hidden = !(supported && active && control);
            force.disabled = !!WT.waitBusy;
            force.textContent = '立即开始';
            force.title = waiting
                ? '不等剩余未就绪成员，立即约定统一开播时间'
                : '把已约定的开播时间提前到几秒后';
        }
    }

    function clearWaitStartTimer() {
        if (WT.waitStartTimer) {
            clearTimeout(WT.waitStartTimer);
            WT.waitStartTimer = null;
        }
        WT.waitStartPlayAt = 0;
    }

    /** 到达服务端约定的 playAt 时，客户端本地也按同一服务器时间锚点起播（不依赖 release 广播的到达延迟）。 */
    function maybeStartFromPlayAt(target) {
        var st = WT.state;
        if (!st || !st.video || st.waiting === true) return false;
        if (Number(st.playAt) !== Number(target)) return false;
        if (!WT.connected || WT.syncOffline) return false;
        if (serverNow() < target) { scheduleWaitStart(st); return false; }
        if (!WT.media || mediaSourceKey(WT.media.sourceVideo) !== mediaSourceKey(st.video)) return false;
        if (WT.loadingSource) return false;
        if (!WT.isHost && WT.autoSync === false) return false;
        clearWaitStartTimer();
        // 本地把待开播状态转为播放；权威 roomState 仍等 service 的 playAt release 事件，
        // 这期间不提交任何状态，避免和已有统一锚点重复/提前推进房间时间线。
        WT.state = Object.assign({}, st, {
            paused: false,
            ended: false,
            waiting: false,
            playAt: 0,
            position: 0,
            serverTime: Number(target) || serverNow()
        });
        WT.pendingHardAlign = true;
        WT.endedKey = '';
        WT.endedVersion = 0;
        WT.endedRejectedKey = '';
        WT.pendingGesture = false;
        syncPlayer(true);
        updateWaitUi();
        updateControlsEnabled();
        return true;
    }

    function scheduleWaitStart(st) {
        clearWaitStartTimer();
        if (!st || !st.video || st.waiting === true) return;
        var playAt = Number(st.playAt) || 0;
        if (!(playAt > 0)) return;
        if (!WT.isHost && WT.autoSync === false) return;
        if (!WT.connected || WT.syncOffline) return;
        WT.waitStartPlayAt = playAt;
        var delay = playAt - serverNow();
        if (delay <= 0) {
            maybeStartFromPlayAt(playAt);
            return;
        }
        WT.waitStartTimer = setTimeout(function () {
            WT.waitStartTimer = null;
            WT.waitStartPlayAt = 0;
            maybeStartFromPlayAt(playAt);
        }, delay);
    }

    function maybeStartScheduledWait() {
        var st = WT.state;
        if (!st || !st.video || st.waiting === true) return false;
        var playAt = Number(st.playAt) || 0;
        if (!(playAt > 0)) return false;
        if (!WT.connected || WT.syncOffline) return false;
        if (serverNow() < playAt) return false;
        return maybeStartFromPlayAt(playAt);
    }

    /** 本机媒体开头缓冲判定：返回空串表示可播，否则返回具体阻塞原因（起播诊断与等待就绪共用）。 */
    function localMediaStartBlock() {
        if (WT.loadingSource) return 'loading';
        if (!WT.media || !WT.media.sourceVideo) return 'no-media';
        var v = el('wtVideo'), a = el('wtAudio');
        if (!v) return 'no-video-el';
        if (v.error) return 'video-error';
        if (v.readyState < 3) return 'video-ready-state';
        var b = null;
        try { b = v.buffered; } catch (e) { b = null; }
        if (!b || !b.length) return 'video-no-buffered';
        var bStart = Number(b.start(0)) || 0;
        var bEnd = Number(b.end(0)) || 0;
        if (!(bEnd > 0.12)) return 'video-buffer-too-short';
        if (bStart > 0.75) return 'video-buffer-offset';
        if (WT.media.audioUrl) {
            if (!a) return 'no-audio-el';
            if (a.error) return 'audio-error';
            if (!a.src) return 'audio-no-src';
            if (a.readyState < 2) return 'audio-ready-state';
            var ab = null;
            try { ab = a.buffered; } catch (e2) { ab = null; }
            if (!ab || !ab.length) return 'audio-no-buffered';
            if (!(Number(ab.end(0)) > 0.12)) return 'audio-buffer-too-short';
        }
        return '';
    }

    /** 本机媒体/缓冲/加载状态快照，写入 lastPendingStartBlock / lastWaitReadyBlock / lastEndedRejected 供复现定位。 */
    function mediaStartDiag() {
        var v = el('wtVideo'), a = el('wtAudio');
        var d = {
            at: Date.now(),
            loadingSource: !!WT.loadingSource,
            loadingKey: WT.loadingKey || '',
            loadedKey: WT.loadedKey || '',
            mediaKey: (WT.media && WT.media.key) || '',
            mediaSourceKey: (WT.media && WT.media.sourceVideo) ? mediaSourceKey(WT.media.sourceVideo) : '',
            stateKey: (WT.state && WT.state.video) ? mediaSourceKey(WT.state.video) : '',
            roomStateKey: (WT.roomState && WT.roomState.video) ? mediaSourceKey(WT.roomState.video) : '',
            pendingStartKey: WT.pendingStartKey || '',
            mse: !!(WT.media && WT.media.mse),
            readyState: v ? v.readyState : -1,
            networkState: v ? v.networkState : -1,
            errorCode: v && v.error ? (v.error.code || 0) : 0,
            currentTime: v ? (Number(v.currentTime) || 0) : 0,
            duration: v && isFinite(v.duration) ? Number(v.duration) : 0,
            audioUrl: !!(WT.media && WT.media.audioUrl),
            audioReadyState: a ? a.readyState : -1,
            audioErrorCode: a && a.error ? (a.error.code || 0) : 0,
            statePaused: WT.state ? !!WT.state.paused : null,
            waiting: !!(WT.roomState && WT.roomState.waiting === true),
            connected: !!WT.connected,
            syncOffline: !!WT.syncOffline,
            readyKey: WT.readyKey || '',
            stage: WT.stage || ''
        };
        try {
            var ov = el('wtOverlay');
            if (ov && !ov.hidden) d.overlay = String(ov.textContent || '').slice(0, 160);
        } catch (e) { /* 忽略 */ }
        try {
            if (v && v.buffered && v.buffered.length) {
                d.videoBufferedStart = Number(v.buffered.start(0)) || 0;
                d.videoBufferedEnd = Number(v.buffered.end(0)) || 0;
                d.videoBufferedRanges = v.buffered.length;
            }
            if (a && a.buffered && a.buffered.length) {
                d.audioBufferedStart = Number(a.buffered.start(0)) || 0;
                d.audioBufferedEnd = Number(a.buffered.end(0)) || 0;
            }
        } catch (e2) { /* 忽略 */ }
        return d;
    }

    /** 本机当前媒体是否已在开头缓冲到可播放（等待开播“就绪”与两段式起播共用）。 */
    function localMediaBufferedAtStart() {
        return !localMediaStartBlock();
    }

    function recordWaitReadyBlock(reason) {
        var d = mediaStartDiag();
        d.reason = String(reason || 'unknown');
        WT.lastWaitReadyBlock = d;
    }

    /** 等待开播的“就绪”= 当前视频已加载到开头可播放缓冲，而不是仅解析成功/元数据就绪。 */
    function localMediaReadyForWait() {
        var rs = WT.roomState;
        if (!rs || rs.waiting !== true || !rs.video || !WT.state || !WT.state.video) return false;
        if (!WT.media || !WT.media.sourceVideo) { recordWaitReadyBlock('no-media'); return false; }
        if (WT.loadingSource) { recordWaitReadyBlock('loading'); return false; }
        var key = mediaSourceKey(rs.video);
        if (mediaSourceKey(WT.media.sourceVideo) !== key) { recordWaitReadyBlock('media-key-mismatch'); return false; }
        if (mediaSourceKey(WT.state.video) !== key) { recordWaitReadyBlock('state-key-mismatch'); return false; }
        var block = localMediaStartBlock();
        if (block) { recordWaitReadyBlock(block); return false; }
        return true;
    }

    /** 等待期间开头缓冲就绪后上报一次 ready；失败/重连/新等待会重新上报。 */
    function maybeReportReady() {
        return reportReadyInner().catch(function () {
            WT.readyRetryAt = Date.now() + 1500;
            WT.readySending = false;
            return false;
        });
    }

    async function reportReadyInner() {
        var rs = WT.roomState;
        if (!rs || rs.waiting !== true || !waitFeatureSupported(rs)) return false;
        // 手动同步观看者不参与全房统一开播，不能上报 ready 让其他客户端提前起播。
        if (!WT.isHost && WT.autoSync === false) { recordWaitReadyBlock('manual-sync'); return false; }
        if (!WT.roomId || !WT.memberId || !WT.memberKey || !WT.connected || WT.syncOffline) {
            recordWaitReadyBlock(!WT.roomId || !WT.memberId || !WT.memberKey ? 'no-identity' : 'offline');
            return false;
        }
        if (WT.readySending) return false;
        var key = waitStartKeyOf(rs);
        if (!key || WT.readyKey === key) return false;
        if (Date.now() < WT.readyRetryAt) return false;
        if (!localMediaReadyForWait()) return false;
        WT.readySending = true;
        var roomId = WT.roomId;
        var epoch = WT.clockEpoch;
        try {
            var r = await wtPost('/api/watch/rooms/' + encodeURIComponent(roomId) + '/ready', {
                memberId: WT.memberId,
                key: WT.memberKey,
                ready: true,
                waitStartedAt: Number(WT.roomState && WT.roomState.waitStartedAt) || 0
            });
            if (WT.roomId !== roomId || WT.clockEpoch !== epoch) return false;
            if (!r || !r.ok) {
                recordWaitReadyBlock('ready-post-failed');
                WT.readyRetryAt = Date.now() + 1500;
                return false;
            }
            WT.readyRetryAt = 0;
            WT.lastWaitReadyBlock = null;
            // 只有等待仍在同一视频/同一等待轮次时才记为已上报；广播/响应状态仍以 SSE state 为准。
            if (WT.roomState && WT.roomState.waiting === true && waitStartKeyOf(WT.roomState) === key) {
                WT.readyKey = key;
            }
            updateWaitUi();
            return true;
        } catch (e) {
            recordWaitReadyBlock('ready-post-failed');
            WT.readyRetryAt = Date.now() + 1500;
            return false;
        } finally {
            WT.readySending = false;
        }
    }

    /** 手动同步观看者退出等待：保留已加载画面/视频，退回普通本机暂停，不自动跟随 playAt。 */
    function leaveLocalWaitForManual() {
        if (!waitStateActive(WT.state)) return false;
        clearWaitStartTimer();
        WT.state = Object.assign({}, WT.state, {
            waiting: false,
            playAt: 0,
            paused: true,
            ended: false,
            position: 0,
            serverTime: serverNow()
        });
        WT.pendingHardAlign = false;
        WT.pendingGesture = false;
        syncPlayer(false);
        updateWaitUi();
        updateControlsEnabled();
        return true;
    }

    /** 观看者取消自动同步时，向服务端撤销本等待轮次的 ready，避免仍按“已就绪”计数。 */
    function withdrawWaitReady() {
        var rs = WT.roomState;
        var hadReady = !!WT.readyKey;
        WT.readyKey = '';
        if (!rs || rs.waiting !== true || !WT.roomId || !WT.memberId || !WT.memberKey) return;
        if (!hadReady && !WT.readySending) return;
        var roomId = WT.roomId;
        wtPost('/api/watch/rooms/' + encodeURIComponent(roomId) + '/ready', {
            memberId: WT.memberId,
            key: WT.memberKey,
            ready: false,
            waitStartedAt: Number(rs.waitStartedAt) || 0
        }).catch(function () { /* 撤销失败由服务端离线/超时清理兜底 */ });
    }

    function updateDriftHint() {
        var hint = el('wtDriftHint');
        if (!hint) return;
        hint.classList.remove('wt-drift-ok', 'wt-drift-off');
        if (WT.isHost || !WT.roomState || !WT.roomState.video) {
            hint.textContent = '';
            hint.title = '';
            return;
        }
        if (!WT.connected || WT.syncOffline) {
            hint.textContent = '同步离线';
            hint.title = '同步连接重连中，本机播放继续；连接恢复后可继续同步';
            hint.classList.add('wt-drift-off');
            return;
        }
        var rs = WT.roomState;
        if (WT.pendingNext) {
            var pendingVideo = (WT.pendingNext && WT.pendingNext.video) || rs.video;
            hint.textContent = '等待本机播完后切换';
            hint.classList.add('wt-drift-off');
            hint.title = '房主已切到下一项：' + ((pendingVideo && pendingVideo.title) || '新视频') + '；本机当前视频自然播完后自动切换并硬对齐';
            return;
        }
        if (rs.waiting === true) {
            hint.textContent = '等待开播';
            hint.classList.add('wt-drift-off');
            hint.title = '正在等待在线成员准备好开头缓冲；未就绪的成员不会阻塞已就绪客户端开始';
            return;
        }
        if ((Number(rs.playAt) || 0) > 0) {
            hint.textContent = '即将统一开播';
            hint.classList.add('wt-drift-off');
            hint.title = '全员已就绪或已超时，客户端将按同一服务器时间锚点开始播放';
            return;
        }
        if (!WT.state || !WT.state.video) {
            hint.textContent = WT.autoSync ? '等待对齐房主…' : '未同步到房主';
            hint.title = '点击「同步到房主」加载房主正在播放的视频';
            return;
        }
        if (mediaSourceKey(rs.video) !== mediaSourceKey(WT.state.video)) {
            hint.textContent = '房主已换视频';
            hint.classList.add('wt-drift-off');
            hint.title = '房主当前播放：' + (rs.video.title || '另一视频') + '；点「同步到房主」切换并硬对齐';
            return;
        }
        if (rs.ended === true) {
            var endedLatched = !!(WT.endedKey && WT.media && WT.endedKey === WT.media.key);
            var ev = el('wtVideo');
            if (endedLatched || (ev && ev.ended)) {
                hint.textContent = '已结束';
                hint.classList.add('wt-drift-ok');
                hint.title = '房主与本机均已播完当前视频';
            } else {
                hint.textContent = '房主已播完，本机继续播完';
                hint.classList.add('wt-drift-off');
                hint.title = '房主已播完当前视频；本机仍在播放最后一段，将在自然播完后显示已结束';
            }
            return;
        }
        if (WT.endedKey && WT.media && WT.endedKey === WT.media.key) {
            hint.textContent = '本机已播完，等待房主';
            hint.classList.add('wt-drift-off');
            hint.title = '本机已播完当前视频，等待房主状态同步';
            return;
        }
        var v = el('wtVideo');
        if (!v || v.readyState < 1) {
            hint.textContent = '';
            hint.title = '';
            return;
        }
        var during = (isFinite(v.duration) && v.duration > 0) ? v.duration : ((WT.media && WT.media.duration) || 0);
        var hostPos = expectedPosition(rs, during);
        var localPos = Number(v.currentTime) || 0;
        var diff = hostPos - localPos;
        if (Math.abs(diff) < 0.3) {
            hint.textContent = '已对齐';
            hint.classList.add('wt-drift-ok');
            hint.title = '与房主进度基本一致';
        } else if (diff > 0) {
            hint.textContent = '落后 ' + diff.toFixed(1) + 's';
            hint.classList.add('wt-drift-off');
            hint.title = '本机比房主慢 ' + diff.toFixed(1) + ' 秒；点「同步到房主」立即硬对齐';
        } else {
            hint.textContent = '领先 ' + (-diff).toFixed(1) + 's';
            hint.classList.add('wt-drift-off');
            hint.title = '本机比房主快 ' + (-diff).toFixed(1) + ' 秒；点「同步到房主」立即硬对齐';
        }
    }

    function updatePlayButtonLabel() {
        var btn = el('wtPlayBtn');
        if (!btn) return;
        if (!WT.state || !WT.state.video) { btn.textContent = '▶'; btn.title = '播放'; return; }
        if (WT.endedRejectedKey && WT.media && WT.endedRejectedKey === WT.media.key) {
            btn.textContent = '▶';
            btn.title = '重试播放';
            return;
        }
        var paused = !!WT.state.paused;
        btn.textContent = paused ? '▶' : '⏸';
        if (canControl()) btn.title = paused ? '播放' : '暂停';
        else btn.title = paused ? '本地播放（仅影响自己）' : '本地暂停（仅影响自己）';
    }

    /**
     * 刷新本端在同步房间里的成员身份与角色。
     * 复用现有 memberId/memberKey 重新 enter：若旧会话已被服务端移除，会作为新成员加入
     * （空房间时仍是新房主）；若令牌已被轮换，则以服务端返回的 isHost/hostToken 为准。
     */
    async function wtRefreshWatchIdentity() {
        if (!WT.modalOpen || !WT.roomId || !WT.binding) return false;
        var bind = WT.binding;
        var ok = await enterDrrrBinding({
            roomId: bind.drrrRoomId,
            roomName: bind.drrrRoomName,
            name: bind.memberName || '观众'
        }, bind.key, false);
        return ok === true && !!(WT.roomId && WT.binding && WT.state);
    }

    /**
     * 提交房间状态的底层入口：把结果明确分为 ok / rejected / unknown。
     * unknown（超时、断网、5xx、HTTP 200 非 JSON）代表服务端可能已生效也可能没生效，
     * 调用方必须保留意图并用 SSE/房间状态对账，不能直接回滚或丢弃。
     */
    async function submitStateEx(patch, identityRetried, opts) {
        opts = opts || {};
        if (!WT.roomId) {
            return { status: 'rejected', error: '未加入房间', state: null, notify: opts.silentNotify ? '' : '请先创建或加入房间' };
        }
        if (!canControl()) {
            var err0 = '当前账号不是房主';
            WT.lastControlError = err0;
            WT.lastSubmitOutcome = { status: 'rejected', error: err0, at: Date.now() };
            return { status: 'rejected', error: err0, state: null, notify: opts.silentNotify ? '' : '当前房间只有房主可以控制播放' };
        }
        // 手动播放/拖动/暂停等显式操作取代“新视频暂停公告后的自动开始”等待。
        // 新视频暂停公告（patch.video + paused:true）不受影响；待办重试通过 opts.keepVideoOp 跳过。
        if (!opts.keepVideoOp && (patch.paused === false || (patch.video === undefined && patch.position !== undefined))) {
            clearPendingStart('manual-control');
            clearPlaybackOp('manual-control');
        }
        var body = { memberId: WT.memberId, key: WT.memberKey };
        if (WT.hostToken) body.token = WT.hostToken;
        for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) body[k] = patch[k];
        var res = await wtPostOutcome('/api/watch/rooms/' + encodeURIComponent(WT.roomId) + '/state', body, STATE_REQUEST_TIMEOUT_MS);
        if (res.kind === 'unknown') {
            WT.lastControlError = res.error || '同步响应异常';
            WT.lastSubmitOutcome = {
                status: 'unknown', error: WT.lastControlError, reason: res.reason || '',
                httpStatus: res.httpStatus || 0, at: Date.now()
            };
            return { status: 'unknown', error: WT.lastControlError, reason: res.reason || '', httpStatus: res.httpStatus || 0, state: null, notify: '' };
        }
        var r = res.json;
        var httpStatus = res.httpStatus;
        if (httpStatus >= 500) {
            var err5 = String((r && r.error) || ('HTTP ' + httpStatus));
            WT.lastControlError = err5;
            WT.lastSubmitOutcome = { status: 'unknown', error: err5, reason: 'http-5xx', httpStatus: httpStatus, at: Date.now() };
            return { status: 'unknown', error: err5, reason: 'http-5xx', httpStatus: httpStatus, state: (r && r.state) || null, notify: '' };
        }
        if (!r || r.ok !== true) {
            var errText = String((r && r.error) || ('HTTP ' + httpStatus));
            // 本地桥接/反代有时把“无法连接同步服务”包装成 HTTP 200 或 4xx 的 JSON；这类也不是明确业务拒绝。
            if (/无法连接一起看同步服务|同步服务响应超时|无法连接|Bad Gateway/i.test(errText)) {
                WT.lastControlError = errText;
                WT.lastSubmitOutcome = { status: 'unknown', error: errText, reason: 'bridge', httpStatus: httpStatus, at: Date.now() };
                return { status: 'unknown', error: errText, reason: 'bridge', httpStatus: httpStatus, state: null, notify: '' };
            }
            // 本地缓存的 isHost 仍为 true 但 hostToken 已过期/丢失时，服务端会以 403「只有房主可以…」拒绝。
            // 自动向同步服务重新认证一次身份；仍可控制则以新令牌重试原操作，否则把最新角色同步到界面。
            if (!identityRetried && /只有房主/.test(errText)) {
                var recovered = await wtRefreshWatchIdentity();
                if (recovered && canControl()) return submitStateEx(patch, true, opts);
                if (recovered) {
                    var roleErr = '当前账号不是房主';
                    WT.lastControlError = roleErr;
                    WT.lastSubmitOutcome = { status: 'rejected', error: roleErr, httpStatus: httpStatus, at: Date.now() };
                    return {
                        status: 'rejected', error: roleErr, state: null,
                        notify: opts.silentNotify ? '' : '一起看房主身份已更新：当前账号不是房主，控制权已同步'
                    };
                }
            }
            WT.lastControlError = errText;
            WT.lastSubmitOutcome = { status: 'rejected', error: errText, httpStatus: httpStatus, at: Date.now() };
            return { status: 'rejected', error: errText, state: (r && r.state) || null, notify: opts.silentNotify ? '' : ('控制失败：' + errText) };
        }
        WT.lastControlError = '';
        // 响应与 SSE 走不同连接：若更新的房间状态已经先到（例如另一成员的 ready 广播/后续控制），
        // 旧的提交回执不能把本机状态倒回旧版本。
        var applyState = r.state;
        if (applyState && WT.roomState) {
            var applyVer = Number(applyState.version);
            var curVer = Number(WT.roomState.version);
            if (isFinite(applyVer) && isFinite(curVer) && applyVer < curVer) applyState = null;
        }
        if (applyState) wtApplyState(applyState, !WT.isHost && WT.autoSync === false && canControl());
        WT.lastSubmitOutcome = { status: 'ok', error: '', httpStatus: httpStatus, at: Date.now() };
        return { status: 'ok', error: '', state: applyState || r.state || null, httpStatus: httpStatus, notify: '' };
    }

    async function submitState(patch, identityRetried) {
        var out = await submitStateEx(patch, identityRetried);
        if (out.status === 'ok') return true;
        WT.lastControlError = out.error || '未知错误';
        if (out.notify) wtNotify(out.notify, 3600);
        else wtNotify('控制失败：' + WT.lastControlError, 3600);
        return false;
    }

    /** 登记本机刚以暂停态公告的新视频 key；成功后由 maybeAutoStartPendingVideo 提交起播。 */
    function armPendingStart(key) {
        WT.pendingStartKey = key;
        WT.lastPendingStartBlock = null;
    }

    /** 清除 pendingStartKey / video 待办并记录清除原因，复现时可区分“判定卡住”与“被取消/已提交”。 */
    function clearPendingStart(reason, key) {
        var op = WT.pendingOps && WT.pendingOps.video;
        var matchOp = !!(op && (key === undefined || op.key === key));
        var matchKey = !!(WT.pendingStartKey && (key === undefined || WT.pendingStartKey === key));
        if (!matchOp && !matchKey) return false;
        var clearedKey = matchOp ? op.key : WT.pendingStartKey;
        if (matchKey) WT.pendingStartKey = '';
        if (matchOp) {
            op.clearedReason = String(reason || 'unknown');
            WT.pendingOps.video = null;
        }
        WT.lastPendingStartCleared = {
            at: Date.now(),
            key: clearedKey,
            reason: String(reason || 'unknown')
        };
        return true;
    }

    function recordPendingStartBlock(reason) {
        var d = mediaStartDiag();
        d.reason = String(reason || 'unknown');
        WT.lastPendingStartBlock = d;
    }

    function nextOpSeq() {
        WT.opSeq = (Number(WT.opSeq) || 0) + 1;
        return WT.opSeq;
    }

    function currentRoomVersion() {
        var rs = WT.roomState || WT.state || {};
        return Number(rs.version) || 0;
    }

    function opRetryDelay(attempts) {
        return Math.min(PENDING_OP_RETRY_MAX_MS, PENDING_OP_RETRY_BASE_MS * Math.pow(2, Math.max(0, (Number(attempts) || 1) - 1)));
    }

    function clearPlaybackOp(reason) {
        var op = WT.pendingOps && WT.pendingOps.playback;
        if (!op) return false;
        op.clearedReason = String(reason || 'unknown');
        WT.pendingOps.playback = null;
        return true;
    }

    function createVideoOp(video) {
        var now = Date.now();
        return {
            id: nextOpSeq(), domain: 'video', key: mediaSourceKey(video), video: video,
            phase: 'announce', baseVersion: currentRoomVersion(),
            createdAt: now, phaseAt: now, deadlineAt: 0, nextRetryAt: 0,
            attempts: 0, inFlight: false, lastError: '', waitReason: '',
            notifiedUnknown: false, clearedReason: ''
        };
    }

    function createLegacyVideoOp() {
        var now = Date.now();
        return {
            id: nextOpSeq(), domain: 'video', key: WT.pendingStartKey, video: null,
            phase: 'start', baseVersion: currentRoomVersion(),
            createdAt: now, phaseAt: now, deadlineAt: 0, nextRetryAt: 0,
            attempts: 0, inFlight: false, lastError: '', waitReason: '',
            notifiedUnknown: false, clearedReason: ''
        };
    }

    function ensureLegacyVideoOp() {
        if (WT.pendingOps.video || !WT.pendingStartKey) return WT.pendingOps.video;
        WT.pendingOps.video = createLegacyVideoOp();
        return WT.pendingOps.video;
    }

    /** 用权威房间状态推进/清理 video 待办；待办请求在途时先不动，等回包/超时后再对账。 */
    function reconcileVideoOp(st) {
        var op = WT.pendingOps && WT.pendingOps.video;
        if (!op || op.inFlight || !st) return false;
        var same = !!(st.video && mediaSourceKey(st.video) === op.key);
        var ver = Number(st.version) || 0;
        if (op.phase === 'announce') {
            if (!same) return false; // 旧状态或并发元数据更新：公告仍将继续/重试，不能被旧视频误清
            if (waitStateActive(st)) { clearPendingStart('wait-state', op.key); return true; }
            if (st.paused !== true) { clearPendingStart('auto-start-submitted', op.key); return true; }
            op.phase = 'start';
            op.phaseAt = Date.now();
            op.baseVersion = ver;
            op.nextRetryAt = 0;
            op.deadlineAt = 0;
            armPendingStart(op.key);
            return true;
        }
        // phase === 'start'
        if (!same) { clearPendingStart('state-changed', op.key); return true; }
        if (waitStateActive(st)) { clearPendingStart('wait-state', op.key); return true; }
        if (st.paused === false) {
            if (ver > op.baseVersion) { clearPendingStart('auto-start-submitted', op.key); return true; }
            clearPendingStart('state-changed', op.key);
            return true;
        }
        return false;
    }

    function playbackOpMatchesState(op, st) {
        if (!op || !st) return false;
        if (op.patch.paused !== undefined && !!st.paused !== !!op.patch.paused) return false;
        if (op.patch.position !== undefined) {
            var want = Number(op.patch.position) || 0;
            var got = Number(st.position) || 0;
            if (Math.abs(want - got) > 0.75) return false;
        }
        return true;
    }

    /** 播放/暂停/拖动待办：只有非在途时看到更新的权威状态才结束或放弃，在途回包由 outcome 处理。 */
    function reconcilePlaybackOp(st) {
        var op = WT.pendingOps && WT.pendingOps.playback;
        if (!op || op.inFlight || !st) return false;
        var ver = Number(st.version) || 0;
        if (ver <= (Number(op.baseVersion) || 0)) return false;
        if (playbackOpMatchesState(op, st)) {
            op.clearedReason = 'confirmed-by-state';
            WT.pendingOps.playback = null;
            return true;
        }
        // 版本只被播放列表/标题等元数据推进、播放时间线仍等于操作前状态时，继续保留待办。
        var base = op.rollbackState;
        if (base && !!st.paused === !!base.paused &&
            Math.abs((Number(st.position) || 0) - (Number(base.position) || 0)) <= 1.0) {
            return false;
        }
        op.clearedReason = 'superseded-by-state';
        WT.pendingOps.playback = null;
        return true;
    }

    function reconcilePendingOps(st) {
        if (!st) return;
        reconcileVideoOp(st);
        reconcilePlaybackOp(st);
    }

    function videoOpStartBlockReason(op) {
        var key = op.key;
        var st = WT.state;
        if (!st || !st.video || mediaSourceKey(st.video) !== key || st.paused !== true || waitStateActive(st)) return 'state-changed';
        if (!canControl()) return 'not-controller';
        if (WT.loadingSource) return 'loading';
        if (!WT.media || !WT.media.sourceVideo) return 'no-media';
        if (mediaSourceKey(WT.media.sourceVideo) !== key) return 'media-key-mismatch';
        return localMediaStartBlock();
    }

    function runVideoOpAttempt(op, phase, patch) {
        op.inFlight = true;
        op.attempts = (Number(op.attempts) || 0) + 1;
        op.waitReason = '';
        var promise = submitStateEx(patch, false, { keepVideoOp: true, silentNotify: true }).then(function (out) {
            op.inFlight = false;
            op.lastOutcome = out.status;
            op.lastError = out.status === 'ok' ? '' : String(out.error || '');
            if (WT.pendingOps.video !== op) return out.status;
            if (out.status === 'ok') {
                if (phase === 'start') {
                    clearPendingStart('auto-start-submitted', op.key);
                    WT.lastPendingStartBlock = null;
                } else {
                    reconcileVideoOp(WT.roomState || WT.state);
                    if (WT.pendingOps.video === op && op.phase === 'announce') {
                        // 服务端回执 ok 但本机状态尚未到达（例如回包缺 state 或 SSE 延迟）：短暂等待状态，避免空转重发。
                        op.nextRetryAt = Date.now() + 500;
                        if (!op.deadlineAt) op.deadlineAt = Date.now() + PENDING_OP_DEADLINE_MS;
                    }
                }
            } else if (out.status === 'rejected') {
                clearPendingStart('rejected', op.key);
                WT.lastControlError = out.error || WT.lastControlError;
                wtNotify(out.notify || ('同步失败：' + (out.error || '未知错误')), 3600);
            } else {
                if (!op.deadlineAt) op.deadlineAt = Date.now() + PENDING_OP_DEADLINE_MS;
                op.nextRetryAt = Date.now() + opRetryDelay(op.attempts);
                if (phase === 'start') {
                    var d = mediaStartDiag();
                    d.reason = 'submit-unknown';
                    d.error = out.error || '';
                    WT.lastPendingStartBlock = d;
                }
                if (!op.notifiedUnknown) {
                    op.notifiedUnknown = true;
                    wtNotify('同步响应异常，正在自动重试…', 2600);
                }
            }
            if (WT.pendingOps.video === op) pumpVideoOp();
            return out.status;
        });
        op.lastAttemptPromise = promise;
        return promise;
    }

    function pumpVideoOp() {
        if (!WT.roomId) return false;
        var op = WT.pendingOps.video;
        // 新公告在第一次真正发出前，不能拿当前（可能正是同一视频正在播放的）房间状态提前对账，
        // 否则点播当前正在播放的项会被误判为“已经起播”而直接跳过重启。
        if (op && (op.phase === 'start' || (Number(op.attempts) || 0) > 0)) {
            reconcileVideoOp(WT.roomState || WT.state);
        }
        op = WT.pendingOps.video;
        if (!op || op.inFlight) return false;
        var now = Date.now();
        if (op.deadlineAt && now >= op.deadlineAt) {
            var timedOutPhase = op.phase;
            op.clearedReason = 'retry-timeout';
            clearPendingStart('retry-timeout', op.key);
            WT.lastControlError = op.lastError || '自动重试超时';
            wtNotify(timedOutPhase === 'start'
                ? '同步超时，已停止自动重试；请手动点击播放或稍后再试'
                : '同步超时，新视频未能完成公告；请稍后重试', 3600);
            updatePlayButtonLabel();
            updateControlsEnabled();
            return false;
        }
        if (now < (op.nextRetryAt || 0)) return false;
        if (!WT.connected || WT.syncOffline) {
            op.waitReason = 'offline';
            if (op.phase === 'start' && WT.pendingStartKey === op.key) recordPendingStartBlock('offline');
            return false;
        }
        if (!canControl()) {
            clearPendingStart('not-controller', op.key);
            return false;
        }
        if (op.phase === 'announce') {
            if (!op.video) { clearPendingStart('no-video', op.key); return false; }
            runVideoOpAttempt(op, 'announce', { video: op.video, position: 0, paused: true, rate: 1 });
            return true;
        }
        if (op.phase === 'start') {
            var block = videoOpStartBlockReason(op);
            if (block) {
                if (block === 'state-changed' || block === 'not-controller') {
                    clearPendingStart(block, op.key);
                    return false;
                }
                recordPendingStartBlock(block);
                return false;
            }
            runVideoOpAttempt(op, 'start', { paused: false, position: 0, rate: 1 });
            return true;
        }
        return false;
    }

    /**
     * 房主/可控成员切新视频：先以暂停态公告（各端提前解析、加载并停在 0，房间时间线不前进），
     * 本机开头缓冲就绪后由 maybeAutoStartPendingVideo 提交播放。公告与起播都走可重试的 video 待办：
     * 回包超时/非 JSON/502 时保留意图，用 SSE 房间状态对账或退避重试，总重试时限 15 秒。
     */
    async function submitNewVideo(video) {
        if (!video) return false;
        if (WT.pendingOps.video || WT.pendingStartKey) clearPendingStart('superseded');
        clearPlaybackOp('superseded-video');
        var op = createVideoOp(video);
        WT.pendingOps.video = op;
        WT.lastPendingStartBlock = null;
        var started = pumpVideoOp();
        if (started && op.lastAttemptPromise) {
            try { await op.lastAttemptPromise; } catch (e) { /* 状态机已记录 */ }
        }
        if (op.clearedReason === 'rejected' || op.clearedReason === 'not-controller' || op.clearedReason === 'no-video') return false;
        return true;
    }

    /** 本机公告的新视频开头缓冲就绪后，提交一次“从 0 播放”作为全房起播信号（可重试）。 */
    function maybeAutoStartPendingVideo() {
        if (!WT.pendingOps.video && WT.pendingStartKey) ensureLegacyVideoOp();
        if (!WT.pendingOps.video) return false;
        return pumpVideoOp();
    }

    function enqueuePlaybackOp(patch, rollbackState) {
        var prev = WT.pendingOps.playback;
        if (prev) prev.clearedReason = 'superseded';
        var op = {
            id: nextOpSeq(), domain: 'playback',
            patch: Object.assign({}, patch),
            rollbackState: rollbackState ? Object.assign({}, rollbackState) : null,
            rollbackEndedKey: WT.endedKey || '',
            rollbackEndedVersion: Number(WT.endedVersion) || 0,
            baseVersion: currentRoomVersion(),
            createdAt: Date.now(), deadlineAt: 0, nextRetryAt: 0,
            attempts: 0, inFlight: false, lastError: '', waitReason: '',
            notifiedUnknown: false, clearedReason: ''
        };
        WT.pendingOps.playback = op;
        return op;
    }

    function rollbackPlaybackOp(op, notice) {
        if (!op || WT.pendingOps.playback !== op) return false;
        op.clearedReason = 'rollback';
        WT.pendingOps.playback = null;
        if (op.rollbackState) WT.state = Object.assign({}, op.rollbackState);
        WT.endedKey = op.rollbackEndedKey || '';
        WT.endedVersion = Number(op.rollbackEndedVersion) || 0;
        syncPlayer(true);
        updatePlayButtonLabel();
        updateControlsEnabled();
        updateTimeUi();
        if (notice) wtNotify(notice, 3400);
        return true;
    }

    function pumpPlaybackOp() {
        reconcilePlaybackOp(WT.roomState || WT.state);
        var op = WT.pendingOps.playback;
        if (!op || op.inFlight) return false;
        var now = Date.now();
        if (op.deadlineAt && now >= op.deadlineAt) {
            WT.lastControlError = op.lastError || '自动重试超时';
            rollbackPlaybackOp(op, '同步超时，已恢复为服务端确认的播放状态');
            return false;
        }
        if (now < (op.nextRetryAt || 0)) return false;
        if (!WT.connected || WT.syncOffline) {
            op.waitReason = 'offline';
            return false;
        }
        if (!canControl()) {
            rollbackPlaybackOp(op, '当前账号不是房主');
            return false;
        }
        var patch = Object.assign({}, op.patch);
        if (patch.paused === false) {
            // 播放重试时按当前本机进度重新锚定，避免“服务端已生效但回包丢失”后重试把进度拉回点击瞬间。
            patch.position = currentLocalTime();
            op.patch.position = patch.position;
        }
        op.inFlight = true;
        op.attempts = (Number(op.attempts) || 0) + 1;
        op.waitReason = '';
        submitStateEx(patch, false, { keepVideoOp: true, silentNotify: true }).then(function (out) {
            op.inFlight = false;
            op.lastOutcome = out.status;
            op.lastError = out.status === 'ok' ? '' : String(out.error || '');
            if (WT.pendingOps.playback !== op) return;
            if (out.status === 'ok') {
                op.clearedReason = 'confirmed';
                WT.pendingOps.playback = null;
                return;
            }
            if (out.status === 'rejected') {
                WT.lastControlError = out.error || WT.lastControlError;
                rollbackPlaybackOp(op, out.notify || ('控制失败：' + (out.error || '未知错误')));
                return;
            }
            if (!op.deadlineAt) op.deadlineAt = Date.now() + PENDING_OP_DEADLINE_MS;
            op.nextRetryAt = Date.now() + opRetryDelay(op.attempts);
            if (!op.notifiedUnknown) {
                op.notifiedUnknown = true;
                wtNotify('同步响应异常，操作正在后台自动重试…', 2600);
            }
        });
        return true;
    }

    function pumpPendingOps() {
        reconcilePendingOps(WT.roomState || WT.state);
        pumpVideoOp();
        pumpPlaybackOp();
    }

    function mediaSourceKey(video) {
        if (!video) return '';
        if (video.kind === 'url') return 'url:' + video.url;
        return 'bili:' + video.bvid + ':' + (video.cid || 0);
    }

    /** 比较两个房间状态的播放时间线，忽略只改播放列表/标题/策略/房主等元数据的状态版本变化。 */
    function roomPlaybackChanged(prev, next) {
        if (!prev || !next) return true;
        if (mediaSourceKey(prev.video) !== mediaSourceKey(next.video)) return true;
        if (!!prev.paused !== !!next.paused) return true;
        if (!!prev.ended !== !!next.ended) return true;
        var prevRate = Number(prev.rate) || 1;
        var nextRate = Number(next.rate) || 1;
        if (Math.abs(prevRate - nextRate) > 1e-6) return true;
        var prevPos = Number(prev.position) || 0;
        var nextPos = Number(next.position) || 0;
        if (prev.paused) return Math.abs(prevPos - nextPos) >= 0.3;
        var now = serverNow();
        var prevExpected = prevPos + Math.max(0, now - (Number(prev.serverTime) || 0)) / 1000 * prevRate;
        var nextExpected = nextPos + Math.max(0, now - (Number(next.serverTime) || 0)) / 1000 * nextRate;
        return Math.abs(prevExpected - nextExpected) >= 0.35;
    }

    function qualityPrefKey(bvid, cid) { return String(bvid) + ':' + String(cid || 0); }

    // ---------------- 播放列表（房主管理 / 全员可见）与预加载 ----------------

    function biliCanonicalUrl(video) {
        if (!video) return '';
        var bvid = String(video.bvid || '').trim();
        if (!bvid) return '';
        var page = Math.floor(Number(video.page) || 0);
        if (page < 1 && video.url) {
            try {
                var u = new URL(String(video.url));
                var p = parseInt(u.searchParams && u.searchParams.get('p'), 10);
                if (isFinite(p) && p > 0) page = p;
            } catch (e) { /* 忽略旧数据地址解析失败 */ }
        }
        if (page < 1) page = 1;
        return 'https://www.bilibili.com/video/' + bvid + (page > 1 ? '?p=' + page : '');
    }

    function playlistTitleText(video) {
        if (!video) return '未命名视频';
        var title = String(video.title || '').trim();
        if (title) return title;
        if (video.kind === 'bilibili') return String(video.bvid || 'B 站视频');
        if (video.kind === 'url') {
            try {
                var u = new URL(String(video.url || ''));
                var tail = decodeURIComponent(u.pathname.split('/').pop() || '');
                if (tail) return tail.slice(0, 120);
            } catch (e) { /* 忽略 */ }
            return String(video.url || '直链视频');
        }
        return '未命名视频';
    }

    function playlistUrlText(video) {
        if (!video) return '';
        if (video.kind === 'bilibili') return biliCanonicalUrl(video);
        if (video.kind === 'url') return String(video.url || '');
        return '';
    }

    function roomPlaylist() {
        var rs = WT.roomState || WT.state;
        return rs && Array.isArray(rs.playlist) ? rs.playlist.slice() : [];
    }

    function roomAutoNext() {
        var rs = WT.roomState || WT.state;
        if (rs && Object.prototype.hasOwnProperty.call(rs, 'autoNext')) return rs.autoNext === true;
        // 兼容尚未部署新协议的同步服务：房主用本机偏好兜底，观众仍以服务端房间设置为准（旧服务视为关闭）。
        return !!(WT.isHost && WT.autoNextLocal === true);
    }

    function playlistKeysSig(list) {
        var arr = Array.isArray(list) ? list : [];
        var out = [];
        for (var i = 0; i < arr.length; i++) out.push(mediaSourceKey(arr[i]));
        return out.join('|');
    }

    /** 两个视频是否指向同一项（B 站同 BV 同分P，忽略旧数据缺失的 cid 或大小写差异）。 */
    function samePlaylistVideo(a, b) {
        var ka = mediaSourceKey(a), kb = mediaSourceKey(b);
        if (!ka || !kb) return false;
        if (ka === kb) return true;
        if (a && b && a.kind === 'bilibili' && b.kind === 'bilibili' &&
            String(a.bvid || '').toUpperCase() === String(b.bvid || '').toUpperCase()) {
            var pa = Math.max(1, Math.floor(Number(a.page) || 1) || 1);
            var pb = Math.max(1, Math.floor(Number(b.page) || 1) || 1);
            if (pa !== pb) return false;
            return !a.cid || !b.cid || Number(a.cid) === Number(b.cid);
        }
        return false;
    }

    function playlistAlreadyContains(video) {
        var list = roomPlaylist();
        for (var i = 0; i < list.length; i++) {
            if (samePlaylistVideo(list[i], video)) return true;
        }
        return false;
    }

    /** 追加接口的回执只在版本不比本机已应用状态旧时应用，避免回执覆盖更新的 SSE 状态。 */
    function applyPlaylistResponseState(state) {
        if (!state || !state.roomId || state.roomId !== WT.roomId) return;
        var cur = WT.roomState || WT.state;
        if (cur && Number(state.version) < Number(cur.version)) return;
        wtApplyState(state);
    }

    /**
     * 把一项视频追加到播放列表末尾（不传整份列表，因此不会改动既有顺序或删除任何项）。
     * 调用方负责维护 WT.playlistBusy；本函数只负责权限/容量/重复兜底与网络提交。
     * 新同步服务走原子追加接口；旧同步服务只有房主回退到原 {playlist} 全量提交。
     */
    async function appendPlaylistVideo(video, opts) {
        opts = opts || {};
        if (!video) return false;
        if (!WT.roomId) { wtNotify('请先创建或加入房间'); return false; }
        if (!canAddToPlaylist()) {
            wtNotify(WT.isHost ? '只有房主可以管理播放列表和自动连播' : '房主尚未允许观众添加视频到播放列表', 3200);
            return false;
        }
        var list = roomPlaylist();
        if (list.length >= MAX_PLAYLIST) {
            wtNotify('播放列表已达上限（' + MAX_PLAYLIST + ' 项）', 3200);
            return false;
        }
        if (playlistAlreadyContains(video)) {
            wtNotify('播放列表中已存在同源同分P的视频，未重复添加', 3200);
            return false;
        }
        var roomId = WT.roomId;
        var out = await wtPostOutcome(
            '/api/watch/rooms/' + encodeURIComponent(roomId) + '/playlist',
            { memberId: WT.memberId, key: WT.memberKey, video: video },
            STATE_REQUEST_TIMEOUT_MS
        );
        if (WT.roomId !== roomId) return false;
        var json = out.kind === 'response' ? out.json : null;
        if (out.kind === 'response' && out.httpStatus >= 200 && out.httpStatus < 300 && json && json.ok === true) {
            applyPlaylistResponseState(json.state);
            return true;
        }
        // 兼容尚未部署 /playlist 追加接口的旧同步服务：仅房主沿用原全量提交。
        if (out.kind === 'response' && out.httpStatus === 404 && json && /未知接口/.test(String(json.error || '')) && WT.isHost) {
            var legacyList = roomPlaylist();
            if (legacyList.length >= MAX_PLAYLIST) {
                wtNotify('播放列表已达上限（' + MAX_PLAYLIST + ' 项）', 3200);
                return false;
            }
            if (playlistAlreadyContains(video)) {
                wtNotify('播放列表中已存在同源同分P的视频，未重复添加', 3200);
                return false;
            }
            legacyList.push(video);
            return await submitPlaylistChange({ playlist: legacyList }, { failMsg: opts.failMsg || '添加点播失败，已恢复原列表' });
        }
        if (out.kind === 'unknown') {
            WT.lastControlError = out.error || '同步响应异常';
            wtNotify('添加结果未知，请查看播放列表确认是否已添加', 3600);
            return false;
        }
        var errText = (json && json.error) ? String(json.error) : '添加点播失败';
        WT.lastControlError = errText;
        wtNotify(errText, 3600);
        return false;
    }

    /** 播放列表“下一项”规则：当前项在列表下标 i 时取 i+1（最后一项无下一项）；当前项不在列表中时没有下一项。 */
    function nextPlaylistItem(currentVideo) {
        var list = roomPlaylist();
        if (!list.length) return null;
        var key = mediaSourceKey(currentVideo);
        if (!key) return null;
        for (var i = 0; i < list.length; i++) {
            if (samePlaylistVideo(list[i], currentVideo)) return i + 1 < list.length ? list[i + 1] : null;
        }
        return null;
    }

    /**
     * 自动连播补触发：末项自然播完后房间已是 ended:true；若此后在列表末尾补入新项，
     * 或房主在已结束状态重新满足“开启自动连播且有下一项”，由房主自动公告并起播下一项。
     * 已有任一 video 待办/待起播时不重复提交，也不覆盖房主手动选择的其他视频。
     */
    function maybeAutoNextAfterEnded(st) {
        if (!WT.isHost || !st || st.ended !== true || !st.video) return false;
        if (!roomAutoNext()) return false;
        var next = nextPlaylistItem(st.video);
        if (!next) return false;
        if (WT.pendingOps && WT.pendingOps.video) return false;
        if (WT.pendingStartKey) return false;
        submitNewVideo(next).catch(function () { /* submitNewVideo 内部已处理失败提示 */ });
        return true;
    }

    /** 与 loadSourceFromInput 共用的输入解析：B 站走 /api/watch/resolve 并写入解析缓存/分P缓存，直链校验 http(s)。 */
    async function parseSourceInput(raw, opts) {
        opts = opts || {};
        raw = String(raw || '').trim();
        if (!raw) { wtNotify('请先粘贴视频链接或 BV 号'); return null; }
        if (raw.length > 2048) { wtNotify('链接过长'); return null; }
        var video = null;
        var isBili = /BV[0-9A-Za-z]{10}/.test(raw) || /bilibili\.com|b23\.tv|bili2233\.cn/i.test(raw);
        if (isBili) {
            var r = await wtPost('/api/watch/resolve', { url: raw });
            if (!r || !r.ok) { wtNotify('B 站解析失败：' + ((r && r.error) || '未知错误'), 4200); return null; }
            if (r.kind === 'bilibili') {
                var pages = Array.isArray(r.pages) ? r.pages : [];
                var matchedPage = null;
                for (var i = 0; i < pages.length; i++) {
                    var pg = pages[i] || {};
                    if (Number(pg.cid) === Number(r.cid)) { matchedPage = pg; break; }
                }
                var pageNum = Math.floor(Number(r.page || (matchedPage && matchedPage.page) || 1) || 1);
                if (pageNum < 1) pageNum = 1;
                video = {
                    kind: 'bilibili',
                    bvid: r.bvid,
                    cid: r.cid || 0,
                    title: r.title || r.bvid,
                    duration: Number(r.duration) || 0,
                    page: pageNum
                };
                WT.resolveCache.set(qualityPrefKey(r.bvid, r.cid), { at: Date.now(), result: r });
                rememberBiliPages(r);
                if (opts.renderQuality === true) renderQualitySelect(r);
            } else if (r.kind === 'url') {
                video = { kind: 'url', url: r.url, title: r.title || '直链视频', duration: Number(r.duration) || 0 };
            }
        } else {
            var u;
            try { u = new URL(raw); } catch (e) { wtNotify('链接格式无效（仅支持 http/https 直链或 B 站链接/BV 号）'); return null; }
            if (u.protocol !== 'http:' && u.protocol !== 'https:') { wtNotify('仅支持 http/https 链接'); return null; }
            if (u.username || u.password) { wtNotify('链接不能包含账号密码'); return null; }
            var name = '';
            try { name = decodeURIComponent((u.pathname.split('/').pop() || '')).slice(0, 120); } catch (e) { name = ''; }
            video = { kind: 'url', url: u.href, title: name || '直链视频', duration: 0 };
        }
        if (!video) { wtNotify('未识别到可播放的视频链接'); return null; }
        return video;
    }

    function finishPlaylistDrag() {
        if (WT.playlistDragRow && WT.playlistDragRow.classList) {
            try { WT.playlistDragRow.classList.remove('wt-pl-dragging'); } catch (e) { /* 忽略 */ }
        }
        if (WT.playlistDragOverEl && WT.playlistDragOverEl.classList) {
            try { WT.playlistDragOverEl.classList.remove('wt-pl-dragover'); } catch (e) { /* 忽略 */ }
        }
        WT.playlistDragRow = null;
        WT.playlistDragOverEl = null;
        WT.playlistDragging = false;
        WT.playlistDragFrom = -1;
        WT.playlistDragList = null;
        if (WT.playlistRenderDeferred) {
            WT.playlistRenderDeferred = false;
            renderPlaylist();
        }
    }

    function renderPlaylist() {
        var box = el('wtPlaylistBox');
        var listEl = el('wtPlaylistList');
        var countEl = el('wtPlaylistCount');
        var emptyEl = el('wtPlaylistEmpty');
        var hintEl = el('wtPlaylistHint');
        var cb = el('wtAutoNext');
        var cbLabel = el('wtAutoNextLabel');
        var list = roomPlaylist();
        var autoNext = roomAutoNext();
        if (countEl) countEl.textContent = list.length + '/' + MAX_PLAYLIST;
        if (cb) {
            cb.checked = autoNext;
            cb.disabled = !WT.isHost;
            cb.title = WT.isHost ? '自然播完后自动播放列表下一项' : '仅房主可修改自动连播';
        }
        if (cbLabel) {
            cbLabel.classList.toggle('wt-disabled', !WT.isHost);
            cbLabel.title = WT.isHost
                ? '自然播完后自动播放列表下一项（仅房主可修改）'
                : '自动连播（仅房主可修改）';
        }
        if (emptyEl) emptyEl.hidden = list.length > 0;
        if (hintEl) {
            var viewerAllowed = !WT.isHost && roomAllowViewerPlaylistAdd();
            if (WT.isHost) {
                hintEl.textContent = list.length
                    ? '拖动左侧手柄排序；▶ 播放，✕ 移除；自动连播默认关闭。'
                    : (roomAllowViewerPlaylistAdd()
                        ? '在点播输入栏填写链接后点「＋ 加入播放列表」；观众也可追加到末尾。'
                        : '在点播输入栏填写链接后点「＋ 加入播放列表」；自动连播默认关闭。');
            } else if (viewerAllowed) {
                hintEl.textContent = list.length
                    ? '你可以把视频追加到末尾；排序、播放、移除和自动连播仅房主可改动。'
                    : '播放列表为空；你可以把视频追加到末尾，排序仍仅房主可改动。';
            } else if (list.length) {
                hintEl.textContent = autoNext ? '自动连播已开启（仅房主可修改）。' : '仅房主可管理播放列表与自动连播。';
            } else {
                hintEl.textContent = '播放列表为空（仅房主可添加）。';
            }
        }
        if (!box || !listEl) return;
        if (WT.playlistDragging) { WT.playlistRenderDeferred = true; return; }
        var currentVideo = (WT.state && WT.state.video) || (WT.media && WT.media.sourceVideo) || null;
        var currentKey = mediaSourceKey(currentVideo);
        var sigParts = [
            WT.isHost ? '1' : '0',
            roomAllowViewerPlaylistAdd() ? '1' : '0',
            autoNext ? '1' : '0',
            currentKey,
            String(list.length)
        ];
        for (var si = 0; si < list.length; si++) {
            var itSig = list[si] || {};
            var slotSig = WT.preloads.get(mediaSourceKey(itSig));
            sigParts.push([
                mediaSourceKey(itSig),
                playlistTitleText(itSig),
                playlistUrlText(itSig),
                slotSig ? slotSig.status : '',
                isFavoriteVideo(itSig) ? '1' : '0'
            ].join('~'));
        }
        var sig = sigParts.join('|');
        if (sig === WT.playlistSig) return;
        WT.playlistSig = sig;
        listEl.textContent = '';
        for (var i = 0; i < list.length; i++) {
            (function (item, idx) {
                if (!item) return;
                var key = mediaSourceKey(item);
                var isCurrent = !!key && (key === currentKey || samePlaylistVideo(item, currentVideo));
                var row = document.createElement('div');
                row.className = 'wt-pl-item' + (isCurrent ? ' wt-pl-current' : '');
                row.setAttribute('data-index', String(idx));
                row.setAttribute('data-key', key);
                row.draggable = !!WT.isHost;
                if (!WT.isHost) row.classList.add('wt-pl-readonly');

                var handle = document.createElement('span');
                handle.className = 'wt-pl-handle';
                handle.textContent = '⠿';
                handle.setAttribute('aria-hidden', 'true');
                handle.title = WT.isHost ? '拖动排序' : '仅房主可拖动排序';
                row.appendChild(handle);

                var main = document.createElement('div');
                main.className = 'wt-pl-main';
                var titleRow = document.createElement('div');
                titleRow.className = 'wt-pl-title-row';
                var titleEl = document.createElement('span');
                titleEl.className = 'wt-pl-title';
                titleEl.textContent = playlistTitleText(item);
                titleEl.title = titleEl.textContent;
                titleRow.appendChild(titleEl);
                if (isCurrent) {
                    var curTag = document.createElement('span');
                    curTag.className = 'wt-pl-badge';
                    curTag.textContent = '播放中';
                    titleRow.appendChild(curTag);
                }
                var slot = WT.preloads.get(key);
                if (slot && slot.status) {
                    var preEl = document.createElement('span');
                    preEl.className = 'wt-pl-preload wt-pl-preload-' + slot.status;
                    preEl.textContent = slot.status === 'loading' ? '加载中…'
                        : (slot.status === 'ready' ? '已预加载' : (slot.status === 'error' ? '加载失败' : ''));
                    if (preEl.textContent) titleRow.appendChild(preEl);
                }
                main.appendChild(titleRow);
                var urlEl = document.createElement('div');
                urlEl.className = 'wt-pl-url';
                urlEl.textContent = playlistUrlText(item);
                urlEl.title = urlEl.textContent;
                main.appendChild(urlEl);
                row.appendChild(main);

                var actions = document.createElement('div');
                actions.className = 'wt-pl-actions';
                var faved = isFavoriteVideo(item);
                var favBtn = document.createElement('button');
                favBtn.type = 'button';
                favBtn.className = 'wt-pl-fav';
                favBtn.textContent = faved ? '★' : '☆';
                favBtn.title = faved ? '已收藏到本机（点击不会重复添加）' : '收藏到本机';
                favBtn.setAttribute('aria-pressed', faved ? 'true' : 'false');
                favBtn.addEventListener('click', function (ev) {
                    if (ev && ev.preventDefault) ev.preventDefault();
                    if (ev && ev.stopPropagation) ev.stopPropagation();
                    addFavorite(item);
                });
                actions.appendChild(favBtn);
                if (WT.isHost) {
                    var playBtn = document.createElement('button');
                    playBtn.type = 'button';
                    playBtn.className = 'wt-pl-play';
                    playBtn.textContent = '▶';
                    playBtn.title = '播放此视频';
                    playBtn.addEventListener('click', function (ev) {
                        if (ev && ev.preventDefault) ev.preventDefault();
                        if (ev && ev.stopPropagation) ev.stopPropagation();
                        if (!WT.isHost) { wtNotify('只有房主可以管理播放列表和自动连播', 3000); return; }
                        playPlaylistItem(item);
                    });
                    actions.appendChild(playBtn);
                    var delBtn = document.createElement('button');
                    delBtn.type = 'button';
                    delBtn.className = 'wt-pl-remove';
                    delBtn.textContent = '✕';
                    delBtn.title = '从列表移除';
                    delBtn.addEventListener('click', function (ev) {
                        if (ev && ev.preventDefault) ev.preventDefault();
                        if (ev && ev.stopPropagation) ev.stopPropagation();
                        if (!WT.isHost) { wtNotify('只有房主可以管理播放列表和自动连播', 3000); return; }
                        removePlaylistItem(idx);
                    });
                    actions.appendChild(delBtn);
                }
                row.appendChild(actions);

                if (WT.isHost) {
                    row.addEventListener('dragstart', function (ev) {
                        if (!WT.isHost) { if (ev && ev.preventDefault) ev.preventDefault(); return; }
                        WT.playlistDragging = true;
                        WT.playlistDragFrom = idx;
                        WT.playlistDragList = roomPlaylist();
                        WT.playlistDragRow = row;
                        try { row.classList.add('wt-pl-dragging'); } catch (e) { /* 忽略 */ }
                        try {
                            if (ev && ev.dataTransfer) {
                                ev.dataTransfer.effectAllowed = 'move';
                                if (ev.dataTransfer.setData) ev.dataTransfer.setData('text/plain', String(idx));
                            }
                        } catch (e) { /* 忽略 */ }
                    });
                    row.addEventListener('dragover', function (ev) {
                        if (!WT.isHost || !WT.playlistDragging || WT.playlistDragFrom < 0) return;
                        if (ev && ev.preventDefault) ev.preventDefault();
                        try { if (ev && ev.dataTransfer) ev.dataTransfer.dropEffect = 'move'; } catch (e) { /* 忽略 */ }
                        if (WT.playlistDragOverEl && WT.playlistDragOverEl !== row && WT.playlistDragOverEl.classList) {
                            try { WT.playlistDragOverEl.classList.remove('wt-pl-dragover'); } catch (e) { /* 忽略 */ }
                        }
                        WT.playlistDragOverEl = row;
                        try { row.classList.add('wt-pl-dragover'); } catch (e) { /* 忽略 */ }
                    });
                    row.addEventListener('dragleave', function () {
                        if (WT.playlistDragOverEl === row) {
                            try { row.classList.remove('wt-pl-dragover'); } catch (e) { /* 忽略 */ }
                            WT.playlistDragOverEl = null;
                        }
                    });
                    row.addEventListener('drop', function (ev) {
                        if (!WT.isHost) return;
                        if (ev && ev.preventDefault) ev.preventDefault();
                        if (ev && ev.stopPropagation) ev.stopPropagation();
                        var from = WT.playlistDragFrom;
                        var dragList = Array.isArray(WT.playlistDragList) ? WT.playlistDragList.slice() : roomPlaylist();
                        finishPlaylistDrag();
                        if (from < 0 || from === idx || from >= dragList.length || idx >= dragList.length) {
                            renderPlaylist();
                            return;
                        }
                        var moved = dragList.splice(from, 1)[0];
                        dragList.splice(idx, 0, moved);
                        submitPlaylistChange({ playlist: dragList }, { failMsg: '播放列表排序同步失败，已恢复原顺序' });
                    });
                    row.addEventListener('dragend', function () { finishPlaylistDrag(); });
                }
                listEl.appendChild(row);
            })(list[i], i);
        }
    }

    async function submitPlaylistChange(patch, opts) {
        if (!WT.isHost) { wtNotify('只有房主可以管理播放列表和自动连播', 3000); return false; }
        if (!WT.roomId) return false;
        opts = opts || {};
        var base = WT.roomState || WT.state || {};
        var prevPlaylist = Array.isArray(base.playlist) ? base.playlist.slice() : [];
        var prevAutoNext = roomAutoNext();
        var prevLocalAutoNext = !!WT.autoNextLocal;
        var autoNextSupported = Object.prototype.hasOwnProperty.call(base, 'autoNext');
        var nextPlaylist = patch.playlist !== undefined ? patch.playlist.slice() : prevPlaylist.slice();
        var nextAutoNext = patch.autoNext !== undefined ? !!patch.autoNext : prevAutoNext;
        if (patch.autoNext !== undefined) {
            WT.autoNextLocal = nextAutoNext;
            saveAutoNextLocal();
        }
        var optimisticRoom = Object.assign({}, WT.roomState || base, { playlist: nextPlaylist });
        if (autoNextSupported || patch.autoNext === undefined) optimisticRoom.autoNext = nextAutoNext;
        WT.roomState = optimisticRoom;
        if (WT.state) {
            var optimisticState = Object.assign({}, WT.state, { playlist: nextPlaylist });
            if (autoNextSupported || patch.autoNext === undefined) optimisticState.autoNext = nextAutoNext;
            WT.state = optimisticState;
        }
        renderPlaylist();
        refreshPreloads();
        updateControlsEnabled();
        updateDriftHint();
        var sentPatch = Object.assign({}, patch);
        if (sentPatch.playlist !== undefined) sentPatch.playlist = nextPlaylist;
        if (sentPatch.autoNext !== undefined) sentPatch.autoNext = nextAutoNext;
        var ok = await submitState(sentPatch);
        if (!ok) {
            if (patch.autoNext !== undefined && WT.autoNextLocal === nextAutoNext) {
                WT.autoNextLocal = prevLocalAutoNext;
                saveAutoNextLocal();
            }
            var cur = WT.roomState || WT.state || {};
            var stillSame = true;
            if (patch.playlist !== undefined && playlistKeysSig(cur.playlist) !== playlistKeysSig(nextPlaylist)) stillSame = false;
            if (patch.autoNext !== undefined && Object.prototype.hasOwnProperty.call(cur, 'autoNext') && !!cur.autoNext !== nextAutoNext) stillSame = false;
            if (stillSame) {
                if (WT.roomState) {
                    WT.roomState = Object.assign({}, WT.roomState, { playlist: prevPlaylist.slice() });
                    if (autoNextSupported) WT.roomState.autoNext = prevAutoNext;
                }
                if (WT.state) {
                    WT.state = Object.assign({}, WT.state, { playlist: prevPlaylist.slice() });
                    if (autoNextSupported) WT.state.autoNext = prevAutoNext;
                }
            }
            renderPlaylist();
            refreshPreloads();
            updateControlsEnabled();
            updateDriftHint();
            var detail = WT.lastControlError ? (opts.failMsg || '播放列表同步失败') + '：' + WT.lastControlError : (opts.failMsg || '播放列表同步失败，已恢复原状');
            wtNotify(detail, 3400);
            return false;
        }
        if (patch.autoNext !== undefined && nextAutoNext &&
            !Object.prototype.hasOwnProperty.call(WT.roomState || {}, 'autoNext') &&
            !WT.autoNextLegacyNotified) {
            WT.autoNextLegacyNotified = true;
            wtNotify('同步服务版本较旧，自动连播已在本机房主生效；更新同步服务后可全房同步', 4800);
        }
        renderPlaylist();
        refreshPreloads();
        updateControlsEnabled();
        updateDriftHint();
        return true;
    }

    async function addInputToPlaylist() {
        var inp = el('wtSourceInput');
        var btn = el('wtAddPlaylist');
        if (!inp) return;
        var raw = inp.value.trim();
        if (!raw) { wtNotify('请先粘贴视频链接或 BV 号'); return; }
        if (!WT.roomId) { wtNotify('请先创建或加入房间'); return; }
        if (!canAddToPlaylist()) { wtNotify('房主尚未允许观众添加视频到播放列表', 3000); return; }
        if (WT.playlistBusy) return;
        if (raw.length > 2048) { wtNotify('链接过长'); return; }
        var roomId = WT.roomId;
        WT.playlistBusy = true;
        if (btn) { btn.disabled = true; btn.dataset.busy = '1'; btn.textContent = '解析中…'; }
        updateControlsEnabled();
        try {
            var video = await parseSourceInput(raw, { renderQuality: false });
            if (!video) return;
            if (WT.roomId !== roomId) return;
            if (!canAddToPlaylist()) {
                wtNotify(WT.isHost ? '只有房主可以管理播放列表和自动连播' : '房主已关闭观众添加视频，未加入播放列表', 3200);
                return;
            }
            var ok = await appendPlaylistVideo(video, { failMsg: '加入播放列表失败，已恢复原列表' });
            if (ok) {
                inp.dataset.dirty = '';
                wtNotify('已加入播放列表末尾：' + playlistTitleText(video), 2600);
            }
        } finally {
            WT.playlistBusy = false;
            if (btn) { btn.disabled = false; btn.dataset.busy = ''; btn.textContent = '＋ 加入播放列表'; }
            updateControlsEnabled();
        }
    }

    async function playPlaylistItem(item) {
        if (!WT.isHost) { wtNotify('只有房主可以管理播放列表和自动连播', 3000); return; }
        if (!WT.roomId || !item) return;
        var ok = await submitNewVideo(item);
        if (ok) wtNotify('已播放：' + playlistTitleText(item), 2200);
    }

    async function removePlaylistItem(index) {
        if (!WT.isHost) { wtNotify('只有房主可以管理播放列表和自动连播', 3000); return; }
        var list = roomPlaylist();
        if (index < 0 || index >= list.length) return;
        list.splice(index, 1);
        await submitPlaylistChange({ playlist: list }, { failMsg: '移除播放列表项失败，已恢复原列表' });
    }

    // ---------------- 本地收藏（仅 localStorage，不进入房间状态） ----------------

    function cleanFavoriteTitle(value) {
        return String(value == null ? '' : value)
            .replace(/[\u0000-\u001f\u007f]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, FAVORITE_TITLE_MAX);
    }

    function normalizeFavoriteDuration(value) {
        var n = Number(value);
        if (!isFinite(n) || n < 0) return 0;
        return Math.min(n, 24 * 60 * 60);
    }

    function favoriteBiliPage(raw) {
        var n = Math.floor(Number(raw && raw.page));
        if (isFinite(n) && n >= 1) return n;
        if (raw && raw.url) {
            try {
                var u = new URL(String(raw.url));
                var p = parseInt(u.searchParams && u.searchParams.get('p'), 10);
                if (isFinite(p) && p >= 1) return Math.floor(p);
            } catch (e) { /* 忽略无效 url，回退 p=1 */ }
        }
        return 1;
    }

    function normalizeFavoriteEntry(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        var kind = raw.kind === 'bilibili' ? 'bilibili' : (raw.kind === 'url' ? 'url' : '');
        if (!kind) return null;
        var savedAt = Number(raw.savedAt);
        if (!isFinite(savedAt) || savedAt <= 0) savedAt = 0;
        else savedAt = Math.floor(savedAt);
        var duration = normalizeFavoriteDuration(raw.duration);
        if (kind === 'url') {
            var rawUrl = String(raw.url == null ? '' : raw.url).trim();
            if (!rawUrl || rawUrl.length > FAVORITE_URL_MAX) return null;
            var u;
            try { u = new URL(rawUrl); } catch (e) { return null; }
            if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
            if (u.username || u.password) return null;
            var href = u.href;
            if (!href || href.length > FAVORITE_URL_MAX) return null;
            var tail = '';
            try { tail = decodeURIComponent((u.pathname.split('/').pop() || '')).slice(0, FAVORITE_TITLE_MAX); } catch (e) { tail = ''; }
            var title = cleanFavoriteTitle(raw.title) || cleanFavoriteTitle(tail) || '直链视频';
            return { kind: 'url', url: href, title: title, duration: duration, savedAt: savedAt };
        }
        var bvid = String(raw.bvid == null ? '' : raw.bvid).trim();
        if (!/^BV[0-9A-Za-z]{10}$/.test(bvid)) return null;
        var cidNum = Number(raw.cid);
        var cid = isFinite(cidNum) && cidNum > 0 ? Math.floor(cidNum) : 0;
        var page = favoriteBiliPage(raw);
        var btitle = cleanFavoriteTitle(raw.title) || bvid;
        return {
            kind: 'bilibili',
            bvid: bvid,
            cid: cid,
            title: btitle,
            duration: duration,
            page: page,
            url: biliCanonicalUrl({ bvid: bvid, page: page }),
            savedAt: savedAt
        };
    }

    function normalizeFavoritesList(list) {
        if (!Array.isArray(list)) return [];
        var valid = [];
        for (var i = 0; i < list.length; i++) {
            var entry = normalizeFavoriteEntry(list[i]);
            if (entry) valid.push({ entry: entry, idx: i });
        }
        valid.sort(function (a, b) {
            if (b.entry.savedAt !== a.entry.savedAt) return b.entry.savedAt - a.entry.savedAt;
            return a.idx - b.idx;
        });
        var out = [];
        var seen = {};
        for (var j = 0; j < valid.length; j++) {
            var it = valid[j].entry;
            var key = mediaSourceKey(it);
            if (!key || Object.prototype.hasOwnProperty.call(seen, key)) continue;
            seen[key] = true;
            out.push(it);
            if (out.length >= MAX_FAVORITES) break;
        }
        return out;
    }

    /** 仅在 init() 中读取并规范化本地收藏；坏 JSON / 非数组回退为空数组。 */
    function loadFavorites() {
        WT.favorites = [];
        WT.favSig = '';
        try {
            var raw = localStorage.getItem(WT_KEY_FAVORITES);
            if (!raw) return;
            var parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) return;
            WT.favorites = normalizeFavoritesList(parsed);
        } catch (e) {
            WT.favorites = [];
        }
    }

    function saveFavorites() {
        try { localStorage.setItem(WT_KEY_FAVORITES, JSON.stringify(WT.favorites)); } catch (e) { /* 本地存储不可用时仅本次页面生效 */ }
    }

    function isFavoriteVideo(video) {
        if (!video) return false;
        var key = mediaSourceKey(video);
        if (!key) return false;
        for (var i = 0; i < WT.favorites.length; i++) {
            if (mediaSourceKey(WT.favorites[i]) === key) return true;
        }
        return false;
    }

    function favoriteToVideo(fav) {
        if (!fav) return null;
        if (fav.kind === 'bilibili') {
            return {
                kind: 'bilibili',
                bvid: fav.bvid,
                cid: fav.cid || 0,
                title: fav.title || fav.bvid,
                duration: fav.duration || 0,
                page: fav.page || 1,
                url: fav.url || biliCanonicalUrl(fav)
            };
        }
        if (fav.kind === 'url') {
            return { kind: 'url', url: fav.url, title: fav.title || '直链视频', duration: fav.duration || 0 };
        }
        return null;
    }

    function invalidateFavoriteUi() {
        WT.favSig = '';
        WT.playlistSig = '';
        renderFavorites();
        renderPlaylist();
    }

    function removeFavoriteAt(index) {
        if (index < 0 || index >= WT.favorites.length) return;
        var removed = WT.favorites.splice(index, 1)[0];
        saveFavorites();
        invalidateFavoriteUi();
        if (removed) wtNotify('已删除本地收藏：' + removed.title, 2000);
    }

    function addFavorite(video) {
        if (!video) { wtNotify('当前没有可收藏的视频', 2400); return false; }
        var entry = normalizeFavoriteEntry({
            kind: video.kind,
            url: video.url,
            bvid: video.bvid,
            cid: video.cid,
            title: video.title,
            duration: video.duration,
            page: video.page,
            savedAt: Date.now()
        });
        if (!entry) { wtNotify('无法收藏：视频信息无效', 2600); return false; }
        var key = mediaSourceKey(entry);
        for (var i = 0; i < WT.favorites.length; i++) {
            if (mediaSourceKey(WT.favorites[i]) === key) {
                wtNotify('该视频已在本地收藏中', 2400);
                return false;
            }
        }
        if (WT.favorites.length >= MAX_FAVORITES) {
            wtNotify('本地收藏已达上限（' + MAX_FAVORITES + ' 项）', 3000);
            return false;
        }
        WT.favorites.unshift(entry);
        if (WT.favorites.length > MAX_FAVORITES) WT.favorites = WT.favorites.slice(0, MAX_FAVORITES);
        saveFavorites();
        invalidateFavoriteUi();
        wtNotify('已收藏到本机：' + entry.title, 2400);
        return true;
    }

    function collectCurrentFavorite() {
        var video = WT.state && WT.state.video ? WT.state.video : null;
        if (!video) { wtNotify('当前没有正在播放的视频', 2400); return false; }
        return addFavorite(video);
    }

    async function addLinkFavorite() {
        if (WT.favLinkBusy) return false;
        var inp = el('wtSourceInput');
        var raw = inp ? String(inp.value || '').trim() : '';
        WT.favLinkBusy = true;
        updateFavLinkBusyUi();
        try {
            var video = await parseSourceInput(raw, { renderQuality: false });
            if (!video) return false;
            return addFavorite(video);
        } finally {
            WT.favLinkBusy = false;
            updateFavLinkBusyUi();
        }
    }

    async function playFavoriteItem(fav) {
        if (!WT.isHost) { wtNotify('只有房主可以控制播放', 3000); return false; }
        if (!WT.roomId || !fav) return false;
        var video = favoriteToVideo(fav);
        if (!video) return false;
        var ok = await submitNewVideo(video);
        if (ok) wtNotify('已播放：' + playlistTitleText(video), 2200);
        return ok;
    }

    async function addFavoriteToPlaylist(fav) {
        if (!canAddToPlaylist()) { wtNotify('房主尚未允许观众添加视频到播放列表', 3000); return false; }
        if (!WT.roomId || !fav) return false;
        if (WT.playlistBusy) return false;
        var video = favoriteToVideo(fav);
        if (!video) return false;
        WT.playlistBusy = true;
        updateControlsEnabled();
        try {
            var ok = await appendPlaylistVideo(video);
            if (ok) wtNotify('已加入播放列表末尾：' + playlistTitleText(video), 2600);
            return ok;
        } finally {
            WT.playlistBusy = false;
            updateControlsEnabled();
        }
    }

    function updateFavLinkBusyUi() {
        var btn = el('wtFavLink');
        if (!btn) return;
        btn.disabled = !!WT.favLinkBusy;
        btn.dataset.busy = WT.favLinkBusy ? '1' : '';
        btn.textContent = WT.favLinkBusy ? '解析中…' : '☆ 收藏链接';
        btn.title = WT.favLinkBusy ? '正在解析输入框中的链接' : '把输入框中的视频收藏到本机（所有成员可用）';
    }

    function favoritesSignature(curVideo, curFav) {
        var parts = [
            WT.isHost ? '1' : '0',
            canAddToPlaylist() ? '1' : '0',
            WT.playlistBusy ? '1' : '0',
            WT.roomId ? '1' : '0',
            mediaSourceKey(curVideo),
            curFav ? '1' : '0'
        ];
        for (var i = 0; i < WT.favorites.length; i++) {
            var f = WT.favorites[i] || {};
            parts.push([
                f.kind || '',
                f.url || '',
                f.title || '',
                String(f.duration || 0),
                String(f.savedAt || 0),
                f.bvid || '',
                String(f.cid || 0),
                String(f.page || 1)
            ].join('~'));
        }
        return parts.join('|');
    }

    function renderFavorites(force) {
        var box = el('wtFavBox');
        var listEl = el('wtFavList');
        if (!box || !listEl) return;
        var countEl = el('wtFavCount');
        var emptyEl = el('wtFavEmpty');
        var hintEl = el('wtFavHint');
        var curBtn = el('wtFavCurrent');
        var curVideo = (WT.state && WT.state.video) ? WT.state.video : null;
        var curFav = !!curVideo && isFavoriteVideo(curVideo);
        var sig = favoritesSignature(curVideo, curFav);
        if (!force && sig === WT.favSig) return;
        WT.favSig = sig;
        if (countEl) countEl.textContent = WT.favorites.length + '/' + MAX_FAVORITES;
        if (emptyEl) emptyEl.hidden = WT.favorites.length > 0;
        if (hintEl) {
            if (WT.isHost) {
                hintEl.textContent = '收藏仅保存在本机浏览器；▶ 播放，＋ 加入播放列表，✕ 删除。';
            } else if (canAddToPlaylist()) {
                hintEl.textContent = '收藏仅保存在本机浏览器；＋ 可追加到播放列表末尾，播放仅房主可用。';
            } else {
                hintEl.textContent = '收藏仅保存在本机浏览器；仅房主可播放或加入播放列表。';
            }
        }
        if (curBtn) {
            curBtn.disabled = !curVideo;
            curBtn.textContent = curFav ? '★ 已收藏当前' : '☆ 收藏当前';
            curBtn.title = !curVideo
                ? '当前没有播放中的视频'
                : (curFav ? '当前视频已在本地收藏中' : '收藏当前播放视频（仅保存在本机浏览器）');
        }
        updateFavLinkBusyUi();
        listEl.textContent = '';
        for (var i = 0; i < WT.favorites.length; i++) {
            (function (fav, idx) {
                if (!fav) return;
                var key = mediaSourceKey(fav);
                var row = document.createElement('div');
                row.className = 'wt-fav-item';
                row.setAttribute('data-index', String(idx));
                row.setAttribute('data-key', key);

                var main = document.createElement('div');
                main.className = 'wt-fav-main';
                var titleRow = document.createElement('div');
                titleRow.className = 'wt-fav-title-row';
                var titleEl = document.createElement('span');
                titleEl.className = 'wt-fav-title';
                titleEl.textContent = playlistTitleText(fav);
                titleEl.title = titleEl.textContent;
                titleRow.appendChild(titleEl);
                if (Number(fav.duration) > 0) {
                    var durEl = document.createElement('span');
                    durEl.className = 'wt-fav-duration';
                    durEl.textContent = fmtTime(fav.duration);
                    titleRow.appendChild(durEl);
                }
                main.appendChild(titleRow);
                var urlEl = document.createElement('div');
                urlEl.className = 'wt-fav-url';
                urlEl.textContent = fav.url || playlistUrlText(fav);
                urlEl.title = urlEl.textContent;
                main.appendChild(urlEl);
                row.appendChild(main);

                var actions = document.createElement('div');
                actions.className = 'wt-fav-actions';
                var playBtn = document.createElement('button');
                playBtn.type = 'button';
                playBtn.className = 'wt-fav-play';
                playBtn.textContent = '▶';
                playBtn.disabled = !WT.isHost;
                playBtn.title = WT.isHost ? '播放此收藏视频' : '仅房主可播放';
                playBtn.addEventListener('click', function (ev) {
                    if (ev && ev.preventDefault) ev.preventDefault();
                    if (ev && ev.stopPropagation) ev.stopPropagation();
                    if (!WT.isHost) { wtNotify('只有房主可以控制播放', 3000); return; }
                    playFavoriteItem(fav);
                });
                actions.appendChild(playBtn);

                var addBtn = document.createElement('button');
                addBtn.type = 'button';
                addBtn.className = 'wt-fav-add';
                addBtn.textContent = '＋';
                var canAdd = canAddToPlaylist();
                addBtn.disabled = !canAdd || !!WT.playlistBusy;
                addBtn.title = WT.isHost
                    ? '加入播放列表'
                    : (canAdd ? '追加到播放列表末尾（房主已允许观众添加）' : '仅房主可加入播放列表');
                addBtn.addEventListener('click', function (ev) {
                    if (ev && ev.preventDefault) ev.preventDefault();
                    if (ev && ev.stopPropagation) ev.stopPropagation();
                    if (!canAddToPlaylist()) { wtNotify('房主尚未允许观众添加视频到播放列表', 3000); return; }
                    addFavoriteToPlaylist(fav);
                });
                actions.appendChild(addBtn);

                var delBtn = document.createElement('button');
                delBtn.type = 'button';
                delBtn.className = 'wt-fav-remove';
                delBtn.textContent = '✕';
                delBtn.title = '删除本地收藏';
                delBtn.addEventListener('click', function (ev) {
                    if (ev && ev.preventDefault) ev.preventDefault();
                    if (ev && ev.stopPropagation) ev.stopPropagation();
                    removeFavoriteAt(idx);
                });
                actions.appendChild(delBtn);
                row.appendChild(actions);
                listEl.appendChild(row);
            })(WT.favorites[i], i);
        }
    }

    function ensurePreloadHost() {
        var host = el('wtPreloadHost');
        if (host) return host;
        var wrap = el('wtVideoWrap');
        if (!wrap) return null;
        host = document.createElement('div');
        host.id = 'wtPreloadHost';
        host.className = 'wt-preload-host';
        host.setAttribute('aria-hidden', 'true');
        wrap.appendChild(host);
        return host;
    }

    function destroyPreloadSlot(key) {
        var slot = WT.preloads.get(key);
        if (!slot) return;
        WT.preloads.delete(key);
        slot.dead = true;
        slot.attempt = (slot.attempt || 0) + 1;
        if (slot.msePlayer) {
            try { slot.msePlayer.destroy(); } catch (e) { /* 忽略 */ }
            slot.msePlayer = null;
        }
        slot.mseState = null;
        var mediaEl = slot.media;
        if (mediaEl) {
            try { mediaEl.pause(); } catch (e) { /* 忽略 */ }
            try { mediaEl.removeAttribute('src'); } catch (e) { /* 忽略 */ }
            try { mediaEl.load(); } catch (e) { /* 忽略 */ }
            try {
                if (mediaEl.parentNode && mediaEl.parentNode.removeChild) mediaEl.parentNode.removeChild(mediaEl);
            } catch (e) { /* 忽略 */ }
        }
    }

    function destroyAllPreloads() {
        var keys = Array.from(WT.preloads.keys());
        for (var i = 0; i < keys.length; i++) destroyPreloadSlot(keys[i]);
        WT.preloads = new Map();
    }

    function setPreloadStatus(slot, status) {
        if (!slot || slot.dead) return;
        if (slot.status === status) return;
        slot.status = status;
        if (WT.playlistDragging) { WT.playlistRenderDeferred = true; return; }
        renderPlaylist();
    }

    function loadPreloadNative(slot, url) {
        if (!slot || slot.dead) return;
        var mediaEl = slot.media;
        if (!mediaEl) { setPreloadStatus(slot, 'error'); return; }
        slot.mode = 'native';
        if (slot.msePlayer) {
            try { slot.msePlayer.destroy(); } catch (e) { /* 忽略 */ }
            slot.msePlayer = null;
        }
        slot.mseState = null;
        if (slot.mseMediaError && mediaEl.removeEventListener) {
            try { mediaEl.removeEventListener('error', slot.mseMediaError); } catch (e) { /* 忽略 */ }
        }
        slot.mseMediaError = null;
        if (slot.nativeHandlers && mediaEl.removeEventListener) {
            try { mediaEl.removeEventListener('canplay', slot.nativeHandlers.ready); } catch (e) { /* 忽略 */ }
            try { mediaEl.removeEventListener('loadeddata', slot.nativeHandlers.ready); } catch (e) { /* 忽略 */ }
            try { mediaEl.removeEventListener('error', slot.nativeHandlers.error); } catch (e) { /* 忽略 */ }
        }
        slot.nativeHandlers = null;
        if (!url) { setPreloadStatus(slot, 'error'); return; }
        setPreloadStatus(slot, 'loading');
        var onReady = function () {
            if (slot.dead || slot.mode !== 'native') return;
            setPreloadStatus(slot, 'ready');
        };
        var onError = function () {
            if (slot.dead || slot.mode !== 'native') return;
            setPreloadStatus(slot, 'error');
        };
        slot.nativeHandlers = { ready: onReady, error: onError };
        try {
            mediaEl.addEventListener('canplay', onReady);
            mediaEl.addEventListener('loadeddata', onReady);
            mediaEl.addEventListener('error', onError);
        } catch (e) { /* 忽略 */ }
        try {
            mediaEl.pause();
            mediaEl.muted = true;
            mediaEl.defaultMuted = true;
            mediaEl.controls = false;
            mediaEl.preload = 'auto';
            mediaEl.playsInline = true;
            if (mediaEl.setAttribute) {
                mediaEl.setAttribute('muted', '');
                mediaEl.setAttribute('playsinline', '');
                mediaEl.setAttribute('aria-hidden', 'true');
            }
        } catch (e) { /* 忽略 */ }
        var oldSrc = '';
        try { oldSrc = String(mediaEl.src || ''); } catch (e) { oldSrc = ''; }
        if (oldSrc) {
            try { mediaEl.removeAttribute('src'); } catch (e) { /* 忽略 */ }
            try { mediaEl.load(); } catch (e) { /* 忽略 */ }
        }
        try { mediaEl.src = url; } catch (e) { setPreloadStatus(slot, 'error'); return; }
        try { mediaEl.load(); } catch (e) { /* 忽略 */ }
    }

    function preloadFallbackNative(slot, q, attempt) {
        if (!slot || slot.dead || slot.attempt !== attempt || slot.mode !== 'mse') return;
        slot.mode = 'native';
        var player = slot.msePlayer;
        slot.msePlayer = null;
        slot.mseState = null;
        if (player) { try { player.destroy(); } catch (e) { /* 忽略 */ } }
        var url = q && q.url ? proxyUrl(q.url, 'https://www.bilibili.com/') : '';
        if (!url) { setPreloadStatus(slot, 'error'); return; }
        loadPreloadNative(slot, url);
    }

    function createPreloadSlot(key, video) {
        var host = ensurePreloadHost();
        if (!host) return null;
        var slot = {
            key: key,
            video: video,
            status: 'loading',
            mode: '',
            media: null,
            msePlayer: null,
            mseState: null,
            dead: false,
            attempt: 0,
            nativeHandlers: null,
            mseMediaError: null
        };
        var mediaEl = document.createElement('video');
        try {
            mediaEl.className = 'wt-preload-media';
            mediaEl.muted = true;
            mediaEl.defaultMuted = true;
            mediaEl.controls = false;
            mediaEl.preload = 'auto';
            mediaEl.playsInline = true;
            if (mediaEl.setAttribute) {
                mediaEl.setAttribute('muted', '');
                mediaEl.setAttribute('playsinline', '');
                mediaEl.setAttribute('aria-hidden', 'true');
            }
        } catch (e) { /* 忽略 */ }
        slot.media = mediaEl;
        try { host.appendChild(mediaEl); } catch (e) { /* 忽略 */ }
        WT.preloads.set(key, slot);
        return slot;
    }

    async function startPreloadSlot(slot) {
        if (!slot || slot.dead) return;
        var video = slot.video;
        var attempt = ++slot.attempt;
        try {
            if (!video) { setPreloadStatus(slot, 'error'); return; }
            if (video.kind === 'url') {
                var rawUrl = String(video.url || '').trim();
                if (!rawUrl) { setPreloadStatus(slot, 'error'); return; }
                var playUrl = isHlsUrl(rawUrl) ? rawUrl : proxyUrl(rawUrl, '');
                loadPreloadNative(slot, playUrl);
                return;
            }
            if (video.kind !== 'bilibili') { setPreloadStatus(slot, 'error'); return; }
            var r = await wtPost('/api/watch/resolve', { bvid: video.bvid, cid: video.cid || 0 });
            if (slot.dead || attempt !== slot.attempt) return;
            if (!r || !r.ok || r.kind !== 'bilibili') { setPreloadStatus(slot, 'error'); return; }
            WT.resolveCache.set(qualityPrefKey(r.bvid, r.cid), { at: Date.now(), result: r });
            rememberBiliPages(r);
            var qualities = Array.isArray(r.qualities) ? r.qualities : [];
            if (!qualities.length) { setPreloadStatus(slot, 'error'); return; }
            var prefKey = qualityPrefKey(r.bvid, r.cid);
            var qid = WT.qualityPref.get(prefKey);
            var q = qualities.find(function (x) { return x.id === qid; }) || qualities[qualities.length - 1];
            var duration = Number(r.duration || video.duration) || 0;
            var mseKey = prefKey + ':' + q.id;
            var canMse = !WT.mseFailed[mseKey] && typeof window !== 'undefined' && window.WatchMse &&
                typeof window.WatchMse.canPlay === 'function' && window.WatchMse.canPlay(q) &&
                typeof window.WatchMse.DashMsePlayer === 'function';
            if (!canMse) {
                loadPreloadNative(slot, proxyUrl(q.url, 'https://www.bilibili.com/'));
                return;
            }
            slot.mode = 'mse';
            var mediaEl = slot.media;
            if (!mediaEl) { setPreloadStatus(slot, 'error'); return; }
            if (slot.nativeHandlers && mediaEl.removeEventListener) {
                try { mediaEl.removeEventListener('canplay', slot.nativeHandlers.ready); } catch (e) { /* 忽略 */ }
                try { mediaEl.removeEventListener('loadeddata', slot.nativeHandlers.ready); } catch (e) { /* 忽略 */ }
                try { mediaEl.removeEventListener('error', slot.nativeHandlers.error); } catch (e) { /* 忽略 */ }
            }
            slot.nativeHandlers = null;
            var audioInfo = q.audio || (q.audioUrl ? { url: q.audioUrl, backupUrls: q.audioBackupUrls || [], mimeType: 'audio/mp4', codecs: 'mp4a.40.2', segmentBase: null } : null);
            var mseState = { active: true, failed: false, error: null, player: null };
            slot.mseState = mseState;
            var player = null;
            try {
                var onMseMediaError = function () {
                    if (slot.dead || slot.attempt !== attempt || slot.mode !== 'mse') return;
                    mseState.error = new Error('预加载媒体元素错误');
                    mseState.failed = true;
                    preloadFallbackNative(slot, q, attempt);
                };
                slot.mseMediaError = onMseMediaError;
                try { mediaEl.addEventListener('error', onMseMediaError); } catch (e) { /* 忽略 */ }
                try {
                    mediaEl.pause();
                    mediaEl.muted = true;
                    mediaEl.defaultMuted = true;
                    mediaEl.controls = false;
                    mediaEl.preload = 'auto';
                } catch (e) { /* 忽略 */ }
                player = new window.WatchMse.DashMsePlayer({
                    video: mediaEl,
                    info: q,
                    duration: duration,
                    videoUrls: proxyBiliUrls([q.url].concat(q.backupUrls || [])),
                    audioUrls: proxyBiliUrls([(audioInfo && audioInfo.url) || ''].concat((audioInfo && audioInfo.backupUrls) || [])),
                    onError: function (err) {
                        if (slot.dead || slot.attempt !== attempt) return;
                        if (slot.mseState !== mseState) return;
                        mseState.error = err || new Error('预加载 MSE 失败');
                        mseState.failed = true;
                        preloadFallbackNative(slot, q, attempt);
                    }
                });
                mseState.player = player;
                slot.msePlayer = player;
                await player.start(0);
            } catch (mseErr) {
                if (slot.dead || slot.attempt !== attempt) {
                    try { if (player) player.destroy(); } catch (e) { /* 忽略 */ }
                    return;
                }
                if (slot.msePlayer === player) slot.msePlayer = null;
                slot.mseState = null;
                try { if (player) player.destroy(); } catch (e) { /* 忽略 */ }
                if (slot.mode === 'mse') preloadFallbackNative(slot, q, attempt);
                return;
            }
            if (slot.dead || attempt !== slot.attempt) {
                try { if (player) player.destroy(); } catch (e) { /* 忽略 */ }
                return;
            }
            if (slot.mode !== 'mse' || slot.mseState !== mseState) return;
            if (mseState.error || mseState.failed || (player && player._failed)) {
                if (slot.msePlayer === player) slot.msePlayer = null;
                slot.mseState = null;
                try { if (player) player.destroy(); } catch (e) { /* 忽略 */ }
                preloadFallbackNative(slot, q, attempt);
                return;
            }
            setPreloadStatus(slot, 'ready');
        } catch (e) {
            if (slot.dead || attempt !== slot.attempt) return;
            setPreloadStatus(slot, 'error');
        }
    }

    function localPlaybackRemaining() {
        var v = el('wtVideo');
        if (!v) return null;
        var dur = (isFinite(v.duration) && v.duration > 0) ? v.duration : ((WT.media && WT.media.duration) || (WT.state && WT.state.video && Number(WT.state.video.duration)) || 0);
        if (!(dur > 0)) return null;
        if (v.ended) return 0;
        var cur = Number(v.currentTime) || 0;
        return Math.max(0, dur - cur);
    }

    function isLocalNearEndForPreload() {
        var rem = localPlaybackRemaining();
        if (rem == null) return false;
        var v = el('wtVideo');
        var dur = (isFinite(v && v.duration) && v.duration > 0) ? v.duration
            : ((WT.media && WT.media.duration) || (WT.state && WT.state.video && Number(WT.state.video.duration)) || 0);
        if (!(dur > 0)) return false;
        var threshold = Math.max(PRELOAD_NEAR_END_MIN_SEC, Math.min(PRELOAD_NEAR_END_MAX_SEC, dur * PRELOAD_NEAR_END_RATIO));
        return rem <= threshold;
    }

    function isLocalInEndingSegment() {
        if (!WT.media || !WT.state || !WT.state.video) return false;
        if (WT.state.paused) return false;
        if (WT.endedKey && WT.media && WT.endedKey === WT.media.key) return false;
        if (mediaSourceKey(WT.media.sourceVideo) !== mediaSourceKey(WT.state.video)) return false;
        var v = el('wtVideo');
        if (!v || v.ended) return false;
        var rem = localPlaybackRemaining();
        if (rem == null) return false;
        return rem <= ENDING_SEGMENT_SEC;
    }

    function computeNeededPreloads() {
        var want = new Map();
        var list = roomPlaylist();
        if (!list.length) return want;
        var mainVideo = (WT.state && WT.state.video) || (WT.media && WT.media.sourceVideo) || null;
        var mainKey = mediaSourceKey(mainVideo);
        if (mainKey) {
            // 已经实际成为主播放项的条目视为已消费，之后不再因仍是列表第一项而重复下载。
            for (var mi = 0; mi < list.length; mi++) {
                if (mediaSourceKey(list[mi]) === mainKey) { WT.preloadDone.add(mainKey); break; }
            }
        }
        var first = list[0];
        var firstKey = mediaSourceKey(first);
        if (first && firstKey !== mainKey && !WT.preloadDone.has(firstKey)) want.set(firstKey, first);
        if (roomAutoNext() && mainVideo && isLocalNearEndForPreload()) {
            var next = nextPlaylistItem(mainVideo);
            if (next) {
                var nk = mediaSourceKey(next);
                if (nk && nk !== mainKey && !WT.preloadDone.has(nk)) want.set(nk, next);
            }
        }
        return want;
    }

    function updatePreloadsInner() {
        if (!WT.roomId) { destroyAllPreloads(); return; }
        var want = computeNeededPreloads();
        var keys = Array.from(WT.preloads.keys());
        for (var i = 0; i < keys.length; i++) {
            if (!want.has(keys[i])) destroyPreloadSlot(keys[i]);
        }
        want.forEach(function (video, key) {
            if (WT.preloads.has(key)) return;
            if (!video) return;
            var slot = createPreloadSlot(key, video);
            if (!slot) return;
            startPreloadSlot(slot).catch(function () {
                if (!slot.dead) setPreloadStatus(slot, 'error');
            });
        });
        renderPlaylist();
    }

    function refreshPreloads() {
        try { updatePreloadsInner(); } catch (e) { /* 预加载失败不能影响主播放 */ }
    }

    function clearPendingNextTimer() {
        if (WT.pendingNextTimer) {
            clearTimeout(WT.pendingNextTimer);
            WT.pendingNextTimer = null;
        }
    }

    function clearPendingNext() {
        WT.pendingNext = null;
        clearPendingNextTimer();
    }

    /** 应用等待中的下一项：始终取最新 roomState，强制语义（可从已结束状态切换）并硬对齐一次到房主当前估计进度。 */
    function applyPendingNextNow() {
        var latest = WT.roomState || WT.pendingNext;
        clearPendingNext();
        if (!latest || !WT.roomId) return;
        wtApplyState(latest, true);
    }

    function armPendingNextFallback() {
        if (WT.pendingNextTimer) return;
        WT.pendingNextTimer = setTimeout(function () {
            WT.pendingNextTimer = null;
            if (!WT.pendingNext || !WT.roomId) return;
            applyPendingNextNow();
        }, PENDING_NEXT_FALLBACK_MS);
    }

    function resetPlaylistUiState() {
        WT.playlistSig = '';
        WT.playlistBusy = false;
        WT.playlistPermBusy = false;
        WT.pendingViewerAdd = null;
        WT.playlistDragging = false;
        WT.playlistDragFrom = -1;
        WT.playlistDragList = null;
        WT.playlistDragRow = null;
        WT.playlistDragOverEl = null;
        WT.playlistRenderDeferred = false;
    }

    /** 切换自动同步；重新勾选时立即按房主当前状态做一次硬对齐（apply=false 用于拖动自动转手动）。 */
    function setAutoSync(on, opts) {
        opts = opts || {};
        var next = !!on;
        var changed = next !== (WT.autoSync !== false);
        WT.autoSync = next;
        if (!next) {
            clearPendingNext();
            withdrawWaitReady();
            leaveLocalWaitForManual();
        }
        saveAutoSyncPref();
        updateSyncUi();
        if (!changed) return;
        if (next && !WT.isHost && opts.apply !== false) {
            var rs = WT.roomState;
            if (!WT.connected || WT.syncOffline || WT.offlinePending) {
                wtNotify('已开启自动同步房主，连接恢复后跟随房主', 2600);
                return;
            }
            if (rs && rs.video) {
                wtApplyState(rs, true);
                wtNotify('已开启自动同步房主，并硬对齐房主当前进度', 2800);
            } else if (rs) {
                wtNotify('已开启自动同步房主，等待房主选择视频', 2600);
            }
        }
    }

    /** 「同步到房主」按钮：只和房主对齐（视频/分P、当前进度、播放或暂停），一次性硬 seek；不改变自动同步开关。 */
    function forceSyncToHost() {
        if (WT.isHost) { wtNotify('你是房主，时间线以你为准', 2400); return; }
        if (!WT.connected || WT.syncOffline || WT.offlinePending) {
            wtNotify('同步连接正在恢复，请稍后再点「同步到房主」', 2600);
            return;
        }
        var rs = WT.roomState;
        if (!rs || !rs.video) { wtNotify('房主还没有选择视频', 2600); return; }
        wtApplyState(rs, true);
        wtNotify('已同步到房主当前进度', 2200);
    }

    async function wtApplyState(st, force, resume) {
        if (!st || !st.roomId || st.roomId !== WT.roomId) return;
        var wasOffline = resume === true;
        if (wasOffline) WT.offlinePending = false;
        var prevRoomState = WT.roomState;
        var prevLocalState = WT.state;
        WT.roomState = st;
        reconcilePendingOps(st);
        if (Object.prototype.hasOwnProperty.call(st, 'autoNext')) {
            var nextAutoNextLocal = st.autoNext === true;
            if (WT.autoNextLocal !== nextAutoNextLocal) {
                WT.autoNextLocal = nextAutoNextLocal;
                saveAutoNextLocal();
            }
        }
        if (Array.isArray(st.members)) WT.members = st.members;
        syncHostFromMembers();
        var firstApply = !WT.initialStateApplied;
        // 房主永远以本机为准；自动同步/首次进入/手动点同步时跟随权威房间状态；手动观看者的后续房主操作只更新 roomState 供对齐使用。
        var follow = force === true || WT.isHost || WT.autoSync !== false || firstApply;
        if (!follow) {
            clearWaitStartTimer();
            updateRoomUi();
            renderPartSelect();
            renderPlaylist();
            refreshPreloads();
            updateDriftHint();
            return;
        }
        // 房主在短暂断线期间本地播放一直继续；重连拿到的是断线前的服务端快照，不能反过来覆盖房主本地时间线。
        // 保留本地画面/进度/基础时间锚点，只更新成员与房间参考状态；后续房主操作会自然重新锚定服务端时间线。
        if (wasOffline && WT.isHost && WT.media && WT.state && WT.state.video &&
            !waitStateActive(st) && !waitStateActive(WT.state)) {
            updateRoomUi();
            renderPartSelect();
            renderPlaylist();
            refreshPreloads();
            syncDanmakuForVideo();
            updateControlsEnabled();
            return;
        }
        var nextVideoKey = mediaSourceKey(st.video);
        var incomingMedia = WT.media;
        var sameLocalVideo = !!(nextVideoKey && incomingMedia && mediaSourceKey(incomingMedia.sourceVideo) === nextVideoKey);
        // 观众收到同一视频的 ended:true 时，如果本机仍在正常播放（最后一段），不打断本地播放：
        // 只更新 roomState / 界面 / 播放列表 / 漂移提示，等本机自然播完后停在“已结束”，不提交任何状态。
        if (!WT.isHost && force !== true && st.ended === true && sameLocalVideo &&
            WT.state && WT.state.video && !WT.state.paused && !WT.endedKey &&
            mediaSourceKey(WT.state.video) === nextVideoKey) {
            var localEl = el('wtVideo');
            if (!localEl || !localEl.ended) {
                updateRoomUi();
                renderPartSelect();
                renderPlaylist();
                refreshPreloads();
                updateDriftHint();
                return;
            }
        }
        // 自动同步观众正在播放旧视频最后一段（剩余 ≤3s）时，房主直接广播下一项不切断旧视频：
        // 记录 pendingNext 并等待本机自然播完（或 5s 兜底）后再强制切换并硬对齐一次。
        var viewerAutoFollow = !WT.isHost && WT.autoSync !== false && force !== true;
        if (viewerAutoFollow && st.video && incomingMedia && nextVideoKey &&
            mediaSourceKey(incomingMedia.sourceVideo) !== nextVideoKey &&
            isLocalInEndingSegment()) {
            WT.pendingNext = st;
            armPendingNextFallback();
            updateRoomUi();
            renderPartSelect();
            renderPlaylist();
            refreshPreloads();
            updateDriftHint();
            return;
        }
        if (WT.pendingNext) clearPendingNext();
        var versionChanged = st.version !== WT.prevVersion;
        var playbackChanged = versionChanged && roomPlaybackChanged(prevRoomState, st);
        // 手动观看者不参与统一开播：首次进房/强制同步到等待态时只在本地加载并保持普通暂停，
        // 不把本地时间线停在 waiting/playAt（否则之后不跟随 release 会永久卡在等待态）。
        var manualViewer = !WT.isHost && WT.autoSync === false;
        var localState = st;
        if (manualViewer && waitStateActive(st)) {
            localState = Object.assign({}, st, {
                waiting: false,
                playAt: 0,
                paused: true,
                position: 0,
                serverTime: serverNow()
            });
        }
        // 公告的新视频已被别人开始/切换、进入等待开播或不再处于暂停态：放弃本机自动开始。
        if (WT.pendingStartKey && (!st.video || mediaSourceKey(st.video) !== WT.pendingStartKey ||
            st.paused !== true || waitStateActive(st))) {
            clearPendingStart('room-state-changed');
        }
        WT.state = localState;
        WT.prevVersion = st.version;
        WT.initialStateApplied = true;
        if (st.waiting !== true || manualViewer) WT.readyKey = '';
        if (force === true) {
            WT.endedKey = '';
            WT.endedVersion = 0;
            WT.endedRejectedKey = '';
            clearPlaybackOp('force-sync');
            WT.pendingHardAlign = false;
            WT.pendingGesture = false;
            WT.dragging = false;
            cancelScrubPreview();
            clearPendingNext();
        }
        // 播完锁存只在换片或同片新版本（且不是终态 ended:true）时解除；
        // ended:true 保持锁存并记录版本上限，防止旧 playing 时间线/500ms tick 把末尾重新拉回重播。
        var incomingEnded = st.ended === true;
        var sameMediaAsIncoming = !!(incomingMedia && nextVideoKey && mediaSourceKey(incomingMedia.sourceVideo) === nextVideoKey);
        if (WT.endedKey) {
            if (!sameMediaAsIncoming) {
                WT.endedKey = '';
                WT.endedVersion = 0;
            } else if (!incomingEnded) {
                var latchVersion = Number(WT.endedVersion) || 0;
                var incomingVersion = Number(st.version) || 0;
                if (incomingVersion > latchVersion) {
                    WT.endedKey = '';
                    WT.endedVersion = 0;
                }
            } else {
                WT.endedVersion = Math.max(Number(WT.endedVersion) || 0, Number(st.version) || 0);
            }
        }
        if (incomingEnded && sameMediaAsIncoming && incomingMedia) {
            WT.endedKey = incomingMedia.key;
            WT.endedVersion = Math.max(Number(WT.endedVersion) || 0, Number(st.version) || 0);
        }
        if (WT.searchPlayKey && mediaSourceKey(st.video) !== WT.searchPlayKey) WT.searchPlayKey = '';
        updateRoomUi();
        renderPartSelect();
        syncDanmakuForVideo();

        if (!st.video) {
            clearPendingNext();
            clearWaitStartTimer();
            WT.readyKey = '';
            if (WT.media || WT.loadedKey) {
                stopMedia();
                WT.loadedKey = '';
                WT.media = null;
            }
            resetVideoAspect();
            setOverlay('等待房主选择视频');
            setSourceHint('等待房主粘贴视频链接…');
            setStage('空闲');
            renderQualitySelect(null);
            updateControlsEnabled();
            return;
        }
        var loadInFlight = !!(WT.loadingSource && WT.loadingKey && WT.loadingKey === nextVideoKey);
        if (nextVideoKey !== mediaSourceKey(WT.media && WT.media.sourceVideo) || !WT.loadedKey) {
            // 换片：加载新源（每个客户端自行解析 B 站/走本机代理）
            if (el('wtSourceInput') && WT.isHost && st.video.kind === 'url' && !el('wtSourceInput').dataset.dirty) {
                el('wtSourceInput').value = st.video.url;
            }
            // 等待阶段会因其他成员 ready 反复广播同一房间状态；同一视频解析/加载尚未完成时
            // 不能每次 state 都重新 load（否则 B 站解析较慢的成员会被反复重启加载，迟迟无法 ready）。
            if (!loadInFlight) {
                loadVideoFromState(st.video, false).then(function () {
                    if (WT.state && mediaSourceKey(WT.state.video) === nextVideoKey &&
                        WT.media && mediaSourceKey(WT.media.sourceVideo) === nextVideoKey) {
                        syncPlayer(WT.pendingHardAlign === true);
                        scheduleWaitStart(WT.state);
                        maybeReportReady();
                        updateWaitUi();
                    }
                });
            }
        } else {
            updatePlayButtonLabel();
            var needHard = force === true || firstApply || playbackChanged;
            // 等待开播到点时本机计时器可能已按同一 playAt 锚点起播；随后到达的 release 广播
            // 不应再硬对齐一次（避免开头轻微回跳/重复 seek）。仅当本机确已按同一锚点播放时跳过。
            if (needHard && force !== true && !firstApply && st.paused === false &&
                prevRoomState && waitStateActive(prevRoomState) && !waitStateActive(st) &&
                prevLocalState && prevLocalState.paused === false && prevLocalState.video &&
                mediaSourceKey(prevLocalState.video) === nextVideoKey &&
                WT.media && mediaSourceKey(WT.media.sourceVideo) === nextVideoKey &&
                Number(prevLocalState.serverTime) === Number(st.serverTime) &&
                Number(prevLocalState.position) === Number(st.position)) {
                needHard = false;
            }
            if (needHard) WT.pendingHardAlign = true;
            syncPlayer(needHard);
            maybeAutoStartPendingVideo();
            scheduleWaitStart(WT.state);
            maybeReportReady();
            updateWaitUi();
        }
        updateControlsEnabled();
        maybeAutoNextAfterEnded(st);
    }

    // ---------------- 播放器：加载源 / 代理 / 同步 ----------------

    function stopMedia() {
        stopVideoFrameKeepAlive();
        clearWaitStartTimer();
        WT.readyKey = '';
        WT.readySending = false;
        WT.readyRetryAt = 0;
        WT.loadingSource = false;
        WT.loadingKey = '';
        if (WT.media && WT.media.msePlayer) {
            try { WT.media.msePlayer.destroy(); } catch (e) { /* 忽略 */ }
            WT.media.msePlayer = null;
        }
        var v = el('wtVideo'), a = el('wtAudio');
        if (v) {
            try { v.pause(); } catch (e) { /* 忽略 */ }
            try { v.removeAttribute('src'); v.load(); } catch (e) { /* 忽略 */ }
        }
        if (a) {
            try { a.pause(); } catch (e) { /* 忽略 */ }
            try { a.removeAttribute('src'); a.load(); } catch (e) { /* 忽略 */ }
        }
        WT.pendingGesture = false;
        WT.syncBusy = false;
        WT.pendingHardAlign = false;
        clearPendingStart('stop-media');
        clearPlaybackOp('stop-media');
        WT.endedKey = '';
        WT.endedVersion = 0;
        WT.endedRejectedKey = '';
        WT.playedKey = '';
    }

    function setOverlay(text) {
        var o = el('wtOverlay');
        if (!o) return;
        if (!text) { o.hidden = true; o.textContent = ''; return; }
        o.hidden = false;
        o.textContent = text;
    }
    function setSourceHint(text) {
        var h = el('wtSourceHint');
        if (h) h.textContent = text || '';
    }
    function setStage(text) {
        WT.stage = text || '';
        var s = el('wtSyncStage');
        if (s) s.textContent = WT.stage || '空闲';
    }

    function isHlsUrl(u) { return /\.m3u8(\?|#|$)/i.test(String(u || '')); }

    function renderQualitySelect(result) {
        var sel = el('wtQuality');
        var reloadBtn = el('wtReloadBili');
        if (!sel) return;
        sel.innerHTML = '';
        if (!result || !Array.isArray(result.qualities) || !result.qualities.length) {
            sel.hidden = true;
            if (reloadBtn) reloadBtn.hidden = true;
            return;
        }
        for (var i = 0; i < result.qualities.length; i++) {
            var q = result.qualities[i];
            var opt = document.createElement('option');
            opt.value = String(q.id);
            opt.textContent = q.label || (q.id + 'P');
            sel.appendChild(opt);
        }
        var prefKey = qualityPrefKey(result.bvid, result.cid);
        var preferred = WT.qualityPref.get(prefKey);
        if (preferred !== undefined && result.qualities.some(function (q) { return q.id === preferred; })) {
            sel.value = String(preferred);
        } else {
            sel.value = String(result.qualities[result.qualities.length - 1].id);
        }
        sel.hidden = false;
        if (reloadBtn) reloadBtn.hidden = false;
    }

    /** 记住 /api/watch/resolve 返回的 B 站分P列表（按 bvid 缓存，页面内存最多留 30 个视频）。 */
    function rememberBiliPages(result) {
        if (!result || !result.bvid || !Array.isArray(result.pages) || !result.pages.length) return;
        var pages = [];
        for (var i = 0; i < result.pages.length; i++) {
            var p = result.pages[i] || {};
            var cid = Math.max(0, Math.floor(Number(p.cid) || 0));
            if (!cid) continue;
            pages.push({ cid: cid, page: Math.max(0, Math.floor(Number(p.page) || 0)) || (i + 1), part: String(p.part || '').trim() });
        }
        if (!pages.length) return;
        var bvid = String(result.bvid);
        if (WT.partCache.has(bvid)) WT.partCache.delete(bvid);
        WT.partCache.set(bvid, pages);
        while (WT.partCache.size > 30) {
            var oldest = WT.partCache.keys().next().value;
            if (oldest === undefined) break;
            WT.partCache.delete(oldest);
        }
    }

    /** B 站多P选择：房主/可控成员切换后同步全房；普通观众只能看到当前分P（禁用）。 */
    function renderPartSelect() {
        var sel = el('wtBiliPart');
        if (!sel) return;
        var video = WT.state && WT.state.video;
        sel.innerHTML = '';
        if (!video || video.kind !== 'bilibili') {
            sel.hidden = true;
            sel.disabled = true;
            sel.title = '';
            return;
        }
        var pages = WT.partCache.get(String(video.bvid)) || [];
        if (!Array.isArray(pages) || pages.length <= 1) {
            sel.hidden = true;
            sel.disabled = true;
            sel.title = '';
            return;
        }
        var currentCid = Math.floor(Number(video.cid) || 0);
        var matched = false;
        for (var i = 0; i < pages.length; i++) {
            var p = pages[i];
            var opt = document.createElement('option');
            opt.value = String(p.cid);
            opt.textContent = 'P' + p.page + (p.part ? ' ' + p.part : '');
            opt.title = p.part || ('第 ' + p.page + ' P');
            if (p.cid === currentCid) matched = true;
            sel.appendChild(opt);
        }
        sel.value = String(matched ? currentCid : pages[0].cid);
        var can = canControl();
        sel.disabled = !can || !!WT.partBusy;
        sel.hidden = false;
        sel.title = can
            ? '选择 B 站分P（切换会同步全房，并从 00:00 重新播放）'
            : 'B 站分P（仅房主或可控成员可切换）';
    }

    // ---------------- B 站弹幕：本机拉取 + Canvas 时间轴渲染（只影响自己画面） ----------------

    function updateDanmakuStatusUi() {
        var st = el('wtDanmakuStatus');
        if (!st) return;
        var text = '';
        if (!WT.dmEnabled) text = '弹幕已关闭';
        else if (WT.dmStatus === 'loading') text = '弹幕加载中…';
        else if (WT.dmStatus === 'ready') text = '弹幕 ' + WT.dmItems.length + ' 条';
        else if (WT.dmStatus === 'empty') text = '暂无弹幕';
        else if (WT.dmStatus === 'error') text = '弹幕加载失败';
        st.textContent = text;
        st.title = WT.dmStatus === 'error' && WT.dmEnabled ? (WT.dmError || '') : '弹幕只在本机显示，不同步给其他人，也不影响视频同步';
        st.classList.toggle('wt-bad', WT.dmStatus === 'error' && WT.dmEnabled);
    }

    function normalizeDanmakuItems(raw) {
        var out = [];
        if (!Array.isArray(raw)) return out;
        for (var i = 0; i < raw.length; i++) {
            var a = raw[i];
            if (!Array.isArray(a) || a.length < 4) continue;
            var t = Number(a[0]), mode = Number(a[1]), color = Number(a[2]);
            var text = String(a[3] == null ? '' : a[3]).trim();
            if (!isFinite(t) || t < 0 || !text) continue;
            if (mode !== 1 && mode !== 4 && mode !== 5) continue;
            if (!isFinite(color) || color < 0) color = 0xffffff;
            out.push({ t: t, mode: mode, color: Math.floor(color) & 0xffffff, text: text.slice(0, 200), _w: 0, _wFont: 0 });
        }
        out.sort(function (x, y) { return x.t - y.t; });
        return out;
    }

    function clearDanmakuCanvas() {
        var canvas = el('wtDanmakuCanvas');
        WT.dmLastFrameKey = '';
        if (!canvas || typeof canvas.getContext !== 'function') return;
        try {
            var ctx = canvas.getContext('2d');
            if (ctx && canvas.width > 0 && canvas.height > 0) ctx.clearRect(0, 0, canvas.width, canvas.height);
        } catch (e) { /* 忽略 */ }
    }

    /** 为当前 B 站视频(cid)按需加载弹幕；禁用时不请求，开启后才拉取；内存 LRU 最多4个视频。 */
    function syncDanmakuForVideo(force) {
        var video = WT.state && WT.state.video;
        var cid = video && video.kind === 'bilibili' ? Math.floor(Number(video.cid) || 0) : 0;
        var bar = el('wtDanmakuBar');
        if (bar) bar.hidden = !cid;
        if (!cid) {
            WT.dmCid = 0; WT.dmItems = []; WT.dmLayout = []; WT.dmLayoutKey = ''; WT.dmStatus = 'idle'; WT.dmError = '';
            clearDanmakuCanvas();
            updateDanmakuStatusUi();
            return;
        }
        if (WT.dmCid !== cid) {
            WT.dmCid = cid; WT.dmItems = []; WT.dmLayout = []; WT.dmLayoutKey = ''; WT.dmError = '';
            WT.dmStatus = WT.dmEnabled ? 'idle' : 'off';
            clearDanmakuCanvas();
        }
        var enableBox = el('wtDanmakuEnabled');
        if (enableBox) enableBox.checked = !!WT.dmEnabled;
        var opInput = el('wtDanmakuOpacity');
        if (opInput) opInput.value = String(WT.dmOpacity);
        var fsInput = el('wtDanmakuSize');
        if (fsInput) fsInput.value = String(WT.dmFontSize);
        if (!WT.dmEnabled) {
            if (WT.dmStatus !== 'ready' && WT.dmStatus !== 'empty') WT.dmStatus = 'off';
            updateDanmakuStatusUi();
            return;
        }
        if (WT.dmStatus === 'loading') { updateDanmakuStatusUi(); return; }
        if (WT.dmStatus === 'error' && force !== true) { updateDanmakuStatusUi(); return; }
        if (force !== true && (WT.dmStatus === 'ready' || WT.dmStatus === 'empty')) { updateDanmakuStatusUi(); return; }
        var cached = WT.dmCache.get(cid);
        if (cached) {
            WT.dmItems = cached; WT.dmLayout = []; WT.dmLayoutKey = ''; WT.dmLastFrameKey = '';
            WT.dmStatus = cached.length ? 'ready' : 'empty';
            updateDanmakuStatusUi();
            return;
        }
        WT.dmStatus = 'loading'; WT.dmError = '';
        updateDanmakuStatusUi();
        wtGet('/api/watch/danmaku?cid=' + cid + '&_=' + Date.now()).then(function (r) {
            if (WT.dmCid !== cid) return;
            if (!r || !r.ok) {
                WT.dmStatus = 'error'; WT.dmError = (r && r.error) || '未知错误';
                updateDanmakuStatusUi();
                return;
            }
            var items = normalizeDanmakuItems(r.items);
            WT.dmCache.set(cid, items);
            while (WT.dmCache.size > 4) {
                var oldest = WT.dmCache.keys().next().value;
                if (oldest === undefined) break;
                WT.dmCache.delete(oldest);
            }
            WT.dmItems = items; WT.dmLayout = []; WT.dmLayoutKey = ''; WT.dmLastFrameKey = '';
            WT.dmStatus = items.length ? 'ready' : 'empty'; WT.dmError = '';
            updateDanmakuStatusUi();
        }).catch(function (e) {
            if (WT.dmCid !== cid) return;
            WT.dmStatus = 'error'; WT.dmError = (e && e.message) || String(e);
            updateDanmakuStatusUi();
        });
    }

    function danmakuFont(size) {
        return '600 ' + size + 'px "Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif';
    }

    function syncDanmakuCanvasSize(canvas) {
        var wrap = el('wtVideoWrap');
        var w = Math.floor(Number(canvas.clientWidth) || (wrap && Number(wrap.clientWidth)) || 0);
        var h = Math.floor(Number(canvas.clientHeight) || (wrap && Number(wrap.clientHeight)) || 0);
        if (w < 1 || h < 1) return null;
        var ctx = canvas.getContext('2d');
        if (!ctx) return null;
        var dpr = Math.max(1, Math.min(2, Number(window.devicePixelRatio) || 1));
        var pw = Math.round(w * dpr), ph = Math.round(h * dpr);
        if (canvas.width !== pw || canvas.height !== ph) {
            canvas.width = pw; canvas.height = ph;
            WT.dmLayoutKey = ''; WT.dmLastFrameKey = '';
        }
        if (ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return { ctx: ctx, w: w, h: h };
    }

    /** 按当前字号/画面宽度分配轨道：滚动弹幕8秒横穿、顶部/底部停留4秒；同轨前一条让出空间后新弹幕才进入。 */
    function ensureDanmakuLayout(ctx, w, h) {
        var fs = WT.dmFontSize;
        var key = w + 'x' + h + '@' + fs;
        if (WT.dmLayoutKey === key && WT.dmLayout.length === WT.dmItems.length) return;
        var lineH = Math.ceil(fs * 1.32);
        var lanes = Math.max(1, Math.floor((h - 8) / lineH));
        var freeTop = new Array(lanes), freeBottom = new Array(lanes), freeScroll = new Array(lanes);
        for (var i = 0; i < lanes; i++) { freeTop[i] = 0; freeBottom[i] = 0; freeScroll[i] = 0; }
        ctx.font = danmakuFont(fs);
        var gap = Math.ceil(fs * 0.8);
        var layout = new Array(WT.dmItems.length);
        function pickLane(free, t) {
            var best = 0;
            for (var j = 0; j < lanes; j++) {
                if (free[j] <= t) return j;
                if (free[j] < free[best]) best = j;
            }
            return best;
        }
        for (var k = 0; k < WT.dmItems.length; k++) {
            var it = WT.dmItems[k];
            if (it._wFont !== fs) {
                try { it._w = ctx.measureText(it.text).width; } catch (e) { it._w = it.text.length * fs; }
                it._wFont = fs;
            }
            var lane;
            if (it.mode === 1) {
                lane = pickLane(freeScroll, it.t);
                freeScroll[lane] = it.t + DM_SCROLL_MS * (it._w + gap) / (w + it._w);
                layout[k] = { item: it, lane: lane, type: 'scroll', w: it._w };
            } else if (it.mode === 5) {
                lane = pickLane(freeTop, it.t);
                freeTop[lane] = it.t + DM_FIXED_MS + 250;
                layout[k] = { item: it, lane: lane, type: 'top', w: it._w };
            } else {
                lane = pickLane(freeBottom, it.t);
                freeBottom[lane] = it.t + DM_FIXED_MS + 250;
                layout[k] = { item: it, lane: lane, type: 'bottom', w: it._w };
            }
        }
        WT.dmLayout = layout; WT.dmLayoutKey = key;
    }

    function lowerBoundDanmaku(items, target) {
        var lo = 0, hi = items.length;
        while (lo < hi) {
            var mid = (lo + hi) >> 1;
            if (items[mid].t < target) lo = mid + 1; else hi = mid;
        }
        return lo;
    }

    /** 依据 video.currentTime 每帧重算位置：暂停即静止、拖动跳段、倍速自动跟随，不另起 CSS 动画时钟。 */
    function drawDanmaku(force) {
        var canvas = el('wtDanmakuCanvas');
        if (!canvas || typeof canvas.getContext !== 'function') return;
        var metrics = syncDanmakuCanvasSize(canvas);
        if (!metrics) return;
        var ctx = metrics.ctx, w = metrics.w, h = metrics.h;
        var video = el('wtVideo');
        var show = !!(WT.modalOpen && WT.dmEnabled && video && WT.state && WT.state.video && WT.state.video.kind === 'bilibili' && WT.dmCid && WT.dmItems.length);
        if (!show) {
            if (force || WT.dmLastFrameKey !== 'cleared') {
                ctx.clearRect(0, 0, w, h);
                WT.dmLastFrameKey = 'cleared';
            }
            return;
        }
        var nowMs = Math.max(0, Number(video.currentTime) || 0) * 1000;
        ensureDanmakuLayout(ctx, w, h);
        var frameKey = [WT.dmCid, WT.dmLayoutKey, Math.round(nowMs), WT.dmOpacity, WT.dmItems.length].join('|');
        if (!force && frameKey === WT.dmLastFrameKey) return;
        WT.dmLastFrameKey = frameKey;
        ctx.clearRect(0, 0, w, h);
        var fs = WT.dmFontSize, lineH = Math.ceil(fs * 1.32);
        ctx.font = danmakuFont(fs);
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(1.5, fs * 0.12);
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.78)';
        ctx.globalAlpha = Math.max(DM_OPACITY_MIN, Math.min(1, WT.dmOpacity));
        var layout = WT.dmLayout, items = WT.dmItems;
        var start = lowerBoundDanmaku(items, nowMs - DM_SCROLL_MS);
        for (var i = start; i < items.length; i++) {
            var it = items[i];
            if (it.t > nowMs) break;
            var lay = layout[i];
            if (!lay) continue;
            var elapsed = nowMs - it.t, x, y;
            if (lay.type === 'scroll') {
                if (elapsed > DM_SCROLL_MS) continue;
                x = w - elapsed * (w + lay.w) / DM_SCROLL_MS;
                if (x > w || x + lay.w < 0) continue;
                y = 4 + lineH / 2 + lay.lane * lineH;
            } else if (lay.type === 'top') {
                if (elapsed > DM_FIXED_MS) continue;
                x = (w - lay.w) / 2;
                y = 4 + lineH / 2 + lay.lane * lineH;
            } else {
                if (elapsed > DM_FIXED_MS) continue;
                x = (w - lay.w) / 2;
                y = h - 4 - lineH / 2 - lay.lane * lineH;
            }
            var color = '#' + ('000000' + (it.color >>> 0).toString(16)).slice(-6);
            ctx.strokeText(it.text, x, y);
            ctx.fillStyle = color;
            ctx.fillText(it.text, x, y);
        }
        ctx.globalAlpha = 1;
    }

    function danmakuFrame() {
        if (!WT.modalOpen) { WT.dmRaf = 0; return; }
        WT.dmRaf = requestAnimationFrame(danmakuFrame);
        drawDanmaku(false);
    }

    function startDanmakuLoop() {
        if (WT.dmRaf || typeof requestAnimationFrame !== 'function') return;
        WT.dmRaf = requestAnimationFrame(danmakuFrame);
    }

    function stopDanmakuLoop() {
        if (WT.dmRaf && typeof cancelAnimationFrame === 'function') {
            try { cancelAnimationFrame(WT.dmRaf); } catch (e) { /* 忽略 */ }
        }
        WT.dmRaf = 0;
    }

    async function resolveBilibili(video, seq) {
        var key = qualityPrefKey(video.bvid, video.cid);
        var cached = WT.resolveCache.get(key);
        if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.result;
        var r = await wtPost('/api/watch/resolve', { bvid: video.bvid, cid: video.cid || 0 });
        if (seq !== WT.loadSeq) return null;
        if (!r || !r.ok || r.kind !== 'bilibili') {
            throw new Error((r && r.error) || 'B 站解析失败');
        }
        WT.resolveCache.set(key, { at: Date.now(), result: r });
        return r;
    }

    function proxyBiliUrls(list) {
        var out = [], arr = Array.isArray(list) ? list : [];
        for (var i = 0; i < arr.length; i++) {
            var u = String(arr[i] || '').trim();
            if (!u) continue;
            var p = proxyUrl(u, 'https://www.bilibili.com/');
            if (p && out.indexOf(p) < 0) out.push(p);
        }
        return out;
    }

    function clearMseFailures(video) {
        if (!video || video.kind !== 'bilibili') return;
        var prefix = qualityPrefKey(video.bvid, video.cid) + ':';
        var keys = Object.keys(WT.mseFailed || {});
        for (var i = 0; i < keys.length; i++) {
            if (keys[i].indexOf(prefix) === 0) delete WT.mseFailed[keys[i]];
        }
    }

    /** MSE 运行中分片/追加失败：记住该分P的该清晰度不再用 MSE，并自动回退原生双轨继续播放。 */
    function handleMseRuntimeError(player, mseKey, video, seq, err) {
        if (seq !== WT.loadSeq) return;
        if (!WT.media || WT.media.msePlayer !== player) return;
        WT.mseFailed[mseKey] = true;
        wtNotify('MSE 播放异常，已回退原生双轨：' + ((err && err.message) || err || '未知错误'), 4200);
        loadVideoFromState(video, false).then(function () {
            if (WT.state && mediaSourceKey(WT.state.video) === mediaSourceKey(video) &&
                (!WT.state.paused || WT.pendingHardAlign)) syncPlayer(WT.pendingHardAlign === true);
        });
    }

    /** 新视频加载完成后若当前房间状态已是 ended:true（如刷新/重连进已结束房间），补上播完锁存以保持“已结束”显示。 */
    function syncEndedLatchAfterLoad(srcKey) {
        if (WT.state && WT.state.ended === true && WT.state.video &&
            mediaSourceKey(WT.state.video) === srcKey &&
            WT.media && mediaSourceKey(WT.media.sourceVideo) === srcKey) {
            WT.endedKey = WT.media.key;
            WT.endedVersion = Math.max(Number(WT.endedVersion) || 0, Number(WT.state.version) || 0);
        }
    }

    async function loadVideoFromState(video, force) {
        if (!video) return;
        var seq = ++WT.loadSeq;
        WT.loadingSource = true;
        WT.pendingHardAlign = true;
        WT.endedKey = '';
        WT.endedVersion = 0;
        WT.endedRejectedKey = '';
        WT.playedKey = '';
        var v = el('wtVideo'), a = el('wtAudio');
        if (!v || !a) { WT.loadingSource = false; WT.loadingKey = ''; return; }
        setStage('加载中…');
        setOverlay('正在加载视频…');
        stopVideoFrameKeepAlive();
        try { v.pause(); } catch (e) { /* 忽略 */ }
        try { a.pause(); } catch (e) { /* 忽略 */ }
        if (WT.media && WT.media.msePlayer) {
            try { WT.media.msePlayer.destroy(); } catch (e) { /* 忽略 */ }
            WT.media.msePlayer = null;
        }
        var srcKey = mediaSourceKey(video);
        WT.loadingKey = srcKey;
        if (force) {
            WT.resolveCache.delete(video.kind === 'bilibili' ? qualityPrefKey(video.bvid, video.cid) : '');
            clearMseFailures(video);
        }
        try {
            if (video.kind === 'url') {
                if (seq !== WT.loadSeq) return;
                var url = String(video.url || '');
                var hls = isHlsUrl(url);
                var playUrl = hls ? url : proxyUrl(url, '');
                if (hls && !v.canPlayType('application/vnd.apple.mpegurl')) {
                    setSourceHint('当前浏览器不支持原生 HLS（.m3u8）；请使用 mp4 直链，或换用支持 HLS 的浏览器/系统。');
                }
                WT.media = {
                    sourceVideo: video,
                    key: srcKey + ':direct',
                    kind: 'url',
                    title: video.title || '直链视频',
                    videoUrl: playUrl,
                    audioUrl: '',
                    duration: Number(video.duration) || 0,
                    referer: ''
                };
                renderQualitySelect(null);
                renderPartSelect();
                setSourceHint('正在播放直链：' + (video.title || url));
            } else if (video.kind === 'bilibili') {
                var result = await resolveBilibili(video, seq);
                if (!result || seq !== WT.loadSeq) return;
                rememberBiliPages(result);
                renderPartSelect();
                var qualities = result.qualities || [];
                if (!qualities.length) throw new Error('没有可用清晰度');
                var prefKey = qualityPrefKey(result.bvid, result.cid);
                var qid = WT.qualityPref.get(prefKey);
                var q = qualities.find(function (x) { return x.id === qid; }) || qualities[qualities.length - 1];
                if (seq !== WT.loadSeq) return;
                var duration = Number(result.duration || video.duration) || 0;
                var mseKey = prefKey + ':' + q.id;
                var mseState = { active: false, error: null, player: null };
                var msePlayer = null;
                var audioInfo = q.audio || (q.audioUrl ? { url: q.audioUrl, backupUrls: q.audioBackupUrls || [], mimeType: 'audio/mp4', codecs: 'mp4a.40.2', segmentBase: null } : null);
                var canMse = !WT.mseFailed[mseKey] && typeof window !== 'undefined' && window.WatchMse &&
                    typeof window.WatchMse.canPlay === 'function' && window.WatchMse.canPlay(q);
                if (canMse) {
                    try {
                        var startAt = WT.state ? expectedPosition(WT.state, duration) : 0;
                        v.muted = false;
                        msePlayer = new window.WatchMse.DashMsePlayer({
                            video: v,
                            info: q,
                            duration: duration,
                            videoUrls: proxyBiliUrls([q.url].concat(q.backupUrls || [])),
                            audioUrls: proxyBiliUrls([audioInfo && audioInfo.url].concat((audioInfo && audioInfo.backupUrls) || [])),
                            onError: (function (ref, keyRef, videoRef, seqRef) {
                                return function (err) {
                                    if (!ref.active) { ref.error = err; return; }
                                    handleMseRuntimeError(ref.player, keyRef, videoRef, seqRef, err);
                                };
                            })(mseState, mseKey, video, seq)
                        });
                        mseState.player = msePlayer;
                        await msePlayer.start(startAt);
                        if (seq !== WT.loadSeq) {
                            try { msePlayer.destroy(); } catch (e) { /* 忽略 */ }
                            return;
                        }
                        if (mseState.error || msePlayer._failed) throw mseState.error || new Error('MSE 分片初始化失败');
                    } catch (mseErr) {
                        if (msePlayer) { try { msePlayer.destroy(); } catch (e) { /* 忽略 */ } msePlayer = null; }
                        if (seq !== WT.loadSeq) return;
                        WT.mseFailed[mseKey] = true;
                        mseState.active = false;
                        wtNotify('MSE 初始化失败，已自动切换原生双轨播放', 3600);
                    }
                }
                if (msePlayer) {
                    WT.media = {
                        sourceVideo: video,
                        key: srcKey + ':q' + q.id + ':mse',
                        kind: 'bilibili',
                        mse: true,
                        msePlayer: msePlayer,
                        mseKey: mseKey,
                        title: result.title || video.title || video.bvid,
                        videoUrl: '',
                        audioUrl: '',
                        duration: duration,
                        referer: 'https://www.bilibili.com/',
                        qualityId: q.id
                    };
                    mseState.active = true;
                    renderQualitySelect(result);
                    setSourceHint('正在播放 B 站：' + (result.title || video.bvid) + '（' + (q.label || q.id) + '，MSE 音画合并）');
                } else {
                    WT.media = {
                        sourceVideo: video,
                        key: srcKey + ':q' + q.id,
                        kind: 'bilibili',
                        title: result.title || video.title || video.bvid,
                        videoUrl: proxyUrl(q.url, 'https://www.bilibili.com/'),
                        audioUrl: q.audioUrl ? proxyUrl(q.audioUrl, 'https://www.bilibili.com/') : '',
                        duration: duration,
                        referer: 'https://www.bilibili.com/',
                        qualityId: q.id
                    };
                    renderQualitySelect(result);
                    setSourceHint('正在播放 B 站：' + (result.title || video.bvid) + '（' + (q.label || q.id) + '，经本机代理直连 B 站 CDN）');
                }
            } else {
                throw new Error('不支持的视频类型');
            }
        } catch (e) {
            if (seq !== WT.loadSeq) return;
            WT.loadingSource = false;
            WT.loadingKey = '';
            WT.pendingHardAlign = false;
            var msg = e && e.message ? e.message : String(e);
            setOverlay('解析/加载失败：' + msg);
            setSourceHint('视频加载失败：' + msg + '（可点「重新解析」重试）');
            setStage('加载失败');
            if (video.kind === 'bilibili' && el('wtReloadBili')) el('wtReloadBili').hidden = false;
            return;
        }
        if (seq !== WT.loadSeq) return;
        WT.loadedKey = WT.media.key;
        WT.pendingGesture = false;
        if (WT.media.mse && WT.media.msePlayer) {
            try { v.pause(); } catch (e) { /* 忽略 */ }
            try { a.pause(); a.removeAttribute('src'); a.load(); } catch (e) { /* 忽略 */ }
            v.muted = false;
            WT.loadingSource = false;
            WT.loadingKey = '';
            syncEndedLatchAfterLoad(srcKey);
            applyVolume();
            setOverlay(waitStateActive(WT.state) ? (WT.state.waiting === true ? '等待全员就绪…' : '即将统一开播…') : '');
            setStage(waitStateActive(WT.state) ? (WT.state.waiting === true ? '等待开播' : '即将开播')
                : (WT.state && WT.state.paused ? '已暂停' : '缓冲中'));
            scheduleWaitStart(WT.state);
            maybeReportReady();
            maybeAutoStartPendingVideo();
            updateControlsEnabled();
            updateTimeUi();
            return;
        }
        try { v.pause(); a.pause(); } catch (e) { /* 忽略 */ }
        v.muted = !!WT.media.audioUrl;
        try { v.removeAttribute('src'); v.load(); } catch (e) { /* 忽略 */ }
        try { a.removeAttribute('src'); a.load(); } catch (e) { /* 忽略 */ }
        v.src = WT.media.videoUrl;
        if (WT.media.audioUrl) a.src = WT.media.audioUrl;
        try { v.load(); } catch (e) { /* 忽略 */ }
        if (WT.media.audioUrl) { try { a.load(); } catch (e) { /* 忽略 */ } }
        WT.loadingSource = false;
        WT.loadingKey = '';
        syncEndedLatchAfterLoad(srcKey);
        applyVolume();
        setOverlay(waitStateActive(WT.state) ? (WT.state.waiting === true ? '等待全员就绪…' : '即将统一开播…') : '');
        setStage(waitStateActive(WT.state) ? (WT.state.waiting === true ? '等待开播' : '即将开播')
            : (WT.state && WT.state.paused ? '已暂停' : '缓冲中'));
        scheduleWaitStart(WT.state);
        maybeReportReady();
        maybeAutoStartPendingVideo();
        updateControlsEnabled();
        updateTimeUi();
    }

    function applyVolume() {
        var v = el('wtVideo'), a = el('wtAudio');
        var vol = WT.muted ? 0 : WT.volume;
        if (v) v.volume = WT.media && WT.media.audioUrl ? 0 : vol;
        if (a) a.volume = vol;
        var btn = el('wtMuteBtn');
        if (btn) btn.textContent = WT.muted ? '🔇' : '🔊';
    }

    function serverNow() { return Date.now() + (Number(WT.offset) || 0); }

    function expectedPosition(st, during) {
        var rate = Number(st.rate) || 1;
        var pos = Number(st.position) || 0;
        if (!st.paused) pos += Math.max(0, (serverNow() - Number(st.serverTime || 0)) / 1000) * rate;
        if (during && isFinite(during) && during > 0) pos = Math.min(pos, Math.max(0, during - 0.05));
        return Math.max(0, pos);
    }

    function seekBoth(v, a, pos) {
        try {
            if (isFinite(pos) && pos >= 0) {
                if (v.readyState >= 1) v.currentTime = pos;
                if (a && a.src && a.readyState >= 1) a.currentTime = pos;
            }
        } catch (e) { /* 忽略 */ }
    }

    function tryPlay(elMedia) {
        if (!elMedia || !elMedia.src) return Promise.resolve(false);
        try {
            var p = elMedia.play();
            if (p && typeof p.catch === 'function') {
                return p.then(function () { return true; }).catch(function () { return false; });
            }
            return Promise.resolve(true);
        } catch (e) { return Promise.resolve(false); }
    }

    /** 停在暂停/结束/卸源时立即释放保活定时器。 */
    function stopVideoFrameKeepAlive() {
        if (WT.frameKeepTimer) {
            clearInterval(WT.frameKeepTimer);
            WT.frameKeepTimer = null;
        }
    }

    /**
     * 拉取当前视频帧到极小的离屏 canvas：Chromium 的 WebMediaPlayer 会把这次取帧记作“视频正在被捕获”
     * （5 秒内有效），从而在后台标签页不暂停纯视频轨的 B 站 <video>。仅对音画分离（media.audioUrl）生效。
     * 即使页面可见时也低频运行，保证切走那一刻就已处于被捕获状态；暂停/结束不拉帧。
     */
    function drawVideoFrameKeepAlive() {
        var media = WT.media, st = WT.state, v = el('wtVideo');
        if (!media || !media.audioUrl || !st || st.paused || st.ended === true || WT.endedKey || !v) {
            stopVideoFrameKeepAlive();
            return;
        }
        if (v.readyState < 2 || v.paused || v.ended) return;
        try {
            if (!WT.frameKeepCanvas) {
                var c = document.createElement('canvas');
                c.width = 2;
                c.height = 2;
                WT.frameKeepCanvas = c;
                WT.frameKeepCtx = c.getContext('2d', { alpha: false }) || c.getContext('2d');
            }
            if (WT.frameKeepCtx) WT.frameKeepCtx.drawImage(v, 0, 0, 2, 2);
        } catch (e) { /* 保持推帧尽力而为，不能影响播放/同步 */ }
    }

    function syncVideoFrameKeepAlive() {
        var media = WT.media, st = WT.state, v = el('wtVideo');
        var need = !!(media && media.audioUrl && st && !st.paused && st.ended !== true && !WT.endedKey && v);
        if (!need) { stopVideoFrameKeepAlive(); return; }
        if (!WT.frameKeepTimer) {
            WT.frameKeepTimer = setInterval(drawVideoFrameKeepAlive, FRAME_KEEPALIVE_MS);
            drawVideoFrameKeepAlive();
        }
    }

    function syncPlayer(hard) {
        var st = WT.state;
        var media = WT.media;
        var v = el('wtVideo'), a = el('wtAudio');
        if (!st || !st.video || !media || !v || WT.loadingSource) return;
        syncVideoFrameKeepAlive();
        // 房主拖动进度条期间由 rAF 预览独占本地 seek，定时/媒体事件不得抢回。
        if (WT.dragging) return;
        var hasAudio = !!media.audioUrl;
        var baseRate = Math.max(0.25, Math.min(2, Number(st.rate) || 1));
        var during = (isFinite(v.duration) && v.duration > 0) ? v.duration : (media.duration || 0);
        var expected = expectedPosition(st, during);
        var waitingNow = st.waiting === true;
        var armedWait = !waitingNow && (Number(st.playAt) || 0) > 0;
        // 等待开播屏障：加载/预热但不播放；未到 playAt 前不调用 play()，结束后由统一锚点正常起播。
        if (waitingNow || armedWait) {
            try { v.pause(); } catch (e) { /* 忽略 */ }
            if (a) { try { a.pause(); } catch (e) { /* 忽略 */ } }
            v.playbackRate = baseRate;
            if (a) a.playbackRate = baseRate;
            if (hard && v.readyState >= 1) {
                seekBoth(v, a, expected);
                WT.pendingHardAlign = false;
            }
            setOverlay(waitingNow ? '等待全员就绪…' : '即将统一开播…');
            setStage(waitingNow ? '等待开播' : '即将开播');
            return;
        }

        // 媒体未真正播放过却触发 ended：独立抑制（不进入 endedKey 锁存分支，避免锁死手动恢复），
        // 保持提示直到用户点击播放/遮罩重试，或换片/重载/强制同步清除该标记。
        if (WT.endedRejectedKey && WT.endedRejectedKey === media.key) {
            try { v.pause(); } catch (e) { /* 忽略 */ }
            if (a) { try { a.pause(); } catch (e) { /* 忽略 */ } }
            WT.pendingGesture = true;
            setOverlay('媒体未正常播放，点击重试');
            setStage('媒体未正常播放');
            return;
        }

        // 播完锁存：本地已触发 ended 并把进度归零，但在服务端确认 paused/新版本前，
        // 不能用仍为“播放中”的旧时间线重新 seek/play，否则会反复冲回片尾重播最后几帧/几秒（鬼畜）。
        // 房间权威状态 ended:true 同样停在“已结束”，不自动重播（刷新/重连进入已结束房间也如此）。
        var endedLatch = !!(WT.endedKey && WT.endedKey === media.key);
        var roomEnded = st.ended === true;
        if (endedLatch || roomEnded) {
            try { v.pause(); } catch (e) { /* 忽略 */ }
            if (a) { try { a.pause(); } catch (e) { /* 忽略 */ } }
            v.playbackRate = baseRate;
            if (a) a.playbackRate = baseRate;
            if (roomEnded) {
                try { if (Math.abs(Number(v.currentTime) || 0) > 0.001) v.currentTime = 0; } catch (e) { /* 忽略 */ }
                try { if (a && a.src && Math.abs(Number(a.currentTime) || 0) > 0.001) a.currentTime = 0; } catch (e) { /* 忽略 */ }
            }
            WT.pendingHardAlign = false;
            setOverlay('');
            setStage('已结束');
            return;
        }

        if (st.paused) {
            try { v.pause(); } catch (e) { /* 忽略 */ }
            if (a) { try { a.pause(); } catch (e) { /* 忽略 */ } }
            if (v) v.playbackRate = baseRate;
            if (a) a.playbackRate = baseRate;
            if (hard && v.readyState >= 1) {
                seekBoth(v, a, expected);
                WT.pendingHardAlign = false;
            }
            setOverlay('');
            setStage('已暂停');
            return;
        }

        if (v.readyState < 1 && (!hasAudio || a.readyState < 1)) {
            setStage('缓冲中');
            setOverlay('正在缓冲…');
            tryPlay(v);
            if (hasAudio) tryPlay(a);
            return;
        }
        // 彻底取消按房间时间线的自动倍速微调/周期 seek：正常播放永远保持房间基础倍速；
        // 只有显式 hard（首次加载、房主/自动同步事件、手动同步到房主、本地换源/恢复）才硬 seek 一次。
        v.playbackRate = baseRate;
        if (a) a.playbackRate = baseRate;
        if (hard) {
            seekBoth(v, a, expected);
            if (v.readyState >= 1) WT.pendingHardAlign = false;
            setStage('硬对齐');
        } else {
            setStage(WT.syncOffline ? '本机播放（同步离线）' : '播放中');
        }
        // 原生双轨回退（B 站 DASH 兜底）：仅做本机音画对齐，音频跟随视频时钟，不改变房间倍速。
        if (hasAudio && a && a.src && a.readyState >= 1) {
            var adiff = (v.currentTime || 0) - (Number(a.currentTime) || 0);
            if (Math.abs(adiff) > 0.3) { try { a.currentTime = v.currentTime || 0; } catch (e) { /* 忽略 */ } }
            a.playbackRate = v.playbackRate;
        }
        var vWasPaused = v.paused;
        if (vWasPaused) {
            tryPlay(v).then(function (ok) {
                if (!ok) {
                    WT.pendingGesture = true;
                    setOverlay('点击此处开始播放');
                    setStage('等待点击');
                } else {
                    WT.pendingGesture = false;
                    setOverlay('');
                }
            });
        } else if (!WT.pendingGesture) {
            // 缓冲分支里已发起过 play()，视频可能先于下一次校正开始播放；此时必须主动收起遮罩，
            // 不能只在“本次调用时仍暂停→play() 成功”的回调里清，否则“正在缓冲…”会一直盖在已播放的画面上。
            setOverlay('');
        }
        if (hasAudio && a && a.paused) {
            tryPlay(a).then(function (ok) {
                if (!ok) {
                    WT.pendingGesture = true;
                    setOverlay('点击此处开始播放');
                    setStage('等待点击');
                }
            });
        }
    }

    function userGesture() {
        // 浏览器自动播放限制：用户点击后允许播放并立即硬对齐
        var v = el('wtVideo'), a = el('wtAudio');
        WT.pendingGesture = false;
        if (WT.endedRejectedKey && WT.media && WT.endedRejectedKey === WT.media.key) {
            var rejectedKey = WT.endedRejectedKey;
            clearEndedRejected();
            resetEndedMediaForRetry(rejectedKey);
        }
        if (waitStateActive(WT.state)) { syncPlayer(true); return; }
        if (v && WT.media) tryPlay(v);
        if (a && a.src) tryPlay(a);
        setOverlay('');
        syncPlayer(true);
    }

    /** 音轨实际开始播放后自动收起缓冲/等待点击遮罩，不要求用户再点一次。 */
    function onMediaPlaying() {
        if (WT.dragging) return;
        if (!WT.media) return;
        var v = el('wtVideo'), a = el('wtAudio');
        if (!v || v.paused) return;
        if (WT.media.audioUrl && (!a || a.paused)) return;
        // 记录“当前 media key 确实开始播放过”，供 handleLocalEnded 判断 ended 是否可信。
        WT.playedKey = WT.media.key;
        if (!WT.state || WT.state.paused || WT.endedKey) return;
        if (waitStateActive(WT.state)) return;
        if (WT.pendingGesture || WT.stage === '等待点击' || WT.stage === '缓冲中') {
            WT.pendingGesture = false;
            setOverlay('');
            setStage(WT.syncOffline ? '本机播放（同步离线）' : '播放中');
        }
    }

    /** 片尾防误跳：必须对该 media key 有过真实播放证据（playing 事件，或进度确实到过有效时长末尾）。 */
    function endedHasPlaybackEvidence(mediaKey) {
        if (WT.playedKey === mediaKey) return true;
        var v = el('wtVideo');
        if (!v) return false;
        var dur = isFinite(v.duration) && v.duration > 0 ? Number(v.duration) : 0;
        var cur = Number(v.currentTime) || 0;
        return dur > 0.5 && cur > 0.2 && cur >= dur - 0.5;
    }

    function recordEndedRejected(mediaKey) {
        var d = mediaStartDiag();
        var v = el('wtVideo');
        d.reason = 'no-playback-evidence';
        d.rejectedKey = mediaKey;
        d.ended = v ? !!v.ended : false;
        d.videoPaused = v ? !!v.paused : false;
        d.currentTime = v ? (Number(v.currentTime) || 0) : 0;
        d.duration = v && isFinite(v.duration) ? Number(v.duration) : 0;
        d.playedKey = WT.playedKey || '';
        d.roomPaused = WT.state ? !!WT.state.paused : null;
        d.roomVersion = WT.state ? (Number(WT.state.version) || 0) : 0;
        WT.lastEndedRejected = d;
    }

    function clearEndedRejected() {
        if (!WT.endedRejectedKey) return false;
        WT.endedRejectedKey = '';
        return true;
    }

    /** 被拦下的异常 ended 常停在末尾；用户点击重试前把播放位置归零，避免再次立刻 ended。 */
    function resetEndedMediaForRetry(mediaKey) {
        var v = el('wtVideo'), a = el('wtAudio');
        try {
            if (v && (!mediaKey || (WT.media && WT.media.key === mediaKey))) {
                var dur = isFinite(v.duration) && v.duration > 0 ? Number(v.duration) : 0;
                var cur = Number(v.currentTime) || 0;
                if (v.ended || (dur > 0 && cur >= dur - 0.05)) v.currentTime = 0;
            }
            if (a && a.src) {
                var adur = isFinite(a.duration) && a.duration > 0 ? Number(a.duration) : 0;
                var acur = Number(a.currentTime) || 0;
                if (a.ended || (adur > 0 && acur >= adur - 0.05)) a.currentTime = 0;
            }
        } catch (e) { /* 忽略 */ }
    }

    /** 本机自然播完（或片尾兜底）：锁存结束态；房主自然播完且开启自动连播则直接广播下一项。 */
    function handleLocalEnded() {
        if (WT.dragging) return;
        if (!WT.state || WT.state.paused || !WT.media) return;
        var v = el('wtVideo'), a = el('wtAudio');
        var endedKey = WT.media.key;
        if (WT.endedKey === endedKey) return;
        if (WT.endedRejectedKey === endedKey) return;
        if (!endedHasPlaybackEvidence(endedKey)) {
            // 媒体从未真正播起来（例如加载/缓冲失败或时长为 0）时也可能收到 ended；
            // 只抑制本轮 ended/checkEndStall 与自动连播，不写入 endedKey 锁存，用户点击后仍可恢复。
            WT.endStallKey = ''; WT.endStallPos = -1; WT.endStallAt = 0;
            WT.endedRejectedKey = endedKey;
            recordEndedRejected(endedKey);
            WT.pendingGesture = true;
            WT.pendingHardAlign = false;
            try { if (v) v.pause(); } catch (e) { /* 忽略 */ }
            try { if (a) a.pause(); } catch (e) { /* 忽略 */ }
            stopVideoFrameKeepAlive();
            updateTimeUi();
            setOverlay('媒体未正常播放，点击重试');
            setStage('媒体未正常播放');
            wtNotify('媒体未正常播放，已停止自动连播；点击播放可重试', 4200);
            updatePlayButtonLabel();
            return;
        }
        WT.endStallKey = ''; WT.endStallPos = -1; WT.endStallAt = 0;
        // 先锁存“本机已播完”，冻结本地播放器等房间状态确认；否则 500ms 校正在网络往返期间
        // 会用旧的 playing 时间线把 0 秒重新 seek 回片尾并 play，反复触发 ended → 鬼畜/重复提交暂停。
        WT.endedKey = endedKey;
        WT.endedVersion = Number(WT.state.version) || 0;
        WT.pendingGesture = false;
        WT.pendingHardAlign = false;
        try { if (v) v.pause(); } catch (e) { /* 忽略 */ }
        try { if (a) a.pause(); } catch (e) { /* 忽略 */ }
        try { if (v) v.currentTime = 0; } catch (e) { /* 忽略 */ }
        try { if (a && a.src) a.currentTime = 0; } catch (e) { /* 忽略 */ }
        if (v) v.playbackRate = 1;
        if (a) a.playbackRate = 1;
        stopVideoFrameKeepAlive();
        updateTimeUi();
        setOverlay('');
        setStage('已结束');
        if (WT.isHost) {
            // 仅房主有权威上报权：自然播完且开启自动连播时有下一项就直接广播新视频，
            // 不先广播 paused:true/position:0（避免观众被错误暂停/归零）；否则广播终态 ended:true。
            var next = roomAutoNext() ? nextPlaylistItem(WT.state.video) : null;
            if (next) {
                submitNewVideo(next).then(function (ok) {
                    if (!ok && WT.endedKey === endedKey) {
                        setOverlay('');
                        setStage('已结束');
                    }
                }).catch(function () { /* submitState 内部已提示 */ });
            } else {
                submitState({ paused: true, position: 0, ended: true }).then(function (ok) {
                    if (!ok && WT.endedKey === endedKey) {
                        // 上报失败时保持本地 00:00 冻结，宁可停在结尾也不要循环鬼畜；换片/重连会清锁存。
                        setOverlay('');
                        setStage('已结束');
                    }
                }).catch(function () { /* submitState 内部已提示 */ });
            }
            return;
        }
        // 观众：本地自然播完不提交任何房间状态；若房主已自动切到下一项并处于等待中，
        // 立刻应用最新 roomState，强制切换并硬对齐一次到房主当前估计进度。
        if (WT.pendingNext) applyPendingNextNow();
    }

    function resetEndStall() {
        WT.endStallKey = ''; WT.endStallPos = -1; WT.endStallAt = 0;
    }

    /** 播放确实到了缓冲末尾才允许片尾兜底：MSE 必须已成功 endOfStream；原生源要求网络空闲且已停在缓冲末尾。 */
    function isMediaEndReadyForStall(v, dur) {
        if (!v) return false;
        var mp = WT.media && WT.media.msePlayer;
        if (mp) {
            // 兼容缓存中尚未带 isEnded() 的旧 watch-mse.js；同时加载新文件时以 ended 状态为准。
            if (typeof mp.isEnded === 'function') return mp.isEnded() === true;
            return mp._streamEnded === true;
        }
        var b = null;
        try { b = v.buffered; } catch (e) { return false; }
        if (!b || !b.length) return false;
        var bufferedEnd = Number(b.end(b.length - 1));
        if (!(bufferedEnd > 0) || !isFinite(bufferedEnd)) return false;
        // networkState=2(NETWORK_LOADING) 说明还在正常下载缓冲，不能当作播完。
        if (v.networkState === 2) return false;
        var boundary = (isFinite(dur) && dur > 0) ? Math.min(bufferedEnd, dur) : bufferedEnd;
        return (Number(v.currentTime) || 0) >= boundary - 0.2;
    }

    /** 片尾兜底：部分 HLS/直链或 MSE 卡在最后 1~2 秒时既无 ended 也不前进，按自然播完处理以触发自动连播。 */
    function checkEndStall() {
        if (WT.dragging || WT.loadingSource || !WT.state || !WT.state.video || WT.state.paused || !WT.media || WT.endedKey ||
            (WT.endedRejectedKey && WT.endedRejectedKey === WT.media.key)) {
            resetEndStall();
            return;
        }
        var v = el('wtVideo');
        if (!v || v.ended || v.paused || v.seeking || v.readyState < 2) {
            resetEndStall();
            return;
        }
        var dur = (isFinite(v.duration) && v.duration > 0) ? v.duration : (Number(WT.media.duration) || Number(WT.state.video.duration) || 0);
        if (!(dur > 0)) { resetEndStall(); return; }
        var cur = Number(v.currentTime) || 0;
        if (dur - cur > END_STALL_WINDOW_SEC || !isMediaEndReadyForStall(v, dur)) {
            resetEndStall();
            return;
        }
        var key = WT.media.key;
        var now = Date.now();
        if (WT.endStallKey !== key) {
            WT.endStallKey = key; WT.endStallPos = cur; WT.endStallAt = now;
            return;
        }
        if (cur > WT.endStallPos + 0.05) {
            WT.endStallPos = cur; WT.endStallAt = now;
            return;
        }
        if (cur < WT.endStallPos - 0.2) {
            WT.endStallPos = cur; WT.endStallAt = now;
            return;
        }
        if (now - WT.endStallAt >= END_STALL_MS) {
            resetEndStall();
            handleLocalEnded();
        }
    }

    /** 读取媒体元素当前已缓冲时间范围；返回 [start,end] 列表（无/异常时为空）。 */
    function bufferedRangesOf(mediaEl) {
        var out = [];
        if (!mediaEl) return out;
        var b = null;
        try { b = mediaEl.buffered; } catch (e) { b = null; }
        if (!b) return out;
        var n = Number(b.length) || 0;
        for (var i = 0; i < n; i++) {
            var s, e;
            try { s = Number(b.start(i)); e = Number(b.end(i)); } catch (e2) { continue; }
            if (!isFinite(s) || !isFinite(e) || !(e > s)) continue;
            out.push([Math.max(0, s), e]);
        }
        return out;
    }

    /** 两组有序已缓冲时间范围的交集（原生 B 站双轨只有音视频都缓冲到的区间才可连续播放）。 */
    function intersectBufferedRanges(a, b) {
        var out = [];
        if (!a || !b) return out;
        var i = 0, j = 0;
        while (i < a.length && j < b.length) {
            var s = Math.max(a[i][0], b[j][0]);
            var e = Math.min(a[i][1], b[j][1]);
            if (e > s) out.push([s, e]);
            if (a[i][1] < b[j][1]) i++; else j++;
        }
        return out;
    }

    /** 主播放器本地已缓冲范围：MSE/直链读 video.buffered；原生 B 站双轨与 audio.buffered 取交集。 */
    function currentBufferedRanges(video) {
        var ranges = bufferedRangesOf(video);
        var m = WT.media;
        if (m && !m.mse && m.audioUrl) {
            var audio = el('wtAudio');
            if (!audio) return [];
            ranges = intersectBufferedRanges(ranges, bufferedRangesOf(audio));
        }
        return ranges;
    }

    function fmtSeekPct(sec, dur) {
        return String(Math.round(sec / dur * 100000) / 1000) + '%';
    }

    /** 清空播放条缓冲图层（无视频/换源加载中/无有效时长时）。 */
    function clearBufferedUi() {
        var buf = el('wtSeekBuf');
        if (!buf) return;
        if (buf._wtBufBg !== '') {
            buf.style.backgroundImage = '';
            buf._wtBufBg = '';
        }
    }

    /** 把本地已缓冲时间范围换算成进度条上的百分比色段；多段不连续缓冲分别绘制，不写服务端/不同步房间。 */
    function updateBufferedUi() {
        var buf = el('wtSeekBuf');
        if (!buf) return;
        var v = el('wtVideo');
        var dur = (v && isFinite(v.duration) && v.duration > 0) ? v.duration : (WT.media && WT.media.duration || 0);
        if (!v || WT.loadingSource || !WT.state || !WT.state.video || !WT.media || !isFinite(dur) || dur <= 0) {
            clearBufferedUi();
            return;
        }
        var ranges = currentBufferedRanges(v);
        var segments = [];
        for (var i = 0; i < ranges.length; i++) {
            var s = Math.max(0, Math.min(dur, ranges[i][0]));
            var e = Math.max(0, Math.min(dur, ranges[i][1]));
            if (!(e > s)) continue;
            if (segments.length && s <= segments[segments.length - 1][1] + 1e-6) {
                if (e > segments[segments.length - 1][1]) segments[segments.length - 1][1] = e;
            } else {
                segments.push([s, e]);
            }
        }
        if (!segments.length) { clearBufferedUi(); return; }
        var color = 'rgba(var(--acc-rgb, 168, 85, 247), .38)';
        var parts = [];
        if (segments[0][0] > 0) parts.push('transparent 0%', 'transparent ' + fmtSeekPct(segments[0][0], dur));
        for (var k = 0; k < segments.length; k++) {
            parts.push(color + ' ' + fmtSeekPct(segments[k][0], dur), color + ' ' + fmtSeekPct(segments[k][1], dur));
            if (k < segments.length - 1) {
                parts.push('transparent ' + fmtSeekPct(segments[k][1], dur), 'transparent ' + fmtSeekPct(segments[k + 1][0], dur));
            }
        }
        if (segments[segments.length - 1][1] < dur) {
            parts.push('transparent ' + fmtSeekPct(segments[segments.length - 1][1], dur), 'transparent 100%');
        }
        var bg = 'linear-gradient(to right, ' + parts.join(', ') + ')';
        if (buf._wtBufBg !== bg) {
            buf.style.backgroundImage = bg;
            buf._wtBufBg = bg;
        }
    }

    /** 更新进度条已播放层宽度（拖动时传入目标百分比预览）。 */
    function setSeekPlayedPct(pctVal) {
        var played = el('wtSeekPlayed');
        if (!played) return;
        if (!isFinite(pctVal)) pctVal = 0;
        pctVal = Math.max(0, Math.min(100, pctVal));
        var val = String(Math.round(pctVal * 100) / 100);
        if (played._wtPct !== val) {
            played.style.width = val + '%';
            played._wtPct = val;
        }
    }

    function updateTimeUi() {
        var v = el('wtVideo');
        var timeEl = el('wtTime');
        var seek = el('wtSeek');
        if (!v || !timeEl) return;
        var dur = (isFinite(v.duration) && v.duration > 0) ? v.duration : (WT.media && WT.media.duration || 0);
        var cur = v.currentTime || 0;
        timeEl.textContent = fmtTime(cur) + ' / ' + fmtTime(dur);
        if (seek && !WT.dragging) {
            var max = dur > 0 ? 1000 : 0;
            seek.disabled = !WT.state || !WT.state.video || waitStateActive(WT.state);
            if (max > 0) seek.value = String(Math.max(0, Math.min(1000, Math.round(cur / dur * 1000))));
        }
        setSeekPlayedPct(WT.dragging && seek ? Number(seek.value) / 10 : (dur > 0 ? cur / dur * 100 : 0));
        updateBufferedUi();
        updateWaitUi();
        updateDriftHint();
    }

    function startSyncTimer() {
        stopSyncTimer();
        WT.tickTimer = setInterval(function () {
            if (!WT.roomId) return;
            updateTimeUi();
            refreshPreloads();
            maybeReportReady();
            pumpPendingOps();
            maybeStartScheduledWait();
            if (WT.dragging || WT.pendingGesture) return;
            if (!WT.state || WT.state.paused || !WT.media) return;
            syncPlayer(false);
            checkEndStall();
        }, TICK_MS);
    }
    function stopSyncTimer() {
        if (WT.tickTimer) { clearInterval(WT.tickTimer); WT.tickTimer = null; }
    }
    function stopSyncTimers() {
        stopSyncTimer();
        if (WT.pingTimer) { clearInterval(WT.pingTimer); WT.pingTimer = null; }
    }
    function startPingTimer() {
        if (WT.pingTimer) clearInterval(WT.pingTimer);
        WT.pingTimer = setInterval(function () {
            if (!WT.roomId) return;
            measureOffset();
        }, PING_MS);
    }

    async function measureOffset() {
        if (!WT.roomId || WT.pingBusy) return;
        // 后台标签页的计时器/回调会被节流，RTT 与中点偏移会失真；后台不采样，沿用前台已有偏移。
        if (typeof document !== 'undefined' && document.hidden) return;
        var roomId = WT.roomId;
        var epoch = WT.clockEpoch;
        WT.pingBusy = true;
        try {
            var startedAt = Date.now();
            // 即使本次 /time 请求失败/超时，也先淘汰过期样本并重算偏移，不能无限沿用旧网络的样本。
            var existing = WT.offsetSamples.filter(function (s) {
                return s && isFinite(s.at) && startedAt - s.at <= CLOCK_SAMPLE_MAX_AGE_MS;
            });
            if (existing.length !== WT.offsetSamples.length) WT.offsetSamples = existing;
            if (existing.length) {
                var bestExisting = existing.slice().sort(function (a, b) { return a.rtt - b.rtt; })[0];
                if (bestExisting) WT.offset = bestExisting.offset;
            } else {
                WT.offset = 0;
            }
            var t0 = startedAt;
            var r = await wtGet('/api/watch/time?_=' + t0);
            var t2 = Date.now();
            if (WT.roomId !== roomId || WT.clockEpoch !== epoch) return;
            if (typeof document !== 'undefined' && document.hidden) return;
            if (!r || !r.ok || typeof r.time !== 'number') return;
            var t1 = r.time;
            var rtt = t2 - t0;
            var offset = t1 - (t0 + t2) / 2;
            // 时钟样本会过期：只保留最近 2 分钟内的最多 8 个样本，选 RTT 最小的估计值；
            // 切房/重连时 enterRoom/onerror 会清空样本，避免拿旧网络环境的偏移继续校准。
            var samples = WT.offsetSamples.filter(function (s) {
                return s && isFinite(s.at) && t2 - s.at <= CLOCK_SAMPLE_MAX_AGE_MS;
            });
            samples.push({ rtt: rtt, offset: offset, at: t2 });
            if (samples.length > CLOCK_SAMPLE_MAX) samples = samples.slice(samples.length - CLOCK_SAMPLE_MAX);
            WT.offsetSamples = samples;
            var best = samples.slice().sort(function (a, b) { return a.rtt - b.rtt; })[0];
            if (best) WT.offset = best.offset;
            var skew = el('wtSkew');
            if (skew) skew.textContent = Math.round(WT.offset) + ' ms';
            updateRoomUi();
        } finally {
            if (WT.clockEpoch === epoch) WT.pingBusy = false;
        }
    }

    // ---------------- 搜索视频（源列表由后端 watch-search-sources.js 提供） ----------------

    async function loadSearchSources(force) {
        if (WT.searchSourcesLoaded && !force) return WT.searchSources;
        var r = await wtGet('/api/watch/search/sources');
        if (r && r.ok && Array.isArray(r.sources)) {
            WT.searchSources = r.sources.filter(function (s) {
                return s && typeof s.id === 'string' && s.id;
            }).map(function (s) {
                return { id: String(s.id), name: String(s.name || s.id) };
            });
        }
        WT.searchSourcesLoaded = true;
        if (!WT.searchSources.length) {
            WT.searchSourceId = '';
            if (empty) empty.textContent = '暂无可用搜索源。';
            return WT.searchSources;
        }
        if (empty) empty.textContent = '输入片名，选择上方搜索源搜索影视内容。';
        if (!WT.searchSourceId || !WT.searchSources.some(function (s) { return s.id === WT.searchSourceId; })) {
            WT.searchSourceId = WT.searchSources[0].id;
        }
        if (WT.searchExpanded[WT.searchSourceId] === undefined) WT.searchExpanded[WT.searchSourceId] = true;
        return WT.searchSources;
    }

    /** 右侧栏两个页面（「📺 一起看」/「🔍 搜索」）共用同一栏，通过标题栏按钮切换。 */
    function applySearchPageUi() {
        var showSearch = !!WT.searchOpen;
        var watchPage = el('wtWatchPage');
        var searchPage = el('wtSearchPage');
        if (watchPage) watchPage.hidden = showSearch;
        if (searchPage) searchPage.hidden = !showSearch;
        var tabWatch = el('wtTabWatch');
        var tabSearch = el('wtTabSearch');
        if (tabWatch) {
            tabWatch.classList.toggle('wt-on', !showSearch);
            tabWatch.setAttribute('aria-selected', !showSearch ? 'true' : 'false');
        }
        if (tabSearch) {
            tabSearch.classList.toggle('wt-on', showSearch);
            tabSearch.setAttribute('aria-selected', showSearch ? 'true' : 'false');
        }
    }

    function setSearchPanelOpen(open) {
        WT.searchOpen = !!open;
        applySearchPageUi();
        var empty = el('wtSearchEmpty');
        if (WT.searchOpen) {
            loadSearchSources().then(function () {
                renderSearchSources();
            });
            var inp = el('wtSearchInput');
            if (inp) {
                try { inp.focus(); } catch (e) { /* 忽略 */ }
            }
        } else if (empty) {
            empty.hidden = true;
        }
    }

    function ensureSearchSourceState() {
        if (!WT.searchSources.length) return;
        if (!WT.searchSourceId || !WT.searchSources.some(function (s) { return s.id === WT.searchSourceId; })) {
            WT.searchSourceId = WT.searchSources[0].id;
        }
    }

    function renderSearchSources() {
        var host = el('wtSearchSources');
        var empty = el('wtSearchEmpty');
        if (!host) return;
        WT.searchAddButtons = [];
        ensureSearchSourceState();
        if (empty) empty.hidden = WT.searchSources.length > 0;
        var currentSrc = WT.searchSources.find(function (s) { return s.id === WT.searchSourceId; });
        var searchInput = el('wtSearchInput');
        if (searchInput && currentSrc) {
            searchInput.placeholder = '在 ' + currentSrc.name + ' 中搜索，回车确认';
        }
        host.textContent = '';
        WT.searchSources.forEach(function (src) {
            var expanded = WT.searchExpanded[src.id] === true;
            var block = document.createElement('div');
            block.className = 'wt-search-source' + (expanded ? ' wt-open' : '');
            block.setAttribute('data-source', src.id);

            var head = document.createElement('button');
            head.type = 'button';
            head.className = 'wt-search-source-head';
            head.setAttribute('aria-expanded', expanded ? 'true' : 'false');
            head.title = expanded ? '收起该搜索源' : '展开该搜索源';
            var arrow = document.createElement('span');
            arrow.className = 'wt-search-source-arrow';
            arrow.textContent = expanded ? '▾' : '▸';
            var name = document.createElement('span');
            name.className = 'wt-search-source-name';
            name.textContent = src.name;
            head.appendChild(arrow);
            head.appendChild(name);
            if (src.id === WT.searchSourceId) {
                var activeTag = document.createElement('span');
                activeTag.className = 'wt-search-source-active';
                activeTag.textContent = '当前';
                head.appendChild(activeTag);
            }
            head.addEventListener('click', function () {
                WT.searchSourceId = src.id;
                WT.searchExpanded[src.id] = !(WT.searchExpanded[src.id] === true);
                renderSearchSources();
            });
            block.appendChild(head);

            var body = document.createElement('div');
            body.className = 'wt-search-source-body';
            body.hidden = !expanded;
            if (expanded) renderSearchSourceBody(body, src);
            block.appendChild(body);
            host.appendChild(block);
        });
    }

    function makeSearchHint(text) {
        var d = document.createElement('div');
        d.className = 'wt-search-hint';
        d.textContent = text;
        return d;
    }

    function applySearchAddButtonUi(btn) {
        if (!btn) return;
        var allowed = canAddToPlaylist();
        btn.hidden = !allowed;
        btn.disabled = !allowed || !!WT.playlistBusy;
        if (btn.classList && btn.classList.contains('wt-search-add-ep')) {
            btn.title = allowed ? '把这一集追加到播放列表末尾' : '房主未允许观众添加视频到播放列表';
        } else {
            btn.title = !allowed
                ? '房主未允许观众添加视频到播放列表'
                : (WT.isHost ? '把该视频追加到播放列表末尾' : '房主已允许观众添加：追加到播放列表末尾');
        }
    }

    function updateSearchAddButtons() {
        var arr = Array.isArray(WT.searchAddButtons) ? WT.searchAddButtons : [];
        for (var i = 0; i < arr.length; i++) applySearchAddButtonUi(arr[i]);
    }

    function registerSearchAddButton(btn, item, opts) {
        if (!btn) return btn;
        btn.addEventListener('click', function (ev) {
            if (ev && ev.preventDefault) ev.preventDefault();
            if (ev && ev.stopPropagation) ev.stopPropagation();
            if (!canAddToPlaylist()) { wtNotify('房主尚未允许观众添加视频到播放列表', 3000); return; }
            addSearchItemToPlaylist(item, opts || null);
        });
        WT.searchAddButtons.push(btn);
        applySearchAddButtonUi(btn);
        return btn;
    }

    function renderSearchSourceBody(body, src) {
        body.textContent = '';
        var detail = WT.searchDetail[src.id];
        if (detail) {
            renderSearchDetail(body, src, detail);
            return;
        }
        var st = WT.searchResults[src.id];
        if (!st) {
            body.appendChild(makeSearchHint('输入关键词后点「搜索」，这里会显示标题和封面。'));
            return;
        }
        if (st.loading) {
            body.appendChild(makeSearchHint('搜索中…'));
            return;
        }
        if (st.error) {
            var err = makeSearchHint(st.error);
            err.classList.add('wt-bad');
            body.appendChild(err);
            return;
        }
        if (!st.items.length) {
            body.appendChild(makeSearchHint('没有找到影视结果，可尝试更完整的片名或别名。'));
            return;
        }
        var grid = document.createElement('div');
        grid.className = 'wt-search-grid';
        for (var i = 0; i < st.items.length; i++) {
            grid.appendChild(buildSearchCard(st.items[i]));
        }
        body.appendChild(grid);
        if (st.hasMore) {
            var more = document.createElement('button');
            more.type = 'button';
            more.className = 'wt-search-more';
            more.textContent = '加载更多';
            more.addEventListener('click', function () { runWatchSearch(false); });
            body.appendChild(more);
        }
    }

    function buildSearchCard(item) {
        var wrap = document.createElement('div');
        wrap.className = 'wt-search-card-wrap';
        var card = document.createElement('button');
        card.type = 'button';
        card.className = 'wt-search-card';
        card.title = item.title || '';

        var poster = document.createElement('div');
        poster.className = 'wt-search-poster';
        if (item.cover) {
            var img = document.createElement('img');
            img.loading = 'lazy';
            img.referrerPolicy = 'no-referrer';
            img.alt = '';
            img.src = item.cover;
            img.addEventListener('error', function () { img.remove(); poster.textContent = '🎬'; });
            poster.appendChild(img);
        } else {
            poster.textContent = '🎬';
        }
        card.appendChild(poster);

        var info = document.createElement('div');
        info.className = 'wt-search-card-info';
        var title = document.createElement('div');
        title.className = 'wt-search-card-title';
        title.textContent = item.title || '未命名视频';
        info.appendChild(title);

        var subParts = [];
        if (item.remarks) subParts.push(item.remarks);
        else if (item.author) subParts.push(item.author);
        if (item.typeName) subParts.push(item.typeName);
        if (item.lines && item.lines.length) {
            var count = 0;
            for (var k = 0; k < item.lines.length; k++) count += (item.lines[k].episodes || []).length;
            if (count) subParts.push(count + ' 集');
        }
        var sub = document.createElement('div');
        sub.className = 'wt-search-card-sub';
        sub.textContent = subParts.join(' · ');
        info.appendChild(sub);
        card.appendChild(info);

        card.addEventListener('click', function () {
            if (item.lines && item.lines.length) {
                WT.searchDetail[item.source] = item;
                renderSearchSources();
            } else {
                playSearchItem(item, null);
            }
        });
        wrap.appendChild(card);
        // 剧集/番剧卡片先进入选集页，不直接提供整部添加；单集在详情页逐集添加。
        if (!(item.lines && item.lines.length) && item.url) {
            var addBtn = document.createElement('button');
            addBtn.type = 'button';
            addBtn.className = 'wt-search-add';
            addBtn.textContent = '＋ 点播';
            registerSearchAddButton(addBtn, item, null);
            wrap.appendChild(addBtn);
        }
        return wrap;
    }

    function renderSearchDetail(body, src, item) {
        var back = document.createElement('button');
        back.type = 'button';
        back.className = 'wt-search-back';
        back.textContent = '‹ 返回搜索结果';
        back.addEventListener('click', function () {
            delete WT.searchDetail[src.id];
            renderSearchSources();
        });
        body.appendChild(back);

        var head = document.createElement('div');
        head.className = 'wt-search-detail-head';
        if (item.cover) {
            var img = document.createElement('img');
            img.className = 'wt-search-detail-cover';
            img.loading = 'lazy';
            img.referrerPolicy = 'no-referrer';
            img.alt = '';
            img.src = item.cover;
            head.appendChild(img);
        }
        var meta = document.createElement('div');
        meta.className = 'wt-search-detail-meta';
        var title = document.createElement('div');
        title.className = 'wt-search-detail-title';
        title.textContent = item.title || '未命名视频';
        meta.appendChild(title);
        var sub = document.createElement('div');
        sub.className = 'wt-search-detail-sub';
        sub.textContent = [item.remarks, item.typeName].filter(Boolean).join(' · ');
        meta.appendChild(sub);
        head.appendChild(meta);
        body.appendChild(head);

        if (!item.lines || !item.lines.length) {
            body.appendChild(makeSearchHint('该结果没有可播放地址。'));
            return;
        }
        for (var i = 0; i < item.lines.length; i++) {
            var line = item.lines[i] || {};
            var lineBox = document.createElement('div');
            lineBox.className = 'wt-search-line';
            var lineTitle = document.createElement('div');
            lineTitle.className = 'wt-search-line-title';
            lineTitle.textContent = '线路 ' + (i + 1) + ' · ' + (line.name || '');
            lineBox.appendChild(lineTitle);
            var eps = document.createElement('div');
            eps.className = 'wt-search-eps';
            var list = Array.isArray(line.episodes) ? line.episodes : [];
            for (var j = 0; j < list.length; j++) {
                (function (ep) {
                    var epWrap = document.createElement('span');
                    epWrap.className = 'wt-search-ep-wrap';
                    var b = document.createElement('button');
                    b.type = 'button';
                    b.className = 'wt-search-ep';
                    b.textContent = ep.name || ('第 ' + (j + 1) + ' 集');
                    b.title = b.textContent;
                    b.addEventListener('click', function () {
                        var name = item.title || '';
                        if (ep.name && ep.name !== '正片') name += ' · ' + ep.name;
                        playSearchItem(item, { url: ep.url, title: name });
                    });
                    epWrap.appendChild(b);
                    if (ep.url) {
                        var addEpBtn = document.createElement('button');
                        addEpBtn.type = 'button';
                        addEpBtn.className = 'wt-search-ep wt-search-add-ep';
                        addEpBtn.textContent = '＋';
                        var addName = item.title || '';
                        if (ep.name && ep.name !== '正片') addName += ' · ' + ep.name;
                        registerSearchAddButton(addEpBtn, item, { url: ep.url, title: addName });
                        epWrap.appendChild(addEpBtn);
                    }
                    eps.appendChild(epWrap);
                })(list[j]);
            }
            lineBox.appendChild(eps);
            body.appendChild(lineBox);
        }
    }

    async function runWatchSearch(reset) {
        var inp = el('wtSearchInput');
        if (!inp) return;
        var q = inp.value.trim();
        if (!q) { wtNotify('请输入搜索关键词'); return; }
        if (WT.searchBusy) return;
        await loadSearchSources();
        ensureSearchSourceState();
        var sourceId = WT.searchSourceId;
        if (!sourceId) { wtNotify('没有可用的搜索源'); return; }
        var prev = WT.searchResults[sourceId];
        var page = (reset === true || !prev) ? 1 : (Number(prev.page) || 1) + 1;
        var baseItems = (page > 1 && prev && Array.isArray(prev.items)) ? prev.items.slice() : [];
        WT.searchBusy = true;
        WT.searchExpanded[sourceId] = true;
        WT.searchDetail[sourceId] = null;
        delete WT.searchDetail[sourceId];
        WT.searchResults[sourceId] = {
            items: baseItems,
            page: page,
            hasMore: false,
            total: prev ? prev.total : 0,
            loading: true,
            error: ''
        };
        renderSearchSources();
        try {
            var r = await wtGet('/api/watch/search?source=' + encodeURIComponent(sourceId) +
                '&q=' + encodeURIComponent(q) + '&page=' + encodeURIComponent(String(page)));
            if (!r || !r.ok) {
                WT.searchResults[sourceId] = {
                    items: baseItems,
                    page: page,
                    hasMore: false,
                    total: prev ? prev.total : 0,
                    loading: false,
                    error: '搜索失败：' + ((r && r.error) || '未知错误')
                };
            } else {
                var items = Array.isArray(r.items) ? r.items : [];
                // 各时长档/各页独立请求，翻页时同一稿件可能再次出现，合并时按 id 去重，避免重复卡片。
                var seenIds = new Set();
                var merged = [];
                var rawList = page > 1 ? baseItems.concat(items) : items;
                for (var mi = 0; mi < rawList.length; mi++) {
                    var hitItem = rawList[mi];
                    if (!hitItem) continue;
                    var dedupeKey = String(hitItem.id || hitItem.url || '');
                    if (dedupeKey) {
                        if (seenIds.has(dedupeKey)) continue;
                        seenIds.add(dedupeKey);
                    }
                    merged.push(hitItem);
                }
                WT.searchResults[sourceId] = {
                    items: merged,
                    page: Number(r.page) || page,
                    hasMore: !!r.hasMore,
                    total: Number(r.total) || merged.length,
                    loading: false,
                    error: ''
                };
            }
        } catch (e) {
            WT.searchResults[sourceId] = {
                items: baseItems,
                page: page,
                hasMore: false,
                total: prev ? prev.total : 0,
                loading: false,
                error: '搜索失败：' + (e && e.message ? e.message : String(e))
            };
        } finally {
            WT.searchBusy = false;
            renderSearchSources();
        }
    }

    async function ensureWatchRoomForSearchPlay() {
        if (WT.roomId) return true;
        var ctx = readDrrrContext();
        if (!ctx.ready || !ctx.inRoom || !ctx.roomId) {
            wtNotify('请先让当前账号进入 DRRR 房间，再使用搜索结果', 3200);
            return false;
        }
        if (!WT.modalOpen) {
            try { await openModal(false); } catch (e) { /* 忽略 */ }
        }
        for (var i = 0; i < 60 && !WT.roomId; i++) {
            await new Promise(function (resolve) { setTimeout(resolve, 100); });
        }
        if (!WT.roomId) wtNotify('一起看房间还在连接，请稍后再点一次搜索结果', 3200);
        return !!WT.roomId;
    }

    async function resolveSearchItemVideo(item, opts) {
        opts = opts || {};
        var playUrl = String(opts.url || item.url || '').trim();
        if (!playUrl) { wtNotify('该结果没有可播放地址'); return null; }
        var title = String(opts.title || item.title || '').trim();
        var r = await wtPost('/api/watch/search/parse', {
            source: item.source,
            url: playUrl,
            title: title
        });
        if (!r || !r.ok) {
            wtNotify('解析播放地址失败：' + ((r && r.error) || '未知错误'), 4200);
            return null;
        }
        var video = null;
        if (r.kind === 'url' && r.url) {
            video = {
                kind: 'url',
                url: r.url,
                title: r.title || title || '在线视频',
                duration: Number(item.duration) || 0
            };
        }
        if (!video) { wtNotify('未识别到可播放的视频链接'); return null; }
        return video;
    }

    async function addSearchItemToPlaylist(item, opts) {
        if (!item) return false;
        opts = opts || {};
        if (!(await ensureWatchRoomForSearchPlay())) return false;
        if (!canAddToPlaylist()) { wtNotify('房主尚未允许观众添加视频到播放列表', 3000); return false; }
        if (WT.playlistBusy) return false;
        var roomId = WT.roomId;
        WT.playlistBusy = true;
        updateControlsEnabled();
        try {
            var video = await resolveSearchItemVideo(item, opts);
            if (!video) return false;
            if (WT.roomId !== roomId || !canAddToPlaylist()) {
                wtNotify('播放列表添加权限或房间已变化，未添加', 3400);
                return false;
            }
            var ok = await appendPlaylistVideo(video);
            if (ok) wtNotify('已加入播放列表末尾：' + playlistTitleText(video), 2800);
            return ok;
        } finally {
            WT.playlistBusy = false;
            updateControlsEnabled();
        }
    }

    async function playSearchItem(item, opts) {
        if (!item) return;
        opts = opts || {};
        if (!(await ensureWatchRoomForSearchPlay())) return;
        if (!canControl()) { wtNotify('当前房间只有房主可以换片'); return; }
        if (WT.searchPlayBusy) return;
        var playUrl = String(opts.url || item.url || '').trim();
        if (!playUrl) { wtNotify('该结果没有可播放地址'); return; }
        var title = String(opts.title || item.title || '').trim();
        WT.searchPlayBusy = true;
        try {
            var video = await resolveSearchItemVideo(item, {
                url: playUrl,
                title: title,
                renderQuality: true
            });
            if (!video) return;
            var ok = await submitNewVideo(video);
            if (ok) {
                WT.searchPlayKey = mediaSourceKey(video);
                updateControlsEnabled();
                var inp = el('wtSourceInput');
                if (inp) {
                    inp.value = playUrl;
                    inp.dataset.dirty = '';
                }
                // 播放成功后切回「一起看」页，右侧栏展示控制/播放列表；搜索页结果保留，可随时切回。
                setSearchPanelOpen(false);
                wtNotify('已切换视频：' + (video.title || title));
            }
        } finally {
            WT.searchPlayBusy = false;
        }
    }

    // ---------------- 房主换片 ----------------

    async function loadSourceFromInput() {
        var inp = el('wtSourceInput');
        var btn = el('wtLoadSource');
        if (!inp) return;
        var raw = inp.value.trim();
        if (!raw) { wtNotify('请先粘贴视频链接或 BV 号'); return; }
        if (!WT.roomId) { wtNotify('请先创建或加入房间'); return; }
        if (!canControl()) { wtNotify('当前房间只有房主可以换片'); return; }
        if (raw.length > 2048) { wtNotify('链接过长'); return; }
        if (btn) { btn.disabled = true; btn.dataset.busy = '1'; btn.textContent = '解析中…'; }
        try {
            var video = await parseSourceInput(raw, { renderQuality: true });
            if (!video) return;
            var ok = await submitNewVideo(video);
            if (ok) {
                WT.searchPlayKey = '';
                updateControlsEnabled();
                inp.dataset.dirty = '';
                wtNotify(video.kind === 'bilibili' ? '已切换视频（B 站）：' + video.title : '已切换视频：' + video.title);
            }
        } finally {
            if (btn) { btn.disabled = false; btn.dataset.busy = ''; btn.textContent = '播放此链接'; }
            updateControlsEnabled();
        }
    }

    async function reloadBilibili() {
        if (!WT.state || !WT.state.video || WT.state.video.kind !== 'bilibili') { wtNotify('当前不是 B 站视频'); return; }
        WT.resolveCache.delete(qualityPrefKey(WT.state.video.bvid, WT.state.video.cid));
        await loadVideoFromState(WT.state.video, true);
        if (WT.state && (!WT.state.paused || WT.pendingHardAlign)) syncPlayer(WT.pendingHardAlign === true);
        wtNotify('已重新解析 B 站播放地址');
    }

    // ---------------- 房主拖动进度条：本地 rAF 预览 + 松手乐观生效/单次广播 ----------------

    function applyScrubPreview() {
        WT.scrubRaf = 0;
        if (!WT.dragging) return;
        var v = el('wtVideo'), a = el('wtAudio');
        if (!v) return;
        // 同时 seek 视频与 B 站独立音轨；弹幕/画面都由 video.currentTime 驱动，随预览时间即时变化。
        seekBoth(v, a, WT.scrubTarget);
    }

    function scheduleScrubPreview(pos) {
        WT.scrubTarget = pos;
        if (typeof requestAnimationFrame === 'function') {
            if (!WT.scrubRaf) WT.scrubRaf = requestAnimationFrame(applyScrubPreview);
        } else {
            applyScrubPreview();
        }
    }

    function cancelScrubPreview() {
        if (WT.scrubRaf && typeof cancelAnimationFrame === 'function') {
            try { cancelAnimationFrame(WT.scrubRaf); } catch (e) { /* 忽略 */ }
        }
        WT.scrubRaf = 0;
    }

    /** 观看者做本地播放操作（拖进度条/暂停播放）时，自动同步切换为手动，避免被房主下一次事件拉回。 */
    function leaveAutoSyncForLocalAction() {
        if (WT.isHost || WT.autoSync === false) return;
        setAutoSync(false, { apply: false });
        wtNotify('已切换为手动同步，本机操作只影响自己', 2800);
    }

    /** 非可控观看者的本机播放/暂停：只改本地 WT.state 时间线，不提交房间状态。 */
    function toggleLocalPlayback() {
        var v = el('wtVideo'), a = el('wtAudio');
        if (!WT.state || !WT.state.video || !WT.media || !v) return;
        if (waitStateActive(WT.state)) return;
        if (WT.endedRejectedKey && WT.endedRejectedKey === WT.media.key) {
            var rejectedKey = WT.endedRejectedKey;
            clearEndedRejected();
            resetEndedMediaForRetry(rejectedKey);
        }
        var ended = !!(v.ended || (WT.endedKey && WT.endedKey === WT.media.key));
        var shouldPlay = ended || v.paused || !!WT.state.paused;
        WT.endedKey = ''; WT.endedVersion = 0; WT.pendingGesture = false;
        if (shouldPlay) {
            var pos = ended ? 0 : (Number(v.currentTime) || 0);
            if (ended) {
                try { v.currentTime = 0; } catch (e) { /* 忽略 */ }
                try { if (a && a.src) a.currentTime = 0; } catch (e) { /* 忽略 */ }
            }
            WT.state = Object.assign({}, WT.state, { paused: false, ended: false, position: pos, serverTime: serverNow() });
            syncPlayer(false);
        } else {
            var t = Number(v.currentTime) || 0;
            WT.state = Object.assign({}, WT.state, { paused: true, ended: false, position: t, serverTime: serverNow() });
            try { v.pause(); } catch (e) { /* 忽略 */ }
            try { if (a) a.pause(); } catch (e) { /* 忽略 */ }
            setOverlay('');
            setStage('已暂停');
        }
        updatePlayButtonLabel();
        updateControlsEnabled();
        refreshPreloads();
        updateTimeUi();
    }

    /** 可控成员播放/暂停：先本地乐观更新 UI 与播放器，再提交状态；结果未知时保留待办并自动重试。 */
    function optimisticHostTogglePlayback() {
        if (!WT.state || !WT.state.video) return false;
        if (waitStateActive(WT.state)) return false;
        var targetPaused = !WT.state.paused;
        var pos = currentLocalTime();
        clearPendingStart('manual-control');
        clearPlaybackOp('superseded');
        var prevState = Object.assign({}, WT.state);
        var optimistic = Object.assign({}, WT.state, {
            paused: targetPaused, position: pos, ended: false, serverTime: serverNow()
        });
        WT.state = optimistic;
        if (!targetPaused) { WT.endedKey = ''; WT.endedVersion = 0; }
        WT.pendingGesture = false;
        WT.pendingHardAlign = false;
        syncPlayer(false);
        updatePlayButtonLabel();
        updateControlsEnabled();
        updateTimeUi();
        enqueuePlaybackOp({ paused: targetPaused, position: pos }, prevState);
        pumpPlaybackOp();
        return true;
    }

    // ---------------- 界面事件绑定 ----------------

    function bindUi() {
        var closeX = el('wtCloseX');
        if (closeX) {
            closeX.addEventListener('click', closeModal);
            closeX.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); closeModal(); } });
        }
        var membersToggle = el('wtMembersToggle');
        if (membersToggle) membersToggle.onclick = function () {
            WT.membersOpen = !WT.membersOpen;
            renderMembersPanel(true);
        };
        var urlInput = el('wtSyncUrl');
        if (urlInput) urlInput.addEventListener('input', function () { urlInput.dataset.dirty = '1'; });
        var tokenInput = el('wtAccessToken');
        if (tokenInput) tokenInput.addEventListener('input', function () { tokenInput.dataset.dirty = '1'; });
        var clearTokenBtn = el('wtClearToken');
        if (clearTokenBtn) clearTokenBtn.onclick = async function () {
            if (WT.config.locked === true) { wtNotify('同步服务已由客户端内置配置锁定，不可在面板修改', 3000); return; }
            clearTokenBtn.disabled = true;
            try {
                var r = await wtPost('/api/watch/connect', { clearAccessToken: true });
                if (!r || !r.ok) { wtNotify('清除访问令牌失败：' + ((r && r.error) || '未知错误'), 3200); return; }
                if (r.config) WT.config = Object.assign({}, r.config, { enabled: true });
                if (tokenInput) { tokenInput.value = ''; tokenInput.dataset.dirty = ''; }
                updateTokenUi();
                wtNotify('已清除访问令牌', 2200);
                await wtSyncDrrrBinding(true);
            } finally {
                clearTokenBtn.disabled = false;
            }
        };
        var saveBtn = el('wtSaveConfig');
        if (saveBtn) saveBtn.onclick = async function () {
            if (await wtSaveConfig(false)) { await wtSyncDrrrBinding(true); }
        };
        var testBtn = el('wtTestConfig');
        if (testBtn) testBtn.onclick = async function () {
            if (!(await wtSaveConfig(true))) return;
            var ok = await wtCheckHealth(true);
            wtNotify(ok ? '同步服务可用' : '同步服务不可用');
            if (ok) await wtSyncDrrrBinding(true);
        };

        // 房间栏
        if (el('wtSwitchRoom')) el('wtSwitchRoom').onclick = async function () {
            var active = readDrrrContext();
            var lock = watchLockRead();
            if (!active.ready || !active.inRoom || !active.roomId || !lock || active.roomId === lock.drrrRoomId) {
                wtNotify('当前账号不在其他 DRRR 房间');
                return;
            }
            var ok = await wtConfirm(
                '解除房间锁定并切换到当前 DRRR 房间【' + (active.roomName || active.roomId) + '】的一起看？\n当前房间的播放将停止。',
                { title: '切换一起看房间？', okText: '解除并切换', cancelText: '保持当前' }
            );
            if (!ok) return;
            var again = readDrrrContext();
            if (!again.ready || !again.inRoom || !again.roomId || again.roomId === lock.drrrRoomId) return;
            await wtSwitchLockToRoom({ roomId: again.roomId, roomName: again.roomName, name: again.name }, '已切换到当前 DRRR 房间的一起看');
        };
        if (el('wtPickToggle')) el('wtPickToggle').onclick = function () {
            var box = el('wtPickBox');
            setPickOpen(!(box && !box.hidden));
        };
        if (el('wtPickToggleSide')) el('wtPickToggleSide').onclick = function () {
            var box = el('wtPickBox');
            setPickOpen(!(box && !box.hidden));
        };
        if (el('wtSideCollapse')) el('wtSideCollapse').onclick = function () {
            if (WT.detached === true && WT.sideOpen === false) setSideOpen(true);
            else setSideOpen(false);
        };
        if (el('wtSideExpand')) el('wtSideExpand').onclick = function () { setSideOpen(true); };
        var allowEveryoneCb = el('wtAllowEveryone');
        if (allowEveryoneCb) allowEveryoneCb.addEventListener('change', async function () {
            if (!WT.isHost) {
                allowEveryoneCb.checked = false;
                updatePolicyUi();
                wtNotify('只有房主可以设置是否向观众开放控制权限', 3000);
                return;
            }
            if (WT.policyBusy) return;
            var nextPolicy = allowEveryoneCb.checked ? 'everyone' : 'host';
            WT.policyBusy = true;
            WT.pendingPolicy = nextPolicy;
            updatePolicyUi();
            try {
                var ok = await submitState({ controlPolicy: nextPolicy });
                if (ok) wtNotify(nextPolicy === 'everyone' ? '已向所有观众开放控制权限' : '已收回观众控制权限，仅房主可控制播放', 2800);
            } finally {
                WT.policyBusy = false;
                WT.pendingPolicy = '';
                updatePolicyUi();
            }
        });
        var allowViewerPlaylistAddCb = el('wtAllowViewerPlaylistAdd');
        if (allowViewerPlaylistAddCb) allowViewerPlaylistAddCb.addEventListener('change', async function () {
            if (!WT.isHost) {
                allowViewerPlaylistAddCb.checked = roomAllowViewerPlaylistAdd();
                updatePolicyUi();
                wtNotify('只有房主可以设置是否允许观众添加视频到播放列表', 3000);
                return;
            }
            if (!viewerPlaylistAddSupported()) {
                allowViewerPlaylistAddCb.checked = roomAllowViewerPlaylistAdd();
                updatePolicyUi();
                wtNotify('同步服务版本较旧，暂不支持观众添加视频到播放列表', 3600);
                return;
            }
            if (WT.playlistPermBusy) return;
            var nextAllow = !!allowViewerPlaylistAddCb.checked;
            if (nextAllow === roomAllowViewerPlaylistAdd()) { updatePolicyUi(); return; }
            WT.playlistPermBusy = true;
            WT.pendingViewerAdd = nextAllow;
            updatePolicyUi();
            try {
                var ok = await submitState({ allowViewerPlaylistAdd: nextAllow });
                if (ok) {
                    wtNotify(nextAllow
                        ? '已允许观众添加视频：新视频会依次追加到播放列表末尾，排序仍仅房主可改动'
                        : '已关闭观众添加视频，只有房主可加入播放列表', 3200);
                }
            } finally {
                WT.playlistPermBusy = false;
                WT.pendingViewerAdd = null;
                updatePolicyUi();
                updateControlsEnabled();
            }
        });
        if (el('wtPlaylistCollapse')) el('wtPlaylistCollapse').onclick = function () { setPlaylistOpen(!WT.playlistOpen); };
        if (el('wtFavCollapse')) el('wtFavCollapse').onclick = function () { setFavOpen(!WT.favOpen); };
        if (el('wtFavCurrent')) el('wtFavCurrent').onclick = function () { collectCurrentFavorite(); };
        if (el('wtFavLink')) el('wtFavLink').onclick = function () { addLinkFavorite(); };
        if (el('wtResync')) el('wtResync').onclick = function () { forceSyncToHost(); };
        var autoSyncCb = el('wtAutoSync');
        if (autoSyncCb) autoSyncCb.addEventListener('change', function () {
            if (WT.isHost) { autoSyncCb.checked = true; return; }
            setAutoSync(!!autoSyncCb.checked, { apply: true });
        });
        var waitReadyCb = el('wtWaitReady');
        if (waitReadyCb) waitReadyCb.addEventListener('change', function () {
            if (!canControl()) {
                waitReadyCb.checked = !waitReadyCb.checked;
                updateWaitUi();
                wtNotify('只有可控制播放的成员可以设置等待开播', 3000);
                return;
            }
            setWaitForReady(!!waitReadyCb.checked);
        });
        if (el('wtWaitForce')) el('wtWaitForce').onclick = function () { forceWaitStart(); };
        if (el('wtOverlay')) el('wtOverlay').onclick = function () {
            if (typeof WT.overlayTapGuard === 'function' && WT.overlayTapGuard()) return;
            userGesture();
        };
        if (el('wtPlayBtn')) el('wtPlayBtn').onclick = async function () {
            if (!WT.state || !WT.state.video) return;
            if (waitStateActive(WT.state)) {
                wtNotify('等待开播中：请等待倒计时结束，或由可控制成员点「立即开始」', 2800);
                return;
            }
            if (WT.endedRejectedKey && WT.media && WT.endedRejectedKey === WT.media.key) {
                var rejectedKey = WT.endedRejectedKey;
                clearEndedRejected();
                resetEndedMediaForRetry(rejectedKey);
                if (!WT.state.paused) { userGesture(); return; }
                // 房间处于暂停态时收起异常提示，继续走正常播放/暂停逻辑。
                if (!canControl()) { toggleLocalPlayback(); return; }
            }
            if (!canControl()) {
                var vv = el('wtVideo');
                // 自动同步且正在跟随播放时若仅被浏览器自动播放策略拦住：只尝试解锁播放，不退出自动同步。
                if (WT.autoSync && !WT.isHost && WT.state && !WT.state.paused && vv && vv.paused && !vv.ended && !(WT.endedKey && WT.endedKey === WT.media.key)) {
                    userGesture();
                    return;
                }
                leaveAutoSyncForLocalAction();
                toggleLocalPlayback();
                return;
            }
            optimisticHostTogglePlayback();
        };
        var seek = el('wtSeek');
        if (seek) {
            seek.addEventListener('input', function () {
                if (!canControl()) leaveAutoSyncForLocalAction();
                WT.dragging = true;
                WT.pendingGesture = false;
                var v = el('wtVideo');
                var dur = (v && isFinite(v.duration) && v.duration > 0) ? v.duration : (WT.media && WT.media.duration || 0);
                if (dur > 0) {
                    var pos = (Number(seek.value) / 1000) * dur;
                    pos = Math.max(0, Math.min(pos, Math.max(0, dur - 0.05)));
                    var te = el('wtTime');
                    if (te) te.textContent = fmtTime(pos) + ' / ' + fmtTime(dur);
                    setSeekPlayedPct(Number(seek.value) / 10);
                    scheduleScrubPreview(pos);
                    setStage('拖动中…');
                }
            });
            seek.addEventListener('change', async function () {
                WT.dragging = false;
                cancelScrubPreview();
                var v = el('wtVideo');
                var a = el('wtAudio');
                var dur = (v && isFinite(v.duration) && v.duration > 0) ? v.duration : (WT.media && WT.media.duration || 0);
                if (!(dur > 0)) { updateTimeUi(); return; }
                var pos = (Number(seek.value) / 1000) * dur;
                pos = Math.max(0, Math.min(pos, Math.max(0, dur - 0.05)));
                if (!canControl()) {
                    // 观看者：本地自由拖动，只改自己的 WT.state 时间线，不提交房间状态。
                    if (!WT.state || !WT.state.video) { updateTimeUi(); return; }
                    clearEndedRejected();
                    WT.endedKey = ''; WT.endedVersion = 0; WT.pendingGesture = false;
                    WT.state = Object.assign({}, WT.state, { ended: false, position: pos, serverTime: serverNow() });
                    seekBoth(v, a, pos);
                    syncPlayer(false);
                    updatePlayButtonLabel();
                    updateControlsEnabled();
                    updateTimeUi();
                    return;
                }
                if (!WT.state || !WT.state.video) { syncPlayer(true); updateTimeUi(); return; }
                // 乐观更新：松手立即本地跳转并沿用当前房间暂停/播放状态，不等服务器 RTT。
                var savedState = WT.state;
                clearPendingStart('manual-control');
                clearPlaybackOp('superseded');
                clearEndedRejected();
                WT.endedKey = ''; WT.endedVersion = 0; WT.pendingGesture = false;
                var optimistic = Object.assign({}, WT.state, { ended: false, position: pos, serverTime: serverNow() });
                WT.state = optimistic;
                seekBoth(v, a, pos);
                updatePlayButtonLabel();
                updateControlsEnabled();
                updateTimeUi();
                syncPlayer(true);
                enqueuePlaybackOp({ position: pos }, savedState);
                pumpPlaybackOp();
            });
        }
        if (el('wtMuteBtn')) el('wtMuteBtn').onclick = function () { WT.muted = !WT.muted; applyVolume(); };
        var vol = el('wtVolume');
        if (vol) vol.addEventListener('input', function () {
            WT.volume = Math.max(0, Math.min(1, Number(vol.value) || 0));
            WT.muted = false;
            applyVolume();
            try { localStorage.setItem(WT_KEY_VOLUME, String(WT.volume)); } catch (e) { /* 忽略 */ }
        });
        var dmEnable = el('wtDanmakuEnabled');
        if (dmEnable) dmEnable.addEventListener('change', function () {
            WT.dmEnabled = !!dmEnable.checked;
            saveDanmakuPrefs();
            WT.dmLastFrameKey = '';
            if (WT.dmEnabled) {
                var retry = WT.dmStatus === 'off' || WT.dmStatus === 'error';
                if (retry) WT.dmStatus = 'idle';
                syncDanmakuForVideo(retry);
            } else {
                updateDanmakuStatusUi();
            }
            drawDanmaku(true);
        });
        var dmOpacity = el('wtDanmakuOpacity');
        if (dmOpacity) dmOpacity.addEventListener('input', function () {
            var v = Number(dmOpacity.value);
            if (!isFinite(v)) return;
            WT.dmOpacity = Math.max(DM_OPACITY_MIN, Math.min(1, v));
            saveDanmakuPrefs();
            WT.dmLastFrameKey = '';
            drawDanmaku(true);
        });
        var dmSize = el('wtDanmakuSize');
        if (dmSize) dmSize.addEventListener('input', function () {
            var v = Number(dmSize.value);
            if (!isFinite(v)) return;
            WT.dmFontSize = Math.max(DM_FONT_MIN, Math.min(DM_FONT_MAX, Math.round(v)));
            saveDanmakuPrefs();
            WT.dmLayoutKey = ''; WT.dmLastFrameKey = '';
            drawDanmaku(true);
        });
        if (el('wtFullBtn')) el('wtFullBtn').onclick = function () {
            var wrap = el('wtVideoWrap');
            var shell = el('wtStageShell') || wrap;
            if (!wrap || !shell) return;
            var fn = shell.requestFullscreen || shell.webkitRequestFullscreen;
            if (fn) { try { fn.call(shell); } catch (e) { /* 忽略 */ } }
        };
        if (el('wtExitFullBtn')) el('wtExitFullBtn').onclick = function (ev) {
            if (ev && ev.preventDefault) ev.preventDefault();
            if (ev && ev.stopPropagation) ev.stopPropagation();
            var exitFn = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
            if (exitFn) { try { exitFn.call(document); } catch (e) { /* 忽略 */ } }
        };
        var syncWatchFullscreenUi = function () {
            var shell = el('wtStageShell');
            var fsEl = document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement || null;
            var active = !!(shell && fsEl === shell);
            var fullBtn = el('wtFullBtn');
            var exitBtn = el('wtExitFullBtn');
            if (fullBtn) {
                fullBtn.hidden = active;
                fullBtn.textContent = active ? '⤢' : '⛶';
                fullBtn.title = active ? '退出全屏' : '全屏';
            }
            if (exitBtn) exitBtn.hidden = !active;
            var floatBox = el('watchMask');
            if (floatBox) floatBox.classList.toggle('wt-fullscreen', active);
        };
        ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'].forEach(function (name) {
            document.addEventListener(name, syncWatchFullscreenUi);
        });
        syncWatchFullscreenUi();
        if (el('wtLoadSource')) el('wtLoadSource').onclick = loadSourceFromInput;
        if (el('wtTabWatch')) el('wtTabWatch').onclick = function () { setSearchPanelOpen(false); };
        if (el('wtTabSearch')) el('wtTabSearch').onclick = function () { setSearchPanelOpen(true); };
        if (el('wtSearchClose')) el('wtSearchClose').onclick = function () { setSearchPanelOpen(false); };
        if (el('wtSearchGo')) el('wtSearchGo').onclick = function () { runWatchSearch(true); };
        if (el('wtSearchInput')) {
            el('wtSearchInput').addEventListener('keydown', function (ev) {
                if (ev.key === 'Enter') { ev.preventDefault(); runWatchSearch(true); }
            });
        }
        if (el('wtSourceInput')) el('wtSourceInput').addEventListener('input', function () { el('wtSourceInput').dataset.dirty = '1'; });
        if (el('wtSourceInput')) el('wtSourceInput').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); loadSourceFromInput(); } });
        if (el('wtAddPlaylist')) el('wtAddPlaylist').addEventListener('click', function () { addInputToPlaylist(); });
        if (el('wtAddSearchPlaylist')) el('wtAddSearchPlaylist').addEventListener('click', function (ev) {
            if (ev && ev.preventDefault) ev.preventDefault();
            if (ev && ev.stopPropagation) ev.stopPropagation();
            addCurrentSearchToPlaylist();
        });
        var plAutoNext = el('wtAutoNext');
        if (plAutoNext) plAutoNext.addEventListener('change', function () {
            if (!WT.isHost) {
                plAutoNext.checked = roomAutoNext();
                wtNotify('只有房主可以管理播放列表和自动连播', 3000);
                return;
            }
            submitPlaylistChange({ autoNext: !!plAutoNext.checked }, { failMsg: '自动连播同步失败，已恢复原状态' });
        });
        if (el('wtReloadBili')) el('wtReloadBili').onclick = reloadBilibili;
        if (el('wtBiliPart')) el('wtBiliPart').addEventListener('change', async function () {
            if (!WT.state || !WT.state.video || WT.state.video.kind !== 'bilibili') { renderPartSelect(); return; }
            var current = WT.state.video;
            var targetCid = Math.floor(Number(el('wtBiliPart').value) || 0);
            if (!targetCid || targetCid === Math.floor(Number(current.cid) || 0)) { renderPartSelect(); return; }
            if (!canControl()) { wtNotify('当前房间只有房主可以切换 B 站分P'); renderPartSelect(); return; }
            if (WT.partBusy) { renderPartSelect(); return; }
            var pages = WT.partCache.get(String(current.bvid)) || [];
            var target = pages.find(function (p) { return p.cid === targetCid; });
            if (!target) { wtNotify('B 站分P信息已失效，请重新解析视频'); renderPartSelect(); return; }
            var video = current;
            WT.partBusy = true;
            renderPartSelect();
            updateControlsEnabled();
            try {
                var r = await wtPost('/api/watch/resolve', { bvid: video.bvid, cid: targetCid });
                if (!WT.state || !WT.state.video || WT.state.video.kind !== 'bilibili' || WT.state.video.bvid !== video.bvid || WT.state.video.cid !== video.cid) return;
                if (!r || !r.ok || r.kind !== 'bilibili') {
                    wtNotify('B 站分P解析失败：' + ((r && r.error) || '未知错误'), 4200);
                    return;
                }
                rememberBiliPages(r);
                var nextCid = Math.floor(Number(r.cid) || targetCid);
                var nextVideo = {
                    kind: 'bilibili',
                    bvid: r.bvid || video.bvid,
                    cid: nextCid,
                    title: r.title || video.title || r.bvid || video.bvid,
                    duration: Number(r.duration) || 0
                };
                WT.resolveCache.set(qualityPrefKey(nextVideo.bvid, nextVideo.cid), { at: Date.now(), result: r });
                if (!canControl()) { wtNotify('当前账号已不能控制房间播放，分P未切换', 3600); return; }
                var ok = await submitNewVideo(nextVideo);
                if (ok) wtNotify('已切换到 P' + (target.page || '') + (target.part ? '：' + target.part : ''), 3000);
            } finally {
                WT.partBusy = false;
                renderPartSelect();
                updateControlsEnabled();
            }
        });
        if (el('wtQuality')) el('wtQuality').addEventListener('change', function () {
            if (!WT.state || !WT.state.video || WT.state.video.kind !== 'bilibili') return;
            var key = qualityPrefKey(WT.state.video.bvid, WT.state.video.cid);
            WT.qualityPref.set(key, Number(el('wtQuality').value));
            saveQualityPrefs();
            loadVideoFromState(WT.state.video, false).then(function () {
                if (WT.state && (!WT.state.paused || WT.pendingHardAlign)) syncPlayer(WT.pendingHardAlign === true);
            });
        });

        // 视频/音频事件
        var v = el('wtVideo'), a = el('wtAudio');
        if (v) {
            v.addEventListener('loadedmetadata', function () {
                syncVideoAspect();
                updateTimeUi();
                if (WT.state && (!WT.state.paused || WT.pendingHardAlign || WT.state.ended === true)) {
                    syncPlayer(WT.pendingHardAlign === true);
                }
            });
            v.addEventListener('resize', function () { syncVideoAspect(); });
            v.addEventListener('loadeddata', function () { maybeReportReady(); maybeAutoStartPendingVideo(); });
            v.addEventListener('progress', function () { maybeReportReady(); maybeAutoStartPendingVideo(); updateBufferedUi(); });
            v.addEventListener('seeking', function () { updateBufferedUi(); });
            v.addEventListener('seeked', function () { updateBufferedUi(); });
            v.addEventListener('emptied', function () { updateBufferedUi(); });
            v.addEventListener('durationchange', function () { updateBufferedUi(); });
            v.addEventListener('canplay', function () {
                maybeReportReady();
                maybeAutoStartPendingVideo();
                if (WT.state && !WT.state.paused) syncPlayer(false);
            });
            v.addEventListener('playing', onMediaPlaying);
            v.addEventListener('error', function () { onMediaError(); });
            v.addEventListener('ended', handleLocalEnded);
        }
        if (a) {
            a.addEventListener('error', function () { onMediaError(); });
            a.addEventListener('playing', onMediaPlaying);
            a.addEventListener('canplay', function () { maybeReportReady(); maybeAutoStartPendingVideo(); });
            a.addEventListener('loadedmetadata', function () {
                maybeAutoStartPendingVideo();
                if (WT.state && WT.state.video && WT.state.video.kind === 'bilibili') {
                    // 首次可播时硬对齐（一次性 pendingHardAlign），避免音画错位与重复硬 seek
                    syncPlayer(WT.pendingHardAlign === true);
                }
                updateBufferedUi();
            });
            a.addEventListener('progress', function () { updateBufferedUi(); });
        }
    }

    function onMediaError() {
        if (WT.loadingSource) return;
        if (!WT.media || !WT.state || !WT.state.video) return;
        var key = WT.media.key;
        var msg = '播放失败：可能是链接失效、源站防盗链或浏览器不支持该格式。';
        setSourceHint(msg);
        setOverlay('播放失败');
        setStage('播放失败');
        if (WT.media.mse && WT.media.mseKey) {
            // MSE 解码/媒体元素错误：该清晰度记失败并立即回退原生双轨，不在 MSE 上原地重试。
            WT.mseFailed[WT.media.mseKey] = true;
            wtNotify('MSE 播放出错，已回退原生双轨', 3600);
            loadVideoFromState(WT.state.video, false).then(function () {
                if (WT.state && WT.state.video && WT.state.video.kind === 'bilibili' &&
                    (!WT.state.paused || WT.pendingHardAlign)) syncPlayer(WT.pendingHardAlign === true);
            });
            return;
        }
        if (WT.state.video.kind === 'bilibili' && WT.retryKey !== key) {
            WT.retryKey = key;
            WT.resolveCache.delete(qualityPrefKey(WT.state.video.bvid, WT.state.video.cid));
            setTimeout(function () {
                if (!WT.state || !WT.state.video || mediaSourceKey(WT.state.video) !== mediaSourceKey(WT.media && WT.media.sourceVideo)) return;
                loadVideoFromState(WT.state.video, true).then(function () {
                    if (WT.state && (!WT.state.paused || WT.pendingHardAlign)) syncPlayer(WT.pendingHardAlign === true);
                });
            }, 800);
        }
    }

    function currentLocalTime() {
        var v = el('wtVideo');
        return v && isFinite(v.currentTime) ? Math.max(0, v.currentTime) : 0;
    }

    // ---------------- 打开 / 关闭 ----------------

    async function openModal(userInitiated) {
        ensureModal();
        if (WT.modalOpen) {
            // 已经打开时，只有用户再次点击小电视图标（userInitiated）且当前查看另一个聊天房间才询问切换。
            var switched = false;
            if (userInitiated === true) switched = await wtPromptSwitchToViewedRoom();
            if (!switched) await wtSyncDrrrBinding(false);
            return;
        }
        WT.modalOpen = true;
        if (userInitiated === true) WT.kickedKey = '';
        WT.membersOpen = true;
        WT.membersSig = '';
        setHashOpen();
        var mask = el('watchMask');
        if (mask) {
            mask.classList.add('open');
            restoreFloatPos();
            restoreFloatSize();
        }
        applySidebarUi();
        applyPlaylistOpenUi();
        applyFavOpenUi();
        renderFavorites();
        if (WT.searchOpen) {
            loadSearchSources().then(function () { renderSearchSources(); });
        }
        startDanmakuLoop();
        startContextPoll();
        await wtLoadState(true);
        syncWatchMusicHold();
        updateConfigUi();
        if (!WT.roomId) {
            await wtCheckHealth(true);
        }
        await wtSyncDrrrBinding(true);
        updateRoomUi();
    }

    function closeModal() {
        WT.modalOpen = false;
        WT.bindSeq++;
        WT.bindingBusy = false;
        stopContextPoll();
        clearHashOpen();
        var mask = el('watchMask');
        if (mask) mask.classList.remove('open');
        stopDanmakuLoop();
        clearDanmakuCanvas();
        setPickOpen(false);
        setSearchPanelOpen(false);
        wtLeaveRoom(true);
        watchLockSet(null);
        WT.promptBusy = false;
        WT.roomPeekActive = false;
        WT.roomPeekRoomId = '';
        updateRoomUi();
        syncWatchMusicHold();
        setTimeout(function () { wtPeekIconStatus(); }, 0);
    }

    function init() {
        if (WT.inited) return;
        WT.inited = true;
        loadWatchUiPrefs();
        loadFavorites();
        ensureModal();
        setSearchPanelOpen(false);
        applySidebarUi();
        applyPlaylistOpenUi();
        applyFavOpenUi();
        renderFavorites();
        var btn = el('btnWatch');
        if (btn) btn.onclick = function () { openModal(true); };
        var btn2 = el('btnWatchTop');
        if (btn2) btn2.onclick = function () { openModal(true); };
        if (hashWantsOpen()) {
            openModal();
        }
        window.addEventListener('hashchange', function () {
            if (hashWantsOpen()) openModal();
        });
        window.addEventListener('online', nudgeWatchReconnect);
        document.addEventListener('visibilitychange', function () {
            // 切前后台都作废在途时钟采样：隐藏期间/跨隐藏边界的 RTT 会被后台节流拉长，不能污染 offset。
            WT.clockEpoch++;
            WT.pingBusy = false;
            if (!document.hidden) {
                nudgeWatchReconnect();
                measureOffset();
                if (WT.roomId && WT.state && WT.state.video && !WT.state.paused) syncPlayer(false);
                wtPeekIconStatus();
            }
        });
        // 关闭悬浮窗时也能在左下角图标上看到「所在房间正在一起看」。
        wtLoadState(false).then(startWatchIconPoll, startWatchIconPoll);
    }

    window.WatchTogether = {
        init: init,
        open: function () { return openModal(true); },
        close: closeModal,
        refreshIcon: function () { return refreshWatchIcon(); },
        isMusicSuppressed: function () { return WT.musicHold === true; },
        _state: WT
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();