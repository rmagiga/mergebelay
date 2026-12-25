import test from 'node:test';
import assert from 'node:assert/strict';
import { addSync, compare, moveAt, nextOf, readSkip } from '../src/core/compare.ts';
import { findMoves } from '../src/core/moves.ts';

test('2つのファイルの違う所を、順に取り出す。左右それぞれの変わった文字も示す', () => {
  const c = compare('a\nrate = 1\nz\nold\n', 'a\nrate = 2\nz\n');
  assert.deepEqual(c.merge.regions.map(g => [g.local.from, g.local.to, g.remote.from, g.remote.to]), [[1, 2, 1, 2], [3, 4, 3, 3]]);
  assert.deepEqual(c.marks(), { local: [{ line: 1, from: 7, to: 8, cut: false }], remote: [{ line: 1, from: 7, to: 8, cut: false }] });
});
test('空白だけの違いは、無視すると印を付けない。片方が空でも比べる', () => {
  assert.deepEqual(compare('x=1\n', '  x=1\n').marks(true), { local: [], remote: [] });
  assert.equal(compare('', 'a\n').merge.regions.length, 1); assert.equal(compare('a\n', '').merge.regions.length, 1);
  assert.equal(compare('a\n', 'a\n').merge.regions.length, 0);
});
test('除外する行だけの違いは数えない。同じ違いに混ざった行は、印だけを付けない', () => {
  const c = compare('date: 1\na\nrate = 1\nz\ndate: 1\nx = 1\nq\n', 'date: 2\na\nrate = 2\nz\ndate: 2\nx = 2\nq\ndate: 3\n');
  assert.deepEqual(c.only(/^date:/), [1, 2]);
  assert.deepEqual(c.merge.regions.map(g => !!g.ignored), [true, false, false, true]);
  assert.deepEqual(c.marks().local.map(k => k.line), [2, 5]);
  assert.deepEqual(c.only(null), [0, 1, 2, 3]); assert.ok(c.merge.regions.every(g => !g.ignored));
  assert.deepEqual(c.marks().local.map(k => k.line), [0, 2, 4, 5]);
});
const spans = (c: ReturnType<typeof compare>) => c.merge.regions.map(g => [g.local.from, g.local.to, g.remote.from, g.remote.to]);
test('同期点の2行は、必ず対応させる。同じ内容なら違いにせず、違えば1つの違いにする', () => {
  assert.deepEqual(spans(compare('A\nB\n', 'B\nA\n', [[0, 1]])), [[0, 0, 0, 1], [1, 2, 2, 2]]);
  assert.deepEqual(spans(compare('a\nold\nz\n', 'a\nx\ny\nnew\nz\n', [[1, 3]])), [[1, 1, 1, 3], [1, 2, 3, 4]]);
  assert.deepEqual(spans(compare('a\nb\n', 'a\nb\n', [[0, 0], [1, 1]])), []);
  const c = compare('A\nB\n', 'B\nA\n', [[0, 1]]); assert.deepEqual(c.only(/^B$/), []); assert.deepEqual(c.merge.result, ['B', 'A', '']);
});
test('同期点は順に並べ、交差するものや同じ行を使うものは、新しい方に置き換える', () => {
  assert.deepEqual(addSync([[5, 5]], [1, 2]), [[1, 2], [5, 5]]);
  assert.deepEqual(addSync([[1, 2], [5, 5], [8, 9]], [6, 3]), [[1, 2], [6, 3], [8, 9]]);
  assert.deepEqual(addSync([[1, 2], [5, 5]], [5, 7]), [[1, 2], [5, 7]]);
});
const block = 'function tax(x) {\n  return x * 0.1;\n  // round later\n}\n', rest = 'const a = 1;\nconst b = 2;\nconst c = 3;\nconst d = 4;\nconst e = 5;\n';
const moved = (l: string, r: string) => findMoves(compare(l, r).merge).map(x => [x.left.from, x.left.to, x.right.from, x.right.to]);
test('離れた所へ移った3行以上のまとまりは、移動とする。字下げの違いは同じとみなす', () => {
  assert.deepEqual(moved(block + rest, rest + block), [[0, 4, 5, 9]]);
  assert.deepEqual(moved(block + rest, rest + block.replace(/^/gm, '    ').trimEnd() + '\n'), [[0, 4, 5, 9]]);
});
test('短いまとまりや、記号と空行だけのまとまりは、移動にしない', () => {
  assert.deepEqual(moved('one();\ntwo();\n' + rest, rest + 'one();\ntwo();\n'), []);
  assert.deepEqual(moved('{\n}\n\n}\n' + rest, rest + '{\n}\n\n}\n'), []);
});
test('移動した行には、文字の印の代わりに、行の移動の印を付ける', () => {
  const k = compare(block + rest, rest + block).marks();
  assert.deepEqual([k.local.map(x => [x.line, x.moved]), k.remote.map(x => x.line)], [[[0, true], [1, true], [2, true], [3, true]], [5, 6, 7, 8]]);
});
test('除外の書き方を読む。空なら除外せず、正規表現の誤りなら知らせて、除外しない', () => {
  assert.deepEqual(readSkip(''), { skip: null, broken: false });
  assert.deepEqual(readSkip('^import'), { skip: /^import/, broken: false });
  assert.deepEqual(readSkip('('), { skip: null, broken: true });
});
test('違いの移動は、除外した所を飛ばし、端でつながる。残っていなければ動かない', () => {
  assert.deepEqual([nextOf([1, 3], -1, 1), nextOf([1, 3], 1, 1), nextOf([1, 3], 3, 1), nextOf([1, 3], 2, -1), nextOf([1, 3], 1, -1)], [1, 3, 1, 1, 3]);
  assert.equal(nextOf([], 0, 1), null);
});
test('移った行のある違いでは、元の場所でも移った先でも、行き先が分かる', () => {
  const fn = 'function tax(x) {\n  return x * 0.1;\n  // round later\n}\n', others = Array.from({ length: 8 }, (_, i) => `const v${i} = ${i};\n`).join('');
  const c = compare(fn + others + 'end = 1\n', others + fn + 'end = 2\n'), seen = c.merge.regions.map(g => moveAt(c, g.id)).filter(x => x !== null);
  assert.ok(seen.length >= 2); for (const x of seen) assert.deepEqual([x.left, x.right], [{ from: 0, to: 4 }, { from: 8, to: 12 }]);
  assert.equal(moveAt(c, -1), null); assert.equal(moveAt(compare('a\n', 'b\n'), 0), null);
});
