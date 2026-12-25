// git mergetool がこの後に開くファイルを求める

/** パスはリポジトリの先頭から。all は未解決のファイルで、git が並べる順 */
export interface Unmerged { current: string; all: string[] }
export interface Queue extends Unmerged { next: string | null }

export function queue({ current, all }: Unmerged): Queue | null {
  const at = all.indexOf(current);
  return at < 0 || all.length < 2 ? null : { current, all, next: all[at + 1] ?? null };
}
