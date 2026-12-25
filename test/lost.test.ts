import test from 'node:test';
import assert from 'node:assert/strict';
import { merge3 } from '../src/core/merge.ts';
import { findLost } from '../src/core/lost.ts';
import { mapSpans } from '../tools/map-spans.ts';

const check = (b: string, l: string, r: string, out: string) => {
  const m = merge3(b, l, r), res = out.split('\n');
  return findLost(m, res, mapSpans(m.result, res, m.regions.map(g => g.result))).map(x => `${x.side} ${x.kind} ${x.text}`);
};
const base = 'one\ntwo\nthree\nfour\nfive\nsix\nseven';

test('自動マージの結果そのままなら警告しない', () => {
  assert.deepEqual(check(base, base.replace('two', 'TWO'), base.replace('six', 'SIX'), base.replace('two', 'TWO').replace('six', 'SIX')), []);
});
test('取り込んだ変更を消すと警告する', () => {
  assert.deepEqual(check(base, base.replace('two', 'TWO'), base.replace('six', 'SIX'), base.replace('two', 'TWO')), ['remote added SIX', 'remote removed six']);
});
test('消したはずの行が残っていると警告する', () => {
  assert.deepEqual(check(base, base.replace('two\n', ''), base.replace('six', 'SIX'), base.replace('six', 'SIX')), ['local removed two']);
});
test('両側の変更を1行にまとめたら警告しない', () => {
  assert.deepEqual(check('a\nrun(x)\nz', 'a\nrun(x, y)\nz', 'a\nstart(x)\nz', 'a\nstart(x, y)\nz'), []);
});
test('競合で片側の変更が抜けたら警告する', () => {
  assert.deepEqual(check('a\nrun(x)\nz', 'a\nrun(x)\nlog(x)\nz', 'a\nstart(x)\nz', 'a\nstart(x)\nz'), ['local added log(x)']);
});
test('別の場所へ移した行と、字下げの変更は警告しない', () => {
  assert.deepEqual(check(base, base.replace('two', 'two\nnew line'), base.replace('six', 'SIX'), base.replace('six', 'SIX') + '\n    new  line'), []);
});
test('同じ行がほかで増えていても、抜けた行に気づく', () => {
  const r = base.replace('one', 'one\n@Old').replace('six', 'six\n@Old');
  assert.deepEqual(check(base, base.replace('three', 'THREE'), r, base.replace('three', 'THREE').replace('six', 'six\n@Old')), ['remote added @Old']);
});
test('消した行と同じ行が近くに増えただけなら警告しない', () => {
  const b = 'a\n@Test\nold()\nb\nc\nd', l = 'a\nb\nc\nd', r = b.replace(/d$/, 'D');
  assert.deepEqual(check(b, l, r, 'a\nb\n@Test\nfresh()\nc\nD'), []);
});
test('範囲の移し替え: 変更がなければ同じ範囲になる', () => {
  const x = base.split('\n'), s = [{ from: 1, to: 3 }, { from: 4, to: 4 }];
  assert.deepEqual(mapSpans(x, x, s), s);
  assert.deepEqual(mapSpans(x, ['zero', ...x], s), [{ from: 2, to: 4 }, { from: 5, to: 5 }]);
});
test('解いた人が名前を伸ばして取り込んだ行は警告しない', () => {
  for (const [side, out] of [['run(a, ref_format, 1)', 'run(a, ref_format_uri, 1)'], ['export DEFAULT_REF_FORMAT=x', 'export DEFAULT_REF_STORAGE_FORMAT=x'], ['grep "large" err', 'test_grep "large" err'], ['@AutoconfigureWebServer now', '@AutoConfigureWebServer now']] as const) {
    assert.deepEqual(check('a\nz', `a\n${side}\nz`, 'a\nother()\nz', `a\nother()\n${out}\nz`), [], side);
  }
});
test('名前を元に戻した行、別の名前にした行、語の一部が似ているだけの行は警告する', () => {
  // 左が foo_new を foo に直した。結果が元の名前のままなら、直しが抜けている
  assert.deepEqual(check('a\ncall(foo_new, 1)\nz', 'a\ncall(foo, 1)\nz', 'a\ncall(foo_new, 1)\nmore()\nz', 'a\ncall(foo_new, 1)\nmore()\nz'), ['local added call(foo, 1)', 'local removed call(foo_new, 1)']);
  for (const out of ['send(path)', 'send(filename)']) assert.deepEqual(check('a\nz', 'a\nsend(name)\nz', 'a\nother()\nz', `a\nother()\n${out}\nz`), ['local added send(name)'], out);
});
test('似た行を同じ側も持っていれば、言い換えではなく別の行として、抜けに気づく', () => {
  const l = 'a\nimport io.File;\nimport io.FileNotFoundException;\nz';
  assert.deepEqual(check('a\nz', l, 'a\nimport io.List;\nz', 'a\nimport io.FileNotFoundException;\nimport io.List;\nz'), ['local added import io.File;']);
});
test('調べ直しても、元のファイルは、警告に出す行のほかは読み直さない。結果は初めて調べたときと同じ', () => {
  const l = base.replace('two', 'TWO').replace('five\n', ''), r = base.replace('two', 'Two').replace('six', 'SIX\nnew'), fresh = () => merge3(base, l, r), m = fresh(), spans = m.regions.map(g => g.result);
  const reads: PropertyKey[] = [], watch = (all: string[]) => new Proxy(all, { get(x, k) { reads.push(k); return Reflect.get(x, k); } });
  for (const k of ['base', 'local', 'remote', 'result'] as const) m[k] = watch(m[k]);
  findLost(m, fresh().result, spans); reads.length = 0;
  const again = findLost(m, fresh().result, spans); assert.equal(reads.length, again.length); assert.deepEqual(again, findLost(fresh(), fresh().result, spans));
  // 結果や調べる側が変わっても、毎回初めから調べたのと同じになる
  const out = fresh().result.map(x => x === 'SIX' ? 'six' : x);
  for (const sides of [['local'], ['remote'], ['local', 'remote']] as const) { const got = findLost(m, out, spans, () => sides); assert.deepEqual(got, findLost(fresh(), out, spans, () => sides)); assert.ok(got.length); }
});
