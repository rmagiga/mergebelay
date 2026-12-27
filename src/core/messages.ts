// 画面に出す文言は、ここ(日本語)と messages-en.ts(英語)だけに書く。2つは同じ形にする。
// 数や名前が入る文は、語順を言語ごとに変えられるよう、文の単位で関数にする
import { en } from './messages-en.ts';

/** 手直しした内容で解決にする操作。ボタンと、案内の中で同じ名前にする */
const acceptEdited = 'この内容で解決';
const save = '保存して終了';
const pressAgain = `もう一度「${save}」を押すと`;
const conflict = (n: number) => `競合 ${n}`;
const changed = (side: string) => `${side} の変更`;

const ja = {
  lang: 'ja',
  /** 文の中で、並べる言葉の区切りと、見出しの後の空き */
  sep: '・', gap: '　',
  /** 検索欄。左は、編集部品のライブラリが出す英語 */
  search: {
    Find: '検索', Replace: '置き換え後の文字列', next: '次へ', previous: '前へ', all: 'すべて選ぶ', 'match case': '大文字と小文字を区別', regexp: '正規表現', 'by word': '単語単位',
    replace: '置き換え', 'replace all': 'すべて置き換え', close: '閉じる', 'Go to line': '移動先の行', go: '移動',
    'current match': '現在の一致箇所', 'on line': '行', 'replaced match on line $': '$ 行目を置き換えました', 'replaced $ matches': '$ 件を置き換えました',
  } as Record<string, string>,
  /** 日時の書き方 */
  locale: 'ja-JP',

  /** 画面の枠に、開いたときに入れる言葉 */
  regDone: '登録しています。', regNone: '登録していません。', regElsewhere: '別の場所にあるアプリが登録されています。「登録する」を押すと、このアプリに置き換わります。',
  regOther: (v: string) => `今は ${v} が指定されています。登録すると置き換わり、解除すると戻ります。`,
  page: {
    title: 'マージ', prev: '前の競合', next: '次の競合', prevOpen: '前へ', nextOpen: '次の未解決', undo: '元に戻す', redo: 'やり直す', cancel: '中断', save, close: '閉じる',
    checkTitle: '消えたかもしれない変更、自動で取り込んだ所、判断の履歴', cancelTitle: '途中の内容を残して閉じる。出力先は変えない',
    result: '結果', resultNote: '直接書き直せます', grip: '確認と履歴の幅', regTitle: 'git に登録する', regNote: '登録すると、git mergetool と git difftool でこのアプリが開きます。「登録する」を押すまで、何も書き換えません。git の全体設定には、次の内容を書き込みます。', regAdd: '登録する', regRemove: '登録を解除する', other: '別のファイル', goMerge: 'マージを始める', tabCompare: 'ファイルを比べる', tabPaste: '貼り付けて比べる', tabMerge: '3つをマージする', before: '変更前', after: '変更後', mine: '左', theirs: '右', origin: '分岐前(省略可)', saveTo: '結果の出力先', pasteGo: '比べる', pasted: '貼り付けた内容', stopTitle: 'このファイルは開けません', stopNote: 'ファイルは変更していません。',
  },

  // 左右の名前と役割
  left: '左', right: '右', currentBranch: '今のブランチ',
  git: {
    onto: '移動先(先に積み直したコミットを含む)', myCommit: '自分のコミット', replay: (subject: string) => subject ? `積み直すコミット「${subject}」` : '積み直すコミット', rebaseNote: 'rebase では、右が自分の変更です',
    patch: 'パッチ', apply: (subject: string) => `適用する「${subject}」`, pick: (subject: string) => subject ? `取り込むコミット「${subject}」` : '取り込むコミット',
    reverted: (subject: string) => `取り消した後の内容${subject ? `「${subject}」` : ''}`, merging: '取り込むブランチ', stashed: '退避していた変更', operation: (from: string, to: string, op: string) => `${from} を ${to} へ(${op})`,
  },

  // 競合とその状態
  conflict, auto: '自動で取り込んだ所', sameChange: '左右で同じ変更', changed,
  position: (at: number, all: number) => `競合 ${at} / ${all}`, open: '! 未解決', edited: '手直しあり',
  noConflicts: '競合はありません', allSolved: '✓ すべて解決しました', remaining: (all: number, rest: number) => `競合 ${all} 件・残り ${rest} 件`,
  saveBlocked: '残りの競合を解くと保存できます', spot: { lost: '消えたかもしれない変更(押すと確認の一覧を開く)', marker: '競合の印が残っている(押すと確認の一覧を開く)' }, pip: (n: number, solved: boolean, easy = false) => `競合 ${n}(${solved ? '解決済み' : easy ? '未解決・簡単' : '未解決'})`,

  // 選び方
  take: (side: string) => `${side} を採用`, both: (first: string) => `両方(${first} が先)`, base: '分岐前', baseAction: '分岐前に戻す', emptied: '空にした', editedContent: '手直しした内容',
  acceptEdited, empty: '空にする', append: (side: string) => `今の結果の後ろに ${side} を足す`, takeRest: (n: number, side: string) => `残り ${n} 件をすべて ${side} にする`,
  unsolve: '未解決に戻す', untake: '取り込んだ内容に戻す',

  // 列の間の操作欄
  gutter: {
    takeRight: '採用 →', takeLeft: '← 採用', taken: '✓ 採用', takenBoth: '✓ 両方', accept: 'この内容\nで解決', next: '次の\n未解決 ↓', more: 'ほか ▾',
    takeTitle: (side: string, key: string) => `${side} を採用(${key})`, takeLabel: (where: string, side: string) => `${where}: ${side} を採用`,
    acceptTitle: (key: string) => `手直しした内容で解決する(${key})`, nextTitle: (key: string) => `次の未解決の競合へ(${key})`, moreTitle: 'ほかの選び方(右クリックでも開く)', moreLabel: (where: string) => `${where}: ほかの選び方`, bothLabel: (where: string) => `${where}: 両方を採用中。ほかの選び方`,
  },

  // 帯
  hint: {
    typed: `手直し中のため、まだ未解決です。よければ横の「${acceptEdited}」を押してください。`,
    open: '横の「採用」で選ぶか、中央の結果を直接書き直してください。',
    openStacked: '横の「採用」で選ぶか、下の結果を直接書き直してください。',
    done: '横の「採用」か、右クリックで選び直せます。',
  },
  moved: {
    out: (name: string, base: string, to: string) => `分岐前の ${base} 行目は、${name} の ${to} 行目へ移っています。移った先も確かめてください。`,
    in: (name: string, base: string, to: string) => `${name} の ${to} 行目は、分岐前の ${base} 行目から移っています。`,
  },
  compose: { show: '行を選んで組み立てる', hide: '組み立てを閉じる', put: '結果に入れる', result: '結果に入る内容', none: '使う行に印を付けてください。', first: (name: string) => `${name} の行を先にする` },
  showBase: '分岐前を見る', hideBase: '分岐前を閉じる', baseTitle: '分岐前の内容', baseEmpty: '分岐前は空でした',
  memo: {
    show: 'メモ', has: 'メモあり', hide: 'メモを閉じる', label: 'この競合のメモ(解決レポートにも入る。「保存して終了」で消える)', hint: '迷った理由や、確認したいこと', title: (n: number) => `メモ ${n} 件`,
  },
  reason: {
    show: '変更理由', hide: '変更理由を閉じる', loading: '調べています…', none: 'コミットはありません。', failed: 'コミットを調べられませんでした。',
    whole: '行を特定できないため、このファイルを変えたコミットを表示しています。', by: (author: string, date: string, id: string) => `${author}・${date}・${id}`,
  },
  view: { show: '表示', title: 'コードの文字の大きさ、タブ幅、下の拡大欄、キー割り当てを変える', font: '文字の大きさ', tab: 'タブ幅' },
  keys: {
    open: 'キー割り当て…', title: 'キー割り当て', press: 'キーを押してください(Esc でやめる)', reset: '標準に戻す', close: '閉じる',
    unusable: (key: string, ctrl: string, alt: string) => `${key} は割り当てられません。F キーか、${ctrl}・${alt} と文字の組み合わせを使ってください。`,
    taken: (key: string, what: string) => `${key} は「${what}」に割り当て済みです。`,
    action: { next: '次の競合', prev: '前の競合', stepNext: '次の変更', stepPrev: '前の変更', easy: '次の簡単な競合', review: '確認と履歴を開閉', save: '保存して終了', local: '左を採用', remote: '右を採用', localRemote: '両方(左が先)', remoteLocal: '両方(右が先)', base: '分岐前に戻す', edited: 'この内容で解決', empty: '空にする', none: '未解決に戻す' },
  },
  easy: {
    count: (n: number) => `簡単な競合 ${n} 件`, title: '空白だけの違いか、左右とも行を足しただけの競合へ移る。自動では解かない',
    added: '左右とも行を足しただけです。', addedOpen: '左右とも行を足しただけです。両方残すなら、横の「ほか ▾」で順番を選びます。',
  },
  space: {
    ignore: '空白を無視', title: '字下げや空白だけの違いに、行の中の印を付けない。内容は変わらない',
    side: (side: string) => `${side} は空白だけの変更です。`, between: '左右の違いは空白だけです。',
  },
  files: {
    count: (n: number) => `未解決のファイル ${n}`, now: '今', next: '次', note: '保存すると、git mergetool が次のファイルを開きます。', last: 'このファイルが最後です。',
  },
  compare: {
    moved: (left: string, right: string) => `移動: 左の ${left} 行目は、右の ${right} 行目にあります。`, sync: '行を対応させる', syncTitle: '左と右で、対応する行をそれぞれ押してから使う。その2行が並ぶように比べ直す', synced: (l: number, r: number) => `左の ${l} 行目と右の ${r} 行目を対応させました。`, unsync: (n: number) => `対応を解除(${n})`, none: '違いは、除外した行だけです', skipped: (n: number) => `(除外 ${n})`, skip: '除外する行', skipTitle: '正規表現に合う行だけの違いは、灰色にして数えない。ファイルは変更しない', skipExample: '正規表現(例: ^Date:)', broken: '除外する行の正規表現に誤りがあります。除外していません。', title: '比較', before: '変更前', after: '変更後', prev: '前の違い', next: '次の違い', position: (at: number, all: number) => `違い ${at} / ${all}`, editable: '右側(変更後)のファイルは直せます。左側は変わりません。', cannot: { pasted: '見るだけの画面です。貼り付けた内容は保存しません。', temp: '見るだけの画面です。右側は一時ファイルなので、直しても残りません。', readonly: '見るだけの画面です。右側のファイルは読み取り専用です。' }, revert: '左の内容に戻す', revertTitle: '今の違いの右側を、左の内容にする', save: '保存', unsaved: ' ・ 未保存', unsavedAsk: '保存していません。もう一度押すと、変更を捨てます。', changedOutside: '開いた後にファイルが変わりました。もう一度「保存」を押すと上書きします。', saved: '保存しました。', saveFailed: (why: string) => `保存できません: ${why}`,
  },
  zoom: { show: '下の拡大欄', none: '競合か自動で取り込んだ所を選ぶと、ここに大きく表示します。', empty: '行はありません' },
  start: {
    pick: '選ぶか、ここにドロップ', save: '選ぶ', many: 'ファイルが多すぎます。枠の数までにしてください。', folder: 'フォルダは開けません。ファイルをドロップしてください。',
    note: { compare: '2つそろうと、すぐに比べます。比べるだけでは、ファイルは変わりません。', paste: '貼り付けた内容は保存しません。', merge: '出力先に書き込むのは、解き終えて保存したときだけです。' },
    gitDone: '✓ git に登録済み。競合したら git mergetool で開きます。', gitNone: '競合したときに git から開くには、登録が必要です。', gitElsewhere: 'git には、別の場所にあるアプリが登録されています。', gitAdd: 'git に登録する…', gitShow: '登録の内容…',
  },
  layout: { stack: '上下に並べる', title: '左右を上、結果を下に並べる' },
  onlyAuto: (key: string) => `競合はありません。自動で取り込んだ所は ${key} で順に見られます。`, identical: '左右に違いはありません。',

  // 確認と履歴
  check: (warnings: number, unseen: number) => '確認と履歴' + (warnings ? `(警告 ${warnings})` : unseen ? `(未確認 ${unseen})` : ''),
  review: {
    lostTitle: (n: number) => `消えたかもしれない変更 ${n} 件`, lostNone: '見つかっていません。空行や括弧だけの変更は調べられません。', markerTitle: (n: number) => `競合の印 ${n} 件`,
    added: (side: string) => `${side} で足した行が見当たりません`, removed: (side: string) => `${side} で消した行が残っています`, more: (n: number) => `ほか ${n} 行`,
    confirmSide: (side: string, n: number) => `${side} の ${n} 件を確認済みにする`, confirmAll: 'すべて確認済みにする', confirm: '確認済みにする',
    autoTitle: (all: number, unseen: number) => `自動で取り込んだ所 ${all} 件(未確認 ${unseen})`, autoNone: 'ありません。',
    added_: (n: number) => `${n} 行を追加`, removed_: (n: number) => `${n} 行を削除`, replaced: (from: number, to: number) => `${from} 行 → ${to} 行`, changedTo: (choice: string) => `「${choice}」に変更`,
    prevChange: '前の変更', nextChange: '次の変更', stepTitle: '競合も含めて、すべての変更を順に見る', line: (n: number) => `${n} 行目`,
    care: (why: string) => `先に確認: ${why}`, fewer: '行が減る', near: '競合の近く',
    historyTitle: '判断の履歴', historyNone: 'まだありません。', now: '今の状態', back: 'これに戻す', backTitle: 'この箇所だけを戻す。ほかの箇所は変わらない',
    editing: '手直し中(未解決)', andMore: (n: number) => `(ほか ${n} 行)`, blank: '(空)',
  },

  report: {
    copy: 'レポートをコピー', title: '競合の解決レポート', tip: 'どの競合をどう解いたかを、レビューする人に渡せる文章にしてコピーする', copied: 'コピーしました', failed: 'コピーできません',
    memo: (text: string) => `メモ: ${text}`, work: (what: string) => `作業: ${what}`, file: (name: string) => `ファイル: ${name}`, autos: (n: number) => `自動で取り込んだ所 ${n} 件`,
    commit: (subject: string, by: string) => `${subject}(${by})`, and: '、', warnings: (n: number) => `確認が残っている所 ${n} 件`,
  },

  handoff: {
    copy: '引き継ぎをコピー', title: '競合の引き継ぎ', tip: '未解決の競合を、分岐前と左右の内容、変更理由、メモを付けた文章にしてコピーする',
    open: (n: number) => `未解決の競合 ${n} 件`, at: (n: number) => `結果の ${n} 行目`, edited: '手直し中の内容',
    lines: (name: string, from: number, to: number) => from === to ? `${name}(${from} 行目)` : `${name}(${from}〜${to} 行目)`,
  },

  // VS Code の拡張側が出す言葉
  vscode: {
    title: (file: string) => `${file} - マージ`,
    noFile: '競合のあるファイルを開いてから実行してください。',
    notConflict: 'このファイルに、git の未解決の競合はありません。',
    oneSide: '片方でファイルが削除された競合は、この画面では解けません。git で残すか消すかを決めてください。',
    unsaved: 'このファイルに、エディターで保存していない変更があります。保存するか変更を元に戻してから、もう一度実行してください。',
    cannotOpen: (why: string) => '開けません: ' + why,
  },

  // 知らせ
  notice: {
    review: (n: number) => `未確認の警告が ${n} 件あります。${pressAgain}、このまま保存します`,
    saveFailed: (why: string) => '保存できません: ' + why,
    outputChanged: `開いた後に、出力先のファイルが別の場所で変更されました。${pressAgain}、上書きします`,
    draftFailed: (why: string) => '途中保存ができません。閉じると、解きかけの内容は消えます: ' + why,
    draftUnreadable: (why: string) => '途中保存を利用できません: ' + why,
  },
  draft: {
    resumed: (when: string) => `${when} の続きから再開しました。`,
    stale: (when: string) => `${when} の途中保存がありますが、マージするファイルの内容が変わったため、使っていません。`,
    broken: '前回の途中保存は壊れていて読めないため、使っていません。',
    restart: '最初に戻す', discard: '途中保存を消す',
  },

  // ファイル
  file: { noBase: '分岐前なし', bom: '(BOM 付き)', mixed: '改行が混在' },
  unreadable: {
    broken: (encoding: string) => `${encoding} の BOM がありますが、内容が壊れています`, binary: 'テキストファイルではありません(バイナリ)',
    iso2022: 'ISO-2022-JP のファイルには対応していません', unknown: '文字コードを判別できません',
  },
  unencodable: (line: number, char: string, encoding: string) => `${line} 行目の「${char}」は ${encoding} で保存できません`,
};

export type Messages = typeof ja;
/** 今の言葉。画面を作る前に speak で選ぶ。選ぶ前は日本語 */
export let t: Messages = ja;
/** lang は OS の言語。日本語でなければ英語にする */
export function speak(lang: string) { t = lang.startsWith('ja') ? ja : en; }
