// 今のキー割り当てと、それを変える小窓。次に開いたときも同じにする
import { t } from '../core/messages.ts';
import { ACTIONS, DEFAULT_KEYS, assign, parseKeys, saveKeys, type KeyAction, type Keys } from '../core/keys.ts';
import { button, keyName, mac, make, pressed } from './parts.ts';
import { readSaved, writeSaved } from './saved.ts';

const SAVED = 'keys';
let keys: Keys | null = null;
const listeners: (() => void)[] = [];
export const currentKeys = () => keys ??= parseKeys(readSaved(SAVED));
/** 画面に出す、その操作のキーの名前 */
export const shown = (a: KeyAction) => keyName(currentKeys()[a]);
/** 割り当てが変わったときに呼ぶ処理を足す */
export const onKeys = (run: () => void) => { listeners.push(run); };
function set(next: Keys) {
  keys = next;
  writeSaved(SAVED, saveKeys(next));
  for (const run of listeners) run();
}

export function openKeys(root: HTMLDialogElement) {
  /** 次に押すキーを待っている操作 */
  let waiting: KeyAction | null = null;
  const note = make('p', 'note'); note.setAttribute('role', 'status');
  const rows = new Map<KeyAction, HTMLElement>(), list = make('ul', '');
  const draw = () => { for (const [a, b] of rows) { b.textContent = a === waiting ? t.keys.press : shown(a); b.setAttribute('aria-label', `${t.keys.action[a]}: ${b.textContent}`); } };
  const wait = (a: KeyAction | null) => { waiting = a; note.textContent = ''; draw(); };
  for (const a of ACTIONS) {
    const li = make('li', ''), b = make('button', 'b'); b.dataset.key = a; b.onclick = () => wait(a);
    rows.set(a, b); li.append(make('span', '', t.keys.action[a]), b); list.append(li);
  }
  const foot = make('div', 'foot'), close = button('close', t.keys.close, '', () => root.close());
  foot.append(button('reset', t.keys.reset, '', () => { set(DEFAULT_KEYS); wait(null); }), close);
  root.replaceChildren(make('h2', '', t.keys.title), list, note, foot);
  root.onkeydown = e => {
    if (!waiting || e.isComposing || ['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
    // Tab は、待つのをやめて次へ移る
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) { wait(null); return; }
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { wait(null); return; }
    const k = pressed(e), r = assign(currentKeys(), waiting, k, mac());
    if (r && 'keys' in r) { set(r.keys); wait(null); } else note.textContent = r ? t.keys.taken(keyName(k), t.keys.action[r.taken]) : t.keys.unusable(keyName(k), mac() ? '⌘' : 'Ctrl', mac() ? '⌥' : 'Alt');
  };
  draw(); root.showModal();
}
