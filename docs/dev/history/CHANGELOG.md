# Denpara 更新记录

> 记录面向开发者/维护者。更细的历史交接与逐次测试见维护者工作区的内部交接文档（不随仓库分发）。
> 版本以 `package.json` 为准；当前 `package.json` 版本 **1.1.3**。

## 1.1.3（2026-12-22 已发布）

- 全局音效设置新增 **静音敲门声**：配置 →「音效（全局）」新增复选框「静音敲门声（开启后不播放敲门声）」，配置字段 `client.muteKnockSound`（默认 `false`，旧配置缺省自动补 false；总开关 `client.soundEffects` 语义不变）。
- 开启后收到 `knock` 事件仍正常显示消息、写入聊天记录并保留提示音去重逻辑，只是不播放 `knock-mid.wav` / `knock-end.wav` 敲门音效；普通消息气泡音、进出/点歌等其它音效不受影响。`playTalkSound` 提前返回不排敲门节拍、不占去重记录；`playSfx` 对 `knock-*` 播放前再次检查，覆盖敲门多节拍队列已排队后中途打开开关的情况。
- 数据通路：`defaultRootConfig().client.muteKnockSound=false` → `/api/client/config` 接受并保存布尔值 → `AccountRuntime.snapshot().client.muteKnockSound` 下发 → 前端音效（全局）模块即存即生效，`knockSoundMuted()` 判定。`POST /api/client/config` 返回的 `client` 含 `syncListen/soundEffects/muteKnockSound`。
- 测试（临时，已清理）：配置/API 回归 6 组通过（旧配置默认 false、POST 保存/落盘、snapshot 透传、切换总开关不丢新字段、独立关闭、重启持久化）；jsdom 音效播放回归 5 组通过（默认仍播放敲门声、静音后不播放也不排节拍、普通消息 bubble 不受影响、多节拍排队中途开静音剩余节拍不漏响、总开关关闭仍全静音）。
- 临时聊天记录查看器（🗒️）新增**前端直接选择已保存聊天记录预览 + 搜索**（保留本地 JSON/TXT 文件导入）：
  - 新增只读接口 `GET /api/history/log?account=&room=`，返回 `rt.exportRich(roomKey)` 的完整查看器格式记录（无附件下载头）；`exportRich` 额外保留 `toUser` 的 id/name/tripcode/device，导出的 JSON 向后兼容地多带字段，供搜索被操作/私聊对象 TC。
  - 查看器通过 `/api/accounts` + `/api/history/rooms?account=` 汇总账号/房间目录（按账号分组）；初始弹窗与页内工具栏都有房间下拉，显示房间名/条数/最近时间/当前房间。选择账号+房间后调用 `/api/history/log` 加载整房完整记录。
  - 记忆：`localStorage['denpara.tempLogViewer.selection.v1']` 保存 `{accountId,roomKey,byAccount}`；用 **账号 + 房间 ID（roomKey，不依赖房间名）** 找回。关闭重开自动加载上次记忆房间；页内切换更新记忆；记忆损坏/房间消失时回退选择框，不崩溃。只记住选择，不缓存聊天内容到 localStorage。
  - 搜索过滤（纯函数 `normalizeSearchFilters`、`hasActiveSearch`、`entryMatchesFilters`、`filterEntries`）：关键词（消息/发送者名字/ID/TC/私聊目标）、发送者名字、TC（from 与 toUser，忽略大小写与开头 #）、起始/结束日期（本地日，YYYY-MM-DD，可单独或组合）；搜索结果仍是同一时间线样式（日期分隔+加载更早按过滤后条目），空结果显示提示与 `匹配 0 / 总 N 条`；清除条件恢复全量。工具栏 `#tempLogRoomSwitch/#tempLogSearchKeyword/#tempLogSearchSender/#tempLogSearchTc/#tempLogSearchFrom/#tempLogSearchTo/#tempLogSearchClear/#tempLogSearchStatus`。
- 测试（临时，已清理）：查看器后端 4 组（房间索引、完整 viewer 格式含 from name/TC/ts 与 toUser TC、切房间不混数据、未知账号 404）；jsdom 前端 15 组（首次打开读目录分组与默认当前房间、加载并记忆账号+房间ID、关闭重开自动加载、切房间/切账号更新记忆、坏记忆回退、关键词/发送者/TC含目标/日期区间/组合/无结果空提示/清除、搜索纯函数大小写与 TC）。
- 版本 **1.1.3**：branch `update/denpara-1.1.3`、tag `v1.1.3`、Release `Denpara 1.1.3`（latest）；`main` 仍为原始提交，旧 `v1.1.2/v1.1.1/v1.1.0/v1.0.2` 与 `update/denpara-1.1.0`/`1.1.1`/`1.1.2` 全部保留不删。1.1.3 包含此前 1.1.2 的所有历史加载/排序、进出记录、成员即时更新与 macOS 修复。

## 1.1.2（2026-12-22 已发布；同日重新打包替换初版）

- 修复 1.1.1 的两个问题：刚进房间加载历史很慢；新消息/历史消息在时间线中位置错乱。
- 修复初版 1.1.2 进房历史仍缺少 **进出房间动态** 的问题：`_loadRoomHistory` 的 `HISTORY_SKIP_TYPES` 之前仍跳过 `join / leave / timeout / new-host / knock`，而实时消息会记录它们；现在这些可见房间动态与实时记录一样进入 baseline/rewind 历史，并沿用时间排序/合并、ID 去重。
- 原始 `join/leave/timeout/new-host` 的 `message` 可能为空：新增 `HISTORY_FALLBACK_TEXT_TYPES`，不再在上游按空正文丢弃，由 `AIBrain.handleTalk` 按 `from.name` 生成可读文案；英文模板（`{1} logged in.` 等）仍由 `normalizeTalk/localizeEventText` 本地化。`user-profile / room-profile / player / alive / game_default / censor` 仍跳过。
- 自己的原始历史 `join` 仍由每次进房的 `self-join` 标记代表，不重复写入；`ai.handleTalk(...,{recordOnly:true})` 不触发欢迎/AI/音乐/安保/未读角标。
- 同一房间有多次历史进房（多个 `self-join` 标记）时：`_loadRoomHistory` 合并后再次调用 `normalizeChatLogHistoryOrder`，让迟到的旧 join/leave/普通消息继续回溯到真正对应的旧时间段，和普通消息按时间交错，不堆在最后两个标记之间；新实时消息仍在进房标记之后。
- 在线成员状态即时更新：`processTalk` 接受实时 `join/leave/timeout/kick/ban` 后，新增 `_syncRoomUsersFromPresence(room,family,subject)` 立即同步 `room.users`（加入时补成员、离开/踢出等按 id/名字移除）并更新 `room.total`，随即 `pushState()`；面板侧栏在线成员与聊天里的进出提示同刻更新，不再等下一轮约 5s 的 `roomJSON` 轮询（DRRR 520/超时时会更久）。重复事件仍按原 presence 状态去重，不重复推 state。
- 版本仍为 `1.1.2`：分支 `update/denpara-1.1.2`、tag `v1.1.2`、Release `Denpara 1.1.2`。按用户要求，GitHub 上初版 1.1.2 的 Release/tag/分支与本地旧包已删除并由本次修复包替换；旧 `v1.1.1/v1.1.0/v1.0.2` 与旧分支 `update/denpara-1.1.0`、`update/denpara-1.1.1` 全部保留；`main` 保持原样。
- `package.json` / `package-lock.json` 版本 `1.1.2`；旧 `Denpara 1.1.1.zip` 保留作本地历史留档；`Denpara 1.1.2.zip` 已替换成修复后的新包。
- 测试：初版历史提速/排序测试 13 组 + jsdom 前端 6 组；历史进出补回/排序临时运行时测试 5 组通过；新增成员列表即时更新临时运行时测试 6 组通过（实时 leave 立刻移除并推送 state、重复 leave 幂等、实时 join 加入、timeout 移除、kick 按 toUser 移除、缺 id 按名字兜底）；`node --check` 通过。

### 进房历史加载提速与时间线排序修复

- `src/accounts.js _afterEnterRoom`：进房后**立即 `ensureSocket(client.room)`**，不再等下一轮 `roomJSON` 成功（DRRR 偶发 HTTP 520/超时时，之前会拖到十几秒后才连 Socket/加载完整历史）；`pollOnce` 末尾的 `ensureSocket` 保留作兜底（已连接则直接返回）。
- 历史门控 `_beginRoomHistoryGate` 兜底从 4s 缩短为 **2s**；正常网络下 WebSocket 连接/`rewind-done` 尽快完成门控，异常时最多 2s 先显示现有历史。
- `src/public/app.js`：收到 `room` SSE 时**立即加载并显示一次已持久化/基线历史**（`finishRoomHistoryLoad`），不再等 `history-done` 或超时占位（占位兜底 5.5s→4.5s）；`history-done` 到达时如果已提前加载/已有占位，则保留 `pendingTalks` 再完整重拉一次（已过期的旧 `/api/history` 响应由 `histSeq` 丢弃），确保包含 `self-join` 与完整 rewind 历史。
- 新增 `src/accounts.js` 排序/合并纯函数（已导出便于测试）：`isSyntheticChatLogEntry`、`sortChatLogSegments`、`mergeHistoryEntriesIntoChatLogs`、`normalizeChatLogHistoryOrder`。
  - `_loadRoomHistory` 不再把 rewind 旧消息直接追加到末尾；新载入历史条目用 `mergeHistoryEntriesIntoChatLogs` 按 `ts` 合并插入到当前进房 `self-join` 标记之前的普通消息段；多个 rewind 分片陆续到达也保持有序；不跨越 `self-join`/`room-switch` 结构分隔，不影响标记后的新实时消息。
  - `rewind-done` 若历史门控已由 2s 超时兜底完成，迟到的 rewind 在合并且有新条目后**发送 `history` SSE 事件**让面板立刻重拉显示（之前只记日志不刷新，用户看不到迟到历史）；前端 `history` 监听沿用重载并保留 pending 实时消息。
  - `_loadRoomLogs` 加载旧版已乱序 `/data` 聊天记录（内存整理，不改内容）：每段按时间排序；旧版“超时后迟到的历史被追加在 `self-join` 后”的条目（早于本次进房标记 60s 以上）移回标记之前，60s 容差避免误移正常实时消息。
- 测试：临时 `test_history.js` 13 组通过（排序/迟到合并/多分片/多标记/旧日志迁移/立即 socket/门控超时后迟到 rewind）；jsdom `ui_history_test.js` 6 组通过（room 立即显示基线、并发旧请求丢弃、history-done 重拉、迟到 history 刷新、实时消息 pending 不丢不重、无 JS 异常）。

### macOS 适配补全

- 远端 `main` 原有 macOS 适配（4 个 `启动器/*-macOS.command`、`README.md` 的 macOS 说明）；1.1.1 分支基于 main 已继承，但本地 Windows 目录缺少这些文件。1.1.2 本地补齐 `启动客户端-macOS.command`、`启动守护-macOS.command`、`启动客户端-后台-macOS.command`、`停止客户端-后台-macOS.command`；与 main 对齐 `watchdog.js`（用 `path.join(ROOT,'index.js')` 启动）、`首次使用说明.txt`（含 macOS 双击/右键打开说明）、`docs/文件结构.md`（保留 macOS 启动器说明并补充 dev 文档/updater/macOS 使用说明）。
- 保留并上传本地改进版 Windows 启动器（启动客户端/守护 bat 的“面板已在运行不重复启动”检查），新版本同时包含 Windows 与 macOS 启动器。

## 1.1.1（2026-12-22，已被 1.1.2 取代）

- 注：GitHub 上的 `v1.1.1` Release/tag 与 `update/denpara-1.1.1` 分支仍保留作历史版本（用户要求不删除）；后续可更新版本为 `update/denpara-1.1.2`（1.1.2）。以下保留 1.1.1 的功能记录。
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
- 旧 `drrr客户端` 与 `drrr-bot` 为早期/个人版来源，后续正式版功能均以本地正式版目录为准（目录已按版本改名，当前为 `Denpara-1.1.2`）；详细历史见工作区 HANDOFF 文档。
