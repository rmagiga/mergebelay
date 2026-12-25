# MergeBelay

A tool only for merging, where you can check your conflict resolutions and go back on them. The plan and design documents are in the `docs` folder and are written in Japanese.

## Using it

To install the distributed package and register it with git, see the [installation guide](docs/installation.md). Windows only for now.

## What it does

- Shows left, result and right in three columns with the full text, with the same lines at the same height. In narrow windows the two sides go on top and the result below.
- Names each side by branch and role, so you can tell which is yours, also during a rebase.
- Merges changes made on one side only, and lists those places so you can check them, with those that remove lines or sit near a conflict first.
- Before saving, warns about changes from either side that seem to be missing from the result, and about leftover conflict markers. A bar on the right edge maps the whole file; unconfirmed warnings appear on it as diamonds, and clicking one jumps there and opens the list.
- "Enlarged view below" in the View menu shows the left, result and right of the current conflict at full width under the three columns, wrapping long lines.
- Shows the commits that changed the conflicting lines on each side.
- Saves your progress automatically, keeps a history of your decisions, and lets you restore a single place.
- Lets you build a resolution by ticking lines from both sides.
- Lets you write a note on each conflict, and copy a Markdown report of how every conflict was resolved.
- Copies the conflicts you cannot decide, with both sides, reasons and notes, as a text to hand to someone who can.
- Counts easy conflicts (whitespace only, or both sides only added lines) so you can clear them first. It never resolves them by itself.
- Works as a two-column viewer from `git difftool`. Moved blocks are shown as moved. There you can also align lines by hand, and exclude lines matching a regular expression from the differences.
- Opened by itself, shows a start window where you can compare files, compare pasted text, or merge three files. Choose files by pressing a box or dropping them onto it. "Register with git…" on that window sets up and removes `git mergetool` and `git difftool`.
- Accepts KDiff3 and Meld arguments, so an existing git setup for either can point its path at this app.

The app is in Japanese when the OS display language is Japanese, and in English otherwise. Startup messages and `--help` follow the same rule.

## Using it in VS Code

```powershell
npm run build:vscode
```

```powershell
code --install-extension release/mergebelay-0.1.2.vsix
```

Right-click a file under "Merge Changes" in Source Control and choose "Resolve Conflicts in MergeBelay". With a conflicted file open, you can also run it from the Command Palette. "Save & exit" writes the file and runs `git add`. If you close the tab midway, you continue from there the next time.

Differences from the standalone app:

- Merging only. Use the diff view of VS Code to compare.
- Saved progress and view settings are not shared with the standalone app.
- Conflicts where one side deleted the file cannot be opened.
- It does not run in untrusted folders.

## Development

You need Node.js 24 or later and Rust. On Linux you also need the development packages for WebKitGTK, which Tauri uses.

| Task | Command |
| --- | --- |
| Install dependencies | `npm ci` |
| Type check and tests (does not start the app) | `npm run check` |
| Check the UI only, in Edge (Windows only) | `npm run test:screen` |
| Build the app for in-app tests | `npm run test:build` |
| Test in the real app | `npm run test:app` |
| Build the Windows package into `release` | `npm run package` |
| Extract the package and follow the installation guide | `npm run test:package` |

On GitHub, `npm run check` runs on every push. The app build on Windows and macOS runs only when started by hand or when a tag starting with `v` is pushed (`.github/workflows`).

## Folders

- `src/core`: merge rules and computation. Does not touch the screen
- `src/app`: the flow from opening to finishing, and the contracts with the outside
- `src/hosts`: the glue for each app. Only this may touch Tauri
- `src/ui`: the screen. Only `editors` touches the editor libraries
- `src-tauri`: startup, file access, exit code
- `test`: tests
- `tools`: packaging and measuring tools
- `docs`: installation guide and design

## License

[MIT License](LICENSE). The licenses of the libraries used are in `LICENSES.txt` and `LICENSES-rust.html` (standalone app only) in the packages.
