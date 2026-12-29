# 功能卡：一起看同步服务（`src/watch-sync-server.js`）

> 所属：[一起看视频导航](watch-together.md)。完整协议表、限流细节和回归记录见[详细参考](watch-together-reference.md)。

## 定位与边界

- `src/watch-sync-server.js` 是**独立进程、零第三方依赖**的同步服务，核心类 `WatchSyncServer`；只维护房间元数据：标题、视频描述、暂停/位置/速率、房主与成员、控制策略、最近聊天和在线连接。
- **不做**：不中转视频流、不代下媒体、不保存 B 站 Cookie、不读写 DRRR 账号或 `config.json`、不渲染页面。浏览器通常不直接连它，而是由各客户端面板的 [`WatchBridge`](watch-bridge.md) 转发。
- 房间与成员主要在内存中；`--persist` 只保存可选快照。服务不可用只影响一起看，不影响 Denpara 其它功能。

## 代码地图

| 关注点 | 入口符号 / 位置 |
|---|---|
| 进程与生命周期 | `createWatchSyncServer`、`WatchSyncServer.constructor/start/stop/url/status`、`_sweep`、`_saveSnapshot`、`_loadSnapshot` |
| 命令行 | `parseCli`、`cliHelp`、`runCli`（直接运行 `node src/watch-sync-server.js --help` 可看参数） |
| HTTP 路由总入口 | `WatchSyncServer._handle`，内部再分到 `_handleCreate`、`_handleDrrrEnter`、`_handleDrrrPeek`、`_handleJoin`、`_handleLeave`、`_handleHeartbeat`、`_handleKick`、`_handleChat`、`_handleState`、`_handlePlaylistAppend`、`_handleStream` |
| 房间/成员/角色 | `_getRoom`、`_newMember`、`_transferHost`、`_removeMember`、`_broadcastState`、`_broadcastMembers`、`_sendRole`、`_clearRoomVideo`、`_markDirty`、`_broadcast` |
| 等待开播 / Ready 屏障 | `_onlineCount`、`_allOnlineReady`、`_cancelWaiting`、`_beginWaiting`、`_armWaitStart`、`_releaseWaitStart`、`_handleWaitTimeout`、`_maybeArmWaiting`、`_setMemberReady`、`_handleReady`、`_clearWaitTimer`、`_clearStartTimer` |
| 公开数据与身份 | `deriveDrrrRoomId`、`normalizeBasePath`、`tokenMatches`、`sanitizeVideo`、`sanitizePlaylist`、`samePlaylistVideo`、`publicState`、`publicMember` |
| 访问限制 | `_rateAllow`、`_sweepRateBuckets`、`_sendRateLimited`、`_totalMembers`、`_newRoomId`、`normalizeBasePath`、`tokenMatches` |
| 传输与解析工具 | `readBody`、`readJsonBody`、`sendJson`、`sendSseHead`、`sseSend`、`safeJsonStringify`、`makeRoomId`、`makeMemberId`、`makeSecret` |

## 当前关键行为

- **房间**：DRRR 绑定房由 `POST /api/watch/drrr/enter` 按真实房间 ID 派生稳定的 `dr_<24hex>`；手动建房 `w_<8hex>` 仅为兼容保留。同房间所有客户端得到同一个同步房。第一个进入者成为一起看房主，与 DRRR 聊天室房主无关；房主可在成员列表转交。
- **身份**：成员有 `memberId` 与成员密钥 `memberKey`，房主另有可轮换的 `hostToken`。密钥只发给对应成员；`publicState/publicMember` 和聊天/成员广播不得带出成员密钥或房主令牌。重连凭 `memberKey` 找回身份，转交后旧房主令牌失效。
- **控制**：`POST /api/watch/rooms/:roomId/state` 默认 `controlPolicy:'host'` 时只有房主（或 `everyone` 策略下的成员）可提交视频/暂停/进度/速率/标题/策略/转交；`playlist`、`autoNext` 与 `allowViewerPlaylistAdd` 始终仅房主可提交（有效 `hostToken`）。`everyone` 策略下非房主提交 `playlist`/`autoNext` 返回 403「只有房主可以管理播放列表和自动连播」，提交 `allowViewerPlaylistAdd` 返回 403「只有房主可以设置是否允许观众添加视频到播放列表」，均在修改任何字段前拒绝。`allowViewerPlaylistAdd` 默认 false，随快照保存/恢复与公开状态广播。`transferHostTo` 始终要求有效当前 `hostToken`：`everyone` 策略下非房主提交也返回 403「只有房主可以转让房主」，绝不静默返回成功；目标须存在、不是现房主且 `online` 有 SSE 连接，否则返回明确 400。转交成功才轮换 `hostToken` 并通过各端认证 SSE 的 `role` 事件单播给新房主；旧令牌随即失效，新房主接管 `allowViewerPlaylistAdd` 控制权。其他观看者只在自己浏览器本地操作。服务端校验后递增 `version` 并广播权威状态。
- **时间线不变量**：`_handleState` 仅在请求触及播放时间线字段（`video/paused/position/rate/ended`）时采用提交的新位置；仅元数据变更（`title/playlist/autoNext/controlPolicy/transferHostTo`）时，若房间正在播放会先把 `room.position` 推进到当前时刻再写 `serverTime = now` 并递增 `version`。否则 `serverTime` 重置而 `position` 不动会让客户端按新版本硬对齐时回跳到很久以前。
- **播放列表与自动连播**：房间状态含 `playlist`（最多 `MAX_PLAYLIST` 项，逐项经 `sanitizeVideo` 规范化、丢弃无效项）、`autoNext`（boolean，默认 false）、`allowViewerPlaylistAdd`（boolean，默认 false）与 `ended`（boolean，默认 false，表示房主自然播完的终态）。`ended:true` 且未同时提交新 `video` 时强制执行 `ended:true/paused:true/position:0`（覆盖 `paused:false`）并递增 `version` 广播；任何新 `video`、非终态的 `paused/position/rate` 修改或 `ended:false` 都把 `ended` 清为 false，仅改 `playlist/autoNext/allowViewerPlaylistAdd/title` 不动 `ended`。旧客户端不传时保持默认 false。**部署要求**：客户端兼容层只在状态缺 `autoNext` 时让房主端用本机偏好兜底自动连播、观众仍按关闭；要让自动连播开关与 `ended` 终态全房同步，必须部署包含 `autoNext`/`ended` 字段的当前 `src/watch-sync-server.js`，并在更新后重启客户端、`Ctrl+F5`。
- **允许观众追加视频到播放列表（2026-12-27）**：新增 `POST /api/watch/rooms/:roomId/playlist`（`_handlePlaylistAppend`），body `{memberId,key,video}`，只接受单项 `video`、不接收完整列表或顺序。有效成员凭 `memberId+key` 鉴权：房主始终可调用；非房主仅在 `allowViewerPlaylistAdd:true` 时允许，否则 403「房主未允许观众添加视频到播放列表」，无效成员/密钥 404/403。服务端校验 `sanitizeVideo`（无效 400）、`MAX_PLAYLIST` 上限（409）与重复项（409；B 站同 `bvid+page` 且 cid 不冲突、直链同规范化 URL），通过后**把该项追加到当前 `room.playlist` 末尾**；既有项与顺序保持不变。追加成功递增 `version` 并广播 `state`；若房间正在播放，先把 `position` 推进到当前时刻再重置 `serverTime`，不修改播放/暂停/等待/`ended`。单进程内检查与 push 同步执行，并发追加不会丢项，顺序按服务端处理顺序排列；观众仍不能通过 `/state` 提交 `playlist`/`autoNext` 进行排序、删除或替换。**部署要求**：必须部署含该接口与字段的当前同步服务并重启；旧服务没有字段/接口时前端隐藏开关并只保留房主原添加路径（房主收到 404「未知接口」时回退 `/state` 全量 `playlist` 添加）。
- **peek 只读查询**：`_handleDrrrPeek` 在保留 `ok/roomId/exists/hasVideo/title/online` 的基础上新增 `paused`、`ended`、`playing`；`playing = hasVideo && !paused && !ended`（房间不存在时 `paused/ended/playing` 均为 false）。它不创建房间、不加成员、不改 `online`；`online` 是保持该一起看房间 SSE 连接的成员数，不是 DRRR 房间在线人数。旧客户端忽略新增字段；新前端的 `peekResultPlaying` 在旧服务没有 `playing` 时回退 `hasVideo`。**部署要求**：跨房间“暂停/结束不亮”依赖共享同步服务部署含 `ended` 与 `playing` 的当前版本；旧服务没有 `ended`，前端只能退回旧规则。
- **视频字段规范化**：`sanitizeVideo` 对 `kind:'bilibili'` 保留 `kind/bvid/cid/title/duration` 并新增 `page`（正整数，缺省 1）与仅由 `bvid`+`page` 推导的展示地址 `url`（`https://www.bilibili.com/video/<bvid>`，`page>1` 时追加 `?p=<page>`），忽略客户端任意 `url`；`kind:'url'` 保留原 `url` 并补 `duration`（缺失为 0）。对 `room.video` 与 `room.playlist` 均生效。
- **房主踢人（2026-12-29）**：`POST /api/watch/rooms/:roomId/kick`（`_handleKick`），body `{token,targetId}`（或 `X-Watch-Token` 头）。仅 `room.hostToken` 有效可调用；缺 `targetId` 400、目标不存在 404、踢房主/自己 400。通过后先向目标全部 SSE 连接单播 `event: kicked {memberId,by,roomId}`，再 `_removeMember` 移除成员并广播 `members`/`state`，返回 `{ok:true,kicked,targetId?/state}`（当前返回 `kicked` 字段为目标 id 与 `state`）。未认证 403「只有房主可以踢人」。被踢成员可重新走 `join`/`drrr/enter` 加入。
- **清理**：无人/最后成员离开时 `_clearRoomVideo` 清空 `video/playlist/autoNext/ended` 与 `waiting/playAt/waitForReady`（并清成员 ready）、把 `allowViewerPlaylistAdd` 复位 false、重置 `paused:true/position:0/rate:1`、递增 `version`；即使 `video` 为空但仍有 `playlist/autoNext/ended`、`allowViewerPlaylistAdd` 或等待字段也会清理。
- **SSE**：`GET /api/watch/rooms/:roomId/stream?memberId=&key=` 首帧 `state`，随后按需发送 `role`、`members`、`chat-log`、`state`、`chat`、`tick`；连接本身刷新在线，另有心跳/离线超时。最后一人离开或超时回收后清空视频并重置权威状态。
- **等待开播 / Ready 屏障（2026-12-26）**：房间新增设置 `waitForReady`（bool，默认 false，随快照保存）和瞬态 `waiting`/`playAt`/`waitStartedAt`/`waitDeadlineAt`；`publicState` 追加 `waitForReady`、`waiting`、`playAt`、`waitStartedAt`、`waitDeadlineAt`、`onlineCount`、`readyCount`，成员仍含 `ready`。可控成员通过 `/state` 提交 `{waitForReady:true}`；之后每次新 `video`（含自动连播/重播）提交都会清空 `ready` 并进入 `waiting`（`paused:true,position:0,playAt:0`），在线成员完成开头缓冲后 `POST /api/watch/rooms/:roomId/ready {memberId,key,ready?,waitStartedAt?}`（默认 `ready:true`；`false` 用于撤销；`waitStartedAt` 可选，旧等待轮次迟到上报返回 `stale:true` 不生效；错误/缺失密钥 403，不在等待中时 ready 被忽略并清理陈旧标记）。全员在线 ready、等待超时（构造参数 `waitReadyTimeoutMs`，默认 8000ms）或可控成员提交 `{forceStart:true}`/关闭 `waitForReady` 后，`_armWaitStart()` 设未来 `playAt`（正常 `startLeadMs` 默认 2000ms，强制 `forceStartLeadMs` 默认 800ms；已约定更早 playAt 时强制只提前不推迟），期间仍 `paused:true`；到点 `_releaseWaitStart()` 广播 `paused:false, playAt:0, position:0, serverTime:playAt`。`waitForReady`/`forceStart` 与播放控制同权限（房主或 `controlPolicy:'everyone'` 下的可控成员），不是 playlist 的 host-only。在线只按 SSE 连接计算；成员最后一条 SSE 关闭、离开、`_joinRoom` 复用身份、新等待开始时清 ready。等待/待开播期间收到显式 `paused/position/rate/ended`（例如旧客户端操作）会取消等待并照常应用；全员离线时超时只退出等待、不制造无人开播。`_clearRoomVideo`/`_transferHost`/空房清理会清 waiting/ready/playAt；快照保存时把 waiting/playAt 置 0 且成员 ready 置 false，加载旧/新快照均按默认 false/0 开始。**计时器在进程内**（`_waitTimers/_startTimers`，`stop()` 清理），多实例部署需保证同房请求与 SSE 粘滞到同一实例。
- **部署与兼容**：等待开播需要部署当前 `src/watch-sync-server.js`（含 `waiting/playAt/ready` 和 `/ready` 路由）；旧同步服务缺字段时新前端隐藏等待 UI、不发 ready、按原逻辑播放。旧前端/旧客户端不识别新字段、不上报 ready，服务端仍会在超时或可控成员强制开始后放行（未 ready 成员加载完成后按当前进度合流）；需要提前开始时新前端可点「立即开始」。
- **部署防护**：`--base-path` 隐藏无前缀路由；`--token` 使所有非 OPTIONS 请求（含健康检查/时间/peek/SSE）都要 `X-Watch-Access`；内置按 IP 限流、房间/成员/SSE 配额、请求超时和聊天冷却。参数、默认值与部署建议见[详细参考的「运行同步服务」「同步协议」](watch-together-reference.md)。

## 改动时的注意点

- 改路由、字段或 SSE 事件名要同步检查桥接[watch-bridge.md](watch-bridge.md)、前端[watch-frontend.md](watch-frontend.md)、[server-api.md](server-api.md) 和详细参考中的协议表；不要只改一端。
- 新字段先想清楚是否敏感、是否进快照、重启/重连后是否兼容旧客户端；`video` 只接受安全协议/合法 B 站标识，不能透传任意 URL 协议。
- `src/watch-sync-server.js` 可单独 `node --check` 与 `require`；测试全用临时端口和假房间，不连真实服务、不读真实令牌。