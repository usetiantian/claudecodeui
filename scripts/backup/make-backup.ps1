#Requires -Version 5
<#
  制作「CC 桌面端 + 锁定版 Claude Code」的离线备用包。

  为什么有它：CC 桌面端是我们自己的东西，跑在 Claude Code CLI 之上。
  万一某天官方 CLI 更新出了问题、或者我们要停在某个版本上，
  这个包能在完全离线的情况下把我们拉回一个能用的状态。

  注意分工：日常用的全局 CLI 保持自动更新；被冻结的只有这个备用包里的那一份。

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

# 2) 锁定的 CLI（原生二进制，不依赖全局 node）
$cliDir = Join-Path $pkg 'claude-code'
New-Item -ItemType Directory -Force -Path $cliDir | Out-Null
$vendorCli = Join-Path $repo 'vendor\node_modules\@anthropic-ai\claude-code'
$vendorBin = Join-Path $vendorCli 'bin\claude.exe'
if (-not (Test-Path $vendorBin)) {
  throw "vendor 里没有 CLI：先 npm install --prefix vendor --no-save --no-package-lock @anthropic-ai/claude-code@$CliVersion，再把平台包的 claude.exe 复制到 vendor\...\claude-code\bin\"
}
Copy-Item $vendorBin $cliDir
Write-Host "    CLI: claude.exe ($CliVersion)"

# 3) 一键恢复脚本（字面量 here-string，避免内容里的 @ 和 $ 被解析）
$restore = @'
@echo off
rem 恢复 CC 桌面端：让 app 用本包里的锁定版 Claude Code CLI。
rem 日常用的全局 CLI 不受影响，它继续自动更新。
setlocal
set "CC_LOCAL_ONLY=1"
set "DISABLE_AUTOUPDATER=1"
set "CLAUDE_CLI_PATH=__CLI_DIR__\claude.exe"
echo 使用锁定版 CLI: %CLAUDE_CLI_PATH%
start "" "%LOCALAPPDATA%\Programs\cc-desktop\CC桌面端.exe"
endlocal
'@
$restore = $restore.Replace('__CLI_DIR__', $cliDir)
Set-Content -Path (Join-Path $pkg 'restore-cc-backup.cmd') -Value $restore -Encoding OEM

# 4) 使用说明
$readme = @'
CC 桌面端 备用包（Claude Code CLI 锁定 __CLI_VERSION__）
==========================================================
里面有什么
  CC桌面端-1.0.0-win-x64.exe   桌面端安装包（自带后端与密钥，不依赖 node/npm）
  claude-code\claude.exe        锁定的 Claude Code CLI __CLI_VERSION__（原生二进制）
  restore-cc-backup.cmd         一键恢复脚本

怎么用（备用机 / 官方 CLI 出问题时）
  1. 装 CC桌面端-1.0.0-win-x64.exe
  2. 双击 restore-cc-backup.cmd
     它把 CLAUDE_CLI_PATH 指到本包里的 CLI、关掉这一份 CLI 的自动更新，再启动桌面端。
     日常用的全局 CLI 不受影响 —— 它继续自动更新。
     注意：备用模式下别在设置页点「更新 CLI」按钮 ——
     那会跑「包内 claude.exe update」把锁定版升掉，失去行为固定的意义。

为什么锁版本
  桌面端的模型路由靠 CLI 读我们的 settings（env 里带端点）。
  我们已经让路由不再依赖 CLI 的优先级语义，所以日常那份可以放心跟着更新；
  但会话文件格式、参数语义仍可能随版本变 —— 锁一个验证过的版本 = 行为固定。

要升级怎么办
  先在开发目录里装新版本并验证（npm run test + integration\routing-check.mts），
  验证通过再重新生成一份备用包，并且全局和 app 用同一个版本，
  避免新版写的会话旧版读不了。
'@
$readme = $readme.Replace('__CLI_VERSION__', $CliVersion)
Set-Content -Path (Join-Path $pkg 'README-使用说明.txt') -Value $readme -Encoding UTF8

Write-Host "==> 完成: $pkg"
Get-ChildItem $pkg | Select-Object Name, Length | Format-Table -AutoSize
