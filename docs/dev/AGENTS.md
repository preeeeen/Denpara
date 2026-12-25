# Denpara 开发入口（AGENTS）

> 给开发者与 AI 编程会话的总入口。**先读本文件（约 2–3 分钟），再按「任务路由」只读相关功能卡和目标函数**；不要一开始通读整个仓库。
> 文档包位置：项目内 `docs/dev/`；Windows 工作区另有同一份（含 `LOCAL-WORKSPACE.md`）。目标代码根目录是包含 `package.json`（`"name": "denpara"`）的目录。

## 0. 必须先知道的规则

- **运行环境**：Node.js 22+，无 npm 运行时依赖、无前端构建、无打包步骤。不要为此项目引入 express / axios / vite / TypeScript 等。
- **真实敏感数据绝不能用于测试或写入文档**：真实 `config.json`、`config.*.bak.json`、`.env*`、`data/`（尤其 `data/accounts/*/session.json`、`chatlogs/`、`memory.json`、`data/ai-presets.json`）、任何真实 Tripcode / API Key / Cookie / 主人 TC / 房间 ID / 聊天内容都不能打印、复制进测试或文档。测试只用**临时目录 + 假配置 + 假数据 + 唯一端口**。
- **一起看内置同步配置是明确例外，不要脱敏**：`src/watch.js` 顶部的 `LOCKED_WATCH_SYNC_URL` 与 `LOCKED_WATCH_ACCESS_TOKEN` 是客户端使用共享同步服务所必需的内置配置，不是开发者私人账号凭据。打发布包、推更新分支、做脱敏/安全审查或重构该文件时必须原样保留真实值，**严禁清空、打码、替换或把两个常量移出源码**；否则一起看功能无法连接同步服务。公开文档、回执和回复只说明机制，不要抄录常量值；`data/watch.json`、`config.json`、账号 session、GitHub Token 等其它敏感数据仍按原规则严格脱敏。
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
| `src/music.js` | 点歌、搜索、直链兜底、FM、专辑、收藏历史重播 | `MusicManager`、`play`、`_playInner`、`replayLibrarySong`、`handleChat`、`quickPlay` |
| `src/music-library.js` | 收藏/历史条目规范化/迁移/去重（纯函数，无 I/O） | `normalizeLibraryEntry`、`normalizeMusicLibrary`、`librarySongKey`、`mergeLibraryEntry` |
| `src/banlist.js`、`src/presence.js`、`src/colors.js`、`src/hanconv.js` | 黑名单/安保、成员在场状态机、名字颜色、简繁转换 | 见各自导出 |
| `src/server.js` | 本地 HTTP/SSE 服务、全部 `/api/*` 路由、配置保存、静态资源 | `PanelServer`、`_route`、`_applySave` |
| `src/watch-sync-server.js`、`src/watch.js`、`src/watch-search-sources.js` | 一起看视频：独立同步服务（房间元数据/SSE）+ 本地桥接（配置/转发/媒体代理/B 站解析/弹幕抓取）+ 搜索源配置（内置 `bilibili` 与苹果 CMS 直链源 `iqy/uku/zy360/hn/hy/hh/md`；保留苹果 CMS 适配） | `WatchSyncServer`、`WatchBridge`、`parseBilibiliPlayUrl`、`parseBilibiliDanmakuXml`、`assertPublicUrl`、`listWatchSearchSources`、`searchWatchSource`、`resolveWatchSearchSource` |
| `src/lanshare.js` | 局域网分享网关：独立内网端口、可选密码与会话、白名单反向代理、脱敏 | `LanShareServer`、`createLanShare`、`redactJson`、`hashPassword`、`listPrivateAddresses` |
| `src/updater.js` | 在线更新：GitHub 分支版本检查、ZIP 解压、敏感信息复制、程序替换 | `Updater`、`copySensitiveInfo`、`extractZipBuffer`、`compareVersions` |
| `src/public/index.html`、`app.js`、`style.css`、`temp-log-viewer.js`、`watch-mse.js`、`watch-together.js`、`watch-together.css`、`avatar-palettes.js`、`bot-commands.js`、`bot-events.js`、`sounds/` | 无构建的纯静态面板与资源（皮肤包 CSS/素材已移至 `src/skins/` 与 `data/skins/`） | `S`、`init`、`connectStream`、`onState`、`openConfig`、`BotCommands`、`BotEvents`、`WatchMse`、`WatchTogether` |
| `src/skins.js`、`src/skins/`、`data/skins/` | 皮肤包扫描/校验/静态资源解析；内置 5 个皮肤包与用户包（文件夹或 zip）自动识别 | `SkinStore`、`normalizeSkinManifest`、`findPackRoot`、`resolveAsset`、`clientView` |
| `src/public/personal.js`、`src/personal.js` | 个人化文案/默认值 | 不写死私人值 |
| `data/`（运行时） | 每账号数据 + 全局预设/字体/日志/房间预设/用户皮肤包 | 文档只写目录结构，不写真实值 |

## 2. 任务路由（按需读一张卡）

| 你要做什么 | 先读这张卡 | 通常需要看的源码/符号 |
|---|---|---|
| 日结、日记、侧写、摘要、记忆落盘、漏写补写 | [`features/memory.md`](features/memory.md) | `src/ai.js` 的 `_triggerBackgroundUpdates`、`_summarizeIfNeeded`、`hasDiary`、`_replaceDated`、`_chatLogDates`、`_buildDayTranscript`、`triggerDailySummary`、`checkMissingDiaries*`、`checkDailySummary`；`src/accounts.js` 构造与轮询；`server.js /api/view`、`/api/ai` |
| AI 回复、触发条件、提示词、多 AI、主对话、发送消息 | [`features/ai-chat.md`](features/ai-chat.md) | `AIBrain.handleTalk`、`_aiReplyAllowed`、`_canReplyNow`、`askAPI`、`_chatOnce`、`_buildPrompt`、`sendAsBot`、`sendSplitMessage` |
| 账号状态、登录、进房、轮询、断线重连、Socket 事件、聊天记录分桶、导出、快照 | [`features/accounts-runtime.md`](features/accounts-runtime.md) | `AccountRuntime`、`pollOnce`、`processTalk`、`handleSocketTalk/Rewind/Control`、`snapshot`、`getHistory`、`AccountManager` |
| 聊天记录前端选择/预览/搜索（🗒️ 查看器；点击自动打开当前账号当前房间记录） | [`features/frontend-panel.md`](features/frontend-panel.md)、[`features/server-api.md`](features/server-api.md) | `__DRRR_TEMP_LOG_VIEWER__`、`pickInitialRoomIndex`、`refreshRoomCatalog`、`loadRoomOption`、`normalizeSearchFilters`、`filterEntries`、`/api/history/log` |
| 房主改房名/简介/人数后本地与同房间账号即时同步；改房间信息/踢人/封禁/解封/转让房主遇 Cloudflare 520 的有限重试与回读确认 | [`features/room-metadata-sync.md`](features/room-metadata-sync.md)、[`features/drrr-protocol.md`](features/drrr-protocol.md) | `DrrrClient.updateRoom` → `onRoomMetaChanged` → `AccountManager.applyRoomMetaChange` → `AccountRuntime._applyRoomMetaPatch` → `pollOnce` 竞态保护；`_roomJSONRetry`/`_isTransientRoomError`/`_roomUpdateApplied`/`_postRoom(verifyApplied)`/`_mod`/`_modVerifyApplied` |
| 房主房间名/简介预设（侧栏「📋 房间预设」→ 加宽独立弹窗，添加/保存/覆盖/编辑/应用/删除；仅当前房主、全局 `data/room-presets.json`） | [`features/room-presets.md`](features/room-presets.md) | `server.js /api/room/presets`（`_loadRoomPresets`/`_saveRoomPresets`/`_normalizeRoomPresetInput`/`_isRoomHost`）、`accounts.snapshot().room.selfIsHost`、`DrrrClient.updateRoom`、`app.js` `renderRoomInfo`/`openRoomPresetsModal`/`syncRoomPresetUi`/`saveRoomPresetFromModal`/`applyRoomPresetFromModal`/`deleteRoomPresetFromModal`/`roomPresetUi`、`style.css .rp-*` |
| 点歌、搜索、播放兜底、FM、专辑、音乐收藏/历史、同步听面板 | [`features/music.md`](features/music.md) | `MusicManager`（`play`、`_playInner`、`replayLibrarySong`、`_replayByLibrarySearch`、`quickPlay`、`handleChat`、`startFm`、`resumeAlbum`）、`src/music-library.js`（`normalizeLibraryEntry`/`normalizeMusicLibrary`/`librarySongKey`）、`accounts.js` 音乐数据（`_recordMusicPlay`、`_recordNpHistory`、`addMusicFavorite`、`removeMusicFavorite`、`replayMusic`、`hydrateLibraryArtists`）、`server.js /api/music/*`（`fromLibrary`）、`app.js` npbar/音乐抽屉（`musicKeyOf`、`playSong`） |
| 定时播报、欢迎/送别/插嘴、屏蔽词/安保、主人/客人、保护白名单、封禁 | [`features/schedules-guards-lists.md`](features/schedules-guards-lists.md) | `checkHourlyBroadcast`、`buildAiBehaviorBars`/`buildBotConfigSection`/`buildFeatureBars`、`handleTalk` 中主人/安保/欢迎分支、`banlist.js`、`BanEnforcer`、`whitelist` |
| Bot 自定义指令触发词、成功回复（20 条：14 主人 + 6 点歌，点歌默认留白；`/点播` 成功回复可用 `{user}/{song}/{artist}`）、逐指令失败回复开关（22 条，默认关闭留白；关闭静默，开启自定义/空白回退原失败提示）与独立指令白名单 | [`features/bot-commands.md`](features/bot-commands.md)、[`features/music.md`](features/music.md) | `src/public/bot-commands.js`（`validateCommandAliases`、`matchCommand`、`validateCommandReplies`/`sanitizeCommandReplies`/`renderCommandReply(template,user,vars?)`、`validateCommandFailureReplies`/`sanitizeCommandFailureReplies`/`defaultCommandFailureReplies`、`validateCommandWhitelist`/`sanitizeCommandWhitelist`/`isCommandAllowed`）、`_applySave`、`_handleMasterCommand`/`_sendCommandResult`/`_sendCommandFailure`、`MusicManager.handleChat`/`_commandReplyText`/`_sendCustomCommandReply`/`_sendCommandFailure`/`startFm`/`stopFm`/`stopAlbum`、`buildBotCommandsFields`/`readCommandFailureRepliesPayload`/`buildCommandWhitelistSection` |
| Bot 自定义事件（声明式 事件→正则条件→安全动作规则；无 eval/脚本执行） | [`features/bot-custom-events.md`](features/bot-custom-events.md) | `src/public/bot-events.js`（`EVENTS`/`ACTIONS`、`validateCustomEvents`/`sanitizeCustomEvents`、`eventKeyForTalk`、`matchesCustomEventRule`、`renderEventTemplate`）、`AIBrain._runCustomEvents`/`_executeCustomEventAction`、`buildCustomEventsFields`/`buildCustomEventRuleHtml`/`collectCustomEventsFromForm`/`bindCustomEvents`/`renderCustomEventRules` |
| Bot 预设（独立于 AI 预设的 Bot 配置存档 / 应用；含触发词、回复、指令白名单、自定义事件） | [`features/server-api.md`](features/server-api.md)、[`features/frontend-panel.md`](features/frontend-panel.md)、[`features/bot-commands.md`](features/bot-commands.md)、[`features/bot-custom-events.md`](features/bot-custom-events.md) | `server.js /api/bot/presets`（`_prepareBotPreset`/`_loadBotPresets`/`_saveBotPresets`/`_botPresetSummary`）、`app.js` 的 `collectBotPresetFromForm`/`bindBotPresets`/`loadBotPresetsIntoDrawer`/`renderBotPresetList`/`buildBotPresetSection` |
| 新增/修改配置字段、持久化、默认值、保存回填、迁移 | [`features/config-storage.md`](features/config-storage.md) | `config.js` → `server.js _applySave` → `accounts.js snapshot` → `app.js buildConfigHtml/saveConfigModule` → `README.md` |
| 新增/修改 HTTP API、SSE、静态资源、面板请求 | [`features/server-api.md`](features/server-api.md) | `src/server.js _route`、`app.js apiGet/post/connectStream/connectSoundStream` |
| 在线检查更新、下载安装、敏感文件保留、自动重启 | [`features/updater.md`](features/updater.md) | `src/updater.js`、`server.js /api/update/*`、`app.js UPDATE_UI/*` |
| 一起看视频（同步看片/房间同步服务/B 站解析/本机媒体代理/B 站 DASH→MSE/📺 入口/代码层锁定配置/房间锁/搜索源） | 先读 [`features/watch-together.md`](features/watch-together.md)（模块导航），再按层读 [`watch-sync-server.md`](features/watch-sync-server.md)、[`watch-bridge.md`](features/watch-bridge.md)、[`watch-frontend.md`](features/watch-frontend.md)、[`watch-mse.md`](features/watch-mse.md)；完整协议/历史验证见 [`watch-together-reference.md`](features/watch-together-reference.md) | `src/watch-sync-server.js`（`WatchSyncServer`、`parseCli`、`runCli`、`deriveDrrrRoomId`、`_handleDrrrPeek`）、`src/watch.js`（`WatchBridge`、`LOCKED_WATCH_SYNC_URL`/`LOCKED_WATCH_ACCESS_TOKEN`、`_initLockedConfig`、`_proxySync`、`assertPublicUrl`、`parseBilibiliView`、`parseBilibiliPlayUrl`、`dashMseMeta`、`_handleSearch`/`_handleSearchParse`、`_resolveBilibiliPgcEp`）、`src/watch-search-sources.js`（`WATCH_SEARCH_SOURCES`、`listWatchSearchSources`、`searchWatchSource`、`resolveWatchSearchSource`、`parseAppleSearch`/`parseApplePlayUrls`）、`src/accounts.js`（`exactRoomId`、`snapshot().room.realId`、`listAccounts().roomRealId`）、`server.js /api/watch/*`、`src/public/watch-mse.js`（`WatchMse.DashMsePlayer`、`parseSidx`、`canPlay`）、`src/public/watch-together.js`（`window.WatchTogether`、`openModal`、`readDrrrContext`、`readDrrrObservations`、`watchLockRead`/`watchLockSet`、`wtSyncDrrrBinding`、`enterDrrrBinding`、`wtSwitchLockToRoom`、`wtApplyState`、`syncPlayer`、`loadVideoFromState`、`handleMseRuntimeError`、`runWatchSearch`、`playSearchItem`） |
| 图床（粘贴 / 拖拽 / 选图 → 自动上传 → 直链填入 URL 栏；默认 Denpara 专用接口，也可自建；已带原图链接的复制/拖拽不转存）；聊天图片在客户端内放大（不新开标签页） | [`features/image-host.md`](features/image-host.md)、[`features/frontend-panel.md`](features/frontend-panel.md) | `src/imagehost.js`（`ImageHost`、`normalizeImageHostConfig`、`normalizeImageHostRoot`、`imageHostPublicView`、`isLegacy2o7Url`、`DENPARA_UPLOAD_URL`、`extractUrlFromResponse`、`assertUploadUrl`）、`server.js`（`/api/imagehost/status|upload|test`、`mergeImageHostConfig`、`_bodyLimited`、`/api/send` 空正文补 `.`）、`app.js`（`ImageHostUI`、`bindImageHost`、`uploadImageFile`、`imageUrlFromClipboardHtml`、`imageUrlFromUriList`、`buildImageHostSection`、`bindConfigImageHost`、`collectImageHostPayload`、`openImageViewer`/`closeImageViewer`） |
| 局域网分享（手机访问内网地址/可选密码登录/白名单反向代理/分享端脱敏权限/皮肤弹层入口） | [`features/lanshare.md`](features/lanshare.md) | `src/lanshare.js`（`LanShareServer`、`redactJson`、`redactWatchStatePayload`、`DEFAULT_ALLOW`、`DEFAULT_POST_FIELDS`、`hashPassword`、`listPrivateAddresses`、`createLanShare`/`parseCli`/`runCli`）、`src/server.js`（`_syncLanShare`、`_applyLanShareRuntime`、`/api/lanshare`）、`src/public/app.js` 分享设置 |
| 皮肤包（丢进 `data/skins/` 或内置 `src/skins/` 自动识别；主题列表动态化、首屏不闪） | [`features/skin-packs.md`](features/skin-packs.md) | `src/skins.js`（`SkinStore.scan`/`normalizeSkinManifest`/`findPackRoot`/`resolveAsset`/`clientView`）、`src/server.js`（`_serveIndex`、`_serveSkinAsset`、`/api/skins`）、`src/public/app.js`（`CORE_THEMES`、`allThemes`、`refreshSkins`、`ensureSkinStylesheets`、`renderThemePicker`、`applyTheme`）、`src/lanshare.js` `DEFAULT_ALLOW` |
| 启动器 / watchdog 守护 / 后台停止 / 健康探测（Windows 与 macOS） | [`features/launcher-watchdog.md`](features/launcher-watchdog.md) | `启动器/`、`watchdog.js`、`index.js`；`panelAlive`、`mainLoop`、`startClient`、`rememberRoom`/`recallRoom`；判活必须用 `/api/accounts`，不要改用可能 404 的 `/api/state` |
| 面板布局、按钮交互、主题/字体、聊天渲染、音乐抽屉、响应式 | [`features/frontend-panel.md`](features/frontend-panel.md) | `src/public/app.js`（`S`、`init`、`onState`、`renderTalkNode` 等）、`index.html`、`style.css`、`src/skins.js` |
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
- `config.json` 保存用 `manager.saveConfig()`（经 `store.saveJSONFile` 临时文件+rename 原子写）；账号运行数据按账号目录隔离，全局 `data/ai-presets.json`、`data/bot-presets.json` 与客户端全局项（`client.*`）除外。
- 任何同步 `pushState()` 都只发快照；面板不应被要求等待下一轮轮询才能看到本地确认的变化。
- `Accounts/History` 旧记录兼容（旧 `chatlogs.json`、旧 `from/to` 字段）要保留。

### 3.4 房间资料同步（2026-12-22 修复）

- 房主修改成功后：`DrrrClient.updateRoom` 立即更新 `this.room` 并调用 `onRoomMetaChanged(patch)` → `AccountRuntime` 构造时注入 `manager.applyRoomMetaChange(this, patch)` → 更新本账号 + 同房间其他本地运行时，`pushState()` + `accountsChanged()`。
- 收到 `new-description` / `room-profile` 事件：`processTalk` 在 self 丢弃前由 `_roomMetaPatchFromTalk` 提取并应用，`applyRoomMetaChange(...,{skipSource:true})` 通知同房间其他账号。
- `pollOnce()` 用 `_roomMetaRev` 丢弃并发旧快照（最多重取 2 次，再合并 `_lastRoomMetaPatch`），不要让 5s 轮询把新房名/简介盖回旧值。详细见 [`features/room-metadata-sync.md`](features/room-metadata-sync.md)。
- Cloudflare 520 补修（2026-12-23）：`updateRoom` 预检与 `findUser` 走 `_roomJSONRetry`（网络/HTML/429/5xx 按 1.5s/3s/5s 有限退避，401/403/404 快速失败）；`updateRoom` 的 POST 与 `_mod`/`unbanUser` 管理 POST 在 5xx/网络异常后先回读确认是否已生效（`_roomUpdateApplied`/`_modVerifyApplied`），已生效按成功返回不重复 POST，未生效才退避重试，耗尽仍报原错误。普通发言不启用管理动作的 5xx 重试，保留 `_sentAlready` 防复读。
- 转让房主即时同步（2026-12-23）：`DrrrClient.handover` 成功后 `_applyLocalHostAfterHandover` 立即写回 `this.room.host` 并回调 `onRoomMetaChanged({host})`（`room.users` → 缺失回读一次 → 32 位 ID 占位），`AccountManager.applyRoomMetaChange` 同步本账号与同房间本地账号；`_roomMetaPatchFromTalk` 识别实时 `new-host`（`raw.from` 为新房主）并走同一 host patch 链路。不要只更新聊天文案而不改 `room.host`。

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
- 自己的系统事件（2026-12-23）：`processTalk` 不能无条件丢弃 `talk.self`；`SELF_VISIBLE_EVENT_TYPES`（`new-host/leave/timeout/kick/ban/unban/knock`）中 from=self 的事件要显示在**自己的账号聊天**并记录（`ai.handleTalk(...,{recordOnly:true,history:true})`，不触发 AI/指令/音乐），同时走 presence 同步（自己作为房主踢/封别人时目标成员立即从 `room.users` 移除）。面板手动离房 `manualLeave` 用 `_pushLocalSelfNotice('leave',...)` 补本地系统提示，`_selfLeaveNoticeAt` 与服务器自身 leave/timeout 回显 4 秒内去重。普通 message/`/me` 等 self 回显仍按 `noteSelfEcho`/`claimNativeEcho` 规则处理，避免重复气泡。
- 自己消息重复记录去重（2026-12-23）：DRRR 重登/重进房间后可能换 user id，历史/rewind 里旧 id 的自己的消息不再被 `normalizeTalk` 标成 self，会被当别人重新写入并与本地乐观记录 `self-<ts>-xxxx` / `self-me-<ts>-xxxx` 重复（两条 ts 不同是发送时刻 vs 服务器回显时刻）。`dedupeOptimisticEchoes(logs)` 按 `from.id+type+message` 和 `[opt.ts-5s, opt.ts+120s]` 窗口只删 non-self 的回显副本、保留乐观记录；`_loadRoomLogs` 启动清理并写回、`_ensureRoomBucket` 懒加载清理、`exportRich` 导出前兜底。运行时 `_knownSelfIds` 收集自身历史 id，`processTalk`/`_loadRoomHistory` 用 `_isOptimisticEchoDuplicate(talk, logs)` 静默跳过旧自身 id 回显（不 emit/不落盘/不计未读/不触发 AI）。不要按正文或时间简单全局去重（会误删用户连续发送的相同消息或其他用户消息）。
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
