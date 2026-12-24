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
    var WT_KEY_FLOAT_SIZE = 'denpara.watch.float.size';
    var WT_KEY_QUALITY = 'denpara.watch.quality.v1';
    var WT_KEY_DANMAKU = 'denpara.watch.danmaku.v1';
    var WT_KEY_AUTOSYNC = 'denpara.watch.autosync.v1';
    var FLOAT_MIN_W = 240;
    var FLOAT_MAX_W = 1200;
    var TICK_MS = 500;
    var PING_MS = 10000;
    var CONTEXT_POLL_MS = 1000;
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

    var WT = {
        inited: false,
        modalEl: null,
        modalOpen: false,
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
        volume: 0.8,
        muted: false,
        dragging: false,
        scrubTarget: 0,
        scrubRaf: 0,
        pendingGesture: false,
        stage: '空闲',
        syncBusy: false,
        loadingSource: false,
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

    loadDanmakuPrefs();
    loadAutoSyncPref();

    /** 一起看悬浮窗打开且总开关开启时，通知音乐模块暂停避让（不改写音乐房间锁）。 */
    function syncWatchMusicHold() {
        var hold = !!(WT.modalOpen && WT.config && WT.config.enabled !== false);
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
    async function wtPost(url, body) {
        try {
            var r = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body || {})
            });
            var j = null;
            try { j = await r.json(); } catch (e) { j = { ok: false, error: '响应不是 JSON（HTTP ' + r.status + '）' }; }
            if (!j || typeof j !== 'object') j = { ok: false, error: '响应格式错误' };
            return j;
        } catch (e) {
            return { ok: false, error: e && e.message ? e.message : String(e) };
        }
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
            '<div class="wt-float" id="watchMask" role="dialog" aria-label="一起看视频（悬浮媒体框）">' +
            '  <div class="wt-head" id="wtDragHandle" title="按住拖动悬浮媒体框">' +
            '    <span class="wt-drag-mark" aria-hidden="true">⠿</span>' +
            '    <span class="wt-head-right">' +
            '      <span class="wt-x" id="wtCloseX" role="button" tabindex="0" title="关闭悬浮媒体框">✖</span>' +
            '    </span>' +
            '  </div>' +
            '  <div class="wt-body">' +
            '      <div class="wt-setup" id="wtSetup">' +
            '        <div class="wt-setup-toggle-row"><span class="wt-toggle-slot" id="wtSetupToggleSlot"><button type="button" id="wtToggle" class="wt-toggle" title="点击关闭一起看">关闭一起看</button></span></div>' +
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
            '' +
            '      <div class="wt-room" id="wtRoomPanel" hidden>' +
            '        <div class="wt-bar">' +
            '          <span class="wt-room-name" id="wtRoomLabel"></span>' +
            '          <span class="wt-badge" id="wtRoleBadge">观众</span>' +
            '          <span class="wt-badge" id="wtOnlineBadge">0 人在线</span>' +
            '          <button type="button" id="wtMembersToggle" class="wt-members-toggle" aria-expanded="true" title="收起一起看成员列表">成员 ▾</button>' +
            '          <span class="wt-status-inline">' +
            '            <span class="wt-st wt-st-conn"><span class="wt-st-k">连接：</span><b id="wtStatus">未连接</b></span>' +
            '            <span class="wt-st wt-st-skew"><span class="wt-st-k">时间差：</span><b id="wtSkew">-</b></span>' +
            '            <span class="wt-st wt-st-sync"><span class="wt-st-k">同步：</span><b id="wtSyncStage">空闲</b></span>' +
            '            <span class="wt-st wt-st-ver"><span class="wt-st-k">版本：</span><b id="wtVersion">0</b></span>' +
            '          </span>' +
            '          <span class="spacer"></span>' +
            '          <button type="button" id="wtSwitchRoom" hidden title="解除房间锁定并切换到当前 DRRR 房间的一起看">切换到当前房间</button>' +
            '          <span class="wt-toggle-slot" id="wtToggleSlot"></span>' +
            '        </div>' +
            '        <div class="hint wt-lock-hint" id="wtLockHint" hidden></div>' +
            '        <div class="wt-members-panel" id="wtMembersPanel">' +
            '          <div class="wt-members-list" id="wtMembersList"></div>' +
            '        </div>' +
            '        <div class="wt-main">' +
            '          <div class="wt-stage">' +
            '            <div class="wt-video-wrap" id="wtVideoWrap">' +
            '              <video id="wtVideo" playsinline preload="auto"></video>' +
            '              <audio id="wtAudio" preload="auto"></audio>' +
            '              <canvas class="wt-danmaku-canvas" id="wtDanmakuCanvas" aria-hidden="true"></canvas>' +
            '              <div class="wt-overlay" id="wtOverlay">等待房主选择视频</div>' +
            '            </div>' +
            '            <div class="wt-sync-row">' +
            '              <label class="wt-auto-sync" id="wtAutoSyncLabel" title="勾选：房主播放/暂停、拖动、换片时自动硬对齐；不勾选：本机自由播放，只有点「同步到房主」才对齐"><input type="checkbox" id="wtAutoSync" checked> 自动同步房主</label>' +
            '              <button type="button" id="wtResync" title="立即对齐房主当前播放的视频、进度与播放状态">同步到房主</button>' +
            '              <span class="wt-drift-hint" id="wtDriftHint"></span>' +
            '            </div>' +
            '            <div class="wt-controls">' +
            '              <button type="button" id="wtPickToggle" class="wt-pick-toggle" aria-expanded="false" title="展开/收起点播栏">＋ 点播</button>' +
            '              <button type="button" id="wtPlayBtn" disabled title="播放">▶</button>' +
            '              <input type="range" id="wtSeek" min="0" max="1000" step="1" value="0" disabled>' +
            '              <span class="wt-time" id="wtTime">00:00 / 00:00</span>' +
            '              <span class="wt-vol-group">' +
            '                <button type="button" id="wtMuteBtn" title="静音">🔊</button>' +
            '                <input type="range" id="wtVolume" min="0" max="1" step="0.01" value="0.8" title="音量">' +
            '              </span>' +
            '              <button type="button" id="wtFullBtn" title="全屏">⛶</button>' +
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
            '                  <button type="button" id="wtReloadBili" hidden title="重新向 B 站获取播放地址">重新解析</button>' +
            '                  <select id="wtBiliPart" hidden title="选择 B 站视频分P（房主切换会同步全房）"></select>' +
            '                  <select id="wtQuality" hidden title="本机清晰度（只影响自己观看）"></select>' +
            '                </div>' +
            '              </div>' +
            '              <div class="hint" id="wtSourceHint">房主粘贴视频链接后即可同步播放；观众自动跟随。B 站清晰度仅影响自己本机画面。</div>' +
            '            </div>' +
            '          </div>' +
            '        </div>' +
            '      </div>' +
            '  </div>' +
            '  <div class="wt-resize" id="wtResizeHandle" title="拖动等比例调整大小" aria-hidden="true"></div>' +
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
        bindFloatResize();
        restoreFloatSize();
        try {
            var savedVol = Number(localStorage.getItem(WT_KEY_VOLUME));
            if (isFinite(savedVol) && savedVol >= 0 && savedVol <= 1) WT.volume = savedVol;
        } catch (e) { /* 忽略 */ }
        var vol = el('wtVolume');
        if (vol) vol.value = String(WT.volume);
        applyVolume();
    }

    // ---------------- 悬浮媒体框：拖动 / 点播小框 ----------------

    function setFloatPos(left, top) {
        var box = el('watchMask');
        if (!box) return;
        var w = box.offsetWidth || 440;
        var h = box.offsetHeight || 300;
        var maxLeft = Math.max(0, window.innerWidth - Math.min(w, 96));
        var maxTop = Math.max(0, window.innerHeight - Math.min(h, 44));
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

    function floatMaxWidth() {
        return Math.max(FLOAT_MIN_W, Math.min(FLOAT_MAX_W, window.innerWidth - 12));
    }

    function setFloatWidth(width) {
        var box = el('watchMask');
        if (!box) return;
        var w = Number(width);
        if (!isFinite(w) || w <= 0) return;
        w = Math.max(FLOAT_MIN_W, Math.min(floatMaxWidth(), w));
        box.style.width = Math.round(w) + 'px';
        if (box.style.left) {
            setFloatPos(parseFloat(box.style.left) || 0, parseFloat(box.style.top) || 0);
        }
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
            rz = { w: rect.width || 440, h: rect.height || 300, x: ev.clientX, y: ev.clientY };
            try { grip.setPointerCapture(ev.pointerId); } catch (e) { /* 忽略 */ }
            box.classList.add('wt-resizing');
            if (ev.preventDefault) ev.preventDefault();
            if (ev.stopPropagation) ev.stopPropagation();
        });
        grip.addEventListener('pointermove', function (ev) {
            if (!rz) return;
            var dx = ev.clientX - rz.x;
            var dy = ev.clientY - rz.y;
            var sx = (rz.w + dx) / rz.w;
            var sy = (rz.h + dy) / rz.h;
            var scale = Math.abs(sx - 1) >= Math.abs(sy - 1) ? sx : sy;
            scale = Math.max(0.1, scale);
            setFloatWidth(rz.w * scale);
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
            var rect = box.getBoundingClientRect();
            drag = { dx: ev.clientX - rect.left, dy: ev.clientY - rect.top };
            try { handle.setPointerCapture(ev.pointerId); } catch (e) { /* 忽略 */ }
            box.classList.add('wt-dragging');
            if (ev.preventDefault) ev.preventDefault();
        });
        handle.addEventListener('pointermove', function (ev) {
            if (!drag) return;
            setFloatPos(ev.clientX - drag.dx, ev.clientY - drag.dy);
        });
        function finishDrag(ev) {
            if (!drag) return;
            drag = null;
            box.classList.remove('wt-dragging');
            try { if (ev && ev.pointerId !== undefined) handle.releasePointerCapture(ev.pointerId); } catch (e) { /* 忽略 */ }
            var rect = box.getBoundingClientRect();
            try { localStorage.setItem(WT_KEY_FLOAT_POS, JSON.stringify({ left: rect.left, top: rect.top })); } catch (e) { /* 忽略 */ }
        }
        handle.addEventListener('pointerup', finishDrag);
        handle.addEventListener('pointercancel', finishDrag);
        window.addEventListener('resize', function () {
            if (!WT.modalOpen) return;
            if (box.style.width) setFloatWidth(parseFloat(box.style.width) || 0);
            if (!box.style.left) return;
            var rect = box.getBoundingClientRect();
            setFloatPos(rect.left, rect.top);
        });
    }

    function setPickOpen(open) {
        var box = el('wtPickBox');
        var btn = el('wtPickToggle');
        if (!box) return;
        box.hidden = !open;
        if (btn) {
            btn.setAttribute('aria-expanded', open ? 'true' : 'false');
            btn.textContent = open ? '－ 点播' : '＋ 点播';
        }
    }

    // ---------------- 配置与健康检查 ----------------

    async function wtLoadState(fillInputs) {
        var r = await wtGet('/api/watch/state');
        if (r && r.ok && r.config) {
            WT.config = {
                syncUrl: r.config.syncUrl || '',
                nickname: r.config.nickname || '',
                lastRoomId: r.config.lastRoomId || '',
                enabled: r.config.enabled !== false,
                hasAccessToken: !!r.config.hasAccessToken,
                locked: r.config.locked === true
            };
            if (fillInputs !== false) {
                if (el('wtSyncUrl') && !el('wtSyncUrl').dataset.dirty) el('wtSyncUrl').value = WT.config.syncUrl;
            }
            updateToggleUi();
            updateConfigUi();
            updateTokenUi();
            syncWatchMusicHold();
        } else if (r && r.error) {
            setConnState('读取本地配置失败：' + r.error, true);
        }
    }

    function updateToggleUi() {
        var btn = el('wtToggle');
        if (!btn) return;
        var on = WT.config.enabled !== false;
        btn.textContent = on ? '关闭一起看' : '开启一起看';
        btn.classList.toggle('wt-toggle-on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.title = on ? '点击关闭一起看（退出当前一起看房间）' : '点击开启一起看（自动进入当前 DRRR 房间的一起看）';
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
        if (r.config) WT.config = r.config;
        if (urlInput) { urlInput.value = WT.config.syncUrl; urlInput.dataset.dirty = ''; }
        if (tokenInput) { tokenInput.value = ''; tokenInput.dataset.dirty = ''; }
        updateToggleUi();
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
        if (!WT.modalOpen || WT.config.enabled === false) return false;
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
            var stale = seq !== WT.bindSeq || !WT.modalOpen || WT.config.enabled === false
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
        if (WT.config.enabled === false) {
            if (WT.roomId || WT.binding) await wtLeaveRoom(true);
            WT.binding = null;
            WT.bindRetryAt = 0;
            watchLockSet(null);
            setNoRoom(false);
            setBindingHint('一起看已关闭；点击右上角「开启一起看」可重新进入当前 DRRR 房间', false);
            updateLockUi();
            updateRoomUi();
            return;
        }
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
        WT.roomId = ''; WT.memberId = ''; WT.memberKey = ''; WT.hostToken = '';
        WT.isHost = false; WT.state = null; WT.roomState = null; WT.prevVersion = 0; WT.initialStateApplied = false; WT.syncOffline = false; WT.offlinePending = false; WT.members = []; WT.chat = [];
        WT.loadedKey = ''; WT.media = null; WT.loadSeq++;
        WT.endedKey = ''; WT.endedVersion = 0;
        WT.binding = null;
        WT.bindRetryAt = 0;
        WT.dmItems = []; WT.dmLayout = []; WT.dmLayoutKey = ''; WT.dmCid = 0; WT.dmStatus = 'idle'; WT.dmError = '';
        clearDanmakuCanvas();
        syncDanmakuForVideo();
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
        WT.state = null; WT.roomState = null; WT.prevVersion = 0; WT.initialStateApplied = false; WT.syncOffline = false; WT.offlinePending = false; WT.members = []; WT.chat = [];
        WT.loadedKey = ''; WT.media = null; WT.offsetSamples = []; WT.offset = 0; WT.pingBusy = false; WT.clockEpoch++;
        WT.retryKey = ''; WT.stage = '空闲';
        WT.endedKey = ''; WT.endedVersion = 0;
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
        if (!WT.modalOpen || !WT.roomId || WT.config.enabled === false || !WT.binding) return;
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
        if (!WT.modalOpen || !WT.roomId || WT.config.enabled === false || !WT.binding) return;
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
        if (!WT.roomId || WT.config.enabled === false || !WT.binding) return;
        cancelWatchReconnect(false);
        WT.reconnectAttempts = 1;
        scheduleWatchReconnect();
    }

    function handleWatchStreamError(es) {
        if (WT.es !== es) return;
        WT.connected = false;
        WT.syncOffline = true;
        WT.offlinePending = true;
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
        if (WT.modalOpen && WT.roomId && WT.config.enabled !== false && WT.binding) {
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
        var parts = [String(WT.roomId || ''), String(WT.memberId || ''), WT.isHost ? '1' : '0', String(WT.transferBusyId || '')];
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
                tbtn.textContent = WT.transferBusyId === m.id ? '转让中…' : '转让房主';
                tbtn.disabled = !!WT.transferBusyId;
                tbtn.title = '把一起看房主转给「' + name.textContent + '」';
                tbtn.addEventListener('click', (function (target) {
                    return function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); if (ev && ev.stopPropagation) ev.stopPropagation(); wtTransferWatchHost(target); };
                })(m));
                row.appendChild(tbtn);
            }
            list.appendChild(row);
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
        renderMembersPanel(true);
        updateControlsEnabled();
        try {
            var done = await submitState({ transferHostTo: member.id });
            if (done) wtNotify('已把一起看房主转给「' + targetName + '」', 3200);
        } finally {
            WT.transferBusyId = '';
            renderMembersPanel(true);
            updateRoomUi();
        }
    }

    function updateRoomUi() {
        updateLockUi();
        renderMembersPanel();
        var setup = el('wtSetup');
        if (setup) setup.hidden = !!WT.roomId;
        var panel = el('wtRoomPanel');
        if (panel) panel.hidden = !WT.roomId;
        var toggleBtn = el('wtToggle');
        if (toggleBtn) {
            var slot = el(WT.roomId ? 'wtToggleSlot' : 'wtSetupToggleSlot');
            if (slot && toggleBtn.parentNode !== slot) slot.appendChild(toggleBtn);
        }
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
        updateBadges();
        updateControlsEnabled();
    }

    function updateControlsEnabled() {
        var can = canControl();
        var hasVideo = !!(WT.state && WT.state.video);
        if (el('wtSourceInput')) el('wtSourceInput').disabled = !can;
        if (el('wtLoadSource')) el('wtLoadSource').disabled = !can || !!(el('wtLoadSource').dataset.busy);
        if (el('wtPlayBtn')) el('wtPlayBtn').disabled = !hasVideo;
        // 所有观看者都可以拖动自己的进度条（手动本地拖动；房主/可控成员仍提交房间状态）。
        if (el('wtSeek')) el('wtSeek').disabled = !hasVideo;
        if (el('wtBiliPart')) el('wtBiliPart').disabled = !can || !!WT.partBusy;
        updateSyncUi();
        updatePlayButtonLabel();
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
        if (WT.config.enabled === false || !WT.modalOpen || !WT.roomId || !WT.binding) return false;
        var bind = WT.binding;
        var ok = await enterDrrrBinding({
            roomId: bind.drrrRoomId,
            roomName: bind.drrrRoomName,
            name: bind.memberName || '观众'
        }, bind.key, false);
        return ok === true && !!(WT.roomId && WT.binding && WT.state);
    }

    async function submitState(patch, identityRetried) {
        if (!WT.roomId) return false;
        if (!canControl()) { wtNotify('当前房间只有房主可以控制播放'); return false; }
        var body = { memberId: WT.memberId, key: WT.memberKey };
        if (WT.hostToken) body.token = WT.hostToken;
        for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) body[k] = patch[k];
        var r = await wtPost('/api/watch/rooms/' + encodeURIComponent(WT.roomId) + '/state', body);
        // 本地缓存的 isHost 仍为 true 但 hostToken 已过期/丢失时，服务端会以 403「只有房主可以控制播放」拒绝。
        // 自动向同步服务重新认证一次身份；仍可控制则以新令牌重试原操作，否则把最新角色同步到界面。
        if (!identityRetried && r && r.ok === false && /只有房主可以控制/.test(String(r.error || ''))) {
            var recovered = await wtRefreshWatchIdentity();
            if (recovered && canControl()) return submitState(patch, true);
            if (recovered) {
                wtNotify('一起看房主身份已更新：当前账号不是房主，控制权已同步', 3600);
                return false;
            }
        }
        if (!r || !r.ok) {
            wtNotify('控制失败：' + ((r && r.error) || '未知错误'));
            return false;
        }
        if (r.state) wtApplyState(r.state, !WT.isHost && WT.autoSync === false && canControl());
        return true;
    }

    function mediaSourceKey(video) {
        if (!video) return '';
        if (video.kind === 'url') return 'url:' + video.url;
        return 'bili:' + video.bvid + ':' + (video.cid || 0);
    }

    function qualityPrefKey(bvid, cid) { return String(bvid) + ':' + String(cid || 0); }

    /** 切换自动同步；重新勾选时立即按房主当前状态做一次硬对齐（apply=false 用于拖动自动转手动）。 */
    function setAutoSync(on, opts) {
        opts = opts || {};
        var next = !!on;
        var changed = next !== (WT.autoSync !== false);
        WT.autoSync = next;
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
        WT.roomState = st;
        if (Array.isArray(st.members)) WT.members = st.members;
        syncHostFromMembers();
        var firstApply = !WT.initialStateApplied;
        // 房主永远以本机为准；自动同步/首次进入/手动点同步时跟随权威房间状态；手动观看者的后续房主操作只更新 roomState 供对齐使用。
        var follow = force === true || WT.isHost || WT.autoSync !== false || firstApply;
        if (!follow) {
            updateRoomUi();
            renderPartSelect();
            updateDriftHint();
            return;
        }
        // 房主在短暂断线期间本地播放一直继续；重连拿到的是断线前的服务端快照，不能反过来覆盖房主本地时间线。
        // 保留本地画面/进度/基础时间锚点，只更新成员与房间参考状态；后续房主操作会自然重新锚定服务端时间线。
        if (wasOffline && WT.isHost && WT.media && WT.state && WT.state.video) {
            updateRoomUi();
            renderPartSelect();
            syncDanmakuForVideo();
            updateControlsEnabled();
            return;
        }
        var versionChanged = st.version !== WT.prevVersion;
        WT.state = st;
        WT.prevVersion = st.version;
        WT.initialStateApplied = true;
        if (force === true) {
            WT.endedKey = '';
            WT.endedVersion = 0;
            WT.pendingGesture = false;
            WT.dragging = false;
            cancelScrubPreview();
        }
        // 播完锁存只在收到新的权威房间状态后解除：暂停归零的响应/广播，或同片重新开播的新版本。
        if (WT.endedKey && (st.paused || st.version !== WT.endedVersion)) {
            WT.endedKey = '';
            WT.endedVersion = 0;
        }
        updateRoomUi();
        renderPartSelect();
        syncDanmakuForVideo();

        var nextVideoKey = mediaSourceKey(st.video);
        if (!st.video) {
            if (WT.media || WT.loadedKey) {
                stopMedia();
                WT.loadedKey = '';
                WT.media = null;
            }
            setOverlay('等待房主选择视频');
            setSourceHint('等待房主粘贴视频链接…');
            setStage('空闲');
            renderQualitySelect(null);
            updateControlsEnabled();
            return;
        }
        if (nextVideoKey !== mediaSourceKey(WT.media && WT.media.sourceVideo) || !WT.loadedKey) {
            // 换片：加载新源（每个客户端自行解析 B 站/走本机代理）
            if (el('wtSourceInput') && WT.isHost && st.video.kind === 'url' && !el('wtSourceInput').dataset.dirty) {
                el('wtSourceInput').value = st.video.url;
            }
            loadVideoFromState(st.video, false).then(function () {
                if (WT.state && mediaSourceKey(WT.state.video) === nextVideoKey) syncPlayer(true);
            });
        } else {
            updatePlayButtonLabel();
            syncPlayer(force === true || firstApply || versionChanged);
        }
        updateControlsEnabled();
    }

    // ---------------- 播放器：加载源 / 代理 / 同步 ----------------

    function stopMedia() {
        stopVideoFrameKeepAlive();
        WT.loadingSource = false;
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
        WT.endedKey = '';
        WT.endedVersion = 0;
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
            if (WT.state && mediaSourceKey(WT.state.video) === mediaSourceKey(video) && !WT.state.paused) syncPlayer(true);
        });
    }

    async function loadVideoFromState(video, force) {
        if (!video) return;
        var seq = ++WT.loadSeq;
        WT.loadingSource = true;
        WT.endedKey = '';
        WT.endedVersion = 0;
        var v = el('wtVideo'), a = el('wtAudio');
        if (!v || !a) { WT.loadingSource = false; return; }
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
            applyVolume();
            setOverlay('');
            setStage(WT.state && WT.state.paused ? '已暂停' : '缓冲中');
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
        applyVolume();
        setOverlay('');
        setStage(WT.state && WT.state.paused ? '已暂停' : '缓冲中');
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
        if (!media || !media.audioUrl || !st || st.paused || WT.endedKey || !v) {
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
        var need = !!(media && media.audioUrl && st && !st.paused && !WT.endedKey && v);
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

        // 播完锁存：本地已触发 ended 并把进度归零，但在服务端确认 paused/新版本前，
        // 不能用仍为“播放中”的旧时间线重新 seek/play，否则会反复冲回片尾重播最后几帧/几秒（鬼畜）。
        if (WT.endedKey && WT.endedKey === media.key) {
            try { v.pause(); } catch (e) { /* 忽略 */ }
            if (a) { try { a.pause(); } catch (e) { /* 忽略 */ } }
            v.playbackRate = baseRate;
            if (a) a.playbackRate = baseRate;
            setOverlay('');
            setStage('已结束');
            return;
        }

        if (st.paused) {
            try { v.pause(); } catch (e) { /* 忽略 */ }
            if (a) { try { a.pause(); } catch (e) { /* 忽略 */ } }
            if (v) v.playbackRate = baseRate;
            if (a) a.playbackRate = baseRate;
            if (hard && v.readyState >= 1) seekBoth(v, a, expected);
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
        if (v && WT.media) tryPlay(v);
        if (a && a.src) tryPlay(a);
        setOverlay('');
        syncPlayer(true);
    }

    /** 音轨实际开始播放后自动收起缓冲/等待点击遮罩，不要求用户再点一次。 */
    function onMediaPlaying() {
        if (WT.dragging) return;
        if (!WT.state || WT.state.paused || !WT.media || WT.endedKey) return;
        var v = el('wtVideo'), a = el('wtAudio');
        if (!v || v.paused) return;
        if (WT.media.audioUrl && (!a || a.paused)) return;
        if (WT.pendingGesture || WT.stage === '等待点击' || WT.stage === '缓冲中') {
            WT.pendingGesture = false;
            setOverlay('');
            setStage(WT.syncOffline ? '本机播放（同步离线）' : '播放中');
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
            seek.disabled = !WT.state || !WT.state.video;
            if (max > 0) seek.value = String(Math.max(0, Math.min(1000, Math.round(cur / dur * 1000))));
        }
        updateDriftHint();
    }

    function startSyncTimer() {
        stopSyncTimer();
        WT.tickTimer = setInterval(function () {
            if (!WT.roomId) return;
            updateTimeUi();
            if (WT.dragging || WT.pendingGesture) return;
            if (!WT.state || WT.state.paused || !WT.media) return;
            syncPlayer(false);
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
            if (WT.roomId !== roomId || WT.clockEpoch !== epoch || WT.config.enabled === false) return;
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
            var video = null;
            var isBili = /BV[0-9A-Za-z]{10}/.test(raw) || /bilibili\.com|b23\.tv|bili2233\.cn/i.test(raw);
            if (isBili) {
                var r = await wtPost('/api/watch/resolve', { url: raw });
                if (!r || !r.ok) { wtNotify('B 站解析失败：' + ((r && r.error) || '未知错误'), 4200); return; }
                if (r.kind === 'bilibili') {
                    video = { kind: 'bilibili', bvid: r.bvid, cid: r.cid || 0, title: r.title || r.bvid, duration: r.duration || 0 };
                    WT.resolveCache.set(qualityPrefKey(r.bvid, r.cid), { at: Date.now(), result: r });
                    rememberBiliPages(r);
                    renderQualitySelect(r);
                } else if (r.kind === 'url') {
                    video = { kind: 'url', url: r.url, title: r.title || '直链视频' };
                }
            } else {
                var u;
                try { u = new URL(raw); } catch (e) { wtNotify('链接格式无效（仅支持 http/https 直链或 B 站链接/BV 号）'); return; }
                if (u.protocol !== 'http:' && u.protocol !== 'https:') { wtNotify('仅支持 http/https 链接'); return; }
                if (u.username || u.password) { wtNotify('链接不能包含账号密码'); return; }
                var name = '';
                try { name = decodeURIComponent((u.pathname.split('/').pop() || '')).slice(0, 120); } catch (e) { name = ''; }
                video = { kind: 'url', url: u.href, title: name || '直链视频' };
            }
            if (!video) { wtNotify('未识别到可播放的视频链接'); return; }
            var ok = await submitState({ video: video, position: 0, paused: false, rate: 1 });
            if (ok) {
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
        if (WT.state && !WT.state.paused) syncPlayer(true);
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
        var ended = !!(v.ended || (WT.endedKey && WT.endedKey === WT.media.key));
        var shouldPlay = ended || v.paused || !!WT.state.paused;
        WT.endedKey = ''; WT.endedVersion = 0; WT.pendingGesture = false;
        if (shouldPlay) {
            var pos = ended ? 0 : (Number(v.currentTime) || 0);
            if (ended) {
                try { v.currentTime = 0; } catch (e) { /* 忽略 */ }
                try { if (a && a.src) a.currentTime = 0; } catch (e) { /* 忽略 */ }
            }
            WT.state = Object.assign({}, WT.state, { paused: false, position: pos, serverTime: serverNow() });
            syncPlayer(false);
        } else {
            var t = Number(v.currentTime) || 0;
            WT.state = Object.assign({}, WT.state, { paused: true, position: t, serverTime: serverNow() });
            try { v.pause(); } catch (e) { /* 忽略 */ }
            try { if (a) a.pause(); } catch (e) { /* 忽略 */ }
            setOverlay('');
            setStage('已暂停');
        }
        updatePlayButtonLabel();
        updateControlsEnabled();
        updateTimeUi();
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
                if (r.config) WT.config = r.config;
                if (tokenInput) { tokenInput.value = ''; tokenInput.dataset.dirty = ''; }
                updateTokenUi();
                updateToggleUi();
                wtNotify('已清除访问令牌', 2200);
                if (WT.config.enabled !== false) await wtSyncDrrrBinding(true);
            } finally {
                clearTokenBtn.disabled = false;
            }
        };
        var toggleBtn = el('wtToggle');
        if (toggleBtn) toggleBtn.onclick = async function () {
            var next = WT.config.enabled === false;
            toggleBtn.disabled = true;
            try {
                var r = await wtPost('/api/watch/connect', { enabled: next });
                if (!r || !r.ok) {
                    wtNotify('切换失败：' + ((r && r.error) || '未知错误'), 3200);
                    return;
                }
                if (r.config) WT.config = r.config;
                updateToggleUi();
                syncWatchMusicHold();
                if (!next) {
                    WT.bindSeq++;
                    WT.bindingBusy = false;
                    await wtLeaveRoom(true);
                    WT.binding = null;
                    WT.bindRetryAt = 0;
                    watchLockSet(null);
                    setNoRoom(false);
                    setBindingHint('一起看已关闭；点击右上角「开启一起看」可重新进入当前 DRRR 房间', false);
                    updateRoomUi();
                    wtNotify('一起看已关闭', 2200);
                } else {
                    wtNotify('一起看已开启', 2200);
                    var ok = await wtCheckHealth(true);
                    if (ok) await wtSyncDrrrBinding(true);
                    else setBindingHint(WT.config.locked === true
                        ? '同步服务暂不可用，请稍后重试或检查网络' : '同步服务不可用，请检查上方地址后点「保存并测试」重试', true);
                }
            } finally {
                toggleBtn.disabled = false;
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
        if (el('wtResync')) el('wtResync').onclick = function () { forceSyncToHost(); };
        var autoSyncCb = el('wtAutoSync');
        if (autoSyncCb) autoSyncCb.addEventListener('change', function () {
            if (WT.isHost) { autoSyncCb.checked = true; return; }
            setAutoSync(!!autoSyncCb.checked, { apply: true });
        });
        if (el('wtOverlay')) el('wtOverlay').onclick = userGesture;
        if (el('wtPlayBtn')) el('wtPlayBtn').onclick = async function () {
            if (!WT.state || !WT.state.video) return;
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
            var paused = !WT.state.paused;
            await submitState({ paused: paused, position: currentLocalTime() });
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
                    WT.endedKey = ''; WT.endedVersion = 0; WT.pendingGesture = false;
                    WT.state = Object.assign({}, WT.state, { position: pos, serverTime: serverNow() });
                    seekBoth(v, a, pos);
                    syncPlayer(false);
                    updatePlayButtonLabel();
                    updateControlsEnabled();
                    updateTimeUi();
                    return;
                }
                if (!WT.state || !WT.state.video) { syncPlayer(true); updateTimeUi(); return; }
                // 乐观更新：松手立即本地跳转并沿用当前房间暂停/播放状态，不等服务器 RTT。
                var savedState = WT.state, savedPrevVersion = WT.prevVersion;
                WT.endedKey = ''; WT.endedVersion = 0; WT.pendingGesture = false;
                var optimistic = Object.assign({}, WT.state, { position: pos, serverTime: serverNow() });
                WT.state = optimistic;
                seekBoth(v, a, pos);
                updatePlayButtonLabel();
                updateControlsEnabled();
                updateTimeUi();
                syncPlayer(true);
                var ok = await submitState({ position: pos });
                if (!ok && WT.state === optimistic) {
                    // 只有仍是本次乐观状态才回滚；期间若已重连/收到新状态则以权威状态为准。
                    WT.state = savedState;
                    WT.prevVersion = savedPrevVersion;
                    WT.endedKey = ''; WT.endedVersion = 0; WT.pendingGesture = false;
                    syncPlayer(true);
                    updateTimeUi();
                    updateControlsEnabled();
                    wtNotify('进度同步失败，已回到房间时间线', 3000);
                }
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
            if (!wrap) return;
            var fn = wrap.requestFullscreen || wrap.webkitRequestFullscreen;
            if (fn) { try { fn.call(wrap); } catch (e) { /* 忽略 */ } }
        };
        if (el('wtLoadSource')) el('wtLoadSource').onclick = loadSourceFromInput;
        if (el('wtSourceInput')) el('wtSourceInput').addEventListener('input', function () { el('wtSourceInput').dataset.dirty = '1'; });
        if (el('wtSourceInput')) el('wtSourceInput').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); loadSourceFromInput(); } });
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
                var ok = await submitState({ video: nextVideo, position: 0, paused: false, rate: 1 });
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
                if (WT.state && !WT.state.paused) syncPlayer(true);
            });
        });

        // 视频/音频事件
        var v = el('wtVideo'), a = el('wtAudio');
        if (v) {
            v.addEventListener('loadedmetadata', function () {
                updateTimeUi();
                if (WT.state && !WT.state.paused) syncPlayer(true);
            });
            v.addEventListener('canplay', function () { if (WT.state && !WT.state.paused) syncPlayer(false); });
            v.addEventListener('playing', onMediaPlaying);
            v.addEventListener('error', function () { onMediaError(); });
            v.addEventListener('ended', function () {
                if (WT.dragging) return;
                if (!WT.state || WT.state.paused || !WT.media) return;
                var endedKey = WT.media.key;
                if (WT.endedKey === endedKey) return;
                // 先锁存“本机已播完”，冻结本地播放器等房间状态确认；否则 500ms 校正在网络往返期间
                // 会用旧的 playing 时间线把 0 秒重新 seek 回片尾并 play，反复触发 ended → 鬼畜/重复提交暂停。
                WT.endedKey = endedKey;
                WT.endedVersion = Number(WT.state.version) || 0;
                WT.pendingGesture = false;
                try { v.pause(); } catch (e) { /* 忽略 */ }
                try { if (a) a.pause(); } catch (e) { /* 忽略 */ }
                try { v.currentTime = 0; } catch (e) { /* 忽略 */ }
                try { if (a && a.src) a.currentTime = 0; } catch (e) { /* 忽略 */ }
                v.playbackRate = 1;
                if (a) a.playbackRate = 1;
                stopVideoFrameKeepAlive();
                updateTimeUi();
                setOverlay('');
                setStage('已结束');
                if (canControl()) {
                    submitState({ paused: true, position: 0 }).then(function (ok) {
                        if (!ok && WT.endedKey === endedKey) {
                            // 上报失败时保持本地 00:00 冻结，宁可停在结尾也不要循环鬼畜；换片/重连会清锁存。
                            setOverlay('');
                            setStage('已结束');
                        }
                    }).catch(function () { /* submitState 内部已提示 */ });
                }
            });
        }
        if (a) {
            a.addEventListener('error', function () { onMediaError(); });
            a.addEventListener('playing', onMediaPlaying);
            a.addEventListener('loadedmetadata', function () {
                if (WT.state && WT.state.video && WT.state.video.kind === 'bilibili') {
                    // 首次可播时硬对齐，避免音画错位
                    syncPlayer(true);
                }
            });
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
                if (WT.state && WT.state.video && WT.state.video.kind === 'bilibili' && !WT.state.paused) syncPlayer(true);
            });
            return;
        }
        if (WT.state.video.kind === 'bilibili' && WT.retryKey !== key) {
            WT.retryKey = key;
            WT.resolveCache.delete(qualityPrefKey(WT.state.video.bvid, WT.state.video.cid));
            setTimeout(function () {
                if (!WT.state || !WT.state.video || mediaSourceKey(WT.state.video) !== mediaSourceKey(WT.media && WT.media.sourceVideo)) return;
                loadVideoFromState(WT.state.video, true).then(function () {
                    if (WT.state && !WT.state.paused) syncPlayer(true);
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
        WT.membersOpen = true;
        WT.membersSig = '';
        setHashOpen();
        var mask = el('watchMask');
        if (mask) {
            mask.classList.add('open');
            restoreFloatPos();
            restoreFloatSize();
        }
        startDanmakuLoop();
        startContextPoll();
        await wtLoadState(true);
        syncWatchMusicHold();
        updateToggleUi();
        updateConfigUi();
        if (WT.config.enabled === false) {
            await wtSyncDrrrBinding(false);
            updateRoomUi();
            return;
        }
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
        wtLeaveRoom(true);
        watchLockSet(null);
        WT.promptBusy = false;
        updateRoomUi();
        syncWatchMusicHold();
    }

    function init() {
        if (WT.inited) return;
        WT.inited = true;
        ensureModal();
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
            }
        });
    }

    window.WatchTogether = {
        init: init,
        open: function () { return openModal(true); },
        close: closeModal,
        isMusicSuppressed: function () { return WT.musicHold === true; },
        _state: WT
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
