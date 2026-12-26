//! Kullanıcı başlatıcıları (`~/.local/bin`, `~/bin`, `.desktop`) ile kurulu
//! geliştirici araçlarını salt okunur eşleştirir. Betikler asla çalıştırılmaz;
//! `source` / `.` satırları ve gizli ortam dosyaları kesinlikle okunmaz.

use super::{nvm, support::read, Item};
use std::{
    fs,
    path::{Path, PathBuf},
};

struct LauncherEntry {
    name: String,
    target: String,
}

fn expand_home(token: &str, home: &Path) -> String {
    let cleaned = token.trim_matches('"').trim_matches('\'');
    let home_str = home.to_string_lossy();
    if let Some(rest) = cleaned.strip_prefix("$HOME/") {
        format!("{home_str}/{rest}")
    } else if let Some(rest) = cleaned.strip_prefix("${HOME}/") {
        format!("{home_str}/{rest}")
    } else if let Some(rest) = cleaned.strip_prefix("~/") {
        format!("{home_str}/{rest}")
    } else {
        cleaned.to_string()
    }
}

fn extract_shell_exec_target(content: &str, home: &Path) -> Option<String> {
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
        let mut iter = rest.split_whitespace().peekable();
        while let Some(tok) = iter.peek().copied() {
            if tok == "-a" {
                iter.next();
                iter.next();
                continue;
            }
            if tok == "--" || tok.starts_with('-') {
                iter.next();
                continue;
            }
            let target = expand_home(tok, home);
            if !target.is_empty() {
                return Some(target);
            }
            break;
        }
    }
    None
}

fn extract_desktop_exec_target(content: &str, home: &Path) -> Option<String> {
    if content.contains('\0') {
        return None;
    }
    for raw_line in content.lines() {
        let line = raw_line.trim();
        if let Some(rest) = line.strip_prefix("Exec=") {
            let first = rest.split_whitespace().next()?;
            let target = expand_home(first, home);
            if !target.is_empty() {
                return Some(target);
            }
        }
    }
    None
}

fn collect_launchers(home: &Path) -> Vec<LauncherEntry> {
    let mut found = Vec::new();
    for dir_rel in [".local/bin", "bin", ".local/share/applications"] {
        let is_desktop = dir_rel.ends_with("applications");
        let dir = home.join(dir_rel);
        for entry in fs::read_dir(&dir)
            .into_iter()
            .flatten()
            .flatten()
            .take(1024)
        {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.is_empty() || name.chars().any(char::is_control) {
                continue;
            }
            let path = entry.path();
            if let Ok(link_target) = fs::read_link(&path) {
                let resolved = path
                    .canonicalize()
                    .unwrap_or_else(|_| link_target.clone());
                let text = format!(
                    "{} {}",
                    link_target.to_string_lossy(),
                    resolved.to_string_lossy()
                );
                found.push(LauncherEntry { name, target: text });
                continue;
            }
            if is_desktop && !name.ends_with(".desktop") {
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
            if let Some(target) = target {
                found.push(LauncherEntry { name, target });
            }
        }
    }
    found
}

fn matches_item(entry: &LauncherEntry, item: &Item, home: &Path) -> bool {
    let target = entry.target.as_str();
    if !item.install_path.is_empty() {
        let install = Path::new(&item.install_path);
        if target.contains(&item.install_path) {
            return true;
        }
        if let Ok(canon) = install.canonicalize() {
            let c_str = canon.to_string_lossy();
            if target.contains(c_str.as_ref()) {
                return true;
            }
        }
        // AppImage wrapper betikleri (`t3`) bazen `APPIMAGE` veya dosya adını içerir.
        if item.source == "AppImage" {
            if let Some(fname) = install.file_name().and_then(|s| s.to_str()) {
                if target.contains(fname) {
                    return true;
                }
            }
        }
    }
    if item.package_manager == "nvm" && !item.runtime.is_empty() {
        let needle = format!("/versions/node/v{}/bin/", item.runtime);
        if let Some(pos) = target.find(&needle) {
            let after = &target[pos + needle.len()..];
            let bin = after
                .split([' ', '\t', '\n', '"', '\''])
                .next()
                .unwrap_or("");
            if item.bin_names.iter().any(|b| b == bin) {
                return true;
            }
        }
    } else if !item.runtime_prefix.as_os_str().is_empty() && !item.bin_names.is_empty() {
        let prefix_bin = item.runtime_prefix.join("bin");
        for bin in &item.bin_names {
            let full = prefix_bin.join(bin);
            if target.contains(&full.to_string_lossy().to_string()) {
                return true;
            }
        }
    }
    let home_str = home.to_string_lossy();
    if !item.bin_names.is_empty() && item.source == "Native" {
        for bin in &item.bin_names {
            let expected = PathBuf::from(home_str.as_ref())
                .join(".local/bin")
                .join(bin);
            if entry.name == *bin
                && target.contains(&expected.to_string_lossy().to_string())
            {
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
    fn maps_codex_wrapper_without_reading_sourced_env_file() {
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

        fs::write(bin_dir.join("binary-tool"), b"\x7fELF\x00exec /should/ignore").unwrap();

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

        let _ = fs::set_permissions(&secret, fs::Permissions::from_mode(0o600));
    }
}
