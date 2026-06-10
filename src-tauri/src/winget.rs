use serde::Serialize;

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct WingetPackage {
    pub name: String,
    pub id: String,
    pub version: String,
    pub available: String,
    pub source: String,
}

/// `winget upgrade` tablo çıktısını ayrıştırır.
///
/// winget çıktısı yerelleştirilmiş olduğundan (İngilizce "Name Id Version…",
/// Türkçe "Ad Kimlik Sürüm…") sütun adlarına güvenmek yerine yapıya güveniriz:
/// tablo başlığı her zaman `-----` ayraç satırının hemen üstündedir ve sütun
/// başlangıçları başlıktaki kelime konumlarından bulunur. Satırlar bu karakter
/// konumlarına göre dilimlenir.
pub fn parse_upgrade_table(output: &str) -> Vec<WingetPackage> {
    let lines: Vec<Vec<char>> = output
        .lines()
        .map(|l| {
            // \r ile üst üste yazılmış ilerleme çıktısında son parçayı al
            let last = l.rsplit('\r').next().unwrap_or(l);
            last.chars().filter(|c| !c.is_control()).collect()
        })
        .collect();

    let mut packages: Vec<WingetPackage> = Vec::new();
    let mut i = 0;

    while i < lines.len() {
        if is_separator(&lines[i]) && i > 0 {
            let header = &lines[i - 1];
            let cols = column_starts(header);
            // En az Ad/Kimlik/Sürüm/Kullanılabilir sütunları olmalı
            if cols.len() >= 4 {
                let mut j = i + 1;
                while j < lines.len() {
                    let row = &lines[j];
                    if row.iter().all(|c| c.is_whitespace()) || row.len() <= cols[1] {
                        break;
                    }
                    if let Some(pkg) = parse_row(row, &cols) {
                        if !packages.iter().any(|p| p.id == pkg.id) {
                            packages.push(pkg);
                        }
                    }
                    j += 1;
                }
                i = j;
                continue;
            }
        }
        i += 1;
    }

    packages
}

fn is_separator(line: &[char]) -> bool {
    let dashes = line.iter().filter(|c| **c == '-').count();
    dashes >= 10 && line.iter().all(|c| *c == '-' || c.is_whitespace())
}

/// Başlık satırındaki her kelimenin başlangıç indeksi = sütun başlangıcı.
/// winget sütun adları tüm dillerde tek kelimedir.
fn column_starts(header: &[char]) -> Vec<usize> {
    let mut starts = Vec::new();
    let mut in_word = false;
    for (idx, c) in header.iter().enumerate() {
        if !c.is_whitespace() && !in_word {
            starts.push(idx);
            in_word = true;
        } else if c.is_whitespace() {
            in_word = false;
        }
    }
    starts
}

fn slice(row: &[char], from: usize, to: Option<usize>) -> String {
    let end = to.unwrap_or(row.len()).min(row.len());
    if from >= end {
        return String::new();
    }
    row[from..end].iter().collect::<String>().trim().to_string()
}

fn parse_row(row: &[char], cols: &[usize]) -> Option<WingetPackage> {
    let get = |n: usize| -> String {
        match (cols.get(n), cols.get(n + 1)) {
            (Some(&from), next) => slice(row, from, next.copied()),
            _ => String::new(),
        }
    };

    let name = get(0);
    let id = get(1);
    let version = get(2);
    let available = get(3);
    let source = get(4);

    // Kimliği veya yeni sürümü olmayan satırlar tablo verisi değildir
    if id.is_empty() || available.is_empty() || id.contains(' ') {
        return None;
    }

    Some(WingetPackage {
        name,
        id,
        version,
        available,
        source,
    })
}

/// winget ilerleme satırından yüzdeyi çıkarır ("  ██████  47%", "12.5 %" vb.).
pub fn extract_percent(line: &str) -> Option<u8> {
    let idx = line.rfind('%')?;
    let num: String = line[..idx]
        .chars()
        .rev()
        .skip_while(|c| c.is_whitespace())
        .take_while(|c| c.is_ascii_digit() || *c == '.')
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();
    let value: f32 = num.parse().ok()?;
    if !(0.0..=100.0).contains(&value) {
        return None;
    }
    Some(value.round() as u8)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE_EN: &str = "\
Name                       Id                          Version      Available    Source
---------------------------------------------------------------------------------------
Mozilla Firefox            Mozilla.Firefox             126.0        127.0.2      winget
NVIDIA App                 Nvidia.App                  10.0.2.276   10.0.3.176   winget
Visual Studio Code         Microsoft.VisualStudioCode  1.90.0       1.90.2       winget
3 upgrades available.";

    const SAMPLE_TR: &str = "\
   -\rAd                  Kimlik             Sürüm     Kullanılabilir Kaynak
-----------------------------------------------------------------------------
Mozilla Firefox     Mozilla.Firefox    126.0     127.0.2        winget
Discord             Discord.Discord    1.0.9151  1.0.9155       winget
2 yükseltme kullanılabilir.";

    #[test]
    fn parses_english_table() {
        let pkgs = parse_upgrade_table(SAMPLE_EN);
        assert_eq!(pkgs.len(), 3);
        assert_eq!(pkgs[0].id, "Mozilla.Firefox");
        assert_eq!(pkgs[1].name, "NVIDIA App");
        assert_eq!(pkgs[1].available, "10.0.3.176");
        assert_eq!(pkgs[2].source, "winget");
    }

    #[test]
    fn parses_turkish_table_with_progress_garbage() {
        let pkgs = parse_upgrade_table(SAMPLE_TR);
        assert_eq!(pkgs.len(), 2);
        assert_eq!(pkgs[0].id, "Mozilla.Firefox");
        assert_eq!(pkgs[1].id, "Discord.Discord");
        assert_eq!(pkgs[1].version, "1.0.9151");
    }

    #[test]
    fn empty_output_yields_no_packages() {
        assert!(parse_upgrade_table("No installed package found.").is_empty());
        assert!(parse_upgrade_table("").is_empty());
    }

    #[test]
    fn extracts_percent_from_progress_lines() {
        assert_eq!(extract_percent("  ██████████░░░░  47%"), Some(47));
        assert_eq!(extract_percent("12.5 %"), Some(13));
        assert_eq!(extract_percent("100%"), Some(100));
        assert_eq!(extract_percent("1.2 MB / 24.0 MB"), None);
        assert_eq!(extract_percent("İndiriliyor https://example.com"), None);
        assert_eq!(extract_percent("%"), None);
    }
}
