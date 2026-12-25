// 保存前の確認。消えた変更、残った競合の印、自動で取り込んだ所の一覧を受け持つ。画面には触れない
import { findLost, type Lost } from './lost.ts';
import type { Choice, Kind, Merge, Region, Side } from './merge.ts';
import type { Place } from './track.ts';

/** 概観に出す警告の位置。region が -1 のものは残った競合の印で、lost は false */
export interface Spot { region: number; line: number; lost: boolean }
/** 警告1件。同じ領域の同じ側はまとめる。region が -1 のものは、残った競合の印 */
export interface Warning { key: string; region: number; side: Side | null; line: number; lost: Lost[]; text: string }
/** 自動で取り込んだ所を先に確かめたい理由。fewer は行が減る、near は競合の近く */
export type Care = 'fewer' | 'near';
/** 競合との間がこの行数以内なら、近いとみなす(仮の基準) */
const NEAR = 3;
/** 自動で取り込んだ所。text は変わった行の例、before と after は行数 */
export interface Auto { care: Care[]; key: string; region: number; kind: Kind; line: number; choice: Choice; before: number; after: number; text: string }

const BOTH: readonly Side[] = ['local', 'remote'];
/** 利用者が選ばなかった側は、わざと捨てたものなので調べない */
function wanted(g: Region, c: Choice): readonly Side[] {
  switch (c) {
    case 'none': return g.kind === 'conflict' ? [] : BOTH;
    case 'local': return ['local'];
    case 'remote': return ['remote'];
    case 'base': case 'empty': return [];
    default: return BOTH;
  }
}

/** 結果に残った競合の印の行番号。元から書いてある行(説明書の例など)は数えない */
export function findMarkers(m: Merge, result: readonly string[]): number[] {
  const at: number[] = []; let known: Set<string> | null = null, real = false;
  result.forEach((t, i) => {
    if (!/^(<{7}|>{7}|\|{7}|={7})( |$)/.test(t)) return;
    known ??= new Set(m.base);
    if (known.has(t)) return;
    if (t[0] !== '=') real = true;
    at.push(i);
  });
  // ======= は見出しの下線にも使うので、ほかの印があるときだけ数える
  return real ? at : [];
}

export class Review {
  warnings: Warning[] = [];
  autos: Auto[] = [];
  private readonly m: Merge;
  private readonly done = new Set<string>();
  constructor(m: Merge) { this.m = m; }

  /** 今の結果に合わせて調べ直す。states は領域の id の順 */
  update(result: readonly string[], states: readonly Place[]) {
    const { m } = this, body = (id: number) => result.slice(states[id]!.from, states[id]!.to);
    const groups = new Map<string, Warning>();
    for (const x of findLost(m, result, states, g => wanted(g, states[g.id]!.choice))) {
      const k = `${x.region} ${x.side}`; let w = groups.get(k);
      if (!w) groups.set(k, w = { key: '', region: x.region, side: x.side, line: states[x.region]!.from, lost: [], text: '' });
      w.lost.push(x);
    }
    this.warnings = [...groups.values()];
    // 中身も含めるので、確認した後で中身が変われば、未確認に戻る
    for (const w of this.warnings) w.key = JSON.stringify(['警告', w.region, w.side, w.lost.map(x => [x.kind, x.line]), body(w.region)]);
    const seen = new Map<string, number>();
    for (const line of findMarkers(m, result)) {
      const text = result[line]!, n = (seen.get(text) ?? 0) + 1; seen.set(text, n);
      this.warnings.push({ key: JSON.stringify(['印', text, n]), region: -1, side: null, line, lost: [], text });
    }
    const conflicts = m.regions.filter(g => g.kind === 'conflict').map(g => states[g.id]!);
    this.autos = m.regions.filter(g => g.kind !== 'conflict').map(g => {
      const s = states[g.id]!, side = g.kind === 'remote' ? 'remote' : 'local', from = m.base.slice(g.base.from, g.base.to), to = m[side].slice(g[side].from, g[side].to), old = new Set(from);
      const care: Care[] = [];
      if (to.length < from.length) care.push('fewer');
      if (conflicts.some(c => c.from - s.to <= NEAR && s.from - c.to <= NEAR)) care.push('near');
      return {
        care, key: JSON.stringify(['取込', g.id, s.choice, body(g.id)]), region: g.id, kind: g.kind, line: s.from, choice: s.choice, before: from.length, after: to.length,
        text: (to.find(x => x.trim() && !old.has(x)) ?? from.find(x => x.trim()) ?? '').trim(),
      };
      // 理由の多いものを先に出す。同じ数なら、ファイルの順のまま
    }).sort((a, b) => b.care.length - a.care.length);
  }
  /** まだ確認していない警告の位置。調べた後の編集でずれないよう、領域の警告は今の states から取る */
  spots(states: readonly Place[]): Spot[] {
    const at = new Map<string, Spot>();
    for (const w of this.open()) { const lost = w.region >= 0; at.set(lost ? `${w.region}` : w.key, { region: w.region, line: lost ? states[w.region]!.from : w.line, lost }); }
    return [...at.values()];
  }
  /** 途中保存に入れる、確認済みの印 */
  keys() { return [...this.done]; }
  confirmed(key: string) { return this.done.has(key); }
  confirm(keys: readonly string[], on = true) { for (const k of keys) if (on) this.done.add(k); else this.done.delete(k); }
  /** まだ確認していない警告 */
  open(side?: Side) { return this.warnings.filter(w => !this.done.has(w.key) && (!side || w.side === side)); }
  /** まだ確認していない自動の取り込み */
  unseen() { return this.autos.filter(a => !this.done.has(a.key)); }
}
