#!/usr/bin/env node
/**
 * pre-commit 包装器：先隔离未暂存改动，再跑 lint-staged，最后还原。
 *
 * 为什么需要它
 * ------------
 * lint-staged 16.x 在「有未暂存改动」时会先 git stash 备份工作区、跑完任务再
 * `git apply --index <stash>` 还原。这个备份/还原步骤在 Windows + core.autocrlf=true
 * + 行尾混合的文件上会偶发失败：
 *
 *     null On main: lint-staged automatic backup
 *       > git apply --index null
 *     husky - pre-commit script failed (code 1)
 *
 * 根因是 lint-staged 内部拿到的备份引用成了字符串 "null"。触发条件不稳定 ——
 * 同样一份改动，有时过有时挂。
 *
 * 这里用一次显式的 `git stash push --keep-index` 做同样的隔离，行为确定。
 * **不是跳过钩子**：oxlint 照跑不误，只是先把工作区洗干净。
 */
import { execFileSync, spawnSync } from 'node:child_process';

const STASH_MARK = 'pre-commit-autostash';

function git(args, opts = {}) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts });
}

function hasUnstagedChanges() {
  // 注意：不能用 `git diff --quiet` —— 有差异时它退出码是 1，
  // execFileSync 会抛异常，这里就会误判成「没有未暂存改动」。
  // `--name-only` 正常退出，只打印文件名。
  try {
    return git(['diff', '--name-only']).trim() !== '';
  } catch {
    return false;
  }
}

let stashed = false;
let stashRef = null;
let lintExit = 0;

try {
  if (hasUnstagedChanges()) {
    git(['stash', 'push', '--keep-index', '-m', STASH_MARK]);
    stashed = true;
    stashRef = git(['stash', 'list', '--format=%H %s']).split('\n')
      .find((line) => line.includes(STASH_MARK))?.split(' ')[0] || null;
  }

  const res = spawnSync('npx', ['lint-staged'], { stdio: 'inherit', shell: true });
  lintExit = res.status ?? 1;
} finally {
  if (stashed) {
    // 优先用记录下来的哈希还原，避免 stash 栈变化后 pop 错对象
    if (stashRef) {
      const applied = spawnSync('git', ['stash', 'apply', '--index', stashRef], { stdio: 'inherit' });
      if (applied.status === 0) {
        spawnSync('git', ['stash', 'drop', stashRef], { stdio: 'ignore' });
      }
    } else {
      spawnSync('git', ['stash', 'pop'], { stdio: 'inherit' });
    }
  }
}

process.exit(lintExit);
