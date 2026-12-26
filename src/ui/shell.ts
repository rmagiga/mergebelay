// 画面の枠。マージ作業の状態を表示し、操作を渡す。進行の判断は app/merge-work.ts に、競合の横のボタンは gutter.ts にある
import { speak, t } from '../core/messages.ts';
import type { CompareHost, Host, MergeHost } from '../app/host.ts';
import { MergeWork, type DraftNews, type Notice } from '../app/merge-work.ts';
import { label, Unreadable } from '../core/text.ts';
import { resultMarker, wordMarks } from '../core/words.ts';
import type { Queue } from '../core/files.ts';
import type { Adapter, Editor } from './adapter.ts';
import { startCompare } from './compare.ts';
import { startScreen } from './start.ts';
import { ConflictBar } from './conflict-bar.ts';
import { Gutters } from './gutter.ts';
import { OverviewMap } from './map.ts';
import { Pips } from './pips.ts';
import { why } from '../core/why.ts';
import { dialogOpen, el, findKey, keyName, make, pressed, type Who } from './parts.ts';
import { loadSaved, readSaved, writeSaved } from './saved.ts';
import { ACTIONS, type KeyAction } from '../core/keys.ts';
import { currentKeys, onKeys, shown } from './keyset.ts';
import { RegionMenu } from './region-menu.ts';
import { viewMenu, type ViewMenu } from './view-menu.ts';
import { Zoom } from './zoom.ts';
import { Panel } from './review-panel.ts';
import { handoff, report } from './report.ts';
import { place } from './wording.ts';

const button = (id: string) => el(id) as HTMLButtonElement;

/** 動作テストから中を見るためのもの */
export interface App { ad: Adapter; work: MergeWork; panel: Panel; marks: Record<string, number> }

export async function start(editor: Editor, host: Host): Promise<App | null> {
  // 画面の言葉は、アプリの指定がなければ OS の言語で選ぶ。ほかの何よりも先に決める
  speak(host.lang ?? navigator.language);
  fill();
  const leave = () => host.merge.finish('cancelled');
  el('cancel').onclick = el('stop-close').onclick = leave;
  await loadSaved(host.settings);
  // 割り当てを持たないキー(元に戻すなど)は、OS に合わせた書き方にするだけ
  for (const k of document.querySelectorAll('#bar kbd:not([data-key])')) k.textContent = keyName(k.textContent!);
  const label = () => { for (const k of document.querySelectorAll<HTMLElement>('#bar kbd[data-key]')) k.textContent = shown(k.dataset.key as KeyAction); };
  label(); onKeys(label);
  try {
    const views = viewMenu(el('view'), el('keys') as HTMLDialogElement);
    const { merge, compare, start } = host;
    if (start) {
      const first = startScreen(start, (before, after) => pasted(editor, compare, views, before, after));
      if (await start.waiting(told => first.dropped(told))) { first.show(); return null; }
    }
    const name = await compare?.comparing() ?? null; if (!compare || name === null) return await open(editor, merge, views);
    await comparison(editor, compare, name, views);
    return null;
  } catch (e) { stop(e); return null; }
}
/** 開けない理由を出す */
function stop(e: unknown) {
  el('stop-reason').textContent = why(e); el('stop').hidden = false; el('stop-close').focus();
  if (!(e instanceof Unreadable)) console.error(e);
}

async function comparison(editor: Editor, host: CompareHost, name: string, views: ViewMenu) {
  let on = remembered(SPACE) ?? false;
  (window as any).comparing = await startCompare(editor, host, name, { get on() { return on; }, set: x => { on = x; remember(SPACE, x); } }, views);
}

/** 貼った内容は書き出さず、そのまま比べる。閉じても、解決したとは伝えない */
async function pasted(editor: Editor, host: CompareHost, views: ViewMenu, before: string, after: string) {
  const bytes = (s: string) => new TextEncoder().encode(s);
  const given: CompareHost = { ...host, editing: async () => 'pasted', open: async () => ({ base: new Uint8Array(), local: bytes(before), remote: bytes(after), name: '' }), finish: () => host.finish('cancelled') };
  el('start').hidden = true;
  try { await comparison(editor, given, t.page.pasted, views); } catch (e) { stop(e); }
}

async function open({ name, create }: Editor, host: MergeHost, views: ViewMenu): Promise<App> {
  const marks: Record<string, number> = { script: performance.now() };
  const work = await MergeWork.load(host, { changed: () => render() }), ad = create(), m = work.merge;
  marks.merged = performance.now();
  const panel = new Panel(el('review'), work.review, work.history, { region: id => work.go(id), line: n => ad.caret(n, 0), step: d => work.step(d), place: id => place(work.look(id)), back: e => work.revert(e), report: () => report(work, who.names), handoff: () => handoff(work, who.names), unsolved: () => work.rest().length, memos: () => work.memoed().map(id => ({ id, text: work.memo(id) })) }, (keys, on) => work.confirm(keys, on));
  const who: Who = { names: { local: t.left, remote: t.right }, roles: { local: 'LOCAL', remote: 'REMOTE' } }, bar = new ConflictBar(el('strip'), work, who, {
    colors: t => ad.colors(t), focus: () => ad.focus(), viewButton: () => views.button(), loose: () => loose, stacked: () => stacked(),
    setStacked: on => { chosen = on; remember(STACKED, on); arrange(); },
    setLoose: on => { loose = on; remember(SPACE, on); ad.highlight(wordMarks(m, loose)); markResult(); zoomed?.update(); },
  });
  /** 行の中の印で、空白だけの違いを示さない */
  let loose = remembered(SPACE) ?? false;
  /** 並べ方。利用者が選んでいなければ、画面の幅で決める */
  const narrow = matchMedia('(max-width: 1099px)');
  let chosen = remembered(STACKED);
  const stacked = () => chosen ?? narrow.matches;
  const arrange = () => { el('work').classList.toggle('stacked', stacked()); ad.stack(stacked(), work.current); gutters?.update(); bar.update(); };
  let gutters: Gutters | null = null, zoomed: Zoom | null = null;
  const toggle = () => { if (!panel.shown) work.check(); panel.show(!panel.shown); };

  // 警告の印は、何が起きたかが分かるように一覧も開く。開くと幅が変わるので、移るのは後
  const pips = new Pips(el('pips'), work), map = new OverviewMap(el('map'), work, ad, () => panel.show(true));
  let drawn = -1, told: Notice | null = null, listed: Queue | null = null;
  const render = () => {
    const ready = work.phase === 'working', all = work.conflicts.length, rest = new Set(work.rest()), n = work.review.open().length, unseen = work.review.unseen().length;
    el('left').textContent = !all ? t.noConflicts : rest.size ? t.remaining(all, rest.size) : t.allSolved;
    el('progress').classList.toggle('all-done', !rest.size);
    const easy = work.easy(); el('easy').hidden = !easy.length; el('easy').firstElementChild!.textContent = t.easy.count(easy.length); pips.update(rest, new Set(easy));
    button('save').disabled = !ready || rest.size > 0; button('save').classList.toggle('main', !rest.size); button('next').classList.toggle('main', rest.size > 0);
    button('save').title = rest.size ? t.saveBlocked : '';
    for (const id of ['prev', 'next']) button(id).disabled = !all;
    // 残りがある間は未解決だけを回るので、言葉もそう変える(先頭の文字だけを替え、キーの表示は残す)
    button('prev').firstChild!.textContent = rest.size ? t.page.prevOpen : t.page.prev; button('next').firstChild!.textContent = rest.size ? t.page.nextOpen : t.page.next;
    for (const id of ['undo', 'redo']) button(id).disabled = !ready;
    el('check').firstElementChild!.textContent = t.check(n, unseen); el('check').classList.toggle('has', n > 0);
    if (work.context && drawn !== work.revision) names(work, panel, who);
    if (work.notice !== told) { told = work.notice; el('note').textContent = told ? words(told) : ''; if (told?.kind === 'review') panel.show(true); }
    news(work.draft); if (listed !== work.files) { listed = work.files; list(listed); }
    // 一覧は作り直しが重いので、調べ直したときだけにする
    if (drawn !== work.revision) { drawn = work.revision; panel.render(); }
    bar.update(); gutters?.update(); map.update(); markResult(); zoomed?.update();
  };
  /** 結果の列の印は、中身か領域が変わったときだけ、次の描画で作り直す */
  let wording = false, worded = ''; const marksOf = resultMarker(m);
  const markResult = () => {
    if (wording || !marks.painted) return; wording = true;
    requestAnimationFrame(() => {
      wording = false; const text = ad.text(), st = ad.states(), key = st.map(x => `${x.from},${x.to}`).join() + '\n' + loose + text; if (key === worded) return; worded = key;
      ad.highlightResult(marksOf(st, text.split('\n'), loose));
    });
  };
  ad.mount({ local: el('local'), result: el('result'), remote: el('remote') }, m, { change: () => work.edited(), enter: id => work.enter(id), scroll: () => gutters?.update() }, work.file);
  gutters = new Gutters({ local: el('gut-local'), remote: el('gut-remote') }, el('panes'), work, ad, who, new RegionMenu(el('more'), work, who, id => bar.openLines(id)));
  zoomed = new Zoom(el('zoom'), work, ad, who, () => loose); zoomed.show(remembered(ZOOM) ?? false);
  // 列の高さが変わるので、今の対象をもう一度見える位置にする
  views.toggle('zoom', t.zoom.show, zoomed.shown, on => { remember(ZOOM, on); zoomed!.show(on); gutters?.update(); if (work.current >= 0) work.go(work.current); });
  ad.look(views.now(), -1); views.onChange(v => { ad.look(v, work.current); gutters?.update(); });
  arrange(); narrow.addEventListener('change', arrange);
  marks.mounted = performance.now();

  const f = work.format;
  el('name').textContent = `${m.noBase ? t.file.noBase + t.sep : ''}${label(f.encoding)}${f.bom ? t.file.bom : ''}${t.sep}${f.mixed ? t.file.mixed : { '\n': 'LF', '\r\n': 'CRLF', '\r': 'CR' }[f.eol]}`;
  el('name').title = name;
  const on = (id: string, run: () => unknown) => { el(id).onclick = () => void run(); };
  on('prev', () => work.move(-1)); on('next', () => work.move(1));
  on('undo', () => ad.undo()); on('redo', () => ad.redo());
  on('check', toggle); on('easy', () => work.goEasy()); el('easy').title = t.easy.title; on('save', () => work.save()); on('cancel', () => work.cancel());
  on('draft-do', () => work.draft?.kind === 'resumed' ? work.restart() : work.discardDrafts()); on('draft-close', () => work.dismissDraft());
  widen(el('grip'), el('review'));
  const run: Record<KeyAction, () => unknown> = {
    next: () => work.move(1), prev: () => work.move(-1), stepNext: () => work.step(1), stepPrev: () => work.step(-1), easy: () => work.goEasy(), review: toggle, save: () => work.save(),
    local: () => work.pick('local'), remote: () => work.pick('remote'), localRemote: () => work.pick('localRemote'), remoteLocal: () => work.pick('remoteLocal'),
    base: () => work.pick('base'), edited: () => work.pick('edited'), empty: () => work.pick('empty'), none: () => work.pick('none'),
  };
  window.addEventListener('keydown', e => {
    if (e.isComposing || dialogOpen()) return;
    const k = pressed(e), a = ACTIONS.find(a => currentKeys()[a] === k);
    if (a) { e.preventDefault(); e.stopPropagation(); void run[a](); }
  }, true);
  findKey(() => ad.find());
  onKeys(() => { panel.render(); bar.update(); gutters?.update(); });

  // 実際に描画された後を「使える状態」とみなす
  requestAnimationFrame(() => requestAnimationFrame(() => { marks.painted = performance.now(); ad.highlight(wordMarks(m, loose)); markResult(); marks.words = performance.now(); }));
  await work.start(ad);
  return { ad, work, panel, marks };
}

const SPACE = 'ignore-space', STACKED = 'stacked', ZOOM = 'zoom';
/** 選んでいなければ null */
const remembered = (key: string) => { const v = readSaved(key); return v === null ? null : v === '1'; };
const remember = (key: string, on: boolean) => writeSaved(key, on ? '1' : '0');

/** index.html に言葉を入れる。キーの表示より前に置く */
function fill() {
  const word = (k: string | undefined) => t.page[k as keyof typeof t.page];
  document.documentElement.lang = t.lang; document.title = t.page.title;
  for (const e of document.querySelectorAll<HTMLElement>('[data-text]')) e.prepend(word(e.dataset.text));
  for (const e of document.querySelectorAll<HTMLElement>('[data-title]')) e.title = word(e.dataset.title);
  for (const e of document.querySelectorAll<HTMLElement>('[data-label]')) e.setAttribute('aria-label', word(e.dataset.label));
}

/** ほかに未解決のファイルがあれば、件数を出す。押すと、今と次のファイルが分かる */
function list(q: Queue | null) {
  el('files').hidden = !q; if (!q) return;
  el('files').textContent = t.files.count(q.all.length);
  const rows = document.createElement('ul');
  for (const path of q.all) { const li = make('li', path === q.current ? 'now' : '', path), mark = path === q.current ? t.files.now : path === q.next ? t.files.next : ''; if (mark) li.append(make('b', '', mark)); rows.append(li); }
  el('filelist').replaceChildren(rows, make('p', '', q.next ? t.files.note : t.files.last));
  // ボタンのすぐ下に開く
  el('filelist').onbeforetoggle = () => { const r = el('files').getBoundingClientRect(); el('filelist').style.left = r.left + 'px'; el('filelist').style.top = r.bottom + 4 + 'px'; };
}

/** 確認と履歴の幅を、境目を引くか左右のキーで変える */
function widen(grip: HTMLElement, panel: HTMLElement) {
  const set = (w: number) => { const v = Math.round(Math.min(400, Math.max(180, w))); panel.style.width = v + 'px'; grip.setAttribute('aria-valuenow', String(v)); };
  set(340);
  grip.onpointerdown = e => { e.preventDefault(); grip.setPointerCapture(e.pointerId); };
  grip.onpointermove = e => { if (grip.hasPointerCapture(e.pointerId)) set(panel.getBoundingClientRect().right - e.clientX); };
  grip.onkeydown = e => { const d = { ArrowLeft: 20, ArrowRight: -20 }[e.key]; if (d) { e.preventDefault(); set(panel.offsetWidth + d); } };
}

function words(n: Notice): string {
  switch (n.kind) {
    case 'review': return t.notice.review(n.count);
    case 'save-failed': return t.notice.saveFailed(n.reason);
    case 'output-changed': return t.notice.outputChanged;
    case 'draft-failed': return t.notice.draftFailed(n.reason);
    case 'draft-unreadable': return t.notice.draftUnreadable(n.reason);
  }
}

/** 見つかった途中保存についての案内 */
function news(d: DraftNews | null) {
  el('draft').hidden = !d; if (!d) return;
  const day = (at: number) => new Date(at).toLocaleString(t.locale, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  el('draft').firstElementChild!.textContent = d.kind === 'resumed' ? t.draft.resumed(day(d.at)) : d.kind === 'stale' ? t.draft.stale(day(d.at)) : t.draft.broken;
  el('draft-do').textContent = d.kind === 'resumed' ? t.draft.restart : t.draft.discard;
}

/** 左右を、ブランチ名と役割で示す。git の状況から決められなければ LOCAL と REMOTE のままにする */
function names({ context: c }: MergeWork, panel: Panel, who: Who) {
  for (const side of ['local', 'remote'] as const) {
    const { name, role } = c![side], h = el('h-' + side);
    h.querySelector('b')!.textContent = name; h.querySelector('span')!.textContent = role; h.title = `${name}\n${role}`;
    panel.who[side] = who.names[side] = name; who.roles[side] = role;
  }
  el('op').textContent = el('op').title = t.git.operation(c!.remote.name, c!.local.name, c!.op); el('warn-op').textContent = c!.note;
}
