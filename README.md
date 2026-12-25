<div align="center">
  <img src="Denpara.png" width="120" height="120" alt="Denpara" />
  <h1>Denpara</h1>
  <p>Denpara是一款同时管理ai与账号的drrr第三方客户端——不开面板也能守护房间。</p>
  <p>
    <img alt="Node.js" src="https://img.shields.io/badge/Node.js-22%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white" />
    <img alt="Platform" src="https://img.shields.io/badge/Windows-%E5%8F%8C%E5%87%BB%E5%8D%B3%E7%94%A8-0078D6?style=flat-square&logo=windows&logoColor=white" />
    <img alt="Dependencies" src="https://img.shields.io/badge/npm%20install-%E6%97%A0%E9%9C%80-4B32C3?style=flat-square" />
    <img alt="WebSocket" src="https://img.shields.io/badge/realtime-WebSocket-010101?style=flat-square&logo=socketdotio&logoColor=white" />
  </p>
</div>

---

## ⚠️ 注意事项

- 本项目为第三方 DRRR 客户端，与 DRRR 官方无关。
- 请遵守 DRRR 社区规则！
- 发言有官方限速（分段间隔 1.5~2.3 秒），触发限速会自动等待重试。
- 点歌接口有频率限制，手动连点请间隔 10 秒以上。
- `config.json`、`data/` 内含账号、API Key、会话 Cookie 与聊天记录，**不要上传或分享**。

## ✨ 功能一览

| 功能 | 说明 |
|---|---|
| 🤖 多账号并行 | 多账号同时在线，数据与运行状态互不影响。 |
| 🔄 账号状态 | 在线 / 半静默 / 全静默 / 下线，右键头像切换。 |
| 🧠 多 AI 大脑 | 每个 bot 可配多个模型与人设，串行回复不串台。 |
| 🎵 点歌与 FM | 支持点播、专辑连播与 FM 漫游。 |
| 📝 聊天记录 | 按房间保存不设上限，可多选导出 JSON / TXT；长按某条记录可定位到该词条的上下文。 |
| 📋 房间预设 | 房主可在房间侧栏打开独立弹窗，添加 / 保存 / 应用 / 删除房间名与简介预设。 |
| 🧩 皮肤包 | 把皮肤包文件夹或 `.zip` 放进 `data/skins/` 即自动识别（内置 5 套皮肤包 + 6 套基础配色）。 |
| 🖼️ 图床与图片预览 | 聊天时粘贴 / 拖拽 / 选图自动上传到图床并填入直链；聊天图片可在客户端内放大预览。 |
| 📺 一起看 | 房间同步看片，支持 B 站 / 苹果 CMS 搜索、播放列表、自动连播与本地收藏；所在房间一起看时小电视图标会亮起提示。 |
| 🔁 断线自愈 | WebSocket 优先，1 秒重连，断开房间后自动重进。 |
| 🪟 后台守护 | 无窗口运行，崩溃自动重启，支持开机自启。 |

## 🎨 皮肤界面预览

面板左下角 🎨 可切换主题，内置 6 套基础配色 + 5 套独立皮肤包；把自定义皮肤包放进 `data/skins/` 还会自动出现在列表里。下面是 5 套独立制作的皮肤截图（左：Windows 桌面端 · 右：手机端）。

### 🏝️ 动物岛 · `island`

> 暖奶油 · 薄荷绿 · 圆润立体

| Windows 桌面端 | 手机端 |
|---|---|
| ![动物岛 桌面端](previews/denpara-island-pc.png) | ![动物岛 手机端](previews/denpara-island-mobile.png) |

### 🎞️ 灰阶像素 · `dither`

> 黑白灰 · 抖动网点 · 像素硬边

| Windows 桌面端 | 手机端 |
|---|---|
| ![灰阶像素 桌面端](previews/denpara-dither-pc.png) | ![灰阶像素 手机端](previews/denpara-dither-mobile.png) |

### 🖍️ 稚拙涂鸦 · `naive`

> 奶油纸 · 蜡笔色 · 手绘线条

| Windows 桌面端 | 手机端 |
|---|---|
| ![稚拙涂鸦 桌面端](previews/denpara-naive-pc.png) | ![稚拙涂鸦 手机端](previews/denpara-naive-mobile.png) |

### 💿 Y2K 千禧未来 · `y2k`

> 金属铬 · 电光蓝 · 像素星与果冻键

| Windows 桌面端 | 手机端 |
|---|---|
| ![Y2K 桌面端](previews/denpara-y2k-pc.png) | ![Y2K 手机端](previews/denpara-y2k-mobile.png) |

### 🍸 VA-11 深夜酒吧 · `va11`

> 赛博雨夜 · 像素字体 · 霓虹天际线

| Windows 桌面端 | 手机端 |
|---|---|
| ![VA-11 深夜酒吧 桌面端](previews/denpara-va11-pc.png) | ![VA-11 深夜酒吧 手机端](previews/denpara-va11-mobile.png) |

> 同人素材说明：本皮肤素材目录包含《VA-11 HALL-A》官方 Logo、Jill 像素立绘与 Moonblast 饮品小图；当前界面在「外观」弹层使用 Logo、在顶栏账号状态处用 Moonblast 饮品作呼吸指示灯。版权归 Sukeban Games，仅作同人皮肤展示，不随项目代码许可授权。详见 [skin-va11/licenses/VA-11-HALL-A-NOTICE.txt](src/skins/va11/skin-va11/licenses/VA-11-HALL-A-NOTICE.txt)。

### 🧩 自定义皮肤包

皮肤包由 `skin.json` + `skin.css` + 素材组成。把文件夹或 `.zip` 放进客户端 `data/skins/`，打开「🎨 皮肤·字体」就会自动识别，无需改代码或重启；首次启动会自动创建 `data/skins/README.txt`（含格式说明与示例）。内置皮肤包在 `src/skins/`（island / dither / naive / y2k / va11），可整套复制出来改造。完整格式与接口见 [docs/dev/features/skin-packs.md](docs/dev/features/skin-packs.md)。

## 🚀 快速开始

> 环境要求：**Node.js 22+**。无需 `npm install`，下载后直接运行。

**1. 启动**

- Windows：双击 `启动器\启动客户端.bat`
- macOS：双击 `启动器/启动客户端-macOS.command`（首次若被系统拦截，右键 → 打开）
- 或在项目目录执行：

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
| `启动器\启动守护.bat` | 每 10 秒检查客户端，崩溃后自动重启并回到上次房间；单实例锁 `127.0.0.1:5160`，日志在 `data/watchdog.log` |
| `启动器\启动客户端-后台.vbs` | 无窗口后台运行 + 自动守护；用 `启动器\停止客户端-后台.vbs` 停止，日志在 `data/launcher.log` |
| 计划任务 `Denpara-Background` | 登录后自动后台运行，详见下方命令 |

> macOS 没有 `.bat` / `.vbs`，请使用 `启动器/启动守护-macOS.command`、`启动器/启动客户端-后台-macOS.command`、`启动器/停止客户端-后台-macOS.command`。

```powershell
schtasks /Run /TN "Denpara-Background"                  # 启动
schtasks /End /TN "Denpara-Background"                  # 停止
schtasks /Change /TN "Denpara-Background" /DISABLE      # 取消自启
schtasks /Delete /TN "Denpara-Background" /F            # 删除
```

## 📱 手机版（APK）

> ⚠️ **手机版完全不保活。** 切到后台、锁屏或断网后不会自动重连，也不会继续挂机；只适合临时打开面板手动查看和操作。

- 下载：[Denpara-1.0.2.apk](https://github.com/preeeeen/Denpara/releases/download/v1.0.2/Denpara-1.0.2.apk)（约 124 MB）
- 或前往 [Releases](https://github.com/preeeeen/Denpara/releases) 查看全部版本。
- 仓库不收录安装包（超过 GitHub 单文件 100 MB 限制），以 Releases 附件形式提供。
- 需要长期挂机请使用 Windows 版，并配合 `启动器\启动守护.bat` 或后台启动器。

## 🧾 指令速查

> 在房间聊天里直接发送即可。音乐指令需要该账号开启自动点歌（bot 默认开启，聊天账号默认关闭）；主人指令只对配置了 `masterTripcode` 的主人生效。

### 🎵 音乐

| 指令 | 说明 |
|---|---|
| `/点播 歌名` | 点一首歌（唯一点歌入口） |
| `/点播专辑 专辑名` | 按曲目顺序连播整张专辑（最多 30 首） |
| `/结束专辑` | 停止专辑连播（也认 `/停止专辑`、`/取消专辑`） |
| `/继续专辑` | 从上次进度继续（也认 `/接着专辑`、`/继续播放专辑`） |
| `/FM漫游` | 开启 FM 漫游，点种子歌后自动推荐相似歌曲 |
| `/FM结束` | 停止 FM 漫游（也认 `/FM停止`、`/FM关掉`、`/FM停`） |

### 👑 主人指令

| 指令 | 说明 |
|---|---|
| `/开启模型` `/关闭模型` | 开关 AI 回复 |
| `/开启报时` `/关闭报时` | 开关定时播报 |
| `/开启欢迎` `/关闭欢迎` | 开关成员进出的欢迎 / 送别 |
| `/开启插嘴` `/关闭插嘴` | 开关概率插嘴 |
| `/房主` | 把房主转让给发送指令的主人（必须带 `/`） |
| `/房名 [名称]` | 查看 / 修改房间名（需 bot 是房主） |
| `/简介 [内容]` | 查看 / 修改房间简介（需 bot 是房主） |
| `/人数 [数字]` | 查看 / 修改房间人数上限（需 bot 是房主） |
| `/封禁 名字` | 加入黑名单；bot 是房主时立即封禁 |
| `/解封 名字` | 移出黑名单并解封 |
| `/黑名单` | 查看当前黑名单 |

> 除 `/房主` 外，主人指令带不带 `/` 都可以；`/房名`、`/简介`、`/人数` 不带参数时返回当前值。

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

完整目录与模块说明见 [`docs/文件结构.md`](docs/文件结构.md)。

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

## 👥 Contributors

- [kd1uUNLs4o](https://github.com/kd1uUNLs4o)

## 🚧 待施工

- 鸣谢项目
