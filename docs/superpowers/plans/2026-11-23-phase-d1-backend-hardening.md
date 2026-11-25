# Faz D (1/2) — Arka Uç Sağlamlaştırma Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rust arka ucunu güvenli ve dürüst hale getirmek: testler gerçek kullanıcı verisine dokunmasın, tarama zaman aşımı ve boru kilitlenmesi çözülsün, başarısız taramalar hata olarak görünsün, Linux güncelleme sonuçları yapılandırılmış dönsün, helper ve argümanlar sertleştirilsin, her platformda tek komut kaydı olsun.

**Architecture:** Platformdan bağımsız süreç yardımcıları yeni `process.rs` modülüne alınır (zaman aşımılı tarama, eşzamanlı çıktı toplama, günlük olayı, aktif işlem sayacı). Windows'a özel süreç kodu (`commands.rs`, `powershell.rs`) `#[cfg(windows)]` altına girer; saf ayrıştırıcılar (`winget.rs`, `icons.rs`) iki platformda da derlenip test edilir. `lib.rs` her platformda tam olarak bir `invoke_handler` çağrısı yapar; tray yalnızca Windows'ta kurulur.

**Tech Stack:** Rust 2021, Tauri 2.11.2 (kilitli), serde/serde_json, `tauri-plugin-single-instance` 2.4.x (yeni), `cargo test`, TypeScript 5.6 (yalnız Görev 5'te küçük uyarlama).

**Spec:** `docs/superpowers/specs/2026-11-23-master-plan-phase-d-g-design.md` — Faz D, maddeler D0.1, D0.2, D1, D2 (arka uç), D3, D4.4 (arka uç), D5.1 (arka uç), D5.4, D5.7, D8.

## Global Constraints

- Branch `feat/phase-d-critical-fixes`. Asla `main`'e commit atma; hiçbir yere push yapma.
- Rust 2021. Yeni bağımlılık yalnız `tauri-plugin-single-instance` (aralık `>=2.4.5, <2.5.0`). Tauri 2.11.2'de kilitli kalır: eklentinin 2.5.x sürümleri `tauri ^2.12` ister; `Cargo.lock`'ta `tauri` sürümü değişmemeli.
- Yorumlar ve kullanıcıya görünen metinler Türkçe; düzenlediğin dosyanın üslubunu izle.
- `cargo test`, Görev 1'den sonra gerçek `~/.local/share/UpdateFlow/skipped.json` dosyasına dokunmaz. Görev 1 tamamlanmadan önce `cargo test` koşacaksan önce dosyayı yedekle, sonra geri koy:
  `cp -p ~/.local/share/UpdateFlow/skipped.json /tmp/skipped.json.bak` → test → `cp -p /tmp/skipped.json.bak ~/.local/share/UpdateFlow/skipped.json`.
- Windows'a özgü kod (`#[cfg(windows)]`) bu makinede derlenemez: yalnız Linux hedefi kurulu. Bu kodu mekanik ve küçük tut. `cargo check` ve `cargo test` yalnız Linux yolunu doğrular; Windows yolunu CI doğrular.
- Kabuk gerektiren testleri `#[cfg(unix)]` ya da `#[cfg(target_os = "linux")]` ile koru: CI'ın Windows runner'ında kabuk yoktur.
- Hiçbir paket yöneticisi komutu çalıştırma; `sudo` kullanma.
- Tüm Rust komutları `src-tauri/` dizininden koşar; tüm npm komutları depo kökünden.
- Commit mesajları mevcut geçmiş gibi ASCII Türkçe ve önekli (`test:`, `fix:`, `feat:`, `refactor:`, `security:`).
- Not (24.11.2026): arayüz planının Görev 3'ü (`src-tauri/src/main.rs`) tam suite'e bin hedefinde 3 test ekledi. Tam suite çıktısında artık üç `test result` satırı vardır: lib hedefi (bu plandaki beklenen sayı), bin hedefi (`3 passed`) ve doc-test (`0 passed`). Beklenen satırda adı geçmeyen `3 passed` / `0 passed` satırları normaldir; `warning` ya da `error` satırı olmamalı.
- `#[allow]` yalnız tek yerde ve geçicidir: `src-tauri/src/lib.rs`'te `mod process;` üzerindeki `#[allow(dead_code)]` (Görev 2). Görev 7'nin 8. adımında `lib.rs` yeniden yazılırken kalkar; oradan sonra hiçbir `allow(dead_code)` kalmaz (yalnız `icons`, `skip_list`, `winget` için Windows dışını kapsayan üç `cfg_attr`). Bunların dışında uyarı bastırma yoktur; tek istisna, `#[cfg]`'e bağlı değişiklik için gereken iki dar `#[allow(unused_mut)]` (`powershell.rs`'teki mevcut olan ve Görev 2'nin `process.rs` kodundaki): `dead_code` ile ilgileri yoktur, yalnız Windows dışı derlemede gereklidir. Görev 7'nin 6c adımından sonra bir de `process.rs`'te `require_success` üzerinde `#[cfg_attr(windows, allow(dead_code))]` vardır (Linux'ta kullanılır, Windows'ta yalnız testlerde); aynı gerekçeyi taşır.

## Dosya Yapısı

| Dosya | Sorumluluk | Görev |
|---|---|---|
| `src-tauri/src/skip_list.rs` | Atlama listesi depolaması; gerçek dosya yalnız `SkipListStore::real()` ile | 1 |
| `src-tauri/src/process.rs` (yeni) | Günlük olayı, `hidden_command`, zaman aşımılı tarama, aktif işlem sayacı | 2 |
| `src-tauri/src/linux/mod.rs` | Linux komutları: tarama zaman aşımı + katı çıkış kodu; yapılandırılmış sonuç | 3, 5 |
| `src-tauri/src/linux/system.rs` | Bilgisayar adını `/etc/hostname`'den okur | 3 |
| `src-tauri/src/linux/stream.rs` | Tamponlu stdout akışı, eşzamanlı stderr, `StreamOutcome` | 4 |
| `src-tauri/src/linux/polkit.rs` | `UpgradeOutcome`, pkexec çıkış kodu eşleme, argüman doğrulama, helper yolu | 5, 6 |
| `src-tauri/resources/updateflow-helper` | `--` ayırıcısı ve `-` ile başlayan adların reddi | 6 |
| `src-tauri/src/winget.rs` | Saf ayrıştırıcı + `is_failed_scan` + `is_valid_winget_id` (iki platformda test edilir) | 6, 7 |
| `src-tauri/src/powershell.rs` | PowerShell köprüsü; zaman aşımı `process::run_scan`'den gelir | 7 |
| `src-tauri/src/commands.rs` | Windows komutları; atlama listesi uyarıları günlüğe düşer; stderr iş parçacığı, katı tarama, `OpGuard` | 1, 6, 7 |
| `src-tauri/src/lib.rs` | Platform başına tek `invoke_handler`, tray (yalnız Windows), tek örnek, kapatma onayı | 2, 7 |
| `src-tauri/Cargo.toml` | `tauri-plugin-single-instance` | 7 |
| `src-tauri/tauri.conf.json` | CSP ve `devCsp` | 8 |
| `src/types.ts`, `src/lib/api.ts`, `src/store.tsx` | `UpgradeOutcome` uyarlaması | 5 |

---

### Task 1: Atlama listesi depolaması

**Files:**
- Modify: `src-tauri/src/skip_list.rs` (dosyanın tamamı yeniden yazılır)
- Modify: `src-tauri/src/commands.rs` (yalnız atlama listesi çağrıları: okuma uyarısı ve yazma hatası günlüğe yazılır)

**Interfaces:**
- Consumes: yok.
- Produces: `SkipListStore` (`real()`, `new(dir)`, `path()`, `read_noted()`, `add()`, `remove()`, `ids_noted()`). `commands.rs`'in kullandığı serbest fonksiyonlar okuma uyarısını döndürür: `add(&str, &str, &str) -> Result<Option<String>, String>` ve `ids() -> (HashSet<String>, Option<String>)`. `commands.rs`'te yeni `add_to_skip_list(app, id, name, reason)` uyarıyı ve yazma hatasını günlüğe yazar; `list_upgrades_blocking` ve `winget_list_upgrades` uygulama tanıtıcısı (`AppHandle`) alır. Kullanılmayan yardımcı yazılmaz: eski serbest `remove`'un tek çağıranı `skip_list_remove` komutuydu, komut artık depoyu doğrudan kullanır. Tauri komutları `skip_list_add`/`skip_list_remove`/`skip_list_get` artık `app: AppHandle` parametresi alır (Tauri otomatik verir; JavaScript çağrıları değişmez).

- [ ] **Step 1: Yedekle ve mevcut durumu gör**

```bash
cp -p ~/.local/share/UpdateFlow/skipped.json /tmp/skipped.json.bak
cat ~/.local/share/UpdateFlow/skipped.json
```

- [ ] **Step 2: Başarısız testleri yaz**

`skip_list.rs`'teki mevcut `#[cfg(test)] mod tests { ... }` bloğunun tamamını (satır 139–193) sil ve yerine şunu koy:

```rust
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
        let dir = std::env::temp_dir().join(format!(
            "updateflow-skip-list-{tag}-{}",
            std::process::id()
        ));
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

    #[test]
    fn add_contains_remove() {
        let (_dir, store) = temp_store("lifecycle");
        assert!(!has(&store, "Test.Vendor.SkipList"));
        store.add("Test.Vendor.SkipList", "Test App", "manual").unwrap();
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
        store.add("Test.Update.SkipList", "V2", "auto-failed").unwrap();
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
}
```

- [ ] **Step 3: Derleme hatasını gör**

Run: `cargo test skip_list 2>&1 | tail -20`
Expected: derleme hatası — `cannot find type SkipListStore in this scope` ve `no function or method named read_noted` (rustc ilk birkaç hatadan sonra durur; `ids_noted` için ayrı ileti görünmeyebilir).

- [ ] **Step 4: Depolama katmanını uygula**

`skip_list.rs`'te `//!` doküman yorumundan `#[cfg(test)]`'e kadar olan her şeyi sil ve yerine şunu koy (test modunu koru):

```rust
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
        self.dir
            .join(format!("skipped.json.bozuk-{}", unix_secs()))
    }

    /// Listeyi atomik olarak yazar (geçici dosya, sonra yeniden adlandırma).
    /// Çağıran `WRITE_LOCK`'u tutmalıdır; oku-değiştir-yaz bölünmemeli.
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

    /// Tüm ID'leri HashSet olarak döndürür (filtreleme için hızlı arama) ve
    /// [`Self::read_noted`] gibi okuma uyarısı verir.
    pub fn ids_noted(&self) -> (HashSet<String>, Option<String>) {
        let (list, warning) = self.read_noted();
        (
            list.packages.iter().map(|e| e.id.clone()).collect(),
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

/// Bir paketi kalıcı atlama listesine ekler.
#[tauri::command]
pub async fn skip_list_add(
    app: AppHandle,
    id: String,
    name: String,
    reason: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let store = SkipListStore::real()?;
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
        let (list, warning) = store.read_noted();
        emit_warning(&app, warning);
        Ok(list.packages)
    })
    .await
    .map_err(|e| e.to_string())?
}
```

- [ ] **Step 5: Windows komutlarında uyarıyı günlüğe yaz**

`commands.rs`'te atlama listesini kullanan yollar da uyarıyı iletsin. Beş değişiklik.

**Bu adım 4. adımla birlikte bitmek zorunda:** 4. adımda `ids()` demet döndürür oldu ve `commands.rs` her platformda derlenir; bu değişiklik uygulanmadan crate derlenmez, test de koşulamaz.

`list_upgrades_blocking` imzasını değiştir:

```rust
fn list_upgrades_blocking(app: &AppHandle) -> Result<Vec<WingetPackage>, String> {
```

`list_upgrades_blocking` içindeki süzme satırlarını değiştir:

```rust
    let (skipped, warning) = crate::skip_list::ids();
    if let Some(warning) = warning {
        emit(app, warning, "error");
    }
    pkgs.retain(|p| !skipped.contains(&p.id));
```

`winget_list_upgrades` komutunu şununla değiştir:

```rust
#[tauri::command]
pub async fn winget_list_upgrades(app: AppHandle) -> Result<Vec<WingetPackage>, String> {
    tauri::async_runtime::spawn_blocking(move || list_upgrades_blocking(&app))
        .await
        .map_err(|e| e.to_string())?
}
```

`winget_upgrade` içinde `let all_pkgs = list_upgrades_blocking()?;` satırını şununla değiştir:

```rust
        let all_pkgs = list_upgrades_blocking(&app)?;
```

`winget_list_upgrades`'tan sonra, `winget_upgrade`'in doküman yorumundan önce ekle:

```rust
/// Paketi kalıcı atlama listesine ekler. Yazma hatası ve okuma uyarısı günlüğe düşer;
/// liste sıfırlandıysa kullanıcı bunu görür.
fn add_to_skip_list(app: &AppHandle, id: &str, name: &str, reason: &str) {
    match crate::skip_list::add(id, name, reason) {
        Ok(Some(warning)) => emit(app, warning, "error"),
        Ok(None) => {}
        Err(e) => emit(app, format!("Atlama listesine eklenemedi: {e}"), "error"),
    }
}
```

`winget_upgrade` içindeki üç çağrıyı değiştir: `let _ = crate::skip_list::add(id, &name, "manual");` → `add_to_skip_list(&app, id, &name, "manual");` ve iki `let _ = crate::skip_list::add(id, &name, "auto-failed");` → `add_to_skip_list(&app, id, &name, "auto-failed");`.

Run: `cargo build 2>&1 | tail -8`
Expected: `Finished`, uyarı yok. (Bu noktada `commands.rs` Linux'ta da derlenir; Görev 7'den sonra yalnız CI doğrular.)

- [ ] **Step 6: Testlerin geçtiğini gör**

Run: `cargo test skip_list 2>&1 | tail -20`
Expected: `test result: ok. 8 passed; 0 failed` — `add_contains_remove`, `ids_returns_a_set_without_warning`, `add_updates_existing_entry`, `missing_file_reads_empty_without_warning`, `corrupt_file_is_backed_up_not_wiped`, `invalid_utf8_file_is_backed_up_byte_for_byte`, `unreadable_path_warns_instead_of_reading_as_empty`, `concurrent_adds_are_not_lost`.

- [ ] **Step 7: Gerçek dosyanın dokunulmadığını doğrula**

```bash
cat ~/.local/share/UpdateFlow/skipped.json
ls ~/.local/share/UpdateFlow/
```
Expected: içerik Step 1'dekiyle aynı; dizinde `bozuk-` ya da `.tmp` dosyası yok.

- [ ] **Step 8: Tüm Rust testleri**

Run: `cargo test 2>&1 | grep -E "test result|^warning|^error"`
Expected: lib hedefinde `test result: ok. 45 passed; 0 failed` (38 - 1 eski + 8 yeni); uyarı yok.

- [ ] **Step 9: Commit**

```bash
git add src-tauri/src/skip_list.rs src-tauri/src/commands.rs
git commit -m "fix(skip_list): gecersiz UTF-8 ve okunamayan dosya yedeklenir, uyarilar Windows komutlarina da duser"
```

---

### Task 2: Platformdan bağımsız süreç yardımcıları (`process.rs`)

**Files:**
- Create: `src-tauri/src/process.rs`
- Modify: `src-tauri/src/lib.rs:1-5` (yalnız `mod process;` satırı eklenir)

**Interfaces:**
- Consumes: yok.
- Produces:
  - `pub struct LogLine { pub line: String, pub kind: String }` (serde `camelCase`, `"update-log"` olayının yükü)
  - `pub fn emit(app: &AppHandle, line: impl Into<String>, kind: &str)`
  - `pub fn hidden_command(program: &str) -> std::process::Command` (Windows'ta `CREATE_NO_WINDOW`)
  - `pub const SCAN_TIMEOUT: Duration` (180 saniye)
  - `pub struct ScanOutput { pub stdout: String, pub stderr: String, pub code: Option<i32> }` + `pub fn success(&self) -> bool`
  - `pub fn run_scan(cmd: Command, label: &str, timeout: Duration) -> Result<ScanOutput, String>`
  - `pub fn require_success(label: &str, out: &ScanOutput) -> Result<(), String>`
  - `pub fn failure_message(label: &str, out: &ScanOutput) -> String`
  - `pub fn active_ops() -> usize`, `pub struct OpGuard` + `pub fn OpGuard::enter() -> Self`

- [ ] **Step 1: Başarısız testleri yaz**

`src-tauri/src/process.rs` dosyasını yalnız test moduyla oluştur:

```rust
#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(unix)]
    fn scan(script: &str, timeout: Duration) -> Result<ScanOutput, String> {
        let mut cmd = hidden_command("sh");
        cmd.args(["-c", script]);
        run_scan(cmd, "sh", timeout)
    }

    #[test]
    fn failure_message_uses_last_stderr_line() {
        let out = ScanOutput {
            stdout: "ilk\n".into(),
            stderr: " W: uyarı\nE: bozuk paket\n".into(),
            code: Some(100),
        };
        assert_eq!(
            failure_message("apt", &out),
            "apt başarısız oldu (çıkış kodu 100): E: bozuk paket"
        );
    }

    #[test]
    fn failure_message_falls_back_to_stdout_then_code() {
        let stderr_empty = ScanOutput {
            stdout: "sadece stdout\n".into(),
            stderr: " \n".into(),
            code: Some(2),
        };
        assert_eq!(
            failure_message("x", &stderr_empty),
            "x başarısız oldu (çıkış kodu 2): sadece stdout"
        );
        let both_empty = ScanOutput {
            stdout: String::new(),
            stderr: String::new(),
            code: None,
        };
        assert_eq!(
            failure_message("x", &both_empty),
            "x başarısız oldu (çıkış kodu sinyal)."
        );
    }

    #[test]
    fn require_success_passes_only_on_zero_exit() {
        let ok = ScanOutput {
            stdout: String::new(),
            stderr: String::new(),
            code: Some(0),
        };
        assert_eq!(require_success("x", &ok), Ok(()));
        let bad = ScanOutput {
            stdout: String::new(),
            stderr: "hata".into(),
            code: Some(1),
        };
        assert!(require_success("x", &bad).is_err());
        let signalled = ScanOutput {
            stdout: String::new(),
            stderr: String::new(),
            code: None,
        };
        assert!(!signalled.success());
    }

    #[test]
    fn op_guard_counts_active_operations() {
        let before = active_ops();
        {
            let _g1 = OpGuard::enter();
            assert_eq!(active_ops(), before + 1);
            let _g2 = OpGuard::enter();
            assert_eq!(active_ops(), before + 2);
        }
        assert_eq!(active_ops(), before);
    }

    #[cfg(unix)]
    #[test]
    fn scan_captures_stdout() {
        let out = scan("printf 'a\\nb\\n'", SCAN_TIMEOUT).unwrap();
        assert_eq!(out.stdout, "a\nb\n");
        assert!(out.success());
    }

    #[cfg(unix)]
    #[test]
    fn scan_reports_spawn_error() {
        let err =
            run_scan(hidden_command("bu-program-yok-updateflow"), "yok", SCAN_TIMEOUT).unwrap_err();
        assert!(err.contains("başlatılamadı"), "{err}");
    }

    #[cfg(unix)]
    #[test]
    fn scan_times_out_and_kills_slow_command() {
        // Betik kendi PID'ini dosyaya yazar; Err'den sonra `kill -0` ile sürecin
        // gerçekten öldüğü denetlenir.
        let pid_file = std::env::temp_dir().join(format!(
            "updateflow-scan-timeout-{}.pid",
            std::process::id()
        ));
        let script = format!("echo $$ > '{}'; sleep 30", pid_file.display());
        let started = Instant::now();
        let err = scan(&script, Duration::from_secs(2)).unwrap_err();
        assert!(err.contains("yanıt vermedi"), "{err}");
        assert!(started.elapsed() < Duration::from_secs(6), "zaman aşımı gecikti");

        let pid: u32 = std::fs::read_to_string(&pid_file)
            .expect("PID dosyası yazılmalıydı")
            .trim()
            .parse()
            .expect("PID dosyasında bir sayı olmalı");
        let probe = format!("kill -0 {pid} 2>/dev/null");
        let status = hidden_command("sh")
            .args(["-c", probe.as_str()])
            .status()
            .expect("kill -0 süreci başlatılamadı");
        assert!(!status.success(), "süreç {pid} hâlâ çalışıyor");
        let _ = std::fs::remove_file(&pid_file);
    }

    #[cfg(unix)]
    #[test]
    fn scan_does_not_deadlock_on_large_stderr() {
        // 200 KB stderr, küçük stdout: boru tamponu (64 KB) aşılır ama kilitlenme olmaz.
        let out = scan(
            "head -c 200000 /dev/zero | tr '\\0' 'x' >&2; echo tamam",
            Duration::from_secs(20),
        )
        .unwrap();
        assert_eq!(out.stdout.trim(), "tamam");
        assert_eq!(out.stderr.len(), 200000);
    }

    #[cfg(unix)]
    #[test]
    fn scan_times_out_when_grandchild_holds_pipe() {
        // `sh` hemen biter ama torunu (`sleep 5`) stderr'i açık tutar: okuma da
        // aynı son tarihe bağlı olmalı, yoksa `run_scan` boru kapanana kadar bekler.
        let started = Instant::now();
        let err = scan("sleep 5 >&2 & echo tamam", Duration::from_millis(300)).unwrap_err();
        assert!(err.contains("yanıt vermedi"), "{err}");
        assert!(started.elapsed() < Duration::from_secs(5), "son tarih aşıldı");
    }

    #[cfg(unix)]
    #[test]
    fn scan_reports_nonzero_exit_code() {
        let out = scan("exit 3", SCAN_TIMEOUT).unwrap();
        assert_eq!(out.code, Some(3));
        assert!(!out.success());
    }

    #[cfg(unix)]
    #[test]
    fn scan_reports_signal_death() {
        let out = scan("kill -9 $$", SCAN_TIMEOUT).unwrap();
        assert_eq!(out.code, None);
        assert!(failure_message("x", &out).contains("çıkış kodu sinyal"));
    }

    #[cfg(unix)]
    #[test]
    fn scan_rejects_output_over_capture_limit() {
        // Sınırın bir bayt fazlası: okuma durur, çıktı "tamamlandı" sayılmaz.
        let over = MAX_CAPTURE_BYTES + 1;
        let started = Instant::now();
        let err = scan(
            &format!("head -c {over} /dev/zero | tr '\\0' 'x'"),
            SCAN_TIMEOUT,
        )
        .err()
        .expect("sınır aşılınca Err dönmeli");
        assert!(err.contains("çok büyük"), "{err}");
        assert!(started.elapsed() < Duration::from_secs(20), "sınır denetimi gecikti");
    }

    #[cfg(unix)]
    #[test]
    fn scan_does_not_deadlock_on_large_stdout() {
        // 200 KB stdout, küçük stderr: boru tamponu (64 KB) aşılır ama kilitlenme olmaz.
        let out = scan(
            "head -c 200000 /dev/zero | tr '\\0' 'x'; echo tamam >&2",
            Duration::from_secs(20),
        )
        .unwrap();
        assert_eq!(out.stderr.trim(), "tamam");
        assert_eq!(out.stdout.len(), 200000);
    }

    #[test]
    fn failure_message_splits_carriage_return_progress_frames() {
        // İlerleme çerçeveleri satır besleme ile ayrılır; ayrıntı yalnız son çerçevedir.
        let out = ScanOutput {
            stdout: String::new(),
            stderr: "0%\r50%\rE: paket bozuk\n".into(),
            code: Some(100),
        };
        assert_eq!(
            failure_message("apt", &out),
            "apt başarısız oldu (çıkış kodu 100): E: paket bozuk"
        );
    }

    #[test]
    fn failure_message_truncates_long_line_to_300_chars() {
        let out = ScanOutput {
            stdout: String::new(),
            stderr: "x".repeat(1000),
            code: Some(100),
        };
        let message = failure_message("apt", &out);
        let detail = message.split_once("): ").expect("ayraç olmalı").1;
        assert_eq!(detail.chars().count(), 300);
    }
}
```

`lib.rs`'te `mod powershell;` satırından sonra şu dört satırı ekle. `process.rs` özel bir modül olduğundan, öğeleri Görev 3, 4 ve 7'de kullanıma girinceye kadar her biri için `never used` uyarısı çıkar; geçici izin bunları bastırır:

```rust
// process.rs öğeleri Görev 3, 4 ve 7'de aşama aşama kullanıma girer. Bu geçici izin,
// hepsi kullanımda olduktan sonra, Görev 7'nin 8. adımında (lib.rs yeniden yazılırken) kalkar.
#[allow(dead_code)]
mod process;
```

- [ ] **Step 2: Derleme hatasını gör**

Run: `cargo test process 2>&1 | tail -15`
Expected: derleme hatası — `cannot find function run_scan in this scope`, `cannot find type ScanOutput`.

- [ ] **Step 3: Uygula**

`process.rs`'in başına (test modundan önce) şunu ekle:

```rust
//! Platformdan bağımsız süreç yardımcıları.
//!
//! - [`emit`]: `"update-log"` olayıyla arayüze günlük satırı yollar.
//! - [`run_scan`]: salt-okunur tarama komutlarını zaman aşımıyla çalıştırır;
//!   stdout ve stderr eşzamanlı toplanır, boru kilitlenmesi olmaz. Sürecin
//!   bitmesi de çıktının okunması da aynı son tarihe bağlıdır; akış başına en
//!   fazla `MAX_CAPTURE_BYTES` bayt tutulur.
//! - [`active_ops`] / [`OpGuard`]: sürmekte olan güncelleme sayacı. Sıfırdan
//!   büyükken pencere kapatma onaya bağlanır (bkz. `lib.rs`).

use std::io::{self, Read};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError, TryRecvError};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

/// `"update-log"` olayının yükü.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LogLine {
    pub line: String,
    pub kind: String,
}

/// Arayüze bir günlük satırı yollar. `kind`: "info" | "progress" | "error" | "done".
pub fn emit(app: &AppHandle, line: impl Into<String>, kind: &str) {
    let _ = app.emit(
        "update-log",
        LogLine {
            line: line.into(),
            kind: kind.to_string(),
        },
    );
}

/// Konsol penceresi açmadan komut oluşturur (Windows'ta `CREATE_NO_WINDOW`).
pub fn hidden_command(program: &str) -> Command {
    #[allow(unused_mut)]
    let mut cmd = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// Salt-okunur tarama komutlarının zaman aşımı.
pub const SCAN_TIMEOUT: Duration = Duration::from_secs(180);

/// Bir akıştan (stdout ya da stderr) tutulan en fazla bayt.
const MAX_CAPTURE_BYTES: usize = 16 * 1024 * 1024;

/// Sürecin ve okuyucu sonuçlarının yoklanma aralığı.
const POLL_INTERVAL: Duration = Duration::from_millis(50);

/// `kill()`'dan sonra sürecin çekilmesi için verilen en fazla süre.
const REAP_GRACE: Duration = Duration::from_secs(2);

/// [`reap`] içindeki yoklama adımı.
const REAP_STEP: Duration = Duration::from_millis(20);

/// Tarama komutunun sonucu. Çıkış kodu süreç sinyalle bittiyse `None`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ScanOutput {
    pub stdout: String,
    pub stderr: String,
    pub code: Option<i32>,
}

impl ScanOutput {
    pub fn success(&self) -> bool {
        self.code == Some(0)
    }
}

/// Salt-okunur bir komutu çalıştırır ve tüm çıktısını döner.
///
/// `label` hata mesajlarında program adı olarak kullanılır. Süreç `timeout`
/// süresinde bitmezse sonlandırılır ve hata döner. Çıkış kodu burada
/// değerlendirilmez; karar çağırana aittir (bkz. [`require_success`]).
///
/// Çağrıldığı iş parçacığını en fazla `timeout` kadar bloklar (bir yoklama
/// adımı kadar sapma ve süreç kesmesi için en fazla `REAP_GRACE` hariç); bu
/// yüzden Tauri komutlarında yalnız `spawn_blocking` içinden çağrılmalıdır.
/// Torunlarından biri boruyu açık tutan bir taramanın okuyucu iş parçacıkları,
/// o boru kapanana kadar arka planda kalır (kabul edilmiş; tarama başına en
/// fazla iki).
pub fn run_scan(mut cmd: Command, label: &str, timeout: Duration) -> Result<ScanOutput, String> {
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("{label} başlatılamadı: {e}"))?;

    let (Some(stdout), Some(stderr)) = (child.stdout.take(), child.stderr.take()) else {
        let _ = child.kill();
        reap(&mut child);
        return Err(format!("{label} çıktısı okunamadı"));
    };

    // Okuyucular hiç `join` edilmez, sonuçları kanaldan gelir: torunlarından
    // biri boruyu açık tutsa bile sonsuz bekleme olmaz.
    let (tx, rx) = mpsc::channel();
    spawn_reader(tx.clone(), Stream::Stdout, stdout);
    spawn_reader(tx, Stream::Stderr, stderr);

    // Sürecin bitmesi de çıktının okunması da aynı son tarihe bağlıdır.
    let deadline = Instant::now() + timeout;
    // Okunan çıktılar; indeks `Stream` sırası (0: stdout, 1: stderr).
    let mut captured: [Option<String>; 2] = [None, None];
    let status = loop {
        // 1) Hazır olan okuyucu sonuçları toplanır.
        loop {
            match rx.try_recv() {
                Ok((stream, Ok(text))) => captured[stream as usize] = Some(text),
                Ok((_, Err(e))) => return Err(fail_after_read_error(&mut child, label, e)),
                Err(TryRecvError::Empty) | Err(TryRecvError::Disconnected) => break,
            }
        }

        // 2) Süreç bitti mi?
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Err(e) => {
                let _ = child.kill();
                reap(&mut child);
                return Err(format!("{label} beklenirken hata: {e}"));
            }
            Ok(None) => {}
        }

        // 3) Son tarih geçti mi?
        if Instant::now() >= deadline {
            let _ = child.kill();
            reap(&mut child);
            // Kısmi çıktı verilmez: borular hâlâ açık olabilir, tamamlanmış satır yok.
            return Err(format!(
                "{label} yanıt vermedi: komut {} saniye içinde bitmedi. Tekrar deneyin.",
                timeout.as_secs()
            ));
        }

        // 4) Kısa bir bekleme; okuyucu sonucu bekleniyorsa mesaj gelince erken uyanır.
        if captured.iter().any(Option::is_none) {
            match rx.recv_timeout(POLL_INTERVAL) {
                Ok((stream, Ok(text))) => captured[stream as usize] = Some(text),
                Ok((_, Err(e))) => return Err(fail_after_read_error(&mut child, label, e)),
                Err(RecvTimeoutError::Timeout) => {}
                // Kanal kapandı ama bir sonuç hâlâ eksik: sıkı döngüye düşmemek için uyku.
                Err(RecvTimeoutError::Disconnected) => std::thread::sleep(POLL_INTERVAL),
            }
        } else {
            std::thread::sleep(POLL_INTERVAL);
        }
    };

    // Süreç bitti; kalan okuyucu sonuçları da aynı son tarihe kadar beklenir.
    while captured.iter().any(Option::is_none) {
        match rx.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
            Ok((stream, Ok(text))) => captured[stream as usize] = Some(text),
            Ok((_, Err(e))) => return Err(format!("{label} çıktısı okunamadı: {e}")),
            Err(RecvTimeoutError::Timeout) => {
                return Err(format!(
                    "{label} yanıt vermedi: süreç bitti ama çıktısı {} saniye içinde okunamadı (arka planda kalan bir süreç boruyu açık tutuyor olabilir).",
                    timeout.as_secs()
                ));
            }
            // Bir sonuç hâlâ eksik ama okuyuculardan artık veri gelmeyecek.
            Err(RecvTimeoutError::Disconnected) => {
                return Err(format!("{label} çıktısı okunamadı"));
            }
        }
    }

    let (Some(stdout_text), Some(stderr_text)) = (captured[0].take(), captured[1].take()) else {
        return Err(format!("{label} çıktısı okunamadı"));
    };
    Ok(ScanOutput {
        stdout: stdout_text,
        stderr: stderr_text,
        code: status.code(),
    })
}

/// Çıkış kodu sıfır değilse kullanıcıya gösterilebilecek bir hata döner.
pub fn require_success(label: &str, out: &ScanOutput) -> Result<(), String> {
    if out.success() {
        Ok(())
    } else {
        Err(failure_message(label, out))
    }
}

/// Başarısız bir komut için kısa hata metni: stderr'in (yoksa stdout'un) boş
/// olmayan son satırı, en fazla 300 karakter.
pub fn failure_message(label: &str, out: &ScanOutput) -> String {
    let code = match out.code {
        Some(code) => code.to_string(),
        None => "sinyal".to_string(),
    };
    match last_line(&out.stderr).or_else(|| last_line(&out.stdout)) {
        Some(detail) => format!("{label} başarısız oldu (çıkış kodu {code}): {detail}"),
        None => format!("{label} başarısız oldu (çıkış kodu {code})."),
    }
}

/// Metnin boş olmayan son satırı, en fazla 300 karakter. Satırlar `\n` ve `\r`
/// ile ayrılır (ilerleme çerçeveleri tek satırda birleşmez).
fn last_line(text: &str) -> Option<String> {
    let line = text
        .split(['\n', '\r'])
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .last()?;
    Some(line.chars().take(300).collect())
}

/// Bir okuyucunun hangi boruyu okuduğu. Sırası (`Stdout` = 0) `run_scan`'deki
/// sonuç dizisinin indeksidir.
#[derive(Clone, Copy)]
enum Stream {
    Stdout,
    Stderr,
}

/// Boruyu arka planda okuyan iş parçacığını başlatır; sonucu tek bir mesajla kanala gelir.
fn spawn_reader(
    tx: mpsc::Sender<(Stream, io::Result<String>)>,
    stream: Stream,
    reader: impl Read + Send + 'static,
) {
    std::thread::spawn(move || {
        let _ = tx.send((stream, read_capped(reader)));
    });
}

/// Bir boruyu sonuna kadar 8 KiB'lik parçalarla okur; en fazla `MAX_CAPTURE_BYTES`
/// bayt tutar.
///
/// Akış sınırı aşarsa okuma bırakılır ve "çok büyük" içeren bir hata döner. Okuma
/// hatası da hata olarak döner: yarım çıktı tamamlanmış sayılmaz.
fn read_capped(mut reader: impl Read) -> io::Result<String> {
    const CHUNK: usize = 8 * 1024;
    let mut bytes = Vec::new();
    let mut buf = [0u8; CHUNK];
    loop {
        let read = match reader.read(&mut buf) {
            Ok(read) => read,
            // Sinyalle bölünen okuma yeniden denenir; diğer hatalar döner.
            Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e),
        };
        if read == 0 {
            return Ok(String::from_utf8_lossy(&bytes).into_owned());
        }
        if bytes.len() + read > MAX_CAPTURE_BYTES {
            return Err(io::Error::other(format!(
                "çıktı çok büyük (akış başına en fazla {MAX_CAPTURE_BYTES} bayt)"
            )));
        }
        bytes.extend_from_slice(&buf[..read]);
    }
}

/// Sürecin okunan akışında hata çıkınca çağrılır: süreç sonlandırılır (bitmesi
/// beklenir) ve kullanıcıya gösterilecek hata döner. Yarım çıktı tamamlanmış
/// sayılmaz.
fn fail_after_read_error(child: &mut Child, label: &str, e: io::Error) -> String {
    let _ = child.kill();
    reap(child);
    format!("{label} çıktısı okunamadı: {e}")
}

/// `kill()`'dan sonra sürecin çekilmesini (`try_wait()`) en fazla `REAP_GRACE` bekler.
///
/// Kesilemeyen uykuda kalmış bir süreç bu süre içinde ölmezse vazgeçilir; böyle bir
/// süreç uygulama çıkana kadar zombi olarak kalabilir (kabul edilmiş, ender görülür).
fn reap(child: &mut Child) {
    let give_up = Instant::now() + REAP_GRACE;
    loop {
        match child.try_wait() {
            Ok(Some(_)) | Err(_) => return,
            Ok(None) if Instant::now() >= give_up => return,
            Ok(None) => std::thread::sleep(REAP_STEP),
        }
    }
}

static ACTIVE_OPS: AtomicUsize = AtomicUsize::new(0);

/// Sürmekte olan güncelleme sayısı.
pub fn active_ops() -> usize {
    ACTIVE_OPS.load(Ordering::SeqCst)
}

/// Oluşturulduğunda [`active_ops`]'i 1 artıran, düşürülünce azaltan koruma.
/// Güncelleme süresince canlı tutulur. Alanı gizlidir: örnek yalnız
/// [`OpGuard::enter`] ile kurulabilir, yani sayaç artmadan örnek oluşmaz.
#[derive(Debug)]
pub struct OpGuard(());

impl OpGuard {
    pub fn enter() -> Self {
        ACTIVE_OPS.fetch_add(1, Ordering::SeqCst);
        Self(())
    }
}

impl Drop for OpGuard {
    fn drop(&mut self) {
        ACTIVE_OPS.fetch_sub(1, Ordering::SeqCst);
    }
}
```

- [ ] **Step 4: Testlerin geçtiğini gör**

Run: `cargo test process 2>&1 | tail -20`
Expected: `test result: ok. 15 passed; 0 failed` — `failure_message_falls_back_to_stdout_then_code`, `failure_message_splits_carriage_return_progress_frames`, `failure_message_truncates_long_line_to_300_chars`, `failure_message_uses_last_stderr_line`, `op_guard_counts_active_operations`, `require_success_passes_only_on_zero_exit`, `scan_captures_stdout`, `scan_does_not_deadlock_on_large_stderr`, `scan_does_not_deadlock_on_large_stdout`, `scan_rejects_output_over_capture_limit`, `scan_reports_nonzero_exit_code`, `scan_reports_signal_death`, `scan_reports_spawn_error`, `scan_times_out_and_kills_slow_command`, `scan_times_out_when_grandchild_holds_pipe`.

- [ ] **Step 5: Kütüphaneyi derle**

Run: `cargo build 2>&1 | tail -8`
Expected: `Finished`, uyarı yok. `process.rs` öğeleri bu aşamada henüz üretim kodunda kullanılmıyor; `never used` uyarıları `mod process;` üzerindeki geçici `#[allow(dead_code)]` ile bastırılır (plandaki tek `allow`; Görev 7'nin 8. adımında kalkar).

- [ ] **Step 6: Commit**

```bash
git add src-tauri/src/process.rs src-tauri/src/lib.rs
git commit -m "feat(process): zaman asimli tarama, eszamanli stderr, aktif islem sayaci"
```

- [ ] **Step 7: İnceleme kalıntıları (yalnız bu dalda, bir kez)**

Not (denetleyici, 25.11.2026): Görev 2 bu dalda iki düzeltme turuyla uygulandı (`70d125b`, `41d2e78`, `3732df8`). Yeniden incelemede kalan üç küçük bulgu yukarıdaki 1. ve 3. adım bloklarına işlenmiştir. Dosyayı o bloklarla birebir eş hale getirmek yalnız şu üç değişikliği gerektirir:

1. `failure_message_splits_carriage_return_progress_frames` testinde `assert!(message.ends_with("E: paket bozuk"), "{message:?}");` yerine tam eşitlik denetimi var (eski kodda da düşsün diye). Bu testle `failure_message_truncates_long_line_to_300_chars` testinin `#[cfg(unix)]` satırı kalkar: ikisi de kabuk gerektirmez.
2. `scan_times_out_and_kills_slow_command`: zaman aşımı `Duration::from_millis(300)` yerine `Duration::from_secs(2)`, tavan `from_secs(5)` yerine `from_secs(6)` (betiğin PID dosyasını yazması zamana bağlı).
3. `run_scan` içindeki iki özdeş okuma hatası kolu (`Ok((_, Err(e))) => { let _ = child.kill(); reap(&mut child); return Err(format!("{label} çıktısı okunamadı: {e}")); }`) `return Err(fail_after_read_error(&mut child, label, e))` olur; yardımcı fonksiyon `reap`'ten önce durur.

Run: `cargo test process 2>&1 | grep -E "test result|^warning|^error"` ve `cargo build 2>&1 | tail -4`
Expected: lib hedefinde `15 passed; 0 failed` (ikinci `test result` satırı bin hedefine aittir: `0 passed`); derlemede uyarı yok.

```bash
git add src-tauri/src/process.rs
git commit -m "test(process): satir beslemesi testi eski kodda da dusuyor; zaman asimi testinde daha uzun sure"
```

---

### Task 3: Linux taramaları katı çıkış kodu ve zaman aşımı; bilgisayar adı

**Files:**
- Modify: `src-tauri/src/linux/mod.rs:21` (`use crate::process;`), `:73-91` (`apt_list_upgrades`), `:125-146` (`application_list_updates`), `:150-167` (`snap_list`)
- Modify: `src-tauri/src/linux/system.rs:56-59`, test modu

**Interfaces:**
- Consumes: `crate::process::{run_scan, require_success, hidden_command, SCAN_TIMEOUT}` (Görev 2).
- Produces: `fn run_apt_list() -> Result<String, String>` (modül içi; `linux::mod`). `apt_list_upgrades`, `application_list_updates`, `snap_list` imzaları değişmez ama başarısız komutta `Err` döner.

- [ ] **Step 1: Başarısız testi yaz (bilgisayar adı)**

`linux/system.rs`'teki test moduna ekle:

```rust
    #[test]
    fn computer_name_reads_first_nonempty_line() {
        assert_eq!(computer_name("gokay-laptop\n"), "gokay-laptop");
        assert_eq!(computer_name("\n  gokay-laptop  \nalias\n"), "gokay-laptop");
        assert_eq!(computer_name(""), "");
    }
```

- [ ] **Step 2: Derleme hatasını gör**

Run: `cargo test system:: 2>&1 | tail -12`
Expected: derleme hatası — `cannot find function computer_name in this scope`.

- [ ] **Step 3: Bilgisayar adını düzelt**

`linux/system.rs`'te `gather` içindeki "Bilgisayar adı" bloğunu (satır 56–59) şununla değiştir:

```rust
    // Bilgisayar adı: /etc/hostname. (`hostnamectl` alt komutları sürümden
    // sürüme değişiyor; geçersiz çağrı boş çıktı verip geri dönüşü devre dışı bırakıyordu.)
    let computer_name = read_file_lossy("/etc/hostname")
        .map(|s| computer_name(&s))
        .unwrap_or_default();
```

`gather`'dan önce ekle:

```rust
/// `/etc/hostname` içeriğinden bilgisayar adını çıkarır: boş olmayan ilk satır.
fn computer_name(hostname_file: &str) -> String {
    hostname_file
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("")
        .to_string()
}
```

- [ ] **Step 4: Testin geçtiğini gör**

Run: `cargo test system:: 2>&1 | tail -10`
Expected: `test result: ok. 4 passed` (3 eski + `computer_name_reads_first_nonempty_line`).

- [ ] **Step 5: Linux taramalarını `process::run_scan`'e geçir**

`linux/mod.rs`'te `use self::system::LinuxSystemInfo;` satırının üstüne ekle:

```rust
use crate::process;
```

`apt_list_upgrades` fonksiyonunu (satır 73–91) şununla değiştir:

```rust
/// `apt list --upgradable` çıktısını döner. Komut başarısız olursa hata döner —
/// başarısız tarama "güncel" gibi gösterilmez.
fn run_apt_list() -> Result<String, String> {
    // Sabit İngilizce yerel ayar: ayrıştırıcı İngilizce çıktıya göre çalışır.
    // Kullanıcının okuyabileceği bir çıktıdır; root gerekmez.
    let mut cmd = process::hidden_command("apt");
    cmd.args(["list", "--upgradable"])
        .env("LANG", "C")
        .env("LC_ALL", "C");
    let out = process::run_scan(cmd, "apt list", process::SCAN_TIMEOUT)?;
    process::require_success("apt list", &out)?;
    Ok(out.stdout)
}

/// Güncellenebilir apt paketlerini listeler. Root gerekmez.
#[tauri::command]
pub async fn apt_list_upgrades() -> Result<Vec<AptPackage>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        check_binary("apt")?;
        Ok(parse_apt_list(&run_apt_list()?))
    })
    .await
    .map_err(|e| e.to_string())?
}
```

`application_list_updates` içindeki (satır 131–146) şu bloğu:

```rust
        let out = std::process::Command::new("apt")
            .args(["list", "--upgradable"])
            .env("LANG", "C")
            .env("LC_ALL", "C")
            .output()
            .map_err(|e| format!("apt çalıştırılamadı: {e}"))?;
        let text = String::from_utf8_lossy(&out.stdout).to_string();
        let updates = parse_apt_list(&text);
```

şununla değiştir:

```rust
        let text = run_apt_list()?;
        let updates = parse_apt_list(&text);
```

`snap_list` içindeki (satır 158–162) şu bloğu:

```rust
        let out = std::process::Command::new("snap")
            .args(["refresh", "--list", "--unicode=never"])
            .output()
            .map_err(|e| format!("snap çalıştırılamadı: {e}"))?;
        let text = String::from_utf8_lossy(&out.stdout).to_string();
```

şununla değiştir:

```rust
        let mut cmd = process::hidden_command("snap");
        cmd.args(["refresh", "--list", "--unicode=never"]);
        let out = process::run_scan(cmd, "snap refresh --list", process::SCAN_TIMEOUT)?;
        // snapd yanıt vermiyorsa boş liste değil hata gösterilir.
        process::require_success("snap refresh --list", &out)?;
        let text = out.stdout;
```

- [ ] **Step 5b: `apt_security_count`'u sıkılaştır (plan eki, 24.11.2026)**

Spec D5.1 tüm tarama komutlarını kapsar; ilk plan metni bu işlevi atlamıştı. Bugün `apt-check` başarısız olsa da çıkış koduna bakılmıyor ve çıktı tanınmayınca `0; 0` dönülüyor — "0 güvenlik güncellemesi" yanıltıcı olur. Aynı kalıp uygulanır: `run_scan` + `require_success`, tanınmayan çıktı haledir.

`src-tauri/src/linux/mod.rs` — `apt_security_count` işlevini (belgeleme satırı ve `#[tauri::command]` dahil) şununla değiştir ve hemen ardından yeni saf işlevi ekle:

```rust
/// apt-check aracıyla toplam ve güvenlik güncellemesi sayısını döndürür. Komut başarısız
/// olursa ya da çıktı beklenen biçimde değilse hata döner — başarısız tarama "0 güvenlik
/// güncellemesi" gibi gösterilmez.
#[tauri::command]
pub async fn apt_security_count() -> Result<SecurityCount, String> {
    tauri::async_runtime::spawn_blocking(|| {
        // update-notifier paketindeki apt-check aracı.
        let bin = "/usr/lib/update-notifier/apt-check";
        let out = process::run_scan(process::hidden_command(bin), "apt-check", process::SCAN_TIMEOUT)?;
        process::require_success("apt-check", &out)?;
        // apt-check çıktısı stderr'e "total;security" biçiminde yazılır.
        parse_security_count(&out.stderr)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// "total;security" satırını sayılara çevirir; tanınmayan çıktıda hata döner.
fn parse_security_count(stderr: &str) -> Result<SecurityCount, String> {
    let raw = stderr.trim();
    let parts: Vec<&str> = raw.splitn(2, ';').collect();
    let tanınmadı = || format!("apt-check çıktısı tanınmadı: {raw:?}");
    let total: i32 = parts
        .first()
        .and_then(|s| s.trim().parse().ok())
        .ok_or_else(tanınmadı)?;
    let security: i32 = parts
        .get(1)
        .and_then(|s| s.trim().parse().ok())
        .ok_or_else(tanınmadı)?;
    Ok(SecurityCount { total, security })
}
```

`src-tauri/src/linux/mod.rs`'teki test moduna ekle (test modu yoksa dosya sonuna `#[cfg(test)] mod tests { use super::*; … }` olarak aç):

```rust
    #[test]
    fn security_count_parses_total_and_security() {
        let parsed = parse_security_count("12;3\n").unwrap();
        assert_eq!((parsed.total, parsed.security), (12, 3));
        assert!(parse_security_count("").is_err());
        assert!(parse_security_count("bir hata oluştu").is_err());
    }
```

Ayrıca `src-tauri/src/linux/system.rs`'in ilk iki satırındaki modül belgesi hâlâ `hostnamectl`'den söz ediyor; `hostnamectl` artık çağrılmıyor. İkinci satırı şu şekilde düzelt: `//! muadili. `/etc/os-release`, `/etc/hostname` okur; `uname -r` ve `uptime` çıktılarını ayrıştırır.`

Run: `cargo test security_count_parses 2>&1 | tail -8`
Expected: `test result: ok. 1 passed; 0 failed` — `security_count_parses_total_and_security`; uyarı yok. (`cargo test linux` yazma: `linux` alt dize süzgecidir ve `linux::` ağacındaki 25 testi seçer.)

- [ ] **Step 6: Derle ve test et**

Run: `cargo test 2>&1 | grep -E "test result|^warning|^error"`
Expected: `test result: ok. 62 passed; 0 failed` (Görev 2 sonundaki 60 + `computer_name_reads_first_nonempty_line` + `security_count_parses_total_and_security`).

- [ ] **Step 7: Commit**

```bash
git add src-tauri/src/linux/mod.rs src-tauri/src/linux/system.rs
git commit -m "fix(linux): basarisiz tarama hata dondurur, zaman asimi, bilgisayar adi"
```

---

### Task 4: Linux akışı — tamponlu okuma, eşzamanlı stderr, süreç temizliği

**Files:**
- Modify: `src-tauri/src/process.rs` (`reap` işlevi paket içinde kullanıma açılır; `stderr_kind` eklenir)
- Modify: `src-tauri/src/linux/stream.rs` (dosyanın başı yeniden yazılır; 1. adımda eklenen test modu dosyanın sonunda kalır)
- Modify: `src-tauri/src/linux/mod.rs` (`use crate::process` satırı, yerel `emit` fonksiyonu silinir, `npm_upgrade` içindeki `run_and_stream` çağrısı)
- Modify: `src-tauri/src/linux/polkit.rs:79`, `:111` (`run_and_stream` çağrıları)

**Interfaces:**
- Consumes: `crate::process::{emit, OpGuard, reap}` (Görev 2).
- Produces:
  - `pub fn stderr_kind(line: &str) -> &'static str` (`process.rs`'te; "error" ya da "info". Görev 7'de Windows akışı da kullanır.)
  - `pub struct StreamOutcome { pub success: bool, pub code: Option<i32> }`
  - `pub fn run_and_stream(app: &AppHandle, program: &str, args: &[&str]) -> Result<StreamOutcome, String>` (eski dönüş `bool` idi)
  - `pub struct LineSplitter` + `pub fn new() -> Self`, `pub fn push(&mut self, chunk: &[u8]) -> Vec<(String, &'static str)>`, `pub fn finish(&mut self) -> Option<(String, &'static str)>`

**Tasarım notu (denetleyici, 25.11.2026):** İlk taslakta ayırıcı yalnız `\r`'de bölünüyor, `\n`'yi kontrol karakteri olarak ayıklayıp satırları birleştiriyordu (planın kendi testlerinden ikisi geçmiyordu); süreç bittikten sonra stderr iş parçacığı sınırsız bekleniyordu (Görev 2'de düzeltilen sınıf) ve `\r` ile yazılan ilerleme kareleri satır sonuna kadar bekliyordu. Bu sürümde okuma parçalar göredir (ilerleme kareleri canlı akar), yarım satır parçalar arasında saklanır, tek satır `MAX_LINE_BYTES` ile sınırlıdır, süreç bittikten sonra çıktı en fazla `DRAIN_GRACE` beklenir, akış kapandıktan sonra gelen stderr satırları günlüğe düşmez ve süreç mantığı `stream_with` içinde arayüzden bağımsızdır (bu yüzden gerçek süreçlerle test edilir). stderr satırları hata gibi görünmüyorsa "info" sayılır; yoksa başarılı bir `npm install`ın uyarıları kırmızı görünürdü. Aşağıdaki kod depo dışı geçici bir projede derlenip 15 + 2 testle doğrulandı; yeni testlerin yanlış kodda düştüğü bozma denemesiyle görüldü.

- [ ] **Step 1: Başarısız testleri yaz**

`linux/stream.rs` sonuna ekle:

```rust
#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    fn lines(splitter: &mut LineSplitter, chunk: &str) -> Vec<(String, &'static str)> {
        splitter.push(chunk.as_bytes())
    }

    #[test]
    fn splits_on_newline_and_carriage_return() {
        let mut s = LineSplitter::new();
        assert_eq!(
            lines(&mut s, "bir\ndef\r\n"),
            vec![("bir".to_string(), "info"), ("def".to_string(), "info")]
        );
    }

    #[test]
    fn marks_progress_lines() {
        let mut s = LineSplitter::new();
        assert_eq!(
            lines(&mut s, " 42%\n"),
            vec![("42%".to_string(), "progress")]
        );
        assert_eq!(
            lines(&mut s, "[███░░] kuruluyor\n"),
            vec![("[███░░] kuruluyor".to_string(), "progress")]
        );
        assert_eq!(lines(&mut s, "✔ bitti\n"), vec![("✔ bitti".to_string(), "info")]);
    }

    #[test]
    fn drops_empty_and_consecutive_duplicate_lines() {
        let mut s = LineSplitter::new();
        assert!(lines(&mut s, "   \n").is_empty());
        assert_eq!(lines(&mut s, "ayni\n").len(), 1);
        assert!(lines(&mut s, "ayni\n").is_empty());
        // Farklı bir satır araya girince aynı satır yeniden yayımlanır.
        assert_eq!(lines(&mut s, "baska\nayni\n").len(), 2);
    }

    #[test]
    fn strips_control_characters_and_is_lossy_on_invalid_utf8() {
        let mut s = LineSplitter::new();
        assert_eq!(
            lines(&mut s, "a\tb\x07c\n"),
            vec![("abc".to_string(), "info")]
        );
        assert_eq!(
            s.push(b"bayt \xff ok\n"),
            vec![("bayt \u{fffd} ok".to_string(), "info")]
        );
    }

    #[test]
    fn joins_line_split_across_chunks() {
        let mut s = LineSplitter::new();
        assert!(lines(&mut s, "ab").is_empty());
        assert_eq!(
            lines(&mut s, "cd\n"),
            vec![("abcd".to_string(), "info")]
        );
        // `\r\n` tek satır sonudur: ikinci bayt boş satır üretmez.
        assert!(lines(&mut s, "ef\r").len() == 1);
        assert!(lines(&mut s, "\n").is_empty());
    }

    #[test]
    fn joins_utf8_sequence_split_across_chunks() {
        let mut s = LineSplitter::new();
        // "é" iki bayta bölünmüş geldi.
        assert!(s.push(b"\xc3").is_empty());
        assert_eq!(s.push(b"\xa9\n"), vec![("é".to_string(), "info")]);
    }

    #[test]
    fn finish_flushes_line_without_terminator() {
        let mut s = LineSplitter::new();
        assert!(lines(&mut s, "kuyruk").is_empty());
        assert_eq!(s.finish(), Some(("kuyruk".to_string(), "info")));
        assert_eq!(s.finish(), None);
    }

    #[test]
    fn truncates_overlong_lines() {
        let mut s = LineSplitter::new();
        let long = "x".repeat(MAX_LINE_BYTES + 500);
        let out = lines(&mut s, &format!("{long}\nsonra\n"));
        assert_eq!(out.len(), 2);
        assert!(out[0].0.ends_with('…'));
        assert_eq!(out[0].0.chars().count(), MAX_LINE_BYTES + 1);
        assert_eq!(out[1].0, "sonra");
    }

    /// Betiği `sh -c` ile çalıştırır: (sonuç, stdout satırları, stderr satırları).
    #[cfg(unix)]
    fn stream(script: &str) -> (Result<StreamOutcome, String>, Vec<String>, Vec<String>) {
        let (result, out, stderr) = stream_with_grace(script, Duration::from_secs(5));
        let stderr = stderr.lock().unwrap().clone();
        (result, out, stderr)
    }

    /// [`stream`] ile aynı; `grace` üretimdeki 2 saniye yerine testte kısadır.
    /// stderr listesi paylaşımlıdır: okuyucusu ayrı iş parçacığıdır.
    #[cfg(unix)]
    fn stream_with_grace(
        script: &str,
        grace: Duration,
    ) -> (
        Result<StreamOutcome, String>,
        Vec<String>,
        Arc<Mutex<Vec<String>>>,
    ) {
        let stdout = Mutex::new(Vec::new());
        let stderr = Arc::new(Mutex::new(Vec::new()));
        let stderr_sink = Arc::clone(&stderr);
        let result = stream_with(
            grace,
            "sh",
            &["-c", script],
            |line, _| stdout.lock().unwrap().push(line),
            move |line| stderr_sink.lock().unwrap().push(line),
        );
        (result, stdout.into_inner().unwrap(), stderr)
    }

    #[cfg(unix)]
    #[test]
    fn stream_returns_lines_and_exit_status() {
        // Son satır satır sonusuz: o da günlüğe düşer.
        let (result, out, err) = stream("printf 'bir\\niki'; echo uyari >&2");
        assert_eq!(
            result.unwrap(),
            StreamOutcome {
                success: true,
                code: Some(0)
            }
        );
        assert_eq!(out, ["bir", "iki"]);
        assert_eq!(err, ["uyari"]);
    }

    #[cfg(unix)]
    #[test]
    fn stream_reports_failure() {
        let (result, _, err) = stream("echo bozuk >&2; exit 3");
        assert_eq!(
            result.unwrap(),
            StreamOutcome {
                success: false,
                code: Some(3)
            }
        );
        assert_eq!(err, ["bozuk"]);
        // Sinyalle ölen sürecin çıkış kodu olmaz.
        let (killed, _, _) = stream("kill -9 $$");
        assert_eq!(
            killed.unwrap(),
            StreamOutcome {
                success: false,
                code: None
            }
        );
    }

    #[cfg(unix)]
    #[test]
    fn stream_reports_spawn_error() {
        let err = stream_with(
            Duration::from_secs(1),
            "bu-program-yok-updateflow",
            &[],
            |_, _| {},
            |_| {},
        )
        .unwrap_err();
        assert!(err.contains("başlatılamadı"), "{err}");
    }

    #[cfg(unix)]
    #[test]
    fn stream_does_not_deadlock_on_large_output() {
        // 200 KB stderr ve 20.000 satır stdout (108 KB): boru tamponları (64 KB)
        // ve satır kuyruğu aşılır; süreç yine kilitlenmeden biter. Kilitlenirse
        // test takılıp susmaz: akış başka iş parçacığında koşar, 20 saniyede
        // bitmezse düşer.
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            let _ = tx.send(stream(
                "head -c 200000 /dev/zero | tr '\\0' 'x' >&2; seq 1 20000",
            ));
        });
        let (result, out, err) = rx
            .recv_timeout(Duration::from_secs(20))
            .expect("akış 20 saniyede bitmedi: kilitlenme olabilir");
        assert!(result.unwrap().success);
        assert_eq!(out.len(), 20000);
        assert_eq!(out[0], "1");
        assert_eq!(out[19999], "20000");
        assert_eq!(err.len(), 1);
    }

    #[cfg(unix)]
    #[test]
    fn stream_does_not_wait_for_grandchild_holding_pipes() {
        // Arka plana alınan süreç boruları açık tutar; sh hemen biter. stdout
        // ve stderr için tek bir süre tanınır: toplam bekleme onun iki katını aşmaz.
        let grace = Duration::from_secs(1);
        let started = Instant::now();
        let (result, out, _) = stream_with_grace("echo basladi; sleep 10 &", grace);
        assert!(result.unwrap().success);
        assert_eq!(*out, ["basladi"]);
        let elapsed = started.elapsed();
        assert!(
            grace <= elapsed && elapsed < grace * 2,
            "bekleme: {elapsed:?}"
        );
    }

    #[cfg(unix)]
    #[test]
    fn stream_drops_stderr_written_after_it_returned() {
        // Boruyu tutan torun süreç, akış bittikten sonra stderr'e yazar.
        let flag = std::env::temp_dir().join(format!(
            "updateflow-stream-late-{}.flag",
            std::process::id()
        ));
        let _ = std::fs::remove_file(&flag);
        let script = format!(
            "echo erken >&2; (while [ ! -f '{}' ]; do sleep 0.05; done; echo gec >&2) &",
            flag.display()
        );
        let (result, _, stderr) = stream_with_grace(&script, Duration::from_millis(300));
        assert!(result.unwrap().success);
        // Akış bitti; torun şimdi yazıyor. Yazdığı satır günlüğe düşmemeli.
        std::fs::write(&flag, "").unwrap();
        std::thread::sleep(Duration::from_millis(500));
        let _ = std::fs::remove_file(&flag);
        assert_eq!(*stderr.lock().unwrap(), ["erken"]);
    }

    #[cfg(unix)]
    #[test]
    fn read_error_stops_the_child() {
        // stdout okunamadı (burada okuma hatasının yerine kanala konan olay):
        // süreç sonlandırılır ve hata döner.
        let mut child = Command::new("sh")
            .args(["-c", "sleep 30"])
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let (tx, rx) = mpsc::sync_channel(1);
        tx.send(StdoutEvent::Failed(
            "sh çıktısı okunamadı: deneme".to_string(),
        ))
        .unwrap();
        let err = drain_stdout(&mut child, "sh", &rx, |_, _| {}, Duration::from_secs(1))
            .unwrap_err();
        assert_eq!(err, "sh çıktısı okunamadı: deneme");
        assert!(
            child.try_wait().unwrap().is_some(),
            "süreç sonlandırılmalıydı"
        );
    }
}
```

- [ ] **Step 2: Derleme hatasını gör**

Run: `cargo test stream:: 2>&1 | grep -E 'cannot find (type|function)' | sort -u`
Expected: derleme hatası; çıktıda şu iki satır vardır (eksik başka adlar da listelenir): ``cannot find type `LineSplitter` in this scope`` ve ``cannot find function `stream_with` in this scope``.

- [ ] **Step 3: `stderr_kind`'i `process.rs`'e ekle**

`process.rs` — belge yorumundaki `- [`active_ops`] / [`OpGuard`]:` satırından önce ekle:

```rust
//! - [`stderr_kind`]: stderr'e yazılan bir satırın günlük türü ("error" ya da "info").
```

`static ACTIVE_OPS: AtomicUsize = AtomicUsize::new(0);` satırından önce ekle:

```rust
/// stderr'e yazılan bir satırın günlük türü. Satır geldiğinde komutun başarılı
/// olup olmayacağı bilinmez: hata gibi görünenler "error", uyarı ve bildirimler
/// "info" sayılır. Kesin kararı süreç bitince çağıran verir.
pub fn stderr_kind(line: &str) -> &'static str {
    let lower = line.to_lowercase();
    let looks_like_error = lower.starts_with("e:")
        || lower.starts_with("err")
        || lower.contains("error")
        || lower.contains("err!")
        || lower.contains("fatal")
        || line.starts_with('✖');
    if looks_like_error {
        "error"
    } else {
        "info"
    }
}
```

Test modunda `failure_message_truncates_long_line_to_300_chars` testinden önce ekle:

```rust
    #[test]
    fn stderr_kind_marks_error_looking_lines() {
        assert_eq!(stderr_kind("E: Unable to fetch some archives"), "error");
        assert_eq!(stderr_kind("dpkg: error processing package foo (--install):"), "error");
        assert_eq!(stderr_kind("npm error code EACCES"), "error");
        assert_eq!(stderr_kind("npm ERR! command failed"), "error");
        assert_eq!(stderr_kind("Error executing command as another user: Not authorized"), "error");
        assert_eq!(stderr_kind("error: no snaps refreshed"), "error");
        assert_eq!(stderr_kind("✖ snap kurulu değil."), "error");
    }

    #[test]
    fn stderr_kind_keeps_warnings_and_notices_info() {
        assert_eq!(stderr_kind("debconf: unable to initialize frontend: Dialog"), "info");
        assert_eq!(stderr_kind("npm warn deprecated Package: subname@1.0.0"), "info");
        assert_eq!(stderr_kind("npm notice"), "info");
        assert_eq!(stderr_kind("npm notice new major version of npm available! 10 -> 11"), "info");
        assert_eq!(stderr_kind("update-alternatives: warning: skip creation"), "info");
        assert_eq!(stderr_kind(""), "info");
    }
```

Testler 4. adımdan sonra koşar: 1. adımda eklenen test modu henüz derlenmiyor.

- [ ] **Step 4: Akışı yeniden yaz**

`linux/stream.rs`'te ilk satırdan (`//!` belge yorumları dahil) `#[cfg(test)]` satırına kadar olan bölümü sil (eski `LogLine`, `emit`, `run_and_stream` ve `flush_line` kalkar) ve şunu dosyanın başına koy. 1. adımdaki test modu dosyanın sonunda aynen kalır. Kodu değiştirme: adım adım yaz, sonra `cargo test stream::` ile gör.

```rust
//! Komut çıktısını satır satır `"update-log"` olayıyla arayüze akıtır.
//!
//! `commands.rs`'teki winget akışının Linux karşılığıdır: hem kullanıcı
//! yetkisindeki komutları (npm) hem pkexec ile çalışan helper çıktısını
//! akıtabilir. stdout ve stderr ayrı iş parçacıklarında eşzamanlı okunur;
//! boru tamponu dolsa da süreç kilitlenmez ve stderr başarılı çıkışta da
//! günlüğe düşer.
//!
//! [`run_and_stream`] engelleyicidir: `spawn_blocking` içinde çağrılmalıdır.

use std::io::{ErrorKind, Read};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::Arc;
use std::time::{Duration, Instant};

use tauri::AppHandle;

use crate::process::{self, stderr_kind};

/// Sürecin sonucu: başarı bayrağı ve çıkış kodu (sinyalle bittiyse `None`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct StreamOutcome {
    pub success: bool,
    pub code: Option<i32>,
}

/// Tek bir okuma çağrısının en çok baytı (bayt başına sistem çağrısı olmasın).
const READ_CHUNK_BYTES: usize = 8 * 1024;
/// Bir günlük satırı için saklanan en çok bayt; fazlası atılır.
const MAX_LINE_BYTES: usize = 16 * 1024;
/// Süreç yaşarken çıkışının yoklanma aralığı.
const POLL_INTERVAL: Duration = Duration::from_millis(50);
/// Süreç bittikten sonra çıktının tamamlanması için tanınan süre.
const DRAIN_GRACE: Duration = Duration::from_secs(2);
/// Okuyucudan akışı yönetene aynı anda bekleyebilecek satır sayısı.
const LINE_QUEUE: usize = 256;

/// Ham çıktı baytlarını günlük satırlarına çevirir. `\n` ve `\r` satır sonu
/// sayılır (apt/winget ilerlemeyi `\r` ile aynı satıra yazar); kontrol
/// karakterleri ayıklanır, boşlar ve ardışık tekrarlar atılır. Parçalar
/// arasında yarım kalan satır saklanır ve sonraki parçayla birleşir.
#[derive(Default)]
pub struct LineSplitter {
    /// Henüz satır sonuna kavuşmamış baytlar.
    pending: Vec<u8>,
    /// Satır sınırı aşıldı: satır sonuna kadar gelen baytlar atılır.
    overflow: bool,
    last_emitted: Option<String>,
}

impl LineSplitter {
    pub fn new() -> Self {
        Self::default()
    }

    /// Bir okuma parçasını işler; yayımlanacak (satır, tür) çiftlerini döner.
    /// Tür: "progress" (yüzde ya da ilerleme çubuğu satırı) ya da "info".
    pub fn push(&mut self, chunk: &[u8]) -> Vec<(String, &'static str)> {
        let mut out = Vec::new();
        for &b in chunk {
            if b == b'\n' || b == b'\r' {
                out.extend(self.take_line());
            } else if !self.overflow {
                self.pending.push(b);
                if self.pending.len() >= MAX_LINE_BYTES {
                    // Satır çok uzadı: şimdiye kadar olanı "…" ile yolla, kalanını at.
                    let bytes = std::mem::take(&mut self.pending);
                    self.overflow = true;
                    if let Some((line, kind)) = self.publish(&bytes) {
                        out.push((format!("{line}…"), kind));
                    }
                }
            }
        }
        out
    }

    /// Akış bittiğinde satır sonuna kavuşmamış son satırı döner.
    pub fn finish(&mut self) -> Option<(String, &'static str)> {
        self.take_line()
    }

    /// Biriken baytları bir satır olarak yayar.
    fn take_line(&mut self) -> Option<(String, &'static str)> {
        let bytes = std::mem::take(&mut self.pending);
        self.overflow = false;
        self.publish(&bytes)
    }

    /// Baytları temizleyip yayımlanmaya değer ise döner.
    fn publish(&mut self, bytes: &[u8]) -> Option<(String, &'static str)> {
        let raw = String::from_utf8_lossy(bytes);
        let clean: String = raw.chars().filter(|c| !c.is_control()).collect();
        let clean = clean.trim();
        if clean.is_empty() || self.last_emitted.as_deref() == Some(clean) {
            return None;
        }
        self.last_emitted = Some(clean.to_string());
        let kind = if clean.contains('%') || clean.contains('█') || clean.contains('▒') {
            "progress"
        } else {
            "info"
        };
        Some((clean.to_string(), kind))
    }
}

/// stdout okuyucusundan akışı yönetene gelen olay.
enum StdoutEvent {
    Line(String, &'static str),
    /// stdout okunamadı (hata metni).
    Failed(String),
}

/// Bir komutu çalıştırır, stdout'unu satır satır `"update-log"` olayıyla akıtır
/// ve sürecin bitmesini bekler. stderr eşzamanlı okunur ve her durumda günlüğe
/// düşer: hata gibi görünen satırlar "error", uyarı ve bildirimler "info"
/// (bkz. [`stderr_kind`]). Okuma hatasında süreç yetim bırakılmaz.
///
/// Güncelleme komutları zaman aşımına tabi değildir: süreç yaşadığı sürece
/// beklenir. Süreç bittikten sonra çıktı borularını açık tutan bir torun süreç
/// varsa çıktı en fazla `DRAIN_GRACE` beklenir; ondan sonra gelen satırlar
/// günlüğe düşmez.
pub fn run_and_stream(
    app: &AppHandle,
    program: &str,
    args: &[&str],
) -> Result<StreamOutcome, String> {
    // Süreç bitene kadar bir güncelleme sürüyor sayılır (kapatma onayı için).
    let _guard = process::OpGuard::enter();

    let stderr_app = app.clone();
    stream_with(
        DRAIN_GRACE,
        program,
        args,
        |line, kind| process::emit(app, line, kind),
        move |line| {
            let kind = stderr_kind(&line);
            process::emit(&stderr_app, line, kind)
        },
    )
}

/// [`run_and_stream`]'in arayüzden bağımsız çekirdeği: tamamlanan stdout
/// satırlarını çağıran iş parçacığında `on_stdout`'a, stderr satırlarını ayrı bir
/// iş parçacığında `on_stderr`'a verir. `drain_grace`: sürecin bitmesinden sonra
/// çıktı için tanınan süre (üretimde `DRAIN_GRACE`).
fn stream_with(
    drain_grace: Duration,
    program: &str,
    args: &[&str],
    on_stdout: impl FnMut(String, &'static str),
    mut on_stderr: impl FnMut(String) + Send + 'static,
) -> Result<StreamOutcome, String> {
    let mut child = Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("{program} başlatılamadı: {e}"))?;

    let (stdout, stderr) = match (child.stdout.take(), child.stderr.take()) {
        (Some(stdout), Some(stderr)) => (stdout, stderr),
        _ => {
            stop(&mut child);
            return Err(format!("{program} çıktısı okunamadı"));
        }
    };

    // stdout okuyucusu satırları kanala bırakır. Alan taraf bittiğinde kanal
    // kapanır; okuyucu bir sonraki satırda bunu görür ve çıkar.
    let (tx, rx) = mpsc::sync_channel::<StdoutEvent>(LINE_QUEUE);
    let stdout_name = program.to_string();
    std::thread::spawn(move || {
        let result = read_lines(stdout, |line, kind| {
            let _ = tx.send(StdoutEvent::Line(line, kind));
        });
        if let Err(e) = result {
            let _ = tx.send(StdoutEvent::Failed(format!(
                "{stdout_name} çıktısı okunamadı: {e}"
            )));
        }
    });

    // stderr eşzamanlı okunur ve her durumda günlüğe düşer. Bitişini bildirir:
    // boruyu açık tutan bir süreç varsa akış onu beklemeden biter ve o andan
    // sonra okuduğu satırları yayımlamaz (`live`).
    let live = Arc::new(AtomicBool::new(true));
    let stderr_live = Arc::clone(&live);
    let (stderr_done_tx, stderr_done_rx) = mpsc::channel::<()>();
    std::thread::spawn(move || {
        let _ = read_lines(stderr, |line, _| {
            if stderr_live.load(Ordering::SeqCst) {
                on_stderr(line);
            }
        });
        let _ = stderr_done_tx.send(());
    });

    let drained = drain_stdout(&mut child, program, &rx, on_stdout, drain_grace);
    // stderr'in kalanı günlüğe düşsün; boruyu açık tutan bir süreç varsa
    // tanınan süre kadarı.
    let wait = match &drained {
        Ok((_, exit_at)) => drain_grace.saturating_sub(exit_at.elapsed()),
        Err(_) => drain_grace,
    };
    let _ = stderr_done_rx.recv_timeout(wait);
    // Akış kapandı: boruyu hâlâ açık tutan bir süreçten sonradan gelen stderr
    // satırları günlüğe düşmez.
    live.store(false, Ordering::SeqCst);
    let (status, _) = drained?;
    Ok(StreamOutcome {
        success: status.success(),
        code: status.code(),
    })
}

/// Süreci sonlandırır (yalnız doğrudan alt süreci) ve bitmesini bekler.
fn stop(child: &mut Child) {
    let _ = child.kill();
    process::reap(child);
}

/// Süreç bitene ve stdout tükenene kadar `rx`'ten gelen satırları `on_stdout`'a
/// verir; sürecin durumunu ve bitişin görüldüğü anı döner.
///
/// Süreç bittiği hâlde stdout'u açık tutan bir süreç varsa `grace` beklenir
/// ve vazgeçer. stdout okunamazsa ya da süreç beklenirken hata çıkarsa süreç
/// sonlandırılır (yalnız doğrudan alt süreç) ve hata döner.
fn drain_stdout(
    child: &mut Child,
    program: &str,
    rx: &Receiver<StdoutEvent>,
    mut on_stdout: impl FnMut(String, &'static str),
    grace: Duration,
) -> Result<(ExitStatus, Instant), String> {
    // Süreç bittiğinde (durum, bitişin görüldüğü an).
    let mut exit: Option<(ExitStatus, Instant)> = None;
    loop {
        // Süreç bitti, boruyu tutan bir süreç yüzünden stdout hâlâ açık.
        if let Some((status, at)) = exit {
            if at.elapsed() >= grace {
                return Ok((status, at));
            }
        }
        let wait = match exit {
            Some((_, at)) => grace.saturating_sub(at.elapsed()),
            None => POLL_INTERVAL,
        };
        match rx.recv_timeout(wait) {
            Ok(StdoutEvent::Line(line, kind)) => on_stdout(line, kind),
            // Okuyamıyoruz: süreci arkada bırakma — sonlandır ve bitmesini bekle.
            Ok(StdoutEvent::Failed(e)) => {
                stop(child);
                return Err(e);
            }
            Err(RecvTimeoutError::Timeout) => {}
            // stdout kapandı: beklenen tek şey sürecin bitmesi.
            Err(RecvTimeoutError::Disconnected) => {
                let status = match exit {
                    Some((status, _)) => status,
                    None => child
                        .wait()
                        .map_err(|e| format!("{program} beklenirken hata: {e}"))?,
                };
                return Ok((status, Instant::now()));
            }
        }
        if exit.is_none() {
            match child.try_wait() {
                Ok(Some(status)) => exit = Some((status, Instant::now())),
                Ok(None) => {}
                Err(e) => {
                    stop(child);
                    return Err(format!("{program} beklenirken hata: {e}"));
                }
            }
        }
    }
}

/// `reader`'ı tamponlu okur; tamamlanan her satırı `on_line`'a verir. Dosya
/// sonunda satır sonuna kavuşmamış son satır da verilir.
fn read_lines(
    mut reader: impl Read,
    mut on_line: impl FnMut(String, &'static str),
) -> std::io::Result<()> {
    let mut splitter = LineSplitter::new();
    let mut buf = [0u8; READ_CHUNK_BYTES];
    loop {
        let n = match reader.read(&mut buf) {
            Ok(n) => n,
            // Bir sinyal okumayı böldüyse kaldığı yerden sürer.
            Err(e) if e.kind() == ErrorKind::Interrupted => continue,
            Err(e) => return Err(e),
        };
        if n == 0 {
            break;
        }
        for (line, kind) in splitter.push(&buf[..n]) {
            on_line(line, kind);
        }
    }
    if let Some((line, kind)) = splitter.finish() {
        on_line(line, kind);
    }
    Ok(())
}
```

- [ ] **Step 5: `reap`'i paket içinde kullanıma aç**

`process.rs` — şu satırı:

```rust
fn reap(child: &mut Child) {
```

şununla değiştir (yalnız görünürlük değişir; belge yorumu ve gövde aynı kalır):

```rust
pub(crate) fn reap(child: &mut Child) {
```

- [ ] **Step 6: Linux modülündeki yerel `emit`'i kaldır**

Günlük olayı tek yerde, `process.rs`'te olmalı (Görev 7'nin 9. adımı bunu `grep` ile denetler).

`linux/mod.rs` — şu satırı:

```rust
use crate::process;
```

şununla değiştir:

```rust
use crate::process::{self, emit};
```

Aynı dosyadaki yerel `emit` fonksiyonunu belge yorumuyla birlikte sil:

```rust
/// `update-log` olayıyla arayüze bir satır gönderir (mod.rs içi kullanım için).
fn emit(app: &AppHandle, line: String, kind: &str) {
    use tauri::Emitter;
    let _ = app.emit(
        "update-log",
        serde_json::json!({ "line": line, "kind": kind }),
    );
}
```

Üç çağrısı (`npm_upgrade` içinde) artık `process::emit`'e gider; imza uyumludur (`String`, `impl Into<String>` kabul eder) ve yük aynıdır (`{"line", "kind"}`), çağrılar değişmez.

Run (`src-tauri/` içinde): `grep -rn 'fn emit(\|struct LogLine' src`
Expected: yalnız `process.rs` (iki satır) ve `commands.rs` (iki satır: Windows kopyası, Görev 7'nin 6. adımı kaldırır). `linux/` altında tanım kalmaz.

- [ ] **Step 7: Çağırıcıları yeni dönüş türüne uyarla**

`linux/mod.rs` — `npm_upgrade` içinde (6. adımdan önce satır 306):

```rust
            let args: Vec<&str> = vec!["install", "-g", &pkg];
            let ok = stream::run_and_stream(&app, "npm", &args)?;
```

şununla değiştir:

```rust
            let args: Vec<&str> = vec!["install", "-g", &pkg];
            let ok = stream::run_and_stream(&app, "npm", &args)?.success;
```

`linux/polkit.rs` — `run_helper` içindeki son satır (satır 79):

```rust
    stream::run_and_stream(app, "pkexec", &pkexec_args)
```

şununla değiştir:

```rust
    Ok(stream::run_and_stream(app, "pkexec", &pkexec_args)?.success)
```

`linux/polkit.rs` — `run_npm_helper` içindeki son satır (satır 111):

```rust
    stream::run_and_stream(app, "pkexec", &pkexec_args)
```

şununla değiştir:

```rust
    Ok(stream::run_and_stream(app, "pkexec", &pkexec_args)?.success)
```

- [ ] **Step 8: Testlerin geçtiğini gör**

Run: `cargo test stderr_kind 2>&1 | grep -E "test result|^warning|^error"`
Expected: `test result: ok. 2 passed; 0 failed`.

Run: `cargo test stream:: 2>&1 | grep -E "test result|^warning|^error"`
Expected: `test result: ok. 15 passed; 0 failed` — `drops_empty_and_consecutive_duplicate_lines`, `finish_flushes_line_without_terminator`, `joins_line_split_across_chunks`, `joins_utf8_sequence_split_across_chunks`, `marks_progress_lines`, `read_error_stops_the_child`, `splits_on_newline_and_carriage_return`, `stream_does_not_deadlock_on_large_output`, `stream_does_not_wait_for_grandchild_holding_pipes`, `stream_drops_stderr_written_after_it_returned`, `stream_reports_failure`, `stream_reports_spawn_error`, `stream_returns_lines_and_exit_status`, `strips_control_characters_and_is_lossy_on_invalid_utf8`, `truncates_overlong_lines`. Toplam süre yaklaşık 1 saniyedir (zamanlama testleri üretimdeki 2 saniyelik süreyi kısaltır).

- [ ] **Step 9: Tam suite**

Run: `cargo test 2>&1 | grep -E "test result|^warning|^error"`
Expected: `test result: ok. 79 passed; 0 failed` (62 + 15 + 2); ayrıca bin hedefinde `3 passed` ve doc-test `0 passed`; `warning` ya da `error` satırı yok.

- [ ] **Step 10: Commit**

```bash
git add src-tauri/src/linux/stream.rs src-tauri/src/linux/mod.rs src-tauri/src/linux/polkit.rs src-tauri/src/process.rs
git commit -m "fix(linux): tamponlu akis, eszamanli stderr, surec temizligi"
```

Not (denetleyici, 25.11.2026): bu dalda Görev 4 iki commit'le uygulandı — `dab38de` (ilk sürüm) ve `a9ffb30` (inceleme düzeltmeleri; yalnız `process.rs` ve `stream.rs`). Bu bölümün kodu `a9ffb30` sonrası durumu gösterir. 11–12. adımlar o düzeltme turunun yeniden incelemesinden çıkan kalıntılardır.

- [ ] **Step 11: İnceleme kalıntıları**

Düzeltme turunun yeniden incelemesinde Critical/Important çıkmadı; üç Minor bildirildi. Aynı sınıftaki dördüncü noktayı ve `stderr_kind`'in kaçırdığı üç hata biçimini denetleyici ekledi. Değişiklikler test kodu, bir belge yorumu ve sınıflandırıcı; hangi satırların günlüğe düştüğü değişmez. Hepsi depo dışı bir kopyada sınandı (test sayısı aynı kalır; bozma denemelerinde yeni denetimler düşüyor).

`linux/stream.rs` — test modundaki `stream_with_grace` belge yorumundaki şu satırı (`stream` bu yardımcıyı 5 saniyeyle çağırır; yorum yanlıştı):

```rust
    /// [`stream`] ile aynı; `grace` üretimdeki 2 saniye yerine testte kısadır.
```

şununla değiştir:

```rust
    /// [`stream`] ile aynı; bekleme süresi (`grace`) üretimdeki 2 saniyeden bağımsız seçilir.
```

`linux/stream.rs` — `read_error_stops_the_child` testindeki ve `process.rs` — `scan_times_out_and_kills_slow_command` testindeki şu iki satırı:

```rust
            .args(["-c", "sleep 30"])
```

```rust
        let script = format!("echo $$ > '{}'; sleep 30", pid_file.display());
```

sırasıyla şunlarla değiştir:

```rust
            .args(["-c", "exec sleep 30"])
```

```rust
        let script = format!("echo $$ > '{}'; exec sleep 30", pid_file.display());
```

`exec` neden: bu makinede `sh` (dash) tek komutluk `-c` dizisinde bile komutu alt süreç olarak açıyor. Test `sh`'ı öldürünce `sleep 30` yetim kalıp 30 saniye sürüyor (`process.rs` testinde her koşuda; `stream.rs` testinde yarış, nadiren). `exec` ile `sh` yerini `sleep`'e bırakır: öldürülen süreç uykuda olanın kendisidir. `$$` değişmez, yani PID dosyasına yazılan sayı artık `sleep`'in.

`linux/stream.rs` — `stream_drops_stderr_written_after_it_returned` testinin tamamını (`#[cfg(unix)]` satırından başlar):

```rust
    #[cfg(unix)]
    #[test]
    fn stream_drops_stderr_written_after_it_returned() {
        // Boruyu tutan torun süreç, akış bittikten sonra stderr'e yazar.
        let flag = std::env::temp_dir().join(format!(
            "updateflow-stream-late-{}.flag",
            std::process::id()
        ));
        let _ = std::fs::remove_file(&flag);
        let script = format!(
            "echo erken >&2; (while [ ! -f '{}' ]; do sleep 0.05; done; echo gec >&2) &",
            flag.display()
        );
        let (result, _, stderr) = stream_with_grace(&script, Duration::from_millis(300));
        assert!(result.unwrap().success);
        // Akış bitti; torun şimdi yazıyor. Yazdığı satır günlüğe düşmemeli.
        std::fs::write(&flag, "").unwrap();
        std::thread::sleep(Duration::from_millis(500));
        let _ = std::fs::remove_file(&flag);
        assert_eq!(*stderr.lock().unwrap(), ["erken"]);
    }
```

şununla değiştir (yenilik: torun süreç yazdıktan sonra bir `done` işareti oluşturur; test bu işareti sınırlı süreyle bekler. İşaret gelmezse —yük altında torun henüz yazmamışsa— test artık boş geçmez):

```rust
    #[cfg(unix)]
    #[test]
    fn stream_drops_stderr_written_after_it_returned() {
        // Boruyu tutan torun süreç, akış bittikten sonra stderr'e yazar.
        let dir = std::env::temp_dir();
        let flag = dir.join(format!("updateflow-stream-late-{}.flag", std::process::id()));
        let done = dir.join(format!("updateflow-stream-late-{}.done", std::process::id()));
        let _ = std::fs::remove_file(&flag);
        let _ = std::fs::remove_file(&done);
        let script = format!(
            "echo erken >&2; (while [ ! -f '{}' ]; do sleep 0.05; done; echo gec >&2; touch '{}') &",
            flag.display(),
            done.display()
        );
        let (result, _, stderr) = stream_with_grace(&script, Duration::from_millis(300));
        assert!(result.unwrap().success);
        // Akış bitti; torun şimdi yazıyor. Yazdığı satır günlüğe düşmemeli.
        std::fs::write(&flag, "").unwrap();
        // Denetim: torun gerçekten yazmadıysa (yük, yavaş makine) test boş geçer.
        let deadline = Instant::now() + Duration::from_secs(10);
        while !done.exists() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(20));
        }
        assert!(done.exists(), "torun süreç geç satırı yazmadı");
        std::thread::sleep(Duration::from_millis(500));
        let _ = std::fs::remove_file(&flag);
        let _ = std::fs::remove_file(&done);
        assert_eq!(*stderr.lock().unwrap(), ["erken"]);
    }
```

`process.rs` — `stderr_kind` işlevini belge yorumuyla birlikte:

```rust
/// stderr'e yazılan bir satırın günlük türü. Satır geldiğinde komutun başarılı
/// olup olmayacağı bilinmez: hata gibi görünenler "error", uyarı ve bildirimler
/// "info" sayılır. Kesin kararı süreç bitince çağıran verir.
pub fn stderr_kind(line: &str) -> &'static str {
    let lower = line.to_lowercase();
    let looks_like_error = lower.starts_with("e:")
        || lower.starts_with("err")
        || lower.contains("error")
        || lower.contains("err!")
        || lower.contains("fatal")
        || line.starts_with('✖');
    if looks_like_error {
        "error"
    } else {
        "info"
    }
}
```

şununla değiştir (yeni: kabuğun sinyal ölümü bildirimleri ve dpkg'ın bağımlılık hatası):

```rust
/// stderr'e yazılan bir satırın günlük türü. Satır geldiğinde komutun başarılı
/// olup olmayacağı bilinmez: hata gibi görünenler "error", uyarı ve bildirimler
/// "info" sayılır. Kesin kararı süreç bitince çağıran verir.
pub fn stderr_kind(line: &str) -> &'static str {
    let lower = line.to_lowercase();
    let looks_like_error = lower.starts_with("e:")
        || lower.starts_with("err")
        || lower.contains("error")
        || lower.contains("err!")
        || lower.contains("fatal")
        || lower.contains("killed")
        || lower.contains("segmentation fault")
        || lower.contains("core dumped")
        || lower.contains("dependency problems")
        || line.starts_with('✖');
    if looks_like_error {
        "error"
    } else {
        "info"
    }
}
```

`process.rs` — test modundaki `stderr_kind_marks_error_looking_lines` testinin tamamını:

```rust
    #[test]
    fn stderr_kind_marks_error_looking_lines() {
        assert_eq!(stderr_kind("E: Unable to fetch some archives"), "error");
        assert_eq!(stderr_kind("dpkg: error processing package foo (--install):"), "error");
        assert_eq!(stderr_kind("npm error code EACCES"), "error");
        assert_eq!(stderr_kind("npm ERR! command failed"), "error");
        assert_eq!(stderr_kind("Error executing command as another user: Not authorized"), "error");
        assert_eq!(stderr_kind("error: no snaps refreshed"), "error");
        assert_eq!(stderr_kind("✖ snap kurulu değil."), "error");
    }
```

şununla değiştir:

```rust
    #[test]
    fn stderr_kind_marks_error_looking_lines() {
        assert_eq!(stderr_kind("E: Unable to fetch some archives"), "error");
        assert_eq!(stderr_kind("dpkg: error processing package foo (--install):"), "error");
        assert_eq!(stderr_kind("npm error code EACCES"), "error");
        assert_eq!(stderr_kind("npm ERR! command failed"), "error");
        assert_eq!(stderr_kind("Error executing command as another user: Not authorized"), "error");
        assert_eq!(stderr_kind("error: no snaps refreshed"), "error");
        assert_eq!(stderr_kind("✖ snap kurulu değil."), "error");
        assert_eq!(stderr_kind("Killed"), "error");
        assert_eq!(stderr_kind("Segmentation fault (core dumped)"), "error");
        assert_eq!(
            stderr_kind("dpkg: dependency problems prevent configuration of foo:"),
            "error"
        );
    }
```
Run: `cargo test stream:: 2>&1 | grep -E "test result|^warning|^error"` ve `cargo test process 2>&1 | grep -E "test result|^warning|^error"`
Expected: `test result: ok. 15 passed; 0 failed` ve lib hedefinde `test result: ok. 17 passed; 0 failed` (bin hedefi `0 passed`); yeni test eklenmediği için sayılar değişmez; `warning`/`error` satırı yok.

Run: `sleep 0.5; pgrep -fa '^sleep 30' || echo yok`
Expected: `yok`.

- [ ] **Step 12: Commit (kalıntılar)**

```bash
git add src-tauri/src/linux/stream.rs src-tauri/src/process.rs
git commit -m "test: gec satir denetimi, exec sleep, stderr satir turleri (inceleme kalintilari)"
```

---

### Task 5: Yapılandırılmış Linux güncelleme sonucu

**Files:**
- Modify: `src-tauri/src/linux/polkit.rs` — `use` bloğu (satır 14–16), `helper_path` (satır 21–28), `run_helper` (satır 48–80), `run_npm_helper` (satır 97–102), test modu
- Modify: `src-tauri/src/linux/mod.rs` — `use` bloğu, `apt_upgrade` (satır 114–123), `snap_refresh` (satır 169–177)
- Modify: `src/types.ts` (`SecurityCount`'tan sonra), `src/lib/api.ts` (import bloğu, `aptUpgrade`, `snapRefresh`), `src/store.tsx` (import bloğu, `Store` arayüzündeki `upgradeLinux`, `upgradeLinux` gövdesi, `upgradeAllLinux`)

**Interfaces:**
- Consumes: `StreamOutcome` (Görev 4).
- Produces:
  - Rust: `pub enum UpgradeStatus { Success, Failed, Cancelled }`, `pub struct UpgradeOutcome { pub status: UpgradeStatus, pub message: Option<String> }`, `pub fn outcome_from_exit(outcome: StreamOutcome) -> UpgradeOutcome` (hepsi `linux::polkit` içinde).
  - JSON: `{ "status": "success" | "failed" | "cancelled", "message"?: string }`.
  - Tauri: `apt_upgrade(pkgs) -> UpgradeOutcome`, `snap_refresh(pkgs) -> UpgradeOutcome`.
  - TypeScript: `UpgradeStatus`, `UpgradeOutcome` (`src/types.ts`); `api.aptUpgrade` ve `api.snapRefresh`: `(pkgs: string[]) => Promise<UpgradeOutcome>`; `store.upgradeLinux(...): Promise<UpgradeOutcome | null>`.
  - `helper_path()` artık `Result<String, String>` döner; helper kurulu değilse hata mesajı AppImage/.deb durumunu açıklar.

- [ ] **Step 1: Başarısız testleri yaz**

`linux/polkit.rs` test modunun kapanış küme parantezinden önce ekle:

```rust
    use super::super::stream::StreamOutcome;

    #[test]
    fn exit_zero_is_success() {
        let o = outcome_from_exit(StreamOutcome {
            success: true,
            code: Some(0),
        });
        assert_eq!(o.status, UpgradeStatus::Success);
        assert!(o.message.is_none());
    }

    #[test]
    fn dismissed_auth_is_cancelled() {
        // man pkexec: 126 = kullanıcı kimlik doğrulama diyaloğunu kapattı.
        let o = outcome_from_exit(StreamOutcome {
            success: false,
            code: Some(126),
        });
        assert_eq!(o.status, UpgradeStatus::Cancelled);
        assert!(o.message.unwrap().contains("kapatıldı"));
    }

    #[test]
    fn not_authorized_is_cancelled() {
        // man pkexec: 127 = yetki verilmedi ya da kimlik doğrulama yapılamadı.
        let o = outcome_from_exit(StreamOutcome {
            success: false,
            code: Some(127),
        });
        assert_eq!(o.status, UpgradeStatus::Cancelled);
    }

    #[test]
    fn other_exit_codes_are_failed() {
        let o = outcome_from_exit(StreamOutcome {
            success: false,
            code: Some(100),
        });
        assert_eq!(o.status, UpgradeStatus::Failed);
        assert!(o.message.unwrap().contains("100"));
        let killed = outcome_from_exit(StreamOutcome {
            success: false,
            code: None,
        });
        assert_eq!(killed.status, UpgradeStatus::Failed);
    }

    #[test]
    fn outcome_serializes_in_camel_case() {
        let cancelled = UpgradeOutcome {
            status: UpgradeStatus::Cancelled,
            message: Some("x".into()),
        };
        assert_eq!(
            serde_json::to_string(&cancelled).unwrap(),
            r#"{"status":"cancelled","message":"x"}"#
        );
        let ok = UpgradeOutcome {
            status: UpgradeStatus::Success,
            message: None,
        };
        assert_eq!(serde_json::to_string(&ok).unwrap(), r#"{"status":"success"}"#);
    }
```

- [ ] **Step 2: Derleme hatasını gör**

Run: `cargo test polkit:: 2>&1 | tail -12`
Expected: derleme hatası — `cannot find function outcome_from_exit in this scope`.

- [ ] **Step 3: Sonuç türlerini ve eşlemeyi ekle**

`linux/polkit.rs` — `use` bloğunu değiştir:

```rust
use serde::Serialize;
use tauri::AppHandle;

use super::stream::{self, StreamOutcome};
```

`is_valid_npm_spec` fonksiyonundan sonra ekle:

```rust
/// Yetkili güncelleme komutunun sonucu (arayüze dönen yapı).
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpgradeOutcome {
    pub status: UpgradeStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

/// `success` (bitti), `failed` (hata ile bitti), `cancelled` (başlatılmadı).
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum UpgradeStatus {
    Success,
    Failed,
    Cancelled,
}

// pkexec çıkış kodları (man pkexec): 126 = kimlik doğrulama diyaloğu
// kapatıldı, 127 = yetki verilmedi ya da kimlik doğrulama yapılamadı.
const PKEXEC_DISMISSED: i32 = 126;
const PKEXEC_NOT_AUTHORIZED: i32 = 127;

/// pkexec sürecinin sonucunu kullanıcıya gösterilecek sonuca çevirir.
pub fn outcome_from_exit(outcome: StreamOutcome) -> UpgradeOutcome {
    if outcome.success {
        return UpgradeOutcome {
            status: UpgradeStatus::Success,
            message: None,
        };
    }
    let (status, message) = match outcome.code {
        Some(PKEXEC_DISMISSED) => (
            UpgradeStatus::Cancelled,
            "Şifre diyaloğu kapatıldı; güncelleme başlatılmadı.".to_string(),
        ),
        Some(PKEXEC_NOT_AUTHORIZED) => (
            UpgradeStatus::Cancelled,
            "Yetki verilmedi ya da kimlik doğrulama yapılamadı; güncelleme başlatılmadı."
                .to_string(),
        ),
        code => (
            UpgradeStatus::Failed,
            format!(
                "Güncelleme hata ile sonlandı (çıkış kodu {}).",
                code.map(|c| c.to_string()).unwrap_or_else(|| "bilinmiyor".to_string())
            ),
        ),
    };
    UpgradeOutcome {
        status,
        message: Some(message),
    }
}
```

- [ ] **Step 4: Testlerin geçtiğini gör**

Run: `cargo test polkit:: 2>&1 | tail -18`
Expected: `test result: ok. 9 passed; 0 failed` (4 eski + 5 yeni).

- [ ] **Step 5: Helper yolunu ve `run_helper`'ı güncelle**

`linux/polkit.rs` — `helper_path` fonksiyonunun tamamını şununla değiştir:

```rust
/// Helper script'in yolunu döner. Kurulu değilse (.deb ile kurulmamışsa,
/// ör. AppImage) yetkili güncelleme yapılamaz — bunu açıkça söyle.
///
/// Geliştirme modunda (cargo run / tauri dev) helper /usr/share altında
/// olmayabilir; `UPDATEFLOW_HELPER` ortam değişkeni kaynak ağaçtaki betiğe
/// yönlendirme yapar. Bu anahtar yalnız debug derlemelerinde okunur.
fn helper_path() -> Result<String, String> {
    #[cfg(debug_assertions)]
    if let Ok(path) = std::env::var("UPDATEFLOW_HELPER") {
        if !path.is_empty() {
            return Ok(path);
        }
    }
    if std::path::Path::new(HELPER_PATH).exists() {
        return Ok(HELPER_PATH.to_string());
    }
    Err(
        "Bu kurulum yetkili güncelleme yapamaz: updateflow-helper kurulu değil. \
         Sistem paketlerini güncellemek için UpdateFlow'u .deb paketiyle kurun."
            .to_string(),
    )
}
```

`run_helper` fonksiyonunun tamamını şununla değiştir (işlevin üstündeki belge yorumu aynen kalır; blok `pub fn` satırından başlar):

```rust
pub fn run_helper(
    app: &AppHandle,
    action: &str,
    pkgs: &[String],
) -> Result<UpgradeOutcome, String> {
    // Paket adlarını doğrula — komut satırı enjeksiyonuna karşı.
    for p in pkgs {
        if !is_valid_pkg(p) {
            return Err(format!("Geçersiz paket adı reddedildi: {p}"));
        }
    }

    let path = helper_path()?;

    // pkexec <helper> <action> [paket…]
    // pkexec'in kendisi yardımcı programı çalıştırır; helper çıktısı pkexec'in
    // stdout'undan akar.
    let mut pkexec_args: Vec<&str> = vec![path.as_str(), action];
    pkexec_args.extend(pkgs.iter().map(String::as_str));

    let outcome = stream::run_and_stream(app, "pkexec", &pkexec_args)?;
    Ok(outcome_from_exit(outcome))
}
```

`run_npm_helper` içindeki şu bloğu:

```rust
    let path = helper_path();
    if !std::path::Path::new(&path).exists() {
        return Err(format!(
            "Helper script bulunamadı: {path}. Uygulamanın .deb ile kurulu olduğundan emin olun."
        ));
    }
```

şununla değiştir:

```rust
    let path = helper_path()?;
```

- [ ] **Step 6: Linux komutlarını yeni türe geçir**

`linux/mod.rs` — `use self::npm::{parse_npm_outdated, NpmPackage};` satırından sonra ekle:

```rust
use self::polkit::UpgradeOutcome;
```

`apt_upgrade` fonksiyonunu şununla değiştir:

```rust
/// apt paketlerini root olarak günceller. pkexec ile helper script çağrılır.
/// `pkgs` boşsa `apt-get upgrade` (tümü) çalışır.
#[tauri::command]
pub async fn apt_upgrade(app: AppHandle, pkgs: Vec<String>) -> Result<UpgradeOutcome, String> {
    tauri::async_runtime::spawn_blocking(move || polkit::run_helper(&app, "apt-upgrade", &pkgs))
        .await
        .map_err(|e| e.to_string())?
}
```

`snap_refresh` fonksiyonunu şununla değiştir:

```rust
/// snap paketlerini root olarak günceller. pkexec ile helper çağrılır.
#[tauri::command]
pub async fn snap_refresh(app: AppHandle, pkgs: Vec<String>) -> Result<UpgradeOutcome, String> {
    tauri::async_runtime::spawn_blocking(move || polkit::run_helper(&app, "snap-refresh", &pkgs))
        .await
        .map_err(|e| e.to_string())?
}
```

Run: `cargo test 2>&1 | grep -E "test result|^warning|^error"`
Expected: `test result: ok. 84 passed; 0 failed` (79 + 5).

- [ ] **Step 7: Frontend tiplerini ve API'yi uyarla**

`src/types.ts` — `SecurityCount` arayüzünden sonra ekle:

```ts
/** Yetkili Linux güncellemesinin sonucu. */
export type UpgradeStatus = "success" | "failed" | "cancelled";

export interface UpgradeOutcome {
  status: UpgradeStatus;
  message?: string;
}
```

`src/lib/api.ts` — import listesinde `SkipEntry,` satırından sonra ekle:

```ts
  UpgradeOutcome,
```

`aptUpgrade` ve `snapRefresh` tanımlarını (birer belge yorumu satırıyla birlikte) şununla değiştir:

```ts
  /** Boş liste → `apt upgrade` (tümü). pkexec ile şifre diyaloğu açar. */
  aptUpgrade: (pkgs: string[]) => invoke<UpgradeOutcome>("apt_upgrade", { pkgs }),
```

```ts
  /** Boş liste → `snap refresh` (tümü). pkexec ile şifre diyaloğu açar. */
  snapRefresh: (pkgs: string[]) => invoke<UpgradeOutcome>("snap_refresh", { pkgs }),
```

- [ ] **Step 8: Store'u dürüst sonuçlara geçir**

`src/store.tsx` — tip import listesinde `SystemInfo,` satırından sonra ekle:

```ts
  UpgradeOutcome,
```

`Store` arayüzündeki `upgradeLinux` tanımını şununla değiştir:

```ts
  /** Linux tek kaynak güncelleme (apt/snap/npm). privilege root ise pkexec.
   *  İşlem başlatılamadıysa null döner. */
  upgradeLinux: (
    source: "apt" | "snap" | "npm",
    pkgs: string[],
    privilege: LinuxPrivilege,
  ) => Promise<UpgradeOutcome | null>;
```

`upgradeLinux` fonksiyonunun tamamını (`const upgradeLinux = useCallback(` ile `[pushLog, refreshApt, refreshLinuxApps, refreshSnap, refreshNpm],` + `);` dahil) şununla değiştir:

```ts
  const upgradeLinux = useCallback(
    async (
      source: "apt" | "snap" | "npm",
      pkgs: string[],
      privilege: LinuxPrivilege,
    ): Promise<UpgradeOutcome | null> => {
      if (upgradingRef.current) return null;
      upgradingRef.current = true;
      setUpgrading(true);
      setBusyIds(new Set(pkgs.length ? pkgs : ["__all__"]));
      const label = source;
      pushLog(
        pkgs.length === 0
          ? `▶ ${label}: tüm paketler güncelleniyor${privilege === "root" ? " (şifre gerekli)…" : "…"}`
          : `▶ ${label}: ${pkgs.join(", ")}${privilege === "root" ? " (şifre gerekli)" : ""}`,
        "info",
      );
      let result: UpgradeOutcome | null = null;
      try {
        const outcome: UpgradeOutcome =
          source === "apt"
            ? await api.aptUpgrade(pkgs)
            : source === "snap"
              ? await api.snapRefresh(pkgs)
              : { status: (await api.npmUpgrade(pkgs)) ? "success" : "failed" };
        // Günlük gerçeği yazar: iptal "tamamlandı" diye gösterilmez.
        if (outcome.status === "success") {
          pushLog(`✔ ${label} güncelleme tamamlandı.`, "done");
        } else if (outcome.status === "cancelled") {
          pushLog(`⏹ ${label}: ${outcome.message ?? "güncelleme iptal edildi."}`, "info");
        } else {
          pushLog(`✖ ${label}: ${outcome.message ?? "güncelleme hata ile sonlandı."}`, "error");
        }
        result = outcome;
      } catch (e) {
        pushLog(`✖ ${label} hatası: ${errText(e)}`, "error");
      } finally {
        upgradingRef.current = false;
        setUpgrading(false);
        setBusyIds(new Set());
        // İlgili kaynağı yeniden tara.
        if (source === "apt") {
          refreshApt().catch(() => {});
          refreshLinuxApps().catch(() => {});
        } else if (source === "snap") refreshSnap().catch(() => {});
        else refreshNpm().catch(() => {});
      }
      return result;
    },
    [pushLog, refreshApt, refreshLinuxApps, refreshSnap, refreshNpm],
  );
```

`upgradeAllLinux` fonksiyonunun tamamını şununla değiştir:

```ts
  const upgradeAllLinux = useCallback(async () => {
    if (upgradingRef.current) return;
    const doNpm = npm && npm.length > 0;
    const doApt = apt && apt.length > 0;
    const doSnap = snap && snap.length > 0;

    if (doNpm) await upgradeLinux("npm", [], "user");
    // Bir adım hata ile bittiğinde ya da şifre diyaloğu kapatıldığında zincir
    // durur: sonraki kaynak için yeniden şifre sorulmaz.
    if (doApt) {
      const r = await upgradeLinux("apt", [], "root");
      if (r && r.status !== "success") return;
    }
    if (doSnap) await upgradeLinux("snap", [], "root");
  }, [npm, apt, snap, upgradeLinux]);
```

- [ ] **Step 9: Frontend derlemesi**

Run: `cd /home/gokay/Desktop/Update-flow && npm run build 2>&1 | tail -6`
Expected: `tsc` hatasız, `built in` satırı.

- [ ] **Step 10: Commit**

```bash
git add src-tauri/src/linux/polkit.rs src-tauri/src/linux/mod.rs src/types.ts src/lib/api.ts src/store.tsx
git commit -m "feat(linux): yapilandirilmis guncelleme sonucu (success/failed/cancelled)"
```

Not (denetleyici, 25.11.2026): Görev 5 bu dalda `8fd7b81` ile uygulandı (Görev 4 kalıntıları ayrı commit'te: `96edd13`); `run_helper`'ın belge yorumu yerinde bırakıldı. 11–12. adımlar incelemenin (Onaylandı; Critical/Important yok) Minor bulgularından alınan kalıntılardır.

- [ ] **Step 11: İnceleme kalıntıları**

İnceleme üç küçük nokta bildirdi: (1) `PKEXEC_*` eşlemesi, helper betiğinin 126 ya da 127 ile hiç çıkmadığı varsayımına dayanıyor ama bu yazılı değil; (2) `UPDATEFLOW_HELPER` kılma yolu (yalnız debug derlemelerinde) varlık denetimi olmadan pkexec'e veriliyordu — eski kod burada net bir "bulunamadı" hatası veriyordu; (3) `run_helper`'ın belge yorumu dönüş değerini anlatmıyor, `helper_path`'in yorumunda plandan kopyalanmış bir talimat cümlesi kalmış. İkincisini test edilebilir kılmak için `helper_path` saf bir eke ayrılır; böylece "helper kurulu değil" hatasının da testi olur. Hepsi depo dışı bir kopyada sınandı (lib 92 → 94; bozma denemelerinde iki yeni test de düşüyor; release profili uyarısız derleniyor). Bu adımlar Görev 7'den sonra uygulanır: `polkit.rs`'in ilgili bölümlerine Görev 6 ve 7 dokunmaz.

`linux/polkit.rs` — `helper_path` fonksiyonunu belge yorumuyla birlikte:

```rust
/// Helper script'in yolunu döner. Kurulu değilse (.deb ile kurulmamışsa,
/// ör. AppImage) yetkili güncelleme yapılamaz — bunu açıkça söyle.
///
/// Geliştirme modunda (cargo run / tauri dev) helper /usr/share altında
/// olmayabilir; `UPDATEFLOW_HELPER` ortam değişkeni kaynak ağaçtaki betiğe
/// yönlendirme yapar. Bu anahtar yalnız debug derlemelerinde okunur.
fn helper_path() -> Result<String, String> {
    #[cfg(debug_assertions)]
    if let Ok(path) = std::env::var("UPDATEFLOW_HELPER") {
        if !path.is_empty() {
            return Ok(path);
        }
    }
    if std::path::Path::new(HELPER_PATH).exists() {
        return Ok(HELPER_PATH.to_string());
    }
    Err(
        "Bu kurulum yetkili güncelleme yapamaz: updateflow-helper kurulu değil. \
         Sistem paketlerini güncellemek için UpdateFlow'u .deb paketiyle kurun."
            .to_string(),
    )
}
```

şununla değiştir:

```rust
/// Helper script'in yolunu döner. Kurulu değilse (.deb ile kurulmamışsa,
/// ör. AppImage) yetkili güncelleme yapılamaz; dönen hata bunu açıkça söyler.
///
/// Geliştirme modunda (cargo run / tauri dev) helper /usr/share altında
/// olmayabilir; `UPDATEFLOW_HELPER` ortam değişkeni kaynak ağaçtaki betiğe
/// yönlendirme yapar. Bu anahtar yalnız debug derlemelerinde okunur ve yalnız
/// varolan bir yolu kabul eder: yanlış yol pkexec'e iletilmez, hata döner.
fn helper_path() -> Result<String, String> {
    #[cfg(debug_assertions)]
    let override_path = std::env::var("UPDATEFLOW_HELPER").ok();
    #[cfg(not(debug_assertions))]
    let override_path: Option<String> = None;
    resolve_helper_path(
        override_path.as_deref(),
        std::path::Path::new(HELPER_PATH).exists(),
    )
}

/// [`helper_path`]'in saf eki: `override_path` boş değilse ve dosya varsa o
/// yol döner; kılma yoksa (ya da boşsa) kurulu helper; o da yoksa hata.
/// Yanlış kılma yolu sessizce kurulu helpere düşmez, hatası açık söylenir.
fn resolve_helper_path(override_path: Option<&str>, installed: bool) -> Result<String, String> {
    if let Some(path) = override_path.filter(|path| !path.is_empty()) {
        if std::path::Path::new(path).exists() {
            return Ok(path.to_string());
        }
        return Err(format!(
            "UPDATEFLOW_HELPER ile verilen helper betiği bulunamadı: {path}"
        ));
    }
    if installed {
        return Ok(HELPER_PATH.to_string());
    }
    Err(
        "Bu kurulum yetkili güncelleme yapamaz: updateflow-helper kurulu değil. \
         Sistem paketlerini güncellemek için UpdateFlow'u .deb paketiyle kurun."
            .to_string(),
    )
}
```

`linux/polkit.rs` — şu iki yorum satırını:

```rust
// pkexec çıkış kodları (man pkexec): 126 = kimlik doğrulama diyaloğu
// kapatıldı, 127 = yetki verilmedi ya da kimlik doğrulama yapılamadı.
```

şununla değiştir:

```rust
// pkexec çıkış kodları (man pkexec): 126 = kimlik doğrulama diyaloğu
// kapatıldı, 127 = yetki verilmedi ya da kimlik doğrulama yapılamadı.
// Not: pkexec, çalıştırdığı programın çıkış kodunu olduğu gibi döndürür.
// Bu eşleme, helper betiğinin 126 ya da 127 ile hiç çıkmadığı varsayımına
// dayanır; betiğe böyle bir çıkış kodu eklenirse burası da değişmelidir.
```

`linux/polkit.rs` — `run_helper` üzerindeki belge yorumunu:

```rust
/// Helper script'i pkexec ile root olarak çalıştırır ve çıktıyı arayüze akıtır.
///
/// - `action`: helper alt komutu (`"apt-upgrade"` veya `"snap-refresh"`)
/// - `pkgs`: güncellenecek paket adları; boşsa "tümü" anlamına gelir
///
/// Paket adları doğrulanır; güvenli olmayan bir ad varsa işlem reddedilir.
```

şununla değiştir:

```rust
/// Helper script'i pkexec ile root olarak çalıştırır ve çıktıyı arayüze akıtır.
///
/// - `action`: helper alt komutu (`"apt-upgrade"` veya `"snap-refresh"`)
/// - `pkgs`: güncellenecek paket adları; boşsa "tümü" anlamına gelir
///
/// Paket adları doğrulanır; güvenli olmayan bir ad varsa işlem reddedilir.
///
/// `Ok` dönmesi başarı anlamına gelmez: sonucu `status` alanı söyler
/// (`Success`, `Failed` ya da `Cancelled`). `Err` yalnız güncellemenin hiç
/// başlatılamadığı durumlardır (geçersiz paket adı, helper kurulu değil,
/// pkexec başlatılamadı).
```

`linux/polkit.rs` — test modunun kapanış küme parantezinden önce ekle:

```rust
    #[test]
    fn helper_path_reports_missing_installed_helper() {
        // AppImage durumu: helper kurulu değil, kılma yok.
        let err = resolve_helper_path(None, false).unwrap_err();
        assert!(err.contains("kurulu değil"), "{err}");
        // Kuruluysa bilinen yol döner.
        assert_eq!(resolve_helper_path(None, true).unwrap(), HELPER_PATH);
    }

    #[test]
    fn helper_path_rejects_missing_override() {
        // Yanlış ya da eski UPDATEFLOW_HELPER yolu pkexec'e iletilmez.
        let err = resolve_helper_path(Some("/olmayan-dizin/updateflow-helper"), true)
            .unwrap_err();
        assert!(err.contains("bulunamadı"), "{err}");
        // Boş kılma yok sayılır: kurulu helper kullanılır.
        assert_eq!(resolve_helper_path(Some(""), true).unwrap(), HELPER_PATH);
        // Varolan kılma yolu kurulu helpere yeğlenir.
        let existing = std::env::temp_dir().join(format!(
            "updateflow-helper-path-{}.sh",
            std::process::id()
        ));
        std::fs::write(&existing, "#!/bin/bash\n").unwrap();
        let got = resolve_helper_path(existing.to_str(), true);
        let _ = std::fs::remove_file(&existing);
        assert_eq!(got.unwrap(), existing.to_str().unwrap());
    }
```
Run: `cargo test polkit:: 2>&1 | grep -E "test result|^warning|^error"` ve `cargo test 2>&1 | grep -E "test result|^warning|^error"`
Expected: `test result: ok. 13 passed; 0 failed` (9 + Görev 6'nın 2 testi + 2) ve lib hedefinde `test result: ok. 94 passed; 0 failed` (Görev 7 sonrası 92 + 2); bin hedefinde `3 passed`; `warning` ya da `error` satırı yok.

- [ ] **Step 12: Commit (kalıntılar)**

```bash
git add src-tauri/src/linux/polkit.rs
git commit -m "fix(linux): gecersiz UPDATEFLOW_HELPER yolunda acik hata; pkexec eslestirme notu; belge yorumlari"
```

---

### Task 6: Güvenlik sertleştirmesi — argümanlar ve helper

**Files:**
- Modify: `src-tauri/src/linux/polkit.rs` — `is_valid_pkg` ve test modu
- Modify: `src-tauri/resources/updateflow-helper` — başlık yorumu, `apt-upgrade` ve `snap-refresh` dalları
- Modify: `src-tauri/src/winget.rs` — `is_valid_winget_id` ve test modu
- Modify: `src-tauri/src/commands.rs` — `use crate::winget::...` satırı, `winget_pin_add`, `winget_pin_remove`, `winget_upgrade`

**Interfaces:**
- Consumes: yok.
- Produces: `pub fn is_valid_winget_id(id: &str) -> bool` (`winget` modülünde; Görev 7 kullanır). `is_valid_pkg` artık `-` ile başlayan adları reddeder; dış imzası değişmez.

- [ ] **Step 1: Başarısız testleri yaz**

`linux/polkit.rs` test modunun kapanış küme parantezinden önce ekle:

```rust
    #[test]
    fn leading_dash_is_rejected() {
        // "-" ile başlayan ad apt/snap tarafından seçenek sanılır.
        assert!(!is_valid_pkg("--purge"));
        assert!(!is_valid_pkg("-rf"));
        assert!(!is_valid_pkg("-"));
        assert!(is_valid_pkg("libgtk-3-0t64"));
        assert!(is_valid_pkg("linux-firmware-amd-graphics"));
    }

    /// Gerçek helper betiğini sahte `apt-get` ile çalıştırır: paket adları `--`
    /// ayırıcısından sonra iletilir, `-` ile başlayan ad hiç iletilmez.
    #[cfg(target_os = "linux")]
    #[test]
    fn helper_passes_packages_after_separator() {
        use std::os::unix::fs::PermissionsExt;

        let dir = std::env::temp_dir().join(format!("updateflow-helper-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let log = dir.join("apt-get-args.log");

        // Sahte apt-get: aldığı argümanları dosyaya yazar.
        let fake = format!("#!/bin/sh\nprintf '%s\\n' \"$@\" >> {}\n", log.display());
        let fake_path = dir.join("apt-get");
        std::fs::write(&fake_path, fake).unwrap();
        std::fs::set_permissions(&fake_path, std::fs::Permissions::from_mode(0o755)).unwrap();

        let helper =
            std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("resources/updateflow-helper");
        let path_env = format!(
            "{}:{}",
            dir.display(),
            std::env::var("PATH").unwrap_or_default()
        );
        let run = |pkg: &str| {
            std::process::Command::new("bash")
                .arg(&helper)
                .args(["apt-upgrade", pkg])
                .env("PATH", &path_env)
                .output()
                .unwrap()
        };

        let ok = run("linux-firmware-amd-graphics");
        assert!(
            ok.status.success(),
            "helper başarılı olmalı: {}",
            String::from_utf8_lossy(&ok.stderr)
        );
        let args = std::fs::read_to_string(&log).unwrap();
        assert!(
            args.contains("--\nlinux-firmware-amd-graphics"),
            "argümanlar: {args}"
        );

        let _ = std::fs::remove_file(&log);
        let rejected = run("--purge");
        assert_eq!(rejected.status.code(), Some(2));
        assert!(!log.exists(), "reddedilen paket apt-get'e iletilmemeli");

        let _ = std::fs::remove_dir_all(&dir);
    }
```

`winget.rs` test modunun kapanış küme parantezinden önce ekle:

```rust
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
```

- [ ] **Step 2: Başarısız olduklarını gör**

Run: `cargo test 2>&1 | tail -15`
Expected: derleme hatası — `cannot find function is_valid_winget_id in this scope`.

- [ ] **Step 3: `is_valid_pkg`'i sıkılaştır**

`linux/polkit.rs` — `is_valid_pkg` fonksiyonunu şununla değiştir:

```rust
/// Bir paket adının güvenli olduğunu doğrular. Komut satırı argümanı
/// enjeksiyonunu önler: ad boş olamaz, `-` ile başlayamaz (yoksa apt/snap
/// onu seçenek sanır) ve yalnız harf, rakam, nokta, alt çizgi, tire, artı
/// içerebilir.
fn is_valid_pkg(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('-')
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | '+'))
}
```

- [ ] **Step 4: `is_valid_winget_id` ekle**

`winget.rs` — `#[cfg(test)]` satırından önce ekle:

```rust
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
```

- [ ] **Step 5: Helper betiğine `--` ayırıcısı ve red kuralını ekle**

`src-tauri/resources/updateflow-helper` — başlık yorumundaki şu iki satırı:

```bash
#   - Paket adları Rust tarafında regex ile doğrulanır (^[a-zA-Z0-9._+-]+$;
#     npm belirtimleri için @ ve / da kabul edilir).
```

şununla değiştir:

```bash
#   - Paket adları Rust tarafında doğrulanır: '-' ile başlamaz, yalnız
#     [a-zA-Z0-9._+-] içerir (npm belirtimleri için @ ve / da kabul edilir).
#     Betik aynı kuralı kendisi de uygular (savunma derinliği).
#   - Paket adları her komuta "--" ayırıcısından sonra geçirilir; hiçbir ad
#     seçenek olarak okunamaz.
```

`apt-upgrade)` dalını (`  apt-upgrade)` satırından `;;` satırına kadar) şununla değiştir:

```bash
  apt-upgrade)
    # Paket adları '-' ile başlayamaz; aksi halde apt onu seçenek sanır.
    for pkg in "$@"; do
      case "$pkg" in
        -*) echo "✖ Geçersiz paket adı: $pkg" >&2; exit 2 ;;
      esac
    done

    # Önce paket listesini güncelle, sonra yükselt.
    echo "▶ Paket listesi güncelleniyor (apt update)…"
    apt-get update

    if [ "$#" -gt 0 ]; then
      echo "▶ Paketler yükseltiliyor: $*"
      # --only-upgrade: yeni paket kurulmasını engeller, yalnızca mevcut
      # paketleri yükseltir. Daha güvenli ve öngörülebilir.
      # "--" ayırıcısı: paket adları hiçbir zaman seçenek olarak okunmaz.
      apt-get install -y --only-upgrade --no-install-recommends -- "$@"
    else
      echo "▶ Tüm paketler yükseltiliyor (apt upgrade)…"
      apt-get upgrade -y --no-install-recommends
    fi

    # Artık gerekmez paketleri temizle (opsiyonel, sessiz).
    apt-get autoremove -y --quiet 2>/dev/null || true
    echo "✔ apt güncelleme tamamlandı."
    ;;
```

`snap-refresh)` dalını (`  snap-refresh)` satırından `;;` satırına kadar) şununla değiştir:

```bash
  snap-refresh)
    for pkg in "$@"; do
      case "$pkg" in
        -*) echo "✖ Geçersiz paket adı: $pkg" >&2; exit 2 ;;
      esac
    done
    if ! command -v snap >/dev/null 2>&1; then
      echo "✖ snap kurulu değil." >&2
      exit 1
    fi
    if [ "$#" -gt 0 ]; then
      echo "▶ Snap'ler yenileniyor: $*"
      snap refresh -- "$@"
    else
      echo "▶ Tüm snap'ler yenileniyor…"
      snap refresh
    fi
    echo "✔ snap yenileme tamamlandı."
    ;;
```

- [ ] **Step 6: Testleri çalıştır**

Run: `bash -n src-tauri/resources/updateflow-helper && cargo test 2>&1 | grep -E "test result|^warning|^error"`
Expected: `bash -n` çıktı vermez; `test result: ok. 88 passed; 0 failed` (84 + `leading_dash_is_rejected`, `helper_passes_packages_after_separator`, `winget_id_accepts_normal_ids`, `winget_id_rejects_option_like_or_malformed_ids`).

- [ ] **Step 7: Windows komutlarında kimlik doğrulamasını kullan**

`commands.rs` — `use crate::winget::{ ... };` satırını şununla değiştir:

```rust
use crate::winget::{
    clean_log_line, extract_percent, is_valid_winget_id, parse_pin_list, parse_upgrade_table,
    WingetPackage,
};
```

`winget_pin_add` içinde, `tauri::async_runtime::spawn_blocking` satırından önce ekle:

```rust
    if !is_valid_winget_id(&id) {
        return Err(format!("Geçersiz paket kimliği reddedildi: {id}"));
    }
```

`winget_pin_remove` içinde, `tauri::async_runtime::spawn_blocking` satırından önce aynı bloğu ekle.

`winget_upgrade` içinde, `spawn_blocking(move || {` satırından hemen sonra ekle:

```rust
        for id in &ids {
            if !is_valid_winget_id(id) {
                return Err(format!("Geçersiz paket kimliği reddedildi: {id}"));
            }
        }
```

Run: `cargo build 2>&1 | tail -6`
Expected: `Finished`, uyarı yok. (Not, denetleyici: `commands.rs` bu noktada Linux'ta da derlenir — modül Görev 7'nin 8. adımına kadar `#[cfg(windows)]` ile kapatılmaz; yani bu derleme yeni kodu gerçekten denetler. Windows'a özgü çalışma zamanı davranışını yine CI doğrular.)

- [ ] **Step 8: Commit**

```bash
git add src-tauri/src/linux/polkit.rs src-tauri/resources/updateflow-helper src-tauri/src/winget.rs src-tauri/src/commands.rs
git commit -m "security: helper -- ayirici, tire ile baslayan arguman reddi, winget kimlik dogrulamasi"
```

---

### Task 7: Platform başına tek komut kaydı, tray, tek örnek, Windows akışı

**Files:**
- Modify: `src-tauri/src/winget.rs` — `is_failed_scan` ve test modu
- Modify: `src-tauri/src/powershell.rs` (dosyanın tamamı)
- Modify: `src-tauri/src/commands.rs` — `use` blokları, `LogLine` tanımı, `emit` fonksiyonu, `winget_version`, `winget_pin_list`, `list_upgrades_blocking`, `stream_winget`, `winget_upgrade`
- Modify: `src-tauri/src/lib.rs` (dosyanın tamamı)
- Modify: `src-tauri/src/process.rs` (`require_success` üzerine Windows'a özgü bir `cfg_attr`)
- Modify: `src-tauri/Cargo.toml:15-21`

**Interfaces:**
- Consumes: `process::{emit, failure_message, hidden_command, run_scan, active_ops, OpGuard, SCAN_TIMEOUT}` (Görev 2), `stderr_kind` (Görev 4), `is_valid_winget_id` (Görev 6).
- Produces:
  - `pub fn is_failed_scan(success: bool, stderr: &str, parsed_count: usize) -> bool` (`winget` modülünde).
  - `hidden_command` artık `crate::process` içinde; `crate::powershell::hidden_command` kaldırılır.
  - Tauri komutu `exit_app` (argümansız; uygulamayı kapatır).
  - `"close-requested"` olayı (yüksüz): bir güncelleme sürerken pencere kapatılmak istenince arka uçtan arayüze yollanır. Arayüz tarafı (onay diyaloğu) D2 planındadır.
  - `commands` ve `powershell` modülleri yalnız Windows'ta derlenir.
  - `winget_version` ve `winget_pin_list` de zaman aşımılı taramaya geçer (`run_scan`, `SCAN_TIMEOUT`; spec D3.3 bunları sayar).

- [ ] **Step 1: Başarısız testleri yaz**

`winget.rs` test modunun kapanış küme parantezinden önce ekle:

```rust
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
```

- [ ] **Step 2: Derleme hatasını gör**

Run: `cargo test winget:: 2>&1 | tail -12`
Expected: derleme hatası — `cannot find function is_failed_scan in this scope`.

- [ ] **Step 3: `is_failed_scan` ekle**

`winget.rs` — `is_valid_winget_id` fonksiyonundan sonra ekle:

```rust
/// Liste taramasının başarısız sayılıp sayılmayacağı.
///
/// winget "güncelleme yok" durumunda sürümüne göre sıfır olmayan çıkış kodu
/// verebilir. Bu yüzden tarama yalnız stderr'e hata yazılmış ve hiç paket
/// çözümlenememişse başarısız sayılır; kısmi sonuç varsa elde olan kullanılır.
pub fn is_failed_scan(success: bool, stderr: &str, parsed_count: usize) -> bool {
    !success && parsed_count == 0 && !stderr.trim().is_empty()
}
```

- [ ] **Step 4: Testlerin geçtiğini gör**

Run: `cargo test winget:: 2>&1 | tail -22`
Expected: `test result: ok. 16 passed; 0 failed` (10 eski + 2 kimlik + 4 tarama).

- [ ] **Step 5: `powershell.rs`'i zaman aşımılı taramaya geçir**

`powershell.rs` dosyasının tamamını şununla değiştir:

```rust
/// PowerShell betiği çalıştırır ve stdout'u UTF-8 olarak döndürür.
/// Türkçe sistemlerde kod sayfası sorunlarını önlemek için çıktı
/// kodlaması betik başında UTF-8'e zorlanır. Tarama zaman aşımı geçerlidir
/// (`crate::process::SCAN_TIMEOUT`).
pub fn run_powershell(script: &str) -> Result<String, String> {
    let full = format!(
        "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $ProgressPreference='SilentlyContinue'; {script}"
    );
    let mut cmd = crate::process::hidden_command("powershell.exe");
    cmd.args([
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        &full,
    ]);
    let out = crate::process::run_scan(cmd, "powershell.exe", crate::process::SCAN_TIMEOUT)?;

    if !out.success() {
        let msg = out.stderr.trim();
        return Err(if msg.is_empty() {
            format!(
                "PowerShell {} koduyla sonlandı",
                out.code
                    .map(|c| c.to_string())
                    .unwrap_or_else(|| "bilinmeyen".to_string())
            )
        } else {
            msg.to_string()
        });
    }
    Ok(out.stdout.trim().to_string())
}

/// `ConvertTo-Json` tek öğede dizi yerine nesne döndürür; bu yardımcı
/// her iki durumu da diziye normalleştirir.
pub fn json_as_array(value: serde_json::Value) -> Vec<serde_json::Value> {
    match value {
        serde_json::Value::Array(items) => items,
        serde_json::Value::Null => Vec::new(),
        other => vec![other],
    }
}
```

- [ ] **Step 6: `commands.rs`'i güncelle**

Bu dosyadaki düzenlemeler Windows'a özgü, ama `commands.rs` 8. adıma kadar Linux'ta da derlenir. 6b'deki derleme, Windows yolunu yerelde doğrulayabileceğin tek andır; bu yüzden 6, 6b ve 6c'yi 8'den önce yap ve 8'den sonra `commands.rs`'e dokunma.

`use std::io::Read;` satırını şununla değiştir (`Read` kalır: `stream_winget` içindeki `reader.bytes()` onu kullanır):

```rust
use std::io::{BufRead, BufReader, Read};
```

`use crate::powershell::{hidden_command, json_as_array, run_powershell};` satırını şununla değiştir:

```rust
use crate::process::{
    emit, failure_message, hidden_command, run_scan, stderr_kind, OpGuard, SCAN_TIMEOUT,
};
use crate::powershell::{json_as_array, run_powershell};
```

`use crate::winget::{ ... }` bloğunu şununla değiştir:

```rust
use crate::winget::{
    clean_log_line, extract_percent, is_failed_scan, is_valid_winget_id, parse_pin_list,
    parse_upgrade_table, WingetPackage,
};
```

`LogLine` yapısını (`#[derive(Serialize, Clone)]` ile başlayan, `pub struct LogLine { pub line: String, pub kind: String }` içeren blok) ve yerel `fn emit(app: &AppHandle, line: String, kind: &str) { ... }` fonksiyonunu sil — ikisi de artık `crate::process`'ten geliyor. Var olan `emit(...)` çağrıları değişmez (`process::emit` `String` kabul eder).

`winget_version` fonksiyonunu (`#[tauri::command]` satırından kapanış küme parantezine kadar) şununla değiştir. Spec D3.3: `winget --version` bir taramadır; `run_scan` engelleyici olduğu için `spawn_blocking` içine alınır:

```rust
#[tauri::command]
pub async fn winget_version() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut cmd = hidden_command("winget");
        cmd.arg("--version");
        let out = run_scan(cmd, "winget --version", SCAN_TIMEOUT).map_err(|e| {
            if e.contains("başlatılamadı") {
                "winget (App Installer) bu bilgisayarda bulunamadı.\n\
                 Windows 11'de yerleşik gelir. Windows 10 kullanıyorsanız\n\
                 Microsoft Store'dan 'App Installer' uygulamasını yükleyin:\n\
                 https://aka.ms/getwinget".to_string()
            } else {
                e
            }
        })?;
        if !out.success() || out.stdout.is_empty() {
            return Err(
                "winget çalıştırılamadı — App Installer yüklü olduğundan emin olun.".to_string(),
            );
        }
        Ok(out.stdout.trim().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}
```

`winget_pin_list` fonksiyonunu (`#[tauri::command]` satırından kapanış küme parantezine kadar; üstündeki belge yorumu kalır) şununla değiştir (spec D3.3: pin listesi bir taramadır):

```rust
#[tauri::command]
pub async fn winget_pin_list() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut cmd = hidden_command("winget");
        cmd.args(["pin", "list"]).args(WINGET_COMMON_ARGS);
        let out = run_scan(cmd, "winget pin list", SCAN_TIMEOUT)?;
        // Eski winget'te `pin` komutu yoktur: başarısızlık boş liste sayılır.
        if !out.success() {
            return Ok(Vec::new());
        }
        Ok(parse_pin_list(&out.stdout))
    })
    .await
    .map_err(|e| e.to_string())?
}
```

`list_upgrades_blocking` içindeki şu bloğu:

```rust
    let out = hidden_command("winget")
        .args(["upgrade", "--include-unknown"])
        .args(WINGET_COMMON_ARGS)
        .output()
        .map_err(|e| {
            format!("winget çalıştırılamadı: {e}. App Installer'ın kurulu olduğundan emin olun.")
        })?;
    let text = String::from_utf8_lossy(&out.stdout).to_string();
    let mut pkgs = parse_upgrade_table(&text);
```

şununla değiştir:

```rust
    let mut cmd = hidden_command("winget");
    cmd.args(["upgrade", "--include-unknown"])
        .args(WINGET_COMMON_ARGS);
    let out = run_scan(cmd, "winget", SCAN_TIMEOUT).map_err(|e| {
        if e.contains("başlatılamadı") {
            format!(
                "{e}. Windows 10 kullanıyorsanız Microsoft Store'dan 'App Installer' \
                 uygulamasını yükleyin: https://aka.ms/getwinget"
            )
        } else {
            e
        }
    })?;
    let mut pkgs = parse_upgrade_table(&out.stdout);
    // Tarama başarısız olduysa ve hiç paket çözümlenemediyse "güncel" gibi
    // gösterme; hatayı ilet. Kısmi sonuç varsa elde olan döner.
    if is_failed_scan(out.success(), &out.stderr, pkgs.len()) {
        return Err(failure_message("winget taraması", &out));
    }
```

`stream_winget` içindeki `let mut stderr = child.stderr.take();` satırını şununla değiştir:

```rust
    // stderr eşzamanlı okunur: boru tamponu dolarsa winget kilitlenmesin.
    // stderr satırları başarılı çıkışta da günlüğe düşer.
    if let Some(stderr) = child.stderr.take() {
        let stderr_app = app.clone();
        std::thread::spawn(move || {
            for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                let line = line.trim();
                if !line.is_empty() {
                    emit(&stderr_app, line, stderr_kind(&line));
                }
            }
        });
    }
```

`stream_winget` sonundaki şu bloğu sil (`Ok(status.success())` ve kapanış parantezi kalsın):

```rust
    if !status.success() {
        let mut err = String::new();
        if let Some(stderr) = stderr.as_mut() {
            let _ = stderr.read_to_string(&mut err);
        }
        let err = err.trim();
        if !err.is_empty() {
            emit(app, err.to_string(), "error");
        }
    }
```

`winget_upgrade` içinde `let state = app.state::<UpgradeState>();` satırından önce ekle:

```rust
        // Kuyruk boyunca bir güncelleme sürüyor sayılır (kapatma onayı için).
        let _guard = OpGuard::enter();
```

- [ ] **Step 6b: Windows kodu yerelde derlenirken gör**

Run: `cargo build 2>&1 | tail -8`
Expected: `Finished` ve uyarı yok. (`process::active_ops` henüz kullanımda değil; `mod process;` üzerindeki geçici izin onu kapatıyor.) Hata ya da uyarı varsa bu adımda düzelt: 8'den sonra `commands.rs` Linux'ta derlenmez ve hata yalnız CI'da görünür.

- [ ] **Step 6c: `require_success` için Windows'a özgü uyarı**

`process.rs` — `require_success` fonksiyonunun belge yorumundan önce şunu ekle:

```rust
// Windows'ta yalnız testlerde kullanılır (Linux taramaları her derlemede kullanır).
#[cfg_attr(windows, allow(dead_code))]
```

- [ ] **Step 7: Tek örnek eklentisini ekle**

`src-tauri/Cargo.toml` — `tauri-plugin-notification = "2"` satırından sonra ekle:

```toml
# 2.5.x sürümleri tauri ^2.12 ister; proje 2.11.2'de kilitli (Tauri yükseltmesi ayrı bir iş).
tauri-plugin-single-instance = ">=2.4.5, <2.5.0"
```

- [ ] **Step 8: `lib.rs`'i yeniden yaz**

`src-tauri/src/lib.rs` dosyasının tamamını şununla değiştir:

```rust
mod process;

// Aşağıdaki üç modül Linux'ta ya hiç çağrılmıyor ya da kısmen çağrılıyor:
// icons/winget yalnız Windows komutları tarafından, skip_list'in kısayol
// işlevleri de öyle (Linux atlama listesi Faz G'de gelir). Saf kod iki
// platformda da derlenip test edilsin diye kapatmıyor, "never used"
// uyarısını yalnız Linux'ta susuyoruz; Windows'da nitelik etkisizdir.
#[cfg_attr(not(windows), allow(dead_code))]
mod icons;
#[cfg_attr(not(windows), allow(dead_code))]
mod skip_list;
#[cfg_attr(not(windows), allow(dead_code))]
mod winget;

// Windows'a özel süreç ve COM kodu yalnızca Windows derlemelerine girer.
#[cfg(windows)]
mod commands;
#[cfg(windows)]
mod powershell;

// Linux'a özel kod yalnızca Linux derlemelerinde derlenir.
#[cfg(target_os = "linux")]
mod linux;

#[cfg(windows)]
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri::{Emitter, Manager};

/// Arayüzün onayıyla uygulamayı kapatır (`close-requested` diyaloğundan çağrılır).
#[tauri::command]
fn exit_app(app: tauri::AppHandle) {
    app.exit(0);
}

/// Ana pencereyi gösterir, küçültülmüşse geri getirir ve odaklar.
fn show_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Uygulamadan çıkar. Bir güncelleme sürüyorsa doğrudan kapatmaz: pencereyi
/// gösterir ve arayüzden onay ister (`close-requested` olayı).
#[cfg(windows)]
fn request_exit(app: &tauri::AppHandle) {
    if process::active_ops() > 0 {
        show_main_window(app);
        let _ = app.emit("close-requested", ());
    } else {
        app.exit(0);
    }
}

pub fn run() {
    // Tek örnek: ikinci kopya açılırsa kapanır ve mevcut pencere öne gelir.
    // Eklentinin ilk kaydedilen eklenti olması gerekir.
    let mut builder = tauri::Builder::default().plugin(tauri_plugin_single_instance::init(
        |app, _argv, _cwd| show_main_window(app),
    ));

    builder = builder
        // Platform tespiti (frontend @tauri-apps/plugin-os).
        .plugin(tauri_plugin_os::init())
        // v0.5.0: sistem bildirimleri (güncelleme bitince, pencere gizliyse).
        .plugin(tauri_plugin_notification::init());

    // v0.2.0: winget güncelleme durumu — iptal/süreç yönetimi için paylaşılan state.
    #[cfg(windows)]
    {
        builder = builder.manage(commands::UpgradeState::default());
    }

    // Her platformda tam olarak bir invoke_handler çağrısı. Tauri ikinci
    // çağrıyı birincinin yerine koyduğu için listeler dallara ayrıldı; ortak
    // komutlar iki dalda da açıkça listelenir.
    #[cfg(windows)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        // ── Ortak ──
        exit_app,
        skip_list::skip_list_add,
        skip_list::skip_list_remove,
        skip_list::skip_list_get,
        // ── Windows ──
        commands::winget_version,
        commands::winget_list_upgrades,
        commands::winget_upgrade,
        commands::cancel_upgrade,
        commands::skip_package,
        commands::kill_all_winget,
        commands::winget_pin_add,
        commands::winget_pin_remove,
        commands::winget_pin_list,
        commands::launch_nvidia_app,
        commands::windows_updates_scan,
        commands::windows_update_start_install,
        commands::open_windows_update_settings,
        commands::gpu_info,
        commands::system_info,
    ]);

    // Linux komutları yalnızca Linux derlemesinde kaydedilir.
    #[cfg(target_os = "linux")]
    let builder = builder.invoke_handler(tauri::generate_handler![
        // ── Ortak ──
        exit_app,
        skip_list::skip_list_add,
        skip_list::skip_list_remove,
        skip_list::skip_list_get,
        // ── Linux ──
        linux::apt_list_upgrades,
        linux::apt_security_count,
        linux::apt_upgrade,
        linux::application_list_updates,
        linux::snap_list,
        linux::snap_refresh,
        linux::npm_list_outdated,
        linux::npm_upgrade,
        linux::system_info_linux,
    ]);

    // v0.5.0: Sistem tepsisi (tray) — yalnızca Windows. setup içinde AppHandle
    // ile kurulur. X ile pencere gizlenir, uygulama tray'de kalır.
    // Linux'ta tray yok: X uygulamadan çıkarır (master plan kararı).
    #[cfg(windows)]
    {
        builder = builder.setup(|app| {
            // Menü ya da ikon oluşturulamazsa uygulama traysiz çalışır — çökmez.
            let (Ok(show_item), Ok(quit_item), Some(icon)) = (
                MenuItem::with_id(app, "show", "Göster", true, None::<&str>),
                MenuItem::with_id(app, "quit", "Tamamen Çık", true, None::<&str>),
                app.default_window_icon().cloned(),
            ) else {
                eprintln!("tray menüsü oluşturulamadı; uygulama traysiz çalışacak.");
                return Ok(());
            };
            let menu = match Menu::with_items(app, &[&show_item, &quit_item]) {
                Ok(menu) => menu,
                Err(e) => {
                    eprintln!("tray menüsü oluşturulamadı: {e}");
                    return Ok(());
                }
            };
            let tray = TrayIconBuilder::with_id("main")
                .icon(icon)
                .tooltip("UpdateFlow — Güncelleme Merkezi")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "quit" => request_exit(app),
                    "show" => show_main_window(app),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    // Sola tık: pencereyi göster/gizle.
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            if window.is_visible().unwrap_or(false) {
                                let _ = window.hide();
                            } else {
                                show_main_window(app);
                            }
                        }
                    }
                })
                .build(app);
            if let Err(e) = tray {
                eprintln!("tray ikonu oluşturulamadı: {e}");
            }
            Ok(())
        });
    }

    builder
        .build(tauri::generate_context!())
        .expect("UpdateFlow başlatılamadı")
        .run(|app_handle, event| {
            // Pencere kapatma isteği (X).
            if let tauri::RunEvent::WindowEvent {
                label,
                event: tauri::WindowEvent::CloseRequested { api, .. },
                ..
            } = &event
            {
                if label == "main" {
                    // Windows: X pencereyi gizler, uygulama tray'de kalır.
                    #[cfg(windows)]
                    {
                        api.prevent_close();
                        if let Some(window) = app_handle.get_webview_window("main") {
                            let _ = window.hide();
                        }
                    }
                    // Güncelleme sürerken kapatma onaya bağlanır: pencere açık
                    // kalır, arayüz sorar ve onaylanırsa `exit_app` çağrılır.
                    if process::active_ops() > 0 {
                        api.prevent_close();
                        let _ = app_handle.emit("close-requested", ());
                    }
                }
            }
            // Uygulamadan çıkılırken UpdateFlow'un başlattığı winget süreci
            // arkada sahipsiz kalmasın.
            #[cfg(windows)]
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app_handle.try_state::<commands::UpgradeState>() {
                    commands::kill_active_child(&state);
                }
            }
        });
}
```

Tauri API'lerinden emin olmadığın bir şey olursa yerel kaynağı oku: `~/.cargo/registry/src/*/tauri-2.11.2/` (ör. `src/tray/mod.rs`, `src/menu/menu.rs`, `src/app.rs`).

- [ ] **Step 9: Derle ve tüm testleri koş**

Run: `cargo build 2>&1 | tail -8 && cargo test 2>&1 | grep -E "test result|^warning|^error"`
Expected: `Finished` ve uyarı yok; `test result: ok. 92 passed; 0 failed` (88 + 4).

Ardından kilidi denetle:

Run: `grep -A1 '^name = "tauri"$' src-tauri/Cargo.lock && git diff --stat src-tauri/Cargo.lock`
Expected: `version = "2.11.2"` (Tauri yükselmemiş); fark yalnız eklentinin kendi ve geçişli bağımlılıklarını (`tauri-plugin-single-instance`, `tauri-plugin-deep-link`, `zbus` vb.) ekler. `tauri` sürümü değişmişse dur ve BLOCKED olarak bildir.

Geçici iznin kalktığını denetle:

Run: `grep -rn 'allow(dead_code)' src-tauri/src`
Expected: dört satır — `src-tauri/src/lib.rs`'te `mod icons;`, `mod skip_list;`, `mod winget;` üzerindeki üç `#[cfg_attr(not(windows), allow(dead_code))]` ve `src-tauri/src/process.rs`'te `require_success` üzerindeki `#[cfg_attr(windows, allow(dead_code))]`. `mod process;` için ayrı bir `#[allow(dead_code)]` satırı kalmışsa dur: 8. adımdaki `lib.rs` metni eksik uygulanmıştır; hiçbir şey bastırma.

Yinelenen tanım kalmadığını denetle (günlük olayı ve gizli komut yardımcıları tek yerde, `process.rs`'te olmalı):

Run: `grep -rn 'fn emit(\|struct LogLine\|fn hidden_command(' src-tauri/src`
Expected: yalnız `src-tauri/src/process.rs` içinde üç satır (`struct LogLine`, `fn emit`, `fn hidden_command`). Başka bir dosyada tanım kalmışsa dur ve NEEDS_CONTEXT olarak bildir: o kopyayı hangi adımın kaldıracağına denetleyici karar verir; kopyayı kendiliğinden silme.

- [ ] **Step 10: Linux smoke testi (uygulama açılıyor mu?)**

Düz `cargo run` `devUrl`'i (çalışmayan geliştirme sunucusunu) yükler; bu yüzden arayüzü gömülü hata ayıklama derlemesi kullanılır. Uygulama `XDG_DATA_HOME` altına yönlendirilir: duman testi kullanıcının gerçek veri dizinlerine (`~/.local/share/UpdateFlow`, `~/.local/share/com.gokaydervisoglu.updateflow`) hiçbir şey yazmaz; atlama listesi bu koşuda boş görünür (normal).

Run: (ilk blok tek bash çağrısında; çıktıyı not et)

```bash
cd /home/gokay/Desktop/Update-flow && npm run tauri build -- --debug --no-bundle 2>&1 | tail -3
mkdir -p /tmp/updateflow-smoke-data
(XDG_DATA_HOME=/tmp/updateflow-smoke-data src-tauri/target/debug/updateflow > /tmp/updateflow-smoke-task7.log 2>&1 &)
timeout 60 bash -c 'until xwininfo -root -tree 2>/dev/null | grep -q "UpdateFlow — Güncelleme Merkezi"; do sleep 2; done'; echo "exit=$?"
import -window root /tmp/updateflow-smoke-task7.png
tail -5 /tmp/updateflow-smoke-task7.log
```

Expected: derlemenin son satırlarında `Finished`; `exit=0` (124 değil); `tail -5` çıktısında `error` ya da `panicked` satırı yok. Ardından `/tmp/updateflow-smoke-task7.png` dosyasını Read aracıyla aç: "UpdateFlow — Güncelleme Merkezi" başlıklı pencere içerikle birlikte çizilmiş; sol menüde yalnız Linux öğeleri (Genel Bakış, Uygulamalar, Sistem Paketleri, Snap, npm Global, İşlem Günlüğü); Dashboard'da bilgisayar adı görünüyor. Pencere hiç açılmadıysa ya da boşsa log'a bak.

Bu bloğun başlatma satırı ikilinin adını yazılı içerir; bu yüzden `pgrep`/`pkill` içeren temizlik ayrı bir çağrıdadır. Desendeki `[t]` bilerek vardır: kalıp kendi komut satırıyla eşleşmesin diye.

Temizlik — Run: (kendi bash çağrısında; ikilinin adını yazılı içeren başka satır yok)

```bash
pkill -f '[t]arget/debug/updateflow' || true
pgrep -f '[t]arget/debug/updateflow' || true
```

Expected: ikinci komut çıktı vermez (süreç kalmadı).

- [ ] **Step 11: Commit**

```bash
git add src-tauri/src/lib.rs src-tauri/src/commands.rs src-tauri/src/powershell.rs src-tauri/src/winget.rs src-tauri/src/process.rs src-tauri/Cargo.toml src-tauri/Cargo.lock
git commit -m "fix(lib): platform basina tek invoke_handler, tray yalniz Windows, tek ornek, kapatma onayi"
```

---

### Task 8: Content Security Policy

**Files:**
- Modify: `src-tauri/tauri.conf.json:26-27`

**Interfaces:**
- Consumes: yok.
- Produces: `app.security.csp` (üretim) ve `app.security.devCsp` (geliştirme sunucusu).

- [ ] **Step 1: Politikayı tanımla**

`tauri.conf.json` — `"csp": null,` satırını şununla değiştir:

```json
      "csp": "default-src 'self'; img-src 'self' asset: http://asset.localhost data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src ipc: http://ipc.localhost",
      "devCsp": "default-src 'self'; img-src 'self' asset: http://asset.localhost data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src ipc: http://ipc.localhost ws://localhost:1420 http://localhost:1420",
```

- [ ] **Step 2: Üretim CSP'si ile aç**

Düz `cargo run` `devUrl`'i (çalışmayan geliştirme sunucusunu) yükler ve üretim CSP'sini hiç denetlemez. Üretim CSP'si derleme sırasında yerleşik dosyalara işlenir; bu yüzden gömülü arayüzlü hata ayıklama derlemesi kullanılır.

Her iki duman testinde de (denetleyici notu, 25.11.2026; her iki CSP depo dışı bir kopyada içerikle doğrulandı): uygulama `XDG_DATA_HOME` altına yönlendirilir, yani kullanıcının gerçek veri dizinlerine hiçbir şey yazılmaz (atlama listesi bu koşularda boş görünür; normaldir). Ekran görüntüsü **yalnız uygulamanın penceresi** alınır (`import -window "$WID"`), tüm masaüstü değil: kullanıcının diğer pencereleri görüntüye girmez. Pencere numarası ilk denemede boş çıkarsa iki saniye bekleyip `WID=…` satırını yinele.

Run: (tek bash çağrısında; çıktıyı not et)

```bash
cd /home/gokay/Desktop/Update-flow && npm run tauri build -- --debug --no-bundle 2>&1 | tail -3
mkdir -p /tmp/updateflow-csp-data
(XDG_DATA_HOME=/tmp/updateflow-csp-data src-tauri/target/debug/updateflow > /tmp/updateflow-csp-prod.log 2>&1 &)
timeout 60 bash -c 'until xwininfo -root -tree 2>/dev/null | grep -q "UpdateFlow — Güncelleme Merkezi"; do sleep 2; done'; echo "exit=$?"
sleep 6
WID=$(xwininfo -root -tree 2>/dev/null | grep '"UpdateFlow — Güncelleme Merkezi": ("updateflow" "Updateflow")' | awk '{print $1}' | head -1); import -window "$WID" /tmp/updateflow-csp-prod.png
tail -5 /tmp/updateflow-csp-prod.log
```

Expected: derlemenin son satırlarında `Finished`; `exit=0` (124 değil); `tail -5` çıktısında `error` ya da `panicked` satırı yok. Ardından `/tmp/updateflow-csp-prod.png` dosyasını Read aracıyla aç: arayüz tam çizili (menü, kartlar, paket listeleri, simgeler). Pencere boş ya da düğmesizse bir yönerge çok sıkı demektir: eksik olan kaynağı `csp`'ye ekle ve yinele. Bir şey çizilmiyorsa ve log boşsa önce pencerenin ekranda görünür olduğundan emin ol (başka bir pencerenin altında kalmış olabilir): uygulamayı kapat, yeniden başlat, 5 saniye bekle ve yeniden çek.

Temizlik — Run: (kendi bash çağrısında; ikilinin adını yazılı içeren başka satır yok)

```bash
pkill -f '[t]arget/debug/updateflow' || true
pgrep -f '[t]arget/debug/updateflow' || true
```

Expected: ikinci komut çıktı vermez (süreç kalmadı).

- [ ] **Step 3: Geliştirme CSP'si ile aç**

Run: (tek bash çağrısında; ilk derleme uzundur, çıktıyı not et)

```bash
cd /home/gokay/Desktop/Update-flow && (XDG_DATA_HOME=/tmp/updateflow-csp-data npm run tauri dev > /tmp/updateflow-csp-dev.log 2>&1 &)
timeout 300 bash -c 'until xwininfo -root -tree 2>/dev/null | grep -q "UpdateFlow — Güncelleme Merkezi"; do sleep 3; done'; echo "exit=$?"
sleep 8
WID=$(xwininfo -root -tree 2>/dev/null | grep '"UpdateFlow — Güncelleme Merkezi": ("updateflow" "Updateflow")' | awk '{print $1}' | head -1); import -window "$WID" /tmp/updateflow-csp-dev.png
tail -8 /tmp/updateflow-csp-dev.log
```

Expected: `exit=0` (124 değil). `/tmp/updateflow-csp-dev.png` dosyasını Read aracıyla aç: arayüz tam çizili. Boşsa eksik kaynağı `devCsp`'ye ekle ve yinele (geliştirme modunda Vite, satır içi betik ve stil ekler; `ws://localhost:1420` canlı yenileme içindir).

Temizlik — Run: (kendi bash çağrısında; ikilinin adını yazılı içeren başka satır yok)

```bash
pkill -f '[t]arget/debug/updateflow' || true
sleep 6
pgrep -af 'Update-flow/node_modules/.*[v]ite|[t]auri dev' || true
```

Expected: `pgrep` çıktı vermez (uygulama kapanınca `tauri dev` ve Vite kendiliğinden biter). Kalan süreç varsa yalnız onları durdur: `pkill -f 'Update-flow/node_modules/.*[v]ite'`. Genel `pkill -f vite` ya da `pkill -f node` koşma: bu makinedeki başka projelerin sunucularını öldürür.

- [ ] **Step 4: Commit**

```bash
git add src-tauri/tauri.conf.json
git commit -m "security: CSP politikasi (uretim ve gelistirme)"
```

---

## Doğrulama Özeti

| Ne | Nasıl | Nerede |
|---|---|---|
| Atlama listesi testleri gerçek dosyaya dokunmuyor | Görev 1 Step 6 | yerelde |
| stderr kilitlenmesi, zaman aşımı | `process` testleri | yerelde, CI'da |
| Linux akışı: büyük çıktı kilitlenmez, boruyu tutan torun süreç beklenmez, akıştan sonra gelen stderr düşmez, okuma hatasında süreç sonlanır, stderr satır türü | `stream` testleri, `stderr_kind` testleri | yerelde, Linux CI'da |
| Windows tarama zaman aşımı (`winget` liste, `winget --version`, pin listesi, PowerShell) | `run_scan` testleri; Windows kodu yerelde yalnız derlenir (Görev 7 Step 6b) | yerelde (derleme), CI (Windows) |
| Release profili derleniyor (yalnız debug kodu — `UPDATEFLOW_HELPER` kılma yolu — kapalıyken) | Görev 7 sonrası `cargo check --release` uyarısız (denetleyici depo dışı kopyada doğruladı) | yerelde |
| Geçici `dead_code` izni kalktı; derleme uyarısız | Görev 7 Step 9: `grep -n 'allow(dead_code)' src-tauri/src/lib.rs` → yalnız üç `cfg_attr` satırı | yerelde |
| Günlük olayı ve gizli komut yardımcıları tek yerde | Görev 7 Step 9: `grep -rn 'fn emit(\\|struct LogLine\\|fn hidden_command(' src-tauri/src` → yalnız `process.rs` | yerelde |
| Başarısız tarama hata döner | `require_success`, `is_failed_scan` testleri; elle smoke | yerelde, CI'da |
| Linux sonuç eşlemesi (126/127) | `polkit` testleri | yerelde, CI'da |
| Helper `--` ayırıcısı | Gerçek betik + sahte `apt-get` testi | yerelde, Linux CI |
| Tek komut kaydı | Linux smoke (menü ve taramalar çalışır); Windows CI derlemesi | yerelde + CI |
| Uygulama CSP ile açılıyor | İki ekran görüntüsü | yerelde |
| Linux'ta X ile gerçek çıkış, güncelleme sırasında kapatma onayı, tray yok | Elle: X'e basınca sürecin sonlandığını doğrula (`pgrep -f target/debug/updateflow` boş) | kontrolcü ya da kullanıcı |
| Windows: tray, gizle, "Tamamen Çık", tek örnek, stderr akışı | Elle | kullanıcı (Windows makinesi) |

## Bu Planın Kapsamı Dışında (D2 planında)

- Frontend test altyapısı (Vitest) ve CI'da `npm test` (D0.3).
- `close-requested` arayüz tarafı: onay diyaloğu (D2).
- Dinleyici ömrü, `platform === "unknown"` iskeleti, `upgrading` yanıp sönmesi (D4.1–D4.3).
- Dashboard dürüst durumu, "Taranamadı" görünümü, `skipped` rozeti, güvenlik uyarısı, Esc/dışarı tık (D5.1 arayüz, D5.2, D5.3, D5.5, D5.6).
- Siyah kare: `main.rs` ortam değişkeni ve CSS (D6).
- İşlem Günlüğü: alt başlık, seçilebilir metin, "Tümünü Kopyala" (D7).
- npm Global'in kaldırılması (D9) — bu plan npm komutlarını olduğu gibi korur.
- Günlük durumunun ayrı bağlamı (D10).
- ROADMAP, sürüm numarası, README.
