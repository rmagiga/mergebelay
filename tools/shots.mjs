// 文書に載せる画面の画像を、今のコードから撮る。アプリは作らず、窓も開かない(Edge を使う)。使い方: node tools/shots.mjs [出力先]
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = process.argv[2] ?? 'docs/images', tmp = mkdtempSync(join(tmpdir(), 'merge-shots-')), sleep = ms => new Promise(r => setTimeout(r, ms)); mkdirSync(out, { recursive: true });
/** 例は画面のテストと同じ。目印の行を自然な形にし、英語の画面では例の言葉も英語にする */
const words = { ja: { '//A': "import { round } from './math';", '//B': '// 値引きを決める' }, en: { '//A': "import { round } from './math';", '//B': '// Decide the discount', '請求書の金額を計算する': 'Calculate the invoice amount', '軽減税率の品は、値引きの対象にしない': 'No discount on reduced-rate items', '値引きを段階にする': 'Add discount tiers', '軽減税率に対応する': 'Support the reduced tax rate', '佐藤': 'Sato', '鈴木': 'Suzuki' } };
for (const [lang, map] of Object.entries(words)) {
  const swap = { name: 'words', setup: b => b.onLoad({ filter: /screen-host\.ts$/ }, a => ({ loader: 'ts', contents: Object.entries(map).reduce((s, [from, to]) => s.replaceAll(from, () => to.replaceAll("'", /^\/\/A/.test(from) ? '"' : "'")), readFileSync(a.path, 'utf8')) })) };
  await build({ bundle: true, format: 'esm', target: 'es2022', logLevel: 'warning', plugins: [swap], outfile: join(tmp, lang + '.js'), stdin: { contents: "import { editor } from './editors/cm.ts'; import { start } from './shell.ts'; import { host } from '../../test/screen-host.ts'; start(editor, host).then(a => { window.app = a; });", resolveDir: 'src/ui', sourcefile: 'shots.ts', loader: 'ts' } });
  writeFileSync(join(tmp, lang + '.css'), readFileSync('src/ui/style.css')); writeFileSync(join(tmp, lang + '.html'), readFileSync('src/ui/index.html', 'utf8').replaceAll('{{editor}}', lang));
}
const type = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
const server = createServer((q, r) => { const f = join(tmp, new URL(q.url, 'http://x').pathname.slice(1)); if (!/\.(html|js|css)$/.test(f) || !existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': type[f.split('.').pop()] }).end(readFileSync(f)); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const data = join(tmp, 'profile'), edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${data}`, 'about:blank'], { stdio: 'ignore' }), gone = new Promise(r => edge.on('exit', r));
try {
  const f = join(data, 'DevToolsActivePort'); for (let i = 0; i < 800 && !(existsSync(f) && readFileSync(f, 'utf8').includes('\n')); i++) await sleep(25);
  const t = await (await fetch(`http://127.0.0.1:${readFileSync(f, 'utf8').split('\n')[0]}/json/new?about:blank`, { method: 'PUT' })).json(), ws = new WebSocket(t.webSocketDebuggerUrl), wait = new Map(), wrong = []; let id = 0; await new Promise(r => { ws.onopen = r; });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') wrong.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); wait.get(m.id)?.(m); };
  const call = async (method, params = {}) => { const m = await new Promise((r, no) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); setTimeout(() => no(Error('返事がない: ' + method)), 15000); }); if (m.error) throw Error(m.error.message); return m.result; };
  const js = async x => { const r = await call('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description + '\n' + x); return r.result.value; };
  const until = async x => { for (let i = 0; i < 500; i++) { if (await js(x).catch(() => false)) return; await sleep(10); } throw Error('待っても変わらない: ' + x + '\n' + wrong.join('\n')); }, settle = async () => { for (let i = 0; i < 6; i++) await js('new Promise(r => { setTimeout(r, 300); requestAnimationFrame(() => requestAnimationFrame(() => r())); })'); };
  // 描き直しの合図は、まれに来ない。settle は長くは待たず、open は開き直す
  await call('Runtime.enable'); await call('Page.bringToFront');
  const theme = value => call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] }), agent = await js('navigator.userAgent');
  const shot = async name => { await settle(); await sleep(150); writeFileSync(join(out, name + '.png'), Buffer.from((await call('Page.captureScreenshot')).data, 'base64')); console.log(join(out, name + '.png')); };
  for (const lang of Object.keys(words)) {
    const open = async (query, ready, h = 680) => { await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: h, deviceScaleFactor: 2, mobile: false }); for (let n = 1; ; n++) { await call('Page.navigate', { url: 'about:blank' }); await call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/${lang}.html${query}` }); await call('Page.bringToFront'); try { await until(ready); break; } catch (e) { if (n === 3) throw e; console.error('開き直す: ' + lang + query); } } await settle(); };
    await call('Emulation.setUserAgentOverride', { userAgent: agent, acceptLanguage: lang === 'ja' ? 'ja-JP' : 'en-US' }); await theme('light');
    const merging = "window.app?.work.phase === 'working' && app.marks.words";
    await open('', merging); const ids = await js('app.work.conflicts');
    // 1つ解いた所から、2つ目と3つ目の競合を見ている様子
    await js(`app.work.pick('localRemote', ${ids[0]}); app.work.go(${ids[2]})`); await settle(); await shot('merge-' + lang); await theme('dark'); await shot('merge-dark-' + lang); await theme('light');
    await js("document.querySelector('#gut-remote .grp.now [data-do=more]').click()"); await shot('choices-' + lang); await js("document.getElementById('more').hidePopover()");
    // 相手側の変更が結果から消えた所を作り、保存の前の警告を出す
    await js(`app.work.pick('remote', ${ids[1]}); app.work.pick('remote', ${ids[2]}); app.ad.put(${ids[2]}, 'edited', '  return 0;\\n'); app.work.pick('remote', ${ids[3]}); app.work.go(${ids[2]})`); await sleep(600); await js("document.getElementById('check').click()"); await shot('review-' + lang);
    await open('?compare&editable', 'window.comparing?.painted'); await js("document.getElementById('next').click()"); await shot('compare-' + lang);
    await open('?start', "document.getElementById('start') && !document.getElementById('start').hidden", 640); await js('document.activeElement.blur()'); await shot('start-' + lang);
  }
} finally { edge.kill(); await gone; server.close(); server.closeAllConnections(); for (let i = 0; i < 40; i++) { try { rmSync(tmp, { recursive: true, force: true }); break; } catch { await sleep(100); } } }
