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
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SkipEntry {
    pub id: String,
    pub name: String,
    pub reason: String, // "manual" | "auto-failed"
    pub added_at: String, // epoch saniye ("epoch:...")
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
    /// Gerçek kullanıcı veri dizinindeki depo. Dizin yoksa oluşturur.
    pub fn real() -> Result<Self, String> {
        let base =
            dirs::data_dir().ok_or_else(|| "Uygulama veri dizini bulunamadı.".to_string())?;
        Self::new(base.join("UpdateFlow"))
    }

    /// Verilen dizini kullanan depo. Dizin yoksa oluşturur. Testler geçici dizin verir.
    pub fn new(dir: impl Into<PathBuf>) -> Result<Self, String> {
        let dir = dir.into();
        fs::create_dir_all(&dir).map_err(|e| format!("Dizin oluşturulamadı: {e}"))?;
        Ok(Self { dir })
    }

    /// Liste dosyasının yolu.
    pub fn path(&self) -> PathBuf {
        self.dir.join("skipped.json")
    }

    /// Listeyi okur. Dosya yoksa ya da okunamıyorsa boş döner.
    pub fn read(&self) -> SkipList {
        self.read_noted().0
    }

    /// [`Self::read`] gibi, ama bozuk JSON'da dosyayı
    /// `skipped.json.bozuk-<zaman>` olarak yedekler ve kullanıcıya gösterilecek
    /// bir uyarı döner — bozuk liste sessizce silinmez.
    pub fn read_noted(&self) -> (SkipList, Option<String>) {
        let path = self.path();
        let text = match fs::read_to_string(&path) {
            Ok(text) => text,
            Err(_) => return (SkipList::default(), None),
        };
        match serde_json::from_str::<SkipList>(&text) {
            Ok(list) => (list, None),
            Err(e) => {
                let backup = self.dir.join(format!("skipped.json.bozuk-{}", unix_secs()));
                let warning = if fs::copy(&path, &backup).is_ok() {
                    format!(
                        "Atlama listesi bozuk çıktı ({e}); dosya {} olarak yedeklendi, \
                         liste boş sayıldı.",
                        backup.display()
                    )
                } else {
                    format!("Atlama listesi bozuk çıktı ({e}); liste boş sayıldı.")
                };
                (SkipList::default(), Some(warning))
            }
        }
    }

    /// Listeyi atomik olarak yazar (geçici dosya, sonra yeniden adlandırma).
    pub fn write(&self, list: &SkipList) -> Result<(), String> {
        let _guard = WRITE_LOCK
            .lock()
            .map_err(|_| "Atlama listesi kilidi alınamadı.".to_string())?;
        self.write_locked(list)
    }

    /// Kilit zaten tutuluyken yazar.
    fn write_locked(&self, list: &SkipList) -> Result<(), String> {
        fs::create_dir_all(&self.dir).map_err(|e| format!("Dizin oluşturulamadı: {e}"))?;
        let text = serde_json::to_string_pretty(list)
            .map_err(|e| format!("JSON serialize edilemedi: {e}"))?;
        // Süreç başına benzersiz geçici ad: eşzamanlı yazmalar birbirini ezmez.
        let tmp = self.dir.join(format!("skipped.json.{}.tmp", std::process::id()));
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
        let _guard = WRITE_LOCK
            .lock()
            .map_err(|_| "Atlama listesi kilidi alınamadı.".to_string())?;
        let (mut list, warning) = self.read_noted();
        let now = now_epoch();
        if let Some(entry) = list.packages.iter_mut().find(|e| e.id == id) {
            entry.name = name.to_string();
            entry.reason = reason.to_string();
            entry.added_at = now;
        } else {
            list.packages.push(SkipEntry {
                id: id.to_string(),
                name: name.to_string(),
                reason: reason.to_string(),
                added_at: now,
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

    /// Tüm ID'leri HashSet olarak döndürür (filtreleme için hızlı arama).
    pub fn ids(&self) -> HashSet<String> {
        self.read().packages.iter().map(|e| e.id.clone()).collect()
    }
}

// ── Gerçek kullanıcı dosyası için kısayollar ─────────────────────────────────

fn real_store() -> Result<SkipListStore, String> {
    SkipListStore::real()
}

pub fn add(id: &str, name: &str, reason: &str) -> Result<(), String> {
    real_store()?.add(id, name, reason).map(|_| ())
}

pub fn remove(id: &str) -> Result<(), String> {
    real_store()?.remove(id).map(|_| ())
}

/// Filtreleme için gerçek listedeki ID'ler. Dizin bulunamazsa boş küme döner.
pub fn ids() -> HashSet<String> {
    real_store().map(|s| s.ids()).unwrap_or_default()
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

/// Bir paketi kalıcı atlama listesine ekler.
#[tauri::command]
pub async fn skip_list_add(
    app: AppHandle,
    id: String,
    name: String,
    reason: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let store = real_store()?;
        let warning = store.add(&id, &name, &reason)?;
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
        let store = real_store()?;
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
        let store = real_store()?;
        let (list, warning) = store.read_noted();
        emit_warning(&app, warning);
        Ok(list.packages)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Her test kendi geçici dizininde çalışır — gerçek kullanıcı dosyasına dokunulmaz.
    fn temp_store(tag: &str) -> SkipListStore {
        let dir = std::env::temp_dir().join(format!(
            "updateflow-skip-list-{tag}-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        SkipListStore::new(dir).expect("geçici depo oluşturulmalı")
    }

    #[test]
    fn add_contains_remove() {
        let store = temp_store("lifecycle");
        assert!(!store.ids().contains("Test.Vendor.SkipList"));
        store.add("Test.Vendor.SkipList", "Test App", "manual").unwrap();
        assert!(store.ids().contains("Test.Vendor.SkipList"));
        assert!(store
            .read()
            .packages
            .iter()
            .any(|e| e.id == "Test.Vendor.SkipList"));
        store.remove("Test.Vendor.SkipList").unwrap();
        assert!(!store.ids().contains("Test.Vendor.SkipList"));
    }

    #[test]
    fn ids_returns_a_set() {
        let store = temp_store("ids");
        store.add("Test.A.SkipList", "A", "manual").unwrap();
        store.add("Test.B.SkipList", "B", "auto-failed").unwrap();
        let set = store.ids();
        assert!(set.contains("Test.A.SkipList"));
        assert!(set.contains("Test.B.SkipList"));
        assert_eq!(set.len(), 2);
    }

    #[test]
    fn add_updates_existing_entry() {
        let store = temp_store("update");
        store.add("Test.Update.SkipList", "V1", "manual").unwrap();
        store.add("Test.Update.SkipList", "V2", "auto-failed").unwrap();
        let list = store.read();
        assert_eq!(list.packages.len(), 1);
        assert_eq!(list.packages[0].name, "V2");
        assert_eq!(list.packages[0].reason, "auto-failed");
    }

    #[test]
    fn missing_file_reads_empty_without_warning() {
        let store = temp_store("missing");
        assert_eq!(store.read(), SkipList::default());
        assert_eq!(store.read_noted().1, None);
        // Olmayan paketi çıkarmak hataya yol açmaz.
        store.remove("Yok.SkipList").unwrap();
    }

    #[test]
    fn corrupt_file_is_backed_up_not_wiped() {
        let store = temp_store("corrupt");
        fs::write(store.path(), "{ bozuk json").unwrap();

        let (list, warning) = store.read_noted();
        assert_eq!(list, SkipList::default());
        let warning = warning.expect("bozuk dosya uyarı vermeli");
        assert!(warning.contains("bozuk"), "{warning}");

        // Bozuk içerik kaybolmaz: yedek aynı metni taşır.
        let backup = fs::read_dir(&store.dir)
            .unwrap()
            .flatten()
            .map(|e| e.path())
            .find(|p| {
                p.file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| n.starts_with("skipped.json.bozuk-"))
            })
            .expect("yedek dosyası bulunmalı");
        assert_eq!(fs::read_to_string(backup).unwrap(), "{ bozuk json");
    }

    #[test]
    fn concurrent_adds_are_not_lost() {
        let store = temp_store("concurrent");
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
        assert_eq!(store.read().packages.len(), 160);
    }
}
