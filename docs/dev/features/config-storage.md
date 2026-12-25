# 功能卡：配置、快照与持久化

## 职责边界
- `src/config.js`：默认配置、deepMerge、账号规范化/旧字段迁移、头像配色/背景校验等纯函数。
- `src/store.js`：JSON 读写、原子落盘、路径解析、debouncedSaver。
- `src/server.js _applySave`：把面板提交的部分配置校验后写入可变 `manager.config`，`saveConfig()` 写 `config.json`，并 `accountsChanged()/pushState(id)`；返回 `needRelogin`。
- `src/accounts.js`：加载/规范化根配置、迁移旧单账号、保存配置、`snapshot()` 暴露给面板。
- `src/public/app.js`：配置表单生成/回填/保存（`buildConfigHtml`、`buildFeatureBars`、`buildAiBehaviorBars`、`buildBotConfigSection`、`buildBotCommandsFields`/`readCommandAliasesPayload`/`readCommandRepliesPayload`、`buildBotPresetSection`/`collectBotPresetFromForm`、`renderBotPresetList`/`bindBotPresets`、`buildRulesSection`、`buildListSection`、`buildScheduleFields`/`buildScheduleSection`、`saveConfigModule`、`openConfig`）。
- `src/public/bot-commands.js`：Bot 指令触发词的共享定义/校验/解析（UMD，前后端共用；详见 [`bot-commands.md`](bot-commands.md)）。

## `config.json` 结构（v2）
```
{
  "version": 2,
  "client": { "pollIntervalMs": 2000, "panelPort": 5151, "panelHost": "127.0.0.1", "syncListen": true, "soundEffects": true, "muteKnockSound": false, "chatQuote": true, "lanShare": { "enabled": false, "port": 8787, "requirePassword": true, "credential": null } },
  "accounts": [
    {
      "id": "acc-...", "type": "bot|chat", "label": "...", "mode": "online|half|full|offline",
      "avatarPalette": "", "soundEffects": true, "background": { colorOn,color,textOn,textColor,textOpacity,textSize },
      "account": { "name":"", "tripcode":"", "icon":"kanra", "language":"zh-CN", "device":"desktop" },
      "room": { "id":"", "name":"", "autoJoinFirstRoom":false, "autoRejoin":true },
      "ai": { ... bot 字段见下；chat 强制 enabled=false 并清理多数 AI 字段 },
      "music": { "autoPlay":true, "directMode":true, "requestCooldownSec":5, "fmRoam":false },
      "whitelist": [ { "name":"", "tripcode":"" } ]   // 仅 bot
    }
  ]
}
```
- `client.lanShare`（默认 `{ enabled:false, port:8787, requirePassword:true, credential:null }`）：局域网分享配置，通过 `/api/lanshare` 读写，不经过 `_applySave`。`enabled` 默认关闭；`port` 为 1024–65535 整数；`requirePassword` 默认 `true`；`credential` 仅保存 scrypt 加盐哈希 `{salt(32 hex), hash(64 hex)}`，绝不保存明文密码，前端/API 也不回显（只返回 `hasPassword`）。修改密码时传 `password` 重新生成凭据并踢掉所有分享会话；关闭密码保护时清空 `credential`；留空 `password` 表示沿用既有凭据。
- `client.pollIntervalMs` 在账号运行时下限 `max(...,5000)`；`panelPort/panelHost` 决定面板监听（默认 `127.0.0.1:5151`）。`client.syncListen/soundEffects` 为全局项；`client.muteKnockSound`（默认 `false`，旧配置缺省自动补 false）是全局音效子开关：为 `true` 时只静音敲门声音效（knock-mid/knock-end），仍显示/记录敲门消息，不影响其它音效；`soundEffects` 总开关仍拥有最高优先级。`client.chatQuote`（默认 `true`，旧配置缺省按开启）是全局聊天引用开关：开启时双击文本消息气泡插入 `> ` 引用并自动换行、在气泡内复制选中文字自动把每行转成引用；关闭时双击/复制恢复浏览器默认，单击头像 @、双击头像私聊不受影响。通过 `/api/client/config` 修改（字段 `chatQuote`），由 `AccountRuntime.snapshot().client` 下发给前端；配置页「聊天（全局）」的 `#cfg-chat-quote` 即存即生效。
- bot `ai` 核心字段：`enabled,autoSend,meMode,apiKey,apiBase,model,options,ais[],persona,trigger{mention,prefixes,all,probability},mentionOnly,replyOnly,cooldownSec,globalCooldownSec,contextMessages,maxReplyChars,ignoreStaleSec,ignoreBots,ignoreDM,masterTripcode,guestTripcodes(旧清理),nicknames[],prompts{welcome,farewell,interject},toggles{welcome,leave,hourly,interject,guard},bannedWords,hourlyMode,hourlyIntervalMin,hourlyJitterMin,hourlyMessages[],interjectChance,interjectAdaptive,diaryTime(,diaryMaxChars 可选),commandAliases{指令ID:别名[]},commandReplies{指令ID:回复模板},commandFailureReplies{指令ID:{enabled,text}},commandWhitelist{enabled,entries[]},customEvents{enabled,rules[]}`。`ai.commandAliases` 仅 bot 有：默认 `{}`，只存非空自定义触发词项；加载时 `config.js` 用 `BotCommands.sanitizeCommandAliases` 宽容清洗，保存时 `_applySave` 在改动其他 AI 字段前用 `BotCommands.validateCommandAliases` 严格校验（失败 400 且整次拒绝）；chat 账号删除该字段。`ai.commandReplies` 仅 bot 有：20 条可回复指令（14 主人：`host-handover`、`room-name`/`desc`/`limit`、`ban`、`unban`、8 条开启/关闭开关；6 点歌：`song`/`album`/`album-stop`/`album-resume`/`fm-start`/`fm-stop`）的字符串模板；默认 `host-handover` 为 `恭迎{user}登基喵~`、其余 19 条（含全部点歌）`''`，旧配置缺失/缺键按默认补齐，显式 `''` 保留不被填回；加载时 `config.js`/`snapshot()` 用 `BotCommands.sanitizeCommandReplies` 宽容清洗（20 键齐全、trim、≤140 code point），保存时 `_applySave` 在改动其他 AI 字段前用 `BotCommands.validateCommandReplies` 严格校验（失败 400 中文错误且整次拒绝），局部更新会与当前清洗值合并；`ban-list`/`lookup-id` 不可配置、字段被拒绝/清理；chat 账号删除该字段。`ai.commandFailureReplies` 仅 bot：22 条指令（全部主人指令含 `ban-list`/`lookup-id` + 6 点歌）各自的失败回复 `{enabled:boolean,text:string}`；默认 22 项全部 `{enabled:false,text:''}`，旧配置缺字段/缺键补默认，显式关闭/草稿保留；加载/快照用 `BotCommands.sanitizeCommandFailureReplies` 宽容清洗，保存时 `_applySave` 在改动其它 AI 字段前用 `BotCommands.validateCommandFailureReplies` 严格校验（失败 400 中文错误且原子拒绝；支持按指令局部合并），chat 删除。**默认关闭时这些指令的失败/无权限/用法错误/未运行等不发送任何回复（旧原错误提示也不再发）**；开启非空模板以普通消息自定义回复，开启空白回退原提示；详见 [`bot-commands.md`](bot-commands.md)。`ai.commandWhitelist` 仅 bot：独立指令白名单 `{enabled:boolean,entries:[{name,tripcode}]}`，默认关闭空名单；`config.js`/`snapshot()` 用 `BotCommands.sanitizeCommandWhitelist` 宽容清洗，`_applySave` 在改动其他 AI 字段前用 `BotCommands.validateCommandWhitelist` 严格校验（失败 400 原子拒绝，支持局部合并）；**与原版 `acc.whitelist` 保护白名单分开存储/保存/匹配，互不读写**；chat 删除。`ai.customEvents` 仅 bot：自定义事件规则 `{enabled:boolean,rules:[...]}`，默认关闭空规则；加载/快照用 `BotEvents.sanitizeCustomEvents` 宽容清洗，保存 `_applySave` 在改动其他 AI 字段前用 `BotEvents.validateCustomEvents` 严格校验（失败 400 原子拒绝，支持局部 enabled/rules 合并）；结构/校验/运行详见 [`bot-custom-events.md`](bot-custom-events.md)；chat 删除。chat `ai` 仅保留 `enabled:false, meMode, toggles.hourly, hourly*` 等（见 `normalizeAccountConfig`）。
- 旧版单账号配置（`account/ai/room` 顶层）→ `AccountManager._migrateLegacy`：备份 `config.v1.bak.json`，把旧 `data/*.json` 复制到 `data/accounts/main/`；旧 `standby`→`half`；旧 `replyTripcodes/replyNames` 合并进 `whitelist`；旧 `prompts.hourly` 迁到 `hourlyMessages`。
- 敏感字段（`apiKey`、`tripcode`）：面板只回传掩码/空，`_applySave` 时留空或含 `••••` 保持原值；快照里 `maskKey` 仅 `••••`+后四位。不要打印真实配置值到日志/文档。

- `ai.composeMode`（bot/chat 都有）：`normal`（正常普通消息，按钮显示「响」）/`quiet`（轻言轻语 loudness=3）/`action`（`/me` 动作消息），供输入框左下角三态按钮持久化，正常化走 config.js `normalizeComposeMode/nextComposeMode`；旧配置缺失时 bot 沿用 `meMode` 默认 `quiet`、chat 默认 `normal`，旧 `meMode:false/true` 也映射为 `normal/quiet`。它与 `ai.meMode` 独立：后者仍是 AI/自动消息的轻言轻语默认，切按钮不改它。
- AI 预设 `/api/ai/presets` 只覆盖 AI 配置（模型/人设/触发规则/提示词/AI 行为开关与时间）；`server.js _preparePresetAi` 会忽略旧预设可能遗留的 `bannedWords`、`toggles.guard`、`commandAliases`、`commandReplies`、`commandFailureReplies`、`commandWhitelist`、`customEvents`（守卫、播报、触发词、成功/失败回复、指令白名单与自定义事件都属于纯 Bot 配置），应用预设不会改 Bot 配置。
- Bot 预设 `/api/bot/presets` 与 AI 预设**完全独立**：独立文件 `data/bot-presets.json`（`[{id,name,createdAt,updatedAt,ai:{...}}]`），独立路由/helper（`_loadBotPresets`/`_saveBotPresets`/`_botPresetSummary`/`_prepareBotPreset`），不读写 `ai-presets.json`、不调整 AI Key/模型/人设/提示词/账号/房间/音乐/名单（含原版保护白名单）。`ai` 白名单只有 `toggles.{guard,hourly}`、`bannedWords`、`hourlyMode`、`hourlyIntervalMin`、`hourlyJitterMin`、`hourlyMessages`、`commandAliases`、`commandReplies`、`commandFailureReplies`、`commandWhitelist`、`customEvents`；应用通过 `_applySave` 只写这些 Bot 字段，空 `commandAliases`/`commandReplies`/`commandWhitelist.entries`/`customEvents.rules` 值能覆盖清空现有/默认值；旧预设缺少 `commandFailureReplies`/`commandWhitelist`/`customEvents` 时保留账号当前值。摘要额外含 `failureReplyCount`（开启失败回复的指令数），不返回模板内容。

## 持久化位置与落盘方式
- 根 `config.json`：`AccountManager.saveConfig()` → `store.saveJSONFile`（写 `.tmp` → rename 原子）；启动 `load()` 规范化后会立即 `saveConfig()` 写回迁移结果。
- `data/accounts/<id>/`：`memory.json`（`debouncedSaver` 5s，`stopSavers/saveMemoryNow` flush）、`extra.json`（`markExtraDirty` 同步写 `dailyLogs/aiDiaries`）、`banlist.json`、`colors.json`、`album-resume.json`、`session.json`（`DrrrClient.saveSession` 临时文件+rename，60s 节流）、`chatlogs/index.json` + `room-*.json`（索引延迟 1500ms 保存）、`music-favorites.json`、`music-history.json`。
- 全局：`data/ai-presets.json`（含 Key，敏感，AI 预设）、`data/bot-presets.json`（纯 Bot 配置，无 Key，独立 Bot 预设，与 AI 预设互不读写）、`data/room-presets.json`（房主保存的房间名/简介预设，纯数组 `[{id,name,roomName,description,createdAt,updatedAt}]`，所有账号共享；不含账号/Key/API/模型/音乐，不参与 `config.json`、`_applySave`、AI 预设或 Bot 预设）、`data/skins/`（用户皮肤包文件夹或 `.zip`，内置说明 `README.txt`，不写 `config.json`）、`data/fonts/index.json`+字体文件（`server /api/fonts`）、`data/logs/`、`data/watchdog-room.json`、`data/updates/`（更新器备份与 `last-update.json`）。
- 更新时这些文件由 `src/updater.js copySensitiveInfo` 全量复制到新版本（`data/updates/` 自身除外）：**新增持久化数据/新账号文件时务必检查此规则**。

## 新增配置字段的 touch list（常规）
1. `src/config.js`：默认值（root/client/account/ai/music）、`normalizeAccountConfig`/`normalizeAiEntry`/`normalizeRootConfig`、旧字段兼容/清理；必要时 `normalizeStringList`。
2. `src/server.js`：`_applySave` 读取/范围校验/保留敏感旧值、类型转换、保存后重登/推送；客户端全局项 `/api/client/config`；新预设字段 `_preparePresetAi`（AI 预设，是否包含由设计决定）/`_prepareBotPreset`（Bot 预设，仅白名单 Bot 字段，严格校验后写 `data/bot-presets.json`）；独立房间预设走 `/api/room/presets` 与 `_loadRoomPresets`/`_saveRoomPresets`，不经过 `_applySave`。
3. `src/accounts.js`：`snapshot()`（及 `listAccounts()` 若列表用）返回给前端；运行时消费该字段的位置（`AIBrain`/`MusicManager` 直接读共享 `cfg` 引用）。
4. `src/public/app.js`：表单生成 `build...Section`/`buildConfigHtml`、回填 `openConfig`/`onState`（注意 `cfgDrawerAccountId`/`render...`）、提交 `saveConfigModule`/`saveFeatureToggle`/`/api/client/config`、预设收集 `collectAiPresetFromForm`/`collectBotPresetFromForm`（Bot 预设独立收集与 `botPresetList`/`botPresets` 状态，不与 AI 预设混用）；房间预设是房主侧栏弹窗的独立模块（`roomPresetUi`/`openRoomPresetsModal` 等），不放进配置抽屉或任何配置预设。
5. 文档/README、对应 `features/*.md`、`history/CHANGELOG.md`；如影响更新器复制（新数据文件）更新 `features/updater.md` 和测试。

## 坑点 / 不变量
- 默认值缺失/旧配置字符串数字要兼容：`normalizeAccountConfig` 用 `deepMerge(defaults, src)` 保留旧对象额外字段；某些字段要显式 trim/clamp/布尔化；chat 账号强制删除 AI 字段列表不要漏。
- `_applySave` 的 `same`/`tripSame` 等会触发重新登录；`forceRelogin` 语义保持；`room` 修改 `forceRejoin=true`；`_applySave` 最后必须 `saveConfig(); accountsChanged(); pushState(rt.id);`。
- 新建/修改聊天数据/账号目录时不要破坏旧 `legacy.json`、旧 `chatlogs.json` 兼容与导入。
- 前端 `apiKey`/`tripcode` 永远用密码框/掩码；`openConfig` 配置抽屉复用 `S.state`，保存后 `loadAccounts()` 与 `refreshState()`；关闭/切换账号要防上一个表单误存。
- 验证：`node --check src/config.js src/server.js src/accounts.js src/public/app.js`；用假 config 临时目录跑 `AccountManager.load()/snapshot()`；`JSON.parse(config.json)` 保持通过（只在临时副本）。
