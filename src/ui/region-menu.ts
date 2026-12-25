// 1つの領域の、すべての選び方。右クリックした所か、「ほか」のすぐ横に開く
import { t } from '../core/messages.ts';
import type { Action } from '../app/editor.ts';
import type { MergeWork } from '../app/merge-work.ts';
import type { Choice, Side } from '../core/merge.ts';
import { currentKeys } from './keyset.ts';
import { button, make, type Who } from './parts.ts';

export class RegionMenu {
  private readonly root: HTMLElement;
  private readonly work: MergeWork;
  private readonly who: Who;
  private readonly lines: (id: number) => void;
  constructor(root: HTMLElement, work: MergeWork, who: Who, lines: (id: number) => void) {
    this.root = root; this.work = work; this.who = who; this.lines = lines;
    root.addEventListener('click', e => { if ((e.target as HTMLElement).closest('button')) root.hidePopover(); });
  }
  /** x と y は画面の中の位置。はみ出すなら、その分だけずらす */
  open(id: number, x: number, y: number, focus = false) {
    if (this.root.matches(':popover-open')) this.root.hidePopover();
    this.work.enter(id); this.fill(id); this.root.showPopover();
    const r = this.root.getBoundingClientRect(); this.root.style.left = Math.max(4, Math.min(x, innerWidth - 4 - r.width)) + 'px';
    this.root.style.top = Math.max(4, y + r.height <= innerHeight - 4 ? y : y - r.height) + 'px';
    if (focus) this.root.querySelector('button')?.focus();
  }
  private fill(id: number) {
    const l = this.work.look(id), n = this.who.names, rest = this.work.rest().length, off = this.work.phase !== 'working', hr = () => make('hr'), keys = currentKeys();
    const pick = (c: Choice, text: string, key: string) => { const on = l.choice === c, b = button(c, text, key, () => this.work.pick(c, id), off); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); b.prepend(make('i', 'tick', on ? '✓' : '')); return b; };
    const add = (s: Side) => button('add-' + s, t.append(n[s]), '', () => this.work.act(id, (s === 'local' ? 'addLocal' : 'addRemote') satisfies Action), off);
    const all = (s: Side) => button('rest-' + s, t.takeRest(rest, n[s]), '', () => this.work.pickRest(s), off);
    const list: HTMLElement[] = [pick('local', t.take(n.local), keys.local), pick('remote', t.take(n.remote), keys.remote), pick('localRemote', t.both(n.local), keys.localRemote), pick('remoteLocal', t.both(n.remote), keys.remoteLocal)];
    if (!this.work.merge.noBase) list.push(pick('base', t.baseAction, keys.base));
    if (l.state !== 'open') list.push(pick('edited', t.acceptEdited, keys.edited));
    list.push(pick('empty', t.empty, keys.empty));
    if (l.kind === 'conflict') list.push(button('lines', t.compose.show, '', () => this.lines(id), off));
    list.push(hr(), add('local'), add('remote'), hr());
    list.push(button('none', l.at ? t.unsolve : t.untake, keys.none, () => this.work.pick('none', id), off || (l.choice === 'none' && !l.touched)));
    if (rest > 1) list.push(hr(), all('local'), all('remote'));
    this.root.replaceChildren(...list);
  }
}
