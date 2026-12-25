// 次に開いたときも同じにする設定の読み書き。保存できない環境では、その回だけ効く
import type { SettingsHost } from '../app/host.ts';

let host: SettingsHost | null = null, values = new Map<string, string>();
/** 画面を作る前に、一度だけ読む。読めなければ標準で始める */
export async function loadSaved(from: SettingsHost) {
  host = from; values = new Map();
  try { values = new Map(Object.entries(await from.read())); } catch (e) { console.error(e); }
}
/** 保存していなければ null */
export const readSaved = (key: string) => values.get(key) ?? null;
export const writeSaved = (key: string, v: string) => { values.set(key, v); host?.write(key, v).catch(e => console.error(e)); };
