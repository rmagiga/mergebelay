import { diffLines, type Change } from './diff.ts';

export type Side = 'local' | 'remote';
export type Kind = 'local' | 'remote' | 'both' | 'conflict';
/** none は最初の状態。empty は空。localRemote と remoteLocal は両方を並べる順 */
export type Choice = 'none' | 'local' | 'remote' | 'localRemote' | 'remoteLocal' | 'base' | 'edited' | 'empty';
export interface Span { from: number; to: number }
/** 各ファイルでの行範囲。result は最初の結果での行範囲 */
/** ignored は、比較で除外した行だけの違い */
export interface Region { id: number; kind: Kind; base: Span; local: Span; remote: Span; result: Span; ignored?: boolean }
/** noBase は共通の元がないこと。base には、左右に共通する行が入る。changes は base から左右それぞれへの差分 */
export interface Merge { regions: Region[]; result: string[]; base: string[]; local: string[]; remote: string[]; noBase: boolean; changes: Record<Side, Change[]> }

export const toLines = (t: string) => t.split(/\r\n|\r|\n/);
const same = (a: string[], x: Span, b: string[], y: Span) => {
  if (x.to - x.from !== y.to - y.from) return false;
  for (let i = 0; i < x.to - x.from; i++) if (a[x.from + i] !== b[y.from + i]) return false;
  return true;
};

/** 共通の元がないときに元とみなす行。短い一致は偶然なので使わない */
function commonLines(local: string[], remote: string[]) {
  const out: string[] = []; let i = 0;
  for (const c of [...diffLines(local, remote), { a0: local.length, a1: local.length }]) {
    // まとめて渡すと、行が多いときに引数の上限を超えて落ちる
    if (c.a0 - i >= 3 || (c.a0 === local.length && i === 0)) for (; i < c.a0; i++) out.push(local[i]!);
    i = c.a1;
  }
  return out;
}

/** 片側だけの変更は取り込み、競合は元の内容のまま残す。元がなければ、違う所をすべて競合にする */
export function merge3(baseText: string, localText: string, remoteText: string): Merge {
  const local = toLines(localText), remote = toLines(remoteText), noBase = baseText === '' && localText !== '' && remoteText !== '';
  let base = toLines(baseText);
  if (noBase) { base = commonLines(local, remote); if (base[base.length - 1] !== '') base.push(''); }
  const L = diffLines(base, local), R = diffLines(base, remote);
  const regions: Region[] = [], result: string[] = [];
  let i = 0, j = 0, pos = 0, dl = 0, dr = 0;
  while (i < L.length || j < R.length) {
    const from = Math.min(L[i]?.a0 ?? Infinity, R[j]?.a0 ?? Infinity);
    let to = from, li = i, rj = j, grew = true;
    // 重なるか隣り合う変更は1つの領域にまとめる
    const touches = (c: Change | undefined) => c !== undefined && c.a0 <= to;
    while (grew) {
      grew = false;
      while (touches(L[li])) { to = Math.max(to, L[li]!.a1); li++; grew = true; }
      while (touches(R[rj])) { to = Math.max(to, R[rj]!.a1); rj++; grew = true; }
    }
    for (; pos < from; pos++) result.push(base[pos]!);
    const lFrom = from + dl, rFrom = from + dr;
    for (let k = i; k < li; k++) dl += (L[k]!.b1 - L[k]!.b0) - (L[k]!.a1 - L[k]!.a0);
    for (let k = j; k < rj; k++) dr += (R[k]!.b1 - R[k]!.b0) - (R[k]!.a1 - R[k]!.a0);
    const b = { from, to }, l = { from: lFrom, to: to + dl }, r = { from: rFrom, to: to + dr };
    const kind: Kind = noBase ? same(local, l, remote, r) ? 'both' : 'conflict' : li === i ? 'remote' : rj === j ? 'local' : same(local, l, remote, r) ? 'both' : 'conflict';
    const at = result.length;
    const src = kind === 'conflict' ? base.slice(from, to) : kind === 'remote' ? remote.slice(r.from, r.to) : local.slice(l.from, l.to);
    for (const x of src) result.push(x);
    regions.push({ id: regions.length, kind, base: b, local: l, remote: r, result: { from: at, to: result.length } });
    pos = to; i = li; j = rj;
  }
  for (; pos < base.length; pos++) result.push(base[pos]!);
  return { regions, result, base, local, remote, noBase, changes: { local: L, remote: R } };
}
