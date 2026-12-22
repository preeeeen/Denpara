# Denpara 符号索引（自动生成）

> 由 `tools/refresh-symbol-map.js` 扫描当前源码生成，**不要手改**；修改代码后重新运行工具即可。
> 行号只用于快速定位；文件变化后优先按符号名搜索。项目内命令：`node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md`。

## 文件概览

| 文件 | 行数 | 职责 |
|---|---:|---|
| `index.js` | 66 | 启动入口：加载配置 → AccountManager → PanelServer → startAll |
| `watchdog.js` | 199 | 守护进程：健康检查/崩溃重启/回房/单实例锁 |
| `src/accounts.js` | 2848 | AccountRuntime（账号运行时）+ AccountManager（多账号管理） |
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
| `src/server.js` | 1294 | PanelServer：HTTP 静态资源/API/SSE/配置保存/更新路由 |
| `src/store.js` | 90 | JSON 原子持久化 / 路径 / debouncedSaver |
| `src/talk.js` | 488 | talk 规范化 / 系统文案本地化 / 原生命令解析 / URL/mention 工具 |
| `src/updater.js` | 747 | 在线更新：GitHub 分支版本检查 / ZIP 解压 / 敏感信息复制 / 程序替换 |
| `src/public/app.js` | 6560 | 面板前端纯 JS：状态/SSE/渲染/配置/音乐/更新 |
| `src/public/temp-log-viewer.js` | 920 | 临时聊天记录查看器（独立模块） |
| `src/public/avatar-palettes.js` | 143 | 头像配色预设 |

## index.js

- 顶层函数/箭头函数：`consoleLine` L11 · `main` L16

## watchdog.js

- 顶层函数/箭头函数：`sleep` L26 · `log` L28 · `archiveLog` L35 · `rememberRoom` L49 · `recallRoom` L61 · `getState` L68 · `joinRoom` L76 · `hasExited` L88 · `startClient` L92 · `mainLoop` L110

## src/accounts.js

- **class `AccountRuntime`** — L232

  `constructor` L240 · `_loadRoomLogs` L426 · `_saveChatIndexNow` L456 · `_scheduleSaveChatIndex` L466 · `_onChatLogPushed` L475 · `_roomBucketKey` L488 · `_ensureRoomBucket` L494 · `_activateRoomBucket` L525 · `_pushRoomSwitchLog` L552 · `_beginRoomHistoryGate` L569 · `_appendSelfJoinLog` L603 · `_finalizeRoomHistory` L632 · `_historyGateActive` L650 · `_bufferLiveTalk` L655 · `_bumpUnread` L666 · `listHistoryRooms` L680 · `_logLine` L699 · `emit` L706 · `pushState` L711 · `_applyRoomMetaPatchToRoom` L716 · `_applyRoomMetaPatch` L753 · `_roomMetaPatchFromTalk` L767 · `colorRoomId` L789 · `roomKey` L797 · `_annotateTalk` L801 · `pushSelfMusicShare` L813 · `_recordMusicPlay` L866 · `_recordNpHistory` L896 · `addMusicFavorite` L915 · `removeMusicFavorite` L939 · `toTalk` L950 · `setMode` L962 · `_goFull` L1007 · `_goOffline` L1018 · `_newestTalkTime` L1038 · `_wakeLoop` L1048 · `_sleep` L1053 · `start` L1071 · `stop` L1079 · `destroy` L1088 · `requestRelogin` L1090 · `findRoomIdByName` L1102 · `_afterEnterRoom` L1109 · `joinConfiguredRoom` L1132 · `_joinRoomShared` L1159 · `manualJoin` L1183 · `manualLeave` L1215 · `nativeLeave` L1228 · `rememberTalkId` L1240 · `_rememberUser` L1251 · `_findKnownUser` L1274 · `_mergeKnownUser` L1284 · `_enrichTalkUsers` L1302 · `_acceptOwnNativeEcho` L1328 · `_presenceFamily` L1343 · `_presenceSubject` L1351 · `_markPresence` L1363 · `_presenceStateMap` L1369 · `_presenceSubjectKeys` L1381 · `_getPresenceState` L1390 · `_setPresenceState` L1400 · `_reconcilePresenceStates` L1408 · `_syncRoomUsersFromPresence` L1431 · `diffUsers` L1464 · `processTalk` L1478 · `_enrichMusicTalk` L1579 · `_loadRoomHistory` L1612 · `handleSocketTalk` L1681 · `handleSocketRewind` L1709 · `handleSocketControl` L1722 · `ensureSocket` L1774 · `pollOnce` L1792 · `_loginShared` L1955 · `_ensureLoggedIn` L1979 · `_ensureInRoom` L2001 · `_isActive` L2056 · `_onlineStep` L2058 · `_handleLoopError` L2077 · `_runLoop` L2109 · `_mapLogEntry` L2125 · `formatLogEntry` L2157 · `_resolveHistoryBucket` L2160 · `recentHistory` L2176 · `getHistory` L2183 · `exportText` L2214 · `exportRich` L2251 · `snapshot` L2308

- **class `AccountManager`** — L2471

  `constructor` L2475 · `accountDataDir` L2487 · `load` L2490 · `_normalizeRoot` L2511 · `_migrateLegacy` L2529 · `saveConfig` L2557 · `setPanel` L2566 · `broadcast` L2568 · `pushState` L2572 · `accountsChanged` L2577 · `applyRoomMetaChange` L2588 · `listAccounts` L2606 · `reorderAccounts` L2634 · `markRead` L2650 · `setBackground` L2660 · `setAvatarPalette` L2671 · `setAccountSoundEffects` L2684 · `syncRoomNp` L2696 · `rememberMusicShare` L2724 · `findMusicShare` L2744 · `getRuntime` L2764 · `getAccountConfig` L2766 · `initRuntimes` L2769 · `_createRuntime` L2773 · `startAll` L2784 · `addAccount` L2789 · `removeAccount` L2817 · `setMode` L2829 · `stopAll` L2837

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

  `constructor` L26 · `start` L42 · `broadcast` L54 · `broadcastAll` L76 · `isWatched` L84 · `_json` L91 · `_body` L97 · `_spawnUpdateRestartHelper` L110 · `_exitForUpdate` L151 · `_static` L161 · `_fontsDir` L185 · `_fontsManifestFile` L188 · `_loadFontsManifest` L191 · `_saveFontsManifest` L203 · `_fontListPublic` L206 · `_fontFamilyId` L209 · `_rt` L217 · `_route` L224 · `_presetsFile` L936 · `_loadAiPresets` L940 · `_saveAiPresets` L945 · `_presetSummary` L949 · `_preparePresetAi` L968 · `_applySave` L1046


## src/store.js

- 顶层函数/箭头函数：`ensureDir` L14 · `resolveFile` L17 · `accountDir` L23 · `legacyDataDir` L29 · `loadJSONFile` L31 · `saveJSONFile` L40 · `loadJSON` L53 · `saveJSON` L59 · `debouncedSaver` L65

## src/talk.js

- 顶层函数/箭头函数：`nameOf` L7 · `normalizeUserRef` L19 · `parseDrrrCommand` L47 · `mentionOf` L67 · `musicArtistText` L74 · `musicDisplayLabel` L85 · `playlistNameOf` L95 · `trimUrlTail` L102 · `isImageUrl` L126 · `extractImageUrl` L149 · `normalizeAttachmentUrl` L164 · `findMentionIds` L180 · `musicEventText` L196 · `localizeEventText` L217 · `buildDisplayMessage` L290 · `targetNameFromTalk` L325 · `descriptionFromTalk` L340 · `normalizeTalk` L353 · `rawLogMessage` L439 · `formatLogMessage` L448

## src/updater.js

- **class `Updater`** — L338

  `constructor` L339 · `_setState` L364 · `_readRecord` L366 · `getCurrentVersion` L373 · `getStatus` L375 · `markRestarting` L390 · `_request` L392 · `_httpError` L401 · `_requestRetry` L418 · `_fetchBranches` L431 · `_parseBranchPackageText` L453 · `_fetchBranchPackage` L461 · `_check` L492 · `checkForUpdates` L533 · `_downloadArchive` L557 · `_validateExtracted` L574 · `_activateProgram` L589 · `_writeRecord` L647 · `installUpdate` L654 · `_install` L662

- 顶层函数/箭头函数：`parseSemver` L31 · `normalizeVersion` L43 · `compareVersions` L50 · `versionFromBranch` L83 · `cleanBase` L92 · `validRepo` L93 · `readPackageJson` L94 · `readCurrentVersion` L103 · `extractZipBuffer` L117 · `locatePackageRoot` L189 · `syntaxCheckTree` L197 · `isSensitiveRootName` L226 · `isInsideDir` L229 · `sha256File` L233 · `copyFileVerified` L238 · `copyFileBestEffort` L254 · `copySensitiveInfo` L275

## src/public/app.js

- 顶层函数/箭头函数：`$` L7 · `esc` L8 · `toast` L13 · `apiGet` L21 · `post` L31 · `accountUrl` L45 · `sleep` L50 · `savedThemeId` L126 · `applyTheme` L133 · `renderThemePicker` L146 · `legacyIdbOpen` L172 · `legacyIdbAll` L184 · `legacyIdbDelete` L194 · `arrayBufferToBase64` L204 · `legacyFontBuffer` L213 · `sniffFontExt` L219 · `fetchFontBuffer` L228 · `registerFontFace` L233 · `migrateLegacyFonts` L242 · `loadImportedFonts` L271 · `currentFontSettings` L312 · `applyFontSettings` L324 · `renderFontList` L344 · `bindAppearance` L408 · `avatarShadowFor` L502 · `avatarPaletteOf` L508 · `avatarGradientOf` L516 · `normMode` L529 · `accountById` L533 · `accountLabelOf` L536 · `hexToRgb` L542 · `rgbHex` L547 · `pickHex` L550 · `watermarkColor` L555 · `themeBgHex` L561 · `normalizeBg` L568 · `applyChatBackground` L588 · `applyChatBgForCurrentAccount` L615 · `applyAccounts` L621 · `loadAccounts` L629 · `markAccountRead` L635 · `finishAccountDrag` L644 · `bindAccountDrag` L675 · `replayAcctPop` L708 · `renderAccounts` L715 · `closeCtxMenu` L775 · `openCtxMenu` L779 · `openAccountMenu` L797 · `toggleAccountSound` L820 · `openAvatarPaletteModal` L835 · `openBackgroundModal` L1017 · `setAccountMode` L1119 · `renameAccount` L1127 · `removeAccount` L1137 · `openAddAccountModal` L1150 · `switchAccount` L1189 · `updateDmChip` L1206 · `clearDmTarget` L1218 · `enterDm` L1222 · `insertMention` L1231 · `hideMentionPopup` L1254 · `mentionQueryAtCaret` L1264 · `mentionMembers` L1280 · `positionMentionPopup` L1307 · `paintMentionActive` L1327 · `updateMentionPopup` L1338 · `chooseMention` L1396 · `moveMentionActive` L1412 · `bindMentionPopup` L1419 · `resetMsgHistory` L1469 · `rememberSelfTalkText` L1474 · `collectOwnMessageHistory` L1479 · `setComposerHistoryValue` L1504 · `composerHistoryUp` L1512 · `composerHistoryDown` L1528 · `canStartComposerHistory` L1545 · `resetTalkViewOnly` L1554 · `resetViewState` L1575 · `connectSoundStream` L1591 · `connectStream` L1610 · `clearRoomLoading` L1713 · `renderRoomSwitchPlaceholder` L1718 · `finishRoomHistoryLoad` L1744 · `loadHistory` L1750 · `refreshState` L1800 · `onState` L1808 · `hostEditingIn` L1920 · `renderTopRoom` L1924 · `renderRoomInfo` L1943 · `beginHostEdit` L1978 · `memberAction` L2049 · `copyText` L2061 · `fallbackCopy` L2069 · `renderHostOptions` L2077 · `renderMembers` L2091 · `isMobileSideLayout` L2197 · `deviceText` L2210 · `deviceIcon` L2216 · `fmtTalkTime` L2221 · `dayKeyOfTs` L2230 · `fmtChatDate` L2238 · `renderDateSep` L2245 · `refreshDateSeparators` L2256 · `colorForUser` L2270 · `readableOn` L2283 · `recolorChatNames` L2291 · `trimUrlTail` L2321 · `isImageUrl` L2340 · `appendChatText` L2356 · `isSysNameBoundary` L2410 · `isRealSysName` L2413 · `resolveSysUserInfo` L2418 · `collectSysActors` L2446 · `ensureSysUserCard` L2472 · `closeSysUserCard` L2501 · `showSysUserCard` L2509 · `toggleSysUserCard` L2556 · `makeSysUserNameEl` L2560 · `appendInteractiveSysText` L2581 · `talkNameOf` L2625 · `talkMentionOf` L2631 · `talkPlaylistName` L2636 · `talkMusicLabel` L2641 · `talkMusicEventText` L2653 · `localizeTalkEventText` L2672 · `finalizeTalkMessage` L2720 · `fromLiveTalk` L2743 · `fromHistoryItem` L2765 · `renderTalkNode` L2790 · `talksAtBottom` L2943 · `scrollTalksToBottom` L2948 · `scrollTalksToLatest` L2956 · `scrollTalksToEarliest` L2965 · `soundFxEnabled` L2988 · `accountSoundEnabled` L2993 · `officialLoudness` L3003 · `sfxAudio` L3010 · `playSfx` L3023 · `preloadSfx` L3035 · `soundDedupeHit` L3047 · `isDuplicateNotificationSound` L3060 · `playTalkSound` L3094 · `applyTalkStatusToEl` L3132 · `onTalkStatus` L3163 · `addLiveTalk` L3173 · `onTalkEvent` L3197 · `isNarrowChatBar` L3201 · `syncMobileRailUi` L3206 · `markMobileAccountEntered` L3239 · `toggleMobileRailPinned` L3246 · `closeMobileRailOverlay` L3257 · `updateHistoryMeta` L3263 · `updateChatNewBtn` L3275 · `setUnreadNew` L3289 · `updateLoadOlderBtn` L3295 · `onLoadOlderClick` L3322 · `loadOlderTalks` L3327 · `nowHms` L3365 · `setTraysOpen` L3368 · `initTrays` L3383 · `setSideOpen` L3391 · `initSideDrawer` L3416 · `updateTraysSummary` L3427 · `appendLogLine` L3441 · `firstImageUrlInText` L3455 · `updateComposerPlaceholder` L3472 · `autoGrowComposer` L3477 · `resetComposerAfterSubmit` L3494 · `showCommandFeedback` L3514 · `pumpSendQueue` L3536 · `sendChat` L3565 · `updateMediaButton` L3594 · `bindMediaBar` L3599 · `exportLog` L3617 · `npChoiceKey` L3708 · `npSongChoiceMap` L3711 · `npSongChoiceGet` L3727 · `npSongChoiceSet` L3732 · `npRememberEndedKey` L3743 · `npProbeDuration` L3750 · `npIsAlive` L3807 · `npViewedAliveForUi` L3829 · `npConsentSet` L3846 · `npSetConsent` L3855 · `npHasConsent` L3861 · `npAccountLabel` L3864 · `npActiveInfo` L3870 · `roomSyncedNpInfo` L3872 · `viewedNpInfo` L3892 · `artistText` L3893 · `songLabel` L3898 · `npInfo` L3904 · `currentNp` L3922 · `npRawPosition` L3927 · `npPosition` L3933 · `npTimeExpired` L3940 · `npEnded` L3944 · `npFmt` L3964 · `loadNpAudio` L3968 · `updateNpTime` L3985 · `syncListenEnabled` L3992 · `setNpPlayButton` L3995 · `syncNpPlay` L4004 · `npAutoplayIfAlive` L4028 · `setNpRoomNowUi` L4046 · `npPlayViewedNow` L4069 · `npAdoptCurrentSong` L4087 · `npSwitchToViewedSong` L4109 · `updateNpBar` L4125 · `npTick` L4269 · `clampNpVolume` L4291 · `npSavedVolume` L4296 · `applyNpVolume` L4303 · `bindNpBar` L4315 · `uiDialogClose` L4376 · `uiDialogOpen` L4397 · `uiConfirm` L4445 · `uiPrompt` L4448 · `bindUiDialog` L4451 · `runModalCleanup` L4490 · `closeModal` L4495 · `openFormModal` L4501 · `openTextModal` L4512 · `optionsHtml` L4536 · `chkHtml` L4546 · `cfgModuleHead` L4551 · `cfgModule` L4558 · `featBar` L4562 · `whitelistToLines` L4571 · `combinedWhitelistToLines` L4580 · `parseWhitelistLines` L4583 · `parseCombinedWhitelist` L4600 · `buildFeatureBars` L4613 · `buildListSection` L4639 · `splitListText` L4654 · `aiTypeOptions` L4658 · `aiAddrPlaceholder` L4668 · `buildAiCardHtml` L4676 · `renderAiCards` L4710 · `collectAiCards` L4718 · `bindAiEditor` L4768 · `bindAiTabs` L4804 · `validateAiListForSave` L4818 · `readRulesPayload` L4836 · `collectAiPresetFromForm` L4876 · `renderAiPresetList` L4918 · `loadAiPresetsIntoDrawer` L4940 · `bindAiPresets` L4947 · `buildScheduleSection` L4998 · `buildRulesSection` L5013 · `updateUiEls` L5054 · `formatUpdateBranches` L5062 · `renderUpdateUi` L5069 · `loadUpdateStatusIntoDrawer` L5112 · `onCheckUpdateClick` L5123 · `stopUpdatePolling` L5148 · `startUpdatePolling` L5152 · `waitForUpdateRestart` L5163 · `onInstallUpdateClick` L5196 · `bindUpdateControls` L5244 · `buildConfigHtml` L5254 · `renderNickCapsules` L5350 · `addNicknames` L5367 · `bindNickCapsules` L5374 · `loadBanlistIntoDrawer` L5391 · `openConfig` L5405 · `saveFeatureToggle` L5499 · `saveConfigModule` L5514 · `renderMusicDrawerFromState` L5615 · `musicKeyOf` L5640 · `isMusicFav` L5647 · `appendLibrarySongRow` L5652 · `renderMusicLibrary` L5692 · `switchMusicTab` L5709 · `toggleMusicFavorite` L5714 · `openMusicDrawer` L5728 · `musicSearch` L5734 · `renderMusicSongs` L5744 · `playSong` L5802 · `loungeDetailOn` L5816 · `loungeSortMode` L5820 · `nextLoungeSortMode` L5826 · `updateLoungeSortButton` L5831 · `loungeLangFilter` L5847 · `saveLoungeLangFilter` L5853 · `loungeLanguageName` L5858 · `loungeLanguageOptions` L5864 · `filterLoungeRooms` L5872 · `sortedLoungeRooms` L5878 · `updateLoungeLangButton` L5904 · `renderLoungeLangMenu` L5912 · `afterLoungeLangChange` L5956 · `toggleLoungeLangMenu` L5961 · `loungeTypeSymbols` L5968 · `formatRoomAge` L5976 · `renderLoungeRooms` L5991 · `openLoungeModal` L6120 · `loadLounge` L6133 · `openCreateRoomModal` L6147 · `aiAction` L6197 · `showView` L6205 · `saveHostSettings` L6213 · `init` L6274

## src/public/temp-log-viewer.js

- 顶层函数/箭头函数：`viewerAtBottom` L525

## HTTP 路由（src/server.js）

| 行 | 条件/路由 |
|---:|---|
| 234 | `req.method === 'GET' && p === '/api/sound-stream'` |
| 246 | `req.method === 'GET' && p === '/api/stream'` |
| 264 | `p === '/api/fonts/file'` |
| 280 | `p === '/api/fonts'` |
| 340 | `req.method === 'POST' && p === '/api/client/config'` |
| 351 | `req.method === 'GET' && p === '/api/update/status'` |
| 354 | `req.method === 'POST' && p === '/api/update/check'` |
| 362 | `req.method === 'POST' && p === '/api/update/install'` |
| 397 | `req.method === 'GET' && p === '/api/accounts'` |
| 400 | `req.method === 'POST' && p === '/api/accounts'` |
| 459 | `req.method === 'GET' && p === '/api/state'` |
| 466 | `req.method === 'GET' && p === '/api/history/rooms'` |
| 471 | `req.method === 'GET' && p === '/api/history'` |
| 483 | `req.method === 'POST' && p === '/api/send'` |
| 537 | `p === '/api/ai/presets'` |
| 596 | `req.method === 'POST' && p === '/api/ai'` |
| 666 | `req.method === 'POST' && p === '/api/mod'` |
| 689 | `req.method === 'GET' && p === '/api/lounge'` |
| 757 | `req.method === 'POST' && p === '/api/room'` |
| 802 | `req.method === 'GET' && p === '/api/banlist'` |
| 808 | `req.method === 'POST' && p === '/api/banlist'` |
| 830 | `req.method === 'GET' && p === '/api/music/search'` |
| 842 | `req.method === 'POST' && p === '/api/music/play'` |
| 850 | `req.method === 'POST' && p === '/api/music/fav'` |
| 860 | `req.method === 'POST' && p === '/api/music/fm'` |
| 872 | `req.method === 'POST' && p === '/api/music/config'` |
| 888 | `req.method === 'GET' && p === '/api/export'` |
| 906 | `req.method === 'POST' && p === '/api/view'` |

## 前端关键键与常量（src/public/app.js）

- localStorage 键：`CURRENT_ACCOUNT_KEY` = `drrr-ai-current-account`；`THEME_KEY` = `drrr-panel-theme`；`FONT_KEY` = `drrr-panel-font`；`TRAYS_KEY` = `drrr-trays-open`；`SIDE_KEY` = `drrr-side-open`；`LOUNGE_DETAIL_KEY` = `drrr-lounge-detail`；`LOUNGE_SORT_KEY` = `drrr-lounge-sort`；`LOUNGE_LANG_KEY` = `drrr-lounge-lang`；`NP_VOL_KEY` = `drrr-np-volume`；`NP_CONSENT_KEY` = `drrr-np-consent`；`NP_SWITCH_PREF_KEY` = `drrr-np-switch-pref`；`NP_SONG_CHOICES_KEY` = `drrr-np-song-choices`
- 全局状态 `S` 字段：`accounts`、`accountId`、`state`、`seenTalkKeys`、`oldestTs`、`olderCursor`、`hasMore`、`loadingOlder`、`es`、`historyReady`、`pendingTalks`、`roomLoading`、`showRoomSwitchHistory`、`roomLoadSeq`、`talkStatuses`、`fontFaces`、`fonts`、`nicknames`、`banlistDirty`、`hostEditing`、`hostSaving`、`musicSongs`、`fmEnabled`、`loungeRooms`、`dmTarget`、`avClickTimer`、`histSeq`、`dragAcctId`、`acctDragMoved`、`acctDragAt`、`acctPendingRender`、`unreadNew`、`stickBottom`、`railFirstEntry`、`railPinned`、`railOverlay`、`selectedMember`
