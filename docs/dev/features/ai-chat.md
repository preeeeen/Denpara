# 功能卡：AI 对话 / 触发 / 回复 / 发送

## 职责边界
- `src/ai.js` 的 `AIBrain` 负责：处理每条 `talk`、记录聊天日志、判断是否/回复谁、构建提示词、调用模型 Provider、发送回复/分割发送/可靠发言、欢迎/送别/主动插嘴、定时播报调度、主人开发者指令与机器人管理（房名/简介/封禁等）、部分记忆（见 `memory.md`）。
- **不负责**：DRRR 协议/登录/连接（`drrr.js`/`conn.js`）、账号生命周期/房间状态（`accounts.js`）、音乐搜索/播放（`music.js`，但 `handleTalk` 会调用 `music.handleChat`）、面板渲染。

## 关键入口（`AIBrain`）
- 构造：`constructor(opts)` 接收 `{ client, config, emit, saveConfig, dataDir, chatLogs, dailyLogs, aiDiaries, music, banlist, memory, requestStateRefresh, requestLeave, roomActions }`。`this.cfg` = `config.ai` getter（可被面板修改的引用）；`roomActions` 由 `AccountRuntime` 注入（未注入时创建兼容默认实例），房间管理动作统一委托它。
- 配置/开关：`get aiEnabled`、`_configuredAis()`、`_activeAis()`、`_primaryAi()`、`isMaster(talk)`、`isWhitelisted(user)`（受保护成员：`protect` 或 `master`，供 `RoomActions`/`BanEnforcer` 使用）、`_roleLabelFrom(from)`。三者都从 `this.config.members`（统一成员表，`src/members.js` 匹配）实时计算；旧的 `ai.masterTripcode` / `config.whitelist` 已迁移后删除。
- 消息入口：`handleTalk(talk, room, opts={})`（`recordOnly` = 半静默只记录；`history` = 历史载入）。它先 `pushChatLog` 记录所有可见事件；随后 `recordOnly` 直接返回；然后处理主人指令、黑名单安保、欢迎/送别/音乐指令/原生指令/AI 触发等。
- 触发/限流：`_aiReplyAllowed(talk)`、`_canReplyNow(talk)`、`_mentionsMe(text)`、`_cleanIncoming`、`_myNames()`、`_guardState/_guard`（违禁词/安保策略，配合 `banlist.js`）。
- 生成/发送：`_chatOnce(messages, ai=null, meta={})`（选 Provider、调用、错误包装、日志/超时）、`askAPI(userMessage,type,senderName)`（构造提示词→调用→发送）、`_buildPrompt`、`_limitReply`、`_cleanReply`、`splitReply`、`sendSplitMessage`、`_sendNativeCommand`、`sendAsBot(...)`、`sendMeAsBot(...)`。
- 其他：`_welcome`/`_farewell`/插嘴；`checkHourlyBroadcast`；`checkDailySummary` 等（见 `memory.md`）；`_execDevCommand`、`_handleMasterCommand`、`_handoverHost`、`_roomSetting`、`_handleBanCommand`、`_showBanList`、`_lookupId`、`enforceBanlist`、`_commandReplyText`、`_sendCommandResult`。其中 `/房名 /简介 /人数`、`/房主`、`/封禁 /解封` 的实际房间操作与自定义事件管理动作均调 `this.roomActions`（`RoomActions`，见 [`room-actions.md`](room-actions.md)），本文件只保留解析/权限/回复/日志语义。
- 主人指令触发词：`_handleMasterCommand(text, talk)` 统一走 `src/public/bot-commands.js` 的 `BotCommands.matchCommand(t, this.cfg.commandAliases, 'master')`，命中 `id` 后直接分派上述原处理函数（`DEV_COMMANDS` 带 `id` 对应匹配），并把 `commandId`/`talk` 传给相关处理函数。未自定义的指令保留旧默认宽松写法；某条指令配置了自定义别名后旧默认写法全部停用，只按自定义别名匹配；权限只由 `handleTalk` 的 `isMaster && type==='message'` 控制（`isMaster` 来自成员表 `master` 标签 + Tripcode 匹配，主人必须有 Tripcode），2026-12-29 起不再有额外的指令白名单门槛。字段与校验详见 [`bot-commands.md`](bot-commands.md)。
- 主人指令自定义回复（`ai.commandReplies`，仅 bot，共 22 条可回复：14 主人 + 8 点歌；主人侧见本卡，点歌侧见 `music.md`）：成功回执统一走 `_sendCommandResult(commandId, talk, fallbackText)`——`_commandReplyText` 取模板（须 `BotCommands.isReplyable` 且非空）并按 `{user}`→`talk.from.name` 渲染；非空渲染结果用 `sendAsBot(custom)`（不传 `forceQuiet`，遵守 `ai.meMode`，不使用 `sendMeAsBot`）替代原默认 `/me` 回执；模板空/渲染后为空则 `sendMeAsBot(fallbackText)`，不会重复发两条。只有动作成功才替换：`_handoverHost` 移交成功、`_roomSetting` 房名/简介/人数修改成功（无参数查询仍原回复；非房主/失败归失败回复开关）、`_handleBanCommand` 的 `ban`/`unban` 在本地名单真实增删成功或房间封禁/解封成功时（其余 `customOk===false` 分支归失败回复开关管）、`_execDevCommand` 8 条开关执行成功；`ban-list` 始终原回执，`lookup-id` 成功查询原回执、失败分支归失败回复开关。失败/无权限/用法错误等非成功路径改由失败回复开关决定（见下条），`sendAsBot` 默认语义未改。
- 主人指令失败回复（`ai.commandFailureReplies`，24 条指令各自 `{enabled,text}`，默认关闭留白）：`_commandFailureReplyText` 取开启指令的非空 `{user}` 模板；`_sendCommandFailure(commandId,talk,fallbackText)` 关闭时直接静默（连原默认 `/me` 错误也不发）、开启且自定义非空时 `sendAsBot(custom)`（不传 forceQuiet，遵守 meMode）、开启但空白回退 `sendMeAsBot(fallbackText)`。替换点：`_handoverHost` 非房主/已是房主/移交异常；`_roomSetting` 非房主/updateRoom 异常（无参数查询保留原回复）；`_handleBanCommand` 用法缺失/目标受保护（成员 `protect`/`master`）拒绝/已在名单/封禁失败/解封无 ID 或不在名单/解封房间操作失败等 `customOk===false` 分支；`_lookupId` 用法缺失/没找到（签名 `_lookupId(arg,talk)`，找到的成功查询仍原 `/me`）。成功/部分成功仍走 `_sendCommandResult`；`_showBanList` 查询、`_execDevCommand` 成功、查询当前房间字段均不受失败开关影响。原始失败提示仅作开启且模板留空的默认回退；成功与失败模板互斥。详见 [`bot-commands.md`](bot-commands.md)。

## 触发规则（`accounts[].ai.trigger` + 字段；配置保存见 `server.js _applySave` / `config.js`）
- `trigger.mention`（默认 true，@ 我/昵称触发）、`trigger.prefixes`（默认 `['/聊']`）、`trigger.all`、`trigger.probability`（0–1）。
- `mentionOnly`、`replyOnly`（AI 只回复主人与成员表里带 `aiReply` 标签的成员）、`musicAuthOnly`（仅主人与带 `music` 标签的成员可用点歌/音乐指令）、`cooldownSec`、`globalCooldownSec`、`contextMessages`、`maxReplyChars`、`ignoreStaleSec`、`ignoreBots`、`ignoreDM`、`nicknames`、`toggles.*`（含 `diary` 自动 AI 日记，默认 `true`）、`interjectChance`、`interjectAdaptive`、`prompts.*`、`hourly*`、`diaryTime`。主人身份由成员表 `master` 标签提供；旧 `masterTripcode`/`guestTripcodes` 迁移或清理后不再保留。
- 多 AI：`ais[] = { id,name,enabled,persona,provider:{type:'openai'|'anthropic'|'gemini'|'webhook'|'custom', baseUrl/url/module, model, apiKey, options, headers, temperature?, maxTokens? } }`；旧单模型字段 `apiKey/apiBase/model/options/persona` 保留兼容（`config.js normalizeAiList`）。
- AI 预设（`/api/ai/presets`，`_preparePresetAi`）：只收集/应用 AI 配置（模型、人设、触发规则、提示词、`enabled/autoSend/meMode`、`toggles.{welcome,leave,interject,diary}`、`interjectChance/interjectAdaptive`、`diaryTime`、`nicknames` 等）；不包含脏话安保/播报/自定义触发词/成功或失败指令回复/成员权限/点歌授权开关/自定义事件字段，旧预设里遗留的 `bannedWords`、`toggles.guard`、`commandAliases`、`commandReplies`、`commandFailureReplies`、`commandWhitelist`、`musicAuthOnly`、`customEvents` 会被忽略，应用预设不会改动这些 Bot 配置。`replyOnly` 开关仍属于 AI 预设，但它引用的成员身份不进入预设（始终使用当前账号的成员表）。Bot 专属配置由独立 `/api/bot/presets`（`_prepareBotPreset`）管理。
- Provider 分派在 `src/providers.js callProvider(rawProvider,{system,messages,meta,signal})`；`env:VAR` 在请求时展开（`expandEnv`），custom 模块需导出 `chat({provider,system,messages,meta,signal})`。API Key 只在后端读取，快照用 `maskKey` 只显示后四位/掩码。

## 发送路径
- 普通 AI 回复走 `sendAsBot`/`sendSplitMessage`：遵守轻言轻语 `meMode`、账号/房间状态；手动面板 `/api/send` 传 `reliable:true`，走 `DrrrClient.sendMessage(...,{reliable})` 的 `X-Request-ID` 幂等重发与回显确认；`talk-status` SSE 报告 confirmed/alreadySent/attempts。
- 面板手动发言的 `mode`（`normal`/`quiet`/`action`）：`normal`/`quiet` 分别强制 `forceQuiet=false/true`；`action` 对非原生命令的公开纯文字在 `server.js /api/send` 自动转成 `/me <text>`，再走 `sendAsBot`→`_sendNativeCommand` 的原生可靠发送/真实回显，不在客户端乐观塞普通气泡。`action` 不接受私聊 `to` 或图片/附件 URL；手动输入的原生命令（如 `/roll`、已写好的 `/me`）原样发送。不带 `mode` 的旧 API 调用仍按 `quiet`/`ai.meMode` 兼容。
- 输入框三态按钮状态 `ai.composeMode` 只影响面板手动发言；`ai.meMode` 控制 AI 回复、欢迎/送别、插嘴、指令自定义回复等自动消息是否轻言轻语；定时播报改由 `ai.hourlyStyle`（`normal`/`quiet`/`action`，UI 在 bot「Bot 配置 → 定时播报」和 chat「定时播报」）单独控制，不再跟随 `ai.meMode`。三者均独立保存。旧配置缺 `composeMode` 时在 `normalizeAccountConfig` 里按旧 `meMode` 初始化为 `quiet`/`normal`；旧配置缺 `hourlyStyle` 时按旧 `meMode` 语义迁移。
- 原生命令（`/roll`、`/me`、`/mc`、`/share`、`/leave` 等）：`talk.parseDrrrCommand` 识别，`processTalk`/`claimNativeEcho` 统一显示，`/leave` 走 `nativeLeave` 不自动回房；细节见 `drrr-protocol.md`。
- 聊天记录正文保留内部换行：`normalizeChatLogText` 只把 CRLF/CR 统一为 LF 并去掉整条首尾空白；`handleTalk` 收消息、`sendAsBot` 记自己发送的消息、`sendMeAsBot` 记动作消息都不得把内部换行压成空格。面板的普通多行文本与行首 `>` 引用渲染依赖记录里的原始分行；只有确实需要单行的 AI 提示词/日志摘要才另外压缩。此次修复前已落盘的压平记录不可逆，不做恢复。

## 依赖与共享状态
- `this.client`（`DrrrClient`）、`this.config`/`this.cfg`（可变引用）、`this.chatLogs`（由 accounts 切房时通过 `setChatLogTarget` 指向当前房间日志数组）、`this._mem`、`this.dailyLogs`、`this.aiDiaries`、`this.music`、`this.banlist`/`this.banEnforcer`、`this.roomActions`（`AccountRuntime` 注入的唯一执行层）。
- `emit`/`requestStateRefresh` 推面板状态；`pushChatLog` 通过 `onChatLogPush` 回调让 accounts 更新聊天索引及落盘；`markExtraDirty` 同步 `extra.json`。
- `_askQueue`/`_askRunning` 串行处理提问，`_pendingNative` 等运行态不跨账号共享（每个 `AIBrain` 实例独立）。

## 常改点 / 坑
- 改 `handleTalk` 时先定位它在文件中的顺序：记录 → `recordOnly` 返回 → 黑名单安保 → 主人指令 → 欢迎/送别/音乐/原生指令/AI 判断；注意历史/半静默路径不能触发 AI/指令/欢迎；`self` 消息跳过防重复。
- 新增 AI 回复触发来源要同时考虑冷却、白名单、过期时间、`ignoreDM/ignoreBots`、多 AI 的 `enabled/persona`。
- `_chatOnce` 的异常/超时不要直接吞掉关键日志；`logLine` 是面板日志来源。
- 改 Provider 格式只动 `providers.js` 对应适配函数并保持 `callProvider` 出口；不要在前端处理密钥。
- 改 `sendAsBot` 签名/返回值会影响 `/api/send`、定时播报、欢迎、音乐通知与原生指令测试；`sendMeAsBot` 与 `sendAsBot` 的 `reliable` 行为不同。
- 验证：`node --check src/ai.js src/providers.js`；离线 stub `client` 与 `_chatOnce` 测触发/发送；多行/引用/CRLF/`/me` 与 `sendAsBot`、`sendMeAsBot` 的落盘换行回归用假账号对象，不连真实 AI API、不写真实记录。