// コードの見た目の設定。選べる値と、そこから決まる行の高さ
export const FONT_SIZES = [12, 13, 14, 16, 18] as const;
export const TAB_WIDTHS = [2, 4, 8] as const;
export interface View { font: number; tab: number; line: number }

/** 保存してあった文字列から作る。選べない値は、標準にする */
export function viewOf(font: string | null, tab: string | null): View {
  const pick = (v: string | null, all: readonly number[], usual: number) => all.includes(Number(v)) ? Number(v) : usual;
  const size = pick(font, FONT_SIZES, 13);
  return { font: size, tab: pick(tab, TAB_WIDTHS, 4), line: Math.round(size * 19 / 13) };
}
