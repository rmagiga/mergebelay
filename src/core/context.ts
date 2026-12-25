// 左右の意味を git の状態から決める。はっきりしないときは推測せず、null を返す
import { t } from './messages.ts';
export interface RawGit { files: Record<string, string>; names: Record<string, string[]> }
/** name はブランチ名やコミット、role はその側の役割 */
export interface Party { name: string; role: string }
export interface Context { op: string; local: Party; remote: Party; note: string }

const short = (sha: string) => sha.slice(0, 8);
const plain = (ref: string) => ref.replace(/^refs\/(heads|remotes|tags)\//, '');
const subject = (t: string | undefined) => (t ?? '').split('\n')[0]!.trim();

export function describe(raw: RawGit): Context | null {
  const f = (k: string) => raw.files[k]?.trim(), has = (k: string) => raw.files[k] !== undefined;
  /** 指しているブランチが1つに決まればその名前、決まらなければコミットの番号 */
  const nameOf = (sha: string, except?: string) => {
    const all = (raw.names[sha] ?? []).filter(x => x !== except), heads = all.filter(x => x.startsWith('refs/heads/')), remotes = all.filter(x => x.startsWith('refs/remotes/'));
    for (const g of [heads, remotes, all]) if (g.length === 1) return plain(g[0]!); else if (g.length) break;
    return short(sha);
  };
  const head = f('HEAD'); if (!head) return null;
  const ref = /^ref: (.+)$/.exec(head)?.[1], here = ref ? (ref.endsWith('/.invalid') ? t.currentBranch : plain(ref)) : nameOf(head);
  const rebase = has('rebase-merge/onto') ? 'rebase-merge' : has('rebase-apply/rebasing') ? 'rebase-apply' : null;
  const picking = f('CHERRY_PICK_HEAD'), merging = f('MERGE_HEAD'), reverting = f('REVERT_HEAD');

  // stash を戻した競合は、出力先の印の名前だけが手がかりになる。ほかの作業の途中なら決めない
  if (/^<<<<<<< Updated upstream$/m.test(raw.files.markers ?? '') && /^>>>>>>> Stashed changes$/m.test(raw.files.markers ?? '')) {
    if (rebase || picking || merging || reverting || has('rebase-apply/applying')) return null;
    return { op: 'stash', local: { name: here, role: t.currentBranch }, remote: { name: 'stash', role: t.git.stashed }, note: '' };
  }

  if (rebase) {
    // リベースの途中で、別のマージや取り込みをしている場合は区別できない
    if (merging || reverting || (picking && picking !== f('REBASE_HEAD'))) return null;
    const mine = f(rebase + '/head-name'), onto = f(rebase + '/onto'); if (!mine || !onto) return null;
    const what = subject(f(rebase === 'rebase-merge' ? 'rebase-merge/message' : 'rebase-apply/final-commit')), branch = mine.startsWith('refs/') ? plain(mine) : t.git.myCommit;
    return { op: 'rebase', local: { name: nameOf(onto, mine), role: t.git.onto }, remote: { name: branch, role: t.git.replay(what) }, note: t.git.rebaseNote };
  }
  if ([picking, merging, reverting].filter(Boolean).length !== 1) {
    if (!picking && !merging && !reverting && has('rebase-apply/applying')) return { op: 'am', local: { name: here, role: t.currentBranch }, remote: { name: t.git.patch, role: t.git.apply(subject(f('rebase-apply/final-commit'))) }, note: '' };
    return null;
  }
  const local = { name: here, role: t.currentBranch }, msg = subject(f('MERGE_MSG'));
  if (picking) return { op: 'cherry-pick', local, remote: { name: short(picking), role: t.git.pick(msg) }, note: '' };
  if (reverting) return { op: 'revert', local, remote: { name: short(reverting), role: t.git.reverted(/^Revert "(.*)"$/.exec(msg)?.[1] ?? '') }, note: '' };
  if (merging!.includes('\n')) return null; // 3つ以上をまとめるマージ
  // 同じコミットを指すブランチが複数あるときは、マージの文に書かれた名前で決める
  const said = /^Merge (?:remote-tracking )?(?:branch|tag) '([^']+)'(?: of (\S+))?/.exec(msg), known = (raw.names[merging!] ?? []).map(plain);
  const name = said && (said[2] || known.includes(said[1]!)) ? said[1]! + (said[2] ? `(${said[2]})` : '') : nameOf(merging!);
  return { op: 'merge', local, remote: { name, role: t.git.merging }, note: '' };
}
