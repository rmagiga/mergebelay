// 検索欄や右クリックの言葉を日本語にする。編集部品が言葉を読む前に入れる
import 'monaco-editor/nls/lang/ja.js';
import './monaco-lang.ts';
import * as monaco from 'monaco-editor/editor/editor.api.js';
import 'monaco-editor/features/codicon/register.js';
import 'monaco-editor/features/find/register.js';
import 'monaco-editor/features/clipboard/register.js';
import 'monaco-editor/features/caretOperations/register.js';
import 'monaco-editor/features/wordOperations/register.js';
import 'monaco-editor/features/linesOperations/register.js';
import 'monaco-editor/features/bracketMatching/register.js';
import 'monaco-editor/languages/definitions/typescript/register.js';
import { replacement } from '../../core/choice.ts';
import { changeOf } from '../../core/compare.ts';
import { headOf, JS, languageOf, next } from '../../core/highlight.ts';
import type { Choice, Merge, Side } from '../../core/merge.ts';
import { append, follow, lineSpans, place, type Edit, type Place, type Plan } from '../../core/track.ts';
import type { Mark } from '../../core/words.ts';
import { align, type Pad } from '../../core/align.ts';
import type { Paint } from '../wording.ts';
import { viewOf, type View } from '../../core/view.ts';
import { MONO, above, marked, markSpan, sideAbove, regionClass as cls, type Adapter, type Editor, type Events, type State } from '../adapter.ts';

(self as any).MonacoEnvironment = { getWorker: () => new Worker(new URL('editor.worker.js', location.href), { type: 'module' }) };
type Ed = monaco.editor.IStandaloneCodeEditor;
const ordered = (v: Edit[]) => v.sort((a, b) => a.from - b.from || a.to - b.to);

/** 色は style.css の変数から取り、OS の明るさが変わったら読み直す */
const night = matchMedia('(prefers-color-scheme: dark)');
function dress() {
  const css = getComputedStyle(document.documentElement), v = (n: string) => css.getPropertyValue(n).trim(), rule = (token: string, n: string) => ({ token, foreground: v(n).slice(1) });
  monaco.editor.defineTheme('merge', {
    base: night.matches ? 'vs-dark' : 'vs', inherit: true, rules: [rule('', '--ink'), rule('keyword', '--s-word'), rule('string', '--s-text'), rule('regexp', '--s-text'), rule('number', '--s-num'), rule('type', '--s-type'), rule('name', '--s-name'), rule('comment', '--s-note')],
    colors: { 'editor.background': v('--paper'), 'editor.foreground': v('--ink'), 'editorCursor.foreground': v('--ink'), 'editorLineNumber.foreground': v('--mute'), 'editorLineNumber.activeForeground': v('--ink'), 'editor.selectionBackground': v('--pick'), 'scrollbarSlider.background': v('--bar'), 'scrollbarSlider.hoverBackground': v('--bar-hover'), 'scrollbarSlider.activeBackground': v('--bar-hover') },
  });
  monaco.editor.setTheme('merge');
}
night.addEventListener('change', dress);

/** JS/TS/JSON 以外は、core の小さな規則を Monaco の形にする。戻り値は言語の名前 */
function language(file: string, head: string) {
  const found = languageOf(file, head), r = found === 'jsx' ? JS : found;
  if (r === 'script') return 'typescript';
  if (!r) return 'plaintext';
  const id = 'merge-' + r.name;
  class Open implements monaco.languages.IState {
    constructor(readonly end: string) {}
    clone() { return this; }
    equals(o: monaco.languages.IState) { return (o as Open).end === this.end; }
  }
  monaco.languages.register({ id });
  monaco.languages.setTokensProvider(id, {
    getInitialState: () => new Open(r.start ?? ''),
    tokenize(line, state) {
      const tokens: monaco.languages.IToken[] = []; let open = (state as Open).end;
      for (let at = 0; at < line.length;) { const x = next(line, at, open, r); tokens.push({ startIndex: at, scopes: x.kind ?? '' }); at = x.to; open = x.state; }
      return { tokens, endState: new Open(open) };
    },
  });
  return id;
}

class Mo implements Adapter {
  l!: Ed; s!: Ed; r!: Ed; m!: Merge;
  private paint!: monaco.editor.IEditorDecorationsCollection;
  private words!: monaco.editor.IEditorDecorationsCollection;
  private at: Place[] = [];
  // 公開 API では Undo に独自の情報を入れられないため、版番号ごとに控えを取って自分で戻す
  private snaps = new Map<number, Place[]>();
  private busy = false;
  private on!: Events;
  private now = -1;
  stacked = false;
  private view = viewOf(null, null);
  get line() { return this.view.line; }
  private sides!: Record<Side, { deco: monaco.editor.IEditorDecorationsCollection; key: string }>;
  private zones = new Map<Ed, { key: string; ids: string[] }>();

  mount(h: Parameters<Adapter['mount']>[0], m: Merge, on: Events, file: string) {
    this.m = m; this.on = on; dress(); const lang = language(file, headOf(m.local.length ? m.local : m.remote));
    const make = (el: HTMLElement, lines: string[], readOnly: boolean) => monaco.editor.create(el, {
      value: lines.join('\n'), language: lang, readOnly, fontSize: this.view.font, lineHeight: this.line, fontFamily: MONO, theme: 'merge', scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
      minimap: { enabled: false }, scrollBeyondLastLine: false, automaticLayout: true, glyphMargin: false, folding: false, stickyScroll: { enabled: false },
      quickSuggestions: false, unusualLineTerminators: 'off', occurrencesHighlight: 'off', padding: { top: 0, bottom: 0 },
      // 検索欄の分の空きを足すと、ほかの列と高さがずれる
      find: { addExtraSpaceOnTop: false },
    });
    this.l = make(h.local, m.local, true); this.s = make(h.result, m.result, false); this.r = make(h.remote, m.remote, true);
    for (const ed of [this.s, this.r]) ed.getModel()!.setEOL(monaco.editor.EndOfLineSequence.LF);
    const user = (e: monaco.editor.ICursorPositionChangedEvent) => e.source === 'mouse' || e.source === 'keyboard';
    for (const [ed, name] of [[this.l, 'local'], [this.r, 'remote']] as const) ed.onDidChangeCursorPosition(e => { const n = e.position.lineNumber - 1, g = this.m.regions.find(g => g[name].from <= n && n < g[name].to); if (g && user(e)) on.enter(g.id); });
    this.s.onDidChangeCursorPosition(e => { if (!user(e)) return; const n = e.position.lineNumber - 1, x = this.states().find(x => x.from <= n && n < x.to); if (x) on.enter(x.id); });
    this.paint = this.s.createDecorationsCollection(); this.words = this.s.createDecorationsCollection();
    this.s.onDidScrollChange(() => on.scroll()); this.s.onDidLayoutChange(() => on.scroll());
    this.sides = { local: { deco: this.l.createDecorationsCollection(), key: '' }, remote: { deco: this.r.createDecorationsCollection(), key: '' } };
    this.track();
    this.s.onDidChangeModelContent(e => {
      if (this.busy) return;
      if (e.isUndoing || e.isRedoing) {
        // 通知の時点では版番号がまだ戻っていないので、描画前の直後に控えを引く
        queueMicrotask(() => { const x = this.snaps.get(this.version()); if (x) this.at = x; this.refresh(); });
        return;
      }
      this.at = follow(this.at, ordered(e.changes.map(c => ({ from: c.rangeOffset, to: c.rangeOffset + c.rangeLength, size: c.text.length }))), [], this.starts);
      this.snap();
      this.refresh();
    });
    const eds = [this.l, this.s, this.r];
    for (const ed of eds) ed.onDidScrollChange(e => {
      if (this.stacked) { on.scroll(); if (ed === this.s) return; } // 上下のとき、結果は別に動く
      if (e.scrollTopChanged) for (const o of eds) if (o !== ed && !(this.stacked && o === this.s) && o.getScrollTop() !== e.scrollTop) o.setScrollTop(e.scrollTop);
    });
    this.refresh(false);
  }
  /** 領域の場所を、結果の文字の位置で覚える */
  private track() {
    const model = this.s.getModel()!, pos = (line: number) => line >= model.getLineCount() ? model.getValueLength() : model.getOffsetAt({ lineNumber: line + 1, column: 1 });
    this.at = this.m.regions.map(g => ({ id: g.id, from: pos(g.result.from), to: pos(g.result.to), choice: 'none' }));
    this.snaps.clear(); this.snap();
  }
  private replace(ed: Ed, text: string) {
    const model = ed.getModel()!, c = changeOf(model.getValue(monaco.editor.EndOfLinePreference.LF), text), p = (n: number) => model.getPositionAt(n);
    model.pushStackElement();
    model.pushEditOperations(null, [{ range: monaco.Range.fromPositions(p(c.from), p(c.to)), text: c.insert }], () => null);
    model.pushStackElement();
  }
  edit(onInput: () => void) { this.r.updateOptions({ readOnly: false }); this.r.getModel()!.onDidChangeContent(() => onInput()); }
  right() { return this.r.getModel()!.getValue(monaco.editor.EndOfLinePreference.LF); }
  setRight(text: string) { this.replace(this.r, text); }
  undoRight() { void this.r.getModel()!.undo(); }
  redoRight() { void this.r.getModel()!.redo(); }
  refit(m: Merge) {
    this.m = m;
    // 結果の欄は隠れているが、左右の空白の計算に使うので、右と同じ中身にする
    this.busy = true; this.replace(this.s, m.result.join('\n')); this.busy = false;
    this.track();
    for (const s of Object.values(this.sides)) s.key = '';
    for (const z of this.zones.values()) z.key = '';
    this.refresh(false);
  }
  private version() { return this.s.getModel()!.getAlternativeVersionId(); }
  private snap() { this.snaps.set(this.version(), this.at); }
  private readonly starts = (pos: number) => this.s.getModel()!.getPositionAt(pos).column === 1;
  private drawing = false;
  private again = false;
  /** 描く途中で次の変更の通知が入れ子で届くことがある。古い計算で上書きしないよう、終わってから描き直す */
  private refresh(notify = true) {
    if (this.drawing) this.again = true;
    else { this.drawing = true; try { do { this.again = false; this.draw(); } while (this.again); } finally { this.drawing = false; } }
    if (notify) this.on.change();
  }
  private draw() {
    const st = this.states();
    const line = (s: { from: number; to: number }, className: string) => { const p = marked(s); return { range: new monaco.Range(p.from + 1, 1, p.to, 1), options: { isWholeLine: true, className, marginClassName: className.includes('r-now') ? 'm-now' : null } }; };
    this.paint.set(st.map(x => line(x, cls(this.m.regions[x.id]!, x.choice, 'result', x, this.now === x.id))));
    for (const name of ['local', 'remote'] as const) {
      const s = this.sides[name], names = st.map(x => cls(this.m.regions[x.id]!, x.choice, name, this.m.regions[x.id]![name], this.now === x.id)), key = names.join();
      if (key !== s.key) { s.key = key; s.deco.set(names.map((n, id) => line(this.m.regions[id]![name], n))); }
    }
    const p = align(this.m, st, this.s.getModel()!.getLineCount(), this.stacked);
    this.pad(this.l, p.local); this.pad(this.s, p.result); this.pad(this.r, p.remote);
  }
  /** 上下のとき、左右の列を領域へ動かす */
  private follow(id: number) {
    if (!this.stacked || id < 0) return;
    const g = this.m.regions[id]!, n = sideAbove(g, this.l.getLayoutInfo().height / this.line);
    this.l.setScrollTop(Math.max(0, this.l.getTopForLineNumber(g.local.from + 1) - n * this.line));
  }
  /** 領域が見えるように、結果を動かす */
  private show(id: number) {
    const x = this.states()[id]!;
    this.s.setScrollTop(Math.max(0, this.s.getTopForLineNumber(x.from + 1) - above(this.m.regions[id]!, x, this.s.getLayoutInfo().height / this.line) * this.line));
  }
  stack(on: boolean, id: number) {
    if (on === this.stacked) return;
    this.stacked = on;
    for (const ed of [this.l, this.s, this.r]) ed.layout();
    this.refresh(false);
    if (id >= 0) { this.show(id); this.follow(id); }
    if (!on) for (const ed of [this.l, this.r]) ed.setScrollTop(this.s.getScrollTop());
  }
  look(v: View, id: number) {
    this.view = v;
    for (const ed of [this.l, this.s, this.r]) { ed.updateOptions({ fontSize: v.font, lineHeight: v.line }); ed.getModel()!.updateOptions({ tabSize: v.tab }); }
    this.refresh(false);
    if (id < 0) return;
    this.show(id); this.follow(id);
    if (!this.stacked) for (const ed of [this.l, this.r]) ed.setScrollTop(this.s.getScrollTop());
  }
  // この編集部品の色分けは後から届くので、帯の中では使わない
  colors(): Paint[] { return []; }
  private pad(ed: Ed, pads: Pad[]) {
    const key = this.line + JSON.stringify(pads), old = this.zones.get(ed);
    if (old?.key === key) return;
    ed.changeViewZones(a => {
      old?.ids.forEach(i => a.removeZone(i));
      this.zones.set(ed, { key, ids: pads.map(p => { const d = document.createElement('div'); d.className = 'spacer'; return a.addZone({ afterLineNumber: p.line, heightInPx: p.n * this.line, domNode: d }); }) });
    });
  }
  choose(ids: readonly number[], c: Choice) {
    if (!ids.length) return;
    const p = place(this.at, ids.map(id => ({ id, text: replacement(this.m, id, c), choice: c })), this.starts), all = c === 'edited' ? this.text() : '';
    // 文字が変わらない選択でも、Undo の段を作るために同じ内容で置き換える
    if (c === 'edited') p.edits = ids.map(id => { const { from, to } = this.at[id]!; return { from, to, insert: all.slice(from, to) }; });
    this.run(p);
  }
  append(id: number, side: Side) { this.run(append(this.at, id, replacement(this.m, id, side)!, this.starts)); }
  put(id: number, c: Choice, text: string) { this.run(place(this.at, [{ id, text, choice: c }], this.starts)); }
  restore(text: string, places: readonly Place[]) { this.run({ edits: [{ from: 0, to: this.s.getModel()!.getValueLength(), insert: text }], sets: [...places] }); }
  places() { return this.at; }
  private run({ edits, sets }: Plan) {
    const model = this.s.getModel()!, p = (o: number) => model.getPositionAt(o);
    const next = follow(this.at, ordered(edits.map(e => ({ from: e.from, to: e.to, size: e.insert.length }))), sets, this.starts);
    this.busy = true;
    this.s.pushUndoStop();
    model.pushEditOperations(null, edits.map(e => ({ range: monaco.Range.fromPositions(p(e.from), p(e.to)), text: e.insert, forceMoveMarkers: false })), () => null);
    this.s.pushUndoStop();
    this.busy = false;
    this.at = next;
    this.snap();
    this.refresh();
  }
  private marked?: [monaco.editor.IEditorDecorationsCollection, monaco.editor.IEditorDecorationsCollection];
  highlight(k: { local: Mark[]; remote: Mark[] }) {
    // 付け直すときに重ならないように、同じ入れ物を使う
    this.marked ??= [this.l.createDecorationsCollection([]), this.r.createDecorationsCollection([])];
    this.marked[0].set(this.inline(this.l, k.local)); this.marked[1].set(this.inline(this.r, k.remote));
  }
  highlightResult(k: Mark[]) { this.words.set(this.inline(this.s, k)); }
  private inline(ed: Ed, list: Mark[]) {
    return list.map(x => {
      const s = markSpan(x, ed.getModel()!.getLineContent(x.line + 1));
      return { range: new monaco.Range(x.line + 1, s.from + 1, x.line + 1, s.to + 1), options: { inlineClassName: s.cls } };
    });
  }
  // 編集欄への命令ではウィンドウが非アクティブなときに効かないため、文書に直接行う
  undo() { void this.s.getModel()!.undo(); }
  redo() { void this.s.getModel()!.redo(); }
  focus() { this.s.focus(); }
  find() {
    const ed = [this.l, this.s, this.r].find(e => e.hasTextFocus()) ?? (this.s.getContainerDomNode().offsetWidth ? this.s : this.l);
    ed.focus(); void ed.getAction('actions.find')!.run();
  }
  piece(id: number) { const x = this.at[id]!, m = this.s.getModel()!; return m.getValueInRange(monaco.Range.fromPositions(m.getPositionAt(x.from), m.getPositionAt(x.to)), monaco.editor.EndOfLinePreference.LF); }
  mark(id: number) { this.now = id; this.refresh(false); }
  text() { return this.s.getModel()!.getValue(monaco.editor.EndOfLinePreference.LF); }
  states(): State[] { const model = this.s.getModel()!; return lineSpans(this.at, o => { const p = model.getPositionAt(o); return { line: p.lineNumber - 1, start: p.column === 1 }; }); }
  reveal(id: number) {
    const x = this.states()[id]!; this.now = id; this.refresh(false); this.s.setPosition({ lineNumber: x.from + 1, column: 1 });
    this.show(id); this.follow(id); this.s.focus();
  }
  cursor(side: Side) { return (side === 'local' ? this.l : this.r).getPosition()!.lineNumber - 1; }
  caret(line: number, col: number) { const p = { lineNumber: line + 1, column: col + 1 }; this.s.setPosition(p); this.s.revealPosition(p); this.s.focus(); }
  lock(on: boolean) { this.s.updateOptions({ readOnly: on }); }
  scrollTo(top: number) { (this.stacked ? this.l : this.s).setScrollTop(top); }
  top() { return -(this.stacked ? this.l : this.s).getScrollTop(); }
  selecting() { return [this.l, this.s, this.r].some(e => !e.getSelection()!.isEmpty()); }
  tops(): [number, number, number] { return [this.l.getScrollTop(), this.s.getScrollTop(), this.r.getScrollTop()]; }
}
export const editor: Editor = { name: 'Monaco', create: () => new Mo() };
