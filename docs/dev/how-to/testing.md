# 安全验证 / 测试指南

Denpara 目前**没有随仓库提交的自动化测试套件**，也没有 npm 运行时依赖。改完后至少做下面的验证。

## 1. 最小检查

```powershell
node --check src/ai.js
node --check src/accounts.js
node --check src/server.js
node --check src/public/app.js
```

所有改动过的 JS 文件都跑。`app.js` 没有模块语法，`node --check` 也能查语法错误。

## 2. 后端最小测试（推荐 `node:test`，零依赖）

可以直接 require 模块并用假数据调用纯函数/方法：

- 纯函数：`talk.normalizeTalk`、`config.normalizeAccountConfig`、`updater.compareVersions`、`updater.copySensitiveInfo`、`accounts` 的 `_roomMetaPatchFromTalk` 等。
- `DrrrClient.updateRoom` 这类方法：stub 掉 `ensureSession`、`roomJSON`、`_fetch`、`_text`，不用连 drrr.com。
- `AccountManager` 测试：`new AccountManager({ rootDir: 临时目录 })` + 写入**假** `config.json` + `load()` + `initRuntimes()`；不要调用真实 `startAll()` 连接网络。`panel` 可用 `{broadcast(id,event,data){}, broadcastAll(){}}` 桩捕获 pushState。

可用 Node 内置：

```js
const test = require('node:test');
const assert = require('node:assert/strict');
test('...', () => { ... });
```

运行 `node --test <临时测试文件>`；测试文件放临时目录，不要提交真实数据。

## 3. 全链路临时副本测试

验证 HTTP/SSE/自动重启/前端时：

1. 复制 `index.js`、`src/`、`package.json`、启动器等源码到 `%TEMP%` 下的新目录（**不要复制**真实 `data/` 或 `config.json`）。
2. 写一份假 `config.json`：`panelPort` 用唯一临时端口（如 55321），账号用假账号且 `mode: "offline"` 或 `accounts: []`，避免连接 DRRR。
3. 在该临时目录运行 `node index.js`，通过 `http://127.0.0.1:<唯一端口>` 测 `/api/*`；测完结束临时进程并删除目录。
4. 不要占用/干扰默认 `5151` 或正在运行的真实客户端。

## 4. 前端 / UI 测试

- 项目无前端构建、无内置 jsdom。可在**临时测试目录**安装 jsdom（不写入项目 `package.json`/`node_modules`），加载真实 `src/public/index.html` + `app.js` 并模拟 `window.fetch`；或使用本机无头浏览器连接临时副本。
- jsdom 里 `window.eval` 加载 `app.js` 时可先去掉末尾自动 `init()`，只调用需要的函数（如 `buildConfigHtml`、`bindUpdateControls`、`saveHostSettings`）。
- 验证：点击后 DOM 文案/显示状态、fetch 请求体、无 `window.error`/`console.error`。不要依赖真实账号或房间。

## 5. 在线/真实网络测试

- 普通改动不需要连 drrr.com。只有协议/事件字段不确定时才做一次性临时游客探针（随机游客名、临时测试房间、无 Tripcode、在临时目录），测完离房；**不要用真实账号/会话/正在运行的服务**。
- 真实 DRRR 可能出现 HTTP 520/限流/网络超时，不要把一次失败当成代码 bug；也不要把真实聊天/账号信息复制到日志或文档。

## 6. 更新模块专项

- 用临时目录 + 模拟 fetch（GitHub 分支/`package.json`/归档 ZIP）测：只选严格更高版本、忽略同版本/低版本/坏数据；安装后敏感文件逐字节一致、personal/custom 模块保留、新默认 data 只补缺失、备份与更新记录无敏感值、失败回滚/清理。
- 自动重启测试用唯一端口；确认旧 PID 退出、新版本同端口启动、再次检查版本正确。测后停掉测试进程（只停自己启动的 PID）。

## 7. 结束检查

- 不留临时目录/端口/进程，不修改真实 `config.json`、`data/`、`session.json`。
- 改过的文档/符号索引/CHANGELOG（当前节）已更新；跑 `node docs/dev/tools/check-docs.js` 与 `node docs/dev/tools/refresh-symbol-map.js --root . --check`。
- 工作区镜像有变动时用 `node docs/dev/tools/sync-docs.js --to <工作区文档目录>` 同步（`--check` 验证一致）。
