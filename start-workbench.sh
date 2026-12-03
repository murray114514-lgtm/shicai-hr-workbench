#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "未检测到 Node.js。请先安装 Node.js 18 或更高版本：https://nodejs.org/"
  exit 1
fi

echo "正在启动拾才 · 私人招聘工作台..."
echo "数据只保存在本机。按 Ctrl+C 停止。"
node server.js
