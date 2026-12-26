//! Kullanıcı başlatıcıları (`~/.local/bin`, `~/bin`, `.desktop`) ile kurulu
//! geliştirici araçlarını salt okunur eşleştirir. Betikler asla çalıştırılmaz;
//! gizli/yapılandırma dosyaları, `source` / `.` satırları ve symlink dizinler atlanır.

use super::{
    nvm,
    support::{exact, read},
    Item,
};
use std::{
    fs,
    os::unix::fs::MetadataExt,
    path::{Path, PathBuf},
};

struct LauncherEntry {
    name: String,
    targets: Vec<PathBuf>,
}

fn is_ignored_name(name: &str) -> bool {
    if name.starts_with('.') {
        return true;
    }
    let lower = name.to_ascii_lowercase();
    lower.contains(".env")
        || [
            ".key", ".pem", ".p12", ".pfx", ".secret", ".token", ".json", ".toml", ".yml", ".yaml",
            ".conf", ".cfg", ".ini",
        ]
        .iter()
        .any(|ext| lower.ends_with(ext))
}

fn split_shell_tokens(input: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut cur = String::new();
    let mut quote: Option<char> = None;
    let mut escaped = false;
    let mut started = false;

    for ch in input.chars() {
        if escaped {
            cur.push(ch);
            escaped = false;
            started = true;
            continue;
        }
        if ch == '\\' && quote != Some('\'') {
            escaped = true;
            started = true;
            continue;
        }
        if let Some(q) = quote {
            if ch == q {
                quote = None;
            } else {
                cur.push(ch);
            }
            started = true;
            continue;
        }
        match ch {
            '"' | '\'' => {
                quote = Some(ch);
                started = true;
            }
            c if c.is_whitespace() => {
                if started {
                    tokens.push(std::mem::take(&mut cur));
                    started = false;
                }
            }
            c => {
                cur.push(c);
                started = true;
            }
        }
    }
    if started {
        tokens.push(cur);
    }
    tokens
}

fn expand_home(token: &str, home: &Path) -> PathBuf {
    if let Some(rest) = token.strip_prefix("$HOME/") {
        home.join(rest)
    } else if let Some(rest) = token.strip_prefix("${HOME}/") {
        home.join(rest)
    } else if let Some(rest) = token.strip_prefix("~/") {
        home.join(rest)
    } else {
        PathBuf::from(token)
    }
}

fn extract_shell_exec_target(content: &str, home: &Path) -> Option<PathBuf> {
    if content.contains('\0') {
        return None;
    }
    for raw_line in content.lines() {
        let line = raw_line.trim();
        if line.is_empty()
            || line.starts_with('#')
            || line.starts_with("source ")
            || line.starts_with(". ")
        {
            continue;
        }
        let Some(rest) = line.strip_prefix("exec ") else {
            continue;
        };
        let tokens = split_shell_tokens(rest);
        let mut i = 0;
        while i < tokens.len() {
            let tok = tokens[i].as_str();
            if tok == "-a" {
                i += 2;
                continue;
            }
            if tok == "--" || tok.starts_with('-') {
                i += 1;
                continue;
            }
            if !tok.is_empty() {
                return Some(expand_home(tok, home));
            }
            break;
        }
    }
    None
}

fn extract_desktop_exec_target(content: &str, home: &Path) -> Option<PathBuf> {
    if content.contains('\0') {
        return None;
    }
    for raw_line in content.lines() {
        let line = raw_line.trim();
        if let Some(rest) = line.strip_prefix("Exec=") {
            let first = split_shell_tokens(rest).into_iter().next()?;
            if !first.is_empty() {
                return Some(expand_home(&first, home));
            }
        }
    }
    None
}

fn push_with_canonical(out: &mut Vec<PathBuf>, p: PathBuf) {
    if let Ok(canon) = p.canonicalize() {
        if canon != p {
            out.push(canon);
        }
    }
    out.push(p);
}

fn collect_launchers(home: &Path) -> Vec<LauncherEntry> {
    let mut found = Vec::new();
    for dir_rel in [".local/bin", "bin", ".local/share/applications"] {
        let is_desktop = dir_rel.ends_with("applications");
        let dir = home.join(dir_rel);
        if !exact(&dir) || !dir.is_dir() {
            continue;
        }
        for entry in fs::read_dir(&dir)
            .into_iter()
            .flatten()
            .flatten()
            .take(1024)
        {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.is_empty() || name.chars().any(char::is_control) || is_ignored_name(&name) {
                continue;
            }
            let path = entry.path();
            if let Ok(link_target) = fs::read_link(&path) {
                let mut targets = Vec::new();
                let absolute = if link_target.is_absolute() {
                    link_target
                } else {
                    dir.join(link_target)
                };
                if let Ok(canon) = path.canonicalize() {
                    targets.push(canon);
                }
                if !targets.contains(&absolute) {
                    targets.push(absolute);
                }
                found.push(LauncherEntry { name, targets });
                continue;
            }
            let Ok(meta) = fs::symlink_metadata(&path) else {
                continue;
            };
            if !meta.is_file() || !exact(&path) {
                continue;
            }
            if is_desktop {
                if !name.ends_with(".desktop") {
                    continue;
                }
            } else if meta.mode() & 0o111 == 0 {
                // Çalıştırılabilir olmayan normal dosyalar (notlar, env/sır dosyaları) okunmaz.
                continue;
            }
            let Some(content) = read(&path, 65536) else {
                continue;
            };
            let target = if is_desktop {
                extract_desktop_exec_target(&content, home)
            } else {
                extract_shell_exec_target(&content, home)
            };
            if let Some(target_path) = target {
                let mut targets = Vec::new();
                push_with_canonical(&mut targets, target_path);
                found.push(LauncherEntry { name, targets });
            }
        }
    }
    found
}

fn path_matches(candidate: &Path, expected: &Path) -> bool {
    if candidate == expected {
        return true;
    }
    if let Ok(canon) = expected.canonicalize() {
        if candidate == canon {
            return true;
        }
    }
    false
}

fn matches_item(entry: &LauncherEntry, item: &Item, home: &Path) -> bool {
    if !item.install_path.is_empty() {
        let install = Path::new(&item.install_path);
        if entry.targets.iter().any(|t| path_matches(t, install)) {
            return true;
        }
        if item.source == "AppImage" {
            if let Some(fname) = install.file_name() {
                if entry.targets.iter().any(|t| t.file_name() == Some(fname)) {
                    return true;
                }
            }
        }
    }
    if item.package_manager == "nvm" && !item.runtime.is_empty() {
        let suffix = PathBuf::from(format!(
            ".nvm/versions/node/v{}/bin",
            item.runtime
        ));
        for bin in &item.bin_names {
            let expected_full = home.join(&suffix).join(bin);
            let tail = PathBuf::from(format!("versions/node/v{}/bin/{bin}", item.runtime));
            if entry
                .targets
                .iter()
                .any(|t| path_matches(t, &expected_full) || t.ends_with(&tail))
            {
                return true;
            }
        }
    } else if !item.runtime_prefix.as_os_str().is_empty() && !item.bin_names.is_empty() {
        let prefix_bin = item.runtime_prefix.join("bin");
        for bin in &item.bin_names {
            let expected = prefix_bin.join(bin);
            if entry.targets.iter().any(|t| path_matches(t, &expected)) {
                return true;
            }
        }
    }
    if !item.bin_names.is_empty() && item.source == "Native" {
        for bin in &item.bin_names {
            let expected = home.join(".local/bin").join(bin);
            if entry.name == *bin && entry.targets.iter().any(|t| path_matches(t, &expected)) {
                return true;
            }
        }
    }
    false
}

pub fn annotate(home: &Path, items: &mut [Item]) {
    let entries = collect_launchers(home);
    let default_node = nvm::default_version(home).map(|v| v.to_string());

    for item in items.iter_mut() {
        let mut names = Vec::new();
        for entry in &entries {
            if matches_item(entry, item, home) && !names.contains(&entry.name) {
                names.push(entry.name.clone());
            }
        }
        names.sort();
        item.launchers = names;

        if item.source == "NVM" {
            item.active = item.is_default;
        } else if !item.launchers.is_empty() {
            item.active = true;
        } else if item.package_manager == "nvm" {
            item.active = default_node.as_deref() == Some(item.runtime.as_str());
        } else if item.category == "ai" {
            item.active = true;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::linux::developer::support::Scratch;
    use std::os::unix::fs::PermissionsExt;

    #[test]
    fn maps_codex_wrapper_without_reading_secret_or_non_exec_files() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let home = &tmp.0;
        let secret_dir = home.join(".config/codex");
        fs::create_dir_all(&secret_dir).unwrap();
        let secret = secret_dir.join("supabase.env");
        fs::write(&secret, "SECRET_TOKEN=must-never-be-read\n").unwrap();
        fs::set_permissions(&secret, fs::Permissions::from_mode(0o000)).unwrap();

        let bin_dir = home.join(".local/bin");
        fs::create_dir_all(&bin_dir).unwrap();
        let wrapper_path = bin_dir.join("codex-t3");
        let exec_line = format!(
            "#!/usr/bin/env bash\nset -a\nsource \"$HOME/.config/codex/supabase.env\"\nset +a\nexec {}/.nvm/versions/node/v24.11.0/bin/codex \"$@\"\n",
            home.display()
        );
        fs::write(&wrapper_path, exec_line).unwrap();
        fs::set_permissions(&wrapper_path, fs::Permissions::from_mode(0o700)).unwrap();

        // Benzer isimli baska bir arac yanlis eslesmemeli.
        let other = bin_dir.join("codex-other-wrap");
        fs::write(
            &other,
            format!(
                "#!/bin/sh\nexec {}/.nvm/versions/node/v24.24.0/bin/codex-other \"$@\"\n",
                home.display()
            ),
        )
        .unwrap();
        fs::set_permissions(&other, fs::Permissions::from_mode(0o700)).unwrap();

        // Gizli / .env / calistirilabilir olmayan dosyalar hic okunmaz.
        let dot_env = bin_dir.join(".env");
        fs::write(&dot_env, "exec /should/ignore\n").unwrap();
        fs::set_permissions(&dot_env, fs::Permissions::from_mode(0o000)).unwrap();
        let named_env = bin_dir.join("secrets.env");
        fs::write(&named_env, "exec /should/ignore\n").unwrap();
        fs::set_permissions(&named_env, fs::Permissions::from_mode(0o700)).unwrap();
        let non_exec = bin_dir.join("notes");
        fs::write(
            &non_exec,
            format!("exec {}/.nvm/versions/node/v24.24.0/bin/codex\n", home.display()),
        )
        .unwrap();
        fs::set_permissions(&non_exec, fs::Permissions::from_mode(0o600)).unwrap();

        // Symlink ust dizin reddedilir.
        let outside = home.join("outside-bin");
        fs::create_dir_all(&outside).unwrap();
        let outside_wrap = outside.join("codex-linkdir");
        fs::write(
            &outside_wrap,
            format!("exec {}/.nvm/versions/node/v24.24.0/bin/codex\n", home.display()),
        )
        .unwrap();
        fs::set_permissions(&outside_wrap, fs::Permissions::from_mode(0o700)).unwrap();
        std::os::unix::fs::symlink(&outside, home.join("bin")).unwrap();

        fs::write(bin_dir.join("binary-tool"), b"\x7fELF\x00exec /should/ignore").unwrap();
        fs::set_permissions(bin_dir.join("binary-tool"), fs::Permissions::from_mode(0o700))
            .unwrap();

        let claude_real = home.join(".local/share/claude/versions/2.1.358");
        fs::create_dir_all(claude_real.parent().unwrap()).unwrap();
        fs::write(&claude_real, "bin").unwrap();
        std::os::unix::fs::symlink(&claude_real, bin_dir.join("claude")).unwrap();

        fs::create_dir_all(home.join(".nvm/alias")).unwrap();
        fs::write(home.join(".nvm/alias/default"), "24.11.0").unwrap();

        let mut codex_active = Item::new("@openai/codex", "npm · Node 24.11.0", "0.177.4");
        codex_active.category = "ai".into();
        codex_active.package_manager = "nvm".into();
        codex_active.runtime = "24.11.0".into();
        codex_active.bin_names = vec!["codex".into()];

        let mut codex_inactive = Item::new("@openai/codex", "npm · Node 24.24.0", "0.175.0");
        codex_inactive.category = "ai".into();
        codex_inactive.package_manager = "nvm".into();
        codex_inactive.runtime = "24.24.0".into();
        codex_inactive.bin_names = vec!["codex".into()];

        let mut claude = Item::new("Claude Code", "Native", "2.1.358");
        claude.category = "ai".into();
        claude.install_path = claude_real.display().to_string();
        claude.bin_names = vec!["claude".into()];

        let mut items = vec![codex_active, codex_inactive, claude];
        annotate(home, &mut items);

        assert!(items[0].active);
        assert_eq!(items[0].launchers, vec!["codex-t3"]);
        assert!(!items[1].active);
        assert!(items[1].launchers.is_empty());
        assert!(items[2].active);
        assert_eq!(items[2].launchers, vec!["claude"]);

        // Tirnakli bosluklu yol ayristirmasi.
        assert_eq!(
            extract_shell_exec_target("exec \"$HOME/My Dir/bin/codex\" --flag\n", home),
            Some(home.join("My Dir/bin/codex"))
        );

        let _ = fs::set_permissions(&secret, fs::Permissions::from_mode(0o600));
        let _ = fs::set_permissions(&dot_env, fs::Permissions::from_mode(0o600));
    }
}
