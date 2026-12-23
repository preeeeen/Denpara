# Denpara 符号索引（自动生成）

> 由 `tools/refresh-symbol-map.js` 扫描当前源码生成，**不要手改**；修改代码后重新运行工具即可。
> 行号只用于快速定位；文件变化后优先按符号名搜索。项目内命令：`node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md`。

## 文件概览

| 文件 | 行数 | 职责 |
|---|---:|---|
| `index.js` | 66 | 启动入口：加载配置 → AccountManager → PanelServer → startAll |
| `watchdog.js` | 199 | 守护进程：健康检查/崩溃重启/回房/单实例锁 |
| `src/accounts.js` | 3068 | AccountRuntime（账号运行时）+ AccountManager（多账号管理） |
| `src/ai.js` | 2199 | AIBrain：消息处理 / AI 对话 / 发送 / 记忆日结 / 指令 / 定时播报 |
| `src/banlist.js` | 343 | BanList 黑名单 + BanEnforcer 安保 |
| `src/colors.js` | 297 | 名字颜色映射与持久化 |
| `src/config.js` | 410 | 配置默认值 / deepMerge / 账号规范化 |
| `src/conn.js` | 407 | Socket.IO 实时连接封装（new-talk/rewind/控制事件） |
| `src/drrr.js` | 1299 | DRRR HTTP 客户端：登录/进房/大厅/发言/管理/房间设置/会话 |
| `src/hanconv.js` | 65 | 简繁转换 |
| `src/music.js` | 2620 | MusicManager：搜索/点歌/直链兜底/FM/专辑/播放确认 |
| `src/personal.js` | 27 | 个人化后端默认值（不要写死私人值） |
| `src/pow.js` | 267 | PoW 求解器与队列 |
| `src/presence.js` | 56 | PresenceDeduper 成员在场去重辅助 |
| `src/providers.js` | 281 | 多 AI Provider 适配（openai/anthropic/gemini/webhook/custom） |
| `src/server.js` | 1669 | PanelServer：HTTP 静态资源/API/SSE/配置保存/更新路由 |
| `src/store.js` | 90 | JSON 原子持久化 / 路径 / debouncedSaver |
| `src/talk.js` | 488 | talk 规范化 / 系统文案本地化 / 原生命令解析 / URL/mention 工具 |
| `src/updater.js` | 747 | 在线更新：GitHub 分支版本检查 / ZIP 解压 / 敏感信息复制 / 程序替换 |
| `src/public/app.js` | 7807 | 面板前端纯 JS：状态/SSE/渲染/配置/音乐/更新 |
| `src/public/temp-log-viewer.js` | 1401 | 临时聊天记录查看器（独立模块） |
| `src/public/avatar-palettes.js` | 143 | 头像配色预设 |
| `src/public/bot-commands.js` | 652 | Bot 指令触发词共享定义/解析/校验（UMD） |
| `src/public/bot-events.js` | 468 | Bot 自定义事件共享定义/校验/匹配/模板（UMD） |

## index.js

- 顶层函数/箭头函数：`consoleLine` L11 · `main` L16

## watchdog.js

- 顶层函数/箭头函数：`sleep` L26 · `log` L28 · `archiveLog` L35 · `rememberRoom` L49 · `recallRoom` L61 · `getState` L68 · `joinRoom` L76 · `hasExited` L88 · `startClient` L92 · `mainLoop` L110

## src/accounts.js

- **class `AccountRuntime`** — L290

  `constructor` L298 · `_loadRoomLogs` L486 · `_saveChatIndexNow` L537 · `_scheduleSaveChatIndex` L547 · `_onChatLogPushed` L556 · `_isOptimisticEchoDuplicate` L579 · `_roomBucketKey` L606 · `_ensureRoomBucket` L612 · `_activateRoomBucket` L647 · `_pushRoomSwitchLog` L674 · `_beginRoomHistoryGate` L691 · `_appendSelfJoinLog` L725 · `_finalizeRoomHistory` L754 · `_historyGateActive` L772 · `_bufferLiveTalk` L777 · `_bumpUnread` L788 · `listHistoryRooms` L802 · `_logLine` L821 · `emit` L828 · `pushState` L833 · `_applyRoomMetaPatchToRoom` L838 · `_applyRoomMetaPatch` L875 · `_roomMetaPatchFromTalk` L889 · `colorRoomId` L925 · `roomKey` L933 · `_annotateTalk` L937 · `pushSelfMusicShare` L949 · `_recordMusicPlay` L1002 · `_recordNpHistory` L1032 · `addMusicFavorite` L1051 · `removeMusicFavorite` L1075 · `toTalk` L1086 · `setMode` L1098 · `_goFull` L1143 · `_goOffline` L1154 · `_newestTalkTime` L1174 · `_wakeLoop` L1184 · `_sleep` L1189 · `start` L1207 · `stop` L1215 · `destroy` L1224 · `requestRelogin` L1226 · `findRoomIdByName` L1238 · `_afterEnterRoom` L1245 · `joinConfiguredRoom` L1268 · `_joinRoomShared` L1295 · `manualJoin` L1319 · `manualLeave` L1351 · `nativeLeave` L1375 · `rememberTalkId` L1387 · `_rememberUser` L1398 · `_findKnownUser` L1421 · `_mergeKnownUser` L1431 · `_enrichTalkUsers` L1449 · `_acceptOwnNativeEcho` L1475 · `_pushLocalSelfNotice` L1493 · `_presenceFamily` L1516 · `_presenceSubject` L1524 · `_markPresence` L1536 · `_presenceStateMap` L1542 · `_presenceSubjectKeys` L1554 · `_getPresenceState` L1563 · `_setPresenceState` L1573 · `_reconcilePresenceStates` L1581 · `_syncRoomUsersFromPresence` L1604 · `diffUsers` L1637 · `processTalk` L1651 · `_enrichMusicTalk` L1775 · `_loadRoomHistory` L1808 · `handleSocketTalk` L1880 · `handleSocketRewind` L1908 · `handleSocketControl` L1921 · `ensureSocket` L1973 · `pollOnce` L1991 · `_loginShared` L2154 · `_ensureLoggedIn` L2178 · `_ensureInRoom` L2200 · `_isActive` L2255 · `_onlineStep` L2257 · `_handleLoopError` L2276 · `_runLoop` L2308 · `_mapLogEntry` L2324 · `formatLogEntry` L2356 · `_resolveHistoryBucket` L2359 · `recentHistory` L2375 · `getHistory` L2382 · `exportText` L2413 · `exportRich` L2450 · `snapshot` L2518

- **class `AccountManager`** — L2690

  `constructor` L2694 · `accountDataDir` L2706 · `load` L2709 · `_normalizeRoot` L2730 · `_migrateLegacy` L2748 · `saveConfig` L2776 · `setPanel` L2785 · `broadcast` L2787 · `pushState` L2791 · `accountsChanged` L2796 · `applyRoomMetaChange` L2807 · `listAccounts` L2825 · `reorderAccounts` L2853 · `markRead` L2869 · `setBackground` L2879 · `setAvatarPalette` L2890 · `setAccountSoundEffects` L2903 · `syncRoomNp` L2915 · `rememberMusicShare` L2943 · `findMusicShare` L2963 · `getRuntime` L2983 · `getAccountConfig` L2985 · `initRuntimes` L2988 · `_createRuntime` L2992 · `startAll` L3003 · `addAccount` L3008 · `removeAccount` L3036 · `setMode` L3048 · `stopAll` L3056

- 顶层函数/箭头函数：`sleep` L27 · `isOptimisticSelfEntry` L49 · `dedupeOptimisticEchoes` L58 · `nowTimeStr` L97 · `dayKeyOfLog` L102 · `fmtDayKeyCN` L114 · `makeId` L119 · `normMusicName` L124 · `npSigOf` L134 · `npTimeOf` L138 · `musicEntryKey` L143 · `copyIfMissing` L151 · `roomLogFileName` L161 · `normalizeMode` L172 · `mapLogEntry` L178 · `isSyntheticChatLogEntry` L210 · `chatLogTs` L214 · `sortChatLogSegments` L220 · `mergeHistoryEntriesIntoChatLogs` L240 · `normalizeChatLogHistoryOrder` L263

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

## src/music.js

- **class `MusicManager`** — L1481

  `constructor` L1482 · `_notify` L1513 · `_commandReplyText` L1521 · `_sendCustomCommandReply` L1535 · `_commandFailureReplyText` L1552 · `_sendCommandFailure` L1571 · `cfg` L1595 · `_allowSongRequest` L1601 · `fmStatus` L1619 · `_thirdPartyEnabled` L1627 · `_playOfficialOnly` L1632 · `play` L1676 · `_playCandidates` L1840 · `_currentNp` L1890 · `_cachedNp` L1898 · `_npSig` L1903 · `_npMatches` L1909 · `_confirmPlay` L1921 · `_findQqEquivalents` L1942 · `_onPlayed` L1946 · `_schedule` L1978 · `_fmNext` L1985 · `startFm` L2013 · `stopFm` L2031 · `quickPlayAlbum` L2050 · `_startAlbumTimer` L2086 · `_stopAlbumTimer` L2093 · `_saveAlbumState` L2098 · `_loadAlbumState` L2114 · `_clearAlbumState` L2118 · `resumeAlbum` L2123 · `stopAlbum` L2150 · `_albumIsOther` L2165 · `_albumPlayNext` L2172 · `_albumTick` L2232 · `handleChat` L2269 · `quickPlay` L2383 · `_quickPlayInner` L2393 · `nowPlaying` L2601

- 顶层函数/箭头函数：`stripEm` L33 · `baseName` L36 · `normText` L41 · `jget` L49 · `cleanKeyword` L58 · `tokenize` L66 · `isVersionToken` L78 · `looksLikeVersion` L83 · `splitArtists` L93 · `nameConsistent` L100 · `variantTag` L110 · `versionConsistent` L118 · `artistConsistent` L126 · `charOverlap` L134 · `songPop` L144 · `buildArtistIndex` L151 · `buildTitleStats` L160 · `candidateKey` L178 · `artistContains` L184 · `queryTitleRelated` L193 · `stripOriginalIntent` L214 · `queryWantsOriginal` L218 · `queryWantsVariant` L222 · `isCoverTitle` L228 · `isLiveOrAccompaniment` L233 · `queryWantsLive` L240 · `wantsCover` L244 · `titleCore` L250 · `matchInfo` L259 · `scoreMatch` L409 · `qqSearchSongsRaw` L414 · `qqSongToStandard` L421 · `resolveQQAnonymous` L438 · `resolveQQ` L471 · `normalizeNeteaseSong` L494 · `detailCacheGet` L527 · `detailCacheSet` L534 · `applyDetail` L543 · `fetchSongDetails` L578 · `enrichSongs` L602 · `getNeteaseDuration` L638 · `cachedProbe` L648 · `cacheProbe` L656 · `checkOuterUrl` L666 · `anonymousUrlProbe` L704 · `probeNetease` L731 · `resolveNetease` L768 · `probeAudioUrl` L779 · `normalizeAudioUrl` L816 · `resolveIcu` L824 · `icuCandidates` L870 · `resolveGd` L878 · `gdCandidates` L922 · `neCacheGet` L938 · `neCacheSet` L945 · `searchNeteaseDirect` L953 · `searchNetease` L987 · `searchAlbums` L1000 · `normalizeAlbumSong` L1039 · `getAlbumTracks` L1052 · `searchQQ` L1083 · `searchSongsPage` L1090 · `rankSongs` L1107 · `pickNeteaseCandidates` L1128 · `qqEquivalentCandidates` L1143 · `findQqEquivalents` L1162 · `findNeteaseByArtist` L1184 · `filterArtistMatches` L1239 · `parseProxyStr` L1254 · `queryWinSystemProxy` L1262 · `getProxyAddr` L1276 · `proxiedGet` L1288 · `pickFromPool` L1323 · `artistOverlap` L1332 · `searchPlaylists` L1341 · `getPlaylistTracks` L1346 · `getPlaylistSimilar` L1353 · `getFmNextSong` L1392 · `neteaseOuterUrl` L1478 · `qqPageUrl` L1479

## src/pow.js

- 顶层函数/箭头函数：`sha256hex` L12 · `_validate` L16 · `defaultThreads` L28 · `solvePoW` L39 · `enqueuePow` L93 · `pumpPowQueue` L114 · `runPowJob` L142 · `solvePoWAsync` L156 · `buildAnswer` L256

## src/presence.js

- **class `PresenceDeduper`** — L7

  `constructor` L12 · `_key` L18 · `isDuplicate` L25 · `mark` L32 · `forget` L45 · `clear` L50


## src/providers.js

- 顶层函数/箭头函数：`expandEnv` L13 · `requestJson` L30 · `contentToText` L51 · `appendPath` L64 · `getPath` L71 · `renderTemplate` L82 · `hasHeader` L99 · `openaiChat` L103 · `anthropicChat` L131 · `geminiChat` L170 · `webhookChat` L208 · `loadCustomAdapter` L250 · `callProvider` L263

## src/server.js

- **class `PanelServer`** — L21

  `constructor` L28 · `start` L44 · `broadcast` L56 · `broadcastAll` L78 · `isWatched` L86 · `_json` L93 · `_body` L99 · `_spawnUpdateRestartHelper` L112 · `_exitForUpdate` L153 · `_static` L163 · `_fontsDir` L187 · `_fontsManifestFile` L190 · `_loadFontsManifest` L193 · `_saveFontsManifest` L205 · `_fontListPublic` L208 · `_fontFamilyId` L211 · `_rt` L219 · `_route` L226 · `_presetsFile` L1031 · `_loadAiPresets` L1035 · `_saveAiPresets` L1040 · `_presetSummary` L1044 · `_botPresetsFile` L1063 · `_loadBotPresets` L1067 · `_saveBotPresets` L1072 · `_botPresetSummary` L1076 · `_prepareBotPreset` L1113 · `_preparePresetAi` L1258 · `_applySave` L1336


## src/store.js

- 顶层函数/箭头函数：`ensureDir` L14 · `resolveFile` L17 · `accountDir` L23 · `legacyDataDir` L29 · `loadJSONFile` L31 · `saveJSONFile` L40 · `loadJSON` L53 · `saveJSON` L59 · `debouncedSaver` L65

## src/talk.js

- 顶层函数/箭头函数：`nameOf` L7 · `normalizeUserRef` L19 · `parseDrrrCommand` L47 · `mentionOf` L67 · `musicArtistText` L74 · `musicDisplayLabel` L85 · `playlistNameOf` L95 · `trimUrlTail` L102 · `isImageUrl` L126 · `extractImageUrl` L149 · `normalizeAttachmentUrl` L164 · `findMentionIds` L180 · `musicEventText` L196 · `localizeEventText` L217 · `buildDisplayMessage` L290 · `targetNameFromTalk` L325 · `descriptionFromTalk` L340 · `normalizeTalk` L353 · `rawLogMessage` L439 · `formatLogMessage` L448

## src/updater.js

- **class `Updater`** — L338

  `constructor` L339 · `_setState` L364 · `_readRecord` L366 · `getCurrentVersion` L373 · `getStatus` L375 · `markRestarting` L390 · `_request` L392 · `_httpError` L401 · `_requestRetry` L418 · `_fetchBranches` L431 · `_parseBranchPackageText` L453 · `_fetchBranchPackage` L461 · `_check` L492 · `checkForUpdates` L533 · `_downloadArchive` L557 · `_validateExtracted` L574 · `_activateProgram` L589 · `_writeRecord` L647 · `installUpdate` L654 · `_install` L662

- 顶层函数/箭头函数：`parseSemver` L31 · `normalizeVersion` L43 · `compareVersions` L50 · `versionFromBranch` L83 · `cleanBase` L92 · `validRepo` L93 · `readPackageJson` L94 · `readCurrentVersion` L103 · `extractZipBuffer` L117 · `locatePackageRoot` L189 · `syntaxCheckTree` L197 · `isSensitiveRootName` L226 · `isInsideDir` L229 · `sha256File` L233 · `copyFileVerified` L238 · `copyFileBestEffort` L254 · `copySensitiveInfo` L275

## src/public/app.js

- 顶层函数/箭头函数：`$` L7 · `esc` L8 · `toast` L13 · `apiGet` L21 · `post` L31 · `accountUrl` L45 · `sleep` L50 · `normalizeComposeMode` L111 · `nextComposeMode` L116 · `composeModeFromState` L120 · `renderComposeModeButton` L125 · `savedThemeId` L173 · `applyTheme` L180 · `renderThemePicker` L193 · `legacyIdbOpen` L219 · `legacyIdbAll` L231 · `legacyIdbDelete` L241 · `arrayBufferToBase64` L251 · `legacyFontBuffer` L260 · `sniffFontExt` L266 · `fetchFontBuffer` L275 · `registerFontFace` L280 · `migrateLegacyFonts` L289 · `loadImportedFonts` L318 · `currentFontSettings` L359 · `applyFontSettings` L371 · `renderFontList` L391 · `bindAppearance` L455 · `avatarShadowFor` L549 · `avatarPaletteOf` L555 · `avatarGradientOf` L563 · `normMode` L576 · `accountById` L580 · `accountLabelOf` L583 · `hexToRgb` L589 · `rgbHex` L594 · `pickHex` L597 · `watermarkColor` L602 · `themeBgHex` L608 · `normalizeBg` L615 · `applyChatBackground` L635 · `applyChatBgForCurrentAccount` L662 · `applyAccounts` L668 · `loadAccounts` L676 · `markAccountRead` L682 · `finishAccountDrag` L691 · `bindAccountDrag` L722 · `replayAcctPop` L755 · `renderAccounts` L762 · `closeCtxMenu` L822 · `openCtxMenu` L826 · `openAccountMenu` L844 · `toggleAccountSound` L867 · `openAvatarPaletteModal` L882 · `openBackgroundModal` L1064 · `setAccountMode` L1166 · `renameAccount` L1174 · `removeAccount` L1184 · `openAddAccountModal` L1197 · `switchAccount` L1236 · `updateDmChip` L1256 · `clearDmTarget` L1268 · `enterDm` L1272 · `insertMention` L1281 · `chatQuoteEnabled` L1301 · `formatQuoteLines` L1310 · `insertQuoteIntoComposer` L1317 · `quoteTalkFromBubble` L1342 · `handleChatQuoteCopy` L1371 · `hideMentionPopup` L1394 · `mentionQueryAtCaret` L1404 · `mentionMembers` L1420 · `positionMentionPopup` L1447 · `paintMentionActive` L1467 · `updateMentionPopup` L1478 · `chooseMention` L1536 · `moveMentionActive` L1552 · `imeNowMs` L1564 · `bindImeGuard` L1567 · `imeEventComposing` L1575 · `imeEnterAction` L1585 · `bindMentionPopup` L1592 · `resetMsgHistory` L1649 · `rememberSelfTalkText` L1654 · `collectOwnMessageHistory` L1659 · `setComposerHistoryValue` L1684 · `composerHistoryUp` L1692 · `composerHistoryDown` L1708 · `canStartComposerHistory` L1725 · `resetTalkViewOnly` L1734 · `resetViewState` L1755 · `connectSoundStream` L1771 · `connectStream` L1790 · `clearRoomLoading` L1893 · `renderRoomSwitchPlaceholder` L1898 · `finishRoomHistoryLoad` L1924 · `loadHistory` L1930 · `refreshState` L1980 · `onState` L1988 · `hostEditingIn` L2084 · `renderTopRoom` L2088 · `renderRoomInfo` L2107 · `beginHostEdit` L2142 · `memberAction` L2213 · `copyText` L2225 · `fallbackCopy` L2233 · `renderHostOptions` L2241 · `renderMembers` L2255 · `isMobileSideLayout` L2361 · `deviceText` L2374 · `deviceIcon` L2380 · `fmtTalkTime` L2385 · `dayKeyOfTs` L2394 · `fmtChatDate` L2402 · `renderDateSep` L2409 · `refreshDateSeparators` L2420 · `colorForUser` L2434 · `readableOn` L2447 · `recolorChatNames` L2455 · `trimUrlTail` L2485 · `isImageUrl` L2504 · `appendChatTextInline` L2520 · `appendChatText` L2569 · `isSysNameBoundary` L2602 · `isRealSysName` L2605 · `resolveSysUserInfo` L2610 · `collectSysActors` L2638 · `ensureSysUserCard` L2664 · `closeSysUserCard` L2693 · `showSysUserCard` L2701 · `toggleSysUserCard` L2748 · `makeSysUserNameEl` L2752 · `appendInteractiveSysText` L2773 · `talkNameOf` L2818 · `talkMentionOf` L2824 · `talkPlaylistName` L2829 · `talkMusicLabel` L2834 · `talkMusicEventText` L2846 · `localizeTalkEventText` L2865 · `finalizeTalkMessage` L2913 · `fromLiveTalk` L2936 · `fromHistoryItem` L2958 · `renderTalkNode` L2983 · `talksAtBottom` L3146 · `scrollTalksToBottom` L3151 · `scrollTalksToLatest` L3159 · `scrollTalksToEarliest` L3168 · `soundFxEnabled` L3191 · `knockSoundMuted` L3196 · `accountSoundEnabled` L3201 · `officialLoudness` L3211 · `sfxAudio` L3218 · `playSfx` L3231 · `preloadSfx` L3245 · `soundDedupeHit` L3257 · `isDuplicateNotificationSound` L3270 · `playTalkSound` L3304 · `applyTalkStatusToEl` L3343 · `onTalkStatus` L3374 · `addLiveTalk` L3384 · `onTalkEvent` L3408 · `isNarrowChatBar` L3412 · `syncMobileRailUi` L3417 · `markMobileAccountEntered` L3450 · `toggleMobileRailPinned` L3457 · `closeMobileRailOverlay` L3468 · `updateHistoryMeta` L3474 · `updateChatNewBtn` L3486 · `setUnreadNew` L3500 · `updateLoadOlderBtn` L3506 · `onLoadOlderClick` L3533 · `loadOlderTalks` L3538 · `nowHms` L3576 · `setTraysOpen` L3579 · `initTrays` L3594 · `setSideOpen` L3602 · `initSideDrawer` L3627 · `updateTraysSummary` L3638 · `appendLogLine` L3652 · `firstImageUrlInText` L3666 · `updateComposerPlaceholder` L3683 · `autoGrowComposer` L3688 · `resetComposerAfterSubmit` L3705 · `showCommandFeedback` L3725 · `pumpSendQueue` L3747 · `sendChat` L3776 · `updateMediaButton` L3811 · `bindMediaBar` L3816 · `exportLog` L3840 · `npChoiceKey` L3934 · `npSongChoiceMap` L3937 · `npSongChoiceGet` L3953 · `npSongChoiceSet` L3958 · `npRememberEndedKey` L3969 · `npProbeDuration` L3976 · `npIsAlive` L4033 · `npViewedAliveForUi` L4055 · `npConsentSet` L4072 · `npSetConsent` L4081 · `npHasConsent` L4087 · `npAccountLabel` L4090 · `npActiveInfo` L4096 · `roomSyncedNpInfo` L4098 · `viewedNpInfo` L4118 · `artistText` L4119 · `songLabel` L4124 · `npInfo` L4130 · `npSameTrack` L4149 · `currentNp` L4159 · `npRawPosition` L4164 · `npPosition` L4170 · `npTimeExpired` L4177 · `npEnded` L4181 · `npFmt` L4201 · `loadNpAudio` L4205 · `updateNpTime` L4222 · `syncListenEnabled` L4229 · `setNpPlayButton` L4232 · `syncNpPlay` L4241 · `npAutoplayIfAlive` L4265 · `setNpRoomNowUi` L4283 · `npPlayViewedNow` L4306 · `npAdoptCurrentSong` L4324 · `npSwitchToViewedSong` L4346 · `updateNpBar` L4362 · `npTick` L4519 · `clampNpVolume` L4541 · `npSavedVolume` L4546 · `applyNpVolume` L4553 · `bindNpBar` L4565 · `uiDialogClose` L4626 · `uiDialogOpen` L4647 · `uiConfirm` L4695 · `uiPrompt` L4698 · `bindUiDialog` L4701 · `runModalCleanup` L4740 · `closeModal` L4745 · `openFormModal` L4751 · `openTextModal` L4762 · `optionsHtml` L4786 · `chkHtml` L4796 · `cfgModuleHead` L4801 · `cfgModule` L4808 · `featBar` L4812 · `whitelistToLines` L4821 · `combinedWhitelistToLines` L4830 · `parseWhitelistLines` L4833 · `parseCombinedWhitelist` L4850 · `buildAiBehaviorBars` L4864 · `buildFeatureBars` L4885 · `buildListSection` L4895 · `splitListText` L4910 · `aiTypeOptions` L4914 · `aiAddrPlaceholder` L4924 · `buildAiCardHtml` L4932 · `renderAiCards` L4966 · `collectAiCards` L4974 · `bindAiEditor` L5024 · `bindAiTabs` L5060 · `validateAiListForSave` L5074 · `readRulesPayload` L5092 · `readAiBehaviorPayload` L5132 · `collectAiPresetFromForm` L5168 · `renderAiPresetList` L5183 · `loadAiPresetsIntoDrawer` L5205 · `bindAiPresets` L5212 · `buildScheduleFields` L5264 · `readScheduleFieldsPayload` L5279 · `buildScheduleSection` L5298 · `buildBotCommandsFields` L5304 · `readCommandAliasesPayload` L5378 · `readCommandRepliesPayload` L5395 · `readCommandFailureRepliesPayload` L5413 · `readCommandWhitelistPayload` L5430 · `buildCommandWhitelistSection` L5444 · `buildCustomEventRuleHtml` L5457 · `buildCustomEventsFields` L5507 · `customEventRowField` L5527 · `syncCustomEventRuleSummary` L5532 · `syncCustomEventRuleRow` L5555 · `renderCustomEventRules` L5577 · `collectCustomEventRuleObjectsFromDom` L5594 · `collectCustomEventsFromForm` L5619 · `newCustomEventRule` L5633 · `bindCustomEvents` L5653 · `collectBotPresetFromForm` L5709 · `renderBotPresetList` L5732 · `loadBotPresetsIntoDrawer` L5763 · `bindBotPresets` L5770 · `buildBotPresetSection` L5823 · `buildBotConfigSection` L5838 · `buildRulesSection` L5870 · `updateUiEls` L5911 · `formatUpdateBranches` L5919 · `renderUpdateUi` L5926 · `loadUpdateStatusIntoDrawer` L5969 · `onCheckUpdateClick` L5980 · `stopUpdatePolling` L6005 · `startUpdatePolling` L6009 · `waitForUpdateRestart` L6020 · `onInstallUpdateClick` L6053 · `bindUpdateControls` L6101 · `buildConfigHtml` L6111 · `renderNickCapsules` L6222 · `addNicknames` L6239 · `bindNickCapsules` L6246 · `loadBanlistIntoDrawer` L6263 · `openConfig` L6277 · `readBotSectionPayload` L6438 · `resetBotAutoSave` L6458 · `renderBotAutoSaveStatus` L6477 · `scheduleBotAutoSave` L6510 · `flushBotAutoSave` L6527 · `bindBotAutoSave` L6588 · `flushPendingBotAutoSaves` L6622 · `syncBotSectionAfterSave` L6634 · `saveFeatureToggle` L6723 · `saveConfigModule` L6738 · `renderMusicDrawerFromState` L6831 · `musicKeyOf` L6857 · `isMusicFav` L6864 · `appendLibrarySongRow` L6869 · `renderMusicLibrary` L6909 · `switchMusicTab` L6926 · `toggleMusicFavorite` L6931 · `openMusicDrawer` L6945 · `musicSearch` L6951 · `renderMusicSongs` L6961 · `playSong` L7019 · `loungeDetailOn` L7033 · `loungeSortMode` L7037 · `nextLoungeSortMode` L7043 · `updateLoungeSortButton` L7048 · `loungeLangFilter` L7064 · `saveLoungeLangFilter` L7070 · `loungeLanguageName` L7075 · `loungeLanguageOptions` L7081 · `filterLoungeRooms` L7089 · `sortedLoungeRooms` L7095 · `updateLoungeLangButton` L7121 · `renderLoungeLangMenu` L7129 · `afterLoungeLangChange` L7173 · `toggleLoungeLangMenu` L7178 · `loungeTypeSymbols` L7185 · `formatRoomAge` L7193 · `renderLoungeRooms` L7208 · `openLoungeModal` L7337 · `loadLounge` L7350 · `openCreateRoomModal` L7364 · `aiAction` L7414 · `cycleComposeMode` L7422 · `showView` L7448 · `saveHostSettings` L7456 · `init` L7517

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
| 945 | `req.method === 'POST' && p === '/api/music/fav'` |
| 955 | `req.method === 'POST' && p === '/api/music/fm'` |
| 967 | `req.method === 'POST' && p === '/api/music/config'` |
| 983 | `req.method === 'GET' && p === '/api/export'` |
| 1001 | `req.method === 'POST' && p === '/api/view'` |

## 前端关键键与常量（src/public/app.js）

- localStorage 键：`CURRENT_ACCOUNT_KEY` = `drrr-ai-current-account`；`THEME_KEY` = `drrr-panel-theme`；`FONT_KEY` = `drrr-panel-font`；`TRAYS_KEY` = `drrr-trays-open`；`SIDE_KEY` = `drrr-side-open`；`LOUNGE_DETAIL_KEY` = `drrr-lounge-detail`；`LOUNGE_SORT_KEY` = `drrr-lounge-sort`；`LOUNGE_LANG_KEY` = `drrr-lounge-lang`；`NP_VOL_KEY` = `drrr-np-volume`；`NP_CONSENT_KEY` = `drrr-np-consent`；`NP_SWITCH_PREF_KEY` = `drrr-np-switch-pref`；`NP_SONG_CHOICES_KEY` = `drrr-np-song-choices`
- 全局状态 `S` 字段：`accounts`、`accountId`、`state`、`seenTalkKeys`、`oldestTs`、`olderCursor`、`hasMore`、`loadingOlder`、`es`、`historyReady`、`pendingTalks`、`roomLoading`、`showRoomSwitchHistory`、`roomLoadSeq`、`talkStatuses`、`fontFaces`、`fonts`、`nicknames`、`banlistDirty`、`hostEditing`、`hostSaving`、`musicSongs`、`fmEnabled`、`loungeRooms`、`dmTarget`、`composeSaving`、`avClickTimer`、`histSeq`、`dragAcctId`、`acctDragMoved`、`acctDragAt`、`acctPendingRender`、`unreadNew`、`stickBottom`、`railFirstEntry`、`railPinned`、`railOverlay`、`selectedMember`
