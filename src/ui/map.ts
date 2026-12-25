// 右端の、全体の地図。領域と確認していない警告の場所を示し、押すとそこへ移る
import { t } from '../core/messages.ts';
import type { MergeWork } from '../app/merge-work.ts';
import type { Adapter } from './adapter.ts';

export class OverviewMap {
  private readonly host: HTMLElement;
  private readonly work: MergeWork;
  private readonly ad: Adapter;
  private queued = false;
  private drawn = '';
  /** warned は、警告の印を押したときに、移る前に呼ぶ */
  constructor(host: HTMLElement, work: MergeWork, ad: Adapter, warned: () => void) {
    this.host = host; this.work = work; this.ad = ad;
    host.onclick = e => {
      const i = e.target as HTMLElement, { id, line } = i.dataset; if (i.classList.contains('flag')) warned();
      if (id) work.go(Number(id)); else if (line) ad.caret(Number(line), 0);
    };
  }
  /** 打つたびに作り直さないよう、次の描画でまとめる */
  update() { if (this.queued) return; this.queued = true; requestAnimationFrame(() => { this.queued = false; this.draw(); }); }
  private draw() {
    const m = this.work.merge, st = this.ad.states(), spots = this.work.review.spots(st);
    const lines = st.reduce((n, x) => n + x.to - x.from, 0) + m.result.length - m.regions.reduce((n, g) => n + g.result.to - g.result.from, 0);
    const key = lines + st.map(x => `${x.from},${x.to},${x.choice === 'none'}`).join() + spots.map(x => `;${x.region},${x.line}`).join(); if (key === this.drawn) return; this.drawn = key;
    this.host.replaceChildren(...st.map(x => {
      const i = document.createElement('i'), c = m.regions[x.id]!.kind === 'conflict';
      i.className = !c ? 'auto' : x.choice === 'none' ? '' : 'ok'; i.style.top = `min(${x.from / lines * 100}%, 100% - 7px)`; i.style.height = (x.to - x.from) / lines * 100 + '%'; i.dataset.id = String(x.id);
      return i;
    }), ...spots.map(x => {
      const i = document.createElement('i'); i.className = 'flag'; i.style.top = `min(${x.line / lines * 100}%, 100% - 11px)`; i.title = x.lost ? t.spot.lost : t.spot.marker;
      if (x.lost) i.dataset.id = String(x.region); else i.dataset.line = String(x.line);
      return i;
    }));
  }
}
