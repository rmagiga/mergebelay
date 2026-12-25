// 開始画面。ファイルを指定せずに開いたときだけ出す。することを3つに分け、1つずつ見せる
import { t } from '../core/messages.ts';
import { nameOf, nextSlot, picked, take, type Paths, type Slot, type Tab } from '../core/opening.ts';
import type { Dropped, StartHost } from '../app/host.ts';
import { why } from '../core/why.ts';
import { el, openKey } from './parts.ts';
import { readSaved, writeSaved } from './saved.ts';

const button = (id: string) => el(id) as HTMLButtonElement;
const TABS: readonly Tab[] = ['compare', 'paste', 'merge'], SAVED = 'start-tab';

/** 先に作り、落とされたファイルを受け取れるようにしてから show で見せる。pasted は、貼った2つを比べる処理 */
export function startScreen(host: StartHost, pasted: (before: string, after: string) => Promise<void>) {
  const slots = [...document.querySelectorAll<HTMLButtonElement>('#start [data-pick]')], tabs = new Map(TABS.map(x => [x, button(`tab-${x}`)]));
  const [before, after] = ['paste-before', 'paste-after'].map(id => el(id) as HTMLTextAreaElement) as [HTMLTextAreaElement, HTMLTextAreaElement];
  let tab: Tab = TABS.find(x => x === readSaved(SAVED)) ?? 'compare', paths: Paths = {}, failed = '';
  const draw = () => {
    for (const [x, b] of tabs) { const on = x === tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; b.classList.toggle('on', on); el(`in-${x}`).hidden = !on; }
    for (const b of slots) {
      const path = paths[b.dataset.pick as Slot], { name, folder } = nameOf(path ?? ''), [main, sub] = b.querySelectorAll('span');
      b.classList.toggle('filled', !!path); b.title = path ?? ''; main!.textContent = path ? name : b.dataset.pick === 'merge-merged' ? t.start.save : t.start.pick; sub!.textContent = folder;
    }
    button('go-merge').disabled = !picked(paths, 'merge'); button('paste-go').disabled = !before.value && !after.value;
    el('start-note').textContent = failed || t.start.note[tab]; el('start-note').classList.toggle('bad', !!failed);
  };
  const turn = (to: Tab) => { tab = to; failed = ''; writeSaved(SAVED, to); draw(); };
  const open = async () => {
    const files = picked(paths, tab); if (!files) return;
    try { await host.launch(files); } catch (e) { failed = why(e); draw(); }
  };
  /** 比べるだけならファイルは変わらないので、そろったらすぐに開く */
  const put = (next: Paths) => { paths = next; failed = ''; draw(); if (tab === 'compare') void open(); };
  const choose = async (slot: Slot) => {
    const save = slot === 'merge-merged', label = slots.find(b => b.dataset.pick === slot)!.querySelector('b')!.textContent!;
    const got = await host.pick(save, label, save && paths['merge-local'] ? nameOf(paths['merge-local']).name : '');
    if (got !== null) put({ ...paths, [slot]: got });
  };
  for (const b of slots) b.onclick = () => void choose(b.dataset.pick as Slot);
  for (const [x, b] of tabs) {
    b.onclick = () => turn(x);
    b.onkeydown = e => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
      e.preventDefault(); turn(TABS[(TABS.indexOf(tab) + d + TABS.length) % TABS.length]!); tabs.get(tab)!.focus();
    };
  }
  before.oninput = after.oninput = draw;
  button('go-merge').onclick = () => void open();
  button('paste-go').onclick = () => { button('paste-go').disabled = true; void pasted(before.value, after.value); };
  openKey(() => { if (tab === 'paste') turn('compare'); void choose(nextSlot(paths, tab)); }, () => !el('start').hidden);
  registering(host);

  /** 真下にある枠 */
  const under = (at: Dropped['at']) => at ? document.elementFromPoint(...at)?.closest<HTMLElement>('#start [data-pick]') ?? null : null;
  return {
    show() { el('start').hidden = false; draw(); tabs.get(tab)!.focus(); },
    dropped(told: Dropped) {
      if (el('start').hidden) return;
      const files = told.files, over = under(told.at); el('start').classList.toggle('over', !!told.at && !files);
      for (const b of slots) b.classList.toggle('over', b === over && !files && b.dataset.pick !== 'merge-merged');
      if (told.folder) { failed = t.start.folder; draw(); return; }
      if (!files) return;
      const got = take(paths, tab, files, (over?.dataset.pick ?? null) as Slot | null); if (!got) { failed = t.start.many; draw(); return; }
      if (got.tab !== tab) turn(got.tab); put(got.paths);
    },
  };
}

/** git への登録。様子は1行で出し、書き込む内容と操作は小窓に置く */
function registering(host: StartHost) {
  const box = el('register') as HTMLDialogElement, add = button('do-register'), remove = button('unregister'), line = el('git-state'), open = button('git-open');
  const ask = async (change?: 'add' | 'remove') => {
    add.disabled = remove.disabled = true;
    try {
      const s = await host.registration(change), done = s.registered && s.here;
      const others = [s.otherMerge && `merge.tool = ${s.otherMerge}`, s.otherDiff && `diff.tool = ${s.otherDiff}`].filter(Boolean).join(', ');
      el('register-state').textContent = [s.registered ? (s.here ? t.regDone : t.regElsewhere) : t.regNone, others && t.regOther(others)].filter(Boolean).join(' ');
      el('register-lines').textContent = s.lines.join('\n');
      line.textContent = done ? t.start.gitDone : s.registered ? t.start.gitElsewhere : t.start.gitNone; open.textContent = done ? t.start.gitShow : t.start.gitAdd;
      remove.disabled = !s.registered; add.disabled = false;
    } catch (e) { el('register-state').textContent = line.textContent = why(e); open.textContent = t.start.gitAdd; add.disabled = false; }
    open.disabled = false;
  };
  open.disabled = true; open.textContent = t.start.gitAdd; void ask();
  open.onclick = () => box.showModal(); el('register-close').onclick = () => box.close();
  add.onclick = () => void ask('add'); remove.onclick = () => void ask('remove');
}
