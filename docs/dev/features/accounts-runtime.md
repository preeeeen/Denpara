# 功能卡：账号运行时（`AccountRuntime` / `AccountManager`）

## 职责边界
- `src/accounts.js` 负责每个账号的运行时装配与生命周期、登录/进房/轮询/断线恢复、Socket 实时 talk 入口、`processTalk` 去重与事件分发、按房间聊天记录分桶/持久化/导出、状态快照与面板推送；`AccountManager` 负责多账号配置、运行时注册表、全局选项、广播、账号增删/排序/模式/外观/提示音。
- **不负责**：DRRR 协议实现（`drrr.js`/`conn.js`）、AI 逻辑（`ai.js`）、音乐算法（`music.js`）、HTTP 路由解析（`server.js` 只调用运行时方法/快照）。

## 构造装配（重要引用关系）
`new AccountRuntime({manager,cfg,rootConfig,dataDir})` 顺序初始化：
1. 字段：`id/type/label/mode`（`online|half|full|offline`，`standby`→`half`）、`stopped`、`unread`、`dataDir`。
2. 运行数据：`memory=loadJSON('memory.json',{},dataDir)`；`chatDir/chatIndex/roomLogs/activeRoomKey/activeRoomName/_liveRoomKey`；`extra.json` → `dailyLogs`/`aiDiaries`；`colorBook=NameColors(colors.json)`；`musicFavorites`/`musicHistory`。
3. 状态：`pollState`（`pollIntervalMs` 最小 5000、`loggedIn/inRoom/status/lastPollAt/lastError/failCount/mode`）；`client=DrrrClient({name,tripcode,icon,language,device,log,sessionPath,onRoomMetaChanged})`；`banlist=BanList`；`music=MusicManager({client,config,dataDir,log,emit,albumStatePath,onHistory})`；`ai=AIBrain({client,config,memory,chatLogs,dailyLogs,aiDiaries,dataDir,music,banlist,emit,requestStateRefresh,requestLeave,saveConfig})`；`socket=DrrrSocket({client,onTalk,onRewind,onControl})`。
4. 运行态：`seenTalkIds`、`needTalkBaseline`、`_knownUsers/_knownUserNames`、`_presenceStates`、`lastStateSig/lastNpSig`、`_roomMetaRev/_lastRoomMetaPatch`、`_suppressAutoJoin`、`_joinInFlight`、`_loginInFlight` 等。
- 所有 `memory/dailyLogs/aiDiaries/chatLogs` 共享引用给 `AIBrain`；切房时 `setChatLogTarget` 改变 `ai.chatLogs` 指向当前分桶数组，同时更新 `activeRoomKey/activeRoomName`。

## `AccountRuntime` 主要方法
- 生命周期/模式：`start()`、`stop()`（停 Socket、存 session、`ai.stopSavers()`、颜色 flush）、`destroy()`、`setMode(mode)`、`_goFull()`、`_goOffline()`、`_runLoop()`、`_onlineStep()`、`_wakeLoop()`、`_sleep(ms)`。
- 房间/连接：`joinConfiguredRoom()`、`_ensureInRoom()`、`_ensureLoggedIn()`、`_joinRoomShared`、`manualJoin`、`manualLeave`、`nativeLeave`、`_afterEnterRoom`、`ensureSocket`、`handleSocketTalk/Rewind/Control`、`pollOnce()`、`findRoomIdByName`。
- 消息/事件：`processTalk(t,room)`（去重 → 应用房间资料事件 → `toTalk` 规范化 → self/音乐/成员/未读 → 房间资料事件 → `emit('talk')` → `ai.handleTalk`）、`toTalk`、`_enrichTalkUsers`、`_enrichMusicTalk`、`diffUsers`、在场状态机 `_presenceFamily/_presenceSubject/_presenceState* / _reconcilePresenceStates`、`_markPresence`。
- 聊天记录/查询：`_loadRoomLogs`、`_ensureRoomBucket`、`_activateRoomBucket`、`_beginRoomHistoryGate`、`_finalizeRoomHistory`、`_loadRoomHistory`、`pushChatLog` 相关 `_onChatLogPushed`、`_saveChatIndexNow`、`_scheduleSaveChatIndex`、`listHistoryRooms`、`recentHistory(limit)`、`getHistory({beforeTs,before,limit,room})`、`exportText(roomKey)`、`exportRich(roomKey)`、`_mapLogEntry`、`formatLogEntry`。
- 音乐数据：`_recordMusicPlay`、`_recordNpHistory`、`addMusicFavorite`、`removeMusicFavorite`、`pushSelfMusicShare`。
- 房间资料同步：`_applyRoomMetaPatchToRoom`、`_applyRoomMetaPatch`、`_roomMetaPatchFromTalk`、`emit`、`pushState`（详见 `room-metadata-sync.md`）。
- 快照：`snapshot()` 返回给面板 `/api/state`/SSE：`id,type,label,mode,profile,loggedIn,inRoom,room{id,name,description,host,total,limit,np,users,selfIsHost,djMode,knockLimited,musicFullMode}, colors, ai(masked), music, account,targetRoom,banlist,whitelist,memory,poll,client,historyCount,background,avatarPalette,soundEffects,unread,thought`。

## `AccountManager` 主要方法
- 配置/运行时：`constructor({rootDir,dataDir})`、`load()`、`_normalizeRoot`、`_migrateLegacy`、`saveConfig()`、`initRuntimes()`、`_createRuntime(acc)`、`startAll()`、`stopAll()`、`getRuntime(id)`、`getAccountConfig(id)`、`accountDataDir(id)`。
- 账号操作：`listAccounts()`、`addAccount(data)`、`removeAccount(id)`、`setMode(id,mode)`、`reorderAccounts`、`markRead`、`setBackground`、`setAvatarPalette`、`setAccountSoundEffects`。
- 推送/协作：`setPanel(panel)`、`broadcast(accountId,event,data)`、`pushState(accountId)`、`accountsChanged()`、`applyRoomMetaChange(source,patch,{skipSource})`（立即同步同房间本地账号）、`syncRoomNp(roomId)`、`rememberMusicShare(roomId,song)`、`findMusicShare(roomId,music)`。
- `listAccounts()` 每项：`id,type,label,name,icon,mode,loggedIn,inRoom,roomId,roomName,np,background,avatarPalette,soundEffects,unread,...`（见实现，保持面板字段兼容）。

## 数据文件（按账号 `data/accounts/<id>/`）
`memory.json`、`extra.json`、`banlist.json`、`colors.json`、`album-resume.json`、`session.json`（登录会话，敏感）、`chatlogs/index.json` + `chatlogs/room-<roomKey>.json`（旧 `chatlogs.json` 迁移为 `legacy.json`）、`music-favorites.json`、`music-history.json`；全局 `data/ai-presets.json`、`data/fonts/`、`data/logs/`、`data/watchdog-room.json`。
- `store.saveJSONFile` 原子写；聊天索引延迟 1500ms 保存；聊天记录具体按 `pushChatLog` → `accounts._onChatLogPushed` 更新索引并写盘（避免重复写）。
- `session.json` 存 cookie+profile，身份（名/tripcode hash/icon/device/language）不匹配自动忽略；`stop()` 保存。

## 不变量 / 常改点 / 坑
- 轮询状态 `pollState.status`：`green` 在线、`gray` 半静默/未知、`yellow`/`red` 等；`mode === 'offline'/'full'` 时 `_onlineStep` 不工作；半静默 `handleTalk(...,{recordOnly:true})` 只记录不触发。
- `next poll` 间隔最小 5000ms，`_onlineStep` 失败走 `_handleLoopError`：ROOM_HTML/LOUNGE_HTML 连续 3 次才重登；401/403 立即失效会话重登；不要随意把单次错误当离线。
- `processTalk` 的 self/历史/`user-profile` 丢弃、`seenTalkIds` 去重、`talk.id` 必填；历史加载跳过 `HISTORY_SKIP_TYPES`（join/leave/timeout/new-host/user-profile/room-profile/knock/player/alive/game_default/censor），但实时 `room-profile/new-description` 在 `processTalk` 开头即时处理。
- 改 `snapshot()` 字段要保持前端/模板兼容；`ai.apiKey` 只显示掩码（`••••xxxx`），绝不能泄漏完整值。
- 新账号运行数据文件/新平台全局文件需同步：`AccountManager.load/initRuntimes`、`store` 路径、`updater.copySensitiveInfo`（更新时保留）、`docs/dev/features/updater.md` 与 `how-to/release.md`。
- 验证：`node --check src/accounts.js` + `AccountManager({rootDir:临时目录})` + 假 config + `load()/initRuntimes()`（不 `startAll` 连网）测试 snapshot/广播/房间同步。
