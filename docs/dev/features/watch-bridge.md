# 功能卡：一起看本地面板桥接（`src/watch.js`）

> 所属：[一起看视频导航](watch-together.md)。完整路由字段、安全细节和验证记录见[详细参考](watch-together-reference.md)。

## 定位与边界

- `src/watch.js` 导出 `WatchBridge`，由 `PanelServer` 构造并持有为 `this.watch`；它是浏览器访问一起看的**同源 `/api/watch/*` 入口**。职责是本地配置、转发同步服务、本机媒体代理、B 站解析与弹幕抓取，不维护同步房间状态机（那是[同步服务](watch-sync-server.md)）。
- 本地配置单独存 `data/watch.json`（默认包含 `syncUrl/nickname/lastRoomId/enabled/accessToken` 等），**不写 `config.json`**；因此不要把它合并进账号配置或 `client.*`。
- 文件顶部的 `LOCKED_WATCH_SYNC_URL` / `LOCKED_WATCH_ACCESS_TOKEN` 支持代码层锁定同步服务：**分发版必须保留真实的同步服务地址和访问令牌，这是一起看能连接共享同步服务的内置配置，不是需要移除的私人凭据。发布到更新分支/打 ZIP/脱敏审查时严禁清空、打码、替换或删除这两个常量，也不要把它们移到 `data/watch.json`。** 未填写时才会退回面板手动配置；源码旁的醒目注释和根/开发 AGENTS、发布清单都写明了这一例外。公开文档、回执、日志和回复里只说明机制，不要抄录常量值；其它凭据（`config.json`、session、GitHub PAT 等）仍按原规则脱敏。

## 代码地图

| 关注点 | 入口符号 |
|---|---|
| 构造/配置 | `WatchBridge.constructor`、`_initLockedConfig`、`_loadConfig`、`_saveConfig`、`_log`、`_statePayload` |
| 请求分发 | `WatchBridge.handle`；本地 `_handleConnect` 处理 `state/config/connect` |
| 同步服务反代 | `_proxySync`（附访问令牌/路径前缀并管道 JSON/SSE），`_fetchJson`、`_expandB23`；其余 `/api/watch/*` 如 `health/time/drrr/enter|peek/rooms...` 透传给同步服务 |
| 本机媒体代理 | `_handleProxy`、`_pipeMedia`、`_refererFor`、`parseHttpUrl`、`assertPublicUrl`、`isPrivateIp`/`normalizeIpString` 等地址校验；只允许公网 http/https，逐跳校验重定向，透传 Range/HEAD |
| B 站解析 | `_handleResolve`、`parseBilibiliView`、`parseBilibiliPlayUrl`、`pickDashAudio`、`qualityLabel`、`extractBvidFromText`、`parseByteRange`、`dashMseMeta`、`normMediaUrl` |
| 弹幕本地接口 | `_fetchDanmaku`、`_handleDanmaku`、`parseBilibiliDanmakuXml`、`decodeXmlText`；成功/失败缓存策略在详细参考 |
| 独立/共享小工具 | `safeJson`、`cleanToken`、`readBody`、`readJson`、`normMediaUrl` 等纯函数可直接离线单测 |

## 当前本地接口（与转发路径区分）

- `GET /api/watch/state`：返回脱敏本地配置、锁定标志、功能开关（如弹幕）与服务端时间；不回显 access token 明文。
- `POST /api/watch/config`（兼容 `/api/watch/connect`）：保存本地配置，可按字段局部更新；锁定模式下地址/令牌/清除令牌被拒绝，只允许切换 `enabled` 等允许项。
- `GET/HEAD /api/watch/proxy?url=&referer=`：本机代理上游媒体；带 UA/Referer/Range，SSRF/DNS 私网/内网/回环/保留地址与重定向全部阻断。`allowLoopbackProxy` 仅供受控测试/特殊部署，不能默认放开。
- `POST /api/watch/resolve {url|bvid,cid?}`：展开 B 站短链/解析 BV，请求公开 `view` 与 `playurl`，返回清晰度元数据（含 `mimeType/codecs/SegmentBase/audio` 等供 MSE）；不携带登录 Cookie。
- `GET /api/watch/danmaku?cid=`：从 B 站公开 XML 拉取录播弹幕并清洗成前端可用条目，仅本机使用；详细字段、上限与 TTL 见参考。
- 其余 `/api/watch/*` 转发到配置的同步服务；启用 token 时自动加 `X-Watch-Access`，SSE 直接管道透传。转发失败返回 502 JSON，不要把它伪装成空房间成功。

## 接线与不变量

- `PanelServer` 构造时注入 `dataDir`、测试用 `fetchImpl`、`watchAllowLoopbackProxy`、日志等；`server.js` 路由必须保持 `/api/watch*` 在其它 `/api/*` 之前处理，静态资源后行。
- `src/lanshare.js` 的 `DEFAULT_ALLOW` 与 `DEFAULT_POST_FIELDS` 定义分享端可见的 watch 路径与字段；新增本地敏感配置时先检查脱敏，不要把 access token、上游同步令牌或成员密钥放进公开 `state`。
- 代理与解析属于本机网络边界：不要为图方便跳过 `assertPublicUrl` 或把任意 URL 交给服务端/客户端直连；重定向每一跳都要重新校验。
- `.command` 等启动器无关；本模块无 npm 依赖、无构建，修改后 `node --check src/watch.js`。离线测试用假 `fetchImpl`/本机假上游 + 唯一端口，不请求真实面板或真实账号。
