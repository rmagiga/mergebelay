// 配布物に入るライブラリのライセンス表示を作る。使い方: licenses() が本文を返す
// 実際に入るものだけを対象にし、文書が見つからないものがあれば止める
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const TARGET = 'x86_64-pc-windows-msvc';
const text = f => readFileSync(f, 'utf8').replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').trim();
const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

/** 文書を同梱していない部品。同じ配布元の文書か、宣言しているライセンスの標準の文を使う */
const BORROW = { 'alloc-stdlib': 'alloc-no-stdlib', selectors: 'cssparser' };
const STANDARD = { 'webview2-com': `MIT License\n\nCopyright (c) webview2-rs authors (https://github.com/wravery/webview2-rs)\n\n${MIT}` };
STANDARD['webview2-com-sys'] = STANDARD['webview2-com'];

function crates() {
  const m = JSON.parse(execFileSync('cargo', ['metadata', '--offline', '--locked', '--format-version', '1', '--filter-platform', TARGET, '--features', 'custom-protocol', '--manifest-path', 'src-tauri/Cargo.toml'], { encoding: 'utf8', maxBuffer: 1 << 28 }));
  const pkg = new Map(m.packages.map(p => [p.id, p])), node = new Map(m.resolve.nodes.map(n => [n.id, n])), seen = new Set();
  // 組み立てのときだけ動くもの(build、proc-macro)は配布物に入らない
  const walk = id => {
    if (seen.has(id) || pkg.get(id).targets.some(t => t.kind.includes('proc-macro'))) return;
    seen.add(id); for (const d of node.get(id).deps) if (d.dep_kinds.some(k => k.kind === null)) walk(d.pkg);
  };
  walk(m.resolve.root); seen.delete(m.resolve.root);
  return [...seen].map(id => { const p = pkg.get(id); return { name: p.name, version: p.version, license: p.license, url: p.repository ?? `https://crates.io/crates/${p.name}`, dir: dirname(p.manifest_path) }; });
}
function modules(names = JSON.parse(text('src-tauri/target/bundled.json'))) {
  return names.map(name => { const dir = join('node_modules', name), p = JSON.parse(text(join(dir, 'package.json'))); return { name, version: p.version, license: p.license, url: (p.repository?.url ?? p.homepage ?? '').replace(/^git\+/, ''), dir }; });
}
function files(dir, license) {
  const all = readdirSync(dir, { withFileTypes: true }).filter(f => f.isFile() && /licen[sc]e|copying|notice|copyright/i.test(f.name) && !/\.(spdx|rs|js|toml)$/i.test(f.name)).map(f => f.name);
  // どちらかを選べるときは、著作権の表示が入っている MIT を選ぶ。NOTICE は必ず残す
  if (/\bOR\b|\//.test(license ?? '') && !/\bAND\b/.test(license)) { const mit = all.filter(f => /mit/i.test(f)); if (mit.length) return [...mit, ...all.filter(f => /notice|copyright/i.test(f))]; }
  return all;
}

/** 同じ文書を持つ部品をまとめる。文書が見つからない部品があれば止める */
function grouped(list) {
  const groups = new Map(), missing = [];
  for (const p of list) {
    let from = p; if (BORROW[p.name]) from = list.find(x => x.name === BORROW[p.name]);
    const body = files(from.dir, from.license).map(f => text(join(from.dir, f))).join('\n\n----\n\n') || STANDARD[p.name];
    if (!body || !p.license) { missing.push(`${p.name} ${p.version} (${p.license})`); continue; }
    (groups.get(body) ?? groups.set(body, []).get(body)).push(p);
  }
  if (missing.length) throw new Error('ライセンスの文書が見つかりません: ' + missing.join('、'));
  return groups;
}
const line = '='.repeat(78);
const section = ([body, ps]) => `${line}\n${ps.map(p => `${p.name} ${p.version} (${p.license}) ${p.url}`).join('\n')}\n${line}\n\n${body}`;

/** npm のライブラリだけを含む配布物の表示 */
export const npmLicenses = names => ['MergeBelay が使っているライブラリのライセンス / Libraries used by MergeBelay', ...[...grouped(modules(names))].map(section)].join('\n\n\n') + '\n';

export function licenses() {
  const list = [...modules(), ...crates()].sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const loader = text('tools/webview2-sdk-license.txt');
  const parts = [`MergeBelay が使っているライブラリのライセンス

この配布物には、次の ${list.length + 1} 個のライブラリと Rust の標準ライブラリが含まれる。
Rust の標準ライブラリの分は LICENSES-rust.html にある。
MPL-2.0 のライブラリは変更せずに使っている。ソースコードは、それぞれに書いた場所と
https://crates.io/ から入手できる。

This package contains the libraries listed below and the Rust standard library (see LICENSES-rust.html).
MPL-2.0 libraries are used unmodified. Their source code is available at the location given for each
and from https://crates.io/.`];
  parts.push(...[...grouped(list)].map(section));
  parts.push(`${line}\nMicrosoft WebView2 SDK (WebView2Loader)\n${line}\n\n${loader}`);
  return { text: parts.join('\n\n\n') + '\n', count: list.length + 1 };
}
/** Rust の標準ライブラリの著作権表示。Rust の配布物に入っているものをそのまま使う */
export function rustNotice() {
  const f = join(execFileSync('rustc', ['--print', 'sysroot'], { encoding: 'utf8' }).trim(), 'share/doc/rust/COPYRIGHT-library.html');
  if (!existsSync(f)) throw new Error('Rust の著作権表示が見つかりません: ' + f);
  return readFileSync(f);
}
