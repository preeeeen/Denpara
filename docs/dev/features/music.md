# 功能卡：音乐（点歌 / 搜索 / FM / 专辑 / 同步听面板）

## 职责边界
- `src/music.js` 的 `MusicManager`：解析 `/点播`、`/点播专辑`、`/FM漫游` 等指令；多源搜索（网易云/QQ/`.icu` 等）、选曲匹配（简繁、版本/歌手一致性）、播放地址多级兜底、确认服务器 `np` 真正开始播放、FM 漫游、专辑连播与断点恢复；把播放/收藏/历史写入账号数据。
- **不负责**：DRRR 房间 np 的采集/SSE（`accounts.js`）、面板音频播放/同步听选择（`app.js` 的 `np*`/`Audio`/localStorage）、HTTP 路由（`server.js /api/music/*` 调用 `MusicManager`/账号方法）。

## 入口与关键方法
- `class MusicManager` 构造 `({client, config, dataDir, log, emit, albumStatePath, onHistory})`；`config` 为账号配置引用（读 `music.autoPlay/directMode/requestCooldownSec`、`music.apiBase/qqApiBase/icuApiBase/gdApiBase` 等）。
- 主要公开/半公开：`play(song)`、`quickPlay(keyword)`、`_quickPlayInner(keyword)`、`handleChat(talk)`（识别点播/专辑/FM 指令）、`nowPlaying()`、`startFm(byName)`、`stopFm(byName,reason)`、`quickPlayAlbum(query)`、`resumeAlbum(byName)`、`stopAlbum(...)`、`_fmNext()`、`_albumPlayNext()`、`_albumTick()`、`_confirmPlay(song,beforeSig,timeoutMs)`、`_findQqEquivalents(song,limit)`、`_onPlayed(song)`、`_notify(text)`。
- 辅助导出（底部 `module.exports`）：`nameConsistent`、`artistConsistent`、`versionConsistent`、`normalizeSong` 等纯匹配函数（见源码导出）；这些适合直接单测，不必启网络。

## 配置与数据
- 每账号 `accounts[].music`：`autoPlay`（bot 默认 true、chat 默认由 `personal.CHAT_MUSIC_AUTOPLAY_DEFAULT`）、`directMode`、`requestCooldownSec`（默认 5）；全局 `music.apiBase/qqApiBase/icuApiBase/gdApiBase` 等仍由 `config.js`/`server.js` 保存。
- 账号数据：`data/accounts/<id>/album-resume.json`（专辑断点：`_saveAlbumState/_loadAlbumState/_clearAlbumState` + `albumStatePath`）、`music-favorites.json`、`music-history.json`（`accounts.js` 的 `_recordMusicPlay/_recordNpHistory/addMusicFavorite/removeMusicFavorite` 维护并截取最近 100 条进 `snapshot().music`）；`MusicManager` 通过 `onHistory` 回调记录播放。
- 跨账号分享信息：`AccountManager.rememberMusicShare/findMusicShare`（同房间点歌成功时由 `music._onShared` 写入，用于补全其他账号看到的歌名/歌手）。
- `np` 来源：`client.room.np || room.music`，`accounts.pollOnce` 比较 `npSig` 并 `syncRoomNp`/`notifyState`。

## 指令 / 触发（见 `README.md` 指令速查）
- `/点播 歌名`（唯一点歌入口）、`/点播专辑 专辑名`、`/结束专辑`（`/停止专辑`/`/取消专辑`）、`/继续专辑`（`/接着专辑`/`/继续播放专辑` 等）、`/FM漫游`（`/FM停止`/`/FM关掉`/`/FM停`）、`/FM结束`、以及主人在线指令之外的音乐相关触发。
- `autoPlay=false` 时不响应聊天点播；bot 默认开启，chat 默认关闭。

## 播放兜底 / 不变量
- 播放判定必须看服务器房间 `np` 真的变为目标歌（`_confirmPlay`），不能仅凭接口 200；网易匿名可播探测→`.icu` HTTPS CDN 直链→GD Studio→同歌手录音室版→QQ 兜底；`play`/`_playCandidates` 处理超时、瞬时失败、取消/打断、防止并发重入。
- 版本意图（live/cover/remix/伴奏等）按版本词整词匹配，不把歌名里普通单词误判；同名歧义先原唱；`nameConsistent/artistConsistent/versionConsistent` 是筛选核心。
- FM 与专辑互斥；专辑按曲目顺序最多 30 首；失败自动跳过并通知；`np` 播完不清空，所以专辑换曲计时用歌曲时长+心跳，`np` 仅用于明确被别人打断检测；整张播完清断点。
- `_notify` 通过 `this._sendMe`/AI 的 `sendMeAsBot` 发通知；不要绕过账号轻言轻语/发送限制；`_onPlayed` 同时触发收藏/历史回调。
- 点歌接口有频率限制：手动连点间隔 ≥10 秒；限速文本/429/503 按 `playMusic` 规则退避重试。

## 关注点 / 常见修改
- 新增音乐源：优先扩展 `MusicManager` 的搜索适配与 `play` 候选链，复用现有匹配/确认/兜底；更新配置字段（`config.js`/`_applySave`/前端音乐抽屉/README）。不要把源相关密钥/接口硬编码到前端。
- 改 np/同步听：后端只负责 `np` 状态；前端 `app.js` 的 `np*` 函数管理 `<audio>`、`localStorage`（`drrr-np-consent`、`drrr-np-song-choices` 按账号+歌曲记忆）、跨房询问/固定播放/切换播放按钮、缺时长探测。改后端 `np` 字段要同步前端 `npInfo/npEnded/npProbeDuration`。
- 改音乐数据文件需同步 `updater.copySensitiveInfo` 的 `data/` 全量复制（自动覆盖）与 `accounts.snapshot()`。
- 验证：`node --check src/music.js`；优先单测底部导出的匹配纯函数；网络测试用临时游客/不碰真实账号；不要用真实音乐接口高频请求。
