# 重建指南（2026-12-10 清理后）

张凯授权清掉了开发仓库里的构建产物（**2907 MB**）。这些**全是可再生的**，不是源码、不是历史。
这里记下怎么把它们变回来 —— 免得下次要打包时才发现不知道怎么恢复。

## 被清掉的东西

| 路径 | 大小 | 是什么 | 怎么重建 |
|---|---|---|---|
| `node_modules/` | 1993 MB | npm 依赖 | `npm install` |
| `.desktop-build/` | 168 MB | 打包暂存目录 | `npm run desktop:dist:win` 自动重建 |
| `dist/` | 11 MB | 前端构建产物 | `npm run build:client` |
| `dist-server/` | 8 MB | 服务端构建产物 | `npm run build:server` |
| `vendor/node_modules/` | 727 MB | 备用包用的 claude-code CLI 源码 | `npm install --prefix vendor --no-save --no-package-lock @anthropic-ai/claude-code@2.1.337` |

## 没被清掉的（重要）

- `src/` `server/` `electron/` `scripts/` —— **源码本体**，永远别删
- `.git/` —— 45 个提交，定制历史的唯一副本
- `public/` —— **是源码不是产物**（图标、api-docs.html、favicon），别当构建产物删
- `release/desktop/CC桌面端-1.0.0-win-x64.exe` —— 打好的安装包
- `release/desktop/win-unpacked/` —— 415 MB，解包出来的暂存，可再删（`npm run desktop:dist:win` 会重建）

## 备用包（`D:\node\CC-备用\`）

**已经做完并存档了，不需要实时更新。**
`CC桌面端-备用-2.1.337-20261209-2130/claude-code/claude.exe`（364 MB）就是从 `vendor/` 拷过去的快照，
原件已清掉不影响它。要再出一份新备用包时，先按上表把 `vendor/` 装回来。

## 完整重建流程（从零到能打包）

```bash
cd D:/node/claudecodeui
npm install                 # 装依赖（node_modules）
npm run build:client         # 前端
npm run build:server         # 服务端
npm run desktop:dist:win     # 打包成安装包（会先跑 desktop:stage）
```

打包前**必须先停掉占用项目目录句柄的进程**（vite 的文件监视器会让
`promote-dist-server.mjs` 改名 dist-server 报 EPERM）：
`powershell -ExecutionPolicy Bypass -File _stop_dev_servers.ps1`

## 两个版本，别搞混（2026-12-10 栽过两次）

- **产品 = 安装版**：`%LOCALAPPDATA%\Programs\cc-desktop\CC桌面端.exe`
  启动器 `launch-cc-installed.vbs`；`_relaunch_detached.ps1` 走的就是它
- **开发栈（这个仓库）**：`launch-cc-DEV.vbs`（vite + tsx + electron，端口 3001/5173）
  **只在真的要调源码时才用**
