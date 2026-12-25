// 移動、選択、行の横のボタン
import test from 'node:test';
import assert from 'node:assert/strict';
import { composed } from '../src/core/choice.ts';
import type { Choice } from '../src/core/merge.ts';
import { MemoryHost, open } from './work.ts';

const base = 'a\n1\nb\n2\nc\n3\nd\n4\ne\n', l = base.replace('1', 'L').replace('2', 'L').replace('3', 'L').replace('4', 'L'), r = base.replace('1', 'R').replace('3', 'R').replace('4', 'R');
/** 競合は 0、2、3 番。1 番は左だけの変更。current はまだ対象を選んでいない状態から始める */
const make = async (b: string, l: string, r: string) => { const x = await open(new MemoryHost(b, l, r)); x.work.current = -1; return { s: x.work, ed: x.ed, at: (id: number) => x.ed.states()[id]!.choice }; };

test('移動は競合だけを回り、解決済みを飛ばし、端でつながる', async () => {
  const { s } = await make(base, l, r); assert.deepEqual(s.conflicts, [0, 2, 3]);
  const go = (d: 1 | -1) => { s.move(d); return s.current; };
  assert.deepEqual([go(1), go(1), go(1), go(1), go(-1)], [0, 2, 3, 0, 3]);
  s.go(2); s.pick('local'); assert.deepEqual([go(1), go(1), go(1), go(-1)], [3, 0, 3, 0]);
  s.pickRest('remote'); assert.deepEqual([go(1), go(1)], [2, 3]);
});
test('残りの数と、押せるボタンを正しく示す', async () => {
  const { s, ed, at } = await make(base, l, r);
  assert.equal(s.rest().length, 3); assert.equal(s.current, -1);
  s.pick('local'); assert.ok(ed.states().every(x => x.choice === 'none'));
  s.move(1); s.pick('localRemote'); assert.equal(s.rest().length, 2); assert.deepEqual([s.look(0).at, s.look(0).all, s.look(0).state], [1, 3, 'done']);
  s.pickRest('local'); assert.deepEqual([0, 1, 2, 3].map(at), ['localRemote', 'none', 'local', 'local']); assert.equal(s.rest().length, 0);
  s.pickRest('remote'); assert.deepEqual([0, 1, 2, 3].map(at), ['localRemote', 'none', 'local', 'local']);
  s.pick('none'); assert.equal(s.rest().length, 1);
});
test('帯からの操作は、その領域を今の対象にする。画面は動かさない', async () => {
  const { s, ed, at } = await make(base, l, r);
  s.act(2, 'takeRemote'); assert.equal(s.current, 2); assert.equal(ed.marked, 2); assert.notEqual(ed.shown, 2); s.act(1, 'takeRemote'); assert.equal(s.current, 1); assert.deepEqual([at(2), at(1)], ['remote', 'remote']);
  s.act(0, 'empty'); assert.equal(at(0), 'empty');
});
test('競合がなければすぐ保存でき、共通の元がなければ「元のまま」は選べない', async () => {
  const a = await make(base, l, base); a.s.move(1); assert.equal(a.s.conflicts.length, 0); assert.equal(a.s.rest().length, 0);
  const b = await make('', 'x\n', 'y\n'); b.s.move(1); b.s.pick('base'); assert.equal(b.at(0), 'none');
});
test('追加は、今の中身に合わせて両方を並べ、同じ側を二重に足さない', async () => {
  const add = async (first: Choice | null, a: 'addLocal' | 'addRemote', id = 0) => { const { s, ed, at } = await make(base, l, r); s.go(id); if (first) s.pick(first); s.act(id, a); const p = ed.places()[id]!; return [at(id), ed.text().slice(p.from, p.to)]; };
  assert.deepEqual([await add(null, 'addLocal'), await add('empty', 'addRemote')], [['local', 'L\n'], ['remote', 'R\n']]);
  assert.deepEqual([await add('local', 'addRemote'), await add('remote', 'addLocal')], [['localRemote', 'L\nR\n'], ['remoteLocal', 'R\nL\n']]);
  assert.deepEqual([await add('local', 'addLocal'), await add('localRemote', 'addRemote')], [['local', 'L\n'], ['localRemote', 'L\nR\n']]);
  assert.deepEqual([await add('edited', 'addRemote'), await add('base', 'addLocal')], [['edited', '1\nR\n'], ['edited', '1\nL\n']]);
  // 1番は左だけが変えた所。左はもう入っている
  assert.deepEqual([await add(null, 'addLocal', 1), await add(null, 'addRemote', 1)], [['none', 'L\n'], ['localRemote', 'L\n2\n']]);
});
test('すべての変更を回る移動では、自動で取り込んだ所も選び直せる', async () => {
  const { s, at } = await make(base, l, r), seen: number[] = [];
  for (let i = 0; i < 5; i++) { s.step(1); seen.push(s.current); } assert.deepEqual(seen, [0, 1, 2, 3, 0]);
  s.step(1); assert.deepEqual([s.current, s.look(1).at, s.look(1).kind], [1, 0, 'local']); s.pick('remote'); assert.equal(at(1), 'remote'); assert.equal(s.rest().length, 3);
  s.move(1); assert.equal(s.current, 2); s.step(-1); assert.equal(s.current, 1);
});
test('選んだ行だけを、左右の順か右を先にして結果に入れ、解決にする', async () => {
  const x = await open(new MemoryHost('a\nx\nz\n', 'a\nl1\nl2\nz\n', 'a\nr1\nr2\nz\n'));
  assert.equal(composed(x.work.merge, 0, new Set([1]), new Set([0]), false), 'l2\nr1\n');
  assert.equal(composed(x.work.merge, 0, new Set([0, 1]), new Set([1]), true), 'r2\nl1\nl2\n');
  x.work.compose(0, composed(x.work.merge, 0, new Set([1]), new Set([0]), false));
  assert.deepEqual([x.ed.text(), x.ed.states()[0]!.choice, x.work.rest()], ['a\nl2\nr1\nz\n', 'edited', []]);
});
