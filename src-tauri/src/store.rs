//! 途中で失敗しても元のファイルを壊さない保存

use crate::lang::tr;
use std::{fs, io::{self, Write}, path::{Path, PathBuf}};

/// 同じフォルダに書き切ってから入れ替える
pub fn write(path: &Path, data: &[u8]) -> io::Result<()> {
    // リンクの場合は、リンクそのものではなく指す先を書き換える
    let path = if path.exists() { fs::canonicalize(path)? } else { path.to_path_buf() };
    let name = path.file_name().ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, tr!("出力先がファイルではありません", "The output is not a file")))?;
    if path.is_dir() { return Err(io::Error::new(io::ErrorKind::InvalidInput, tr!("出力先がフォルダです", "The output is a folder"))); }
    let tmp: PathBuf = path.with_file_name(format!(".{}.{}.tmp", name.to_string_lossy(), std::process::id()));
    let done = (|| {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(data)?;
        f.sync_all()?;
        drop(f);
        replace(&tmp, &path)
    })();
    if done.is_err() { let _ = fs::remove_file(&tmp); }
    done
}

/// 開いたときの中身 seen と今の中身が同じときだけ書く。書いたら true。None はファイルがないこと
pub fn write_if_same(path: &Path, data: &[u8], seen: Option<&[u8]>) -> io::Result<bool> {
    if fs::read(path).ok().as_deref() != seen { return Ok(false); }
    write(path, data).map(|_| true)
}

fn read_only() -> io::Error { io::Error::new(io::ErrorKind::PermissionDenied, tr!("出力先が読み取り専用です", "The output file is read-only")) }

#[cfg(windows)]
fn replace(tmp: &Path, path: &Path) -> io::Result<()> {
    use std::{ffi::c_void, os::windows::ffi::OsStrExt, ptr::null};
    #[link(name = "kernel32")]
    extern "system" { fn ReplaceFileW(to: *const u16, from: *const u16, backup: *const u16, flags: u32, a: *const c_void, b: *const c_void) -> i32; }
    if !path.exists() { return fs::rename(tmp, path); }
    if fs::metadata(path)?.permissions().readonly() { return Err(read_only()); }
    let w = |p: &Path| p.as_os_str().encode_wide().chain([0]).collect::<Vec<u16>>();
    // 名前の変更と違い、元のファイルのアクセス権を引き継ぐ
    if unsafe { ReplaceFileW(w(path).as_ptr(), w(tmp).as_ptr(), null(), 0, null(), null()) } != 0 { return Ok(()); }
    fs::rename(tmp, path)
}

#[cfg(not(windows))]
fn replace(tmp: &Path, path: &Path) -> io::Result<()> {
    if let Ok(m) = fs::metadata(path) {
        // 名前の変更は、読み取り専用のファイルでも通ってしまう
        if m.permissions().readonly() { return Err(read_only()); }
        fs::set_permissions(tmp, m.permissions())?;
    }
    fs::rename(tmp, path)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn dir(n: &str) -> PathBuf { let d = std::env::temp_dir().join(format!("merge-store-{}-{n}", std::process::id())); let _ = fs::remove_dir_all(&d); fs::create_dir_all(&d).unwrap(); d }
    fn names(d: &Path) -> Vec<String> { let mut v: Vec<_> = fs::read_dir(d).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect(); v.sort(); v }

    #[test]
    fn 新しく作り_上書きする() {
        let d = dir("ok"); let p = d.join("表 a.txt");
        write(&p, b"1").unwrap(); write(&p, b"22").unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"22"); assert_eq!(names(&d), ["表 a.txt"]);
        fs::remove_dir_all(d).unwrap();
    }
    #[test]
    fn 開いた後に変わっていたら書かない() {
        let d = dir("seen"); let p = d.join("a.txt"); fs::write(&p, b"1").unwrap();
        fs::write(&p, b"x").unwrap(); assert!(!write_if_same(&p, b"2", Some(b"1")).unwrap()); assert_eq!(fs::read(&p).unwrap(), b"x");
        assert!(write_if_same(&p, b"2", Some(b"x")).unwrap()); assert_eq!(fs::read(&p).unwrap(), b"2");
        // 消えた場合と、なかったファイルができた場合も、変わったとみなす
        assert!(!write_if_same(&p, b"3", None).unwrap()); fs::remove_file(&p).unwrap(); assert!(!write_if_same(&p, b"3", Some(b"2")).unwrap()); assert!(write_if_same(&p, b"3", None).unwrap());
        fs::remove_dir_all(d).unwrap();
    }
    #[test]
    fn 書けないときは元のまま残し_書きかけを消す() {
        let d = dir("ng"); let p = d.join("a.txt"); fs::write(&p, b"keep").unwrap();
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            // ほかのアプリが開いていて、入れ替えられない状態
            let held = fs::OpenOptions::new().read(true).share_mode(1).open(&p).unwrap();
            assert!(write(&p, b"new").is_err()); drop(held);
        }
        let mut a = fs::metadata(&p).unwrap().permissions(); a.set_readonly(true); fs::set_permissions(&p, a.clone()).unwrap();
        assert!(write(&p, b"new").is_err());
        #[allow(clippy::permissions_set_readonly_false)]
        a.set_readonly(false); fs::set_permissions(&p, a).unwrap();
        assert!(write(&d, b"new").is_err()); assert!(write(&d.join("none").join("a.txt"), b"new").is_err());
        assert_eq!(fs::read(&p).unwrap(), b"keep"); assert_eq!(names(&d), ["a.txt"]);
        fs::remove_dir_all(d).unwrap();
    }
}
