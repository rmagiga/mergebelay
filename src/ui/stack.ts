// 操作欄の中で、ボタンの組を重ならないように置く計算。画面には触れない

/** top と bottom は領域の、表示欄の上端から見た位置。sizes は上から並べるボタンの高さで、keep 個までは必ず出す */
export interface Group { id: number; top: number; bottom: number; sizes: readonly number[]; keep: number }
export interface Placed { id: number; y: number; count: number }
export const GAP = 2;

/** 領域の始まりに置く。長い領域では、見えている範囲に残す。groups は上から順に並んでいること */
export function stack(groups: readonly Group[], view: number): Placed[] {
  const tall = (g: Group, n: number) => g.sizes.slice(0, n).reduce((a, b) => a + b, 0) + GAP * (n - 1);
  const want = (g: Group) => Math.max(g.top - GAP, Math.min(Math.max(g.top - GAP, GAP), g.bottom - tall(g, g.keep)));
  const seen = groups.filter(g => g.bottom > 0 && g.top < view), out: Placed[] = []; let end = -Infinity;
  seen.forEach((g, i) => {
    const y = Math.max(want(g), end + GAP), next = seen[i + 1], room = next ? want(next) - GAP - y : Infinity; let count = g.sizes.length;
    while (count > g.keep && tall(g, count) > room) count--;
    out.push({ id: g.id, y, count }); end = y + tall(g, count);
  });
  return out;
}
