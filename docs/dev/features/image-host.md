# 功能卡：图床上传（粘贴 / 拖拽 / 选图 → 自动上传并填入 URL 栏）

## 职责边界
- `src/imagehost.js`：零依赖图床客户端（`ImageHost`）。纯 Node 内置模块（`node:fs/http/https/zlib/crypto`），只负责「把一张图 POST 到上传接口并解析出直链」，**不碰 DRRR 协议**。
- `src/server.js`：`PanelServer` 构造时注入 `client.imageHost` 配置 getter；`/api/imagehost/status|upload|upload-local|test`；`_bodyLimited()` 带体积上限读 JSON；`_isLocalRequest()` 判定本机回环；`mergeImageHostConfig()` 负责局部保存合并（含 `headersDelete`）；`_applySave()` 的 `pl.client.imageHost` 分支写配置；`/api/client/config` 也接受 `{ imageHost }`。
- `src/public/app.js` / `index.html` / `style.css`：发言框 🖼️ 按钮、粘贴 / 拖拽、上传进度气泡、配置页「全局设置 → 图床」小节（`buildImageHostSection` / `bindConfigImageHost` / `collectImageHostPayload` / `saveConfigModule('imagehost')`）；粘贴 QQ 图片时优先提取 HTML 中的 `file:///` 路径交后端直读。
- **发送链路不变**：拿到直链后只是 `#mediaUrl.value = url`，`sendChat() → POST /api/send {url}` → `ai.sendAsBot(...,{url})` → `DrrrClient.sendMessage()` 写 `params.url`，与手贴链接完全一样。

## 模块化边界（换图床不需要改客户端逻辑）
- **上传逻辑与供应商无关**：`src/imagehost.js` 的 `upload()` 只读配置里的 `custom.url / method / fileField / extraFields / headers / respUrlPath / urlTemplate`，代码里**没有任何按域名分支的上传逻辑**；换图床 = 改配置（面板「高级」或 `config.json`），不改源码。
- **供应商相关信息只集中在两处**：`src/imagehost.js` 的常量区（`DENPARA_UPLOAD_URL` 默认地址、`TEST_PNG_DATA_URL` 测试小图、`isLegacy2o7Url()` 旧地址迁移）和配置页的展示文案（`buildImageHostSection` 按当前地址判断是否专用接口，决定显示「24 小时自动删除 / 10 MB」还是「由该图床决定」）。删掉这些只影响默认值和提示，不影响上传能力。
- **客户端不依赖图床成功字段之外的东西**：只要返回里能按 `respUrlPath` 取到 URL 就能用；`thumb` / `delete_url` / `expires_at` 都是可选读取，缺了不影响发送。
- 想整体移除图床：关掉 `client.imageHost.enabled` 即可，`sendChat → /api/send {url}` 的发送链路与手贴链接完全一致，不依赖 `imagehost.js`。
- **聊天里的图片放大与本模块无关**（`openImageViewer`/`ImageViewer`，见 [`frontend-chat.md`](frontend-chat.md)）：它只读 `img.src`，不经过图床、不上传、不缓存。

## 默认接口（Denpara 专用，2026-12-24 起）
- 上传：`POST https://img.2o7.space/api/denpara/v1/upload`，`multipart/form-data`，文件字段 `file`；**免密钥**，建议请求头 `X-Client: denpara`；不要手动设 `Content-Type`（由 multipart boundary 自动生成）。
- 健康检查：`GET` 同路径 → `{ ok:true, service, version, method, field, formats:["jpg","jpeg","png","gif","webp"], max_size:10485760, expires_in:86400 }`。
- 成功：HTTP 200 + `{ ok:true, url, thumb, delete_url, expires_in:86400, expires_at }`。面板只把 `url` 填进 URL 栏；`delete_url` 仅存内存返回给本机面板用于撤销，**不要公开**。
- 失败：`{ ok:false, code, error }`，`code` 可能是 400 / 403 / 413 / 415 / 429 / 507；`error` 直接展示给用户。
- 限制：只收 JPG / JPEG / PNG / GIF / WebP（BMP/AVIF 会被 415 拒绝），单张 ≤ 10 MiB；**单 IP 60 秒 5 次**（nginx `denparaupload` 限流区 30 次/分钟，burst 5），超限返回 429 冷却文案；与网页图床共用 NSFW 检查、4GB 总量配额；**24 小时自动删除**。

## 入口符号
- 后端：`ImageHost`（`status`/`cfg`/`decodeDataUrl`/`upload`/`uploadFromDataUrl`/`uploadFromLocalPath`/`test`）；工具函数 `sniffImage`、`gifFrameCount`、`isAllowedQqCachePath`、`resolveQqCacheImagePath`、`normalizeImageHostConfig`、`normalizeImageHostRoot`、`imageHostPublicView`、`isLegacy2o7Url`、`extractUrlFromResponse`、`pickPath`、`buildDirectUrl`、`looksLikeImageUrl`、`isPrivateAddress`、`assertUploadUrl`、`buildMultipartBody`、`resolvePlaceholders`、常量 `DENPARA_UPLOAD_URL` / `TEST_PNG_DATA_URL`；`server.js` 的 `mergeImageHostConfig`、`_bodyLimited`、`_isLocalRequest`。
- 前端：`ImageHostUI`（`status/queue/pasteEnabled`）、`refreshImageHostStatus`、`updateImageHostUI`、`uploadImageFile`、`uploadImagePath`、`fillImageUrl`、`handleImageFiles`、`preferredImageFile`、`imageFilesFromDataTransfer`、`sniffImageMimeFromBytes`、`imageFilePathFromClipboardHtml`、`imageUrlFromClipboardHtml`、`imageUrlFromUriList`、`renderImageQueue`、`imageHostPending`、`imageHostApiHint`/`imageHostGet`/`imageHostPost`、`bindImageHost`、`buildImageHostSection`、`bindConfigImageHost`、`collectImageHostPayload`。

## 配置（全局 `config.client.imageHost`）
```jsonc
"client": {
  "imageHost": {
    "enabled": false,
    "type": "denpara",
    "uploadOnPaste": true,
    "maxBytes": 10485760,
    "timeoutMs": 30000,
    "custom": {
      "url": "https://img.2o7.space/api/denpara/v1/upload",  // 缺省/旧 2o7 upload.php 会自动兜底成专用接口
      "method": "multipart",     // multipart | json | binary
      "fileField": "file",
      "extraFields": {},         // 表单/JSON 附加字段；$ts=秒级时间戳，$b64=base64；专用接口不需要
      "headers": { "X-Client": "denpara" },  // Cookie / Authorization / X-API-Key…（只存本机，不下发值）
      "respUrlPath": "url",      // 响应取 URL：点路径，多个用 |，或 $..url 递归
      "allowPrivate": false      // 图床在内网时才开
    },
    "urlTemplate": { "value": "", "format": "", "field": "format" }   // 取到的不是图片直链时改写（{url}{hash}{ext}{path}）
  }
}
```
- **只需勾选「启用图床自动上传」**：地址为空时 `normalizeImageHostRoot` 自动填 `DENPARA_UPLOAD_URL`，`respUrlPath` 兜底 `url`，无需别的字段。
- 旧版 `https://img.2o7.space/app/upload.php`（需要 `sign=$ts`、返回 `{result:"success"}`）会被 `isLegacy2o7Url()` 识别并自动迁到专用接口，同时去掉 `extraFields.sign`；`respUrlPath` 为 `data.url` 时改回 `url`。
- 旧 `config.json` 没有该字段时按 `normalizeImageHostRoot({})` 的默认值（未启用），旧配置完全兼容。
- `mergeImageHostConfig` 合并规则：未出现的字段保持原值；`extraFields` / `headers` 值为空字符串 = 删除该键；`headersDelete: [键…]` = 显式删除整行（面板请求头文本框删行时用，空格子值不删）；敏感值不回显（状态接口只给 `headerKeys`）。

## API（本机面板）
- `GET /api/imagehost/status` → `{ ok, enabled, usable, type, uploadOnPaste, maxBytes, host, imageHost: <脱敏配置> }`；`imageHost.url` 为空时回退显示 `DENPARA_UPLOAD_URL`。
- `POST /api/imagehost/upload { dataUrl }` → `{ ok, url, thumb?, del?, expiresAt?, expiresIn?, bytes, ext, cached? }` 或 `{ ok:false, error, status? }`。**失败也用 HTTP 200**（`ok:false`），否则前端 `post()` 拿不到 JSON；请求体超限仍返回 413。服务端校验 data URL、**文件魔数**（PNG/JPEG/GIF/WebP/BMP/AVIF，**拒绝 SVG**）、大小上限。
- `POST /api/imagehost/upload-local { path }` → 与上同形，另对 GIF 返回 `{ frames, animated }`；路径/缓存读取/魔数失败时返回 `{ ok:false, localError:true, error }`，图床侧失败不带 `localError`。`path` 可以是 `file:///...` 或 Windows 绝对路径，但只接受 QQNT 缓存结构 `...\nt_qq\nt_data\(Pic|Emoji)\...\(Ori|Thumb)\<文件>`；后端完成 `realpath` 后再次校验，拒绝任意本地文件/目录穿越/符号链接逃逸；按魔数识别实际类型（不信任 `.jpg` 扩展名），原字节上传不转码。只允许本机回环请求且要求 `Content-Type: application/json`，不加入局域网分享白名单，避免成为局域网读本机文件的入口。
- `POST /api/imagehost/test {}` → 用内置 48×48 PNG（123 字节，`TEST_PNG_DATA_URL`）真实上传一次（不写内容缓存），供配置页「测试上传」；失败同样 HTTP 200 + `ok:false`。
- 保存配置走既有 `POST /api/ai { action:'save', payload:{ client:{ imageHost } } }` 或 `POST /api/client/config { imageHost }`。

## 行为
- 上传时机：粘贴含图片、拖拽图片文件到 `.composer`、点 🖼️ 选图；`uploadOnPaste:false` 时粘贴不自动上传（仍可点按钮）。
- **QQNT 右键复制图片（尤其是动图）**：剪贴板同时给位图与本地缓存文件，QQ 会把 GIF 存成 `.jpg` 扩展名（实际字节 `GIF89a`）。粘贴事件现在先从 `text/html` 的 `<img src="file:///...">` 提取本地路径，调用 `/api/imagehost/upload-local` 让后端读原文件上传；成功后可保留全部帧（如 216×363、128 帧 GIF 原样上传）。只有后端返回 `localError`（路径缺失/缓存被清理/读取或魔数失败）时才回退到浏览器文件或位图；图床限流/网络等错误不重复上传，直接提示。聊天记录等带非空 `text/plain` 且没有图片文件的粘贴不抢。
- **剪贴板回退**：`fileToDataUrl` 读文件头修正 data URL 的 MIME（例如 `.jpg` 实际是 GIF 时传 `image/gif`），避免 `/api/imagehost/upload` 报「图片实际格式与声明不符」；`preferredImageFile` 在多文件里优先选真正的 GIF/原图，而不是同批的静态位图。
- **已有图片链接一律不转存**：从网页/别的图床复制或拖入图片时，剪贴板/`dataTransfer` 的 `text/html`（`<img src>`）或 `text/uri-list` 里带原图 URL，`imageUrlFromClipboardHtml()` / `imageUrlFromUriList()` 会直接把这个原链接填进 URL 栏（静默填入，不弹提示），**不上传、不占配额、不产生副本**。只有真正的本地文件 / `blob:` / `data:` 图片才会走上传。用户把图片 URL 当文字粘贴时本来就不触发上传。
- **动图判定**：`gifFrameCount(buf)` 按 GIF 块结构统计 `0x2C` 图像描述符数量；`sniffImage` 只判断文件头是否 `GIF87a/GIF89a`，要区分单帧/动图必须用帧数 >1（本目录实测 QQ 缓存动图 128 帧）。上传本身不依赖帧数，原字节上传即可保留动画；`frames/animated` 只作为响应元数据。
- 只贴图不打字：`app.js sendChat` 与 `/api/send` 都会在 `attachmentUrl` 有值而正文为空/全空白时自动补一个 `.`（DRRR 本体对「空正文 + url」返回 `Message is empty!` 且不入房），见 [`server-api.md`](server-api.md)。
- 单图：DRRR 一次只能带一张图，多图只上传第 1 张并提示忽略其余；成功后自动展开 URL 栏并 toast。
- 同图去重：`data/imagehost-cache.json` 记录 `sha256 → url`（上限 200 条，图床地址变更后旧缓存失效），命中则不重复上传。
- 失败：进度气泡显示图床 `error` 原文并 toast，不阻塞输入；上传中直接按发送（且未填链接）会提示「图片还在上传」。
- 动作模式（/me 演）不能带图，UI 直接提示。
- SSRF：默认解析上传域名，命中内网/回环/链路本地即拒绝（`allowPrivate` 可显式放行）；重定向不跟随。
- 网络：5xx/429/网络异常按 1s/2.5s 重试 2 次；响应体 64KB 上限并支持 gzip/deflate/br 解压。**限流冷却（429）不要连发**，重试已是最小的。

## 验证点 / 坑
- 测试用临时目录 + 假图床（`http.createServer` 模拟新旧两种响应形状）+ `node:test`，不要用真实 `config.json`/`data/`。
- 两种失败形状都要兼容：旧版 **HTTP 200 + `{"result":"failed","code":400}`**；新版 **非 2xx + `{"ok":false,"code":429,"error":"…"}`**。判定逻辑：`result=failed` / `success=false` / `ok=false` / `code>=400` 且没有 URL 都算失败；`error` 原文优先于 `message`/`msg`。注意 `error` 文案里可能自带「429」，**不能当 HTTP 状态码**用。
- 新旧两版的成功字段都要取到：`url` / `thumb`（或 `thumb_url`）/ `delete_url`（或 `del`/`deleteUrl`）/ `expires_at` / `expires_in`。
- 真实接口验证（一次性，遵守 60 秒 5 次）：`GET` 健康检查 → 经 `/api/imagehost/test` 上传内置小图 → `GET` 直链确认 200 → `GET delete_url` 删掉测试图。已确认专用接口与面板链路都通。
- QQ 缓存直读验证：临时副本假图床测试通过——QQ `Emoji\emoji-recv\<月>\Ori\*.jpg` 真实字节为 `GIF89a` 时，`uploadFromLocalPath` 上传原始字节、返回 `ext:'gif'`/`frames:2`/`animated:true`；同名请求命中缓存；任意路径被拒；`PanelServer` 的 `/api/imagehost/upload-local` 回环请求通过、非回环被 403、非 JSON 被 415。真实接口验证仍遵守限流，不要拿本次动图反复上传。
- 对 `img.2o7.space` 用 Node 直连偶发 `ECONNRESET`（Cloudflare TLS 指纹层），重试即可，不代表接口坏了；不要因此改客户端逻辑。
- 直链必须能被 `src/talk.js` 的 `isImageUrl()` 识别（图片扩展名或 `format/wx_fmt/fm/type/ext` 参数），2o7 直链形如 `https://img.2o7.space/i/YYYY/MM/DD/xxxxxx.png`，满足。
- **「响应不是 JSON（HTTP 404）」= 本机后端没这个路由，不是图床地址写错**。静态 `app.js` 每次都从磁盘读，`Ctrl+F5` 只会换前端；旧的 Node 进程如果没有 `/api/imagehost/*`，`_route` 末尾的兜底会 `res.writeHead(404); res.end('not found')`（纯文本），前端 `post()` 就报这句。判断方法：`curl http://127.0.0.1:<panelPort>/api/imagehost/status`，返回纯文本 `not found` 即后端是旧进程，**必须彻底退出并重启客户端**。前端已用 `imageHostApiHint()`/`imageHostGet()`/`imageHostPost()` 把这类错误改写成「本机面板还没有图床接口，客户端后端仍是旧版本，请重启客户端」，不再误导成图床问题。
- 图床是「24 小时后自动删除」，过期链接在房间里就看不到了；配置页与测试结果已提示。
- 不要擅自重启正在运行的客户端；改完让用户重启 + `Ctrl+F5`。

## 面板配置卡片 UI（2026-12-24）

- **图床配置卡片（全局 client.imageHost）**：`buildImageHostSection(st)` 完整渲染：使用说明 + 当前接口/状态 `#cfgIbState` + 复选框 `#cfg-ib-enabled`（启用图床自动上传）、`#cfg-ib-paste`（粘贴图片时自动上传）+「💾 保存图床设置」(`data-cfg-save="imagehost"`) +「🧪 测试上传」`#btnImageHostTest`/`#cfg-ib-test` + 折叠「高级」（`#cfg-ib-url`、`#cfg-ib-method`、`#cfg-ib-file-field`、`#cfg-ib-max-mb`、`#cfg-ib-resp-path`、`#cfg-ib-extra`、`#cfg-ib-headers`、`#cfg-ib-url-template`、`#cfg-ib-allow-private`）。`bindConfigImageHost()` 绑定测试上传（保存后真实上传内置测试 PNG 并显示结果，检测旧后端 `backendStale` 提示重启）；`collectImageHostPayload()` 收集 `enabled/uploadOnPaste/maxBytes/custom{url,method,fileField,respUrlPath,extraFields,headers,headersDelete,allowPrivate}/urlTemplate`（请求头文本框只回显名称=，留空保持原值、删除行走 `headersDelete`）；保存走 `saveConfigModule('imagehost')` → `POST /api/client/config {imageHost}`。手机端 `#npRoomLock` 文案结构拆为 `.np-lock-ico` + `.np-lock-label`，移动端媒体查询只显示图标不显示文字（`aria-label` 保留完整状态）；聊天记录查看器在搜索结果与任意消息上支持长按约 520ms（`bindEntryLongPress`，移动超过 10px 取消）经 `jumpToEntryInTimeline` 清除搜索条件、按 `__idx` 重新渲染该条前后 `CHUNK_SIZE` 段完整时间线并居中高亮 `.temp-log-jump-target`；局部上下文底部按钮固定为「回到最新」，回到最新后可继续「加载更早」（`renderEntry` 输出 `data-entry-index`）。
