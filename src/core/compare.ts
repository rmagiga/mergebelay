// 2つのファイルを比べる。編集部品は3列の形を使うので、元と左を同じにして、右との違いを領域にする
import { diffLines } from './diff.ts';
import { toLines, type Merge, type Region } from './merge.ts';
import { findMoves, touch, type Move } from './moves.ts';
import { changed, markMoved, type Mark } from './words.ts';

/** only は除外する行を決めて、残る違いの番号を返す */
export interface Compare { merge: Merge; moves: Move[]; only(skip: RegExp | null): number[]; marks(loose?: boolean): { local: Mark[]; remote: Mark[] } }

/** 同期点。左の行と右の行の番号(0 から) */
export type Sync = readonly [left: number, right: number];

/** 同期点を足す。交差するものや、同じ行を使うものは外す */
export const addSync = (all: readonly Sync[], [l, r]: Sync): Sync[] =>
  [...all.filter(([a, b]) => (a < l && b < r) || (a > l && b > r)), [l, r] as Sync].sort((x, y) => x[0] - y[0]);

/** 同期点で区切って、区切りごとに違いを調べる。同期点の2行は、違っていれば1つの違いにする */
function split(left: string[], right: string[], syncs: readonly Sync[]): Merge {
  const regions: Region[] = [];
  const add = (a0: number, a1: number, b0: number, b1: number) => regions.push({ id: regions.length, kind: 'remote', base: { from: a0, to: a1 }, local: { from: a0, to: a1 }, remote: { from: b0, to: b1 }, result: { from: b0, to: b1 } });
  let a = 0, b = 0;
  for (const [l, r] of [...syncs, [left.length, right.length] as const]) {
    for (const x of diffLines(left.slice(a, l), right.slice(b, r))) add(a + x.a0, a + x.a1, b + x.b0, b + x.b1);
    if (l < left.length && left[l] !== right[r]) add(l, l + 1, r, r + 1);
    a = l + 1; b = r + 1;
  }
  const changes = { local: [], remote: regions.map(g => ({ a0: g.base.from, a1: g.base.to, b0: g.remote.from, b1: g.remote.to })) };
  return { regions, result: [...right], base: left, local: left, remote: right, noBase: false, changes };
}

export function compare(left: string, right: string, syncs: readonly Sync[] = []): Compare {
  const merge = split(toLines(left), toLines(right), syncs.filter(([l, r]) => l < toLines(left).length && r < toLines(right).length));
  const moves = findMoves(merge);
  let skip: RegExp | null = null;
  const skipped = (line: string) => !!skip && skip.test(line);
  return {
    merge, moves,
    only(re) {
      skip = re;
      for (const g of merge.regions) g.ignored = [...merge.local.slice(g.local.from, g.local.to), ...merge.remote.slice(g.remote.from, g.remote.to)].every(skipped);
      return merge.regions.filter(g => !g.ignored).map(g => g.id);
    },
    marks(loose = false) {
      const out = { local: [] as Mark[], remote: [] as Mark[] };
      for (const g of merge.regions) {
        const l = merge.local.slice(g.local.from, g.local.to), r = merge.remote.slice(g.remote.from, g.remote.to);
        for (const k of changed(r, l, loose)) if (!skipped(l[k.line]!)) out.local.push({ ...k, line: k.line + g.local.from });
        for (const k of changed(l, r, loose)) if (!skipped(r[k.line]!)) out.remote.push({ ...k, line: k.line + g.remote.from });
      }
      // 移った行は、書き換えた文字ではなく、行ごと移動として示す
      out.local = markMoved(out.local, merge.local, moves.map(x => x.left), skipped); out.remote = markMoved(out.remote, merge.remote, moves.map(x => x.right), skipped);
      return out;
    },
  };
}

/** 除外する行の書き方を読む。誤りなら、除外しない */
export function readSkip(pattern: string): { skip: RegExp | null; broken: boolean } {
  try { return { skip: pattern ? new RegExp(pattern) : null, broken: false }; } catch { return { skip: null, broken: true }; }
}
/** 次か前の違い。端でつながる。shown は除外していない違いの番号で、小さい順 */
export function nextOf(shown: readonly number[], now: number, d: 1 | -1): number | null {
  const found = d > 0 ? shown.find(id => id > now) ?? shown[0] : [...shown].reverse().find(id => id < now) ?? shown.at(-1);
  return found ?? null;
}
/** 違いの中に移った行があれば、その移動 */
export function moveAt({ merge, moves }: Pick<Compare, 'merge' | 'moves'>, id: number): Move | null {
  const g = merge.regions[id];
  return g && moves.find(x => touch(x.left, g.local) || touch(x.right, g.remote)) || null;
}

/** 1つの違いを左の内容に戻した、右の全文 */
export function takeLeft(m: Merge, id: number): string {
  const g = m.regions[id]!;
  return [...m.remote.slice(0, g.remote.from), ...m.local.slice(g.local.from, g.local.to), ...m.remote.slice(g.remote.to)].join('\n');
}
/** old を next にする置き換え。前後の同じ部分は触らない */
export function changeOf(old: string, next: string): { from: number; to: number; insert: string } {
  let from = 0, a = old.length, b = next.length;
  while (from < a && from < b && old[from] === next[from]) from++;
  while (a > from && b > from && old[a - 1] === next[b - 1]) { a--; b--; }
  return { from, to: a, insert: next.slice(from, b) };
}
