# MergeBelay installation guide (macOS and Linux)

A merge tool for `git mergetool`. There is no installer; just put it in place. See the [user guide](user-guide.md) for resolving conflicts and the screen.

The macOS version is a **preview**. It is built automatically, but input methods and trackpad gestures have not been checked on a real Mac.

## Requirements

- macOS: macOS 14 or later, on Intel or Apple silicon. If `git` is missing, install it with `xcode-select --install`
- Linux: 64-bit (x64) Ubuntu 24.04 or anything newer. WebKitGTK 4.1 draws the window

If WebKitGTK is missing on Linux, install it from your distribution.

```sh
sudo apt install libwebkit2gtk-4.1-0
```

It is called `webkit2gtk4.1` on Fedora and `webkit2gtk-4.1` on Arch Linux.

## 1. Put it in place

To check that the file was not changed on the way, run `shasum -a 256 <file>` (`sha256sum <file>` on Linux) and compare the value with one you got from the distributor by another route.

### macOS

Extract `mergebelay-<version>-macos-universal.zip` and move `MergeBelay.app` to the Applications folder. If you open it without moving it, it cannot be registered with git.

The app has no developer signature, so macOS blocks it the first time. After trying to open it once, go to "Privacy & Security" in System Settings and press "Open Anyway".

### Linux

Extract `mergebelay-<version>-linux-x64.tar.gz` and put the folder anywhere. This guide uses `~/.local/opt/mergebelay`.

```sh
mkdir -p ~/.local/opt/mergebelay
tar -xzf mergebelay-*-linux-x64.tar.gz -C ~/.local/opt/mergebelay --strip-components=1
~/.local/opt/mergebelay/mergebelay
```

## 2. Register with git

Open the app by itself, press "Register with git…" at the top right, then "Register". This registers both merging (`git mergetool`) and comparing (`git difftool`). Press it again after moving the app.

To write it by hand, open the settings with `git config --global --edit` and add this at the end. On Linux, change both `/Applications/MergeBelay.app/Contents/MacOS/mergebelay` to where you put it (for example `/home/<name>/.local/opt/mergebelay/mergebelay`).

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

## 3. Use it

Run `git mergetool` on a conflict and `git difftool` to see changes. Once everything is resolved, press "Save & exit" and git marks the file as resolved. If you close it halfway, the file is not changed and your progress resumes next time.

The keys are the same as on Windows. On macOS, read Ctrl as ⌘ and Alt as ⌥. Redo is ⇧⌘Z. If F7 and the like do nothing on macOS, hold fn as well. The app is in Japanese when the display language is Japanese, and in English otherwise.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| `libwebkit2gtk-4.1.so.0` is missing on Linux | Install the package under "Requirements" |
| The window is blank on Linux | This can be a graphics driver problem. Open it with `WEBKIT_DISABLE_DMABUF_RENDERER=1` set |
| "Cannot connect to a display" | Open it from a terminal on the desktop. Over SSH, use `ssh -X` |
| "Move MergeBelay.app to the Applications folder first" on macOS | Move it there and open it again |
| Only a reason is shown and the file does not open | The supported encodings are UTF-8, UTF-16 (with BOM), Shift_JIS and EUC-JP |

## Remove it

First press "Unregister" in the start window. Then delete the app and this folder (unfinished work and your settings).

- macOS: `~/Library/Application Support/local.mergebelay`
- Linux: `~/.local/share/local.mergebelay`

## License

MergeBelay is under the MIT License; see `LICENSE.txt`. The licenses of the libraries are in `LICENSES.txt` and `LICENSES-rust.html`.
