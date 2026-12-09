import { describe, it, expect } from 'node:test';
import assert from 'node:assert/strict';

import { normalizeSessionName } from '../utils.js';

describe('normalizeSessionName', () => {
  it('keeps a normal title', () => {
    assert.equal(normalizeSessionName('CC，桌面端起不来了', 'fallback'), 'CC，桌面端起不来了');
  });

  it('collapses whitespace and trims', () => {
    assert.equal(normalizeSessionName('  hello   world  ', 'fallback'), 'hello world');
  });

  it('falls back when the title is empty', () => {
    assert.equal(normalizeSessionName('   ', 'fallback'), 'fallback');
    assert.equal(normalizeSessionName(undefined, 'fallback'), 'fallback');
  });

  it('falls back when the title contains Unicode replacement characters', () => {
    // A transcript written through a mismatched console encoding stores U+FFFD
    // where the original characters were. The bytes are unrecoverable, so the
    // title must not be shown as garbage.
    assert.equal(normalizeSessionName('������ʲô��ֻ�ش𰵺ű���', 'fallback'), 'fallback');
  });

  it('falls back when only part of the title is corrupted', () => {
    assert.equal(normalizeSessionName('CC 桌面端 ������', 'fallback'), 'fallback');
  });
});
