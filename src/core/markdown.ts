// Markdown の色分け。見出し、コード、リンク、コメントだけに色を付け、本文には付けない。
// コードの囲みの中は、書かれた名前の言語で色を付ける
import { YAML } from './languages.ts';
import { match, nextPlain, type Rules, type Token } from './rules.ts';

/** 1つ目の組は囲みの記号、2つ目は言語の名前。引用や箇条書きの中でも始まる */
const FENCE = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)?(`{3,}(?=[^`]*$)|~{3,})\s*\{?\.?([\w+#-]*)/, FENCE_END = /^[\s>]*(`{3,}|~{3,})\s*$/;
const HEADING = /^ {0,3}#{1,6}(\s|$)/, TEXT = /[^\\`[(<]+/y, TICKS = /`+/y;
const LABEL = /!?\[(?:[^[\]\\]|\\.|\[[^[\]]*\])*\](?=\()/y, TARGET = /\((?<=\]\()[^()]*(?:\([^()]*\)[^()]*)*\)/y;

/** state は、h がファイルの先頭、y が先頭の設定の中、c がコメントの中、f が囲みの中(記号、言語、中の言語の state を改行で区切る) */
export function nextMarkdown(line: string, pos: number, state: string, find: (name: string) => Rules | null, next: (line: string, pos: number, state: string, r: Rules) => Token): Token {
  const go = (to: number, kind: Token['kind'], open = '') => ({ to, kind, state: open });
  const comment = (from: number) => { const i = line.indexOf('-->', from); return i < 0 ? go(line.length, 'comment', 'c') : go(i + 3, 'comment'); };
  if (state === 'h') { if (/^---\s*$/.test(line)) return go(line.length, 'comment', 'y'); state = ''; }
  if (state[0] === 'y') {
    if (pos === 0 && /^(---|\.\.\.)\s*$/.test(line)) return go(line.length, 'comment');
    const x = nextPlain(line, pos, state.slice(1), YAML); return go(x.to, x.kind, 'y' + x.state);
  }
  if (state === 'c') return comment(pos);
  if (state) {
    const a = state.indexOf('\n'), b = state.indexOf('\n', a + 1), mark = state.slice(1, a), name = state.slice(a + 1, b);
    if (pos === 0 && FENCE_END.exec(line)?.[1]!.startsWith(mark)) return go(line.length, 'comment');
    const r = find(name); if (!r) return go(line.length, null, state);
    const x = next(line, pos, state.slice(b + 1), r); return go(x.to, x.kind, state.slice(0, b + 1) + x.state);
  }
  if (pos === 0) {
    const fence = FENCE.exec(line); if (fence) return go(line.length, 'comment', `f${fence[1]}\n${fence[2]}\n`);
    if (HEADING.test(line)) return go(line.length, 'keyword');
  }
  if (line[pos] === '\\') return go(Math.min(pos + 2, line.length), null);
  if (line.startsWith('<!--', pos)) return comment(pos + 4);
  const ticks = match(TICKS, line, pos)?.[0];
  if (ticks) {
    // 同じ数の ` が、同じ行にあるときだけコードにする
    for (let i = pos + ticks.length; (i = line.indexOf('`', i)) >= 0;) { const n = match(TICKS, line, i)![0].length; i += n; if (n === ticks.length) return go(i, 'string'); }
    return go(pos + ticks.length, null);
  }
  const label = match(LABEL, line, pos)?.[0]; if (label) return go(pos + label.length, 'type');
  const target = match(TARGET, line, pos)?.[0]; if (target) return go(pos + target.length, 'name');
  return go(pos + (match(TEXT, line, pos)?.[0].length ?? 1), null);
}
