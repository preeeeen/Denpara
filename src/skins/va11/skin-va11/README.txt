VA-11 HALL-A / Night Shift skin assets
=======================================

背景（主题专用，原创）
- glitch-city.svg        1920x520 原创 Glitch City 天际线矢量图（暗色楼群、霓虹窗、
                         屋顶灯带、天线与飞行灯轨）；由本项目脚本生成后取舍。
                         三条竖向霓虹侧灯带（青/琥珀/粉，2×68）贴在各自楼体的
                         可见右边界，不飘在楼面中部；发光底与白色高光同步对齐。
                         2026-12-26 追加赛博朋克城市要素：左下方高架磁浮轨道与三节
                         霓虹列车（含桥墩/支架）、楼体竖向霓虹招贴（小灯牌）、
                         楼宇间玻璃连廊、屋顶天线/信标/设备箱、三束探照灯（中间琥珀色朝右上方）、
                         浮空广告飞艇与更多飞行灯轨；原楼群与三条侧灯带位置未动。
                         同日按反馈移除新增的大显示屏、空中全息菱形与天际线缆。
- rain.svg               520x760 原创雨幕平铺图：远近两层、长短/明暗/粗细不一的
                         雨丝，整体向左下微斜，冷白/浅蓝为主、少量粉/青，密度比
                         首版更克制；省略雨点，代替旧版两条规则斜线。
- 背景不依赖照片/AI 图：body 用 CSS 渐变铺出紫黑夜空与暖光；body::before 叠加
  rain.svg 与 glitch-city.svg；body::after 叠加暗角与扫描线；
  :root[data-theme="va11"]::before 用一层固定灯牌画右上的完整 VA-11 HALL-A
  标题：形状取自 Sukeban 官方 press kit 高清标题图的透明剪影，按原字形、原
  间距描成单色矢量 logo-neon.svg（viewBox 1991×479，偏白柔粉 #ff9fb4 实心），
  不再拆字、拉间距或做双层描边，也不是用系统字体替换。灯牌固定原位、10s
  opacity 呼吸：暗 .34 → 半亮 .46 用 6.4s 慢慢升，半亮 .46 → 满亮 .58 只用
  0.8s，再用 2.8s 回落（整体比旧版 .58↔.70 更透明、峰值也更低）；发光为收紧
  后的 4 层柔粉白（rgb 255,159,180）drop-shadow；打开房间侧栏时照常呼吸、
  由侧栏自然遮住；手机端 (≤760px) 与 prefers-reduced-motion 不显示/停用
  灯牌动画。
- 旧的 bar-night.png / bar-night-mobile.png / bar-night*.jpg 均已删除。
- 通用按钮 hover 上浮、active 下压、图标微转；主按钮用按钮内暖白柔光（::after）
  加小范围外圈亮霓虹（::before）做同一 6.4s 透明度呼吸（颜色同步、外圈小而亮、
  不改变按钮本体亮度，hover 也不中断）；disabled 与
  prefers-reduced-motion 下停用。相关规则都在 skin.css。
- 小装饰与动效：顶栏音乐按钮左侧单行像素字体标语「Time to mix drinks and
  change lives.」（Silver VA11 / Fusion Pixel VA11 像素字体、正常字重非斜体、
  clamp(16px, 1.5vw, 22px)，无描边；默认用接近顶栏底色的深紫
  rgba(22, 17, 34, .62)；≤1179px 隐藏；标语本身与整个 .top-actions 悬浮时
  提亮到半亮 rgba(255, 226, 235, .52)，并加 4 层由近到远扩散的粉色
  text-shadow 雾状霓虹，亮度约为此前单层 hover 的一半）；聊天里的 TC 13px、
  时间戳/轻语标签 12px、设备标签 11px；
  同步听栏左侧 5 根 CSS 像素均衡器（1.1s background-size 动画，空闲/≤760px/
  prefers-reduced-motion 下隐藏或静止）；右侧房间栏为轻透毛玻璃；房间信息
   (#roomInfo) 是深色半透明酒吧小票（VA-11 HALL-A · BAR TAB 抬头、ROOM 标签、
  虚线分隔、底部条码）；聊天日期/换房分隔符分别用 icon-ice.svg（冰块）与
  icon-glass.svg（小酒杯）。聊天里居中的系统行（进入/离开/掉线提示、日期分隔、
  换房分隔、自己加入标记、历史加载行）的 `--va-side` 固定为 0，右侧房间栏展开/
  收起时不随避让量左右平移；普通消息与输入区等仍按 `--va-side` 避让房间栏。
  音乐（#musicDrawer）与配置（#drawer）抽屉、大厅弹层（#loungeMask .modal）
  以及大厅语言菜单（.lounge-lang-menu）复用侧栏的 --va-glass-surface /
  --va-glass-filter（透明渐变 + blur(16px) saturate(1.45) brightness(1.15)）；
  抽屉里的 .cfg-mod / .music-tabs / #npBox 同步减淡底色，大厅遮罩压暗由 .62
  降为 .34，让背景雨夜透出来。
- 2026-12-31 显示优化：--muted 提亮至 #a99ab9；普通消息时间戳加深色小徽标，
  时间戳与设备 TC 使用 12px Fusion Pixel（不再用偏细的 Silver）；≤520px
  输入区改为“全宽输入框 + 下一行图片/链接/发送（44px 触控高度）”；顶栏标语
  改挂在 header 的弹性 .spacer 上靠右贴近音乐键（间距 18px）并做 Silver 字形视觉居中，1179px 以下
  继续显示（761px 起，14–18px），仅手机布局（≤760px）隐藏；账号栏原生头像
  由公共 style.css 统一去掉内层描边并放大到 114% 裁掉 DRRR SVG 自带浅边
  （所有皮肤生效），外圈状态环保留。
- 2026-12-31 吧台终端版：账号栏头像框改为方角像素杯垫（右上/左下切角），
  状态只用 1px 内描边，选中账号用左侧 3px 竖条，类型/未读方角；
  对话窗改为硬边对切角面板，长消息最大宽度 760px，普通/自己/私聊分别用
  琥珀/粉/青内描边，名字前加 4px 像素方格。≤520px 气泡沿用该切角，不再补圆角。
- 2026-12-31 对话区收口：消息头像同步为切角像素牌（普通 1px 细边、自己 2px 粉边、
  无投影；原生消息头像由公共 style.css 统一 118% 裁切铺满，所有皮肤生效）；
  日期/系统/换房/加入房间改为 4px 切角低矮终端条，系统行加 4px 琥珀像素点并
  移除 backdrop-filter，历史加载转圈改 2px 方角。
- 2026-12-31 音乐时间与在线色：#npTime 改为 13px Fusion Pixel 的方角小徽标；
  账号栏在线态改为低饱和鼠尾草绿内描边 rgba(148,186,157,.52)，
  选中账号仍为粉→橙渐变。
- 2027-01-01 聊天区悬浮拉条：本皮肤包只提供样式（skin.css）。#talksWrap 内的
  #chatScrollRail.chat-scroll-rail / .chat-scroll-rail-thumb 由公共 app.js 的
  bindChatScrollRail() 创建，成功后才给 #app 加 .chat-rail-ready。
  · 仅桌面精细指针且宽度 >760px 时，皮肤才隐藏 #talks 原生滚动条并显示
    悬浮拉条；≤760px、触屏、其它主题或 JS 未就绪时继续使用原生滚动条。
  · 滚轮唤起 .is-visible，约 1.4s 无操作后淡出；指针悬停、拖动和键盘焦点
    期间保持。滑块可拖动，轨道可点击跳转，键盘支持 ↑/↓、PageUp/PageDown、
    Home/End，aria-valuenow 同步百分比。
  · 拉条 right:calc(var(--va-side, 0px) + 2px)，侧栏展开时停在侧栏左侧；
    #sideEdge 只在 .chat-rail-ready 下右移 20px 并补右边框/圆角，不能撤销门控。

官方素材（版权归 Sukeban Games，非本项目许可范围）
- logo-main.png      VA-11 HALL-A 官方 Logo 的主标裁切版（旧裁切素材，不完整）；
                     仅在外观弹层作为小标识使用，不再作为背景标题。
- logo-neon.svg      完整 VA-11 HALL-A 标题的粉色实心矢量灯牌（原始剪影
                     1943×431，viewBox 1991×479 含边距）；由 Sukeban 官方
                     press kit 高清标题图的透明剪影按原字形、原间距描摹，
                     偏白柔粉 #ff9fb4 单色；背景灯牌素材。旧的
                     logo-neon-outer.png / logo-neon-inner.png 拆字双层描边
                     方案已弃用并删除。
- jill.png           Jill Stingray 像素立绘（透明底）；当前版本保留素材、不在界面使用。
- drink-moblast.png  Moonblast 饮品像素图；当前用作顶栏账号状态指示灯，代替圆形绿灯。
                     CSS 保留原像素轮廓，用灰度/棕褐/色相偏移切换状态色，并以透明度
                     呼吸：在线=青色慢呼吸、半静默=琥珀慢呼吸、全静默=灰色常亮、
                     离线=红色常亮、警告=琥珀快呼吸、异常=红色快呼吸。
- 来源参考：
  - https://github.com/Z4DFL/va-11-skin （Logo 源文件，取自官方媒体素材）
  - https://github.com/NoPlagiarism/va11-icons （角色像素图）
  - https://github.com/Sallyn0225/eidolon-sc （饮品像素图，原版提取）
  - https://gamesdb.launchbox-app.com/games/details/118860-va-11-hall-a-cyberpunk-bartender-action （完整 Clear Logo 参考）
- 版权/商标归 Sukeban Games 所有；这里仅作为同人皮肤的个人/非商业展示使用，
  不随 Denpara 的代码许可一并授权，也不能单独再分发/售卖。
  如果 Denpara 进行商业发布或公开分发，请先移除这些素材或取得权利人许可。
- 详细说明见 licenses/VA-11-HALL-A-NOTICE.txt。

像素中文字体（OFL）
- fusion-pixel-12px-zh_hans.woff2
  来源：https://github.com/TakWolf/fusion-pixel-font
  版本：2026.11.10，12px proportional zh_hans，OTF/WOFF2 构建
  许可：SIL Open Font License 1.1
  许可全文与上游组件许可：licenses/fusion-pixel/

英文/数字像素字体（CC BY 4.0）
- silver.ttf
  Silver, a font for games by Poppy Works
  来源：https://poppyworks.itch.io/silver
  许可：Creative Commons Attribution 4.0 International（CC BY 4.0）
  许可全文：licenses/CC-BY-4.0.txt
  说明：本项目只使用 Silver 的拉丁字母/数字/符号字形；中文由 Fusion Pixel 承担。
  Silver 免费可商用；若总预算或收入超过 10 万美元，或需要紧急支持，
  请按原许可联系 hello@poppy.works。

像素图标（项目内原创 16x16 SVG，均以 CSS mask-image 使用）
- icon-music.svg / icon-lounge.svg / icon-config.svg / icon-chevron.svg /
  icon-link.svg / icon-plus.svg / icon-tv.svg / icon-palette.svg /
  icon-glass.svg / icon-ice.svg
- 均为整数坐标/像素阶梯形状、shape-rendering="crispEdges"、透明底纯黑，无圆角/
  曲线/渐变；icon-ice.svg 用不同透明度表现冰块切面。
- 鼠标/状态装饰（Round LED、渐变、圆角、阴影）由 CSS 绘制，不占图片体积。

主题接入
- src/skins/va11/skin.css 只作用于 :root[data-theme="va11"]
  （@font-face / @keyframes / @media 外壳除外）；素材使用包内相对路径
- skin.json（id: va11、order: 5）+ skin.css + skin-va11/ 构成独立皮肤包
- 内置包在 src/skins/va11/；用户可复制到 data/skins/ 改 id/name 后作为自己的包
