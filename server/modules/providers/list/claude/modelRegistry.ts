import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * 模型即插件（借鉴 DSH 的「模型即插件」）：模型提供方不是写死在调用点的常量表，
 * 而是一个可注册的注册表。新增一家服务商不用改代码 —— 往 data/model-providers.json
 * 里加一条记录即可（那个文件不进 git）。
 */

export type ModelProviderModel = {
  value: string;
  label: string;
  description?: string;
};

export type ModelProviderDefinition = {
  /** 唯一标识，注册表用它去重与覆盖。 */
  id: string;
  /** 显示名，给模型选择器用。 */
  label: string;
  /** Anthropic 兼容端点。 */
  baseUrl: string;
  /** 密钥文件名，放在 data/ 下。 */
  keyFile: string;
  /** 该服务商提供的模型名前缀（大小写敏感，按最长前缀匹配）。 */
  modelPrefixes: string[];
  /** 可选：暴露到模型选择器的条目。 */
  models?: ModelProviderModel[];
};

export type ModelProviderRoute = {
  providerId: string;
  baseUrl: string;
  keyFile: string;
};

const EXTERNAL_PROVIDERS_FILE = 'model-providers.json';

export class ModelProviderRegistry {
  private readonly providers = new Map<string, ModelProviderDefinition>();
  private externalLoaded = false;

  constructor(providers: ModelProviderDefinition[] = []) {
    for (const provider of providers) this.register(provider);
  }

  /**
   * 注册一家服务商。同 id 的默认覆盖（外部文件优先于内置），这样改配置就能换端点。
   */
  register(provider: ModelProviderDefinition, { override = true }: { override?: boolean } = {}): void {
    if (!provider?.id || !provider.baseUrl) return;
    if (!override && this.providers.has(provider.id)) return;
    this.providers.set(provider.id, {
      ...provider,
      modelPrefixes: (provider.modelPrefixes || []).filter(Boolean),
      models: provider.models || [],
    });
  }

  list(): ModelProviderDefinition[] {
    this.ensureExternalLoaded();
    return [...this.providers.values()];
  }

  find(id: string): ModelProviderDefinition | undefined {
    this.ensureExternalLoaded();
    return this.providers.get(id);
  }

  /**
   * 按模型名找服务商。最长前缀优先 —— 「glm-5.3-flash」要胜过「glm」。
   */
  resolve(modelName: string | undefined | null): ModelProviderRoute | undefined {
    if (!modelName) return undefined;
    this.ensureExternalLoaded();
    let best: { route: ModelProviderRoute; length: number } | undefined;
    for (const provider of this.providers.values()) {
      for (const prefix of provider.modelPrefixes) {
        if (!modelName.startsWith(prefix)) continue;
        if (!best || prefix.length > best.length) {
          best = {
            length: prefix.length,
            route: { providerId: provider.id, baseUrl: provider.baseUrl, keyFile: provider.keyFile },
          };
        }
      }
    }
    return best?.route;
  }

  /** 外部文件里声明的模型条目（用于模型选择器）。 */
  externalModels(): ModelProviderModel[] {
    this.ensureExternalLoaded();
    const models: ModelProviderModel[] = [];
    for (const provider of this.providers.values()) {
      models.push(...(provider.models || []));
    }
    return models;
  }

  /** 重新读取外部配置文件（改了配置想立刻生效时用）。 */
  reload(): void {
    this.externalLoaded = false;
    this.ensureExternalLoaded();
  }

  private ensureExternalLoaded(): void {
    if (this.externalLoaded) return;
    this.externalLoaded = true;
    const file = findProvidersFile();
    if (!file) return;
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'));
      const list = Array.isArray(parsed) ? parsed : parsed?.providers;
      if (!Array.isArray(list)) return;
      for (const entry of list) {
        if (!entry || typeof entry !== 'object') continue;
        this.register({
          id: String(entry.id || entry.label || ''),
          label: String(entry.label || entry.id || ''),
          baseUrl: String(entry.baseUrl || ''),
          keyFile: String(entry.keyFile || ''),
          modelPrefixes: Array.isArray(entry.modelPrefixes) ? entry.modelPrefixes.map(String) : [],
          models: Array.isArray(entry.models) ? entry.models : [],
        });
      }
    } catch {
      // 配置文件坏了不该拖垮整个应用：忽略它，内置三家照常用。
    }
  }
}

/**
 * 找到 data/ 目录：先看 cwd，再从本文件所在位置向上找。
 * 服务器可能被从任意目录拉起（实测双击启动时 cwd 不稳）。
 */
export function findDataDirectory(startDirectory?: string): string | undefined {
  // 构建产物是 CJS（__dirname 可用），测试跑在 ESM 下（没有 __dirname）。
  const base = startDirectory
    ?? (typeof __dirname !== 'undefined' ? __dirname : process.cwd());
  const cwdCandidate = path.join(process.cwd(), 'data');
  if (existsSync(cwdCandidate)) return cwdCandidate;
  let dir = base;
  for (let i = 0; i < 8; i += 1) {
    const candidate = path.join(dir, 'data');
    if (existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return undefined;
}

function findProvidersFile(): string | undefined {
  const dataDir = findDataDirectory();
  if (!dataDir) return undefined;
  const file = path.join(dataDir, EXTERNAL_PROVIDERS_FILE);
  return existsSync(file) ? file : undefined;
}

/** 内置三家：与原来写死的 MODEL_ROUTES 一一对应。 */
export const BUILTIN_MODEL_PROVIDERS: ModelProviderDefinition[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/anthropic',
    keyFile: 'deepseek.key',
    modelPrefixes: ['deepseek'],
  },
  {
    id: 'minimax',
    label: 'MiniMax',
    baseUrl: 'https://api.minimax.cn/anthropic',
    keyFile: 'minimax.key',
    modelPrefixes: ['MiniMax'],
  },
  {
    id: 'zhipu',
    label: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/anthropic',
    keyFile: 'zhipu.key',
    modelPrefixes: ['glm'],
  },
];

export const modelProviderRegistry = new ModelProviderRegistry(BUILTIN_MODEL_PROVIDERS);
