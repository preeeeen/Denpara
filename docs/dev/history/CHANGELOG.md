# Denpara 更新记录

> 记录面向开发者/维护者。更细的历史交接与逐次测试见维护者工作区的内部交接文档（不随仓库分发）。
> 版本以 `package.json` 为准；当前 `package.json` 版本 **1.1.1**。

## 1.1.1（2026-12-22 已发布）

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
- 旧 `drrr客户端` 与 `drrr-bot` 为早期/个人版来源，后续正式版功能均以 `Denpara-main` 为准；详细历史见工作区 HANDOFF 文档。
