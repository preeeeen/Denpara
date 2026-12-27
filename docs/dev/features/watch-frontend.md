# 功能卡：一起看前端核心（`src/public/watch-together.js` / `.css`）

> 所属：[一起看视频导航](watch-together.md)。子卡：界面布局/窗口调整/拖动亮灯 → [watch-ui.md](watch-ui.md)；播放同步/自动连播/预加载/降级 → [watch-playback-sync.md](watch-playback-sync.md)；搜索/播放列表/收藏/弹幕 → [watch-search-playlist.md](watch-search-playlist.md)。完整交互细节、历史方案与逐项验证见[详细参考](watch-together-reference.md)。

## 定位与边界

- `src/public/watch-together.js`（独立 IIFE、无构建）负责一起看的**所有浏览器交互和播放同步**；`watch-together.css` 自带 `.wt-*` 样式（可拖动/调整大小的悬浮框，框内左列「带边框 16:9 视频 + 下方播放控制条」 + 右侧可折叠栏，栏内标题下用「📺 一起看 / 🔍 搜索」两个页签切换页面，另有播放列表、收藏与隐藏预加载容器），不要搬回 `style.css` 或 `app.js`。
- 只通过同源 `/api/watch/*` 与[本地桥接](watch-bridge.md)通信；B 站 DASH→MSE 的底层播放器在 [`watch-mse.js`](watch-mse.md)，本文件负责选择/创建/销毁它并在失败时回退原生双轨。
- 对外只暴露 `window.WatchTogether = { init, open, close, isMusicSuppressed, _state }`；`_state` 是内部 `WT`（供调试/测试）。模块在加载末尾自行 `DOMContentLoaded → init`，注入 `#watchMask` 等 DOM，不要求 `app.js` 改动主体。
- 读取全局 `S.state` / `S.accounts` 获取当前真实 DRRR 房间 `room.realId`、角色名和在线观察；不主动登录、不改账号配置、不代发 DRRR 消息。

## 代码地图（按需求定位）
| 关注点 | 关键入口 / 符号 |
|---|---|
| 初始化、悬浮框布局/拖动/缩放、开合 | `WT`、`init`、`modalTemplate`、`ensureModal`、`bindUi`、`openModal`、`closeModal`、`hashWantsOpen/setHashOpen`；`WT_KEY_FLOAT_POS`、`WT_KEY_FLOAT_SIZE`、`FLOAT_MIN_W`、`setFloatPos/restoreFloatPos`、`floatMaxWidth/floatMaxHeight`、`setFloatSize/setFloatWidth/restoreFloatSize`、`bindFloatDrag`、`bindFloatResize`、`activeVideoAspect/syncVideoAspect/resetVideoAspect`、video `loadedmetadata/resize` 事件；`loadWatchUiPrefs`、`applySidebarUi/setSideOpen`、`applySearchPageUi/setSearchPanelOpen`、`applyPickBoxPlacement`、`applyDetachedSideGeometry`、`clampSidePos`、`toggleDetached`、`bindTitleDblClick`、`bindStageDrag`、`bindSideResize`、`applyPlaylistOpenUi/setPlaylistOpen`、`applyFavOpenUi/setFavOpen`；左侧图标亮灯 `watchStatePlaying`、`peekResultPlaying`、`updateWatchIcon`、`wtPeekIconStatus`、`startWatchIconPoll`、`refreshWatchIcon`（`WatchTogether.refreshIcon`；`app.js` 在 `switchAccount`/`applyAccounts`/`onState` 后调用以按当前查看账号房间重算）；`#wtStageShell`、`#wtDragHandle`、`#wtResizeHandle`、`#wtSide`、`#wtTabWatch/#wtTabSearch`（标题栏两个页签）、`#wtWatchPage/#wtSearchPage`（同一侧栏内互斥页面）、`#wtSideTools/#wtPickToggleSide`（侧栏「＋ 点播」入口）、`#wtSideCollapse/#wtSideExpand/#wtSideResize/#wtSideResizeCorner`、`#wtNowWatching`、`#wtPlaylistCollapse/#wtPlaylistBody`、`#wtFavCollapse/#wtFavBody` |
| 本地偏好与状态栏 | `WT_KEY_SESSION`、`WT_KEY_VOLUME`、`loadQualityPrefs/saveQualityPrefs`、`loadDanmakuPrefs/saveDanmakuPrefs`、`loadAutoSyncPref/saveAutoSyncPref`、`setConnState`、`setOverlay`、`setStage`、`setSourceHint`、`updateToggleUi/updateConfigUi/updateTokenUi/updateRoomUi`、`updateTimeUi/updatePlayButtonLabel` |
| 播放条已缓冲范围（仅本地显示） | `bufferedRangesOf`、`intersectBufferedRanges`、`currentBufferedRanges`、`fmtSeekPct`、`clearBufferedUi`、`updateBufferedUi`、`setSeekPlayedPct`；`#wtSeekWrap/.wt-seek-rail/#wtSeekBuf/#wtSeekPlayed`；`updateTimeUi`（500ms tick）及 video `progress/seeking/seeked/emptied/durationchange`、audio `progress/loadedmetadata` 触发；不改同步服务/`watch-mse.js` |
| 本地配置/开关 UI | `wtLoadState`、`wtSaveConfig`、`wtCheckHealth`、`wtGet`、`wtPost`、`wtConfirm`、`wtNotify`；锁定模式下隐藏并拒绝地址/令牌编辑 |
| DRRR 房间绑定与房间锁 | `readDrrrContext`、`readDrrrObservations`、`watchLockRead/watchLockSet`、`bindingKeyOf`、`wtSyncDrrrBinding`、`enterDrrrBinding`、`wtSwitchLockToRoom`、`wtPromptSwitchToViewedRoom`、`updateLockUi`、`setNoRoom`、`wtLeaveRoom` |
| 成员列表与房主转让/权限 | `renderMembersPanel`、`refreshMemberBusyUi`、`wtTransferWatchHost`、`transferBusyId`、`updatePolicyUi`、`updatePlaylistAddPermUi`、`viewerPlaylistAddSupported`、`roomAllowViewerPlaylistAdd`、`canAddToPlaylist`、`WT.policyBusy/playlistPermBusy/pendingViewerAdd`、`#wtAllowEveryone`、`#wtAllowViewerPlaylistAdd` |
| 等待开播 / Ready 屏障 | `waitFeatureSupported`、`waitStateActive`、`waitReadyCounts`、`updateWaitUi`、`setWaitForReady`、`forceWaitStart`、`clearWaitStartTimer`、`scheduleWaitStart`、`maybeStartFromPlayAt`、`maybeStartScheduledWait`、`localMediaStartBlock`、`mediaStartDiag`、`localMediaBufferedAtStart`、`localMediaReadyForWait`、`maybeReportReady`、`reportReadyInner`、`leaveLocalWaitForManual`、`withdrawWaitReady`、`WT.waitBusy/readyKey/readySending/readyRetryAt/waitStartTimer/waitStartPlayAt/lastWaitReadyBlock`；`#wtWaitRow/#wtWaitReady/#wtWaitReadyLabel/#wtWaitHint/#wtWaitForce` |
| 一起看避让音乐 | `syncWatchMusicHold`、`WT.musicHold`、`window.WatchTogether.isMusicSuppressed()`；`app.js` 的 `watchMusicSuppressed/updateNpBar/syncNpPlay` 响应 |

## 房间锁、避让与成员转让
- **房间锁与避让**：首次在哪个聊天房点开小电视就锁定其真实 DRRR 房间；普通切换账号/聊天室只换界面，不离开、不打断。只有已打开时再次点击并确认才切到新房间。打开悬浮框且总开关开启时通过 `isMusicSuppressed()` 让同步听暂停避让，但不改音乐房间锁；关闭后恢复。成员面板可显示在线/离线/房主/自己并让房主转交，不恢复已移除的成员聊天侧栏。转让成功回包后核对权威 `state.host` 是否已指向目标成员；未变化（例如旧服务端静默忽略）时提示未生效并调用 `wtRefreshWatchIdentity()` 刷新身份，不误报成功。
- **成员权限双开关（2026-12-27）**：成员面板顶部 `.wt-members-tools` 同时容纳 `#wtAllowEveryone`「开放观众控制」与 `#wtAllowViewerPlaylistAdd`「允许观众加点播」。后者只控制观众能否**追加**视频到播放列表末尾，和 `controlPolicy` 互相独立；`updatePolicyUi` 调 `updatePlaylistAddPermUi`：仅 `WT.isHost` 可勾选，`WT.playlistPermBusy/WT.pendingViewerAdd` 用于提交期间乐观显示与防重复，非房主 `disabled` 且 change 处理器直接拒绝；旧同步服务状态无 `allowViewerPlaylistAdd` 时整个 label 隐藏。房主切换走 `submitState({allowViewerPlaylistAdd:next})`，服务端只认当前 `hostToken`；状态到达后 `renderPlaylist`/`updateControlsEnabled`/`renderFavorites`/`updateSearchAddButtons` 同步刷新观众入口，角色变化或房主转让后新房主获得控制权。`canAddToPlaylist()` 是前端统一判断：房主始终可加，观众仅房间开关开启时可加；服务端仍以成员密钥/房主身份与原子追加接口兜底，不能依赖前端禁用。

## 修改与验证
- 优先在对应函数簇内改，不改服务端协议；跨层字段变更同时看[同步服务](watch-sync-server.md)/[桥接](watch-bridge.md)和参考协议表。不要为了一个 UI 小改动重写整个文件或把样式挪回全局。
- `node --check src/public/watch-together.js`；行为回归可在仓库外临时目录用真实源码 VM + 假 DOM/媒体/Canvas/`EventSource`/`fetch`/Storage/MSE 验证：房间锁、自动/手动同步、拖动与片尾、离线重连、MSE 选择/回退、弹幕时间轴、音乐避让、播放列表管理/拖拽回滚、观众获准追加/播放列表只读/搜索与收藏添加入口/旧服务房主回退、全员预加载与 MSE 回退、host-only 片尾自动连播、观众软收尾/pendingNext/一次性硬对齐/ended 锁存、起播阻塞诊断（`lastPendingStartBlock`/`lastPendingStartCleared`/`lastWaitReadyBlock`）与片尾误跳防护（`playedKey`/`endedRejectedKey`/`lastEndedRejected`）、同步提交三分类与统一待办（`submitStateEx`/`pendingOps.video`/`pendingOps.playback`、房主播放/暂停乐观更新与离线重试），以及等待开播的 ready 上报/全员就绪/超时/强制开始/自动连播/旧服务降级。
- **等待开播 UI 权限**：等待设置与强制开始跟随播放控制权限（房主或 `controlPolicy:'everyone'` 下可控成员）；普通观看者在等待/待开播期间只看到行内只读提示，不能改设置/强制开始，play/seek 在 `WT.state` 处于等待/待开播时禁用；旧同步服务没有等待字段时 `#wtWaitRow` 隐藏，所有逻辑退回原有播放路径。
