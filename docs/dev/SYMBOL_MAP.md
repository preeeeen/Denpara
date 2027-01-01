# Denpara 符号索引（自动生成）

> 由 `tools/refresh-symbol-map.js` 扫描当前源码生成，**不要手改**；修改代码后重新运行工具即可。
> 行号只用于快速定位；文件变化后优先按符号名搜索。项目内命令：`node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md`。
> 查询（不要整读本文件）：`--symbol <名>` 或 `--file <相对路径>`，可加 `--json`；生成后用 `--check` 确认索引未过期。

## 文件概览

| 文件 | 行数 | 职责 |
|---|---:|---|
| `index.js` | 82 | 启动入口：加载配置 → AccountManager → PanelServer → startAll |
| `watchdog.js` | 217 | 守护进程：健康检查/崩溃重启/回房/单实例锁 |
| `src/accounts.js` | 4347 | AccountRuntime（账号运行时）+ AccountManager（多账号管理） |
| `src/ai.js` | 2219 | AIBrain：消息处理 / AI 对话 / 发送 / 记忆日结 / 指令 / 定时播报 |
| `src/banlist.js` | 398 | BanList 黑名单 + BanEnforcer 安保 |
| `src/colors.js` | 295 | 名字颜色映射与持久化 |
| `src/config.js` | 461 | 配置默认值 / deepMerge / 账号规范化 |
| `src/conn.js` | 446 | Socket.IO 实时连接封装（new-talk/rewind/控制事件） |
| `src/drrr.js` | 1489 | DRRR HTTP 客户端：登录/进房/大厅/发言/管理/房间设置/会话 |
| `src/hanconv.js` | 64 | 简繁转换 |
| `src/imagehost.js` | 780 | 图床适配：默认 Denpara 专用上传接口/自建接口、配置规范化与 URL 校验 |
| `src/lanshare.js` | 1093 | 局域网分享网关：独立内网端口 / 可选密码与会话 / 白名单反向代理与脱敏 |
| `src/members.js` | 241 |  |
| `src/music-library.js` | 175 | 收藏/历史音乐库条目规范化/迁移/去重纯函数（歌名+歌手身份、可选 ID 提示与 lastUrl 缓存） |
| `src/music-provider.js` | 319 | 官方音乐 Provider：网易/QQ 二维码登录态持久化、Socket RPC、过期清理与脱敏状态 |
| `src/music.js` | 4585 | MusicManager：搜索/点歌/官方补源/直链兜底/FM/专辑/播放确认 |
| `src/personal.js` | 26 | 个人化后端默认值（不要写死私人值） |
| `src/pow.js` | 266 | PoW 求解器与队列 |
| `src/presence.js` | 55 | PresenceDeduper 成员在场去重辅助 |
| `src/providers.js` | 280 | 多 AI Provider 适配（openai/anthropic/gemini/webhook/custom） |
| `src/proxy.js` | 337 |  |
| `src/room-actions.js` | 445 |  |
| `src/server.js` | 2336 | PanelServer：HTTP 静态资源/API/SSE/配置保存/更新路由 |
| `src/skins.js` | 428 | 皮肤包扫描/校验/静态资源解析（内置 src/skins + 用户 data/skins 文件夹或 zip） |
| `src/store.js` | 89 | JSON 原子持久化 / 路径 / debouncedSaver |
| `src/talk.js` | 545 | talk 规范化 / 系统文案本地化 / 原生命令解析 / URL/mention 工具 |
| `src/updater.js` | 797 | 在线更新：GitHub 分支版本检查 / ZIP 解压 / 敏感信息复制 / 程序替换 |
| `src/watch-search-sources.js` | 332 | 一起看搜索源配置与适配：苹果 CMS 直链源（B 站搜索已移除） |
| `src/watch-sync-server.js` | 1740 | 一起看视频独立同步服务：房间元数据/成员/SSE/聊天/时间接口与 DRRR 房间自动绑定（零依赖 CLI） |
| `src/watch.js` | 1183 | 一起看视频本地桥接：data/watch.json 配置/同步服务转发/本机媒体代理/B 站解析 |
| `src/public/app.js` | 13732 | 面板前端纯 JS：状态/SSE/渲染/配置/音乐/更新 |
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

- **class `AccountManager`** — L3859

  `constructor` L3863 · `accountDataDir` L3877 · `load` L3880 · `_normalizeRoot` L3905 · `_migrateLegacy` L3929 · `saveConfig` L3961 · `setPanel` L3970 · `broadcast` L3972 · `pushState` L3976 · `accountsChanged` L3981 · `applyRoomMetaChange` L3992 · `listAccounts` L4010 · `reorderAccounts` L4042 · `markRead` L4058 · `setBackground` L4068 · `setAvatarPalette` L4079 · `setAccountSoundEffects` L4092 · `applyPollInterval` L4103 · `startNpHeartbeat` L4115 · `stopNpHeartbeat` L4123 · `_npHeartbeatTick` L4127 · `publishRoomNp` L4147 · `syncRoomNp` L4182 · `rememberMusicShare` L4216 · `findMusicShare` L4238 · `getRuntime` L4258 · `getAccountConfig` L4260 · `initRuntimes` L4263 · `_createRuntime` L4267 · `startAll` L4278 · `addAccount` L4283 · `removeAccount` L4312 · `setMode` L4324 · `stopAll` L4332

- 顶层函数/箭头函数：`sleep` L34 · `isOptimisticSelfEntry` L71 · `dedupeOptimisticEchoes` L80 · `nowTimeStr` L119 · `dayKeyOfLog` L124 · `fmtDayKeyCN` L136 · `makeId` L141 · `normMusicName` L146 · `npSigOf` L156 · `npTimeOf` L160 · `extractInRoomId` L165 · `musicEntryKey` L184 · `copyIfMissing` L188 · `roomLogFileName` L198 · `normalizeMode` L209 · `mapLogEntry` L215 · `isSyntheticChatLogEntry` L247 · `chatLogTs` L251 · `sortChatLogSegments` L257 · `mergeHistoryEntriesIntoChatLogs` L277 · `normalizeChatLogHistoryOrder` L302 · `isPristineDefaultChatPlaceholder` L3849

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

  `constructor` L120 · `_sessionIdentity` L143 · `saveSession` L154 · `restoreSession` L181 · `setDevice` L206 · `_fetch` L213 · `_text` L228 · `_sleep` L230 · `_parseHomeChallenge` L233 · `login` L256 · `_loginRound` L291 · `ensureSession` L399 · `loungeJSON` L407 · `getLoungeChallenge` L430 · `joinRoom` L441 · `createRoom` L507 · `leaveRoom` L552 · `roomJSON` L561 · `_isTransientRoomError` L591 · `_roomJSONRetry` L607 · `roomState` L630 · `_roomStateRetry` L657 · `_sentAlready` L678 · `_postRoom` L710 · `playMusic` L797 · `enqueueMusic` L835 · `sendMessage` L897 · `noteSelfEcho` L914 · `_normSendText` L928 · `_nativeEchoMatches` L935 · `_sentCount` L945 · `_waitForSent` L983 · `_sendRetryAfterMs` L1003 · `_sendMessageReliable` L1021 · `sendMe` L1151 · `kick` L1157 · `ban` L1158 · `unban` L1159 · `handover` L1161 · `_applyLocalHostAfterHandover` L1174 · `unbanUser` L1222 · `updateRoom` L1236 · `_roomUpdateApplied` L1385 · `_mod` L1421 · `_modVerifyApplied` L1438 · `findUser` L1478 · `currentRoom` L1485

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

- **class `MusicManager`** — L1719

  `constructor` L1720 · `_notify` L1790 · `_commandReplyText` L1798 · `_sendCustomCommandReply` L1812 · `_commandFailureReplyText` L1829 · `_sendCommandFailure` L1848 · `cfg` L1872 · `fmRoamAllowed` L1878 · `_allowSongRequest` L1883 · `fmStatus` L1901 · `_thirdPartyEnabled` L1915 · `_playOfficialOnly` L1920 · `_hasAnonymousFullPlayback` L1967 · `_tryOfficialFull` L1991 · `play` L2052 · `_playInner` L2065 · `_playCandidates` L2233 · `_probeReplayUrl` L2308 · `replayLibrarySong` L2320 · `_replayByLibrarySearch` L2380 · `_currentNp` L2438 · `_cachedNp` L2443 · `_npSig` L2448 · `_npMatches` L2454 · `_awaitNpChangeLocal` L2466 · `_awaitNpChange` L2480 · `_confirmPlay` L2489 · `_findQqEquivalents` L2523 · `queueStatus` L2529 · `resetRoomQueue` L2552 · `_pushQueueState` L2577 · `observeRoomTalk` L2583 · `observeCurrentNp` L2596 · `_registerReservation` L2614 · `_removeReservation` L2629 · `_matchReservation` L2635 · `_waitQueueEcho` L2646 · `_resolveQueueWaiter` L2657 · `_queueItemFromMusic` L2666 · `_observeQueueAdd` L2685 · `_observeQueueMeta` L2708 · `_observeQueueSystem` L2716 · `_handleCurrentMusic` L2748 · `_noteQueueAttempt` L2790 · `_pruneQueueLedger` L2820 · `_findLedgerByUid` L2833 · `_markLedgerStarted` L2842 · `_markLedgerStartedByUid` L2852 · `_queueRetryState` L2856 · `_queueRetryAllowed` L2864 · `_markQueueRetryAttempt` L2868 · `_retryCount` L2872 · `_triedQueueTargets` L2876 · `_pickMissingInfoLedger` L2884 · `_observeQueueFailure` L2906 · `_warnDeferredReAdd` L2976 · `_scheduleSameSongRetry` L2987 · `_removeFailedMirrorItem` L3001 · `_performSameSongRetry` L3010 · `_findAlternateQueueTarget` L3059 · `_clearQueueFailureTimers` L3175 · `_clearFmFailureWatch` L3182 · `_cancelPendingQueueRetries` L3189 · `_onQueueSkipObserved` L3196 · `_onDeferredMusicStarted` L3203 · `_isSongPendingOrDeferred` L3228 · `_armFmFailureWatch` L3237 · `_runFmFailureWatch` L3251 · `_fmRecoverAfterFailure` L3264 · `_queuePermissionError` L3319 · `_queueAccessDenied` L3331 · `_serializeEnqueue` L3338 · `_withUserEnqueue` L3344 · `enqueueQuery` L3349 · `enqueueSong` L3354 · `enqueueLibrarySong` L3359 · `_enqueueSongNow` L3364 · `_enqueueLibraryNow` L3373 · `_providerFullUrl` L3397 · `_resolveQueueTarget` L3425 · `_enqueueByPageCandidate` L3485 · `_enqueueByQuery` L3548 · `_enqueueFmSong` L3630 · `skipRoomQueue` L3637 · `clearRoomQueue` L3650 · `_onPlayed` L3665 · `_rememberFmSong` L3678 · `_clearFmTimer` L3686 · `_fmSeedFromNp` L3693 · `_observeFmNp` L3711 · `_scheduleFmCheck` L3737 · `_announceFm` L3756 · `_queueHasPending` L3769 · `_fmNext` L3773 · `startFm` L3819 · `stopFm` L3850 · `quickPlayAlbum` L3875 · `_startAlbumTimer` L3914 · `_stopAlbumTimer` L3921 · `_saveAlbumState` L3926 · `_loadAlbumState` L3942 · `_clearAlbumState` L3946 · `resumeAlbum` L3951 · `stopAlbum` L3981 · `_albumIsOther` L3996 · `_albumPlayNext` L4003 · `_albumTick` L4063 · `handleChat` L4097 · `quickPlay` L4247 · `_quickPlayInner` L4257 · `nowPlaying` L4477

- 顶层函数/箭头函数：`stripEm` L59 · `baseName` L62 · `normText` L67 · `jget` L75 · `cleanKeyword` L84 · `tokenize` L92 · `isVersionToken` L104 · `looksLikeVersion` L109 · `splitArtists` L119 · `nameConsistent` L126 · `variantTag` L136 · `versionConsistent` L144 · `artistConsistent` L152 · `charOverlap` L160 · `songPop` L170 · `buildArtistIndex` L177 · `buildTitleStats` L186 · `candidateKey` L204 · `artistContains` L210 · `queryTitleRelated` L219 · `stripOriginalIntent` L240 · `queryWantsOriginal` L244 · `queryWantsVariant` L248 · `isCoverTitle` L254 · `isLiveOrAccompaniment` L259 · `queryWantsLive` L266 · `wantsCover` L270 · `titleCore` L276 · `matchInfo` L285 · `scoreMatch` L435 · `qqSearchSongsRaw` L440 · `qqSongToStandard` L447 · `resolveQQAnonymous` L464 · `resolveQQ` L497 · `normalizeNeteaseSong` L520 · `detailCacheGet` L553 · `detailCacheSet` L560 · `applyDetail` L569 · `fetchSongDetails` L604 · `enrichSongs` L628 · `getNeteaseDuration` L664 · `cachedProbe` L674 · `cacheProbe` L682 · `checkOuterUrl` L692 · `anonymousUrlProbe` L730 · `probeNetease` L757 · `resolveNetease` L794 · `probeAudioUrl` L806 · `probeReplayUrl` L850 · `playedAudioUrlOf` L858 · `normalizeAudioUrl` L867 · `assessPlaybackCompleteness` L881 · `resolveIcu` L901 · `icuCandidates` L947 · `resolveGd` L955 · `gdCandidates` L999 · `neCacheGet` L1015 · `neCacheSet` L1022 · `searchNeteaseDirect` L1030 · `searchNetease` L1064 · `searchAlbums` L1077 · `normalizeAlbumSong` L1116 · `getAlbumTracks` L1129 · `searchQQ` L1160 · `searchSongsPage` L1167 · `rankSongs` L1184 · `pickNeteaseCandidates` L1205 · `qqEquivalentCandidates` L1220 · `findQqEquivalents` L1239 · `findNeteaseByArtist` L1261 · `filterArtistMatches` L1316 · `filterLibrarySongMatches` L1326 · `parseProxyStr` L1345 · `queryWinSystemProxy` L1353 · `getProxyAddr` L1367 · `proxiedGet` L1379 · `fmSongTitle` L1414 · `fmArtistTokens` L1420 · `fmHistoryKeys` L1432 · `fmSongSeen` L1451 · `pickFromPool` L1465 · `artistOverlap` L1475 · `searchPlaylists` L1484 · `getPlaylistTracks` L1489 · `getPlaylistSimilar` L1496 · `getFmNextSong` L1536 · `neteaseOuterUrl` L1625 · `qqPageUrl` L1626 · `normQueueSource` L1629 · `queueArtistText` L1637 · `queueSongTitle` L1652 · `queueMusicMatches` L1656 · `queuePageUrlForSong` L1669 · `queueSongIdentity` L1687 · `queueIdentityKey` L1705 · `queueSongsSame` L1712 · `pickCoverCandidate` L4488 · `resolveSongCover` L4512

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

  `constructor` L93 · `start` L135 · `stop` L148 · `_lanShareCfg` L160 · `_panelActualPort` L178 · `_lanShareStatus` L186 · `_syncLanShare` L203 · `_applyLanShareRuntime` L209 · `_saveLanShare` L240 · `broadcast` L274 · `_ownAccountProfileIds` L303 · `broadcastAll` L318 · `isWatched` L326 · `_json` L333 · `_body` L339 · `_bodyLimited` L352 · `_isLocalRequest` L375 · `_spawnUpdateRestartHelper` L381 · `_exitForUpdate` L422 · `_static` L432 · `_htmlAttr` L455 · `_serveIndex` L462 · `_serveSkinAsset` L484 · `_fontsDir` L514 · `_fontsManifestFile` L517 · `_loadFontsManifest` L520 · `_saveFontsManifest` L532 · `_fontListPublic` L535 · `_fontFamilyId` L538 · `_rt` L546 · `_route` L553 · `_presetsFile` L1621 · `_loadAiPresets` L1625 · `_saveAiPresets` L1630 · `_presetSummary` L1634 · `_roomPresetsFile` L1653 · `_isRoomHost` L1657 · `_normalizeRoomPresetInput` L1662 · `_normalizeRoomPresetRecord` L1688 · `_loadRoomPresets` L1701 · `_saveRoomPresets` L1715 · `_roomPresetSummary` L1719 · `_botPresetsFile` L1732 · `_loadBotPresets` L1736 · `_saveBotPresets` L1741 · `_botPresetSummary` L1745 · `_prepareBotPreset` L1782 · `_preparePresetAi` L1936 · `_applySave` L2014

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

- 顶层函数/箭头函数：`$` L7 · `esc` L8 · `toast` L13 · `apiGet` L21 · `post` L31 · `accountUrl` L45 · `sleep` L50 · `normalizeComposeMode` L132 · `normalizeScheduleStyle` L137 · `nextComposeMode` L142 · `composeModeFromState` L146 · `scheduleStyleFromState` L151 · `renderComposeModeButton` L156 · `allThemes` L201 · `themeById` L204 · `savedThemeId` L209 · `applyTheme` L216 · `syncThemePicker` L226 · `renderThemePicker` L234 · `renderSkinPackHint` L260 · `ensureSkinStylesheets` L271 · `refreshSkins` L293 · `legacyIdbOpen` L335 · `legacyIdbAll` L347 · `legacyIdbDelete` L357 · `arrayBufferToBase64` L367 · `legacyFontBuffer` L376 · `sniffFontExt` L382 · `fetchFontBuffer` L391 · `registerFontFace` L396 · `migrateLegacyFonts` L405 · `loadImportedFonts` L434 · `currentFontSettings` L475 · `applyFontSettings` L487 · `renderFontList` L507 · `bindAppearance` L571 · `avatarShadowFor` L747 · `avatarPaletteOf` L753 · `avatarGradientOf` L761 · `useDenparaAvatarEnabled` L766 · `nativeAvatarForChat` L770 · `normMode` L783 · `accountById` L787 · `accountLabelOf` L790 · `hexToRgb` L796 · `rgbHex` L801 · `pickHex` L804 · `watermarkColor` L809 · `themeBgHex` L815 · `normalizeBg` L822 · `applyChatBackground` L842 · `applyChatBgForCurrentAccount` L869 · `applyAccounts` L875 · `notifyWatchIconContext` L885 · `loadAccounts` L891 · `markAccountRead` L897 · `finishAccountDrag` L906 · `bindAccountDrag` L937 · `replayAcctPop` L970 · `renderAccounts` L977 · `closeCtxMenu` L1105 · `openCtxMenu` L1109 · `openAccountMenu` L1135 · `toggleAccountSound` L1160 · `openAvatarPaletteModal` L1175 · `openBackgroundModal` L1357 · `setAccountMode` L1459 · `renameAccount` L1467 · `removeAccount` L1477 · `openAddAccountModal` L1490 · `parseLoginNameInput` L1538 · `loginIconLabel` L1547 · `updateLoginAvatarPreview` L1553 · `renderLoginIconGrid` L1588 · `bindLoginGate` L1634 · `showLoginGate` L1696 · `hideLoginGate` L1707 · `switchAccount` L1713 · `updateDmChip` L1742 · `clearDmTarget` L1754 · `enterDm` L1758 · `insertMention` L1767 · `chatQuoteEnabled` L1787 · `formatQuoteLines` L1796 · `insertQuoteIntoComposer` L1803 · `quoteTalkFromBubble` L1828 · `handleChatQuoteCopy` L1857 · `hideMentionPopup` L1880 · `mentionQueryAtCaret` L1890 · `mentionMembers` L1906 · `positionMentionPopup` L1933 · `paintMentionActive` L1953 · `updateMentionPopup` L1964 · `chooseMention` L2022 · `moveMentionActive` L2038 · `imeNowMs` L2050 · `bindImeGuard` L2053 · `imeEventComposing` L2061 · `imeEnterAction` L2071 · `bindMentionPopup` L2078 · `resetMsgHistory` L2135 · `rememberSelfTalkText` L2140 · `collectOwnMessageHistory` L2145 · `setComposerHistoryValue` L2170 · `composerHistoryUp` L2178 · `composerHistoryDown` L2194 · `canStartComposerHistory` L2211 · `resetTalkViewOnly` L2220 · `resetViewState` L2241 · `connectSoundStream` L2272 · `connectStream` L2297 · `clearRoomLoading` L2407 · `renderRoomSwitchPlaceholder` L2412 · `finishRoomHistoryLoad` L2438 · `loadHistory` L2444 · `refreshState` L2497 · `onState` L2505 · `hostEditingIn` L2605 · `renderTopRoom` L2609 · `renderRoomInfo` L2628 · `beginHostEdit` L2671 · `memberAction` L2742 · `copyText` L2755 · `fallbackCopy` L2763 · `renderHostOptions` L2771 · `hostGreetingKey` L2787 · `renderHostGreeting` L2794 · `onWelcomeDraftInput` L2848 · `hostForbiddenKey` L2858 · `renderHostForbidden` L2865 · `onForbiddenDraftInput` L2923 · `refreshHostForbiddenOnOpen` L2938 · `refreshHostWelcomeOnOpen` L2974 · `renderMembers` L3006 · `isMobileSideLayout` L3119 · `deviceText` L3132 · `deviceIcon` L3138 · `fmtTalkTime` L3143 · `dayKeyOfTs` L3152 · `fmtChatDate` L3160 · `renderDateSep` L3167 · `refreshDateSeparators` L3178 · `colorForUser` L3192 · `parseColorHex` L3211 · `rgbLuminance` L3217 · `contrastRatio` L3224 · `rgbToHsl` L3228 · `hslToRgb` L3243 · `rgbToHex` L3259 · `risoReadableNameColor` L3263 · `themeUserNameColor` L3289 · `readableOn` L3295 · `recolorChatNames` L3303 · `recolorMemberNames` L3341 · `trimUrlTail` L3354 · `isImageUrl` L3373 · `appendChatTextInline` L3389 · `imageViewerApply` L3455 · `imageViewerZoom` L3465 · `imageViewerActual` L3473 · `closeImageViewer` L3482 · `imageViewerKey` L3491 · `openImageViewer` L3501 · `isSysNameBoundary` L3618 · `isRealSysName` L3621 · `resolveSysUserInfo` L3626 · `collectSysActors` L3654 · `ensureSysUserCard` L3680 · `closeSysUserCard` L3717 · `isSelfChatUser` L3726 · `banlistHasChatUser` L3734 · `memberCleanText` L3744 · `memberCleanTripcode` L3745 · `memberNormalizeTags` L3746 · `memberIdentityKey` L3750 · `memberCloneList` L3756 · `stateMembers` L3763 · `memberMatchesUser` L3767 · `memberHasAnyTag` L3781 · `chatUserHasMemberTag` L3787 · `chatUserWhitelisted` L3790 · `chatUserMatches` L3793 · `chatUserInRoom` L3798 · `chatUserIsHost` L3804 · `chatUserIsMaster` L3808 · `buildChatUserTags` L3814 · `syncBanlistFromShortcut` L3834 · `viewChatUserHistory` L3877 · `addChatUserToBlacklist` L3886 · `removeChatUserFromBlacklist` L3912 · `toggleChatUserWhitelist` L3932 · `setChatUserMaster` L3975 · `showSysUserCard` L4006 · `toggleSysUserCard` L4150 · `makeSysUserNameEl` L4154 · `songPopupInfo` L4178 · `closeSongPopup` L4215 · `positionSongPopup` L4220 · `setSongPopupCover` L4236 · `openSongPopup` L4252 · `handleSongPopupEscape` L4357 · `repositionSongPopup` L4360 · `decorateMusicSongLink` L4377 · `appendInteractiveSysText` L4410 · `talkNameOf` L4455 · `talkMentionOf` L4461 · `talkPlaylistName` L4466 · `talkMusicLabel` L4471 · `talkMusicEventText` L4483 · `localizeTalkEventText` L4502 · `finalizeTalkMessage` L4550 · `fromLiveTalk` L4573 · `fromHistoryItem` L4595 · `renderTalkNode` L4620 · `talksAtBottom` L4802 · `scrollTalksToBottom` L4807 · `scrollTalksToLatest` L4815 · `bindChatScrollRail` L4828 · `readChatScrollMemory` L5016 · `saveChatScrollPosition` L5022 · `restoreChatScrollPosition` L5041 · `scrollTalksToEarliest` L5071 · `soundFxEnabled` L5095 · `knockSoundMuted` L5100 · `mentionSoundEnabled` L5105 · `accountSoundEnabled` L5110 · `officialLoudness` L5120 · `sfxAudio` L5127 · `playSfx` L5140 · `preloadSfx` L5154 · `soundDedupeHit` L5166 · `isDuplicateNotificationSound` L5179 · `playTalkSound` L5213 · `chatAlertPageForeground` L5277 · `rememberChatAlertOwnIds` L5286 · `isOwnAccountChatSender` L5300 · `chatAlertAccountName` L5309 · `chatAlertTextMentionsMe` L5320 · `chatAlertRawText` L5333 · `detectChatAlert` L5345 · `chatAlertDedupeHit` L5361 · `chatAlertMarksFor` L5385 · `registerChatAlertMark` L5393 · `findChatAlertMark` L5417 · `decorateChatAlertTalk` L5437 · `chatAlertAccountLabel` L5456 · `chatAlertRoomName` L5461 · `chatAlertClock` L5470 · `chatAlertContainer` L5475 · `paintChatAlertNode` L5488 · `buildChatAlertNode` L5499 · `scheduleChatAlertTimer` L5544 · `pauseChatAlertTimer` L5555 · `setChatAlertsPaused` L5562 · `dismissChatAlert` L5572 · `updateChatAlertOverflow` L5581 · `addChatAlertBanner` L5604 · `pendingAlertForAccount` L5660 · `clearAccountAlertPending` L5665 · `noteAccountAlertPending` L5674 · `triggerChatAlert` L5688 · `findAlertTalkNode` L5696 · `focusAlertTalkNode` L5706 · `jumpToChatAlert` L5730 · `activateChatAlert` L5752 · `onChatAlertPageActive` L5761 · `bindChatAlertEvents` L5771 · `applyTalkStatusToEl` L5784 · `onTalkStatus` L5815 · `addLiveTalk` L5825 · `onTalkEvent` L5855 · `isNarrowChatBar` L5859 · `bindMobileKeyboardViewport` L5867 · `syncMobileRailUi` L5945 · `markMobileAccountEntered` L5978 · `toggleMobileRailPinned` L5985 · `closeMobileRailOverlay` L5996 · `updateHistoryMeta` L6002 · `updateChatNewBtn` L6014 · `setUnreadNew` L6028 · `updateLoadOlderBtn` L6034 · `onLoadOlderClick` L6066 · `loadOlderTalks` L6071 · `nowHms` L6109 · `setTraysOpen` L6112 · `initTrays` L6127 · `setSideOpen` L6137 · `initSideDrawer` L6162 · `logLineSeverity` L6187 · `logErrorSignature` L6205 · `rebuildLogErrorGroups` L6212 · `renderLogErrors` L6229 · `updateTraysErrorBadges` L6300 · `setLogTab` L6317 · `resetLogState` L6328 · `updateTraysSummary` L6339 · `appendLogLine` L6354 · `firstImageUrlInText` L6384 · `updateComposerPlaceholder` L6401 · `autoGrowComposer` L6406 · `resetComposerAfterSubmit` L6423 · `showCommandFeedback` L6443 · `pumpSendQueue` L6465 · `sendChat` L6494 · `imageHostApiHint` L6549 · `imageHostGet` L6555 · `imageHostPost` L6559 · `imageHostUsable` L6563 · `refreshImageHostStatus` L6574 · `updateImageHostUI` L6586 · `sniffImageMimeFromBytes` L6599 · `fileToDataUrl` L6616 · `shortUrl` L6633 · `fillImageUrl` L6639 · `imageQueueBubble` L6653 · `renderImageQueue` L6666 · `uploadImageFile` L6686 · `uploadImagePath` L6747 · `imageUrlFromClipboardHtml` L6803 · `imageFilePathFromClipboardHtml` L6823 · `imageUrlFromUriList` L6839 · `imageFilesFromDataTransfer` L6853 · `preferredImageFile` L6872 · `handleImageFiles` L6889 · `imageHostPending` L6901 · `chooseImageFile` L6905 · `bindImageHost` L6910 · `updateMediaButton` L6999 · `bindMediaBar` L7004 · `watchMusicSuppressed` L7079 · `npRoomLockWrite` L7085 · `npRoomLockGet` L7091 · `npRoomLockSet` L7110 · `npViewedRoomId` L7133 · `npViewedRoomName` L7141 · `npRoomObservationEntries` L7151 · `npLockedTargetState` L7191 · `npLockedObservation` L7230 · `npLockedActiveInfo` L7234 · `npLockedSongStillWanted` L7237 · `npAdoptLockedSong` L7244 · `npLockedStatusText` L7250 · `npLockPopoverFill` L7267 · `npLockPopoverPosition` L7274 · `npShowLockPopover` L7294 · `npHideLockPopover` L7305 · `npScheduleLockPopover` L7314 · `npRenderRoomLockButton` L7325 · `npMusicBoxText` L7367 · `onRoomNpEvent` L7407 · `npChoiceKey` L7447 · `npSongChoiceMap` L7450 · `npSongChoiceGet` L7466 · `npSongChoiceSet` L7471 · `npRememberEndedKey` L7482 · `npProbeDuration` L7489 · `npIsAlive` L7546 · `npViewedAliveForUi` L7568 · `npConsentSet` L7585 · `npSetConsent` L7594 · `npHasConsent` L7600 · `npAccountLabel` L7603 · `npActiveInfo` L7609 · `roomSyncedNpInfo` L7611 · `viewedNpInfo` L7631 · `artistText` L7632 · `songLabel` L7637 · `npInfo` L7643 · `npSameTrack` L7665 · `currentNp` L7675 · `npRawPosition` L7680 · `npPosition` L7686 · `npTimeExpired` L7693 · `npEnded` L7697 · `npFmt` L7717 · `loadNpAudio` L7721 · `updateNpTime` L7739 · `syncListenEnabled` L7746 · `setNpPlayButton` L7753 · `syncNpPlay` L7762 · `npAutoplayIfAlive` L7801 · `setNpRoomNowUi` L7821 · `npPlayViewedNow` L7850 · `npAdoptCurrentSong` L7869 · `npApplyLockedPlayback` L7891 · `npRenderLockedBar` L7927 · `npRequestUnlockAndPlayViewed` L7996 · `npToggleCurrentRoomLock` L8040 · `npOnRoomLockButtonClick` L8067 · `npUnlockCurrentRoomFromPopover` L8074 · `npSwitchToViewedSong` L8079 · `npSetIdleUi` L8110 · `updateNpBar` L8132 · `npTick` L8365 · `clampNpVolume` L8385 · `npSavedVolume` L8390 · `applyNpVolume` L8397 · `bindNpBar` L8409 · `uiDialogClose` L8551 · `uiDialogOpen` L8572 · `uiConfirm` L8620 · `uiPrompt` L8623 · `bindUiDialog` L8626 · `runModalCleanup` L8665 · `closeModal` L8670 · `openFormModal` L8678 · `openTextModal` L8694 · `optionsHtml` L8720 · `iconOptionLabel` L8731 · `nativeAvatarUrl` L8736 · `iconAvatarMarkup` L8740 · `buildIconPickerHtml` L8747 · `bindIconPickers` L8781 · `chkHtml` L8806 · `cfgModuleHead` L8811 · `cfgModule` L8818 · `featBar` L8822 · `buildAiBehaviorBars` L8832 · `buildListSection` L8852 · `splitListText` L8880 · `readListSectionPayload` L8905 · `resetListsAutoSave` L8911 · `renderListsAutoSaveStatus` L8932 · `scheduleListsAutoSave` L8965 · `flushListsAutoSave` L8982 · `syncListSectionAfterSave` L9042 · `bindListsAutoSave` L9064 · `flushPendingListsAutoSaves` L9084 · `setMembersSaveState` L9098 · `persistMembers` L9106 · `renderMemberChips` L9125 · `openMemberEditor` L9149 · `bindMembersSection` L9293 · `aiTypeOptions` L9327 · `aiAddrPlaceholder` L9337 · `buildAiCardHtml` L9345 · `renderAiCards` L9379 · `collectAiCards` L9387 · `bindAiEditor` L9437 · `bindAiTabs` L9473 · `validateAiListForSave` L9487 · `readRulesPayload` L9505 · `readAiBehaviorPayload` L9544 · `collectAiPresetFromForm` L9580 · `renderAiPresetList` L9595 · `loadAiPresetsIntoDrawer` L9617 · `bindAiPresets` L9624 · `buildScheduleFields` L9676 · `readScheduleFieldsPayload` L9699 · `buildScheduleSection` L9723 · `buildBotCommandsFields` L9729 · `readCommandAliasesPayload` L9803 · `readCommandRepliesPayload` L9820 · `readCommandFailureRepliesPayload` L9838 · `buildCustomEventRuleHtml` L9855 · `buildCustomEventsFields` L9905 · `customEventRowField` L9925 · `syncCustomEventRuleSummary` L9930 · `syncCustomEventRuleRow` L9953 · `renderCustomEventRules` L9975 · `collectCustomEventRuleObjectsFromDom` L9992 · `collectCustomEventsFromForm` L10017 · `newCustomEventRule` L10031 · `bindCustomEvents` L10051 · `collectBotPresetFromForm` L10107 · `renderBotPresetList` L10132 · `loadBotPresetsIntoDrawer` L10163 · `bindBotPresets` L10170 · `buildBotPresetSection` L10223 · `buildBotConfigSection` L10238 · `buildRulesSection` L10269 · `updateUiEls` L10312 · `formatUpdateBranches` L10320 · `formatUpdateNotesForDisplay` L10328 · `updateUiStateInfo` L10342 · `updateStatusText` L10350 · `updateModalBusy` L10368 · `renderUpdateModal` L10372 · `openUpdateModal` L10416 · `dismissUpdateModal` L10435 · `bindUpdateModal` L10445 · `checkForUpdateOnStartup` L10466 · `renderUpdateUi` L10490 · `loadUpdateStatusIntoDrawer` L10511 · `onCheckUpdateClick` L10522 · `stopUpdatePolling` L10547 · `startUpdatePolling` L10551 · `waitForUpdateRestart` L10562 · `onInstallUpdateClick` L10595 · `onUpdateModalInstallClick` L10604 · `runUpdateInstall` L10611 · `bindUpdateControls` L10656 · `buildConfigHtml` L10666 · `bindPollIntervalSecret` L10805 · `proxyStatusText` L10860 · `buildProxySection` L10879 · `bindProxyConfig` L10898 · `buildImageHostSection` L10957 · `bindConfigImageHost` L11017 · `collectImageHostPayload` L11051 · `renderNickCapsules` L11103 · `addNicknames` L11120 · `bindNickCapsules` L11127 · `loadBanlistIntoDrawer` L11144 · `openConfig` L11163 · `readBotSectionPayload` L11358 · `resetBotAutoSave` L11377 · `renderBotAutoSaveStatus` L11396 · `scheduleBotAutoSave` L11429 · `flushBotAutoSave` L11446 · `bindBotAutoSave` L11507 · `flushPendingBotAutoSaves` L11540 · `syncBotSectionAfterSave` L11552 · `saveFeatureToggle` L11634 · `saveConfigModule` L11657 · `musicAuthProviderLabel` L11733 · `renderMusicAuthFromState` L11736 · `startMusicAuth` L11768 · `musicQueueSourceLabel` L11839 · `renderMusicQueueCurrentFromState` L11846 · `renderMusicQueueFromState` L11873 · `renderMusicDrawerFromState` L11957 · `musicLibNormText` L11993 · `musicKeyOf` L11996 · `isMusicFav` L12002 · `appendLibrarySongRow` L12007 · `renderMusicLibrary` L12043 · `switchMusicTab` L12060 · `toggleMusicFavorite` L12066 · `openMusicDrawer` L12080 · `musicSearch` L12087 · `renderMusicSongs` L12097 · `playSong` L12155 · `loungeDetailOn` L12172 · `loungeSortMode` L12176 · `nextLoungeSortMode` L12182 · `updateLoungeSortButton` L12188 · `loungeLangFilter` L12207 · `saveLoungeLangFilter` L12213 · `loungeLanguageName` L12218 · `loungeLanguageOptions` L12224 · `filterLoungeRooms` L12232 · `sortedLoungeRooms` L12238 · `updateLoungeLangButton` L12267 · `renderLoungeLangMenu` L12275 · `afterLoungeLangChange` L12319 · `toggleLoungeLangMenu` L12324 · `loungeTypeSymbols` L12331 · `formatRoomAge` L12339 · `renderLoungeRooms` L12354 · `openLoungeModal` L12483 · `loadLounge` L12496 · `openCreateRoomModal` L12510 · `aiAction` L12587 · `cycleComposeMode` L12595 · `showView` L12621 · `diaryAutoHintText` L12633 · `buildDiaryModalHtml` L12640 · `openDiaryModal` L12657 · `saveHostSettings` L12706 · `roomPresetRoomKey` L12814 · `roomPresetHostState` L12818 · `roomPresetTimeText` L12825 · `roomPresetPreview` L12832 · `roomPresetCurrentHtml` L12837 · `buildRoomPresetModalHtml` L12850 · `fillRoomPresetForm` L12872 · `updateRoomPresetCount` L12881 · `roomPresetMatchSig` L12890 · `setRoomPresetStatus` L12895 · `updateRoomPresetControls` L12902 · `setRoomPresetBusy` L12909 · `renderRoomPresetList` L12917 · `loadRoomPresets` L12971 · `updateRoomPresetForbiddenHint` L12990 · `refreshRoomPresetForbidden` L12999 · `bindRoomPresetModal` L13028 · `openRoomPresetsModal` L13087 · `syncRoomPresetUi` L13119 · `readRoomPresetForm` L13134 · `roomPresetConfirm` L13151 · `editRoomPresetInForm` L13160 · `saveRoomPresetFromModal` L13171 · `applyRoomPresetFromModal` L13212 · `deleteRoomPresetFromModal` L13288 · `init` L13316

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
| 560 | `req.method === 'GET' && p === '/api/skins'` |
| 572 | `p.startsWith('/api/watch') && await this.watch.handle(req, res, url)) return;` |
| 575 | `req.method === 'GET' && p === '/api/sound-stream'` |
| 587 | `req.method === 'GET' && p === '/api/stream'` |
| 605 | `p.startsWith('/api/imagehost')` |
| 606 | `req.method === 'GET' && p === '/api/imagehost/status'` |
| 611 | `req.method === 'POST' && p === '/api/imagehost/upload'` |
| 620 | `req.method === 'POST' && p === '/api/imagehost/upload-local'` |
| 636 | `req.method === 'POST' && p === '/api/imagehost/test'` |
| 645 | `p === '/api/fonts/file'` |
| 661 | `p === '/api/fonts'` |
| 721 | `req.method === 'POST' && p === '/api/client/config'` |
| 758 | `req.method === 'GET' && p === '/api/lanshare'` |
| 761 | `req.method === 'POST' && p === '/api/lanshare'` |
| 772 | `req.method === 'GET' && p === '/api/update/status'` |
| 775 | `req.method === 'POST' && p === '/api/update/check'` |
| 783 | `req.method === 'POST' && p === '/api/update/install'` |
| 818 | `req.method === 'GET' && p === '/api/accounts'` |
| 821 | `req.method === 'POST' && p === '/api/accounts'` |
| 881 | `req.method === 'GET' && p === '/api/state'` |
| 888 | `req.method === 'GET' && p === '/api/history/rooms'` |
| 893 | `req.method === 'GET' && p === '/api/history/log'` |
| 900 | `req.method === 'GET' && p === '/api/history'` |
| 912 | `req.method === 'POST' && p === '/api/send'` |
| 981 | `p === '/api/ai/presets'` |
| 1040 | `p === '/api/bot/presets'` |
| 1099 | `req.method === 'POST' && p === '/api/ai'` |
| 1176 | `req.method === 'POST' && p === '/api/mod'` |
| 1192 | `req.method === 'GET' && p === '/api/lounge'` |
| 1256 | `req.method === 'POST' && p === '/api/room'` |
| 1319 | `p === '/api/room/presets'` |
| 1396 | `req.method === 'POST' && p === '/api/members'` |
| 1414 | `req.method === 'GET' && p === '/api/banlist'` |
| 1420 | `req.method === 'POST' && p === '/api/banlist'` |
| 1466 | `req.method === 'GET' && p === '/api/music/search'` |
| 1478 | `req.method === 'GET' && p === '/api/music/cover'` |
| 1492 | `req.method === 'POST' && p === '/api/music/play'` |
| 1508 | `req.method === 'POST' && p === '/api/music/fav'` |
| 1518 | `req.method === 'POST' && p === '/api/music/fm'` |
| 1533 | `req.method === 'POST' && p === '/api/music/auth'` |
| 1553 | `req.method === 'POST' && p === '/api/music/config'` |
| 1573 | `req.method === 'GET' && p === '/api/export'` |
| 1591 | `req.method === 'POST' && p === '/api/view'` |

## 前端关键键与常量（src/public/app.js）

- localStorage 键：`CURRENT_ACCOUNT_KEY` = `drrr-ai-current-account`；`THEME_KEY` = `drrr-panel-theme`；`FONT_KEY` = `drrr-panel-font`；`TRAYS_KEY` = `drrr-trays-open`；`SIDE_KEY` = `drrr-side-open`；`LOUNGE_DETAIL_KEY` = `drrr-lounge-detail`；`LOUNGE_SORT_KEY` = `drrr-lounge-sort-v2`；`LOUNGE_LANG_KEY` = `drrr-lounge-lang`；`NP_VOL_KEY` = `drrr-np-volume`；`CHAT_SCROLL_MEMORY_KEY` = `drrr-ai-chat-scroll-memory`；`NP_CONSENT_KEY` = `drrr-np-consent`；`NP_SWITCH_PREF_KEY` = `drrr-np-switch-pref`；`NP_SONG_CHOICES_KEY` = `drrr-np-song-choices`；`NP_ROOM_LOCK_KEY` = `drrr-np-room-lock`
- 全局状态 `S` 字段：`accounts`、`accountId`、`state`、`seenTalkKeys`、`oldestTs`、`olderCursor`、`hasMore`、`loadingOlder`、`es`、`historyReady`、`pendingTalks`、`roomLoading`、`showRoomSwitchHistory`、`roomLoadSeq`、`talkStatuses`、`fontFaces`、`fonts`、`skins`、`skinErrors`、`skinsLoaded`、`skinsLoading`、`nicknames`、`hostEditing`、`hostSaving`、`welcomeEditKey`、`welcomeEditDirty`、`welcomePanelOpen`、`welcomeRefreshSeq`、`welcomeLoadError`、`forbiddenEditKey`、`forbiddenEditDirty`、`forbiddenPanelOpen`、`forbiddenRefreshSeq`、`forbiddenLoading`、`forbiddenLoadError`、`diaryToggleSaving`、`musicSongs`、`fmEnabled`、`fmRoamEnabled`、`musicAuthWait`、`loungeRooms`、`dmTarget`、`composeSaving`、`avClickTimer`、`histSeq`、`dragAcctId`、`acctDragMoved`、`acctDragAt`、`acctLongPressAt`、`acctPendingRender`、`unreadNew`、`pendingSwitchUnread`、`stickBottom`、`railFirstEntry`、`railPinned`、`railOverlay`、`selectedMember`
