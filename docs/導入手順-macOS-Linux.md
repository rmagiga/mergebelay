# MergeBelay の導入手順(macOS と Linux)

`git mergetool` から使うマージツール。インストーラーはなく、置くだけで使える。競合の解き方と画面の説明は [使い方](使い方.md) にある。

macOS 版は**試験版**。ビルドは自動で行っているが、実機での日本語入力とトラックパッドの操作は確かめていない。

## 必要なもの

- macOS: macOS 14 以降。Intel と Apple シリコンのどちらでも動く。`git` がなければ `xcode-select --install` で入れる
- Linux: 64 ビット(x64)の Ubuntu 24.04 か、それより新しい環境。画面の表示に WebKitGTK 4.1 を使う

Linux で WebKitGTK がないときは、ディストリビューションのパッケージを入れる。

```sh
sudo apt install libwebkit2gtk-4.1-0
```

Fedora では `webkit2gtk4.1`、Arch Linux では `webkit2gtk-4.1` という名前になる。

## 1. 置く

受け取ったファイルが途中で変わっていないかは、`shasum -a 256 <ファイル>`(Linux では `sha256sum <ファイル>`)で確かめられる。表示された値を、配った人から別の方法で聞いた値と比べる。

### macOS

`mergebelay-<版>-macos-universal.zip` を展開し、`MergeBelay.app` を「アプリケーション」フォルダに移す。移さずに開くと、git に登録できない。

このアプリには開発者の署名がないので、初めて開くときにブロックされる。一度開こうとした後で、「システム設定」の「プライバシーとセキュリティ」を開き、「このまま開く」を押す。

### Linux

`mergebelay-<版>-linux-x64.tar.gz` を展開し、フォルダを好きな場所に置く。ここでは `~/.local/opt/mergebelay` とする。

```sh
mkdir -p ~/.local/opt/mergebelay
tar -xzf mergebelay-*-linux-x64.tar.gz -C ~/.local/opt/mergebelay --strip-components=1
~/.local/opt/mergebelay/mergebelay
```

## 2. git に登録する

アプリをそのまま開き、右上の「git に登録する…」から「登録する」を押す。マージ(`git mergetool`)と差分(`git difftool`)の両方を登録する。アプリを移したときは、もう一度押す。

手で書くときは、`git config --global --edit` で開き、末尾に次を足す。Linux では、`/Applications/MergeBelay.app/Contents/MacOS/mergebelay` の2か所を、置いた場所(例: `/home/<名前>/.local/opt/mergebelay/mergebelay`)に直す。

```ini
[merge]
	tool = mergebelay
[mergetool "mergebelay"]
	cmd = \"/Applications/MergeBelay.app/Contents/MacOS/mergebelay\" --base=\"$BASE\" --local=\"$LOCAL\" --remote=\"$REMOTE\" --merged=\"$MERGED\"
	trustExitCode = true
	hideResolved = false
[mergetool]
	keepBackup = false
	prompt = false
[diff]
	tool = mergebelay
[difftool "mergebelay"]
	cmd = \"/Applications/MergeBelay.app/Contents/MacOS/mergebelay\" --diff --local=\"$LOCAL\" --remote=\"$REMOTE\" --name=\"$MERGED\"
[difftool]
	prompt = false
```

## 3. 使う

競合したら `git mergetool`、差分を見るときは `git difftool` を実行する。すべて解いて「保存して終了」を押すと、git がそのファイルを解決済みにする。途中で閉じたときは、ファイルは変わらず、次に開くと続きから始まる。

キーは Windows と同じで、macOS では Ctrl を ⌘、Alt を ⌥ に読み替える。やり直すは ⇧⌘Z。macOS で F7 などが効かないときは、fn を一緒に押す。画面の言語は、OS の表示言語が日本語なら日本語、ほかは英語になる。

## 困ったとき

| 症状 | すること |
| --- | --- |
| Linux で `libwebkit2gtk-4.1.so.0` がないと出る | 「必要なもの」のパッケージを入れる |
| Linux でウィンドウが真っ白になる | 画面の描画方式との相性が原因のことがある。`WEBKIT_DISABLE_DMABUF_RENDERER=1` を付けて開く |
| 「画面に接続できません」と出る | デスクトップの端末から開く。SSH では `ssh -X` を使う |
| macOS で「先に MergeBelay.app を…」と出る | 「アプリケーション」フォルダへ移し、そこから開き直す |
| ファイルが開かず、理由だけが出る | 対応している文字コードは UTF-8、UTF-16(BOM 付き)、Shift_JIS、EUC-JP |

## 消す

先に、開始画面の「登録を解除する」を押す。その後で、アプリと、次のフォルダを消す(解きかけの内容と画面の設定)。

- macOS: `~/Library/Application Support/local.mergebelay`
- Linux: `~/.local/share/local.mergebelay`

## ライセンス

MergeBelay は MIT ライセンスで、本文は `LICENSE.txt` にある。使っているライブラリのライセンスは `LICENSES.txt` と `LICENSES-rust.html` にある。
