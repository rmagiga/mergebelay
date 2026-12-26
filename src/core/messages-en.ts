// 英語の文言。形は messages.ts の日本語と同じ
import type { Messages } from './messages.ts';

const acceptEdited = 'Accept this';
const save = 'Save & exit';
const pressAgain = `Press "${save}" again`;
const s = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const en: Messages = {
  lang: 'en',
  sep: ' · ', gap: '\u2003',
  // 検索欄は、編集部品のライブラリの英語をそのまま出す
  search: {},
  locale: 'en-US',

  regDone: 'Registered.', regNone: 'Not registered.', regElsewhere: 'An app in another location is registered. "Register" switches to this one.',
  regOther: (v: string) => `Currently ${v}. Registering replaces it, and unregistering restores it.`,
  page: {
    title: 'Merge', prev: 'Previous', next: 'Next conflict', prevOpen: 'Previous', nextOpen: 'Next open', undo: 'Undo', redo: 'Redo', cancel: 'Abort', save, close: 'Close',
    checkTitle: 'Possibly lost changes, auto-merged places, decision history', cancelTitle: 'Close and keep your progress. The output file is not changed',
    result: 'Result', resultNote: 'You can edit directly', grip: 'Width of review and history', regTitle: 'Register with git', regNote: 'After registering, git mergetool and git difftool open this app. Nothing changes until you press the button. These entries are written to your global git config.', regAdd: 'Register', regRemove: 'Unregister', other: 'Other files', goMerge: 'Start merge', tabCompare: 'Compare files', tabPaste: 'Compare pasted text', tabMerge: 'Merge three files', before: 'Before', after: 'After', mine: 'Yours', theirs: 'Theirs', origin: 'Base (optional)', saveTo: 'Save result to', pasteGo: 'Compare', pasted: 'Pasted text', stopTitle: 'Cannot open this file', stopNote: 'The file was not changed.',
  },

  left: 'left', right: 'right', currentBranch: 'current branch',
  git: {
    onto: 'rebase target (with commits already applied)', myCommit: 'your commit', replay: (subject: string) => subject ? `replaying "${subject}"` : 'commit being replayed', rebaseNote: 'In a rebase, the right side is your change',
    patch: 'patch', apply: (subject: string) => `applying "${subject}"`, pick: (subject: string) => subject ? `picking "${subject}"` : 'commit being picked',
    reverted: (subject: string) => `after reverting${subject ? ` "${subject}"` : ''}`, merging: 'incoming branch', stashed: 'stashed changes', operation: (from: string, to: string, op: string) => `${from} into ${to} (${op})`,
  },

  conflict: (n: number) => `Conflict ${n}`, auto: 'Auto-merged', sameChange: 'Same change on both sides', changed: (side: string) => `Changed in ${side}`,
  position: (at: number, all: number) => `Conflict ${at} / ${all}`, open: '! Open', edited: 'edited',
  noConflicts: 'No conflicts', allSolved: '✓ All resolved', remaining: (all: number, rest: number) => `${s(all, 'conflict')}, ${rest} left`,
  saveBlocked: 'Resolve the remaining conflicts to save', spot: { lost: 'Possibly lost change (click to open the list)', marker: 'Conflict marker left (click to open the list)' }, pip: (n: number, solved: boolean, easy = false) => `Conflict ${n} (${solved ? 'resolved' : easy ? 'open, easy' : 'open'})`,

  take: (side: string) => `Take ${side}`, both: (first: string) => `Both (${first} first)`, base: 'Base', baseAction: 'Revert to base', emptied: 'Emptied', editedContent: 'Your edit',
  acceptEdited, empty: 'Empty it', append: (side: string) => `Append ${side} to the current result`, takeRest: (n: number, side: string) => `Take ${side} for all ${n} remaining`,
  unsolve: 'Mark as open', untake: 'Restore the merged content',

  gutter: {
    takeRight: 'Take →', takeLeft: '← Take', taken: '✓ Taken', takenBoth: '✓ Both', accept: 'Accept\nthis', next: 'Next\nopen ↓', more: 'More ▾',
    takeTitle: (side: string, key: string) => `Take ${side} (${key})`, takeLabel: (where: string, side: string) => `${where}: take ${side}`,
    acceptTitle: (key: string) => `Resolve with your edit (${key})`, nextTitle: (key: string) => `Go to the next open conflict (${key})`, moreTitle: 'More choices (or right-click)', moreLabel: (where: string) => `${where}: more choices`, bothLabel: (where: string) => `${where}: both taken. More choices`,
  },

  hint: {
    typed: `Edited, but still open. Press "${acceptEdited}" beside it if it is right.`,
    open: 'Take a side, or edit the result in the middle.',
    openStacked: 'Take a side, or edit the result below.',
    done: 'Use "Take" or right-click to choose again.',
  },
  moved: {
    out: (name: string, base: string, to: string) => `${name} moved base lines ${base} to lines ${to}. Check the new place too.`,
    in: (name: string, base: string, to: string) => `${name} moved base lines ${base} here, to lines ${to}.`,
  },
  compose: { show: 'Build from lines', hide: 'Close lines', put: 'Put in result', result: 'What goes into the result', none: 'Tick the lines to use.', first: (name: string) => `Put ${name} first` },
  showBase: 'Show base', hideBase: 'Hide base', baseTitle: 'Base content', baseEmpty: 'The base was empty',
  memo: {
    show: 'Note', has: 'Has note', hide: 'Hide note', label: 'Note for this conflict (included in the report; deleted on save and exit)', hint: 'Why you hesitated, or what to check', title: (n: number) => `Notes: ${n}`,
  },
  reason: {
    show: 'Why changed', hide: 'Hide reasons', loading: 'Looking up…', none: 'No commits.', failed: 'Could not look up commits.',
    whole: 'The lines could not be identified, so these commits changed this file.', by: (author: string, date: string, id: string) => `${author}, ${date}, ${id}`,
  },
  view: { show: 'View', title: 'Change code font size, tab width, the enlarged view and key bindings', font: 'Font size', tab: 'Tab width' },
  keys: {
    open: 'Key bindings…', title: 'Key bindings', press: 'Press a key (Esc to cancel)', reset: 'Reset to defaults', close: 'Close',
    unusable: (key: string, ctrl: string, alt: string) => `${key} cannot be assigned. Use a function key, or a character with ${ctrl} or ${alt}.`,
    taken: (key: string, what: string) => `${key} is used by "${what}".`,
    action: { next: 'Next conflict', prev: 'Previous conflict', stepNext: 'Next change', stepPrev: 'Previous change', easy: 'Next easy conflict', review: 'Toggle review and history', save, local: 'Take left', remote: 'Take right', localRemote: 'Both (left first)', remoteLocal: 'Both (right first)', base: 'Revert to base', edited: acceptEdited, empty: 'Empty it', none: 'Mark as open' },
  },
  easy: {
    count: (n: number) => `Easy conflicts: ${n}`, title: 'Go to a conflict that differs only in whitespace, or where both sides only added lines. Nothing is resolved automatically',
    added: 'Both sides only added lines. ', addedOpen: 'Both sides only added lines. To keep both, choose the order under "More ▾".',
  },
  space: {
    ignore: 'Ignore spaces', title: 'Do not mark indentation or whitespace-only differences inside lines. The content is not changed',
    side: (side: string) => `Only whitespace changed in ${side}. `, between: 'The sides differ only in whitespace. ',
  },
  files: {
    count: (n: number) => `Unresolved files: ${n}`, now: 'now', next: 'next', note: 'When you save, git mergetool opens the next file.', last: 'This is the last file.',
  },
  compare: {
    moved: (left: string, right: string) => `Moved: left lines ${left} are now right lines ${right}.`, sync: 'Align lines', syncTitle: 'Click a line on each side first. The files are compared again with those two lines side by side', synced: (l: number, r: number) => `Aligned line ${l} on the left with line ${r} on the right.`, unsync: (n: number) => `Clear alignment (${n})`, none: 'Only excluded lines differ', skipped: (n: number) => ` (${n} excluded)`, skip: 'Exclude lines', skipTitle: 'Differences made only of lines matching the regular expression are greyed out and not counted. Files are not changed', skipExample: 'Regex, e.g. ^Date:', broken: 'The pattern is not a valid regular expression. Nothing is excluded.', title: 'Compare', before: 'Before', after: 'After', prev: 'Previous diff', next: 'Next diff', position: (at: number, all: number) => `Difference ${at} / ${all}`, editable: 'You can edit the right side (After). The left side does not change.', cannot: { pasted: 'View only. Pasted text is not saved.', temp: 'View only. The right side is a temporary file, so edits would be lost.', readonly: 'View only. The right file is read-only.' }, revert: 'Restore left', revertTitle: 'Replace the right side of this difference with the left', save: 'Save', unsaved: ' · unsaved', unsavedAsk: 'Not saved. Press again to discard your changes.', changedOutside: 'The file changed after it was opened. Press "Save" again to overwrite.', saved: 'Saved.', saveFailed: (why: string) => `Cannot save: ${why}`,
  },
  zoom: { show: 'Enlarged view below', none: 'Select a conflict or an auto-merged place to see it here.', empty: 'No lines' },
  start: {
    pick: 'Choose, or drop here', save: 'Choose', many: 'Too many files for the slots.', folder: 'Folders cannot be opened. Drop files.',
    note: { compare: 'Opens as soon as both are chosen. Comparing alone does not change any file.', paste: 'Pasted text is not saved.', merge: 'The result is written only when you finish and save.' },
    gitDone: '✓ Registered with git. Run git mergetool on a conflict.', gitNone: 'Register to open conflicts from git.', gitElsewhere: 'git points to an app in another location.', gitAdd: 'Register with git…', gitShow: 'Details…',
  },
  layout: { stack: 'Stack', title: 'Put the two sides on top and the result below' },
  onlyAuto: (key: string) => `No conflicts. Press ${key} to step through the auto-merged places.`, identical: 'The two sides are identical.',

  check: (warnings: number, unseen: number) => 'Review' + (warnings ? ` (${s(warnings, 'warning')})` : unseen ? ` (${unseen} unseen)` : ''),
  review: {
    lostTitle: (n: number) => `Possibly lost changes: ${n}`, lostNone: 'None found. Changes to blank lines or brackets only are not checked.', markerTitle: (n: number) => `Conflict markers: ${n}`,
    added: (side: string) => `Lines added in ${side} are missing`, removed: (side: string) => `Lines removed in ${side} are still there`, more: (n: number) => `${s(n, 'more line')}`,
    confirmSide: (side: string, n: number) => `Mark ${n} from ${side} as checked`, confirmAll: 'Mark all as checked', confirm: 'Mark as checked',
    autoTitle: (all: number, unseen: number) => `Auto-merged places: ${all} (${unseen} unseen)`, autoNone: 'None.',
    added_: (n: number) => `${s(n, 'line')} added`, removed_: (n: number) => `${s(n, 'line')} removed`, replaced: (from: number, to: number) => `${s(from, 'line')} → ${s(to, 'line')}`, changedTo: (choice: string) => `changed to ${choice}`,
    prevChange: 'Previous change', nextChange: 'Next change', stepTitle: 'Step through every change, conflicts included', line: (n: number) => `line ${n}`,
    care: (why: string) => `Check first: ${why}`, fewer: 'fewer lines', near: 'near a conflict',
    historyTitle: 'Decision history', historyNone: 'Nothing yet.', now: 'Current', back: 'Restore', backTitle: 'Restore only this place. Other places are not changed',
    editing: 'Editing (open)', andMore: (n: number) => `(${s(n, 'more line')})`, blank: '(empty)',
  },

  report: {
    copy: 'Copy report', title: 'Merge conflict report', tip: 'Copy a summary of how each conflict was resolved, to hand to a reviewer', copied: 'Copied', failed: 'Cannot copy',
    memo: (text: string) => `Note: ${text}`, work: (what: string) => `Operation: ${what}`, file: (name: string) => `File: ${name}`, autos: (n: number) => `Auto-merged places: ${n}`,
    commit: (subject: string, by: string) => `${subject} (${by})`, and: '; ', warnings: (n: number) => `Left to check: ${n}`,
  },

  handoff: {
    copy: 'Copy handoff', title: 'Conflicts to hand over', tip: 'Copy the unresolved conflicts with the base and both sides, the reasons and your notes',
    open: (n: number) => `Unresolved conflicts: ${n}`, at: (n: number) => `line ${n} of the result`, edited: 'Hand edits so far',
    lines: (name: string, from: number, to: number) => from === to ? `${name} (line ${from})` : `${name} (lines ${from}-${to})`,
  },

  notice: {
    review: (n: number) => `${s(n, 'item')} to check. ${pressAgain} to save anyway`,
    saveFailed: (why: string) => 'Cannot save: ' + why,
    outputChanged: `The output file was changed by something else after it was opened. ${pressAgain} to overwrite it`,
    draftFailed: (why: string) => 'Progress cannot be saved. If you close now, your work will be lost: ' + why,
    draftUnreadable: (why: string) => 'Cannot use saved progress: ' + why,
  },
  vscode: {
    title: (file: string) => `${file} - Merge`,
    noFile: 'Open a file with conflicts, then run this command.',
    notConflict: 'This file has no unresolved git conflict.',
    oneSide: 'A conflict where one side deleted the file cannot be resolved here. Use git to keep or remove the file.',
    unsaved: 'This file has unsaved changes in the editor. Save or revert them, then try again.',
    cannotOpen: (why: string) => 'Cannot open: ' + why,
  },
  draft: {
    resumed: (when: string) => `Resumed from ${when}.`,
    stale: (when: string) => `Saved progress from ${when} was not used because the input files changed.`,
    broken: 'Saved progress is damaged and was not used.',
    restart: 'Start over', discard: 'Delete saved progress',
  },

  file: { noBase: 'no base', bom: ' (with BOM)', mixed: 'mixed line endings' },
  unreadable: {
    broken: (encoding: string) => `It is marked as ${encoding}, but the content is damaged`, binary: 'Not a text file (binary)',
    iso2022: 'ISO-2022-JP files are not supported', unknown: 'The character encoding could not be detected',
  },
  unencodable: (line: number, char: string, encoding: string) => `"${char}" on line ${line} cannot be saved as ${encoding}`,
};
