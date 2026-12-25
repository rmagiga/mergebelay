// 拡張側が使う Node と VS Code の機能だけの型。部品(@types)を足さないために、使う分だけを書く
declare module 'node:child_process' {
  export function execFile(file: string, args: string[], options: object, done: (error: Error | null, stdout: string) => void): void;
  export function execFileSync(file: string, args: string[], options?: object): string;
}
declare module 'node:crypto' {
  export function createHash(algorithm: 'sha256'): { update(data: string): { digest(encoding: 'hex'): string } };
  export function randomBytes(size: number): { toString(encoding: 'hex'): string };
}
declare module 'node:fs' {
  export function readFileSync(path: string | URL): Uint8Array;
  export function readFileSync(path: string | URL, encoding: 'utf8'): string;
  export function readdirSync(path: string, options?: { recursive?: boolean }): string[];
  export function writeFileSync(path: string, data: string | Uint8Array): void;
  export function mkdirSync(path: string, options?: { recursive: boolean }): void;
  export function mkdtempSync(prefix: string): string;
  export function renameSync(from: string, to: string): void;
  export function unlinkSync(path: string): void;
  export function rmSync(path: string, options: { recursive: boolean; force: boolean }): void;
  export function statSync(path: string): { mtimeMs: number };
}
declare module 'node:os' {
  export function tmpdir(): string;
}
declare module 'node:path' {
  export function basename(path: string): string;
  export function dirname(path: string): string;
  export function resolve(...parts: string[]): string;
}
declare const process: { platform: string; env: Record<string, string | undefined> };

declare module 'vscode' {
  export interface Uri { fsPath: string; scheme: string; toString(): string }
  export const Uri: { file(path: string): Uri; joinPath(base: Uri, ...parts: string[]): Uri };
  export interface Disposable { dispose(): void }
  export interface Memento { get<T>(key: string, fallback: T): T; update(key: string, value: unknown): PromiseLike<void> }
  export interface ExtensionContext { extensionUri: Uri; globalStorageUri: Uri; globalState: Memento; subscriptions: Disposable[] }
  export interface Webview {
    html: string; readonly cspSource: string;
    asWebviewUri(uri: Uri): Uri;
    postMessage(message: unknown): PromiseLike<boolean>;
    onDidReceiveMessage(hear: (message: any) => void): Disposable;
  }
  export interface WebviewPanel { webview: Webview; reveal(): void; dispose(): void; onDidDispose(run: () => void): Disposable }
  export const window: {
    activeTextEditor: { document: { uri: Uri } } | undefined;
    createWebviewPanel(type: string, title: string, column: number, options: object): WebviewPanel;
    showErrorMessage(message: string): PromiseLike<unknown>;
  };
  export const ViewColumn: { Active: number };
  export const workspace: { textDocuments: { uri: Uri; isDirty: boolean }[] };
  export const commands: { registerCommand(id: string, run: (...args: any[]) => unknown): Disposable };
  export const env: { language: string };
}
