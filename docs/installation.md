# MergeBelay installation guide (Windows)

A merge tool to use from `git mergetool`. There is no installer: put the folder anywhere and use it.

## Requirements

- Windows 10 or Windows 11, 64-bit (tested on Windows 11)
- Git for Windows
- Microsoft Edge WebView2 Runtime. Windows 11 already has it. If it is missing, the app tells you where to get it when you open it

## 1. Put the files in place

Extract `mergebelay-<version>-windows-x64.zip` and put its contents in a folder of your choice. This guide uses `C:\Tools\mergebelay`.

To check that the ZIP you received was not changed on the way, run this command. Compare the value with the one the sender gave you by another route.

```powershell
Get-FileHash .\mergebelay-*-windows-x64.zip -Algorithm SHA256
```

The app is not signed. If you got it from the internet or a similar source, Windows may show a warning the first time you open it.

## 2. Register it with git

Open `mergebelay.exe` by itself, press "Register with git…" at the top right, then "Register". The entries to be written are shown there before you press it. The start window always shows whether the app is registered. Both merging (`git mergetool`) and diffs (`git difftool`) are registered.

- If another tool is already set, it is replaced. "Unregister" restores what was set before.
- If you move the app folder, press "Register" again.
- Before deleting the app, press "Unregister".

To write the entries by hand, or to keep another tool as your default, do the following.

Open your global Git settings with this command.

```powershell
git config --global --edit
```

Add the following at the end and save. If you put the files somewhere else, change only the `C:/Tools/mergebelay` part. Use `/` as the separator, not `\`.

```ini
[merge]
	tool = mergebelay
[mergetool "mergebelay"]
	cmd = \"C:/Tools/mergebelay/mergebelay.exe\" --base=\"$BASE\" --local=\"$LOCAL\" --remote=\"$REMOTE\" --merged=\"$MERGED\"
	trustExitCode = true
	hideResolved = false
[mergetool]
	keepBackup = false
	prompt = false
```

If you already use another tool and want to keep it as your default, leave out the two `[merge]` lines and run `git mergetool --tool=mergebelay` when you want this one.

## 3. Resolve conflicts

When a merge or rebase stops on conflicts, run this inside the repository. The conflicted files open one at a time.

```powershell
git mergetool
```

1. Check the names of the two sides. In a rebase, the right side is your change.
2. Compare the three columns (left, result, right). Use "Take →" or "← Take" beside a conflict, or edit the result in the middle. If you edit by hand, press "Accept this" beside it. Other choices, such as keeping both, are under "More" or a right-click on the conflict. Move on with "Next open" or F7.
3. Once every conflict is resolved, "Save & exit" becomes available. When you save, git marks the file as resolved.
4. Finally, run `git commit` after a merge, or `git rebase --continue` after a rebase.

If you press "Abort" or close the window, the file is not changed. Your progress is kept and resumes the next time you open it.

"Note" above the code lets you write down, for each conflict, why you hesitated or what to check. Notes are included in the report ("Copy report" in the review panel, F9) and are deleted on save and exit, so copy the report first.

You can change the keys under "View", then "Key bindings…". The table shows the defaults.

The app is in Japanese when the Windows display language is Japanese, and in English otherwise.

| Action | Key |
| --- | --- |
| Next conflict, previous conflict | F7, Shift+F7 |
| Next change, previous change (including auto-merged places) | F8, Shift+F8 |
| Next easy conflict | F6 |
| Take left, take right | Alt+1, Alt+2 |
| Both (left first), both (right first) | Alt+3, Alt+4 |
| Revert to base, accept your edit, empty it | Alt+5, Alt+6, Alt+7 |
| Mark as open | Alt+0 |
| Review list and decision history | F9 |
| Save and exit | Ctrl+S |
| Find text (cannot be reassigned) | Ctrl+F |

## Viewing differences (git difftool)

The same app can show changes without conflicts in two columns. The right side (After) can be edited and saved (see "Editing the right side of a comparison" below). No file changes unless you save. To use it, also add this to `.gitconfig`.

```ini
[diff]
	tool = mergebelay
[difftool "mergebelay"]
	cmd = \"C:/Tools/mergebelay/mergebelay.exe\" --diff --local=\"$LOCAL\" --remote=\"$REMOTE\" --name=\"$MERGED\"
[difftool]
	prompt = false
```

Running `git difftool` opens the changed files one at a time. Step through the differences with "Next diff" or F7, and press "Close" to go to the next file.

To leave out lines you do not need to compare, such as dates or version numbers, type a regular expression (for example `^Date:`) in the "Exclude lines" box and press Enter. Differences made only of matching lines are greyed out and are neither counted nor visited. A difference that also contains other lines stays, and only the character marks are omitted on the matching lines. The pattern is remembered for the next time. Clear the box to stop.

If lines are matched up badly, click the line on the left and the line on the right that belong together, then press "Align lines". The files are compared again with those two lines side by side. You can add several. "Clear alignment" goes back. Alignments are not kept for the next time.

When a block of three or more lines has moved elsewhere, those lines get a purple background and a dashed underline on both sides. Going to that difference shows the line numbers in the bar at the top. Indentation is ignored when matching.

The merge screen marks blocks that one side moved since the base in the same way. Selecting the old or new place shows the line numbers in the bar. Changes the other side made at the old place are not carried to the new place, so check it too.

When there is a conflict you cannot decide, press "Copy handoff" next to the decision history (F9). The base and both sides of each unresolved conflict, the reasons and your notes become a text you can paste into a chat or a pull request. The reader does not need this tool.

To use only some lines from each side, open "Build from lines" from "More" next to the conflict, or from the right-click menu. Tick the lines to use, check what will go into the result, and press "Put in result".

## Editing the right side of a comparison

Only the right file (After) can be edited. The left file does not change.

- "Restore left" (Alt+1): replaces the right side of the current difference with the left.
- You can also type in the right column. "Undo" (Ctrl+Z) and "Redo" (Ctrl+Y) work.
- "Save" (Ctrl+S) writes the file, keeping its encoding and line endings. If the file changed elsewhere after it was opened, you are told, and pressing again overwrites it.
- With unsaved changes, the first attempt to close or open other files only warns. Doing it again discards the changes.

When `git difftool` shows uncommitted changes, the right side is the file in your working tree. With `--cached`, you can edit only while the working tree file matches the index (the working tree file changes, not the index). Comparisons between commits, pasted text and read-only files cannot be edited.

## Comparing two files or texts without git

Open `mergebelay.exe` by itself to get the start window. You can start comparing and merging there without git. Pick what to do with the tabs; the tab you used last opens next time.

- "Compare files": press the "Before" and "After" boxes to choose the files. The comparison opens as soon as both are chosen.
- "Compare pasted text": paste text into the two boxes and press "Compare". This also works for content that is not in a file. Pasted text is not saved.
- "Merge three files": choose the left file, the right file and where to save the result, then press "Start merge". The base is optional, but without it every difference becomes a conflict.

Ctrl+O also chooses the boxes in order, starting from the first empty one.

You can also drop files onto the boxes. Files dropped elsewhere fill the empty boxes in order. When you drop two at once, the order is the one Windows passes, so check the file names at the top of the comparison. Where to save the result cannot be chosen by dropping.

To compare other files, press "Other files" (Ctrl+O) on the comparison to return to this window. Pasted text is not kept. The button is not shown for comparisons opened by `git difftool`.

## Switching from a KDiff3 or Meld setup

If git is already set up for KDiff3 or Meld, you can also just point that tool's path at this app. It accepts the arguments git builds for them.

```ini
[merge]
	tool = kdiff3
[mergetool "kdiff3"]
	path = C:/Tools/mergebelay/mergebelay.exe
```

For a Meld setup, write `meld` instead of `kdiff3` in both places. For `git difftool`, set `path` under `[difftool "kdiff3"]` in the same way.

- KDiff3's `--auto` (no window when there is no conflict) and Meld's `--auto-merge` are ignored. The window always opens.
- With the KDiff3 setup, git discards the errors the app prints. If nothing opens, register the app with `cmd` as in the section above to see the reason.
- When you pass three files yourself without git, `-o` alone does not tell their order (KDiff3 is base, local, remote; Meld is local, base, remote), so nothing is opened. Add `-m` for the KDiff3 order, or use `--output=` for the Meld order.

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| "The Microsoft Edge WebView2 Runtime, which draws the window, was not found" | Install the "Evergreen" version from the official Microsoft page it shows |
| The file does not open and only a reason is shown | It is usually a binary file or an unsupported encoding. Supported: UTF-8, UTF-16 (with BOM), Shift_JIS, EUC-JP |
| `git mergetool` opens a different tool | Check the current setting with `git config --get merge.tool` |
| Cannot save | Read the reason on screen. Usually the file is read-only or another application has it open |

## Updating and removing

- **Updating:** close the app and replace the folder contents. Your settings keep working.
- **Removing:** delete these three things. The registry is not used.
  1. The folder you created
  2. The part you added with `git config --global --edit`
  3. `%LOCALAPPDATA%\local.mergebelay` (unfinished work, your settings, and the files the window uses)

## Licenses

MergeBelay is released under the MIT License; the text is in `LICENSE.txt`. The licenses of the libraries used are in `LICENSES.txt` and `LICENSES-rust.html`.
