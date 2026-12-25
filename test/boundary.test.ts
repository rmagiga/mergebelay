// 編集部品を差し替えられる状態を保つ: ライブラリに触れてよいのは editors/ の担当ファイルだけ
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';

const own: Record<string, RegExp> = { 'cm.ts': /^@(codemirror|lezer)\//, 'cm-state.ts': /^@codemirror\/(state|commands)$/, 'monaco.ts': /^monaco-editor\// };
const root = join(import.meta.dirname, '../src');
const files = readdirSync(root, { recursive: true }).map(f => String(f).replace(/\\/g, '/')).filter(f => f.endsWith('.ts'));
const imports = (f: string) => [...readFileSync(join(root, f), 'utf8').matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/g)].map(x => x[1]!);

test('編集部品のライブラリは担当ファイルだけが読み込む', () => {
  assert.ok(files.includes('ui/editors/cm.ts') && files.includes('ui/editors/monaco.ts'));
  for (const f of files) {
    const mine = f.startsWith('ui/editors/') ? own[f.slice('ui/editors/'.length)] : undefined;
    // VS Code の拡張側は Node で動くので、Node と VS Code の機能を使う
    const ok = f.startsWith('hosts/vscode-ext/') ? /^(node:|vscode$)/ : mine;
    for (const i of imports(f)) if (!i.startsWith('.')) assert.ok(ok?.test(i), `${f} が ${i} を読み込んでいる`);
  }
});
test('層は決めた向きにだけ依存する', () => {
  const may: Record<string, RegExp> = { core: /^core\//, app: /^(app|core)\//, ui: /^(ui|app|core)\//, hosts: /^(app|core)\// };
  for (const f of files) for (const i of imports(f)) {
    const layer = f.split('/')[0]!; assert.ok(may[layer], `${f} はどの層でもない`); if (!i.startsWith('.')) continue;
    const to = posix.join(posix.dirname(f), i);
    if (f.startsWith('hosts/vscode-ext/') && to.startsWith('hosts/vscode-ext/')) continue;
    assert.match(to, may[layer]!, `${f} が ${to} を読み込んでいる`);
    if (f === 'ui/editors/cm.ts' && to === 'ui/editors/cm-state.ts') continue;
    if (f === 'ui/editors/monaco.ts' && to === 'ui/editors/monaco-lang.ts') continue;
    assert.ok(!to.startsWith('ui/editors/'), `${f} が ${to} を読み込んでいる`);
    if (f.startsWith('ui/editors/')) assert.match(to, /^(ui\/(adapter|wording)\.ts|core\/)/, `${f} が ${to} を読み込んでいる`);
  }
});
test('アプリの種類に触れるのは hosts だけ、画面に触れるのは ui と hosts だけ', () => {
  for (const f of files) {
    const t = readFileSync(join(root, f), 'utf8').replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');
    if (!f.startsWith('hosts/')) assert.doesNotMatch(t, /__TAURI__|acquireVsCodeApi/, f);
    // 保存先が、窓を開くたびに変わる作業フォルダの中になる
    assert.doesNotMatch(t, /\blocalStorage\b/, f);
    if (/^(core|app)\//.test(f)) assert.doesNotMatch(t, /\b(window|document|navigator|localStorage)\b[.\[]/, f);
  }
});
