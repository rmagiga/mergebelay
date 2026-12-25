import test from 'node:test';
import assert from 'node:assert/strict';
import { follow, place, type Place } from '../src/core/track.ts';

const at = (...v: [number, number][]): Place[] => v.map(([from, to], id) => ({ id, from, to, choice: 'none' }));
const start = (t: string) => (p: number) => !p || t[p - 1] === '\n';
const apply = (t: string, e: { from: number; to: number; insert: string }[]) => [...e].reverse().reduce((s, x) => s.slice(0, x.from) + x.insert + s.slice(x.to), t);

test('1か所に重なった領域をまとめて選んでも、余計な空行を入れない', () => {
  const p = place(at([1, 1], [1, 1], [1, 2]), [{ id: 0, text: 'X\n', choice: 'local' }, { id: 1, text: '', choice: 'local' }, { id: 2, text: 'Y\n', choice: 'local' }], start('abc\n'));
  assert.equal(apply('abc\n', p.edits), 'a\nX\nY\nc\n'); assert.deepEqual(p.sets.map(x => [x.from, x.to]), [[2, 4], [4, 4], [4, 6]]);
});
test('選ばなかった領域は、隣に入れた内容を自分のものにしない', () => {
  const v = at([0, 2], [2, 2], [2, 2], [2, 4]), p = place(v, [{ id: 0, text: 'XX\n', choice: 'local' }, { id: 2, text: 'Y\n', choice: 'local' }], start('a\nb\n'));
  // 編集部品は、隣り合う編集を1つにまとめて知らせることがある
  for (const edits of [[{ from: 0, to: 2, size: 5 }], [{ from: 0, to: 2, size: 3 }, { from: 2, to: 2, size: 2 }]]) assert.deepEqual(follow(v, edits, p.sets, () => true).map(x => [x.from, x.to]), [[0, 3], [3, 3], [3, 5], [5, 7]]);
});
