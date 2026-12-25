// HTML と XML、HTML に別の言語が混ざるもの(PHP、Vue、Svelte)の色分け。
// タグの中と外を分け、本文には文字参照のほか色を付けない
import { CSS, JS, LANGUAGES, PHP, SCSS, TEMPLATE } from './languages.ts';
import { match, nextPlain, type Kind, type Rules, type Token } from './rules.ts';

/** 名前で、ほかの言語の規則を引く */
const ruleOf = (name: string) => LANGUAGES.find(([, r]) => r.name === name)![1], CS = ruleOf('cs');
export type Dialect = 'html' | 'xml' | 'vue' | 'svelte' | 'astro' | 'razor';
const TEXT = /[^<&{@]+/y, REFERENCE = /&(?:#\d+|#[xX][\da-fA-F]+|[A-Za-z_][\w.-]*);/y;
/** 1つ目の組は始まりの記号、2つ目は名前。本文の「a < b」は、名前が続かないのでタグにしない */
const TAG = /<([/!]?)(?=([A-Za-z_\u0080-\uffff][\w:.\u0080-\uffff-]*))/y, NAME = /!?[A-Za-z_\u0080-\uffff][\w:.\u0080-\uffff-]*/y;
const ATTRIBUTE = /[^\s=<>"'/?]+/y, VALUE = /[^\s"'<>]+/y, SPACE = /\s+/y, BRACE = /\{(?:[#:/@][a-z]+)?/y;
const go = (to: number, kind: Kind | null, state = ''): Token => ({ to, kind, state });

/** 切れ端ごとに同じ行を探し直さないように、行と見つけた位置を覚える。head は見つけた所までの行 */
function finder(re: RegExp) {
  let last = { line: '', from: 0, end: -1, head: '' };
  return (line: string, pos: number) => {
    if (last.line !== line || pos < last.from || pos > last.end) { re.lastIndex = pos; const end = re.exec(line)?.index ?? line.length; last = { line, from: pos, end, head: line.slice(0, end) }; }
    return last;
  };
}

/** 中身をタグとして読まない要素。閉じるタグまでを、別の言語として読む */
const ENDS: { [element: string]: ReturnType<typeof finder> } = Object.fromEntries(['script', 'style', 'textarea', 'template'].map(n => [n, finder(new RegExp(`</${n}(?![\\w:.-])`, 'ig'))]));
const INNER: { [element: string]: Rules } = { script: JS, style: CSS, 'style.scss': SCSS };
/** lang や type の値から、中身の読み方を決める。none は色を付けない */
function inner(element: string, key: string, value: string) {
  const v = value.toLowerCase();
  if (element === 'script') return (key === 'lang' ? /^([jt]sx?|(java|type)script)?$/ : /^((text|application)\/(x-)?(java|ecma|type)script|text\/(babel|jsx)|module|importmap|speculationrules|.*json)?$/).test(v) ? element : 'script.none';
  if (element === 'style') return /scss|less/.test(v) ? 'style.scss' : /^((text\/)?(css|postcss))?$/.test(v) ? element : 'style.none';
  return element === 'template' && key === 'lang' && v !== 'html' ? 'template.none' : element;
}
/** 閉じるまで中身をまとめて読む要素の名前。ほかは空 */
function special(name: string, dialect: Dialect) {
  if (dialect === 'xml') return '';
  const html = dialect === 'html' || dialect === 'razor', n = html ? name.toLowerCase() : name;
  return (html ? /^(script|style|textarea)$/ : dialect === 'vue' ? /^(script|style|template)$/ : /^(script|style)$/).test(n) ? n : '';
}

/**
 * state の1文字目は今いる所で、残りはその続き。空は本文。
 * n タグの名前の前、t タグの中、" と ' 属性の値、# コメント、- 色を付けずに飛ばす所、
 * r script などの中身(要素、中の state)、v Vue の属性の式(引用符、戻る state、中の state)、
 * h ファイルの先頭と f 先頭のコード(Astro)、k Razor のコード(深さ、括弧、中の state)、e 本文や属性の中の式(括弧の深さ、戻る state、中の state)。
 * n・t・" と ' の続きは、! が宣言、? が処理命令、ほかは中身をまとめて読む要素の名前。
 * t の続きの先頭の * は、次の値が式であることを表す
 */
export function nextMarkup(line: string, pos: number, state: string, dialect: Dialect): Token {
  if (state === 'h') { if (/^---\s*$/.test(line)) return go(line.length, 'comment', 'f'); state = ''; }
  const mode = state[0], bound = mode === 't' && state[1] === '*', rest = state.slice(bound ? 2 : 1), braces = dialect === 'svelte' || dialect === 'astro', ch = line[pos]!;
  /** end まで進める。同じ行になければ、次の行へ続く */
  const until = (from: number, end: string, kind: Kind | null, open: string, after = '') => { const i = line.indexOf(end, from); return i < 0 ? go(line.length, kind, open) : go(i + end.length, kind, after); };
  if (mode === 'f') {
    if (pos === 0 && /^---\s*$/.test(line)) return go(line.length, 'comment');
    const x = nextPlain(line, pos, rest, JS); return go(x.to, x.kind, 'f' + x.state);
  }
  if (mode === '#') return until(pos, rest, 'comment', state);
  if (mode === 'v') {
    const [quote = '', back = '', ...more] = rest.split('\n'), within = more.join('\n'), i = line.indexOf(quote, pos);
    if (i === pos) return go(pos + 1, 'string', back);
    const x = nextPlain(i < 0 ? line : line.slice(0, i), pos, within, JS); return go(x.to, x.kind, `v${quote}\n${back}\n${x.state}`);
  }
  if (mode === 'k') return razorCode(line, pos, rest);
  if (mode === '-') return until(pos, rest, null, state);
  if (mode === '"' || mode === "'") return value(pos, mode, state, 't' + rest);
  /** 引用符の中。Svelte では、中の { } を式として読む */
  function value(from: number, quote: string, open: string, after: string): Token {
    const x = until(from, quote, 'string', open, after), brace = braces ? line.indexOf('{', from) : -1;
    return brace < 0 || brace >= x.to ? x : brace > from || from > pos ? go(brace, 'string', open) : go(brace + 1, null, `e1\n${open}\n`);
  }
  if (mode === 'e') {
    const [depth = '', back = '', ...more] = rest.split('\n'), within = more.join('\n'), deeper = (n: number) => `e${+depth + n}\n${back}\n${within}`;
    if (!within && dialect === 'vue' && line.startsWith('}}', pos)) return go(pos + 2, null, back);
    if (!within && braces && ch === '}') return go(pos + 1, null, depth === '1' ? back : deeper(-1));
    if (!within && braces && ch === '{') return go(pos + 1, null, deeper(1));
    const x = nextPlain(line, pos, within, JS); return go(x.to, x.kind, `e${depth}\n${back}\n${x.state}`);
  }
  if (mode === 'r') {
    const cut = rest.indexOf('\n'), name = rest.slice(0, cut), { end, head } = ENDS[name.split('.')[0]!]!(line, pos);
    if (pos < end) {
      const r = INNER[name]; if (!r) return go(end, null, end < line.length ? '' : state);
      const x = nextPlain(head, pos, rest.slice(cut + 1), r); return go(x.to, x.kind, `r${name}\n${x.state}`);
    }
  }
  if (mode === 'n') return go(pos + match(NAME, line, pos)![0].length, 'type', 't' + rest);
  if (braces && ch === '{') { const m = match(BRACE, line, pos)![0]; return go(pos + m.length, m.length > 1 ? 'keyword' : null, `e1\n${state}\n`); }
  if (mode === 't') {
    if (ch === '>') return go(pos + 1, null, !rest || rest === '!' || rest === '?' || rest === 'template' ? '' : `r${rest}\n`);
    if ((rest === '?' && line.startsWith('?>', pos)) || (dialect !== 'html' && dialect !== 'razor' && line.startsWith('/>', pos))) return go(pos + 2, null);
    if (ch === '"' || ch === "'") {
      if (bound) return go(pos + 1, 'string', `v${ch}\nt${rest}\n`);
      const x = value(pos + 1, ch, ch + rest, state), key = ENDS[rest] && /\s(lang|type)\s*=\s*$/i.exec(line.slice(0, pos))?.[1];
      return key && line[x.to - 1] === ch ? { ...x, state: 't' + inner(rest, key.toLowerCase(), line.slice(pos + 1, x.to - 1)) } : x;
    }
    // 宣言の [ ] の中には、別の宣言が並ぶ
    if (rest === '!' && ch === '[') return go(pos + 1, null);
    // 閉じる前に次のタグが始まったら、そこからやり直す
    if (ch !== '<') {
      const space = match(SPACE, line, pos); if (space) return go(pos + space[0].length, null, state);
      const value = line[pos - 1] === '=' && match(VALUE, line, pos); if (value) return go(pos + value[0].length, 'string', state);
      const name = match(ATTRIBUTE, line, pos); return name ? go(pos + name[0].length, 'name', dialect === 'vue' ? (/^(?:[:@#]|v-)/.test(name[0]) ? 't*' : 't') + rest : state) : go(pos + 1, null, state);
    }
  }
  if (dialect === 'vue' && line.startsWith('{{', pos)) return go(pos + 2, null, 'e0\n\n');
  if (line.startsWith('<!--', pos)) return until(pos + 4, '-->', 'comment', '#-->');
  if (line.startsWith('<![CDATA[', pos)) return until(pos + 9, ']]>', null, '-]]>');
  if (/^<\?xml(?![\w.])/.test(line.slice(pos, pos + 6))) return go(pos + 2, null, 'n?');
  // ほかの処理命令と、<% %> の雛形の中身は、別の言語
  if (line.startsWith('<?', pos)) return until(pos + 2, '?>', null, '-?>');
  if (line.startsWith('<%', pos)) return until(pos + 2, '%>', null, '-%>');
  if (dialect === 'razor' && ch === '@') return razor(line, pos);
  const tag = match(TAG, line, pos);
  if (tag?.[1] === '!') return go(pos + 1, null, 'n!');
  if (tag) return go(pos + tag[0].length, null, 'n' + (tag[1] ? '' : special(tag[2]!, dialect)));
  const ref = match(REFERENCE, line, pos); if (ref) return go(pos + ref[0].length, 'number');
  return go(pos + (match(TEXT, line, pos)?.[0].length ?? 1), null);
}

const WORD_BEFORE = /\w/, CODE = /@(?:(?:code|functions)\s*)?\{|@(?:code|functions)\s*$/y, STATEMENT = /@(?:addTagHelper|attribute|await|bind|case|do|else|for|foreach|if|implements|inherits|inject|layout|lock|model|namespace|page|rendermode|section|switch|try|typeparam|using|while)\b/y, VALUE_OF = /@[A-Za-z_]\w*(?:\.\w+)*/y;
/** Razor の、本文の中の @ */
function razor(line: string, pos: number): Token {
  // a@b.c はメールアドレス、@@ は @ そのもの
  if (line[pos + 1] === '@') return go(pos + 2, null);
  if (WORD_BEFORE.test(line[pos - 1] ?? '')) return go(pos + 1, null);
  if (line[pos + 1] === '*') { const i = line.indexOf('*@', pos + 2); return i < 0 ? go(line.length, 'comment', '#*@') : go(i + 2, 'comment'); }
  if (line[pos + 1] === '(') return go(pos + 2, null, 'k1(\n');
  const code = match(CODE, line, pos)?.[0]; if (code) return go(pos + code.length, null, code.endsWith('{') ? 'k1{\n' : 'k0{\n');
  const statement = match(STATEMENT, line, pos)?.[0]; if (statement) return go(pos + statement.length, 'keyword');
  const value = match(VALUE_OF, line, pos)?.[0]; return value ? go(pos + value.length, 'name') : go(pos + 1, null);
}
/** @{ } と @( ) の中の C#。タグで始まる行は、C# として読むと誤るので色を付けない */
function razorCode(line: string, pos: number, rest: string): Token {
  const cut = rest.indexOf('\n'), open = rest[cut - 1]!, depth = +rest.slice(0, cut - 1), within = rest.slice(cut + 1), ch = line[pos];
  const code = (n: number, inner = '') => `k${n}${open}\n${inner}`;
  if (!within) {
    if (open === '{' && pos === 0 && /^\s*(?:<[/!]?[A-Za-z]|@:)/.test(line)) return go(line.length, null, code(depth));
    if (ch === open) return go(pos + 1, null, code(depth + 1));
    if (ch === (open === '{' ? '}' : ')')) return go(pos + 1, null, depth <= 1 ? '' : code(depth - 1));
  }
  const x = nextPlain(line, pos, within, CS); return go(x.to, x.kind, code(depth, x.state));
}

/** HTML の途中に、記号で囲んで入る別の言語。rules がなければ、記号も含めてコメント */
interface Island { open: RegExp; close: string; rules: Rules | null }
interface Islands { find: ReturnType<typeof finder>; list: readonly Island[] }
const islands = (any: RegExp, ...list: Island[]): Islands => ({ find: finder(any), list });
const percent = (rules: Rules, ...comments: Island[]) => islands(/<%(?!%)/g, ...comments, { open: /<%[=@!:#-]?/y, close: '%>', rules });
const ISLANDS: { [mixed: string]: Islands } = {
  php: islands(/<\?(?:php(?!\w)|=|(?=\s|$))/ig, { open: /<\?(?:php|=)?/iy, close: '?>', rules: PHP }),
  erb: percent(ruleOf('rb'), { open: /<%#/y, close: '%>', rules: null }), ejs: percent(JS, { open: /<%#/y, close: '%>', rules: null }),
  jsp: percent(ruleOf('java'), { open: /<%--/y, close: '--%>', rules: null }), asp: percent(ruleOf('vb')), aspx: percent(CS, { open: /<%--/y, close: '--%>', rules: null }),
  hbs: islands(/\{\{/g, { open: /\{\{~?!--/y, close: '--}}', rules: null }, { open: /\{\{~?!/y, close: '}}', rules: null }, { open: /\{\{/y, close: '}}', rules: TEMPLATE }),
  jinja: islands(/\{[{%#]/g, { open: /\{#/y, close: '#}', rules: null }, { open: /\{%/y, close: '%}', rules: TEMPLATE }, { open: /\{\{/y, close: '}}', rules: TEMPLATE }),
};
export const islandsOf = (mixed?: string) => mixed ? ISLANDS[mixed] : undefined;
/** 記号はタグや属性の値の途中にも書けるので、先に見つけて切り分ける。state は、中なら P と番号と中の state、戻る state */
export function nextIslands(line: string, pos: number, state: string, { find, list }: Islands): Token {
  if (state[0] === 'P') {
    const cut = state.indexOf('\n'), n = +state[1]!, within = state.slice(2, cut), back = state.slice(cut + 1), { close, rules } = list[n]!;
    if (!rules) { const i = line.indexOf(close, pos); return i < 0 ? go(line.length, 'comment', state) : go(i + close.length, 'comment', back); }
    if (!within && line.startsWith(close, pos)) return go(pos + close.length, 'keyword', back);
    const x = nextPlain(line, pos, within, rules);
    // 行末までのコメントは、閉じる記号の前で終わる
    const stop = !within && !x.state && x.kind === 'comment' && !line.startsWith('/*', pos) ? line.indexOf(close, pos) : -1;
    return go(stop < 0 ? x.to : stop, x.kind, `P${n}${x.state}\n${back}`);
  }
  const { end, head } = find(line, pos); if (pos < end) return nextMarkup(head, pos, state, 'html');
  const n = list.findIndex(x => match(x.open, line, pos)), { open, close, rules } = list[n]!, to = pos + match(open, line, pos)![0].length;
  if (rules) return go(to, 'keyword', `P${n}\n${state}`);
  const i = line.indexOf(close, to); return i < 0 ? go(line.length, 'comment', `P${n}\n${state}`) : go(i + close.length, 'comment', state);
}
