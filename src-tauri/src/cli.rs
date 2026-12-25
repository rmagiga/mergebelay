//! 起動の引数

use crate::lang::{ja, tr};
use std::{collections::HashMap, ffi::OsString};

pub fn usage() -> &'static str { if ja() { USAGE_JA } else { USAGE_EN } }

const USAGE_EN: &str = "Usage:
  mergebelay --local <file> --remote <file> --merged <output> [--base <file>]
  mergebelay --diff --local <file> --remote <file> [--name <name>]
  mergebelay                 Opens the start screen to compare or merge files

  --base     Common ancestor. If omitted or empty, the files are opened without a base
  --local    Your side
  --remote   Their side
  --merged   File to write the result to
  --diff     Compare two files. Only the right (--remote) file can be edited and saved
  --name     File name shown in the compare view
  --help     Show this help
  --version  Show the version

Values can also be given as \"--local=a.txt\".

Arguments of other tools are also accepted, so their path in git config can point here:
  KDiff3:  [-m] -o <output> [<base>] <local> <remote>
  Meld:    [--auto-merge] --output=<output> <local> <base> <remote>
  Two files without an output are compared. Other options are ignored.
  With three files, \"-o\" alone is refused because the order of the files is unknown.
Exit code: 0 saved / 1 aborted / 2 could not open";

const USAGE_JA: &str = "使い方:
  mergebelay --local <ファイル> --remote <ファイル> --merged <出力先> [--base <ファイル>]
  mergebelay --diff --local <ファイル> --remote <ファイル> [--name <名前>]
  mergebelay                 開始画面を開く。ファイルの比較やマージを選べる

  --base     共通の元。省くか空なら、元がないものとして開く
  --local    自分の側
  --remote   相手の側
  --merged   結果を書き込むファイル
  --diff     2つのファイルを比べる。直して保存できるのは、右(--remote)のファイルだけ
  --name     比較の画面に出すファイル名
  --help     この説明を表示する
  --version  版を表示する

値は「--local=a.txt」の形でも渡せる。

ほかのツールの引数も受けるので、git の設定でその場所をこのアプリにできる:
  KDiff3:  [-m] -o <出力先> [<共通の元>] <自分の側> <相手の側>
  Meld:    [--auto-merge] --output=<出力先> <自分の側> <共通の元> <相手の側>
  出力先のない2ファイルは比べて見る。ほかの指定は無視する。
  3ファイルで「-o」だけのときは、順が分からないので開かない。
終了コード: 0 保存した / 1 中断した / 2 開けなかった";

const KEYS: [&str; 5] = ["base", "local", "remote", "merged", "name"];

/// 起動の種類。引数を読んだときに1回だけ決める
#[derive(Debug, PartialEq)]
pub enum Mode {
    /// base がなければ、元がないものとして開く
    Merge { base: Option<String>, local: String, remote: String, merged: String },
    /// name は画面に出すファイル名
    Compare { local: String, remote: String, name: Option<String> },
    /// ファイルを指定せずに開いた。開始画面を出す
    Start,
}

/// Open の2つ目は、動作テスト用の引数
#[derive(Debug, PartialEq)]
pub enum Cli { Open(Mode, HashMap<String, String>), Help, Version }

/// extra は動作テスト用に追加で許す引数
pub fn parse(args: impl IntoIterator<Item = OsString>, extra: &[&str]) -> Result<Cli, String> {
    let args = args.into_iter()
        .map(|a| a.into_string().map_err(|a| { let a = a.to_string_lossy(); tr!("文字として読めない引数があります: {a}", "An argument is not valid text: {a}") }))
        .collect::<Result<Vec<_>, _>>()?;
    for a in &args { match a.as_str() { "--help" | "-h" => return Ok(Cli::Help), "--version" => return Ok(Cli::Version), _ => {} } }
    // 引数なし(アプリを直接開いた)なら、開始画面にする。動作テスト用の引数は数えない
    if args.iter().all(|a| a.strip_prefix("--").and_then(|a| a.split_once('=')).is_some_and(|(k, _)| extra.contains(&k))) {
        return Ok(Cli::Open(Mode::Start, named(args, extra)?));
    }
    // このアプリの指定が1つもなければ、ほかのツールの形として読む。混ざっていれば、打ち間違いを見逃さないように厳しく読む
    let own = args.iter().any(|a| ["--local", "--remote", "--merged"].iter().any(|k| a.strip_prefix(k).is_some_and(|r| r.is_empty() || r.starts_with('='))));
    let other = !own && args.iter().any(|a| !a.starts_with('-') || matches!(a.as_str(), "-o" | "--out" | "--output") || a.starts_with("--output="));
    let map = if other { compat(args, extra)? } else { named(args, extra)? };
    check(map)
}

/// このアプリの形
fn named(args: Vec<String>, extra: &[&str]) -> Result<HashMap<String, String>, String> {
    let mut map = HashMap::new();
    let mut it = args.into_iter();
    while let Some(a) = it.next() {
        if a == "--diff" { map.insert("diff".to_string(), String::new()); continue; }
        let Some(body) = a.strip_prefix("--") else { return Err(tr!("分からない引数です: {a}", "Unknown argument: {a}")) };
        let (k, v) = match body.split_once('=') { Some((k, v)) => (k, Some(v.to_string())), None => (body, None) };
        if !KEYS.contains(&k) && !extra.contains(&k) { return Err(tr!("分からない引数です: --{k}", "Unknown argument: --{k}")); }
        let v = match v { Some(v) => v, None => it.next().ok_or_else(|| tr!("--{k} の値がありません", "--{k} needs a value"))? };
        if map.insert(k.to_string(), v).is_some() { return Err(tr!("--{k} が2回指定されています", "--{k} was given twice")); }
    }
    Ok(map)
}

/// KDiff3 と Meld の形。3ファイルの順は KDiff3 が元・自分・相手、Meld が自分・元・相手なので、どちらの形かを指定から決める
fn compat(args: Vec<String>, extra: &[&str]) -> Result<HashMap<String, String>, String> {
    let mut map = HashMap::new();
    let (mut files, mut kdiff3, mut meld, mut merge) = (Vec::new(), false, false, false);
    let mut it = args.into_iter();
    while let Some(a) = it.next() {
        if !a.starts_with('-') || a.len() == 1 { files.push(a); continue; }
        let (k, v) = match a.split_once('=') { Some((k, v)) => (k, Some(v.to_string())), None => (a.as_str(), None) };
        let mut value = || v.clone().or_else(|| it.next()).ok_or_else(|| tr!("{k} の値がありません", "{k} needs a value"));
        match k {
            "-o" | "--out" | "--output" => {
                kdiff3 |= k == "--out"; meld |= k == "--output";
                if map.insert("merged".to_string(), value()?).is_some() { return Err(tr!("出力先が2回指定されています", "The output file was given twice")); }
            }
            "-b" | "--base" => { kdiff3 = true; map.insert("base".to_string(), value()?); }
            "--L1" | "--L2" | "--L3" | "--cs" | "--config" | "--fname" => { kdiff3 = true; value()?; }
            "-m" | "--merge" => { kdiff3 = true; merge = true; }
            "--auto" | "--noauto" | "--confighelp" => kdiff3 = true,
            "--auto-merge" | "--auto-compare" | "-a" | "--newtab" | "-n" | "--unified" | "-u" => meld = true,
            "--label" => { meld = true; value()?; }
            "-L" | "--comparison-file" => { value()?; }
            "--diff" => {}
            _ => if let Some(k) = k.strip_prefix("--").filter(|k| extra.contains(k)) { let v = value()?; map.insert(k.to_string(), v); },
        }
    }
    let has = |m: &HashMap<String, String>, k: &str| m.contains_key(k);
    if !has(&map, "merged") {
        if files.len() == 3 || merge { return Err(tr!("結果を書き込む出力先がありません。-o か --output で指定してください", "No output file for the result. Give it with -o or --output")); }
        if files.len() != 2 { return Err(tr!("比べるファイルは2つ指定してください", "Give two files to compare")); }
        map.insert("diff".to_string(), String::new());
        // このアプリの --name にあたる指定がないので、ファイル名を出す
        if let Some(n) = std::path::Path::new(&files[1]).file_name() { map.insert("name".to_string(), n.to_string_lossy().into_owned()); }
    }
    let base_given = has(&map, "base");
    let keys: &[&str] = match files.len() {
        2 => &["local", "remote"],
        3 if !base_given => match (kdiff3, meld) {
            (true, false) => &["base", "local", "remote"],
            (false, true) => &["local", "base", "remote"],
            _ => return Err(tr!("3つのファイルの順が決められません。KDiff3 の順(元、自分、相手)なら -m を、Meld の順(自分、元、相手)なら --output= を使ってください",
                "Cannot tell the order of the three files. Use -m for the KDiff3 order (base, local, remote), or --output= for the Meld order (local, base, remote)")),
        },
        n => return Err(tr!("ファイルの数が合いません: {n}", "Wrong number of files: {n}")),
    };
    for (k, v) in keys.iter().zip(files) { map.insert(k.to_string(), v); }
    Ok(map)
}

/// 指定の過不足を確かめて、起動の種類を決める
fn check(mut map: HashMap<String, String>) -> Result<Cli, String> {
    // 指定の抜けた mergetool が、何も保存しない比較にならないように、--diff のときだけ比較にする
    let diff = map.contains_key("diff");
    if diff { if let Some(k) = ["base", "merged"].iter().find(|k| map.contains_key(**k)) { return Err(tr!("--diff では --{k} を指定できません", "--{k} cannot be used with --diff")); } }
    else if map.contains_key("name") { return Err(tr!("--name は --diff と一緒に指定してください", "--name can only be used with --diff")); }
    for k in if diff { &["local", "remote"][..] } else { &["local", "remote", "merged"] } {
        if map.get(*k).is_none_or(|v| v.is_empty()) { return Err(tr!("--{k} を指定してください", "--{k} is required")); }
    }
    let mut take = |k: &str| map.remove(k);
    let (local, remote) = (take("local").unwrap_or_default(), take("remote").unwrap_or_default());
    let mode = if diff { take("diff"); Mode::Compare { local, remote, name: take("name") } }
    else { Mode::Merge { base: take("base").filter(|b| !b.is_empty()), local, remote, merged: take("merged").unwrap_or_default() } };
    Ok(Cli::Open(mode, map))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn run(a: &[&str]) -> Result<Cli, String> { parse(a.iter().map(OsString::from), &[]) }
    fn merge(base: Option<&str>, local: &str, remote: &str, merged: &str) -> Mode { Mode::Merge { base: base.map(String::from), local: local.into(), remote: remote.into(), merged: merged.into() } }
    fn compare(local: &str, remote: &str, name: Option<&str>) -> Mode { Mode::Compare { local: local.into(), remote: remote.into(), name: name.map(String::from) } }
    fn opened(a: &[&str]) -> Mode { match run(a) { Ok(Cli::Open(m, _)) => m, other => panic!("{a:?}: {other:?}") } }

    #[test]
    fn 二通りの書き方を受け取る() {
        assert_eq!(opened(&["--base=", "--local", "a b.txt", "--remote=x=y.txt", "--merged", "表.txt"]), merge(None, "a b.txt", "x=y.txt", "表.txt"));
        assert_eq!(opened(&["--base=o", "--local=l", "--remote=r", "--merged=m"]), merge(Some("o"), "l", "r", "m"));
    }
    #[test]
    fn 比較は_diff_を付けたときだけで_出力先は要らない() {
        assert_eq!(opened(&["--diff", "--local=a", "--remote=b", "--name=src/x.ts"]), compare("a", "b", Some("src/x.ts")));
        assert_eq!(opened(&["--diff", "--local=a", "--remote=b"]), compare("a", "b", None));
        for a in [&["--diff", "--local=a"][..], &["--diff", "--local=a", "--remote=b", "--merged=c"], &["--diff", "--local=a", "--remote=b", "--base=c"], &["--diff=1", "--local=a", "--remote=b"], &["--local=a", "--remote=b", "--merged=c", "--name=d"]] { assert!(run(a).is_err(), "{a:?}"); }
    }
    #[test]
    fn 引数がなければ_開始画面を開く() {
        assert_eq!(opened(&[]), Mode::Start);
    }
    #[test]
    fn 動作テスト用の引数は_どの種類でも_ファイルの指定と分けて返す() {
        let extra = HashMap::from([("data".to_string(), "d".to_string())]);
        for (a, mode) in [(&["--data=d"][..], Mode::Start), (&["--local=l", "--remote=r", "--merged=m", "--data=d"], merge(None, "l", "r", "m")), (&["--diff", "--local=l", "--remote=r", "--data=d"], compare("l", "r", None)), (&["L", "B", "R", "--output=f", "--data=d"], merge(Some("B"), "L", "R", "f"))] {
            assert_eq!(parse(a.iter().map(OsString::from), &["data"]), Ok(Cli::Open(mode, extra.clone())), "{a:?}");
        }
    }
    #[test]
    fn 誤りを知らせる() {
        for (a, e) in [(&["--local=a", "--remote=b"][..], "--merged を"), (&["--local"], "値がありません"), (&["--locl=a"], "分からない引数"), (&["--local=a", "--local=b"], "2回")] {
            assert!(run(a).unwrap_err().contains(e), "{a:?}");
        }
        assert_eq!(run(&["--help"]), Ok(Cli::Help));
    }
    #[test]
    fn gitが渡すkdiff3の引数で開く() {
        assert_eq!(opened(&["--auto", "--L1", "f (Base)", "--L2", "f (Local)", "--L3", "f (Remote)", "-o", "f", "B", "L", "R"]), merge(Some("B"), "L", "R", "f"));
        assert_eq!(opened(&["--auto", "--L1", "f (Local)", "--L2", "f (Remote)", "-o", "f", "L", "R"]), merge(None, "L", "R", "f"));
        assert_eq!(opened(&["--L1", "f (A)", "--L2", "f (B)", "L", "R"]), compare("L", "R", Some("R")));
    }
    #[test]
    fn gitが渡すmeldの引数で開く() {
        assert_eq!(opened(&["--output=f", "L", "B", "R"]), merge(Some("B"), "L", "R", "f"));
        assert_eq!(opened(&["--auto-merge", "--output=f", "L", "B", "R"]), merge(Some("B"), "L", "R", "f"));
        assert_eq!(opened(&["L", "R"]), compare("L", "R", Some("R")));
    }
    #[test]
    fn ほかのツールの形の比較は_相手側のファイル名を出す() {
        assert_eq!(opened(&["C:/tmp/git-blob-1/f.txt", "src/f.txt"]), compare("C:/tmp/git-blob-1/f.txt", "src/f.txt", Some("f.txt")));
    }
    #[test]
    fn 手で書く形と_知らない指定() {
        assert_eq!(opened(&["B", "L", "R", "-m", "-o", "f"]), merge(Some("B"), "L", "R", "f"));
        assert_eq!(opened(&["L", "R", "--base", "B", "--out", "f"]), merge(Some("B"), "L", "R", "f"));
        assert_eq!(opened(&["--output", "f", "--label=x", "-L", "y", "-n", "--new-thing", "--k=v", "L", "B", "R"]), merge(Some("B"), "L", "R", "f"));
    }
    #[test]
    fn 順が決められないときや_数が合わないときは開かない() {
        for (a, e) in [
            (&["-o", "f", "a", "b", "c"][..], "順が決められません"),
            (&["--auto", "--auto-merge", "-o", "f", "a", "b", "c"], "順が決められません"),
            (&["a", "b", "c"], "出力先"),
            (&["a", "b", "-m"], "出力先"),
            (&["-o", "f", "a"], "ファイル"),
            (&["--output=f", "a", "b", "c", "d"], "ファイル"),
            (&["a.txt"], "ファイル"),
            (&["--local=a", "--remote=b", "--merged=c", "x"], "分からない引数"),
        ] {
            let got = run(a); assert!(got.as_ref().is_err_and(|m| m.contains(e)), "{a:?}: {got:?}");
        }
    }
    #[test]
    fn 使い方にgitがmeldの機能を調べる言葉がある() {
        for u in [USAGE_JA, USAGE_EN] { assert!(u.contains("--output=") && u.contains("--auto-merge")); }
    }

}
