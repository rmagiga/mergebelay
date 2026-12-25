import { Compartment, EditorState, StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, drawSelection, highlightSpecialChars, keymap, lineNumbers, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, isolateHistory, redo, undo } from '@codemirror/commands';
import { bracketMatching, HighlightStyle, StreamLanguage, syntaxHighlighting, type Language } from '@codemirror/language';
import { headOf, languageOf, next, type Kind } from '../../core/highlight.ts';
import { openSearchPanel, search, searchKeymap } from '@codemirror/search';
import { tsxLanguage, typescriptLanguage } from '@codemirror/lang-javascript';
import { highlightTree, tags as t } from '@lezer/highlight';
import type { Merge, Choice, Side } from '../../core/merge.ts';
import { changeOf } from '../../core/compare.ts';
import { align, type Pad, type Pads } from '../../core/align.ts';
import type { Place } from '../../core/track.ts';
import type { Mark } from '../../core/words.ts';
import type { Paint } from '../wording.ts';
import { t as words } from '../../core/messages.ts';
import { viewOf, type View } from '../../core/view.ts';
import { above, marked, markSpan, sideAbove, regionClass as cls, type Adapter, type Editor, type Events } from '../adapter.ts';
import { lineStart, moveTints, regions, setRegion, tintLines, tintSpans, type Regions, type Tint } from './cm-state.ts';

class Spacer extends WidgetType {
  constructor(readonly n: number, readonly h: number) { super(); }
  override eq(o: Spacer) { return o.n === this.n && o.h === this.h; }
  override get estimatedHeight() { return this.n * this.h; }
  toDOM() { const d = document.createElement('div'); d.className = 'spacer'; d.style.height = this.n * this.h + 'px'; return d; }
}
const setMarks = StateEffect.define<Mark[]>();
const marksField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(v, tr) {
    v = v.map(tr.changes);
    for (const e of tr.effects) if (e.is(setMarks)) v = Decoration.set(e.value.map(k => { const l = tr.state.doc.line(k.line + 1), s = markSpan(k, l.text); return Decoration.mark({ class: s.cls }).range(l.from + s.from, l.from + s.to); }), true);
    return v;
  },
  provide: f => EditorView.decorations.from(f),
});
const setSide = StateEffect.define<{ pads: Pad[]; cls: string[] }>();
const setNow = StateEffect.define<number>();
const redraw = StateEffect.define<null>();
const nowField = StateField.define<number>({ create: () => -1, update(v, tr) { for (const e of tr.effects) if (e.is(setNow)) v = e.value; return v; } });

/** 高さをそろえる空白。スクロールの長さが変わるので、見えない所の分も作る */
const spacers = (s: EditorState, pads: readonly Pad[], h: number): DecorationSet =>
  Decoration.set(pads.map(p => Decoration.widget({ widget: new Spacer(p.n, h), block: true, side: p.line >= s.doc.lines ? 1 : -1 }).range(lineStart(s, p.line))), true);
/** 領域の色。行の高さは変わらないので、見えている範囲の分だけを作る */
const tinted = (tints: StateField<readonly Tint[]>): Extension => [tints, ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(v: EditorView) { this.decorations = this.draw(v); }
  update(u: ViewUpdate) { if (u.docChanged || u.viewportChanged || u.state.field(tints) !== u.startState.field(tints)) this.decorations = this.draw(u.view); }
  private draw(v: EditorView) { return Decoration.set(tintLines(v.state, v.state.field(tints), v.viewport.from, v.viewport.to).map(x => Decoration.line({ class: x.cls }).range(x.at)), true); }
}, { decorations: x => x.decorations })];

/** 色はすべて style.css の変数から取る。明るさの切り替えでは、何もしなくてよい */
const theme = EditorView.theme({
  '&': { height: '100%', fontSize: 'var(--code-size)', color: 'var(--ink)', backgroundColor: 'var(--paper)' }, '&.cm-focused': { outline: '1px dotted var(--mute)' }, '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: 'var(--code-line)' }, '.cm-content': { padding: '0', caretColor: 'var(--ink)' },
  '.cm-activeLine, .cm-activeLineGutter': { background: 'none' }, '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--ink)' }, '.cm-gutters': { backgroundColor: 'var(--soft)', color: 'var(--mute)', borderRight: '1px solid var(--line)' },
  '& > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': { background: 'var(--pick)' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--wash)' }, '&.cm-focused .cm-nonmatchingBracket': { backgroundColor: 'transparent', outline: '1px solid var(--bad)' }, '.cm-specialChar': { color: 'var(--bad)' },
  '.cm-searchMatch': { backgroundColor: 'var(--pick)' }, '.cm-searchMatch-selected': { outline: '2px solid var(--ink)' }, // 検索欄は行の上に重ねる。欄の分だけ縮めると、ほかの列と高さがずれる
  '.cm-panels': { backgroundColor: 'var(--soft)', color: 'var(--ink)', position: 'absolute', left: '0', right: '0' }, '.cm-panels-bottom': { bottom: '0', borderTop: '1px solid var(--line)' },
  '.cm-textfield': { backgroundColor: 'var(--paper)', border: '1px solid var(--line)', borderRadius: '5px' }, '.cm-button': { backgroundImage: 'none', backgroundColor: 'var(--paper)', border: '1px solid var(--line)', borderRadius: '5px' },
});
const paints = HighlightStyle.define([
  { tag: [t.keyword, t.modifier], color: 'var(--s-word)' }, { tag: [t.string, t.regexp, t.escape, t.special(t.string)], color: 'var(--s-text)' }, { tag: [t.literal, t.atom, t.bool, t.number], color: 'var(--s-num)' },
  { tag: [t.definition(t.variableName), t.definition(t.propertyName), t.local(t.variableName)], color: 'var(--s-name)' }, { tag: [t.typeName, t.className, t.namespace], color: 'var(--s-type)' }, { tag: [t.comment, t.meta], color: 'var(--s-note)' }, { tag: t.invalid, color: 'var(--bad)' },
]);
const common = (): Extension => [lineNumbers(), highlightSpecialChars(), drawSelection(), bracketMatching(), search(), EditorState.phrases.of(words.search), syntaxHighlighting(paints), theme];

/** core の種類のうち、CodeMirror で名前の違うもの */
const TOKENS: { [k in Kind]?: string } = { type: 'typeName', name: 'propertyName.definition' };
/** JS/TS/JSON 以外は、core の小さな規則を CodeMirror の形にする */
function language(file: string, head: string): Language | null {
  const r = languageOf(file, head);
  if (r === 'script') return typescriptLanguage;
  if (r === 'jsx') return tsxLanguage;
  return r && StreamLanguage.define<{ open: string }>({
    name: r.name, startState: () => ({ open: r.start ?? '' }),
    token(stream, st) { const x = next(stream.string, stream.pos, st.open, r); stream.pos = x.to; st.open = x.state; return x.kind && (TOKENS[x.kind] ?? x.kind); },
  });
}

class CM implements Adapter {
  private readonly locked = new Compartment();
  private readonly tab = new Compartment();
  private readonly rightLock = new Compartment();
  private readonly spots = new Compartment();
  private view = viewOf(null, null);
  get line() { return this.view.line; }
  private lang: Language | null = null;
  stacked = false;
  private m!: Merge; l!: EditorView; s!: EditorView; r!: EditorView; private g!: Regions;
  mount(h: Parameters<Adapter['mount']>[0], mm: Merge, on: Events, file: string) {
    const m = this.m = mm; this.g = regions(m); this.lang = language(file, headOf(m.local.length ? m.local : m.remote));
    const resultPads = StateField.define<DecorationSet>({
      create: s => spacers(s, this.pads(s).result, this.line),
      update: (v, tr) => tr.docChanged || tr.effects.some(e => e.is(setRegion) || e.is(redraw)) ? spacers(tr.state, this.pads(tr.state).result, this.line) : v,
      provide: f => EditorView.decorations.from(f),
    });
    const resultTints = StateField.define<readonly Tint[]>({
      create: s => this.resultTints(s),
      update: (v, tr) => tr.docChanged || tr.effects.some(e => e.is(setRegion) || e.is(setNow)) ? this.resultTints(tr.state) : v,
    });
    const side = (name: Side): Extension => {
      const lock = EditorState.readOnly.of(true);
      return [name === 'local' ? lock : [this.rightLock.of(lock), history(), keymap.of(historyKeymap)], marksField, StateField.define<DecorationSet>({
        create: () => Decoration.none,
        update: (v, tr) => { v = v.map(tr.changes); for (const e of tr.effects) if (e.is(setSide)) v = spacers(tr.state, e.value.pads, this.line); return v; },
        provide: f => EditorView.decorations.from(f),
      }), tinted(StateField.define<readonly Tint[]>({
        create: () => [],
        update: (v, tr) => { if (tr.docChanged) v = moveTints(v, tr.changes); for (const e of tr.effects) if (e.is(setSide)) { const c = e.value.cls; v = tintSpans(tr.state, this.m.regions.map(g => ({ ...marked(g[name]), cls: c[g.id]! }))); } return v; },
      })), EditorView.updateListener.of(u => {
        if (!u.transactions.some(t => t.isUserEvent('select'))) return;
        const line = u.state.doc.lineAt(u.state.selection.main.head).number - 1, g = this.m.regions.find(g => g[name].from <= line && line < g[name].to); if (g) on.enter(g.id);
      })];
    };
    const make = (parent: HTMLElement, lines: string[], ext: Extension) => new EditorView({ parent, state: EditorState.create({ doc: lines.join('\n'), extensions: [ext, common(), this.lang ?? [], this.tab.of(EditorState.tabSize.of(this.view.tab))] }) });
    this.l = make(h.local, m.local, [side('local'), keymap.of([...searchKeymap, ...defaultKeymap])]);
    this.r = make(h.remote, m.remote, [side('remote'), keymap.of([...searchKeymap, ...defaultKeymap])]);
    this.s = make(h.result, m.result, [this.spots.of(this.g.extension), this.locked.of([]), marksField, nowField, resultPads, tinted(resultTints), keymap.of([...historyKeymap, ...searchKeymap, ...defaultKeymap]),
      EditorView.updateListener.of(u => {
        if (u.docChanged || u.transactions.some(t => t.effects.some(e => e.is(setRegion)))) { this.side(); on.change(); }
        if (u.transactions.some(t => t.isUserEvent('select') || t.isUserEvent('input') || t.isUserEvent('delete'))) {
          const line = u.state.doc.lineAt(u.state.selection.main.head).number - 1, x = this.states().find(x => x.from <= line && line < x.to); if (x) on.enter(x.id);
        }
        if (u.geometryChanged) on.scroll();
      })]);
    this.side();
    const views = [this.l, this.s, this.r];
    this.s.scrollDOM.addEventListener('scroll', () => on.scroll());
    // そろえた列からも、遅れて通知が届く。それで元の列を動かすと、なめらかなスクロールが途中で止まるので、無視する
    const sent = new Map<EditorView, number>();
    for (const v of views) v.scrollDOM.addEventListener('scroll', () => {
      if (this.stacked) { on.scroll(); if (v === this.s) return; } // 上下のとき、結果は別に動く
      const top = v.scrollDOM.scrollTop; if (sent.get(v) === top) return;
      sent.delete(v); let end = top;
      for (const o of views) if (o !== v && !(this.stacked && o === this.s) && Math.abs(o.scrollDOM.scrollTop - top) > 0.5) { o.scrollDOM.scrollTop = top; sent.set(o, o.scrollDOM.scrollTop); end = Math.min(end, o.scrollDOM.scrollTop); }
      // 横のスクロールバーの有無で下端が違うときは、短いほうに合わせる
      if (top - end > 1) v.scrollDOM.scrollTop = end;
    });
  }
  /** 結果と左右の両方で使うので、状態ごとに1回だけ求める。違いや並べ方を変えたときは、必ず新しい状態になる */
  private pads(s: EditorState) { let v = this.padded.get(s); if (!v) this.padded.set(s, v = align(this.m, this.g.states(s), s.doc.lines, this.stacked)); return v; }
  private readonly padded = new WeakMap<EditorState, Pads>();
  /** 上下のとき、左右の列を領域へ動かす。右は、そろえる処理が追う */
  private follow(id: number) {
    if (!this.stacked || id < 0) return;
    const g = this.m.regions[id]!, n = sideAbove(g, this.l.scrollDOM.clientHeight / this.line);
    this.l.dispatch({ effects: EditorView.scrollIntoView(lineStart(this.l.state, g.local.from), { y: 'start', yMargin: n * this.line }) });
  }
  stack(on: boolean, id: number) {
    if (on === this.stacked) return;
    this.stacked = on; this.s.dispatch({ effects: redraw.of(null) }); this.side();
    this.show(id);
  }
  look(v: View, id: number) {
    this.view = v;
    // 空白の高さも変わるので、左右と結果をすべて描き直す
    this.last = { local: '', remote: '' };
    for (const e of [this.l, this.s, this.r]) e.dispatch({ effects: this.tab.reconfigure(EditorState.tabSize.of(v.tab)) });
    this.s.dispatch({ effects: redraw.of(null) }); this.side(); this.show(id);
  }
  /** 領域が見えるように、結果と左右を動かす */
  private show(id: number) {
    if (id < 0) return;
    const x = this.states()[id]!, n = above(this.m.regions[id]!, x, this.s.scrollDOM.clientHeight / this.line);
    this.s.dispatch({ effects: EditorView.scrollIntoView(lineStart(this.s.state, x.from), { y: 'start', yMargin: n * this.line }) });
    this.follow(id);
  }
  private resultTints(s: EditorState) {
    const now = s.field(nowField); return tintSpans(s, this.g.states(s).map(x => ({ ...marked(x), cls: cls(this.m.regions[x.id]!, x.choice, 'result', x, now === x.id) })));
  }
  private last = { local: '', remote: '' };
  /** 左右のペインの空白と色を、結果の状態に合わせる */
  private side() {
    const s = this.s.state, p = this.pads(s), st = this.g.states(s), now = s.field(nowField);
    for (const [name, view] of [['local', this.l], ['remote', this.r]] as const) {
      const v = { pads: p[name], cls: st.map(x => cls(this.m.regions[x.id]!, x.choice, name, this.m.regions[x.id]![name], now === x.id)) }, key = JSON.stringify(v);
      if (key !== this.last[name]) { this.last[name] = key; view.dispatch({ effects: setSide.of(v) }); }
    }
  }
  choose(ids: readonly number[], c: Choice) { const t = this.g.choose(this.s.state, ids, c); if (t) this.s.dispatch(t); }
  append(id: number, side: Side) { this.s.dispatch(this.g.append(this.s.state, id, side)); }
  put(id: number, c: Choice, text: string) { this.s.dispatch(this.g.put(this.s.state, id, c, text)); }
  restore(text: string, places: readonly Place[]) { this.s.dispatch(this.g.restore(this.s.state, text, places)); }
  places() { return this.g.places(this.s.state); }
  highlight(k: { local: Mark[]; remote: Mark[] }) { this.l.dispatch({ effects: setMarks.of(k.local) }); this.r.dispatch({ effects: setMarks.of(k.remote) }); }
  highlightResult(k: Mark[]) { this.s.dispatch({ effects: setMarks.of(k) }); }
  undo() { undo(this.s); }
  redo() { redo(this.s); }
  focus() { this.s.focus(); }
  find() { const v = [this.l, this.s, this.r].find(v => v.hasFocus) ?? (this.s.dom.offsetWidth ? this.s : this.l); openSearchPanel(v); }
  colors(text: string) { const out: Paint[] = []; if (this.lang) highlightTree(this.lang.parser.parse(text), paints, (from, to, cls) => out.push({ from, to, cls })); return out; }
  piece(id: number) { const x = this.places()[id]!; return this.s.state.sliceDoc(x.from, x.to); }
  mark(id: number) { this.s.dispatch({ effects: setNow.of(id) }); this.side(); }
  text() { return this.s.state.doc.toString(); }
  states() { return this.g.states(this.s.state); }
  reveal(id: number) {
    const s = this.s.state, x = this.g.states(s)[id]!, pos = lineStart(s, x.from), n = above(this.m.regions[id]!, x, this.s.scrollDOM.clientHeight / this.line);
    this.s.dispatch({ selection: { anchor: pos }, effects: [setNow.of(id), EditorView.scrollIntoView(pos, { y: 'start', yMargin: n * this.line })] }); this.side(); this.follow(id); this.s.focus();
  }
  edit(onInput: () => void) { this.r.dispatch({ effects: this.rightLock.reconfigure(EditorView.updateListener.of(u => { if (u.docChanged) onInput(); })) }); }
  right() { return this.r.state.doc.toString(); }
  setRight(text: string) { this.r.dispatch({ changes: changeOf(this.right(), text), annotations: isolateHistory.of('full'), userEvent: 'input' }); }
  undoRight() { undo(this.r); }
  redoRight() { redo(this.r); }
  refit(m: Merge) {
    this.m = m; this.g = regions(m); this.last = { local: '', remote: '' };
    // 結果の欄は隠れているが、左右の空白の計算に使うので、右と同じ中身にする
    this.s.dispatch({ changes: changeOf(this.text(), m.result.join('\n')), effects: this.spots.reconfigure(this.g.extension) });
    this.side();
  }
  cursor(side: Side) { const s = (side === 'local' ? this.l : this.r).state; return s.doc.lineAt(s.selection.main.head).number - 1; }
  caret(line: number, col: number) { this.s.dispatch({ selection: { anchor: this.s.state.doc.line(line + 1).from + col }, scrollIntoView: true }); this.s.focus(); }
  lock(on: boolean) { this.s.dispatch({ effects: this.locked.reconfigure(on ? EditorState.readOnly.of(true) : []) }); }
  scrollTo(top: number) { (this.stacked ? this.l : this.s).scrollDOM.scrollTop = top; }
  top() { const v = this.stacked ? this.l : this.s; return v.documentTop - v.dom.getBoundingClientRect().top; }
  selecting() { return [this.l, this.s, this.r].some(v => !v.state.selection.main.empty); }
  tops(): [number, number, number] { return [this.l.scrollDOM.scrollTop, this.s.scrollDOM.scrollTop, this.r.scrollDOM.scrollTop]; }
}
export const editor: Editor = { name: 'CodeMirror 6', create: () => new CM() };
