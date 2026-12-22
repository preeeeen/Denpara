# 功能卡：房间资料即时同步（房名 / 简介 / 人数等）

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
   - ensureSession + roomJSON 校验 host id == profile.id，否则 NOT_HOST
   - 逐项 POST /room/?ajax=1&api=json，200 文本匹配 accepted（见下）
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
- 多项之间仍等 5s，**只在非最后一项后等**；`history_marker` 不产生房间资料 patch。
- `_applyRoomMetaPatchToRoom` 只接受预期类型（name 非空字符串 trim、description 字符串、limit 有限数、djMode/knockLimit 布尔、host 对象带 id），不能把无关 talk 字段写进 room。
- 不同房间账号不受影响（按 `colorRoomId(rt.client.room)` 比对）；`register` 的 `activeRoomName/chatIndex.rooms[key].name` 同步更新。
- `_roomMetaRev` 只增；`_lastRoomMetaPatch` 保留最近本地 patch；不要在正常轮询无冲突时用它覆盖服务器。
- SSE 推送在 `onRoomMetaChanged` 中同步触发，可能早于 HTTP `/api/room` 响应到达前端；前端应幂等处理（onState 直接覆盖、响应再写相同值）。

## 相关测试点（历史测试已清理，可按同样场景重写）
- `DrrrClient.updateRoom`：stub `_fetch/_text/roomJSON/ensureSession`，改房名/简介/清空简介各 1 次 POST 后本地 `room` 立即变、回调收到 patch；多项只等待一次；非房主拒绝且不改。
- `AccountManager`（临时 root+假 config）：两账号同房、一账号不同房；调用 `applyRoomMetaChange` 后同房两者 `room/snapshot/pushState` 新值，不同房不变；`processTalk` 的 new-description/room-profile 同样；重复事件 id 去重。
- `pollOnce` 竞态：stub `client.roomJSON` 第一次返回旧快照同时触发本地 patch → 应重取；连续旧快照三次 → 合并本地最新 patch；正常轮询无冲突仍接受服务器外部修改。
- 临时游客探针曾验证 `room_name`/`room_description` 成功返回 `Room name is modified.`/`Room description is modified.`；探针期间没有捕获到改名/改简介的实时 socket `new-talk`，所以同进程其他账号必须靠 `applyRoomMetaChange` 主动同步。测试后需离房并清理临时文件。
- 修改后：`node --check src/drrr.js src/accounts.js`；不要用真实账号/正在运行服务。
