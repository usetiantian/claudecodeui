# Install the new CC desktop build and relaunch it.
# Detached via WMI (parent = WmiPrvSE), so it survives the Claude Code
# session that spawns it - the session lives inside the app being replaced.
#
# Steps: wait (so the final chat message reaches the screen) -> kill the running
# app (it owns the 3001 server and locks the install directory) -> run the
# NSIS installer silently -> relaunch the installed app.
$ErrorActionPreference = "SilentlyContinue"
$log = "D:\node\claudecodeui\install_relaunch.log"
function L($m) {
  Add-Content -Path $log -Value ((Get-Date).ToString("s") + "  " + $m)
}

L "=== install+relaunch start ==="

# Give the final message time to render before the window disappears.
Start-Sleep -Seconds 20

L "killing running app"
Get-Process | Where-Object { $_.Path -like "*cc-desktop*" } | ForEach-Object {
  try { Stop-Process -Id $_.Id -Force; L ("killed pid " + $_.Id) } catch { L ("kill failed " + $_.Id) }
}
Start-Sleep -Seconds 4

$inst = "D:\node\claudecodeui\release\desktop\CC" + [char]0x684C + [char]0x9762 + [char]0x7AEF + "-1.0.0-win-x64.exe"
L ("installer exists = " + (Test-Path $inst))
$p = Start-Process -FilePath $inst -ArgumentList "/S" -PassThru
$p.WaitForExit(240000) | Out-Null
L ("installer exit = " + $p.ExitCode)
Start-Sleep -Seconds 6

$app = Join-Path $env:LOCALAPPDATA "Programs\cc-desktop\CC" + [char]0x684C + [char]0x9762 + [char]0x7AEF + ".exe"
L ("app exists = " + (Test-Path $app))
Start-Process -FilePath $app -WindowStyle Normal
L "app launched"
L "=== install+relaunch end ==="
