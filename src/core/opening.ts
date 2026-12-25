// 開始画面で、選んだファイルや落とされたファイルをどの枠に入れ、いつ開けるかを決める
export type Tab = 'compare' | 'paste' | 'merge';
export type Slot = 'compare-local' | 'compare-remote' | 'merge-local' | 'merge-remote' | 'merge-base' | 'merge-merged';
export type Paths = Partial<Record<Slot, string>>;

/** 読むファイルの枠。画面に並ぶ順で、落とされた順に埋める */
const SOURCES: Record<'compare' | 'merge', readonly Slot[]> = { compare: ['compare-local', 'compare-remote'], merge: ['merge-local', 'merge-remote', 'merge-base'] };

/** 落とされたファイルを枠に入れる。over は、真下にあった枠。多すぎれば null */
export function take(paths: Paths, on: Tab, files: readonly string[], over: Slot | null): { tab: Tab; paths: Paths } | null {
  const tab = on === 'merge' ? 'merge' : 'compare', all = SOURCES[tab];
  if (files.length > all.length) return null;
  if (files.length === 1 && over && all.includes(over)) return { tab, paths: { ...paths, [over]: files[0] } };
  const fresh = files.filter(f => !all.some(s => paths[s] === f)), empty = all.filter(s => !paths[s]), into = empty.length >= fresh.length ? empty : all;
  return { tab, paths: { ...paths, ...Object.fromEntries(fresh.map((f, i) => [into[i], f])) } };
}
/** 開けるだけそろっていれば、開くファイル。保存先があるのはマージだけ */
export function picked(p: Paths, tab: Tab): { local: string; remote: string; base?: string; merged?: string } | null {
  if (tab === 'compare') return p['compare-local'] && p['compare-remote'] ? { local: p['compare-local'], remote: p['compare-remote'] } : null;
  if (tab !== 'merge' || !p['merge-local'] || !p['merge-remote'] || !p['merge-merged']) return null;
  return { local: p['merge-local'], remote: p['merge-remote'], merged: p['merge-merged'], ...(p['merge-base'] ? { base: p['merge-base'] } : {}) };
}
/** 次に選ぶ枠 */
export function nextSlot(paths: Paths, tab: Tab): Slot {
  const all: readonly Slot[] = tab === 'merge' ? [...SOURCES.merge, 'merge-merged'] : SOURCES.compare;
  return all.find(s => !paths[s]) ?? all[0]!;
}
export function nameOf(path: string): { name: string; folder: string } {
  const at = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')); return { name: path.slice(at + 1), folder: path.slice(0, Math.max(at, 0)) };
}
