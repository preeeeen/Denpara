# 怎样把文档包交给其他 AI 会话使用（省 token）

核心不是“把整个仓库喂给 AI”，而是让它**按任务只读入口 + 一张卡片的相关小节 + 几个目标函数**，并且把改动范围说清楚。文档采用渐进披露：`AGENTS.md`（入口）→ `features/<功能>.md`（契约）→ `SYMBOL_MAP.md` 查询（行号）→ 源码片段；`history/archive/`、`*-reference.md` 只在需要追溯时按小节读。

## 推荐提示词模板

```text
你是 Denpara 项目的开发会话。项目根目录：<项目路径（仅工作区会话需要填）>。
先读 <文档包路径>/AGENTS.md，再只读 <文档包路径>/features/<相关功能>.md 中与本次任务相关的小节。
本次任务：<具体需求/现象/期望>。
边界：
- 只改 <相关文件> 中与 <符号> 有关的代码；不改公共 API/SSE/配置字段/data 格式，除非任务明确要求。
- 用 `node <文档包路径>/tools/refresh-symbol-map.js --root <项目路径> --symbol <符号>` 查行号；不要整读 SYMBOL_MAP.md、CHANGELOG.md 或历史归档。
- 不读取、不打印、不修改真实 config.json、data/、session.json、ai-presets.json 或任何 Token/密钥。
- 不要重启正在运行的客户端；测试用临时副本/假数据/唯一端口。
完成后：运行相关 node --check/最小测试，行为/接口变化时只更新对应功能卡的对应小节 + history/CHANGELOG.md 顶部当前节，
重新生成/校验符号索引；报告改了哪些文件与符号、验证结果、遗留风险；不要输出敏感值或整段日志。
```

## 按任务举例

### 改日结 / 日记 / 侧写

```text
读 AGENTS.md 和 features/memory.md。只改 ai.js 中 _triggerBackgroundUpdates / _summarizeIfNeeded / 相关纯函数
以及必要的 accounts/server/app 接线；保持 scheduled/force/withProfiles 语义、memory.json 防抖与 extra.json 同步落盘。
不要改公共 API 或旧日记格式。改完更新 memory.md 对应小节和 CHANGELOG 当前节。
```

### 改音乐

```text
读 AGENTS.md 和 features/music.md。用 refresh-symbol-map.js --symbol play/quickPlay/handleChat 定位后再读对应源码片段
（不要通读 music.js）。先只读相关函数与 accounts/server/app 接线；测试只用临时/离线数据，不操作真实账号。
```

### 改在线更新

```text
读 AGENTS.md 和 features/updater.md。涉及敏感信息复制清单/下载解压/重启时，先读 updater.js 的 copySensitiveInfo、
_install、_activateProgram 及 server.js /api/update/*。必须保持旧配置、data/ 全量、personal 文件、custom 模块都进入新版本；
测试用临时目录 + 模拟 GitHub，不触碰真实更新/真实服务。
```

### 新增配置字段

```text
读 AGENTS.md 的跨模块检查清单、features/config-storage.md 和相关功能卡。按配置链路逐处修改并列出 touch list；
旧配置缺字段时要有默认值，敏感字段留空/掩码不覆盖。不要漏 snapshot 或前端回填。
```

## 会话上下文的最小集合

1. `AGENTS.md`（始终；DSH 等会自动注入，已加载时不要重复读）
2. 一张 `features/<目标>.md` 的**相关小节**（大卡按标题用 offset/limit 读，不整读）
3. 用 `tools/refresh-symbol-map.js --symbol/--file` 查到的行号（不整读 `SYMBOL_MAP.md`）
4. 目标源码的相关片段（按符号搜索/按行范围读取，不整文件）
5. 需要时：`history/CHANGELOG.md` 顶部当前节；旧行为才读 `history/archive/` 对应小节

## 给会话的任务单经验

- 任务描述完整但简短，减少来回澄清；明确“不要改什么”和验收方式。
- 大块读码/实现可交给免费/低成本模型（如本机 OpenCode 委托），主会话只接收摘要 + 改动文件/符号 + 验证结果。
- 测试日志、长 diff、构建输出写文件后只读尾部/通过数，不要把整段贴回主会话。
- 每个任务尽量新开会话（对话历史每轮都会重复携带，长会话成本是累积/二次增长）；交接只保留当前状态与下一步。

## 文档要怎样保持“值得信任”

- 约定/行为变了就改卡片当前小节；行号变了跑 `node docs/dev/tools/refresh-symbol-map.js --root . --out docs/dev/SYMBOL_MAP.md`，再 `--check` 确认。
- 功能卡超长（> 约 2k tokens）就拆小卡或把细节放进 `*-reference.md`；`CHANGELOG.md` 只留当前开发线，旧版本归档到 `history/archive/`。
- 工作区镜像用 `node docs/dev/tools/sync-docs.js --to <工作区文档目录>` 同步（保留 `LOCAL-WORKSPACE.md` 与 `reference/`），不要手工复制两份。
- 收尾跑 `node docs/dev/tools/check-docs.js` 检查相对链接与卡片登记。
- 不给会话看无关大文件；但也别只丢一句“帮我改一下”——任务范围、不要改什么、怎么验收要写清。若发现文档与源码不一致，先修正文档再改代码。
