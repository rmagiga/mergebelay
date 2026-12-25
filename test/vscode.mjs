// 作った VSIX を実際の VS Code に入れて通す。使い方: npm run build:vscode の後に node test/vscode.mjs [画面を撮って置くフォルダ]
// ふだんの VS Code の設定や拡張機能は使わず、変えもしない。VS Code の窓が一度開いて閉じる
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const CODE = process.env.VSCODE_EXE ?? join(process.env.LOCALAPPDATA, 'Programs/Microsoft VS Code/Code.exe'), tmp = mkdtempSync(join(tmpdir(), 'mergebelay-vscode-'));
const shots = resolve(process.argv[2] ?? tmp), user = join(tmp, 'user'), ext = join(tmp, 'ext'), repo = join(tmp, 'repo'), report = join(tmp, 'report.json');
for (const d of [shots, join(user, 'User'), ext, repo, join(tmp, 'dev')]) mkdirSync(d, { recursive: true });
const env = { ...process.env }; for (const k of Object.keys(env)) if (/^(ELECTRON_|VSCODE_(?!EXE))/.test(k)) delete env[k];

const git = (...a) => { try { return execFileSync('git', a, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };
const text = (one, two) => ['// 料金を計算する', 'export function price(n: number) {', `  const rate = ${one};`, '  return n * rate;', '}', '', 'export const unit = 1;', '', '// 消費税', `export const tax = ${two};`, ''].join('\r\n');
git('init', '-q', '-b', 'main'); for (const [k, v] of [['user.name', 'test'], ['user.email', 'test@example.invalid'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) git('config', k, v);
const commit = (s, m) => { writeFileSync(join(repo, 'price.ts'), s); git('add', '.'); git('commit', '-qm', m); };
commit(text(10, 8), '最初'); git('switch', '-qc', 'topic'); commit(text(12, 10), '税率を上げる'); git('switch', '-q', 'main'); commit(text(11, 8), '料金を直す'); git('merge', 'topic');

writeFileSync(join(user, 'User/settings.json'), JSON.stringify({ 'telemetry.telemetryLevel': 'off', 'update.mode': 'none', 'extensions.autoUpdate': false, 'extensions.autoCheckUpdates': false, 'workbench.enableExperiments': false, 'security.workspace.trust.enabled': false, 'workbench.startupEditor': 'none', 'window.restoreWindows': 'none', 'git.autofetch': false, 'workbench.colorTheme': 'Default Light Modern', 'window.newWindowDimensions': 'maximized' }));
const dirs = [`--user-data-dir=${user}`, `--extensions-dir=${ext}`];

// 配布する形のまま入ることを、先に確かめる
const version = JSON.parse(readFileSync('package.json', 'utf8')).version, cli = join(CODE, '..', readdirSync(join(CODE, '..')).find(d => /^[0-9a-f]{10}/.test(d)) ?? '.', 'resources/app/out/cli.js');
const codeCli = (...a) => execFileSync(CODE, [cli, ...dirs, ...a], { env: { ...env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8' });
codeCli('--install-extension', resolve(`release/mergebelay-${version}.vsix`));
const listed = codeCli('--list-extensions', '--show-versions').trim();
const installed = join(ext, readdirSync(ext).find(d => d.startsWith('local.mergebelay')));

const port = await new Promise(r => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const p = spawn(CODE, [repo, ...dirs, `--extensionDevelopmentPath=${installed}`, `--extensionTestsPath=${resolve('test/vscode-probe.cjs')}`, `--remote-debugging-port=${port}`, '--skip-welcome', '--skip-release-notes', '--disable-workspace-trust', '--disable-updates', '--disable-telemetry', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'], { env: { ...env, PROBE_OUT: report, PROBE_PORT: String(port), PROBE_SHOTS: shots, PROBE_FILE: join(repo, 'price.ts') }, stdio: 'ignore' });
const timer = setTimeout(() => p.kill(), 120000);
const code = await new Promise(r => p.on('exit', r)); clearTimeout(timer);
let got = null; try { got = JSON.parse(readFileSync(report, 'utf8')); } catch { /* 下で失敗にする */ }
const result = readFileSync(join(repo, 'price.ts'), 'utf8'), unmerged = git('ls-files', '-u');
const ok = { '入る': listed === `local.mergebelay@${version}`, '最後まで動く': code === 0 && !!got?.done, '続きから再開して保存': result === text(12, 10), '解決済みになる': unmerged === '' };
console.log(JSON.stringify({ ok, listed, code, got, shots }, null, 1));
for (let i = 0; i < 20; i++) { try { if (shots !== tmp) rmSync(tmp, { recursive: true, force: true }); break; } catch { await new Promise(r => setTimeout(r, 250)); } }
process.exit(Object.values(ok).every(Boolean) ? 0 : 1);
