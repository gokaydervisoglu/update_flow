//! pkexec + polkit ile root yetkisi gerektiren işlemleri çalıştırır.
//!
//! Sistem paketlerini (apt, snap) güncellemek root gerektirir. Bunun için
//! `/usr/share/updateflow/updateflow-helper` script'i `pkexec` ile çalıştırılır.
//! pkexec, GNOME/KDE'nin native polkit şifre diyaloğunu açar.
//!
//! Tek bir helper script + tek pkexec çağrısı = tek şifre diyaloğu. "Tümünü
//! güncelle" birden fazla paket için bile sadece bir kez şifre sorulur.

use tauri::AppHandle;

use super::stream;

/// Helper script'in kurulu olduğu yol. .deb paketiyle buraya kurulur.
const HELPER_PATH: &str = "/usr/share/updateflow/updateflow-helper";

/// Bir paket adının güvenli olduğunu doğrular. Komut enjeksiyonunu önler.
fn is_valid_pkg(name: &str) -> bool {
    !name.is_empty()
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | '+'))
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

    if !std::path::Path::new(HELPER_PATH).exists() {
        return Err(format!(
            "Helper script bulunamadı: {HELPER_PATH}. Uygulamanın .deb ile kurulu olduğundan emin olun."
        ));
    }

    // pkexec /usr/share/updateflow/updateflow-helper <action> [pkgs...]
    let mut args: Vec<String> = vec![action.to_string()];
    args.extend(pkgs.iter().cloned());
    let arg_refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();

    // pkexec'in kendisi yardımcı programı çalıştırır; helper çıktısı pkexec'in
    // stdout'undan akar.
    let mut pkexec_args: Vec<&str> = vec![HELPER_PATH];
    pkexec_args.extend(arg_refs.iter());

    stream::run_and_stream(app, "pkexec", &pkexec_args)
}
