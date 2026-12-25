// 使い方: node build.mjs            製品用。編集部品は cm だけを入れる
//         node build.mjs monaco     製品用。編集部品を monaco に替える
//         node build.mjs --selftest 動作テスト用。両方の編集部品とテストを入れる
import { build } from 'esbuild';
import { readFileSync, writeFileSync, rmSync, mkdirSync, readdirSync, statSync } from 'node:fs';
const all = readdirSync('src/ui/editors').filter(f => !f.includes('-')).map(f => f.replace(/\.ts$/, ''));
const selftest = process.argv.includes('--selftest'), name = process.argv.slice(2).find(x => !x.startsWith('--'));
const picked = selftest && !name ? all : [name ?? 'cm'];
if (!picked.every(e => all.includes(e))) { console.error(`編集部品は ${all.join('、')} から選ぶ`); process.exit(1); }
rmSync('dist', { recursive: true, force: true }); mkdirSync('dist');
const common = { bundle: true, minify: true, format: 'esm', target: 'es2022', loader: { '.ttf': 'file' }, logLevel: 'warning', legalComments: 'none' };
const bundled = new Set();
for (const e of picked) {
  // 編集部品、画面の枠、アプリとのつなぎを組み合わせるのは、ここだけ
  const contents = `import { editor } from './editors/${e}.ts'; import { start } from './shell.ts'; import { host } from '../hosts/tauri.ts'; ${selftest ? `import { run } from '../../test/in-app.ts'; start(editor, host).then(run);` : 'start(editor, host);'}`;
  const { metafile } = await build({ ...common, metafile: true, splitting: true, stdin: { contents, resolveDir: 'src/ui', sourcefile: `${e}.ts`, loader: 'ts' }, entryNames: e, outdir: 'dist', chunkNames: e + '-[hash]' });
  for (const o of Object.values(metafile.outputs)) for (const [f, x] of Object.entries(o.inputs)) { const n = /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(f)?.[1]; if (n && x.bytesInOutput) bundled.add(n); }
  let css = ''; try { css = readFileSync(`dist/${e}.css`, 'utf8'); } catch {}
  writeFileSync(`dist/${e}.css`, css + readFileSync('src/ui/style.css', 'utf8'));
  // 製品用は、どの編集部品でも同じ名前にして、アプリ側を変えずに済ませる
  writeFileSync(`dist/${selftest ? e : 'index'}.html`, readFileSync('src/ui/index.html', 'utf8').replaceAll('{{editor}}', e));
}
if (picked.includes('monaco')) await build({ ...common, entryPoints: { 'editor.worker': 'node_modules/monaco-editor/esm/vs/editor/editor.worker.js' }, outdir: 'dist' });
// ライセンス表示を作るときに使う、実際に入ったライブラリの一覧
mkdirSync('src-tauri/target', { recursive: true }); writeFileSync('src-tauri/target/bundled.json', JSON.stringify([...bundled].sort()));
for (const f of readdirSync('dist')) console.log(f, (statSync('dist/' + f).size / 1024).toFixed(0) + ' KB');
