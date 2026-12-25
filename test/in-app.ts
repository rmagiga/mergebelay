// 実際のアプリの中で動き、test/app.mjs に頼まれた操作をして、見えたものを書き出す。良し悪しは app.mjs が決める
import type { App } from '../src/ui/shell.ts';

const invoke = (window as any).__TAURI__.core.invoke as (c: string, a?: object) => Promise<any>;
const el = (id: string) => document.getElementById(id)!, button = (id: string) => el(id) as HTMLButtonElement;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
/** 混んでいると描画の回数では足りないので、時間で待つ */
const until = async (done: () => unknown) => { for (const end = Date.now() + 20000; !done() && Date.now() < end;) await sleep(20); };
const report = (x: object) => invoke('report', { text: JSON.stringify(x) });

export async function run(shell: App | null) {
  const script = await invoke('script') as string, comparing = (window as any).comparing;
  if (comparing) {
    await until(() => comparing.painted); const take = () => document.querySelector<HTMLButtonElement>('#strip [data-do=revert]')!;
    take().click(); await until(() => !button('save').disabled); button('save').click(); await until(() => button('save').disabled);
    take().click(); await until(() => !button('save').disabled);
    // 保存していないので、一度目の閉じる操作では開いたまま。閉じるまでの上限(3秒)より長く待つ
    await invoke('close_window'); await sleep(4000); await report({ note: el('note').textContent, name: el('name').textContent }); await invoke('close_window'); return;
  }
  if (!shell) {
    const [, base, local, remote, merged] = JSON.parse(script) as string[]; await invoke('launch', { files: { base, local, remote, merged } }); return;
  }
  const { ad, work, marks } = shell, state = () => ({ text: ad.text(), places: ad.places().map(p => [p.from, p.to, p.choice]), current: work.current });
  if (script === 'bench') { await until(() => marks.painted); await report({ ready: performance.timeOrigin + marks.painted!, marks }); await invoke('finish', { resolved: false }); }
  else if (script === 'settings') {
    // 見えている大きさを書き出し、変えてすぐに閉じる
    await until(() => marks.painted); const size = document.querySelector<HTMLSelectElement>('#view select[name=font]')!;
    await report({ size: getComputedStyle(document.querySelector('.cm-content, .view-lines')!).fontSize }); size.value = '18'; size.dispatchEvent(new Event('change')); el('cancel').click();
  }
  else if (script === 'draft-work') {
    // この後、外から強制終了される
    work.pick('local'); ad.put(work.conflicts[1]!, 'none', '途中まで\n'); work.move(1); await sleep(0); await report(state());
  } else if (script === 'draft-resume') {
    const begin = state(), said = el('draft').innerText, resumed = work.draft?.kind === 'resumed';
    for (const id of work.conflicts) ad.choose([id], 'remote'); await sleep(0); await report({ begin, said, resumed, text: ad.text() }); el('save').click();
  } else if (script === 'cancel') { work.pick('local'); await sleep(0); el('cancel').click(); }
  else {
    // 保存する。git の中で開いたときは、git から読んだことも書き出す
    for (const id of work.conflicts) ad.choose([id], 'remote'); await sleep(0);
    if (script === 'save') {
      await until(() => el('op').textContent && !el('files').hidden); [...document.querySelectorAll<HTMLButtonElement>('#strip button')].find(b => b.textContent === '変更理由')?.click();
      const why = () => [...document.querySelectorAll('#strip .why section')].map(e => e.textContent ?? ''); await until(() => document.querySelector('#strip .why li'));
      await report({ text: ad.text(), heads: ['h-local', 'h-remote'].map(id => [...el(id).childNodes].map(x => x.textContent).join(' ')), files: el('files').textContent, why: why() });
    }
    el('save').click();
  }
}
