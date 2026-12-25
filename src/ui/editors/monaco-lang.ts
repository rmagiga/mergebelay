// Monaco は読み込まれた時点で言葉を読む。日本語でない OS では、読まれる前に外して英語に戻す
if (!navigator.language.startsWith('ja')) delete (globalThis as { _VSCODE_NLS_MESSAGES?: unknown })._VSCODE_NLS_MESSAGES;
