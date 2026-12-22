# Denpara 1.1.1

> 更新说明 · 2026-12-22

本版本新增**在线检查更新 / 下载安装 / 自动重启**，修复**房主修改房间名和简介后同步很慢**的问题，并随包附带一套面向开发者与 AI 编程会话的**开发文档包**。`package.json` / `package-lock.json` 版本号更新为 `1.1.1`。

## 新增：在线检查更新与自更新

- 面板「⚙ 配置 → 最底部『检查更新』」：显示当前版本、GitHub 来源；「🔄 检查更新」查询可用版本，发现更新后出现「⬇️ 下载并更新 vX.Y.Z」，确认后才下载安装。
- **只检查版本号严格更高的分支**：查询 `preeeeen/Denpara` 全部分支，版本取分支名里的 SemVer（如 `update/denpara-1.2.0`、`v1.2.0-rc.1`）与分支 `package.json.version` 的较高者；只有 `> 当前版本` 才入选，并选最高版本。`main`（1.0.0）、旧版本分支、与当前同版本的分支都不会被选中（`1.10.0 > 1.2.0` 按数值比较）。当前 1.1.1 能发现后续更高版本分支（如 1.2.0）。
- **下载与校验**：按检查到的 commit SHA 从 GitHub 下载归档（ZIP 纯 JS 安全解压，拒绝路径穿越、绝对路径、符号链接、加密条目、异常体积/Zip64）；校验 `package.json` 版本与检查一致、关键文件齐全、新版本全部 `.js` 通过 `node --check` 后才替换。远程 `raw.githubusercontent.com` 不可用时自动回退 GitHub API contents 读取版本。
- **旧版本敏感信息全部复制到新版本并逐文件校验**：根 `config.json` 等 `config*.json` 备份与 `.env*`；整个 `data/`（各账号 `session.json` 登录会话、`memory.json`、`chatlogs/`、`banlist.json`、`colors.json`、`album-resume.json`、`music-favorites.json`、`music-history.json`，全局 `data/ai-presets.json`、字体、日志等；仅排除更新器自身 `data/updates/`）；`src/personal.js`、`src/public/personal.js`；`config.json` 中 `provider.type=custom` 引用的目录内自定义模型模块。冻结账号并落盘后再做一次最终一致性复制，逐文件 SHA-256 校验（活动日志 best-effort）。
- **安全替换与自动重启**：旧程序文件先备份到 `data/updates/backup-<from>-to-<to>-<时间>/`（只保留最近 3 份、不重复存敏感数据），新版本只替换程序文件；新版本自带默认 `data` 只补齐旧版缺失文件；记录写入 `data/updates/last-update.json`（仅版本/分支/提交/哈希/数量，不含密钥）。替换后独立辅助进程等待旧进程退出与端口释放，在原目录拉起新版本；面板轮询到新版本号后自动刷新。失败时回滚旧程序并尝试恢复旧版本；自动重启失败会提示手动重启。
- **新增 API**：`GET /api/update/status`、`POST /api/update/check`、`POST /api/update/install`。前端配置抽屉新增「检查更新」模块（bot/chat 账号都有），状态/错误与进度直接显示。

## 修复：房主修改房间名/简介后同步很慢

- 根因：`DrrrClient.updateRoom()` 成功后没有立即写回内存里的 `room`；前端乐观更新后，1.5 秒后的自动刷新又拿到旧快照把新名称/简介盖回旧值，只能等下一轮 ≥5 秒轮询；`room-profile` / `new-description` 事件也未即时应用；多项同时修改时最后一项成功后还会白等 5 秒。
- 修复：`updateRoom()` 每项成功后立即更新 `this.room` 并通知运行时；`AccountManager.applyRoomMetaChange()` 立即更新本账号与**同一房间的其他本地账号**并推送面板状态（不同房间不受影响）；`processTalk()` 收到 `new-description` / `room-profile` 事件立即应用；`pollOnce()` 用房间资料版本号丢弃并发旧快照（必要时立即重取/合并本地最新资料，绝不把新房名/简介回退成旧值）；多项修改只在项之间等待，最后一项后立即返回。
- 效果：修改后面板和同进程同房间账号立即同步，AI 主人指令 `/房名 /简介 /人数` 同样即时；外部网页修改仍能在下一轮正常轮询到。

## 新增：开发文档包（面向二次开发与其他 AI 会话）

- 项目根 `AGENTS.md` 为入口，`docs/dev/` 包含：全局规则、项目地图、任务路由、跨模块改动检查清单、11 张功能接口卡（`features/`）、AI 协作/安全测试/发布指南（`how-to/`）、更新记录（`history/CHANGELOG.md`）、模块化评估参考报告与自动生成的符号索引（`SYMBOL_MAP.md`、`tools/refresh-symbol-map.js`）。
- 目的：其他会话/开发者按任务只读对应功能卡与目标函数，减少通读整个仓库；规则要求行为/接口改动后同步更新功能卡、CHANGELOG 和符号索引。没有引入任何 npm 运行时依赖或构建步骤。

## 版本与升级说明

- 本地 `package.json`、`package-lock.json` 版本为 `1.1.1`。
- 本地已经运行 1.1.0 且包含在线检查更新代码的副本：**先重启一次客户端**加载更新的后端，再在配置抽屉点「检查更新」，即可发现 `update/denpara-1.1.1`（1.1.1 > 1.1.0）并按确认下载安装；旧 `config.json`、`data/`、personal 文件、自定义模型模块会自动保留到新版本，完成后自动重启到 1.1.1。
- 1.1.1 保留完整在线更新模块与敏感信息复制清单，后续可继续从更高版本分支自更新。

## 本次改动文件（相对 main，共 38 个）

- 源码 / 入口 / 版本（15）：`package.json`、`package-lock.json`、`index.js`、`src/accounts.js`、`src/ai.js`、`src/config.js`、`src/drrr.js`、`src/presence.js`、`src/server.js`、`src/talk.js`、`src/updater.js`、`src/public/app.js`、`src/public/index.html`、`src/public/style.css`、`src/public/temp-log-viewer.js`
- 说明：`README.md`（分支页面显示本更新说明）、`UPDATE_NOTES.md`
- 开发文档（21）：`AGENTS.md`、`docs/dev/` 下的 20 个文件（含参考报告与符号索引生成工具）

## 验证与脱敏

- `node --check`：修改的 JS 全部通过。
- 在线更新：单元测试（版本比较/分支选择/ZIP 安全/敏感复制逐字节一致/备份与记录/失败回滚/并发检查与分页）31 项、前端 jsdom 测试 12 组（无 JS 异常）、临时副本端到端（模拟 GitHub → 下载安装 → 旧 PID 退出 → 新版本同端口自动重启 → 版本/数据校验）9 步全部通过；真实 GitHub 归档只读下载/解压/语法校验通过。
- 房间资料同步：临时测试 14 组通过（改房名/简介/清空、同房间即时同步、不同房间隔离、轮询旧快照不回退、正常轮询仍接受外部修改）；一次性临时游客 + 临时房间探针确认服务器接受 `room_name` / `room_description` 修改。
- 发布 zip 为脱敏构建：不包含真实 `config.json`、`config.*.bak.json`、`.env*`、`data/` 运行数据、session、聊天记录、日志、AI 预设、Token 或本机绝对路径；`data/` 仅保留原有字体资源。
