//! Linux の画面の部品(GTK)を直接呼ぶ所。GTK は Tauri が使うもので、新しい部品は足さない

use std::{ffi::{c_char, c_int, c_uint, c_ulong, c_void, CStr, CString}, ptr::null, sync::mpsc::{channel, Sender}};

type Ptr = *mut c_void;
#[repr(C)]
struct List { data: Ptr, next: *mut List, prev: *mut List }

#[link(name = "gtk-3")]
extern "C" {
    fn gtk_window_list_toplevels() -> *mut List;
    fn gtk_widget_get_visible(w: Ptr) -> c_int;
    fn gtk_window_get_window_type(w: Ptr) -> c_int;
    fn gtk_file_chooser_native_new(title: *const c_char, parent: Ptr, action: c_int, accept: *const c_char, cancel: *const c_char) -> Ptr;
    fn gtk_file_chooser_set_do_overwrite_confirmation(c: Ptr, on: c_int);
    fn gtk_file_chooser_set_current_name(c: Ptr, name: *const c_char);
    fn gtk_file_chooser_get_filename(c: Ptr) -> *mut c_char;
    fn gtk_native_dialog_set_modal(d: Ptr, on: c_int);
    fn gtk_native_dialog_show(d: Ptr);
    fn gtk_native_dialog_destroy(d: Ptr);
}
#[link(name = "gobject-2.0")]
extern "C" {
    fn g_signal_connect_data(on: Ptr, signal: *const c_char, run: unsafe extern "C" fn(Ptr, c_int, Ptr), data: Ptr, destroy: *const c_void, flags: c_uint) -> c_ulong;
    fn g_object_unref(o: Ptr);
}
#[link(name = "glib-2.0")]
extern "C" {
    fn g_list_free(l: *mut List);
    fn g_free(p: Ptr);
}

/// 画面を出せる環境か。確かめずに進むと、理由が分かりにくいまま落ちる
pub fn has_display() -> bool { ["WAYLAND_DISPLAY", "DISPLAY", "GDK_BACKEND"].iter().any(|k| std::env::var_os(k).is_some_and(|v| !v.is_empty())) }

/// 「開く」か「名前を付けて保存」の窓。やめたら None。窓は画面のスレッドで出し、選ばれるまでここで待つ
pub fn choose(window: &tauri::WebviewWindow, save: bool, title: String, name: String) -> Option<String> {
    let (tell, answer) = channel();
    window.run_on_main_thread(move || unsafe { show(save, &title, &name, tell) }).ok()?;
    answer.recv().ok().flatten()
}

unsafe fn show(save: bool, title: &str, name: &str, tell: Sender<Option<String>>) {
    let c = |s: &str| CString::new(s).unwrap_or_default();
    // 0 は「開く」、1 は「保存」。ボタンの言葉は GTK に任せる
    let d = gtk_file_chooser_native_new(c(title).as_ptr(), parent(), save as c_int, null(), null());
    if save {
        gtk_file_chooser_set_do_overwrite_confirmation(d, 1);
        gtk_file_chooser_set_current_name(d, c(name).as_ptr());
    }
    gtk_native_dialog_set_modal(d, 1);
    g_signal_connect_data(d, c"response".as_ptr(), chosen, Box::into_raw(Box::new(tell)).cast(), null(), 0);
    gtk_native_dialog_show(d);
}

/// 応答は1回だけ届く
unsafe extern "C" fn chosen(d: Ptr, response: c_int, data: Ptr) {
    const ACCEPT: c_int = -3;
    let tell = Box::from_raw(data.cast::<Sender<Option<String>>>());
    let file = if response == ACCEPT { gtk_file_chooser_get_filename(d) } else { std::ptr::null_mut() };
    let _ = tell.send((!file.is_null()).then(|| CStr::from_ptr(file).to_string_lossy().into_owned()));
    g_free(file.cast());
    gtk_native_dialog_destroy(d);
    g_object_unref(d);
}

/// 窓は1つしか開かないので、見えている普通の窓を親にする
unsafe fn parent() -> Ptr {
    let all = gtk_window_list_toplevels();
    let (mut at, mut found) = (all, std::ptr::null_mut());
    while !at.is_null() {
        let w = (*at).data;
        if gtk_widget_get_visible(w) != 0 && gtk_window_get_window_type(w) == 0 { found = w; break; }
        at = (*at).next;
    }
    g_list_free(all);
    found
}
