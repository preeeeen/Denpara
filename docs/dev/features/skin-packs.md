# 功能卡：皮肤包（`src/skins.js`、`src/skins/`、`data/skins/`）

## 职责边界
- **皮肤包**是独立文件夹/zip：`skin.json`（清单）+ `skin.css`（样式入口）+ 可选素材；不写进 `src/public`，也不需要改 `index.html` 或 `app.js`。
- **内置皮肤包**：`src/skins/<文件夹>/`（随版本分发；当前 6 套：island、dither、naive、y2k、va11、riso）。删除/新增一个内置包只需增删整个文件夹。
- **用户皮肤包**：`<dataDir>/skins/`（即 `data/skins/`；服务启动时 `SkinStore.ensureUserDir()` 创建，首次创建写入 `README.txt` 说明格式）。放入文件夹或 `.zip`，无需重启；打开外观弹层会重新扫描。
- **基础配色主题**不是皮肤包：`app.js` 的 `CORE_THEMES`（aurora/ocean/forest/sunset/amber/dawn，样式在 `src/public/style.css`）。皮肤包 id 不能复用这些 id。
- 皮肤包只提供 CSS 与静态素材，**不执行任何皮肤脚本**。内置 VA-11 的聊天区悬浮拉条属于面板核心交互（`app.js` 的 `bindChatScrollRail()` + `style.css` + VA-11 `skin.css`），不是从皮肤包加载脚本；用户皮肤包仍不能注入 JS。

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
- **手机窄屏输入区（2027-01-01）**：基础 `style.css` 在 `@media (max-width:520px)` 将 `.composer-input-wrap` 设为 `flex:1 0 100%; width:100%`、`#btnSend { margin-left:auto }`，并把 `#btnImage.media-toggle` / `#btnMedia.media-toggle` 统一为 44×44（保留触控高度）。六套内置皮肤在各自 `skin.css` 的 `≤520px` 中只覆盖这两颗键的颜色/边框/投影/悬停，不再改布局；Riso 在自己的 `skin.css` 内重复这组输入区两行规则，以便分享 ZIP 在没有新版基础样式的旧客户端也能生效。新增皮肤若用高权重改回 `.composer-input-wrap` 的 flex 或把两键缩到 44px 以下，必须自行在 `≤520px` 回填；521px 起保持原单行输入区。
- 不要把 `skin.json` 当资源对外开放（扩展名白名单已拒绝）；也不要放宽 CSP/扩展名白名单。

## Riso（孔版套色，order 6）维护要点（2027-01-01 实装）

- **文件与资源**：`src/skins/riso/skin.json`、`skin.css`、`skin-riso/`。`skin-riso/ic-*.svg` 是原创线条图标，经 CSS `mask` 引用；`skin-riso/deco-circles.svg` 是 216×216 叠印双圆，经 `#chatPane::after` 的 `background` 引用。蓝圆与紫色叠印圆已从 `cx=150` 左移到 `cx=147`（`r=68`，右缘 `x=215`，画布 216）；不要单独把蓝圆移回 150，否则 `cx+r=218` 会再次被 SVG 画布裁掉 2px。没有字体、位图或外链请求。
- **聊天区装饰结构**：`#chatPane` 设为 `position:relative`；`#chatPane::before` 是 24px 黑色走马条（桌面显示，是真实占位，会压缩消息区高度；≤760px 隐藏）；`#chatPane::after` 固定为 `right:32px; top:70px; width:216px; height:216px; z-index:0; pointer-events:none`，是纯装饰，**不加 transform / transition / animation**。桌面房间栏是 256px 覆盖抽屉（窄桌面 248px），不重排聊天区，恰好完整覆盖右缘 32–248px 的圆组；因此 `aside#side` 必须保持**完全不透明**（当前为纸色 `#EBE3D3` 且无 `backdrop-filter`），滑入时整块盖住。若有人要给侧栏恢复毛玻璃/半透明，必须先隐藏 `#chatPane::after`，否则圆会透出或在抽屉左缘露出残片。≤1119px 隐藏圆；≤760px 同时隐藏走马条与圆；手机的圆组在窄屏已不再绘制。
- **消息与头像**：普通消息白纸 + 蓝版 `4px 4px 0` 硬投影；自己蓝墨满版 + 粉版；私聊粉纸 + 左侧 22px 粉票根（竖排“私”）+ 虚线撕口 + 蓝版投影；轻声与 `/me` **只改气泡**（网点虚线 + 淡蓝错位影 `3px 3px 0 rgba(11,120,189,.32)`，自己轻声改为淡粉影 `3px 3px 0 rgba(255,79,163,.34)`，不加左侧竖条或虚线变体之外的装饰），保留墨灰点阵、4px 点距、虚线、字号与无角标；消息头像与普通消息完全相同（38×38 方章、2px 墨框、蓝版投影；自己/私聊仅投影换粉）；系统行蓝左条入场券；日期墨底反白 + 两侧圆孔 + 粉版投影。账号栏 bot 方章 / chat 圆章，在线/半静默/全静默/离线四种外圈、左上类型角标（bot 显示 B，chat 隐藏原 emoji）与右下未读粉章；**选中态只保留居中的粉色 outline（`outline-offset:2px`）**：`.acct.active .av-ring` 必须 `transform:none; box-shadow:none`，并隐藏 `.acct.active .type-badge`（否则 B 角标的粉色错位投影会与选中环连在一起、右下墨影会把框视觉拉偏；账号类型仍由方章/圆章区分）。`.acct.just-selected` 的 Q 弹动画与 `.acct.active .avatar-text` 缩放关闭；`.acct` 46×46、`.av-ring` 44×44 保持居中，`hover` 只作用于 `:not(.active)`。
- **动效约束**：时长 token `--riso-hover:120ms`、`--riso-press:80ms`、`--riso-ease:cubic-bezier(.2,.8,.25,1)`；仅 hover/active 位移 1–2px，菜单项与页签禁止位移；只有 `#talks .talk:last-child` 使用 `riso-stamp`（140ms `steps(3)`）入场，追加消息才会重播，加载更早消息不会；`prefers-reduced-motion: reduce` 时所有动画/过渡压到 `.001ms` 并关闭主要位移。按钮/卡片阴影用硬投影，不要引入 blur/glow；主题切换不允许全页颜色过渡（Riso 下 `body` 的过渡已禁用）。
- **图标与 emoji 隐藏**：`#btnMusic/#btnLounge/#btnConfig` 的 `.tb-ico`、`#btnAddAcct/#btnWatch/#btnTempLog/#btnAppearance`、`#btnImage/#btnMedia`、`#npRoomLock .np-lock-ico` 用 `font-size:0 !important` 隐藏原 emoji，再由 `::before` + `--riso-ico` + CSS mask 绘制 SVG。三组 mask 图标（左下栏 `#btnAddAcct/#btnWatch/#btnTempLog/#btnAppearance`、顶栏 `.tb-ico`、输入区 `#btnImage/#btnMedia`）的 `::before` **必须用 `position:absolute; inset:0; margin:auto` 居中**：原 emoji 文本虽 `font-size:0`，仍作为 Grid 文本项占一行，若让 `::before` 留作静态 Grid 项会被挤到上半格（40px 栏按钮分成 `27px + 9px`、36px 输入按钮分成 `24.5px + 7.5px`、22px 顶栏小框分成 `16.5px + 3.5px`）；`.tb-ico` 同时需 `position:relative`。`.acct.type-bot .type-badge::after` 生成 “B”。`#btnTempLog` 是 `temp-log-viewer.js` 运行时插入到 `.rail-bottom`（`#btnAppearance` 之前）的按钮，不能漏掉它的 `ic-notes.svg` 映射；四个底部按钮共用纸签底、墨框与蓝版投影，仅用图标和交替的粉/蓝右上角标区分。这些 SVG 必须经 HTTP 的 `/skins/riso/skin-riso/*` 提供（`SkinStore.resolveAsset` 白名单已含 svg）；用 `file://` 打开的测试页可能加载不出 mask，不代表皮肤或客户端有问题。
- **移动端必须保留**：`@media (max-width:760px), (max-width:960px) and (pointer: coarse)` 里的 Riso 回填块。皮肤有前缀的选择器权重高于基础样式，所以 `.composer textarea` 的 16px 聚焦防缩放字号、以及 `#btnMeMode` / `#btnImage` / `#btnMedia` / `#btnSend` 的 44px 触控、账号栏窄屏头像、抽屉关闭时 `visibility` 的 0s 延迟都必须由该块重新声明，不能删。圆与走马条同样在该块隐藏。≤520px 另有 Riso 自己的手机输入区两行规则：`.composer-input-wrap` 独占第一行，`#btnSend.primary { margin-left:auto }`，`#btnImage/#btnMedia` 均 44×44、1.5px 墨框、`box-shadow:none`/`transform:none`，`media-toggle::before` 为 17px；这组规则也在 Riso 自身 CSS 内，不能删，否则分享 ZIP 在旧版基础样式下会退回单行。
- **验证记录（2026-12-31 ~ 2027-01-01）**：用真实 `SkinStore`（临时 userDir）扫描：`riso` order 6、0 errors，`skin-riso/*.svg` 返回 `image/svg+xml`，`skin.json`/越界路径不可取。用真实 `index.html` 骨架 + `style.css` + `skin.css` 的静态夹具（不运行 app.js、不连 DRRR；夹具手动注入 `#btnTempLog` 以模拟 temp-log-viewer.js），无头 Edge CDP 在 1440×900 与 390×844 两档验证：页面无横/纵向溢出；390 宽 `.composer textarea` 计算字号 16px；桌面切 `main.side-open` 时圆组被不透明侧栏完整遮住、无露出；四个栏按钮（含 `#btnTempLog`）统一底/投影且图标可见；选中账号 `.av-ring` 在 46×46 按钮内为 `[1,1,44,44]` 居中，`transform:none`、`box-shadow:none`、无 `::before` 侧条，`.type-badge` 为 `display:none`（局部放大对照过：隐藏角标 + 取消偏移投影后粉色环四周等距，不再被 B 角标和墨影拉偏）；所有 `.talk .msg-av`（含轻声）为 38×38、2px 实线框、无滤镜/降透明；外观弹窗 12 张主题卡含 Riso 选中态；配置抽屉的输入框/复选/卡片/按钮正常；顶栏/账号栏/输入区/同步听图标经 HTTP 加载正常。**轻声方案 A 复验（2027-01-01）**：在同一临时夹具追加 `.self.quiet`、`.me`、`.self.me` 样例，在 1440×900 与 390×844 读取计算样式：他人轻声与 `/me` 的 `box-shadow` 为 `rgba(11,120,189,.32) 3px 3px 0`，自己轻声与自己的 `/me` 为 `rgba(255,79,163,.34) 3px 3px 0`；背景图仍为 `rgba(28,27,25,.16)` 墨灰点阵，自己保持 `rgba(255,253,247,.25)` 纸白点阵，`background-size` 为 `4px 4px`；普通气泡仍为 `rgb(11,120,189) 4px 4px 0`；两档均无页面溢出，手机 `.composer textarea` 为 16px。三张预览已按方案 A 重拍，并在图标居中修正后同步更新：`previews/denpara-riso-pc.png`（侧栏打开）、`denpara-riso-mobile.png`、`denpara-riso-circles-pc.png`（侧栏关闭看叠印圆）。**图标居中复验（2027-01-01）**：在 1440×900 与 390×844 的临时夹具上，九枚 mask 图标的伪元素已改为绝对定位居中：桌面栏按钮 36px 内框四边留白各 9px（图标 18px）、顶栏 20px 内框各 3.5px（图标 13px）、输入按钮 32px 内框各 7.5px（图标 17px）；手机栏与输入按钮为 40px 内框各 10.5px（图标 19px）、顶栏不变。两档均无横/纵向溢出，手机输入框仍为 16px。截图像素核对（栏按钮临时隐藏右上角标以排除角标干扰）：九枚图标的墨迹包围盒中心相对按钮中心误差 ≤1px。**蓝圆裁切复验（2027-01-01）**：`deco-circles.svg` 全部 `r=68` 大圆几何边界均在 `0–216`（粉圆 `18–154 × 64–200`、蓝圆与紫色叠印圆 `79–215 × 16–152`）；1440×900@2x 临时页重拍放大确认蓝圆右缘为完整圆弧，无垂直裁切边。**手机输入区复验（2027-01-01）**：Riso 在 360/390/520px 三档均为两行且无横向溢出，输入框宽 285/315/445px、文字可用宽 225/255/385px，图床/URL 均 44×44、`box-shadow:none`、`transform:none`；521px 恢复单行（输入框 276px、文字可用 216px、原投影恢复），390px 输入框文字可用宽由 85px 提升到 255px。

- **用户名在 Riso 下的对比度（2027-01-01）**：Riso 聊天纸底 `#f2ecdf`、侧栏底 `#ebe3d3` 为浅色，而 `.talk .who .nm` 与 `.userrow .uname` 使用 `app.js` 内联 `style.color` 的用户颜色；不要用固定 CSS 覆盖用户色。`themeUserNameColor(color, 'chat'|'member')` 只在 `data-theme="riso"` 时调用 `risoReadableNameColor(color, bg, 4.5)`：按 WCAG 相对亮度与对应底色比较，达标原样保留；未达标在 HSL 中保持色相/饱和度、仅降低明度，并对四舍五入后的 hex 复验，目标 ≥4.5:1；颜色解析失败、无颜色或非 Riso 时返回原值。`renderTalkNode`、`recolorChatNames`（含 `colorForUser` 结果）与 `renderMembers` 的 `.uname` 都走该入口；成员名用 `dataset.rawNameColor` 保留原色，`recolorMemberNames()` 供主题切换即时重算（`applyTheme` 调用）；切回深色主题必须还原原始颜色。头像背景、消息正文、系统行与用户卡片不跟随修改；新增放在 Riso 浅底上的用户名位置也应调用 `themeUserNameColor` 并保留原色用于还原。

## 前端主题/皮肤 UI（原 frontend-panel 迁入）

- VA-11 视觉层（只改 `src/skins/va11/skin.css` 与素材，不改 DOM id/JS）：`src/skins/va11/skin.json` + `skin.css` + `skin-va11/` 素材。注意 VA-11 皮肤把 `.talk.system` / `.talk.date-sep` / `.talk.room-sep` / `.talk.self-join` / `.talk.history-loading` 的 `--va-side` 固定为 `0px`，这些居中行不随右侧房间栏开合平移；普通消息、顶栏、同步听栏、输入区与 `#btnChatNew` 仍保留 `main.side-open` 的房间栏避让。
- VA-11 2026-12-31 的稳定性约束：≤520px 时 `.composer-input-wrap` 独占第一行，图片/链接在左、发送在右（触控高度 44px）；≤760px 顶栏标语隐藏，761–1179px 仍显示并由 `header > .spacer::before` 在剩余空间里靠右，与右侧操作区总间距保持 18px（header 的 10px gap + `.spacer` 的 `padding-right:8px`），悬停发光由 `header:has(.top-actions:hover)` 驱动，不要再退回 `.top-actions::before` 的绝对定位或恢复 1179px 隐藏规则。`.acct .avatar.has-native-avatar` 的 `background ... contain` 是 `app.js` 内联值，现已由 `style.css` 对所有皮肤统一 `border-width:0 !important` + `background-size:114% 114% !important` 裁掉 SVG 自带的浅边；外圈状态环保留，皮肤不要重复覆盖。时间戳和 `.dev.tc` 使用 12px `--va-cn` 像素 UI 字体，`--muted` 已提亮，不要改回 12px 以下的 Silver 细体。
- VA-11“吧台终端”版（2026-12-31）：账号栏 `.acct .av-ring` 改为方角像素杯垫框（右上/左下切角），状态只用内描边（不再显示右缘 LED），选中账号用左侧 3px 竖条；`.acct .avatar` 统一无边框、2px 小圆角。对话窗 `.talk .bubble` 为硬边对切角、`max-width:min(100%,760px)`、`clip-path` 多边形、无 border，普通/自己/私聊分别用琥珀/粉/青内描边，`.talk .who .nm::before` 为 4px 像素方格。消息头像 `.talk .msg-av` 同步为同款对切角像素牌、无阴影，自己发言 2px 粉边；原生消息头像由公共 `style.css` 统一裁 118%（因多数皮肤在该头像上还有 2px 外框），普通消息头像 1px 细边。日期/系统/换房/加入房间统一为 4px 切角低矮终端条，系统行增加琥珀色 4px 像素点并移除 `backdrop-filter`，历史加载转圈改 2px 方角。≤520px 不要再给气泡/消息头像补回圆角或额外 padding；VA-11 的账号头像框选择器带 `#app #acctRail` 是有意覆盖 `style.css` 手机断点的高权重圆角，不可删。所有皮肤共用的原生头像铺满规则在 `style.css`（见 `frontend-panel.md`）：账号栏 `border-width:0 !important`、`background-size:114% 114% !important`，消息头像 `background-size:118% 118% !important`，皮肤不要重复覆盖。在线账号框统一用低饱和鼠尾草绿内描边 `rgba(148,186,157,.52)`（避免高饱和青绿与橙粉头像冲突，不另加 LED 标记）；`#npTime` 用 13px Fusion Pixel + 低调方角小底框，移动端断点不要再压回 10px。
- VA-11 聊天区悬浮拉条（2027-01-01）：`bindChatScrollRail()`（`app.js`，`init` 调用）在 `#talksWrap` 内创建 `#chatScrollRail.chat-scroll-rail[role="scrollbar"]` 与 `.chat-scroll-rail-thumb`，成功后才给 `#app` 加 `.chat-rail-ready`。只有 VA-11、桌面精细指针且宽度 >760px 时，`skin.css` 才以 `.chat-rail-ready` 为门控隐藏 `#talks` 原生滚动条并显示悬浮拉条；其它主题、≤760px、粗指针或 JS 未就绪时必须回退原生条。滚轮/键盘/轨道点击显示 `.is-visible`，1.4s 无操作淡出；指针悬停、拖动和键盘焦点期间保持。`#talks` 的既有滚动、贴底、加载更早与按账号位置记忆逻辑不变，拉条只读取/设置 `scrollTop`。位置固定为 `right:calc(var(--va-side,0px)+2px)`、宽 14px；`#sideEdge` 只在 `.chat-rail-ready` 下右移 20px 并补右边框/圆角，不能去掉门控或缩窄桌面媒体条件。验证见 `CHANGELOG` 当前节。
- 外观/主题/字体：`CORE_THEMES`（6 套基础配色：aurora/ocean/forest/sunset/amber/dawn；样式在 `style.css`）、`S.skins`/`S.skinErrors`/`S.skinsLoading`、`allThemes`/`themeById`/`savedThemeId`/`applyTheme`/`syncThemePicker`/`renderThemePicker`、`renderSkinPackHint`、`ensureSkinStylesheets`、`refreshSkins`（GET `/api/skins`；启动和打开 `#appearanceMask` 时刷新，动态插入/更新/移除 `link[data-skin-style]`，当前主题失效时回退并写回默认）、`bindAppearance`、`loadImportedFonts`（`data/fonts/index.json` + IndexedDB `drrr-ai-fonts` 旧迁移）、`SYSTEM_FONTS`/`DEFAULT_FONT`；localStorage 键见常量 `*_KEY`。皮肤包完整契约见 [`skin-packs.md`](skin-packs.md)。
