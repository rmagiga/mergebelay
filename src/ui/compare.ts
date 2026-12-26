// 2つのファイルを比べる画面。マージの画面の左右の列を使い、結果の列は隠す。進行の判断は app/compare-work.ts にある
import { t } from '../core/messages.ts';
import { label } from '../core/text.ts';
import { CompareWork, type CompareNotice } from '../app/compare-work.ts';
import type { CompareHost } from '../app/host.ts';
import type { Adapter, Editor } from './adapter.ts';
import { currentKeys } from './keyset.ts';
import { button, dialogOpen, el, findKey, make, openKey, pressed, toggle } from './parts.ts';
import { readSaved, writeSaved } from './saved.ts';
import { tally } from './wording.ts';
import type { ViewMenu } from './view-menu.ts';

const SKIP = 'skip-lines';
const button_ = (id: string) => el(id) as HTMLButtonElement;

/** 動作テストから中を見るためのもの */
export interface Comparing { ad: Adapter; at: () => number; painted: boolean }

const noticed = (n: CompareNotice | null) => !n ? '' : n.kind === 'unsaved' ? t.compare.unsavedAsk : n.kind === 'changed-outside' ? t.compare.changedOutside : t.compare.saveFailed(n.reason);
/** 帯の文。今の違いに移った行があれば、行き先を出す */
function hinted(work: CompareWork) {
  const x = work.relocation, said = work.said;
  if (work.broken) return t.compare.broken;
  if (x) return t.compare.moved(`${x.left.from + 1}-${x.left.to}`, `${x.right.from + 1}-${x.right.to}`);
  if (said) return said.kind === 'saved' ? t.compare.saved : t.compare.synced(said.left + 1, said.right + 1);
  return !work.merge.regions.length ? t.identical : work.cannot ? t.compare.cannot[work.cannot] : t.compare.editable;
}

export async function startCompare({ create }: Editor, host: CompareHost, name: string, loose: { on: boolean; set(on: boolean): void }, views: ViewMenu): Promise<Comparing> {
  const work = await CompareWork.load(host, { skip: readSaved(SKIP) ?? '', loose: loose.on, changed: () => render(), moved: () => (document.activeElement as HTMLElement | null)?.blur() }), editable = work.cannot === null;
  document.body.classList.add('compare'); document.title = t.compare.title;
  el('cancel').firstChild!.textContent = t.page.close; el('cancel').title = '';
  for (const [side, word] of [['local', t.compare.before], ['remote', t.compare.after]] as const) { const h = el('h-' + side); h.querySelector('b')!.textContent = word; h.title = word; }
  el('op').textContent = el('op').title = name;
  const encodings = [work.left, work.right].map(f => label(f.format.encoding)).filter((x, i, a) => a.indexOf(x) === i).join(' → ');
  const ad = create(), view: Comparing = { ad, at: () => work.current, painted: false };

  let told: CompareNotice | null = null, points = -1;
  const render = () => {
    // 同期点の数が変わると、解除のボタンも変わる
    if (points !== work.syncs.length) strip();
    const hint = el('strip').querySelector<HTMLElement>('.hint')!; hint.textContent = hint.title = hinted(work);
    el('left').textContent = tally(work.merge.regions.length, work.shown, work.current);
    const back = el('strip').querySelector<HTMLButtonElement>('[data-do=revert]'); if (back) back.disabled = !work.canRevert;
    for (const id of ['prev', 'next']) button_(id).disabled = !work.shown.length;
    el('name').textContent = encodings + (work.dirty ? t.compare.unsaved : '');
    if (editable) button_('save').disabled = !work.dirty;
    if (told !== work.notice) { told = work.notice; el('note').textContent = noticed(told); }
  };
  const skip = () => {
    const l = make('label', 'skip', t.compare.skip), a = document.createElement('input');
    a.type = 'text'; a.value = work.skip; a.spellcheck = false; a.title = t.compare.skipTitle; a.placeholder = t.compare.skipExample;
    a.onchange = () => { writeSaved(SKIP, a.value); work.exclude(a.value); };
    l.append(a); return l;
  };
  /** 帯を作り直す。中の文とボタンの状態は render が決める */
  const strip = () => {
    points = work.syncs.length;
    const space = toggle('space', t.space.ignore, t.space.title, work.loose, () => { loose.set(!work.loose); work.ignoreSpace(loose.on); strip(); render(); el('strip').querySelector('button')!.focus(); });
    const back = editable ? [button('revert', t.compare.revert, currentKeys().local, () => work.revert())] : [];
    for (const x of back) x.title = t.compare.revertTitle;
    const sync = button('sync', t.compare.sync, '', () => work.sync()); sync.title = t.compare.syncTitle;
    const unsync = points ? [button('unsync', t.compare.unsync(points), '', () => work.unsync())] : [];
    const bar = make('div', 'bar'); bar.append(make('span', 'hint'), ...back, skip(), sync, ...unsync, space, views.button()); el('strip').replaceChildren(bar);
  };

  ad.mount({ local: el('local'), result: el('result'), remote: el('remote') }, work.merge, { change: () => {}, enter: id => work.enter(id), scroll: () => {} }, work.name ?? name);
  ad.lock(true); ad.look(views.now(), -1);
  views.onChange(v => { work.fit(); ad.look(v, work.current); });
  for (const [id, word, d] of [['prev', t.compare.prev, -1], ['next', t.compare.next, 1]] as const) {
    const b = button_(id); b.firstChild!.textContent = word; b.onclick = () => work.move(d);
  }
  if (editable) {
    // 編集部品が知らせている間は、編集部品を変えられない
    ad.edit(() => queueMicrotask(() => work.edited()));
    document.body.classList.add('editing');
    el('save').firstChild!.textContent = t.compare.save; el('save').onclick = () => void work.save();
    el('undo').onclick = () => ad.undoRight(); el('redo').onclick = () => ad.redoRight();
    for (const id of ['undo', 'redo']) button_(id).disabled = false;
  }
  el('cancel').onclick = () => void work.close();
  const other = work.restart;
  if (other) { el('other').hidden = false; el('other').onclick = () => void other(); openKey(() => void other()); }
  window.addEventListener('keydown', e => {
    if (e.isComposing || dialogOpen()) return;
    const k = pressed(e), d = k === currentKeys().next ? 1 : k === currentKeys().prev ? -1 : 0; if (d) { e.preventDefault(); e.stopPropagation(); work.move(d); }
    if (!editable) return;
    const run = k === currentKeys().save ? () => void work.save() : k === currentKeys().local ? () => work.revert() : null;
    if (run) { e.preventDefault(); e.stopPropagation(); run(); return; }
    // 欄の中では編集部品が受け持つ。外では、右の欄に対して行う
    const undo = k === 'Ctrl+z', redo = k === 'Ctrl+y' || k === 'Ctrl+Shift+z';
    if ((undo || redo) && !(e.target as HTMLElement).closest?.('#local, #remote, input, textarea')) { e.preventDefault(); undo ? ad.undoRight() : ad.redoRight(); }
  }, true);
  findKey(() => ad.find());
  work.start(ad);
  requestAnimationFrame(() => requestAnimationFrame(() => { view.painted = true; }));
  return view;
}
