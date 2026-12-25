// VS Code の中で動く確認。画面の中には手を入れず、人と同じようにマウスとキーで操作する
const vscode = require('vscode'), fs = require('node:fs'), path = require('node:path');
const sleep = ms => new Promise(r => setTimeout(r, ms)), out = { steps: [] };
const put = () => fs.writeFileSync(process.env.PROBE_OUT, JSON.stringify(out));

async function cdp() {
  let t; for (let i = 0; i < 100 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${process.env.PROBE_PORT}/json/list`)).json()).find(x => x.type === 'page' && /workbench/.test(x.url)); } catch { /* まだ */ } if (!t) await sleep(100); }
  const ws = new WebSocket(t.webSocketDebuggerUrl), wait = new Map(); let id = 0; await new Promise((r, n) => { ws.onopen = r; ws.onerror = n; });
  ws.onmessage = e => { const m = JSON.parse(e.data); wait.get(m.id)?.(m.result ?? m.error); };
  return (method, params = {}) => new Promise((r, n) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); setTimeout(() => n(Error('応答がない: ' + method)), 10000); });
}

exports.run = async () => {
  try {
    const call = await cdp(), uri = vscode.Uri.file(process.env.PROBE_FILE);
    const shot = async name => { const { data } = await call('Page.captureScreenshot'); fs.writeFileSync(path.join(process.env.PROBE_SHOTS, name + '.png'), Buffer.from(data, 'base64')); };
    const tabs = () => vscode.window.tabGroups.all.flatMap(g => g.tabs).map(t => t.label);
    // 結果の列の下の方を押して、画面にキーを向ける
    const focus = async () => { const { cssVisualViewport: v } = await call('Page.getLayoutMetrics'); for (const type of ['mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, x: v.clientWidth * 0.58, y: v.clientHeight * 0.7, button: 'left', clickCount: 1 }); await sleep(300); };
    const press = async (key, code, keyCode, modifiers, mod) => {
      await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: mod[0], code: mod[0] + 'Left', windowsVirtualKeyCode: mod[1], modifiers });
      for (const type of ['rawKeyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: keyCode, modifiers });
      await call('Input.dispatchKeyEvent', { type: 'keyUp', key: mod[0], code: mod[0] + 'Left', windowsVirtualKeyCode: mod[1], modifiers: 0 });
      await sleep(400);
    };
    const alt = n => press(n, 'Digit' + n, 48 + Number(n), 1, ['Alt', 18]);
    const open = async () => { await vscode.commands.executeCommand('mergebelay.open', uri); await sleep(3000); };
    const step = name => { out.steps.push({ name, tabs: tabs() }); put(); };

    await vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar');
    await open(); step('開く'); await shot('1-light');
    // 1つ目を選んで、すぐにタブを閉じる
    await focus(); await alt('2'); await vscode.commands.executeCommand('workbench.action.closeActiveEditor'); await sleep(1000); step('閉じる');
    await open(); step('開き直す'); await shot('2-resumed');
    await vscode.workspace.getConfiguration('workbench').update('colorTheme', 'Default Dark Modern', vscode.ConfigurationTarget.Global); await sleep(2000); await shot('3-dark');
    await focus(); await press('F7', 'F7', 118, 0, ['Shift', 16]).catch(() => {}); await alt('2'); await shot('4-solved');
    // 確認が残っていれば、1回目は知らせるだけなので、2回押す
    for (let i = 0; i < 2 && tabs().length; i++) { await press('s', 'KeyS', 83, 2, ['Control', 17]); await sleep(1500); }
    step('保存'); out.done = true;
  } catch (e) { out.error = String(e.stack ?? e); }
  put();
};
