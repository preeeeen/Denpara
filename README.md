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

| 功能 | 说明 |
|---|---|
| 🤖 多账号并行 | 多账号同时在线，数据与运行状态互不影响。 |
| 🔄 账号状态 | 在线 / 半静默 / 全静默 / 下线，右键头像切换。 |
| 🧠 多 AI 大脑 | 每个 bot 可配多个模型与人设，串行回复不串台。 |
| ⚔️ 主人体系 | Tripcode 识别主人，支持开关功能与房主管理指令。 |
| 🎵 点歌与 FM | 网易云 + QQ 双源，支持点播、专辑连播与 FM 漫游。 |
| 📝 聊天记录 | 按房间保存不设上限，可多选导出 JSON / TXT。 |
| 🔁 断线自愈 | WebSocket 优先，1 秒重连，被踢后自动重进。 |
| 🪟 后台守护 | 无窗口运行，崩溃自动重启，支持开机自启。 |

## 🚀 快速开始

> 环境要求：**Node.js 22+**（Windows）。无需 `npm install`，下载后直接运行。

**1. 启动**

双击 `启动器\启动客户端.bat`，或在项目目录执行：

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

```powershell
schtasks /Run /TN "Denpara-Background"                  # 启动
schtasks /End /TN "Denpara-Background"                  # 停止
schtasks /Change /TN "Denpara-Background" /DISABLE      # 取消自启
schtasks /Delete /TN "Denpara-Background" /F            # 删除
```

## 📱 手机版（APK）

> ⚠️ **手机版完全不保活。** 切到后台、锁屏或断网后不会自动重连，也不会继续挂机；只适合临时打开面板手动查看和操作。

- 安装包：`apk/Denpara-1.0.2.apk`（约 124 MB）
- 仓库不收录安装包（超过 GitHub 单文件 100 MB 限制），请从发行压缩包或 Releases 获取。
- 需要长期挂机请使用 Windows 版，并配合 `启动器\启动守护.bat` 或后台启动器。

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
├── Denpara.png            应用图标
├── README.md
├── apk/                   手机版安装包（不随仓库提交）
├── 启动器/
│   ├── 启动客户端.bat       前台窗口启动
│   ├── 启动守护.bat         带守护窗口启动（watchdog）
│   ├── 启动客户端-后台.vbs   无窗口后台启动 + 自动守护
│   └── 停止客户端-后台.vbs   停止后台启动器 / 守护 / 客户端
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
