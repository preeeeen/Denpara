# Denpara 开发文档包

这是一套给**人类开发者和其他 AI 会话**使用的项目文档，目标是：不用每次通读整个 Denpara，也能知道该读哪个文件、改哪几个函数、哪些契约不能破坏、怎样安全验证。

本包随 Denpara 项目放在 `docs/dev/`，是**唯一源**；维护者的 Windows 工作区另有一份镜像，额外带本机专用的 `LOCAL-WORKSPACE.md` 与 `reference/`（不放进项目仓库，也不包含任何密钥）。通用文件用 `tools/sync-docs.js` 单向同步，不要手工维护两份。

## 其他会话怎么用（3 步）

1. 先读 [`AGENTS.md`](AGENTS.md)（全局规则 + 项目地图 + 任务路由 + 跨模块检查清单）。
2. 根据任务只读 **1–2 张**相关功能卡，例如改日结/日记读 [`features/memory.md`](features/memory.md)，改更新读 [`features/updater.md`](features/updater.md)。功能卡按「职责/入口符号/数据归属/不变量/验证点」组织，只读相关小节。
3. 用 `node docs/dev/tools/refresh-symbol-map.js --root . --symbol <符号名>`（或 `--file <相对路径>`）定位行号后，只读目标源码片段（grep / 行范围），改完按 [`how-to/testing.md`](how-to/testing.md) 验证，并更新当前功能卡、[`history/CHANGELOG.md`](history/CHANGELOG.md) 当前节与符号索引。

给会话的提示词模板和更多例子见 [`how-to/with-ai-session.md`](how-to/with-ai-session.md)。

## 目录

| 文件 | 什么时候读 |
|---|---|
| [`AGENTS.md`](AGENTS.md) | 每次开始工作时先读（总入口/规则/路由/不变量） |
| [`SYMBOL_MAP.md`](SYMBOL_MAP.md) | **不要整读**；自动生成，用 `tools/refresh-symbol-map.js --symbol/--file` 查询行号 |
| `LOCAL-WORKSPACE.md` | **仅工作区镜像有**：本机路径、运行中客户端、内部发布说明位置；项目内版本不包含此文件 |
| [`features/memory.md`](features/memory.md) | 日结/日记/侧写/摘要/记忆落盘 |
| [`features/ai-chat.md`](features/ai-chat.md) | AI 触发/回复/多 AI/提示词/发送 |
| [`features/accounts-runtime.md`](features/accounts-runtime.md) | 账号生命周期/登录/进房/事件驱动与一次性快照/Socket/聊天记录/导出/本地 np 心跳 |
| [`features/room-metadata-sync.md`](features/room-metadata-sync.md) | 房主改房名/简介/人数/原生打招呼/名称违禁词的同步与按需读取、快照竞态与 520/429 重试 |
| [`features/room-actions.md`](features/room-actions.md) | 房间管理动作唯一执行层：`RoomActions` 的校验/身份/保护/冷却/结果契约与各入口映射 |
| [`features/room-presets.md`](features/room-presets.md) | 房主房间名/简介/名称违禁词预设：侧栏入口、独立加宽弹窗、`/api/room/presets` 与 `data/room-presets.json` |
| [`features/music.md`](features/music.md) | 点歌/搜索/播放兜底/FM/专辑/音乐数据/同步听面板 |
| [`features/schedules-guards-lists.md`](features/schedules-guards-lists.md) | 定时播报/欢迎送别插嘴/安保/主人/白名单/封禁 |
| [`features/bot-commands.md`](features/bot-commands.md) | Bot 自定义指令触发词、成功/失败回复、点歌授权、独立 Bot 预设 |
| [`features/bot-custom-events.md`](features/bot-custom-events.md) | Bot 自定义事件：声明式事件/条件/动作规则、运行与循环抑制、面板编辑 |
| [`features/config-storage.md`](features/config-storage.md) | 配置默认值与保存链路、`config.json` / `data/` 持久化 |
| [`features/server-api.md`](features/server-api.md) | `/api/*` 路由/SSE/静态资源/面板请求契约 |
| [`features/updater.md`](features/updater.md) | 检查更新/下载安装/敏感信息复制/自动重启 |
| [`features/frontend-panel.md`](features/frontend-panel.md) | 面板壳/状态/SSE/思考日志与通用契约（前端组入口） |
| [`features/frontend-chat.md`](features/frontend-chat.md) | 账号栏/聊天输入/引用/三态/历史/成员/移动端/聊天记录查看器/数据查看 |
| [`features/frontend-config.md`](features/frontend-config.md) | 配置抽屉、AI 行为页签、Bot 配置/预设/自动保存、失败回复/白名单/自定义事件 UI |
| [`features/frontend-music.md`](features/frontend-music.md) | 音乐抽屉、同步听栏、空闲条、房间音乐锁前端裁决 |
| [`features/frontend-room.md`](features/frontend-room.md) | 房主内联编辑、房间预设弹窗、大厅/房间弹窗 |
| [`features/skin-packs.md`](features/skin-packs.md) | 皮肤包（`src/skins/` 内置 + `data/skins/` 用户文件夹/zip 自动发现、`/api/skins`、动态主题） |
| [`features/image-host.md`](features/image-host.md) | 图床：粘贴/拖拽/选图自动上传、URL 校验/状态接口、面板与聊天图片放大 |
| [`features/lanshare.md`](features/lanshare.md) | 局域网分享模块（独立内网端口/可选密码/白名单脱敏/`/api/lanshare`/皮肤弹层入口） |
| [`features/watch-together.md`](features/watch-together.md) | **一起看视频模块导航（先读）**：组成、接线、跨模块不变量、该选哪张小卡 |
| [`features/watch-sync-server.md`](features/watch-sync-server.md) | 一起看同步服务：独立进程、房间/成员/房主、控制权、SSE、限流配额、快照 |
| [`features/watch-bridge.md`](features/watch-bridge.md) | 一起看本地桥接：`WatchBridge`、同源 `/api/watch/*`、锁定模式、媒体代理、B 站解析与弹幕抓取 |
| [`features/watch-frontend.md`](features/watch-frontend.md) | 一起看前端核心：模块边界、房间锁与成员/转让、音乐避让、代码地图（先读） |
| [`features/watch-ui.md`](features/watch-ui.md) | 一起看界面：悬浮框布局、窗口调整/分离、拖动缩放、小电视亮灯、点播入口 |
| [`features/watch-playback-sync.md`](features/watch-playback-sync.md) | 一起看播放：权威时间线、自动/手动同步、断线保留、预加载/片尾/自动连播、MSE 降级 |
| [`features/watch-search-playlist.md`](features/watch-search-playlist.md) | 一起看搜索页签、播放列表、本地收藏、弹幕 |
| [`features/watch-mse.md`](features/watch-mse.md) | 一起看 B 站 DASH→MSE：sidx、`DashMsePlayer`、双 SourceBuffer 缓冲、范围主备、seek/回收、失败回退 |
| [`features/watch-together-reference.md`](features/watch-together-reference.md) | 一起看详细参考：完整协议表、实现细节、历史方案与逐项验证（按需深挖，非日常入口） |
| [`features/launcher-watchdog.md`](features/launcher-watchdog.md) | 启动器（Windows 批处理/VBS、macOS）/watchdog 守护/停止脚本与健康探测 |
| [`features/drrr-protocol.md`](features/drrr-protocol.md) | DRRR HTTP/Socket.IO/PoW/原生命令细节 |
| [`how-to/with-ai-session.md`](how-to/with-ai-session.md) | 怎么给其他 AI 会话下任务最省 token |
| [`how-to/testing.md`](how-to/testing.md) | 无真实数据的安全测试方法 |
| [`how-to/release.md`](how-to/release.md) | 版本号、更新分支、Release、脱敏打包通用清单 |
| [`history/CHANGELOG.md`](history/CHANGELOG.md) | **只读顶部当前节**：当前开发线（未发布 + 最近版本）；旧版本在 `history/archive/CHANGELOG-<主>.<次>.md` |
| `history/archive/` | 只读历史归档：`CHANGELOG-1.2.md`（1.2.0–1.2.2）、`CHANGELOG-1.0-1.1.md`（1.0–1.1） |
| `tools/refresh-symbol-map.js` | 生成/查询/校验 `SYMBOL_MAP.md`（无依赖）：默认生成；`--symbol`/`--file` 查询；`--check` 检查过期 |
| `tools/sync-docs.js` | 把项目 `docs/dev/` 同步到工作区镜像（保留 `LOCAL-WORKSPACE.md` 与 `reference/`；支持 `--check`/`--dry-run`） |
| `tools/check-docs.js` | 文档体检：相对链接可解析、每张功能卡都登记在 README/AGENTS 路由里 |

## 维护规则

- **AGENTS.md 是入口**：先改/确认它；任务路由表新增模块时同时加卡片和索引。入口保持精简（约 2–3k tokens 内），长不变量放卡片。
- **功能卡只写稳定契约**：职责边界、入口符号、依赖/被谁调用、拥有的数据、配置字段、验证点、坑。不要复制整段实现，不写会过期的绝对行号；单卡尽量 **≤ 3k tokens**，超过约 5k 就拆小卡，历史根因/逐次验证放入 `history/archive/` 或 `*-reference.md`。
- **行号交给 `SYMBOL_MAP.md`**：代码变动后重新生成并用 `--check` 确认；不要把行号硬编码进功能卡。日常用 `--symbol`/`--file` 查询，**不要整读**索引文件。
- **CHANGELOG 只保留当前开发线**：新记录只加在当前小节顶部；某版本线稳定/跨次版本后，把整节旧版本移到 `history/archive/CHANGELOG-<主>.<次>.md` 并在主文件顶部更新归档链接。回看只读当前节，不整读主文件或归档。
- **单一源同步**：项目 `docs/dev/` 是唯一源；工作区镜像用 `node docs/dev/tools/sync-docs.js --to <工作区文档目录>` 单向同步，`--check` 验证一致。`LOCAL-WORKSPACE.md` 与 `reference/` 仅留在工作区。
- **新模块必须有索引**：新增 UMD/IIFE/独立前端模块时先跑刷新工具并确认 `SYMBOL_MAP.md` 有对应符号段；工具识别不到就扩展工具并更新 `descriptions`，不要默认缩进代码会被扫到。
- **文档体检**：提交/收尾前跑 `node docs/dev/tools/check-docs.js`；新增/改名功能卡要同时登记到本 README、`AGENTS.md` 路由，并跑 `sync-docs.js`。
- **不写敏感信息/本机绝对路径到项目版**：Tripcode、API Key、Cookie、真实房间/账号、Token 文件位置与内容、本机盘符路径都不要进项目 `docs/dev/`。
- 文档和代码冲突时以源码为准，并当场把卡片改准确。