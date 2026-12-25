// 比較の画面で右側を直すときの、未保存の判断と保存。左は変えない
import { writeText, type TextFile } from '../core/text.ts';

export class RightEdit {
  private readonly file: TextFile;
  private readonly write: (bytes: Uint8Array, overwrite: boolean) => Promise<'saved' | 'changed'>;
  private saved: string;
  private armed: string | null = null;
  private overwrite = false;
  constructor(file: TextFile, write: (bytes: Uint8Array, overwrite: boolean) => Promise<'saved' | 'changed'>) { this.file = file; this.write = write; this.saved = file.text; }
  dirty(text: string) { return text !== this.saved; }
  /** 直したら、離れる確認はやり直し */
  edited() { this.armed = null; }
  /** 未保存なら、同じ操作を続けて2回したときだけ true */
  mayLeave(text: string, what: string) {
    if (!this.dirty(text) || this.armed === what) return true;
    this.armed = what; return false;
  }
  /** 開いた後にファイルが変わっていれば 'changed'。続けて呼ぶと上書きする。書けなければ、理由を投げる */
  async save(text: string) {
    const done = await this.write(writeText(text, this.file.format, [this.file]), this.overwrite);
    this.overwrite = done === 'changed'; this.armed = null;
    if (done === 'saved') this.saved = text;
    return done;
  }
}
