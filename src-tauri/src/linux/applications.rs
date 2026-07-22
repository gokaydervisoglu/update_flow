//! Linux masaüstü uygulama güncellemeleri.
//!
//! Güncelleme gerçeği apt listesinden gelir; "uygulama gibi gösterme" katmanı
//! ise freedesktop `.desktop` dosyalarından alınır. Bir `.desktop` dosyasının
//! hangi Debian paketinden geldiğini `dpkg-query -S` ile eşleştiririz. Böylece
//! `code` veya `google-chrome-stable` gibi apt paketleri kullanıcıya logo ve
//! görünen adla ayrı bir uygulama listesinde gösterilebilir.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use serde::Serialize;

use super::apt::AptPackage;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LinuxApplicationUpdate {
    pub name: String,
    pub package_name: String,
    pub current: String,
    pub available: String,
    pub origin: String,
    pub security: bool,
    pub source: String,
    pub desktop_id: String,
    pub icon_name: String,
    pub icon_path: String,
    pub summary: String,
    pub categories: Vec<String>,
}

#[derive(Clone, Debug, PartialEq)]
struct DesktopEntry {
    desktop_id: String,
    name: String,
    icon_name: String,
    summary: String,
    categories: Vec<String>,
}

pub fn enrich_apt_updates(updates: &[AptPackage]) -> Vec<LinuxApplicationUpdate> {
    let desktop_by_package = load_desktop_entries();
    updates
        .iter()
        .filter_map(|pkg| {
            let entry = desktop_by_package.get(&pkg.name)?;
            Some(LinuxApplicationUpdate {
                name: entry.name.clone(),
                package_name: pkg.name.clone(),
                current: pkg.current.clone(),
                available: pkg.available.clone(),
                origin: pkg.origin.clone(),
                security: pkg.security,
                source: "apt".to_string(),
                desktop_id: entry.desktop_id.clone(),
                icon_name: entry.icon_name.clone(),
                icon_path: resolve_icon_path(&entry.icon_name).unwrap_or_default(),
                summary: entry.summary.clone(),
                categories: entry.categories.clone(),
            })
        })
        .collect()
}

fn load_desktop_entries() -> HashMap<String, DesktopEntry> {
    let mut result = HashMap::new();
    for path in desktop_files() {
        let Ok(content) = std::fs::read_to_string(&path) else {
            continue;
        };
        let Some(entry) = parse_desktop_entry(&content, &path) else {
            continue;
        };
        let Some(package_name) = owning_package(&path) else {
            continue;
        };
        result
            .entry(package_name)
            .and_modify(|current: &mut DesktopEntry| {
                if desktop_rank(&entry) > desktop_rank(current) {
                    *current = entry.clone();
                }
            })
            .or_insert(entry);
    }
    result
}

fn desktop_files() -> Vec<PathBuf> {
    let mut files = Vec::new();
    for dir in application_dirs() {
        let Ok(entries) = std::fs::read_dir(dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path
                .extension()
                .is_some_and(|ext| ext.to_string_lossy() == "desktop")
            {
                files.push(path);
            }
        }
    }
    files
}

fn application_dirs() -> Vec<PathBuf> {
    let mut dirs = vec![PathBuf::from("/usr/share/applications")];
    if let Some(home) = std::env::var_os("HOME") {
        dirs.push(PathBuf::from(home).join(".local/share/applications"));
    }
    dirs
}

fn parse_desktop_entry(content: &str, path: &Path) -> Option<DesktopEntry> {
    let mut in_desktop_entry = false;
    let mut name = String::new();
    let mut name_tr = String::new();
    let mut icon_name = String::new();
    let mut summary = String::new();
    let mut summary_tr = String::new();
    let mut categories = Vec::new();
    let mut no_display = false;
    let mut hidden = false;
    let mut terminal = false;
    let mut entry_type = String::new();

    for raw in content.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if line.starts_with('[') && line.ends_with(']') {
            in_desktop_entry = line == "[Desktop Entry]";
            continue;
        }
        if !in_desktop_entry {
            continue;
        }
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        match key {
            "Type" => entry_type = value.to_string(),
            "Name" => name = value.to_string(),
            "Name[tr]" | "Name[tr_TR]" => name_tr = value.to_string(),
            "Icon" => icon_name = value.to_string(),
            "Comment" | "GenericName" if summary.is_empty() => summary = value.to_string(),
            "Comment[tr]" | "Comment[tr_TR]" | "GenericName[tr]" | "GenericName[tr_TR]"
                if summary_tr.is_empty() =>
            {
                summary_tr = value.to_string()
            }
            "Categories" => {
                categories = value
                    .split(';')
                    .filter(|part| !part.is_empty())
                    .map(ToString::to_string)
                    .collect();
            }
            "NoDisplay" => no_display = value.eq_ignore_ascii_case("true"),
            "Hidden" => hidden = value.eq_ignore_ascii_case("true"),
            "Terminal" => terminal = value.eq_ignore_ascii_case("true"),
            _ => {}
        }
    }

    if entry_type != "Application" || no_display || hidden || terminal {
        return None;
    }

    let name = if name_tr.is_empty() { name } else { name_tr };
    if name.is_empty() {
        return None;
    }

    let summary = if summary_tr.is_empty() {
        summary
    } else {
        summary_tr
    };

    Some(DesktopEntry {
        desktop_id: path
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default(),
        name,
        icon_name,
        summary,
        categories,
    })
}

fn owning_package(path: &Path) -> Option<String> {
    let path_text = path.to_string_lossy().to_string();
    let out = std::process::Command::new("dpkg-query")
        .args(["-S", path_text.as_str()])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let (package, _) = text.trim().split_once(':')?;
    Some(package.split(',').next()?.trim().to_string())
}

fn desktop_rank(entry: &DesktopEntry) -> i32 {
    let mut score = 0;
    if !entry.icon_name.is_empty() {
        score += 10;
    }
    if !entry.summary.is_empty() {
        score += 4;
    }
    if entry.categories.iter().any(|c| c == "Development" || c == "Network") {
        score += 2;
    }
    score
}

fn resolve_icon_path(icon_name: &str) -> Option<String> {
    if icon_name.is_empty() {
        return None;
    }
    let icon_path = Path::new(icon_name);
    if icon_path.is_absolute() && icon_path.is_file() {
        return Some(icon_path.to_string_lossy().to_string());
    }

    let mut matches = Vec::new();
    let file_names = if icon_name.contains('.') {
        vec![icon_name.to_string()]
    } else {
        vec![
            format!("{icon_name}.png"),
            format!("{icon_name}.svg"),
            format!("{icon_name}.xpm"),
        ]
    };

    for dir in icon_dirs() {
        collect_icon_matches(&dir, &file_names, 0, &mut matches);
    }

    matches.sort_by_key(|path| -icon_rank(path));
    matches
        .first()
        .map(|path| path.to_string_lossy().to_string())
}

fn icon_dirs() -> Vec<PathBuf> {
    let mut dirs = vec![
        PathBuf::from("/usr/share/pixmaps"),
        PathBuf::from("/usr/share/icons/hicolor"),
        PathBuf::from("/usr/share/icons/Yaru"),
        PathBuf::from("/usr/share/icons/Adwaita"),
    ];
    if let Some(home) = std::env::var_os("HOME") {
        dirs.push(PathBuf::from(home).join(".local/share/icons"));
    }
    dirs
}

fn collect_icon_matches(
    dir: &Path,
    file_names: &[String],
    depth: usize,
    matches: &mut Vec<PathBuf>,
) {
    if depth > 6 {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_icon_matches(&path, file_names, depth + 1, matches);
            continue;
        }
        let Some(file_name) = path.file_name().map(|s| s.to_string_lossy()) else {
            continue;
        };
        if file_names.iter().any(|name| name == file_name.as_ref()) {
            matches.push(path);
        }
    }
}

fn icon_rank(path: &Path) -> i32 {
    let text = path.to_string_lossy();
    if text.contains("scalable") || text.ends_with(".svg") {
        return 1000;
    }
    for size in [512, 256, 128, 96, 64, 48, 32, 24, 16] {
        if text.contains(&format!("/{size}x{size}/")) {
            return size;
        }
    }
    1
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_visible_desktop_entry() {
        let entry = parse_desktop_entry(
            "[Desktop Entry]\nType=Application\nName=Code\nName[tr]=Kod\nIcon=vscode\nComment=Editor\nCategories=Development;IDE;\n",
            Path::new("/usr/share/applications/code.desktop"),
        )
        .expect("entry");

        assert_eq!(entry.desktop_id, "code.desktop");
        assert_eq!(entry.name, "Kod");
        assert_eq!(entry.icon_name, "vscode");
        assert_eq!(entry.summary, "Editor");
        assert_eq!(entry.categories, vec!["Development", "IDE"]);
    }

    #[test]
    fn skips_hidden_or_non_application_entries() {
        assert!(parse_desktop_entry(
            "[Desktop Entry]\nType=Link\nName=Docs\n",
            Path::new("docs.desktop"),
        )
        .is_none());
        assert!(parse_desktop_entry(
            "[Desktop Entry]\nType=Application\nName=Hidden\nNoDisplay=true\n",
            Path::new("hidden.desktop"),
        )
        .is_none());
    }

    #[test]
    fn ranks_entries_with_icons_first() {
        let bare = DesktopEntry {
            desktop_id: "bare.desktop".to_string(),
            name: "Bare".to_string(),
            icon_name: String::new(),
            summary: String::new(),
            categories: Vec::new(),
        };
        let rich = DesktopEntry {
            desktop_id: "rich.desktop".to_string(),
            name: "Rich".to_string(),
            icon_name: "rich".to_string(),
            summary: "Useful app".to_string(),
            categories: vec!["Development".to_string()],
        };

        assert!(desktop_rank(&rich) > desktop_rank(&bare));
    }
}
