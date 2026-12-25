// コードの上に固定して出す、今の対象の帯。状態と、次にすることを1行で出す。選ぶボタンは gutter.ts にある
import { composed } from '../core/choice.ts';
import { t } from '../core/messages.ts';
import type { Look, MergeWork, Reasons } from '../app/merge-work.ts';
import { ease } from '../core/easy.ts';
import { spaceOnly } from '../core/words.ts';
import { mergeMoves, movedAt, type Moves } from '../core/moves.ts';
import { currentKeys, shown } from './keyset.ts';
import { button, codeBlock, keepFocus, make, toggle, type Who } from './parts.ts';
import { headline, type Paint } from './wording.ts';

/** 画面の枠に頼むこと */
export interface Ask { colors(text: string): Paint[]; focus(): void; loose(): boolean; setLoose(on: boolean): void; stacked(): boolean; setStacked(on: boolean): void; viewButton(): HTMLElement }

export class ConflictBar {
  /** 元の内容を出している領域 */
  private origin = -1;
  /** 行を選ぶ欄を出している領域と、選んだ行 */
  private picking = -1;
  private picked = { local: new Set<number>(), remote: new Set<number>(), remoteFirst: false };
  /** メモを書く欄を出している領域 */
  private noting = -1;
  /** 変更理由を出している領域と、調べた結果。調べ終えるまでは null */
  private why = -1;
  private readonly found = new Map<number, Reasons>();
  private key = '';
  private readonly moves: Moves;
  private readonly root: HTMLElement;
  private readonly work: MergeWork;
  private readonly who: Who;
  private readonly ask: Ask;
  constructor(root: HTMLElement, work: MergeWork, who: Who, ask: Ask) { this.root = root; this.work = work; this.who = who; this.ask = ask; this.moves = mergeMoves(work.merge); }

  /** 行を選ぶ欄を開く。帯が狭いので、入口は「ほか」のメニューに置く */
  openLines(id: number) {
    this.picking = id; this.picked = { local: new Set(), remote: new Set(), remoteFirst: false }; this.update();
    this.root.querySelector<HTMLElement>('.pick input')?.focus();
  }
  private closeLines() { this.picking = -1; this.update(); this.ask.focus(); }
  /** 変わったときだけ描き直す */
  update() {
    const id = this.work.current, l = id < 0 ? null : this.work.look(id);
    const key = JSON.stringify([id, l, this.who, this.origin, this.why, this.found.has(id), id >= 0 && this.work.explains(id), id >= 0 && this.noting !== id && this.work.memo(id), this.ask.loose(), this.ask.stacked(), currentKeys(), this.noting, this.picking]); if (key === this.key) return; this.key = key;
    this.root.className = l?.state ?? '';
    keepFocus(this.root, () => this.root.replaceChildren(...(l ? [this.bar(id, l), ...(this.why === id ? [this.reasons(id)] : []), ...(this.origin === id ? [this.base(id)] : []), ...(this.picking === id && l.kind === 'conflict' ? [this.pick(id)] : []), ...(this.noting === id && l.kind === 'conflict' ? [this.memo(id)] : [])] : [this.idle()])), () => this.ask.focus());
  }
  /** 競合がないときの帯 */
  private idle() {
    const bar = make('div', 'bar');
    bar.append(make('span', 'hint', this.work.merge.regions.length ? t.onlyAuto(shown('stepNext')) : t.identical));
    if (this.work.merge.regions.length) bar.append(this.layout(), this.space());
    bar.append(this.ask.viewButton());
    return bar;
  }
  private layout() {
    const on = this.ask.stacked(); return toggle('stack', t.layout.stack, t.layout.title, on, () => { this.ask.setStacked(!on); this.update(); });
  }
  private space() {
    const on = this.ask.loose(); return toggle('space', t.space.ignore, t.space.title, on, () => { this.ask.setLoose(!on); this.update(); });
  }
  private bar(id: number, l: Look) {
    const bar = make('div', 'bar'), blank = spaceOnly(this.work.merge, id), note = !blank ? '' : blank === 'between' ? t.space.between : t.space.side(this.who.names[blank]), todo = t.hint[l.state === 'open' && this.ask.stacked() ? 'openStacked' : l.state];
    const added = ease(this.work.merge, id) === 'added', hint = !added ? note + todo : l.state === 'open' ? t.easy.addedOpen : t.easy.added + todo;
    // 移ったまとまりに関わる所は、次の操作より先に知らせる
    const x = movedAt(this.work.merge, this.moves, id), moved = x && t.moved[x.out ? 'out' : 'in'](this.who.names[x.side], `${x.base.from + 1}-${x.base.to}`, `${x.to.from + 1}-${x.to.to}`);
    bar.append(make('span', 'state', headline(l, this.who.names)), make('span', 'hint', moved ?? hint));
    (bar.lastChild as HTMLElement).title = moved ? `${moved} ${hint}` : hint;
    bar.append(this.layout(), this.space());
    if (this.work.explains(id)) bar.append(button('why', this.why === id ? t.reason.hide : t.reason.show, '', () => this.explain(id)));
    if (!this.work.merge.noBase) bar.append(button('base', this.origin === id ? t.hideBase : t.showBase, '', () => { this.origin = this.origin === id ? -1 : id; this.update(); }));
    if (l.kind === 'conflict') bar.append(this.memoButton(id));
    bar.append(this.ask.viewButton());
    return bar;
  }
  private memoButton(id: number) {
    const b = button('memo', '', '', () => {
      this.noting = this.noting === id ? -1 : id; this.update();
      if (this.noting === id) this.root.querySelector('textarea')!.focus(); else this.ask.focus();
    });
    this.name(b, id); return b;
  }
  /** ボタンの言葉で、メモがあるかを示す */
  private name(b: HTMLElement, id: number) {
    const text = this.work.memo(id), open = this.noting === id;
    b.firstChild!.textContent = open ? t.memo.hide : text ? t.memo.has : t.memo.show;
    b.title = text; b.classList.toggle('on', open || !!text); b.setAttribute('aria-expanded', String(open));
  }
  private memo(id: number) {
    const d = make('div', 'memo'), label = make('label', 'lab', t.memo.label), a = make('textarea') as HTMLTextAreaElement;
    a.dataset.do = 'memotext'; a.rows = 3; a.maxLength = 1000; a.placeholder = t.memo.hint; a.value = this.work.memo(id);
    a.oninput = () => { this.work.setMemo(id, a.value); const b = this.root.querySelector<HTMLElement>('[data-do=memo]'); if (b) this.name(b, id); };
    a.onkeydown = e => { if (e.key !== 'Escape' || e.isComposing) return; e.preventDefault(); this.noting = -1; this.update(); this.ask.focus(); };
    label.append(a); d.append(label); return d;
  }
  private explain(id: number) {
    this.why = this.why === id ? -1 : id; this.update();
    if (this.why === id && !this.found.has(id)) void this.work.reasons(id).then(r => { if (r) this.found.set(id, r); this.update(); });
  }
  /** 左右の理由を並べる */
  private reasons(id: number) {
    const d = make('div', 'why'), r = this.found.get(id);
    for (const side of ['local', 'remote'] as const) {
      const s = make('section', side), log = r?.[side]; s.append(make('div', 'lab', t.changed(this.who.names[side])));
      if (!log?.commits.length) s.append(make('div', 'nothing', !r ? t.reason.loading : log ? t.reason.none : t.reason.failed));
      else {
        if (!log.lines) s.append(make('div', 'nothing', t.reason.whole));
        const list = make('ul', '');
        for (const c of log.commits) { const li = make('li', ''); li.append(make('b', '', c.subject), make('small', '', t.reason.by(c.author, c.date, c.id))); list.append(li); }
        s.append(list);
      }
      d.append(s);
    }
    return d;
  }
  /** 左右の行に印を付けて、結果に入る内容を見ながら組み立てる */
  private pick(id: number) {
    const m = this.work.merge, g = m.regions[id]!, d = make('div', 'pick'), sides = make('div', 'sides'), preview = make('div', 'preview'), p = this.picked;
    const text = () => composed(m, id, p.local, p.remote, p.remoteFirst);
    const put = button('compose', t.compose.put, '', () => { const x = text(); this.picking = -1; this.work.compose(id, x); this.update(); this.ask.focus(); }) as HTMLButtonElement;
    const show = () => {
      const x = text(); put.disabled = !x;
      preview.replaceChildren(make('div', 'lab', t.compose.result), x ? this.code(x.slice(0, -1).split('\n')) : make('div', 'nothing', t.compose.none));
    };
    const check = (key: string, on: boolean, set: (on: boolean) => void) => {
      const a = document.createElement('input'); a.type = 'checkbox'; a.checked = on; a.dataset.do = key; a.onchange = () => { set(a.checked); show(); }; return a;
    };
    for (const side of ['local', 'remote'] as const) {
      const s = make('section', side), lines = m[side].slice(g[side].from, g[side].to), code = lines.length ? this.code(lines) : make('div', 'nothing', t.review.blank);
      // 行のどこを押しても印が切り替わるように、行全体を label にする
      if (lines.length) [...code.children].forEach((row, i) => {
        const label = make('label', 'ln'); label.append(check(`${side}${i}`, p[side].has(i), on => { if (on) p[side].add(i); else p[side].delete(i); }), ...row.childNodes); row.replaceWith(label);
      });
      s.append(make('div', 'lab', this.who.names[side]), code); sides.append(s);
    }
    const foot = make('div', 'foot'), first = make('label', '');
    first.append(check('remotefirst', p.remoteFirst, on => { p.remoteFirst = on; }), t.compose.first(this.who.names.remote)); foot.append(first, put, button('closelines', t.compose.hide, '', () => this.closeLines()));
    d.onkeydown = e => { if (e.key !== 'Escape' || e.isComposing) return; e.preventDefault(); this.closeLines(); };
    d.append(sides, foot, preview); show(); return d;
  }
  private base(id: number) {
    const m = this.work.merge, g = m.regions[id]!.base, d = make('div', 'origin'); d.append(make('div', 'lab', t.baseTitle));
    d.append(g.to > g.from ? this.code(m.base.slice(g.from, g.to)) : make('div', 'nothing', t.baseEmpty)); return d;
  }
  private code(lines: string[]) { return codeBlock(lines, this.ask.colors(lines.join('\n'))); }
}
