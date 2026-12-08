@echo off
cd /d %~dp0
tasklist | find /i "electron.exe" >nul 2>&1 && goto open
powershell -NoProfile -Command "Start-Process cmd -WindowStyle Hidden -ArgumentList '/c npm run server:dev > server.log 2>&1'"
timeout /t 6 /nobreak >nul
powershell -NoProfile -Command "Start-Process cmd -WindowStyle Hidden -ArgumentList '/c npm run client > client.log 2>&1'"
timeout /t 8 /nobreak >nul
:open
set ELECTRON_DEV_URL=http://127.0.0.1:5173
start "" "node_modules\.bin\electron.cmd" electron/main.js
exit
