//! macOS だけの扱い。メニュー、ファイルを選ぶ窓、表示言語。部品を足さないように、OS の関数を直接呼ぶ

use crate::lang::tr;
use std::{ffi::{c_char, c_long, c_void, CStr, CString}, mem::transmute, ptr::null, sync::mpsc::{channel, Sender}};
use tauri::{menu::{Menu, MenuItem, PredefinedMenuItem as Item, Submenu}, AppHandle, Manager, Wry};

type Id = *mut c_void;

#[link(name = "objc")]
extern "C" {
    fn objc_getClass(name: *const c_char) -> Id;
    fn sel_registerName(name: *const c_char) -> Id;
    fn objc_msgSend();
}
#[link(name = "AppKit", kind = "framework")]
extern "C" {}
#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    fn CFLocaleCopyPreferredLanguages() -> Id;
    fn CFArrayGetCount(a: Id) -> c_long;
    fn CFArrayGetValueAtIndex(a: Id, i: c_long) -> Id;
    fn CFStringGetCString(s: Id, to: *mut c_char, size: c_long, encoding: u32) -> u8;
    fn CFRelease(o: Id);
}
extern "C" {
    static _dispatch_main_q: c_void;
    fn dispatch_async_f(queue: *const c_void, context: *mut c_void, run: unsafe extern "C" fn(*mut c_void));
}

// 呼ぶ関数の形に合わせて objc_msgSend を呼び分ける。戻り値と引数の形を間違えると壊れる
unsafe fn get(on: Id, name: &CStr) -> Id { transmute::<unsafe extern "C" fn(), unsafe extern "C" fn(Id, Id) -> Id>(objc_msgSend)(on, sel_registerName(name.as_ptr())) }
unsafe fn number(on: Id, name: &CStr) -> c_long { transmute::<unsafe extern "C" fn(), unsafe extern "C" fn(Id, Id) -> c_long>(objc_msgSend)(on, sel_registerName(name.as_ptr())) }
unsafe fn set(on: Id, name: &CStr, value: Id) { transmute::<unsafe extern "C" fn(), unsafe extern "C" fn(Id, Id, Id)>(objc_msgSend)(on, sel_registerName(name.as_ptr()), value) }
unsafe fn string(s: &str) -> Id {
    let c = CString::new(s).unwrap_or_default();
    transmute::<unsafe extern "C" fn(), unsafe extern "C" fn(Id, Id, *const c_char) -> Id>(objc_msgSend)(objc_getClass(c"NSString".as_ptr()), sel_registerName(c"stringWithUTF8String:".as_ptr()), c.as_ptr())
}

struct Ask { save: bool, title: String, name: String, tell: Sender<Option<String>> }

/// 「開く」か「名前を付けて保存」の窓。やめたら None。窓は画面のスレッドで出し、選ばれるまでここで待つ
pub fn choose(save: bool, title: String, name: String) -> Option<String> {
    let (tell, answer) = channel();
    // Tauri の処理の中で窓を出すと、出している間の出来事が届かないので、OS の順番待ちに直接入れる
    unsafe { dispatch_async_f(&raw const _dispatch_main_q, Box::into_raw(Box::new(Ask { save, title, name, tell })).cast(), show) };
    answer.recv().ok().flatten()
}

unsafe extern "C" fn show(data: *mut c_void) {
    const OK: c_long = 1;
    let ask = Box::from_raw(data.cast::<Ask>());
    let panel = if ask.save { get(objc_getClass(c"NSSavePanel".as_ptr()), c"savePanel") } else { get(objc_getClass(c"NSOpenPanel".as_ptr()), c"openPanel") };
    // 窓の題は出ないので、説明の欄に出す
    set(panel, c"setMessage:", string(&ask.title));
    if ask.save { set(panel, c"setNameFieldStringValue:", string(&ask.name)); }
    let mut chosen = None;
    if number(panel, c"runModal") == OK {
        let path = get(get(panel, c"URL"), c"path");
        let text: *const c_char = if path.is_null() { null() } else { get(path, c"UTF8String").cast() };
        if !text.is_null() { chosen = Some(CStr::from_ptr(text).to_string_lossy().into_owned()); }
    }
    let _ = ask.tell.send(chosen);
}

/// 「システム設定」の、いちばん上の言語。Finder から開くと環境変数がないので、OS に聞く
pub fn language() -> String {
    const UTF8: u32 = 0x0800_0100;
    unsafe {
        let all = CFLocaleCopyPreferredLanguages();
        if all.is_null() { return String::new(); }
        let mut name = [0 as c_char; 64];
        let ok = CFArrayGetCount(all) > 0 && CFStringGetCString(CFArrayGetValueAtIndex(all, 0), name.as_mut_ptr(), name.len() as c_long, UTF8) != 0;
        CFRelease(all);
        if ok { CStr::from_ptr(name.as_ptr()).to_string_lossy().into_owned() } else { String::new() }
    }
}

const QUIT: &str = "quit";

/// 上のメニュー。コピーなどのキーは、メニューにないと効かない。
/// 標準の「終了」は、途中保存も終了コードも通さずに終わるので、窓を閉じるのと同じ流れにする
pub fn menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    Menu::with_items(app, &[
        &Submenu::with_items(app, "MergeBelay", true, &[
            &Item::about(app, Some(&tr!("MergeBelay について", "About MergeBelay")), None)?,
            &Item::separator(app)?,
            &Item::hide(app, Some(&tr!("MergeBelay を隠す", "Hide MergeBelay")))?,
            &Item::hide_others(app, Some(&tr!("ほかを隠す", "Hide Others")))?,
            &Item::separator(app)?,
            &MenuItem::with_id(app, QUIT, tr!("MergeBelay を終了", "Quit MergeBelay"), true, Some("Cmd+Q"))?,
        ])?,
        &Submenu::with_items(app, tr!("編集", "Edit"), true, &[
            &Item::undo(app, Some(&tr!("元に戻す", "Undo")))?,
            &Item::redo(app, Some(&tr!("やり直す", "Redo")))?,
            &Item::separator(app)?,
            &Item::cut(app, Some(&tr!("切り取り", "Cut")))?,
            &Item::copy(app, Some(&tr!("コピー", "Copy")))?,
            &Item::paste(app, Some(&tr!("貼り付け", "Paste")))?,
            &Item::select_all(app, Some(&tr!("すべて選択", "Select All")))?,
        ])?,
        &Submenu::with_items(app, tr!("ウインドウ", "Window"), true, &[
            &Item::minimize(app, Some(&tr!("しまう", "Minimize")))?,
            &Item::fullscreen(app, Some(&tr!("フルスクリーンにする", "Enter Full Screen")))?,
            &Item::separator(app)?,
            &Item::close_window(app, Some(&tr!("閉じる", "Close")))?,
        ])?,
    ])
}
pub fn on_menu(app: &AppHandle, event: tauri::menu::MenuEvent) {
    if event.id().as_ref() == QUIT { if let Some(w) = app.get_webview_window("main") { let _ = w.close(); } }
}
