// マージ作業のテストで使う道具。外とのつなぎだけを偽物にし、編集部品の状態は製品と同じものを使う
import { EditorState, type TransactionSpec } from '@codemirror/state';
import { redo, undo } from '@codemirror/commands';
import type { ResultEditor } from '../src/app/editor.ts';
import type { FoundDraft, MergeHost } from '../src/app/host.ts';
import { MergeWork, type Options } from '../src/app/merge-work.ts';
import type { RawGit } from '../src/core/context.ts';
import type { Choice, Merge, Side } from '../src/core/merge.ts';
import type { Place } from '../src/core/track.ts';
import type { Unmerged } from '../src/core/files.ts';
import type { Log, LogQuery } from '../src/core/reason.ts';
import { regions, type Regions } from '../src/ui/editors/cm-state.ts';

const bytes = (s: string | Uint8Array) => typeof s === 'string' ? new TextEncoder().encode(s) : s;
const str = (b: Uint8Array) => new TextDecoder().decode(b);

/** メモリーの中だけで動く、外とのつなぎ */
export class MemoryHost implements MergeHost {
  /** 出力先の中身 */
  output = '前の内容\n';
  ended: 'resolved' | 'cancelled' | null = null;
  drafts = new Map<string, { text: string; at: number }>();
  git: RawGit = { files: {}, names: {} };
  /** 版の名前ごとの、変更理由。ない版は失敗にする */
  logs: Record<string, Log> = {};
  asked: LogQuery[] = [];
  files: Unmerged | null = null;
  /** 次からの操作を失敗させる */
  broken: { save?: string; draft?: string } = {};
  /** 途中保存を探す処理を、これが終わるまで待たせる */
  gate: Promise<void> = Promise.resolve();
  closing: (() => Promise<void>) | null = null;
  private readonly seen: string;
  private readonly inputs: [string | Uint8Array, string | Uint8Array, string | Uint8Array];
  constructor(base: string | Uint8Array, local: string | Uint8Array, remote: string | Uint8Array) { this.inputs = [base, local, remote]; this.seen = this.output; }
  async open() { const [base, local, remote] = this.inputs.map(bytes) as [Uint8Array, Uint8Array, Uint8Array]; return { base, local, remote }; }
  async gitState() { return this.git; }
  async unmerged() { if (!this.files) throw Error('no git'); return this.files; }
  async commits(q: LogQuery) { this.asked.push(q); const log = this.logs[q.tip]; if (!log) throw Error('no log'); return log; }
  async findDraft(key: string): Promise<FoundDraft> {
    await this.gate; if (this.broken.draft) throw Error(this.broken.draft);
    const old = [...this.drafts].filter(([k]) => k !== key).map(([, d]) => d.at); return { text: this.drafts.get(key)?.text ?? null, older: old.length ? Math.max(...old) : null };
  }
  async writeDraft(key: string, text: string) { if (this.broken.draft) throw Error(this.broken.draft); this.drafts.set(key, { text, at: 1 }); }
  async clearDrafts(keep: string | null) { for (const k of [...this.drafts.keys()]) if (k !== keep) this.drafts.delete(k); }
  async save(b: Uint8Array, overwrite: boolean) {
    if (this.broken.save) throw Error(this.broken.save);
    if (!overwrite && this.output !== this.seen) return 'changed' as const;
    this.output = str(b); return 'saved' as const;
  }
  async finish(how: 'resolved' | 'cancelled') { this.ended = how; }
  onClosing(run: () => Promise<void>) { this.closing = run; }
}

/** 画面のない編集欄。選択と Undo の処理は CodeMirror 用の製品のコードそのもの */
export class Headless implements ResultEditor {
  private s: EditorState; private readonly g: Regions; private readonly changed: () => void; private locked = false;
  shown = -1; marked = -1;
  constructor(m: Merge, changed: () => void) { this.g = regions(m); this.changed = changed; this.s = EditorState.create({ doc: m.result.join('\n'), extensions: this.g.extension }); }
  private run(t: TransactionSpec | null) { if (t) { this.s = this.s.update(t).state; this.changed(); } }
  choose(ids: readonly number[], c: Choice) { this.run(this.g.choose(this.s, ids, c)); }
  append(id: number, side: Side) { this.run(this.g.append(this.s, id, side)); }
  put(id: number, c: Choice, text: string) { this.run(this.g.put(this.s, id, c, text)); }
  restore(text: string, places: readonly Place[]) { this.run(this.g.restore(this.s, text, places)); }
  text() { return this.s.doc.toString(); }
  states() { return this.g.states(this.s); }
  places() { return this.g.places(this.s); }
  piece(id: number) { const x = this.places()[id]!; return this.s.sliceDoc(x.from, x.to); }
  mark(id: number) { this.marked = id; }
  reveal(id: number) { this.shown = this.marked = id; }
  lock(on: boolean) { this.locked = on; }
  /** 利用者が、ある文字の前に打ち込む */
  type(before: string, insert: string) { if (this.locked) return; const at = this.text().indexOf(before); if (at < 0) throw Error(`「${before}」がない`); this.run({ changes: { from: at, insert } }); }
  /** 利用者が、ある文字を消す */
  erase(text: string) { if (this.locked) return; const at = this.text().indexOf(text); if (at < 0) throw Error(`「${text}」がない`); this.run({ changes: { from: at, to: at + text.length } }); }
  private readonly view = () => ({ state: this.s, dispatch: (t: { state: EditorState }) => { this.s = t.state; this.changed(); } }) as never;
  undo() { undo(this.view()); }
  redo() { redo(this.view()); }
}

/** 開き始める。ready は使える状態になるまで */
export async function begin(host: MemoryHost, options: Options = {}) {
  const work = await MergeWork.load(host, { idle: 1, wait: 1, ...options }), ed = new Headless(work.merge, () => work.edited());
  return { work, ed, host, ready: work.start(ed) };
}
/** 開いて、使える状態まで進める */
export async function open(host: MemoryHost, options: Options = {}) { const x = await begin(host, options); await x.ready; return x; }
