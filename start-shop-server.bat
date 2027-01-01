@echo off
setlocal
cd /d "%~dp0backend"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 or newer is required: https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing packages, internet is needed once...
  call npm ci --omit=dev
  if errorlevel 1 (
    echo Installation failed.
    pause
    exit /b 1
  )
)
start "" /min cmd /c "timeout /t 4 >nul & start http://localhost:3010/shop"
node lan-server.js
pause
