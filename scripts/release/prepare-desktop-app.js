#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const stageDir = path.join(rootDir, '.desktop-build', 'desktop-app');

const packageJson = JSON.parse(
  await fs.readFile(path.join(rootDir, 'package.json'), 'utf8'),
);

function getElectronVersion() {
  try {
    return JSON.parse(
      readFileSync(path.join(rootDir, 'node_modules', 'electron', 'package.json'), 'utf8'),
    ).version;
  } catch {
    try {
      return JSON.parse(
        readFileSync(path.join(rootDir, 'package-lock.json'), 'utf8'),
      ).packages['node_modules/electron'].version;
    } catch {
      throw new Error('Could not resolve an exact Electron version for desktop packaging.');
    }
  }
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: 'inherit',
      // No shell: the Node path contains spaces and cmd would split it.
      ...options,
    });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(' ')} exited with code ${code}`));
    });
  });
}

async function pathExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function copyRequired(relativePath) {
  const from = path.join(rootDir, relativePath);
  const to = path.join(stageDir, relativePath);
  if (!(await pathExists(from))) {
    throw new Error(`Required desktop build input is missing: ${relativePath}`);
  }
  await fs.cp(from, to, { recursive: true });
}

async function copyIfExists(relativePath) {
  const from = path.join(rootDir, relativePath);
  if (!(await pathExists(from))) return false;
  await fs.cp(from, path.join(stageDir, relativePath), { recursive: true });
  return true;
}

async function copyNodeModule(packageName) {
  const parts = packageName.split('/');
  const source = path.join(rootDir, 'node_modules', ...parts);
  if (!(await pathExists(source))) return false;

  const target = path.join(stageDir, 'node_modules', ...parts);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.cp(source, target, { recursive: true });
  return true;
}

// 张凯定制：打包版自带后端，不再在运行时去上游下载 server release。
// 这里是服务端真正 import 的运行时依赖（连同传递依赖）。
const SERVER_RUNTIME_ROOTS = [
  '@anthropic-ai/claude-agent-sdk',
  // bedrock-models.service imports it directly; it is not a transitive
  // dependency of any other root, so it has to be named here or the server
  // dies at startup with ERR_MODULE_NOT_FOUND.
  '@aws-sdk/credential-provider-node',
  '@iarna/toml',
  '@octokit/rest',
  '@openai/codex-sdk',
  '@opencode-ai/sdk',
  '@vscode/ripgrep',
  'bcrypt',
  'better-sqlite3',
  'chokidar',
  'cors',
  'cross-spawn',
  'express',
  'gray-matter',
  'ignore',
  'jsonwebtoken',
  'mime-types',
  'multer',
  'node-pty',
  'web-push',
  'ws',
];

// 注意：playwright **刻意不**打进安装目录。
// 浏览器本体（chromium）本来就是机器级共享的（%LOCALAPPDATA%\ms-playwright），
// 应用只需要能 require 到那层 JS 包装 —— 服务端会从机器上的全局安装解析它
// （browser-use.service.ts 的 globalPlaywrightRoots()）。
// 打进包里只会带来版本漂移、重复占用，以及「重打包漏了依赖白名单 → 浏览器悄悄坏掉」这类问题。

async function collectRuntimeDependencies(roots) {
  const seen = new Set();
  const stack = [...roots];
  while (stack.length > 0) {
    const name = stack.pop();
    if (seen.has(name)) continue;
    const pkgPath = path.join(rootDir, 'node_modules', ...name.split('/'), 'package.json');
    if (!(await pathExists(pkgPath))) continue;
    seen.add(name);
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    for (const dep of Object.keys(pkg.dependencies || {})) stack.push(dep);
  }
  return [...seen];
}

function buildDesktopPackageJson(copiedOptionalDependencies, serverDependencies) {
  return {
    name: 'cc-desktop',
    version: packageJson.version,
    productName: packageJson.productName,
    // Electron derives its Linux app_id from this, and electron-builder matches
    // StartupWMClass to it so desktop environments can associate running windows.
    desktopName: packageJson.desktopName,
    description: `${packageJson.productName} desktop shell`,
    author: packageJson.author,
    license: packageJson.license,
    // The deb target writes this into the Debian control file and fails the
    // build when it is missing; dmg and nsis do not need it.
    homepage: packageJson.homepage,
    type: 'module',
    main: 'electron/main.js',
    dependencies: {
      ws: packageJson.dependencies.ws,
      ...serverDependencies,
    },
    optionalDependencies: copiedOptionalDependencies,
    build: {
      appId: packageJson.build.appId,
      productName: packageJson.build.productName,
      asar: packageJson.build.asar,
      artifactName: packageJson.build.artifactName,
      electronVersion: getElectronVersion(),
      directories: {
        output: '../../release/desktop',
      },
      extraMetadata: {
        main: 'electron/main.js',
      },
      // Native modules are prepared for Electron already (see the
      // better-sqlite3 rebuild above); letting electron-builder run node-gyp
      // over everything would demand a Spectre-mitigated toolchain.
      npmRebuild: false,
      files: [
        'electron/**',
        'public/**',
        'dist/**',
        'dist-server/**',
        'data/**',
        'node_modules/**',
        '.npmrc',
        'package.json',
      ],
      protocols: packageJson.build.protocols,
      mac: packageJson.build.mac,
      win: packageJson.build.win,
      nsis: packageJson.build.nsis,
      linux: packageJson.build.linux,
      deb: packageJson.build.deb,
    },
  };
}

await fs.rm(stageDir, { recursive: true, force: true });
await fs.mkdir(stageDir, { recursive: true });

await copyRequired('electron');
await copyRequired('dist');
await copyRequired('public');
// 张凯定制：后端和密钥都进安装目录，应用不再在运行时去上游取东西。
await copyRequired('dist-server');
await copyRequired('data');

// npm 11+ 默认拦掉依赖的 install 脚本（EALLOWSCRIPTS）。桌面端设置里那个
// 「安装浏览器」按钮跑的是 `npm install --no-save playwright`，没有这条放行规则
// 它会被挡掉，playwright 的 postinstall 不执行 → chromium 永远下不下来。
// 直接拷贝仓库根的 .npmrc（单一事实源，别在这里硬编码第二份）。
await fs.copyFile(path.join(rootDir, '.npmrc'), path.join(stageDir, '.npmrc'));

const copiedRuntimeDependencies = [];
if (await copyNodeModule('ws')) {
  copiedRuntimeDependencies.push('ws');
} else {
  throw new Error('Required desktop dependency is missing from node_modules: ws');
}

// 服务端运行时依赖（含传递依赖）一并打进安装目录。
const serverDependencies = {};
for (const name of await collectRuntimeDependencies(SERVER_RUNTIME_ROOTS)) {
  if (!(await copyNodeModule(name))) continue;
  const installed = JSON.parse(
    readFileSync(path.join(rootDir, 'node_modules', ...name.split('/'), 'package.json'), 'utf8'),
  );
  serverDependencies[name] = installed.version;
}

// 只有 better-sqlite3 需要为 Electron 重编：它是 V8 ABI 模块，Node 24 编的
// 二进制在 Electron（内置 Node 22）里加载不了。bcrypt / node-pty 是
// prebuildify（N-API），跨 Node/Electron 通用，用现成预编译即可 —— 让
// electron-builder 整体 npmRebuild 会去编 node-pty，而它要 Spectre 缓解库，
// 平白多一个 VS 组件依赖。
const betterSqliteDir = path.join(stageDir, 'node_modules', 'better-sqlite3');
const nodeGyp = path.join(
  rootDir,
  'node_modules',
  '@electron',
  'rebuild',
  'node_modules',
  'node-gyp',
  'bin',
  'node-gyp.js',
);
if (await pathExists(betterSqliteDir)) {
  await run(
    process.execPath,
    [
      nodeGyp,
      'rebuild',
      '--runtime=electron',
      `--target=${getElectronVersion()}`,
      '--arch=x64',
      '--dist-url=https://electronjs.org/headers',
    ],
    { cwd: betterSqliteDir },
  );
}

const copiedOptionalDependencies = {};
for (const [name, version] of Object.entries(packageJson.optionalDependencies || {})) {
  if (await copyNodeModule(name)) {
    copiedOptionalDependencies[name] = version;
  }
}

for (const name of [
  '@nut-tree-fork/default-clipboard-provider',
  '@nut-tree-fork/libnut',
  '@nut-tree-fork/provider-interfaces',
  '@nut-tree-fork/shared',
  'jimp',
  'node-abort-controller',
  'temp',
]) {
  await copyNodeModule(name);
}

await fs.writeFile(
  path.join(stageDir, 'package.json'),
  `${JSON.stringify(buildDesktopPackageJson(copiedOptionalDependencies, serverDependencies), null, 2)}\n`,
  'utf8',
);

console.log(`Prepared thin desktop app at ${path.relative(rootDir, stageDir)}`);
console.log(`Runtime dependencies: ${copiedRuntimeDependencies.join(', ')}`);
if (Object.keys(copiedOptionalDependencies).length) {
  console.log(`Optional dependencies: ${Object.keys(copiedOptionalDependencies).join(', ')}`);
}
