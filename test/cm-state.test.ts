// CodeMirror の選択と Undo を、画面なしで確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState, type TransactionSpec } from '@codemirror/state';
import { isolateHistory, redo, undo } from '@codemirror/commands';
import { merge3, type Choice } from '../src/core/merge.ts';
import { pack, unpack } from '../src/core/draft.ts';
import type { Place } from '../src/core/track.ts';
import { replacement } from '../src/core/choice.ts';
import { moveTints, tintLines, tintSpans, regions } from '../src/ui/editors/cm-state.ts';

let seed = 11; const rnd = (n: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) >>> 12) % n;
const choices: Choice[] = ['local', 'remote', 'base', 'edited', 'localRemote', 'remoteLocal', 'empty', 'none'];
function open(lines: number, every: number) {
  const b: string[] = [], l: string[] = [], r: string[] = [];
  for (let i = 0; i < lines; i++) {
    const s = `line ${i}`, t = Math.floor(i / every) % 5; b.push(s);
    if (i % every !== every >> 1) { l.push(s); r.push(s); }
    else if (t === 0) { l.push(`L ${i}`, `L2 ${i}`); r.push(`R ${i}`); } else if (t === 1) { l.push(s, `only ${i}`); r.push(s); } else if (t === 2) { l.push(s); r.push(`R ${i}`); } else if (t === 3) l.push(`L ${i}`); else { l.push(s, `add L ${i}`); r.push(s, `add R ${i}`); }
  }
  const m = merge3(b.join('\n') + '\n', l.join('\n') + '\n', r.join('\n') + '\n'), g = regions(m);
  let state = EditorState.create({ doc: m.result.join('\n'), extensions: g.extension });
  const run = (t: TransactionSpec) => { state = state.update(t).state; }, view = () => ({ state, dispatch: (t: { state: EditorState }) => { state = t.state; } });
  return {
    m, run, states: () => g.states(state), places: () => g.places(state), text: () => state.doc.toString(), choose: (ids: number[], c: Choice) => { const t = g.choose(state, ids, c); if (t) run(t); },
    put: (id: number, c: Choice, t: string) => run(g.put(state, id, c, t)), restore: (t: string, p: readonly Place[]) => run(g.restore(state, t, p)),
    add: (id: number, side: 'local' | 'remote') => run(g.append(state, id, side)), line: (n: number) => state.doc.line(n + 1),
    undo: () => undo(view() as never), redo: () => redo(view() as never), at: (line: number) => state.doc.line(Math.min(line, state.doc.lines - 1) + 1).from, size: () => state.doc.length,
  };
}

test('選択した内容と範囲が、3つの元のファイルと一致する(全領域・全種類)', () => {
  const e = open(200, 10), cut = (side: 'local' | 'remote' | 'base', id: number) => { const s = e.m.regions[id]![side]; return e.m[side].slice(s.from, s.to); };
  for (const c of ['local', 'remote', 'base', 'localRemote', 'remoteLocal', 'none'] as const) {
    e.choose(e.m.regions.map(g => g.id), c); const all = e.text().split('\n');
    for (const s of e.states()) {
      const want = c === 'none' ? e.m.result.slice(e.m.regions[s.id]!.result.from, e.m.regions[s.id]!.result.to) : c === 'localRemote' ? [...cut('local', s.id), ...cut('remote', s.id)] : c === 'remoteLocal' ? [...cut('remote', s.id), ...cut('local', s.id)] : cut(c, s.id);
      assert.deepEqual(all.slice(s.from, s.to), want, `${c} ${s.id}`); assert.equal(s.choice, c);
    }
  }
});
test('まとめた選択も、文字が変わらない選択も、1回の Undo で戻る', () => {
  const e = open(200, 10), snap = () => JSON.stringify([e.text(), e.states()]), first = snap();
  e.choose([0, 5, 3], 'local'); const one = snap(); e.choose([1], 'base'); e.choose([4], 'edited');
  e.undo(); e.undo(); assert.equal(snap(), one); e.undo(); assert.equal(snap(), first); e.redo(); assert.equal(snap(), one);
});
test('編集と選択を混ぜても、Undo / Redo で文字と選択が必ず一緒に戻る(乱数 400 回)', () => {
  let typed = 0;
  for (let run = 0; run < 400; run++) {
    const e = open(60 + rnd(60), 5 + rnd(8)), n = e.m.regions.length, snap = () => JSON.stringify([e.text(), e.states()]), log = [snap()];
    for (let k = 0; k < 25; k++) {
      const before = snap();
      if (!rnd(8)) e.add(rnd(n), rnd(2) ? 'local' : 'remote');
      else if (rnd(2)) e.choose(rnd(4) ? [rnd(n)] : [...new Set([rnd(n), rnd(n), rnd(n)])], choices[rnd(choices.length)]!);
      else {
        const from = e.at(Math.max(0, e.states()[rnd(n)]!.from + rnd(3) - 1)), kind = rnd(4), to = kind === 3 ? Math.min(e.size(), from + rnd(rnd(3) ? 30 : 200)) : from;
        e.run({ changes: { from: kind === 2 ? Math.max(0, from - 1) : from, to, insert: ['abc', '\n', '', 'x\ny'][kind]! }, annotations: isolateHistory.of('full') });
      }
      if (snap() !== before) { typed++; if (JSON.parse(before)[0] !== e.text() || JSON.stringify(JSON.parse(before)[1]) !== JSON.stringify(e.states())) log.push(snap()); }
    }
    const last = snap(), back = new Set(log);
    let steps = 0; while (e.undo()) { steps++; assert.ok(back.has(snap()), `途中の状態が記録にない(${run} 回目)`); }
    assert.equal(snap(), log[0]); while (e.redo()) steps--; assert.equal(steps, 0); assert.equal(snap(), last);
  }
  assert.ok(typed > 5000, String(typed));
});
test('同じ競合をすぐに選び直しても、Undo は1回ずつ戻る', () => {
  const e = open(200, 10), snap = () => JSON.stringify([e.text(), e.states()]), log = [snap()];
  for (const c of ['local', 'remote', 'localRemote', 'base'] as const) { e.choose([0], c); log.push(snap()); }
  for (let i = log.length - 2; i >= 0; i--) { e.undo(); assert.equal(snap(), log[i], `${i}`); }
});

/** 元の行「a、(競合)、z」で、競合だけを持つ小さい例 */
const small = (b: string, l: string, r: string) => { const m = merge3(b, l, r), g = regions(m); let s = EditorState.create({ doc: m.result.join('\n'), extensions: g.extension });
  return { text: () => s.doc.toString(), span: () => { const x = g.states(s)[0]!; return s.doc.toString().split('\n').slice(x.from, x.to); }, type: (from: number, to: number, insert: string) => { s = s.update({ changes: { from, to, insert } }).state; }, choose: (c: Choice) => { s = s.update(g.choose(s, [0], c)!).state; }, add: (side: 'local' | 'remote') => { s = s.update(g.append(s, 0, side)).state; } }; };
test('競合の外までまとめて消した後に選んでも、外に残った文字を失わない', () => {
  const e = small('aaa\nbbb\nzzz\n', 'aaa\nLLL\nzzz\n', 'aaa\nRRR\nzzz\n');
  e.type(1, 9, ''); assert.equal(e.text(), 'azz\n'); e.choose('local'); assert.equal(e.text(), 'a\nLLL\nzz\n'); assert.deepEqual(e.span(), ['LLL']);
  const f = small('aaa\nbbb\nzzz\n', 'aaa\nLLL\nzzz\n', 'aaa\nRRR\nzzz\n');
  f.type(3, 4, ''); assert.equal(f.text(), 'aaabbb\nzzz\n'); assert.deepEqual(f.span(), ['aaabbb']); f.choose('empty'); assert.equal(f.text(), 'aaa\nzzz\n'); f.choose('remote'); assert.equal(f.text(), 'aaa\nRRR\nzzz\n');
});
test('空の競合に書いた文字は、競合の中身になる', () => {
  const e = small('a\nz\n', 'a\nL\nz\n', 'a\nR\nz\n'); assert.deepEqual(e.span(), []);
  e.type(2, 2, '手で書く\n'); assert.deepEqual(e.span(), ['手で書く']); e.choose('edited'); e.add('remote'); assert.equal(e.text(), 'a\n手で書く\nR\nz\n'); assert.deepEqual(e.span(), ['手で書く', 'R']);
  e.choose('none'); assert.equal(e.text(), 'a\nz\n'); e.add('local'); e.add('remote'); assert.equal(e.text(), 'a\nL\nR\nz\n');
});
test('どう編集した後でも、選択は領域の中だけを変え、行の境目を守る(乱数 1500 回)', () => {
  for (let run = 0; run < 1500; run++) {
    const e = open(30 + rnd(40), 4 + rnd(6)), n = e.m.regions.length;
    for (let k = 0; k < 6; k++) { const from = rnd(e.size() + 1), to = Math.min(e.size(), from + (rnd(2) ? 0 : rnd(80))); e.run({ changes: { from, to, insert: ['abc', '\n', '', 'x\ny', 'q\n'][rnd(5)]! } }); }
    const id = rnd(n), c = choices[rnd(choices.length)]!, p = e.places(), was = p[id]!, text = e.text(); let end = 0;
    for (const x of p) { assert.ok(x.from >= end && x.to >= x.from && x.to <= text.length); end = x.to; }
    e.choose([id], c); const now = e.places()[id]!, after = e.text(), st = e.states()[id]!;
    // 行を分ける改行が1つ増えるほかは、前後の文字が変わらない
    assert.equal(after.slice(0, now.from).replace(/\n$/, ''), text.slice(0, was.from).replace(/\n$/, '')); assert.equal(after.slice(now.to), text.slice(was.to));
    if (c === 'edited') continue;
    const want = replacement(e.m, id, c)!; assert.equal(after.slice(now.from, now.to), want); assert.deepEqual(after.split('\n').slice(st.from, st.to).map(x => x + '\n').join(''), want, `${run} ${c}`);
  }
});

test('行がつながった領域をまとめて選んでも、後ろに足しても、中身と並びが正しい(乱数 1500 回)', () => {
  for (let run = 0; run < 1500; run++) {
    const e = open(30 + rnd(40), 4 + rnd(6)), n = e.m.regions.length;
    for (let k = 0; k < 8; k++) { const from = rnd(e.size() + 1), to = Math.min(e.size(), from + rnd(60)); e.run({ changes: { from, to, insert: ['', 'abc', ''][rnd(3)]! } }); }
    let end = 0; for (const s of e.states()) { assert.ok(s.from >= end && s.to >= s.from, '行の範囲が重ならない'); end = s.to; }
    const text = () => e.text(), part = (id: number) => { const x = e.places()[id]!; return text().slice(x.from, x.to); };
    if (rnd(2)) {
      const ids = e.m.regions.map(r => r.id).filter(() => rnd(2)), c = (['local', 'remote', 'base'] as const)[rnd(3)]!; e.choose(ids, c);
      for (const id of ids) { assert.equal(part(id), replacement(e.m, id, c)); const at = e.places()[id]!.from; assert.ok(!at || text()[at - 1] === '\n'); }
    } else {
      const id = rnd(n), add = replacement(e.m, id, 'local')!, was = part(id), x = e.places()[id]!, rest = text().slice(x.to), head = text().slice(0, x.from); e.add(id, 'local');
      const now = e.places()[id]!, got = part(id); assert.equal(text().slice(now.to), rest); assert.ok(got.endsWith(add) && got.startsWith(was)); assert.equal(text().slice(0, now.from).replace(/\n$/, ''), head.replace(/\n$/, ''));
      const at = now.to - add.length; assert.ok(!add || !at || text()[at - 1] === '\n', '足した内容は行の先頭から始まる');
    }
  }
});

test('1か所だけ戻しても、ほかの領域と外の文字は変わらない(乱数 600 回)', () => {
  for (let run = 0; run < 600; run++) {
    const e = open(30 + rnd(40), 4 + rnd(6)), n = e.m.regions.length, body = (id: number) => { const p = e.places()[id]!; return [p.choice, e.text().slice(p.from, p.to)]; };
    const act = () => { if (rnd(2)) e.choose([rnd(n)], choices[rnd(choices.length)]!); else { const from = rnd(e.size() + 1); e.run({ changes: { from, to: Math.min(e.size(), from + rnd(30)), insert: ['', 'abc', 'x\ny'][rnd(3)]! } }); } };
    act(); act(); const id = rnd(n), [choice, text] = body(id) as [Choice, string]; act(); act();
    const others = () => e.m.regions.filter(g => g.id !== id).map(g => body(g.id)), was = others(), before = e.text(), p = e.places()[id]!, all = JSON.stringify([before, e.states()]);
    e.put(id, choice, text); assert.deepEqual(others(), was); assert.deepEqual(body(id), [choice, text]); const q = e.places()[id]!;
    assert.equal(e.text().slice(q.to), before.slice(p.to)); assert.equal(e.text().slice(0, q.from).replace(/\n$/, ''), before.slice(0, p.from).replace(/\n$/, ''));
    e.undo(); assert.equal(JSON.stringify([e.text(), e.states()]), all);
  }
});
test('途中保存からの再開は、全文と全領域を戻し、1回の Undo で取り消せる(乱数 300 回)', () => {
  for (let run = 0; run < 300; run++) {
    const lines = 30 + rnd(40), every = 4 + rnd(6), a = open(lines, every), n = a.m.regions.length;
    for (let k = 0; k < 8; k++) if (rnd(2)) a.choose([rnd(n)], choices[rnd(choices.length)]!); else { const from = rnd(a.size() + 1); a.run({ changes: { from, to: Math.min(a.size(), from + rnd(40)), insert: ['', 'abc', 'x\ny'][rnd(3)]! } }); }
    const d = unpack(pack({ at: 1, text: a.text(), places: [...a.places()], current: 0, confirmed: [], history: [] }), a.m)!, b = open(lines, every), first = JSON.stringify([b.text(), b.places()]);
    b.restore(d.text, d.places); const same = () => assert.deepEqual([b.text(), b.places(), b.states()], [a.text(), a.places(), a.states()]); same();
    b.undo(); assert.equal(JSON.stringify([b.text(), b.places()]), first); b.redo(); same();
    const id = rnd(n), c = choices[rnd(choices.length)]!; a.choose([id], c); b.choose([id], c); same();
  }
});
const cells = (s: EditorState, d: ReturnType<typeof tintLines>) => d.map(x => `${s.doc.lineAt(x.at).number - 1} ${x.cls}`);
test('行の色は、見えている範囲の分だけを作る。行のない領域が次の領域と重なる行には、両方を付ける', () => {
  const s = EditorState.create({ doc: Array.from({ length: 1000 }, (_, i) => 'l' + i).join('\n') }), at = (n: number) => s.doc.line(n + 1).from, p = (from: number, to: number, cls: string) => ({ from: at(from), to: at(to - 1), cls });
  const paints = [p(0, 3, 'a'), p(10, 500, 'b'), p(500, 501, 'c'), p(500, 502, 'd'), p(998, 1000, 'e')];
  assert.deepEqual(cells(s, tintLines(s, paints, at(0), at(11))), ['0 a', '1 a', '2 a', '10 b', '11 b']);
  assert.deepEqual(cells(s, tintLines(s, paints, at(499) + 1, at(501))), ['499 b', '500 c', '500 d', '501 d']);
  assert.deepEqual(cells(s, tintLines(s, paints, at(997), s.doc.length)), ['998 e', '999 e']); assert.deepEqual(cells(s, tintLines(s, paints, at(600), at(700))), []);
});
test('行番号の範囲を文字の位置にし、文字が増えても同じ行に色が付く', () => {
  const s = EditorState.create({ doc: 'a\nb\nc\nd' }), v = tintSpans(s, [{ from: 1, to: 2, cls: 'x' }, { from: 3, to: 4, cls: 'y' }, { from: 4, to: 5, cls: 'z' }]);
  assert.deepEqual(cells(s, tintLines(s, v, 0, s.doc.length)), ['1 x', '3 y']);
  const tr = s.update({ changes: [{ from: 0, insert: 'new\n' }, { from: 2, insert: 'B' }, { from: 4, insert: 'C' }] });
  assert.deepEqual(cells(tr.state, tintLines(tr.state, moveTints(v, tr.changes), 0, tr.state.doc.length)), ['2 x', '4 y']);
  // 空の結果や、文字を全部消した後でも落ちない
  const none = s.update({ changes: { from: 0, to: s.doc.length } }); tintLines(none.state, moveTints(v, none.changes), 0, 0); assert.deepEqual(tintSpans(EditorState.create({ doc: '' }), [{ from: 0, to: 1, cls: 'x' }]), [{ from: 0, to: 0, cls: 'x' }]);
});
