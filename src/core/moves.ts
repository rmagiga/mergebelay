// 別の場所へ移った行のまとまりを探す。片方で消えて、もう片方の離れた所に現れた行が対象
import { telling } from './lost.ts';
import type { Merge, Region, Side, Span } from './merge.ts';

export interface Move { left: Span; right: Span }
/** これより短いまとまりは、偶然の一致が多い */
const LINES = 3;
/** 語や数字のある行がこれより少ないまとまりは、括弧や空行が並んだだけのことが多い */
const TELLING = 2;
/** 同じ内容の行がこれより多いときは、手がかりにしない */
const COMMON = 50;

/** 違いのまとまりどうしを比べる。字下げの違いは同じとみなし、長いものから順に決める */
export function findMoves(m: { local: string[]; remote: string[]; regions: Pick<Region, 'id' | 'local' | 'remote'>[] }): Move[] {
  const left = m.local.map(x => x.trim()), right = m.remote.map(x => x.trim());
  const at = new Map<string, { line: number; region: number }[]>();
  for (const g of m.regions) for (let i = g.remote.from; i < g.remote.to; i++) if (telling(right[i]!)) {
    const list = at.get(right[i]!), v = { line: i, region: g.id }; if (list) list.push(v); else at.set(right[i]!, [v]);
  }
  const found: (Move & { size: number })[] = [];
  for (const g of m.regions) for (let i = g.local.from; i < g.local.to; i++) {
    const list = at.get(left[i]!); if (!list || list.length > COMMON) continue;
    for (const { line: j, region } of list) {
      // 同じ違いの中で対応する行は、移動ではなく書き換え
      if (region === g.id) continue;
      const h = m.regions[region]!;
      // まとまりの途中から始まるものは、前の行で数えている
      if (i > g.local.from && j > h.remote.from && telling(left[i - 1]!) && left[i - 1] === right[j - 1]) continue;
      let a = i, b = j; while (a > g.local.from && b > h.remote.from && left[a - 1] === right[b - 1]) { a--; b--; }
      let n = 0, words = 0; while (a + n < g.local.to && b + n < h.remote.to && left[a + n] === right[b + n]) { if (telling(left[a + n]!)) words++; n++; }
      while (n && !left[a]) { a++; b++; n--; }
      while (n && !left[a + n - 1]) n--;
      if (n >= LINES && words >= TELLING) found.push({ left: { from: a, to: a + n }, right: { from: b, to: b + n }, size: n });
    }
  }
  const used = { left: new Set<number>(), right: new Set<number>() }, out: Move[] = [];
  const free = (s: Span, u: Set<number>) => { for (let i = s.from; i < s.to; i++) if (u.has(i)) return false; return true; };
  for (const x of found.sort((p, q) => q.size - p.size || p.left.from - q.left.from)) {
    if (!free(x.left, used.left) || !free(x.right, used.right)) continue;
    for (let i = x.left.from; i < x.left.to; i++) used.left.add(i);
    for (let i = x.right.from; i < x.right.to; i++) used.right.add(i);
    out.push({ left: x.left, right: x.right });
  }
  return out.sort((p, q) => p.left.from - q.left.from);
}

/** 分岐前から左右それぞれへの移動。left は分岐前の行、right はその側の行 */
export type Moves = Record<Side, Move[]>;
const known = new WeakMap<Merge, Moves>();
/** 帯、行の中の印、拡大欄が使う。調べるのが重いので、1つのマージで1回だけ求める */
export function mergeMoves(m: Merge): Moves {
  let v = known.get(m); if (!v) known.set(m, v = search(m)); return v;
}
function search(m: Merge): Moves {
  const of = (side: Side) => findMoves({ local: m.base, remote: m[side], regions: m.changes[side].map((c, id) => ({ id, local: { from: c.a0, to: c.a1 }, remote: { from: c.b0, to: c.b1 } })) });
  // 共通の元がないときの base は左右の共通行なので、移動は分からない
  return m.noBase ? { local: [], remote: [] } : { local: of('local'), remote: of('remote') };
}

/** out は、この場所から移った。そうでなければ、この場所へ移ってきた */
export interface Moved { side: Side; out: boolean; base: Span; to: Span }
export const touch = (a: Span, b: Span) => a.from < b.to && b.from < a.to;
export function movedAt(m: Merge, moves: Moves, id: number): Moved | null {
  const g = m.regions[id]!;
  for (const out of [true, false]) for (const side of ['local', 'remote'] as const) {
    const x = moves[side].find(x => out ? touch(x.left, g.base) : touch(x.right, g[side]));
    if (x) return { side, out, base: x.left, to: x.right };
  }
  return null;
}
