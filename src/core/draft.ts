// 途中保存と、競合ごとの判断の履歴。画面にもファイルにも触れない
import { block } from './choice.ts';
import type { Choice, Merge } from './merge.ts';
import type { Place } from './track.ts';

/** ある領域の、ある時点の選択と中身。typed は、選択を変えずに手で編集したもの */
export interface Entry { region: number; choice: Choice; text: string; at: number; typed: boolean }
export interface Draft { at: number; text: string; places: Place[]; current: number; confirmed: string[]; history: Entry[]; memos?: Memo[] }
/** 競合に書き残したメモ。領域の id と文章 */
export type Memo = [region: number, text: string];

const CHOICES: readonly Choice[] = ['none', 'local', 'remote', 'localRemote', 'remoteLocal', 'base', 'edited', 'empty'];
const MAX_ENTRIES = 300, MAX_CHARS = 2_000_000;
/** 保存の形や領域の分け方を変えたら増やす。古い途中保存を誤って読まないため */
const VERSION = 1;

/** 元のファイルの指紋。どれか1つでも変わるか、領域の分け方が変われば、別の値になる */
export async function inputsKey(files: readonly Uint8Array[], m: Merge): Promise<string> {
  const head = new TextEncoder().encode(JSON.stringify([VERSION, files.map(f => f.length), m.regions.map(g => [g.kind, g.base, g.local, g.remote])]));
  const all = new Uint8Array(files.reduce((n, f) => n + f.length, head.length)); let at = 0;
  for (const f of [head, ...files]) { all.set(f, at); at += f.length; }
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', all))].map(x => x.toString(16).padStart(2, '0')).join('');
}

export const pack = (d: Draft) => JSON.stringify({ ...d, v: VERSION, places: d.places.map(p => [p.from, p.to, p.choice]) });

/** 壊れている途中保存は、一部だけ使うと誤った結果になるので、全体を使わない */
export function unpack(json: string, m: Merge): Draft | null {
  try {
    const d = JSON.parse(json), n = m.regions.length, whole = (x: unknown): x is number => Number.isInteger(x), choice = (x: unknown) => CHOICES.includes(x as Choice);
    if (d.v !== VERSION || !Number.isFinite(d.at) || typeof d.text !== 'string' || !whole(d.current) || d.current < -1 || d.current >= n || !Array.isArray(d.places) || d.places.length !== n) return null;
    let end = 0; const places: Place[] = [];
    for (const [id, [from, to, c]] of d.places.entries()) {
      if (!whole(from) || !whole(to) || from < end || to < from || to > d.text.length || !choice(c)) return null;
      places.push({ id, from, to, choice: c }); end = to;
    }
    if (!Array.isArray(d.confirmed) || !d.confirmed.every((x: unknown) => typeof x === 'string') || !Array.isArray(d.history)) return null;
    const history: Entry[] = [];
    for (const { region, choice: c, text, at, typed } of d.history) {
      if (!whole(region) || region < 0 || region >= n || !choice(c) || typeof text !== 'string' || !Number.isFinite(at) || typeof typed !== 'boolean') return null;
      history.push({ region, choice: c, text, at, typed });
    }
    // メモのない版で書いた途中保存も、そのまま使う
    const memos: Memo[] = [];
    for (const [region, text] of d.memos ?? []) {
      if (!whole(region) || region < 0 || region >= n || typeof text !== 'string') return null;
      memos.push([region, text]);
    }
    return { at: d.at, text: d.text, places, current: d.current, confirmed: d.confirmed, history, ...(memos.length ? { memos } : {}) };
  } catch { return null; }
}

/** 競合ごとの判断の記録。新しいものほど後ろに並ぶ */
export class History {
  entries: Entry[] = [];
  private now: { choice: Choice; text: string }[];
  private readonly first: { choice: Choice; text: string }[];
  constructor(m: Merge) {
    this.first = m.regions.map(g => ({ choice: 'none', text: block(m.result, g.result.from, g.result.to) }));
    this.now = [...this.first];
  }
  /** 前回から変わった領域だけを記録する */
  record(text: string, places: readonly Place[], at: number) {
    for (const p of places) {
      const was = this.now[p.id]!, body = text.slice(p.from, p.to);
      if (was.choice === p.choice && was.text === body) continue;
      const typed = was.choice === p.choice, first = this.first[p.id]!, last = this.entries.findLast(e => e.region === p.id);
      this.now[p.id] = { choice: p.choice, text: body };
      // 続けて打った文字は、最後の形だけを残す。最初の状態に戻したときは、戻す前の形を残す
      const drop = typed && body !== first.text && last?.typed && last.choice === was.choice && last.text === was.text ? last : null;
      // 同じ状態に戻ったら、増やさずに新しい時刻へ移す
      this.entries = this.entries.filter(e => e !== drop && !(e.region === p.id && e.choice === p.choice && e.text === body));
      if (p.choice !== first.choice || body !== first.text) this.entries.push({ region: p.id, choice: p.choice, text: body, at, typed });
    }
    let chars = 0, keep = this.entries.length;
    while (keep > 0 && this.entries.length - keep < MAX_ENTRIES && (chars += this.entries[keep - 1]!.text.length) <= MAX_CHARS) keep--;
    if (keep) this.entries = this.entries.slice(keep);
  }
  /** 途中保存から続ける */
  load(d: Draft) { this.entries = [...d.history]; this.now = d.places.map(p => ({ choice: p.choice, text: d.text.slice(p.from, p.to) })); }
  /** 今の状態と同じかどうか */
  current(e: Entry) { const n = this.now[e.region]!; return n.choice === e.choice && n.text === e.text; }
}
