// 設定を、次に開いた画面でも使えること
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SettingsHost } from '../src/app/host.ts';
import { loadSaved, readSaved, writeSaved } from '../src/ui/saved.ts';

function host(file: Record<string, string> = {}): SettingsHost { return { read: async () => ({ ...file }), write: async (key, value) => { file[key] = value; } }; }

test('変えた設定は、すぐに読め、次に開いたときも同じになる', async () => {
  const h = host({ stacked: '1' });
  await loadSaved(h); assert.deepEqual([readSaved('stacked'), readSaved('code-font')], ['1', null]);
  writeSaved('code-font', '18'); assert.equal(readSaved('code-font'), '18');
  await loadSaved(host()); assert.equal(readSaved('code-font'), null);
  await loadSaved(h); assert.deepEqual([readSaved('stacked'), readSaved('code-font')], ['1', '18']);
});
test('読み書きできなくても止まらず、その回だけ効く', async () => {
  const no = async () => { throw new Error('書けない'); };
  await loadSaved({ read: no, write: no }); assert.equal(readSaved('code-font'), null);
  writeSaved('code-font', '16'); await new Promise(r => setTimeout(r)); assert.equal(readSaved('code-font'), '16');
});
