// 理由を言葉で示せる、簡単な競合。選ぶのは利用者で、自動では解かない
import type { Merge } from './merge.ts';
import { spaceOnly } from './words.ts';

/** space は空白だけの違いがある。added は左右が同じ場所に行を足しただけ。どちらでもなければ null */
export function ease(m: Merge, id: number): 'space' | 'added' | null {
  const g = m.regions[id]!; if (g.kind !== 'conflict') return null;
  if (spaceOnly(m, id)) return 'space';
  // 元がないときの base は左右に共通する行なので、足しただけかは分からない
  return !m.noBase && g.base.from === g.base.to ? 'added' : null;
}
