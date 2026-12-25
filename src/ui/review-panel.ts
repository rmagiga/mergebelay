// 「確認」の欄。判断は core/review.ts にあり、ここは表示と操作だけを受け持つ
import { t } from '../core/messages.ts';
import type { Entry, History } from '../core/draft.ts';
import type { Side } from '../core/merge.ts';
import type { Auto, Review, Warning } from '../core/review.ts';
import { shown } from './keyset.ts';
import { make } from './parts.ts';
import { chosen, type Names } from './wording.ts';

export interface Jump { region(id: number): void; line(line: number): void; step(d: 1 | -1): void; place(id: number): string; back(e: Entry): void; report(): Promise<string>; handoff(): Promise<string>; unsolved(): number; memos(): { id: number; text: string }[] }

export class Panel {
  /** 左右の呼び名。ブランチ名が分かったら書き換える */
  who: Names = { local: t.left, remote: t.right };
  private last = '';
  private readonly root: HTMLElement;
  private readonly review: Review;
  private readonly history: History;
  private readonly jump: Jump;
  private readonly confirm: (keys: string[], on: boolean) => void;
  constructor(root: HTMLElement, review: Review, history: History, jump: Jump, confirm: (keys: string[], on: boolean) => void) { this.root = root; this.review = review; this.history = history; this.jump = jump; this.confirm = confirm; }

  get shown() { return !this.root.hidden; }
  show(on: boolean) { this.root.hidden = !on; if (on) this.render(); }

  /** 内容が変わったときだけ作り直し、スクロールの位置とフォーカスは保つ */
  render() {
    if (!this.shown) return;
    const { warnings, autos } = this.review, seen = (k: string) => this.review.confirmed(k);
    const now = JSON.stringify([this.who, warnings.map(w => [w.key, w.line, seen(w.key)]), autos.map(a => [a.key, a.line, seen(a.key)]), this.history.entries.map(e => [e.region, e.at, this.history.current(e)]), this.jump.memos(), this.jump.unsolved()]);
    if (now === this.last) return;
    this.last = now;
    const tops = [...this.root.querySelectorAll('ul')].map(u => u.scrollTop), focus = (document.activeElement as HTMLElement | null)?.dataset?.key;
    const marks = warnings.filter(w => w.region < 0), lost = warnings.filter(w => w.region >= 0);
    this.root.replaceChildren(...(marks.length ? [this.markers(marks)] : []), this.warnings(lost), this.autos(autos), ...this.memos(), this.past());
    this.root.querySelectorAll('ul').forEach((u, i) => { u.scrollTop = tops[i] ?? 0; });
    if (focus) [...this.root.querySelectorAll<HTMLElement>('[data-key]')].find(x => x.dataset.key === focus)?.focus();
  }

  /** 結果に残った競合の印は、消えた変更と直し方が違うので分ける */
  private markers(list: Warning[]) {
    const n = this.review.open().filter(w => w.region < 0).length;
    return this.section('marker', t.review.markerTitle(n), [], list.map(w => this.row(w.key, w.line, [make('code', '', w.text)], () => this.jump.line(w.line))), '');
  }

  private warnings(list: Warning[]) {
    const open = this.review.open().filter(w => w.region >= 0), bulk: [string, string[]][] = [];
    for (const side of ['local', 'remote'] as const) { const keys = this.review.open(side).map(w => w.key); if (keys.length > 1) bulk.push([t.review.confirmSide(this.who[side], keys.length), keys]); }
    return this.section('warn', t.review.lostTitle(open.length), bulk, list.map(w => {
      const body: HTMLElement[] = [];
      for (const [kind, why] of [['added', t.review.added(this.who[w.side!])], ['removed', t.review.removed(this.who[w.side!])]] as const) {
        const lost = w.lost.filter(x => x.kind === kind); if (!lost.length) continue;
        body.push(make('div', 'why', why)); for (const x of lost.slice(0, 3)) body.push(make('code', '', x.text.trim()));
        if (lost.length > 3) body.push(make('div', 'more', t.review.more(lost.length - 3)));
      }
      return this.row(w.key, w.line, body, () => this.jump.region(w.region));
    }), t.review.lostNone);
  }

  private autos(list: Auto[]) {
    const open = this.review.unseen();
    return this.section('auto', t.review.autoTitle(list.length, open.length), open.length > 1 ? [[t.review.confirmAll, open.map(a => a.key)]] : [], list.map(a => {
      const who = a.kind === 'both' ? t.sameChange : t.changed(this.who[a.kind as Side]), how = !a.before ? t.review.added_(a.after) : !a.after ? t.review.removed_(a.before) : t.review.replaced(a.before, a.after);
      return this.row(a.key, a.line, [make('div', 'why', `${who}${t.sep}${how}${a.choice === 'none' ? '' : t.sep + t.review.changedTo(chosen(a.choice, this.who))}`), make('code', '', a.text), ...(a.care.length ? [make('div', 'care', t.review.care(a.care.map(c => t.review[c]).join(t.sep)))] : [])], () => this.jump.region(a.region));
    }), t.review.autoNone);
  }

  /** メモがあるときだけ出す */
  private memos() {
    const list = this.jump.memos(); if (!list.length) return [];
    return [this.section('memo', t.memo.title(list.length), [], list.map(({ id, text }) => {
      const li = make('li', ''), b = make('button', 'jump'); b.append(make('div', 'why', this.jump.place(id)), make('div', 'text', text.trim())); b.onclick = () => this.jump.region(id);
      li.append(b); return li;
    }), '')];
  }

  private past() {
    const when = (at: number) => { const d = new Date(at), day = d.toDateString() === new Date().toDateString() ? {} : { month: 'numeric', day: 'numeric' } as const; return d.toLocaleString(t.locale, { ...day, hour: '2-digit', minute: '2-digit' }); };
    const rows = this.history.entries.map(e => {
      const li = make('li', ''), now = this.history.current(e), back = make('button', 'b back', now ? t.review.now : t.review.back) as HTMLButtonElement, b = make('button', 'jump'), lines = e.text.split('\n').filter(x => x.trim());
      back.disabled = now; back.title = t.review.backTitle; back.onclick = () => this.jump.back(e);
      b.append(make('span', 'line', when(e.at)), make('div', 'why', `${this.jump.place(e.region)}${t.sep}${e.choice === 'none' ? t.review.editing : chosen(e.choice, this.who)}${e.typed && e.choice !== 'none' && e.choice !== 'edited' ? t.sep + t.edited : ''}`), make('code', '', lines.length ? lines[0]!.trim() + (lines.length > 1 ? t.review.andMore(lines.length - 1) : '') : t.review.blank));
      b.onclick = () => this.jump.region(e.region); li.append(back, b); return li;
    }).reverse();
    return this.section('past', t.review.historyTitle, [], rows, t.review.historyNone);
  }

  private section(id: string, title: string, bulk: [string, string[]][], rows: HTMLElement[], none: string) {
    const s = make('section', id), head = make('div', 'title'), ul = make('ul', ''); head.append(make('b', '', title));
    for (const [text, keys] of bulk) { const b = make('button', 'b bulk', text); b.onclick = () => this.confirm(keys, true); head.append(b); }
    if (id === 'auto' && rows.length) for (const [d, text, key] of [[-1, t.review.prevChange, 'stepPrev'], [1, t.review.nextChange, 'stepNext']] as const) { const b = make('button', 'b bulk', text); b.append(make('kbd', '', shown(key))); b.title = t.review.stepTitle; b.dataset.key = 'step' + d; b.onclick = () => this.jump.step(d); head.append(b); }
    if (id === 'past') head.append(this.copy('report', t.report.copy, t.report.tip, () => this.jump.report()), this.copy('handoff', t.handoff.copy, t.handoff.tip, () => this.jump.handoff(), !this.jump.unsolved()));
    if (rows.length) ul.append(...rows); else ul.append(make('li', 'none', none));
    s.append(head, ul); return s;
  }
  /** 終えると画面が閉じるので、保存の前にいつでも写せるようにする */
  private copy(key: string, label: string, tip: string, text: () => Promise<string>, off = false) {
    const b = make('button', 'b bulk', label) as HTMLButtonElement; b.title = tip; b.dataset.key = key; b.disabled = off;
    b.onclick = async () => {
      let said = t.report.copied;
      try { await navigator.clipboard.writeText(await text()); } catch (e) { console.error(e); said = t.report.failed; }
      // 調べ直しで欄を作り直すので、今あるボタンに出す
      const now = () => this.root.querySelector<HTMLElement>(`[data-key=${key}]`);
      if (now()) now()!.textContent = said;
      setTimeout(() => { if (now()) now()!.textContent = label; }, 2000);
    };
    return b;
  }
  private row(key: string, line: number, body: HTMLElement[], go: () => void) {
    const li = make('li', this.review.confirmed(key) ? 'seen' : ''), label = make('label', ''), box = make('input', '') as HTMLInputElement, b = make('button', 'jump');
    box.type = 'checkbox'; box.checked = this.review.confirmed(key); box.dataset.key = key; box.onchange = () => this.confirm([key], box.checked);
    label.append(box); label.title = t.review.confirm; box.setAttribute('aria-label', t.review.confirm); b.append(make('span', 'line', t.review.line(line + 1)), ...body); b.onclick = go;
    li.append(label, b); return li;
  }
}
