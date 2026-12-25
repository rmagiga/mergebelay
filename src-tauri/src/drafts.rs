//! 途中保存の置き場所。コードの中身を含むので、リポジトリの中ではなく、利用者ごとのフォルダに置く

use crate::lang::tr;
use std::{fs, io, path::{Path, PathBuf}, time::{Duration, SystemTime, UNIX_EPOCH}};

/// これより古い途中保存は、起動したときに消す
pub const KEEP: Duration = Duration::from_secs(14 * 24 * 60 * 60);

pub struct Drafts { dir: PathBuf, key: String }

#[derive(serde::Serialize, Debug, PartialEq)]
pub struct Found {
    /// 元のファイルが同じ途中保存の中身
    pub text: Option<String>,
    /// 元のファイルが変わったため使えない途中保存のうち、いちばん新しいものの時刻(ミリ秒)
    pub older: Option<u64>,
}

/// 版が変わっても同じ値になるように、自前で計算する(FNV-1a)
fn hash(s: &str) -> u64 { s.bytes().fold(0xcbf29ce484222325, |h, b| (h ^ b as u64).wrapping_mul(0x100000001b3)) }

fn bad(m: String) -> io::Error { io::Error::new(io::ErrorKind::InvalidInput, m) }

impl Drafts {
    pub fn new(dir: PathBuf, merged: &Path) -> Self {
        let full = std::path::absolute(merged).unwrap_or_else(|_| merged.into()).to_string_lossy().into_owned();
        let full = if cfg!(windows) { full.to_lowercase() } else { full };
        Drafts { dir, key: format!("{:016x}", hash(&full)) }
    }
    /// inputs は画面側が求めた、元の3ファイルの指紋
    fn file(&self, inputs: &str) -> io::Result<PathBuf> {
        if inputs.len() != 64 || !inputs.bytes().all(|c| c.is_ascii_hexdigit()) { return Err(bad(tr!("途中保存の名前が正しくありません", "The name of the saved progress is not valid"))); }
        Ok(self.dir.join(format!("{}-{inputs}.json", self.key)))
    }
    /// このファイルの途中保存をすべて挙げる
    fn mine(&self) -> Vec<PathBuf> {
        let head = format!("{}-", self.key);
        fs::read_dir(&self.dir).into_iter().flatten().flatten().filter(|e| { let n = e.file_name(); let n = n.to_string_lossy(); n.starts_with(&head) && n.ends_with(".json") }).map(|e| e.path()).collect()
    }
    pub fn find(&self, inputs: &str) -> io::Result<Found> {
        let file = self.file(inputs)?;
        let older = self.mine().into_iter().filter(|p| *p != file).filter_map(|p| fs::metadata(p).ok()?.modified().ok()?.duration_since(UNIX_EPOCH).ok()).max().map(|d| d.as_millis() as u64);
        match fs::read_to_string(&file) {
            Ok(t) => Ok(Found { text: Some(t), older }),
            Err(e) if matches!(e.kind(), io::ErrorKind::NotFound | io::ErrorKind::InvalidData) => Ok(Found { text: None, older }),
            Err(e) => Err(e),
        }
    }
    pub fn write(&self, inputs: &str, text: &str) -> io::Result<()> {
        let file = self.file(inputs)?;
        fs::create_dir_all(&self.dir)?;
        crate::store::write(&file, text.as_bytes())
    }
    /// keep を渡すと、それだけを残す
    pub fn clear(&self, keep: Option<&str>) -> io::Result<()> {
        let keep = keep.map(|k| self.file(k)).transpose()?;
        for p in self.mine() { if Some(&p) != keep.as_ref() { fs::remove_file(p)?; } }
        Ok(())
    }
}

/// 期限を過ぎた途中保存を消す。自分が作る名前のファイルだけを対象にする
pub fn sweep(dir: &Path, now: SystemTime) {
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        let n = e.file_name(); let n = n.to_string_lossy();
        // 書きかけは「.名前.番号.tmp」という名前になる
        let body = match n.strip_prefix('.') { Some(t) if t.ends_with(".tmp") => t.split(".json.").next().unwrap_or_default(), None => n.strip_suffix(".json").unwrap_or_default(), _ => continue };
        let ours = body.len() == 81 && body.bytes().enumerate().all(|(i, c)| if i == 16 { c == b'-' } else { c.is_ascii_hexdigit() });
        let old = e.metadata().and_then(|m| m.modified()).is_ok_and(|t| now.duration_since(t).is_ok_and(|d| d > KEEP));
        if ours && old { let _ = fs::remove_file(e.path()); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn dir(n: &str) -> PathBuf { let d = std::env::temp_dir().join(format!("merge-drafts-{}-{n}", std::process::id())); let _ = fs::remove_dir_all(&d); d }
    fn count(d: &Path) -> usize { fs::read_dir(d).map(|x| x.count()).unwrap_or(0) }
    const A: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const B: &str = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

    #[test]
    fn 同じ元のファイルのときだけ読み_違えば時刻を知らせる() {
        let d = dir("find"); let x = Drafts::new(d.clone(), Path::new("a.txt")); let y = Drafts::new(d.clone(), Path::new("b.txt"));
        assert_eq!(x.find(A).unwrap(), Found { text: None, older: None });
        x.write(A, "一").unwrap(); x.write(A, "二").unwrap();
        assert_eq!(x.find(A).unwrap(), Found { text: Some("二".into()), older: None });
        let f = x.find(B).unwrap(); assert!(f.text.is_none() && f.older.is_some());
        assert_eq!(y.find(A).unwrap(), Found { text: None, older: None });
        if cfg!(windows) { assert!(Drafts::new(d.clone(), Path::new("A.TXT")).find(A).unwrap().text.is_some()); }
        fs::remove_dir_all(d).unwrap();
    }
    #[test]
    fn 消すのはこのファイルの途中保存だけ() {
        let d = dir("clear"); let x = Drafts::new(d.clone(), Path::new("a.txt")); let y = Drafts::new(d.clone(), Path::new("b.txt"));
        for k in [A, B] { x.write(k, "x").unwrap(); } y.write(A, "y").unwrap();
        x.clear(Some(A)).unwrap(); assert!(x.find(A).unwrap().text.is_some() && x.find(B).unwrap().text.is_none()); assert_eq!(count(&d), 2);
        x.clear(None).unwrap(); assert_eq!(count(&d), 1); assert_eq!(y.find(A).unwrap().text.as_deref(), Some("y"));
        fs::remove_dir_all(&d).unwrap(); x.clear(None).unwrap();
    }
    #[test]
    fn 名前に使えない指紋は断る() {
        let d = dir("bad"); let x = Drafts::new(d.clone(), Path::new("a.txt"));
        for k in ["", "../../x", &A[1..], &format!("{}/", &A[1..])] { assert!(x.write(k, "x").is_err() && x.find(k).is_err() && x.clear(Some(k)).is_err()); }
        assert_eq!(count(&d), 0);
    }
    #[test]
    fn 期限を過ぎた途中保存だけを消す() {
        let d = dir("sweep"); let x = Drafts::new(d.clone(), Path::new("a.txt")); x.write(A, "x").unwrap();
        let name = fs::read_dir(&d).unwrap().next().unwrap().unwrap().file_name().into_string().unwrap();
        fs::write(d.join(format!(".{name}.12.tmp")), "書きかけ").unwrap(); for n in ["memo.json", "memo.txt", ".memo.tmp"] { fs::write(d.join(n), "他人のファイル").unwrap(); }
        let now = SystemTime::now(); sweep(&d, now + KEEP - Duration::from_secs(60)); assert_eq!(count(&d), 5);
        sweep(&d, now + KEEP + Duration::from_secs(60)); assert_eq!(count(&d), 3); assert!(d.join("memo.json").exists());
        fs::remove_dir_all(d).unwrap();
    }
}
