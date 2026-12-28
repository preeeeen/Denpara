# 功能卡：房间管理动作执行层（`RoomActions`）

> 服务/入口见 [server-api.md](server-api.md)，协议与 520 重试见 [room-metadata-sync.md](room-metadata-sync.md)，房间预设见 [room-presets.md](room-presets.md)，AI 指令与自定义事件见 [ai-chat.md](ai-chat.md)、[bot-custom-events.md](bot-custom-events.md)。

## 定位与边界
- `src/room-actions.js` 的 `RoomActions` 是**房间管理动作唯一执行层**：统一执行 `updateRoom / kick / ban / unban / handover`，并统一字段校验、目标身份解析、房主/保护规则、封禁冷却和状态通知。
- **只收敛执行，不合并入口**：面板、主人指令、自定义事件、保安、黑名单扫描各自保留触发/权限/确认/回复文案；入口拿到结构化结果后自己决定回执、日志和落盘。
- **协议层不动**：`src/drrr.js` 仍负责会话、PoW、429/5xx 退避、写入后回读确认和本地房间/房主同步。`RoomActions` 不重新实现这些重试。
- **不负责**：本地黑名单的文本编辑/整表保存（仍是 `BanList` + `/api/banlist`）、AI 回复/记忆/触发规则、前端弹窗和 toast。

## 装配与依赖
- `AccountManager` 为每个 `AccountRuntime` 创建唯一实例：`this.roomActions = new RoomActions({client, banlist, isWhitelisted, getChatLogs, log, requestStateRefresh})`，并传给 `AIBrain`；`AIBrain` 单独构造且未注入时会创建一个兼容默认实例。
- `client`：`DrrrClient`；`banlist`：账号 `BanList`；`isWhitelisted(user)`：受保护成员判断（`AIBrain.isWhitelisted` → `Members.isProtectedUser`，保护标签或主人；必须实时回调，不能拷贝配置数组）；`getChatLogs()`：当前房间聊天记录数组（切房会替换引用）；`requestStateRefresh()`：调用运行时 `pushState()`；`log`：运行时日志。
- `BanEnforcer`（`src/banlist.js`）保存扫描/命中/查找辅助，`banUser()` 委托 `roomActions.banRoomMember()`；保安、黑名单自动封禁、主人指令、面板和自定义事件的封禁最终都汇入同一执行方法。

## 方法契约
| 方法 | 作用 | 关键行为 |
|---|---|---|
| `updateRoom(patch, {source})` | 房间名/简介/人数/DJ/限制敲门/历史标记/房主原生打招呼/名称违禁词 | 归一化并校验：名称 trim 非空≤20、简介 trim≤1000、`welcomeMessage` trim≤140（可为空串，空串表示关闭；超限 `BAD_ROOM_WELCOME`）、`forbiddenKeyword` 必须是字符串，trim 后为空或 2–20 字符（`BAD_ROOM_FORBIDDEN_KEYWORD`）、人数整数 2–50；`undefined/null` 视为未提供；无字段返回 `EMPTY_UPDATE`；不在房间 `NOT_IN_ROOM`；非房主 `NOT_HOST`；调 `client.updateRoom(normalized)`，返回 `changed/replies/patch`；多项中失败时把已匹配当前房间的字段（含 `welcome_message`/`forbidden_keyword`，仅当房间内存值已等于目标）放进 `changed` + `partial:true` |
| `kickMember(target, {source})` | 踢出成员 | 解析目标、检查保护规则后调 `client.kick(id || name)`；`finally` 推送一次状态。**仅 `source === 'ui'`（面板手动踢）** 可覆盖白名单保护（`_protectReason(target, { allowWhitelist: true })`）：白名单成员仍可被房主手动踢出，白名单条目不删除；自己 / 官方管理员仍被拦截。其他 source 与 `banRoomMember` 不传 allowWhitelist |
| `banRoomMember(target, {source, reason})` | 仅执行房间封禁 | 解析目标、检查保护规则、同一目标封禁冷却（默认 30s）、调 `client.ban(id || name)`；成功后用 `banlist.remember(id,name)` 记 ID↔名字；`finally` 推送状态 |
| `unbanRoomMember(target, {source})` | 解封房间成员 | 解析出 `id` + `name` 后调 `client.unbanUser(id,name)`（封禁中的人通常不在成员列表，不能用 `_mod(name)`）；缺 ID/名字分别返回 `ID_NOT_FOUND`/`NAME_NOT_FOUND` |
| `transferHost(target, {source})` | 转让房主 | 检查房主与目标，拒绝目标已是房主 `ALREADY_HOST`；调 `client.handover(id || name)`，由 DrrrClient 立即更新本地 `room.host` 并通知同房间账号 |
| `resolveIdentity(value)` / `findRoomUser(raw)` / `roomBanned(room)` | 身份与房间名单查询 | 解析顺序：房间成员 → 房间封禁列表 → 本地名单已知 ID/名字 → 当前聊天记录；兼容对象 `{id,name,tripcode}` 和字符串 |
| `isHost(room)` | 当前是否房主 | 比较 `client.profile.id` 与 `room.host.id` |

## 结果与错误码
- 成功：`{ok:true, code:'OK', changed:[...], error:'', target?:{id,name}, room?:{applied:true,action}, replies?, patch?, source}`；可选 `target/local/partial` 随方法返回。
- 失败：`{ok:false, code, error, target?, changed?, partial?}`，不抛普通业务异常给调用方。
- 稳定错误码至少覆盖：`NOT_IN_ROOM`、`NOT_HOST`、`EMPTY_UPDATE`、`BAD_ROOM_NAME`、`BAD_ROOM_DESC`、`BAD_ROOM_WELCOME`、`BAD_ROOM_FORBIDDEN_KEYWORD`、`BAD_LIMIT`、`USER_NOT_FOUND`、`SELF_TARGET`、`ADMIN_PROTECTED`、`WHITELISTED`、`COOLDOWN`、`ID_NOT_FOUND`、`NAME_NOT_FOUND`、`ALREADY_HOST`、`ROOM_ACTION_FAILED`；DrrrClient 的原始 `code`（如 `ROOM_UPDATE_HTTP`、`ROOM_UPDATE_REJECTED`、`RATE_LIMITED`、`USER_NOT_FOUND`）原样透传。
- 调用方自己决定文案：AI 成功/失败回复仍由 `AIBrain._sendCommandResult/_sendCommandFailure` 处理；自定义事件/保安只记自己的日志；HTTP 路由只做状态码和 JSON 包装。

## 保护规则与语义
- 踢/封统一保护：**自己、官方管理员（DRRR_ADMINS tripcode）、受保护成员（成员表 `protect` 或 `master` 标签）** 不可被踢/封；转让房主不套用封禁保护。例外：面板手动踢出（`/api/mod {action:'kick'}` → `source:'ui'`）时 `allowWhitelist` 只跳过一次白名单保护，规则仅作用于 `kickMember`；手动封禁、保安、自定义事件、黑名单扫描、`/封禁` 指令仍返回 `WHITELISTED`。`_protectReason(target, {allowWhitelist})` 的 self / admin 判断始终优先，不会被覆盖。
- 本地黑名单与房间封禁保持分离：`banRoomMember` 不自动写 `BanList` 名单；主人 `/封禁` 仍先 `BanList.addUser`，若目标是房间成员且自己是房主再调用 `banRoomMember`；`/解封` 同理先删本地名单，再按需调用 `unbanRoomMember`。聊天卡「加入黑名单」只写本地名单，不直接调房间接口。
- 封禁冷却默认 30 秒/目标，由执行层统一持有；`banCooldownMs=0` 可在测试/特殊调用关闭。
- 状态推送：`kick/ban/unban` 在尝试实际请求后 `finally` 调一次 `requestStateRefresh()`；`updateRoom` 和 `transferHost` 的成功状态由 DrrrClient 的 `onRoomMetaChanged` 即时同步，不能重复伪造成功或重复 POST。

## 入口映射
- 面板房主编辑 `/api/room action:'update'`（含 `welcomeMessage` 房主原生打招呼与 `forbiddenKeyword` 名称违禁词）、成员操作 `/api/mod`、房间预设 `/api/room/presets action:'apply'` → 各自调用 `rt.roomActions`。
- AI `/房名 /简介 /人数 /房主 /封禁 /解封` → `AIBrain._roomSetting/_handoverHost/_handleBanCommand` 调用 `roomActions`；回复模板/失败开关不变。
- 自定义事件 `room-name/room-desc/room-limit/kick/ban/unban/handover` → `_executeCustomEventAction` 调 `roomActions`；事件防循环抑制仍在 AIBrain。
- 脏话安保升级动作、黑名单进房/发言封锁、`BanEnforcer.scan` → 均通过 `BanEnforcer.banUser` 委托 `roomActions.banRoomMember`/扫描。

## 测试点
- 用临时假 `client`/`banlist`/`isWhitelisted`/`getChatLogs` 验证：字段校验（含 `welcomeMessage` trim/140 上限/空串关闭/非字符串拒绝；`forbiddenKeyword` trim/空串关闭/2–20 边界/非字符串拒绝）、非房主、部分失败（含已写入房间的 `welcome_message`/`forbidden_keyword`）、身份解析（房间成员/封禁列表/本地记录/聊天记录）、白名单/管理员/自己保护、冷却、`unbanUser(id,name)`、房主移交、通知次数、`BanEnforcer` 委托。
- 用临时 `AIBrain` 假对象验证主人指令（成功/失败/查询/无权限）、自定义事件各动作、保安动作仍保持原回执/日志；`PanelServer` 假 manager + 随机端口验证 `/api/mod`、`/api/room update`、`/api/room/presets apply` 走执行层且返回结构兼容。
- 不读取真实 `config.json`/`data/`、不连真实 DRRR；改动文件用 `node --check`，临时测试文件跑完删除。