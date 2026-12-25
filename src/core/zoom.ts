// 拡大欄に出す、今の対象の左、結果、右の行
import type { Merge, Span } from './merge.ts';
import { resultMarks, type Mark } from './words.ts';

/** これより長い所は、先頭だけを出す。拡大欄は見えていない行も描くため */
export const ZOOM_LINES = 300;
/** start はファイルの中の先頭の行。more は出していない行数。marks の line は使わない */
export interface Part { pane: 'local' | 'result' | 'remote'; start: number; lines: { text: string; marks: Mark[] }[]; more: number }

/** now は結果の中の今の範囲、result は結果の全文、sides は左右のファイル全体の印 */
export function zoom(m: Merge, now: Span & { id: number }, result: readonly string[], sides: { local: Mark[]; remote: Mark[] }, loose = false): Part[] {
  const g = m.regions[now.id]!;
  const part = (pane: Part['pane'], all: readonly string[], s: Span, marks: Mark[]): Part => ({
    pane, start: s.from, more: Math.max(0, s.to - s.from - ZOOM_LINES),
    lines: all.slice(s.from, Math.min(s.to, s.from + ZOOM_LINES)).map((text, i) => ({ text, marks: marks.filter(k => k.line === s.from + i) })),
  });
  return [part('local', m.local, g.local, sides.local), part('result', result, now, resultMarks(m, [now], result, loose)), part('remote', m.remote, g.remote, sides.remote)];
}
