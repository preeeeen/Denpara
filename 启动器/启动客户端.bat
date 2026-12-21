@echo off
chcp 65001 >nul
title Denpara
cd /d "%~dp0.."
echo 正在启动 Denpara...
node index.js
pause
