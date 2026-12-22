# Denpara 符号索引（自动生成）

> 由 `tools/refresh-symbol-map.js` 扫描当前源码生成，**不要手改**；修改代码后重新运行工具即可。
> 行号只用于快速定位；文件变化后优先按符号名搜索。项目内命令：`node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md`。

## 文件概览

| 文件 | 行数 | 职责 |
|---|---:|---|
| `index.js` | 66 | 启动入口：加载配置 → AccountManager → PanelServer → startAll |
| `watchdog.js` | 199 | 守护进程：健康检查/崩溃重启/回房/单实例锁 |
| `src/accounts.js` | 2859 | AccountRuntime（账号运行时）+ AccountManager（多账号管理） |
| `src/ai.js` | 1908 | AIBrain：消息处理 / AI 对话 / 发送 / 记忆日结 / 指令 / 定时播报 |
| `src/banlist.js` | 343 | BanList 黑名单 + BanEnforcer 安保 |
| `src/colors.js` | 297 | 名字颜色映射与持久化 |
| `src/config.js` | 370 | 配置默认值 / deepMerge / 账号规范化 |
| `src/conn.js` | 407 | Socket.IO 实时连接封装（new-talk/rewind/控制事件） |
| `src/drrr.js` | 1057 | DRRR HTTP 客户端：登录/进房/大厅/发言/管理/房间设置/会话 |
| `src/hanconv.js` | 65 | 简繁转换 |
| `src/music.js` | 2420 | MusicManager：搜索/点歌/直链兜底/FM/专辑/播放确认 |
| `src/personal.js` | 27 | 个人化后端默认值（不要写死私人值） |
| `src/pow.js` | 267 | PoW 求解器与队列 |
| `src/presence.js` | 56 | PresenceDeduper 成员在场去重辅助 |
| `src/providers.js` | 281 | 多 AI Provider 适配（openai/anthropic/gemini/webhook/custom） |
| `src/server.js` | 1302 | PanelServer：HTTP 静态资源/API/SSE/配置保存/更新路由 |
| `src/store.js` | 90 | JSON 原子持久化 / 路径 / debouncedSaver |
| `src/talk.js` | 488 | talk 规范化 / 系统文案本地化 / 原生命令解析 / URL/mention 工具 |
| `src/updater.js` | 747 | 在线更新：GitHub 分支版本检查 / ZIP 解压 / 敏感信息复制 / 程序替换 |
| `src/public/app.js` | 6584 | 面板前端纯 JS：状态/SSE/渲染/配置/音乐/更新 |
| `src/public/temp-log-viewer.js` | 1362 | 临时聊天记录查看器（独立模块） |
| `src/public/avatar-palettes.js` | 143 | 头像配色预设 |

## index.js

- 顶层函数/箭头函数：`consoleLine` L11 · `main` L16

## watchdog.js

- 顶层函数/箭头函数：`sleep` L26 · `log` L28 · `archiveLog` L35 · `rememberRoom` L49 · `recallRoom` L61 · `getState` L68 · `joinRoom` L76 · `hasExited` L88 · `startClient` L92 · `mainLoop` L110

## src/accounts.js

- **class `AccountRuntime`** — L232

  `constructor` L240 · `_loadRoomLogs` L426 · `_saveChatIndexNow` L456 · `_scheduleSaveChatIndex` L466 · `_onChatLogPushed` L475 · `_roomBucketKey` L488 · `_ensureRoomBucket` L494 · `_activateRoomBucket` L525 · `_pushRoomSwitchLog` L552 · `_beginRoomHistoryGate` L569 · `_appendSelfJoinLog` L603 · `_finalizeRoomHistory` L632 · `_historyGateActive` L650 · `_bufferLiveTalk` L655 · `_bumpUnread` L666 · `listHistoryRooms` L680 · `_logLine` L699 · `emit` L706 · `pushState` L711 · `_applyRoomMetaPatchToRoom` L716 · `_applyRoomMetaPatch` L753 · `_roomMetaPatchFromTalk` L767 · `colorRoomId` L789 · `roomKey` L797 · `_annotateTalk` L801 · `pushSelfMusicShare` L813 · `_recordMusicPlay` L866 · `_recordNpHistory` L896 · `addMusicFavorite` L915 · `removeMusicFavorite` L939 · `toTalk` L950 · `setMode` L962 · `_goFull` L1007 · `_goOffline` L1018 · `_newestTalkTime` L1038 · `_wakeLoop` L1048 · `_sleep` L1053 · `start` L1071 · `stop` L1079 · `destroy` L1088 · `requestRelogin` L1090 · `findRoomIdByName` L1102 · `_afterEnterRoom` L1109 · `joinConfiguredRoom` L1132 · `_joinRoomShared` L1159 · `manualJoin` L1183 · `manualLeave` L1215 · `nativeLeave` L1228 · `rememberTalkId` L1240 · `_rememberUser` L1251 · `_findKnownUser` L1274 · `_mergeKnownUser` L1284 · `_enrichTalkUsers` L1302 · `_acceptOwnNativeEcho` L1328 · `_presenceFamily` L1343 · `_presenceSubject` L1351 · `_markPresence` L1363 · `_presenceStateMap` L1369 · `_presenceSubjectKeys` L1381 · `_getPresenceState` L1390 · `_setPresenceState` L1400 · `_reconcilePresenceStates` L1408 · `_syncRoomUsersFromPresence` L1431 · `diffUsers` L1464 · `processTalk` L1478 · `_enrichMusicTalk` L1579 · `_loadRoomHistory` L1612 · `handleSocketTalk` L1681 · `handleSocketRewind` L1709 · `handleSocketControl` L1722 · `ensureSocket` L1774 · `pollOnce` L1792 · `_loginShared` L1955 · `_ensureLoggedIn` L1979 · `_ensureInRoom` L2001 · `_isActive` L2056 · `_onlineStep` L2058 · `_handleLoopError` L2077 · `_runLoop` L2109 · `_mapLogEntry` L2125 · `formatLogEntry` L2157 · `_resolveHistoryBucket` L2160 · `recentHistory` L2176 · `getHistory` L2183 · `exportText` L2214 · `exportRich` L2251 · `snapshot` L2318

- **class `AccountManager`** — L2482

  `constructor` L2486 · `accountDataDir` L2498 · `load` L2501 · `_normalizeRoot` L2522 · `_migrateLegacy` L2540 · `saveConfig` L2568 · `setPanel` L2577 · `broadcast` L2579 · `pushState` L2583 · `accountsChanged` L2588 · `applyRoomMetaChange` L2599 · `listAccounts` L2617 · `reorderAccounts` L2645 · `markRead` L2661 · `setBackground` L2671 · `setAvatarPalette` L2682 · `setAccountSoundEffects` L2695 · `syncRoomNp` L2707 · `rememberMusicShare` L2735 · `findMusicShare` L2755 · `getRuntime` L2775 · `getAccountConfig` L2777 · `initRuntimes` L2780 · `_createRuntime` L2784 · `startAll` L2795 · `addAccount` L2800 · `removeAccount` L2828 · `setMode` L2840 · `stopAll` L2848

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

- 顶层函数/箭头函数：`normalizeAvatarPalette` L11 · `normalizeAccountMode` L17 · `defaultAccountInfo` L22 · `defaultRoom` L26 · `defaultMusic` L31 · `defaultBackground` L36 · `normalizeHex` L48 · `normalizeBackground` L53 · `defaultBotAI` L77 · `defaultChatAI` L118 · `normalizeAiEntry` L132 · `normalizeAiList` L154 · `normalizeStringList` L174 · `defaultBotAccount` L184 · `defaultChatAccount` L201 · `defaultRootConfig` L217 · `deepMerge` L226 · `normalizeAccountConfig` L248

## src/conn.js

- **class `DrrrSocket`** — L16

  `constructor` L24 · `_t` L48 · `start` L51 · `stop` L65 · `updateLastTime` L75 · `_loop` L80 · `_wsSession` L108 · `_session` L224 · `_open` L253 · `_poll` L269 · `_send` L284 · `_req` L295 · `_handle` L307 · `_dispatch` L353


## src/drrr.js

- **class `DrrrError`** — L58

  `constructor` L59

- **class `CookieJar`** — L66

  `constructor` L67 · `absorb` L68 · `header` L80 · `hasSession` L83 · `clear` L84

- **class `DrrrClient`** — L87

  `constructor` L97 · `_sessionIdentity` L116 · `saveSession` L127 · `restoreSession` L154 · `setDevice` L179 · `_fetch` L186 · `_text` L201 · `_parseHomeChallenge` L204 · `login` L227 · `_loginRound` L262 · `ensureSession` L356 · `loungeJSON` L364 · `getLoungeChallenge` L387 · `joinRoom` L398 · `createRoom` L462 · `leaveRoom` L499 · `roomJSON` L508 · `_sentAlready` L537 · `_postRoom` L569 · `playMusic` L624 · `sendMessage` L660 · `noteSelfEcho` L677 · `_normSendText` L691 · `_nativeEchoMatches` L698 · `_sentCount` L708 · `_waitForSent` L746 · `_sendRetryAfterMs` L766 · `_sendMessageReliable` L784 · `sendMe` L905 · `kick` L911 · `ban` L912 · `unban` L913 · `handover` L914 · `unbanUser` L919 · `updateRoom` L931 · `_mod` L1025 · `findUser` L1046 · `currentRoom` L1053

- 顶层函数/箭头函数：`normalizeDevice` L43 · `isTransientNetworkError` L49

## src/hanconv.js

- 顶层函数/箭头函数：`convert` L45 · `toTraditional` L49 · `toSimplified` L50 · `variants` L55

## src/music.js

- **class `MusicManager`** — L1461

  `constructor` L1462 · `_notify` L1493 · `cfg` L1500 · `fmStatus` L1505 · `play` L1514 · `_playCandidates` L1670 · `_currentNp` L1720 · `_cachedNp` L1728 · `_npSig` L1733 · `_npMatches` L1739 · `_confirmPlay` L1751 · `_findQqEquivalents` L1772 · `_onPlayed` L1776 · `_schedule` L1808 · `_fmNext` L1815 · `startFm` L1843 · `stopFm` L1858 · `quickPlayAlbum` L1874 · `_startAlbumTimer` L1910 · `_stopAlbumTimer` L1917 · `_saveAlbumState` L1922 · `_loadAlbumState` L1938 · `_clearAlbumState` L1942 · `resumeAlbum` L1947 · `stopAlbum` L1974 · `_albumIsOther` L1987 · `_albumPlayNext` L1994 · `_albumTick` L2054 · `handleChat` L2091 · `quickPlay` L2150 · `_quickPlayInner` L2160 · `nowPlaying` L2401

- 顶层函数/箭头函数：`stripEm` L32 · `baseName` L35 · `normText` L40 · `jget` L48 · `cleanKeyword` L57 · `tokenize` L65 · `isVersionToken` L77 · `looksLikeVersion` L82 · `splitArtists` L92 · `nameConsistent` L99 · `variantTag` L109 · `versionConsistent` L117 · `artistConsistent` L125 · `charOverlap` L133 · `songPop` L143 · `buildArtistIndex` L150 · `buildTitleStats` L159 · `candidateKey` L177 · `artistContains` L183 · `queryTitleRelated` L192 · `queryWantsVariant` L212 · `isCoverTitle` L217 · `isLiveOrAccompaniment` L222 · `queryWantsLive` L227 · `wantsCover` L231 · `titleCore` L237 · `matchInfo` L246 · `scoreMatch` L389 · `qqSearchSongsRaw` L394 · `qqSongToStandard` L401 · `resolveQQAnonymous` L418 · `resolveQQ` L451 · `normalizeNeteaseSong` L474 · `detailCacheGet` L507 · `detailCacheSet` L514 · `applyDetail` L523 · `fetchSongDetails` L558 · `enrichSongs` L582 · `getNeteaseDuration` L618 · `cachedProbe` L628 · `cacheProbe` L636 · `checkOuterUrl` L646 · `anonymousUrlProbe` L684 · `probeNetease` L711 · `resolveNetease` L748 · `probeAudioUrl` L759 · `normalizeAudioUrl` L796 · `resolveIcu` L804 · `icuCandidates` L850 · `resolveGd` L858 · `gdCandidates` L902 · `neCacheGet` L918 · `neCacheSet` L925 · `searchNeteaseDirect` L933 · `searchNetease` L967 · `searchAlbums` L980 · `normalizeAlbumSong` L1019 · `getAlbumTracks` L1032 · `searchQQ` L1063 · `searchSongsPage` L1070 · `rankSongs` L1087 · `pickNeteaseCandidates` L1108 · `qqEquivalentCandidates` L1123 · `findQqEquivalents` L1142 · `findNeteaseByArtist` L1164 · `filterArtistMatches` L1219 · `parseProxyStr` L1234 · `queryWinSystemProxy` L1242 · `getProxyAddr` L1256 · `proxiedGet` L1268 · `pickFromPool` L1303 · `artistOverlap` L1312 · `searchPlaylists` L1321 · `getPlaylistTracks` L1326 · `getPlaylistSimilar` L1333 · `getFmNextSong` L1372 · `neteaseOuterUrl` L1458 · `qqPageUrl` L1459

## src/pow.js

- 顶层函数/箭头函数：`sha256hex` L12 · `_validate` L16 · `defaultThreads` L28 · `solvePoW` L39 · `enqueuePow` L93 · `pumpPowQueue` L114 · `runPowJob` L142 · `solvePoWAsync` L156 · `buildAnswer` L256

## src/presence.js

- **class `PresenceDeduper`** — L7

  `constructor` L12 · `_key` L18 · `isDuplicate` L25 · `mark` L32 · `forget` L45 · `clear` L50


## src/providers.js

- 顶层函数/箭头函数：`expandEnv` L13 · `requestJson` L30 · `contentToText` L51 · `appendPath` L64 · `getPath` L71 · `renderTemplate` L82 · `hasHeader` L99 · `openaiChat` L103 · `anthropicChat` L131 · `geminiChat` L170 · `webhookChat` L208 · `loadCustomAdapter` L250 · `callProvider` L263

## src/server.js

- **class `PanelServer`** — L19

  `constructor` L26 · `start` L42 · `broadcast` L54 · `broadcastAll` L76 · `isWatched` L84 · `_json` L91 · `_body` L97 · `_spawnUpdateRestartHelper` L110 · `_exitForUpdate` L151 · `_static` L161 · `_fontsDir` L185 · `_fontsManifestFile` L188 · `_loadFontsManifest` L191 · `_saveFontsManifest` L203 · `_fontListPublic` L206 · `_fontFamilyId` L209 · `_rt` L217 · `_route` L224 · `_presetsFile` L944 · `_loadAiPresets` L948 · `_saveAiPresets` L953 · `_presetSummary` L957 · `_preparePresetAi` L976 · `_applySave` L1054


## src/store.js

- 顶层函数/箭头函数：`ensureDir` L14 · `resolveFile` L17 · `accountDir` L23 · `legacyDataDir` L29 · `loadJSONFile` L31 · `saveJSONFile` L40 · `loadJSON` L53 · `saveJSON` L59 · `debouncedSaver` L65

## src/talk.js

- 顶层函数/箭头函数：`nameOf` L7 · `normalizeUserRef` L19 · `parseDrrrCommand` L47 · `mentionOf` L67 · `musicArtistText` L74 · `musicDisplayLabel` L85 · `playlistNameOf` L95 · `trimUrlTail` L102 · `isImageUrl` L126 · `extractImageUrl` L149 · `normalizeAttachmentUrl` L164 · `findMentionIds` L180 · `musicEventText` L196 · `localizeEventText` L217 · `buildDisplayMessage` L290 · `targetNameFromTalk` L325 · `descriptionFromTalk` L340 · `normalizeTalk` L353 · `rawLogMessage` L439 · `formatLogMessage` L448

## src/updater.js

- **class `Updater`** — L338

  `constructor` L339 · `_setState` L364 · `_readRecord` L366 · `getCurrentVersion` L373 · `getStatus` L375 · `markRestarting` L390 · `_request` L392 · `_httpError` L401 · `_requestRetry` L418 · `_fetchBranches` L431 · `_parseBranchPackageText` L453 · `_fetchBranchPackage` L461 · `_check` L492 · `checkForUpdates` L533 · `_downloadArchive` L557 · `_validateExtracted` L574 · `_activateProgram` L589 · `_writeRecord` L647 · `installUpdate` L654 · `_install` L662

- 顶层函数/箭头函数：`parseSemver` L31 · `normalizeVersion` L43 · `compareVersions` L50 · `versionFromBranch` L83 · `cleanBase` L92 · `validRepo` L93 · `readPackageJson` L94 · `readCurrentVersion` L103 · `extractZipBuffer` L117 · `locatePackageRoot` L189 · `syntaxCheckTree` L197 · `isSensitiveRootName` L226 · `isInsideDir` L229 · `sha256File` L233 · `copyFileVerified` L238 · `copyFileBestEffort` L254 · `copySensitiveInfo` L275

## src/public/app.js

- 顶层函数/箭头函数：`$` L7 · `esc` L8 · `toast` L13 · `apiGet` L21 · `post` L31 · `accountUrl` L45 · `sleep` L50 · `savedThemeId` L126 · `applyTheme` L133 · `renderThemePicker` L146 · `legacyIdbOpen` L172 · `legacyIdbAll` L184 · `legacyIdbDelete` L194 · `arrayBufferToBase64` L204 · `legacyFontBuffer` L213 · `sniffFontExt` L219 · `fetchFontBuffer` L228 · `registerFontFace` L233 · `migrateLegacyFonts` L242 · `loadImportedFonts` L271 · `currentFontSettings` L312 · `applyFontSettings` L324 · `renderFontList` L344 · `bindAppearance` L408 · `avatarShadowFor` L502 · `avatarPaletteOf` L508 · `avatarGradientOf` L516 · `normMode` L529 · `accountById` L533 · `accountLabelOf` L536 · `hexToRgb` L542 · `rgbHex` L547 · `pickHex` L550 · `watermarkColor` L555 · `themeBgHex` L561 · `normalizeBg` L568 · `applyChatBackground` L588 · `applyChatBgForCurrentAccount` L615 · `applyAccounts` L621 · `loadAccounts` L629 · `markAccountRead` L635 · `finishAccountDrag` L644 · `bindAccountDrag` L675 · `replayAcctPop` L708 · `renderAccounts` L715 · `closeCtxMenu` L775 · `openCtxMenu` L779 · `openAccountMenu` L797 · `toggleAccountSound` L820 · `openAvatarPaletteModal` L835 · `openBackgroundModal` L1017 · `setAccountMode` L1119 · `renameAccount` L1127 · `removeAccount` L1137 · `openAddAccountModal` L1150 · `switchAccount` L1189 · `updateDmChip` L1206 · `clearDmTarget` L1218 · `enterDm` L1222 · `insertMention` L1231 · `hideMentionPopup` L1254 · `mentionQueryAtCaret` L1264 · `mentionMembers` L1280 · `positionMentionPopup` L1307 · `paintMentionActive` L1327 · `updateMentionPopup` L1338 · `chooseMention` L1396 · `moveMentionActive` L1412 · `bindMentionPopup` L1419 · `resetMsgHistory` L1469 · `rememberSelfTalkText` L1474 · `collectOwnMessageHistory` L1479 · `setComposerHistoryValue` L1504 · `composerHistoryUp` L1512 · `composerHistoryDown` L1528 · `canStartComposerHistory` L1545 · `resetTalkViewOnly` L1554 · `resetViewState` L1575 · `connectSoundStream` L1591 · `connectStream` L1610 · `clearRoomLoading` L1713 · `renderRoomSwitchPlaceholder` L1718 · `finishRoomHistoryLoad` L1744 · `loadHistory` L1750 · `refreshState` L1800 · `onState` L1808 · `hostEditingIn` L1920 · `renderTopRoom` L1924 · `renderRoomInfo` L1943 · `beginHostEdit` L1978 · `memberAction` L2049 · `copyText` L2061 · `fallbackCopy` L2069 · `renderHostOptions` L2077 · `renderMembers` L2091 · `isMobileSideLayout` L2197 · `deviceText` L2210 · `deviceIcon` L2216 · `fmtTalkTime` L2221 · `dayKeyOfTs` L2230 · `fmtChatDate` L2238 · `renderDateSep` L2245 · `refreshDateSeparators` L2256 · `colorForUser` L2270 · `readableOn` L2283 · `recolorChatNames` L2291 · `trimUrlTail` L2321 · `isImageUrl` L2340 · `appendChatText` L2356 · `isSysNameBoundary` L2410 · `isRealSysName` L2413 · `resolveSysUserInfo` L2418 · `collectSysActors` L2446 · `ensureSysUserCard` L2472 · `closeSysUserCard` L2501 · `showSysUserCard` L2509 · `toggleSysUserCard` L2556 · `makeSysUserNameEl` L2560 · `appendInteractiveSysText` L2581 · `talkNameOf` L2625 · `talkMentionOf` L2631 · `talkPlaylistName` L2636 · `talkMusicLabel` L2641 · `talkMusicEventText` L2653 · `localizeTalkEventText` L2672 · `finalizeTalkMessage` L2720 · `fromLiveTalk` L2743 · `fromHistoryItem` L2765 · `renderTalkNode` L2790 · `talksAtBottom` L2943 · `scrollTalksToBottom` L2948 · `scrollTalksToLatest` L2956 · `scrollTalksToEarliest` L2965 · `soundFxEnabled` L2988 · `knockSoundMuted` L2993 · `accountSoundEnabled` L2998 · `officialLoudness` L3008 · `sfxAudio` L3015 · `playSfx` L3028 · `preloadSfx` L3042 · `soundDedupeHit` L3054 · `isDuplicateNotificationSound` L3067 · `playTalkSound` L3101 · `applyTalkStatusToEl` L3140 · `onTalkStatus` L3171 · `addLiveTalk` L3181 · `onTalkEvent` L3205 · `isNarrowChatBar` L3209 · `syncMobileRailUi` L3214 · `markMobileAccountEntered` L3247 · `toggleMobileRailPinned` L3254 · `closeMobileRailOverlay` L3265 · `updateHistoryMeta` L3271 · `updateChatNewBtn` L3283 · `setUnreadNew` L3297 · `updateLoadOlderBtn` L3303 · `onLoadOlderClick` L3330 · `loadOlderTalks` L3335 · `nowHms` L3373 · `setTraysOpen` L3376 · `initTrays` L3391 · `setSideOpen` L3399 · `initSideDrawer` L3424 · `updateTraysSummary` L3435 · `appendLogLine` L3449 · `firstImageUrlInText` L3463 · `updateComposerPlaceholder` L3480 · `autoGrowComposer` L3485 · `resetComposerAfterSubmit` L3502 · `showCommandFeedback` L3522 · `pumpSendQueue` L3544 · `sendChat` L3573 · `updateMediaButton` L3602 · `bindMediaBar` L3607 · `exportLog` L3625 · `npChoiceKey` L3716 · `npSongChoiceMap` L3719 · `npSongChoiceGet` L3735 · `npSongChoiceSet` L3740 · `npRememberEndedKey` L3751 · `npProbeDuration` L3758 · `npIsAlive` L3815 · `npViewedAliveForUi` L3837 · `npConsentSet` L3854 · `npSetConsent` L3863 · `npHasConsent` L3869 · `npAccountLabel` L3872 · `npActiveInfo` L3878 · `roomSyncedNpInfo` L3880 · `viewedNpInfo` L3900 · `artistText` L3901 · `songLabel` L3906 · `npInfo` L3912 · `currentNp` L3930 · `npRawPosition` L3935 · `npPosition` L3941 · `npTimeExpired` L3948 · `npEnded` L3952 · `npFmt` L3972 · `loadNpAudio` L3976 · `updateNpTime` L3993 · `syncListenEnabled` L4000 · `setNpPlayButton` L4003 · `syncNpPlay` L4012 · `npAutoplayIfAlive` L4036 · `setNpRoomNowUi` L4054 · `npPlayViewedNow` L4077 · `npAdoptCurrentSong` L4095 · `npSwitchToViewedSong` L4117 · `updateNpBar` L4133 · `npTick` L4277 · `clampNpVolume` L4299 · `npSavedVolume` L4304 · `applyNpVolume` L4311 · `bindNpBar` L4323 · `uiDialogClose` L4384 · `uiDialogOpen` L4405 · `uiConfirm` L4453 · `uiPrompt` L4456 · `bindUiDialog` L4459 · `runModalCleanup` L4498 · `closeModal` L4503 · `openFormModal` L4509 · `openTextModal` L4520 · `optionsHtml` L4544 · `chkHtml` L4554 · `cfgModuleHead` L4559 · `cfgModule` L4566 · `featBar` L4570 · `whitelistToLines` L4579 · `combinedWhitelistToLines` L4588 · `parseWhitelistLines` L4591 · `parseCombinedWhitelist` L4608 · `buildFeatureBars` L4621 · `buildListSection` L4647 · `splitListText` L4662 · `aiTypeOptions` L4666 · `aiAddrPlaceholder` L4676 · `buildAiCardHtml` L4684 · `renderAiCards` L4718 · `collectAiCards` L4726 · `bindAiEditor` L4776 · `bindAiTabs` L4812 · `validateAiListForSave` L4826 · `readRulesPayload` L4844 · `collectAiPresetFromForm` L4884 · `renderAiPresetList` L4926 · `loadAiPresetsIntoDrawer` L4948 · `bindAiPresets` L4955 · `buildScheduleSection` L5006 · `buildRulesSection` L5021 · `updateUiEls` L5062 · `formatUpdateBranches` L5070 · `renderUpdateUi` L5077 · `loadUpdateStatusIntoDrawer` L5120 · `onCheckUpdateClick` L5131 · `stopUpdatePolling` L5156 · `startUpdatePolling` L5160 · `waitForUpdateRestart` L5171 · `onInstallUpdateClick` L5204 · `bindUpdateControls` L5252 · `buildConfigHtml` L5262 · `renderNickCapsules` L5360 · `addNicknames` L5377 · `bindNickCapsules` L5384 · `loadBanlistIntoDrawer` L5401 · `openConfig` L5415 · `saveFeatureToggle` L5523 · `saveConfigModule` L5538 · `renderMusicDrawerFromState` L5639 · `musicKeyOf` L5664 · `isMusicFav` L5671 · `appendLibrarySongRow` L5676 · `renderMusicLibrary` L5716 · `switchMusicTab` L5733 · `toggleMusicFavorite` L5738 · `openMusicDrawer` L5752 · `musicSearch` L5758 · `renderMusicSongs` L5768 · `playSong` L5826 · `loungeDetailOn` L5840 · `loungeSortMode` L5844 · `nextLoungeSortMode` L5850 · `updateLoungeSortButton` L5855 · `loungeLangFilter` L5871 · `saveLoungeLangFilter` L5877 · `loungeLanguageName` L5882 · `loungeLanguageOptions` L5888 · `filterLoungeRooms` L5896 · `sortedLoungeRooms` L5902 · `updateLoungeLangButton` L5928 · `renderLoungeLangMenu` L5936 · `afterLoungeLangChange` L5980 · `toggleLoungeLangMenu` L5985 · `loungeTypeSymbols` L5992 · `formatRoomAge` L6000 · `renderLoungeRooms` L6015 · `openLoungeModal` L6144 · `loadLounge` L6157 · `openCreateRoomModal` L6171 · `aiAction` L6221 · `showView` L6229 · `saveHostSettings` L6237 · `init` L6298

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
| 352 | `req.method === 'GET' && p === '/api/update/status'` |
| 355 | `req.method === 'POST' && p === '/api/update/check'` |
| 363 | `req.method === 'POST' && p === '/api/update/install'` |
| 398 | `req.method === 'GET' && p === '/api/accounts'` |
| 401 | `req.method === 'POST' && p === '/api/accounts'` |
| 460 | `req.method === 'GET' && p === '/api/state'` |
| 467 | `req.method === 'GET' && p === '/api/history/rooms'` |
| 472 | `req.method === 'GET' && p === '/api/history/log'` |
| 479 | `req.method === 'GET' && p === '/api/history'` |
| 491 | `req.method === 'POST' && p === '/api/send'` |
| 545 | `p === '/api/ai/presets'` |
| 604 | `req.method === 'POST' && p === '/api/ai'` |
| 674 | `req.method === 'POST' && p === '/api/mod'` |
| 697 | `req.method === 'GET' && p === '/api/lounge'` |
| 765 | `req.method === 'POST' && p === '/api/room'` |
| 810 | `req.method === 'GET' && p === '/api/banlist'` |
| 816 | `req.method === 'POST' && p === '/api/banlist'` |
| 838 | `req.method === 'GET' && p === '/api/music/search'` |
| 850 | `req.method === 'POST' && p === '/api/music/play'` |
| 858 | `req.method === 'POST' && p === '/api/music/fav'` |
| 868 | `req.method === 'POST' && p === '/api/music/fm'` |
| 880 | `req.method === 'POST' && p === '/api/music/config'` |
| 896 | `req.method === 'GET' && p === '/api/export'` |
| 914 | `req.method === 'POST' && p === '/api/view'` |

## 前端关键键与常量（src/public/app.js）

- localStorage 键：`CURRENT_ACCOUNT_KEY` = `drrr-ai-current-account`；`THEME_KEY` = `drrr-panel-theme`；`FONT_KEY` = `drrr-panel-font`；`TRAYS_KEY` = `drrr-trays-open`；`SIDE_KEY` = `drrr-side-open`；`LOUNGE_DETAIL_KEY` = `drrr-lounge-detail`；`LOUNGE_SORT_KEY` = `drrr-lounge-sort`；`LOUNGE_LANG_KEY` = `drrr-lounge-lang`；`NP_VOL_KEY` = `drrr-np-volume`；`NP_CONSENT_KEY` = `drrr-np-consent`；`NP_SWITCH_PREF_KEY` = `drrr-np-switch-pref`；`NP_SONG_CHOICES_KEY` = `drrr-np-song-choices`
- 全局状态 `S` 字段：`accounts`、`accountId`、`state`、`seenTalkKeys`、`oldestTs`、`olderCursor`、`hasMore`、`loadingOlder`、`es`、`historyReady`、`pendingTalks`、`roomLoading`、`showRoomSwitchHistory`、`roomLoadSeq`、`talkStatuses`、`fontFaces`、`fonts`、`nicknames`、`banlistDirty`、`hostEditing`、`hostSaving`、`musicSongs`、`fmEnabled`、`loungeRooms`、`dmTarget`、`avClickTimer`、`histSeq`、`dragAcctId`、`acctDragMoved`、`acctDragAt`、`acctPendingRender`、`unreadNew`、`stickBottom`、`railFirstEntry`、`railPinned`、`railOverlay`、`selectedMember`
