// 動かした OS 用の配布物を作る。使い方: node tools/package.mjs
// release に、Windows は ZIP、macOS は .app を入れた ZIP、Linux は tar.gz ができる。どこにも送らない
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { MAC_MIN, icns, infoPlist } from './bundle.mjs';
import { licenses, rustNotice } from './licenses.mjs';
import { makeZip } from './zip.mjs';

const os = process.platform, TARGETS = { win32: ['x86_64-pc-windows-msvc'], darwin: ['aarch64-apple-darwin', 'x86_64-apple-darwin'], linux: [{ x64: 'x86_64-unknown-linux-gnu', arm64: 'aarch64-unknown-linux-gnu' }[process.arch]] }[os];
if (!TARGETS?.[0]) throw new Error(`この環境では作れない: ${os} ${process.arch}`);
const conf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')), version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const cargo = /^version = "(.*)"$/m.exec(readFileSync('src-tauri/Cargo.toml', 'utf8'))[1];
if (version !== conf.version || version !== cargo) throw new Error(`版がそろっていません: ${[version, conf.version, cargo].join('、')}`);

const run = (c, a, env = {}) => execFileSync(c, a, { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, ...env } });
run(process.execPath, ['build.mjs']);
// 組み立てた人のフォルダ名が実行ファイルに残らないように置き換える。設定が変わると全部を作り直すので、置き場所を分ける
const home = process.env.CARGO_HOME ?? join(homedir(), '.cargo'), sysroot = execFileSync('rustc', ['--print', 'sysroot'], { encoding: 'utf8' }).trim(), built = 'src-tauri/target/package';
const flags = [`--remap-path-prefix=${home}=cargo`, `--remap-path-prefix=${sysroot}=rust`, `--remap-path-prefix=${resolve('.')}=mergebelay`];
/** target を省くと、この機械用に作る */
function compile(target) {
  run('cargo', ['build', '--quiet', '--release', '--locked', '--features', 'custom-protocol', '--manifest-path', 'src-tauri/Cargo.toml', '--target-dir', built, ...target ? ['--target', target] : []], { CARGO_ENCODED_RUSTFLAGS: flags.join('\x1f'), ...os === 'darwin' && { MACOSX_DEPLOYMENT_TARGET: MAC_MIN } });
  return join(built, target ?? '', 'release', 'mergebelay' + (os === 'win32' ? '.exe' : ''));
}
const notice = () => licenses(TARGETS);
rmSync('release', { recursive: true, force: true }); mkdirSync('release');
const { file, exe, count } = { win32: windows, darwin: mac, linux }[os]();
const data = readFileSync(file);
console.log(`${file} ${(data.length / 1e6).toFixed(1)} MB、実行ファイル ${(exe.length / 1e6).toFixed(1)} MB、ライセンス表示 ${count} 個`);
console.log('SHA256', createHash('sha256').update(data).digest('hex').toUpperCase());

function windows() {
  const exe = readFileSync(compile()); inspect(exe);
  // メモ帳で確実に読めるように、BOM と CRLF を付ける
  const note = t => Buffer.from('\ufeff' + t.replace(/\r\n?/g, '\n').replace(/\n/g, '\r\n')), n = notice(), file = `release/mergebelay-${version}-windows-x64.zip`;
  writeFileSync(file, makeZip({ 'mergebelay.exe': exe, 'README.txt': note(readFileSync('docs/導入手順.md', 'utf8')), 'README.en.txt': note(readFileSync('docs/installation.md', 'utf8')), 'LICENSE.txt': note(readFileSync('LICENSE', 'utf8')), 'LICENSES.txt': note(n.text), 'LICENSES-rust.html': rustNotice() }));
  return { file, exe, count: n.count };
}
/** macOS と Linux で共通の、説明とライセンス */
function papers(dir) {
  const n = notice();
  for (const [name, text] of Object.entries({ 'README.txt': readFileSync('docs/導入手順-macOS-Linux.md'), 'README.en.txt': readFileSync('docs/installation-macos-linux.md'), 'LICENSE.txt': readFileSync('LICENSE'), 'LICENSES.txt': n.text, 'LICENSES-rust.html': rustNotice() })) writeFileSync(join(dir, name), text);
  return n.count;
}
/** 途中の置き場所は毎回作り直す */
function folder(name) { const dir = join(built, 'stage', name); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); return dir; }

function mac() {
  const name = `mergebelay-${version}-macos-universal`, dir = folder(name), app = join(dir, 'MergeBelay.app'), bin = join(app, 'Contents/MacOS/mergebelay');
  for (const d of ['MacOS', 'Resources']) mkdirSync(join(app, 'Contents', d), { recursive: true });
  run('lipo', ['-create', '-output', bin, ...TARGETS.map(compile)]);
  const exe = readFileSync(bin); leaks(exe);
  writeFileSync(join(app, 'Contents/Info.plist'), infoPlist(conf)); writeFileSync(join(app, 'Contents/Resources/icon.icns'), icns(readFileSync('src-tauri/icons/icon.png')));
  // 開発者の署名ではなく、中身がそろっていることだけの印。ないと Apple シリコンで「壊れている」と断られる
  run('codesign', ['--force', '--sign', '-', app]); run('codesign', ['--verify', '--strict', app]);
  const count = papers(dir), file = `release/${name}.zip`; run('ditto', ['-c', '-k', '--keepParent', dir, file]);
  return { file, exe, count };
}
function linux() {
  const name = `mergebelay-${version}-linux-${process.arch}`, dir = folder(name), exe = readFileSync(compile()); leaks(exe);
  writeFileSync(join(dir, 'mergebelay'), exe); chmodSync(join(dir, 'mergebelay'), 0o755);
  const count = papers(dir), file = `release/${name}.tar.gz`;
  // 作った人の名前と時刻を残さない
  run('tar', ['-czf', file, '--sort=name', '--owner=0', '--group=0', '--numeric-owner', '--mtime=2000-01-01 00:00:00Z', '-C', join(dir, '..'), name]);
  return { file, exe, count };
}

/** ほかのパソコンで動かない原因や、見えては困る情報が入っていないかを調べる */
function inspect(b) {
  const pe = b.readUInt32LE(60), head = pe + 24, secs = Array.from({ length: b.readUInt16LE(pe + 6) }, (_, i) => head + b.readUInt16LE(pe + 20) + i * 40);
  const at = rva => { const s = secs.find(s => rva >= b.readUInt32LE(s + 12) && rva < b.readUInt32LE(s + 12) + b.readUInt32LE(s + 8)); return rva - b.readUInt32LE(s + 12) + b.readUInt32LE(s + 20); };
  const dlls = []; for (let p = at(b.readUInt32LE(head + 112 + 8)); b.readUInt32LE(p + 12); p += 20) { const s = at(b.readUInt32LE(p + 12)); dlls.push(b.toString('latin1', s, b.indexOf(0, s)).toLowerCase()); }
  const extra = dlls.filter(d => /^(vcruntime|msvcp|webview2loader|concrt)/.test(d)); if (extra.length) throw new Error('Windows に入っていない部品が要ります: ' + extra.join('、'));
  leaks(b);
}
/** 組み立てた人のフォルダ名と、動作テスト用の入口が残っていないかを調べる。入口は、main.rs の selftest にしかない文で見分ける */
function leaks(b) {
  const all = [b.toString('latin1'), b.toString('utf16le'), b.subarray(1).toString('utf16le')], user = homedir();
  for (const [what, words] of [['組み立てた人のフォルダ名', [user, user.replaceAll('\\', '/'), resolve('.'), resolve('.').replaceAll('\\', '/')]], ['動作テスト用の入口', ['report is missing']]]) for (const w of words) if (all.some(t => t.toLowerCase().includes(w.toLowerCase()) || t.includes(Buffer.from(w).toString('latin1')))) throw new Error(`実行ファイルに${what}が残っています`);
}
