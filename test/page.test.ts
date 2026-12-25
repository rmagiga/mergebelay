// 画面の部品と言葉のつながりを、画面を動かさずに確かめる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { t } from '../src/core/messages.ts';

const ui = join(import.meta.dirname, '../src/ui'), html = readFileSync(join(ui, 'index.html'), 'utf8');
const all = (s: string, re: RegExp) => [...new Set([...s.matchAll(re)].map(x => x[1]!))];

test('コードが使う部品は、すべて画面にあり、名前は重ならない', () => {
  const ids = [...html.matchAll(/\sid="?([\w-]+)/g)].map(x => x[1]!);
  assert.equal(new Set(ids).size, ids.length);
  const used = all(readdirSync(ui).filter(f => f.endsWith('.ts')).map(f => readFileSync(join(ui, f), 'utf8')).join('\n'), /\bel\('([\w-]+)'\)/g);
  assert.ok(used.length > 20); assert.deepEqual(used.filter(id => !ids.includes(id)), []);
});
test('画面に入れる言葉は、すべて決めてある', () => {
  const keys = all(html, /data-(?:text|title|label)="?(\w+)/g);
  assert.ok(keys.length > 10); assert.deepEqual(keys.filter(k => typeof (t.page as Record<string, unknown>)[k] !== 'string'), []);
});
