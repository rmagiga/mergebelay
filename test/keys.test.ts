import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, DEFAULT_KEYS, assign, keyLabel, keyOf, parseKeys, saveKeys, usable } from '../src/core/keys.ts';

const press = (key: string, ...mods: string[]) => keyOf({ key, ctrlKey: mods.includes('ctrl'), metaKey: mods.includes('meta'), altKey: mods.includes('alt'), shiftKey: mods.includes('shift') });

test('押したキーを、割り当てと同じ書き方にする', () => {
  assert.deepEqual([press('F7'), press('F7', 'shift'), press('S', 'ctrl', 'shift'), press('s', 'meta'), press('1', 'alt')], ['F7', 'Shift+F7', 'Ctrl+Shift+s', 'Ctrl+s', 'Alt+1']);
  assert.equal(keyLabel('Ctrl+Shift+s'), 'Ctrl+Shift+S');
});
test('macOS では、⌘ だけを Ctrl とみなし、Option で変わる文字は元のキーで読む', () => {
  const mac = (key: string, code: string, ...mods: string[]) => keyOf({ key, code, ctrlKey: mods.includes('ctrl'), metaKey: mods.includes('meta'), altKey: mods.includes('alt'), shiftKey: mods.includes('shift') }, true);
  assert.deepEqual([mac('¡', 'Digit1', 'alt'), mac('Dead', 'KeyE', 'alt'), mac('Œ', 'KeyQ', 'alt', 'shift'), mac('s', 'KeyS', 'meta')], ['Alt+1', 'Alt+e', 'Alt+Shift+q', 'Ctrl+s']);
  // Control+F などは、macOS の編集のキーなので取らない
  assert.equal(mac('f', 'KeyF', 'ctrl'), 'Control+f'); assert.equal(usable(mac('F7', 'F7', 'ctrl')), false);
  for (const k of ['Ctrl+q', 'Ctrl+w', 'Ctrl+m', 'Ctrl+h']) { assert.equal(usable(k, true), false, k); assert.equal(usable(k), true, k); }
  assert.equal(assign(DEFAULT_KEYS, 'next', 'Ctrl+q', true), null);
});
test('標準の割り当ては、すべて使えるキーで、重ならない', () => {
  const keys = ACTIONS.map(a => DEFAULT_KEYS[a]);
  assert.ok(keys.every(k => usable(k) && usable(k, true))); assert.equal(new Set(keys).size, keys.length);
});
test('文字の入力や、編集で使うキーは割り当てられない', () => {
  for (const k of ['a', 'Shift+A', '1', 'Enter', 'Ctrl+Enter', 'Alt+Tab', 'Ctrl+Alt+e', 'Ctrl+ ', 'Shift', 'Ctrl+Control', 'Ctrl+z', 'Ctrl+y', 'Ctrl+Shift+z', 'Ctrl+c', 'Ctrl+v', 'Ctrl+x', 'Ctrl+a', 'Ctrl+f', 'Ctrl+g', 'F3', 'Shift+F3', 'Alt+F4']) assert.equal(usable(k), false, k);
  for (const k of ['F2', 'Shift+F12', 'Ctrl+d', 'Alt+q', 'Ctrl+Shift+d', 'Alt+Shift+F5']) assert.equal(usable(k), true, k);
});
test('ほかの操作が使うキーには割り当てず、どれが使っているかを返す', () => {
  assert.deepEqual(assign(DEFAULT_KEYS, 'next', 'F9'), { taken: 'review' });
  assert.equal(assign(DEFAULT_KEYS, 'next', 'a'), null);
  assert.deepEqual(assign(DEFAULT_KEYS, 'next', 'F2'), { keys: { ...DEFAULT_KEYS, next: 'F2' } });
  assert.deepEqual(assign(DEFAULT_KEYS, 'next', 'F7'), { keys: DEFAULT_KEYS });
});
test('変えた分だけを保存し、読めない内容は標準にする', () => {
  const mine = { ...DEFAULT_KEYS, next: 'F2', local: 'Ctrl+1' };
  assert.equal(saveKeys(mine), '{"next":"F2","local":"Ctrl+1"}');
  assert.deepEqual(parseKeys(saveKeys(mine)), mine);
  for (const bad of [null, '', '{', '5', 'null', '{"next":"a"}', '{"next":"F9"}', '{"none":1}']) assert.deepEqual(parseKeys(bad), DEFAULT_KEYS, String(bad));
  assert.deepEqual(parseKeys('{"next":"F9","review":"F7","old":"F2"}'), { ...DEFAULT_KEYS, next: 'F9', review: 'F7' });
});
