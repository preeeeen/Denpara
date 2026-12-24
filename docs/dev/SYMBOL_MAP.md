# Denpara 符号索引（自动生成）

> 由 `tools/refresh-symbol-map.js` 扫描当前源码生成，**不要手改**；修改代码后重新运行工具即可。
> 行号只用于快速定位；文件变化后优先按符号名搜索。项目内命令：`node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md`。

## 文件概览

| 文件 | 行数 | 职责 |
|---|---:|---|
| `index.js` | 66 | 启动入口：加载配置 → AccountManager → PanelServer → startAll |
| `watchdog.js` | 217 | 守护进程：健康检查/崩溃重启/回房/单实例锁 |
| `src/accounts.js` | 3312 | AccountRuntime（账号运行时）+ AccountManager（多账号管理） |
| `src/ai.js` | 2199 | AIBrain：消息处理 / AI 对话 / 发送 / 记忆日结 / 指令 / 定时播报 |
| `src/banlist.js` | 343 | BanList 黑名单 + BanEnforcer 安保 |
| `src/colors.js` | 297 | 名字颜色映射与持久化 |
| `src/config.js` | 414 | 配置默认值 / deepMerge / 账号规范化 |
| `src/conn.js` | 407 | Socket.IO 实时连接封装（new-talk/rewind/控制事件） |
| `src/drrr.js` | 1299 | DRRR HTTP 客户端：登录/进房/大厅/发言/管理/房间设置/会话 |
| `src/hanconv.js` | 65 | 简繁转换 |
| `src/lanshare.js` | 1072 | 局域网分享网关：独立内网端口 / 可选密码与会话 / 白名单反向代理与脱敏 |
| `src/music-library.js` | 176 | 收藏/历史音乐库条目规范化/迁移/去重纯函数（歌名+歌手身份、可选 ID 提示与 lastUrl 缓存） |
| `src/music.js` | 2829 | MusicManager：搜索/点歌/直链兜底/FM/专辑/播放确认 |
| `src/personal.js` | 27 | 个人化后端默认值（不要写死私人值） |
| `src/pow.js` | 267 | PoW 求解器与队列 |
| `src/presence.js` | 56 | PresenceDeduper 成员在场去重辅助 |
| `src/providers.js` | 281 | 多 AI Provider 适配（openai/anthropic/gemini/webhook/custom） |
| `src/server.js` | 1848 | PanelServer：HTTP 静态资源/API/SSE/配置保存/更新路由 |
| `src/store.js` | 90 | JSON 原子持久化 / 路径 / debouncedSaver |
| `src/talk.js` | 488 | talk 规范化 / 系统文案本地化 / 原生命令解析 / URL/mention 工具 |
| `src/updater.js` | 747 | 在线更新：GitHub 分支版本检查 / ZIP 解压 / 敏感信息复制 / 程序替换 |
| `src/watch-sync-server.js` | 1290 | 一起看视频独立同步服务：房间元数据/成员/SSE/聊天/时间接口与 DRRR 房间自动绑定（零依赖 CLI） |
| `src/watch.js` | 970 | 一起看视频本地桥接：data/watch.json 配置/同步服务转发/本机媒体代理/B 站解析 |
| `src/public/app.js` | 8796 | 面板前端纯 JS：状态/SSE/渲染/配置/音乐/更新 |
| `src/public/temp-log-viewer.js` | 1401 | 临时聊天记录查看器（独立模块） |
| `src/public/watch-mse.js` | 573 | 一起看 B 站 DASH→MSE 轻量播放层（sidx 索引/单 video 双 SourceBuffer 分片加载/seek 与缓存回收） |
| `src/public/watch-together.js` | 3307 | 一起看视频前端独立模块（可拖动悬浮媒体框/正方形点播小框/跟随当前 DRRR 房间自动绑定/媒体同步） |
| `src/public/avatar-palettes.js` | 143 | 头像配色预设 |
| `src/public/bot-commands.js` | 652 | Bot 指令触发词共享定义/解析/校验（UMD） |
| `src/public/bot-events.js` | 468 | Bot 自定义事件共享定义/校验/匹配/模板（UMD） |

## index.js

- 顶层函数/箭头函数：`consoleLine` L11 · `main` L16

## watchdog.js

- 顶层函数/箭头函数：`sleep` L27 · `log` L29 · `archiveLog` L36 · `rememberRoom` L50 · `recallRoom` L62 · `getState` L69 · `panelAlive` L78 · `joinRoom` L87 · `hasExited` L99 · `startClient` L103 · `mainLoop` L121

## src/accounts.js

- **class `AccountRuntime`** — L291

  `constructor` L299 · `_loadRoomLogs` L502 · `_saveChatIndexNow` L553 · `_scheduleSaveChatIndex` L563 · `_onChatLogPushed` L572 · `_isOptimisticEchoDuplicate` L595 · `_roomBucketKey` L622 · `_ensureRoomBucket` L628 · `_activateRoomBucket` L663 · `_pushRoomSwitchLog` L690 · `_beginRoomHistoryGate` L707 · `_appendSelfJoinLog` L741 · `_finalizeRoomHistory` L770 · `_historyGateActive` L788 · `_bufferLiveTalk` L793 · `_bumpUnread` L804 · `listHistoryRooms` L818 · `_logLine` L837 · `emit` L844 · `pushState` L849 · `_applyRoomMetaPatchToRoom` L854 · `_applyRoomMetaPatch` L891 · `_roomMetaPatchFromTalk` L905 · `exactRoomId` L941 · `colorRoomId` L950 · `roomKey` L956 · `_annotateTalk` L960 · `pushSelfMusicShare` L972 · `_recordMusicPlay` L1029 · `_recordNpHistory` L1060 · `addMusicFavorite` L1065 · `removeMusicFavorite` L1081 · `replayMusic` L1098 · `hydrateLibraryArtists` L1154 · `toTalk` L1190 · `setMode` L1202 · `_goFull` L1247 · `_goOffline` L1258 · `_newestTalkTime` L1278 · `requestNpRefreshSoon` L1291 · `_wakeLoop` L1304 · `_sleep` L1309 · `start` L1327 · `stop` L1347 · `destroy` L1358 · `requestRelogin` L1360 · `findRoomIdByName` L1373 · `_afterEnterRoom` L1380 · `joinConfiguredRoom` L1403 · `_joinRoomShared` L1430 · `manualJoin` L1454 · `manualLeave` L1487 · `nativeLeave` L1512 · `rememberTalkId` L1524 · `_rememberUser` L1535 · `_findKnownUser` L1558 · `_mergeKnownUser` L1568 · `_enrichTalkUsers` L1586 · `_acceptOwnNativeEcho` L1612 · `_pushLocalSelfNotice` L1630 · `_presenceFamily` L1653 · `_presenceSubject` L1661 · `_markPresence` L1673 · `_presenceStateMap` L1679 · `_presenceSubjectKeys` L1691 · `_getPresenceState` L1700 · `_setPresenceState` L1710 · `_reconcilePresenceStates` L1718 · `_syncRoomUsersFromPresence` L1741 · `diffUsers` L1774 · `processTalk` L1788 · `_enrichMusicTalk` L1912 · `_loadRoomHistory` L1945 · `handleSocketTalk` L2017 · `handleSocketRewind` L2056 · `handleSocketControl` L2069 · `ensureSocket` L2122 · `pollOnce` L2140 · `_loginShared` L2317 · `_ensureLoggedIn` L2341 · `_ensureInRoom` L2363 · `_isActive` L2418 · `_onlineStep` L2420 · `_handleLoopError` L2439 · `_runLoop` L2473 · `_mapLogEntry` L2489 · `formatLogEntry` L2521 · `_resolveHistoryBucket` L2524 · `recentHistory` L2540 · `getHistory` L2547 · `exportText` L2578 · `exportRich` L2615 · `snapshot` L2683

- **class `AccountManager`** — L2862

  `constructor` L2866 · `accountDataDir` L2880 · `load` L2883 · `_normalizeRoot` L2904 · `_migrateLegacy` L2922 · `saveConfig` L2950 · `setPanel` L2959 · `broadcast` L2961 · `pushState` L2965 · `accountsChanged` L2970 · `applyRoomMetaChange` L2981 · `listAccounts` L2999 · `reorderAccounts` L3030 · `markRead` L3046 · `setBackground` L3056 · `setAvatarPalette` L3067 · `setAccountSoundEffects` L3080 · `requestRoomNpRefresh` L3094 · `publishRoomNp` L3115 · `syncRoomNp` L3150 · `rememberMusicShare` L3184 · `findMusicShare` L3204 · `getRuntime` L3224 · `getAccountConfig` L3226 · `initRuntimes` L3229 · `_createRuntime` L3233 · `startAll` L3244 · `addAccount` L3249 · `removeAccount` L3277 · `setMode` L3289 · `stopAll` L3297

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

- **class `LanShareServer`** — L390

  `constructor` L404 · `_setPasswordCred` L435 · `_setCredential` L439 · `exportCredential` L449 · `_verifyPassword` L454 · `setPassword` L464 · `disablePassword` L472 · `passwordEnabled` L479 · `start` L483 · `stop` L523 · `status` L544 · `kickSession` L562 · `kickAll` L569 · `_log` L577 · `_url` L581 · `_resolveHost` L587 · `_originAllowed` L603 · `_json` L613 · `_sendLogin` L627 · `_cookies` L640 · `_clientIp` L642 · `_getSession` L648 · `_isAuthenticated` L658 · `_setSessionCookie` L663 · `_clearSessionCookie` L667 · `_isAllowed` L671 · `_postActionAllowed` L687 · `_handle` L711 · `_handleAuth` L765 · `_proxy` L815 · `_relayResponse` L862

- 顶层函数/箭头函数：`shutdown` L1043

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

- **class `PanelServer`** — L23

  `constructor` L30 · `start` L60 · `stop` L73 · `_lanShareCfg` L85 · `_panelActualPort` L103 · `_lanShareStatus` L111 · `_syncLanShare` L128 · `_applyLanShareRuntime` L134 · `_saveLanShare` L165 · `broadcast` L199 · `broadcastAll` L221 · `isWatched` L229 · `_json` L236 · `_body` L242 · `_spawnUpdateRestartHelper` L255 · `_exitForUpdate` L296 · `_static` L306 · `_fontsDir` L330 · `_fontsManifestFile` L333 · `_loadFontsManifest` L336 · `_saveFontsManifest` L348 · `_fontListPublic` L351 · `_fontFamilyId` L354 · `_rt` L362 · `_route` L369 · `_presetsFile` L1206 · `_loadAiPresets` L1210 · `_saveAiPresets` L1215 · `_presetSummary` L1219 · `_botPresetsFile` L1238 · `_loadBotPresets` L1242 · `_saveBotPresets` L1247 · `_botPresetSummary` L1251 · `_prepareBotPreset` L1288 · `_preparePresetAi` L1433 · `_applySave` L1511


## src/store.js

- 顶层函数/箭头函数：`ensureDir` L14 · `resolveFile` L17 · `accountDir` L23 · `legacyDataDir` L29 · `loadJSONFile` L31 · `saveJSONFile` L40 · `loadJSON` L53 · `saveJSON` L59 · `debouncedSaver` L65

## src/talk.js

- 顶层函数/箭头函数：`nameOf` L7 · `normalizeUserRef` L19 · `parseDrrrCommand` L47 · `mentionOf` L67 · `musicArtistText` L74 · `musicDisplayLabel` L85 · `playlistNameOf` L95 · `trimUrlTail` L102 · `isImageUrl` L126 · `extractImageUrl` L149 · `normalizeAttachmentUrl` L164 · `findMentionIds` L180 · `musicEventText` L196 · `localizeEventText` L217 · `buildDisplayMessage` L290 · `targetNameFromTalk` L325 · `descriptionFromTalk` L340 · `normalizeTalk` L353 · `rawLogMessage` L439 · `formatLogMessage` L448

## src/updater.js

- **class `Updater`** — L338

  `constructor` L339 · `_setState` L364 · `_readRecord` L366 · `getCurrentVersion` L373 · `getStatus` L375 · `markRestarting` L390 · `_request` L392 · `_httpError` L401 · `_requestRetry` L418 · `_fetchBranches` L431 · `_parseBranchPackageText` L453 · `_fetchBranchPackage` L461 · `_check` L492 · `checkForUpdates` L533 · `_downloadArchive` L557 · `_validateExtracted` L574 · `_activateProgram` L589 · `_writeRecord` L647 · `installUpdate` L654 · `_install` L662

- 顶层函数/箭头函数：`parseSemver` L31 · `normalizeVersion` L43 · `compareVersions` L50 · `versionFromBranch` L83 · `cleanBase` L92 · `validRepo` L93 · `readPackageJson` L94 · `readCurrentVersion` L103 · `extractZipBuffer` L117 · `locatePackageRoot` L189 · `syntaxCheckTree` L197 · `isSensitiveRootName` L226 · `isInsideDir` L229 · `sha256File` L233 · `copyFileVerified` L238 · `copyFileBestEffort` L254 · `copySensitiveInfo` L275

## src/watch-sync-server.js

- **class `WatchSyncServer`** — L278

  `constructor` L309 · `start` L354 · `stop` L395 · `url` L421 · `status` L428 · `_log` L439 · `_clientIp` L446 · `_rateAllow` L455 · `_sweepRateBuckets` L468 · `_sendRateLimited` L475 · `_totalMembers` L479 · `_newRoomId` L487 · `_getRoom` L519 · `_newMember` L523 · `_markDirty` L541 · `_broadcast` L543 · `_broadcastState` L551 · `_broadcastMembers` L556 · `_sendRole` L562 · `_transferHost` L573 · `_clearRoomVideo` L600 · `_removeMember` L614 · `_handle` L635 · `_handleCreate` L722 · `_handleDrrrEnter` L748 · `_handleDrrrPeek` L778 · `_handleJoin` L806 · `_joinRoom` L811 · `_handleLeave` L859 · `_handleHeartbeat` L875 · `_handleChat` L885 · `_handleState` L912 · `_handleStream` L980 · `_sweep` L1039 · `_saveSnapshot` L1079 · `_loadSnapshot` L1104

- 顶层函数/箭头函数：`safeJsonStringify` L68 · `makeRoomId` L72 · `makeMemberId` L76 · `makeSecret` L80 · `deriveDrrrRoomId` L85 · `normalizeBasePath` L91 · `tokenMatches` L103 · `cleanText` L112 · `cleanName` L120 · `cleanTitle` L124 · `clampPosition` L128 · `clampRate` L134 · `sanitizeVideo` L141 · `decodeURIComponentSafe` L167 · `sanitizePlaylist` L171 · `readBody` L181 · `readJsonBody` L204 · `sendJson` L225 · `sendSseHead` L237 · `sseSend` L248 · `publicMember` L254 · `publicState` L258 · `createWatchSyncServer` L1161 · `parseCli` L1167 · `cliHelp` L1213 · `runCli` L1237

## src/watch.js

- **class `WatchBridge`** — L436

  `constructor` L445 · `_initLockedConfig` L460 · `_log` L480 · `_loadConfig` L484 · `_saveConfig` L515 · `_statePayload` L529 · `handle` L546 · `_handleConnect` L592 · `_proxySync` L622 · `_refererFor` L701 · `_handleProxy` L709 · `_pipeMedia` L728 · `_fetchJson` L782 · `_expandB23` L801 · `_fetchDanmaku` L818 · `_handleDanmaku` L859 · `_handleResolve` L882

- 顶层函数/箭头函数：`safeJson` L61 · `cleanToken` L73 · `readBody` L77 · `readJson` L100 · `parseHttpUrl` L112 · `ipv4Parts` L124 · `isPrivateIPv4` L132 · `normalizeIpString` L149 · `isPrivateIp` L158 · `assertPublicUrl` L172 · `extractBvidFromText` L206 · `normMediaUrl` L212 · `qualityLabel` L219 · `parseBilibiliView` L224 · `pickDashAudio` L246 · `parseByteRange` L257 · `dashMseMeta` L267 · `parseBilibiliPlayUrl` L284 · `decodeXmlText` L378 · `parseBilibiliDanmakuXml` L400

## src/public/app.js

- 顶层函数/箭头函数：`$` L7 · `esc` L8 · `toast` L13 · `apiGet` L21 · `post` L31 · `accountUrl` L45 · `sleep` L50 · `normalizeComposeMode` L113 · `nextComposeMode` L118 · `composeModeFromState` L122 · `renderComposeModeButton` L127 · `savedThemeId` L175 · `applyTheme` L182 · `renderThemePicker` L195 · `legacyIdbOpen` L221 · `legacyIdbAll` L233 · `legacyIdbDelete` L243 · `arrayBufferToBase64` L253 · `legacyFontBuffer` L262 · `sniffFontExt` L268 · `fetchFontBuffer` L277 · `registerFontFace` L282 · `migrateLegacyFonts` L291 · `loadImportedFonts` L320 · `currentFontSettings` L361 · `applyFontSettings` L373 · `renderFontList` L393 · `bindAppearance` L457 · `avatarShadowFor` L630 · `avatarPaletteOf` L636 · `avatarGradientOf` L644 · `normMode` L657 · `accountById` L661 · `accountLabelOf` L664 · `hexToRgb` L670 · `rgbHex` L675 · `pickHex` L678 · `watermarkColor` L683 · `themeBgHex` L689 · `normalizeBg` L696 · `applyChatBackground` L716 · `applyChatBgForCurrentAccount` L743 · `applyAccounts` L749 · `loadAccounts` L757 · `markAccountRead` L763 · `finishAccountDrag` L772 · `bindAccountDrag` L803 · `replayAcctPop` L836 · `renderAccounts` L843 · `closeCtxMenu` L952 · `openCtxMenu` L956 · `openAccountMenu` L982 · `toggleAccountSound` L1007 · `openAvatarPaletteModal` L1022 · `openBackgroundModal` L1204 · `setAccountMode` L1306 · `renameAccount` L1314 · `removeAccount` L1324 · `openAddAccountModal` L1337 · `switchAccount` L1376 · `updateDmChip` L1396 · `clearDmTarget` L1408 · `enterDm` L1412 · `insertMention` L1421 · `chatQuoteEnabled` L1441 · `formatQuoteLines` L1450 · `insertQuoteIntoComposer` L1457 · `quoteTalkFromBubble` L1482 · `handleChatQuoteCopy` L1511 · `hideMentionPopup` L1534 · `mentionQueryAtCaret` L1544 · `mentionMembers` L1560 · `positionMentionPopup` L1587 · `paintMentionActive` L1607 · `updateMentionPopup` L1618 · `chooseMention` L1676 · `moveMentionActive` L1692 · `imeNowMs` L1704 · `bindImeGuard` L1707 · `imeEventComposing` L1715 · `imeEnterAction` L1725 · `bindMentionPopup` L1732 · `resetMsgHistory` L1789 · `rememberSelfTalkText` L1794 · `collectOwnMessageHistory` L1799 · `setComposerHistoryValue` L1824 · `composerHistoryUp` L1832 · `composerHistoryDown` L1848 · `canStartComposerHistory` L1865 · `resetTalkViewOnly` L1874 · `resetViewState` L1895 · `connectSoundStream` L1911 · `connectStream` L1930 · `clearRoomLoading` L2041 · `renderRoomSwitchPlaceholder` L2046 · `finishRoomHistoryLoad` L2072 · `loadHistory` L2078 · `refreshState` L2128 · `onState` L2136 · `hostEditingIn` L2234 · `renderTopRoom` L2238 · `renderRoomInfo` L2257 · `beginHostEdit` L2296 · `memberAction` L2367 · `copyText` L2379 · `fallbackCopy` L2387 · `renderHostOptions` L2395 · `renderMembers` L2409 · `isMobileSideLayout` L2520 · `deviceText` L2533 · `deviceIcon` L2539 · `fmtTalkTime` L2544 · `dayKeyOfTs` L2553 · `fmtChatDate` L2561 · `renderDateSep` L2568 · `refreshDateSeparators` L2579 · `colorForUser` L2593 · `readableOn` L2606 · `recolorChatNames` L2614 · `trimUrlTail` L2644 · `isImageUrl` L2663 · `appendChatTextInline` L2679 · `appendChatText` L2728 · `isSysNameBoundary` L2761 · `isRealSysName` L2764 · `resolveSysUserInfo` L2769 · `collectSysActors` L2797 · `ensureSysUserCard` L2823 · `closeSysUserCard` L2852 · `showSysUserCard` L2860 · `toggleSysUserCard` L2907 · `makeSysUserNameEl` L2911 · `appendInteractiveSysText` L2932 · `talkNameOf` L2977 · `talkMentionOf` L2983 · `talkPlaylistName` L2988 · `talkMusicLabel` L2993 · `talkMusicEventText` L3005 · `localizeTalkEventText` L3024 · `finalizeTalkMessage` L3072 · `fromLiveTalk` L3095 · `fromHistoryItem` L3117 · `renderTalkNode` L3142 · `talksAtBottom` L3305 · `scrollTalksToBottom` L3310 · `scrollTalksToLatest` L3318 · `scrollTalksToEarliest` L3327 · `soundFxEnabled` L3350 · `knockSoundMuted` L3355 · `accountSoundEnabled` L3360 · `officialLoudness` L3370 · `sfxAudio` L3377 · `playSfx` L3390 · `preloadSfx` L3404 · `soundDedupeHit` L3416 · `isDuplicateNotificationSound` L3429 · `playTalkSound` L3463 · `applyTalkStatusToEl` L3502 · `onTalkStatus` L3533 · `addLiveTalk` L3543 · `onTalkEvent` L3567 · `isNarrowChatBar` L3571 · `bindMobileKeyboardViewport` L3578 · `syncMobileRailUi` L3644 · `markMobileAccountEntered` L3677 · `toggleMobileRailPinned` L3684 · `closeMobileRailOverlay` L3695 · `updateHistoryMeta` L3701 · `updateChatNewBtn` L3713 · `setUnreadNew` L3727 · `updateLoadOlderBtn` L3733 · `onLoadOlderClick` L3760 · `loadOlderTalks` L3765 · `nowHms` L3803 · `setTraysOpen` L3806 · `initTrays` L3821 · `setSideOpen` L3829 · `initSideDrawer` L3854 · `updateTraysSummary` L3865 · `appendLogLine` L3879 · `firstImageUrlInText` L3893 · `updateComposerPlaceholder` L3910 · `autoGrowComposer` L3915 · `resetComposerAfterSubmit` L3932 · `showCommandFeedback` L3952 · `pumpSendQueue` L3974 · `sendChat` L4003 · `updateMediaButton` L4038 · `bindMediaBar` L4043 · `exportLog` L4067 · `watchMusicSuppressed` L4178 · `npRoomLockWrite` L4184 · `npRoomLockGet` L4190 · `npRoomLockSet` L4209 · `npViewedRoomId` L4232 · `npViewedRoomName` L4240 · `npRoomObservationEntries` L4250 · `npLockedTargetState` L4290 · `npLockedObservation` L4329 · `npLockedActiveInfo` L4333 · `npLockedSongStillWanted` L4336 · `npAdoptLockedSong` L4343 · `npLockedStatusText` L4349 · `npLockPopoverFill` L4366 · `npLockPopoverPosition` L4373 · `npShowLockPopover` L4393 · `npHideLockPopover` L4404 · `npScheduleLockPopover` L4413 · `npRenderRoomLockButton` L4424 · `npMusicBoxText` L4452 · `onRoomNpEvent` L4487 · `npChoiceKey` L4527 · `npSongChoiceMap` L4530 · `npSongChoiceGet` L4546 · `npSongChoiceSet` L4551 · `npRememberEndedKey` L4562 · `npProbeDuration` L4569 · `npIsAlive` L4626 · `npViewedAliveForUi` L4648 · `npConsentSet` L4665 · `npSetConsent` L4674 · `npHasConsent` L4680 · `npAccountLabel` L4683 · `npActiveInfo` L4689 · `roomSyncedNpInfo` L4691 · `viewedNpInfo` L4711 · `artistText` L4712 · `songLabel` L4717 · `npInfo` L4723 · `npSameTrack` L4742 · `currentNp` L4752 · `npRawPosition` L4757 · `npPosition` L4763 · `npTimeExpired` L4770 · `npEnded` L4774 · `npFmt` L4794 · `loadNpAudio` L4798 · `updateNpTime` L4816 · `syncListenEnabled` L4823 · `setNpPlayButton` L4830 · `syncNpPlay` L4839 · `npAutoplayIfAlive` L4878 · `setNpRoomNowUi` L4898 · `npPlayViewedNow` L4927 · `npAdoptCurrentSong` L4946 · `npApplyLockedPlayback` L4968 · `npRenderLockedBar` L5004 · `npRequestUnlockAndPlayViewed` L5073 · `npToggleCurrentRoomLock` L5117 · `npOnRoomLockButtonClick` L5144 · `npUnlockCurrentRoomFromPopover` L5151 · `npSwitchToViewedSong` L5156 · `updateNpBar` L5181 · `npTick` L5400 · `clampNpVolume` L5419 · `npSavedVolume` L5424 · `applyNpVolume` L5431 · `bindNpBar` L5443 · `uiDialogClose` L5578 · `uiDialogOpen` L5599 · `uiConfirm` L5647 · `uiPrompt` L5650 · `bindUiDialog` L5653 · `runModalCleanup` L5692 · `closeModal` L5697 · `openFormModal` L5703 · `openTextModal` L5714 · `optionsHtml` L5738 · `chkHtml` L5748 · `cfgModuleHead` L5753 · `cfgModule` L5760 · `featBar` L5764 · `whitelistToLines` L5773 · `combinedWhitelistToLines` L5782 · `parseWhitelistLines` L5785 · `parseCombinedWhitelist` L5802 · `buildAiBehaviorBars` L5816 · `buildFeatureBars` L5837 · `buildListSection` L5847 · `splitListText` L5862 · `aiTypeOptions` L5866 · `aiAddrPlaceholder` L5876 · `buildAiCardHtml` L5884 · `renderAiCards` L5918 · `collectAiCards` L5926 · `bindAiEditor` L5976 · `bindAiTabs` L6012 · `validateAiListForSave` L6026 · `readRulesPayload` L6044 · `readAiBehaviorPayload` L6084 · `collectAiPresetFromForm` L6120 · `renderAiPresetList` L6135 · `loadAiPresetsIntoDrawer` L6157 · `bindAiPresets` L6164 · `buildScheduleFields` L6216 · `readScheduleFieldsPayload` L6231 · `buildScheduleSection` L6250 · `buildBotCommandsFields` L6256 · `readCommandAliasesPayload` L6330 · `readCommandRepliesPayload` L6347 · `readCommandFailureRepliesPayload` L6365 · `readCommandWhitelistPayload` L6382 · `buildCommandWhitelistSection` L6396 · `buildCustomEventRuleHtml` L6409 · `buildCustomEventsFields` L6459 · `customEventRowField` L6479 · `syncCustomEventRuleSummary` L6484 · `syncCustomEventRuleRow` L6507 · `renderCustomEventRules` L6529 · `collectCustomEventRuleObjectsFromDom` L6546 · `collectCustomEventsFromForm` L6571 · `newCustomEventRule` L6585 · `bindCustomEvents` L6605 · `collectBotPresetFromForm` L6661 · `renderBotPresetList` L6684 · `loadBotPresetsIntoDrawer` L6715 · `bindBotPresets` L6722 · `buildBotPresetSection` L6775 · `buildBotConfigSection` L6790 · `buildRulesSection` L6822 · `updateUiEls` L6863 · `formatUpdateBranches` L6871 · `renderUpdateUi` L6878 · `loadUpdateStatusIntoDrawer` L6921 · `onCheckUpdateClick` L6932 · `stopUpdatePolling` L6957 · `startUpdatePolling` L6961 · `waitForUpdateRestart` L6972 · `onInstallUpdateClick` L7005 · `bindUpdateControls` L7053 · `buildConfigHtml` L7063 · `renderNickCapsules` L7174 · `addNicknames` L7191 · `bindNickCapsules` L7198 · `loadBanlistIntoDrawer` L7215 · `openConfig` L7229 · `readBotSectionPayload` L7390 · `resetBotAutoSave` L7410 · `renderBotAutoSaveStatus` L7429 · `scheduleBotAutoSave` L7462 · `flushBotAutoSave` L7479 · `bindBotAutoSave` L7540 · `flushPendingBotAutoSaves` L7574 · `syncBotSectionAfterSave` L7586 · `saveFeatureToggle` L7675 · `saveConfigModule` L7690 · `renderMusicDrawerFromState` L7783 · `musicLibNormText` L7817 · `musicKeyOf` L7820 · `isMusicFav` L7826 · `appendLibrarySongRow` L7831 · `renderMusicLibrary` L7867 · `switchMusicTab` L7884 · `toggleMusicFavorite` L7889 · `openMusicDrawer` L7903 · `musicSearch` L7909 · `renderMusicSongs` L7919 · `playSong` L7977 · `loungeDetailOn` L7994 · `loungeSortMode` L7998 · `nextLoungeSortMode` L8004 · `updateLoungeSortButton` L8009 · `loungeLangFilter` L8025 · `saveLoungeLangFilter` L8031 · `loungeLanguageName` L8036 · `loungeLanguageOptions` L8042 · `filterLoungeRooms` L8050 · `sortedLoungeRooms` L8056 · `updateLoungeLangButton` L8082 · `renderLoungeLangMenu` L8090 · `afterLoungeLangChange` L8134 · `toggleLoungeLangMenu` L8139 · `loungeTypeSymbols` L8146 · `formatRoomAge` L8154 · `renderLoungeRooms` L8169 · `openLoungeModal` L8298 · `loadLounge` L8311 · `openCreateRoomModal` L8325 · `aiAction` L8375 · `cycleComposeMode` L8383 · `showView` L8409 · `saveHostSettings` L8417 · `init` L8478

## src/public/temp-log-viewer.js

- 顶层函数/箭头函数：`pad2` L46 · `dayKeyFromTs` L47 · `normalizeDayKey` L54 · `fmtDayKeyCN` L58 · `entryDayKey` L62 · `parseFallbackTs` L67 · `musicLabel` L75 · `normalizeEntry` L88 · `deriveRoomName` L161 · `parseTextLog` L172 · `parseLogData` L218 · `parseLogText` L254 · `deviceText` L258 · `deviceIcon` L263 · `readableOn` L268 · `hashColor` L275 · `colorOf` L282 · `fmtTime` L287 · `isNarrow` L297 · `stripExt` L300 · `tcKey` L305 · `normalizeSearchFilters` L306 · `hasActiveSearch` L316 · `entryMatchesFilters` L320 · `filterEntries` L342 · `readSavedSelection` L348 · `writeSavedSelection` L358 · `rememberedOptionIndex` L368 · `pickInitialRoomIndex` L385 · `cssText` L408 · `injectStyle` L539 · `injectButton` L548 · `ensureDom` L564 · `bindGlobal` L681 · `scrollViewerToLatest` L721 · `scrollViewerToEarliest` L729 · `onLoadOlderClick` L739 · `updateChatBar` L743 · `setRoomTitle` L793 · `clearMemory` L804 · `open` L824 · `close` L855 · `readFileText` L866 · `onFileChosen` L878 · `viewerFetchJson` L899 · `currentPanelAccountId` L910 · `currentPanelRoomId` L913 · `viewerToast` L922 · `roomOptionLabel` L926 · `fillRoomSelect` L930 · `syncDialogLoadButton` L959 · `syncRoomSelectors` L966 · `refreshRoomCatalog` L973 · `loadRoomOption` L1043 · `onDialogLoadRoom` L1071 · `onRoomSwitchChosen` L1076 · `readSearchInputs` L1084 · `resetSearchInputs` L1093 · `scheduleSearchApply` L1101 · `clearSearchFilters` L1106 · `applySearch` L1110 · `showEntries` L1134 · `renderDateSepNode` L1170 · `refreshDateSeparators` L1182 · `buildChunk` L1196 · `renderInitial` L1209 · `loadOlder` L1236 · `renderEntry` L1257 · `initModule` L1380

## src/public/watch-mse.js

- 顶层函数/箭头函数：`abortError` L21 · `toUint8` L27 · `fourcc` L38 · `parseSidx` L47 · `mimeWithCodecs` L128 · `resolveTypes` L136 · `canPlay` L151 · `cleanUrls` L155 · `waitIdle` L165 · `appendBuffer` L177 · `removeBuffer` L189 · `DashMsePlayer` L201
- **`DashMsePlayer.prototype` 方法**：`_abortTrack` L230 · `_openMediaSource` L237 · `_fetchRange` L270 · `_prepareTrack` L306 · `_makeTrack` L324 · `_appendTrack` L338 · `_evictForQuota` L354 · `_evictOld` L363 · `_findSegmentIndex` L384 · `_isSegmentBuffered` L395 · `_resetTracks` L406 · `_scheduleSeekReset` L422 · `_failTrack` L434 · `_pumpTrack` L445 · `_tick` L481 · `start` L489 · `destroy` L529

## src/public/watch-together.js

- 顶层函数/箭头函数：`el` L120 · `loadQualityPrefs` L123 · `saveQualityPrefs` L138 · `loadDanmakuPrefs` L150 · `saveDanmakuPrefs` L164 · `loadAutoSyncPref` L171 · `saveAutoSyncPref` L179 · `syncWatchMusicHold` L187 · `wtNotify` L196 · `escHtml` L205 · `fmtTime` L210 · `fmtClock` L220 · `wtGet` L229 · `wtPost` L240 · `wtConfirm` L255 · `proxyUrl` L261 · `modalTemplate` L269 · `ensureModal` L374 · `setFloatPos` L395 · `restoreFloatPos` L410 · `floatMaxWidth` L420 · `setFloatWidth` L424 · `restoreFloatSize` L436 · `bindFloatResize` L446 · `bindFloatDrag` L483 · `setPickOpen` L522 · `wtLoadState` L535 · `updateToggleUi` L558 · `updateConfigUi` L568 · `updateTokenUi` L576 · `setConnState` L590 · `wtSaveConfig` L598 · `wtCheckHealth` L626 · `hashWantsOpen` L646 · `setHashOpen` L649 · `clearHashOpen` L655 · `readSessionMap` L662 · `sessionGet` L670 · `sessionKeyOf` L677 · `saveSession` L678 · `readDrrrContext` L701 · `readDrrrObservations` L752 · `watchLockRead` L793 · `watchLockSet` L814 · `lockHasLocalObserver` L832 · `lockObserverInfo` L841 · `bindingKeyOf` L850 · `setNoRoom` L854 · `updateLockUi` L862 · `wtSwitchLockToRoom` L903 · `wtPromptSwitchToViewedRoom` L920 · `setBindingHint` L952 · `startContextPoll` L960 · `stopContextPoll` L966 · `enterDrrrBinding` L970 · `wtSyncDrrrBinding` L1025 · `wtLeaveRoom` L1147 · `enterRoom` L1180 · `closeStream` L1220 · `cancelWatchReconnect` L1228 · `scheduleWatchReconnect` L1236 · `reconnectWatchSession` L1248 · `nudgeWatchReconnect` L1270 · `handleWatchStreamError` L1278 · `openStream` L1311 · `parseJson` L1388 · `syncHostFromMembers` L1394 · `canControl` L1405 · `updateBadges` L1411 · `renderMembersPanel` L1429 · `wtTransferWatchHost` L1519 · `updateRoomUi` L1544 · `updateControlsEnabled` L1576 · `updateSyncUi` L1589 · `updateDriftHint` L1614 · `updatePlayButtonLabel` L1666 · `wtRefreshWatchIdentity` L1681 · `submitState` L1692 · `mediaSourceKey` L1717 · `qualityPrefKey` L1723 · `setAutoSync` L1726 · `forceSyncToHost` L1750 · `wtApplyState` L1762 · `stopMedia` L1838 · `setOverlay` L1860 · `setSourceHint` L1867 · `setStage` L1871 · `isHlsUrl` L1877 · `renderQualitySelect` L1879 · `rememberBiliPages` L1908 · `renderPartSelect` L1929 · `updateDanmakuStatusUi` L1969 · `normalizeDanmakuItems` L1983 · `clearDanmakuCanvas` L2000 · `syncDanmakuForVideo` L2011 · `danmakuFont` L2074 · `syncDanmakuCanvasSize` L2078 · `ensureDanmakuLayout` L2096 · `lowerBoundDanmaku` L2139 · `drawDanmaku` L2149 · `danmakuFrame` L2208 · `startDanmakuLoop` L2214 · `stopDanmakuLoop` L2219 · `resolveBilibili` L2226 · `proxyBiliUrls` L2239 · `clearMseFailures` L2250 · `handleMseRuntimeError` L2260 · `loadVideoFromState` L2270 · `applyVolume` L2441 · `serverNow` L2450 · `expectedPosition` L2452 · `seekBoth` L2460 · `tryPlay` L2469 · `stopVideoFrameKeepAlive` L2481 · `drawVideoFrameKeepAlive` L2493 · `syncVideoFrameKeepAlive` L2512 · `syncPlayer` L2522 · `userGesture` L2609 · `onMediaPlaying` L2620 · `updateTimeUi` L2633 · `startSyncTimer` L2649 · `stopSyncTimer` L2659 · `stopSyncTimers` L2662 · `startPingTimer` L2666 · `measureOffset` L2674 · `loadSourceFromInput` L2723 · `reloadBilibili` L2768 · `applyScrubPreview` L2778 · `scheduleScrubPreview` L2787 · `cancelScrubPreview` L2796 · `leaveAutoSyncForLocalAction` L2804 · `toggleLocalPlayback` L2811 · `bindUi` L2840 · `onMediaError` L3178 · `currentLocalTime` L3207 · `openModal` L3214 · `closeModal` L3251 · `init` L3269

## src/public/avatar-palettes.js

- 顶层函数/箭头函数：`isAvatarPaletteId` L122 · `resolveAvatarPalette` L126 · `avatarPaletteGradient` L131 · `palettesByHue` L135

## src/public/bot-commands.js

- 顶层函数/箭头函数：`hasOwn` L71 · `asciiLower` L76 · `normalizeAliasText` L81 · `aliasKey` L86 · `splitAliasInput` L91 · `isNativeConflict` L102 · `aliasFormatError` L115 · `validateCommandAliases` L130 · `sanitizeCommandAliases` L180 · `getCustomAliases` L211 · `legacyMasterCandidates` L231 · `legacyMusicCandidates` L272 · `matchCustomAlias` L303 · `matchCommand` L339 · `getCommand` L372 · `commandsByGroup` L376 · `isReplyable` L382 · `defaultCommandReplies` L387 · `validateCommandReplies` L397 · `sanitizeCommandReplies` L424 · `renderCommandReply` L442 · `defaultCommandFailureReplies` L461 · `isFailureReplyable` L468 · `validateCommandFailureReplies` L473 · `sanitizeCommandFailureReplies` L503 · `defaultCommandWhitelist` L522 · `normalizeCommandWhitelistEntry` L527 · `validateCommandWhitelist` L539 · `sanitizeCommandWhitelist` L577 · `isCommandAllowed` L596

## src/public/bot-events.js

- 顶层函数/箭头函数：`hasOwn` L66 · `isPlainObject` L70 · `charLen` L75 · `clampChars` L79 · `defaultCustomEvents` L85 · `isUnsafeRegexPattern` L97 · `validateCustomEvents` L217 · `sanitizeCustomEvents` L343 · `eventKeyForTalk` L368 · `matchesCustomEventRule` L390 · `renderEventTemplate` L430 · `getEvent` L441 · `getAction` L445

## HTTP 路由（src/server.js）

| 行 | 条件/路由 |
|---:|---|
| 379 | `p.startsWith('/api/watch') && await this.watch.handle(req, res, url)) return;` |
| 382 | `req.method === 'GET' && p === '/api/sound-stream'` |
| 394 | `req.method === 'GET' && p === '/api/stream'` |
| 412 | `p === '/api/fonts/file'` |
| 428 | `p === '/api/fonts'` |
| 488 | `req.method === 'POST' && p === '/api/client/config'` |
| 501 | `req.method === 'GET' && p === '/api/lanshare'` |
| 504 | `req.method === 'POST' && p === '/api/lanshare'` |
| 515 | `req.method === 'GET' && p === '/api/update/status'` |
| 518 | `req.method === 'POST' && p === '/api/update/check'` |
| 526 | `req.method === 'POST' && p === '/api/update/install'` |
| 561 | `req.method === 'GET' && p === '/api/accounts'` |
| 564 | `req.method === 'POST' && p === '/api/accounts'` |
| 623 | `req.method === 'GET' && p === '/api/state'` |
| 630 | `req.method === 'GET' && p === '/api/history/rooms'` |
| 635 | `req.method === 'GET' && p === '/api/history/log'` |
| 642 | `req.method === 'GET' && p === '/api/history'` |
| 654 | `req.method === 'POST' && p === '/api/send'` |
| 720 | `p === '/api/ai/presets'` |
| 779 | `p === '/api/bot/presets'` |
| 838 | `req.method === 'POST' && p === '/api/ai'` |
| 921 | `req.method === 'POST' && p === '/api/mod'` |
| 944 | `req.method === 'GET' && p === '/api/lounge'` |
| 1012 | `req.method === 'POST' && p === '/api/room'` |
| 1057 | `req.method === 'GET' && p === '/api/banlist'` |
| 1063 | `req.method === 'POST' && p === '/api/banlist'` |
| 1085 | `req.method === 'GET' && p === '/api/music/search'` |
| 1097 | `req.method === 'POST' && p === '/api/music/play'` |
| 1113 | `req.method === 'POST' && p === '/api/music/fav'` |
| 1123 | `req.method === 'POST' && p === '/api/music/fm'` |
| 1138 | `req.method === 'POST' && p === '/api/music/config'` |
| 1158 | `req.method === 'GET' && p === '/api/export'` |
| 1176 | `req.method === 'POST' && p === '/api/view'` |

## 前端关键键与常量（src/public/app.js）

- localStorage 键：`CURRENT_ACCOUNT_KEY` = `drrr-ai-current-account`；`THEME_KEY` = `drrr-panel-theme`；`FONT_KEY` = `drrr-panel-font`；`TRAYS_KEY` = `drrr-trays-open`；`SIDE_KEY` = `drrr-side-open`；`LOUNGE_DETAIL_KEY` = `drrr-lounge-detail`；`LOUNGE_SORT_KEY` = `drrr-lounge-sort`；`LOUNGE_LANG_KEY` = `drrr-lounge-lang`；`NP_VOL_KEY` = `drrr-np-volume`；`NP_CONSENT_KEY` = `drrr-np-consent`；`NP_SWITCH_PREF_KEY` = `drrr-np-switch-pref`；`NP_SONG_CHOICES_KEY` = `drrr-np-song-choices`；`NP_ROOM_LOCK_KEY` = `drrr-np-room-lock`
- 全局状态 `S` 字段：`accounts`、`accountId`、`state`、`seenTalkKeys`、`oldestTs`、`olderCursor`、`hasMore`、`loadingOlder`、`es`、`historyReady`、`pendingTalks`、`roomLoading`、`showRoomSwitchHistory`、`roomLoadSeq`、`talkStatuses`、`fontFaces`、`fonts`、`nicknames`、`banlistDirty`、`hostEditing`、`hostSaving`、`musicSongs`、`fmEnabled`、`fmRoamEnabled`、`loungeRooms`、`dmTarget`、`composeSaving`、`avClickTimer`、`histSeq`、`dragAcctId`、`acctDragMoved`、`acctDragAt`、`acctLongPressAt`、`acctPendingRender`、`unreadNew`、`stickBottom`、`railFirstEntry`、`railPinned`、`railOverlay`、`selectedMember`
