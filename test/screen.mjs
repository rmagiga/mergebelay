// 描画しないと分からないことだけを、ブラウザーで確かめる。アプリは作らない。使い方: node test/screen.mjs [cm|monaco] [--shots=出力先]
// 計算、選び方、文言は、test/*.test.ts のユニットテストで確かめる。ここに足す前に、そちらで確かめられないかを考える
// 省くと、製品に入れる cm だけを確かめる
// Windows に標準で入っている Edge を、画面を出さずに使う
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const args = process.argv.slice(2), shots = args.find(x => x.startsWith('--shots='))?.slice(8), named = args.find(x => !x.startsWith('--')), eds = [named ?? 'cm'];
const tmp = mkdtempSync(join(tmpdir(), 'merge-screen-')), sleep = ms => new Promise(r => setTimeout(r, ms)); if (shots) mkdirSync(shots, { recursive: true });
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'OK' : 'NG'}  ${n} ${x}`); };

const common = { bundle: true, format: 'esm', target: 'es2022', loader: { '.ttf': 'file' }, logLevel: 'warning' };
await Promise.all(eds.map(async e => {
  await build({ ...common, stdin: { contents: `import { editor } from './editors/${e}.ts'; import { start } from './shell.ts'; import { host } from '../../test/screen-host.ts'; start(editor, host).then(a => { window.app = a; });`, resolveDir: 'src/ui', sourcefile: e + '.ts', loader: 'ts' }, outfile: join(tmp, e + '.js') });
  let css = ''; try { css = readFileSync(join(tmp, e + '.css'), 'utf8'); } catch { /* なし */ }
  writeFileSync(join(tmp, e + '.css'), css + readFileSync('src/ui/style.css', 'utf8')); writeFileSync(join(tmp, e + '.html'), readFileSync('src/ui/index.html', 'utf8').replaceAll('{{editor}}', e));
  if (e === 'monaco') await build({ ...common, entryPoints: { 'editor.worker': 'node_modules/monaco-editor/esm/vs/editor/editor.worker.js' }, outdir: tmp });
}));
const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer((q, r) => { const f = join(tmp, new URL(q.url, 'http://x').pathname.slice(1)); if (!existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': type[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f)); });
await new Promise(r => server.listen(0, '127.0.0.1', r)); const site = `http://127.0.0.1:${server.address().port}/`;
/** 編集部品ごとに別のブラウザーにする。同じブラウザーの裏のタブでは、描画が止まるため */
async function browse(ed) {
  const data = join(tmp, 'profile-' + ed), edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${data}`, 'about:blank'], { stdio: 'ignore' }), gone = new Promise(r => edge.on('exit', r));
  try {
    const f = join(data, 'DevToolsActivePort'); for (let i = 0; i < 800 && !(existsSync(f) && readFileSync(f, 'utf8').includes('\n')); i++) await sleep(25);
    await run(ed, readFileSync(f, 'utf8').split('\n')[0]);
  } catch (x) { ok(`[${ed}] 最後まで動く`, false, String(x.stack)); } finally { edge.kill(); await gone; }
}

/** ブラウザーの返事を待つ上限(ミリ秒) */
const LIMIT = 15000;
async function page(port) {
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(), ws = new WebSocket(t.webSocketDebuggerUrl), wait = new Map(), errors = []; let id = 0; await new Promise(r => { ws.onopen = r; });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) wait.get(m.id)(m.result ?? m); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); };
  const send = (method, params) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); }), within = (x, ms) => { let t; return Promise.race([x, new Promise(r => { t = setTimeout(r, ms, null); })]).finally(() => clearTimeout(t)); };
  let stuck = null;
  /** 返事がなければ、画面の様子を記録して、そこで終える。描画の合図が返らず、永久に待つことがあったため */
  const call = async (method, params = {}) => {
    if (stuck) throw stuck;
    const at = Error(`${LIMIT / 1000}秒待っても返事がない: ${method} ${JSON.stringify(params).slice(0, 200)}`), got = await within(send(method, params), LIMIT); if (got) return got;
    const now = await within(send('Runtime.evaluate', { expression: "`タブは ${document.visibilityState}、フォーカスは ${document.hasFocus()}、開いてから ${Math.round(performance.now())} ミリ秒`", returnByValue: true }), 3000);
    console.log(`止まった  画面の処理は${now ? '動いている: ' + (now.result?.value ?? JSON.stringify(now)) : '応答しない'}  画面の誤り: ${errors.join(' | ') || 'なし'}`);
    throw stuck ??= at;
  };
  await call('Runtime.enable');
  const js = async x => { const r = await call('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description + '\n' + x); return r.result.value; };
  const until = async (x, n = 400) => { for (let i = 0; i < n; i++) { if (await js(x).catch(() => false)) return true; await sleep(10); } return false; }, paint = () => js('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))');
  const size = (w, h = 860) => call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  return {
    js, until, paint, size, call, errors,
    go: async (url, w) => { await size(w); await call('Page.navigate', { url }); if (!await until("window.app?.work.phase === 'working' && app.marks.words", 2000)) throw Error('開かない: ' + errors.join()); await paint(); },
    key: async (key, code, vk, modifiers = 0) => { for (const t of ['rawKeyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type: t, key, code, windowsVirtualKeyCode: vk, modifiers }); await paint(); },
    /** 見えている要素を、本物のマウスで押す */
    click: async find => {
      const at = await js(`(()=>{const e=${find};if(!e)return null;const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`); if (!at) throw Error('押す所がない: ' + find);
      for (const t of ['mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type: t, x: at[0], y: at[1], button: 'left', clickCount: 1 }); await paint();
    },
    shot: async n => { if (shots) writeFileSync(join(shots, n + '.png'), Buffer.from((await call('Page.captureScreenshot')).data, 'base64')); },
  };
}

async function run(ed, port) {
  const p = await page(port), { js, key, click, paint } = p, n = t => `[${ed}] ${t}`, shot = t => p.shot(`${ed}-${t}`), settle = async () => { for (let i = 0; i < 4; i++) await paint(); };
  const btn = text => `[...document.querySelectorAll('#strip button')].find(b=>b.textContent.includes('${text}')&&b.getBoundingClientRect().height)`, state = () => js("document.querySelector('#strip .state')?.textContent ?? ''"), left = () => js("document.getElementById('left').textContent");
  const go = async id => { await js(`app.work.go(${id})`); await settle(); }, file = x => `${site}${ed}.html${x ? '?' + x : ''}`;
  /** 今の競合の横にあるボタン。side は、左と結果の間か、結果と右の間か */
  const g = (side, what) => `document.querySelector('#gut-${side} .grp.now [data-do=${what}]')`;
  /** 左右の「採用」が列の間にあり、今の領域の見えている始まりと同じ高さにある */
  const beside = () => js(`(()=>{const R=x=>document.getElementById(x).getBoundingClientRect(),st=!!document.querySelector('#work.stacked'),v=R(st?'local':'panes');return (st?[['local','local','remote'],['remote','local','remote']]:[['local','local','result'],['remote','result','remote']]).every(([s,a,b])=>{const e=document.querySelector('#gut-'+s+' .grp.now [data-do='+s+']'),rows=[...document.querySelectorAll(st?':is(#local,#remote) .r-now':':is(#local,#result,#remote) .r-now')].map(x=>x.getBoundingClientRect()).filter(r=>r.bottom>v.top+8);if(!e||!rows.length)return false;const r=e.getBoundingClientRect(),y=Math.max(Math.min(...rows.map(x=>x.top)),v.top);return r.left>=R(a).right-1&&r.right<=R(b).left+1&&r.top>=v.top&&r.bottom<=v.bottom&&Math.abs(r.top-y)<=6})})()`);
  /** コードの欄と操作欄の位置。どの競合でも動いてはならない */
  const frame = () => js("JSON.stringify([document.getElementById('panes').getBoundingClientRect().top,...['gut-local','result','gut-remote'].map(k=>document.getElementById(k).getBoundingClientRect().x)].map(Math.round))");
  /** 今の領域が、3つの欄のどれでも見えている */
  const seen = () => js("['local','result','remote'].every(p=>{const v=document.getElementById(p).getBoundingClientRect();return [...document.querySelectorAll('#'+p+' .r-now')].some(e=>{const r=e.getBoundingClientRect();return r.top>=v.top-1&&r.bottom<=v.bottom+1})})");
  /** 画面の言語は OS の言語で決まる。テストする機械の設定に左右されないように指定する */
  const agent = await js('navigator.userAgent'), speak = acceptLanguage => p.call('Emulation.setUserAgentOverride', { userAgent: agent, acceptLanguage }); await speak('ja-JP');
  // OS の設定に左右されないように、明るい配色から始める
  await p.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  const type = text => p.call('Input.insertText', { text }), insert = async text => { await type(text); await settle(); };
  const compare = async query => { await p.call('Page.navigate', { url: file(query) }); await p.until('window.comparing?.painted', 2000); await settle(); };
  /** はみ出したか、小さすぎるボタン */
  const over = () => js("[...document.querySelectorAll('button')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&getComputedStyle(e).visibility!=='hidden'&&(r.right>innerWidth+.5||r.left<0||r.height<24||e.scrollWidth>e.clientWidth+1)}).map(e=>e.textContent).concat(document.documentElement.scrollWidth>innerWidth?['横にはみ出す']:[]).join(' | ')");
  /** 帯の説明が切れていないか。開いた競合と解いた競合を順に見て、切れた所と帯の高さを返す */
  const hints = () => js("(()=>{const cut=[],tall=new Set();const see=()=>{const bar=document.querySelector('#strip .bar'),h=bar.querySelector('.hint');tall.add(bar.getBoundingClientRect().height);if(h.scrollWidth>h.clientWidth||h.getBoundingClientRect().width<1||bar.scrollHeight>bar.clientHeight||new Set([...bar.querySelectorAll(':scope>.b')].map(b=>b.offsetTop)).size!==1)cut.push(bar.textContent)};const was=app.work.current;for(const id of app.work.conflicts){for(const c of ['none','local','remoteLocal']){app.work.pick(c,id);see()}app.work.pick('none',id);app.ad.put(id,'none','x\\n');see();app.ad.undo()}app.work.go(was);return {cut,tall:[...tall]}})()");
  const oneRow = () => js("new Set(['prev','undo','check','save'].map(x=>document.getElementById(x).offsetTop)).size===1");
  const level = () => js('(t=>Math.max(...t)-Math.min(...t)<=1)(app.ad.tops())');

  // 並び方と、解くときの動き
  await p.go(file(), 1366); await settle(); await shot('最初'); const ids = await js('app.work.conflicts'), home = await frame();
  ok(n('開くと、左・結果・右の3列が同じ幅で並ぶ'), await js("(w=>w[0]>390&&Math.max(...w)-Math.min(...w)<=1)(['local','result','remote'].map(x=>document.getElementById(x).offsetWidth))"));
  await click(g('local', 'local')); ok(n('競合の横のボタンを押すと解け、コードと操作欄の位置は動かない'), /✓ main を採用/.test(await state()) && /残り 3/.test(await left()) && await frame() === home, await state());
  await click("document.getElementById('undo')"); await settle(); const undone = /未解決/.test(await state()); await key('2', 'Digit2', 50, 1); ok(n('ボタンで元に戻せて、キーでも解ける'), undone && /✓ feature\/tax を採用/.test(await state()), await state());
  let lost = ''; for (const id of ids) { await go(id); if (await frame() !== home || !await seen() || !await beside()) lost += ` ${ids.indexOf(id) + 1}`; } ok(n('どの競合へ移っても、3列に見え、ボタンが横にある'), !lost, lost);
  await go(ids[2]); await js('app.ad.scrollTo(app.ad.tops()[1]+300)'); await settle(); ok(n('長い競合の途中でも、「採用」が見え、3列のスクロールがそろう'), await beside() && await level()); await shot('長い競合の途中');
  await go(ids[2]); await click(g('remote', 'more')); await settle(); const menu = await js("(r=>r.height>100&&r.bottom<=innerHeight&&r.right<=innerWidth)(document.getElementById('more').getBoundingClientRect())"); await shot('ほかの選び方'); await click("document.querySelector('#more [data-do=empty]')"); await go(ids[2]);
  ok(n('ほかの選び方が画面の中に開き、空にしても、今の競合が3列に見える'), menu && /✓ 空にした/.test(await state()) && await seen()); await js('app.ad.undo()');
  // ホイールのなめらかな動きと同じ、少しずつ進む動き。列をそろえる処理が、途中で引き戻してはならない。Monaco は自前で動かすので、この動きがない
  if (ed === 'cm') { await js('app.ad.scrollTo(300)'); await settle(); await js("app.ad.l.scrollDOM.scrollTo({top:700,behavior:'smooth'})"); ok(n('なめらかに動かすと、途中で止まらずに進み、3列がそろう'), await p.until('app.ad.tops().every(x=>Math.abs(x-700)<=1)', 150), await js('app.ad.tops().map(Math.round).join()')); }

  // 文字の入力
  await go(ids[1]); await js(`app.ad.caret(app.ad.states()[${ids[1]}].from,0)`); await paint(); await insert('/*手*/'); const typed = await js("/まだ未解決です/.test(document.querySelector('#strip .hint').textContent)");
  await click(g('local', 'edited')); ok(n('手で直しても未解決のままで、「この内容で解決」を押すと解決する'), typed && /✓ 手直しした内容/.test(await state()) && /\/\*手\*\//.test(await js('app.ad.text()')), await state());
  // 日本語入力ソフトと同じ経路(変換中の文字 → 確定)
  const snap = () => js('JSON.stringify([app.ad.text(),app.ad.states()])'); await go(ids[0]); await js(`app.ad.caret(app.ad.states()[${ids[0]}].from,2)`); await settle(); const first = await snap(), count = s => JSON.parse(s)[0].length;
  for (const text of ['に', 'にほ', 'にほん', '日本']) { await p.call('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length }); await paint(); }
  await insert('日本'); const after = await snap(); ok(n('日本語の変換では、確定した文字だけが1回入る'), count(after) === count(first) + 2 && JSON.parse(after)[0].includes('日本') && !JSON.parse(after)[0].includes('にほ'), `増えた文字 ${count(after) - count(first)}`);
  let same = false; for (let i = 0; i < 5 && !same; i++) { await js('app.ad.undo()'); await settle(); same = await snap() === first; } ok(n('変換で入れた文字を、元に戻せる'), same);
  // 編集部品を通した選択と Undo。CodeMirror は test/cm-state.test.ts でも詳しく確かめている
  ok(n('選択を混ぜて行い、すべて戻すと、文字も選択も元のとおり'), await js("(()=>{const s=()=>JSON.stringify([app.ad.text(),app.ad.states()]),a=s(),c=['local','remote','base','edited','localRemote','remoteLocal','empty','none'],n=app.work.merge.regions.length;for(let i=0;i<60;i++)app.ad.choose([i*7%n],c[i*5%8]);const moved=s()!==a;for(let i=0;i<60;i++)app.ad.undo();return moved})()") && (await settle(), await snap() === first));
  // 打っている間に欄を作り直すと、文字が消えるか、変換が切れる
  const area = "document.querySelector('#strip .memo textarea')"; await click(btn('メモ')); await settle(); await insert('税率を'); await js('window.typed=' + area); await insert('確認'); await sleep(400); await settle();
  ok(n('メモを打っている間、欄は作り直されない'), await js(area + '===window.typed&&window.typed===document.activeElement&&window.typed.value') === '税率を確認'); await key('Escape', 'Escape', 27);

  // 確認の欄、配色、検索、並べ方、文字の大きさ
  await key('F9', 'F9', 120); await go(ids[2]); await shot('確認');
  ok(n('確認を開いても、帯と3列が重ならずに見える'), await seen() && await js("(()=>{const q=document.getElementById('review').getBoundingClientRect();return q.width>0&&['strip','remote'].every(x=>document.getElementById(x).getBoundingClientRect().right<=q.left+1)&&q.right<=innerWidth})()"));
  /** 広い面の背景の明るさ(0から1)。選んだボタンは、わざと逆の明るさにしている */
  const faces = () => js("[...document.querySelectorAll('body, body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width*r.height>1500&&!e.closest('.on,.main,.slider')}).map(e=>{const m=/rgba?\\(([\\d.]+), ([\\d.]+), ([\\d.]+)(?:, ([\\d.]+))?\\)/.exec(getComputedStyle(e).backgroundColor);return m&&(m[4]===undefined||+m[4]>.5)?(+m[1]+ +m[2]+ +m[3])/765:null}).filter(x=>x!==null)"), ink = () => js("(m=>(+m[0]+ +m[1]+ +m[2])/765)(getComputedStyle(document.querySelector('#local .cm-line, #local .view-line span')).color.match(/[\\d.]+/g))");
  await p.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] }); await settle(); const night = await faces(); ok(n('OS が暗い配色なら、開いたまま全体が暗くなり、明るい面が残らない'), night.length > 8 && Math.max(...night) < 0.3 && await ink() > 0.5, `最も明るい面 ${Math.max(...night).toFixed(2)}`); await shot('暗い');
  await p.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] }); await key('F9', 'F9', 120);
  const tops = () => js("JSON.stringify(['local','result','remote'].map(x=>Math.round(document.querySelector('#'+x+' .cm-line, #'+x+' .view-line').getBoundingClientRect().top)))"), box = "document.querySelector('#result .cm-search input[name=search], #result .find-widget.visible .find-part textarea')";
  await js('app.ad.scrollTo(0);app.ad.caret(0,0)'); await settle(); const unmoved = await tops(); await key('f', 'KeyF', 70, 2); await settle(); await sleep(100); await shot('検索');
  ok(n('Ctrl+F で日本語の検索欄が開き、3列の行の位置はずれない'), await js(box + '?.placeholder') === '検索' && await tops() === unmoved, unmoved + ' ' + await tops()); await key('Escape', 'Escape', 27); await settle();
  await click(btn('上下に並べる')); await go(ids[0]); await shot('上下'); const below = await js("(([l,r,s])=>l.top===r.top&&s.top>=l.bottom&&s.width>l.width*1.8)(['local','remote','result'].map(x=>document.getElementById(x).getBoundingClientRect()))") && await seen() && await beside();
  await click(btn('上下に並べる')); await go(ids[0]); ok(n('上下に並べても、もう一度押して3列に戻しても、ボタンが競合の横にある'), below && await seen() && await beside() && await level());
  const font = async v => { await click(btn('表示')); await js(`(s=>{s.value='${v}';s.dispatchEvent(new Event('change'))})(document.querySelector('#view select[name=font]'))`); await js("document.getElementById('view').hidePopover()"); await settle(); };
  await font(16); await go(ids[2]); ok(n('文字を大きくしても、今の競合が3列に見え、ボタンが横にある'), await seen() && await beside()); await font(13);

  // 解き終えて保存する
  await js("app.work.pickRest('remote')"); await settle(); await shot('完了'); ok(n('すべて解くと、言葉で示し、保存を押せる'), /すべて解決しました/.test(await left()) && await js("!document.getElementById('save').disabled"));
  await click("document.getElementById('save')"); if (!await js('window.saved')) await click("document.getElementById('save')"); await p.until('window.saved'); ok(n('保存した内容が、見えている結果と同じ'), await js('window.saved===app.ad.text()'));
  await p.go(file('many=300'), 1366); await js('app.work.go(app.work.conflicts[299])'); await settle(); await settle(); ok(n('離れた 300 番目の競合へ動いても、ボタンが横にある'), await seen() && await beside());

  // 比較
  const row = `(()=>{const rows=s=>new Map([...document.querySelectorAll('#'+s+' .cm-line,#'+s+' .view-line')].map(e=>[e.textContent.replaceAll(String.fromCharCode(160),' '),Math.round(e.getBoundingClientRect().top)]).filter(x=>x[0].startsWith('export ')));const a=rows('local'),b=rows('remote');let n=0;for(const [k,y] of a)if(b.has(k)){n++;if(Math.abs(b.get(k)-y)>1)return false}return n>0})()`;
  await compare('compare&editable'); await key('F7', 'F7', 118); await key('F7', 'F7', 118); await settle(); await shot('比較');
  ok(n('比較は左右2列で、違いへ移っても、同じ行が同じ高さに並ぶ'), /違い 3 \//.test(await left()) && await js(row) && await js("(w=>w[0]>600&&w[1]===0&&Math.abs(w[0]-w[2])<=2)(['local','result','remote'].map(x=>document.getElementById(x).offsetWidth))"), await left());
  const at0 = await js('JSON.stringify(comparing.ad.tops())'); await click("[...document.querySelectorAll('#remote .cm-line, #remote .view-line')].find(e=>{const r=e.getBoundingClientRect();return r.top>300&&e.textContent.length>3})"); await insert('zzz');
  ok(n('比較の右の欄に直接打てて、スクロールは動かない'), (await js('comparing.ad.right()')).includes('zzz') && /未保存/.test(await js("document.getElementById('name').textContent")) && await js('JSON.stringify(comparing.ad.tops())') === at0);
  await key('s', 'KeyS', 83, 2); await settle(); ok(n('Ctrl+S で、打った内容を保存する'), await js('window.savedRight===comparing.ad.right()'));

  // 開始画面
  const started = async () => { await p.call('Page.navigate', { url: file('start') }); await p.until("document.getElementById('start')&&!document.getElementById('start').hidden", 2000); await settle(); };
  /** どのタブでも、スクロールせずに全部が見えるか。はみ出したタブを返す */
  const spill = async () => { let out = ''; for (const k of ['paste', 'merge', 'compare']) { await click(`document.getElementById('tab-${k}')`); if (!await js("(e=>e.scrollHeight<=e.clientHeight&&e.scrollWidth<=e.clientWidth&&[...e.querySelectorAll('header *,.slots b,.slots span,label b,#start-note')].every(x=>x.scrollWidth<=x.clientWidth+1||getComputedStyle(x).display==='inline'))(document.getElementById('start'))")) out += ' ' + k; } return out; };
  await started(); await shot('開始画面'); await click("document.querySelector('#start [data-pick=compare-local]')"); await settle(); await shot('開始画面 1つ選ぶ');
  await js("(r=>window.dispatchEvent(new CustomEvent('host-drop',{detail:{at:[r.x+9,r.y+9],files:['C:/work/落とした.txt']}})))(document.querySelector('#start [data-pick=compare-remote]').getBoundingClientRect())"); await settle();
  ok(n('1つを選び、もう1つを枠に落とすと、すぐにその2つで開く'), await js("window.launched?.local==='C:/work/1.txt'&&window.launched.remote==='C:/work/落とした.txt'"));
  await click("document.getElementById('tab-merge')"); await shot('開始画面 マージ'); await click("document.getElementById('git-open')"); await settle(); await shot('git に登録'); await click("document.getElementById('do-register')"); await settle(); await click("document.getElementById('register-close')"); await settle();
  ok(n('git に登録すると、開始画面の1行も変わる'), await js("/登録済み/.test(document.getElementById('git-state').textContent)&&!document.querySelector('dialog[open]')"));
  await click("document.getElementById('tab-paste')"); await shot('開始画面 貼り付け'); for (const [id, text] of [['paste-before', 'a\nx = 1\nz\n'], ['paste-after', 'a\nx = 2\nz\n']]) { await js(`document.getElementById('${id}').focus()`); await insert(text); }
  await click("document.getElementById('paste-go')"); await p.until('window.comparing?.painted', 2000); await settle(); ok(n('2つ貼って「比べる」を押すと、左右に比べて出る'), await js("document.getElementById('start').hidden&&/違い 1 \\/ 1/.test(document.getElementById('left').textContent)"));

  // 幅と言葉。英語は長いので、両方で確かめる
  /** 画面の言葉のうち、日本語が残っている所。コードと、例のコミットの件名は除く */
  const japanese = () => js("[...[...document.querySelectorAll('#bar, #strip .bar, #heads, .gut, #view, #more, #keys, #filelist, #review .title, #review .bulk')].map(e=>e.textContent),...[...document.querySelectorAll('[title],[aria-label]')].filter(e=>!e.closest('#local,#result,#remote')).flatMap(e=>[e.title,e.getAttribute('aria-label')??''])].filter(s=>/[ぁ-んァ-ヶ一-龠　「」、。]/.test(s)).join(' | ')");
  for (const [lang, name] of [['ja-JP', '日本語'], ['en-US', '英語']]) {
    await js('localStorage.clear()'); await speak(lang); await p.go(file(), 1366); const cut = [];
    for (const w of [1366, 1099, 800]) { await p.size(w); await go(ids[2]); const r = await hints(), o = await over(); if (r.cut.length || r.tall.length !== 1) cut.push(`幅 ${w} の帯: ${r.cut[0] ?? r.tall}`); if (o) cut.push(`幅 ${w} のボタン: ${o}`); if (!await beside()) cut.push(`幅 ${w} の横のボタン`); await shot(`${name} ${w}`); }
    if (lang === 'en-US') { await p.size(1366); await key('F9', 'F9', 120); await settle(); const rest = await japanese(); ok(n('日本語でない OS では、画面がすべて英語になる'), await js("document.documentElement.lang==='en'") && !rest, rest); }
    await p.go(file('many=12'), 1366); await settle(); if (!await oneRow()) cut.push('競合 12 件の上の帯');
    await compare('compare&editable'); await p.size(800); await settle(); let o = await over(); if (o) cut.push('比較: ' + o); await started();
    for (const [w, h] of [[1366, 860], [800, 480]]) { await p.size(w, h); await settle(); o = await spill() + await over(); if (o) cut.push(`開始画面 ${w}x${h}: ${o}`); await shot(`${name} 開始画面 ${w}`); }
    ok(n(`${name}で、幅を変えても、説明が切れず、ボタンがはみ出さない`), !cut.length, cut.join(' / '));
  }
  ok(n('実行中の誤りがない'), !p.errors.length, p.errors.join(' | '));
}
await Promise.all(eds.map(browse)); server.close(); server.closeAllConnections();
for (let i = 0; i < 40; i++) { try { rmSync(tmp, { recursive: true, force: true }); break; } catch { await sleep(100); } }
console.log(bad ? `不合格 ${bad} 件` : 'すべて合格'); process.exit(bad ? 1 : 0);
