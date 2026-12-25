// 単体アプリ(Tauri)とのつなぎ。Tauri に触れてよいのは、このファイルだけ
import type { Dropped, Host, MergeHost } from '../app/host.ts';

const call = (command: string, args?: unknown, options?: object): Promise<any> => (window as any).__TAURI__.core.invoke(command, args, options);
const load = async (which: string) => new Uint8Array(await call('load', { which }));

const session = {
  async open() { const [base, local, remote, name] = await Promise.all([load('base'), load('local'), load('remote'), call('file_name')]); return { base, local, remote, name }; },
  finish: how => call('finish', { resolved: how === 'resolved' }),
} satisfies Partial<MergeHost>;
export const host: Host = {
  merge: {
    ...session,
    gitState: () => call('git_state'),
    unmerged: () => call('git_unmerged'),
    commits: q => call('git_log', q),
    findDraft: inputs => call('draft_find', { inputs }),
    writeDraft: (inputs, text) => call('draft_write', { inputs, text }),
    clearDrafts: keep => call('draft_clear', { keep }),
    save: (bytes, overwrite) => call('save', bytes, { headers: { overwrite: String(overwrite) } }),
    onClosing(run) { window.addEventListener('host-closing', () => void run()); void call('watch_close'); },
  },
  compare: {
    ...session,
    comparing: () => call('comparing'),
    editing: () => call('editing'),
    saveRight: (bytes, overwrite) => call('save_right', bytes, { headers: { overwrite: String(overwrite) } }),
    guardClose(run) { window.addEventListener('host-closing', run); return on => void call('hold_close', { on }); },
    restarter: async () => await call('can_restart') ? () => call('restart') : null,
  },
  settings: { read: () => call('settings_read'), write: (key, value) => call('settings_write', { key, value }) },
  start: {
    async waiting(show) {
      if (!await call('starting')) return false;
      window.addEventListener('host-drop', e => show((e as CustomEvent<Dropped>).detail));
      return true;
    },
    pick: (save, title, name) => call('pick_file', { save, title, name }),
    launch: files => call('launch', { files }),
    registration: change => call('git_register', { change }),
  },
};
