//! Linux ek paket ve sistem kaynakları (Faz M — #27).
//!
//! Kapsam:
//! - Paket kaynakları: Flatpak, AppImage, doğrulanmış GitHub Releases.
//! - Sistem ve altyapı kaynakları: Firmware (fwupd), Kernel, NVIDIA, Docker.
//!
//! Güvenlik ve kapsam sınırları:
//! - Tüm kontroller **salt okunurdur**; çalışan sistem, paket veritabanı veya
//!   Docker container'ları hiçbir şekilde değiştirilmez.
//! - Yalnızca kurulu ve doğrulanmış kaynaklar gösterilir.
//! - Başarısız kontroller "güncel" gibi gizlenmez; açıkça hata olarak raporlanır.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

use semver::Version;
use serde::Serialize;
use serde_json::Value;

use crate::linux::apt::{parse_apt_list, AptPackage};
use crate::process;

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LinuxSourceItem {
    pub id: String,
    pub name: String,
    /// "packages" | "system"
    pub category: String,
    /// "Flatpak" | "AppImage" | "GitHub Releases" | "Firmware" | "Kernel" | "NVIDIA" | "Docker"
    pub source: String,
    pub current: String,
    pub available: String,
    /// "update" | "up-to-date" | "tracked" | "failed"
    pub status: String,
    pub origin: String,
    pub note: String,
    pub command: String,
    pub advisory: String,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SourceCheckError {
    pub source: String,
    pub message: String,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LinuxSourcesReport {
    pub items: Vec<LinuxSourceItem>,
    pub errors: Vec<SourceCheckError>,
}

/// Komut çalıştırma sonucu (izole testler için soyutlandı).
#[derive(Clone, Debug)]
pub(crate) struct CmdOut {
    pub stdout: String,
    pub stderr: String,
    pub code: Option<i32>,
}

impl CmdOut {
    pub fn success(&self) -> bool {
        self.code == Some(0)
    }

    pub fn detail(&self) -> String {
        for stream in [&self.stderr, &self.stdout] {
            if let Some(line) = stream
                .lines()
                .map(str::trim)
                .rev()
                .find(|l| !l.is_empty())
            {
                return line.chars().take(240).collect();
            }
        }
        match self.code {
            Some(c) => local_format!("Çıkış kodu: {c}", "Exit code: {c}"),
            None => crate::local("Süreç sonlandırıldı.", "Process terminated.").into(),
        }
    }
}

/// Sistem ve ağ çağrılarını soyutlayan ortam arayüzü.
/// Üretimde gerçek Linux komutlarını ve HTTPS curl çağrılarını,
/// testlerde ise tamamen izole sahte verileri kullanır.
pub(crate) trait ProbeEnv {
    fn home_dir(&self) -> Option<PathBuf>;
    fn which(&self, name: &str) -> Option<PathBuf>;
    fn run_cmd(
        &self,
        program: &Path,
        args: &[&str],
        env: &[(&str, &str)],
        timeout_secs: u64,
    ) -> Result<CmdOut, String>;
    fn http_get(&self, url: &str) -> Result<String, String>;
    fn path_exists(&self, path: &Path) -> bool;
    fn local_bin_dirs(&self) -> Vec<PathBuf>;
}

struct RealEnv;

type HttpCache = HashMap<String, (Instant, Result<String, String>)>;
static HTTP_CACHE: LazyLock<Mutex<HttpCache>> = LazyLock::new(Default::default);

impl ProbeEnv for RealEnv {
    fn home_dir(&self) -> Option<PathBuf> {
        dirs::home_dir()
    }

    fn which(&self, name: &str) -> Option<PathBuf> {
        let path = std::env::var_os("PATH")?;
        for dir in std::env::split_paths(&path) {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
        None
    }

    fn run_cmd(
        &self,
        program: &Path,
        args: &[&str],
        env: &[(&str, &str)],
        timeout_secs: u64,
    ) -> Result<CmdOut, String> {
        let mut cmd = process::hidden_command(program);
        cmd.args(args).env("LANG", "C").env("LC_ALL", "C");
        for (k, v) in env {
            cmd.env(k, v);
        }
        let label = program
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("command");
        let out = process::run_scan(cmd, label, Duration::from_secs(timeout_secs))?;
        Ok(CmdOut {
            stdout: out.stdout,
            stderr: out.stderr,
            code: out.code,
        })
    }

    fn http_get(&self, url: &str) -> Result<String, String> {
        let mut cache = HTTP_CACHE
            .lock()
            .map_err(|_| crate::local("Önbellek açılamadı.", "Could not open cache.").to_string())?;
        if let Some((at, cached)) = cache.get(url) {
            let ttl = if cached.is_ok() { 60 } else { 15 };
            if at.elapsed() < Duration::from_secs(ttl) {
                return cached.clone();
            }
        }
        let mut cmd = process::hidden_command("/usr/bin/curl");
        cmd.env_clear()
            .env("PATH", "/usr/bin:/bin")
            .env("LC_ALL", "C")
            .args([
                "-q",
                "--proto",
                "=https",
                "--fail",
                "--silent",
                "--show-error",
                "--max-time",
                "10",
                "--max-filesize",
                "2097152",
                "-H",
                "Accept: application/vnd.github+json",
                "-H",
                "User-Agent: UpdateFlow",
                "--",
                url,
            ]);
        let res = process::run_scan(cmd, "curl", Duration::from_secs(12)).and_then(|out| {
            if out.success() {
                Ok(out.stdout)
            } else {
                Err(crate::local(
                    "Uzak sürüm bilgisi alınamadı (ağ veya API sınırı).",
                    "Could not fetch remote release (network or API rate limit).",
                )
                .into())
            }
        });
        if cache.len() >= 64 {
            cache.clear();
        }
        cache.insert(url.to_string(), (Instant::now(), res.clone()));
        res
    }

    fn path_exists(&self, path: &Path) -> bool {
        path.exists()
    }

    fn local_bin_dirs(&self) -> Vec<PathBuf> {
        let mut dirs = Vec::new();
        if let Some(home) = self.home_dir() {
            dirs.push(home.join(".local/bin"));
            dirs.push(home.join(".bun/bin"));
            dirs.push(home.join(".deno/bin"));
        }
        dirs.push(PathBuf::from("/usr/local/bin"));
        dirs
    }
}

/// Tauri komutu: Linux ek paket ve sistem kaynaklarını salt okunur tarar.
#[tauri::command]
pub async fn linux_sources_scan() -> Result<LinuxSourcesReport, String> {
    tauri::async_runtime::spawn_blocking(|| scan_with_env(&RealEnv))
        .await
        .map_err(|e| e.to_string())
}

pub(crate) fn scan_with_env(env: &dyn ProbeEnv) -> LinuxSourcesReport {
    let mut items = Vec::new();
    let mut errors = Vec::new();

    // 1. Paket ve uygulama kaynakları
    scan_flatpak(env, &mut items, &mut errors);
    scan_appimages(env, &mut items, &mut errors);
    scan_github_releases(env, &mut items, &mut errors);

    // 2. Sistem ve altyapı kaynakları (ortak APT ve dpkg sorgusu)
    let apt_state = query_apt_upgradable(env);
    let installed_pkgs = query_installed_system_packages(env);

    scan_firmware(env, &mut items, &mut errors);
    scan_kernel(env, &installed_pkgs, &apt_state, &mut items, &mut errors);
    scan_nvidia(env, &installed_pkgs, &apt_state, &mut items, &mut errors);
    scan_docker(env, &installed_pkgs, &apt_state, &mut items, &mut errors);

    LinuxSourcesReport { items, errors }
}

// ─── Ortak Yardımcılar ───────────────────────────────────────────────────────

fn parse_semver_relaxed(raw: &str) -> Option<Version> {
    let trimmed = raw
        .trim()
        .trim_start_matches('v')
        .trim_start_matches('V');
    if trimmed.is_empty()
        || !trimmed
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b".-+".contains(&b))
    {
        return None;
    }
    if let Ok(v) = Version::parse(trimmed) {
        return v.pre.is_empty().then_some(v);
    }
    // İki parçalı sürümler (ör. "2026.12" -> "2026.12.0")
    let parts: Vec<&str> = trimmed.split('.').collect();
    if parts.len() == 2 && parts.iter().all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit())) {
        let padded = format!("{}.{}.0", parts[0], parts[1]);
        if let Ok(v) = Version::parse(&padded) {
            return Some(v);
        }
    }
    None
}

fn extract_version_from_output(output: &str) -> Option<Version> {
    for line in output.lines().take(3) {
        for token in line.split(|c: char| c.is_whitespace() || matches!(c, ',' | '(' | ')' | ';')) {
            let cleaned = token.trim_matches(|c: char| c == 'v' || c == 'V' || c == ':');
            if let Some(v) = parse_semver_relaxed(cleaned) {
                return Some(v);
            }
        }
    }
    None
}

fn valid_github_repo(repo: &str) -> bool {
    let mut parts = repo.split('/');
    let (Some(owner), Some(name), None) = (parts.next(), parts.next(), parts.next()) else {
        return false;
    };
    let valid_part = |s: &str| {
        !s.is_empty()
            && s != "."
            && s != ".."
            && s.bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b))
    };
    valid_part(owner) && valid_part(name)
}

fn fetch_github_latest(env: &dyn ProbeEnv, repo: &str, tag_prefix: Option<&str>) -> Result<Version, String> {
    if !valid_github_repo(repo) {
        return Err(crate::local(
            "Doğrulanmamış GitHub deposu.",
            "Unverified GitHub repository.",
        )
        .into());
    }
    let url = format!("https://api.github.com/repos/{repo}/releases/latest");
    let body = env.http_get(&url)?;
    let json: Value = serde_json::from_str(&body).map_err(|_| {
        crate::local(
            "GitHub Releases yanıtı ayrıştırılamadı.",
            "Could not parse GitHub Releases response.",
        )
        .to_string()
    })?;
    if json["draft"] != Value::Bool(false) || json["prerelease"] != Value::Bool(false) {
        return Err(crate::local(
            "Kararlı GitHub sürümü doğrulanamadı.",
            "Could not verify a stable GitHub release.",
        )
        .into());
    }
    let tag = json["tag_name"].as_str().ok_or_else(|| {
        crate::local(
            "GitHub sürüm etiketi eksik.",
            "Missing GitHub release tag.",
        )
        .to_string()
    })?;
    let stripped = match tag_prefix {
        Some(prefix) => tag.strip_prefix(prefix).unwrap_or(tag),
        None => tag,
    };
    parse_semver_relaxed(stripped).ok_or_else(|| {
        local_format!(
            "GitHub sürüm etiketi okunamadı: {tag}",
            "Unrecognized GitHub release tag: {tag}"
        )
    })
}

fn query_apt_upgradable(env: &dyn ProbeEnv) -> Option<Result<Vec<AptPackage>, String>> {
    let apt = env.which("apt")?;
    let out = match env.run_cmd(&apt, &["list", "--upgradable"], &[], 20) {
        Ok(o) => o,
        Err(e) => return Some(Err(e)),
    };
    if !out.success() {
        return Some(Err(out.detail()));
    }
    Some(Ok(parse_apt_list(&out.stdout)))
}

fn query_installed_system_packages(env: &dyn ProbeEnv) -> HashMap<String, String> {
    let mut map = HashMap::new();
    let Some(dpkg) = env.which("dpkg-query") else {
        return map;
    };
    let Ok(out) = env.run_cmd(
        &dpkg,
        &[
            "-W",
            "-f=${Package}\t${Status}\t${Version}\n",
            "linux-image-generic*",
            "linux-generic*",
            "nvidia-driver-*",
            "docker-ce*",
            "docker.io",
        ],
        &[],
        10,
    ) else {
        return map;
    };
    // dpkg-query eşleşmeyen kalıplar olsa bile kurulu olanları stdout'a yazar.
    for line in out.stdout.lines() {
        let mut cols = line.split('\t');
        let (Some(pkg), Some(status), Some(ver)) = (cols.next(), cols.next(), cols.next()) else {
            continue;
        };
        if status.contains("install ok installed") && !ver.trim().is_empty() {
            map.insert(pkg.trim().to_string(), ver.trim().to_string());
        }
    }
    map
}

// ─── 1. Flatpak ──────────────────────────────────────────────────────────────

struct FlatpakEntry {
    app_id: String,
    name: String,
    version: String,
    branch: String,
    origin: String,
}

fn parse_flatpak_rows(stdout: &str) -> Vec<FlatpakEntry> {
    stdout
        .lines()
        .filter_map(|line| {
            let cols: Vec<&str> = line.split('\t').collect();
            let app_id = cols.first()?.trim();
            if app_id.is_empty() {
                return None;
            }
            let name = cols.get(1).map(|s| s.trim()).filter(|s| !s.is_empty()).unwrap_or(app_id);
            let version = cols.get(2).map(|s| s.trim()).unwrap_or("");
            let branch = cols.get(3).map(|s| s.trim()).unwrap_or("");
            let origin = cols.get(4).map(|s| s.trim()).unwrap_or("");
            Some(FlatpakEntry {
                app_id: app_id.to_string(),
                name: name.to_string(),
                version: version.to_string(),
                branch: branch.to_string(),
                origin: origin.to_string(),
            })
        })
        .collect()
}

fn parse_flatpak_remotes(stdout: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for line in stdout.lines() {
        let mut cols = line.split('\t');
        let (Some(name), Some(url)) = (cols.next(), cols.next()) else {
            continue;
        };
        let name = name.trim();
        let url = url.trim();
        if !name.is_empty() && !url.is_empty() {
            map.insert(name.to_string(), url.to_string());
        }
    }
    map
}

fn scan_flatpak(
    env: &dyn ProbeEnv,
    items: &mut Vec<LinuxSourceItem>,
    errors: &mut Vec<SourceCheckError>,
) {
    let Some(flatpak) = env.which("flatpak") else {
        return;
    };

    let list_out = match env.run_cmd(
        &flatpak,
        &[
            "list",
            "--app",
            "--columns=application,name,version,branch,origin",
        ],
        &[],
        15,
    ) {
        Ok(o) => o,
        Err(e) => {
            errors.push(SourceCheckError {
                source: "Flatpak".into(),
                message: e.clone(),
            });
            items.push(LinuxSourceItem {
                id: "flatpak:error".into(),
                name: "Flatpak".into(),
                category: "packages".into(),
                source: "Flatpak".into(),
                current: "—".into(),
                available: String::new(),
                status: "failed".into(),
                origin: "flatpak".into(),
                note: e,
                command: "flatpak list --app".into(),
                advisory: String::new(),
            });
            return;
        }
    };

    if !list_out.success() {
        let detail = list_out.detail();
        errors.push(SourceCheckError {
            source: "Flatpak".into(),
            message: detail.clone(),
        });
        items.push(LinuxSourceItem {
            id: "flatpak:error".into(),
            name: "Flatpak".into(),
            category: "packages".into(),
            source: "Flatpak".into(),
            current: "—".into(),
            available: String::new(),
            status: "failed".into(),
            origin: "flatpak".into(),
            note: detail,
            command: "flatpak list --app".into(),
            advisory: String::new(),
        });
        return;
    }

    let installed = parse_flatpak_rows(&list_out.stdout);
    if installed.is_empty() {
        // Kurulu Flatpak uygulaması yoksa listeyi kalabalıklaştırma.
        return;
    }

    let remotes = env
        .run_cmd(&flatpak, &["remotes", "--columns=name,url"], &[], 10)
        .ok()
        .filter(CmdOut::success)
        .map(|o| parse_flatpak_remotes(&o.stdout))
        .unwrap_or_default();

    let updates_res = env.run_cmd(
        &flatpak,
        &[
            "remote-ls",
            "--updates",
            "--app",
            "--columns=application,name,version,branch,origin",
        ],
        &[],
        25,
    );

    let (updates_map, update_err) = match updates_res {
        Ok(out) if out.success() => {
            let map: HashMap<String, FlatpakEntry> = parse_flatpak_rows(&out.stdout)
                .into_iter()
                .map(|e| (e.app_id.clone(), e))
                .collect();
            (map, None)
        }
        Ok(out) => (HashMap::new(), Some(out.detail())),
        Err(e) => (HashMap::new(), Some(e)),
    };

    if let Some(ref err) = update_err {
        errors.push(SourceCheckError {
            source: "Flatpak".into(),
            message: local_format!(
                "Flatpak güncelleme kontrolü başarısız: {err}",
                "Flatpak update check failed: {err}"
            ),
        });
    }

    for app in installed {
        let verified_origin = if let Some(url) = remotes.get(&app.origin) {
            format!("{} ({url})", app.origin)
        } else if !app.origin.is_empty() {
            app.origin.clone()
        } else {
            "flatpak".into()
        };
        let current = if !app.version.is_empty() {
            app.version.clone()
        } else if !app.branch.is_empty() {
            app.branch.clone()
        } else {
            "—".into()
        };

        if let Some(ref err) = update_err {
            items.push(LinuxSourceItem {
                id: format!("flatpak:{}", app.app_id),
                name: app.name,
                category: "packages".into(),
                source: "Flatpak".into(),
                current,
                available: String::new(),
                status: "failed".into(),
                origin: verified_origin,
                note: err.clone(),
                command: format!("flatpak update {}", app.app_id),
                advisory: String::new(),
            });
        } else if let Some(upd) = updates_map.get(&app.app_id) {
            let available = if !upd.version.is_empty() {
                upd.version.clone()
            } else if !upd.branch.is_empty() {
                upd.branch.clone()
            } else {
                crate::local("Yeni sürüm", "New version").into()
            };
            items.push(LinuxSourceItem {
                id: format!("flatpak:{}", app.app_id),
                name: app.name,
                category: "packages".into(),
                source: "Flatpak".into(),
                current,
                available,
                status: "update".into(),
                origin: verified_origin,
                note: crate::local(
                    "Doğrulanmış Flatpak uzak deposunda güncelleme var.",
                    "Update available from verified Flatpak remote.",
                )
                .into(),
                command: format!("flatpak update {}", app.app_id),
                advisory: String::new(),
            });
        } else {
            items.push(LinuxSourceItem {
                id: format!("flatpak:{}", app.app_id),
                name: app.name,
                category: "packages".into(),
                source: "Flatpak".into(),
                current,
                available: String::new(),
                status: "up-to-date".into(),
                origin: verified_origin,
                note: crate::local("Güncel.", "Up to date.").into(),
                command: String::new(),
                advisory: String::new(),
            });
        }
    }
}

// ─── 2. AppImage ─────────────────────────────────────────────────────────────

/// ELF + AppImage (Type 1 veya Type 2) sihirli baytlarını doğrular.
fn verify_appimage_header(path: &Path) -> Option<Vec<u8>> {
    let mut file = fs::File::open(path).ok()?;
    let mut buf = vec![0u8; 65536];
    let n = file.read(&mut buf).ok()?;
    buf.truncate(n);
    if buf.len() < 11 {
        return None;
    }
    let is_elf = &buf[0..4] == b"\x7fELF";
    let is_ai = &buf[8..11] == b"AI\x02" || &buf[8..11] == b"AI\x01";
    (is_elf && is_ai).then_some(buf)
}

/// AppImage gömülü `gh-releases-zsync|<owner>|<repo>|...` bilgisini arar.
fn extract_zsync_github_repo(header_bytes: &[u8]) -> Option<String> {
    let needle = b"gh-releases-zsync|";
    let pos = header_bytes
        .windows(needle.len())
        .position(|w| w == needle)?;
    let rest = &header_bytes[pos + needle.len()..];
    let end = rest
        .iter()
        .position(|&b| b == 0 || b == b'\n' || b == b'\r')
        .unwrap_or(rest.len());
    let text = std::str::from_utf8(&rest[..end]).ok()?;
    let mut parts = text.split('|');
    let (Some(owner), Some(repo)) = (parts.next(), parts.next()) else {
        return None;
    };
    let full = format!("{owner}/{repo}");
    valid_github_repo(&full).then_some(full)
}

/// Dosya adından ad ve sürüm ayıklar (ör. `Obsidian-1.7.7-x86_64.AppImage`).
fn parse_appimage_filename(file_name: &str) -> (String, Option<Version>) {
    let stem = file_name
        .strip_suffix(".AppImage")
        .or_else(|| file_name.strip_suffix(".appimage"))
        .unwrap_or(file_name);
    let tokens: Vec<&str> = stem.split(['-', '_']).collect();
    let mut name_parts = Vec::new();
    let mut version = None;
    for tok in tokens {
        let lower = tok.to_ascii_lowercase();
        if matches!(lower.as_str(), "x86" | "64" | "x86_64" | "amd64" | "arm64" | "aarch64" | "linux") {
            continue;
        }
        if version.is_none() {
            if let Some(v) = parse_semver_relaxed(tok) {
                version = Some(v);
                continue;
            }
        }
        name_parts.push(tok);
    }
    let display = if name_parts.is_empty() {
        stem.to_string()
    } else {
        name_parts.join(" ")
    };
    (display, version)
}

struct DesktopAppImageMeta {
    name: Option<String>,
    version: Option<String>,
}

fn scan_desktop_appimage_meta(home: &Path) -> HashMap<String, DesktopAppImageMeta> {
    let mut map = HashMap::new();
    let dir = home.join(".local/share/applications");
    for entry in fs::read_dir(dir).into_iter().flatten().flatten().take(256) {
        let path = entry.path();
        if path.extension().and_then(|s| s.to_str()) != Some("desktop") {
            continue;
        }
        let Ok(content) = fs::read_to_string(&path) else {
            continue;
        };
        let mut name = None;
        let mut version = None;
        let mut exec = None;
        for line in content.lines() {
            let line = line.trim();
            if let Some(v) = line.strip_prefix("Name=") {
                if name.is_none() && !v.trim().is_empty() {
                    name = Some(v.trim().to_string());
                }
            } else if let Some(v) = line.strip_prefix("X-AppImage-Version=") {
                if !v.trim().is_empty() {
                    version = Some(v.trim().to_string());
                }
            } else if let Some(v) = line.strip_prefix("Exec=") {
                if exec.is_none() {
                    exec = Some(v.trim().to_string());
                }
            }
        }
        if let Some(exec_val) = exec {
            for token in exec_val.split_whitespace() {
                let cleaned = token.trim_matches('"').trim_matches('\'');
                if cleaned.to_ascii_lowercase().ends_with(".appimage") {
                    if let Some(fname) = Path::new(cleaned).file_name().and_then(|s| s.to_str()) {
                        map.insert(
                            fname.to_string(),
                            DesktopAppImageMeta {
                                name: name.clone(),
                                version: version.clone(),
                            },
                        );
                    }
                }
            }
        }
    }
    map
}

fn scan_appimages(
    env: &dyn ProbeEnv,
    items: &mut Vec<LinuxSourceItem>,
    errors: &mut Vec<SourceCheckError>,
) {
    let Some(home) = env.home_dir() else {
        return;
    };
    let desktop_meta = scan_desktop_appimage_meta(&home);
    let mut seen_canonical = HashSet::new();
    let search_dirs = [home.join("Applications"), home.join(".local/bin")];

    for dir in search_dirs {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        let mut paths: Vec<PathBuf> = entries
            .flatten()
            .map(|e| e.path())
            .take(128)
            .collect();
        paths.sort();

        for path in paths {
            let Some(fname) = path.file_name().and_then(|s| s.to_str()) else {
                continue;
            };
            if !fname.to_ascii_lowercase().ends_with(".appimage") {
                continue;
            }
            let Ok(canonical) = path.canonicalize() else {
                continue;
            };
            if !canonical.is_file() || !seen_canonical.insert(canonical.clone()) {
                continue;
            }
            // Yalnızca geçerli ELF + AppImage sihirli baytlarına sahip dosyalar kabul edilir.
            let Some(header) = verify_appimage_header(&canonical) else {
                continue;
            };

            let canonical_name = canonical
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or(fname);
            let (parsed_name, parsed_ver) = parse_appimage_filename(canonical_name);
            let meta = desktop_meta
                .get(canonical_name)
                .or_else(|| desktop_meta.get(fname));
            let display_name = meta
                .and_then(|m| m.name.clone())
                .unwrap_or(parsed_name);
            let current_ver = meta
                .and_then(|m| m.version.as_deref())
                .and_then(parse_semver_relaxed)
                .or(parsed_ver);
            let current_str = current_ver
                .as_ref()
                .map(ToString::to_string)
                .or_else(|| meta.and_then(|m| m.version.clone()))
                .unwrap_or_else(|| "—".into());

            let zsync_repo = extract_zsync_github_repo(&header);
            let origin = match &zsync_repo {
                Some(repo) => format!("GitHub · {repo}"),
                None => canonical
                    .strip_prefix(&home)
                    .map(|p| format!("~/{}", p.display()))
                    .unwrap_or_else(|_| canonical.display().to_string()),
            };

            match (zsync_repo, current_ver) {
                (Some(repo), Some(cur)) => match fetch_github_latest(env, &repo, None) {
                    Ok(latest) if latest > cur => items.push(LinuxSourceItem {
                        id: format!("appimage:{canonical_name}"),
                        name: display_name,
                        category: "packages".into(),
                        source: "AppImage".into(),
                        current: cur.to_string(),
                        available: latest.to_string(),
                        status: "update".into(),
                        origin,
                        note: crate::local(
                            "Gömülü GitHub Releases kanalında yeni sürüm bulundu.",
                            "New version found on embedded GitHub Releases channel.",
                        )
                        .into(),
                        command: String::new(),
                        advisory: String::new(),
                    }),
                    Ok(_) => items.push(LinuxSourceItem {
                        id: format!("appimage:{canonical_name}"),
                        name: display_name,
                        category: "packages".into(),
                        source: "AppImage".into(),
                        current: cur.to_string(),
                        available: String::new(),
                        status: "up-to-date".into(),
                        origin,
                        note: crate::local("Güncel.", "Up to date.").into(),
                        command: String::new(),
                        advisory: String::new(),
                    }),
                    Err(e) => {
                        errors.push(SourceCheckError {
                            source: format!("AppImage ({display_name})"),
                            message: e.clone(),
                        });
                        items.push(LinuxSourceItem {
                            id: format!("appimage:{canonical_name}"),
                            name: display_name,
                            category: "packages".into(),
                            source: "AppImage".into(),
                            current: cur.to_string(),
                            available: String::new(),
                            status: "failed".into(),
                            origin,
                            note: e,
                            command: String::new(),
                            advisory: String::new(),
                        });
                    }
                },
                _ => items.push(LinuxSourceItem {
                    id: format!("appimage:{canonical_name}"),
                    name: display_name,
                    category: "packages".into(),
                    source: "AppImage".into(),
                    current: current_str,
                    available: String::new(),
                    status: "tracked".into(),
                    origin,
                    note: crate::local(
                        "Doğrulanmış AppImage. Güncelleme için dağıtım sayfasını kullanın.",
                        "Verified AppImage. Use the publisher release page to update.",
                    )
                    .into(),
                    command: String::new(),
                    advisory: String::new(),
                }),
            }
        }
    }
}

// ─── 3. Doğrulanmış GitHub Releases Kaynakları ───────────────────────────────

struct VerifiedReleaseSpec {
    name: &'static str,
    bin: &'static str,
    repo: &'static str,
    tag_prefix: Option<&'static str>,
}

const VERIFIED_RELEASES: &[VerifiedReleaseSpec] = &[
    VerifiedReleaseSpec { name: "GitHub CLI", bin: "gh", repo: "cli/cli", tag_prefix: None },
    VerifiedReleaseSpec { name: "lazygit", bin: "lazygit", repo: "jesseduffield/lazygit", tag_prefix: None },
    VerifiedReleaseSpec { name: "ripgrep", bin: "rg", repo: "BurntSushi/ripgrep", tag_prefix: None },
    VerifiedReleaseSpec { name: "fd", bin: "fd", repo: "sharkdp/fd", tag_prefix: None },
    VerifiedReleaseSpec { name: "bat", bin: "bat", repo: "sharkdp/bat", tag_prefix: None },
    VerifiedReleaseSpec { name: "fzf", bin: "fzf", repo: "junegunn/fzf", tag_prefix: None },
    VerifiedReleaseSpec { name: "Starship", bin: "starship", repo: "starship/starship", tag_prefix: None },
    VerifiedReleaseSpec { name: "zoxide", bin: "zoxide", repo: "ajeetdsouza/zoxide", tag_prefix: None },
    VerifiedReleaseSpec { name: "eza", bin: "eza", repo: "eza-community/eza", tag_prefix: None },
    VerifiedReleaseSpec { name: "git-delta", bin: "delta", repo: "dandavison/delta", tag_prefix: None },
    VerifiedReleaseSpec { name: "Supabase CLI", bin: "supabase", repo: "supabase/cli", tag_prefix: None },
    VerifiedReleaseSpec { name: "cloudflared", bin: "cloudflared", repo: "cloudflare/cloudflared", tag_prefix: None },
    VerifiedReleaseSpec { name: "uv", bin: "uv", repo: "astral-sh/uv", tag_prefix: None },
    VerifiedReleaseSpec { name: "Bun", bin: "bun", repo: "oven-sh/bun", tag_prefix: Some("bun-") },
    VerifiedReleaseSpec { name: "Deno", bin: "deno", repo: "denoland/deno", tag_prefix: None },
];

fn scan_github_releases(
    env: &dyn ProbeEnv,
    items: &mut Vec<LinuxSourceItem>,
    errors: &mut Vec<SourceCheckError>,
) {
    let bin_dirs = env.local_bin_dirs();
    let mut seen_bins = HashSet::new();

    for spec in VERIFIED_RELEASES {
        let Some(bin_path) = bin_dirs
            .iter()
            .map(|d| d.join(spec.bin))
            .find(|p| p.is_file())
        else {
            continue;
        };
        if !seen_bins.insert(spec.bin) {
            continue;
        }

        let ver_out = env.run_cmd(
            &bin_path,
            &["--version"],
            &[
                ("NO_UPDATE_NOTIFIER", "1"),
                ("DENO_NO_UPDATE_CHECK", "1"),
                ("DO_NOT_TRACK", "1"),
            ],
            5,
        );

        let current = match ver_out {
            Ok(out) if out.success() => extract_version_from_output(&out.stdout)
                .or_else(|| extract_version_from_output(&out.stderr)),
            _ => None,
        };

        let Some(cur_ver) = current else {
            let msg = local_format!(
                "{} sürümü okunamadı.",
                "Could not read {} version.",
                spec.name
            );
            errors.push(SourceCheckError {
                source: format!("GitHub Releases ({})", spec.name),
                message: msg.clone(),
            });
            items.push(LinuxSourceItem {
                id: format!("github:{}", spec.bin),
                name: spec.name.into(),
                category: "packages".into(),
                source: "GitHub Releases".into(),
                current: "—".into(),
                available: String::new(),
                status: "failed".into(),
                origin: spec.repo.into(),
                note: msg,
                command: String::new(),
                advisory: String::new(),
            });
            continue;
        };

        match fetch_github_latest(env, spec.repo, spec.tag_prefix) {
            Ok(latest) if latest > cur_ver => items.push(LinuxSourceItem {
                id: format!("github:{}", spec.bin),
                name: spec.name.into(),
                category: "packages".into(),
                source: "GitHub Releases".into(),
                current: cur_ver.to_string(),
                available: latest.to_string(),
                status: "update".into(),
                origin: spec.repo.into(),
                note: crate::local(
                    "Doğrulanmış GitHub Releases deposunda yeni kararlı sürüm var.",
                    "New stable release available on verified GitHub Releases repository.",
                )
                .into(),
                command: String::new(),
                advisory: String::new(),
            }),
            Ok(_) => items.push(LinuxSourceItem {
                id: format!("github:{}", spec.bin),
                name: spec.name.into(),
                category: "packages".into(),
                source: "GitHub Releases".into(),
                current: cur_ver.to_string(),
                available: String::new(),
                status: "up-to-date".into(),
                origin: spec.repo.into(),
                note: crate::local("Güncel.", "Up to date.").into(),
                command: String::new(),
                advisory: String::new(),
            }),
            Err(e) => {
                errors.push(SourceCheckError {
                    source: format!("GitHub Releases ({})", spec.name),
                    message: e.clone(),
                });
                items.push(LinuxSourceItem {
                    id: format!("github:{}", spec.bin),
                    name: spec.name.into(),
                    category: "packages".into(),
                    source: "GitHub Releases".into(),
                    current: cur_ver.to_string(),
                    available: String::new(),
                    status: "failed".into(),
                    origin: spec.repo.into(),
                    note: e,
                    command: String::new(),
                    advisory: String::new(),
                });
            }
        }
    }
}

// ─── 4. Firmware (fwupd) ─────────────────────────────────────────────────────

fn scan_firmware(
    env: &dyn ProbeEnv,
    items: &mut Vec<LinuxSourceItem>,
    errors: &mut Vec<SourceCheckError>,
) {
    let Some(fwupdmgr) = env.which("fwupdmgr") else {
        return;
    };

    let advisory = crate::local(
        "Yalnızca sürüm ve güncelleme bildirimi. Firmware değiştirilmez.",
        "Version and update notice only. Firmware is never modified.",
    )
    .to_string();

    let out = match env.run_cmd(&fwupdmgr, &["get-updates", "--json"], &[], 15) {
        Ok(o) => o,
        Err(e) => {
            errors.push(SourceCheckError {
                source: "Firmware".into(),
                message: e.clone(),
            });
            items.push(LinuxSourceItem {
                id: "system:firmware".into(),
                name: "Firmware (fwupd)".into(),
                category: "system".into(),
                source: "Firmware".into(),
                current: "—".into(),
                available: String::new(),
                status: "failed".into(),
                origin: "LVFS / fwupd".into(),
                note: e,
                command: "fwupdmgr get-updates".into(),
                advisory,
            });
            return;
        }
    };

    // fwupdmgr çıkış kodu 2: "güncelleme yok" (hata değil).
    if out.code == Some(2) {
        items.push(LinuxSourceItem {
            id: "system:firmware".into(),
            name: "Firmware (fwupd)".into(),
            category: "system".into(),
            source: "Firmware".into(),
            current: crate::local("Güncel", "Current").into(),
            available: String::new(),
            status: "up-to-date".into(),
            origin: "LVFS / fwupd".into(),
            note: crate::local(
                "Bekleyen firmware güncellemesi yok.",
                "No pending firmware updates.",
            )
            .into(),
            command: "fwupdmgr get-updates".into(),
            advisory,
        });
        return;
    }

    if !out.success() {
        let detail = out.detail();
        errors.push(SourceCheckError {
            source: "Firmware".into(),
            message: detail.clone(),
        });
        items.push(LinuxSourceItem {
            id: "system:firmware".into(),
            name: "Firmware (fwupd)".into(),
            category: "system".into(),
            source: "Firmware".into(),
            current: "—".into(),
            available: String::new(),
            status: "failed".into(),
            origin: "LVFS / fwupd".into(),
            note: detail,
            command: "fwupdmgr get-updates".into(),
            advisory,
        });
        return;
    }

    let json: Value = match serde_json::from_str(&out.stdout) {
        Ok(v) => v,
        Err(_) => {
            let msg = crate::local(
                "fwupdmgr JSON çıktısı ayrıştırılamadı.",
                "Could not parse fwupdmgr JSON output.",
            )
            .to_string();
            errors.push(SourceCheckError {
                source: "Firmware".into(),
                message: msg.clone(),
            });
            items.push(LinuxSourceItem {
                id: "system:firmware".into(),
                name: "Firmware (fwupd)".into(),
                category: "system".into(),
                source: "Firmware".into(),
                current: "—".into(),
                available: String::new(),
                status: "failed".into(),
                origin: "LVFS / fwupd".into(),
                note: msg,
                command: "fwupdmgr get-updates".into(),
                advisory,
            });
            return;
        }
    };

    let mut found_update = false;
    if let Some(devices) = json["Devices"].as_array() {
        for (idx, dev) in devices.iter().enumerate() {
            let Some(releases) = dev["Releases"].as_array() else {
                continue;
            };
            let Some(latest_ver) = releases
                .first()
                .and_then(|r| r["Version"].as_str())
                .filter(|s| !s.is_empty())
            else {
                continue;
            };
            found_update = true;
            let name = dev["Name"].as_str().unwrap_or("Firmware");
            let current = dev["Version"].as_str().unwrap_or("—");
            let vendor = dev["Vendor"].as_str().unwrap_or("LVFS / fwupd");
            let dev_id = dev["DeviceId"].as_str().unwrap_or("");
            items.push(LinuxSourceItem {
                id: format!("system:firmware:{}", if dev_id.is_empty() { idx.to_string() } else { dev_id.to_string() }),
                name: name.to_string(),
                category: "system".into(),
                source: "Firmware".into(),
                current: current.to_string(),
                available: latest_ver.to_string(),
                status: "update".into(),
                origin: vendor.to_string(),
                note: crate::local(
                    "LVFS üzerinde firmware güncellemesi mevcut.",
                    "Firmware update available via LVFS.",
                )
                .into(),
                command: "fwupdmgr get-updates".into(),
                advisory: advisory.clone(),
            });
        }
    }

    if !found_update {
        items.push(LinuxSourceItem {
            id: "system:firmware".into(),
            name: "Firmware (fwupd)".into(),
            category: "system".into(),
            source: "Firmware".into(),
            current: crate::local("Güncel", "Current").into(),
            available: String::new(),
            status: "up-to-date".into(),
            origin: "LVFS / fwupd".into(),
            note: crate::local(
                "Bekleyen firmware güncellemesi yok.",
                "No pending firmware updates.",
            )
            .into(),
            command: "fwupdmgr get-updates".into(),
            advisory,
        });
    }
}

// ─── 5. Kernel ───────────────────────────────────────────────────────────────

fn scan_kernel(
    env: &dyn ProbeEnv,
    installed_pkgs: &HashMap<String, String>,
    apt_state: &Option<Result<Vec<AptPackage>, String>>,
    items: &mut Vec<LinuxSourceItem>,
    errors: &mut Vec<SourceCheckError>,
) {
    let uname_bin = env
        .which("uname")
        .unwrap_or_else(|| PathBuf::from("/usr/bin/uname"));
    let running_kernel = match env.run_cmd(&uname_bin, &["-r"], &[], 5) {
        Ok(o) if o.success() && !o.stdout.trim().is_empty() => o.stdout.trim().to_string(),
        Ok(o) => {
            let detail = o.detail();
            errors.push(SourceCheckError {
                source: "Kernel".into(),
                message: detail.clone(),
            });
            items.push(LinuxSourceItem {
                id: "system:kernel".into(),
                name: "Linux Kernel".into(),
                category: "system".into(),
                source: "Kernel".into(),
                current: "—".into(),
                available: String::new(),
                status: "failed".into(),
                origin: "uname".into(),
                note: detail,
                command: "uname -r".into(),
                advisory: String::new(),
            });
            return;
        }
        Err(e) => {
            errors.push(SourceCheckError {
                source: "Kernel".into(),
                message: e.clone(),
            });
            items.push(LinuxSourceItem {
                id: "system:kernel".into(),
                name: "Linux Kernel".into(),
                category: "system".into(),
                source: "Kernel".into(),
                current: "—".into(),
                available: String::new(),
                status: "failed".into(),
                origin: "uname".into(),
                note: e,
                command: "uname -r".into(),
                advisory: String::new(),
            });
            return;
        }
    };

    let kernel_pkg = installed_pkgs
        .keys()
        .find(|k| k.starts_with("linux-image-generic"))
        .or_else(|| installed_pkgs.keys().find(|k| k.starts_with("linux-generic")))
        .cloned();
    let origin = kernel_pkg.clone().unwrap_or_else(|| "linux-kernel".into());
    let reboot_required = env.path_exists(Path::new("/run/reboot-required"));
    let advisory = if reboot_required {
        crate::local(
            "Yalnızca bildirim. Kurulu çekirdek değişikliği için yeniden başlatma gerekiyor.",
            "Notice only. A reboot is required for installed kernel changes.",
        )
    } else {
        crate::local(
            "Yalnızca sürüm ve güncelleme bildirimi. Çalışan çekirdek değiştirilmez.",
            "Version and update notice only. Running kernel is never modified.",
        )
    }
    .to_string();

    match apt_state {
        Some(Ok(upgradable)) => {
            let candidate = upgradable.iter().find(|p| {
                kernel_pkg.as_deref() == Some(p.name.as_str())
                    || p.name.starts_with("linux-image-generic")
                    || p.name.starts_with("linux-image-")
            });
            if let Some(pkg) = candidate {
                items.push(LinuxSourceItem {
                    id: "system:kernel".into(),
                    name: "Linux Kernel".into(),
                    category: "system".into(),
                    source: "Kernel".into(),
                    current: running_kernel,
                    available: pkg.available.clone(),
                    status: "update".into(),
                    origin: pkg.name.clone(),
                    note: crate::local(
                        "APT deposunda yeni çekirdek sürümü mevcut.",
                        "New kernel version available in APT repository.",
                    )
                    .into(),
                    command: format!("apt-cache policy {}", pkg.name),
                    advisory,
                });
            } else {
                items.push(LinuxSourceItem {
                    id: "system:kernel".into(),
                    name: "Linux Kernel".into(),
                    category: "system".into(),
                    source: "Kernel".into(),
                    current: running_kernel,
                    available: String::new(),
                    status: "up-to-date".into(),
                    origin,
                    note: crate::local(
                        "Bekleyen çekirdek güncellemesi yok.",
                        "No pending kernel updates.",
                    )
                    .into(),
                    command: String::new(),
                    advisory,
                });
            }
        }
        Some(Err(e)) => {
            errors.push(SourceCheckError {
                source: "Kernel".into(),
                message: local_format!(
                    "Çekirdek güncelleme kontrolü başarısız: {e}",
                    "Kernel update check failed: {e}"
                ),
            });
            items.push(LinuxSourceItem {
                id: "system:kernel".into(),
                name: "Linux Kernel".into(),
                category: "system".into(),
                source: "Kernel".into(),
                current: running_kernel,
                available: String::new(),
                status: "failed".into(),
                origin,
                note: e.clone(),
                command: String::new(),
                advisory,
            });
        }
        None => {
            items.push(LinuxSourceItem {
                id: "system:kernel".into(),
                name: "Linux Kernel".into(),
                category: "system".into(),
                source: "Kernel".into(),
                current: running_kernel,
                available: String::new(),
                status: "tracked".into(),
                origin,
                note: crate::local(
                    "Çalışan çekirdek sürümü tespit edildi.",
                    "Running kernel version detected.",
                )
                .into(),
                command: String::new(),
                advisory,
            });
        }
    }
}

// ─── 6. NVIDIA ───────────────────────────────────────────────────────────────

fn scan_nvidia(
    env: &dyn ProbeEnv,
    installed_pkgs: &HashMap<String, String>,
    apt_state: &Option<Result<Vec<AptPackage>, String>>,
    items: &mut Vec<LinuxSourceItem>,
    errors: &mut Vec<SourceCheckError>,
) {
    let smi = env.which("nvidia-smi");
    let driver_pkg = installed_pkgs
        .iter()
        .find(|(k, _)| k.starts_with("nvidia-driver-"))
        .map(|(k, v)| (k.clone(), v.clone()));

    if smi.is_none() && driver_pkg.is_none() {
        // NVIDIA kurulu değil: gösterme.
        return;
    }

    let advisory = crate::local(
        "Yalnızca sürüm ve güncelleme bildirimi. GPU sürücüsü değiştirilmez.",
        "Version and update notice only. GPU driver is never modified.",
    )
    .to_string();

    let (gpu_name, driver_ver, smi_err) = match smi {
        Some(bin) => match env.run_cmd(
            &bin,
            &["--query-gpu=name,driver_version", "--format=csv,noheader"],
            &[],
            10,
        ) {
            Ok(out) if out.success() => {
                if let Some(first) = out.stdout.lines().map(str::trim).find(|l| !l.is_empty()) {
                    let mut cols = first.splitn(2, ',');
                    let gpu = cols.next().map(str::trim).unwrap_or("NVIDIA GPU").to_string();
                    let ver = cols.next().map(str::trim).unwrap_or("").to_string();
                    (gpu, ver, None)
                } else {
                    (
                        "NVIDIA GPU".into(),
                        String::new(),
                        Some(
                            crate::local(
                                "nvidia-smi boş çıktı döndürdü.",
                                "nvidia-smi returned empty output.",
                            )
                            .to_string(),
                        ),
                    )
                }
            }
            Ok(out) => ("NVIDIA GPU".into(), String::new(), Some(out.detail())),
            Err(e) => ("NVIDIA GPU".into(), String::new(), Some(e)),
        },
        None => (
            "NVIDIA GPU".into(),
            driver_pkg.as_ref().map(|(_, v)| v.clone()).unwrap_or_default(),
            None,
        ),
    };

    let origin = driver_pkg
        .as_ref()
        .map(|(k, _)| k.clone())
        .unwrap_or_else(|| "nvidia-smi".into());
    let current = if !driver_ver.is_empty() {
        driver_ver
    } else {
        driver_pkg
            .as_ref()
            .map(|(_, v)| v.clone())
            .unwrap_or_else(|| "—".into())
    };

    if let Some(err) = smi_err {
        errors.push(SourceCheckError {
            source: "NVIDIA".into(),
            message: err.clone(),
        });
        items.push(LinuxSourceItem {
            id: "system:nvidia".into(),
            name: gpu_name,
            category: "system".into(),
            source: "NVIDIA".into(),
            current,
            available: String::new(),
            status: "failed".into(),
            origin,
            note: err,
            command: "nvidia-smi".into(),
            advisory,
        });
        return;
    }

    match apt_state {
        Some(Ok(upgradable)) => {
            let candidate = upgradable.iter().find(|p| {
                driver_pkg.as_ref().map(|(k, _)| k.as_str()) == Some(p.name.as_str())
                    || p.name.starts_with("nvidia-driver-")
            });
            if let Some(pkg) = candidate {
                items.push(LinuxSourceItem {
                    id: "system:nvidia".into(),
                    name: gpu_name,
                    category: "system".into(),
                    source: "NVIDIA".into(),
                    current,
                    available: pkg.available.clone(),
                    status: "update".into(),
                    origin: pkg.name.clone(),
                    note: crate::local(
                        "APT deposunda yeni NVIDIA sürücü paketi mevcut.",
                        "New NVIDIA driver package available in APT repository.",
                    )
                    .into(),
                    command: format!("apt-cache policy {}", pkg.name),
                    advisory,
                });
            } else {
                items.push(LinuxSourceItem {
                    id: "system:nvidia".into(),
                    name: gpu_name,
                    category: "system".into(),
                    source: "NVIDIA".into(),
                    current,
                    available: String::new(),
                    status: "up-to-date".into(),
                    origin,
                    note: crate::local(
                        "Bekleyen NVIDIA sürücü güncellemesi yok.",
                        "No pending NVIDIA driver updates.",
                    )
                    .into(),
                    command: String::new(),
                    advisory,
                });
            }
        }
        Some(Err(e)) => {
            errors.push(SourceCheckError {
                source: "NVIDIA".into(),
                message: local_format!(
                    "NVIDIA güncelleme kontrolü başarısız: {e}",
                    "NVIDIA update check failed: {e}"
                ),
            });
            items.push(LinuxSourceItem {
                id: "system:nvidia".into(),
                name: gpu_name,
                category: "system".into(),
                source: "NVIDIA".into(),
                current,
                available: String::new(),
                status: "failed".into(),
                origin,
                note: e.clone(),
                command: String::new(),
                advisory,
            });
        }
        None => {
            items.push(LinuxSourceItem {
                id: "system:nvidia".into(),
                name: gpu_name,
                category: "system".into(),
                source: "NVIDIA".into(),
                current,
                available: String::new(),
                status: "tracked".into(),
                origin,
                note: crate::local(
                    "Aktif NVIDIA sürücüsü tespit edildi.",
                    "Active NVIDIA driver detected.",
                )
                .into(),
                command: String::new(),
                advisory,
            });
        }
    }
}

// ─── 7. Docker ───────────────────────────────────────────────────────────────

fn scan_docker(
    env: &dyn ProbeEnv,
    installed_pkgs: &HashMap<String, String>,
    apt_state: &Option<Result<Vec<AptPackage>, String>>,
    items: &mut Vec<LinuxSourceItem>,
    errors: &mut Vec<SourceCheckError>,
) {
    let docker = env.which("docker");
    let docker_pkg = installed_pkgs
        .get("docker-ce")
        .map(|v| ("docker-ce".to_string(), v.clone()))
        .or_else(|| {
            installed_pkgs
                .get("docker.io")
                .map(|v| ("docker.io".to_string(), v.clone()))
        })
        .or_else(|| {
            installed_pkgs
                .get("docker-ce-cli")
                .map(|v| ("docker-ce-cli".to_string(), v.clone()))
        });

    if docker.is_none() && docker_pkg.is_none() {
        return;
    }

    let advisory = crate::local(
        "Yalnızca sürüm ve güncelleme bildirimi. Çalışan container'lar ve Docker servisi değiştirilmez.",
        "Version and update notice only. Running containers and the Docker daemon are never modified.",
    )
    .to_string();

    let origin = docker_pkg
        .as_ref()
        .map(|(k, _)| k.clone())
        .unwrap_or_else(|| "docker".into());

    let (current, daemon_err) = match docker {
        Some(bin) => match env.run_cmd(
            &bin,
            &["version", "--format", "{{.Client.Version}}|{{.Server.Version}}"],
            &[],
            8,
        ) {
            Ok(out) if out.success() => {
                let raw = out.stdout.trim();
                let mut parts = raw.splitn(2, '|');
                let client = parts.next().map(str::trim).unwrap_or("");
                let server = parts.next().map(str::trim).unwrap_or("");
                let ver = if !server.is_empty() && server != client {
                    format!("{client} / {server}")
                } else if !client.is_empty() {
                    client.to_string()
                } else {
                    "—".into()
                };
                (ver, None)
            }
            Ok(out) => {
                // Daemon kapalı veya yetkisizse istemci sürümünü yine de okumaya çalış.
                let client_ver = env
                    .run_cmd(&bin, &["version", "--format", "{{.Client.Version}}"], &[], 5)
                    .ok()
                    .filter(|o| !o.stdout.trim().is_empty())
                    .map(|o| o.stdout.trim().to_string())
                    .unwrap_or_else(|| "—".into());
                (client_ver, Some(out.detail()))
            }
            Err(e) => ("—".into(), Some(e)),
        },
        None => (
            docker_pkg
                .as_ref()
                .map(|(_, v)| v.clone())
                .unwrap_or_else(|| "—".into()),
            None,
        ),
    };

    if let Some(err) = daemon_err {
        errors.push(SourceCheckError {
            source: "Docker".into(),
            message: err.clone(),
        });
        items.push(LinuxSourceItem {
            id: "system:docker".into(),
            name: "Docker Engine".into(),
            category: "system".into(),
            source: "Docker".into(),
            current,
            available: String::new(),
            status: "failed".into(),
            origin,
            note: err,
            command: "docker version".into(),
            advisory,
        });
        return;
    }

    match apt_state {
        Some(Ok(upgradable)) => {
            let candidate = upgradable
                .iter()
                .find(|p| matches!(p.name.as_str(), "docker-ce" | "docker-ce-cli" | "docker.io"));
            if let Some(pkg) = candidate {
                items.push(LinuxSourceItem {
                    id: "system:docker".into(),
                    name: "Docker Engine".into(),
                    category: "system".into(),
                    source: "Docker".into(),
                    current,
                    available: pkg.available.clone(),
                    status: "update".into(),
                    origin: pkg.name.clone(),
                    note: crate::local(
                        "APT deposunda yeni Docker sürümü mevcut.",
                        "New Docker version available in APT repository.",
                    )
                    .into(),
                    command: format!("apt-cache policy {}", pkg.name),
                    advisory,
                });
            } else {
                items.push(LinuxSourceItem {
                    id: "system:docker".into(),
                    name: "Docker Engine".into(),
                    category: "system".into(),
                    source: "Docker".into(),
                    current,
                    available: String::new(),
                    status: "up-to-date".into(),
                    origin,
                    note: crate::local(
                        "Bekleyen Docker güncellemesi yok.",
                        "No pending Docker updates.",
                    )
                    .into(),
                    command: String::new(),
                    advisory,
                });
            }
        }
        Some(Err(e)) => {
            errors.push(SourceCheckError {
                source: "Docker".into(),
                message: local_format!(
                    "Docker güncelleme kontrolü başarısız: {e}",
                    "Docker update check failed: {e}"
                ),
            });
            items.push(LinuxSourceItem {
                id: "system:docker".into(),
                name: "Docker Engine".into(),
                category: "system".into(),
                source: "Docker".into(),
                current,
                available: String::new(),
                status: "failed".into(),
                origin,
                note: e.clone(),
                command: String::new(),
                advisory,
            });
        }
        None => {
            items.push(LinuxSourceItem {
                id: "system:docker".into(),
                name: "Docker Engine".into(),
                category: "system".into(),
                source: "Docker".into(),
                current,
                available: String::new(),
                status: "tracked".into(),
                origin,
                note: crate::local(
                    "Kurulu Docker sürümü tespit edildi.",
                    "Installed Docker version detected.",
                )
                .into(),
                command: String::new(),
                advisory,
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::Ordering;

    struct MockEnv {
        home: PathBuf,
        bins: HashMap<String, PathBuf>,
        cmds: HashMap<String, Result<CmdOut, String>>,
        http: HashMap<String, Result<String, String>>,
        existing_paths: HashSet<PathBuf>,
        local_bins: Vec<PathBuf>,
    }

    impl MockEnv {
        fn new(home: PathBuf) -> Self {
            let local_bin = home.join(".local/bin");
            Self {
                home,
                bins: HashMap::new(),
                cmds: HashMap::new(),
                http: HashMap::new(),
                existing_paths: HashSet::new(),
                local_bins: vec![local_bin],
            }
        }

        fn with_bin(mut self, name: &str) -> Self {
            self.bins.insert(name.into(), PathBuf::from(format!("/mock/bin/{name}")));
            self
        }

        fn with_cmd(mut self, key: &str, out: Result<CmdOut, String>) -> Self {
            self.cmds.insert(key.into(), out);
            self
        }

        fn with_http(mut self, url: &str, body: Result<&str, &str>) -> Self {
            self.http.insert(
                url.into(),
                body.map(str::to_string).map_err(str::to_string),
            );
            self
        }
    }

    impl ProbeEnv for MockEnv {
        fn home_dir(&self) -> Option<PathBuf> {
            Some(self.home.clone())
        }

        fn which(&self, name: &str) -> Option<PathBuf> {
            self.bins.get(name).cloned()
        }

        fn run_cmd(
            &self,
            program: &Path,
            args: &[&str],
            _env: &[(&str, &str)],
            _timeout_secs: u64,
        ) -> Result<CmdOut, String> {
            let name = program.file_name().and_then(|s| s.to_str()).unwrap_or("");
            let key = format!("{} {}", name, args.join(" "));
            if let Some(res) = self.cmds.get(&key) {
                return res.clone();
            }
            if let Some(res) = self.cmds.get(name) {
                return res.clone();
            }
            Err(format!("unexpected mock command: {key}"))
        }

        fn http_get(&self, url: &str) -> Result<String, String> {
            self.http
                .get(url)
                .cloned()
                .unwrap_or_else(|| Err(format!("no mock http for {url}")))
        }

        fn path_exists(&self, path: &Path) -> bool {
            self.existing_paths.contains(path)
        }

        fn local_bin_dirs(&self) -> Vec<PathBuf> {
            self.local_bins.clone()
        }
    }

    fn ok(stdout: &str) -> Result<CmdOut, String> {
        Ok(CmdOut {
            stdout: stdout.into(),
            stderr: String::new(),
            code: Some(0),
        })
    }

    fn exit(code: i32, stderr: &str) -> Result<CmdOut, String> {
        Ok(CmdOut {
            stdout: String::new(),
            stderr: stderr.into(),
            code: Some(code),
        })
    }

    fn temp_home(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "updateflow-phase-m-{tag}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write_valid_appimage(path: &Path, zsync: Option<&str>) {
        let mut bytes = vec![0u8; 256];
        bytes[0..4].copy_from_slice(b"\x7fELF");
        bytes[8..11].copy_from_slice(b"AI\x02");
        if let Some(info) = zsync {
            let b = info.as_bytes();
            bytes[32..32 + b.len()].copy_from_slice(b);
        }
        fs::write(path, bytes).unwrap();
    }

    #[test]
    fn omits_uninstalled_sources_completely() {
        let home = temp_home("empty");
        let env = MockEnv::new(home.clone())
            .with_bin("uname")
            .with_cmd("uname -r", ok("6.8.0-45-generic\n"));

        let report = scan_with_env(&env);
        assert!(report.errors.is_empty());
        // Yalnızca Linux Kernel her zaman mevcut; Flatpak, AppImage, GitHub, Firmware, NVIDIA, Docker yok.
        assert_eq!(report.items.len(), 1);
        assert_eq!(report.items[0].source, "Kernel");
        assert_eq!(report.items[0].current, "6.8.0-45-generic");

        let _ = fs::remove_dir_all(home);
    }

    #[test]
    fn flatpak_reports_updates_and_remote_failures_honestly() {
        let home = temp_home("flatpak");
        let env = MockEnv::new(home.clone())
            .with_bin("flatpak")
            .with_bin("uname")
            .with_cmd("uname -r", ok("6.8.0-45-generic\n"))
            .with_cmd(
                "flatpak list --app --columns=application,name,version,branch,origin",
                ok("org.mozilla.firefox\tFirefox\t132.0\tstable\tflathub\norg.gimp.GIMP\tGIMP\t2.10.38\tstable\tflathub\n"),
            )
            .with_cmd(
                "flatpak remotes --columns=name,url",
                ok("flathub\thttps://dl.flathub.org/repo/\n"),
            )
            .with_cmd(
                "flatpak remote-ls --updates --app --columns=application,name,version,branch,origin",
                ok("org.mozilla.firefox\tFirefox\t133.0\tstable\tflathub\n"),
            );

        let report = scan_with_env(&env);
        assert!(report.errors.is_empty());
        let ff = report.items.iter().find(|i| i.id == "flatpak:org.mozilla.firefox").unwrap();
        assert_eq!(ff.status, "update");
        assert_eq!(ff.current, "132.0");
        assert_eq!(ff.available, "133.0");
        assert!(ff.origin.contains("dl.flathub.org"));
        assert_eq!(ff.command, "flatpak update org.mozilla.firefox");

        let gimp = report.items.iter().find(|i| i.id == "flatpak:org.gimp.GIMP").unwrap();
        assert_eq!(gimp.status, "up-to-date");

        // remote-ls hata verirse güncel gösterilmez, açıkça failed raporlanır.
        let failing = MockEnv::new(home.clone())
            .with_bin("flatpak")
            .with_bin("uname")
            .with_cmd("uname -r", ok("6.8.0-45-generic\n"))
            .with_cmd(
                "flatpak list --app --columns=application,name,version,branch,origin",
                ok("org.mozilla.firefox\tFirefox\t132.0\tstable\tflathub\n"),
            )
            .with_cmd("flatpak remotes --columns=name,url", ok(""))
            .with_cmd(
                "flatpak remote-ls --updates --app --columns=application,name,version,branch,origin",
                exit(1, "error: Unable to load summary from remote flathub"),
            );

        let failed_report = scan_with_env(&failing);
        assert_eq!(failed_report.errors.len(), 1);
        assert_eq!(failed_report.errors[0].source, "Flatpak");
        let ff_fail = failed_report
            .items
            .iter()
            .find(|i| i.id == "flatpak:org.mozilla.firefox")
            .unwrap();
        assert_eq!(ff_fail.status, "failed");

        let _ = fs::remove_dir_all(home);
    }

    #[test]
    fn appimage_verifies_magic_rejects_fake_and_checks_embedded_github() {
        let home = temp_home("appimage");
        let apps = home.join("Applications");
        fs::create_dir_all(&apps).unwrap();
        // Sahte / doğrulanmamış AppImage (ELF + AI sihirli baytı yok) -> yok sayılmalı.
        fs::write(apps.join("Fake-1.0.0.AppImage"), b"not an appimage").unwrap();
        // Geçerli AppImage + gömülü GitHub zsync bilgisi.
        write_valid_appimage(
            &apps.join("Obsidian-1.7.0-x86_64.AppImage"),
            Some("gh-releases-zsync|obsidianmd|obsidian-releases|latest|Obsidian-*.AppImage.zsync"),
        );
        // Geçerli AppImage, gömülü kanal yok -> tracked.
        write_valid_appimage(&apps.join("T3-Code-x86_64.AppImage"), None);

        let env = MockEnv::new(home.clone())
            .with_bin("uname")
            .with_cmd("uname -r", ok("6.8.0-45-generic\n"))
            .with_http(
                "https://api.github.com/repos/obsidianmd/obsidian-releases/releases/latest",
                Ok(r#"{"draft":false,"prerelease":false,"tag_name":"v1.8.0"}"#),
            );

        let report = scan_with_env(&env);
        assert!(report.errors.is_empty());
        assert!(!report.items.iter().any(|i| i.name.contains("Fake")));

        let obs = report
            .items
            .iter()
            .find(|i| i.id == "appimage:Obsidian-1.7.0-x86_64.AppImage")
            .unwrap();
        assert_eq!(obs.status, "update");
        assert_eq!(obs.current, "1.7.0");
        assert_eq!(obs.available, "1.8.0");
        assert_eq!(obs.origin, "GitHub · obsidianmd/obsidian-releases");

        let t3 = report
            .items
            .iter()
            .find(|i| i.id == "appimage:T3-Code-x86_64.AppImage")
            .unwrap();
        assert_eq!(t3.status, "tracked");
        assert_eq!(t3.current, "—");

        let _ = fs::remove_dir_all(home);
    }

    #[test]
    fn github_releases_checks_installed_cli_and_rejects_prereleases() {
        let home = temp_home("github");
        let bin_dir = home.join(".local/bin");
        fs::create_dir_all(&bin_dir).unwrap();
        fs::write(bin_dir.join("uv"), b"bin").unwrap();
        fs::write(bin_dir.join("bun"), b"bin").unwrap();

        let env = MockEnv::new(home.clone())
            .with_bin("uname")
            .with_cmd("uname -r", ok("6.8.0-45-generic\n"))
            .with_cmd("uv --version", ok("uv 0.5.0\n"))
            .with_cmd("bun --version", ok("1.2.0\n"))
            .with_http(
                "https://api.github.com/repos/astral-sh/uv/releases/latest",
                Ok(r#"{"draft":false,"prerelease":false,"tag_name":"0.6.1"}"#),
            )
            .with_http(
                "https://api.github.com/repos/oven-sh/bun/releases/latest",
                Ok(r#"{"draft":false,"prerelease":true,"tag_name":"bun-v1.3.0"}"#),
            );

        let report = scan_with_env(&env);
        let uv = report.items.iter().find(|i| i.id == "github:uv").unwrap();
        assert_eq!(uv.status, "update");
        assert_eq!(uv.current, "0.5.0");
        assert_eq!(uv.available, "0.6.1");

        // Prerelease reddedilir ve failed olarak bildirilir.
        let bun = report.items.iter().find(|i| i.id == "github:bun").unwrap();
        assert_eq!(bun.status, "failed");
        assert!(report.errors.iter().any(|e| e.source.contains("Bun")));

        let _ = fs::remove_dir_all(home);
    }

    #[test]
    fn firmware_kernel_nvidia_docker_are_notification_only_and_detect_updates() {
        let home = temp_home("system");
        let mut env = MockEnv::new(home.clone())
            .with_bin("fwupdmgr")
            .with_bin("uname")
            .with_bin("apt")
            .with_bin("dpkg-query")
            .with_bin("nvidia-smi")
            .with_bin("docker")
            .with_cmd(
                "fwupdmgr get-updates --json",
                ok(r#"{"Devices":[{"Name":"UEFI dbx","DeviceId":"dbx1","Vendor":"Microsoft","Version":"20250902","Releases":[{"Version":"20260707"}]}]}"#),
            )
            .with_cmd("uname -r", ok("7.0.0-44-generic\n"))
            .with_cmd(
                "dpkg-query -W -f=${Package}\t${Status}\t${Version}\n linux-image-generic* linux-generic* nvidia-driver-* docker-ce* docker.io",
                ok("linux-image-generic-hwe-24.04\tinstall ok installed\t7.0.0-44.44\nnvidia-driver-580\tinstall ok installed\t580.196.07\ndocker-ce\tinstall ok installed\t5:29.10.2\n"),
            )
            .with_cmd(
                "apt list --upgradable",
                ok("Listing...\nlinux-image-generic-hwe-24.04/noble-updates 7.0.0-45.45 amd64 [upgradable from: 7.0.0-44.44]\nnvidia-driver-580/noble-updates 580.200.01 amd64 [upgradable from: 580.196.07]\ndocker-ce/noble 5:29.11.0 amd64 [upgradable from: 5:29.10.2]\n"),
            )
            .with_cmd(
                "nvidia-smi --query-gpu=name,driver_version --format=csv,noheader",
                ok("NVIDIA GeForce RTX 3050 Ti, 580.196.07\n"),
            )
            .with_cmd(
                "docker version --format {{.Client.Version}}|{{.Server.Version}}",
                ok("29.10.2|29.10.2\n"),
            );
        env.existing_paths.insert(PathBuf::from("/run/reboot-required"));

        let report = scan_with_env(&env);
        assert!(report.errors.is_empty());

        let fw = report.items.iter().find(|i| i.source == "Firmware").unwrap();
        assert_eq!(fw.status, "update");
        assert_eq!(fw.current, "20250902");
        assert_eq!(fw.available, "20260707");
        assert!(!fw.advisory.is_empty());

        let kernel = report.items.iter().find(|i| i.source == "Kernel").unwrap();
        assert_eq!(kernel.status, "update");
        assert_eq!(kernel.current, "7.0.0-44-generic");
        assert_eq!(kernel.available, "7.0.0-45.45");
        assert!(!kernel.advisory.is_empty());

        let nvidia = report.items.iter().find(|i| i.source == "NVIDIA").unwrap();
        assert_eq!(nvidia.status, "update");
        assert_eq!(nvidia.current, "580.196.07");
        assert_eq!(nvidia.available, "580.200.01");

        let docker = report.items.iter().find(|i| i.source == "Docker").unwrap();
        assert_eq!(docker.status, "update");
        assert_eq!(docker.current, "29.10.2");
        assert_eq!(docker.available, "5:29.11.0");
        assert!(!docker.advisory.is_empty());

        let _ = fs::remove_dir_all(home);
    }

    #[test]
    fn fwupdmgr_exit_2_is_up_to_date_and_docker_daemon_error_is_reported() {
        let home = temp_home("edge");
        let env = MockEnv::new(home.clone())
            .with_bin("fwupdmgr")
            .with_bin("uname")
            .with_bin("docker")
            .with_cmd("fwupdmgr get-updates --json", exit(2, "No upgrades for devices"))
            .with_cmd("uname -r", ok("6.8.0-45-generic\n"))
            .with_cmd(
                "docker version --format {{.Client.Version}}|{{.Server.Version}}",
                exit(1, "Cannot connect to the Docker daemon"),
            )
            .with_cmd("docker version --format {{.Client.Version}}", ok("29.10.2\n"));

        let report = scan_with_env(&env);
        let fw = report.items.iter().find(|i| i.source == "Firmware").unwrap();
        assert_eq!(fw.status, "up-to-date");

        let docker = report.items.iter().find(|i| i.source == "Docker").unwrap();
        assert_eq!(docker.status, "failed");
        assert_eq!(docker.current, "29.10.2");
        assert!(report.errors.iter().any(|e| e.source == "Docker"));

        // İngilizce metin kontrolü
        crate::ENGLISH.store(true, Ordering::Relaxed);
        let en_report = scan_with_env(&env);
        let en_fw = en_report.items.iter().find(|i| i.source == "Firmware").unwrap();
        assert!(en_fw.note.contains("No pending firmware updates"));
        crate::ENGLISH.store(false, Ordering::Relaxed);

        let _ = fs::remove_dir_all(home);
    }
}
