# 功能卡：启动器与守护（`启动器/`、`watchdog.js`、`index.js`）

## 职责边界
- `启动器/启动客户端.bat`、`启动守护.bat`：Windows 前台/守护启动；启动前探测面板是否已在运行。
- `启动器/启动客户端-后台.vbs`：Windows 无窗口后台启动器，隐藏运行并阻塞等待 `node watchdog.js`；被停止脚本结束后退出。单实例（WMI 统计命令行含本脚本名的 `wscript.exe`/`cscript.exe`）。
- `启动器/停止客户端-后台.vbs`：确认后写 `data/.launcher-stop`，终止命令行含 `watchdog.js`/`index.js` 的 `node.exe` 与后台启动器 `启动客户端-后台.vbs`，等待目标进程退出（最多约 10 秒）后清理停止标记。
- `启动器/*-macOS.command`：macOS 对应脚本（直接 `exec node index.js/watchdog.js`，后台用 `data/launcher.pid`）。
- `watchdog.js`：单实例（锁 `127.0.0.1:5160`）；每 10s 检查客户端/面板；客户端退出后 15s 拉起，连续 2 次检测不到面板才重启；重启时尝试自动回房（`data/watchdog-room.json`），日志写 `data/watchdog.log` 与 `data/real-out.log`/`real-err.log`（归档到 `data/logs/`）。
- `index.js`：读取 `config.client.panelPort/panelHost`（默认 `127.0.0.1:5151`）启动 `PanelServer`，失败只打印警告不退出账号进程。

## 健康探测不变量（2026-12-24 修复）
- **判活必须用 `GET /api/accounts`**（始终返回 200 `{ok:true,accounts:[...]}`），不能用 `GET /api/state`：无账号或指定账号不存在时 `/api/state` 返回 404，会被误判为面板未运行，导致启动器重复拉起客户端 / watchdog 每 20s 重启一个客户端，最终端口冲突、页面打不开。
- `watchdog.js` 同时使用 `STATE_API=/api/state`（读状态）与 `HEALTH_API=/api/accounts`（`panelAlive()`）；`getState()` 为 null 时先探 `panelAlive()`，存活则清零失败计数且不重启。
- `启动客户端.bat`、`启动守护.bat`、VBS `PanelAlive`（`stateUrl`）统一探测 `http://127.0.0.1:5151/api/accounts`（状态 200 视为已运行）。面板已在运行时后台启动器提示后直接退出，不再留下重复的常驻启动器循环。

## 停止/重启坑点
- 后台启动器在没有面板时同步等待 `watchdog.js` 退出；停止脚本必须同时结束后台启动器本身，避免旧的隐藏启动器在停止标记被新启动清掉后再次拉起守护/客户端。
- 停止脚本终止进程后轮询确认目标进程已消失再删除 `data/.launcher-stop`，不再固定 sleep 25 秒；启动脚本自身启动时会先删除遗留停止标记。
- 自动选内网地址：`listPrivateAddresses()` 按 `interfacePriority(name)` 排序——真实 Wi-Fi/WLAN/以太网优先，`vEthernet`/Hyper-V/WSL/Docker/VMware/VirtualBox/VPN/Tailscale 等虚拟或 VPN 网卡靠后；`_resolveHost()` 默认取首个地址，避免绑定到手机无法访问的虚拟网卡。
- 启动延迟：客户端首次缺失时 watchdog 立即拉起客户端（不再先等 15s + 两次探测），只有客户端退出后才等 15s 再重启；`panelAlive()` 探测 `/api/accounts` 防止无账号 404 误判。
- 测试启动器/守护时不要真的停止或重启正在运行的客户端；只做 VBS 编译检查（临时副本加 `WScript.Quit 0` 后 `cscript //nologo`）与 `node --check watchdog.js`。
