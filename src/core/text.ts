import { t } from './messages.ts';
import { diffLines } from './diff.ts';

export type Encoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'shift_jis' | 'euc-jp';
export type Eol = '\n' | '\r\n' | '\r';
/** ファイル全体の形式。eol は最も多い改行、mixed は改行が混ざっていること */
export interface Format { encoding: Encoding; bom: boolean; eol: Eol; mixed: boolean; finalNewline: boolean }
/** text は改行を LF にそろえ、空でなければ末尾に必ず改行を付けたもの */
export interface TextFile { bytes: Uint8Array; text: string; format: Format }
/** 内容を変えずに終わるべきファイル。message は利用者に見せる理由 */
export class Unreadable extends Error {}
/** 元の文字コードで書けない文字がある */
export class Unencodable extends Error { constructor(char: string, line: number, encoding: Encoding) { super(t.unencodable(line, char, label(encoding))); } }

export const label = (e: Encoding) => ({ 'utf-8': 'UTF-8', 'utf-16le': 'UTF-16 LE', 'utf-16be': 'UTF-16 BE', shift_jis: 'Shift_JIS', 'euc-jp': 'EUC-JP' })[e];
const bomSize = (f: Format) => !f.bom ? 0 : f.encoding === 'utf-8' ? 3 : 2;
const tryDecode = (e: Encoding, b: Uint8Array) => { try { return new TextDecoder(e, { fatal: true, ignoreBOM: true }).decode(b); } catch { return null; } };

function detect(b: Uint8Array): { encoding: Encoding; bom: boolean; text: string } {
  const bom = (encoding: Encoding, skip: number) => {
    const text = tryDecode(encoding, b.subarray(skip));
    if (text === null) throw new Unreadable(t.unreadable.broken(label(encoding)));
    return { encoding, bom: true, text };
  };
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return bom('utf-8', 3);
  if (b[0] === 0xff && b[1] === 0xfe && !(b[2] === 0 && b[3] === 0)) return bom('utf-16le', 2);
  if (b[0] === 0xfe && b[1] === 0xff) return bom('utf-16be', 2);
  if (b.includes(0)) throw new Unreadable(t.unreadable.binary);
  for (let i = b.indexOf(0x1b); i >= 0; i = b.indexOf(0x1b, i + 1)) if (b[i + 1] === 0x24 && (b[i + 2] === 0x42 || b[i + 2] === 0x40)) throw new Unreadable(t.unreadable.iso2022);
  const utf8 = tryDecode('utf-8', b);
  if (utf8 !== null) return { encoding: 'utf-8', bom: false, text: utf8 };
  const found = (['shift_jis', 'euc-jp'] as const).flatMap(encoding => { const text = tryDecode(encoding, b); return text === null ? [] : [{ encoding, bom: false, text, score: oddness(text) }]; });
  if (!found.length) throw new Unreadable(t.unreadable.unknown);
  found.sort((x, y) => x.score - y.score);
  return found[0]!;
}
/** 日本語の文章にあまり出ない文字の割合。EUC-JP を Shift_JIS で読むと半角カナが並ぶ */
function oddness(t: string) {
  let odd = 0, all = 0;
  for (const c of t) { const p = c.codePointAt(0)!; if (p < 0x80) continue; all++; if ((p >= 0xff61 && p <= 0xff9f) || (p >= 0xe000 && p < 0xf900)) odd++; else if (!(p >= 0x3000 && p < 0x3100) && !(p >= 0x4e00 && p < 0xa000) && !(p >= 0xff00 && p < 0xff61)) odd += 0.5; }
  return all ? odd / all : 0;
}

export function readText(bytes: Uint8Array): TextFile {
  const { encoding, bom, text: raw } = detect(bytes);
  let lf = 0, crlf = 0, cr = 0;
  for (let i = 0; i < raw.length; i++) { const c = raw.charCodeAt(i); if (c === 10) lf++; else if (c === 13) { if (raw.charCodeAt(i + 1) === 10) { crlf++; i++; } else cr++; } }
  const eol: Eol = crlf > lf && crlf >= cr ? '\r\n' : cr > lf ? '\r' : '\n';
  let text = crlf || cr ? raw.replace(/\r\n?/g, '\n') : raw;
  const finalNewline = text === '' || text.endsWith('\n');
  if (!finalNewline) text += '\n';
  return { bytes, text, format: { encoding, bom, eol, mixed: Number(lf > 0) + Number(crlf > 0) + Number(cr > 0) > 1, finalNewline } };
}

/** 形式も3つを比べて決める。片側だけが変えていればそれに従い、両側とも変えていれば LOCAL に合わせる */
export function mergeFormat(base: TextFile | null, local: TextFile, remote: TextFile): Format {
  const l = local.format, r = remote.format, b = base?.text ? base.format : null;
  const pick = <T>(f: (x: Format) => T) => b && f(l) === f(b) ? f(r) : f(l);
  // 改行が1つもないファイルは、改行の形式を決める手がかりにしない
  const has = (f: TextFile) => f.text.length > (f.format.finalNewline ? 0 : 1) && f.text.indexOf('\n') < f.text.length - Number(!f.format.finalNewline);
  const eolOf = !has(local) ? remote : !has(remote) ? local : b && has(base!) && l.eol === b.eol && l.mixed === b.mixed ? remote : local;
  // 英数字だけのファイルはどの文字コードでも同じになるので、文字コードを決める手がかりにしない
  const tells = (f: TextFile | null) => !!f && (f.format.bom || /[^\x00-\x7f]/.test(f.text));
  const encOf = !tells(local) ? tells(remote) ? remote : tells(base) ? base! : local : !tells(remote) ? local : tells(base) && l.encoding === base!.format.encoding ? remote : local;
  const { encoding } = encOf.format, bom = encoding === 'utf-8' ? pick(x => x.bom) : encoding.startsWith('utf-16');
  return { encoding, bom, eol: eolOf.format.eol, mixed: eolOf.format.mixed, finalNewline: pick(x => x.finalNewline) };
}

/** 各行の中身の範囲と改行を、元のバイト列の位置で求める */
function scan(f: TextFile) {
  const b = f.bytes, w = f.format.encoding.startsWith('utf-16') ? 2 : 1, hi = f.format.encoding === 'utf-16be' ? 1 : 0;
  const at = w === 1 ? (i: number) => b[i]! : (i: number) => b[i + hi]! | (b[i + 1 - hi]! << 8);
  const from: number[] = [], to: number[] = [], eol: string[] = [];
  let s = bomSize(f.format);
  for (let i = s; i < b.length; i += w) {
    const c = at(i); if (c !== 10 && c !== 13) continue;
    const two = c === 13 && i + w < b.length && at(i + w) === 10;
    from.push(s); to.push(i); eol.push(c === 10 ? '\n' : two ? '\r\n' : '\r');
    if (two) i += w; s = i + w;
  }
  from.push(s); to.push(b.length); eol.push('');
  return { from, to, eol };
}

const tables = new Map<Encoding, Map<string, number[]>>();
/** 標準の変換表を逆に引くための表。必要になったときに1回だけ作る */
function table(e: 'shift_jis' | 'euc-jp') {
  let t = tables.get(e); if (t) return t;
  tables.set(e, t = new Map());
  const dec = new TextDecoder(e), put = (s: string, code: number[]) => { if ([...s].length === 1 && s !== '\ufffd' && !t!.has(s)) t!.set(s, code); };
  for (let i = 0; i < 0x80; i++) t.set(String.fromCharCode(i), [i]);
  if (e === 'shift_jis') for (let i = 0xa1; i < 0xe0; i++) put(dec.decode(Uint8Array.of(i)), [i]);
  else for (let i = 0xa1; i < 0xe0; i++) put(dec.decode(Uint8Array.of(0x8e, i)), [0x8e, i]);
  const leads: number[] = [];
  for (let i = e === 'shift_jis' ? 0x81 : 0xa1; i < 0xff; i++) if (e === 'euc-jp' || ((i < 0xa0 || i >= 0xe0) && i !== 0xed && i !== 0xee && i < 0xfd)) leads.push(i);
  for (const a of leads) for (let b = e === 'shift_jis' ? 0x40 : 0xa1; b < 0xff; b++) if (b !== 0x7f) put(dec.decode(Uint8Array.of(a, b)), [a, b]);
  const minus = t.get('\uff0d'); if (minus) t.set('\u2212', minus);
  return t;
}
function encode(s: string, e: Encoding, line: number): Uint8Array {
  if (e === 'utf-8') return new TextEncoder().encode(s);
  if (e === 'utf-16le' || e === 'utf-16be') {
    const o = new Uint8Array(s.length * 2), h = e === 'utf-16le' ? 1 : 0;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); o[i * 2 + h] = c >> 8; o[i * 2 + 1 - h] = c & 255; }
    return o;
  }
  const t = table(e), o: number[] = [];
  for (const c of s) { const x = t.get(c); if (!x) throw new Unencodable(c, line, e); o.push(...x); }
  return Uint8Array.from(o);
}

/**
 * 結果をファイルの中身に戻す。元のどれかのファイルにある行は、そのバイト列をそのまま写す。
 * 同じ文字に2通りの符号がある文字コードや、混ざった改行を、触れていない行で変えないため。
 * sources は左、右、元の順に並べる。
 */
export function writeText(text: string, fmt: Format, sources: readonly TextFile[]): Uint8Array {
  const lines = text.split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '' && !fmt.finalNewline) lines.pop();
  // 結果の各行が、それぞれのファイルの何行目か。ない行は -1
  const rows = sources.map(() => new Int32Array(lines.length).fill(-1));
  const scans = sources.map((f, k) => {
    const src = f.text.split('\n'); let i = 0, j = 0;
    const copy = (to: number) => { for (; i < to; i++, j++) rows[k]![i] = j; };
    for (const c of diffLines(lines, src)) { copy(c.a0); i = c.a1; j = c.b1; }
    copy(lines.length);
    return scan(f);
  });
  // 末尾に改行を足して読んだファイルでは、最後の空行に元の行がない
  const at = (k: number, i: number) => { const j = rows[k]?.[i] ?? -1; return j >= 0 && j < scans[k]!.from.length ? j : -1; };
  /** 改行も左右と元を比べて決める。片側だけが変えていれば、それに従う */
  const eolOf = (i: number) => { const [l, r, b] = [0, 1, 2].map(k => scans[k]?.eol[at(k, i)] || undefined); return b && l === b && r ? r : l ?? r ?? b; };
  const eols = new Map<string, Uint8Array>(['\n', '\r\n', '\r'].map(x => [x, encode(x, fmt.encoding, 0)]));
  const parts: Uint8Array[] = []; let size = 0;
  const push = (p: Uint8Array) => { parts.push(p); size += p.length; };
  if (fmt.bom) push(fmt.encoding === 'utf-8' ? Uint8Array.of(0xef, 0xbb, 0xbf) : fmt.encoding === 'utf-16le' ? Uint8Array.of(0xff, 0xfe) : Uint8Array.of(0xfe, 0xff));
  lines.forEach((line, i) => {
    const k = sources.findIndex((f, k) => at(k, i) >= 0 && f.format.encoding === fmt.encoding), j = at(k, i);
    push(k >= 0 ? sources[k]!.bytes.subarray(scans[k]!.from[j], scans[k]!.to[j]) : encode(line, fmt.encoding, i + 1));
    if (i < lines.length - 1) push(eols.get((fmt.mixed && eolOf(i)) || fmt.eol)!);
  });
  const out = new Uint8Array(size); let p = 0;
  for (const x of parts) { out.set(x, p); p += x.length; }
  return out;
}
