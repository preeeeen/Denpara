# Denpara 开发文档包

这是一套给**人类开发者和其他 AI 会话**使用的项目文档，目标是：不用每次通读整个 Denpara，也能知道该读哪个文件、改哪几个函数、哪些契约不能破坏、怎样安全验证。

本包随 Denpara 项目放在 `docs/dev/`；维护者的 Windows 工作区另有一份独立副本，并额外带一份本机专用的 `LOCAL-WORKSPACE.md`（不放进项目仓库，也不包含任何密钥）。

## 其他会话怎么用（3 步）

1. 先读 [`AGENTS.md`](AGENTS.md)（全局规则 + 项目地图 + 任务路由 + 跨模块检查清单）。
2. 根据任务只读一张相关功能卡，例如改日结/日记读 [`features/memory.md`](features/memory.md)，改更新读 [`features/updater.md`](features/updater.md)。
3. 再按卡片里的符号名打开目标源码的**相关片段**（用 grep / 行范围读取），改完按 [`how-to/testing.md`](how-to/testing.md) 验证，并更新 [`history/CHANGELOG.md`](history/CHANGELOG.md)。

给会话的提示词模板和更多例子见 [`how-to/with-ai-session.md`](how-to/with-ai-session.md)。

## 目录

| 文件 | 什么时候读 |
|---|---|
| [`AGENTS.md`](AGENTS.md) | 每次开始工作时先读（总入口/规则/路由/不变量） |
| [`SYMBOL_MAP.md`](SYMBOL_MAP.md) | 需要快速定位类/方法/路由的行号时；自动生成，不手改 |
| `LOCAL-WORKSPACE.md` | **仅工作区独立文档包有**：本机路径、运行中客户端、内部发布说明位置；项目内版本不包含此文件 |
| [`features/memory.md`](features/memory.md) | 日结/日记/侧写/摘要/记忆落盘 |
| [`features/ai-chat.md`](features/ai-chat.md) | AI 触发/回复/多 AI/提示词/发送 |
| [`features/accounts-runtime.md`](features/accounts-runtime.md) | 账号生命周期/登录/进房/轮询/Socket/聊天记录/导出/快照 |
| [`features/room-metadata-sync.md`](features/room-metadata-sync.md) | 房主改房名/简介/人数后的即时同步与轮询竞态 |
| [`features/room-presets.md`](features/room-presets.md) | 房主房间名/简介预设：侧栏入口、独立加宽弹窗、`/api/room/presets` 与 `data/room-presets.json` |
| [`features/music.md`](features/music.md) | 点歌/搜索/播放兜底/FM/专辑/音乐数据/同步听面板 |
| [`features/schedules-guards-lists.md`](features/schedules-guards-lists.md) | 定时播报/欢迎送别插嘴/安保/主人/白名单/封禁 |
| [`features/bot-commands.md`](features/bot-commands.md) | Bot 自定义指令触发词、20 条成功回复（点歌默认留白）、22 条逐指令失败回复开关（默认关闭留白）、独立指令白名单、独立 Bot 预设 |
| [`features/bot-custom-events.md`](features/bot-custom-events.md) | Bot 自定义事件：声明式事件/条件/动作规则、运行与循环抑制、面板编辑 |
| [`features/config-storage.md`](features/config-storage.md) | 配置默认值与保存链路、`config.json` / `data/` 持久化 |
| [`features/server-api.md`](features/server-api.md) | `/api/*` 路由/SSE/静态资源/面板请求契约 |
| [`features/updater.md`](features/updater.md) | 检查更新/下载安装/敏感信息复制/自动重启 |
| [`features/frontend-panel.md`](features/frontend-panel.md) | `app.js`/`index.html`/`style.css` 面板交互与状态 |
| [`features/skin-packs.md`](features/skin-packs.md) | 皮肤包（`src/skins/` 内置 + `data/skins/` 用户文件夹/zip 自动发现、`/api/skins`、动态主题） |
| [`features/lanshare.md`](features/lanshare.md) | 局域网分享模块（独立内网端口/可选密码/白名单脱敏/`/api/lanshare`/皮肤弹层入口） |
| [`features/watch-together.md`](features/watch-together.md) | **一起看视频模块导航（先读）**：组成、接线、跨模块不变量、该选哪张小卡 |
| [`features/watch-sync-server.md`](features/watch-sync-server.md) | 一起看同步服务：独立进程、房间/成员/房主、控制权、SSE、限流配额、快照 |
| [`features/watch-bridge.md`](features/watch-bridge.md) | 一起看本地桥接：`WatchBridge`、同源 `/api/watch/*`、锁定模式、媒体代理、B 站解析与弹幕抓取 |
| [`features/watch-frontend.md`](features/watch-frontend.md) | 一起看前端：悬浮窗、房间锁、自动/手动同步、断线保留本地播放、成员转让、弹幕 Canvas、音乐避让 |
| [`features/watch-mse.md`](features/watch-mse.md) | 一起看 B 站 DASH→MSE：sidx、`DashMsePlayer`、双 SourceBuffer 缓冲、范围主备、seek/回收、失败回退 |
| [`features/watch-together-reference.md`](features/watch-together-reference.md) | 一起看详细参考：完整协议表、实现细节、历史方案与逐项验证（按需深挖，非日常入口） |
| [`features/launcher-watchdog.md`](features/launcher-watchdog.md) | 启动器（Windows 批处理/VBS、macOS）/watchdog 守护/停止脚本与健康探测 |
| [`features/drrr-protocol.md`](features/drrr-protocol.md) | DRRR HTTP/Socket.IO/PoW/原生命令细节 |
| [`how-to/with-ai-session.md`](how-to/with-ai-session.md) | 怎么给其他 AI 会话下任务最省 token |
| [`how-to/testing.md`](how-to/testing.md) | 无真实数据的安全测试方法 |
| [`how-to/release.md`](how-to/release.md) | 版本号、更新分支、Release、脱敏打包通用清单 |
| [`history/CHANGELOG.md`](history/CHANGELOG.md) | 更新记录（1.2.3 / 1.2.2 / 1.2.1 / 1.2.0 / 1.1.7 / 1.1.6 / 1.1.5 / 1.1.4 / 1.1.3 / 1.1.2 / 1.1.1 / 1.1.0） |
| `tools/refresh-symbol-map.js` | 自动生成 `SYMBOL_MAP.md` 的小工具（无依赖，Node 直接跑；识别顶层与 UMD/IIFE 包装模块内函数和 `prototype` 方法） |

## 维护规则

- **AGENTS.md 是入口**：先改/确认它；任务路由表新增模块时同时加卡片和索引。
- **功能卡只写稳定契约**：职责边界、入口符号、依赖/被谁调用、拥有的数据、配置字段、验证点、坑。不要复制整段实现，不写会过期的绝对行号。
- **行号交给 `SYMBOL_MAP.md`**：代码变动后重新生成；不要把行号硬编码进功能卡。
- **大卡按模块拆小**：一个模块一张「定位小卡」（职责/入口符号/不变量/验证），完整协议表和逐项历史验证可留在 `*-reference.md`；新增卡要同时登记到 [AGENTS.md](AGENTS.md) 任务路由和本 README 目录。
- **新模块必须有索引**：新增 UMD/IIFE/独立前端模块时先跑刷新工具，确认 `SYMBOL_MAP.md` 不只有文件概览行、还有对应符号段；工具识别不到就扩展工具，不要默认缩进代码会被扫到。
- **两份同步**：项目 `docs/dev/` 与工作区 `Denpara-开发文档/` 的通用文档保持相同；`LOCAL-WORKSPACE.md` 只在工作区外部版存在。更新时以项目 `docs/dev/` 为主，再把通用文件复制到工作区，保留外部版 `LOCAL-WORKSPACE.md`。
- **不写敏感信息/本机绝对路径到项目版**：Tripcode、API Key、Cookie、真实房间/账号、Token 文件位置与内容、本机盘符路径都不要进项目 `docs/dev/`。
- 文档和代码冲突时以源码为准，并当场把卡片改准确。
