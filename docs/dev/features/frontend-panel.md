# 功能卡：前端面板壳与核心状态（`src/public/`）

> 前端面板组入口（本卡只放壳/状态/SSE/外观与通用契约）：聊天/输入/历史/查看器见 [frontend-chat.md](frontend-chat.md)；配置抽屉 / Bot 配置 UI 见 [frontend-config.md](frontend-config.md)；音乐抽屉 / 同步听 / 房间音乐锁见 [frontend-music.md](frontend-music.md)；房主编辑 / 房间预设 / 大厅见 [frontend-room.md](frontend-room.md)；一起看见 [watch-frontend.md](watch-frontend.md)（[watch-ui.md](watch-ui.md)、[watch-playback-sync.md](watch-playback-sync.md)、[watch-search-playlist.md](watch-search-playlist.md)）；图床 [image-host.md](image-host.md)；局域网分享 [lanshare.md](lanshare.md)；皮肤/主题 [skin-packs.md](skin-packs.md)；在线更新 [updater.md](updater.md)。
> 本卡只保留 index.html/app.js 的壳、加载顺序、状态/SSE 入口、思考/日志页签和通用契约；子模块 UI 细节不要再塞回本文。

## 文件与结构
- `index.html`（静态壳/全部 DOM id；按顺序加载 `drrr-avatars.js`、`avatar-palettes.js`、`bot-commands.js`、`personal.js`、`app.js`，末尾 `temp-log-viewer.js`、`watch-mse.js`、`watch-together.js`；`watch-together.css` 在所有皮肤之后加载）；`style.css`（主题变量、布局、所有界面）；皮肤包 CSS/素材在 `src/skins/<id>/`（内置 5 套各含 `skin.json` + `skin.css` + 素材；用户包放 `data/skins/`，文件夹或 `.zip` 自动发现），完整契约见 [`skin-packs.md`](skin-packs.md)；`app.js`（纯 JS，无模块/无构建）；`sounds/*.wav`；皮肤包字体等素材随包存放。
- 首屏防主题闪烁：`index.html` 的 `<head>` 内联脚本只读 `localStorage['drrr-panel-theme']`，在首帧渲染前给 `<html>` 打上 `data-theme`（缺省 `aurora`），不再维护主题 id 白名单；服务端 `_serveIndex` 把当前扫描到的全部皮肤包 CSS 以 `<link data-skin-style>` 注入 `<!--DENPARA_SKIN_STYLES-->`，自定义皮肤首帧即加载。`app.js` 的 `savedThemeId()`/`applyTheme()` 以 `CORE_THEMES` + 动态 `S.skins` 校验；`refreshSkins()` 发现已保存主题不存在时回退并写回默认。
- 运行方式：浏览器访问 `http://127.0.0.1:<panelPort>/`；静态由 `server._static` 提供，所有数据经 `fetch('/api/...')` + EventSource SSE。
- 首次无账号登录页（2026-12-29；同日修复首次启动不显示）：`index.html` 新增 `#loginGate`（DENPARA 品牌、`#loginForm`），`app.js` 的 `showLoginGate/bindLoginGate/hideLoginGate` 在 `init()` 检测到没有任何账号时展示遮罩并跳过自动登录。品牌副标题「基于DRRR的第三方客户端」、标题「欢迎使用 Denpara」。第一行 `#loginName` 输入名字，含 `#` 时显示 `#loginTcRow/#loginTc`（也兼容直接输入「名字#TC」）；「⚙ 设置」折叠区 `#loginSettingsToggle/#loginSettingsPanel` 用 `ICON_OPTIONS`（与配置账号-头像 Icon 同一组）生成 `#loginIconGrid` 选择头像 Icon 并预览：每个按钮显示对应 DRRR 原生头像缩略图（`nativeAvatarUrl(id)` → `/public/avatars/<id>.svg`）与名称，`#loginAvatarPreview` 显示所选头像原图（`.has-native-avatar`），未知 id 才回退首字母配色预览。Enter 提交 `POST /api/accounts {action:'add', type:'chat', account:{name,tripcode,icon,language,device}}`（`icon` 为所选头像 Icon，默认 `kanra`；全新安装不再预置空白占位账号，首次登录创建的账号默认是聊天账号（chat），后续可用添加账号弹窗选择 chat / bot），成功 `applyAccounts` → `switchAccount(newId)`。不改 `accounts` 既有字段。
- DRRR 原生头像资产（2026-12-29）：`src/public/avatars/*.svg` 为从 drrr.com 官方 CSS `.avatar-<id>` 解码的 23 个离线头像（即登录页可选头像，与 `ICON_OPTIONS`、`src/colors.js` 的 `ICON_BASE_COLORS` 一致；不含 `admin`）；`src/public/drrr-avatars.js`（`window.DrrrAvatars = { SOURCE, IDS, normalizeId, has, get, url, backgroundCss }`）只做 id 归一化/查询并返回 `/public/avatars/<id>.svg`，不联网；`server.js _static` 原样提供（MIME 已含 `.svg`）。聊天界面头像（左侧账号列表、消息气泡 `.msg-av`、系统用户卡片 `.uc-av`）由全局设置 `client.useDenparaAvatar` 控制：默认 `false` 时用 `nativeAvatarForChat(icon)` 显示所选 DRRR 原生头像，头像缺失或勾选「使用denpara头像」（`true`）时回退 Denpara 头像（账号头像用 `avatarPalette` 渐变 + 首字母，消息头像仍用原有用户色/首字母）。
- 原生头像铺满（2026-12-31）：`src/public/style.css` 的 `.acct .avatar.has-native-avatar` 统一 `border-width:0 !important`、`background-size:114% 114% !important`、`background-position:center !important`，裁掉 DRRR 原生 SVG 自带宽约 6.8% 的浅色外框并作用于全部内置/自定义皮肤；外圈 `.av-ring` 与各皮肤形状不受影响。消息头像 `.talk .msg-av.has-native-avatar` 同样在 `style.css` 统一裁剪，但因多数皮肤在 `.msg-av` 上还有 2px 外框，改用 `background-size:118% 118% !important` + `background-position:center !important` 才能让彩色画面铺到边框内缘。两类规则都不要在皮肤里重设裁切相关的 `background-size`/边框覆盖。
- favicon：`index.html` `<link rel="icon" href="/public/denpara.png">`；`src/public/denpara.png` 由根目录 `Denpara.png` 复制，`server.js` 的 `/favicon.ico` 改为返回该 PNG（不再 204）。

## 全局状态与入口（`app.js`）
- `S = { accounts, accountId, state, seenTalkKeys, oldestTs, olderCursor, hasMore, loadingOlder, es, historyReady, pendingTalks, roomLoading, showRoomSwitchHistory, roomLoadSeq, talkStatuses, fontFaces, fonts, nicknames, hostEditing, hostSaving, musicSongs, fmEnabled, loungeRooms, dmTarget, ... }`（未持久化的页面运行态都在这）。
- 启动：末尾 `if (document.readyState === 'loading') addEventListener('DOMContentLoaded', init); else init();`；`init()` 绑定主题/字体/音频/输入/按钮/右键菜单/更新弹窗（`bindUpdateModal`），`loadAccounts()` 后触发一次启动自动检查更新（`checkForUpdateOnStartup`，见 [`updater.md`](updater.md)），选当前账号（`CURRENT_ACCOUNT_KEY`），`connectSoundStream()`、`connectStream(accountId)`。
- 网络：`apiGet(url)`、`post(url,body)`（错误返回 `{ok:false,error}`）；`accountUrl(path,accountId)` 拼 `?account=`；`sleep`；`toast(msg,ms)`；`uiConfirm/uiPrompt`（自定义弹窗，不用原生 confirm）。
- SSE：`connectStream(id)`（`streamSeq` 防串号）：监听 `/api/stream?account=` 的 `state`（→`onState`）、`talk`（→`onTalkEvent`/`addLiveTalk`）、`talk-status`、`logback/log/thought`、`room`、`history`、`accounts` 等；`connectSoundStream()` 独立订阅 `/api/sound-stream` 的 `sound-talk` 播放其他账号提示音。
- 状态渲染：`onState(st)` 更新顶栏/房间/成员/聊天背景/音乐等（`renderTopRoom`、`renderRoomInfo`、`renderHostOptions`、`renderMembers`、`updateNpBar`、`renderMusicDrawerFromState`…）；`refreshState()` GET `/api/state`。`hostEditingIn(container)` 防止重渲染打断 inline edit。

- 跨账号 @ / 私聊提醒：`index.html` 在 `#talksWrap` 内新增 `#chatAlerts.chat-alerts`（`aria-live="polite"`）；`init` 调 `bindChatAlertEvents()`。`addLiveTalk` 与 `connectSoundStream` 的 `sound-talk` 都调用 `detectChatAlert`/`triggerChatAlert`，详情见 [`frontend-chat.md`](frontend-chat.md)；页面隐藏/失焦暂停提醒条计时并保留当前账号标记，恢复前台时清除当前账号标记；实时 `talk` 载荷新增 `ownAccountIds`（当前所有本地账号的 profile id 数组，服务端 `broadcast` 注入）供前端按身份排除自己账号，其余字段不变。

## 思考与日志页签（`#traysBody`）

- **思考与日志：运行日志 / 异常分栏（2026-12-24）**：`index.html` 的 `#traysBody` 已移除独立的 `#thought` 等待行，直接包含 `#trayTabs`（`#trayTabLog` 运行日志 / `#trayTabErr` 异常 + `#trayTabErrCount`）和 `#ailogErr`，折叠按钮新增 `#traysErrBadge`（只显示异常类别数，非条数）。思考内容只保存在 `trayThoughtText`（初值“等待思考...”，`resetViewState` 重置，SSE `thought` 更新），并用于 `updateTraysSummary` 的“💭 思想 · 📜 最后普通日志”摘要，不再在页签上方渲染静态等待条。`logLineSeverity(line)` 只按行首级别标记/无级别纯文本判定（❌ → `err`；⚠️/⚠/⏳/⏱/⏸/🔐/🚨/🔌/🔁 → `warn`，其中带异常/失败/错误升级为 `err`；💬/📝/ℹ️ 等业务日志正文不参与判定，避免成功发送消息因正文含关键词进入异常栏）；异常行不再进入 `#ailog`，改存 `logState.errors`（仅当前页面显示层，最多 `LOG_LINE_LIMIT=300` 条原始记录，不上报/不落盘/不清服务端日志）。`logErrorSignature(line)` 仅归一化重试计数形态（`第 N/M 次`、`第 N 次`、`(N/M)`、`失败(N)`），保留 HTTP 状态码、模型名等；`rebuildLogErrorGroups` 按 `{key,severity,line,count,lastSeq,items}` 合并，`renderLogErrors` 按最近发生倒序创建 `.log-err-group(.is-err/.is-warn)`、`.log-err-head[aria-expanded]`、`.log-err-msg`、`.log-err-meta`、`.log-err-detail/.log-err-occ`；点击组头展开/收起每次原始时间+原文（最新在上），`logState.expandedErrors` 保留展开状态；新同类行只增加次数/刷新详情，组内保留原始逐条文本，`resetLogState` 重建。`setLogTab('log'|'err')` 切 `hidden`/`.on`/`aria-selected`；`resetLogState({keepTab:true})` 用于 SSE `logback` 重放，账号重置 `resetViewState` 用默认 `log`；`initTrays` 绑定页签。`updateTraysSummary` 由 `trayThoughtText` 与 `#ailog` 末行生成“💭 思想 · 📜 最后普通日志”摘要并更新异常 badge；`#ailogErr` 空态显示“暂无异常记录”。样式在 `style.css`（`.tr-badge`、`.tray-tab*`、`.log-err-*`、`#ailogErr`）及各主题变量；`#traysBody` 桌面 `max-height:150px`，适配手机/矮屏。归类只影响显示，不改 `appendLogLine` 调用方或服务端日志语义。

### 其它模块入口
- 聊天/输入/历史/成员/移动端/聊天记录查看器/数据查看 → [frontend-chat.md](frontend-chat.md)。
- 配置抽屉 / AI 行为页签 / Bot 配置 / 预设 / 自动保存 / 指令回复、白名单、自定义事件 UI → [frontend-config.md](frontend-config.md)。
- 音乐抽屉 / 同步听栏 / 空闲条 / 房间音乐锁前端裁决 → [frontend-music.md](frontend-music.md)（后端与数据见 [music.md](music.md)）。
- 房主内联编辑 / 房间预设弹窗 / 大厅与房间弹窗 → [frontend-room.md](frontend-room.md)。
- 一起看悬浮窗 UI 与交互 → [watch-frontend.md](watch-frontend.md)、[watch-ui.md](watch-ui.md)、[watch-playback-sync.md](watch-playback-sync.md)、[watch-search-playlist.md](watch-search-playlist.md)。
- 图床配置卡片与聊天图片放大 → [image-host.md](image-host.md)；局域网分享 UI → [lanshare.md](lanshare.md)；在线更新 UI → [updater.md](updater.md)；皮肤包与主题 UI → [skin-packs.md](skin-packs.md)。

## 关键契约 / 坑
- 不要引入构建/框架；保持脚本加载顺序：`personal.js` 必须在 `app.js` 前（`PERSONAL` 常量/`window.DRRR_PERSONAL`），`avatar-palettes.js`、`bot-commands.js`（`window.BotCommands`）同理；`temp-log-viewer.js` 独立。
- DOM id 在 `index.html` 与 `app.js` 大量直接绑定（`$ = document.getElementById`）；改/删 id 要全局搜索 `app.js`、`style.css`、`temp-log-viewer.js`、测试。新增表单注意 CSS 响应式和主题变量。
- 所有插入用户/远端数据的 HTML 用 `esc`/`textContent`；分支名/提交等远端文本只按纯文本渲染（如更新模块）。
- `onState` 可能在 inline edit 期间被 SSE 推来：用 `hostEditingIn`、`S.hostEditing/hostSaving` 防抖/防覆盖；`saveHostSettings` 成功后立刻更新 `S.state.room`，后端还会推 state。
- 长连接：切换账号/重载前关闭旧 `S.es`；SSE 自动重连；测试 jsdom 需桩 `EventSource` 或直接测试纯函数。
- 改 UI 后至少 `node --check src/public/app.js`；用临时副本 + 模拟 fetch/jsdom 或实际临时服务验证点击/DOM；不要用真实账号数据。
