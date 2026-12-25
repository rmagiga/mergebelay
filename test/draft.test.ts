import test from 'node:test';
import assert from 'node:assert/strict';
import { merge3 } from '../src/core/merge.ts';
import { History, inputsKey, pack, unpack, type Draft } from '../src/core/draft.ts';
import type { Place } from '../src/core/track.ts';

const m = merge3('a\n1\nb\n2\nc\n', 'a\nL1\nb\nL2\nc\n', 'a\nR1\nb\nR2\nc\n'), text = 'a\nL1\nb\n2\nc\n';
const places: Place[] = [{ id: 0, from: 2, to: 5, choice: 'local' }, { id: 1, from: 7, to: 9, choice: 'none' }];
const draft: Draft = { at: 5, text, places, current: 1, confirmed: ['k'], history: [{ region: 0, choice: 'local', text: 'L1\n', at: 4, typed: false }] };

test('途中保存を書いて読むと、同じ内容に戻る', () => { assert.deepEqual(unpack(pack(draft), m), draft); });
test('壊れた途中保存や、合わない途中保存は使わない', () => {
  const ng = (f: (d: any) => void) => { const d = JSON.parse(pack(draft)); f(d); assert.equal(unpack(JSON.stringify(d), m), null, f.toString()); };
  for (const x of ['', '{', 'null', '[]', pack(draft).slice(0, -5)]) assert.equal(unpack(x, m), null);
  ng(d => { d.v = 2; }); ng(d => { d.at = null; }); ng(d => { d.text = 1; }); ng(d => { d.current = 2; }); ng(d => { d.places.pop(); });
  ng(d => { d.places[1][0] = 3; }); ng(d => { d.places[1][1] = 99; }); ng(d => { d.places[0][2] = 'x'; }); ng(d => { d.places[0] = null; });
  ng(d => { d.confirmed = [1]; }); ng(d => { d.history[0].region = 2; }); ng(d => { d.history[0].text = null; }); ng(d => { delete d.history; });
});
test('元のファイルが1文字でも変われば、指紋が変わる', async () => {
  const b = (s: string) => new TextEncoder().encode(s), key = (...x: string[]) => inputsKey(x.map(b), m), k = await key('a', 'b', 'c');
  assert.match(k, /^[0-9a-f]{64}$/); assert.equal(k, await key('a', 'b', 'c'));
  for (const x of [['a', 'b', 'd'], ['ab', '', 'c'], ['b', 'a', 'c'], ['a', 'bc', '']]) assert.notEqual(k, await key(...x));
  assert.notEqual(k, await inputsKey(['a', 'b', 'c'].map(b), merge3('a\n', 'b\n', 'c\n')));
});

/** 2つの領域の選択と中身を変えながら記録する */
const log = () => {
  const h = new History(m), s = [{ choice: 'none', text: '1\n' }, { choice: 'none', text: '2\n' }] as { choice: Place['choice']; text: string }[]; let at = 0;
  const set = (id: number, choice: Place['choice'], t: string) => { s[id] = { choice, text: t }; const p0 = 2 + s[0]!.text.length, p1 = p0 + 2 + s[1]!.text.length; h.record(`a\n${s[0]!.text}b\n${s[1]!.text}c\n`, [{ id: 0, from: 2, to: p0, choice: s[0]!.choice }, { id: 1, from: p0 + 2, to: p1, choice: s[1]!.choice }], ++at); };
  return { h, set, list: () => h.entries.map(e => `${e.region} ${e.choice} ${e.text.trim()}`) };
};
test('競合ごとに判断を残し、変わっていない競合は記録しない', () => {
  const { h, set, list } = log(); set(0, 'none', '1\n'); assert.deepEqual(list(), []);
  set(0, 'local', 'L1\n'); set(1, 'remote', 'R2\n'); set(0, 'remote', 'R1\n'); assert.deepEqual(list(), ['0 local L1', '1 remote R2', '0 remote R1']);
  assert.deepEqual(h.entries.map(e => h.current(e)), [false, true, true]);
});
test('続けて打った文字は最後の形だけを残し、前の選択は消さない', () => {
  const { set, list } = log(); set(0, 'local', 'L1\n'); for (const t of ['L1x\n', 'L1xy\n', 'L1xyz\n']) set(0, 'local', t); assert.deepEqual(list(), ['0 local L1', '0 local L1xyz']);
  set(0, 'edited', 'L1xyz\n'); set(0, 'edited', 'L1xyz!\n'); assert.deepEqual(list(), ['0 local L1', '0 local L1xyz', '0 edited L1xyz', '0 edited L1xyz!']);
});
test('前と同じ状態に戻ったら、増やさずに新しい順へ移す。最初の状態は残さない', () => {
  const { set, list } = log(); set(0, 'local', 'L1\n'); set(0, 'remote', 'R1\n'); set(0, 'local', 'L1\n'); assert.deepEqual(list(), ['0 remote R1', '0 local L1']);
  set(0, 'none', '1\n'); assert.deepEqual(list(), ['0 remote R1', '0 local L1']);
  set(0, 'edited', 'x\n'); set(0, 'none', '1\n'); set(0, 'none', '手で書く\n'); assert.equal(list().at(-1), '0 none 手で書く');
});
test('途中保存から続けても、同じ状態を二重に記録しない', () => {
  const h = new History(m); h.load(draft); h.record(text, places, 9); assert.deepEqual(h.entries, draft.history); assert.ok(h.current(h.entries[0]!));
});
test('履歴は際限なく増えず、新しいものが残る', () => {
  const { h, set } = log(); for (let i = 0; i < 400; i++) set(i % 2, i % 4 < 2 ? 'edited' : 'local', `v${i}\n`); assert.equal(h.entries.length, 300); assert.equal(h.entries.at(-1)!.text, 'v399\n');
  const big = log(); for (let i = 0; i < 5; i++) big.set(0, i % 2 ? 'edited' : 'local', 'x'.repeat(900_000) + i + '\n'); assert.equal(big.h.entries.length, 2);
});
test('メモも途中保存に入る。メモのない途中保存も使え、合わないメモがあれば全体を使わない', () => {
  const memos: [number, string][] = [[1, '確認する']];
  assert.deepEqual(unpack(pack({ ...draft, memos }), m), { ...draft, memos });
  for (const bad of [[[2, 'x']], [[0, 1]], [[-1, 'x']], 'x', [null]]) { const d = JSON.parse(pack(draft)); d.memos = bad; assert.equal(unpack(JSON.stringify(d), m), null, JSON.stringify(bad)); }
});
