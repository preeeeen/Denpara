# Denpara 符号索引（自动生成）

> 由 `tools/refresh-symbol-map.js` 扫描当前源码生成，**不要手改**；修改代码后重新运行工具即可。
> 行号只用于快速定位；文件变化后优先按符号名搜索。项目内命令：`node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md`。
> 查询（不要整读本文件）：`--symbol <名>` 或 `--file <相对路径>`，可加 `--json`；生成后用 `--check` 确认索引未过期。

## 文件概览

| 文件 | 行数 | 职责 |
|---|---:|---|
| `index.js` | 83 | 启动入口：加载配置 → AccountManager → PanelServer → startAll |
| `watchdog.js` | 217 | 守护进程：健康检查/崩溃重启/回房/单实例锁 |
| `src/accounts.js` | 3919 | AccountRuntime（账号运行时）+ AccountManager（多账号管理） |
| `src/ai.js` | 2229 | AIBrain：消息处理 / AI 对话 / 发送 / 记忆日结 / 指令 / 定时播报 |
| `src/banlist.js` | 395 | BanList 黑名单 + BanEnforcer 安保 |
| `src/colors.js` | 297 | 名字颜色映射与持久化 |
| `src/config.js` | 453 | 配置默认值 / deepMerge / 账号规范化 |
| `src/conn.js` | 412 | Socket.IO 实时连接封装（new-talk/rewind/控制事件） |
| `src/drrr.js` | 1392 | DRRR HTTP 客户端：登录/进房/大厅/发言/管理/房间设置/会话 |
| `src/hanconv.js` | 65 | 简繁转换 |
| `src/imagehost.js` | 781 | 图床适配：默认 Denpara 专用上传接口/自建接口、配置规范化与 URL 校验 |
| `src/lanshare.js` | 1079 | 局域网分享网关：独立内网端口 / 可选密码与会话 / 白名单反向代理与脱敏 |
| `src/music-library.js` | 176 | 收藏/历史音乐库条目规范化/迁移/去重纯函数（歌名+歌手身份、可选 ID 提示与 lastUrl 缓存） |
| `src/music.js` | 2829 | MusicManager：搜索/点歌/直链兜底/FM/专辑/播放确认 |
| `src/personal.js` | 27 | 个人化后端默认值（不要写死私人值） |
| `src/pow.js` | 267 | PoW 求解器与队列 |
| `src/presence.js` | 56 | PresenceDeduper 成员在场去重辅助 |
| `src/providers.js` | 281 | 多 AI Provider 适配（openai/anthropic/gemini/webhook/custom） |
| `src/proxy.js` | 338 |  |
| `src/room-actions.js` | 432 |  |
| `src/server.js` | 2276 | PanelServer：HTTP 静态资源/API/SSE/配置保存/更新路由 |
| `src/skins.js` | 429 | 皮肤包扫描/校验/静态资源解析（内置 src/skins + 用户 data/skins 文件夹或 zip） |
| `src/store.js` | 90 | JSON 原子持久化 / 路径 / debouncedSaver |
| `src/talk.js` | 546 | talk 规范化 / 系统文案本地化 / 原生命令解析 / URL/mention 工具 |
| `src/updater.js` | 798 | 在线更新：GitHub 分支版本检查 / ZIP 解压 / 敏感信息复制 / 程序替换 |
| `src/watch-search-sources.js` | 555 | 一起看搜索源配置与适配：内置 bilibili 分类搜索 + 苹果 CMS 直链源 |
| `src/watch-sync-server.js` | 1711 | 一起看视频独立同步服务：房间元数据/成员/SSE/聊天/时间接口与 DRRR 房间自动绑定（零依赖 CLI） |
| `src/watch.js` | 1184 | 一起看视频本地桥接：data/watch.json 配置/同步服务转发/本机媒体代理/B 站解析 |
| `src/public/app.js` | 11438 | 面板前端纯 JS：状态/SSE/渲染/配置/音乐/更新 |
| `src/public/temp-log-viewer.js` | 2023 | 临时聊天记录查看器（独立模块） |
| `src/public/watch-mse.js` | 644 | 一起看 B 站 DASH→MSE 轻量播放层（sidx 索引/单 video 双 SourceBuffer 分片加载/seek 与缓存回收） |
| `src/public/watch-together.js` | 7845 | 一起看视频前端独立模块（可拖动悬浮媒体框/正方形点播小框/跟随当前 DRRR 房间自动绑定/媒体同步） |
| `src/public/avatar-palettes.js` | 143 | 头像配色预设 |
| `src/public/bot-commands.js` | 652 | Bot 指令触发词共享定义/解析/校验（UMD） |
| `src/public/bot-events.js` | 468 | Bot 自定义事件共享定义/校验/匹配/模板（UMD） |

## index.js

- 顶层函数/箭头函数：`consoleLine` L12 · `main` L17

## watchdog.js

- 顶层函数/箭头函数：`sleep` L27 · `log` L29 · `archiveLog` L36 · `rememberRoom` L50 · `recallRoom` L62 · `getState` L69 · `panelAlive` L78 · `joinRoom` L87 · `hasExited` L99 · `startClient` L103 · `mainLoop` L121

## src/accounts.js

- **class `AccountRuntime`** — L335

  `constructor` L343 · `_loadRoomLogs` L580 · `_saveChatIndexNow` L631 · `_scheduleSaveChatIndex` L641 · `_onChatLogPushed` L650 · `_isOptimisticEchoDuplicate` L673 · `_roomBucketKey` L700 · `_ensureRoomBucket` L706 · `_activateRoomBucket` L741 · `_pushRoomSwitchLog` L768 · `_beginRoomHistoryGate` L785 · `_appendSelfJoinLog` L819 · `_finalizeRoomHistory` L848 · `_historyGateActive` L866 · `_bufferLiveTalk` L871 · `_bumpUnread` L882 · `listHistoryRooms` L896 · `_logLine` L915 · `emit` L922 · `pushState` L927 · `_applyRoomMetaPatchToRoom` L932 · `_applyRoomMetaPatch` L973 · `_roomMetaPatchFromTalk` L987 · `exactRoomId` L1023 · `colorRoomId` L1032 · `roomKey` L1038 · `_annotateTalk` L1042 · `pushSelfMusicShare` L1054 · `_recordMusicPlay` L1111 · `_recordNpHistory` L1142 · `addMusicFavorite` L1147 · `removeMusicFavorite` L1163 · `replayMusic` L1180 · `hydrateLibraryArtists` L1236 · `toTalk` L1272 · `setMode` L1284 · `_goFull` L1335 · `_goOffline` L1346 · `_newestTalkTime` L1369 · `requestNpRefreshSoon` L1382 · `_wakeLoop` L1395 · `_sleep` L1400 · `_checkScheduledTasks` L1418 · `_startScheduleTicker` L1433 · `_stopScheduleTicker` L1439 · `setPollIntervalMs` L1447 · `_socketFallbackActive` L1468 · `_effectivePollIntervalMs` L1475 · `_initialPollStaggerMs` L1481 · `_pollJitterMs` L1488 · `_is429Error` L1495 · `_recordPoll429` L1505 · `_notePollSuccess` L1521 · `_resetPollRateState` L1530 · `_pollCooldownRemainingMs` L1540 · `_nextPollDelayMs` L1550 · `_clearEmptyRoomCandidate` L1575 · `_canAutoJoinNow` L1582 · `_enterRoomIdle` L1590 · `_resumeRoomIdle` L1609 · `_startEmptyRoomConfirm` L1622 · `_noteRoomAbsent` L1641 · `start` L1659 · `stop` L1680 · `destroy` L1693 · `requestRelogin` L1695 · `findRoomIdByName` L1710 · `_afterEnterRoom` L1717 · `_alignWelcomeRoom` L1750 · `_resetWelcomeRetry` L1763 · `_syncRoomWelcome` L1778 · `refreshRoomWelcome` L1845 · `_emitRoomWelcome` L1861 · `joinConfiguredRoom` L1880 · `_joinRoomShared` L1907 · `manualJoin` L1931 · `manualLeave` L1965 · `nativeLeave` L1991 · `rememberTalkId` L2003 · `_rememberUser` L2014 · `_findKnownUser` L2037 · `_mergeKnownUser` L2047 · `_enrichTalkUsers` L2065 · `_acceptOwnNativeEcho` L2091 · `_pushLocalSelfNotice` L2109 · `_presenceFamily` L2132 · `_presenceSubject` L2140 · `_markPresence` L2152 · `_presenceStateMap` L2158 · `_presenceSubjectKeys` L2170 · `_getPresenceState` L2179 · `_setPresenceState` L2189 · `_reconcilePresenceStates` L2197 · `_syncRoomUsersFromPresence` L2220 · `diffUsers` L2253 · `processTalk` L2267 · `_enrichMusicTalk` L2396 · `_loadRoomHistory` L2429 · `handleSocketTalk` L2502 · `handleSocketRewind` L2541 · `handleSocketControl` L2554 · `ensureSocket` L2613 · `pollOnce` L2631 · `_loginShared` L2806 · `_ensureLoggedIn` L2832 · `_ensureInRoom` L2854 · `_isActive` L2919 · `_confirmEmptyRoom` L2926 · `_onlineStep` L2951 · `_handleLoopError` L2981 · `_runLoop` L3021 · `_mapLogEntry` L3044 · `formatLogEntry` L3076 · `_resolveHistoryBucket` L3079 · `recentHistory` L3095 · `getHistory` L3102 · `exportText` L3133 · `exportRich` L3170 · `snapshot` L3238

- **class `AccountManager`** — L3445

  `constructor` L3449 · `accountDataDir` L3463 · `load` L3466 · `_normalizeRoot` L3487 · `_migrateLegacy` L3510 · `saveConfig` L3541 · `setPanel` L3550 · `broadcast` L3552 · `pushState` L3556 · `accountsChanged` L3561 · `applyRoomMetaChange` L3572 · `listAccounts` L3590 · `reorderAccounts` L3621 · `markRead` L3637 · `setBackground` L3647 · `setAvatarPalette` L3658 · `setAccountSoundEffects` L3671 · `applyPollInterval` L3682 · `requestRoomNpRefresh` L3701 · `publishRoomNp` L3722 · `syncRoomNp` L3757 · `rememberMusicShare` L3791 · `findMusicShare` L3811 · `getRuntime` L3831 · `getAccountConfig` L3833 · `initRuntimes` L3836 · `_createRuntime` L3840 · `startAll` L3851 · `addAccount` L3856 · `removeAccount` L3884 · `setMode` L3896 · `stopAll` L3904

- 顶层函数/箭头函数：`sleep` L32 · `pollPhaseFraction` L50 · `isOptimisticSelfEntry` L84 · `dedupeOptimisticEchoes` L93 · `nowTimeStr` L132 · `dayKeyOfLog` L137 · `fmtDayKeyCN` L149 · `makeId` L154 · `normMusicName` L159 · `npSigOf` L169 · `npTimeOf` L173 · `musicEntryKey` L178 · `copyIfMissing` L182 · `roomLogFileName` L192 · `normalizeMode` L203 · `mapLogEntry` L209 · `isSyntheticChatLogEntry` L241 · `chatLogTs` L245 · `sortChatLogSegments` L251 · `mergeHistoryEntriesIntoChatLogs` L271 · `normalizeChatLogHistoryOrder` L296

## src/ai.js

- **class `AIBrain`** — L63

  `constructor` L70 · `cfg` L143 · `aiEnabled` L144 · `profile` L145 · `whitelist` L146 · `isWhitelisted` L151 · `resetInterjectActivity` L157 · `_activityFactor` L182 · `masterTripcodes` L200 · `_roleLabelFrom` L205 · `_aiReplyAllowed` L213 · `_canReplyNow` L224 · `isMaster` L239 · `_configuredAis` L254 · `_activeAis` L271 · `_primaryAi` L274 · `_splitSystemMessages` L282 · `_chatOnce` L296 · `_limitReply` L333 · `_handleMasterCommand` L342 · `_muteCustomEvent` L378 · `_runCustomEvents` L392 · `_executeCustomEventAction` L456 · `_commandReplyText` L570 · `_commandFailureReplyText` L583 · `_sendCommandFailure` L601 · `_sendCommandResult` L621 · `_handoverHost` L635 · `_roomSetting` L661 · `_handleBanCommand` L692 · `_showBanList` L794 · `_roomBanned` L808 · `_resolveIdentity` L820 · `_lookupId` L829 · `enforceBanlist` L872 · `_execDevCommand` L877 · `saveConfigNow` L897 · `logLine` L904 · `setThought` L911 · `_isSpaceBroadcast` L918 · `_collapseSpaceBroadcasts` L923 · `pushChatLog` L946 · `setChatLogTarget` L994 · `markExtraDirty` L1002 · `startSavers` L1007 · `stopSavers` L1012 · `saveMemoryNow` L1016 · `_rememberEvent` L1019 · `_myNames` L1029 · `_mentionsMe` L1043 · `_cleanIncoming` L1049 · `handleTalk` L1056 · `_guardState` L1289 · `_guard` L1295 · `_executeGuardAction` L1317 · `_recordLeave` L1339 · `_checkRejoin` L1343 · `_queueAsk` L1355 · `_processQueue` L1368 · `_bufferChatMessage` L1380 · `getChatApiUrl` L1401 · `apiFetch` L1408 · `askAPI` L1434 · `_buildPrompt` L1530 · `_triggerBackgroundUpdates` L1544 · `_summarizeIfNeeded` L1582 · `_welcome` L1606 · `_farewell` L1638 · `_cleanReply` L1667 · `splitReply` L1677 · `sendSplitMessage` L1703 · `_selfProfile` L1716 · `_dropPendingNative` L1733 · `claimNativeEcho` L1742 · `_sendNativeCommand` L1765 · `sendAsBot` L1816 · `sendMeAsBot` L1894 · `_renderSchedule` L1919 · `_nextScheduleAt` L1933 · `_resolveHourlyStyle` L1947 · `checkHourlyBroadcast` L1955 · `diaryEnabled` L1993 · `diaryTime` L1998 · `hasDiary` L2010 · `_replaceDated` L2015 · `_chatLogDates` L2023 · `_buildDayTranscript` L2036 · `triggerDailySummary` L2067 · `checkMissingDiaries` L2151 · `checkMissingDiariesIfDue` L2181 · `checkDailySummary` L2202 · `clearMemory` L2215

- **class `DrrrAIError`** — L2226
- 顶层函数/箭头函数：`resolveAlias` L34 · `escapeHtml` L48 · `nowTime` L52 · `nowDate` L53 · `normalizeChatLogText` L58

## src/banlist.js

- **class `BanList`** — L24

  `constructor` L28 · `reload` L37 · `save` L61 · `remember` L71 · `findNameById` L85 · `findIdByName` L90 · `_push` L100 · `add` L119 · `addUser` L139 · `removeUser` L168 · `remove` L192 · `has` L211 · `lines` L221 · `setFromLines` L226 · `snapshot` L246 · `size` L255

- **class `BanEnforcer`** — L280

  `constructor` L289 · `isWhitelisted` L300 · `isHost` L305 · `hits` L312 · `findUser` L325 · `scan` L342 · `banUser` L368

- 顶层函数/箭头函数：`isUserId` L13 · `nameOf` L16 · `nameKey` L19 · `whitelistMatches` L264 · `isWhitelisted` L274

## src/colors.js

- **class `NameColors`** — L123

  `constructor` L125 · `_normalizeAll` L136 · `_normalizeRoom` L140 · `_room` L194 · `keyOf` L205 · `_markDirty` L215 · `flush` L222 · `assign` L236 · `roomColors` L276

- 顶层函数/箭头函数：`clamp` L38 · `hexToHsl` L40 · `hslToHex` L62 · `hashHue` L80 · `iconBaseColor` L90 · `variantColor` L111

## src/config.js

- 顶层函数/箭头函数：`normalizeAvatarPalette` L13 · `normalizeAccountMode` L19 · `normalizePollIntervalMs` L28 · `defaultAccountInfo` L34 · `defaultRoom` L38 · `defaultMusic` L43 · `defaultBackground` L48 · `normalizeHex` L60 · `normalizeComposeMode` L68 · `nextComposeMode` L73 · `normalizeHourlyStyle` L81 · `normalizeBackground` L89 · `defaultBotAI` L113 · `defaultChatAI` L161 · `normalizeAiEntry` L177 · `normalizeAiList` L199 · `normalizeStringList` L219 · `defaultBotAccount` L229 · `defaultChatAccount` L246 · `defaultRootConfig` L262 · `deepMerge` L284 · `normalizeAccountConfig` L306

## src/conn.js

- **class `DrrrSocket`** — L16

  `constructor` L24 · `_t` L48 · `start` L51 · `stop` L65 · `updateLastTime` L75 · `_loop` L80 · `_wsSession` L113 · `_session` L229 · `_open` L258 · `_poll` L274 · `_send` L289 · `_req` L300 · `_handle` L312 · `_dispatch` L358


## src/drrr.js

- **class `DrrrError`** — L81

  `constructor` L82

- **class `CookieJar`** — L89

  `constructor` L90 · `absorb` L91 · `header` L103 · `hasSession` L106 · `clear` L107

- **class `DrrrClient`** — L110

  `constructor` L120 · `_sessionIdentity` L141 · `saveSession` L152 · `restoreSession` L179 · `setDevice` L204 · `_fetch` L211 · `_text` L226 · `_sleep` L228 · `_parseHomeChallenge` L231 · `login` L254 · `_loginRound` L289 · `ensureSession` L397 · `loungeJSON` L405 · `getLoungeChallenge` L428 · `joinRoom` L439 · `createRoom` L503 · `leaveRoom` L540 · `roomJSON` L549 · `_isTransientRoomError` L579 · `_roomJSONRetry` L595 · `roomState` L618 · `_roomStateRetry` L645 · `_sentAlready` L666 · `_postRoom` L698 · `playMusic` L785 · `sendMessage` L821 · `noteSelfEcho` L838 · `_normSendText` L852 · `_nativeEchoMatches` L859 · `_sentCount` L869 · `_waitForSent` L907 · `_sendRetryAfterMs` L927 · `_sendMessageReliable` L945 · `sendMe` L1075 · `kick` L1081 · `ban` L1082 · `unban` L1083 · `handover` L1085 · `_applyLocalHostAfterHandover` L1098 · `unbanUser` L1146 · `updateRoom` L1160 · `_roomUpdateApplied` L1294 · `_mod` L1324 · `_modVerifyApplied` L1341 · `findUser` L1381 · `currentRoom` L1388

- 顶层函数/箭头函数：`normalizeDevice` L43 · `isTransientNetworkError` L49 · `isTransientHttpStatus` L59 · `parseRetryAfterMs` L65

## src/hanconv.js

- 顶层函数/箭头函数：`convert` L45 · `toTraditional` L49 · `toSimplified` L50 · `variants` L55

## src/imagehost.js

- **class `ImageHost`** — L506

  `constructor` L511 · `cfg` L519 · `status` L521 · `_loadCache` L534 · `_cacheGet` L544 · `_cachePut` L552 · `decodeDataUrl` L570 · `upload` L590 · `uploadFromDataUrl` L676 · `uploadFromLocalPath` L699 · `test` L746

- 顶层函数/箭头函数：`decompressLimited` L28 · `sniffImage` L61 · `skipGifSubBlocks` L76 · `gifFrameCount` L88 · `normalizeQqCacheCandidate` L125 · `isAllowedQqCachePath` L143 · `resolveQqCacheImagePath` L149 · `looksLikeImageUrl` L158 · `isLegacy2o7Url` L175 · `normalizeImageHostConfig` L181 · `imageHostPublicView` L236 · `normalizeImageHostRoot` L259 · `pickPath` L308 · `isHttpUrl` L318 · `findFirstHttp` L323 · `extractUrlFromResponse` L337 · `buildDirectUrl` L361 · `isPrivateAddress` L378 · `assertUploadUrl` L396 · `httpRequestOnce` L410 · `isTransientStatus` L441 · `httpRequest` L446 · `buildMultipartBody` L468 · `tryJson` L486 · `resolvePlaceholders` L494

## src/lanshare.js

- **class `LanShareServer`** — L396

  `constructor` L410 · `_setPasswordCred` L441 · `_setCredential` L445 · `exportCredential` L455 · `_verifyPassword` L460 · `setPassword` L470 · `disablePassword` L478 · `passwordEnabled` L485 · `start` L489 · `stop` L529 · `status` L550 · `kickSession` L568 · `kickAll` L575 · `_log` L583 · `_url` L587 · `_resolveHost` L593 · `_originAllowed` L609 · `_json` L619 · `_sendLogin` L633 · `_cookies` L646 · `_clientIp` L648 · `_getSession` L654 · `_isAuthenticated` L664 · `_setSessionCookie` L669 · `_clearSessionCookie` L673 · `_isAllowed` L677 · `_postActionAllowed` L694 · `_handle` L718 · `_handleAuth` L772 · `_proxy` L822 · `_relayResponse` L869

- 顶层函数/箭头函数：`shutdown` L1050

## src/music-library.js

- 顶层函数/箭头函数：`cleanText` L8 · `libraryNormText` L13 · `libraryArtistText` L18 · `librarySongKey` L28 · `splitCombinedSongName` L37 · `normalizeStoredUrl` L47 · `normalizeLibraryEntry` L63 · `mergeLibraryEntry` L101 · `normalizeMusicLibrary` L126 · `cloneLibraryEntry` L158

## src/music.js

- **class `MusicManager`** — L1526

  `constructor` L1527 · `_notify` L1558 · `_commandReplyText` L1566 · `_sendCustomCommandReply` L1580 · `_commandFailureReplyText` L1597 · `_sendCommandFailure` L1616 · `cfg` L1640 · `fmRoamAllowed` L1646 · `_allowSongRequest` L1651 · `fmStatus` L1669 · `_thirdPartyEnabled` L1677 · `_playOfficialOnly` L1682 · `play` L1726 · `_playInner` L1739 · `_playCandidates` L1897 · `_probeReplayUrl` L1958 · `replayLibrarySong` L1970 · `_replayByLibrarySearch` L2030 · `_currentNp` L2087 · `_cachedNp` L2095 · `_npSig` L2100 · `_npMatches` L2106 · `_confirmPlay` L2118 · `_findQqEquivalents` L2139 · `_onPlayed` L2143 · `_schedule` L2175 · `_fmNext` L2182 · `startFm` L2210 · `stopFm` L2233 · `quickPlayAlbum` L2252 · `_startAlbumTimer` L2288 · `_stopAlbumTimer` L2295 · `_saveAlbumState` L2300 · `_loadAlbumState` L2316 · `_clearAlbumState` L2320 · `resumeAlbum` L2325 · `stopAlbum` L2352 · `_albumIsOther` L2367 · `_albumPlayNext` L2374 · `_albumTick` L2434 · `handleChat` L2471 · `quickPlay` L2590 · `_quickPlayInner` L2600 · `nowPlaying` L2808

- 顶层函数/箭头函数：`stripEm` L39 · `baseName` L42 · `normText` L47 · `jget` L55 · `cleanKeyword` L64 · `tokenize` L72 · `isVersionToken` L84 · `looksLikeVersion` L89 · `splitArtists` L99 · `nameConsistent` L106 · `variantTag` L116 · `versionConsistent` L124 · `artistConsistent` L132 · `charOverlap` L140 · `songPop` L150 · `buildArtistIndex` L157 · `buildTitleStats` L166 · `candidateKey` L184 · `artistContains` L190 · `queryTitleRelated` L199 · `stripOriginalIntent` L220 · `queryWantsOriginal` L224 · `queryWantsVariant` L228 · `isCoverTitle` L234 · `isLiveOrAccompaniment` L239 · `queryWantsLive` L246 · `wantsCover` L250 · `titleCore` L256 · `matchInfo` L265 · `scoreMatch` L415 · `qqSearchSongsRaw` L420 · `qqSongToStandard` L427 · `resolveQQAnonymous` L444 · `resolveQQ` L477 · `normalizeNeteaseSong` L500 · `detailCacheGet` L533 · `detailCacheSet` L540 · `applyDetail` L549 · `fetchSongDetails` L584 · `enrichSongs` L608 · `getNeteaseDuration` L644 · `cachedProbe` L654 · `cacheProbe` L662 · `checkOuterUrl` L672 · `anonymousUrlProbe` L710 · `probeNetease` L737 · `resolveNetease` L774 · `probeAudioUrl` L786 · `probeReplayUrl` L830 · `playedAudioUrlOf` L838 · `normalizeAudioUrl` L847 · `resolveIcu` L855 · `icuCandidates` L901 · `resolveGd` L909 · `gdCandidates` L953 · `neCacheGet` L969 · `neCacheSet` L976 · `searchNeteaseDirect` L984 · `searchNetease` L1018 · `searchAlbums` L1031 · `normalizeAlbumSong` L1070 · `getAlbumTracks` L1083 · `searchQQ` L1114 · `searchSongsPage` L1121 · `rankSongs` L1138 · `pickNeteaseCandidates` L1159 · `qqEquivalentCandidates` L1174 · `findQqEquivalents` L1193 · `findNeteaseByArtist` L1215 · `filterArtistMatches` L1270 · `filterLibrarySongMatches` L1280 · `parseProxyStr` L1299 · `queryWinSystemProxy` L1307 · `getProxyAddr` L1321 · `proxiedGet` L1333 · `pickFromPool` L1368 · `artistOverlap` L1377 · `searchPlaylists` L1386 · `getPlaylistTracks` L1391 · `getPlaylistSimilar` L1398 · `getFmNextSong` L1437 · `neteaseOuterUrl` L1523 · `qqPageUrl` L1524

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

- **class `RoomActions`** — L25

  `constructor` L37 · `_ok` L51 · `_fail` L55 · `_publicTarget` L59 · `_notifyChanged` L64 · `_currentRoom` L68 · `_roomUsers` L72 · `isHost` L79 · `roomBanned` L87 · `findRoomUser` L100 · `resolveIdentity` L117 · `_targetInfo` L154 · `_protectReason` L193 · `_protectFail` L202 · `_mapClientError` L209 · `_normalizeRoomPatch` L221 · `updateRoom` L259 · `_appliedRoomFields` L284 · `_banCooldownKey` L309 · `_banCooldownActive` L313 · `_touchBanCooldown` L319 · `kickMember` L324 · `banRoomMember` L345 · `unbanRoomMember` L375 · `transferHost` L399

- 顶层函数/箭头函数：`cleanText` L17 · `userKey` L21

## src/server.js

- **class `PanelServer`** — L85

  `constructor` L92 · `start` L134 · `stop` L147 · `_lanShareCfg` L159 · `_panelActualPort` L177 · `_lanShareStatus` L185 · `_syncLanShare` L202 · `_applyLanShareRuntime` L208 · `_saveLanShare` L239 · `broadcast` L273 · `broadcastAll` L295 · `isWatched` L303 · `_json` L310 · `_body` L316 · `_bodyLimited` L329 · `_isLocalRequest` L352 · `_spawnUpdateRestartHelper` L358 · `_exitForUpdate` L399 · `_static` L409 · `_htmlAttr` L432 · `_serveIndex` L439 · `_serveSkinAsset` L461 · `_fontsDir` L491 · `_fontsManifestFile` L494 · `_loadFontsManifest` L497 · `_saveFontsManifest` L509 · `_fontListPublic` L512 · `_fontFamilyId` L515 · `_rt` L523 · `_route` L530 · `_presetsFile` L1535 · `_loadAiPresets` L1539 · `_saveAiPresets` L1544 · `_presetSummary` L1548 · `_roomPresetsFile` L1567 · `_isRoomHost` L1571 · `_normalizeRoomPresetInput` L1576 · `_normalizeRoomPresetRecord` L1597 · `_loadRoomPresets` L1610 · `_saveRoomPresets` L1624 · `_roomPresetSummary` L1628 · `_botPresetsFile` L1640 · `_loadBotPresets` L1644 · `_saveBotPresets` L1649 · `_botPresetSummary` L1653 · `_prepareBotPreset` L1690 · `_preparePresetAi` L1843 · `_applySave` L1921

- 顶层函数/箭头函数：`mergeImageHostConfig` L32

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

- 顶层函数/箭头函数：`decodeEntities` L113 · `cleanSearchText` L128 · `normalizeMediaUrl` L133 · `normalizePlayUrl` L142 · `parseDurationText` L147 · `listWatchSearchSources` L158 · `getWatchSearchSource` L164 · `parseBilibiliTypeSearch` L178 · `parseBilibiliVideoSearch` L242 · `parseApplePlayUrls` L290 · `parseAppleSearch` L325 · `searchWatchSource` L367 · `extractM3u8FromText` L467 · `extractM3u8FromValue` L480 · `resolveWatchSearchSource` L521

## src/watch-sync-server.js

- **class `WatchSyncServer`** — L312

  `constructor` L346 · `start` L399 · `stop` L440 · `url` L470 · `status` L477 · `_log` L488 · `_clientIp` L495 · `_rateAllow` L504 · `_sweepRateBuckets` L517 · `_sendRateLimited` L524 · `_totalMembers` L528 · `_newRoomId` L536 · `_getRoom` L576 · `_newMember` L580 · `_markDirty` L598 · `_broadcast` L600 · `_broadcastState` L608 · `_broadcastMembers` L613 · `_sendRole` L619 · `_clearWaitTimer` L631 · `_clearStartTimer` L639 · `_onlineCount` L647 · `_allOnlineReady` L653 · `_cancelWaiting` L664 · `_scheduleWaitTimeout` L675 · `_beginWaiting` L684 · `_armWaitStart` L704 · `_releaseWaitStart` L729 · `_handleWaitTimeout` L749 · `_maybeArmWaiting` L767 · `_setMemberReady` L778 · `_transferHost` L801 · `_clearRoomVideo` L829 · `_removeMember` L852 · `_handle` L875 · `_handleCreate` L964 · `_handleDrrrEnter` L990 · `_handleDrrrPeek` L1020 · `_handleJoin` L1060 · `_joinRoom` L1065 · `_handleLeave` L1114 · `_handleHeartbeat` L1130 · `_handleReady` L1150 · `_handleChat` L1168 · `_handleState` L1195 · `_handlePlaylistAppend` L1348 · `_handleStream` L1380 · `_sweep` L1443 · `_saveSnapshot` L1486 · `_loadSnapshot` L1516

- 顶层函数/箭头函数：`safeJsonStringify` L71 · `makeRoomId` L75 · `makeMemberId` L79 · `makeSecret` L83 · `deriveDrrrRoomId` L88 · `normalizeBasePath` L94 · `tokenMatches` L106 · `cleanText` L115 · `cleanName` L123 · `cleanTitle` L127 · `clampPosition` L131 · `clampRate` L137 · `sanitizeVideo` L144 · `decodeURIComponentSafe` L175 · `sanitizePlaylist` L179 · `samePlaylistVideo` L190 · `readBody` L198 · `readJsonBody` L221 · `sendJson` L242 · `sendSseHead` L254 · `sseSend` L265 · `publicMember` L271 · `publicState` L275 · `createWatchSyncServer` L1582 · `parseCli` L1588 · `cliHelp` L1634 · `runCli` L1658

## src/watch.js

- **class `WatchBridge`** — L484

  `constructor` L493 · `_initLockedConfig` L509 · `_log` L529 · `_loadConfig` L533 · `_saveConfig` L564 · `_statePayload` L578 · `handle` L595 · `_handleConnect` L656 · `_proxySync` L686 · `_refererFor` L765 · `_handleProxy` L773 · `_pipeMedia` L792 · `_handleSearch` L846 · `_handleSearchParse` L864 · `_fetchText` L895 · `_fetchJson` L915 · `_expandB23` L940 · `_fetchDanmaku` L957 · `_handleDanmaku` L998 · `_resolveBilibiliPgcEp` L1022 · `_resolveBilibiliPgcPlay` L1048 · `_handleResolve` L1079

- 顶层函数/箭头函数：`makeBuvid3` L73 · `isBilibiliHost` L80 · `safeJson` L95 · `cleanToken` L107 · `readBody` L111 · `readJson` L134 · `parseHttpUrl` L146 · `ipv4Parts` L158 · `isPrivateIPv4` L166 · `normalizeIpString` L183 · `isPrivateIp` L192 · `assertPublicUrl` L206 · `extractBvidFromText` L240 · `normMediaUrl` L246 · `qualityLabel` L253 · `parseBilibiliView` L258 · `pickDashAudio` L281 · `parseByteRange` L292 · `dashMseMeta` L302 · `parseBilibiliPlayUrl` L319 · `decodeXmlText` L426 · `parseBilibiliDanmakuXml` L448

## src/public/app.js

- 顶层函数/箭头函数：`$` L7 · `esc` L8 · `toast` L13 · `apiGet` L21 · `post` L31 · `accountUrl` L45 · `sleep` L50 · `normalizeComposeMode` L122 · `normalizeScheduleStyle` L127 · `nextComposeMode` L132 · `composeModeFromState` L136 · `scheduleStyleFromState` L141 · `renderComposeModeButton` L146 · `allThemes` L191 · `themeById` L194 · `savedThemeId` L199 · `applyTheme` L206 · `syncThemePicker` L214 · `renderThemePicker` L222 · `renderSkinPackHint` L248 · `ensureSkinStylesheets` L259 · `refreshSkins` L281 · `legacyIdbOpen` L323 · `legacyIdbAll` L335 · `legacyIdbDelete` L345 · `arrayBufferToBase64` L355 · `legacyFontBuffer` L364 · `sniffFontExt` L370 · `fetchFontBuffer` L379 · `registerFontFace` L384 · `migrateLegacyFonts` L393 · `loadImportedFonts` L422 · `currentFontSettings` L463 · `applyFontSettings` L475 · `renderFontList` L495 · `bindAppearance` L559 · `avatarShadowFor` L735 · `avatarPaletteOf` L741 · `avatarGradientOf` L749 · `normMode` L762 · `accountById` L766 · `accountLabelOf` L769 · `hexToRgb` L775 · `rgbHex` L780 · `pickHex` L783 · `watermarkColor` L788 · `themeBgHex` L794 · `normalizeBg` L801 · `applyChatBackground` L821 · `applyChatBgForCurrentAccount` L848 · `applyAccounts` L854 · `notifyWatchIconContext` L864 · `loadAccounts` L870 · `markAccountRead` L876 · `finishAccountDrag` L885 · `bindAccountDrag` L916 · `replayAcctPop` L949 · `renderAccounts` L956 · `closeCtxMenu` L1065 · `openCtxMenu` L1069 · `openAccountMenu` L1095 · `toggleAccountSound` L1120 · `openAvatarPaletteModal` L1135 · `openBackgroundModal` L1317 · `setAccountMode` L1419 · `renameAccount` L1427 · `removeAccount` L1437 · `openAddAccountModal` L1450 · `switchAccount` L1489 · `updateDmChip` L1511 · `clearDmTarget` L1523 · `enterDm` L1527 · `insertMention` L1536 · `chatQuoteEnabled` L1556 · `formatQuoteLines` L1565 · `insertQuoteIntoComposer` L1572 · `quoteTalkFromBubble` L1597 · `handleChatQuoteCopy` L1626 · `hideMentionPopup` L1649 · `mentionQueryAtCaret` L1659 · `mentionMembers` L1675 · `positionMentionPopup` L1702 · `paintMentionActive` L1722 · `updateMentionPopup` L1733 · `chooseMention` L1791 · `moveMentionActive` L1807 · `imeNowMs` L1819 · `bindImeGuard` L1822 · `imeEventComposing` L1830 · `imeEnterAction` L1840 · `bindMentionPopup` L1847 · `resetMsgHistory` L1904 · `rememberSelfTalkText` L1909 · `collectOwnMessageHistory` L1914 · `setComposerHistoryValue` L1939 · `composerHistoryUp` L1947 · `composerHistoryDown` L1963 · `canStartComposerHistory` L1980 · `resetTalkViewOnly` L1989 · `resetViewState` L2010 · `connectSoundStream` L2032 · `connectStream` L2051 · `clearRoomLoading` L2161 · `renderRoomSwitchPlaceholder` L2166 · `finishRoomHistoryLoad` L2192 · `loadHistory` L2198 · `refreshState` L2248 · `onState` L2256 · `hostEditingIn` L2356 · `renderTopRoom` L2360 · `renderRoomInfo` L2379 · `beginHostEdit` L2422 · `memberAction` L2493 · `copyText` L2506 · `fallbackCopy` L2514 · `renderHostOptions` L2522 · `hostGreetingKey` L2537 · `renderHostGreeting` L2544 · `onWelcomeDraftInput` L2594 · `refreshHostWelcomeOnOpen` L2608 · `renderMembers` L2633 · `isMobileSideLayout` L2744 · `deviceText` L2757 · `deviceIcon` L2763 · `fmtTalkTime` L2768 · `dayKeyOfTs` L2777 · `fmtChatDate` L2785 · `renderDateSep` L2792 · `refreshDateSeparators` L2803 · `colorForUser` L2817 · `readableOn` L2830 · `recolorChatNames` L2838 · `trimUrlTail` L2868 · `isImageUrl` L2887 · `appendChatTextInline` L2903 · `imageViewerApply` L2969 · `imageViewerZoom` L2979 · `imageViewerActual` L2987 · `closeImageViewer` L2996 · `imageViewerKey` L3005 · `openImageViewer` L3015 · `isSysNameBoundary` L3132 · `isRealSysName` L3135 · `resolveSysUserInfo` L3140 · `collectSysActors` L3168 · `ensureSysUserCard` L3194 · `closeSysUserCard` L3230 · `isSelfChatUser` L3239 · `banlistHasChatUser` L3247 · `whitelistEntryMatches` L3255 · `chatUserWhitelisted` L3264 · `chatUserMatches` L3269 · `chatUserInRoom` L3274 · `chatUserIsHost` L3280 · `chatUserIsMaster` L3284 · `buildChatUserTags` L3293 · `syncBanlistFromShortcut` L3308 · `viewChatUserHistory` L3351 · `addChatUserToBlacklist` L3360 · `removeChatUserFromBlacklist` L3386 · `toggleChatUserWhitelist` L3406 · `showSysUserCard` L3450 · `toggleSysUserCard` L3575 · `makeSysUserNameEl` L3579 · `appendInteractiveSysText` L3600 · `talkNameOf` L3645 · `talkMentionOf` L3651 · `talkPlaylistName` L3656 · `talkMusicLabel` L3661 · `talkMusicEventText` L3673 · `localizeTalkEventText` L3692 · `finalizeTalkMessage` L3740 · `fromLiveTalk` L3763 · `fromHistoryItem` L3785 · `renderTalkNode` L3810 · `talksAtBottom` L3981 · `scrollTalksToBottom` L3986 · `scrollTalksToLatest` L3994 · `scrollTalksToEarliest` L4003 · `soundFxEnabled` L4026 · `knockSoundMuted` L4031 · `accountSoundEnabled` L4036 · `officialLoudness` L4046 · `sfxAudio` L4053 · `playSfx` L4066 · `preloadSfx` L4080 · `soundDedupeHit` L4092 · `isDuplicateNotificationSound` L4105 · `playTalkSound` L4139 · `applyTalkStatusToEl` L4178 · `onTalkStatus` L4209 · `addLiveTalk` L4219 · `onTalkEvent` L4243 · `isNarrowChatBar` L4247 · `bindMobileKeyboardViewport` L4255 · `syncMobileRailUi` L4333 · `markMobileAccountEntered` L4366 · `toggleMobileRailPinned` L4373 · `closeMobileRailOverlay` L4384 · `updateHistoryMeta` L4390 · `updateChatNewBtn` L4402 · `setUnreadNew` L4416 · `updateLoadOlderBtn` L4422 · `onLoadOlderClick` L4449 · `loadOlderTalks` L4454 · `nowHms` L4492 · `setTraysOpen` L4495 · `initTrays` L4510 · `setSideOpen` L4520 · `initSideDrawer` L4545 · `logLineSeverity` L4565 · `logErrorSignature` L4575 · `rebuildLogErrorGroups` L4582 · `renderLogErrors` L4599 · `updateTraysErrorBadges` L4670 · `setLogTab` L4687 · `resetLogState` L4698 · `updateTraysSummary` L4709 · `appendLogLine` L4724 · `firstImageUrlInText` L4754 · `updateComposerPlaceholder` L4771 · `autoGrowComposer` L4776 · `resetComposerAfterSubmit` L4793 · `showCommandFeedback` L4813 · `pumpSendQueue` L4835 · `sendChat` L4864 · `imageHostApiHint` L4919 · `imageHostGet` L4925 · `imageHostPost` L4929 · `imageHostUsable` L4933 · `refreshImageHostStatus` L4944 · `updateImageHostUI` L4956 · `sniffImageMimeFromBytes` L4969 · `fileToDataUrl` L4986 · `shortUrl` L5003 · `fillImageUrl` L5009 · `imageQueueBubble` L5023 · `renderImageQueue` L5036 · `uploadImageFile` L5056 · `uploadImagePath` L5117 · `imageUrlFromClipboardHtml` L5173 · `imageFilePathFromClipboardHtml` L5193 · `imageUrlFromUriList` L5209 · `imageFilesFromDataTransfer` L5223 · `preferredImageFile` L5242 · `handleImageFiles` L5259 · `imageHostPending` L5271 · `chooseImageFile` L5275 · `bindImageHost` L5280 · `updateMediaButton` L5369 · `bindMediaBar` L5374 · `watchMusicSuppressed` L5449 · `npRoomLockWrite` L5455 · `npRoomLockGet` L5461 · `npRoomLockSet` L5480 · `npViewedRoomId` L5503 · `npViewedRoomName` L5511 · `npRoomObservationEntries` L5521 · `npLockedTargetState` L5561 · `npLockedObservation` L5600 · `npLockedActiveInfo` L5604 · `npLockedSongStillWanted` L5607 · `npAdoptLockedSong` L5614 · `npLockedStatusText` L5620 · `npLockPopoverFill` L5637 · `npLockPopoverPosition` L5644 · `npShowLockPopover` L5664 · `npHideLockPopover` L5675 · `npScheduleLockPopover` L5684 · `npRenderRoomLockButton` L5695 · `npMusicBoxText` L5737 · `onRoomNpEvent` L5772 · `npChoiceKey` L5812 · `npSongChoiceMap` L5815 · `npSongChoiceGet` L5831 · `npSongChoiceSet` L5836 · `npRememberEndedKey` L5847 · `npProbeDuration` L5854 · `npIsAlive` L5911 · `npViewedAliveForUi` L5933 · `npConsentSet` L5950 · `npSetConsent` L5959 · `npHasConsent` L5965 · `npAccountLabel` L5968 · `npActiveInfo` L5974 · `roomSyncedNpInfo` L5976 · `viewedNpInfo` L5996 · `artistText` L5997 · `songLabel` L6002 · `npInfo` L6008 · `npSameTrack` L6027 · `currentNp` L6037 · `npRawPosition` L6042 · `npPosition` L6048 · `npTimeExpired` L6055 · `npEnded` L6059 · `npFmt` L6079 · `loadNpAudio` L6083 · `updateNpTime` L6101 · `syncListenEnabled` L6108 · `setNpPlayButton` L6115 · `syncNpPlay` L6124 · `npAutoplayIfAlive` L6163 · `setNpRoomNowUi` L6183 · `npPlayViewedNow` L6212 · `npAdoptCurrentSong` L6231 · `npApplyLockedPlayback` L6253 · `npRenderLockedBar` L6289 · `npRequestUnlockAndPlayViewed` L6358 · `npToggleCurrentRoomLock` L6402 · `npOnRoomLockButtonClick` L6429 · `npUnlockCurrentRoomFromPopover` L6436 · `npSwitchToViewedSong` L6441 · `npSetIdleUi` L6472 · `updateNpBar` L6494 · `npTick` L6728 · `clampNpVolume` L6747 · `npSavedVolume` L6752 · `applyNpVolume` L6759 · `bindNpBar` L6771 · `uiDialogClose` L6913 · `uiDialogOpen` L6934 · `uiConfirm` L6982 · `uiPrompt` L6985 · `bindUiDialog` L6988 · `runModalCleanup` L7027 · `closeModal` L7032 · `openFormModal` L7040 · `openTextModal` L7056 · `optionsHtml` L7082 · `chkHtml` L7092 · `cfgModuleHead` L7097 · `cfgModule` L7104 · `featBar` L7108 · `whitelistToLines` L7117 · `combinedWhitelistToLines` L7126 · `parseWhitelistLines` L7129 · `parseCombinedWhitelist` L7146 · `buildAiBehaviorBars` L7160 · `buildListSection` L7180 · `splitListText` L7199 · `readListSectionPayload` L7228 · `resetListsAutoSave` L7237 · `renderListsAutoSaveStatus` L7258 · `scheduleListsAutoSave` L7291 · `flushListsAutoSave` L7308 · `syncListSectionAfterSave` L7374 · `bindListsAutoSave` L7410 · `flushPendingListsAutoSaves` L7432 · `aiTypeOptions` L7443 · `aiAddrPlaceholder` L7453 · `buildAiCardHtml` L7461 · `renderAiCards` L7495 · `collectAiCards` L7503 · `bindAiEditor` L7553 · `bindAiTabs` L7589 · `validateAiListForSave` L7603 · `readRulesPayload` L7621 · `readAiBehaviorPayload` L7661 · `collectAiPresetFromForm` L7697 · `renderAiPresetList` L7712 · `loadAiPresetsIntoDrawer` L7734 · `bindAiPresets` L7741 · `buildScheduleFields` L7793 · `readScheduleFieldsPayload` L7816 · `buildScheduleSection` L7840 · `buildBotCommandsFields` L7846 · `readCommandAliasesPayload` L7920 · `readCommandRepliesPayload` L7937 · `readCommandFailureRepliesPayload` L7955 · `readCommandWhitelistPayload` L7972 · `buildCommandWhitelistSection` L7986 · `buildCustomEventRuleHtml` L7999 · `buildCustomEventsFields` L8049 · `customEventRowField` L8069 · `syncCustomEventRuleSummary` L8074 · `syncCustomEventRuleRow` L8097 · `renderCustomEventRules` L8119 · `collectCustomEventRuleObjectsFromDom` L8136 · `collectCustomEventsFromForm` L8161 · `newCustomEventRule` L8175 · `bindCustomEvents` L8195 · `collectBotPresetFromForm` L8251 · `renderBotPresetList` L8275 · `loadBotPresetsIntoDrawer` L8306 · `bindBotPresets` L8313 · `buildBotPresetSection` L8366 · `buildBotConfigSection` L8381 · `buildRulesSection` L8413 · `updateUiEls` L8457 · `formatUpdateBranches` L8465 · `formatUpdateNotesForDisplay` L8473 · `updateUiStateInfo` L8487 · `updateStatusText` L8495 · `updateModalBusy` L8513 · `renderUpdateModal` L8517 · `openUpdateModal` L8561 · `dismissUpdateModal` L8580 · `bindUpdateModal` L8590 · `checkForUpdateOnStartup` L8611 · `renderUpdateUi` L8635 · `loadUpdateStatusIntoDrawer` L8656 · `onCheckUpdateClick` L8667 · `stopUpdatePolling` L8692 · `startUpdatePolling` L8696 · `waitForUpdateRestart` L8707 · `onInstallUpdateClick` L8740 · `onUpdateModalInstallClick` L8749 · `runUpdateInstall` L8756 · `bindUpdateControls` L8801 · `buildConfigHtml` L8811 · `bindPollIntervalSecret` L8941 · `proxyStatusText` L8996 · `buildProxySection` L9015 · `bindProxyConfig` L9034 · `buildImageHostSection` L9093 · `bindConfigImageHost` L9153 · `collectImageHostPayload` L9187 · `renderNickCapsules` L9239 · `addNicknames` L9256 · `bindNickCapsules` L9263 · `loadBanlistIntoDrawer` L9280 · `openConfig` L9299 · `readBotSectionPayload` L9465 · `resetBotAutoSave` L9485 · `renderBotAutoSaveStatus` L9504 · `scheduleBotAutoSave` L9537 · `flushBotAutoSave` L9554 · `bindBotAutoSave` L9615 · `flushPendingBotAutoSaves` L9649 · `syncBotSectionAfterSave` L9661 · `saveFeatureToggle` L9754 · `saveConfigModule` L9777 · `renderMusicDrawerFromState` L9853 · `musicLibNormText` L9887 · `musicKeyOf` L9890 · `isMusicFav` L9896 · `appendLibrarySongRow` L9901 · `renderMusicLibrary` L9937 · `switchMusicTab` L9954 · `toggleMusicFavorite` L9959 · `openMusicDrawer` L9973 · `musicSearch` L9980 · `renderMusicSongs` L9990 · `playSong` L10048 · `loungeDetailOn` L10065 · `loungeSortMode` L10069 · `nextLoungeSortMode` L10075 · `updateLoungeSortButton` L10081 · `loungeLangFilter` L10100 · `saveLoungeLangFilter` L10106 · `loungeLanguageName` L10111 · `loungeLanguageOptions` L10117 · `filterLoungeRooms` L10125 · `sortedLoungeRooms` L10131 · `updateLoungeLangButton` L10160 · `renderLoungeLangMenu` L10168 · `afterLoungeLangChange` L10212 · `toggleLoungeLangMenu` L10217 · `loungeTypeSymbols` L10224 · `formatRoomAge` L10232 · `renderLoungeRooms` L10247 · `openLoungeModal` L10376 · `loadLounge` L10389 · `openCreateRoomModal` L10403 · `aiAction` L10453 · `cycleComposeMode` L10461 · `showView` L10487 · `diaryAutoHintText` L10499 · `buildDiaryModalHtml` L10506 · `openDiaryModal` L10523 · `saveHostSettings` L10572 · `roomPresetRoomKey` L10658 · `roomPresetHostState` L10662 · `roomPresetTimeText` L10669 · `roomPresetPreview` L10676 · `roomPresetCurrentHtml` L10681 · `buildRoomPresetModalHtml` L10691 · `fillRoomPresetForm` L10712 · `updateRoomPresetCount` L10719 · `roomPresetMatchSig` L10727 · `setRoomPresetStatus` L10731 · `updateRoomPresetControls` L10738 · `setRoomPresetBusy` L10745 · `renderRoomPresetList` L10753 · `loadRoomPresets` L10803 · `bindRoomPresetModal` L10822 · `openRoomPresetsModal` L10865 · `syncRoomPresetUi` L10893 · `readRoomPresetForm` L10908 · `roomPresetConfirm` L10921 · `editRoomPresetInForm` L10930 · `saveRoomPresetFromModal` L10941 · `applyRoomPresetFromModal` L10982 · `deleteRoomPresetFromModal` L11048 · `init` L11076

## src/public/temp-log-viewer.js

- 顶层函数/箭头函数：`pad2` L49 · `dayKeyFromTs` L50 · `normalizeDayKey` L57 · `fmtDayKeyCN` L61 · `entryDayKey` L65 · `parseFallbackTs` L70 · `musicLabel` L78 · `normalizeEntry` L91 · `deriveRoomName` L164 · `parseTextLog` L175 · `parseLogData` L221 · `parseLogText` L257 · `deviceText` L261 · `deviceIcon` L266 · `readableOn` L271 · `hashColor` L278 · `colorOf` L285 · `fmtTime` L290 · `isNarrow` L300 · `stripExt` L303 · `tcKey` L308 · `normalizeSearchConditionType` L309 · `normalizeSearchConditionValue` L315 · `normalizeSearchConditions` L320 · `describeSearchCondition` L339 · `normalizeSearchFilters` L347 · `hasActiveSearch` L363 · `entryKeywordMatches` L368 · `entrySenderMatches` L375 · `entryTcMatches` L379 · `entryInDateRange` L384 · `entryMatchesCondition` L393 · `entryMatchesNormalized` L402 · `entryMatchesFilters` L413 · `filterEntries` L416 · `readSavedSelection` L422 · `writeSavedSelection` L432 · `rememberedOptionIndex` L442 · `pickInitialRoomIndex` L459 · `cssText` L482 · `injectStyle` L732 · `injectButton` L741 · `ensureDom` L757 · `bindEntryLongPress` L938 · `bindGlobal` L970 · `scrollViewerToLatest` L1018 · `scrollViewerToEarliest` L1033 · `onLoadOlderClick` L1043 · `updateChatBar` L1047 · `setRoomTitle` L1103 · `clearMemory` L1114 · `open` L1135 · `close` L1170 · `readFileText` L1184 · `onFileChosen` L1196 · `viewerFetchJson` L1218 · `currentPanelAccountId` L1229 · `currentPanelRoomId` L1232 · `viewerToast` L1241 · `escLogHtml` L1245 · `currentSavedSource` L1250 · `exportRoomLabel` L1255 · `isExportMenuOpen` L1259 · `isExportPickerOpen` L1262 · `closeExportMenu` L1265 · `syncExportMenuState` L1270 · `toggleExportMenu` L1288 · `triggerExportDownload` L1297 · `exportCurrentRoom` L1306 · `closeExportPicker` L1316 · `openExportPicker` L1321 · `roomOptionLabel` L1379 · `fillRoomSelect` L1383 · `syncDialogLoadButton` L1412 · `syncRoomSelectors` L1419 · `refreshRoomCatalog` L1426 · `loadRoomOption` L1496 · `onDialogLoadRoom` L1525 · `onRoomSwitchChosen` L1530 · `updateSearchRowUi` L1548 · `createSearchRow` L1563 · `getSearchRows` L1595 · `appendSearchRow` L1607 · `setSearchRows` L1621 · `addSearchRowFromButton` L1636 · `removeSearchRow` L1643 · `readSearchInputs` L1653 · `resetSearchInputs` L1660 · `scheduleSearchApply` L1669 · `clearSearchFilters` L1674 · `applySearch` L1678 · `applyPendingSenderFilter` L1704 · `jumpToEntryInTimeline` L1716 · `showEntries` L1749 · `renderDateSepNode` L1790 · `refreshDateSeparators` L1802 · `buildChunk` L1816 · `renderInitial` L1829 · `loadOlder` L1856 · `renderEntry` L1877 · `initModule` L2001

## src/public/watch-mse.js

- 顶层函数/箭头函数：`abortError` L22 · `toUint8` L28 · `fourcc` L39 · `parseSidx` L48 · `mimeWithCodecs` L129 · `resolveTypes` L137 · `canPlay` L152 · `cleanUrls` L156 · `waitIdle` L166 · `appendBuffer` L178 · `removeBuffer` L190 · `bufferedEndOf` L203 · `DashMsePlayer` L212
- **`DashMsePlayer.prototype` 方法**：`_abortTrack` L243 · `_openMediaSource` L250 · `_fetchRange` L283 · `_prepareTrack` L319 · `_makeTrack` L337 · `_appendTrack` L351 · `_evictForQuota` L367 · `_evictOld` L376 · `_findSegmentIndex` L400 · `_isSegmentBuffered` L411 · `_resetTracks` L422 · `_scheduleSeekReset` L440 · `_failPlayback` L452 · `_failTrack` L463 · `_failEndStream` L467 · `_maybeEndStream` L472 · `isEnded` L510 · `_pumpTrack` L514 · `_tick` L551 · `start` L560 · `destroy` L600

## src/public/watch-together.js

- 顶层函数/箭头函数：`el` L220 · `loadQualityPrefs` L223 · `saveQualityPrefs` L238 · `loadDanmakuPrefs` L250 · `saveDanmakuPrefs` L264 · `loadAutoSyncPref` L271 · `saveAutoSyncPref` L279 · `loadAutoNextLocal` L284 · `saveAutoNextLocal` L288 · `syncWatchMusicHold` L297 · `wtNotify` L306 · `escHtml` L315 · `fmtTime` L320 · `fmtClock` L330 · `wtGet` L339 · `wtPostOutcome` L356 · `wtPost` L403 · `wtConfirm` L408 · `proxyUrl` L414 · `modalTemplate` L422 · `ensureModal` L606 · `setFloatPos` L630 · `restoreFloatPos` L646 · `activeVideoAspect` L656 · `syncVideoAspect` L662 · `resetVideoAspect` L680 · `floatMaxWidth` L686 · `floatMaxHeight` L703 · `setFloatWidth` L713 · `setFloatSize` L727 · `restoreFloatSize` L731 · `bindFloatResize` L741 · `bindFloatDrag` L788 · `bindStageDrag` L874 · `loadWatchUiPrefs` L927 · `saveSidePrefs` L950 · `clampSidePos` L960 · `applyDetachedSideGeometry` L972 · `applyPickBoxPlacement` L1022 · `applySidebarUi` L1049 · `setSideOpen` L1086 · `toggleDetached` L1104 · `bindTitleDblClick` L1147 · `bindSideResize` L1166 · `applyPlaylistOpenUi` L1253 · `setPlaylistOpen` L1266 · `applyFavOpenUi` L1272 · `setFavOpen` L1285 · `setPickOpen` L1293 · `wtLoadState` L1309 · `updateToggleUi` L1332 · `updateConfigUi` L1342 · `updateTokenUi` L1350 · `setConnState` L1364 · `wtSaveConfig` L1372 · `wtCheckHealth` L1400 · `hashWantsOpen` L1420 · `setHashOpen` L1423 · `clearHashOpen` L1429 · `readSessionMap` L1436 · `sessionGet` L1444 · `sessionKeyOf` L1451 · `saveSession` L1452 · `readDrrrContext` L1475 · `readDrrrObservations` L1526 · `watchLockRead` L1567 · `watchLockSet` L1588 · `lockHasLocalObserver` L1606 · `lockObserverInfo` L1615 · `bindingKeyOf` L1624 · `setNoRoom` L1628 · `updateLockUi` L1636 · `wtSwitchLockToRoom` L1677 · `wtPromptSwitchToViewedRoom` L1694 · `setBindingHint` L1726 · `startContextPoll` L1734 · `stopContextPoll` L1740 · `watchStatePlaying` L1747 · `peekResultPlaying` L1752 · `updateWatchIcon` L1764 · `wtPeekIconStatus` L1781 · `startWatchIconPoll` L1822 · `refreshWatchIcon` L1831 · `enterDrrrBinding` L1840 · `wtSyncDrrrBinding` L1895 · `wtLeaveRoom` L2017 · `enterRoom` L2061 · `closeStream` L2120 · `cancelWatchReconnect` L2128 · `scheduleWatchReconnect` L2136 · `reconnectWatchSession` L2148 · `nudgeWatchReconnect` L2170 · `handleWatchStreamError` L2178 · `openStream` L2216 · `parseJson` L2299 · `syncHostFromMembers` L2305 · `canControl` L2316 · `viewerPlaylistAddSupported` L2322 · `roomAllowViewerPlaylistAdd` L2327 · `canAddToPlaylist` L2333 · `updatePlaylistAddPermUi` L2338 · `updatePolicyUi` L2359 · `updateBadges` L2379 · `renderMembersPanel` L2398 · `refreshMemberBusyUi` L2492 · `wtTransferWatchHost` L2504 · `setWaitForReady` L2538 · `forceWaitStart` L2584 · `updateRoomUi` L2609 · `updateControlsEnabled` L2653 · `searchAddTargetVideo` L2684 · `updateSearchAddButton` L2697 · `addCurrentSearchToPlaylist` L2712 · `updateSyncUi` L2729 · `waitFeatureSupported` L2756 · `waitStateActive` L2762 · `waitReadyCounts` L2766 · `waitStartKeyOf` L2783 · `updateWaitUi` L2788 · `clearWaitStartTimer` L2852 · `maybeStartFromPlayAt` L2861 · `scheduleWaitStart` L2892 · `maybeStartScheduledWait` L2912 · `localMediaStartBlock` L2923 · `mediaStartDiag` L2951 · `localMediaBufferedAtStart` L2998 · `recordWaitReadyBlock` L3002 · `localMediaReadyForWait` L3009 · `maybeReportReady` L3023 · `reportReadyInner` L3031 · `leaveLocalWaitForManual` L3079 · `withdrawWaitReady` L3099 · `updateDriftHint` L3114 · `updatePlayButtonLabel` L3205 · `wtRefreshWatchIdentity` L3225 · `submitStateEx` L3241 · `submitState` L3319 · `armPendingStart` L3329 · `clearPendingStart` L3335 · `recordPendingStartBlock` L3354 · `nextOpSeq` L3360 · `currentRoomVersion` L3365 · `opRetryDelay` L3370 · `clearPlaybackOp` L3374 · `createVideoOp` L3382 · `createLegacyVideoOp` L3393 · `ensureLegacyVideoOp` L3404 · `reconcileVideoOp` L3411 · `playbackOpMatchesState` L3439 · `reconcilePlaybackOp` L3451 · `reconcilePendingOps` L3472 · `videoOpStartBlockReason` L3478 · `runVideoOpAttempt` L3489 · `pumpVideoOp` L3535 · `submitNewVideo` L3594 · `maybeAutoStartPendingVideo` L3610 · `enqueuePlaybackOp` L3616 · `rollbackPlaybackOp` L3634 · `pumpPlaybackOp` L3649 · `pumpPendingOps` L3702 · `mediaSourceKey` L3708 · `roomPlaybackChanged` L3715 · `qualityPrefKey` L3732 · `biliCanonicalUrl` L3736 · `playlistTitleText` L3752 · `playlistUrlText` L3768 · `roomPlaylist` L3775 · `roomAutoNext` L3780 · `playlistKeysSig` L3787 · `samePlaylistVideo` L3795 · `playlistAlreadyContains` L3809 · `applyPlaylistResponseState` L3818 · `appendPlaylistVideo` L3830 · `nextPlaylistItem` L3885 · `parseSourceInput` L3897 · `finishPlaylistDrag` L3943 · `renderPlaylist` L3961 · `submitPlaylistChange` L4174 · `addInputToPlaylist` L4245 · `playPlaylistItem` L4279 · `removePlaylistItem` L4286 · `cleanFavoriteTitle` L4296 · `normalizeFavoriteDuration` L4304 · `favoriteBiliPage` L4310 · `normalizeFavoriteEntry` L4323 · `normalizeFavoritesList` L4363 · `loadFavorites` L4388 · `saveFavorites` L4402 · `isFavoriteVideo` L4406 · `favoriteToVideo` L4416 · `invalidateFavoriteUi` L4435 · `removeFavoriteAt` L4442 · `addFavorite` L4450 · `collectCurrentFavorite` L4482 · `addLinkFavorite` L4488 · `playFavoriteItem` L4504 · `addFavoriteToPlaylist` L4514 · `updateFavLinkBusyUi` L4532 · `favoritesSignature` L4541 · `renderFavorites` L4566 · `ensurePreloadHost` L4681 · `destroyPreloadSlot` L4694 · `destroyAllPreloads` L4716 · `setPreloadStatus` L4722 · `loadPreloadNative` L4730 · `preloadFallbackNative` L4789 · `createPreloadSlot` L4801 · `startPreloadSlot` L4837 · `localPlaybackRemaining` L4946 · `isLocalNearEndForPreload` L4956 · `isLocalInEndingSegment` L4967 · `computeNeededPreloads` L4979 · `updatePreloadsInner` L5004 · `refreshPreloads` L5023 · `clearPendingNextTimer` L5027 · `clearPendingNext` L5034 · `applyPendingNextNow` L5040 · `armPendingNextFallback` L5047 · `resetPlaylistUiState` L5056 · `setAutoSync` L5070 · `forceSyncToHost` L5099 · `wtApplyState` L5111 · `stopMedia` L5311 · `setOverlay` L5343 · `setSourceHint` L5350 · `setStage` L5354 · `isHlsUrl` L5360 · `renderQualitySelect` L5362 · `rememberBiliPages` L5391 · `renderPartSelect` L5412 · `updateDanmakuStatusUi` L5452 · `normalizeDanmakuItems` L5466 · `clearDanmakuCanvas` L5483 · `syncDanmakuForVideo` L5494 · `danmakuFont` L5557 · `syncDanmakuCanvasSize` L5561 · `ensureDanmakuLayout` L5579 · `lowerBoundDanmaku` L5622 · `drawDanmaku` L5632 · `danmakuFrame` L5691 · `startDanmakuLoop` L5697 · `stopDanmakuLoop` L5702 · `resolveBilibili` L5709 · `proxyBiliUrls` L5722 · `clearMseFailures` L5733 · `handleMseRuntimeError` L5743 · `syncEndedLatchAfterLoad` L5755 · `loadVideoFromState` L5764 · `applyVolume` L5953 · `serverNow` L5962 · `expectedPosition` L5964 · `seekBoth` L5972 · `tryPlay` L5981 · `stopVideoFrameKeepAlive` L5993 · `drawVideoFrameKeepAlive` L6005 · `syncVideoFrameKeepAlive` L6024 · `syncPlayer` L6034 · `userGesture` L6160 · `onMediaPlaying` L6177 · `endedHasPlaybackEvidence` L6195 · `recordEndedRejected` L6204 · `clearEndedRejected` L6219 · `resetEndedMediaForRetry` L6226 · `handleLocalEnded` L6243 · `resetEndStall` L6312 · `isMediaEndReadyForStall` L6317 · `checkEndStall` L6337 · `bufferedRangesOf` L6376 · `intersectBufferedRanges` L6393 · `currentBufferedRanges` L6407 · `fmtSeekPct` L6418 · `clearBufferedUi` L6423 · `updateBufferedUi` L6433 · `setSeekPlayedPct` L6475 · `updateTimeUi` L6487 · `startSyncTimer` L6506 · `stopSyncTimer` L6521 · `stopSyncTimers` L6524 · `startPingTimer` L6528 · `measureOffset` L6536 · `searchSourceFallback` L6585 · `loadSearchSources` L6589 · `applySearchPageUi` L6609 · `setSearchPanelOpen` L6627 · `ensureSearchSourceState` L6644 · `renderSearchSources` L6651 · `makeSearchHint` L6705 · `applySearchAddButtonUi` L6712 · `updateSearchAddButtons` L6726 · `registerSearchAddButton` L6731 · `renderSearchSourceBody` L6744 · `buildSearchCard` L6786 · `renderSearchDetail` L6852 · `runWatchSearch` L6935 · `ensureWatchRoomForSearchPlay` L7013 · `resolveSearchItemVideo` L7030 · `addSearchItemToPlaylist` L7060 · `playSearchItem` L7085 · `loadSourceFromInput` L7122 · `reloadBilibili` L7148 · `applyScrubPreview` L7158 · `scheduleScrubPreview` L7167 · `cancelScrubPreview` L7176 · `leaveAutoSyncForLocalAction` L7184 · `toggleLocalPlayback` L7191 · `optimisticHostTogglePlayback` L7226 · `bindUi` L7252 · `onMediaError` L7693 · `currentLocalTime` L7723 · `openModal` L7730 · `closeModal` L7774 · `init` L7796

## src/public/avatar-palettes.js

- 顶层函数/箭头函数：`isAvatarPaletteId` L122 · `resolveAvatarPalette` L126 · `avatarPaletteGradient` L131 · `palettesByHue` L135

## src/public/bot-commands.js

- 顶层函数/箭头函数：`hasOwn` L71 · `asciiLower` L76 · `normalizeAliasText` L81 · `aliasKey` L86 · `splitAliasInput` L91 · `isNativeConflict` L102 · `aliasFormatError` L115 · `validateCommandAliases` L130 · `sanitizeCommandAliases` L180 · `getCustomAliases` L211 · `legacyMasterCandidates` L231 · `legacyMusicCandidates` L272 · `matchCustomAlias` L303 · `matchCommand` L339 · `getCommand` L372 · `commandsByGroup` L376 · `isReplyable` L382 · `defaultCommandReplies` L387 · `validateCommandReplies` L397 · `sanitizeCommandReplies` L424 · `renderCommandReply` L442 · `defaultCommandFailureReplies` L461 · `isFailureReplyable` L468 · `validateCommandFailureReplies` L473 · `sanitizeCommandFailureReplies` L503 · `defaultCommandWhitelist` L522 · `normalizeCommandWhitelistEntry` L527 · `validateCommandWhitelist` L539 · `sanitizeCommandWhitelist` L577 · `isCommandAllowed` L596

## src/public/bot-events.js

- 顶层函数/箭头函数：`hasOwn` L66 · `isPlainObject` L70 · `charLen` L75 · `clampChars` L79 · `defaultCustomEvents` L85 · `isUnsafeRegexPattern` L97 · `validateCustomEvents` L217 · `sanitizeCustomEvents` L343 · `eventKeyForTalk` L368 · `matchesCustomEventRule` L390 · `renderEventTemplate` L430 · `getEvent` L441 · `getAction` L445

## HTTP 路由（src/server.js）

| 行 | 条件/路由 |
|---:|---|
| 537 | `req.method === 'GET' && p === '/api/skins'` |
| 549 | `p.startsWith('/api/watch') && await this.watch.handle(req, res, url)) return;` |
| 552 | `req.method === 'GET' && p === '/api/sound-stream'` |
| 564 | `req.method === 'GET' && p === '/api/stream'` |
| 582 | `p.startsWith('/api/imagehost')` |
| 583 | `req.method === 'GET' && p === '/api/imagehost/status'` |
| 588 | `req.method === 'POST' && p === '/api/imagehost/upload'` |
| 597 | `req.method === 'POST' && p === '/api/imagehost/upload-local'` |
| 613 | `req.method === 'POST' && p === '/api/imagehost/test'` |
| 622 | `p === '/api/fonts/file'` |
| 638 | `p === '/api/fonts'` |
| 698 | `req.method === 'POST' && p === '/api/client/config'` |
| 733 | `req.method === 'GET' && p === '/api/lanshare'` |
| 736 | `req.method === 'POST' && p === '/api/lanshare'` |
| 747 | `req.method === 'GET' && p === '/api/update/status'` |
| 750 | `req.method === 'POST' && p === '/api/update/check'` |
| 758 | `req.method === 'POST' && p === '/api/update/install'` |
| 793 | `req.method === 'GET' && p === '/api/accounts'` |
| 796 | `req.method === 'POST' && p === '/api/accounts'` |
| 855 | `req.method === 'GET' && p === '/api/state'` |
| 862 | `req.method === 'GET' && p === '/api/history/rooms'` |
| 867 | `req.method === 'GET' && p === '/api/history/log'` |
| 874 | `req.method === 'GET' && p === '/api/history'` |
| 886 | `req.method === 'POST' && p === '/api/send'` |
| 955 | `p === '/api/ai/presets'` |
| 1014 | `p === '/api/bot/presets'` |
| 1073 | `req.method === 'POST' && p === '/api/ai'` |
| 1156 | `req.method === 'POST' && p === '/api/mod'` |
| 1172 | `req.method === 'GET' && p === '/api/lounge'` |
| 1240 | `req.method === 'POST' && p === '/api/room'` |
| 1292 | `p === '/api/room/presets'` |
| 1362 | `req.method === 'GET' && p === '/api/banlist'` |
| 1368 | `req.method === 'POST' && p === '/api/banlist'` |
| 1414 | `req.method === 'GET' && p === '/api/music/search'` |
| 1426 | `req.method === 'POST' && p === '/api/music/play'` |
| 1442 | `req.method === 'POST' && p === '/api/music/fav'` |
| 1452 | `req.method === 'POST' && p === '/api/music/fm'` |
| 1467 | `req.method === 'POST' && p === '/api/music/config'` |
| 1487 | `req.method === 'GET' && p === '/api/export'` |
| 1505 | `req.method === 'POST' && p === '/api/view'` |

## 前端关键键与常量（src/public/app.js）

- localStorage 键：`CURRENT_ACCOUNT_KEY` = `drrr-ai-current-account`；`THEME_KEY` = `drrr-panel-theme`；`FONT_KEY` = `drrr-panel-font`；`TRAYS_KEY` = `drrr-trays-open`；`SIDE_KEY` = `drrr-side-open`；`LOUNGE_DETAIL_KEY` = `drrr-lounge-detail`；`LOUNGE_SORT_KEY` = `drrr-lounge-sort`；`LOUNGE_LANG_KEY` = `drrr-lounge-lang`；`NP_VOL_KEY` = `drrr-np-volume`；`NP_CONSENT_KEY` = `drrr-np-consent`；`NP_SWITCH_PREF_KEY` = `drrr-np-switch-pref`；`NP_SONG_CHOICES_KEY` = `drrr-np-song-choices`；`NP_ROOM_LOCK_KEY` = `drrr-np-room-lock`
- 全局状态 `S` 字段：`accounts`、`accountId`、`state`、`seenTalkKeys`、`oldestTs`、`olderCursor`、`hasMore`、`loadingOlder`、`es`、`historyReady`、`pendingTalks`、`roomLoading`、`showRoomSwitchHistory`、`roomLoadSeq`、`talkStatuses`、`fontFaces`、`fonts`、`skins`、`skinErrors`、`skinsLoaded`、`skinsLoading`、`nicknames`、`hostEditing`、`hostSaving`、`welcomeEditKey`、`welcomeEditDirty`、`welcomePanelOpen`、`welcomeRefreshSeq`、`diaryToggleSaving`、`musicSongs`、`fmEnabled`、`fmRoamEnabled`、`loungeRooms`、`dmTarget`、`composeSaving`、`avClickTimer`、`histSeq`、`dragAcctId`、`acctDragMoved`、`acctDragAt`、`acctLongPressAt`、`acctPendingRender`、`unreadNew`、`stickBottom`、`railFirstEntry`、`railPinned`、`railOverlay`、`selectedMember`
