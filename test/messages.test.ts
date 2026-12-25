// 画面の文言は core/messages.ts の1か所に置き、同じことは同じ言葉で言う
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { speak, t } from '../src/core/messages.ts';

const root = join(import.meta.dirname, '../src'), JAPANESE = /[ぁ-んァ-ヶ一-龠]/;
/** 確認済みの印として途中保存に残る名前。画面には出さず、変えると印が外れる */
const KEYS = /'(警告|印|取込)'/g;
const code = (f: string) => readFileSync(join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, '').replace(/(^|\s)\/\/.*$/gm, '').replace(KEYS, "''");

test('画面の文言は、messages.ts のほかに書かない', () => {
  const files = readdirSync(root, { recursive: true }).map(f => String(f).replace(/\\/g, '/')).filter(f => /\.(ts|html)$/.test(f) && f !== 'core/messages.ts');
  assert.ok(files.includes('ui/index.html'));
  assert.deepEqual(files.flatMap(f => code(f).split('\n').filter(l => JAPANESE.test(l)).map(l => `${f}: ${l.trim().slice(0, 60)}`)), []);
});
test('手直しと、その内容で解決する操作は、どこでも同じ言葉で言う', () => {
  const all = readFileSync(join(root, 'core/messages.ts'), 'utf8');
  assert.doesNotMatch(all, /手で直|手で編集|今の内容で解決/);
  assert.equal(t.acceptEdited, 'この内容で解決');
  assert.ok(t.hint.typed.includes(`「${t.acceptEdited}」`));
});
test('知らせで引くボタンの名前は、ボタンと同じ', () => {
  for (const said of [t.notice.review(2), t.notice.outputChanged]) assert.ok(said.includes(`「${t.page.save}」`), said);
});
test('短くても取り違えない言葉にする', () => {
  assert.deepEqual([t.base, t.baseAction, t.showBase, t.hideBase], ['分岐前', '分岐前に戻す', '分岐前を見る', '分岐前を閉じる']);
  assert.deepEqual([t.page.cancel, t.draft.restart, t.gutter.more, t.page.nextOpen, t.review.markerTitle(2)], ['中断', '最初に戻す', 'ほか ▾', '次の未解決', '競合の印 2 件']);
});
test('検索欄の言葉は、ライブラリが出すものをすべて日本語にする', () => {
  const lib = readFileSync(join(root, '../node_modules/@codemirror/search/dist/index.js'), 'utf8');
  const used = [...new Set([...lib.matchAll(/phrase\((?:view, )?"([^"]+)"/g)].map(x => x[1]!))];
  assert.ok(used.includes('Find') && used.includes('Go to line'), String(used));
  assert.deepEqual(used.filter(w => !JAPANESE.test((t.search as Record<string, string>)[w] ?? '')), []);
});
test('日本語でない環境では、英語の言葉にする', () => {
  try {
    speak('en-US');
    assert.equal(t.lang, 'en'); assert.equal(t.page.save, 'Save & exit'); assert.equal(t.conflict(3), 'Conflict 3');
    // 日本語の混ざりがないことを、数や名前を入れた文でも確かめる
    const said = (x: unknown): string[] => typeof x === 'string' ? [x] : typeof x === 'function' ? [String(x(2, 'main', 'x')), String(x('', 1, 2))] : Object.values(x as object).flatMap(said);
    assert.deepEqual(said(t).filter(s => JAPANESE.test(s) || /[　「」、。（）・]/.test(s) || s.includes('undefined')), []);
  } finally { speak('ja-JP'); }
  assert.equal(t.lang, 'ja'); speak('fr-FR'); assert.equal(t.lang, 'en'); speak('ja');
});
