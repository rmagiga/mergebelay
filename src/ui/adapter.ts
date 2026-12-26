import type { ResultEditor } from '../app/editor.ts';
import type { Choice, Kind, Merge, Region, Side, Span } from '../core/merge.ts';
import type { Place } from '../core/track.ts';
import type { View } from '../core/view.ts';
import type { Mark } from '../core/words.ts';
import type { Paint } from './wording.ts';

/** from と to は行番号 */
export type State = Place;
export interface Hosts { local: HTMLElement; result: HTMLElement; remote: HTMLElement }
export interface Events {
  /** 文字か選択が変わった */
  change(): void;
  /** 利用者が、領域の中にカーソルを置いた */
  enter(id: number): void;
  /** スクロールしたか、行の位置が変わった */
  scroll(): void;
}
/**
 * 編集部品ごとに差し替える部分。行番号は 0 始まり、to は範囲の次の行。
 * 編集部品のライブラリの型を、ここに出してはならない。
 */
export interface Adapter extends ResultEditor {
  /** file の名前で、コードの色分けを決める */
  mount(h: Hosts, m: Merge, on: Events, file: string): void;
  /** コードの色分け。できない編集部品は空を返す */
  colors(text: string): Paint[];
  /** 左右のペインで、行の中の変わった文字を強調する */
  highlight(marks: { local: Mark[]; remote: Mark[] }): void;
  /** 結果の列の印を、まとめて置き換える */
  highlightResult(marks: Mark[]): void;
  /** 文字と選択を必ず一緒に戻す。フォーカスがなくても効く */
  undo(): void;
  redo(): void;
  caret(line: number, col: number): void;
  /** 左右の欄で、今カーソルがある行 */
  cursor(side: Side): number;
  /** 右の欄を直せるようにする。直すたびに onInput を呼ぶ */
  edit(onInput: () => void): void;
  /** 右の欄の全文。改行は常に LF */
  right(): string;
  /** 右の欄を text にする。変わる所だけを置き換え、元に戻すの1段になる */
  setRight(text: string): void;
  undoRight(): void;
  redoRight(): void;
  /** 左右の文字はそのままで、違いを m に入れ替える。スクロールの位置と右の元に戻す履歴は残る */
  refit(m: Merge): void;
  focus(): void;
  /** 今の欄の検索欄を開く。どの欄も選んでいなければ、結果(比較では左)の欄 */
  find(): void;
  /** 3ペインは常に同じ位置までスクロールする */
  scrollTo(top: number): void;
  /** 左右を上、結果を下に並べているか */
  readonly stacked: boolean;
  /** 並べ方を変える。上下のときは、左右だけをそろえて一緒に動かす。id の領域が見えるようにする */
  stack(on: boolean, id: number): void;
  /** 1行の高さ(px) */
  readonly line: number;
  /** 文字の大きさとタブ幅を変える。id の領域が見えるようにする */
  look(v: View, id: number): void;
  /** 左の1行目の上端の、表示欄の上端から見た位置 */
  top(): number;
  /** 3つの欄のどれかで、文字を選んでいるか */
  selecting(): boolean;
  /** 左・結果・右のスクロール位置 */
  tops(): [number, number, number];
}
/** editors/ の各ファイルが `editor` という名前で公開するもの */
export interface Editor { name: string; create(): Adapter }

/** style.css の --mono と同じ。CSS の変数を読めない編集部品が使う */
export const MONO = 'Consolas, Menlo, "MS Gothic", "DejaVu Sans Mono", "Noto Sans Mono CJK JP", monospace';
/** 行の中の印に付けるクラス名と範囲。消えた位置は、隣の文字の端に線を引いて示す */
export function markSpan(k: Mark, text: string) {
  if (k.cut) return k.from < text.length ? { from: k.from, to: k.from + 1, cls: 'w-cut' } : { from: text.length - 1, to: text.length, cls: 'w-cut-end' };
  // 字下げまで塗ると読みにくいので、前後の空白は除く
  const s = text.slice(k.from, k.to), lead = s.length - s.trimStart().length, all = !s.trim();
  return { from: all ? k.from : k.from + lead, to: all ? k.to : k.from + s.trimEnd().length, cls: k.moved ? 'w-moved' : 'w' };
}
/** 移動した先の領域の上に残す行数。領域を真ん中に置き、収まらなければ始まりを上の近くに出す */
export function above(g: Region, now: Span, view: number) {
  const size = now.to - now.from, rows = Math.max(size, g.local.to - g.local.from, g.remote.to - g.remote.from);
  // 結果が空の領域は、高さ合わせの空白のすぐ下の行を目印にする
  return Math.max(3, Math.floor((view - rows) / 2)) + (size ? 0 : rows);
}
/** 上下に並べたときに、左右の列で領域の始まりの上に残す行数 */
export function sideAbove(g: Region, view: number) {
  const rows = Math.max(g.local.to - g.local.from, g.remote.to - g.remote.from);
  return Math.min(Math.max(0, Math.floor(view) - 2), Math.max(3, Math.floor((view - rows) / 2)) + (g.local.to > g.local.from ? 0 : rows));
}
export type Tone = 'conflict' | 'local' | 'remote' | 'other' | 'off';
/** 領域の色。選んだ後も、どちらを選んだかが残るようにする。off は、使わなかった側 */
export function tone(kind: Kind, choice: Choice, pane: 'local' | 'result' | 'remote'): Tone {
  const c = choice !== 'none' ? choice : kind;
  if (pane === 'result') return c === 'conflict' || c === 'local' || c === 'remote' ? c : 'other';
  return c === 'conflict' || c === pane || c === 'localRemote' || c === 'remoteLocal' ? pane : c === 'both' ? 'other' : 'off';
}
/** 見た目は style.css で共通に決める。行のない領域は g-、ある領域は r- で始まる */
export const regionClass = (g: Region, choice: Choice, pane: 'local' | 'result' | 'remote', s: Span, now: boolean) => `${s.to > s.from ? 'r' : 'g'}-${g.ignored ? 'other' : tone(g.kind, choice, pane)}${now ? ' r-now' : ''}`;
/** 行のない領域は、次の行の上端に線を引いて示す */
export const marked = (s: Span): Span => ({ from: s.from, to: Math.max(s.to, s.from + 1) });
