#Requires -Version 5
<#
  制作「CC 桌面端 + 锁定版 Claude Code」的离线备用包。

  为什么有它：CC 桌面端是我们自己的东西，跑在 Claude Code CLI 之上。
  万一某天官方 CLI 更新出了问题、或者我们主动要停在某个版本上，
  这个包能在**完全离线**的情况下把我们拉回一个能用的状态。

  用法（做包）：
    powershell -ExecutionPolicy Bypass -File scripts\backup\make-backup.ps1 -CliVersion 2.1.337
  恢复（在备用机上）：
    1. 装 CC桌面端-1.0.0-win-x64.exe
    2. 运行 restore-cc-backup.cmd（它把 CLAUDE_CLI_PATH 指到本包里的 CLI 再启动 app）
#>
param(
  [string]$CliVersion = '2.1.337',
  [string]$OutDir = 'D:\node\CC-备用'
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$stamp = Get-Date -Format 'yyyyMMdd-HHmm'
$pkg = Join-Path $OutDir "CC桌面端-备用-$CliVersion-$stamp"

Write-Host "==> 准备备用包: $pkg"
New-Item -ItemType Directory -Force -Path $pkg | Out-Null

# 1) 安装包
$installer = Get-ChildItem (Join-Path $repo 'release\desktop') -Filter '*.exe' -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -notlike '*blockmap*' } | Select-Object -First 1
if (-not $installer) { throw "找不到安装包，先跑 npm run desktop:dist:win" }
Copy-Item $installer.FullName $pkg
Write-Host "    安装包: $($installer.Name)"

# 2) 锁定的 CLI（自带原生二进制，不依赖全局 node）
$cliDir = Join-Path $pkg 'claude-code'
New-Item -ItemType Directory -Force -Path $cliDir | Out-Null
$vendorCli = Join-Path $repo "vendor\node_modules\@anthropic-ai\claude-code"
if (-not (Test-Path (Join-Path $vendorCli 'bin\claude.exe'))) {
  throw "vendor 里没有 CLI，先跑 npm install --prefix vendor --no-save --no-package-lock @anthropic-ai/claude-code@$CliVersion 并复制原生二进制"
}
Copy-Item (Join-Path $vendorCli 'bin\claude.exe') $cliDir
if (Test-Path (Join-Path $vendorCli 'cli-wrapper.cjs')) { Copy-Item (Join-Path $vendorCli 'cli-wrapper.cjs') $cliDir }
Write-Host "    CLI: claude.exe ($CliVersion)"

# 3) 一键恢复脚本
@"
@echo off
rem 恢复 CC 桌面端：让 app 用本包里的锁定版 Claude Code CLI。
setlocal
set "CC_LOCAL_ONLY=1"
set "CLAUDE_CLI_PATH=$cliDir\claude.exe"
set "DISABLE_AUTOUPDATER=1"
echo 使用锁定版 CLI: %CLAUDE_CLI_PATH%
start "" "%LOCALAPPDATA%\Programs\cc-desktop\CC桌面端.exe"
endlocal
"@ | Set-Content -Path (Join-Path $pkg 'restore-cc-backup.cmd') -Encoding OEM

# 4) 说明
@"
CC 桌面端 备用包（CLI 锁定 $CliVersion）
=============================================
里面有什么
  CC桌面端-1.0.0-win-x64.exe   桌面端安装包（自带后端与密钥，不依赖 node/npm）
  claude-code\claude.exe        锁定的 Claude Code CLI $CliVersion（原生二进制）
  restore-cc-backup.cmd         一键恢复脚本

怎么用（备用机 / 官方 CLI 出问题时）
  1. 先装 CC桌面端-1.0.0-win-x64.exe
  2. 双击 restore-cc-backup.cmd
     —— 它会把 CLAUDE_CLI_PATH 指到本包里的 CLI，并关掉自动更新，再启动桌面端

为什么锁版本
  桌面端的模型路由靠 CLI 读取我们的 settings（env 里带端点）。
  我们已经让路由不再依赖 CLI 的优先级语义，但 CLI 自身的行为仍可能随版本变化
  （会话文件格式、参数语义）。锁一个验证过的版本 = 行为固定 = 路由行为固定。

要升级怎么办
  先在开发目录里装新版本并验证（npm run test + integration\routing-check.mts），
  验证通过再重新生成一份备用包，并且**全局和 app 用同一个版本**，
  避免新版写的会话旧版读不了。
"@ | Set-Content -Path (Join-Path $pkg 'README-使用说明.txt') -Encoding UTF8

Write-Host "==> 完成: $pkg"
Get-ChildItem $pkg | Select-Object Name, Length | Format-Table -AutoSize
