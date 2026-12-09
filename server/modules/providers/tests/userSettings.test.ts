import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  buildRoutedSettings,
  readClaudeUserSettings,
} from '@/modules/providers/list/claude/userSettings.js';

const withSettingsFile = async (contents: string, run: (file: string) => void | Promise<void>) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-user-settings-'));
  const file = path.join(dir, 'settings.json');
  await writeFile(file, contents, 'utf8');
  try {
    await run(file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

test('reads the user settings file', async () => {
  await withSettingsFile(JSON.stringify({ env: { FOO: 'bar' }, permissions: { allow: ['x'] } }), (file) => {
    const settings = readClaudeUserSettings(file);
    assert.equal(settings.permissions && (settings.permissions as { allow: string[] }).allow[0], 'x');
  });
});

test('a missing or broken settings file yields an empty object', async () => {
  await withSettingsFile('{ not json', (file) => {
    assert.deepEqual(readClaudeUserSettings(file), {});
  });
  assert.deepEqual(readClaudeUserSettings(path.join(os.tmpdir(), 'definitely-not-here.json')), {});
});

test('the routed settings keep the user settings and swap the endpoint', async () => {
  await withSettingsFile(
    JSON.stringify({
      permissions: { allow: ['Bash(ls:*)'] },
      hooks: { PreToolUse: [] },
      env: {
        ANTHROPIC_BASE_URL: 'https://old.example/anthropic',
        ANTHROPIC_AUTH_TOKEN: 'old-token',
        ANTHROPIC_API_KEY: 'old-key',
        HTTP_PROXY: 'http://proxy.example',
      },
    }),
    (file) => {
      const payload = JSON.parse(buildRoutedSettings({
        ANTHROPIC_BASE_URL: 'https://api.minimax.cn/anthropic',
        ANTHROPIC_AUTH_TOKEN: 'new-token',
      }, file));

      // The user's own settings still reach the CLI.
      assert.deepEqual(payload.permissions, { allow: ['Bash(ls:*)'] });
      assert.deepEqual(payload.hooks, { PreToolUse: [] });
      // Every endpoint key is ours now - the old ones cannot survive to win.
      assert.equal(payload.env.ANTHROPIC_BASE_URL, 'https://api.minimax.cn/anthropic');
      assert.equal(payload.env.ANTHROPIC_AUTH_TOKEN, 'new-token');
      assert.equal(payload.env.ANTHROPIC_API_KEY, undefined);
      // Unrelated env from the user survives.
      assert.equal(payload.env.HTTP_PROXY, 'http://proxy.example');
    },
  );
});

test('the routed settings work without a user settings file at all', () => {
  const payload = JSON.parse(buildRoutedSettings({
    ANTHROPIC_BASE_URL: 'https://api.deepseek.com/anthropic',
    ANTHROPIC_AUTH_TOKEN: 'key',
  }, path.join(os.tmpdir(), 'definitely-not-here.json')));
  assert.equal(payload.env.ANTHROPIC_BASE_URL, 'https://api.deepseek.com/anthropic');
  assert.equal(payload.env.ANTHROPIC_AUTH_TOKEN, 'key');
});
