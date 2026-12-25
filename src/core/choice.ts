// 選択から、領域に入れる文字を決める
import type { Choice, Merge } from './merge.ts';

/** 行範囲を、末尾の改行まで含む文字列にする */
export const block = (lines: string[], from: number, to: number) => lines.slice(from, to).map(x => x + '\n').join('');
/** 左右から選んだ行だけを並べた文字。local と remote は、その領域の中の何行目か(0 から) */
export function composed(m: Merge, id: number, local: ReadonlySet<number>, remote: ReadonlySet<number>, remoteFirst: boolean) {
  const g = m.regions[id]!, of = (lines: string[], from: number, to: number, on: ReadonlySet<number>) => lines.slice(from, to).filter((_, i) => on.has(i)).map(x => x + '\n').join('');
  const l = of(m.local, g.local.from, g.local.to, local), r = of(m.remote, g.remote.from, g.remote.to, remote);
  return remoteFirst ? r + l : l + r;
}
/** 選択に応じて領域に入れる文字。null は今の文字のまま */
export function replacement(m: Merge, id: number, c: Choice): string | null {
  const g = m.regions[id]!, local = block(m.local, g.local.from, g.local.to), remote = block(m.remote, g.remote.from, g.remote.to);
  switch (c) {
    case 'local': return local;
    case 'remote': return remote;
    case 'localRemote': return local + remote;
    case 'remoteLocal': return remote + local;
    case 'base': return block(m.base, g.base.from, g.base.to);
    case 'none': return block(m.result, g.result.from, g.result.to);
    case 'empty': return '';
    case 'edited': return null;
  }
}
