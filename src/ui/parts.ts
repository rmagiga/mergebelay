// 帯、操作欄、メニューで共通に使う部品
import { keyLabel, keyOf } from '../core/keys.ts';
import { keyText, segments, type Names, type Paint } from './wording.ts';

export const el = (id: string) => document.getElementById(id)!;

/** 左右の名前と役割。git の状況が分かった後に書き換わる */
export interface Who { names: Names; roles: Names }
export const mac = () => /^Mac/.test(navigator.platform);
/** 押したキーを、割り当てと同じ書き方にする */
export const pressed = (e: KeyboardEvent) => keyOf(e, mac());
/** 画面に出すキーの名前 */
export const keyName = (k: string) => keyText(keyLabel(k), mac());
export const make = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
/** id は、作り直した後に同じボタンを見つけるための名前 */
export function button(id: string, text: string, key: string, run: (e: MouseEvent) => void, off = false) {
  const b = make('button', 'b') as HTMLButtonElement; b.append(make('span', '', text)); if (key) b.append(make('kbd', '', keyName(key)));
  // 押しても、編集欄からフォーカスを奪わない
  b.dataset.do = id; b.disabled = off; b.onmousedown = e => e.preventDefault(); b.onclick = run; return b;
}
/** 押すたびに入と切が替わるボタン */
export function toggle(id: string, text: string, title: string, on: boolean, run: () => void) {
  const b = button(id, text, '', run); b.title = title; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); return b;
}
/** 編集部品の外に出すコード。colors は全文での位置の色分け、marks は行ごとに足す印 */
export function codeBlock(lines: readonly string[], colors: readonly Paint[], marks: (line: number) => readonly Paint[] = () => []) {
  const pre = make('div', 'code'); let at = 0;
  lines.forEach((text, i) => {
    const row = make('div', 'ln'), end = at + text.length, mine = colors.filter(p => p.to > at && p.from < end).map(p => ({ from: Math.max(0, p.from - at), to: Math.min(text.length, p.to - at), cls: p.cls }));
    for (const s of segments(text, [...mine, ...marks(i)])) if (s.cls) row.append(make('span', s.cls, s.text)); else row.append(s.text);
    if (!text) row.append(document.createElement('br'));
    pre.append(row); at = end + 1;
  });
  return pre;
}
/** 作り直しても、押したボタンからフォーカスを外さない。なくなったボタンなら編集欄に移す */
export function keepFocus(root: HTMLElement, run: () => void, lost: () => void) {
  const at = root.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.do : undefined;
  run();
  if (at === undefined) return;
  const next = [...root.querySelectorAll<HTMLButtonElement>('button, textarea')].find(b => b.dataset.do === at && !b.disabled); if (next) next.focus(); else lost();
}
/** 小窓を開いている間は、キーを小窓に任せる */
export const dialogOpen = () => !!document.querySelector('dialog[open]');
/** 欄を選んでいないときの Ctrl+F。放っておくと、アプリではブラウザーの検索欄が開く */
export function findKey(find: () => void) {
  window.addEventListener('keydown', e => {
    // 欄の中で押したときは、編集部品が先に使う
    if (e.defaultPrevented || pressed(e) !== 'Ctrl+f') return;
    e.preventDefault(); if (!dialogOpen()) find();
  });
}
/** 別のファイルを開く Ctrl+O */
export function openKey(run: () => void, on = () => true) {
  window.addEventListener('keydown', e => { if (pressed(e) !== 'Ctrl+o' || dialogOpen() || !on()) return; e.preventDefault(); run(); });
}
