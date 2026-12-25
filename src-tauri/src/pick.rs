//! 引数なしで開いた画面で選んだファイル。選ぶ窓を出し、引数にして開き直す

use crate::cli;
use std::{collections::HashMap, ffi::OsString, path::Path};

/// 保存先があればマージ、なければ比較の引数。開き直した先が断らないように、同じ読み方で確かめる
pub fn argv(files: &HashMap<String, String>) -> Result<Vec<OsString>, String> {
    let of = |k: &str| files.get(k).filter(|v| !v.is_empty());
    let mut out: Vec<String> = Vec::new();
    if of("merged").is_some() {
        for k in ["base", "local", "remote", "merged"] { if let Some(v) = of(k) { out.push(format!("--{k}={v}")); } }
    } else {
        out.push("--diff".into());
        for k in ["local", "remote"] { if let Some(v) = of(k) { out.push(format!("--{k}={v}")); } }
        if let (Some(a), Some(b)) = (of("local"), of("remote")) {
            out.push(format!("--name={}", title(Path::new(a), Path::new(b))));
        }
    }
    let out: Vec<OsString> = out.into_iter().map(OsString::from).collect();
    cli::parse(out.clone(), &[]).map(|_| out)
}

/// 比較の画面に出す名前。同じ名前なら、どちらがどちらか分かるようにフォルダ名も出す
fn title(left: &Path, right: &Path) -> String {
    let parts = if last(left, 1) == last(right, 1) { 2 } else { 1 };
    format!("{} → {}", last(left, parts), last(right, parts))
}

/// 後ろから n 個の名前
fn last(p: &Path, n: usize) -> String {
    let mut all: Vec<_> = p.components().rev().take(n).map(|c| c.as_os_str().to_string_lossy().into_owned()).collect();
    all.reverse();
    all.join("/")
}

#[cfg(windows)]
#[repr(C)]
struct Ofn {
    size: u32, owner: isize, instance: isize, filter: *const u16, custom: *mut u16, max_custom: u32, filter_index: u32,
    file: *mut u16, max_file: u32, file_title: *mut u16, max_file_title: u32, initial_dir: *const u16, title: *const u16,
    flags: u32, file_offset: u16, extension: u16, default_extension: *const u16, data: isize, hook: isize,
    template: *const u16, reserved: *const u16, reserved_size: u32, flags_ex: u32,
}

/// Windows の「開く」か「名前を付けて保存」の窓。やめたら None。部品を足さないように、OS の関数を直接呼ぶ
#[cfg(windows)]
pub fn choose(owner: isize, save: bool, title: String, name: String) -> Option<String> {
    #[link(name = "comdlg32")]
    extern "system" { fn GetOpenFileNameW(o: *mut Ofn) -> i32; fn GetSaveFileNameW(o: *mut Ofn) -> i32; }
    #[link(name = "ole32")]
    extern "system" { fn CoInitializeEx(reserved: isize, kind: u32) -> i32; fn CoUninitialize(); }
    const EXPLORER: u32 = 0x80000; const FILE_MUST_EXIST: u32 = 0x1000; const PATH_MUST_EXIST: u32 = 0x800;
    const NO_CHANGE_DIR: u32 = 0x8; const HIDE_READ_ONLY: u32 = 0x4; const OVERWRITE_PROMPT: u32 = 0x2;
    // 窓の中で動く部品(シェルの拡張)のために、専用のスレッドで COM を用意する
    std::thread::spawn(move || {
        let w = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
        let title = w(&title);
        let mut path = vec![0u16; 32768];
        for (to, from) in path.iter_mut().zip(name.encode_utf16().take(32767)) { *to = from; }
        // ほかの項目は、0 が「指定しない」
        let mut o: Ofn = unsafe { std::mem::zeroed() };
        o.size = std::mem::size_of::<Ofn>() as u32;
        o.owner = owner; o.title = title.as_ptr(); o.file = path.as_mut_ptr(); o.max_file = path.len() as u32;
        o.flags = EXPLORER | PATH_MUST_EXIST | NO_CHANGE_DIR | HIDE_READ_ONLY | if save { OVERWRITE_PROMPT } else { FILE_MUST_EXIST };
        let ok = unsafe {
            let com = CoInitializeEx(0, 2);
            let ok = if save { GetSaveFileNameW(&mut o) } else { GetOpenFileNameW(&mut o) };
            if com >= 0 { CoUninitialize(); }
            ok
        };
        (ok != 0).then(|| String::from_utf16_lossy(&path[..path.iter().position(|c| *c == 0).unwrap_or(0)]))
    }).join().ok().flatten()
}

#[cfg(test)]
mod tests {
    use super::*;
    fn files(pairs: &[(&str, &str)]) -> HashMap<String, String> { pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect() }
    fn text(f: &[(&str, &str)]) -> Vec<String> { argv(&files(f)).unwrap().into_iter().map(|a| a.into_string().unwrap()).collect() }

    #[test]
    fn 保存先がなければ比較に_あればマージにする() {
        assert_eq!(text(&[("local", "x/a.txt"), ("remote", "y/b.ts")]), ["--diff", "--local=x/a.txt", "--remote=y/b.ts", "--name=a.txt → b.ts"]);
        assert_eq!(text(&[("base", "o"), ("local", "l"), ("remote", "r"), ("merged", "m")]), ["--base=o", "--local=l", "--remote=r", "--merged=m"]);
        assert_eq!(text(&[("base", ""), ("local", "l"), ("remote", "r"), ("merged", "m")]), ["--local=l", "--remote=r", "--merged=m"]);
    }
    #[test]
    fn 足りなければ開かない() {
        assert!(argv(&files(&[("local", "l")])).is_err());
        assert!(argv(&files(&[("local", "l"), ("merged", "m")])).is_err());
    }
    #[test]
    fn 同じ名前なら_フォルダ名も出して区別する() {
        assert_eq!(title(Path::new("x/a.txt"), Path::new("y/b.ts")), "a.txt → b.ts");
        assert_eq!(title(Path::new("x/old/a.txt"), Path::new("x/new/a.txt")), "old/a.txt → new/a.txt");
    }
    #[cfg(windows)]
    #[test]
    fn 選ぶ窓に渡す構造体は_決まった大きさに合う() { assert_eq!(std::mem::size_of::<Ofn>(), if cfg!(target_pointer_width = "64") { 152 } else { 88 }); }
}
