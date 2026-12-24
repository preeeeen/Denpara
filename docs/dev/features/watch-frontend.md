# 功能卡：一起看前端悬浮窗（`src/public/watch-together.js` / `.css`）

> 所属：[一起看视频导航](watch-together.md)。完整交互细节、历史方案和逐项 VM 验证见[详细参考](watch-together-reference.md)。

## 定位与边界

- `src/public/watch-together.js`（约 3300 行，独立 IIFE、无构建）负责一起看的**所有浏览器交互和播放同步**；`watch-together.css` 自带 `.wt-*` 样式，卡通悬浮框样式不要搬回 `style.css` 或 `app.js`。
- 只通过同源 `/api/watch/*` 与[本地桥接](watch-bridge.md)通信；B 站 DASH→MSE 的底层播放器在 [`watch-mse.js`](watch-mse.md)，本文件负责选择/创建/销毁它并在失败时回退原生双轨。
- 对外只暴露 `window.WatchTogether = { init, open, close, isMusicSuppressed, _state }`；`_state` 是内部 `WT`（供调试/测试）。模块在加载末尾自行 `DOMContentLoaded → init`，注入 `#watchMask` 等 DOM，不要求 `app.js` 改动主体。
- 读取全局 `S.state` / `S.accounts` 获取当前真实 DRRR 房间 `room.realId`、角色名和在线观察；不主动登录、不改账号配置、不代发 DRRR 消息。

## 代码地图（按需求定位）

| 关注点 | 关键入口 / 符号 |
|---|---|
| 初始化、弹层 DOM、拖拽缩放 | `WT`、`init`、`modalTemplate`、`ensureModal`、`bindUi`、`setFloatPos/restoreFloatPos`、`setFloatWidth/restoreFloatSize`、`bindFloatDrag`、`bindFloatResize`、`openModal`、`closeModal`、`hashWantsOpen/setHashOpen` |
| 本地偏好与状态栏 | `WT_KEY_SESSION`、`WT_KEY_VOLUME`、`loadQualityPrefs/saveQualityPrefs`、`loadDanmakuPrefs/saveDanmakuPrefs`、`loadAutoSyncPref/saveAutoSyncPref`、`setConnState`、`setOverlay`、`setStage`、`setSourceHint`、`updateToggleUi/updateConfigUi/updateTokenUi/updateRoomUi`、`updateTimeUi/updatePlayButtonLabel` |
| 本地配置/开关 UI | `wtLoadState`、`wtSaveConfig`、`wtCheckHealth`、`wtGet`、`wtPost`、`wtConfirm`、`wtNotify`；锁定模式下隐藏并拒绝地址/令牌编辑 |
| DRRR 房间绑定与房间锁 | `readDrrrContext`、`readDrrrObservations`、`watchLockRead/watchLockSet`、`bindingKeyOf`、`wtSyncDrrrBinding`、`enterDrrrBinding`、`wtSwitchLockToRoom`、`wtPromptSwitchToViewedRoom`、`updateLockUi`、`setNoRoom`、`wtLeaveRoom` |
| SSE、重连、身份刷新 | `openStream`、`closeStream`、`handleWatchStreamError`、`cancelWatchReconnect`、`scheduleWatchReconnect`、`reconnectWatchSession`、`nudgeWatchReconnect`、`wtRefreshWatchIdentity`、`enterRoom` |
| 提交控制与角色 | `canControl`、`submitState`（403 身份过期时刷新后重试一次）、`parseJson`、`syncHostFromMembers`、`updateBadges`、`updateControlsEnabled` |
| 权威状态与本机时间线 | `WT.state`（本机实际）、`WT.roomState`（服务端最新）、`wtApplyState`、`setAutoSync`、`forceSyncToHost`、`expectedPosition`、`syncPlayer`、`tryPlay`、`onMediaPlaying`、`userGesture` |
| 本地播放/拖动 | `toggleLocalPlayback`、`leaveAutoSyncForLocalAction`、`applyScrubPreview/scheduleScrubPreview/cancelScrubPreview`、`seekBoth`、`startSyncTimer/stopSyncTimer`、`measureOffset`、`serverNow` |
| 媒体加载与降级 | `loadVideoFromState`、`resolveBilibili`、`proxyBiliUrls`、`proxyUrl`、`clearMseFailures`、`handleMseRuntimeError`、`onMediaError`、`stopMedia`、`reloadBilibili`、`loadSourceFromInput`、`syncVideoFrameKeepAlive`/`drawVideoFrameKeepAlive` |
| 分 P / 清晰度 | `rememberBiliPages`、`renderPartSelect`、`renderQualitySelect`、`qualityPrefKey` |
| 弹幕 | `syncDanmakuForVideo`、`normalizeDanmakuItems`、`updateDanmakuStatusUi`、`syncDanmakuCanvasSize`、`ensureDanmakuLayout`、`drawDanmaku`、`danmakuFrame`、`startDanmakuLoop/stopDanmakuLoop`、`clearDanmakuCanvas` |
| 成员列表与房主转让 | `renderMembersPanel`、`wtTransferWatchHost`、`transferBusyId` |
| 一起看避让音乐 | `syncWatchMusicHold`、`WT.musicHold`、`window.WatchTogether.isMusicSuppressed()`；`app.js` 的 `watchMusicSuppressed/updateNpBar/syncNpPlay` 响应 |

## 当前必须保持的同步语义

- **权威关系**：房主（或 `everyone` 策略下被允许的成员）的播放/暂停、拖动松手、换片等提交到服务端并递增 `version`；房主本地就是时间线来源，自己不做自动追帧。自动同步观看者默认 `WT.autoSync=true`，每个新房主版本一次性硬对齐；手动观看者只更新 `roomState` 作为参考，不跟随房主改动，直到点「同步到房主」或重新勾选自动同步。
- **不再平滑变速**：`syncPlayer` 的非 `hard` tick 只保持基础倍速与正常播放，不做倍速漂移校正或周期 seek；只有显式硬对齐（首次进房、跟随新房主版本、手动同步、恢复同步等）才 `seekBoth`。分 P/清晰度/弹幕偏好是每客户端本地选择，不强制广播给他人。
- **观看者本地自由**：所有人都可拖进度条、在本地暂停/继续；自动同步中的非可控观看者一旦本地操作会转为手动，不提交 `/state`，仅影响自己。原生双轨回退时独立音轨仍按视频时钟做本机音画对齐。
- **断线保留本地播放**：SSE `onerror`/短暂离线只标记 `syncOffline/offlinePending` 并后台指数退避重连，不销毁 MSE、不清 `WT.media/src/state`、不暂停；重连后房主保留本地时间线，自动观看者仅当房主在离线期间确有新版本才硬对齐，手动观看者保持本地。关闭悬浮框/关闭总开关/服务端权威清空视频/切房时才按规则停播离开。
- **片尾锁存**：自然 `ended` 后暂停归零并进入 `endedKey/endedVersion`，等待权威暂停/新版本才解锁，防止延迟响应期间被旧时间线重新 `play()` 造成循环重播。
- **B 站主路径与降级**：解析到 DASH 且 `WatchMse.canPlay(q)`、该 `bvid:cid:q` 未被记为失败时优先 `DashMsePlayer`（单 `<video>`，不再启用独立音轨）；初始化失败或运行中 `onError`/媒体 error 会记失败、销毁并回退原生双轨/重新解析，不让 MSE 错误卡死。原生双轨保留取帧保活以缓解后台标签页暂停；直链/不支持 MSE 的环境直接走原路径。
- **弹幕只在本机显示**：B 站录播有 cid 时，按偏好向 `/api/watch/danmaku` 拉取；Canvas 以真实 `video.currentTime` 为唯一时钟（播放、暂停、倍速、本地/硬 seek 都自动跟随），不进入同步状态、不发给其他观众。偏好/数据校验和缓存见实现；不接直播弹幕。
- **房间锁与避让**：首次在哪个聊天房点开小电视就锁定其真实 DRRR 房间；普通切换账号/聊天室只换界面，不离开、不打断。只有已打开时再次点击并确认才切到新房间。打开悬浮框且总开关开启时通过 `isMusicSuppressed()` 让同步听暂停避让，但不改音乐房间锁；关闭后恢复。成员面板可显示在线/离线/房主/自己并让房主转交，不恢复已移除的成员聊天侧栏。

## 修改与验证

- 优先在对应函数簇内改，不改服务端协议；跨层字段变更同时看[同步服务](watch-sync-server.md)/[桥接](watch-bridge.md)和参考协议表。不要为了一个 UI 小改动重写整个文件或把样式挪回全局。
- `node --check src/public/watch-together.js`；行为回归可在仓库外临时目录用真实源码 VM + 假 DOM/媒体/Canvas/`EventSource`/`fetch`/Storage 验证：房间锁、自动/手动同步、拖动与片尾、离线重连、MSE 选择/回退、弹幕时间轴、音乐避让。真实浏览器音频/自动播放/后台标签页行为仍需用户重启客户端并 `Ctrl+F5` 实机确认。

