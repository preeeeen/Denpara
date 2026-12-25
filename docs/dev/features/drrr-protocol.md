# 功能卡：DRRR 协议、实时连接与原生命令

## 文件与职责
- `src/drrr.js`：`DrrrClient`（HTTP/登录/进房/大厅/发言/管理/房间设置/会话持久化）、`DrrrError`、`normalizeDevice`、`DEVICE_UAS`。内置 IPv4 优先（`dns.setDefaultResultOrder('ipv4first')`）。
- `src/conn.js`：`DrrrSocket`（Socket.IO v4 协议封装：优先 WebSocket，失败后 polling；`new-talk`、`rewind`、`rewind-done`、`leave/room-not-exist/version-update` 控制事件；心跳/重连/超时）。
- `src/pow.js`：`solvePoWAsync`/`runPowJob`/`buildAnswer`（SHA-256 PoW，PoW 队列/优先级）。
- `src/talk.js`：`normalizeTalk`、`buildDisplayMessage`、`localizeEventText`、`parseDrrrCommand`、`normalizeAttachmentUrl`、`isImageUrl`、`mentionIds`（`findMentionIds`）等纯函数。

## `DrrrClient` 关键入口
- 构造 `{name,tripcode,icon,language,device,log,sessionPath,onRoomMetaChanged?}`；字段 `profile`、`room`（最近轮询房间对象）、`sessionValid`、`jar`（CookieJar）、`sessionPath`、`_selfEchoes`。
- 会话：`login(opts)`/`_loginRound`（PoW→POST 表单→cookie `drrr-session-1`→lounge 验证 profile）；`ensureSession()`；`saveSession(force)`/`restoreSession()`（`data/accounts/<id>/session.json`，身份字段 `name/tripcodeHash/icon/device/language` 匹配才恢复；60s 节流且 cookie 变化强制保存）；`_sessionIdentity`。登录 POST 返回 4xx/5xx 或 JSON `error`（例如 HTTP 406「您的 Tripcode 太简单了。」）时立即抛 `LOGIN_REJECTED` 并在消息/日志保留服务端原因，不再用首页匿名 Cookie 去请求 lounge 后误报 `lounge HTTP 401`；登录成功还要求服务端轮换 `drrr-session-1`，未轮换则抛 `NO_SESSION`。
- 房间：`loungeJSON(flush,opts)`、`getLoungeChallenge()`、`joinRoom(roomId,opts)`、`createRoom({name,description,limit,language,music})`、`leaveRoom()`、`roomJSON(flush,{keepRoomOnHtml,timeoutMs})`（GET `/room?api=json`，返回 JSON 含 `profile/room`；非 JSON 抛 `ROOM_HTML`，`keepRoomOnHtml` 保留 `this.room`；非 200 抛 `ROOM_HTTP` 并带 `err.status`）、`_roomJSONRetry(flush,{keepRoomOnHtml,timeoutMs,retryDelaysMs})`（网络异常/`ROOM_HTML`/429/5xx 含 Cloudflare 520 按 1.5s/3s/5s 有限退避重试，401/403/404 等快速失败；`_isTransientRoomError`、`isTransientHttpStatus`、`ROOM_TRANSIENT_RETRY_DELAYS_MS`、`_sleep`）、`updateRoom({name,description,limit,djMode,knockLimit,historyMarker})`（房主预检走 `_roomJSONRetry`；POST 5xx/网络异常先 `_roomUpdateApplied` 回读，已生效则成功不重发，未生效才重试；见 `room-metadata-sync.md`）。
- 管理：`handover(nameOrId)`（成功后调用 `_applyLocalHostAfterHandover` 立即把本地 `room.host` 指向新房主并触发 `onRoomMetaChanged({host})`，目标资料优先取 `room.users`，缺失时回读一次，仍无则用 32 位 ID 占位，不等下一轮轮询）、`kick/ban/unbanUser`、`_mod(action,nameOrId,{retries=3})`、`_modVerifyApplied(action,targetId)`、`findUser(name,flush)`（走 `_roomJSONRetry`）；`_postRoom(params,{retries,verifyApplied,transientAttempt})`（通用 POST：限速纯数字/429/503 等待重试；message 网络异常先 `_sentAlready` 防复读；仅显式传 `verifyApplied` 的管理动作在网络异常/5xx/503 时先回读核验，已生效返回 `{ok:true,confirmed:true,alreadyApplied:true}` 不重复 POST，未生效才按 1.5s/3s/5s 重试；耗尽仍抛 `ROOM_POST_HTTP`/原错误）。
- 发言：`sendMessage(text,{to,quiet,url,mention,reliable,verifyTimeoutMs,maxAttempts})`：普通走 `_postRoom`；`reliable` 走 `_sendMessageReliable`（`X-Request-ID` 幂等、`X-Retry-Count`、429/503/纯数字/限速文案退避、网络异常/无回显重发、208 去重、401/403 失效、`redirect!=='room'` 抛 `SEND_DROPPED`、`_waitForSent` 等房间回显确认 `confirmed/alreadySent`；普通发言 2xx 但返回非空纯文本或 JSON `error` 视为服务器拒绝（如带附件空正文 `Message is empty!`），先短暂确认回显，未上墙抛 `SEND_REJECTED` 而不是无限重发/假提交）；`noteSelfEcho(talk)`、`_sentCount`、`_nativeEchoMatches`、`_selfEchoes`。
- 其他：`playMusic`（点歌 POST 音乐字段，限速处理）。

## `DrrrSocket`（`src/conn.js`）
- 构造 `{client,debugPackets,log,sendConfig=false,onTalk,onRewind,onControl}`；`start(roomId,newestTime)`、`stop()`、`updateLastTime(t)`、`running/connected/stats`；内部优先 WebSocket `wss://drrr.com/conn/?EIO=4&transport=websocket&version=4.1`，轮询回退；`_dispatch` 处理 `new-talk`→`onTalk(data)`、`rewind`（数组 / `{talks}` / `{rewind}` 三种包形）→每项 `updateLastTime` 后 `onRewind(list)`、`rewind-done`→`onControl('rewind-done',data)`、`leave/room-not-exist/not-in-any-room/reload/version-update`；收到带 ack id 事件立即回复 `43<id>[]`。
- 心跳看门狗超时由 `pingInterval+pingTimeout+5s` 判断并重连；`version-update` 设置 `socketBlocked` 停连并提示更新客户端；`handleSocketControl` 在 `accounts.js` 处理这些控制事件。

## Talk 规范化 / 原生命令
- `normalizeTalk(t,myId)` 输出统一 shape：`id,type,message,rawMessage,content,systemMe,url,music,playlist,from{id,name,icon,tripcode,device},to,toName,toUser,secret,loudness,device,tripcode,time(ms),rawTime(sec),intervals,self`；`/me` 正文取 `content`；`type` 覆盖 message/me/music/join/leave/timeout/new-host/new-description/roll/kick/ban/unban 等；`buildDisplayMessage/localizeEventText` 生成中文系统文案；`descriptionFromTalk` 读 `t.description/t.room.description/t.profile.description`。
- `parseDrrrCommand(raw)` 识别 `/`、全角 `／`、顿号 `、` 前缀的服务器原生命令：`me/mc/milkcookies/roll/leave/share/skip/start/stop/clear/next/add/shuffle` 等；私聊、带附件 URL、本客户端中文指令（`/点播`、`/房名`、`/开启模型` 等）不走原生命令。
- 原生命令发送/回显：`AIBrain._sendNativeCommand`、`claimNativeEcho`、`_acceptOwnNativeEcho`、`_pendingNative`；`/roll` 真实回显 `type:'roll'`（`to` 是目标用户不是私聊），`/me`/`/mc` 是 `type:'me'` 的 `content`，`/share` 是 `type:'music'`，`/leave` 走 `accounts.nativeLeave()` 后 `_suppressAutoJoin`（手动进房/切回在线/重登后恢复自动回房）。
- 附件/提及：`normalizeAttachmentUrl`、`extractImageUrl`、`isImageUrl`、`findMentionIds(text,users)`（前边界非字母数字下划线，后边界空白/标点/结尾，避免 `@Ann` 命中 `@Anna`）；`sendMessage` 把 mention 写成表单 `mention=id1,id2`。

## 不变量 / 修改建议 / 坑
- 不加 npm 依赖；`DrrrClient._fetch` 处理 Cookie、UA、超时、重定向、错误包装；改请求头/体需同时检查登录、进房、发言、updateRoom、点歌路径。首页 GET 会先发匿名 `drrr-session-1`，所以登录后不能只用 `jar.hasSession()` 判断成功；必须先检查登录 POST 的状态码/JSON `error`，并确认 Cookie 已轮换。
- PoW 是 CPU 密集任务，所有并发请求走 `runPowJob`/`solvePoWAsync` 队列；不要绕过优先级/抢占逻辑。`dns.setDefaultResultOrder('ipv4first')` 防止 IPv6 假卡死，保留。
- 发言幂等与回显确认细节在 `_sendMessageReliable/_waitForSent/_sentCount`；任何发送优化都要保留不重复发言/重试/208 去重/已接受未回显的返回语义（`confirmed`/`accepted`/`alreadySent`/`attempts`）。普通发言成功时 DRRR 返回 2xx 空响应；非空纯文本/JSON `error`（如 `Message is empty!`、目标不存在）是拒绝文案，不能被当成成功反复重发（会只在本地留下乐观气泡）。手动 `/api/send` 走 reliable；AI/音乐普通发送仍走 `_postRoom`。
- 房间事件：`roomJSON` 拿到 `data.room` 后 `this.room` 被替换；`processTalk` 的 `room-profile/new-description` 由 accounts 处理；历史 `HISTORY_SKIP_TYPES` 在 accounts.js。`rewind` 兼容三种包形，不要回退旧只认 `data.talks`。
- 真实 DRRR 有限流/Cloudflare 520/手机图标 UA 规则；测试不要用真实账号高频发包，可 stub `_fetch`/`_text` 或一次性临时游客探针（见 `how-to/testing.md`）。
- 验证：`node --check src/drrr.js src/conn.js src/pow.js src/talk.js`；纯函数直接单测；发送/房间更新用 stub `_fetch/_text/roomJSON/ensureSession` 的离线单测。
