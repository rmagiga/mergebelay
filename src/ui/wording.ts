// 画面に出す言葉と、文字の塗り分けの計算。画面には触れない
import { t } from '../core/messages.ts';
import type { Look } from '../app/merge-work.ts';
import type { Choice, Side } from '../core/merge.ts';

export type Names = Record<Side, string>;
export interface Paint { from: number; to: number; cls: string }

export const chosen = (c: Choice, n: Names) => ({
  none: '', local: t.take(n.local), remote: t.take(n.remote), localRemote: t.both(n.local), remoteLocal: t.both(n.remote),
  base: t.base, empty: t.emptied, edited: t.editedContent,
})[c];

/** どこのことかを、帯と同じ番号で示す */
export const place = (x: Look) => x.at ? t.conflict(x.at) : t.auto;

/** その領域の状態を1行で表す */
export function headline(x: Look, n: Names): string {
  const how = x.choice === 'none' ? '' : `✓ ${chosen(x.choice, n)}`, more = x.touched && x.state === 'done' ? t.sep + t.edited : '';
  if (x.at) return `${t.position(x.at, x.all)}${t.gap}${how || t.open}${more}`;
  return `${place(x)}${t.gap}${how || (x.kind === 'both' ? t.sameChange : t.changed(n[x.kind as Side]))}${more}`;
}

/** 重なりのある塗り分けを、前から順に並ぶ切れ端にする */
export function segments(text: string, paints: readonly Paint[]): { text: string; cls: string }[] {
  const real = paints.filter(p => p.to > p.from), cuts = [...new Set([0, text.length, ...real.flatMap(p => [p.from, p.to])])].filter(x => x >= 0 && x <= text.length).sort((a, b) => a - b);
  return cuts.slice(1).map((to, i) => ({ text: text.slice(cuts[i]!, to), cls: real.filter(p => p.from <= cuts[i]! && p.to >= to).map(p => p.cls).join(' ') }));
}

/** キーの書き方を OS に合わせる。やり直すは、macOS では別のキーになる */
export function keyText(k: string, mac: boolean) {
  if (!mac) return k;
  if (k === 'Ctrl+Y') return '⇧⌘Z';
  return k.replace('Ctrl+', '⌘').replace('Alt+', '⌥').replace('Shift+', '⇧');
}

/** 比較の件数。shown は除外していない違いの番号 */
export function tally(count: number, shown: readonly number[], now: number): string {
  const skipped = count - shown.length;
  return (!count ? t.identical : shown.length ? t.compare.position(shown.indexOf(now) + 1, shown.length) : t.compare.none) + (skipped ? t.compare.skipped(skipped) : '');
}
