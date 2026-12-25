// 3列の高さ合わせ
import test from 'node:test';
import assert from 'node:assert/strict';
import { align, bands } from '../src/core/align.ts';
import { merge3 } from '../src/core/merge.ts';
import { stack } from '../src/ui/stack.ts';

test('領域の表示上の位置は、どの列にも入る空白を数に入れる', () => {
  const m = merge3('a\nx\nb\ny\nc\n', 'a\n1\n2\n3\nb\nL\nc\n', 'a\nr\nb\nR\nc\n');
  assert.deepEqual(bands(m, m.regions.map(g => g.result)), [{ top: 1, rows: 3 }, { top: 5, rows: 1 }]);
  // 最初の結果が5行に増えると、後ろも下がる
  assert.deepEqual(bands(m, [{ from: 1, to: 6 }, { from: 7, to: 8 }]), [{ top: 1, rows: 5 }, { top: 7, rows: 1 }]);
});
const g = (id: number, top: number, bottom: number, sizes: number[], keep = 1) => ({ id, top, bottom, sizes, keep });
test('ボタンは領域の始まりに置き、長い領域では見えている範囲に残す', () => {
  assert.deepEqual(stack([g(0, 100, 119, [24])], 500), [{ id: 0, y: 98, count: 1 }]);
  assert.deepEqual(stack([g(0, -300, 400, [24])], 500), [{ id: 0, y: 2, count: 1 }]);
  assert.deepEqual(stack([g(0, -300, 20, [24])], 500), [{ id: 0, y: -4, count: 1 }]);
});
test('画面の外の領域には置かない', () => { assert.deepEqual(stack([g(0, -50, -10, [24]), g(1, 600, 619, [24])], 500), []); });
test('次の競合が近ければ、なくてもよいボタンを省き、必要なら次を下げて重ねない', () => {
  assert.deepEqual(stack([g(0, 100, 119, [24, 24]), g(1, 138, 157, [24])], 500), [{ id: 0, y: 98, count: 1 }, { id: 1, y: 136, count: 1 }]);
  assert.deepEqual(stack([g(0, 100, 119, [24, 36], 2), g(1, 138, 157, [24])], 500), [{ id: 0, y: 98, count: 2 }, { id: 1, y: 162, count: 1 }]);
});
test('左右を上、結果を下に並べるときは、左右だけをそろえ、結果には空白を入れない', () => {
  const m = merge3('a\nx\nb\nc\n', 'a\n1\n2\n3\nb\nc\n', 'a\nr\nb\nc\n'), now = [{ from: 1, to: 9 }];
  const p = align(m, now, 12, true);
  assert.deepEqual([p.local, p.result, p.remote], [[], [], [{ line: 2, n: 2 }]]);
  assert.deepEqual(bands(m, now, true), [{ top: 1, rows: 3 }]);
});
