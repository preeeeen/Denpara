# 功能卡：一起看 B 站 DASH→MSE 播放层（`src/public/watch-mse.js`）

> 所属：[一起看视频导航](watch-together.md)。前端如何选择/回退见 [watch-playback-sync.md](watch-playback-sync.md)，后端如何解析 DASH 元数据见 [watch-bridge.md](watch-bridge.md)。

## 定位与边界

- `src/public/watch-mse.js` 是零依赖的 UMD/IIFE 浏览器模块：`window.WatchMse`（Node 测试可用 `module.exports`）。把 B 站 DASH 分离的视频轨与音频轨喂进**同一个 `MediaSource` 的两个 `SourceBuffer`**，由单个带音轨的 `<video>` 输出，解决 Chromium 后台标签页暂停纯视频元素、切回后倍速追赶的问题。
- **不负责**请求 B 站接口、解析清晰度列表、拼代理 URL、提交同步状态或决定是否回退；这些在 `watch.js` 与 `watch-together.js`。本模块只消费已解析的 quality 信息和经本机代理后的主/备 URL。
- 不支持 MSE/编码、缺少 SegmentBase 或分片失败时，由上层回退原生双轨；直链/HLS 不走本模块。

## 对外 API 与构造

- `WatchMse.DashMsePlayer`：播放器构造 `new DashMsePlayer(opts)`。`opts`：`video`（必填、单个 `<video>`）、`info`（该清晰度的 quality：含 `mimeType/codecs/segmentBase` 与 `audio` 的对应字段）、`videoUrls`/`audioUrls`（主用在前、备用随后）、`duration`，可选 `bufferAheadSec`、`keepBehindSec`、`tickMs`、`openTimeoutMs`；测试可注入 `fetchImpl`、`URLImpl`（需 `createObjectURL/revokeObjectURL`）、`AbortController`、`onError(err)`。
- `WatchMse.parseSidx(input, baseOffset)`：解析 ISO BMFF `sidx`（v0/v1、`first_offset`、引用大小等），返回 `anchor`、`segments[]`（分片绝对字节 `start/end` 与 `startTime/duration` 等）、`duration` 等；`baseOffset` 是该段 buffer 在完整文件中的字节起点。
- `WatchMse.resolveTypes(info)`、`WatchMse.mimeWithCodecs(mimeType, codecs)`：得到浏览器 `MediaSource.isTypeSupported` 可检查的带 codecs MIME；`WatchMse.canPlay(info)` 检查 MSE 可用、音视频编码受支持且两轨有 SegmentBase/URL 等前提。
- 常量 `TICK_MS=250`、`BUFFER_AHEAD_SEC=24`、`KEEP_BEHIND_SEC=20` 作为默认/上限暴露；内部 `SEEK_DEBOUNCE_MS=80`、`OPEN_TIMEOUT_MS=15000`。
- 播放器原型方法：`start(startTime)` 异步建立并启动（可重复调用安全，已销毁/失败/不支持会抛错）；`destroy()` 幂等清理；`isEnded()` 在 `MediaSource.readyState==='ended'` 时返回 true（seek 回已缓冲区间但尚未重新 append 时仍为 true；append/remove 重新打开后变回 false）。主要内部阶段：`_openMediaSource`、`_prepareTrack`、`_fetchRange`、`_makeTrack`、`_appendTrack`、`_pumpTrack`、`_maybeEndStream`、`_tick`、`_resetTracks`、`_scheduleSeekReset`、`_evictForQuota`、`_evictOld`、`_failTrack`/`_failEndStream`/`_failPlayback`、`_abortTrack`；调试先按这些符号定位。

## 当前缓冲与容错行为

- **启动**：等 `sourceopen`，添加音视频两个 SourceBuffer、MSE `duration` 设值、并行取两轨 init 段并追加后开始按需取分片。每个 Range 必须是 `206` 且返回长度与请求完全一致，否则视为失败/换地址；主地址失败自动尝试备用并把成功的地址移到首位。
- **按需缓冲与自然结束**：后台定时 `_tick` 只推进当前时间前方约 24s 的分片，尾部约 20s 之前旧缓存用 `SourceBuffer.remove` 回收；`QuotaExceededError` 时强制回收重试。暂停时保留已缓冲数据，拖动/硬 seek 时中止旧请求、递增 generation 丢弃迟到分片，并从目标时间对应分片重新预取，已完全覆盖的分片跳过。两轨分片全部追加完成（`nextIdx >= segments.length` 且无 `busy`/待处理 seek）后 `_maybeEndStream` 把 `MediaSource.duration` 设为两轨 **SourceBuffer.buffered 实际末尾的最大值**（sidx 推算末尾仅作无缓冲数据时兜底，避免 duration 小于已缓冲编码帧起始时间而抛 `InvalidStateError`）并调用 `endOfStream()`。**收尾成功后 `_evictOld` 不再调用 `remove()`**：按 MSE 规范 `remove()` 在 `MediaSource.readyState==='ended'` 时会把 readyState 重新打开并触发 `sourceopen`，使 `endOfStream()` 失效，随后两轨末尾不一致（如视频轨先于音频轨结束）会停在片尾、不触发 `ended`；这是“卡在最后一秒”的真实根因。若 MediaSource 仍被其它路径重新打开，`_maybeEndStream` 会重新 `endOfStream()`；`_resetTracks` 在 seek/重缓冲时清除标记重新武装。`endOfStream()`/duration 连续失败达到上限后只回调一次 `onError` 交给上层回退原生双轨（不再无限重试）。
- **失败语义**：初始化阶段错误由 `start()` 清理并抛出，上层回退；运行中分片无法恢复时 `_failTrack` 停表并只调用 `onError` 一次，不再原地无限重试。`destroy()` 清 timer、移除 `seeking` 监听、abort 在途请求、revoke objectURL、按需卸下自己设置的 blob src 并清轨道引用。不要绕过这些清理逻辑。

## 修改与验证

- 改动前先读 `src/public/watch-mse.js` 文件头注释与上述函数；跨模块只通过公开 API 和 quality 元数据契约交互，字段由 [`watch-bridge.md`](watch-bridge.md) 的 `parseBilibiliPlayUrl/dashMseMeta` 产出。
- `node --check src/public/watch-mse.js`；纯函数可用真实/合成 sidx 验证字节时间映射与主备 URL；播放器用假 `MediaSource/SourceBuffer/fetch/URL/AbortController` + 假定时器覆盖启动、追加 init、向前缓冲、seek 中止旧 generation、缓存回收、配额重试、失败一次回调、destroy 清理。测试只放仓库外临时目录，不联网不读真实配置。
- 真实浏览器解码、切清晰度/分 P、后台标签页连续播放和移动端表现无法靠假对象确认，需用户重启客户端并 `Ctrl+F5` 实机验收；失败时以前端自动回退原生双轨为兜底。
