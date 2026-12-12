//! Linux masaüstü uygulama güncellemeleri.
//!
//! Güncelleme gerçeği apt listesinden gelir; "uygulama gibi gösterme" katmanı
//! ise freedesktop `.desktop` dosyalarından alınır. Bir `.desktop` dosyasının
//! hangi Debian paketinden geldiğini `dpkg-query -S` ile eşleştiririz. Böylece
//! `code` veya `google-chrome-stable` gibi apt paketleri kullanıcıya logo ve
//! görünen adla ayrı bir uygulama listesinde gösterilebilir.

use crate::process;
use std::collections::{HashMap, HashSet};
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

pub fn enrich_apt_updates(updates: &[AptPackage]) -> Result<Vec<LinuxApplicationUpdate>, String> {
    if updates.is_empty() {
        return Ok(Vec::new());
    }
    let wanted = updates.iter().map(|p| p.name.as_str()).collect();
    let desktop_by_package = load_desktop_entries(&wanted)?;
    let icons = resolve_icons(
        desktop_by_package
            .values()
            .map(|entry| entry.icon_name.as_str()),
        &icon_dirs(),
    );
    Ok(updates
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
                icon_path: icons.get(&entry.icon_name).cloned().unwrap_or_default(),
                summary: entry.summary.clone(),
                categories: entry.categories.clone(),
            })
        })
        .collect())
}

fn load_desktop_entries(wanted: &HashSet<&str>) -> Result<HashMap<String, DesktopEntry>, String> {
    let mut result = HashMap::new();
    let paths = desktop_files();
    let owners = query_owners(&paths, |batch| {
        let mut cmd = process::hidden_command("dpkg-query");
        cmd.env("LC_ALL", "C").args(["-S", "--"]).args(batch);
        let out = process::run_scan(cmd, "dpkg-query -S", std::time::Duration::from_secs(10))?;
        // 1: bazı yollar paket yöneticisine ait değil (ör. kullanıcı kısayolu).
        if !matches!(out.code, Some(0 | 1)) {
            return Err(crate::local(
                "Masaüstü dosyalarının paketleri sorgulanamadı.",
                "Could not query packages for desktop files.",
            )
            .into());
        }
        Ok(out.stdout)
    })?;
    for path in paths {
        let Some(package_name) = owners
            .get(&path)
            .filter(|name| wanted.contains(name.as_str()))
        else {
            continue;
        };
        let Ok(content) = std::fs::read_to_string(&path) else {
            continue;
        };
        let Some(entry) = parse_desktop_entry(&content, &path) else {
            continue;
        };
        result
            .entry(package_name.clone())
            .and_modify(|current: &mut DesktopEntry| {
                if desktop_rank(&entry) > desktop_rank(current) {
                    *current = entry.clone();
                }
            })
            .or_insert(entry);
    }
    Ok(result)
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

fn query_owners(
    paths: &[PathBuf],
    mut query: impl FnMut(&[&Path]) -> Result<String, String>,
) -> Result<HashMap<PathBuf, String>, String> {
    let mut owners = HashMap::new();
    // -S joker karakter yorumlar. Yalnız tam ve tek satırlık yolları gönder.
    let safe: Vec<_> = paths
        .iter()
        .map(PathBuf::as_path)
        .filter(|p| {
            p.is_absolute()
                && p.to_str()
                    .is_some_and(|s| !s.contains(['*', '?', '[', '\\', '\n', '\r']))
        })
        .collect();
    for batch in safe.chunks(128) {
        let requested: HashSet<_> = batch.iter().copied().collect();
        for line in query(batch)?.lines() {
            let Some((packages, path)) = line.split_once(": ") else {
                continue;
            };
            let path = Path::new(path);
            if !requested.contains(path) {
                continue;
            }
            let name = packages.split([',', ':']).next().unwrap_or("").trim();
            if !name.is_empty() && !name.contains(' ') {
                owners.insert(path.to_owned(), name.to_owned());
            }
        }
    }
    Ok(owners)
}

fn desktop_rank(entry: &DesktopEntry) -> i32 {
    let mut score = 0;
    if !entry.icon_name.is_empty() {
        score += 10;
    }
    if !entry.summary.is_empty() {
        score += 4;
    }
    if entry
        .categories
        .iter()
        .any(|c| c == "Development" || c == "Network")
    {
        score += 2;
    }
    score
}

// Tarama başına yalnız istenen simgeleri tut. Aynı adı kullanan
// uygulamalar ve bulunamayan simgeler için dizinler yeniden gezilmez.
fn resolve_icons<'a>(
    names: impl Iterator<Item = &'a str>,
    roots: &[PathBuf],
) -> HashMap<String, String> {
    let mut found = HashMap::new();
    let mut pending = HashSet::new();
    for name in names.filter(|s| !s.is_empty()) {
        let path = Path::new(name);
        if path.is_absolute() {
            if path.is_file() {
                found.insert(name.to_string(), name.to_string());
            }
        } else if !name.contains('/') {
            pending.insert(name);
        }
    }
    for root in roots {
        if pending.is_empty() {
            break;
        }
        collect_icon_matches(root, 0, &mut pending, &mut found);
    }
    found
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
    depth: usize,
    pending: &mut HashSet<&str>,
    found: &mut HashMap<String, String>,
) {
    if depth > 6 || pending.is_empty() {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if pending.is_empty() {
            break;
        }
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if kind.is_dir() {
            collect_icon_matches(&entry.path(), depth + 1, pending, found);
            continue;
        }
        let file = entry.file_name();
        let Some(name) = file.to_str() else {
            continue;
        };
        // Noktalı masaüstü kimlikleri de uzantısız bir simge adı olabilir.
        let stem = name
            .rsplit_once('.')
            .and_then(|(stem, ext)| matches!(ext, "svg" | "png" | "xpm").then_some(stem));
        for key in [Some(name), stem].into_iter().flatten() {
            if !pending.contains(key) {
                continue;
            }
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let rank = icon_rank(&path);
            if found
                .get(key)
                .is_none_or(|prev| icon_rank(Path::new(prev)) < rank)
            {
                found.insert(key.to_owned(), path.to_string_lossy().into_owned());
            }
            if rank == 1000 {
                pending.remove(key);
            }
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
    fn batches_exact_paths_and_keeps_partial_multiarch_matches() {
        let mut paths: Vec<_> = (0..129)
            .map(|n| PathBuf::from(format!("/apps/{n}.desktop")))
            .collect();
        paths.push("/apps/*.desktop".into());
        let mut sizes = Vec::new();
        let owners = query_owners(&paths, |batch| {
            sizes.push(batch.len());
            Ok("code:amd64: /apps/0.desktop\nother: /apps/unrelated.desktop\n".into())
        })
        .unwrap();
        assert_eq!(sizes, [128, 1]);
        assert_eq!(owners.len(), 1);
        assert_eq!(owners[&paths[0]], "code");
        assert!(query_owners(&paths, |_| Err("timeout".into())).is_err());
        assert!(enrich_apt_updates(&[]).unwrap().is_empty());
    }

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
    fn icons_share_a_scan_and_stop_at_the_best_match() {
        let root = std::env::temp_dir().join(format!("updateflow-icons-{}", std::process::id()));
        std::fs::create_dir(&root).unwrap();
        let svg = root.join("org.demo.svg");
        std::fs::write(&svg, "").unwrap();
        std::fs::write(root.join("org.demo.png"), "").unwrap();
        let mut pending = HashSet::from(["org.demo", "org.demo.svg"]);
        let mut found = HashMap::new();
        collect_icon_matches(&root, 0, &mut pending, &mut found);
        assert!(pending.is_empty());
        assert_eq!(found["org.demo"], svg.to_string_lossy());
        assert_eq!(found["org.demo.svg"], found["org.demo"]);
        std::fs::remove_file(svg).unwrap();
        let next = resolve_icons(
            ["org.demo", "org.demo", "missing"].into_iter(),
            std::slice::from_ref(&root),
        );
        assert_eq!(next.len(), 1);
        assert!(next["org.demo"].ends_with(".png"));
        std::fs::remove_dir_all(root).unwrap();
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
