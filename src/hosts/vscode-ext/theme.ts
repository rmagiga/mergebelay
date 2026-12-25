// 画面の配色を、OS ではなく VS Code の明暗に合わせる

const DARK = /@media \(prefers-color-scheme: dark\) \{ :root \{([^}]*?) *\} \}/;

export function themed(css: string): string {
  if (!DARK.test(css)) throw Error('dark colors not found');
  return css.replace(DARK, (_, vars: string) => `body.vscode-dark, body.vscode-high-contrast:not(.vscode-high-contrast-light) {${vars} color-scheme: dark; }`)
    // VS Code が画面に足す余白を消す
    + '\nbody { padding: 0; }\nbody.vscode-light, body.vscode-high-contrast-light { color-scheme: light; }\n';
}
