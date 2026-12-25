// 1つのファイルを開いてから、保存か中断で終えるまでの進行。画面にもアプリの種類にも触れない
import { describe, type Context } from '../core/context.ts';
import { replacement } from '../core/choice.ts';
import { ease } from '../core/easy.ts';
import { merge3, type Choice, type Kind, type Merge } from '../core/merge.ts';
import type { Place } from '../core/track.ts';
import { queue, type Queue } from '../core/files.ts';
import { queries, type Log } from '../core/reason.ts';
import { mergeFormat, readText, Unreadable, writeText, type Format, type TextFile } from '../core/text.ts';
import { History, inputsKey, pack, unpack, type Entry } from '../core/draft.ts';
import { Review } from '../core/review.ts';
import { why } from '../core/why.ts';
import { AutoSave } from './autosave.ts';
import type { Action, ResultEditor } from './editor.ts';
import type { MergeHost } from './host.ts';

/** preparing と saving の間は、操作も編集も受け付けない */
export type Phase = 'preparing' | 'working' | 'saving' | 'closed';
/** 1つの領域の今の様子。open は手つかず、typed は手で直したが未解決。at は何番目の競合か(競合でなければ0)、touched は選んだ内容から手で変えたか */
export interface Look { at: number; all: number; kind: Kind; choice: Choice; state: 'open' | 'typed' | 'done'; touched: boolean }
/** 利用者に知らせること。文言は画面が決める */
export type Notice = { kind: 'review'; count: number } | { kind: 'save-failed'; reason: string } | { kind: 'output-changed' } | { kind: 'draft-failed'; reason: string } | { kind: 'draft-unreadable'; reason: string };
/** 開いたときに見つかった途中保存。at は書いた時刻 */
export type DraftNews = { kind: 'resumed'; at: number } | { kind: 'stale'; at: number } | { kind: 'broken' };
/** idle は手が止まってから調べるまでの時間、wait は途中保存の間隔(ミリ秒)。changed は見える状態が変わるたびに呼ぶ */
export interface Options { idle?: number; wait?: number; changed?: (w: MergeWork) => void }

/** 左右の変更理由。調べられなかった側は null */
export interface Reasons { local: Log | null; remote: Log | null }

export class MergeWork {
  phase: Phase = 'preparing';
  /** 今の対象の領域。-1 はなし */
  current = -1;
  notice: Notice | null = null;
  draft: DraftNews | null = null;
  /** 警告、確認済み、判断の履歴、左右の名前のどれかを新しくするたびに増える */
  revision = 0;
  readonly review: Review;
  readonly history: History;
  readonly merge: Merge;
  readonly format: Format;
  readonly conflicts: readonly number[];
  /** 左右の名前と役割。git の状況から決められなければ null */
  context: Context | null = null;
  /** ほかに未解決のファイルがあるときの、順番 */
  files: Queue | null = null;
  /** 解いているファイルの名前。分からなければ空 */
  file = '';
  private ed!: ResultEditor;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly idle: number;
  private readonly changed: (w: MergeWork) => void;
  private first: { text: string; places: readonly Place[] } = { text: '', places: [] };
  /** 前に知らせた警告 */
  private warned = '';
  /** 簡単な競合。初めて使うときに調べる */
  private simple: ReadonlySet<number> | null = null;
  private readonly memos = new Map<number, string>();
  /** 調べた変更理由。調べている途中のものも入る */
  private readonly found = new Map<number, Promise<Reasons>>();
  private readonly host: MergeHost;
  private readonly sources: readonly TextFile[];
  private readonly key: Promise<string>;
  private readonly auto: AutoSave;

  static async load(host: MergeHost, options: Options = {}) {
    const raw = await host.open();
    const read = (which: 'base' | 'local' | 'remote') => { try { return readText(raw[which]); } catch (e) { throw e instanceof Unreadable ? new Unreadable(`${which.toUpperCase()}: ${e.message}`) : e; } };
    const work = new MergeWork(host, read('base'), read('local'), read('remote'), options);
    work.file = raw.name ?? '';
    return work;
  }
  private constructor(host: MergeHost, base: TextFile, local: TextFile, remote: TextFile, { idle = 300, wait, changed = () => {} }: Options) {
    this.idle = idle; this.changed = changed;
    this.host = host; this.sources = [local, remote, base];
    const m = this.merge = merge3(base.text, local.text, remote.text);
    this.review = new Review(m); this.history = new History(m);
    this.key = inputsKey([base.bytes, local.bytes, remote.bytes], m);
    this.auto = new AutoSave(() => this.writeDraft(), e => {
      // 出力先の変化の知らせは残す。消すと、もう一度の保存が上書きにならず、保存できなくなる。閉じる途中なら、途中保存できないことを優先する
      if (this.phase === 'working' && this.notice?.kind === 'output-changed') return;
      this.notice = { kind: 'draft-failed', reason: why(e) }; this.tell();
    }, wait ?? host.draftWait);
    host.onClosing(() => this.close());
    this.format = mergeFormat(m.noBase ? null : base, local, remote);
    this.conflicts = m.regions.filter(r => r.kind === 'conflict').map(r => r.id);
  }
  async start(ed: ResultEditor) {
    this.ed = ed; ed.lock(true); this.first = { text: ed.text(), places: ed.places() };
    if (this.conflicts.length) this.go(this.conflicts[0]!);
    // 途中保存が読めなくても、作業は最初から始められる
    try { await this.resume(); } catch (e) { this.notice = { kind: 'draft-unreadable', reason: why(e) }; }
    if (this.phase !== 'preparing') return; // 準備の間に閉じられた
    this.phase = 'working'; ed.lock(false); this.later(); this.tell();
    // 左右の名前は、決まらなくても作業はできる
    try { this.context = describe(await this.host.gitState()); this.revision++; this.tell(); } catch (e) { console.error(e); }
    try { const u = await this.host.unmerged(); this.files = u && queue(u); this.tell(); } catch (e) { console.error(e); }
  }
  private tell() { this.changed(this); }
  /** 打つたびに全文を調べると重いので、手が止まってから調べる */
  private later() { clearTimeout(this.timer); this.timer = setTimeout(() => this.check(), this.idle); }
  /** 前回の続きがあれば戻す */
  private async resume() {
    const found = await this.host.findDraft(await this.key), d = found.text === null ? null : unpack(found.text, this.merge);
    if (!d) { this.draft = found.text !== null ? { kind: 'broken' } : found.older !== null ? { kind: 'stale', at: found.older } : null; return; }
    this.review.confirm(d.confirmed); this.ed.restore(d.text, d.places); this.history.load(d);
    for (const [id, text] of d.memos ?? []) this.memos.set(id, text);
    if (d.current >= 0) this.go(d.current);
    this.draft = { kind: 'resumed', at: d.at };
  }
  /** 使えなかった途中保存を消す。今の作業の分は残す */
  async discardDrafts() {
    const keep = this.draft?.kind === 'stale' ? await this.key : null;
    try { await this.host.clearDrafts(keep); this.draft = null; } catch (e) { this.notice = { kind: 'draft-unreadable', reason: why(e) }; }
    this.tell();
  }
  /** 途中保存についての案内を閉じる */
  dismissDraft() { this.draft = null; this.tell(); }
  /** 途中保存から再開した内容を捨てる。やり直した後でも、Undo か履歴で戻れる */
  restart() { if (!this.begin()) return; this.draft = null; this.ed.restore(this.first.text, this.first.places); if (this.conflicts.length) this.go(this.conflicts[0]!); }
  /** 編集部品が、文字か選択の変化を知らせる */
  edited() { if (this.phase === 'preparing') return; this.auto.touch(); this.later(); this.tell(); }
  /** 利用者の操作を受け付けるか。受け付けたら、直前までの判断を履歴に残し、前の知らせは消す */
  private begin() { if (this.phase !== 'working') return false; this.record(); if (this.notice) { this.notice = null; this.tell(); } return true; }
  private record() { this.history.record(this.ed.text(), this.ed.places(), Date.now()); }
  private async writeDraft() {
    this.record();
    await this.host.writeDraft(await this.key, pack({ at: Date.now(), text: this.ed.text(), places: [...this.ed.places()], current: this.current, confirmed: this.review.keys(), history: this.history.entries, memos: [...this.memos] }));
    if (this.notice?.kind === 'draft-failed') { this.notice = null; this.tell(); }
  }
  /** 出力先を変えずに終える */
  async cancel() {
    if (this.phase !== 'working') return;
    const told = this.notice?.kind === 'draft-failed';
    await this.flush();
    // 途中保存できないときは、終えると作業が消える。知らせる前には終えない
    if (this.auto.pending && !told) { this.phase = 'working'; this.ed.lock(false); this.tell(); return; }
    await this.finish();
  }
  private async flush() { this.phase = 'saving'; this.ed.lock(true); await this.auto.flush(); }
  private async finish() { clearTimeout(this.timer); this.phase = 'closed'; await this.auto.stop(); await this.host.finish('cancelled'); }
  /** 窓やタブが閉じられる。最後の変更まで途中保存してから終える */
  async close() {
    if (this.phase === 'saving' || this.phase === 'closed') return;
    if (this.phase === 'working') await this.flush();
    await this.finish();
  }

  rest(): number[] { const st = this.ed.states(); return this.conflicts.filter(id => st[id]!.choice === 'none'); }
  /** 未解決のうち、簡単な競合 */
  easy(): number[] {
    // 元のファイルだけで決まる。画面を直すたびに呼ばれるので、1回だけ調べる
    const simple = this.simple ??= new Set(this.conflicts.filter(id => ease(this.merge, id) !== null));
    return this.rest().filter(id => simple.has(id));
  }
  /** 結果の中の、その領域の今の内容 */
  content(id: number) { return this.ed.piece(id); }
  /** 結果の中で、今その領域が始まる行 */
  startOf(id: number) { return this.ed.states()[id]!.from; }
  /** その競合に書き残したメモ。なければ空 */
  memo(id: number) { return this.memos.get(id) ?? ''; }
  /** メモを書いた競合 */
  memoed(): number[] { return this.conflicts.filter(id => this.memos.has(id)); }
  /** 打つたびに呼ばれる。空白だけなら消す。結果には触れないので、Undo の対象ではない */
  setMemo(id: number, text: string) {
    if (this.phase !== 'working' || text === this.memo(id)) return;
    if (text.trim()) this.memos.set(id, text); else this.memos.delete(id);
    this.auto.touch(); this.revision++; this.tell();
  }
  /** その領域の様子 */
  look(id: number): Look {
    const { kind } = this.merge.regions[id]!, { choice } = this.ed.states()[id]!, p = this.first.places[id]!;
    const touched = choice !== 'edited' && this.ed.piece(id) !== (choice === 'none' ? this.first.text.slice(p.from, p.to) : replacement(this.merge, id, choice));
    return { at: this.conflicts.indexOf(id) + 1, all: this.conflicts.length, kind, choice, touched, state: kind !== 'conflict' || choice !== 'none' ? 'done' : touched ? 'typed' : 'open' };
  }
  private asks(id: number) { return this.context && this.merge.regions[id]!.kind === 'conflict' ? queries(this.context.op, this.merge, id) : null; }
  /** その競合の変更理由を調べられるか */
  explains(id: number) { return this.asks(id) !== null; }
  /** 左右が、その競合の行をなぜ変えたか。利用者が開いたときだけ調べ、結果は使い回す */
  async reasons(id: number): Promise<Reasons | null> {
    const q = this.asks(id); if (!q) return null;
    let found = this.found.get(id);
    if (!found) this.found.set(id, found = Promise.all([q.local, q.remote].map(x => this.host.commits(x).catch(() => null))).then(([local, remote]) => ({ local: local!, remote: remote! })));
    const r = await found;
    // 調べられなかった側があれば、次は調べ直す
    if ((!r.local || !r.remote) && this.found.get(id) === found) this.found.delete(id);
    return r;
  }
  /** 利用者が、その領域にカーソルを置いた */
  enter(id: number) { if (this.phase === 'preparing' || id === this.current) return; this.current = id; this.ed.mark(id); this.tell(); }
  go(id: number) { this.current = id; this.ed.reveal(id); this.tell(); }
  private next(list: readonly number[], d: 1 | -1) {
    if (list.length) this.go(d > 0 ? list.find(id => id > this.current) ?? list[0]! : list.findLast(id => id < this.current) ?? list[list.length - 1]!);
  }
  /** 残りがあるうちは未解決の競合だけを、なくなれば全部の競合を回る */
  move(d: 1 | -1) { const open = this.rest(); this.next(open.length ? open : this.conflicts, d); }
  /** 簡単な競合を、先に片付けられるように回る */
  goEasy() { this.next(this.easy(), 1); }
  /** 自動で取り込んだ所も含めて、すべての領域を回る */
  step(d: 1 | -1) { this.next(this.merge.regions.map(r => r.id), d); }
  /** id を省くと、今の対象を変える */
  pick(c: Choice, id = this.current) { if (!this.begin()) return; this.enter(id); if (this.current >= 0 && !(this.merge.noBase && c === 'base')) this.ed.choose([this.current], c); }
  /** 行を選んで組み立てた内容を入れる。手直しを受け付けたのと同じ扱い */
  compose(id: number, text: string) { if (!this.begin()) return; this.enter(id); this.ed.put(id, 'edited', text); }
  pickRest(c: Choice) { if (!this.begin()) return; const ids = this.rest(); if (ids.length) this.ed.choose(ids, c); }
  act(id: number, a: Action) {
    if (!this.begin()) return;
    this.enter(id);
    if (a === 'empty') return this.ed.choose([id], 'empty');
    const side = a.endsWith('Local') ? 'local' : 'remote';
    if (a.startsWith('take')) return this.ed.choose([id], side);
    const { kind } = this.merge.regions[id]!, c = this.ed.states()[id]!.choice, now = c === 'none' && kind !== 'conflict' ? kind : c;
    // 手で直した内容は残して、その後ろに足す
    if (this.look(id).touched) return this.ed.append(id, side);
    // まだ何も選んでいなければ、その側だけを入れる。もう入っている側は二重に足さない
    if (now === 'none' || now === 'empty') this.ed.choose([id], side);
    else if (now === 'base' || now === 'edited') this.ed.append(id, side);
    else if ((now === 'local' || now === 'remote') && now !== side) this.ed.choose([id], now === 'local' ? 'localRemote' : 'remoteLocal');
  }
  /** 今の結果を調べ直す */
  check() { clearTimeout(this.timer); this.record(); this.review.update(this.ed.text().split('\n'), this.ed.states()); this.settle(); }
  /** 警告がなくなれば、保存の前の知らせも消す */
  private settle() { if (this.notice?.kind === 'review' && !this.review.open().length) this.notice = null; this.revision++; this.tell(); }
  /** 判断の履歴から、その領域だけを戻す */
  revert(e: Entry) { if (!this.begin()) return; this.ed.put(e.region, e.choice, e.text); this.go(e.region); this.check(); }
  /** 警告や自動で取り込んだ所を、確認済みにするか、外す */
  confirm(keys: readonly string[], on = true) {
    this.review.confirm(keys, on); this.auto.touch(); this.settle();
  }
  async save() {
    if (this.phase !== 'working' || this.rest().length) return;
    const overwrite = this.notice?.kind === 'output-changed';
    this.check();
    // 知らせるのは1回だけ。同じ警告のままもう一度保存すれば、止めずに保存する
    const open = this.review.open(), key = open.map(w => w.key).join('\n');
    if (key && key !== this.warned) { this.warned = key; this.notice = { kind: 'review', count: open.length }; this.tell(); return; }
    this.phase = 'saving'; this.ed.lock(true); this.tell(); await this.auto.stop();
    try {
      const bytes = writeText(this.ed.text(), this.format, this.sources);
      if (await this.host.save(bytes, overwrite) === 'changed') { this.back({ kind: 'output-changed' }); return; }
      // 消せなくても、結果は保存できている。残ったものは期限で消える
      await this.host.clearDrafts(null).catch(() => {});
      clearTimeout(this.timer); this.phase = 'closed'; await this.host.finish('resolved');
    } catch (e) { this.back({ kind: 'save-failed', reason: why(e) }); this.auto.touch(); }
  }
  /** 保存できなかったので、作業に戻る */
  private back(notice: Notice) { this.phase = 'working'; this.ed.lock(false); this.notice = notice; this.auto.resume(); this.tell(); }
}
