// 自動マージの結果を git merge-file と突き合わせる。使い方: node tools/compare-git.mjs <bare リポジトリ> [マージ数]
import { execFile, execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { merge3 } from '../src/core/merge.ts';
import { readText, Unreadable } from '../src/core/text.ts';

const [repo, max = '1000'] = process.argv.slice(2), run = promisify(execFile), o = { cwd: repo, maxBuffer: 1 << 29 }, tmp = mkdtempSync(join(tmpdir(), 'cmp-'));
const merges = execFileSync('git', ['rev-list', '--merges', '--parents', `--max-count=${max}`, 'HEAD'], { ...o, encoding: 'utf8' }).trim().split('\n').map(x => x.split(' ')).filter(x => x.length === 3);
const s = { ファイル: 0, 開けない: 0, 両方とも自動: 0, 結果が違う: 0, 両方とも競合: 0, gitだけ競合: 0, こちらだけ競合: 0, 最長ミリ秒: 0, 最長のファイル: '' }, odd = [];
const cat = spawn('git', ['cat-file', '--batch'], { cwd: repo, stdio: ['pipe', 'pipe', 'inherit'] }), want = []; let chunks = [], size = 0, need = 1;
cat.stdout.on('data', d => {
  chunks.push(d); size += d.length; if (size < need) return;
  let buf = Buffer.concat(chunks);
  for (;;) { const nl = buf.indexOf(10); if (nl < 0) { need = buf.length + 1; break; } const len = Number(buf.subarray(0, nl).toString().split(' ')[2]); if (buf.length < nl + len + 2) { need = nl + len + 2; break; } want.shift()(Buffer.from(buf.subarray(nl + 1, nl + 1 + len))); buf = buf.subarray(nl + len + 2); }
  chunks = [buf]; size = buf.length;
});
const blob = id => new Promise(r => { want.push(r); cat.stdin.write(id + '\n'); });
const changed = async (b, x) => new Map((await run('git', ['diff-tree', '-r', '--no-renames', '--raw', '--abbrev=40', '--diff-filter=M', b, x], { ...o, encoding: 'utf8' })).stdout.split('\n').filter(l => l.startsWith(':100')).map(l => { const [m, p] = l.split('\t'), f = m.split(' '); return [p, [f[2], f[3]]]; }));
let next = 0, n = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let i; (i = next++) < merges.length;) {
    const [, l, r] = merges[i]; let b; try { b = (await run('git', ['merge-base', '--all', l, r], { ...o, encoding: 'utf8' })).stdout.trim().split('\n'); } catch { continue; }
    if (b.length !== 1) continue;
    const [L, R] = await Promise.all([changed(b[0], l), changed(b[0], r)]);
    for (const [path, [bi, li]] of L) {
      const ri = R.get(path)?.[1]; if (!ri || ri === li) continue;
      const [B, X, Y] = await Promise.all([bi, li, ri].map(blob)), k = join(tmp, String(n++)); let fb, fl, fr;
      try { [fb, fl, fr] = [B, X, Y].map(x => readText(x)); } catch (e) { if (e instanceof Unreadable) { s.開けない++; continue; } throw e; }
      s.ファイル++;
      const t = performance.now(), m = merge3(fb.text, fl.text, fr.text), ms = Math.round(performance.now() - t); if (ms > s.最長ミリ秒) { s.最長ミリ秒 = ms; s.最長のファイル = `${path} ${m.local.length} 行`; }
      writeFileSync(k + 'b', fb.text); writeFileSync(k + 'l', fl.text); writeFileSync(k + 'r', fr.text);
      const g = await run('git', ['merge-file', '-p', k + 'l', k + 'b', k + 'r'], { encoding: 'utf8', maxBuffer: 1 << 29 }).then(x => x.stdout, e => { if (typeof e.code !== 'number' || e.code > 127) throw e; return null; });
      for (const c of 'blr') rmSync(k + c);
      const mine = m.regions.some(x => x.kind === 'conflict') ? null : m.result.join('\n');
      const key = g === null ? mine === null ? '両方とも競合' : 'gitだけ競合' : mine === null ? 'こちらだけ競合' : mine === g ? '両方とも自動' : '結果が違う'; s[key]++;
      if (!['両方とも競合', '両方とも自動'].includes(key)) odd.push(`${key} ${l.slice(0, 9)} ${r.slice(0, 9)} ${path}`);
    }
  }
}));
cat.stdin.end(); rmSync(tmp, { recursive: true, force: true }); console.log(repo.split(/[\\/]/).pop(), JSON.stringify(s)); for (const x of odd.slice(0, 12)) console.log('  ', x);
