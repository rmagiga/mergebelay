//! 比較の画面で直せるのは、右側だけ。直しても残らないものと、書けないものは断る

use std::{fs, path::Path};

/// 直せないときの理由。直せるなら None
pub fn blocked(path: &Path) -> Option<&'static str> {
    // git は、コミットの中身を git-blob-* の一時フォルダに書き出して渡す。反対側がないときは /dev/null
    if path.components().any(|c| c.as_os_str().to_string_lossy().starts_with("git-blob-")) { return Some("temp"); }
    match fs::metadata(path) {
        Ok(m) if m.is_file() => m.permissions().readonly().then_some("readonly"),
        _ => Some("temp"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 作業中のファイルは直せて_一時ファイルと読み取り専用は直せない() {
        let d = std::env::temp_dir().join(format!("merge-right-{}", std::process::id())); let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join("git-blob-b123")).unwrap();
        let (work, blob) = (d.join("a.txt"), d.join("git-blob-b123").join("a.txt"));
        fs::write(&work, "1").unwrap(); fs::write(&blob, "1").unwrap();
        assert_eq!(blocked(&work), None);
        assert_eq!(blocked(&blob), Some("temp"));
        assert_eq!(blocked(Path::new("/dev/null")), Some("temp"));
        assert_eq!(blocked(&d), Some("temp"));
        let mut p = fs::metadata(&work).unwrap().permissions(); p.set_readonly(true); fs::set_permissions(&work, p.clone()).unwrap();
        assert_eq!(blocked(&work), Some("readonly"));
        #[allow(clippy::permissions_set_readonly_false)]
        p.set_readonly(false);
        fs::set_permissions(&work, p).unwrap(); fs::remove_dir_all(d).unwrap();
    }
}
