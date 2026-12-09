import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeSessionName } from '@/shared/utils.js';

test('keeps a normal title', () => {
  assert.equal(normalizeSessionName('CC，桌面端起不来了', 'fallback'), 'CC，桌面端起不来了');
});

test('collapses whitespace and trims', () => {
  assert.equal(normalizeSessionName('  hello   world  ', 'fallback'), 'hello world');
});

test('falls back when the title is empty', () => {
  assert.equal(normalizeSessionName('   ', 'fallback'), 'fallback');
  assert.equal(normalizeSessionName(undefined, 'fallback'), 'fallback');
  assert.equal(normalizeSessionName(null, 'fallback'), 'fallback');
});

test('falls back when the title contains Unicode replacement characters', () => {
  // A transcript written through a mismatched console encoding stores U+FFFD
  // where the original characters were. The bytes are unrecoverable, so the
  // title must not be shown as garbage.
  assert.equal(normalizeSessionName('������ʲô��ֻ�ش𰵺ű���', 'fallback'), 'fallback');
});

test('falls back when only part of the title is corrupted', () => {
  assert.equal(normalizeSessionName('CC 桌面端 ������', 'fallback'), 'fallback');
});
