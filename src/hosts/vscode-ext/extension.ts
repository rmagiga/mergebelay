// VS Code の拡張機能の入口。画面を開いて、画面の求めを service に渡す
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import * as vscode from 'vscode';
import { speak, t } from '../../core/messages.ts';
import { why } from '../../core/why.ts';
import { openConflict, sweep, type Service } from './service.ts';

/** 同じファイルを2つ開くと、途中保存を上書きし合うので、1つにする */
const panels = new Map<string, vscode.WebviewPanel | null>();

export function activate(context: vscode.ExtensionContext) {
  speak(vscode.env.language);
  const drafts = vscode.Uri.joinPath(context.globalStorageUri, 'drafts').fsPath;
  try { sweep(drafts, Date.now()); } catch (e) { console.error(e); }
  context.subscriptions.push(vscode.commands.registerCommand('mergebelay.open', (from?: { resourceUri?: vscode.Uri } & Partial<vscode.Uri>) => {
    // ソース管理の一覧からは resourceUri、タブやエクスプローラーからは Uri が渡る
    const uri = from?.resourceUri ?? (from?.fsPath ? from as vscode.Uri : vscode.window.activeTextEditor?.document.uri);
    if (!uri || uri.scheme !== 'file') return void vscode.window.showErrorMessage(t.vscode.noFile);
    return open(context, uri.fsPath, drafts);
  }));
}

const unsaved = (file: string) => vscode.workspace.textDocuments.some(d => d.isDirty && d.uri.toString() === vscode.Uri.file(file).toString());

async function open(context: vscode.ExtensionContext, file: string, drafts: string) {
  if (panels.has(file)) return panels.get(file)?.reveal();
  panels.set(file, null);
  try {
    if (unsaved(file)) throw Error(t.vscode.unsaved);
    show(context, file, await openConflict(file, { drafts }));
  } catch (e) { panels.delete(file); void vscode.window.showErrorMessage(t.vscode.cannotOpen(why(e))); }
}

function show(context: vscode.ExtensionContext, file: string, service: Service) {
  const dist = vscode.Uri.joinPath(context.extensionUri, 'dist');
  const panel = vscode.window.createWebviewPanel('mergebelay', t.vscode.title(basename(file)), vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [dist] });
  panels.set(file, panel);
  let closed = false;
  panel.onDidDispose(() => { closed = true; panels.delete(file); });
  const settings = () => context.globalState.get<Record<string, string>>('settings', {});
  const calls: Record<string, (...args: any[]) => unknown> = {
    open: service.open, gitState: service.gitState, unmerged: service.unmerged, commits: service.commits,
    findDraft: service.findDraft, writeDraft: service.writeDraft, clearDrafts: service.clearDrafts,
    save: (bytes: Uint8Array, overwrite: boolean) => { if (unsaved(file)) throw Error(t.vscode.unsaved); return service.save(bytes, overwrite); },
    async finish(how: 'resolved' | 'cancelled') { await service.finish(how); panel.dispose(); },
    settingsRead: settings,
    settingsWrite: (key: string, value: string) => context.globalState.update('settings', { ...settings(), [key]: value }),
  };
  const view = panel.webview;
  view.onDidReceiveMessage(async ({ id, name, args }) => {
    let answer: object;
    try {
      if (!Object.hasOwn(calls, name)) throw Error(name);
      answer = { reply: id, value: await calls[name]!(...args) };
    } catch (e) { answer = { reply: id, error: why(e) }; }
    if (!closed) void view.postMessage(answer);
  });
  const link = (name: string) => view.asWebviewUri(vscode.Uri.joinPath(dist, name)).toString(), nonce = randomBytes(16).toString('hex');
  view.html = readFileSync(vscode.Uri.joinPath(dist, 'index.html').fsPath, 'utf8')
    .replace('<html>', `<html data-lang="${vscode.env.language}">`)
    .replace('{{csp}}', `default-src 'none'; script-src 'nonce-${nonce}'; style-src ${view.cspSource} 'unsafe-inline'; font-src ${view.cspSource}`)
    .replace('{{css}}', link('webview.css')).replace('{{nonce}}', nonce).replace('{{js}}', link('webview.js'));
}
