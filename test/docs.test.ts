// 英語の文書が、日本語の文書や画面の言葉とずれないことを確かめる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { en } from '../src/core/messages-en.ts';

const read = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ja = read('docs/導入手順.md');
const JAPANESE = /[ぁ-んァ-ヶ一-龠「」、。]/;
/** 貼り付けて使う設定と命令 */
const blocks = (text: string) => [...text.matchAll(/```(\w+)\n([\s\S]*?)```/g)].map(m => m[0]);
/** 表のキーの列。区切りの書き方だけをそろえる */
const keys = (text: string) => text.split('\n').filter(l => /^\|.*(F\d|Alt\+|Ctrl\+)/.test(l)).map(l => l.split('|')[2]!.trim().replace(/、/g, ', '));

test('英語の導入手順は、貼り付ける内容とキーが日本語版と同じ', () => {
  const guide = read('docs/installation.md');
  assert.doesNotMatch(guide, JAPANESE);
  assert.deepEqual(blocks(guide), blocks(ja));
  assert.equal(keys(ja).length, 10); assert.deepEqual(keys(guide), keys(ja));
});
test('英語の導入手順は、画面の言葉を画面のとおりに書く', () => {
  const guide = read('docs/installation.md'), g = en.gutter;
  for (const word of [en.page.save, en.page.cancel, g.takeRight, g.accept.replace('\n', ' '), g.next.replace('\n', ' ').replace(' ↓', ''), g.more.replace(' ▾', ''), en.view.show, en.keys.open, en.page.close, en.compare.next]) assert.ok(guide.includes(`"${word}"`), word);
});
test('英語の README は、日本語を含まず、英語の導入手順を指す', () => {
  const readme = read('README.en.md');
  assert.doesNotMatch(readme, JAPANESE);
  assert.match(readme, /\]\(docs\/installation\.md\)/);
  assert.match(read('README.md'), /\]\(README\.en\.md\)/);
});
