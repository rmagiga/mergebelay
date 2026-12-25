import test from 'node:test';
import assert from 'node:assert/strict';
import { merge3 } from '../src/core/merge.ts';
import { wordMarks } from '../src/core/words.ts';
import { zoom, ZOOM_LINES } from '../src/core/zoom.ts';

const brief = (parts: ReturnType<typeof zoom>) => parts.map(p => `${p.pane} ${p.start + 1}: ${p.lines.map(l => l.marks.reduceRight((s, k) => `${s.slice(0, k.from)}[${s.slice(k.from, k.to)}]${s.slice(k.to)}`, l.text)).join(' / ')}${p.more ? ` +${p.more}` : ''}`);
const see = (b: string, l: string, r: string, result?: string[], at?: { from: number; to: number }) => {
  const m = merge3(b, l, r), g = m.regions.find(x => x.kind === 'conflict')!;
  return brief(zoom(m, { id: g.id, ...(at ?? g.result) }, result ?? m.result, wordMarks(m)));
};

test('今の競合の行だけを、左、結果、右の順に、それぞれの行番号と変わった文字の印を付けて出す', () => {
  assert.deepEqual(see('a\nx = one;\nz\n', 'new\na\nx = left;\nz\n', 'a\nx = right;\nz\n'), ['local 3: x = [left];', 'result 3: x = one;', 'remote 2: x = [right];']);
});
test('結果は、今の中身を元の行と比べる', () => {
  assert.deepEqual(see('a\nx = one;\nz\n', 'a\nx = left;\nz\n', 'a\nx = right;\nz\n', ['a', 'x = two;', 'y', 'z', ''], { from: 1, to: 3 })[1], 'result 2: x = [two]; / y');
});
test('長すぎる所は、先頭だけを出して、残りの行数を示す', () => {
  const many = (w: string) => Array.from({ length: ZOOM_LINES + 5 }, (_, i) => `${w}${i}`).join('\n');
  const parts = zoom(merge3(many('a'), many('b'), many('c')), { id: 0, from: 0, to: 0 }, [], { local: [], remote: [] });
  assert.deepEqual(parts.map(p => [p.lines.length, p.more]), [[ZOOM_LINES, 5], [0, 0], [ZOOM_LINES, 5]]);
});
