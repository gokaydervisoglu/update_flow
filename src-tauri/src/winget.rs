use std::collections::HashSet;
use std::path::{Path, PathBuf};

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

pub fn version_pair(text: &str) -> Option<(u32, u32)> {
    let raw = text.trim().strip_prefix('v').unwrap_or(text.trim());
    let raw = raw.split('-').next()?;
    let mut parts = raw.split('.');
    let pair = (parts.next()?.parse().ok()?, parts.next()?.parse().ok()?);
    parts.all(|n| n.parse::<u32>().is_ok()).then_some(pair)
}

pub fn common_args(version: (u32, u32)) -> &'static [&'static str] {
    if version >= (1, 6) {
        &["--accept-source-agreements", "--disable-interactivity"]
    } else {
        &["--accept-source-agreements"]
    }
}

pub fn unpinned(ids: Vec<String>, pins: &[String]) -> Vec<String> {
    let excluded: HashSet<_> = pins.iter().map(|p| p.to_ascii_lowercase()).collect();
    let mut seen = HashSet::new();
    ids.into_iter()
        .filter(|id| {
            let key = id.to_ascii_lowercase();
            !excluded.contains(&key) && seen.insert(key)
        })
        .collect()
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

    // Uzun adlar ve geniş Unicode karakterleri sütunları kaydırabilir.
    // Belirsiz satırları tahmin etmek yerine yalnız bilinen kaynakları sağdan çöz.
    let text: String = row.iter().collect();
    let fields: Vec<_> = text.split_whitespace().collect();
    if cols.len() >= 5 && fields.len() >= 5 && matches!(fields.last(), Some(&"winget" | &"msstore"))
    {
        let n = fields.len();
        let id = fields[n - 4];
        if id.contains('…') || id.ends_with("...") {
            return None;
        }
        if is_valid_winget_id(id)
            && (id.contains('.') || fields[n - 1] == "msstore")
            && fields[n - 2].chars().any(|c| c.is_ascii_digit())
        {
            return Some(WingetPackage {
                name: fields[..n - 4].join(" "),
                id: id.into(),
                version: fields[n - 3].into(),
                available: fields[n - 2].into(),
                source: fields[n - 1].into(),
                icon_path: String::new(),
            });
        }
    }
    let name = get(0);
    let id = get(1);
    let version = get(2);
    let available = get(3);
    let source = get(4);

    // Kimliği veya yeni sürümü olmayan satırlar tablo verisi değildir
    if !is_valid_winget_id(&id) || available.is_empty() || id.contains('…') || id.ends_with("...")
    {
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
/// Eski çıktıda ilk, yeni çıktıda genellikle ikinci sütun kimliktir.
/// Bir kimlik bile eksikse diğer paketleri yanlışlıkla güncelleme.
pub fn parse_pin_list(output: &str) -> Result<Vec<String>, String> {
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
                let index = cols
                    .iter()
                    .enumerate()
                    .position(|(n, start)| {
                        let h = slice(header, *start, cols.get(n + 1).copied());
                        h.eq_ignore_ascii_case("id") || h.eq_ignore_ascii_case("kimlik")
                    })
                    .unwrap_or(if cols.len() >= 4 { 1 } else { 0 });
                let id_col = cols[index];
                let id_end = cols.get(index + 1).copied();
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
                    if is_valid_winget_id(&id) && !id.contains('…') && !id.ends_with("...") {
                        ids.push(id);
                    } else if row.len() > id_end.unwrap_or(usize::MAX) || id.contains('…') {
                        return Err(crate::local(
                            "Askıdaki bir paket kimliği eksik veya kesilmiş.",
                            "A pinned package ID is missing or truncated.",
                        )
                        .into());
                    }
                    j += 1;
                }
                i = j;
                continue;
            }
        }
        i += 1;
    }

    Ok(ids)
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

/// WinGet hataları stdout'a da yazabilir. Yalnız belgelenmiş boş sonuç
/// kodlarını kabul et. HRESULT Windows'ta i32 olarak döner.
/// https://github.com/microsoft/winget-cli/blob/master/doc/windows/package-manager/winget/returnCodes.md
pub fn is_failed_scan(code: Option<i32>, stderr: &str) -> bool {
    const NO_PACKAGES: u32 = 0x8A150014;
    const NO_APPLICABLE_UPDATE: u32 = 0x8A15002B;
    match code.map(|c| c as u32) {
        Some(0) => false,
        Some(NO_PACKAGES | NO_APPLICABLE_UPDATE) => !stderr.trim().is_empty(),
        _ => true,
    }
}

/// `ProgramFiles\WindowsApps` içinden gelen dizin listesini `Microsoft.DesktopAppInstaller_`
/// ön ekine göre süzer ve en yeni sürüm önce gelecek biçimde sıralar.
pub fn select_best_appx_dirs(entries: Vec<PathBuf>) -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = entries
        .into_iter()
        .filter(|p| {
            p.file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|name| name.starts_with("Microsoft.DesktopAppInstaller_"))
        })
        .collect();
    dirs.sort_by(|a, b| b.file_name().cmp(&a.file_name()));
    dirs
}

/// Ortam değişkenlerinden olası `winget` yürütülebilir adaylarını sırayla üretir:
/// 1. `winget` (PATH)
/// 2. `%LOCALAPPDATA%\Microsoft\WindowsApps\winget.exe`
/// 3. `%USERPROFILE%\AppData\Local\Microsoft\WindowsApps\winget.exe`
/// 4. `%ProgramFiles%\WindowsApps\Microsoft.DesktopAppInstaller_*\winget.exe` (en yeni önce)
///
/// Tekrarlanan yollar sırayı bozmadan elenir; okuma yetkisi olmayan dizinler atlanır.
pub fn collect_winget_candidates(
    local_app_data: Option<&Path>,
    user_profile: Option<&Path>,
    program_files: Option<&Path>,
) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    let mut push_unique = |path: PathBuf| {
        if seen.insert(path.clone()) {
            out.push(path);
        }
    };

    push_unique(PathBuf::from("winget"));

    if let Some(local) = local_app_data {
        push_unique(
            local
                .join("Microsoft")
                .join("WindowsApps")
                .join("winget.exe"),
        );
    }

    if let Some(profile) = user_profile {
        push_unique(
            profile
                .join("AppData")
                .join("Local")
                .join("Microsoft")
                .join("WindowsApps")
                .join("winget.exe"),
        );
    }

    if let Some(pf) = program_files {
        let windows_apps = pf.join("WindowsApps");
        if let Ok(read_dir) = std::fs::read_dir(&windows_apps) {
            let entries: Vec<PathBuf> = read_dir
                .filter_map(Result::ok)
                .map(|entry| entry.path())
                .filter(|path| path.is_dir())
                .collect();
            for dir in select_best_appx_dirs(entries) {
                push_unique(dir.join("winget.exe"));
            }
        }
    }

    out
}

/// `winget` yoklaması başarısız olduğunda nedenine göre açık hata metni üretir.
/// Diskte en az bir aday mevcut olup başlatılamadıysa "bulunamadı" yerine gerçek
/// çalıştırma hatasını döndürür.
pub fn format_winget_probe_error(found_on_disk: bool, last_exec_error: Option<&str>) -> String {
    if found_on_disk {
        let detail = last_exec_error
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(crate::local(
                "bilinmeyen çalıştırma hatası",
                "unknown execution error",
            ));
        return local_format!("winget bulundu ancak çalıştırılamadı: {detail}\n\
             App Installer'ı onarmayı veya yeniden kurmayı deneyin.", "WinGet was found but failed to start: {detail}\nTry repairing or reinstalling App Installer."
        );
    }
    if let Some(detail) = last_exec_error.map(str::trim).filter(|s| !s.is_empty()) {
        return local_format!("winget (App Installer) çalıştırılamadı: {detail}\n\
             Microsoft Store'dan 'App Installer' uygulamasını yükleyin veya onarın.", "Could not start WinGet (App Installer): {detail}\nInstall or repair App Installer in Microsoft Store."
        );
    }
    crate::local("winget (App Installer) bu bilgisayarda bulunamadı.\n\
     Windows 11'de yerleşik gelir. Microsoft Store'dan 'App Installer'\n\
     uygulamasını yükleyin veya onarın.", "WinGet (App Installer) was not found. It comes with Windows 11. Install or repair App Installer in Microsoft Store.")
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn truncated_pin_blocks_queue() {
        assert!(parse_pin_list("Id             Version\n-----------------------\nGit.Git        1.0\nPublisher…     2.0").is_err());
    }
    #[test]
    fn versions_and_queue() {
        assert_eq!(version_pair("v1.10.320-preview"), Some((1, 10)));
        assert_eq!(version_pair("broken"), None);
        assert!(!common_args((1, 3)).contains(&"--disable-interactivity"));
        assert!(common_args((1, 10)).contains(&"--disable-interactivity"));
        assert_eq!(
            unpinned(
                vec!["Git.Git".into(), "A.B".into(), "a.b".into()],
                &["git.git".into()]
            ),
            vec!["A.B"]
        );
    }
    #[test]
    fn shifted_table_and_named_pin_column() {
        let data="Name      Id        Version Available Source\n--------------------------------------------------\nA long application name Üç Test.App 1.0 2.0 winget\nAnother   Test.Trunc… 2 3 winget";
        let rows = parse_upgrade_table(data);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].id, "Test.App");
        assert_eq!(parse_pin_list("Name      Id        Version Source Pin\n--------------------------------------------------\nGit       Git.Git   2.1     winget Pin").unwrap(),vec!["Git.Git"]);
    }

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
        assert_eq!(
            strip_ansi("\u{1b}[32mFound\u{1b}[0m Firefox"),
            "Found Firefox"
        );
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
        let ids = parse_pin_list(PIN_SAMPLE_EN).unwrap();
        assert_eq!(ids, vec!["Microsoft.Edge", "Git.Git", "Mozilla.Firefox"]);
    }

    #[test]
    fn parses_pin_list_turkish() {
        let ids = parse_pin_list(PIN_SAMPLE_TR).unwrap();
        assert_eq!(ids, vec!["Microsoft.Edge", "Discord.Discord"]);
    }

    #[test]
    fn pin_list_empty_when_no_pins() {
        assert!(parse_pin_list(PIN_NONE).unwrap().is_empty());
        assert!(parse_pin_list("").unwrap().is_empty());
    }

    #[test]
    fn pin_list_ignores_summary_lines() {
        // Özet satırları ("2 pinned packages.") eleme içinde kalmalı.
        let sample = "\
Id                        Version
----------------------------------------------------
Microsoft.Edge            120.0.2210.91
2 pinned packages.";
        let ids = parse_pin_list(sample).unwrap();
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
        assert!(!is_failed_scan(Some(0), "uyarı"));
    }

    #[test]
    fn only_known_empty_result_codes_are_accepted() {
        for code in [-1978335212, -1978335189] {
            assert!(!is_failed_scan(Some(code), "  \n"));
            assert!(is_failed_scan(Some(code), "kaynak açılamadı"));
        }
    }

    #[test]
    fn silent_failure_or_missing_exit_status_is_not_an_empty_scan() {
        assert!(is_failed_scan(Some(1), ""));
        assert!(is_failed_scan(Some(-1), " "));
        assert!(is_failed_scan(None, ""));
    }

    #[test]
    fn scan_is_failed_on_nonzero_exit_with_stderr() {
        assert!(is_failed_scan(Some(1), "winget: kaynak açılamadı"));
    }

    // ── winget aday toplama ve hata sınıflandırma testleri ──────────────────

    #[test]
    fn select_best_appx_dirs_filters_and_sorts_descending() {
        let input = vec![
            PathBuf::from("Microsoft.Edge_1.0"),
            PathBuf::from("Microsoft.DesktopAppInstaller_1.22.0_x64__8wekyb3d8bbwe"),
            PathBuf::from("Microsoft.DesktopAppInstaller_1.29.380.0_x64__8wekyb3d8bbwe"),
            PathBuf::from("Other.Package_2.0"),
        ];
        let best = select_best_appx_dirs(input);
        assert_eq!(
            best,
            vec![
                PathBuf::from("Microsoft.DesktopAppInstaller_1.29.380.0_x64__8wekyb3d8bbwe"),
                PathBuf::from("Microsoft.DesktopAppInstaller_1.22.0_x64__8wekyb3d8bbwe"),
            ]
        );
    }

    #[test]
    fn collect_winget_candidates_deduplicates_and_reads_appx_dirs() {
        let base =
            std::env::temp_dir().join(format!("updateflow_winget_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let local = base.join("User").join("AppData").join("Local");
        let profile = base.join("User");
        let pf = base.join("ProgramFiles");
        let wa = pf.join("WindowsApps");
        std::fs::create_dir_all(wa.join("Microsoft.DesktopAppInstaller_1.21.0_x64")).unwrap();
        std::fs::create_dir_all(wa.join("Microsoft.DesktopAppInstaller_1.29.0_x64")).unwrap();
        std::fs::create_dir_all(wa.join("Unrelated.App_9.0")).unwrap();

        let candidates = collect_winget_candidates(Some(&local), Some(&profile), Some(&pf));
        // İlk aday her zaman PATH'teki "winget"
        assert_eq!(candidates[0], PathBuf::from("winget"));
        // local ve profile aynı WindowsApps\winget.exe'ye çıktığı için tekilleştirilir
        let user_alias = local
            .join("Microsoft")
            .join("WindowsApps")
            .join("winget.exe");
        assert_eq!(candidates.iter().filter(|p| *p == &user_alias).count(), 1);
        // En yeni AppInstaller paketi önce gelmeli
        assert_eq!(
            candidates,
            vec![
                PathBuf::from("winget"),
                user_alias,
                wa.join("Microsoft.DesktopAppInstaller_1.29.0_x64")
                    .join("winget.exe"),
                wa.join("Microsoft.DesktopAppInstaller_1.21.0_x64")
                    .join("winget.exe"),
            ]
        );

        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn format_winget_probe_error_distinguishes_missing_vs_exec_failed() {
        let exec = format_winget_probe_error(true, Some("os error 1920"));
        assert!(exec.contains("bulundu ancak çalıştırılamadı"), "{exec}");
        assert!(exec.contains("os error 1920"), "{exec}");

        let missing = format_winget_probe_error(false, None);
        assert!(missing.contains("bulunamadı"), "{missing}");
    }
}
