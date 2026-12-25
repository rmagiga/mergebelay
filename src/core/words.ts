// 行の中で変わった文字を求める
import { diffLines } from './diff.ts';
import type { Merge, Span } from './merge.ts';
import { mergeMoves } from './moves.ts';

/** 行の中の印。cut は、その位置で文字が消えたことを表す(from と to は同じ) */
export interface Mark { line: number; from: number; to: number; cut: boolean; /** 別の場所へ移った行 */ moved?: boolean }

/** 英数字は単語ごと、それ以外は1文字ごと。結合文字や絵文字の途中では切らない */
const TOKEN = /\n|[\p{Script=Latin}\p{N}\p{M}_]+|[^\S\n]+|[^\n](?:[\p{M}\u200d\ufe0f\u{1f3fb}-\u{1f3ff}]|(?<=\u200d)[^\n])*/gu;
/** これより大きい範囲は、行の中を比べても読み取れないので行の色だけにする */
const MAX = 40000;
/** 変わっていない文字がこの割合より少ない行は、別の行とみなす */
const ALIKE = 0.3;

const SPACE = /^\s+$/;
/** 比べる単位。loose なら、空白と改行を除く */
const tokens = (text: string, loose: boolean) => (text.match(TOKEN) ?? []).filter(t => !loose || !SPACE.test(t));

/** to の行のうち、from と比べて変わった文字。line は to の先頭の行を 0 とする。loose なら、空白だけの違いは示さない */
export function changed(from: readonly string[], to: readonly string[], loose = false): Mark[] {
  if (!from.length || !to.length) return [];
  const a = from.join('\n'), b = to.join('\n');
  if (a === b || a.length + b.length > MAX) return [];
  const A = tokens(a, loose), B = tokens(b, loose), at: number[] = [], end: number[] = [];
  let next = 0;
  for (const t of B) { const i = b.indexOf(t, next); at.push(i); end.push(next = i + t.length); }
  const starts: number[] = [0];
  for (const l of to) starts.push(starts[starts.length - 1]! + l.length + 1);
  // 空白だけをはさむ変更は1つに見せる
  const parts: Span[] = [];
  for (const c of diffLines(A, B)) {
    const cut = c.b0 ? end[c.b0 - 1]! : 0, p = c.b1 > c.b0 ? { from: at[c.b0]!, to: end[c.b1 - 1]! } : { from: cut, to: cut }, last = parts[parts.length - 1];
    if (last && last.to > last.from && p.to > p.from && /^[^\S\n]*$/.test(b.slice(last.to, p.from))) last.to = p.to; else parts.push(p);
  }
  const out: Mark[] = []; let k = 0;
  to.forEach((text, line) => {
    const s = starts[line]!, e = s + text.length, mine: Mark[] = []; let hit = 0;
    while (k < parts.length && parts[k]!.to < s) k++;
    for (let i = k; i < parts.length && parts[i]!.from <= e; i++) {
      const p = parts[i]!, f = Math.max(p.from, s), t = Math.min(p.to, e);
      if (p.from === p.to) { if (text) mine.push({ line, from: f - s, to: f - s, cut: true }); }
      else if (t > f) { mine.push({ line, from: f - s, to: t - s, cut: false }); hit += text.slice(f - s, t - s).replace(/\s/g, '').length; }
    }
    const all = text.replace(/\s/g, '').length;
    if (all ? (all - hit) / all >= ALIKE : mine.length) out.push(...mine);
  });
  return out;
}

type Now = Span & { id: number };
/** 結果の列の印。領域の今の中身を、元の行と比べる。now は結果の中での行の範囲、lines は結果の全文 */
export const resultMarks = (m: Merge, now: readonly Now[], lines: readonly string[], loose = false): Mark[] => resultMarker(m)(now, lines, loose);
/** resultMarks をくり返し求めるためのもの。打つたびに呼ばれるので、中身が変わった領域だけを比べる */
export function resultMarker(m: Merge) {
  const kept = new Map<number, { text: string; loose: boolean; marks: Mark[] }>();
  return (now: readonly Now[], lines: readonly string[], loose = false): Mark[] => now.flatMap(x => {
    const here = lines.slice(x.from, x.to), text = here.join('\n'); let v = kept.get(x.id);
    if (!v || v.text !== text || v.loose !== loose) {
      const g = m.regions[x.id]!.base; kept.set(x.id, v = { text, loose, marks: changed(m.base.slice(g.from, g.to), here, loose) });
    }
    return v.marks.map(k => ({ ...k, line: k.line + x.from }));
  });
}

/** spans の行は、文字の印の代わりに、行ごと移動の印にする */
export function markMoved(marks: readonly Mark[], lines: readonly string[], spans: readonly Span[], skipped: (line: string) => boolean = () => false): Mark[] {
  const at = new Set<number>(); for (const s of spans) for (let i = s.from; i < s.to; i++) if (lines[i]!.trim() && !skipped(lines[i]!)) at.add(i);
  return [...marks.filter(k => !at.has(k.line)), ...[...at].map(line => ({ line, from: 0, to: lines[line]!.length, cut: false, moved: true }))].sort((a, b) => a.line - b.line || a.from - b.from);
}

/** 左右のファイル全体での印。元の行と比べ、元がない所では左右を比べる */
export function wordMarks(m: Merge, loose = false): { local: Mark[]; remote: Mark[] } {
  const out = { local: [] as Mark[], remote: [] as Mark[] }, cut = (x: string[], s: Span) => x.slice(s.from, s.to);
  for (const g of m.regions) {
    const base = cut(m.base, g.base), l = cut(m.local, g.local), r = cut(m.remote, g.remote);
    for (const x of changed(base.length ? base : r, l, loose)) out.local.push({ ...x, line: x.line + g.local.from });
    for (const x of changed(base.length ? base : l, r, loose)) out.remote.push({ ...x, line: x.line + g.remote.from });
  }
  const moves = mergeMoves(m);
  for (const side of ['local', 'remote'] as const) out[side] = markMoved(out[side], m[side], moves[side].map(x => x.right));
  return out;
}

/** 競合のうち、違いが空白だけの所。local と remote はその側が元と空白しか違わない。between は左右が空白しか違わない */
export function spaceOnly(m: Merge, id: number): 'local' | 'remote' | 'between' | null {
  const g = m.regions[id]!; if (g.kind !== 'conflict') return null;
  const word = (x: string[], s: Span) => tokens(x.slice(s.from, s.to).join('\n'), true).join('\0');
  const l = word(m.local, g.local), r = word(m.remote, g.remote);
  if (l === r) return 'between';
  if (m.noBase) return null;
  const b = word(m.base, g.base);
  return l === b ? 'local' : r === b ? 'remote' : null;
}
