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
| `src/lanshare.js` | 1071 |  |
| `src/music-library.js` | 176 | 收藏/历史音乐库条目规范化/迁移/去重纯函数（歌名+歌手身份、可选 ID 提示与 lastUrl 缓存） |
| `src/music.js` | 2829 | MusicManager：搜索/点歌/直链兜底/FM/专辑/播放确认 |
| `src/personal.js` | 31 | 个人化后端默认值（不要写死私人值） |
| `src/pow.js` | 267 | PoW 求解器与队列 |
| `src/presence.js` | 56 | PresenceDeduper 成员在场去重辅助 |
| `src/providers.js` | 281 | 多 AI Provider 适配（openai/anthropic/gemini/webhook/custom） |
| `src/server.js` | 1848 | PanelServer：HTTP 静态资源/API/SSE/配置保存/更新路由 |
| `src/store.js` | 90 | JSON 原子持久化 / 路径 / debouncedSaver |
| `src/talk.js` | 488 | talk 规范化 / 系统文案本地化 / 原生命令解析 / URL/mention 工具 |
| `src/updater.js` | 747 | 在线更新：GitHub 分支版本检查 / ZIP 解压 / 敏感信息复制 / 程序替换 |
| `src/watch-sync-server.js` | 1290 | 一起看视频独立同步服务：房间元数据/成员/SSE/聊天/时间接口与 DRRR 房间自动绑定（零依赖 CLI） |
| `src/watch.js` | 780 | 一起看视频本地桥接：data/watch.json 配置/同步服务转发/本机媒体代理/B 站解析 |
| `src/public/app.js` | 8759 | 面板前端纯 JS：状态/SSE/渲染/配置/音乐/更新 |
| `src/public/temp-log-viewer.js` | 1401 | 临时聊天记录查看器（独立模块） |
| `src/public/watch-together.js` | 2031 | 一起看视频前端独立模块（可拖动悬浮媒体框/正方形点播小框/跟随当前 DRRR 房间自动绑定/媒体同步） |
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

- **class `LanShareServer`** — L389

  `constructor` L403 · `_setPasswordCred` L434 · `_setCredential` L438 · `exportCredential` L448 · `_verifyPassword` L453 · `setPassword` L463 · `disablePassword` L471 · `passwordEnabled` L478 · `start` L482 · `stop` L522 · `status` L543 · `kickSession` L561 · `kickAll` L568 · `_log` L576 · `_url` L580 · `_resolveHost` L586 · `_originAllowed` L602 · `_json` L612 · `_sendLogin` L626 · `_cookies` L639 · `_clientIp` L641 · `_getSession` L647 · `_isAuthenticated` L657 · `_setSessionCookie` L662 · `_clearSessionCookie` L666 · `_isAllowed` L670 · `_postActionAllowed` L686 · `_handle` L710 · `_handleAuth` L764 · `_proxy` L814 · `_relayResponse` L861

- 顶层函数/箭头函数：`isSensitiveKey` L124 · `hashPassword` L139 · `redactJson` L146 · `redactWatchStatePayload` L169 · `generatePassword` L192 · `isPrivateIPv4` L201 · `isLoopbackIPv4` L212 · `isPrivateIPv6` L216 · `isAllowedBindAddress` L222 · `interfacePriority` L230 · `listPrivateAddresses` L239 · `parseCookies` L259 · `safeJsonStringify` L272 · `escapeHtml` L276 · `readBody` L280 · `buildLoginPage` L303 · `createLanShare` L965 · `parseCli` L971 · `cliHelp` L992 · `runCli` L1008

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

- **class `WatchBridge`** — L323

  `constructor` L332 · `_initLockedConfig` L346 · `_log` L366 · `_loadConfig` L370 · `_saveConfig` L401 · `_statePayload` L415 · `handle` L432 · `_handleConnect` L473 · `_proxySync` L503 · `_refererFor` L582 · `_handleProxy` L590 · `_pipeMedia` L609 · `_fetchJson` L663 · `_expandB23` L682 · `_handleResolve` L698

- 顶层函数/箭头函数：`safeJson` L57 · `cleanToken` L69 · `readBody` L73 · `readJson` L96 · `parseHttpUrl` L108 · `ipv4Parts` L120 · `isPrivateIPv4` L128 · `normalizeIpString` L145 · `isPrivateIp` L154 · `assertPublicUrl` L168 · `extractBvidFromText` L202 · `normMediaUrl` L208 · `qualityLabel` L215 · `parseBilibiliView` L220 · `pickDashAudio` L242 · `parseBilibiliPlayUrl` L252

## src/public/app.js

- 顶层函数/箭头函数：`$` L7 · `esc` L8 · `toast` L13 · `apiGet` L21 · `post` L31 · `accountUrl` L45 · `sleep` L50 · `normalizeComposeMode` L113 · `nextComposeMode` L118 · `composeModeFromState` L122 · `renderComposeModeButton` L127 · `savedThemeId` L175 · `applyTheme` L182 · `renderThemePicker` L195 · `legacyIdbOpen` L221 · `legacyIdbAll` L233 · `legacyIdbDelete` L243 · `arrayBufferToBase64` L253 · `legacyFontBuffer` L262 · `sniffFontExt` L268 · `fetchFontBuffer` L277 · `registerFontFace` L282 · `migrateLegacyFonts` L291 · `loadImportedFonts` L320 · `currentFontSettings` L361 · `applyFontSettings` L373 · `renderFontList` L393 · `bindAppearance` L457 · `avatarShadowFor` L630 · `avatarPaletteOf` L636 · `avatarGradientOf` L644 · `normMode` L657 · `accountById` L661 · `accountLabelOf` L664 · `hexToRgb` L670 · `rgbHex` L675 · `pickHex` L678 · `watermarkColor` L683 · `themeBgHex` L689 · `normalizeBg` L696 · `applyChatBackground` L716 · `applyChatBgForCurrentAccount` L743 · `applyAccounts` L749 · `loadAccounts` L757 · `markAccountRead` L763 · `finishAccountDrag` L772 · `bindAccountDrag` L803 · `replayAcctPop` L836 · `renderAccounts` L843 · `closeCtxMenu` L952 · `openCtxMenu` L956 · `openAccountMenu` L982 · `toggleAccountSound` L1007 · `openAvatarPaletteModal` L1022 · `openBackgroundModal` L1204 · `setAccountMode` L1306 · `renameAccount` L1314 · `removeAccount` L1324 · `openAddAccountModal` L1337 · `switchAccount` L1376 · `updateDmChip` L1396 · `clearDmTarget` L1408 · `enterDm` L1412 · `insertMention` L1421 · `chatQuoteEnabled` L1441 · `formatQuoteLines` L1450 · `insertQuoteIntoComposer` L1457 · `quoteTalkFromBubble` L1482 · `handleChatQuoteCopy` L1511 · `hideMentionPopup` L1534 · `mentionQueryAtCaret` L1544 · `mentionMembers` L1560 · `positionMentionPopup` L1587 · `paintMentionActive` L1607 · `updateMentionPopup` L1618 · `chooseMention` L1676 · `moveMentionActive` L1692 · `imeNowMs` L1704 · `bindImeGuard` L1707 · `imeEventComposing` L1715 · `imeEnterAction` L1725 · `bindMentionPopup` L1732 · `resetMsgHistory` L1789 · `rememberSelfTalkText` L1794 · `collectOwnMessageHistory` L1799 · `setComposerHistoryValue` L1824 · `composerHistoryUp` L1832 · `composerHistoryDown` L1848 · `canStartComposerHistory` L1865 · `resetTalkViewOnly` L1874 · `resetViewState` L1895 · `connectSoundStream` L1911 · `connectStream` L1930 · `clearRoomLoading` L2041 · `renderRoomSwitchPlaceholder` L2046 · `finishRoomHistoryLoad` L2072 · `loadHistory` L2078 · `refreshState` L2128 · `onState` L2136 · `hostEditingIn` L2234 · `renderTopRoom` L2238 · `renderRoomInfo` L2257 · `beginHostEdit` L2296 · `memberAction` L2367 · `copyText` L2379 · `fallbackCopy` L2387 · `renderHostOptions` L2395 · `renderMembers` L2409 · `isMobileSideLayout` L2520 · `deviceText` L2533 · `deviceIcon` L2539 · `fmtTalkTime` L2544 · `dayKeyOfTs` L2553 · `fmtChatDate` L2561 · `renderDateSep` L2568 · `refreshDateSeparators` L2579 · `colorForUser` L2593 · `readableOn` L2606 · `recolorChatNames` L2614 · `trimUrlTail` L2644 · `isImageUrl` L2663 · `appendChatTextInline` L2679 · `appendChatText` L2728 · `isSysNameBoundary` L2761 · `isRealSysName` L2764 · `resolveSysUserInfo` L2769 · `collectSysActors` L2797 · `ensureSysUserCard` L2823 · `closeSysUserCard` L2852 · `showSysUserCard` L2860 · `toggleSysUserCard` L2907 · `makeSysUserNameEl` L2911 · `appendInteractiveSysText` L2932 · `talkNameOf` L2977 · `talkMentionOf` L2983 · `talkPlaylistName` L2988 · `talkMusicLabel` L2993 · `talkMusicEventText` L3005 · `localizeTalkEventText` L3024 · `finalizeTalkMessage` L3072 · `fromLiveTalk` L3095 · `fromHistoryItem` L3117 · `renderTalkNode` L3142 · `talksAtBottom` L3305 · `scrollTalksToBottom` L3310 · `scrollTalksToLatest` L3318 · `scrollTalksToEarliest` L3327 · `soundFxEnabled` L3350 · `knockSoundMuted` L3355 · `accountSoundEnabled` L3360 · `officialLoudness` L3370 · `sfxAudio` L3377 · `playSfx` L3390 · `preloadSfx` L3404 · `soundDedupeHit` L3416 · `isDuplicateNotificationSound` L3429 · `playTalkSound` L3463 · `applyTalkStatusToEl` L3502 · `onTalkStatus` L3533 · `addLiveTalk` L3543 · `onTalkEvent` L3567 · `isNarrowChatBar` L3571 · `bindMobileKeyboardViewport` L3578 · `syncMobileRailUi` L3644 · `markMobileAccountEntered` L3677 · `toggleMobileRailPinned` L3684 · `closeMobileRailOverlay` L3695 · `updateHistoryMeta` L3701 · `updateChatNewBtn` L3713 · `setUnreadNew` L3727 · `updateLoadOlderBtn` L3733 · `onLoadOlderClick` L3760 · `loadOlderTalks` L3765 · `nowHms` L3803 · `setTraysOpen` L3806 · `initTrays` L3821 · `setSideOpen` L3829 · `initSideDrawer` L3854 · `updateTraysSummary` L3865 · `appendLogLine` L3879 · `firstImageUrlInText` L3893 · `updateComposerPlaceholder` L3910 · `autoGrowComposer` L3915 · `resetComposerAfterSubmit` L3932 · `showCommandFeedback` L3952 · `pumpSendQueue` L3974 · `sendChat` L4003 · `updateMediaButton` L4038 · `bindMediaBar` L4043 · `exportLog` L4067 · `npRoomLockWrite` L4177 · `npRoomLockGet` L4183 · `npRoomLockSet` L4202 · `npViewedRoomId` L4225 · `npViewedRoomName` L4233 · `npRoomObservationEntries` L4243 · `npLockedTargetState` L4283 · `npLockedObservation` L4322 · `npLockedActiveInfo` L4326 · `npLockedSongStillWanted` L4329 · `npAdoptLockedSong` L4336 · `npLockedStatusText` L4342 · `npLockPopoverFill` L4359 · `npLockPopoverPosition` L4366 · `npShowLockPopover` L4386 · `npHideLockPopover` L4397 · `npScheduleLockPopover` L4406 · `npRenderRoomLockButton` L4417 · `npMusicBoxText` L4445 · `onRoomNpEvent` L4480 · `npChoiceKey` L4520 · `npSongChoiceMap` L4523 · `npSongChoiceGet` L4539 · `npSongChoiceSet` L4544 · `npRememberEndedKey` L4555 · `npProbeDuration` L4562 · `npIsAlive` L4619 · `npViewedAliveForUi` L4641 · `npConsentSet` L4658 · `npSetConsent` L4667 · `npHasConsent` L4673 · `npAccountLabel` L4676 · `npActiveInfo` L4682 · `roomSyncedNpInfo` L4684 · `viewedNpInfo` L4704 · `artistText` L4705 · `songLabel` L4710 · `npInfo` L4716 · `npSameTrack` L4735 · `currentNp` L4745 · `npRawPosition` L4750 · `npPosition` L4756 · `npTimeExpired` L4763 · `npEnded` L4767 · `npFmt` L4787 · `loadNpAudio` L4791 · `updateNpTime` L4809 · `syncListenEnabled` L4816 · `setNpPlayButton` L4823 · `syncNpPlay` L4832 · `npAutoplayIfAlive` L4871 · `setNpRoomNowUi` L4891 · `npPlayViewedNow` L4920 · `npAdoptCurrentSong` L4939 · `npApplyLockedPlayback` L4961 · `npRenderLockedBar` L4997 · `npRequestUnlockAndPlayViewed` L5066 · `npToggleCurrentRoomLock` L5110 · `npOnRoomLockButtonClick` L5137 · `npUnlockCurrentRoomFromPopover` L5144 · `npSwitchToViewedSong` L5149 · `updateNpBar` L5174 · `npTick` L5363 · `clampNpVolume` L5382 · `npSavedVolume` L5387 · `applyNpVolume` L5394 · `bindNpBar` L5406 · `uiDialogClose` L5541 · `uiDialogOpen` L5562 · `uiConfirm` L5610 · `uiPrompt` L5613 · `bindUiDialog` L5616 · `runModalCleanup` L5655 · `closeModal` L5660 · `openFormModal` L5666 · `openTextModal` L5677 · `optionsHtml` L5701 · `chkHtml` L5711 · `cfgModuleHead` L5716 · `cfgModule` L5723 · `featBar` L5727 · `whitelistToLines` L5736 · `combinedWhitelistToLines` L5745 · `parseWhitelistLines` L5748 · `parseCombinedWhitelist` L5765 · `buildAiBehaviorBars` L5779 · `buildFeatureBars` L5800 · `buildListSection` L5810 · `splitListText` L5825 · `aiTypeOptions` L5829 · `aiAddrPlaceholder` L5839 · `buildAiCardHtml` L5847 · `renderAiCards` L5881 · `collectAiCards` L5889 · `bindAiEditor` L5939 · `bindAiTabs` L5975 · `validateAiListForSave` L5989 · `readRulesPayload` L6007 · `readAiBehaviorPayload` L6047 · `collectAiPresetFromForm` L6083 · `renderAiPresetList` L6098 · `loadAiPresetsIntoDrawer` L6120 · `bindAiPresets` L6127 · `buildScheduleFields` L6179 · `readScheduleFieldsPayload` L6194 · `buildScheduleSection` L6213 · `buildBotCommandsFields` L6219 · `readCommandAliasesPayload` L6293 · `readCommandRepliesPayload` L6310 · `readCommandFailureRepliesPayload` L6328 · `readCommandWhitelistPayload` L6345 · `buildCommandWhitelistSection` L6359 · `buildCustomEventRuleHtml` L6372 · `buildCustomEventsFields` L6422 · `customEventRowField` L6442 · `syncCustomEventRuleSummary` L6447 · `syncCustomEventRuleRow` L6470 · `renderCustomEventRules` L6492 · `collectCustomEventRuleObjectsFromDom` L6509 · `collectCustomEventsFromForm` L6534 · `newCustomEventRule` L6548 · `bindCustomEvents` L6568 · `collectBotPresetFromForm` L6624 · `renderBotPresetList` L6647 · `loadBotPresetsIntoDrawer` L6678 · `bindBotPresets` L6685 · `buildBotPresetSection` L6738 · `buildBotConfigSection` L6753 · `buildRulesSection` L6785 · `updateUiEls` L6826 · `formatUpdateBranches` L6834 · `renderUpdateUi` L6841 · `loadUpdateStatusIntoDrawer` L6884 · `onCheckUpdateClick` L6895 · `stopUpdatePolling` L6920 · `startUpdatePolling` L6924 · `waitForUpdateRestart` L6935 · `onInstallUpdateClick` L6968 · `bindUpdateControls` L7016 · `buildConfigHtml` L7026 · `renderNickCapsules` L7137 · `addNicknames` L7154 · `bindNickCapsules` L7161 · `loadBanlistIntoDrawer` L7178 · `openConfig` L7192 · `readBotSectionPayload` L7353 · `resetBotAutoSave` L7373 · `renderBotAutoSaveStatus` L7392 · `scheduleBotAutoSave` L7425 · `flushBotAutoSave` L7442 · `bindBotAutoSave` L7503 · `flushPendingBotAutoSaves` L7537 · `syncBotSectionAfterSave` L7549 · `saveFeatureToggle` L7638 · `saveConfigModule` L7653 · `renderMusicDrawerFromState` L7746 · `musicLibNormText` L7780 · `musicKeyOf` L7783 · `isMusicFav` L7789 · `appendLibrarySongRow` L7794 · `renderMusicLibrary` L7830 · `switchMusicTab` L7847 · `toggleMusicFavorite` L7852 · `openMusicDrawer` L7866 · `musicSearch` L7872 · `renderMusicSongs` L7882 · `playSong` L7940 · `loungeDetailOn` L7957 · `loungeSortMode` L7961 · `nextLoungeSortMode` L7967 · `updateLoungeSortButton` L7972 · `loungeLangFilter` L7988 · `saveLoungeLangFilter` L7994 · `loungeLanguageName` L7999 · `loungeLanguageOptions` L8005 · `filterLoungeRooms` L8013 · `sortedLoungeRooms` L8019 · `updateLoungeLangButton` L8045 · `renderLoungeLangMenu` L8053 · `afterLoungeLangChange` L8097 · `toggleLoungeLangMenu` L8102 · `loungeTypeSymbols` L8109 · `formatRoomAge` L8117 · `renderLoungeRooms` L8132 · `openLoungeModal` L8261 · `loadLounge` L8274 · `openCreateRoomModal` L8288 · `aiAction` L8338 · `cycleComposeMode` L8346 · `showView` L8372 · `saveHostSettings` L8380 · `init` L8441

## src/public/temp-log-viewer.js

- 顶层函数/箭头函数：`viewerAtBottom` L715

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
