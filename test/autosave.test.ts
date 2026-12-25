import test from 'node:test';
import assert from 'node:assert/strict';
import { AutoSave } from '../src/app/autosave.ts';

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

test('最初の変更はすぐに書き、続く変更はまとめて書く', async () => {
  let n = 0; const a = new AutoSave(async () => { n++; }, () => {}, 60);
  a.touch(); await sleep(15); assert.equal(n, 1); for (let i = 0; i < 10; i++) a.touch(); await sleep(10); assert.equal(n, 1); await sleep(90); assert.equal(n, 2); await sleep(80); assert.equal(n, 2);
});
test('書いている間の変更も、必ず後で書く。同時には書かない', async () => {
  let state = 0, saved = -1, busy = 0, most = 0; const a = new AutoSave(async () => { const s = state; most = Math.max(most, ++busy); await sleep(8); busy--; saved = s; }, () => {}, 5);
  for (let i = 1; i <= 20; i++) { state = i; a.touch(); await sleep(3); } await a.flush(); assert.equal(saved, 20); assert.equal(most, 1);
});
test('止めた後は書かず、再開すると残りを書く', async () => {
  let n = 0, done = 0; const a = new AutoSave(async () => { n++; await sleep(10); done++; }, () => {}, 5);
  a.touch(); await sleep(5); a.touch(); await a.stop(); assert.equal(done, n); const was = n; a.touch(); await a.flush(); await sleep(40); assert.equal(n, was); a.resume(); for (let i = 0; i < 200 && n === was; i++) await sleep(10); assert.equal(n, was + 1);
});
test('書き込みに失敗しても知らせて続ける', async () => {
  let fail = 0, n = 0; const a = new AutoSave(async () => { if (!n++) throw Error('満杯'); }, () => { fail++; }, 5); a.touch(); await a.flush(); a.touch(); await a.flush(); assert.deepEqual([fail, n], [1, 2]);
});
test('何もしなくても、書いている間の変更は後で書かれ、止めた後の変更は書かれない', async () => {
  let n = 0; const until = async (k: number) => { for (let i = 0; i < 200 && n < k; i++) await sleep(5); }; let hold = Promise.resolve(), free = () => {};
  const a = new AutoSave(async () => { n++; await hold; }, () => {}, 1);
  hold = new Promise(r => { free = r; }); a.touch(); await until(1); a.touch(); free(); await until(2); assert.equal(n, 2);
  await a.stop(); const b = new AutoSave(async () => { n++; }, () => {}, 1); await b.stop(); b.touch(); await sleep(30); assert.equal(n, 2); b.resume(); await until(3); assert.equal(n, 3);
});
test('書き込みに1回失敗しても、次の変更を待たずに書き直す', async () => {
  let n = 0, kept = false; const a = new AutoSave(async () => { if (!n++) throw Error('一時的'); kept = true; }, () => {}, 5);
  a.touch(); for (let i = 0; i < 100 && !kept; i++) await sleep(5); assert.ok(kept); await a.stop();
});
test('間を空けない設定でも、失敗した書き直しは間を空ける', async () => {
  let n = 0; const a = new AutoSave(async () => { n++; throw Error('満杯'); }, () => {}, 0);
  a.touch(); await sleep(60); assert.equal(n, 1); await a.stop();
});
