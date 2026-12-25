// 外との取り決め。アプリや VS Code ごとに用意する
import type { RawGit } from '../core/context.ts';
import type { Unmerged } from '../core/files.ts';
import type { Log, LogQuery } from '../core/reason.ts';

/** name はファイル名。色分けの言語を決めるのに使う */
export interface Inputs { base: Uint8Array; local: Uint8Array; remote: Uint8Array; name?: string }
/** text は指紋が同じ途中保存の中身。older は、元のファイルが変わって使えない途中保存の時刻 */
export interface FoundDraft { text: string | null; older: number | null }
/** 窓へのファイルの落とし込み。at は画面の中の位置で、files がなければ、まだ上を動いている。folder は、ファイルでないものがあった */
export interface Dropped { at?: [x: number, y: number]; files?: string[]; folder?: boolean }
/** 画面で選んだファイル。merged があればマージ、なければ比較 */
export interface Picked { local: string; remote: string; base?: string; merged?: string }
/** git への登録の様子。here は、このアプリの今の場所を指していること */
export interface Registration { registered: boolean; here: boolean; otherMerge: string | null; otherDiff: string | null; lines: string[] }
/** 比較の右側を直せない理由。貼り付け、残らない一時ファイル、読み取り専用 */
export type CannotEdit = 'pasted' | 'temp' | 'readonly';
/** マージと比較のどちらでも使う */
interface Session {
  open(): Promise<Inputs>;
  /** 作業を終える。git への伝え方はアプリごとに違う */
  finish(how: 'resolved' | 'cancelled'): Promise<void>;
}
/** マージ作業が使う */
export interface MergeHost extends Session {
  /** 途中保存の間隔(ミリ秒)。閉じるのを待たせられないアプリは 0 にして、変更のたびに渡す。省くと標準 */
  draftWait?: number;
  gitState(): Promise<RawGit>;
  /** 未解決のファイル。調べられなければ null */
  unmerged(): Promise<Unmerged | null>;
  /** 競合の行を変えたコミット。調べられなければ null */
  commits(query: LogQuery): Promise<Log | null>;
  findDraft(key: string): Promise<FoundDraft>;
  writeDraft(key: string, text: string): Promise<void>;
  /** keep を渡すと、それだけを残す */
  clearDrafts(keep: string | null): Promise<void>;
  /** 開いた後に出力先が変わっていれば、書かずに 'changed' を返す。overwrite なら、変わっていても書く */
  save(bytes: Uint8Array, overwrite: boolean): Promise<'saved' | 'changed'>;
  /** 利用者が窓やタブを閉じようとしたときに呼ぶ処理を登録する */
  onClosing(run: () => Promise<void>): void;
}
/** 2つのファイルの比較が使う */
export interface CompareHost extends Session {
  /** 比較として開いたときは、ファイル名。マージなら null */
  comparing(): Promise<string | null>;
  /** 比較の右側を直せないときの理由。直せるなら null */
  editing(): Promise<CannotEdit | null>;
  /** 右側のファイルを保存する。開いた後に変わっていれば、書かずに 'changed' を返す */
  saveRight(bytes: Uint8Array, overwrite: boolean): Promise<'saved' | 'changed'>;
  /** 閉じる操作を止められるようにする。返した処理に true を渡すと、次の閉じる操作で閉じずに run を呼ぶ */
  guardClose(run: () => void): (on: boolean) => void;
  /** 開始画面に戻って別のファイルを開く処理。git から順に開いているときは null */
  restarter(): Promise<(() => Promise<void>) | null>;
}
/** 開始画面が使う */
export interface StartHost {
  /** ファイルを指定せずに開いたときは true。落とし込みの様子を show に知らせる */
  waiting(show: (told: Dropped) => void): Promise<boolean>;
  /** ファイルを選ぶ窓。save は保存先を選ぶ。やめたら null */
  pick(save: boolean, title: string, name: string): Promise<string | null>;
  /** 選んだファイルで開き直す。できなければ、理由を投げる */
  launch(files: Picked): Promise<void>;
  /** git への登録の様子を返す。change を渡すと、登録か解除をしてから返す */
  registration(change?: 'add' | 'remove'): Promise<Registration>;
}
/** 次に開いたときも同じにする画面の設定。同時に開いたほかの窓とも共有する */
export interface SettingsHost {
  read(): Promise<Record<string, string>>;
  write(key: string, value: string): Promise<void>;
}
/** アプリが用意するもの。マージと設定のほかは省ける。開始画面は、貼った内容を比べるので、比較も要る。lang は画面の言葉で、省くと OS の言語 */
export type Host = { merge: MergeHost; settings: SettingsHost; lang?: string } & ({ compare: CompareHost; start?: StartHost } | { compare?: undefined; start?: undefined });
