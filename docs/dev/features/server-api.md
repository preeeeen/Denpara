# 功能卡：HTTP API / SSE / 静态资源（`src/server.js`）

## 职责边界
- `PanelServer`：本地 HTTP 服务（默认 `127.0.0.1:5151`），提供面板静态资源、JSON API、SSE 推送、字体/导出/更新等接口；不做业务状态管理（调用 `manager/runtimes/updater`）。
- 构造：`new PanelServer({ port, host, manager, updater?, updateOptions?, lanShareAllowLoopback?, lanShareHost?, lanShareLogger?, watchAllowLoopbackProxy?, watchLogger? })`；`start()` 启动 `http.createServer` 并在监听完成后调用 `_syncLanShare()` 恢复已开启的分享服务；`stop()` 先停分享服务再关主面板。构造时同时创建 `this.watch = new WatchBridge({ dataDir: manager.dataDir || <root>/data })`（本地配置 `data/watch.json`）。
- 工具：`_json(res,code,obj)`（`application/json; charset=utf-8`, no-store）、`async _body(req)`（JSON body）、`_rt(url,body)`（按 `body.accountId`/`?account=` 取账号，缺省第一个）、`_static(res,file)`（`PUBLIC_DIR=src/public`，MIME 含 html/js/css/fonts/images/audio）。

## 全部路由（按 `_route` 顺序；路径/字段是兼容契约）
| 方法 | 路径 | 作用/说明 |
|---|---|---|
| GET | `/`、`/public/*`、`/favicon.ico` | 面板静态资源 |
| GET/POST | `/api/watch/*` | 一起看视频（独立模块 `src/watch.js` `WatchBridge`；位于 `_route` 中 `/favicon.ico` 之后、其他 `/api/*` 之前；完整契约见 [`watch-together-reference.md`](watch-together-reference.md)，日常定位见 [`watch-together.md`](watch-together.md)）。本地保留：`GET /api/watch/state|config` → `{ok,config:{syncUrl,nickname,lastRoomId,enabled,hasAccessToken,locked},features,time}`（不回显访问令牌明文；代码层锁定模式 `locked:true`、`syncUrl:''`）；`POST /api/watch/connect`（同 `/api/watch/config`）保存 `data/watch.json`（可只传 `enabled` 切换总开关、只传 `syncUrl` 改地址、传 `accessToken` 设置/更换令牌、传 `clearAccessToken:true` 清除令牌；未传字段保持不变）并可测试；代码层锁定模式（`src/watch.js` 顶部填写 `LOCKED_WATCH_SYNC_URL`）下传 `syncUrl`/`accessToken`/`clearAccessToken` 返回 403，仅允许改 `enabled` 等，且锁定地址/令牌不写入 `data/watch.json`。`GET/HEAD /api/watch/proxy?url=&referer=` 本机代理（SSRF 防护 + Range/Referer/UA 透传）；`POST /api/watch/resolve {url|bvid,cid?}` B 站/直链解析。其余路径（`/api/watch/health|time|drrr/enter|drrr/peek|rooms...` 含 `/stream` SSE）转发到配置的同步服务地址，连不上返回 502 `{ok:false,error}`；转发时自动附加 `X-Watch-Access` 头。前端通过 `POST /api/watch/drrr/enter {drrrRoomId,drrrRoomName,name,memberId?,key?}` 自动绑定 DRRR 房间（服务端派生 `dr_<24hex>` 房间，`drrrRoomId` 必须为真实 DRRR 房间 ID），并用 `GET /api/watch/drrr/peek?drrrRoomId=` 查询其他房间是否有视频而不建房；`POST /api/watch/rooms` 与 `/join` 仍保留兼容。 |
| GET | `/api/sound-stream` | 全局提示音 SSE（`soundClients`；`broadcast` 将 `talk` 事件转为 `event: sound-talk` `{accountId,roomId,talk}` 发给所有订阅） |
| GET | `/api/stream?account=` | 单账号 SSE：初始 `state`/`logback`/`logbackTalks`；按订阅账号转发 `state/talk/talk-status/log/thought/room/history/...` 事件；`broadcastAll` 广播 `accounts` 等到全部 SSE。2026-12-23 新增全局 `event: room-np`（由 `AccountManager.publishRoomNp` 调现有 `broadcastAll`，无新路由）：`{roomId,roomName,np,observedAt,version}`；换歌/换房即时、同 np 约 1.5 秒心跳，供前端锁跟播和判断旧 np 新鲜度。主 SSE 仍兼容旧客户端忽略未知事件 |
| GET | `/api/fonts` | 返回 `{ok,fonts,dir:'data/fonts'}`（`_loadFontsManifest`） |
| GET | `/api/fonts/file?name=` | 返回字体二进制（路径必须位于 data/fonts 内） |
| POST | `/api/fonts` | `{action:'add',name,ext,family,data(base64),size}` / `{action:'delete',name}`；写 `data/fonts` 清单/文件，20MB 限制 |
| GET | `/api/lanshare` | 局域网分享状态 `lanShare:{enabled,running,host,port,url,requirePassword,hasPassword,sessions:[{id?,createdAt?,lastSeenAt?,ip?}...],error}`；不返回密码哈希/明文、不返回会话 cookie |
| POST | `/api/lanshare` | `{enabled,port,requirePassword,password?}`；校验端口 1024–65535、开启密码保护且无既有凭据时必须提供 `password`；写 `client.lanShare` 并保存配置，再同步启动/停止独立分享服务（独立模块 `src/lanshare.js`，不占用主面板端口）；启动失败自动回滚配置与运行状态并返回 400 `{ok:false,error,lanShare}`；成功返回 `{ok:true,lanShare}` |
| POST | `/api/client/config` | `{syncListen?,soundEffects?,muteKnockSound?,chatQuote?}` 全局开关（`muteKnockSound=true` 只静音敲门声；`chatQuote` 控制双击气泡引用与复制自动加 `>`），写 config、广播 state，返回 `{ok,client:{syncListen,soundEffects,muteKnockSound,chatQuote}}` |
| GET | `/api/update/status` | 更新器状态：`currentVersion,repo,state,message,busy/checking/installing,error,lastCheck,lastUpdate` |
| POST | `/api/update/check` | 检查 GitHub 分支版本；返回 `{ok,currentVersion,latestVersion,updateAvailable,branch,commit,packageVersion,repo,checkedAt,checkedBranches,branches[]}` |
| POST | `/api/update/install` | 下载/校验/替换/复制；成功 `{ok:true,updated:true,restartRequired:true,fromVersion,toVersion,packageVersion,branch,commit,copied,backupDir,restarting,restartError}`；已最新 `{ok:true,updated:false,upToDate:true}` |
| GET | `/api/accounts` | 账号列表（`manager.listAccounts()`）；每项新增兼容字段 `npObservedAt`（后端最近成功观察 np 时间 ms，0=尚未观察）、`npVersion`（换歌/换房递增） |
| POST | `/api/accounts` | `action:'add'|'remove'|'mode'|'read'|'reorder'|'background'|'avatar'|'sound'|'label'`（参数见各分支） |
| GET | `/api/state?account=` | 账号快照 `rt.snapshot()` |
| GET | `/api/history/rooms?account=` | 聊天记录房间索引（`listHistoryRooms()`） |
| GET | `/api/history/log?account=&room=` | 只读返回指定房间完整查看器格式记录（`exportRich(roomKey)`，含 logs/roomName/roomKey/dateSeparators/toUser），供 🗒️ 查看器前端预览搜索；不下载附件 |
| GET | `/api/history?account=&room=&limit=&beforeTs=&before=` | 分页历史 `{ok,...rt.getHistory(...)}`（默认 limit 100） |
| POST | `/api/send` | `{accountId?,text,url?,to?,toName?,quiet?,mode?}`；`mode` 为 `normal`/`quiet`/`action` 三态发言（`action` 自动把公开纯文字转 `/me ` 动作，拒绝私聊/附件；缺省沿用 `quiet`/旧行为）；取 `rt.ai.sendAsBot(...,{reliable:true})`，返回 `confirmed/alreadySent/attempts/talkId/mentionIds/native/feedback/left` 等 |
| GET/POST | `/api/ai/presets` | GET 预设摘要；POST `action:'save'|'apply'|'delete'`（均需账号上下文；`_preparePresetAi`/`_applySave`） |
| GET/POST | `/api/bot/presets` | 独立 Bot 预设（全局 `data/bot-presets.json`，与 AI 预设完全分离）。GET 返回 `{ok,presets:[摘要]}`（`_loadBotPresets`/`_botPresetSummary`）；POST `action:'save'|'apply'|'delete'`：`save` 需 bot 账号（chat 返回 400「只有 bot 账号可以使用 Bot 预设」），`name` trim 非空且 ≤60 字符，同名保存更新原条目，`ai` 经 `_prepareBotPreset` 严格校验后写入并**同时应用到当前账号**（`_applySave` 只写 Bot 字段），返回 `{ok,applied:true,preset:摘要,presets:[摘要]}`；`apply` 需 bot 账号，按 `id` 取预设（不存在 404）、再经 `_prepareBotPreset` 校验后 `_applySave`，返回 `{ok,applied:true,preset}`；`delete` 按 `id` 从 Bot 列表移除（不存在 404），返回 `{ok,presets}`，不触碰 `ai-presets.json`；未知 action 400 |
| POST | `/api/ai` | `action:'save'`（`payload`→`_applySave`）/`enable`/`disable`/`autoSend`/`meMode`/`composeMode`（可省略 `mode` 三态循环，返回 `{ok,composeMode}`；也可传 `mode` 为 `normal`/`quiet`/`action` 明确设置）/`clear`/`summary`/`diaryCheck`/`relogin`；bot 的 `payload.ai.commandAliases`/`commandReplies`/`commandFailureReplies`/`commandWhitelist`/`customEvents` 在改动其它 AI 字段前严格校验，失败 400 中文错误且整次不落盘（可局部提交，分别与当前清洗值合并） |
| POST | `/api/mod` | `{action:'kick'|'ban'|'unban'|'host', name, accountId}`（踢/封前检查白名单） |
| GET | `/api/lounge?account=` | 大厅房间列表（`rt.client.loungeJSON`，规范化每房间 `roomId/name/description/limit/total/...`；401/403 会话失效处理） |
| POST | `/api/room` | `action:'create'|'leave'|'join'|'update'`（create → `client.createRoom`+`_afterEnterRoom`；update → `client.updateRoom`（见 `room-metadata-sync.md`）） |
| GET/POST | `/api/banlist` | GET `b.snapshot()`；POST `action:'add'|'remove'|'set'`（set 接收文本） |
| GET | `/api/music/search?keyword=&offset=` | 调 `music.searchSongsPage(keyword,offset,20)` 返回 `{ok:true,songs}`（缺 keyword 返回 400） |
| POST | `/api/music/play` | 普通点播 `{accountId?,song}` 要求 `song.id||song.shareURL`，调 `rt.music.play(song)`（搜索页/普通路径不变）。收藏/历史重播加 `fromLibrary:true`：要求 `song.name` 非空，调 `rt.replayMusic(song)`（先旧 `lastUrl` 缓存快检、再 `source/id` 提示重新解析、再按歌名+歌手严格匹配重搜，详见 `music.md`「收藏与历史重播」）；返回 `{ok,...}`，缺歌名 400 `缺少歌曲信息`，失败 400 带 `error/cacheDead?` |
| POST | `/api/music/fav` | `{accountId?,song,action?}`：`action:'remove'` 移除，否则收藏；只按 `song.name(+artist)` 的规范化「歌名+歌手」键匹配/存取，可只传歌名+歌手（也接受搜索/库行附带的 source/id/lastUrl 提示与缓存，写入前由 `normalizeLibraryEntry` 过滤）；返回 `{ok:true,...r}` |
| POST | `/api/music/fm` | `{accountId?,on}` 启停 FM（`rt.music.startFm/stopFm` 等）；`on:true` 时若 `cfg.music.fmRoam !== true` 返回 400 `FM 漫游总开关未开启，请先在音乐点播中打开`（`on:false` 始终允许） |
| POST | `/api/music/config` | `{accountId?,autoPlay?,directMode?,fmRoam?,requestCooldownSec?}` 写 `cfg.music` 并保存；`fmRoam` 默认关闭，关闭时立即 `stopFm(null,'FM 漫游总开关已关闭')` |
| GET | `/api/export?account=&format=txt|json&room=` | 导出聊天记录：默认 txt；`format=json` 用 `exportRich(roomKey)`（给临时查看器导入）；响应附件下载 |
| POST | `/api/view` | `{kind:'profiles'|'daily'|'diaries', accountId}` → `{ok,text}`（读 `rt.ai._mem/dailyLogs/aiDiaries`） |
| — | 其他 | `res.writeHead(404); res.end('not found')`；外层 catch 返回 `{ok:false,error}`，状态码 `e.statusCode||500` |

> 具体校验/字段以 `src/server.js _route` 当前源码为准；卡片只列稳定入口，不要把内部临时响应键删掉。`apiGet/post` 在 `src/public/app.js` 顶部。

## 重点方法
- SSE 订阅：`broadcast(accountId,event,data)`（单账号 SSE + 全局 `soundClients` 的 `talk→sound-talk` 转换）；`broadcastAll(event,data)`（现有 `accounts` 及本轮新增轻量 `room-np` 均走这里）；`isWatched(accountId)`。`room-np` 只是 np 快照/新鲜度通知，不是聊天 talk、不进 sound-stream；`accountsChanged` 仍是完整列表更新，普通心跳不触发它。
- 静态：`_static`、`_fontsDir/_fontsManifestFile/_loadFontsManifest/_saveFontsManifest/_fontListPublic/_fontFamilyId`。
- 预设/配置：`_presetsFile`、`_loadAiPresets`、`_saveAiPresets`、`_presetSummary`（不返回 Key）、`_preparePresetAi`（清洗/保留掩码 Key；不含 `commandAliases`/`commandReplies`/`commandFailureReplies`/`commandWhitelist`/`customEvents`/`bannedWords`/`guard` 等 Bot 字段）、`_applySave(rt,pl)`（保存账号/AI/功能/保护白名单/音乐/背景/客户端项，返回 needRelogin；bot 的 `commandAliases`/`commandReplies`/`commandFailureReplies`/`commandWhitelist`/`customEvents` 在修改任何 AI 字段前严格校验，后四者局部与现值合并；`commandFailureReplies` 按指令局部合并/保留关闭草稿；`commandWhitelist` 仅写 `ai.commandWhitelist`，原版 `pl.whitelist` 仍只写 `cfg.whitelist`）。
- 独立 Bot 预设：`_botPresetsFile()`（`<dataDir>/bot-presets.json`）、`_loadBotPresets`（过滤结构不完整项）、`_saveBotPresets`（写失败抛错）、`_botPresetSummary`（`{id,name,createdAt,updatedAt,aliasCount,replyCount,failureReplyCount,whitelistEnabled,whitelistCount,eventEnabled,eventCount,guard,hourly}`，不含 Key/配置明细/失败模板文本）、`_prepareBotPreset(src,rt)`（严格校验并只返回白名单字段 `{toggles:{guard,hourly},bannedWords,hourlyMode,hourlyIntervalMin,hourlyJitterMin,hourlyMessages,commandAliases,commandReplies,commandFailureReplies,commandWhitelist,customEvents}`；`commandAliases` 走 `validateCommandAliases`、`commandReplies` 走 `validateCommandReplies` 后 `sanitizeCommandReplies` 补齐 20 键且保留显式空串、`commandFailureReplies` 走 `validateCommandFailureReplies` 后 `sanitizeCommandFailureReplies` 补齐 22 项 `{enabled,text}` 并保留关闭草稿/缺省沿用当前值、`commandWhitelist` 走 `validateCommandWhitelist`、`customEvents` 走 `validateCustomEvents`；定时规则与 `_applySave` 同范围：`hourlyIntervalMin≥1`、`hourlyJitterMin 0..10080`、`hourlyMessages` 字符串数组 trim/过滤空行、启用 `hourly` 至少一条消息；缺省字段从当前账号 ai 读取/沿用；校验失败 throw `statusCode=400` 中文错误且不污染账号）。绝不调用/复用 AI 预设 helper。
- 局域网分享（独立模块 `src/lanshare.js`，见 [`lanshare.md`](lanshare.md)）：`_lanShareCfg()`（读取/规范化 `client.lanShare`，只认合法 32+64 hex 凭据）、`_panelActualPort()`、`_lanShareStatus()`、`_syncLanShare()` / `_applyLanShareRuntime()`（串行队列：先停旧分享，按需以 `upstream=http://127.0.0.1:<实际面板端口>` 启动 `LanShareServer`，默认拒绝回环/公网绑定，仅用内网地址）、`_saveLanShare(body)`（校验、生成 scrypt 哈希、保存配置、同步启动，失败回滚）、`lanShareServer` / `lanShareError`。
- 一起看视频（独立模块 `src/watch.js` + 独立同步服务 `src/watch-sync-server.js`，见 [`watch-together.md`](watch-together.md)（导航）与 [`watch-bridge.md`](watch-bridge.md)）：`_route` 在静态/favicon 之后、其他 `/api/*` 之前调用 `this.watch.handle(req,res,url)`；`WatchBridge` 本地保留 `/api/watch/state|config|connect|proxy|resolve`（配置存 `data/watch.json`，不写 `config.json`，不依赖 `manager`/账号状态；`src/watch.js` 顶部 `LOCKED_WATCH_SYNC_URL`/`LOCKED_WATCH_ACCESS_TOKEN` 非空时进入代码层锁定模式（测试可传 `opts.lockedSync`），转发时自动带令牌并拼接 URL 前缀路径），其余 `/api/watch/*` 反向转发到 `syncUrl` 并管道 SSE。`accounts.js` 的 `snapshot().room.realId` 与 `listAccounts()[].roomRealId` 由 `exactRoomId(room)` 提供纯真实 DRRR 房间 ID 供前端绑定（不回退房名）。`lanshare` 的 `DEFAULT_ALLOW` 已加入一起看所需 `/api/watch/*`（GET `state/config/health/time/proxy/drrr/peek/rooms/:id/rooms/:id/stream`；POST `connect/config/resolve/drrr/enter/rooms/:id/{join,leave,heartbeat,state,chat}`），其中 `connect/config` 由 `DEFAULT_POST_FIELDS` 只放行 `{enabled}`；`/api/watch/state` 脱敏保留公开 `config` 白名单字段与 `hostToken`，其余敏感键仍替换为 `[REDACTED]`。
- 更新重启：`_spawnUpdateRestartHelper()`（用 `node -e` 启动独立助手等旧 PID 退出/端口释放后以原目录 `index.js` 启动；写 `data/update-restart.log`）、`_exitForUpdate()`（停止账号后 exit；测试 `updateOptions.restart:false` 禁用）。详细见 `updater.md`。

## 修改路由的检查点
- 新路由顺序注意放在静态/404 之前；所有 POST 先 `const body = await this._body(req)`；需要账号时用 `this._rt(url, body)` 并检查 404；返回 error 用 `_json` 并别泄露内部栈/密钥。
- 新 SSE 事件：后端发 `event: <name>\ndata: <json>\n\n`，前端对应 `es.addEventListener('<name>',...)`；只发单个账号订阅者用 `broadcast`，所有订阅用 `broadcastAll`。
- 修改 `/api/send` 参数/返回会破坏手动发言可靠确认（`app.js pumpSendQueue`/`onTalkStatus`）、测试和可能的第三方调用；保持 `confirmed/alreadySent/attempts/talkId/mentionIds/native/feedback/left`。
- 修改 `_applySave` 后检查 `saveConfig()` 的原子写与 `accountsChanged()/pushState(rt.id)`；敏感 Key 空值/掩码保持原值。
- 验证：`node --check src/server.js`；可在临时副本用 `new PanelServer({port:唯一端口,host:'127.0.0.1',manager:假manager})` + `fetch` 做路由冒烟（参考 `how-to/testing.md`）。
