# 功能卡：定时播报 / 欢迎送别插嘴 / 安保 / 主人与名单

## 定时播报（独立于 AI 引擎，bot 与 chat 均可用）
- 代码：`src/ai.js` 的 `_renderSchedule(tpl)`、`_nextScheduleAt(mode,intervalMin,jitterMin)`、`checkHourlyBroadcast()`；由 `AccountRuntime._startScheduleTicker()` 启动的本地 5 秒定时器经 `_checkScheduledTasks()` 调用（所有 online 且在房的账号；不要求 AI enabled；不再由 `pollOnce` 触发，因此房间轮询 12 秒/失败退避不会拖慢定时播报）。
- 配置 `accounts[].ai`：`toggles.hourly`、`hourlyMode`（`fixed` 本地零点起固定网格 / `interval` 间隔+随机抖动）、`hourlyStyle`（`normal` 普通大字 / `quiet` loudness=3 小字 / `action` `/me` 动作消息；默认 bot `quiet`、chat `normal`，旧配置缺字段时按旧 `meMode` 语义迁移）、`hourlyIntervalMin`（≥1）、`hourlyJitterMin`（≥0）、`hourlyMessages[]`（内容池；旧 `prompts.hourly`/`hourlyIntervalMin`/`toggles.hourly` 兼容迁移，见 `config.js normalizeAccountConfig`）。
- 行为：池中随机且尽量不与 `_lastHourlyMessage` 连续重复；占位符 `{time}`/`{cn_time}`/`{hour}`/`{minute}`/`{weekday}`；`_resolveHourlyStyle()` 取 `hourlyStyle`，`normal`/`quiet` 用 `sendAsBot(text,{forceQuiet:style==='quiet'})`，`action` 给内容加 `/me ` 前缀（已有 `/me` 不重复加）后走 `sendAsBot` 的原生命令路径；不再跟随 `ai.meMode`，也不再走旧 `sendMeAsBot`（bot 与 chat 相同）。调度状态 `_schedNextAt/_schedSig/_lastHourlyMessage` 为每个 `AIBrain` 实例独占。
- 配置保存：bot 走「Bot 配置」定时播报区的自动保存（`readScheduleFieldsPayload()`，含 `hourlyStyle`）；chat 走「定时播报」模块 `saveConfigModule('schedule')`；`ai` 预设保存不包含播报字段（这是既有设计）。
  - 两者表单字段共用 `buildScheduleFields` / `readScheduleFieldsPayload`（含 `#cfg-schedule-style` 三选一），校验规则不变；旧预设的 `guard`/`bannedWords` 在 `_preparePresetAi` 中忽略。

## 欢迎 / 送别 / 主动插嘴 / 自适应
- 代码：`src/ai.js handleTalk` 中 `join/leave` 分支调用 `_welcome(guestName,isRejoin)`/`_farewell(guestName)`；主动插嘴基于 `interjectChance`（0–100）+ `interjectAdaptive`（默认 true）：每 5 条未 @ 的真人消息掷骰，`_humanMsgTimes` 3 分钟窗口，`_activityFactor(rate)=1/(1+(rate/8)^2)`，effective = 基础概率×factor；`logLine('📈 活跃度 ...')`。
- 配置：`ai.toggles.{welcome,leave,interject,hourly,guard}`、`ai.prompts.{welcome,farewell,interject}`、`ai.interjectChance`、`ai.interjectAdaptive`、`ai.nicknames`、`ai.masterTripcode`；`ai.autoSend`/`ai.enabled` 总开关。进房/重连 `resetInterjectActivity()` 清窗口。
- `_welcome`/`_farewell` 受 `aiEnabled`、`autoSend`、`_activeAis().length` 约束；后台任务默认用第一个启用的 AI（`_primaryAi`），不要一次刷多个模型。
- 面板：bot 的 AI 行为位于「AI 配置 → 行为」子页签（`app.js buildAiBehaviorBars`，点灯即时 `saveFeatureToggle` → `/api/ai action:'save'`；提示词/概率/时间随主「保存 AI 配置」`saveConfigModule('ai')` 一起保存）；其中轻言轻语只控制 AI 回复、欢迎/送别、插嘴、指令自定义回复等自动消息，不控制定时播报（定时播报在「Bot 配置 → 定时播报」用 `#cfg-schedule-style` 选 `normal`/`quiet`/`action`，随该区自动保存）。chat 的原「功能」模块已移除，其轻言轻语改为「定时播报」里的同一 `#cfg-schedule-style`，随「保存定时播报」保存。脏话安保不再属于 AI 行为（在「Bot 配置」用普通 checkbox `#cfg-bot-guard` + `#cfg-banned`，同样自动保存）。AI 预设保存收集 AI 行为开关/提示词/概率/时间，但不含 `guard`/`bannedWords`（见预设设计）。

## 安保 / 违禁词 / 黑名单
- `src/ai.js`：`_guardState()`、`_guard(from,text)`、`_executeGuardAction(name,id,reason)`（实际踢/封委托 `this.roomActions.kickMember/banRoomMember`）、`_recordLeave/_checkRejoin`；`handleTalk` 在 `banEnforcer && banlist.has(from).hit` 时对 join/message/me 自动封禁（主人、官方管理员、白名单不封）；`_roomBanned(room)` 读房间 banned 列表（委托 `roomActions.roomBanned`）。
- `src/banlist.js`：`BanList`（`names`/`ids`/`lines`/`snapshot`、`has(user)`、`add/remove/set`、`addUser({id,name})`、`removeUser({id,name})`、`remember` 等，文件 `data/accounts/<id>/banlist.json`）；`addUser`/`removeUser` 可同时写入/移除名字与已知 32 位 ID（ID 非法/二者皆空返回 `ok:false`），`addUser` 名字与 ID 都有效时同时记入 `known`；`BanEnforcer`（`isHost(room)`、`banUser(user,reason)` 等，由 `AIBrain` 构造时创建，`this.banEnforcer`；构造接收 `roomActions`，`banUser` 委托 `roomActions.banRoomMember`，`scan` 仍逐个走它）。
- **黑名单扫描时机（2026-12-27）**：`AIBrain.enforceBanlist(room)` 不再在 `pollOnce` 中调用，改由 `AccountRuntime._checkScheduledTasks()` 每 5 秒用当前 `client.room` 触发（online 且在房）；新成员的 `join/message/me` 仍由 `handleTalk` 即时检查并封禁。`pollOnce` 的房间快照仍会更新 `room.users`，所以外部变更/房主刚转移等场景最多约 5 秒后由本地扫描处理，只读本地快照、发现命中才发封禁请求。
- 配置：`ai.toggles.guard`、`ai.bannedWords`（逗号/换行分隔）；bot 面板在「Bot 配置」模块用 `#cfg-bot-guard`（普通 checkbox，默认 `ai.toggles.guard !== false`）和 `#cfg-banned`，由 `saveConfigModule('bot')` 与定时播报一起保存；AI 预设不收集/不应用这两个字段。主人指令 `/封禁 名字|ID`、`/解封 名字|ID`、`/黑名单`、`/查ID`；面板「名单（封禁 / 白名单 / 身份）」的 `#cfgBanlist` 文本由 `/api/banlist action:'set'` 保存（`account.saveJSONFile`），前端已改为输入后自动保存（`bindListsAutoSave`，700ms 防抖）。`/封禁` 目标不在房间时仍只写本地黑名单：会通过 `_resolveIdentity` 从聊天记录/本地记录找回已知 ID，并与名字一起写入（显式 32 位 ID 直接记 ID），不调用房间封禁接口；等该账号在线且成为房主，或目标再进房/发言时由既有扫描与 `handleTalk` 自动封禁。
- 注意黑名单按账号独立；`banlist.js` 被 `ai.js`/`accounts.js` 引用；改数据格式需兼容旧文件和 `updater` 全量复制。

## 主人 / 客人 / 保护白名单
- `ai.masterTripcode`（可逗号/换行多个）由 `isMaster(talk)` 用 Tripcode 匹配；`ai.guestTripcodes` 旧字段已被 `config.js` 清理（客人白名单已取消，仅旧数据兼容）。
- `AccountRuntime.cfg.whitelist` = `[{name,tripcode}]`（保护白名单，仅 bot）；`AIBrain.isWhitelisted(user)`、`_aiReplyAllowed` 在 `replyOnly` 时仅允许白名单；`banEnforcer` 不封白名单；`BanEnforcer` 构造时持有 `this.whitelist` 引用，服务端 `_applySave` 必须**原地更新数组**（`arr.length=0; arr.push(...)`）以保持引用同步。
- **不要与 Bot 指令白名单混淆**：`ai.commandWhitelist = {enabled,entries}` 是 Bot 配置里独立的「指令白名单」，只控制是否执行主人/点歌聊天指令，不参与保护、封禁豁免、AI `replyOnly`、欢迎/安保；反之修改上面的 `cfg.whitelist` 也不影响指令执行权限。原版 `cfg.whitelist` 的保存/引用/迁移规则完全保留，详见 [`bot-commands.md`](bot-commands.md)。
- 主人可执行指令（`handleTalk` 的 `isMaster && type==='message'` 分支 → `_handleMasterCommand/_execDevCommand`）：`/开启模型 /关闭模型 /开启报时 /关闭报时 /开启欢迎 /关闭欢迎 /开启插嘴 /关闭插嘴 /房主 /房名 /简介 /人数 /封禁 /解封 /黑名单 /查ID`；`/房主` 必须带 `/`；`/房名 /简介 /人数` 仅 bot 是房主，实际修改走 `this.roomActions.updateRoom`（见 [`room-actions.md`](room-actions.md) 与 `room-metadata-sync.md`）；`/封禁 /解封 /房主` 的本地名单/房间动作分别经 `roomActions`，权限/参数/回执/日志保持原语义。这些指令均可在 bot「Bot 配置 → 自定义触发词」按账号自定义别名（`ai.commandAliases`，共享 `src/public/bot-commands.js` 解析/校验），自定义后该指令旧默认写法停用，权限/参数校验/回执/日志复用原处理函数；详见 [`bot-commands.md`](bot-commands.md)。
- 面板：`buildListSection`（封禁/保护白名单/主人 Tripcode 文本框，顶部 `.bot-autosave-bar` + `#listsAutosaveState`，无手动保存按钮）；`bindListsAutoSave(root,isBot)` 按字段独立防抖自动保存：`#cfgBanlist`→`/api/banlist action:'set'`，bot 的 `#cfgWhitelist`→`/api/ai action:'save' payload:{whitelist}`、`#cfg-owner`→`/api/ai action:'save' payload:{ai:{masterTripcode}}`；`_applySave` 对 `whitelist` 原地更新；`roleInfoOfTripcode` 在聊天/成员显示主人/客人标签。

## 常见修改点 / 坑
- 定时播报改调度/占位符只动 `_renderSchedule/_nextScheduleAt/checkHourlyBroadcast`，保持 bot/chat 都执行、`hourlyStyle` 三态（normal/quiet/action）、池随机与防连续重复；`hourlyStyle` 不要与 `ai.meMode`/`ai.composeMode` 混用。
- 改主人指令解析要兼顾带/不带 `/`、全角/简繁（`talk.parseDrrrCommand` 只管原生命令）；触发词定义/默认宽松匹配/自定义匹配集中在 `src/public/bot-commands.js`，不要在 `ai.js` 另写一套；无效/非房主返回提示文案，不要抛异常。
- 改白名单保存必须保留原地引用；改 `config.js` 默认/规范化要兼容旧 `replyOnly/replyTripcodes/replyNames` 迁移（见 `normalizeAccountConfig`）。
- 验证：`node --check src/ai.js src/banlist.js src/config.js`；临时 `AccountRuntime`/fake `client` 测 `_guard`/白名单/定时调度纯逻辑，不连真实 DRRR/AI。
