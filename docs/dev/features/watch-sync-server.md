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
| HTTP 路由总入口 | `WatchSyncServer._handle`，内部再分到 `_handleCreate`、`_handleDrrrEnter`、`_handleDrrrPeek`、`_handleJoin`、`_handleLeave`、`_handleHeartbeat`、`_handleChat`、`_handleState`、`_handleStream` |
| 房间/成员/角色 | `_getRoom`、`_newMember`、`_transferHost`、`_removeMember`、`_broadcastState`、`_broadcastMembers`、`_sendRole`、`_clearRoomVideo`、`_markDirty`、`_broadcast` |
| 公开数据与身份 | `deriveDrrrRoomId`、`normalizeBasePath`、`tokenMatches`、`sanitizeVideo`、`publicState`、`publicMember` |
| 访问限制 | `_rateAllow`、`_sweepRateBuckets`、`_sendRateLimited`、`_totalMembers`、`_newRoomId`、`normalizeBasePath`、`tokenMatches` |
| 传输与解析工具 | `readBody`、`readJsonBody`、`sendJson`、`sendSseHead`、`sseSend`、`safeJsonStringify`、`makeRoomId`、`makeMemberId`、`makeSecret` |

## 当前关键行为

- **房间**：DRRR 绑定房由 `POST /api/watch/drrr/enter` 按真实房间 ID 派生稳定的 `dr_<24hex>`；手动建房 `w_<8hex>` 仅为兼容保留。同房间所有客户端得到同一个同步房。第一个进入者成为一起看房主，与 DRRR 聊天室房主无关；房主可在成员列表转交。
- **身份**：成员有 `memberId` 与成员密钥 `memberKey`，房主另有可轮换的 `hostToken`。密钥只发给对应成员；`publicState/publicMember` 和聊天/成员广播不得带出成员密钥或房主令牌。重连凭 `memberKey` 找回身份，转交后旧房主令牌失效。
- **控制**：`POST /api/watch/rooms/:roomId/state` 默认 `controlPolicy:'host'` 时只有房主（或 `everyone` 策略下的成员）可提交视频/暂停/进度/速率/标题/策略/转交；`playlist` 与 `autoNext` 始终仅房主可提交（有效 `hostToken`），`everyone` 策略下非房主提交返回 403「只有房主可以管理播放列表和自动连播」且不修改任何字段。其他观看者只在自己浏览器本地操作。服务端校验后递增 `version` 并广播权威状态。
- **播放列表与自动连播**：房间状态含 `playlist`（最多 `MAX_PLAYLIST` 项，逐项经 `sanitizeVideo` 规范化、丢弃无效项）、`autoNext`（boolean，默认 false）与 `ended`（boolean，默认 false，表示房主自然播完的终态）。`ended:true` 且未同时提交新 `video` 时强制执行 `ended:true/paused:true/position:0`（覆盖 `paused:false`）并递增 `version` 广播；任何新 `video`、非终态的 `paused/position/rate` 修改或 `ended:false` 都把 `ended` 清为 false，仅改 `playlist/autoNext/title` 不动 `ended`。旧客户端不传时保持默认 false。
- **视频字段规范化**：`sanitizeVideo` 对 `kind:'bilibili'` 保留 `kind/bvid/cid/title/duration` 并新增 `page`（正整数，缺省 1）与仅由 `bvid`+`page` 推导的展示地址 `url`（`https://www.bilibili.com/video/<bvid>`，`page>1` 时追加 `?p=<page>`），忽略客户端任意 `url`；`kind:'url'` 保留原 `url` 并补 `duration`（缺失为 0）。对 `room.video` 与 `room.playlist` 均生效。
- **清理**：无人/最后成员离开时 `_clearRoomVideo` 清空 `video/playlist/autoNext/ended` 并重置 `paused:true/position:0/rate:1`、递增 `version`；即使 `video` 为空但仍有 `playlist/autoNext/ended` 也会清理。
- **SSE**：`GET /api/watch/rooms/:roomId/stream?memberId=&key=` 首帧 `state`，随后按需发送 `role`、`members`、`chat-log`、`state`、`chat`、`tick`；连接本身刷新在线，另有心跳/离线超时。最后一人离开或超时回收后清空视频并重置权威状态。
- **部署防护**：`--base-path` 隐藏无前缀路由；`--token` 使所有非 OPTIONS 请求（含健康检查/时间/peek/SSE）都要 `X-Watch-Access`；内置按 IP 限流、房间/成员/SSE 配额、请求超时和聊天冷却。参数、默认值与部署建议见[详细参考的「运行同步服务」「同步协议」](watch-together-reference.md)。

## 改动时的注意点

- 改路由、字段或 SSE 事件名要同步检查桥接[watch-bridge.md](watch-bridge.md)、前端[watch-frontend.md](watch-frontend.md)、[server-api.md](server-api.md) 和详细参考中的协议表；不要只改一端。
- 新字段先想清楚是否敏感、是否进快照、重启/重连后是否兼容旧客户端；`video` 只接受安全协议/合法 B 站标识，不能透传任意 URL 协议。
- `src/watch-sync-server.js` 可单独 `node --check` 与 `require`；测试全用临时端口和假房间，不连真实服务、不读真实令牌。

