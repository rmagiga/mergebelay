//! 左右の名前と変更理由のために、git の状態を読む。書き込みはしない。
//! git の命令を呼ぶのは、利用者が変更理由を開いたときの log と、開いた後に未解決のファイルを調べるときだけ

use std::{collections::{BTreeMap, BTreeSet}, fs, path::{Path, PathBuf}, process::{Command, Stdio}};

/// 意味の解釈は画面側(core/context.ts)で行う
#[derive(serde::Serialize, Default, Clone, Debug)]
pub struct Raw {
    /// git のフォルダにあるファイルの中身。ないファイルは入れない
    pub files: BTreeMap<String, String>,
    /// コミットを指すブランチやタグの名前
    pub names: BTreeMap<String, Vec<String>>,
}

const FILES: [&str; 14] = [
    "HEAD", "MERGE_HEAD", "MERGE_MSG", "CHERRY_PICK_HEAD", "REVERT_HEAD", "REBASE_HEAD",
    "rebase-merge/head-name", "rebase-merge/onto", "rebase-merge/message",
    "rebase-apply/head-name", "rebase-apply/onto", "rebase-apply/rebasing", "rebase-apply/applying", "rebase-apply/final-commit",
];

fn git_dir(file: &Path) -> Option<PathBuf> {
    if let Some(d) = std::env::var_os("GIT_DIR").filter(|d| !d.is_empty()) { return Some(d.into()); }
    let full = std::path::absolute(file).ok()?;
    for d in full.ancestors().skip(1) {
        let g = d.join(".git");
        if g.is_dir() { return Some(g); }
        // worktree やサブモジュールでは、実際の場所を書いたファイルになっている
        if let Ok(t) = fs::read_to_string(&g) { return t.trim().strip_prefix("gitdir: ").map(|p| d.join(p)); }
    }
    None
}

pub fn read(merged: &Path) -> Raw {
    let Some(dir) = git_dir(merged) else { return Raw::default() };
    let mut raw = Raw::default();
    for f in FILES { if let Ok(b) = fs::read(dir.join(f)) { raw.files.insert(f.into(), String::from_utf8_lossy(&b).into_owned()); } }
    // stash を戻した競合は git のフォルダに跡が残らないので、出力先に残る印の名前を渡す
    let merged = fs::read(merged).unwrap_or_default();
    let marks: BTreeSet<&str> = std::str::from_utf8(&merged).unwrap_or_default().lines().filter(|l| l.starts_with("<<<<<<< ") || l.starts_with(">>>>>>> ")).collect();
    if !marks.is_empty() { raw.files.insert("markers".into(), marks.iter().map(|l| format!("{l}\n")).collect()); }
    let common = fs::read_to_string(dir.join("commondir")).map(|c| dir.join(c.trim())).unwrap_or_else(|_| dir.clone());
    for f in ["HEAD", "MERGE_HEAD", "rebase-merge/onto", "rebase-apply/onto"] {
        for l in raw.files.get(f).map(String::as_str).unwrap_or_default().lines() {
            if l.len() >= 40 && l.bytes().all(|c| c.is_ascii_hexdigit()) { raw.names.insert(l.into(), vec![]); }
        }
    }
    if raw.names.is_empty() { return raw; }
    // 個別のファイルが packed-refs より優先される
    let mut refs = BTreeMap::new();
    for l in fs::read_to_string(common.join("packed-refs")).unwrap_or_default().lines() {
        if let Some((sha, name)) = l.split_once(' ') { if raw.names.contains_key(sha) { refs.insert(name.to_string(), sha.to_string()); } }
    }
    walk(&common.join("refs"), "refs", &mut refs);
    for (name, sha) in refs {
        if !["refs/heads/", "refs/remotes/", "refs/tags/"].iter().any(|p| name.starts_with(p)) || name.ends_with("/HEAD") { continue; }
        if let Some(v) = raw.names.get_mut(&sha) { v.push(name); }
    }
    raw
}

#[derive(serde::Serialize, Debug)]
pub struct Commit { pub id: String, pub subject: String, pub author: String, pub date: String }
/// lines は行まで絞れたか。絞れなければ、ファイルを変えたコミット
#[derive(serde::Serialize, Debug)]
pub struct Log { pub lines: bool, pub commits: Vec<Commit> }

const REVS: [&str; 5] = ["HEAD", "MERGE_HEAD", "REBASE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD"];
/// 出す件数の上限
const SHOWN: &str = "5";

/// 呼び出し元が指すリポジトリに左右されず、dir で動かす git の命令
pub fn command(dir: &Path) -> Command {
    let mut c = Command::new("git");
    c.current_dir(dir).env_remove("GIT_DIR").env_remove("GIT_WORK_TREE").stdin(Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); } // 黒い窓を出さない
    c
}
/// リポジトリの中を調べる git の命令
fn git(dir: &Path) -> Command {
    let mut c = command(dir);
    c.env("GIT_LITERAL_PATHSPECS", "1").arg("--no-pager");
    c
}
fn output(c: &mut Command) -> Option<String> {
    c.output().ok().filter(|o| o.status.success()).map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
}

/// パスはリポジトリの先頭から。all は未解決のファイルで、git が並べる順
#[derive(serde::Serialize, Debug)]
pub struct Unmerged { pub current: String, pub all: Vec<String> }

pub fn unmerged(merged: &Path) -> Option<Unmerged> {
    let full = std::path::absolute(merged).ok()?;
    let (dir, name) = (full.parent()?, full.file_name()?.to_str()?);
    let place = output(git(dir).args(["rev-parse", "--show-cdup", "--show-prefix"]))?;
    let (up, prefix) = place.split_once('\n')?;
    // fsmonitor はリポジトリの設定で指定したプログラムを動かすので、止める
    let list = output(git(&dir.join(up)).args(["-c", "core.fsmonitor=false", "ls-files", "-u", "-z"]))?;
    let mut all: Vec<String> = list.split('\0').filter_map(|l| l.split_once('\t').map(|(_, p)| p.to_string())).collect();
    all.dedup(); // 同じファイルは、段ごとに続けて並ぶ
    Some(Unmerged { current: format!("{}{name}", prefix.trim_end_matches('\n')), all })
}

/// tip の from〜to 行目を変えたコミット。not に含まれるものは除き、not がなければ tip だけを調べる。
/// git に渡す版の名前は、決まったものに限る
pub fn log(merged: &Path, tip: &str, not: Option<&str>, from: u32, to: u32) -> Option<Log> {
    if !REVS.contains(&tip) || not.is_some_and(|n| !REVS.contains(&n)) { return None; }
    let full = std::path::absolute(merged).ok()?;
    let (dir, name) = (full.parent()?, full.file_name()?.to_str()?);
    let revs = match not { Some(n) => vec![tip.to_string(), format!("^{n}")], None => vec![format!("{tip}^!")] };
    let run = |extra: &[&str]| {
        let mut c = git(dir);
        // リポジトリの設定で、ほかのプログラムが動かないようにする
        c.args(["log", "--no-show-signature", "--no-textconv", "--no-ext-diff", "--no-patch", "--encoding=UTF-8", "--date=short", "--format=%x01%h%x1f%an%x1f%ad%x1f%s", "-n", SHOWN]);
        let out = output(c.args(extra))?;
        Some(out.lines().filter_map(|l| {
            let mut f = l.strip_prefix('\u{1}')?.splitn(4, '\u{1f}');
            Some(Commit { id: f.next()?.into(), author: f.next()?.into(), date: f.next()?.into(), subject: f.next()?.into() })
        }).collect::<Vec<_>>())
    };
    let revs: Vec<&str> = revs.iter().map(String::as_str).collect();
    let range = format!("-L{from},{to}:{name}");
    if let Some(commits) = run(&[&[range.as_str()], &revs[..]].concat()).filter(|c| !c.is_empty()) { return Some(Log { lines: true, commits }); }
    run(&[&revs[..], &["--", name]].concat()).map(|commits| Log { lines: false, commits })
}

fn walk(dir: &Path, name: &str, out: &mut BTreeMap<String, String>) {
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        let n = format!("{name}/{}", e.file_name().to_string_lossy());
        if e.file_type().is_ok_and(|t| t.is_dir()) { walk(&e.path(), &n, out); }
        else if let Ok(t) = fs::read_to_string(e.path()) { out.insert(n, t.trim().to_string()); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    struct Repo(PathBuf);
    impl Repo {
        fn new(n: &str) -> Self {
            let d = std::env::temp_dir().join(format!("merge-git-{}-{n}", std::process::id())); let _ = fs::remove_dir_all(&d); fs::create_dir_all(&d).unwrap();
            let r = Repo(d); r.git(&["init", "-q", "-b", "main"]);
            for (k, v) in [("user.name", "test"), ("user.email", "test@example.invalid"), ("commit.gpgsign", "false"), ("core.autocrlf", "false")] { r.git(&["config", k, v]); }
            r.commit("base", "最初"); r.git(&["switch", "-qc", "feature/a"]); r.commit("topic", "機能を足す"); r.git(&["switch", "-q", "main"]); r.commit("main", "本体を直す"); r
        }
        fn git(&self, a: &[&str]) -> bool { Command::new("git").args(a).current_dir(&self.0).env_remove("GIT_DIR").env("GIT_EDITOR", "true").output().unwrap().status.success() }
        fn commit(&self, text: &str, msg: &str) { fs::write(self.0.join("a.txt"), format!("{text}\n")).unwrap(); self.git(&["add", "."]); assert!(self.git(&["commit", "-qm", msg])); }
        fn read(&self) -> Raw { read(&self.0.join("a.txt")) }
    }
    impl Drop for Repo { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }
    fn names(r: &Raw, f: &str) -> Vec<String> { r.names[r.files[f].trim()].clone() }

    #[test]
    fn マージ中の状態を読む() {
        let r = Repo::new("merge"); assert!(!r.git(&["merge", "feature/a"])); let s = r.read();
        assert_eq!(s.files["HEAD"].trim(), "ref: refs/heads/main"); assert_eq!(names(&s, "MERGE_HEAD"), ["refs/heads/feature/a"]);
        assert!(s.files["MERGE_MSG"].starts_with("Merge branch 'feature/a'"));
        r.git(&["pack-refs", "--all"]); assert_eq!(names(&r.read(), "MERGE_HEAD"), ["refs/heads/feature/a"]);
    }
    #[test]
    fn リベース中の状態を読む() {
        for (n, how) in [("rebase", "--merge"), ("apply", "--apply")] {
            let r = Repo::new(n); r.git(&["switch", "-q", "feature/a"]); assert!(!r.git(&["rebase", how, "main"])); let s = r.read(); let d = format!("rebase-{}", if n == "rebase" { "merge" } else { "apply" });
            assert_eq!(s.files[&format!("{d}/head-name")].trim(), "refs/heads/feature/a"); assert_eq!(names(&s, &format!("{d}/onto")), ["refs/heads/main"]);
            assert!(s.files[if n == "rebase" { "rebase-merge/message" } else { "rebase-apply/final-commit" }].starts_with("機能を足す"));
            assert_eq!(s.files.contains_key("rebase-apply/rebasing"), n == "apply");
        }
    }
    #[test]
    fn 取り込みと取り消しの状態を読む() {
        let r = Repo::new("pick"); assert!(!r.git(&["cherry-pick", "feature/a"])); let s = r.read();
        assert!(s.files.contains_key("CHERRY_PICK_HEAD") && s.files["MERGE_MSG"].starts_with("機能を足す")); r.git(&["cherry-pick", "--abort"]);
        r.commit("more", "さらに直す"); assert!(!r.git(&["revert", "--no-edit", "HEAD~1"])); let s = r.read();
        assert!(s.files.contains_key("REVERT_HEAD") && s.files["MERGE_MSG"].starts_with("Revert \"本体を直す\""));
    }
    #[test]
    fn 出力先に残る_stash_の競合の印を読む() {
        let r = Repo::new("stash"); fs::write(r.0.join("a.txt"), "stashed\n").unwrap(); assert!(r.git(&["stash", "-q"])); r.commit("more", "さらに直す");
        assert!(!r.git(&["stash", "pop"])); assert_eq!(r.read().files["markers"], "<<<<<<< Updated upstream\n>>>>>>> Stashed changes\n");
        fs::write(r.0.join("a.txt"), "plain\n").unwrap(); assert!(!r.read().files.contains_key("markers"));
    }
    #[test]
    fn 別の作業ツリーでも読み_git_の外では空になる() {
        let r = Repo::new("tree"); let w = r.0.join("sub"); assert!(r.git(&["worktree", "add", "-q", "-b", "other", "sub", "main"]));
        assert!(!Command::new("git").args(["merge", "feature/a"]).current_dir(&w).output().unwrap().status.success());
        let s = read(&w.join("a.txt")); assert_eq!(s.files["HEAD"].trim(), "ref: refs/heads/other"); assert_eq!(names(&s, "MERGE_HEAD"), ["refs/heads/feature/a"]);
        assert!(read(&std::env::temp_dir().join("none.txt")).files.is_empty());
    }
    #[test]
    fn 競合の行を変えたコミットを調べる() {
        let r = Repo::new("log"); assert!(!r.git(&["merge", "feature/a"])); let file = r.0.join("a.txt");
        let got = log(&file, "MERGE_HEAD", Some("HEAD"), 1, 1).unwrap();
        assert!(got.lines); assert_eq!(got.commits.iter().map(|c| (c.subject.as_str(), c.author.as_str())).collect::<Vec<_>>(), [("機能を足す", "test")]);
        assert_eq!(got.commits[0].date.len(), 10);
        assert_eq!(log(&file, "HEAD", Some("MERGE_HEAD"), 1, 1).unwrap().commits[0].subject, "本体を直す");
        assert_eq!(log(&file, "MERGE_HEAD", None, 1, 1).unwrap().commits.len(), 1);
        // 行が合わないときは、ファイルを変えたコミットにする
        let whole = log(&file, "MERGE_HEAD", Some("HEAD"), 50, 60).unwrap(); assert!(!whole.lines); assert_eq!(whole.commits[0].subject, "機能を足す");
        // 決まった名前のほかは、git に渡さない
        assert!(log(&file, "--all", None, 1, 1).is_none() && log(&file, "HEAD", Some("feature/a"), 1, 1).is_none());
    }
    #[test]
    fn 未解決のファイルを調べる() {
        let r = Repo::new("list"); fs::create_dir_all(r.0.join("sub")).unwrap(); let two = r.0.join("sub/二つ目 b.txt");
        let both = |text: &str, msg: &str| { fs::write(&two, text).unwrap(); r.commit(text, msg); };
        both("元", "足す"); r.git(&["switch", "-qc", "other"]); both("右", "右"); r.git(&["switch", "-q", "main"]); both("左", "左"); assert!(!r.git(&["merge", "other"]));
        let got = unmerged(&two).unwrap(); assert_eq!(got.current, "sub/二つ目 b.txt"); assert_eq!(got.all, ["a.txt", "sub/二つ目 b.txt"]);
        assert!(unmerged(&std::env::temp_dir().join("none.txt")).is_none());
    }
}
