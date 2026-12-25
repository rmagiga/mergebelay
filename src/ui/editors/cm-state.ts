// CodeMirror での選択と Undo の処理。画面を使わないので、アプリを起動せずにテストできる
import { EditorState, StateEffect, StateField, type ChangeDesc, type Extension, type Text, type TransactionSpec } from '@codemirror/state';
import { history, invertedEffects, isolateHistory } from '@codemirror/commands';
import type { Choice, Merge, Side, Span } from '../../core/merge.ts';
import { append, follow, lineSpans, place, type Edit, type Place, type Plan } from '../../core/track.ts';
import { replacement } from '../../core/choice.ts';
import type { State } from '../adapter.ts';

export const setRegion = StateEffect.define<Place>({ map: (s, c) => ({ ...s, from: c.mapPos(s.from, -1), to: c.mapPos(s.to, -1) }) });
export const lineStart = (s: EditorState, line: number) => line >= s.doc.lines ? s.doc.length : s.doc.line(line + 1).from;

/** 行に付ける色。from は最初の行の、to は最後の行の先頭の、文字の位置 */
export interface Tint { from: number; to: number; cls: string }
/** 行番号の範囲から作る。文字の外にある行は除く */
export const tintSpans = (s: EditorState, spans: readonly (Span & { cls: string })[]): Tint[] =>
  spans.filter(x => x.from < s.doc.lines && x.to > x.from).map(x => ({ from: lineStart(s, x.from), to: s.doc.line(Math.min(x.to, s.doc.lines)).from, cls: x.cls }));
/** 文字が変わっても、同じ行に付いたままにする */
export const moveTints = (v: readonly Tint[], c: ChangeDesc): Tint[] => v.map(x => ({ from: c.mapPos(x.from, 1), to: c.mapPos(x.to, 1), cls: x.cls }));
/** from から to までにある、色を付ける行の先頭の位置。全部の行に求めると、大きいファイルで重い */
export function tintLines(s: EditorState, v: readonly Tint[], from: number, to: number): { at: number; cls: string }[] {
  const first = s.doc.lineAt(from), last = s.doc.lineAt(to), out: { at: number; cls: string }[] = [];
  for (const x of v) {
    if (x.to < first.from || x.from > last.to) continue;
    const a = Math.max(first.number, s.doc.lineAt(x.from).number), b = Math.min(last.number, s.doc.lineAt(x.to).number);
    for (let i = a; i <= b; i++) out.push({ at: s.doc.line(i).from, cls: x.cls });
  }
  return out;
}

const starts = (d: Text) => (pos: number) => d.lineAt(pos).from === pos;

export interface Regions {
  extension: Extension;
  choose(s: EditorState, ids: readonly number[], c: Choice): TransactionSpec | null;
  append(s: EditorState, id: number, side: Side): TransactionSpec;
  put(s: EditorState, id: number, choice: Choice, text: string): TransactionSpec;
  restore(s: EditorState, text: string, places: readonly Place[]): TransactionSpec;
  states(s: EditorState): State[];
  /** 文字の位置での範囲 */
  places(s: EditorState): readonly Place[];
}

export function regions(m: Merge): Regions {
  const field = StateField.define<readonly Place[]>({
    create: s => m.regions.map(g => ({ id: g.id, from: lineStart(s, g.result.from), to: lineStart(s, g.result.to), choice: 'none' })),
    update(v, tr) {
      const sets: Place[] = [], edits: Edit[] = [];
      for (const e of tr.effects) if (e.is(setRegion)) sets.push(e.value);
      if (!tr.docChanged && !sets.length) return v;
      tr.changes.iterChanges((from, to, f, t) => { edits.push({ from, to, size: t - f }); });
      return follow(v, edits, sets, starts(tr.newDoc));
    },
  });
  // 変更に触れた領域の元の状態を Undo の履歴に入れる。文字と選択が必ず一緒に戻る
  const inverted = invertedEffects.of(tr => {
    const old = tr.startState.field(field), ids = new Set<number>();
    for (const e of tr.effects) if (e.is(setRegion)) ids.add(e.value.id);
    if (tr.docChanged) tr.changes.iterChangedRanges((a, b) => { for (const x of old) if (x.from <= b && x.to >= a) ids.add(x.id); });
    return old.filter(x => ids.has(x.id)).map(x => setRegion.of(x));
  });
  const spec = (p: Plan): TransactionSpec => ({ changes: p.edits, effects: p.sets.map(x => setRegion.of(x)), annotations: isolateHistory.of('full') });
  // 1回の編集で何度も使うので、状態ごとに1回だけ求める
  const lines = new WeakMap<EditorState, State[]>();
  return {
    extension: [field, inverted, history()],
    choose: (s, ids, choice) => ids.length ? spec(place(s.field(field), ids.map(id => ({ id, text: replacement(m, id, choice), choice })), starts(s.doc))) : null,
    append: (s, id, side) => spec(append(s.field(field), id, replacement(m, id, side)!, starts(s.doc))),
    put: (s, id, choice, text) => spec(place(s.field(field), [{ id, text, choice }], starts(s.doc))),
    restore: (s, text, places) => spec({ edits: [{ from: 0, to: s.doc.length, insert: text }], sets: [...places] }),
    places: s => s.field(field),
    states: s => {
      let v = lines.get(s);
      if (!v) lines.set(s, v = lineSpans(s.field(field), pos => { const l = s.doc.lineAt(pos); return { line: l.number - 1, start: l.from === pos }; }));
      return v;
    },
  };
}
