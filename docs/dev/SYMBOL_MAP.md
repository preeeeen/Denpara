# Denpara 符号索引（自动生成）

> 由 `tools/refresh-symbol-map.js` 扫描当前源码生成，**不要手改**；修改代码后重新运行工具即可。
> 行号只用于快速定位；文件变化后优先按符号名搜索。项目内命令：`node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md`。

## 文件概览

| 文件 | 行数 | 职责 |
|---|---:|---|
| `index.js` | 66 | 启动入口：加载配置 → AccountManager → PanelServer → startAll |
| `watchdog.js` | 217 | 守护进程：健康检查/崩溃重启/回房/单实例锁 |
| `src/accounts.js` | 3336 | AccountRuntime（账号运行时）+ AccountManager（多账号管理） |
| `src/ai.js` | 2199 | AIBrain：消息处理 / AI 对话 / 发送 / 记忆日结 / 指令 / 定时播报 |
| `src/banlist.js` | 343 | BanList 黑名单 + BanEnforcer 安保 |
| `src/colors.js` | 297 | 名字颜色映射与持久化 |
| `src/config.js` | 421 | 配置默认值 / deepMerge / 账号规范化 |
| `src/conn.js` | 407 | Socket.IO 实时连接封装（new-talk/rewind/控制事件） |
| `src/drrr.js` | 1308 | DRRR HTTP 客户端：登录/进房/大厅/发言/管理/房间设置/会话 |
| `src/hanconv.js` | 65 | 简繁转换 |
| `src/imagehost.js` | 643 |  |
| `src/lanshare.js` | 1079 | 局域网分享网关：独立内网端口 / 可选密码与会话 / 白名单反向代理与脱敏 |
| `src/music-library.js` | 176 | 收藏/历史音乐库条目规范化/迁移/去重纯函数（歌名+歌手身份、可选 ID 提示与 lastUrl 缓存） |
| `src/music.js` | 2829 | MusicManager：搜索/点歌/直链兜底/FM/专辑/播放确认 |
| `src/personal.js` | 27 | 个人化后端默认值（不要写死私人值） |
| `src/pow.js` | 267 | PoW 求解器与队列 |
| `src/presence.js` | 56 | PresenceDeduper 成员在场去重辅助 |
| `src/providers.js` | 281 | 多 AI Provider 适配（openai/anthropic/gemini/webhook/custom） |
| `src/server.js` | 2187 | PanelServer：HTTP 静态资源/API/SSE/配置保存/更新路由 |
| `src/skins.js` | 429 | 皮肤包扫描/校验/静态资源解析（内置 src/skins + 用户 data/skins 文件夹或 zip） |
| `src/store.js` | 90 | JSON 原子持久化 / 路径 / debouncedSaver |
| `src/talk.js` | 488 | talk 规范化 / 系统文案本地化 / 原生命令解析 / URL/mention 工具 |
| `src/updater.js` | 747 | 在线更新：GitHub 分支版本检查 / ZIP 解压 / 敏感信息复制 / 程序替换 |
| `src/watch-search-sources.js` | 555 |  |
| `src/watch-sync-server.js` | 1334 | 一起看视频独立同步服务：房间元数据/成员/SSE/聊天/时间接口与 DRRR 房间自动绑定（零依赖 CLI） |
| `src/watch.js` | 1180 | 一起看视频本地桥接：data/watch.json 配置/同步服务转发/本机媒体代理/B 站解析 |
| `src/public/app.js` | 10167 | 面板前端纯 JS：状态/SSE/渲染/配置/音乐/更新 |
| `src/public/temp-log-viewer.js` | 1753 | 临时聊天记录查看器（独立模块） |
| `src/public/watch-mse.js` | 602 | 一起看 B 站 DASH→MSE 轻量播放层（sidx 索引/单 video 双 SourceBuffer 分片加载/seek 与缓存回收） |
| `src/public/watch-together.js` | 6101 | 一起看视频前端独立模块（可拖动悬浮媒体框/正方形点播小框/跟随当前 DRRR 房间自动绑定/媒体同步） |
| `src/public/avatar-palettes.js` | 143 | 头像配色预设 |
| `src/public/bot-commands.js` | 652 | Bot 指令触发词共享定义/解析/校验（UMD） |
| `src/public/bot-events.js` | 468 | Bot 自定义事件共享定义/校验/匹配/模板（UMD） |

## index.js

- 顶层函数/箭头函数：`consoleLine` L11 · `main` L16

## watchdog.js

- 顶层函数/箭头函数：`sleep` L27 · `log` L29 · `archiveLog` L36 · `rememberRoom` L50 · `recallRoom` L62 · `getState` L69 · `panelAlive` L78 · `joinRoom` L87 · `hasExited` L99 · `startClient` L103 · `mainLoop` L121

## src/accounts.js

- **class `AccountRuntime`** — L292

  `constructor` L300 · `_loadRoomLogs` L503 · `_saveChatIndexNow` L554 · `_scheduleSaveChatIndex` L564 · `_onChatLogPushed` L573 · `_isOptimisticEchoDuplicate` L596 · `_roomBucketKey` L623 · `_ensureRoomBucket` L629 · `_activateRoomBucket` L664 · `_pushRoomSwitchLog` L691 · `_beginRoomHistoryGate` L708 · `_appendSelfJoinLog` L742 · `_finalizeRoomHistory` L771 · `_historyGateActive` L789 · `_bufferLiveTalk` L794 · `_bumpUnread` L805 · `listHistoryRooms` L819 · `_logLine` L838 · `emit` L845 · `pushState` L850 · `_applyRoomMetaPatchToRoom` L855 · `_applyRoomMetaPatch` L892 · `_roomMetaPatchFromTalk` L906 · `exactRoomId` L942 · `colorRoomId` L951 · `roomKey` L957 · `_annotateTalk` L961 · `pushSelfMusicShare` L973 · `_recordMusicPlay` L1030 · `_recordNpHistory` L1061 · `addMusicFavorite` L1066 · `removeMusicFavorite` L1082 · `replayMusic` L1099 · `hydrateLibraryArtists` L1155 · `toTalk` L1191 · `setMode` L1203 · `_goFull` L1248 · `_goOffline` L1259 · `_newestTalkTime` L1279 · `requestNpRefreshSoon` L1292 · `_wakeLoop` L1305 · `_sleep` L1310 · `start` L1328 · `stop` L1348 · `destroy` L1359 · `requestRelogin` L1361 · `findRoomIdByName` L1374 · `_afterEnterRoom` L1381 · `joinConfiguredRoom` L1404 · `_joinRoomShared` L1431 · `manualJoin` L1455 · `manualLeave` L1488 · `nativeLeave` L1513 · `rememberTalkId` L1525 · `_rememberUser` L1536 · `_findKnownUser` L1559 · `_mergeKnownUser` L1569 · `_enrichTalkUsers` L1587 · `_acceptOwnNativeEcho` L1613 · `_pushLocalSelfNotice` L1631 · `_presenceFamily` L1654 · `_presenceSubject` L1662 · `_markPresence` L1674 · `_presenceStateMap` L1680 · `_presenceSubjectKeys` L1692 · `_getPresenceState` L1701 · `_setPresenceState` L1711 · `_reconcilePresenceStates` L1719 · `_syncRoomUsersFromPresence` L1742 · `diffUsers` L1775 · `processTalk` L1789 · `_enrichMusicTalk` L1913 · `_loadRoomHistory` L1946 · `handleSocketTalk` L2018 · `handleSocketRewind` L2057 · `handleSocketControl` L2070 · `ensureSocket` L2123 · `pollOnce` L2141 · `_loginShared` L2318 · `_ensureLoggedIn` L2342 · `_ensureInRoom` L2364 · `_isActive` L2419 · `_onlineStep` L2421 · `_handleLoopError` L2440 · `_runLoop` L2474 · `_mapLogEntry` L2490 · `formatLogEntry` L2522 · `_resolveHistoryBucket` L2525 · `recentHistory` L2541 · `getHistory` L2548 · `exportText` L2579 · `exportRich` L2616 · `snapshot` L2684

- **class `AccountManager`** — L2886

  `constructor` L2890 · `accountDataDir` L2904 · `load` L2907 · `_normalizeRoot` L2928 · `_migrateLegacy` L2946 · `saveConfig` L2974 · `setPanel` L2983 · `broadcast` L2985 · `pushState` L2989 · `accountsChanged` L2994 · `applyRoomMetaChange` L3005 · `listAccounts` L3023 · `reorderAccounts` L3054 · `markRead` L3070 · `setBackground` L3080 · `setAvatarPalette` L3091 · `setAccountSoundEffects` L3104 · `requestRoomNpRefresh` L3118 · `publishRoomNp` L3139 · `syncRoomNp` L3174 · `rememberMusicShare` L3208 · `findMusicShare` L3228 · `getRuntime` L3248 · `getAccountConfig` L3250 · `initRuntimes` L3253 · `_createRuntime` L3257 · `startAll` L3268 · `addAccount` L3273 · `removeAccount` L3301 · `setMode` L3313 · `stopAll` L3321

- 顶层函数/箭头函数：`sleep` L29 · `isOptimisticSelfEntry` L55 · `dedupeOptimisticEchoes` L64 · `nowTimeStr` L103 · `dayKeyOfLog` L108 · `fmtDayKeyCN` L120 · `makeId` L125 · `normMusicName` L130 · `npSigOf` L140 · `npTimeOf` L144 · `musicEntryKey` L149 · `copyIfMissing` L153 · `roomLogFileName` L163 · `normalizeMode` L174 · `mapLogEntry` L180 · `isSyntheticChatLogEntry` L212 · `chatLogTs` L216 · `sortChatLogSegments` L222 · `mergeHistoryEntriesIntoChatLogs` L242 · `normalizeChatLogHistoryOrder` L265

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

- 顶层函数/箭头函数：`normalizeAvatarPalette` L13 · `normalizeAccountMode` L19 · `defaultAccountInfo` L24 · `defaultRoom` L28 · `defaultMusic` L33 · `defaultBackground` L38 · `normalizeHex` L50 · `normalizeComposeMode` L58 · `nextComposeMode` L63 · `normalizeBackground` L69 · `defaultBotAI` L93 · `defaultChatAI` L140 · `normalizeAiEntry` L155 · `normalizeAiList` L177 · `normalizeStringList` L197 · `defaultBotAccount` L207 · `defaultChatAccount` L224 · `defaultRootConfig` L240 · `deepMerge` L260 · `normalizeAccountConfig` L282

## src/conn.js

- **class `DrrrSocket`** — L16

  `constructor` L24 · `_t` L48 · `start` L51 · `stop` L65 · `updateLastTime` L75 · `_loop` L80 · `_wsSession` L108 · `_session` L224 · `_open` L253 · `_poll` L269 · `_send` L284 · `_req` L295 · `_handle` L307 · `_dispatch` L353


## src/drrr.js

- **class `DrrrError`** — L67

  `constructor` L68

- **class `CookieJar`** — L75

  `constructor` L76 · `absorb` L77 · `header` L89 · `hasSession` L92 · `clear` L93

- **class `DrrrClient`** — L96

  `constructor` L106 · `_sessionIdentity` L125 · `saveSession` L136 · `restoreSession` L163 · `setDevice` L188 · `_fetch` L195 · `_text` L210 · `_sleep` L212 · `_parseHomeChallenge` L215 · `login` L238 · `_loginRound` L273 · `ensureSession` L381 · `loungeJSON` L389 · `getLoungeChallenge` L412 · `joinRoom` L423 · `createRoom` L487 · `leaveRoom` L524 · `roomJSON` L533 · `_isTransientRoomError` L562 · `_roomJSONRetry` L578 · `_sentAlready` L601 · `_postRoom` L633 · `playMusic` L720 · `sendMessage` L756 · `noteSelfEcho` L773 · `_normSendText` L787 · `_nativeEchoMatches` L794 · `_sentCount` L804 · `_waitForSent` L842 · `_sendRetryAfterMs` L862 · `_sendMessageReliable` L880 · `sendMe` L1010 · `kick` L1016 · `ban` L1017 · `unban` L1018 · `handover` L1020 · `_applyLocalHostAfterHandover` L1033 · `unbanUser` L1081 · `updateRoom` L1095 · `_roomUpdateApplied` L1216 · `_mod` L1240 · `_modVerifyApplied` L1257 · `findUser` L1297 · `currentRoom` L1304

- 顶层函数/箭头函数：`normalizeDevice` L43 · `isTransientNetworkError` L49 · `isTransientHttpStatus` L59

## src/hanconv.js

- 顶层函数/箭头函数：`convert` L45 · `toTraditional` L49 · `toSimplified` L50 · `variants` L55

## src/imagehost.js

- **class `ImageHost`** — L424

  `constructor` L429 · `cfg` L437 · `status` L439 · `_loadCache` L452 · `_cacheGet` L462 · `_cachePut` L470 · `decodeDataUrl` L488 · `upload` L508 · `uploadFromDataUrl` L594 · `test` L611

- 顶层函数/箭头函数：`decompressLimited` L28 · `sniffImage` L61 · `looksLikeImageUrl` L76 · `isLegacy2o7Url` L93 · `normalizeImageHostConfig` L99 · `imageHostPublicView` L154 · `normalizeImageHostRoot` L177 · `pickPath` L226 · `isHttpUrl` L236 · `findFirstHttp` L241 · `extractUrlFromResponse` L255 · `buildDirectUrl` L279 · `isPrivateAddress` L296 · `assertUploadUrl` L314 · `httpRequestOnce` L328 · `isTransientStatus` L359 · `httpRequest` L364 · `buildMultipartBody` L386 · `tryJson` L404 · `resolvePlaceholders` L412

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

## src/server.js

- **class `PanelServer`** — L84

  `constructor` L91 · `start` L133 · `stop` L146 · `_lanShareCfg` L158 · `_panelActualPort` L176 · `_lanShareStatus` L184 · `_syncLanShare` L201 · `_applyLanShareRuntime` L207 · `_saveLanShare` L238 · `broadcast` L272 · `broadcastAll` L294 · `isWatched` L302 · `_json` L309 · `_body` L315 · `_bodyLimited` L328 · `_spawnUpdateRestartHelper` L351 · `_exitForUpdate` L392 · `_static` L402 · `_htmlAttr` L425 · `_serveIndex` L432 · `_serveSkinAsset` L454 · `_fontsDir` L484 · `_fontsManifestFile` L487 · `_loadFontsManifest` L490 · `_saveFontsManifest` L502 · `_fontListPublic` L505 · `_fontFamilyId` L508 · `_rt` L516 · `_route` L523 · `_presetsFile` L1464 · `_loadAiPresets` L1468 · `_saveAiPresets` L1473 · `_presetSummary` L1477 · `_roomPresetsFile` L1496 · `_isRoomHost` L1500 · `_normalizeRoomPresetInput` L1505 · `_normalizeRoomPresetRecord` L1526 · `_loadRoomPresets` L1539 · `_saveRoomPresets` L1553 · `_roomPresetSummary` L1557 · `_botPresetsFile` L1569 · `_loadBotPresets` L1573 · `_saveBotPresets` L1578 · `_botPresetSummary` L1582 · `_prepareBotPreset` L1619 · `_preparePresetAi` L1764 · `_applySave` L1842

- 顶层函数/箭头函数：`mergeImageHostConfig` L31

## src/skins.js

- **class `SkinStore`** — L161

  `constructor` L167 · `ensureUserDir` L177 · `_listEntries` L184 · `_addPack` L193 · `_ensureZipPack` L264 · `_cleanupZipCache` L309 · `scan` L330 · `clientView` L369 · `resolveAsset` L394

- 顶层函数/箭头函数：`normalizeManifestText` L86 · `normalizeRelativePath` L93 · `normalizeSkinManifest` L106 · `findPackRoot` L147

## src/store.js

- 顶层函数/箭头函数：`ensureDir` L14 · `resolveFile` L17 · `accountDir` L23 · `legacyDataDir` L29 · `loadJSONFile` L31 · `saveJSONFile` L40 · `loadJSON` L53 · `saveJSON` L59 · `debouncedSaver` L65

## src/talk.js

- 顶层函数/箭头函数：`nameOf` L7 · `normalizeUserRef` L19 · `parseDrrrCommand` L47 · `mentionOf` L67 · `musicArtistText` L74 · `musicDisplayLabel` L85 · `playlistNameOf` L95 · `trimUrlTail` L102 · `isImageUrl` L126 · `extractImageUrl` L149 · `normalizeAttachmentUrl` L164 · `findMentionIds` L180 · `musicEventText` L196 · `localizeEventText` L217 · `buildDisplayMessage` L290 · `targetNameFromTalk` L325 · `descriptionFromTalk` L340 · `normalizeTalk` L353 · `rawLogMessage` L439 · `formatLogMessage` L448

## src/updater.js

- **class `Updater`** — L338

  `constructor` L339 · `_setState` L364 · `_readRecord` L366 · `getCurrentVersion` L373 · `getStatus` L375 · `markRestarting` L390 · `_request` L392 · `_httpError` L401 · `_requestRetry` L418 · `_fetchBranches` L431 · `_parseBranchPackageText` L453 · `_fetchBranchPackage` L461 · `_check` L492 · `checkForUpdates` L533 · `_downloadArchive` L557 · `_validateExtracted` L574 · `_activateProgram` L589 · `_writeRecord` L647 · `installUpdate` L654 · `_install` L662

- 顶层函数/箭头函数：`parseSemver` L31 · `normalizeVersion` L43 · `compareVersions` L50 · `versionFromBranch` L83 · `cleanBase` L92 · `validRepo` L93 · `readPackageJson` L94 · `readCurrentVersion` L103 · `extractZipBuffer` L117 · `locatePackageRoot` L189 · `syntaxCheckTree` L197 · `isSensitiveRootName` L226 · `isInsideDir` L229 · `sha256File` L233 · `copyFileVerified` L238 · `copyFileBestEffort` L254 · `copySensitiveInfo` L275

## src/watch-search-sources.js

- 顶层函数/箭头函数：`decodeEntities` L113 · `cleanSearchText` L128 · `normalizeMediaUrl` L133 · `normalizePlayUrl` L142 · `parseDurationText` L147 · `listWatchSearchSources` L158 · `getWatchSearchSource` L164 · `parseBilibiliTypeSearch` L178 · `parseBilibiliVideoSearch` L242 · `parseApplePlayUrls` L290 · `parseAppleSearch` L325 · `searchWatchSource` L367 · `extractM3u8FromText` L467 · `extractM3u8FromValue` L480 · `resolveWatchSearchSource` L521

## src/watch-sync-server.js

- **class `WatchSyncServer`** — L285

  `constructor` L316 · `start` L361 · `stop` L402 · `url` L428 · `status` L435 · `_log` L446 · `_clientIp` L453 · `_rateAllow` L462 · `_sweepRateBuckets` L475 · `_sendRateLimited` L482 · `_totalMembers` L486 · `_newRoomId` L494 · `_getRoom` L528 · `_newMember` L532 · `_markDirty` L550 · `_broadcast` L552 · `_broadcastState` L560 · `_broadcastMembers` L565 · `_sendRole` L571 · `_transferHost` L582 · `_clearRoomVideo` L609 · `_removeMember` L627 · `_handle` L648 · `_handleCreate` L735 · `_handleDrrrEnter` L761 · `_handleDrrrPeek` L791 · `_handleJoin` L819 · `_joinRoom` L824 · `_handleLeave` L872 · `_handleHeartbeat` L888 · `_handleChat` L898 · `_handleState` L925 · `_handleStream` L1022 · `_sweep` L1081 · `_saveSnapshot` L1121 · `_loadSnapshot` L1146

- 顶层函数/箭头函数：`safeJsonStringify` L68 · `makeRoomId` L72 · `makeMemberId` L76 · `makeSecret` L80 · `deriveDrrrRoomId` L85 · `normalizeBasePath` L91 · `tokenMatches` L103 · `cleanText` L112 · `cleanName` L120 · `cleanTitle` L124 · `clampPosition` L128 · `clampRate` L134 · `sanitizeVideo` L141 · `decodeURIComponentSafe` L172 · `sanitizePlaylist` L176 · `readBody` L186 · `readJsonBody` L209 · `sendJson` L230 · `sendSseHead` L242 · `sseSend` L253 · `publicMember` L259 · `publicState` L263 · `createWatchSyncServer` L1205 · `parseCli` L1211 · `cliHelp` L1257 · `runCli` L1281

## src/watch.js

- **class `WatchBridge`** — L481

  `constructor` L490 · `_initLockedConfig` L506 · `_log` L526 · `_loadConfig` L530 · `_saveConfig` L561 · `_statePayload` L575 · `handle` L592 · `_handleConnect` L653 · `_proxySync` L683 · `_refererFor` L762 · `_handleProxy` L770 · `_pipeMedia` L789 · `_handleSearch` L843 · `_handleSearchParse` L861 · `_fetchText` L892 · `_fetchJson` L912 · `_expandB23` L937 · `_fetchDanmaku` L954 · `_handleDanmaku` L995 · `_resolveBilibiliPgcEp` L1019 · `_resolveBilibiliPgcPlay` L1045 · `_handleResolve` L1076

- 顶层函数/箭头函数：`makeBuvid3` L73 · `isBilibiliHost` L80 · `safeJson` L95 · `cleanToken` L107 · `readBody` L111 · `readJson` L134 · `parseHttpUrl` L146 · `ipv4Parts` L158 · `isPrivateIPv4` L166 · `normalizeIpString` L183 · `isPrivateIp` L192 · `assertPublicUrl` L206 · `extractBvidFromText` L240 · `normMediaUrl` L246 · `qualityLabel` L253 · `parseBilibiliView` L258 · `pickDashAudio` L280 · `parseByteRange` L291 · `dashMseMeta` L301 · `parseBilibiliPlayUrl` L318 · `decodeXmlText` L423 · `parseBilibiliDanmakuXml` L445

## src/public/app.js

- 顶层函数/箭头函数：`$` L7 · `esc` L8 · `toast` L13 · `apiGet` L21 · `post` L31 · `accountUrl` L45 · `sleep` L50 · `normalizeComposeMode` L118 · `nextComposeMode` L123 · `composeModeFromState` L127 · `renderComposeModeButton` L132 · `allThemes` L177 · `themeById` L180 · `savedThemeId` L185 · `applyTheme` L192 · `syncThemePicker` L200 · `renderThemePicker` L208 · `renderSkinPackHint` L234 · `ensureSkinStylesheets` L245 · `refreshSkins` L267 · `legacyIdbOpen` L309 · `legacyIdbAll` L321 · `legacyIdbDelete` L331 · `arrayBufferToBase64` L341 · `legacyFontBuffer` L350 · `sniffFontExt` L356 · `fetchFontBuffer` L365 · `registerFontFace` L370 · `migrateLegacyFonts` L379 · `loadImportedFonts` L408 · `currentFontSettings` L449 · `applyFontSettings` L461 · `renderFontList` L481 · `bindAppearance` L545 · `avatarShadowFor` L721 · `avatarPaletteOf` L727 · `avatarGradientOf` L735 · `normMode` L748 · `accountById` L752 · `accountLabelOf` L755 · `hexToRgb` L761 · `rgbHex` L766 · `pickHex` L769 · `watermarkColor` L774 · `themeBgHex` L780 · `normalizeBg` L787 · `applyChatBackground` L807 · `applyChatBgForCurrentAccount` L834 · `applyAccounts` L840 · `notifyWatchIconContext` L850 · `loadAccounts` L856 · `markAccountRead` L862 · `finishAccountDrag` L871 · `bindAccountDrag` L902 · `replayAcctPop` L935 · `renderAccounts` L942 · `closeCtxMenu` L1051 · `openCtxMenu` L1055 · `openAccountMenu` L1081 · `toggleAccountSound` L1106 · `openAvatarPaletteModal` L1121 · `openBackgroundModal` L1303 · `setAccountMode` L1405 · `renameAccount` L1413 · `removeAccount` L1423 · `openAddAccountModal` L1436 · `switchAccount` L1475 · `updateDmChip` L1496 · `clearDmTarget` L1508 · `enterDm` L1512 · `insertMention` L1521 · `chatQuoteEnabled` L1541 · `formatQuoteLines` L1550 · `insertQuoteIntoComposer` L1557 · `quoteTalkFromBubble` L1582 · `handleChatQuoteCopy` L1611 · `hideMentionPopup` L1634 · `mentionQueryAtCaret` L1644 · `mentionMembers` L1660 · `positionMentionPopup` L1687 · `paintMentionActive` L1707 · `updateMentionPopup` L1718 · `chooseMention` L1776 · `moveMentionActive` L1792 · `imeNowMs` L1804 · `bindImeGuard` L1807 · `imeEventComposing` L1815 · `imeEnterAction` L1825 · `bindMentionPopup` L1832 · `resetMsgHistory` L1889 · `rememberSelfTalkText` L1894 · `collectOwnMessageHistory` L1899 · `setComposerHistoryValue` L1924 · `composerHistoryUp` L1932 · `composerHistoryDown` L1948 · `canStartComposerHistory` L1965 · `resetTalkViewOnly` L1974 · `resetViewState` L1995 · `connectSoundStream` L2012 · `connectStream` L2031 · `clearRoomLoading` L2141 · `renderRoomSwitchPlaceholder` L2146 · `finishRoomHistoryLoad` L2172 · `loadHistory` L2178 · `refreshState` L2228 · `onState` L2236 · `hostEditingIn` L2336 · `renderTopRoom` L2340 · `renderRoomInfo` L2359 · `beginHostEdit` L2399 · `memberAction` L2470 · `copyText` L2482 · `fallbackCopy` L2490 · `renderHostOptions` L2498 · `renderMembers` L2512 · `isMobileSideLayout` L2623 · `deviceText` L2636 · `deviceIcon` L2642 · `fmtTalkTime` L2647 · `dayKeyOfTs` L2656 · `fmtChatDate` L2664 · `renderDateSep` L2671 · `refreshDateSeparators` L2682 · `colorForUser` L2696 · `readableOn` L2709 · `recolorChatNames` L2717 · `trimUrlTail` L2747 · `isImageUrl` L2766 · `appendChatTextInline` L2782 · `imageViewerApply` L2848 · `imageViewerZoom` L2858 · `imageViewerActual` L2866 · `closeImageViewer` L2875 · `imageViewerKey` L2884 · `openImageViewer` L2894 · `isSysNameBoundary` L3011 · `isRealSysName` L3014 · `resolveSysUserInfo` L3019 · `collectSysActors` L3047 · `ensureSysUserCard` L3073 · `closeSysUserCard` L3102 · `showSysUserCard` L3110 · `toggleSysUserCard` L3157 · `makeSysUserNameEl` L3161 · `appendInteractiveSysText` L3182 · `talkNameOf` L3227 · `talkMentionOf` L3233 · `talkPlaylistName` L3238 · `talkMusicLabel` L3243 · `talkMusicEventText` L3255 · `localizeTalkEventText` L3274 · `finalizeTalkMessage` L3322 · `fromLiveTalk` L3345 · `fromHistoryItem` L3367 · `renderTalkNode` L3392 · `talksAtBottom` L3555 · `scrollTalksToBottom` L3560 · `scrollTalksToLatest` L3568 · `scrollTalksToEarliest` L3577 · `soundFxEnabled` L3600 · `knockSoundMuted` L3605 · `accountSoundEnabled` L3610 · `officialLoudness` L3620 · `sfxAudio` L3627 · `playSfx` L3640 · `preloadSfx` L3654 · `soundDedupeHit` L3666 · `isDuplicateNotificationSound` L3679 · `playTalkSound` L3713 · `applyTalkStatusToEl` L3752 · `onTalkStatus` L3783 · `addLiveTalk` L3793 · `onTalkEvent` L3817 · `isNarrowChatBar` L3821 · `bindMobileKeyboardViewport` L3828 · `syncMobileRailUi` L3894 · `markMobileAccountEntered` L3927 · `toggleMobileRailPinned` L3934 · `closeMobileRailOverlay` L3945 · `updateHistoryMeta` L3951 · `updateChatNewBtn` L3963 · `setUnreadNew` L3977 · `updateLoadOlderBtn` L3983 · `onLoadOlderClick` L4010 · `loadOlderTalks` L4015 · `nowHms` L4053 · `setTraysOpen` L4056 · `initTrays` L4071 · `setSideOpen` L4081 · `initSideDrawer` L4106 · `logLineSeverity` L4126 · `logErrorSignature` L4136 · `rebuildLogErrorGroups` L4143 · `renderLogErrors` L4160 · `updateTraysErrorBadges` L4231 · `setLogTab` L4248 · `resetLogState` L4259 · `updateTraysSummary` L4270 · `appendLogLine` L4285 · `firstImageUrlInText` L4315 · `updateComposerPlaceholder` L4332 · `autoGrowComposer` L4337 · `resetComposerAfterSubmit` L4354 · `showCommandFeedback` L4374 · `pumpSendQueue` L4396 · `sendChat` L4425 · `imageHostApiHint` L4480 · `imageHostGet` L4486 · `imageHostPost` L4490 · `imageHostUsable` L4494 · `refreshImageHostStatus` L4505 · `updateImageHostUI` L4517 · `fileToDataUrl` L4530 · `shortUrl` L4539 · `fillImageUrl` L4545 · `imageQueueBubble` L4559 · `renderImageQueue` L4572 · `uploadImageFile` L4592 · `imageUrlFromClipboardHtml` L4654 · `imageUrlFromUriList` L4671 · `imageFilesFromDataTransfer` L4685 · `handleImageFiles` L4704 · `imageHostPending` L4715 · `chooseImageFile` L4719 · `bindImageHost` L4724 · `updateMediaButton` L4795 · `bindMediaBar` L4800 · `watchMusicSuppressed` L4875 · `npRoomLockWrite` L4881 · `npRoomLockGet` L4887 · `npRoomLockSet` L4906 · `npViewedRoomId` L4929 · `npViewedRoomName` L4937 · `npRoomObservationEntries` L4947 · `npLockedTargetState` L4987 · `npLockedObservation` L5026 · `npLockedActiveInfo` L5030 · `npLockedSongStillWanted` L5033 · `npAdoptLockedSong` L5040 · `npLockedStatusText` L5046 · `npLockPopoverFill` L5063 · `npLockPopoverPosition` L5070 · `npShowLockPopover` L5090 · `npHideLockPopover` L5101 · `npScheduleLockPopover` L5110 · `npRenderRoomLockButton` L5121 · `npMusicBoxText` L5163 · `onRoomNpEvent` L5198 · `npChoiceKey` L5238 · `npSongChoiceMap` L5241 · `npSongChoiceGet` L5257 · `npSongChoiceSet` L5262 · `npRememberEndedKey` L5273 · `npProbeDuration` L5280 · `npIsAlive` L5337 · `npViewedAliveForUi` L5359 · `npConsentSet` L5376 · `npSetConsent` L5385 · `npHasConsent` L5391 · `npAccountLabel` L5394 · `npActiveInfo` L5400 · `roomSyncedNpInfo` L5402 · `viewedNpInfo` L5422 · `artistText` L5423 · `songLabel` L5428 · `npInfo` L5434 · `npSameTrack` L5453 · `currentNp` L5463 · `npRawPosition` L5468 · `npPosition` L5474 · `npTimeExpired` L5481 · `npEnded` L5485 · `npFmt` L5505 · `loadNpAudio` L5509 · `updateNpTime` L5527 · `syncListenEnabled` L5534 · `setNpPlayButton` L5541 · `syncNpPlay` L5550 · `npAutoplayIfAlive` L5589 · `setNpRoomNowUi` L5609 · `npPlayViewedNow` L5638 · `npAdoptCurrentSong` L5657 · `npApplyLockedPlayback` L5679 · `npRenderLockedBar` L5715 · `npRequestUnlockAndPlayViewed` L5784 · `npToggleCurrentRoomLock` L5828 · `npOnRoomLockButtonClick` L5855 · `npUnlockCurrentRoomFromPopover` L5862 · `npSwitchToViewedSong` L5867 · `npSetIdleUi` L5898 · `updateNpBar` L5920 · `npTick` L6154 · `clampNpVolume` L6173 · `npSavedVolume` L6178 · `applyNpVolume` L6185 · `bindNpBar` L6197 · `uiDialogClose` L6339 · `uiDialogOpen` L6360 · `uiConfirm` L6408 · `uiPrompt` L6411 · `bindUiDialog` L6414 · `runModalCleanup` L6453 · `closeModal` L6458 · `openFormModal` L6466 · `openTextModal` L6482 · `optionsHtml` L6508 · `chkHtml` L6518 · `cfgModuleHead` L6523 · `cfgModule` L6530 · `featBar` L6534 · `whitelistToLines` L6543 · `combinedWhitelistToLines` L6552 · `parseWhitelistLines` L6555 · `parseCombinedWhitelist` L6572 · `buildAiBehaviorBars` L6586 · `buildFeatureBars` L6607 · `buildListSection` L6617 · `splitListText` L6632 · `aiTypeOptions` L6636 · `aiAddrPlaceholder` L6646 · `buildAiCardHtml` L6654 · `renderAiCards` L6688 · `collectAiCards` L6696 · `bindAiEditor` L6746 · `bindAiTabs` L6782 · `validateAiListForSave` L6796 · `readRulesPayload` L6814 · `readAiBehaviorPayload` L6854 · `collectAiPresetFromForm` L6890 · `renderAiPresetList` L6905 · `loadAiPresetsIntoDrawer` L6927 · `bindAiPresets` L6934 · `buildScheduleFields` L6986 · `readScheduleFieldsPayload` L7001 · `buildScheduleSection` L7020 · `buildBotCommandsFields` L7026 · `readCommandAliasesPayload` L7100 · `readCommandRepliesPayload` L7117 · `readCommandFailureRepliesPayload` L7135 · `readCommandWhitelistPayload` L7152 · `buildCommandWhitelistSection` L7166 · `buildCustomEventRuleHtml` L7179 · `buildCustomEventsFields` L7229 · `customEventRowField` L7249 · `syncCustomEventRuleSummary` L7254 · `syncCustomEventRuleRow` L7277 · `renderCustomEventRules` L7299 · `collectCustomEventRuleObjectsFromDom` L7316 · `collectCustomEventsFromForm` L7341 · `newCustomEventRule` L7355 · `bindCustomEvents` L7375 · `collectBotPresetFromForm` L7431 · `renderBotPresetList` L7454 · `loadBotPresetsIntoDrawer` L7485 · `bindBotPresets` L7492 · `buildBotPresetSection` L7545 · `buildBotConfigSection` L7560 · `buildRulesSection` L7592 · `updateUiEls` L7633 · `formatUpdateBranches` L7641 · `renderUpdateUi` L7648 · `loadUpdateStatusIntoDrawer` L7691 · `onCheckUpdateClick` L7702 · `stopUpdatePolling` L7727 · `startUpdatePolling` L7731 · `waitForUpdateRestart` L7742 · `onInstallUpdateClick` L7775 · `bindUpdateControls` L7823 · `buildConfigHtml` L7833 · `buildImageHostSection` L7946 · `bindConfigImageHost` L8006 · `collectImageHostPayload` L8040 · `renderNickCapsules` L8092 · `addNicknames` L8109 · `bindNickCapsules` L8116 · `loadBanlistIntoDrawer` L8133 · `openConfig` L8147 · `readBotSectionPayload` L8310 · `resetBotAutoSave` L8330 · `renderBotAutoSaveStatus` L8349 · `scheduleBotAutoSave` L8382 · `flushBotAutoSave` L8399 · `bindBotAutoSave` L8460 · `flushPendingBotAutoSaves` L8494 · `syncBotSectionAfterSave` L8506 · `saveFeatureToggle` L8595 · `saveConfigModule` L8610 · `renderMusicDrawerFromState` L8722 · `musicLibNormText` L8756 · `musicKeyOf` L8759 · `isMusicFav` L8765 · `appendLibrarySongRow` L8770 · `renderMusicLibrary` L8806 · `switchMusicTab` L8823 · `toggleMusicFavorite` L8828 · `openMusicDrawer` L8842 · `musicSearch` L8848 · `renderMusicSongs` L8858 · `playSong` L8916 · `loungeDetailOn` L8933 · `loungeSortMode` L8937 · `nextLoungeSortMode` L8943 · `updateLoungeSortButton` L8948 · `loungeLangFilter` L8964 · `saveLoungeLangFilter` L8970 · `loungeLanguageName` L8975 · `loungeLanguageOptions` L8981 · `filterLoungeRooms` L8989 · `sortedLoungeRooms` L8995 · `updateLoungeLangButton` L9021 · `renderLoungeLangMenu` L9029 · `afterLoungeLangChange` L9073 · `toggleLoungeLangMenu` L9078 · `loungeTypeSymbols` L9085 · `formatRoomAge` L9093 · `renderLoungeRooms` L9108 · `openLoungeModal` L9237 · `loadLounge` L9250 · `openCreateRoomModal` L9264 · `aiAction` L9314 · `cycleComposeMode` L9322 · `showView` L9348 · `saveHostSettings` L9356 · `roomPresetRoomKey` L9423 · `roomPresetHostState` L9427 · `roomPresetTimeText` L9434 · `roomPresetPreview` L9441 · `roomPresetCurrentHtml` L9446 · `buildRoomPresetModalHtml` L9456 · `fillRoomPresetForm` L9477 · `updateRoomPresetCount` L9484 · `roomPresetMatchSig` L9492 · `setRoomPresetStatus` L9496 · `updateRoomPresetControls` L9503 · `setRoomPresetBusy` L9510 · `renderRoomPresetList` L9518 · `loadRoomPresets` L9568 · `bindRoomPresetModal` L9587 · `openRoomPresetsModal` L9630 · `syncRoomPresetUi` L9658 · `readRoomPresetForm` L9673 · `roomPresetConfirm` L9686 · `editRoomPresetInForm` L9695 · `saveRoomPresetFromModal` L9706 · `applyRoomPresetFromModal` L9747 · `deleteRoomPresetFromModal` L9813 · `init` L9841

## src/public/temp-log-viewer.js

- 顶层函数/箭头函数：`pad2` L48 · `dayKeyFromTs` L49 · `normalizeDayKey` L56 · `fmtDayKeyCN` L60 · `entryDayKey` L64 · `parseFallbackTs` L69 · `musicLabel` L77 · `normalizeEntry` L90 · `deriveRoomName` L163 · `parseTextLog` L174 · `parseLogData` L220 · `parseLogText` L256 · `deviceText` L260 · `deviceIcon` L265 · `readableOn` L270 · `hashColor` L277 · `colorOf` L284 · `fmtTime` L289 · `isNarrow` L299 · `stripExt` L302 · `tcKey` L307 · `normalizeSearchFilters` L308 · `hasActiveSearch` L318 · `entryMatchesFilters` L322 · `filterEntries` L344 · `readSavedSelection` L350 · `writeSavedSelection` L360 · `rememberedOptionIndex` L370 · `pickInitialRoomIndex` L387 · `cssText` L410 · `injectStyle` L617 · `injectButton` L626 · `ensureDom` L642 · `bindEntryLongPress` L799 · `bindGlobal` L831 · `scrollViewerToLatest` L879 · `scrollViewerToEarliest` L894 · `onLoadOlderClick` L904 · `updateChatBar` L908 · `setRoomTitle` L959 · `clearMemory` L970 · `open` L991 · `close` L1024 · `readFileText` L1037 · `onFileChosen` L1049 · `viewerFetchJson` L1070 · `currentPanelAccountId` L1081 · `currentPanelRoomId` L1084 · `viewerToast` L1093 · `escLogHtml` L1097 · `currentSavedSource` L1102 · `exportRoomLabel` L1107 · `isExportMenuOpen` L1111 · `isExportPickerOpen` L1114 · `closeExportMenu` L1117 · `syncExportMenuState` L1122 · `toggleExportMenu` L1140 · `triggerExportDownload` L1149 · `exportCurrentRoom` L1158 · `closeExportPicker` L1168 · `openExportPicker` L1173 · `roomOptionLabel` L1231 · `fillRoomSelect` L1235 · `syncDialogLoadButton` L1264 · `syncRoomSelectors` L1271 · `refreshRoomCatalog` L1278 · `loadRoomOption` L1348 · `onDialogLoadRoom` L1376 · `onRoomSwitchChosen` L1381 · `readSearchInputs` L1389 · `resetSearchInputs` L1398 · `scheduleSearchApply` L1406 · `clearSearchFilters` L1411 · `applySearch` L1415 · `jumpToEntryInTimeline` L1444 · `showEntries` L1480 · `renderDateSepNode` L1521 · `refreshDateSeparators` L1533 · `buildChunk` L1547 · `renderInitial` L1560 · `loadOlder` L1587 · `renderEntry` L1608 · `initModule` L1732

## src/public/watch-mse.js

- 顶层函数/箭头函数：`abortError` L21 · `toUint8` L27 · `fourcc` L38 · `parseSidx` L47 · `mimeWithCodecs` L128 · `resolveTypes` L136 · `canPlay` L151 · `cleanUrls` L155 · `waitIdle` L165 · `appendBuffer` L177 · `removeBuffer` L189 · `DashMsePlayer` L201
- **`DashMsePlayer.prototype` 方法**：`_abortTrack` L231 · `_openMediaSource` L238 · `_fetchRange` L271 · `_prepareTrack` L307 · `_makeTrack` L325 · `_appendTrack` L339 · `_evictForQuota` L355 · `_evictOld` L364 · `_findSegmentIndex` L385 · `_isSegmentBuffered` L396 · `_resetTracks` L407 · `_scheduleSeekReset` L424 · `_failTrack` L436 · `_maybeEndStream` L448 · `_pumpTrack` L472 · `_tick` L509 · `start` L518 · `destroy` L558

## src/public/watch-together.js

- 顶层函数/箭头函数：`el` L190 · `loadQualityPrefs` L193 · `saveQualityPrefs` L208 · `loadDanmakuPrefs` L220 · `saveDanmakuPrefs` L234 · `loadAutoSyncPref` L241 · `saveAutoSyncPref` L249 · `syncWatchMusicHold` L257 · `wtNotify` L266 · `escHtml` L275 · `fmtTime` L280 · `fmtClock` L290 · `wtGet` L299 · `wtPost` L310 · `wtConfirm` L325 · `proxyUrl` L331 · `modalTemplate` L339 · `ensureModal` L509 · `setFloatPos` L533 · `restoreFloatPos` L549 · `activeVideoAspect` L559 · `syncVideoAspect` L565 · `resetVideoAspect` L583 · `floatMaxWidth` L589 · `floatMaxHeight` L606 · `setFloatWidth` L616 · `setFloatSize` L630 · `restoreFloatSize` L634 · `bindFloatResize` L644 · `bindFloatDrag` L691 · `bindStageDrag` L777 · `loadWatchUiPrefs` L830 · `saveSidePrefs` L853 · `clampSidePos` L863 · `applyDetachedSideGeometry` L875 · `applyPickBoxPlacement` L925 · `applySidebarUi` L952 · `setSideOpen` L989 · `toggleDetached` L1007 · `bindTitleDblClick` L1050 · `bindSideResize` L1069 · `applyPlaylistOpenUi` L1156 · `setPlaylistOpen` L1169 · `applyFavOpenUi` L1175 · `setFavOpen` L1188 · `setPickOpen` L1196 · `wtLoadState` L1212 · `updateToggleUi` L1235 · `updateConfigUi` L1245 · `updateTokenUi` L1253 · `setConnState` L1267 · `wtSaveConfig` L1275 · `wtCheckHealth` L1303 · `hashWantsOpen` L1323 · `setHashOpen` L1326 · `clearHashOpen` L1332 · `readSessionMap` L1339 · `sessionGet` L1347 · `sessionKeyOf` L1354 · `saveSession` L1355 · `readDrrrContext` L1378 · `readDrrrObservations` L1429 · `watchLockRead` L1470 · `watchLockSet` L1491 · `lockHasLocalObserver` L1509 · `lockObserverInfo` L1518 · `bindingKeyOf` L1527 · `setNoRoom` L1531 · `updateLockUi` L1539 · `wtSwitchLockToRoom` L1580 · `wtPromptSwitchToViewedRoom` L1597 · `setBindingHint` L1629 · `startContextPoll` L1637 · `stopContextPoll` L1643 · `updateWatchIcon` L1655 · `wtPeekIconStatus` L1672 · `startWatchIconPoll` L1713 · `refreshWatchIcon` L1722 · `enterDrrrBinding` L1731 · `wtSyncDrrrBinding` L1786 · `wtLeaveRoom` L1908 · `enterRoom` L1948 · `closeStream` L1994 · `cancelWatchReconnect` L2002 · `scheduleWatchReconnect` L2010 · `reconnectWatchSession` L2022 · `nudgeWatchReconnect` L2044 · `handleWatchStreamError` L2052 · `openStream` L2085 · `parseJson` L2165 · `syncHostFromMembers` L2171 · `canControl` L2182 · `updatePolicyUi` L2188 · `updateBadges` L2206 · `renderMembersPanel` L2225 · `refreshMemberBusyUi` L2319 · `wtTransferWatchHost` L2331 · `updateRoomUi` L2356 · `updateControlsEnabled` L2399 · `searchAddTargetVideo` L2423 · `updateSearchAddButton` L2436 · `addCurrentSearchToPlaylist` L2451 · `updateSyncUi` L2475 · `updateDriftHint` L2500 · `updatePlayButtonLabel` L2579 · `wtRefreshWatchIdentity` L2594 · `submitState` L2605 · `mediaSourceKey` L2634 · `qualityPrefKey` L2640 · `biliCanonicalUrl` L2644 · `playlistTitleText` L2660 · `playlistUrlText` L2676 · `roomPlaylist` L2683 · `roomAutoNext` L2688 · `playlistKeysSig` L2693 · `samePlaylistVideo` L2701 · `nextPlaylistItem` L2716 · `parseSourceInput` L2728 · `finishPlaylistDrag` L2774 · `renderPlaylist` L2792 · `submitPlaylistChange` L2992 · `addInputToPlaylist` L3035 · `playPlaylistItem` L3074 · `removePlaylistItem` L3081 · `cleanFavoriteTitle` L3091 · `normalizeFavoriteDuration` L3099 · `favoriteBiliPage` L3105 · `normalizeFavoriteEntry` L3118 · `normalizeFavoritesList` L3158 · `loadFavorites` L3183 · `saveFavorites` L3197 · `isFavoriteVideo` L3201 · `favoriteToVideo` L3211 · `invalidateFavoriteUi` L3230 · `removeFavoriteAt` L3237 · `addFavorite` L3245 · `collectCurrentFavorite` L3277 · `addLinkFavorite` L3283 · `playFavoriteItem` L3299 · `addFavoriteToPlaylist` L3309 · `updateFavLinkBusyUi` L3329 · `favoritesSignature` L3338 · `renderFavorites` L3361 · `ensurePreloadHost` L3469 · `destroyPreloadSlot` L3482 · `destroyAllPreloads` L3504 · `setPreloadStatus` L3510 · `loadPreloadNative` L3518 · `preloadFallbackNative` L3577 · `createPreloadSlot` L3589 · `startPreloadSlot` L3625 · `localPlaybackRemaining` L3734 · `isLocalNearEndForPreload` L3744 · `isLocalInEndingSegment` L3755 · `computeNeededPreloads` L3767 · `updatePreloadsInner` L3792 · `refreshPreloads` L3811 · `clearPendingNextTimer` L3815 · `clearPendingNext` L3822 · `applyPendingNextNow` L3828 · `armPendingNextFallback` L3835 · `resetPlaylistUiState` L3844 · `setAutoSync` L3856 · `forceSyncToHost` L3881 · `wtApplyState` L3893 · `stopMedia` L4034 · `setOverlay` L4057 · `setSourceHint` L4064 · `setStage` L4068 · `isHlsUrl` L4074 · `renderQualitySelect` L4076 · `rememberBiliPages` L4105 · `renderPartSelect` L4126 · `updateDanmakuStatusUi` L4166 · `normalizeDanmakuItems` L4180 · `clearDanmakuCanvas` L4197 · `syncDanmakuForVideo` L4208 · `danmakuFont` L4271 · `syncDanmakuCanvasSize` L4275 · `ensureDanmakuLayout` L4293 · `lowerBoundDanmaku` L4336 · `drawDanmaku` L4346 · `danmakuFrame` L4405 · `startDanmakuLoop` L4411 · `stopDanmakuLoop` L4416 · `resolveBilibili` L4423 · `proxyBiliUrls` L4436 · `clearMseFailures` L4447 · `handleMseRuntimeError` L4457 · `syncEndedLatchAfterLoad` L4469 · `loadVideoFromState` L4478 · `applyVolume` L4653 · `serverNow` L4662 · `expectedPosition` L4664 · `seekBoth` L4672 · `tryPlay` L4681 · `stopVideoFrameKeepAlive` L4693 · `drawVideoFrameKeepAlive` L4705 · `syncVideoFrameKeepAlive` L4724 · `syncPlayer` L4734 · `userGesture` L4833 · `onMediaPlaying` L4844 · `handleLocalEnded` L4858 · `checkEndStall` L4909 · `updateTimeUi` L4943 · `startSyncTimer` L4959 · `stopSyncTimer` L4971 · `stopSyncTimers` L4974 · `startPingTimer` L4978 · `measureOffset` L4986 · `searchSourceFallback` L5035 · `loadSearchSources` L5039 · `applySearchPageUi` L5059 · `setSearchPanelOpen` L5077 · `ensureSearchSourceState` L5094 · `renderSearchSources` L5101 · `makeSearchHint` L5154 · `renderSearchSourceBody` L5161 · `buildSearchCard` L5203 · `renderSearchDetail` L5257 · `runWatchSearch` L5327 · `ensureWatchRoomForSearchPlay` L5405 · `playSearchItem` L5422 · `loadSourceFromInput` L5475 · `reloadBilibili` L5501 · `applyScrubPreview` L5511 · `scheduleScrubPreview` L5520 · `cancelScrubPreview` L5529 · `leaveAutoSyncForLocalAction` L5537 · `toggleLocalPlayback` L5544 · `bindUi` L5574 · `onMediaError` L5949 · `currentLocalTime` L5979 · `openModal` L5986 · `closeModal` L6030 · `init` L6052

## src/public/avatar-palettes.js

- 顶层函数/箭头函数：`isAvatarPaletteId` L122 · `resolveAvatarPalette` L126 · `avatarPaletteGradient` L131 · `palettesByHue` L135

## src/public/bot-commands.js

- 顶层函数/箭头函数：`hasOwn` L71 · `asciiLower` L76 · `normalizeAliasText` L81 · `aliasKey` L86 · `splitAliasInput` L91 · `isNativeConflict` L102 · `aliasFormatError` L115 · `validateCommandAliases` L130 · `sanitizeCommandAliases` L180 · `getCustomAliases` L211 · `legacyMasterCandidates` L231 · `legacyMusicCandidates` L272 · `matchCustomAlias` L303 · `matchCommand` L339 · `getCommand` L372 · `commandsByGroup` L376 · `isReplyable` L382 · `defaultCommandReplies` L387 · `validateCommandReplies` L397 · `sanitizeCommandReplies` L424 · `renderCommandReply` L442 · `defaultCommandFailureReplies` L461 · `isFailureReplyable` L468 · `validateCommandFailureReplies` L473 · `sanitizeCommandFailureReplies` L503 · `defaultCommandWhitelist` L522 · `normalizeCommandWhitelistEntry` L527 · `validateCommandWhitelist` L539 · `sanitizeCommandWhitelist` L577 · `isCommandAllowed` L596

## src/public/bot-events.js

- 顶层函数/箭头函数：`hasOwn` L66 · `isPlainObject` L70 · `charLen` L75 · `clampChars` L79 · `defaultCustomEvents` L85 · `isUnsafeRegexPattern` L97 · `validateCustomEvents` L217 · `sanitizeCustomEvents` L343 · `eventKeyForTalk` L368 · `matchesCustomEventRule` L390 · `renderEventTemplate` L430 · `getEvent` L441 · `getAction` L445

## HTTP 路由（src/server.js）

| 行 | 条件/路由 |
|---:|---|
| 530 | `req.method === 'GET' && p === '/api/skins'` |
| 542 | `p.startsWith('/api/watch') && await this.watch.handle(req, res, url)) return;` |
| 545 | `req.method === 'GET' && p === '/api/sound-stream'` |
| 557 | `req.method === 'GET' && p === '/api/stream'` |
| 575 | `p.startsWith('/api/imagehost')` |
| 576 | `req.method === 'GET' && p === '/api/imagehost/status'` |
| 581 | `req.method === 'POST' && p === '/api/imagehost/upload'` |
| 590 | `req.method === 'POST' && p === '/api/imagehost/test'` |
| 599 | `p === '/api/fonts/file'` |
| 615 | `p === '/api/fonts'` |
| 675 | `req.method === 'POST' && p === '/api/client/config'` |
| 691 | `req.method === 'GET' && p === '/api/lanshare'` |
| 694 | `req.method === 'POST' && p === '/api/lanshare'` |
| 705 | `req.method === 'GET' && p === '/api/update/status'` |
| 708 | `req.method === 'POST' && p === '/api/update/check'` |
| 716 | `req.method === 'POST' && p === '/api/update/install'` |
| 751 | `req.method === 'GET' && p === '/api/accounts'` |
| 754 | `req.method === 'POST' && p === '/api/accounts'` |
| 813 | `req.method === 'GET' && p === '/api/state'` |
| 820 | `req.method === 'GET' && p === '/api/history/rooms'` |
| 825 | `req.method === 'GET' && p === '/api/history/log'` |
| 832 | `req.method === 'GET' && p === '/api/history'` |
| 844 | `req.method === 'POST' && p === '/api/send'` |
| 913 | `p === '/api/ai/presets'` |
| 972 | `p === '/api/bot/presets'` |
| 1031 | `req.method === 'POST' && p === '/api/ai'` |
| 1114 | `req.method === 'POST' && p === '/api/mod'` |
| 1137 | `req.method === 'GET' && p === '/api/lounge'` |
| 1205 | `req.method === 'POST' && p === '/api/room'` |
| 1250 | `p === '/api/room/presets'` |
| 1315 | `req.method === 'GET' && p === '/api/banlist'` |
| 1321 | `req.method === 'POST' && p === '/api/banlist'` |
| 1343 | `req.method === 'GET' && p === '/api/music/search'` |
| 1355 | `req.method === 'POST' && p === '/api/music/play'` |
| 1371 | `req.method === 'POST' && p === '/api/music/fav'` |
| 1381 | `req.method === 'POST' && p === '/api/music/fm'` |
| 1396 | `req.method === 'POST' && p === '/api/music/config'` |
| 1416 | `req.method === 'GET' && p === '/api/export'` |
| 1434 | `req.method === 'POST' && p === '/api/view'` |

## 前端关键键与常量（src/public/app.js）

- localStorage 键：`CURRENT_ACCOUNT_KEY` = `drrr-ai-current-account`；`THEME_KEY` = `drrr-panel-theme`；`FONT_KEY` = `drrr-panel-font`；`TRAYS_KEY` = `drrr-trays-open`；`SIDE_KEY` = `drrr-side-open`；`LOUNGE_DETAIL_KEY` = `drrr-lounge-detail`；`LOUNGE_SORT_KEY` = `drrr-lounge-sort`；`LOUNGE_LANG_KEY` = `drrr-lounge-lang`；`NP_VOL_KEY` = `drrr-np-volume`；`NP_CONSENT_KEY` = `drrr-np-consent`；`NP_SWITCH_PREF_KEY` = `drrr-np-switch-pref`；`NP_SONG_CHOICES_KEY` = `drrr-np-song-choices`；`NP_ROOM_LOCK_KEY` = `drrr-np-room-lock`
- 全局状态 `S` 字段：`accounts`、`accountId`、`state`、`seenTalkKeys`、`oldestTs`、`olderCursor`、`hasMore`、`loadingOlder`、`es`、`historyReady`、`pendingTalks`、`roomLoading`、`showRoomSwitchHistory`、`roomLoadSeq`、`talkStatuses`、`fontFaces`、`fonts`、`skins`、`skinErrors`、`skinsLoaded`、`skinsLoading`、`nicknames`、`banlistDirty`、`hostEditing`、`hostSaving`、`musicSongs`、`fmEnabled`、`fmRoamEnabled`、`loungeRooms`、`dmTarget`、`composeSaving`、`avClickTimer`、`histSeq`、`dragAcctId`、`acctDragMoved`、`acctDragAt`、`acctLongPressAt`、`acctPendingRender`、`unreadNew`、`stickBottom`、`railFirstEntry`、`railPinned`、`railOverlay`、`selectedMember`
