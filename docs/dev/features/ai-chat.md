# 功能卡：AI 对话 / 触发 / 回复 / 发送

## 职责边界
- `src/ai.js` 的 `AIBrain` 负责：处理每条 `talk`、记录聊天日志、判断是否/回复谁、构建提示词、调用模型 Provider、发送回复/分割发送/可靠发言、欢迎/送别/主动插嘴、定时播报调度、主人开发者指令与机器人管理（房名/简介/封禁等）、部分记忆（见 `memory.md`）。
- **不负责**：DRRR 协议/登录/连接（`drrr.js`/`conn.js`）、账号生命周期/轮询（`accounts.js`）、音乐搜索/播放（`music.js`，但 `handleTalk` 会调用 `music.handleChat`）、面板渲染。

## 关键入口（`AIBrain`）
- 构造：`constructor(opts)` 接收 `{ client, config, emit, saveConfig, dataDir, chatLogs, dailyLogs, aiDiaries, music, banlist, memory, requestStateRefresh, requestLeave }`。`this.cfg` = `config.ai` getter（可被面板修改的引用）。
- 配置/开关：`get aiEnabled`、`_configuredAis()`、`_activeAis()`、`_primaryAi()`、`isMaster(talk)`、`isWhitelisted(user)`、`_roleLabelFrom(from)`。
- 消息入口：`handleTalk(talk, room, opts={})`（`recordOnly` = 半静默只记录；`history` = 历史载入）。它先 `pushChatLog` 记录所有可见事件；随后 `recordOnly` 直接返回；然后处理主人指令、黑名单安保、欢迎/送别/音乐指令/原生指令/AI 触发等。
- 触发/限流：`_aiReplyAllowed(talk)`、`_canReplyNow(talk)`、`_mentionsMe(text)`、`_cleanIncoming`、`_myNames()`、`_guardState/_guard`（违禁词/安保策略，配合 `banlist.js`）。
- 生成/发送：`_chatOnce(messages, ai=null, meta={})`（选 Provider、调用、错误包装、日志/超时）、`askAPI(userMessage,type,senderName)`（构造提示词→调用→发送）、`_buildPrompt`、`_limitReply`、`_cleanReply`、`splitReply`、`sendSplitMessage`、`_sendNativeCommand`、`sendAsBot(...)`、`sendMeAsBot(...)`。
- 其他：`_welcome`/`_farewell`/插嘴；`checkHourlyBroadcast`；`checkDailySummary` 等（见 `memory.md`）；`_execDevCommand`、`_handleMasterCommand`、`_handoverHost`、`_roomSetting`、`_handleBanCommand`、`_showBanList`、`_lookupId`、`enforceBanlist`。

## 触发规则（`accounts[].ai.trigger` + 字段；配置保存见 `server.js _applySave` / `config.js`）
- `trigger.mention`（默认 true，@ 我/昵称触发）、`trigger.prefixes`（默认 `['/聊']`）、`trigger.all`、`trigger.probability`（0–1）。
- `mentionOnly`、`replyOnly`（只回复保护白名单 `whitelist`）、`cooldownSec`、`globalCooldownSec`、`contextMessages`、`maxReplyChars`、`ignoreStaleSec`、`ignoreBots`、`ignoreDM`、`masterTripcode`、`nicknames`、`guestTripcodes`（旧字段会清理/兼容）、`toggles.*`、`interjectChance`、`interjectAdaptive`、`prompts.*`、`hourly*`、`diaryTime`。
- 多 AI：`ais[] = { id,name,enabled,persona,provider:{type:'openai'|'anthropic'|'gemini'|'webhook'|'custom', baseUrl/url/module, model, apiKey, options, headers, temperature?, maxTokens? } }`；旧单模型字段 `apiKey/apiBase/model/options/persona` 保留兼容（`config.js normalizeAiList`）。
- Provider 分派在 `src/providers.js callProvider(rawProvider,{system,messages,meta,signal})`；`env:VAR` 在请求时展开（`expandEnv`），custom 模块需导出 `chat({provider,system,messages,meta,signal})`。API Key 只在后端读取，快照用 `maskKey` 只显示后四位/掩码。

## 发送路径
- 普通 AI 回复走 `sendAsBot`/`sendSplitMessage`：遵守轻言轻语 `meMode`、账号/房间状态；手动面板 `/api/send` 传 `reliable:true`，走 `DrrrClient.sendMessage(...,{reliable})` 的 `X-Request-ID` 幂等重发与回显确认；`talk-status` SSE 报告 confirmed/alreadySent/attempts。
- 面板手动发言的 `mode`（`normal`/`quiet`/`action`）：`normal`/`quiet` 分别强制 `forceQuiet=false/true`；`action` 对非原生命令的公开纯文字在 `server.js /api/send` 自动转成 `/me <text>`，再走 `sendAsBot`→`_sendNativeCommand` 的原生可靠发送/真实回显，不在客户端乐观塞普通气泡。`action` 不接受私聊 `to` 或图片/附件 URL；手动输入的原生命令（如 `/roll`、已写好的 `/me`）原样发送。不带 `mode` 的旧 API 调用仍按 `quiet`/`ai.meMode` 兼容。
- 输入框三态按钮状态 `ai.composeMode` 只影响面板手动发言；`ai.meMode` 仍控制 AI 回复、定时播报等自动消息是否轻言轻语，两者独立保存。旧配置缺 `composeMode` 时在 `normalizeAccountConfig` 里按旧 `meMode` 初始化为 `quiet`/`normal`。
- 原生命令（`/roll`、`/me`、`/mc`、`/share`、`/leave` 等）：`talk.parseDrrrCommand` 识别，`processTalk`/`claimNativeEcho` 统一显示，`/leave` 走 `nativeLeave` 不自动回房；细节见 `drrr-protocol.md`。

## 依赖与共享状态
- `this.client`（`DrrrClient`）、`this.config`/`this.cfg`（可变引用）、`this.chatLogs`（由 accounts 切房时通过 `setChatLogTarget` 指向当前房间日志数组）、`this._mem`、`this.dailyLogs`、`this.aiDiaries`、`this.music`、`this.banlist`/`this.banEnforcer`。
- `emit`/`requestStateRefresh` 推面板状态；`pushChatLog` 通过 `onChatLogPush` 回调让 accounts 更新聊天索引及落盘；`markExtraDirty` 同步 `extra.json`。
- `_askQueue`/`_askRunning` 串行处理提问，`_pendingNative` 等运行态不跨账号共享（每个 `AIBrain` 实例独立）。

## 常改点 / 坑
- 改 `handleTalk` 时先定位它在文件中的顺序：记录 → `recordOnly` 返回 → 黑名单安保 → 主人指令 → 欢迎/送别/音乐/原生指令/AI 判断；注意历史/半静默路径不能触发 AI/指令/欢迎；`self` 消息跳过防重复。
- 新增 AI 回复触发来源要同时考虑冷却、白名单、过期时间、`ignoreDM/ignoreBots`、多 AI 的 `enabled/persona`。
- `_chatOnce` 的异常/超时不要直接吞掉关键日志；`logLine` 是面板日志来源。
- 改 Provider 格式只动 `providers.js` 对应适配函数并保持 `callProvider` 出口；不要在前端处理密钥。
- 改 `sendAsBot` 签名/返回值会影响 `/api/send`、定时播报、欢迎、音乐通知与原生指令测试；`sendMeAsBot` 与 `sendAsBot` 的 `reliable` 行为不同。
- 验证：`node --check src/ai.js src/providers.js`；离线 stub `client` 与 `_chatOnce` 测触发/发送；不连真实 AI API。
