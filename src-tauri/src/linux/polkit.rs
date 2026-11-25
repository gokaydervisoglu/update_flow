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

use tauri::AppHandle;

use super::stream;

/// Helper script'in kurulu olduğu yol. .deb paketiyle buraya kurulur.
const HELPER_PATH: &str = "/usr/share/updateflow/updateflow-helper";

/// Helper script'in yolunu çözer.
///
/// Geliştirme modunda (cargo run / tauri dev) helper /usr/share altında
/// olmayabilir; `UPDATEFLOW_HELPER` ortam değişkeni kaynak ağaçtaki betiğe
/// yönlendirme yapar. pkexec şifre diyaloğu yine açılır.
fn helper_path() -> String {
    std::env::var("UPDATEFLOW_HELPER").unwrap_or_else(|_| HELPER_PATH.to_string())
}

/// Bir paket adının güvenli olduğunu doğrular. Komut enjeksiyonunu önler.
fn is_valid_pkg(name: &str) -> bool {
    !name.is_empty()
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

/// Helper script'i pkexec ile root olarak çalıştırır ve çıktıyı arayüze akıtır.
///
/// - `action`: helper alt komutu (`"apt-upgrade"` veya `"snap-refresh"`)
/// - `pkgs`: güncellenecek paket adları; boşsa "tümü" anlamına gelir
///
/// Paket adları doğrulanır; güvenli olmayan bir ad varsa işlem reddedilir.
pub fn run_helper(app: &AppHandle, action: &str, pkgs: &[String]) -> Result<bool, String> {
    // Paket adlarını doğrula — komut enjeksiyonuna karşı.
    for p in pkgs {
        if !is_valid_pkg(p) {
            return Err(format!("Geçersiz paket adı reddedildi: {p}"));
        }
    }

    let path = helper_path();
    if !std::path::Path::new(&path).exists() {
        return Err(format!(
            "Helper script bulunamadı: {path}. Uygulamanın .deb ile kurulu olduğundan emin olun."
        ));
    }

    // pkexec /usr/share/updateflow/updateflow-helper <action> [pkgs...]
    let mut args: Vec<String> = vec![action.to_string()];
    args.extend(pkgs.iter().cloned());
    let arg_refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();

    // pkexec'in kendisi yardımcı programı çalıştırır; helper çıktısı pkexec'in
    // stdout'undan akar.
    let mut pkexec_args: Vec<&str> = vec![path.as_str()];
    pkexec_args.extend(arg_refs.iter());

    Ok(stream::run_and_stream(app, "pkexec", &pkexec_args)?.success)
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

    let path = helper_path();
    if !std::path::Path::new(&path).exists() {
        return Err(format!(
            "Helper script bulunamadı: {path}. Uygulamanın .deb ile kurulu olduğundan emin olun."
        ));
    }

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
}
