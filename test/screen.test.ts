// 画面の決まりのうち、画面がなくても確かめられるもの
import test from 'node:test';
import assert from 'node:assert/strict';
import { above, markSpan, regionClass, tone } from '../src/ui/adapter.ts';
import { headline, place, segments, tally } from '../src/ui/wording.ts';

const names = { local: 'main', remote: 'topic' };
const look = (x: object) => ({ at: 1, all: 3, kind: 'conflict', choice: 'none', state: 'open', touched: false, ...x }) as Parameters<typeof headline>[0];

test('未解決の競合は、結果では未解決の色、左右ではそれぞれの側の色になる', () => {
  assert.deepEqual((['local', 'result', 'remote'] as const).map(p => tone('conflict', 'none', p)), ['local', 'conflict', 'remote']);
});
test('選んだ後は、結果に選んだ側の色が残り、選ばなかった側の色は消える', () => {
  assert.deepEqual((['local', 'result', 'remote'] as const).map(p => tone('conflict', 'remote', p)), ['off', 'remote', 'remote']);
  assert.deepEqual((['local', 'result', 'remote'] as const).map(p => tone('conflict', 'localRemote', p)), ['local', 'other', 'remote']);
  assert.deepEqual((['local', 'result', 'remote'] as const).map(p => tone('conflict', 'edited', p)), ['off', 'other', 'off']);
});
test('自動で取り込んだ所は、取り込んだ側の色になる。左右で同じ変更は、どちらの側の色にもしない', () => {
  assert.equal(tone('local', 'none', 'result'), 'local'); assert.equal(tone('both', 'none', 'result'), 'other'); assert.equal(tone('local', 'remote', 'result'), 'remote');
});
test('状態の言葉は、何番目の競合かと、選んだ側の名前を示す', () => {
  assert.equal(headline(look({}), names), '競合 1 / 3　! 未解決');
  assert.equal(headline(look({ state: 'typed', touched: true }), names), '競合 1 / 3　! 未解決');
  assert.equal(headline(look({ state: 'done', choice: 'remote' }), names), '競合 1 / 3　✓ topic を採用');
  assert.equal(headline(look({ state: 'done', choice: 'localRemote', touched: true }), names), '競合 1 / 3　✓ 両方(main が先)・手直しあり');
  assert.equal(headline(look({ at: 0, kind: 'both', state: 'done' }), names), '自動で取り込んだ所　左右で同じ変更');
  assert.equal(headline(look({ at: 0, kind: 'local', state: 'done', choice: 'base' }), names), '自動で取り込んだ所　✓ 分岐前');
});
test('重なった塗り分けを、文字を変えずに切り分ける', () => {
  assert.deepEqual(segments('const a', [{ from: 0, to: 5, cls: 'k' }, { from: 3, to: 7, cls: 'w' }]), [{ text: 'con', cls: 'k' }, { text: 'st', cls: 'k w' }, { text: ' a', cls: 'w' }]);
  assert.deepEqual(segments('', []), []); assert.deepEqual(segments('ab', [{ from: 1, to: 1, cls: 'x' }]), [{ text: 'ab', cls: '' }]);
});
test('変わった文字の印は、前後の空白には付けない。空白だけの変更には付ける', () => {
  const mark = (from: number, to: number) => ({ line: 0, from, to, cut: false });
  assert.deepEqual(markSpan(mark(0, 5), '  if (x'), { from: 2, to: 4, cls: 'w' }); assert.deepEqual(markSpan(mark(0, 2), '  if'), { from: 0, to: 2, cls: 'w' });
  assert.deepEqual(markSpan({ line: 0, from: 3, to: 3, cut: true }, 'abc'), { from: 2, to: 3, cls: 'w-cut-end' });
});
test('履歴や確認の一覧でも、帯と同じ番号と名前で示す', () => {
  assert.equal(place(look({ at: 3 })), '競合 3'); assert.equal(place(look({ at: 0, kind: 'local' })), '自動で取り込んだ所');
});
test('移動した先の領域は真ん中に置き、長ければ始まりを上の近くに出す', () => {
  const g = (n: number) => ({ local: { from: 0, to: n }, remote: { from: 0, to: 2 } }) as Parameters<typeof above>[0], now = { from: 10, to: 12 };
  assert.equal(above(g(10), now, 40), 15); assert.equal(above(g(100), now, 40), 3); assert.equal(above(g(10), { from: 10, to: 10 }, 40), 25);
});
test('比較で除外した違いは、左右とも灰色にする', () => {
  const g = { id: 0, kind: 'remote', ignored: true } as Parameters<typeof regionClass>[0], at = { from: 1, to: 2 };
  assert.deepEqual((['local', 'remote'] as const).map(p => regionClass(g, 'none', p, at, false)), ['r-other', 'r-other']);
});
test('比較の件数は、今の位置と、除外した数を示す。すべて除外したときは、違いがないとは言わない', () => {
  assert.equal(tally(0, [], -1), '左右に違いはありません。');
  assert.match(tally(3, [0, 2], 2), /^違い 2 \/ 2.*除外 1/);
  assert.match(tally(2, [], -1), /除外した行だけ.*除外 2/);
  assert.doesNotMatch(tally(2, [0, 1], 0), /除外/);
});
