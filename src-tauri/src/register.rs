//! 開始画面からの、git への登録と解除。利用者がボタンを押したときだけ、git の全体設定を書き換える

use crate::{git, lang::tr};
use std::{collections::HashMap, ffi::OsString, process::Output};

const NAME: &str = "mergebelay";

/// 書き換える git の設定。アプリでは全体設定(--global)、テストではファイル
pub struct Config(pub Vec<OsString>);

/// 画面に見せる、今の登録の様子
#[derive(serde::Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct State {
    pub registered: bool,
    /// 登録が、このアプリの今の場所を指している
    pub here: bool,
    pub other_merge: Option<String>,
    pub other_diff: Option<String>,
    /// 登録で書き込む内容
    pub lines: Vec<String>,
}

/// 登録で書き込むもの。cmd は git が sh で動かすので、場所は引用符で囲む
fn entries(exe: &str) -> Vec<(&'static str, String)> {
    // Windows のほかでは、\ も名前に使える文字
    let exe = if cfg!(windows) { exe.replace('\\', "/") } else { exe.into() };
    let exe = format!("'{}'", exe.replace('\'', r"'\''"));
    vec![
        ("mergetool.mergebelay.cmd", format!(r#"{exe} --base="$BASE" --local="$LOCAL" --remote="$REMOTE" --merged="$MERGED""#)),
        ("mergetool.mergebelay.trustExitCode", "true".into()),
        ("mergetool.mergebelay.hideResolved", "false".into()),
        ("difftool.mergebelay.cmd", format!(r#"{exe} --diff --local="$LOCAL" --remote="$REMOTE" --name="$MERGED""#)),
        ("merge.tool", NAME.into()),
        ("diff.tool", NAME.into()),
        ("mergetool.keepBackup", "false".into()),
        ("mergetool.prompt", "false".into()),
        ("difftool.prompt", "false".into()),
    ]
}
/// このアプリだけの節にない指定は、解除で戻せるように、登録の前の値を覚えておく
fn shared(key: &str) -> bool { !key.contains(".mergebelay.") }
fn saved(key: &str) -> String { format!("mergebelay.{}", key.replace('.', "-")) }

impl Config {
    fn run(&self, args: &[&str]) -> Result<Output, String> {
        // 理由の文を読み分けるので、git の言葉を固定する
        git::command(&std::env::temp_dir()).env("LC_ALL", "C").arg("config").args(&self.0).args(args).output().map_err(|e| format!("{}: {e}", tr!("git を実行できません", "Cannot run git")))
    }
    /// git config は、指定がないと 1、消すものがないと 5 で終わる
    fn check(&self, args: &[&str], none: i32) -> Result<Option<String>, String> {
        let o = self.run(args)?;
        match o.status.code() {
            Some(0) => Ok(Some(String::from_utf8_lossy(&o.stdout).trim_end_matches(['\r', '\n']).to_string())),
            Some(c) if c == none => Ok(None),
            _ => Err(String::from_utf8_lossy(&o.stderr).trim().to_string()),
        }
    }
    /// 1回の起動でまとめて読む。名前は、git が節と項目を小文字にして返すので、小文字で引く
    fn all(&self) -> Result<HashMap<String, String>, String> {
        let o = self.run(&["--list", "-z"])?;
        if !o.status.success() {
            let why = String::from_utf8_lossy(&o.stderr).trim().to_string();
            // 設定のファイルがまだないのは、何も指定していないのと同じ
            return if why.contains("No such file") { Ok(HashMap::new()) } else { Err(why) };
        }
        Ok(String::from_utf8_lossy(&o.stdout).split_terminator('\0').map(|e| { let (k, v) = e.split_once('\n').unwrap_or((e, "")); (k.to_lowercase(), v.to_string()) }).collect())
    }
    #[cfg(test)]
    pub fn get(&self, key: &str) -> Result<Option<String>, String> { Ok(self.all()?.remove(&key.to_lowercase())) }
    pub fn set(&self, key: &str, value: &str) -> Result<(), String> { self.check(&["--replace-all", key, value], 0).map(drop) }
    fn unset(&self, key: &str) -> Result<(), String> { self.check(&["--unset-all", key], 5).map(drop) }

    pub fn state(&self, exe: &str) -> Result<State, String> {
        let entries = entries(exe);
        let now = self.all()?;
        let of = |key: &str| now.get(&key.to_lowercase());
        let cmd = of(entries[0].0);
        let other = |key| of(key).filter(|v| *v != NAME).cloned();
        Ok(State {
            registered: cmd.is_some(),
            here: cmd == Some(&entries[0].1),
            other_merge: other("merge.tool"),
            other_diff: other("diff.tool"),
            lines: entries.iter().map(|(k, v)| format!("{k} = {v}")).collect(),
        })
    }
    pub fn add(&self, exe: &str) -> Result<(), String> {
        // macOS は、受け取ったままの場所で開いたアプリを、開くたびに変わる場所へ移して動かす
        if exe.contains("/AppTranslocation/") { return Err(tr!("先に MergeBelay.app を「アプリケーション」フォルダへ移してから、開き直してください", "Move MergeBelay.app to the Applications folder first, then open it again")); }
        let entries = entries(exe);
        let now = self.all()?;
        let of = |key: &str| now.get(&key.to_lowercase());
        let first = of(entries[0].0).is_none();
        for (key, value) in &entries {
            if shared(key) {
                match of(key) {
                    Some(v) if first || v != value => self.set(&saved(key), v)?,
                    Some(_) => {}
                    None if of(&saved(key)).is_some() => self.unset(&saved(key))?,
                    None => {}
                }
            }
            self.set(key, value)?;
        }
        Ok(())
    }
    pub fn remove(&self) -> Result<(), String> {
        let now = self.all()?;
        let of = |key: &str| now.get(&key.to_lowercase());
        for (key, value) in entries("") {
            // 登録の後で利用者が変えた指定は、そのままにする
            if shared(key) && of(key) == Some(&value) {
                match of(&saved(key)) { Some(v) => self.set(key, v)?, None => self.unset(key)? }
            } else if !shared(key) && of(key).is_some() {
                self.unset(key)?;
            }
        }
        // 空になった節の見出しを残さない
        for section in ["mergebelay", "mergetool.mergebelay", "difftool.mergebelay"] { let _ = self.run(&["--remove-section", section]); }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{fs, path::PathBuf, process::Command};

    struct Temp(PathBuf);
    impl Drop for Temp { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }
    impl Temp {
        fn new(name: &str) -> Temp { let d = std::env::temp_dir().join(format!("mergebelay-register-{name}-{}", std::process::id())); let _ = fs::remove_dir_all(&d); fs::create_dir_all(&d).unwrap(); Temp(d) }
        /// 本物の全体設定には触れず、このファイルを全体設定の代わりにする
        fn config(&self, text: &str) -> Config { let f = self.0.join("gitconfig"); fs::write(&f, text).unwrap(); Config(vec!["--file".into(), f.into()]) }
    }
    const EXE: &str = if cfg!(windows) { r"C:\Tools\mergebelay\mergebelay.exe" } else { "/opt/tools/mergebelay" };

    #[test]
    fn 登録すると_マージと差分の道具になる() {
        let t = Temp::new("add"); let c = t.config("[user]\n\tname = a\n");
        assert!(!c.state(EXE).unwrap().registered);
        c.add(EXE).unwrap();
        let s = c.state(EXE).unwrap();
        assert!(s.registered && s.here);
        assert_eq!(c.get("merge.tool").unwrap().as_deref(), Some("mergebelay"));
        assert_eq!(c.get("diff.tool").unwrap().as_deref(), Some("mergebelay"));
        assert_eq!(c.get("mergetool.mergebelay.cmd").unwrap().unwrap(), format!(r#"'{}' --base="$BASE" --local="$LOCAL" --remote="$REMOTE" --merged="$MERGED""#, EXE.replace('\\', "/")));
        assert!(!c.state(r"D:\other\mergebelay.exe").unwrap().here);
    }

    #[test]
    fn macos_が一時的に移した場所は_登録しない() {
        let t = Temp::new("moved"); let c = t.config("");
        assert!(c.add("/private/var/folders/x/AppTranslocation/1-2/d/MergeBelay.app/Contents/MacOS/mergebelay").is_err());
        assert!(!c.state(EXE).unwrap().registered);
    }

    #[test]
    fn 全体設定がまだない利用者も_登録できる() {
        let t = Temp::new("none"); let c = Config(vec!["--file".into(), t.0.join("gitconfig").into()]);
        assert!(!c.state(EXE).unwrap().registered);
        c.add(EXE).unwrap();
        assert!(c.state(EXE).unwrap().here);
    }

    #[test]
    fn 解除すると_登録の前に戻る() {
        let t = Temp::new("remove"); let c = t.config("[user]\n\tname = a\n[merge]\n\ttool = kdiff3\n[mergetool]\n\tkeepBackup = false\n\tprompt = true\n");
        assert_eq!(c.state(EXE).unwrap().other_merge.as_deref(), Some("kdiff3"));
        // 2回登録しても、覚えた値は上書きしない
        c.add(EXE).unwrap(); c.add(EXE).unwrap(); c.remove().unwrap();
        for (k, v) in [("user.name", Some("a")), ("merge.tool", Some("kdiff3")), ("mergetool.keepBackup", Some("false")), ("mergetool.prompt", Some("true")), ("diff.tool", None), ("difftool.prompt", None), ("mergetool.mergebelay.cmd", None)] {
            assert_eq!(c.get(k).unwrap().as_deref(), v, "{k}");
        }
        assert!(!fs::read_to_string(t.0.join("gitconfig")).unwrap().contains("mergebelay"));
    }

    #[test]
    fn 登録の後で変えた指定は_解除しても残す() {
        let t = Temp::new("changed"); let c = t.config("");
        c.add(EXE).unwrap(); c.set("merge.tool", "meld").unwrap(); c.remove().unwrap();
        assert_eq!(c.get("merge.tool").unwrap().as_deref(), Some("meld"));
    }

    #[test]
    fn 空白や引用符を含む場所でも_git_mergetool_が呼べる() {
        let t = Temp::new("path"); let c = t.config("[user]\n\tname = a\n\temail = a@example.com\n");
        let dir = t.0.join(if cfg!(windows) { "it's a $dir" } else { r"it's a $dir\x" }); fs::create_dir_all(&dir).unwrap();
        let fake = dir.join("fake tool");
        fs::write(&fake, "#!/bin/sh\nfor a in \"$@\"; do case $a in --merged=*) echo ok > \"${a#--merged=}\";; esac; done\n").unwrap();
        #[cfg(unix)]
        { use std::os::unix::fs::PermissionsExt; fs::set_permissions(&fake, fs::Permissions::from_mode(0o755)).unwrap(); }
        c.add(fake.to_str().unwrap()).unwrap();
        let repo = t.0.join("repo"); fs::create_dir_all(&repo).unwrap();
        let git = |a: &[&str]| Command::new("git").args(a).current_dir(&repo).env("GIT_CONFIG_GLOBAL", t.0.join("gitconfig")).env("GIT_CONFIG_NOSYSTEM", "1").env_remove("GIT_DIR").output().unwrap().status.success();
        let put = |s: &str| fs::write(repo.join("f.txt"), s).unwrap();
        assert!(git(&["init", "-q", "-b", "main"])); put("a\n"); assert!(git(&["add", "."]) && git(&["commit", "-qm", "a"]) && git(&["switch", "-qc", "x"]));
        put("b\n"); assert!(git(&["commit", "-qam", "b"]) && git(&["switch", "-q", "main"])); put("c\n"); assert!(git(&["commit", "-qam", "c"]));
        assert!(!git(&["merge", "x"]));
        assert!(git(&["mergetool"]));
        assert_eq!(fs::read_to_string(repo.join("f.txt")).unwrap().trim(), "ok");
    }
}
