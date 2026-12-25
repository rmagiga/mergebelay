// 色分けの入口。JS/TS/JSON は編集部品の解析を使い、ほかの言語は自分の規則(rules.ts、languages.ts)で分ける。
// 誤った色より、色なしの方がよい。迷う書き方には色を付けない
import { JS, LANGUAGES, PHP, PROGRAMS, XML } from './languages.ts';
import { nextMarkdown } from './markdown.ts';
import { islandsOf, nextIslands, nextMarkup, type Dialect } from './markup.ts';
import { nextPlain, type Rules, type Token } from './rules.ts';
export type { Kind, Rules } from './rules.ts';
/** 編集部品の解析が JSX を読めないときに使う */
export { JS } from './languages.ts';

/** 言語を見分けるのに使う、先頭の内容 */
export const headOf = (lines: readonly string[]) => lines.slice(0, 100).join('\n');
/**
 * ファイル名で決める。同じ名前を別の言語も使うときと、名前で分からないときは、先頭の内容 head も見る。null は色を付けない。
 * JSX を読む解析は <型>値 の書き方を誤って読むので、.ts には使わない
 */
export function languageOf(file: string, head = ''): 'script' | 'jsx' | Rules | null {
  const f = file.toLowerCase();
  if (/^\ufeff?<\?xml\s/.test(head)) return LANGUAGES.find(([name, r]) => r.mixed && name.test(f))?.[1] ?? XML;
  if (/\.([cm]?ts|json|jsonc|json5|jsonl|geojson|ipynb|webmanifest|code-workspace)$/.test(f)) return 'script';
  if (/\.([cm]?js|[jt]sx)$/.test(f)) return 'jsx';
  const named = LANGUAGES.find(([name, , when]) => name.test(f) && (!when || when.test(head)))?.[1]; if (named) return named;
  const run = /^#!\s*(?:\S*\/env\s+(?:-\S+\s+)*)?(?:\S*\/)?([\w.-]+)/.exec(head)?.[1];
  return run ? PROGRAMS.find(([name]) => name.test(run))?.[1] ?? null : null;
}

/** Markdown のコードの囲みに書かれる名前のうち、拡張子と違うもの */
const ALIASES: { [name: string]: string } = { python: 'py', ruby: 'rb', rust: 'rs', golang: 'go', kotlin: 'kt', csharp: 'cs', 'c#': 'cs', 'c++': 'cpp', shell: 'sh', powershell: 'ps1', pwsh: 'ps1', perl: 'pm', markdown: 'md', terraform: 'tf', protobuf: 'proto', make: 'mk', makefile: 'mk', batch: 'bat', vbnet: 'vb', cobol: 'cbl' };
function fenced(info: string): Rules | null {
  const n = info.toLowerCase(); if (/^(javascript|typescript|jsonc|json5)$/.test(n)) return JS;
  if (n === 'php') return PHP;
  const same = LANGUAGES.find(([, r]) => r.name === n)?.[1]; if (same) return same;
  const r = n ? languageOf('a.' + (Object.hasOwn(ALIASES, n) ? ALIASES[n] : n)) : null;
  return typeof r === 'string' ? JS : r;
}

/** pos から始まる切れ端の終わりと種類。state には、前の切れ端が返したものを渡す。最初は r.start */
export function next(line: string, pos: number, state: string, r: Rules): Token {
  if (r.mixed === 'md') return nextMarkdown(line, pos, state, fenced, next);
  const islands = islandsOf(r.mixed); if (islands) return nextIslands(line, pos, state, islands);
  return r.mixed ? nextMarkup(line, pos, state, r.mixed as Dialect) : nextPlain(line, pos, state, r);
}
