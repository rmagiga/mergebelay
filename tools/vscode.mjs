// VS Code の拡張機能を作る。使い方: node tools/vscode.mjs
// vscode/dist に組み立て、release/mergebelay-<版>.vsix にまとめる。どこにも送らない
import { build } from 'esbuild';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { themed } from '../src/hosts/vscode-ext/theme.ts';
import { npmLicenses } from './licenses.mjs';
import { makeZip } from './zip.mjs';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version, manifest = JSON.parse(readFileSync('vscode/package.json', 'utf8'));
if (manifest.version !== version) throw new Error(`版がそろっていません: ${version}、${manifest.version}`);

rmSync('vscode/dist', { recursive: true, force: true }); mkdirSync('vscode/dist');
const common = { bundle: true, minify: true, target: 'es2022', logLevel: 'warning', legalComments: 'none', metafile: true };
// 画面: 編集部品、画面の枠、拡張側とのつなぎを組み合わせる
const web = await build({ ...common, format: 'esm', outfile: 'vscode/dist/webview.js', stdin: { contents: "import { editor } from './editors/cm.ts'; import { start } from './shell.ts'; import { connect } from '../hosts/vscode.ts'; start(editor, connect());", resolveDir: 'src/ui', sourcefile: 'webview.ts', loader: 'ts' } });
const ext = await build({ ...common, platform: 'node', format: 'cjs', external: ['vscode'], entryPoints: ['src/hosts/vscode-ext/extension.ts'], outfile: 'vscode/dist/extension.cjs' });
writeFileSync('vscode/dist/webview.css', themed(readFileSync('src/ui/style.css', 'utf8').replace(/\r\n/g, '\n')));
writeFileSync('vscode/dist/index.html', readFileSync('src/ui/index.html', 'utf8')
  .replace('<link rel="stylesheet" href="{{editor}}.css">', '<meta http-equiv="Content-Security-Policy" content="{{csp}}"><link rel="stylesheet" href="{{css}}">')
  .replace('<script type="module" src="{{editor}}.js">', '<script type="module" nonce="{{nonce}}" src="{{js}}">'));

const names = new Set();
for (const r of [web, ext]) for (const o of Object.values(r.metafile.outputs)) for (const [f, x] of Object.entries(o.inputs)) { const n = /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(f)?.[1]; if (n && x.bytesInOutput) names.add(n); }

const files = {};
for (const f of ['package.json', 'package.nls.json', 'package.nls.ja.json', ...readdirSync('vscode/dist').map(f => 'dist/' + f)]) files['extension/' + f] = readFileSync('vscode/' + f);
files['extension/LICENSE.txt'] = readFileSync('LICENSE');
files['extension/LICENSES.txt'] = Buffer.from(npmLicenses([...names].sort()));
files['extension.vsixmanifest'] = Buffer.from(`<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsix-schema/2011">
  <Metadata>
    <Identity Language="en-US" Id="${manifest.name}" Version="${version}" Publisher="${manifest.publisher}"/>
    <DisplayName>${manifest.displayName}</DisplayName>
    <Description xml:space="preserve">Resolve git conflicts, check the result and step back</Description>
    <Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="${manifest.engines.vscode}"/><Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace"/></Properties>
    <License>extension/LICENSE.txt</License>
  </Metadata>
  <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
  <Dependencies/>
  <Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/><Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE.txt" Addressable="true"/></Assets>
</PackageManifest>
`);
files['[Content_Types].xml'] = Buffer.from('<?xml version="1.0" encoding="utf-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="json" ContentType="application/json"/><Default Extension="cjs" ContentType="application/javascript"/><Default Extension="js" ContentType="application/javascript"/><Default Extension="css" ContentType="text/css"/><Default Extension="html" ContentType="text/html"/><Default Extension="txt" ContentType="text/plain"/><Default Extension="vsixmanifest" ContentType="text/xml"/></Types>\n');

mkdirSync('release', { recursive: true });
const vsix = `release/mergebelay-${version}.vsix`, zip = makeZip(files);
writeFileSync(vsix, zip);
console.log(`${vsix} ${(zip.length / 1e3).toFixed(0)} KB、ライブラリ ${names.size} 個`);
