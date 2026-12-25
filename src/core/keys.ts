// キーの割り当て。どの操作に、どのキーを使えるか
export const ACTIONS = ['next', 'prev', 'stepNext', 'stepPrev', 'easy', 'review', 'save', 'local', 'remote', 'localRemote', 'remoteLocal', 'base', 'edited', 'empty', 'none'] as const;
export type KeyAction = typeof ACTIONS[number];
export type Keys = Readonly<Record<KeyAction, string>>;
export const DEFAULT_KEYS: Keys = {
  next: 'F7', prev: 'Shift+F7', stepNext: 'F8', stepPrev: 'Shift+F8', easy: 'F6', review: 'F9', save: 'Ctrl+s',
  local: 'Alt+1', remote: 'Alt+2', localRemote: 'Alt+3', remoteLocal: 'Alt+4', base: 'Alt+5', edited: 'Alt+6', empty: 'Alt+7', none: 'Alt+0',
};
export interface Press { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }
export const keyOf = (e: Press) => (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + (e.key.length === 1 ? e.key.toLowerCase() : e.key);
/** 画面に出す書き方。文字は大文字にする */
export const keyLabel = (k: string) => k.replace(/\+([a-z])$/, (_, c: string) => '+' + c.toUpperCase());

/** 元に戻す、切り取り、検索、ウィンドウを閉じるなど、編集部品や OS が使う */
const TAKEN = new Set(['Ctrl+z', 'Ctrl+y', 'Ctrl+Shift+z', 'Ctrl+x', 'Ctrl+c', 'Ctrl+v', 'Ctrl+a', 'Ctrl+f', 'Ctrl+g', 'F3', 'Shift+F3', 'Alt+F4']);
/** F キーか、Ctrl と Alt のどちらか一方を添えた1文字。両方は、記号の入力(AltGr)と区別できない */
export const usable = (k: string) => !TAKEN.has(k) && /^((Ctrl\+)?(Alt\+)?(Shift\+)?F([1-9]|1[0-2])|(Ctrl|Alt)\+(Shift\+)?[^ ])$/.test(k);

/** ほかの操作が使うキーなら、その操作を返す。使えないキーは null */
export function assign(keys: Keys, action: KeyAction, k: string): { keys: Keys } | { taken: KeyAction } | null {
  if (!usable(k)) return null;
  const taken = ACTIONS.find(a => a !== action && keys[a] === k);
  return taken ? { taken } : { keys: { ...keys, [action]: k } };
}
export const saveKeys = (keys: Keys) => JSON.stringify(Object.fromEntries(ACTIONS.filter(a => keys[a] !== DEFAULT_KEYS[a]).map(a => [a, keys[a]])));
/** 使えないキーや重なりがあれば、すべて標準にする */
export function parseKeys(saved: string | null): Keys {
  try {
    const x = JSON.parse(saved || '{}'), keys = { ...DEFAULT_KEYS } as Record<KeyAction, string>;
    for (const a of ACTIONS) if (x[a] !== undefined) keys[a] = x[a];
    return ACTIONS.every(a => typeof keys[a] === 'string' && usable(keys[a])) && new Set(Object.values(keys)).size === ACTIONS.length ? keys : DEFAULT_KEYS;
  } catch { return DEFAULT_KEYS; }
}
