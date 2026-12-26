# Development guide

The design documents are written in Japanese: [design](%E8%A8%AD%E8%A8%88.md), [glossary](%E7%94%A8%E8%AA%9E%E9%9B%86.md) and [screen design](../DESIGN.md).

## Building and testing

You need Node.js 24 or later and Rust. On Linux you also need the development packages for WebKitGTK, which Tauri uses (`libwebkit2gtk-4.1-dev` on Ubuntu). To build the macOS package, add both targets with `rustup target add aarch64-apple-darwin x86_64-apple-darwin`.

| Task | Command |
| --- | --- |
| Install dependencies | `npm ci` |
| Type check and tests (does not start the app) | `npm run check` |
| Check the UI only, in Edge (Windows only) | `npm run test:screen` |
| Build the app for in-app tests | `npm run test:build` |
| Test in the real app | `npm run test:app` |
| Build the package for the current OS into `release` | `npm run package` |
| Extract the package and follow the installation guide (Windows only) | `npm run test:package` |
| Build the VS Code extension (VSIX) into `release` | `npm run build:vscode` |
| Take the screenshots for the documents into `docs/images` (Windows only) | `node tools/shots.mjs` |

Build the release app with this command after `npm run build`.

```powershell
cargo build --release --locked --features custom-protocol --manifest-path src-tauri/Cargo.toml
```

To open that app from git, follow the [installation guide](installation.md) and use the path of `src-tauri/target/release/mergebelay.exe`.

On GitHub, `npm run check` runs on every push. Building the packages for Windows, macOS and Linux, and testing the real app on macOS and Linux, run only when started by hand or when a tag starting with `v` is pushed (`.github/workflows`). The packages can be downloaded from that run.

## Folders

- `src/core`: merge rules and computation. Does not touch the screen
- `src/app`: the flow from opening to finishing, and the contracts with the outside
- `src/hosts`: the glue for each app. Only this may touch Tauri and VS Code
- `vscode`: the definition of the VS Code extension
- `src/ui`: the screen. Only `editors` touches the editor libraries
- `src-tauri`: startup, file access, exit code
- `test`: tests
- `tools`: tools for packaging, taking screenshots and measuring
- `docs`: installation guide, user guide and design
