// マージ作業と比較が編集部品に求めること。文字と Undo の履歴は編集部品が持つ
import type { Choice, Merge, Side } from '../core/merge.ts';
import type { Place } from '../core/track.ts';
import type { Mark } from '../core/words.ts';

/** 領域ごとの操作。take は入れ替え、add は今の中身の後ろに追加、empty は空にする */
export type Action = 'takeLocal' | 'takeRemote' | 'addLocal' | 'addRemote' | 'empty';

export interface ResultEditor {
  /** 選択をまとめて変える。何か所でも、文字が変わらない選択でも、Undo の1段になる */
  choose(ids: readonly number[], c: Choice): void;
  /** 領域の今の中身の後ろに、片側の内容を足す */
  append(id: number, side: Side): void;
  /** 1つの領域だけを、指定した選択と中身にする。Undo の1段になる */
  put(id: number, c: Choice, text: string): void;
  /** 全文と全領域をまとめて入れ替える。Undo の1段になる */
  restore(text: string, places: readonly Place[]): void;
  /** 結果の全文。改行は常に LF */
  text(): string;
  /** 行番号で表した、全領域の今の範囲と選択。id の順に並ぶ */
  states(): readonly Place[];
  /** 文字の位置で表した、全領域の今の範囲と選択 */
  places(): readonly Place[];
  /** 1つの領域の今の中身 */
  piece(id: number): string;
  /** 領域を今の対象として目立たせる。画面は動かさない */
  mark(id: number): void;
  /** 領域を今の対象として目立たせ、見える位置まで動かす */
  reveal(id: number): void;
  /** 利用者の入力を受け付けない状態にする */
  lock(on: boolean): void;
}

/** 比較の進行が編集部品に求めること。左右の文字と、右の Undo の履歴は編集部品が持つ */
export interface CompareEditor {
  /** 右の欄の全文。改行は常に LF */
  right(): string;
  /** 右の欄を text にする。元に戻すの1段になる */
  setRight(text: string): void;
  /** 左右の欄で、今カーソルがある行 */
  cursor(side: Side): number;
  /** 左右の文字はそのままで、違いを m に入れ替える */
  refit(m: Merge): void;
  /** 左右の欄で、行の中の変わった文字を強調する */
  highlight(marks: { local: Mark[]; remote: Mark[] }): void;
  /** 違いを今の対象として目立たせる。画面は動かさない */
  mark(id: number): void;
  /** 違いを今の対象として目立たせ、見える位置まで動かす */
  reveal(id: number): void;
}
