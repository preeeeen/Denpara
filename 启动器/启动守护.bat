@echo off
chcp 65001 >nul
cd /d "%~dp0.."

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
