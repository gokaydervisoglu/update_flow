//! Linux (Ubuntu/Debian) güncelleme kaynakları: apt, snap, npm.
//!
//! Bu modül yalnızca `target_os = "linux"` derlemelerinde derlenir. Windows
//! binary'sine girmez. Tüm komutlar `#[tauri::command]` ile işaretlenir ve
//! `lib.rs`'teki `generate_handler!` üzerinden kaydedilir.
//!
//! Yetki modeli:
//! - **Kullanıcı yetkisi** (root gerekmez): tarama/tespit komutları, npm güncelleme.
//! - **pkexec + polkit** (root): apt ve snap güncelleme. Root işlemleri
//!   `/usr/share/updateflow/updateflow-helper` script'ini tek bir `pkexec`
//!   çağrısıyla çalıştırır → tek şifre diyaloğu.

pub mod apt;
pub mod applications;
pub mod npm;
pub mod polkit;
pub mod snap;
pub mod stream;
pub mod system;

use serde::Serialize;
use tauri::AppHandle;

use crate::process;
use self::system::LinuxSystemInfo;

use self::apt::{parse_apt_list, AptPackage};
use self::applications::{enrich_apt_updates, LinuxApplicationUpdate};
use self::npm::{parse_npm_outdated, NpmPackage};
use self::snap::{parse_snap_list, SnapPackage};

/// Bir komut çalıştırılabilir mi? Yoksa zarif bir hata döndür.
fn check_binary(name: &str) -> Result<(), String> {
    if which::which(name).is_none() {
        return Err(format!(
            "{name} bulunamadı. İlgili paketin kurulu olduğundan emin olun."
        ));
    }
    Ok(())
}

mod which {
    /// `which` crate bağımlılığı eklememek için minimal PATH araması.
    pub fn which(name: &str) -> Option<std::path::PathBuf> {
        let path = std::env::var_os("PATH")?;
        for dir in std::env::split_paths(&path) {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
        None
    }
}

/// `update-log` olayıyla arayüze bir satır gönderir (mod.rs içi kullanım için).
fn emit(app: &AppHandle, line: String, kind: &str) {
    use tauri::Emitter;
    let _ = app.emit(
        "update-log",
        serde_json::json!({ "line": line, "kind": kind }),
    );
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SecurityCount {
    pub total: i32,
    pub security: i32,
}

// ─── apt ───────────────────────────────────────────────────────────────────

/// `apt list --upgradable` çıktısını döner. Komut başarısız olursa hata döner —
/// başarısız tarama "güncel" gibi gösterilmez.
fn run_apt_list() -> Result<String, String> {
    // Sabit İngilizce yerel ayar: ayrıştırıcı İngilizce çıktıya göre çalışır.
    // Kullanıcının okuyabileceği bir çıktıdır; root gerekmez.
    let mut cmd = process::hidden_command("apt");
    cmd.args(["list", "--upgradable"])
        .env("LANG", "C")
        .env("LC_ALL", "C");
    let out = process::run_scan(cmd, "apt list", process::SCAN_TIMEOUT)?;
    process::require_success("apt list", &out)?;
    Ok(out.stdout)
}

/// Güncellenebilir apt paketlerini listeler. Root gerekmez.
#[tauri::command]
pub async fn apt_list_upgrades() -> Result<Vec<AptPackage>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        check_binary("apt")?;
        Ok(parse_apt_list(&run_apt_list()?))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// apt-check aracıyla toplam ve güvenlik güncellemesi sayısını döndürür. Komut başarısız
/// olursa ya da çıktı beklenen biçimde değilse hata döner — başarısız tarama "0 güvenlik
/// güncellemesi" gibi gösterilmez.
#[tauri::command]
pub async fn apt_security_count() -> Result<SecurityCount, String> {
    tauri::async_runtime::spawn_blocking(|| {
        // update-notifier paketindeki apt-check aracı.
        let bin = "/usr/lib/update-notifier/apt-check";
        let out = process::run_scan(process::hidden_command(bin), "apt-check", process::SCAN_TIMEOUT)?;
        process::require_success("apt-check", &out)?;
        // apt-check çıktısı stderr'e "total;security" biçiminde yazılır.
        parse_security_count(&out.stderr)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// "total;security" satırını sayılara çevirir; tanınmayan çıktıda hata döner.
fn parse_security_count(stderr: &str) -> Result<SecurityCount, String> {
    let raw = stderr.trim();
    let parts: Vec<&str> = raw.splitn(2, ';').collect();
    let tanınmadı = || format!("apt-check çıktısı tanınmadı: {raw:?}");
    let total: i32 = parts
        .first()
        .and_then(|s| s.trim().parse().ok())
        .ok_or_else(tanınmadı)?;
    let security: i32 = parts
        .get(1)
        .and_then(|s| s.trim().parse().ok())
        .ok_or_else(tanınmadı)?;
    Ok(SecurityCount { total, security })
}

/// apt paketlerini root olarak günceller. pkexec ile helper script çağrılır.
/// `pkgs` boşsa `apt-get upgrade` (tümü) çalışır.
#[tauri::command]
pub async fn apt_upgrade(app: AppHandle, pkgs: Vec<String>) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        polkit::run_helper(&app, "apt-upgrade", &pkgs)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Güncellenebilir GUI uygulamalarını listeler.
///
/// İlk sürümde kaynak apt/deb'dir; paket satırları `.desktop` metadata ile
/// zenginleştirilir. Chrome/VS Code gibi repository tabanlı uygulamalar burada
/// logo ve görünen adla listelenir.
#[tauri::command]
pub async fn application_list_updates() -> Result<Vec<LinuxApplicationUpdate>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        check_binary("apt")?;
        let text = run_apt_list()?;
        let updates = parse_apt_list(&text);
        Ok(enrich_apt_updates(&updates))
    })
    .await
    .map_err(|e| e.to_string())?
}

// ─── snap ──────────────────────────────────────────────────────────────────

/// Güncellenebilir snap'leri listeler. Root gerekmez.
#[tauri::command]
pub async fn snap_list() -> Result<Vec<SnapPackage>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        if check_binary("snap").is_err() {
            // snapd kurulu değilse sessizce boş liste + çağıran tarafta uyarı.
            return Ok(Vec::new());
        }
        let mut cmd = process::hidden_command("snap");
        cmd.args(["refresh", "--list", "--unicode=never"]);
        let out = process::run_scan(cmd, "snap refresh --list", process::SCAN_TIMEOUT)?;
        // snapd yanıt vermiyorsa boş liste değil hata gösterilir.
        process::require_success("snap refresh --list", &out)?;
        let text = out.stdout;
        Ok(parse_snap_list(&text))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// snap paketlerini root olarak günceller. pkexec ile helper çağrılır.
#[tauri::command]
pub async fn snap_refresh(app: AppHandle, pkgs: Vec<String>) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        polkit::run_helper(&app, "snap-refresh", &pkgs)
    })
    .await
    .map_err(|e| e.to_string())?
}

// ─── npm ───────────────────────────────────────────────────────────────────

/// `npm outdated -g --json` çıktısından güncellenebilir paket adlarını döndürür.
fn list_outdated_npm_names() -> Result<Vec<String>, String> {
    check_binary("npm")?;
    let out = std::process::Command::new("npm")
        .args(["outdated", "-g", "--depth=0", "--json"])
        .output()
        .map_err(|e| format!("npm çalıştırılamadı: {e}"))?;
    let text = String::from_utf8_lossy(&out.stdout).to_string();
    Ok(parse_npm_outdated(&text)
        .into_iter()
        .map(|p| p.name)
        .collect())
}

/// `npm prefix -g` çıktısını döndürür (ör. `/usr` veya `~/.npm-global`).
fn npm_global_prefix() -> Result<std::path::PathBuf, String> {
    check_binary("npm")?;
    let out = std::process::Command::new("npm")
        .args(["prefix", "-g"])
        .output()
        .map_err(|e| format!("npm çalıştırılamadı: {e}"))?;
    Ok(std::path::PathBuf::from(
        String::from_utf8_lossy(&out.stdout).trim(),
    ))
}

/// Dizine geçici bir dosya yazmayı dener; izin reddi = yazılamaz.
fn dir_writable(dir: &std::path::Path) -> bool {
    let probe = dir.join(format!(".updateflow-probe-{}", std::process::id()));
    match std::fs::File::create(&probe) {
        Ok(_) => {
            let _ = std::fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

/// Güncellenebilir global npm paketlerini listeler. Root gerekmez.
#[tauri::command]
pub async fn npm_list_outdated() -> Result<Vec<NpmPackage>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        check_binary("npm")?;
        let out = std::process::Command::new("npm")
            .args(["outdated", "-g", "--depth=0", "--json"])
            .output()
            .map_err(|e| format!("npm çalıştırılamadı: {e}"))?;
        // npm outdated, güncellenebilir paket yoksa exit code 1 döndürür;
        // stdout yine de geçerli JSON içerir.
        let text = String::from_utf8_lossy(&out.stdout).to_string();
        Ok(parse_npm_outdated(&text))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Global npm paketlerini en son sürüme (latest) günceller.
///
/// İki çalışma modu vardır:
///
/// 1. Global önek kullanıcıya aitse (nvm, ~/.npm-global…): KULLANICI yetkisiyle
///    paket paket `npm install -g pkg@latest` çalışır — root asla kullanılmaz,
///    izin yapısı bozulmaz.
/// 2. Global önek root'a aitse (apt ile kurulu npm, önek `/usr`): kullanıcı
///    modunda kurulum EACCES ("permission denied") ile başarısız olur. Bu
///    durumda apt/snap gibi pkexec + helper kullanılır: tüm paketler TEK şifre
///    diyaloğunda root olarak güncellenir.
///
/// Not: `npm update -g` paketleri "latest" değil semver aralığındaki "wanted"
/// sürümüne güncellediği için her iki modda da `install -g pkg@latest`
/// kullanılır — semver aralığını yok sayar, en son sürümü kurar.
///
/// `pkgs` boşsa önce `npm outdated --json` ile güncellenebilir paket listesi
/// çekilir.
#[tauri::command]
pub async fn npm_upgrade(app: AppHandle, pkgs: Vec<String>) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let names = if pkgs.is_empty() {
            list_outdated_npm_names()?
        } else {
            pkgs
        };
        if names.is_empty() {
            return Ok(true);
        }

        // Root sahiplikli önek (ör. /usr): kullanıcı modu EACCES ile ölür;
        // tek pkexec çağrısı → tek şifre diyaloğu.
        let prefix = npm_global_prefix()?;
        if !dir_writable(&prefix) {
            emit(
                &app,
                format!(
                    "npm global öneki ({}) root sahiplikli — \
                     yetkili güncelleme başlatılıyor (şifre sorulabilir).",
                    prefix.display()
                ),
                "info",
            );
            let specs: Vec<String> = names.iter().map(|n| format!("{n}@latest")).collect();
            return polkit::run_npm_helper(&app, &specs);
        }

        // Kullanıcı öneki: paket bazlı akış.
        let mut all_ok = true;
        for name in &names {
            emit(&app, format!("— {name} —"), "info");
            // install -g <name>@latest: semver aralığını yok say, en son sürüme kur.
            // `pkg` binding'siz `&format!(...)` geçici değeri args vektöründen
            // önce drop edilir → E0716. Önce binding'e al, sonra referans ver.
            let pkg = format!("{name}@latest");
            let args: Vec<&str> = vec!["install", "-g", &pkg];
            let ok = stream::run_and_stream(&app, "npm", &args)?;
            if !ok {
                emit(&app, format!("{name} güncellenemedi."), "error");
                all_ok = false;
            }
        }
        Ok(all_ok)
    })
    .await
    .map_err(|e| e.to_string())?
}

// ─── system ────────────────────────────────────────────────────────────────

/// Linux sistem bilgisini döndürür (Windows'taki `system_info` muadili).
#[tauri::command]
pub async fn system_info_linux() -> Result<LinuxSystemInfo, String> {
    tauri::async_runtime::spawn_blocking(system::gather)
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn security_count_parses_total_and_security() {
        let parsed = parse_security_count("12;3\n").unwrap();
        assert_eq!((parsed.total, parsed.security), (12, 3));
        assert!(parse_security_count("").is_err());
        assert!(parse_security_count("bir hata oluştu").is_err());
    }
}
