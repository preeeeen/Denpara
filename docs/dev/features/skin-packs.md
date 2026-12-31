# 功能卡：皮肤包（`src/skins.js`、`src/skins/`、`data/skins/`）

## 职责边界
- **皮肤包**是独立文件夹/zip：`skin.json`（清单）+ `skin.css`（样式入口）+ 可选素材；不写进 `src/public`，也不需要改 `index.html` 或 `app.js`。
- **内置皮肤包**：`src/skins/<文件夹>/`（随版本分发；当前 5 套：island、dither、naive、y2k、va11）。删除/新增一个内置包只需增删整个文件夹。
- **用户皮肤包**：`<dataDir>/skins/`（即 `data/skins/`；服务启动时 `SkinStore.ensureUserDir()` 创建，首次创建写入 `README.txt` 说明格式）。放入文件夹或 `.zip`，无需重启；打开外观弹层会重新扫描。
- **基础配色主题**不是皮肤包：`app.js` 的 `CORE_THEMES`（aurora/ocean/forest/sunset/amber/dawn，样式在 `src/public/style.css`）。皮肤包 id 不能复用这些 id。
- 皮肤包只提供 CSS 与静态素材，**不执行任何皮肤脚本**。

## 清单格式（`skin.json`，UTF-8）
| 字段 | 必填 | 规则 |
|---|---|---|
| `id` | 是 | 1–40 位 `[a-z0-9][a-z0-9_-]*`；不能与已有皮肤包或基础配色主题 id 重复 |
| `name` | 是 | 非空，≤60 字符 |
| `desc` | 否 | ≤160 字符，主题卡片说明 |
| `colors` | 否 | 恰好 3 个 `#RGB` / `#RRGGBB`；缺省 `#8b8b8b/#b5b5b5/#e0e0e0` |
| `bg` | 否 | `#RGB` / `#RRGGBB`；缺省 `#0d0b12` |
| `css` | 是 | 包内相对路径，必须以 `.css` 结尾；实际文件须存在且 ≤8MB |
| `order` | 否 | 有限数字（默认 1000；内置包为 1–5，按升序显示） |
| `author` / `version` | 否 | 字符串，≤80 / ≤40 字符 |

- CSS 中素材使用**相对本包**的路径（例如内置 VA-11 的主题图像 `skin-va11/icon-music.svg`、动物岛的 `fonts/nunito-latin-400-normal.woff2`）；不要使用 `/public/...` 或绝对路径。
- 规则应以 `:root[data-theme="<id>"]` 限定作用域；未选中时零命中。`@font-face` / `@keyframes` 例外。
- 清单、id 或 css 无效的包会被跳过，并在 `/api/skins` 的 `errors` 与外观弹层提示中显示原因。

## 扫描与缓存（`SkinStore`，`src/skins.js`）
- `scan()`：每次调用重新扫描 `builtinDir`（`src/skins/`）和 `userDir`（`data/skins/`），读清单/校验 css；返回 `{skins, errors}`。成功结果缓存在 `this._packs`，供资源解析使用；再次调用会刷新。
- 目录项：忽略以 `.` 开头的目录/文件；用户目录下非 `.zip` 的单文件忽略。
- zip：`data/skins/<name>.zip` 通过 `updater.js` 的 `extractZipBuffer`（已做路径穿越/符号链接/体积上限检查）解压到 `data/skins/.unpacked/zip-<hash>/`；`<hash>` 由 zip 名、大小、mtime 生成，zip 更新后旧缓存清理并重新解压。解压根目录或唯一嵌套文件夹含 `skin.json` 即可（`findPackRoot` 最多向下 2 层；`__MACOSX`/隐藏目录忽略）。zip 自身 >64MB 跳过。
- 排序：`order` 升序；同 `order` 内置包先于用户包，再按 id。**id 重复（含用户包与内置包同名）时先到者保留，后来的跳过并记 error**；用户不能用同名包覆盖内置包。
- 资源解析 `resolveAsset(id, relPath)`：真实路径必须在包根目录内（`fs.realpathSync` 规则）；仅白名单扩展名（css/svg/png/jpg/jpeg/gif/webp/avif/ico/woff/woff2/ttf/otf）可提供；`.json`/`.html`/`.js` 等一律 404。未命中时 `scan()` 一次后再试（支持运行中新增包）。
- 测试/部署可注入 `opts.builtinDir`、`opts.userDir`；不写真实配置/数据。

## 后端契约（`src/server.js`、`src/lanshare.js`）
- 构造：`this.skins = new SkinStore({ builtinDir: path.join(__dirname, 'skins'), userDir: path.join(dataDir, 'skins') })`；启动时尝试 `ensureUserDir()`，失败不阻塞启动。
- `GET /api/skins`：`SkinStore.clientView()` → `{ ok:true, skins:[{id,name,desc,colors,bg,cssUrl,source,version,author,order}], errors:[中文原因...], folder:'data/skins' }`。不返回服务器目录路径；`cssUrl` 形如 `/skins/<id>/<css 相对路径>?v=<mtime>`（用于资源缓存刷新）。
- `GET /`、`/index.html`、`/public/index.html`：`_serveIndex(res)` 读取 `src/public/index.html`，把 `<!--DENPARA_SKIN_STYLES-->` 替换为所有已发现皮肤包的 `<link rel="stylesheet" data-skin-style="<id>" href="...">`；找不到占位符则在 `</head>` 前插入。每次请求都扫描，所以新包在下一次加载页面时生效。
- `GET /skins/<id>/<包内相对路径>`：`_serveSkinAsset(res,url)` 解码 id/相对路径后调用 `resolveAsset`；成功返回对应 MIME、`Content-Length`、`Cache-Control: no-store`、`X-Content-Type-Options: nosniff`、`Content-Security-Policy: default-src 'none'`。失败 400（解码）/404。仅 GET；POST 走 404。
- `src/lanshare.js` 的 `DEFAULT_ALLOW.GET` 已加入 `^/api/skins$` 与 `^/skins/`，手机分享视图能看到可用皮肤包与资源；未开放任何皮肤写接口。
- 静态 `/public/*` 仍由 `_static` 提供；旧 `src/public/skin-*.css` 与 `src/public/fonts/` 已迁走，不应再引用。

## 前端（`src/public/app.js`、`index.html`）
- `CORE_THEMES` 只保留 6 套基础配色；`S.skins` 保存动态皮肤列表，`S.skinErrors` 保存无效包原因，`S.skinsLoading` 防止并发刷新。
- 主题解析/选择：`allThemes()` = `CORE_THEMES` + `S.skins`；`themeById(id)`、`savedThemeId()`、`applyTheme(id,persist)`、`syncThemePicker()`、`renderThemePicker()`。主题卡片只负责显示与点击，`renderThemePicker` 不再直接改当前主题。
- 刷新：`refreshSkins()` GET `/api/skins`（启动 `bindAppearance()` 与每次打开 `#appearanceMask` 各调用一次）。成功后更新 `S.skins`/`S.skinErrors`、`ensureSkinStylesheets()`（缺失则插入/更新/移除 `link[data-skin-style]`，新链接插在 `watch-together.css` 之前），当前 `data-theme` 不在主题列表时回退 `savedThemeId()` 并写回，然后重绘主题卡片与提示。
- 防闪烁：`index.html` 内联脚本只读 `localStorage['drrr-panel-theme']` 写 `data-theme`（缺省 `aurora`），不再硬编码 id 白名单；所有皮肤包 CSS 由服务端注入首屏，自定义皮肤首帧即可生效。刷新失败时保留当前列表与主题，不清空。
- 提示：`#skinPackHint` 固定说明 `data/skins` 位置；存在无效包时显示数量与第一条原因，完整列表放在 `title`。
- 测试点：`node --check src/skins.js src/server.js src/public/app.js`；临时假数据启动 `PanelServer`，核对 `/api/skins`、首页注入、`/skins/<id>/*` 的 CSS/字体/SVG、目录穿越与 `.json` 拒绝、运行中增删包、zip 更新重解压；前端逻辑已用临时假 DOM VM 核对（核心+皮肤卡片合并、当前主题保留、删除后回退、无效包提示、样式链接增删）；未使用真实 `config.json`/`data/`，项目本身无构建/无 jsdom 依赖。

## 坑与维护
- 不要把皮肤包 id 再写回 `CORE_THEMES` 或 `index.html`；新增基础配色主题才改 `CORE_THEMES` 和 `style.css`。
- 皮肤 CSS 以 `:root[data-theme="<id>"]` 限定后权重高于基础样式，给 `.composer textarea` 等输入控件写 `font-size` 会压过 `style.css` 末尾移动端 ≥16px 规则；皮肤须在自己的 `@media (max-width: 760px), (max-width: 960px) and (pointer: coarse)` 中补回 `font-size: clamp(16px, calc(var(--ui-font-size) + .5px + var(--ui-font-boost)), 20px)`，否则 iOS Safari 聚焦弹出软键盘时会自动放大整页（VA-11 已补，其他皮肤未重写字号的无需处理）。
- CSS 内素材必须相对包根；移动包后旧绝对 `/public/...` 引用会 404。
- `data/skins/` 随 `data/` 全量被在线更新复制（`updater.copySensitiveInfo`），无需另加迁移规则；`.unpacked/` 缓存也在 `data/` 内。
- `src/skins/` 随源码发布/更新（`denpara-release.mjs` 的 `PACKAGED_DIRS` 含 `src`）。
- 不要把 `skin.json` 当资源对外开放（扩展名白名单已拒绝）；也不要放宽 CSP/扩展名白名单。

## 前端主题/皮肤 UI（原 frontend-panel 迁入）

- VA-11 视觉层（只改 `src/skins/va11/skin.css` 与素材，不改 DOM id/JS）：`src/skins/va11/skin.json` + `skin.css` + `skin-va11/` 素材。注意 VA-11 皮肤把 `.talk.system` / `.talk.date-sep` / `.talk.room-sep` / `.talk.self-join` / `.talk.history-loading` 的 `--va-side` 固定为 `0px`，这些居中行不随右侧房间栏开合平移；普通消息、顶栏、同步听栏、输入区与 `#btnChatNew` 仍保留 `main.side-open` 的房间栏避让。
- VA-11 2026-12-31 的稳定性约束：≤520px 时 `.composer-input-wrap` 独占第一行，图片/链接在左、发送在右（触控高度 44px）；≤760px 顶栏标语隐藏，761–1179px 仍显示并由 `header > .spacer::before` 在剩余空间里靠右，与右侧操作区总间距保持 18px（header 的 10px gap + `.spacer` 的 `padding-right:8px`），悬停发光由 `header:has(.top-actions:hover)` 驱动，不要再退回 `.top-actions::before` 的绝对定位或恢复 1179px 隐藏规则。`.acct .avatar.has-native-avatar` 的 `background ... contain` 是 `app.js` 内联值，现已由 `style.css` 对所有皮肤统一 `border-width:0 !important` + `background-size:114% 114% !important` 裁掉 SVG 自带的浅边；外圈状态环保留，皮肤不要重复覆盖。时间戳和 `.dev.tc` 使用 12px `--va-cn` 像素 UI 字体，`--muted` 已提亮，不要改回 12px 以下的 Silver 细体。
- VA-11“吧台终端”版（2026-12-31）：账号栏 `.acct .av-ring` 改为方角像素杯垫框（右上/左下切角），状态只用内描边 + 右缘 7px LED，选中账号用左侧 3px 竖条；`.acct .avatar` 统一无边框、2px 小圆角。对话窗 `.talk .bubble` 为硬边对切角、`max-width:min(100%,760px)`、`clip-path` 多边形、无 border，普通/自己/私聊分别用琥珀/粉/青内描边，`.talk .who .nm::before` 为 4px 像素方格。消息头像 `.talk .msg-av` 同步为同款对切角像素牌、无阴影，自己发言 2px 粉边；原生消息头像由公共 `style.css` 统一裁 118%（因多数皮肤在该头像上还有 2px 外框），普通消息头像 1px 细边。日期/系统/换房/加入房间统一为 4px 切角低矮终端条，系统行增加琥珀色 4px 像素点并移除 `backdrop-filter`，历史加载转圈改 2px 方角。≤520px 不要再给气泡/消息头像补回圆角或额外 padding；VA-11 的账号头像框选择器带 `#app #acctRail` 是有意覆盖 `style.css` 手机断点的高权重圆角，不可删。所有皮肤共用的原生头像铺满规则在 `style.css`（见 `frontend-panel.md`）：账号栏 `border-width:0 !important`、`background-size:114% 114% !important`，消息头像 `background-size:118% 118% !important`，皮肤不要重复覆盖。在线账号框统一用低饱和鼠尾草绿内描边 `rgba(148,186,157,.52)` + LED `#9cc3a4`（避免高饱和青绿与橙粉头像冲突）；`#npTime` 用 13px Fusion Pixel + 低调方角小底框，移动端断点不要再压回 10px。
- 外观/主题/字体：`CORE_THEMES`（6 套基础配色：aurora/ocean/forest/sunset/amber/dawn；样式在 `style.css`）、`S.skins`/`S.skinErrors`/`S.skinsLoading`、`allThemes`/`themeById`/`savedThemeId`/`applyTheme`/`syncThemePicker`/`renderThemePicker`、`renderSkinPackHint`、`ensureSkinStylesheets`、`refreshSkins`（GET `/api/skins`；启动和打开 `#appearanceMask` 时刷新，动态插入/更新/移除 `link[data-skin-style]`，当前主题失效时回退并写回默认）、`bindAppearance`、`loadImportedFonts`（`data/fonts/index.json` + IndexedDB `drrr-ai-fonts` 旧迁移）、`SYSTEM_FONTS`/`DEFAULT_FONT`；localStorage 键见常量 `*_KEY`。皮肤包完整契约见 [`skin-packs.md`](skin-packs.md)。
