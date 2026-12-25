// VS Code の中の画面と、拡張側とのつなぎ。画面からできることは、拡張側への呼び出しだけ
import type { Host } from '../app/host.ts';

interface Api { postMessage(message: unknown): void }
type Listen = (hear: (data: any) => void) => void;
const fromWindow: Listen = hear => window.addEventListener('message', e => hear(e.data));

/** 比較と開始画面は、VS Code の機能で足りるので持たない */
export function connect(api: Api = (globalThis as any).acquireVsCodeApi(), listen: Listen = fromWindow, lang: string | undefined = globalThis.document?.documentElement.dataset.lang): Host {
  const waiting = new Map<number, { ok(value: any): void; ng(error: Error): void }>(); let last = 0;
  listen(({ reply, value, error }) => {
    const w = waiting.get(reply); waiting.delete(reply);
    if (error === undefined) w?.ok(value); else w?.ng(Error(error));
  });
  const call = (name: string, ...args: unknown[]) => new Promise<any>((ok, ng) => { waiting.set(++last, { ok, ng }); api.postMessage({ id: last, name, args }); });
  return {
    lang,
    merge: {
      // タブを閉じるのは待たせられないので、変更のたびに渡して、拡張側がすぐに書く
      draftWait: 0,
      open: () => call('open'),
      gitState: () => call('gitState'),
      unmerged: () => call('unmerged'),
      commits: query => call('commits', query),
      findDraft: key => call('findDraft', key),
      writeDraft: (key, text) => call('writeDraft', key, text),
      clearDrafts: keep => call('clearDrafts', keep),
      save: (bytes, overwrite) => call('save', bytes, overwrite),
      finish: how => call('finish', how),
      onClosing() {},
    },
    settings: { read: () => call('settingsRead'), write: (key, value) => call('settingsWrite', key, value) },
  };
}
