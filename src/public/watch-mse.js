/* ============================================================
   Denpara 一起看 —— B 站 DASH → MSE 轻量播放层（零依赖、独立模块）
   - 把同一个 B 站 DASH 的视频轨（AVC）与音频轨（AAC）分别喂进同一个 MediaSource
     的两个 SourceBuffer，由单个 <video> 统一输出音画；Chromium 不会再按“无音轨纯视频”
     在后台标签页暂停画面，也不存在独立 <audio> 追进度的问题。
   - 输入：后端 /api/watch/resolve 返回的 quality 元数据（已含 mimeType/codecs/SegmentBase），
     以及经本机 /api/watch/proxy 代理后的主/备用 URL（带 Range）。
   - 加载器按 sidx 把时间映射到 moof+mdat 分片，只缓冲当前播放位置前方一段；暂停/切走不丢已缓冲，
     拖动/硬 seek 时中止旧请求并从目标分片重新预取；定期 remove 已播放旧缓存控制内存。
   - 失败时通过 onError 通知上层回退到原有原生双轨播放，不阻塞直接链接与不支持 MSE 的浏览器。
   ============================================================ */
(function (global) {
    'use strict';

    var TICK_MS = 250;
    var BUFFER_AHEAD_SEC = 24;
    var KEEP_BEHIND_SEC = 20;
    var SEEK_DEBOUNCE_MS = 80;
    var OPEN_TIMEOUT_MS = 15000;
    var END_STREAM_FAIL_MAX = 20;

    function abortError(message) {
        var e = new Error(message || '操作已取消');
        e.name = 'AbortError';
        return e;
    }

    function toUint8(input) {
        if (input instanceof Uint8Array) return input;
        if (typeof ArrayBuffer !== 'undefined') {
            if (input instanceof ArrayBuffer) return new Uint8Array(input);
            if (input && input.buffer instanceof ArrayBuffer) {
                return new Uint8Array(input.buffer, input.byteOffset || 0, input.byteLength);
            }
        }
        throw new Error('无效的 DASH 缓冲区');
    }

    function fourcc(u8, offset) {
        return String.fromCharCode(u8[offset], u8[offset + 1], u8[offset + 2], u8[offset + 3]);
    }

    /**
     * 解析 ISO BMFF 的 sidx box，返回分片绝对字节区间与时间区间。
     * @param {ArrayBuffer|Uint8Array} input indexRange 返回的字节（可带前缀 box）
     * @param {number} [baseOffset] 该缓冲区首字节在完整文件中的偏移（即 indexRange 起点）
     */
    function parseSidx(input, baseOffset) {
        var u8 = toUint8(input);
        var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
        if (u8.byteLength < 12) throw new Error('DASH 索引过短');
        var off = 0, boxStart = -1, boxSize = 0;
        while (off + 8 <= u8.byteLength) {
            var size = dv.getUint32(off, false);
            var type = fourcc(u8, off + 4);
            var header = 8;
            if (size === 1) {
                if (off + 16 > u8.byteLength) break;
                size = Number(dv.getBigUint64(off + 8, false));
                header = 16;
            } else if (size === 0) {
                size = u8.byteLength - off;
            }
            if (!isFinite(size) || size < header || off + size > u8.byteLength) break;
            if (type === 'sidx') {
                boxStart = off;
                boxSize = size;
                break;
            }
            off += size;
        }
        if (boxStart < 0) throw new Error('DASH 索引中缺少 sidx');
        var p = boxStart + 8;
        var version = u8[p];
        p += 4; // version + flags
        p += 4; // reference_ID
        var timescale = dv.getUint32(p, false) >>> 0;
        p += 4;
        if (!timescale) throw new Error('sidx timescale 无效');
        var ept, firstOffset;
        if (version === 0) {
            ept = dv.getUint32(p, false) >>> 0;
            p += 4;
            firstOffset = dv.getUint32(p, false) >>> 0;
            p += 4;
        } else if (version === 1) {
            ept = Number(dv.getBigUint64(p, false));
            p += 8;
            firstOffset = Number(dv.getBigUint64(p, false));
            p += 8;
        } else {
            throw new Error('不支持的 sidx 版本：' + version);
        }
        if (p + 4 > boxStart + boxSize) throw new Error('sidx 头部不完整');
        p += 2; // reserved
        var count = dv.getUint16(p, false);
        p += 2;
        if (!count || p + count * 12 > boxStart + boxSize) throw new Error('sidx 分片表无效');
        var mem = Number(baseOffset || 0) + boxStart + boxSize + firstOffset;
        var time = ept;
        var segments = [];
        for (var i = 0; i < count; i++) {
            var w = dv.getUint32(p, false);
            p += 4;
            var dur = dv.getUint32(p, false);
            p += 4;
            p += 4; // SAP 信息
            var refSize = w & 0x7fffffff;
            if (!refSize) throw new Error('sidx 分片长度为 0');
            segments.push({
                start: mem,
                end: mem + refSize - 1,
                startTime: time / timescale,
                duration: dur / timescale
            });
            mem += refSize;
            time += dur;
        }
        return {
            timescale: timescale,
            earliestPresentationTime: ept,
            firstOffset: firstOffset,
            anchor: Number(baseOffset || 0) + boxStart + boxSize + firstOffset,
            totalDuration: (time - ept) / timescale,
            segments: segments
        };
    }

    function mimeWithCodecs(mimeType, codecs) {
        var base = String(mimeType || '').trim();
        if (!base) return '';
        if (/codecs\s*=/i.test(base)) return base;
        var c = String(codecs || '').replace(/["']/g, '').trim();
        return c ? base + '; codecs="' + c + '"' : base;
    }

    function resolveTypes(info) {
        var MS = global.MediaSource;
        if (!MS || typeof MS.isTypeSupported !== 'function') return null;
        if (!info || !info.segmentBase) return null;
        var audio = info.audio;
        if (!audio || !audio.url || !audio.segmentBase) return null;
        var videoType = mimeWithCodecs(info.mimeType || 'video/mp4', info.codecs);
        var audioType = mimeWithCodecs(audio.mimeType || 'audio/mp4', audio.codecs);
        if (!videoType || !audioType) return null;
        try {
            if (!MS.isTypeSupported(videoType) || !MS.isTypeSupported(audioType)) return null;
        } catch (e) { return null; }
        return { videoType: videoType, audioType: audioType };
    }

    function canPlay(info) {
        return !!resolveTypes(info);
    }

    function cleanUrls(list) {
        var out = [];
        var arr = Array.isArray(list) ? list : [];
        for (var i = 0; i < arr.length; i++) {
            var u = String(arr[i] || '').trim();
            if (u && out.indexOf(u) < 0) out.push(u);
        }
        return out;
    }

    function waitIdle(sb) {
        if (!sb.updating) return Promise.resolve();
        return new Promise(function (resolve, reject) {
            var done = false;
            function cleanup() { sb.removeEventListener('updateend', onEnd); sb.removeEventListener('error', onError); }
            function onEnd() { if (done) return; done = true; cleanup(); resolve(); }
            function onError() { if (done) return; done = true; cleanup(); reject(sb.error || new Error('SourceBuffer 错误')); }
            sb.addEventListener('updateend', onEnd);
            sb.addEventListener('error', onError);
        });
    }

    function appendBuffer(sb, data) {
        return new Promise(function (resolve, reject) {
            var done = false;
            function cleanup() { sb.removeEventListener('updateend', onEnd); sb.removeEventListener('error', onError); }
            function onEnd() { if (done) return; done = true; cleanup(); resolve(); }
            function onError() { if (done) return; done = true; cleanup(); reject(sb.error || new Error('SourceBuffer 追加失败')); }
            sb.addEventListener('updateend', onEnd);
            sb.addEventListener('error', onError);
            try { sb.appendBuffer(data); } catch (e) { if (!done) { done = true; cleanup(); reject(e); } }
        });
    }

    function removeBuffer(sb, start, end) {
        return new Promise(function (resolve, reject) {
            var done = false;
            function cleanup() { sb.removeEventListener('updateend', onEnd); sb.removeEventListener('error', onError); }
            function onEnd() { if (done) return; done = true; cleanup(); resolve(); }
            function onError() { if (done) return; done = true; cleanup(); reject(sb.error || new Error('SourceBuffer 移除失败')); }
            sb.addEventListener('updateend', onEnd);
            sb.addEventListener('error', onError);
            try { sb.remove(start, end); } catch (e) { if (!done) { done = true; cleanup(); reject(e); } }
        });
    }

    /** 取 SourceBuffer 实际已缓冲区间末尾；用于把 MediaSource.duration 对齐到真实末尾。 */
    function bufferedEndOf(sb) {
        if (!sb) return 0;
        var b;
        try { b = sb.buffered; } catch (e) { return 0; }
        if (!b || !b.length) return 0;
        var end = Number(b.end(b.length - 1));
        return isFinite(end) && end > 0 ? end : 0;
    }

    function DashMsePlayer(opts) {
        opts = opts || {};
        if (!opts.video) throw new Error('缺少 video 元素');
        this.video = opts.video;
        this.info = opts.info || {};
        this.videoUrls = cleanUrls(opts.videoUrls);
        this.audioUrls = cleanUrls(opts.audioUrls);
        this.duration = Number(opts.duration) || 0;
        this.bufferAheadSec = Number(opts.bufferAheadSec) > 0 ? Number(opts.bufferAheadSec) : BUFFER_AHEAD_SEC;
        this.keepBehindSec = Number(opts.keepBehindSec) > 0 ? Number(opts.keepBehindSec) : KEEP_BEHIND_SEC;
        this.tickMs = Number(opts.tickMs) > 0 ? Number(opts.tickMs) : TICK_MS;
        this.openTimeoutMs = Number(opts.openTimeoutMs) > 0 ? Number(opts.openTimeoutMs) : OPEN_TIMEOUT_MS;
        this.fetchImpl = opts.fetchImpl || (typeof global.fetch === 'function' ? global.fetch.bind(global) : null);
        this.URLImpl = opts.URLImpl || global.URL;
        this.AbortCtor = opts.AbortController || global.AbortController;
        this.onError = typeof opts.onError === 'function' ? opts.onError : function () { };
        this._destroyed = false;
        this._failed = false;
        this._initialized = false;
        this._timer = null;
        this._seekTimer = null;
        this._streamEnded = false;
        this._endAttempts = 0;
        this._evicting = false;
        this.mediaSource = null;
        this.objectUrl = '';
        this.videoTrack = null;
        this.audioTrack = null;
        this._onSeeking = null;
    }

    DashMsePlayer.prototype._abortTrack = function (track) {
        if (!track || !Array.isArray(track.ctrls)) return;
        var list = track.ctrls.slice();
        track.ctrls.length = 0;
        for (var i = 0; i < list.length; i++) { try { list[i].abort(); } catch (e) { /* 忽略 */ } }
    };

    DashMsePlayer.prototype._openMediaSource = function () {
        var self = this;
        var MS = global.MediaSource;
        return new Promise(function (resolve, reject) {
            var ms;
            try { ms = new MS(); } catch (e) { reject(e); return; }
            self.mediaSource = ms;
            var url;
            try { url = self.URLImpl.createObjectURL(ms); } catch (e) { reject(e); return; }
            self.objectUrl = url;
            var done = false;
            var timer = null;
            function cleanup() {
                try { ms.removeEventListener('sourceopen', onOpen); ms.removeEventListener('error', onError); } catch (e) { /* 忽略 */ }
                if (timer) { clearTimeout(timer); timer = null; }
            }
            function finish(err) {
                if (done) return;
                done = true; cleanup();
                if (err) reject(err); else resolve();
            }
            function onOpen() {
                finish();
            }
            function onError() { finish(new Error('MediaSource 打开失败')); }
            ms.addEventListener('sourceopen', onOpen);
            ms.addEventListener('error', onError);
            timer = setTimeout(function () { finish(new Error('MediaSource 打开超时')); }, self.openTimeoutMs);
            try { self.video.src = url; } catch (e) { finish(e); }
        });
    };

    /** 按 Range 拉取一段字节；主地址失败自动轮换备用地址，成功的地址会被记住优先使用。 */
    DashMsePlayer.prototype._fetchRange = async function (track, start, end) {
        if (!this.fetchImpl) throw new Error('浏览器不支持 fetch');
        var urls = track.urls;
        var want = end - start + 1;
        var lastErr = null;
        for (var i = 0; i < urls.length; i++) {
            if (this._destroyed || this._failed) throw abortError();
            var url = urls[i];
            var ctrl = null;
            try { if (this.AbortCtor) ctrl = new this.AbortCtor(); } catch (e) { ctrl = null; }
            if (ctrl) track.ctrls.push(ctrl);
            try {
                var req = { method: 'GET', headers: { Range: 'bytes=' + start + '-' + end }, cache: 'no-store' };
                if (ctrl) req.signal = ctrl.signal;
                var resp = await this.fetchImpl(url, req);
                if (!resp || resp.status !== 206) {
                    try { if (resp && resp.body && typeof resp.body.cancel === 'function') await resp.body.cancel(); } catch (e) { /* 忽略 */ }
                    throw new Error('HTTP ' + (resp ? resp.status : '无响应') + '（不支持分段或地址失效）');
                }
                var buf = await resp.arrayBuffer();
                if (!buf || buf.byteLength !== want) throw new Error('分片长度异常：期望 ' + want + '，实际 ' + (buf ? buf.byteLength : 0));
                if (i > 0) { var used = urls.splice(i, 1)[0]; urls.unshift(used); }
                return buf;
            } catch (e) {
                lastErr = e;
                if (this._destroyed || this._failed || (e && (e.name === 'AbortError' || e.isWatchAbort))) throw e;
            } finally {
                if (ctrl) {
                    var ix = track.ctrls.indexOf(ctrl);
                    if (ix >= 0) track.ctrls.splice(ix, 1);
                }
            }
        }
        throw lastErr || new Error('没有可用的媒体分片地址');
    };

    DashMsePlayer.prototype._prepareTrack = async function (name) {
        var isVideo = name === 'video';
        var segBase = isVideo ? this.info.segmentBase : (this.info.audio && this.info.audio.segmentBase);
        var urls = isVideo ? this.videoUrls : this.audioUrls;
        if (!segBase) throw new Error('缺少 ' + name + ' 的 DASH 索引信息');
        if (!urls.length) throw new Error('缺少 ' + name + ' 的播放地址');
        var track = { name: name, urls: urls.slice(), ctrls: [] };
        var init = await this._fetchRange(track, segBase.initStart, segBase.initEnd);
        var indexBuf = await this._fetchRange(track, segBase.indexStart, segBase.indexEnd);
        var sidx = parseSidx(indexBuf, segBase.indexStart);
        if (!sidx.segments.length) throw new Error('DASH 分片索引为空');
        // anchor 应落在 indexRange 之后；sidx 内 first_offset 通常为 0。
        if (sidx.anchor > segBase.indexEnd + 1) {
            // 允许 first_offset 偏移；若明显越界仍按解析值尝试，失败后由分片校验兜底。
        }
        return { init: init, segments: sidx.segments, urls: track.urls };
    };

    DashMsePlayer.prototype._makeTrack = function (name, prepared) {
        return {
            name: name,
            sb: null,
            urls: prepared.urls,
            ctrls: [],
            segments: prepared.segments,
            nextIdx: 0,
            generation: 0,
            busy: false,
            forced: 0
        };
    };

    DashMsePlayer.prototype._appendTrack = async function (track, buf) {
        var sb = track.sb;
        await waitIdle(sb);
        try {
            await appendBuffer(sb, buf);
        } catch (e) {
            if (e && (e.name === 'QuotaExceededError' || e.code === 22)) {
                await this._evictForQuota(track);
                await waitIdle(sb);
                await appendBuffer(sb, buf);
            } else {
                throw e;
            }
        }
    };

    DashMsePlayer.prototype._evictForQuota = async function (track) {
        var cur = Number(this.video.currentTime) || 0;
        var b = track.sb && track.sb.buffered;
        if (!b || !b.length) return;
        var start = b.start(0);
        var end = Math.min(b.end(0), Math.max(0, cur - 1));
        if (end > start + 0.05) await removeBuffer(track.sb, start, end);
    };

    DashMsePlayer.prototype._evictOld = async function () {
        if (this._evicting) return;
        // remove() 在 MediaSource 已 ended 时会把它重新打开（sourceopen），使之前的 endOfStream 失效。
        // 收尾后不再回收旧缓存；需要回看时由 seek 触发 _resetTracks 重新 append 打开 MediaSource。
        if (this._streamEnded || !this.mediaSource || this.mediaSource.readyState !== 'open') return;
        var cur = Number(this.video.currentTime) || 0;
        if (!(cur > this.keepBehindSec + 5)) return;
        var tracks = [this.videoTrack, this.audioTrack];
        for (var i = 0; i < tracks.length; i++) {
            var track = tracks[i];
            if (!track || !track.sb || track.busy || track.sb.updating) continue;
            var b = track.sb.buffered;
            if (!b || !b.length) continue;
            var start = b.start(0);
            var end = Math.min(cur - this.keepBehindSec, b.end(0));
            if (end > start + 1) {
                this._evicting = true;
                try { await removeBuffer(track.sb, start, end); } catch (e) { /* 回收失败下次再试 */ }
                this._evicting = false;
                break;
            }
        }
    };

    DashMsePlayer.prototype._findSegmentIndex = function (segments, time) {
        var lo = 0, hi = segments.length - 1, ans = 0;
        var t = Math.max(0, Number(time) || 0);
        while (lo <= hi) {
            var mid = (lo + hi) >> 1;
            if (segments[mid].startTime <= t + 0.05) { ans = mid; lo = mid + 1; }
            else hi = mid - 1;
        }
        return ans;
    };

    DashMsePlayer.prototype._isSegmentBuffered = function (range, seg) {
        if (!range || !range.length) return false;
        var s = seg.startTime;
        var e = seg.startTime + seg.duration;
        for (var i = 0; i < range.length; i++) {
            if (range.start(i) <= s + 0.12 && range.end(i) >= e - 0.12) return true;
        }
        return false;
    };

    /** 把两条轨的下一分片指针移到目标时间；已缓冲的分片自动跳过，中止旧的预取。 */
    DashMsePlayer.prototype._resetTracks = function (time) {
        this._streamEnded = false;
        this._endAttempts = 0;
        var tracks = [this.videoTrack, this.audioTrack];
        var t = Math.max(0, Number(time) || 0);
        for (var i = 0; i < tracks.length; i++) {
            var track = tracks[i];
            if (!track) continue;
            track.generation++;
            this._abortTrack(track);
            var idx = this._findSegmentIndex(track.segments, t);
            var buffered = track.sb ? track.sb.buffered : null;
            while (idx < track.segments.length && this._isSegmentBuffered(buffered, track.segments[idx])) idx++;
            track.nextIdx = idx;
            track.forced = idx < track.segments.length ? 2 : 0;
        }
    };

    DashMsePlayer.prototype._scheduleSeekReset = function () {
        var self = this;
        if (this._destroyed || this._failed) return;
        if (this._seekTimer) clearTimeout(this._seekTimer);
        this._seekTimer = setTimeout(function () {
            self._seekTimer = null;
            if (self._destroyed || self._failed || !self._initialized) return;
            self._resetTracks(Number(self.video.currentTime) || 0);
            self._tick();
        }, SEEK_DEBOUNCE_MS);
    };

    DashMsePlayer.prototype._failPlayback = function (message, err) {
        if (this._failed || this._destroyed) return;
        this._failed = true;
        if (this._timer) { clearInterval(this._timer); this._timer = null; }
        this._abortTrack(this.videoTrack);
        this._abortTrack(this.audioTrack);
        var e = new Error(message);
        e.cause = err;
        try { this.onError(e); } catch (e2) { /* 忽略回调异常 */ }
    };

    DashMsePlayer.prototype._failTrack = function (track, err) {
        this._failPlayback((track && track.name === 'audio' ? '音频' : '视频') + '分片加载失败：' + ((err && err.message) || err), err);
    };

    DashMsePlayer.prototype._failEndStream = function (err) {
        this._failPlayback('MSE 结束播放失败：' + ((err && err.message) || err), err);
    };

    /** 两轨分片全部追加完后主动 endOfStream：否则 MSE 停在最后一段末尾等待“后续数据”，不会触发 ended。 */
    DashMsePlayer.prototype._maybeEndStream = function () {
        if (this._destroyed || this._failed || !this._initialized) return;
        var ms = this.mediaSource, vt = this.videoTrack, at = this.audioTrack;
        if (!ms || !vt || !at || ms.readyState !== 'open') return;
        // MediaSource 被 remove/append 重新打开后，上一次 endOfStream 已失效，需要重新收尾一次。
        if (this._streamEnded) this._streamEnded = false;
        if (!vt.sb || !at.sb) return;
        if (vt.busy || at.busy || vt.sb.updating || at.sb.updating || this._evicting || this._seekTimer) return;
        if (vt.nextIdx < vt.segments.length || at.nextIdx < at.segments.length) return;
        var end = 0;
        var tracks = [vt, at];
        for (var i = 0; i < tracks.length; i++) {
            var segs = tracks[i].segments;
            var lastEnd = 0;
            if (segs.length) {
                var last = segs[segs.length - 1];
                lastEnd = last.startTime + last.duration;
            }
            // duration 不能小于已缓冲编码帧的起始时间（spec 会抛 InvalidStateError）；
            // 实际末尾取 SourceBuffer.buffered，sidx 推算值只在没有缓冲数据时兜底。
            var bufferedEnd = bufferedEndOf(tracks[i].sb);
            var trackEnd = bufferedEnd > 0 ? bufferedEnd : lastEnd;
            if (isFinite(trackEnd) && trackEnd > end) end = trackEnd;
        }
        if (!(end > 0) || !isFinite(end)) return;
        try {
            if (Math.abs((Number(ms.duration) || 0) - end) > 1e-6) ms.duration = end;
            ms.endOfStream();
            this._streamEnded = true;
            this._endAttempts = 0;
        } catch (e) {
            this._streamEnded = false;
            this._endAttempts++;
            if (this._endAttempts >= END_STREAM_FAIL_MAX) this._failEndStream(e);
        }
    };

    /** MediaSource 当前是否处于 ended 状态（seek 回已缓冲区间但未重新 append 时仍为 true）。 */
    DashMsePlayer.prototype.isEnded = function () {
        return !!(this.mediaSource && this.mediaSource.readyState === 'ended');
    };

    DashMsePlayer.prototype._pumpTrack = async function (track) {
        if (!track || track.busy || this._destroyed || this._failed) return;
        track.busy = true;
        try {
            while (!this._destroyed && !this._failed) {
                if (track.nextIdx >= track.segments.length) break;
                var gen = track.generation;
                var idx = track.nextIdx;
                var seg = track.segments[idx];
                var cur = Number(this.video.currentTime) || 0;
                if (track.forced <= 0 && seg.startTime > cur + this.bufferAheadSec) break;
                var buf;
                try {
                    buf = await this._fetchRange(track, seg.start, seg.end);
                } catch (e) {
                    if (this._destroyed || this._failed || track.generation !== gen || (e && e.name === 'AbortError')) break;
                    this._failTrack(track, e);
                    break;
                }
                if (this._destroyed || this._failed || track.generation !== gen) break;
                try {
                    await this._appendTrack(track, buf);
                } catch (e) {
                    if (this._destroyed || this._failed || track.generation !== gen) break;
                    this._failTrack(track, e);
                    break;
                }
                if (this._destroyed || this._failed || track.generation !== gen) break;
                if (track.nextIdx === idx) track.nextIdx = idx + 1;
                if (track.forced > 0) track.forced--;
            }
        } finally {
            track.busy = false;
            this._maybeEndStream();
        }
    };

    DashMsePlayer.prototype._tick = function () {
        if (this._destroyed || this._failed || !this._initialized) return;
        this._pumpTrack(this.videoTrack);
        this._pumpTrack(this.audioTrack);
        this._evictOld();
        this._maybeEndStream();
    };

    /** 建立 MediaSource、拉取两轨 init+sidx、追加初始化段并开始按需缓冲。 */
    DashMsePlayer.prototype.start = async function (startTime) {
        if (this._destroyed) throw new Error('播放器已销毁');
        if (this._initialized) return;
        var types = resolveTypes(this.info);
        if (!types) throw new Error('当前浏览器不支持该 DASH 编码的 MSE 播放');
        var opened, prepared;
        try {
            opened = await Promise.all([
                this._openMediaSource(),
                Promise.all([this._prepareTrack('video'), this._prepareTrack('audio')])
            ]);
            prepared = opened[1];
            if (this._destroyed) throw abortError();
            var ms = this.mediaSource;
            this.videoTrack = this._makeTrack('video', prepared[0]);
            this.audioTrack = this._makeTrack('audio', prepared[1]);
            if (ms.readyState !== 'open') throw new Error('MediaSource 未处于可添加缓冲状态');
            this.videoTrack.sb = ms.addSourceBuffer(types.videoType);
            this.audioTrack.sb = ms.addSourceBuffer(types.audioType);
            if (this.duration > 0 && isFinite(this.duration)) { try { ms.duration = this.duration; } catch (e) { /* 忽略 */ } }
            await appendBuffer(this.videoTrack.sb, prepared[0].init);
            if (this._destroyed) throw abortError();
            await appendBuffer(this.audioTrack.sb, prepared[1].init);
            if (this._destroyed) throw abortError();
            var t = Math.max(0, Number(startTime) || 0);
            if (this.duration > 0 && t > this.duration - 0.05) t = Math.max(0, this.duration - 0.05);
            try { this.video.currentTime = t; } catch (e) { /* 忽略 */ }
            this._resetTracks(t);
            var self = this;
            this._onSeeking = function () { self._scheduleSeekReset(); };
            if (typeof this.video.addEventListener === 'function') this.video.addEventListener('seeking', this._onSeeking);
            this._timer = setInterval(function () { self._tick(); }, this.tickMs);
            this._initialized = true;
            this._tick();
        } catch (e) {
            this.destroy();
            throw e;
        }
    };

    DashMsePlayer.prototype.destroy = function () {
        if (this._destroyed) return;
        this._destroyed = true;
        if (this._timer) { clearInterval(this._timer); this._timer = null; }
        if (this._seekTimer) { clearTimeout(this._seekTimer); this._seekTimer = null; }
        this._abortTrack(this.videoTrack);
        this._abortTrack(this.audioTrack);
        if (this.video && this._onSeeking && typeof this.video.removeEventListener === 'function') {
            try { this.video.removeEventListener('seeking', this._onSeeking); } catch (e) { /* 忽略 */ }
        }
        this._onSeeking = null;
        var url = this.objectUrl;
        this.objectUrl = '';
        if (url && this.URLImpl && typeof this.URLImpl.revokeObjectURL === 'function') {
            try { this.URLImpl.revokeObjectURL(url); } catch (e) { /* 忽略 */ }
        }
        if (url && this.video) {
            try {
                var attr = typeof this.video.getAttribute === 'function' ? this.video.getAttribute('src') : this.video.src;
                if (!attr || attr === url || this.video.src === url) {
                    if (typeof this.video.removeAttribute === 'function') this.video.removeAttribute('src');
                    if (typeof this.video.load === 'function') this.video.load();
                }
            } catch (e) { /* 忽略 */ }
        }
        this.mediaSource = null;
        this.videoTrack = null;
        this.audioTrack = null;
        this._initialized = false;
    };

    var api = {
        DashMsePlayer: DashMsePlayer,
        parseSidx: parseSidx,
        mimeWithCodecs: mimeWithCodecs,
        canPlay: canPlay,
        resolveTypes: resolveTypes,
        TICK_MS: TICK_MS,
        BUFFER_AHEAD_SEC: BUFFER_AHEAD_SEC,
        KEEP_BEHIND_SEC: KEEP_BEHIND_SEC
    };
    global.WatchMse = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
