# Denpara 开发入口（AGENTS）

> 给开发者与 AI 编程会话的总入口。**先读本文件，再按任务路由只读 1–2 张功能卡 + 目标符号附近的源码**；不要一开始通读仓库。
> 文档包：项目 `docs/dev/`（唯一源）；Windows 工作区镜像带 `LOCAL-WORKSPACE.md` 与本机 `reference/`，由 `tools/sync-docs.js` 从项目同步。目标代码根目录是含 `package.json`（`"name": "denpara"`）的目录。
> **省 token 约定**：定位符号用 `node docs/dev/tools/refresh-symbol-map.js --root . --symbol <名>` 或 `--file <相对路径>`，不要整读 `SYMBOL_MAP.md`；`history/CHANGELOG.md` 只读顶部当前节，旧版本在 `history/archive/`，不要整读。

## 0. 最低规则

- **运行环境**：Node.js 22+，无 npm 运行时依赖、无前端构建/打包。不要引入 express / axios / vite / TypeScript 等。
- **真实敏感数据绝不能用于测试或写入文档**：真实 `config.json`、`config.*.bak.json`、`.env*`、`data/`（尤其 `data/accounts/*/session.json`、`chatlogs/`、`memory.json`、`data/ai-presets.json`）、任何真实 Tripcode / API Key / Cookie / 主人 TC / 房间 ID / 聊天内容都不能打印、复制进测试或文档。测试只用**临时目录 + 假配置 + 假数据 + 唯一端口**。
- **一起看内置同步配置是明确例外，不要脱敏**：`src/watch.js` 顶部的 `LOCKED_WATCH_SYNC_URL` 与 `LOCKED_WATCH_ACCESS_TOKEN` 是客户端使用共享同步服务所必需的内置配置，不是开发者私人账号凭据。打发布包、推更新分支、脱敏/安全审查或重构该文件时必须原样保留真实值，**严禁清空、打码、替换或把两个常量移出源码**；公开文档、回执和回复只说明机制，不抄录常量值。其它配置/账号/密钥仍按上一条严格脱敏。
- **不要擅自重启或停止用户正在运行的客户端**。改完只落盘并提醒用户自行重启 + `Ctrl+F5` 刷新面板。
- **保持契约兼容**：除非需求明确，不改 `/api/*` 路径/字段、SSE 事件名、`config.json` 字段、`data/` 文件名与旧数据读取兼容。
- **房间状态已去轮询**：当前代码没有周期 `/room?api=json` 或 `/json.php` 请求，房间资料/成员/np/欢迎语由 Socket 事件与一次性快照维护；`pollIntervalMs` 只是兼容字段，不再驱动周期请求。历史 `history/CHANGELOG.md`、归档和功能卡旧小节里的 `pollOnce/_runLoop/_onlineStep/_wakeLoop`、 “每轮轮询/下一轮”只描述旧实现，不得据此恢复轮询；当前契约见 `features/accounts-runtime.md` 的「去轮询架构」和 `features/room-metadata-sync.md` 顶部。
- **个人化差异**只在 `src/personal.js`、`src/public/personal.js`；不要把私人默认值、Token、本机路径写进共享源码或公开文档。
- **发布红线**：不提交真实配置/数据/日志/密钥；`main` 分支保持原样；细节见 [`how-to/release.md`](how-to/release.md) 和工作区 `LOCAL-WORKSPACE.md`。
- **文档定位**：本文件是导航，不替代源码。功能卡只写稳定契约、入口符号、数据归属和坑点，不贴整段实现；接口/行为变化要更新对应卡片、`history/CHANGELOG.md` 当前节并刷新符号索引。

## 1. 快速项目地图（入口符号按需用索引查询）

| 路径 | 职责 |
|---|---|
| `index.js`、`watchdog.js`、`启动器/` | 启动入口/守护/停服；Windows（`.bat`/`.vbs`）与 macOS（`.command`）启动器 |
| `src/config.js`、`src/store.js` | 配置默认值/合并/规范化；JSON 原子落盘、防抖保存 |
| `src/accounts.js` | `AccountRuntime`（生命周期/事件驱动房间状态/一次性快照/收发/记录/本地 np 心跳）+ `AccountManager`（配置/注册表/广播） |
| `src/room-actions.js` | 房间管理动作唯一执行层（校验/身份解析/保护规则/冷却/统一结果）；面板、AI 指令、自定义事件、保安与黑名单扫描共用 |
| `src/drrr.js`、`src/conn.js`、`src/pow.js`、`src/talk.js` | DRRR HTTP API/PoW、Socket.IO 实时连接、talk 规范化/本地化 |
| `src/ai.js`、`src/providers.js` | `AIBrain`（触发/回复/记忆日结/指令/播报）+ 多 Provider 适配 |
| `src/music.js`、`src/music-library.js`、`src/music-provider.js` | 点歌/搜索/官方补源与登录态/播放兜底/FM/专辑/收藏历史重播；音乐库纯函数；`src/vendor/qrcode-generator.js` 仅生成登录二维码 |
| `src/banlist.js`、`src/presence.js`、`src/colors.js`、`src/hanconv.js` | 黑名单/安保、成员在场去重、名字颜色、简繁转换 |
| `src/server.js` | 本地 HTTP/SSE 服务、全部 `/api/*` 路由、配置保存、静态资源 |
| `src/watch-sync-server.js`、`src/watch.js`、`src/watch-search-sources.js` | 一起看：独立同步服务 + 本机桥接/媒体代理/B 站解析/弹幕 + 搜索源 |
| `src/skins.js`、`src/skins/`、`src/imagehost.js` | 皮肤包扫描/校验/资源解析；图床上传适配 |
| `src/lanshare.js`、`src/updater.js` | 局域网分享网关；在线检查/下载/保留敏感信息/替换 |
| `src/public/` | 无构建静态面板与独立前端模块（`app.js`、`index.html`、`style.css`、`watch-*`、`bot-commands.js`、`bot-events.js` 等） |
| `data/`（运行时） | 每账号数据 + 全局预设/字体/日志/房间预设/用户皮肤包（文档只写结构，不写真实值） |

## 2. 任务路由（按需读 1–2 张卡）

| 你要做什么 | 先读卡片 | 通常落点 |
|---|---|---|
| 日结/日记/侧写/摘要/记忆落盘/漏写补写 | [`features/memory.md`](features/memory.md) | `src/ai.js`、`src/accounts.js`、`server.js /api/view` `/api/ai` |
| AI 回复/触发条件/提示词/多 AI/发送消息 | [`features/ai-chat.md`](features/ai-chat.md) | `src/ai.js`、`src/providers.js`、`server.js /api/send` |
| 账号状态/登录/进房/断线重连（去轮询/事件驱动/一次性快照）/Socket/聊天记录/导出 | [`features/accounts-runtime.md`](features/accounts-runtime.md) | `src/accounts.js`、`src/drrr.js`、`conn.js`、`server.js /api/history*` |
| 聊天记录前端选择/搜索/导出（🗒️ 查看器） | [`features/frontend-chat.md`](features/frontend-chat.md)、[`features/server-api.md`](features/server-api.md) | `src/public/temp-log-viewer.js`、`app.js`、`/api/history/log` |
| 房间资料同步/改房名简介/踢人封禁/转让房主/房主打招呼 + 520/429 重试 | [`features/room-metadata-sync.md`](features/room-metadata-sync.md)、[`features/drrr-protocol.md`](features/drrr-protocol.md) | `src/drrr.js`、`src/accounts.js`、`server.js` |
| 房间管理动作统一执行层（updateRoom/kick/ban/unban/handover） | [`features/room-actions.md`](features/room-actions.md) | `src/room-actions.js`、`accounts.js`、`ai.js`、`banlist.js`、`server.js` |
| 房主房间名/简介/名称违禁词预设（侧栏独立弹窗、仅当前房主） | [`features/room-presets.md`](features/room-presets.md) | `server.js /api/room/presets`、`accounts.snapshot()`、`drrr.js updateRoom`、`app.js`、`style.css .rp-*` |
| 点歌/搜索/官方补源/登录/FM/专辑/收藏历史/同步听面板 | [`features/music.md`](features/music.md)、[`features/frontend-music.md`](features/frontend-music.md) | `src/music.js`、`music-provider.js`、`music-library.js`、`accounts.js`、`server.js /api/music/*`、`app.js` npbar |
| 定时播报/欢迎送别/插嘴/安保/主人/成员权限/封禁 | [`features/schedules-guards-lists.md`](features/schedules-guards-lists.md) | `src/members.js`、`ai.js`、`banlist.js`、`config.js`、`server.js` |
| Bot 自定义触发词/成功回复/逐指令失败回复/点歌授权 | [`features/bot-commands.md`](features/bot-commands.md)、[`features/music.md`](features/music.md) | `src/public/bot-commands.js`、`ai.js`、`music.js`、`server.js`、`app.js`、`members.js` |
| Bot 自定义事件（声明式 事件→条件→动作；无 eval） | [`features/bot-custom-events.md`](features/bot-custom-events.md) | `src/public/bot-events.js`、`src/ai.js`、`app.js` |
| Bot 预设（独立于 AI 预设） | [`features/server-api.md`](features/server-api.md)、[`features/frontend-config.md`](features/frontend-config.md)、[`features/bot-commands.md`](features/bot-commands.md)、[`features/bot-custom-events.md`](features/bot-custom-events.md) | `server.js /api/bot/presets`、`app.js` 预设区 |
| 新增/修改配置字段、默认值、保存回填、迁移 | [`features/config-storage.md`](features/config-storage.md) | `config.js` → `server.js _applySave` → `accounts.js snapshot` → `app.js` |
| 全局网络代理（直连 / 跟随系统 / 手动，`client.proxy`） | [`features/config-storage.md`](features/config-storage.md)、[`features/frontend-config.md`](features/frontend-config.md) | `src/proxy.js`、`config.js`、`server.js /api/client/config`、`app.js` |
| 新增/修改 HTTP API、SSE、静态资源、面板请求 | [`features/server-api.md`](features/server-api.md) | `src/server.js _route`、`app.js apiGet/apiPost/connectStream` |
| 在线检查更新/启动自动检查弹窗/下载安装/敏感文件保留/自动重启 | [`features/updater.md`](features/updater.md) | `src/updater.js`、`server.js /api/update/*`、`app.js`、`index.html` 更新弹窗 |
| 一起看视频：服务/桥接/MSE/协议参考（先读导航） | [`features/watch-together.md`](features/watch-together.md) → [`watch-sync-server.md`](features/watch-sync-server.md)、[`watch-bridge.md`](features/watch-bridge.md)、[`watch-mse.md`](features/watch-mse.md)、[`watch-together-reference.md`](features/watch-together-reference.md) | `src/watch-sync-server.js`、`watch.js`、`watch-search-sources.js`、`watch-mse.js`、`server.js /api/watch/*` |
| 一起看前端核心（模块边界/房间锁/成员转让/音乐避让/代码地图） | [`features/watch-frontend.md`](features/watch-frontend.md) | `src/public/watch-together.js`、`watch-together.css` |
| 一起看界面布局/窗口调整/拖动缩放/小电视亮灯/点播入口/播放条已缓冲范围 | [`features/watch-ui.md`](features/watch-ui.md) | `src/public/watch-together.js`、`watch-together.css` |
| 一起看播放同步/自动连播/预加载/MSE 主路径与降级 | [`features/watch-playback-sync.md`](features/watch-playback-sync.md) | `watch-together.js`、`watch-mse.js` |
| 一起看搜索页签/播放列表/本地收藏/弹幕 | [`features/watch-search-playlist.md`](features/watch-search-playlist.md) | `watch-together.js`、`watch-search-sources.js` |
| 图床（粘贴/拖拽/选图→上传→填 URL；已有原链接不转存）/聊天图片放大 | [`features/image-host.md`](features/image-host.md)、[`features/frontend-chat.md`](features/frontend-chat.md) | `src/imagehost.js`、`server.js /api/imagehost/*`、`app.js` |
| 局域网分享（手机访问/密码/白名单代理/脱敏） | [`features/lanshare.md`](features/lanshare.md) | `src/lanshare.js`、`server.js /api/lanshare`、`app.js` |
| 皮肤包（内置 `src/skins/` + 用户 `data/skins/` 文件夹/zip） | [`features/skin-packs.md`](features/skin-packs.md) | `src/skins.js`、`src/skins/`、`server.js /api/skins`、`app.js` |
| 启动器 / watchdog 守护 / 停止 / 健康探测 | [`features/launcher-watchdog.md`](features/launcher-watchdog.md) | `启动器/`、`watchdog.js`、`index.js`（判活必须用 `/api/accounts`） |
| 前端壳/全局状态/SSE/思考日志/通用契约 | [`features/frontend-panel.md`](features/frontend-panel.md) | `src/public/app.js`、`index.html`、`style.css` |
| 前端聊天/输入/历史/成员/移动端/聊天记录查看器/数据查看 | [`features/frontend-chat.md`](features/frontend-chat.md) | `app.js`、`temp-log-viewer.js`、`style.css` |
| 前端配置抽屉 / AI 行为页签 / Bot 配置 / 预设/自动保存 | [`features/frontend-config.md`](features/frontend-config.md) | `app.js`、`bot-commands.js`、`bot-events.js`、`style.css` |
| 前端音乐抽屉 / 同步听 / 空闲条 / 房间音乐锁 | [`features/frontend-music.md`](features/frontend-music.md) | `app.js` npbar 区、`style.css`；后端 [music.md](features/music.md) |
| 前端房主内联编辑 / 房间预设弹窗 / 大厅与房间弹窗 | [`features/frontend-room.md`](features/frontend-room.md) | `app.js`、`style.css` |
| 前端主题/皮肤 UI | [`features/skin-packs.md`](features/skin-packs.md) | `app.js` 外观/主题、`src/skins/`、`skins.js` |
| DRRR 协议/登录/PoW/进房/发消息/原生命令/实时连接 | [`features/drrr-protocol.md`](features/drrr-protocol.md) | `src/drrr.js`、`conn.js`、`pow.js`、`talk.js` |

> 符号行号：`node docs/dev/tools/refresh-symbol-map.js --root . --symbol <符号名>`（可加 `--json`）或用 `--file <文件>` 查看某文件全部符号。行号会随改动漂移，优先按符号名定位。

## 3. 跨模块改动检查清单

- **配置字段**：按 [`features/config-storage.md`](features/config-storage.md) 的链路改全 `config.js` 默认值/规范化 → `server.js _applySave` 校验/赋值（敏感字段留空=不修改）→ `accounts.js snapshot()` → `app.js` 表单/回填/保存 → 消费模块 → 文档；旧配置缺字段要有默认值。
- **HTTP API / SSE**：路由集中在 `src/server.js _route`，沿用 `_json(res, code, {ok,...})` 与 `try/catch`；面板用 `app.js` 的 `apiGet/post`、`connectStream(id)`（`/api/stream`）与 `/api/sound-stream`；不要无故改字段/事件名，新 API 至少做临时副本冒烟。
- **共享对象与落盘**：`AccountRuntime` 把同一份 `memory`、`dailyLogs`、`aiDiaries`、`chatLogs` 引用交给 `AIBrain`/`MusicManager`，**不要改成拷贝**；`memory.json` 防抖由 `saveMemoryNow/stopSavers` flush，`extra.json` 走 `markExtraDirty()`，`session.json` 原子写且需身份匹配；`config.json` 经 `manager.saveConfig()` 原子写；任何同步 `pushState()` 立即只发快照给面板，不要求面板等下一轮轮询或下一次快照。旧 `chatlogs.json`/`from-to` 记录保持兼容。详见 [`features/accounts-runtime.md`](features/accounts-runtime.md)。
- **房间资料同步/520**：`updateRoom` 成功后立即 `onRoomMetaChanged` → `AccountManager.applyRoomMetaChange` 同步本账号与同房间账号；`refreshRoomSnapshot` 用 `_roomMetaRev` 丢弃并发旧快照（最多重取 2 次，仍冲突合并本地 patch）；管理动作 5xx 先回读确认已生效再决定是否重试（不重复 POST）。完整不变量、事件类型与测试点见 [`features/room-metadata-sync.md`](features/room-metadata-sync.md)。
- **去轮询/房间状态入口**：房间资料、成员、np、欢迎语统一从 Socket 事件或 `refreshRoomSnapshot` 进入，对应入口为 `_applyRoomSnapshot`、`_applyRoomMetaPatch`、`_applyNpObservation`、`_applyUserProfileTalk`、`_syncRoomWelcome`；成员变化以 `user-profile` 为权威事件，np 新鲜度由 `AccountManager.startNpHeartbeat/_refreshLocalNpFreshness` 本地续新（不发请求），不要重新引入周期 `/room?api=json` 或 `/json.php`。`_roomConfirmed`/`_roomVerifyTimer` 的重连确认与 4 秒宽限、单次快照 429 有限退避、欢迎语按需读取的细节见 [`features/accounts-runtime.md`](features/accounts-runtime.md)、[`features/room-metadata-sync.md`](features/room-metadata-sync.md)。
- **房间管理动作**：所有入口的 `updateRoom/kick/ban/unban/handover` 必须调 `roomActions`，不要直接 `client.updateRoom/kick/...`；校验、身份解析、白名单/管理员/自己保护、封禁冷却和结果码在 [`features/room-actions.md`](features/room-actions.md)，DrrrClient 仍管协议重试/回读，不能重复实现。
- **历史记录排序/去重**：新历史必须按 `ts` 合并进对应时间段并保持 `self-join`/`room-switch` 锚点；可见系统动态（`join/leave/timeout/new-host/knock`）不要从历史跳过；自己的系统事件与乐观回显去重按 `accounts-runtime.md` 的规则，不要按正文/时间全局去重。详见 [`features/accounts-runtime.md`](features/accounts-runtime.md)。
- **在线更新**：`src/updater.js` 只选严格高于当前的最高版本分支；`copySensitiveInfo` 必须保留根 `config*.json`/`.env*`、整个 `data/`（排除 `data/updates/`）、`src/personal.js`、`src/public/personal.js` 与 config 引用的 custom provider 模块；新增持久化数据要同步复制清单。详见 [`features/updater.md`](features/updater.md)。
- **一起看**：先读导航卡；内置同步常量不可脱敏；前端房间屏障/权限/SSE 重连语义以 `watch-together.md` 与各层卡片为准。

## 4. 改完之后的验证与维护

- 每个改过的 JS 跑 `node --check <文件>`（`app.js` 也适用），不要只依赖浏览器无报错。
- 行为改动在**临时副本**写最小测试（Node 内置 `node:test` 即可），不用真实 `config.json`/`data/`、不动运行中的服务；见 [`how-to/testing.md`](how-to/testing.md)。
- 符号索引（在 Denpara 根目录执行）：
  ```powershell
  node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md
  node docs/dev/tools/refresh-symbol-map.js --root . --symbol handleTalk   # 查询，不写文件
  node docs/dev/tools/refresh-symbol-map.js --root . --file src/ai.js      # 单文件符号清单
  node docs/dev/tools/refresh-symbol-map.js --root . --check               # CI 式检查是否过期
  ```
- 行为/接口变化更新：对应 `features/*.md` + `history/CHANGELOG.md` **当前节**（旧版本已归档到 `history/archive/`，不要往里加新记录）+ 符号索引。文档检查：`node docs/dev/tools/check-docs.js`，符号索引过期检查：`node docs/dev/tools/refresh-symbol-map.js --root . --check`。
- 工作区镜像同步（在项目根执行，会保留工作区的 `LOCAL-WORKSPACE.md` 与 `reference/`）：
  ```powershell
  node docs/dev/tools/sync-docs.js --to <工作区文档目录>
  node docs/dev/tools/sync-docs.js --to <工作区文档目录> --check
  ```
- 收尾只报告改了哪些文件/符号、怎样验证、还有什么风险；不要把敏感值或整段日志贴进回复。