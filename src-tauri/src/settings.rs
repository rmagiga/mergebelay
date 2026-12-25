//! 画面の設定。作業フォルダは開くたびに変わるので、その外の、利用者ごとの1つのファイルに置く

use std::{collections::BTreeMap, fs::{self, File}, io, path::PathBuf};

pub type Values = BTreeMap<String, String>;
pub struct Settings { dir: PathBuf }

impl Settings {
    pub fn new(dir: PathBuf) -> Self { Settings { dir } }
    /// ほかの窓が書き換えている間は待つ。返したものを持っている間だけ効く
    fn lock(&self) -> io::Result<File> {
        fs::create_dir_all(&self.dir)?;
        let f = File::options().create(true).write(true).truncate(false).open(self.dir.join("settings.lock"))?;
        f.lock()?;
        Ok(f)
    }
    fn load(&self) -> io::Result<Values> {
        match fs::read(self.file()) {
            // 壊れていれば、何も選んでいないものとして扱う
            Ok(b) => Ok(serde_json::from_slice(&b).unwrap_or_default()),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Values::new()),
            Err(e) => Err(e),
        }
    }
    fn file(&self) -> PathBuf { self.dir.join("settings.json") }

    pub fn read(&self) -> io::Result<Values> { let _held = self.lock(); self.load() }
    /// 今のファイルを読み直して1つだけ変える。ほかの窓が変えた設定を消さないため
    pub fn write(&self, key: &str, value: &str) -> io::Result<()> {
        let _held = self.lock()?;
        let mut all = self.load()?;
        all.insert(key.into(), value.into());
        crate::store::write(&self.file(), &serde_json::to_vec_pretty(&all)?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn dir(n: &str) -> PathBuf { let d = std::env::temp_dir().join(format!("merge-settings-{}-{n}", std::process::id())); let _ = fs::remove_dir_all(&d); d }
    fn pairs(x: &[(&str, &str)]) -> Values { x.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect() }

    #[test]
    fn 書いた設定を_別の窓からも読める() {
        let d = dir("share"); let (a, b) = (Settings::new(d.clone()), Settings::new(d.clone()));
        assert_eq!(a.read().unwrap(), pairs(&[]));
        a.write("code-font", "18").unwrap(); b.write("skip", "^\"日付\"").unwrap(); a.write("code-font", "16").unwrap();
        // 先に開いた窓が書いても、後から開いた窓の設定を消さない
        assert_eq!(Settings::new(d.clone()).read().unwrap(), pairs(&[("code-font", "16"), ("skip", "^\"日付\"")]));
        fs::remove_dir_all(d).unwrap();
    }
    #[test]
    fn 同時に書いても_どれも残る() {
        let d = dir("many");
        std::thread::scope(|s| for i in 0..8 { let d = d.clone(); s.spawn(move || Settings::new(d).write(&format!("k{i}"), "1").unwrap()); });
        assert_eq!(Settings::new(d.clone()).read().unwrap().len(), 8);
        fs::remove_dir_all(d).unwrap();
    }
    #[test]
    fn 壊れていれば標準に戻し_書き直せる() {
        let d = dir("broken"); let x = Settings::new(d.clone()); fs::create_dir_all(&d).unwrap();
        for bad in [&b"{\"a\":"[..], b"[1]", b"", b"\xff"] {
            fs::write(d.join("settings.json"), bad).unwrap(); assert_eq!(x.read().unwrap(), pairs(&[]));
            x.write("a", "1").unwrap(); assert_eq!(x.read().unwrap(), pairs(&[("a", "1")]));
        }
        fs::remove_dir_all(d).unwrap();
    }
}
