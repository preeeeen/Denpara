# Denpara 符号索引（自动生成）

> 由 `tools/refresh-symbol-map.js` 扫描当前源码生成，**不要手改**；修改代码后重新运行工具即可。
> 行号只用于快速定位；文件变化后优先按符号名搜索。项目内命令：`node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md`。

## 文件概览

| 文件 | 行数 | 职责 |
|---|---:|---|
| `index.js` | 66 | 启动入口：加载配置 → AccountManager → PanelServer → startAll |
| `watchdog.js` | 217 | 守护进程：健康检查/崩溃重启/回房/单实例锁 |
| `src/accounts.js` | 3302 | AccountRuntime（账号运行时）+ AccountManager（多账号管理） |
| `src/ai.js` | 2199 | AIBrain：消息处理 / AI 对话 / 发送 / 记忆日结 / 指令 / 定时播报 |
| `src/banlist.js` | 343 | BanList 黑名单 + BanEnforcer 安保 |
| `src/colors.js` | 297 | 名字颜色映射与持久化 |
| `src/config.js` | 414 | 配置默认值 / deepMerge / 账号规范化 |
| `src/conn.js` | 407 | Socket.IO 实时连接封装（new-talk/rewind/控制事件） |
| `src/drrr.js` | 1299 | DRRR HTTP 客户端：登录/进房/大厅/发言/管理/房间设置/会话 |
| `src/hanconv.js` | 65 | 简繁转换 |
| `src/lanshare.js` | 973 |  |
| `src/music-library.js` | 176 | 收藏/历史音乐库条目规范化/迁移/去重纯函数（歌名+歌手身份、可选 ID 提示与 lastUrl 缓存） |
| `src/music.js` | 2829 | MusicManager：搜索/点歌/直链兜底/FM/专辑/播放确认 |
| `src/personal.js` | 31 | 个人化后端默认值（不要写死私人值） |
| `src/pow.js` | 267 | PoW 求解器与队列 |
| `src/presence.js` | 56 | PresenceDeduper 成员在场去重辅助 |
| `src/providers.js` | 281 | 多 AI Provider 适配（openai/anthropic/gemini/webhook/custom） |
| `src/server.js` | 1838 | PanelServer：HTTP 静态资源/API/SSE/配置保存/更新路由 |
| `src/store.js` | 90 | JSON 原子持久化 / 路径 / debouncedSaver |
| `src/talk.js` | 488 | talk 规范化 / 系统文案本地化 / 原生命令解析 / URL/mention 工具 |
| `src/updater.js` | 747 | 在线更新：GitHub 分支版本检查 / ZIP 解压 / 敏感信息复制 / 程序替换 |
| `src/public/app.js` | 8610 | 面板前端纯 JS：状态/SSE/渲染/配置/音乐/更新 |
| `src/public/temp-log-viewer.js` | 1401 | 临时聊天记录查看器（独立模块） |
| `src/public/avatar-palettes.js` | 143 | 头像配色预设 |
| `src/public/bot-commands.js` | 652 | Bot 指令触发词共享定义/解析/校验（UMD） |
| `src/public/bot-events.js` | 468 | Bot 自定义事件共享定义/校验/匹配/模板（UMD） |

## index.js

- 顶层函数/箭头函数：`consoleLine` L11 · `main` L16

## watchdog.js

- 顶层函数/箭头函数：`sleep` L27 · `log` L29 · `archiveLog` L36 · `rememberRoom` L50 · `recallRoom` L62 · `getState` L69 · `panelAlive` L78 · `joinRoom` L87 · `hasExited` L99 · `startClient` L103 · `mainLoop` L121

## src/accounts.js

- **class `AccountRuntime`** — L291

  `constructor` L299 · `_loadRoomLogs` L502 · `_saveChatIndexNow` L553 · `_scheduleSaveChatIndex` L563 · `_onChatLogPushed` L572 · `_isOptimisticEchoDuplicate` L595 · `_roomBucketKey` L622 · `_ensureRoomBucket` L628 · `_activateRoomBucket` L663 · `_pushRoomSwitchLog` L690 · `_beginRoomHistoryGate` L707 · `_appendSelfJoinLog` L741 · `_finalizeRoomHistory` L770 · `_historyGateActive` L788 · `_bufferLiveTalk` L793 · `_bumpUnread` L804 · `listHistoryRooms` L818 · `_logLine` L837 · `emit` L844 · `pushState` L849 · `_applyRoomMetaPatchToRoom` L854 · `_applyRoomMetaPatch` L891 · `_roomMetaPatchFromTalk` L905 · `colorRoomId` L941 · `roomKey` L949 · `_annotateTalk` L953 · `pushSelfMusicShare` L965 · `_recordMusicPlay` L1022 · `_recordNpHistory` L1053 · `addMusicFavorite` L1058 · `removeMusicFavorite` L1074 · `replayMusic` L1091 · `hydrateLibraryArtists` L1147 · `toTalk` L1183 · `setMode` L1195 · `_goFull` L1240 · `_goOffline` L1251 · `_newestTalkTime` L1271 · `requestNpRefreshSoon` L1284 · `_wakeLoop` L1297 · `_sleep` L1302 · `start` L1320 · `stop` L1340 · `destroy` L1351 · `requestRelogin` L1353 · `findRoomIdByName` L1366 · `_afterEnterRoom` L1373 · `joinConfiguredRoom` L1396 · `_joinRoomShared` L1423 · `manualJoin` L1447 · `manualLeave` L1480 · `nativeLeave` L1505 · `rememberTalkId` L1517 · `_rememberUser` L1528 · `_findKnownUser` L1551 · `_mergeKnownUser` L1561 · `_enrichTalkUsers` L1579 · `_acceptOwnNativeEcho` L1605 · `_pushLocalSelfNotice` L1623 · `_presenceFamily` L1646 · `_presenceSubject` L1654 · `_markPresence` L1666 · `_presenceStateMap` L1672 · `_presenceSubjectKeys` L1684 · `_getPresenceState` L1693 · `_setPresenceState` L1703 · `_reconcilePresenceStates` L1711 · `_syncRoomUsersFromPresence` L1734 · `diffUsers` L1767 · `processTalk` L1781 · `_enrichMusicTalk` L1905 · `_loadRoomHistory` L1938 · `handleSocketTalk` L2010 · `handleSocketRewind` L2049 · `handleSocketControl` L2062 · `ensureSocket` L2115 · `pollOnce` L2133 · `_loginShared` L2310 · `_ensureLoggedIn` L2334 · `_ensureInRoom` L2356 · `_isActive` L2411 · `_onlineStep` L2413 · `_handleLoopError` L2432 · `_runLoop` L2466 · `_mapLogEntry` L2482 · `formatLogEntry` L2514 · `_resolveHistoryBucket` L2517 · `recentHistory` L2533 · `getHistory` L2540 · `exportText` L2571 · `exportRich` L2608 · `snapshot` L2676

- **class `AccountManager`** — L2853

  `constructor` L2857 · `accountDataDir` L2871 · `load` L2874 · `_normalizeRoot` L2895 · `_migrateLegacy` L2913 · `saveConfig` L2941 · `setPanel` L2950 · `broadcast` L2952 · `pushState` L2956 · `accountsChanged` L2961 · `applyRoomMetaChange` L2972 · `listAccounts` L2990 · `reorderAccounts` L3020 · `markRead` L3036 · `setBackground` L3046 · `setAvatarPalette` L3057 · `setAccountSoundEffects` L3070 · `requestRoomNpRefresh` L3084 · `publishRoomNp` L3105 · `syncRoomNp` L3140 · `rememberMusicShare` L3174 · `findMusicShare` L3194 · `getRuntime` L3214 · `getAccountConfig` L3216 · `initRuntimes` L3219 · `_createRuntime` L3223 · `startAll` L3234 · `addAccount` L3239 · `removeAccount` L3267 · `setMode` L3279 · `stopAll` L3287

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

- 顶层函数/箭头函数：`normalizeAvatarPalette` L13 · `normalizeAccountMode` L19 · `defaultAccountInfo` L24 · `defaultRoom` L28 · `defaultMusic` L33 · `defaultBackground` L38 · `normalizeHex` L50 · `normalizeComposeMode` L58 · `nextComposeMode` L63 · `normalizeBackground` L69 · `defaultBotAI` L93 · `defaultChatAI` L140 · `normalizeAiEntry` L155 · `normalizeAiList` L177 · `normalizeStringList` L197 · `defaultBotAccount` L207 · `defaultChatAccount` L224 · `defaultRootConfig` L240 · `deepMerge` L253 · `normalizeAccountConfig` L275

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

## src/lanshare.js

- **class `LanShareServer`** — L327

  `constructor` L341 · `_setPasswordCred` L372 · `_setCredential` L376 · `exportCredential` L386 · `_verifyPassword` L391 · `setPassword` L401 · `disablePassword` L409 · `passwordEnabled` L416 · `start` L420 · `stop` L460 · `status` L481 · `kickSession` L499 · `kickAll` L506 · `_log` L514 · `_url` L518 · `_resolveHost` L524 · `_originAllowed` L540 · `_json` L550 · `_sendLogin` L564 · `_cookies` L577 · `_clientIp` L579 · `_getSession` L585 · `_isAuthenticated` L595 · `_setSessionCookie` L600 · `_clearSessionCookie` L604 · `_isAllowed` L608 · `_handle` L621 · `_handleAuth` L675 · `_proxy` L725 · `_relayResponse` L766

- 顶层函数/箭头函数：`isSensitiveKey` L90 · `hashPassword` L103 · `redactJson` L110 · `generatePassword` L130 · `isPrivateIPv4` L139 · `isLoopbackIPv4` L150 · `isPrivateIPv6` L154 · `isAllowedBindAddress` L160 · `interfacePriority` L168 · `listPrivateAddresses` L177 · `parseCookies` L197 · `safeJsonStringify` L210 · `escapeHtml` L214 · `readBody` L218 · `buildLoginPage` L241 · `createLanShare` L867 · `parseCli` L873 · `cliHelp` L894 · `runCli` L910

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

## src/server.js

- **class `PanelServer`** — L22

  `constructor` L29 · `start` L53 · `stop` L66 · `_lanShareCfg` L78 · `_panelActualPort` L96 · `_lanShareStatus` L104 · `_syncLanShare` L121 · `_applyLanShareRuntime` L127 · `_saveLanShare` L158 · `broadcast` L192 · `broadcastAll` L214 · `isWatched` L222 · `_json` L229 · `_body` L235 · `_spawnUpdateRestartHelper` L248 · `_exitForUpdate` L289 · `_static` L299 · `_fontsDir` L323 · `_fontsManifestFile` L326 · `_loadFontsManifest` L329 · `_saveFontsManifest` L341 · `_fontListPublic` L344 · `_fontFamilyId` L347 · `_rt` L355 · `_route` L362 · `_presetsFile` L1196 · `_loadAiPresets` L1200 · `_saveAiPresets` L1205 · `_presetSummary` L1209 · `_botPresetsFile` L1228 · `_loadBotPresets` L1232 · `_saveBotPresets` L1237 · `_botPresetSummary` L1241 · `_prepareBotPreset` L1278 · `_preparePresetAi` L1423 · `_applySave` L1501


## src/store.js

- 顶层函数/箭头函数：`ensureDir` L14 · `resolveFile` L17 · `accountDir` L23 · `legacyDataDir` L29 · `loadJSONFile` L31 · `saveJSONFile` L40 · `loadJSON` L53 · `saveJSON` L59 · `debouncedSaver` L65

## src/talk.js

- 顶层函数/箭头函数：`nameOf` L7 · `normalizeUserRef` L19 · `parseDrrrCommand` L47 · `mentionOf` L67 · `musicArtistText` L74 · `musicDisplayLabel` L85 · `playlistNameOf` L95 · `trimUrlTail` L102 · `isImageUrl` L126 · `extractImageUrl` L149 · `normalizeAttachmentUrl` L164 · `findMentionIds` L180 · `musicEventText` L196 · `localizeEventText` L217 · `buildDisplayMessage` L290 · `targetNameFromTalk` L325 · `descriptionFromTalk` L340 · `normalizeTalk` L353 · `rawLogMessage` L439 · `formatLogMessage` L448

## src/updater.js

- **class `Updater`** — L338

  `constructor` L339 · `_setState` L364 · `_readRecord` L366 · `getCurrentVersion` L373 · `getStatus` L375 · `markRestarting` L390 · `_request` L392 · `_httpError` L401 · `_requestRetry` L418 · `_fetchBranches` L431 · `_parseBranchPackageText` L453 · `_fetchBranchPackage` L461 · `_check` L492 · `checkForUpdates` L533 · `_downloadArchive` L557 · `_validateExtracted` L574 · `_activateProgram` L589 · `_writeRecord` L647 · `installUpdate` L654 · `_install` L662

- 顶层函数/箭头函数：`parseSemver` L31 · `normalizeVersion` L43 · `compareVersions` L50 · `versionFromBranch` L83 · `cleanBase` L92 · `validRepo` L93 · `readPackageJson` L94 · `readCurrentVersion` L103 · `extractZipBuffer` L117 · `locatePackageRoot` L189 · `syntaxCheckTree` L197 · `isSensitiveRootName` L226 · `isInsideDir` L229 · `sha256File` L233 · `copyFileVerified` L238 · `copyFileBestEffort` L254 · `copySensitiveInfo` L275

## src/public/app.js

- 顶层函数/箭头函数：`$` L7 · `esc` L8 · `toast` L13 · `apiGet` L21 · `post` L31 · `accountUrl` L45 · `sleep` L50 · `normalizeComposeMode` L112 · `nextComposeMode` L117 · `composeModeFromState` L121 · `renderComposeModeButton` L126 · `savedThemeId` L174 · `applyTheme` L181 · `renderThemePicker` L194 · `legacyIdbOpen` L220 · `legacyIdbAll` L232 · `legacyIdbDelete` L242 · `arrayBufferToBase64` L252 · `legacyFontBuffer` L261 · `sniffFontExt` L267 · `fetchFontBuffer` L276 · `registerFontFace` L281 · `migrateLegacyFonts` L290 · `loadImportedFonts` L319 · `currentFontSettings` L360 · `applyFontSettings` L372 · `renderFontList` L392 · `bindAppearance` L456 · `avatarShadowFor` L629 · `avatarPaletteOf` L635 · `avatarGradientOf` L643 · `normMode` L656 · `accountById` L660 · `accountLabelOf` L663 · `hexToRgb` L669 · `rgbHex` L674 · `pickHex` L677 · `watermarkColor` L682 · `themeBgHex` L688 · `normalizeBg` L695 · `applyChatBackground` L715 · `applyChatBgForCurrentAccount` L742 · `applyAccounts` L748 · `loadAccounts` L756 · `markAccountRead` L762 · `finishAccountDrag` L771 · `bindAccountDrag` L802 · `replayAcctPop` L835 · `renderAccounts` L842 · `closeCtxMenu` L902 · `openCtxMenu` L906 · `openAccountMenu` L924 · `toggleAccountSound` L947 · `openAvatarPaletteModal` L962 · `openBackgroundModal` L1144 · `setAccountMode` L1246 · `renameAccount` L1254 · `removeAccount` L1264 · `openAddAccountModal` L1277 · `switchAccount` L1316 · `updateDmChip` L1336 · `clearDmTarget` L1348 · `enterDm` L1352 · `insertMention` L1361 · `chatQuoteEnabled` L1381 · `formatQuoteLines` L1390 · `insertQuoteIntoComposer` L1397 · `quoteTalkFromBubble` L1422 · `handleChatQuoteCopy` L1451 · `hideMentionPopup` L1474 · `mentionQueryAtCaret` L1484 · `mentionMembers` L1500 · `positionMentionPopup` L1527 · `paintMentionActive` L1547 · `updateMentionPopup` L1558 · `chooseMention` L1616 · `moveMentionActive` L1632 · `imeNowMs` L1644 · `bindImeGuard` L1647 · `imeEventComposing` L1655 · `imeEnterAction` L1665 · `bindMentionPopup` L1672 · `resetMsgHistory` L1729 · `rememberSelfTalkText` L1734 · `collectOwnMessageHistory` L1739 · `setComposerHistoryValue` L1764 · `composerHistoryUp` L1772 · `composerHistoryDown` L1788 · `canStartComposerHistory` L1805 · `resetTalkViewOnly` L1814 · `resetViewState` L1835 · `connectSoundStream` L1851 · `connectStream` L1870 · `clearRoomLoading` L1981 · `renderRoomSwitchPlaceholder` L1986 · `finishRoomHistoryLoad` L2012 · `loadHistory` L2018 · `refreshState` L2068 · `onState` L2076 · `hostEditingIn` L2174 · `renderTopRoom` L2178 · `renderRoomInfo` L2197 · `beginHostEdit` L2232 · `memberAction` L2303 · `copyText` L2315 · `fallbackCopy` L2323 · `renderHostOptions` L2331 · `renderMembers` L2345 · `isMobileSideLayout` L2451 · `deviceText` L2464 · `deviceIcon` L2470 · `fmtTalkTime` L2475 · `dayKeyOfTs` L2484 · `fmtChatDate` L2492 · `renderDateSep` L2499 · `refreshDateSeparators` L2510 · `colorForUser` L2524 · `readableOn` L2537 · `recolorChatNames` L2545 · `trimUrlTail` L2575 · `isImageUrl` L2594 · `appendChatTextInline` L2610 · `appendChatText` L2659 · `isSysNameBoundary` L2692 · `isRealSysName` L2695 · `resolveSysUserInfo` L2700 · `collectSysActors` L2728 · `ensureSysUserCard` L2754 · `closeSysUserCard` L2783 · `showSysUserCard` L2791 · `toggleSysUserCard` L2838 · `makeSysUserNameEl` L2842 · `appendInteractiveSysText` L2863 · `talkNameOf` L2908 · `talkMentionOf` L2914 · `talkPlaylistName` L2919 · `talkMusicLabel` L2924 · `talkMusicEventText` L2936 · `localizeTalkEventText` L2955 · `finalizeTalkMessage` L3003 · `fromLiveTalk` L3026 · `fromHistoryItem` L3048 · `renderTalkNode` L3073 · `talksAtBottom` L3236 · `scrollTalksToBottom` L3241 · `scrollTalksToLatest` L3249 · `scrollTalksToEarliest` L3258 · `soundFxEnabled` L3281 · `knockSoundMuted` L3286 · `accountSoundEnabled` L3291 · `officialLoudness` L3301 · `sfxAudio` L3308 · `playSfx` L3321 · `preloadSfx` L3335 · `soundDedupeHit` L3347 · `isDuplicateNotificationSound` L3360 · `playTalkSound` L3394 · `applyTalkStatusToEl` L3433 · `onTalkStatus` L3464 · `addLiveTalk` L3474 · `onTalkEvent` L3498 · `isNarrowChatBar` L3502 · `syncMobileRailUi` L3507 · `markMobileAccountEntered` L3540 · `toggleMobileRailPinned` L3547 · `closeMobileRailOverlay` L3558 · `updateHistoryMeta` L3564 · `updateChatNewBtn` L3576 · `setUnreadNew` L3590 · `updateLoadOlderBtn` L3596 · `onLoadOlderClick` L3623 · `loadOlderTalks` L3628 · `nowHms` L3666 · `setTraysOpen` L3669 · `initTrays` L3684 · `setSideOpen` L3692 · `initSideDrawer` L3717 · `updateTraysSummary` L3728 · `appendLogLine` L3742 · `firstImageUrlInText` L3756 · `updateComposerPlaceholder` L3773 · `autoGrowComposer` L3778 · `resetComposerAfterSubmit` L3795 · `showCommandFeedback` L3815 · `pumpSendQueue` L3837 · `sendChat` L3866 · `updateMediaButton` L3901 · `bindMediaBar` L3906 · `exportLog` L3930 · `npRoomLockWrite` L4040 · `npRoomLockGet` L4046 · `npRoomLockSet` L4065 · `npViewedRoomId` L4088 · `npViewedRoomName` L4096 · `npRoomObservationEntries` L4106 · `npLockedTargetState` L4146 · `npLockedObservation` L4185 · `npLockedActiveInfo` L4189 · `npLockedSongStillWanted` L4192 · `npAdoptLockedSong` L4199 · `npLockedStatusText` L4205 · `npLockPopoverFill` L4222 · `npLockPopoverPosition` L4229 · `npShowLockPopover` L4249 · `npHideLockPopover` L4260 · `npScheduleLockPopover` L4269 · `npRenderRoomLockButton` L4280 · `npMusicBoxText` L4308 · `onRoomNpEvent` L4343 · `npChoiceKey` L4383 · `npSongChoiceMap` L4386 · `npSongChoiceGet` L4402 · `npSongChoiceSet` L4407 · `npRememberEndedKey` L4418 · `npProbeDuration` L4425 · `npIsAlive` L4482 · `npViewedAliveForUi` L4504 · `npConsentSet` L4521 · `npSetConsent` L4530 · `npHasConsent` L4536 · `npAccountLabel` L4539 · `npActiveInfo` L4545 · `roomSyncedNpInfo` L4547 · `viewedNpInfo` L4567 · `artistText` L4568 · `songLabel` L4573 · `npInfo` L4579 · `npSameTrack` L4598 · `currentNp` L4608 · `npRawPosition` L4613 · `npPosition` L4619 · `npTimeExpired` L4626 · `npEnded` L4630 · `npFmt` L4650 · `loadNpAudio` L4654 · `updateNpTime` L4672 · `syncListenEnabled` L4679 · `setNpPlayButton` L4686 · `syncNpPlay` L4695 · `npAutoplayIfAlive` L4734 · `setNpRoomNowUi` L4754 · `npPlayViewedNow` L4783 · `npAdoptCurrentSong` L4802 · `npApplyLockedPlayback` L4824 · `npRenderLockedBar` L4860 · `npRequestUnlockAndPlayViewed` L4929 · `npToggleCurrentRoomLock` L4973 · `npOnRoomLockButtonClick` L5000 · `npUnlockCurrentRoomFromPopover` L5007 · `npSwitchToViewedSong` L5012 · `updateNpBar` L5037 · `npTick` L5226 · `clampNpVolume` L5245 · `npSavedVolume` L5250 · `applyNpVolume` L5257 · `bindNpBar` L5269 · `uiDialogClose` L5404 · `uiDialogOpen` L5425 · `uiConfirm` L5473 · `uiPrompt` L5476 · `bindUiDialog` L5479 · `runModalCleanup` L5518 · `closeModal` L5523 · `openFormModal` L5529 · `openTextModal` L5540 · `optionsHtml` L5564 · `chkHtml` L5574 · `cfgModuleHead` L5579 · `cfgModule` L5586 · `featBar` L5590 · `whitelistToLines` L5599 · `combinedWhitelistToLines` L5608 · `parseWhitelistLines` L5611 · `parseCombinedWhitelist` L5628 · `buildAiBehaviorBars` L5642 · `buildFeatureBars` L5663 · `buildListSection` L5673 · `splitListText` L5688 · `aiTypeOptions` L5692 · `aiAddrPlaceholder` L5702 · `buildAiCardHtml` L5710 · `renderAiCards` L5744 · `collectAiCards` L5752 · `bindAiEditor` L5802 · `bindAiTabs` L5838 · `validateAiListForSave` L5852 · `readRulesPayload` L5870 · `readAiBehaviorPayload` L5910 · `collectAiPresetFromForm` L5946 · `renderAiPresetList` L5961 · `loadAiPresetsIntoDrawer` L5983 · `bindAiPresets` L5990 · `buildScheduleFields` L6042 · `readScheduleFieldsPayload` L6057 · `buildScheduleSection` L6076 · `buildBotCommandsFields` L6082 · `readCommandAliasesPayload` L6156 · `readCommandRepliesPayload` L6173 · `readCommandFailureRepliesPayload` L6191 · `readCommandWhitelistPayload` L6208 · `buildCommandWhitelistSection` L6222 · `buildCustomEventRuleHtml` L6235 · `buildCustomEventsFields` L6285 · `customEventRowField` L6305 · `syncCustomEventRuleSummary` L6310 · `syncCustomEventRuleRow` L6333 · `renderCustomEventRules` L6355 · `collectCustomEventRuleObjectsFromDom` L6372 · `collectCustomEventsFromForm` L6397 · `newCustomEventRule` L6411 · `bindCustomEvents` L6431 · `collectBotPresetFromForm` L6487 · `renderBotPresetList` L6510 · `loadBotPresetsIntoDrawer` L6541 · `bindBotPresets` L6548 · `buildBotPresetSection` L6601 · `buildBotConfigSection` L6616 · `buildRulesSection` L6648 · `updateUiEls` L6689 · `formatUpdateBranches` L6697 · `renderUpdateUi` L6704 · `loadUpdateStatusIntoDrawer` L6747 · `onCheckUpdateClick` L6758 · `stopUpdatePolling` L6783 · `startUpdatePolling` L6787 · `waitForUpdateRestart` L6798 · `onInstallUpdateClick` L6831 · `bindUpdateControls` L6879 · `buildConfigHtml` L6889 · `renderNickCapsules` L7000 · `addNicknames` L7017 · `bindNickCapsules` L7024 · `loadBanlistIntoDrawer` L7041 · `openConfig` L7055 · `readBotSectionPayload` L7216 · `resetBotAutoSave` L7236 · `renderBotAutoSaveStatus` L7255 · `scheduleBotAutoSave` L7288 · `flushBotAutoSave` L7305 · `bindBotAutoSave` L7366 · `flushPendingBotAutoSaves` L7400 · `syncBotSectionAfterSave` L7412 · `saveFeatureToggle` L7501 · `saveConfigModule` L7516 · `renderMusicDrawerFromState` L7609 · `musicLibNormText` L7643 · `musicKeyOf` L7646 · `isMusicFav` L7652 · `appendLibrarySongRow` L7657 · `renderMusicLibrary` L7693 · `switchMusicTab` L7710 · `toggleMusicFavorite` L7715 · `openMusicDrawer` L7729 · `musicSearch` L7735 · `renderMusicSongs` L7745 · `playSong` L7803 · `loungeDetailOn` L7820 · `loungeSortMode` L7824 · `nextLoungeSortMode` L7830 · `updateLoungeSortButton` L7835 · `loungeLangFilter` L7851 · `saveLoungeLangFilter` L7857 · `loungeLanguageName` L7862 · `loungeLanguageOptions` L7868 · `filterLoungeRooms` L7876 · `sortedLoungeRooms` L7882 · `updateLoungeLangButton` L7908 · `renderLoungeLangMenu` L7916 · `afterLoungeLangChange` L7960 · `toggleLoungeLangMenu` L7965 · `loungeTypeSymbols` L7972 · `formatRoomAge` L7980 · `renderLoungeRooms` L7995 · `openLoungeModal` L8124 · `loadLounge` L8137 · `openCreateRoomModal` L8151 · `aiAction` L8201 · `cycleComposeMode` L8209 · `showView` L8235 · `saveHostSettings` L8243 · `init` L8304

## src/public/temp-log-viewer.js

- 顶层函数/箭头函数：`viewerAtBottom` L715

## HTTP 路由（src/server.js）

| 行 | 条件/路由 |
|---:|---|
| 372 | `req.method === 'GET' && p === '/api/sound-stream'` |
| 384 | `req.method === 'GET' && p === '/api/stream'` |
| 402 | `p === '/api/fonts/file'` |
| 418 | `p === '/api/fonts'` |
| 478 | `req.method === 'POST' && p === '/api/client/config'` |
| 491 | `req.method === 'GET' && p === '/api/lanshare'` |
| 494 | `req.method === 'POST' && p === '/api/lanshare'` |
| 505 | `req.method === 'GET' && p === '/api/update/status'` |
| 508 | `req.method === 'POST' && p === '/api/update/check'` |
| 516 | `req.method === 'POST' && p === '/api/update/install'` |
| 551 | `req.method === 'GET' && p === '/api/accounts'` |
| 554 | `req.method === 'POST' && p === '/api/accounts'` |
| 613 | `req.method === 'GET' && p === '/api/state'` |
| 620 | `req.method === 'GET' && p === '/api/history/rooms'` |
| 625 | `req.method === 'GET' && p === '/api/history/log'` |
| 632 | `req.method === 'GET' && p === '/api/history'` |
| 644 | `req.method === 'POST' && p === '/api/send'` |
| 710 | `p === '/api/ai/presets'` |
| 769 | `p === '/api/bot/presets'` |
| 828 | `req.method === 'POST' && p === '/api/ai'` |
| 911 | `req.method === 'POST' && p === '/api/mod'` |
| 934 | `req.method === 'GET' && p === '/api/lounge'` |
| 1002 | `req.method === 'POST' && p === '/api/room'` |
| 1047 | `req.method === 'GET' && p === '/api/banlist'` |
| 1053 | `req.method === 'POST' && p === '/api/banlist'` |
| 1075 | `req.method === 'GET' && p === '/api/music/search'` |
| 1087 | `req.method === 'POST' && p === '/api/music/play'` |
| 1103 | `req.method === 'POST' && p === '/api/music/fav'` |
| 1113 | `req.method === 'POST' && p === '/api/music/fm'` |
| 1128 | `req.method === 'POST' && p === '/api/music/config'` |
| 1148 | `req.method === 'GET' && p === '/api/export'` |
| 1166 | `req.method === 'POST' && p === '/api/view'` |

## 前端关键键与常量（src/public/app.js）

- localStorage 键：`CURRENT_ACCOUNT_KEY` = `drrr-ai-current-account`；`THEME_KEY` = `drrr-panel-theme`；`FONT_KEY` = `drrr-panel-font`；`TRAYS_KEY` = `drrr-trays-open`；`SIDE_KEY` = `drrr-side-open`；`LOUNGE_DETAIL_KEY` = `drrr-lounge-detail`；`LOUNGE_SORT_KEY` = `drrr-lounge-sort`；`LOUNGE_LANG_KEY` = `drrr-lounge-lang`；`NP_VOL_KEY` = `drrr-np-volume`；`NP_CONSENT_KEY` = `drrr-np-consent`；`NP_SWITCH_PREF_KEY` = `drrr-np-switch-pref`；`NP_SONG_CHOICES_KEY` = `drrr-np-song-choices`；`NP_ROOM_LOCK_KEY` = `drrr-np-room-lock`
- 全局状态 `S` 字段：`accounts`、`accountId`、`state`、`seenTalkKeys`、`oldestTs`、`olderCursor`、`hasMore`、`loadingOlder`、`es`、`historyReady`、`pendingTalks`、`roomLoading`、`showRoomSwitchHistory`、`roomLoadSeq`、`talkStatuses`、`fontFaces`、`fonts`、`nicknames`、`banlistDirty`、`hostEditing`、`hostSaving`、`musicSongs`、`fmEnabled`、`fmRoamEnabled`、`loungeRooms`、`dmTarget`、`composeSaving`、`avClickTimer`、`histSeq`、`dragAcctId`、`acctDragMoved`、`acctDragAt`、`acctPendingRender`、`unreadNew`、`stickBottom`、`railFirstEntry`、`railPinned`、`railOverlay`、`selectedMember`
