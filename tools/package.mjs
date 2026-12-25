// Windows 用の配布物を作る。使い方: node tools/package.mjs
// release/mergebelay-<版>-windows-x64.zip ができる。どこにも送らない
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { licenses, rustNotice } from './licenses.mjs';
import { makeZip } from './zip.mjs';

if (process.platform !== 'win32') throw new Error('今は Windows でだけ作れる');
const version = JSON.parse(readFileSync('package.json', 'utf8')).version, conf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')).version;
const cargo = /^version = "(.*)"$/m.exec(readFileSync('src-tauri/Cargo.toml', 'utf8'))[1];
if (version !== conf || version !== cargo) throw new Error(`版がそろっていません: ${[version, conf, cargo].join('、')}`);

const run = (c, a, env = {}) => execFileSync(c, a, { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, ...env } });
run(process.execPath, ['build.mjs']);
// 組み立てた人のフォルダ名が実行ファイルに残らないように置き換える。設定が変わると全部を作り直すので、置き場所を分ける
const home = process.env.CARGO_HOME ?? join(homedir(), '.cargo'), sysroot = execFileSync('rustc', ['--print', 'sysroot'], { encoding: 'utf8' }).trim();
const flags = [`--remap-path-prefix=${home}=cargo`, `--remap-path-prefix=${sysroot}=rust`, `--remap-path-prefix=${resolve('.')}=mergebelay`];
run('cargo', ['build', '--quiet', '--release', '--locked', '--features', 'custom-protocol', '--manifest-path', 'src-tauri/Cargo.toml', '--target-dir', 'src-tauri/target/package'], { CARGO_ENCODED_RUSTFLAGS: flags.join('\x1f') });
const exe = readFileSync('src-tauri/target/package/release/mergebelay.exe');
inspect(exe);

const notice = licenses();
// メモ帳で確実に読めるように、BOM と CRLF を付ける
const note = t => Buffer.from('\ufeff' + t.replace(/\r\n?/g, '\n').replace(/\n/g, '\r\n'));
const name = `mergebelay-${version}-windows-x64`, zip = makeZip({ 'mergebelay.exe': exe, 'README.txt': note(readFileSync('docs/導入手順.md', 'utf8')), 'README.en.txt': note(readFileSync('docs/installation.md', 'utf8')), 'LICENSE.txt': note(readFileSync('LICENSE', 'utf8')), 'LICENSES.txt': note(notice.text), 'LICENSES-rust.html': rustNotice() });
rmSync('release', { recursive: true, force: true }); mkdirSync('release'); writeFileSync(`release/${name}.zip`, zip);
console.log(`release/${name}.zip ${(zip.length / 1e6).toFixed(1)} MB、実行ファイル ${(exe.length / 1e6).toFixed(1)} MB、ライセンス表示 ${notice.count} 個`);
console.log('SHA256', createHash('sha256').update(zip).digest('hex').toUpperCase());

/** ほかのパソコンで動かない原因や、見えては困る情報が入っていないかを調べる */
function inspect(b) {
  const pe = b.readUInt32LE(60), head = pe + 24, secs = Array.from({ length: b.readUInt16LE(pe + 6) }, (_, i) => head + b.readUInt16LE(pe + 20) + i * 40);
  const at = rva => { const s = secs.find(s => rva >= b.readUInt32LE(s + 12) && rva < b.readUInt32LE(s + 12) + b.readUInt32LE(s + 8)); return rva - b.readUInt32LE(s + 12) + b.readUInt32LE(s + 20); };
  const dlls = []; for (let p = at(b.readUInt32LE(head + 112 + 8)); b.readUInt32LE(p + 12); p += 20) { const s = at(b.readUInt32LE(p + 12)); dlls.push(b.toString('latin1', s, b.indexOf(0, s)).toLowerCase()); }
  const extra = dlls.filter(d => /^(vcruntime|msvcp|webview2loader|concrt)/.test(d)); if (extra.length) throw new Error('Windows に入っていない部品が要ります: ' + extra.join('、'));
  const all = [b.toString('latin1'), b.toString('utf16le'), b.subarray(1).toString('utf16le')], user = homedir();
  for (const [what, words] of [['組み立てた人のフォルダ名', [user, user.replaceAll('\\', '/'), resolve('.'), resolve('.').replaceAll('\\', '/')]], ['動作テスト用の入口', ['close_window']]]) for (const w of words) if (all.some(t => t.toLowerCase().includes(w.toLowerCase()) || t.includes(Buffer.from(w).toString('latin1')))) throw new Error(`実行ファイルに${what}が残っています`);
}
