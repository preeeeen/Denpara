# 功能卡：房主房间名 / 简介预设

## 定位与权限
- 房主在房间侧边栏点击「📋 房间预设」打开独立的加宽弹窗，管理「房间名 + 简介」预设；非房主不显示入口，直接调用前端 `openRoomPresetsModal()` 也只提示无权限。
- 预设是**全局**资料（所有账号共用，按预设名称唯一），存 `data/room-presets.json`，不属于 `config.json`、AI 预设或 Bot 预设，也不进入 `_applySave`。不保存人数/DJ/敲门/音乐/账号信息。
- 写入（保存/覆盖/应用/删除）只允许**当前在房间且是房主**的账号；后端 `_isRoomHost(rt)` 校验 `rt.client.room.host.id === rt.client.profile.id`，并拒绝 `offline`/`full`。`GET` 只要求账号存在，用于列表展示，不修改任何东西。真正修改房间前由 `rt.roomActions.updateRoom`（见 [`room-actions.md`](room-actions.md)）统一校验，最终仍由 `DrrrClient.updateRoom` 做一次权威房主预检。

## 数据格式与校验
- `data/room-presets.json`：`[{id,name,roomName,description,createdAt,updatedAt}]`，新预设排在前面。
- `_normalizeRoomPresetInput(src)`（`src/server.js`）：`name` trim 非空、≤60 字符；`roomName` trim 非空、≤20 字符；`description` trim、CRLF/CR 统一为 LF、可空串、≤1000 字符。类型错误/超限 throw `statusCode=400` 的中文错误，不写文件。长度用 JS 字符数，与现有房主行内编辑校验一致。
- `_loadRoomPresets()`：用 `_normalizeRoomPresetRecord` 过滤损坏记录（缺 id/空名/超限/非对象），按 id 去重；坏文件不阻止其他有效预设加载。
- `_saveRoomPresets(list)` 写失败抛错；保存/删除均写完整规范化列表。

## HTTP API（`/api/room/presets`）
- `GET /api/room/presets?account=<id>` → `{ok:true,presets:[{id,name,roomName,description,createdAt,updatedAt}]}`；账号不存在 404。
- `POST /api/room/presets`，body 带 `accountId`：
  - `action:'save'` + `name,roomName,description`：按 trim 后的预设名称查找；同名更新 `roomName/description/updatedAt`（保留 `id/createdAt` 与列表位置，`created:false`），新名生成 `room-preset-<base36 time>-<rand>` 并插到最前（`created:true`）；**不会修改当前房间**。返回 `{ok:true,created,preset,presets}`。
  - `action:'apply'` + `id`：找不到 404；校验记录后调用 `rt.roomActions.updateRoom({name: preset.roomName, description: preset.description}, {source:'ui'})`，返回 `{ok:true,applied:true,changed,replies,patch,preset}`。`updateRoom` 沿用原有 520 退避/回读确认；空简介传 `''` 可清空。两项依次提交，若第一项成功第二项失败，执行层返回错误、已生效字段的 patch 已推送，**不会回滚或伪报成功**；执行层 `NOT_HOST` 时接口仍返回 403「只有当前房间的房主才能管理房间预设」，其余错误 400。
  - `action:'delete'` + `id`：找不到 404；只删预设，不碰当前房间；返回 `{ok:true,deleted:true,presets}`。
  - 未知 action 400；非房主/离线 400/403，均不改预设、不调用 `updateRoom`。
- 辅助方法：`_roomPresetsFile`、`_isRoomHost`、`_normalizeRoomPresetInput`、`_normalizeRoomPresetRecord`、`_loadRoomPresets`、`_saveRoomPresets`、`_roomPresetSummary`。

## 前端（`src/public/app.js` + `style.css`）
- 侧栏：`renderRoomInfo(st)` 仅在 `isHost` 时渲染 `button#btnRoomPresets.room-preset-open`（📋 房间预设）；`init` 的 `#roomInfo` click 委托拦截它并调用 `openRoomPresetsModal()`，不影响复制 ID 和双击行内编辑。
- 弹窗：`openFormModal('📋 房间预设', html, {wide:true,roomPreset:true})` 在 `.modal` 上加 `room-preset-modal wide`（桌面宽 840px，为原 580px 的加宽版；`≤760px` 自动单列）；`closeModal`/`openTextModal`/普通 `openFormModal` 会清掉这两个类。样式全部用主题变量，皮肤跟随现有面板。
- 静态内容：`buildRoomPresetModalHtml()` 顶部 `#rp-current` 显示当前房主/账号/房名/简介，随后 `#rp-status`、双栏 `.rp-cols`：左栏添加/保存（`#rp-preset-name` maxlength 60、`#rp-room-name` maxlength 20、`#rp-room-desc` maxlength 1000、`#rp-count` 实时字数、`#rp-fill-current` 读取当前房间、`#rp-save` 保存为预设），右栏 `#rp-list` 已保存列表。
- 列表：`renderRoomPresetList(ui)` 使用 `esc` 输出所有用户文本；每项显示预设名、房名、简介预览（最多 3 行，移动端 4 行）、更新时间，及「应用 / 编辑 / 删除」。与当前 `S.state.room` 的房名与简介完全一致的预设标记「当前使用中」，应用按钮禁用为「已应用」。列表加载中/为空/失败（可重试）都有占位；删除/编辑/保存中所有操作禁用。
- 状态：模块级 `roomPresetUi`（`{accountId,roomKey,presets,busy,busyAction,busyId,confirmBusy,listLoading,listError,matchSig}`）与 `roomPresetLoadSeq`。`onState(st)` 调用 `syncRoomPresetUi(st)`：同一账号/房间且仍是房主时刷新当前摘要；仅当当前房名/简介签名 `matchSig` 变化时才重绘列表并更新「当前使用中」标记（避免轮询重建 DOM 打断键盘焦点），**不覆盖正在编辑的草稿**；失去房主/换房/账号切换/离线/全静默时自动关闭弹窗并提示。`resetViewState()` 也会关闭它；`S.modalCleanup` 负责使旧请求失效。
- 操作与防抖：`readRoomPresetForm()` 前端校验并 trim；列表加载中保存按钮禁用（Enter 保存同样早退），成功保存/删除后推进 `roomPresetLoadSeq` 防旧 GET 覆盖；同名保存先 `uiConfirm` 确认覆盖；`roomPresetConfirm()` 用 `confirmBusy` 防重复确认；应用前确认框只列出实际变化的字段（简介显示字数与预览，不塞整段长文）；请求期间表单输入与整窗操作按钮禁用并显示等待文案，成功后乐观写回 `S.state.room`、重绘顶栏/侧栏/房主选项并刷新列表，保存成功后把 trim 后的值回填表单、应用成功后把应用值回填编辑表单；失败时显示错误并立即 `refreshState()` 对账（覆盖第一项已生效、第二项失败的半成功状态）。成功应用后沿用 `1500ms/5000ms` 的 `refreshState` 兜底。
- 快捷键/交互：预设名或房名输入框 Enter 保存，简介 Ctrl/Meta+Enter 保存，Esc/点遮罩关闭；关闭弹窗不取消已发出的请求，旧响应用 `roomPresetUi === ui` 丢弃 UI 写入，仍会更新当前账号房间状态并 toast。

## 与其他功能边界
- 不改 `src/drrr.js updateRoom`、`accounts.js` 房间元数据同步、AI/Bot 预设、`config.json` 字段、SSE 事件或构建方式；本功能只经 `RoomActions` 调用共享执行层（见 [`room-actions.md`](room-actions.md)），无新增 npm 依赖/脚本文件。
- `data/room-presets.json` 属于 `data/` 全量保留范围，更新器复制规则无需新增条目；无敏感凭据（内容仅为用户保存的房名/简介，仍按本地数据对待）。

## 验证
- 后端：临时 `PanelServer` + 假 manager/runtime（临时 `dataDir`、随机端口）HTTP 测试 **99 项通过**：GET/404、非法输入全拒绝且不建文件、trim/换行规范化、新增顺序与同名原位更新、权限（非房主/离线/全静默/无房间）、apply 传参/清空简介/错误透传、delete 与文件落盘、损坏/重复记录过滤、清空列表。
- 前端：临时安装 jsdom（不写入项目），加载真实 `index.html` + `app.js` + `style.css`、真实 `/api/room/presets` 路由与假 `updateRoom`，**88 项通过**：房主限定入口、弹窗结构与预填、前端校验、新增/同名确认覆盖/编辑/读取当前/应用确认与成功、当前标记、SSE 刷新保留草稿、部分失败对账、普通失败、重试、删除、失房主自动关闭、Esc/Enter、磁盘持久化、无未捕获页面错误；同时断言 CSS 含 840px 宽弹窗与 760px 单列规则。
- 未使用真实账号/房间/配置，未操作真实服务。**未重启运行中客户端**；用户需自行重启客户端并 `Ctrl+F5`，再用真实房主账号目视验收各主题/手机宽度下的排版与实际 DRRR 应用速度。
