# MergeBelay

A merge tool where you can check your conflict resolutions and go back on them. Open it from `git mergetool` or VS Code. [Japanese](README.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/merge-dark-en.png">
  <img src="docs/images/merge-en.png" alt="Resolving a conflict in three columns: left, result and right">
</picture>

## What it does

- **Compares left, result and right in full.** The same lines sit at the same height. Press "Take" right beside a conflict, or edit the result directly.
- **Notices lost changes.** Before saving, it warns you when changes from either side are missing from the result, or when conflict markers are left.
- **Lets you go back.** Restore a single place from the decision history. If you close it midway, you continue from there the next time.
- **Shows the reasons.** See which commits changed the conflicting lines on each side, and who made them.
- **Also shows differences.** Compare from `git difftool`, or compare two files or pasted texts side by side.

### Check before saving

![The list of possibly lost changes, auto-merged places and the decision history](docs/images/review-en.png)

### Compare two files

![Before and after side by side](docs/images/compare-en.png)

## Getting started

### The Windows app

1. Download `mergebelay-<version>-windows-x64.zip` from the [latest release](https://github.com/rmagiga/mergebelay/releases/latest) and extract it into any folder.
2. Open `mergebelay.exe` and register it with "Register with git…" at the top right.
3. When you hit a conflict, run `git mergetool` inside the repository.

The app is not signed, so Windows may show a warning the first time you open it. See the [installation guide](docs/installation.md) for the requirements and for setting it up by hand.

### The macOS and Linux app

**Available from the next version.** The current release (0.1.2) does not include files for macOS or Linux yet.

The macOS version is a preview: input methods and trackpad gestures have not been checked on a real Mac.

1. Once the next version is out, download `mergebelay-<version>-macos-universal.zip` (macOS) or `mergebelay-<version>-linux-x64.tar.gz` (Linux) from the [latest release](https://github.com/rmagiga/mergebelay/releases/latest) and extract it.
2. Open the app and register it with "Register with git…" at the top right.
3. When you hit a conflict, run `git mergetool` inside the repository.

See the [installation guide for macOS and Linux](docs/installation-macos-linux.md) for the requirements and for opening it the first time on macOS.

### The VS Code extension

1. Download `mergebelay-<version>.vsix` from the [latest release](https://github.com/rmagiga/mergebelay/releases/latest).
2. In the Extensions view of VS Code, choose "Install from VSIX..." from the "..." menu at the top right.
3. Right-click a file under "Merge Changes" in Source Control and choose "Resolve Conflicts in MergeBelay".

## Documents

| For | Documents |
| --- | --- |
| Users | [Installation guide](docs/installation.md), [user guide](docs/user-guide.md) |
| Developers | [Development guide](docs/development.md). The design documents are written in Japanese |

## License

[MIT License](LICENSE). The licenses of the libraries used are in `LICENSES.txt` and `LICENSES-rust.html` (app only) in the packages.
