#!/bin/bash
cd "$(dirname "$0")/.." || exit 1
ROOT="$(pwd)"

printf '停止 Denpara（守护 + 客户端）？[y/N] '
read -r ans
case "$ans" in
  y|Y) ;;
  *) exit 0 ;;
esac

if [ -f "$ROOT/data/launcher.pid" ]; then
  kill "$(cat "$ROOT/data/launcher.pid")" 2>/dev/null
  rm -f "$ROOT/data/launcher.pid"
fi

pkill -f "$ROOT/watchdog.js" 2>/dev/null
pkill -f "$ROOT/index.js" 2>/dev/null
sleep 1

if pgrep -f "$ROOT/watchdog.js" >/dev/null 2>&1 || pgrep -f "$ROOT/index.js" >/dev/null 2>&1; then
  printf '仍有进程未退出，可稍后再试一次，或在「活动监视器」中结束 node。\n'
else
  printf '已停止。\n'
fi
read -r -p "按回车键退出..."
