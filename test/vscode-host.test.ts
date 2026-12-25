// VS Code の画面と拡張側のやり取り。VS Code は起動しない
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connect } from '../src/hosts/vscode.ts';
import { themed } from '../src/hosts/vscode-ext/theme.ts';

function fake() {
  const sent: { id: number; name: string; args: unknown[] }[] = []; let hear = (_: unknown) => {};
  const host = connect({ postMessage: x => { sent.push(x as typeof sent[0]); } }, f => { hear = f; });
  return { host, sent, reply: (x: unknown) => hear(x) };
}

test('呼び出しはすぐ拡張側へ送り、返事の順が違っても合う方に返す', async () => {
  const { host, sent, reply } = fake();
  const a = host.merge.findDraft('k'), b = host.merge.writeDraft('k', '中身');
  assert.deepEqual(sent.map(m => [m.name, m.args]), [['findDraft', ['k']], ['writeDraft', ['k', '中身']]]);
  reply({ reply: sent[1]!.id }); reply({ reply: sent[0]!.id, value: { text: null, older: null } });
  await b; assert.deepEqual(await a, { text: null, older: null });
});
test('拡張側の失敗は、理由の付いた失敗になる', async () => {
  const { host, sent, reply } = fake(); const a = host.merge.save(new Uint8Array([1]), false);
  reply({ reply: sent[0]!.id, error: '書けません' }); await assert.rejects(a, /書けません/);
});
test('途中保存は間を空けずに渡し、比較と開始画面は持たない', () => {
  const { host } = fake(); assert.equal(host.merge.draftWait, 0); assert.ok(!host.compare && !host.start);
});
test('配色は、OS ではなく VS Code の明暗に合わせる', () => {
  const css = themed(':root { --ink: #000; }\n@media (prefers-color-scheme: dark) { :root { --ink: #fff;\n  --x: 1; } }\n.a {}');
  assert.ok(!css.includes('prefers-color-scheme'));
  assert.match(css, /body\.vscode-dark[^{]*\{ --ink: #fff;\n  --x: 1; color-scheme: dark; \}/);
  assert.throws(() => themed(':root {}'));
});
test('画面の言葉は、VS Code の表示言語に合わせる', () => {
  assert.equal(connect({ postMessage() {} }, () => {}, 'en').lang, 'en');
});
