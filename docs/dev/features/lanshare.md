# 功能卡：局域网分享（`src/lanshare.js` + `/api/lanshare`）

## 职责边界
- `src/lanshare.js`：独立、零依赖的分享网关（`LanShareServer`）。主面板继续只监听 `127.0.0.1`；分享网关另起端口、只绑定**内网网卡 IP**（拒绝 `0.0.0.0` / 公网 IP；测试/特殊部署可用 `allowLoopback:true` + `host:'127.0.0.1'`），把白名单请求反向代理到 `upstream`（本机主面板）。
- `src/server.js`：`PanelServer` 负责读配置、启停 `LanShareServer`、提供 `/api/lanshare`；主要方法 `_lanShareCfg`、`_panelActualPort`、`_lanShareStatus`、`_syncLanShare`、`_applyLanShareRuntime`、`_saveLanShare`。
- 入口：`PanelServer.start()` 监听成功后调用 `_syncLanShare()` 恢复已开启的分享；`stop()` 先停分享再关主面板；`index.js` 无需额外接线。
- 独立 CLI：`node src/lanshare.js --upstream http://127.0.0.1:5151 --port 8787 [--password xxx | --no-password] [--bind ip] [--ttl 分钟] [--allow-loopback] [--help]`。
- 自动选内网地址：`listPrivateAddresses()` 按 `interfacePriority(name)` 排序——真实 Wi-Fi/WLAN/以太网（`192.168.*` 等）优先，`vEthernet`/Hyper-V/WSL/Docker/VMware/VirtualBox/VPN/Tailscale 等虚拟或 VPN 网卡靠后，避免绑定到手机无法访问的虚拟网卡（例如 Windows `vEthernet (Default Switch)` 的 `172.*`）。`_resolveHost()` 省略 host 时取排序后的首个地址。

## 访问门禁与安全不变量
- `passwordEnabled`（`client.lanShare.requirePassword`，默认 `true`）：开启时手机首次访问看到登录页，`POST /share/auth {password}` 校验通过后发 `HttpOnly; SameSite=Strict` cookie（`COOKIE_NAME='denpara_lan_share'`）；会话仅存内存（默认 12 小时 TTL，`kickAll()` 清空）。可选关闭密码：`POST /api/lanshare {requirePassword:false}` 清空凭据，访客直接进入受限视图。
- 密码只存 scrypt 加盐哈希 `{salt,hash}`，`timingSafeEqual` 比较；连续失败 5 次锁 30 秒（429）；改密码/禁用密码清空失败计数并踢掉全部会话。凭据通过 `hashPassword()` 生成、`LanShareServer.exportCredential()` 导出。
- 白名单路由（`DEFAULT_ALLOW`）：GET 仅 `/`、`/favicon.ico`、`/public/*`、`/api/stream`、`/api/sound-stream`、`/api/accounts`、`/api/state`、`/api/history`、`/api/history/rooms`、`/api/history/log`、`/api/lounge`、`/api/banlist`、`/api/music/search`、`/api/music/cover`、`/api/fonts`、`/api/fonts/file`、`/api/skins`（皮肤包清单）、`/skins/*`（皮肤包只读资源），以及一起看 `/api/watch/state`、`/api/watch/config`、`/api/watch/health`、`/api/watch/time`、`/api/watch/proxy`、`/api/watch/danmaku`（B站弹幕只读本地代理）、`/api/watch/search`、`/api/watch/search/sources`（搜索与源清单）、`/api/watch/drrr/peek`、`/api/watch/rooms/<id>` 与 `/api/watch/rooms/<id>/stream`（SSE）；POST 仅 `/api/send`、`/api/music/play`、`/api/music/fav`、`/api/music/fm`、`/api/music/config`、`/api/room`、`/api/accounts`，以及一起看 `/api/watch/connect`、`/api/watch/config`、`/api/watch/resolve`、`/api/watch/search/parse`、`/api/watch/drrr/enter`、`/api/watch/rooms/<id>/{join,leave,heartbeat,ready,state,chat,playlist,kick}`（kick 为房主踢人，仅带 `token/targetId` 时可用）。对 `DEFAULT_POST_ACTIONS` 中的路由再按 body.action 收敛（`_postActionAllowed` 在读取 POST body 后、代理前校验）：`/api/room` 仅允许 `create/leave/join`（禁止 `update`），`/api/accounts` 仅允许 `mode/read/reorder/background/sound/avatar/label`（禁止 `add/remove`）；对 `DEFAULT_POST_FIELDS` 的 `/api/watch/connect`、`/api/watch/config` 只允许携带 `enabled` 字段（分享端可开关一起看，但禁止改同步服务地址/令牌），`/api/watch/search/parse` 只允许 `source/url/title` 三个字段；非法 JSON、动作不在集合或字段超出集合一律 403。其余管理接口（含 `/api/lanshare`、`/api/client/config`、`/api/ai`、`/api/mod`、`/api/banlist` POST、`/api/export`、`/api/update/*`、账号增删等）一律 403；路径穿越/编码绕过被拒。
- **响应转发头（2026-12-29 修复）**：`_relayResponse` 复制上游响应头时丢弃 `content-length`（不再为 JSON 重写长度时同时保留上游旧值），修复 Node/浏览器 `fetch` 因重复 `Content-Length` 报 `HPE_UNEXPECTED_CONTENT_LENGTH`/`ResponseContentLengthMismatchError` 的问题；该问题会导致局域网分享下手机与电脑无法共用一起看（所有经分享网关的 JSON 接口失败）。SSE/JSON 仍逐行/整包脱敏。
- 响应脱敏：JSON 递归把敏感键（`token/tripcode/tc/cookie/session/password/apiKey/secret/config...`，见 `isSensitiveKey`）替换为 `[REDACTED]`；**例外**：`secret` 为布尔值时是私聊标记（`true/false`），原样保留，不能替换成真值字符串，否则前端会把所有气泡画成私聊；`tripcode` 字段置为空字符串（前端用 `#xxx` 显示，置空避免每个用户显示 `# [REDACTED]`）；一起看 `/api/watch/state` 的 `config` 由 `redactWatchStatePayload` 按白名单保留 `syncUrl/nickname/lastRoomId/enabled/hasAccessToken/locked`（否则 `config` 被抹成字符串会让手机分享端一起看界面与电脑端不一致），`hostToken` 是同步房间的房主控制令牌而非账号凭据，也原样保留（否则手机端无法操作一起看播放）；`accessToken` 等真实令牌仍被替换。SSE 逐行/逐事件脱敏；去掉上游 `Access-Control-Allow-Origin` 等通配 CORS；校验 `Origin`/`Sec-Fetch-Site` 防跨站；不转发 cookie 到上游。转发前重新序列化 body，限制请求体大小。
- **双端一起看（2026-12-29）**：全部 JSON 响应在整包脱敏后都会重算 `Content-Length`；转发前必须同时删除上游 `content-length` 的大小写两种键（以及 SSE/JSON 分支的旧 `content-type` 键），只写出重算后的值。否则脱敏改变了正文长度，手机分享端请求 `/api/watch/state` 等接口会因长度不匹配失败，表现为一起看配置读不到、双端无法同时启用。`/api/watch/state`、`/api/watch/config`、`/api/watch/connect` 的响应统一走 `redactWatchStatePayload` 白名单保留 `config`；若对后两者走通用脱敏，`config` 会被整块替换成字符串 `"[REDACTED]"`，手机端拿不到 `enabled/locked` 等字段。路由白名单、字段白名单和敏感字段脱敏范围不变。
- 自动关闭：可选 `ttlMinutes`（集成面板时设为 0 = 不自动关；由用户手动关闭/客户端退出时 `stop()`）。`stop()` 关闭监听并清空会话，端口立即不可用。

## 配置与 API
- 配置字段 `config.client.lanShare`：`{ enabled:false, port:8787, requirePassword:true, credential:null }`；`credential` 只存哈希，不回显。字段含义见 [`config-storage.md`](config-storage.md)。
- `GET /api/lanshare` → `{ok:true,lanShare:{enabled,running,host,port,url,requirePassword,hasPassword,sessions:[{id,ip,ua,createdAt,lastSeen,expiresAt}],error}}`；`sessions` 不含 cookie/token；`host`、`url` 只在运行时有值。
- `POST /api/lanshare {enabled,port,requirePassword,password?}`：
  - 端口必须为 1024–65535 整数；`requirePassword:true` 且无既有凭据时必须提供新 `password`（否则 400）；空 `password` 保留既有凭据；非空则重新哈希并使旧会话失效。
  - 先写配置并 `saveConfig()`，再排队同步运行态；启动失败（端口被占用、没有可用内网地址、非法绑定等）自动回滚到之前的 `client.lanShare` 配置并重新同步，返回 400 `{ok:false,error,lanShare}`。
  - `enabled:false` 停止分享并释放端口。

## 面板入口（左下角 🎨「皮肤·字体」弹层内、字体区块下方）
- `#lanShareEnabled` 默认不勾选；`#lanShareFields` 默认隐藏，只有勾选才展开（`lanShareUiSetExpanded`）；取消勾选会立即 POST `enabled:false` 停止分享并收起区域。展开区含端口 `#lanSharePort`、密码开关 `#lanShareRequirePassword`、密码输入 `#lanSharePassword`（空=保持原密码，当取消密码开关时隐藏并禁用）、`#btnApplyLanShare`、状态 `#lanShareState`、分享地址/在线数 `#lanShareInfo`。
- 打开弹层时 `lanShareRefresh(true)` 拉取 `/api/lanshare` 回填；应用时 `lanShareApply()` POST 保存。密码哈希/明文/会话 token 均不进入前端响应。

## 验证点 / 坑
- 测试只用临时目录、假 manager/config、随机唯一端口；集成测试需构造 `new PanelServer({ port:0, host:'127.0.0.1', manager, lanShareAllowLoopback:true, lanShareHost:'127.0.0.1' })`，否则默认拒绝绑定回环地址。
- 一起看双端回归（临时 `node` 脚本，假 `WatchSyncServer` + `WatchBridge` + `LanShareServer`，不读真实配置）：分享端 `GET /api/watch/state` 正文与 `Content-Length` 一致；`POST /api/watch/connect` 返回的 `config` 仍是对象且 `enabled` 可读；电脑端直连与分享端手机同时 `enter` 同一假房间，各自拿到不同 `memberId/memberKey`、同时保持 SSE 在线并各收到含两名在线成员的 `members` 事件，手机断开后电脑端仍在线。验证重点是分享链路的响应长度/配置白名单，不涉及真实 DRRR 房间或同步服务。
- 不要改动 `DEFAULT_ALLOW` 暴露 `/api/lanshare`、`/api/client/config`、`/api/ai`、`/api/mod`、`/api/export`、`/api/update/*`、账号增删等写/敏感接口；`/api/room`、`/api/accounts` 只能经 `DEFAULT_POST_ACTIONS` 做动作级放行，`/api/watch/connect|config` 只能经 `DEFAULT_POST_FIELDS` 放行 `enabled`，不能整路径放开 `update`/`add`/`remove`/同步地址或令牌；新增访客可读接口时确认脱敏规则覆盖其敏感字段。
- 面板主服务仍保持 `127.0.0.1`；不要把 `panelHost` 改成 `0.0.0.0` 来实现分享。