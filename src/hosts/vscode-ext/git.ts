// 競合の読み込みと、左右の名前や変更理由のための git の呼び出し。単体アプリの src-tauri/src/git.rs と同じことをする
import { execFile } from 'node:child_process';
import { readFileSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type { RawGit } from '../../core/context.ts';
import { t } from '../../core/messages.ts';
import type { Log, LogQuery } from '../../core/reason.ts';

const run = (cwd: string, ...args: string[]) => new Promise<string>((ok, ng) => {
  // 呼び出し元が指すリポジトリに左右されないようにする。パスは文字のとおりに扱う
  const env = { ...process.env, GIT_LITERAL_PATHSPECS: '1' } as Record<string, string | undefined>; delete env.GIT_DIR; delete env.GIT_WORK_TREE;
  execFile('git', ['--no-pager', ...args], { cwd, env, encoding: 'utf8', maxBuffer: 1 << 24, windowsHide: true }, (error, stdout) => error ? ng(error) : ok(stdout));
});
const text = (file: string) => { try { return readFileSync(file, 'utf8'); } catch { return null; } };

export interface Conflict { top: string; path: string; dir: string; name: string; base: Uint8Array; local: Uint8Array; remote: Uint8Array }

/** git mergetool と同じ方法で取り出す。改行の変換も作業ツリーと同じになる */
export async function read(file: string): Promise<Conflict> {
  const dir = dirname(file), name = basename(file);
  const [up, prefix] = (await run(dir, 'rev-parse', '--show-cdup', '--show-prefix')).split('\n');
  const top = resolve(dir, up || '.'), path = prefix + name;
  if (!await run(top, 'ls-files', '-u', '--', path)) throw Error(t.vscode.notConflict);
  // 一時ファイルは分岐前・左・右の順で、ないものは「.」になる
  const temps = (await run(top, 'checkout-index', '--temp', '--stage=all', '--', path)).split('\t')[0]!.split(' ');
  const [base, local, remote] = temps.map(n => {
    if (n === '.') return null;
    const f = join(top, n), bytes = new Uint8Array(readFileSync(f)); unlinkSync(f); return bytes;
  });
  if (!local || !remote) throw Error(t.vscode.oneSide);
  return { top, path, dir, name, base: base ?? new Uint8Array(), local, remote };
}

const FILES = [
  'HEAD', 'MERGE_HEAD', 'MERGE_MSG', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'REBASE_HEAD',
  'rebase-merge/head-name', 'rebase-merge/onto', 'rebase-merge/message',
  'rebase-apply/head-name', 'rebase-apply/onto', 'rebase-apply/rebasing', 'rebase-apply/applying', 'rebase-apply/final-commit',
];

/** merged は出力先の中身 */
export async function state(top: string, merged: string): Promise<RawGit> {
  const gitDir = (await run(top, 'rev-parse', '--absolute-git-dir')).trim(), raw: RawGit = { files: {}, names: {} };
  for (const f of FILES) { const body = text(join(gitDir, f)); if (body !== null) raw.files[f] = body; }
  // stash を戻した競合は git のフォルダに跡が残らないので、出力先に残る印の名前を渡す
  const marks = [...new Set(merged.split(/\r?\n/).filter(l => l.startsWith('<<<<<<< ') || l.startsWith('>>>>>>> ')))].sort();
  if (marks.length) raw.files.markers = marks.map(l => l + '\n').join('');
  for (const f of ['HEAD', 'MERGE_HEAD', 'rebase-merge/onto', 'rebase-apply/onto']) {
    for (const sha of (raw.files[f] ?? '').split(/\r?\n/).filter(l => /^[0-9a-f]{40,}$/.test(l))) {
      const refs = await run(top, 'for-each-ref', '--points-at', sha, '--format=%(refname)', 'refs/heads', 'refs/remotes', 'refs/tags');
      raw.names[sha] = refs.split('\n').filter(r => r && !r.endsWith('/HEAD'));
    }
  }
  return raw;
}

const REVS = ['HEAD', 'MERGE_HEAD', 'REBASE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD'];

/** git に渡す版の名前は、決まったものに限る */
export async function log(dir: string, name: string, { tip, not, from, to }: LogQuery): Promise<Log | null> {
  if (!REVS.includes(tip) || (not !== null && !REVS.includes(not)) || !Number.isInteger(from) || !Number.isInteger(to)) return null;
  const revs = not === null ? [`${tip}^!`] : [tip, `^${not}`];
  const find = async (...extra: string[]) => {
    // リポジトリの設定で、ほかのプログラムが動かないようにする
    const out = await run(dir, 'log', '--no-show-signature', '--no-textconv', '--no-ext-diff', '--no-patch', '--encoding=UTF-8', '--date=short', '--format=%x01%h%x1f%an%x1f%ad%x1f%s', '-n', '5', ...extra).catch(() => null);
    return out === null ? null : out.split('\n').filter(l => l.startsWith('\x01')).map(l => {
      const [id, author, date, ...subject] = l.slice(1).split('\x1f'); return { id: id!, author: author!, date: date!, subject: subject.join('\x1f') };
    });
  };
  const lines = await find(`-L${from},${to}:${name}`, ...revs);
  if (lines?.length) return { lines: true, commits: lines };
  const whole = await find(...revs, '--', name);
  return whole && { lines: false, commits: whole };
}

export const add = async (top: string, path: string) => { await run(top, 'add', '--', path); };
