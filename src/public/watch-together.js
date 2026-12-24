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
    var FLOAT_MIN_W = 240;
    var FLOAT_MAX_W = 1200;
    var TICK_MS = 500;
    var PING_MS = 10000;
    var CONTEXT_POLL_MS = 1000;
    var BIND_RETRY_MS = 5000;

    var WT = {
        inited: false,
        modalEl: null,
        modalOpen: false,
        config: { syncUrl: '', nickname: '', lastRoomId: '', enabled: true, hasAccessToken: false, locked: false },
        healthOk: false,
        lock: null,
        lockLoaded: false,
        promptBusy: false,
        switchDeclined: '',
        peekCache: new Map(),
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
        state: null,
        prevVersion: 0,
        members: [],
        chat: [],
        es: null,
        connected: false,
        offset: 0,
        offsetSamples: [],
        tickTimer: null,
        pingTimer: null,
        media: null,
        loadedKey: '',
        loadSeq: 0,
        resolveCache: new Map(),
        qualityPref: new Map(),
        retryKey: '',
        volume: 0.8,
        muted: false,
        dragging: false,
        pendingGesture: false,
        stage: '空闲',
        syncBusy: false
    };

    function el(id) { return document.getElementById(id); }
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
            '        <div class="wt-main">' +
            '          <div class="wt-stage">' +
            '            <div class="wt-video-wrap" id="wtVideoWrap">' +
            '              <video id="wtVideo" playsinline preload="auto"></video>' +
            '              <audio id="wtAudio" preload="auto"></audio>' +
            '              <div class="wt-overlay" id="wtOverlay">等待房主选择视频</div>' +
            '            </div>' +
            '            <div class="wt-controls">' +
            '              <button type="button" id="wtPickToggle" class="wt-pick-toggle" aria-expanded="false" title="展开/收起点播栏">＋ 点播</button>' +
            '              <button type="button" id="wtResync" title="按服务端时间线重新对齐本机播放">同步</button>' +
            '              <button type="button" id="wtPlayBtn" disabled title="播放">▶</button>' +
            '              <input type="range" id="wtSeek" min="0" max="1000" step="1" value="0" disabled>' +
            '              <span class="wt-time" id="wtTime">00:00 / 00:00</span>' +
            '              <span class="wt-vol-group">' +
            '                <button type="button" id="wtMuteBtn" title="静音">🔊</button>' +
            '                <input type="range" id="wtVolume" min="0" max="1" step="0.01" value="0.8" title="音量">' +
            '              </span>' +
            '              <button type="button" id="wtFullBtn" title="全屏">⛶</button>' +
            '            </div>' +
            '            <div class="wt-pick-box" id="wtPickBox" hidden>' +
            '              <div class="wt-source" id="wtSourceRow">' +
            '                <div class="wt-source-main">' +
            '                  <input type="text" id="wtSourceInput" placeholder="粘贴 mp4 / HLS 直链，或 B 站链接 / BV 号" autocomplete="off" spellcheck="false">' +
            '                  <button type="button" id="wtLoadSource" class="primary">播放此链接</button>' +
            '                </div>' +
            '                <div class="wt-source-actions">' +
            '                  <button type="button" id="wtReloadBili" hidden title="重新向 B 站获取播放地址">重新解析</button>' +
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

    async function wtPeekRoom(roomId) {
        if (!roomId) return null;
        var cached = WT.peekCache.get(roomId);
        if (cached && Date.now() - cached.at < 4000) return cached.result;
        var r = await wtGet('/api/watch/drrr/peek?drrrRoomId=' + encodeURIComponent(roomId) + '&_=' + Date.now());
        var res = (r && r.ok) ? r : null;
        WT.peekCache.set(roomId, { at: Date.now(), result: res });
        return res;
    }

    function lockedVideoActive(lock) {
        return !!(lock && WT.roomId && WT.binding && WT.binding.drrrRoomId === lock.drrrRoomId && WT.state && WT.state.video);
    }

    async function wtSwitchLockToRoom(room, reason) {
        watchLockSet({
            drrrRoomId: room.roomId,
            drrrRoomName: room.roomName || 'DRRR 房间',
            memberName: room.name || '',
            lockedAt: Date.now()
        });
        WT.switchDeclined = '';
        WT.bindRetryAt = 0;
        await wtLeaveRoom(true);
        WT.peekCache.clear();
        if (reason) wtNotify(reason, 2600);
        await wtSyncDrrrBinding(true);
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
                return;
            }
            if (!r || !r.ok) {
                WT.binding = { key: key, drrrRoomId: ctx.roomId, drrrRoomName: ctx.roomName, memberName: ctx.name, syncUrl: WT.config.syncUrl };
                WT.bindRetryAt = Date.now() + BIND_RETRY_MS;
                var err = (r && r.error) || '未知错误';
                setBindingHint('加入锁定房间「' + ctx.roomName + '」的一起看失败：' + err + '（稍后自动重试）', true);
                if (force) wtNotify('一起看连接失败：' + err, 3600);
                return;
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
        } catch (e) {
            if (seq !== WT.bindSeq) return;
            WT.binding = { key: key, drrrRoomId: ctx.roomId, drrrRoomName: ctx.roomName, memberName: ctx.name, syncUrl: WT.config.syncUrl };
            WT.bindRetryAt = Date.now() + BIND_RETRY_MS;
            setBindingHint('加入一起看失败：' + ((e && e.message) || e) + '（稍后自动重试）', true);
            if (force) wtNotify('一起看连接失败');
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
            WT.switchDeclined = '';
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

        // 当前查看账号进入另一个 DRRR 房间：参考点歌房间锁——
        // 已有一起看视频或新房间有视频时询问（默认保持锁定不打断播放）；两边都没视频才自动跟随。
        // 尚未连上锁定房间（不知道其中是否有视频）时先完成锁定房间绑定，下一轮再判断。
        var lockBoundWithState = !!(WT.roomId && WT.binding && WT.binding.drrrRoomId === lock.drrrRoomId && WT.state);
        var otherRoom = !!(active.inRoom && active.roomId && active.roomId !== lock.drrrRoomId);
        if (otherRoom && lockBoundWithState) {
            var declineKey = String(active.accountId || '') + '|' + active.roomId;
            if (WT.switchDeclined !== declineKey) {
                if (WT.promptBusy) return;
                WT.promptBusy = true;
                try {
                    var lockedHasVideo = lockedVideoActive(lock);
                    var otherInfo = null;
                    if (!lockedHasVideo) {
                        otherInfo = await wtPeekRoom(active.roomId);
                        var curLock0 = watchLockRead();
                        if (!WT.modalOpen || !curLock0 || curLock0.drrrRoomId !== lock.drrrRoomId) return;
                        // 查询失败（网络/同步服务暂时不可用）不视为“无视频”，保持锁定等待下一轮
                        if (!otherInfo) return;
                    }
                    var otherHasVideo = !!(otherInfo && otherInfo.hasVideo);
                    var stillActive = readDrrrContext();
                    if (!stillActive.ready || !stillActive.inRoom || stillActive.roomId !== active.roomId) return;
                    if (lockedHasVideo || otherHasVideo) {
                        var lockedName = lock.drrrRoomName || lock.drrrRoomId;
                        var otherName = active.roomName || active.roomId;
                        var msg;
                        if (lockedHasVideo && otherHasVideo) {
                            msg = '当前一起看已锁定房间【' + lockedName + '】并正在播放视频；\n当前 DRRR 房间【' + otherName + '】的一起看也正在播放视频。\n是否解除锁定并切换到当前房间？取消将保持锁定，当前播放不会中断。';
                        } else if (lockedHasVideo) {
                            msg = '当前一起看已锁定房间【' + lockedName + '】并正在播放视频。\n是否解除锁定并切换到当前 DRRR 房间【' + otherName + '】的一起看？取消将保持锁定，当前播放不会中断。';
                        } else {
                            msg = '当前 DRRR 房间【' + otherName + '】的一起看正在播放视频。\n是否解除锁定并切换到当前房间？取消将保持在锁定房间【' + lockedName + '】。';
                        }
                        var ok = await wtConfirm(msg, { title: '切换一起看房间？', okText: '解除并切换', cancelText: '保持当前' });
                        var curLock1 = watchLockRead();
                        if (!WT.modalOpen || !curLock1 || curLock1.drrrRoomId !== lock.drrrRoomId) return;
                        if (!ok) {
                            WT.switchDeclined = declineKey;
                            updateLockUi();
                        } else {
                            var afterPrompt = readDrrrContext();
                            if (!afterPrompt.ready || !afterPrompt.inRoom || afterPrompt.roomId !== active.roomId) return;
                            await wtSwitchLockToRoom({
                                roomId: active.roomId,
                                roomName: active.roomName,
                                name: active.name
                            }, '已切换到当前 DRRR 房间的一起看');
                            return;
                        }
                    } else {
                        await wtSwitchLockToRoom({
                            roomId: active.roomId,
                            roomName: active.roomName,
                            name: active.name
                        }, '');
                        return;
                    }
                } finally {
                    WT.promptBusy = false;
                }
            }
        } else if (!otherRoom && WT.switchDeclined) {
            WT.switchDeclined = '';
        }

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
        stopSyncTimers();
        closeStream();
        stopMedia();
        WT.roomId = ''; WT.memberId = ''; WT.memberKey = ''; WT.hostToken = '';
        WT.isHost = false; WT.state = null; WT.prevVersion = 0; WT.members = []; WT.chat = [];
        WT.loadedKey = ''; WT.media = null; WT.loadSeq++;
        WT.binding = null;
        WT.bindRetryAt = 0;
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
        WT.roomId = sess.roomId;
        WT.memberId = sess.memberId;
        WT.memberKey = sess.memberKey;
        WT.hostToken = sess.hostToken || '';
        WT.isHost = !!sess.isHost;
        WT.state = null; WT.prevVersion = 0; WT.members = []; WT.chat = [];
        WT.loadedKey = ''; WT.media = null; WT.offsetSamples = [];
        WT.retryKey = ''; WT.stage = '空闲';
        WT.resolveCache = new Map();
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
            WT.connected = true;
            startSyncTimer();
            updateRoomUi();
            measureOffset();
            startPingTimer();
        };
        es.onerror = function () {
            if (WT.es !== es) return;
            WT.connected = false;
            clearLocalVideoForEmptyRoom('同步连接已断开，已停止播放并清除视频');
            updateRoomUi();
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
                var onlineCount = 0;
                for (var i = 0; i < list.length; i++) if (list[i] && list[i].online) onlineCount++;
                if (!onlineCount && WT.roomId) {
                    clearLocalVideoForEmptyRoom('房间已无人，已停止播放并清除视频');
                }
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
        if (WT.state && WT.members && WT.members.length) {
            var me = WT.members.find(function (m) { return m && m.id === WT.memberId; });
            if (me) {
                WT.isHost = WT.state.host === WT.memberId;
                if (!WT.isHost) WT.hostToken = '';
            }
        }
    }

    function canControl() {
        if (!WT.state) return false;
        return WT.isHost || WT.state.controlPolicy === 'everyone';
    }

    function updateBadges() {
        var role = el('wtRoleBadge');
        if (role) {
            var everyone = WT.state && WT.state.controlPolicy === 'everyone';
            role.textContent = WT.isHost ? '房主' : (everyone ? '观众（可控制）' : '观众');
            role.classList.toggle('wt-badge-host', WT.isHost);
        }
        var online = el('wtOnlineBadge');
        if (online) {
            var n = 0;
            for (var i = 0; i < WT.members.length; i++) if (WT.members[i] && WT.members[i].online) n++;
            online.textContent = n + ' 人在线';
        }
    }

    function updateRoomUi() {
        updateLockUi();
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
            var title = ctxName || (WT.state && WT.state.title ? WT.state.title : '');
            label.textContent = title || '未命名房间';
        }
        var stat = el('wtStatus');
        if (stat) stat.textContent = WT.connected ? '已连接' : '重连中…';
        var skew = el('wtSkew');
        if (skew) skew.textContent = Math.round(WT.offset) + ' ms';
        var stage = el('wtSyncStage');
        if (stage) stage.textContent = WT.stage || '空闲';
        var ver = el('wtVersion');
        if (ver) ver.textContent = String(WT.state ? WT.state.version : 0);
        updateBadges();
        updateControlsEnabled();
    }

    function updateControlsEnabled() {
        var can = canControl();
        var hasVideo = !!(WT.state && WT.state.video);
        if (el('wtSourceInput')) el('wtSourceInput').disabled = !can;
        if (el('wtLoadSource')) el('wtLoadSource').disabled = !can || !!(el('wtLoadSource').dataset.busy);
        if (el('wtPlayBtn')) el('wtPlayBtn').disabled = !hasVideo;
        if (el('wtSeek')) el('wtSeek').disabled = !hasVideo || !can;
        updatePlayButtonLabel();
    }

    function updatePlayButtonLabel() {
        var btn = el('wtPlayBtn');
        if (!btn) return;
        if (!WT.state || !WT.state.video) { btn.textContent = '▶'; btn.title = '播放'; return; }
        var paused = !!WT.state.paused;
        btn.textContent = paused ? '▶' : '⏸';
        if (canControl()) btn.title = paused ? '播放' : '暂停';
        else btn.title = paused ? '播放（观众本地同步）' : '暂停（观众本地同步）';
    }

    async function submitState(patch) {
        if (!WT.roomId) return false;
        if (!canControl()) { wtNotify('当前房间只有房主可以控制播放'); return false; }
        var body = { memberId: WT.memberId, key: WT.memberKey };
        if (WT.hostToken) body.token = WT.hostToken;
        for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) body[k] = patch[k];
        var r = await wtPost('/api/watch/rooms/' + encodeURIComponent(WT.roomId) + '/state', body);
        if (!r || !r.ok) {
            wtNotify('控制失败：' + ((r && r.error) || '未知错误'));
            return false;
        }
        if (r.state) wtApplyState(r.state);
        return true;
    }

    function mediaSourceKey(video) {
        if (!video) return '';
        if (video.kind === 'url') return 'url:' + video.url;
        return 'bili:' + video.bvid + ':' + (video.cid || 0);
    }

    function qualityPrefKey(bvid, cid) { return String(bvid) + ':' + String(cid || 0); }

    async function wtApplyState(st) {
        if (!st || !st.roomId || st.roomId !== WT.roomId) return;
        var versionChanged = st.version !== WT.prevVersion;
        var prevVideoKey = mediaSourceKey(WT.state && WT.state.video);
        WT.state = st;
        WT.prevVersion = st.version;
        if (Array.isArray(st.members)) WT.members = st.members;
        syncHostFromMembers();
        updateRoomUi();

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
            syncPlayer(versionChanged);
        }
        updateControlsEnabled();
    }

    // ---------------- 播放器：加载源 / 代理 / 同步 ----------------

    function stopMedia() {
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
    }

    /** 房间无人或同步连接断开：立即停止缓冲/下载并清除本地视频，等重新连上后由服务端 state 恢复 */
    function clearLocalVideoForEmptyRoom(reason) {
        var hadVideo = !!(WT.media || WT.loadedKey || (WT.state && WT.state.video));
        stopSyncTimer();
        stopMedia();
        WT.loadedKey = '';
        WT.media = null;
        WT.loadSeq++;
        WT.resolveCache = new Map();
        if (WT.state && WT.state.video) {
            WT.state = Object.assign({}, WT.state, { video: null });
        }
        if (!hadVideo) return;
        renderQualitySelect(null);
        setOverlay(reason || '房间已无人，已停止播放并清除视频');
        setSourceHint('房间已无人：已停止缓存并清除视频。');
        setStage('空闲');
        updateControlsEnabled();
        updateTimeUi();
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

    async function loadVideoFromState(video, force) {
        if (!video) return;
        var seq = ++WT.loadSeq;
        var v = el('wtVideo'), a = el('wtAudio');
        if (!v || !a) return;
        setStage('加载中…');
        setOverlay('正在加载视频…');
        v.pause(); a.pause();
        var srcKey = mediaSourceKey(video);
        if (force) WT.resolveCache.delete(video.kind === 'bilibili' ? qualityPrefKey(video.bvid, video.cid) : '');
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
                setSourceHint('正在播放直链：' + (video.title || url));
            } else if (video.kind === 'bilibili') {
                var result = await resolveBilibili(video, seq);
                if (!result || seq !== WT.loadSeq) return;
                var qualities = result.qualities || [];
                if (!qualities.length) throw new Error('没有可用清晰度');
                var prefKey = qualityPrefKey(result.bvid, result.cid);
                var qid = WT.qualityPref.get(prefKey);
                var q = qualities.find(function (x) { return x.id === qid; }) || qualities[qualities.length - 1];
                if (seq !== WT.loadSeq) return;
                WT.media = {
                    sourceVideo: video,
                    key: srcKey + ':q' + q.id,
                    kind: 'bilibili',
                    title: result.title || video.title || video.bvid,
                    videoUrl: proxyUrl(q.url, 'https://www.bilibili.com/'),
                    audioUrl: q.audioUrl ? proxyUrl(q.audioUrl, 'https://www.bilibili.com/') : '',
                    duration: Number(result.duration || video.duration) || 0,
                    referer: 'https://www.bilibili.com/',
                    qualityId: q.id
                };
                renderQualitySelect(result);
                setSourceHint('正在播放 B 站：' + (result.title || video.bvid) + '（' + (q.label || q.id) + '，经本机代理直连 B 站 CDN）');
            } else {
                throw new Error('不支持的视频类型');
            }
        } catch (e) {
            if (seq !== WT.loadSeq) return;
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
        v.pause(); a.pause();
        v.muted = !!WT.media.audioUrl;
        try { v.removeAttribute('src'); v.load(); } catch (e) { /* 忽略 */ }
        try { a.removeAttribute('src'); a.load(); } catch (e) { /* 忽略 */ }
        v.src = WT.media.videoUrl;
        if (WT.media.audioUrl) a.src = WT.media.audioUrl;
        try { v.load(); } catch (e) { /* 忽略 */ }
        if (WT.media.audioUrl) { try { a.load(); } catch (e) { /* 忽略 */ } }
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

    function syncPlayer(hard) {
        var st = WT.state;
        var media = WT.media;
        var v = el('wtVideo'), a = el('wtAudio');
        if (!st || !st.video || !media || !v) return;
        var hasAudio = !!media.audioUrl;
        var during = (isFinite(v.duration) && v.duration > 0) ? v.duration : (media.duration || 0);
        var expected = expectedPosition(st, during);

        if (st.paused) {
            try { v.pause(); } catch (e) { /* 忽略 */ }
            if (a) { try { a.pause(); } catch (e) { /* 忽略 */ } }
            if (v) v.playbackRate = 1;
            if (a) a.playbackRate = 1;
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
        var cur = v.currentTime || 0;
        var diff = expected - cur;
        var abs = Math.abs(diff);
        if (hard || abs > 2) {
            if (abs > 0.08) seekBoth(v, a, expected);
            v.playbackRate = 1;
            if (a) a.playbackRate = 1;
            setStage(hard ? '硬对齐' : '重新对齐');
        } else if (abs > 0.5) {
            seekBoth(v, a, expected);
            v.playbackRate = 1;
            if (a) a.playbackRate = 1;
            setStage('对齐');
        } else {
            var rate = 1;
            if (abs > 0.08) rate = Math.max(0.95, Math.min(1.05, 1 + diff * 0.05));
            v.playbackRate = rate;
            if (a) a.playbackRate = rate;
            setStage(rate === 1 ? '同步中' : '微调追平');
        }

        // 独立音轨（B 站 DASH）跟随视频进度
        if (hasAudio && a && a.src) {
            if (a.readyState >= 1) {
                var adiff = (v.currentTime || 0) - a.currentTime;
                if (Math.abs(adiff) > 0.3) { try { a.currentTime = v.currentTime || 0; } catch (e) { /* 忽略 */ } }
                a.playbackRate = v.playbackRate;
            }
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
            seek.disabled = !canControl() || !WT.state || !WT.state.video;
            if (max > 0) seek.value = String(Math.max(0, Math.min(1000, Math.round(cur / dur * 1000))));
        }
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
        if (!WT.roomId) return;
        var t0 = Date.now();
        var r = await wtGet('/api/watch/time?_=' + t0);
        var t2 = Date.now();
        if (!r || !r.ok || typeof r.time !== 'number') return;
        var t1 = r.time;
        var rtt = t2 - t0;
        var offset = t1 - (t0 + t2) / 2;
        WT.offsetSamples.push({ rtt: rtt, offset: offset, at: t2 });
        if (WT.offsetSamples.length > 8) WT.offsetSamples.shift();
        var best = WT.offsetSamples.slice().sort(function (a, b) { return a.rtt - b.rtt; })[0];
        if (best) WT.offset = best.offset;
        var skew = el('wtSkew');
        if (skew) skew.textContent = Math.round(WT.offset) + ' ms';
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

    // ---------------- 界面事件绑定 ----------------

    function bindUi() {
        var closeX = el('wtCloseX');
        if (closeX) {
            closeX.addEventListener('click', closeModal);
            closeX.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); closeModal(); } });
        }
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
                if (!next) {
                    WT.bindSeq++;
                    WT.bindingBusy = false;
                    await wtLeaveRoom(true);
                    WT.binding = null;
                    WT.bindRetryAt = 0;
                    watchLockSet(null);
                    WT.switchDeclined = '';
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
        if (el('wtResync')) el('wtResync').onclick = function () {
            if (!WT.state || !WT.state.video) return;
            syncPlayer(true);
            if (WT.state && !WT.state.paused && canControl()) submitState({ position: currentLocalTime() });
        };
        if (el('wtOverlay')) el('wtOverlay').onclick = userGesture;
        if (el('wtPlayBtn')) el('wtPlayBtn').onclick = async function () {
            if (!WT.state || !WT.state.video) return;
            if (!canControl()) {
                // 观众：只做本地同步/尝试播放，不改房间状态
                userGesture();
                return;
            }
            var paused = !WT.state.paused;
            await submitState({ paused: paused, position: currentLocalTime() });
        };
        var seek = el('wtSeek');
        if (seek) {
            seek.addEventListener('input', function () {
                WT.dragging = true;
                var v = el('wtVideo');
                var dur = (v && isFinite(v.duration) && v.duration > 0) ? v.duration : (WT.media && WT.media.duration || 0);
                if (dur > 0) {
                    var pos = (Number(seek.value) / 1000) * dur;
                    var te = el('wtTime');
                    if (te) te.textContent = fmtTime(pos) + ' / ' + fmtTime(dur);
                }
            });
            seek.addEventListener('change', async function () {
                WT.dragging = false;
                var v = el('wtVideo');
                var dur = (v && isFinite(v.duration) && v.duration > 0) ? v.duration : (WT.media && WT.media.duration || 0);
                if (!(dur > 0)) return;
                var pos = (Number(seek.value) / 1000) * dur;
                if (canControl()) {
                    await submitState({ position: pos });
                } else {
                    // 观众不能改房间进度，回弹到服务端时间线
                    syncPlayer(true);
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
        if (el('wtQuality')) el('wtQuality').addEventListener('change', function () {
            if (!WT.state || !WT.state.video || WT.state.video.kind !== 'bilibili') return;
            var key = qualityPrefKey(WT.state.video.bvid, WT.state.video.cid);
            WT.qualityPref.set(key, Number(el('wtQuality').value));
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
            v.addEventListener('error', function () { onMediaError(); });
            v.addEventListener('ended', function () {
                try { v.currentTime = 0; } catch (e) { /* 忽略 */ }
                try { if (a && a.src) a.currentTime = 0; } catch (e) { /* 忽略 */ }
                updateTimeUi();
                if (WT.isHost && WT.state && !WT.state.paused) {
                    submitState({ paused: true, position: 0 });
                }
            });
        }
        if (a) {
            a.addEventListener('error', function () { onMediaError(); });
            a.addEventListener('loadedmetadata', function () {
                if (WT.state && WT.state.video && WT.state.video.kind === 'bilibili') {
                    // 首次可播时硬对齐，避免音画错位
                    syncPlayer(true);
                }
            });
        }
    }

    function onMediaError() {
        if (!WT.media || !WT.state || !WT.state.video) return;
        var key = WT.media.key;
        var msg = '播放失败：可能是链接失效、源站防盗链或浏览器不支持该格式。';
        setSourceHint(msg);
        setOverlay('播放失败');
        setStage('播放失败');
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

    async function openModal() {
        ensureModal();
        if (WT.modalOpen) { await wtSyncDrrrBinding(false); return; }
        WT.modalOpen = true;
        WT.switchDeclined = '';
        WT.peekCache.clear();
        setHashOpen();
        var mask = el('watchMask');
        if (mask) {
            mask.classList.add('open');
            restoreFloatPos();
            restoreFloatSize();
        }
        startContextPoll();
        await wtLoadState(true);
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
        setPickOpen(false);
        wtLeaveRoom(true);
        watchLockSet(null);
        WT.switchDeclined = '';
        WT.promptBusy = false;
        WT.peekCache.clear();
        updateRoomUi();
    }

    function init() {
        if (WT.inited) return;
        WT.inited = true;
        ensureModal();
        var btn = el('btnWatch');
        if (btn) btn.onclick = function () { openModal(); };
        var btn2 = el('btnWatchTop');
        if (btn2) btn2.onclick = function () { openModal(); };
        if (hashWantsOpen()) {
            openModal();
        }
        window.addEventListener('hashchange', function () {
            if (hashWantsOpen()) openModal();
        });
    }

    window.WatchTogether = {
        init: init,
        open: openModal,
        close: closeModal,
        _state: WT
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
