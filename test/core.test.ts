import test from 'node:test';
import assert from 'node:assert/strict';
import { diffLines } from '../src/core/diff.ts';
import { merge3 } from '../src/core/merge.ts';

const apply = (a: string[], b: string[]) => {
  const out: string[] = []; let p = 0;
  for (const c of diffLines(a, b)) { out.push(...a.slice(p, c.a0), ...b.slice(c.b0, c.b1)); p = c.a1; }
  return out.concat(a.slice(p));
};
let seed = 7;
const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
const mutate = (a: string[], n: number) => { const x = a.slice(); for (let i = 0; i < n; i++) x.splice(rnd(x.length + 1), rnd(3), ...Array.from({ length: rnd(3) }, () => 'v' + rnd(6))); return x; };

test('差分を当てると必ず相手の内容になる(乱数 3000 件)', () => {
  for (let i = 0; i < 3000; i++) {
    const a = Array.from({ length: rnd(20) }, () => 'v' + rnd(6)), b = mutate(a, rnd(6));
    assert.deepEqual(apply(a, b), b);
  }
});
test('違いが多いときも、必ず相手の内容になる', () => {
  const size = 30000, word = (i: number) => i % 3 === 0 ? '' : i % 3 === 1 ? 'msgstr ""' : 'line ' + i;
  const a = Array.from({ length: size }, (_, i) => word(i));
  const cases: Record<string, string[]> = {
    '4割を書き換え': a.map((x, i) => i % 5 < 2 ? 'new ' + i : x),
    '並べ替え': [...a.slice(size / 2), ...a.slice(0, size / 2)],
    '目印なし': a.map((_, i) => 'r' + (Math.imul(i, 7919) % 13)),
    '共通なし': a.map((_, i) => 'z' + i),
  };
  const c = a.map((_, i) => 'r' + (Math.imul(i, 104729) % 11));
  for (const [name, b] of Object.entries(cases)) {
    const from = name === '目印なし' ? c : a;
    assert.deepEqual(apply(from, b), b, name);
  }
});
test('領域の範囲を差し替えると左右それぞれの全文に戻る(乱数 3000 件)', () => {
  for (let i = 0; i < 3000; i++) {
    const b = Array.from({ length: 1 + rnd(20) }, () => 'v' + rnd(6)), l = mutate(b, rnd(4)), r = mutate(b, rnd(4));
    if (!l.length) l.push('x'); if (!r.length) r.push('y');
    const m = merge3(b.join('\n'), l.join('\n'), r.join('\n'));
    for (const side of ['local', 'remote'] as const) {
      const out: string[] = []; let p = 0;
      for (const g of m.regions) { out.push(...m.base.slice(p, g.base.from), ...m[side].slice(g[side].from, g[side].to)); p = g.base.to; }
      assert.deepEqual(out.concat(m.base.slice(p)), m[side]);
    }
    for (const g of m.regions) if (g.kind === 'conflict') assert.deepEqual(m.result.slice(g.result.from, g.result.to), m.base.slice(g.base.from, g.base.to));
  }
});
test('片側だけの変更は取り込み、重なる変更は競合にする', () => {
  const m = merge3('a\nb\nc\nd\ne', 'A\nb\nc\nX\ne', 'a\nb\nc\nY\ne');
  assert.deepEqual(m.regions.map(r => r.kind), ['local', 'conflict']);
  assert.deepEqual(m.result, ['A', 'b', 'c', 'd', 'e']);
});
test('共通の元がないときは、違う所をすべて競合にし、共通の行はそのまま使う', () => {
  const l = 'h1\nh2\nh3\nL\nt1\nt2\nt3\n', r = 'h1\nh2\nh3\nR1\nR2\nt1\nt2\nt3\nonlyR\n', m = merge3('', l, r);
  assert.ok(m.noBase); assert.deepEqual(m.regions.map(g => [g.kind, m.local.slice(g.local.from, g.local.to), m.remote.slice(g.remote.from, g.remote.to)]), [['conflict', ['L'], ['R1', 'R2']], ['conflict', [], ['onlyR']]]);
  assert.deepEqual(m.result, ['h1', 'h2', 'h3', 't1', 't2', 't3', '']);
  assert.deepEqual(merge3('', 'a\n', 'b\n').regions.map(g => g.kind), ['conflict']);
  assert.deepEqual(merge3('', 'a\nb\n', 'a\nb\n').regions, []);
  for (const [x, y] of [['', 'a\n'], ['a\n', '']] as const) assert.ok(!merge3('', x, y).regions.some(g => g.kind === 'conflict'));
});
test('同じ塊を両側が追加したら、前後の行が似ていても二重に取り込まない', () => {
  const b = 'if\na\nfi\n\nend\n', add = 'if\nnew\nfi\n\n';
  const l = add + b, r = 'if\nnew\nfi\n\n' + b.replace('end', 'END');
  assert.deepEqual(merge3(b, l, r).result.join('\n'), r);
  let conflicts = 0;
  for (let i = 0; i < 3000; i++) {
    const x = Array.from({ length: 4 + rnd(10) }, () => 'v' + rnd(3)), at = rnd(x.length + 1), both = [...x.slice(0, at), 'v' + rnd(3), 'n', 'v' + rnd(3), ...x.slice(at)];
    const m = merge3([...x, 'p', 'q', 'z'].join('\n'), [...both, 'p', 'q', 'z'].join('\n'), [...both, 'p', 'q', 'Z'].join('\n'));
    if (m.regions.some(g => g.kind === 'conflict')) conflicts++; else assert.deepEqual(m.result, [...both, 'p', 'q', 'Z']);
  }
  // 似た行ばかりだと差分の取り方が左右で変わり、競合になることはある。黙って違う結果になってはならない
  assert.ok(conflicts < 3000);
});
test('共通の元がなく、同じ行が長く続く大きいファイルでも開ける', () => {
  const l = Array.from({ length: 200000 }, (_, i) => 'v' + i), m = merge3('', l.join('\n') + '\n', [...l, 'x'].join('\n') + '\n');
  assert.deepEqual([m.regions.length, m.result.length], [1, 200001]);
});
