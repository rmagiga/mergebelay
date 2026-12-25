// 色分けの規則の仕組み。コメント・文字列・数値・予約語だけを、行ごとに分ける
/** type はタグの名前、name は属性の名前 */
export type Kind = 'keyword' | 'string' | 'number' | 'comment' | 'type' | 'name';
/** 切れ端の終わりと種類。state は、次の切れ端へ引き継ぐ */
export interface Token { to: number; kind: Kind | null; state: string }
/** 行をまたげるコメントと文字列 */
export interface Span {
  open: RegExp;
  /** 閉じ方。始まりで決まるものは、その一致から作る */
  end: string | ((open: RegExpExecArray) => string);
  kind: 'comment' | 'string';
  /** 次の1文字を打ち消す印 */
  esc?: string;
  /** 閉じ方を2つ続けると、閉じずに続く */
  twice?: boolean;
  /** 閉じ方に見えても、読み飛ばす書き方 */
  skip?: RegExp;
  /** 入れ子を数えるときの、内側の始まり */
  nest?: string;
  /** ${ } の中に、式と別の ` を入れ子にできる */
  holes?: boolean;
  /** 行の全体で閉じる。word は行の先頭の語だけを見る。start は字下げの後の語だけを見る */
  row?: 'whole' | 'word' | 'start';
  /** 中身は次の行から始まる。始まりの行の残りは、ふつうに読む */
  later?: boolean;
}
export interface Rules {
  name: string;
  /** 行末までのコメントの始まり */
  line: RegExp | null;
  spans: readonly Span[];
  /** 同じ行で閉じるときだけ、文字列とする引用符。esc の次の文字を打ち消す */
  quotes: string;
  esc: string;
  /** quotes と同じだが、打ち消す印がなく、2つ続けると引用符そのものになる */
  raw: string;
  /** ' は1文字だけを囲む */
  char: boolean;
  word: RegExp;
  words: ReadonlySet<string>;
  /** 予約語の大文字と小文字を区別しない */
  anyCase: boolean;
  /** 行の先頭にあり、後ろが空白のときだけ予約語とする */
  lead: boolean;
  /** 数値に色を付けない。文章が主なもの */
  prose: boolean;
  /** ほかの規則より先に見る書き方。正規表現は、割り算と区別できるときだけ一致させる */
  marks: readonly (readonly [RegExp, Kind])[];
  /** 最初の行の前の state。ファイルの先頭だけに書けるものがあるとき */
  start?: string;
  /** タグの中と外を分けるか、途中で別の言語へ切り替わるもの。ほかの規則は使わない */
  mixed?: 'html' | 'xml' | 'vue' | 'svelte' | 'astro' | 'razor' | 'php' | 'erb' | 'ejs' | 'jsp' | 'asp' | 'aspx' | 'hbs' | 'jinja' | 'md';
}

const WORD = /[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*/y, NUMBER = /(?:0[xXbBoO][\da-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)[A-Za-z%]*/y, CHAR = /'(?:\\[^']+|[^'\\])'/y;
export type Part = Partial<Omit<Rules, 'name' | 'words'>>;
export const rules = (name: string, words: string, part: Part): Rules => ({ name, words: new Set(words.split(' ')), line: null, spans: [], quotes: '"\'', esc: '\\', raw: '', char: false, word: WORD, anyCase: false, lead: false, prose: false, marks: [], ...part });
export const match = (re: RegExp, line: string, pos: number) => { re.lastIndex = pos; return re.exec(line); };
/** 閉じ方の次の位置と、残った入れ子の深さを返す。閉じなければ to は -1 */
function close(line: string, from: number, end: string, depth: number, { esc, twice, nest, skip }: Pick<Span, 'esc' | 'twice' | 'nest' | 'skip'>) {
  for (let i = from; i < line.length; i++) {
    const over = skip && match(skip, line, i);
    if (over) i += over[0].length - 1;
    else if (esc && line[i] === esc) i++;
    else if (line.startsWith(end, i)) {
      if (twice && line.startsWith(end, i + end.length)) i += end.length * 2 - 1;
      else if (--depth === 0) return { to: i + end.length, depth }; else i += end.length - 1;
    } else if (nest && line.startsWith(nest, i)) { depth++; i += nest.length - 1; }
  }
  return { to: -1, depth };
}

/**
 * pos から始まる切れ端の終わりと種類。state は、行をまたぐものの「規則の番号 深さ 閉じ方」。
 * 深さ 0 は、次の行から始まることを表す。
 * 式を入れ子にできる文字列では、深さの代わりに、まだ閉じていない ` と { を外側から並べる
 */
export function nextPlain(line: string, pos: number, state: string, r: Rules): Token {
  /** 文字列の中の式にいるときの、入れ子 */
  let hole = '';
  if (state) {
    const [n = '', depth = ''] = state.split(' ', 2), end = state.slice(n.length + depth.length + 2);
    if (r.spans[+n]!.holes) {
      if (depth.endsWith('`')) return template(line, pos, +n, depth);
      const ch = line[pos], outer = depth.slice(0, -1);
      if (ch === '{') return { to: pos + 1, kind: null, state: `${n} ${depth}{ ` };
      if (ch === '}') return outer.endsWith('`') ? template(line, pos + 1, +n, outer) : { to: pos + 1, kind: null, state: `${n} ${outer} ` };
      hole = depth;
    } else if (depth !== '0' || pos === 0) return span(line, pos, +n, +depth || 1, end, r);
  }
  /** 次の行から始まるものを待っている間は、待ちを引き継ぐ */
  const done = (to: number, kind: Kind | null) => ({ to, kind, state });
  for (const [re, kind] of r.marks) { const m = match(re, line, pos); if (m) return done(pos + m[0].length, kind); }
  for (const [n, s] of r.spans.entries()) {
    const m = match(s.open, line, pos); if (!m) continue;
    const end = typeof s.end === 'string' ? s.end : s.end(m), to = pos + m[0].length;
    if (s.later) return { to, kind: s.kind, state: `${n} 0 ${end}` };
    if (s.holes) return template(line, to, n, hole + '`');
    // 式の中の複数行のコメントは、行の終わりで打ち切る。入れ子を失うと、後ろ全体の色が崩れるため
    if (hole) return done(span(line, to, n, 1, end, r).to, s.kind);
    return s.row ? { to: line.length, kind: s.kind, state: `${n} 1 ${end}` } : span(line, to, n, 1, end, r);
  }
  if (r.line && match(r.line, line, pos)) return done(line.length, 'comment');
  const ch = line[pos]!;
  if (ch === "'" && r.char) { const m = match(CHAR, line, pos); return m ? done(pos + m[0].length, 'string') : done(pos + 1, null); }
  const raw = r.raw.includes(ch);
  if (raw || r.quotes.includes(ch)) { const { to } = close(line, pos + 1, ch, 1, raw ? { twice: true } : { esc: r.esc }); return to < 0 ? done(pos + 1, null) : done(to, 'string'); }
  const num = r.prose ? '' : match(NUMBER, line, pos)?.[0];
  if (num) return done(pos + num.length, 'number');
  const word = match(r.word, line, pos)?.[0];
  if (!word) return done(pos + 1, null);
  const to = pos + word.length, placed = !r.lead || (/^[\s-]*$/.test(line.slice(0, pos)) && /^(\s|$)/.test(line.slice(to)));
  return done(to, placed && r.words.has(r.anyCase ? word.toLowerCase() : word) ? 'keyword' : null);
}

/** 式を入れ子にできる文字列を、閉じるか式が始まるまで進める */
function template(line: string, from: number, n: number, open: string): Token {
  for (let i = from; i < line.length; i++) {
    if (line[i] === '\\') i++;
    else if (line[i] === '`') { const outer = open.slice(0, -1); return { to: i + 1, kind: 'string', state: outer && `${n} ${outer} ` }; }
    else if (line.startsWith('${', i)) return { to: i + 2, kind: 'string', state: `${n} ${open}{ ` };
  }
  return { to: line.length, kind: 'string', state: `${n} ${open} ` };
}

/** 行をまたぐものを、from から閉じ方を探して進める */
function span(line: string, from: number, n: number, depth: number, end: string, r: Rules) {
  const s = r.spans[n]!, open = (d: number) => ({ to: line.length, kind: s.kind, state: `${n} ${d} ${end}` });
  if (s.row) return (s.row === 'whole' ? line.trim() : s.row === 'start' ? /^\s*(\w*)/.exec(line)![1] : /^\S*/.exec(line)![0]) === end ? { to: line.length, kind: s.kind, state: '' } : open(1);
  const x = close(line, from, end, depth, s);
  return x.to < 0 ? open(x.depth) : { to: x.to, kind: s.kind, state: '' };
}
