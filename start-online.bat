@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules (
  echo Installing...
  call npm install
)
where cloudflared >nul 2>nul
if errorlevel 1 (
  echo.
  echo cloudflared is not installed. Run this once, then open this file again:
  echo     winget install --id Cloudflare.cloudflared
  echo.
  pause
  exit /b
)
start "Street Brawl Server" cmd /k node server.js
timeout /t 2 >nul
start "" http://localhost:3000
echo.
echo ==========================================================
echo   Wait a few seconds. Copy the link that ends with
echo   trycloudflare.com below and send it to your friend.
echo ==========================================================
echo.
cloudflared tunnel --url http://localhost:3000
pause
