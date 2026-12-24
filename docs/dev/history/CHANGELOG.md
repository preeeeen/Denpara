# Denpara 更新记录

> 记录面向开发者/维护者。更细的历史交接与逐次测试见维护者工作区的内部交接文档（不随仓库分发）。
> 版本以 `package.json` 为准；当前 `package.json` 版本 **1.2.0**。

## 1.2.0（2026-12-24）

### 2026-12-24 发布 Denpara 1.2.0

- **版本**：`package.json`、`package-lock.json`（顶层及 `packages[""]`）升至 **1.2.0**；发布内容包含一起看视频（同房间自动观看）、局域网手机端权限扩展与脱敏兼容、手机端布局/键盘/长按头像/双击成员 @ 与复制房间 ID 等改进。详细实现与临时测试见下方 2026-12-24 各条记录。
- **发布**：更新分支 `update/denpara-1.2.0`、tag `v1.2.0`、Release `Denpara 1.2.0` 与附件 `Denpara.1.2.0.zip`；公开内容不含本地 `config.json`、`data/` 账号数据、个人化 `personal.js`、同步服务锁定地址/令牌与本机 README；更新分支 README/UPDATE_NOTES 使用本版简洁更新说明，`main` 与主页 README 保持原样。

### 2026-12-24 局域网分享开放「一起看视频」并修复手机端窗口不一致

- **需求**：手机通过分享链接打开一起看窗口与电脑端不一致；允许分享模式使用一起看。
- **`src/lanshare.js`**：`DEFAULT_ALLOW` 增加一起看 GET（`/api/watch/state`、`/api/watch/config`、`/api/watch/health`、`/api/watch/time`、`/api/watch/proxy`、`/api/watch/drrr/peek`、`/api/watch/rooms/:id`、`/api/watch/rooms/:id/stream`）与 POST（`/api/watch/connect`、`/api/watch/config`、`/api/watch/resolve`、`/api/watch/drrr/enter`、`/api/watch/rooms/:id/{join,leave,heartbeat,state,chat}`）；新增 `DEFAULT_POST_FIELDS`，`/api/watch/connect|config` 仅允许 `{enabled}` 字段（分享端禁止修改同步服务地址/令牌）；`_postActionAllowed` 同时支持 action 与字段白名单。
- **脱敏兼容**：新增 `redactWatchStatePayload` 对 `/api/watch/state` 保留白名单 `config` 字段（`syncUrl/nickname/lastRoomId/enabled/hasAccessToken/locked`），避免通用 `config -> [REDACTED]` 导致手机端把锁定配置当成未锁定、设置区显示不一致；`isSensitiveKey` 对 `hostToken` 放行（同步房间房主控制令牌，非账号凭据，否则房主控制失效/SSE `role` 事件异常）；`accessToken` 等真实令牌仍脱敏。
- **文档与验证**：更新 `docs/dev/features/lanshare.md`、`docs/dev/features/watch-together.md`、本 CHANGELOG、`SYMBOL_MAP.md`；`node --check src/lanshare.js` 通过；仓库外临时测试（假上游 + 随机端口、无密码）验证 `/api/watch/state` 返回 `config:{...locked:true,hasAccessToken:true}` 且不泄露 token、`/api/watch/connect {enabled}` 放行而带 `syncUrl/accessToken` 403、`/api/watch/drrr/enter` 返回 `hostToken` 原样保留而 `token` 脱敏、`rooms/:id` 各动作与 SSE `stream` 放行、`POST /api/watch/proxy` 403。未重启运行中的客户端，需用户自行重启客户端并 `Ctrl+F5` 后实机验证手机分享页的一起看窗口。

### 2026-12-24 移动端交互增强、同步听栏合并与分享权限放开

- **需求**：成员双击 @；歌名前「同步听」文字改为承载锁定当前房间功能的功能按钮；房间名旁加「复制id」；手机键盘不遮挡输入框；手机长按头像打开状态菜单且不选中文字；提高手机分享端权限（不再几乎只能打字/发送）。
- **同步听栏**：`index.html` 移除 `span.nplabel`（含 `np-note`/`np-label-text`）并只保留 `#npRoomLock`（在 `#npTitle` 前），`np-note`/`np-label-text` 样式同步删除；`style.css` 1280/手机断点、`skin-island.css`、`skin-dither.css`、`skin-naive.css`、`skin-y2k.css` 的 `.nplabel` 选择器改为 `#npBar #npRoomLock`；锁定弹层定位/悬停/点击逻辑复用同一 id 不变。
- **成员双击 @ / 复制房间 ID**：`renderMembers` 给成员名 `.uname` 绑定 `dblclick`（`preventDefault/stopPropagation`）调用 `insertMention(u.name || u.id)`，`title` 提示双击 @；`renderRoomInfo` 的 `.rname-row` 右侧新增 `button.copy-room-id[data-copy-room-id]`（`room.realId || room.id`），`init` 对 `#roomInfo` 做 click 委托调 `copyText(id)`，不触发 `hostEditDblclick`；补充 `.rname-row`/`.copy-room-id` 样式及手机端高度。
- **手机键盘适配**：`index.html` viewport 增加 `interactive-widget=resizes-content`；新增 `bindMobileKeyboardViewport()`（`init` 调用）监听 `visualViewport` resize/scroll 和输入 focusin/focusout，写 `:root` 的 `--vvh`/`--vv-top` 与 `html.kb-open`，保留聊天贴底；手机断点令 `#app` 固定定位用 `--vv-top` 与 `--vvh`，`#app.rail-mobile #acctRail`、覆盖账号栏和 `.drawer` 同步跟随可见视口高度。
- **手机长按头像**：`renderAccounts` 为每个 `.acct` 加触摸长按（520ms，移动 >12px 取消），以触点坐标调 `openAccountMenu`，通过 `S.acctLongPressAt` 在抬起及随后的 click/contextmenu 抑制误切换；`.acct`/`.avatar` 增加 `user-select:none`、`-webkit-touch-callout:none`。
- **局域网分享权限**：`src/lanshare.js` `DEFAULT_ALLOW.POST` 增加 `/api/room`、`/api/accounts`、`/api/music/config`，并新增 `DEFAULT_POST_ACTIONS` + `_postActionAllowed`（在 `_proxy` 读取 POST body 后、代理前校验 action）：`/api/room` 仅 `create/leave/join`，`/api/accounts` 仅 `mode/read/reorder/background/avatar/sound/label`；`update`/`add`/`remove`、非法 JSON 及 `/api/lanshare`、`/api/client/config`、`/api/ai`、`/api/mod`、`/api/banlist` POST、`/api/export`、`/api/update/*` 保持 403。
- **文档与验证**：更新 `docs/dev/features/frontend-panel.md`、`docs/dev/features/lanshare.md`、本 CHANGELOG、`docs/dev/SYMBOL_MAP.md`；`node --check src/public/app.js src/lanshare.js src/server.js` 通过；仓库外临时测试（临时假上游 + 随机端口、`passwordEnabled:false`）验证 `/api/room` join/leave/create 与 `/api/accounts` mode/sound、`/api/music/config` 放行且 `update/add/remove` 等 403，GET 白名单与未放行路径符合预期。未重启运行中的客户端，需用户自行重启并 `Ctrl+F5` 后实机验证手机键盘、长按菜单、双击 @、复制 ID 与分享面板各操作。

### 2026-12-24 一起看视频：确认提示行调整（终版）

- 删除 `#wtLockedConfigHint`「同步服务由本客户端版本内置配置提供，无需填写或修改地址与令牌。」行，`updateConfigUi()` 只隐藏 `#wtUrlRow`/`#wtTokenRow`。
- 恢复 `#wtConnState` 默认提示「同步服务只同步播放进度，不中转视频。」；健康检查成功仍写入「同步服务可用，当前N个房间。」，测试中/失败状态照旧。
- 更新 `docs/dev/features/watch-together.md`、`docs/dev/features/frontend-panel.md`；`node --check src/public/watch-together.js` 通过。需用户自行重启客户端并 `Ctrl+F5` 刷新。

### 2026-12-24 一起看视频：更正删除的提示行
- 恢复锁定模式配置说明行 `#wtLockedConfigHint`「同步服务由本客户端版本内置配置提供，无需填写或修改地址与令牌。」及 `updateConfigUi()` 的显示控制。
- 删除 `#wtConnState` 默认长提示「同步服务只同步播放进度，不中转视频；成员昵称自动使用当前 DRRR 房间内角色名。」，该元素默认留空，由健康检查写入状态。
- 健康检查成功文案统一为 `同步服务可用，当前N个房间。`（不含服务名与括号）。
- 更新 `docs/dev/features/watch-together.md`、`docs/dev/features/frontend-panel.md`；`node --check src/public/watch-together.js` 通过。需用户自行重启客户端并 `Ctrl+F5` 刷新。

### 2026-12-24 一起看视频：精简同步服务可用提示

- 移除健康检查成功提示中的服务名（`denpara-watch-sync`）与括号，改为 `同步服务可用，当前N个房间`。
- `node --check src/public/watch-together.js` 通过。需用户自行重启客户端并 `Ctrl+F5` 刷新。

### 2026-12-24 一起看视频：删除锁定模式配置说明行

- 移除配置区 `#wtLockedConfigHint`「同步服务由本客户端版本内置配置提供，无需填写或修改地址与令牌。」提示行，`updateConfigUi()` 只负责隐藏 `#wtUrlRow`/`#wtTokenRow`。
- 同步更新 `docs/dev/features/watch-together.md`、`docs/dev/features/frontend-panel.md` 与 `SYMBOL_MAP.md`；`node --check src/public/watch-together.js` 通过。需用户自行重启客户端并 `Ctrl+F5` 刷新。

### 2026-12-24 一起看视频：点播栏精简、房间栏状态合并缩略与播放结束进度归零

- **需求**：取消点播展开后右上角「收起」，改为再次点击点播收起；「播放此链接」与链接栏同行；删除「点播·房主换片」标题；房间名去掉「DRRR 房间：」和「· 一起看」前缀后缀；连接状态行与房间同行放在在线人数后，窗口变窄时逐步缩略、太小隐藏；视频播放结束后进度条自动归零。
- **前端 DOM/交互**：移除 `#wtPickCollapse` 与 `.wt-pick-head`，`#wtPickToggle` 点击改为展开/收起切换；`#wtSourceInput` 与 `#wtLoadSource` 包入 `.wt-source-main` 同行；`updateRoomUi()` 房间标签只显示房间名（缺失用「未命名房间」）；`.wt-status-inline`（连接/时间差/同步/版本）移入 `.wt-bar` 在线人数后并删除 `.wt-status-row`；`ended` 事件把 `video`/`audio` 的 `currentTime` 置 0 并立即 `updateTimeUi()`，房主提交 `{paused:true, position:0}`。
- **样式**：`.wt-float` 设为容器（`container-name: wtfloat`），`@container wtfloat` 在 440px/360px/280px 分段隐藏字段前缀、时间差与版本、整组状态；新增 `.wt-status-inline`/`.wt-st`/`.wt-source-main` 样式；删除 `.wt-pick-head`/`.wt-status-row`。
- **文档与验证**：更新 `docs/dev/features/watch-together.md`、`docs/dev/features/frontend-panel.md`、本 CHANGELOG 与 `SYMBOL_MAP.md`；`node --check src/public/watch-together.js` 通过。未重启运行中的客户端，需用户自行重启并 `Ctrl+F5` 后实机验证点播收放、房间栏缩略换行与视频结束归零。

### 2026-12-24 一起看视频：房间无人时停止缓存并清除视频

- **需求**：视频房间没有人时，自动停止缓存和清除视频，不再有视频播放。
- **服务端（`src/watch-sync-server.js`）**：新增 `_clearRoomVideo(room)`：清空 `video`/`playlist`，重置 `paused=true`、`position=0`、`rate=1`，递增 `version`/`serverTime`/`updatedAt`。`_removeMember()` 中最后一个成员离开/移除时调用并 `_markDirty()`；`_sweep()` 中空房（离线超时移除后 `members.size === 0`）同样调用；`_handleLeave()` 空房分支标记持久化。房间记录仍按 `emptyRoomTtlMs` 回收，`peek` 的 `hasVideo` 立即变为 false；仍有其他成员时保留视频。
- **前端（`src/public/watch-together.js`）**：新增 `clearLocalVideoForEmptyRoom(reason)`：停止同步计时器、调用 `stopMedia()`（暂停并移除 `video/audio` 的 `src` 后 `load()`，中止缓冲/下载缓存）、清空 `WT.media`/`loadedKey`/解析缓存并把本地 `WT.state.video` 置空，更新遮罩/提示/控件禁用；SSE `es.onerror`（断连）或 `members` 事件在线人数为 0 时触发；重新连上（`es.onopen` 恢复同步计时器、收到 `state`）后按服务端状态重新加载。
- **文档与验证**：更新 `docs/dev/features/watch-together.md`、本 CHANGELOG 与 `SYMBOL_MAP.md`；`node --check src/watch-sync-server.js src/public/watch-together.js` 通过；仓库外临时脚本（临时实例、随机端口、假房间/假视频）验证：最后成员 `leave` 后 `video=null`/`paused=true`/`position=0`/`peek.hasVideo=false`；SSE 关闭后离线超时 sweep 清空且内存房间 `video=null`；仍有成员时保留视频、最后剩余成员离开后清空。未重启运行中的客户端，需用户自行重启客户端与同步服务并 `Ctrl+F5` 后实机验证。

### 2026-12-24 一起看视频：悬浮框等比例缩放、紧凑布局与点播栏下移

- **需求**：视频窗口可等比例改变大小；取消标题栏「📺 一起看视频」文字并收窄边框；「关闭一起看」放到房间栏最后；行距略缩；播放按钮只留三角；「重新同步」改「同步」并移到播放键前；音量和音量滑块同一行；点播键放到播放行最前、点击向下展开链接栏；所有按钮整体缩小。
- **前端 DOM**：`modalTemplate()` 去掉 `.wt-title`，标题栏只保留拖动标记与 `#wtCloseX`；`#wtToggle` 移出标题栏，房间栏末尾新增 `#wtToggleSlot`、设置区新增 `#wtSetupToggleSlot`，`updateRoomUi()` 按是否有房间搬运开关；移除 `.wt-pick-dock`，`#wtPickToggle` 移到 `.wt-controls` 第一位，`#wtPickBox` 移到控制行下方；控制行顺序为 `#wtPickToggle`、`#wtResync`（文案「同步」）、`#wtPlayBtn`、`#wtSeek`、`#wtTime`、`.wt-vol-group`（`#wtMuteBtn`+`#wtVolume`）、`#wtFullBtn`；悬浮框右下角新增 `#wtResizeHandle`。
- **交互与样式**：新增 `floatMaxWidth()`/`setFloatWidth()`/`restoreFloatSize()`/`bindFloatResize()`，拖动右下角拖柄按比例缩放（最小 240、最大 1200 且不超出视口），宽度存 `localStorage['denpara.watch.float.size']`，窗口缩放时自动夹紧；`updatePlayButtonLabel()` 只显示 `▶`/`⏸` 三角（title 说明播放/暂停/观众本地同步）；`setPickOpen()` 切换 `#wtPickBox` 展开与按钮文案；`watch-together.css` 收窄标题栏与行距、`.wt-resize`、`.wt-vol-group` 不换行、`.wt-pick-box` 普通流布局，并缩小全部按钮 padding/字号。
- **文档与验证**：更新 `docs/dev/features/watch-together.md`、`docs/dev/features/frontend-panel.md`、本 CHANGELOG 与 `SYMBOL_MAP.md`；`node --check src/public/watch-together.js` 通过。未重启运行中的客户端，需用户自行重启并 `Ctrl+F5` 后实机验证拖动缩放、点播栏展开与按钮换行表现。

### 2026-12-24 一起看视频：悬浮媒体框、可收缩点播小框与移除邀请/弹幕侧栏

- **需求**：一起看视频改为不影响打字与切换账号的悬浮媒体框；取消入口链接、邀请文本与旁边的成员/聊天栏；下方「点播」改为跟随媒体框、可收缩的正方形小框；「重新同步」移到播放按钮旁。
- **前端 DOM**：`modalTemplate()` 由全屏遮罩弹层改为固定定位悬浮框 `.wt-float#watchMask`（保留 `open` 类与 `role="dialog"`），新增标题栏 `#wtDragHandle`（含 `#wtToggle` 开关、`#wtCloseX` 与拖动标记）；移除 `#wtCopyLink`/`#wtCopyInvite`/`.wt-side`（`#wtMembers`/`#wtChatLog`/`#wtChatInput`/`#wtChatSend`）；`#wtResync` 移入 `.wt-controls` 紧邻 `#wtPlayBtn`；换片区 `.wt-source#wtSourceRow` 移入媒体画面右下角 `.wt-pick-dock#wtPickDock`（`#wtPickToggle` 展开 / `#wtPickBox` 正方形小框 / `#wtPickCollapse` 收起 / `#wtQuality`/`#wtReloadBili`/`#wtSourceHint` 保留）。
- **交互与样式**：`ensureModal()` 调用 `bindFloatDrag()`，新增 `setFloatPos()`/`restoreFloatPos()`/`bindFloatDrag()` 支持标题栏拖动、窗口缩放回弹与位置持久化 `localStorage['denpara.watch.float.pos']`；`openModal()` 恢复位置、`closeModal()` 收起点播小框；新增 `setPickOpen()` 切换小框展开/收起。清理已无 UI 的 `wtCopy`/`safeOrigin`/`renderMembers`/`renderChat`/`clearChatUi`/`appendChatMessage`/`sendChat` 及 SSE 中的渲染调用（`members/chat-log/chat` 数据仍保留在状态中兼容协议）。重写 `watch-together.css`：`.wt-float` 固定右下（`z-index:95`，无遮罩、不拦截页面输入）、`.wt-pick-dock/.wt-pick-box` 正方形可收缩小框、窄屏适配，移除成员/聊天样式。
- **文档与验证**：更新 `docs/dev/features/watch-together.md`、`docs/dev/features/frontend-panel.md`、`docs/dev/tools/refresh-symbol-map.js` 与符号索引。`node --check` 通过；临时静态检查 `watch-frontend-check.js` 补充悬浮框/点播框/`#wtResync` 邻接/旧 UI 移除与 CSS 断言并通过；`watch-drrr-test.js`、`watch-v2-test.js`、`watch-hardening-test.js`、`watch-lock-live-check.js`、`watch-test.js` 全部通过。未重启运行中的客户端；需用户自行重启并 `Ctrl+F5` 后实机验证浏览器视频播放、拖动、点播小框与切房/切账号询问。

### 2026-12-24 一起看：代码层锁定同步服务、房间锁、内置限流与 peek

- **需求**：同步服务为公用共享服务，客户端代码层锁定地址/令牌、界面不可改；一起看房间号使用不可逆哈希派生（`dr_`）；切换房间/账号参考点歌房间锁（有视频时询问，不打断播放）；防滥用依靠网络/网关/限流/令牌轮换，服务端补内置限流与配额。
- **代码层锁定配置**：`src/watch.js` 顶部新增常量 `LOCKED_WATCH_SYNC_URL`、`LOCKED_WATCH_ACCESS_TOKEN`（分享版可留空；本分发版已填入默认同步服务地址与令牌，真实值只维护在 `src/watch.js` 一处，不再占用 `src/personal.js`，之前加到 personal.js 的两个字段已移除）。`_initLockedConfig()` 支持构造参数 `opts.lockedSync: {url, token}` 仅测试覆盖；`cleanToken()` 导出；`LOCKED_WATCH_SYNC_URL` 非空即锁定，覆盖 `data/watch.json` 里的旧地址/令牌，`_statePayload()` 返回 `config.locked:true`、`syncUrl:''`、`hasAccessToken`（不回显地址/令牌），`_saveConfig()` 不把锁定地址/令牌落盘；`POST /api/watch/connect` 在锁定模式携带 `syncUrl`/`accessToken`/`clearAccessToken` 返回 403，仍允许 `enabled` 等；`_proxySync` 转发时自动附加 `X-Watch-Access` 并拼接前缀路径。
- **前端锁定 UI 与房间锁**：`src/public/watch-together.js` 锁定模式隐藏 `#wtUrlRow`/`#wtTokenRow` 并显示 `#wtLockedConfigHint`，`wtSaveConfig`/清除令牌直接拒绝，失败提示改为通用网络提示；邀请文本不再包含同步服务地址；`wtConfirm(msg, opts)` 透传 `uiConfirm` 选项。新增 `drrr-watch-room-lock` 房间锁（`watchLockRead/watchLockSet`）、`readDrrrObservations()` 汇总所有本地在线账号真实房间、`wtPeekRoom`（调 `/api/watch/drrr/peek`，4s 缓存）、`wtSwitchLockToRoom`、`updateLockUi`、`#wtLockHint`/`#wtSwitchRoom`；`readDrrrContext()` 只读 `S.state.room.realId`（缺真实 ID 提示等待/重新进房，不再用房间名或 `room.id` 兜底）；切账号/切房间保持锁定与播放，仅当锁定房间或新房间有视频时询问「解除并切换/保持当前」，取消后记住 `accountId|roomId` 不再重复询问，两边都无视频自动跟随；关闭弹层/关闭总开关清锁。`watch-together.css` 增加 `.wt-lock-hint`。
- **真实房间 ID 通道**：`src/accounts.js` 新增 `exactRoomId(room)`（纯真实房间 ID，不回退房间名）；`snapshot().room.realId` 与 `listAccounts()[].roomRealId` 提供真实 ID，原 `room.id`/`roomId` 兼容键保留。
- **同步服务 `src/watch-sync-server.js`**：新增只读 `GET|POST /api/watch/drrr/peek?drrrRoomId=`（不建房，返回 `{ok,roomId,exists,hasVideo,title,online}`）；内置限流/配额（每 IP 60s 总请求 600 / POST 120 / enter 与建房 60，单聊天成员冷却 250ms，房间 500、单房成员 50、总成员 5000、SSE 总数 1000、单房 120、单成员 3；超限 429，单房满员保留 400「房间人数已满」；`--trust-proxy` 才采信 `X-Forwarded-For`）；清理过期限流桶；CLI 增加 `--max-rooms`/`--max-streams`/`--rate-limit`/`--trust-proxy` 并更新帮助文本；更新服务说明页文案。
- **公开前服务端加固**：`src/watch-sync-server.js` 新增单 IP 活跃 SSE 上限 `maxStreamsPerIp`（默认 32，`--max-streams-per-ip`，`_streamIpCounts` 在 `_handleStream` 计数、断开/清理递减）、全服务每限流窗口新建房间熔断 `maxNewRoomsPerWindow`（默认 60，`--max-new-rooms`，仅新建 `w_`/`dr_` 房计数，加入已有房间不受影响）、`--disable-manual-rooms`（禁用 `POST /api/watch/rooms` 返回 403）、Node HTTP 层 `requestTimeout=30s`/`headersTimeout=15s`/`keepAliveTimeout=10s`/`maxHeadersCount=100` 与 `maxConnections`（默认 2000，`--max-connections`）；帮助文本同步。
- **文档**：重写 `docs/dev/features/watch-together.md`（锁定模式、房间锁规则、限流/配额/peek、部署建议与验证要点），同步更新 `server-api.md`、`frontend-panel.md`、`AGENTS.md`、本 CHANGELOG 与 `SYMBOL_MAP.md`。
- **验证**：`node --check src/watch.js src/watch-sync-server.js src/public/watch-together.js src/accounts.js src/personal.js` 通过；仓库外临时测试（临时目录、假数据、随机端口）通过：`watch-drrr-test.js`（原有 DRRR 绑定/前缀/令牌/兼容）、`watch-v2-test.js`（锁定模式 state/connect/转发、锁定配置不落盘、peek 不建房且反映 hasVideo、每 IP 总请求/POST/enter 429、房间数/成员数/聊天冷却/SSE 连接配额与释放后重连）、`watch-frontend-check.js`（前端静态检查：锁/peek/锁定 UI/真实房间 ID/无旧房号回退/`#btnWatch` 顺序/CSS）、`watch-hardening-test.js`（CLI 新参数帮助、`--disable-manual-rooms` 403、`maxNewRoomsPerWindow` 熔断 429 且加入已有房间仍可、`maxStreamsPerIp` 跨成员 429 且断开恢复、`server.maxConnections` 生效）；`node src/watch-sync-server.js --help` 正常。**未重启运行中的客户端、未接触真实 `config.json`/`data/`/密钥**；真实浏览器视频播放、B 站解析、自动播放拦截与切房/切账号询问需用户重启客户端并 `Ctrl+F5` 后实机验证。

## 1.1.7（2026-12-24）

### 2026-12-24 发布 Denpara 1.1.7

- **版本**：`package.json`、`package-lock.json`（顶层及 `packages[""]`）升至 **1.1.7**；发布内容包含 PC 端局域网分享（手机浏览器访问受限面板，入口在左下角 🎨「皮肤·字体」弹层）、默认关闭的 FM 漫游总开关，以及启动器/守护健康探测与后台启停修复。详细实现与临时测试见下方 2026-12-24 各条记录。
- **发布**：更新分支 `update/denpara-1.1.7`、tag `v1.1.7`、Release `Denpara1.1.7` 与附件 `Denpara.1.1.7.zip`；公开内容不含本地 `config.json`、`data/` 账号数据、个人化 `personal.js` 与本地 README，更新分支 README/UPDATE_NOTES 使用简洁更新说明。

### 2026-12-24 新增「一起看视频」模块（📺 入口 + 独立同步服务 + 本机代理/B 站解析）

- **需求**：按 `DocThink/一起看视频-构想.md` 与同步房间思路新增「一起看视频」功能，左侧账号栏皮肤按钮（`🎨`）上方加 `📺` 入口；采用模块化/解耦方式，先支持直链（mp4/原生 HLS）与 B 站链接/BV 号，零 npm 依赖、无前端构建、不改现有 `/api/*`/`config.json`/`data/` 兼容契约。
- **独立同步服务 `src/watch-sync-server.js`**：`WatchSyncServer`（`start/stop/url/status`，零依赖仅元数据，不中转视频/不存 Cookie），房间 `w_<8hex>`、成员 `m_<8hex>`、成员密钥与房主令牌分离（公开状态不含密钥）；JSON API（创建/查询/加入/离开/心跳/状态控制/聊天）+ SSE `/api/watch/rooms/:id/stream`（`state/role/members/chat-log/chat/tick` 与 15s 心跳注释）+ `/api/watch/health`、`/api/watch/time`（毫秒时间戳，同时兼容 `/health` 与根路径说明）；支持 `controlPolicy:'host'|'everyone'`、房主转让（轮换 `hostToken`，仅经认证 SSE 单播给新房主）、离线/空房 TTL 清理、可选 `--persist` 快照原子落盘、CORS/OPTIONS；CLI `node src/watch-sync-server.js [--bind ip] [--port 8790] [--persist file] [--offline-timeout ms] [--empty-ttl ms] [--help]`（`--host` 为 `--bind` 别名）。导出 `WatchSyncServer`、`createWatchSyncServer` 及纯函数。
- **本地面板桥接 `src/watch.js`（`WatchBridge`）**：`PanelServer` 构造 `this.watch`（数据目录默认 `data/`），`_route` 静态/favicon 后优先处理 `/api/watch*`。本地保留 `GET /api/watch/state|config`、`POST /api/watch/config|connect`（存取 `data/watch.json`：`syncUrl/nickname/lastRoomId`，不写 `config.json`）、`GET/HEAD /api/watch/proxy`（带 UA/Referer/Range 拉流，SSRF 防护：仅 http/https、禁止内嵌账密、DNS 校验拒绝回环/内网/保留/CGNAT/link-local/组播、重定向 ≤4 次逐跳校验；测试开关 `watchAllowLoopbackProxy`）、`POST /api/watch/resolve`（BV/链接/`b23.tv`/`bili2233.cn` 短链展开 → B 站 view + playurl DASH 音视频清晰度/durl 兜底；直链回显）；其余 `/api/watch/*` 反向转发到 `syncUrl` 并管道 SSE，连接失败 502 中文提示。
- **前端独立模块 `src/public/watch-together.js` + `watch-together.css`**：自行注入 `#watchMask` 弹层并绑定 `#btnWatch`（`index.html` 中位于 `#btnAppearance` 上方，`watch-together.css` 在皮肤后加载，脚本在 `temp-log-viewer.js` 后；不改 `app.js` 主体）；支持创建/加入/离开房间、同步服务地址保存与测试、成员列表/房主转让/房间聊天、复制 `#watch=<房间号>` 链接与邀请文本、`#watch=` 自动打开；房主控制播放/暂停/拖动/换片，观众自动跟随；`/api/watch/time` RTT 估算偏移 + 500ms 本地漂移校正（>2s 或版本变化硬 seek，0.5–2s 直接 seek，0.08–0.5s `playbackRate` 微调 0.95–1.05）、自动播放拦截点击遮罩解锁、音量偏好持久化；B 站每客户端解析并选清晰度，`<video>`+独立 `<audio>` 双轨经本机代理播放，解析失败自动重试；样式 `.wt-*` 使用主题变量，窄屏单列。
- **文档**：新增 `docs/dev/features/watch-together.md`；更新 `docs/dev/README.md`、`docs/dev/AGENTS.md`、`docs/dev/features/frontend-panel.md`、`docs/dev/features/server-api.md`、`docs/dev/tools/refresh-symbol-map.js`、本 CHANGELOG、`docs/dev/SYMBOL_MAP.md`。
- **验证**：`node --check src/watch-sync-server.js src/watch.js src/server.js src/public/watch-together.js` 通过；仓库外临时测试（临时目录、假数据、随机端口）覆盖同步服务创建/加入/错误密钥/SSE 首帧与 `role`/权限拒绝/`everyone` 策略/房主转让旧 token 失效与新 token 单播/聊天鉴权/空房 TTL 回收/快照恢复、`WatchBridge` SSRF 与 B 站纯函数/配置落盘/转发 SSE/假 `fetchImpl` 解析/本机代理 Range 与 Referer 透传、`PanelServer` 集成静态资源与 `#btnWatch` 按钮顺序，全部通过。**未重启正在运行的客户端、未接触真实 `config.json`/`data/`**；需用户自行重启客户端并 `Ctrl+F5` 刷新面板，另开终端运行 `node src/watch-sync-server.js` 后实机验收（需用户本机浏览器验证实际视频播放/自动播放拦截与 B 站接口可用性）。

### 2026-12-24 「一起看视频」改为自动跟随当前 DRRR 房间（无需手动建房/加入）

- **需求**：同一 DRRR 房间内的人打开「📺」即可一起看，不再由用户创建/输入房间号；不再用 `#watch=<房间号>` 链接加入房间。同步服务地址的部署方式需明确告知服务器管理方。
- **同步服务（`src/watch-sync-server.js`）**：新增 `deriveDrrrRoomId(drrrRoomId)`（`'denpara-watch:drrr-room:v1:' + drrrRoomId` 的 SHA-256 前 24 位，房间号 `dr_<24hex>`）；抽离 `_createRoomRecord` 供 `_handleCreate` 与新增 `POST /api/watch/drrr/enter` 共用；`enter` 校验 `drrrRoomId`，同 DRRR 房间首次进入创建绑定房间（标题取 `drrrRoomName`），房间改名时同步标题并广播，再用 `_joinRoom` 复用/新建成员；快照恢复接受 `w_`/`dr_` 两种房间号。原 `POST /api/watch/rooms` 与 `join/leave/state/chat/heartbeat/stream` 协议保持兼容。
- **前端（`src/public/watch-together.js`、`watch-together.css`）**：移除手动建房/加入/输入房间号表单，改为显示同步服务地址/昵称/当前 DRRR 房间绑定提示与「尚未进入 DRRR 房间」提示；新增 `readDrrrContext()`（读取全局 `S.state` 当前账号 `room.id/room.name/profile.name`，昵称留空回退角色名）、`bindingKeyOf()`、`enterDrrrBinding()`、`wtSyncDrrrBinding()` 与 1s 轮询（弹层打开期间），进入/切换/退出 DRRR 房间或切换账号时自动离开旧同步房间并 `POST /api/watch/drrr/enter` 重新绑定，失败 5s 后自动重试；首个进入者成为房主，可转交/控制；身份会话改为 `sessionStorage['denpara.watch.session.v2']`（按绑定键保存，刷新可复用）；URL 改为 `#watch=1`（旧 `#watch=<房间号>` 也会打开弹层但自动按当前 DRRR 房间绑定）；复制入口链接/邀请文本改为提示对方进入同一 DRRR 房间后点 📺；同步服务地址/昵称保存或测试后按键变化自动重新绑定。
- **文档**：更新 `docs/dev/features/watch-together.md`（含给服务器管理智能体的同步服务部署/URL 配置说明：仅 Denpara 面板进程需可达同步服务；反向代理需关闭 SSE 缓冲、健康检查/时钟/CORS 路径）、`server-api.md`、`frontend-panel.md`、`AGENTS.md`、`tools/refresh-symbol-map.js`、本 CHANGELOG、`SYMBOL_MAP.md`。
- **验证**：`node --check src/watch-sync-server.js src/watch.js src/public/watch-together.js` 通过；仓库外临时测试（临时目录、随机端口、假房间标识）验证 `dr_` 派生、同 DRRR 房间两次 `enter` 同房间且首入者房主、不同房间不同 ID、带 `memberId+key` 恢复身份与 `hostToken`、空标识 400、房间改名更新标题、原手动 `POST /rooms` 仍可用、`WatchBridge` 转发 `drrr/enter`、临时 `watch.json` 落盘。**未重启正在运行的客户端、未接触真实 `config.json`/`data/`**；需用户自行重启客户端并 `Ctrl+F5` 刷新面板，同步服务部署/URL 配置后实机验证。

### 2026-12-24 一起看：去掉昵称输入框，新增「开启/关闭一起看」开关

- **需求**：昵称不再由用户填写，统一使用当前 DRRR 房间内成员角色名；新增一个开启/关闭按钮控制一起看是否启用。
- **桥接配置（`src/watch.js`）**：`data/watch.json` 新增 `enabled` 字段（缺省/旧配置默认 `true`）；`GET /api/watch/state|config` 返回 `config.enabled`；`POST /api/watch/connect|config` 支持只传 `{enabled:false|true}` 更新开关，未传字段保持不变（只改 `syncUrl` 不会重置开关）；`nickname`/`lastRoomId` 读写保留兼容但前端不再使用。
- **前端（`src/public/watch-together.js`、`watch-together.css`）**：删除昵称输入框及 `wtNick` 引用；`readDrrrContext()` 始终取 `S.state.profile.name`（缺失时按 `profile.id` 从 `room.users` 取，仍无则「观众」），角色名变化时自动重新 `enter` 更新同步房间成员昵称；标题栏右侧新增 `#wtToggle` 按钮（开启时显示「关闭一起看」、关闭时显示「开启一起看」），点击调用 `POST /api/watch/connect {enabled}` 持久化：关闭后立即离开当前同步房间、隐藏房间界面并显示关闭提示且不再自动绑定；开启后测试同步服务并自动重新进入当前 DRRR 房间；关闭状态下打开弹层不会自动加入房间。
- **验证**：`node --check src/watch.js src/public/watch-together.js src/watch-sync-server.js` 通过；临时测试新增断言 `enabled` 默认 `true`、关闭/恢复持久化到临时 `watch.json`、只改 `syncUrl` 不重置 `enabled`；前端静态检查确认无 `wtNick`、含 `wtToggle`/开启关闭文案与开关样式；未重启正在运行的客户端、未接触真实 `config.json`/`data/`。需用户自行重启并 `Ctrl+F5` 刷新面板。

### 2026-12-24 一起看同步服务防暴露：`--base-path` 秘密前缀 + `--token` 访问令牌

- **背景**：公网部署 `IP:端口` 的同步服务无鉴权，扫描器可发现 `/api/watch/health`，知道地址的人可建房/加入/围观；HTTP 明文下聊天、视频链接与房主 token 可被链路截获。客户端 `WatchBridge` 本就支持带路径的 `syncUrl`，服务端此前未支持秘密前缀与令牌。
- **同步服务（`src/watch-sync-server.js`）**：新增 `normalizeBasePath`；构造/CLI 支持 `--base-path <path>`（只允许字母数字与 `._~-` 路径段，2~128 字符，自动规范化；启用后所有接口仅在该前缀下响应，根路径/旧 `/api/watch/*`/错误前缀一律 404，`url()` 与启动日志带前缀）与 `--token <secret>`（≤256 字符；启用后所有非 `OPTIONS` 请求须带 `X-Watch-Access` 头，常量时间比较，缺失/错误返回 403 `访问令牌无效`，`/api/watch/health` 与 SSE 同样校验）。默认无前缀/无令牌时行为与原版一致。
- **本地面板桥接（`src/watch.js`）**：`data/watch.json` 新增 `accessToken`（只存本机，不写 `config.json`）；`GET /api/watch/state|config` 返回 `hasAccessToken` 不回显明文；`POST /api/watch/connect|config` 支持 `accessToken` 设置/更换与 `clearAccessToken:true` 清除，只改地址/开关不会丢令牌；`_proxySync` 转发时自动附加 `X-Watch-Access` 头（浏览器不接触令牌）；带路径前缀的 `syncUrl` 仍按 `base.pathname + /api/watch/...` 正常转发。
- **前端（`src/public/watch-together.js`、`watch-together.css`）**：同步服务行下方新增密码型「访问令牌」输入框 `#wtAccessToken`（已设置时 placeholder 显示「已设置（留空保持不变…）」且不回填明文）与 `#wtClearToken` 清除按钮（仅已设置时显示）；保存/测试时若输入了新令牌则一并保存并清空输入框，清除令牌后自动按当前配置重新绑定；新增 `updateTokenUi()` 与密码输入框样式。
- **文档**：更新 `docs/dev/features/watch-together.md`（推荐公网部署命令、反代/HTTPS/Tailscale 建议、暴露面与共享秘密说明、验证要点）、`server-api.md`、本 CHANGELOG、`SYMBOL_MAP.md`。
- **验证**：`node --check src/watch-sync-server.js src/watch.js src/public/watch-together.js` 通过；临时测试（随机端口、临时目录）新增断言：带 `--base-path`/`--token` 启动后根路径与旧 `/api/watch/health` 404、前缀下无/错令牌 403、正确令牌 200、`url()` 含前缀、经面板桥接未配置令牌时转发 403、配置 `accessToken` 后 200 且 `state` 不回显明文、`drrr/enter` 可用、`clearAccessToken` 清除并落盘后再次 403；前端静态检查确认 token 输入/清除按钮/`hasAccessToken` 与开关样式存在。**未重启正在运行的客户端、未接触真实 `config.json`/`data/`**；需用户自行重启客户端并 `Ctrl+F5`，同步服务更换参数后用新 URL+令牌重新保存测试。

## 1.1.6（2026-12-23）

### 2026-12-24 音乐点播新增 FM 漫游总开关（默认关闭）

- **行为**：音乐抽屉新增「FM 漫游总开关」复选框 `#m-fm-roam`，每账号 `accounts[].music.fmRoam` 持久化，默认 `false`；未开启时 `#btnFm` 禁用、点击提示先勾选总开关，聊天 `/FM漫游`（及自定义别名）记日志忽略（启用 `fm-start` 失败回复时按该模板发送，默认静默）；已开启后面板按钮和聊天指令恢复原有 FM 漫游行为。关闭总开关会立即结束当前正在运行的 FM 漫游并通知房间（`stopFm(null,'FM 漫游总开关已关闭')`）。`/FM结束`、停止 FM 不受总开关限制。旧 `config.json` 缺少 `fmRoam` 时由默认值补为 `false`，无需改配置。
- **实现**：`src/config.js defaultMusic` 增加 `fmRoam:false`；`src/music.js` 新增 `fmRoamAllowed` getter（仅 `=== true` 为真），`startFm` 未开启时返回 `false` 不发通知，`_schedule`/`_fmNext`/`_onPlayed` 兜底检查总开关，`handleChat` 的 `fm-start` 分支先检查；`src/accounts.js snapshot().music` 暴露 `fmRoam`；`src/server.js /api/music/fm` 在 `on:true` 且未开启时返回 400，`/api/music/config` 与 `_applySave` 接受 `music.fmRoam` 并在关闭时停止 FM；`src/public/index.html` 增加 `#m-fm-roam` 复选框并更新提示，`src/public/app.js` 的 `S.fmRoamEnabled`/`renderMusicDrawerFromState`/`#m-fm-roam` change/`#btnFm` 点击联动。局域网分享页复用同一前端且 `/api/music/fm` 仍受后端总开关保护（分享白名单不含 `/api/music/config`）。同步更新 `docs/dev/features/music.md`、`frontend-panel.md`、`server-api.md`、`config-storage.md`。
- **验证**：`node --check` 通过（`config.js`、`music.js`、`accounts.js`、`server.js`、`public/app.js`）；临时假配置/假对象离线测试覆盖默认 `fmRoam=false`、旧配置补齐、总开关关闭时 `startFm`/`/FM漫游`/`/api/music/fm` 拒绝、开启后正常启停、配置关闭自动 `stopFm`、快照暴露 `fmRoam`；未用真实 `config.json`/`data/`、未连网、未重启正在运行的客户端，需用户重启客户端并 `Ctrl+F5` 后实机验收。

### 2026-12-24 修复手机分享端所有气泡被标成私聊

- **问题**：脱敏规则把 `secret` 键（历史/实时消息里表示「是否私聊」的布尔标记）替换成了字符串 `"[REDACTED]"`；前端 `renderTalkNode` 用 `!!m.secret` 判私聊，字符串为真值，导致手机端所有气泡都带 `dm` 私聊样式与「🔒 私聊」标识，和 PC 不一致；同时 `tripcode` 被替换成 `"[REDACTED]"` 会让每个用户显示 `# [REDACTED]`。
- **修复（`src/lanshare.js redactJson`）**：`secret` 键的布尔值原样保留（非布尔值仍按敏感字段替换为 `[REDACTED]`）；`tripcode` 字段统一置为空字符串（不泄露真实 TC，前端不显示占位符）。JSON 与 SSE 脱敏共用同一函数，两处同时生效。
- **验证**：`node --check src/lanshare.js` 通过；仓库外模块测试新增断言 `{secret:true, tripcode:'SECRET-TC', token:'x'}` → `{secret:true, tripcode:'', token:'[REDACTED]'}`、字符串 `secret` 仍被脱敏；模块测试与服务集成测试全部通过。未重启正在运行的客户端，需用户重启后手机刷新页面。

### 2026-12-24 修复局域网分享绑定到虚拟网卡 + 启动器首次启动延迟

- **问题**：Windows 上同时存在 `vEthernet (Default Switch)`（一个 172.x 虚拟网卡地址）和 `WLAN`（一个 192.168.x 局域网地址）；`listPrivateAddresses()` 按枚举顺序取了 vEthernet，分享地址显示为手机无法访问的虚拟网卡地址。另外 watchdog 首次被启动时也先等 15s（`hasExited(null)` 为真）再等 2 次探测，点「启动后台」后约 40 秒面板才可用。
- **修复**：`src/lanshare.js` 新增 `interfacePriority(name)`，`listPrivateAddresses()` 优先 IPv4 与真实 Wi-Fi/以太网，降低 vEthernet/Hyper-V/WSL/Docker/VMware/VirtualBox/VPN/Tailscale 等虚拟网卡优先级；`_resolveHost()` 默认取排序后首个地址。`watchdog.js` 仅在自己拉起的 `child` 存在且已退出时才进入 15s 重启等待；`child` 为空（首次启动）时检测到面板不可达立即启动客户端。
- **验证**：`node --check src/lanshare.js watchdog.js` 通过；本机 `listPrivateAddresses()` 输出中真实 `WLAN` 地址排在 `vEthernet` 虚拟网卡地址之前；仓库外模块测试与服务集成测试全部通过。未重启正在运行的客户端（当前进程仍为旧代码，需用户重启）。

### 2026-12-24 修复启动器/守护停止后重启打不开页面

- **问题**：后台启动器与 watchdog 用 `/api/state` 判活，无账号/无当前账号时该接口返回 404，面板明明在运行也被当成“未运行”，导致后台启动器不退出、watchdog 重复拉起客户端、端口冲突/旧进程残留，页面打不开；停止脚本只杀 node，留下的隐藏后台启动器还会在停止标记被清后再次拉起，且固定等 25 秒。
- **修复**：
  - `启动器/启动客户端.bat`、`启动器/启动守护.bat`、`启动器/启动客户端-后台.vbs`（`PanelAlive`/`stateUrl`）：健康探测改用始终 200 的 `/api/accounts`。
  - `watchdog.js`：新增 `HEALTH_API` 与 `panelAlive()`；`getState()` 为 null 时先确认面板存活，存活则清零失败计数并不重启客户端。
  - `启动器/启动客户端-后台.vbs`：新增 `LauncherCount()` 单实例检查（已有后台启动器时直接退出）；检测到面板已运行时弹窗后 `WScript.Quit`，不再继续留驻循环。
  - `启动器/停止客户端-后台.vbs`：同时终止后台启动器 `wscript`/`cscript` 进程与 `watchdog.js`/`index.js` 的 `node.exe`，轮询等待目标进程退出（最长约 10 秒）后清理 `data/.launcher-stop`（去掉固定 25 秒 sleep），并更新提示文案。
- **文档**：新增 `docs/dev/features/launcher-watchdog.md`，更新 `docs/dev/README.md`、本 CHANGELOG、`SYMBOL_MAP.md`。
- **验证**：`node --check watchdog.js` 通过；两个 VBS 在临时副本加 `WScript.Quit 0` 后用 `cscript //nologo` 编译检查 exit=0（UTF-16 编码保持）；未运行停止/启动脚本，未停止或重启正在运行的客户端。

### 2026-12-24 局域网分享：新增独立模块并接入左下角「皮肤·字体」弹层

- **需求**：手机同一 Wi-Fi 访问面板；可选是否设置访问密码；在左下角皮肤界面、字体下方新增「区域网分享」开关与输入口，默认关闭，勾选后才展开。
- **模块（`src/lanshare.js`）**：新增独立零依赖 `LanShareServer`（`start/stop/status/setPassword/disablePassword/kickSession/kickAll/exportCredential`），另起端口仅绑定内网 IP（拒绝 `0.0.0.0`/公网）反向代理到本机主面板；可选密码用 scrypt 加盐哈希 + `timingSafeEqual`（失败 5 次锁 30 秒）、HttpOnly SameSite=Strict 会话 cookie（仅内存）；白名单路由（GET 只读页面/状态/历史/大厅/音乐搜索/字体等，POST 仅发言与点歌操作）、JSON/SSE 递归脱敏敏感键、去除上游通配 CORS、Origin/Sec-Fetch-Site 校验；支持 CLI 与 `allowLoopback` 测试开关。导出 `LanShareServer`、`createLanShare`、`generatePassword`、`hashPassword`、`redactJson`、`isSensitiveKey`、`isAllowedBindAddress`、`listPrivateAddresses`、`DEFAULT_ALLOW`、`COOKIE_NAME`。
- **配置/服务（`src/config.js`、`src/server.js`）**：`config.client.lanShare` 默认 `{enabled:false,port:8787,requirePassword:true,credential:null}`（仅存 scrypt 哈希，不存明文不回显）。`PanelServer` 新增 `GET/POST /api/lanshare`（`_lanShareCfg`/`_lanShareStatus`/`_syncLanShare`/`_applyLanShareRuntime`/`_saveLanShare`）；`start()` 监听后自动恢复已开启的分享，`stop()` 先停分享；保存配置后同步启停，启动失败回滚配置与状态并返回 400。
- **界面（`src/public/index.html`、`src/public/app.js`）**：`#appearanceMask` 弹层字体区块下方新增「局域网分享」：`#lanShareEnabled` 默认未勾选，`#lanShareFields` 默认隐藏、勾选才展开（取消勾选立即保存关闭/停止分享）；含端口 `#lanSharePort`、访问需要密码 `#lanShareRequirePassword`、密码输入 `#lanSharePassword`（留空保持原密码）、`#btnApplyLanShare`、状态 `#lanShareState` 与分享地址/在线设备数 `#lanShareInfo`。`bindAppearance` 内新增 `lanShareUiSetExpanded`/`lanShareUiSyncPassword`/`lanShareRenderStatus`/`lanShareRefresh`/`lanShareApply`，打开弹层自动回填。
- **文档**：新增 `docs/dev/features/lanshare.md`；更新 `config-storage.md`、`server-api.md`、`frontend-panel.md`、`docs/dev/README.md`、本 CHANGELOG、`SYMBOL_MAP.md`。
- **验证**：`node --check src/lanshare.js src/server.js src/config.js src/public/app.js` 通过；仓库外临时测试（临时目录、假 manager、随机唯一端口）通过：模块级登录/错误密码/限速/cookie/kick/跨源/JSON+SSE 脱敏/白名单/路径穿越/POST 转发无 cookie/无密码模式/TTL 自动关闭/上游 502/非法绑定；服务集成级默认关闭/端口校验/需密码未填密码拒绝/启用+哈希落盘/登录后进入受限视图与 403/改密码旧会话失效/免密码/关闭释放端口/重启恢复/端口占用回滚。未重启真实客户端、未触碰真实配置/数据；需用户自行重启客户端并 `Ctrl+F5` 刷新面板后验收。

### 2026-12-24 收藏与历史重播：只信任歌名+歌手，旧地址缓存快检失败后按 ID / 重新搜源播放

- **需求/根因**：用户反馈音乐抽屉的收藏/历史里的歌经常播不了。排查确认旧历史有两条写入：`_onPlayed→_recordMusicPlay(song)` 保存可重新解析的网易/QQ `source+id`；`pollOnce→_recordNpHistory(np)` 对 `source:'direct'` 条目保存的是当次播放的临时 CDN 直链（`np.playURL`），旧 `appendLibrarySongRow/playSong` 重播时把旧 `shareURL/url` 原样发回 `MusicManager.play`，`direct` 条目走到 `if(song.shareURL)` 直发过期链接（`_playOfficialOnly` 同样落回）；旧去重键按 `source:id`/`source:name:artist` 不同，导致同一首自己点的歌双写（可播的 netease 行 + 失效的 direct 行）；旧 `_recordNpHistory` 只读 `np.artists/artist/ar`，但 DRRR 网易 np 的歌手在 `np.info.artists`、direct np 无独立歌手（name 是「歌名 - 歌手」），造成历史大量空 artist，QQ 兜底也因 artist 为空失效。旧 `musicKeyOf` 按 `source:id`，搜索页与直链历史认不出同一首歌的收藏星标。**只读汇总**当时工作区 6 个账号历史 523 条：direct 351（67%，空 id/空歌手/带临时直链）、netease 168、qqmusic 4，空 artist 458（88%），约 44 条带歌手网易记录与同名 direct 记录在 2 分钟内成对双写（数据未复制/未用于测试）。
- **新结构/纯模块 `src/music-library.js`**：条目 `{name,artist,at}` 为身份；可选 `source/id` 仅在 `netease` 纯数字 ID 或 `qqmusic` 非空 mid 时保留（只作匹配提示）；可选 `lastUrl/lastUrlAt` 仅作带时效的快速播放缓存；不写旧 `url/shareURL/duration/fee`。`libraryNormText`（NFKC/小写/空白折叠，保留版本括号）、`libraryArtistText`（数组/对象歌手统一 `' & '`）、`librarySongKey`（`norm(name)+'\u0001'+norm(artist)`）、`splitCombinedSongName`（按最后一个 ` - ` 拆）、`normalizeStoredUrl`、`normalizeLibraryEntry`（artist 依次取 `artist/artists/ar`、`info.artists/info.singer/info.artist`，都空才拆「歌名 - 歌手」；lastUrl 取 `lastUrl` 其次旧 `url/playURL`，不取页面 `shareURL`）、`mergeLibraryEntry`（补缺失提示，较新/同毫秒后合并的 lastUrl 覆盖旧缓存，at 取较新）、`normalizeMusicLibrary`（同 `source:id` 有歌手旧记录先补网易 np 缺歌手；再按歌名+歌手去重合并）、`cloneLibraryEntry`。`src/music.js`/`src/accounts.js` 引入该模块；`docs/dev/tools/refresh-symbol-map.js` 加入新文件说明。
- **写入/迁移**：`AccountRuntime` 构造时读取收藏/历史后 `normalizeMusicLibrary(...).slice(0,200)`，与旧 JSON 不同则经 `saveJSONFile` 原子写回（旧文件仍可读、迁移离线完成；旧 direct 行拆歌名歌手、保留旧 `url/playURL` 为 lastUrl 缓存，旧网易 np 行可从同账号同 ID 的 onHistory 记录补歌手；双写合并保留 ID 提示+最新可播缓存）。仍缺歌手的网易旧条目：`start()` 延迟 1.5s（unref timer，`stop()` 清理 `_libraryHydrationTimer`）调用 `hydrateLibraryArtists(loader=fetchSongDetails)` 按 ID 批量查一次详情补 name/artist 并合并回写；失败/离线静默，重播仍可直接用 ID。`_recordMusicPlay(song)` 只写规范字段，`lastUrl` 取 `_playedUrl||lastUrl||playURL||url`；`_playCandidates` 确认 np 成功后把 `playedAudioUrlOf(np)`（`np.playURL||np.url`，只收绝对 http(s)）附在 `actual._playedUrl` 供 `_onPlayed/onHistory` 记录，并回传 `source/id/playedUrl`；`_recordNpHistory(np)` 直接交规范化（补 `np.info.artists`、direct np 拆名、仅有效网易/QQ ID）；`musicEntryKey` 改用 `librarySongKey`，2 分钟内连续同歌更新同一条并 `mergeLibraryEntry`。`addMusicFavorite` 同样规范化，可只传歌名+歌手；`removeMusicFavorite` 只按歌名+歌手键移除。
- **重播 `MusicManager.replayLibrarySong(raw)`**：`isSending` 锁内/在房间校验后 `normalizeLibraryEntry`；① **旧地址快路**：仅 `directMode!==false` 且 `lastUrlAt` 未超过 `REPLAY_URL_CACHE_TTL_MS=6h` 时 `_probeReplayUrl→probeReplayUrl→probeAudioUrl(url,0,{timeoutMs:REPLAY_URL_PROBE_TIMEOUT_MS=2500,deadline})`（Range GET，总预算含重定向，CORS/音频校验沿用）；探测通过后仍用 `_playCandidates([{url:lastUrl,tag:'旧链接快播',song}],undefined,{confirmTimeoutMs:REPLAY_CACHE_CONFIRM_MS=6000})` 发 DRRR 并以 np 确认，成功 `via:'cache'`；探测失败或 np 未确认回退并记 `cacheDead`。`directMode=false` 不把可能第三方解析的旧直链绕过开关发出去。② **ID 提示**：有网易/QQ `source+id` 时用只含 `{name,artist,source,id}` 的 hint 调 `_playInner` 按 ID 重新解析（`via:'id'`），失败继续。③ **重搜** `_replayByLibrarySearch(entry)`：`歌名 歌手` 经 `variants+searchNetease+enrichSongs`，`filterLibrarySongMatches` 严格 `nameConsistent+artistConsistent(有歌手时)+versionConsistent`（缺歌手只同名同版本），`rankSongs` 顺序最多 `NET_EASE_MAX_TRIES`，逐个 `_playInner`（原完整音源链，遵守 directMode）；都不行再搜 QQ 同名同歌手（`QQ_MAX_TRIES`）→ 成功 `via:'search'`；全部失败 `{ok:false,error,cacheDead?,cacheStale?}`，不播不匹配歌、不把旧 URL 当唯一来源。为复用锁把原 `play` 主体抽成 `_playInner`（`play` 只负责校验+持有/释放 `isSending`），`_onPlayed`/`_onShared`/FM/点歌回复语义不变。
- **API/账号层/前端**：`server.js /api/music/play` 新增可选 `fromLibrary:true`，要求 `song.name` 非空→`rt.replayMusic(song)`，其余旧逻辑不变；`AccountRuntime.replayMusic(song)` 调 `music.replayLibrarySong(entry)`：成功把 `title/artist/source/id/playedUrl` 回写同旧键的收藏与历史（`lastUrlAt=now`），失败且 `cacheDead||cacheStale` 只清 `lastUrl/lastUrlAt` 保留歌名歌手/ID 提示，`normalizeMusicLibrary` 合并去重后保存+`pushState`。`app.js`：`musicLibNormText/musicKeyOf` 改用歌名+歌手键（与 `librarySongKey` 一致）；`appendLibrarySongRow` 点播 `playSong(song,play,true)` 不再组装旧链接；`playSong(song,btn,fromLibrary)` 仅在库行时 POST `fromLibrary:true`，重播失败 toast「重播失败：…」；搜索页普通点播 payload 不变。`index.html` 音乐页签下方常驻 `#musicLibraryHint`：「收藏和历史只保存歌名与歌手，重新点播时会重新找源并确认播放；会先尝试上次仍可用的播放地址，失效后再搜索。搜歌可能找不回完全同一个版本，不在网易/QQ 曲库里的外部直链音频也可能无法重播。」
- **文档**：更新 `docs/dev/features/music.md`（新增「收藏与历史重播」章节+数据段）、`server-api.md`、`frontend-panel.md`、`docs/dev/AGENTS.md`、`docs/dev/tools/refresh-symbol-map.js`、本 CHANGELOG、两份 `SYMBOL_MAP.md`，并同步工作区文档副本。
- **验证**：`node --check src/music-library.js src/music.js src/accounts.js src/server.js src/public/app.js` 通过；临时目录假数据 `_tmp_musiclib_test.cjs`（`node:test`，未读真实 config/data、未用真实账号/DRRR/音乐接口）**20/20**：旧 direct/netease np 迁移字段、双写合并与落盘字段、Live 版本不合并、前后端键一致、严格候选过滤、`playedAudioUrlOf`、重播缓存命中（含短确认预算）/探测失败→ID→搜索回退/探测通过但 np 未确认 `cacheDead`/TTL 跳过/`directMode=false` 不快播/锁与缺信息错误、`_playCandidates` 回传 `playedUrl/source/id` 并附 `_onPlayed`、`_confirmPlay` 超时透传、`_recordMusicPlay`+`_recordNpHistory` 合并、收藏仅规范字段与跨来源星标、`replayMusic` 成功回写/失败清缓存、`hydrateLibraryArtists` 注入 loader 补歌手/失败静默；临时唯一端口 HTTP 冒烟验证 `fromLibrary` 进 `replayMusic`、缺歌名 400、普通点播仍走 `play`、`/api/music/fav` 只传歌名+歌手可增删；静态断言前端 `musicKeyOf`/payload/提示/后端分支。未重启运行中的 Denpara、未修改真实 `data/`（迁移在用户重启加载时执行）、未发布；待用户自行重启正式版并 `Ctrl+F5` 后实机验收真实旧链接探测/重源、旧历史迁移显示与浏览器音频。

### 2026-12-23 房间音乐锁优化：主按钮只控锁定音轨、自定义房名信息框、四态新鲜度、实时 np 提前刷新

- **需求/复现**：用户在锁定房间 A、查看房间 B 时点暂停（暂停 A）再点播放，被提示“当前房间这首歌已经播完了”。根因不是 A 结束，而是主按钮兼任“控制当前音轨”和“尝试改听查看房 B”：B 的旧 np 已结束，主按钮去探测 B。用户确认继续优化，并要求可触屏的完整房名信息框、明确区分不可用、降低后台新歌发现延迟；多标签选主仍不做。
- **1）主按钮与改听彻底分离（`src/public/app.js`）**：锁定时 `#npPlay` 只操作 `npLockedActiveInfo` 的锁定音轨：播放→暂停（「⏸ 暂停」）、暂停→继续（「▶ 继续」）、自动播放被拦/失败→「▶ 重试」、结束/无地址/等待→禁用等待；**完全不调用 `viewedNpInfo()/npIsAlive(viewed)`、不探测 B、不弹确认**。独立次要 `#npSwitchViewed` 锁定态文案「解锁并改听」，只有 `npSwitchToViewedSong→npRequestUnlockAndPlayViewed` 才探测 B 并 `uiConfirm` 后切换，B 的播完提示只属于这个明确动作。`npRenderLockedBar` 中删除所有 canPrompt/主按钮解锁分支；`npRequestUnlockAndPlayViewed` 保留取消无副作用/确认才解除切播/过期版本防护。
- **2）自定义信息框替代原生 title**：`index.html` 新增 body 下 `#npLockPopover`（标题、关闭、完整房名 `#npLockPopoverName`、实时 `#npLockPopoverStatus`、`#npLockPopoverUnlock`、保持当前播放说明）；`app.js` 新增 `npLockedStatusText/npLockPopoverFill/npLockPopoverPosition/npShowLockPopover/npHideLockPopover/npScheduleLockPopover/npOnRoomLockButtonClick/npUnlockCurrentRoomFromPopover`。`#npRoomLock` 仍固定「🔒 已锁定」但不设 title；桌面悬停约 180ms/键盘 focus 显示、移出约 160ms/失焦隐藏，移到框内/框内聚焦保持；点击/触屏点击固定、再点/关闭/外点/Esc 收起；`position:fixed` 按按钮矩形和视口防溢出，房名 `.np-lock-pop-name` `overflow-wrap:anywhere` 自动换行不截断。点击锁图标只开/收信息框，绝不直接解锁；框内「解除锁定」才显式解除并**保持当前播放**：写当前查看歌曲 `keep` 偏好 + `npUnlockHoldKey`，普通 `updateNpBar` 对此时该账号+该查看歌曲跳过自动跟播/询问，直到主按钮/改听/查看歌曲变化；不会自动改听 B，也不再多弹普通询问。`npRenderRoomLockButton` 的 `aria-haspopup/expanded/label` 更新。
- **4）四态与后端新鲜度**：`NP_OBSERVATION_STALE_MS=30000`；`npLockedTargetState` 返回 `active/empty/stale/unavailable`（保留 `npLockedObservation` 仅 active）。`npRoomObservationEntries` 保留 `npObservedAt/npVersion`，`S.state` 覆盖列表；`applyAccounts/onState` 缓存元数据。`npApplyLockedPlayback`：新鲜 active 才可启动/换歌；`empty/unavailable` 清 audio+npActive 静音等待；`stale` 不用旧 np 起播，已装载的锁定音轨保留并显示“暂时无法更新/正在重连”，心跳恢复继续核对；`npMusicBoxText`/横条/信息框区分“无在线账号/重连中/暂时没歌/已结束/播放/暂停/重试”。`src/accounts.js`：每轮成功 `pollOnce` 设 `npObservedAt=Date.now()`；换歌/换房 `npVersion++`；snapshot 顶层与 `music`、`listAccounts` 项新增 `npObservedAt/npVersion`；`syncRoomNp` 传播发现者观察时间/版本。
- **5）更快发现与轻量推送**：`accounts.js` `handleSocketTalk` 对未被门控的实时 `music` talk 调 `manager.requestRoomNpRefresh(roomKey,id)`，仍交原 `processTalk`；不直接把 talk.music 当房间 np。`AccountManager.requestRoomNpRefresh` 按房间 `NP_EVENT_REFRESH_DELAY_MS=300ms` 合并，只唤醒一个 online/half 仍在房账号（优先事件账号）；`AccountRuntime.requestNpRefreshSoon` 通过 `_wakeLoop` 提前跑正常 `pollOnce`，`stop/stopAll` 清 timer。`AccountManager.publishRoomNp` + `_roomNpPublished`：用现有 `panel.broadcastAll('room-np',{roomId,roomName,np,observedAt,version})`，换歌/换房 force 即时，同 np 约每 `ROOM_NP_HEARTBEAT_MS=1500ms` 至多一次轻量心跳，心跳不触发完整 `accountsChanged`；换歌/换房仍照旧广播账号列表。前端 `connectStream` 监听 `room-np`→`onRoomNpEvent`，仅接受 `observedAt` 不早于现值，更新该房间 `S.accounts` 条目与当前 `S.state` 的 np/时间/版本，并 `updateNpBar` 直接起播/刷新；旧/乱序事件忽略。`src/server.js` 无路由改动，沿用既有 broadcastAll。
- **改动文件/符号**：`src/public/app.js`（上述前端符号 + `npUnlockHoldKey/npLockPopoverPinned/npLockHoverTimer/npLockHideTimer/onRoomNpEvent/connectStream/onState/npAudioIntentRev` 等）、`src/public/index.html`（锁 + popover DOM）、`src/public/style.css`（`.np-lock-popover*`）、`src/accounts.js`（常量 + `npObservedAt/npVersion/_lastNpRoomId/_npRefreshTimer/_roomNpPublished/_npRefreshTimers/requestNpRefreshSoon/requestRoomNpRefresh/publishRoomNp/pollOnce/handleSocketTalk/syncRoomNp/snapshot/listAccounts`）；文档 `music.md`、`frontend-panel.md`、`accounts-runtime.md`、`server-api.md`、本 CHANGELOG、两份 `SYMBOL_MAP.md`（同步工作区文档包）。`src/server.js` 未改。
- **验证**：`node --check src/public/app.js src/accounts.js` 通过；临时假数据离线测试（未用真实 config/data/账号/音乐接口）：前端 VM **10/10**（主按钮只暂停/继续 A，即使查看的 B 已播完也不提示/不确认；B 有歌时主按钮仍只控 A、独立按钮取消/确认；自动播放被拦只重试 A；长房名信息框悬停/离开/点击固定/外点/Esc/不误解锁、框内解除保持当前播放；stale 保留并心跳恢复/离线不可用静音/旧事件不回退；observedAt=0 不起播；room-np 新歌直接跟播且同曲心跳不重载；空→歌→结束→清空→再出现；全局总闸/暂空/重开；挂起普通询问失效、同房多账号锚点、跨房同曲 reload、持久化重载；未锁定时普通跨房询问回归），后端假对象 **6/6**（force/心跳节流/离线排除、sync 元数据、房间 timer 合并、runtime 活动检查/唤醒、handleSocketTalk 仅 music 预约、pollOnce 时间/版本/force/sync/accounts 语义）。未重启客户端、未发布，待用户自行重启并 `Ctrl+F5` 实机验收自动播放策略、触屏信息框、后台延迟与音频连续性；多标签仍各自播放。

### 2026-12-23 同步听：新增「锁定房间音乐」（初版；主按钮/原生提示等交互已被上一节优化取代）

- **需求与行为**：锁定当前查看的房间后，只听这间房的音乐；切到其他有歌的房间只换界面，不弹普通“是否切换”询问、不重载/不抢占音轨。锁定房间在后台从无歌到有歌、换新歌时自动装载并尝试播放；歌结束、暂时无歌、目标账号离线时保持锁定并静音等待，**绝不回落到当前查看的房间**。全局同步听关闭仍优先，重新开启后继续只播锁定目标。刷新后锁仍保留；播放仍只在面板页面存活且浏览器允许自动播放时发生。
- **仅前端**：`src/public/app.js` 新增 `NP_ROOM_LOCK_KEY='drrr-np-room-lock'`，localStorage 存 `{roomId,roomName,lockedAt}`；按房间 ID（不是账号/房名）锁定，同房间多账号取最新有效快照。未改后端轮询、`/api/*`、SSE、账号配置、`config.json`、`data/` 或点歌/FM/专辑服务端逻辑；所有房间的 np 元数据仍照常加载，只有锁定房间进入 `<audio id="npAudio">`。`npActive` 增记 `roomId`，跨房同曲也要重新归属并强制 reload；同房多账号仍是同一场的不同快照时保留原锚点，不重载、不校时。
- **核心实现**：`npRoomObservationEntries` 汇总在线/半静默账号 np（当前查看账号的 `S.state` 覆盖缓存，排除 offline/full 旧记录），`npLockedObservation` 为锁定目标取最新；`npApplyLockedPlayback` 决定清空等待/跟播/保留，`npAdoptLockedSong` 在歌未结束时自动播；`npRenderLockedBar`、`npRenderRoomLockButton`、`npMusicBoxText` 只把锁定音轨当主播放，其他有歌房间作「正在查看（未播放）」次要提示。`updateNpBar` 在全局同步听判断后、普通自动跟播/询问前进入锁定分支；账号列表与状态驱动跟播，`npTick` 即使 `npActive=null` 也每秒兜底，`connectStream` 的 `es.onopen` 与窗口可见/聚焦/online 复查账号快照补 SSE 断线空档；`syncListenEnabled` 记住最近一次全局总闸，避免切账号空档误播。
- **解除确认与竞态**：查看其他有歌房间且锁定主音轨暂停/结束/等待时，主「同步听」或独立「解除并切换」走 `npRequestUnlockAndPlayViewed`，明确询问是否解除锁定并切到当前查看歌曲；取消/Esc/遮罩保持锁定与原音轨，确认才清除锁并切播，且先写入该账号+歌曲的 `switch` 选择以免解锁到切歌之间再次弹普通询问。查看锁定房间本身/查看房无可播音乐时主按钮只恢复锁定音轨；`#npRoomLock` 显式点击直接开/关。`npRoomLockSet` 递增 `npPolicyRev`、取消挂起的普通切歌探测并用 `npSwitchPrompt` 关闭已打开的普通询问；`npAudioIntentRev` 让过期 `play()` 回调不覆盖新状态；浏览器拦截自动播放/播放失败时 `npLockedRetryNeeded` 让下一次主按钮优先重试锁定音轨而不是解锁或偷播查看房。
- **UI**：`src/public/index.html` 在 `#npBar` 标签后加 `#npRoomLock`；`src/public/style.css` 新增 `#npBar #npRoomLock` 普通/锁定/禁用样式及手机、平板最大宽度。锁定后按钮只显示固定短文案「🔒 已锁定」，不再把可能很长的房间名塞进按钮；完整房名放在 `title` 原生悬停提示（两行：已锁定房间：【完整房名】/ 操作说明）和 `aria-label`。`npBox` 与同步听栏提示禁止再把当前查看房间显示成锁定期间正在播放。
- **改动文件/符号**：`src/public/app.js`（`NP_ROOM_LOCK_KEY`、`npRoomLockGet/Set/Write`、`npViewedRoomId/Name`、`npRoomObservationEntries`、`npLockedObservation`、`npLockedActiveInfo`、`npLockedSongStillWanted`、`npAdoptLockedSong`、`npRenderRoomLockButton`、`npMusicBoxText`、`npApplyLockedPlayback`、`npRenderLockedBar`、`npRequestUnlockAndPlayViewed`、`npToggleCurrentRoomLock`、`npPolicyRev`、`npAudioIntentRev`、`npLockedRetryNeeded`、`loadNpAudio/syncNpPlay/npAutoplayIfAlive/npAdoptCurrentSong/npSwitchToViewedSong/updateNpBar/npTick/bindNpBar/setNpRoomNowUi`、`applyAccounts/connectStream` 挂载点）、`src/public/index.html`、`src/public/style.css`；文档 `docs/dev/features/music.md`、`frontend-panel.md`、本 CHANGELOG、两份 `SYMBOL_MAP.md`（同步工作区文档包）。
- **验证**：`node --check src/public/app.js` 通过；临时假 DOM/假音频/假账号快照的 Node VM 行为测试 **9/9** 通过：锁定切到另一有歌房不弹窗不切不重载、后台目标换新歌跟播且查看房换歌不影响、锁定空房等待→有声自动播→结束静音不回落→清空→再次出现新歌、主同步听取消/确认解除、自动播放被拦后点击优先重试目标、同房多账号快照不重载/新歌由另一账号先看到仍跟播/跨房同曲重新归属并 reload、全局总闸/目标离线、挂起普通询问失效/显式解锁恢复普通规则/持久化重载、独立切换按钮取消。未用真实账号/真实音乐地址或运行中服务，**未重启客户端**；需用户自行重启磁盘版本并 `Ctrl+F5` 后实机验收自动播放策略、音质/进度与 UI。浏览器后台节流、跨标签页同时开两个面板各自播放不在本次自动测试范围。

### 2026-12-23 Bot 配置：改为输入后自动保存（顶部常驻「输入后自动保存」提示，按大项独立防抖/局部保存）

- **需求**：用户反馈分项保存仍不够方便，选择「输入之后自动判定保存」，并要求在 Bot 配置最上面明确写「输入后自动保存」。
- **界面**：`buildBotConfigSection` 最顶部新增 `.bot-autosave-bar`：左侧 `.bot-autosave-note`「⚡ 输入后自动保存」，右侧 `#botAutosaveState` 状态（等待自动保存…/正在自动保存…/已自动保存 时间/未保存（大项）：错误）。移除所有 `data-bot-save` 分项保存按钮和 `data-cfg-save="bot"` 整表单保存按钮；Bot 预设仍默认收起，`btnSaveBotPreset` 保持「另存为预设」次要按钮并更新提示「上面的修改会自动保存」。`saveConfigModule` 不包含 `bot` 分支，其余模块不变。
- **自动保存实现（`src/public/app.js`）**：`BOT_SECTION_LABELS`/`BOT_SECTION_KEYS`、`BOT_AUTOSAVE_DELAY_MS=700`、`botAutoSave`（session/accountId/timers/inFlight/queued/errors/errorSeq/rev/lastSavedPayload/lastSavedAt/seq）。`bindBotAutoSave(root)` 对 `.cfg-mod[data-cfg-mod="bot"]` 做 input/change 事件委托（`data-bot-section` guard/schedule/commands/command-whitelist→whitelist/custom-events→events，bot-presets 忽略；`#btnAddBotEventRule` 与 `[data-bot-event-delete]` 点击也保存 events），并记录各 scope 的初始 payload 基线。`scheduleBotAutoSave(scope, delayMs)` 按大项防抖 700ms，连续输入重置计时器。`flushBotAutoSave(scope, session)` 用 `readBotSectionPayload(scope)` 只读取校验本大项（guard→`bannedWords`+`toggles.guard`；schedule→`readScheduleFieldsPayload()`；commands→`commandAliases`+`commandReplies`+`commandFailureReplies`；whitelist→`commandWhitelist`；events→`customEvents`），通过 `/api/ai {action:'save'}` 局部提交。校验/服务器失败只在顶部 `#botAutosaveState` 显示错误（`data-state="error"`），不发半截请求、不弹 toast、不丢草稿、不改 `S.state.ai`，再次编辑自动重试。成功更新 `lastSavedPayload`/`lastSavedAt`，`syncBotSectionAfterSave(scope, ai, refill)` 同步 `S.state.ai`；仅当没有更新草稿（`rev`/`timers`/`queued` 判定）且用户当前不仍停留在该大项（`document.activeElement` 不在该 `data-bot-section` 内）时回填规范化控件，避免防抖保存打断光标或吃掉刚输入的换行。通过 `inFlight`/`queued` 保证同一大项不并发提交，保存期间的新编辑保留并在响应后自动补存最新值，旧响应不回填。`resetBotAutoSave()` 在 `openConfig` 重开时取消待执行定时器、递增 session 让旧响应失效；`flushPendingBotAutoSaves()` 在关闭配置按钮与 `switchAccount` 切号前立即提交防抖中的修改；`botAutoSave.accountId` 固定绑定账号防止切号误存。
- **样式**：`src/public/style.css` 移除 `.bot-section-head*`/`.bot-section-actions*`，新增 `.bot-autosave-bar`/`.bot-autosave-note`/`.bot-autosave-state` 与 `data-state` 的 pending/saving/saved/error 配色；保留 `.bot-preset-save-btn`。
- **改动文件/符号**：`src/public/app.js`（`BOT_SECTION_LABELS`、`BOT_SECTION_KEYS`、`BOT_AUTOSAVE_DELAY_MS`、`botAutoSave`、`readBotSectionPayload`、`resetBotAutoSave`、`renderBotAutoSaveStatus`、`scheduleBotAutoSave`、`flushBotAutoSave`、`bindBotAutoSave`、`flushPendingBotAutoSaves`、`syncBotSectionAfterSave`、`buildBotConfigSection`、`buildBotPresetSection`、`openConfig`、`switchAccount`、`buildConfigHtml` 文案）、`src/public/style.css`；文档 `docs/dev/features/frontend-panel.md`、`bot-commands.md`、本 CHANGELOG、两份 `SYMBOL_MAP.md`（同步工作区文档包）。
- **验证**：`node --check src/public/app.js` 通过；临时假配置/假 DOM 的 VM 测试 12/12 通过：顶部提示位置与「输入后自动保存」文字、无任何 Bot 保存按钮、Bot 预设仍默认收起、chat 不出现；样式规则；700ms 防抖合并连续输入；每项 payload 只含本项字段；校验失败显示本项错误且不发请求/保留草稿、修正后自动保存；保存期间继续输入时旧响应不回填且自动补存最新值；服务端失败保留草稿与旧状态并重试；关闭/reset 取消定时器与旧会话响应；输入/选择/事件增删委托映射、预设名称不触发；输入中不回写控件（换行保留），失焦后回填规范化值；五项读取校验；关闭/切号前 `flushPendingBotAutoSaves` 立即提交防抖中的修改且固定使用绑定账号。未重启真实客户端、未写真实配置；未做真实浏览器目视，待用户自行重启并 `Ctrl+F5` 后验收。

### 2026-12-23 Bot 配置：脏话安保/定时播报改为可收纳折叠栏 + 触发词区块顶部新增独立保存按钮

- **需求**：Bot 配置抽屉里底部「保存 Bot 配置」离触发词区太远；脏话安保与定时播报默认展开占地方。
- **修复**：`src/public/app.js buildBotConfigSection`：脏话安保、定时播报分别改为默认收起的原生 `<details class="bot-fold" data-bot-section="guard|schedule" data-bot-fold="guard|schedule">`，`<summary>` 显示 `.bot-fold-title`（「脏话安保」/「定时播报」），原字段放入 `.bot-fold-body`，所有 id 与读取逻辑不变（折叠时 `saveConfigModule('bot')`/`collectBotPresetFromForm` 仍能读取）。`data-bot-section="commands"` 顶部新增 `.bot-cmd-head`（`sec-title` + 独立保存按钮 `data-cfg-save="bot"`「💾 保存触发词与回复」，title 说明保存整个 Bot 表单），原底部「💾 保存 Bot 配置」保留；两按钮都调用 `saveConfigModule('bot')`，保存触发词/成功与失败回复/指令白名单/自定义事件/安保/定时播报整个当前表单（不是只存别名）。`saveConfigModule` 从单个 `querySelector` 改为 `querySelectorAll('[data-cfg-save="<module>"]')`，同模块多个保存按钮一起进入忙碌态并各自恢复原文案。`src/public/style.css` 新增 `.bot-fold`/`.bot-fold > summary`/`.bot-fold-body`/`.bot-cmd-head` 样式；`style.css` 未动其他主题规则。
- **改动文件/符号**：`src/public/app.js`（`buildBotConfigSection`、`saveConfigModule`）、`src/public/style.css`（`.bot-fold*`/`.bot-cmd-head*`）；文档 `docs/dev/features/frontend-panel.md`、`bot-commands.md`、本 CHANGELOG、两份 `SYMBOL_MAP.md`（同步工作区文档包）。
- **验证**：`node --check src/public/app.js` 通过；临时 VM + 假 DOM `node:test` 3/3 通过：guard/schedule 均输出为 `<details class="bot-fold" ...>` 且无 `open` 默认收起、标题/全部字段 id 仍在；触发词区块顶部存在独立 `data-cfg-save="bot"` 保存按钮（共 2 个 bot 保存按钮：顶部 + 底部总按钮）；`style.css` 包含折叠栏与顶部按钮样式。未做真实浏览器目视，待用户重启 + `Ctrl+F5` 后验收。

### 2026-12-23 点歌成功回复支持 `{song}`（歌名）/`{artist}`（歌手）占位符

- **需求**：点歌（`/点播`）成功后想让 bot 回复「为您献上（这首歌）喵~」，此前成功回复模板只支持 `{user}`，没有歌名变量，写 `{song}` 只会原样发出。
- **修复**：`src/public/bot-commands.js` 的 `renderCommandReply(template, userName, vars?)` 增加可选第三个参数 `vars`：先替换 `{user}`，再按 `vars` 中键名替换对应 `{key}`（键名需匹配 `/^[a-zA-Z][a-zA-Z0-9_]*$/`，值非 null/undefined；值不递归解析；未提供的占位符保持原样，旧两参数调用完全兼容）。`src/music.js` 的 `_commandReplyText(commandId, talk, vars?)`/`_sendCustomCommandReply(commandId, talk, vars?)` 增加可选 vars 透传；`_playCandidates` 成功返回新增 `title`（实际播放版本的歌名）与 `artist`（歌手），原 `name` 仍为「歌名 - 歌手」显示名；`handleChat` 的 `song`（`/点播`）成功分支传入 `{ song: r.title || r.name, artist: r.artist }`（旧测试桩只返回 `name` 时回退 `name`）。只有 `/点播` 成功路径传 vars；`album`/`album-resume`/`fm-start`/`fm-stop`/`album-stop`、失败回复、主人指令不传，模板里的 `{song}` 仍原样保留。`src/public/app.js buildBotCommandsFields` 对 `song` 指令的回复输入提示更新为「支持 {user}/{song}/{artist} 占位符」并在 placeholder 中说明；其他指令提示不变。用户现在可填 `为您献上{song}喵~`（歌名）、也可用 `{artist}`（歌手）与 `{user}`（点歌人）。
- **改动文件/符号**：`src/public/bot-commands.js`（`renderCommandReply`）、`src/music.js`（`_playCandidates` 返回值、`_commandReplyText`、`_sendCustomCommandReply`、`handleChat` 的 song 分支）、`src/public/app.js`（`buildBotCommandsFields` 提示）；文档 `docs/dev/features/bot-commands.md`、`music.md`、本 CHANGELOG、两份 `SYMBOL_MAP.md`（同步工作区文档包）。
- **验证**：`node --check src/public/bot-commands.js src/music.js src/public/app.js` 通过；临时假数据 `node:test` 6/6 通过：`renderCommandReply` 的 `{user}`/`{song}`/`{artist}` 替换、值不二次替换、未传 vars 保持原样、空歌名；`handleChat('/点播 晴天')` 成功回复 `为您献上晴天喵~（周杰伦）` 与用户示例 `为您献上{song}喵~`；旧桩只返回 `name` 回退；空模板不发成功消息；失败走失败回复且不发成功模板；其他指令模板 `{song}` 不被动替换。未做真实音乐 API/浏览器端到端，待用户重启 + `Ctrl+F5` 后实测。

### 2026-12-23 主人指令 / 点歌指令：逐指令失败回复开关（默认关闭留白，关闭时不回复失败）

- **字段与默认值**：新增 `accounts[].ai.commandFailureReplies = { [commandId]: { enabled:boolean, text:string } }`（仅 bot）。22 条逻辑指令全部有独立开关与文本：16 主人（含 `ban-list`/`lookup-id`）+ 6 点歌；默认 22 项 `{enabled:false,text:''}`；旧配置缺字段/缺键自动补，显式关闭草稿保留。`bot-commands.js` 新增 `defaultCommandFailureReplies`/`isFailureReplyable`/`validateCommandFailureReplies`（严格：未知 ID、非 `{enabled:boolean,text:string}`、trim 后 >140 等中文报错）/`sanitizeCommandFailureReplies`（宽容：22 键齐全、坏项回退关闭空串、显式值保留）。成功回复 `commandReplies`（20 条）与指令白名单字段/行为不变。
- **语义**：**每条指令单独开关，关闭为默认且完全不回复该指令的失败**——不是只隐藏自定义台词，旧版默认失败/错误提示也不再发。**开启且模板非空**：失败时用普通消息 `sendAsBot` 回复自定义文本（只替换 `{user}`；不传 `forceQuiet`，遵守 `ai.meMode`；不追加原错误）；**开启但留空/渲染为空**：沿用原默认失败提示（原路径没有失败提示的仍静默）。成功回执永远走原成功回复逻辑，成功/失败模板互斥。
- **主人指令失败替换**（`ai.js` 新增 `_commandFailureReplyText`/`_sendCommandFailure`）：`_handoverHost` 非房主/已是房主/移交异常；`_roomSetting` 非房主/updateRoom 异常（无参数查询仍原 `/me`）；`_handleBanCommand` 缺参数用法/保护白名单拒封/已在名单无变化/房主封禁失败/解封找不到或房间操作失败等 `customOk===false` 分支；`_lookupId(arg,talk)` 缺参数/没找到（成功查询仍原 `/me`）。`_showBanList` 查询、`_execDevCommand` 成功、成功/部分成功路径均不受影响。指令白名单拒绝仍静默忽略，不进入失败回复。
- **点歌失败替换**（`music.js` 新增 `_commandFailureReplyText`/`_sendCommandFailure`）：`song`/`album` 搜索播放失败及冷却拒绝、`album-resume` 失败、`fm-stop` 未运行、`album-stop` 无专辑可停、`fm-start`/`fm-stop`/`album-stop` 抛异常均走独立失败开关；关闭默认不再发旧 `❌ @用户 …失败：原因`；开启空白回退原错误消息（quiet）或原本无提示则静默；开启非空发普通消息并遵守 meMode。`autoPlay=false`/空关键词/占位词仍不响应、指令白名单拒绝仍静默，不发失败回复。成功回复（含 FM/专辑停止原 `/me` 与自动流程通知）逻辑不变。
- **持久化/API/预设**：`config.js defaultBotAI`/`normalizeAccountConfig`、`accounts.js snapshot` 加清洗克隆，chat 删除；`server.js _applySave` 在改其它 AI 字段前严格校验，失败 400 原子拒绝，支持按指令局部合并；Bot 预设 `_prepareBotPreset` 保存/应用完整 22 项（旧预设缺省沿用当前值，非法 400），`_botPresetSummary` 加 `failureReplyCount`（开启条数，不返回文本）；AI 预设 `_preparePresetAi` 不含且不改动。UI 改动文件/符号：`app.js`（`buildBotCommandsFields` 增 `.bot-cmd-failure` 开关/输入、`readCommandFailureRepliesPayload`、`collectBotPresetFromForm`、`renderBotPresetList`、`buildBotPresetSection`、`saveConfigModule` 回填/同步）、`style.css`（`.bot-cmd-failure*`）、其它 `bot-commands.js`/`config.js`/`server.js`/`accounts.js`/`ai.js`/`music.js`；文档 `bot-commands.md`、`music.md`、`ai-chat.md`、`config-storage.md`、`server-api.md`、`frontend-panel.md`、`docs/dev/AGENTS.md`、本 CHANGELOG、符号索引（同步工作区文档包）。
- **验证**：`node --check` 全部改动 JS 通过；临时目录纯假数据（`failure.test.cjs` 后端 10/10、`failure-ui.test.cjs` VM 3/3）共 **13/13** 通过：22 项默认关闭空串/严格宽容校验/140/`{user}`；config 持久化 bot-only；`_applySave` 原子拒绝/局部合并/清空、Bot 预设保存应用/旧预设/摘要、AI 预设隔离、chat 清理；AI 各主人失败分支三种模式（关闭静默、开启空白原 `/me`、开启自定义普通消息）与成功/查询不受影响；Music song/album/resume/FM/专辑全部失败与冷却/未运行/抛异常分支三种模式、meMode、互斥、autoPlay/白名单拒绝不误发；UI 22 个独立开关与输入框默认未勾选空值/转义/草稿保留/超长拦截/预设收集与 meta/旧白名单/自定义事件/20 条成功回复不回归。未真实浏览器目视/真实 DRRR/音乐 API 端到端；默认行为变为失败静默，待用户自行重启 + `Ctrl+F5` 后实测。

### 2026-12-23 修复聊天记录里自己发的消息出现两遍（乐观记录 + 旧 user id 的服务器回显重复）

- **现象**：有账号的聊天记录/查看器里，自己通过面板发送的少数消息出现两遍（例如 2026-12-23 晚间的两个账号共 10 条，其中 9 条 message、1 条 /me），两遍正文/发送者完全相同，时间相差约 2–3 秒，且一条是本地 `self` 记录、另一条是 `self:false` 的服务器 32 位 hex id 记录。
- **根因**：`sendAsBot`/`sendMeAsBot` 发送时先写本地乐观记录（id `self-<ts>-xxxx` / `self-me-<ts>-xxxx`，`self:true`）；正常服务器回显会因 `from.id === 当前 profile.id` 被 `normalizeTalk` 标为 `self:true` 并在 `processTalk` 丢弃。但 DRRR 在重登/重进房间后会给账号分配新的 user id：之后历史/rewind 里旧 id 的自己的消息 `talk.self` 变成 false，`_loadRoomHistory` 把它当成其他用户的消息重新写入（服务器 hex id 在 `known` 里不存在），按时间合并后正好落在原乐观记录后面 2–3 秒处。不是时间戳排序错乱，两遍 ts 分别是本地发送时刻与服务器回显时刻，因此不能按 ts 合并重复。
- **修复（`src/accounts.js`，不改服务器 API/聊天记录格式）**：
  - 新增纯函数 `isOptimisticSelfEntry(l)` 与 `dedupeOptimisticEchoes(logs,{windowMs=120000,skewMs=5000})`（从模块导出）：按 `from.id + type + message` 索引 `self:true` 且 id 匹配 `/^self-(me-)?\d+-/` 的乐观记录；删除同 from.id、同 type（message/me）、同正文、`ts ∈ [opt.ts-5s, opt.ts+120s]` 的**非 self** 服务器回显副本，保留乐观记录和顺序。连续发送多条相同正文时每条乐观记录都保留，不会误删其他用户/不同正文/超窗消息。
  - `AccountRuntime` 新增 `_knownSelfIds`（启动时 `_loadRoomLogs` 从全部房间日志的 `self:true` 条目 `from.id` 收集；`_onChatLogPushed(entry)` 同步记录新推送的自身 id），新增 `_isOptimisticEchoDuplicate(talk, logs)`：仅当 `talk.self=false`、类型 message/me、`talk.from.id` 属于已知自身 id 且日志中存在匹配的乐观记录/时间窗时返回 true。
  - `processTalk` 在 `toTalk` 后立即对命中的旧自身 id 回显静默跳过（仅 `noteSelfEcho`，不 emit、不落盘、不计未读、不触发 AI）；`_loadRoomHistory` 在 `toTalk` 后跳过并 `known.add(id)`，合并后兜底再调用 `dedupeOptimisticEchoes(logs)`；`_loadRoomLogs` 启动加载每个房间时排序后调用去重，并把清理后的房间文件/索引写回（旧版本已落盘的重复在用户重启时自动清理）；`_ensureRoomBucket` 懒加载也会去重/收集 id；`exportRich`（查看器 `/api/history/log`）导出前兜底去重。
- **改动文件/符号**：`src/accounts.js`（`OPTIMISTIC_SELF_ID_RE`、`OPTIMISTIC_ECHO_WINDOW_MS`、`OPTIMISTIC_ECHO_SKEW_MS`、`isOptimisticSelfEntry`、`dedupeOptimisticEchoes`、`_knownSelfIds`、`_isOptimisticEchoDuplicate`、`processTalk`、`_loadRoomHistory`、`_loadRoomLogs`、`_onChatLogPushed`、`_ensureRoomBucket`、`exportRich`、模块导出）；文档 `docs/dev/features/accounts-runtime.md`、`docs/dev/AGENTS.md`、本 CHANGELOG、两份 `SYMBOL_MAP.md`（同步工作区文档包）。
- **验证**：`node --check src/accounts.js` 通过；临时假数据 `node:test` 7/7 通过（乐观+回显 message 去重保留原对象顺序、/me 去重、连续两条相同正文保留两条乐观记录只删两条回显、其他用户/不同正文/超出窗口/无乐观记录不误删、`_isOptimisticEchoDuplicate` 各条件、`processTalk` 旧自身 id 回显静默跳过而其他用户同正文仍正常处理、`_loadRoomHistory` 旧回显不重复写入）。另对真实日志副本做只读演练（不写回、不输出正文/ID）：13 个房间中共命中并只移除 10 条重复回显（9 message + 1 me，分布在 2 个账号的 2 个房间），被移除条目全部是 non-self、均可匹配到对应乐观记录、乐观记录数量前后不变、无误删。未用真实账号/运行中服务，待用户重启后旧重复自动清理并验收。

### 2026-12-23 点歌指令自动回复（6 条，默认留白）+ Bot 独立指令白名单

- **点歌自动回复**：`src/public/bot-commands.js` 将 6 条点歌指令 `song`/`album`/`album-stop`/`album-resume`/`fm-start`/`fm-stop` 标记为 `replyable`，`commandReplies` 从 14 条扩展为 **20 条**（14 主人 + 6 点歌）。点歌默认全部 `''`（`host-handover` 既有默认仍不变）；旧配置缺键自动补空串，显式空串保留；`validateCommandReplies` 现在接受 6 个点歌 ID，仍拒绝 `ban-list`/`lookup-id` 与未知 ID。
- **点歌执行**：`src/music.js` 新增 `_commandReplyText`/`_sendCustomCommandReply`；`accounts.js` 构造时注入 `this.music._sendAsBot = (text) => this.ai.sendAsBot(text)`，自定义回复为普通公开消息并遵守 `ai.meMode`（独立实例回退为按 `ai.meMode !== false` 调 `client.sendMessage(custom,{quiet})`）。`song`/`album`/`album-resume` 仅各自 `quickPlay`/`quickPlayAlbum`/`resumeAlbum` 返回 `ok:true` 后发自定义回复；失败保留原错误；空模板不额外发成功消息（保持原行为），继续/点播专辑原有的曲目进度 `/me` 不受影响。`startFm(byName,opts)`/`stopFm(byName,reason,opts)`/`stopAlbum(from,reason,opts)` 新增可选 `{suppressReply:true}`：仅在 `fm-start`（开始）及 `fm-stop`/`album-stop` 确实停止成功时，以自定义回复替代原 `/me` 开启/停止通知；本来没运行/没在播不发，自动停止/面板调用不抑制仍发原通知。错误、冷却、autoPlay/白名单拒绝永不被自定义台词掩盖；自定义触发词/旧写法停用仍生效。`app.js buildBotCommandsFields` 给 6 条点歌输出同样 `bot-reply-<id>` 输入（提示成功后自动回复/留空保留原提示），保存仍全量 20 键、回填、Bot 预设同步。
- **Bot 指令白名单（独立）**：新增 `accounts[].ai.commandWhitelist = { enabled:boolean, entries:[{name,tripcode}] }`（仅 bot，默认 `{enabled:false,entries:[]}`）。`bot-commands.js` 新增 `defaultCommandWhitelist`/`validateCommandWhitelist`（严格：布尔开关/数组/每条身份至少一项非空/trim/tripcode 去 `#`/去重/≤200 条）/`sanitizeCommandWhitelist`（宽容，坏整体回退关闭空名单）/`isCommandAllowed(talk,whitelist)`（关闭恒 true；开启后空名单或名单外 false；有 tripcode 的条目只比较 tripcode，无 tripcode 才按名字完全一致，区分大小写）。**不读写 `acc.whitelist` 原版保护白名单**，不参与封禁豁免/安保/AI `replyOnly`/欢迎送别/自定义事件；反之名单模块改动也不影响指令权限。
- **白名单消费**：`ai.js _handleMasterCommand` 命中主人指令后先校验，拒绝时记日志并 return true（不执行/不落入 AI）；`music.js MusicManager.handleChat` 命中任一点歌指令后先校验，拒绝时记日志并 return true（不执行、不进入冷却、不发失败/成功回复、不进入 AI）。主人也受白名单约束，白名单不等于主人权限；关闭时保持旧行为。`config.js defaultBotAI`/`normalizeAccountConfig`、`accounts.js snapshot`、`server.js _applySave` 严格校验（改任何 AI 字段前，失败 400 原子拒绝，支持局部 enabled/entries 合并）/chat 清理、`_prepareBotPreset`/`_botPresetSummary`（`whitelistEnabled/whitelistCount`）均接入且不进 AI 预设。
- **白名单 UI**：Bot 配置新增 `data-bot-section="command-whitelist"`：`buildCommandWhitelistSection`（独立开关 `cfg-bot-cmd-whitelist-enabled` + 独立文本框 `cfg-bot-cmd-whitelist`，每行 `名字` 或 `名字|Tripcode`）；`readCommandWhitelistPayload` 用 `parseWhitelistLines` 后经共享严格校验；`saveConfigModule('bot')` 提交 `ai.commandWhitelist` 并回填/同步状态，`collectBotPresetFromForm` 带上；不复用/不触碰原版 `#cfgWhitelist`/`st.whitelist`。摘要显示 `指令白名单 开(N)/关`，提示明确开启后名单外（包括主人）被忽略、留空谁都不执行、原版保护白名单独立。
- **改动/验证**：涉及 `src/public/bot-commands.js`、`src/config.js`、`src/server.js`、`src/accounts.js`、`src/ai.js`、`src/music.js`、`src/public/app.js`、相关功能卡与符号索引。`node --check` 全部改动 JS 通过；主会话临时假数据 `task12.test.cjs` **10/10** 通过：20 回复键/默认空/140 限长/渲染/清洗、白名单严格与宽容/match（含同名不同 Tripcode 不可绕过）、配置隔离、`_applySave` 原子拒绝/局部合并/Bot 预设/AI 预设/chat 清理、AI 主人指令拒绝与放行、Music 6 条成功/失败/留空/冷却/别名/meMode/白名单门控及 FM/专辑停止替代与自动停止原通知；UI VM 中覆盖 20 回复输入/转义/白名单独立栏位与解析。未连接真实 DRRR/音乐 API，待用户自行重启 + `Ctrl+F5` 实测。

### 2026-12-23 项目 3：Bot 自定义事件（声明式「事件 → 条件 → 动作」，安全子集）

- **新增共享模块** `src/public/bot-events.js`（UMD，无依赖，`window.BotEvents`/Node require；`index.html` 在 `app.js` 前加载）：`EVENTS` 14 种（`message/dm/me/join/leave/timeout/new-host/kick/ban/unban/roll/music/new-description/room-profile`）、`ACTIONS` 10 种安全动作（`say/me/dm/room-name/room-desc/room-limit/kick/ban/unban/handover`）、`defaultCustomEvents`、`validateCustomEvents`（严格，中文错误）、`sanitizeCustomEvents`（宽容跳过坏规则/重复 ID/截 50 条）、`eventKeyForTalk`、`matchesCustomEventRule`、`renderEventTemplate`、`getEvent/getAction`、`isUnsafeRegexPattern`。不做任意 `eval/call`/脚本执行、狼人杀、DJ/音乐队列/浏览器专属事件。
- **字段/校验**：`accounts[].ai.customEvents = { enabled:false, rules:[] }`（仅 bot）；规则规范字段 `{id,name,enabled,event,userPattern,contentPattern,action,text,target}`。严格校验对象/布尔/数组、规则总数 ≤50、id `/^[A-Za-z0-9_-]{1,64}$/` 唯一、name ≤60、正则 ≤200 且可编译、启发式拒绝嵌套量词/重叠分支（`(a+)+`、`(.*)*`、`((a+))+`、`(a|aa)+` 等；保守不等于完整求解器）、needsText 动作 text 非空 ≤140、needsTarget 动作 target 非空 ≤140、另一字段归一化为空。加载/快照宽容清洗；`server.js _applySave` 在改动其它 AI 字段前严格校验（原子 400、支持局部 enabled/rules 合并）、chat 清理；Bot 预设包含 `customEvents`（旧预设缺省沿用当前值、非法 400 不污染）与摘要 `eventEnabled/eventCount`；AI 预设不包含且不改动。
- **匹配/模板**：userPattern 对发送者名字或 tripcode（含裸 Tripcode，忽略前导 `#`）任一命中，contentPattern 对内容原文正则命中，输入长度上限 1000/200/200；返回捕获组 1..9。模板单次纯文本替换 `{user}/{text}/{target}/{room}/{event}/{time}/{date}/{1}..{9}`，未知占位符保留、不二次解释替换结果、不 HTML 转义。文案/变量全部经现有 `esc` 在 UI 转义。
- **运行引擎** `src/ai.js`：`_muteCustomEvent`/`_runCustomEvents`/`_executeCustomEventAction`；`handleTalk` 在接收记录/`recordOnly` 返回/系统 me 校验之后、主人指令/音乐/AI 之前调用，`opts.history` 不触发（含自身系统事件记录）且自身消息不触发。纯 Bot，独立于 `ai.enabled/autoSend`、指令白名单、AI 预设；按存储顺序执行所有匹配且启用规则，不是首个即停；单条匹配/动作异常记日志后继续。`say`→`sendAsBot`、`me`→`sendMeAsBot`、`dm`→有 from.id 才 `sendAsBot(out,{to,toName})`；房间动作走 `client.updateRoom` 且 `room-limit` 运行时仅接受 2..50 整数；kick/ban 对房间内目标先查保护白名单（命中跳过），管理动作走 `client.kick/ban/unban/handover`，成功后请求状态刷新。执行管理/房间动作前对同类事件设 4 秒 `_customEventMutedUntil`（ban/kick/unban/new-host/new-description/room-profile）防循环；自动停止/外部真实事件过期后仍可触发。
- **UI**：Bot 配置在指令白名单后/Bot 预设前新增 `data-bot-section="custom-events"`：`buildCustomEventRuleHtml`/`buildCustomEventsFields` 输出总开关 `#cfg-bot-events-enabled`、规则容器 `#botEventRules` 默认收起 `<details class="bot-event-rule" data-bot-event-row data-event-id="...">`、字段 `data-bot-event-field="enabled|name|event|userPattern|contentPattern|action|text|target"`、`#btnAddBotEventRule`、删除 `data-bot-event-delete`；动作 select 切换 text/target 显隐与标签（`bindCustomEvents` 委托）。`collectCustomEventsFromForm`、`collectBotPresetFromForm`、`renderBotPresetList`（`事件 开(N)/关`）、预设确认文案、`saveConfigModule('bot')` 提交/校验/回填/同步/重渲染均接入；`.bot-event-*` 样式加在 `style.css`。
- **改动/验证**：新增 `src/public/bot-events.js`；修改 `src/config.js`、`src/server.js`、`src/accounts.js`（snapshot 仅加 `customEvents`）、`src/ai.js`、`src/public/app.js`、`src/public/index.html`、`src/public/style.css`、相关功能卡/AGENTS/符号索引。`node --check` 8 个改动 JS 通过；主会话临时假数据 `task3.test.cjs` **12/12** + `task3-ui.test.cjs` **6/6**（合计含任务1/2回归 **28/28**）通过：共享模块全事件/动作/默认、严格校验与清洗、匹配捕获/模板与危险正则拒绝、配置与原子保存/预设/AI 隔离、引擎各动作/全规则顺序/条件/异常继续/保护白名单/循环抑制/recordOnly/自身与系统 me 不触发/AI 关闭仍执行；VM 验 UI 选项/转义/独立栏位/收集与错误提示/预设摘要/委托绑定一次。未真实浏览器目视或真实 DRRR 动作端到端；管理类动作及白名单等请用户重启 + `Ctrl+F5` 后在测试房间验证。

### 2026-12-23 聊天记录查看器：点击 🗒️ 自动打开当前账号当前房间的聊天记录

- **需求/旧行为**：点击 🗒️ 临时聊天记录查看器原来打开后按 `localStorage` 上次记住的“账号+房间”自动加载（可能跳到其他账号或旧房间），或只停在选择框；不会自动定位到当前正在看的账号 + 当前所在房间。
- **修复**：`src/public/temp-log-viewer.js` 新增纯函数 `pickInitialRoomIndex(options, saved, curAccountId, curRoomId)`：优先返回当前面板账号（`currentPanelAccountId()`）中 `isActive` 的房间选项（服务端 `/api/history/rooms` 的 `activeRoom`），`isActive` 不可用时用 `S.state.room.id` 兜底匹配 `roomKey`；命中当前房间即 `fromCurrent:true`。当前房间暂无记录时回退到该账号在 `saved.byAccount[cur]` 里记住的上次房间，再回退全局上次选择；都没有时返回第一条但不自动加载。`refreshRoomCatalog({autoLoad:true})` 改用 `pickInitialRoomIndex` 决定默认选择并记录 `autoLoadIdx`，命中当前房间或当前账号上次房间就立即 `loadRoomOption` 自动加载并切换为记录页（显示该账号+房间记录，默认滚动到最新）。`rememberedOptionIndex` 也改为优先当前账号的 `byAccount` 再全局；选择提示文案同步更新。`pickInitialRoomIndex` 从 `__DRRR_TEMP_LOG_VIEWER__` 暴露便于 VM 单测；未改后端 API、`/api/history/*`、存储格式或聊天记录内容。
- **改动文件/符号**：`src/public/temp-log-viewer.js`（新增 `pickInitialRoomIndex`、`currentPanelRoomId`；修改 `rememberedOptionIndex`、`refreshRoomCatalog`、提示文案、导出对象）；文档 `docs/dev/features/frontend-panel.md`、`docs/dev/AGENTS.md`、本 CHANGELOG、两份 `SYMBOL_MAP.md`（同步工作区文档包）。
- **验证**：`node --check src/public/temp-log-viewer.js` 通过；临时 VM 假数据 `node:test` 6/6 通过：当前账号当前房间优先于记忆的其他账号/房间；`isActive` 缺失时用 state.room.id 兜底；当前房间无记录回退当前账号上次房间；当前账号无记录/记忆才回退全局上次选择；无命中选第一条不自动加载/空列表 -1；多个账号同时 isActive 时只选当前账号。未用真实聊天记录/运行中服务，待用户重启 + `Ctrl+F5` 后验收。

### 2026-12-23 任务 5：修复 Cloudflare 520 导致改房间信息 / 踢人 / 封禁 / 解封 / 转让房主失败

- **根因**：`updateRoom` 的房主预检 `roomJSON()` 只有一次 GET，Cloudflare 偶发 520 直接抛 `ROOM_HTTP`，后续 POST 未发出；POST 遇 520 也立即 `ROOM_UPDATE_HTTP`。`_mod`（kick/ban/unban/new_host）按名字操作时 `findUser → roomJSON` 同样一遇 520 就失败，管理 POST 的 520 变成 `ROOM_POST_HTTP` 不重试（旧 `_mod` catch 的 `/RATE|HTTP 5/` 匹配不到该 code）。AI `/房主` 直接传 id 也走同一 POST。
- **房间状态读取重试**：`src/drrr.js` 新增 `isTransientHttpStatus`、`ROOM_TRANSIENT_RETRY_DELAYS_MS=[1500,3000,5000]`、`DrrrClient._sleep`、`_isTransientRoomError`、`_roomJSONRetry`。`_roomJSONRetry` 对网络异常、`ROOM_HTML`、429/5xx（含 520）有限退避重试（每次内部保留 `this.room`，仅最终 HTML 且未要求保留时清空）；401/403/404 等立即失败。`roomJSON` 的 `ROOM_HTTP` 附带 `err.status`。`updateRoom` 房主预检和 `findUser` 改用 `_roomJSONRetry`。
- **写入回读确认 + 有限重试**：`updateRoom` 的 POST 在 5xx/网络异常后先 `_roomUpdateApplied(field,value)` 回读房间 JSON，对比房名/简介/人数/djMode/knockLimit 是否已等于目标值：已生效即按成功返回（`replies` 含 `已回读确认生效`、同样 `applyPatch`/`onRoomMetaChanged`）且不重复 POST；未生效才按 1.5s/3s/5s（5xx）或 5s（网络）重试，最多 4 次，耗尽仍抛原 `ROOM_UPDATE_HTTP`/`ROOM_UPDATE_NET`；限速、200 文案校验、多项间隔、`NOT_HOST`、`history_marker` 原语义不变。
- **管理动作（踢人 / 封禁 / 解封 / 转让房主）**：`_postRoom(params,{retries=2,verifyApplied=null,transientAttempt=0})` 仅对显式传 `verifyApplied` 的管理请求启用 5xx/503/网络异常回读核验；`_mod`（默认 `retries=3`）与 `unbanUser`（`retries=3`）传入 `_modVerifyApplied(action,id)`：kick=目标不在 `users`；ban=`banned/bans` 含目标（旧格式无封禁字段时按已离开）；new_host=`host.id` 已是目标；unban=封禁字段存在且不含目标。已生效返回 `{ok:true,confirmed:true,alreadyApplied:true}` 不重发；未生效/无法确认才有限退避重发，耗尽抛原错误；非瞬时 HTTP 快速失败。`message`/`/me` 不传校验回调，保留 `_sentAlready` 防复读。影响 `/api/mod`（kick/ban/unban/host）、AI `/房主 /封禁 /解封`、`BanEnforcer.banUser`；`/api/*`、SSE、config/data 无变化。
- **改动文件/符号**：`src/drrr.js`（`isTransientHttpStatus`、`ROOM_TRANSIENT_RETRY_DELAYS_MS`、`_sleep`、`roomJSON`、`_isTransientRoomError`、`_roomJSONRetry`、`_postRoom`、`findUser`、`unbanUser`、`updateRoom`、`_roomUpdateApplied`、`_mod`、`_modVerifyApplied`）；文档更新 `docs/dev/features/room-metadata-sync.md`、`docs/dev/features/drrr-protocol.md`、`docs/dev/AGENTS.md`、本 CHANGELOG 与 `docs/dev/SYMBOL_MAP.md`（同步工作区文档包）。
- **验证**：`node --check src/drrr.js` 通过；临时目录/假对象离线 `node:test` 14/14 通过（stub `_fetch`/`_sleep`，不联网、不读真实 config/data）：预检 GET 520×2 重试成功、POST 520 回读已生效不重发、POST 520 未生效退避重试、持续 520 耗尽报错且不改 `room`、网络异常回读成功、NOT_HOST/401 快速失败、重试期间保留 room、HTML 最终按参数清空、kick 按名解析 GET 520 重试、kick POST 520 已踢出/仍在房间两路、handover POST 520 已变房主/持续 520 耗尽、ban/unban 520 封禁列表回读、403 快速失败、findUser GET 520 重试、unban 429 重试保留校验。未使用真实账号/正在运行服务；需用户自行重启并 `Ctrl+F5` 后实测验收。

### 2026-12-23 任务 5 验收反馈：转让房主后侧边栏仍显示旧房主 / 自己不是房主

- **现象/根因**：`DrrrClient.handover` 只调用 `_mod('new_host')`，成功后没有更新本地 `client.room.host`、也没触发 `onRoomMetaChanged`；实时 `new-host` 事件在 `processTalk` 中也只显示聊天提示，`_roomMetaPatchFromTalk` 只处理 `room-profile/new-description`。侧边栏/房主设置依赖 `snapshot().room.host / selfIsHost`，只能等下一轮 ≥5s 的 `roomJSON` 轮询（遇 520 更久），于是出现「服务器上已转让但面板不是房主/还是旧房主」。
- **修复**：`src/drrr.js` 的 `handover(nameOrId)` 在 `_mod` 成功后调用新增 `_applyLocalHostAfterHandover(nameOrId)`：优先从当前 `room.users` 取新房主完整资料（id/name/icon/tripcode/device）；找不到时用 `_roomJSONRetry(true,{keepRoomOnHtml:true})` 回读一次房间状态再找；仍找不到且传入 32 位 ID 时用该 ID 占位（`name:''`）；随后写回 `this.room.host` 并调用 `onRoomMetaChanged({host})` → 既有 `AccountManager.applyRoomMetaChange` 同步本账号与同房间其他本地账号、`pushState/accountsChanged`。失败路径（403/耗尽重试/网络/限流）不更新本地、不伪造成功。`src/accounts.js` 的 `_roomMetaPatchFromTalk(raw)` 新增 `new-host`：取 `raw.from`（系统事件 `{1} is a new host.` 的 from 即新房主）生成 `{host:{id,name,icon,tripcode,device}}`，由 `processTalk` 开场现有逻辑立即应用到源账号及同房间本地账号；历史 baseline 走 `_loadRoomHistory`，旧 `new-host` 不会覆盖当前房主。未改前端/API/SSE/config/data。
- **改动文件/符号**：`src/drrr.js`（`handover`、`_applyLocalHostAfterHandover`）、`src/accounts.js`（`_roomMetaPatchFromTalk`）；文档 `docs/dev/features/room-metadata-sync.md`、`accounts-runtime.md`、`drrr-protocol.md`、本 CHANGELOG、两份 `SYMBOL_MAP.md`（同步工作区文档包）。
- **验证**：`node --check src/drrr.js src/accounts.js` 通过；临时目录假对象 + 原型方法 `node:test` 7/7 通过：handover 普通 200 立即更新本地 host 并回调 host patch；520 回读确认后立即更新；403 不改不回调；目标不在本地 users 时回读补全；仍找不到时 32 位 ID 占位；`_roomMetaPatchFromTalk` 的 `new-host` 转换/缺失 id/其他类型不误判；`applyRoomMetaChange({host})` 同步本账号/同房间本地账号并推送、不同房间不变、`skipSource` 事件路径同样更新。未用真实账号/运行中服务，待用户重启 + `Ctrl+F5` 后验收。

### 2026-12-23 任务 5 验收反馈 2：账号自己被转让房主 / 离开等系统事件在自己的聊天里没提示

- **现象/根因**：`AccountRuntime.processTalk` 的 `if (talk.self)` 把 `from.id === 自己` 的所有 talk 一律按“自己发出的消息回显”丢弃（除已认领的原生命令回显）；而 DRRR 的 `new-host` 系统事件 `from` 就是新房主，`leave`/`timeout` 的 `from` 也是离开者本人，自己作为房主 kick/ban/unban 时 `from` 也是自己。于是账号被转让房主、自己离开/超时、自己踢/封别人时，自己的账号聊天里没有灰色系统提示，自己踢/封后的 `_syncRoomUsersFromPresence` 也因提前 return 而不执行（成员列表要等轮询）。面板「离开房间」走 `manualLeave()` 只发 HTTP 离房并清空 room，不会收到自己的 leave 回显，也没有任何聊天提示。
- **修复**：`src/accounts.js` 新增 `SELF_VISIBLE_EVENT_TYPES = new Set(['new-host','leave','timeout','kick','ban','unban','knock'])`。`processTalk` 中 `talk.self` 且类型在此集合的事件不再丢弃：继续走 `_enrichTalkUsers` → presence 去重/`_syncRoomUsersFromPresence` 立即改 `room.users`/`room.total` 并 `pushState` → `emit('talk', talk)` → `ai.handleTalk(talk, room, { recordOnly:true, history:true })`；`history:true` 让 `AIBrain.handleTalk` 通过 `isSelf` 早退检查、把记录标为 `self:true` 并写入聊天记录/落盘，`recordOnly:true` 确保不触发 AI 欢迎/送别/插嘴、主人指令、音乐、黑名单等逻辑。其余 self 类型（普通 message、`/me`、`/roll`、`/share` 等）仍按 `noteSelfEcho`/`claimNativeEcho`/`_acceptOwnNativeEcho` 原规则，不重复气泡。新增 `_pushLocalSelfNotice(type,message)`：本地手动离房 `manualLeave()` 在 `leaveRoom` 成功后补一条 `type:'leave'`、`self:true` 的合成系统 talk（`👈 <名字> 离开了房间`），用 `recordOnly+history` 写入当前房间聊天记录并 `emit('talk')`；`_selfLeaveNoticeAt` 做 4 秒去重（服务器自身 leave/timeout 先到则本地不再补，本地先写则 `processTalk` 丢弃 4s 内自身 leave/timeout）。未改前端/API/SSE/config/data。
- **改动文件/符号**：`src/accounts.js`（`SELF_VISIBLE_EVENT_TYPES`、`processTalk`、`manualLeave`、`_pushLocalSelfNotice`）；文档 `docs/dev/features/accounts-runtime.md`、`docs/dev/AGENTS.md`、本 CHANGELOG、两份 `SYMBOL_MAP.md`（同步工作区文档包）。
- **验证**：`node --check src/accounts.js` 通过；临时目录假对象 + 原型方法 `node:test` 7/7 通过：自己 `new-host` 更新 `room.host`、推送 talk 并 `handleTalk(recordOnly:true,history:true)`；自己 `leave` 显示「离开了房间」、移除成员并记录；自己作为房主 `kick` 别人（from=self）显示「被踢出」且目标即时从 `room.users` 移除；自己的普通 message 仍被回显丢弃；`manualLeave` 补本地离房提示随后服务器 leave 回显 4s 内不重复；服务器 leave 先到则 `manualLeave` 不再补；自己 `timeout` 显示提示并记录。未用真实账号/运行中服务，待用户重启 + `Ctrl+F5` 后验收。

### 2026-12-23 用户验收补充：触发词两级折叠 UI + 独立 Bot 预设 + 自定义指令回复

- **触发词 UI 折叠**：`app.js buildBotCommandsFields` 改为两级原生 `<details>`（均默认收起，无额外 JS 状态）：顶层两个分组 `data-bot-group="master|music"`（「主人指令（16）」「点歌指令（公开）（6）」）；每条指令内层 `data-bot-command-row="<id>"`，`<summary>` 显示中文名 + 默认触发词 + 自定义状态（默认 / 自定义触发词 / 自定义回复 / 两者）；展开编辑区保留别名输入 `bot-cmd-<id>`/`data-bot-command`，14 条可回复主人指令新增回复模板输入 `bot-reply-<id>`/`data-bot-reply`（`ban-list`、`lookup-id` 与 6 条点歌指令无回复输入）。`readCommandAliasesPayload`/`readCommandRepliesPayload` 始终遍历全部指令（折叠不影响读取/校验/保存/回填/深链接），输入仍经 `esc()` 转义；新增 `.bot-cmd-*` 折叠/摘要样式。
- **指令回复（`accounts[].ai.commandReplies`，仅 bot）**：`bot-commands.js` 新增 `MAX_REPLY_LENGTH=140`、`DEFAULT_HOST_HANDOVER_REPLY='恭迎{user}登基喵~'`、指令 `replyable` 标记与 `isReplyable`/`defaultCommandReplies`/`validateCommandReplies`/`sanitizeCommandReplies`/`renderCommandReply`。14 条可回复指令：`host-handover`、`room-name`、`room-desc`、`room-limit`、`ban`、`unban`、`model-on/off`、`hourly-on/off`、`welcome-on/off`、`interject-on/off`；默认仅 `host-handover` 预填默认文案，其余空串，旧配置缺字段/缺键按默认补齐，显式空串清空后不被填回。模板 trim、≤140 Unicode code point、仅替换 `{user}` 为 `talk.from.name`、渲染后 trim；未知 ID/不可回复 ID/非字符串/超长严格报中文错误。`config.js defaultBotAI`/`normalizeAccountConfig` 与 `accounts.js snapshot()` 对 bot 宽容清洗并暴露清洗克隆、chat 删除该字段。`server.js _applySave` bot 分支在改动其它 AI 字段前严格校验（全量或局部与现值合并，失败 400 中文原子拒绝），chat 清理；AI 预设 `_preparePresetAi` 绝不含 `commandReplies`。
- **指令回复执行**：`ai.js` 新增 `_commandReplyText`/`_sendCommandResult`；`_handleMasterCommand` 传递 `commandId`/`talk` 到 `_handoverHost`/`_roomSetting`/`_handleBanCommand`/`_execDevCommand`。仅动作成功回执可被非空模板替代：有非空渲染模板用 `sendAsBot(custom)`（不传 `forceQuiet`，遵守 `ai.meMode`，不用 `sendMeAsBot`），否则 `sendMeAsBot(fallbackText)`，两者互斥；模板为空/渲染后为空回退原回执。移交房主、房名/简介/人数修改成功、封禁/解封本地名单真实增删或房间操作成功、8 条开关执行成功可替换；查询（无参数房名/简介/人数、黑名单、查 ID）、用法错误、非房主、无权限/白名单拒绝、找不到 ID/名字、已在名单、更新/封禁/解封失败保留原提示。点歌 6 条完全不接回复模板，`sendAsBot` 默认语义未改。
- **独立 Bot 预设（`/api/bot/presets` + `data/bot-presets.json`）**：与 AI 预设完全分离（不改 AI 预设 helper/路由/`ai-presets.json`/前端 AI 预设行为）。`server.js` 新增 `_botPresetsFile`/`_loadBotPresets`/`_saveBotPresets`/`_botPresetSummary`/`_prepareBotPreset` 与 `/api/bot/presets` GET/POST（`save`/`apply` 仅 bot，chat 400；`delete` 只删 Bot 列表；名称 trim 非空 ≤60，同名保存更新；保存同时应用到当前账号并只写 Bot 字段）。存档 `{id,name,createdAt,updatedAt,ai}`，`ai` 白名单仅 `toggles.{guard,hourly}`、`bannedWords`、`hourlyMode`、`hourlyIntervalMin`、`hourlyJitterMin`、`hourlyMessages`、`commandAliases`、`commandReplies`（保存时补齐全部 14 回复键并保留显式空串）；严格校验非法时 400 中文错误且不写文件/不污染账号。应用只通过 `_applySave` 写 Bot 字段，AI Key/模型/人设/提示词/开关、账号房间/音乐/名单不变；空别名/空回复可覆盖默认值。
- **Bot 预设 UI**：bot「Bot 配置」底部新增 `data-bot-section="bot-presets"` 区块（`buildBotPresetSection`，复用 `.preset-save-row/.preset-list/.preset-row` 风格），独立 `cfg-bot-preset-name`/`btnSaveBotPreset`/`botPresetList`；显示名称/更新时间/摘要（触发词数、回复数、安保、播报）+「应用」「删除」；保存用 `collectBotPresetFromForm()` 读取折叠输入、定时、安保并复用与保存 Bot 配置相同的前端校验，失败 toast；应用/删除走 `uiConfirm` 与 toast，应用后重新拉 `/api/state`→`onState`→`openConfig()` 回填；仅 bot 账号加载/显示，chat 不加载/不显示，`openConfig` 与关闭抽屉清空 `botPresets`，不与 AI 预设混用。
- **改动文件/符号**：`src/public/bot-commands.js`（回复白名单/默认/校验/清洗/渲染）、`src/config.js`（`defaultBotAI`、`normalizeAccountConfig`）、`src/accounts.js`（`snapshot`）、`src/server.js`（`_applySave`、`_prepareBotPreset`、`_botPresetSummary`、`_loadBotPresets`、`_saveBotPresets`、`/api/bot/presets`）、`src/ai.js`（`_commandReplyText`、`_sendCommandResult`、`_handleMasterCommand`、`_handoverHost`、`_roomSetting`、`_handleBanCommand`、`_execDevCommand`）、`src/public/app.js`（`buildBotCommandsFields`、`readCommandRepliesPayload`、`collectBotPresetFromForm`、`renderBotPresetList`、`loadBotPresetsIntoDrawer`、`bindBotPresets`、`buildBotPresetSection`、`buildBotConfigSection`、`openConfig`、`saveConfigModule`）、`src/public/style.css`（`.bot-cmd-*`）、`package` 无改动；文档更新 `docs/dev/features/bot-commands.md`、`frontend-panel.md`、`config-storage.md`、`server-api.md`、`ai-chat.md`、`music.md`、`docs/dev/AGENTS.md`、本 CHANGELOG 与 `docs/dev/SYMBOL_MAP.md`。
- **验证**：`node --check` 全部改动 JS 通过；临时目录纯假数据 `node:test` 10 项全通过（后端 8 + 前端 VM 2）：22 指令/14 回复白名单/默认/140 code point/渲染/宽容清洗；`config.js` 默认补齐/显式空串/chat 删除；`accounts.snapshot`；`server._applySave` 严格校验原子拒绝/局部合并/空覆盖/aliases 清空/chat 清理；AI 预设不含 Bot 字段；`_prepareBotPreset` 严格校验与白名单、HTTP CRUD、独立 `bot-presets.json`、chat 400、同名更新、只改 Bot 字段、删除不碰 AI 预设、空别名/空回复覆盖默认；`AIBrain` 14 条成功替换与失败/查询/用法/白名单拒绝/无变化保留原提示、空模板/渲染空回退、`meMode` quiet/non-quiet、ban/unban 各分支；`MusicManager` 点歌不接回复且原行为不变；VM 假 DOM 两级折叠 HTML/22 别名输入/14 回复输入/转义/Bot 预设区块/chat 不显示/payload/回填/非法 toast/应用删除确认。未读真实 config/data，未重启客户端；待用户自行重启并 `Ctrl+F5` 刷新面板验收。

### 2026-12-23 新增 Bot 自定义指令触发词（主人指令 / 点歌指令别名）

- **共享模块** `src/public/bot-commands.js`（UMD 无依赖，Node `require` 与浏览器 `window.BotCommands`）：集中定义 22 条可自定义逻辑指令（16 主人：`/房主`、`/房名`、`/简介`、`/人数`、`/封禁`、`/解封`、`/黑名单`、`/查ID`、`/开启|关闭 模型/报时/欢迎/插嘴`；6 点歌：`/点播`、`/点播专辑`、`/结束专辑`、`/继续专辑`、`/FM漫游`、`/FM结束`），提供旧默认宽松写法的兼容解析、自定义别名匹配、严格校验 `validateCommandAliases` 与加载用宽容清洗 `sanitizeCommandAliases`。`index.html` 在 `app.js` 前加载。
- **规则**：每条逻辑指令可设多个别名（中英文逗号/换行分隔）；必须以 `/` 或 `／` 开头（规范存 `/`，ASCII 大小写不敏感、展示保留原大小写）；不得含空白/逗号/中英文冒号；最多 24 字符、每条最多 10 个；按别名长度从长到短匹配，整词或参数边界（点播/点播专辑后接空白或可选 `:`/`：` 再跟参数，参数原样传原逻辑）。未配置时保留全部旧默认写法（含无斜杠 `开启模型`、全角斜杠、FM 大小写、`/点专辑`/`/找ID` 等）；某条指令配置自定义别名后该指令旧默认写法全部停用。DRRR 原生命令（`/me /roll /leave` 等）不纳入且禁止冲突。严格校验拒绝未知 ID/类型错误/非法格式/与 DRRR 原生命令或其他指令默认写法冲突/与其他指令自定义别名重复，同指令内部重复去重，允许设为自身默认写法。
- **持久化**：`accounts[].ai.commandAliases = { [指令ID]: ['/别名', ...] }`，只存非空自定义项；bot 默认 `{}`，旧配置缺失自动补 `{}`；`config.js` 宽容规范化丢弃坏数据不导致加载失败；chat 账号删除该字段、不显示新 UI。`server.js _applySave` 在改动任何其他 AI 字段前严格校验，非法返回 400 中文错误且整次保存不生效；`_preparePresetAi` 不包含 `commandAliases`，应用/保存 AI 预设不改触发词。`accounts.js snapshot()` 的 bot `ai.commandAliases` 返回清洗克隆。
- **指令解析**：`src/ai.js _handleMasterCommand` 改用 `BotCommands.matchCommand(..., 'master')` 并按命中 id 分派原 `_handoverHost/_roomSetting/_handleBanCommand/_showBanList/_lookupId/_execDevCommand`（`DEV_COMMANDS` 增加 `id`），权限仍由 `isMaster && message` 控制，参数校验/回执/日志复用；`src/music.js MusicManager.handleChat` 改用 `matchCommand(..., 'music')` 分派原 `startFm/stopFm/stopAlbum/resumeAlbum/quickPlayAlbum/quickPlay`，`autoPlay=false` 时仍不响应 `song`/`album`（含自定义别名），FM/专辑停止继续与冷却/通知逻辑不变。
- **面板 UI**：bot「Bot 配置」新增「自定义触发词」区块（`buildBotCommandsFields`，按「主人指令 / 点歌指令（公开）」分组，每条中文名 + 默认指令说明 + 输入框 `bot-cmd-<id>`，placeholder 说明留空使用默认/多个用逗号分隔，用户输入转义）；`saveConfigModule('bot')` 经共享校验先拦截并 toast 第一条错误，保存 payload 的 `ai.commandAliases` 只含非空项（全空为 `{}`），成功后回填规范化值并同步 `S.state`，沿用原「保存 Bot 配置」按钮与 `loadAccounts/refreshState` 回填。
- **改动文件/符号**：新增 `src/public/bot-commands.js`（`validateCommandAliases`、`sanitizeCommandAliases`、`matchCommand`、`getCustomAliases`、`splitAliasInput` 等）；`src/config.js`（`defaultBotAI`、`normalizeAccountConfig`）、`src/accounts.js`（`AccountRuntime.snapshot`）、`src/server.js`（`_applySave`、chat 清理）、`src/ai.js`（`DEV_COMMANDS`、`_handleMasterCommand`）、`src/music.js`（`handleChat`）、`src/public/index.html`、`src/public/app.js`（`buildBotCommandsFields`、`readCommandAliasesPayload`、`buildBotConfigSection`、`saveConfigModule`）；文档新增 `docs/dev/features/bot-commands.md` 并更新 `AGENTS.md`、`config-storage.md`、`ai-chat.md`、`music.md`、`schedules-guards-lists.md`、`frontend-panel.md`、`refresh-symbol-map.js` 与符号索引。
- **验证**：`node --check` 全部改动 JS 通过；临时目录假数据 `node:test` 8 项全通过：共享模块指令定义/严格校验全部错误分支/宽容清洗/默认旧写法/自定义匹配与长别名优先/参数边界/全角斜杠/ASCII 大小写/旧写法停用；`config.js` 规范化；`server._applySave` 非法保存不改已有 AI 配置、合法写入/清空/保持、预设隔离、chat 清理；`AIBrain` stub 自定义主人指令复用处理函数/权限/黑名单/旧写法停用/默认不回归；`MusicManager` stub 自定义点歌指令/公开可用/autoPlay/冷却/默认不回归；VM 假 DOM 测 Bot 配置触发词输入行/转义/chat 不显示/保存 payload/非法 toast/回填。未读真实 config/data、未重启客户端；待用户重启并 `Ctrl+F5` 验收。

### 2026-12-23 拆分 bot 账号配置入口（Bot 配置 / AI 配置 → 行为）

- **bot 配置抽屉模块重排**：`buildConfigHtml` 对 bot 输出「账号 → 音效（全局）→ 聊天（全局）→ AI 配置 → Bot 配置 → 名单 → 检查更新」，不再显示旧的「功能」和单独的「定时播报」模块；chat 账号保持「账号 → 音效 → 聊天 → 定时播报 → 功能（仅轻言轻语）→ 名单 → 检查更新」不变。
- **新增「Bot 配置」模块（key `bot`）**：纯 bot 项集中在此——脏话安保改用普通 checkbox `#cfg-bot-guard`（默认按 `ai.toggles.guard !== false`）+ `#cfg-banned` 违禁词 textarea；定时播报复用现有 `#cfg-schedule-enabled/#cfg-schedule-mode/#cfg-hourly-min/#cfg-schedule-jitter/#cfg-schedule-messages` 与原校验；单个「保存 Bot 配置」按钮 `data-cfg-save="bot"` 同时保存安保与播报。抽共享 `buildScheduleFields` / `readScheduleFieldsPayload` 给 chat 旧「定时播报」模块复用，并预留未来自定义触发词/事件区块注释。
- **AI 配置新增「行为」子页签**：沿用 `cfg-ai-tabs`/`cfg-ai-panel`，`data-ai-tab="behavior"`；由 `buildAiBehaviorBars` 提供轻言轻语(`meMode`)、AI 引擎(`enabled`)、自动回复(`autoSend`)、欢迎新人(`welcome` + 提示词)、送别离开(`leave` + 提示词)、主动插嘴(`interject` + 概率/提示词) 与日结/AI 日记时间，DOM id 与 `featBar` 亮灯机制不变，点亮灯仍即时 `saveFeatureToggle`；脏话安保不再属于 AI 行为。主「保存 AI 配置」`data-cfg-save="ai"` 现同时保存模型/人设/触发规则与 AI 行为的提示词/概率/时间/当前开关（`readAiBehaviorPayload` 统一读取）。
- **预设语义同步**：`collectAiPresetFromForm` 只收集 AI 配置（含 AI 行为开关/提示词/概率/日结时间），不再带 `guard`/`bannedWords`；`server.js _preparePresetAi` 忽略旧预设遗留的 `toggles.guard` 与 `bannedWords`（其余字段兼容），保证应用 AI 预设不会改 Bot 配置的脏话安保或定时播报。`_applySave` 与原 `/api/*` 路径/字段保持兼容。
- **改动文件/符号**：`src/public/app.js`（`buildAiBehaviorBars`、`buildFeatureBars`、`readAiBehaviorPayload`、`collectAiPresetFromForm`、`buildScheduleFields`、`readScheduleFieldsPayload`、`buildScheduleSection`、`buildBotConfigSection`、`buildConfigHtml`、`saveConfigModule`）、`src/server.js`（`_preparePresetAi`）；文档 `docs/dev/features/frontend-panel.md`、`config-storage.md`、`ai-chat.md`、`schedules-guards-lists.md`、`memory.md`、`docs/dev/AGENTS.md`、符号索引。
- **验证**：`node --check src/public/app.js src/server.js src/ai.js` 通过；临时目录假数据离线测试通过：bot/chat 两种账号的模块顺序与模块/页签/字段存在性、Bot 配置保存 payload（含非法播报拦截）、AI 配置保存 payload（含行为字段且不含 guard/bannedWords）、预设收集不含 guard/bannedWords、chat 旧 `schedule`/`features` 保存 payload、`_preparePresetAi` 过滤旧预设 guard/bannedWords 且 `_applySave` 不改安保/播报。未写真实 config/data、未重启客户端；待用户重启并 `Ctrl+F5` 验收。

### 2026-12-23 修复：加载聊天记录后换行消失，引用变成整条消息

- **问题**：实时收到时多行消息和引用显示正常；重新加载历史后普通正文换行全消失，原本的 `> 引用行` 与后面的回复被压成一行，导致整条消息都被渲染进引用框。
- **根因**：实时气泡用 `normalizeTalk` 的原文，而 `AIBrain.handleTalk` 在 `pushChatLog` 前把 `\n+` 替换为空格；自己发送的 `sendAsBot` 与 `sendMeAsBot` 也把压平后的文本写进聊天记录。历史读取的是已落盘的压平文本，前端 `appendChatText` 本身没有问题。
- **修复**：新增 `normalizeChatLogText(value)`，只统一 `CRLF/CR → LF` 并去掉整条消息首尾空白，保留正文内部所有换行。`handleTalk` 的接收记录、`sendAsBot` 的发送记录、`sendMeAsBot` 的动作记录改用它；实际发送给 DRRR 的原文、AI 提示词/控制台摘要的单行压缩不变。未改前端渲染、消息数量/顺序/去重或存储格式。
- **范围**：只保证重启后新增的消息记录正常。修复前已经压平的旧记录内部换行信息已不可逆，按用户确认不做恢复/回填。
- **改动文件**：`src/ai.js`、`docs/dev/features/ai-chat.md`（同步工作区文档包）、符号索引。
- **验证**：`node --check src/ai.js` 通过；全假账号对象离线回归 7/7：接收普通多行、两行引用后接回复、CRLF/CR、多行 `/me`、自己发送的多行普通消息、自己发送的多行 `/me`、单行原样；另验证 JSON 落盘往返 + `mapLogEntry` 后换行仍在，实际发送文本保持原文。未写真实聊天记录、未重启你的 Denpara，待你重启并 `Ctrl+F5` 后验收。

## 1.1.5（2026-12-23）

### 2026-12-23 版本 1.1.5：修复主题闪烁 + 三套新皮肤

- 修复了主题皮肤进入时的闪烁问题（`index.html` 内联首屏打 `data-theme`）。
- 增加了三套主题皮肤：灰阶像素（`dither`）、稚拙涂鸦（`naive`）、Y2K 千禧未来（`y2k`）。
- `previews/` 皮肤界面预览截图（8 张 PNG）随仓库发布，`README.md` 新增「皮肤界面预览」栏。
- `package.json` / `package-lock.json` 版本升至 1.1.5。

## 1.1.4（2026-12-23 已发布）

### 2026-12-23 修复：进入面板时主题先闪一下默认主题再跳到已选皮肤

- 现象：浏览器记住的是 `dither` / `naive` 等非默认主题时，打开或刷新面板会先按默认主题（`aurora`）绘制一帧，等 `app.js` 执行 `applyTheme` 后才跳成用户主题。
- 原因：`<html>` 初始没有 `data-theme`，`style.css` 的 `:root` 基础变量就是默认主题；`app.js` 在 `</body>` 前才加载，首帧渲染时还读不到 localStorage。
- 修复：`src/public/index.html` 的 `<head>` 中、所有样式表之前加一段内联脚本，读 `localStorage['drrr-panel-theme']` 并在首帧前写入 `data-theme`（带白名单校验，不在 10 个已知 id 内或 localStorage 不可用时回退 `aurora`）。`app.js` 一行未改，`applyTheme` 之后仍按 `savedThemeId()` 校准/同步主题卡选中态。
- 注意：内联脚本里的 id 白名单与 `app.js` 的 `THEMES` 保持一致；以后新增/删除主题两处一起改。
- 验证：`node --check src/public/app.js` 通过；浏览器里分别以 `naive`、`dither` 为已保存主题重载，HTML 解析后 `data-theme` 即为所选主题（内联脚本在样式表与 `app.js` 之前执行），面板无控制台报错；把 localStorage 改成已删除的 `splatoon` 时回退 `aurora`，随后 `applyTheme` 也归一到 `aurora`；主题抽屉 10 张卡片正常。

### 2026-12-23 新皮肤「Y2K 千禧未来 / Millennium Chrome」（theme id: y2k）

- 新增独立皮肤文件 `src/public/skin-y2k.css`（约 1730 行）：以 Y2K 千禧未来主义 / Chrome Futurism 为视觉语言——Chrome Silver `#C6CBD2`、Ice White `#E8F7FF`、Deep Space `#111827`、Electric Blue `#00BFFF`、Millennium Pink `#FF4FCB`、Acid Lime `#A6FF00`；拉丝枪灰铬标题栏、金属/全息渐变细线、果冻按键（顶部高光 + 按压回弹 + 悬停反光扫过）、半透明塑料气泡、LCD 点阵同步听与 LED 状态灯、像素星野与像素星芒、角落像素星闪烁；全部规则限定 `:root[data-theme="y2k"]`（仅 `@font-face` / `@keyframes y2k-*` 为顶层），不启用时零命中。
- 复用该设计体系的动效（非只换配色）：顶栏全息细线与底部跑马灯（`y2k-pan` / `y2k-marquee`，`marquee.svg` 无缝滚动，左侧账号栏竖线同步全息流光）、账号头像环铬金属流光与四态色（在线酸橙 / 半在线电光蓝 / 满员千禧粉 / 离线枪灰）、LED 状态灯脉冲（`y2k-led`）、新消息键上下浮动（`y2k-bob`）、历史加载像素星旋转脉冲（`y2k-star-pulse`）、弹窗与对话框窗格弹入（`y2k-win-in`）、像素星野闪烁（`y2k-twinkle`）；`prefers-reduced-motion` 下全部关闭。
- 图标更换为本地 SVG 遮罩（`src/public/skin-y2k/`，离线可用）：顶栏 音乐→音符、大厅→地球、导出→下载托盘、配置→齿轮；思考/日志与侧栏箭头→折叠尖括号；输入区链接键→链环；账号栏 `+`→加号、外观 `🎨`→调色板；新消息键加像素星角标；同步听播放键、消息文字、头像原配色保持可读。
- 字体：`skin-y2k/` 内置 Google Fonts OFL 字体（Orbitron 可变 woff2 用于英文展示标签、Share Tech Mono 用于 LCD 读数、Press Start 2P 备用像素徽章）与三份 OFL 许可文本，仅由本皮肤 `@font-face` 引用，中文回退到用户界面字体 / 系统字体，不依赖网络。
- 覆盖范围：账号栏（四态头像环 + 未读/类型徽章）、顶栏（拉丝铬 + 全息线 + 跑马灯 + LED 状态点 + 房间名 LCD 胶囊）、按钮/主按钮/开关态、聊天区（半透明气泡 + 尾角、自己的电光蓝果冻气泡、私聊粉紫全息气泡、引用块、系统行/命令回显、日期虚线、房间切换铬金属胶囊、自加入酸橙虚线、历史加载星标、链接/URL 胶囊/图片）、用户名卡片、同步听 LCD 面板与音量条、思考日志托盘、输入区（私聊胶囊、附件栏、发言模式键、链接键、发送键、输入框聚焦环）、表单控件（输入框/下拉/复选/滑块/文件/胶囊）、右侧房间栏与铬金属边缘拉手、抽屉（XP 风格拉丝铬标题栏 + 红色果冻关闭键）与配置卡片/AI 卡片/音乐列表/大厅/更新状态、模态窗格/内部对话框/右键菜单/@ 候选/Toast/语言菜单、主题选择器（y2k 缩略图为像素星 + 电光蓝→千禧粉→酸橙渐变）；`THEMES` 为 11 套主题。
- 插件式接入：`src/public/index.html` 在 `skin-splatoon.css` 后追加一行 `<link rel="stylesheet" href="/public/skin-y2k.css">`；`src/public/app.js` 仅在 `THEMES` 末尾追加 `y2k` 一项；未改后端、API、配置、其它皮肤或 `applyTheme`/`renderThemePicker`。移除时删 CSS + `skin-y2k/` 目录 + 该 `<link>` + 该行即可。
- 验证：`node --check src/public/app.js` 通过；脚本检查 CSS 花括号配平、全部规则均带 `:root[data-theme="y2k"]` 作用域（含 `@media` 内）、14 个 `url()` 资源与图标/字体文件均存在、无未引用装饰文件；临时只读预览页（复制静态文件 + 假数据 + 唯一端口 47321，不读真实 config/data）Edge 无头截图核对：桌面主界面、配置抽屉、内部对话框、窄屏及切回 `splatoon` 对照（y2k 规则零命中）均正常，无控制台报错。

### 2026-12-23 新皮肤「Splatoon 墨战 / Ink Turf」（theme id: splatoon）

- 新增独立皮肤文件 `src/public/skin-splatoon.css`：参考 Splatoon UI（https://github.com/YoungSx/splatoon-ui · https://ui.s8p.io）的视觉语言——霓虹黄 `#eaff3d`、墨水蓝 `#603bff`、薄荷绿 `#6af7ce`、深海紫 `#af50ff`、混沌黑 `#0d0d0d`、沙纸白 `#f5f0e8`；粗黑描边、非对称贴纸圆角、涂地斜纹 + 网点底纹、角落墨点漂浮装饰；全部规则限定 `:root[data-theme="splatoon"]`（含 `@keyframes sp-*`），不启用时零命中。
- 复用该设计体系的现有动效（非只换配色）：按钮液态墨水填充（`button::before` 由底部涌上 + 回弹缓动）、按下弹压、在线状态点脉冲、新消息按钮摆动、弹窗墨点展开（`sp-splat-in`）、历史加载的鱿鱼游泳（`sp-swim`，用 `squid.svg` 替换原旋转圈）、角落墨点漂浮（`sp-float`）、顶栏墨滴滴落（`sp-drip`）、侧栏与主题缩略图墨点/波浪装饰；`prefers-reduced-motion` 下全部关闭。
- 图标更换为本地 SVG 遮罩（`src/public/skin-splatoon/`，不依赖网络/字体）：顶栏 音乐→音符、大厅→地球、导出→下载托盘、配置→齿轮；同步听播放键→播放三角；思考/日志与侧栏箭头→折叠尖括号（随 `aria-expanded` 旋转）；输入区链接键→链环；账号栏 `+`→加号、外观 `🎨`→墨滴；新消息按钮加墨点贴纸角标；私聊/房间切换/自己的消息气泡保持文字可读。共 12 个 SVG。
- 覆盖范围：账号栏（四态头像环改墨点形 + 弹跳，头像原配色保留）、顶栏（黄线 + 斜纹警示带）、按钮/主按钮、聊天区（气泡、引用、私聊霓虹黄黑字、系统行、日期、房间切换贴纸、自加入、历史加载）、用户名卡片、同步听/日志、输入区与表单、右侧房间栏、抽屉/配置卡片/AI 卡片/音乐列表/大厅、模态/内部对话框/右键菜单/Toast、主题选择器（splatoon 缩略图为渐变 + 墨点）；`THEMES` 为 10 套主题。
- 插件式接入：`src/public/index.html` 在 `skin-naive.css` 后追加一行 `<link>`；`src/public/app.js` 仅在 `THEMES` 末尾追加 `splatoon` 一项；未改后端、API、配置或其它皮肤。移除时删 CSS + `skin-splatoon/` 目录 + 该 `<link>` + 该行即可。
- 验证：`node --check src/public/app.js` 通过；CSS 花括号配平、全部规则均带 `:root[data-theme="splatoon"]` 作用域、12 个 `url()` 资源均存在；临时只读预览页（不读真实 config/data）在浏览器内渲染核对：顶栏图标已替换、头像环比、气泡/私聊/系统行/房间切换/历史加载、主题卡片与模态均正常，无控制台错误。

### 2026-12-23 新皮肤「稚拙涂鸦 / Naive Folk」（theme id: naive）

- 新增独立皮肤文件 `src/public/skin-naive.css`：奶油纸底 + 墨线描边 + 蜡笔色（红/黄/蓝/绿/粉/紫）＋ 手绘不规则圆角（非对称 `border-radius` 模拟手绘框）＋ 硬投影，偏向 Naive Folk Art / 原始插画的儿童感、波普感；全部规则限定 `:root[data-theme="naive"]`，不启用时零命中。
- 手绘线条素材取自 dddoodle 素材包（CC BY 4.0，https://fffuel.co/dddoodle/），复制到 `src/public/skin-naive/`（4 个 SVG，含 `README.txt` 记录来源、许可与原文件名对应），仅作为 CSS `mask-image` / `background-image` 装饰：太阳与云朵是背景水印，波浪线是侧栏标题下划线，小星星贴在新消息按钮上，主题缩略图用太阳＋彩虹条纹。
- 覆盖范围：账号栏（四态改色边/灰阶描边，头像保留原色）、顶栏、贴纸感按钮、聊天区（**所有消息都带手绘气泡**：他人浅黄 `#fff6c6`、自己浅绿 `#dcf3d0`，私聊仍为粉色 `#ffdfe8`，均带墨线描边与手绘小尾巴；系统行为黄色便签、房间切换为倾斜贴纸、日期为蜡笔虚线）、同步听/日志、输入区与表单、右侧房间栏、抽屉/配置卡片/AI 卡片/音乐列表/大厅、模态（黄色头带）/内部对话框/菜单/Toast、主题选择器；`THEMES` 为 9 套主题。
- 插件式接入：`src/public/index.html` 在 `skin-dither.css` 后追加一行 `<link>`；`src/public/app.js` 仅在 `THEMES` 末尾追加 `naive` 一项。移除时删 CSS + `skin-naive/` 目录 + 该 `<link>` + 该行即可。
- 修复同类问题：皮肤里通用 `button` 规则会给系统消息里的可点击用户名带上硬投影，已对 `.talk.system .sysline .sys-user` 单独复位。
- 验证：`node --check src/public/app.js` 通过；CSS 花括号配平 221/221；`/public/skin-naive.css` 与 4 个 SVG 均经本地面板 HTTP 200（`image/svg+xml`）；浏览器内切到 `naive` 后 `data-theme="naive"`、样式表加载、主题选择器 9 张卡片且本主题缩略图为太阳涂鸦，抽屉/房间栏/聊天区截图核对无异常；切回 `ocean` 确认皮肤规则零命中。

### 2026-12-23 新皮肤「灰阶像素 / Dither」（theme id: dither）

- 新增独立皮肤文件 `src/public/skin-dither.css`：黑白灰单色 + 像素硬边（0 圆角、2px 描边、硬投影、按下位移）+ 抖动渐变（body::before/::after 细/粗棋盘格 `repeating-conic-gradient` 配径向/线性 `mask`，纯 CSS 无图片/字体/外链）；全部规则限定在 `:root[data-theme="dither"]`，不启用时零命中。
- 覆盖范围：账号栏/状态环（四态改灰阶图案）、顶栏、像素按钮与主按钮、聊天区（气泡/引用/私聊反白/系统行/日期/房间切换/用户名卡片/图片）、同步听/日志、输入区与表单、右侧房间栏、抽屉/配置模块/AI 卡片/音乐列表/大厅、模态/内部对话框/菜单/Toast/主题选择器；用户昵称自定义颜色用 `filter: grayscale(1)` 统一灰阶，**头像保留原始配色**（仅去掉圆角、加像素描边，不降灰阶）；主题选择器里 dither 缩略图用真实抖动纹理（`!important` 覆盖内联 swatch 背景）。
- 插件式接入：`src/public/index.html` 在 `skin-island.css` 后追加一行 `<link>`；`src/public/app.js` 仅在 `THEMES` 末尾追加 `dither` 一项（未改其他主题与 `applyTheme` 逻辑）。移除时删 CSS 文件 + 该 `<link>` + 该行即可。
- 验证：`node --check src/public/app.js` 通过；CSS 花括号配平（197/197）；`/public/skin-dither.css` 与 `/` 经本地面板 HTTP 200 可访问，桌面浏览器内切到 `dither` 后 `data-theme="dither"`、样式表加载、无控制台错误，主题选择器出现 8 张卡片且本主题缩略图为抖动棋盘格。

- 修复登录失败被误报成 `lounge HTTP 401`：DRRR 登录页 GET 会先下发匿名 `drrr-session-1`，原 `_loginRound` 在登录 POST 被拒后仍拿这个匿名 Cookie 请求 lounge，把真正的服务端拒绝原因覆盖成 `登录后验证失败：lounge HTTP 401`。
- 现在 `_loginRound` 优先检查登录 POST：4xx/5xx 直接抛 `LOGIN_REJECTED`；JSON 响应带 `error` 时把 HTTP 状态和服务端原文写进错误与日志（例如 HTTP 406「您的 Tripcode 太简单了。」），且不记录响应里的 token/authorization。仅当 POST 未被拒（2xx，或原兼容的 3xx 跳转）且服务端签发/轮换了 `drrr-session-1` 才进入 lounge profile 验证；首页匿名 Cookie 不再被当作登录成功。
- 线上对照探针（一次性随机游客，不使用真实账号凭据）：纯数字 9 位 Tripcode 返回 HTTP 406 + `error: 您的 Tripcode 太简单了。`；含字母的 9 位 Tripcode 正常登录并可在 lounge 取到 profile。真实失败账号是新建的纯数字 Tripcode 配置；用户已自行在面板改成含字母和数字的名字/Tripcode 并成功登录、进入房间。代码修复只改善报错，不代改真实凭据。
- 验证：`node --check src/drrr.js`；离线临时单测 5 组通过（406 带 error 不透传 401、非 2xx 无 JSON 仍报状态码、200 登录页仍按 challenge 拒绝、200 ok 且 Cookie 轮换正常成功、200 未轮换 Cookie 报 `NO_SESSION`）。

### 2026-12-23 中文输入法按 Enter 确认英文不再误发送

- **问题**：`bindMentionPopup` 和媒体 URL 输入框的 keydown 只判断 `!ev.isComposing` 就执行 Enter 发送。中文输入法在候选/组合态按 Enter 是确认当前英文或候选词，但部分浏览器/输入法在 keydown 时 `isComposing` 缺失或为 false，或先发 `compositionend` 再发普通 keydown Enter，结果把确认键误当成发送；Safari 还可能在确认后多插入一个换行。
- **修复**：新增 `bindImeGuard`、`imeEventComposing`、`imeEnterAction` 与 `IME_COMMIT_ENTER_GUARD_MS=100`。对 `#msgInput` 和媒体 URL 输入框分别维护显式 `{composing, endedAt}`：`compositionstart` 置 composing；`compositionend` 清 composing 并记录结束时间；`blur` 清空。`imeEnterAction('Enter')` 分三种：①显式 composing 或 event.isComposing / keyCode=229 / which=229 → `'compose'`，handler 直接 return，**不 preventDefault**，交给输入法确认英文/候选词；②刚 compositionend 后 100ms 内的 Enter → `'commit'`，return 且 `preventDefault`（防止 Safari 确认后再插换行），绝不调用发送；③普通 Enter 才进入原有发送/候选选择逻辑。
- **附带保护**：组合态期间 `↑/↓` 输入历史与 @ 候选栏选择均不触发；input 事件在显式 composing 时不刷新 @ 候选栏，compositionend 后再刷新。@ 候选栏打开时普通 Enter 仍选候选，不会误发；独立于输入法的普通 Enter 仍发送，Shift+Enter 仍换行。
- **改动文件**：`src/public/app.js`（`bindMentionPopup`、`bindMediaBar` 与新增 IME helper）；不改后端 `/api/send`、消息格式或配置。100ms 是仅针对 compositionend 后同一次确认键的防抖保护窗；窗内刻意连按的第二下 Enter 也会被当作确认键忽略，稍后正常 Enter 才发送。
- **验证**：`node --check src/public/app.js` 通过；临时 VM 加载完整 `app.js` + 假 DOM/事件离线回归通过：①纯函数覆盖 isComposing/keyCode/which=229/显式 composing/100ms 窗内外；②Chrome 式组合态 Enter 不 preventDefault、不发送，@ 候选也不选；③只有显式 composition 状态而无 event flag、以及仅 keyCode229 均保护；④Safari 式 compositionend 紧接普通 keydown Enter 时消费该下（preventDefault）不发送、英文保留，窗内第二下仍不发送，130ms 后正常 Enter 发送；⑤普通 Enter 发送、Shift+Enter 不拦截；⑥媒体 URL 输入框同样保护且之后正常 Enter 仍发；⑦blur 清理后可直接发送。未在真实 Chrome/Edge/Safari/QQ/微软拼音环境中人工验收。

### 2026-12-23 聊天引用：双击消息换行引用、复制自动加 >、全局开关

- **交互**：保留头像原有行为（单击延迟 240ms 插入 `@名字 `，双击进入私聊）；给普通文本消息和公开 `/me` 动作消息的 `.bubble.x` 增加 `dblclick`：在输入框当前光标/选区插入 DRRR Markdown 引用，格式为每条原文行前加 `> `、原消息内部空行写成 `>`、整个引用块末尾自动加一个 `\n`，光标停在新行可直接回复。已有草稿保留；光标前无换行时先补一行再引用，光标后已有草稿则在引用换行后继续，重复换行只保留一个。`autoGrowComposer()` 随内容增高。系统消息、仅实时音效/音乐等非 `message|me` 类型不触发。
- **私聊上下文安全**：双击私聊气泡引用时不会把内容默认发到公开房——收到的私聊把 `S.dmTarget` 设为发件人，自己发起的私聊保持原收件人；双击公开消息引用时若原本在私聊模式，先 `clearDmTarget()` 回到公开。引用只填充输入框，仍需用户自己按 Enter 发送。
- **复制自动加引用符号**：新增 `formatQuoteLines(text, trailingNewline)` 与 `handleChatQuoteCopy`，在 `document` 注册 `copy`：仅当 `client.chatQuote` 开启、选区非空且 `commonAncestorContainer` 在同一个 `.bubble.x` 内时，把选中纯文本规范换行后每行加 `> `（空行 `>`）、末尾补 `\n`，通过 `clipboardData.setData('text/plain', ...)` 写入；输入框、日志、跨气泡或其他区域复制不拦截。默认复制仍是浏览器原生行为（关闭开关后完全恢复）。
- **面板内引用显示**：`appendChatText` 拆出行首 `>` 的连续引用行渲染为 `.chat-quote` 引用块（中性灰背景+左侧竖线，沿用主题变量），内部保留换行和链接/图片胶囊；引用符不显示为普通正文，公开/私聊/安静消息都适用。原 `appendChatText` 的链接胶囊逻辑改名为 `appendChatTextInline` 供普通文本与引用行复用；非引用消息的多行文本与链接行为保持。
- **配置开关**：根配置 `client.chatQuote` 默认 `true`，由 `config.js defaultRootConfig()` → `accounts.snapshot().client.chatQuote = rootClient.chatQuote !== false` → `POST /api/client/config {chatQuote}` 保存并推状态；旧配置缺省按开启。配置抽屉新增全局模块「聊天（全局）」及复选框 `#cfg-chat-quote`，onchange 即存、成功后同步 `S.state.client`，失败回滚；文案说明双击引用、复制加引用、头像行为不变。字段只影响面板本机交互，不影响其他客户端/官方网页渲染，发送的是标准 `>` 文本，官方 DRRR 会显示为灰框。
- **改动文件**：`src/public/app.js`、`src/public/style.css`、`src/config.js`、`src/accounts.js`、`src/server.js`、`README.md`、`docs/dev/features/config-storage.md`、`docs/dev/features/frontend-panel.md`（同步工作区文档包/符号索引）。未改已有消息/存储格式，未重启客户端或写真实配置。
- **验证**：`node --check src/public/app.js src/config.js src/accounts.js src/server.js` 通过；临时 VM 加载完整 `app.js` + 假 DOM 的离线回归通过：①旧配置 `deepMerge` 得到 `chatQuote:true`、显式 false 保留，配置 UI/保存/快照接线存在；②单行/多行/空行/CRLF/纯空白格式；③空输入框、草稿结尾、草稿中间插入引用后的值/光标位置；④关闭开关插入返回 false；⑤`renderTalkNode` 的真实气泡 `dblclick` 插入 `> 第一句\n> 第二句\n`，关闭时不 preventDefault；⑥收到/自己发起的私聊引用保持对应 dmTarget、公开引用清除私聊；⑦复制选区加每行 `>`、关闭/气泡外不拦截；⑧引用块与普通行渲染。测试全假数据、未用真实聊天/配置，也未做真实浏览器人工听感/点击验收。

### 2026-12-23 同房多账号切换不再重置同步听进度

- **问题**：面板只有一个 `<audio id="npAudio">`，但 `updateNpBar` 在同一房间切到另一账号、或同一账号轮询到同曲的新快照时，都会把 `npActive.info` 换成 `viewed` 并再次 `loadNpAudio`/`syncNpPlay`。`np.time` 为秒级，同房两账号轮询快照可能相差 1～2 秒；`syncNpPlay` 对超过 1 秒的偏差执行 `currentTime = pos`，会把本来连续播放的音频向后拉，正好造成切换账号时听到 1～2 秒偏差。
- **修复**：新增 `npSameTrack(a,b)` 与 `NP_SAME_TRACK_SKEW_SEC=5`：同一场播放的快照若 URL 相同或 `title` 相同，且 `start` 相差不超过 5 秒，视为同一场播放的秒级时间抖动（`key` 完全相等当然也成立）；同歌重播且 `start` 晚超过 5 秒、换歌/换 URL 且标题也变，均不算同一场。
- **同房切账号不碰音频**：`npActive` 正在播放且有 URL、未结束时，若切到的同房账号 `viewed` 与当前音轨 `npSameTrack`，只执行 `npActive.accountId = acct` 并更新提示去重键；保留原 `npActive.info` 计时锚点、同一个 `<audio>` 的 `src/currentTime`、`npWantedPlay`（含用户手动暂停）及播放状态，不调用 `loadNpAudio`、`syncNpPlay`、`audio.play()`。同账号轮询到同曲不同时间 key 的抖动同样保留锚点。
- **只对真正变化动作**：同房同账号结束/确实换歌、旧音轨已到时长，仍按原逻辑装载并校时新歌；不同房间的询问/固定播歌/手动切换分支不变。`npTick` 原有周期纠偏阈值未改，避免秒级 `np.time` 量化误差引起每秒来回 seek。
- **改动文件**：`src/public/app.js`（仅同步听区域与 CHANGELOG/功能卡）；不改后端 np 数据、API、存储或配置。
- **验证**：`node --check src/public/app.js` 通过；临时 VM 加载完整 `app.js` + 假 DOM/音频时钟离线回归通过：①同 URL/歌名且 `np.time` 相差 1.5 秒判同场，换歌/重播超容差不判同场；②同房 A→B 切账号、B 时间戳晚 1.5 秒时，`currentTime` 保持 30 秒不动、`src/load/play/pause/seek` 均零调用，仅归属改为 B、锚点仍为 A 的 info；③同账号轮询遇到同曲 +1.5 秒新快照同样零音频改动；④同房真的换歌时仍替换 URL、设置新进度并开始播放；⑤不同房间仍保持固定播放、不自动劫持。未用真实浏览器/真实账号做听感验证。

### 2026-12-23 点歌改为网易主选、原唱优先、QQ 仅兜底

- **问题**：`_quickPlayInner` 的“用 QQ 识别原唱”分支会把一条 QQ 搜索结果当成原唱裁决，过滤甚至清空网易候选；网易字面匹配不足时又按搜索原始顺序硬取前四条。结果歌名虽对，原唱/版本却可能第一选择就跑偏。另有“原唱”被 `wantsCover` 当成翻唱意图、英文子串把 `Alive/Discover` 误判成 live/cover、`requestCooldownSec=0` 被 `|| 5` 吃掉、`directMode` 播放分支不读等问题。
- **选曲策略**：`_quickPlayInner` 只用 `pickNeteaseCandidates(nePool, query, NET_EASE_MAX_TRIES)` 产生网易候选和 QQ 兜底参照；删除 QQ hint 覆盖与 raw-order 别名兜底。只有网易没有高置信度候选，或候选的官方/第三方播放链全部失败后，才搜索 QQ；有网易参照时 QQ 只接受同名、同歌手、同版本的候选，绝不换成别的歌手/版本。
- **原唱优先**：`matchInfo` 用 `originCoverType` + `originSongId` + 标题共同判断；确认原唱（`originCoverType=1` 且无翻唱标记）默认与明确“原唱/原版/原曲”请求加 30 分并按 `preferOriginal` 破平，确认翻唱仍罚 60，未知不加原唱分。明确要翻唱时优先翻唱、不拉回原唱；`rankSongs` 的破平改用 `preferOriginal`。
- **意图修复**：`原唱/原版/原曲/原唱版` 从变体检测剥离，并从额外歌手词中排除；`wantsCover` 去掉“原唱”。live/cover 等英文变体判定全部加整词边界，避免 `Alive/Discover` 误中；中文保留常见现场/伴奏/翻唱/版本词。
- **开关落地**：`music.directMode` 现在真正控制播放源且默认 `true`。开启时**第三方直链优先**：选定的网易歌曲先试 `.icu` → GD Studio，失败后才回退同曲的网易官方匿名外链 → 官方页面 → 同歌手录音室版，最后才走 QQ 同名同歌手同版本；`play()`（面板/专辑/FM/QQ 源）与 `_quickPlayInner` 聊天链顺序一致。关闭时 `play()` 走 `_playOfficialOnly`，聊天点歌只发官方网易页面，再走 QQ 官方匿名/页面兜底，不调用 `.icu`/GD Studio/第三方 QQ 解析。音乐抽屉新增 `#m-direct`「第三方直链优先」，由 `/api/music/config` 保存经既有 snapshot 的 `directMode` 回填。该开关只管播放地址，不改变网易主选、原唱排序和 QQ 最后兜底；搜索元数据仍可能经过增强接口，不是彻底的“无第三方网络”模式。
- **冷却回补旧版优点**：`_allowSongRequest(talk)` 按 `from.id || from.name` 分人计时，默认 5 秒，点歌/专辑共用；`requestCooldownSec=0` 数字或字符串均真正关闭，不再使用全局 `lastRequestTs` 和 `|| 5`。
- **改动文件**：`src/music.js`、`src/public/index.html`、`src/public/app.js`、`README.md`、`docs/dev/features/music.md`（另同步工作区文档包与符号索引）；未改配置格式/API 路径，未重启正在运行的账号。
- **验证**：`node --check src/music.js`、`src/public/app.js`、`src/accounts.js`、`src/server.js` 通过。初版离线回归覆盖：原唱/翻唱/live 意图与英文整词、原唱默认/明确原唱/明确翻唱排序及 `originSongId` 翻唱识别、网易原唱成功时不请求 QQ、网易各链失败后只播 QQ 同名同歌手、`directMode=false` 只发网易官方页面、分人冷却与 `0` 关闭。随后按反馈调整为第三方直链优先后再次离线回归通过：①原唱意图与排序仍成立，②`play()` 的 `.icu` 成功时完全不探测官方/QQ，③`.icu` 失败后由同曲官方外链接管且顺序在后，④聊天 `quickPlay` 只把选中的网易原唱 ID 送直链并直接播放，⑤网易各链都失败后才搜 QQ 且不解析错误歌手，⑥`directMode=false` 仍只走官方页面。全程假数据、不触网、不使用真实配置/数据。

### 2026-12-23 对话框三态发言模式（响 / 轻言轻语 / /me）

- 输入框左下角原轻言轻语开关保留 `#btnMeMode`，改为三态循环按钮：`normal` 显示「响」（普通消息，`forceQuiet=false`）→ `quiet` 显示「轻」（轻言轻语 loudness=3，`forceQuiet=true`）→ `action` 显示「演」（`/me` 动作）→ 回到「响」。按钮悬停 title/aria-label 显示当前完整模式与下一次切换目标，`data-mode` 供样式/测试；`演` 是可改的展示字，备选「动 / action」。
- 新模式 `ai.composeMode`（`normal`/`quiet`/`action`）随账号写入 `config.json`，`normalizeAccountConfig` 兼容旧配置：缺失时 bot 按旧 `meMode` 默认 `quiet`、chat 默认 `normal`，旧 `meMode:false/true` 映射 `normal/quiet`。`/api/ai action:'composeMode'` 三态循环并持久化/推送；`_applySave` 也接受 `composeMode`。它与 `ai.meMode` 独立：按钮只改手动输入模式，AI 回复/定时播报仍按原 `meMode`。
- `/api/send` 新增可选 `mode`：`normal`/`quiet` 强制普通或小声；`action` 对公开、无附件的普通纯文字自动加 `/me ` 前缀，走 `sendAsBot → _sendNativeCommand` 原生发送并等真实回显，不乐观塞普通气泡；私聊或带图片/链接附件直接拒绝（前端保留输入框内容并 toast）。手动输入的原生命令（`/roll`、已写好的 `/me` 等）保持原行为，不会被重复加前缀；不带 `mode` 的旧 API 调用仍按 `quiet`/`meMode` 兼容。
- `/me` 动作消息在实时聊天和临时记录查看器中，发送者行的标签由「（动作）」改为 `action`（仍为 `span.qt` 小号斜体样式，正文仍取 `content`）。
- 验证：修改后 `node --check src/config.js src/accounts.js src/server.js src/public/app.js src/public/temp-log-viewer.js`；离线临时测试通过：配置默认/旧值兼容、`/api/send` 三模式与私聊/附件拒绝、`/api/ai composeMode` 三态循环与持久化、AIBrain 的普通/小声/原生 `/me` 实际发送分支、`_applySave` 双账号类型保存，以及 VM 前端按钮三态文字/点击请求/发送 payload/私聊拦截。未重启正在运行的客户端，也未修改真实配置。
- **版本发布**：`package.json` / `package-lock.json` 同步 `1.1.4`；发布分支 `update/denpara-1.1.4`、tag `v1.1.4`、Release `Denpara 1.1.4`（latest，非 draft/prerelease）；`main` 保持原始提交未改，旧分支/旧 Release/旧 tags 全部保留。

## 1.1.3（2026-12-22 已发布）

- 全局音效设置新增 **静音敲门声**：配置 →「音效（全局）」新增复选框「静音敲门声（开启后不播放敲门声）」，配置字段 `client.muteKnockSound`（默认 `false`，旧配置缺省自动补 false；总开关 `client.soundEffects` 语义不变）。
- 开启后收到 `knock` 事件仍正常显示消息、写入聊天记录并保留提示音去重逻辑，只是不播放 `knock-mid.wav` / `knock-end.wav` 敲门音效；普通消息气泡音、进出/点歌等其它音效不受影响。`playTalkSound` 提前返回不排敲门节拍、不占去重记录；`playSfx` 对 `knock-*` 播放前再次检查，覆盖敲门多节拍队列已排队后中途打开开关的情况。
- 数据通路：`defaultRootConfig().client.muteKnockSound=false` → `/api/client/config` 接受并保存布尔值 → `AccountRuntime.snapshot().client.muteKnockSound` 下发 → 前端音效（全局）模块即存即生效，`knockSoundMuted()` 判定。`POST /api/client/config` 返回的 `client` 含 `syncListen/soundEffects/muteKnockSound`。
- 测试（临时，已清理）：配置/API 回归 6 组通过（旧配置默认 false、POST 保存/落盘、snapshot 透传、切换总开关不丢新字段、独立关闭、重启持久化）；jsdom 音效播放回归 5 组通过（默认仍播放敲门声、静音后不播放也不排节拍、普通消息 bubble 不受影响、多节拍排队中途开静音剩余节拍不漏响、总开关关闭仍全静音）。
- 临时聊天记录查看器（🗒️）新增**前端直接选择已保存聊天记录预览 + 搜索**（保留本地 JSON/TXT 文件导入）：
  - 新增只读接口 `GET /api/history/log?account=&room=`，返回 `rt.exportRich(roomKey)` 的完整查看器格式记录（无附件下载头）；`exportRich` 额外保留 `toUser` 的 id/name/tripcode/device，导出的 JSON 向后兼容地多带字段，供搜索被操作/私聊对象 TC。
  - 查看器通过 `/api/accounts` + `/api/history/rooms?account=` 汇总账号/房间目录（按账号分组）；初始弹窗与页内工具栏都有房间下拉，显示房间名/条数/最近时间/当前房间。选择账号+房间后调用 `/api/history/log` 加载整房完整记录。
  - 记忆：`localStorage['denpara.tempLogViewer.selection.v1']` 保存 `{accountId,roomKey,byAccount}`；用 **账号 + 房间 ID（roomKey，不依赖房间名）** 找回。关闭重开自动加载上次记忆房间；页内切换更新记忆；记忆损坏/房间消失时回退选择框，不崩溃。只记住选择，不缓存聊天内容到 localStorage。
  - 搜索过滤（纯函数 `normalizeSearchFilters`、`hasActiveSearch`、`entryMatchesFilters`、`filterEntries`）：关键词（消息/发送者名字/ID/TC/私聊目标）、发送者名字、TC（from 与 toUser，忽略大小写与开头 #）、起始/结束日期（本地日，YYYY-MM-DD，可单独或组合）；搜索结果仍是同一时间线样式（日期分隔+加载更早按过滤后条目），空结果显示提示与 `匹配 0 / 总 N 条`；清除条件恢复全量。工具栏 `#tempLogRoomSwitch/#tempLogSearchKeyword/#tempLogSearchSender/#tempLogSearchTc/#tempLogSearchFrom/#tempLogSearchTo/#tempLogSearchClear/#tempLogSearchStatus`。
- 测试（临时，已清理）：查看器后端 4 组（房间索引、完整 viewer 格式含 from name/TC/ts 与 toUser TC、切房间不混数据、未知账号 404）；jsdom 前端 15 组（首次打开读目录分组与默认当前房间、加载并记忆账号+房间ID、关闭重开自动加载、切房间/切账号更新记忆、坏记忆回退、关键词/发送者/TC含目标/日期区间/组合/无结果空提示/清除、搜索纯函数大小写与 TC）。
- 版本 **1.1.3**：branch `update/denpara-1.1.3`、tag `v1.1.3`、Release `Denpara 1.1.3`（latest）；`main` 仍为原始提交，旧 `v1.1.2/v1.1.1/v1.1.0/v1.0.2` 与 `update/denpara-1.1.0`/`1.1.1`/`1.1.2` 全部保留不删。1.1.3 包含此前 1.1.2 的所有历史加载/排序、进出记录、成员即时更新与 macOS 修复。

## 1.1.2（2026-12-22 已发布；同日重新打包替换初版）

- 修复 1.1.1 的两个问题：刚进房间加载历史很慢；新消息/历史消息在时间线中位置错乱。
- 修复初版 1.1.2 进房历史仍缺少 **进出房间动态** 的问题：`_loadRoomHistory` 的 `HISTORY_SKIP_TYPES` 之前仍跳过 `join / leave / timeout / new-host / knock`，而实时消息会记录它们；现在这些可见房间动态与实时记录一样进入 baseline/rewind 历史，并沿用时间排序/合并、ID 去重。
- 原始 `join/leave/timeout/new-host` 的 `message` 可能为空：新增 `HISTORY_FALLBACK_TEXT_TYPES`，不再在上游按空正文丢弃，由 `AIBrain.handleTalk` 按 `from.name` 生成可读文案；英文模板（`{1} logged in.` 等）仍由 `normalizeTalk/localizeEventText` 本地化。`user-profile / room-profile / player / alive / game_default / censor` 仍跳过。
- 自己的原始历史 `join` 仍由每次进房的 `self-join` 标记代表，不重复写入；`ai.handleTalk(...,{recordOnly:true})` 不触发欢迎/AI/音乐/安保/未读角标。
- 同一房间有多次历史进房（多个 `self-join` 标记）时：`_loadRoomHistory` 合并后再次调用 `normalizeChatLogHistoryOrder`，让迟到的旧 join/leave/普通消息继续回溯到真正对应的旧时间段，和普通消息按时间交错，不堆在最后两个标记之间；新实时消息仍在进房标记之后。
- 在线成员状态即时更新：`processTalk` 接受实时 `join/leave/timeout/kick/ban` 后，新增 `_syncRoomUsersFromPresence(room,family,subject)` 立即同步 `room.users`（加入时补成员、离开/踢出等按 id/名字移除）并更新 `room.total`，随即 `pushState()`；面板侧栏在线成员与聊天里的进出提示同刻更新，不再等下一轮约 5s 的 `roomJSON` 轮询（DRRR 520/超时时会更久）。重复事件仍按原 presence 状态去重，不重复推 state。
- 版本仍为 `1.1.2`：分支 `update/denpara-1.1.2`、tag `v1.1.2`、Release `Denpara 1.1.2`。按用户要求，GitHub 上初版 1.1.2 的 Release/tag/分支与本地旧包已删除并由本次修复包替换；旧 `v1.1.1/v1.1.0/v1.0.2` 与旧分支 `update/denpara-1.1.0`、`update/denpara-1.1.1` 全部保留；`main` 保持原样。
- `package.json` / `package-lock.json` 版本 `1.1.2`；旧 `Denpara 1.1.1.zip` 保留作本地历史留档；`Denpara 1.1.2.zip` 已替换成修复后的新包。
- 测试：初版历史提速/排序测试 13 组 + jsdom 前端 6 组；历史进出补回/排序临时运行时测试 5 组通过；新增成员列表即时更新临时运行时测试 6 组通过（实时 leave 立刻移除并推送 state、重复 leave 幂等、实时 join 加入、timeout 移除、kick 按 toUser 移除、缺 id 按名字兜底）；`node --check` 通过。

### 进房历史加载提速与时间线排序修复

- `src/accounts.js _afterEnterRoom`：进房后**立即 `ensureSocket(client.room)`**，不再等下一轮 `roomJSON` 成功（DRRR 偶发 HTTP 520/超时时，之前会拖到十几秒后才连 Socket/加载完整历史）；`pollOnce` 末尾的 `ensureSocket` 保留作兜底（已连接则直接返回）。
- 历史门控 `_beginRoomHistoryGate` 兜底从 4s 缩短为 **2s**；正常网络下 WebSocket 连接/`rewind-done` 尽快完成门控，异常时最多 2s 先显示现有历史。
- `src/public/app.js`：收到 `room` SSE 时**立即加载并显示一次已持久化/基线历史**（`finishRoomHistoryLoad`），不再等 `history-done` 或超时占位（占位兜底 5.5s→4.5s）；`history-done` 到达时如果已提前加载/已有占位，则保留 `pendingTalks` 再完整重拉一次（已过期的旧 `/api/history` 响应由 `histSeq` 丢弃），确保包含 `self-join` 与完整 rewind 历史。
- 新增 `src/accounts.js` 排序/合并纯函数（已导出便于测试）：`isSyntheticChatLogEntry`、`sortChatLogSegments`、`mergeHistoryEntriesIntoChatLogs`、`normalizeChatLogHistoryOrder`。
  - `_loadRoomHistory` 不再把 rewind 旧消息直接追加到末尾；新载入历史条目用 `mergeHistoryEntriesIntoChatLogs` 按 `ts` 合并插入到当前进房 `self-join` 标记之前的普通消息段；多个 rewind 分片陆续到达也保持有序；不跨越 `self-join`/`room-switch` 结构分隔，不影响标记后的新实时消息。
  - `rewind-done` 若历史门控已由 2s 超时兜底完成，迟到的 rewind 在合并且有新条目后**发送 `history` SSE 事件**让面板立刻重拉显示（之前只记日志不刷新，用户看不到迟到历史）；前端 `history` 监听沿用重载并保留 pending 实时消息。
  - `_loadRoomLogs` 加载旧版已乱序 `/data` 聊天记录（内存整理，不改内容）：每段按时间排序；旧版“超时后迟到的历史被追加在 `self-join` 后”的条目（早于本次进房标记 60s 以上）移回标记之前，60s 容差避免误移正常实时消息。
- 测试：临时 `test_history.js` 13 组通过（排序/迟到合并/多分片/多标记/旧日志迁移/立即 socket/门控超时后迟到 rewind）；jsdom `ui_history_test.js` 6 组通过（room 立即显示基线、并发旧请求丢弃、history-done 重拉、迟到 history 刷新、实时消息 pending 不丢不重、无 JS 异常）。

### macOS 适配补全

- 远端 `main` 原有 macOS 适配（4 个 `启动器/*-macOS.command`、`README.md` 的 macOS 说明）；1.1.1 分支基于 main 已继承，但本地 Windows 目录缺少这些文件。1.1.2 本地补齐 `启动客户端-macOS.command`、`启动守护-macOS.command`、`启动客户端-后台-macOS.command`、`停止客户端-后台-macOS.command`；与 main 对齐 `watchdog.js`（用 `path.join(ROOT,'index.js')` 启动）、`首次使用说明.txt`（含 macOS 双击/右键打开说明）、`docs/文件结构.md`（保留 macOS 启动器说明并补充 dev 文档/updater/macOS 使用说明）。
- 保留并上传本地改进版 Windows 启动器（启动客户端/守护 bat 的“面板已在运行不重复启动”检查），新版本同时包含 Windows 与 macOS 启动器。

## 1.1.1（2026-12-22，已被 1.1.2 取代）

- 注：GitHub 上的 `v1.1.1` Release/tag 与 `update/denpara-1.1.1` 分支仍保留作历史版本（用户要求不删除）；后续可更新版本为 `update/denpara-1.1.2`（1.1.2）。以下保留 1.1.1 的功能记录。
- GitHub Release：`Denpara 1.1.1` / tag `v1.1.1`；更新分支 `update/denpara-1.1.1`（基于原始 `main` 提交 `2dabafa` 干净创建）；`main` 保持原样，不创建合并 PR。
- 本地 `package.json` / `package-lock.json` 版本更新为 `1.1.1`；本地 1.1.0 带在线更新功能的客户端可检查到该更高版本分支并完成自更新（更新完读取到 1.1.1）。
- 本地发布包 `Denpara 1.1.1.zip`（脱敏）；Release 附件平台名称 `Denpara.1.1.1.zip`。

### 在线检查更新 / 下载安装 / 敏感信息保留 / 自动重启

- 新增 `src/updater.js`：GitHub 分支版本检查（只接受严格高于当前版本的 SemVer，最高版本胜出；同版本 `update/denpara-1.1.0`、`main` 1.0.0 等忽略）、纯 JS ZIP 安全解压、版本/文件/`node --check` 校验。
- 旧版本敏感信息复制到新版本并逐文件 SHA-256 校验：根 `config*.json`/`.env*`、整个 `data/`（会话、聊天记录、记忆、预设、字体、日志等，排除 `data/updates/`）、`src/personal.js`、`src/public/personal.js`、配置引用的目录内 custom provider 模块。
- 程序文件先备份到 `data/updates/backup-*` 再替换；新版本默认 data 只补缺失；记录写入 `data/updates/last-update.json`（仅版本/分支/提交/哈希/数量，不含密钥）。
- `src/server.js`：新增 `GET /api/update/status`、`POST /api/update/check`、`POST /api/update/install`，成功后由独立辅助进程等旧进程退出/端口释放再原目录重启；失败回滚/旧版本恢复。
- `src/public/app.js` / `style.css`：配置抽屉底部新增「检查更新」模块、检查按钮、下载安装确认、进度/错误提示和重启后自动刷新。
- `index.js`：启动横幅版本改为读取 `package.json`（不再写死 v2.0）。
- 测试：临时目录模拟 GitHub 的单元测试 + jsdom UI 测试 + 真实 `index.js` 自动重启端到端测试通过。详见工作区内部 HANDOFF §20。

### 房主修改房名/简介后即时同步

- `src/drrr.js`：`updateRoom()` 每项成功后立即更新 `this.room` 并回调 `onRoomMetaChanged(patch)`；多项只在项间等待，最后一项后立即返回。
- `src/accounts.js`：`AccountRuntime._applyRoomMetaPatch` / `_roomMetaPatchFromTalk` / `pollOnce` 版本号防旧快照覆盖；`AccountManager.applyRoomMetaChange` 立即同步同一房间的其他本地账号、`pushState()` 与 `accountsChanged()`。
- `processTalk` 识别 `new-description` / `room-profile` 事件并即时应用；正常轮询仍接受外部权威状态。测试 14 组 + 临时游客探针通过。详见 HANDOFF §21。

### 开发文档包

- 新增项目内 `AGENTS.md`（入口指针）与 `docs/dev/`：全局规则、任务路由、11 张功能接口卡、使用方法、测试、发布清单、更新记录、符号索引和刷新工具。
- 工作区同步一份独立文档包，额外含 `LOCAL-WORKSPACE.md`（本机路径/运行中服务/内部发布说明位置），不进入项目。
- 未改运行时行为，仅文档/索引；仓库内文档包随 1.1.1 分支发布（不含工作区本机说明）。

## 1.1.0（2026-12-22 已发布）

- GitHub Release：`Denpara 1.1.0` / tag `v1.1.0`；分支 `update/denpara-1.1.0` commit `b3c52d9`（基于原始 `main` 提交 `2dabafa` 干净创建）；`main` 保持原样。
- 发布附件：`Denpara.1.1.0.zip`（本地发布包 `Denpara 1.1.0.zip`，2,021,085 字节，脱敏，60 文件）；详细发布摘要保存在维护者工作区，不随仓库分发。

### 主要功能

- **DRRR 原生命令与系统消息**：`/roll`、`/me`、`/mc`、`/milkcookies`、`/share`、`/leave`、`/skip`、`/start`、`/stop`、`/next`、`/add`、`/shuffle` 等统一处理；服务器纯文本作为指令反馈、不误重发；无效/不可执行命令不写记录；`/leave` 主动离房后不自动回房；进出/被踢/封禁/解封/`/roll` 等系统行用户名可点击看/复制 Tripcode（新事件保留目标用户信息，旧记录兜底补全）。
- **每账号提示音与全局提示音流**：头像右键独立开关 `accounts[].soundEffects`（默认 true）；全局 `client.soundEffects` 总开关；`GET /api/sound-stream` SSE 推送所有已开启账号的消息/动作/音乐/成员进出并去重（自己发送也响，历史不响）。成员在场状态机按「房间+成员」去重，修复服务器事件与延迟列表差分重复显示进出。
- **同步听 / npbar**：缺时长先探测元数据，已结束不提示/不自动播；空闲或同账号当前房间换新歌直接跟播；正在听别房且新歌未结束才询问切换（按账号+歌记忆选择）；「切换」固定播放选中歌曲不自动回切；npbar 显示当前房间歌名 + 独立「切换播放」按钮；主按钮只暂停/恢复当前音轨。
- **其他既有基线**：多账号 bot/chat、在线/半静默/全静默/下线、AI 多模型多 Provider、人设/触发/预设、主人/客人/白名单/封禁、URL 附件、@ 提及候选、↑ 输入历史、聊天记录按房间保存与导出、AI 预设、同步听音量记忆、主题/字体等（见 `README.md`）。

## 1.0.0 / 1.0.2（历史基线）

- `1.0.0` 为仓库初始导入版本（`main` 保持的原版基线，`package.json` 版本 1.0.0）。
- `1.0.2` 为 Android APK Release（2026-12-21），仓库不收录 APK，附件在 GitHub Releases；手机版不保活。
- 旧 `drrr客户端` 与 `drrr-bot` 为早期/个人版来源，后续正式版功能均以本地正式版目录为准（目录已按版本改名，当前为 `Denpara-1.1.2`）；详细历史见工作区 HANDOFF 文档。
