// 文字の大きさ、タブ幅、拡大欄を選ぶ小窓。次に開いたときも同じにする
import { t } from '../core/messages.ts';
import { FONT_SIZES, TAB_WIDTHS, viewOf, type View } from '../core/view.ts';
import { openKeys } from './keyset.ts';
import { button, make } from './parts.ts';
import { readSaved, writeSaved } from './saved.ts';

const FONT = 'code-font', TAB = 'code-tab';
/** 帯などの、編集部品の外に出すコードにも同じ値を使う */
function paint(v: View) {
  const s = document.documentElement.style;
  s.setProperty('--code-size', v.font + 'px'); s.setProperty('--code-line', v.line + 'px'); s.setProperty('--code-tab', String(v.tab));
}

export interface ViewMenu {
  now(): View;
  /** 変わったときに呼ぶ処理を決める */
  onChange(run: (v: View) => void): void;
  /** 小窓を開くボタン */
  button(): HTMLElement;
  /** 出す、出さないを選ぶ項目を足す */
  toggle(name: string, label: string, on: boolean, run: (on: boolean) => void): void;
}
export function viewMenu(root: HTMLElement, keys: HTMLDialogElement): ViewMenu {
  let v = viewOf(readSaved(FONT), readSaved(TAB)), changed: (v: View) => void = () => {};
  paint(v);
  const choose = (key: 'font' | 'tab', label: string, all: readonly number[], unit: string) => {
    const l = make('label', '', label), s = document.createElement('select');
    s.name = key; s.append(...all.map(n => new Option(n + unit, String(n)))); s.value = String(v[key]);
    s.onchange = () => {
      writeSaved(key === 'font' ? FONT : TAB, s.value);
      v = key === 'font' ? viewOf(s.value, String(v.tab)) : viewOf(String(v.font), s.value);
      paint(v); changed(v);
    };
    l.append(s); return l;
  };
  root.replaceChildren(choose('font', t.view.font, FONT_SIZES, 'px'), choose('tab', t.view.tab, TAB_WIDTHS, ''), button('keys', t.keys.open, '', () => { root.hidePopover(); openKeys(keys); }));
  return {
    now: () => v,
    toggle: (name, label, on, run) => {
      const l = make('label', '', label), c = document.createElement('input');
      c.type = 'checkbox'; c.name = name; c.checked = on; c.onchange = () => run(c.checked);
      l.append(c); root.insertBefore(l, root.lastChild);
    },
    onChange: run => { changed = run; },
    button: () => {
      const b = button('view', t.view.show, '', () => {
        root.showPopover();
        // 画面の右端からはみ出さないように、ボタンの右端にそろえる
        const r = b.getBoundingClientRect(); root.style.left = Math.max(4, r.right - root.offsetWidth) + 'px'; root.style.top = r.bottom + 4 + 'px';
        root.querySelector('select')!.focus();
      });
      b.title = t.view.title; return b;
    },
  };
}
