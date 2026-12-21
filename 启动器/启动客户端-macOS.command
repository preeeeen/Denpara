#!/bin/bash
cd "$(dirname "$0")/.." || exit 1
ROOT="$(pwd)"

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

printf '正在启动 Denpara...\n'
exec node "$ROOT/index.js"
