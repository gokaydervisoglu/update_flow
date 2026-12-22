//! Linux (Ubuntu/Debian) güncelleme kaynakları: apt ve snap.
//!
//! Bu modül yalnızca `target_os = "linux"` derlemelerinde derlenir. Windows
//! binary'sine girmez. Tüm komutlar `#[tauri::command]` ile işaretlenir ve
//! `lib.rs`'teki `generate_handler!` üzerinden kaydedilir.
//!
//! Yetki modeli:
//! - **Kullanıcı yetkisi** (root gerekmez): tarama/tespit komutları.
//! - **pkexec + polkit** (root): apt ve snap güncelleme. Root işlemleri
//!   `/usr/share/updateflow/updateflow-helper` script'ini tek bir `pkexec`
//!   çağrısıyla çalıştırır → tek şifre diyaloğu.

pub mod applications;
pub mod apt;
pub mod developer;
pub mod polkit;
pub mod snap;
pub mod sources;
pub mod stream;
pub mod system;

use serde::Serialize;
use tauri::AppHandle;

use self::system::LinuxSystemInfo;
use crate::process;

use self::applications::{enrich_apt_updates, LinuxApplicationUpdate};
use self::apt::{parse_apt_list, AptPackage};
use self::polkit::UpgradeOutcome;
use self::snap::{parse_snap_list, SnapPackage};

/// Bir komut çalıştırılabilir mi? Yoksa zarif bir hata döndür.
fn check_binary(name: &str) -> Result<(), String> {
    if which::which(name).is_none() {
        return Err(local_format!(
            "{name} bulunamadı. İlgili paketin kurulu olduğundan emin olun.",
            "{name} not found. Make sure the corresponding package is installed."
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
        let out = process::run_scan(
            process::hidden_command(bin),
            "apt-check",
            process::SCAN_TIMEOUT,
        )?;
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
    let tanınmadı = || {
        local_format!(
            "apt-check çıktısı tanınmadı: {raw:?}",
            "Unrecognized apt-check output: {raw:?}"
        )
    };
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

// Boş seçim helper için "tümü" demektir. Kayıtlı istisnalar varken
// ne geniş kapsamlı istek ne de önceki taramadan kalmış bir seçim geçebilir.
fn check_scope(
    source: &str,
    names: &[String],
    skipped: &std::collections::HashSet<String>,
) -> Result<(), String> {
    let prefix = format!("{source}:");
    if skipped
        .iter()
        .filter_map(|id| id.strip_prefix(&prefix))
        .any(|name| names.is_empty() || names.iter().any(|n| n == name))
    {
        return Err(crate::local(
            "Atlama listesi değişti. Paketleri yeniden tarayın.",
            "Skipped packages changed. Rescan packages.",
        )
        .into());
    }
    Ok(())
}

fn exclusions() -> Result<std::collections::HashSet<String>, String> {
    Ok(crate::skip_list::SkipListStore::real()?
        .read_only()?
        .packages
        .into_iter()
        .map(|entry| entry.id)
        .collect())
}

/// apt paketlerini root olarak günceller. pkexec ile helper script çağrılır.
/// `pkgs` boşsa `apt-get upgrade` (tümü) çalışır.
#[tauri::command]
pub async fn apt_upgrade(app: AppHandle, pkgs: Vec<String>) -> Result<UpgradeOutcome, String> {
    tauri::async_runtime::spawn_blocking(move || {
        check_scope("apt", &pkgs, &exclusions()?)?;
        polkit::run_helper(&app, "session-apt", &pkgs)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// İki kaynak tek yetkilendirmeyle aynı hizmet içinde sırayla çalışır.
#[tauri::command]
pub async fn linux_upgrade_all(
    app: AppHandle,
    apt: Vec<String>,
    snap: Vec<String>,
) -> Result<UpgradeOutcome, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let skipped = exclusions()?;
        check_scope("apt", &apt, &skipped)?;
        check_scope("snap", &snap, &skipped)?;
        if apt.is_empty() && snap.is_empty() {
            return polkit::run_helper(&app, "session-all", &[]);
        }
        if apt.is_empty() || snap.is_empty() {
            return Err(crate::local(
                "Her iki kaynak için de paket seçilmelidir.",
                "Select packages from both sources.",
            )
            .into());
        }
        let args: Vec<_> = apt
            .iter()
            .map(|p| format!("apt.{p}"))
            .chain(snap.iter().map(|p| format!("snap.{p}")))
            .collect();
        polkit::run_helper(&app, "session-selected", &args)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LinuxHealth {
    audit_pending: bool,
    reboot_required: bool,
    session_active: bool,
}

#[tauri::command]
pub async fn linux_health() -> Result<LinuxHealth, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut cmd = process::hidden_command("/usr/bin/dpkg");
        cmd.arg("--audit");
        let out = process::run_scan(cmd, "dpkg", std::time::Duration::from_secs(15))?;
        process::require_success("dpkg", &out)?;
        let mut unit = process::hidden_command("/usr/bin/systemctl");
        unit.args(["is-active", "updateflow-upgrade.service"]);
        let active = process::run_scan(unit, "systemctl", std::time::Duration::from_secs(5))?;
        if !matches!(active.code, Some(0 | 3 | 4)) {
            return Err(crate::local(
                "Güncelleme hizmetinin durumu okunamadı.",
                "Could not read update service status.",
            )
            .into());
        }
        Ok(LinuxHealth {
            audit_pending: !out.stdout.trim().is_empty(),
            reboot_required: std::path::Path::new("/run/reboot-required").exists(),
            session_active: matches!(
                active.stdout.trim(),
                "active" | "activating" | "reloading" | "deactivating"
            ),
        })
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
pub async fn application_list_updates(
    updates: Vec<AptPackage>,
) -> Result<Vec<LinuxApplicationUpdate>, String> {
    tauri::async_runtime::spawn_blocking(move || enrich_apt_updates(&updates))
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
pub async fn snap_refresh(app: AppHandle, pkgs: Vec<String>) -> Result<UpgradeOutcome, String> {
    tauri::async_runtime::spawn_blocking(move || {
        check_scope("snap", &pkgs, &exclusions()?)?;
        polkit::run_helper(&app, "session-snap", &pkgs)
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
    fn skips_are_source_specific_and_never_expand_to_all() {
        let skipped = ["apt:firefox".to_string()].into_iter().collect();
        assert!(check_scope("apt", &[], &skipped).is_err());
        assert!(check_scope("apt", &["firefox".into()], &skipped).is_err());
        assert!(check_scope("apt", &["curl".into()], &skipped).is_ok());
        assert!(check_scope("snap", &["firefox".into()], &skipped).is_ok());
        assert!(check_scope("snap", &[], &skipped).is_ok());
    }

    #[test]
    fn security_count_parses_total_and_security() {
        let parsed = parse_security_count("12;3\n").unwrap();
        assert_eq!((parsed.total, parsed.security), (12, 3));
        assert!(parse_security_count("").is_err());
        assert!(parse_security_count("bir hata oluştu").is_err());
    }
}
