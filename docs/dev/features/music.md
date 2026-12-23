# 功能卡：音乐（点歌 / 搜索 / FM / 专辑 / 同步听面板）

## 职责边界
- `src/music.js` 的 `MusicManager`：解析 `/点播`、`/点播专辑`、`/FM漫游` 等指令；搜索面板可查网易云/QQ，聊天点歌**只以网易云结果决定选哪首歌**，QQ 仅在网易无匹配或全部播放失败后兜底；负责原唱优先的选曲匹配（简繁、版本/歌手/意图一致性）、播放地址多级兜底、确认服务器 `np` 真正开始播放、FM 漫游、专辑连播与断点恢复；把播放/收藏/历史写入账号数据。
- **不负责**：DRRR 房间 np 的采集/SSE（`accounts.js`）、面板音频播放/同步听选择（`app.js` 的 `np*`/`Audio`/localStorage）、HTTP 路由（`server.js /api/music/*` 调用 `MusicManager`/账号方法）。

## 入口与关键方法
- `class MusicManager` 构造 `({client, config, dataDir, log, emit, albumStatePath, onHistory})`；`config` 为账号配置引用（读 `music.autoPlay/directMode/requestCooldownSec`、`music.apiBase/qqApiBase/icuApiBase/gdApiBase` 等）。
- 主要公开/半公开：`play(song)`、`quickPlay(keyword)`、`_quickPlayInner(keyword)`、`_thirdPartyEnabled()`、`_playOfficialOnly(song,fmTag)`、`_allowSongRequest(talk)`、`handleChat(talk)`（识别点播/专辑/FM 指令）、`nowPlaying()`、`startFm(byName)`、`stopFm(byName,reason)`、`quickPlayAlbum(query)`、`resumeAlbum(byName)`、`stopAlbum(...)`、`_fmNext()`、`_albumPlayNext()`、`_albumTick()`、`_confirmPlay(song,beforeSig,timeoutMs)`、`_findQqEquivalents(song,limit)`、`_onPlayed(song)`、`_notify(text)`。
- 辅助导出（底部 `module.exports`）：`nameConsistent`、`artistConsistent`、`versionConsistent`、`normalizeSong` 等纯匹配函数（见源码导出）；这些适合直接单测，不必启网络。

## 配置与数据
- 每账号 `accounts[].music`：`autoPlay`（bot 默认 true、chat 默认由 `personal.CHAT_MUSIC_AUTOPLAY_DEFAULT`）、`directMode`（默认 true；**第三方直链优先开关**：true 先请求 `.icu`/GD Studio，失败才回退同曲官方地址；false 完全不请求第三方音源直链，只发官方网易页面/QQ 官方链接，原唱选曲不变）、`requestCooldownSec`（默认 5，**按发言人 ID/昵称分别计时**，点歌与点专辑共用，`0` 真正关闭）；音乐抽屉的「第三方直链优先」复选框 `#m-direct` 通过 `/api/music/config` 读写 `directMode`，全局 `music.apiBase/qqApiBase/icuApiBase/gdApiBase` 等仍由 `config.js`/`server.js` 保存。
- 账号数据：`data/accounts/<id>/album-resume.json`（专辑断点：`_saveAlbumState/_loadAlbumState/_clearAlbumState` + `albumStatePath`）、`music-favorites.json`、`music-history.json`（`accounts.js` 的 `_recordMusicPlay/_recordNpHistory/addMusicFavorite/removeMusicFavorite` 维护并截取最近 100 条进 `snapshot().music`）；`MusicManager` 通过 `onHistory` 回调记录播放。
- 跨账号分享信息：`AccountManager.rememberMusicShare/findMusicShare`（同房间点歌成功时由 `music._onShared` 写入，用于补全其他账号看到的歌名/歌手）。
- `np` 来源：`client.room.np || room.music`，`accounts.pollOnce` 比较 `npSig` 并 `syncRoomNp`/`notifyState`。

## 指令 / 触发（见 `README.md` 指令速查）
- `/点播 歌名`（唯一点歌入口）、`/点播专辑 专辑名`、`/结束专辑`（`/停止专辑`/`/取消专辑`）、`/继续专辑`（`/接着专辑`/`/继续播放专辑` 等）、`/FM漫游`（`/FM停止`/`/FM关掉`/`/FM停`）、`/FM结束`、以及主人在线指令之外的音乐相关触发。
- 触发词解析：`handleChat` 用共享 `src/public/bot-commands.js` 的 `BotCommands.matchCommand(text, config.ai.commandAliases, 'music')` 命中逻辑指令（`song`/`album`/`album-stop`/`album-resume`/`fm-start`/`fm-stop`），再分派原 `quickPlay`/`quickPlayAlbum`/`stopAlbum`/`resumeAlbum`/`startFm`/`stopFm`。未自定义时保留上方旧默认写法；某条指令配置了 `accounts[].ai.commandAliases[指令ID]` 后旧默认写法全部停用，只按自定义别名匹配（需 `/` 或 `／` 开头，点播/点播专辑后接空白或可选 `:`/`：` 再跟参数，参数原样传原逻辑）。详见 [`bot-commands.md`](bot-commands.md)。
- 指令白名单：`handleChat` 命中后先 `BotCommands.isCommandAllowed(talk, config.ai.commandWhitelist)`；独立开关开启时只有名单内成员（名字/Tripcode，规则见 `bot-commands.md`）的点歌指令会被执行，名单外直接记日志并返回 `true`（不点歌、不耗冷却、不发失败/成功提示、不进入 AI）。关闭时公开点歌指令仍对所有人开放；与保护白名单/音乐 autoPlay/冷却无关。
- `autoPlay=false` 时不响应聊天点播/点播专辑（包括其自定义别名）；FM 漫游与专辑停止/继续仍可用。bot 默认开启，chat 默认关闭。
- 点歌自动回复：6 条指令全部纳入 `ai.commandReplies`，默认 `''`。`MusicManager._commandReplyText(commandId, talk, vars?)`/`_sendCustomCommandReply(commandId, talk, vars?)` 取模板并渲染 `{user}`；传入 `vars` 时按 `renderCommandReply` 规则替换额外占位符。`/点播`（`song`）的 `handleChat` 成功分支传 `{song: r.title || r.name, artist: r.artist}`，其中 `_playCandidates` 成功返回新增 `title`（实际播放版本的歌名）与 `artist`（歌手），`r.name` 仍是「歌名 - 歌手」显示名；所以成功回复模板可用 `{user}`、`{song}`、`{artist}`（如 `为您献上{song}喵~`）。`album`/`album-resume`/`fm-start`/`fm-stop`/`album-stop` 及失败回复不传 vars，模板里的 `{song}` 仍原样保留；旧测试桩只返回 `{ok:true,name}` 时 `{song}` 回退为 `name`。有非空模板时用 `_sendAsBot`（生产由 `accounts.js` 注入 `ai.sendAsBot`，普通公开消息、严格遵守 `ai.meMode`）发送自定义回复。`song`/`album`/`album-resume` 只在对应 `quickPlay`/`quickPlayAlbum`/`resumeAlbum` 返回 `ok:true` 后发成功回复，失败/冷却走独立失败回复（见下）。`fm-start` 自定义回复替代原 `/me` 开启通知；`fm-stop`/`album-stop` 仅在确实停止成功（`stopFm` 返回 wasRunning、`stopAlbum` 返回 true）时以自定义回复替代原 `/me` 停止通知；本来没运行/没在播时不发成功回复，转而进入失败回复分支（关闭静默；开启且自定义非空才发，空白仍静默）。自动停止或面板/自动调用 `startFm/stopFm/stopAlbum` 不传抑制选项，仍发原通知。留空时不新增成功消息（`song`/`album`/`album-resume`）或保持原 `/me` 通知（FM/专辑停止）。点播专辑/继续专辑原有的曲目播放进度 `/me` 仍照旧。`startFm(byName,opts)`/`stopFm(byName,reason,opts)`/`stopAlbum(from,reason,opts)` 新增可选 `{suppressReply:true}`，旧调用兼容。
- 点歌失败回复：`ai.commandFailureReplies` 中 6 条点歌各有独立 `{enabled,text}`，默认关闭留白。`MusicManager._commandFailureReplyText`/`_sendCommandFailure`：**关闭时失败/错误提示完全不发**（含原来 `❌ @用户 …失败：原因` 也不再发，旧行为已变更）；开启且模板非空时用普通公开消息 `_sendAsBot(rendered)`（`{user}` 渲染，遵守 `ai.meMode`，独立实例按 meMode 直接 `client.sendMessage`）替代原错误；开启但模板空白时沿用原错误 fallback（`song`/`album`/`album-resume` 的 quiet 错误消息）。`fm-start`/`fm-stop`/`album-stop` 抛异常或 `fm-stop` 未运行/`album-stop` 无专辑属于失败分支，没有原错误 fallback（仅开启且非空才发）；`song`/`album` 冷却拒绝也进入失败分支（无原错误 fallback，仅开启且非空才发）。`autoPlay=false`、空关键词/占位词、指令白名单拒绝仍不响应/静默忽略，不发失败回复。成功回复与失败回复互斥；只有指令回执走失败回复，FM/专辑自动停止/进度通知照旧。

## 播放兜底 / 不变量
- 播放判定必须看服务器房间 `np` 真的变为目标歌（`_confirmPlay`），不能仅凭接口 200。**选曲身份与播放地址分离**：`directMode=true` 时，选定网易歌曲先 `.icu` HTTPS CDN 直链→GD Studio→同曲网易匿名外链→同曲网易官方页面→同歌手录音室版→QQ 同名同歌手同版本；`directMode=false`：同曲网易官方页面→QQ 官方匿名/页面，不请求第三方直链。`play()`（面板/FM/专辑/QQ 源）与 `_quickPlayInner`（聊天）都必须保持这个顺序，不能把官方匿名探测放回第三方直链之前。`_thirdPartyEnabled()` 只控制播放源，不改变网易主选/原唱排序/QQ 最后兜底；`play`/`_playCandidates` 处理超时、瞬时失败、取消/打断、防止并发重入。
- **选曲优先级不变量**：`_quickPlayInner` 的 `neCandidates`/`ref` 只能由网易云候选经 `rankSongs/pickNeteaseCandidates` 产生；QQ 不得参与“原唱识别”、不能过滤或清空网易候选。网易没有高置信度候选时不按搜索原始顺序猜歌；只有网易候选全部播放失败（或没有候选）才搜索 QQ，且网易曲的 QQ 兜底必须 `nameConsistent + artistConsistent + versionConsistent` 全通过。不要重新加入 QQ hint 覆盖或 raw-order alias 回退。
- **原唱优先**：`originCoverType=1` 且标题/来源未表明是翻唱才算 `isOriginal`；`originCoverType=2` 或 `originSongId` 指向另一首歌算翻唱。默认（以及用户写“原唱/原版/原曲”时）给确认原唱 `originalBonus=30`、翻唱重罚 `60`，未知元数据不加原唱分；用户明确要翻唱时不给原唱加分并优先翻唱。元数据缺失的候选保持“未知”，不要为了提高命中率反推成原唱。
- 版本意图（live/cover/remix/伴奏等）：英文按整词匹配（`Alive`/`Discover` 不是 live/cover）；“原唱/原版/原曲”不是翻唱或变体意图，并在额外词识别时跳过，不能当成歌手名要求匹配。`nameConsistent/artistConsistent/versionConsistent` 是 QQ 等价兜底核心。
- FM 与专辑互斥；专辑按曲目顺序最多 30 首；失败自动跳过并通知；`np` 播完不清空，所以专辑换曲计时用歌曲时长+心跳，`np` 仅用于明确被别人打断检测；整张播完清断点。
- `_notify` 通过 `this._sendMe`/AI 的 `sendMeAsBot` 发通知；不要绕过账号轻言轻语/发送限制；`_onPlayed` 同时触发收藏/历史回调。
- 聊天点歌节流：`_allowSongRequest` 按发言人（`from.id || from.name`）独立计时，默认 5 秒，点歌和点专辑共用一个时间戳；配置 `requestCooldownSec=0`（数字或字符串）必须真正关闭，不能再用 `Number(x) || 5`。这是本地防刷；DRRR 服务端限速仍由 `playMusic` 对 429/503/限速文本退避重试。

## 关注点 / 常见修改
- 新增音乐源：优先扩展 `MusicManager` 的搜索适配与 `play` 候选链，复用现有匹配/确认/兜底；更新配置字段（`config.js`/`_applySave`/前端音乐抽屉/README）。不要把源相关密钥/接口硬编码到前端。
- 改 np/同步听：后端只负责 `np` 状态；前端 `app.js` 的 `np*` 函数管理 `<audio>`、`localStorage`（`drrr-np-consent`、`drrr-np-song-choices` 按账号+歌曲记忆）、跨房询问/固定播放/切换播放按钮、缺时长探测。改后端 `np` 字段要同步前端 `npInfo/npEnded/npProbeDuration`。
- 改音乐数据文件需同步 `updater.copySensitiveInfo` 的 `data/` 全量复制（自动覆盖）与 `accounts.snapshot()`。
- 验证：`node --check src/music.js`；优先单测底部导出的匹配纯函数；网络测试用临时游客/不碰真实账号；不要用真实音乐接口高频请求。
