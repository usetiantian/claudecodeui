#!/bin/bash
# 重启 CC 桌面端：先杀后端/前端/Electron，再用 launch-cc.vbs 拉起。
# 后台执行，会话被切断也不影响重启完成。
cd /d/node/claudecodeui || exit 1

# 杀占用 3001/5173 的进程 + 所有 electron
for port in 3001 5173; do
  pids=$(netstat -ano | grep "LISTENING" | grep ":$port " | awk '{print $5}' | sort -u)
  for pid in $pids; do
    taskkill //PID $pid //F >/dev/null 2>&1 && echo "killed pid $pid (port $port)"
  done
done
taskkill //IM electron.exe //F >/dev/null 2>&1 && echo "killed electron"

sleep 2
echo "=== relaunching ==="
# 用 wscript 起 vbs（隐藏窗口，无黑窗）
wscript.exe "D:\\node\\claudecodeui\\launch-cc.vbs"
echo "launcher invoked"
