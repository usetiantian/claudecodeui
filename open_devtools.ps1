# 打开微信开发者工具并载入果子乐园项目。
# 背景（2026-12-10）：IDE 后端还活着（47632 在监听）但窗口没了 ——
# 僵尸 Electron 占着单实例锁，新实例起来就 app.quit()，一个窗口都不出来。
# 所以先清干净（按路径 + 按端口持有者），再以**正常窗口样式**拉起。
# 窗口样式必须用 1：样式 0 拉起 Electron 会让 BrowserWindow 永远不 paint。
$ErrorActionPreference = "SilentlyContinue"
$exe = "C:\Program Files (x86)\Tencent\微信web开发者工具\微信开发者工具.exe"
$proj = "C:\Users\87999\claude-workspace\game\wx"
$log = "D:\node\claudecodeui\devtools_open.log"
function L($m) { Add-Content -Path $log -Value ((Get-Date).ToString("s") + "  " + $m) }

L "=== open devtools start ==="

Get-Process | Where-Object { $_.Path -like "*开发者工具*" } | ForEach-Object {
  try { Stop-Process -Id $_.Id -Force; L ("killed pid " + $_.Id) } catch { }
}
foreach ($port in 47632, 3799) {
  $conn = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  foreach ($c in $conn) {
    try { Stop-Process -Id $c.OwningProcess -Force; L ("killed port $port owner " + $c.OwningProcess) } catch { }
  }
}
Start-Sleep -Seconds 3
L "zombie cleaned"

$cmd = '"' + $exe + '" --remote-debugging-port=9333 "' + $proj + '"'
$ws = New-Object -ComObject WScript.Shell
$ws.Run($cmd, 1, $false)
L "launched: $cmd"
L "=== open devtools end ==="
