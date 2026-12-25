// 起動から3ペインが描かれるまでの時間を測る。動作テスト用に組み立てたアプリが要る。使い方: node tools/start-time.mjs [回数] [続けて開く試験だけなら 1]
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { make } from '../test/data.mjs';

const times = Number(process.argv[2] ?? 9), tmp = mkdtempSync(join(tmpdir(), 'start-')), ext = process.platform === 'win32' ? '.exe' : '';
const app = { 製品: `src-tauri/target/release/mergebelay${ext}` };
const mid = x => x.sort((a, b) => a - b)[x.length >> 1], show = x => `中央値 ${mid(x)} ms(${Math.min(...x)}〜${Math.max(...x)})`;
let n = 0;
async function once(which, dir, data) {
  const out = join(tmp, `r${n++}.json`), files = ['base', 'local', 'remote'].map(k => `--${k}=${join(dir, k + '.ts')}`);
  const a = [...files, `--merged=${join(dir, 'out.ts')}`, ...(data ? [`--data=${join(tmp, data)}`] : []), '--script=bench', `--report=${out}`];
  const t = Date.now(), p = spawn(app[which], a, { stdio: 'inherit' }); await new Promise(r => p.on('exit', r));
  return Math.round(JSON.parse(readFileSync(out, 'utf8')).ready - t);
}
const which = Object.keys(app).filter(k => existsSync(app[k]));
if (!process.argv[3]) for (const [lines, every] of [[400, 20], [10000, 50], [50000, 50]]) {
  const dir = make(join(tmp, 'd' + lines), lines, every), got = Object.fromEntries(which.map(w => [w, []]));
  // 交互に測り、最初の3回は作業フォルダを作る時間が入るので捨てる
  for (let i = -3; i < times; i++) for (const w of which) { const t = await once(w, dir, `${w}-${(i + 3) % 3}`); if (i >= 0) got[w].push(t); }
  for (const w of which) console.log(`${lines} 行 ${w}: ${show(got[w])}`);
}
const dir = make(join(tmp, 'next'), 400, 20), row = []; for (let i = -6; i < times; i++) { const t = await once('製品', dir); if (i >= 0) row.push(t); }
console.log(`${row.join(' ')}\n閉じてすぐ次を開く(作業フォルダは自動の割り当て): ${show(row)}`);
for (let i = 0; i < 40; i++) { try { rmSync(tmp, { recursive: true, force: true }); break; } catch { await new Promise(r => setTimeout(r, 250)); } }
