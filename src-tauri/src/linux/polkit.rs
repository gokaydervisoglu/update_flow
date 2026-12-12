//! pkexec + polkit ile root yetkisi gerektiren işlemleri çalıştırır.
//!
//! Sistem paketlerini (apt, snap) güncellemek root gerektirir. Bunun için
//! `/usr/share/updateflow/updateflow-helper` script'i `pkexec` ile çalıştırılır.
//! pkexec, GNOME/KDE'nin native polkit şifre diyaloğunu açar.
//!
//! Tek bir helper script + tek pkexec çağrısı = tek şifre diyaloğu. "Tümünü
//! güncelle" birden fazla paket için bile sadece bir kez şifre sorulur.

use serde::Serialize;
use tauri::AppHandle;

use super::stream::{self, StreamOutcome};

/// Helper script'in kurulu olduğu yol. .deb paketiyle buraya kurulur.
const HELPER_PATH: &str = "/usr/share/updateflow/updateflow-helper";

/// Helper script'in yolunu döner. Kurulu değilse (.deb ile kurulmamışsa,
/// ör. AppImage) yetkili güncelleme yapılamaz; dönen hata bunu açıkça söyler.
///
/// Geliştirme modunda (cargo run / tauri dev) helper /usr/share altında
/// olmayabilir; `UPDATEFLOW_HELPER` ortam değişkeni kaynak ağaçtaki betiğe
/// yönlendirme yapar. Bu anahtar yalnız debug derlemelerinde okunur ve yalnız
/// varolan bir yolu kabul eder: yanlış yol pkexec'e iletilmez, hata döner.
fn helper_path() -> Result<String, String> {
    #[cfg(debug_assertions)]
    let override_path = std::env::var("UPDATEFLOW_HELPER").ok();
    #[cfg(not(debug_assertions))]
    let override_path: Option<String> = None;
    resolve_helper_path(
        override_path.as_deref(),
        std::path::Path::new(HELPER_PATH).exists(),
    )
}

/// [`helper_path`]'in saf eki: `override_path` boş değilse ve dosya varsa o
/// yol döner; kılma yoksa (ya da boşsa) kurulu helper; o da yoksa hata.
/// Yanlış kılma yolu sessizce kurulu helpere düşmez, hatası açık söylenir.
fn resolve_helper_path(override_path: Option<&str>, installed: bool) -> Result<String, String> {
    if let Some(path) = override_path.filter(|path| !path.is_empty()) {
        if std::path::Path::new(path).exists() {
            return Ok(path.to_string());
        }
        return Err(local_format!(
            "UPDATEFLOW_HELPER ile verilen helper betiği bulunamadı: {path}",
            "Helper script specified by UPDATEFLOW_HELPER not found: {path}"
        ));
    }
    if installed {
        return Ok(HELPER_PATH.to_string());
    }
    Err(
        crate::local("Bu kurulum yetkili güncelleme yapamaz: updateflow-helper kurulu değil. \
         Sistem paketlerini güncellemek için UpdateFlow'u .deb paketiyle kurun.", "The privileged update helper is missing. Install UpdateFlow from the .deb package to update system packages.")
            .to_string(),
    )
}

/// Bir paket adının güvenli olduğunu doğrular. Komut satırı argümanı
/// enjeksiyonunu önler: ad boş olamaz, `-` ile başlayamaz (yoksa apt/snap
/// onu seçenek sanır) ve yalnız harf, rakam, nokta, alt çizgi, tire, artı
/// içerebilir.
fn is_valid_pkg(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('-')
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | '+'))
}

/// Yetkili güncelleme komutunun sonucu (arayüze dönen yapı).
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpgradeOutcome {
    pub status: UpgradeStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

/// `success` (bitti), `failed` (hata ile bitti), `cancelled` (başlatılmadı).
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum UpgradeStatus {
    Success,
    Failed,
    Cancelled,
}

// pkexec çıkış kodları (man pkexec): 126 = kimlik doğrulama diyaloğu
// kapatıldı, 127 = yetki verilmedi ya da kimlik doğrulama yapılamadı.
// Not: pkexec, çalıştırdığı programın çıkış kodunu olduğu gibi döndürür.
// Bu eşleme, helper betiğinin 126 ya da 127 ile hiç çıkmadığı varsayımına
// dayanır; betiğe böyle bir çıkış kodu eklenirse burası da değişmelidir.
const PKEXEC_DISMISSED: i32 = 126;
const PKEXEC_NOT_AUTHORIZED: i32 = 127;

/// pkexec sürecinin sonucunu kullanıcıya gösterilecek sonuca çevirir.
pub fn outcome_from_exit(outcome: StreamOutcome) -> UpgradeOutcome {
    if outcome.success {
        return UpgradeOutcome {
            status: UpgradeStatus::Success,
            message: None,
        };
    }
    let (status, message) = match outcome.code {
        Some(PKEXEC_DISMISSED) => (
            UpgradeStatus::Cancelled,
            crate::local(
                "Şifre diyaloğu kapatıldı; güncelleme başlatılmadı.",
                "Authentication dialog closed. Update not started.",
            )
            .to_string(),
        ),
        Some(PKEXEC_NOT_AUTHORIZED) => (
            UpgradeStatus::Cancelled,
            crate::local(
                "Yetki verilmedi ya da kimlik doğrulama yapılamadı; güncelleme başlatılmadı.",
                "Permission denied or authentication failed. Update not started.",
            )
            .to_string(),
        ),
        Some(84) => (
            UpgradeStatus::Failed,
            crate::local(
                "Paket veritabanını denetleyin. Otomatik onarım yapılmadı.",
                "Check the package database. No automatic repair was attempted.",
            )
            .to_string(),
        ),
        Some(83) => (
            UpgradeStatus::Failed,
            crate::local(
                "Bağımsız sistem hizmeti başlatılamadı. systemd durumunu kontrol edin.",
                "Could not start the independent system service. Check systemd.",
            )
            .to_string(),
        ),
        code => (
            UpgradeStatus::Failed,
            local_format!(
                "Güncelleme hata ile sonlandı (çıkış kodu {}).",
                "Update failed (exit code {}).",
                code.map(|c| c.to_string())
                    .unwrap_or_else(|| "bilinmiyor".to_string())
            ),
        ),
    };
    UpgradeOutcome {
        status,
        message: Some(message),
    }
}

/// Helper script'i pkexec ile root olarak çalıştırır ve çıktıyı arayüze akıtır.
///
/// - `action`: helper alt komutu (`"apt-upgrade"` veya `"session-snap"`)
/// - `pkgs`: güncellenecek paket adları; boşsa "tümü" anlamına gelir
///
/// Paket adları doğrulanır; güvenli olmayan bir ad varsa işlem reddedilir.
///
/// `Ok` dönmesi başarı anlamına gelmez: sonucu `status` alanı söyler
/// (`Success`, `Failed` ya da `Cancelled`). `Err` yalnız güncellemenin hiç
/// başlatılamadığı durumlardır (geçersiz paket adı, helper kurulu değil,
/// pkexec başlatılamadı).
pub fn run_helper(
    app: &AppHandle,
    action: &str,
    pkgs: &[String],
) -> Result<UpgradeOutcome, String> {
    // Paket adlarını doğrula — komut satırı enjeksiyonuna karşı.
    for p in pkgs {
        let name = if action == "session-selected" {
            p.strip_prefix("apt.")
                .or_else(|| p.strip_prefix("snap."))
                .unwrap_or("")
        } else {
            p.as_str()
        };
        if !is_valid_pkg(name) {
            return Err(local_format!(
                "Geçersiz paket adı reddedildi: {p}",
                "Rejected invalid package name: {p}"
            ));
        }
    }

    if !matches!(
        action,
        "session-apt" | "session-snap" | "session-all" | "session-selected"
    ) || (action == "session-all" && !pkgs.is_empty())
    {
        return Err(
            crate::local("Geçersiz güncelleme işlemi.", "Invalid update operation.").into(),
        );
    }
    let path = helper_path()?;

    // pkexec <helper> <action> [paket…]
    // pkexec'in kendisi yardımcı programı çalıştırır; helper çıktısı pkexec'in
    // stdout'undan akar.
    let mut pkexec_args: Vec<&str> = vec![path.as_str(), action];
    pkexec_args.extend(pkgs.iter().map(String::as_str));

    let outcome = stream::run_and_stream(app, "/usr/bin/pkexec", &pkexec_args)?;
    Ok(outcome_from_exit(outcome))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn apt_paket_adi_at_isareti_kabul_etmez() {
        // apt/snap adları için @ ve / güvenli sayılmaz (savunma derinliği).
        assert!(!is_valid_pkg("@scope/pkg"));
        assert!(!is_valid_pkg("a/b"));
        assert!(is_valid_pkg("libgtk-3-0t64"));
    }

    use super::super::stream::StreamOutcome;

    #[test]
    fn exit_zero_is_success() {
        let o = outcome_from_exit(StreamOutcome {
            success: true,
            code: Some(0),
        });
        assert_eq!(o.status, UpgradeStatus::Success);
        assert!(o.message.is_none());
    }

    #[test]
    fn dismissed_auth_is_cancelled() {
        // man pkexec: 126 = kullanıcı kimlik doğrulama diyaloğunu kapattı.
        let o = outcome_from_exit(StreamOutcome {
            success: false,
            code: Some(126),
        });
        assert_eq!(o.status, UpgradeStatus::Cancelled);
        assert!(o.message.unwrap().contains("kapatıldı"));
    }

    #[test]
    fn not_authorized_is_cancelled() {
        // man pkexec: 127 = yetki verilmedi ya da kimlik doğrulama yapılamadı.
        let o = outcome_from_exit(StreamOutcome {
            success: false,
            code: Some(127),
        });
        assert_eq!(o.status, UpgradeStatus::Cancelled);
    }

    #[test]
    fn other_exit_codes_are_failed() {
        let o = outcome_from_exit(StreamOutcome {
            success: false,
            code: Some(100),
        });
        assert_eq!(o.status, UpgradeStatus::Failed);
        assert!(o.message.unwrap().contains("100"));
        let killed = outcome_from_exit(StreamOutcome {
            success: false,
            code: None,
        });
        assert_eq!(killed.status, UpgradeStatus::Failed);
    }

    #[test]
    fn outcome_serializes_in_camel_case() {
        let cancelled = UpgradeOutcome {
            status: UpgradeStatus::Cancelled,
            message: Some("x".into()),
        };
        assert_eq!(
            serde_json::to_string(&cancelled).unwrap(),
            r#"{"status":"cancelled","message":"x"}"#
        );
        let ok = UpgradeOutcome {
            status: UpgradeStatus::Success,
            message: None,
        };
        assert_eq!(
            serde_json::to_string(&ok).unwrap(),
            r#"{"status":"success"}"#
        );
    }

    #[test]
    fn leading_dash_is_rejected() {
        // "-" ile başlayan ad apt/snap tarafından seçenek sanılır.
        assert!(!is_valid_pkg("--purge"));
        assert!(!is_valid_pkg("-rf"));
        assert!(!is_valid_pkg("-"));
        assert!(is_valid_pkg("libgtk-3-0t64"));
        assert!(is_valid_pkg("linux-firmware-amd-graphics"));
    }

    #[test]
    fn privileged_service_is_detached_and_has_fixed_scope() {
        let helper = include_str!("../../resources/updateflow-helper");
        let lines = helper
            .lines()
            .filter(|line| !line.trim_start().starts_with('#'))
            .collect::<Vec<_>>()
            .join("\n");
        assert!(lines.contains("--unit=updateflow-upgrade.service --wait --collect"));
        assert!(lines.contains("StandardOutput=append:"));
        assert!(lines.contains("SendSIGKILL=no"));
        assert!(!lines.contains("--pipe") && !lines.contains("--pty"));
        assert!(lines.contains("/bin/bash /usr/share/updateflow/updateflow-worker"));
        for code in [83, 84] {
            let result = outcome_from_exit(StreamOutcome {
                success: false,
                code: Some(code),
            });
            assert_eq!(result.status, UpgradeStatus::Failed);
        }
    }

    #[test]
    fn isolated_worker_checks_order_and_failure() {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!(
            "uf-worker-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir(&dir).unwrap();
        let log = dir.join("calls");
        for tool in ["apt-get", "dpkg", "snap"] {
            let file = dir.join(tool);
            std::fs::write(
                &file,
                r#"#!/bin/bash
echo "${0##*/} $*" >> "$LOG"
if [[ ${0##*/} == dpkg && $FAIL == audit ]]; then echo pending; fi
if [[ $1 == upgrade && $FAIL == apt ]]; then exit 10; fi
exit 0
"#,
            )
            .unwrap();
            std::fs::set_permissions(file, std::fs::Permissions::from_mode(0o700)).unwrap();
        }
        let run = |args: &[&str], fail: &str| {
            std::fs::write(&log, "").unwrap();
            let status = std::process::Command::new("/bin/bash")
                .env_clear()
                .args([
                    "-c",
                    include_str!("../../resources/updateflow-worker"),
                    "worker",
                ])
                .args(args)
                .env("PATH", &dir)
                .env("LOG", &log)
                .env("FAIL", fail)
                .output()
                .unwrap()
                .status;
            (status.code(), std::fs::read_to_string(&log).unwrap())
        };
        let (status, calls) = run(&["session-selected", "apt.curl", "snap.foo"], "");
        assert_eq!(status, Some(0));
        assert!(calls.contains("--only-upgrade -- curl\n"));
        assert!(calls.ends_with("snap refresh -- foo\n"));
        for bad in ["apt.--purge", "snap.", "curl", "apt.curl"] {
            assert_eq!(
                run(&["session-selected", "apt.curl", bad], ""),
                (Some(2), String::new())
            );
        }
        let (status, calls) = run(&["session-all"], "");
        assert_eq!(status, Some(0));
        assert!(calls.contains("--no-remove") && calls.contains("--with-new-pkgs"));
        assert!(calls.contains("--force-confold") && !calls.contains("autoremove"));
        assert!(calls.ends_with("snap refresh\n"));
        assert!(run(&["session-apt", "linux-firmware"], "")
            .1
            .contains("-- linux-firmware"));
        for bad in ["--purge", "a;id", "a/b", ""] {
            assert_eq!(run(&["session-apt", bad], ""), (Some(2), String::new()));
        }
        assert_eq!(run(&["session-all", "extra"], "").0, Some(2));
        assert_eq!(run(&["session-all"], "audit").1, "dpkg --audit\n");
        let (status, calls) = run(&["session-all"], "apt");
        assert_eq!(status, Some(10));
        assert!(!calls.contains("snap"));
        assert_eq!(
            run(&["session-snap", "firefox"], "").1,
            "snap refresh -- firefox\n"
        );
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn helper_path_reports_missing_installed_helper() {
        // AppImage durumu: helper kurulu değil, kılma yok.
        let err = resolve_helper_path(None, false).unwrap_err();
        assert!(err.contains("kurulu değil"), "{err}");
        // Kuruluysa bilinen yol döner.
        assert_eq!(resolve_helper_path(None, true).unwrap(), HELPER_PATH);
    }

    #[test]
    fn helper_path_rejects_missing_override() {
        // Yanlış ya da eski UPDATEFLOW_HELPER yolu pkexec'e iletilmez.
        let err = resolve_helper_path(Some("/olmayan-dizin/updateflow-helper"), true).unwrap_err();
        assert!(err.contains("bulunamadı"), "{err}");
        // Boş kılma yok sayılır: kurulu helper kullanılır.
        assert_eq!(resolve_helper_path(Some(""), true).unwrap(), HELPER_PATH);
        // Varolan kılma yolu kurulu helpere yeğlenir.
        let existing =
            std::env::temp_dir().join(format!("updateflow-helper-path-{}.sh", std::process::id()));
        std::fs::write(&existing, "#!/bin/bash\n").unwrap();
        let got = resolve_helper_path(existing.to_str(), true);
        let _ = std::fs::remove_file(&existing);
        assert_eq!(got.unwrap(), existing.to_str().unwrap());
    }
}
