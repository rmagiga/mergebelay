import type { Merge, Span } from './merge.ts';

/** ある行の直前に入れる空白の行数 */
export interface Pad { line: number; n: number }
export interface Pads { local: Pad[]; result: Pad[]; remote: Pad[] }

/** 並べて出すのに要る行数。stacked は結果を下に置く並べ方で、左右だけをそろえる */
const tallest = (l: number, s: number, r: number, stacked: boolean) => stacked ? Math.max(l, r) : Math.max(l, s, r);

/** 3つのペインで、同じ変更が同じ高さに来るように空白を求める */
export function align(m: Merge, result: readonly Span[], resultLines: number, stacked = false): Pads {
  const out: Pads = { local: [], result: [], remote: [] };
  let l = 0, r = 0, s = 0;
  const step = (l1: number, s1: number, r1: number) => {
    const a = l1 - l, b = s1 - s, c = r1 - r, h = tallest(a, b, c, stacked);
    if (h > a) out.local.push({ line: l1, n: h - a });
    if (!stacked && h > b) out.result.push({ line: s1, n: h - b });
    if (h > c) out.remote.push({ line: r1, n: h - c });
    l = l1; s = s1; r = r1;
  };
  m.regions.forEach((g, i) => {
    const t = result[i]!;
    step(g.local.from, t.from, g.remote.from);
    step(g.local.to, t.to, g.remote.to);
  });
  step(m.local.length, resultLines, m.remote.length);
  return out;
}

/** 領域の表示上の位置。空白の行も数えた、3列に共通の行番号 */
export interface Band { top: number; rows: number }
export function bands(m: Merge, result: readonly Span[], stacked = false): Band[] {
  let l = 0, s = 0, r = 0, v = 0;
  const step = (l1: number, s1: number, r1: number) => { const n = tallest(l1 - l, s1 - s, r1 - r, stacked); l = l1; s = s1; r = r1; v += n; return n; };
  return m.regions.map((g, i) => { const t = result[i]!; step(g.local.from, t.from, g.remote.from); const top = v; return { top, rows: step(g.local.to, t.to, g.remote.to) }; });
}
