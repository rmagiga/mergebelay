import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewOf } from '../src/core/view.ts';

test('選んでいないか、選べない値なら、13px とタブ幅4にする', () => {
  for (const [f, w] of [[null, null], ['', ''], ['100', '3'], ['大', 'x']] as const) assert.deepEqual(viewOf(f, w), { font: 13, tab: 4, line: 19 });
});
test('行の高さは、文字の大きさに合わせる', () => {
  assert.deepEqual(['12', '14', '16', '18'].map(f => viewOf(f, '8').line), [18, 20, 23, 26]);
  assert.deepEqual(viewOf('16', '2'), { font: 16, tab: 2, line: 23 });
});
