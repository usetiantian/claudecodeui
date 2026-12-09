import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  BUILTIN_MODEL_PROVIDERS,
  ModelProviderRegistry,
  type ModelProviderDefinition,
} from '@/modules/providers/list/claude/modelRegistry.js';

const provider = (overrides: Partial<ModelProviderDefinition> = {}): ModelProviderDefinition => ({
  id: 'demo',
  label: '示例服务商',
  baseUrl: 'https://demo.example.com/anthropic',
  keyFile: 'demo.key',
  modelPrefixes: ['demo'],
  ...overrides,
});

test('内置三家：DeepSeek / MiniMax / 智谱 GLM', () => {
  const registry = new ModelProviderRegistry(BUILTIN_MODEL_PROVIDERS);
  assert.equal(registry.resolve('deepseek-v4-pro')?.providerId, 'deepseek');
  assert.equal(registry.resolve('MiniMax-M4')?.providerId, 'minimax');
  assert.equal(registry.resolve('glm-5.3')?.providerId, 'zhipu');
});

test('未知模型不路由，交给默认端点', () => {
  const registry = new ModelProviderRegistry(BUILTIN_MODEL_PROVIDERS);
  assert.equal(registry.resolve('claude-sonnet-4-5'), undefined);
  assert.equal(registry.resolve(undefined), undefined);
  assert.equal(registry.resolve(''), undefined);
});

test('最长前缀优先：glm-5.3-flash 胜过 glm', () => {
  const registry = new ModelProviderRegistry([
    provider({ id: 'zhipu', modelPrefixes: ['glm'], baseUrl: 'https://glm.example/anthropic' }),
    provider({ id: 'zhipu-flash', modelPrefixes: ['glm-5.3-flash'], baseUrl: 'https://flash.example/anthropic' }),
  ]);
  assert.equal(registry.resolve('glm-5.3-flash')?.providerId, 'zhipu-flash');
  assert.equal(registry.resolve('glm-5.3')?.providerId, 'zhipu');
});

test('注册同 id 的服务商会覆盖（改配置即可换端点）', () => {
  const registry = new ModelProviderRegistry([provider()]);
  assert.equal(registry.resolve('demo-1')?.baseUrl, 'https://demo.example.com/anthropic');
  registry.register(provider({ baseUrl: 'https://demo2.example.com/anthropic' }));
  assert.equal(registry.resolve('demo-1')?.baseUrl, 'https://demo2.example.com/anthropic');
  assert.equal(registry.list().length, 1);
});

test('override:false 时不覆盖已注册的服务商', () => {
  const registry = new ModelProviderRegistry([provider()]);
  registry.register(provider({ baseUrl: 'https://other.example/anthropic' }), { override: false });
  assert.equal(registry.resolve('demo-1')?.baseUrl, 'https://demo.example.com/anthropic');
});

test('缺少 id 或 baseUrl 的注册被忽略', () => {
  const registry = new ModelProviderRegistry();
  registry.register(provider({ id: '' }));
  registry.register(provider({ baseUrl: '' }));
  assert.equal(registry.list().length, 0);
});

test('外部配置文件可注册新服务商，并带出模型选择器条目', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-model-providers-'));
  const dataDir = path.join(dir, 'data');
  await mkdir(dataDir, { recursive: true });
  const previousCwd = process.cwd();
  process.chdir(dir);
  // 先切回 cwd 再删目录：Windows 不允许删掉进程当前所在的目录。
  t.after(async () => {
    process.chdir(previousCwd);
    await rm(dir, { recursive: true, force: true });
  });
  await writeFile(
    path.join(dataDir, 'model-providers.json'),
    JSON.stringify([
      {
        id: 'my-provider',
        label: '我的服务商',
        baseUrl: 'https://mine.example.com/anthropic',
        keyFile: 'mine.key',
        modelPrefixes: ['mine-model'],
        models: [{ value: 'mine-model-1', label: '我的模型 1', description: '自建端点' }],
      },
    ]),
    'utf8',
  );

  const registry = new ModelProviderRegistry(BUILTIN_MODEL_PROVIDERS);
  assert.equal(registry.resolve('mine-model-1')?.providerId, 'my-provider');
  assert.equal(registry.resolve('mine-model-1')?.baseUrl, 'https://mine.example.com/anthropic');
  assert.equal(registry.resolve('deepseek-v4-pro')?.providerId, 'deepseek');
  assert.ok(registry.externalModels().some((model) => model.value === 'mine-model-1'));
});

test('外部配置文件坏了不影响内置服务商', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cc-model-providers-bad-'));
  const dataDir = path.join(dir, 'data');
  await mkdir(dataDir, { recursive: true });
  const previousCwd = process.cwd();
  process.chdir(dir);
  t.after(async () => {
    process.chdir(previousCwd);
    await rm(dir, { recursive: true, force: true });
  });
  await writeFile(path.join(dataDir, 'model-providers.json'), '{ not json', 'utf8');

  const registry = new ModelProviderRegistry(BUILTIN_MODEL_PROVIDERS);
  assert.equal(registry.resolve('deepseek-v4-pro')?.providerId, 'deepseek');
});
