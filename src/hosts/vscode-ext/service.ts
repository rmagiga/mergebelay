// 1つの競合ファイルについて、画面の求めに応える。VS Code には触れないので、そのままテストできる
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FoundDraft } from '../../app/host.ts';
import type { LogQuery } from '../../core/reason.ts';
import * as git from './git.ts';

/** これより古い途中保存は、起動したときに消す */
const KEEP = 14 * 24 * 60 * 60 * 1000;
/** 自分が作る名前のファイルだけを対象にする */
const OURS = /^[0-9a-f]{16}-[0-9a-f]{64}\.json(\.tmp)?$/;

export function sweep(dir: string, now: number) {
  let names: string[]; try { names = readdirSync(dir); } catch { return; }
  for (const n of names) if (OURS.test(n) && now - statSync(join(dir, n)).mtimeMs > KEEP) unlinkSync(join(dir, n));
}

export type Service = Awaited<ReturnType<typeof openConflict>>;

export async function openConflict(file: string, { drafts }: { drafts: string }) {
  const conflict = await git.read(file);
  /** 開いた時か、最後に保存した出力先の中身 */
  let seen = readFileSync(file);
  const unchanged = () => { const now = readFileSync(file); return now.length === seen.length && now.every((b, i) => b === seen[i]); };
  const head = createHash('sha256').update(process.platform === 'win32' ? file.toLowerCase() : file).digest('hex').slice(0, 16) + '-';
  const draft = (key: string) => { if (!/^[0-9a-f]{64}$/.test(key)) throw Error('bad draft key'); return join(drafts, `${head}${key}.json`); };
  const mine = () => { try { return readdirSync(drafts).filter(n => n.startsWith(head) && n.endsWith('.json')).map(n => join(drafts, n)); } catch { return []; } };
  return {
    async open() { const { base, local, remote, name } = conflict; return { base, local, remote, name }; },
    gitState: () => git.state(conflict.top, new TextDecoder().decode(seen)),
    // 次に開くファイルは、git mergetool と違って決まっていない
    async unmerged() { return null; },
    commits: (query: LogQuery) => git.log(conflict.dir, conflict.name, query),
    async findDraft(key: string): Promise<FoundDraft> {
      const own = draft(key), older = mine().filter(p => p !== own).map(p => statSync(p).mtimeMs);
      let text: string | null = null; try { text = readFileSync(own, 'utf8'); } catch { /* まだない */ }
      return { text, older: older.length ? Math.floor(Math.max(...older)) : null };
    },
    async writeDraft(key: string, text: string) {
      const own = draft(key); mkdirSync(drafts, { recursive: true });
      // 書きかけを読まないように、名前の変更で完成させる
      writeFileSync(own + '.tmp', text); renameSync(own + '.tmp', own);
    },
    async clearDrafts(keep: string | null) {
      const own = keep === null ? null : draft(keep);
      for (const p of mine()) if (p !== own) unlinkSync(p);
    },
    async save(bytes: Uint8Array, overwrite: boolean): Promise<'saved' | 'changed'> {
      if (!overwrite && !unchanged()) return 'changed';
      writeFileSync(file, bytes); seen = readFileSync(file);
      return 'saved';
    },
    async finish(how: 'resolved' | 'cancelled') { if (how === 'resolved') await git.add(conflict.top, conflict.path); },
  };
}
