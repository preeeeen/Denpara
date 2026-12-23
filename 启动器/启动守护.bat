@echo off
chcp 65001 >nul
cd /d "%~dp0.."

rem 面板已在运行就不再启动第二份守护 / 客户端
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:5151/api/accounts' -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if not errorlevel 1 (
  echo.
  echo Denpara 已经在运行：http://127.0.0.1:5151
  echo 不需要重复启动；要重启请先用「停止客户端-后台.vbs」停止。
  echo.
  timeout /t 8 >nul
  exit /b 0
)

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js not found. Please install Node.js 22+ first.
  echo.
  pause
  exit /b 1
)

title Denpara Watchdog
node watchdog.js

echo.
echo Watchdog stopped.
pause
