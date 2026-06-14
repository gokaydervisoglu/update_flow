//! `snap refresh --list --unicode=never` çıktısını ayrıştırır.
//!
//! Örnek çıktı:
//! ```text
//! Name              Version  Rev  Publisher    Notes
//! chromium          124.0    2610  Canonical✓  -
//! code              324ab2c  130  vscode✓     classic
//! ```
//! İlk sütun paket adı; "Version" yeni sürümdür. `--unicode=never` kontrol
//! karakterlerini kaldırır (✓ dahil) — bu yüzden publisher sütununu da
//! güvenle bölebiliriz.

use serde::Serialize;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SnapPackage {
    pub name: String,
    pub publisher: String,
    pub current: String,
    pub available: String,
}

/// `snap refresh --list` çıktısını `SnapPackage` listesine çevirir.
///
/// Not: `snap refresh --list` yalnızca *yeni* sürümü gösterir; mevcut sürümü
/// içermez. Bu yüzden `current` boş kalır, `available` yeni sürümdür. Mevcut
/// sürüm ayrı bir `snap list` çağrısı gerektirir; ilk sürümde boş bırakılır.
pub fn parse_snap_list(text: &str) -> Vec<SnapPackage> {
    let mut lines = text.lines();
    let header = match lines.next() {
        Some(h) => h,
        None => return Vec::new(),
    };
    let col_name = column_start(header, "Name");

    let mut result = Vec::new();
    for line in lines {
        let line = line.trim_end();
        if line.is_empty() {
            continue;
        }
        if let Some(pkg) = parse_snap_line(line, col_name) {
            result.push(pkg);
        }
    }
    result
}

fn parse_snap_line(line: &str, _col_name: usize) -> Option<SnapPackage> {
    // Sütunlar sabit genişlikli değil; en güvenilir yol whitespace ile bölmek.
    // Çıktı: Name Version Rev Publisher Notes
    let parts: Vec<&str> = line.split_whitespace().collect();
    if parts.len() < 4 {
        return None;
    }
    let name = parts[0].to_string();
    let available = parts[1].to_string();
    // parts[2] = rev (görmezden gelinir)
    // publisher son sütuna kadar birleşebilir (notlar "-" ile biter)
    // En basit: 3. sütundan son -1'e kadar publisher
    let publisher = if parts.len() > 4 {
        parts[3..parts.len() - 1].join(" ")
    } else {
        parts[3].to_string()
    };
    Some(SnapPackage {
        name,
        publisher,
        current: String::new(), // snap refresh --list mevcut sürümü vermez
        available,
    })
}

/// Başlık satırında bir sütun adının başlangıç karakter konumunu bulur.
/// Şu an kullanılmıyor (split_whitespace yaklaşımı yeterli) ama ileride
/// sabit-genişlikli ayrıştırma gerekirse kullanılabilir.
fn column_start(header: &str, name: &str) -> usize {
    header.find(name).unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = "Name              Version  Rev  Publisher     Notes\n\
chromium          124.0    2610  Canonical     -\n\
code              324ab2c  130   vscode        classic\n\
firefox           125.0    3867  Mozilla       disabled\n";

    #[test]
    fn parses_snap_list() {
        let pkgs = parse_snap_list(SAMPLE);
        assert_eq!(pkgs.len(), 3);
        assert_eq!(pkgs[0].name, "chromium");
        assert_eq!(pkgs[0].available, "124.0");
        assert_eq!(pkgs[0].publisher, "Canonical");
        assert_eq!(pkgs[1].name, "code");
        assert_eq!(pkgs[1].available, "324ab2c");
    }

    #[test]
    fn handles_empty() {
        assert!(parse_snap_list("").is_empty());
        assert!(parse_snap_list("Name  Version  Rev  Publisher  Notes\n").is_empty());
    }

    #[test]
    fn skips_short_lines() {
        let pkgs = parse_snap_list("Name  Version\nab\n");
        assert!(pkgs.is_empty());
    }

    #[test]
    fn handles_multiline_publisher() {
        // publisher boşluk içerebilir; bu durumda son sütun notlar
        let sample = "Name  Version  Rev  Publisher  Notes\n\
foo  1.0  12  Some Publisher  -\n";
        let pkgs = parse_snap_list(sample);
        assert_eq!(pkgs.len(), 1);
        assert_eq!(pkgs[0].publisher, "Some Publisher");
    }
}
