# Stop the dev servers that hold locks on the project directory.
# Electron-builder renames dist-server, and a live vite watcher keeps a
# directory handle on the project root -> EPERM that retries never clear.
# PIDs are resolved at runtime (never hardcoded) and double-checked by
# command line so nothing unrelated gets killed.
$target = 'claudecodeui'
$patterns = @('vite', 'electron')

function Stop-Matching {
  param([string]$Name, [string]$MustContain)

  $procs = Get-CimInstance Win32_Process | Where-Object {
    $_.Name -eq $Name -and $_.CommandLine -and
    $_.CommandLine -like "*$MustContain*" -and
    $_.CommandLine -notlike '*_stop_dev_servers*'
  }

  foreach ($p in $procs) {
    Write-Output ("stopping " + $p.Name + " pid=" + $p.ProcessId)
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
  }
}

Stop-Matching -Name 'node.exe' -MustContain $target
Stop-Matching -Name 'electron.exe' -MustContain $target

Start-Sleep -Seconds 3

$listening = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
  Where-Object { $_.LocalPort -in 3001, 5173 } |
  Select-Object LocalPort, OwningProcess

if ($listening) {
  Write-Output "STILL LISTENING:"
  $listening | Format-Table -AutoSize | Out-String | Write-Output
} else {
  Write-Output "ports 3001/5173 free"
}
