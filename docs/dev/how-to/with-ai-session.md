# 怎样把文档包交给其他 AI 会话使用（省 token）

核心不是“把整个仓库喂给 AI”，而是让它**按任务只读入口 + 一张卡片 + 几个目标函数**，并且把改动范围说清楚。

## 推荐提示词模板

```text
你是 Denpara 项目的开发会话。项目根目录：<项目路径（仅工作区会话需要填）>。
先读 <文档包路径>/AGENTS.md，然后只读 <文档包路径>/features/<相关功能>.md。
本次任务：<具体需求/现象/期望>。
边界：
- 只改 <相关文件> 中与 <符号> 有关的代码；不改公共 API/SSE/配置字段/data 格式，除非任务明确要求。
- 不读取、不打印、不修改真实 config.json、data/、session.json、ai-presets.json 或任何 Token/密钥。
- 不要重启正在运行的客户端；测试用临时副本/假数据/唯一端口。
完成后：运行相关 node --check/最小测试，更新对应文档卡片与 history/CHANGELOG.md（若行为/接口变化），
报告改了哪些文件与符号、验证结果、遗留风险；不要输出敏感值。
```

## 按任务举例

### 改日结 / 日记 / 侧写

```text
读 AGENTS.md 和 features/memory.md。只改 ai.js 中 triggerDailySummary / checkMissingDiaries* / 相关纯函数
以及必要的 accounts/server/app 接线；保持 scheduled/force/withProfiles 语义、memory.json 防抖与 extra.json 同步落盘。
不要改公共 API 或旧日记格式。改完更新 memory.md 和 CHANGELOG。
```

### 改音乐

```text
读 AGENTS.md 和 features/music.md，再按 SYMBOL_MAP 定位 music.js 的 <play/quickPlay/handleChat...>。
先只读相关函数与 accounts/server/app 接线；不要通读整个 music.js。测试只用临时/离线数据，不操作真实账号。
```

### 改在线更新

```text
读 AGENTS.md 和 features/updater.md。涉及敏感信息复制清单/下载解压/重启时，先读 updater.js 的 copySensitiveInfo、
_install、_activateProgram 及 server.js /api/update/*。必须保持旧配置、data/ 全量、personal 文件、custom 模块都进入新版本；
测试用临时目录 + 模拟 GitHub，不触碰真实更新/真实服务。
```

### 新增配置字段

```text
读 AGENTS.md §3.1、features/config-storage.md 和相关功能卡。按配置链路逐处修改并列出 touch list；
旧配置缺字段时要有默认值，敏感字段留空/掩码不覆盖。不要漏 snapshot 或前端回填。
```

## 会话上下文的最小集合

1. `AGENTS.md`（始终）
2. 一张 `features/<目标>.md`
3. `SYMBOL_MAP.md` 中目标文件/符号的条目（只取需要的行）
4. 目标源码的相关片段（按符号搜索/按行范围读取，不整文件）
5. 如有：对应历史更新记录/已知问题

## 文档要怎样保持“值得信任”

- 约定/行为变了就改卡片；行号变了重新跑 `tools/refresh-symbol-map.js`。
- 不给会话看无关大文件；但也别只丢一句“帮我改一下”——任务范围、不要改什么、怎么验收要写清。
- 若发现文档与源码不一致，先修正文档再改代码，避免下一个会话继续被过期说明误导。
