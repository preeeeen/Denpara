# Denpara 符号索引（自动生成）

> 由 `tools/refresh-symbol-map.js` 扫描当前源码生成，**不要手改**；修改代码后重新运行工具即可。
> 行号只用于快速定位；文件变化后优先按符号名搜索。项目内命令：`node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md`。
> 查询（不要整读本文件）：`--symbol <名>` 或 `--file <相对路径>`，可加 `--json`；生成后用 `--check` 确认索引未过期。

## 文件概览

| 文件 | 行数 | 职责 |
|---|---:|---|
| `index.js` | 82 | 启动入口：加载配置 → AccountManager → PanelServer → startAll |
| `watchdog.js` | 217 | 守护进程：健康检查/崩溃重启/回房/单实例锁 |
| `src/accounts.js` | 4345 | AccountRuntime（账号运行时）+ AccountManager（多账号管理） |
| `src/ai.js` | 2219 | AIBrain：消息处理 / AI 对话 / 发送 / 记忆日结 / 指令 / 定时播报 |
| `src/banlist.js` | 398 | BanList 黑名单 + BanEnforcer 安保 |
| `src/colors.js` | 295 | 名字颜色映射与持久化 |
| `src/config.js` | 460 | 配置默认值 / deepMerge / 账号规范化 |
| `src/conn.js` | 446 | Socket.IO 实时连接封装（new-talk/rewind/控制事件） |
| `src/drrr.js` | 1476 | DRRR HTTP 客户端：登录/进房/大厅/发言/管理/房间设置/会话 |
| `src/hanconv.js` | 64 | 简繁转换 |
| `src/imagehost.js` | 780 | 图床适配：默认 Denpara 专用上传接口/自建接口、配置规范化与 URL 校验 |
| `src/lanshare.js` | 1093 | 局域网分享网关：独立内网端口 / 可选密码与会话 / 白名单反向代理与脱敏 |
| `src/members.js` | 241 |  |
| `src/music-library.js` | 175 | 收藏/历史音乐库条目规范化/迁移/去重纯函数（歌名+歌手身份、可选 ID 提示与 lastUrl 缓存） |
| `src/music-provider.js` | 319 | 官方音乐 Provider：网易/QQ 二维码登录态持久化、Socket RPC、过期清理与脱敏状态 |
| `src/music.js` | 4548 | MusicManager：搜索/点歌/官方补源/直链兜底/FM/专辑/播放确认 |
| `src/personal.js` | 26 | 个人化后端默认值（不要写死私人值） |
| `src/pow.js` | 266 | PoW 求解器与队列 |
| `src/presence.js` | 55 | PresenceDeduper 成员在场去重辅助 |
| `src/providers.js` | 280 | 多 AI Provider 适配（openai/anthropic/gemini/webhook/custom） |
| `src/proxy.js` | 337 |  |
| `src/room-actions.js` | 445 |  |
| `src/server.js` | 2311 | PanelServer：HTTP 静态资源/API/SSE/配置保存/更新路由 |
| `src/skins.js` | 428 | 皮肤包扫描/校验/静态资源解析（内置 src/skins + 用户 data/skins 文件夹或 zip） |
| `src/store.js` | 89 | JSON 原子持久化 / 路径 / debouncedSaver |
| `src/talk.js` | 545 | talk 规范化 / 系统文案本地化 / 原生命令解析 / URL/mention 工具 |
| `src/updater.js` | 797 | 在线更新：GitHub 分支版本检查 / ZIP 解压 / 敏感信息复制 / 程序替换 |
| `src/watch-search-sources.js` | 332 | 一起看搜索源配置与适配：苹果 CMS 直链源（B 站搜索已移除） |
| `src/watch-sync-server.js` | 1740 | 一起看视频独立同步服务：房间元数据/成员/SSE/聊天/时间接口与 DRRR 房间自动绑定（零依赖 CLI） |
| `src/watch.js` | 1183 | 一起看视频本地桥接：data/watch.json 配置/同步服务转发/本机媒体代理/B 站解析 |
| `src/public/app.js` | 12835 | 面板前端纯 JS：状态/SSE/渲染/配置/音乐/更新 |
| `src/public/temp-log-viewer.js` | 2022 | 临时聊天记录查看器（独立模块） |
| `src/public/watch-mse.js` | 643 | 一起看 B 站 DASH→MSE 轻量播放层（sidx 索引/单 video 双 SourceBuffer 分片加载/seek 与缓存回收） |
| `src/public/watch-together.js` | 7893 | 一起看视频前端独立模块（可拖动悬浮媒体框/正方形点播小框/跟随当前 DRRR 房间自动绑定/媒体同步） |
| `src/public/avatar-palettes.js` | 143 | 头像配色预设 |
| `src/public/drrr-avatars.js` | 48 | DRRR 原生头像 id → 离线 SVG 映射（drrr.com 官方头像） |
| `src/public/bot-commands.js` | 556 | Bot 指令触发词共享定义/解析/校验（UMD） |
| `src/public/bot-events.js` | 467 | Bot 自定义事件共享定义/校验/匹配/模板（UMD） |

## index.js

- 顶层函数/箭头函数：`consoleLine` L12 · `main` L17

## watchdog.js

- 顶层函数/箭头函数：`sleep` L27 · `log` L29 · `archiveLog` L36 · `rememberRoom` L50 · `recallRoom` L62 · `getState` L69 · `panelAlive` L78 · `joinRoom` L87 · `hasExited` L99 · `startClient` L103 · `mainLoop` L121

## src/accounts.js

- **class `AccountRuntime`** — L341

  `constructor` L349 · `_loadRoomLogs` L593 · `_saveChatIndexNow` L644 · `_scheduleSaveChatIndex` L654 · `_onChatLogPushed` L663 · `_isOptimisticEchoDuplicate` L686 · `_roomBucketKey` L713 · `_ensureRoomBucket` L719 · `_activateRoomBucket` L754 · `_pushRoomSwitchLog` L781 · `_beginRoomHistoryGate` L798 · `_appendSelfJoinLog` L832 · `_finalizeRoomHistory` L861 · `_historyGateActive` L879 · `_bufferLiveTalk` L884 · `_bumpUnread` L895 · `listHistoryRooms` L909 · `_logLine` L928 · `emit` L935 · `pushState` L940 · `_applyRoomMetaPatchToRoom` L945 · `_applyRoomMetaPatch` L1015 · `_applyNpObservation` L1032 · `_applyUserProfileTalk` L1075 · `_collectRewindNpCandidate` L1156 · `_markRoomConfirmed` L1171 · `_clearRoomVerifyTimer` L1183 · `_scheduleRoomVerify` L1191 · `_clearLocalRoomState` L1207 · `_handleRoomAbsent` L1233 · `_roomMetaPatchFromTalk` L1250 · `exactRoomId` L1306 · `colorRoomId` L1315 · `roomKey` L1321 · `_annotateTalk` L1325 · `pushSelfMusicShare` L1337 · `_recordMusicPlay` L1394 · `_recordNpHistory` L1425 · `addMusicFavorite` L1430 · `removeMusicFavorite` L1446 · `replayMusic` L1463 · `hydrateLibraryArtists` L1519 · `toTalk` L1555 · `setMode` L1567 · `_goFull` L1622 · `_goOffline` L1636 · `_newestTalkTime` L1662 · `_clearRuntimeTimers` L1672 · `_waitForNpChange` L1682 · `_resolveNpWaiters` L1696 · `_refreshLocalNpFreshness` L1709 · `_scheduleDriveRetry` L1717 · `_autoJoinRetryDelayMs` L1737 · `_checkScheduledTasks` L1745 · `_startScheduleTicker` L1760 · `_stopScheduleTicker` L1766 · `setPollIntervalMs` L1774 · `_is429Error` L1781 · `_noteSnapshotSuccess` L1788 · `_canAutoJoinNow` L1795 · `_enterRoomIdle` L1803 · `_resumeRoomIdle` L1825 · `_noteRoomAbsent` L1840 · `start` L1853 · `stop` L1875 · `destroy` L1889 · `requestRelogin` L1895 · `requestStart` L1923 · `_driveOnce` L1953 · `findRoomIdByName` L2010 · `_afterEnterRoom` L2017 · `_alignWelcomeRoom` L2060 · `_resetWelcomeRetry` L2075 · `_scheduleWelcomeRetry` L2083 · `_syncRoomWelcome` L2107 · `refreshRoomWelcome` L2186 · `refreshRoomForbiddenKeyword` L2206 · `_emitRoomWelcome` L2251 · `joinConfiguredRoom` L2270 · `_joinRoomShared` L2297 · `manualJoin` L2325 · `manualLeave` L2352 · `nativeLeave` L2374 · `rememberTalkId` L2386 · `_rememberUser` L2397 · `_findKnownUser` L2420 · `_mergeKnownUser` L2430 · `_enrichTalkUsers` L2448 · `_acceptOwnNativeEcho` L2474 · `_pushLocalSelfNotice` L2492 · `_presenceFamily` L2515 · `_presenceSubject` L2523 · `_markPresence` L2535 · `_presenceStateMap` L2541 · `_presenceSubjectKeys` L2553 · `_getPresenceState` L2562 · `_setPresenceState` L2572 · `_reconcilePresenceStates` L2580 · `_syncRoomUsersFromPresence` L2603 · `diffUsers` L2636 · `processTalk` L2650 · `_enrichMusicTalk` L2791 · `_loadRoomHistory` L2827 · `handleSocketTalk` L2900 · `handleSocketRewind` L2930 · `handleSocketControl` L2950 · `ensureSocket` L3040 · `refreshRoomSnapshot` L3064 · `_invalidateSessionForSnapshot` L3156 · `_handleSnapshotTransientFailure` L3163 · `_applyRoomSnapshot` L3182 · `_loginShared` L3302 · `_ensureLoggedIn` L3328 · `_ensureInRoom` L3350 · `_isActive` L3431 · `_mapLogEntry` L3434 · `formatLogEntry` L3466 · `_resolveHistoryBucket` L3469 · `recentHistory` L3485 · `getHistory` L3492 · `exportText` L3523 · `exportRich` L3560 · `snapshot` L3628

- **class `AccountManager`** — L3858

  `constructor` L3862 · `accountDataDir` L3876 · `load` L3879 · `_normalizeRoot` L3904 · `_migrateLegacy` L3928 · `saveConfig` L3960 · `setPanel` L3969 · `broadcast` L3971 · `pushState` L3975 · `accountsChanged` L3980 · `applyRoomMetaChange` L3991 · `listAccounts` L4009 · `reorderAccounts` L4040 · `markRead` L4056 · `setBackground` L4066 · `setAvatarPalette` L4077 · `setAccountSoundEffects` L4090 · `applyPollInterval` L4101 · `startNpHeartbeat` L4113 · `stopNpHeartbeat` L4121 · `_npHeartbeatTick` L4125 · `publishRoomNp` L4145 · `syncRoomNp` L4180 · `rememberMusicShare` L4214 · `findMusicShare` L4236 · `getRuntime` L4256 · `getAccountConfig` L4258 · `initRuntimes` L4261 · `_createRuntime` L4265 · `startAll` L4276 · `addAccount` L4281 · `removeAccount` L4310 · `setMode` L4322 · `stopAll` L4330

- 顶层函数/箭头函数：`sleep` L34 · `isOptimisticSelfEntry` L71 · `dedupeOptimisticEchoes` L80 · `nowTimeStr` L119 · `dayKeyOfLog` L124 · `fmtDayKeyCN` L136 · `makeId` L141 · `normMusicName` L146 · `npSigOf` L156 · `npTimeOf` L160 · `extractInRoomId` L165 · `musicEntryKey` L184 · `copyIfMissing` L188 · `roomLogFileName` L198 · `normalizeMode` L209 · `mapLogEntry` L215 · `isSyntheticChatLogEntry` L247 · `chatLogTs` L251 · `sortChatLogSegments` L257 · `mergeHistoryEntriesIntoChatLogs` L277 · `normalizeChatLogHistoryOrder` L302 · `isPristineDefaultChatPlaceholder` L3848

## src/ai.js

- **class `AIBrain`** — L64

  `constructor` L71 · `cfg` L144 · `aiEnabled` L145 · `profile` L146 · `members` L147 · `isWhitelisted` L152 · `resetInterjectActivity` L158 · `_pruneHumanMsgTimes` L163 · `_noteHumanMessage` L171 · `_humanMsgRate` L177 · `_activityFactor` L183 · `_effectiveInterjectChance` L193 · `masterTripcodes` L201 · `_roleLabelFrom` L207 · `_aiReplyAllowed` L212 · `_canReplyNow` L222 · `isMaster` L237 · `_configuredAis` L250 · `_activeAis` L267 · `_primaryAi` L270 · `_splitSystemMessages` L278 · `_chatOnce` L292 · `_limitReply` L329 · `_handleMasterCommand` L338 · `_muteCustomEvent` L369 · `_runCustomEvents` L383 · `_executeCustomEventAction` L447 · `_commandReplyText` L561 · `_commandFailureReplyText` L574 · `_sendCommandFailure` L592 · `_sendCommandResult` L612 · `_handoverHost` L626 · `_roomSetting` L652 · `_handleBanCommand` L683 · `_showBanList` L785 · `_roomBanned` L799 · `_resolveIdentity` L811 · `_lookupId` L820 · `enforceBanlist` L863 · `_execDevCommand` L868 · `saveConfigNow` L888 · `logLine` L895 · `setThought` L902 · `_isSpaceBroadcast` L909 · `_collapseSpaceBroadcasts` L914 · `pushChatLog` L937 · `setChatLogTarget` L985 · `markExtraDirty` L993 · `startSavers` L998 · `stopSavers` L1003 · `saveMemoryNow` L1007 · `_rememberEvent` L1010 · `_myNames` L1020 · `_mentionsMe` L1034 · `_cleanIncoming` L1040 · `handleTalk` L1047 · `_guardState` L1280 · `_guard` L1286 · `_executeGuardAction` L1308 · `_recordLeave` L1330 · `_checkRejoin` L1334 · `_queueAsk` L1346 · `_processQueue` L1359 · `_bufferChatMessage` L1371 · `getChatApiUrl` L1392 · `apiFetch` L1399 · `askAPI` L1425 · `_buildPrompt` L1521 · `_triggerBackgroundUpdates` L1535 · `_summarizeIfNeeded` L1573 · `_welcome` L1597 · `_farewell` L1629 · `_cleanReply` L1658 · `splitReply` L1668 · `sendSplitMessage` L1694 · `_selfProfile` L1707 · `_prunePendingNative` L1717 · `_dropPendingNative` L1724 · `claimNativeEcho` L1733 · `_sendNativeCommand` L1756 · `sendAsBot` L1807 · `sendMeAsBot` L1885 · `_renderSchedule` L1910 · `_nextScheduleAt` L1924 · `_resolveHourlyStyle` L1938 · `checkHourlyBroadcast` L1946 · `diaryEnabled` L1984 · `diaryTime` L1989 · `hasDiary` L2001 · `_replaceDated` L2006 · `_chatLogDates` L2014 · `_buildDayTranscript` L2027 · `triggerDailySummary` L2058 · `checkMissingDiaries` L2142 · `checkMissingDiariesIfDue` L2172 · `checkDailySummary` L2193 · `clearMemory` L2206

- **class `DrrrAIError`** — L2217
- 顶层函数/箭头函数：`resolveAlias` L35 · `escapeHtml` L49 · `nowTime` L53 · `nowDate` L54 · `normalizeChatLogText` L59

## src/banlist.js

- **class `BanList`** — L24

  `constructor` L28 · `reload` L37 · `save` L61 · `remember` L71 · `findNameById` L85 · `findIdByName` L90 · `_push` L100 · `add` L119 · `addUser` L139 · `removeUser` L168 · `remove` L192 · `has` L211 · `lines` L221 · `setFromLines` L226 · `snapshot` L246 · `size` L255

- **class `BanEnforcer`** — L280

  `constructor` L290 · `isWhitelisted` L304 · `isHost` L309 · `hits` L316 · `findUser` L329 · `scan` L346 · `banUser` L372

- 顶层函数/箭头函数：`isUserId` L13 · `nameOf` L16 · `nameKey` L19 · `whitelistMatches` L264 · `isWhitelisted` L274

## src/colors.js

- **class `NameColors`** — L122

  `constructor` L124 · `_normalizeAll` L135 · `_normalizeRoom` L139 · `_room` L193 · `keyOf` L204 · `_markDirty` L214 · `flush` L221 · `assign` L235 · `roomColors` L275

- 顶层函数/箭头函数：`clamp` L37 · `hexToHsl` L39 · `hslToHex` L61 · `hashHue` L79 · `iconBaseColor` L89 · `variantColor` L110

## src/config.js

- 顶层函数/箭头函数：`normalizeAvatarPalette` L14 · `normalizeAccountMode` L20 · `normalizePollIntervalMs` L29 · `defaultAccountInfo` L35 · `defaultRoom` L39 · `defaultMusic` L44 · `defaultBackground` L49 · `normalizeHex` L61 · `normalizeComposeMode` L69 · `nextComposeMode` L74 · `normalizeHourlyStyle` L82 · `normalizeBackground` L90 · `defaultBotAI` L114 · `defaultChatAI` L161 · `normalizeAiEntry` L177 · `normalizeAiList` L199 · `normalizeStringList` L219 · `defaultBotAccount` L229 · `defaultChatAccount` L246 · `defaultRootConfig` L262 · `deepMerge` L284 · `normalizeAccountConfig` L306

## src/conn.js

- **class `DrrrSocket`** — L16

  `constructor` L24 · `onEvent` L53 · `emitEvent` L60 · `_t` L66 · `_debugPacket` L69 · `start` L77 · `stop` L91 · `updateLastTime` L101 · `_loop` L106 · `_wsSession` L139 · `_session` L255 · `_open` L284 · `_poll` L300 · `_send` L315 · `_req` L326 · `_handle` L338 · `_dispatch` L384


## src/drrr.js

- **class `DrrrError`** — L81

  `constructor` L82

- **class `CookieJar`** — L89

  `constructor` L90 · `absorb` L91 · `header` L103 · `hasSession` L106 · `clear` L107

- **class `DrrrClient`** — L110

  `constructor` L120 · `_sessionIdentity` L143 · `saveSession` L154 · `restoreSession` L181 · `setDevice` L206 · `_fetch` L213 · `_text` L228 · `_sleep` L230 · `_parseHomeChallenge` L233 · `login` L256 · `_loginRound` L291 · `ensureSession` L399 · `loungeJSON` L407 · `getLoungeChallenge` L430 · `joinRoom` L441 · `createRoom` L507 · `leaveRoom` L552 · `roomJSON` L561 · `_isTransientRoomError` L591 · `_roomJSONRetry` L607 · `roomState` L630 · `_roomStateRetry` L657 · `_sentAlready` L678 · `_postRoom` L710 · `playMusic` L797 · `enqueueMusic` L835 · `sendMessage` L885 · `noteSelfEcho` L902 · `_normSendText` L916 · `_nativeEchoMatches` L923 · `_sentCount` L933 · `_waitForSent` L971 · `_sendRetryAfterMs` L991 · `_sendMessageReliable` L1009 · `sendMe` L1139 · `kick` L1145 · `ban` L1146 · `unban` L1147 · `handover` L1149 · `_applyLocalHostAfterHandover` L1162 · `unbanUser` L1210 · `updateRoom` L1224 · `_roomUpdateApplied` L1373 · `_mod` L1409 · `_modVerifyApplied` L1426 · `findUser` L1466 · `currentRoom` L1473

- 顶层函数/箭头函数：`normalizeDevice` L43 · `isTransientNetworkError` L49 · `isTransientHttpStatus` L59 · `parseRetryAfterMs` L65

## src/hanconv.js

- 顶层函数/箭头函数：`convert` L45 · `toTraditional` L49 · `toSimplified` L50 · `variants` L55

## src/imagehost.js

- **class `ImageHost`** — L506

  `constructor` L511 · `cfg` L519 · `status` L521 · `_loadCache` L534 · `_cacheGet` L544 · `_cachePut` L552 · `decodeDataUrl` L570 · `upload` L590 · `uploadFromDataUrl` L676 · `uploadFromLocalPath` L699 · `test` L746

- 顶层函数/箭头函数：`decompressLimited` L28 · `sniffImage` L61 · `skipGifSubBlocks` L76 · `gifFrameCount` L88 · `normalizeQqCacheCandidate` L125 · `isAllowedQqCachePath` L143 · `resolveQqCacheImagePath` L149 · `looksLikeImageUrl` L158 · `isLegacy2o7Url` L175 · `normalizeImageHostConfig` L181 · `imageHostPublicView` L236 · `normalizeImageHostRoot` L259 · `pickPath` L308 · `isHttpUrl` L318 · `findFirstHttp` L323 · `extractUrlFromResponse` L337 · `buildDirectUrl` L361 · `isPrivateAddress` L378 · `assertUploadUrl` L396 · `httpRequestOnce` L410 · `isTransientStatus` L441 · `httpRequest` L446 · `buildMultipartBody` L468 · `tryJson` L486 · `resolvePlaceholders` L494

## src/lanshare.js

- **class `LanShareServer`** — L397

  `constructor` L411 · `_setPasswordCred` L442 · `_setCredential` L446 · `exportCredential` L456 · `_verifyPassword` L461 · `setPassword` L471 · `disablePassword` L479 · `passwordEnabled` L486 · `start` L490 · `stop` L530 · `status` L551 · `kickSession` L569 · `kickAll` L576 · `_log` L584 · `_url` L588 · `_resolveHost` L594 · `_originAllowed` L610 · `_json` L620 · `_sendLogin` L634 · `_cookies` L647 · `_clientIp` L649 · `_getSession` L655 · `_isAuthenticated` L665 · `_setSessionCookie` L670 · `_clearSessionCookie` L674 · `_isAllowed` L678 · `_postActionAllowed` L695 · `_handle` L719 · `_handleAuth` L773 · `_proxy` L823 · `_relayResponse` L870

- 顶层函数/箭头函数：`shutdown` L1065

## src/members.js

- 顶层函数/箭头函数：`cleanName` L20 · `cleanTripcode` L24 · `normalizeTagList` L28 · `memberIdentityKey` L40 · `sanitizeMembers` L48 · `validateMembers` L80 · `memberHasTag` L132 · `hasMemberTag` L148 · `isMasterUser` L153 · `isProtectedUser` L158 · `canUseMusic` L164 · `canAiReply` L171 · `userFromTalk` L178 · `mergeMembers` L187 · `membersFromLegacy` L195

## src/music-library.js

- 顶层函数/箭头函数：`cleanText` L8 · `libraryNormText` L13 · `libraryArtistText` L18 · `librarySongKey` L28 · `splitCombinedSongName` L37 · `normalizeStoredUrl` L47 · `normalizeLibraryEntry` L63 · `mergeLibraryEntry` L101 · `normalizeMusicLibrary` L126 · `cloneLibraryEntry` L158

## src/music-provider.js

- **class `MusicProviderError`** — L17

  `constructor` L18

- **class `MusicProvider`** — L47

  `constructor` L48 · `_authPath` L62 · `_load` L66 · `_save` L78 · `publicStatus` L98 · `isLoggedIn` L107 · `onSocketConnected` L114 · `onSocketDisconnected` L126 · `close` L130 · `_requireSocket` L135 · `_emitAndWait` L141 · `_settleError` L164 · `_settleEvent` L170 · `_handleEvent` L176 · `_setNetease` L226 · `_setQq` L235 · `startNeteaseLogin` L244 · `startQqLogin` L261 · `requestNeteaseSong` L279 · `requestQqSong` L297

- 顶层函数/箭头函数：`safeMessage` L25 · `qrDataUrl` L34

## src/music.js

- **class `MusicManager`** — L1716

  `constructor` L1717 · `_notify` L1787 · `_commandReplyText` L1795 · `_sendCustomCommandReply` L1809 · `_commandFailureReplyText` L1826 · `_sendCommandFailure` L1845 · `cfg` L1869 · `fmRoamAllowed` L1875 · `_allowSongRequest` L1880 · `fmStatus` L1898 · `_thirdPartyEnabled` L1912 · `_playOfficialOnly` L1917 · `_hasAnonymousFullPlayback` L1964 · `_tryOfficialFull` L1988 · `play` L2049 · `_playInner` L2062 · `_playCandidates` L2230 · `_probeReplayUrl` L2305 · `replayLibrarySong` L2317 · `_replayByLibrarySearch` L2377 · `_currentNp` L2435 · `_cachedNp` L2440 · `_npSig` L2445 · `_npMatches` L2451 · `_awaitNpChangeLocal` L2463 · `_awaitNpChange` L2477 · `_confirmPlay` L2486 · `_findQqEquivalents` L2520 · `queueStatus` L2526 · `resetRoomQueue` L2549 · `_pushQueueState` L2574 · `observeRoomTalk` L2580 · `observeCurrentNp` L2593 · `_registerReservation` L2611 · `_removeReservation` L2626 · `_matchReservation` L2632 · `_waitQueueEcho` L2643 · `_resolveQueueWaiter` L2654 · `_queueItemFromMusic` L2663 · `_observeQueueAdd` L2682 · `_observeQueueMeta` L2705 · `_observeQueueSystem` L2713 · `_handleCurrentMusic` L2745 · `_noteQueueAttempt` L2787 · `_pruneQueueLedger` L2817 · `_findLedgerByUid` L2830 · `_markLedgerStarted` L2839 · `_markLedgerStartedByUid` L2849 · `_queueRetryState` L2853 · `_queueRetryAllowed` L2861 · `_markQueueRetryAttempt` L2865 · `_retryCount` L2869 · `_triedQueueTargets` L2873 · `_pickMissingInfoLedger` L2881 · `_observeQueueFailure` L2903 · `_warnDeferredReAdd` L2973 · `_scheduleSameSongRetry` L2984 · `_removeFailedMirrorItem` L2998 · `_performSameSongRetry` L3007 · `_findAlternateQueueTarget` L3056 · `_clearQueueFailureTimers` L3172 · `_clearFmFailureWatch` L3179 · `_cancelPendingQueueRetries` L3186 · `_onQueueSkipObserved` L3193 · `_onDeferredMusicStarted` L3200 · `_isSongPendingOrDeferred` L3225 · `_armFmFailureWatch` L3234 · `_runFmFailureWatch` L3248 · `_fmRecoverAfterFailure` L3261 · `_serializeEnqueue` L3312 · `_withUserEnqueue` L3318 · `enqueueQuery` L3323 · `enqueueSong` L3328 · `enqueueLibrarySong` L3333 · `_enqueueSongNow` L3338 · `_enqueueLibraryNow` L3347 · `_providerFullUrl` L3370 · `_resolveQueueTarget` L3398 · `_enqueueByPageCandidate` L3458 · `_enqueueByQuery` L3516 · `_enqueueFmSong` L3593 · `skipRoomQueue` L3600 · `clearRoomQueue` L3613 · `_onPlayed` L3628 · `_rememberFmSong` L3641 · `_clearFmTimer` L3649 · `_fmSeedFromNp` L3656 · `_observeFmNp` L3674 · `_scheduleFmCheck` L3700 · `_announceFm` L3719 · `_queueHasPending` L3732 · `_fmNext` L3736 · `startFm` L3782 · `stopFm` L3813 · `quickPlayAlbum` L3838 · `_startAlbumTimer` L3877 · `_stopAlbumTimer` L3884 · `_saveAlbumState` L3889 · `_loadAlbumState` L3905 · `_clearAlbumState` L3909 · `resumeAlbum` L3914 · `stopAlbum` L3944 · `_albumIsOther` L3959 · `_albumPlayNext` L3966 · `_albumTick` L4026 · `handleChat` L4060 · `quickPlay` L4210 · `_quickPlayInner` L4220 · `nowPlaying` L4440

- 顶层函数/箭头函数：`stripEm` L56 · `baseName` L59 · `normText` L64 · `jget` L72 · `cleanKeyword` L81 · `tokenize` L89 · `isVersionToken` L101 · `looksLikeVersion` L106 · `splitArtists` L116 · `nameConsistent` L123 · `variantTag` L133 · `versionConsistent` L141 · `artistConsistent` L149 · `charOverlap` L157 · `songPop` L167 · `buildArtistIndex` L174 · `buildTitleStats` L183 · `candidateKey` L201 · `artistContains` L207 · `queryTitleRelated` L216 · `stripOriginalIntent` L237 · `queryWantsOriginal` L241 · `queryWantsVariant` L245 · `isCoverTitle` L251 · `isLiveOrAccompaniment` L256 · `queryWantsLive` L263 · `wantsCover` L267 · `titleCore` L273 · `matchInfo` L282 · `scoreMatch` L432 · `qqSearchSongsRaw` L437 · `qqSongToStandard` L444 · `resolveQQAnonymous` L461 · `resolveQQ` L494 · `normalizeNeteaseSong` L517 · `detailCacheGet` L550 · `detailCacheSet` L557 · `applyDetail` L566 · `fetchSongDetails` L601 · `enrichSongs` L625 · `getNeteaseDuration` L661 · `cachedProbe` L671 · `cacheProbe` L679 · `checkOuterUrl` L689 · `anonymousUrlProbe` L727 · `probeNetease` L754 · `resolveNetease` L791 · `probeAudioUrl` L803 · `probeReplayUrl` L847 · `playedAudioUrlOf` L855 · `normalizeAudioUrl` L864 · `assessPlaybackCompleteness` L878 · `resolveIcu` L898 · `icuCandidates` L944 · `resolveGd` L952 · `gdCandidates` L996 · `neCacheGet` L1012 · `neCacheSet` L1019 · `searchNeteaseDirect` L1027 · `searchNetease` L1061 · `searchAlbums` L1074 · `normalizeAlbumSong` L1113 · `getAlbumTracks` L1126 · `searchQQ` L1157 · `searchSongsPage` L1164 · `rankSongs` L1181 · `pickNeteaseCandidates` L1202 · `qqEquivalentCandidates` L1217 · `findQqEquivalents` L1236 · `findNeteaseByArtist` L1258 · `filterArtistMatches` L1313 · `filterLibrarySongMatches` L1323 · `parseProxyStr` L1342 · `queryWinSystemProxy` L1350 · `getProxyAddr` L1364 · `proxiedGet` L1376 · `fmSongTitle` L1411 · `fmArtistTokens` L1417 · `fmHistoryKeys` L1429 · `fmSongSeen` L1448 · `pickFromPool` L1462 · `artistOverlap` L1472 · `searchPlaylists` L1481 · `getPlaylistTracks` L1486 · `getPlaylistSimilar` L1493 · `getFmNextSong` L1533 · `neteaseOuterUrl` L1622 · `qqPageUrl` L1623 · `normQueueSource` L1626 · `queueArtistText` L1634 · `queueSongTitle` L1649 · `queueMusicMatches` L1653 · `queuePageUrlForSong` L1666 · `queueSongIdentity` L1684 · `queueIdentityKey` L1702 · `queueSongsSame` L1709 · `pickCoverCandidate` L4451 · `resolveSongCover` L4475

## src/pow.js

- 顶层函数/箭头函数：`sha256hex` L12 · `_validate` L16 · `defaultThreads` L28 · `solvePoW` L39 · `enqueuePow` L93 · `pumpPowQueue` L114 · `runPowJob` L142 · `solvePoWAsync` L156 · `buildAnswer` L256

## src/presence.js

- **class `PresenceDeduper`** — L7

  `constructor` L12 · `_key` L18 · `isDuplicate` L25 · `mark` L32 · `forget` L45 · `clear` L50


## src/providers.js

- 顶层函数/箭头函数：`expandEnv` L13 · `requestJson` L30 · `contentToText` L51 · `appendPath` L64 · `getPath` L71 · `renderTemplate` L82 · `hasHeader` L99 · `openaiChat` L103 · `anthropicChat` L131 · `geminiChat` L170 · `webhookChat` L208 · `loadCustomAdapter` L250 · `callProvider` L263

## src/proxy.js

- 顶层函数/箭头函数：`normalizeProxyMode` L17 · `normalizeProxyConfig` L23 · `parseProxyUrl` L29 · `maskProxyUrl` L47 · `restoreMaskedProxyUrl` L58 · `mergeNoProxy` L75 · `parseWindowsProxyReg` L94 · `parseMacProxyOutput` L124 · `envProxy` L149 · `detectSystemProxy` L159 · `isProxyRuntimeSupported` L179 · `resolveProxyEnv` L183 · `applyProxy` L211 · `getProxyStatus` L277 · `publicProxyView` L285 · `validateProxyPatch` L311

## src/room-actions.js

- **class `RoomActions`** — L27

  `constructor` L39 · `_ok` L53 · `_fail` L57 · `_publicTarget` L61 · `_notifyChanged` L66 · `_currentRoom` L70 · `_roomUsers` L74 · `isHost` L81 · `roomBanned` L89 · `findRoomUser` L102 · `resolveIdentity` L119 · `_targetInfo` L156 · `_protectReason` L195 · `_protectFail` L204 · `_mapClientError` L211 · `_normalizeRoomPatch` L223 · `updateRoom` L269 · `_appliedRoomFields` L294 · `_banCooldownKey` L322 · `_banCooldownActive` L326 · `_touchBanCooldown` L332 · `kickMember` L337 · `banRoomMember` L359 · `unbanRoomMember` L389 · `transferHost` L413

- 顶层函数/箭头函数：`cleanText` L19 · `userKey` L23

## src/server.js

- **class `PanelServer`** — L86

  `constructor` L93 · `start` L135 · `stop` L148 · `_lanShareCfg` L160 · `_panelActualPort` L178 · `_lanShareStatus` L186 · `_syncLanShare` L203 · `_applyLanShareRuntime` L209 · `_saveLanShare` L240 · `broadcast` L274 · `broadcastAll` L296 · `isWatched` L304 · `_json` L311 · `_body` L317 · `_bodyLimited` L330 · `_isLocalRequest` L353 · `_spawnUpdateRestartHelper` L359 · `_exitForUpdate` L400 · `_static` L410 · `_htmlAttr` L433 · `_serveIndex` L440 · `_serveSkinAsset` L462 · `_fontsDir` L492 · `_fontsManifestFile` L495 · `_loadFontsManifest` L498 · `_saveFontsManifest` L510 · `_fontListPublic` L513 · `_fontFamilyId` L516 · `_rt` L524 · `_route` L531 · `_presetsFile` L1598 · `_loadAiPresets` L1602 · `_saveAiPresets` L1607 · `_presetSummary` L1611 · `_roomPresetsFile` L1630 · `_isRoomHost` L1634 · `_normalizeRoomPresetInput` L1639 · `_normalizeRoomPresetRecord` L1665 · `_loadRoomPresets` L1678 · `_saveRoomPresets` L1692 · `_roomPresetSummary` L1696 · `_botPresetsFile` L1709 · `_loadBotPresets` L1713 · `_saveBotPresets` L1718 · `_botPresetSummary` L1722 · `_prepareBotPreset` L1759 · `_preparePresetAi` L1913 · `_applySave` L1991

- 顶层函数/箭头函数：`mergeImageHostConfig` L33

## src/skins.js

- **class `SkinStore`** — L161

  `constructor` L167 · `ensureUserDir` L177 · `_listEntries` L184 · `_addPack` L193 · `_ensureZipPack` L264 · `_cleanupZipCache` L309 · `scan` L330 · `clientView` L369 · `resolveAsset` L394

- 顶层函数/箭头函数：`normalizeManifestText` L86 · `normalizeRelativePath` L93 · `normalizeSkinManifest` L106 · `findPackRoot` L147

## src/store.js

- 顶层函数/箭头函数：`ensureDir` L14 · `resolveFile` L17 · `accountDir` L23 · `legacyDataDir` L29 · `loadJSONFile` L31 · `saveJSONFile` L40 · `loadJSON` L53 · `saveJSON` L59 · `debouncedSaver` L65

## src/talk.js

- 顶层函数/箭头函数：`nameOf` L7 · `normalizeUserRef` L19 · `parseDrrrCommand` L47 · `mentionOf` L67 · `musicArtistText` L74 · `musicDisplayLabel` L85 · `playlistNameOf` L95 · `trimUrlTail` L102 · `isImageUrl` L126 · `extractImageUrl` L149 · `normalizeAttachmentUrl` L164 · `findMentionIds` L180 · `musicEventText` L196 · `roomProfileFields` L217 · `roomProfileSummary` L225 · `localizeEventText` L239 · `buildDisplayMessage` L312 · `targetNameFromTalk` L379 · `descriptionFromTalk` L394 · `normalizeTalk` L407 · `rawLogMessage` L494 · `formatLogMessage` L503

## src/updater.js

- **class `Updater`** — L345

  `constructor` L346 · `_setState` L372 · `_readRecord` L374 · `getCurrentVersion` L381 · `getStatus` L383 · `markRestarting` L398 · `_request` L400 · `_httpError` L409 · `_requestRetry` L426 · `_fetchBranches` L439 · `_parseBranchPackageText` L461 · `_fetchBranchPackage` L469 · `_parseUpdateNotesText` L501 · `_fetchBranchUpdateNotes` L509 · `_check` L541 · `checkForUpdates` L584 · `_downloadArchive` L608 · `_validateExtracted` L625 · `_activateProgram` L640 · `_writeRecord` L698 · `installUpdate` L705 · `_install` L713

- 顶层函数/箭头函数：`parseSemver` L32 · `normalizeVersion` L47 · `compareVersions` L54 · `versionFromBranch` L90 · `cleanBase` L99 · `validRepo` L100 · `readPackageJson` L101 · `readCurrentVersion` L110 · `extractZipBuffer` L124 · `locatePackageRoot` L196 · `syntaxCheckTree` L204 · `isSensitiveRootName` L233 · `isInsideDir` L236 · `sha256File` L240 · `copyFileVerified` L245 · `copyFileBestEffort` L261 · `copySensitiveInfo` L282

## src/watch-search-sources.js

- 顶层函数/箭头函数：`decodeEntities` L94 · `cleanSearchText` L109 · `normalizeMediaUrl` L114 · `normalizePlayUrl` L123 · `listWatchSearchSources` L128 · `getWatchSearchSource` L134 · `parseApplePlayUrls` L145 · `parseAppleSearch` L180 · `searchWatchSource` L222 · `extractM3u8FromText` L252 · `extractM3u8FromValue` L265 · `resolveWatchSearchSource` L305

## src/watch-sync-server.js

- **class `WatchSyncServer`** — L312

  `constructor` L346 · `start` L399 · `stop` L440 · `url` L470 · `status` L477 · `_log` L488 · `_clientIp` L495 · `_rateAllow` L504 · `_sweepRateBuckets` L517 · `_sendRateLimited` L524 · `_totalMembers` L528 · `_newRoomId` L536 · `_createRoomRecord` L544 · `_getRoom` L576 · `_newMember` L580 · `_markDirty` L598 · `_broadcast` L600 · `_broadcastState` L608 · `_broadcastMembers` L613 · `_sendRole` L619 · `_clearWaitTimer` L631 · `_clearStartTimer` L639 · `_onlineCount` L647 · `_allOnlineReady` L653 · `_cancelWaiting` L664 · `_scheduleWaitTimeout` L675 · `_beginWaiting` L684 · `_armWaitStart` L704 · `_releaseWaitStart` L729 · `_handleWaitTimeout` L749 · `_maybeArmWaiting` L767 · `_setMemberReady` L778 · `_transferHost` L801 · `_clearRoomVideo` L829 · `_removeMember` L852 · `_handle` L875 · `_handleCreate` L965 · `_handleDrrrEnter` L991 · `_handleDrrrPeek` L1021 · `_handleJoin` L1061 · `_joinRoom` L1066 · `_handleLeave` L1115 · `_handleKick` L1132 · `_handleHeartbeat` L1160 · `_handleReady` L1180 · `_handleChat` L1198 · `_handleState` L1225 · `_handlePlaylistAppend` L1378 · `_handleStream` L1410 · `_sweep` L1473 · `_saveSnapshot` L1516 · `_loadSnapshot` L1546

- 顶层函数/箭头函数：`safeJsonStringify` L71 · `makeRoomId` L75 · `makeMemberId` L79 · `makeSecret` L83 · `deriveDrrrRoomId` L88 · `normalizeBasePath` L94 · `tokenMatches` L106 · `cleanText` L115 · `cleanName` L123 · `cleanTitle` L127 · `clampPosition` L131 · `clampRate` L137 · `sanitizeVideo` L144 · `decodeURIComponentSafe` L175 · `sanitizePlaylist` L179 · `samePlaylistVideo` L190 · `readBody` L198 · `readJsonBody` L221 · `sendJson` L242 · `sendSseHead` L254 · `sseSend` L265 · `publicMember` L271 · `publicState` L275 · `createWatchSyncServer` L1612 · `parseCli` L1618 · `cliHelp` L1664 · `runCli` L1688

## src/watch.js

- **class `WatchBridge`** — L484

  `constructor` L493 · `_initLockedConfig` L509 · `_log` L529 · `_loadConfig` L533 · `_saveConfig` L564 · `_statePayload` L578 · `handle` L595 · `_handleConnect` L656 · `_proxySync` L686 · `_refererFor` L765 · `_handleProxy` L773 · `_pipeMedia` L792 · `_handleSearch` L846 · `_handleSearchParse` L864 · `_fetchText` L895 · `_fetchJson` L915 · `_expandB23` L940 · `_fetchDanmaku` L957 · `_handleDanmaku` L998 · `_resolveBilibiliPgcEp` L1022 · `_resolveBilibiliPgcPlay` L1048 · `_handleResolve` L1079

- 顶层函数/箭头函数：`makeBuvid3` L73 · `isBilibiliHost` L80 · `safeJson` L95 · `cleanToken` L107 · `readBody` L111 · `readJson` L134 · `parseHttpUrl` L146 · `ipv4Parts` L158 · `isPrivateIPv4` L166 · `normalizeIpString` L183 · `isPrivateIp` L192 · `assertPublicUrl` L206 · `extractBvidFromText` L240 · `normMediaUrl` L246 · `qualityLabel` L253 · `parseBilibiliView` L258 · `pickDashAudio` L281 · `parseByteRange` L292 · `dashMseMeta` L302 · `parseBilibiliPlayUrl` L319 · `decodeXmlText` L426 · `parseBilibiliDanmakuXml` L448

## src/public/app.js

- 顶层函数/箭头函数：`$` L7 · `esc` L8 · `toast` L13 · `apiGet` L21 · `post` L31 · `accountUrl` L45 · `sleep` L50 · `normalizeComposeMode` L131 · `normalizeScheduleStyle` L136 · `nextComposeMode` L141 · `composeModeFromState` L145 · `scheduleStyleFromState` L150 · `renderComposeModeButton` L155 · `allThemes` L200 · `themeById` L203 · `savedThemeId` L208 · `applyTheme` L215 · `syncThemePicker` L223 · `renderThemePicker` L231 · `renderSkinPackHint` L257 · `ensureSkinStylesheets` L268 · `refreshSkins` L290 · `legacyIdbOpen` L332 · `legacyIdbAll` L344 · `legacyIdbDelete` L354 · `arrayBufferToBase64` L364 · `legacyFontBuffer` L373 · `sniffFontExt` L379 · `fetchFontBuffer` L388 · `registerFontFace` L393 · `migrateLegacyFonts` L402 · `loadImportedFonts` L431 · `currentFontSettings` L472 · `applyFontSettings` L484 · `renderFontList` L504 · `bindAppearance` L568 · `avatarShadowFor` L744 · `avatarPaletteOf` L750 · `avatarGradientOf` L758 · `useDenparaAvatarEnabled` L763 · `nativeAvatarForChat` L767 · `normMode` L780 · `accountById` L784 · `accountLabelOf` L787 · `hexToRgb` L793 · `rgbHex` L798 · `pickHex` L801 · `watermarkColor` L806 · `themeBgHex` L812 · `normalizeBg` L819 · `applyChatBackground` L839 · `applyChatBgForCurrentAccount` L866 · `applyAccounts` L872 · `notifyWatchIconContext` L882 · `loadAccounts` L888 · `markAccountRead` L894 · `finishAccountDrag` L903 · `bindAccountDrag` L934 · `replayAcctPop` L967 · `renderAccounts` L974 · `closeCtxMenu` L1090 · `openCtxMenu` L1094 · `openAccountMenu` L1120 · `toggleAccountSound` L1145 · `openAvatarPaletteModal` L1160 · `openBackgroundModal` L1342 · `setAccountMode` L1444 · `renameAccount` L1452 · `removeAccount` L1462 · `openAddAccountModal` L1475 · `parseLoginNameInput` L1523 · `loginIconLabel` L1532 · `updateLoginAvatarPreview` L1538 · `renderLoginIconGrid` L1573 · `bindLoginGate` L1619 · `showLoginGate` L1681 · `hideLoginGate` L1692 · `switchAccount` L1698 · `updateDmChip` L1721 · `clearDmTarget` L1733 · `enterDm` L1737 · `insertMention` L1746 · `chatQuoteEnabled` L1766 · `formatQuoteLines` L1775 · `insertQuoteIntoComposer` L1782 · `quoteTalkFromBubble` L1807 · `handleChatQuoteCopy` L1836 · `hideMentionPopup` L1859 · `mentionQueryAtCaret` L1869 · `mentionMembers` L1885 · `positionMentionPopup` L1912 · `paintMentionActive` L1932 · `updateMentionPopup` L1943 · `chooseMention` L2001 · `moveMentionActive` L2017 · `imeNowMs` L2029 · `bindImeGuard` L2032 · `imeEventComposing` L2040 · `imeEnterAction` L2050 · `bindMentionPopup` L2057 · `resetMsgHistory` L2114 · `rememberSelfTalkText` L2119 · `collectOwnMessageHistory` L2124 · `setComposerHistoryValue` L2149 · `composerHistoryUp` L2157 · `composerHistoryDown` L2173 · `canStartComposerHistory` L2190 · `resetTalkViewOnly` L2199 · `resetViewState` L2220 · `connectSoundStream` L2251 · `connectStream` L2270 · `clearRoomLoading` L2380 · `renderRoomSwitchPlaceholder` L2385 · `finishRoomHistoryLoad` L2411 · `loadHistory` L2417 · `refreshState` L2470 · `onState` L2478 · `hostEditingIn` L2578 · `renderTopRoom` L2582 · `renderRoomInfo` L2601 · `beginHostEdit` L2644 · `memberAction` L2715 · `copyText` L2728 · `fallbackCopy` L2736 · `renderHostOptions` L2744 · `hostGreetingKey` L2760 · `renderHostGreeting` L2767 · `onWelcomeDraftInput` L2821 · `hostForbiddenKey` L2831 · `renderHostForbidden` L2838 · `onForbiddenDraftInput` L2896 · `refreshHostForbiddenOnOpen` L2911 · `refreshHostWelcomeOnOpen` L2947 · `renderMembers` L2979 · `isMobileSideLayout` L3090 · `deviceText` L3103 · `deviceIcon` L3109 · `fmtTalkTime` L3114 · `dayKeyOfTs` L3123 · `fmtChatDate` L3131 · `renderDateSep` L3138 · `refreshDateSeparators` L3149 · `colorForUser` L3163 · `readableOn` L3176 · `recolorChatNames` L3184 · `trimUrlTail` L3222 · `isImageUrl` L3241 · `appendChatTextInline` L3257 · `imageViewerApply` L3323 · `imageViewerZoom` L3333 · `imageViewerActual` L3341 · `closeImageViewer` L3350 · `imageViewerKey` L3359 · `openImageViewer` L3369 · `isSysNameBoundary` L3486 · `isRealSysName` L3489 · `resolveSysUserInfo` L3494 · `collectSysActors` L3522 · `ensureSysUserCard` L3548 · `closeSysUserCard` L3585 · `isSelfChatUser` L3594 · `banlistHasChatUser` L3602 · `memberCleanText` L3612 · `memberCleanTripcode` L3613 · `memberNormalizeTags` L3614 · `memberIdentityKey` L3618 · `memberCloneList` L3624 · `stateMembers` L3631 · `memberMatchesUser` L3635 · `memberHasAnyTag` L3649 · `chatUserHasMemberTag` L3655 · `chatUserWhitelisted` L3658 · `chatUserMatches` L3661 · `chatUserInRoom` L3666 · `chatUserIsHost` L3672 · `chatUserIsMaster` L3676 · `buildChatUserTags` L3682 · `syncBanlistFromShortcut` L3702 · `viewChatUserHistory` L3745 · `addChatUserToBlacklist` L3754 · `removeChatUserFromBlacklist` L3780 · `toggleChatUserWhitelist` L3800 · `setChatUserMaster` L3843 · `showSysUserCard` L3874 · `toggleSysUserCard` L4018 · `makeSysUserNameEl` L4022 · `songPopupInfo` L4046 · `closeSongPopup` L4083 · `positionSongPopup` L4088 · `setSongPopupCover` L4104 · `openSongPopup` L4120 · `handleSongPopupEscape` L4225 · `repositionSongPopup` L4228 · `decorateMusicSongLink` L4245 · `appendInteractiveSysText` L4278 · `talkNameOf` L4323 · `talkMentionOf` L4329 · `talkPlaylistName` L4334 · `talkMusicLabel` L4339 · `talkMusicEventText` L4351 · `localizeTalkEventText` L4370 · `finalizeTalkMessage` L4418 · `fromLiveTalk` L4441 · `fromHistoryItem` L4463 · `renderTalkNode` L4488 · `talksAtBottom` L4669 · `scrollTalksToBottom` L4674 · `scrollTalksToLatest` L4682 · `readChatScrollMemory` L4692 · `saveChatScrollPosition` L4698 · `restoreChatScrollPosition` L4717 · `scrollTalksToEarliest` L4737 · `soundFxEnabled` L4760 · `knockSoundMuted` L4765 · `accountSoundEnabled` L4770 · `officialLoudness` L4780 · `sfxAudio` L4787 · `playSfx` L4800 · `preloadSfx` L4814 · `soundDedupeHit` L4826 · `isDuplicateNotificationSound` L4839 · `playTalkSound` L4873 · `applyTalkStatusToEl` L4912 · `onTalkStatus` L4943 · `addLiveTalk` L4953 · `onTalkEvent` L4977 · `isNarrowChatBar` L4981 · `bindMobileKeyboardViewport` L4989 · `syncMobileRailUi` L5067 · `markMobileAccountEntered` L5100 · `toggleMobileRailPinned` L5107 · `closeMobileRailOverlay` L5118 · `updateHistoryMeta` L5124 · `updateChatNewBtn` L5136 · `setUnreadNew` L5150 · `updateLoadOlderBtn` L5156 · `onLoadOlderClick` L5188 · `loadOlderTalks` L5193 · `nowHms` L5231 · `setTraysOpen` L5234 · `initTrays` L5249 · `setSideOpen` L5259 · `initSideDrawer` L5284 · `logLineSeverity` L5309 · `logErrorSignature` L5327 · `rebuildLogErrorGroups` L5334 · `renderLogErrors` L5351 · `updateTraysErrorBadges` L5422 · `setLogTab` L5439 · `resetLogState` L5450 · `updateTraysSummary` L5461 · `appendLogLine` L5476 · `firstImageUrlInText` L5506 · `updateComposerPlaceholder` L5523 · `autoGrowComposer` L5528 · `resetComposerAfterSubmit` L5545 · `showCommandFeedback` L5565 · `pumpSendQueue` L5587 · `sendChat` L5616 · `imageHostApiHint` L5671 · `imageHostGet` L5677 · `imageHostPost` L5681 · `imageHostUsable` L5685 · `refreshImageHostStatus` L5696 · `updateImageHostUI` L5708 · `sniffImageMimeFromBytes` L5721 · `fileToDataUrl` L5738 · `shortUrl` L5755 · `fillImageUrl` L5761 · `imageQueueBubble` L5775 · `renderImageQueue` L5788 · `uploadImageFile` L5808 · `uploadImagePath` L5869 · `imageUrlFromClipboardHtml` L5925 · `imageFilePathFromClipboardHtml` L5945 · `imageUrlFromUriList` L5961 · `imageFilesFromDataTransfer` L5975 · `preferredImageFile` L5994 · `handleImageFiles` L6011 · `imageHostPending` L6023 · `chooseImageFile` L6027 · `bindImageHost` L6032 · `updateMediaButton` L6121 · `bindMediaBar` L6126 · `watchMusicSuppressed` L6201 · `npRoomLockWrite` L6207 · `npRoomLockGet` L6213 · `npRoomLockSet` L6232 · `npViewedRoomId` L6255 · `npViewedRoomName` L6263 · `npRoomObservationEntries` L6273 · `npLockedTargetState` L6313 · `npLockedObservation` L6352 · `npLockedActiveInfo` L6356 · `npLockedSongStillWanted` L6359 · `npAdoptLockedSong` L6366 · `npLockedStatusText` L6372 · `npLockPopoverFill` L6389 · `npLockPopoverPosition` L6396 · `npShowLockPopover` L6416 · `npHideLockPopover` L6427 · `npScheduleLockPopover` L6436 · `npRenderRoomLockButton` L6447 · `npMusicBoxText` L6489 · `onRoomNpEvent` L6529 · `npChoiceKey` L6569 · `npSongChoiceMap` L6572 · `npSongChoiceGet` L6588 · `npSongChoiceSet` L6593 · `npRememberEndedKey` L6604 · `npProbeDuration` L6611 · `npIsAlive` L6668 · `npViewedAliveForUi` L6690 · `npConsentSet` L6707 · `npSetConsent` L6716 · `npHasConsent` L6722 · `npAccountLabel` L6725 · `npActiveInfo` L6731 · `roomSyncedNpInfo` L6733 · `viewedNpInfo` L6753 · `artistText` L6754 · `songLabel` L6759 · `npInfo` L6765 · `npSameTrack` L6787 · `currentNp` L6797 · `npRawPosition` L6802 · `npPosition` L6808 · `npTimeExpired` L6815 · `npEnded` L6819 · `npFmt` L6839 · `loadNpAudio` L6843 · `updateNpTime` L6861 · `syncListenEnabled` L6868 · `setNpPlayButton` L6875 · `syncNpPlay` L6884 · `npAutoplayIfAlive` L6923 · `setNpRoomNowUi` L6943 · `npPlayViewedNow` L6972 · `npAdoptCurrentSong` L6991 · `npApplyLockedPlayback` L7013 · `npRenderLockedBar` L7049 · `npRequestUnlockAndPlayViewed` L7118 · `npToggleCurrentRoomLock` L7162 · `npOnRoomLockButtonClick` L7189 · `npUnlockCurrentRoomFromPopover` L7196 · `npSwitchToViewedSong` L7201 · `npSetIdleUi` L7232 · `updateNpBar` L7254 · `npTick` L7487 · `clampNpVolume` L7507 · `npSavedVolume` L7512 · `applyNpVolume` L7519 · `bindNpBar` L7531 · `uiDialogClose` L7673 · `uiDialogOpen` L7694 · `uiConfirm` L7742 · `uiPrompt` L7745 · `bindUiDialog` L7748 · `runModalCleanup` L7787 · `closeModal` L7792 · `openFormModal` L7800 · `openTextModal` L7816 · `optionsHtml` L7842 · `iconOptionLabel` L7853 · `nativeAvatarUrl` L7858 · `iconAvatarMarkup` L7862 · `buildIconPickerHtml` L7869 · `bindIconPickers` L7903 · `chkHtml` L7928 · `cfgModuleHead` L7933 · `cfgModule` L7940 · `featBar` L7944 · `buildAiBehaviorBars` L7954 · `buildListSection` L7974 · `splitListText` L8002 · `readListSectionPayload` L8027 · `resetListsAutoSave` L8033 · `renderListsAutoSaveStatus` L8054 · `scheduleListsAutoSave` L8087 · `flushListsAutoSave` L8104 · `syncListSectionAfterSave` L8164 · `bindListsAutoSave` L8186 · `flushPendingListsAutoSaves` L8206 · `setMembersSaveState` L8220 · `persistMembers` L8228 · `renderMemberChips` L8247 · `openMemberEditor` L8271 · `bindMembersSection` L8415 · `aiTypeOptions` L8449 · `aiAddrPlaceholder` L8459 · `buildAiCardHtml` L8467 · `renderAiCards` L8501 · `collectAiCards` L8509 · `bindAiEditor` L8559 · `bindAiTabs` L8595 · `validateAiListForSave` L8609 · `readRulesPayload` L8627 · `readAiBehaviorPayload` L8666 · `collectAiPresetFromForm` L8702 · `renderAiPresetList` L8717 · `loadAiPresetsIntoDrawer` L8739 · `bindAiPresets` L8746 · `buildScheduleFields` L8798 · `readScheduleFieldsPayload` L8821 · `buildScheduleSection` L8845 · `buildBotCommandsFields` L8851 · `readCommandAliasesPayload` L8925 · `readCommandRepliesPayload` L8942 · `readCommandFailureRepliesPayload` L8960 · `buildCustomEventRuleHtml` L8977 · `buildCustomEventsFields` L9027 · `customEventRowField` L9047 · `syncCustomEventRuleSummary` L9052 · `syncCustomEventRuleRow` L9075 · `renderCustomEventRules` L9097 · `collectCustomEventRuleObjectsFromDom` L9114 · `collectCustomEventsFromForm` L9139 · `newCustomEventRule` L9153 · `bindCustomEvents` L9173 · `collectBotPresetFromForm` L9229 · `renderBotPresetList` L9254 · `loadBotPresetsIntoDrawer` L9285 · `bindBotPresets` L9292 · `buildBotPresetSection` L9345 · `buildBotConfigSection` L9360 · `buildRulesSection` L9391 · `updateUiEls` L9434 · `formatUpdateBranches` L9442 · `formatUpdateNotesForDisplay` L9450 · `updateUiStateInfo` L9464 · `updateStatusText` L9472 · `updateModalBusy` L9490 · `renderUpdateModal` L9494 · `openUpdateModal` L9538 · `dismissUpdateModal` L9557 · `bindUpdateModal` L9567 · `checkForUpdateOnStartup` L9588 · `renderUpdateUi` L9612 · `loadUpdateStatusIntoDrawer` L9633 · `onCheckUpdateClick` L9644 · `stopUpdatePolling` L9669 · `startUpdatePolling` L9673 · `waitForUpdateRestart` L9684 · `onInstallUpdateClick` L9717 · `onUpdateModalInstallClick` L9726 · `runUpdateInstall` L9733 · `bindUpdateControls` L9778 · `buildConfigHtml` L9788 · `bindPollIntervalSecret` L9925 · `proxyStatusText` L9980 · `buildProxySection` L9999 · `bindProxyConfig` L10018 · `buildImageHostSection` L10077 · `bindConfigImageHost` L10137 · `collectImageHostPayload` L10171 · `renderNickCapsules` L10223 · `addNicknames` L10240 · `bindNickCapsules` L10247 · `loadBanlistIntoDrawer` L10264 · `openConfig` L10283 · `readBotSectionPayload` L10463 · `resetBotAutoSave` L10482 · `renderBotAutoSaveStatus` L10501 · `scheduleBotAutoSave` L10534 · `flushBotAutoSave` L10551 · `bindBotAutoSave` L10612 · `flushPendingBotAutoSaves` L10645 · `syncBotSectionAfterSave` L10657 · `saveFeatureToggle` L10739 · `saveConfigModule` L10762 · `musicAuthProviderLabel` L10838 · `renderMusicAuthFromState` L10841 · `startMusicAuth` L10873 · `musicQueueSourceLabel` L10944 · `renderMusicQueueCurrentFromState` L10951 · `renderMusicQueueFromState` L10978 · `renderMusicDrawerFromState` L11062 · `musicLibNormText` L11098 · `musicKeyOf` L11101 · `isMusicFav` L11107 · `appendLibrarySongRow` L11112 · `renderMusicLibrary` L11148 · `switchMusicTab` L11165 · `toggleMusicFavorite` L11171 · `openMusicDrawer` L11185 · `musicSearch` L11192 · `renderMusicSongs` L11202 · `playSong` L11260 · `loungeDetailOn` L11277 · `loungeSortMode` L11281 · `nextLoungeSortMode` L11287 · `updateLoungeSortButton` L11293 · `loungeLangFilter` L11312 · `saveLoungeLangFilter` L11318 · `loungeLanguageName` L11323 · `loungeLanguageOptions` L11329 · `filterLoungeRooms` L11337 · `sortedLoungeRooms` L11343 · `updateLoungeLangButton` L11372 · `renderLoungeLangMenu` L11380 · `afterLoungeLangChange` L11424 · `toggleLoungeLangMenu` L11429 · `loungeTypeSymbols` L11436 · `formatRoomAge` L11444 · `renderLoungeRooms` L11459 · `openLoungeModal` L11588 · `loadLounge` L11601 · `openCreateRoomModal` L11615 · `aiAction` L11692 · `cycleComposeMode` L11700 · `showView` L11726 · `diaryAutoHintText` L11738 · `buildDiaryModalHtml` L11745 · `openDiaryModal` L11762 · `saveHostSettings` L11811 · `roomPresetRoomKey` L11919 · `roomPresetHostState` L11923 · `roomPresetTimeText` L11930 · `roomPresetPreview` L11937 · `roomPresetCurrentHtml` L11942 · `buildRoomPresetModalHtml` L11955 · `fillRoomPresetForm` L11977 · `updateRoomPresetCount` L11986 · `roomPresetMatchSig` L11995 · `setRoomPresetStatus` L12000 · `updateRoomPresetControls` L12007 · `setRoomPresetBusy` L12014 · `renderRoomPresetList` L12022 · `loadRoomPresets` L12076 · `updateRoomPresetForbiddenHint` L12095 · `refreshRoomPresetForbidden` L12104 · `bindRoomPresetModal` L12133 · `openRoomPresetsModal` L12192 · `syncRoomPresetUi` L12224 · `readRoomPresetForm` L12239 · `roomPresetConfirm` L12256 · `editRoomPresetInForm` L12265 · `saveRoomPresetFromModal` L12276 · `applyRoomPresetFromModal` L12317 · `deleteRoomPresetFromModal` L12393 · `init` L12421

## src/public/temp-log-viewer.js

- 顶层函数/箭头函数：`pad2` L49 · `dayKeyFromTs` L50 · `normalizeDayKey` L57 · `fmtDayKeyCN` L61 · `entryDayKey` L65 · `parseFallbackTs` L70 · `musicLabel` L78 · `normalizeEntry` L91 · `deriveRoomName` L164 · `parseTextLog` L175 · `parseLogData` L221 · `parseLogText` L257 · `deviceText` L261 · `deviceIcon` L266 · `readableOn` L271 · `hashColor` L278 · `colorOf` L285 · `fmtTime` L290 · `isNarrow` L300 · `stripExt` L303 · `tcKey` L308 · `normalizeSearchConditionType` L309 · `normalizeSearchConditionValue` L315 · `normalizeSearchConditions` L320 · `describeSearchCondition` L339 · `normalizeSearchFilters` L347 · `hasActiveSearch` L363 · `entryKeywordMatches` L368 · `entrySenderMatches` L375 · `entryTcMatches` L379 · `entryInDateRange` L384 · `entryMatchesCondition` L393 · `entryMatchesNormalized` L402 · `entryMatchesFilters` L413 · `filterEntries` L416 · `readSavedSelection` L422 · `writeSavedSelection` L432 · `rememberedOptionIndex` L442 · `pickInitialRoomIndex` L459 · `cssText` L482 · `injectStyle` L732 · `injectButton` L741 · `ensureDom` L757 · `bindEntryLongPress` L938 · `bindGlobal` L970 · `scrollViewerToLatest` L1018 · `scrollViewerToEarliest` L1033 · `onLoadOlderClick` L1043 · `updateChatBar` L1047 · `setRoomTitle` L1103 · `clearMemory` L1114 · `open` L1135 · `close` L1170 · `readFileText` L1184 · `onFileChosen` L1196 · `viewerFetchJson` L1218 · `currentPanelAccountId` L1229 · `currentPanelRoomId` L1232 · `viewerToast` L1241 · `escLogHtml` L1245 · `currentSavedSource` L1250 · `exportRoomLabel` L1255 · `isExportMenuOpen` L1259 · `isExportPickerOpen` L1262 · `closeExportMenu` L1265 · `syncExportMenuState` L1270 · `toggleExportMenu` L1288 · `triggerExportDownload` L1297 · `exportCurrentRoom` L1306 · `closeExportPicker` L1316 · `openExportPicker` L1321 · `roomOptionLabel` L1379 · `fillRoomSelect` L1383 · `syncDialogLoadButton` L1412 · `syncRoomSelectors` L1419 · `refreshRoomCatalog` L1426 · `loadRoomOption` L1496 · `onDialogLoadRoom` L1525 · `onRoomSwitchChosen` L1530 · `updateSearchRowUi` L1548 · `createSearchRow` L1563 · `getSearchRows` L1595 · `appendSearchRow` L1607 · `setSearchRows` L1621 · `addSearchRowFromButton` L1636 · `removeSearchRow` L1643 · `readSearchInputs` L1653 · `resetSearchInputs` L1660 · `scheduleSearchApply` L1669 · `clearSearchFilters` L1674 · `applySearch` L1678 · `applyPendingSenderFilter` L1704 · `jumpToEntryInTimeline` L1716 · `showEntries` L1749 · `renderDateSepNode` L1790 · `refreshDateSeparators` L1802 · `buildChunk` L1816 · `renderInitial` L1829 · `loadOlder` L1856 · `renderEntry` L1877 · `initModule` L2001

## src/public/watch-mse.js

- 顶层函数/箭头函数：`abortError` L22 · `toUint8` L28 · `fourcc` L39 · `parseSidx` L48 · `mimeWithCodecs` L129 · `resolveTypes` L137 · `canPlay` L152 · `cleanUrls` L156 · `waitIdle` L166 · `appendBuffer` L178 · `removeBuffer` L190 · `bufferedEndOf` L203 · `DashMsePlayer` L212
- **`DashMsePlayer.prototype` 方法**：`_abortTrack` L243 · `_openMediaSource` L250 · `_fetchRange` L283 · `_prepareTrack` L319 · `_makeTrack` L337 · `_appendTrack` L351 · `_evictForQuota` L367 · `_evictOld` L376 · `_findSegmentIndex` L400 · `_isSegmentBuffered` L411 · `_resetTracks` L422 · `_scheduleSeekReset` L440 · `_failPlayback` L452 · `_failTrack` L463 · `_failEndStream` L467 · `_maybeEndStream` L472 · `isEnded` L510 · `_pumpTrack` L514 · `_tick` L551 · `start` L560 · `destroy` L600

## src/public/watch-together.js

- 顶层函数/箭头函数：`el` L220 · `loadQualityPrefs` L223 · `saveQualityPrefs` L238 · `loadDanmakuPrefs` L250 · `saveDanmakuPrefs` L264 · `loadAutoSyncPref` L271 · `saveAutoSyncPref` L279 · `loadAutoNextLocal` L284 · `saveAutoNextLocal` L288 · `syncWatchMusicHold` L297 · `wtNotify` L306 · `escHtml` L315 · `fmtTime` L320 · `fmtClock` L330 · `wtGet` L339 · `wtPostOutcome` L356 · `wtPost` L403 · `wtConfirm` L408 · `proxyUrl` L414 · `modalTemplate` L422 · `ensureModal` L605 · `setFloatPos` L629 · `restoreFloatPos` L645 · `activeVideoAspect` L655 · `syncVideoAspect` L661 · `resetVideoAspect` L679 · `floatMaxWidth` L685 · `floatMaxHeight` L702 · `setFloatWidth` L712 · `setFloatSize` L726 · `restoreFloatSize` L730 · `bindFloatResize` L740 · `bindFloatDrag` L787 · `bindStageDrag` L873 · `loadWatchUiPrefs` L926 · `saveSidePrefs` L949 · `clampSidePos` L959 · `applyDetachedSideGeometry` L971 · `applyPickBoxPlacement` L1021 · `applySidebarUi` L1048 · `setSideOpen` L1085 · `toggleDetached` L1103 · `bindTitleDblClick` L1146 · `bindSideResize` L1165 · `applyPlaylistOpenUi` L1252 · `setPlaylistOpen` L1265 · `applyFavOpenUi` L1271 · `setFavOpen` L1284 · `setPickOpen` L1292 · `wtLoadState` L1308 · `updateConfigUi` L1330 · `updateTokenUi` L1338 · `setConnState` L1352 · `wtSaveConfig` L1360 · `wtCheckHealth` L1387 · `hashWantsOpen` L1407 · `setHashOpen` L1410 · `clearHashOpen` L1416 · `readSessionMap` L1423 · `sessionGet` L1431 · `sessionKeyOf` L1438 · `saveSession` L1439 · `readDrrrContext` L1462 · `readDrrrObservations` L1513 · `watchLockRead` L1554 · `watchLockSet` L1575 · `lockHasLocalObserver` L1593 · `lockObserverInfo` L1602 · `bindingKeyOf` L1611 · `setNoRoom` L1615 · `updateLockUi` L1623 · `wtSwitchLockToRoom` L1664 · `wtPromptSwitchToViewedRoom` L1681 · `setBindingHint` L1713 · `startContextPoll` L1721 · `stopContextPoll` L1727 · `watchStatePlaying` L1734 · `peekResultPlaying` L1739 · `updateWatchIcon` L1751 · `wtPeekIconStatus` L1768 · `startWatchIconPoll` L1809 · `refreshWatchIcon` L1818 · `enterDrrrBinding` L1827 · `wtSyncDrrrBinding` L1882 · `wtLeaveRoom` L1999 · `enterRoom` L2043 · `closeStream` L2102 · `cancelWatchReconnect` L2110 · `scheduleWatchReconnect` L2118 · `reconnectWatchSession` L2130 · `nudgeWatchReconnect` L2152 · `handleWatchStreamError` L2160 · `openStream` L2198 · `parseJson` L2296 · `syncHostFromMembers` L2302 · `canControl` L2313 · `viewerPlaylistAddSupported` L2319 · `roomAllowViewerPlaylistAdd` L2324 · `canAddToPlaylist` L2330 · `updatePlaylistAddPermUi` L2335 · `updatePolicyUi` L2356 · `updateBadges` L2376 · `renderMembersPanel` L2395 · `refreshMemberBusyUi` L2502 · `wtKickWatchMember` L2521 · `wtTransferWatchHost` L2558 · `setWaitForReady` L2592 · `forceWaitStart` L2638 · `updateRoomUi` L2663 · `updateControlsEnabled` L2702 · `searchAddTargetVideo` L2733 · `updateSearchAddButton` L2746 · `addCurrentSearchToPlaylist` L2761 · `updateSyncUi` L2778 · `waitFeatureSupported` L2805 · `waitStateActive` L2811 · `waitReadyCounts` L2815 · `waitStartKeyOf` L2832 · `updateWaitUi` L2837 · `clearWaitStartTimer` L2901 · `maybeStartFromPlayAt` L2910 · `scheduleWaitStart` L2941 · `maybeStartScheduledWait` L2961 · `localMediaStartBlock` L2972 · `mediaStartDiag` L3000 · `localMediaBufferedAtStart` L3047 · `recordWaitReadyBlock` L3051 · `localMediaReadyForWait` L3058 · `maybeReportReady` L3072 · `reportReadyInner` L3080 · `leaveLocalWaitForManual` L3128 · `withdrawWaitReady` L3148 · `updateDriftHint` L3163 · `updatePlayButtonLabel` L3254 · `wtRefreshWatchIdentity` L3274 · `submitStateEx` L3290 · `submitState` L3368 · `armPendingStart` L3378 · `clearPendingStart` L3384 · `recordPendingStartBlock` L3403 · `nextOpSeq` L3409 · `currentRoomVersion` L3414 · `opRetryDelay` L3419 · `clearPlaybackOp` L3423 · `createVideoOp` L3431 · `createLegacyVideoOp` L3442 · `ensureLegacyVideoOp` L3453 · `reconcileVideoOp` L3460 · `playbackOpMatchesState` L3488 · `reconcilePlaybackOp` L3500 · `reconcilePendingOps` L3521 · `videoOpStartBlockReason` L3527 · `runVideoOpAttempt` L3538 · `pumpVideoOp` L3584 · `submitNewVideo` L3643 · `maybeAutoStartPendingVideo` L3659 · `enqueuePlaybackOp` L3665 · `rollbackPlaybackOp` L3683 · `pumpPlaybackOp` L3698 · `pumpPendingOps` L3751 · `mediaSourceKey` L3757 · `roomPlaybackChanged` L3764 · `qualityPrefKey` L3781 · `biliCanonicalUrl` L3785 · `playlistTitleText` L3801 · `playlistUrlText` L3817 · `roomPlaylist` L3824 · `roomAutoNext` L3829 · `playlistKeysSig` L3836 · `samePlaylistVideo` L3844 · `playlistAlreadyContains` L3858 · `applyPlaylistResponseState` L3867 · `appendPlaylistVideo` L3879 · `nextPlaylistItem` L3934 · `maybeAutoNextAfterEnded` L3950 · `parseSourceInput` L3962 · `finishPlaylistDrag` L4008 · `renderPlaylist` L4026 · `submitPlaylistChange` L4239 · `addInputToPlaylist` L4310 · `playPlaylistItem` L4344 · `removePlaylistItem` L4351 · `cleanFavoriteTitle` L4361 · `normalizeFavoriteDuration` L4369 · `favoriteBiliPage` L4375 · `normalizeFavoriteEntry` L4388 · `normalizeFavoritesList` L4428 · `loadFavorites` L4453 · `saveFavorites` L4467 · `isFavoriteVideo` L4471 · `favoriteToVideo` L4481 · `invalidateFavoriteUi` L4500 · `removeFavoriteAt` L4507 · `addFavorite` L4515 · `collectCurrentFavorite` L4547 · `addLinkFavorite` L4553 · `playFavoriteItem` L4569 · `addFavoriteToPlaylist` L4579 · `updateFavLinkBusyUi` L4597 · `favoritesSignature` L4606 · `renderFavorites` L4631 · `ensurePreloadHost` L4746 · `destroyPreloadSlot` L4759 · `destroyAllPreloads` L4781 · `setPreloadStatus` L4787 · `loadPreloadNative` L4795 · `preloadFallbackNative` L4854 · `createPreloadSlot` L4866 · `startPreloadSlot` L4902 · `localPlaybackRemaining` L5011 · `isLocalNearEndForPreload` L5021 · `isLocalInEndingSegment` L5032 · `computeNeededPreloads` L5044 · `updatePreloadsInner` L5069 · `refreshPreloads` L5088 · `clearPendingNextTimer` L5092 · `clearPendingNext` L5099 · `applyPendingNextNow` L5105 · `armPendingNextFallback` L5112 · `resetPlaylistUiState` L5121 · `setAutoSync` L5135 · `forceSyncToHost` L5164 · `wtApplyState` L5176 · `stopMedia` L5377 · `setOverlay` L5409 · `setSourceHint` L5416 · `setStage` L5420 · `isHlsUrl` L5426 · `renderQualitySelect` L5428 · `rememberBiliPages` L5457 · `renderPartSelect` L5478 · `updateDanmakuStatusUi` L5518 · `normalizeDanmakuItems` L5532 · `clearDanmakuCanvas` L5549 · `syncDanmakuForVideo` L5560 · `danmakuFont` L5623 · `syncDanmakuCanvasSize` L5627 · `ensureDanmakuLayout` L5645 · `lowerBoundDanmaku` L5688 · `drawDanmaku` L5698 · `danmakuFrame` L5757 · `startDanmakuLoop` L5763 · `stopDanmakuLoop` L5768 · `resolveBilibili` L5775 · `proxyBiliUrls` L5788 · `clearMseFailures` L5799 · `handleMseRuntimeError` L5809 · `syncEndedLatchAfterLoad` L5821 · `loadVideoFromState` L5830 · `applyVolume` L6019 · `serverNow` L6028 · `expectedPosition` L6030 · `seekBoth` L6038 · `tryPlay` L6047 · `stopVideoFrameKeepAlive` L6059 · `drawVideoFrameKeepAlive` L6071 · `syncVideoFrameKeepAlive` L6090 · `syncPlayer` L6100 · `userGesture` L6226 · `onMediaPlaying` L6243 · `endedHasPlaybackEvidence` L6261 · `recordEndedRejected` L6270 · `clearEndedRejected` L6285 · `resetEndedMediaForRetry` L6292 · `handleLocalEnded` L6309 · `resetEndStall` L6378 · `isMediaEndReadyForStall` L6383 · `checkEndStall` L6403 · `bufferedRangesOf` L6442 · `intersectBufferedRanges` L6459 · `currentBufferedRanges` L6473 · `fmtSeekPct` L6484 · `clearBufferedUi` L6489 · `updateBufferedUi` L6499 · `setSeekPlayedPct` L6541 · `updateTimeUi` L6553 · `startSyncTimer` L6572 · `stopSyncTimer` L6587 · `stopSyncTimers` L6590 · `startPingTimer` L6594 · `measureOffset` L6602 · `loadSearchSources` L6651 · `applySearchPageUi` L6676 · `setSearchPanelOpen` L6694 · `ensureSearchSourceState` L6711 · `renderSearchSources` L6718 · `makeSearchHint` L6772 · `applySearchAddButtonUi` L6779 · `updateSearchAddButtons` L6793 · `registerSearchAddButton` L6798 · `renderSearchSourceBody` L6811 · `buildSearchCard` L6853 · `renderSearchDetail` L6919 · `runWatchSearch` L7002 · `ensureWatchRoomForSearchPlay` L7080 · `resolveSearchItemVideo` L7097 · `addSearchItemToPlaylist` L7124 · `playSearchItem` L7149 · `loadSourceFromInput` L7186 · `reloadBilibili` L7212 · `applyScrubPreview` L7222 · `scheduleScrubPreview` L7231 · `cancelScrubPreview` L7240 · `leaveAutoSyncForLocalAction` L7248 · `toggleLocalPlayback` L7255 · `optimisticHostTogglePlayback` L7290 · `bindUi` L7316 · `onMediaError` L7747 · `currentLocalTime` L7777 · `openModal` L7784 · `closeModal` L7823 · `init` L7845

## src/public/avatar-palettes.js

- 顶层函数/箭头函数：`isAvatarPaletteId` L122 · `resolveAvatarPalette` L126 · `avatarPaletteGradient` L131 · `palettesByHue` L135

## src/public/drrr-avatars.js

- 顶层函数/箭头函数：`normalizeId` L23 · `has` L28 · `url` L31 · `get` L36 · `backgroundCss` L41

## src/public/bot-commands.js

- 顶层函数/箭头函数：`hasOwn` L72 · `asciiLower` L77 · `normalizeAliasText` L82 · `aliasKey` L87 · `splitAliasInput` L92 · `isNativeConflict` L103 · `aliasFormatError` L116 · `validateCommandAliases` L131 · `sanitizeCommandAliases` L181 · `getCustomAliases` L212 · `legacyMasterCandidates` L232 · `legacyMusicCandidates` L273 · `matchCustomAlias` L311 · `matchCommand` L347 · `getCommand` L380 · `commandsByGroup` L384 · `isReplyable` L390 · `defaultCommandReplies` L395 · `validateCommandReplies` L405 · `sanitizeCommandReplies` L432 · `renderCommandReply` L450 · `defaultCommandFailureReplies` L469 · `isFailureReplyable` L476 · `validateCommandFailureReplies` L481 · `sanitizeCommandFailureReplies` L511

## src/public/bot-events.js

- 顶层函数/箭头函数：`hasOwn` L66 · `isPlainObject` L70 · `charLen` L75 · `clampChars` L79 · `defaultCustomEvents` L85 · `isUnsafeRegexPattern` L97 · `validateCustomEvents` L217 · `sanitizeCustomEvents` L343 · `eventKeyForTalk` L368 · `matchesCustomEventRule` L390 · `renderEventTemplate` L430 · `getEvent` L441 · `getAction` L445

## HTTP 路由（src/server.js）

| 行 | 条件/路由 |
|---:|---|
| 538 | `req.method === 'GET' && p === '/api/skins'` |
| 550 | `p.startsWith('/api/watch') && await this.watch.handle(req, res, url)) return;` |
| 553 | `req.method === 'GET' && p === '/api/sound-stream'` |
| 565 | `req.method === 'GET' && p === '/api/stream'` |
| 583 | `p.startsWith('/api/imagehost')` |
| 584 | `req.method === 'GET' && p === '/api/imagehost/status'` |
| 589 | `req.method === 'POST' && p === '/api/imagehost/upload'` |
| 598 | `req.method === 'POST' && p === '/api/imagehost/upload-local'` |
| 614 | `req.method === 'POST' && p === '/api/imagehost/test'` |
| 623 | `p === '/api/fonts/file'` |
| 639 | `p === '/api/fonts'` |
| 699 | `req.method === 'POST' && p === '/api/client/config'` |
| 735 | `req.method === 'GET' && p === '/api/lanshare'` |
| 738 | `req.method === 'POST' && p === '/api/lanshare'` |
| 749 | `req.method === 'GET' && p === '/api/update/status'` |
| 752 | `req.method === 'POST' && p === '/api/update/check'` |
| 760 | `req.method === 'POST' && p === '/api/update/install'` |
| 795 | `req.method === 'GET' && p === '/api/accounts'` |
| 798 | `req.method === 'POST' && p === '/api/accounts'` |
| 858 | `req.method === 'GET' && p === '/api/state'` |
| 865 | `req.method === 'GET' && p === '/api/history/rooms'` |
| 870 | `req.method === 'GET' && p === '/api/history/log'` |
| 877 | `req.method === 'GET' && p === '/api/history'` |
| 889 | `req.method === 'POST' && p === '/api/send'` |
| 958 | `p === '/api/ai/presets'` |
| 1017 | `p === '/api/bot/presets'` |
| 1076 | `req.method === 'POST' && p === '/api/ai'` |
| 1153 | `req.method === 'POST' && p === '/api/mod'` |
| 1169 | `req.method === 'GET' && p === '/api/lounge'` |
| 1233 | `req.method === 'POST' && p === '/api/room'` |
| 1296 | `p === '/api/room/presets'` |
| 1373 | `req.method === 'POST' && p === '/api/members'` |
| 1391 | `req.method === 'GET' && p === '/api/banlist'` |
| 1397 | `req.method === 'POST' && p === '/api/banlist'` |
| 1443 | `req.method === 'GET' && p === '/api/music/search'` |
| 1455 | `req.method === 'GET' && p === '/api/music/cover'` |
| 1469 | `req.method === 'POST' && p === '/api/music/play'` |
| 1485 | `req.method === 'POST' && p === '/api/music/fav'` |
| 1495 | `req.method === 'POST' && p === '/api/music/fm'` |
| 1510 | `req.method === 'POST' && p === '/api/music/auth'` |
| 1530 | `req.method === 'POST' && p === '/api/music/config'` |
| 1550 | `req.method === 'GET' && p === '/api/export'` |
| 1568 | `req.method === 'POST' && p === '/api/view'` |

## 前端关键键与常量（src/public/app.js）

- localStorage 键：`CURRENT_ACCOUNT_KEY` = `drrr-ai-current-account`；`THEME_KEY` = `drrr-panel-theme`；`FONT_KEY` = `drrr-panel-font`；`TRAYS_KEY` = `drrr-trays-open`；`SIDE_KEY` = `drrr-side-open`；`LOUNGE_DETAIL_KEY` = `drrr-lounge-detail`；`LOUNGE_SORT_KEY` = `drrr-lounge-sort-v2`；`LOUNGE_LANG_KEY` = `drrr-lounge-lang`；`NP_VOL_KEY` = `drrr-np-volume`；`CHAT_SCROLL_MEMORY_KEY` = `drrr-ai-chat-scroll-memory`；`NP_CONSENT_KEY` = `drrr-np-consent`；`NP_SWITCH_PREF_KEY` = `drrr-np-switch-pref`；`NP_SONG_CHOICES_KEY` = `drrr-np-song-choices`；`NP_ROOM_LOCK_KEY` = `drrr-np-room-lock`
- 全局状态 `S` 字段：`accounts`、`accountId`、`state`、`seenTalkKeys`、`oldestTs`、`olderCursor`、`hasMore`、`loadingOlder`、`es`、`historyReady`、`pendingTalks`、`roomLoading`、`showRoomSwitchHistory`、`roomLoadSeq`、`talkStatuses`、`fontFaces`、`fonts`、`skins`、`skinErrors`、`skinsLoaded`、`skinsLoading`、`nicknames`、`hostEditing`、`hostSaving`、`welcomeEditKey`、`welcomeEditDirty`、`welcomePanelOpen`、`welcomeRefreshSeq`、`welcomeLoadError`、`forbiddenEditKey`、`forbiddenEditDirty`、`forbiddenPanelOpen`、`forbiddenRefreshSeq`、`forbiddenLoading`、`forbiddenLoadError`、`diaryToggleSaving`、`musicSongs`、`fmEnabled`、`fmRoamEnabled`、`musicAuthWait`、`loungeRooms`、`dmTarget`、`composeSaving`、`avClickTimer`、`histSeq`、`dragAcctId`、`acctDragMoved`、`acctDragAt`、`acctLongPressAt`、`acctPendingRender`、`unreadNew`、`stickBottom`、`railFirstEntry`、`railPinned`、`railOverlay`、`selectedMember`
