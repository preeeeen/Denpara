# 功能卡：房间资料即时同步（房名 / 简介 / 人数等）

## 2026-12-28 去轮询配套（当前）

- `pollOnce()` 已移除，房间资料/成员/欢迎语不再由周期快照刷新。新的唯一一次性快照入口是 `AccountRuntime.refreshRoomSnapshot()`；`_applyRoomSnapshot()` 在应用快照时记录 `_roomMetaRev`，若等待期间本地又收到房间资料事件/管理动作导致 rev 变化，则丢弃旧快照并最多重取 2 次，仍冲突则合并 `_lastRoomMetaPatch` 后采用；该保护只存在于显式快照内，不是周期轮询。
- `room-profile` 在 `processTalk` 开头立即更新本地：`_roomMetaPatchFromTalk` 读取完整 `profile` 的 `name/description/limit/host/musicRoom/musicFullMode/djMode/knockLimited/theme/policy/history_marker`；`host` 可以是字符串 ID（解析成用户对象），缺省 `djMode/knockLimited` 视为 `false`；不整包替换 `room.users/talks`。`new-host` 优先读 `raw.user`（旧包回退 `raw.from`）。`profile.np` 存在时经 `_applyNpObservation` 更新 np。
- `_afterEnterRoom()` 与 `_applyRoomSnapshot()` 成功后调用 `_syncRoomWelcome(room)`，但**房主不自动读取**；只有展开「👋 打招呼」面板时 `refreshRoomWelcome()` 以 `force:true` 按需读取 `welcome_message`，失败由前端提示、可收起后重开重试。非房主在进房/成功快照时读一次 `/json.php` 的 `welcome:{id,content}`，成功一次后记已读，不再重复请求；失败不阻塞快照：每次先走 `_roomStateRetry` 的 1.5s/3s/5s 瞬时有限重试，仍失败再由 `_scheduleWelcomeRetry` 做 30s/60s/120s 外层退避（最多尝试 4 次，含首次）。已读记录/竞态保护（`_roomMetaRev`）与原逻辑一致。
- 本卡下面 2026-12-27 及更早小节中关于 `pollOnce`、每轮轮询、60 秒空房确认的描述是**历史实现**，相关符号与机制均已删除，不适用于当前代码；当前契约以本节和 [`accounts-runtime.md`](accounts-runtime.md) 的去轮询章节为准。
- 验证（2026-12-28 后续）：房主与非房主欢迎语读取回归、`/json.php` 瞬时 520 有限重试与 401/403 会话失效处理、日志分级误报回归均通过（详见 `history/CHANGELOG.md` 当前节）。

## 2026-12-29 房主名称违禁词（`forbidden_keyword`，按需读取）

- **官方协议（临时游客实网实测）**：`GET /json.php` 对当前房主返回 `forbidden_keyword` 字符串（默认 `""`），非房主不返回；`/room?api=json` 同样不含该字段。写入仍是 `POST /room/?ajax=1&api=json` 表单字段 `forbidden_keyword=<文本>`；空串关闭，非空只接受 `2–20` 个字符。实网回执：写入成功“用户名违禁词已修改。”、清空“用户名违禁词现已关闭。”、超长“违禁词长度必须为 2 到 20 个字符。”；语义为名字包含该词的人不能进房或敲门，已在房内的成员不受影响，只有房主/管理员可见。官方对相同值可能返回未修改文案（客户端已兼容中英文“未修改”）。
- **`src/drrr.js`**：构造函数新增 `roomForbiddenKeyword=''`、`roomForbiddenKeywordLoaded=false`（与欢迎语缓存一样，仅内存，不写 `config.json`/`data/`）。`updateRoom({forbiddenKeyword})`：`undefined/null` 不修改；其他值 trim，空串允许，非空校验 2–20，抛 `BAD_ROOM_FORBIDDEN_KEYWORD`；向 `ops` 加 `forbidden_keyword`，只接受官方成功/未修改/关闭中英文回执；网络异常或 5xx 时 `_roomUpdateApplied('forbidden_keyword', value)` 通过 `_roomStateRetry(true)` 回读 `/json.php` 比对，已生效则不重发；成功后 `applyPatch({forbiddenKeyword:value})` 写 `this.room.forbiddenKeyword`、`this.roomForbiddenKeyword/roomForbiddenKeywordLoaded` 并经 `onRoomMetaChanged` 即时通知。
- **`src/accounts.js`**：新增 `AccountRuntime.refreshRoomForbiddenKeyword()`，仅当前在房且是房主的在线/半静默账号可调用（否则 `NOT_ACTIVE/NOT_IN_ROOM/NOT_HOST`，不发请求）；强制读一次 `_roomStateRetry`，读取期间换房或 `_roomMetaRev` 变化返回 `STALE`；官方缺字段/读取失败返回 `FORBIDDEN_FETCH_FAILED`；成功后更新 `client.roomForbiddenKeyword/roomForbiddenKeywordLoaded` 与 `room.forbiddenKeyword`，有变化时递增 `_roomMetaRev` 并 `pushState()`。`_alignWelcomeRoom` 换房时同时清空上述两个缓存。`snapshot().room` 追加 `forbiddenKeyword`、`forbiddenKeywordLoaded`，**仅 `selfIsHost` 时返回实际值/加载状态，非房主恒为空串/false**。房主进房不自动读该字段，只有展开名称违禁词面板或打开房间预设弹窗时按需读取；`_applyRoomMetaPatchToRoom` 支持本地确认/同房同步 `forbiddenKeyword`。
- **`src/room-actions.js` / `src/server.js`**：`RoomActions._normalizeRoomPatch` 校验 `forbiddenKeyword` 为字符串、trim 后为空或 2–20 字符（`BAD_ROOM_FORBIDDEN_KEYWORD`），`_appliedRoomFields` 增加 `forbidden_keyword`；`POST /api/room` 的 `refreshForbiddenKeyword` 调 `rt.refreshRoomForbiddenKeyword()`，成功 200、失败 400。房间预设保存/覆盖/应用与列表均带 `forbiddenKeyword`（旧记录缺失兼容为空串）；应用时当前已加载值相同则跳过该字段，避免多余的官方 POST，详见 [`room-presets.md`](room-presets.md)。
- **前端**：`#roomInfo` 的房主工具区新增独立一行的 `#btnRoomForbidden`（位于房间预设/打招呼行下方），展开 `#hostForbidden` 面板（input `#forbiddenKeyword`、字数、保存、说明）；不显示“你是房主”旧提示。`renderHostForbidden` 维护 `S.forbiddenEditKey/forbiddenEditDirty/forbiddenPanelOpen/forbiddenLoading/forbiddenLoadError/forbiddenRefreshSeq`，展开时按需刷新、草稿不被状态刷新覆盖、失败可收起重开重试；`saveHostSettings('forbidden')` 校验空或 2–20 后保存。房间预设弹窗的 `#rp-forbidden-keyword`/`#rp-forbidden-hint` 与列表行同步支持该字段。详见 [`frontend-room.md`](frontend-room.md)。
- **验证（2026-12-29）**：仓库外临时 `node:test` 10 项（DrrrClient 写入/清空/校验/拒绝/5xx 回读；RoomActions 校验/权限；AccountRuntime 刷新/权限/失败/竞态/快照房主过滤；PanelServer 预设旧记录/保存/应用/落盘/refresh 路由）与临时 jsdom 4 组（侧栏位置/房主限定/旧提示移除；展开读取/草稿/校验/保存/清空/收起重开；预设保存/应用/读取/草稿/旧记录/当前标记；CSS）全部通过。实网仅用临时游客+临时隐藏房验证上述官方协议，测试后离房；未读取/修改真实配置/账号数据，未重启运行中的客户端。

## 2026-12-27 房主原生打招呼（`welcome_message` / `welcome`；历史实现，当前按需读取见本节顶部）

- **官方协议（实测）**：新版 DRRR 的房主设置页新增欢迎语。`GET /json.php`（带会话、房间内）对房主返回 `welcome_message` 字符串（默认 `""`），对外来成员返回 `welcome:{id,content}`（即使多次读取仍会带同一对象，官方前端按持久化的 seen id 只展示一次）；`/room?api=json` 的 `room` 对象不含这两个字段，WebSocket 事件也未发现欢迎语下发。写入为 `POST /room/?ajax=1&api=json`，表单字段 `welcome_message=<文本>`；实测空字符串返回「欢迎语已保存。」并关闭问候，相同内容返回「欢迎语未更改。」，非房主返回「无房主权限。」，超过 140 字符返回 200 文案拒绝而客户端已先做长度拦截。`/json.php` 偶发 Cloudflare 520，读取必须可失败重试（当前由 `_roomStateRetry` 做瞬时有限退避）。
- **`src/drrr.js`**：
  - 新增 `DrrrClient.roomState(flush,{timeoutMs})`：GET `/json.php`，带 `X-Requested-With`、`Referer`，`flush` 时 `Cache-Control:no-store`；不覆盖 `this.room`，仅返回房间状态；错误码 `ROOM_STATE_HTTP`（附 `status`）、`ROOM_STATE_HTML`、`ROOM_STATE_ERROR`。新增 `_roomStateRetry` 对瞬时错误按 `ROOM_TRANSIENT_RETRY_DELAYS_MS`（1.5/3/5s）有限退避，用于 `welcome_message` 写入后回读与房主打招呼按需读取。
  - 构造函数新增 `roomWelcomeMessage=''`、`roomWelcomeLoaded=false`；`_isTransientRoomError` 同样识别 `ROOM_STATE_*`。
  - `updateRoom` 签名新增 `welcomeMessage`：`undefined/null` 不修改，其他值 `String().trim()`，>140 抛 `BAD_ROOM_WELCOME`；向 `ops` 加 `welcome_message`，成功文案只接受官方保存/修改/未更改（中英文）文案；HTTP 网络异常/5xx 时 `_roomUpdateApplied('welcome_message', value)` 用 `_roomStateRetry` 回读比对，已生效不重复 POST，否则沿用原有限重试；成功后 `applyPatch({welcomeMessage:value})` 写 `this.roomWelcomeMessage`、`roomWelcomeLoaded=true`、`this.room.welcomeMessage` 并经 `onRoomMetaChanged` 即时同步。
- **校验/API 链路**：`RoomActions._normalizeRoomPatch` 校验 `welcomeMessage` 必须是字符串、trim 后≤140（`BAD_ROOM_WELCOME`），允许空串并传 `{welcomeMessage:''}` 表示关闭；`_appliedRoomFields` 增加 `welcome_message`。`POST /api/room {action:'update',welcomeMessage}` → `rt.roomActions.updateRoom`；成功/失败响应结构与其它房间字段一致。
- **`src/accounts.js` 读取与展示**：
  - `_alignWelcomeRoom(room)` 按 `colorRoomId(room)` 清缓存：房间变化时清空 `client.roomWelcomeMessage/roomWelcomeLoaded`、已读标记与失败退避，同房间重进保留值但重置 `_welcomeStateRoomKey`；`_afterEnterRoom` 调它、重置退避。旧 `pollOnce`（已移除）拿到房间后再次对齐，当前由 `_applyRoomSnapshot` 的同类对齐流程处理。
  - **旧实现**：`pollOnce`（已移除）末尾 `await _syncRoomWelcome(room)`（失败不影响旧主轮询/状态；日志 30s 最多一次）。**每个房间每次进房、每种身份只读一次** `/json.php`（10s 超时）：已读键为 `房间键|host` / `房间键|member`，成功读取后记入 `_welcomeStateRoomKey`，之后普通轮询不再请求；重进同一房间、换房或房主/成员身份变化（如转让房主）才再读一次。房主读到 `welcome_message` 更新 `client.roomWelcomeMessage/roomWelcomeLoaded` 与 `room.welcomeMessage`，值/loaded 有变化时 `pushState()`；非房主捕获 `welcome:{id,content}`。读取失败不置 loaded、不改旧值，按 `WELCOME_RETRY_BASE_MS=30000` 起指数退避重试（上限 `WELCOME_RETRY_MAX_MS=300000`，记录于 `_welcomeRetryKey/_welcomeRetryCount/_welcomeRetryAt`），成功/重进房/换房/身份变化时 `_resetWelcomeRetry()` 清零。`_syncRoomWelcome` 返回 `{ok:true,welcomeMessage,welcomeLoaded}` 或 `{ok:false,code,error}`（`NOT_ACTIVE/NOT_IN_ROOM/RETRY_WAIT/WELCOME_FETCH_FAILED/STALE`）。当前房主改为仅展开面板时 force 读取，非房主仍按进房/快照一次读取，次数与退避见本节顶部。
  - **按需刷新**：`AccountRuntime.refreshRoomWelcome()` 仅当前在房且是房主的账号可调用（不在线 `NOT_ACTIVE`、不在房 `NOT_IN_ROOM`、非房主 `NOT_HOST`，均不发请求）；内部 `_syncRoomWelcome(room,{force:true})` 忽略已读与退避强制读一次，返回 `{ok:true,welcomeMessage,welcomeLoaded}` 或 `{ok:false,code,error}`（读取失败 `WELCOME_FETCH_FAILED`；读取期间 `_roomMetaRev` 变化/换房 `STALE`，不覆盖本地新值）。`POST /api/room {action:'refreshWelcome',accountId}` → `rt.refreshRoomWelcome()`：成功 200 `{ok:true,welcomeMessage,welcomeLoaded}`，失败 400 `{ok:false,code,error}`。前端只在房主点击展开 `#btnHostGreeting` 时调用（`refreshHostWelcomeOnOpen`，`S.welcomeRefreshSeq` 只应用最新一次响应）；不再为了同步官方网页修改而每轮读 `/json.php`，网页端外部修改在下次展开面板时同步，Denpara 内保存仍由 `updateRoom` 即时写回本地。
  - 用 `revAtStart = _roomMetaRev` 防竞态：读取期间若本地已确认新的房间资料/问候修改，丢弃本次 `roomState` 的旧值。`snapshot().room` 追加 `welcomeMessage`、`welcomeLoaded`（兼容新增字段，不改 config/data）。
  - `_emitRoomWelcome(welcome,room)`：`content` trim 后非空才生成 `{id,type:'welcome',content,message:'Welcome message from the room: {1}',time}` 交给 `processTalk`；若进房历史门控尚未结束则先交 `_bufferLiveTalk`，等 `_finalizeRoomHistory` 写入 `self-join` 后随缓存消息放出（问候排在“自己加入了房间”之后）。`id` 为空时以内容生成稳定兜底 id；同一 id 由 `seenTalkIds`/门控 `pendingIds`/`_emitRoomWelcome` 预检查去重，避免每次读取或同房重进重复显示。`src/talk.js` 的 `buildDisplayMessage` 对 `welcome` 输出「👋 房主打招呼：<content>」（已带前缀不重复加，空内容返回空串），`normalizeTalk` 传入 `content`；前端 `SYSTEM_TYPES` 加 `welcome` 按系统行显示。
- **验证（2026-12-27）**：`node --check` 六个改动源码文件通过；仓库外临时 `node` 单测 11/11：`RoomActions` 校验/trim/空串/140 边界/非字符串/非房主/失败 partial；`DrrrClient.updateRoom` 表单、保存/未更改/拒绝、空串清除、5xx 回读已生效不重发与未生效重试、`BAD_ROOM_WELCOME`；`roomState` 字段/错误分类/退避；`_syncRoomWelcome` 房主加载/同步/清除/失败不覆盖/换房清理/竞态丢弃、非房主展示一次与 id 去重；`normalizeTalk/formatLogMessage` 文案不双前缀；`PanelServer /api/room` 转发 `welcomeMessage` 与 400 错误透传。临时 jsdom 真前端交互 7/7：输入栏位置/留空/仅房主/未加载禁用、已有值读取、草稿不被 SSE 覆盖、切房重置、trim 保存/防连点、空串关闭、失败保留草稿重试、Ctrl+Enter、收到 greeting 的系统行渲染。真实临时游客协议验证：房主 `updateRoom({welcomeMessage:'临时验收欢迎语'})` 成功并 `roomState` 读到；清空成功并回读为 `""`；临时房已离房关闭。新成员 `welcome {id,content}` 的字段结构由同一次协议探针确认（最终客户端读取时官方 `/json.php` 连续 520，未完成最终端到端），需用户重启客户端并 `Ctrl+F5` 后用真实房主/新成员实测。
- **2026-12-27 后续（房主改为进房只读一次 + 展开面板按需刷新）**：`node --check src/accounts.js src/server.js src/public/app.js` 通过；仓库外临时 `node` 测试 **20 项通过**：后端 13 项（房主/非房主进房只读一次、后续轮询不再请求、重进/换房/身份变化重读、失败不覆盖且 30s/60s 指数退避、竞态丢弃、`refreshRoomWelcome` 强制刷新/错误码/退避中强制/STALE）、`PanelServer` 路由 1 项（`refreshWelcome` 200/400/404 透传）、前端逻辑 6 项（展开请求体、未编辑回填输入框、草稿不被覆盖、切账号/换房丢弃、连续触发只应用最新、失败提示与 `STALE` 静默）。未读取/修改真实 `config.json`/`data/`，未重启运行中的客户端；需用户自行重启客户端并 `Ctrl+F5` 刷新面板后生效。

## 2026-12-23 任务 5 补修：Cloudflare 520 导致改房间信息 / 踢人 / 转让房主失败（历史）

### 根因
- `updateRoom` 开头的 `roomJSON()` 房主预检只有一次 GET，Cloudflare 偶发 520 直接抛 `ROOM_HTTP`，后续 POST 根本没发出 → 面板报错且完全没生效；POST 遇到 520 也直接 `ROOM_UPDATE_HTTP`，即使源站已生效也误报失败。
- 踢人 / 封禁 / 解封 / 转让房主共用 `_mod → _postRoom`：按名字操作时 `findUser → roomJSON` 的 GET 同样一次 520 就失败；POST 的 520 落进 `res.status >= 400 → ROOM_POST_HTTP`，`_postRoom` 只对网络异常和 429/503 重试，`_mod` 旧 catch 的 `/RATE|HTTP 5/.test(e.code)` 匹配不到 `ROOM_POST_HTTP`。AI `/房主` 直接传 id 也走同一 POST。

### 修复（只改 `src/drrr.js`，接口/返回值/配置格式不变）
- 新增 `isTransientHttpStatus(status)`（408/425/429/5xx）、`ROOM_TRANSIENT_RETRY_DELAYS_MS = [1500, 3000, 5000]`、`DrrrClient._sleep(ms)`、`_isTransientRoomError(e)`、`_roomJSONRetry(flush, {keepRoomOnHtml, timeoutMs, retryDelaysMs})`。
  - `_roomJSONRetry` 对网络异常、`ROOM_HTML`、429/5xx（含 520）按 1.5s / 3s / 5s 退避重试，最多 4 次读取；每次内部 `roomJSON(..., {keepRoomOnHtml:true})` 保留 `this.room`，只有最终仍是 HTML 且调用方未要求保留时才清空。401/403/404 等非瞬时错误立即抛出，不重试。
- `roomJSON` 的 `ROOM_HTTP` 错误对象附带 `err.status`（仍保留原消息 `room HTTP <status>` 与 code）。
- `updateRoom`：
  - 房主预检改用 `await this._roomJSONRetry()`；`NOT_IN_ROOM` / `NOT_HOST` 语义不变，非房主不发 POST。
  - 每个设置项 POST 遇到网络异常或 5xx（先走原 429/503/纯数字/限速文案分支）先 `_roomUpdateApplied(field, value)` 回读房间状态（`_roomJSONRetry(true,{keepRoomOnHtml:true})` 对比 name/description/limit/djMode/knockLimit 是否已等于目标值）。已生效 → 按成功处理，`replies` 记 `已回读确认生效`，立即 `applyPatch` + `onRoomMetaChanged`，**不再重复 POST**。
  - 未生效才重试：5xx 按 1.5s / 3s / 5s 退避（最多 4 次 POST，耗尽抛原 `ROOM_UPDATE_HTTP`）；网络异常保持等 5s 重试（耗尽抛原 `ROOM_UPDATE_NET`）。持续失败绝不伪造成功；`room_name/room_description/room_limit` 的 200 文案校验、限速退避（10s/20s/35s）、多项之间 5s、`history_marker` 无 patch 等原语义不变。
  - `history_marker` 没有可回读字段，`_roomUpdateApplied` 直接返回 false（网络异常/5xx 仍按原有限次数重试，与旧网络重试行为一致）。
- `findUser(name, flush)` 改用 `_roomJSONRetry(flush, {keepRoomOnHtml:true})`，按名字踢/封/转让前的用户解析不再因一次 GET 520 失败。
- `_postRoom(params, {retries=2, verifyApplied=null, transientAttempt=0})`：只有显式传入 `verifyApplied` 的管理型请求才启用 5xx 回读/重试；`message` / `/me` 等普通发言仍不传，防复读的 `_sentAlready` 逻辑不变。
  - 网络异常或 5xx（含 503 先核验）先调用 `verifyApplied()`；true → 返回 `{ok:true, confirmed:true, alreadyApplied:true}`（不重复 POST）；false/null → 继续有限重试并保留原耗尽错误。
- `_mod(action, nameOrId, {retries=3})` 与 `unbanUser(id, name)` 传 `verifyApplied: () => _modVerifyApplied(action, id)`：
  - `kick`：房间 JSON 有 `users` 且目标 id 不在其中 → 已生效；
  - `ban`：`banned/bans` 列表含目标 id → 已生效；列表字段缺失且目标已不在 `users` → 按已离开判定；带列表但不在列表 → 无法确认（继续重试/报错）；
  - `new_host`：`room.host.id === 目标 id` → 已生效；仍是自己 → 未生效；其他 → 无法确认；
  - `unban`：房间 JSON 带 `banned/bans` 字段且不含目标 id → 已生效；字段缺失 → 无法确认。
  - 401/403/404 等非瞬时 HTTP 不重试、不回读，立即抛 `ROOM_POST_HTTP`。
- 影响入口：房主面板改房名/简介/人数/DJ/敲门/历史标记（`/api/room action=update`）、侧边栏踢人/封禁/解封/转让房主（`/api/mod`）、AI `/房名 /简介 /人数 /封禁 /解封 /房主`、`BanEnforcer.banUser`。`/api/*`、SSE、config/data 均无变化。

### 后续问题（2026-12-23 同日）：转让房主后侧边栏仍显示旧房主 / 自己不是房主

- **现象**：`/api/mod action=host` 或 AI `/房主` 成功后，服务器上已经是新房主，但面板侧边栏的「房主」标记 / 房主设置 / `selfIsHost` 没有立刻变化，要等下一次轮询（≥5s，遇 520 更久）；同进程同房间的其他本地账号也一样。
- **根因**：`DrrrClient.handover` 只走 `_mod('new_host')`，成功后没有更新本地 `this.room.host`，也没有调用 `onRoomMetaChanged`；`processTalk/_roomMetaPatchFromTalk` 只处理 `room-profile/new-description`，收到实时 `new-host` 事件也只显示聊天提示而没有改 `room.host`。侧边栏完全依赖 `snapshot().room.host / selfIsHost`，所以只能等下一轮 `roomJSON` 覆盖。
- **修复**：
  - `DrrrClient.handover(nameOrId)` 在 `_mod` 成功后立即调用 `_applyLocalHostAfterHandover(nameOrId)`：优先从当前 `this.room.users` 取目标成员完整资料（id/name/icon/tripcode/device），不再等轮询；找不到目标时用 `_roomJSONRetry(true,{keepRoomOnHtml:true})` 回读一次房间状态再找；仍找不到且传入的是 32 位 ID 时先用该 ID 占位（`name:''`），让 `host.id` 立刻正确，下一轮轮询补全资料；随后写回 `this.room.host` 并调用 `onRoomMetaChanged({host})` → 既有 `AccountManager.applyRoomMetaChange` 立即更新本账号 + 同房间其他本地账号并 `pushState/accountsChanged`。
  - 失败时（403、耗尽重试、网络/限流错误）不会执行本地更新，不会伪造成功。
  - `accounts.js _roomMetaPatchFromTalk(raw)` 新增 `new-host`：取 `raw.from`（DRRR 系统事件 `{1} is a new host.` 的 from 即新房主）生成 `{host:{id,name,icon,tripcode,device}}`；`processTalk` 开场现有的 `_applyRoomMetaPatch + manager.applyRoomMetaChange(...,{skipSource:true})` 自动让源账号和同房间本地账号立即刷新。只在实时新 talk 路径处理（进房 baseline 历史走 `_loadRoomHistory`，不会用旧 `new-host` 覆盖当前房主）。
  - 面板 `memberAction('host')` 的 `setTimeout(refreshState,800)` 现在会读到已更新的 `client.room.host`，不会再拉回旧房主；未改任何前端/API/SSE 字段。
- **本次测试点（临时假对象 + 原型方法测试，已清理）**：handover 普通 200 后本地 host 立即换新房主并回调 host patch；handover 520 回读确认后同样立即更新；403 失败不改 host 不回调；目标暂时不在本地 users 时回读一次补全；回读仍找不到时用 32 位 ID 占位；`_roomMetaPatchFromTalk` 的 `new-host` 转换/缺失 id/其他类型不误判；`AccountManager.applyRoomMetaChange({host})` 同步源账号与同房间本地账号并推送、不同房间不变；`skipSource` 事件路径也更新。

### 本次测试点（临时 stub 测试，已清理）
- `updateRoom`：预检 GET 连续 520 后重试成功；POST 520 但回读已生效不重发（`replies=['已回读确认生效']`）；POST 520 未生效退避重试成功；持续 520 共 4 次 POST 后 `ROOM_UPDATE_HTTP` 且 `room` 保持原值；网络异常回读已生效成功；非房主 `NOT_HOST`、401 `ROOM_HTTP` 均 1 次调用不重试。
- `_roomJSONRetry`：520/网络异常重试期间保留 `this.room`；最终 HTML 在默认调用下清空 `room`、`keepRoomOnHtml:true` 时保留；延时序列 [1500,3000,5000]。
- `kick`：按名字的 GET 520 重试后成功；POST 520 回读目标已离开即成功且不重发；回读仍在房间时退避重发 POST 成功。
- `handover`：POST 520 回读 `host.id` 已变目标即成功不重发；持续 520 且仍是自己 → 4 次 POST 后 `ROOM_POST_HTTP`。
- `ban`/`unbanUser`：POST 520 回读封禁列表确认生效；`ban` 持续 520 耗尽报错；403 立即失败不重试不回读；`findUser` GET 520 重试；`unbanUser` 429 重试仍携带 `verifyApplied`。

## 问题背景（2026-12-22 修复；历史）
房主修改房名/简介后曾「同步很慢」：
1. `DrrrClient.updateRoom` 只返回 `{changed,replies}`，没有写回本地 `this.room`；`AccountRuntime.snapshot()` 仍发旧值。
2. 前端 `saveHostSettings` 乐观改 `S.state.room`，随后 1500ms/5000ms `refreshState()` 拿 `/api/state` 旧快照把值盖回旧值；要等下一轮轮询（`pollIntervalMs` 最小 5000ms，当前默认 12000ms）。
3. `processTalk` 对 `new-description`/`room-profile` 事件只当普通 talk，未应用新资料；同进程同房间其他账号也只能等各自轮询。
4. 多项一起改时，`updateRoom` 在最后一项后仍等待 5s 才返回。

## 修复后的完整链路
```
房主面板/指令 update
→ DrrrClient.updateRoom({name|description|limit|djMode|knockLimit|historyMarker})
   - ensureSession + _roomJSONRetry 校验 host id == profile.id，否则 NOT_HOST（GET 遇 520/5xx/网络/HTML 有限退避重试）
   - 逐项 POST /room/?ajax=1&api=json，200 文本匹配 accepted（见下）
   - POST 遇 520 等 5xx/网络异常：_roomUpdateApplied 回读确认已生效则按成功处理；未生效才有限退避重试
   - 每项成功后更新 this.room 字段 + 调用 opts.onRoomMetaChanged(patch)
→ AccountRuntime 构造 DrrrClient 时注入回调 → AccountManager.applyRoomMetaChange(source, patch)
   - source._applyRoomMetaPatch(patch)（source 自己）
   - 遍历 manager.runtimes：同一 colorRoomId(room) 的其他本地账号 rt._applyRoomMetaPatch(patch)
   - accountsChanged() 刷新账号列表 roomName
→ 每个 rt._applyRoomMetaPatch:
   - _applyRoomMetaPatchToRoom(room, patch)：只改内存对象字段（name/description/limit/djMode/knockLimit/host）
   - _lastRoomMetaPatch 合并、_roomMetaRev++、更新 activeRoomName/聊天索引房间名
   - pushState() → PanelServer.broadcast(accountId,'state', snapshot()) 立刻 SSE
→ 前端 onState 立即渲染；之后 refreshState 也拿到新值，不再回退
```
- **收到事件时**：`processTalk(t, room)` 去重后、`self` 丢弃之前调用 `_roomMetaPatchFromTalk(t)`：
  - `new-description`：取 `raw.description`，或 `raw.profile.description`，或 `raw.room.description` → `{description}`。
  - `room-profile`：`p = raw.profile && typeof object ? {...raw, ...raw.profile} : raw`，取 `name`（非空 trim）、`description`、`limit`（有限数字）、`host`（有 id 时）。
  - 应用后 `manager.applyRoomMetaChange(rt, patch, {skipSource:true})` 通知同房间其他本地账号（源账号已应用）。
- **轮询竞态保护**：`pollOnce()` 在 `roomJSON` 前记录 `_roomMetaRev`；等待期间 rev 变化（刚本地修改/事件到达）→ 丢弃可能旧快照并立即重取，最多初次+2 次重试；仍冲突则把 `_lastRoomMetaPatch` 合并回 `data.room`。正常无冲突轮询仍以服务器 room 为准（外部网页/其他客户端修改能在下一轮生效）。
- **AI 主人指令** `/房名 /简介 /人数` 走同一 `client.updateRoom`，自动回调/即时推送；`requestStateRefresh` 保留为原有刷新。

## API / 返回
- `DrrrClient.updateRoom` 返回 `{changed:string[], replies:string[], patch:object}`（新增 `patch`）。`changed` 字段名 `room_name/room_description/room_limit/dj_mode/knock_limit/history_marker/welcome_message/forbidden_keyword`；`patch` 可含 `name/description/limit/djMode/knockLimit/welcomeMessage/forbiddenKeyword`。
- `POST /api/room {action:'update', accountId?, name?, description?, limit?, djMode?, knockLimit?, historyMarker?, welcomeMessage?, forbiddenKeyword?}` → `rt.roomActions.updateRoom`（统一执行层，见 [`room-actions.md`](room-actions.md)）；成功 `{ok:true, ...r}`（含 changed/replies/patch），失败 400 `{ok:false, code, error, changed?, partial?}`。
- 前端 `saveHostSettings(kind, rawValue)`：`name/limit/description/welcome/dj/knock/history-marker`；保存中 `S.hostSaving` 防并发；`uiConfirm`/inline edit 语义保持。成功后乐观写 `S.state.room` 并渲染（`renderTopRoom/renderRoomInfo/renderHostOptions`，后者同步 `renderHostGreeting`），`setTimeout(refreshState,1500/5000)` 保留。
- 前端 SSE：`/api/stream?account=<id>` 的 `state` 事件由 `onState` 处理，立即看到房名/简介/人数；`talk` 事件由后端 `processTalk` 发出（`new-description` 仍显示为系统消息，`room-profile` 按现有流程）。

## 要保留的校验 / 语义
- `updateRoom` 初始 `roomJSON()` 需在房间且 host 是你，否则 `NOT_HOST`；限流处理：HTTP 429/503、纯数字文本、/slow down|too fast|太快|等一会/i → 按 10s/20s/35s 等待重试（4 次）后 `RATE_LIMITED`；200 响应文本 `room_name/room_description/room_limit` 必须匹配 `/modified|changed/i`，否则 `ROOM_UPDATE_REJECTED`；网络异常等待 5s 重试（最多 4 次），失败 `ROOM_UPDATE_NET`；HTTP ≥400 `ROOM_UPDATE_HTTP`。
- 2026-12-23 起：初始预检为 `_roomJSONRetry`（1.5/3/5s 重试）；POST 的网络异常/5xx 先回读，已生效直接成功、未生效再按原节奏有限重试；持续 5xx 最终仍为 `ROOM_UPDATE_HTTP`、持续网络异常仍为 `ROOM_UPDATE_NET`；429/503/限速文案分支与上面一致。
- 多项之间仍等 5s，**只在非最后一项后等**；`history_marker` 不产生房间资料 patch。
- `_applyRoomMetaPatchToRoom` 只接受预期类型（name 非空字符串 trim、description 字符串、limit 有限数、djMode/knockLimit 布尔、host 对象带 id），不能把无关 talk 字段写进 room。
- 不同房间账号不受影响（按 `colorRoomId(rt.client.room)` 比对）；`register` 的 `activeRoomName/chatIndex.rooms[key].name` 同步更新。
- `_roomMetaRev` 只增；`_lastRoomMetaPatch` 保留最近本地 patch；不要在正常轮询无冲突时用它覆盖服务器。
- SSE 推送在 `onRoomMetaChanged` 中同步触发，可能早于 HTTP `/api/room` 响应到达前端；前端应幂等处理（onState 直接覆盖、响应再写相同值）。

## 2026-12-26 房间管理动作统一执行层
- 新增 [`room-actions.md`](room-actions.md)：`AccountRuntime.roomActions`（`src/room-actions.js` 的 `RoomActions`）成为房间动作唯一执行入口。面板 `/api/room update`、房间预设 apply、`/api/mod`、AI 主人指令、Bot 自定义事件、脏话安保、黑名单扫描/进房封锁均调用它。
- `RoomActions.updateRoom` 只做字段校验/归一化和结果包装，真正的会话、房主权威预检、限速退避、5xx 回读确认与即时房间资料同步仍由 `DrrrClient.updateRoom` 负责；两者不重复实现重试。
- 新增字段校验在方法入口完成：房名 trim 非空≤20、简介 trim≤1000、人数整数 2–50、DJ/限制敲门为布尔、历史标记 true；`EMPTY_UPDATE`、`NOT_HOST`、`NOT_IN_ROOM` 等稳定错误码返回给入口，`room-metadata-sync` 原有的 520/回读语义保持不变。
- `DrrrClient.updateRoom` 返回的 `changed/replies/patch` 原样进入 RoomActions 结果；多项中途失败时补 `changed`（已匹配当前房间字段）+ `partial:true`。`onRoomMetaChanged` → `applyRoomMetaChange` 的即时同步链路未改。

## 2026-12-26 房主自己的房间修改记录读不到
- **现象**：房主在 Denpara 修改房间名/简介/房间资料后，同房间其他本地账号的聊天记录能看到修改事件，但房主自己的聊天记录/查看器里没有自己的修改信息；重新进房载入历史时也看不到。
- **根因**：`new-description`/`room-profile` 原本没有列进 `SELF_VISIBLE_EVENT_TYPES`，`processTalk` 在 `if (talk.self)` 里当普通自身回显丢弃（房间状态已在 `_roomMetaPatchFromTalk` 更新，所以侧栏房名/简介正常，但聊天记录没有事件）；`_loadRoomHistory` 对 `talk.self` 一律跳过且 `HISTORY_SKIP_TYPES` 把 `room-profile` 当噪音；`room-profile` 原始正文常为空或 `[room-profile]`，无发送者时没有可读修改内容。
- **修复**：`accounts.js` 将 `new-description`/`room-profile` 加入 `SELF_VISIBLE_EVENT_TYPES`，自己的房间修改事件走既有 `recordOnly+history` 路径写入自己的聊天记录并推送面板，不触发 AI/指令/音乐/自定义事件；新增 `HISTORY_SELF_VISIBLE_TYPES` 允许自己的这两类事件进入 `_loadRoomHistory`（其他自身普通消息仍跳过），并从 `HISTORY_SKIP_TYPES` 移除 `room-profile`；`talk.js` 新增 `roomProfileFields/roomProfileSummary`，`buildDisplayMessage/normalizeTalk` 为 `new-description` 空正文与 `room-profile`（嵌套 profile/平铺字段/旧占位）生成可读中文摘要；前端 `SYSTEM_TYPES` 加入 `room-profile`，无发送者的房间资料事件按系统行显示。`/api/*`、SSE 字段、配置与记录格式不变。
- **验证（临时目录/假房间，未连真实 DRRR、未用真实 `config.json`/`data/`）**：`node --check src/talk.js src/accounts.js src/public/app.js` 通过；临时 Node 假数据测试通过：模板/空正文 `new-description`、嵌套/平铺/占位 `room-profile`、已本地化文案稳定；`AccountRuntime.processTalk` 自己的 `new-description`/`room-profile` 推送 talk、写入 `self:true` 聊天记录并同步房间资料；`_loadRoomHistory` 保留自己的房间修改历史与其他账号的房间修改事件，自己的普通历史消息仍跳过。需用户自行重启客户端并 `Ctrl+F5` 刷新面板后生效。

## 相关测试点（历史测试已清理，可按同样场景重写）
- `DrrrClient.updateRoom`：stub `_fetch/_text/roomJSON/ensureSession`，改房名/简介/清空简介各 1 次 POST 后本地 `room` 立即变、回调收到 patch；多项只等待一次；非房主拒绝且不改。
- `AccountManager`（临时 root+假 config）：两账号同房、一账号不同房；调用 `applyRoomMetaChange` 后同房两者 `room/snapshot/pushState` 新值，不同房不变；`processTalk` 的 new-description/room-profile 同样；重复事件 id 去重。
- `pollOnce` 竞态：stub `client.roomJSON` 第一次返回旧快照同时触发本地 patch → 应重取；连续旧快照三次 → 合并本地最新 patch；正常轮询无冲突仍接受服务器外部修改。
- 转让房主即时同步（2026-12-23 补）：本账号/同房间本地账号的 `room.host` 在 `handover` 返回前已变为新房主，`snapshot().room.host`、`selfIsHost`、侧边栏「房主」标记立即正确；实时 `new-host` 事件同样即时更新。
- 临时游客探针曾验证 `room_name`/`room_description` 成功返回 `Room name is modified.`/`Room description is modified.`；探针期间没有捕获到改名/改简介的实时 socket `new-talk`，所以同进程其他账号必须靠 `applyRoomMetaChange` 主动同步。测试后需离房并清理临时文件。
- 2026-12-23 的 520 补修另见文首测试点（14 项 stub 回归全部通过）；不会读取/打印真实 token，不重启正在运行的客户端。
- 修改后：`node --check src/drrr.js src/accounts.js`；不要用真实账号/正在运行服务。