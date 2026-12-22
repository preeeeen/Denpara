# 功能卡：配置、快照与持久化

## 职责边界
- `src/config.js`：默认配置、deepMerge、账号规范化/旧字段迁移、头像配色/背景校验等纯函数。
- `src/store.js`：JSON 读写、原子落盘、路径解析、debouncedSaver。
- `src/server.js _applySave`：把面板提交的部分配置校验后写入可变 `manager.config`，`saveConfig()` 写 `config.json`，并 `accountsChanged()/pushState(id)`；返回 `needRelogin`。
- `src/accounts.js`：加载/规范化根配置、迁移旧单账号、保存配置、`snapshot()` 暴露给面板。
- `src/public/app.js`：配置表单生成/回填/保存（`buildConfigHtml`、`buildFeatureBars`、`buildRulesSection`、`buildListSection`、`buildScheduleSection`、`saveConfigModule`、`openConfig`）。

## `config.json` 结构（v2）
```
{
  "version": 2,
  "client": { "pollIntervalMs": 2000, "panelPort": 5151, "panelHost": "127.0.0.1", "syncListen": true, "soundEffects": true, "muteKnockSound": false, "chatQuote": true },
  "accounts": [
    {
      "id": "acc-...", "type": "bot|chat", "label": "...", "mode": "online|half|full|offline",
      "avatarPalette": "", "soundEffects": true, "background": { colorOn,color,textOn,textColor,textOpacity,textSize },
      "account": { "name":"", "tripcode":"", "icon":"kanra", "language":"zh-CN", "device":"desktop" },
      "room": { "id":"", "name":"", "autoJoinFirstRoom":false, "autoRejoin":true },
      "ai": { ... bot 字段见下；chat 强制 enabled=false 并清理多数 AI 字段 },
      "music": { "autoPlay":true, "directMode":true, "requestCooldownSec":5 },
      "whitelist": [ { "name":"", "tripcode":"" } ]   // 仅 bot
    }
  ]
}
```
- `client.pollIntervalMs` 在账号运行时下限 `max(...,5000)`；`panelPort/panelHost` 决定面板监听（默认 `127.0.0.1:5151`）。`client.syncListen/soundEffects` 为全局项；`client.muteKnockSound`（默认 `false`，旧配置缺省自动补 false）是全局音效子开关：为 `true` 时只静音敲门声音效（knock-mid/knock-end），仍显示/记录敲门消息，不影响其它音效；`soundEffects` 总开关仍拥有最高优先级。`client.chatQuote`（默认 `true`，旧配置缺省按开启）是全局聊天引用开关：开启时双击文本消息气泡插入 `> ` 引用并自动换行、在气泡内复制选中文字自动把每行转成引用；关闭时双击/复制恢复浏览器默认，单击头像 @、双击头像私聊不受影响。通过 `/api/client/config` 修改（字段 `chatQuote`），由 `AccountRuntime.snapshot().client` 下发给前端；配置页「聊天（全局）」的 `#cfg-chat-quote` 即存即生效。
- bot `ai` 核心字段：`enabled,autoSend,meMode,apiKey,apiBase,model,options,ais[],persona,trigger{mention,prefixes,all,probability},mentionOnly,replyOnly,cooldownSec,globalCooldownSec,contextMessages,maxReplyChars,ignoreStaleSec,ignoreBots,ignoreDM,masterTripcode,guestTripcodes(旧清理),nicknames[],prompts{welcome,farewell,interject},toggles{welcome,leave,hourly,interject,guard},bannedWords,hourlyMode,hourlyIntervalMin,hourlyJitterMin,hourlyMessages[],interjectChance,interjectAdaptive,diaryTime(,diaryMaxChars 可选)`。chat `ai` 仅保留 `enabled:false, meMode, toggles.hourly, hourly*` 等（见 `normalizeAccountConfig`）。
- 旧版单账号配置（`account/ai/room` 顶层）→ `AccountManager._migrateLegacy`：备份 `config.v1.bak.json`，把旧 `data/*.json` 复制到 `data/accounts/main/`；旧 `standby`→`half`；旧 `replyTripcodes/replyNames` 合并进 `whitelist`；旧 `prompts.hourly` 迁到 `hourlyMessages`。
- 敏感字段（`apiKey`、`tripcode`）：面板只回传掩码/空，`_applySave` 时留空或含 `••••` 保持原值；快照里 `maskKey` 仅 `••••`+后四位。不要打印真实配置值到日志/文档。

- `ai.composeMode`（bot/chat 都有）：`normal`（正常普通消息，按钮显示「响」）/`quiet`（轻言轻语 loudness=3）/`action`（`/me` 动作消息），供输入框左下角三态按钮持久化，正常化走 config.js `normalizeComposeMode/nextComposeMode`；旧配置缺失时 bot 沿用 `meMode` 默认 `quiet`、chat 默认 `normal`，旧 `meMode:false/true` 也映射为 `normal/quiet`。它与 `ai.meMode` 独立：后者仍是 AI/自动消息的轻言轻语默认，切按钮不改它。

## 持久化位置与落盘方式
- 根 `config.json`：`AccountManager.saveConfig()` → `store.saveJSONFile`（写 `.tmp` → rename 原子）；启动 `load()` 规范化后会立即 `saveConfig()` 写回迁移结果。
- `data/accounts/<id>/`：`memory.json`（`debouncedSaver` 5s，`stopSavers/saveMemoryNow` flush）、`extra.json`（`markExtraDirty` 同步写 `dailyLogs/aiDiaries`）、`banlist.json`、`colors.json`、`album-resume.json`、`session.json`（`DrrrClient.saveSession` 临时文件+rename，60s 节流）、`chatlogs/index.json` + `room-*.json`（索引延迟 1500ms 保存）、`music-favorites.json`、`music-history.json`。
- 全局：`data/ai-presets.json`（含 Key，敏感）、`data/fonts/index.json`+字体文件（`server /api/fonts`）、`data/logs/`、`data/watchdog-room.json`、`data/updates/`（更新器备份与 `last-update.json`）。
- 更新时这些文件由 `src/updater.js copySensitiveInfo` 全量复制到新版本（`data/updates/` 自身除外）：**新增持久化数据/新账号文件时务必检查此规则**。

## 新增配置字段的 touch list（常规）
1. `src/config.js`：默认值（root/client/account/ai/music）、`normalizeAccountConfig`/`normalizeAiEntry`/`normalizeRootConfig`、旧字段兼容/清理；必要时 `normalizeStringList`。
2. `src/server.js`：`_applySave` 读取/范围校验/保留敏感旧值、类型转换、保存后重登/推送；客户端全局项 `/api/client/config`；新预设字段 `_preparePresetAi`（是否包含由设计决定）。
3. `src/accounts.js`：`snapshot()`（及 `listAccounts()` 若列表用）返回给前端；运行时消费该字段的位置（`AIBrain`/`MusicManager` 直接读共享 `cfg` 引用）。
4. `src/public/app.js`：表单生成 `build...Section`/`buildConfigHtml`、回填 `openConfig`/`onState`（注意 `cfgDrawerAccountId`/`render...`）、提交 `saveConfigModule`/`saveFeatureToggle`/`/api/client/config`、预设收集 `collectAiPresetFromForm`（如需要）。
5. 文档/README、对应 `features/*.md`、`history/CHANGELOG.md`；如影响更新器复制（新数据文件）更新 `features/updater.md` 和测试。

## 坑点 / 不变量
- 默认值缺失/旧配置字符串数字要兼容：`normalizeAccountConfig` 用 `deepMerge(defaults, src)` 保留旧对象额外字段；某些字段要显式 trim/clamp/布尔化；chat 账号强制删除 AI 字段列表不要漏。
- `_applySave` 的 `same`/`tripSame` 等会触发重新登录；`forceRelogin` 语义保持；`room` 修改 `forceRejoin=true`；`_applySave` 最后必须 `saveConfig(); accountsChanged(); pushState(rt.id);`。
- 新建/修改聊天数据/账号目录时不要破坏旧 `legacy.json`、旧 `chatlogs.json` 兼容与导入。
- 前端 `apiKey`/`tripcode` 永远用密码框/掩码；`openConfig` 配置抽屉复用 `S.state`，保存后 `loadAccounts()` 与 `refreshState()`；关闭/切换账号要防上一个表单误存。
- 验证：`node --check src/config.js src/server.js src/accounts.js src/public/app.js`；用假 config 临时目录跑 `AccountManager.load()/snapshot()`；`JSON.parse(config.json)` 保持通过（只在临时副本）。
