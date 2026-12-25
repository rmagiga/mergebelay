// 解決レポート。どの競合をどう解いたかを、レビューする人に渡せる文章にする
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryHost, open } from './work.ts';
import { handoff, report } from '../src/ui/report.ts';
import { speak } from '../src/core/messages.ts';

const names = { local: 'main', remote: 'topic' }, sha = 'a'.repeat(40);
const host = () => {
  const h = new MemoryHost('a\nx\nb\ny\nc\nz\nd\n', 'a\nx左\nb\ny左\nc\nz\nd\n', 'a\nx右\nb\ny右\nc\nz右\nd\n');
  h.git = { files: { HEAD: 'ref: refs/heads/main\n', MERGE_HEAD: sha + '\n', MERGE_MSG: "Merge branch 'topic'\n" }, names: { [sha]: ['refs/heads/topic'] } };
  h.logs = { HEAD: { lines: true, commits: [{ id: '1111111', subject: '値引きを変える', author: '佐藤', date: '2026-12-01' }] }, MERGE_HEAD: { lines: false, commits: [] } };
  return h;
};

test('競合ごとの選び方、左右の変更理由、解いた内容を書く', async () => {
  const { work, ed } = await open(host());
  work.file = 'src/a.ts'; work.pick('local', work.conflicts[0]!); ed.type('左', '新');
  assert.equal(await report(work, names), [
    '# 競合の解決レポート', '',
    '- 作業: topic を main へ(merge)', '- ファイル: src/a.ts', '- 競合 2 件・残り 1 件', '- 自動で取り込んだ所 1 件', '',
    '## 競合 1: ✓ main を採用・手直しあり', '',
    '- main の変更: 値引きを変える(佐藤・2026-12-01・1111111)', '- topic の変更: コミットはありません。', '',
    '```', 'x新左', '```', '',
    '## 競合 2: ! 未解決', '',
    '- main の変更: 値引きを変える(佐藤・2026-12-01・1111111)', '- topic の変更: コミットはありません。', '',
    // 手直しで行の中身が変わったので、確認の欄と同じ警告が残る
    '## 確認が残っている所 1 件', '', '- 競合 1: main で足した行が見当たりません', '  - x左', '',
  ].join('\n'));
});
test('残った確認事項を書き、変更理由を調べられなければ省く', async () => {
  const h = host(); h.git = { files: {}, names: {} };
  const { work, ed } = await open(h);
  work.pickRest('local'); ed.erase('z右\n'); ed.type('a', '```\n');
  const text = await report(work, names);
  assert.doesNotMatch(text, /作業|ファイル:|変更:/);
  assert.match(text, /## 確認が残っている所 1 件\n\n- 自動で取り込んだ所: topic で足した行が見当たりません\n  - z右\n$/);
});
test('長い内容は20行まで。内容に ``` があれば、長い囲みにする', async () => {
  const many = Array.from({ length: 30 }, (_, i) => 'l' + i).join('\n');
  const { work } = await open(new MemoryHost('a\nx\nz\n', `a\n\`\`\`\n${many}\nz\n`, 'a\ny\nz\n'));
  work.pick('local');
  const text = await report(work, names);
  assert.match(text, /\n````\n```\nl0\n/); assert.match(text, /l18\n````\n\(ほか 11 行\)\n/); assert.doesNotMatch(text, /l19/);
});
test('英語の環境では、英語で書く', async () => {
  const { work } = await open(host()); work.pickRest('remote');
  try { speak('en'); const text = await report(work, names); assert.match(text, /^# Merge conflict report\n/); assert.match(text, /## Conflict 1: ✓ Take topic/); } finally { speak('ja'); }
});
test('メモは、解いた競合にも未解決の競合にも書く。続きの行は字下げする', async () => {
  const h = host(); h.git = { files: {}, names: {} };
  const { work } = await open(h), [x, y] = work.conflicts as [number, number];
  work.pick('local', x); work.setMemo(x, '税率を確認した'); work.setMemo(y, '佐藤さんに聞く\n\n- 端数の扱い\n');
  const text = await report(work, names);
  assert.match(text, /## 競合 1: ✓ main を採用\n\n- メモ: 税率を確認した\n\n```\nx左/);
  assert.match(text, /## 競合 2: ! 未解決\n\n- メモ: 佐藤さんに聞く\n\n  - 端数の扱い\n$/);
});
test('引き継ぎは、未解決の競合だけを、分岐前と左右の内容、理由、メモを付けて書く', async () => {
  const { work, ed } = await open(host());
  work.file = 'src/a.ts'; const [x, y] = work.conflicts as [number, number];
  work.pick('local', x); work.setMemo(y, '端数は誰が決めるか');
  assert.equal(await handoff(work, names), [
    '# 競合の引き継ぎ', '',
    '- 作業: topic を main へ(merge)', '- ファイル: src/a.ts', '- 未解決の競合 1 件', '',
    '## 競合 2: 結果の 4 行目', '',
    '- メモ: 端数は誰が決めるか', '- main の変更: 値引きを変える(佐藤・2026-12-01・1111111)', '- topic の変更: コミットはありません。', '',
    '### 分岐前(4 行目)', '', '```', 'y', '```', '',
    '### main(4 行目)', '', '```', 'y左', '```', '',
    '### topic(4 行目)', '', '```', 'y右', '```', '',
  ].join('\n'));
  ed.type('y', '直'); assert.match(await handoff(work, names), /### 手直し中の内容\n\n```\n直y\n```\n$/);
});
test('引き継ぎは、空の側を言葉で示し、200行を超える内容は省く', async () => {
  const many = Array.from({ length: 230 }, (_, i) => 'l' + i).join('\n');
  const { work } = await open(new MemoryHost('a\nx\nz\n', `a\n${many}\nz\n`, 'a\nz\n'));
  const text = await handoff(work, names);
  assert.match(text, /### topic\n\n\(空\)\n/); assert.match(text, /l199\n```\n\(ほか 30 行\)\n/); assert.doesNotMatch(text, /l200\n/);
});
test('変更理由は、同時に調べる数を絞り、一度調べたら使い回す。調べられなかったものは、次に調べ直す', async () => {
  const n = 12, text = (s: string) => Array.from({ length: n }, (_, i) => `k${i}\n${s}${i}\n`).join(''), h = new MemoryHost(text('x'), text('l'), text('r')), plain = host();
  h.git = plain.git; h.logs = plain.logs; let now = 0, most = 0; const ask = h.commits.bind(h);
  h.commits = async q => { most = Math.max(most, ++now); await new Promise(r => setTimeout(r, 1)); now--; return ask(q); };
  const { work } = await open(h); assert.equal(work.conflicts.length, n);
  const { MERGE_HEAD, ...only } = plain.logs; h.logs = only; await work.reasons(work.conflicts[0]!); assert.equal(h.asked.length, 2); h.logs = plain.logs;
  const first = await report(work, names); assert.equal(h.asked.length, 2 + n * 2); assert.ok(most > 2 && most <= 6, String(most));
  assert.equal(await report(work, names), first); await handoff(work, names); await work.reasons(work.conflicts[0]!); assert.equal(h.asked.length, 2 + n * 2);
});
