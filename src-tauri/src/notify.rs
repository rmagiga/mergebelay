//! 画面を開けないときの知らせ方

/// 端末から呼ばれたら端末に書き、エクスプローラーなどから開かれたら窓で知らせる
pub fn say(message: &str, error: bool) {
    #[cfg(windows)]
    if !attach() { return dialog(message, error); }
    if error { eprintln!("{message}") } else { println!("{message}") }
}

/// 画面のアプリは端末につながっていないので、呼び出し元の端末に出せるようにする
#[cfg(windows)]
fn attach() -> bool {
    #[link(name = "kernel32")]
    extern "system" { fn GetStdHandle(n: u32) -> isize; fn AttachConsole(pid: u32) -> i32; }
    // 出力先(パイプなど)が渡されているときは、そのまま使う
    unsafe { !matches!(GetStdHandle(-12i32 as u32), 0 | -1) || AttachConsole(u32::MAX) != 0 }
}

#[cfg(windows)]
fn dialog(message: &str, error: bool) {
    #[link(name = "user32")]
    extern "system" { fn MessageBoxW(w: isize, text: *const u16, title: *const u16, kind: u32) -> i32; }
    let w = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    unsafe { MessageBoxW(0, w(message).as_ptr(), w("MergeBelay").as_ptr(), if error { 0x10 } else { 0x40 }); }
}
