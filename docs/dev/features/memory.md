# 功能卡：AI 记忆 / 日结 / 日记 / 侧写 / 摘要

## 职责边界
- 负责 `AIBrain` 内的对话记忆（`_mem`：`history`、`mood`、`interactionCounts`、`profiles`、`summary`、`lastDiaryDate`）、对话压缩摘要、人物侧写更新、`dailyLogs`（日总结）、`aiDiaries`（AI 日记）、日结定时与漏写补写；自动生成受 `ai.toggles.diary`（`get diaryEnabled()`，默认 `true`）控制。
- **不负责**：AI 触发/回复主流程、Prompt 模型选择/发送消息、聊天记录采集/分房存储（`chatLogs` 属于账号运行时但由 AI 读写）、前端视图渲染（只是调用 `/api/view` 显示）。

## 文件与入口（当前都在 `src/ai.js` 的 `AIBrain`）
- 记忆状态与保存：`constructor`（`_mem`、`this.memorySaver = debouncedSaver('memory.json', 5000, dataDir)`、`this.dailyLogs`、`this.aiDiaries`）、`markExtraDirty()`、`startSavers()`、`stopSavers()`、`saveMemoryNow()`、`clearMemory()`。
- 记忆写入/摘要：`pushChatLog`、`_triggerBackgroundUpdates(senderName)`（每 30 秒心情、每 3 次互动更新侧写）、`_summarizeIfNeeded()`（`history > 16` 压缩前 10 条进 `summary`，`_summaryLock` 防重入）。
- 日期/文本工具：`get diaryTime`、`get diaryEnabled()`、`_isSpaceBroadcast`、`_collapseSpaceBroadcasts`、`hasDiary(dateStr)`、`_replaceDated(list,dateStr,text)`、`_chatLogDates()`、`_buildDayTranscript(dayLogs,maxChars)`。
- 定时/补写：`triggerDailySummary(opts)`、`checkMissingDiaries({reason,lookbackDays=7,maxPerRun=2})`、`checkMissingDiariesIfDue()`、`checkDailySummary()`。
- 调用方：`src/accounts.js` 由本地 5 秒定时器 `_checkScheduledTasks()` 调用 `checkDailySummary`、`checkMissingDiariesIfDue`（bot 账号，online 且在房；不依赖房间请求/快照，定时播报同路径）；`src/server.js /api/ai` 的 `summary`/`diaryCheck` 手动入口；`/api/view` 读 `profiles/daily/diaries`；`app.js` 的 `btnSummary`/`btnProfiles`/`btnDaily`/`btnDiaries`/`showView`/`openDiaryModal`、配置项 `cfg-diary-time` 与日记弹窗开关 `#diaryAutoToggle`（写 `ai.toggles.diary`）。

## 配置（均在 `accounts[].ai` / `config.ai`，旧字段 `apiKey/apiBase/model/options` 仍兼容）
- `diaryTime`（HH:MM 默认 `23:57`）、`toggles.diary`（自动生成日记，默认 `true`；`false` 时关闭定时日结/日记与漏写补写，手动 `summary` 仍可用）、`diaryMaxChars`（默认 24000，最小 2000）、`persona`、`ais[]`（模型/多 AI）、`enabled`、`autoSend` 等由 `config.js` 规范化和 `server.js _applySave` 保存。
- `prompts.*` / `toggles.*` / 白名单由 AI 配置 → 行为 与 名单模块保存；`diaryTime` 与 `toggles.diary` 随主「保存 AI 配置」保存并包含在 AI 预设中；预设不包含脏话安保/违禁词/定时播报。

## 数据与持久化
- `data/accounts/<id>/memory.json`：`history`、`mood`、`interactionCounts`、`profiles`、`summary`、`lastDiaryDate`；**防抖 5 秒**（`memorySaver`），`stopSavers()`/`saveMemoryNow()` 强制 flush。
- `data/accounts/<id>/extra.json`：`dailyLogs[]`、`aiDiaries[]`，条目以 `--- YYYY-MM-DD ---` 开头；`markExtraDirty()` 同步写；各保留最近 60 条（触发写入时截断）。
- `chatLogs` 来自 `this.chatLogs`（内存数组，随房间切换由 `accounts._activateRoomBucket`/`setChatLogTarget` 替换目标）；`_chatLogDates` / `triggerDailySummary` 只读当前 `this.chatLogs`（当前房间），这是现有行为。
- `memory` / `dailyLogs` / `aiDiaries` 对象由 `accounts.js` 构造时加载并通过引用传给 `AIBrain`；**不能改成拷贝**，`accounts.snapshot()` 也读同一引用（`memory` 摘要、`historyCount` 等）。

## 必须保持的语义 / 不变量
- `triggerDailySummary(opts)`：`dateStr` 默认今天；`scheduled && lastDiaryDate===day` 跳过；`!force && hasDiary(day)` 跳过；无当天聊天记录跳过。先生成总结+侧写（`[总结]`/`[侧写]` 解析），再生成第一人称日记（150–200 字）。只有 `opts.scheduled` 才写 `lastDiaryDate`，避免手动/补写顶掉当天定时；`opts.withProfiles !== false` 才覆盖侧写；补写调用 `force:true, withProfiles:false`。
- 同日替换：`_replaceDated` 用前缀 `--- 日期 ---` 找到旧条替换，否则追加；超过 60 条截取最后 60。
- 漏写：只查最近 `lookbackDays`（默认 7）天中 `chatLogs` 有记录但不是今天且 `hasDiary` 为 false 的日期，每次最多补 `maxPerRun` 天；`checkMissingDiaries` 用 `_diaryBackfillBusy` 防重入；`toggles.diary === false` 时直接返回 `{written:0,disabled:true}`，不读取/写入日记。
- 定时：`checkMissingDiariesIfDue` 启动约 3 分钟后检查一次，之后每天 02:07/08:07/14:07/20:07（每小时间隔防重复）；`checkDailySummary` 由本地 5 秒定时器（`AccountRuntime._checkScheduledTasks`）匹配 `diaryTime`，10 分钟节流，定时触发后 15 秒再检查漏写。两者不依赖任何房间请求/快照（旧 `pollOnce` 已移除）；`toggles.diary === false` 时两者在入口直接跳过，`triggerDailySummary({scheduled:true})` 也拒绝执行，已有 `dailyLogs`/`aiDiaries` 不删除。
- 背景更新：`_triggerBackgroundUpdates` 只有 `_activeAis().length` 时工作；AI 关闭时不要触发网络请求。
- 错误只记日志不抛出系统异常；`_chatOnce` 返回文本失败时由上层 catch 并 `logLine`。旧 `dailyLogs`/`aiDiaries` 字符串格式必须保持可读。

## 依赖 / 注入
- `_chatOnce(messages, ai=null, meta={})`、`_activeAis()`、`_primaryAi()`（多 AI 选择/超时/错误包装）、`logLine`、`resolveAlias`、`get cfg()`、`this.persona`/`this.cfg.persona`、`DEFAULT_PERSONA`（来自 `personal.js`）。
- `this.chatLogs`、`this._mem`、`this.dailyLogs`、`this.aiDiaries`、`this.dataDir`。
- 若未来抽成 `ai-memory.js`：保持 `AIBrain` 同名门面（`triggerDailySummary` 等）与原对象引用，新模块通过注入拿到上述回调；不要自己 require `providers.js` 或改落盘时机。

## 常见修改点 / 坑
- 改日结提示词/字段：只动 `triggerDailySummary` 内 prompt/解析与 `_replaceDated`/上限；不要顺手改触发语义。
- 加新记忆字段：同步 `constructor` 默认、`snapshot()`（如需展示）、`clearMemory()`（是否清空）、`saveMemoryNow`、旧数据缺失默认、测试。
- `summarizeIfNeeded` 会用 `mem.history = mem.history.slice(10)` **替换数组引用**；`_mem` 本身引用不变，但其它持有 `history` 子引用处需注意。
- 改 `accounts.snapshot`/导出/清理时确认 `memory` 与 `extra.json` 读的是同一份。
- 改完验证：`node --check src/ai.js` + 用临时假 `memory.json`/`extra.json`、stub `_chatOnce` 测同日替换/补写/上限；不连真实 AI、不读真实 data。