import { strict as assert } from 'node:assert';
import { describe, it } from 'vitest';

import { classifyProviderError } from './errorClassifier.js';

describe('classifyProviderError', () => {
  it('classifies quota errors (HTTP 402 and Chinese wording)', () => {
    for (const raw of ['402 Payment Required: insufficient balance', '请求失败：余额不足', 'quota exceeded for this account']) {
      const result = classifyProviderError(raw);
      assert.equal(result.kind, 'quota', raw);
      assert.ok(result.userMessage.includes('额度'), raw);
    }
  });

  it('classifies auth errors', () => {
    const result = classifyProviderError('401 Unauthorized: invalid api key');
    assert.equal(result.kind, 'auth');
    assert.ok(result.userMessage.includes('钥匙'));
  });

  it('classifies rate limiting', () => {
    const result = classifyProviderError('429 Too Many Requests');
    assert.equal(result.kind, 'rate_limit');
  });

  it('classifies cross-vendor model names (GLM line meeting a MiniMax model, error 1211)', () => {
    const result = classifyProviderError('1211: model not exist: MiniMax-M4');
    assert.equal(result.kind, 'model_not_found');
  });

  it('classifies context overflow — the fat-session deadlock', () => {
    const result = classifyProviderError('prompt is too long: 950000 tokens > maximum context length');
    assert.equal(result.kind, 'context_too_long');
    assert.ok(result.userMessage.includes('对话太长'), 'must tell the user the conversation itself is the problem');
    assert.ok(!result.userMessage.includes('换一个 GLM 或 DeepSeek 的模型'), 'must NOT suggest switching models — that cannot fix it');
  });

  it('classifies network failures', () => {
    const result = classifyProviderError('fetch failed: ECONNREFUSED 127.0.0.1:443');
    assert.equal(result.kind, 'network');
  });

  it('keeps the raw text for unknown errors and appends it for known ones', () => {
    assert.equal(classifyProviderError('some brand new failure').userMessage, 'some brand new failure');
    const known = classifyProviderError('429 rate limit exceeded');
    assert.ok(known.userMessage.includes('429 rate limit exceeded'), 'known errors keep the raw text for diagnosis');
  });

  it('caps the raw text it embeds', () => {
    const result = classifyProviderError('402 ' + 'x'.repeat(1000));
    assert.ok(result.userMessage.length < 500);
  });
});
