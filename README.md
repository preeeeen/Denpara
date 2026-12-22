# Denpara 1.1.2

> 更新说明 · 2026-12-22

本版本是修复版本：解决**刚进入房间时历史消息加载慢**、**新消息/历史消息出现在时间线错误位置**、**进房历史缺少进出房间记录**，以及**聊天显示离开后侧栏在线成员仍留在房间**的问题，并补齐本地与发布包中的 **macOS 适配**（全部 macOS 启动器与使用说明）。1.1.1 已有的在线检查更新、房名/简介即时同步、开发文档包全部保留。

> 本次按用户要求保持版本号 **1.1.2**，删除原先有“历史缺少进出记录”问题的初版 1.1.2 Release/tag/更新分支与本地旧包，用修复后的同名新包替换；1.1.1 及更早版本继续保留。

## 修复：进房历史加载慢 + 时间线错位

### 原因

- 之前进房后要等下一轮 HTTP 房间轮询成功，才会在 `pollOnce()` 末尾启动 Socket 实时连接；DRRR 偶发 HTTP 520/超时时会把 Socket 与 rewind 历史拖到十几秒后。
- 前端进房后只显示“加载中”，必须等 `history-done` 或兜底超时才第一次拉取历史；门控超时后迟到的 rewind 只写日志、不通知面板刷新。
- 早期版本的 `_loadRoomHistory()` 把服务端 rewind 补到的旧消息直接追加到已有聊天记录末尾，而当时末尾已有较新的基线/实时消息，导致旧消息排到新消息后面；前端按记录顺序渲染，于是新消息看起来跑到了时间线更老的位置。

### 修复内容

- `AccountRuntime._afterEnterRoom()`：进房后**立即启动实时连接 `ensureSocket()`**，不再等下一轮 `roomJSON` 成功；轮询末尾的 `ensureSocket` 保留兜底。历史门控兜底从 4 秒缩短为 **2 秒**，正常网络下 `rewind-done` 更快结束，异常网络下最多 2 秒先显示已有历史。
- 前端 `room` 事件到达时**立刻加载并显示一次已持久化/基线历史**，不再空白等待；`history-done`（完整 rewind 结束）到达时保留 `pendingTalks` 再完整刷新一次，过期请求按 `histSeq` 丢弃；迟到的 `history` 事件也会自动刷新。
- 新增聊天记录排序/合并逻辑：
  - 历史消息按时间 `ts` 合并插入到当前进房 `self-join` 标记之前的普通消息段，**不再直接追加到末尾**；多个 rewind 分片陆续到达仍保持有序；不会跨过 `self-join` / `room-switch` 结构分隔，也不会影响标记之后的新实时消息。
  - `rewind-done` 在门控已由 2 秒超时兜底后，若迟到历史合并入了新条目，会发送 `history` SSE 事件让面板立刻重拉显示（之前只写日志不刷新）。
  - 旧版本已落盘的乱序聊天记录在加载时自动整理（仅调整内存顺序、不改内容）：各普通消息段按时间排序；旧版因门控超时被追加在 `self-join` 之后、但实际早于本次进房 60 秒以上的历史移回标记之前（60 秒容差避免误移正常实时消息）。
- 效果：进房即可看到最近/已存历史，完整历史随 Socket rewind 到达自动补齐，新消息保持在时间线末尾、旧历史排在前面，不再错位。

## 同名重发修复：进房历史缺少进出房间记录

- 原因：`_loadRoomHistory` 的 `HISTORY_SKIP_TYPES` 早期把 `join / leave / timeout / new-host / knock` 也当作噪音跳过；实时消息会记录这些事件，但进房加载的 `room.talks` 基线与 Socket `rewind` 历史却全被过滤，所以新进房间看不到别人进/出房间的记录。
- 修复：历史加载只跳过真正的内部/游戏噪音 `user-profile / room-profile / player / alive / game_default / censor`；**`join / leave / timeout / new-host / knock` 与实时记录一样写入历史**，并继续使用 1.1.2 的时间排序合并与 ID 去重（旧进出记录会排在正确时间位置，不重复）。
- `join/leave/timeout/new-host` 的原始 `message` 可能为空：`HISTORY_FALLBACK_TEXT_TYPES` 保证上游不按空正文丢弃，由 `AIBrain.handleTalk` 按 `from.name` 补出可读文案（`👉 某人 加入了房间` 等）；英文模板 `{1} logged in.` / `{1} logged out.` 等仍由 `normalizeTalk/localizeEventText` 本地化。`knock` 的原始英文模板也会本地化成敲门提示。
- 同一房间可能已有多次历史进房（多个 `self-join` 标记）：`_loadRoomHistory` 合并后再次调用 `normalizeChatLogHistoryOrder`，让迟到的旧进出记录/普通消息继续回溯跨过旧的进房标记，回到它们真正所在的时间段，与普通消息按 `ts` 交错，绝不堆在最后两个标记之间或列成独立区域；新实时消息仍留在各自进房标记之后。
- 自己的原始历史 `join` 仍由每次进房的 `self-join` 标记代表，不重复写入；历史记录使用 `ai.handleTalk(...,{recordOnly:true})`，不触发 AI/欢迎/送别/音乐/安保/未读角标。

## 同名重发修复：聊天显示离开后，侧栏成员立即消失

- 原因：实时收到 `leave/timeout/kick/ban` 后，`processTalk` 只更新了 presence 去重状态并发出聊天消息；房间侧栏用的 `room.users` 只在下一轮约 5 秒的 HTTP `roomJSON` 轮询/全量快照更新，所以聊天已经显示“离开了房间”，侧栏在线成员还留在房间（DRRR 偶发 520 时更久）。
- 修复：新增 `AccountRuntime._syncRoomUsersFromPresence(room,family,subject)`。实时 `join/leave/timeout/kick/ban` 被接受后，立即：
  - `join`：把新成员对象加入 `room.users`；
  - `leave/timeout/kick/ban`：从 `room.users` 移除（有 id 按 id，缺 id 按名字不区分大小写；kick/ban 用 `toUser` 目标）；
  - 同步 `room.total = room.users.length`，然后立即 `pushState()` 推送 state。
- 前端已有 `onState → renderMembers(st)`，收到该 state 就立即重画成员栏；聊天 `talk` 提示和侧栏消失同一时刻生效，不再等轮询。重复的进出事件仍由原 presence 状态机去重，不会重复推送 state；HTTP 轮询/全量 snapshot 继续作为服务器最终权威兜底。
- 临时运行时回归 **6 组通过**：实时 leave 立刻移除并推送 state（快照 `room.users`/`room.total` 已更新）、重复 leave 幂等、实时 join 加入且字段完整、timeout 移除、kick 按 `toUser` 移除、缺 id 按名字大小写不敏感兜底。`node --check` 通过。

## 补齐：macOS 适配

- 包含完整的 4 个 macOS 启动脚本：`启动器/启动客户端-macOS.command`（前台）、`启动器/启动守护-macOS.command`（守护）、`启动器/启动客户端-后台-macOS.command`（后台 + 守护）、`启动器/停止客户端-后台-macOS.command`（停止）。首次若被 Gatekeeper 拦截，右键 → 打开。
- macOS 需要 Node.js 22+ 且 `node` 在 PATH 中；启动器会检查版本，与 Windows 版共用 `index.js`、`watchdog.js`、`src/`、`data/`、`config.json`。
- `watchdog.js` 与 `main` 对齐（使用 `path.join(ROOT,'index.js')` 启动，跨平台路径更稳）；`首次使用说明.txt`、`docs/文件结构.md`、`README.md` 保留 macOS 操作说明并补充开发文档/在线更新/启动器说明。
- 本地改进版 Windows 启动器（检测到面板已在运行时不重复启动）一并保留发布；本轮本地 Windows 目录原先缺少的 macOS 启动器已补齐。

## 1.1.1 原有功能（全部保留）

- **在线检查更新 / 自更新**：配置抽屉「检查更新」；只接受版本号严格高于当前版本的分支（分支名 SemVer 与 `package.json.version` 取高者，选最高）；纯 JS ZIP 安全解压、版本/文件/全部 JS `node --check` 校验；旧版敏感信息（config 备份/.env、整个 `data/`、personal 文件、custom provider 模块）逐字节复制并 SHA-256 校验；旧程序备份、原子替换、失败回滚、独立进程自动重启；记录不含密钥。
- **房主改房名/简介即时同步**：修改成功立即更新本地状态并同步同房间其他本地账号、推送面板；`new-description`/`room-profile` 事件即时应用；轮询旧快照版本保护不回退；多项修改只在项间等待。
- **开发文档包**：根 `AGENTS.md` + `docs/dev/`（全局规则、项目地图、任务路由、11 张功能接口卡、AI 协作/安全测试/发布指南、更新记录、参考报告、自动符号索引及刷新工具）。

## 版本与升级

- `package.json` / `package-lock.json` 版本 `1.1.2`。
- 本版本（分支 `update/denpara-1.1.2`、tag `v1.1.2`）修复并取代有问题的 1.1.1；按用户要求，本次先**删除原先有进出记录缺失问题的初版 1.1.2 Release/tag/分支与旧 zip**，再上传同名修复版 1.1.2（新 commit/新附件）；GitHub 上旧的 `v1.1.1` Release/tag 与 `update/denpara-1.1.1` 分支继续保留、未删除；`main` 保持原样；旧 `update/denpara-1.1.0`、`v1.1.0`、`v1.0.2` 同样保留。
- 本地带在线更新功能的 1.1.0 或 1.1.1 重启加载检查更新后端后，点「检查更新」会选中 `update/denpara-1.1.2`（1.1.2 更高），确认后自动下载、保留旧数据并重启到 1.1.2。
- 1.1.2 保留完整的在线更新模块与敏感信息复制清单，后续可继续更新到更高版本分支。

## 本次改动文件（相对 main）

- 源码/入口/版本（15）：`package.json`、`package-lock.json`、`index.js`、`src/accounts.js`、`src/ai.js`、`src/config.js`、`src/drrr.js`、`src/presence.js`、`src/server.js`、`src/talk.js`、`src/updater.js`、`src/public/app.js`、`src/public/index.html`、`src/public/style.css`、`src/public/temp-log-viewer.js`
- 开发文档（21）：`AGENTS.md`、`docs/dev/**`
- 说明/启动器（5）：`README.md`（分支页面显示本更新说明）、`UPDATE_NOTES.md`、`docs/文件结构.md`、`启动器/启动守护.bat`、`启动器/启动客户端.bat`
- 从 `main` 继承保持不变：4 个 `启动器/*-macOS.command`、`watchdog.js`、`首次使用说明.txt`、`.gitattributes`、`data/fonts/*`、`启动器/*.vbs`。

## 验证

- 新增历史修复：纯逻辑 + 临时 `AccountRuntime` 测试 13 组通过（rewind 旧消息按时间合并、迟到历史插入 `self-join` 前、不跨标记、多分片/多标记、旧落盘日志修复、立即启动 Socket、2 秒兜底、迟到 rewind 通知）；jsdom 前端测试 6 组通过（room 事件立即显示基线、并发旧请求丢弃、history-done 全量刷新、迟到 history 重拉、实时消息 pending 不丢不重、无 JS 异常）。
- 同名重发修复新增：临时运行时回归 5 组通过（历史保留 join/leave/timeout/new-host/knock 并按时间排序、英文模板与空 message 都有可读文案、重复 rewind 按 ID 去重、完整门控顺序：旧历史→基线→self-join→新实时消息、多个历史 `self-join` 标记时迟到旧 join/leave/普通消息按真实时间回溯到旧时间段中间而非堆在最后）；`node --check` 通过。
- 成员列表即时更新新增：临时运行时回归 6 组通过（leave 立刻更新 `room.users`/`room.total`/state 快照、duplicate leave 不重复推、join 立刻加入、timeout/kick 移除、名字兜底）；聊天显示与侧栏更新不再依赖 HTTP 轮询。
- 原有在线更新测试（31 项单元、12 组 UI、9 步真实自动重启端到端）、房间资料同步测试（14 组）已通过；本次仅改动历史/前端加载与文档/启动器，未改变更新器与房间资料同步逻辑。
- 本地已从新目录实际启动验证：面板正常、当前版本 1.1.2、5 个账号均重新登录；实时 `/api/history` 300 条检查各段内时间戳单调有序；日志无异常。
- 发布 zip 为脱敏构建：不含真实 `config.json`、`config.*.bak.json`、`.env*`、`data/` 运行数据、session、聊天记录、日志、AI 预设、Token 或本机绝对路径；`data/` 仅保留原有字体资源。
