# 功能卡：Bot 自定义指令触发词、指令回复与指令白名单

## 职责边界
- `src/public/bot-commands.js`（UMD，无依赖，前后端共享）：集中定义 22 条可自定义的逻辑指令（16 主人指令 + 6 点歌指令）、默认/旧兼容写法解析、自定义别名匹配、严格校验与宽容规范化；同时定义 **20 条可回复指令**（14 主人 + 6 点歌）的成功回执默认值/校验/清洗/模板渲染（`isReplyable`、`defaultCommandReplies`、`validateCommandReplies`、`sanitizeCommandReplies`、`renderCommandReply`、`MAX_REPLY_LENGTH=140`、`DEFAULT_HOST_HANDOVER_REPLY`）；以及 **22 条指令各自的失败回复配置**（`isFailureReplyable`、`defaultCommandFailureReplies`、`validateCommandFailureReplies`、`sanitizeCommandFailureReplies`，每项 `{enabled,text}`，默认关闭且留白）；还有独立于保护白名单的 Bot 指令白名单（`defaultCommandWhitelist`、`validateCommandWhitelist`、`sanitizeCommandWhitelist`、`isCommandAllowed`、`MAX_COMMAND_WHITELIST_ENTRIES=200`）。浏览器暴露 `window.BotCommands`，Node `require('./public/bot-commands.js')`。
- **不负责**：指令真正的业务动作/权限/回执（仍由 `src/ai.js`、`src/music.js` 原处理函数执行）、配置落盘（`config.js`/`server.js`/`accounts.js`）、DRRR 原生命令解析（`src/talk.js` 的 `/me /roll /leave` 等不纳入自定义）、原版保护白名单（仍为 `accounts[].whitelist`，与 `ai.commandWhitelist` 完全独立）。

## 持久化与字段
- 位置：`accounts[].ai.commandAliases = { [commandId]: string[] }`，只保存非空自定义项；默认 bot `{}`，旧配置缺失自动补 `{}`。
- 位置：`accounts[].ai.commandReplies = { [commandId]: string }`（仅 bot；20 条可回复指令，含 6 条点歌）。`host-handover` 默认精确文案 `恭迎{user}登基喵~`，其余 19 条默认空字符串 `''`；旧配置缺字段/缺键按默认补齐；显式保存空字符串可清空 `host-handover` 默认，重载/保存后不会被归一化填回。点歌 6 条旧配置缺键会自动补 `''`，**默认全部留白**。
- 位置：`accounts[].ai.commandFailureReplies = { [commandId]: { enabled: boolean, text: string } }`（仅 bot）。**22 条逻辑指令（全部主人指令含 ban-list/lookup-id + 6 点歌）** 都有独立失败回复开关与文本；默认 22 项全部 `{enabled:false,text:''}`。旧配置缺字段/缺键自动补关闭空串；显式 `false`/草稿文本保留，重载不丢。
- 位置：`accounts[].ai.commandWhitelist = { enabled: boolean, entries: [{ name, tripcode }] }`（仅 bot）。默认 `{ enabled:false, entries:[] }`；`enabled` 未开启时不生效并保持旧行为。`entries` 独立存储，与 `accounts[].whitelist`（保护白名单）及 AI 预设完全无关。
- **仅 bot 账号**：chat 账号不显示相关 UI，`config.js normalizeAccountConfig` 与 `server.js _applySave` 会删除 `commandAliases`、`commandReplies`、`commandFailureReplies`、`commandWhitelist`。
- `config.js defaultBotAI()` / `normalizeAccountConfig`：bot 用 `BotCommands.sanitizeCommandAliases` 宽容规范化别名（丢弃未知 ID、非数组、非法格式、与 DRRR 原生命令/其他指令默认或自定义冲突项，内部重复去重、超限截断），用 `BotCommands.sanitizeCommandReplies` 宽容规范化成功回复（20 键齐全、字符串 trim、超长按 Unicode code point 截到 140、丢弃未知/不可回复 ID 与坏值、缺键补默认、显式空串保留），用 `BotCommands.sanitizeCommandFailureReplies` 宽容规范化失败回复（22 键齐全，每项仅 `enabled===true` 才开启，text 字符串 trim/截 140，坏项回退关闭空串，未知指令丢弃），用 `BotCommands.sanitizeCommandWhitelist` 宽容规范化指令白名单（仅 `enabled===true` 才开启、丢弃坏条目/空身份/重复项、截到 200 条）；坏数据不会导致配置加载失败。
- `server.js _applySave`：bot 分支若 payload 带 `commandAliases`、`commandReplies`、`commandFailureReplies` 或 `commandWhitelist`，在修改任何其它 AI 字段前分别严格校验；失败抛 `statusCode=400` 中文错误且整次保存不生效（不会只改了一半其它 AI 字段）。`commandAliases` 通过后写入规范化对象（空对象可清空全部自定义）；`commandReplies` 通过后与当前清洗值合并再 `sanitizeCommandReplies`，因此支持全量或局部提交，局部更新保留其它键，显式 `''` 覆盖默认/旧值；`commandFailureReplies` 通过后与当前 22 项清洗值合并再 `sanitizeCommandFailureReplies`，支持全量或按指令局部提交，显式 `{enabled:false,text:''}` 清除，草稿在关闭时仍保存；`commandWhitelist` 支持全量或局部（缺 `enabled`/`entries` 时取当前清洗值），通过后写入校验后的 `{enabled, entries}`。
- `_preparePresetAi` / AI 预设不包含 `commandAliases`/`commandReplies`/`commandFailureReplies`/`commandWhitelist`：保存/应用 AI 预设不会改动触发词、成功/失败回复或指令白名单。
- Bot 预设（`/api/bot/presets`、`_prepareBotPreset`）严格校验并保存完整 `commandAliases`、`commandReplies`、`commandFailureReplies` 与 `commandWhitelist`（存档始终带全部 20 成功回复键与 22 失败回复项；应用预设可清空别名、把 `host-handover` 覆盖为空字符串、应用各指令失败回复开关/文本、开启/关闭或清空指令白名单）。旧 Bot 预设没有 `commandWhitelist` 或 `commandFailureReplies` 时沿用当前账号清洗值。摘要新增 `whitelistEnabled`、`whitelistCount`、`failureReplyCount`（开启失败回复的指令条数；不回传模板内容）。
- `accounts.js snapshot()` 的 bot `ai.commandAliases`、`ai.commandReplies`、`ai.commandFailureReplies`、`ai.commandWhitelist` 返回清洗克隆；chat 无这些字段。原版 `whitelist` 的存储/归一化/原地更新契约不变。

## 指令回复白名单与校验（`commandReplies`）
- **可回复 20 条**：主人 14 条 `host-handover`、`room-name`、`room-desc`、`room-limit`、`ban`、`unban`、`model-on`、`model-off`、`hourly-on`、`hourly-off`、`welcome-on`、`welcome-off`、`interject-on`、`interject-off`；点歌 6 条 `song`、`album`、`album-stop`、`album-resume`、`fm-start`、`fm-stop`（`BotCommands.COMMANDS` 中标记 `replyable: true`，`isReplyable(id)` 判断）。
- **不可配置/不显示输入/不接受字段**：`ban-list`、`lookup-id`（只读查询）；仍保持原回执。
- **`validateCommandReplies(value)`**（严格）：返回 `{ok:true, value}` 或 `{ok:false, error}` 中文错误。拒绝非普通对象/数组/字符串等；未知指令 ID；不可回复 ID（明确提示不支持）；值非字符串；trim 后长度超过 140（按 `Array.from` Unicode code point 计数）。空字符串允许；返回对象只含本次提交的合法键（已 trim）。
- **`sanitizeCommandReplies(value)`**（宽容）：忽略坏值/未知/不可回复 ID，字符串 trim 并截断到 140，显式空串保留，缺失键按默认补齐（`host-handover` 为默认文案、其余 19 条为 `''`），始终返回完整 20 键对象。
- **`renderCommandReply(template, user, vars?)`**：替换 `{user}` 为发指令者/点歌者 `talk.from.name`；传入第三个 `vars` 对象时再按其中键名替换对应 `{key}` 占位符（只替换键名符合 `/^[a-zA-Z][a-zA-Z0-9_]*$/` 且值非 null/undefined 的项，值不会递归再解析；未提供的占位符原样保留，旧两参数调用兼容）。点歌 `/点播`（`song`）成功路径传入 `{song: 实际播放的歌名, artist: 歌手}`，因此成功回复模板支持 `{user}`、`{song}`、`{artist}`；`/点播` 失败/主人指令/其他点歌指令/失败回复不传 vars，`{song}` 保持原样。结果首尾 trim；不做 HTML 转义/注入处理，发送时按纯文本交给 `sendAsBot`。空模板或渲染后为空由调用方回退原默认回执/原行为。

## 自定义失败回复（`commandFailureReplies`，逐指令独立开关）
- **配置结构**：22 条逻辑指令每条 `{enabled:boolean,text:string}`；`enabled` 默认 `false`，`text` 默认 `''`（≤140 Unicode code point，trim；支持 `{user}`，渲染同 `renderCommandReply`）。
- **关闭（默认）**：该指令失败、无权限、用法错误、无实际动作或未在运行时**完全不回复**——包括旧版会发的默认错误/提示 `/me` 和点歌错误 `❌ @…` 也不再发送。草稿文本仍保存，方便以后打开开关；不是只有空串才静默。
- **开启且模板非空**：失败时用普通消息 `sendAsBot(rendered)` 代替原失败提示（主人与点歌相同；不传 `forceQuiet`，遵守 `ai.meMode`；只替换 `{user}`；发送失败仅日志、不回退原提示）；不会同时发原默认失败提示。
- **开启但模板留空（或仅 `{user}` 渲染为空）**：沿用原默认失败提示。主人指令回退原 `/me` 文本；点歌 `song/album/album-resume` 回退原 `❌ @用户 …失败：原因`（quiet 公开消息）；原本没有失败提示的路径（`fm-stop` 未运行、`album-stop` 没有可停专辑、点歌冷却拒绝、FM 启动/停止/结束专辑抛异常的默认回退）保持静默。因此只想要「失败只用自定义台词」时把开关打开并填写文本即可。
- **严格校验** `validateCommandFailureReplies`：非对象/数组拒绝；未知指令 ID 拒绝；值必须为 `{enabled:boolean,text:string}`；文本 trim 后 ≤140，空串合法；返回只含提交合法键的规范对象。**宽容清洗** `sanitizeCommandFailureReplies`：始终返回 22 键；坏整体/坏项回退关闭空串；非字符串 text 丢弃；显式关闭/空串保留。默认映射每次返回新对象。
- **主人指令失败替换点**（`AIBrain._sendCommandFailure(commandId,talk,fallbackText)`；关闭直接 return，开启按上面规则）：
  - `host-handover`：不是房主、发送者已经是房主、`client.handover` 异常（原提示含错误摘要）。
  - `room-name/room-desc/room-limit`：不是房主、`updateRoom` 异常/失败；不带参数查询当前值是正常结果，始终原 `/me` 回复，不受该开关影响。
  - `ban`/`unban`：缺参数用法、封禁目标在保护白名单被拒、封禁已在名单无变化、房主封禁失败（本地已加但房间封禁失败）、解封找不到 ID/不存在/本地未移除且房间无法解封、解封房间操作失败等所有 `customOk===false` 分支；成功/部分成功按成功路径走 `commandReplies`（原契约不变）。
  - `lookup-id`：缺参数用法、找不到 ID；找到时原查询结果不变。`ban-list` 正常查询（空/非空）始终原 `/me` 回复（不读取失败模板）；仅模块缺失等非典型无回执分支不受控。
  - 8 条开关指令 `_execDevCommand` 只存在成功路径；失败配置不会影响其成功回执。查询结果/黑名单列表不属于失败。
- **点歌失败替换点**（`MusicManager._sendCommandFailure(commandId,talk,fallbackText)`）：`song` 搜索/播放失败和冷却拒绝；`album` 搜索/连播失败和冷却拒绝；`album-resume` 无专辑/正在连播/播放失败；`fm-start`/`fm-stop`/`album-stop` 抛异常；`fm-stop` 本来没运行、`album-stop` 没有可停专辑（无实际动作）。`autoPlay=false`、空关键词、`歌/一首歌/首歌`、指令白名单拒绝仍保持原不响应/忽略，不进入失败回复；点歌成功回复与失败回复互斥。自动停止/进度通知不是指令回执，不读取失败模板。

## Bot 指令白名单（`commandWhitelist`，独立于保护白名单）
- **定位**：只控制 bot 是否执行聊天指令；开启后只执行名单内成员发出的主人指令与点歌指令，名单外（包括主人）发来的指令被忽略且不会继续交给 AI 当普通聊天处理。未开启时保持原权限：主人指令仅 `isMaster`，点歌公开规则/冷却/autoPlay 不变。白名单是附加门槛，不会把非主人变成主人。
- **独立**：不读写 `config.whitelist`；不改变安保违禁词、封禁豁免、`replyOnly`「只回复保护白名单成员」、欢迎/送别/AI 自动回复、定时播报、自定义事件；在「名单 → 保护白名单」增删成员不会改变 `ai.commandWhitelist`，反之亦然。指令白名单自身也不因 AI 引擎/自动回复关闭而失效，因为它属于纯 Bot 指令权限。
- **匹配**：`BotCommands.isCommandAllowed(talk, whitelist)`：`whitelist.enabled !== true` 恒 `true`；开启后名单为空或没有匹配返回 `false`。条目有非空 `tripcode` 时只校验发言人 tripcode 完全一致（名字不参与；存 `#` 前缀会被去掉）；条目 `tripcode` 为空时按 `name` 与发言者 `from.name` 完全一致匹配（区分大小写，不模糊、不忽略空白）。发言者缺失/无身份不匹配。`name` 和 `tripcode` 都有的条目仍只按 Tripcode 校验，降低改名/冒充风险。
- **严格校验**：`validateCommandWhitelist(raw)` 要求普通对象、`enabled` 为布尔、`entries` 为数组；每条为 `{name?, tripcode?}` 且至少一个非空字符串，非法/空白条目报错并指出第几条；trim，tripcode 去首 `#`，同一条目去重；最多 200 条。返回规范化 `{enabled, entries}`。
- **宽容清洗**：`sanitizeCommandWhitelist(raw)` 对坏整体返回默认关闭空名单；`enabled===true` 才开启；逐条丢弃坏对象/空身份/重复；最多保留 200 条；不抛错。
- **消费方**：`ai.js _handleMasterCommand` 命中主人指令后先 `isCommandAllowed(talk, this.cfg.commandWhitelist)`，拒绝时记日志并返回 `true`（当作已处理并忽略，不执行也不进入 AI）；`music.js MusicManager.handleChat` 命中点歌指令后先同样判断，拒绝时记日志并返回 `true`（不执行、不消耗冷却、不发提示/自定义回复、不进入 AI）。`MusicManager` 直接调用时同样受控，不只依赖 `handleTalk`。

## 逻辑指令与默认写法
| 分组 | id | 中文名 | 默认/旧兼容写法 |
|---|---|---|---|
| master | `host-handover` | 移交房主 | `/房主`（必须带斜杠） |
| master | `room-name` / `room-desc` / `room-limit` | 修改房名/简介/人数 | `/房名` `/简介` `/人数`，默认兼容不带斜杠、参数可选 |
| master | `ban` / `unban` / `ban-list` | 封禁/解封/黑名单 | `/封禁` `/解封` `/黑名单`，默认兼容不带斜杠 |
| master | `lookup-id` | 查询用户ID | `/查ID`，默认兼容 `/找ID`（及大小写 `id`） |
| master | `model-on/off` `hourly-on/off` `welcome-on/off` `interject-on/off` | 开启/关闭 模型/报时/欢迎/插嘴 | 默认兼容不带斜杠、全角斜杠、中间空白（`开启 模型`） |
| music | `song` | 点播歌曲 | `/点播`，默认后接参数（可紧贴或 `:`/`：`） |
| music | `album` | 点播专辑 | `/点播专辑`、`/点专辑` |
| music | `album-stop` | 结束专辑 | `/结束专辑`、`/停止专辑`、`/取消专辑` |
| music | `album-resume` | 继续专辑 | `/继续专辑`、`/继续播放专辑`、`/接着专辑`、`/接着播放专辑` |
| music | `fm-start` | 开始 FM 漫游 | `/FM漫游`（FM 大小写不敏感） |
| music | `fm-stop` | 结束 FM 漫游 | `/FM结束`、`/FM停止`、`/FM关掉`、`/FM停` |

## 匹配规则（`BotCommands.matchCommand(text, commandAliases, group)`）
- 分组隔离：`master` / `music` 只匹配本组指令。
- 未自定义某条指令：沿用原默认宽松写法（见上表，旧行为不回归）。
- 某条指令一旦配置了自定义别名（非空）：该指令所有旧默认写法全部停用，只按自定义别名匹配；其他未自定义指令不受影响。
- 触发词格式：必须以 `/` 或 `／` 开头（规范存为 `/`，保留用户 ASCII 大小写展示）；不得含空白（含全角空格）、中英文逗号、中英文冒号；长度 ≤ 24 字符；每条指令最多 10 个别名。
- ASCII 大小写不敏感归一化比较（`/FmGo` 匹配 `/fmgo`）。
- 整词/参数边界：
  - 无参数指令（`host-handover`、`ban-list`、开发者开关、专辑停止/继续、FM 开关）：别名后必须直接结尾。
  - 带可选参数指令（房名/简介/人数/封禁/解封/查ID）：别名后必须结尾或空白+参数；参数原样传给原处理函数。
  - 点播/点播专辑（`colon`）：别名后必须为空白或可选 `:`/`：`，再去掉前导空白得到非空参数；参数原样传给原处理函数。
- 多个候选按别名字符长度从长到短取最优（`/点播专辑 x` 优先于 `/点播 x`；自定义长别名优先）。旧逻辑中命中专辑形态时不再回退成单曲。
- `matchCommand` 返回 `null` 或 `{ id, arg, alias }`。

## 严格校验（`validateCommandAliases`）
- 返回 `{ ok:true, value }`（只保留非空项；同指令内部重复去重；允许设置该指令自己的默认写法）或 `{ ok:false, error }` 中文错误。
- 拒绝：非对象/数组/字符串等类型错误；未知指令 ID；未按字符串数组；别名非字符串/为空；缺少 `/` 或 `／`；只有斜杠；超长；含空白/逗号/冒号；与 DRRR 原生命令冲突（`mc/me/milkcookies/roll/leave/share/skip/start/stop/clear/next/add/shuffle`，与 `talk.js DRRR_COMMAND_RE` 同规则：前缀匹配且后一个字符不是 ASCII 字母）；与**其他**逻辑指令的默认写法冲突；与其他指令的自定义别名重复；超过每条 10 个。
- 使用方：`server.js _applySave`（严格）、`app.js` 保存前（严格拦截并 toast 第一条错误）、`config.js`（宽容清洗）、`ai.js`/`music.js`（运行时取自定义别名/匹配）。

## 主人指令回复执行（`src/ai.js`）
- `_commandReplyText(commandId, talk)`：仅 `BotCommands.isReplyable(commandId)` 为真且当前 `ai.commandReplies[commandId]` 为字符串时，trim 模板并渲染 `{user}`；不可回复/未配置/空白返回 `''`。
- `_sendCommandResult(commandId, talk, fallbackText)`：有非空渲染模板时用 `sendAsBot(custom)` 发送（不传 `forceQuiet`，由 `sendAsBot` 按 `ai.meMode` 决定 quiet/non-quiet；不使用 `sendMeAsBot`），否则 `sendMeAsBot(fallbackText)`；两者互斥，不会既发原回执又发模板；模板渲染后为空回退原回执。
- 成功可替换点：`_handoverHost` 实际移交成功；`_roomSetting` 有参数且修改成功；`_handleBanCommand` 实际本地名单增删/房间封禁成功；`_execDevCommand` 8 条开关执行成功。上述实际房间动作（改房名/简介/人数、移交房主、房间封禁/解封）统一委托 `roomActions`（`RoomActions`，见 [`room-actions.md`](room-actions.md)），AIBrain 只保留解析、权限、回执与日志逻辑。失败/无权限/非房主/查询/无变化不再固定回原提示，而由各指令的失败回复开关决定（见上节）；`ban-list` 原查询回执不变，`lookup-id` 仅失败分支受控。`sendAsBot` 默认语义未改。`/封禁` 对人已不在房间的情况会从聊天记录/本地记录解析已知 ID，<code>BanList.addUser</code> 同时写入名字与 ID，仍不直接调用房间封禁接口。

## 点歌指令自动回复执行（`src/music.js`）
- `MusicManager._commandReplyText(commandId, talk)` 与 `_sendCustomCommandReply(commandId, talk)`：读取共享回复表，同样的 trim/`{user}` 渲染；有非空自定义模板时发**普通公开消息**。`accounts.js` 构造时注入 `this.music._sendAsBot = (text) => this.ai.sendAsBot(text)`，因此遵守 `ai.meMode`（quiet 跟随）；未注入的测试/独立实例按 `ai.meMode !== false` 直接 `client.sendMessage(custom,{quiet})`。失败只记日志，不改变业务动作结果。默认 6 条模板全为 `''`。
- 点歌失败回复（`MusicManager._commandFailureReplyText`/`_sendCommandFailure`）：同样读取 `commandFailureReplies[指令ID]`；关闭不回复；开启且非空用普通消息（`_sendAsBot` 或按 `ai.meMode` 直接发送）替代原错误；开启且空白回退原错误（原本没有错误提示的保持静默）。失败回复与成功回复互斥，失败时永不发成功模板，成功时永不发失败模板；指令白名单拒绝始终静默不进入失败回复。
- 点歌 `song`：`quickPlay` 返回 `ok:true` 后发成功回复；返回失败时走 `song` 失败回复（原错误 `❌ @用户 点播失败：…` 作为开启空白的 fallback，关闭默认静默）；点歌冷却拒绝走 `song` 失败回复（fallback 为空，只有开启且模板非空才发）；空歌名/`autoPlay=false` 仍直接不响应，不发失败回复。
- 点播专辑 `album`：`quickPlayAlbum` 成功发成功回复；返回失败走 `album` 失败回复（原 `❌ …专辑连播失败：…` fallback）；冷却拒绝走 `album` 失败回复（仅自定义非空发送）；空关键词/`autoPlay=false` 不响应。专辑开始后的原有曲目 `/me` 进度提示逻辑未改。
- 继续专辑 `album-resume`：`resumeAlbum` 成功发成功回复；失败走 `album-resume` 失败回复（原 `❌ …继续专辑失败：…` fallback）。
- 开始 FM `fm-start`：成功时有成功模板则 `startFm(from,{suppressReply:true})` 抑制原 `/me` 开启通知并改发成功模板；空白保持原开启通知。`startFm` 抛异常走 `fm-start` 失败回复（无原错误 fallback，仅开启且非空才回复）。
- 结束 FM `fm-stop`：`stopFm` 返回 wasRunning；原来在运行且停止成功 → 走成功回复（空白则原 `/me`）；已停止返回 false 或抛异常 → 走 `fm-stop` 失败回复（fallback 为空，仅开启且非空才回复）。自动停止（如连续失败）不传选项，仍发原通知。
- 结束专辑 `album-stop`：`stopAlbum` 成功（返回 true）→ 成功回复/原 `/me`，第三参抑制原通知逻辑不变；无专辑返回 false 或抛异常 → 走 `album-stop` 失败回复（fallback 为空，仅开启且非空才回复）。自动停止（全部播完/被打断/FM 接管等）仍发原通知。
- 自定义别名/autoPlay/白名单拒绝等前置逻辑不变；成功与失败模板互斥，失败默认静默、开启后可自定义/回退原提示；自动流程通知不受影响。

## 面板 UI（bot「Bot 配置」模块）
- 区块 `data-bot-section="commands"`（`buildBotConfigSection` 内），内容由 `buildBotCommandsFields(st)` 生成：按 `BotCommands.GROUPS` 输出两个**原生一级 `<details class="bot-cmd-group" data-bot-group="master|music">`**（「主人指令（16）」「点歌指令（公开）（6）」），默认全部收起（无 `open`）。
- 每条指令内层是另一个**默认收起的原生 `<details class="bot-cmd-item" data-bot-command-row="<id>">`**：`<summary>` 只显示中文名、默认触发词、自定义状态（`自定义触发词、自定义回复、失败回复` 等组合 / `默认`）；点击展开编辑区。
- 编辑区始终有别名输入 `id="bot-cmd-<id>"` / `data-bot-command="<id>"`（当前自定义别名用 `, ` 连接，`placeholder="留空使用默认；多个用逗号分隔"`）；**20 条可成功回复指令**（16 主人中的 14 条 + 6 点歌）都有成功回复模板输入 `id="bot-reply-<id>"` / `data-bot-reply="<id>"`（单行 input；主人提示"留空使用默认回执…"；点歌提示"点歌成功后自动回复；留空保留原提示（原本没有成功回执的则不额外发送）"）。`ban-list`、`lookup-id` 不输出成功回复输入。所有用户输入/文案经 `esc()` 转义。
- **22 条指令全部**额外输出失败回复编辑块 `.bot-cmd-failure`：开关 checkbox `id="bot-failure-on-<id>"` / `data-bot-failure-enabled="<id>"`（默认未勾选）、文本输入 `id="bot-failure-<id>"` / `data-bot-failure-reply="<id>"`（默认 `''`，`maxlength` 140，placeholder 说明留空沿用原失败提示且可用 `{user}`）、以及说明「关闭时失败/无权限/用法错误/未在运行时完全不回复；开启后非空自定义/留空沿用原提示」。关闭时草稿仍可编辑保存；勾选后 `summary` 状态加 `失败回复`。`.bot-cmd-failure*` 样式在 `style.css`。
- 折叠只靠原生 `<details>`，不维护展开 JS 状态；`readCommandAliasesPayload()` / `readCommandRepliesPayload()` / `readCommandFailureRepliesPayload()` 始终遍历全部 `BotCommands.COMMANDS` / 20 个成功回复 ID / 22 个失败回复 ID（即使折叠也读取/校验）。
- `readCommandAliasesPayload()` 按 `BotCommands.splitAliasInput` 拆分（中英文逗号/换行），经 `BotCommands.validateCommandAliases` 校验，失败 throw；`readCommandRepliesPayload()` 收集 20 键并 trim，经 `BotCommands.validateCommandReplies` 校验（收集后按全量 20 键提交），失败 throw 中文错误；`readCommandFailureRepliesPayload()` 为 22 条读取 `{enabled: checkbox.checked, text: input.value}`，经 `BotCommands.validateCommandFailureReplies` 校验（全量 22 键），超长/非法 throw 中文错误。自动保存的 `readBotSectionPayload('commands')` 分别校验，第一条错误显示在顶部状态并中止请求，不发送半截 payload（错误不弹 toast、不丢草稿）。
- 区块 `data-bot-section="command-whitelist"`：`buildCommandWhitelistSection(st)` 输出标题「指令白名单」、开关 checkbox `id="cfg-bot-cmd-whitelist-enabled"`（默认关闭）、独立文本框 `id="cfg-bot-cmd-whitelist"`（每行 `名字` 或 `名字|Tripcode`，初始取 `ai.commandWhitelist.entries`；不复用/不显示保护白名单）。`readCommandWhitelistPayload()` 读取开关与文本框，用 `parseWhitelistLines` 解析为 `{name,tripcode}`（不触碰 `#cfgWhitelist`/`st.whitelist`），经 `BotCommands.validateCommandWhitelist` 校验，失败 throw 由自动保存的 `readBotSectionPayload('whitelist')` 捕获并在顶部状态显示、中止请求；保存成功后回填开关/文本框（用户仍在该区域时不回写）并同步 `S.state.ai.commandWhitelist`。
- 保存 payload：`/api/ai { action:'save', accountId, payload:{ ai:{ bannedWords, ...sched, commandAliases, commandReplies, commandFailureReplies, commandWhitelist, toggles } } }`，`commandAliases` 始终为对象（全空即 `{}`，用于清空自定义）；`commandReplies` 始终带全部 20 键（显式空串用于清空默认文案）；`commandFailureReplies` 始终带全部 22 项 `{enabled,text}`（关闭的草稿文本一并提交）；`commandWhitelist` 始终为 `{enabled,entries}`。保存成功后回填规范化后的 `bot-cmd-*`、`bot-reply-*`、`bot-failure-on-*`/`bot-failure-*`、指令白名单控件并同步 `S.state.ai.commandFailureReplies` 等，随后原有 `loadAccounts()` + `refreshState` 流程。
- chat 账号不渲染触发词/成功或失败回复/指令白名单/Bot 预设 UI；`index.html` 在 `app.js` 前加载 `/public/bot-commands.js`。Bot 预设同样包含 `commandFailureReplies`，`collectBotPresetFromForm` 带其全量校验；摘要 `failureReplyCount` 显示在预设 meta `失败回复 N`。Bot 预设区块与保存/应用流程见 [`frontend-panel.md`](frontend-panel.md) 与 [`server-api.md`](server-api.md)；自定义事件独立见 [`bot-custom-events.md`](bot-custom-events.md)。
- **布局收纳/自动保存（2026-12-23）**：`buildBotConfigSection` 把「脏话安保」「定时播报」「Bot 预设」分别包进默认收起的原生 `<details class="bot-fold" data-bot-section="guard|schedule|bot-presets" data-bot-fold="guard|schedule">`（预设另有 `.bot-preset-fold`），`<summary>` 只显示标题（`.bot-fold-title`），字段放在 `.bot-fold-body` 内；`#cfg-bot-guard`/`#cfg-banned`/`#cfg-schedule-*`/`cfg-bot-preset-name`/`botPresetList` 等 id 不变，折叠不影响自动保存或 `collectBotPresetFromForm` 读取。最顶部渲染 `.bot-autosave-bar`，固定显示「⚡ 输入后自动保存」与 `#botAutosaveState` 状态（等待/保存中/已自动保存时间/错误）；不再有任何分项或整表单保存按钮（`data-bot-save`/`data-cfg-save="bot"` 均无）。`bindBotAutoSave(root)` 监听 `input`/`change` 事件委托：guard/schedule/commands/`command-whitelist`→whitelist/`custom-events`→events，`bot-presets` 的名称输入不触发；新增/删除自定义事件也登记 events。`scheduleBotAutoSave(scope, delayMs)` 按大项防抖 700ms，各定时器独立；`flushBotAutoSave(scope, session)` 用 `readBotSectionPayload(scope)` 只读取/校验本大项（guard→`bannedWords`+`toggles.guard`；schedule→`readScheduleFieldsPayload()`；commands→`commandAliases`+`commandReplies`+`commandFailureReplies`；whitelist→`commandWhitelist`；events→`customEvents`）并通过 `/api/ai {action:'save'}` 局部提交。校验/服务器/网络失败只更新顶部错误状态（不弹 toast、不发半截、不丢草稿、不污染 `S.state.ai`），再次编辑会重试；成功更新 `lastSavedPayload`/`lastSavedAt`，`syncBotSectionAfterSave(scope, ai, refill)` 同步 `S.state.ai`，仅在无更新草稿且用户不仍在该大项输入时回填规范化控件（避免打断光标/吃掉换行）。`rev`/`inFlight`/`queued` 保证保存期间的新编辑不被旧响应覆盖，并在响应后自动补存最新值。`resetBotAutoSave()` 在 openConfig 重开时取消定时器并让旧会话响应失效；`flushPendingBotAutoSaves()` 在关闭配置和切换账号前立即提交防抖等待中的修改，`botAutoSave.accountId` 固定绑定账号防止切账号误存。`saveConfigModule` 不再处理 `bot` 模块（保留其他模块逻辑）。Bot 预设里的「另存为预设」仍是 `.bot-preset-save-btn` 次要按钮（不再是 `.primary`），只负责另存快照并同步当前账号；不属于日常自动保存。`.bot-autosave-*`/`.bot-fold*`/`.bot-preset-save-btn` 样式在 `style.css`。

## 验证
- `node --check src/public/bot-commands.js src/config.js src/server.js src/accounts.js src/ai.js src/music.js src/public/app.js`。
- 主会话临时目录纯假数据（直接 `node 文件` 单进程运行）：此前 28 项回归已通过；本次失败回复专项 **13/13** 通过（后端 `failure.test.cjs` 10 + UI VM `failure-ui.test.cjs` 3）：22 条默认关闭留白/严格校验/宽容清洗/140 与 `{user}`；config 默认与持久化、bot-only；`_applySave` 局部/清空/原子 400、Bot 预设含 22 项及 `failureReplyCount`、AI 预设隔离、chat 清理；AI 主人指令 host-handover/房名简介人数/ban/unban/lookup-id 的关闭静默、开启空白原 `/me`、开启自定义普通消息；成功路径/查询/黑名单列表/开关指令不受影响；Music song/album/album-resume 错误与冷却、fm-stop/album-stop 未运行或抛异常、fm-start 抛异常的关闭静默、开启空白原错误或静默、开启自定义普通消息（meMode/发送者名渲染）、与成功回复互斥、autoPlay/白名单拒绝不误发；UI 22 个独立失败开关与输入框、默认全未勾选空值、转义、草稿保留、超长拒绝、预设收集/摘要、既有成功回复/白名单/自定义事件不回归。未做真实 DRRR/音乐 API/浏览器目视端到端；待用户自行重启并 `Ctrl+F5` 后实测。
