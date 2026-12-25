// 進捗の横の番号ボタン。競合ごとに、解決したかと今の対象を示し、押すとそこへ移る
import { t } from '../core/messages.ts';
import type { MergeWork } from '../app/merge-work.ts';

/** 競合がこれより多いと、番号のボタンは並べない */
const MOST = 12;

export class Pips {
  private readonly host: HTMLElement;
  private readonly work: MergeWork;
  private drawn = '';
  constructor(host: HTMLElement, work: MergeWork) { this.host = host; this.work = work; }
  /** rest は未解決の競合、easy は簡単な競合。どちらも、呼ぶ側が調べたものを使う */
  update(rest: ReadonlySet<number>, easy: ReadonlySet<number>) {
    const { conflicts, current } = this.work, list = conflicts.length > MOST ? [] : conflicts;
    const key = JSON.stringify(list.map(id => [rest.has(id), id === current])); if (key === this.drawn) return; this.drawn = key;
    // 作り直しても、選んでいたボタンを選んだままにする
    const at = this.host.contains(document.activeElement) ? [...this.host.children].indexOf(document.activeElement!) : -1;
    this.host.replaceChildren(...list.map((id, i) => {
      const b = document.createElement('button'), ok = !rest.has(id);
      b.className = `pip${ok ? ' ok' : ''}${id === current ? ' now' : ''}`; b.textContent = ok ? '✓' : String(i + 1);
      b.title = t.pip(i + 1, ok, easy.has(id)); b.setAttribute('aria-label', b.title); b.onclick = () => this.work.go(id);
      return b;
    }));
    if (at >= 0) (this.host.children[at] as HTMLElement | undefined)?.focus();
  }
}
