# 功能卡：面板前端（`src/public/`）

## 文件与结构
- `index.html`（静态壳/全部 DOM id；按顺序加载 `avatar-palettes.js`、`personal.js`、`app.js`，末尾 `temp-log-viewer.js`）；`style.css`（主题变量、布局、所有界面）；`skin-island.css`（动物岛皮肤，`:root[data-theme="island"]` 作用域）；`app.js`（约 6560 行纯 JS，无模块/无构建）；`sounds/*.wav`、`fonts/*`。
- 运行方式：浏览器访问 `http://127.0.0.1:<panelPort>/`；静态由 `server._static` 提供，所有数据经 `fetch('/api/...')` + EventSource SSE。

## 全局状态与入口（`app.js`）
- `S = { accounts, accountId, state, seenTalkKeys, oldestTs, olderCursor, hasMore, loadingOlder, es, historyReady, pendingTalks, roomLoading, showRoomSwitchHistory, roomLoadSeq, talkStatuses, fontFaces, fonts, nicknames, banlistDirty, hostEditing, hostSaving, musicSongs, fmEnabled, loungeRooms, dmTarget, ... }`（未持久化的页面运行态都在这）。
- 启动：末尾 `if (document.readyState === 'loading') addEventListener('DOMContentLoaded', init); else init();`；`init()` 绑定主题/字体/音频/输入/按钮/右键菜单，`loadAccounts()` 后选当前账号（`CURRENT_ACCOUNT_KEY`），`connectSoundStream()`、`connectStream(accountId)`。
- 网络：`apiGet(url)`、`post(url,body)`（错误返回 `{ok:false,error}`）；`accountUrl(path,accountId)` 拼 `?account=`；`sleep`；`toast(msg,ms)`；`uiConfirm/uiPrompt`（自定义弹窗，不用原生 confirm）。
- SSE：`connectStream(id)`（`streamSeq` 防串号）：监听 `/api/stream?account=` 的 `state`（→`onState`）、`talk`（→`onTalkEvent`/`addLiveTalk`）、`talk-status`、`logback/log/thought`、`room`、`history`、`accounts` 等；`connectSoundStream()` 独立订阅 `/api/sound-stream` 的 `sound-talk` 播放其他账号提示音。
- 状态渲染：`onState(st)` 更新顶栏/房间/成员/聊天背景/音乐等（`renderTopRoom`、`renderRoomInfo`、`renderHostOptions`、`renderMembers`、`updateNpBar`、`renderMusicDrawerFromState`…）；`refreshState()` GET `/api/state`。`hostEditingIn(container)` 防止重渲染打断 inline edit。

## 主要功能区及入口（按改需求定位）
- 左侧账号栏/头像菜单：`loadAccounts`、`renderAccounts`、`applyAccounts`、`switchAccount`、`openAccountMenu`、`addAccountModal`、`toggleAccountSound`。
- 聊天发送/输入：`sendChat`、`SEND_QUEUE`、`resetComposerAfterSubmit`、`pumpSendQueue`、`bindMentionPopup`（@ 候选）、`collectOwnMessageHistory`/`msgHistory`（↑ 上一条历史）、`bindMediaBar`（URL 附件）。
- 进房历史加载：`connectStream` 的 `room` 事件先 `resetTalkViewOnly` + 占位，然后**立即** `finishRoomHistoryLoad(rl)` 加载一次已持久化/基线历史（不再等 `history-done`/5s 超时）；`history-done` 到达时如果 rl 已完成或已提前加载，会保留 `pendingTalks` 再完整重拉；`history` 事件（迟到 rewind 合并后）同样重拉；`loadHistory` 用 `S.histSeq`/`streamSeq` 丢弃过期响应，`historyReady` 前实时 talk 进 `S.pendingTalks`，加载完去重后追加。
- 在线成员栏：`onState` 每次收到 state 都调用 `renderMembers(st)`，数据源是 `state.room.users`。后端 `AccountRuntime.processTalk` 接受实时进出/踢出后通过 `_syncRoomUsersFromPresence` 即时改 `room.users` 并 `pushState()`，所以聊天提示和侧栏成员变化同一时刻发生；`pollOnce`/`accountsChanged` 仍兜底。
- 音效播放（消息效果音 section）：`soundFxEnabled()`=总开关 `client.soundEffects !== false`；`knockSoundMuted()`=`client.muteKnockSound === true`。`playTalkSound` 对 `type==='knock'` 在静音时提前 return（不排节拍、不占去重记录）；`playSfx` 对 `knock-*` 也在播放前再检查一次（覆盖敲门多节拍已排队后中途打开开关的情况）。普通消息/进场/离场等其它音效不受 `muteKnockSound` 影响；`force` 试听不受限。
- 临时聊天记录查看器（`temp-log-viewer.js` 独立模块，🗒️ 按钮）：保留本地 JSON/TXT 导入；新增从本地面板 `/api/accounts` + `/api/history/rooms` 读取账号/房间目录（按账号分组、显示条数/最近时间/当前房间），选择后用 `/api/history/log` 只读预览整房记录。`localStorage['denpara.tempLogViewer.selection.v1']` 记忆选中 `{accountId,roomKey,byAccount}`（按账号+房间ID，不存聊天内容），关闭重开自动加载，工具栏 `#tempLogRoomSwitch` 可切换，记忆坏/房间不存在回退选择框。搜索纯函数 `normalizeSearchFilters`、`hasActiveSearch`、`entryMatchesFilters`、`filterEntries`；工具栏 `#tempLogSearchKeyword`（消息/名字/ID/TC/私聊目标）、`#tempLogSearchSender`（发送者名字）、`#tempLogSearchTc`（from 与 toUser，忽略 # 和大小写）、`#tempLogSearchFrom/#tempLogSearchTo`（本地日期范围）、`#tempLogSearchClear/#tempLogSearchStatus`。过滤只改当前视图，仍按同一时间线样式渲染、支持加载更早/空结果提示，不改原记录；本地文件导入仍可用（不更新房间记忆）。
- 消息渲染：`SYSTEM_TYPES`、`fromLiveTalk`、`fromHistoryItem`、`finalizeTalkMessage`、`renderTalkNode`、`addLiveTalk`、`loadHistory`、`loadOlderTalks`、`renderMembers`、`collectSysActors`/`showUserCard`、`recolorChatNames`。
- 房主操作：`beginHostEdit`（双击房间名/人数/简介 inline 编辑，Enter/失焦保存、Esc 取消）、`saveHostSettings(kind,rawValue)`（调用 `/api/room action:'update'`，成功乐观改 `S.state.room` 并渲染，`setTimeout(refreshState,1500/5000)`；见 `room-metadata-sync.md`）、`renderHostOptions`/`saveHostSettings('dj'|'knock'|'history-marker')`。
- 配置抽屉：`openConfig()`（GET `/api/state` 后 `buildConfigHtml(st,isBot)` 填 `#drawerBody`；绑定 tabs/AI cards/预设/白名单/音效/`bindUpdateControls`）、`buildConfigHtml`（模块：账号 → 音效全局 → AI 配置[模型/触发/预设] → 定时播报 → 功能 → 名单 → 检查更新）、`saveConfigModule(module,st,isBot)`（`account|ai|features|schedule|lists`；调 `/api/ai action:'save'` / `/api/banlist`）、`saveFeatureToggle`、`collectAiCards`/`validateAiListForSave`/`readRulesPayload`/`collectAiPresetFromForm`、`loadAiPresetsIntoDrawer`/`bindAiPresets`。音效（全局）模块有总开关 `#cfg-sound-effects` 与子开关 `#cfg-sound-mute-knock`（静音敲门声，POST `muteKnockSound` 即存即生效；`S.state.client.muteKnockSound`）。
- 音乐抽屉/同步听：`openMusicDrawer`、`renderMusicDrawerFromState`、`musicSearch`/`renderMusicSongs`、`playSong`、`toggleMusicFavorite`、`bindNpBar`、`npInfo`、`npEnded`、`npProbeDuration`、`npIsAlive`、`npSongChoiceGet/Set`、`npAdoptCurrentSong`、`updateNpBar`、`npSwitchToViewedSong`、`npPlayViewedNow`、`setNpRoomNowUi`；localStorage 键 `drrr-np-volume`、`drrr-np-consent`、`drrr-np-song-choices`（`NP_SONG_CHOICES_KEY`）。
- 大厅/房间：`openLoungeModal`、`openCreateRoomModal`、`loadLounge`/`renderLoungeRooms`、`openRoomInfo`、`openSideDrawer`、`switchView`。
- 外观/主题/字体：`THEMES`（6+island）、`applyTheme`、`renderThemePicker`、`bindAppearance`、`loadImportedFonts`（`data/fonts/index.json` + IndexedDB `drrr-ai-fonts` 旧迁移）、`SYSTEM_FONTS`/`DEFAULT_FONT`；localStorage 键见常量 `*_KEY`。
- 更新：`UPDATE_UI`、`loadUpdateStatusIntoDrawer`、`renderUpdateUi`、`onCheckUpdateClick`、`onInstallUpdateClick`、`waitForUpdateRestart`、`bindUpdateControls`（见 `updater.md`）。
- 数据查看/导出：`showView(kind,title)`（POST `/api/view` → `openTextModal`）、`exportLog`；`btnSummary/btnProfiles/btnDaily/btnDiaries`。

## 关键契约 / 坑
- 不要引入构建/框架；保持脚本加载顺序：`personal.js` 必须在 `app.js` 前（`PERSONAL` 常量/`window.DRRR_PERSONAL`），`avatar-palettes.js` 同理；`temp-log-viewer.js` 独立。
- DOM id 在 `index.html` 与 `app.js` 大量直接绑定（`$ = document.getElementById`）；改/删 id 要全局搜索 `app.js`、`style.css`、`temp-log-viewer.js`、测试。新增表单注意 CSS 响应式和主题变量。
- 所有插入用户/远端数据的 HTML 用 `esc`/`textContent`；分支名/提交等远端文本只按纯文本渲染（如更新模块）。
- `onState` 可能在 inline edit 期间被 SSE 推来：用 `hostEditingIn`、`S.hostEditing/hostSaving` 防抖/防覆盖；`saveHostSettings` 成功后立刻更新 `S.state.room`，后端还会推 state。
- 长连接：切换账号/重载前关闭旧 `S.es`；SSE 自动重连；测试 jsdom 需桩 `EventSource` 或直接测试纯函数。
- 改 UI 后至少 `node --check src/public/app.js`；用临时副本 + 模拟 fetch/jsdom 或实际临时服务验证点击/DOM；不要用真实账号数据。
