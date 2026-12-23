# Denpara 符号索引（自动生成）

> 由 `tools/refresh-symbol-map.js` 扫描当前源码生成，**不要手改**；修改代码后重新运行工具即可。
> 行号只用于快速定位；文件变化后优先按符号名搜索。项目内命令：`node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md`。

## 文件概览

| 文件 | 行数 | 职责 |
|---|---:|---|
| `index.js` | 66 | 启动入口：加载配置 → AccountManager → PanelServer → startAll |
| `watchdog.js` | 199 | 守护进程：健康检查/崩溃重启/回房/单实例锁 |
| `src/accounts.js` | 3301 | AccountRuntime（账号运行时）+ AccountManager（多账号管理） |
| `src/ai.js` | 2199 | AIBrain：消息处理 / AI 对话 / 发送 / 记忆日结 / 指令 / 定时播报 |
| `src/banlist.js` | 343 | BanList 黑名单 + BanEnforcer 安保 |
| `src/colors.js` | 297 | 名字颜色映射与持久化 |
| `src/config.js` | 410 | 配置默认值 / deepMerge / 账号规范化 |
| `src/conn.js` | 407 | Socket.IO 实时连接封装（new-talk/rewind/控制事件） |
| `src/drrr.js` | 1299 | DRRR HTTP 客户端：登录/进房/大厅/发言/管理/房间设置/会话 |
| `src/hanconv.js` | 65 | 简繁转换 |
| `src/music-library.js` | 176 | 收藏/历史音乐库条目规范化/迁移/去重纯函数（歌名+歌手身份、可选 ID 提示与 lastUrl 缓存） |
| `src/music.js` | 2814 | MusicManager：搜索/点歌/直链兜底/FM/专辑/播放确认 |
| `src/personal.js` | 27 | 个人化后端默认值（不要写死私人值） |
| `src/pow.js` | 267 | PoW 求解器与队列 |
| `src/presence.js` | 56 | PresenceDeduper 成员在场去重辅助 |
| `src/providers.js` | 281 | 多 AI Provider 适配（openai/anthropic/gemini/webhook/custom） |
| `src/server.js` | 1677 | PanelServer：HTTP 静态资源/API/SSE/配置保存/更新路由 |
| `src/store.js` | 90 | JSON 原子持久化 / 路径 / debouncedSaver |
| `src/talk.js` | 488 | talk 规范化 / 系统文案本地化 / 原生命令解析 / URL/mention 工具 |
| `src/updater.js` | 747 | 在线更新：GitHub 分支版本检查 / ZIP 解压 / 敏感信息复制 / 程序替换 |
| `src/public/app.js` | 8508 | 面板前端纯 JS：状态/SSE/渲染/配置/音乐/更新 |
| `src/public/temp-log-viewer.js` | 1401 | 临时聊天记录查看器（独立模块） |
| `src/public/avatar-palettes.js` | 143 | 头像配色预设 |
| `src/public/bot-commands.js` | 652 | Bot 指令触发词共享定义/解析/校验（UMD） |
| `src/public/bot-events.js` | 468 | Bot 自定义事件共享定义/校验/匹配/模板（UMD） |

## index.js

- 顶层函数/箭头函数：`consoleLine` L11 · `main` L16

## watchdog.js

- 顶层函数/箭头函数：`sleep` L26 · `log` L28 · `archiveLog` L35 · `rememberRoom` L49 · `recallRoom` L61 · `getState` L68 · `joinRoom` L76 · `hasExited` L88 · `startClient` L92 · `mainLoop` L110

## src/accounts.js

- **class `AccountRuntime`** — L291

  `constructor` L299 · `_loadRoomLogs` L502 · `_saveChatIndexNow` L553 · `_scheduleSaveChatIndex` L563 · `_onChatLogPushed` L572 · `_isOptimisticEchoDuplicate` L595 · `_roomBucketKey` L622 · `_ensureRoomBucket` L628 · `_activateRoomBucket` L663 · `_pushRoomSwitchLog` L690 · `_beginRoomHistoryGate` L707 · `_appendSelfJoinLog` L741 · `_finalizeRoomHistory` L770 · `_historyGateActive` L788 · `_bufferLiveTalk` L793 · `_bumpUnread` L804 · `listHistoryRooms` L818 · `_logLine` L837 · `emit` L844 · `pushState` L849 · `_applyRoomMetaPatchToRoom` L854 · `_applyRoomMetaPatch` L891 · `_roomMetaPatchFromTalk` L905 · `colorRoomId` L941 · `roomKey` L949 · `_annotateTalk` L953 · `pushSelfMusicShare` L965 · `_recordMusicPlay` L1022 · `_recordNpHistory` L1053 · `addMusicFavorite` L1058 · `removeMusicFavorite` L1074 · `replayMusic` L1091 · `hydrateLibraryArtists` L1147 · `toTalk` L1183 · `setMode` L1195 · `_goFull` L1240 · `_goOffline` L1251 · `_newestTalkTime` L1271 · `requestNpRefreshSoon` L1284 · `_wakeLoop` L1297 · `_sleep` L1302 · `start` L1320 · `stop` L1340 · `destroy` L1351 · `requestRelogin` L1353 · `findRoomIdByName` L1366 · `_afterEnterRoom` L1373 · `joinConfiguredRoom` L1396 · `_joinRoomShared` L1423 · `manualJoin` L1447 · `manualLeave` L1480 · `nativeLeave` L1505 · `rememberTalkId` L1517 · `_rememberUser` L1528 · `_findKnownUser` L1551 · `_mergeKnownUser` L1561 · `_enrichTalkUsers` L1579 · `_acceptOwnNativeEcho` L1605 · `_pushLocalSelfNotice` L1623 · `_presenceFamily` L1646 · `_presenceSubject` L1654 · `_markPresence` L1666 · `_presenceStateMap` L1672 · `_presenceSubjectKeys` L1684 · `_getPresenceState` L1693 · `_setPresenceState` L1703 · `_reconcilePresenceStates` L1711 · `_syncRoomUsersFromPresence` L1734 · `diffUsers` L1767 · `processTalk` L1781 · `_enrichMusicTalk` L1905 · `_loadRoomHistory` L1938 · `handleSocketTalk` L2010 · `handleSocketRewind` L2049 · `handleSocketControl` L2062 · `ensureSocket` L2115 · `pollOnce` L2133 · `_loginShared` L2310 · `_ensureLoggedIn` L2334 · `_ensureInRoom` L2356 · `_isActive` L2411 · `_onlineStep` L2413 · `_handleLoopError` L2432 · `_runLoop` L2466 · `_mapLogEntry` L2482 · `formatLogEntry` L2514 · `_resolveHistoryBucket` L2517 · `recentHistory` L2533 · `getHistory` L2540 · `exportText` L2571 · `exportRich` L2608 · `snapshot` L2676

- **class `AccountManager`** — L2852

  `constructor` L2856 · `accountDataDir` L2870 · `load` L2873 · `_normalizeRoot` L2894 · `_migrateLegacy` L2912 · `saveConfig` L2940 · `setPanel` L2949 · `broadcast` L2951 · `pushState` L2955 · `accountsChanged` L2960 · `applyRoomMetaChange` L2971 · `listAccounts` L2989 · `reorderAccounts` L3019 · `markRead` L3035 · `setBackground` L3045 · `setAvatarPalette` L3056 · `setAccountSoundEffects` L3069 · `requestRoomNpRefresh` L3083 · `publishRoomNp` L3104 · `syncRoomNp` L3139 · `rememberMusicShare` L3173 · `findMusicShare` L3193 · `getRuntime` L3213 · `getAccountConfig` L3215 · `initRuntimes` L3218 · `_createRuntime` L3222 · `startAll` L3233 · `addAccount` L3238 · `removeAccount` L3266 · `setMode` L3278 · `stopAll` L3286

- 顶层函数/箭头函数：`sleep` L28 · `isOptimisticSelfEntry` L54 · `dedupeOptimisticEchoes` L63 · `nowTimeStr` L102 · `dayKeyOfLog` L107 · `fmtDayKeyCN` L119 · `makeId` L124 · `normMusicName` L129 · `npSigOf` L139 · `npTimeOf` L143 · `musicEntryKey` L148 · `copyIfMissing` L152 · `roomLogFileName` L162 · `normalizeMode` L173 · `mapLogEntry` L179 · `isSyntheticChatLogEntry` L211 · `chatLogTs` L215 · `sortChatLogSegments` L221 · `mergeHistoryEntriesIntoChatLogs` L241 · `normalizeChatLogHistoryOrder` L264

## src/ai.js

- **class `AIBrain`** — L62

  `constructor` L69 · `cfg` L132 · `aiEnabled` L133 · `profile` L134 · `whitelist` L135 · `isWhitelisted` L140 · `resetInterjectActivity` L146 · `_activityFactor` L171 · `masterTripcodes` L189 · `_roleLabelFrom` L194 · `_aiReplyAllowed` L202 · `_canReplyNow` L213 · `isMaster` L228 · `_configuredAis` L243 · `_activeAis` L260 · `_primaryAi` L263 · `_splitSystemMessages` L271 · `_chatOnce` L285 · `_limitReply` L322 · `_handleMasterCommand` L331 · `_muteCustomEvent` L367 · `_runCustomEvents` L381 · `_executeCustomEventAction` L445 · `_commandReplyText` L551 · `_commandFailureReplyText` L564 · `_sendCommandFailure` L582 · `_sendCommandResult` L602 · `_handoverHost` L616 · `_roomSetting` L643 · `_handleBanCommand` L675 · `_showBanList` L762 · `_roomBanned` L776 · `_resolveIdentity` L793 · `_lookupId` L827 · `enforceBanlist` L870 · `_execDevCommand` L875 · `saveConfigNow` L895 · `logLine` L902 · `setThought` L909 · `_isSpaceBroadcast` L916 · `_collapseSpaceBroadcasts` L921 · `pushChatLog` L944 · `setChatLogTarget` L992 · `markExtraDirty` L1000 · `startSavers` L1005 · `stopSavers` L1010 · `saveMemoryNow` L1014 · `_rememberEvent` L1017 · `_myNames` L1027 · `_mentionsMe` L1041 · `_cleanIncoming` L1047 · `handleTalk` L1054 · `_guardState` L1287 · `_guard` L1293 · `_executeGuardAction` L1315 · `_recordLeave` L1334 · `_checkRejoin` L1338 · `_queueAsk` L1350 · `_processQueue` L1363 · `_bufferChatMessage` L1375 · `getChatApiUrl` L1396 · `apiFetch` L1403 · `askAPI` L1429 · `_buildPrompt` L1525 · `_triggerBackgroundUpdates` L1539 · `_summarizeIfNeeded` L1577 · `_welcome` L1601 · `_farewell` L1633 · `_cleanReply` L1662 · `splitReply` L1672 · `sendSplitMessage` L1698 · `_selfProfile` L1711 · `_dropPendingNative` L1728 · `claimNativeEcho` L1737 · `_sendNativeCommand` L1760 · `sendAsBot` L1811 · `sendMeAsBot` L1889 · `_renderSchedule` L1914 · `_nextScheduleAt` L1928 · `checkHourlyBroadcast` L1941 · `diaryTime` L1972 · `hasDiary` L1984 · `_replaceDated` L1989 · `_chatLogDates` L1997 · `_buildDayTranscript` L2010 · `triggerDailySummary` L2041 · `checkMissingDiaries` L2124 · `checkMissingDiariesIfDue` L2153 · `checkDailySummary` L2173 · `clearMemory` L2185

- **class `DrrrAIError`** — L2196
- 顶层函数/箭头函数：`resolveAlias` L33 · `escapeHtml` L47 · `nowTime` L51 · `nowDate` L52 · `normalizeChatLogText` L57

## src/banlist.js

- **class `BanList`** — L26

  `constructor` L30 · `reload` L39 · `save` L63 · `remember` L73 · `findNameById` L87 · `findIdByName` L92 · `_push` L102 · `add` L121 · `remove` L136 · `has` L155 · `lines` L165 · `setFromLines` L170 · `snapshot` L190 · `size` L199

- **class `BanEnforcer`** — L224

  `constructor` L232 · `isWhitelisted` L243 · `isHost` L248 · `hits` L255 · `findUser` L268 · `scan` L285 · `banUser` L311

- 顶层函数/箭头函数：`isUserId` L15 · `nameOf` L18 · `nameKey` L21 · `whitelistMatches` L208 · `isWhitelisted` L218

## src/colors.js

- **class `NameColors`** — L123

  `constructor` L125 · `_normalizeAll` L136 · `_normalizeRoom` L140 · `_room` L194 · `keyOf` L205 · `_markDirty` L215 · `flush` L222 · `assign` L236 · `roomColors` L276

- 顶层函数/箭头函数：`clamp` L38 · `hexToHsl` L40 · `hslToHex` L62 · `hashHue` L80 · `iconBaseColor` L90 · `variantColor` L111

## src/config.js

- 顶层函数/箭头函数：`normalizeAvatarPalette` L13 · `normalizeAccountMode` L19 · `defaultAccountInfo` L24 · `defaultRoom` L28 · `defaultMusic` L33 · `defaultBackground` L38 · `normalizeHex` L50 · `normalizeComposeMode` L58 · `nextComposeMode` L63 · `normalizeBackground` L69 · `defaultBotAI` L93 · `defaultChatAI` L140 · `normalizeAiEntry` L155 · `normalizeAiList` L177 · `normalizeStringList` L197 · `defaultBotAccount` L207 · `defaultChatAccount` L224 · `defaultRootConfig` L240 · `deepMerge` L249 · `normalizeAccountConfig` L271

## src/conn.js

- **class `DrrrSocket`** — L16

  `constructor` L24 · `_t` L48 · `start` L51 · `stop` L65 · `updateLastTime` L75 · `_loop` L80 · `_wsSession` L108 · `_session` L224 · `_open` L253 · `_poll` L269 · `_send` L284 · `_req` L295 · `_handle` L307 · `_dispatch` L353


## src/drrr.js

- **class `DrrrError`** — L67

  `constructor` L68

- **class `CookieJar`** — L75

  `constructor` L76 · `absorb` L77 · `header` L89 · `hasSession` L92 · `clear` L93

- **class `DrrrClient`** — L96

  `constructor` L106 · `_sessionIdentity` L125 · `saveSession` L136 · `restoreSession` L163 · `setDevice` L188 · `_fetch` L195 · `_text` L210 · `_sleep` L212 · `_parseHomeChallenge` L215 · `login` L238 · `_loginRound` L273 · `ensureSession` L381 · `loungeJSON` L389 · `getLoungeChallenge` L412 · `joinRoom` L423 · `createRoom` L487 · `leaveRoom` L524 · `roomJSON` L533 · `_isTransientRoomError` L562 · `_roomJSONRetry` L578 · `_sentAlready` L601 · `_postRoom` L633 · `playMusic` L720 · `sendMessage` L756 · `noteSelfEcho` L773 · `_normSendText` L787 · `_nativeEchoMatches` L794 · `_sentCount` L804 · `_waitForSent` L842 · `_sendRetryAfterMs` L862 · `_sendMessageReliable` L880 · `sendMe` L1001 · `kick` L1007 · `ban` L1008 · `unban` L1009 · `handover` L1011 · `_applyLocalHostAfterHandover` L1024 · `unbanUser` L1072 · `updateRoom` L1086 · `_roomUpdateApplied` L1207 · `_mod` L1231 · `_modVerifyApplied` L1248 · `findUser` L1288 · `currentRoom` L1295

- 顶层函数/箭头函数：`normalizeDevice` L43 · `isTransientNetworkError` L49 · `isTransientHttpStatus` L59

## src/hanconv.js

- 顶层函数/箭头函数：`convert` L45 · `toTraditional` L49 · `toSimplified` L50 · `variants` L55

## src/music-library.js

- 顶层函数/箭头函数：`cleanText` L8 · `libraryNormText` L13 · `libraryArtistText` L18 · `librarySongKey` L28 · `splitCombinedSongName` L37 · `normalizeStoredUrl` L47 · `normalizeLibraryEntry` L63 · `mergeLibraryEntry` L101 · `normalizeMusicLibrary` L126 · `cloneLibraryEntry` L158

## src/music.js

- **class `MusicManager`** — L1526

  `constructor` L1527 · `_notify` L1558 · `_commandReplyText` L1566 · `_sendCustomCommandReply` L1580 · `_commandFailureReplyText` L1597 · `_sendCommandFailure` L1616 · `cfg` L1640 · `_allowSongRequest` L1646 · `fmStatus` L1664 · `_thirdPartyEnabled` L1672 · `_playOfficialOnly` L1677 · `play` L1721 · `_playInner` L1734 · `_playCandidates` L1892 · `_probeReplayUrl` L1953 · `replayLibrarySong` L1965 · `_replayByLibrarySearch` L2025 · `_currentNp` L2082 · `_cachedNp` L2090 · `_npSig` L2095 · `_npMatches` L2101 · `_confirmPlay` L2113 · `_findQqEquivalents` L2134 · `_onPlayed` L2138 · `_schedule` L2170 · `_fmNext` L2177 · `startFm` L2205 · `stopFm` L2223 · `quickPlayAlbum` L2242 · `_startAlbumTimer` L2278 · `_stopAlbumTimer` L2285 · `_saveAlbumState` L2290 · `_loadAlbumState` L2306 · `_clearAlbumState` L2310 · `resumeAlbum` L2315 · `stopAlbum` L2342 · `_albumIsOther` L2357 · `_albumPlayNext` L2364 · `_albumTick` L2424 · `handleChat` L2461 · `quickPlay` L2575 · `_quickPlayInner` L2585 · `nowPlaying` L2793

- 顶层函数/箭头函数：`stripEm` L39 · `baseName` L42 · `normText` L47 · `jget` L55 · `cleanKeyword` L64 · `tokenize` L72 · `isVersionToken` L84 · `looksLikeVersion` L89 · `splitArtists` L99 · `nameConsistent` L106 · `variantTag` L116 · `versionConsistent` L124 · `artistConsistent` L132 · `charOverlap` L140 · `songPop` L150 · `buildArtistIndex` L157 · `buildTitleStats` L166 · `candidateKey` L184 · `artistContains` L190 · `queryTitleRelated` L199 · `stripOriginalIntent` L220 · `queryWantsOriginal` L224 · `queryWantsVariant` L228 · `isCoverTitle` L234 · `isLiveOrAccompaniment` L239 · `queryWantsLive` L246 · `wantsCover` L250 · `titleCore` L256 · `matchInfo` L265 · `scoreMatch` L415 · `qqSearchSongsRaw` L420 · `qqSongToStandard` L427 · `resolveQQAnonymous` L444 · `resolveQQ` L477 · `normalizeNeteaseSong` L500 · `detailCacheGet` L533 · `detailCacheSet` L540 · `applyDetail` L549 · `fetchSongDetails` L584 · `enrichSongs` L608 · `getNeteaseDuration` L644 · `cachedProbe` L654 · `cacheProbe` L662 · `checkOuterUrl` L672 · `anonymousUrlProbe` L710 · `probeNetease` L737 · `resolveNetease` L774 · `probeAudioUrl` L786 · `probeReplayUrl` L830 · `playedAudioUrlOf` L838 · `normalizeAudioUrl` L847 · `resolveIcu` L855 · `icuCandidates` L901 · `resolveGd` L909 · `gdCandidates` L953 · `neCacheGet` L969 · `neCacheSet` L976 · `searchNeteaseDirect` L984 · `searchNetease` L1018 · `searchAlbums` L1031 · `normalizeAlbumSong` L1070 · `getAlbumTracks` L1083 · `searchQQ` L1114 · `searchSongsPage` L1121 · `rankSongs` L1138 · `pickNeteaseCandidates` L1159 · `qqEquivalentCandidates` L1174 · `findQqEquivalents` L1193 · `findNeteaseByArtist` L1215 · `filterArtistMatches` L1270 · `filterLibrarySongMatches` L1280 · `parseProxyStr` L1299 · `queryWinSystemProxy` L1307 · `getProxyAddr` L1321 · `proxiedGet` L1333 · `pickFromPool` L1368 · `artistOverlap` L1377 · `searchPlaylists` L1386 · `getPlaylistTracks` L1391 · `getPlaylistSimilar` L1398 · `getFmNextSong` L1437 · `neteaseOuterUrl` L1523 · `qqPageUrl` L1524

## src/pow.js

- 顶层函数/箭头函数：`sha256hex` L12 · `_validate` L16 · `defaultThreads` L28 · `solvePoW` L39 · `enqueuePow` L93 · `pumpPowQueue` L114 · `runPowJob` L142 · `solvePoWAsync` L156 · `buildAnswer` L256

## src/presence.js

- **class `PresenceDeduper`** — L7

  `constructor` L12 · `_key` L18 · `isDuplicate` L25 · `mark` L32 · `forget` L45 · `clear` L50


## src/providers.js

- 顶层函数/箭头函数：`expandEnv` L13 · `requestJson` L30 · `contentToText` L51 · `appendPath` L64 · `getPath` L71 · `renderTemplate` L82 · `hasHeader` L99 · `openaiChat` L103 · `anthropicChat` L131 · `geminiChat` L170 · `webhookChat` L208 · `loadCustomAdapter` L250 · `callProvider` L263

## src/server.js

- **class `PanelServer`** — L21

  `constructor` L28 · `start` L44 · `broadcast` L56 · `broadcastAll` L78 · `isWatched` L86 · `_json` L93 · `_body` L99 · `_spawnUpdateRestartHelper` L112 · `_exitForUpdate` L153 · `_static` L163 · `_fontsDir` L187 · `_fontsManifestFile` L190 · `_loadFontsManifest` L193 · `_saveFontsManifest` L205 · `_fontListPublic` L208 · `_fontFamilyId` L211 · `_rt` L219 · `_route` L226 · `_presetsFile` L1039 · `_loadAiPresets` L1043 · `_saveAiPresets` L1048 · `_presetSummary` L1052 · `_botPresetsFile` L1071 · `_loadBotPresets` L1075 · `_saveBotPresets` L1080 · `_botPresetSummary` L1084 · `_prepareBotPreset` L1121 · `_preparePresetAi` L1266 · `_applySave` L1344


## src/store.js

- 顶层函数/箭头函数：`ensureDir` L14 · `resolveFile` L17 · `accountDir` L23 · `legacyDataDir` L29 · `loadJSONFile` L31 · `saveJSONFile` L40 · `loadJSON` L53 · `saveJSON` L59 · `debouncedSaver` L65

## src/talk.js

- 顶层函数/箭头函数：`nameOf` L7 · `normalizeUserRef` L19 · `parseDrrrCommand` L47 · `mentionOf` L67 · `musicArtistText` L74 · `musicDisplayLabel` L85 · `playlistNameOf` L95 · `trimUrlTail` L102 · `isImageUrl` L126 · `extractImageUrl` L149 · `normalizeAttachmentUrl` L164 · `findMentionIds` L180 · `musicEventText` L196 · `localizeEventText` L217 · `buildDisplayMessage` L290 · `targetNameFromTalk` L325 · `descriptionFromTalk` L340 · `normalizeTalk` L353 · `rawLogMessage` L439 · `formatLogMessage` L448

## src/updater.js

- **class `Updater`** — L338

  `constructor` L339 · `_setState` L364 · `_readRecord` L366 · `getCurrentVersion` L373 · `getStatus` L375 · `markRestarting` L390 · `_request` L392 · `_httpError` L401 · `_requestRetry` L418 · `_fetchBranches` L431 · `_parseBranchPackageText` L453 · `_fetchBranchPackage` L461 · `_check` L492 · `checkForUpdates` L533 · `_downloadArchive` L557 · `_validateExtracted` L574 · `_activateProgram` L589 · `_writeRecord` L647 · `installUpdate` L654 · `_install` L662

- 顶层函数/箭头函数：`parseSemver` L31 · `normalizeVersion` L43 · `compareVersions` L50 · `versionFromBranch` L83 · `cleanBase` L92 · `validRepo` L93 · `readPackageJson` L94 · `readCurrentVersion` L103 · `extractZipBuffer` L117 · `locatePackageRoot` L189 · `syntaxCheckTree` L197 · `isSensitiveRootName` L226 · `isInsideDir` L229 · `sha256File` L233 · `copyFileVerified` L238 · `copyFileBestEffort` L254 · `copySensitiveInfo` L275

## src/public/app.js

- 顶层函数/箭头函数：`$` L7 · `esc` L8 · `toast` L13 · `apiGet` L21 · `post` L31 · `accountUrl` L45 · `sleep` L50 · `normalizeComposeMode` L111 · `nextComposeMode` L116 · `composeModeFromState` L120 · `renderComposeModeButton` L125 · `savedThemeId` L173 · `applyTheme` L180 · `renderThemePicker` L193 · `legacyIdbOpen` L219 · `legacyIdbAll` L231 · `legacyIdbDelete` L241 · `arrayBufferToBase64` L251 · `legacyFontBuffer` L260 · `sniffFontExt` L266 · `fetchFontBuffer` L275 · `registerFontFace` L280 · `migrateLegacyFonts` L289 · `loadImportedFonts` L318 · `currentFontSettings` L359 · `applyFontSettings` L371 · `renderFontList` L391 · `bindAppearance` L455 · `avatarShadowFor` L549 · `avatarPaletteOf` L555 · `avatarGradientOf` L563 · `normMode` L576 · `accountById` L580 · `accountLabelOf` L583 · `hexToRgb` L589 · `rgbHex` L594 · `pickHex` L597 · `watermarkColor` L602 · `themeBgHex` L608 · `normalizeBg` L615 · `applyChatBackground` L635 · `applyChatBgForCurrentAccount` L662 · `applyAccounts` L668 · `loadAccounts` L676 · `markAccountRead` L682 · `finishAccountDrag` L691 · `bindAccountDrag` L722 · `replayAcctPop` L755 · `renderAccounts` L762 · `closeCtxMenu` L822 · `openCtxMenu` L826 · `openAccountMenu` L844 · `toggleAccountSound` L867 · `openAvatarPaletteModal` L882 · `openBackgroundModal` L1064 · `setAccountMode` L1166 · `renameAccount` L1174 · `removeAccount` L1184 · `openAddAccountModal` L1197 · `switchAccount` L1236 · `updateDmChip` L1256 · `clearDmTarget` L1268 · `enterDm` L1272 · `insertMention` L1281 · `chatQuoteEnabled` L1301 · `formatQuoteLines` L1310 · `insertQuoteIntoComposer` L1317 · `quoteTalkFromBubble` L1342 · `handleChatQuoteCopy` L1371 · `hideMentionPopup` L1394 · `mentionQueryAtCaret` L1404 · `mentionMembers` L1420 · `positionMentionPopup` L1447 · `paintMentionActive` L1467 · `updateMentionPopup` L1478 · `chooseMention` L1536 · `moveMentionActive` L1552 · `imeNowMs` L1564 · `bindImeGuard` L1567 · `imeEventComposing` L1575 · `imeEnterAction` L1585 · `bindMentionPopup` L1592 · `resetMsgHistory` L1649 · `rememberSelfTalkText` L1654 · `collectOwnMessageHistory` L1659 · `setComposerHistoryValue` L1684 · `composerHistoryUp` L1692 · `composerHistoryDown` L1708 · `canStartComposerHistory` L1725 · `resetTalkViewOnly` L1734 · `resetViewState` L1755 · `connectSoundStream` L1771 · `connectStream` L1790 · `clearRoomLoading` L1901 · `renderRoomSwitchPlaceholder` L1906 · `finishRoomHistoryLoad` L1932 · `loadHistory` L1938 · `refreshState` L1988 · `onState` L1996 · `hostEditingIn` L2094 · `renderTopRoom` L2098 · `renderRoomInfo` L2117 · `beginHostEdit` L2152 · `memberAction` L2223 · `copyText` L2235 · `fallbackCopy` L2243 · `renderHostOptions` L2251 · `renderMembers` L2265 · `isMobileSideLayout` L2371 · `deviceText` L2384 · `deviceIcon` L2390 · `fmtTalkTime` L2395 · `dayKeyOfTs` L2404 · `fmtChatDate` L2412 · `renderDateSep` L2419 · `refreshDateSeparators` L2430 · `colorForUser` L2444 · `readableOn` L2457 · `recolorChatNames` L2465 · `trimUrlTail` L2495 · `isImageUrl` L2514 · `appendChatTextInline` L2530 · `appendChatText` L2579 · `isSysNameBoundary` L2612 · `isRealSysName` L2615 · `resolveSysUserInfo` L2620 · `collectSysActors` L2648 · `ensureSysUserCard` L2674 · `closeSysUserCard` L2703 · `showSysUserCard` L2711 · `toggleSysUserCard` L2758 · `makeSysUserNameEl` L2762 · `appendInteractiveSysText` L2783 · `talkNameOf` L2828 · `talkMentionOf` L2834 · `talkPlaylistName` L2839 · `talkMusicLabel` L2844 · `talkMusicEventText` L2856 · `localizeTalkEventText` L2875 · `finalizeTalkMessage` L2923 · `fromLiveTalk` L2946 · `fromHistoryItem` L2968 · `renderTalkNode` L2993 · `talksAtBottom` L3156 · `scrollTalksToBottom` L3161 · `scrollTalksToLatest` L3169 · `scrollTalksToEarliest` L3178 · `soundFxEnabled` L3201 · `knockSoundMuted` L3206 · `accountSoundEnabled` L3211 · `officialLoudness` L3221 · `sfxAudio` L3228 · `playSfx` L3241 · `preloadSfx` L3255 · `soundDedupeHit` L3267 · `isDuplicateNotificationSound` L3280 · `playTalkSound` L3314 · `applyTalkStatusToEl` L3353 · `onTalkStatus` L3384 · `addLiveTalk` L3394 · `onTalkEvent` L3418 · `isNarrowChatBar` L3422 · `syncMobileRailUi` L3427 · `markMobileAccountEntered` L3460 · `toggleMobileRailPinned` L3467 · `closeMobileRailOverlay` L3478 · `updateHistoryMeta` L3484 · `updateChatNewBtn` L3496 · `setUnreadNew` L3510 · `updateLoadOlderBtn` L3516 · `onLoadOlderClick` L3543 · `loadOlderTalks` L3548 · `nowHms` L3586 · `setTraysOpen` L3589 · `initTrays` L3604 · `setSideOpen` L3612 · `initSideDrawer` L3637 · `updateTraysSummary` L3648 · `appendLogLine` L3662 · `firstImageUrlInText` L3676 · `updateComposerPlaceholder` L3693 · `autoGrowComposer` L3698 · `resetComposerAfterSubmit` L3715 · `showCommandFeedback` L3735 · `pumpSendQueue` L3757 · `sendChat` L3786 · `updateMediaButton` L3821 · `bindMediaBar` L3826 · `exportLog` L3850 · `npRoomLockWrite` L3960 · `npRoomLockGet` L3966 · `npRoomLockSet` L3985 · `npViewedRoomId` L4008 · `npViewedRoomName` L4016 · `npRoomObservationEntries` L4026 · `npLockedTargetState` L4066 · `npLockedObservation` L4105 · `npLockedActiveInfo` L4109 · `npLockedSongStillWanted` L4112 · `npAdoptLockedSong` L4119 · `npLockedStatusText` L4125 · `npLockPopoverFill` L4142 · `npLockPopoverPosition` L4149 · `npShowLockPopover` L4169 · `npHideLockPopover` L4180 · `npScheduleLockPopover` L4189 · `npRenderRoomLockButton` L4200 · `npMusicBoxText` L4228 · `onRoomNpEvent` L4263 · `npChoiceKey` L4303 · `npSongChoiceMap` L4306 · `npSongChoiceGet` L4322 · `npSongChoiceSet` L4327 · `npRememberEndedKey` L4338 · `npProbeDuration` L4345 · `npIsAlive` L4402 · `npViewedAliveForUi` L4424 · `npConsentSet` L4441 · `npSetConsent` L4450 · `npHasConsent` L4456 · `npAccountLabel` L4459 · `npActiveInfo` L4465 · `roomSyncedNpInfo` L4467 · `viewedNpInfo` L4487 · `artistText` L4488 · `songLabel` L4493 · `npInfo` L4499 · `npSameTrack` L4518 · `currentNp` L4528 · `npRawPosition` L4533 · `npPosition` L4539 · `npTimeExpired` L4546 · `npEnded` L4550 · `npFmt` L4570 · `loadNpAudio` L4574 · `updateNpTime` L4592 · `syncListenEnabled` L4599 · `setNpPlayButton` L4606 · `syncNpPlay` L4615 · `npAutoplayIfAlive` L4654 · `setNpRoomNowUi` L4674 · `npPlayViewedNow` L4703 · `npAdoptCurrentSong` L4722 · `npApplyLockedPlayback` L4744 · `npRenderLockedBar` L4780 · `npRequestUnlockAndPlayViewed` L4849 · `npToggleCurrentRoomLock` L4893 · `npOnRoomLockButtonClick` L4920 · `npUnlockCurrentRoomFromPopover` L4927 · `npSwitchToViewedSong` L4932 · `updateNpBar` L4957 · `npTick` L5146 · `clampNpVolume` L5165 · `npSavedVolume` L5170 · `applyNpVolume` L5177 · `bindNpBar` L5189 · `uiDialogClose` L5324 · `uiDialogOpen` L5345 · `uiConfirm` L5393 · `uiPrompt` L5396 · `bindUiDialog` L5399 · `runModalCleanup` L5438 · `closeModal` L5443 · `openFormModal` L5449 · `openTextModal` L5460 · `optionsHtml` L5484 · `chkHtml` L5494 · `cfgModuleHead` L5499 · `cfgModule` L5506 · `featBar` L5510 · `whitelistToLines` L5519 · `combinedWhitelistToLines` L5528 · `parseWhitelistLines` L5531 · `parseCombinedWhitelist` L5548 · `buildAiBehaviorBars` L5562 · `buildFeatureBars` L5583 · `buildListSection` L5593 · `splitListText` L5608 · `aiTypeOptions` L5612 · `aiAddrPlaceholder` L5622 · `buildAiCardHtml` L5630 · `renderAiCards` L5664 · `collectAiCards` L5672 · `bindAiEditor` L5722 · `bindAiTabs` L5758 · `validateAiListForSave` L5772 · `readRulesPayload` L5790 · `readAiBehaviorPayload` L5830 · `collectAiPresetFromForm` L5866 · `renderAiPresetList` L5881 · `loadAiPresetsIntoDrawer` L5903 · `bindAiPresets` L5910 · `buildScheduleFields` L5962 · `readScheduleFieldsPayload` L5977 · `buildScheduleSection` L5996 · `buildBotCommandsFields` L6002 · `readCommandAliasesPayload` L6076 · `readCommandRepliesPayload` L6093 · `readCommandFailureRepliesPayload` L6111 · `readCommandWhitelistPayload` L6128 · `buildCommandWhitelistSection` L6142 · `buildCustomEventRuleHtml` L6155 · `buildCustomEventsFields` L6205 · `customEventRowField` L6225 · `syncCustomEventRuleSummary` L6230 · `syncCustomEventRuleRow` L6253 · `renderCustomEventRules` L6275 · `collectCustomEventRuleObjectsFromDom` L6292 · `collectCustomEventsFromForm` L6317 · `newCustomEventRule` L6331 · `bindCustomEvents` L6351 · `collectBotPresetFromForm` L6407 · `renderBotPresetList` L6430 · `loadBotPresetsIntoDrawer` L6461 · `bindBotPresets` L6468 · `buildBotPresetSection` L6521 · `buildBotConfigSection` L6536 · `buildRulesSection` L6568 · `updateUiEls` L6609 · `formatUpdateBranches` L6617 · `renderUpdateUi` L6624 · `loadUpdateStatusIntoDrawer` L6667 · `onCheckUpdateClick` L6678 · `stopUpdatePolling` L6703 · `startUpdatePolling` L6707 · `waitForUpdateRestart` L6718 · `onInstallUpdateClick` L6751 · `bindUpdateControls` L6799 · `buildConfigHtml` L6809 · `renderNickCapsules` L6920 · `addNicknames` L6937 · `bindNickCapsules` L6944 · `loadBanlistIntoDrawer` L6961 · `openConfig` L6975 · `readBotSectionPayload` L7136 · `resetBotAutoSave` L7156 · `renderBotAutoSaveStatus` L7175 · `scheduleBotAutoSave` L7208 · `flushBotAutoSave` L7225 · `bindBotAutoSave` L7286 · `flushPendingBotAutoSaves` L7320 · `syncBotSectionAfterSave` L7332 · `saveFeatureToggle` L7421 · `saveConfigModule` L7436 · `renderMusicDrawerFromState` L7529 · `musicLibNormText` L7557 · `musicKeyOf` L7560 · `isMusicFav` L7566 · `appendLibrarySongRow` L7571 · `renderMusicLibrary` L7607 · `switchMusicTab` L7624 · `toggleMusicFavorite` L7629 · `openMusicDrawer` L7643 · `musicSearch` L7649 · `renderMusicSongs` L7659 · `playSong` L7717 · `loungeDetailOn` L7734 · `loungeSortMode` L7738 · `nextLoungeSortMode` L7744 · `updateLoungeSortButton` L7749 · `loungeLangFilter` L7765 · `saveLoungeLangFilter` L7771 · `loungeLanguageName` L7776 · `loungeLanguageOptions` L7782 · `filterLoungeRooms` L7790 · `sortedLoungeRooms` L7796 · `updateLoungeLangButton` L7822 · `renderLoungeLangMenu` L7830 · `afterLoungeLangChange` L7874 · `toggleLoungeLangMenu` L7879 · `loungeTypeSymbols` L7886 · `formatRoomAge` L7894 · `renderLoungeRooms` L7909 · `openLoungeModal` L8038 · `loadLounge` L8051 · `openCreateRoomModal` L8065 · `aiAction` L8115 · `cycleComposeMode` L8123 · `showView` L8149 · `saveHostSettings` L8157 · `init` L8218

## src/public/temp-log-viewer.js

- 顶层函数/箭头函数：`viewerAtBottom` L715

## HTTP 路由（src/server.js）

| 行 | 条件/路由 |
|---:|---|
| 236 | `req.method === 'GET' && p === '/api/sound-stream'` |
| 248 | `req.method === 'GET' && p === '/api/stream'` |
| 266 | `p === '/api/fonts/file'` |
| 282 | `p === '/api/fonts'` |
| 342 | `req.method === 'POST' && p === '/api/client/config'` |
| 355 | `req.method === 'GET' && p === '/api/update/status'` |
| 358 | `req.method === 'POST' && p === '/api/update/check'` |
| 366 | `req.method === 'POST' && p === '/api/update/install'` |
| 401 | `req.method === 'GET' && p === '/api/accounts'` |
| 404 | `req.method === 'POST' && p === '/api/accounts'` |
| 463 | `req.method === 'GET' && p === '/api/state'` |
| 470 | `req.method === 'GET' && p === '/api/history/rooms'` |
| 475 | `req.method === 'GET' && p === '/api/history/log'` |
| 482 | `req.method === 'GET' && p === '/api/history'` |
| 494 | `req.method === 'POST' && p === '/api/send'` |
| 560 | `p === '/api/ai/presets'` |
| 619 | `p === '/api/bot/presets'` |
| 678 | `req.method === 'POST' && p === '/api/ai'` |
| 761 | `req.method === 'POST' && p === '/api/mod'` |
| 784 | `req.method === 'GET' && p === '/api/lounge'` |
| 852 | `req.method === 'POST' && p === '/api/room'` |
| 897 | `req.method === 'GET' && p === '/api/banlist'` |
| 903 | `req.method === 'POST' && p === '/api/banlist'` |
| 925 | `req.method === 'GET' && p === '/api/music/search'` |
| 937 | `req.method === 'POST' && p === '/api/music/play'` |
| 953 | `req.method === 'POST' && p === '/api/music/fav'` |
| 963 | `req.method === 'POST' && p === '/api/music/fm'` |
| 975 | `req.method === 'POST' && p === '/api/music/config'` |
| 991 | `req.method === 'GET' && p === '/api/export'` |
| 1009 | `req.method === 'POST' && p === '/api/view'` |

## 前端关键键与常量（src/public/app.js）

- localStorage 键：`CURRENT_ACCOUNT_KEY` = `drrr-ai-current-account`；`THEME_KEY` = `drrr-panel-theme`；`FONT_KEY` = `drrr-panel-font`；`TRAYS_KEY` = `drrr-trays-open`；`SIDE_KEY` = `drrr-side-open`；`LOUNGE_DETAIL_KEY` = `drrr-lounge-detail`；`LOUNGE_SORT_KEY` = `drrr-lounge-sort`；`LOUNGE_LANG_KEY` = `drrr-lounge-lang`；`NP_VOL_KEY` = `drrr-np-volume`；`NP_CONSENT_KEY` = `drrr-np-consent`；`NP_SWITCH_PREF_KEY` = `drrr-np-switch-pref`；`NP_SONG_CHOICES_KEY` = `drrr-np-song-choices`；`NP_ROOM_LOCK_KEY` = `drrr-np-room-lock`
- 全局状态 `S` 字段：`accounts`、`accountId`、`state`、`seenTalkKeys`、`oldestTs`、`olderCursor`、`hasMore`、`loadingOlder`、`es`、`historyReady`、`pendingTalks`、`roomLoading`、`showRoomSwitchHistory`、`roomLoadSeq`、`talkStatuses`、`fontFaces`、`fonts`、`nicknames`、`banlistDirty`、`hostEditing`、`hostSaving`、`musicSongs`、`fmEnabled`、`loungeRooms`、`dmTarget`、`composeSaving`、`avClickTimer`、`histSeq`、`dragAcctId`、`acctDragMoved`、`acctDragAt`、`acctPendingRender`、`unreadNew`、`stickBottom`、`railFirstEntry`、`railPinned`、`railOverlay`、`selectedMember`
