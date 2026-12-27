# MergeBelay user guide

How to read the screens and use them. For installing the app and setting up git, see the [installation guide](installation.md).

- [Resolving conflicts](#resolving-conflicts)
- [Checking before you save](#checking-before-you-save)
- [Stopping, resuming and handing over](#stopping-resuming-and-handing-over)
- [Adjusting the view](#adjusting-the-view)
- [Comparing two files](#comparing-two-files)
- [Keys](#keys)
- [Using it in VS Code](#using-it-in-vs-code)
- [Highlighted languages](#highlighted-languages)

## Resolving conflicts

`git mergetool` opens the conflicted files one at a time.

![Resolving a conflict in three columns](images/merge-en.png)

| Place | What it shows |
| --- | --- |
| Top left | What is being merged into what, and how many files are unresolved if there are others |
| Numbers at the top | The conflicts. Press one to go there. ✓ means resolved |
| Bar above the code | The state of the current conflict and what to do next |
| Left and right columns | The content of each branch. In a rebase, the right side is your change |
| Middle column | The result. You can edit it directly |
| Bar on the right edge | A map of the whole file: conflicts, auto-merged places and unconfirmed warnings (diamonds). Press it to go there |

### Taking a side or editing

1. Press "Take" right beside the conflict to put that side in the result.
2. If you edit the result in the middle by hand, press "Accept this" beside it.
3. Go to the next one with "Next open" or F7.

### More choices

Open them with "More ▾", or by right-clicking the conflict.

![The menu with more choices](images/choices-en.png)

- **Both:** puts both sides in, in the order you choose.
- **Build from lines:** tick lines on both sides and put only those in the result. You see the outcome first.
- **Take … for all remaining:** resolves every open conflict with one side.

### Easy conflicts first

Conflicts that differ only in whitespace, or where both sides only added lines at the same place, are counted as "Easy conflicts" at the top. Press it or F6 to visit them. Nothing is resolved automatically.

### When you are not sure

- **Why changed:** shows up to five commits that changed the conflicting lines on each side.
- **Show base:** shows the content before the two sides diverged.
- **Note:** write down, for each conflict, why you hesitated or what to check. Notes are included in the report and the handoff. "Save & exit" deletes them, so copy the report first if you want to keep them.
- To resolve one conflict with a different tool, use `git mergetool --tool=<name>`.

## Checking before you save

Open the list with "Review" or F9.

![The list of possibly lost changes, auto-merged places and the decision history](images/review-en.png)

- **Possibly lost changes:** changes from either side that are missing from the result, and leftover conflict markers. If there are any, you are told when you save; press save again to save anyway. Sides you dropped on purpose are not checked. Changes to blank lines, brackets or whitespace only cannot be found.
- **Auto-merged places:** places changed on one side only. Check them one by one and tick them. They become unseen again if the content changes. Places that lose lines or sit near a conflict come first, with the reason.
- **Decision history:** "Restore" puts a single place back to an earlier state.

Drag the border to change the width of the list.

## Stopping, resuming and handing over

- **Saved progress:** your progress is saved automatically. Even after a forced exit, you continue from there when you open the same file. Check marks, the decision history and notes are kept too.
- **Copy report:** turns how each conflict was resolved into Markdown text. The window closes when you finish, so copy it before saving.
- **Copy handoff:** turns the unresolved conflicts, with the base, both sides, the reasons and your notes, into text for someone who can decide.

Progress is stored in `%LOCALAPPDATA%\local.mergebelay\drafts` on Windows, `~/Library/Application Support/local.mergebelay/drafts` on macOS and `~/.local/share/local.mergebelay/drafts` on Linux, and deleted by "Save & exit". Anything left is deleted when you open the app more than 14 days after it was last written. If any of the three input files has changed, the saved progress is not used and you are told.

## Adjusting the view

| Button | What changes |
| --- | --- |
| Stack | Puts the two sides on top and the result below. Windows narrower than 1100 pixels start this way |
| Ignore spaces | Does not mark indentation or whitespace-only differences. The content and the saved result do not change |
| View | Font size, tab width, the enlarged view below, and key bindings |

- **Enlarged view below:** shows the left, result and right of the current conflict at full width under the columns, wrapping long lines.
- These settings are remembered.
- Light and dark colors follow the OS setting.
- The app is in Japanese when the OS display language is Japanese, and in English otherwise. Startup messages and `--help` follow the same rule.

Ctrl+F opens a search box in the column with the cursor. Enter or F3 goes to the next match and Esc closes it. Replacing works only in the result.

## Comparing two files

Opening the app by itself shows the start window, where you can compare files, compare pasted text, or merge three files.

![The start window](images/start-en.png)

It also opens from `git difftool`. If the right side (After) is a file in your working tree, you can edit and save it.

![Before and after side by side](images/compare-en.png)

- **Restore left:** replaces the right side of the current difference with the left.
- **Exclude lines:** greys out differences made only of lines matching a regular expression (for example `^Date:`) and does not count them.
- **Align lines:** click a line on each side first, and the files are compared again with those two lines side by side.
- Blocks that moved elsewhere get a purple background and a dashed underline, and the bar shows their line numbers.

See the [installation guide](installation.md#viewing-differences-git-difftool) for what cannot be edited and for details of the start window.

## Keys

You can change the keys under "View", then "Key bindings…". The keys act on the conflict where the cursor is. These are the defaults.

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

## Using it in VS Code

Download `mergebelay-<version>.vsix` from the [latest release](https://github.com/rmagiga/mergebelay/releases/latest) and run this in the same folder. Change the version to match the file you downloaded.

```powershell
code --install-extension mergebelay-0.1.4.vsix
```

You can also choose "Install from VSIX..." from the "..." menu at the top right of the Extensions view in VS Code. To build it yourself, see the [development guide](development.md).

Right-click a file under "Merge Changes" in Source Control and choose "Resolve Conflicts in MergeBelay". With a conflicted file open, you can also run it from the Command Palette. "Save & exit" writes the file and runs `git add`. If you close the tab midway, you continue from there the next time.

Differences from the standalone app:

- Merging only. Use the diff view of VS Code to compare.
- Saved progress and view settings are not shared with the standalone app.
- Conflicts where one side deleted the file cannot be opened.
- It does not run in untrusted folders.

## Highlighted languages

Code is highlighted according to the file name. These are supported. Other files are shown without colors.

- **Web:** JS, TS (including JSX), HTML, CSS, SCSS, Less, Sass, Vue, Svelte, Astro, PHP
- **Templates:** ERB, EJS, JSP, ASP, Razor, Handlebars, Jinja, Twig, Liquid
- **Apps and systems:** C, C++, C#, Java, Kotlin, Swift, Objective-C, Go, Rust, Zig, D, Nim, Dart, Scala, Groovy, VB, Pascal, Ada, COBOL, Fortran, ABAP, assembly
- **Scripts:** Python, Ruby, Perl, Lua, R, Julia, MATLAB, Tcl, AWK, CoffeeScript, GDScript, shell, fish, PowerShell, batch files
- **Functional:** Haskell, OCaml, F#, Elixir, Erlang, Clojure, Lisp, Nix
- **Data and settings:** SQL, XML (including SVG, XAML and `.csproj`), JSON, YAML, TOML, INI, `.properties`, `.env`, GraphQL, Protocol Buffers, Thrift, Prisma
- **Builds and environments:** Dockerfile, Makefile, CMake, Terraform, Bicep, nginx
- **Graphics and circuits:** GLSL, HLSL, WGSL, Verilog, VHDL, Solidity
- **Documents:** Markdown, LaTeX

Mixed languages, such as scripts in HTML or code blocks in Markdown, are each highlighted in their own language.
