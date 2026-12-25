// 解決レポート。どの競合をどう解いたかを Markdown にする。画面には触れない
import { t } from '../core/messages.ts';
import type { MergeWork } from '../app/merge-work.ts';
import { chosen, place, type Names } from './wording.ts';

/** 1つの競合に載せる行数の上限。全文はコミットで読める */
const MAX = 20;

/** 内容の中の ``` より長い囲みにする */
function fenced(lines: string[], max = MAX) {
  const fence = '`'.repeat(Math.max(3, ...lines.flatMap(l => (l.match(/`+/g) ?? []).map(x => x.length + 1))));
  return [fence, ...lines.slice(0, max), fence, ...(lines.length > max ? [t.review.andMore(lines.length - max)] : [])];
}

/** 引き継ぎは中身を読んで決めてもらうので、解決レポートより長く載せる */
const WHOLE = 200;

/** 何の作業の、どのファイルか */
function head(work: MergeWork) {
  const c = work.context, out: string[] = [];
  if (c) out.push(`- ${t.report.work(t.git.operation(c.remote.name, c.local.name, c.op))}`);
  if (work.file) out.push(`- ${t.report.file(work.file)}`);
  return out;
}

/** 左右の変更理由 */
async function changes(work: MergeWork, names: Names, id: number) {
  const r = await work.reasons(id);
  return r ? (['local', 'remote'] as const).map(side => {
    const log = r[side], said = !log ? t.reason.failed : !log.commits.length ? t.reason.none : log.commits.map(k => t.report.commit(k.subject, t.reason.by(k.author, k.date, k.id))).join(t.report.and);
    return `- ${t.changed(names[side])}: ${said}`;
  }) : [];
}

/** 同時に調べる競合の数。1つにつき git を2つ動かすので、多いと途中保存などを待たせる */
const LANES = 3;
/** 全部の競合の変更理由を、ids の順に返す */
async function allChanges(work: MergeWork, names: Names, ids: readonly number[]) {
  const out: string[][] = []; let next = 0;
  const lane = async () => { while (next < ids.length) { const i = next++; out[i] = await changes(work, names, ids[i]!); } };
  await Promise.all(Array.from({ length: LANES }, lane)); return out;
}

// 続きの行は字下げして、メモの中の箇条書きなども同じ項目に収める
const noted = (memo: string) => `- ${t.report.memo(memo.replace(/\n(?=.)/g, '\n  '))}`;

/** 自分で決められない競合を、決められる人に渡す文章。受け取る人は、この道具がなくても読める */
export async function handoff(work: MergeWork, names: Names): Promise<string> {
  const ids = work.rest(), m = work.merge, out = [`# ${t.handoff.title}`, '', ...head(work), `- ${t.handoff.open(ids.length)}`, ''];
  const why = await allChanges(work, names, ids);
  for (const [i, id] of ids.entries()) {
    const x = work.look(id), g = m.regions[id]!;
    out.push(`## ${t.conflict(x.at)}: ${t.handoff.at(work.startOf(id) + 1)}`, '');
    const memo = work.memo(id).trim(), list = [...(memo ? [noted(memo)] : []), ...why[i]!];
    if (list.length) out.push(...list, '');
    const part = (title: string, lines: string[]) => out.push(`### ${title}`, '', ...(lines.length ? fenced(lines, WHOLE) : [t.review.blank]), '');
    for (const [name, lines, s] of [[t.base, m.base, g.base], [names.local, m.local, g.local], [names.remote, m.remote, g.remote]] as const) {
      if (name === t.base && m.noBase) continue;
      part(s.to > s.from ? t.handoff.lines(name, s.from + 1, s.to) : name, lines.slice(s.from, s.to));
    }
    if (x.touched) part(t.handoff.edited, work.content(id).replace(/\n$/, '').split('\n'));
  }
  return out.join('\n');
}

export async function report(work: MergeWork, names: Names): Promise<string> {
  work.check();
  const all = work.conflicts.length, out = [`# ${t.report.title}`, ''];
  out.push(...head(work));
  out.push(`- ${all ? t.remaining(all, work.rest().length) : t.noConflicts}`, `- ${t.report.autos(work.review.autos.length)}`, '');
  const why = await allChanges(work, names, work.conflicts);
  for (const [i, id] of work.conflicts.entries()) {
    const x = work.look(id), solved = x.state === 'done';
    out.push(`## ${t.conflict(x.at)}: ${solved ? `✓ ${chosen(x.choice, names)}${x.touched ? t.sep + t.edited : ''}` : t.open}`, '');
    const memo = work.memo(id).trim();
    if (memo) out.push(noted(memo), ...(why[i]!.length ? [] : ['']));
    if (why[i]!.length) out.push(...why[i]!, '');
    if (solved) { const text = work.content(id).replace(/\n$/, ''); out.push(...(text ? fenced(text.split('\n')) : [t.review.blank]), ''); }
  }
  const open = work.review.open();
  if (open.length) {
    out.push(`## ${t.report.warnings(open.length)}`, '');
    for (const w of open) {
      if (w.region < 0) { out.push(`- ${t.review.line(w.line + 1)}: ${w.text}`); continue; }
      for (const kind of ['added', 'removed'] as const) {
        const lost = w.lost.filter(x => x.kind === kind); if (!lost.length) continue;
        out.push(`- ${place(work.look(w.region))}: ${t.review[kind](names[w.side!])}`, ...lost.slice(0, 3).map(x => `  - ${x.text.trim()}`));
        if (lost.length > 3) out.push(`  - ${t.review.more(lost.length - 3)}`);
      }
    }
    out.push('');
  }
  return out.join('\n');
}
