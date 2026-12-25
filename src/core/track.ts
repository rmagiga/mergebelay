// 結果の中で、各領域がどこにあるかを編集に合わせて追う。位置は文字の番号で持つ
import type { Choice } from './merge.ts';

export interface Place { id: number; from: number; to: number; choice: Choice }
/** 元の [from, to) が size 文字に置き換わったこと。前から順に並べる */
export interface Edit { from: number; to: number; size: number }
/** 領域に入れる内容。text が null なら文字は変えない */
export interface Put { id: number; text: string | null; choice: Choice }
/** 行う編集と、その後の領域の位置 */
export interface Plan { edits: { from: number; to: number; insert: string }[]; sets: Place[] }

/** after は、ちょうどこの位置に文字が入ったとき、その後ろに動くかどうか */
function shift(pos: number, edits: readonly Edit[], after: boolean) {
  let d = 0;
  for (const e of edits) {
    if (e.from > pos) break;
    if (e.from === e.to ? e.to < pos || after : e.to <= pos) d += e.size - (e.to - e.from);
    else return e.from + d;
  }
  return pos + d;
}

/**
 * 編集の後の位置を求める。領域の末尾に書いた文字は領域の外とするが、
 * 空の領域と、行の途中で終わる領域では中とする(空の競合に書き込めるようにするため)。
 * sets があるとき(選択や Undo)は、その内容をそのまま使う。
 */
export function follow(v: readonly Place[], edits: readonly Edit[], sets: readonly Place[], lineStart: (pos: number) => boolean): Place[] {
  const given = new Map(sets.map(x => [x.id, x])); let end = 0;
  // 同じ位置に重なった領域が、後ろの領域に入れた文字まで飛び越えないようにする
  const limit: number[] = [];
  for (let i = v.length - 1, n = Infinity; i >= 0; i--) { limit[i] = n; n = given.get(v[i]!.id)?.from ?? n; }
  return v.map((x, i) => {
    let { from, to, choice } = given.get(x.id) ?? x;
    if (!given.has(x.id) && edits.length) {
      from = shift(x.from, edits, false); to = shift(x.to, edits, false);
      if (!sets.length && (x.from === x.to || !lineStart(to))) to = shift(x.to, edits, true);
    }
    // 前の領域と重ならないようにする
    from = Math.max(Math.min(from, limit[i]!), end); to = Math.min(to, limit[i]!); to = end = Math.max(to, from);
    return from === x.from && to === x.to && choice === x.choice ? x : { id: x.id, from, to, choice };
  });
}

/** 行番号での範囲。行の途中で始まる・終わる領域は、その行も含める */
export function lineSpans(v: readonly Place[], at: (pos: number) => { line: number; start: boolean }): Place[] {
  let end = 0;
  return v.map(x => {
    const a = at(x.from), b = x.to === x.from ? a : at(x.to), up = (p: typeof a) => p.start ? p.line : p.line + 1;
    const from = Math.max(end, x.from === x.to ? up(a) : a.line), to = end = Math.max(from, up(b));
    return { id: x.id, from, to, choice: x.choice };
  });
}

/** 領域の中身を入れ替える。領域の外の文字は、行がつながっていても必ず残す */
export function place(v: readonly Place[], puts: readonly Put[], lineStart: (pos: number) => boolean): Plan {
  const edits: Plan['edits'] = [], sets: Place[] = []; let moved = 0, at = -1, fresh = true;
  for (const p of [...puts].sort((a, b) => a.id - b.id)) {
    const x = v[p.id]!, from = x.from + moved;
    if (p.text === null) { sets.push({ id: p.id, from, to: x.to + moved, choice: p.choice }); continue; }
    // すぐ前の領域に入れた内容が改行で終わっていれば、もう行の先頭にいる
    fresh = x.from === at ? fresh : lineStart(x.from);
    const nl = fresh ? '' : '\n';
    at = x.to; fresh = true;
    edits.push({ from: x.from, to: x.to, insert: nl + p.text }); moved += nl.length + p.text.length - (x.to - x.from);
    sets.push({ id: p.id, from: from + nl.length, to: from + nl.length + p.text.length, choice: p.choice });
  }
  return { edits, sets };
}

/** 領域の今の中身の後ろに足す */
export function append(v: readonly Place[], id: number, text: string, lineStart: (pos: number) => boolean): Plan {
  const x = v[id]!, insert = (lineStart(x.to) ? '' : '\n') + text, to = x.to + insert.length;
  return { edits: [{ from: x.to, to: x.to, insert }], sets: [{ id, from: x.from === x.to ? to - text.length : x.from, to, choice: 'edited' }] };
}
