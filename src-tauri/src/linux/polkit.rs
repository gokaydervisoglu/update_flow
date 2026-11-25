//! pkexec + polkit ile root yetkisi gerektiren işlemleri çalıştırır.
//!
//! Sistem paketlerini (apt, snap) güncellemek root gerektirir. Bunun için
//! `/usr/share/updateflow/updateflow-helper` script'i `pkexec` ile çalıştırılır.
//! pkexec, GNOME/KDE'nin native polkit şifre diyaloğunu açar.
//!
//! npm global paketleri de global önek root'a aitse (apt ile kurulu npm, önek
//! /usr) bu yoldan güncellenir — kullanıcı modunda `npm install -g` EACCES ile
//! başarısız olur.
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
        return Err(format!(
            "UPDATEFLOW_HELPER ile verilen helper betiği bulunamadı: {path}"
        ));
    }
    if installed {
        return Ok(HELPER_PATH.to_string());
    }
    Err(
        "Bu kurulum yetkili güncelleme yapamaz: updateflow-helper kurulu değil. \
         Sistem paketlerini güncellemek için UpdateFlow'u .deb paketiyle kurun."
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

/// npm paket belirtiminin (ör. `pkg@latest`, `@scope/pkg@latest`) güvenli
/// olduğunu doğrular. Belirtimler argv olarak geçirilir; bu doğrulama ek bir
/// savunma katmanıdır (`@` kapsam ve `/` ayırıcı karakterlerine izin verir).
fn is_valid_npm_spec(spec: &str) -> bool {
    !spec.is_empty()
        && spec.chars().all(|c| {
            c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | '+' | '@' | '/')
        })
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
            "Şifre diyaloğu kapatıldı; güncelleme başlatılmadı.".to_string(),
        ),
        Some(PKEXEC_NOT_AUTHORIZED) => (
            UpgradeStatus::Cancelled,
            "Yetki verilmedi ya da kimlik doğrulama yapılamadı; güncelleme başlatılmadı."
                .to_string(),
        ),
        code => (
            UpgradeStatus::Failed,
            format!(
                "Güncelleme hata ile sonlandı (çıkış kodu {}).",
                code.map(|c| c.to_string()).unwrap_or_else(|| "bilinmiyor".to_string())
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
/// - `action`: helper alt komutu (`"apt-upgrade"` veya `"snap-refresh"`)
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
        if !is_valid_pkg(p) {
            return Err(format!("Geçersiz paket adı reddedildi: {p}"));
        }
    }

    let path = helper_path()?;

    // pkexec <helper> <action> [paket…]
    // pkexec'in kendisi yardımcı programı çalıştırır; helper çıktısı pkexec'in
    // stdout'undan akar.
    let mut pkexec_args: Vec<&str> = vec![path.as_str(), action];
    pkexec_args.extend(pkgs.iter().map(String::as_str));

    let outcome = stream::run_and_stream(app, "pkexec", &pkexec_args)?;
    Ok(outcome_from_exit(outcome))
}

/// npm global paketlerini helper üzerinden root olarak günceller
/// (`npm-upgrade` alt komutu, `npm install -g pkg@latest` çalıştırır).
///
/// Global önek root sahiplikli sistemlerde (apt npm, önek /usr) kullanılır;
/// tüm belirtimler TEK pkexec çağrısında gider → tek şifre diyaloğu.
pub fn run_npm_helper(app: &AppHandle, specs: &[String]) -> Result<bool, String> {
    if specs.is_empty() {
        return Err("npm güncellemesi için en az bir paket gerekli.".to_string());
    }
    for s in specs {
        if !is_valid_npm_spec(s) {
            return Err(format!("Geçersiz npm paket belirtimi reddedildi: {s}"));
        }
    }

    let path = helper_path()?;

    let mut args: Vec<String> = vec!["npm-upgrade".to_string()];
    args.extend(specs.iter().cloned());
    let arg_refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();

    let mut pkexec_args: Vec<&str> = vec![path.as_str()];
    pkexec_args.extend(arg_refs.iter());

    Ok(stream::run_and_stream(app, "pkexec", &pkexec_args)?.success)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn npm_spec_normal_paketler_gecerli() {
        assert!(is_valid_npm_spec("npm@latest"));
        assert!(is_valid_npm_spec("corepack@latest"));
        assert!(is_valid_npm_spec("typescript@latest"));
    }

    #[test]
    fn npm_spec_scope_lu_paketler_gecerli() {
        assert!(is_valid_npm_spec("@anthropic-ai/claude-code@latest"));
        assert!(is_valid_npm_spec("@scope/alt.paket_1@latest"));
    }

    #[test]
    fn npm_spec_injeksiyon_reddedilir() {
        assert!(!is_valid_npm_spec(""));
        assert!(!is_valid_npm_spec("pkg;rm -rf /"));
        assert!(!is_valid_npm_spec("pkg$(id)"));
        assert!(!is_valid_npm_spec("pkg|x"));
        assert!(!is_valid_npm_spec("a b"));
        assert!(!is_valid_npm_spec("`pkg`"));
        assert!(!is_valid_npm_spec("pkg\n@latest"));
    }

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
        assert_eq!(serde_json::to_string(&ok).unwrap(), r#"{"status":"success"}"#);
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

    /// Gerçek helper betiğini sahte `apt-get` ile çalıştırır: paket adları `--`
    /// ayırıcısından sonra iletilir, `-` ile başlayan ad hiç iletilmez.
    #[cfg(target_os = "linux")]
    #[test]
    fn helper_passes_packages_after_separator() {
        use std::os::unix::fs::PermissionsExt;

        let dir = std::env::temp_dir().join(format!("updateflow-helper-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let log = dir.join("apt-get-args.log");

        // Sahte apt-get: aldığı argümanları dosyaya yazar.
        let fake = format!("#!/bin/sh\nprintf '%s\\n' \"$@\" >> {}\n", log.display());
        let fake_path = dir.join("apt-get");
        std::fs::write(&fake_path, fake).unwrap();
        std::fs::set_permissions(&fake_path, std::fs::Permissions::from_mode(0o755)).unwrap();

        let helper =
            std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("resources/updateflow-helper");
        let path_env = format!(
            "{}:{}",
            dir.display(),
            std::env::var("PATH").unwrap_or_default()
        );
        let run = |pkg: &str| {
            std::process::Command::new("bash")
                .arg(&helper)
                .args(["apt-upgrade", pkg])
                .env("PATH", &path_env)
                .output()
                .unwrap()
        };

        let ok = run("linux-firmware-amd-graphics");
        assert!(
            ok.status.success(),
            "helper başarılı olmalı: {}",
            String::from_utf8_lossy(&ok.stderr)
        );
        let args = std::fs::read_to_string(&log).unwrap();
        assert!(
            args.contains("--\nlinux-firmware-amd-graphics"),
            "argümanlar: {args}"
        );

        let _ = std::fs::remove_file(&log);
        let rejected = run("--purge");
        assert_eq!(rejected.status.code(), Some(2));
        assert!(!log.exists(), "reddedilen paket apt-get'e iletilmemeli");

        let _ = std::fs::remove_dir_all(&dir);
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
        let err = resolve_helper_path(Some("/olmayan-dizin/updateflow-helper"), true)
            .unwrap_err();
        assert!(err.contains("bulunamadı"), "{err}");
        // Boş kılma yok sayılır: kurulu helper kullanılır.
        assert_eq!(resolve_helper_path(Some(""), true).unwrap(), HELPER_PATH);
        // Varolan kılma yolu kurulu helpere yeğlenir.
        let existing = std::env::temp_dir().join(format!(
            "updateflow-helper-path-{}.sh",
            std::process::id()
        ));
        std::fs::write(&existing, "#!/bin/bash\n").unwrap();
        let got = resolve_helper_path(existing.to_str(), true);
        let _ = std::fs::remove_file(&existing);
        assert_eq!(got.unwrap(), existing.to_str().unwrap());
    }
}
