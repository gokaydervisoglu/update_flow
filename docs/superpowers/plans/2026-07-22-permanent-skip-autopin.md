# Kalıcı Atlama + Otomatik Pin + Geri Getirme Modalı Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Winget güncellemelerinde kalıcı atlama (atlanan paketler gizlenir), başarısız paketlerin otomatik pinlenmesi, ve geri getirme modalı eklemek.

**Architecture:** Yeni `skip_list.rs` modülü JSON depolama sağlar (atomik yazım). Backend `list_upgrades_blocking` atlananları filtreler. `winget_upgrade` failed dalında otomatik listeye ekler. Frontend `SkipModal.tsx` modal pencerede geri getirme sağlar.

**Tech Stack:** Rust (Tauri 2, `dirs` crate, serde), React/TypeScript (frontend).

**Spec:** `docs/superpowers/specs/2026-07-22-permanent-skip-autopin-design.md`

---

## File Structure

| Dosya | Aksiyon | Sorumluluk |
|-------|--------|------------|
| `src-tauri/Cargo.toml` | Modify | `dirs` crate ekle |
| `src-tauri/src/skip_list.rs` | Create | JSON depolama (oku/yaz/add/remove/contains/ids) + 3 Tauri command |
| `src-tauri/src/lib.rs` | Modify | `mod skip_list` + invoke_handler'a 3 command kaydı |
| `src-tauri/src/commands.rs` | Modify | `list_upgrades_blocking` filtreleme + `winget_upgrade` otomatik pin |
| `src/types.ts` | Modify | `SkipEntry` tipi |
| `src/lib/api.ts` | Modify | `skipListAdd/Remove/Get` |
| `src/store.tsx` | Modify | `skipped` state + 4 action |
| `src/components/SkipModal.tsx` | Create | Modal pencere — geri getirme |
| `src/components/WingetView.tsx` | Modify | "Atlananlar" butonu + satırda "Atla" butonu |

---

## Ön Hazırlık

- [ ] **P0: Doğru branch'te olduğunu doğrula**

```bash
git branch --show-current
```

Expected: `feat/phase-b-windows-features`. Değilse:

```bash
git checkout feat/phase-b-windows-features
```

- [ ] **P1: Çalışma ağacı temiz**

```bash
git status --short
```

Expected: boş. Değilse değişiklikleri commit et veya stash'le.

---

## Task 1: `skip_list.rs` Modülü + `dirs` Crate (TDD)

**Files:**
- Modify: `src-tauri/Cargo.toml`
- Create: `src-tauri/src/skip_list.rs`

`skip_list.rs` JSON depolama katmanı. Atomik yazım (yaz → rename). `dirs` crate ile platform-doğru dizin.

- [ ] **Step 1: `dirs` crate ekle**

`src-tauri/Cargo.toml` `[dependencies]` bölümüne (serde_json'dan sonra) ekle:

```toml
serde_json = "1"
dirs = "5"
```

- [ ] **Step 2: `skip_list.rs` oluştur — tipler + depolama fonksiyonları**

`src-tauri/src/skip_list.rs` dosyasını oluştur:

```rust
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
    pub added_at: String, // ISO 8601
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
    // Epoch saniyesini ISO 8601'e çevirmek için basit bir yaklaşım:
    // Toleranslı olması yeterli; tam format kritik değil.
    format!("epoch:{secs}")
}
```

Not: `now_iso8601` gerçek ISO 8601 yerine epoch saniyesini saklar. Chrono bağımlılığı eklemek yerine bu basit yaklaşım kullanılır; frontend tarihi opsiyonel gösterir.

- [ ] **Step 3: Tauri command'leri ekle (aynı dosyanın sonuna)**

`src-tauri/src/skip_list.rs`'in sonuna (now_iso8601'den sonra) ekle:

```rust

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
```

- [ ] **Step 4: `lib.rs`'e modül ve command kaydı ekle**

`src-tauri/src/lib.rs` satır 1-4 modül bildirimlerine `skip_list` ekle:

```rust
mod commands;
mod icons;
mod powershell;
mod skip_list;
mod winget;
```

Aynı dosyada invoke_handler bloğuna (satır 27-44 arası) `skip_list` command'lerini ekle. `commands::system_info,` satırından SONRA (Windows komutları bölümünün sonuna) ekle:

```rust
        commands::system_info,
        skip_list::skip_list_add,
        skip_list::skip_list_remove,
        skip_list::skip_list_get,
    ]);
```

- [ ] **Step 5: Derlendiğini doğrula**

```bash
cd src-tauri && cargo check 2>&1 | findstr /C:"Finished" /C:"error"
```

Expected: `Finished`. İlk derleme `dirs` crate'i indireceği için biraz sürebilir.

Eğer `error: failed to download dirs` gibi bir hata olursa internet bağlantısını kontrol et veya `cargo update -p dirs` dene.

- [ ] **Step 6: Test yaz — add/remove/contains**

`src-tauri/src/skip_list.rs`'in en sonuna (skip_list_get'ten sonra) test modülü ekle:

```rust

#[cfg(test)]
mod tests {
    use super::*;

    /// Testler gerçek app veri dizinini kullanmaz; geçici bir yol override eder.
    /// path() fonksiyonu test için doğrudan çağrılır ama yazma testleri için
    /// tempdir mantığı gerekir. Basit tutmak için add→read→remove akışını
    /// gerçek dizinde test eder (temizlik yapar).
    fn cleanup_test_entries(ids: &[&str]) {
        for id in ids {
            let _ = remove(id);
        }
    }

    #[test]
    fn add_then_contains_then_remove() {
        let test_id = "Test.Vendor.SkipList";
        cleanup_test_entries(&[test_id]);
        // Başlangıçta yok
        assert!(!contains(test_id));
        // Ekle
        add(test_id, "Test App", "manual").unwrap();
        assert!(contains(test_id));
        // read ile geliyor
        let list = read();
        assert!(list.packages.iter().any(|e| e.id == test_id));
        // Çıkar
        remove(test_id).unwrap();
        assert!(!contains(test_id));
        cleanup_test_entries(&[test_id]);
    }

    #[test]
    fn ids_returns_set() {
        let test_ids = ["Test.A.SkipList", "Test.B.SkipList"];
        cleanup_test_entries(&test_ids);
        add("Test.A.SkipList", "A", "manual").unwrap();
        add("Test.B.SkipList", "B", "auto-failed").unwrap();
        let set = ids();
        assert!(set.contains("Test.A.SkipList"));
        assert!(set.contains("Test.B.SkipList"));
        cleanup_test_entries(&test_ids);
    }

    #[test]
    fn add_updates_existing() {
        let test_id = "Test.Update.SkipList";
        cleanup_test_entries(&[test_id]);
        add(test_id, "V1", "manual").unwrap();
        add(test_id, "V2", "auto-failed").unwrap(); // güncelle
        let list = read();
        let entry = list.packages.iter().find(|e| e.id == test_id).unwrap();
        assert_eq!(entry.name, "V2");
        assert_eq!(entry.reason, "auto-failed");
        cleanup_test_entries(&[test_id]);
    }

    #[test]
    fn read_tolerates_missing_file() {
        // Dosya olmasa bile crash olmaz (boş döner).
        let _list = read();
        // Sadece crash olmadığını doğrular.
    }
}
```

- [ ] **Step 7: Testleri çalıştır**

```bash
cd src-tauri && cargo test skip_list -- --nocapture 2>&1 | findstr /C:"test result" /C:"FAILED" /C:"error"
```

Expected: `test result: ok. 4 passed; 0 failed`.

Eğer test fail olursa `path()` fonksiyonunun doğru dizine yazdığını kontrol et. Windows'ta `%APPDATA%` yazılabilir olmalı.

- [ ] **Step 8: Tüm testler (regression)**

```bash
cd src-tauri && cargo test 2>&1 | findstr /C:"test result"
```

Expected: `test result: ok.` — mevcut testler (icon, winget) + 4 yeni skip_list testi.

- [ ] **Step 9: Commit**

```bash
git add src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/src/skip_list.rs src-tauri/src/lib.rs
git commit -m "feat(skip_list): JSON depolama modulu + 3 Tauri komutu

Kalici atlama listesi icin skip_list.rs. dirs crate ile platform-dogru dizin
(Win %APPDATA%/Linux ~/.local/share). Atomik yazim (tmp+rename). Tolarensli
oku (bosuk JSON = bos liste). 4 birim testi (add/remove/contains/ids/update).

Ref: docs/superpowers/specs/2026-07-22-permanent-skip-autopin-design.md"
```

---

## Task 2: Backend Filtreleme — `list_upgrades_blocking`

**Files:**
- Modify: `src-tauri/src/commands.rs` (satır 168-184 `list_upgrades_blocking`)

`winget_list_upgrades` çıktısından atlanan paketleri eleme uygular.

- [ ] **Step 1: Filtreleme ekle**

`src-tauri/src/commands.rs` `list_upgrades_blocking` fonksiyonu (satır 177-183):

```rust
    let text = String::from_utf8_lossy(&out.stdout).to_string();
    let mut pkgs = parse_upgrade_table(&text);
    // Her pakete publisher bazlı Lucide icon adı çözümle.
    for pkg in &mut pkgs {
        let publisher = pkg.id.split('.').next().unwrap_or("");
        pkg.icon_path = crate::icons::resolve_icon(&pkg.id, publisher);
    }
    Ok(pkgs)
```

İkon döngüsünden ÖNCE filtreleme ekle:

```rust
    let text = String::from_utf8_lossy(&out.stdout).to_string();
    let mut pkgs = parse_upgrade_table(&text);
    // Kalıcı atlama listesindeki paketleri ele (kullanıcı bunları gizledi).
    let skipped = crate::skip_list::ids();
    pkgs.retain(|p| !skipped.contains(&p.id));
    // Her pakete publisher bazlı Lucide icon adı çözümle.
    for pkg in &mut pkgs {
        let publisher = pkg.id.split('.').next().unwrap_or("");
        pkg.icon_path = crate::icons::resolve_icon(&pkg.id, publisher);
    }
    Ok(pkgs)
```

- [ ] **Step 2: Derlendiğini doğrula**

```bash
cd src-tauri && cargo check 2>&1 | findstr /C:"Finished" /C:"error"
```

Expected: `Finished`.

- [ ] **Step 3: Testler hâlâ pass**

```bash
cd src-tauri && cargo test 2>&1 | findstr /C:"test result"
```

Expected: `test result: ok.`

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/commands.rs
git commit -m "feat(commands): atlanan paketleri list_upgrades'tan filtrele

list_upgrades_blocking skip_list ids() ile retain uygular; kullanici
kalici atlama listesine ekledigi paketleri gormez.

Ref: docs/superpowers/specs/2026-07-22-permanent-skip-autopin-design.md"
```

---

## Task 3: Otomatik Pin — `winget_upgrade` Failed Dalı

**Files:**
- Modify: `src-tauri/src/commands.rs` (satır 205-217 queue oluşturma + satır 234-247 failed dalı)

Başarısız paket otomatik atlama listesine eklenir. Ayrıca çalışan paket atlanınca kalıcı listeye de eklenir.

- [ ] **Step 1: queue oluşturmada ID→name haritası kur**

`src-tauri/src/commands.rs` `winget_upgrade` fonksiyonunda (satır 205-217) queue oluşturma:

```rust
        let queue: Vec<String> = if ids.is_empty() {
            let found: Vec<String> = list_upgrades_blocking()?
                .into_iter()
                .map(|p| p.id)
                .collect();
            // Arayüz kuyruğu görebilsin diye tüm paketler önce "queued" yayınlanır
            for id in &found {
                emit_status(&app, id, "queued", None);
            }
            found
        } else {
            ids
        };
```

Bunu ID→name haritası kuracak şekilde güncelle (atlanan paketler filtrelendiği için `list_upgrades_blocking` zaten temiz; ama `ids` dolu olabilir):

```rust
        // ID → name haritası (otomatik pin için paket adı gerekli).
        let all_pkgs = list_upgrades_blocking()?;
        let name_map: std::collections::HashMap<String, String> = all_pkgs
            .iter()
            .map(|p| (p.id.clone(), p.name.clone()))
            .collect();
        let queue: Vec<String> = if ids.is_empty() {
            let found: Vec<String> = all_pkgs.into_iter().map(|p| p.id).collect();
            // Arayüz kuyruğu görebilsin diye tüm paketler önce "queued" yayınlanır
            for id in &found {
                emit_status(&app, id, "queued", None);
            }
            found
        } else {
            ids
        };
```

- [ ] **Step 2: Skip dalında kalıcı listeye ekle**

Aynı fonksiyonda `Ok(false)` dalındaki skip kontrolü (satır 234-240):

```rust
                Ok(false) => {
                    // Skip öncelikli: kullanıcı bu paketi atladı, sıradakilere geç.
                    // all_ok değişmez (skip = başarısızlık değil).
                    if state.skip_requested.swap(false, Ordering::SeqCst) {
                        emit_status(&app, id, "skipped", Some("Kullanıcı atladı"));
                        continue;
                    }
```

Skip durumunda kalıcı listeye de ekle:

```rust
                Ok(false) => {
                    // Skip öncelikli: kullanıcı bu paketi atladı, sıradakilere geç.
                    // all_ok değişmez (skip = başarısızlık değil). Kalıcı listeye ekle.
                    if state.skip_requested.swap(false, Ordering::SeqCst) {
                        let name = name_map.get(id).cloned().unwrap_or_else(|| id.to_string());
                        let _ = crate::skip_list::add(id, &name, "manual");
                        emit(&app, format!("⏭ {} kalıcı atlama listesine eklendi.", id), "info");
                        emit_status(&app, id, "skipped", Some("Kullanıcı atladı"));
                        continue;
                    }
```

- [ ] **Step 3: Failed dalında otomatik pin**

Aynı `Ok(false)` dalında failed kısmı (satır 241-246):

```rust
                    all_ok = false;
                    if state.force_kill.swap(false, Ordering::SeqCst) {
                        emit_status(&app, id, "cancelled", Some("Kullanıcı durdurdu"));
                    } else {
                        emit_status(&app, id, "failed", Some("winget hata koduyla sonlandı"));
                    }
```

Failed durumunda otomatik listeye ekle:

```rust
                    all_ok = false;
                    if state.force_kill.swap(false, Ordering::SeqCst) {
                        emit_status(&app, id, "cancelled", Some("Kullanıcı durdurdu"));
                    } else {
                        // BAŞARISIZ → otomatik kalıcı atlama listesine ekle.
                        let name = name_map.get(id).cloned().unwrap_or_else(|| id.to_string());
                        let _ = crate::skip_list::add(id, &name, "auto-failed");
                        emit(&app, format!("📌 {} başarısız oldu, atlama listesine eklendi.", id), "info");
                        emit_status(&app, id, "failed", Some("winget hata koduyla sonlandı"));
                    }
```

Aynı şekilde `Err(e)` dalında (satır 248-251) de otomatik pin:

```rust
                Err(e) => {
                    all_ok = false;
                    let name = name_map.get(id).cloned().unwrap_or_else(|| id.to_string());
                    let _ = crate::skip_list::add(id, &name, "auto-failed");
                    emit(&app, format!("📌 {} hatası, atlama listesine eklendi: {}", id, e), "info");
                    emit_status(&app, id, "failed", Some(e.as_str()));
                }
```

- [ ] **Step 4: Derlendiğini doğrula**

```bash
cd src-tauri && cargo check 2>&1 | findstr /C:"Finished" /C:"error"
```

Expected: `Finished`. `name_map` unused uyarısı olmamalı (3 yerde kullanılıyor).

- [ ] **Step 5: Testler hâlâ pass**

```bash
cd src-tauri && cargo test 2>&1 | findstr /C:"test result"
```

Expected: `test result: ok.`

- [ ] **Step 6: Commit**

```bash
git add src-tauri/src/commands.rs
git commit -m "feat(commands): otomatik pin — basarisiz paketler atlama listesine

winget_upgrade failed ve error dallarinda paket otomatik skip_list'e eklenir
(reason: auto-failed). Calisan paket atlaninca (skip) hem bu sefer gecilir
hem kalici listeye eklenir (reason: manual). name_map ile ID->name cozumleme.

Ref: docs/superpowers/specs/2026-07-22-permanent-skip-autopin-design.md"
```

---

## Task 4: Frontend Types + API + Store

**Files:**
- Modify: `src/types.ts` (SkipEntry tipi)
- Modify: `src/lib/api.ts` (skipList komutları)
- Modify: `src/store.tsx` (skipped state + 4 action)

- [ ] **Step 1: `SkipEntry` tipi ekle**

`src/types.ts` dosyasının sonuna (son export'tan sonra) ekle:

```typescript
/** Kalıcı atlama listesinde bir paket. */
export interface SkipEntry {
  id: string;
  name: string;
  /** "manual" (kullanıcı attı) veya "auto-failed" (güncelleme başarısız). */
  reason: "manual" | "auto-failed";
  /** Eklendiği zaman (epoch saniye, "epoch:..." biçiminde). */
  addedAt: string;
}
```

- [ ] **Step 2: `api.ts`'e skip komutları ekle**

`src/lib/api.ts` winget komutları bölümüne (`wingetPinList` satırından SONRA) ekle:

```typescript
  /** Askıdaki (pin'li) paket ID'lerini döndürür. */
  wingetPinList: () => invoke<string[]>("winget_pin_list"),
  /** Paketi kalıcı atlama listesine ekler. */
  skipListAdd: (id: string, name: string, reason: "manual" | "auto-failed") =>
    invoke<void>("skip_list_add", { id, name, reason }),
  /** Paketi kalıcı atlama listesinden çıkarır. */
  skipListRemove: (id: string) => invoke<void>("skip_list_remove", { id }),
  /** Kalıcı atlama listesini döndürür. */
  skipListGet: () => invoke<SkipEntry[]>("skip_list_get"),
```

`api.ts` import bölümüne `SkipEntry` tipini ekle (mevcut import listesinde):

```typescript
import type {
  // ... mevcut tipler ...
  SkipEntry,
} from "./types";
```

- [ ] **Step 3: `store.tsx` Store interface'ine skipped + action'lar ekle**

`src/store.tsx` Store interface'inde `togglePin` satırından SONRA (satır 44 civarı) ekle:

```typescript
  /** Paketi askıya alır/sürdürür; optimistic update, hata durumunda geri alır. */
  togglePin: (id: string) => Promise<void>;
  /** Kalıcı atlama listesi. */
  skipped: SkipEntry[];
  /** Atlama listesini yeniden çeker. */
  refreshSkipped: () => Promise<void>;
  /** Paketi kalıcı atlama listesine ekler (UI'dan anında gizler). */
  skipPackagePermanent: (id: string, name: string) => Promise<void>;
  /** Paketi atlama listesinden çıkarır (ana panele geri getirir). */
  unskipPackage: (id: string) => Promise<void>;
  /** Tüm atlanan paketleri geri getirir. */
  unskipAll: () => Promise<void>;
```

- [ ] **Step 4: `store.tsx` state tanımla**

`src/store.tsx` state tanımları bölümünde `pinned` state'inden SONRA ekle:

```typescript
  const [pinned, setPinned] = useState<Set<string>>(new Set());
  const [skipped, setSkipped] = useState<SkipEntry[]>([]);
```

Import bölümüne `SkipEntry` ekle (mevcut import listesinde):

```typescript
import type {
  // ... mevcut tipler ...
  SkipEntry,
} from "./types";
```

- [ ] **Step 5: `refreshSkipped` action ekle**

`src/store.tsx` `refreshWinget` action'ından SONRA `refreshSkipped` ekle:

```typescript
  const refreshSkipped = useCallback(async () => {
    try {
      setSkipped(await api.skipListGet());
    } catch (e) {
      pushLog(`Atlama listesi alınamadı: ${errText(e)}`, "error");
    }
  }, [pushLog]);
```

- [ ] **Step 6: `skipPackagePermanent`, `unskipPackage`, `unskipAll` action'ları ekle**

`togglePin` action'ından SONRA ekle:

```typescript
  const skipPackagePermanent = useCallback(
    async (id: string, name: string) => {
      // Optimistic: anında listeden gizle.
      setWinget((prev) => (prev ? prev.filter((p) => p.id !== id) : prev));
      setSkipped((prev) => [
        { id, name, reason: "manual", addedAt: `epoch:${Date.now() / 1000}` },
        ...prev,
      ]);
      try {
        await api.skipListAdd(id, name, "manual");
        pushLog(`⏭ ${name} kalıcı atlama listesine eklendi.`, "info");
      } catch (e) {
        // Geri al
        pushLog(`Atlama başarısız: ${errText(e)}`, "error");
        refreshWinget().catch(() => {});
        refreshSkipped().catch(() => {});
      }
    },
    [pushLog, refreshWinget, refreshSkipped],
  );

  const unskipPackage = useCallback(
    async (id: string) => {
      setSkipped((prev) => prev.filter((s) => s.id !== id));
      try {
        await api.skipListRemove(id);
        pushLog(`↩ Paket geri getirildi, ana panel yenileniyor…`, "info");
        await refreshWinget();
      } catch (e) {
        pushLog(`Geri getirme başarısız: ${errText(e)}`, "error");
        refreshSkipped().catch(() => {});
      }
    },
    [pushLog, refreshWinget, refreshSkipped],
  );

  const unskipAll = useCallback(async () => {
    const ids = skipped.map((s) => s.id);
    setSkipped([]);
    try {
      for (const id of ids) {
        await api.skipListRemove(id);
      }
      pushLog("↩ Tüm atlanan paketler geri getirildi.", "info");
      await refreshWinget();
    } catch (e) {
      pushLog(`Geri getirme başarısız: ${errText(e)}`, "error");
      refreshSkipped().catch(() => {});
    }
  }, [skipped, pushLog, refreshWinget, refreshSkipped]);
```

- [ ] **Step 7: Context value'ya ekle**

`src/store.tsx` context value'da `togglePin,` satırından SONRA ekle:

```typescript
        pinned,
        togglePin,
        skipped,
        refreshSkipped,
        skipPackagePermanent,
        unskipPackage,
        unskipAll,
```

- [ ] **Step 8: Açılışta `refreshSkipped` çağır**

`src/store.tsx` açılış effect'inde (satır 554 civarı, `refreshWinget().catch` yanına):

```typescript
    if (platform === "windows") {
      refreshWinget().catch(() => {});
      refreshSkipped().catch(() => {});
    }
```

- [ ] **Step 9: Typecheck**

```bash
npm run build 2>&1 | findstr /C:"error" /C:"Error"
```

Expected: hata yok (build başarılı).

Eğer hata varsa: `SkipEntry` import edildi mi, action'lar context value'da mı kontrol et.

- [ ] **Step 10: Commit**

```bash
git add src/types.ts src/lib/api.ts src/store.tsx
git commit -m "feat(frontend): skip listesi store + API + tipler

SkipEntry tipi, skipListAdd/Remove/Get API, store'da skipped state +
refreshSkipped/skipPackagePermanent/unskipPackage/unskipAll action'lari.
skipPackagePermanent optimistic (aninda gizle), unskipPackage geri getirip
refreshWinget cagirir. Acilista refreshSkipped cagrilir.

Ref: docs/superpowers/specs/2026-07-22-permanent-skip-autopin-design.md"
```

---

## Task 5: `SkipModal.tsx` — Geri Getirme Modalı

**Files:**
- Create: `src/components/SkipModal.tsx`

Modal pencere — atlanan paketleri listeler, tek tek veya toplu geri getirir.

- [ ] **Step 1: Mevcut UI bileşenlerini kontrol et (modal için)**

```bash
powershell -Command "Select-String -Path src/components/ui.tsx -Pattern 'export function|export const' | Select-Object LineNumber,Line"
```

Mevcut UI bileşenlerini gör (Button, Card, Badge, EmptyState vb.). Modal için `Button` ve `Badge` kullanılacak.

- [ ] **Step 2: `SkipModal.tsx` oluştur**

`src/components/SkipModal.tsx` dosyasını oluştur:

```tsx
import { Ban, RotateCcw, X } from "lucide-react";
import { useStore } from "../store";
import { Badge, Button } from "./ui";

/** Kalıcı atlama listesini gösteren ve geri getirme sağlayan modal. */
export function SkipModal({ onClose }: { onClose: () => void }) {
  const { skipped, unskipPackage, unskipAll } = useStore();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Başlık */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Ban size={18} className="text-amber-400" />
            <h2 className="text-base font-semibold text-white">
              Atlanan Paketler
            </h2>
            {skipped.length > 0 && (
              <Badge tone="amber">{skipped.length}</Badge>
            )}
          </div>
          <button
            onClick={onClose}
            className="text-slate-500 transition-colors hover:text-slate-300"
          >
            <X size={18} />
          </button>
        </div>

        {/* İçerik */}
        <div className="max-h-96 overflow-y-auto p-4">
          {skipped.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Atlanan paket yok.
            </p>
          ) : (
            <ul className="space-y-2">
              {skipped.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-800/40 p-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={
                          entry.reason === "auto-failed"
                            ? "h-2 w-2 shrink-0 rounded-full bg-rose-500"
                            : "h-2 w-2 shrink-0 rounded-full bg-amber-400"
                        }
                      />
                      <p className="truncate text-sm font-medium text-slate-200">
                        {entry.name}
                      </p>
                    </div>
                    <div className="mt-1 flex items-center gap-2 pl-4">
                      <span className="truncate text-xs text-slate-500">
                        {entry.id}
                      </span>
                      <Badge tone={entry.reason === "auto-failed" ? "rose" : "amber"}>
                        {entry.reason === "auto-failed" ? "otomatik" : "manuel"}
                      </Badge>
                    </div>
                  </div>
                  <Button
                    variant="subtle"
                    className="!px-3 !py-1.5 text-xs"
                    onClick={() => void unskipPackage(entry.id)}
                  >
                    <RotateCcw size={12} /> Geri Getir
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Alt bar */}
        {skipped.length > 0 && (
          <div className="flex justify-end border-t border-slate-800 px-5 py-3">
            <Button variant="ghost" onClick={() => void unskipAll()}>
              <RotateCcw size={14} /> Tümünü Geri Getir
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Typecheck**

```bash
npm run build 2>&1 | findstr /C:"error" /C:"Error"
```

Expected: hata yok.

Eğer `Badge tone` ile tip hatası olursa, `src/components/ui.tsx` Badge bileşeninin desteklediği tone değerlerini kontrol et (`amber`, `rose` olmalı).

- [ ] **Step 4: Commit**

```bash
git add src/components/SkipModal.tsx
git commit -m "feat(ui): SkipModal — geri getirme modal penceresi

Atlanan paketleri listeler (manuel/otomatik ayrimi renkli noktalarla).
Tek tek 'Geri Getir' veya 'Tumunu Geri Getir'. Disa tiklayinca kapanir.

Ref: docs/superpowers/specs/2026-07-22-permanent-skip-autopin-design.md"
```

---

## Task 6: WingetView Entegrasyonu — Atla Butonu + Modal Erişimi

**Files:**
- Modify: `src/components/WingetView.tsx`

Her satıra kalıcı "Atla" butonu + başlık çubuğuna "Atlananlar" modal erişim butonu.

- [ ] **Step 1: Import'a SkipModal ve ikonlar ekle**

`src/components/WingetView.tsx` import bölümüne (mevcut lucide-react import'una) `Ban`, `XCircle` ekle:

```typescript
import {
  Package,
  RefreshCw,
  Search,
  Zap,
  CheckCircle2,
  AlertTriangle,
  History,
  Pin,
  PinOff,
  Globe,
  GitBranch,
  Play,
  MessageCircle,
  Music,
  Monitor,
  Shield,
  Image as ImageIcon,
  Video,
  Gamepad2,
  Coffee,
  Terminal,
  Ban,
  XCircle,
  type LucideIcon,
} from "lucide-react";
```

SkipModal import ekle (RunControls import'undan SONRA):

```typescript
import { CancelButton, PkgStatusBadge, SkipButton } from "./RunControls";
import { SkipModal } from "./SkipModal";
```

- [ ] **Step 2: WingetView'a skipped + modal state ekle**

`src/components/WingetView.tsx` useStore destructuring'ine `skipped` ve `skipPackagePermanent` ekle:

```typescript
  const {
    winget,
    wingetLoading,
    wingetError,
    refreshWinget,
    upgrade,
    upgrading,
    pkgRun,
    completed,
    lastRun,
    pinned,
    togglePin,
    skipped,
    skipPackagePermanent,
  } = useStore();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [skipModalOpen, setSkipModalOpen] = useState(false);
```

- [ ] **Step 3: Başlık çubuğuna "Atlananlar" butonu ekle**

`src/components/WingetView.tsx` başlık çubuğu butonları bölümünde (CancelButton'dan ÖNCE) ekle:

```tsx
        <div className="flex items-center gap-2">
          {skipped.length > 0 && (
            <Button
              variant="ghost"
              onClick={() => setSkipModalOpen(true)}
            >
              <Ban size={15} className="text-amber-400" /> Atlananlar
              <Badge tone="amber">{skipped.length}</Badge>
            </Button>
          )}
          <CancelButton />
```

- [ ] **Step 4: Satıra kalıcı "Atla" butonu ekle**

`src/components/WingetView.tsx` paket satırında pin toggle butonundan SONRA ekle. Mevcut pin toggle butonu:

```tsx
                        <button
                          title={isPinned ? "Sürdür (pin kaldır)" : "Askıya al"}
                          disabled={upgrading}
                          onClick={() => togglePin(p.id)}
                          className="text-slate-500 transition-colors hover:text-amber-400 disabled:opacity-40"
                        >
                          {isPinned ? <PinOff size={13} /> : <Pin size={13} />}
                        </button>
```

Bunun ardına kalıcı atla butonu ekle:

```tsx
                        <button
                          title="Kalıcı olarak atla (gizle)"
                          disabled={upgrading}
                          onClick={() => void skipPackagePermanent(p.id, p.name)}
                          className="text-slate-500 transition-colors hover:text-rose-400 disabled:opacity-40"
                        >
                          <XCircle size={13} />
                        </button>
```

- [ ] **Step 5: Modal'ı render et**

`src/components/WingetView.tsx` component return'ünün EN SONUNDA (en dış `<div>` kapanışından HEMEN ÖNCE) modal'ı ekle:

```tsx
      {skipModalOpen && <SkipModal onClose={() => setSkipModalOpen(false)} />}
    </div>
  );
}
```

Not: mevcut return `</div>` ile bitiyor; onun öncesine modal eklenir.

- [ ] **Step 6: Typecheck + build**

```bash
npm run build 2>&1 | findstr /C:"error" /C:"Error" /C:"built"
```

Expected: hata yok, `built` görünüyor.

- [ ] **Step 7: Commit**

```bash
git add src/components/WingetView.tsx
git commit -m "feat(ui): WingetView'a kalici atla butonu + Atlananlar modal erisimi

Her satirda XCircle 'Atla' butonu (kalici gizle). Baslik cubugunda
'Atlananlar' butonu (sayacli) SkipModal acar. skipPackagePermanent cagrisi
ile paket aninda listeden kaybolur.

Ref: docs/superpowers/specs/2026-07-22-permanent-skip-autopin-design.md"
```

---

## Task 7: Final Doğrulama + Push

**Files:**
- Yok — doğrulama + push.

- [ ] **Step 1: Rust derleme**

```bash
cd src-tauri && cargo build 2>&1 | findstr /C:"Finished" /C:"error"
```

Expected: `Finished`.

- [ ] **Step 2: Tüm Rust testleri**

```bash
cd src-tauri && cargo test 2>&1 | findstr /C:"test result" /C:"FAILED"
```

Expected: `test result: ok.` — mevcut + 4 yeni skip_list testi.

- [ ] **Step 3: Frontend build**

```bash
npm run build 2>&1 | findstr /C:"error" /C:"built"
```

Expected: hata yok, `built`.

- [ ] **Step 4: Branch'i push et**

```bash
git push origin feat/phase-b-windows-features
```

- [ ] **Step 5: PR'ı güncelle (yorum bırak)**

```bash
gh pr comment 12 --body "## Kalıcı Atlama + Otomatik Pin + Geri Getirme Modalı eklendi

Ref spec: \`docs/superpowers/specs/2026-07-22-permanent-skip-autopin-design.md\`

### Yeni özellikler
- **Kalıcı atlama:** Her satırda 'Atla' butonu (XCircle) — paket \`skipped.json\`'a eklenir, ana panelden gizlenir.
- **Otomatik pin:** Başarısız güncelleme otomatik atlama listesine eklenir (\`reason: auto-failed\`).
- **Geri getirme modalı:** Başlık çubuğunda 'Atlananlar' butonu (sayaç rozetli) → modal pencere, tek tek/toplu geri getirme.
- **Çalışan paket atla:** Mevcut SkipButton hem bu sefer atlar hem kalıcı listeye ekler.

### Test
- [x] \`cargo test\` — 17 test (mevcut + 4 yeni skip_list)
- [x] \`cargo build\` — derleniyor
- [x] \`npm run build\` — frontend build başarılı"
```

---

## Bitiş Kontrol Listesi

- [ ] `skip_list.rs` modülü + `dirs` crate + 3 command + 4 test
- [ ] `list_upgrades_blocking` atlananları filtreler
- [ ] `winget_upgrade` failed/error dalında otomatik pin + skip dalında kalıcı ekleme
- [ ] `SkipEntry` tipi + API + store (skipped state, 4 action)
- [ ] `SkipModal.tsx` modal pencere
- [ ] WingetView satırda "Atla" butonu + başlıkta "Atlananlar" modal erişimi
- [ ] Tüm testler pass, build başarılı
- [ ] Push edildi, PR #12 güncellendi
