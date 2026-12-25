import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeFormat, readText, writeText, Unencodable, Unreadable } from '../src/core/text.ts';
import { merge3 } from '../src/core/merge.ts';

const u = (s: string) => new TextEncoder().encode(s);
const cat = (...xs: (string | number[])[]) => Uint8Array.from(xs.flatMap(x => typeof x === 'string' ? [...u(x)] : x));
const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
/** 自動マージだけで保存した結果 */
const auto = (b: Uint8Array, l: Uint8Array, r: Uint8Array) => {
  const [B, L, R] = [b, l, r].map(readText) as [ReturnType<typeof readText>, ReturnType<typeof readText>, ReturnType<typeof readText>];
  const m = merge3(B.text, L.text, R.text); assert.ok(!m.regions.some(g => g.kind === 'conflict'));
  return writeText(m.result.join('\n'), mergeFormat(B, L, R), [L, R, B]);
};
const same = (a: Uint8Array, b: Uint8Array) => assert.equal(hex(a), hex(b));
const ja = [0x93, 0xfa, 0x96, 0x7b], hyo = [0x95, 0x5c], dup = [0xed, 0x40]; // 日本、表、符号が2通りある文字

test('何も変えなければ、どの形式でも1バイトも変わらない', () => {
  const files = [cat(''), cat('a'), cat('a\n'), cat('\n'), cat('\n\n'), cat('a\r\nb\nc\rd'), cat('a\r\n\r\nb\r\n'), cat([0xef, 0xbb, 0xbf], 'あ\r\n'), cat([0xef, 0xbb, 0xbf]),
    cat(ja, '\r\n', hyo, '\n', dup, '\r\n'), cat([0xc6, 0xfc, 0xcb, 0xdc, 0xb8, 0xec], '\n', [0xa4, 0xa2]), cat([0xff, 0xfe, 0x42, 0x30, 13, 0, 10, 0, 0x0a, 0x30]), cat([0xfe, 0xff, 0x30, 0x42, 0, 10, 0x30, 0x0a])];
  for (const f of files) { const t = readText(f); same(writeText(t.text, t.format, [t]), f); same(auto(f, f, f), f); }
});
test('文字コードを判別する', () => {
  const e = (b: Uint8Array) => readText(b).format.encoding;
  assert.equal(e(cat('日本語')), 'utf-8'); assert.equal(e(cat(ja, hyo)), 'shift_jis'); assert.equal(e(cat([0xc6, 0xfc, 0xcb, 0xdc, 0xb8, 0xec, 0xa4, 0xc7, 0xa4, 0xb9])), 'euc-jp');
  assert.equal(readText(cat(ja, hyo)).text, '日本表\n');
});
test('開けないファイルは、理由を付けて断る', () => {
  for (const b of [cat('a', [0], 'b'), cat([0xff, 0xff, 0x81]), cat([0x1b, 0x24, 0x42, 0x46, 0x7c]), cat([0xff, 0xfe, 0x00, 0xd8])]) assert.throws(() => readText(b), Unreadable);
});
test('触れていない行の符号と改行を変えずに、両側の変更をまとめる', () => {
  const line = (n: string, e: string) => [cat(n), cat(ja, dup), cat(e)], join = (...x: Uint8Array[]) => Uint8Array.from(x.flatMap(y => [...y]));
  const rows = (edit: Record<number, string>) => join(...Array.from({ length: 9 }, (_, i) => line(edit[i] ?? 'x' + i, i % 3 ? '\r\n' : '\n')).flat());
  same(auto(rows({}), rows({ 1: 'L' }), rows({ 7: 'R' })), rows({ 1: 'L', 7: 'R' }));
});
test('片側だけが変えた形式に従う', () => {
  const t = (e: string) => cat('あ' + e + 'b' + e + 'c' + e);
  same(auto(t('\n'), t('\n'), t('\r\n')), t('\r\n')); same(auto(t('\n'), t('\r\n'), t('\n')), t('\r\n'));
  same(auto(cat('a\n'), cat([0xef, 0xbb, 0xbf], 'a\n'), cat('a\n')), cat([0xef, 0xbb, 0xbf], 'a\n'));
  same(auto(cat('あ\n'), cat('あ\n'), cat([0xef, 0xbb, 0xbf], 'あ\n')), cat([0xef, 0xbb, 0xbf], 'あ\n'));
  same(auto(cat('a\nb'), cat('a\nb\n'), cat('a\nb')), cat('a\nb\n')); same(auto(cat('a\nb\n'), cat('a\nb\n'), cat('a\nb')), cat('a\nb'));
  same(auto(cat(ja, '\nb\nc\n'), cat('日本\nb\nc\n'), cat(ja, '\nb\nC\n')), cat('日本\nb\nC\n'));
});
test('直した行も元の文字コードで書き、書けない文字は知らせる', () => {
  const f = readText(cat(ja, '\r\n', hyo, '\r\n'));
  same(writeText('日本\n表①ｱ〜\n'.replace('〜', '～'), f.format, [f]), cat(ja, '\r\n', hyo, [0x87, 0x40, 0xb1, 0x81, 0x60], '\r\n'));
  assert.throws(() => writeText('日本\n😀\n', f.format, [f]), (e: Error) => e instanceof Unencodable && e.message.includes('2 行目の「😀」'));
});
test('Shift_JIS と EUC-JP の表を往復しても文字が変わらない', () => {
  for (const [enc, seed] of [['shift_jis', ja], ['euc-jp', [0xc6, 0xfc, 0xcb, 0xdc]]] as const) {
    const f = readText(cat([...seed])); assert.equal(f.format.encoding, enc);
    let s = ''; for (let c = 0x4e00; c < 0xa000; c++) { try { writeText(String.fromCharCode(c), f.format, []); s += String.fromCharCode(c); } catch { /* 表にない */ } }
    assert.ok(s.length > 6000, `${enc} ${s.length}`);
    assert.equal(new TextDecoder(enc, { fatal: true }).decode(writeText(s, f.format, [])), s);
  }
});
test('英数字だけのファイルは、文字コードの手がかりにしない', () => {
  const sj = (s: string) => cat(...s.split('').map(c => c === '日' ? [0x93, 0xfa] : c === '本' ? [0x96, 0x7b] : c));
  // 左が日本語の行をすべて消しても、右が足した日本語は元の文字コードのまま
  same(auto(sj('日本\na\nb\nc\n'), sj('a\nb\nc\n'), sj('日本\na\nb\nc\n本\n')), sj('a\nb\nc\n本\n'));
});
test('共通の元がないとき、左が英数字だけなら右の文字コードで書く', () => {
  const l = readText(cat('a\n')), r = readText(cat('a\n', ja, '\n')); assert.equal(mergeFormat(null, l, r).encoding, 'shift_jis');
});
test('両側から日本語が消えても、手で日本語を足せば元の文字コードで書く', () => {
  const b = readText(cat(ja, '\na\n')), x = readText(cat('a\n')); same(writeText('a\n日本\n', mergeFormat(b, x, x), [x, x, b]), cat('a\n', ja, '\n'));
});
test('片側が改行だけを変えた行では、その改行が残る', () => {
  const t = (e: string) => cat('a\nb' + e + 'c\nd\n');
  same(auto(t('\n'), t('\n'), t('\r\n')), t('\r\n')); same(auto(t('\n'), t('\r\n'), t('\n')), t('\r\n')); same(auto(t('\r\n'), t('\r\n'), t('\n')), t('\n'));
});
test('片側だけが変えたときは、その側と1バイトも違わない(乱数 4000 回)', () => {
  let seed = 5; const rnd = (n: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) >>> 12) % n;
  const word = () => ['a', 'b', '', '日本', 'x y', '}', 'c'][rnd(7)]!, one = () => '\n', mix = () => rnd(4) ? '\n' : '\r\n';
  for (let i = 0; i < 2000; i++) {
    const e = i % 2 ? mix : one, rows = Array.from({ length: 2 + rnd(9) }, () => [word(), e()]), k = rnd(rows.length);
    const next = i % 4 < 2 ? rows.flatMap(x => rnd(5) ? [x] : rnd(2) ? [] : [x, [word() + i, e()]]) : rows.map((x, j) => j === k ? [x[0]!, x[1] === '\n' ? '\r\n' : '\n'] : x);
    const b = cat(rows.flat().join('')), x = cat(next.flat().join('')); if (!x.length) continue;
    same(auto(b, b, x), x); same(auto(b, x, b), x);
  }
});
