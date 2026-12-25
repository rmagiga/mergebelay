// 部品のうち、画面を描かなくても確かめられるもの
import test from 'node:test';
import assert from 'node:assert/strict';
import { openKey } from '../src/ui/parts.ts';

test('Ctrl+O は、小窓を開いている間は効かない', () => {
  const was = { window: globalThis.window, document: globalThis.document };
  let dialog = false, runs = 0; const page = new EventTarget();
  Object.assign(globalThis, { window: page, document: { querySelector: () => dialog ? {} : null } });
  try {
    const press = () => { page.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'o', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false })); };
    openKey(() => { runs++; });
    press(); assert.equal(runs, 1);
    dialog = true; press(); assert.equal(runs, 1);
    dialog = false; press(); assert.equal(runs, 2);
  } finally { Object.assign(globalThis, was); }
});
