# 功能卡：定时播报 / 欢迎送别插嘴 / 安保 / 主人与名单

## 定时播报（独立于 AI 引擎，bot 与 chat 均可用）
- 代码：`src/ai.js` 的 `_renderSchedule(tpl)`、`_nextScheduleAt(mode,intervalMin,jitterMin)`、`checkHourlyBroadcast()`；由 `AccountRuntime.pollOnce` 每分钟轮询调用（所有 online 账号；不要求 AI enabled）。
- 配置 `accounts[].ai`：`toggles.hourly`、`hourlyMode`（`fixed` 本地零点起固定网格 / `interval` 间隔+随机抖动）、`hourlyIntervalMin`（≥1）、`hourlyJitterMin`（≥0）、`hourlyMessages[]`（内容池；旧 `prompts.hourly`/`hourlyIntervalMin`/`toggles.hourly` 兼容迁移，见 `config.js normalizeAccountConfig`）。
- 行为：池中随机且尽量不与 `_lastHourlyMessage` 连续重复；占位符 `{time}`/`{cn_time}`/`{hour}`/`{minute}`/`{weekday}`；用 `sendAsBot(text)` 发送（遵守轻言轻语/自动发送状态；不再走旧 `sendMeAsBot`）。调度状态 `_schedNextAt/_schedSig/_lastHourlyMessage` 为每个 `AIBrain` 实例独占。
- 配置保存走 配置抽屉「定时播报」模块 `saveConfigModule('schedule')`；`ai` 预设保存不包含播报字段（这是既有设计）。

## 欢迎 / 送别 / 主动插嘴 / 自适应
- 代码：`src/ai.js handleTalk` 中 `join/leave` 分支调用 `_welcome(guestName,isRejoin)`/`_farewell(guestName)`；主动插嘴基于 `interjectChance`（0–100）+ `interjectAdaptive`（默认 true）：每 5 条未 @ 的真人消息掷骰，`_humanMsgTimes` 3 分钟窗口，`_activityFactor(rate)=1/(1+(rate/8)^2)`，effective = 基础概率×factor；`logLine('📈 活跃度 ...')`。
- 配置：`ai.toggles.{welcome,leave,interject,hourly,guard}`、`ai.prompts.{welcome,farewell,interject}`、`ai.interjectChance`、`ai.interjectAdaptive`、`ai.nicknames`、`ai.masterTripcode`；`ai.autoSend`/`ai.enabled` 总开关。进房/重连 `resetInterjectActivity()` 清窗口。
- `_welcome`/`_farewell` 受 `aiEnabled`、`autoSend`、`_activeAis().length` 约束；后台任务默认用第一个启用的 AI（`_primaryAi`），不要一次刷多个模型。
- 面板：`app.js buildFeatureBars`（开关长条/点灯即时保存 `saveFeatureToggle` → `/api/ai action:'save'`）；提示词与开关主要走「功能」模块保存（`saveConfigModule('features')`），AI 预设保存可一并捕获这些字段（见预设设计）。

## 安保 / 违禁词 / 黑名单
- `src/ai.js`：`_guardState()`、`_guard(from,text)`、`_executeGuardAction(name,id,reason)`、`_recordLeave/_checkRejoin`；`handleTalk` 在 `banEnforcer && banlist.has(from).hit` 时对 join/message/me 自动封禁（主人、官方管理员、白名单不封）；`_roomBanned(room)` 读房间 banned 列表。
- `src/banlist.js`：`BanList`（`names`/`ids`/`lines`/`snapshot`、`has(user)`、`add/remove/set` 等，文件 `data/accounts/<id>/banlist.json`）；`BanEnforcer`（`isHost(room)`、`banUser(user,reason)` 等，由 `AIBrain` 构造时创建，`this.banEnforcer`）。
- 配置：`ai.toggles.guard`、`ai.bannedWords`（逗号/换行分隔）；主人指令 `/封禁 名字|ID`、`/解封 名字|ID`、`/黑名单`、`/查ID`；面板「名单（封禁 / 白名单 / 身份）」的 `#cfgBanlist` 文本由 `/api/banlist action:'set'` 保存（`account.saveJSONFile`）。
- 注意黑名单按账号独立；`banlist.js` 被 `ai.js`/`accounts.js` 引用；改数据格式需兼容旧文件和 `updater` 全量复制。

## 主人 / 客人 / 保护白名单
- `ai.masterTripcode`（可逗号/换行多个）由 `isMaster(talk)` 用 Tripcode 匹配；`ai.guestTripcodes` 旧字段已被 `config.js` 清理（客人白名单已取消，仅旧数据兼容）。
- `AccountRuntime.cfg.whitelist` = `[{name,tripcode}]`（保护白名单，仅 bot）；`AIBrain.isWhitelisted(user)`、`_aiReplyAllowed` 在 `replyOnly` 时仅允许白名单；`banEnforcer` 不封白名单；`BanEnforcer` 构造时持有 `this.whitelist` 引用，服务端 `_applySave` 必须**原地更新数组**（`arr.length=0; arr.push(...)`）以保持引用同步。
- 主人可执行指令（`handleTalk` 的 `isMaster && type==='message'` 分支 → `_handleMasterCommand/_execDevCommand`）：`/开启模型 /关闭模型 /开启报时 /关闭报时 /开启欢迎 /关闭欢迎 /开启插嘴 /关闭插嘴 /房主 /房名 /简介 /人数 /封禁 /解封 /黑名单 /查ID`；`/房主` 必须带 `/`；`/房名 /简介 /人数` 仅 bot 是房主，调用 `client.updateRoom`（见 `room-metadata-sync.md`）。
- 面板：`buildListSection`（封禁/保护白名单/主人 Tripcode 文本框）、`app.js saveConfigModule('lists')` 先 `/api/ai action:'save'` 保存白名单/主人，再 `/api/banlist action:'set'`；`_applySave` 对 `whitelist` 原地更新；`roleInfoOfTripcode` 在聊天/成员显示主人/客人标签。

## 常见修改点 / 坑
- 定时播报改调度/占位符只动 `_renderSchedule/_nextScheduleAt/checkHourlyBroadcast`，保持 bot/chat 都执行、`sendAsBot` 路径、池随机与防连续重复。
- 改主人指令解析要兼顾带/不带 `/`、全角/简繁（`talk.parseDrrrCommand` 只管原生命令）；无效/非房主返回提示文案，不要抛异常。
- 改白名单保存必须保留原地引用；改 `config.js` 默认/规范化要兼容旧 `replyOnly/replyTripcodes/replyNames` 迁移（见 `normalizeAccountConfig`）。
- 验证：`node --check src/ai.js src/banlist.js src/config.js`；临时 `AccountRuntime`/fake `client` 测 `_guard`/白名单/定时调度纯逻辑，不连真实 DRRR/AI。
