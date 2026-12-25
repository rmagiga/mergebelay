// MergeBelay 自身のライセンスの記載がそろっているかを確かめる。配布物に入ることは test/package.mjs で確かめる
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const text = (f: string) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');

test('LICENSE は MIT で、著作権者を書いてある', () => {
  const t = text('LICENSE');
  assert.match(t, /^MIT License\n\nCopyright \(c\) 2026 rmagiga\n\nPermission is hereby granted, free of charge,/);
  assert.match(t, /THE SOFTWARE IS PROVIDED "AS IS"[\s\S]*SOFTWARE\.\n$/);
});

test('設定の記載が LICENSE とそろっている', () => {
  for (const f of ['package.json', 'vscode/package.json']) assert.equal(JSON.parse(text(f)).license, 'MIT', f);
  assert.equal(JSON.parse(text('package-lock.json')).packages[''].license, 'MIT');
  assert.match(text('src-tauri/Cargo.toml').split('\n\n')[0]!, /^license = "MIT"$/m);
});

test('README から LICENSE をたどれる', () => {
  for (const f of ['README.md', 'README.en.md']) assert.match(text(f), /\[MIT[^\]]*\]\(LICENSE\)/, f);
});
