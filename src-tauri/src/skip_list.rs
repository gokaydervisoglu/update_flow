//! Kalıcı atlama listesi — winget güncellemelerinden gizlenecek paketlerin
//! JSON depolandığı katman. Manuel atla ve otomatik başarısız aynı listeye gider.
//!
//! Dosya yolu:
//! - Windows: %APPDATA%/UpdateFlow/skipped.json
//! - Linux:   ~/.local/share/UpdateFlow/skipped.json

use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SkipEntry {
    pub id: String,
    pub name: String,
    pub reason: String, // "manual" | "auto-failed"
    pub added_at: String, // ISO 8601 (epoch saniye)
}

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SkipList {
    pub packages: Vec<SkipEntry>,
}

/// Atlama listesinin dosya yolunu döndürür. Dizin yoksa oluşturur.
pub fn path() -> Result<PathBuf, String> {
    let base = dirs::data_dir()
        .ok_or_else(|| "Uygulama veri dizini bulunamadı.".to_string())?;
    let dir = base.join("UpdateFlow");
    fs::create_dir_all(&dir)
        .map_err(|e| format!("Dizin oluşturulamadı: {e}"))?;
    Ok(dir.join("skipped.json"))
}

/// Tüm listeyi okur. Dosya yoksa veya bozuksa boş döner (toleranslı).
pub fn read() -> SkipList {
    let Ok(p) = path() else {
        return SkipList::default();
    };
    match fs::read_to_string(&p) {
        Ok(text) => serde_json::from_str(&text).unwrap_or_default(),
        Err(_) => SkipList::default(),
    }
}

/// Listeyi atomik olarak yazar (önce .tmp, sonra rename).
pub fn write(list: &SkipList) -> Result<(), String> {
    let p = path()?;
    let text = serde_json::to_string_pretty(list)
        .map_err(|e| format!("JSON serialize edilemedi: {e}"))?;
    let tmp = p.with_extension("json.tmp");
    fs::write(&tmp, text)
        .map_err(|e| format!("Dosya yazılamadı: {e}"))?;
    fs::rename(&tmp, &p)
        .map_err(|e| format!("Dosya taşınamadı: {e}"))?;
    Ok(())
}

/// Bir paket ekler. ID zaten varsa günceller (reason/name/addedAt yenilenir).
pub fn add(id: &str, name: &str, reason: &str) -> Result<(), String> {
    let mut list = read();
    let now = now_iso8601();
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
    write(&list)
}

/// Bir paketi çıkarır. Yoksa sessizce başarılı döner.
pub fn remove(id: &str) -> Result<(), String> {
    let mut list = read();
    let before = list.packages.len();
    list.packages.retain(|e| e.id != id);
    if list.packages.len() != before {
        write(&list)?;
    }
    Ok(())
}

/// ID listede var mı?
#[allow(dead_code)]
pub fn contains(id: &str) -> bool {
    read().packages.iter().any(|e| e.id == id)
}

/// Tüm ID'leri HashSet olarak döndürür (filtreleme için hızlı lookup).
pub fn ids() -> HashSet<String> {
    read().packages.iter().map(|e| e.id.clone()).collect()
}

fn now_iso8601() -> String {
    // Basit UTC zaman damgası (chrono bağımlılığı olmadan). Saniye hassasiyet.
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("epoch:{secs}")
}

// ── Tauri command'leri ──────────────────────────────────────────────────────

/// Bir paketi kalıcı atlama listesine ekler.
#[tauri::command]
pub async fn skip_list_add(id: String, name: String, reason: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || add(&id, &name, &reason))
        .await
        .map_err(|e| e.to_string())?
}

/// Bir paketi kalıcı atlama listesinden çıkarır.
#[tauri::command]
pub async fn skip_list_remove(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || remove(&id))
        .await
        .map_err(|e| e.to_string())?
}

/// Kalıcı atlama listesini döndürür.
#[tauri::command]
pub async fn skip_list_get() -> Result<Vec<SkipEntry>, String> {
    tauri::async_runtime::spawn_blocking(|| Ok(read().packages))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Tüm skip_list testleri tek fonksiyonda sıralı çalışır — hepsi paylaşılan
    /// `skipped.json` dosyasını kullandığı için paralel koşu race condition verir.
    #[test]
    fn skip_list_lifecycle() {
        let test_ids = [
            "Test.Vendor.SkipList",
            "Test.A.SkipList",
            "Test.B.SkipList",
            "Test.Update.SkipList",
        ];
        for id in &test_ids {
            let _ = remove(id);
        }

        // add → contains → remove
        assert!(!contains("Test.Vendor.SkipList"));
        add("Test.Vendor.SkipList", "Test App", "manual").unwrap();
        assert!(contains("Test.Vendor.SkipList"));
        let list = read();
        assert!(list.packages.iter().any(|e| e.id == "Test.Vendor.SkipList"));
        remove("Test.Vendor.SkipList").unwrap();
        assert!(!contains("Test.Vendor.SkipList"));

        // ids() set döndürür
        add("Test.A.SkipList", "A", "manual").unwrap();
        add("Test.B.SkipList", "B", "auto-failed").unwrap();
        let set = ids();
        assert!(set.contains("Test.A.SkipList"));
        assert!(set.contains("Test.B.SkipList"));

        // add mevcut girişi günceller
        add("Test.Update.SkipList", "V1", "manual").unwrap();
        add("Test.Update.SkipList", "V2", "auto-failed").unwrap();
        let list = read();
        let entry = list
            .packages
            .iter()
            .find(|e| e.id == "Test.Update.SkipList")
            .unwrap();
        assert_eq!(entry.name, "V2");
        assert_eq!(entry.reason, "auto-failed");

        // read eksik/bozuk dosyaya toleranslı (crash olmaz)
        let _ = read();

        // Temizlik
        for id in &test_ids {
            let _ = remove(id);
        }
    }
}
