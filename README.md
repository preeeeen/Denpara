<div align="center">
  <img src="Denpara.png" width="120" height="120" alt="Denpara" />
  <h1>Denpara</h1>
  <p><b>DRRR 多账号挂机客户端</b> —— 不开浏览器，一个本地面板管好所有账号。</p>
  <p>
    <img alt="Node.js" src="https://img.shields.io/badge/Node.js-22%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white" />
    <img alt="Platform" src="https://img.shields.io/badge/Windows-%E5%8F%8C%E5%87%BB%E5%8D%B3%E7%94%A8-0078D6?style=flat-square&logo=windows&logoColor=white" />
    <img alt="Dependencies" src="https://img.shields.io/badge/npm%20install-%E6%97%A0%E9%9C%80-4B32C3?style=flat-square" />
    <img alt="WebSocket" src="https://img.shields.io/badge/realtime-WebSocket-010101?style=flat-square&logo=socketdotio&logoColor=white" />
  </p>
</div>

---

**Denpara** 是一个第三方 DRRR 客户端。它直接在本机运行，让多个账号**并行在线挂机**：

> 自动解 PoW 登录 → 进房 → 收消息 → AI 回复 / 聊天记录与播报 → 断线自动重连、重登、重进

附带一个本地 Web 面板：多账号管理、Discord 风格聊天区、房间 / 音乐 / 配置抽屉、主题与字体、手机端触屏适配。面板只是遥控器，**不开面板也能挂机**。

## ✨ 功能一览

| | |
|---|---|
| 🤖 **多账号并行** | `bot` 账号与`聊天`账号独立运行：会话、进房、聊天记录、AI 记忆、黑名单、音乐互不影响。支持**在线 / 半静默 / 全静默 / 下线**四种状态。 |
| 🧠 **多 AI 大脑** | 每个 bot 可配置多个 AI 条目：OpenAI 兼容、Anthropic、Gemini、Webhook、自定义模块；独立人设、独立接口、独立 Key。 |
| ⚔️ **主人体系** | Tripcode 识别主人，支持开发者指令：开关模型 / 报时 / 欢迎 / 插嘴，改房名、简介、人数，踢人、封禁、查 ID 等。 |
| 🎵 **点歌与 FM** | 网易云 + QQ 双源搜索，`/点播 歌名`、专辑连播、FM 漫游、收藏与历史、同步听，四层直链兜底。 |
| 💬 **消息体验** | `@` 自动补全、输入历史、可靠发言去重、URL 图片附件、`/me`、轻言轻语、私聊、系统事件胶囊。 |
| 📝 **聊天记录** | 按房间分文件保存，**不设上限、不折叠**；支持多选房间导出为查看器 JSON 或纯文本 TXT。 |
| 🛡️ **自动管理** | 独立黑名单、保护白名单、房主自动封禁/解封、脏话安保、定时播报、日总结与 AI 日记。 |
| 🎨 **可定制面板** | 7 套主题（含「动物岛」皮肤）、系统字体、导入本地字体、80 组头像配色、字号调节。 |
| 📱 **手机端适配** | 窄屏与触屏布局：左侧窄栏可收起 / 滑出，抽屉手势开合，软键盘不遮输入框。 |
| 🔁 **断线自愈** | WebSocket 长连接优先、1 秒重连、心跳看门狗、`rewind` 补发消息、被踢后 5 秒重进。 |
| 🪟 **后台守护** | 支持无窗口 VBS 后台运行、崩溃自动重启并回到上次房间、Windows 计划任务开机自启。 |

## 🚀 快速开始

> 环境要求：**Node.js 22+**（Windows）。无需 `npm install`，下载后直接运行。

**1. 启动**

双击 `启动客户端.bat`，或在项目目录执行：

```bash
node index.js
```

**2. 打开面板**

浏览器访问 <http://127.0.0.1:5151>。首次使用也可以直接在面板左下角 `＋` 添加 bot / 聊天账号。

**3. 填账号**

编辑 `config.json` 的 `accounts`，或在面板中添加：

- `account.name`：DRRR 用户名，上限 10 个字符
- `account.tripcode`：登录 Tripcode，没有就留空
- `account.device`（可选）：`desktop` / `mobile` / `tablet` / `tv` / `console` / `glass` / `watch` / `bot`

> 旧版单账号配置会在首次启动时自动迁移，并备份为 `config.v1.bak.json`。

**4. 配置 bot（可选）**

- **AI**：配置 → AI 配置 → 模型，填写 API Key、接口地址（OpenAI 兼容）和模型名
- **主人**：配置 → 名单 → 主人白名单，填写 `masterTripcode`，多个用逗号分隔
- **房间**：三选一 —— 房间名（模糊匹配）、房间 ID、勾选「自动进入大厅第一个房间」；也可留空后从「大厅」手动进房

**5. 长期挂机（可选）**

| 方式 | 说明 |
|---|---|
| `启动守护.bat` | 每 10 秒检查客户端，崩溃后自动重启并回到上次房间；单实例锁 `127.0.0.1:5160`，日志在 `data/watchdog.log` |
| `启动客户端-后台.vbs` | 无窗口后台运行 + 自动守护；用 `停止客户端-后台.vbs` 停止，日志在 `data/launcher.log` |
| 计划任务 `Denpara-Background` | 登录后自动后台运行，详见下方命令 |

```powershell
schtasks /Run /TN "Denpara-Background"                  # 启动
schtasks /End /TN "Denpara-Background"                  # 停止
schtasks /Change /TN "Denpara-Background" /DISABLE      # 取消自启
schtasks /Delete /TN "Denpara-Background" /F            # 删除
```

## 🧩 核心功能

<details>
<summary><b>🤖 多账号与账号状态</b></summary>

- 每个账号独立：登录会话、进房 / 轮询、实时连接、聊天记录、AI 记忆、封禁名单、音乐互不影响。
- 左侧头像右键切换四态：
  - **在线**：完整功能
  - **半静默**：保活收发，但不触发 AI / 音乐 / 指令
  - **全静默**：不保活不收发，不主动退房
  - **下线**：离房
- 运行模式实时写入 `config.json`，重启后保持上次状态（半静默不会重置为在线）。
- 密码类字段（API Key、登录 Tripcode）留空表示保持不变；修改用户名 / 头像 / 设备 / 语言 / Tripcode 会自动重新登录。
- 面板显示名可在左侧头像右键 → ✏️ 重命名（只改面板显示，不影响游戏内用户名）。

</details>

<details>
<summary><b>🧠 AI 与主人体系</b></summary>

**多 AI 与 Provider**

- 每个 bot 账号可添加多个 AI 条目（配置 → AI 配置 → 模型）：**OpenAI 兼容 / Anthropic / Gemini / Webhook / 自定义模块**。
- 每个条目独立设置接口地址、API Key（支持 `env:变量名` 引用环境变量）、模型名、独立人设与额外请求体参数。
- 多条 AI 按顺序串行回复，避免消息交叉。

**触发规则**

- `@` / 昵称点名、触发前缀（默认 `/聊`，可配置多个）、全部消息、随机概率。
- 可选：仅回复 `@` / 点名、只回复保护白名单成员、自适应回复、忽略其他 bot 设备 / 私信。
- 支持单条冷却、全局冷却、上下文条数、最大回复字数、忽略过期消息。

**自适应插嘴**

- 每收到 5 条没有 `@bot` 的真人消息才掷一次骰子；统计最近 3 分钟活跃度。
- 配置：`ai.interjectAdaptive`（默认 `true`）、`ai.interjectChance`（0–100，自适应开启时为上限）。

**主人（开发者）**

- 识别方式：`ai.masterTripcode`（Tripcode 匹配，账号级）。
- 主人身份只在 AI 上下文（标注【主人】）与指令权限中生效，聊天界面和成员列表不显示任何「主人」徽标。
- 指令（带不带 `/` 均可）：`/开启模型` `/关闭模型` `/开启报时` `/关闭报时` `/开启欢迎` `/关闭欢迎` `/开启插嘴` `/关闭插嘴` `/房主` `/房名` `/简介` `/人数` `/封禁` `/解封` `/黑名单` `/查ID`。
- `/房主` 必须带 `/`；`/房名`、`/简介`、`/人数` 仅在 bot 是房主时可用。
- **AI 预设**：保存 / 应用 / 删除整组 AI 配置，存于 `data/ai-presets.json`。

**日总结 / AI 日记**

- 每天 23:57 自动生成（`ai.diaryTime` 可改，`HH:MM`），使用当天最多约 24000 字聊天记录，超长均匀抽样。
- 漏写补写：02:07 / 08:07 / 14:07 / 20:07 检查最近 7 天，每次最多补 2 天。
- 手动触发：`POST /api/ai {"action":"diaryCheck"}`。

**定时播报**

- 两种调度：固定时刻网格（每 N 分钟整点）或间隔 + 随机抖动。
- 只使用「播报内容池」：每行一条，随机且尽量不连续重复；支持 `{time}` `{cn_time}` `{hour}` `{minute}` `{weekday}`。
- 独立于 AI 引擎和自动回复开关；内容池为空时不发送。

</details>

<details>
<summary><b>🎵 音乐点歌</b></summary>

- 面板 🎵 音乐抽屉：网易云 + QQ 双源搜索、一键点播、FM 漫游开关；分 **搜索 / 收藏 / 历史** 三个标签。
- 聊天点歌：`/点播 歌名`（唯一点歌入口）。bot 默认开启自动点歌，聊天账号默认关闭。
- FM 漫游：`/FM漫游` 开启 → 点种子歌 → 播完自动推相似歌；`/FM结束` 停止；连续 3 次失败自动停止。
- 专辑连播：`/点播专辑 专辑名`、`/结束专辑`、`/继续专辑`（也认 `/继续播放专辑`、`/接着专辑`）。
  - 按曲目顺序连播，最多 30 首；VIP 歌照常能播；失败自动跳过并通知。
  - 进度存于 `album-resume.json`，重启 / 被打断 / 手动停止都会保留；整张播完自动清除。
  - 换曲按歌曲时长计时；`np` 明确变成别人的歌时自动停止队列；FM 与专辑互斥。
- 播放直链四层兜底：网易外链 → `.icu` CDN → GD Studio → 同歌手录音室版 → QQ。
- 自动处理简繁 / 日文转换；版本意图（live / cover / remix 等）按整词边界匹配；同名歌歧义先识别原唱。
- 真实成功判定：轮询房间 `np`，确认服务器真的开始播放才记成功。
- 音乐抽屉「同步听（全局）」（`client.syncListen`）对所有账号生效；同房间多账号自动校准；切换账号不打断播放。
- 收藏与播放历史每账号独立：`music-favorites.json`、`music-history.json`。
- API 地址可配置：`music.apiBase` / `qqApiBase` / `icuApiBase` / `gdApiBase`。

</details>

<details>
<summary><b>🛡️ 封禁黑名单与保护白名单</b></summary>

**封禁黑名单（每账号独立）**

- 存于 `data/accounts/<id>/banlist.json`。
- 添加：`/封禁 名字|32位ID`，或配置 → 名单 → 封禁名单文本框。
- 查 ID：成员列表点名字展开 `tc`（复制 Tripcode）；`/查ID 名字`；`GET /api/state` 的 `room.users[].id`。
- 生效：bot 是房主时，名单内的人进房 / 说话立即封禁；每轮轮询兜底扫描。
- 解封：`/解封 <名字|32位ID>`，同时调用 DRRR `unban`。
- 保护：bot 自己、DRRR 官方管理员、主人永不被自动封。

**保护白名单（仅 bot）**

- 配置 → 名单，每行 `名字` 或 `名字|Tripcode`，统一用于两处：
  1. 白名单内的人不会被踢出或封禁（含黑名单自动封禁、脏话安保、面板踢 / 封、`/封禁`、`/踢`）
  2. AI 触发 →「只回复保护白名单成员」开启后，只回复名单内成员
- 匹配规则：有 Tripcode 主要校验 Tripcode（改名仍受保护），无 Tripcode 只校验名字（完全一致）。

</details>

<details>
<summary><b>💬 消息体验与聊天记录</b></summary>

**消息体验**

- **@ 自动补全**：键入 `@` 弹出当前房间成员，↑ / ↓ 选择，Enter / Tab 补全，Esc 关闭；点击消息头像也在光标处插入 `@用户名`。
- **输入历史**：↑ 加载上一条自己发过的消息，↓ 回到较新一条或恢复草稿。
- **可靠发言**：发送超时或网络错误时先回查房间消息，确认是否已上墙再决定重试，避免同一句连发两遍。
- **URL 附件**：直接发送图片 / 链接时同时提交 DRRR 网页端 `url` 字段，网页端用户也能看到附件。
- 跨天记录在聊天流与导出中插入日期分隔；不在最新位置时收到新消息，显示未读条数气泡，点击回到最新。
- 单击头像插入 `@用户名`，双击进入私聊；链接胶囊化，图片内联缩略图（每条最多 4 张）。

**聊天记录**

- 每账号按房间分文件：`data/accounts/<id>/chatlogs/room-<房间ID>.json`，索引为 `index.json`；**不设条数上限、不折叠**。
- 同一账号换房后严格按顺序展示：分隔条 `已切换至房间【房间名】` → 历史载入占位 → 新房间历史 → `👉 自己 加入了房间` → 实时消息。
- 进入房间时直接把房间内已有消息载入并显示（按 talk id 去重，只记录不触发 AI）。
- 「清空上下文」只清 AI 记忆（`memory.json` 的 `_mem`），不动聊天记录。
- 导出：先多选房间（可全选），再选择：
  - **查看器格式 JSON**：含头像颜色、名字、Tripcode、设备、时间、类型等字段，每条附 `dateKey`
  - **纯文本 TXT**：跨天处插入 `---------- 2026年12月21日 ----------`
- 导出后仍继续记录，不截断。

</details>

<details>
<summary><b>🖥️ 面板与界面</b></summary>

- **左侧竖条**：全部账号头像，渐变描边环表示四态；未读角标；拖动排序；右键切换状态 / 改配色 / 改背景 / 重命名 / 配置 / 删除。底部 `＋` 添加账号、`🗒️` 临时记录查看器、`🎨` 外观 / 皮肤与字体。
- **头像配色**：80 组预设，浏览器端原生 JS 生成渐变，可按账号保存。
- **聊天消息流（Discord 风格）**：头像按名字颜色着色；首行显示名字 + Tripcode + 设备图标 + 时间；支持 `/me`、轻言轻语、私聊反色、系统事件胶囊、换房分隔条。
- **名字颜色**：按 icon code 取主色，按「房间 + 账号」持久化到 `colors.json`。
- **房主操作**：双击房间名 / 人数 / 简介行内编辑；成员行点名字展开 `tc`（复制 Tripcode）/ `踢` / `封` / `转`（转让房主）。
  - 房间栏「房间操作」：对新成员隐藏早期消息、dj 模式、限制敲门（仅房主显示）。
- **大厅**：房间名 + 语言 + 类型 + 时长 + 简介 + 成员；支持显示成员与简介、按时长 / 地区排序、按语言筛选。
- **临时聊天记录查看器**（`src/public/temp-log-viewer.js`）：独立模块，删掉脚本引用与文件即可整块移除。只在浏览器内存中解析与显示，**不上传、不写存储、关闭即丢弃**。
- **内置弹窗**：确认、输入、删除 / 重启 / 踢人 / 封禁 / 预设应用、清空记忆与同步听询问均使用内部对话框，不调用浏览器原生 `confirm` / `prompt` / `alert`。
- **外观 / 皮肤与字体**：
  - 7 套主题：含浅色「晨雾暖茶」与「动物岛」皮肤
  - 导入本地字体（`.ttf` / `.otf` / `.woff` / `.woff2`，单文件 ≤20MB），保存在客户端 `data/fonts/`（`index.json` 清单 + 字体文件），随 `data/` 一起迁移
  - 主题、字号与所选字体族存浏览器 `localStorage`
  - 动物岛皮肤为独立样式文件 `skin-island.css`，所有规则作用域限定在 `:root[data-theme="island"]`
- **手机端适配**：断点 `(max-width: 760px), (max-width: 960px) and (pointer: coarse)`；左侧窄栏可收起 / 固定 / 滑出；右侧房间抽屉与配置 / 音乐抽屉支持手势开合；主要触控目标 ≥44px；适配 `safe-area` 与软键盘。

</details>

<details>
<summary><b>🔁 稳定性设计</b></summary>

- **强制 IPv4 优先**：`dns.setDefaultResultOrder('ipv4first')`，避免 IPv6 链路卡顿掉线。
- **WebSocket 优先**：单条 `wss://drrr.com/conn/` 长连接，握手失败 3 次才回退 polling。
- **1 秒快速重连**：断线立即重试，服务器通过 `rewind` 补发遗漏消息。
- **心跳看门狗**：超过 `pingInterval + pingTimeout + 5s` 没收到数据，主动判定半开连接并重连。
- **不因单次 HTTP 错误重登**：连续 3 次才重登。
- **多账号 PoW 排队 / 抢占**：同一进程一次只跑一个 PoW（用满「核数 − 1」线程）；手动进房优先级最高；同一账号登录 / 进房单飞保护。
- **被踢后快速重进**：收到 `leave` / `room-not-exist` 后 5 秒内重新走进房流程。
- **HTTP 轮询下限 5 秒**：DRRR 已上 Cloudflare 限流，更快会间歇性 520。
- **搜索源三级降级**：`.icu` cloudsearch → 网易官方旧搜索接口（带缓存 + 限速 + 退避）。
- **成员进出只处理一次**：短窗口去重，记录补成可读中文。

</details>

## ⚙️ 工作原理

| 环节 | 实现 |
|---|---|
| 登录 | GET `/` 解析 `#challenge` → 解 SHA-256 PoW → POST 官方表单 → 会话 Cookie `drrr-session-1` |
| 进房 | `GET /lounge?api=json` 取 challenge → 解 PoW → POST `/room` |
| 收消息 | Socket.IO 实时连接（path `/conn/`、auth `{last_time}`）：WebSocket 优先，失败 3 次回退 polling；`new-talk` 推送，`rewind` 补发；HTTP 轮询兜底 |
| 成员进出 | 轮询 `room.users` 做列表差分 |
| 发消息 | `POST /room/?ajax=1&api=json`（`message` / `to` 私聊 / `loudness=3` 悄悄话 / `/me` 为动作） |
| 点歌 | `POST /room/?ajax=1`（`music=music&url=歌曲页面&name=显示名`） |
| 限速 | 返回等待秒数或 429/503 时自动退避重试 |
| 保活 | 维持 `/conn/` 长连接；心跳 ping/pong；断线 1s 快速重连；`last_time` 断线补发；被踢 / 会话过期自动重登 + 重进 |
| 管理 | `kick` / `ban` / `unban` / `new_host` |

## 📁 文件结构

```
denpara/
├── index.js               启动入口（加载/迁移配置 → AccountManager → 面板服务 → 并行启动全部账号）
├── watchdog.js            守护进程（每 10s 检查、崩溃重启、自动回房）
├── 启动客户端.bat          前台窗口启动
├── 启动守护.bat            带守护窗口启动（watchdog）
├── 启动客户端-后台.vbs      无窗口后台启动 + 自动守护
├── 停止客户端-后台.vbs      停止后台启动器 / 守护 / 客户端
├── Denpara.png            应用图标
├── README.md
└── src/
    ├── pow.js             PoW 求解器
    ├── personal.js        品牌/个人化默认值（与个人版的单一后端差异文件）
    ├── providers.js       多 AI Provider 适配
    ├── drrr.js            DRRR API 客户端
    ├── conn.js            Socket.IO 实时连接
    ├── talk.js            talk 规范化
    ├── presence.js        成员进出事件去重
    ├── colors.js          名字颜色映射与持久化
    ├── config.js          多账号配置默认值 / 合并 / 规范化
    ├── accounts.js        AccountRuntime + AccountManager
    ├── banlist.js         黑名单
    ├── music.js           点歌 / FM 漫游
    ├── hanconv.js         中文简繁转换
    ├── hanconv.json       简繁对照数据
    ├── ai.js              AI 大脑
    ├── store.js           JSON 持久化
    ├── server.js          多账号本地服务器
    └── public/
        ├── index.html       面板页面
        ├── style.css        主题变量与界面样式
        ├── skin-island.css  「动物岛」皮肤（独立可选样式）
        ├── fonts/           Nunito（latin woff2）与许可文本
        ├── sounds/          官方效果音 wav
        ├── personal.js      前端个人化文案
        ├── avatar-palettes.js  头像配色预设（80 组）
        ├── app.js           面板逻辑
        └── temp-log-viewer.js  临时聊天记录查看器（独立模块）
```

## 📂 数据目录

运行数据默认保存在客户端目录的 `data/` 下，已通过 `.gitignore` 排除，不会进入仓库：

```text
data/
├── accounts/<accountId>/
│   ├── memory.json             AI 记忆
│   ├── chatlogs/               聊天记录（room-<房间ID>.json + index.json）
│   ├── extra.json / banlist.json / album-resume.json / colors.json
│   ├── session.json            登录会话复用（含 Cookie，请勿分享）
│   ├── music-favorites.json / music-history.json
│   └── ...
├── fonts/                      导入字体（index.json + 字体文件）
├── ai-presets.json             AI 预设
├── watchdog.log / launcher.log
```

- 登录成功后把会话 Cookie 与 profile 保存到 `session.json`，并校验用户名、Tripcode 哈希、icon、设备、语言；重启后身份一致直接复用，身份不匹配或文件损坏会自动忽略并重新登录。
- 迁移到新客户端：复制 `data/`（含 `data/fonts/`）、`config.json`，以及个人版差异文件 `src/personal.js`、`src/public/personal.js` 即可。

## ⚠️ 注意事项

- 发言有官方限速（分段间隔 1.5~2.3 秒），触发限速会自动等待重试。
- 点歌接口有频率限制，手动连点请间隔 10 秒以上。
- 请遵守 DRRR 社区规则；「房间保安」默认只对普通用户生效，官方管理员自动跳过。
- `config.json`、`data/` 内含账号、API Key、会话 Cookie 与聊天记录，**不要上传或分享**。
- 本项目为第三方客户端，与 DRRR 官方无关。
