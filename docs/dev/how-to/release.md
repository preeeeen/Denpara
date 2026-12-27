# 版本与发布（通用脱敏流程）

本文件是随项目分发的通用发布检查清单。Windows 工作区的具体 GitHub 令牌/命令/内部说明**不放在公开仓库**，见工作区文档包的 `LOCAL-WORKSPACE.md`。

> **⚠️ 一起看发布配置例外（强制）**：`src/watch.js` 顶部的 `LOCKED_WATCH_SYNC_URL` 与 `LOCKED_WATCH_ACCESS_TOKEN` 是一起看客户端连接共享同步服务所必需的内置配置，**不是脱敏对象**。发布到更新分支、构建发布 ZIP、跑发布前扫描时，必须原样保留这两个常量的真实值，严禁清空、打码、替换或移除；`src/watch.js` 的发布 blob 应直接来自本地源码。扫描时若命中这两个值，只允许它们存在于 `src/watch.js` 这一处；不得把它们另行写进 README、发布说明、回执、测试或文档。其它私人账号凭据、`config.json`、`data/`、Token、Cookie、session 仍必须排除并脱敏。

## 版本约定

- 当前版本以 `package.json` 的 `version` 为准（`package-lock.json` 顶层与 `packages[""]` 同步）。本地改动未发布时版本号可能暂时保持不变，是否升版本由维护者决定。
- GitHub 仓库：`preeeeen/Denpara`；更新放在版本分支（建议 `update/denpara-X.Y.Z`），**`main` 保持原样**，不直接向 `main` 提交，也不要自动开 PR 除非维护者明确要求。
- 在线更新器只接受**版本号严格高于当前版本**的分支：分支名里的 `X.Y.Z`（或追加数字修订段如 `X.Y.Z.N`）或分支内 `package.json.version`，取较高者；同版本/低版本/无版本号分支会被忽略。版本比较按数字逐段进行，缺少的尾段按 0（`1.2.4.3 > 1.2.4`）；发新版本时要提升 `package.json` 版本（建议分支名同时带版本号）。

## 发布前检查

- [ ] `package.json` / `package-lock.json` 版本一致，`node --check` 通过。
- [ ] 启动器同时保留 Windows（`.bat`/`.vbs`）与 macOS（`启动器/*-macOS.command`）文件；`README.md`/`首次使用说明.txt`/`docs/文件结构.md` 的 macOS 说明不要回归丢失。
- [ ] 只更新 `docs/dev/history/CHANGELOG.md` 的顶部当前节（新版本节放在最上方；旧版本归档到 `history/archive/CHANGELOG-<主>.<次>.md`），并更新对应功能卡、`README.md`、`首次使用说明.txt`、`docs/文件结构.md`。
- [ ] 工作区改动没有真实 `config.json`、`.env*`、`data/`、`data/accounts/`、`session.json`、`chatlogs/`、`data/ai-presets.json`、`data/logs/`、`*.log`、`ai-presets.json`、`colors.json`、`watchdog-room.json`、API Key/Cookie/Tripcode/Token。
- [ ] 源码/文档扫描高置信度密钥模式（`ghp_...`、`github_pat_...`、`sk-...`、`AIza...`、私钥、带密码 URL 等）。
- [ ] 内部参考材料不打包进发布 zip。
- [ ] 发布前跑：`node docs/dev/tools/check-docs.js`、`node docs/dev/tools/refresh-symbol-map.js --root . --check`、`node docs/dev/tools/sync-docs.js --to <工作区文档目录> --check`。

## 更新分支 / Release

1. 从 `main` 干净树或按维护者要求的基线创建/更新 `update/denpara-X.Y.Z`，只带本版本源码/文档改动。
2. 版本分支的 `README.md`/`UPDATE_NOTES.md` 可放本版本更新说明；`main` 的 README 保持原样（按维护者既有约定）。
3. 在 GitHub 创建 Release/tag（如 `vX.Y.Z`），上传**脱敏**发布 zip；确认不是 draft/prerelease（除非要求）。
4. 可用 GitHub API 回读确认 tag/分支 commit、Release 状态、附件大小与本地一致。

## 脱敏打包

- 只打包运行所需源码/启动器/字体/音效/README/首次说明等；**不包含** `data/` 内容、真实 `config.json`、`config.*.bak.json`、`.env*`、`HANDOFF`/`LOCAL-WORKSPACE`/内部发布说明、`_denpara_push`、日志、`node_modules`、`.git`。
- 空白模板 `config.json` 用默认值生成（`accounts: []` 或空模板），不要从真实配置改写。
- 解压/列出 zip 再扫描一次；确认没有真实 Tripcode/API Key/房间 ID/主人 TC/聊天内容/本机绝对路径。

## 在线更新器相关

- 新版本必须保留 `src/updater.js` 及其 HTTP 路由/复制规则，否则后续版本无法自更新。
- 发布分支被更新器下载时，`copySensitiveInfo` 会把旧版本敏感信息复制到新版本；不要修改或绕过该清单（详见 `../features/updater.md`）。
- 代码/文档改动若影响更新器对自身版本的读取，要同步验证 `/api/update/status`、`/api/update/check`、安装与重启流程。
