// 競合の行を左右がなぜ変えたかを、どのコミットから調べるかを決める
import type { Merge, Span } from './merge.ts';

export type Rev = 'HEAD' | 'MERGE_HEAD' | 'REBASE_HEAD' | 'CHERRY_PICK_HEAD' | 'REVERT_HEAD';
/** tip の from〜to 行目(1始まり、両端を含む)を変えたコミットを調べる。not に含まれるものは除く。not がなければ tip だけ */
export interface LogQuery { tip: Rev; not: Rev | null; from: number; to: number }
export interface Commit { id: string; subject: string; author: string; date: string }
/** lines は行まで絞れたか。絞れなければ、ファイルを変えたコミット */
export interface Log { lines: boolean; commits: Commit[] }

const APPLIED: Record<string, Rev> = { rebase: 'REBASE_HEAD', 'cherry-pick': 'CHERRY_PICK_HEAD', revert: 'REVERT_HEAD' };

/** 消した側には行がないので、前後の行を含めて調べる */
function range(lines: string[], { from, to }: Span) {
  const count = lines.length - (lines[lines.length - 1] === '' ? 1 : 0);
  if (to > from && from < count) return { from: from + 1, to: Math.min(to, count) };
  const at = Math.max(1, Math.min(from, count));
  return { from: at, to: Math.max(at, Math.min(from + 1, count)) };
}

export function queries(op: string, m: Merge, id: number): { local: LogQuery; remote: LogQuery } | null {
  const g = m.regions[id]!, l = range(m.local, g.local), r = range(m.remote, g.remote);
  if (op === 'merge') return { local: { tip: 'HEAD', not: 'MERGE_HEAD', ...l }, remote: { tip: 'MERGE_HEAD', not: 'HEAD', ...r } };
  const applied = APPLIED[op];
  return applied ? { local: { tip: 'HEAD', not: applied, ...l }, remote: { tip: applied, not: null, ...r } } : null;
}
