// 列と列の間の操作欄。競合のすぐ横で、採用し、次へ進む。どの編集部品でも同じものを使う
import { t } from '../core/messages.ts';
import type { Look, MergeWork } from '../app/merge-work.ts';
import { bands } from '../core/align.ts';
import type { Side } from '../core/merge.ts';
import { tone, type Adapter } from './adapter.ts';
import { button, keepFocus, make, type Who } from './parts.ts';
import type { RegionMenu } from './region-menu.ts';
import { currentKeys, shown } from './keyset.ts';
import { GAP, stack, type Group } from './stack.ts';

/** ボタンの高さ。style.css の .grp と合わせる */
const ONE = 24, TWO = 38;
interface Made { root: HTMLElement; key: string }

export class Gutters {
  private readonly made: Record<Side, Map<number, Made>> = { local: new Map(), remote: new Map() };
  private readonly hosts: Record<Side, HTMLElement>;
  private readonly panes: HTMLElement;
  private readonly work: MergeWork;
  private readonly ad: Adapter;
  private readonly who: Who;
  private readonly menu: RegionMenu;
  /** 領域の、表示欄の上端から見た位置 */
  private spots: { id: number; top: number; bottom: number }[] = [];
  constructor(hosts: Record<Side, HTMLElement>, panes: HTMLElement, work: MergeWork, ad: Adapter, who: Who, menu: RegionMenu) {
    this.hosts = hosts; this.panes = panes; this.work = work; this.ad = ad; this.who = who; this.menu = menu;
    for (const h of Object.values(hosts)) h.addEventListener('wheel', e => { e.preventDefault(); ad.scrollTo(ad.tops()[ad.stacked ? 0 : 1] + e.deltaY * (e.deltaMode === 1 ? ad.line : 1)); }, { passive: false });
    // 文字を選んでいるときは、コピーなどのふだんのメニューを残す
    panes.addEventListener('contextmenu', e => { const id = this.at(e.clientY, e.target as HTMLElement); if (id < 0 || ad.selecting()) return; e.preventDefault(); e.stopPropagation(); menu.open(id, e.clientX, e.clientY); }, true);
    new ResizeObserver(() => this.update()).observe(panes);
  }
  private at(y: number, on: HTMLElement) {
    const result = on.closest('#result');
    // 上下に並べると、下の結果は左右と別の位置になる
    if (result && this.ad.stacked) {
      const line = Math.floor((y - result.getBoundingClientRect().top + this.ad.tops()[1]) / this.ad.line);
      return this.ad.states().find(x => x.from <= line && line < Math.max(x.to, x.from + 1))?.id ?? -1;
    }
    const v = y - this.panes.getBoundingClientRect().top; return this.spots.find(s => s.top <= v && v < s.bottom)?.id ?? -1;
  }

  private queued = false;
  /** 文字、選択、スクロールが変わるたびに呼ぶ。位置を測ると重いので、次の描画で1回にまとめる */
  update() { if (this.queued) return; this.queued = true; requestAnimationFrame(() => { this.queued = false; this.draw(); }); }
  /** 見えている領域の分だけを作る */
  private draw() {
    const top = this.ad.top(), view = this.hosts.local.clientHeight, st = this.ad.states();
    this.spots = bands(this.work.merge, st, this.ad.stacked).map((b, id) => ({ id, top: top + b.top * this.ad.line, bottom: top + (b.top + Math.max(1, b.rows)) * this.ad.line }));
    const near = this.spots.filter(s => s.bottom > 0 && s.top < view), looks = new Map(near.map(s => [s.id, this.work.look(s.id)])), rest = this.work.rest().length;
    // 自動で取り込んだ所のボタンは、今の対象のときだけ出す
    const groups = near.filter(s => looks.get(s.id)!.at || s.id === this.work.current).map((s): Group => { const extra = this.extra(s.id, looks.get(s.id)!, rest), sizes = extra ? [ONE, TWO, ONE] : [ONE, ONE]; return { ...s, sizes, keep: s.id === this.work.current ? sizes.length : sizes.length - 1 }; });
    const placed = new Map(stack(groups, view).map(p => [p.id, p]));
    for (const side of ['local', 'remote'] as const) {
      const made = this.made[side]; for (const [id, x] of made) if (!looks.has(id)) { x.root.remove(); made.delete(id); }
      for (const s of near) {
        const l = looks.get(s.id)!, p = placed.get(s.id), now = s.id === this.work.current, extra = this.extra(s.id, l, rest);
        let x = made.get(s.id); if (!x) { x = { root: make('div'), key: '' }; x.root.dataset.id = String(s.id); x.root.append(make('div', 'band'), make('div', 'grp')); made.set(s.id, x); this.hosts[side].append(x.root); }
        const [band, grp] = x.root.children as unknown as [HTMLElement, HTMLElement];
        band.style.top = s.top + 'px'; band.style.height = s.bottom - s.top + 'px'; grp.style.top = (p?.y ?? 0) + 'px';
        const key = JSON.stringify([l, p?.count, now, extra, this.who.names, this.work.phase === 'working', currentKeys()]); if (key === x.key) continue; x.key = key;
        band.className = `band t-${tone(l.kind, l.choice, side)}${now ? ' now' : ''}`; band.onclick = () => this.work.enter(s.id);
        grp.className = `grp${now ? ' now' : ''}`; grp.dataset.id = String(s.id);
        keepFocus(grp, () => grp.replaceChildren(...(p ? this.buttons(side, s.id, l, extra).slice(0, p.count) : [])), () => this.ad.focus());
      }
    }
  }
  /** 手で直した所は「この内容で解決」、解いた所は「次の競合」 */
  private extra(id: number, l: Look, rest: number) { return l.state === 'typed' ? 'edited' : id === this.work.current && l.state === 'done' && rest ? 'next' : ''; }
  private buttons(side: Side, id: number, l: Look, extra: string) {
    const name = this.who.names[side], off = this.work.phase !== 'working', both = l.choice === 'localRemote' || l.choice === 'remoteLocal', on = both || l.choice === side || (l.choice === 'none' && l.kind === side);
    // 「両方」は今の状態の表示なので、押しても片側に変えず、選び方を開く
    const open = (e: MouseEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); this.menu.open(id, r.left, r.bottom + GAP, e.detail === 0); };
    const take = button(side, on ? both ? t.gutter.takenBoth : t.gutter.taken : side === 'local' ? t.gutter.takeRight : t.gutter.takeLeft, '', e => both ? open(e) : this.work.pick(side, id), off), where = l.at ? t.conflict(l.at) : t.auto;
    take.title = both ? t.gutter.moreTitle : t.gutter.takeTitle(name, shown(side)); take.setAttribute('aria-label', both ? t.gutter.bothLabel(where) : t.gutter.takeLabel(where, name)); take.setAttribute('aria-pressed', String(on)); take.classList.toggle('on', on);
    const more = button('more', t.gutter.more, '', open); more.title = t.gutter.moreTitle; more.setAttribute('aria-label', t.gutter.moreLabel(where));
    const out = [take];
    if (extra === 'edited') { const b = button('edited', t.gutter.accept, '', () => this.work.pick('edited', id), off); b.classList.add('main', 'two'); b.title = t.gutter.acceptTitle(shown('edited')); out.push(b); }
    if (extra === 'next') { const b = button('next', t.gutter.next, '', () => this.work.move(1), off); b.classList.add('main', 'two'); b.title = t.gutter.nextTitle(shown('next')); out.push(b); }
    return [...out, more];
  }
}
