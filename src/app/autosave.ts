// 途中保存を書く間合い。何を書くかは知らない

/** 変わるたびに書くと重いので、最初の1回はすぐに、続く変更は間を空けてまとめて書く */
export class AutoSave {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private dirty = false;
  private stopped = false;
  private next = 0;
  private fails = 0;
  private readonly write: () => Promise<unknown>;
  private readonly fail: (e: unknown) => void;
  private readonly wait: number;
  constructor(write: () => Promise<unknown>, fail: (e: unknown) => void, wait = 500) { this.write = write; this.fail = fail; this.wait = wait; }

  /** まだ書けていない変更があるか */
  get pending() { return this.dirty; }
  touch() { this.dirty = true; this.plan(); }
  private plan() {
    if (this.stopped || !this.dirty || this.running || this.timer !== undefined) return;
    this.timer = setTimeout(() => { this.timer = undefined; void this.run(); }, Math.max(0, this.next - performance.now()));
  }
  private run(): Promise<void> {
    this.dirty = false; const t = performance.now();
    return this.running = (async () => {
      // 失敗したら、次の変更を待たずに書き直す。続けて失敗するほど間を空ける
      try { await this.write(); this.fails = 0; } catch (e) { this.fails++; this.dirty = true; this.fail(e); }
      // 大きいファイルで書き込みに時間がかかるときは、その分だけ間を空ける
      const end = performance.now(); this.next = end + Math.max((this.wait || (this.fails ? 500 : 0)) * 2 ** Math.min(this.fails, 6), (end - t) * 10);
      this.running = null; this.plan();
    })();
  }
  /** 残っている変更をすぐに書き、終わるまで待つ */
  async flush() {
    clearTimeout(this.timer); this.timer = undefined; await this.running;
    clearTimeout(this.timer); this.timer = undefined; if (this.dirty && !this.stopped) await this.run();
  }
  /** これ以上書かせない。書いている途中なら、終わるまで待つ */
  async stop() { this.stopped = true; clearTimeout(this.timer); this.timer = undefined; await this.running; }
  resume() { this.stopped = false; this.plan(); }
}
