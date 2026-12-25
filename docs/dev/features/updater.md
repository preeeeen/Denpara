# 功能卡：检查更新 / 下载安装 / 自动重启（`src/updater.js`）

## 职责边界
- `src/updater.js`（无第三方依赖）：查询 GitHub 分支版本、选最高且严格更高的分支、下载 codeload ZIP、纯 JS 安全解压、校验新版本、把旧版本敏感信息复制到暂存新版本、备份并原子替换程序文件、写更新记录；不负责启动/停止账号（由 `PanelServer` 路由协调）。
- `src/server.js`：`GET /api/update/status`、`POST /api/update/check`、`POST /api/update/install`；成功后 `_spawnUpdateRestartHelper()` / `_exitForUpdate()`；失败若已冻结账号则重启旧版本恢复。
- `src/public/app.js`：`UPDATE_UI`、`loadUpdateStatusIntoDrawer`、`renderUpdateUi`、`onCheckUpdateClick`、`onInstallUpdateClick`、`waitForUpdateRestart`；配置抽屉底部「检查更新」模块（`bindUpdateControls` 在 `openConfig` 中调用）。
- `src/public/style.css`：`.update-box/.update-line/.update-actions/.update-status/.update-detail/.update-install`。
- `index.js`：启动横幅读取 `package.json` 版本。

## 版本规则（检查）
- 当前版本：`readCurrentVersion(rootDir, record)` 读 `package.json.version`；若 `data/updates/last-update.json` 的 `toVersion` > `package.json.version` 且记录的 `packageVersion` 与当前一致（仅分支名标版本、包未 bump 的情况）则沿用记录的目标版本。`getCurrentVersion()`。
- 仓库默认 `preeeeen/Denpara`；可用环境变量覆盖（测试/内部）：`DENPARA_UPDATE_REPO`、`DENPARA_UPDATE_API_BASE`、`DENPARA_UPDATE_RAW_BASE`、`DENPARA_UPDATE_ARCHIVE_BASE`、`DENPARA_GITHUB_TOKEN`（只对 `apiBase` 发 Bearer）。
- `_fetchBranches()`：`GET {apiBase}/repos/{repo}/branches?per_page=100&page=N` 分页（最多 10 页）；`_fetchBranchPackage(branch, sha)` 先 raw.githubusercontent 短超时(3s×1次)取 `package.json`，失败回退 GitHub API `contents/package.json?ref=<sha>`；按 `branch@sha` 缓存成功结果（`_packageCache`）。
- 分支候选版本：`versionFromBranch(branch)` 支持 `update/denpara-1.2.2`、`release/v1.2.2`、`v1.2.2-rc.1`、`1.2.2`；`pkgVersion=normalizeVersion(pkg.version)`；取两者较高（`nameVersion` 优先当 >= pkgVersion，否则 pkgVersion）。`newer = version && compareVersions(version,current)>0` **严格大于**；候选按版本降序、`main` 优先、分支名字典序取第一个。
- SemVer：`parseSemver` 支持 `x.y.z`、`v` 前缀、`-prerelease`（忽略 `+build`）；数字标识符按数值比较，数字 < 字母，正式版 > 同号预发布；非法版本视为最小/忽略。当前 `1.2.2`：旧分支 `update/denpara-1.1.0`（1.1.0）至 `update/denpara-1.1.7`（1.1.7）、`update/denpara-1.2.0`（1.2.0）、`update/denpara-1.2.1`（1.2.1）都因不高于当前版本而忽略，本版本分支 `update/denpara-1.2.2`（1.2.2）也相同；`main` 合并前包版本仍可能较低，以实际读取为准；`1.10.0 > 1.2.2`。旧 Releases/tag/分支均保留作历史版本，但不会被 1.2.2 当作更新候选。
- `checkForUpdates()` 返回 `{ok:true,currentVersion,latestVersion|null,updateAvailable,branch,commit,packageVersion,repo,checkedAt,checkedBranches,branches[{branch,version,packageVersion,newer}]}`；错误 throw 并设置 `lastError/state='error'`（server 转 `{ok:false,error}`）。并发检查复用 `_checkPromise`；安装中拒绝检查。
- `getStatus()` 返回 `{currentVersion,repo,state,message,busy,checking,installing,error,lastCheck,lastUpdate}`；`state`: `idle|checking|downloading|extracting|copying|activating|done|error|restarting`；`markRestarting()` 设置状态。

## 安装流程（`installUpdate(opts)` / `_install(opts)`）
1. **重新检查**取最高版本；若 `!updateAvailable` 返回 `{ok:true,updated:false,upToDate:true,currentVersion,message}`，不下载不改文件。
2. `_downloadArchive(target)`：`{archiveBase}/{repo}/zip/{sha||branch}`（默认 codeload，sha 钉死检查时 commit）；fetch 重试 2 次（仅网络/5xx）；限制最大 200MB；返回 Buffer。
3. 解压到 `os.tmpdir()/denpara-update-*`：`extractZipBuffer(buf,outDir)` 纯 JS 解析 EOCD/中央目录/local header：支持 stored(0)/deflate(8)，限制 6000 文件/600MB；**拒绝**绝对路径、`..`、空/`.`段、符号链接（Unix mode 0xA000）、加密 flag、Zip64、不支持压缩法、大小不一致。`locatePackageRoot(stageDir)` 兼容 GitHub 归档单层顶级目录/根目录直接有 `package.json`。
4. `_validateExtracted(treeRoot,target)`：`package.json` 存在、`name` 为空或 `denpara`、有效版本号、`target.packageVersion` 存在时必须一致；必须有 `index.js/src/server.js/src/accounts.js/src/public/app.js`；`syntaxCheckTree` 对新版本全部 `.js`（跳过 `data/`、`node_modules`、`.git`）执行 `node --check`，不执行新版本。
5. `copySensitiveInfo(rootDir, treeRoot)` **第一次快照**（下载期间旧进程仍在运行）→ 若传入 `opts.onBeforeActivate`（PanelServer 传 `manager.stopAll()` 冻结并 flush 全部账号）→ `copySensitiveInfo` **最终一致性复制**（必须在冻结后，捕获期间新聊天/会话）。
6. `_activateProgram(treeRoot,{fromVersion,toVersion})`：在 `data/updates/backup-<from>-to-<to>-<timestamp>/` 备份旧程序顶层项，然后用新版本树替换程序项；跳过 `data/`、`node_modules`、`.git` 与敏感根文件（`isSensitiveRootName`）；新版本自带 `data/` 只在旧目录缺失同名文件时补齐；旧数据与根 `config*.json`/`.env*` 原地保留。写盘失败回滚旧程序并抛错。清理超过 3 个旧 `backup-*`。
7. `_writeRecord`：`data/updates/last-update.json` 只写 `{ok,fromVersion,toVersion,packageVersion,branch,commit,repo,installedAt,archiveBytes,archiveSha256,extractedFiles,backupDir,copied}`；**不含任何敏感值**。finally 清理临时解压目录。
8. 返回 `{ok:true,updated:true,restartRequired:true,fromVersion,toVersion,packageVersion,branch,commit,repo,installedAt,archiveSha256,copied,backupDir}`。`lastCheck=null`。
9. PanelServer 路由成功后：`this._spawnUpdateRestartHelper()`（spawn `node -e` 独立助手；等旧 PID 退出、端口释放后以原目录 `node index.js` 启动，stdio 追加 `data/real-out.log`/`real-err.log`，helper 写 `data/update-restart.log`）；`updater.markRestarting()`，返回响应带 `restarting:true`；`_exitForUpdate()` 约 900ms 后 `manager.stopAll()`+server.close+`process.exit(0)`（只生产 `updater.restart !== false`，测试会传 `updateOptions:{restart:false}`）。
10. 前端轮询 `/api/update/status` 直到 `currentVersion === toVersion`，然后 `location.reload()`；若 `restarting:false`/`restartError` 则显示手动重启提示；失败显示错误可重试。

## 敏感信息复制清单（**不可随意删减**；`copySensitiveInfo(oldRoot,newRoot)`，逐文件 SHA-256，活动 `.log` 用 best-effort 防追加导致失败）
1. 根目录文件名匹配 `isSensitiveRootName`：`config.json` / `config.*.json`（含 `config.v1.bak.json` 等）/ `.env` / `.env.*`。
2. `data/` 全量递归（账号 `session.json`、聊天记录、memory、extra、banlist、colors、album-resume、music 文件、`data/ai-presets.json`、字体、日志、watchdog-room 等）；**跳过顶层 `data/updates/`**（更新器自身工作目录）。
3. `src/personal.js`、`src/public/personal.js`（存在则复制，覆盖新版本同名上游文件）。
4. `config.json` 里 `accounts[].ai.ais[].provider` 满足 `type` 为 `custom` 且 `module` 为目录内文件（非 `env:`，位于旧根目录内，不在 data/ 已复制区）→ 复制该文件覆盖新版本同名。
5. 返回 summary：`{totalFiles,totalBytes,configFiles,dataFiles,personalFiles,customModuleFiles}`。**哪些算敏感**：所有用户配置/账号身份/会话/密钥/presets/聊天/记忆/收藏/字体/自定义模块/个性化文件。日志虽 best-effort 也复制。
- 新增任何持久化文件/目录必须同步加入第 2/3/4 条规则，并更新本卡+测试+CHANGELOG。

## 已知边界 / 测试注意
- `restart:false` 用于测试（不 spawn helper/不退出）；`opts.updater`/`opts.updateOptions` 可注入 `PanelServer`。`src/updater.js` 不依赖 `src/accounts.js`，单测可直接 require。
- 测试网络：mock `fetchImpl` 或环境变量指向本地 mock；真实 GitHub 只读检查是安全的，但不要触发真实更新/覆盖真实根目录/重启真实服务（测试全部临时副本 + 唯一端口 + 假 config/data）。
- 若新版本包 `version` 与检查结果不一致、语法错误、缺文件、ZIP 非法/路径穿越/符号链接/超限 → 抛错且旧目录不被修改（已冻结账号时 PanelServer 会尝试重启旧版本恢复运行）。
- `_spawnUpdateRestartHelper` 用 `process.execPath` + `-e` 脚本内嵌在 `server.js`；改端口/目录/启动参数要同步更新它和测试。
- 历史验证结果见 `history/CHANGELOG.md` 与工作区 HANDOFF §20；之前测试覆盖 31 项单元 + 12 组 jsdom UI + 9 步端到端重启。
