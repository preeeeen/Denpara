# Denpara 开发入口（AGENTS）

> 给开发者与 AI 编程会话的总入口。**先读本文件（约 2–3 分钟），再按「任务路由」只读相关功能卡和目标函数**；不要一开始通读整个仓库。
> 文档包位置：项目内 `docs/dev/`；Windows 工作区另有同一份（含 `LOCAL-WORKSPACE.md`）。目标代码根目录是包含 `package.json`（`"name": "denpara"`）的目录。

## 0. 必须先知道的规则

- **运行环境**：Node.js 22+，无 npm 运行时依赖、无前端构建、无打包步骤。不要为此项目引入 express / axios / vite / TypeScript 等。
- **真实敏感数据绝不能用于测试或写入文档**：真实 `config.json`、`config.*.bak.json`、`.env*`、`data/`（尤其 `data/accounts/*/session.json`、`chatlogs/`、`memory.json`、`data/ai-presets.json`）、任何真实 Tripcode / API Key / Cookie / 主人 TC / 房间 ID / 聊天内容都不能打印、复制进测试或文档。测试只用**临时目录 + 假配置 + 假数据 + 唯一端口**。
- **不要擅自重启或停止用户正在运行的客户端**。用户可能正在面板上使用账号；磁盘源码改完后，旧进程不会自动加载，除非用户明确要求更新/重启，否则只改文件并提醒用户自行重启 + `Ctrl+F5` 刷新面板。
- **保持契约兼容**：除非需求明确要求，不改 `/api/*` 路径/字段、SSE 事件名、`config.json` 字段、`data/` 文件名和旧数据读取兼容；旧配置/旧记录要继续可读。
- **个人化差异**只在 `src/personal.js`、`src/public/personal.js`；不要把私人默认值、Token、本机路径写进共享源码或公开文档。
- **发布红线**：不提交真实配置/数据/日志/密钥；`main` 分支保持原样；细节见 `how-to/release.md` 和工作区 `LOCAL-WORKSPACE.md`。
- **文档定位**：本文件是导航，不替代源码。接口卡只写稳定契约、入口符号、数据归属和坑点，不贴整段实现；改了接口/行为要同步更新对应卡片、`history/CHANGELOG.md` 和符号索引。

## 1. 快速项目地图

| 路径 | 职责 | 主要入口符号 |
|---|---|---|
| `index.js`、`watchdog.js`、`启动器/` | 启动入口/守护；Windows 启动器（`.bat`/`.vbs`）与 macOS `.command` 启动器 | `main()`（index.js） |
| `src/config.js` | 多账号配置默认值、合并、规范化 | `defaultRootConfig`、`defaultBotAccount`、`normalizeAccountConfig`、`deepMerge` |
| `src/store.js` | JSON 原子落盘、路径工具 | `ROOT_DIR`、`DATA_DIR`、`saveJSONFile`、`loadJSONFile`、`debouncedSaver` |
| `src/accounts.js` | `AccountRuntime`（账号生命周期/轮询/收发/记录/快照）+ `AccountManager`（配置、注册表、广播） | `AccountRuntime`、`AccountManager`、`applyRoomMetaChange` |
| `src/drrr.js`、`src/conn.js`、`src/pow.js`、`src/talk.js` | DRRR HTTP API/PoW、Socket.IO 实时连接、talk 规范化/本地化 | `DrrrClient`、`DrrrSocket`、`normalizeTalk`、`solvePoWAsync` |
| `src/ai.js`、`src/providers.js` | `AIBrain`（AI 触发/回复/记忆/消息处理）与多 Provider 适配 | `AIBrain`、`callProvider`、`handleTalk`、`_chatOnce` |
| `src/music.js` | 点歌、搜索、直链兜底、FM、专辑 | `MusicManager`、`play`、`handleChat`、`quickPlay` |
| `src/banlist.js`、`src/presence.js`、`src/colors.js`、`src/hanconv.js` | 黑名单/安保、成员在场状态机、名字颜色、简繁转换 | 见各自导出 |
| `src/server.js` | 本地 HTTP/SSE 服务、全部 `/api/*` 路由、配置保存、静态资源 | `PanelServer`、`_route`、`_applySave` |
| `src/updater.js` | 在线更新：GitHub 分支版本检查、ZIP 解压、敏感信息复制、程序替换 | `Updater`、`copySensitiveInfo`、`extractZipBuffer`、`compareVersions` |
| `src/public/index.html`、`app.js`、`style.css`、`skin-island.css`、`temp-log-viewer.js`、`avatar-palettes.js`、`sounds/`、`fonts/` | 无构建的纯静态面板与资源 | `S`、`init`、`connectStream`、`onState`、`openConfig` |
| `src/public/personal.js`、`src/personal.js` | 个人化文案/默认值 | 不写死私人值 |
| `data/`（运行时） | 每账号数据 + 全局预设/字体/日志 | 文档只写目录结构，不写真实值 |

## 2. 任务路由（按需读一张卡）

| 你要做什么 | 先读这张卡 | 通常需要看的源码/符号 |
|---|---|---|
| 日结、日记、侧写、摘要、记忆落盘、漏写补写 | [`features/memory.md`](features/memory.md) | `src/ai.js` 的 `_triggerBackgroundUpdates`、`_summarizeIfNeeded`、`hasDiary`、`_replaceDated`、`_chatLogDates`、`_buildDayTranscript`、`triggerDailySummary`、`checkMissingDiaries*`、`checkDailySummary`；`src/accounts.js` 构造与轮询；`server.js /api/view`、`/api/ai` |
| AI 回复、触发条件、提示词、多 AI、主对话、发送消息 | [`features/ai-chat.md`](features/ai-chat.md) | `AIBrain.handleTalk`、`_aiReplyAllowed`、`_canReplyNow`、`askAPI`、`_chatOnce`、`_buildPrompt`、`sendAsBot`、`sendSplitMessage` |
| 账号状态、登录、进房、轮询、断线重连、Socket 事件、聊天记录分桶、导出、快照 | [`features/accounts-runtime.md`](features/accounts-runtime.md) | `AccountRuntime`、`pollOnce`、`processTalk`、`handleSocketTalk/Rewind/Control`、`snapshot`、`getHistory`、`AccountManager` |
| 聊天记录前端选择/预览/搜索（🗒️ 查看器） | [`features/frontend-panel.md`](features/frontend-panel.md)、[`features/server-api.md`](features/server-api.md) | `__DRRR_TEMP_LOG_VIEWER__`、`refreshRoomCatalog`、`loadRoomOption`、`normalizeSearchFilters`、`filterEntries`、`/api/history/log` |
| 房主改房名/简介/人数后本地与同房间账号即时同步 | [`features/room-metadata-sync.md`](features/room-metadata-sync.md) | `DrrrClient.updateRoom` → `onRoomMetaChanged` → `AccountManager.applyRoomMetaChange` → `AccountRuntime._applyRoomMetaPatch` → `pollOnce` 竞态保护 |
| 点歌、搜索、播放兜底、FM、专辑、音乐收藏/历史、同步听面板 | [`features/music.md`](features/music.md) | `MusicManager`（`play`、`quickPlay`、`handleChat`、`startFm`、`resumeAlbum`）、`accounts.js` 音乐数据、`server.js /api/music/*`、`app.js` npbar/音乐抽屉 |
| 定时播报、欢迎/送别/插嘴、屏蔽词/安保、主人/客人、保护白名单、封禁 | [`features/schedules-guards-lists.md`](features/schedules-guards-lists.md) | `checkHourlyBroadcast`、`buildFeatureBars`、`handleTalk` 中主人/安保/欢迎分支、`banlist.js`、`BanEnforcer`、`whitelist` |
| 新增/修改配置字段、持久化、默认值、保存回填、迁移 | [`features/config-storage.md`](features/config-storage.md) | `config.js` → `server.js _applySave` → `accounts.js snapshot` → `app.js buildConfigHtml/saveConfigModule` → `README.md` |
| 新增/修改 HTTP API、SSE、静态资源、面板请求 | [`features/server-api.md`](features/server-api.md) | `src/server.js _route`、`app.js apiGet/post/connectStream/connectSoundStream` |
| 在线检查更新、下载安装、敏感文件保留、自动重启 | [`features/updater.md`](features/updater.md) | `src/updater.js`、`server.js /api/update/*`、`app.js UPDATE_UI/*` |
| 面板布局、按钮交互、主题/字体、聊天渲染、音乐抽屉、响应式 | [`features/frontend-panel.md`](features/frontend-panel.md) | `src/public/app.js`（`S`、`init`、`onState`、`renderTalkNode` 等）、`index.html`、`style.css`、`skin-island.css` |
| DRRR 协议/登录/PoW/进房/发消息/原生命令/实时连接细节 | [`features/drrr-protocol.md`](features/drrr-protocol.md) | `src/drrr.js`、`src/conn.js`、`src/pow.js`、`src/talk.js` |

> 符号行号见 [`SYMBOL_MAP.md`](SYMBOL_MAP.md)（自动生成）。行号会随改动漂移，优先按**符号名**定位。

## 3. 跨模块改动检查清单

### 3.1 新增/修改配置字段

手工字段分散在多处，新增一般要同步：
1. `src/config.js`：`defaultRootConfig`/`defaultBotAccount`/`defaultChatAccount`/对应默认值与 `normalizeAccountConfig`（或 `normalizeAiEntry`）。
2. `src/server.js`：`_applySave(rt, pl)` 中读取/校验/赋值（敏感字段留空/掩码表示不修改）；必要时新 API 路由。
3. `src/accounts.js`：`snapshot()` 暴露给面板；`listAccounts()` 若列表需要展示。
4. `src/public/app.js`：`buildConfigHtml`/对应 `build...Section` 表单、回填、`saveConfigModule` 或 `saveFeatureToggle` 提交；`onState`/`render...` 展示。
5. `src/ai.js`/`src/music.js` 等真正消费该字段的模块；最后更新 `README.md`、对应功能卡/CHANGELOG。

### 3.2 新增/修改 HTTP API 或 SSE

- 路由集中在 `src/server.js` 的 `_route`；返回/错误沿用 `this._json(res, code, { ok, ... })` 与 `try/catch` 外层。
- 面板请求用 `app.js` 的 `apiGet`/`post`（相对路径 `/api/...`）；每个账号的实时状态用 `connectStream(id)` 订阅 `/api/stream`，全局提示音用 `/api/sound-stream`。
- 改字段/事件名会同时影响前端、SSE 订阅者（账号状态、提示音流）与外部兼容；不要无故改名。新 API 至少做临时副本 HTTP 冒烟。

### 3.3 共享对象 / 落盘不变量

- `AccountRuntime` 构造时把同一份 `this.memory`、`this.dailyLogs`、`this.aiDiaries`、`this.chatLogs` 引用交给 `AIBrain`/`MusicManager`。**不要改成拷贝**；`ai.chatLogs` 在切房时用 `setChatLogTarget` 替换内容目标，`accounts.activeRoomKey/activeRoomName` 同步更新。
- `memory.json` 由 `memorySaver` 防抖（5s）落盘，`stopSavers()`/`saveMemoryNow()` 负责 flush；`extra.json` 由 `markExtraDirty()` 同步写；会话 `session.json` 原子写且需身份匹配。
- `config.json` 保存用 `manager.saveConfig()`（经 `store.saveJSONFile` 临时文件+rename 原子写）；账号运行数据按账号目录隔离，全局 `data/ai-presets.json` 与客户端全局项（`client.*`）除外。
- 任何同步 `pushState()` 都只发快照；面板不应被要求等待下一轮轮询才能看到本地确认的变化。
- `Accounts/History` 旧记录兼容（旧 `chatlogs.json`、旧 `from/to` 字段）要保留。

### 3.4 房间资料同步（2026-12-22 修复）

- 房主修改成功后：`DrrrClient.updateRoom` 立即更新 `this.room` 并调用 `onRoomMetaChanged(patch)` → `AccountRuntime` 构造时注入 `manager.applyRoomMetaChange(this, patch)` → 更新本账号 + 同房间其他本地运行时，`pushState()` + `accountsChanged()`。
- 收到 `new-description` / `room-profile` 事件：`processTalk` 在 self 丢弃前由 `_roomMetaPatchFromTalk` 提取并应用，`applyRoomMetaChange(...,{skipSource:true})` 通知同房间其他账号。
- `pollOnce()` 用 `_roomMetaRev` 丢弃并发旧快照（最多重取 2 次，再合并 `_lastRoomMetaPatch`），不要让 5s 轮询把新房名/简介盖回旧值。详细见 [`features/room-metadata-sync.md`](features/room-metadata-sync.md)。

### 3.5 在线更新模块

- `src/updater.js` 已独立：GitHub 分支版本（分支名 semver 与 `package.json.version` 取高者）只选**严格大于当前版本**的最高分支；下载归档→纯 JS 解压→版本/关键文件/`node --check` 校验→复制旧敏感信息→替换程序文件并备份。
- 复制清单不能删：根 `config*.json`/`.env*`、整个 `data/`（排除 `data/updates/`）、`src/personal.js`、`src/public/personal.js`、config 引用的目录内 custom provider 模块。新增持久化数据时必须同步加入复制/迁移规则并更新卡片与测试。
- 新版本代码的 `src/updater.js` 必须仍可更新后续版本；不要破坏 API 路由与 `data/updates/last-update.json` 读取兼容。细节见 [`features/updater.md`](features/updater.md)。

### 3.6 进房历史与时间线排序

- 进房 `_afterEnterRoom()` 必须立即 `ensureSocket(room)`（不要等下一次 `roomJSON` 成功，DRRR 偶发 520/超时会拖慢 rewind 历史）；`PollOnce` 末尾的 `ensureSocket` 仅兜底。
- 历史门控 `_beginRoomHistoryGate` 兜底 2s；前端收到 `room` SSE 先立即加载一次基线/已持久化历史，`history-done` 再重拉完整历史（保留 `pendingTalks`、`histSeq` 丢弃过期响应）。
- `_loadRoomHistory` 新历史必须通过 `mergeHistoryEntriesIntoChatLogs` 按 `ts` 合并到当前 `self-join` 标记之前的普通消息段，**不能直接 append 到末尾**；合并后还必须调用 `normalizeChatLogHistoryOrder`，让同一房间多个历史 `self-join` 标记前的迟到旧历史继续回溯到真正对应的时间段（否则会堆在最后两个标记之间）；`self-join`/`room-switch` 是分段锚点不参与时间排序；多个 rewind 分片/迟到的 rewind 同样处理，后者有新条目时发送 `history` SSE。旧落盘乱序由 `_loadRoomLogs` 加载时 `normalizeChatLogHistoryOrder` 修复（60s 容差）。
- 进房历史必须保留可见的房间动态：`join / leave / timeout / new-host / knock` 不要放回 `HISTORY_SKIP_TYPES`（1.1.2 的初版曾漏掉进出记录，同名重发版已修）；`join/leave/timeout/new-host` 的空 `message` 由 `AIBrain.handleTalk` 按 `from.name` 补文案，`HISTORY_FALLBACK_TEXT_TYPES` 保证上游不丢弃。`user-profile / room-profile / player / alive / game_default / censor` 仍跳过；历史记录用 `recordOnly`，不触发 AI/欢迎/安保。
- 实时成员动态被接受后，`processTalk` 必须调用 `_syncRoomUsersFromPresence(activeRoom,family,subject)` 即时更新 `room.users`/`room.total` 并 `pushState()`；不要只改 presence 状态等下一轮 `roomJSON`（聊天已显示离开、侧栏还留着成员）。`join` 补入、`leave/timeout/kick/ban` 移除（id 优先、缺 id 按名字不区分大小写），重复事件保持幂等。
- 相关测试要点见 `features/accounts-runtime.md` / `features/frontend-panel.md` 和 `history/CHANGELOG.md` 1.1.2。

## 4. 改完之后的验证与维护

- 每个改动过的 JS 文件：`node --check <文件>`（`app.js` 也可用 `node --check`）。不要依赖浏览器无报错作为唯一验证。
- 行为改动：在**临时副本**上写最小测试或脚本（可用 Node 内置 `node:test`，不需要 npm 依赖）；不要用真实 `config.json`/`data/`，不要动正在运行的服务。具体见 [`how-to/testing.md`](how-to/testing.md)。
- 改完代码后刷新符号索引（在 Denpara 根目录执行）：
  ```powershell
  node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md
  ```
  工作区独立文档包：`node tools/refresh-symbol-map.js --root <Denpara根目录> --out SYMBOL_MAP.md`。
- 行为/接口变化同步更新：对应 `features/*.md`、`history/CHANGELOG.md`；若在 Windows 工作区另有一份文档包，保持两份同步（`LOCAL-WORKSPACE.md` 仅留在工作区，不放进项目）。
- 收尾时只报告改了哪些文件/符号、怎样验证、还有什么风险；不要把敏感值或整段日志贴进回复。
