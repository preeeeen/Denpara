# 功能卡：房主房间名 / 简介 / 名称违禁词预设

## 定位与权限
- 房主在房间侧边栏点击「📋 房间预设」打开独立的加宽弹窗，管理「房间名 + 简介 + 名称违禁词」预设；非房主不显示入口，直接调用前端 `openRoomPresetsModal()` 也只提示无权限。
- 预设是**全局**资料（所有账号共用，按预设名称唯一），存 `data/room-presets.json`，不属于 `config.json`、AI 预设或 Bot 预设，也不进入 `_applySave`。不保存人数/DJ/敲门/音乐/账号信息。
- 写入（保存/覆盖/应用/删除）只允许**当前在房间且是房主**的账号；后端 `_isRoomHost(rt)` 校验 `rt.client.room.host.id === rt.client.profile.id`，并拒绝 `offline`/`full`。`GET` 只要求账号存在，用于列表展示，不修改任何东西。真正修改房间前由 `rt.roomActions.updateRoom`（见 [`room-actions.md`](room-actions.md)）统一校验，最终仍由 `DrrrClient.updateRoom` 做一次权威房主预检。
- 名称违禁词是 DRRR 原生房间设置 `forbidden_keyword`：名字包含该词的人不能进房或敲门，已在房内的成员不受影响；留空关闭。官方只对房主/管理员返回该字段，长度只允许 `2–20` 个字符或空串。

## 数据格式与校验
- `data/room-presets.json`：`[{id,name,roomName,description,forbiddenKeyword,createdAt,updatedAt}]`，新预设排在前面；旧记录缺少 `forbiddenKeyword` 时读取为 `''`（关闭），保存/覆盖时补齐字段。
- `_normalizeRoomPresetInput(src)`（`src/server.js`）：`name` trim 非空、≤60 字符；`roomName` trim 非空、≤20 字符；`description` trim、CRLF/CR 统一为 LF、可空串、≤1000 字符；`forbiddenKeyword` 可省略（旧调用兼容为 `''`），必须是字符串，trim 后为空或 2–20 字符。类型错误/超限 throw `statusCode=400` 的中文错误，不写文件。长度用 JS 字符数，与现有房主设置校验一致。
- `_loadRoomPresets()`：用 `_normalizeRoomPresetRecord` 过滤损坏记录（缺 id/空名/超限/非对象），按 id 去重；坏文件不阻止其他有效预设加载。
- `_saveRoomPresets(list)` 写失败抛错；保存/删除均写完整规范化列表。

## HTTP API（`/api/room/presets`）
- `GET /api/room/presets?account=<id>` → `{ok:true,presets:[{id,name,roomName,description,forbiddenKeyword,createdAt,updatedAt}]}`；账号不存在 404。
- `POST /api/room/presets`，body 带 `accountId`：
  - `action:'save'` + `name,roomName,description,forbiddenKeyword?`：按 trim 后的预设名称查找；同名更新 `roomName/description/forbiddenKeyword/updatedAt`（保留 `id/createdAt` 与列表位置，`created:false`），新名生成 `room-preset-<base36 time>-<rand>` 并插到最前（`created:true`）；**不会修改当前房间**。返回 `{ok:true,created,preset,presets}`。
  - `action:'apply'` + `id`：找不到 404；校验记录后构造 `patch = {name, description}`；若当前账号已加载 `client.roomForbiddenKeywordLoaded` 且 `client.roomForbiddenKeyword` 与预设一致则跳过违禁词，否则把 `forbiddenKeyword` 一并交给 `rt.roomActions.updateRoom(patch, {source:'ui'})`，返回 `{ok:true,applied:true,changed,replies,patch,preset}`。`updateRoom` 沿用原有 520 退避/回读确认；空简介可清空；空违禁词可关闭。多项依次提交，若前项成功后项失败，执行层返回错误、已生效字段的 patch 已推送，**不会回滚或伪报成功**；执行层 `NOT_HOST` 时接口仍返回 403「只有当前房间的房主才能管理房间预设」，其余错误 400。
  - `action:'delete'` + `id`：找不到 404；只删预设，不碰当前房间；返回 `{ok:true,deleted:true,presets}`。
  - 未知 action 400；非房主/离线 400/403，均不改预设、不调用 `updateRoom`。
- 辅助方法：`_roomPresetsFile`、`_isRoomHost`、`_normalizeRoomPresetInput`、`_normalizeRoomPresetRecord`、`_loadRoomPresets`、`_saveRoomPresets`、`_roomPresetSummary`。

## 前端（`src/public/app.js` + `style.css`）
- 侧栏：`renderRoomInfo(st)` 仅在 `isHost` 时渲染 `button#btnRoomPresets.room-preset-open`（📋 房间预设）；`init` 的 `#roomInfo` click 委托拦截它并调用 `openRoomPresetsModal()`，不影响复制 ID 和双击行内编辑。
- 弹窗：`openFormModal('📋 房间预设', html, {wide:true,roomPreset:true})` 在 `.modal` 上加 `room-preset-modal wide`（桌面宽 840px，为原 580px 的加宽版；`≤760px` 自动单列）；`closeModal`/`openTextModal`/普通 `openFormModal` 会清掉这两个类。样式全部用主题变量，皮肤跟随现有面板。
- 静态内容：`buildRoomPresetModalHtml()` 顶部 `#rp-current` 显示当前房主/账号/房名/简介/名称违禁词（未读取时显示“读取中…”），随后 `#rp-status`、双栏 `.rp-cols`：左栏添加/保存（`#rp-preset-name` maxlength 60、`#rp-room-name` maxlength 20、`#rp-room-desc` maxlength 1000、`#rp-forbidden-keyword` maxlength 20、`#rp-forbidden-hint`、`#rp-count` 实时字数、`#rp-fill-current` 读取当前房间、`#rp-save` 保存为预设），右栏 `#rp-list` 已保存列表。
- 列表：`renderRoomPresetList(ui)` 使用 `esc` 输出所有用户文本；每项显示预设名、房名、简介预览（最多 3 行，移动端 4 行）、名称违禁词（空显示“（关闭）”）、更新时间，及「应用 / 编辑 / 删除」。仅当当前房名、简介、**已加载的违禁词**三者都与预设一致时才标记「当前使用中」并禁用应用按钮；未读取到当前违禁词时不会误标。列表加载中/为空/失败（可重试）都有占位；删除/编辑/保存中所有操作禁用。
- 状态：模块级 `roomPresetUi`（`{accountId,roomKey,presets,busy,busyAction,busyId,confirmBusy,listLoading,listError,matchSig,forbiddenDirty,forbiddenLoading,forbiddenError}`）与 `roomPresetLoadSeq`。打开弹窗时同时 `loadRoomPresets(ui)` 和 `refreshRoomPresetForbidden(ui)`；后者调用 `POST /api/room {action:'refreshForbiddenKeyword'}` 同步官方最新值，读取成功写回 `S.state.room.forbiddenKeyword/forbiddenKeywordLoaded`，未编辑（`!ui.forbiddenDirty`）时回填输入框；失败在 `#rp-forbidden-hint` 显示但不阻止手动填写/保存预设。`onState(st)` 调用 `syncRoomPresetUi(st)`：同一账号/房间且仍是房主时刷新当前摘要；仅当房名/简介/违禁词加载状态与值的签名 `matchSig` 变化时才重绘列表并更新「当前使用中」标记（避免重复 state 推送重建 DOM 打断键盘焦点），**不覆盖正在编辑的草稿**；失去房主/换房/账号切换/离线/全静默时自动关闭弹窗并提示。`resetViewState()` 也会关闭它；`S.modalCleanup` 负责使旧请求失效。
- 操作与防抖：`readRoomPresetForm()` 前端校验并 trim（违禁词空或 2–20 字符）；列表加载中保存按钮禁用（Enter 保存同样早退），成功保存/删除后推进 `roomPresetLoadSeq` 防旧 GET 覆盖；同名保存先 `uiConfirm` 确认覆盖；`roomPresetConfirm()` 用 `confirmBusy` 防重复确认；应用前确认框只列出实际变化的字段（简介显示字数与预览，违禁词显示关闭/旧值→新值，不塞整段长文）；请求期间表单输入与整窗操作按钮禁用并显示等待文案，成功后乐观写回 `S.state.room`、重绘顶栏/侧栏/房主选项并刷新列表，保存成功后把 trim 后的值回填表单、应用成功后把应用值回填编辑表单；失败时显示错误并立即 `refreshState()` 对账（覆盖前项已生效、后项失败的半成功状态）。成功应用后沿用 `1500ms/5000ms` 的 `refreshState` 兜底。
- 快捷键/交互：预设名、房名或违禁词输入框 Enter 保存，简介 Ctrl/Meta+Enter 保存，Esc/点遮罩关闭；关闭弹窗不取消已发出的请求，旧响应用 `roomPresetUi === ui` 丢弃 UI 写入，仍会更新当前账号房间状态并 toast。

## 与其他功能边界
- 使用已扩展的 `DrrrClient.updateRoom` / `RoomActions.updateRoom`（新增 `forbiddenKeyword`）与 `AccountRuntime.refreshRoomForbiddenKeyword()`（见 [`room-metadata-sync.md`](room-metadata-sync.md)）；不改 AI/Bot 预设、`config.json` 字段、SSE 事件或构建方式，无新增 npm 依赖/脚本文件。
- `data/room-presets.json` 属于 `data/` 全量保留范围，更新器复制规则无需新增条目；无敏感凭据（内容仅为用户保存的房名/简介/名称违禁词，仍按本地数据对待）。

## 验证
- 后端（2026-12-29 扩展）：仓库外临时 `node:test` **10 项通过**：`DrrrClient.updateRoom` 写入/trim/清空/官方中文成功回执/英文未修改回执/非法长度与官方拒绝/5xx 房间状态回读；`RoomActions` 校验与权限；`AccountRuntime.refreshRoomForbiddenKeyword` 成功/非房主/离线/无房/读取失败/字段缺失/竞态 `STALE`；`snapshot().room` 只向房主暴露字段；`PanelServer` 预设输入旧记录兼容、保存、应用时相同/不同违禁词、磁盘落盘及 `/api/room` refresh 路由。
- 前端（2026-12-29 扩展）：临时 jsdom 加载真实 `index.html` + `app.js` + `style.css`，**4 组通过**：按钮位于房间预设下方且不再渲染房主提示、仅房主可见；展开面板按需读取/草稿不被 state 覆盖/1 字拦截/保存/清空/收起重开；预设弹窗读取当前违禁词、草稿保护、列表显示关闭/关键词、保存请求含 `forbiddenKeyword`、确认文案含违禁词变化、应用后当前标记与表单同步、读取当前房间填入违禁词、编辑旧预设默认空；CSS 独立行与面板样式。
- 实网协议（2026-12-29，临时游客 + 临时隐藏房，未使用真实账号/配置/数据）：房主读取 `/json.php` 含空串 `forbidden_keyword`；POST `forbidden_keyword=120字` 返回“违禁词长度必须为 2 到 20 个字符。”；写入 8 字返回“用户名违禁词已修改。”且回读一致；写空返回“用户名违禁词现已关闭。”且回读为空；测试后离房。未重启运行中客户端；需用户自行重启并 `Ctrl+F5` 后用真实房主账号目视验收各主题/手机宽度下的排版与实际应用速度。