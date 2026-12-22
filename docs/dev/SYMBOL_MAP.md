# Denpara 符号索引（自动生成）

> 由 `tools/refresh-symbol-map.js` 扫描当前源码生成，**不要手改**；修改代码后重新运行工具即可。
> 行号只用于快速定位；文件变化后优先按符号名搜索。项目内命令：`node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md`。

## 文件概览

| 文件 | 行数 | 职责 |
|---|---:|---|
| `index.js` | 66 | 启动入口：加载配置 → AccountManager → PanelServer → startAll |
| `watchdog.js` | 199 | 守护进程：健康检查/崩溃重启/回房/单实例锁 |
| `src/accounts.js` | 2862 | AccountRuntime（账号运行时）+ AccountManager（多账号管理） |
| `src/ai.js` | 1908 | AIBrain：消息处理 / AI 对话 / 发送 / 记忆日结 / 指令 / 定时播报 |
| `src/banlist.js` | 343 | BanList 黑名单 + BanEnforcer 安保 |
| `src/colors.js` | 297 | 名字颜色映射与持久化 |
| `src/config.js` | 388 | 配置默认值 / deepMerge / 账号规范化 |
| `src/conn.js` | 407 | Socket.IO 实时连接封装（new-talk/rewind/控制事件） |
| `src/drrr.js` | 1071 | DRRR HTTP 客户端：登录/进房/大厅/发言/管理/房间设置/会话 |
| `src/hanconv.js` | 65 | 简繁转换 |
| `src/music.js` | 2477 | MusicManager：搜索/点歌/直链兜底/FM/专辑/播放确认 |
| `src/personal.js` | 27 | 个人化后端默认值（不要写死私人值） |
| `src/pow.js` | 267 | PoW 求解器与队列 |
| `src/presence.js` | 56 | PresenceDeduper 成员在场去重辅助 |
| `src/providers.js` | 281 | 多 AI Provider 适配（openai/anthropic/gemini/webhook/custom） |
| `src/server.js` | 1330 | PanelServer：HTTP 静态资源/API/SSE/配置保存/更新路由 |
| `src/store.js` | 90 | JSON 原子持久化 / 路径 / debouncedSaver |
| `src/talk.js` | 488 | talk 规范化 / 系统文案本地化 / 原生命令解析 / URL/mention 工具 |
| `src/updater.js` | 747 | 在线更新：GitHub 分支版本检查 / ZIP 解压 / 敏感信息复制 / 程序替换 |
| `src/public/app.js` | 6872 | 面板前端纯 JS：状态/SSE/渲染/配置/音乐/更新 |
| `src/public/temp-log-viewer.js` | 1362 | 临时聊天记录查看器（独立模块） |
| `src/public/avatar-palettes.js` | 143 | 头像配色预设 |

## index.js

- 顶层函数/箭头函数：`consoleLine` L11 · `main` L16

## watchdog.js

- 顶层函数/箭头函数：`sleep` L26 · `log` L28 · `archiveLog` L35 · `rememberRoom` L49 · `recallRoom` L61 · `getState` L68 · `joinRoom` L76 · `hasExited` L88 · `startClient` L92 · `mainLoop` L110

## src/accounts.js

- **class `AccountRuntime`** — L232

  `constructor` L240 · `_loadRoomLogs` L426 · `_saveChatIndexNow` L456 · `_scheduleSaveChatIndex` L466 · `_onChatLogPushed` L475 · `_roomBucketKey` L488 · `_ensureRoomBucket` L494 · `_activateRoomBucket` L525 · `_pushRoomSwitchLog` L552 · `_beginRoomHistoryGate` L569 · `_appendSelfJoinLog` L603 · `_finalizeRoomHistory` L632 · `_historyGateActive` L650 · `_bufferLiveTalk` L655 · `_bumpUnread` L666 · `listHistoryRooms` L680 · `_logLine` L699 · `emit` L706 · `pushState` L711 · `_applyRoomMetaPatchToRoom` L716 · `_applyRoomMetaPatch` L753 · `_roomMetaPatchFromTalk` L767 · `colorRoomId` L789 · `roomKey` L797 · `_annotateTalk` L801 · `pushSelfMusicShare` L813 · `_recordMusicPlay` L866 · `_recordNpHistory` L896 · `addMusicFavorite` L915 · `removeMusicFavorite` L939 · `toTalk` L950 · `setMode` L962 · `_goFull` L1007 · `_goOffline` L1018 · `_newestTalkTime` L1038 · `_wakeLoop` L1048 · `_sleep` L1053 · `start` L1071 · `stop` L1079 · `destroy` L1088 · `requestRelogin` L1090 · `findRoomIdByName` L1102 · `_afterEnterRoom` L1109 · `joinConfiguredRoom` L1132 · `_joinRoomShared` L1159 · `manualJoin` L1183 · `manualLeave` L1215 · `nativeLeave` L1228 · `rememberTalkId` L1240 · `_rememberUser` L1251 · `_findKnownUser` L1274 · `_mergeKnownUser` L1284 · `_enrichTalkUsers` L1302 · `_acceptOwnNativeEcho` L1328 · `_presenceFamily` L1343 · `_presenceSubject` L1351 · `_markPresence` L1363 · `_presenceStateMap` L1369 · `_presenceSubjectKeys` L1381 · `_getPresenceState` L1390 · `_setPresenceState` L1400 · `_reconcilePresenceStates` L1408 · `_syncRoomUsersFromPresence` L1431 · `diffUsers` L1464 · `processTalk` L1478 · `_enrichMusicTalk` L1579 · `_loadRoomHistory` L1612 · `handleSocketTalk` L1681 · `handleSocketRewind` L1709 · `handleSocketControl` L1722 · `ensureSocket` L1774 · `pollOnce` L1792 · `_loginShared` L1955 · `_ensureLoggedIn` L1979 · `_ensureInRoom` L2001 · `_isActive` L2056 · `_onlineStep` L2058 · `_handleLoopError` L2077 · `_runLoop` L2109 · `_mapLogEntry` L2125 · `formatLogEntry` L2157 · `_resolveHistoryBucket` L2160 · `recentHistory` L2176 · `getHistory` L2183 · `exportText` L2214 · `exportRich` L2251 · `snapshot` L2318

- **class `AccountManager`** — L2485

  `constructor` L2489 · `accountDataDir` L2501 · `load` L2504 · `_normalizeRoot` L2525 · `_migrateLegacy` L2543 · `saveConfig` L2571 · `setPanel` L2580 · `broadcast` L2582 · `pushState` L2586 · `accountsChanged` L2591 · `applyRoomMetaChange` L2602 · `listAccounts` L2620 · `reorderAccounts` L2648 · `markRead` L2664 · `setBackground` L2674 · `setAvatarPalette` L2685 · `setAccountSoundEffects` L2698 · `syncRoomNp` L2710 · `rememberMusicShare` L2738 · `findMusicShare` L2758 · `getRuntime` L2778 · `getAccountConfig` L2780 · `initRuntimes` L2783 · `_createRuntime` L2787 · `startAll` L2798 · `addAccount` L2803 · `removeAccount` L2831 · `setMode` L2843 · `stopAll` L2851

- 顶层函数/箭头函数：`sleep` L25 · `nowTimeStr` L39 · `dayKeyOfLog` L44 · `fmtDayKeyCN` L56 · `makeId` L61 · `normMusicName` L66 · `npSigOf` L76 · `npTimeOf` L80 · `musicEntryKey` L85 · `copyIfMissing` L93 · `roomLogFileName` L103 · `normalizeMode` L114 · `mapLogEntry` L120 · `isSyntheticChatLogEntry` L152 · `chatLogTs` L156 · `sortChatLogSegments` L162 · `mergeHistoryEntriesIntoChatLogs` L182 · `normalizeChatLogHistoryOrder` L205

## src/ai.js

- **class `AIBrain`** — L53

  `constructor` L60 · `cfg` L122 · `aiEnabled` L123 · `profile` L124 · `whitelist` L125 · `isWhitelisted` L130 · `resetInterjectActivity` L136 · `_activityFactor` L161 · `masterTripcodes` L179 · `_roleLabelFrom` L184 · `_aiReplyAllowed` L192 · `_canReplyNow` L203 · `isMaster` L218 · `_configuredAis` L233 · `_activeAis` L250 · `_primaryAi` L253 · `_splitSystemMessages` L261 · `_chatOnce` L275 · `_limitReply` L312 · `_handleMasterCommand` L321 · `_handoverHost` L354 · `_roomSetting` L381 · `_handleBanCommand` L412 · `_showBanList` L487 · `_roomBanned` L501 · `_resolveIdentity` L518 · `_lookupId` L552 · `enforceBanlist` L595 · `_execDevCommand` L600 · `saveConfigNow` L620 · `logLine` L627 · `setThought` L634 · `_isSpaceBroadcast` L641 · `_collapseSpaceBroadcasts` L646 · `pushChatLog` L669 · `setChatLogTarget` L717 · `markExtraDirty` L725 · `startSavers` L730 · `stopSavers` L735 · `saveMemoryNow` L739 · `_rememberEvent` L742 · `_myNames` L752 · `_mentionsMe` L766 · `_cleanIncoming` L772 · `handleTalk` L779 · `_guardState` L998 · `_guard` L1004 · `_executeGuardAction` L1026 · `_recordLeave` L1045 · `_checkRejoin` L1049 · `_queueAsk` L1061 · `_processQueue` L1074 · `_bufferChatMessage` L1086 · `getChatApiUrl` L1107 · `apiFetch` L1114 · `askAPI` L1140 · `_buildPrompt` L1236 · `_triggerBackgroundUpdates` L1250 · `_summarizeIfNeeded` L1288 · `_welcome` L1312 · `_farewell` L1344 · `_cleanReply` L1373 · `splitReply` L1383 · `sendSplitMessage` L1409 · `_selfProfile` L1422 · `_dropPendingNative` L1439 · `claimNativeEcho` L1448 · `_sendNativeCommand` L1471 · `sendAsBot` L1522 · `sendMeAsBot` L1600 · `_renderSchedule` L1623 · `_nextScheduleAt` L1637 · `checkHourlyBroadcast` L1650 · `diaryTime` L1681 · `hasDiary` L1693 · `_replaceDated` L1698 · `_chatLogDates` L1706 · `_buildDayTranscript` L1719 · `triggerDailySummary` L1750 · `checkMissingDiaries` L1833 · `checkMissingDiariesIfDue` L1862 · `checkDailySummary` L1882 · `clearMemory` L1894

- **class `DrrrAIError`** — L1905
- 顶层函数/箭头函数：`resolveAlias` L31 · `escapeHtml` L45 · `nowTime` L49 · `nowDate` L50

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

- 顶层函数/箭头函数：`normalizeAvatarPalette` L11 · `normalizeAccountMode` L17 · `defaultAccountInfo` L22 · `defaultRoom` L26 · `defaultMusic` L31 · `defaultBackground` L36 · `normalizeHex` L48 · `normalizeComposeMode` L56 · `nextComposeMode` L61 · `normalizeBackground` L67 · `defaultBotAI` L91 · `defaultChatAI` L133 · `normalizeAiEntry` L148 · `normalizeAiList` L170 · `normalizeStringList` L190 · `defaultBotAccount` L200 · `defaultChatAccount` L217 · `defaultRootConfig` L233 · `deepMerge` L242 · `normalizeAccountConfig` L264

## src/conn.js

- **class `DrrrSocket`** — L16

  `constructor` L24 · `_t` L48 · `start` L51 · `stop` L65 · `updateLastTime` L75 · `_loop` L80 · `_wsSession` L108 · `_session` L224 · `_open` L253 · `_poll` L269 · `_send` L284 · `_req` L295 · `_handle` L307 · `_dispatch` L353


## src/drrr.js

- **class `DrrrError`** — L58

  `constructor` L59

- **class `CookieJar`** — L66

  `constructor` L67 · `absorb` L68 · `header` L80 · `hasSession` L83 · `clear` L84

- **class `DrrrClient`** — L87

  `constructor` L97 · `_sessionIdentity` L116 · `saveSession` L127 · `restoreSession` L154 · `setDevice` L179 · `_fetch` L186 · `_text` L201 · `_parseHomeChallenge` L204 · `login` L227 · `_loginRound` L262 · `ensureSession` L370 · `loungeJSON` L378 · `getLoungeChallenge` L401 · `joinRoom` L412 · `createRoom` L476 · `leaveRoom` L513 · `roomJSON` L522 · `_sentAlready` L551 · `_postRoom` L583 · `playMusic` L638 · `sendMessage` L674 · `noteSelfEcho` L691 · `_normSendText` L705 · `_nativeEchoMatches` L712 · `_sentCount` L722 · `_waitForSent` L760 · `_sendRetryAfterMs` L780 · `_sendMessageReliable` L798 · `sendMe` L919 · `kick` L925 · `ban` L926 · `unban` L927 · `handover` L928 · `unbanUser` L933 · `updateRoom` L945 · `_mod` L1039 · `findUser` L1060 · `currentRoom` L1067

- 顶层函数/箭头函数：`normalizeDevice` L43 · `isTransientNetworkError` L49

## src/hanconv.js

- 顶层函数/箭头函数：`convert` L45 · `toTraditional` L49 · `toSimplified` L50 · `variants` L55

## src/music.js

- **class `MusicManager`** — L1480

  `constructor` L1481 · `_notify` L1512 · `cfg` L1519 · `_allowSongRequest` L1525 · `fmStatus` L1543 · `_thirdPartyEnabled` L1551 · `_playOfficialOnly` L1556 · `play` L1600 · `_playCandidates` L1764 · `_currentNp` L1814 · `_cachedNp` L1822 · `_npSig` L1827 · `_npMatches` L1833 · `_confirmPlay` L1845 · `_findQqEquivalents` L1866 · `_onPlayed` L1870 · `_schedule` L1902 · `_fmNext` L1909 · `startFm` L1937 · `stopFm` L1952 · `quickPlayAlbum` L1968 · `_startAlbumTimer` L2004 · `_stopAlbumTimer` L2011 · `_saveAlbumState` L2016 · `_loadAlbumState` L2032 · `_clearAlbumState` L2036 · `resumeAlbum` L2041 · `stopAlbum` L2068 · `_albumIsOther` L2081 · `_albumPlayNext` L2088 · `_albumTick` L2148 · `handleChat` L2185 · `quickPlay` L2240 · `_quickPlayInner` L2250 · `nowPlaying` L2458

- 顶层函数/箭头函数：`stripEm` L32 · `baseName` L35 · `normText` L40 · `jget` L48 · `cleanKeyword` L57 · `tokenize` L65 · `isVersionToken` L77 · `looksLikeVersion` L82 · `splitArtists` L92 · `nameConsistent` L99 · `variantTag` L109 · `versionConsistent` L117 · `artistConsistent` L125 · `charOverlap` L133 · `songPop` L143 · `buildArtistIndex` L150 · `buildTitleStats` L159 · `candidateKey` L177 · `artistContains` L183 · `queryTitleRelated` L192 · `stripOriginalIntent` L213 · `queryWantsOriginal` L217 · `queryWantsVariant` L221 · `isCoverTitle` L227 · `isLiveOrAccompaniment` L232 · `queryWantsLive` L239 · `wantsCover` L243 · `titleCore` L249 · `matchInfo` L258 · `scoreMatch` L408 · `qqSearchSongsRaw` L413 · `qqSongToStandard` L420 · `resolveQQAnonymous` L437 · `resolveQQ` L470 · `normalizeNeteaseSong` L493 · `detailCacheGet` L526 · `detailCacheSet` L533 · `applyDetail` L542 · `fetchSongDetails` L577 · `enrichSongs` L601 · `getNeteaseDuration` L637 · `cachedProbe` L647 · `cacheProbe` L655 · `checkOuterUrl` L665 · `anonymousUrlProbe` L703 · `probeNetease` L730 · `resolveNetease` L767 · `probeAudioUrl` L778 · `normalizeAudioUrl` L815 · `resolveIcu` L823 · `icuCandidates` L869 · `resolveGd` L877 · `gdCandidates` L921 · `neCacheGet` L937 · `neCacheSet` L944 · `searchNeteaseDirect` L952 · `searchNetease` L986 · `searchAlbums` L999 · `normalizeAlbumSong` L1038 · `getAlbumTracks` L1051 · `searchQQ` L1082 · `searchSongsPage` L1089 · `rankSongs` L1106 · `pickNeteaseCandidates` L1127 · `qqEquivalentCandidates` L1142 · `findQqEquivalents` L1161 · `findNeteaseByArtist` L1183 · `filterArtistMatches` L1238 · `parseProxyStr` L1253 · `queryWinSystemProxy` L1261 · `getProxyAddr` L1275 · `proxiedGet` L1287 · `pickFromPool` L1322 · `artistOverlap` L1331 · `searchPlaylists` L1340 · `getPlaylistTracks` L1345 · `getPlaylistSimilar` L1352 · `getFmNextSong` L1391 · `neteaseOuterUrl` L1477 · `qqPageUrl` L1478

## src/pow.js

- 顶层函数/箭头函数：`sha256hex` L12 · `_validate` L16 · `defaultThreads` L28 · `solvePoW` L39 · `enqueuePow` L93 · `pumpPowQueue` L114 · `runPowJob` L142 · `solvePoWAsync` L156 · `buildAnswer` L256

## src/presence.js

- **class `PresenceDeduper`** — L7

  `constructor` L12 · `_key` L18 · `isDuplicate` L25 · `mark` L32 · `forget` L45 · `clear` L50


## src/providers.js

- 顶层函数/箭头函数：`expandEnv` L13 · `requestJson` L30 · `contentToText` L51 · `appendPath` L64 · `getPath` L71 · `renderTemplate` L82 · `hasHeader` L99 · `openaiChat` L103 · `anthropicChat` L131 · `geminiChat` L170 · `webhookChat` L208 · `loadCustomAdapter` L250 · `callProvider` L263

## src/server.js

- **class `PanelServer`** — L19

  `constructor` L26 · `start` L42 · `broadcast` L54 · `broadcastAll` L76 · `isWatched` L84 · `_json` L91 · `_body` L97 · `_spawnUpdateRestartHelper` L110 · `_exitForUpdate` L151 · `_static` L161 · `_fontsDir` L185 · `_fontsManifestFile` L188 · `_loadFontsManifest` L191 · `_saveFontsManifest` L203 · `_fontListPublic` L206 · `_fontFamilyId` L209 · `_rt` L217 · `_route` L224 · `_presetsFile` L970 · `_loadAiPresets` L974 · `_saveAiPresets` L979 · `_presetSummary` L983 · `_preparePresetAi` L1002 · `_applySave` L1080


## src/store.js

- 顶层函数/箭头函数：`ensureDir` L14 · `resolveFile` L17 · `accountDir` L23 · `legacyDataDir` L29 · `loadJSONFile` L31 · `saveJSONFile` L40 · `loadJSON` L53 · `saveJSON` L59 · `debouncedSaver` L65

## src/talk.js

- 顶层函数/箭头函数：`nameOf` L7 · `normalizeUserRef` L19 · `parseDrrrCommand` L47 · `mentionOf` L67 · `musicArtistText` L74 · `musicDisplayLabel` L85 · `playlistNameOf` L95 · `trimUrlTail` L102 · `isImageUrl` L126 · `extractImageUrl` L149 · `normalizeAttachmentUrl` L164 · `findMentionIds` L180 · `musicEventText` L196 · `localizeEventText` L217 · `buildDisplayMessage` L290 · `targetNameFromTalk` L325 · `descriptionFromTalk` L340 · `normalizeTalk` L353 · `rawLogMessage` L439 · `formatLogMessage` L448

## src/updater.js

- **class `Updater`** — L338

  `constructor` L339 · `_setState` L364 · `_readRecord` L366 · `getCurrentVersion` L373 · `getStatus` L375 · `markRestarting` L390 · `_request` L392 · `_httpError` L401 · `_requestRetry` L418 · `_fetchBranches` L431 · `_parseBranchPackageText` L453 · `_fetchBranchPackage` L461 · `_check` L492 · `checkForUpdates` L533 · `_downloadArchive` L557 · `_validateExtracted` L574 · `_activateProgram` L589 · `_writeRecord` L647 · `installUpdate` L654 · `_install` L662

- 顶层函数/箭头函数：`parseSemver` L31 · `normalizeVersion` L43 · `compareVersions` L50 · `versionFromBranch` L83 · `cleanBase` L92 · `validRepo` L93 · `readPackageJson` L94 · `readCurrentVersion` L103 · `extractZipBuffer` L117 · `locatePackageRoot` L189 · `syntaxCheckTree` L197 · `isSensitiveRootName` L226 · `isInsideDir` L229 · `sha256File` L233 · `copyFileVerified` L238 · `copyFileBestEffort` L254 · `copySensitiveInfo` L275

## src/public/app.js

- 顶层函数/箭头函数：`$` L7 · `esc` L8 · `toast` L13 · `apiGet` L21 · `post` L31 · `accountUrl` L45 · `sleep` L50 · `normalizeComposeMode` L111 · `nextComposeMode` L116 · `composeModeFromState` L120 · `renderComposeModeButton` L125 · `savedThemeId` L170 · `applyTheme` L177 · `renderThemePicker` L190 · `legacyIdbOpen` L216 · `legacyIdbAll` L228 · `legacyIdbDelete` L238 · `arrayBufferToBase64` L248 · `legacyFontBuffer` L257 · `sniffFontExt` L263 · `fetchFontBuffer` L272 · `registerFontFace` L277 · `migrateLegacyFonts` L286 · `loadImportedFonts` L315 · `currentFontSettings` L356 · `applyFontSettings` L368 · `renderFontList` L388 · `bindAppearance` L452 · `avatarShadowFor` L546 · `avatarPaletteOf` L552 · `avatarGradientOf` L560 · `normMode` L573 · `accountById` L577 · `accountLabelOf` L580 · `hexToRgb` L586 · `rgbHex` L591 · `pickHex` L594 · `watermarkColor` L599 · `themeBgHex` L605 · `normalizeBg` L612 · `applyChatBackground` L632 · `applyChatBgForCurrentAccount` L659 · `applyAccounts` L665 · `loadAccounts` L673 · `markAccountRead` L679 · `finishAccountDrag` L688 · `bindAccountDrag` L719 · `replayAcctPop` L752 · `renderAccounts` L759 · `closeCtxMenu` L819 · `openCtxMenu` L823 · `openAccountMenu` L841 · `toggleAccountSound` L864 · `openAvatarPaletteModal` L879 · `openBackgroundModal` L1061 · `setAccountMode` L1163 · `renameAccount` L1171 · `removeAccount` L1181 · `openAddAccountModal` L1194 · `switchAccount` L1233 · `updateDmChip` L1250 · `clearDmTarget` L1262 · `enterDm` L1266 · `insertMention` L1275 · `chatQuoteEnabled` L1295 · `formatQuoteLines` L1304 · `insertQuoteIntoComposer` L1311 · `quoteTalkFromBubble` L1336 · `handleChatQuoteCopy` L1365 · `hideMentionPopup` L1388 · `mentionQueryAtCaret` L1398 · `mentionMembers` L1414 · `positionMentionPopup` L1441 · `paintMentionActive` L1461 · `updateMentionPopup` L1472 · `chooseMention` L1530 · `moveMentionActive` L1546 · `imeNowMs` L1558 · `bindImeGuard` L1561 · `imeEventComposing` L1569 · `imeEnterAction` L1579 · `bindMentionPopup` L1586 · `resetMsgHistory` L1643 · `rememberSelfTalkText` L1648 · `collectOwnMessageHistory` L1653 · `setComposerHistoryValue` L1678 · `composerHistoryUp` L1686 · `composerHistoryDown` L1702 · `canStartComposerHistory` L1719 · `resetTalkViewOnly` L1728 · `resetViewState` L1749 · `connectSoundStream` L1765 · `connectStream` L1784 · `clearRoomLoading` L1887 · `renderRoomSwitchPlaceholder` L1892 · `finishRoomHistoryLoad` L1918 · `loadHistory` L1924 · `refreshState` L1974 · `onState` L1982 · `hostEditingIn` L2078 · `renderTopRoom` L2082 · `renderRoomInfo` L2101 · `beginHostEdit` L2136 · `memberAction` L2207 · `copyText` L2219 · `fallbackCopy` L2227 · `renderHostOptions` L2235 · `renderMembers` L2249 · `isMobileSideLayout` L2355 · `deviceText` L2368 · `deviceIcon` L2374 · `fmtTalkTime` L2379 · `dayKeyOfTs` L2388 · `fmtChatDate` L2396 · `renderDateSep` L2403 · `refreshDateSeparators` L2414 · `colorForUser` L2428 · `readableOn` L2441 · `recolorChatNames` L2449 · `trimUrlTail` L2479 · `isImageUrl` L2498 · `appendChatTextInline` L2514 · `appendChatText` L2563 · `isSysNameBoundary` L2596 · `isRealSysName` L2599 · `resolveSysUserInfo` L2604 · `collectSysActors` L2632 · `ensureSysUserCard` L2658 · `closeSysUserCard` L2687 · `showSysUserCard` L2695 · `toggleSysUserCard` L2742 · `makeSysUserNameEl` L2746 · `appendInteractiveSysText` L2767 · `talkNameOf` L2812 · `talkMentionOf` L2818 · `talkPlaylistName` L2823 · `talkMusicLabel` L2828 · `talkMusicEventText` L2840 · `localizeTalkEventText` L2859 · `finalizeTalkMessage` L2907 · `fromLiveTalk` L2930 · `fromHistoryItem` L2952 · `renderTalkNode` L2977 · `talksAtBottom` L3140 · `scrollTalksToBottom` L3145 · `scrollTalksToLatest` L3153 · `scrollTalksToEarliest` L3162 · `soundFxEnabled` L3185 · `knockSoundMuted` L3190 · `accountSoundEnabled` L3195 · `officialLoudness` L3205 · `sfxAudio` L3212 · `playSfx` L3225 · `preloadSfx` L3239 · `soundDedupeHit` L3251 · `isDuplicateNotificationSound` L3264 · `playTalkSound` L3298 · `applyTalkStatusToEl` L3337 · `onTalkStatus` L3368 · `addLiveTalk` L3378 · `onTalkEvent` L3402 · `isNarrowChatBar` L3406 · `syncMobileRailUi` L3411 · `markMobileAccountEntered` L3444 · `toggleMobileRailPinned` L3451 · `closeMobileRailOverlay` L3462 · `updateHistoryMeta` L3468 · `updateChatNewBtn` L3480 · `setUnreadNew` L3494 · `updateLoadOlderBtn` L3500 · `onLoadOlderClick` L3527 · `loadOlderTalks` L3532 · `nowHms` L3570 · `setTraysOpen` L3573 · `initTrays` L3588 · `setSideOpen` L3596 · `initSideDrawer` L3621 · `updateTraysSummary` L3632 · `appendLogLine` L3646 · `firstImageUrlInText` L3660 · `updateComposerPlaceholder` L3677 · `autoGrowComposer` L3682 · `resetComposerAfterSubmit` L3699 · `showCommandFeedback` L3719 · `pumpSendQueue` L3741 · `sendChat` L3770 · `updateMediaButton` L3805 · `bindMediaBar` L3810 · `exportLog` L3834 · `npChoiceKey` L3928 · `npSongChoiceMap` L3931 · `npSongChoiceGet` L3947 · `npSongChoiceSet` L3952 · `npRememberEndedKey` L3963 · `npProbeDuration` L3970 · `npIsAlive` L4027 · `npViewedAliveForUi` L4049 · `npConsentSet` L4066 · `npSetConsent` L4075 · `npHasConsent` L4081 · `npAccountLabel` L4084 · `npActiveInfo` L4090 · `roomSyncedNpInfo` L4092 · `viewedNpInfo` L4112 · `artistText` L4113 · `songLabel` L4118 · `npInfo` L4124 · `npSameTrack` L4143 · `currentNp` L4153 · `npRawPosition` L4158 · `npPosition` L4164 · `npTimeExpired` L4171 · `npEnded` L4175 · `npFmt` L4195 · `loadNpAudio` L4199 · `updateNpTime` L4216 · `syncListenEnabled` L4223 · `setNpPlayButton` L4226 · `syncNpPlay` L4235 · `npAutoplayIfAlive` L4259 · `setNpRoomNowUi` L4277 · `npPlayViewedNow` L4300 · `npAdoptCurrentSong` L4318 · `npSwitchToViewedSong` L4340 · `updateNpBar` L4356 · `npTick` L4513 · `clampNpVolume` L4535 · `npSavedVolume` L4540 · `applyNpVolume` L4547 · `bindNpBar` L4559 · `uiDialogClose` L4620 · `uiDialogOpen` L4641 · `uiConfirm` L4689 · `uiPrompt` L4692 · `bindUiDialog` L4695 · `runModalCleanup` L4734 · `closeModal` L4739 · `openFormModal` L4745 · `openTextModal` L4756 · `optionsHtml` L4780 · `chkHtml` L4790 · `cfgModuleHead` L4795 · `cfgModule` L4802 · `featBar` L4806 · `whitelistToLines` L4815 · `combinedWhitelistToLines` L4824 · `parseWhitelistLines` L4827 · `parseCombinedWhitelist` L4844 · `buildFeatureBars` L4857 · `buildListSection` L4883 · `splitListText` L4898 · `aiTypeOptions` L4902 · `aiAddrPlaceholder` L4912 · `buildAiCardHtml` L4920 · `renderAiCards` L4954 · `collectAiCards` L4962 · `bindAiEditor` L5012 · `bindAiTabs` L5048 · `validateAiListForSave` L5062 · `readRulesPayload` L5080 · `collectAiPresetFromForm` L5120 · `renderAiPresetList` L5162 · `loadAiPresetsIntoDrawer` L5184 · `bindAiPresets` L5191 · `buildScheduleSection` L5242 · `buildRulesSection` L5257 · `updateUiEls` L5298 · `formatUpdateBranches` L5306 · `renderUpdateUi` L5313 · `loadUpdateStatusIntoDrawer` L5356 · `onCheckUpdateClick` L5367 · `stopUpdatePolling` L5392 · `startUpdatePolling` L5396 · `waitForUpdateRestart` L5407 · `onInstallUpdateClick` L5440 · `bindUpdateControls` L5488 · `buildConfigHtml` L5498 · `renderNickCapsules` L5603 · `addNicknames` L5620 · `bindNickCapsules` L5627 · `loadBanlistIntoDrawer` L5644 · `openConfig` L5658 · `saveFeatureToggle` L5780 · `saveConfigModule` L5795 · `renderMusicDrawerFromState` L5896 · `musicKeyOf` L5922 · `isMusicFav` L5929 · `appendLibrarySongRow` L5934 · `renderMusicLibrary` L5974 · `switchMusicTab` L5991 · `toggleMusicFavorite` L5996 · `openMusicDrawer` L6010 · `musicSearch` L6016 · `renderMusicSongs` L6026 · `playSong` L6084 · `loungeDetailOn` L6098 · `loungeSortMode` L6102 · `nextLoungeSortMode` L6108 · `updateLoungeSortButton` L6113 · `loungeLangFilter` L6129 · `saveLoungeLangFilter` L6135 · `loungeLanguageName` L6140 · `loungeLanguageOptions` L6146 · `filterLoungeRooms` L6154 · `sortedLoungeRooms` L6160 · `updateLoungeLangButton` L6186 · `renderLoungeLangMenu` L6194 · `afterLoungeLangChange` L6238 · `toggleLoungeLangMenu` L6243 · `loungeTypeSymbols` L6250 · `formatRoomAge` L6258 · `renderLoungeRooms` L6273 · `openLoungeModal` L6402 · `loadLounge` L6415 · `openCreateRoomModal` L6429 · `aiAction` L6479 · `cycleComposeMode` L6487 · `showView` L6513 · `saveHostSettings` L6521 · `init` L6582

## src/public/temp-log-viewer.js

- 顶层函数/箭头函数：`viewerAtBottom` L689

## HTTP 路由（src/server.js）

| 行 | 条件/路由 |
|---:|---|
| 234 | `req.method === 'GET' && p === '/api/sound-stream'` |
| 246 | `req.method === 'GET' && p === '/api/stream'` |
| 264 | `p === '/api/fonts/file'` |
| 280 | `p === '/api/fonts'` |
| 340 | `req.method === 'POST' && p === '/api/client/config'` |
| 353 | `req.method === 'GET' && p === '/api/update/status'` |
| 356 | `req.method === 'POST' && p === '/api/update/check'` |
| 364 | `req.method === 'POST' && p === '/api/update/install'` |
| 399 | `req.method === 'GET' && p === '/api/accounts'` |
| 402 | `req.method === 'POST' && p === '/api/accounts'` |
| 461 | `req.method === 'GET' && p === '/api/state'` |
| 468 | `req.method === 'GET' && p === '/api/history/rooms'` |
| 473 | `req.method === 'GET' && p === '/api/history/log'` |
| 480 | `req.method === 'GET' && p === '/api/history'` |
| 492 | `req.method === 'POST' && p === '/api/send'` |
| 558 | `p === '/api/ai/presets'` |
| 617 | `req.method === 'POST' && p === '/api/ai'` |
| 700 | `req.method === 'POST' && p === '/api/mod'` |
| 723 | `req.method === 'GET' && p === '/api/lounge'` |
| 791 | `req.method === 'POST' && p === '/api/room'` |
| 836 | `req.method === 'GET' && p === '/api/banlist'` |
| 842 | `req.method === 'POST' && p === '/api/banlist'` |
| 864 | `req.method === 'GET' && p === '/api/music/search'` |
| 876 | `req.method === 'POST' && p === '/api/music/play'` |
| 884 | `req.method === 'POST' && p === '/api/music/fav'` |
| 894 | `req.method === 'POST' && p === '/api/music/fm'` |
| 906 | `req.method === 'POST' && p === '/api/music/config'` |
| 922 | `req.method === 'GET' && p === '/api/export'` |
| 940 | `req.method === 'POST' && p === '/api/view'` |

## 前端关键键与常量（src/public/app.js）

- localStorage 键：`CURRENT_ACCOUNT_KEY` = `drrr-ai-current-account`；`THEME_KEY` = `drrr-panel-theme`；`FONT_KEY` = `drrr-panel-font`；`TRAYS_KEY` = `drrr-trays-open`；`SIDE_KEY` = `drrr-side-open`；`LOUNGE_DETAIL_KEY` = `drrr-lounge-detail`；`LOUNGE_SORT_KEY` = `drrr-lounge-sort`；`LOUNGE_LANG_KEY` = `drrr-lounge-lang`；`NP_VOL_KEY` = `drrr-np-volume`；`NP_CONSENT_KEY` = `drrr-np-consent`；`NP_SWITCH_PREF_KEY` = `drrr-np-switch-pref`；`NP_SONG_CHOICES_KEY` = `drrr-np-song-choices`
- 全局状态 `S` 字段：`accounts`、`accountId`、`state`、`seenTalkKeys`、`oldestTs`、`olderCursor`、`hasMore`、`loadingOlder`、`es`、`historyReady`、`pendingTalks`、`roomLoading`、`showRoomSwitchHistory`、`roomLoadSeq`、`talkStatuses`、`fontFaces`、`fonts`、`nicknames`、`banlistDirty`、`hostEditing`、`hostSaving`、`musicSongs`、`fmEnabled`、`loungeRooms`、`dmTarget`、`composeSaving`、`avClickTimer`、`histSeq`、`dragAcctId`、`acctDragMoved`、`acctDragAt`、`acctPendingRender`、`unreadNew`、`stickBottom`、`railFirstEntry`、`railPinned`、`railOverlay`、`selectedMember`
