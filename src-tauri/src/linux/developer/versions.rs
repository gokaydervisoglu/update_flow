//! Akıllı sürüm yönetimi (Faz L): Node.js, Python, Flutter, Java ve Rust.
//! Yalnız kurulu ve doğrulanmış kaynaklar döndürülür; IPC'den ham yol/sürüm kabul edilmez.

use super::support::{clean, exact, read, run};
use semver::Version;
use serde::Serialize;
use std::{
    collections::{BTreeMap, BTreeSet, HashMap},
    fs,
    os::unix::fs::symlink,
    path::{Path, PathBuf},
    sync::{LazyLock, Mutex},
    time::{Duration, Instant},
};

type Result<T> = std::result::Result<T, String>;

#[derive(Debug, Serialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum EolStatus {
    Supported,
    Maintenance,
    Eol,
    Unknown,
}

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct PackageDiff {
    pub only_in_active: Vec<String>,
    pub only_in_target: Vec<String>,
    pub version_diffs: Vec<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRef {
    pub project: String,
    pub file: String,
    pub required: String,
    pub matches_active: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct InstalledVersion {
    pub id: String,
    pub version: String,
    pub label: String,
    pub channel: String,
    pub eol_status: EolStatus,
    pub eol_note: String,
    pub is_active: bool,
    pub unused: bool,
    pub can_switch: bool,
    pub is_rollback: bool,
    pub command: String,
    pub compatibility_warnings: Vec<String>,
    pub package_diff: Option<PackageDiff>,
    #[serde(skip)]
    pub runtime_key: String,
    #[serde(skip)]
    pub manager: String,
    #[serde(skip)]
    pub raw_target: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeGroup {
    pub runtime: String,
    pub manager: String,
    pub active_version: Option<String>,
    pub previous_version: Option<String>,
    pub check_failed: bool,
    pub note: String,
    pub versions: Vec<InstalledVersion>,
    pub projects: Vec<ProjectRef>,
}

#[derive(Serialize, Default, Clone)]
#[serde(rename_all = "camelCase")]
pub struct VersionsReport {
    pub runtimes: Vec<RuntimeGroup>,
    pub project_scan_included: bool,
    pub project_paths: Vec<String>,
    pub errors: Vec<String>,
}

#[derive(Default)]
struct VersionSession {
    generation: u64,
    plan: Option<(Instant, Vec<InstalledVersion>)>,
    /// (runtime, manager) -> önceki aktif sürüm (geri dönüş için)
    previous: HashMap<(String, String), String>,
}

static VERSION_SESSION: LazyLock<Mutex<VersionSession>> = LazyLock::new(Default::default);

// ─── Destek sonu (EOL) ve kanal tabloları ────────────────────────────────────

fn node_channel_eol(version: &str) -> (String, EolStatus, String) {
    let major = version
        .trim_start_matches('v')
        .split('.')
        .next()
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);
    match major {
        0..=18 => (
            "EOL".into(),
            EolStatus::Eol,
            crate::local("Destek sona erdi.", "End of life.").into(),
        ),
        19 | 21 | 23 => (
            "Current (EOL)".into(),
            EolStatus::Eol,
            crate::local(
                "Tek numaralı sürüm; destek sona erdi.",
                "Odd release; end of life.",
            )
            .into(),
        ),
        20 => (
            "Maintenance LTS".into(),
            EolStatus::Eol,
            crate::local("Destek 2026-04 tarihinde sona erdi.", "Support ended 2026-04.").into(),
        ),
        22 => (
            "Maintenance LTS".into(),
            EolStatus::Maintenance,
            crate::local("LTS · Destek sonu: 2027-04", "LTS · EOL: 2027-04").into(),
        ),
        24 => (
            "Active LTS".into(),
            EolStatus::Supported,
            crate::local("Aktif LTS · Destek sonu: 2028-04", "Active LTS · EOL: 2028-04").into(),
        ),
        25 => (
            "Current".into(),
            EolStatus::Maintenance,
            crate::local("Güncel dal · Kısa destek süresi", "Current line · Short support").into(),
        ),
        26.. => (
            "Active LTS".into(),
            EolStatus::Supported,
            crate::local("Destekleniyor.", "Supported.").into(),
        ),
    }
}

fn python_channel_eol(version: &str) -> (String, EolStatus, String) {
    let mut parts = version.split('.');
    let major = parts.next().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
    let minor = parts.next().and_then(|s| s.parse::<u64>().ok()).unwrap_or(0);
    if major < 3 || (major == 3 && minor <= 10) {
        return (
            "stable".into(),
            EolStatus::Eol,
            crate::local("Destek sona erdi.", "End of life.").into(),
        );
    }
    match minor {
        11 => (
            "security".into(),
            EolStatus::Maintenance,
            crate::local("Güvenlik düzeltmeleri · Destek sonu: 2027-10", "Security fixes · EOL: 2027-10").into(),
        ),
        12 => (
            "security".into(),
            EolStatus::Maintenance,
            crate::local("Güvenlik düzeltmeleri · Destek sonu: 2028-10", "Security fixes · EOL: 2028-10").into(),
        ),
        13 => (
            "stable".into(),
            EolStatus::Supported,
            crate::local("Destekleniyor · Destek sonu: 2029-10", "Supported · EOL: 2029-10").into(),
        ),
        _ => (
            "stable".into(),
            EolStatus::Supported,
            crate::local("Destekleniyor.", "Supported.").into(),
        ),
    }
}

fn java_channel_eol(version: &str) -> (String, EolStatus, String) {
    let clean_v = version.trim_start_matches("1.");
    let major = clean_v
        .split(['.', '_', '+', '-'])
        .next()
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);
    match major {
        8 => (
            "LTS".into(),
            EolStatus::Maintenance,
            crate::local("Uzun dönem bakım (JDK 8).", "Long-term maintenance (JDK 8).").into(),
        ),
        11 => (
            "LTS".into(),
            EolStatus::Maintenance,
            crate::local("LTS · Bakım dönemi.", "LTS · Maintenance window.").into(),
        ),
        17 => (
            "LTS".into(),
            EolStatus::Supported,
            crate::local("LTS · Destekleniyor.", "LTS · Supported.").into(),
        ),
        21 => (
            "LTS".into(),
            EolStatus::Supported,
            crate::local("LTS · Destekleniyor.", "LTS · Supported.").into(),
        ),
        25.. => (
            "LTS".into(),
            EolStatus::Supported,
            crate::local("Güncel LTS · Destekleniyor.", "Current LTS · Supported.").into(),
        ),
        0 => (
            "unknown".into(),
            EolStatus::Unknown,
            crate::local("Sürüm çözümlenemedi.", "Version could not be resolved.").into(),
        ),
        _ => (
            "Feature".into(),
            EolStatus::Eol,
            crate::local(
                "LTS olmayan sürüm · Kısa destek süresi doldu.",
                "Non-LTS release · Short support window ended.",
            )
            .into(),
        ),
    }
}

fn flutter_channel_eol(channel: &str) -> (EolStatus, String) {
    match channel {
        "stable" => (
            EolStatus::Supported,
            crate::local("Kararlı kanal.", "Stable channel.").into(),
        ),
        "beta" => (
            EolStatus::Maintenance,
            crate::local("Beta kanalı · Üretim öncesi.", "Beta channel · Pre-release.").into(),
        ),
        "master" | "main" => (
            EolStatus::Maintenance,
            crate::local("Geliştirme kanalı · Kararsız olabilir.", "Development channel · May be unstable.").into(),
        ),
        _ => (
            EolStatus::Unknown,
            crate::local("Bilinmeyen kanal.", "Unknown channel.").into(),
        ),
    }
}

fn rust_channel_eol(toolchain_name: &str) -> (String, EolStatus, String) {
    if toolchain_name.starts_with("stable") {
        (
            "stable".into(),
            EolStatus::Supported,
            crate::local("Kararlı kanal.", "Stable channel.").into(),
        )
    } else if toolchain_name.starts_with("beta") {
        (
            "beta".into(),
            EolStatus::Maintenance,
            crate::local("Beta kanalı.", "Beta channel.").into(),
        )
    } else if toolchain_name.starts_with("nightly") {
        (
            "nightly".into(),
            EolStatus::Maintenance,
            crate::local("Nightly kanalı · Kararsız özellikler.", "Nightly channel · Unstable features.").into(),
        )
    } else {
        (
            "pinned".into(),
            EolStatus::Maintenance,
            crate::local(
                "Sabitlenmiş araç zinciri · Otomatik güvenlik güncellemesi almaz.",
                "Pinned toolchain · Does not receive automatic security updates.",
            )
            .into(),
        )
    }
}

// ─── Global paket okuyucuları ve fark hesaplama ─────────────────────────────

fn read_node_global_packages(prefix: &Path) -> BTreeMap<String, String> {
    let mut map = BTreeMap::new();
    let root = prefix.join("lib/node_modules");
    let Ok(entries) = fs::read_dir(&root) else {
        return map;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') || name == "npm" || name == "corepack" {
            continue;
        }
        let path = entry.path();
        if name.starts_with('@') && path.is_dir() {
            if let Ok(scoped) = fs::read_dir(&path) {
                for sub in scoped.flatten() {
                    let pkg_name = format!("{}/{}", name, sub.file_name().to_string_lossy());
                    if let Some(ver) = read_pkg_json_version(&sub.path().join("package.json")) {
                        map.insert(pkg_name, ver);
                    }
                }
            }
        } else if let Some(ver) = read_pkg_json_version(&path.join("package.json")) {
            map.insert(name, ver);
        }
    }
    map
}

fn read_pkg_json_version(path: &Path) -> Option<String> {
    let raw = read(path, 65536)?;
    let val: serde_json::Value = serde_json::from_str(&raw).ok()?;
    val["version"].as_str().map(|s| s.to_string())
}

fn read_python_site_packages(prefix: &Path) -> BTreeMap<String, String> {
    let mut map = BTreeMap::new();
    let lib = prefix.join("lib");
    let Ok(entries) = fs::read_dir(&lib) else {
        return map;
    };
    for entry in entries.flatten() {
        let dir_name = entry.file_name().to_string_lossy().into_owned();
        if !dir_name.starts_with("python") {
            continue;
        }
        let site = entry.path().join("site-packages");
        let Ok(pkgs) = fs::read_dir(&site) else {
            continue;
        };
        for pkg in pkgs.flatten() {
            let fname = pkg.file_name().to_string_lossy().into_owned();
            if !fname.ends_with(".dist-info") {
                continue;
            }
            if let Some(meta) = read(&pkg.path().join("METADATA"), 65536) {
                let mut name = None;
                let mut version = None;
                for line in meta.lines().take(30) {
                    if let Some(v) = line.strip_prefix("Name: ") {
                        name = Some(v.trim().to_string());
                    } else if let Some(v) = line.strip_prefix("Version: ") {
                        version = Some(v.trim().to_string());
                    }
                    if name.is_some() && version.is_some() {
                        break;
                    }
                }
                if let (Some(n), Some(v)) = (name, version) {
                    let lower = n.to_ascii_lowercase();
                    if lower != "pip" && lower != "setuptools" && lower != "wheel" {
                        map.insert(n, v);
                    }
                }
            }
        }
    }
    map
}

fn diff_packages(
    active: &BTreeMap<String, String>,
    target: &BTreeMap<String, String>,
) -> Option<PackageDiff> {
    let mut diff = PackageDiff::default();
    for (k, v) in active {
        match target.get(k) {
            None => diff.only_in_active.push(format!("{k}@{v}")),
            Some(tv) if tv != v => diff.version_diffs.push(format!("{k}: {v} → {tv}")),
            _ => {}
        }
    }
    for (k, v) in target {
        if !active.contains_key(k) {
            diff.only_in_target.push(format!("{k}@{v}"));
        }
    }
    if diff.only_in_active.is_empty()
        && diff.only_in_target.is_empty()
        && diff.version_diffs.is_empty()
    {
        None
    } else {
        Some(diff)
    }
}

// ─── Kalıcı proje / dizin listesi ve isteğe bağlı proje taraması ────────────

fn project_paths_file(home: &Path) -> PathBuf {
    home.join(".local/share/UpdateFlow/project_paths.json")
}

fn load_project_paths(home: &Path, errors: &mut Vec<String>) -> Vec<String> {
    let path = project_paths_file(home);
    if !path.exists() {
        return vec![];
    }
    match read(&path, 262_144)
        .ok_or_else(|| {
            crate::local(
                "Kayıtlı proje dizinleri okunamadı.",
                "Could not read saved project directories.",
            )
            .to_string()
        })
        .and_then(|raw| {
            serde_json::from_str::<Vec<String>>(&raw).map_err(|_| {
                crate::local(
                    "Kayıtlı proje dizinleri dosyası bozuk.",
                    "Saved project directories file is corrupted.",
                )
                .to_string()
            })
        }) {
        Ok(list) => list,
        Err(e) => {
            errors.push(e);
            vec![]
        }
    }
}

fn save_project_paths(home: &Path, paths: &[String]) -> Result<()> {
    let file = project_paths_file(home);
    if let Some(parent) = file.parent() {
        fs::create_dir_all(parent).map_err(|_| {
            crate::local(
                "Proje dizin listesi klasörü oluşturulamadı.",
                "Could not create directory for project paths.",
            )
        })?;
    }
    let json = serde_json::to_string_pretty(paths).map_err(|_| {
        crate::local(
            "Proje dizin listesi kaydedilemedi.",
            "Could not serialize project paths.",
        )
    })?;
    fs::write(&file, json).map_err(|_| {
        crate::local(
            "Proje dizin listesi yazılamadı.",
            "Could not write project paths file.",
        )
    })?;
    Ok(())
}

fn resolve_user_dir(home: &Path, raw: &str) -> Result<PathBuf> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(crate::local("Dizin yolu boş olamaz.", "Directory path cannot be empty.").into());
    }
    let expanded = if trimmed == "~" {
        home.to_path_buf()
    } else if let Some(rest) = trimmed.strip_prefix("~/") {
        home.join(rest)
    } else {
        PathBuf::from(trimmed)
    };
    let canon = expanded.canonicalize().map_err(|_| {
        local_format!(
            "Dizin bulunamadı: {}",
            "Directory not found: {}",
            trimmed
        )
    })?;
    if !canon.is_dir() {
        return Err(local_format!(
            "Belirtilen yol bir dizin değil: {}",
            "Path is not a directory: {}",
            trimmed
        ));
    }
    Ok(canon)
}

fn add_project_path(home: &Path, raw: &str) -> Result<Vec<String>> {
    let canon = resolve_user_dir(home, raw)?;
    let normalized = canon.to_string_lossy().into_owned();
    let mut ignored = vec![];
    let mut list = load_project_paths(home, &mut ignored);
    if !list.iter().any(|p| p == &normalized) {
        list.push(normalized);
        save_project_paths(home, &list)?;
    }
    Ok(list)
}

fn remove_project_path(home: &Path, target: &str) -> Result<Vec<String>> {
    let mut ignored = vec![];
    let mut list = load_project_paths(home, &mut ignored);
    list.retain(|p| p != target);
    save_project_paths(home, &list)?;
    Ok(list)
}

fn scan_projects_in(
    saved_paths: &[String],
    errors: &mut Vec<String>,
) -> HashMap<String, Vec<ProjectRef>> {
    let mut found: HashMap<String, Vec<ProjectRef>> = HashMap::new();
    let mut visited = 0usize;
    let max_dirs = 512usize;

    for raw in saved_paths {
        let root = PathBuf::from(raw);
        if !root.is_dir() {
            errors.push(local_format!(
                "Kayıtlı proje dizini bulunamadı: {}",
                "Saved project directory not found: {}",
                raw
            ));
            continue;
        }
        walk_projects(&root, 0, 3, &mut visited, max_dirs, &mut found);
    }
    found
}

fn walk_projects(
    dir: &Path,
    depth: usize,
    max_depth: usize,
    visited: &mut usize,
    max_dirs: usize,
    out: &mut HashMap<String, Vec<ProjectRef>>,
) {
    if depth > max_depth || *visited >= max_dirs {
        return;
    }
    *visited += 1;

    let project_name = dir
        .file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| dir.to_string_lossy().into_owned());

    // Node.js
    for file in [".nvmrc", ".node-version"] {
        if let Some(raw) = read(&dir.join(file), 256) {
            let req = raw.lines().next().unwrap_or("").trim().to_string();
            if !req.is_empty() {
                out.entry("Node.js".into()).or_default().push(ProjectRef {
                    project: project_name.clone(),
                    file: file.into(),
                    required: req,
                    matches_active: false,
                });
            }
        }
    }

    // Python
    if let Some(raw) = read(&dir.join(".python-version"), 256) {
        let req = raw.lines().next().unwrap_or("").trim().to_string();
        if !req.is_empty() {
            out.entry("Python".into()).or_default().push(ProjectRef {
                project: project_name.clone(),
                file: ".python-version".into(),
                required: req,
                matches_active: false,
            });
        }
    }

    // Flutter
    if let Some(raw) = read(&dir.join(".fvmrc"), 4096) {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
            if let Some(req) = val["flutter"].as_str() {
                out.entry("Flutter".into()).or_default().push(ProjectRef {
                    project: project_name.clone(),
                    file: ".fvmrc".into(),
                    required: req.to_string(),
                    matches_active: false,
                });
            }
        }
    }

    // Java
    if let Some(raw) = read(&dir.join(".java-version"), 256) {
        let req = raw.lines().next().unwrap_or("").trim().to_string();
        if !req.is_empty() {
            out.entry("Java".into()).or_default().push(ProjectRef {
                project: project_name.clone(),
                file: ".java-version".into(),
                required: req,
                matches_active: false,
            });
        }
    }
    if let Some(raw) = read(&dir.join(".sdkmanrc"), 2048) {
        for line in raw.lines() {
            if let Some(req) = line.trim().strip_prefix("java=") {
                if !req.trim().is_empty() {
                    out.entry("Java".into()).or_default().push(ProjectRef {
                        project: project_name.clone(),
                        file: ".sdkmanrc".into(),
                        required: req.trim().to_string(),
                        matches_active: false,
                    });
                }
            }
        }
    }

    // Rust
    if let Some(raw) = read(&dir.join("rust-toolchain.toml"), 4096) {
        for line in raw.lines() {
            let trimmed = line.trim();
            if let Some(rest) = trimmed.strip_prefix("channel") {
                if let Some(val) = rest.split_once('=').map(|(_, v)| v.trim().trim_matches('"')) {
                    if !val.is_empty() {
                        out.entry("Rust".into()).or_default().push(ProjectRef {
                            project: project_name.clone(),
                            file: "rust-toolchain.toml".into(),
                            required: val.to_string(),
                            matches_active: false,
                        });
                    }
                }
            }
        }
    } else if let Some(raw) = read(&dir.join("rust-toolchain"), 256) {
        let req = raw.lines().next().unwrap_or("").trim().to_string();
        if !req.is_empty() {
            out.entry("Rust".into()).or_default().push(ProjectRef {
                project: project_name.clone(),
                file: "rust-toolchain".into(),
                required: req,
                matches_active: false,
            });
        }
    }

    if depth == max_depth {
        return;
    }

    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let name_str = name.to_string_lossy();
        if name_str.starts_with('.')
            || name_str == "node_modules"
            || name_str == "target"
            || name_str == "build"
            || name_str == "dist"
            || name_str == ".git"
        {
            continue;
        }
        let path = entry.path();
        if path.symlink_metadata().is_ok_and(|m| m.is_dir()) {
            walk_projects(&path, depth + 1, max_depth, visited, max_dirs, out);
        }
    }
}

fn version_matches_req(version: &str, req: &str) -> bool {
    let v = version.trim_start_matches('v');
    let r = req.trim_start_matches('v');
    v == r || v.starts_with(&format!("{r}.")) || v.starts_with(&format!("{r}-"))
}

// ─── Çalışma zamanı tarayıcıları ────────────────────────────────────────────

fn scan_node(
    home: &Path,
    previous: &HashMap<(String, String), String>,
    projects: &[ProjectRef],
    errors: &mut Vec<String>,
) -> Option<RuntimeGroup> {
    let nvm_root = home.join(".nvm/versions/node");
    if !nvm_root.is_dir() {
        return None;
    }
    let default_raw = read(&home.join(".nvm/alias/default"), 128).map(|s| s.trim().to_string());
    let mut aliases = BTreeSet::new();
    if let Ok(entries) = fs::read_dir(home.join(".nvm/alias")) {
        for e in entries.flatten() {
            if let Some(val) = read(&e.path(), 128) {
                aliases.insert(val.trim().trim_start_matches('v').to_string());
            }
        }
    }

    let mut dirs: Vec<(Version, PathBuf, String)> = vec![];
    let entries = match fs::read_dir(&nvm_root) {
        Ok(e) => e,
        Err(_) => {
            errors.push(
                crate::local(
                    "Node.js · NVM sürüm dizini okunamadı.",
                    "Node.js · Could not read NVM versions directory.",
                )
                .into(),
            );
            return Some(RuntimeGroup {
                runtime: "Node.js".into(),
                manager: "NVM".into(),
                active_version: None,
                previous_version: None,
                check_failed: true,
                note: crate::local(
                    "NVM dizini okunamadı.",
                    "Could not read NVM directory.",
                )
                .into(),
                versions: vec![],
                projects: vec![],
            });
        }
    };

    for entry in entries.flatten() {
        let p = entry.path();
        if !exact(&p) || !p.join("bin/node").is_file() {
            continue;
        }
        let fname = entry.file_name().to_string_lossy().into_owned();
        if let Some(v) = fname
            .strip_prefix('v')
            .and_then(|s| Version::parse(s).ok())
            .filter(|v| v.pre.is_empty() && v.build.is_empty())
        {
            dirs.push((v, p, fname));
        }
    }
    if dirs.is_empty() {
        return None;
    }
    dirs.sort_by(|a, b| b.0.cmp(&a.0));

    let active_ver = default_raw.as_deref().and_then(|d| {
        let clean_d = d.trim_start_matches('v');
        dirs.iter()
            .find(|(v, _, _)| v.to_string() == clean_d)
            .map(|(v, _, _)| v.to_string())
    });

    let active_pkgs = active_ver
        .as_deref()
        .and_then(|av| dirs.iter().find(|(v, _, _)| v.to_string() == av))
        .map(|(_, p, _)| read_node_global_packages(p))
        .unwrap_or_default();

    let prev = previous
        .get(&("Node.js".into(), "NVM".into()))
        .cloned()
        .filter(|pv| Some(pv.as_str()) != active_ver.as_deref())
        .filter(|pv| dirs.iter().any(|(v, _, _)| v.to_string() == *pv));

    let mut versions = vec![];
    for (v, path, raw_name) in &dirs {
        let ver_str = v.to_string();
        let is_active = active_ver.as_deref() == Some(ver_str.as_str());
        let (channel, eol_status, eol_note) = node_channel_eol(&ver_str);
        let pkgs = read_node_global_packages(path);
        let pkg_diff = if !is_active && active_ver.is_some() {
            diff_packages(&active_pkgs, &pkgs)
        } else {
            None
        };

        let used_by_project = projects
            .iter()
            .any(|pr| version_matches_req(&ver_str, &pr.required));
        let unused = !is_active && !aliases.contains(&ver_str) && !used_by_project;

        let mut warnings = vec![];
        if !is_active {
            if eol_status == EolStatus::Eol {
                warnings.push(
                    crate::local(
                        "Hedef sürümün desteği sona ermiş.",
                        "Target version has reached end of life.",
                    )
                    .into(),
                );
            }
            if let Some(av) = active_ver.as_deref().and_then(|s| Version::parse(s).ok()) {
                if v.major != av.major {
                    warnings.push(local_format!(
                        "Ana sürüm değişimi (v{} → v{}): yerel eklentiler yeniden derlenebilir.",
                        "Major version change (v{} → v{}): native addons may need rebuild.",
                        av.major,
                        v.major
                    ));
                }
            }
            if let Some(diff) = &pkg_diff {
                if !diff.only_in_active.is_empty() {
                    warnings.push(local_format!(
                        "Aktif sürümdeki {} global paket hedefte yok.",
                        "{} global package(s) from active version missing in target.",
                        diff.only_in_active.len()
                    ));
                }
            }
        }

        let is_rollback = prev.as_deref() == Some(ver_str.as_str());
        versions.push(InstalledVersion {
            id: String::new(),
            version: ver_str.clone(),
            label: raw_name.clone(),
            channel,
            eol_status,
            eol_note,
            is_active,
            unused,
            can_switch: !is_active && home.join(".nvm/nvm.sh").is_file(),
            is_rollback,
            command: format!("nvm alias default {raw_name}"),
            compatibility_warnings: warnings,
            package_diff: pkg_diff,
            runtime_key: "Node.js".into(),
            manager: "NVM".into(),
            raw_target: raw_name.clone(),
        });
    }

    let proj_refs = projects
        .iter()
        .cloned()
        .map(|mut pr| {
            pr.matches_active = active_ver
                .as_deref()
                .is_some_and(|av| version_matches_req(av, &pr.required));
            pr
        })
        .collect();

    Some(RuntimeGroup {
        runtime: "Node.js".into(),
        manager: "NVM".into(),
        active_version: active_ver,
        previous_version: prev,
        check_failed: false,
        note: crate::local(
            "NVM varsayılan sürümü yeni terminallerde geçerli olur.",
            "NVM default version applies to new terminals.",
        )
        .into(),
        versions,
        projects: proj_refs,
    })
}

fn scan_python(
    home: &Path,
    previous: &HashMap<(String, String), String>,
    projects: &[ProjectRef],
) -> Vec<RuntimeGroup> {
    let mut groups = vec![];

    // 1. pyenv
    let pyenv_root = home.join(".pyenv/versions");
    if pyenv_root.is_dir() {
        let active_ver = read(&home.join(".pyenv/version"), 128)
            .map(|s| s.lines().next().unwrap_or("").trim().to_string())
            .filter(|s| !s.is_empty());

        let mut entries: Vec<(String, PathBuf)> = vec![];
        if let Ok(rd) = fs::read_dir(&pyenv_root) {
            for e in rd.flatten() {
                let p = e.path();
                if exact(&p) && p.join("bin/python3").is_file() {
                    entries.push((e.file_name().to_string_lossy().into_owned(), p));
                }
            }
        }
        if !entries.is_empty() {
            entries.sort_by(|a, b| b.0.cmp(&a.0));
            let active_pkgs = active_ver
                .as_deref()
                .and_then(|av| entries.iter().find(|(v, _)| v == av))
                .map(|(_, p)| read_python_site_packages(p))
                .unwrap_or_default();

            let prev = previous
                .get(&("Python".into(), "pyenv".into()))
                .cloned()
                .filter(|pv| Some(pv.as_str()) != active_ver.as_deref())
                .filter(|pv| entries.iter().any(|(v, _)| v == pv));

            let mut versions = vec![];
            for (ver, path) in &entries {
                let is_active = active_ver.as_deref() == Some(ver.as_str());
                let (channel, eol_status, eol_note) = python_channel_eol(ver);
                let pkgs = read_python_site_packages(path);
                let pkg_diff = if !is_active && active_ver.is_some() {
                    diff_packages(&active_pkgs, &pkgs)
                } else {
                    None
                };
                let used_by_project = projects
                    .iter()
                    .any(|pr| version_matches_req(ver, &pr.required));
                let unused = !is_active && !used_by_project;

                let mut warnings = vec![];
                if !is_active {
                    if eol_status == EolStatus::Eol {
                        warnings.push(
                            crate::local(
                                "Hedef Python sürümünün desteği sona ermiş.",
                                "Target Python version has reached end of life.",
                            )
                            .into(),
                        );
                    }
                    if let Some(av) = &active_ver {
                        if av.split('.').take(2).collect::<Vec<_>>()
                            != ver.split('.').take(2).collect::<Vec<_>>()
                        {
                            warnings.push(
                                crate::local(
                                    "Farklı Python minor sürümü: sanal ortamlar (venv) yeniden oluşturulmalıdır.",
                                    "Different Python minor version: virtual environments (venv) should be recreated.",
                                )
                                .into(),
                            );
                        }
                    }
                }

                versions.push(InstalledVersion {
                    id: String::new(),
                    version: ver.clone(),
                    label: ver.clone(),
                    channel,
                    eol_status,
                    eol_note,
                    is_active,
                    unused,
                    can_switch: !is_active,
                    is_rollback: prev.as_deref() == Some(ver.as_str()),
                    command: format!("pyenv global {ver}"),
                    compatibility_warnings: warnings,
                    package_diff: pkg_diff,
                    runtime_key: "Python".into(),
                    manager: "pyenv".into(),
                    raw_target: ver.clone(),
                });
            }

            let proj_refs = projects
                .iter()
                .cloned()
                .map(|mut pr| {
                    pr.matches_active = active_ver
                        .as_deref()
                        .is_some_and(|av| version_matches_req(av, &pr.required));
                    pr
                })
                .collect();

            groups.push(RuntimeGroup {
                runtime: "Python".into(),
                manager: "pyenv".into(),
                active_version: active_ver,
                previous_version: prev,
                check_failed: false,
                note: crate::local(
                    "pyenv global sürümü ~/.pyenv/version üzerinden yönetilir.",
                    "pyenv global version is managed via ~/.pyenv/version.",
                )
                .into(),
                versions,
                projects: proj_refs,
            });
        }
    }

    // 2. uv Python
    let uv_root = home.join(".local/share/uv/python");
    if uv_root.is_dir() {
        let mut entries: Vec<(String, PathBuf)> = vec![];
        if let Ok(rd) = fs::read_dir(&uv_root) {
            for e in rd.flatten() {
                let p = e.path();
                if !exact(&p) || !p.join("bin/python3").is_file() {
                    continue;
                }
                if let Some(v) = e
                    .file_name()
                    .to_str()
                    .and_then(|s| s.strip_prefix("cpython-"))
                    .and_then(|s| s.split('-').next())
                {
                    entries.push((v.to_string(), p));
                }
            }
        }
        if !entries.is_empty() {
            entries.sort_by(|a, b| b.0.cmp(&a.0));
            let active_ver = entries.first().map(|(v, _)| v.clone());
            let mut versions = vec![];
            for (idx, (ver, _)) in entries.iter().enumerate() {
                let is_active = idx == 0;
                let (channel, eol_status, eol_note) = python_channel_eol(ver);
                let used_by_project = projects
                    .iter()
                    .any(|pr| version_matches_req(ver, &pr.required));
                versions.push(InstalledVersion {
                    id: String::new(),
                    version: ver.clone(),
                    label: format!("cpython-{ver}"),
                    channel,
                    eol_status,
                    eol_note,
                    is_active,
                    unused: !is_active && !used_by_project,
                    can_switch: false,
                    is_rollback: false,
                    command: String::new(),
                    compatibility_warnings: vec![],
                    package_diff: None,
                    runtime_key: "Python".into(),
                    manager: "uv".into(),
                    raw_target: ver.clone(),
                });
            }
            let proj_refs = projects
                .iter()
                .cloned()
                .map(|mut pr| {
                    pr.matches_active = active_ver
                        .as_deref()
                        .is_some_and(|av| version_matches_req(av, &pr.required));
                    pr
                })
                .collect();
            groups.push(RuntimeGroup {
                runtime: "Python".into(),
                manager: "uv".into(),
                active_version: active_ver,
                previous_version: None,
                check_failed: false,
                note: crate::local(
                    "uv kurulumları proje bazlı kullanılır; global geçiş desteklenmez.",
                    "uv installations are project-scoped; global switching is not supported.",
                )
                .into(),
                versions,
                projects: proj_refs,
            });
        }
    }

    groups
}

fn scan_flutter(home: &Path, projects: &[ProjectRef]) -> Option<RuntimeGroup> {
    let manifest_path = home.join("flutter/bin/cache/flutter.version.json");
    let raw = read(&manifest_path, 65536)?;
    let data: serde_json::Value = serde_json::from_str(&raw).ok()?;
    let ver = data["flutterVersion"].as_str()?.to_string();
    let channel = data["channel"].as_str().unwrap_or("unknown").to_string();
    let dart = data["dartSdkVersion"].as_str().unwrap_or("");
    let (eol_status, eol_note) = flutter_channel_eol(&channel);

    let mut warnings = vec![];
    if channel != "stable" {
        warnings.push(
            crate::local(
                "Kararlı olmayan Flutter kanalı kullanılıyor.",
                "Using a non-stable Flutter channel.",
            )
            .into(),
        );
    }

    let proj_refs = projects
        .iter()
        .cloned()
        .map(|mut pr| {
            pr.matches_active = version_matches_req(&ver, &pr.required);
            pr
        })
        .collect();

    let label = if dart.is_empty() {
        ver.clone()
    } else {
        format!("{ver} (Dart {dart})")
    };

    Some(RuntimeGroup {
        runtime: "Flutter".into(),
        manager: "Flutter SDK".into(),
        active_version: Some(ver.clone()),
        previous_version: None,
        check_failed: false,
        note: crate::local(
            "Standart ~/flutter kurulumu.",
            "Standard ~/flutter installation.",
        )
        .into(),
        versions: vec![InstalledVersion {
            id: String::new(),
            version: ver.clone(),
            label,
            channel,
            eol_status,
            eol_note,
            is_active: true,
            unused: false,
            can_switch: false,
            is_rollback: false,
            command: String::new(),
            compatibility_warnings: warnings,
            package_diff: None,
            runtime_key: "Flutter".into(),
            manager: "Flutter SDK".into(),
            raw_target: ver,
        }],
        projects: proj_refs,
    })
}

fn scan_java(
    home: &Path,
    previous: &HashMap<(String, String), String>,
    projects: &[ProjectRef],
) -> Option<RuntimeGroup> {
    let sdkman_java = home.join(".sdkman/candidates/java");
    if !sdkman_java.is_dir() {
        return None;
    }

    let current_link = sdkman_java.join("current");
    let active_dir_name = fs::read_link(&current_link)
        .ok()
        .and_then(|t| t.file_name().map(|f| f.to_string_lossy().into_owned()));

    let mut entries: Vec<(String, String)> = vec![];
    if let Ok(rd) = fs::read_dir(&sdkman_java) {
        for e in rd.flatten() {
            let fname = e.file_name().to_string_lossy().into_owned();
            if fname == "current" {
                continue;
            }
            let p = e.path();
            if !exact(&p) || !p.join("bin/java").is_file() {
                continue;
            }
            let parsed_ver = read(&p.join("release"), 8192)
                .and_then(|r| {
                    r.lines()
                        .find_map(|l| l.strip_prefix("JAVA_VERSION="))
                        .map(|v| v.trim().trim_matches('"').to_string())
                })
                .unwrap_or_else(|| fname.clone());
            entries.push((fname, parsed_ver));
        }
    }
    if entries.is_empty() {
        return None;
    }
    entries.sort_by(|a, b| b.0.cmp(&a.0));

    let active_ver = active_dir_name.as_deref().and_then(|ad| {
        entries
            .iter()
            .find(|(dir, _)| dir == ad)
            .map(|(_, v)| v.clone())
    });

    let prev = previous
        .get(&("Java".into(), "SDKMAN!".into()))
        .cloned()
        .filter(|pv| Some(pv.as_str()) != active_dir_name.as_deref())
        .filter(|pv| entries.iter().any(|(dir, _)| dir == pv));

    let mut versions = vec![];
    for (dir_name, ver) in &entries {
        let is_active = active_dir_name.as_deref() == Some(dir_name.as_str());
        let (channel, eol_status, eol_note) = java_channel_eol(ver);
        let used_by_project = projects
            .iter()
            .any(|pr| version_matches_req(ver, &pr.required) || pr.required == *dir_name);
        let unused = !is_active && !used_by_project;

        let mut warnings = vec![];
        if !is_active {
            if eol_status == EolStatus::Eol {
                warnings.push(
                    crate::local(
                        "LTS olmayan veya desteği bitmiş JDK sürümü.",
                        "Non-LTS or end-of-life JDK version.",
                    )
                    .into(),
                );
            }
            if let Some(av) = &active_ver {
                let a_maj = av.split('.').next().unwrap_or("");
                let t_maj = ver.split('.').next().unwrap_or("");
                if a_maj != t_maj {
                    warnings.push(local_format!(
                        "Ana JDK değişimi ({a_maj} → {t_maj}): derleme ve sınıf dosyası uyumluluğunu kontrol edin.",
                        "Major JDK change ({a_maj} → {t_maj}): verify build and bytecode compatibility."
                    ));
                }
            }
        }

        versions.push(InstalledVersion {
            id: String::new(),
            version: ver.clone(),
            label: dir_name.clone(),
            channel,
            eol_status,
            eol_note,
            is_active,
            unused,
            can_switch: !is_active,
            is_rollback: prev.as_deref() == Some(dir_name.as_str()),
            command: format!("sdk default java {dir_name}"),
            compatibility_warnings: warnings,
            package_diff: None,
            runtime_key: "Java".into(),
            manager: "SDKMAN!".into(),
            raw_target: dir_name.clone(),
        });
    }

    let proj_refs = projects
        .iter()
        .cloned()
        .map(|mut pr| {
            pr.matches_active = active_ver
                .as_deref()
                .is_some_and(|av| version_matches_req(av, &pr.required))
                || active_dir_name.as_deref() == Some(pr.required.as_str());
            pr
        })
        .collect();

    Some(RuntimeGroup {
        runtime: "Java".into(),
        manager: "SDKMAN!".into(),
        active_version: active_ver,
        previous_version: prev,
        check_failed: false,
        note: crate::local(
            "SDKMAN! varsayılan JDK bağlantısı (~/.sdkman/candidates/java/current) güncellenir.",
            "Updates SDKMAN! default JDK symlink (~/.sdkman/candidates/java/current).",
        )
        .into(),
        versions,
        projects: proj_refs,
    })
}

fn scan_rust(
    home: &Path,
    previous: &HashMap<(String, String), String>,
    projects: &[ProjectRef],
) -> Option<RuntimeGroup> {
    let toolchains_dir = home.join(".rustup/toolchains");
    if !toolchains_dir.is_dir() {
        return None;
    }

    let default_toolchain = read(&home.join(".rustup/settings.toml"), 16384).and_then(|s| {
        s.lines().find_map(|line| {
            let trimmed = line.trim();
            trimmed
                .strip_prefix("default_toolchain")
                .and_then(|r| r.split_once('='))
                .map(|(_, v)| v.trim().trim_matches('"').to_string())
        })
    });

    let mut entries: Vec<(String, String)> = vec![];
    if let Ok(rd) = fs::read_dir(&toolchains_dir) {
        for e in rd.flatten() {
            let p = e.path();
            if !exact(&p) || !p.join("bin/rustc").is_file() {
                continue;
            }
            let tc_name = e.file_name().to_string_lossy().into_owned();
            let ver = read(
                &p.join("lib/rustlib/multirust-channel-manifest.toml"),
                8 * 1024 * 1024,
            )
            .and_then(|data| {
                data.split_once("[pkg.rustc]")
                    .and_then(|(_, s)| s.trim_start().strip_prefix("version = \""))
                    .and_then(|s| s.split_whitespace().next())
                    .map(|s| s.to_string())
            })
            .unwrap_or_else(|| tc_name.clone());
            entries.push((tc_name, ver));
        }
    }
    if entries.is_empty() {
        return None;
    }
    entries.sort_by(|a, b| a.0.cmp(&b.0));

    let active_tc = default_toolchain.as_deref().and_then(|dt| {
        entries
            .iter()
            .find(|(tc, _)| tc == dt || tc.starts_with(&format!("{dt}-")))
            .map(|(tc, _)| tc.clone())
    });
    let active_ver = active_tc.as_deref().and_then(|atc| {
        entries
            .iter()
            .find(|(tc, _)| tc == atc)
            .map(|(_, v)| v.clone())
    });

    let prev = previous
        .get(&("Rust".into(), "rustup".into()))
        .cloned()
        .filter(|pv| Some(pv.as_str()) != active_tc.as_deref())
        .filter(|pv| entries.iter().any(|(tc, _)| tc == pv));

    let has_rustup = home.join(".cargo/bin/rustup").is_file();

    let mut versions = vec![];
    for (tc_name, ver) in &entries {
        let is_active = active_tc.as_deref() == Some(tc_name.as_str());
        let (channel, eol_status, eol_note) = rust_channel_eol(tc_name);
        let used_by_project = projects
            .iter()
            .any(|pr| tc_name.starts_with(&pr.required) || version_matches_req(ver, &pr.required));
        let unused = !is_active && !used_by_project;

        let mut warnings = vec![];
        if !is_active {
            if channel == "nightly" || channel == "beta" {
                warnings.push(
                    crate::local(
                        "Kararlı olmayan Rust kanalına geçiş derleme davranışını değiştirebilir.",
                        "Switching to a non-stable Rust channel may change build behavior.",
                    )
                    .into(),
                );
            } else if channel == "pinned" {
                warnings.push(
                    crate::local(
                        "Sabitlenmiş araç zinciri güncel MSRV gereksinimlerini karşılamayabilir.",
                        "Pinned toolchain may not satisfy newer MSRV requirements.",
                    )
                    .into(),
                );
            }
        }

        versions.push(InstalledVersion {
            id: String::new(),
            version: ver.clone(),
            label: tc_name.clone(),
            channel,
            eol_status,
            eol_note,
            is_active,
            unused,
            can_switch: !is_active && has_rustup,
            is_rollback: prev.as_deref() == Some(tc_name.as_str()),
            command: format!("rustup default {tc_name}"),
            compatibility_warnings: warnings,
            package_diff: None,
            runtime_key: "Rust".into(),
            manager: "rustup".into(),
            raw_target: tc_name.clone(),
        });
    }

    let proj_refs = projects
        .iter()
        .cloned()
        .map(|mut pr| {
            pr.matches_active = active_tc
                .as_deref()
                .is_some_and(|atc| atc.starts_with(&pr.required))
                || active_ver
                    .as_deref()
                    .is_some_and(|av| version_matches_req(av, &pr.required));
            pr
        })
        .collect();

    Some(RuntimeGroup {
        runtime: "Rust".into(),
        manager: "rustup".into(),
        active_version: active_ver,
        previous_version: prev,
        check_failed: false,
        note: crate::local(
            "rustup varsayılan araç zinciri değiştirilir.",
            "Changes the default rustup toolchain.",
        )
        .into(),
        versions,
        projects: proj_refs,
    })
}

fn collect_versions(
    home: &Path,
    include_projects: bool,
    generation: u64,
    previous: &HashMap<(String, String), String>,
) -> VersionsReport {
    let mut report = VersionsReport {
        runtimes: vec![],
        project_scan_included: include_projects,
        project_paths: vec![],
        errors: vec![],
    };

    let saved_paths = load_project_paths(home, &mut report.errors);
    report.project_paths = saved_paths.clone();

    let project_map = if include_projects {
        scan_projects_in(&saved_paths, &mut report.errors)
    } else {
        HashMap::new()
    };

    if let Some(g) = scan_node(
        home,
        previous,
        project_map.get("Node.js").map(Vec::as_slice).unwrap_or(&[]),
        &mut report.errors,
    ) {
        report.runtimes.push(g);
    }
    for g in scan_python(
        home,
        previous,
        project_map.get("Python").map(Vec::as_slice).unwrap_or(&[]),
    ) {
        report.runtimes.push(g);
    }
    if let Some(g) = scan_flutter(
        home,
        project_map.get("Flutter").map(Vec::as_slice).unwrap_or(&[]),
    ) {
        report.runtimes.push(g);
    }
    if let Some(g) = scan_java(
        home,
        previous,
        project_map.get("Java").map(Vec::as_slice).unwrap_or(&[]),
    ) {
        report.runtimes.push(g);
    }
    if let Some(g) = scan_rust(
        home,
        previous,
        project_map.get("Rust").map(Vec::as_slice).unwrap_or(&[]),
    ) {
        report.runtimes.push(g);
    }

    let mut idx = 0usize;
    for group in &mut report.runtimes {
        for v in &mut group.versions {
            v.id = format!("ver-{generation}-{idx}");
            idx += 1;
        }
    }

    report
}

// ─── Geçiş ve geri dönüş uygulaması ─────────────────────────────────────────

fn apply_switch(home: &Path, item: &InstalledVersion) -> Result<(String, Option<String>)> {
    match (item.runtime_key.as_str(), item.manager.as_str()) {
        ("Node.js", "NVM") => {
            let prev = read(&home.join(".nvm/alias/default"), 128)
                .map(|s| s.trim().trim_start_matches('v').to_string())
                .filter(|s| !s.is_empty());
            let target_dir = home.join(".nvm/versions/node").join(&item.raw_target);
            if !exact(&target_dir) || !target_dir.join("bin/node").is_file() {
                return Err(crate::local(
                    "Hedef Node.js kurulumu doğrulanamadı.",
                    "Could not verify target Node.js installation.",
                )
                .into());
            }
            let nvm_sh = home.join(".nvm/nvm.sh");
            let mut cmd = clean(Path::new("/usr/bin/bash"), home);
            cmd.env("NVM_DIR", home.join(".nvm")).args([
                "-c",
                ". \"$1\" --no-use && nvm alias default \"$2\"",
                "updateflow",
                &nvm_sh.to_string_lossy(),
                &item.raw_target,
            ]);
            run(cmd, 30)?;
            let after = read(&home.join(".nvm/alias/default"), 128)
                .map(|s| s.trim().to_string())
                .unwrap_or_default();
            if after != item.raw_target && after.trim_start_matches('v') != item.version {
                return Err(crate::local(
                    "NVM varsayılan sürüm değişikliği doğrulanamadı.",
                    "Could not verify NVM default version change.",
                )
                .into());
            }
            Ok((
                local_format!(
                    "Node.js varsayılan sürümü {} olarak ayarlandı.",
                    "Node.js default version set to {}.",
                    item.version
                ),
                prev,
            ))
        }
        ("Python", "pyenv") => {
            let version_file = home.join(".pyenv/version");
            let prev = read(&version_file, 128)
                .map(|s| s.lines().next().unwrap_or("").trim().to_string())
                .filter(|s| !s.is_empty());
            let target_dir = home.join(".pyenv/versions").join(&item.raw_target);
            if !exact(&target_dir) || !target_dir.join("bin/python3").is_file() {
                return Err(crate::local(
                    "Hedef Python kurulumu doğrulanamadı.",
                    "Could not verify target Python installation.",
                )
                .into());
            }
            fs::write(&version_file, format!("{}\n", item.raw_target)).map_err(|_| {
                crate::local(
                    "pyenv sürüm dosyası yazılamadı.",
                    "Could not write pyenv version file.",
                )
            })?;
            Ok((
                local_format!(
                    "Python (pyenv) global sürümü {} olarak ayarlandı.",
                    "Python (pyenv) global version set to {}.",
                    item.version
                ),
                prev,
            ))
        }
        ("Java", "SDKMAN!") => {
            let base = home.join(".sdkman/candidates/java");
            let current_link = base.join("current");
            let prev = fs::read_link(&current_link)
                .ok()
                .and_then(|t| t.file_name().map(|f| f.to_string_lossy().into_owned()));
            let target_dir = base.join(&item.raw_target);
            if !exact(&target_dir) || !target_dir.join("bin/java").is_file() {
                return Err(crate::local(
                    "Hedef JDK kurulumu doğrulanamadı.",
                    "Could not verify target JDK installation.",
                )
                .into());
            }
            let tmp_link = base.join(format!(".current-tmp-{}", std::process::id()));
            let _ = fs::remove_file(&tmp_link);
            symlink(&target_dir, &tmp_link).map_err(|_| {
                crate::local(
                    "JDK bağlantısı oluşturulamadı.",
                    "Could not create JDK symlink.",
                )
            })?;
            fs::rename(&tmp_link, &current_link).map_err(|_| {
                let _ = fs::remove_file(&tmp_link);
                crate::local(
                    "JDK varsayılan bağlantısı güncellenemedi.",
                    "Could not update default JDK symlink.",
                )
            })?;
            Ok((
                local_format!(
                    "Java (SDKMAN!) varsayılan sürümü {} olarak ayarlandı.",
                    "Java (SDKMAN!) default version set to {}.",
                    item.label
                ),
                prev,
            ))
        }
        ("Rust", "rustup") => {
            let prev = read(&home.join(".rustup/settings.toml"), 16384).and_then(|s| {
                s.lines().find_map(|line| {
                    line.trim()
                        .strip_prefix("default_toolchain")
                        .and_then(|r| r.split_once('='))
                        .map(|(_, v)| v.trim().trim_matches('"').to_string())
                })
            });
            let rustup = home.join(".cargo/bin/rustup");
            let target_dir = home.join(".rustup/toolchains").join(&item.raw_target);
            if !rustup.is_file() || !exact(&target_dir) || !target_dir.join("bin/rustc").is_file() {
                return Err(crate::local(
                    "Hedef Rust araç zinciri doğrulanamadı.",
                    "Could not verify target Rust toolchain.",
                )
                .into());
            }
            let mut cmd = clean(&rustup, home);
            cmd.env("RUSTUP_HOME", home.join(".rustup"))
                .env("CARGO_HOME", home.join(".cargo"))
                .args(["default", &item.raw_target]);
            run(cmd, 30)?;
            Ok((
                local_format!(
                    "Rust varsayılan araç zinciri {} olarak ayarlandı.",
                    "Rust default toolchain set to {}.",
                    item.label
                ),
                prev,
            ))
        }
        _ => Err(crate::local(
            "Bu kaynak için sürüm geçişi desteklenmiyor.",
            "Version switching is not supported for this source.",
        )
        .into()),
    }
}

// ─── Tauri komutları ────────────────────────────────────────────────────────

#[tauri::command]
pub async fn developer_versions_scan(include_projects: bool) -> Result<VersionsReport> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut session = VERSION_SESSION
            .lock()
            .map_err(|_| crate::local("Oturum kilidi açılamadı.", "Could not acquire session lock."))?;
        session.generation += 1;
        let home = dirs::home_dir().ok_or(crate::local(
            "Ev dizini bulunamadı.",
            "Home directory not found.",
        ))?;
        let report = collect_versions(&home, include_projects, session.generation, &session.previous);
        let flat: Vec<InstalledVersion> = report
            .runtimes
            .iter()
            .flat_map(|g| g.versions.iter().cloned())
            .collect();
        session.plan = Some((Instant::now(), flat));
        Ok(report)
    })
    .await
    .map_err(|_| crate::local("Sürüm taraması tamamlanamadı.", "Could not complete version scan."))?
}

#[tauri::command]
pub async fn developer_version_switch(id: String) -> Result<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut session = VERSION_SESSION
            .try_lock()
            .map_err(|_| crate::local("Devam eden işlem var.", "An operation is in progress."))?;
        let (time, items) = session
            .plan
            .take()
            .ok_or(crate::local("Yeniden tarayın.", "Rescan."))?;
        if time.elapsed() > Duration::from_secs(300) {
            return Err(crate::local(
                "Planın süresi doldu. Yeniden tarayın.",
                "Plan expired. Rescan.",
            )
            .into());
        }
        let item = items
            .into_iter()
            .find(|v| v.id == id && v.can_switch)
            .ok_or(crate::local(
                "Geçersiz sürüm seçimi. Yeniden tarayın.",
                "Invalid version selection. Rescan.",
            ))?;

        let mut uid_cmd = clean(Path::new("/usr/bin/id"), Path::new("/"));
        uid_cmd.arg("-u");
        let uid = run(uid_cmd, 3)?;
        if !matches!(uid.trim().parse::<u32>(), Ok(1..)) {
            return Err(crate::local(
                "Geliştirici araçları root olarak çalıştırılamaz.",
                "Developer tools cannot run as root.",
            )
            .into());
        }

        let home = dirs::home_dir().ok_or(crate::local(
            "Ev dizini bulunamadı.",
            "Home directory not found.",
        ))?;
        let _guard = crate::process::OpGuard::enter()?;
        let (msg, prev) = apply_switch(&home, &item)?;
        if let Some(p) = prev {
            session
                .previous
                .insert((item.runtime_key.clone(), item.manager.clone()), p);
        }
        Ok(msg)
    })
    .await
    .map_err(|_| crate::local("Sürüm geçişi tamamlanamadı.", "Could not complete version switch."))?
}

fn pick_directory_dialog(home: &Path) -> Result<Option<String>> {
    if cfg!(test) {
        return Err(crate::local(
            "Testlerde yerel dosya seçici kapalı.",
            "Native folder picker disabled in tests.",
        )
        .into());
    }
    let title = crate::local("Proje veya dizin seç", "Select project or folder");
    let mut cmd = if Path::new("/usr/bin/zenity").is_file() {
        let mut c = std::process::Command::new("/usr/bin/zenity");
        c.args(["--file-selection", "--directory", "--title", title])
            .arg(format!("--filename={}/", home.to_string_lossy()));
        c
    } else if Path::new("/usr/bin/kdialog").is_file() {
        let mut c = std::process::Command::new("/usr/bin/kdialog");
        c.args(["--getexistingdirectory", &home.to_string_lossy(), "--title", title]);
        c
    } else {
        return Err(crate::local(
            "Sistemde klasör seçici (zenity/kdialog) bulunamadı.",
            "No system folder picker (zenity/kdialog) found.",
        )
        .into());
    };

    let output = cmd.output().map_err(|_| {
        crate::local(
            "Klasör seçici başlatılamadı.",
            "Could not launch folder picker.",
        )
    })?;
    if !output.status.success() {
        // Kullanıcı iptal ettiyse (exit 1) hata döndürme.
        return Ok(None);
    }
    let picked = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if picked.is_empty() {
        Ok(None)
    } else {
        Ok(Some(picked))
    }
}

#[tauri::command]
pub async fn developer_project_paths_pick() -> Result<Option<Vec<String>>> {
    tauri::async_runtime::spawn_blocking(move || {
        let home = dirs::home_dir().ok_or(crate::local(
            "Ev dizini bulunamadı.",
            "Home directory not found.",
        ))?;
        let Some(picked) = pick_directory_dialog(&home)? else {
            return Ok(None);
        };
        let _session = VERSION_SESSION
            .lock()
            .map_err(|_| crate::local("Oturum kilidi açılamadı.", "Could not acquire session lock."))?;
        let list = add_project_path(&home, &picked)?;
        Ok(Some(list))
    })
    .await
    .map_err(|_| crate::local("Klasör seçimi tamamlanamadı.", "Could not complete folder selection."))?
}

#[tauri::command]
pub async fn developer_project_paths_add(path: String) -> Result<Vec<String>> {
    tauri::async_runtime::spawn_blocking(move || {
        let _session = VERSION_SESSION
            .lock()
            .map_err(|_| crate::local("Oturum kilidi açılamadı.", "Could not acquire session lock."))?;
        let home = dirs::home_dir().ok_or(crate::local(
            "Ev dizini bulunamadı.",
            "Home directory not found.",
        ))?;
        add_project_path(&home, &path)
    })
    .await
    .map_err(|_| crate::local("Proje dizini eklenemedi.", "Could not add project directory."))?
}

#[tauri::command]
pub async fn developer_project_paths_remove(path: String) -> Result<Vec<String>> {
    tauri::async_runtime::spawn_blocking(move || {
        let _session = VERSION_SESSION
            .lock()
            .map_err(|_| crate::local("Oturum kilidi açılamadı.", "Could not acquire session lock."))?;
        let home = dirs::home_dir().ok_or(crate::local(
            "Ev dizini bulunamadı.",
            "Home directory not found.",
        ))?;
        remove_project_path(&home, &path)
    })
    .await
    .map_err(|_| crate::local("Proje dizini kaldırılamadı.", "Could not remove project directory."))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::linux::developer::support::Scratch;

    fn touch_file(path: &Path, content: &str) {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).unwrap();
        }
        fs::write(path, content).unwrap();
    }

    #[test]
    fn empty_home_returns_no_runtimes() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let report = collect_versions(&tmp.0, false, 1, &HashMap::new());
        assert!(report.runtimes.is_empty());
        assert!(!report.project_scan_included);
        assert!(report.errors.is_empty());
    }

    #[test]
    fn detects_all_five_runtimes_channels_eol_diffs_and_unused() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let h = &tmp.0;

        // Node.js (NVM): v22.12.0 active, v18.20.0 EOL + unused
        touch_file(&h.join(".nvm/nvm.sh"), "#!/bin/sh\n");
        touch_file(&h.join(".nvm/alias/default"), "v22.12.0\n");
        touch_file(&h.join(".nvm/versions/node/v22.12.0/bin/node"), "");
        touch_file(
            &h.join(".nvm/versions/node/v22.12.0/lib/node_modules/typescript/package.json"),
            r#"{"name":"typescript","version":"5.7.2"}"#,
        );
        touch_file(&h.join(".nvm/versions/node/v18.20.0/bin/node"), "");
        touch_file(
            &h.join(".nvm/versions/node/v18.20.0/lib/node_modules/eslint/package.json"),
            r#"{"name":"eslint","version":"9.0.0"}"#,
        );

        // Python (pyenv): 3.12.7 active, 3.9.18 EOL + unused
        touch_file(&h.join(".pyenv/version"), "3.12.7\n");
        touch_file(&h.join(".pyenv/versions/3.12.7/bin/python3"), "");
        touch_file(
            &h.join(".pyenv/versions/3.12.7/lib/python3.12/site-packages/ruff-0.8.0.dist-info/METADATA"),
            "Metadata-Version: 2.1\nName: ruff\nVersion: 0.8.0\n",
        );
        touch_file(&h.join(".pyenv/versions/3.9.18/bin/python3"), "");

        // Flutter
        touch_file(
            &h.join("flutter/bin/cache/flutter.version.json"),
            r#"{"flutterVersion":"3.27.1","dartSdkVersion":"3.6.0","channel":"stable"}"#,
        );

        // Java (SDKMAN!)
        touch_file(&h.join(".sdkman/candidates/java/21.0.5-tem/bin/java"), "");
        touch_file(
            &h.join(".sdkman/candidates/java/21.0.5-tem/release"),
            "JAVA_VERSION=\"21.0.5\"\n",
        );
        touch_file(&h.join(".sdkman/candidates/java/17.0.13-tem/bin/java"), "");
        touch_file(
            &h.join(".sdkman/candidates/java/17.0.13-tem/release"),
            "JAVA_VERSION=\"17.0.13\"\n",
        );
        symlink(
            h.join(".sdkman/candidates/java/21.0.5-tem"),
            h.join(".sdkman/candidates/java/current"),
        )
        .unwrap();

        // Rust (rustup)
        touch_file(
            &h.join(".rustup/settings.toml"),
            "default_toolchain = \"stable-x86_64-unknown-linux-gnu\"\n",
        );
        touch_file(
            &h.join(".rustup/toolchains/stable-x86_64-unknown-linux-gnu/bin/rustc"),
            "",
        );
        touch_file(
            &h.join(".rustup/toolchains/stable-x86_64-unknown-linux-gnu/lib/rustlib/multirust-channel-manifest.toml"),
            "[pkg.rustc]\nversion = \"1.84.0 (9fc6b4312 2025-01-07)\"\n",
        );
        touch_file(
            &h.join(".rustup/toolchains/nightly-x86_64-unknown-linux-gnu/bin/rustc"),
            "",
        );
        touch_file(
            &h.join(".rustup/toolchains/nightly-x86_64-unknown-linux-gnu/lib/rustlib/multirust-channel-manifest.toml"),
            "[pkg.rustc]\nversion = \"1.86.0-nightly (abc)\"\n",
        );

        let report = collect_versions(h, false, 1, &HashMap::new());
        assert_eq!(report.runtimes.len(), 5);

        // Node.js checks
        let node = report.runtimes.iter().find(|r| r.runtime == "Node.js").unwrap();
        assert_eq!(node.active_version.as_deref(), Some("22.12.0"));
        let v18 = node.versions.iter().find(|v| v.version == "18.20.0").unwrap();
        assert_eq!(v18.eol_status, EolStatus::Eol);
        assert!(v18.unused);
        assert!(!v18.compatibility_warnings.is_empty());
        let diff = v18.package_diff.as_ref().unwrap();
        assert!(diff.only_in_active.iter().any(|p| p.starts_with("typescript@")));
        assert!(diff.only_in_target.iter().any(|p| p.starts_with("eslint@")));

        // Python checks
        let py = report.runtimes.iter().find(|r| r.runtime == "Python").unwrap();
        assert_eq!(py.active_version.as_deref(), Some("3.12.7"));
        let py39 = py.versions.iter().find(|v| v.version == "3.9.18").unwrap();
        assert_eq!(py39.eol_status, EolStatus::Eol);
        assert!(py39.unused);
        assert!(py39.package_diff.as_ref().unwrap().only_in_active.iter().any(|p| p.starts_with("ruff@")));

        // Java checks
        let java = report.runtimes.iter().find(|r| r.runtime == "Java").unwrap();
        assert_eq!(java.active_version.as_deref(), Some("21.0.5"));
        let j17 = java.versions.iter().find(|v| v.version == "17.0.13").unwrap();
        assert!(j17.can_switch);
        assert!(j17.unused);

        // Rust checks
        let rust = report.runtimes.iter().find(|r| r.runtime == "Rust").unwrap();
        assert_eq!(rust.active_version.as_deref(), Some("1.84.0"));
        let nightly = rust.versions.iter().find(|v| v.channel == "nightly").unwrap();
        assert!(nightly.unused);
        assert!(!nightly.compatibility_warnings.is_empty());
    }

    #[test]
    fn optional_project_scan_uses_persisted_user_paths() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let h = &tmp.0;

        touch_file(&h.join(".pyenv/version"), "3.12.7\n");
        touch_file(&h.join(".pyenv/versions/3.12.7/bin/python3"), "");
        touch_file(&h.join(".pyenv/versions/3.11.9/bin/python3"), "");
        touch_file(&h.join("CustomWork/my-app/.python-version"), "3.11.9\n");

        // Kullanıcı henüz dizin eklemediyse tarama boş döner
        let empty = collect_versions(h, true, 1, &HashMap::new());
        assert!(empty.project_paths.is_empty());
        assert!(empty.runtimes[0].projects.is_empty());

        // Kullanıcı dizin ekler (kalıcı kaydedilir)
        let saved = add_project_path(h, "~/CustomWork").unwrap();
        assert_eq!(saved.len(), 1);

        // Proje taraması kapalıyken dizinler kayıtlıdır ama taranmaz
        let without = collect_versions(h, false, 2, &HashMap::new());
        assert_eq!(without.project_paths.len(), 1);
        let py_without = without.runtimes.iter().find(|r| r.runtime == "Python").unwrap();
        assert!(py_without.projects.is_empty());
        assert!(py_without.versions.iter().find(|v| v.version == "3.11.9").unwrap().unused);

        // Proje taraması açıldığında kayıtlı dizin taranır
        let with = collect_versions(h, true, 3, &HashMap::new());
        let py_with = with.runtimes.iter().find(|r| r.runtime == "Python").unwrap();
        assert_eq!(py_with.projects.len(), 1);
        assert_eq!(py_with.projects[0].project, "my-app");
        assert!(!py_with.projects[0].matches_active);
        assert!(!py_with.versions.iter().find(|v| v.version == "3.11.9").unwrap().unused);

        // Kaldırma kalıcı listeden siler
        let after_rm = remove_project_path(h, &saved[0]).unwrap();
        assert!(after_rm.is_empty());
    }

    #[test]
    fn pyenv_and_sdkman_switch_and_rollback() {
        let tmp = Scratch::new(Path::new("/tmp")).unwrap();
        let h = &tmp.0;

        // pyenv switch + rollback
        touch_file(&h.join(".pyenv/version"), "3.12.7\n");
        touch_file(&h.join(".pyenv/versions/3.12.7/bin/python3"), "");
        touch_file(&h.join(".pyenv/versions/3.11.9/bin/python3"), "");

        let mut prev_map = HashMap::new();
        let report1 = collect_versions(h, false, 1, &prev_map);
        let py = report1.runtimes.iter().find(|r| r.runtime == "Python").unwrap();
        let target = py.versions.iter().find(|v| v.version == "3.11.9").unwrap();
        let (_, prev) = apply_switch(h, target).unwrap();
        assert_eq!(prev.as_deref(), Some("3.12.7"));
        prev_map.insert(("Python".into(), "pyenv".into()), prev.unwrap());

        let report2 = collect_versions(h, false, 2, &prev_map);
        let py2 = report2.runtimes.iter().find(|r| r.runtime == "Python").unwrap();
        assert_eq!(py2.active_version.as_deref(), Some("3.11.9"));
        assert_eq!(py2.previous_version.as_deref(), Some("3.12.7"));
        let rb = py2.versions.iter().find(|v| v.version == "3.12.7").unwrap();
        assert!(rb.is_rollback);
        apply_switch(h, rb).unwrap();
        assert_eq!(read(&h.join(".pyenv/version"), 64).unwrap().trim(), "3.12.7");

        // SDKMAN! switch + rollback
        touch_file(&h.join(".sdkman/candidates/java/21.0.5-tem/bin/java"), "");
        touch_file(&h.join(".sdkman/candidates/java/17.0.13-tem/bin/java"), "");
        symlink(
            h.join(".sdkman/candidates/java/21.0.5-tem"),
            h.join(".sdkman/candidates/java/current"),
        )
        .unwrap();

        let report3 = collect_versions(h, false, 3, &prev_map);
        let java = report3.runtimes.iter().find(|r| r.runtime == "Java").unwrap();
        let j17 = java.versions.iter().find(|v| v.label == "17.0.13-tem").unwrap();
        let (_, jprev) = apply_switch(h, j17).unwrap();
        assert_eq!(jprev.as_deref(), Some("21.0.5-tem"));
        assert_eq!(
            fs::read_link(h.join(".sdkman/candidates/java/current"))
                .unwrap()
                .file_name()
                .unwrap()
                .to_string_lossy(),
            "17.0.13-tem"
        );
    }
}
