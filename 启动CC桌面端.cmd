@echo off
chcp 65001 >nul
cd /d %~dp0
echo [CC桌面端] 启动后端+前端，稍候自动开浏览器...
start /b cmd /c "npm run server:dev > server.log 2>&1"
timeout /t 6 /nobreak >nul
start /b cmd /c "npm run client > client.log 2>&1"
timeout /t 8 /nobreak >nul
start "" "http://127.0.0.1:5173"
echo 已打开 http://127.0.0.1:5173 （关掉本窗口不影响运行）
pause
