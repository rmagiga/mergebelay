//! WebView2 の作業フォルダの割り当て
//!
//! 閉じた直後の作業フォルダは、終了処理が済むまで約5秒使えない。
//! `git mergetool` は続けて開くので、複数のフォルダを順に使って待ちを避ける。

use std::{fs::{self, File}, io::Write, path::{Path, PathBuf}};

const ROTATE: usize = 3;
const LIMIT: usize = 8;

/// 使い終わるまで lock を持ち続ける
pub struct Slot { pub dir: PathBuf, _lock: Option<File> }

pub fn take(root: &Path) -> Slot {
    let dir = |i: usize| root.join(format!("view-{i}"));
    let lock = |i: usize| root.join(format!("view-{i}.lock"));
    let _ = fs::create_dir_all(root);
    let hold = |i: usize| {
        let mut f = File::options().create(true).write(true).truncate(false).open(lock(i)).ok()?;
        f.try_lock().ok()?;
        // 書き込んだ時刻を、最後に使った時刻として使う
        let _ = f.set_len(0).and_then(|_| f.write_all(b"1")).and_then(|_| f.flush());
        Some(Slot { dir: dir(i), _lock: Some(f) })
    };
    let mut order: Vec<usize> = (0..ROTATE).collect();
    order.sort_by_key(|&i| fs::metadata(lock(i)).and_then(|m| m.modified()).ok());
    // 同時に4つ以上開いたときだけフォルダを増やし、上限を超えたら最初のものを共有する
    order.extend(ROTATE..LIMIT);
    order.into_iter().find_map(hold).unwrap_or_else(|| Slot { dir: dir(0), _lock: None })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{collections::HashSet, thread::sleep, time::Duration};
    fn name(s: &Slot) -> String { s.dir.file_name().unwrap().to_str().unwrap().into() }

    #[test]
    fn 続けて開くと順に使い_同時に開くと重ならない() {
        let root = std::env::temp_dir().join(format!("merge-slot-{}", std::process::id())); let _ = fs::remove_dir_all(&root);
        let used: Vec<String> = (0..6).map(|_| { let s = name(&take(&root)); sleep(Duration::from_millis(20)); s }).collect();
        assert_eq!(used[..3].iter().collect::<HashSet<_>>().len(), 3); assert_eq!(used[..3], used[3..]);
        let held: Vec<Slot> = (0..LIMIT).map(|_| take(&root)).collect();
        assert_eq!(held.iter().map(name).collect::<HashSet<_>>().len(), LIMIT);
        assert_eq!(name(&take(&root)), "view-0"); drop(held);
        fs::remove_dir_all(root).unwrap();
    }
}
