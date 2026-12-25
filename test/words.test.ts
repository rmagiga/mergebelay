import test from 'node:test';
import assert from 'node:assert/strict';
import { diffLines } from '../src/core/diff.ts';
import { merge3 } from '../src/core/merge.ts';
import { mergeMoves, movedAt } from '../src/core/moves.ts';
import { changed, resultMarker, resultMarks, spaceOnly, wordMarks } from '../src/core/words.ts';

/** 変わった文字を [ ]、消えた位置を | で示す */
const show = (a: string, b: string) => {
  const lines = b.split('\n');
  for (const k of changed(a.split('\n'), lines).reverse()) { const t = lines[k.line]!; lines[k.line] = k.cut ? t.slice(0, k.from) + '|' + t.slice(k.from) : `${t.slice(0, k.from)}[${t.slice(k.from, k.to)}]${t.slice(k.to)}`; }
  return lines.join('\n');
};
test('変わった単語や文字だけに印を付ける', () => {
  assert.equal(show('const total = sum(a, b);', 'const total = sum(a, c);'), 'const total = sum(a, [c]);');
  assert.equal(show('税込みの金額を返す', '税抜きの金額を返す'), '税[抜]きの金額を返す'.replace('[抜]き', '[抜き]'));
  assert.equal(show('f(a, b, c)', 'f(a, c)'), 'f(a, |c)');
  assert.equal(show('if (x) return;', 'if (x)'), 'if (x)|');
  assert.equal(show('call(one two)', 'call(three four)'), 'call([three four])');
});
test('変わっていない行や、まったく違う行には印を付けない', () => {
  assert.equal(show('a b c', 'a b c'), 'a b c');
  assert.equal(show('return first;', 'throw new Error("x")'), 'throw new Error("x")');
  assert.equal(show('same line here\nold text', 'same line here\nadded entirely\nold text'), 'same line here\nadded entirely\nold text');
});
test('字下げの変更を示し、絵文字や濁点の途中で切らない', () => {
  assert.equal(show('  run();', '    run();'), '[    ]run();');
  for (const [a, b] of [['印 👨‍👩‍👧 です', '印 👨‍👩‍👦 です'], ['か\u3099ある', 'き\u3099ある'], ['顔 👍 です', '顔 👍🏽 です']] as const) for (const k of changed([a], [b])) for (const p of [k.from, k.to]) assert.ok(p === b.length || !/[\p{M}\u200d\u{1f3fb}-\u{1f3ff}\udc00-\udfff]/u.test(b.slice(p, p + 1)), `${b} ${p}`);
  assert.equal(show('家族の印は 👨‍👩‍👧 です', '家族の印は 👨‍👩‍👦 です'), '家族の印は [👨‍👩‍👦] です');
});
test('印は必ず行の中に収まり、順に並ぶ(乱数 2000 件)', () => {
  let seed = 5; const rnd = (n: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) >>> 12) % n;
  const word = () => ['foo', 'bar', ' ', '  ', '(', ')', '日', '本', '🙂', '\n', '\n', 'x1'][rnd(12)]!, text = () => Array.from({ length: rnd(30) }, word).join('').split('\n');
  for (let i = 0; i < 2000; i++) {
    const a = text(), b = text(); let line = 0, pos = 0;
    for (const k of changed(a, b)) { if (k.line !== line) { line = k.line; pos = 0; } assert.ok(k.from >= pos && k.to <= b[k.line]!.length && (k.cut ? k.from === k.to && b[k.line] !== '' : k.to > k.from)); pos = k.to; }
  }
});
test('共通の元がなければ、左右を比べる', () => {
  const m = wordMarks(merge3('', 'let a = 1;\n', 'let a = 2;\n'));
  assert.deepEqual([m.local, m.remote], [[{ line: 0, from: 8, to: 9, cut: false }], [{ line: 0, from: 8, to: 9, cut: false }]]);
});
test('大きいファイルでも、変わった単語を見つける', () => {
  const b = Array.from({ length: 50000 }, (_, i) => `const value${i} = compute(${i}, "text");`), l = b.map((x, i) => i % 10 ? x : x.replace('text', 'left')), r = b.map((x, i) => i % 15 ? x : x.replace('compute', 'other'));
  const m = merge3(b.join('\n'), l.join('\n'), r.join('\n')); assert.ok(wordMarks(m).local.length >= 5000);
});
test('結果の列では、今の中身を元の行と比べて印を付ける。行番号は結果の全体での番号', () => {
  const m = merge3('a\nrate = 1\nz\n', 'a\nrate = 2\nz\n', 'a\nrate = 3\nz\n');
  const now = [{ id: 0, from: 2, to: 3, choice: 'local' as const }];
  assert.deepEqual(resultMarks(m, now, ['a', 'added', 'rate = 2', 'z']), [{ line: 2, from: 7, to: 8, cut: false }]);
  assert.deepEqual(resultMarks(m, now, ['a', 'added', 'rate = 1', 'z']), []);
});
test('結果の印は、中身が変わった領域だけ調べ直す。位置がずれただけなら、行番号だけを直す', () => {
  const m = merge3('p = 1\na\nq = 1\nz\n', 'p = 2\na\nq = 2\nz\n', 'p = 3\na\nq = 3\nz\n'), read = new Set<string>();
  m.base = new Proxy(m.base, { get(all, k) { if (typeof k === 'string' && /^\d+$/.test(k)) read.add(k); return Reflect.get(all, k); } });
  const marks = resultMarker(m), at = (a: number, b: number) => [{ id: 0, from: a, to: a + 1 }, { id: 1, from: b, to: b + 1 }];
  const run = (now: ReturnType<typeof at>, lines: string[], loose = false) => { read.clear(); const got = marks(now, lines, loose), seen = [...read]; assert.deepEqual(got, resultMarks(m, now, lines, loose)); return seen; };
  assert.deepEqual(run(at(0, 2), ['p = 2', 'a', 'q = 2', 'z']), ['0', '2']);
  assert.deepEqual(run(at(0, 2), ['p = 2', 'a', 'q = 5', 'z']), ['2']);
  assert.deepEqual(run(at(1, 4), ['new', 'p = 2', 'a', 'new', 'q = 5', 'z']), []);
  // 空白の扱いを変えたら、すべて調べ直す
  assert.deepEqual(run(at(0, 2), ['p = 2', 'a', 'q = 5', 'z'], true), ['0', '2']);
});
test('空白を無視すると、字下げや空白だけの違いには印を付けず、ほかの変更は示す', () => {
  const loose = (a: string, b: string) => changed(a.split('\n'), b.split('\n'), true);
  assert.deepEqual(loose('  run();', '    run( );'), []);
  assert.deepEqual(loose('f(a, b)', 'f(a,\n    b)'), []);
  assert.deepEqual(loose('  x = 1;', '    x = 2;'), [{ line: 0, from: 8, to: 9, cut: false }]);
  assert.deepEqual(loose('f(a, b, c)', 'f(a, c)'), [{ line: 0, from: 4, to: 4, cut: true }]);
  // 空白をなくして別の言葉になる違いは、残す
  assert.notDeepEqual(loose('total = sum; return a', 'total = sum; returna'), []);
  const m = merge3('a\nx = 1\nz\n', 'a\n  x = 1\nz\n', 'a\nx = 2\nz\n');
  assert.deepEqual(wordMarks(m, true).local, []); assert.equal(wordMarks(m).local.length, 1);
  assert.deepEqual(resultMarks(m, [{ id: 0, from: 1, to: 2 }], ['a', '  x = 1', 'z'], true), []);
});
test('競合のうち、どちらの違いが空白だけかを分ける', () => {
  const kind = (b: string, l: string, r: string) => spaceOnly(merge3(b, l, r), 0);
  assert.equal(kind('a\nx = 1\nz\n', 'a\n  x = 1\nz\n', 'a\nx = 2\nz\n'), 'local');
  assert.equal(kind('a\nx = 1\nz\n', 'a\nx = 2\nz\n', 'a\nx  =  1\nz\n'), 'remote');
  assert.equal(kind('a\nx = 1\nz\n', 'a\n  x = 2\nz\n', 'a\n    x = 2\nz\n'), 'between');
  assert.equal(kind('a\nx = 1\nz\n', 'a\nx = 2\nz\n', 'a\nx = 3\nz\n'), null);
  // 競合でない所は調べない。元がなければ、左右の違いだけを見る
  assert.equal(kind('a\nx = 1\nz\n', 'a\n  x = 1\nz\n', 'a\nx = 1\nz\n'), null);
  assert.equal(kind('', '  x\n', 'x\n'), 'between');
});
const fn = 'function tax(x) {\n  return x * 0.1;\n  // round later\n}\n', rest = 'const a = 1;\nconst b = 2;\nconst c = 3;\nconst d = 4;\nconst e = 5;\n';
test('片側が移したまとまりは、元の場所でも移った先でも分かる。移った行には行ごとの印を付ける', () => {
  const m = merge3(fn + rest, rest + fn, fn.replace('0.1', '0.2') + rest), moves = mergeMoves(m), at = m.regions.map(g => movedAt(m, moves, g.id));
  const whole = { side: 'local', base: { from: 0, to: 4 }, to: { from: 5, to: 9 } };
  assert.deepEqual(at, [{ ...whole, out: true }, { ...whole, out: false }]);
  const k = wordMarks(m); assert.deepEqual([k.local.filter(x => x.moved).map(x => x.line), k.remote.some(x => x.moved)], [[5, 6, 7, 8], false]);
});
test('移動は1回だけ調べ、マージで求めた差分を使い回す', () => {
  const m = merge3(fn + rest, rest + fn, fn.replace('0.1', '0.2') + rest);
  assert.deepEqual(m.changes, { local: diffLines(m.base, m.local), remote: diffLines(m.base, m.remote) });
  assert.equal(mergeMoves(m), mergeMoves(m));
});
test('共通の元がないときは、移動を調べない', () => {
  assert.deepEqual(mergeMoves(merge3('', fn + rest, rest + fn)), { local: [], remote: [] });
});
