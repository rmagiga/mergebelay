# MergeBelay

「マージビレイ」と読む。競合を「確かめて戻れる」マージ専用ツール。設計と用語は `docs` フォルダにある。[English](README.en.md)

## ダウンロード

[最新のリリース](https://github.com/rmagiga/mergebelay/releases/latest) から、使う方を選ぶ。

| ファイル | 内容 | 入れ方 |
| --- | --- | --- |
| `mergebelay-<版>-windows-x64.zip` | Windows 用のアプリ | 展開して好きなフォルダに置く。[導入手順](docs/導入手順.md) |
| `mergebelay-<版>.vsix` | VS Code の拡張機能 | [VS Code で使う](#vs-code-で使う) |

macOS と Linux 用の配布物はまだない。アプリには署名がないため、初めて開くときに Windows が警告を出すことがある。

## git から使う

配布物を使うときは、[導入手順](docs/導入手順.md) のとおりに設定する。開発中のアプリを使うときは、製品用のアプリを作り、利用者の `.gitconfig` に次を書く。パスは `/` で区切る。

```ini
[merge]
	tool = mergebelay
[mergetool "mergebelay"]
	cmd = \"D:/work/merge/src-tauri/target/release/mergebelay.exe\" --base=\"$BASE\" --local=\"$LOCAL\" --remote=\"$REMOTE\" --merged=\"$MERGED\"
	trustExitCode = true
	hideResolved = false
[mergetool]
	keepBackup = false
	prompt = false
```

差分は `git difftool` からも見られる。左右2列で、右(変更後)が作業中のファイルなら、左の内容に戻すか直接直して保存できる。保存しない限り、ファイルは変わらない。

```ini
[diff]
	tool = mergebelay
[difftool "mergebelay"]
	cmd = \"D:/work/merge/src-tauri/target/release/mergebelay.exe\" --diff --local=\"$LOCAL\" --remote=\"$REMOTE\" --name=\"$MERGED\"
[difftool]
	prompt = false
```

競合したら `git mergetool` を実行する。1つの競合だけ別の道具で解くときは `git mergetool --tool=<名前>` を使う。

キーは、「表示」の中の「キー割り当て…」で変えられる(元に戻す、やり直す、編集のキーは変えられない)。標準は次のとおり。

| 操作 | キー |
| --- | --- |
| 次の競合、前の競合 | F7、Shift+F7 |
| 次の変更、前の変更(自動で取り込んだ所も含む) | F8、Shift+F8 |
| 次の簡単な競合 | F6 |
| 左を採用、右を採用 | Alt+1、Alt+2 |
| 両方(左が先)、両方(右が先) | Alt+3、Alt+4 |
| 分岐前に戻す、この内容で解決、空にする | Alt+5、Alt+6、Alt+7 |
| 未解決に戻す | Alt+0 |
| 確認の一覧を開く、閉じる | F9 |
| 保存して終了 | Ctrl+S |
| 文字列を探す(割り当ては変えられない) | Ctrl+F |

空白だけの違いがある競合と、左右が同じ場所に行を足しただけの競合は「簡単な競合」として、上の帯に件数を出す。押すか F6 で順に移り、先に片付けられる。自動では解かない。

アプリをそのまま開くと開始画面が出て、ファイルの比較、貼り付けた文章の比較、3つのファイルのマージを始められる。ファイルは、枠を押して選ぶか、枠に落とす。右上の「git に登録する…」で、`git mergetool` と `git difftool` への登録と解除ができる。

git に KDiff3 か Meld を設定しているなら、`mergetool.kdiff3.path`(または `mergetool.meld.path`)をこのアプリにするだけでも使える。詳しくは [導入手順](docs/導入手順.md)。

比べるだけの画面では、左右の行を押してから「行を対応させる」で、対応する行を手で合わせられる。別の場所へ移った行は、移動として示す。また、「除外する行」に正規表現を入れると、合う行だけの違いを灰色にして数えない。

画面の言葉は、OS の表示言語が日本語なら日本語、ほかは英語になる。起動時の知らせと `--help` も同じ。導入手順と README には英語版([docs/installation.md](docs/installation.md)、[README.en.md](README.en.md))がある。ほかの文書は日本語だけ。

Ctrl+F は、カーソルのある列の下端(Monaco は上端)に検索欄を開く。どの列も選んでいなければ結果の列(差分を見る画面では左の列)を探す。次の一致は Enter か F3、閉じるのは Esc。置き換えは結果の列だけでできる。

コードはファイル名に合わせて色分けする。対象は次のとおり。ほかのファイルには色を付けない。

- **Web:** JS・TS(JSX を含む)、HTML、CSS・SCSS・Less・Sass、Vue、Svelte、Astro、PHP
- **雛形:** ERB、EJS、JSP、ASP、Razor、Handlebars、Jinja・Twig・Liquid
- **アプリとシステム:** C・C++・C#・Java・Kotlin・Swift・Objective-C・Go・Rust・Zig・D・Nim・Dart・Scala・Groovy・VB・Pascal・Ada・COBOL・Fortran・ABAP・アセンブリ
- **スクリプト:** Python・Ruby・Perl・Lua・R・Julia・MATLAB・Tcl・AWK・CoffeeScript・GDScript・シェル・fish・PowerShell・バッチ
- **関数型:** Haskell・OCaml・F#・Elixir・Erlang・Clojure・Lisp・Nix
- **データと設定:** SQL、XML(SVG、XAML、`.csproj` などを含む)、JSON・YAML・TOML・INI、`.properties`、`.env`、GraphQL、Protocol Buffers、Thrift、Prisma
- **組み立てと環境:** Dockerfile、Makefile、CMake、Terraform、Bicep、nginx
- **図形と回路:** GLSL・HLSL・WGSL、Verilog・VHDL、Solidity
- **文書:** Markdown、LaTeX

混ざった言語(HTML の中のスクリプト、Markdown のコードの囲みなど)は、それぞれの言語で色分けする。

コードの文字の大きさとタブ幅は、上の帯の下にある「表示」で変えられ、次に開いたときも同じになる。

画面は左・結果・右の3列で、どの列にも全文を出し、同じ行を同じ高さにそろえる。競合のすぐ横、列と列の間にある「採用」を押すと、その側を結果に入れる。解くと、その場に「次の競合」が出る。ほかの選び方と、残りをまとめて選ぶ操作は、競合の上の右クリックか「…」で開く。今の競合の状態と次にすることは、コードの上の帯に出る。キーは、カーソルを置いた競合に効く。

明るい配色と暗い配色は、OS の設定に合わせて切り替わる。確認の一覧の幅は、境目を引いて変えられる。

左右には、ブランチ名と役割を表示する。rebase では右が自分の変更になる。git の状態から決められないときは、「左(LOCAL)」「右(REMOTE)」と表示する。

帯の「変更理由」を押すと、今の競合の行を左右がそれぞれ変えたコミットを、件名・作者・日付で5件まで示す。行を特定できないときは、ファイルを変えたコミットを示し、そう断る。stash を戻すときと `git am` では、右がコミットではないので出さない。

ほかにも未解決のファイルがあれば、左上に「未解決のファイル」と件数を出す。押すと、今のファイルと、保存した後に git mergetool が開く次のファイルが分かる。

帯の「上下に並べる」を押すと、左右を上、結果を下に並べる。上の左右は同じ行がそろって一緒に動き、下の結果は別に動く。画面の幅が 1100 ピクセル未満なら、はじめからこの並びになる。一度切り替えると、次に開いたときも同じになる。

帯の「空白を無視」を押すと、行の中の印で、字下げや空白だけの違いを示さない。行の色、ファイルの内容、保存する結果は変わらない。次に開いたときも同じ設定になる。競合の片方の変更が空白だけのとき、または左右の違いが空白だけのときは、押さなくても帯にそう出る。

「表示」の「下の拡大欄」を選ぶと、今の競合の左、結果、右を、3列の下に全幅で縦に並べる。長い行は折り返すので、横にスクロールせずに違いを読める。直すのは上の列で行う。次に開いたときも同じ設定になる。

右端の帯はファイル全体の縮図で、競合と自動で取り込んだ所の位置を示す。確認していない警告はひし形で出し、押すとそこへ移って確認の一覧を開く。

保存の前に、左右の変更が結果に残っているかと、競合の印(`<<<<<<<` など)が残っていないかを調べる。気になる所があれば一覧を開いて知らせる。もう一度保存を押せば、そのまま保存する。「採用」などでわざと捨てた側は調べない。空行、括弧、空白だけの変更は見つけられない。

一覧では、自動で取り込んだ所も1件ずつ確かめ、確認済みにできる。確認した後で中身が変わると、未確認に戻る。行が減る取り込みと、競合の近く(間が3行以内)の取り込みは、理由を書いて先に並べる。F8 で順に移る順番は、ファイルの順のまま。

### 途中保存

解きかけの内容は自動で保存され、閉じても強制終了しても、次に同じファイルを開くと続きから再開する。確認済みの印と判断の履歴も残る。F9 の一覧の「判断の履歴」から、1か所だけを前の状態に戻せる。「判断の履歴」の見出しの「レポートをコピー」で、どの競合をどう解いたかを Markdown の文章にしてコピーできる(左右の変更理由、解いた内容の20行まで、確認が残っている所を含む)。終えると画面が閉じるので、保存の前にコピーする。自分で決められない競合は、隣の「引き継ぎをコピー」で、分岐前と左右の内容、変更理由、メモを付けた文章にして、決められる人に渡せる。

左右の行を一部ずつ使うときは、「ほか ▾」の「行を選んで組み立てる」で、使う行に印を付けて結果に入れる。

帯の「メモ」で、競合ごとに迷った理由や確認したいことを書き残せる(1000文字まで)。書いた競合はボタンが「メモあり」になり、F9 の一覧にも並ぶ。途中保存に入り、レポートにも出る。「元に戻す」の対象ではない。「保存して終了」で消えるので、残すときは先にレポートをコピーする。

- 置き場所は `%LOCALAPPDATA%\local.mergebelay\drafts`。コードの中身を含むので、リポジトリの中には置かない。
- 「保存して終了」で消える。残ったものは、最後に書いてから14日を過ぎると、次にアプリを開いたときに消える。
- 元の3つのファイルのどれかが変わっていたら、使わずに知らせる。

## VS Code で使う

[最新のリリース](https://github.com/rmagiga/mergebelay/releases/latest) から `mergebelay-<版>.vsix` をダウンロードし、そのフォルダで次を実行する。版の部分は、ダウンロードしたファイルに合わせる。

```powershell
code --install-extension mergebelay-0.1.2.vsix
```

VS Code の拡張機能の画面で、右上の「…」から「VSIX からのインストール…」を選んでも入る。自分で作るときは、[開発](#開発) の `npm run build:vscode` を使う。

ソース管理の「変更の競合」にあるファイルを右クリックして「MergeBelay で競合を解決」を選ぶ。競合したファイルを開いているときは、コマンドパレットからも実行できる。「保存して終了」で、ファイルを書いて `git add` まで行う。途中でタブを閉じても、次に開くと続きから再開する。

単体アプリとの違いは次のとおり。

- マージだけを行う。比較は VS Code の差分表示を使う。
- 途中保存と画面の設定は、単体アプリと共有しない。
- 片方で削除された競合は開けない。
- 信頼していないフォルダーでは動かない。

## 開発

Node.js 24 以降と Rust が要る。Linux では、Tauri が使う WebKitGTK の開発用の部品も要る。

| すること | 命令 |
| --- | --- |
| 部品を入れる | `npm ci` |
| 型の検査とテスト(アプリは起動しない。約3秒) | `npm run check` |
| 描画だけを Edge で確かめる(窓は開かない。Windows だけ。約20秒) | `npm run test:screen` |
| 保存するたびにテスト | `npm run watch` |
| 動作テスト用のアプリを作る | `npm run test:build` |
| 実際のアプリで動作テスト(窓が開く。約30秒) | `npm run test:app` |
| 起動の速さを測る(ふだんは行わない) | `node tools/start-time.mjs` |
| 製品用の画面を作る | `npm run build` |
| Windows 用の配布物を `release` に作る | `npm run package` |
| 配布物を展開し、導入手順のとおりに通す | `npm run test:package` |
| VS Code の拡張機能(VSIX)を `release` に作る | `npm run build:vscode` |
| VSIX を実際の VS Code に入れて通す(窓が開く) | `npm run test:vscode` |

製品用のアプリは、`npm run build` の後に次の命令で作る。

```powershell
cargo build --release --locked --features custom-protocol --manifest-path src-tauri/Cargo.toml
```

ふだんは `npm run check` だけで確かめる。実際のアプリの動作テストは、起動・保存・画面の表示を変えたときと、まとまった変更の後に動かす。計算や選択の処理は画面から切り離し、アプリなしでテストできる形に保つ。画面と実際のアプリのテストは、ほかでは確かめられないことだけにする([設計](docs/設計.md)の「テストする境目」)。

GitHub に置くと、送るたびに `npm run check` が動く。Windows と macOS での製品用アプリの組み立ては、手動で動かしたときと、`v` で始まるタグを送ったときだけ確かめる(`.github/workflows`)。

## フォルダ

- `src/core`: マージの規則と計算。画面には触れない
- `src/app`: 開いてから終えるまでの進行と、外との取り決め。画面にもアプリの種類にも触れない
- `src/hosts`: アプリごとのつなぎ。Tauri と VS Code に触れてよいのはここだけ
- `vscode`: VS Code の拡張機能の定義
- `src/ui`: 画面。`editors` の中だけが編集部品のライブラリに触れる
- `src-tauri`: 起動、ファイルの読み書き、終了コード。計算のテストは `cargo test` で動かす
- `test`: テスト。`in-app.ts` はアプリの画面の中で動く
- `tools`: 配布物を作る道具と、測定用の道具
- `docs`: 導入手順、[設計](docs/設計.md)、[用語集](docs/用語集.md)

## ライセンス

[MIT ライセンス](LICENSE)。使っているライブラリのライセンスは、配布物の `LICENSES.txt` と `LICENSES-rust.html`(単体アプリだけ)に入れる。
