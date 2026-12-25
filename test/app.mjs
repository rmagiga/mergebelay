// 実際のアプリでしか分からないこと(起動、git との受け渡し、終了コード、途中保存、開き直し)だけを確かめる。使い方: node test/app.mjs [cm|monaco]
// 計算と進行は test/*.test.ts、ファイルや git の扱いは cargo test、描画は test/screen.mjs で確かめる。ここに足す前に、そちらで確かめられないかを考える
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { make } from './data.mjs';

const EXE = resolve('src-tauri/target/release/mergebelay' + (process.platform === 'win32' ? '.exe' : '')), ed = process.argv[2] ?? 'cm';
const tmp = mkdtempSync(join(tmpdir(), 'mergebelay-')), posix = p => p.replace(/\\/g, '/'), sleep = ms => new Promise(r => setTimeout(r, ms));
// ほかの窓に隠れていても描画を止めさせない。止まると、描画を待つたびに時間がかかる
const env = { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows --disable-renderer-backgrounding' };
let bad = 0; const ok = (name, c, note = '') => { if (!c) bad++; console.log(`${c ? 'OK' : 'NG'}  ${name} ${note}`); };
const json = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } }, list = d => existsSync(d) ? readdirSync(d) : [];
const sides = dir => ['base', 'local', 'remote'].map(k => `--${k}=${join(dir, k + '.ts')}`);
/** 終わるまで待ち、終了コードを返す。応えなければ止める */
async function wait(what, p) {
  const timer = setTimeout(() => { console.log(`時間切れ: ${what}`); p.kill('SIGKILL'); }, 60000), code = await new Promise(r => p.on('exit', (c, s) => r(c ?? s)));
  clearTimeout(timer); return code;
}
const start = (name, script, ...args) => spawn(EXE, [`--editor=${ed}`, `--script=${script}`, `--report=${join(tmp, name + '.json')}`, `--data=${join(tmp, 'wv-' + name)}`, ...args], { stdio: 'inherit', env });
function repository(name, autocrlf) {
  const repo = join(tmp, name); mkdirSync(repo); const g = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  g('init', '-q', '-b', 'main'); for (const [k, v] of [['user.name', 'test'], ['user.email', 'test@example.invalid'], ['commit.gpgsign', 'false'], ['core.quotepath', 'false'], ['core.autocrlf', autocrlf]]) g('config', k, v);
  return { repo, g };
}

function cli() {
  const run = (...a) => spawnSync(EXE, a, { encoding: 'utf8', timeout: 30000 }), h = run('--help'), b = run('--local=x'), n = run('--local=ない', '--remote=ない', '--merged=x');
  ok('--help は使い方を出して0、足りない引数とないファイルは理由を出して2', h.status === 0 && h.stdout.includes('使い方') && b.status === 2 && b.stderr.includes('--remote を指定') && n.status === 2 && n.stderr.includes('--local を読めません'));
}

/** 競合が2ファイルあるリポジトリで、1つを保存し、1つを中断する */
async function mergetool() {
  const { repo, g } = repository('merge', 'false'), src = make(join(tmp, 'merge-src'), 400, 20), files = ['a.ts', 'b 日本語.ts'];
  const commit = (s, m) => { for (const f of files) copyFileSync(join(src, s + '.ts'), join(repo, f)); g('add', '.'); g('commit', '-qm', m); };
  commit('base', '最初'); g('switch', '-qc', 'topic'); commit('remote', '機能を足す'); g('switch', '-q', 'main'); commit('local', '本体を直す'); try { g('merge', 'topic'); } catch { /* 競合する */ }
  const cmd = `case "$MERGED" in a.ts) s=save;; *) s=cancel;; esac; "${posix(EXE)}" --editor=${ed} --script=$s --report="${posix(tmp)}/merge-$s.json" --base="$BASE" --local="$LOCAL" --remote="$REMOTE" --merged="$MERGED" --data="${posix(tmp)}/wv-merge-$$" --drafts="${posix(tmp)}/drafts-merge"`;
  for (const [k, v] of Object.entries({ 'mergetool.keepBackup': 'false', 'mergetool.mt.trustExitCode': 'true', 'mergetool.mt.cmd': cmd })) g('config', k, v);
  const second = readFileSync(join(repo, files[1]), 'utf8'), p = spawn('git', ['mergetool', '--no-prompt', '--tool=mt'], { cwd: repo, env, stdio: ['pipe', 'ignore', 'ignore'] }); p.stdin.end('y\n'); await wait('git mergetool', p);
  const seen = json(join(tmp, 'merge-save.json')), left = g('diff', '--name-only', '--diff-filter=U').trim();
  ok('git mergetool: 保存したファイルは解決済みになり、見えていた内容と一致する', !!seen && readFileSync(join(repo, files[0]), 'utf8') === seen.text);
  ok('git mergetool: 中断したファイルは、未解決のまま変わらない', left === files[1] && readFileSync(join(repo, files[1]), 'utf8') === second, `残り「${left}」`);
  ok('git から、ブランチ名、変更理由、未解決のファイルを読める', /^main .*\/.*topic /.test(seen?.heads.join('/')) && /本体を直す/.test(seen.why?.[0]) && /機能を足す/.test(seen.why[1]) && /2/.test(seen.files), JSON.stringify({ ...seen, text: '' }));
}

/** 強制終了しても途中保存から続けられ、保存すると消える */
async function drafts() {
  const dir = make(join(tmp, 'draft'), 200, 10), out = join(dir, 'merged.ts'), keep = join(tmp, 'drafts'), args = [...sides(dir), `--merged=${out}`, `--drafts=${keep}`]; writeFileSync(out, '前');
  const p = start('work', 'draft-work', ...args), done = wait('途中保存', p); let work = null;
  for (const end = Date.now() + 40000; Date.now() < end; await sleep(20)) { work = json(join(tmp, 'work.json')); const f = list(keep).find(f => f.endsWith('.json')); if (work && f && json(join(keep, f))?.text === work.text) break; }
  p.kill('SIGKILL'); await done; const code = await wait('再開', start('resume', 'draft-resume', ...args)), r = json(join(tmp, 'resume.json'));
  ok('強制終了した後に、選択も手直しも途中保存から続けられる', !!work && r?.resumed && JSON.stringify(r.begin) === JSON.stringify(work) && /続きから再開/.test(r.said), r?.said);
  ok('続きを保存すると、終了コード0で書き、途中保存は消える', code === 0 && readFileSync(out, 'utf8') === r?.text && !list(keep).length, `終了コード ${code}`);
}

/** 開始画面でファイルを選んだ後の流れ。OS の選ぶ窓は操作できないので、開き直すところから確かめる */
async function launch() {
  const dir = make(join(tmp, 'launch'), 60, 6), out = join(dir, 'out 結果.ts');
  const code = await wait('開始画面', start('launch', JSON.stringify(['launch', ...['base', 'local', 'remote'].map(k => join(dir, k + '.ts')), out]), `--drafts=${join(dir, 'drafts')}`));
  for (const end = Date.now() + 40000; !existsSync(out) && Date.now() < end;) await sleep(20);
  ok('開始画面から3つを選んでマージすると、開き直して保存先に書ける', code !== 0 && existsSync(out) && /onlyRemote/.test(readFileSync(out, 'utf8')) && !/^<{7}/m.test(readFileSync(out, 'utf8')), `終了コード ${code}`);
}

/** 作業フォルダは開くたびに変わるので、設定がその外に残ることを確かめる */
async function settings() {
  const dir = make(join(tmp, 'settings'), 60, 6), sizes = [];
  for (const name of ['set-1', 'set-2']) { await wait('設定', start(name, 'settings', ...sides(dir), `--merged=${join(dir, 'out.ts')}`, `--drafts=${join(dir, 'drafts')}`, `--settings=${join(dir, 'keep')}`)); sizes.push(json(join(tmp, name + '.json'))?.size); }
  ok('変えてすぐに閉じても、作業フォルダが違う次の画面に、文字の大きさが引き継がれる', sizes.join() === '13px,18px', sizes.join());
}

/** git difftool から開いて右側を直す。改行コードの変換がある、Windows の git の標準の設定で確かめる */
async function difftool() {
  const { repo, g } = repository('diff', 'true'), file = join(repo, '右 b.txt'); writeFileSync(file, 'a\r\nb\r\nc\r\n'); g('add', '.'); g('commit', '-qm', 'a'); writeFileSync(file, 'a\r\nB\r\nc\r\nd\r\n');
  g('config', 'difftool.mt.cmd', `"${posix(EXE)}" --editor=${ed} --script=edit --report="${posix(tmp)}/diff.json" --diff --local="$LOCAL" --remote="$REMOTE" --name="$MERGED" --data="${posix(tmp)}/wv-diff"`);
  const code = await wait('git difftool', spawn('git', ['difftool', '--no-prompt', '--trust-exit-code', '--tool=mt', 'HEAD'], { cwd: repo, env, stdio: 'ignore' })), r = json(join(tmp, 'diff.json'));
  ok('git difftool: 右側を直して、作業ツリーのファイルに改行コードを保って保存できる', code === 0 && readFileSync(file, 'utf8') === 'a\r\nb\r\nc\r\nd\r\n', `終了コード ${code}`);
  ok('保存していないと、一度目の閉じる操作では知らせて開いたまま', /保存していません/.test(r?.note) && /未保存/.test(r.name), JSON.stringify(r));
}

cli(); await Promise.all([mergetool(), drafts(), launch(), difftool(), settings()]);
for (let i = 0; i < 20; i++) { try { rmSync(tmp, { recursive: true, force: true }); break; } catch { await sleep(250); } }
console.log(bad ? `不合格 ${bad} 件` : 'すべて合格'); process.exit(bad ? 1 : 0);
