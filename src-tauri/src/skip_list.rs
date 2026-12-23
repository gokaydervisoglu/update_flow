//! Kalıcı atlama listesi — güncellemelerden gizlenecek paketlerin JSON
//! depolandığı katman. Manuel atla ve otomatik başarısız aynı listeye gider.
//!
//! Dosya yolu:
//! - Windows: %APPDATA%/UpdateFlow/skipped.json
//! - Linux:   ~/.local/share/UpdateFlow/skipped.json
//!
//! Tüm işlemler [`SkipListStore`] üzerinden yapılır. Testler geçici dizinli bir
//! depo kullanır; gerçek kullanıcı dosyasına yalnız `real()` üzerinden dokunulur.

use std::collections::HashSet;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SkipEntry {
    pub id: String,
    pub name: String,
    pub reason: String,   // "manual" | "auto-failed"
    pub added_at: String, // epoch saniye ("epoch:...")
    /// Belirli bir sürüm atlandıysa dolu olur; daha yeni sürüm gelince paket tekrar görünür.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub skipped_version: Option<String>,
    /// Erteleme bitiş zamanı (epoch saniye); süre dolunca paket tekrar görünür.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub snooze_until: Option<u64>,
}

impl SkipEntry {
    /// Kaydın verilen hedef sürüm ve şimdiki zaman için hâlâ etkin olup olmadığını döner.
    pub fn is_active(&self, available_version: Option<&str>, now_secs: u64) -> bool {
        if let Some(until) = self.snooze_until {
            if now_secs >= until {
                return false;
            }
        }
        if let (Some(skipped), Some(avail)) = (self.skipped_version.as_deref(), available_version) {
            if !skipped.is_empty() && !avail.is_empty() && skipped != avail {
                return false;
            }
        }
        true
    }
}

#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SkipList {
    pub packages: Vec<SkipEntry>,
}

/// Aynı süreçteki oku-değiştir-yaz döngülerini sıraya sokar.
static WRITE_LOCK: Mutex<()> = Mutex::new(());

/// Belirli bir dizinde duran atlama listesi.
#[derive(Clone, Debug)]
pub struct SkipListStore {
    dir: PathBuf,
}

impl SkipListStore {
    /// Okumada kullanıcı dizinini oluşturma. İlk yazmada write_locked oluşturur.
    pub fn real() -> Result<Self, String> {
        let base = dirs::data_dir().ok_or_else(|| {
            crate::local(
                "Uygulama veri dizini bulunamadı.",
                "Application data directory not found.",
            )
            .to_string()
        })?;
        Ok(Self {
            dir: base.join("UpdateFlow"),
        })
    }

    /// Verilen dizini kullanan depo. Dizin yoksa oluşturur. Testler geçici dizin verir.
    #[cfg(test)]
    pub fn new(dir: impl Into<PathBuf>) -> Result<Self, String> {
        let dir = dir.into();
        fs::create_dir_all(&dir).map_err(|e| format!("Dizin oluşturulamadı: {e}"))?;
        Ok(Self { dir })
    }

    /// Liste dosyasının yolu.
    pub fn path(&self) -> PathBuf {
        self.dir.join("skipped.json")
    }

    /// Linux taraması dosya oluşturmaz. Okuma hatası, boş tercih anlamına gelmez.
    #[cfg(target_os = "linux")]
    pub fn read_only(&self) -> Result<SkipList, String> {
        match fs::read(self.path()) {
            Ok(bytes) => serde_json::from_slice(&bytes).map_err(|_| {
                "Atlama listesi geçersiz. skipped.json dosyasını kontrol edin.".into()
            }),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(SkipList::default()),
            Err(e) => Err(format!("Atlama listesi okunamadı: {e}")),
        }
    }

    /// Listeyi okur. Liste okunamadığında ya da bozuk çıktığında boş listeyle birlikte
    /// kullanıcıya gösterilecek bir uyarı döner. Bozuk dosya `skipped.json.bozuk-<zaman>`
    /// olarak yedeklenir ve yedek her zaman okunan baytları taşır. Dosya yoksa uyarı yok.
    pub fn read_noted(&self) -> (SkipList, Option<String>) {
        let path = self.path();
        let bytes = match fs::read(&path) {
            Ok(bytes) => bytes,
            // Dosya yok: ilk çalıştırma ya da kullanıcı sildi; bu normal.
            Err(e) if e.kind() == io::ErrorKind::NotFound => {
                return (SkipList::default(), None);
            }
            // Okunamıyor (izin, G/Ç): yedek alınamaz, ama sonraki yazma dosyanın üzerine
            // yazar; kullanıcı uyarılır.
            Err(e) => {
                return (
                    SkipList::default(),
                    Some(list_warning("okunamadı", &e.to_string(), None)),
                );
            }
        };
        match serde_json::from_slice::<SkipList>(&bytes) {
            Ok(list) => (list, None),
            // Bozuk JSON ya da geçersiz UTF-8: okunan baytlar olduğu gibi yedeklenir.
            Err(e) => {
                let backup = self.backup_path();
                let copied = fs::write(&backup, &bytes).is_ok();
                (
                    SkipList::default(),
                    Some(list_warning(
                        "bozuk çıktı",
                        &e.to_string(),
                        copied.then_some(backup.as_path()),
                    )),
                )
            }
        }
    }

    /// Bozuk dosyanın yedeğinin yolu.
    fn backup_path(&self) -> PathBuf {
        self.dir.join(format!("skipped.json.bozuk-{}", unix_secs()))
    }

    /// Listeyi atomik olarak yazar (geçici dosya, sonra yeniden adlandırma).
    /// Çağıran `WRITE_LOCK`'u tutmalıdır; oku-değiştir-yaz bölünmemeli.
    fn write_locked(&self, list: &SkipList) -> Result<(), String> {
        fs::create_dir_all(&self.dir).map_err(|e| format!("Dizin oluşturulamadı: {e}"))?;
        let text = serde_json::to_string_pretty(list)
            .map_err(|e| format!("JSON serialize edilemedi: {e}"))?;
        // Süreç başına benzersiz geçici ad: eşzamanlı yazmalar birbirini ezmez.
        let tmp = self
            .dir
            .join(format!("skipped.json.{}.tmp", std::process::id()));
        fs::write(&tmp, text).map_err(|e| format!("Dosya yazılamadı: {e}"))?;
        if let Err(e) = fs::rename(&tmp, self.path()) {
            let _ = fs::remove_file(&tmp);
            return Err(format!("Dosya taşınamadı: {e}"));
        }
        Ok(())
    }

    /// Bir paket ekler. ID zaten varsa günceller (reason/name/addedAt yenilenir).
    /// Okuma sırasında bozuk dosya bulunursa yedeklenir ve uyarı döner.
    pub fn add(&self, id: &str, name: &str, reason: &str) -> Result<Option<String>, String> {
        self.add_with_options(id, name, reason, None, None)
    }

    /// Sürüm atlama (`skipped_version`) veya erteleme (`snooze_until`) seçenekleriyle paket ekler.
    pub fn add_with_options(
        &self,
        id: &str,
        name: &str,
        reason: &str,
        skipped_version: Option<String>,
        snooze_until: Option<u64>,
    ) -> Result<Option<String>, String> {
        let _guard = WRITE_LOCK
            .lock()
            .map_err(|_| "Atlama listesi kilidi alınamadı.".to_string())?;
        let (mut list, warning) = self.read_noted();
        let now = now_epoch();
        let clean_ver = skipped_version.and_then(|v| {
            let trimmed = v.trim();
            (!trimmed.is_empty()).then(|| trimmed.to_string())
        });
        if let Some(entry) = list.packages.iter_mut().find(|e| e.id == id) {
            entry.name = name.to_string();
            entry.reason = reason.to_string();
            entry.added_at = now;
            entry.skipped_version = clean_ver;
            entry.snooze_until = snooze_until;
        } else {
            list.packages.push(SkipEntry {
                id: id.to_string(),
                name: name.to_string(),
                reason: reason.to_string(),
                added_at: now,
                skipped_version: clean_ver,
                snooze_until,
            });
        }
        self.write_locked(&list)?;
        Ok(warning)
    }

    /// Bir paketi çıkarır. Yoksa sessizce başarılı döner.
    pub fn remove(&self, id: &str) -> Result<Option<String>, String> {
        let _guard = WRITE_LOCK
            .lock()
            .map_err(|_| "Atlama listesi kilidi alınamadı.".to_string())?;
        let (mut list, warning) = self.read_noted();
        let before = list.packages.len();
        list.packages.retain(|e| e.id != id);
        if list.packages.len() != before {
            self.write_locked(&list)?;
        }
        Ok(warning)
    }

    /// Tüm etkin ID'leri HashSet olarak döndürür (filtreleme için hızlı arama) ve
    /// [`Self::read_noted`] gibi okuma uyarısı verir. Süresi dolmuş ertelemeler gizlenmez.
    pub fn ids_noted(&self) -> (HashSet<String>, Option<String>) {
        let (list, warning) = self.read_noted();
        let now = unix_secs();
        (
            list.packages
                .iter()
                .filter(|e| e.is_active(None, now))
                .map(|e| e.id.clone())
                .collect(),
            warning,
        )
    }
}

// ── Gerçek kullanıcı dosyası için kısayollar ─────────────────────────────────

/// Paketi gerçek listeye ekler. Okuma sırasında bozuk dosya bulunduysa uyarıyı döner;
/// çağıran bunu günlüğe yazar (liste sıfırlandı, kullanıcı bilmeli).
pub fn add(id: &str, name: &str, reason: &str) -> Result<Option<String>, String> {
    SkipListStore::real()?.add(id, name, reason)
}

/// Filtreleme için gerçek listedeki ID'ler ve varsa okuma uyarısı.
/// Dizin bulunamazsa boş küme döner.
pub fn ids() -> (HashSet<String>, Option<String>) {
    match SkipListStore::real() {
        Ok(store) => store.ids_noted(),
        Err(_) => (HashSet::new(), None),
    }
}

/// Liste okunamadığında ya da bozuk çıktığında günlüğe yazılacak uyarı metni.
/// `problem`: "okunamadı" ya da "bozuk çıktı". `backup`: yedek alındıysa yolu.
fn list_warning(problem: &str, reason: &str, backup: Option<&Path>) -> String {
    match backup {
        Some(path) => format!(
            "Atlama listesi {problem} ({reason}); dosya {} olarak yedeklendi, \
             liste boş sayıldı.",
            path.display()
        ),
        None => format!("Atlama listesi {problem} ({reason}); liste boş sayıldı."),
    }
}

fn unix_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn now_epoch() -> String {
    format!("epoch:{}", unix_secs())
}

// ── Tauri command'leri ──────────────────────────────────────────────────────

/// Okuma sırasında bozuk dosya uyarısı çıktıysa günlüğe yazar.
fn emit_warning(app: &AppHandle, warning: Option<String>) {
    if let Some(text) = warning {
        let _ = app.emit(
            "update-log",
            serde_json::json!({ "line": text, "kind": "error" }),
        );
    }
}

/// Bir paketi kalıcı atlama, sürüm atlama veya erteleme listesine ekler.
#[tauri::command]
pub async fn skip_list_add(
    app: AppHandle,
    id: String,
    name: String,
    reason: String,
    skipped_version: Option<String>,
    snooze_until: Option<u64>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let store = SkipListStore::real()?;
        let warning = store.add_with_options(&id, &name, &reason, skipped_version, snooze_until)?;
        emit_warning(&app, warning);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Bir paketi kalıcı atlama listesinden çıkarır.
#[tauri::command]
pub async fn skip_list_remove(app: AppHandle, id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let store = SkipListStore::real()?;
        let warning = store.remove(&id)?;
        emit_warning(&app, warning);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Kalıcı atlama listesini döndürür.
#[tauri::command]
pub async fn skip_list_get(app: AppHandle) -> Result<Vec<SkipEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let store = SkipListStore::real()?;
        #[cfg(target_os = "linux")]
        {
            let _ = app;
            Ok(store.read_only()?.packages)
        }
        #[cfg(not(target_os = "linux"))]
        {
            let (list, warning) = store.read_noted();
            emit_warning(&app, warning);
            Ok(list.packages)
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Test bitince (panikle de olsa) geçici dizini siler.
    struct TempDir(PathBuf);

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    /// Her test kendi geçici dizininde çalışır — gerçek kullanıcı dosyasına dokunulmaz.
    /// Dönen koruma nesnesi test sonuna kadar tutulur; düşünce dizin silinir.
    fn temp_store(tag: &str) -> (TempDir, SkipListStore) {
        let dir =
            std::env::temp_dir().join(format!("updateflow-skip-list-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let store = SkipListStore::new(dir.clone()).expect("geçici depo oluşturulmalı");
        (TempDir(dir), store)
    }

    /// Dizindeki tek `skipped.json.bozuk-*` dosyasının yolu.
    fn only_backup(store: &SkipListStore) -> PathBuf {
        let mut backups: Vec<PathBuf> = fs::read_dir(&store.dir)
            .expect("geçici dizin okunmalı")
            .map(|entry| entry.expect("dizin girdisi okunmalı").path())
            .filter(|path| {
                path.file_name()
                    .map(|n| n.to_string_lossy().starts_with("skipped.json.bozuk-"))
                    .unwrap_or(false)
            })
            .collect();
        assert_eq!(backups.len(), 1, "tam bir yedek dosyası olmalı");
        backups.pop().unwrap()
    }

    /// Test yardımcısı: uyarıyı yok sayarak listeyi okur.
    fn read(store: &SkipListStore) -> SkipList {
        store.read_noted().0
    }

    /// Test yardımcısı: ID listede var mı?
    fn has(store: &SkipListStore, id: &str) -> bool {
        read(store).packages.iter().any(|e| e.id == id)
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn scan_rejects_corrupt_preferences_without_writing() {
        let (_dir, store) = temp_store("read-only");
        assert!(store.read_only().unwrap().packages.is_empty());
        fs::write(store.path(), "broken").unwrap();
        assert!(store.read_only().is_err());
        assert_eq!(fs::read_dir(&store.dir).unwrap().count(), 1);
        assert_eq!(fs::read_to_string(store.path()).unwrap(), "broken");
    }

    #[test]
    fn add_contains_remove() {
        let (_dir, store) = temp_store("lifecycle");
        assert!(!has(&store, "Test.Vendor.SkipList"));
        store
            .add("Test.Vendor.SkipList", "Test App", "manual")
            .unwrap();
        assert!(has(&store, "Test.Vendor.SkipList"));
        store.remove("Test.Vendor.SkipList").unwrap();
        assert!(!has(&store, "Test.Vendor.SkipList"));
    }

    #[test]
    fn ids_returns_a_set_without_warning() {
        let (_dir, store) = temp_store("ids");
        store.add("Test.A.SkipList", "A", "manual").unwrap();
        store.add("Test.B.SkipList", "B", "auto-failed").unwrap();
        let (set, warning) = store.ids_noted();
        assert!(warning.is_none(), "sağlam dosyada uyarı olmamalı");
        assert!(set.contains("Test.A.SkipList"));
        assert!(set.contains("Test.B.SkipList"));
        assert_eq!(set.len(), 2);
    }

    #[test]
    fn add_updates_existing_entry() {
        let (_dir, store) = temp_store("update");
        store.add("Test.Update.SkipList", "V1", "manual").unwrap();
        store
            .add("Test.Update.SkipList", "V2", "auto-failed")
            .unwrap();
        let list = read(&store);
        assert_eq!(list.packages.len(), 1);
        assert_eq!(list.packages[0].name, "V2");
        assert_eq!(list.packages[0].reason, "auto-failed");
    }

    #[test]
    fn missing_file_reads_empty_without_warning() {
        let (_dir, store) = temp_store("missing");
        assert_eq!(read(&store), SkipList::default());
        assert_eq!(store.read_noted().1, None);
        // Olmayan paketi çıkarmak hataya yol açmaz.
        store.remove("Yok.SkipList").unwrap();
    }

    #[test]
    fn corrupt_file_is_backed_up_not_wiped() {
        let (_dir, store) = temp_store("corrupt");
        fs::write(store.path(), "{ bozuk json").unwrap();

        let (list, warning) = store.read_noted();
        assert_eq!(list, SkipList::default());
        let warning = warning.expect("bozuk dosya uyarı vermeli");
        assert!(warning.contains("bozuk çıktı"), "{warning}");

        // Yedek tam olarak bozuk içeriği taşır ve adı zaman damgalıdır.
        let backup = only_backup(&store);
        assert_eq!(fs::read_to_string(&backup).unwrap(), "{ bozuk json");
        let name = backup.file_name().unwrap().to_string_lossy().to_string();
        let stamp = name
            .strip_prefix("skipped.json.bozuk-")
            .expect("yedek adı beklenen önekle başlamalı");
        assert!(!stamp.is_empty() && stamp.chars().all(|c| c.is_ascii_digit()));

        // Özgün dosya silinmedi ya da değişmedi.
        assert_eq!(fs::read_to_string(store.path()).unwrap(), "{ bozuk json");
    }

    #[test]
    fn invalid_utf8_file_is_backed_up_byte_for_byte() {
        let (_dir, store) = temp_store("invalid-utf8");
        // Geçersiz UTF-8 içeren liste: metin olarak okunamaz, bozuk sayılır ve yedeklenir.
        let bytes = b"{\"packages\": [{ \"name\": \"caf\xe9\" }]}";
        fs::write(store.path(), bytes).unwrap();

        let (list, warning) = store.read_noted();
        assert_eq!(list, SkipList::default());
        let warning = warning.expect("geçersiz UTF-8 uyarı vermeli");
        assert!(warning.contains("bozuk çıktı"), "{warning}");
        assert_eq!(fs::read(only_backup(&store)).unwrap(), bytes);
        assert_eq!(fs::read(store.path()).unwrap(), bytes);
    }

    #[test]
    fn unreadable_path_warns_instead_of_reading_as_empty() {
        let (_dir, store) = temp_store("unreadable");
        // Okunamayan yol: liste dosyası adında bir dizin (her platformda okuma hatası verir).
        fs::create_dir(store.path()).unwrap();

        let (list, warning) = store.read_noted();
        assert_eq!(list, SkipList::default());
        let warning = warning.expect("okunamayan dosya uyarı vermeli");
        assert!(warning.contains("okunamadı"), "{warning}");
        assert!(!warning.contains("yedeklendi"), "yedek alınamaz: {warning}");
    }

    #[test]
    fn concurrent_adds_are_not_lost() {
        let (_dir, store) = temp_store("concurrent");
        let handles: Vec<_> = (0..8)
            .map(|t| {
                let store = store.clone();
                std::thread::spawn(move || {
                    for i in 0..20 {
                        store
                            .add(&format!("Test.Thread{t}.{i}"), "x", "manual")
                            .unwrap();
                    }
                })
            })
            .collect();
        for h in handles {
            h.join().unwrap();
        }
        assert_eq!(read(&store).packages.len(), 160);
    }

    #[test]
    fn version_skip_and_snooze_respect_version_and_expiry() {
        let (_dir, store) = temp_store("version-snooze");
        store
            .add_with_options("apt:curl", "curl", "manual", Some("8.1.0".into()), None)
            .unwrap();
        store
            .add_with_options("apt:git", "git", "manual", None, Some(2_000))
            .unwrap();

        let list = read(&store);
        let curl = list.packages.iter().find(|p| p.id == "apt:curl").unwrap();
        assert!(curl.is_active(Some("8.1.0"), 1_000));
        assert!(!curl.is_active(Some("8.2.0"), 1_000));

        let git = list.packages.iter().find(|p| p.id == "apt:git").unwrap();
        assert!(git.is_active(None, 1_500));
        assert!(!git.is_active(None, 2_000));
        assert!(!git.is_active(None, 2_500));
    }
}
