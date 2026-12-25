// マージ作業の進行。画面もアプリも使わず、操作と見える状態だけで確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryHost, begin, open } from './work.ts';
import type { MergeWork } from '../src/app/merge-work.ts';

/** 競合が2つ(x と y)と、右だけの変更が1つ(z)ある */
const three = () => new MemoryHost('a\nx\nb\ny\nc\nz\nd\n', 'a\nx左\nb\ny左\nc\nz\nd\n', 'a\nx右\nb\ny右\nc\nz右\nd\n');

test('競合をすべて選んで保存すると、出力先に結果が書かれ、解決済みで終わる', async () => {
  const { work, host } = await open(three());
  work.pick('local'); work.move(1); work.pick('remote'); await work.save();
  assert.equal(host.output, 'a\nx左\nb\ny右\nc\nz右\nd\n'); assert.equal(host.ended, 'resolved'); assert.equal(work.phase, 'closed');
});
test('未解決が残っていれば、保存しても何も書かない。手で直しただけの競合も未解決とする', async () => {
  const { work, ed, host } = await open(three());
  work.pick('local'); ed.type('y', '手で'); await work.save();
  assert.equal(host.output, '前の内容\n'); assert.equal(host.ended, null); assert.equal(work.phase, 'working');
});
test('未確認の警告があれば1回目は知らせ、そのままもう一度保存すると保存する', async () => {
  const { work, ed, host } = await open(three());
  work.pickRest('local'); ed.erase('z右\n'); await work.save();
  assert.equal(host.ended, null); assert.deepEqual(work.notice, { kind: 'review', count: 1 }); assert.equal(work.review.open().length, 1);
  await work.save(); assert.equal(host.output, 'a\nx左\nb\ny左\nc\nd\n'); assert.equal(host.ended, 'resolved');
});
test('警告を確認済みにすれば知らせずに保存し、案内も消える。操作をすると案内は消える', async () => {
  const { work, ed, host } = await open(three());
  work.pickRest('local'); ed.erase('z右\n'); await work.save(); assert.ok(work.notice);
  work.pick('local'); assert.equal(work.notice, null);
  await work.save(); assert.equal(host.ended, 'resolved');
  const b = await open(three()); b.work.pickRest('local'); b.ed.erase('z右\n'); b.work.check(); b.work.confirm(b.work.review.open().map(w => w.key)); await b.work.save(); assert.equal(b.host.ended, 'resolved');
  const c = await open(three()); c.work.pickRest('local'); c.ed.erase('z右\n'); await c.work.save(); c.work.confirm(c.work.review.open().map(w => w.key)); assert.equal(c.work.notice, null);
});
test('保存に失敗したら理由を知らせて作業中に戻り、続けて編集して保存できる', async () => {
  const { work, ed, host } = await open(three());
  work.pickRest('local'); host.broken.save = '読み取り専用です'; await work.save();
  assert.deepEqual(work.notice, { kind: 'save-failed', reason: '読み取り専用です' }); assert.equal(work.phase, 'working'); assert.equal(host.ended, null);
  host.broken = {}; ed.type('z右', '追記\n'); await work.save(); assert.match(host.output, /追記\nz右/); assert.equal(host.ended, 'resolved');
});
test('出力先が開いた後に変わっていたら、書かずに知らせる。もう一度保存すると上書きする', async () => {
  const { work, host } = await open(three());
  work.pickRest('local'); host.output = 'ほかで書いた内容\n'; await work.save();
  assert.equal(host.output, 'ほかで書いた内容\n'); assert.equal(host.ended, null); assert.deepEqual(work.notice, { kind: 'output-changed' }); assert.equal(work.phase, 'working');
  await work.save(); assert.equal(host.output, 'a\nx左\nb\ny左\nc\nz右\nd\n'); assert.equal(host.ended, 'resolved');
});
test('途中保存に失敗し続けていても、出力先の変化の知らせは消えず、もう一度保存すると上書きする', async () => {
  const { work, host } = await open(three()), pause = () => new Promise(r => setTimeout(r, 30));
  host.broken.draft = '書けません'; work.pickRest('local'); await pause(); host.output = 'ほかで書いた内容\n';
  await work.save(); await pause(); assert.deepEqual(work.notice, { kind: 'output-changed' });
  await work.save(); assert.equal(host.output, 'a\nx左\nb\ny左\nc\nz右\nd\n'); assert.equal(host.ended, 'resolved');
});
test('出力先の変化を知らせた後に中断すると、途中保存できないことは知らせる', async () => {
  const { work, host } = await open(three());
  work.pickRest('local'); host.output = 'ほか\n'; await work.save(); host.broken.draft = '書けません';
  await work.cancel(); assert.equal(work.notice?.kind, 'draft-failed'); assert.equal(host.ended, null);
});
test('出力先の変化を知らせた後でも、ほかの操作をしたら、もう一度確かめる', async () => {
  const { work, host } = await open(three());
  work.pickRest('local'); host.output = 'ほか\n'; await work.save(); work.pick('remote'); await work.save();
  assert.equal(host.output, 'ほか\n'); assert.deepEqual(work.notice, { kind: 'output-changed' });
});
/** 途中保存に書かれた結果の全文 */
const kept = (host: MemoryHost) => [...host.drafts.values()].map(d => JSON.parse(d.text).text as string);

test('続けて2回変えた直後に閉じても、2回目の変更が途中保存に残る', async () => {
  const { work, ed, host } = await open(three(), { wait: 60_000 });
  work.pick('local'); await new Promise(r => setTimeout(r, 20)); ed.type('d', '最後の変更\n'); await host.closing!();
  assert.match(kept(host)[0]!, /x左[^]*最後の変更/); assert.equal(host.ended, 'cancelled'); assert.equal(host.output, '前の内容\n');
});
test('保存すると途中保存は消え、後から書き直されない', async () => {
  const { work, host } = await open(three());
  work.pickRest('local'); await new Promise(r => setTimeout(r, 20)); assert.equal(host.drafts.size, 1);
  work.pick('remote'); await work.save(); await new Promise(r => setTimeout(r, 20)); assert.equal(host.drafts.size, 0); assert.equal(host.ended, 'resolved');
});
test('保存に失敗した後の変更も、途中保存される', async () => {
  const { work, ed, host } = await open(three());
  work.pickRest('local'); host.broken.save = '失敗'; await work.save(); ed.type('d', '後の変更\n'); await host.closing!(); assert.match(kept(host)[0]!, /後の変更/);
});
/** 途中まで解いて閉じ、同じファイルを開き直す */
async function again(change: (h: MemoryHost) => void = () => {}) {
  const a = await open(three()); a.work.pick('local'); a.work.move(1); a.ed.type('y', '途中'); a.work.check(); a.work.confirm([a.work.review.autos[0]!.key]); await a.host.closing!();
  const host = three(); host.drafts = a.host.drafts; change(host); return { a, host };
}
test('閉じた後に開くと、結果・選択・今の競合・確認済み・判断の履歴が戻る', async () => {
  const { a, host } = await again(), b = await open(host);
  assert.equal(b.ed.text(), 'a\nx左\nb\n途中y\nc\nz右\nd\n'); assert.deepEqual(b.ed.places(), a.ed.places()); assert.equal(b.work.current, a.work.current); assert.equal(b.ed.shown, a.work.current);
  b.work.check(); assert.equal(b.work.review.unseen().length, 0); assert.deepEqual(b.work.history.entries.map(e => [e.region, e.choice]), [[0, 'local'], [1, 'none']]); assert.equal(b.work.draft?.kind, 'resumed');
});
test('再開した後に最初からやり直しても、Undo で続きに戻れる', async () => {
  const { host } = await again(), { work, ed } = await open(host), text = ed.text();
  work.restart(); assert.equal(ed.text(), 'a\nx\nb\ny\nc\nz右\nd\n'); assert.equal(work.rest().length, 2); assert.equal(work.draft, null); ed.undo(); assert.equal(ed.text(), text);
});
test('途中保存の照合が終わるまで、編集も操作も受け付けない', async () => {
  const { host } = await again(); let free = () => {}; host.gate = new Promise(r => { free = r; }); const before = kept(host)[0];
  const { work, ed, ready } = await begin(host), text = ed.text();
  ed.type('d', '早すぎる編集\n'); work.pickRest('remote'); work.act(0, 'empty'); await work.save(); await work.cancel(); assert.equal(ed.text(), text); assert.equal(work.phase, 'preparing'); assert.equal(host.ended, null);
  free(); await ready; assert.equal(work.phase, 'working'); assert.equal(ed.text(), before); ed.type('d', '編集\n'); assert.match(ed.text(), /編集/);
});
test('元のファイルが変わった途中保存は使わず、あることを知らせ、利用者が消せる', async () => {
  const { host } = await again(h => { const [k, v] = [...h.drafts][0]!; h.drafts = new Map([['0'.repeat(64), { ...v, at: 7 }]]); assert.notEqual(k, '0'.repeat(64)); });
  const { work, ed } = await open(host); assert.equal(ed.text(), 'a\nx\nb\ny\nc\nz右\nd\n'); assert.deepEqual(work.draft, { kind: 'stale', at: 7 });
  work.pick('local'); await new Promise(r => setTimeout(r, 20)); assert.equal(host.drafts.size, 2); await work.discardDrafts(); assert.equal(work.draft, null); assert.match(kept(host).join(), /x左/); assert.equal(host.drafts.size, 1);
});
test('壊れた途中保存は使わずに知らせ、利用者が消せる', async () => {
  const { host } = await again(h => { for (const d of h.drafts.values()) d.text = d.text.slice(0, -9); });
  const { work, ed } = await open(host); assert.equal(ed.text(), 'a\nx\nb\ny\nc\nz右\nd\n'); assert.equal(work.draft?.kind, 'broken'); await work.discardDrafts(); assert.equal(host.drafts.size, 0);
});
test('途中保存を探せなくても、理由を知らせて最初から作業できる', async () => {
  const host = three(); host.broken.draft = '場所がない'; const { work } = await open(host);
  assert.deepEqual(work.notice, { kind: 'draft-unreadable', reason: '場所がない' }); assert.equal(work.phase, 'working');
});
test('中断すると、出力先を変えずに途中保存を残して終わる', async () => {
  const { work, host } = await open(three(), { wait: 60_000 }); work.pick('local'); await work.cancel();
  assert.equal(host.ended, 'cancelled'); assert.equal(host.output, '前の内容\n'); assert.match(kept(host)[0]!, /x左/);
});
test('途中保存できないまま中断すると、1回目は知らせて残り、2回目で終わる', async () => {
  const { work, ed, host } = await open(three(), { wait: 60_000 }); host.broken.draft = '満杯'; work.pick('local'); await work.cancel();
  assert.equal(host.ended, null); assert.deepEqual(work.notice, { kind: 'draft-failed', reason: '満杯' }); assert.equal(work.phase, 'working'); ed.type('d', 'x\n'); assert.match(ed.text(), /x\nd/);
  await work.cancel(); assert.equal(host.ended, 'cancelled');
});
test('途中保存がまたできるようになれば、知らせは消える', async () => {
  const { work, host } = await open(three()); host.broken.draft = '満杯'; work.pick('local'); for (let i = 0; i < 100 && !work.notice; i++) await new Promise(r => setTimeout(r, 2)); assert.equal(work.notice?.kind, 'draft-failed');
  host.broken = {}; for (let i = 0; i < 200 && work.notice; i++) await new Promise(r => setTimeout(r, 2)); assert.equal(work.notice, null); assert.equal(host.drafts.size, 1);
});
test('途中保存できないまま終えたら、その後は書こうとしない', async () => {
  const { work, host } = await open(three()); host.broken.draft = '満杯'; work.pick('local'); await host.closing!(); assert.equal(host.ended, 'cancelled');
  host.broken = {}; await new Promise(r => setTimeout(r, 60)); assert.equal(host.drafts.size, 0);
});
test('判断の履歴から戻すと、その競合だけが変わる', async () => {
  const { work, ed } = await open(three()); work.pick('local'); work.check(); work.pick('remote'); work.check(); work.move(1); work.pick('localRemote'); work.check();
  const e = work.history.entries.find(e => e.region === 0 && e.choice === 'local')!; work.revert(e);
  assert.equal(ed.text(), 'a\nx左\nb\ny左\ny右\nc\nz右\nd\n'); assert.equal(work.current, 0); assert.ok(work.history.current(e));
});
test('git の状況が分かれば左右の名前を示し、読めなくても作業はできる', async () => {
  const host = three(), sha = 'a'.repeat(40); host.git = { files: { HEAD: 'ref: refs/heads/main\n', MERGE_HEAD: sha + '\n', MERGE_MSG: "Merge branch 'topic'\n" }, names: { [sha]: ['refs/heads/topic'] } };
  const { work } = await open(host); assert.deepEqual([work.context?.local.name, work.context?.remote.name], ['main', 'topic']);
  const bad = three(); bad.gitState = async () => { throw Error('読めない'); }; const b = await open(bad); assert.equal(b.work.context, null); assert.equal(b.work.phase, 'working');
});
test('見える状態が変わるたびに画面へ知らせ、手が止まると警告を調べ直す', async () => {
  let seen = ''; const look = (w: MergeWork) => JSON.stringify([w.phase, w.current, w.rest(), w.notice?.kind, w.review.open().length]);
  const { work, ed, host } = await open(three(), { changed: w => { seen = look(w); } }), same = () => assert.equal(seen, look(work));
  same(); work.move(1); same(); work.pickRest('local'); same();
  // 開いた直後と、ここまでの操作の分の調べ直しを済ませておく
  for (let i = 0, n = -1; i < 50 && n !== work.revision; i++) { n = work.revision; await new Promise(r => setTimeout(r, 10)); }
  ed.erase('z右\n'); for (let i = 0; i < 200 && !work.review.open().length; i++) await new Promise(r => setTimeout(r, 2)); assert.equal(work.review.open().length, 1); same();
  await work.save(); same(); host.broken.save = '失敗'; await work.save(); assert.equal(work.notice?.kind, 'save-failed'); same();
});
test('開けないファイルは、どのファイルかと理由を示す', async () => {
  await assert.rejects(open(new MemoryHost('a\n', 'b\n', new Uint8Array([1, 0, 2]))), (e: Error) => /^REMOTE: .*バイナリ/.test(e.message) && e.constructor.name === 'Unreadable');
});
test('続けてすぐ選び直しても、手で直した内容と前の判断が履歴に残る', async () => {
  const { work, ed } = await open(three(), { idle: 60_000, wait: 60_000 }); await new Promise(r => setTimeout(r, 20));
  ed.type('y', '手'); work.move(1); work.move(-1); work.pick('local'); work.pick('remote'); work.pick('base'); work.check();
  assert.deepEqual(work.history.entries.map(e => [e.region, e.choice, e.text]), [[1, 'none', '手y\n'], [0, 'local', 'x左\n'], [0, 'remote', 'x右\n'], [0, 'base', 'x\n']]);
});
test('最初からやり直しても、手で書いた内容は判断の履歴から戻せる', async () => {
  const { host } = await again(), { work, ed } = await open(host); work.restart(); work.check();
  const e = work.history.entries.find(e => e.region === 1)!; assert.equal(e?.text, '途中y\n'); work.revert(e); assert.equal(ed.text(), 'a\nx\nb\n途中y\nc\nz右\nd\n');
});
test('再開しても、前に選んだ判断が履歴に残っている', async () => {
  const a = await open(three()); a.work.pick('local'); a.work.pick('remote'); await a.host.closing!();
  const host = three(); host.drafts = a.host.drafts; const { work } = await open(host); work.check(); assert.deepEqual(work.history.entries.map(e => e.choice), ['local', 'remote']);
});
test('確認済みにしただけでも、途中保存される', async () => {
  const { work, host } = await open(three(), { wait: 60_000 }); work.check(); work.confirm([work.review.autos[0]!.key]); await host.closing!();
  assert.equal(JSON.parse([...host.drafts.values()][0]!.text).confirmed.length, 1);
});
test('競合の横から選ぶと、その競合だけが変わって今の対象になる。画面は動かさない', async () => {
  const { work, ed } = await open(three()); assert.equal(work.current, 0); ed.shown = -1;
  work.pick('remote', 1); assert.equal(ed.text(), 'a\nx\nb\ny右\nc\nz右\nd\n'); assert.equal(work.current, 1); assert.equal(ed.marked, 1); assert.equal(ed.shown, -1);
});
test('カーソルを置いた領域が今の対象になり、次の選択はそこに効く。準備中は変えない', async () => {
  const { work, ed } = await open(three()); ed.shown = -1;
  work.enter(1); work.pick('local'); assert.equal(ed.text(), 'a\nx\nb\ny左\nc\nz右\nd\n'); assert.equal(ed.shown, -1);
  let free = () => {}; const host = three(); host.gate = new Promise(r => { free = r; }); const b = await begin(host); b.work.enter(1); assert.equal(b.work.current, 0); free(); await b.ready;
});
test('競合ごとに、手つかず・手で直して未解決・解決済みと、選んだ後の手直しが分かる', async () => {
  const { work, ed } = await open(three()), state = (id: number) => { const x = work.look(id); return [x.state, x.choice, x.touched]; };
  assert.deepEqual([work.look(1).at, work.look(1).all, work.look(2).at], [2, 2, 0]);
  assert.deepEqual(state(1), ['open', 'none', false]); ed.type('y', '手'); assert.deepEqual(state(1), ['typed', 'none', true]);
  work.pick('edited', 1); assert.deepEqual(state(1), ['done', 'edited', false]); assert.deepEqual(state(0), ['open', 'none', false]);
  work.pick('local', 0); assert.deepEqual(state(0), ['done', 'local', false]); ed.type('左', '直し'); assert.deepEqual(state(0), ['done', 'local', true]);
  ed.undo(); ed.undo(); ed.undo(); ed.undo(); assert.deepEqual(state(1), ['open', 'none', false]); assert.equal(state(2)[0], 'done');
});
test('末尾に改行のないファイルの最後の競合も、触れていなければ手つかずと示す', async () => {
  const { work } = await open(new MemoryHost('a\nx', 'a\n左', 'a\n右')); assert.equal(work.look(0).state, 'open'); work.pick('local'); assert.deepEqual([work.look(0).state, work.look(0).touched], ['done', false]);
});
test('手で直した競合に足しても、直した内容は消えない', async () => {
  const { work, ed } = await open(three()); ed.type('y', '手'); work.act(1, 'addRemote'); assert.equal(ed.text(), 'a\nx\nb\n手y\ny右\nc\nz右\nd\n');
  work.pick('local', 0); ed.type('左', '直し'); work.act(0, 'addRemote'); assert.match(ed.text(), /^a\nx直し左\nx右\nb/);
});
test('競合の変更理由は、git の状況が分かるときだけ、左右それぞれ調べる。片方が失敗しても、もう片方は出す', async () => {
  const host = three(); host.git = { files: { HEAD: 'ref: refs/heads/main\n', MERGE_HEAD: 'a'.repeat(40) }, names: {} };
  host.logs.HEAD = { lines: true, commits: [{ id: '1234567', subject: '直す', author: 'a', date: '2026-12-01' }] };
  const { work } = await open(host); await new Promise(r => setImmediate(r));
  const id = work.conflicts[0]!; assert.equal(work.explains(id), true);
  assert.deepEqual(await work.reasons(id), { local: host.logs.HEAD, remote: null });
  assert.deepEqual(host.asked.map(q => q.tip), ['HEAD', 'MERGE_HEAD']);
  const plain = await open(three()); assert.equal(plain.work.explains(plain.work.conflicts[0]!), false); assert.equal(await plain.work.reasons(plain.work.conflicts[0]!), null);
});
test('ほかに未解決のファイルがあれば、次のファイルを知らせる。調べられなくても作業はできる', async () => {
  const host = three(); host.files = { current: 'a', all: ['a', 'b'] };
  const { work } = await open(host); await new Promise(r => setImmediate(r));
  assert.equal(work.files?.next, 'b');
  const plain = await open(three()); await new Promise(r => setImmediate(r)); assert.equal(plain.work.files, null); assert.equal(plain.work.phase, 'working');
});
/** 書き換えがぶつかる競合、左右が行を足した競合、空白だけの違いがある競合 */
const mixed = () => new MemoryHost('p\nm = 1\nq\nr\ns\nt\nu\nx = 1\nv\n', 'p\nm = 2\nq\nr\nleft\ns\nt\nu\n  x = 1\nv\n', 'p\nm = 3\nq\nr\nright\ns\nt\nu\nx = 2\nv\n');
test('未解決の簡単な競合を順に回り、解けたものは除く', async () => {
  const { work } = await open(mixed());
  assert.deepEqual(work.easy(), [1, 2]);
  work.goEasy(); assert.equal(work.current, 1); work.goEasy(); assert.equal(work.current, 2); work.goEasy(); assert.equal(work.current, 1);
  work.pick('localRemote'); assert.deepEqual(work.easy(), [2]);
  work.goEasy(); work.pick('remote'); assert.deepEqual(work.easy(), []);
  work.goEasy(); assert.equal(work.current, 2);
});
test('競合ごとのメモは途中保存に残り、開き直すと戻る。空白だけにすれば消える', async () => {
  const a = await open(three()), [x, y] = a.work.conflicts as [number, number];
  a.work.setMemo(x, '佐藤さんに確認\n税率の扱い'); a.work.setMemo(y, 'あとで消す'); a.work.setMemo(y, '  \n'); await a.work.close();
  const b = three(); b.drafts = a.host.drafts;
  const { work } = await open(b);
  assert.equal(work.memo(x), '佐藤さんに確認\n税率の扱い'); assert.equal(work.memo(y), ''); assert.deepEqual(work.memoed(), [x]);
  assert.equal(work.draft?.kind, 'resumed');
});
test('簡単な競合かどうかは、元のファイルだけで決まるので、1回だけ調べる', async () => {
  const { work } = await open(new MemoryHost('a\nx = 1\nb\ny\nc\n', 'a\n  x = 1\nb\ny左\nc\n', 'a\nx = 2\nb\ny右\nc\n'));
  assert.deepEqual(work.easy(), [0]);
  let reads = 0; work.merge.local = new Proxy(work.merge.local, { get(all, k) { reads++; return Reflect.get(all, k); } });
  assert.deepEqual(work.easy(), [0]); assert.equal(reads, 0);
  work.pick('remote', 0); assert.deepEqual(work.easy(), []); work.pick('none', 0); assert.deepEqual(work.easy(), [0]);
});
