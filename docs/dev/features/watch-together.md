# 功能卡：一起看视频（模块导航）

> **先读这张，再按改动位置选一张小卡。** 一起看由「独立同步服务 + 本地面板桥接 + 悬浮窗前端 + MSE 播放层」组成；不要再把整条链路当成 `app.js` 的一部分。

## 它解决什么

同一 DRRR 房间的成员打开一起看后自动进入同一个同步房间，共享当前视频、播放/暂停与进度。同步服务只同步**元数据和状态**，视频由每个观众的本机从源站拉取（面板代理解决跨域/Referer/Range）。支持直链 mp4/HLS 与 B 站；B 站主路径在本机用 MSE 合并音画，失败自动回退原生双轨。

## 模块小卡（按任务选读）

| 要改什么 | 先读小卡 | 主源码与入口 |
|---|---|---|
| 同步房间、成员/房主、控制权、聊天、SSE、限流/配额、快照、独立进程 CLI | [`watch-sync-server.md`](watch-sync-server.md) | `src/watch-sync-server.js`；`WatchSyncServer` |
| 面板同源 `/api/watch/*`、本地配置 `data/watch.json`、代码层锁定模式、同步服务反代、媒体代理防 SSRF、B 站解析、弹幕抓取、搜索源代理 | [`watch-bridge.md`](watch-bridge.md) | `src/watch.js`；`WatchBridge`；`src/watch-search-sources.js`；由 `PanelServer` 构造 |
| 一起看前端核心：模块边界、房间绑定/锁、成员与转让、音乐避让、代码地图 | [`watch-frontend.md`](watch-frontend.md) | `src/public/watch-together.js`、`src/public/watch-together.css`；`window.WatchTogether` |
| 悬浮框布局、窗口调整/分离、拖动缩放、小电视亮灯、点播入口 | [`watch-ui.md`](watch-ui.md) | 同上；`#watchMask`、`#wtSide`、`#btnWatch` 等 |
| 播放同步：权威时间线、自动/手动同步、断线保留、等待开播、预加载、片尾/自动连播、MSE 主路径与降级 | [`watch-playback-sync.md`](watch-playback-sync.md) | `watch-together.js`、`watch-mse.js` |
| 搜索页签、播放列表、本地收藏、弹幕 | [`watch-search-playlist.md`](watch-search-playlist.md) | `watch-together.js`、`watch-search-sources.js` |
| B 站 DASH 的 sidx 解析、同一 `<video>` 的 MSE 双 SourceBuffer 缓冲、Range 主备切换、seek/旧缓存回收、失败回退 | [`watch-mse.md`](watch-mse.md) | `src/public/watch-mse.js`；`window.WatchMse` / `module.exports` |
| 完整协议表、每个 UI 细节、历史方案与逐项测试记录 | [`watch-together-reference.md`](watch-together-reference.md) | 详细参考（非日常入口）；与当前实现不一致时以源码及上面模块小卡为准 |

## 接线（谁加载谁）

- `src/server.js` 的 `PanelServer` 构造并持有 `WatchBridge`，在 `_route` 中把 `/api/watch*` 交给 `WatchBridge.handle`；其余静态资源照常由 `_static` 提供。路由契约见 [`server-api.md`](server-api.md)。
- 前端由 `src/public/index.html` 加载：`watch-mse.js` 必须在 `watch-together.js` 之前；`watch-together.css` 在所有皮肤之后。模块自行注入弹层 DOM，不依赖 `app.js` 内部业务状态；只读取全局 `S` 的房间/账号信息和 `localStorage` 中的偏好。
- 账号侧只读 `AccountRuntime.snapshot()` 提供的 `room.realId` 与 `AccountManager.listAccounts()` 的 `roomRealId`（均由 `exactRoomId(room)` 给出），见 [`accounts-runtime.md`](accounts-runtime.md)。
- 手机通过局域网分享访问时，`src/lanshare.js` 对 `/api/watch/*` 有单独白名单与脱敏处理，见 [`lanshare.md`](lanshare.md)。

## 跨模块不变量

- **协议兼容**：同步服务的 URL、JSON 字段、SSE 事件名，以及本地桥接的 `/api/watch/*` 路径都是多端契约；改字段要同时检查同步服务、桥接、前端与详细参考的协议表。
- **同步与媒体解耦**：同步 SSE 断开不等于要销毁本地媒体；当前实现断线保留已加载的本地播放并在后台重连。房主是权威时间线来源，普通观看者本地拖动/播放只影响自己，点「同步到房主」或重新开启自动同步才硬对齐。
- **锁定配置与密钥**：`src/watch.js` 顶部的 `LOCKED_WATCH_SYNC_URL` / `LOCKED_WATCH_ACCESS_TOKEN` 只用于代码级锁定；任何真实值、真实部署地址、访问令牌、成员密钥、房主 `hostToken` 都不得写进公开文档、测试输出、发布说明或 zip；发布包的脱敏检查见 [`../how-to/release.md`](../how-to/release.md)。
- **不碰真实账号与服务做测试**：只用临时目录、假 DOM/媒体/`fetch`/`EventSource`、注入的假 `fetchImpl` 和唯一端口；不要用真实配置、真实房间或正在运行的面板验证。

## 改动后的基本验证

1. `node --check` 改到的 JS；符号定位用 [`../SYMBOL_MAP.md`](../SYMBOL_MAP.md)。
2. 服务端协议/清理逻辑用随机端口的假房间测试；桥接用假上游与假 `fetchImpl`；前端与 MSE 用仓库外临时 VM/mock 浏览器 API 回归对应场景。
3. 本次改动涉及的 SSE、房间锁、自动同步、MSE 回退、弹幕等真实浏览器体验仍需用户自行重启客户端并 `Ctrl+F5` 实机确认；具体验证清单见各小卡和[详细参考](watch-together-reference.md)。
