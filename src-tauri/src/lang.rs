//! 端末や窓に出す言葉の言語。画面と同じく、OS の表示言語が日本語でなければ英語にする

/// Windows の言語の番号は、下の10ビットが言語を表す
#[cfg_attr(not(windows), allow(dead_code))]
fn is_ja(id: u16) -> bool { id & 0x3ff == 0x11 }
#[cfg_attr(windows, allow(dead_code))]
fn is_ja_locale(name: &str) -> bool { name.starts_with("ja") }

#[cfg(windows)]
fn os() -> bool {
    #[link(name = "kernel32")]
    extern "system" { fn GetUserDefaultUILanguage() -> u16; }
    is_ja(unsafe { GetUserDefaultUILanguage() })
}
#[cfg(target_os = "macos")]
fn os() -> bool { is_ja_locale(&crate::mac::language()) }
#[cfg(not(any(windows, target_os = "macos")))]
fn os() -> bool { is_ja_locale(&["LC_ALL", "LC_MESSAGES", "LANG"].iter().find_map(|k| std::env::var(k).ok().filter(|v| !v.is_empty())).unwrap_or_default()) }

/// テストの結果は、動かす機械の言語に左右されないように、日本語にする
pub fn ja() -> bool { cfg!(test) || os() }

/// 日本語と英語の形式を受け取り、OS の言語のほうで組み立てる
macro_rules! tr {
    ($ja:literal, $en:literal) => { if $crate::lang::ja() { format!($ja) } else { format!($en) } };
}
pub(crate) use tr;

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn 日本語は_地域が違っても日本語とする() {
        assert!(is_ja(0x0411) && !is_ja(0x0409) && !is_ja(0x0804));
        assert!(is_ja_locale("ja_JP.UTF-8") && is_ja_locale("ja-JP") && !is_ja_locale("en_US.UTF-8") && !is_ja_locale(""));
    }
}
