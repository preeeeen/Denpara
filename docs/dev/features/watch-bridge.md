# 功能卡：一起看本地面板桥接（`src/watch.js`）

> 所属：[一起看视频导航](watch-together.md)。完整路由字段、安全细节和验证记录见[详细参考](watch-together-reference.md)。

## 定位与边界

- `src/watch.js` 导出 `WatchBridge`，由 `PanelServer` 构造并持有为 `this.watch`；它是浏览器访问一起看的**同源 `/api/watch/*` 入口**。职责是本地配置、转发同步服务、本机媒体代理、B 站解析、弹幕抓取与搜索源代理，不维护同步房间状态机（那是[同步服务](watch-sync-server.md)）。搜索源清单和接口/解析地址单独放在 `src/watch-search-sources.js`，前端只拿到 `{id,name}`。
- 本地配置单独存 `data/watch.json`（默认包含 `syncUrl/nickname/lastRoomId/enabled/accessToken` 等），**不写 `config.json`**；因此不要把它合并进账号配置或 `client.*`。
- 文件顶部的 `LOCKED_WATCH_SYNC_URL` / `LOCKED_WATCH_ACCESS_TOKEN` 支持代码层锁定同步服务：**分发版必须保留真实的同步服务地址和访问令牌，这是一起看能连接共享同步服务的内置配置，不是需要移除的私人凭据。发布到更新分支/打 ZIP/脱敏审查时严禁清空、打码、替换或删除这两个常量，也不要把它们移到 `data/watch.json`。** 未填写时才会退回面板手动配置；源码旁的醒目注释和根/开发 AGENTS、发布清单都写明了这一例外。公开文档、回执、日志和回复里只说明机制，不要抄录常量值；其它凭据（`config.json`、session、GitHub PAT 等）仍按原规则脱敏。

## 代码地图

| 关注点 | 入口符号 |
|---|---|
| 构造/配置 | `WatchBridge.constructor`、`_initLockedConfig`、`_loadConfig`、`_saveConfig`、`_log`、`_statePayload` |
| 请求分发 | `WatchBridge.handle`；本地 `_handleConnect` 处理 `state/config/connect` |
| 同步服务反代 | `_proxySync`（附访问令牌/路径前缀并管道 JSON/SSE），`_fetchJson`、`_expandB23`；其余 `/api/watch/*` 如 `health/time/drrr/enter|peek/rooms...` 透传给同步服务 |
| 本机媒体代理 | `_handleProxy`、`_pipeMedia`、`_refererFor`、`parseHttpUrl`、`assertPublicUrl`、`isPrivateIp`/`normalizeIpString` 等地址校验；只允许公网 http/https，逐跳校验重定向，透传 Range/HEAD |
| B 站解析 | `_handleResolve`、`_resolveBilibiliPgcEp`、`_resolveBilibiliPgcPlay`、`parseBilibiliView`、`parseBilibiliPlayUrl`、`pickDashAudio`、`qualityLabel`、`extractBvidFromText`、`parseByteRange`、`dashMseMeta`、`normMediaUrl` |
| 搜索源代理 | `_handleSearch`、`_handleSearchParse`、`_fetchJson`（可带源 Referer）、`_fetchText`；源清单/解析适配在 `src/watch-search-sources.js`：`listWatchSearchSources`、`searchWatchSource`、`resolveWatchSearchSource`、`parseAppleSearch`/`parseApplePlayUrls`、`parseBilibiliTypeSearch`（番剧/影视）、`parseBilibiliVideoSearch`（普通长视频）、`parseDurationText` |
| 弹幕本地接口 | `_fetchDanmaku`、`_handleDanmaku`、`parseBilibiliDanmakuXml`、`decodeXmlText`；成功/失败缓存策略在详细参考 |
| 独立/共享小工具 | `safeJson`、`cleanToken`、`readBody`、`readJson`、`normMediaUrl` 等纯函数可直接离线单测 |

## 当前本地接口（与转发路径区分）

- `GET /api/watch/state`：返回脱敏本地配置、锁定标志、功能开关（如弹幕）与服务端时间；不回显 access token 明文。
- `POST /api/watch/config`（兼容 `/api/watch/connect`）：保存本地配置，可按字段局部更新；锁定模式下地址/令牌/清除令牌被拒绝，只允许切换 `enabled` 等允许项。
- `GET/HEAD /api/watch/proxy?url=&referer=`：本机代理上游媒体；带 UA/Referer/Range，SSRF/DNS 私网/内网/回环/保留地址与重定向全部阻断。`allowLoopbackProxy` 仅供受控测试/特殊部署，不能默认放开。
- `POST /api/watch/resolve {url|bvid,cid?}`：展开 B 站短链/解析 BV，请求公开 `view` 与 `playurl`，返回清晰度元数据（含 `mimeType/codecs/SegmentBase/audio` 等供 MSE）；番剧/影视页走 PGC 分支见下条；不携带登录 Cookie。
- `GET /api/watch/danmaku?cid=`：从 B 站公开 XML 拉取录播弹幕并清洗成前端可用条目，仅本机使用；详细字段、上限与 TTL 见参考。
- `GET /api/watch/search/sources`：只返回 `{id,name}`，不暴露搜索/解析地址。
- `GET /api/watch/search?source=&q=&page=`：代理搜索。B 站走分类搜索 `x/web-interface/search/type`，按 `searchTypes:['media_bangumi','media_ft','video']` 顺序请求番剧、影视与普通视频分组并合并去重（每页都查同样分组，不请求综合搜索 `all/v2`；请求自动带临时 `buvid3` Cookie 规避 HTTP 412 风控）。普通视频分组按 `videoDurations:['2','3','4']`（10–30/30–60/60 分钟以上）分别请求并加 `order=totalrank`，`parseBilibiliVideoSearch` 只保留时长 ≥ `longVideoMinSeconds:600` 的结果，短视频/切片在解析阶段丢弃，不调用任何短视频接口。番剧/影视返回项含 `remarks`（角标/地区/上映信息）、`url` 与 `lines` 选集；普通长视频返回 `bvid`、`duration`、`remarks`（时长·UP 主），苹果 CMS 解析保留 `parseAppleSearch`；当前内置 `bilibili`（B 站，`type:'bilibili'`）与 7 个实测可用的苹果 CMS V10 直链源（`type:'apple'`、`parseMode:'direct'`、`ac=detail` 失败回退 `videolist`，`vod_play_from/vod_play_url` 多线路/多集，`parseApplePlayUrls` 把含 `.m3u8` 的线路排前）：`iqy` 爱奇艺（`https://iqiyizyapi.com/api.php/provide/vod`）、`uku` U库（`https://api.ukuapi88.com/api.php/provide/vod`，偶发超时/空结果）、`zy360` 360资源（`https://360zyzz.com/api.php/provide/vod`）、`hn` 红牛资源（`https://www.hongniuzy2.com/api.php/provide/vod`，`hnm3u8` 直链线）、`hy` 虎牙资源（`https://www.huyaapi.com/api.php/provide/vod`，`hym3u8`）、`hh` 豪华资源（`https://hhzyapi.com/api.php/provide/vod`，`hhm3u8`）、`md` 魔都动漫（`https://caiji.moduapi.cc/api.php/provide/vod`，偶发超时）。旧配置里连接超时/被重置/返回 HTML/不支持关键词的源（量子、非凡、最大点播 `zuidazy.me`、暴风、魔都 `mdzyapi.com`、天涯、极速、如意、茅台、电影天堂等）已移除；「最大资源 `api.zuidapi.com`」「无尽影视 `api.wujinapi.com`」虽然可播放但忽略 `wd` 只返回全量最新列表，不作为搜索源。`id` 必须唯一，新增苹果 CMS 源只需在 `src/watch-search-sources.js` 的 `WATCH_SEARCH_SOURCES` 追加配置，无需改前端或 `src/watch.js`。单个分组请求失败时跳过该分组，至少一个成功即返回部分结果。
- `POST /api/watch/search/parse {source,url,title?}`：校验 http(s) 地址后解析播放。B 站回 `kind:'bilibili'` 复用 `/api/watch/resolve`；直链/苹果 CMS 回 `kind:'url'`；配置了 `parseUrl` 的源由后端拉取并提取 m3u8。局域网分享端同样可调用，但 `DEFAULT_POST_FIELDS` 只放行 `source/url/title` 三个字段，前端拿到的搜索源只有 `{id,name}`，接口地址不下发。
- `POST /api/watch/resolve` 除 BV 号/普通视频链接外，也支持 B 站番剧/影视页 `/bangumi/play/ep<id>`、`/bangumi/play/ss<id>`：先经 `pgc/view/web/season` 取对应集 `bvid/cid/ep 编号`（`_resolveBilibiliPgcEp`），再优先走 PGC 播放接口 `pgc/player/web/playurl?ep_id=`（`_resolveBilibiliPgcPlay`）——免费番剧/剧集返回完整 DASH，付费影视返回试看片段（`is_preview:1`，标题加「（试看）」，`parseBilibiliPlayUrl` 的 `duration` 优先取 `durl[].length` 之和而非整集 `timelength`）；PGC 接口不可用或未返回视频流时回退普通 `view`+`playurl` 链路（付费影视在普通接口会返回 -404，无可播放流时回明确错误）；每客户端重解析时直接用拿到的 bvid/cid，无需前端新增字段。普通多 P 视频：`parseBilibiliView` 保留 `pages[].duration`，`_handleResolve` 切到指定 `cid` 时同步把 `view.duration` 换成该 P 时长；`parseBilibiliPlayUrl` 的 `duration` 优先取播放接口当前 cid 的 `timelength`（保留毫秒精度）/durl 时长，`view.duration` 只作兜底，避免 MSE 初始 duration、进度与预加载阈值误用整部合集时长。请求 `api.bilibili.com` 时 `_fetchJson`/`_fetchText` 自动附 `buvid3` Cookie。
- 其余 `/api/watch/*` 转发到配置的同步服务；启用 token 时自动加 `X-Watch-Access`，SSE 直接管道透传。转发失败返回 502 JSON，不要把它伪装成空房间成功。

## 接线与不变量

- `PanelServer` 构造时注入 `dataDir`、测试用 `fetchImpl`、`watchAllowLoopbackProxy`、日志等；`server.js` 路由必须保持 `/api/watch*` 在其它 `/api/*` 之前处理，静态资源后行。
- `src/lanshare.js` 的 `DEFAULT_ALLOW` 与 `DEFAULT_POST_FIELDS` 定义分享端可见的 watch 路径与字段；新增本地敏感配置时先检查脱敏，不要把 access token、上游同步令牌或成员密钥放进公开 `state`。
- 代理与解析属于本机网络边界：不要为图方便跳过 `assertPublicUrl` 或把任意 URL 交给服务端/客户端直连；重定向每一跳都要重新校验。
- `.command` 等启动器无关；本模块无 npm 依赖、无构建，修改后 `node --check src/watch.js`。离线测试用假 `fetchImpl`/本机假上游 + 唯一端口，不请求真实面板或真实账号。
