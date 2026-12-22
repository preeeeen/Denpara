# Denpara — Agent 入口

本仓库的开发规则、项目地图、任务路由和功能接口卡都在 [`docs/dev/`](docs/dev/README.md)。

**开始任何任务前，请先读 [`docs/dev/AGENTS.md`](docs/dev/AGENTS.md)**，然后只读本次任务对应的 `docs/dev/features/<功能>.md` 和目标源码片段；不要一开始通读整个仓库。

必须遵守的最低规则：

- 真实 `config.json`、`data/`、`session.json`、`ai-presets.json`、Token 等敏感信息不能打印、复制到文档或用于测试；测试只用临时目录、假数据、唯一端口。
- 不要擅自重启/停止正在运行的客户端；改完提醒用户自行重启并 `Ctrl+F5` 刷新面板。
- 无 npm 运行时依赖、无前端构建；保持 `/api/*`、SSE、`config.json` 和 `data/` 格式兼容。
- 改完运行 `node --check` 和相关临时测试，行为/接口变化同步更新对应功能卡、`docs/dev/history/CHANGELOG.md` 和符号索引（`node docs/dev/tools/refresh-symbol-map.js`）。
- 文档与代码冲突时以源码为准并修正文档；不要修改 `main` 原样约定，不提交真实配置/数据/密钥。
