# 功能卡：一起看视频（`src/watch-sync-server.js` + `src/watch.js` + `src/public/watch-together.*`）

## 职责边界

- **同步服务** `src/watch-sync-server.js`（独立进程、零依赖、无面板业务）：只维护房间元数据（标题 / 视频描述 / 暂停状态 / 位置 / 速率 / 房主 / 在线成员 / 控制策略 / 简化聊天），经 JSON API + SSE 提供 `state/members/chat-log/chat/role/tick` 与 `/api/watch/time`。**不中转视频流、不保存 Cookie、不保存聊天记录历史（仅内存最近 60 条）**。可选 `--persist <file>` 原子落盘快照，默认放内存。支持两类房间：`dr_<24hex>`（由真实 DRRR 房间标识经 `deriveDrrrRoomId` SHA-256 派生，同一 DRRR 房间内所有人得到同一个一起看房间，回退/房间名不会参与派生）与 `w_<8hex>`（旧的手动创建房间，保留兼容）。
- **本地面板桥接** `src/watch.js`（`WatchBridge`，由 `PanelServer` 构造并持有 `this.watch`）：面板同源 `/api/watch/*` 入口，负责：
  - 本地 `/api/watch/state|config|connect`：读取/保存 `data/watch.json`（`{syncUrl,nickname,lastRoomId,enabled,accessToken,updatedAt}`），不写 `config.json`；`syncUrl` 默认 `http://127.0.0.1:8790`（支持带路径前缀，如 `http://host:port/<秘密前缀>`）；`enabled` 默认 `true`（一起看总开关，关闭后不自动加入房间）；`accessToken` 可选访问令牌（服务端启用 `--token` 时使用）；`nickname`/`lastRoomId` 仅保留旧配置兼容，界面不再使用。
  - **代码层锁定配置**：`src/watch.js` 顶部常量 `LOCKED_WATCH_SYNC_URL` 与 `LOCKED_WATCH_ACCESS_TOKEN`（当前分发版已填入默认同步服务地址与令牌；开发/分享版可留空，留空则回到面板配置流程）。填写 `LOCKED_WATCH_SYNC_URL` 后 `WatchBridge._initLockedConfig()` 进入锁定模式：地址与令牌只取自这两个常量（忽略 `data/watch.json` 里的旧 `syncUrl`/`accessToken`），`GET /api/watch/state|config` 返回 `config.locked:true`、`syncUrl:''`、`hasAccessToken`（不回显地址/令牌）；`POST /api/watch/connect|config` 仅允许改 `enabled`（以及兼容字段），传 `syncUrl`/`accessToken`/`clearAccessToken` 一律 403；保存 `watch.json` 时 `syncUrl`/`accessToken` 写为空串，锁定地址/令牌不落盘。测试可通过 `new WatchBridge({ lockedSync: { url, token } })` 注入假值覆盖常量（仅构造选项，不在面板/API 暴露）。未填写时保持旧行为：面板可配置地址与令牌，`state` 只返回 `hasAccessToken`，`POST /api/watch/connect` 传新 `accessToken` 替换、传 `clearAccessToken:true` 清除。转发同步服务请求时由 `WatchBridge` 在服务端附加 `X-Watch-Access` 头，地址与令牌不暴露给浏览器或第三方。注意：在线更新会覆盖程序文件 `src/watch.js`（与 `src/personal.js` 不同，不在 `copySensitiveInfo` 保留清单内），分发版每次发新版时需确保新版 `src/watch.js` 同样填好这两个常量，或另行把锁定值改回/扩展到保留文件。
  - 反向转发其余 `/api/watch/*`（房间、SSE `stream`、`health`、`time`、`drrr/enter`、`drrr/peek` 等）到 `syncUrl` 指向的同步服务，浏览器只访问同源，避免跨域与混用主题/账号状态；SSE 直接管道透传。
  - 本机媒体代理 `GET/HEAD /api/watch/proxy?url=...&referer=...`：带 UA/Referer/`Range` 拉取 mp4 / HLS / B 站 CDN 流；`http/https` 白名单 + 禁止 URL 内嵌账密 + DNS 解析后拒绝回环/内网/保留/CGNAT/链路本地/组播地址（重定向 ≤4 次且逐跳重校验）；`watchAllowLoopbackProxy:true` 仅测试/特殊部署可用。
  - B 站解析 `POST /api/watch/resolve {url|bvid,cid?}`：接受 B 站链接 / BV 号 / `b23.tv`、`bili2233.cn` 短链（用注入的 `fetchImpl` 展开）；调 `web-interface/view` + `player/playurl (fnval=16)` 解析 DASH video/audio 清晰度列表（`durl` 单文件兜底）；直链原样返回 `{kind:'url'}`。返回播放地址给本机 `<video>/<audio>`，由各客户端自行经 `/api/watch/proxy` 拉流，**不携带/不上传 Cookie**。
- **前端独立模块** `src/public/watch-together.js` + `src/public/watch-together.css`：自行注入 `#watchMask` **悬浮媒体框**（`.wt-float`，固定定位、无全屏遮罩、不阻断聊天输入与账号切换，可拖动标题栏 `#wtDragHandle` 并记忆位置到 `localStorage['denpara.watch.float.pos']`；右下角 `#wtResizeHandle` 可拖动**等比例缩放**视频窗口，宽度持久化到 `localStorage['denpara.watch.float.size']`，范围 240–1200px 且不超出视口），只绑定左侧 `#btnWatch`，不修改 `app.js` 主体。入口按钮位于左下角账号栏「🎨 皮肤·字体」上方（`📺`），点击打开；`#watch=1`（或旧 `#watch=<房间号>`）链接自动打开。打开后按**真实 DRRR 房间 ID**自动加入 `dr_` 同步房间，同房间成员无需手动建房/输入房间号；**房间锁**（见下）保证切账号/切房间不自动打断正在观看的视频。标题栏取消文字标题、高度收窄，只留拖动标记与关闭按钮 `#wtCloseX`；「关闭一起看 / 开启一起看」开关 `#wtToggle`（持久化到 `data/watch.json.enabled`）位于房间栏最后（无房间/关闭状态时移到设置区右上）：关闭总开关立即退出当前同步房间、清除房间锁、停止自动绑定并显示关闭提示，开启后重新测试同步服务并自动进入当前 DRRR 房间。界面不提供昵称输入框，成员昵称始终取当前 DRRR 房间角色名（`S.state.profile.name`，缺失时从 `room.users` 按 `profile.id` 取，仍无则「观众」）。已移除手动入口链接/邀请文本按钮与成员/聊天侧栏；换片区改为播放控制行最前的「点播」按钮 `#wtPickToggle`（默认收起，点击向下展开链接输入栏 `#wtPickBox`，再次点击点播即可收起；`#wtSourceInput` 与「播放此链接」`#wtLoadSource` 同行，无标题行/收起按钮；`#wtReloadBili`/`#wtQuality`/`#wtSourceHint` 保留）；「同步」按钮 `#wtResync` 位于播放按钮 `#wtPlayBtn` 前面，播放按钮只显示 `▶`/`⏸` 三角；静音按钮与音量滑块包在 `.wt-vol-group` 中保持同一行；所有按钮整体缩小。样式使用面板主题 CSS 变量，适配各皮肤与窄屏。
- **接线**：`src/server.js` 构造 `WatchBridge`；`_route` 在 `/favicon.ico` 之后、其他 `/api/*` 之前把 `/api/watch*` 交给 `this.watch.handle(req,res,url)`；静态资源继续由 `_static` 提供。`index.html` 增加 `watch-together.css` 链接、`#btnWatch` 按钮和 `watch-together.js` 尾巴脚本（移除这三处 + 三个新文件即可整块去掉功能）。`lanshare` 访客白名单已加入一起看所需 `/api/watch/*`（`state/config/health/time/proxy/resolve/drrr/*`、房间 `rooms/:id` 与 SSE `stream` 等；`connect/config` 仅允许 `{enabled}`），并在脱敏时保留 `/api/watch/state` 的公开 `config` 白名单字段和 `hostToken`，手机分享面板的一起看窗口与电脑端一致。

## 房间锁与账号/房间切换（参考点歌房间锁）

- 锁定目标存 `localStorage['drrr-watch-room-lock']`：`{drrrRoomId, drrrRoomName, memberName, lockedAt}`，以**真实 DRRR 房间 ID**为身份，房间名仅用于展示。首次打开且无锁定时锁到当前查看账号所在房间；关闭弹层或关闭「一起看」总开关时清除锁定。
- 前端 `readDrrrContext()` 只读 `S.state.room.realId`（由 `AccountRuntime.snapshot()` 的 `room.realId = exactRoomId(room)` 提供）；`readDrrrObservations()` 汇总 `S.accounts` 中在线/半静默账号的 `roomRealId`（当前查看账号的 `S.state` 覆盖缓存），用于确认锁定房间是否仍有本地账号在房。**绝不用房间名或 `room.id` 兜底作为房号**；缺真实房间 ID 时只提示等待/重新进房，不自动绑定。
- 切换账号/账号进入其他 DRRR 房间时，房间锁保持，不主动 `leave` 当前同步房间、不停止媒体：
  - 锁定房间仍可用（`WT.binding.drrrRoomId === lock.drrrRoomId` 且已收到 `state`）时判断是否切换：若锁定房间有视频，或通过 `GET /api/watch/drrr/peek?drrrRoomId=` 发现当前账号所在新房间有视频，则用 `uiConfirm` 询问「解除并切换 / 保持当前」，取消后保持锁定与原播放，并在本账号+该房间期间记住不再重复询问；若两边都没有视频则自动跟随当前账号房间。未连上锁定房间（尚不知道其中是否有视频）时先完成锁定房间绑定，下一轮再判断。
  - 当前账号不在任何 DRRR 房间（离线/未进房）时保持锁定与连接，仅提示。
  - 房间面板的「切换到当前房间」按钮（`#wtSwitchRoom`）与锁定提示（`#wtLockHint`）保留明确的切换入口，点击会确认后解除锁定并切换。
- 角色名更新：当前查看账号在锁定房间时取 `S.state.profile.name`（或 `room.users` 匹配）更新锁定成员名并重新 `enter`；在其他房间时不会用别的房间角色名覆盖锁定成员昵称。

## 运行同步服务

- 面板目录执行：`node src/watch-sync-server.js`（默认 `127.0.0.1:8790`，可用 `--bind <ip>`（别名 `--host`）/ `--port <n>` / `--persist <file>` / `--base-path <path>` / `--token <secret>` / `--offline-timeout <ms>` / `--empty-ttl <ms>` / `--max-rooms <n>` / `--max-new-rooms <n>` / `--max-streams <n>` / `--max-streams-per-ip <n>` / `--max-connections <n>` / `--rate-limit <n>` / `--trust-proxy` / `--disable-manual-rooms` / `--help`；默认 30s 离线超时、10 分钟空房回收，`--persist` 默认每 30s 且有变化时落盘并在 `stop()` 时写回）。也可独立部署到有公网/内网可达地址的机器。
- **暴露面收紧（推荐公网部署必配）**：
  - `--base-path <path>`（如 `--base-path /rnd-7f3a9c2e1b4d8a06`）：所有接口只在 `http://host:port/<前缀>/api/watch/*` 下响应；根路径、旧 `/api/watch/*`、`/health` 以及任何错误前缀一律返回 404（不暴露服务存在），`url()`/启动日志显示完整前缀 URL。前缀只允许字母数字和 `._~-` 组成的路径段（2~128 字符，自动补前导 `/`、去尾部 `/`）。
  - `--token <secret>`（≤256 字符）：启用后所有非 OPTIONS 请求（含 `/api/watch/health`、`/api/watch/time`、`/api/watch/drrr/peek`、SSE）必须带 `X-Watch-Access: <secret>`，缺失/错误返回 403 `{ok:false,error:'访问令牌无效'}`；常量时间比较。分发版把完整前缀地址与令牌写入 `src/watch.js` 顶部 `LOCKED_WATCH_SYNC_URL` / `LOCKED_WATCH_ACCESS_TOKEN`（由 `WatchBridge` 转发时自动带头）；未锁定模式可在面板填写并保存到本机 `data/watch.json.accessToken`。`GET /api/watch/state` 只返回 `hasAccessToken`，不回显令牌明文。
  - 两者可单独或同时使用；秘密前缀、令牌与哈希房号都**不是账号体系**，知道访问方式的人可以加入对应房间；HTTP 明文下路径/令牌/聊天/视频链接/房主 token 仍可能被链路上的人看到，公网务必放在 HTTPS 反代后，或只在 Tailscale/WireGuard/可信局域网内使用。
  - 同步服务定位为**公用共享服务**：防滥用主要依靠网络隔离/网关认证、HTTPS 反代、请求与连接限流、房间/成员配额以及定期轮换 `--base-path`/`--token`（换后同步更新各客户端 `src/watch.js` 顶部常量）。服务内置补充限流与配额（见下），但不应把它当唯一防线。
- **内置限流与配额（opts 默认值 / CLI）**：
  - 每 IP 滑动窗口 60s：总请求 600 次（`--rate-limit`）、POST 写请求 120 次、`/api/watch/drrr/enter` 与 `POST /api/watch/rooms` 60 次；超限 429 `{ok:false,error}`。默认按 TCP 源 IP 计数；放在可信反代后需加 `--trust-proxy` 才使用 `X-Forwarded-For` 第一个地址（不可信网络不要开启，否则可伪造绕过）。
  - 房间数上限 500（`--max-rooms`）、全服务每限流窗口最多新建 60 个房间（`--max-new-rooms`，新建房间/派生 `dr_` 房才计数，加入已有房间不受影响）、单房间成员 50、全服务成员总数 5000、SSE 连接总数 1000（`--max-streams`）、单房间 SSE 120、单成员 SSE 3、**单 IP 活跃 SSE 32（`--max-streams-per-ip`，按 `_clientIp` 计数，断开时递减释放）**；创建/进入/建连超限返回 429（单房间成员满沿用 400 `房间人数已满`，已存在房间/成员凭据仍可复用）。
  - **Node HTTP 层防护**：`requestTimeout` 30s / `headersTimeout` 15s / `keepAliveTimeout` 10s / `maxHeadersCount` 100，`server.maxConnections` 默认 2000（`--max-connections`）。
  - **`--disable-manual-rooms`**：禁用兼容保留的 `POST /api/watch/rooms`（返回 403 `{ok:false,error:'手动建房接口已禁用，请使用 DRRR 房间自动进入'}`），前端已不调用；默认关闭以兼容旧客户端/测试。
  - 聊天冷却：单成员最小发送间隔 250ms，过快返回 429。`_sweep()` 同步清理过期限流桶。
- 房间状态只在同步服务内存中（可选持久化）；重启同步服务后房间丢失（客户端 SSE 自动重连，房主可重新创建）。不运行同步服务时，面板其它功能不受影响，仅一起看页面提示不可用。
- 面板始终监听本机；如果同步服务暴露到公网，请注意房间没有账号体系，仅靠不可预测的 `roomId`/成员密钥/房主令牌做基本防篡改，建议只在可信局域网或自建反代后使用。
- **给服务器管理智能体 / 部署方的说明**：同步服务只被各客户端面板进程（`src/watch.js` 的反向转发）访问，浏览器不直接访问它；因此同步服务地址只需对**运行 Denpara 的机器**可达。推荐架构：Nginx/Caddy 终止 HTTPS → 可选网关认证 + `limit_req`/连接数限制 → 反代到仅监听 `127.0.0.1` 的 `node src/watch-sync-server.js --base-path /<随机路径> --token <随机令牌>`（客户端 `src/watch.js` 顶部 `LOCKED_WATCH_SYNC_URL` 填 `https://域名/<随机路径>`、`LOCKED_WATCH_ACCESS_TOKEN` 填令牌；反代需关闭响应缓冲 `proxy_buffering off`，SSE 每 15s 有 `: ping` 注释与 `tick`，放宽读超时）。公开仓库若在 `src/watch.js` 内置了真实地址与令牌，该令牌即等同**公开共享口令**：所有拿到源码/客户端的人都能看到并调用同步服务，文档写不写都不会改变这一点。文档中可以说明“已内置默认同步服务，开箱即用”；真实值建议只维护在 `src/watch.js` 一处避免轮换遗漏，确需写进公开文档/README 也可以，但轮换 `--base-path`/`--token` 时必须同步更新源码与文档。发给朋友的是已填好 `src/watch.js` 的客户端程序。轮换时重启同步服务并同时更换 `--base-path` 与 `--token`、更新所有客户端的 `src/watch.js` 顶部常量；有 `--persist` 时重启会恢复快照，但房间号仍由 DRRR 房间派生。
- 单机自用/小圈子可用随机前缀与令牌直接执行
  `node src/watch-sync-server.js --bind 0.0.0.0 --port 8790 --base-path /<随机32位hex> --token <随机令牌> --persist <可写快照路径>`（或直接绑定 Tailscale/WireGuard 内网地址而不暴露公网）。
- 健康检查 `GET <前缀>/api/watch/health`，时钟接口 `GET <前缀>/api/watch/time`，两者在启用 `--token` 时都要带 `X-Watch-Access` 头（如 `curl -H "X-Watch-Access: <token>" http://127.0.0.1:8790/<前缀>/api/watch/health`）；CORS 预检 `OPTIONS` 在正确前缀下直接 204。部署完成后把完整 URL 与令牌填入各客户端 `src/watch.js` 顶部常量（锁定模式）或通过同源 `POST /api/watch/connect {"syncUrl":"<带前缀URL>","accessToken":"<令牌>"}` 写入未锁定版机器的 `data/watch.json`（不要写进 `config.json`）。只要所有参与者访问同一同步服务且在同一 DRRR 房间，就会自动进入同一个 `dr_` 房间。

## 同步协议（同步服务；面板 `/api/watch/*` 同路径转发，`/api/watch/state|config|connect|proxy|resolve` 为本地保留）

- 若启用 `--base-path`，下表所有路径前都需加该前缀（如 `/rnd-xxxx/api/watch/health`），其它路径一律 404。
- 若启用 `--token`，所有非 OPTIONS 请求都需带 `X-Watch-Access: <token>` 头，否则 403（由 `WatchBridge` 转发时自动附加）；健康检查、peek、SSE 亦不例外。
- 所有非 OPTIONS 请求先经过内置每 IP 限流；超限 429。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/watch/health`、`/health` | `{ok,service:'denpara-watch-sync',time,rooms}`，不返回敏感信息 |
| GET | `/api/watch/time` | `{ok,time}` 毫秒时间戳，客户端 NTP 风格 ping 估算时间差 |
| POST | `/api/watch/rooms` | 创建手动房间（兼容保留；前端不再调用）`{title,hostName,video?,paused?,position?,rate?,controlPolicy?}` → `{ok,roomId:'w_...',memberId,memberKey,isHost:true,hostToken,state}` |
| POST | `/api/watch/drrr/enter` | **随 DRRR 房间自动进入**：`{drrrRoomId,drrrRoomName?,name,memberId?,key?}` → 按 `deriveDrrrRoomId(drrrRoomId)` 找到或创建 `dr_<24hex>` 房间（首次创建时标题取 `drrrRoomName`，之后房间名变化会同步更新标题），再用 `_joinRoom` 复用/新建成员；返回同 `/join`（含 `roomId/memberId/memberKey/isHost/hostToken/state`）。无账号校验，任何知道真实 DRRR 房间标识与同步服务访问方式的人都能进入该同步房间 |
| GET/POST | `/api/watch/drrr/peek` | 查询而不创建/加入：`GET ?drrrRoomId=...` 或 `POST {drrrRoomId}` → `{ok,roomId:'dr_...',exists,hasVideo,title,online}`；无效标识 400。供前端在询问是否切换房间锁前判断新房间是否有视频 |
| GET | `/api/watch/rooms/:roomId` | 公开状态（不含 `memberKey`/`hostToken`） |
| POST | `/api/watch/rooms/:roomId/join` | `{name,memberId?,key?}`；带正确旧密钥复用身份（房主重新取回 `hostToken`），密钥错误则当新成员加入（不接管旧身份） |
| POST | `/api/watch/rooms/:roomId/leave` | `{memberId,key}`；房主离开自动转给在线成员并轮换 `hostToken` |
| POST | `/api/watch/rooms/:roomId/heartbeat` | `{memberId,key}` 可选心跳（SSE 连接本身也刷新在线状态） |
| POST | `/api/watch/rooms/:roomId/state` | 控制：`{memberId?,key?,token?,video?,paused?,position?,rate?,title?,playlist?,controlPolicy?,transferHostTo?}`；`controlPolicy:'host'` 时需 `token` 或房主密钥，`'everyone'` 时任意有效成员可改；`transferHostTo` 仅房主可执行，转交后轮换 `hostToken`，仅通过各端已认证 SSE 的 `role` 事件单播新 token |
| POST | `/api/watch/rooms/:roomId/chat` | `{memberId,key,text}` 发送房间聊天（最近 60 条，仅内存；单成员 250ms 冷却） |
| GET | `/api/watch/rooms/:roomId/stream?memberId=&key=` | SSE：首帧 `state`，随后 `role`（含该成员 `isHost/hostToken`，仅认证连接）、`members`、`chat-log`（最近 60 条）、`state`、`chat`、`tick`（`{serverTime}` 定时心跳）、`: ping` 注释；密钥不匹配 403，连接配额超限 429 |
| OPTIONS | `*` | CORS 预检（独立部署时允许跨源调用；`Access-Control-Allow-Origin:*`） |

- 房间 ID：`dr_<24hex>`（DRRR 房间绑定）或 `w_<8hex>`（手动）；成员 ID：`m_<8hex>`；成员密钥/房主令牌为随机高熵字符串。公开状态/成员列表不含任何密钥。快照恢复接受 `w_`/`dr_` 前缀。
- `deriveDrrrRoomId(drrrRoomId)`：对 `'denpara-watch:drrr-room:v1:' + trim(drrrRoomId)` 做 SHA-256 取前 24 位十六进制；同一真实 DRRR 房间的所有客户端得到相同房间 ID，不直接暴露原始 DRRR 房间 ID（单向哈希，不是可逆加密或房间密码；知道原始房间 ID 且有同步服务访问权的人可推导出 `dr_`）。
- DRRR 房间绑定房间的初始控制策略为 `host`；**第一个进入同步房间的人成为房主**（不会自动把 DRRR 房主设为一起看房主，房主可在成员列表里转交）。
- `video` 仅存元数据：`{kind:'url',url,title}` 或 `{kind:'bilibili',bvid,cid?,title,duration?}`；校验只允许 `http/https`（拒绝 `file:`/`javascript:`/内嵌账密）以及合法 BV 号 + 安全标题/链接，防止把危险协议同步给其他客户端。
- 房主离线/断线超时（默认约 30s 无 SSE/心跳）后从成员移除；房主离线时转交给最早的在线成员（如有），空房间过 TTL 回收。
- 房间无人清理：最后一个成员离开（`POST .../leave`）或离线超时被 `_sweep()` 移除导致 `members.size === 0` 时，服务端立即调用 `_clearRoomVideo()` 清空 `video`/`playlist`、重置 `paused:true`/`position:0`/`rate:1` 并递增 `version`/`updatedAt`，同时 `_markDirty()` 持久化，房间记录仍按 `emptyRoomTtlMs` 回收；`peek` 的 `hasVideo` 随之为 false，避免残留视频继续被加载播放。
- 成员列表 `{id,name,online,isHost,ready,joinedAt}`；`hostToken` 不落盘快照（重启后房主凭 `memberKey` 重新加入可重新签发）。

## 前端行为（`window.WatchTogether`）

- 左侧 `#btnWatch` 打开弹层；`open()` 读 `/api/watch/state` 回填开关/配置并测试 `/api/watch/health`。**锁定模式**（`config.locked === true`）下隐藏同步服务地址/访问令牌输入行及保存/清除令牌按钮（不显示内置配置说明行）；`#wtConnState` 默认显示「同步服务只同步播放进度，不中转视频。」，健康检查时写入「正在测试同步服务… / 同步服务可用，当前N个房间。」等状态；普通模式下仍可填写/保存/清除（令牌已设置时只显示「已设置（留空保持不变）」与「清除令牌」，不在 DOM/state 中回显明文）。关闭弹层或关闭总开关会退出当前房间、清除房间锁并停止媒体；未进入 DRRR 房间或缺少真实房间 ID 时弹层显示对应提示（不会自动建房、不会用房间名兜底）；开关关闭时只显示配置区与「一起看已关闭」提示。
- 自动绑定与房间锁：`readDrrrContext()` 从全局 `S.state` 读取当前账号 `room.realId`、`room.name`、`profile.name`；`readDrrrObservations()` 汇总 `S.accounts` 的在线/半静默账号房间；`wtSyncDrrrBinding()` 在打开时及之后每秒检查，先维护 `drrr-watch-room-lock` 锁定目标，再按 `syncUrl|drrrRoomId` 绑定键确保已 `POST /api/watch/drrr/enter` 到锁定房间。只有锁定目标变化（用户确认切换/自动跟随/关闭重开）才离开旧同步房间；角色名变化时自动重新 `enter` 更新成员昵称。`#watch=1` 自动打开弹层；旧的 `#watch=<房间号>` 链接仍会打开弹层但不再手工加入该房间号。身份/密钥保存在 `sessionStorage['denpara.watch.session.v2']`（按绑定键保存，重连/刷新可复用；关闭弹层不删除记录，但服务端已移除成员时旧凭据自动失效）。
- SSE：`EventSource /api/watch/rooms/:id/stream?memberId=&key=`；自动应用 `state/members/chat-log/chat/role/tick`；`role` 更新房主状态与 `hostToken`。
- 时间同步：每 10s 对 `/api/watch/time` 做 ping 取 RTT 最小样本估计 `offset = serverTime - Date.now()`（`tick` 仅作无样本兜底），状态栏显示时间差；播放位置用 `position + (serverNow - serverTime) * rate` 推算。
- 播放同步（`syncPlayer`）：收到新 `state`（`version` 变化）时立刻校正；暂停时暂停并定位；播放时偏差 >2s 或 `version` 变化硬 seek，0.5–2s 直接 seek，0.08–0.5s 用 `playbackRate` 微调（0.95–1.05 追平），否则 1x；每 500ms 本地校正一次；用户拖进度条时暂缓校正。浏览器自动播放被拦截时显示「点击此处开始播放」遮罩，点击后授权播放并硬对齐。`ended` 事件：本地视频/音频 `currentTime` 归零并立即刷新进度条，房主提交 `{paused:true, position:0}`，所有客户端停在 00:00。**无人/断连清理**：`clearLocalVideoForEmptyRoom()` 在 SSE 断开（`es.onerror`）或收到 `members` 事件且在线人数为 0 时立即 `stopSyncTimer()` + `stopMedia()`（暂停、移除 `src` 并 `load()` 中止缓冲/下载缓存）、清空 `WT.media`/`loadedKey`/解析缓存并把本地 `WT.state.video` 置空，界面提示「房间已无人：已停止缓存并清除视频」；重新连上后由服务端 `state` 自动恢复加载。
- 视频源：`video.kind==='url'` 时直链 mp4（经 `/api/watch/proxy` 代理以支持 Referer/Range），HLS（`.m3u8`）优先原生直接播放（依赖浏览器支持，不支持时提示）；`kind==='bilibili'` 时每客户端 `POST /api/watch/resolve {bvid,cid}` 取清晰度列表（默认最高，下拉切换仅影响本机并记忆在页面内存；`重新解析` 清缓存重取），`<video>` 仅播放画面（静音）并用独立 `<audio>` 播放 DASH 音轨，两者分别经代理拉流并保持进度/速率同步；`audio`/`video` 加载失败对 B 站自动重解析重试一次。
- 控制权：`controlPolicy:'host'` 默认仅房主可换片/播放暂停/拖动；`'everyone'` 任意成员可控；观众点播放只做本地同步。房主可把房主转给在线成员（`transferHostTo` + `uiConfirm` 确认）。
- 界面简化：已取消入口链接/邀请文本复制按钮、成员与房间聊天侧栏（SSE `members/chat-log/chat` 仍被接收保存在状态中以兼容服务端协议，但不再渲染 DOM）；音量偏好存 `localStorage['denpara.watch.volume']`，悬浮框位置存 `localStorage['denpara.watch.float.pos']`。
- 状态栏：连接状态（已连接/重连中）、时间差 ms、同步阶段（空闲/加载中/缓冲中/同步中/微调追平/对齐/硬对齐/已暂停/等待点击/加载失败）、版本号以 `.wt-status-inline` 并入房间栏、紧跟在线人数之后；随悬浮框宽度（CSS 容器查询 `@container wtfloat`）逐步缩略：≤440px 去掉字段前缀、≤360px 隐藏时间差与版本、≤280px 整组隐藏；房间标题只显示房间名，不加「DRRR 房间：」「· 一起看」前后缀；「同步」`#wtResync` 位于播放按钮 `#wtPlayBtn` 前，房间栏显示锁定提示与「切换到当前房间」入口，末尾是「关闭一起看/开启一起看」开关。

## 坑与已知限制

- 仅支持 `http/https` 直链（mp4/HLS 需浏览器原生支持；不提供 HLS.js 等库），B 站走公开 `view`/`playurl`（无 Cookie，高清晰度可能需要登录，此时只返回可用清晰度；若接口变更/风控返回错误会在界面提示）。
- B 站 DASH 音画分离两路 `<video>/<audio>` 同步是近似对齐（以视频 clock 为准，音频偏差 >0.3s seek），不同机器解码性能与网络抖动会造成短时音画/房间偏差；超过阈值会 seek 校正。
- 同步服务不中转视频，所以每个观众都需要能访问源站（或本机代理访问源站）；B 站 CDN/防盗链可能对部分地区或临时链接失效，可点「重新解析」。
- 代理有 30s 上游超时、不缓存流；同步服务 SSE 有 15s 心跳；客户端断线自动重连依赖 `EventSource`。
- 弹层关闭才主动 `leave`；直接关闭页面/刷新标签页时，同步服务约 30s 后将该成员标记离线并按需转交房主。房间锁在刷新后保留（弹层仍打开时恢复同一锁定房间）；关闭弹层/关闭总开关才清除。
- 绑定依据是 `S.state.room.realId`（`AccountRuntime.snapshot().room.realId = exactRoomId(room)`，按 `room.roomId || room.id || host.room_id || 用户 room_id` 取真实 ID，不含房间名兜底）；`S.accounts[].roomRealId` 同理。若 DRRR 页面/接口只给出房名而拿不到真实 ID，会提示等待/重新进房而不是按房名建绑定房间。
- 同步房间没有账号体系：DRRR 房间标识能被房间内成员看到，知道真实标识且能访问同步服务的人可推导出 `dr_...` 房间 ID 并加入；请配合 `--base-path`、`--token`、HTTPS/内网与网关策略，不要把它当私密房间。
- 秘密前缀、访问令牌与 `dr_` 房号都是共享性控制而不是账号体系：发给参与者的配置可能被转发，HTTP 明文仍可被链路上的人截获。若疑似泄露，重启同步服务并轮换 `--base-path`/`--token`，同时更新各客户端 `src/watch.js` 顶部常量（或未锁定版的 `data/watch.json`）。
- 同步服务内置限流按 IP 生效；经反代部署时默认只看到反代 IP，需正确配置 `--trust-proxy` 并在反代层再加 `limit_req`/连接限制/来源限制。房间与 SSE 配额只保护单进程内存，不是分布式限流。内存房间表中每个空房间最多保留 `emptyRoomTtlMs`；不清理成员留在 room 但无 SSE 的旧成员直到离线超时。
- 向 `lanshare` 开放一起看所需 `/api/watch/*`（分享端只允许 `POST /api/watch/connect|config {enabled}`，不能改同步地址/令牌；`state` 保留白名单 `config` 字段，`hostToken` 不脱敏），手机分享页与电脑端一起看窗口一致；多账号面板共用一份本地配置与一个房间锁，切换账号查看其他房间时默认保持锁定，按上文的询问/跟随规则切换。

## 验证要点（临时目录/假数据/唯一端口）

- `node --check src/watch-sync-server.js src/watch.js src/server.js src/public/watch-together.js src/accounts.js src/personal.js`
- 同步服务：创建/加入/错误密钥/SSE 首帧与 `role`/非房主控制被拒/`everyone` 策略/`transferHostTo` 后旧 token 失效 + 新房主经 SSE 获新 token/聊天鉴权与冷却/空房 TTL 回收/`--persist` 快照恢复；空房清视频：最后成员 `leave` 后 `video` 清空、`paused=true`、`position=0`、`peek.hasVideo=false`，最后成员 SSE 关闭后经离线超时被 `_sweep()` 移除时同样清空，仍有其他成员时保留视频；DRRR 绑定：同一假 `drrrRoomId` 两次 `enter` 得到同一 `dr_` 房间、异房不同房间、首入者房主、带 `memberId+key` 复用身份与 `hostToken`、空标识 400、房间改名同步标题、原 `POST /rooms` 仍可用；`drrr/peek` 不建房地返回 `exists/hasVideo`；`--base-path`/`--token`：根路径与旧路径 404、无/错令牌 403、正确令牌 200、`url()` 含前缀、面板桥接自动带 `X-Watch-Access`、`state` 不回显明文令牌、`clearAccessToken` 清除后再次 403、`normalizeBasePath` 拒绝 `..`/非法字符；限流/配额：每 IP 总请求/POST/enter 429、房间数/成员数/SSE 连接数上限（释放连接后可重连）、`maxRooms` 下已有房间可复用、聊天冷却 429、`--max-new-rooms` 全局新建熔断 429 且加入已有房间仍可、`--max-streams-per-ip` 单 IP 活跃 SSE 超限 429（跨成员生效，断开后恢复）、`--disable-manual-rooms` 手动建房 403、`server.maxConnections` 生效。
- `WatchBridge`：`assertPublicUrl` 拒绝回环/私网/非 http/内嵌账密；`/api/watch/connect` 持久化 `data/watch.json`（含 `enabled` 默认 `true`、只改地址不重置开关、关闭/恢复持久化）；**锁定模式**（构造时注入 `lockedSync: { url, token }` 假值）：旧 `watch.json` 的地址/令牌被忽略、`state` 返回 `locked:true`/`syncUrl:''`/`hasAccessToken:true` 且不泄露地址与令牌、经桥接访问带前缀+令牌的同步服务 200、`connect` 改 `enabled` 200 且落盘 `syncUrl/accessToken` 为空、改地址/令牌/清令牌 403；未锁定模式保持旧配置流程；转发 SSE；假 `fetchImpl` 测 B 站 view/playurl 解析（DASH 音轨选择、durl 兜底、非法输入）；本地假上游测代理 `Range`/`Referer` 透传。
- 前端静态检查：`watch-together.js` 通过 `vm.Script` 语法检查；包含 `readDrrrObservations`/`room.realId`/`drrr-watch-room-lock`/`wtSwitchRoom`/`wtLockHint`/`drrr/peek`/`clearLocalVideoForEmptyRoom`/`stopMedia`/`stopSyncTimer` 等符号，`readDrrrContext` 不含 `room.id` 房号回退；锁定模式 `updateConfigUi` 隐藏 `#wtUrlRow`/`#wtTokenRow`（不含 `#wtLockedConfigHint`），开关只发 `{enabled}`；悬浮媒体框含 `.wt-float`/`#wtDragHandle`/`#wtResizeHandle`/`#wtPickToggle`/`#wtPickBox`，不含 `#wtPickCollapse`/`#wtPickDock`/`.wt-title`/`.wt-pick-head`；`#wtPickToggle`、`#wtResync`、`#wtPlayBtn` 依次排列在 `.wt-controls` 中，静音与 `#wtVolume` 位于 `.wt-vol-group`；`#wtToggle` 在 `#wtToggleSlot`/`#wtSetupToggleSlot` 间切换，不含 `#wtCopyLink`/`#wtCopyInvite`/`#wtChatLog`/`.wt-side` 及 `.modal-mask`；`index.html` 中 `#btnWatch` 位于 `#btnAppearance` 之前；CSS 含 `.wt-float`/`.wt-resize`/`.wt-pick-box`/`.wt-source-main`/`.wt-vol-group`/`.wt-status-inline`/`.wt-no-room`/`.wt-lock-hint` 与 `@container wtfloat`，不含 `.wt-pick-head`/`.wt-pick-dock`/`.wt-status-row`/`.wt-chat-log`/`.wt-side`。
- `PanelServer` 集成：临时假 manager + 随机端口，`/api/watch/state|connect`、转发 `/api/watch/health|rooms|drrr/peek`、`/public/watch-together.js|css` 可访问、`index.html` 中 `#btnWatch` 位于 `#btnAppearance` 之前。
