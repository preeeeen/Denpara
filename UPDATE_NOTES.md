# Denpara 1.1.3

> 更新说明 · 2026-12-22

本版本在 1.1.2 的稳定性修复之上新增两个实用功能：**全局「静音敲门声」音效设置**与**聊天记录查看器直接选择已保存房间记录预览 + 搜索**。仍无 npm 运行时依赖、无前端构建，保留 Windows/macOS 启动器与在线更新模块。

## 新增：全局音效设置「静音敲门声」

- 位置：面板右上角「配置」→「音效（全局）」→ 新增复选框 **「静音敲门声（开启后不播放敲门声）」**。
- 配置字段：`client.muteKnockSound`（默认 `false`；旧配置缺该字段时自动按 `false` 处理，保持原来的敲门声）。勾选/取消立即保存到 `config.json` 并生效，不需要重启。
- 开启后：收到敲门事件时**仍然正常显示敲门消息、写入聊天记录并保留提醒逻辑**，只是不播放 `knock-mid.wav` / `knock-end.wav` 敲门音效；普通消息气泡音、轻言轻语/私聊耳语、进场/离场、点歌等其它音效不受影响。
- 总开关「收到新消息时播放 DRRR 效果音」仍是最高优先级：总开关关闭时全部音效静音；打开总开关后仍受「静音敲门声」子开关约束。
- 敲门声由多个节拍定时播放；如果响到一半时打开静音，剩余节拍也会在播放前被拦截。静音时不排敲门节拍、不占提示音去重记录，关闭静音后不会因此漏响。
- 数据通路：`defaultRootConfig().client.muteKnockSound=false` → `POST /api/client/config {muteKnockSound}` 保存并返回完整 `client` → `AccountRuntime.snapshot().client.muteKnockSound` → 前端 `knockSoundMuted()` / `playTalkSound()` / `playSfx()`。
- 验证：配置/API 临时回归 6 组通过（旧配置默认 false、保存/落盘、snapshot 透传、切换总开关不丢新字段、独立关闭、重启持久化）；jsdom 音效回归 5 组通过（默认仍播放敲门声、静音后不播也不排节拍、普通消息 bubble 仍响、多节拍中途开静音剩余不漏响、总开关关闭仍全静音）。

## 新增：🗒️ 聊天记录查看器直连已保存记录 + 搜索

面板左侧 🗒️ 按钮打开查看器。以前只能从电脑选择 JSON/TXT 文件导入；现在可以直接读取 Denpara 已保存的房间聊天记录，同时**保留本地文件导入**（按钮改为「导入本地文件」）。

### 直接选择账号/房间记录预览

- 打开查看器会列出有聊天记录的账号与房间（按账号分组），显示房间名、条数、最近记录时间和「当前房间」标记；选好后点「打开所选记录」即可只读预览整房完整记录，不再需要先导出文件。
- 预览页工具栏有房间下拉 `#tempLogRoomSwitch`，可直接切换其它房间或其它账号的记录；「🔄 刷新房间列表」更新目录。
- 新增只读接口 `GET /api/history/log?account=&room=`：返回该房间完整的查看器格式记录（`format: drrr-chatlog-v1`、logs/roomName/roomKey/dateSeparators 等），不写数据、不触发下载。`exportRich` 每条额外保留 `toUser`（id/name/icon/tripcode/device，若有），用于搜索被操作/私聊对象；导出 JSON 向后兼容地多带该字段。
- 查看器是临时预览：关闭后不保留载入的聊天内容，也不会改动原聊天记录。

### 按账号 + 房间 ID 记忆

- 选择房间后把 `{accountId, roomKey, byAccount}` 保存到浏览器 `localStorage['denpara.tempLogViewer.selection.v1']`；记忆键是 **账号 + 房间 ID（roomKey）**，不依赖可能修改的房间名字。
- 关闭再打开查看器会自动加载上次选中的房间；在页内切换房间/账号也会更新记忆。同房间 ID 在不同账号下分别记住，不会串记录。
- 只缓存“选中了哪个房间”，不把聊天内容写进 localStorage。记忆 JSON 损坏或房间记录已不存在时，退回房间选择弹窗，不崩溃也不误加载。

### 搜索 / 筛选

工具栏提供以下条件，输入后约 120ms 自动筛选（可任意组合）：

- **关键词**：搜索消息文本、发送者名字、发送者 ID、发送者 TC、私聊对象名字/TC；例如直接搜一个 TC 也可以命中名字/TC 字段。
- **发送者名字**：只按发送者 `from.name` 匹配（不区分大小写），不会因正文里提到某人而误命中。
- **TC**：匹配发送者 TC 及被操作/私聊目标 `toUser` 的 TC；可带或不带 `#`，不区分大小写，支持部分匹配。
- **时间范围**：起始日期和结束日期（本地日期 `YYYY-MM-DD`），可以只填一边或同时填。
- 工具栏显示 `已筛选：匹配 X / 总 Y 条` 与当前条件；无匹配时显示空结果提示和 `匹配 0 / 总 N 条`，不会残留旧记录；「清除条件」恢复全部。
- 筛选结果仍在原来的聊天时间线样式里显示（头像、名字、TC、时间、日期分隔、分块渲染「加载更早」都保留），只改当前视图，不改原记录；本地文件导入后同样可以搜索。

### 验证

- 后端临时回归 4 组通过：房间索引、`/api/history/log` 完整记录格式（含 from name/TC/ts 与 toUser TC）、切换房间不混数据、未知账号 404。
- jsdom 前端临时回归 15 组通过：首次打开读取目录/按账号分组/默认当前房间、加载并记住账号+房间ID、关键词、发送者名字、TC（含目标 TC）、日期范围、多条件组合、无结果空提示、清除条件、搜索纯函数的大小写与 TC、关闭重开自动加载、切换房间/账号更新记忆、损坏记忆回退、无 JS 异常。
- 本地真实进程验证：`/api/history/log` 只读返回成功（例如当前账号某房间 691 条记录）；本地重启后快照 `client.muteKnockSound` 可按用户设置持久化为 true。

## 保留的 1.1.2 稳定性修复（全部包含在 1.1.3）

- 进房历史加载提速：进房立即启动 Socket、门控兜底 2 秒、前端先显示基线/已存历史再刷新。
- 时间线正确排序：rewind 旧消息按时间合并，不追加到末尾；多 `self-join` 标记时回溯到正确时间段；旧落盘乱序自动整理。
- 进房历史包含 `join / leave / timeout / new-host / knock` 等可见动态（空 message 自动补可读文案），不再漏进出记录。
- 在线成员列表即时同步：实时 join/leave/timeout/kick/ban 被接受时立刻更新 `room.users`/`room.total` 并 `pushState()`，与聊天提示同一刻生效，不再等 5 秒轮询。
- macOS 4 个 `启动器/*-macOS.command`、使用说明、`watchdog.js` 路径、本地改进版 Windows 启动器继续保留；在线检查更新/自更新与开发文档包继续保留。

## 版本与升级

- `package.json` / `package-lock.json` 版本 `1.1.3`。
- 更新分支 `update/denpara-1.1.3`，tag `v1.1.3`，Release `Denpara 1.1.3`（latest）；`main` 保持原始提交 `2dabafa5` 未动；不建 PR。
- 旧版全部保留：`v1.1.2`（Release 492701612 / commit bc582a17）、`v1.1.1`、`v1.1.0`、`v1.0.2` 及分支 `update/denpara-1.1.0/1.1.1/1.1.2` 都不删除。
- 本地 1.1.2（及更早带有检查更新后端的版本）重启加载后，点「检查更新」会发现更高版本 `update/denpara-1.1.3`（1.1.3），确认后自动下载、保留旧数据并重启到 1.1.3；也可直接下载本 Release 的 `Denpara.1.1.3.zip` 手动解压。

## 本次改动文件（相对 main，共 41 个）

- 源码/入口/版本（15）：`package.json`、`package-lock.json`、`index.js`、`src/accounts.js`、`src/ai.js`、`src/config.js`、`src/drrr.js`、`src/presence.js`、`src/server.js`、`src/talk.js`、`src/updater.js`、`src/public/app.js`、`src/public/index.html`、`src/public/style.css`、`src/public/temp-log-viewer.js`
- 开发文档（21）：`AGENTS.md`、`docs/dev/**`
- 说明/启动器（5）：`README.md`（分支页面显示本更新说明）、`UPDATE_NOTES.md`、`docs/文件结构.md`、`启动器/启动守护.bat`、`启动器/启动客户端.bat`
- 从 main 继承保持不变：4 个 `启动器/*-macOS.command`、`watchdog.js`、`首次使用说明.txt`、`.gitattributes`、`data/fonts/*`、`启动器/*.vbs`。

## 验证与脱敏

- 修改的 JS 全部 `node --check` 通过。
- 功能测试：静音敲门声 6+5 组、查看器后端 4+前端 15 组；1.1.2 原有历史/成员修复的回归与真实进程检查记录在开发文档与发布记录中。
- 发布 zip 只包含程序、文档与原字体资源，不含真实 `config.json`、`.env*`、`data/` 运行数据、session、聊天记录、日志、AI 预设、Token 或本机绝对路径；`data/` 仅 `data/fonts/index.json` 与 `data/fonts/zpix像素.ttf`；zip 内 README 为 main 原版，`UPDATE_NOTES.md` 首行为 `# Denpara 1.1.3`。
