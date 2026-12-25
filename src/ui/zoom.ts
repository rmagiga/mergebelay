// 3列の下の拡大欄。今の対象の左、結果、右を全幅で縦に並べ、長い行は折り返す。読むだけで、直すのは上の列
import { t } from '../core/messages.ts';
import type { MergeWork } from '../app/merge-work.ts';
import { zoom, type Part } from '../core/zoom.ts';
import { wordMarks } from '../core/words.ts';
import { markSpan, type Adapter } from './adapter.ts';
import { codeBlock, make, type Who } from './parts.ts';

export class Zoom {
  private key = '';
  private readonly root: HTMLElement;
  private readonly work: MergeWork;
  private readonly ad: Adapter;
  private readonly who: Who;
  private readonly loose: () => boolean;
  private sides: { loose: boolean; marks: ReturnType<typeof wordMarks> } | null = null;
  constructor(root: HTMLElement, work: MergeWork, ad: Adapter, who: Who, loose: () => boolean) { this.root = root; this.work = work; this.ad = ad; this.who = who; this.loose = loose; }

  get shown() { return !this.root.hidden; }
  show(on: boolean) { this.root.hidden = !on; this.update(); }

  /** 中身が変わったときだけ描き直す */
  update() {
    if (!this.shown) return;
    const m = this.work.merge, id = this.work.current, loose = this.loose();
    if (this.sides?.loose !== loose) this.sides = { loose, marks: wordMarks(m, loose) };
    const parts = id < 0 ? [] : zoom(m, this.ad.states()[id]!, this.ad.text().split('\n'), this.sides.marks, loose);
    const key = JSON.stringify([id, parts, this.who.names]); if (key === this.key) return; this.key = key;
    const tops = [...this.root.querySelectorAll('section')].map(s => s.scrollTop), same = this.root.dataset.id === String(id); this.root.dataset.id = String(id);
    this.root.replaceChildren(...(parts.length ? parts.map(p => this.part(p)) : [make('div', 'nothing', t.zoom.none)]));
    if (same) this.root.querySelectorAll('section').forEach((s, i) => { s.scrollTop = tops[i] ?? 0; });
  }
  private part(p: Part) {
    const s = make('section', p.pane), lines = p.lines.map(l => l.text);
    s.append(make('div', 'lab', p.pane === 'result' ? t.page.result : this.who.names[p.pane]));
    const pre = codeBlock(lines, this.ad.colors(lines.join('\n')), i => p.lines[i]!.marks.map(k => markSpan(k, lines[i]!)));
    [...pre.children].forEach((row, i) => { (row as HTMLElement).dataset.n = String(p.start + i + 1); });
    if (p.lines.length) s.append(pre); else s.append(make('div', 'nothing', t.zoom.empty));
    if (p.more) s.append(make('div', 'nothing', t.review.more(p.more)));
    return s;
  }
}
