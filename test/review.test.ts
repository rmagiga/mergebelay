import test from 'node:test';
import assert from 'node:assert/strict';
import { merge3, type Choice } from '../src/core/merge.ts';
import { findMarkers, Review } from '../src/core/review.ts';
import { replacement } from '../src/core/choice.ts';
import { follow, lineSpans, place, type Place } from '../src/core/track.ts';

/** 画面なしで、選択と編集をアプリと同じ計算で行う */
function open(b: string, l: string, r: string) {
  const m = merge3(b, l, r), review = new Review(m); let text = m.result.join('\n');
  const pos = (line: number) => m.result.slice(0, line).reduce((n, x) => n + x.length + 1, 0), start = (p: number) => !p || text[p - 1] === '\n';
  let at: Place[] = m.regions.map(g => ({ id: g.id, from: pos(g.result.from), to: pos(g.result.to), choice: 'none' }));
  const apply = (edits: { from: number; to: number; insert: string }[], sets: Place[]) => {
    for (const e of [...edits].reverse()) text = text.slice(0, e.from) + e.insert + text.slice(e.to);
    at = follow(at, edits.map(e => ({ from: e.from, to: e.to, size: e.insert.length })), sets, start); check();
  };
  const check = () => review.update(text.split('\n'), lineSpans(at, p => ({ line: text.slice(0, p).split('\n').length - 1, start: start(p) })));
  check();
  return {
    m, review, text: () => text,
    choose: (id: number, choice: Choice) => { const p = place(at, [{ id, text: replacement(m, id, choice), choice }], start); apply(p.edits, p.sets); },
    edit: (from: string, to: string) => { const i = text.indexOf(from); assert.ok(i >= 0, from); apply([{ from: i, to: i + from.length, insert: to }], []); },
    spots: () => review.spots(lineSpans(at, p => ({ line: text.slice(0, p).split('\n').length - 1, start: start(p) }))).map(x => `${x.region} ${x.line} ${x.lost ? '消えた' : '印'}`),
    list: () => review.open().map(w => `${w.region} ${w.side ?? '印'} ${w.lost.map(x => `${x.kind} ${x.text}`).join(' / ') || w.text}`),
  };
}
const base = 'a\none()\nb\ntwo()\nc\nthree()\nd\n', local = base.replace('one()', 'one(left)').replace('three()', 'three(left)'), remote = base.replace('two()', 'two(right)').replace('three()', 'three(right)');

test('開いたときも、左右を選んだだけでも警告しない', () => {
  const e = open(base, local, remote); assert.deepEqual(e.list(), []);
  for (const c of ['local', 'remote', 'base', 'empty', 'localRemote', 'remoteLocal'] as const) { e.choose(2, c); assert.deepEqual(e.list(), [], c); }
});
test('取り込まれた変更を手で消すと警告し、元に戻すと消える', () => {
  const e = open(base, local, remote); e.edit('two(right)', 'two()'); assert.deepEqual(e.list(), ['1 remote added two(right) / removed two()']);
  e.edit('two()', 'two(right)'); assert.deepEqual(e.list(), []);
});
test('手で解いた競合で片側が抜けると警告し、両方入っていれば警告しない', () => {
  const e = open(base, local, remote); e.edit('three()', 'three(left)'); e.choose(2, 'edited'); assert.deepEqual(e.list(), ['2 remote added three(right)']);
  e.edit('three(left)', 'three(left, right)'); assert.deepEqual(e.list(), []);
});
test('片側を選んだ後の編集では、選んだ側だけを調べる', () => {
  const e = open(base, local, remote); e.choose(2, 'local'); e.edit('three(left)', 'three(left) // 補足'); assert.deepEqual(e.list(), []);
  e.edit('three(left) // 補足', 'other()'); assert.deepEqual(e.list(), ['2 local added three(left)']);
});
test('自動で取り込んだ所をわざと元に戻す選択は、警告しない', () => {
  const e = open(base, local, remote); e.choose(0, 'base'); e.choose(1, 'empty'); assert.deepEqual(e.list(), []);
  assert.deepEqual(e.review.autos.map(a => [a.region, a.kind, a.choice]), [[0, 'local', 'base'], [1, 'remote', 'empty']]);
});
test('確認済みにした後で中身が変わると、未確認に戻る', () => {
  const e = open(base, local, remote), auto = e.review.unseen(); assert.equal(auto.length, 2);
  e.review.confirm(auto.map(a => a.key)); assert.equal(e.review.unseen().length, 0);
  e.edit('two(right)', 'two()'); assert.deepEqual(e.review.unseen().map(a => a.region), [1]);
  e.review.confirm(e.review.open().map(w => w.key)); assert.deepEqual(e.list(), []);
  e.edit('two()', 'two(x)'); e.review.confirm(e.review.open().map(w => w.key)); assert.deepEqual(e.list(), []);
  // 足りない行は同じでも、中身が変われば確かめ直してもらう
  e.edit('two(x)', 'two(y)'); assert.equal(e.review.open().length, 1); e.edit('two(y)', 'two(x)');
  e.edit('two(x)', 'two(right)'); assert.equal(e.review.unseen().length, 0);
});
test('離れた所の編集では、確認済みのままにする', () => {
  const e = open(base, local, remote); e.edit('two(right)', 'two()'); e.review.confirm([...e.review.open(), ...e.review.unseen()].map(x => x.key));
  e.edit('a\n', '先頭\na\n'); assert.equal(e.review.open().length + e.review.unseen().length, 0); assert.equal(e.review.autos[1]!.line, 4);
});
test('片側ごとに、まとめて確認済みにできる', () => {
  const e = open(base, local, remote); e.edit('one(left)', 'one()'); e.edit('two(right)', 'two()');
  e.review.confirm(e.review.open('remote').map(w => w.key)); assert.deepEqual(e.review.open().map(w => w.side), ['local']);
});
test('残った競合の印を知らせ、元からある行や見出しの下線は数えない', () => {
  const m = merge3(base, local, remote), at = (...x: string[]) => findMarkers(m, x);
  assert.deepEqual(at('a', '<<<<<<< HEAD', 'x', '||||||| abc', '=======', 'y', '>>>>>>> topic'), [1, 3, 4, 6]);
  assert.deepEqual(at('見出し', '======='), []); assert.deepEqual(at('<<<<<<<<< 長い', ' <<<<<<< 字下げ', 'x <<<<<<< y'), []);
  const doc = 'a\n<<<<<<< 例\n=======\n>>>>>>> 例\nb\n'; assert.deepEqual(findMarkers(merge3(doc, doc + 'c\n', doc), doc.split('\n')), []);
  const e = open(base, local, remote); e.edit('a\n', 'a\n>>>>>>> topic\n'); assert.deepEqual(e.list(), ['-1 印 >>>>>>> topic']); e.review.confirm(e.review.open().map(w => w.key)); assert.deepEqual(e.list(), []);
  e.edit('b\n', 'b\n>>>>>>> topic\n'); assert.equal(e.list().length, 1);
});
test('一覧に、変わった行の例と行数が入る', () => {
  const e = open('a\nx\ny\nb\nc\n', 'a\nb\nc\n', 'a\nx\ny\nb\nnew\nc\n').review.autos;
  assert.deepEqual(e.map(a => [a.kind, a.before, a.after, a.text]), [['local', 2, 0, 'x'], ['remote', 0, 1, 'new']]);
});
test('わざと戻した変更に気づく(乱数 500 件)', () => {
  let seed = 3; const rnd = (n: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) >>> 12) % n;
  for (let i = 0; i < 500; i++) {
    const n = 20 + rnd(30), b = Array.from({ length: n }, (_, k) => `line${k}(${rnd(99)})`), l = [...b], r = [...b];
    for (let k = 2; k < n - 2; k += 4) { const s = rnd(2) ? l : r, v = rnd(3); s[k] = v === 0 ? `new${k}()` : v === 1 ? `${s[k]}\nextra${k}()` : '-'; }
    const t = (x: string[]) => x.filter(y => y !== '-').join('\n') + '\n', e = open(t(b), t(l), t(r)), g = e.m.regions[rnd(e.m.regions.length)]!, text = (x: string[], s: { from: number; to: number }) => x.slice(s.from, s.to).map(y => y + '\n').join('');
    assert.deepEqual(e.list(), []); const was = text(e.m.result, g.result), back = text(e.m.base, g.base);
    if (was) e.edit(was, back); else { const next = e.m.result[g.result.from]! + '\n'; e.edit(next, back + next); }
    assert.ok(e.review.open().length, `${i}: ${JSON.stringify([was, back])}`);
  }
});
test('5万行でも、自動で取り込んだ所をすべて見つける', () => {
  const b = Array.from({ length: 50000 }, (_, i) => `const value${i} = ${i};`), l = b.map((x, i) => i % 20 ? x : x + ' // L'), r = b.map((x, i) => i % 20 === 10 ? x + ' // R' : x);
  const m = merge3(b.join('\n') + '\n', l.join('\n') + '\n', r.join('\n') + '\n'), v = new Review(m), st = m.regions.map(g => ({ id: g.id, ...g.result, choice: 'none' as Choice }));
  v.update(m.result, st); assert.equal(v.autos.length, 5000);
});
test('行が減る取り込みと、競合の近くの取り込みを、理由を付けて先に並べる。同じ重さはファイルの順', () => {
  const far = (p: string) => Array.from({ length: 5 }, (_, i) => `${p}${i}\n`).join('');
  // 離れた追加、離れた削除、競合の近くの追加、競合、競合の近くの削除
  const b = `a\n${far('p')}del1\n${far('q')}near\nk\nx\nk2\ndel2\n${far('r')}end\n`;
  const l = b.replace('a\n', 'a\nadd1\n').replace('del1\n', '').replace('near\n', 'near\nadd2\n').replace('x\n', 'x左\n').replace('del2\n', '');
  const e = open(b, l, b.replace('x\n', 'x右\n'));
  assert.deepEqual(e.review.autos.map(a => [a.text, a.care]), [
    ['del2', ['fewer', 'near']],
    ['del1', ['fewer']],
    ['add2', ['near']],
    ['add1', []],
  ]);
});

test('概観に出す警告は、確認していないものだけ。同じ領域の左右は1つにまとめ、今の位置を示す', () => {
  const e = open(base, local, remote); assert.deepEqual(e.spots(), []);
  e.edit('three()', 'x'); e.choose(2, 'edited'); e.edit('two(right)', 'two()');
  assert.deepEqual(e.list().map(x => x.split(' ').slice(0, 2).join(' ')), ['1 remote', '2 local', '2 remote']);
  assert.deepEqual(e.spots(), ['1 3 消えた', '2 5 消えた']);
  e.edit('a', 'a\n<<<<<<< x'); assert.deepEqual(e.spots(), ['1 4 消えた', '2 6 消えた', '-1 1 印']);
  e.review.confirm(e.review.open().map(w => w.key)); assert.deepEqual(e.spots(), []);
});
