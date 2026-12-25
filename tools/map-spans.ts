// 消えた変更の照合を、過去のマージや固定の例で試すときに使う。製品では、編集部品が領域の範囲を追う
import { diffLines } from '../src/core/diff.ts';
import type { Span } from '../src/core/merge.ts';

/** 編集後の全文しかないときに、最初の結果での範囲を編集後の範囲へ移す */
export function mapSpans(before: readonly string[], after: readonly string[], spans: readonly Span[]): Span[] {
  const cs = diffLines(before, after);
  const at = (line: number, end: boolean) => {
    let d = 0;
    for (const c of cs) {
      if (c.a1 < line || (c.a1 === line && (end || c.a1 > c.a0))) { d = c.b1 - c.a1; continue; }
      if (c.a0 < line || (c.a0 === line && !end && c.a0 === c.a1)) return end ? c.b1 : c.b0;
      break;
    }
    return line + d;
  };
  return spans.map(s => { const from = at(s.from, false); return { from, to: Math.max(from, at(s.to, true)) }; });
}
