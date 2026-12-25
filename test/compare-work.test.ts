// 比較の進行を、画面なしで確かめる。外とのつなぎだけを偽物にし、左右の欄は CodeMirror の状態の本物を使う
import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from '@codemirror/state';
import { CompareWork } from '../src/app/compare-work.ts';
import type { CompareEditor } from '../src/app/editor.ts';
import type { CannotEdit, CompareHost } from '../src/app/host.ts';
import type { Merge, Side } from '../src/core/merge.ts';

const bytes = (s: string) => new TextEncoder().encode(s), str = (b: Uint8Array) => new TextDecoder().decode(b);
const pause = () => new Promise(r => setTimeout(r, 20)), turn = () => new Promise(r => setImmediate(r));

class Host implements CompareHost {
  ended: string | null = null; restarted = false; file: string; cannot: CannotEdit | null = null; broken = '';
  /** 閉じる操作を止めているか。止めているときに閉じようとすると run を呼ぶ */
  held = false; close = () => {};
  private readonly left: string; private seen: string;
  constructor(left: string, right: string) { this.left = left; this.file = this.seen = right; }
  async open() { return { base: bytes(''), local: bytes(this.left), remote: bytes(this.file), name: 'a.ts' }; }
  async finish(how: string) { this.ended = how; }
  async comparing() { return 'a.ts'; }
  async editing() { return this.cannot; }
  async saveRight(b: Uint8Array, overwrite: boolean) {
    if (this.broken) throw Error(this.broken);
    if (!overwrite && this.file !== this.seen) return 'changed' as const;
    this.file = this.seen = str(b); return 'saved' as const;
  }
  guardClose(run: () => void) { this.close = run; return (on: boolean) => { this.held = on; }; }
  async restarter() { return async () => { this.restarted = true; }; }
}
class Panes implements CompareEditor {
  shown = -1; marked = -1; fits = 0; marks: { local: { line: number }[]; remote: { line: number }[] } = { local: [], remote: [] };
  private readonly s: Record<Side, EditorState>; input = () => {};
  constructor(m: Merge) { this.s = { local: EditorState.create({ doc: m.local.join('\n') }), remote: EditorState.create({ doc: m.remote.join('\n') }) }; }
  right() { return this.s.remote.doc.toString(); }
  setRight(text: string) { this.s.remote = this.s.remote.update({ changes: { from: 0, to: this.s.remote.doc.length, insert: text } }).state; queueMicrotask(this.input); }
  cursor(side: Side) { const s = this.s[side]; return s.doc.lineAt(s.selection.main.head).number - 1; }
  refit(m: Merge) { this.fits++; assert.equal(m.remote.join('\n'), this.right()); }
  highlight(x: Panes['marks']) { this.marks = x; }
  mark(id: number) { this.marked = id; }
  reveal(id: number) { this.shown = this.marked = id; }
  /** 利用者が、行(0 から)を押す */
  click(side: Side, line: number) { this.s[side] = this.s[side].update({ selection: { anchor: this.s[side].doc.line(line + 1).from } }).state; }
  /** 利用者が、右の欄の行の頭に打ち込む */
  type(line: number, insert: string) { const at = this.s.remote.doc.line(line + 1).from; this.s.remote = this.s.remote.update({ changes: { from: at, insert }, selection: { anchor: at + insert.length } }).state; this.input(); }
}
const LEFT = 'x = 1\nb\ny = 1\nd\nz = 1\n', RIGHT = 'x = 2\nb\ny = 2\nd\nz = 2\n';
async function open(left = LEFT, right = RIGHT, { skip = '', set = (_: Host) => {}, idle = 1 } = {}) {
  const host = new Host(left, right); set(host);
  const work = await CompareWork.load(host, { skip, idle }), ed = new Panes(work.merge); ed.input = () => work.edited(); work.start(ed);
  return { host, work, ed };
}

test('開くと最初の違いを見せ、次と前で移る。端ではつながる', async () => {
  const { work, ed } = await open(); assert.deepEqual([work.shown, work.current, ed.shown], [[0, 1, 2], 0, 0]);
  work.move(1); assert.equal(ed.shown, 1); work.move(-1); work.move(-1); assert.deepEqual([work.current, ed.shown], [2, 2]);
  work.enter(1); assert.deepEqual([work.current, ed.marked, ed.shown], [1, 1, 2]);
});
test('違いがなければ、移る先も戻すものもない', async () => {
  const { work, ed, host } = await open('a\n', 'a\n'); work.move(1); work.revert(); await turn();
  assert.deepEqual([work.shown, work.current, work.canRevert, ed.right(), host.file], [[], -1, false, 'a\n', 'a\n']);
});
test('除外すると違いから外して印を消し、除外した所にいたら次の違いへ移る', async () => {
  const { work, ed } = await open(); work.exclude('^x');
  assert.deepEqual([work.shown, work.current, ed.shown], [[1, 2], 1, 1]); assert.deepEqual(ed.marks.local.map(k => k.line), [2, 4]);
  work.exclude('^y'); assert.deepEqual([work.shown, work.current], [[0, 2], 2]);
  work.exclude(''); assert.deepEqual([work.shown, work.current], [[0, 1, 2], 2]);
});
test('除外の書き方が誤っていれば、知らせて、除外しない', async () => {
  const { work } = await open(LEFT, RIGHT, { skip: '(' }); assert.equal(work.broken, true); assert.deepEqual(work.shown, [0, 1, 2]);
  work.exclude('^x'); assert.equal(work.broken, false); assert.deepEqual(work.shown, [1, 2]);
});
test('すべて除外しても、今の所は動かない。戻すこともできない', async () => {
  const { work, ed } = await open(); work.move(1); work.exclude('='); assert.deepEqual([work.shown, work.current, work.canRevert], [[], 1, false]);
  work.revert(); await turn(); assert.equal(ed.right(), RIGHT);
});
test('空白の違いを無視すると、空白だけの違いの印が消える', async () => {
  const { work, ed } = await open('a=1\n', 'a = 1\n'); assert.ok(ed.marks.remote.length);
  work.ignoreSpace(true); assert.equal(ed.marks.remote.length, 0); work.ignoreSpace(false); assert.ok(ed.marks.remote.length);
});
test('カーソルのある2行を対応させると、比べ直してその違いへ移る。解除すると元に戻る', async () => {
  const { work, ed } = await open('A\nB\n', 'B\nA\n'), before = work.merge.regions.map(g => g.remote);
  ed.click('local', 0); ed.click('remote', 1); work.sync();
  assert.deepEqual(work.syncs, [[0, 1]]); assert.deepEqual(work.said, { kind: 'synced', left: 0, right: 1 });
  assert.deepEqual(work.merge.regions.map(g => [g.local.from, g.local.to, g.remote.from, g.remote.to]), [[0, 0, 0, 1], [1, 2, 2, 2]]); assert.equal(ed.shown, 0);
  work.unsync(); assert.deepEqual([work.syncs, work.said], [[], null]); assert.deepEqual(work.merge.regions.map(g => g.remote), before);
});
test('右を直すと、比べ直してカーソルの近くの違いを今の対象にする。画面は動かさず、同期点は外す', async () => {
  const { work, ed, host } = await open(); ed.click('local', 1); ed.click('remote', 1); work.sync(); work.enter(0); const shown = ed.shown;
  ed.type(3, '新しい行\n'); await pause(); assert.equal(work.merge.remote[3], '新しい行');
  assert.deepEqual([work.syncs, work.said, work.current, ed.marked, ed.shown], [[], null, 1, 1, shown]);
  assert.deepEqual([work.dirty, host.held], [true, true]);
});
test('続けて打つ間は比べ直さず、手が止まってから1回だけ比べ直す。未保存は、すぐに知らせる', async () => {
  const { work, ed, host } = await open(); ed.type(1, 'A'); ed.type(1, 'B'); ed.type(1, 'C');
  assert.deepEqual([ed.fits, work.dirty, host.held], [0, true, true]); await pause();
  assert.deepEqual([ed.fits, work.merge.remote[1]], [1, 'CBAb']);
});
test('比べ直す前に操作したら、先に比べ直す。打った内容は失わない', async () => {
  const slow = async () => { const x = await open(LEFT, RIGHT, { idle: 60000 }); x.ed.type(0, 'new\nx = 3\n'); return x; }, now = 'new\nx = 3\n' + RIGHT;
  const a = await slow(); a.work.revert(); await turn(); assert.equal(a.ed.right(), 'x = 1\nb\ny = 2\nd\nz = 2\n'); assert.deepEqual([a.work.shown, a.work.current], [[0, 1], 0]);
  for (const act of [(w: CompareWork) => w.move(1), (w: CompareWork) => w.exclude('^y'), (w: CompareWork) => w.ignoreSpace(true), (w: CompareWork) => w.sync(), (w: CompareWork) => w.unsync()]) {
    const { work, ed } = await slow(); act(work); assert.equal(work.merge.remote.join('\n'), now); assert.equal(ed.fits, 1); await work.save(); await work.close();
  }
  // 押した所の番号は古い分け方のものなので使わず、比べ直したときにカーソルの位置から決める
  const b = await slow(); b.work.enter(2); assert.equal(b.work.current, 0); b.work.fit(); assert.equal(b.work.current, 0); await b.work.save(); await b.work.close();
});
test('比べ直す前に離れたら、もう比べ直さない', async () => {
  const { work, ed, host } = await open(); ed.type(0, 'A'); await work.save(); await work.close(); assert.equal(host.ended, 'resolved'); await pause(); assert.equal(ed.fits, 0);
});
test('左の内容に戻すと、次の違いへ移る。最後の違いなら、残りの最後へ移る', async () => {
  const { work, ed } = await open(); work.move(1); work.revert(); await turn();
  assert.equal(ed.right(), 'x = 2\nb\ny = 1\nd\nz = 2\n'); assert.deepEqual([work.shown, work.current, ed.shown], [[0, 1], 1, 1]);
  work.revert(); await turn(); assert.deepEqual([work.shown, work.current], [[0], 0]);
  work.revert(); await turn(); assert.deepEqual([ed.right(), work.shown, work.current], [LEFT, [], -1]);
});
test('保存すると書いて知らせ、未保存でなくなる。変えていなければ書かない', async () => {
  const { work, ed, host } = await open(); await work.save(); assert.equal(work.said, null);
  ed.type(1, 'new\n'); await work.save();
  assert.equal(host.file, 'x = 2\nnew\nb\ny = 2\nd\nz = 2\n'); assert.deepEqual([work.said, work.notice, work.dirty, host.held], [{ kind: 'saved' }, null, false, false]);
});
test('外で変わっていたら書かずに知らせ、もう一度の保存で上書きする', async () => {
  const { work, ed, host } = await open(); ed.type(0, 'A'); host.file = 'ほか\n'; await work.save();
  assert.deepEqual([host.file, work.notice, work.dirty, host.held], ['ほか\n', { kind: 'changed-outside' }, true, true]);
  await work.save(); assert.equal(host.file, 'A' + RIGHT); assert.deepEqual([work.notice, work.dirty], [null, false]);
});
test('書けなければ理由を知らせ、未保存のまま残す', async () => {
  const { work, ed, host } = await open(); ed.type(0, 'A'); host.broken = '読み取り専用です'; await work.save();
  assert.deepEqual([work.notice, work.dirty, host.file], [{ kind: 'save-failed', reason: '読み取り専用です' }, true, RIGHT]);
});
test('未保存で離れるときは、同じ操作を2回するまで進まない。直すと確認はやり直す', async () => {
  const { work, ed, host } = await open(); ed.type(0, 'A');
  await work.close(); assert.deepEqual([host.ended, work.notice], [null, { kind: 'unsaved' }]);
  await work.restart!(); assert.equal(host.restarted, false);
  ed.type(0, 'B'); assert.equal(work.notice, null); await work.restart!(); assert.equal(host.restarted, false); await work.restart!(); assert.equal(host.restarted, true);
  await work.close(); assert.equal(host.ended, null); await work.close(); assert.equal(host.ended, 'resolved');
});
test('未保存でなければ、すぐに離れる。窓を閉じる操作を止めたら知らせる', async () => {
  const a = await open(); await a.work.close(); assert.equal(a.host.ended, 'resolved');
  const b = await open(); b.ed.type(0, 'A'); b.host.close(); assert.deepEqual(b.work.notice, { kind: 'unsaved' });
});
test('直せない右側では、戻すことも保存もせず、閉じる操作も止めない', async () => {
  const { work, ed, host } = await open(LEFT, RIGHT, { set: h => { h.cannot = 'temp'; } });
  assert.deepEqual([work.cannot, work.canRevert, work.dirty], ['temp', false, false]);
  work.revert(); await work.save(); await turn(); assert.deepEqual([ed.right(), host.file, host.held], [RIGHT, RIGHT, false]);
  work.move(1); assert.equal(work.current, 1); await work.close(); assert.equal(host.ended, 'resolved');
});
test('見える状態が変わるたびに、変わったことを伝える', async () => {
  const host = new Host(LEFT, RIGHT); let seen = ''; const look = (w: CompareWork) => JSON.stringify([w.current, w.shown, w.syncs, w.said, w.notice, w.dirty, w.broken]);
  const work = await CompareWork.load(host, { changed: w => { seen = look(w); } }), ed = new Panes(work.merge), same = () => assert.equal(seen, look(work));
  ed.input = () => work.edited(); work.start(ed); same(); work.move(1); same(); work.enter(0); same(); work.exclude('('); same(); work.exclude('^x'); same(); work.sync(); same(); work.unsync(); same();
  ed.type(0, 'A'); same(); await work.close(); same(); work.revert(); await turn(); same(); host.broken = '失敗'; await work.save(); same(); host.broken = ''; await work.save(); same();
});
