import test from 'node:test';
import assert from 'node:assert/strict';
import { queue } from '../src/core/files.ts';

test('未解決のファイルの中の、今の位置と次のファイルを示す', () => {
  const all = ['a.ts', 'b.ts', 'c.ts'];
  assert.deepEqual(queue({ current: 'b.ts', all }), { all, current: 'b.ts', next: 'c.ts' });
  // 前のファイルは、git mergetool がもう開かないので、次にしない
  assert.equal(queue({ current: 'c.ts', all })!.next, null);
});
test('ほかに未解決のファイルがないときと、今のファイルが未解決でないときは、示さない', () => {
  assert.equal(queue({ current: 'a.ts', all: ['a.ts'] }), null);
  assert.equal(queue({ current: 'x.ts', all: ['a.ts', 'b.ts'] }), null);
});
