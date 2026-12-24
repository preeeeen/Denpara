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
| `src/server.js` | 1986 | PanelServer：HTTP 静态资源/API/SSE/配置保存/更新路由 |
| `src/store.js` | 90 | JSON 原子持久化 / 路径 / debouncedSaver |
| `src/talk.js` | 488 | talk 规范化 / 系统文案本地化 / 原生命令解析 / URL/mention 工具 |
| `src/updater.js` | 747 | 在线更新：GitHub 分支版本检查 / ZIP 解压 / 敏感信息复制 / 程序替换 |
| `src/watch-sync-server.js` | 1334 | 一起看视频独立同步服务：房间元数据/成员/SSE/聊天/时间接口与 DRRR 房间自动绑定（零依赖 CLI） |
| `src/watch.js` | 978 | 一起看视频本地桥接：data/watch.json 配置/同步服务转发/本机媒体代理/B 站解析 |
| `src/public/app.js` | 9398 | 面板前端纯 JS：状态/SSE/渲染/配置/音乐/更新 |
| `src/public/temp-log-viewer.js` | 1655 | 临时聊天记录查看器（独立模块） |
| `src/public/watch-mse.js` | 573 | 一起看 B 站 DASH→MSE 轻量播放层（sidx 索引/单 video 双 SourceBuffer 分片加载/seek 与缓存回收） |
| `src/public/watch-together.js` | 4879 | 一起看视频前端独立模块（可拖动悬浮媒体框/正方形点播小框/跟随当前 DRRR 房间自动绑定/媒体同步） |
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

  `constructor` L30 · `start` L60 · `stop` L73 · `_lanShareCfg` L85 · `_panelActualPort` L103 · `_lanShareStatus` L111 · `_syncLanShare` L128 · `_applyLanShareRuntime` L134 · `_saveLanShare` L165 · `broadcast` L199 · `broadcastAll` L221 · `isWatched` L229 · `_json` L236 · `_body` L242 · `_spawnUpdateRestartHelper` L255 · `_exitForUpdate` L296 · `_static` L306 · `_fontsDir` L330 · `_fontsManifestFile` L333 · `_loadFontsManifest` L336 · `_saveFontsManifest` L348 · `_fontListPublic` L351 · `_fontFamilyId` L354 · `_rt` L362 · `_route` L369 · `_presetsFile` L1271 · `_loadAiPresets` L1275 · `_saveAiPresets` L1280 · `_presetSummary` L1284 · `_roomPresetsFile` L1303 · `_isRoomHost` L1307 · `_normalizeRoomPresetInput` L1312 · `_normalizeRoomPresetRecord` L1333 · `_loadRoomPresets` L1346 · `_saveRoomPresets` L1360 · `_roomPresetSummary` L1364 · `_botPresetsFile` L1376 · `_loadBotPresets` L1380 · `_saveBotPresets` L1385 · `_botPresetSummary` L1389 · `_prepareBotPreset` L1426 · `_preparePresetAi` L1571 · `_applySave` L1649


## src/store.js

- 顶层函数/箭头函数：`ensureDir` L14 · `resolveFile` L17 · `accountDir` L23 · `legacyDataDir` L29 · `loadJSONFile` L31 · `saveJSONFile` L40 · `loadJSON` L53 · `saveJSON` L59 · `debouncedSaver` L65

## src/talk.js

- 顶层函数/箭头函数：`nameOf` L7 · `normalizeUserRef` L19 · `parseDrrrCommand` L47 · `mentionOf` L67 · `musicArtistText` L74 · `musicDisplayLabel` L85 · `playlistNameOf` L95 · `trimUrlTail` L102 · `isImageUrl` L126 · `extractImageUrl` L149 · `normalizeAttachmentUrl` L164 · `findMentionIds` L180 · `musicEventText` L196 · `localizeEventText` L217 · `buildDisplayMessage` L290 · `targetNameFromTalk` L325 · `descriptionFromTalk` L340 · `normalizeTalk` L353 · `rawLogMessage` L439 · `formatLogMessage` L448

## src/updater.js

- **class `Updater`** — L338

  `constructor` L339 · `_setState` L364 · `_readRecord` L366 · `getCurrentVersion` L373 · `getStatus` L375 · `markRestarting` L390 · `_request` L392 · `_httpError` L401 · `_requestRetry` L418 · `_fetchBranches` L431 · `_parseBranchPackageText` L453 · `_fetchBranchPackage` L461 · `_check` L492 · `checkForUpdates` L533 · `_downloadArchive` L557 · `_validateExtracted` L574 · `_activateProgram` L589 · `_writeRecord` L647 · `installUpdate` L654 · `_install` L662

- 顶层函数/箭头函数：`parseSemver` L31 · `normalizeVersion` L43 · `compareVersions` L50 · `versionFromBranch` L83 · `cleanBase` L92 · `validRepo` L93 · `readPackageJson` L94 · `readCurrentVersion` L103 · `extractZipBuffer` L117 · `locatePackageRoot` L189 · `syntaxCheckTree` L197 · `isSensitiveRootName` L226 · `isInsideDir` L229 · `sha256File` L233 · `copyFileVerified` L238 · `copyFileBestEffort` L254 · `copySensitiveInfo` L275

## src/watch-sync-server.js

- **class `WatchSyncServer`** — L285

  `constructor` L316 · `start` L361 · `stop` L402 · `url` L428 · `status` L435 · `_log` L446 · `_clientIp` L453 · `_rateAllow` L462 · `_sweepRateBuckets` L475 · `_sendRateLimited` L482 · `_totalMembers` L486 · `_newRoomId` L494 · `_getRoom` L528 · `_newMember` L532 · `_markDirty` L550 · `_broadcast` L552 · `_broadcastState` L560 · `_broadcastMembers` L565 · `_sendRole` L571 · `_transferHost` L582 · `_clearRoomVideo` L609 · `_removeMember` L627 · `_handle` L648 · `_handleCreate` L735 · `_handleDrrrEnter` L761 · `_handleDrrrPeek` L791 · `_handleJoin` L819 · `_joinRoom` L824 · `_handleLeave` L872 · `_handleHeartbeat` L888 · `_handleChat` L898 · `_handleState` L925 · `_handleStream` L1022 · `_sweep` L1081 · `_saveSnapshot` L1121 · `_loadSnapshot` L1146

- 顶层函数/箭头函数：`safeJsonStringify` L68 · `makeRoomId` L72 · `makeMemberId` L76 · `makeSecret` L80 · `deriveDrrrRoomId` L85 · `normalizeBasePath` L91 · `tokenMatches` L103 · `cleanText` L112 · `cleanName` L120 · `cleanTitle` L124 · `clampPosition` L128 · `clampRate` L134 · `sanitizeVideo` L141 · `decodeURIComponentSafe` L172 · `sanitizePlaylist` L176 · `readBody` L186 · `readJsonBody` L209 · `sendJson` L230 · `sendSseHead` L242 · `sseSend` L253 · `publicMember` L259 · `publicState` L263 · `createWatchSyncServer` L1205 · `parseCli` L1211 · `cliHelp` L1257 · `runCli` L1281

## src/watch.js

- **class `WatchBridge`** — L444

  `constructor` L453 · `_initLockedConfig` L468 · `_log` L488 · `_loadConfig` L492 · `_saveConfig` L523 · `_statePayload` L537 · `handle` L554 · `_handleConnect` L600 · `_proxySync` L630 · `_refererFor` L709 · `_handleProxy` L717 · `_pipeMedia` L736 · `_fetchJson` L790 · `_expandB23` L809 · `_fetchDanmaku` L826 · `_handleDanmaku` L867 · `_handleResolve` L890

- 顶层函数/箭头函数：`safeJson` L69 · `cleanToken` L81 · `readBody` L85 · `readJson` L108 · `parseHttpUrl` L120 · `ipv4Parts` L132 · `isPrivateIPv4` L140 · `normalizeIpString` L157 · `isPrivateIp` L166 · `assertPublicUrl` L180 · `extractBvidFromText` L214 · `normMediaUrl` L220 · `qualityLabel` L227 · `parseBilibiliView` L232 · `pickDashAudio` L254 · `parseByteRange` L265 · `dashMseMeta` L275 · `parseBilibiliPlayUrl` L292 · `decodeXmlText` L386 · `parseBilibiliDanmakuXml` L408

## src/public/app.js

- 顶层函数/箭头函数：`$` L7 · `esc` L8 · `toast` L13 · `apiGet` L21 · `post` L31 · `accountUrl` L45 · `sleep` L50 · `normalizeComposeMode` L113 · `nextComposeMode` L118 · `composeModeFromState` L122 · `renderComposeModeButton` L127 · `savedThemeId` L175 · `applyTheme` L182 · `renderThemePicker` L195 · `legacyIdbOpen` L221 · `legacyIdbAll` L233 · `legacyIdbDelete` L243 · `arrayBufferToBase64` L253 · `legacyFontBuffer` L262 · `sniffFontExt` L268 · `fetchFontBuffer` L277 · `registerFontFace` L282 · `migrateLegacyFonts` L291 · `loadImportedFonts` L320 · `currentFontSettings` L361 · `applyFontSettings` L373 · `renderFontList` L393 · `bindAppearance` L457 · `avatarShadowFor` L630 · `avatarPaletteOf` L636 · `avatarGradientOf` L644 · `normMode` L657 · `accountById` L661 · `accountLabelOf` L664 · `hexToRgb` L670 · `rgbHex` L675 · `pickHex` L678 · `watermarkColor` L683 · `themeBgHex` L689 · `normalizeBg` L696 · `applyChatBackground` L716 · `applyChatBgForCurrentAccount` L743 · `applyAccounts` L749 · `loadAccounts` L757 · `markAccountRead` L763 · `finishAccountDrag` L772 · `bindAccountDrag` L803 · `replayAcctPop` L836 · `renderAccounts` L843 · `closeCtxMenu` L952 · `openCtxMenu` L956 · `openAccountMenu` L982 · `toggleAccountSound` L1007 · `openAvatarPaletteModal` L1022 · `openBackgroundModal` L1204 · `setAccountMode` L1306 · `renameAccount` L1314 · `removeAccount` L1324 · `openAddAccountModal` L1337 · `switchAccount` L1376 · `updateDmChip` L1396 · `clearDmTarget` L1408 · `enterDm` L1412 · `insertMention` L1421 · `chatQuoteEnabled` L1441 · `formatQuoteLines` L1450 · `insertQuoteIntoComposer` L1457 · `quoteTalkFromBubble` L1482 · `handleChatQuoteCopy` L1511 · `hideMentionPopup` L1534 · `mentionQueryAtCaret` L1544 · `mentionMembers` L1560 · `positionMentionPopup` L1587 · `paintMentionActive` L1607 · `updateMentionPopup` L1618 · `chooseMention` L1676 · `moveMentionActive` L1692 · `imeNowMs` L1704 · `bindImeGuard` L1707 · `imeEventComposing` L1715 · `imeEnterAction` L1725 · `bindMentionPopup` L1732 · `resetMsgHistory` L1789 · `rememberSelfTalkText` L1794 · `collectOwnMessageHistory` L1799 · `setComposerHistoryValue` L1824 · `composerHistoryUp` L1832 · `composerHistoryDown` L1848 · `canStartComposerHistory` L1865 · `resetTalkViewOnly` L1874 · `resetViewState` L1895 · `connectSoundStream` L1912 · `connectStream` L1931 · `clearRoomLoading` L2042 · `renderRoomSwitchPlaceholder` L2047 · `finishRoomHistoryLoad` L2073 · `loadHistory` L2079 · `refreshState` L2129 · `onState` L2137 · `hostEditingIn` L2236 · `renderTopRoom` L2240 · `renderRoomInfo` L2259 · `beginHostEdit` L2299 · `memberAction` L2370 · `copyText` L2382 · `fallbackCopy` L2390 · `renderHostOptions` L2398 · `renderMembers` L2412 · `isMobileSideLayout` L2523 · `deviceText` L2536 · `deviceIcon` L2542 · `fmtTalkTime` L2547 · `dayKeyOfTs` L2556 · `fmtChatDate` L2564 · `renderDateSep` L2571 · `refreshDateSeparators` L2582 · `colorForUser` L2596 · `readableOn` L2609 · `recolorChatNames` L2617 · `trimUrlTail` L2647 · `isImageUrl` L2666 · `appendChatTextInline` L2682 · `appendChatText` L2731 · `isSysNameBoundary` L2764 · `isRealSysName` L2767 · `resolveSysUserInfo` L2772 · `collectSysActors` L2800 · `ensureSysUserCard` L2826 · `closeSysUserCard` L2855 · `showSysUserCard` L2863 · `toggleSysUserCard` L2910 · `makeSysUserNameEl` L2914 · `appendInteractiveSysText` L2935 · `talkNameOf` L2980 · `talkMentionOf` L2986 · `talkPlaylistName` L2991 · `talkMusicLabel` L2996 · `talkMusicEventText` L3008 · `localizeTalkEventText` L3027 · `finalizeTalkMessage` L3075 · `fromLiveTalk` L3098 · `fromHistoryItem` L3120 · `renderTalkNode` L3145 · `talksAtBottom` L3308 · `scrollTalksToBottom` L3313 · `scrollTalksToLatest` L3321 · `scrollTalksToEarliest` L3330 · `soundFxEnabled` L3353 · `knockSoundMuted` L3358 · `accountSoundEnabled` L3363 · `officialLoudness` L3373 · `sfxAudio` L3380 · `playSfx` L3393 · `preloadSfx` L3407 · `soundDedupeHit` L3419 · `isDuplicateNotificationSound` L3432 · `playTalkSound` L3466 · `applyTalkStatusToEl` L3505 · `onTalkStatus` L3536 · `addLiveTalk` L3546 · `onTalkEvent` L3570 · `isNarrowChatBar` L3574 · `bindMobileKeyboardViewport` L3581 · `syncMobileRailUi` L3647 · `markMobileAccountEntered` L3680 · `toggleMobileRailPinned` L3687 · `closeMobileRailOverlay` L3698 · `updateHistoryMeta` L3704 · `updateChatNewBtn` L3716 · `setUnreadNew` L3730 · `updateLoadOlderBtn` L3736 · `onLoadOlderClick` L3763 · `loadOlderTalks` L3768 · `nowHms` L3806 · `setTraysOpen` L3809 · `initTrays` L3825 · `setSideOpen` L3835 · `initSideDrawer` L3860 · `logLineSeverity` L3880 · `logErrorSignature` L3890 · `rebuildLogErrorGroups` L3897 · `renderLogErrors` L3914 · `updateTraysErrorBadges` L3985 · `setLogTab` L4002 · `resetLogState` L4013 · `updateTraysSummary` L4024 · `appendLogLine` L4040 · `firstImageUrlInText` L4070 · `updateComposerPlaceholder` L4087 · `autoGrowComposer` L4092 · `resetComposerAfterSubmit` L4109 · `showCommandFeedback` L4129 · `pumpSendQueue` L4151 · `sendChat` L4180 · `updateMediaButton` L4215 · `bindMediaBar` L4220 · `watchMusicSuppressed` L4295 · `npRoomLockWrite` L4301 · `npRoomLockGet` L4307 · `npRoomLockSet` L4326 · `npViewedRoomId` L4349 · `npViewedRoomName` L4357 · `npRoomObservationEntries` L4367 · `npLockedTargetState` L4407 · `npLockedObservation` L4446 · `npLockedActiveInfo` L4450 · `npLockedSongStillWanted` L4453 · `npAdoptLockedSong` L4460 · `npLockedStatusText` L4466 · `npLockPopoverFill` L4483 · `npLockPopoverPosition` L4490 · `npShowLockPopover` L4510 · `npHideLockPopover` L4521 · `npScheduleLockPopover` L4530 · `npRenderRoomLockButton` L4541 · `npMusicBoxText` L4569 · `onRoomNpEvent` L4604 · `npChoiceKey` L4644 · `npSongChoiceMap` L4647 · `npSongChoiceGet` L4663 · `npSongChoiceSet` L4668 · `npRememberEndedKey` L4679 · `npProbeDuration` L4686 · `npIsAlive` L4743 · `npViewedAliveForUi` L4765 · `npConsentSet` L4782 · `npSetConsent` L4791 · `npHasConsent` L4797 · `npAccountLabel` L4800 · `npActiveInfo` L4806 · `roomSyncedNpInfo` L4808 · `viewedNpInfo` L4828 · `artistText` L4829 · `songLabel` L4834 · `npInfo` L4840 · `npSameTrack` L4859 · `currentNp` L4869 · `npRawPosition` L4874 · `npPosition` L4880 · `npTimeExpired` L4887 · `npEnded` L4891 · `npFmt` L4911 · `loadNpAudio` L4915 · `updateNpTime` L4933 · `syncListenEnabled` L4940 · `setNpPlayButton` L4947 · `syncNpPlay` L4956 · `npAutoplayIfAlive` L4995 · `setNpRoomNowUi` L5015 · `npPlayViewedNow` L5044 · `npAdoptCurrentSong` L5063 · `npApplyLockedPlayback` L5085 · `npRenderLockedBar` L5121 · `npRequestUnlockAndPlayViewed` L5190 · `npToggleCurrentRoomLock` L5234 · `npOnRoomLockButtonClick` L5261 · `npUnlockCurrentRoomFromPopover` L5268 · `npSwitchToViewedSong` L5273 · `npSetIdleUi` L5304 · `updateNpBar` L5326 · `npTick` L5556 · `clampNpVolume` L5575 · `npSavedVolume` L5580 · `applyNpVolume` L5587 · `bindNpBar` L5599 · `uiDialogClose` L5741 · `uiDialogOpen` L5762 · `uiConfirm` L5810 · `uiPrompt` L5813 · `bindUiDialog` L5816 · `runModalCleanup` L5855 · `closeModal` L5860 · `openFormModal` L5868 · `openTextModal` L5884 · `optionsHtml` L5910 · `chkHtml` L5920 · `cfgModuleHead` L5925 · `cfgModule` L5932 · `featBar` L5936 · `whitelistToLines` L5945 · `combinedWhitelistToLines` L5954 · `parseWhitelistLines` L5957 · `parseCombinedWhitelist` L5974 · `buildAiBehaviorBars` L5988 · `buildFeatureBars` L6009 · `buildListSection` L6019 · `splitListText` L6034 · `aiTypeOptions` L6038 · `aiAddrPlaceholder` L6048 · `buildAiCardHtml` L6056 · `renderAiCards` L6090 · `collectAiCards` L6098 · `bindAiEditor` L6148 · `bindAiTabs` L6184 · `validateAiListForSave` L6198 · `readRulesPayload` L6216 · `readAiBehaviorPayload` L6256 · `collectAiPresetFromForm` L6292 · `renderAiPresetList` L6307 · `loadAiPresetsIntoDrawer` L6329 · `bindAiPresets` L6336 · `buildScheduleFields` L6388 · `readScheduleFieldsPayload` L6403 · `buildScheduleSection` L6422 · `buildBotCommandsFields` L6428 · `readCommandAliasesPayload` L6502 · `readCommandRepliesPayload` L6519 · `readCommandFailureRepliesPayload` L6537 · `readCommandWhitelistPayload` L6554 · `buildCommandWhitelistSection` L6568 · `buildCustomEventRuleHtml` L6581 · `buildCustomEventsFields` L6631 · `customEventRowField` L6651 · `syncCustomEventRuleSummary` L6656 · `syncCustomEventRuleRow` L6679 · `renderCustomEventRules` L6701 · `collectCustomEventRuleObjectsFromDom` L6718 · `collectCustomEventsFromForm` L6743 · `newCustomEventRule` L6757 · `bindCustomEvents` L6777 · `collectBotPresetFromForm` L6833 · `renderBotPresetList` L6856 · `loadBotPresetsIntoDrawer` L6887 · `bindBotPresets` L6894 · `buildBotPresetSection` L6947 · `buildBotConfigSection` L6962 · `buildRulesSection` L6994 · `updateUiEls` L7035 · `formatUpdateBranches` L7043 · `renderUpdateUi` L7050 · `loadUpdateStatusIntoDrawer` L7093 · `onCheckUpdateClick` L7104 · `stopUpdatePolling` L7129 · `startUpdatePolling` L7133 · `waitForUpdateRestart` L7144 · `onInstallUpdateClick` L7177 · `bindUpdateControls` L7225 · `buildConfigHtml` L7235 · `renderNickCapsules` L7346 · `addNicknames` L7363 · `bindNickCapsules` L7370 · `loadBanlistIntoDrawer` L7387 · `openConfig` L7401 · `readBotSectionPayload` L7562 · `resetBotAutoSave` L7582 · `renderBotAutoSaveStatus` L7601 · `scheduleBotAutoSave` L7634 · `flushBotAutoSave` L7651 · `bindBotAutoSave` L7712 · `flushPendingBotAutoSaves` L7746 · `syncBotSectionAfterSave` L7758 · `saveFeatureToggle` L7847 · `saveConfigModule` L7862 · `renderMusicDrawerFromState` L7955 · `musicLibNormText` L7989 · `musicKeyOf` L7992 · `isMusicFav` L7998 · `appendLibrarySongRow` L8003 · `renderMusicLibrary` L8039 · `switchMusicTab` L8056 · `toggleMusicFavorite` L8061 · `openMusicDrawer` L8075 · `musicSearch` L8081 · `renderMusicSongs` L8091 · `playSong` L8149 · `loungeDetailOn` L8166 · `loungeSortMode` L8170 · `nextLoungeSortMode` L8176 · `updateLoungeSortButton` L8181 · `loungeLangFilter` L8197 · `saveLoungeLangFilter` L8203 · `loungeLanguageName` L8208 · `loungeLanguageOptions` L8214 · `filterLoungeRooms` L8222 · `sortedLoungeRooms` L8228 · `updateLoungeLangButton` L8254 · `renderLoungeLangMenu` L8262 · `afterLoungeLangChange` L8306 · `toggleLoungeLangMenu` L8311 · `loungeTypeSymbols` L8318 · `formatRoomAge` L8326 · `renderLoungeRooms` L8341 · `openLoungeModal` L8470 · `loadLounge` L8483 · `openCreateRoomModal` L8497 · `aiAction` L8547 · `cycleComposeMode` L8555 · `showView` L8581 · `saveHostSettings` L8589 · `roomPresetRoomKey` L8656 · `roomPresetHostState` L8660 · `roomPresetTimeText` L8667 · `roomPresetPreview` L8674 · `roomPresetCurrentHtml` L8679 · `buildRoomPresetModalHtml` L8689 · `fillRoomPresetForm` L8710 · `updateRoomPresetCount` L8717 · `roomPresetMatchSig` L8725 · `setRoomPresetStatus` L8729 · `updateRoomPresetControls` L8736 · `setRoomPresetBusy` L8743 · `renderRoomPresetList` L8751 · `loadRoomPresets` L8801 · `bindRoomPresetModal` L8820 · `openRoomPresetsModal` L8863 · `syncRoomPresetUi` L8891 · `readRoomPresetForm` L8906 · `roomPresetConfirm` L8919 · `editRoomPresetInForm` L8928 · `saveRoomPresetFromModal` L8939 · `applyRoomPresetFromModal` L8980 · `deleteRoomPresetFromModal` L9046 · `init` L9074

## src/public/temp-log-viewer.js

- 顶层函数/箭头函数：`pad2` L47 · `dayKeyFromTs` L48 · `normalizeDayKey` L55 · `fmtDayKeyCN` L59 · `entryDayKey` L63 · `parseFallbackTs` L68 · `musicLabel` L76 · `normalizeEntry` L89 · `deriveRoomName` L162 · `parseTextLog` L173 · `parseLogData` L219 · `parseLogText` L255 · `deviceText` L259 · `deviceIcon` L264 · `readableOn` L269 · `hashColor` L276 · `colorOf` L283 · `fmtTime` L288 · `isNarrow` L298 · `stripExt` L301 · `tcKey` L306 · `normalizeSearchFilters` L307 · `hasActiveSearch` L317 · `entryMatchesFilters` L321 · `filterEntries` L343 · `readSavedSelection` L349 · `writeSavedSelection` L359 · `rememberedOptionIndex` L369 · `pickInitialRoomIndex` L386 · `cssText` L409 · `injectStyle` L609 · `injectButton` L618 · `ensureDom` L634 · `bindGlobal` L789 · `scrollViewerToLatest` L837 · `scrollViewerToEarliest` L845 · `onLoadOlderClick` L855 · `updateChatBar` L859 · `setRoomTitle` L909 · `clearMemory` L920 · `open` L940 · `close` L973 · `readFileText` L986 · `onFileChosen` L998 · `viewerFetchJson` L1019 · `currentPanelAccountId` L1030 · `currentPanelRoomId` L1033 · `viewerToast` L1042 · `escLogHtml` L1046 · `currentSavedSource` L1051 · `exportRoomLabel` L1056 · `isExportMenuOpen` L1060 · `isExportPickerOpen` L1063 · `closeExportMenu` L1066 · `syncExportMenuState` L1071 · `toggleExportMenu` L1089 · `triggerExportDownload` L1098 · `exportCurrentRoom` L1107 · `closeExportPicker` L1117 · `openExportPicker` L1122 · `roomOptionLabel` L1180 · `fillRoomSelect` L1184 · `syncDialogLoadButton` L1213 · `syncRoomSelectors` L1220 · `refreshRoomCatalog` L1227 · `loadRoomOption` L1297 · `onDialogLoadRoom` L1325 · `onRoomSwitchChosen` L1330 · `readSearchInputs` L1338 · `resetSearchInputs` L1347 · `scheduleSearchApply` L1355 · `clearSearchFilters` L1360 · `applySearch` L1364 · `showEntries` L1388 · `renderDateSepNode` L1424 · `refreshDateSeparators` L1436 · `buildChunk` L1450 · `renderInitial` L1463 · `loadOlder` L1490 · `renderEntry` L1511 · `initModule` L1634

## src/public/watch-mse.js

- 顶层函数/箭头函数：`abortError` L21 · `toUint8` L27 · `fourcc` L38 · `parseSidx` L47 · `mimeWithCodecs` L128 · `resolveTypes` L136 · `canPlay` L151 · `cleanUrls` L155 · `waitIdle` L165 · `appendBuffer` L177 · `removeBuffer` L189 · `DashMsePlayer` L201
- **`DashMsePlayer.prototype` 方法**：`_abortTrack` L230 · `_openMediaSource` L237 · `_fetchRange` L270 · `_prepareTrack` L306 · `_makeTrack` L324 · `_appendTrack` L338 · `_evictForQuota` L354 · `_evictOld` L363 · `_findSegmentIndex` L384 · `_isSegmentBuffered` L395 · `_resetTracks` L406 · `_scheduleSeekReset` L422 · `_failTrack` L434 · `_pumpTrack` L445 · `_tick` L481 · `start` L489 · `destroy` L529

## src/public/watch-together.js

- 顶层函数/箭头函数：`el` L152 · `loadQualityPrefs` L155 · `saveQualityPrefs` L170 · `loadDanmakuPrefs` L182 · `saveDanmakuPrefs` L196 · `loadAutoSyncPref` L203 · `saveAutoSyncPref` L211 · `syncWatchMusicHold` L219 · `wtNotify` L228 · `escHtml` L237 · `fmtTime` L242 · `fmtClock` L252 · `wtGet` L261 · `wtPost` L272 · `wtConfirm` L287 · `proxyUrl` L293 · `modalTemplate` L301 · `ensureModal` L438 · `setFloatPos` L459 · `restoreFloatPos` L475 · `activeVideoAspect` L485 · `syncVideoAspect` L491 · `resetVideoAspect` L509 · `floatMaxWidth` L515 · `floatMaxHeight` L531 · `setFloatWidth` L541 · `setFloatSize` L555 · `restoreFloatSize` L559 · `bindFloatResize` L569 · `bindFloatDrag` L616 · `loadWatchUiPrefs` L657 · `applySidebarUi` L663 · `setSideOpen` L673 · `applyPlaylistOpenUi` L679 · `setPlaylistOpen` L692 · `applyFavOpenUi` L698 · `setFavOpen` L711 · `setPickOpen` L719 · `wtLoadState` L732 · `updateToggleUi` L755 · `updateConfigUi` L765 · `updateTokenUi` L773 · `setConnState` L787 · `wtSaveConfig` L795 · `wtCheckHealth` L823 · `hashWantsOpen` L843 · `setHashOpen` L846 · `clearHashOpen` L852 · `readSessionMap` L859 · `sessionGet` L867 · `sessionKeyOf` L874 · `saveSession` L875 · `readDrrrContext` L898 · `readDrrrObservations` L949 · `watchLockRead` L990 · `watchLockSet` L1011 · `lockHasLocalObserver` L1029 · `lockObserverInfo` L1038 · `bindingKeyOf` L1047 · `setNoRoom` L1051 · `updateLockUi` L1059 · `wtSwitchLockToRoom` L1100 · `wtPromptSwitchToViewedRoom` L1117 · `setBindingHint` L1149 · `startContextPoll` L1157 · `stopContextPoll` L1163 · `enterDrrrBinding` L1167 · `wtSyncDrrrBinding` L1222 · `wtLeaveRoom` L1344 · `enterRoom` L1383 · `closeStream` L1428 · `cancelWatchReconnect` L1436 · `scheduleWatchReconnect` L1444 · `reconnectWatchSession` L1456 · `nudgeWatchReconnect` L1478 · `handleWatchStreamError` L1486 · `openStream` L1519 · `parseJson` L1599 · `syncHostFromMembers` L1605 · `canControl` L1616 · `updateBadges` L1622 · `renderMembersPanel` L1640 · `wtTransferWatchHost` L1730 · `updateRoomUi` L1755 · `updateControlsEnabled` L1790 · `updateSyncUi` L1812 · `updateDriftHint` L1837 · `updatePlayButtonLabel` L1916 · `wtRefreshWatchIdentity` L1931 · `submitState` L1942 · `mediaSourceKey` L1967 · `qualityPrefKey` L1973 · `biliCanonicalUrl` L1977 · `playlistTitleText` L1993 · `playlistUrlText` L2009 · `roomPlaylist` L2016 · `roomAutoNext` L2021 · `playlistKeysSig` L2026 · `nextPlaylistItem` L2034 · `parseSourceInput` L2049 · `finishPlaylistDrag` L2095 · `renderPlaylist` L2113 · `submitPlaylistChange` L2313 · `addInputToPlaylist` L2355 · `playPlaylistItem` L2394 · `removePlaylistItem` L2401 · `cleanFavoriteTitle` L2411 · `normalizeFavoriteDuration` L2419 · `favoriteBiliPage` L2425 · `normalizeFavoriteEntry` L2438 · `normalizeFavoritesList` L2478 · `loadFavorites` L2503 · `saveFavorites` L2517 · `isFavoriteVideo` L2521 · `favoriteToVideo` L2531 · `invalidateFavoriteUi` L2550 · `removeFavoriteAt` L2557 · `addFavorite` L2565 · `collectCurrentFavorite` L2597 · `addLinkFavorite` L2603 · `playFavoriteItem` L2619 · `addFavoriteToPlaylist` L2629 · `updateFavLinkBusyUi` L2649 · `favoritesSignature` L2658 · `renderFavorites` L2681 · `ensurePreloadHost` L2789 · `destroyPreloadSlot` L2802 · `destroyAllPreloads` L2824 · `setPreloadStatus` L2830 · `loadPreloadNative` L2838 · `preloadFallbackNative` L2897 · `createPreloadSlot` L2909 · `startPreloadSlot` L2945 · `localPlaybackRemaining` L3054 · `isLocalNearEndForPreload` L3064 · `isLocalInEndingSegment` L3075 · `computeNeededPreloads` L3087 · `updatePreloadsInner` L3112 · `refreshPreloads` L3131 · `clearPendingNextTimer` L3135 · `clearPendingNext` L3142 · `applyPendingNextNow` L3148 · `armPendingNextFallback` L3155 · `resetPlaylistUiState` L3164 · `setAutoSync` L3176 · `forceSyncToHost` L3201 · `wtApplyState` L3213 · `stopMedia` L3353 · `setOverlay` L3376 · `setSourceHint` L3383 · `setStage` L3387 · `isHlsUrl` L3393 · `renderQualitySelect` L3395 · `rememberBiliPages` L3424 · `renderPartSelect` L3445 · `updateDanmakuStatusUi` L3485 · `normalizeDanmakuItems` L3499 · `clearDanmakuCanvas` L3516 · `syncDanmakuForVideo` L3527 · `danmakuFont` L3590 · `syncDanmakuCanvasSize` L3594 · `ensureDanmakuLayout` L3612 · `lowerBoundDanmaku` L3655 · `drawDanmaku` L3665 · `danmakuFrame` L3724 · `startDanmakuLoop` L3730 · `stopDanmakuLoop` L3735 · `resolveBilibili` L3742 · `proxyBiliUrls` L3755 · `clearMseFailures` L3766 · `handleMseRuntimeError` L3776 · `syncEndedLatchAfterLoad` L3788 · `loadVideoFromState` L3797 · `applyVolume` L3972 · `serverNow` L3981 · `expectedPosition` L3983 · `seekBoth` L3991 · `tryPlay` L4000 · `stopVideoFrameKeepAlive` L4012 · `drawVideoFrameKeepAlive` L4024 · `syncVideoFrameKeepAlive` L4043 · `syncPlayer` L4053 · `userGesture` L4152 · `onMediaPlaying` L4163 · `updateTimeUi` L4176 · `startSyncTimer` L4192 · `stopSyncTimer` L4203 · `stopSyncTimers` L4206 · `startPingTimer` L4210 · `measureOffset` L4218 · `loadSourceFromInput` L4267 · `reloadBilibili` L4291 · `applyScrubPreview` L4301 · `scheduleScrubPreview` L4310 · `cancelScrubPreview` L4319 · `leaveAutoSyncForLocalAction` L4327 · `toggleLocalPlayback` L4334 · `bindUi` L4364 · `onMediaError` L4739 · `currentLocalTime` L4769 · `openModal` L4776 · `closeModal` L4817 · `init` L4835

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
| 1057 | `p === '/api/room/presets'` |
| 1122 | `req.method === 'GET' && p === '/api/banlist'` |
| 1128 | `req.method === 'POST' && p === '/api/banlist'` |
| 1150 | `req.method === 'GET' && p === '/api/music/search'` |
| 1162 | `req.method === 'POST' && p === '/api/music/play'` |
| 1178 | `req.method === 'POST' && p === '/api/music/fav'` |
| 1188 | `req.method === 'POST' && p === '/api/music/fm'` |
| 1203 | `req.method === 'POST' && p === '/api/music/config'` |
| 1223 | `req.method === 'GET' && p === '/api/export'` |
| 1241 | `req.method === 'POST' && p === '/api/view'` |

## 前端关键键与常量（src/public/app.js）

- localStorage 键：`CURRENT_ACCOUNT_KEY` = `drrr-ai-current-account`；`THEME_KEY` = `drrr-panel-theme`；`FONT_KEY` = `drrr-panel-font`；`TRAYS_KEY` = `drrr-trays-open`；`SIDE_KEY` = `drrr-side-open`；`LOUNGE_DETAIL_KEY` = `drrr-lounge-detail`；`LOUNGE_SORT_KEY` = `drrr-lounge-sort`；`LOUNGE_LANG_KEY` = `drrr-lounge-lang`；`NP_VOL_KEY` = `drrr-np-volume`；`NP_CONSENT_KEY` = `drrr-np-consent`；`NP_SWITCH_PREF_KEY` = `drrr-np-switch-pref`；`NP_SONG_CHOICES_KEY` = `drrr-np-song-choices`；`NP_ROOM_LOCK_KEY` = `drrr-np-room-lock`
- 全局状态 `S` 字段：`accounts`、`accountId`、`state`、`seenTalkKeys`、`oldestTs`、`olderCursor`、`hasMore`、`loadingOlder`、`es`、`historyReady`、`pendingTalks`、`roomLoading`、`showRoomSwitchHistory`、`roomLoadSeq`、`talkStatuses`、`fontFaces`、`fonts`、`nicknames`、`banlistDirty`、`hostEditing`、`hostSaving`、`musicSongs`、`fmEnabled`、`fmRoamEnabled`、`loungeRooms`、`dmTarget`、`composeSaving`、`avClickTimer`、`histSeq`、`dragAcctId`、`acctDragMoved`、`acctDragAt`、`acctLongPressAt`、`acctPendingRender`、`unreadNew`、`stickBottom`、`railFirstEntry`、`railPinned`、`railOverlay`、`selectedMember`
