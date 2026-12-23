# 功能卡：房间资料即时同步（房名 / 简介 / 人数等）

## 2026-12-23 任务 5 补修：Cloudflare 520 导致改房间信息 / 踢人 / 转让房主失败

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

## 问题背景（2026-12-22 修复）
房主修改房名/简介后曾「同步很慢」：
1. `DrrrClient.updateRoom` 只返回 `{changed,replies}`，没有写回本地 `this.room`；`AccountRuntime.snapshot()` 仍发旧值。
2. 前端 `saveHostSettings` 乐观改 `S.state.room`，随后 1500ms/5000ms `refreshState()` 拿 `/api/state` 旧快照把值盖回旧值；要等下一轮轮询（`pollIntervalMs` 最小 5000ms）。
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
- `DrrrClient.updateRoom` 返回 `{changed:string[], replies:string[], patch:object}`（新增 `patch`）。`changed` 字段名 `room_name/room_description/room_limit/dj_mode/knock_limit/history_marker`；`patch` 可含 `name/description/limit/djMode/knockLimit`。
- `POST /api/room {action:'update', accountId?, name?, description?, limit?, djMode?, knockLimit?, historyMarker?}` → `{ok:true, ...r}`（含 changed/replies/patch）。
- 前端 `saveHostSettings(kind, rawValue)`：`name/limit/description/dj/knock/history-marker`；保存中 `S.hostSaving` 防并发；`uiConfirm`/inline edit 语义保持。成功后乐观写 `S.state.room` 并渲染（`renderTopRoom/renderRoomInfo/renderHostOptions`），`setTimeout(refreshState,1500/5000)` 保留。
- 前端 SSE：`/api/stream?account=<id>` 的 `state` 事件由 `onState` 处理，立即看到房名/简介/人数；`talk` 事件由后端 `processTalk` 发出（`new-description` 仍显示为系统消息，`room-profile` 按现有流程）。

## 要保留的校验 / 语义
- `updateRoom` 初始 `roomJSON()` 需在房间且 host 是你，否则 `NOT_HOST`；限流处理：HTTP 429/503、纯数字文本、/slow down|too fast|太快|等一会/i → 按 10s/20s/35s 等待重试（4 次）后 `RATE_LIMITED`；200 响应文本 `room_name/room_description/room_limit` 必须匹配 `/modified|changed/i`，否则 `ROOM_UPDATE_REJECTED`；网络异常等待 5s 重试（最多 4 次），失败 `ROOM_UPDATE_NET`；HTTP ≥400 `ROOM_UPDATE_HTTP`。
- 2026-12-23 起：初始预检为 `_roomJSONRetry`（1.5/3/5s 重试）；POST 的网络异常/5xx 先回读，已生效直接成功、未生效再按原节奏有限重试；持续 5xx 最终仍为 `ROOM_UPDATE_HTTP`、持续网络异常仍为 `ROOM_UPDATE_NET`；429/503/限速文案分支与上面一致。
- 多项之间仍等 5s，**只在非最后一项后等**；`history_marker` 不产生房间资料 patch。
- `_applyRoomMetaPatchToRoom` 只接受预期类型（name 非空字符串 trim、description 字符串、limit 有限数、djMode/knockLimit 布尔、host 对象带 id），不能把无关 talk 字段写进 room。
- 不同房间账号不受影响（按 `colorRoomId(rt.client.room)` 比对）；`register` 的 `activeRoomName/chatIndex.rooms[key].name` 同步更新。
- `_roomMetaRev` 只增；`_lastRoomMetaPatch` 保留最近本地 patch；不要在正常轮询无冲突时用它覆盖服务器。
- SSE 推送在 `onRoomMetaChanged` 中同步触发，可能早于 HTTP `/api/room` 响应到达前端；前端应幂等处理（onState 直接覆盖、响应再写相同值）。

## 相关测试点（历史测试已清理，可按同样场景重写）
- `DrrrClient.updateRoom`：stub `_fetch/_text/roomJSON/ensureSession`，改房名/简介/清空简介各 1 次 POST 后本地 `room` 立即变、回调收到 patch；多项只等待一次；非房主拒绝且不改。
- `AccountManager`（临时 root+假 config）：两账号同房、一账号不同房；调用 `applyRoomMetaChange` 后同房两者 `room/snapshot/pushState` 新值，不同房不变；`processTalk` 的 new-description/room-profile 同样；重复事件 id 去重。
- `pollOnce` 竞态：stub `client.roomJSON` 第一次返回旧快照同时触发本地 patch → 应重取；连续旧快照三次 → 合并本地最新 patch；正常轮询无冲突仍接受服务器外部修改。
- 转让房主即时同步（2026-12-23 补）：本账号/同房间本地账号的 `room.host` 在 `handover` 返回前已变为新房主，`snapshot().room.host`、`selfIsHost`、侧边栏「房主」标记立即正确；实时 `new-host` 事件同样即时更新。
- 临时游客探针曾验证 `room_name`/`room_description` 成功返回 `Room name is modified.`/`Room description is modified.`；探针期间没有捕获到改名/改简介的实时 socket `new-talk`，所以同进程其他账号必须靠 `applyRoomMetaChange` 主动同步。测试后需离房并清理临时文件。
- 2026-12-23 的 520 补修另见文首测试点（14 项 stub 回归全部通过）；不会读取/打印真实 token，不重启正在运行的客户端。
- 修改后：`node --check src/drrr.js src/accounts.js`；不要用真实账号/正在运行服务。
