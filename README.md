# MergeBelay

競合を「確かめて戻れる」マージ専用ツール。`git mergetool` や VS Code から開いて使う。「マージビレイ」と読む。[English](README.en.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/merge-dark-ja.png">
  <img src="docs/images/merge-ja.png" alt="左・結果・右の3列で競合を解く画面">
</picture>

## できること

- **左・結果・右を全文で見比べる。** 同じ行を同じ高さにそろえ、競合のすぐ横の「採用」で選ぶ。結果は直接書き直せる。
- **消えた変更に気づく。** 保存の前に、左右の変更が結果から抜けていないか、競合の印が残っていないかを調べて知らせる。
- **いつでも戻れる。** 判断の履歴から1か所だけを前の状態に戻せる。途中で閉じても、続きから再開する。
- **理由が分かる。** 競合した行を左右がなぜ変えたかを、コミットの件名と作者で示す。
- **違いを見るだけでも使える。** `git difftool` や、選んだ2つのファイル、貼り付けた文章を左右に並べる。

### 保存の前に確かめる

![消えたかもしれない変更、自動で取り込んだ所、判断の履歴の一覧](docs/images/review-ja.png)

### 2つのファイルを比べる

![変更前と変更後を左右に並べた画面](docs/images/compare-ja.png)

## 始める

### Windows のアプリ

1. [最新のリリース](https://github.com/rmagiga/mergebelay/releases/latest) から `mergebelay-<版>-windows-x64.zip` をダウンロードし、好きなフォルダに展開する。
2. `mergebelay.exe` を開き、右上の「git に登録する…」から登録する。
3. 競合したら、リポジトリの中で `git mergetool` を実行する。

アプリには署名がないため、初めて開くときに Windows が警告を出すことがある。必要なものと、手で設定する方法は [導入手順](docs/導入手順.md) にある。

### macOS と Linux のアプリ

**配布は次の版から。** 今のリリース(0.1.2)には、macOS と Linux 用のファイルはまだない。

macOS 版は試験版で、実機での日本語入力とトラックパッドの操作は確かめていない。

1. 次の版が出たら、[最新のリリース](https://github.com/rmagiga/mergebelay/releases/latest) から、macOS は `mergebelay-<版>-macos-universal.zip`、Linux は `mergebelay-<版>-linux-x64.tar.gz` をダウンロードして展開する。
2. アプリを開き、右上の「git に登録する…」から登録する。
3. 競合したら、リポジトリの中で `git mergetool` を実行する。

必要なものと、macOS で初めて開くときの手順は [macOS と Linux の導入手順](docs/導入手順-macOS-Linux.md) にある。

### VS Code の拡張機能

1. [最新のリリース](https://github.com/rmagiga/mergebelay/releases/latest) から `mergebelay-<版>.vsix` をダウンロードする。
2. VS Code の拡張機能の画面で、右上の「…」から「VSIX からのインストール…」を選ぶ。
3. ソース管理の「変更の競合」にあるファイルを右クリックし、「MergeBelay で競合を解決」を選ぶ。

## 文書

| 読む人 | 文書 |
| --- | --- |
| 使う人 | 導入手順([Windows](docs/導入手順.md)、[macOS と Linux](docs/導入手順-macOS-Linux.md))、[使い方](docs/使い方.md) |
| 開発する人 | [開発の手引き](docs/開発.md)、[設計](docs/設計.md)、[用語集](docs/用語集.md)、[画面の設計](DESIGN.md) |

## ライセンス

[MIT ライセンス](LICENSE)。使っているライブラリのライセンスは、配布物の中の `LICENSES.txt` と `LICENSES-rust.html`(アプリだけ)にある。
