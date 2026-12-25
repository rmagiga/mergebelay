// 2つのファイルの比較を、開いてから閉じるまで進める。同期点、除外、右側の保存、離れる確認を受け持つ
import { addSync, compare, moveAt, nextOf, readSkip, takeLeft, type Compare, type Sync } from '../core/compare.ts';
import type { Merge } from '../core/merge.ts';
import type { Move } from '../core/moves.ts';
import { readText, type TextFile } from '../core/text.ts';
import { why } from '../core/why.ts';
import type { CompareEditor } from './editor.ts';
import type { CannotEdit, CompareHost } from './host.ts';
import { RightEdit } from './right-edit.ts';

/** 利用者に知らせること。文言は画面が決める */
export type CompareNotice = { kind: 'unsaved' } | { kind: 'changed-outside' } | { kind: 'save-failed'; reason: string };
/** 最後にしたこと。帯に出す。行番号は 0 始まり */
export type Said = { kind: 'saved' } | { kind: 'synced'; left: number; right: number };
/** skip は除外する行、loose は空白の違いを無視するか。idle は手が止まってから比べ直すまでの時間(ミリ秒)。changed は見える状態が変わるたびに、moved は違いへ移るたびに呼ぶ */
export interface CompareOptions { skip?: string; loose?: boolean; idle?: number; changed?: (w: CompareWork) => void; moved?: () => void }

export class CompareWork {
  /** 今の対象の違い。-1 はなし。押した所なら、除外した違いのこともある */
  current = -1;
  /** 除外していない違いの番号 */
  shown: readonly number[] = [];
  syncs: readonly Sync[] = [];
  /** 除外する行の、正規表現 */
  skip: string;
  /** 除外する行の書き方に誤りがある */
  broken = false;
  /** 空白の違いを無視するか */
  loose: boolean;
  /** 右側に、保存していない変更がある */
  dirty = false;
  said: Said | null = null;
  notice: CompareNotice | null = null;
  readonly left: TextFile;
  readonly right: TextFile;
  /** 開いたファイルの名前。分からなければ null */
  readonly name: string | null;
  /** 右側を直せない理由。直せるなら null */
  readonly cannot: CannotEdit | null;
  /** 開始画面に戻って別のファイルを開く。戻れないときは null */
  readonly restart: (() => Promise<void>) | null;
  private result: Compare;
  private ed!: CompareEditor;
  private hold: (on: boolean) => void = () => {};
  private readonly edit: RightEdit | null;
  private readonly host: CompareHost;
  private readonly changed: (w: CompareWork) => void;
  private readonly moved: () => void;
  private readonly idle: number;
  /** 右側を直した後の、比べ直しの待ち */
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** ファイルを読んで比べる。編集部品を作ったら start を呼ぶ */
  static async load(host: CompareHost, options: CompareOptions = {}) {
    const raw = await host.open(), left = readText(raw.local), right = readText(raw.remote);
    return new CompareWork(host, left, right, raw.name ?? null, await host.editing(), await host.restarter(), options);
  }
  private constructor(host: CompareHost, left: TextFile, right: TextFile, name: string | null, cannot: CannotEdit | null, restart: (() => Promise<void>) | null, { skip = '', loose = false, idle = 200, changed = () => {}, moved = () => {} }: CompareOptions) {
    this.host = host; this.left = left; this.right = right; this.name = name; this.cannot = cannot; this.skip = skip; this.loose = loose; this.idle = idle; this.changed = changed; this.moved = moved;
    this.edit = cannot === null ? new RightEdit(right, (bytes, overwrite) => host.saveRight(bytes, overwrite)) : null;
    this.restart = restart && (() => this.leave('other', restart));
    this.result = compare(left.text, right.text);
  }
  /** 印を付けて、最初の違いを見せる */
  start(ed: CompareEditor) {
    this.ed = ed;
    if (this.edit) this.hold = this.host.guardClose(() => { this.notice = { kind: 'unsaved' }; this.tell(); });
    this.check(); this.refresh(); if (this.shown.length) this.go(this.shown[0]!);
  }

  get merge(): Merge { return this.result.merge; }
  /** 今の違いに移った行があれば、その移動 */
  get relocation(): Move | null { return moveAt(this.result, this.current); }
  /** 今の違いを、左の内容に戻せるか */
  get canRevert() { return !!this.edit && this.shown.includes(this.current); }

  /** 次か前の違いへ移る */
  move(d: 1 | -1) { this.fit(); const next = nextOf(this.shown, this.current, d); if (next !== null) this.go(next); }
  /** 利用者が、違いの中を押した。比べ直す前なら、番号が古いので使わない。今の対象は、比べ直すときに決まる */
  enter(id: number) { if (this.timer !== undefined) return; this.current = id; this.ed.mark(id); this.tell(); }
  exclude(pattern: string) { this.fit(); this.skip = pattern; this.refresh(); }
  ignoreSpace(on: boolean) { this.fit(); this.loose = on; this.paint(); this.tell(); }
  /** 左右のカーソルがある2行を対応させる */
  sync() {
    const left = this.ed.cursor('local'), right = this.ed.cursor('remote');
    this.said = { kind: 'synced', left, right }; this.resync(addSync(this.syncs, [left, right]));
  }
  unsync() { this.said = null; this.resync([]); }
  /** 右側が直された。打つたびに全文を比べると重いので、手が止まってから比べ直す */
  edited() {
    if (!this.edit) return;
    this.edit.edited(); this.said = null; this.syncs = []; this.notice = null;
    clearTimeout(this.timer); this.timer = setTimeout(() => this.fit(), this.idle);
    this.check(); this.tell();
  }
  /** 待っている比べ直しがあれば、すぐに済ませる。カーソルは動かさずに、違いと印を付け直す。違いの番号や位置を使う操作の前に呼ぶ */
  fit() {
    if (this.timer === undefined) return;
    this.recompare(); this.remark();
    const line = this.ed.cursor('remote'); this.current = this.shown.find(id => this.merge.regions[id]!.remote.to >= line) ?? this.shown.at(-1) ?? -1;
    if (this.current >= 0) this.ed.mark(this.current);
    this.tell();
  }
  /** 今の違いの右側を、左の内容にする */
  revert() {
    this.fit();
    if (!this.canRevert) return;
    const at = this.shown.indexOf(this.current);
    this.ed.setRight(takeLeft(this.merge, this.current));
    // 編集部品の知らせを受けた後に、比べ直して、次の違いへ移る
    queueMicrotask(() => { this.fit(); if (this.shown.length) this.go(this.shown[Math.min(at, this.shown.length - 1)]!); });
  }
  /** 開いた後にファイルが変わっていれば、一度は書かずに知らせる */
  async save() {
    if (!this.edit?.dirty(this.ed.right())) return;
    this.notice = null; this.tell();
    try {
      if (await this.edit.save(this.ed.right()) === 'changed') this.notice = { kind: 'changed-outside' }; else this.said = { kind: 'saved' };
    } catch (e) { this.notice = { kind: 'save-failed', reason: why(e) }; }
    this.check(); this.tell();
  }
  close() { return this.leave('close', () => this.host.finish('resolved')); }

  /** 保存していない変更があれば、同じ操作を2回するまで進まない */
  private async leave(what: string, run: () => Promise<void>) {
    if (this.edit && !this.edit.mayLeave(this.ed.right(), what)) { this.notice = { kind: 'unsaved' }; this.tell(); return; }
    this.unplan(); await run();
  }
  private tell() { this.changed(this); }
  private go(id: number) { this.current = id; this.ed.reveal(id); this.moved(); this.tell(); }
  private unplan() { clearTimeout(this.timer); this.timer = undefined; }
  private recompare() { this.unplan(); this.result = compare(this.left.text, this.edit ? this.ed.right() : this.right.text, this.syncs); this.ed.refit(this.merge); }
  private paint() { this.ed.highlight(this.result.marks(this.loose)); }
  /** 除外する行を決め直して、印を付け直す */
  private remark() { const { skip, broken } = readSkip(this.skip); this.broken = broken; this.shown = this.result.only(skip); this.paint(); }
  /** 色も付け直し、除外した所にいたら次に移る */
  private refresh() {
    this.remark(); this.ed.mark(this.current); this.tell();
    if (this.current >= 0 && !this.shown.includes(this.current)) this.move(1);
  }
  /** 同期点を変えると区切りが変わるので、比べ直して組み直す */
  private resync(next: readonly Sync[]) {
    const at = this.ed.cursor('local');
    this.syncs = next; this.recompare(); this.current = -1; this.refresh();
    // 対応させた行(解除したときは、左のカーソルがあった行)が見える違いへ移る
    const near = this.shown.find(id => this.merge.regions[id]!.local.to >= at) ?? this.shown[0]; if (near !== undefined) this.go(near);
  }
  /** 保存していないかどうかを調べ、閉じる操作を止めるかを決める */
  private check() { this.dirty = !!this.edit?.dirty(this.ed.right()); this.hold(this.dirty); }
}
