import { diffLines } from './diff.ts';
import type { Merge, Region, Side, Span } from './merge.ts';

/** 結果に見当たらない変更。added は足した行が無い、removed は消したはずの行が残っている */
export interface Lost { region: number; side: Side; kind: 'added' | 'removed'; line: number; text: string }

const norm = (s: string) => s.trim().replace(/\s+/g, ' ');
// 語も数字も含まない行(空行や括弧だけの行)は、どこにでもあるので手がかりにしない
export const telling = (s: string) => /[\p{L}\p{N}]/u.test(s);
const words = (s: string) => s.match(/[\p{L}\p{N}_$]+|[^\s\p{L}\p{N}_$]/gu) ?? [];
const count = (xs: Iterable<string>) => { const c = new Map<string, number>(); for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1); return c; };
// 名前を、下線と大文字の区切りで分ける
const parts = (w: string) => w.split(/_|(?<=[a-z0-9])(?=[A-Z])/).map(x => x.toLowerCase());
/** 名前 b が、a を伸ばしたもの(ref_format → ref_storage_format、grep → test_grep)か、大文字小文字だけの違いか */
function grown(a: string, b: string) {
  if (a.toLowerCase() === b.toLowerCase()) return true;
  const want = parts(a); let i = 0;
  for (const p of parts(b)) if (p === want[i]) i++;
  return i === want.length;
}
/** 解いた人が名前を伸ばして取り込んだ行。元にある名前に変わったものは、直しが抜けているかもしれないので含めない */
function adapted(lost: readonly string[], here: readonly string[], base: ReadonlyMap<string, number>) {
  return lost.length > 1 && lost.length === here.length && lost.every((a, i) => a === here[i] || (!base.has(here[i]!) && grown(a, here[i]!)));
}
const cut = (lines: readonly string[], s: Span) => lines.slice(s.from, s.to);

/** 初めて使うときに1回だけ求める */
function once<K, V>(make: (k: K) => V) { const all = new Map<K, V>(); return (k: K) => { let v = all.get(k); if (v === undefined) all.set(k, v = make(k)); return v; }; }
/** 結果を直しても変わらないもの。手が止まるたびに調べるので、1つのマージで1回だけ求める。領域ごとのものは id で引く */
function prepare(m: Merge) {
  const at = (id: number) => m.regions[id]!, lines = (side: Side) => once((id: number) => cut(m[side], at(id)[side]).map(norm));
  const base = once((id: number) => { const b = cut(m.base, at(id).base), all = b.map(norm); return { lines: all, set: new Set(all), words: count(b.flatMap(words)) }; });
  const side = (name: Side) => {
    const all = lines(name);
    return { lines: all, set: once((id: number) => new Set(all(id))), changes: once((id: number) => diffLines(base(id).lines, all(id))) };
  };
  return {
    /** 自動マージの結果にあった行の数 */
    auto: count(m.result.map(norm)),
    base, local: side('local'), remote: side('remote'),
    /** その側のファイルにある行 */
    whole: once((name: Side) => new Set(m[name].map(norm))),
  };
}
const prepared = new WeakMap<Merge, ReturnType<typeof prepare>>();

/**
 * 左右それぞれの変更が結果に残っているかを照合する。
 * spans は結果での各領域の範囲。sides は領域ごとに調べる側で、利用者がわざと捨てた側は入れない。
 */
export function findLost(m: Merge, result: readonly string[], spans: readonly Span[], sides: (g: Region) => readonly Side[] = () => ['local', 'remote']): Lost[] {
  const out: Lost[] = [];
  // 同じ行がほかにもある場合に備え、自動マージの結果にあった数と比べる
  let p = prepared.get(m); if (!p) prepared.set(m, p = prepare(m));
  const { auto, whole } = p, lines = result.map(norm), now = count(lines);
  const extra = (t: string) => (now.get(t) ?? 0) - (auto.get(t) ?? 0);
  for (const g of m.regions) {
    const check = sides(g); if (!check.length) continue;
    const span = spans[g.id]!, { lines: b, set: baseLines, words: baseWords } = p.base(g.id), here = cut(result, span), hereLines = new Set(cut(lines, span)), hereWords = new Set(here.flatMap(words));
    // 行を語に分けるのは重いので、警告しそうな行があるときだけ、語の数ごとにまとめて持つ
    let split: Map<number, { text: string; words: string[] }[]> | null = null;
    const alike = (n: number) => { if (!split) { split = new Map(); for (const x of here) { const v = { text: norm(x), words: words(x) }, list = split.get(v.words.length); if (list) list.push(v); else split.set(v.words.length, [v]); } } return split.get(n) ?? []; };
    // 差分の取り方で、戻された行が領域の少し外に見えることがある
    const n = b.length, near = new Set(lines.slice(Math.max(0, span.from - n), span.to + n));
    for (const side of check) {
      if (g.kind !== 'conflict' && g.kind !== 'both' && g.kind !== side) continue;
      if (g.kind === 'both' && side === 'remote') continue;
      const s = p[side].lines(g.id), sideLines = p[side].set(g.id), other = p[side === 'local' ? 'remote' : 'local'].set(g.id);
      for (const c of p[side].changes(g.id)) {
        for (let i = c.b0; i < c.b1; i++) {
          const t = s[i]!;
          if (!telling(t) || baseLines.has(t) || hereLines.has(t)) continue;
          if (extra(t) >= (g.kind === 'conflict' ? 1 : 0)) continue; // 別の場所へ移っている
          // 両側の変更を1行にまとめた場合は行が一致しないので、増えた語が残っていれば良しとする
          const fresh = [...count(words(t))].filter(([w]) => !baseWords.has(w));
          if (fresh.length && fresh.every(([w]) => hereWords.has(w))) continue;
          if (!fresh.length && hereLines.size && words(t).every(w => hereWords.has(w))) continue;
          const mine = words(t);
          // 同じ側も持っている行は、言い換えではなく別の行
          if (alike(mine.length).some(v => adapted(mine, v.words, baseWords) && !whole(side).has(v.text))) continue;
          out.push({ region: g.id, side, kind: 'added', line: g[side].from + i, text: m[side][g[side].from + i]! });
        }
        // 領域の外だけが手がかりのときは、消した行がまとまって戻っている場合に限る
        const gone = b.slice(c.a0, c.a1).filter(t => telling(t) && !sideLines.has(t)), back = gone.every(t => near.has(t) && extra(t) > 0);
        for (let i = c.a0; i < c.a1; i++) {
          const t = b[i]!;
          if (!telling(t) || sideLines.has(t)) continue;
          // 競合では、相手側も消した行は書き直したとみなす
          if (g.kind === 'conflict' ? !hereLines.has(t) || !other.has(t) : extra(t) <= 0 || !(hereLines.has(t) || back)) continue;
          out.push({ region: g.id, side, kind: 'removed', line: g.base.from + i, text: m.base[g.base.from + i]! });
        }
      }
    }
  }
  return out;
}
