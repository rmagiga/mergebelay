// 英語の文書が、日本語の文書や画面の言葉とずれないことを確かめる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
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
test('macOS と Linux の導入手順は、日本語版と英語版で貼り付ける内容が同じで、画面の言葉に合う', () => {
  const guide = read('docs/installation-macos-linux.md'), mine = read('docs/導入手順-macOS-Linux.md');
  // 例の「<名前>」のほかは、言葉を除いて同じ
  assert.doesNotMatch(guide, JAPANESE); assert.deepEqual(blocks(guide), blocks(mine));
  for (const word of [en.page.save, en.page.regAdd, en.page.regRemove, en.start.gitAdd]) assert.ok(guide.includes(`"${word}"`), word);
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
test('README は、画面の画像があり、使い方と開発の説明を別の文書に任せる', () => {
  for (const [readme, use, dev, image] of [['README.md', '使い方.md', '開発.md', 'merge-ja'], ['README.en.md', 'user-guide.md', 'development.md', 'merge-en']] as const) {
    const text = read(readme);
    for (const x of [`](docs/${use})`, `](docs/${dev})`, `docs/images/${image}.png`]) assert.ok(text.includes(x), `${readme} に ${x}`);
    assert.doesNotMatch(text, /npm |cargo |src\//);
  }
});
test('使い方のキーの表は、導入手順と同じ', () => {
  for (const file of ['docs/使い方.md', 'docs/user-guide.md']) assert.deepEqual(keys(read(file)), keys(ja), file);
  for (const file of ['docs/user-guide.md', 'docs/development.md']) assert.doesNotMatch(read(file), JAPANESE);
});
test('文書のリンクと画像の先がある', () => {
  for (const file of ['README.md', 'README.en.md', 'DESIGN.md', ...readdirSync(new URL('../docs/', import.meta.url)).filter(f => f.endsWith('.md')).map(f => 'docs/' + f)]) {
    for (const m of read(file).matchAll(/\]\(<?([^)>#\s]+)|(?:src|srcset)="([^"]+)"/g)) { const to = m[1] ?? m[2]!; if (!/^https?:/.test(to)) assert.ok(existsSync(new URL(to, new URL('../' + file, import.meta.url))), `${file}: ${to}`); }
  }
});
