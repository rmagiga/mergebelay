// 見た目の決まり(DESIGN.md)のうち、計算で確かめられるもの
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { MONO } from '../src/ui/adapter.ts';
import { keyText } from '../src/ui/wording.ts';

const ui = join(import.meta.dirname, '../src/ui'), css = readFileSync(join(ui, 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const LIGHT = /:root \{([^}]*)\}/, DARK = /@media \(prefers-color-scheme: dark\) \{ :root \{([^}]*)\} \}/;
const read = (re: RegExp) => new Map([...(re.exec(css)?.[1] ?? '').matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(x => [x[1]!, x[2]!.trim()]));
const dark = read(DARK), light = read(LIGHT);
type Rgb = [number, number, number];
const parse = (v: string): { c: Rgb; a: number } => {
  const h = /^#([0-9a-f]{6})$/.exec(v)?.[1]; if (h) return { c: [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as Rgb, a: 1 };
  const m = /^rgb\((\d+) (\d+) (\d+) \/ (\d+)%\)$/.exec(v); assert.ok(m, `読めない色: ${v}`); return { c: [+m[1]!, +m[2]!, +m[3]!], a: +m[4]! / 100 };
};
const over = (...layers: string[]) => layers.map(parse).reduce((b, t) => ({ c: t.c.map((x, i) => x * t.a + b.c[i]! * (1 - t.a)) as Rgb, a: 1 })).c;
const lum = (c: Rgb) => { const [r, g, b] = c.map(x => x / 255).map(x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4) as Rgb; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a: Rgb, b: Rgb) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };
const hue = ([r, g, b]: Rgb) => { const M = Math.max(r, g, b), d = M - Math.min(r, g, b); return { h: !d ? 0 : 60 * (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4), s: d / M }; };
const SYNTAX = ['--s-word', '--s-text', '--s-num', '--s-name', '--s-type', '--s-note'];

test('色は :root の変数だけに書く', () => {
  const rest = css.replace(LIGHT, '').replace(DARK, '');
  for (const [, body] of rest.matchAll(/\{([^{}]*)\}/g)) assert.doesNotMatch(body!, /#[0-9a-f]{3,8}\b|\brgba?\(|(?<![\w-])(white|black)(?![\w-])/i);
  for (const f of readdirSync(ui, { recursive: true }).map(String).filter(f => f.endsWith('.ts'))) assert.doesNotMatch(readFileSync(join(ui, f), 'utf8'), /['"`]#[0-9a-f]{3,8}['"`]/i, f);
});
test('使う変数はすべて決めてあり、暗い配色でも色をすべて決めている', () => {
  for (const [, n] of css.matchAll(/var\((--[\w-]+)\)/g)) assert.ok(light.has(n!), n);
  const colors = [...light].filter(([, v]) => /^(#|rgb)/.test(v)).map(([k]) => k); assert.ok(colors.length > 12); assert.deepEqual([...dark.keys()].sort(), colors.sort());
});
for (const [name, t] of [['明るい', light], ['暗い', new Map([...light, ...dark])]] as const) {
  const v = (n: string) => { const x = t.get(n); assert.ok(x, n); return x; };
  test(`${name}配色: 文字と背景の比が 4.5 以上ある`, () => {
    const bad: string[] = [], check = (fg: string, ...bg: string[]) => { const r = ratio(over(v(fg)), over(...bg.map(v))); if (r < 4.5) bad.push(`${fg} / ${bg.join('+')} = ${r.toFixed(2)}`); };
    for (const fg of ['--ink', '--mute', '--l', '--r', '--c', '--bad', ...SYNTAX]) check(fg, '--paper');
    for (const fg of ['--ink', '--mute']) for (const bg of ['--soft', '--hover']) check(fg, bg);
    for (const fg of ['--l', '--r', '--c']) check(fg, '--hover'); check('--c', '--paper', '--cb');
    for (const bg of ['--strong', '--strong-hover']) check('--on-strong', bg);
    // コードは、領域の色、その上の「変わった文字」の印、選択範囲に重なる
    for (const fg of ['--ink', ...SYNTAX]) { for (const bg of ['--lb', '--rb', '--cb', '--ob', '--off', '--pick']) check(fg, '--paper', bg); for (const bg of ['--lb', '--rb', '--ob']) check(fg, '--paper', bg, '--wash'); }
    assert.deepEqual(bad, []);
  });
  test(`${name}配色: 左・右・未解決・その他の色を見分けられる`, () => {
    const [l, r, c, o] = ['--l', '--r', '--c', '--o'].map(n => hue(over(v(n)))) as [ReturnType<typeof hue>, ReturnType<typeof hue>, ReturnType<typeof hue>, ReturnType<typeof hue>];
    for (const [a, b] of [[l, r], [r, c], [l, c]] as const) { const d = Math.abs(a.h - b.h); assert.ok(Math.min(d, 360 - d) >= 50, `${a.h} ${b.h}`); }
    for (const x of [l, r, c]) assert.ok(x.s > o.s * 2, `${x.s} ${o.s}`);
  });
}
test('キーの書き方を、使っている OS に合わせる', () => {
  assert.deepEqual(['Ctrl+S', 'Alt+1', 'Shift+F7', 'F7', 'Ctrl+Y'].map(k => keyText(k, false)), ['Ctrl+S', 'Alt+1', 'Shift+F7', 'F7', 'Ctrl+Y']);
  assert.deepEqual(['Ctrl+S', 'Alt+1', 'Shift+F7', 'F7', 'Ctrl+Y'].map(k => keyText(k, true)), ['⌘S', '⌥1', '⇧F7', 'F7', '⇧⌘Z']);
});
test('編集部品に渡す等幅の字は、画面の決まりと同じ', () => { assert.equal(light.get('--mono'), MONO); });
