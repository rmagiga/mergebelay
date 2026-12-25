// 公開リポジトリの過去のマージで、消えた変更チェックの警告の数を測る。
// 使い方: node tools/lost-survey.mjs <bare リポジトリ> <出力.json> [マージ数] [比べる lost.ts]
// 比べる lost.ts には、照合を変える前の版を置く。手で解いた競合の見逃しを、同じ試験で比べる
import { execFile, spawn, execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { merge3 } from '../src/core/merge.ts';
import { diffLines } from '../src/core/diff.ts';
import { findLost } from '../src/core/lost.ts';
import { mapSpans } from './map-spans.ts';
import { findMarkers } from '../src/core/review.ts';

const [repo, out, max = '2000', older] = process.argv.slice(2), before = older ? (await import(pathToFileURL(resolve(older)).href)).findLost : null, run = promisify(execFile), opt = { cwd: repo, maxBuffer: 1 << 30, encoding: 'utf8' };
const merges = execFileSync('git', ['rev-list', '--merges', '--parents', `--max-count=${max}`, 'HEAD'], opt).trim().split('\n').map(x => x.split(' ')).filter(x => x.length === 3);
const jobs = merges.map(([c, l, r]) => ({ c, l, r })); let next = 0;
await Promise.all(Array.from({ length: 6 }, async () => { for (let i; (i = next++) < jobs.length;) { const j = jobs[i]; try { const b = (await run('git', ['merge-base', '--all', j.l, j.r], opt)).stdout.trim().split('\n'); if (b.length === 1) j.b = b[0]; } catch { /* 共通の祖先がない */ } } }));
const single = jobs.filter(j => j.b);
// コミットのまま渡すと親との比較になるので、ツリーに直してから比べる
const ids = [...new Set(single.flatMap(j => [j.b, j.l, j.r, j.c]))];
const trees = execFileSync('git', ['cat-file', '--batch-check=%(objectname)'], { ...opt, input: ids.map(x => x + '^{tree}').join('\n') + '\n' }).trim().split('\n');
const tree = new Map(ids.map((x, i) => [x, trees[i]]));
// 出力が大きくなりすぎないように、マージを小分けにして比べる
const diffs = (part, which) => {
  const t = execFileSync('git', ['diff-tree', '--stdin', '-r', '--no-renames', '--raw', '--abbrev=40', '--diff-filter=M'], { ...opt, input: part.map(j => `${tree.get(j.b)} ${tree.get(j[which])}`).join('\n') + '\n' });
  const all = new Map(); let cur;
  for (const line of t.split('\n')) if (line[0] === ':') { const [meta, path] = line.split('\t'), f = meta.split(' '); if (f[1].startsWith('100')) cur.set(path, [f[2], f[3]]); } else if (line) all.set(line, cur = new Map());
  return j => all.get(`${tree.get(j.b)} ${tree.get(j[which])}`);
};
const cat = spawn('git', ['cat-file', '--batch'], { cwd: repo, stdio: ['pipe', 'pipe', 'inherit'] });
const want = []; let buf = Buffer.alloc(0), chunks = [], size = 0, need = 0;
cat.stdout.on('data', d => {
  chunks.push(d); size += d.length; if (size < need) return;
  buf = Buffer.concat(chunks); for (;;) {
    const nl = buf.indexOf(10); if (nl < 0) { need = 0; break; }
    const len = Number(buf.subarray(0, nl).toString().split(' ')[2]); if (buf.length < nl + len + 2) { need = nl + len + 2; break; }
    want.shift()(Buffer.from(buf.subarray(nl + 1, nl + 1 + len))); buf = buf.subarray(nl + len + 2);
  }
  chunks = [buf]; size = buf.length;
});
const blob = id => new Promise(r => { want.push(r); cat.stdin.write(id + '\n'); });

let seed = 5; const rnd = n => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) >>> 8) % n;
const eq = (a, x, b, y) => x.to - x.from === y.to - y.from && a.slice(x.from, x.to).every((v, i) => v === b[y.from + i]);
const s = { マージ: merges.length, 祖先が1つ: single.length, ファイル: 0, 自動だけ: 0, 競合あり: 0, 競合箇所: 0, 片側と同じ競合箇所: 0, 読めない: 0,
  単純: { 自動だけ: 0, 競合あり: 0 }, 照合: { 自動だけ: 0, 競合あり: 0 }, 選択を除く: { 自動だけ: 0, 競合あり: 0 }, 選択を除く行: 0, 警告したマージ: 0, 変更がまるごと無い箇所: 0, 一部が残る箇所: 0, 競合の印: [], 消した試験: 0, 消して見つけた: 0, 手直しの競合: 0, 抜いた試験: 0, 抜いて見つけた: 0, 前の版で見つけた: 0, 最長ミリ秒: 0 };
const samples = [], missed = [], slipped = [], warned = new Set();
const norm = x => x.trim().replace(/\s+/g, ' ');
/** 1つの競合で片側につき試す行の上限。大きい競合に偏らないようにする */
const PER_SIDE = 5;
for (let at = 0, L, R, M; at < single.length; at++) {
  const j = single[at]; if (at % 50 === 0) [L, R, M] = ['l', 'r', 'c'].map(k => diffs(single.slice(at, at + 50), k));
  const [ml, mr, mm] = [L(j), R(j), M(j)]; if (!ml || !mr) continue;
  for (const [path, [base, l]] of ml) {
    const r = mr.get(path)?.[1], c = mm?.get(path)?.[1]; if (!r || !c || l === r) continue;
    const bs = await Promise.all([base, l, r, c].map(blob)); if (bs.some(b => b.includes(0) || b.length > 2e6)) { s.読めない++; continue; }
    const [bt, lt, rt, ct] = bs.map(b => b.toString('utf8')), m = merge3(bt, lt, rt), res = ct.split(/\r\n|\r|\n/);
    const conflicts = m.regions.filter(g => g.kind === 'conflict').length, key = conflicts ? '競合あり' : '自動だけ'; s.ファイル++; s[key]++; s.競合箇所 += conflicts;
    const t = performance.now(), spans = mapSpans(m.result, res, m.regions.map(g => g.result));
    const all = findLost(m, res, spans); const ms = Math.round(performance.now() - t); if (ms > s.最長ミリ秒) { s.最長ミリ秒 = ms; s.最長のファイル = `${path} ${res.length} 行`; }
    // 結果が片側とまったく同じ競合は、アプリでは利用者が「左」「右」「元のまま」を明示的に選ぶ
    const chosen = new Set(m.regions.filter(g => g.kind === 'conflict' && ['local', 'remote', 'base'].some(k => eq(res, spans[g.id], m[k], g[k]))).map(g => g.id)); s.片側と同じ競合箇所 += chosen.size;
    const rest = findLost(m, res, spans, g => chosen.has(g.id) ? [] : ['local', 'remote']);
    // 比較用の単純な方法: 足した行が1行でも結果にそのまま無ければ警告する
    const have = new Set(res); if (['local', 'remote'].some(k => diffLines(m.base, m[k]).some(d => m[k].slice(d.b0, d.b1).some(x => x.trim() && !have.has(x))))) s.単純[key]++;
    if (findMarkers(m, res).length) s.競合の印.push(`${j.c.slice(0, 8)} ${path}`);
    if (all.length) s.照合[key]++;
    if (rest.length) { warned.add(j.c);
      const partial = new Set(); for (const id of new Set(rest.map(x => x.region))) { const g = m.regions[id]; if (g.kind !== 'conflict' && eq(res, spans[id], m.base, g.base)) s.変更がまるごと無い箇所++; else { s.一部が残る箇所++; partial.add(id); } }
      rest.sort((a, b) => partial.has(b.region) - partial.has(a.region));
      s.選択を除く[key]++; s.選択を除く行 += rest.length; samples.push({ partial: partial.size, merge: j.c, path, key, lost: rest.map(x => ({ ...x, 領域: m.regions[x.region].kind, 元: m.base.slice(m.regions[x.region].base.from, m.regions[x.region].base.to).slice(0, 30), 左: m.local.slice(m.regions[x.region].local.from, m.regions[x.region].local.to).slice(0, 30), 右: m.remote.slice(m.regions[x.region].remote.from, m.regions[x.region].remote.to).slice(0, 30), 結果: res.slice(Math.max(0, spans[x.region].from - 1), spans[x.region].to + 1).slice(0, 34) })).slice(0, 6) }); }
    // 手で解いた競合の見逃しの試験: 片側が足して結果に残った行を1つだけ抜き、気づけるかを見る
    const ask = x => chosen.has(x.id) ? [] : ['local', 'remote'];
    for (const g of m.regions) {
      // 結果が片側と同じ競合と、競合の印が残ったまま記録されたものは、手で解いたとはみなさない
      if (g.kind !== 'conflict' || chosen.has(g.id)) continue;
      const sp = spans[g.id], here = res.slice(sp.from, sp.to); if (here.some(x => /^(<{7}|>{7})/.test(x))) continue;
      s.手直しの競合++;
      const old = new Set(m.base.slice(g.base.from, g.base.to).map(norm));
      for (const side of ['local', 'remote']) {
        const added = new Set(m[side].slice(g[side].from, g[side].to).map(norm).filter(t => /[\p{L}\p{N}]/u.test(t) && !old.has(t)));
        const at = here.flatMap((x, i) => added.has(norm(x)) ? [sp.from + i] : []), step = Math.max(1, at.length / PER_SIDE);
        for (let k = 0; k < at.length; k += step) {
          const i = at[Math.floor(k)], broken = [...res.slice(0, i), ...res.slice(i + 1)], moved = mapSpans(m.result, broken, m.regions.map(x => x.result));
          const notices = find => find(m, broken, moved, ask).some(x => x.region === g.id);
          const now = notices(findLost), was = before ? notices(before) : false;
          s.抜いた試験++; if (now) s.抜いて見つけた++; if (was) s.前の版で見つけた++;
          if (!now) slipped.push({ merge: j.c, path, side, 前の版は気づく: was, 抜いた行: res[i], 結果: broken.slice(moved[g.id].from, moved[g.id].to).slice(0, 12) });
        }
      }
    }
    // 見逃しの試験: 自動で取り込んだ変更を1つだけ元に戻し、気づけるかを見る
    const autos = m.regions.filter(g => g.kind === 'local' || g.kind === 'remote');
    if (!rest.length && autos.length) { const g = autos[rnd(autos.length)], sp = spans[g.id]; if (eq(res, sp, m[g.kind], g[g.kind])) { const broken = [...res.slice(0, sp.from), ...m.base.slice(g.base.from, g.base.to), ...res.slice(sp.to)]; s.消した試験++; if (findLost(m, broken, mapSpans(m.result, broken, m.regions.map(x => x.result)), x => chosen.has(x.id) ? [] : ['local', 'remote']).some(x => x.region === g.id)) s.消して見つけた++; else missed.push({ path, 元: m.base.slice(g.base.from, g.base.to).slice(0, 6), 変更: m[g.kind].slice(g[g.kind].from, g[g.kind].to).slice(0, 6) }); } }
  }
}
s.警告したマージ = warned.size; cat.stdin.end(); writeFileSync(out, JSON.stringify({ s, samples, missed, slipped }, null, 1)); console.log(repo.split(/[\\/]/).pop(), JSON.stringify(s));
