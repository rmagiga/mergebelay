//! 起動、ファイルの読み書き、終了コードだけを受け持つ
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod cli;
mod drafts;
mod git;
mod lang;
#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod mac;
mod notify;
mod pick;
mod register;
mod right;
mod settings;
#[cfg(windows)]
mod slot;
mod store;

use cli::Mode;
use lang::tr;
use std::{collections::HashMap, fs, path::Path, sync::{atomic::{AtomicBool, AtomicI32, Ordering}, Mutex}, time::Duration};
use tauri::{ipc::{InvokeBody, Request, Response}, State, WebviewUrl, WebviewWindowBuilder};

struct Args {
    mode: Mode,
    /// 動作テスト用の引数
    extra: HashMap<String, String>,
}
impl Args {
    /// マージの出力先。マージでなければ、理由を返す
    fn merged(&self) -> Result<&Path, String> {
        match &self.mode { Mode::Merge { merged, .. } => Ok(Path::new(merged)), _ => Err(tr!("マージとして開いていません", "Not opened as a merge")) }
    }
}
struct Files(HashMap<&'static str, Vec<u8>>);
/// 開いたときの出力先の中身
struct Seen(Option<Vec<u8>>);
/// 比較の右側を、開いた時か最後に保存した中身
struct RightSeen(Mutex<Vec<u8>>);

// 明示的に保存したときだけ 0 になる
static CODE: AtomicI32 = AtomicI32::new(1);
/// 閉じる前に、画面が途中保存を済ませられる状態か
static WATCHING: AtomicBool = AtomicBool::new(false);
/// 比較の右側に、保存していない変更があるか。閉じるボタンを一度だけ止める
static HOLD: AtomicBool = AtomicBool::new(false);
/// 画面が応えないときに、閉じるのを待つ上限
const CLOSE_LIMIT: Duration = Duration::from_secs(3);

#[tauri::command]
fn load(files: State<Files>, which: String) -> Response {
    Response::new(files.0.get(which.as_str()).cloned().unwrap_or_default())
}

/// 画面から届いた内容を書き、書いた内容を返す。中身が seen から変わっていれば、上書きの指定がない限り書かずに None を返す
fn put<'a>(request: &'a Request, path: &Path, seen: Option<&[u8]>) -> Result<Option<&'a Vec<u8>>, String> {
    let InvokeBody::Raw(data) = request.body() else { return Err(tr!("保存する内容を受け取れませんでした", "Did not receive the content to save")) };
    let overwrite = request.headers().get("overwrite").is_some_and(|v| v == "true");
    let done = if overwrite { store::write(path, data).map(|_| true) } else { store::write_if_same(path, data, seen) };
    done.map(|d| d.then_some(data)).map_err(|e| e.to_string())
}

#[tauri::command]
fn save(args: State<Args>, seen: State<Seen>, request: Request) -> Result<&'static str, String> {
    Ok(if put(&request, args.merged()?, seen.0.as_deref())?.is_some() { "saved" } else { "changed" })
}

/// 比較の右側を直せないときの理由。直せるなら null
#[tauri::command]
fn editing(args: State<Args>) -> Option<&'static str> {
    match &args.mode { Mode::Compare { remote, .. } => right::blocked(Path::new(remote)), _ => Some("temp") }
}

#[tauri::command]
fn save_right(args: State<Args>, seen: State<RightSeen>, request: Request) -> Result<&'static str, String> {
    let remote = match &args.mode { Mode::Compare { remote, .. } if editing(args.clone()).is_none() => Path::new(remote), _ => return Err(tr!("このファイルは直せません", "This file cannot be edited")) };
    let mut seen = seen.0.lock().unwrap_or_else(|e| e.into_inner());
    let Some(data) = put(&request, remote, Some(&seen))? else { return Ok("changed") };
    *seen = data.clone();
    Ok("saved")
}

#[tauri::command]
fn hold_close(on: bool) { HOLD.store(on, Ordering::SeqCst) }

/// 比較として開いたときは、ファイル名を返す
#[tauri::command]
fn comparing(args: State<Args>) -> Option<String> { match &args.mode { Mode::Compare { name, .. } => Some(name.clone().unwrap_or_default()), _ => None } }

/// ファイルを指定せずに開いたか
#[tauri::command]
fn starting(args: State<Args>) -> bool { args.mode == Mode::Start }

/// 画面で選んだファイルのパス。やめたら None
#[tauri::command(async)]
fn pick_file(window: tauri::WebviewWindow, save: bool, title: String, name: String) -> Option<String> {
    #[cfg(windows)]
    return pick::choose(window.hwnd().map(|h| h.0 as isize).unwrap_or(0), save, title, name);
    #[cfg(target_os = "linux")]
    return linux::choose(&window, save, title, name);
    #[cfg(target_os = "macos")]
    { let _ = window; mac::choose(save, title, name) }
}

/// 選んだファイルを引数にして開き直す
#[tauri::command]
fn launch(app: tauri::AppHandle, files: HashMap<String, String>) -> Result<(), String> {
    use tauri::Manager;
    if !starting(app.state::<Args>()) { return Err(tr!("この画面からは開けません", "Cannot open files from this window")); }
    reopen(&app, pick::argv(&files)?)
}

/// git への登録の様子。change が add なら登録し、remove なら解除してから返す
#[tauri::command(async)]
fn git_register(args: State<Args>, change: Option<String>) -> Result<register::State, String> {
    // 書き換えるのは、ファイルを指定せずに開いた画面からだけ
    if !starting(args) { return Err(tr!("この画面からは登録できません", "Cannot register from this window")); }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let exe = exe.to_str().ok_or_else(|| tr!("このアプリの場所に、文字として扱えない名前が含まれています", "The location of this app is not valid text"))?;
    let config = register::Config(vec!["--global".into()]);
    match change.as_deref() { Some("add") => config.add(exe)?, Some("remove") => config.remove()?, _ => {} }
    config.state(exe)
}

/// git difftool が順に開いているときは、戻るボタンを出さない。次のファイルへ進む流れを崩さないため
#[tauri::command]
fn can_restart(args: State<Args>) -> bool { comparing(args).is_some() && std::env::var_os("GIT_DIFF_PATH_TOTAL").is_none() }

/// 比較の画面から、ファイルを指定せずに開いた画面に戻る
#[tauri::command]
fn restart(app: tauri::AppHandle) -> Result<(), String> {
    use tauri::Manager;
    if !can_restart(app.state::<Args>()) { return Err(tr!("この画面からは開けません", "Cannot open files from this window")); }
    reopen(&app, vec![])
}

/// 別のプロセスで開き直して、こちらは終える
fn reopen(app: &tauri::AppHandle, mut next: Vec<std::ffi::OsString>) -> Result<(), String> {
    use tauri::Manager;
    // 動作テスト用の引数は、次の画面にも渡す
    let args = app.state::<Args>();
    for k in selftest::ARGS { if let Some(v) = args.extra.get(*k) { next.push(format!("--{k}={v}").into()); } }
    std::env::current_exe().and_then(|exe| std::process::Command::new(exe).args(next).spawn()).map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

/// ファイルを指定せずに開いた画面に、落とし込みの様子を伝える。どの枠に入れるかは画面が決める
fn dragged(window: &tauri::Window, event: &tauri::DragDropEvent) {
    use tauri::{DragDropEvent::{Drop, Enter, Over}, Manager};
    if !starting(window.state::<Args>()) { return; }
    // Windows だけが画面の実際の点で届き、ほかは拡大率を除いた値で届く
    let scale = if cfg!(windows) { window.scale_factor().unwrap_or(1.0) } else { 1.0 };
    let told = match event {
        Enter { position, .. } | Over { position } => serde_json::json!({ "at": [position.x / scale, position.y / scale] }),
        Drop { paths, .. } if !paths.iter().all(|p| p.is_file()) => serde_json::json!({ "folder": true }),
        Drop { paths, position } => serde_json::json!({ "at": [position.x / scale, position.y / scale], "files": paths }),
        _ => serde_json::json!({}),
    };
    if let Some(w) = window.app_handle().get_webview_window(window.label()) { let _ = w.eval(format!("window.dispatchEvent(new CustomEvent('host-drop', {{ detail: {told} }}))")); }
}

/// 色分けの言語を決めるためのファイル名。比較では --name があれば、それを使う
#[tauri::command]
fn file_name(args: State<Args>) -> String {
    match &args.mode { Mode::Merge { merged, .. } => merged.clone(), Mode::Compare { remote, name, .. } => name.as_ref().unwrap_or(remote).clone(), Mode::Start => String::new() }
}

/// 読み込みに時間がかかっても画面を止めない
#[tauri::command(async)]
fn git_state(args: State<Args>) -> Result<git::Raw, String> { args.merged().map(git::read) }

#[tauri::command(async)]
fn git_unmerged(args: State<Args>) -> Result<Option<git::Unmerged>, String> { args.merged().map(git::unmerged) }

/// 利用者が変更理由を開いたときに呼ぶ
#[tauri::command(async)]
fn git_log(args: State<Args>, tip: String, not: Option<String>, from: u32, to: u32) -> Result<Option<git::Log>, String> { args.merged().map(|p| git::log(p, &tip, not.as_deref(), from, to)) }

#[tauri::command(async)]
fn draft_find(drafts: State<drafts::Drafts>, inputs: String) -> Result<drafts::Found, String> { drafts.find(&inputs).map_err(|e| e.to_string()) }

#[tauri::command(async)]
fn draft_write(drafts: State<drafts::Drafts>, inputs: String, text: String) -> Result<(), String> { drafts.write(&inputs, &text).map_err(|e| e.to_string()) }

#[tauri::command(async)]
fn draft_clear(drafts: State<drafts::Drafts>, keep: Option<String>) -> Result<(), String> { drafts.clear(keep.as_deref()).map_err(|e| e.to_string()) }

/// 画面の設定。書き終える前に閉じられないように、書く方は順に行う
#[tauri::command]
fn settings_read(settings: State<settings::Settings>) -> Result<settings::Values, String> { settings.read().map_err(|e| e.to_string()) }

#[tauri::command]
fn settings_write(settings: State<settings::Settings>, key: String, value: String) -> Result<(), String> { settings.write(&key, &value).map_err(|e| e.to_string()) }

/// 作業を終える。終了コードを見て、git が解決済みにするかを決める
#[tauri::command]
fn finish(app: tauri::AppHandle, resolved: bool) {
    if resolved { CODE.store(0, Ordering::SeqCst); }
    app.exit(if resolved { 0 } else { 1 })
}

#[tauri::command]
fn watch_close() { WATCHING.store(true, Ordering::SeqCst) }

/// 閉じようとしていることを画面に知らせる。知らせられなければ false
fn tell_closing(window: &tauri::Window) -> bool {
    use tauri::Manager;
    window.app_handle().get_webview_window(window.label()).is_some_and(|w| w.eval("window.dispatchEvent(new Event('host-closing'))").is_ok())
}

/// 閉じるボタンでは、画面に最後の変更を途中保存させてから終える。もう一度押されたら、すぐに閉じる
fn on_window(window: &tauri::Window, event: &tauri::WindowEvent) {
    use tauri::Manager;
    if let tauri::WindowEvent::DragDrop(drag) = event { return dragged(window, drag); }
    let tauri::WindowEvent::CloseRequested { api, .. } = event else { return };
    // 保存していない変更があれば、画面に知らせて開いたままにする。もう一度押すと閉じる
    if HOLD.swap(false, Ordering::SeqCst) {
        if tell_closing(window) { api.prevent_close(); }
        return;
    }
    if !WATCHING.swap(false, Ordering::SeqCst) || !tell_closing(window) { return; }
    api.prevent_close();
    let app = window.app_handle().clone();
    std::thread::spawn(move || { std::thread::sleep(CLOSE_LIMIT); app.exit(1) });
}

/// 動作テストが画面の中から使う命令
#[cfg(feature = "selftest")]
mod selftest {
    use super::*;
    use tauri::Manager;

    pub const ARGS: &[&str] = &["editor", "script", "report", "data", "drafts", "settings"];

    #[tauri::command]
    pub fn script(args: State<Args>) -> String { args.extra.get("script").cloned().unwrap_or_default() }

    #[tauri::command]
    pub fn report(args: State<Args>, text: String) -> Result<(), String> {
        // 書きかけを読まれないように、名前の変更で完成させる
        let p = args.extra.get("report").ok_or_else(|| tr!("report がありません", "report is missing"))?;
        let tmp = format!("{p}.tmp");
        fs::write(&tmp, text).and_then(|_| fs::rename(&tmp, p)).map_err(|e| e.to_string())
    }

    /// 利用者がウィンドウの閉じるボタンを押したのと同じ流れ
    #[tauri::command]
    pub fn close_window(app: tauri::AppHandle) { if let Some(w) = app.get_webview_window("main") { let _ = w.close(); } }

}
#[cfg(not(feature = "selftest"))]
mod selftest { pub const ARGS: &[&str] = &[]; }

fn quit(message: &str, code: i32) -> ! {
    notify::say(message, code != 0);
    std::process::exit(code)
}

#[cfg(windows)]
fn no_webview() -> String {
    tr!("画面の表示に使う Microsoft Edge WebView2 ランタイムが見つかりません。\nMicrosoft の公式ページから「エバーグリーン」版をインストールしてください。\nhttps://developer.microsoft.com/microsoft-edge/webview2/",
        "The Microsoft Edge WebView2 Runtime, which draws the window, was not found.\nInstall the \"Evergreen\" version from Microsoft.\nhttps://developer.microsoft.com/microsoft-edge/webview2/")
}
#[cfg(target_os = "linux")]
fn no_display() -> String {
    tr!("画面に接続できません。デスクトップの端末から開いてください。SSH では ssh -X を使います。", "Cannot connect to a display. Open it from a terminal on the desktop, or use ssh -X over SSH.")
}
#[cfg(not(windows))]
fn no_webview() -> String { tr!("画面の表示に使う WebView が見つかりません。", "The WebView used to draw the window was not found.") }

/// 画面から呼べる命令。渡した分を足す
macro_rules! commands {
    ($($more:tt)*) => { tauri::generate_handler![load, file_name, comparing, starting, pick_file, launch, git_register, can_restart, restart, git_state, git_log, git_unmerged, draft_find, draft_write, draft_clear, settings_read, settings_write, save, finish, watch_close, editing, save_right, hold_close, $($more)*] };
}

fn main() {
    let (mode, extra) = match cli::parse(std::env::args_os().skip(1), selftest::ARGS) {
        Ok(cli::Cli::Open(mode, extra)) => (mode, extra),
        Ok(cli::Cli::Help) => quit(cli::usage(), 0),
        Ok(cli::Cli::Version) => quit(env!("CARGO_PKG_VERSION"), 0),
        Err(e) => quit(&format!("{e}\n\n{}", cli::usage()), 2),
    };
    #[cfg(target_os = "linux")]
    if !linux::has_display() { quit(&no_display(), 2) }
    // 確かめずに進むと、画面の部品がない環境では何も出ずに落ちる
    if let Err(e) = tauri::webview_version() { quit(&format!("{}\n\n{e}", no_webview()), 2) }
    // 比較は git に解決を伝えないので、どう閉じても成功で終える
    if matches!(mode, Mode::Compare { .. }) { CODE.store(0, Ordering::SeqCst); }
    let file = |p: &str| Path::new(p).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let (inputs, title) = match &mode {
        Mode::Merge { base, local, remote, merged } => (vec![("base", base.as_deref().unwrap_or_default()), ("local", local), ("remote", remote)], format!("{} - {}", file(merged), tr!("マージ", "Merge"))),
        // git difftool は、片方にしかないファイルの反対側を /dev/null で渡す
        Mode::Compare { local, remote, name } => ([("local", local), ("remote", remote)].into_iter().filter(|(_, p)| *p != "/dev/null").map(|(k, p)| (k, p.as_str())).collect(), format!("{} - {}", file(name.as_deref().unwrap_or_default()), tr!("比較", "Compare"))),
        Mode::Start => (vec![], "MergeBelay".to_string()),
    };
    let mut files = HashMap::new();
    for (k, p) in inputs {
        if p.is_empty() { continue; }
        match fs::read(p) { Ok(b) => { files.insert(k, b); } Err(e) => quit(&tr!("--{k} を読めません: {p}\n{e}", "Cannot read --{k}: {p}\n{e}"), 2) }
    }
    let right_seen = RightSeen(Mutex::new(files.get("remote").cloned().unwrap_or_default()));
    let page = if cfg!(feature = "selftest") { format!("{}.html", extra.get("editor").map(String::as_str).unwrap_or("cm")) } else { "index.html".into() };
    // macOS の画面の部品は、作業フォルダを変えられない
    #[cfg(not(target_os = "macos"))]
    let data = extra.get("data").map(std::path::PathBuf::from);
    let draft_dir = extra.get("drafts").map(std::path::PathBuf::from);
    // 動作テストが、利用者の設定を読み書きしないようにする
    let settings_dir = extra.get("settings").or(extra.get("data")).map(std::path::PathBuf::from);
    let args = Args { mode, extra };
    let merged = args.merged().ok().map(Path::to_path_buf);
    let seen = Seen(merged.as_ref().and_then(|p| fs::read(p).ok()));

    let app = tauri::Builder::default().manage(args).manage(Files(files)).manage(seen).manage(right_seen).on_window_event(on_window);
    #[cfg(target_os = "macos")]
    let app = app.menu(mac::menu).on_menu_event(mac::on_menu);
    #[cfg(not(feature = "selftest"))]
    let app = app.invoke_handler(commands![]);
    #[cfg(feature = "selftest")]
    let app = app.invoke_handler(commands![selftest::script, selftest::report, selftest::close_window]);
    let app = app
        .setup(move |app| {
            use tauri::Manager;
            app.manage(settings::Settings::new(match settings_dir { Some(d) => d, None => app.path().app_local_data_dir()? }));
            if let Some(merged) = &merged {
                let dir = match draft_dir { Some(d) => d, None => app.path().app_local_data_dir()?.join("drafts") };
                app.manage(drafts::Drafts::new(dir.clone(), merged));
                std::thread::spawn(move || drafts::sweep(&dir, std::time::SystemTime::now()));
            }
            let w = WebviewWindowBuilder::new(app.handle(), "main", WebviewUrl::App(page.into()))
                .title(title).inner_size(1500.0, 900.0);
            #[cfg(windows)]
            let w = match data {
                Some(d) => w.data_directory(d),
                None => { let s = slot::take(&app.path().app_local_data_dir()?); let w = w.data_directory(s.dir.clone()); app.manage(s); w }
            };
            #[cfg(target_os = "linux")]
            let w = match data { Some(d) => w.data_directory(d), None => w };
            // ここで誤りを返すと、理由が出ないまま落ちる
            if let Err(e) = w.build() { quit(&tr!("画面を開けません: {e}", "Cannot open the window: {e}"), 2) }
            Ok(())
        })
        .build(tauri::generate_context!());
    let app = match app { Ok(a) => a, Err(e) => quit(&tr!("画面を開けません: {e}", "Cannot open the window: {e}"), 2) };
    let code = app.run_return(|_, _event| {
        // macOS では、Dock の「終了」やログアウトのとき、OS がここへ戻さずに 0 で終える。保存していないのに解決済みにならないよう、先に終える
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Exit = _event { std::process::exit(CODE.load(Ordering::SeqCst)); }
    });
    std::process::exit(if CODE.load(Ordering::SeqCst) == 0 { 0 } else if code == 0 { 1 } else { code });
}
