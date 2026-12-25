import { mkdirSync, writeFileSync } from 'node:fs';
/** 競合と片側だけの変更を散らした3ファイルを作る */
export function make(dir, lines, every) {
  mkdirSync(dir, { recursive: true });
  const base = [], local = [], remote = [];
  for (let i = 0; i < lines; i++) {
    const s = `  const value${i} = compute(${i}, "項目${i}"); // 行 ${i}`;
    base.push(s);
    const k = i % every, t = Math.floor(i / every) % 4;
    if (k !== Math.floor(every / 2)) { local.push(s); remote.push(s); continue; }
    if (t === 0) { local.push(`  const value${i} = local(${i});`, `  trace(${i});`); remote.push(`  const value${i} = remote(${i});`); }
    else if (t === 1) { local.push(s, `  onlyLocal(${i});`); remote.push(s); }
    else if (t === 2) { local.push(s); remote.push(`  const value${i} = onlyRemote(${i});`); }
    else { local.push(`  return ${i};`); }
  }
  for (const [n, x] of Object.entries({ base, local, remote })) writeFileSync(`${dir}/${n}.ts`, x.join('\n') + '\n');
  return dir;
}
