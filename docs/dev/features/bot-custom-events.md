# 功能卡：Bot 自定义事件（声明式规则）

## 定位与边界
- 用「事件 → 条件（发送者正则 / 内容正则）→ 动作」的声明式规则，满足条件就自动执行；**不是浪打/浪语脚本执行器**，没有 `eval`/`call`/动态 `require`/用户任意 JS。
- 纯 Bot 功能，放在 Bot 配置「自定义事件」区块，不走 AI 模型、与 `ai.enabled`/`autoSend`/AI 自动回复开关无关；独立于成员权限（主人/保护/点歌/AI 回复）、安保与欢迎/送别逻辑。属于 Bot 预设，**不进 AI 预设**。
- 唯一规则定义/校验/匹配/模板渲染来源：`src/public/bot-events.js`（UMD 无依赖；浏览器 `window.BotEvents`，Node `require('./public/bot-events.js')`）；`index.html` 在 `bot-commands.js` 之后、`app.js` 之前加载。真正执行在 `src/ai.js`。

## 持久化字段
`accounts[].ai.customEvents = { enabled: boolean, rules: [rule...] }`（仅 bot）；默认 `{enabled:false,rules:[]}`。
每条规则规范结构（无其它字段）：
```
{
  id: 'evt-...',          // 非空、≤64、/^[A-Za-z0-9_-]+$/、全部规则内唯一
  name: '欢迎新人',        // 可空，trim，≤60 code point；仅 UI 展示/日志
  enabled: true,          // 布尔；单条启停
  event: 'join',          // EVENTS 的 key
  userPattern: '',        // 发送者条件；空=不限制
  contentPattern: '',     // 内容条件；空=不限制
  action: 'say',          // ACTIONS 的 key
  text: '欢迎 {user}！',   // needsText 动作用；needsTarget 动作时为 ''
  target: ''              // needsTarget 动作用；needsText 动作时为 ''
}
```
- 常量：`MAX_EVENT_RULES=50`、`MAX_EVENT_PATTERN_LENGTH=200`、`MAX_EVENT_TEXT_LENGTH=140`、`MAX_EVENT_TARGET_LENGTH=140`、`MAX_EVENT_NAME_LENGTH=60`。
- `BotEvents.validateCustomEvents(raw)` 严格校验：整体必须普通对象、`enabled` 布尔、`rules` 数组 ≤50；每项普通对象、id 合法且唯一、`enabled` 布尔、`event`/`action` 合法、`name` 字符串（缺省 ''）、两个 pattern 字符串（缺省 ''）≤200 且 `new RegExp` 合法；明显易灾难回溯的嵌套量词由 `isUnsafeRegexPattern` 拒绝并报中文错误。needsText 动作的 `text` trim 后非空且 ≤140 code point；needsTarget 动作的 `target` trim 后非空且 ≤140 code point；另一字段忽略并归一化为 `''`。返回 `{ok:true,value}` 或 `{ok:false,error}`，不修改入参。
- `BotEvents.sanitizeCustomEvents(raw)` 宽容：坏整体回退默认；`enabled===true` 才开启；逐条尝试校验，坏规则跳过不抛错；id 缺失/非法/重复的规则跳过（不随机生成，加载稳定）；最多保留前 50 条有效规则；输出规范字段。
- `BotEvents.defaultCustomEvents()` 返回全新 `{enabled:false,rules:[]}`。
- `config.js defaultBotAI()` 带默认值；bot `normalizeAccountConfig` 用 `sanitizeCustomEvents`；chat 分支删除 `acc.ai.customEvents`。
- `accounts.js snapshot()` bot `aiSnap.customEvents` 返回 `sanitizeCustomEvents(aiCfg.customEvents)`；chat 快照不包含。
- `server.js _applySave`：bot 的 `pl.ai.customEvents` 在修改任何其它 AI 字段前严格校验；支持局部（缺 `enabled` 或 `rules` 用当前清洗值补齐后再校验）；`enabled`/`rules` 类型错误等 `statusCode=400` 中文错误，整次保存原子拒绝；通过后写入规范值（`{enabled:false,rules:[]}` 可清空）；chat 分支 delete。AI 预设 `_preparePresetAi` 不含/不改它。
- Bot 预设 `_prepareBotPreset` 保存/应用 `customEvents`：提供时严格校验（缺 enabled/rules 与当前合并），非法 400 不污染账号；旧预设缺字段时沿用当前清洗值；`_botPresetSummary` 含 `eventEnabled`（是否总开启）与 `eventCount`（规则条数）。存档脱敏摘要不返回规则明细。

## 支持的事件（`BotEvents.EVENTS`）
| key | 含义 / 规范化来源 |
|---|---|
| `message` | 公聊普通消息：`type==='message' && !secret` |
| `dm` | 私聊消息：`type==='message' && secret` |
| `me` | 真人 `/me` 动作：`type==='me' && !systemMe`（系统模板 me 不算） |
| `join` / `leave` / `timeout` | 加入 / 主动离开 / 连接超时 |
| `new-host` | 成为新房主 |
| `kick` / `ban` / `unban` | 成员被踢 / 被封禁 / 被解封；目标取 `toUser`（回退 toName/to） |
| `roll` | 掷骰；目标为被掷中者 |
| `music` | 分享音乐 |
| `new-description` | 修改房间主题/简介 |
| `room-profile` | 房间资料更新 |

- `BotEvents.eventKeyForTalk(talk)` 实现映射；`talk.self===true` 返回 ''，message 按 `secret` 分 `dm`，`me` 的 `systemMe` 或仅含 `{1}` 模板的无正文动作返回 ''，其余仅接受上表类型，未知类型（player/alive/knock 等）不触发。
- 不支持浪打浏览器专属或无头无关能力：`lounge`、`newtab`、`musicbeg`、`musicend`、独立 `timeout` 定时器、`timer`、`clock`、`logout`；不支持狼人杀/游戏动作、DJ/播放队列控制、`eval/call` 等脚本动作。这些不应出现在 UI 选项里。

## 条件与匹配（`matchesCustomEventRule(rule, input)`）
- 输入 `{event,userName,tripcode,text}`；`text` 为规范化后可读正文（`talk.message`，空则 `talk.rawMessage`），系统事件为本地化文本；userName=`talk.from.name`，tripcode=`talk.from.tripcode || talk.tripcode`。
- 规则 `enabled !== true` 或 event 不匹配直接不命中。
- `userPattern` 非空时用 JS `RegExp`（无 flag）对 `userName` 或 `tripcode` 任一匹配（无发送者则失败）；Tripcode `#TC` 同时接受匹配裸值 `TC`。留空匹配任何发送者（包括系统事件）。匹配名字与 Tripcode 任一命中即可，不做隐式锚定（需整串自己写 `^...$`）。
- `contentPattern` 非空时必须匹配 `text`；留空不限制。返回 null 或 `{captures:[<group1>…<group9>]}`（固定取 9 项，未参与捕获为 ''；空 pattern 为 []）。异常失败返回 null，不抛错。
- 防 ReDoS：校验阶段 `isUnsafeRegexPattern(p)` 作为启发式拒绝嵌套量词（如 `(a+)+`、`(.*)*`、`((a+))+`）及可空/重叠分支重复（如 `(a|aa)+`），会保守拒绝部分安全但复杂的写法；执行时限制参与匹配的输入长度（`text` 最多取前 1000 字符，名字/tripcode 各最多 200 字符），且出现异常按不匹配处理。它不等于完整 ReDoS 求解器，正则仍应尽量写简单。

## 模板变量（`renderEventTemplate(template, vars)`）
- 单次占位符替换，支持 `{user}` 发送者名、`{text}` 事件正文、`{target}` 目标名、`{room}` 房间名、`{event}` 事件 key、`{time}` 本地 HH:MM:SS、`{date}` 本地 YYYY-MM-DD、`{1}`…`{9}` 对应 `contentPattern` 捕获组。
- 未知占位符原样保留；已替换文本不会被二次解析（如用户名里含 `{text}` 不会继续展开）；纯文本替换不 HTML 转义、不执行脚本。调用方对渲染结果 `trim()`，空白跳过动作。

## 动作（`BotEvents.ACTIONS`，`AIBrain._executeCustomEventAction`）
| key | 名称 | 需要 | 执行 |
|---|---|---|---|
| `say` | 公聊发言 | text | `await this.sendAsBot(out)`：普通公开消息，遵守 `ai.meMode` 与原有记录/面板；由 sendAsBot 处理长度/原生格式等原有语义 |
| `me` | /me 小字通知 | text | `await this.sendMeAsBot(out)` |
| `dm` | 私聊发送者 | text | 需 `talk.from.id`，缺 id 记日志跳过；`await this.sendAsBot(out,{to:from.id,toName:from.name})`（仅发给发送者，同时记录到面板；不额外强制 quiet，沿用 sendAsBot 的 ai.meMode 规则） |
| `room-name` | 修改房名 | text | `await this.roomActions.updateRoom({name:out},{source:'event'})`（见 [`room-actions.md`](room-actions.md)）；失败记日志并跳过 |
| `room-desc` | 修改房间简介 | text | `await this.roomActions.updateRoom({description:out},{source:'event'})` |
| `room-limit` | 修改人数上限 | text | 渲染后先检查 `2..50` 整数（否则日志跳过）；`await this.roomActions.updateRoom({limit:n},{source:'event'})` |
| `kick` | 踢出成员 | target | `await this.roomActions.kickMember(target,{source:'event'})`；白名单/管理员/自己保护与身份解析在执行层 |
| `ban` | 封禁成员 | target | `await this.roomActions.banRoomMember(target,{source:'event'})`；白名单/管理员/自己保护、冷却与身份解析在执行层，不写本地黑名单 |
| `unban` | 解封成员 | target | `await this.roomActions.unbanRoomMember(target,{source:'event'})`（解析 id+name 后调 `unbanUser`） |
| `handover` | 转让房主 | target | `await this.roomActions.transferHost(target,{source:'event'})` |

- 仅支持以上声明式安全子集；无任意函数/字符串脚本执行，不做音乐队列/狼人杀/DJ 等动作。
- `say/me/dm` 经现有 `sendAsBot`/`sendMeAsBot`；房间/管理动作经 `RoomActions`（内部再调 `DrrrClient`），复用发送限流/幂等、房间自动同步（updateRoom/handover 完成后本地即时同步）与记录逻辑，不直接拼 HTTP 请求。
- 日志只写简短动作/规则摘要，不打印 token，不把整段私聊正文写入 AI 日志（错误信息最多截短）。

## 运行引擎与生命周期（`AIBrain`）
- `_runCustomEvents(talk, eventKey, room)`：总 `customEvents.enabled===true` 且有规则才继续；构建 sender/target/text/room/captures 上下文；**按存储顺序遍历所有规则，不是首个即停**；仅运行 `rule.enabled===true` 且匹配的；单规则匹配/渲染/动作异常 try/catch + `logLine('⚠️ 自定义事件…')`，继续其它规则，不向 `handleTalk` 抛出。
- `handleTalk` 接入点：完成接收记录、`opts.recordOnly` 提前返回、系统/me 校验之后，在主人指令/音乐/安保/AI 处理之前。`opts.history` 的调用也跳过事件；因此历史重放/`recordOnly`/half 静默模式**不会触发**（含自身系统事件 `recordOnly+history` 记录路径）。即使 `ai.enabled=false`、`autoSend=false`、守卫/欢迎关闭，事件仍按自己总开关执行；bot 自己发言由 `isSelf` 提前 return/`eventKeyForTalk` 排除，不会触发自身规则。事件执行不替代后续正常指令/音乐/AI 流程（除非动作本身引发其它独立行为），动作失败不影响后续模块处理。
- 事件规则不受点歌/指令权限筛选；成员保护（`protect`/`master`）只在踢/封动作前由 `RoomActions` 做豁免检查（管理员/自己同理），不阻止其它事件动作；事件来源为 `source:'event'`，不享受面板手动踢出（`source:'ui'`）的白名单覆盖。
- 防循环：执行可能由服务器回传同类事件的动作用 `this._customEventMutedUntil` 做事件级短期抑制（约 4 秒）：`kick→kick`、`ban→ban`、`unban→unban`、`handover→new-host`、`updateRoom→new-description/room-profile`。执行前设置、`_runCustomEvents` 开头检查当前 eventKey 在抑制期内则直接跳过（只抑制自定义事件，不影响聊天记录、其他模块）。`say/me/dm` 输出自身消息由 `isSelf` 跳过，无需额外抑制。

## 面板 UI（bot「Bot 配置」）
- `buildBotConfigSection` 在自定义触发词之后、Bot 预设之前输出 `data-bot-section="custom-events"`，内部由 `buildCustomEventsFields(st)` 生成；仅 bot 显示。`buildCustomEventRuleHtml(rule)` 生成单条规则。
- 总开关 `#cfg-bot-events-enabled`；规则容器 `#botEventRules`；`renderCustomEventRules(rules)` 生成每条默认收起的 `<details class="bot-event-rule" data-bot-event-row data-event-id="<id>">`，summary 显示名称（空则未命名规则）/事件/动作/启停状态，展开编辑区字段 `data-bot-event-field="enabled|name|event|userPattern|contentPattern|action|text|target"`、删除按钮 `data-bot-event-delete`；值全部 `esc()` 转义。`window.BotEvents.EVENTS/ACTIONS` 驱动 select 选项与 label/placeholder。
- 文本模板 `text` 仅动作 `needsText` 显示（否则隐藏），目标模板 `target` 仅 `needsTarget` 显示；动作 select 改变时由 `bindCustomEvents` 委托更新显示并更新 label/placeholder。
- `#btnAddBotEventRule` 生成唯一 `evt-...` ID，默认 `{name:'',enabled:true,event:'message',userPattern:'',contentPattern:'',action:'say',text:'',target:'{user}'}` 插入并展开；删除按钮移除该行。`bindCustomEvents()` 只在打开 bot 配置时调用，委托 reset 后重渲染仍有效。
- `collectCustomEventsFromForm()` 读总开关与全部行，交 `BotEvents.validateCustomEvents` 校验；失败 throw，由 `saveConfigModule('bot')`/`collectBotPresetFromForm` 捕获 toast 并中止提交。保存 payload `ai.customEvents` 始终为 `{enabled,rules}`；成功后按服务端规范化结果重渲染规则并同步 `S.state.ai.customEvents`。
- `buildBotPresetSection` 提示/确认与 `renderBotPresetList` 摘要包含自定义事件（`eventEnabled/eventCount`）；`collectBotPresetFromForm` 带 `customEvents` 校验。
- 样式最小 `.bot-event-*` 追加在 `style.css`，沿用现有主题变量；index.html 脚本加载顺序见上。

## 验证要点
- `node --check src/public/bot-events.js src/config.js src/server.js src/accounts.js src/ai.js src/music.js src/public/app.js`。
- 临时假数据测试：BotEvents 默认/严格校验/清洗、事件映射、条件匹配/捕获/模板；`AIBrain` 总开关/单条开关/多规则全执行/条件/各动作参数/失败继续/循环抑制/`recordOnly` 不触发/AI 关闭仍执行；`config.js` 与 snapshot bot-only；`_applySave` 原子校验与局部合并；Bot 预设包含/非法拒绝/旧预设兼容/AI 预设隔离；UI HTML/字段/转义/收集校验（可用 VM 假 DOM）。
- 不读取真实 `config.json`/`data/`、不连真实 DRRR、不重启用户客户端；用户需自行重启并 `Ctrl+F5` 后实测。若使用管理类动作，请在测试房间先用不含敏感信息的 bot 验证。