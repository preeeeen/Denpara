#!/bin/bash
cd "$(dirname "$0")/.." || exit 1
ROOT="$(pwd)"
mkdir -p "$ROOT/data"

if [ -f "$ROOT/data/launcher.pid" ] && kill -0 "$(cat "$ROOT/data/launcher.pid")" 2>/dev/null; then
  printf 'Denpara 后台守护已在运行（PID %s）。\n' "$(cat "$ROOT/data/launcher.pid")"
  read -r -p "按回车键退出..."
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then
  printf '\n未找到 Node.js。请先安装 Node.js 22 或更高版本：\nhttps://nodejs.org/zh-cn/download\n\n'
  read -r -p "按回车键退出..."
  exit 1
fi

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null)"
if [ "${NODE_MAJOR:-0}" -lt 22 ] 2>/dev/null; then
  printf '\n当前 Node.js 版本过低：%s，需要 22 或更高。\n\n' "$(node -v)"
  read -r -p "按回车键退出..."
  exit 1
fi

nohup node "$ROOT/watchdog.js" >> "$ROOT/data/launcher.log" 2>&1 &
echo $! > "$ROOT/data/launcher.pid"

printf '已后台启动（PID %s）。\n面板：http://127.0.0.1:5151\n日志：data/launcher.log\n' "$(cat "$ROOT/data/launcher.pid")"
sleep 1
