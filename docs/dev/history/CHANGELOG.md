# Denpara 更新记录

> 记录面向开发者/维护者。更细的历史交接与逐次测试见维护者工作区的内部交接文档（不随仓库分发）。
> 版本以 `package.json` 为准；当前 `package.json` 版本 **1.1.5**。

## 1.1.5（2026-12-23）

### 2026-12-23 版本 1.1.5：修复主题闪烁 + 三套新皮肤

- 修复了主题皮肤进入时的闪烁问题（`index.html` 内联首屏打 `data-theme`）。
- 增加了三套主题皮肤：灰阶像素（`dither`）、稚拙涂鸦（`naive`）、Y2K 千禧未来（`y2k`）。
- `previews/` 皮肤界面预览截图（8 张 PNG）随仓库发布，`README.md` 新增「皮肤界面预览」栏。
- `package.json` / `package-lock.json` 版本升至 1.1.5。

## 1.1.4（2026-12-23 已发布）

### 2026-12-23 修复：进入面板时主题先闪一下默认主题再跳到已选皮肤

- 现象：浏览器记住的是 `dither` / `naive` 等非默认主题时，打开或刷新面板会先按默认主题（`aurora`）绘制一帧，等 `app.js` 执行 `applyTheme` 后才跳成用户主题。
- 原因：`<html>` 初始没有 `data-theme`，`style.css` 的 `:root` 基础变量就是默认主题；`app.js` 在 `</body>` 前才加载，首帧渲染时还读不到 localStorage。
- 修复：`src/public/index.html` 的 `<head>` 中、所有样式表之前加一段内联脚本，读 `localStorage['drrr-panel-theme']` 并在首帧前写入 `data-theme`（带白名单校验，不在 10 个已知 id 内或 localStorage 不可用时回退 `aurora`）。`app.js` 一行未改，`applyTheme` 之后仍按 `savedThemeId()` 校准/同步主题卡选中态。
- 注意：内联脚本里的 id 白名单与 `app.js` 的 `THEMES` 保持一致；以后新增/删除主题两处一起改。
- 验证：`node --check src/public/app.js` 通过；浏览器里分别以 `naive`、`dither` 为已保存主题重载，HTML 解析后 `data-theme` 即为所选主题（内联脚本在样式表与 `app.js` 之前执行），面板无控制台报错；把 localStorage 改成已删除的 `splatoon` 时回退 `aurora`，随后 `applyTheme` 也归一到 `aurora`；主题抽屉 10 张卡片正常。

### 2026-12-23 新皮肤「Y2K 千禧未来 / Millennium Chrome」（theme id: y2k）

- 新增独立皮肤文件 `src/public/skin-y2k.css`（约 1730 行）：以 Y2K 千禧未来主义 / Chrome Futurism 为视觉语言——Chrome Silver `#C6CBD2`、Ice White `#E8F7FF`、Deep Space `#111827`、Electric Blue `#00BFFF`、Millennium Pink `#FF4FCB`、Acid Lime `#A6FF00`；拉丝枪灰铬标题栏、金属/全息渐变细线、果冻按键（顶部高光 + 按压回弹 + 悬停反光扫过）、半透明塑料气泡、LCD 点阵同步听与 LED 状态灯、像素星野与像素星芒、角落像素星闪烁；全部规则限定 `:root[data-theme="y2k"]`（仅 `@font-face` / `@keyframes y2k-*` 为顶层），不启用时零命中。
- 复用该设计体系的动效（非只换配色）：顶栏全息细线与底部跑马灯（`y2k-pan` / `y2k-marquee`，`marquee.svg` 无缝滚动，左侧账号栏竖线同步全息流光）、账号头像环铬金属流光与四态色（在线酸橙 / 半在线电光蓝 / 满员千禧粉 / 离线枪灰）、LED 状态灯脉冲（`y2k-led`）、新消息键上下浮动（`y2k-bob`）、历史加载像素星旋转脉冲（`y2k-star-pulse`）、弹窗与对话框窗格弹入（`y2k-win-in`）、像素星野闪烁（`y2k-twinkle`）；`prefers-reduced-motion` 下全部关闭。
- 图标更换为本地 SVG 遮罩（`src/public/skin-y2k/`，离线可用）：顶栏 音乐→音符、大厅→地球、导出→下载托盘、配置→齿轮；思考/日志与侧栏箭头→折叠尖括号；输入区链接键→链环；账号栏 `+`→加号、外观 `🎨`→调色板；新消息键加像素星角标；同步听播放键、消息文字、头像原配色保持可读。
- 字体：`skin-y2k/` 内置 Google Fonts OFL 字体（Orbitron 可变 woff2 用于英文展示标签、Share Tech Mono 用于 LCD 读数、Press Start 2P 备用像素徽章）与三份 OFL 许可文本，仅由本皮肤 `@font-face` 引用，中文回退到用户界面字体 / 系统字体，不依赖网络。
- 覆盖范围：账号栏（四态头像环 + 未读/类型徽章）、顶栏（拉丝铬 + 全息线 + 跑马灯 + LED 状态点 + 房间名 LCD 胶囊）、按钮/主按钮/开关态、聊天区（半透明气泡 + 尾角、自己的电光蓝果冻气泡、私聊粉紫全息气泡、引用块、系统行/命令回显、日期虚线、房间切换铬金属胶囊、自加入酸橙虚线、历史加载星标、链接/URL 胶囊/图片）、用户名卡片、同步听 LCD 面板与音量条、思考日志托盘、输入区（私聊胶囊、附件栏、发言模式键、链接键、发送键、输入框聚焦环）、表单控件（输入框/下拉/复选/滑块/文件/胶囊）、右侧房间栏与铬金属边缘拉手、抽屉（XP 风格拉丝铬标题栏 + 红色果冻关闭键）与配置卡片/AI 卡片/音乐列表/大厅/更新状态、模态窗格/内部对话框/右键菜单/@ 候选/Toast/语言菜单、主题选择器（y2k 缩略图为像素星 + 电光蓝→千禧粉→酸橙渐变）；`THEMES` 为 11 套主题。
- 插件式接入：`src/public/index.html` 在 `skin-splatoon.css` 后追加一行 `<link rel="stylesheet" href="/public/skin-y2k.css">`；`src/public/app.js` 仅在 `THEMES` 末尾追加 `y2k` 一项；未改后端、API、配置、其它皮肤或 `applyTheme`/`renderThemePicker`。移除时删 CSS + `skin-y2k/` 目录 + 该 `<link>` + 该行即可。
- 验证：`node --check src/public/app.js` 通过；脚本检查 CSS 花括号配平、全部规则均带 `:root[data-theme="y2k"]` 作用域（含 `@media` 内）、14 个 `url()` 资源与图标/字体文件均存在、无未引用装饰文件；临时只读预览页（复制静态文件 + 假数据 + 唯一端口 47321，不读真实 config/data）Edge 无头截图核对：桌面主界面、配置抽屉、内部对话框、窄屏及切回 `splatoon` 对照（y2k 规则零命中）均正常，无控制台报错。

### 2026-12-23 新皮肤「Splatoon 墨战 / Ink Turf」（theme id: splatoon）

- 新增独立皮肤文件 `src/public/skin-splatoon.css`：参考 Splatoon UI（https://github.com/YoungSx/splatoon-ui · https://ui.s8p.io）的视觉语言——霓虹黄 `#eaff3d`、墨水蓝 `#603bff`、薄荷绿 `#6af7ce`、深海紫 `#af50ff`、混沌黑 `#0d0d0d`、沙纸白 `#f5f0e8`；粗黑描边、非对称贴纸圆角、涂地斜纹 + 网点底纹、角落墨点漂浮装饰；全部规则限定 `:root[data-theme="splatoon"]`（含 `@keyframes sp-*`），不启用时零命中。
- 复用该设计体系的现有动效（非只换配色）：按钮液态墨水填充（`button::before` 由底部涌上 + 回弹缓动）、按下弹压、在线状态点脉冲、新消息按钮摆动、弹窗墨点展开（`sp-splat-in`）、历史加载的鱿鱼游泳（`sp-swim`，用 `squid.svg` 替换原旋转圈）、角落墨点漂浮（`sp-float`）、顶栏墨滴滴落（`sp-drip`）、侧栏与主题缩略图墨点/波浪装饰；`prefers-reduced-motion` 下全部关闭。
- 图标更换为本地 SVG 遮罩（`src/public/skin-splatoon/`，不依赖网络/字体）：顶栏 音乐→音符、大厅→地球、导出→下载托盘、配置→齿轮；同步听播放键→播放三角；思考/日志与侧栏箭头→折叠尖括号（随 `aria-expanded` 旋转）；输入区链接键→链环；账号栏 `+`→加号、外观 `🎨`→墨滴；新消息按钮加墨点贴纸角标；私聊/房间切换/自己的消息气泡保持文字可读。共 12 个 SVG。
- 覆盖范围：账号栏（四态头像环改墨点形 + 弹跳，头像原配色保留）、顶栏（黄线 + 斜纹警示带）、按钮/主按钮、聊天区（气泡、引用、私聊霓虹黄黑字、系统行、日期、房间切换贴纸、自加入、历史加载）、用户名卡片、同步听/日志、输入区与表单、右侧房间栏、抽屉/配置卡片/AI 卡片/音乐列表/大厅、模态/内部对话框/右键菜单/Toast、主题选择器（splatoon 缩略图为渐变 + 墨点）；`THEMES` 为 10 套主题。
- 插件式接入：`src/public/index.html` 在 `skin-naive.css` 后追加一行 `<link>`；`src/public/app.js` 仅在 `THEMES` 末尾追加 `splatoon` 一项；未改后端、API、配置或其它皮肤。移除时删 CSS + `skin-splatoon/` 目录 + 该 `<link>` + 该行即可。
- 验证：`node --check src/public/app.js` 通过；CSS 花括号配平、全部规则均带 `:root[data-theme="splatoon"]` 作用域、12 个 `url()` 资源均存在；临时只读预览页（不读真实 config/data）在浏览器内渲染核对：顶栏图标已替换、头像环比、气泡/私聊/系统行/房间切换/历史加载、主题卡片与模态均正常，无控制台错误。

### 2026-12-23 新皮肤「稚拙涂鸦 / Naive Folk」（theme id: naive）

- 新增独立皮肤文件 `src/public/skin-naive.css`：奶油纸底 + 墨线描边 + 蜡笔色（红/黄/蓝/绿/粉/紫）＋ 手绘不规则圆角（非对称 `border-radius` 模拟手绘框）＋ 硬投影，偏向 Naive Folk Art / 原始插画的儿童感、波普感；全部规则限定 `:root[data-theme="naive"]`，不启用时零命中。
- 手绘线条素材取自 dddoodle 素材包（CC BY 4.0，https://fffuel.co/dddoodle/），复制到 `src/public/skin-naive/`（4 个 SVG，含 `README.txt` 记录来源、许可与原文件名对应），仅作为 CSS `mask-image` / `background-image` 装饰：太阳与云朵是背景水印，波浪线是侧栏标题下划线，小星星贴在新消息按钮上，主题缩略图用太阳＋彩虹条纹。
- 覆盖范围：账号栏（四态改色边/灰阶描边，头像保留原色）、顶栏、贴纸感按钮、聊天区（**所有消息都带手绘气泡**：他人浅黄 `#fff6c6`、自己浅绿 `#dcf3d0`，私聊仍为粉色 `#ffdfe8`，均带墨线描边与手绘小尾巴；系统行为黄色便签、房间切换为倾斜贴纸、日期为蜡笔虚线）、同步听/日志、输入区与表单、右侧房间栏、抽屉/配置卡片/AI 卡片/音乐列表/大厅、模态（黄色头带）/内部对话框/菜单/Toast、主题选择器；`THEMES` 为 9 套主题。
- 插件式接入：`src/public/index.html` 在 `skin-dither.css` 后追加一行 `<link>`；`src/public/app.js` 仅在 `THEMES` 末尾追加 `naive` 一项。移除时删 CSS + `skin-naive/` 目录 + 该 `<link>` + 该行即可。
- 修复同类问题：皮肤里通用 `button` 规则会给系统消息里的可点击用户名带上硬投影，已对 `.talk.system .sysline .sys-user` 单独复位。
- 验证：`node --check src/public/app.js` 通过；CSS 花括号配平 221/221；`/public/skin-naive.css` 与 4 个 SVG 均经本地面板 HTTP 200（`image/svg+xml`）；浏览器内切到 `naive` 后 `data-theme="naive"`、样式表加载、主题选择器 9 张卡片且本主题缩略图为太阳涂鸦，抽屉/房间栏/聊天区截图核对无异常；切回 `ocean` 确认皮肤规则零命中。

### 2026-12-23 新皮肤「灰阶像素 / Dither」（theme id: dither）

- 新增独立皮肤文件 `src/public/skin-dither.css`：黑白灰单色 + 像素硬边（0 圆角、2px 描边、硬投影、按下位移）+ 抖动渐变（body::before/::after 细/粗棋盘格 `repeating-conic-gradient` 配径向/线性 `mask`，纯 CSS 无图片/字体/外链）；全部规则限定在 `:root[data-theme="dither"]`，不启用时零命中。
- 覆盖范围：账号栏/状态环（四态改灰阶图案）、顶栏、像素按钮与主按钮、聊天区（气泡/引用/私聊反白/系统行/日期/房间切换/用户名卡片/图片）、同步听/日志、输入区与表单、右侧房间栏、抽屉/配置模块/AI 卡片/音乐列表/大厅、模态/内部对话框/菜单/Toast/主题选择器；用户昵称自定义颜色用 `filter: grayscale(1)` 统一灰阶，**头像保留原始配色**（仅去掉圆角、加像素描边，不降灰阶）；主题选择器里 dither 缩略图用真实抖动纹理（`!important` 覆盖内联 swatch 背景）。
- 插件式接入：`src/public/index.html` 在 `skin-island.css` 后追加一行 `<link>`；`src/public/app.js` 仅在 `THEMES` 末尾追加 `dither` 一项（未改其他主题与 `applyTheme` 逻辑）。移除时删 CSS 文件 + 该 `<link>` + 该行即可。
- 验证：`node --check src/public/app.js` 通过；CSS 花括号配平（197/197）；`/public/skin-dither.css` 与 `/` 经本地面板 HTTP 200 可访问，桌面浏览器内切到 `dither` 后 `data-theme="dither"`、样式表加载、无控制台错误，主题选择器出现 8 张卡片且本主题缩略图为抖动棋盘格。

- 修复登录失败被误报成 `lounge HTTP 401`：DRRR 登录页 GET 会先下发匿名 `drrr-session-1`，原 `_loginRound` 在登录 POST 被拒后仍拿这个匿名 Cookie 请求 lounge，把真正的服务端拒绝原因覆盖成 `登录后验证失败：lounge HTTP 401`。
- 现在 `_loginRound` 优先检查登录 POST：4xx/5xx 直接抛 `LOGIN_REJECTED`；JSON 响应带 `error` 时把 HTTP 状态和服务端原文写进错误与日志（例如 HTTP 406「您的 Tripcode 太简单了。」），且不记录响应里的 token/authorization。仅当 POST 未被拒（2xx，或原兼容的 3xx 跳转）且服务端签发/轮换了 `drrr-session-1` 才进入 lounge profile 验证；首页匿名 Cookie 不再被当作登录成功。
- 线上对照探针（一次性随机游客，不使用真实账号凭据）：纯数字 9 位 Tripcode 返回 HTTP 406 + `error: 您的 Tripcode 太简单了。`；含字母的 9 位 Tripcode 正常登录并可在 lounge 取到 profile。真实失败账号是新建的纯数字 Tripcode 配置；用户已自行在面板改成含字母和数字的名字/Tripcode 并成功登录、进入房间。代码修复只改善报错，不代改真实凭据。
- 验证：`node --check src/drrr.js`；离线临时单测 5 组通过（406 带 error 不透传 401、非 2xx 无 JSON 仍报状态码、200 登录页仍按 challenge 拒绝、200 ok 且 Cookie 轮换正常成功、200 未轮换 Cookie 报 `NO_SESSION`）。

### 2026-12-23 中文输入法按 Enter 确认英文不再误发送

- **问题**：`bindMentionPopup` 和媒体 URL 输入框的 keydown 只判断 `!ev.isComposing` 就执行 Enter 发送。中文输入法在候选/组合态按 Enter 是确认当前英文或候选词，但部分浏览器/输入法在 keydown 时 `isComposing` 缺失或为 false，或先发 `compositionend` 再发普通 keydown Enter，结果把确认键误当成发送；Safari 还可能在确认后多插入一个换行。
- **修复**：新增 `bindImeGuard`、`imeEventComposing`、`imeEnterAction` 与 `IME_COMMIT_ENTER_GUARD_MS=100`。对 `#msgInput` 和媒体 URL 输入框分别维护显式 `{composing, endedAt}`：`compositionstart` 置 composing；`compositionend` 清 composing 并记录结束时间；`blur` 清空。`imeEnterAction('Enter')` 分三种：①显式 composing 或 event.isComposing / keyCode=229 / which=229 → `'compose'`，handler 直接 return，**不 preventDefault**，交给输入法确认英文/候选词；②刚 compositionend 后 100ms 内的 Enter → `'commit'`，return 且 `preventDefault`（防止 Safari 确认后再插换行），绝不调用发送；③普通 Enter 才进入原有发送/候选选择逻辑。
- **附带保护**：组合态期间 `↑/↓` 输入历史与 @ 候选栏选择均不触发；input 事件在显式 composing 时不刷新 @ 候选栏，compositionend 后再刷新。@ 候选栏打开时普通 Enter 仍选候选，不会误发；独立于输入法的普通 Enter 仍发送，Shift+Enter 仍换行。
- **改动文件**：`src/public/app.js`（`bindMentionPopup`、`bindMediaBar` 与新增 IME helper）；不改后端 `/api/send`、消息格式或配置。100ms 是仅针对 compositionend 后同一次确认键的防抖保护窗；窗内刻意连按的第二下 Enter 也会被当作确认键忽略，稍后正常 Enter 才发送。
- **验证**：`node --check src/public/app.js` 通过；临时 VM 加载完整 `app.js` + 假 DOM/事件离线回归通过：①纯函数覆盖 isComposing/keyCode/which=229/显式 composing/100ms 窗内外；②Chrome 式组合态 Enter 不 preventDefault、不发送，@ 候选也不选；③只有显式 composition 状态而无 event flag、以及仅 keyCode229 均保护；④Safari 式 compositionend 紧接普通 keydown Enter 时消费该下（preventDefault）不发送、英文保留，窗内第二下仍不发送，130ms 后正常 Enter 发送；⑤普通 Enter 发送、Shift+Enter 不拦截；⑥媒体 URL 输入框同样保护且之后正常 Enter 仍发；⑦blur 清理后可直接发送。未在真实 Chrome/Edge/Safari/QQ/微软拼音环境中人工验收。

### 2026-12-23 聊天引用：双击消息换行引用、复制自动加 >、全局开关

- **交互**：保留头像原有行为（单击延迟 240ms 插入 `@名字 `，双击进入私聊）；给普通文本消息和公开 `/me` 动作消息的 `.bubble.x` 增加 `dblclick`：在输入框当前光标/选区插入 DRRR Markdown 引用，格式为每条原文行前加 `> `、原消息内部空行写成 `>`、整个引用块末尾自动加一个 `\n`，光标停在新行可直接回复。已有草稿保留；光标前无换行时先补一行再引用，光标后已有草稿则在引用换行后继续，重复换行只保留一个。`autoGrowComposer()` 随内容增高。系统消息、仅实时音效/音乐等非 `message|me` 类型不触发。
- **私聊上下文安全**：双击私聊气泡引用时不会把内容默认发到公开房——收到的私聊把 `S.dmTarget` 设为发件人，自己发起的私聊保持原收件人；双击公开消息引用时若原本在私聊模式，先 `clearDmTarget()` 回到公开。引用只填充输入框，仍需用户自己按 Enter 发送。
- **复制自动加引用符号**：新增 `formatQuoteLines(text, trailingNewline)` 与 `handleChatQuoteCopy`，在 `document` 注册 `copy`：仅当 `client.chatQuote` 开启、选区非空且 `commonAncestorContainer` 在同一个 `.bubble.x` 内时，把选中纯文本规范换行后每行加 `> `（空行 `>`）、末尾补 `\n`，通过 `clipboardData.setData('text/plain', ...)` 写入；输入框、日志、跨气泡或其他区域复制不拦截。默认复制仍是浏览器原生行为（关闭开关后完全恢复）。
- **面板内引用显示**：`appendChatText` 拆出行首 `>` 的连续引用行渲染为 `.chat-quote` 引用块（中性灰背景+左侧竖线，沿用主题变量），内部保留换行和链接/图片胶囊；引用符不显示为普通正文，公开/私聊/安静消息都适用。原 `appendChatText` 的链接胶囊逻辑改名为 `appendChatTextInline` 供普通文本与引用行复用；非引用消息的多行文本与链接行为保持。
- **配置开关**：根配置 `client.chatQuote` 默认 `true`，由 `config.js defaultRootConfig()` → `accounts.snapshot().client.chatQuote = rootClient.chatQuote !== false` → `POST /api/client/config {chatQuote}` 保存并推状态；旧配置缺省按开启。配置抽屉新增全局模块「聊天（全局）」及复选框 `#cfg-chat-quote`，onchange 即存、成功后同步 `S.state.client`，失败回滚；文案说明双击引用、复制加引用、头像行为不变。字段只影响面板本机交互，不影响其他客户端/官方网页渲染，发送的是标准 `>` 文本，官方 DRRR 会显示为灰框。
- **改动文件**：`src/public/app.js`、`src/public/style.css`、`src/config.js`、`src/accounts.js`、`src/server.js`、`README.md`、`docs/dev/features/config-storage.md`、`docs/dev/features/frontend-panel.md`（同步工作区文档包/符号索引）。未改已有消息/存储格式，未重启客户端或写真实配置。
- **验证**：`node --check src/public/app.js src/config.js src/accounts.js src/server.js` 通过；临时 VM 加载完整 `app.js` + 假 DOM 的离线回归通过：①旧配置 `deepMerge` 得到 `chatQuote:true`、显式 false 保留，配置 UI/保存/快照接线存在；②单行/多行/空行/CRLF/纯空白格式；③空输入框、草稿结尾、草稿中间插入引用后的值/光标位置；④关闭开关插入返回 false；⑤`renderTalkNode` 的真实气泡 `dblclick` 插入 `> 第一句\n> 第二句\n`，关闭时不 preventDefault；⑥收到/自己发起的私聊引用保持对应 dmTarget、公开引用清除私聊；⑦复制选区加每行 `>`、关闭/气泡外不拦截；⑧引用块与普通行渲染。测试全假数据、未用真实聊天/配置，也未做真实浏览器人工听感/点击验收。

### 2026-12-23 同房多账号切换不再重置同步听进度

- **问题**：面板只有一个 `<audio id="npAudio">`，但 `updateNpBar` 在同一房间切到另一账号、或同一账号轮询到同曲的新快照时，都会把 `npActive.info` 换成 `viewed` 并再次 `loadNpAudio`/`syncNpPlay`。`np.time` 为秒级，同房两账号轮询快照可能相差 1～2 秒；`syncNpPlay` 对超过 1 秒的偏差执行 `currentTime = pos`，会把本来连续播放的音频向后拉，正好造成切换账号时听到 1～2 秒偏差。
- **修复**：新增 `npSameTrack(a,b)` 与 `NP_SAME_TRACK_SKEW_SEC=5`：同一场播放的快照若 URL 相同或 `title` 相同，且 `start` 相差不超过 5 秒，视为同一场播放的秒级时间抖动（`key` 完全相等当然也成立）；同歌重播且 `start` 晚超过 5 秒、换歌/换 URL 且标题也变，均不算同一场。
- **同房切账号不碰音频**：`npActive` 正在播放且有 URL、未结束时，若切到的同房账号 `viewed` 与当前音轨 `npSameTrack`，只执行 `npActive.accountId = acct` 并更新提示去重键；保留原 `npActive.info` 计时锚点、同一个 `<audio>` 的 `src/currentTime`、`npWantedPlay`（含用户手动暂停）及播放状态，不调用 `loadNpAudio`、`syncNpPlay`、`audio.play()`。同账号轮询到同曲不同时间 key 的抖动同样保留锚点。
- **只对真正变化动作**：同房同账号结束/确实换歌、旧音轨已到时长，仍按原逻辑装载并校时新歌；不同房间的询问/固定播歌/手动切换分支不变。`npTick` 原有周期纠偏阈值未改，避免秒级 `np.time` 量化误差引起每秒来回 seek。
- **改动文件**：`src/public/app.js`（仅同步听区域与 CHANGELOG/功能卡）；不改后端 np 数据、API、存储或配置。
- **验证**：`node --check src/public/app.js` 通过；临时 VM 加载完整 `app.js` + 假 DOM/音频时钟离线回归通过：①同 URL/歌名且 `np.time` 相差 1.5 秒判同场，换歌/重播超容差不判同场；②同房 A→B 切账号、B 时间戳晚 1.5 秒时，`currentTime` 保持 30 秒不动、`src/load/play/pause/seek` 均零调用，仅归属改为 B、锚点仍为 A 的 info；③同账号轮询遇到同曲 +1.5 秒新快照同样零音频改动；④同房真的换歌时仍替换 URL、设置新进度并开始播放；⑤不同房间仍保持固定播放、不自动劫持。未用真实浏览器/真实账号做听感验证。

### 2026-12-23 点歌改为网易主选、原唱优先、QQ 仅兜底

- **问题**：`_quickPlayInner` 的“用 QQ 识别原唱”分支会把一条 QQ 搜索结果当成原唱裁决，过滤甚至清空网易候选；网易字面匹配不足时又按搜索原始顺序硬取前四条。结果歌名虽对，原唱/版本却可能第一选择就跑偏。另有“原唱”被 `wantsCover` 当成翻唱意图、英文子串把 `Alive/Discover` 误判成 live/cover、`requestCooldownSec=0` 被 `|| 5` 吃掉、`directMode` 播放分支不读等问题。
- **选曲策略**：`_quickPlayInner` 只用 `pickNeteaseCandidates(nePool, query, NET_EASE_MAX_TRIES)` 产生网易候选和 QQ 兜底参照；删除 QQ hint 覆盖与 raw-order 别名兜底。只有网易没有高置信度候选，或候选的官方/第三方播放链全部失败后，才搜索 QQ；有网易参照时 QQ 只接受同名、同歌手、同版本的候选，绝不换成别的歌手/版本。
- **原唱优先**：`matchInfo` 用 `originCoverType` + `originSongId` + 标题共同判断；确认原唱（`originCoverType=1` 且无翻唱标记）默认与明确“原唱/原版/原曲”请求加 30 分并按 `preferOriginal` 破平，确认翻唱仍罚 60，未知不加原唱分。明确要翻唱时优先翻唱、不拉回原唱；`rankSongs` 的破平改用 `preferOriginal`。
- **意图修复**：`原唱/原版/原曲/原唱版` 从变体检测剥离，并从额外歌手词中排除；`wantsCover` 去掉“原唱”。live/cover 等英文变体判定全部加整词边界，避免 `Alive/Discover` 误中；中文保留常见现场/伴奏/翻唱/版本词。
- **开关落地**：`music.directMode` 现在真正控制播放源且默认 `true`。开启时**第三方直链优先**：选定的网易歌曲先试 `.icu` → GD Studio，失败后才回退同曲的网易官方匿名外链 → 官方页面 → 同歌手录音室版，最后才走 QQ 同名同歌手同版本；`play()`（面板/专辑/FM/QQ 源）与 `_quickPlayInner` 聊天链顺序一致。关闭时 `play()` 走 `_playOfficialOnly`，聊天点歌只发官方网易页面，再走 QQ 官方匿名/页面兜底，不调用 `.icu`/GD Studio/第三方 QQ 解析。音乐抽屉新增 `#m-direct`「第三方直链优先」，由 `/api/music/config` 保存经既有 snapshot 的 `directMode` 回填。该开关只管播放地址，不改变网易主选、原唱排序和 QQ 最后兜底；搜索元数据仍可能经过增强接口，不是彻底的“无第三方网络”模式。
- **冷却回补旧版优点**：`_allowSongRequest(talk)` 按 `from.id || from.name` 分人计时，默认 5 秒，点歌/专辑共用；`requestCooldownSec=0` 数字或字符串均真正关闭，不再使用全局 `lastRequestTs` 和 `|| 5`。
- **改动文件**：`src/music.js`、`src/public/index.html`、`src/public/app.js`、`README.md`、`docs/dev/features/music.md`（另同步工作区文档包与符号索引）；未改配置格式/API 路径，未重启正在运行的账号。
- **验证**：`node --check src/music.js`、`src/public/app.js`、`src/accounts.js`、`src/server.js` 通过。初版离线回归覆盖：原唱/翻唱/live 意图与英文整词、原唱默认/明确原唱/明确翻唱排序及 `originSongId` 翻唱识别、网易原唱成功时不请求 QQ、网易各链失败后只播 QQ 同名同歌手、`directMode=false` 只发网易官方页面、分人冷却与 `0` 关闭。随后按反馈调整为第三方直链优先后再次离线回归通过：①原唱意图与排序仍成立，②`play()` 的 `.icu` 成功时完全不探测官方/QQ，③`.icu` 失败后由同曲官方外链接管且顺序在后，④聊天 `quickPlay` 只把选中的网易原唱 ID 送直链并直接播放，⑤网易各链都失败后才搜 QQ 且不解析错误歌手，⑥`directMode=false` 仍只走官方页面。全程假数据、不触网、不使用真实配置/数据。

### 2026-12-23 对话框三态发言模式（响 / 轻言轻语 / /me）

- 输入框左下角原轻言轻语开关保留 `#btnMeMode`，改为三态循环按钮：`normal` 显示「响」（普通消息，`forceQuiet=false`）→ `quiet` 显示「轻」（轻言轻语 loudness=3，`forceQuiet=true`）→ `action` 显示「演」（`/me` 动作）→ 回到「响」。按钮悬停 title/aria-label 显示当前完整模式与下一次切换目标，`data-mode` 供样式/测试；`演` 是可改的展示字，备选「动 / action」。
- 新模式 `ai.composeMode`（`normal`/`quiet`/`action`）随账号写入 `config.json`，`normalizeAccountConfig` 兼容旧配置：缺失时 bot 按旧 `meMode` 默认 `quiet`、chat 默认 `normal`，旧 `meMode:false/true` 映射 `normal/quiet`。`/api/ai action:'composeMode'` 三态循环并持久化/推送；`_applySave` 也接受 `composeMode`。它与 `ai.meMode` 独立：按钮只改手动输入模式，AI 回复/定时播报仍按原 `meMode`。
- `/api/send` 新增可选 `mode`：`normal`/`quiet` 强制普通或小声；`action` 对公开、无附件的普通纯文字自动加 `/me ` 前缀，走 `sendAsBot → _sendNativeCommand` 原生发送并等真实回显，不乐观塞普通气泡；私聊或带图片/链接附件直接拒绝（前端保留输入框内容并 toast）。手动输入的原生命令（`/roll`、已写好的 `/me` 等）保持原行为，不会被重复加前缀；不带 `mode` 的旧 API 调用仍按 `quiet`/`meMode` 兼容。
- `/me` 动作消息在实时聊天和临时记录查看器中，发送者行的标签由「（动作）」改为 `action`（仍为 `span.qt` 小号斜体样式，正文仍取 `content`）。
- 验证：修改后 `node --check src/config.js src/accounts.js src/server.js src/public/app.js src/public/temp-log-viewer.js`；离线临时测试通过：配置默认/旧值兼容、`/api/send` 三模式与私聊/附件拒绝、`/api/ai composeMode` 三态循环与持久化、AIBrain 的普通/小声/原生 `/me` 实际发送分支、`_applySave` 双账号类型保存，以及 VM 前端按钮三态文字/点击请求/发送 payload/私聊拦截。未重启正在运行的客户端，也未修改真实配置。
- **版本发布**：`package.json` / `package-lock.json` 同步 `1.1.4`；发布分支 `update/denpara-1.1.4`、tag `v1.1.4`、Release `Denpara 1.1.4`（latest，非 draft/prerelease）；`main` 保持原始提交未改，旧分支/旧 Release/旧 tags 全部保留。

## 1.1.3（2026-12-22 已发布）

- 全局音效设置新增 **静音敲门声**：配置 →「音效（全局）」新增复选框「静音敲门声（开启后不播放敲门声）」，配置字段 `client.muteKnockSound`（默认 `false`，旧配置缺省自动补 false；总开关 `client.soundEffects` 语义不变）。
- 开启后收到 `knock` 事件仍正常显示消息、写入聊天记录并保留提示音去重逻辑，只是不播放 `knock-mid.wav` / `knock-end.wav` 敲门音效；普通消息气泡音、进出/点歌等其它音效不受影响。`playTalkSound` 提前返回不排敲门节拍、不占去重记录；`playSfx` 对 `knock-*` 播放前再次检查，覆盖敲门多节拍队列已排队后中途打开开关的情况。
- 数据通路：`defaultRootConfig().client.muteKnockSound=false` → `/api/client/config` 接受并保存布尔值 → `AccountRuntime.snapshot().client.muteKnockSound` 下发 → 前端音效（全局）模块即存即生效，`knockSoundMuted()` 判定。`POST /api/client/config` 返回的 `client` 含 `syncListen/soundEffects/muteKnockSound`。
- 测试（临时，已清理）：配置/API 回归 6 组通过（旧配置默认 false、POST 保存/落盘、snapshot 透传、切换总开关不丢新字段、独立关闭、重启持久化）；jsdom 音效播放回归 5 组通过（默认仍播放敲门声、静音后不播放也不排节拍、普通消息 bubble 不受影响、多节拍排队中途开静音剩余节拍不漏响、总开关关闭仍全静音）。
- 临时聊天记录查看器（🗒️）新增**前端直接选择已保存聊天记录预览 + 搜索**（保留本地 JSON/TXT 文件导入）：
  - 新增只读接口 `GET /api/history/log?account=&room=`，返回 `rt.exportRich(roomKey)` 的完整查看器格式记录（无附件下载头）；`exportRich` 额外保留 `toUser` 的 id/name/tripcode/device，导出的 JSON 向后兼容地多带字段，供搜索被操作/私聊对象 TC。
  - 查看器通过 `/api/accounts` + `/api/history/rooms?account=` 汇总账号/房间目录（按账号分组）；初始弹窗与页内工具栏都有房间下拉，显示房间名/条数/最近时间/当前房间。选择账号+房间后调用 `/api/history/log` 加载整房完整记录。
  - 记忆：`localStorage['denpara.tempLogViewer.selection.v1']` 保存 `{accountId,roomKey,byAccount}`；用 **账号 + 房间 ID（roomKey，不依赖房间名）** 找回。关闭重开自动加载上次记忆房间；页内切换更新记忆；记忆损坏/房间消失时回退选择框，不崩溃。只记住选择，不缓存聊天内容到 localStorage。
  - 搜索过滤（纯函数 `normalizeSearchFilters`、`hasActiveSearch`、`entryMatchesFilters`、`filterEntries`）：关键词（消息/发送者名字/ID/TC/私聊目标）、发送者名字、TC（from 与 toUser，忽略大小写与开头 #）、起始/结束日期（本地日，YYYY-MM-DD，可单独或组合）；搜索结果仍是同一时间线样式（日期分隔+加载更早按过滤后条目），空结果显示提示与 `匹配 0 / 总 N 条`；清除条件恢复全量。工具栏 `#tempLogRoomSwitch/#tempLogSearchKeyword/#tempLogSearchSender/#tempLogSearchTc/#tempLogSearchFrom/#tempLogSearchTo/#tempLogSearchClear/#tempLogSearchStatus`。
- 测试（临时，已清理）：查看器后端 4 组（房间索引、完整 viewer 格式含 from name/TC/ts 与 toUser TC、切房间不混数据、未知账号 404）；jsdom 前端 15 组（首次打开读目录分组与默认当前房间、加载并记忆账号+房间ID、关闭重开自动加载、切房间/切账号更新记忆、坏记忆回退、关键词/发送者/TC含目标/日期区间/组合/无结果空提示/清除、搜索纯函数大小写与 TC）。
- 版本 **1.1.3**：branch `update/denpara-1.1.3`、tag `v1.1.3`、Release `Denpara 1.1.3`（latest）；`main` 仍为原始提交，旧 `v1.1.2/v1.1.1/v1.1.0/v1.0.2` 与 `update/denpara-1.1.0`/`1.1.1`/`1.1.2` 全部保留不删。1.1.3 包含此前 1.1.2 的所有历史加载/排序、进出记录、成员即时更新与 macOS 修复。

## 1.1.2（2026-12-22 已发布；同日重新打包替换初版）

- 修复 1.1.1 的两个问题：刚进房间加载历史很慢；新消息/历史消息在时间线中位置错乱。
- 修复初版 1.1.2 进房历史仍缺少 **进出房间动态** 的问题：`_loadRoomHistory` 的 `HISTORY_SKIP_TYPES` 之前仍跳过 `join / leave / timeout / new-host / knock`，而实时消息会记录它们；现在这些可见房间动态与实时记录一样进入 baseline/rewind 历史，并沿用时间排序/合并、ID 去重。
- 原始 `join/leave/timeout/new-host` 的 `message` 可能为空：新增 `HISTORY_FALLBACK_TEXT_TYPES`，不再在上游按空正文丢弃，由 `AIBrain.handleTalk` 按 `from.name` 生成可读文案；英文模板（`{1} logged in.` 等）仍由 `normalizeTalk/localizeEventText` 本地化。`user-profile / room-profile / player / alive / game_default / censor` 仍跳过。
- 自己的原始历史 `join` 仍由每次进房的 `self-join` 标记代表，不重复写入；`ai.handleTalk(...,{recordOnly:true})` 不触发欢迎/AI/音乐/安保/未读角标。
- 同一房间有多次历史进房（多个 `self-join` 标记）时：`_loadRoomHistory` 合并后再次调用 `normalizeChatLogHistoryOrder`，让迟到的旧 join/leave/普通消息继续回溯到真正对应的旧时间段，和普通消息按时间交错，不堆在最后两个标记之间；新实时消息仍在进房标记之后。
- 在线成员状态即时更新：`processTalk` 接受实时 `join/leave/timeout/kick/ban` 后，新增 `_syncRoomUsersFromPresence(room,family,subject)` 立即同步 `room.users`（加入时补成员、离开/踢出等按 id/名字移除）并更新 `room.total`，随即 `pushState()`；面板侧栏在线成员与聊天里的进出提示同刻更新，不再等下一轮约 5s 的 `roomJSON` 轮询（DRRR 520/超时时会更久）。重复事件仍按原 presence 状态去重，不重复推 state。
- 版本仍为 `1.1.2`：分支 `update/denpara-1.1.2`、tag `v1.1.2`、Release `Denpara 1.1.2`。按用户要求，GitHub 上初版 1.1.2 的 Release/tag/分支与本地旧包已删除并由本次修复包替换；旧 `v1.1.1/v1.1.0/v1.0.2` 与旧分支 `update/denpara-1.1.0`、`update/denpara-1.1.1` 全部保留；`main` 保持原样。
- `package.json` / `package-lock.json` 版本 `1.1.2`；旧 `Denpara 1.1.1.zip` 保留作本地历史留档；`Denpara 1.1.2.zip` 已替换成修复后的新包。
- 测试：初版历史提速/排序测试 13 组 + jsdom 前端 6 组；历史进出补回/排序临时运行时测试 5 组通过；新增成员列表即时更新临时运行时测试 6 组通过（实时 leave 立刻移除并推送 state、重复 leave 幂等、实时 join 加入、timeout 移除、kick 按 toUser 移除、缺 id 按名字兜底）；`node --check` 通过。

### 进房历史加载提速与时间线排序修复

- `src/accounts.js _afterEnterRoom`：进房后**立即 `ensureSocket(client.room)`**，不再等下一轮 `roomJSON` 成功（DRRR 偶发 HTTP 520/超时时，之前会拖到十几秒后才连 Socket/加载完整历史）；`pollOnce` 末尾的 `ensureSocket` 保留作兜底（已连接则直接返回）。
- 历史门控 `_beginRoomHistoryGate` 兜底从 4s 缩短为 **2s**；正常网络下 WebSocket 连接/`rewind-done` 尽快完成门控，异常时最多 2s 先显示现有历史。
- `src/public/app.js`：收到 `room` SSE 时**立即加载并显示一次已持久化/基线历史**（`finishRoomHistoryLoad`），不再等 `history-done` 或超时占位（占位兜底 5.5s→4.5s）；`history-done` 到达时如果已提前加载/已有占位，则保留 `pendingTalks` 再完整重拉一次（已过期的旧 `/api/history` 响应由 `histSeq` 丢弃），确保包含 `self-join` 与完整 rewind 历史。
- 新增 `src/accounts.js` 排序/合并纯函数（已导出便于测试）：`isSyntheticChatLogEntry`、`sortChatLogSegments`、`mergeHistoryEntriesIntoChatLogs`、`normalizeChatLogHistoryOrder`。
  - `_loadRoomHistory` 不再把 rewind 旧消息直接追加到末尾；新载入历史条目用 `mergeHistoryEntriesIntoChatLogs` 按 `ts` 合并插入到当前进房 `self-join` 标记之前的普通消息段；多个 rewind 分片陆续到达也保持有序；不跨越 `self-join`/`room-switch` 结构分隔，不影响标记后的新实时消息。
  - `rewind-done` 若历史门控已由 2s 超时兜底完成，迟到的 rewind 在合并且有新条目后**发送 `history` SSE 事件**让面板立刻重拉显示（之前只记日志不刷新，用户看不到迟到历史）；前端 `history` 监听沿用重载并保留 pending 实时消息。
  - `_loadRoomLogs` 加载旧版已乱序 `/data` 聊天记录（内存整理，不改内容）：每段按时间排序；旧版“超时后迟到的历史被追加在 `self-join` 后”的条目（早于本次进房标记 60s 以上）移回标记之前，60s 容差避免误移正常实时消息。
- 测试：临时 `test_history.js` 13 组通过（排序/迟到合并/多分片/多标记/旧日志迁移/立即 socket/门控超时后迟到 rewind）；jsdom `ui_history_test.js` 6 组通过（room 立即显示基线、并发旧请求丢弃、history-done 重拉、迟到 history 刷新、实时消息 pending 不丢不重、无 JS 异常）。

### macOS 适配补全

- 远端 `main` 原有 macOS 适配（4 个 `启动器/*-macOS.command`、`README.md` 的 macOS 说明）；1.1.1 分支基于 main 已继承，但本地 Windows 目录缺少这些文件。1.1.2 本地补齐 `启动客户端-macOS.command`、`启动守护-macOS.command`、`启动客户端-后台-macOS.command`、`停止客户端-后台-macOS.command`；与 main 对齐 `watchdog.js`（用 `path.join(ROOT,'index.js')` 启动）、`首次使用说明.txt`（含 macOS 双击/右键打开说明）、`docs/文件结构.md`（保留 macOS 启动器说明并补充 dev 文档/updater/macOS 使用说明）。
- 保留并上传本地改进版 Windows 启动器（启动客户端/守护 bat 的“面板已在运行不重复启动”检查），新版本同时包含 Windows 与 macOS 启动器。

## 1.1.1（2026-12-22，已被 1.1.2 取代）

- 注：GitHub 上的 `v1.1.1` Release/tag 与 `update/denpara-1.1.1` 分支仍保留作历史版本（用户要求不删除）；后续可更新版本为 `update/denpara-1.1.2`（1.1.2）。以下保留 1.1.1 的功能记录。
- GitHub Release：`Denpara 1.1.1` / tag `v1.1.1`；更新分支 `update/denpara-1.1.1`（基于原始 `main` 提交 `2dabafa` 干净创建）；`main` 保持原样，不创建合并 PR。
- 本地 `package.json` / `package-lock.json` 版本更新为 `1.1.1`；本地 1.1.0 带在线更新功能的客户端可检查到该更高版本分支并完成自更新（更新完读取到 1.1.1）。
- 本地发布包 `Denpara 1.1.1.zip`（脱敏）；Release 附件平台名称 `Denpara.1.1.1.zip`。

### 在线检查更新 / 下载安装 / 敏感信息保留 / 自动重启

- 新增 `src/updater.js`：GitHub 分支版本检查（只接受严格高于当前版本的 SemVer，最高版本胜出；同版本 `update/denpara-1.1.0`、`main` 1.0.0 等忽略）、纯 JS ZIP 安全解压、版本/文件/`node --check` 校验。
- 旧版本敏感信息复制到新版本并逐文件 SHA-256 校验：根 `config*.json`/`.env*`、整个 `data/`（会话、聊天记录、记忆、预设、字体、日志等，排除 `data/updates/`）、`src/personal.js`、`src/public/personal.js`、配置引用的目录内 custom provider 模块。
- 程序文件先备份到 `data/updates/backup-*` 再替换；新版本默认 data 只补缺失；记录写入 `data/updates/last-update.json`（仅版本/分支/提交/哈希/数量，不含密钥）。
- `src/server.js`：新增 `GET /api/update/status`、`POST /api/update/check`、`POST /api/update/install`，成功后由独立辅助进程等旧进程退出/端口释放再原目录重启；失败回滚/旧版本恢复。
- `src/public/app.js` / `style.css`：配置抽屉底部新增「检查更新」模块、检查按钮、下载安装确认、进度/错误提示和重启后自动刷新。
- `index.js`：启动横幅版本改为读取 `package.json`（不再写死 v2.0）。
- 测试：临时目录模拟 GitHub 的单元测试 + jsdom UI 测试 + 真实 `index.js` 自动重启端到端测试通过。详见工作区内部 HANDOFF §20。

### 房主修改房名/简介后即时同步

- `src/drrr.js`：`updateRoom()` 每项成功后立即更新 `this.room` 并回调 `onRoomMetaChanged(patch)`；多项只在项间等待，最后一项后立即返回。
- `src/accounts.js`：`AccountRuntime._applyRoomMetaPatch` / `_roomMetaPatchFromTalk` / `pollOnce` 版本号防旧快照覆盖；`AccountManager.applyRoomMetaChange` 立即同步同一房间的其他本地账号、`pushState()` 与 `accountsChanged()`。
- `processTalk` 识别 `new-description` / `room-profile` 事件并即时应用；正常轮询仍接受外部权威状态。测试 14 组 + 临时游客探针通过。详见 HANDOFF §21。

### 开发文档包

- 新增项目内 `AGENTS.md`（入口指针）与 `docs/dev/`：全局规则、任务路由、11 张功能接口卡、使用方法、测试、发布清单、更新记录、符号索引和刷新工具。
- 工作区同步一份独立文档包，额外含 `LOCAL-WORKSPACE.md`（本机路径/运行中服务/内部发布说明位置），不进入项目。
- 未改运行时行为，仅文档/索引；仓库内文档包随 1.1.1 分支发布（不含工作区本机说明）。

## 1.1.0（2026-12-22 已发布）

- GitHub Release：`Denpara 1.1.0` / tag `v1.1.0`；分支 `update/denpara-1.1.0` commit `b3c52d9`（基于原始 `main` 提交 `2dabafa` 干净创建）；`main` 保持原样。
- 发布附件：`Denpara.1.1.0.zip`（本地发布包 `Denpara 1.1.0.zip`，2,021,085 字节，脱敏，60 文件）；详细发布摘要保存在维护者工作区，不随仓库分发。

### 主要功能

- **DRRR 原生命令与系统消息**：`/roll`、`/me`、`/mc`、`/milkcookies`、`/share`、`/leave`、`/skip`、`/start`、`/stop`、`/next`、`/add`、`/shuffle` 等统一处理；服务器纯文本作为指令反馈、不误重发；无效/不可执行命令不写记录；`/leave` 主动离房后不自动回房；进出/被踢/封禁/解封/`/roll` 等系统行用户名可点击看/复制 Tripcode（新事件保留目标用户信息，旧记录兜底补全）。
- **每账号提示音与全局提示音流**：头像右键独立开关 `accounts[].soundEffects`（默认 true）；全局 `client.soundEffects` 总开关；`GET /api/sound-stream` SSE 推送所有已开启账号的消息/动作/音乐/成员进出并去重（自己发送也响，历史不响）。成员在场状态机按「房间+成员」去重，修复服务器事件与延迟列表差分重复显示进出。
- **同步听 / npbar**：缺时长先探测元数据，已结束不提示/不自动播；空闲或同账号当前房间换新歌直接跟播；正在听别房且新歌未结束才询问切换（按账号+歌记忆选择）；「切换」固定播放选中歌曲不自动回切；npbar 显示当前房间歌名 + 独立「切换播放」按钮；主按钮只暂停/恢复当前音轨。
- **其他既有基线**：多账号 bot/chat、在线/半静默/全静默/下线、AI 多模型多 Provider、人设/触发/预设、主人/客人/白名单/封禁、URL 附件、@ 提及候选、↑ 输入历史、聊天记录按房间保存与导出、AI 预设、同步听音量记忆、主题/字体等（见 `README.md`）。

## 1.0.0 / 1.0.2（历史基线）

- `1.0.0` 为仓库初始导入版本（`main` 保持的原版基线，`package.json` 版本 1.0.0）。
- `1.0.2` 为 Android APK Release（2026-12-21），仓库不收录 APK，附件在 GitHub Releases；手机版不保活。
- 旧 `drrr客户端` 与 `drrr-bot` 为早期/个人版来源，后续正式版功能均以本地正式版目录为准（目录已按版本改名，当前为 `Denpara-1.1.2`）；详细历史见工作区 HANDOFF 文档。
