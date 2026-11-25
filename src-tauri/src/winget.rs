use serde::Serialize;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WingetPackage {
    pub name: String,
    pub id: String,
    pub version: String,
    pub available: String,
    pub source: String,
    /// "lucide:<name>" publisher bazlı fallback icon (frontend ikon eşler).
    pub icon_path: String,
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
            strip_ansi(last)
                .chars()
                .filter(|c| !c.is_control())
                .collect()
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
        icon_path: String::new(),
    })
}

/// ANSI/VT kaçış dizilerini (renk kodları, satır temizleme vb.) kaldırır.
/// winget, çıktı yönlendirilmiş olsa da VT dizileri yazabilir; kontrol
/// karakteri filtresi tek başına ESC'yi silip "[32m" gibi artıklar bırakır.
pub fn strip_ansi(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars().peekable();
    while let Some(c) = chars.next() {
        if c != '\u{1b}' {
            out.push(c);
            continue;
        }
        match chars.peek() {
            // CSI dizisi: ESC [ parametreler... tek harf sonlandırıcı
            Some('[') => {
                chars.next();
                for n in chars.by_ref() {
                    if n.is_ascii_alphabetic() {
                        break;
                    }
                }
            }
            // OSC dizisi: ESC ] ... BEL
            Some(']') => {
                chars.next();
                for n in chars.by_ref() {
                    if n == '\u{07}' {
                        break;
                    }
                }
            }
            // Tek karakterlik kaçışlar (ESC 7, ESC 8 vb.)
            _ => {
                chars.next();
            }
        }
    }
    out
}

/// Ham winget çıktı parçasını günlükte gösterilecek hale getirir; gösterme
/// değeri olmayan satırlarda (spinner karesi, yüzdesiz ilerleme çubuğu,
/// süsleme karakterleri) `None` döner.
pub fn clean_log_line(raw: &str) -> Option<String> {
    let no_ansi = strip_ansi(raw);
    let clean: String = no_ansi
        .chars()
        .filter(|c| !('\u{2800}'..='\u{28FF}').contains(c) && !c.is_control())
        .collect();
    let trimmed = clean.trim();
    if trimmed.is_empty() {
        return None;
    }
    // ASCII spinner kareleri ("-", "\", "|", "/") ve benzeri süs satırları
    if trimmed.chars().count() <= 2
        && trimmed
            .chars()
            .all(|c| matches!(c, '-' | '\\' | '|' | '/' | '.' | '∙' | '•' | '∅'))
    {
        return None;
    }
    // Yüzde/sayı içermeyen salt ilerleme çubuğu satırları ("█████▒▒░░")
    if trimmed
        .chars()
        .all(|c| matches!(c, '█' | '▓' | '▒' | '░' | ' '))
    {
        return None;
    }
    Some(trimmed.to_string())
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

/// `winget pin list` çıktısını ayrıştırır ve pin'lenmiş paket ID'lerini döndürür.
///
/// Çıktı biçimi:
/// ```text
/// Id                        Version
/// ------------------------------------
/// Microsoft.Edge            120.0.2210.91
/// Git.Git                   2.43.0
/// ```
///
/// Yerelleştirilmiş olduğundan ("Id" / "Kimlik") başlık adına değil yapıya
/// güveniriz: `-----` ayraç satırının üstündeki başlıktan sütun başlangıçları
/// bulunur. Pin listesinde ilk sütun ID'dir (upgrade tablosundaki gibi Ad değil).
/// Askıdaki paket yoksa winget bilgi mesajı basar; bu durumda boş vektör döner.
pub fn parse_pin_list(output: &str) -> Vec<String> {
    let lines: Vec<Vec<char>> = output
        .lines()
        .map(|l| {
            let last = l.rsplit('\r').next().unwrap_or(l);
            last.chars().filter(|c| !c.is_control()).collect()
        })
        .collect();

    let mut ids: Vec<String> = Vec::new();
    let mut i = 0;

    while i < lines.len() {
        // Başlık + ----- ayraç yapısını ara.
        if is_separator(&lines[i]) && i > 0 {
            let header = &lines[i - 1];
            let cols = column_starts(header);
            if !cols.is_empty() {
                let id_col = cols[0];
                let id_end = cols.get(1).copied();
                let mut j = i + 1;
                while j < lines.len() {
                    let row = &lines[j];
                    if row.iter().all(|c| c.is_whitespace()) || row.len() <= id_col {
                        break;
                    }
                    let id = slice(row, id_col, id_end);
                    // Geçerli winget ID'si: boş değil, boşluk içermiyor
                    // (Publisher.App biçimi) ve nokta içeriyor. Özet/bilgi
                    // satırlarını ("2 pinned packages.") ele.
                    if !id.is_empty() && !id.contains(' ') && id.contains('.') {
                        ids.push(id);
                    }
                    j += 1;
                }
                i = j;
                continue;
            }
        }
        i += 1;
    }

    ids
}

/// winget paket kimliğinin komut satırı argümanı olarak güvenli olduğunu doğrular.
///
/// Kimlik boş olamaz, `-` ile başlayamaz (yoksa winget onu seçenek sanır),
/// boşluk ya da kontrol karakteri içeremez ve en fazla 200 karakterdir.
pub fn is_valid_winget_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 200
        && !id.starts_with('-')
        && !id.chars().any(|c| c.is_whitespace() || c.is_control())
}

/// Liste taramasının başarısız sayılıp sayılmayacağı.
///
/// winget "güncelleme yok" durumunda sürümüne göre sıfır olmayan çıkış kodu
/// verebilir. Bu yüzden tarama yalnız stderr'e hata yazılmış ve hiç paket
/// çözümlenememişse başarısız sayılır; kısmi sonuç varsa elde olan kullanılır.
pub fn is_failed_scan(success: bool, stderr: &str, parsed_count: usize) -> bool {
    !success && parsed_count == 0 && !stderr.trim().is_empty()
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
    fn strips_ansi_sequences() {
        assert_eq!(strip_ansi("\u{1b}[32mFound\u{1b}[0m Firefox"), "Found Firefox");
        assert_eq!(strip_ansi("\u{1b}[KMozilla Firefox"), "Mozilla Firefox");
        assert_eq!(strip_ansi("temiz satır"), "temiz satır");
        assert_eq!(strip_ansi("\u{1b}]0;başlık\u{07}kalan"), "kalan");
    }

    #[test]
    fn cleans_log_lines() {
        // Anlamlı satırlar korunur (ANSI artıkları temizlenmiş halde)
        assert_eq!(
            clean_log_line("\u{1b}[KBulundu Mozilla Firefox [Mozilla.Firefox]"),
            Some("Bulundu Mozilla Firefox [Mozilla.Firefox]".to_string())
        );
        assert_eq!(
            clean_log_line("  ██████▒▒▒▒  47%"),
            Some("██████▒▒▒▒  47%".to_string())
        );
        assert_eq!(
            clean_log_line("  10.0 MB / 33.1 MB"),
            Some("10.0 MB / 33.1 MB".to_string())
        );
        // Gürültü elenir: spinner kareleri, yüzdesiz çubuklar, boş satırlar
        assert_eq!(clean_log_line(" - "), None);
        assert_eq!(clean_log_line("\\"), None);
        assert_eq!(clean_log_line("|"), None);
        assert_eq!(clean_log_line("█████▒▒▒░░░"), None);
        assert_eq!(clean_log_line("   "), None);
        assert_eq!(clean_log_line("\u{1b}[0m"), None);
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

    // ── parse_pin_list testleri ────────────────────────────────────────────

    const PIN_SAMPLE_EN: &str = "\
Id                        Version
----------------------------------------------------
Microsoft.Edge            120.0.2210.91
Git.Git                   2.43.0
Mozilla.Firefox           127.0.2";

    const PIN_SAMPLE_TR: &str = "\
Kimlik                    Sürüm
----------------------------------------------------
Microsoft.Edge            120.0.2210.91
Discord.Discord           1.0.9155";

    const PIN_NONE: &str = "No pinned package was found.";

    #[test]
    fn parses_pin_list_english() {
        let ids = parse_pin_list(PIN_SAMPLE_EN);
        assert_eq!(ids, vec!["Microsoft.Edge", "Git.Git", "Mozilla.Firefox"]);
    }

    #[test]
    fn parses_pin_list_turkish() {
        let ids = parse_pin_list(PIN_SAMPLE_TR);
        assert_eq!(ids, vec!["Microsoft.Edge", "Discord.Discord"]);
    }

    #[test]
    fn pin_list_empty_when_no_pins() {
        assert!(parse_pin_list(PIN_NONE).is_empty());
        assert!(parse_pin_list("").is_empty());
    }

    #[test]
    fn pin_list_ignores_summary_lines() {
        // Özet satırları ("2 pinned packages.") eleme içinde kalmalı.
        let sample = "\
Id                        Version
----------------------------------------------------
Microsoft.Edge            120.0.2210.91
2 pinned packages.";
        let ids = parse_pin_list(sample);
        assert_eq!(ids, vec!["Microsoft.Edge"]);
    }

    #[test]
    fn winget_id_accepts_normal_ids() {
        assert!(is_valid_winget_id("Microsoft.Edge"));
        assert!(is_valid_winget_id("Git.Git"));
        assert!(is_valid_winget_id("Nvidia.App"));
        assert!(is_valid_winget_id("X"));
    }

    #[test]
    fn winget_id_rejects_option_like_or_malformed_ids() {
        assert!(!is_valid_winget_id(""));
        assert!(!is_valid_winget_id("-uninstall-previous"));
        assert!(!is_valid_winget_id("--id"));
        assert!(!is_valid_winget_id("a b"));
        assert!(!is_valid_winget_id("satir\nsonu"));
        assert!(!is_valid_winget_id(&"x".repeat(201)));
    }

    #[test]
    fn scan_is_not_failed_when_process_succeeded() {
        assert!(!is_failed_scan(true, "uyarı", 0));
    }

    #[test]
    fn scan_is_not_failed_without_stderr_even_on_nonzero_exit() {
        // "Güncelleme yok" durumu: çıkış kodu sıfır olmayabilir, stderr boş.
        assert!(!is_failed_scan(false, "  \n", 0));
    }

    #[test]
    fn scan_is_failed_on_nonzero_exit_with_stderr_and_no_packages() {
        assert!(is_failed_scan(false, "winget: kaynak açılamadı", 0));
    }

    #[test]
    fn partial_results_are_kept() {
        assert!(!is_failed_scan(false, "bir kaynak açılamadı", 3));
    }
}
