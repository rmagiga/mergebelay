// 配布用の ZIP を展開し、導入手順.md のとおりに設定して、競合の解決まで通す。使い方: node test/package.mjs
// 利用者の git の設定は読まず、変えもしない
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { make } from './data.mjs';

let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'OK' : 'NG'}  ${n} ${x}`); }, sleep = ms => new Promise(r => setTimeout(r, ms));
const tmp = mkdtempSync(join(tmpdir(), 'merge-package-')), put = join(tmp, '道具 置き場'), home = join(tmp, 'home'), repo = join(tmp, 'リポジトリ'); for (const d of [put, home, repo]) mkdirSync(d);
const zip = readdirSync('release').find(f => f.endsWith('.zip')), sys = join(process.env.SystemRoot, 'System32');
// Windows に標準で入っている tar で展開する
execFileSync(join(sys, 'tar.exe'), ['-xf', join(process.cwd(), 'release', zip), '-C', put]);
ok('ZIP を展開できる', readdirSync(put).sort().join() === 'LICENSE.txt,LICENSES-rust.html,LICENSES.txt,README.en.txt,README.txt,mergebelay.exe', readdirSync(put).join('、'));
const readme = readFileSync(join(put, 'README.txt'), 'utf8').replace(/\r\n/g, '\n'), exe = join(put, 'mergebelay.exe');

// 開発の道具が見えない状態にする。git は、Git for Windows がふつうに PATH へ入れる cmd のものを使う
const git = execFileSync('where', ['git'], { encoding: 'utf8' }).split(/\r?\n/).find(f => /\\cmd\\git\.exe$/i.test(f)), env = { ...process.env, PATH: [join(git, '..'), sys].join(';'), GIT_CONFIG_GLOBAL: join(home, '.gitconfig'), GIT_CONFIG_NOSYSTEM: '1' };
delete env.Path;
const say = (a, more = {}) => spawnSync(exe, a, { env: { ...env, ...more }, encoding: 'utf8', timeout: 20000 });
const v = say(['--version']), none = say(['--local=x', '--remote=y', '--merged=z'], { WEBVIEW2_BROWSER_EXECUTABLE_FOLDER: join(tmp, 'ない') });
ok('版を表示する', v.status === 0 && zip.includes(v.stdout.trim()), v.stdout.trim());
ok('WebView2 がない環境では、入手先を知らせて2で終わる', none.status === 2 && /WebView2 ランタイムが見つかりません/.test(none.stderr) && none.stderr.includes('developer.microsoft.com'), `終了コード ${none.status}`);

// 手順書の設定をそのまま貼り、置き場所だけを直す
writeFileSync(env.GIT_CONFIG_GLOBAL, '[user]\n\tname = test\n\temail = test@example.invalid\n[core]\n\tautocrlf = false\n[init]\n\tdefaultBranch = main\n');
appendFileSync(env.GIT_CONFIG_GLOBAL, /```ini\n([\s\S]*?)```/.exec(readme)[1].replace('C:/Tools/mergebelay', put.replaceAll('\\', '/')));
const g = (...a) => { const r = spawnSync(git, a, { cwd: repo, env, encoding: 'utf8' }); return r.stdout + (r.status ? r.stderr : ''); }, src = make(join(tmp, 'data'), 120, 12), files = ['a.ts', '表 b.ts'];
const commit = (s, m) => { for (const f of files) copyFileSync(join(src, s + '.ts'), join(repo, f)); g('add', '.'); g('commit', '-qm', m); };
g('init', '-q'); commit('base', '最初'); g('switch', '-qc', 'topic'); commit('remote', '相手'); g('switch', '-q', 'main'); commit('local', '自分'); g('merge', 'topic');
ok('競合した状態を作れる', g('diff', '--name-only', '--diff-filter=U').trim().split('\n').length === 2);

// 前の実行で残ったアプリがあると、そちらにつながって、結果が当てにならない
if (await fetch('http://127.0.0.1:9613/json').then(() => true, () => false)) { console.log('NG  9613 番を使っているアプリが残っている。終了してから、やり直す'); process.exit(1); }
const p = spawn(git, ['mergetool'], { cwd: repo, env: { ...env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9613' }, stdio: ['ignore', 'pipe', 'pipe'] }), done = new Promise(r => p.on('exit', r));
let said = ''; for (const s of [p.stdout, p.stderr]) s.on('data', d => { said += d; });
let heads = '', solved = 0;
for (; solved < files.length; solved++) {
  let page; for (const end = Date.now() + 40000; Date.now() < end && !page; await sleep(50)) try { page = (await (await fetch('http://127.0.0.1:9613/json')).json()).find(x => x.type === 'page' && x.title); } catch { /* まだ開いていない */ }
  if (!page) break;
  const ws = new WebSocket(page.webSocketDebuggerUrl), wait = new Map(); let id = 0; await new Promise(r => { ws.onopen = r; });
  const gone = new Promise(r => { ws.onclose = () => r(null); }); ws.onmessage = e => { const m = JSON.parse(e.data); wait.get(m.id)?.(m.result?.result?.value); };
  const js = expression => Promise.race([gone, new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression } })); })]);
  // 画面の準備が終わる前の操作は効かないので、横のボタンが出るまで待つ
  for (let i = 0; i < 200 && !await js("/残り/.test(document.getElementById('left').textContent) && !!document.getElementById('op').textContent && !!document.querySelector('[data-do=more]:not(:disabled)')"); i++) await sleep(50);
  for (let i = 0; i < 100 && !heads; i++) { heads = await js("document.getElementById('op').textContent && document.getElementById('heads').innerText") ?? ''; await sleep(50); }
  await js("document.querySelector('[data-do=more]').click(); document.querySelector('#more [data-do=rest-remote]').click()"); for (let i = 0; i < 100 && await js("document.getElementById('save').disabled"); i++) await sleep(20);
  void js("document.getElementById('save').click()"); if (await Promise.race([gone.then(() => 'closed'), sleep(20000)]) !== 'closed') { await js("void window.__TAURI__.core.invoke('finish', { resolved: false })"); break; }
}
if (solved < files.length) p.kill();
ok('手順書の設定で、git mergetool が2つのファイルを順に開く', solved === 2 && await done === 0, solved === 2 ? '' : `${solved} 個で止まった: ${said}`); ok('左右がブランチ名になる', /main/.test(heads) && /topic/.test(heads), heads.replace(/\s+/g, ' '));
ok('解決済みになり、余分なファイルが残らない', !g('diff', '--name-only', '--diff-filter=U').trim() && !/\?\?/.test(g('status', '--short'))); g('commit', '-qm', 'まとめた');
ok('マージを記録できる', g('log', '-1', '--format=%p').trim().split(' ').length === 2);
for (let i = 0; i < 20; i++) { try { rmSync(tmp, { recursive: true, force: true }); break; } catch { await sleep(250); } }
console.log(bad ? `不合格 ${bad} 件` : 'すべて合格'); process.exit(bad ? 1 : 0);
