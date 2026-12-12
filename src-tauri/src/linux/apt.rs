//! `apt list --upgradable` çıktısını ayrıştırır.
//!
//! Örnek satır:
//! ```text
//! curl/jammy-updates,jammy-security,now 7.81.0-1ubuntu1.20 [upgradable from: 7.81.0-1ubuntu1.15]
//! ```
//! - İlk alan `paket/suite1,suite2,now` → paket adı `/` öncesi, köken (origin)
//!   `/` sonrası. `-security` içeren origin güvenlik güncellemesi sayılır.
//! - İkinci alan `yeni-sürüm`.
//! - `[upgradable from: eski-sürüm]` opsiyonel, eski sürümü verir.

use serde::Serialize;

#[derive(Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AptPackage {
    pub name: String,
    pub current: String,
    pub available: String,
    pub origin: String,
    /// Origin `-security` içeriyorsa true. Güvenlik güncellemesi rozeti için.
    pub security: bool,
}

/// `apt list --upgradable` çıktısını `AptPackage` listesine çevirir.
///
/// Başlık satırı (`Listing...`) ve boş satırlar atlanır.
pub fn parse_apt_list(text: &str) -> Vec<AptPackage> {
    text.lines()
        .filter_map(parse_line)
        .collect()
}

fn parse_line(line: &str) -> Option<AptPackage> {
    let line = line.trim();
    if line.is_empty() || line.starts_with("Listing") {
        return None;
    }

    // paket/suites version [upgradable from: old]
    let mut parts = line.splitn(2, ' ');
    let head = parts.next()?;
    let rest = parts.next()?;

    // paket_adı/suite1,suite2,now
    let (name, origin) = match head.split_once('/') {
        Some((n, o)) => (n.to_string(), o.to_string()),
        None => return None, // beklenmedik biçim
    };

    // version [upgradable from: old]
    let available = rest.split_whitespace().next()?.to_string();
    let current = extract_current(rest).unwrap_or_default();

    let security = origin.split(',').any(|suite| suite.contains("-security"));

    Some(AptPackage {
        name,
        current,
        available,
        origin,
        security,
    })
}

/// `[upgradable from: 7.81.0-1ubuntu1.15]` içinden eski sürümü çıkarır.
fn extract_current(rest: &str) -> Option<String> {
    let marker = "from:";
    let idx = rest.find(marker)?;
    let after = &rest[idx + marker.len()..];
    let v = after
        .trim()
        .trim_start_matches('[')
        .trim_end_matches(']')
        .trim();
    let v = v.split_whitespace().next()?;
    Some(v.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r#"Listing...
Done.
curl/jammy-updates,jammy-security,now 7.81.0-1ubuntu1.20 [upgradable from: 7.81.0-1ubuntu1.15]
libssl3/jammy-security,now 3.0.2-0ubuntu1.10 [upgradable from: 3.0.2-0ubuntu1.9]
vim/jammy-updates,now 2:8.2.3995-1ubuntu2.15 [upgradable from: 2:8.2.3995-1ubuntu2.13]
"#;

    #[test]
    fn parses_multiple_packages() {
        let pkgs = parse_apt_list(SAMPLE);
        assert_eq!(pkgs.len(), 3);
        assert_eq!(pkgs[0].name, "curl");
        assert_eq!(pkgs[0].available, "7.81.0-1ubuntu1.20");
        assert_eq!(pkgs[0].current, "7.81.0-1ubuntu1.15");
        assert!(pkgs[0].security, "curl jammy-security içeriyor");
        assert!(pkgs[1].security, "libssl3 jammy-security içeriyor");
        assert!(!pkgs[2].security, "vim güvenlik değil");
    }

    #[test]
    fn ignores_header_and_done() {
        let pkgs = parse_apt_list("Listing...\nDone.\n");
        assert!(pkgs.is_empty());
    }

    #[test]
    fn handles_empty_input() {
        assert!(parse_apt_list("").is_empty());
    }

    #[test]
    fn handles_line_without_upgradable_from() {
        // nadiren karşılaşılır ama dayanıklı olmalı
        let pkgs = parse_apt_list("foo/jammy,now 1.2.3");
        assert_eq!(pkgs.len(), 1);
        assert_eq!(pkgs[0].current, "");
        assert_eq!(pkgs[0].available, "1.2.3");
    }

    #[test]
    fn security_detection_variants() {
        let pkgs = parse_apt_list("a/jammy-security,now 1\nb/jammy-updates,now 1");
        assert!(pkgs[0].security);
        assert!(!pkgs[1].security);
    }
}
