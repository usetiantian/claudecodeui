#Requires -Version 5
<#
  One-shot rebuild + reinstall of the CC desktop app.

  Why this exists: the manual sequence (stop servers -> kill running app ->
  package -> silent install -> relaunch) had to be repeated by hand three times
  on 2026-12-09, and each step has its own failure mode (vite locks the
  project dir, NSIS cannot overwrite a running exe, a bash-launched Electron
  dies with the session that spawned it).

  Usage:
    powershell -ExecutionPolicy Bypass -File scripts\release\make-install.ps1
    (optionally -SkipBuild to only install the existing release\desktop exe)
#>
param(
  [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$installer = Join-Path $repo 'release\desktop\CC桌面端-1.0.0-win-x64.exe'
$exe = Join-Path $env:LOCALAPPDATA 'Programs\cc-desktop\CC桌面端.exe'

function Step($msg) { Write-Host ("==> " + $msg) -ForegroundColor Cyan }

# 1) Stop dev servers (vite watcher holds the project dir; packaging fails with EPERM).
Step 'stopping dev servers'
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $repo '_stop_dev_servers.ps1') | Out-Null

# 2) Kill the installed app (NSIS cannot overwrite a running exe, and the
# single-instance lock makes a new instance silently quit).
Step 'stopping installed app'
Get-CimInstance Win32_Process | Where-Object {
  $_.Name -eq 'CC桌面端.exe'
} | ForEach-Object {
  Write-Host ("    kill pid=" + $_.ProcessId)
  Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}
Start-Sleep -Seconds 2

# 3) Build + package (server, client, native rebuild, electron-builder).
if (-not $SkipBuild) {
  Step 'building installer (this takes a few minutes)'
  Push-Location $repo
  try {
    & npm run desktop:dist:win
    if ($LASTEXITCODE -ne 0) { throw "desktop:dist:win exited with $LASTEXITCODE" }
  } finally {
    Pop-Location
  }
}

if (-not (Test-Path $installer)) { throw "installer not found: $installer" }
Write-Host ("    installer: " + $installer + " (" + (Get-Item $installer).LastWriteTime + ")")

# 4) Silent install (NSIS /S, per-user, over the existing install).
Step 'installing'
$proc = Start-Process -FilePath $installer -ArgumentList '/S' -Wait -PassThru
if ($proc.ExitCode -ne 0) { throw "installer exited with $($proc.ExitCode)" }

# 5) Relaunch detached via WMI: the parent must NOT be this script's tree,
# or the app dies when whatever launched it exits.
Step 'launching (detached via WMI)'
$return = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = "`"$exe`"" }
if ($return.ReturnValue -ne 0) { throw "WMI Create failed: $($return.ReturnValue)" }
Write-Host ("    started pid=" + $return.ProcessId)

# 6) Verify: main window + embedded server on 3001.
Step 'verifying'
Start-Sleep -Seconds 10
$main = Get-Process | Where-Object { $_.Name -eq 'CC桌面端' -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if ($main) {
  Write-Host ("    window OK pid=" + $main.Id + " responding=" + $main.Responding) -ForegroundColor Green
} else {
  Write-Host '    WARNING: no main window yet (may still be starting; check again in a moment)' -ForegroundColor Yellow
}
$port = Get-NetTCPConnection -State Listen -LocalPort 3001 -ErrorAction SilentlyContinue | Select-Object -First 1
if ($port) {
  Write-Host ("    server OK on 3001 (pid=" + $port.OwningProcess + ")") -ForegroundColor Green
} else {
  Write-Host '    WARNING: port 3001 not listening yet' -ForegroundColor Yellow
}

Write-Host '==> done' -ForegroundColor Cyan
