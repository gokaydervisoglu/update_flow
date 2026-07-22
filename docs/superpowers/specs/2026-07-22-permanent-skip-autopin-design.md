# Kalıcı Atlama + Otomatik Pin + Geri Getirme Paneli — Tasarım

**Tarih:** 2026-07-22
**Durum:** Onaylandı
**Branch:** `feat/phase-b-windows-features` (Faz B üzerine ek)
**Kapsam:** Winget update'te kalıcı atlama, başarısız paketlerin otomatik pinlenmesi, geri getirme modalı
**Bağlantılı session:** `sess_bf6b4020` (Winget Update Atlama Özelliği Geliştirme)

## 1. Amaç

Kullanıcı winget güncellemelerinde:

1. **Kalıcı atlama** — Bir paketi "Atla" ile hem bu sefer hem kalıcı olarak güncelleme
   listesinden gizler. Uygulama kapanıp açılınca atlanan paket görünmemeye devam eder.
2. **Otomatik pin** — Başarısız olan bir güncelleme otomatik olarak atlama listesine
   eklenir (kullanıcı tekrar denemek isteyene kadar gizlenir).
3. **Geri getirme** — Atlanan paketler bir modal pencerede listelenir; kullanıcı oradan
   tek tek veya toplu olarak geri getirebilir.

## 2. Kararlar

| Konu | Karar |
|------|-------|
| Depolama | Sadece uygulamada JSON (`skipped.json`), Tauri app veri dizininde |
| winget pin kullanımı | HAYIR — kalıcı atlama winget pin'den bağımsız. winget pin (Faz A backend) farklı amaç (sistem genelinde sürüm kilidi) için korunur |
| Manuel "Atla" + çalışan paket atlama | Aynı listeye gider; çalışan paket atlanınca hem bu sefer geçilir hem kalıcı gizlenir |
| Başarısız paket otomatik pin | JSON atlama listesine `reason: "auto-failed"` olarak eklenir |
| Geri getirme arayüzü | Modal pencere (ayrı sekme değil, sidebar'ı kalabalıkştırmaz) |
| İptal mekanizmaları | Mevcut 3'lü menü (Safe İptal / Zorla Durdur / Tümünü Durdur) korunur — değişiklik yok |

## 3. Veri Modeli

### `skipped.json`

Uygulama veri dizininde:
- Windows: `%APPDATA%/UpdateFlow/skipped.json`
- Linux: `~/.local/share/UpdateFlow/skipped.json`

```json
{
  "packages": [
    {
      "id": "Some.Vendor",
      "name": "Vendor App",
      "reason": "manual",
      "addedAt": "2026-07-22T10:30:00Z"
    },
    {
      "id": "Failed.Package",
      "name": "Failed App",
      "reason": "auto-failed",
      "addedAt": "2026-07-22T11:45:00Z"
    }
  ]
}
```

- **Manuel "Atla"** → `reason: "manual"`
- **Başarısız güncelleme** → `reason: "auto-failed"`
- İki durum aynı listeye gider; `reason` alanı UI'da rozet olarak gösterilir
- `addedAt` ISO 8601 zaman damgası (sıralama ve gösterim için)

### Rust tipleri

```rust
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SkipEntry {
    pub id: String,
    pub name: String,
    pub reason: String,      // "manual" | "auto-failed"
    pub added_at: String,    // ISO 8601
}

#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SkipList {
    pub packages: Vec<SkipEntry>,
}
```

## 4. Mimari — 4 Bileşen

### Bileşen 1: `skip_list.rs` (backend, yeni modül)

JSON depolama katmanı. Atomik yazım (önce `.tmp` dosyasına yaz, sonra rename).

**Dosya yolu çözümleme:**
```rust
fn skip_list_path() -> Result<PathBuf, String> {
    let dir = tauri::api::path::app_data_dir(...)?;
    // veya dirs crate ile APPDATA/XDG_DATA_HOME
    Ok(dir.join("UpdateFlow").join("skipped.json"))
}
```

**Fonksiyonlar:**
- `read() -> SkipList` — dosyayı okur, yoksa boş döner
- `write(list: &SkipList) -> Result<(), String>` — atomik yazım
- `add(id, name, reason)` — ekler (ID zaten varsa günceller)
- `remove(id)` — çıkarır
- `contains(id) -> bool` — hızlı kontrol
- `ids() -> HashSet<String>` — filtreleme için

**Tauri command'leri:**
```rust
#[tauri::command]
pub async fn skip_list_add(id: String, name: String, reason: String) -> Result<(), String>

#[tauri::command]
pub async fn skip_list_remove(id: String) -> Result<(), String>

#[tauri::command]
pub async fn skip_list_get() -> Result<Vec<SkipEntry>, String>
```

Hepsi `spawn_blocking` içinde (dosya I/O). `lib.rs` invoke_handler'a kaydedilir.

### Bileşen 2: Backend Filtreleme

`commands.rs`'te `list_upgrades_blocking` fonksiyonu, `parse_upgrade_table` sonrası
`skip_list`'teki ID'leri eleme uygular:

```rust
fn list_upgrades_blocking() -> Result<Vec<WingetPackage>, String> {
    // ... mevcut winget çağrısı ...
    let mut pkgs = parse_upgrade_table(&text);
    // Atlanan paketleri filtrele
    let skipped = skip_list::ids()?;
    pkgs.retain(|p| !skipped.contains(&p.id));
    // ... icon çözümleme (mevcut) ...
    Ok(pkgs)
}
```

Kullanıcı `refreshWinget()` çağırdığında zaten filtrelenmiş liste gelir — frontend'de
ekstra filtreleme gerekmez.

### Bileşen 3: Otomatik Pin (Başarısız Paket)

`commands.rs` `winget_upgrade` for-loop'unda `Ok(false)` (failed) dalında:

```rust
Ok(false) => {
    // Skip öncelikli (mevcut)
    if state.skip_requested.swap(false, Ordering::SeqCst) {
        // Çalışan paket atlandı → hem geç hem kalıcı
        let _ = skip_list::add(id, name, "manual");
        emit_status(&app, id, "skipped", Some("Kullanıcı atladı"));
        continue;
    }
    all_ok = false;
    if state.force_kill.swap(false, Ordering::SeqCst) {
        emit_status(&app, id, "cancelled", Some("Kullanıcı durdurdu"));
    } else {
        // BAŞARISIZ → otomatik pin
        emit_status(&app, id, "failed", Some("winget hata koduyla sonlandı"));
        let _ = skip_list::add(id, &name, "auto-failed");
        emit(&app, format!("📌 {} başarısız oldu, atlama listesine eklendi.", id), "info");
    }
}
```

Not: `name` alanı için — `winget_upgrade` başında `ids.is_empty()` dalında zaten
`list_upgrades_blocking()` çağrılıyor; bu çağrıdan `HashMap<String, String>`
(ID→name) oluşturulur. `ids` boş değilse (seçili güncelleme) name bilinmiyor olabilir;
bu durumda `name = id` olarak kaydedilir (geri getirme panelinde ID gösterilir,
sonraki taramada doğru name ile güncellenmez ama kritik değil). Basit ve çalışır.

### Bileşen 4: `SkipModal.tsx` (frontend, yeni bileşen)

Modal pencere. WingetView başlık çubuğunda "Atlananlar" butonundan açılır.

**Erişim butonu (WingetView.tsx başlık çubuğu):**
```
Uygulama Güncellemeleri   [⊘ Atlananlar · 3]  [⟳ Yeniden Tara]  [⚡ Tümünü Güncelle]
```

Sayı rozeti `skipped.length`. Boşsa buton gizlenir veya soluk gösterilir.

**Modal içeriği:**
```
┌──────────────────────────────────────────────────────────┐
│  Atlanan Paketler                                    [×]  │
├──────────────────────────────────────────────────────────┤
│                                                          │
│  🟡 Vendor App                    [manuel]               │
│     Some.Vendor                                          │
│                                  [ ↩ Geri Getir ]        │
│                                                          │
│  🔴 Failed App                    [otomatik]             │
│     Failed.Package · 22 Tem 2026                         │
│                                  [ ↩ Geri Getir ]        │
│                                                          │
├──────────────────────────────────────────────────────────┤
│  [ Tümünü Geri Getir ]                                   │
└──────────────────────────────────────────────────────────┘
```

- Manuel atlananlar → sarı nokta (🟡), "manuel" rozeti
- Otomatik (başarısız) → kırmızı nokta (🔴), "otomatik" rozeti + tarih
- "Geri Getir" → `unskipPackage(id)` → `skip_list_remove(id)` → anında listeden düşer
- "Tümünü Geri Getir" → tüm ID'ler için `skip_list_remove` → liste temizlenir
- Modal kapandıktan sonra `refreshWinget()` çağrılır → geri getirilen paketler ana panelde görünür

**Store değişiklikleri (store.tsx):**
- `skipped: SkipEntry[]` state
- `refreshSkipped()` → `api.skipListGet()`
- `skipPackagePermanent(id, name)` → `api.skipListAdd(id, name, "manual")` + `refreshSkipped()` + `refreshWinget()`
- `unskipPackage(id)` → `api.skipListRemove(id)` + `refreshSkipped()` + `refreshWinget()`
- `unskipAll()` → tüm ID'ler için `api.skipListRemove` + `refreshSkipped()` + `refreshWinget()`

**api.ts:**
```typescript
skipListAdd: (id: string, name: string, reason: string) =>
  invoke<void>("skip_list_add", { id, name, reason }),
skipListRemove: (id: string) => invoke<void>("skip_list_remove", { id }),
skipListGet: () => invoke<SkipEntry[]>("skip_list_get"),
```

**types.ts:**
```typescript
export interface SkipEntry {
  id: string;
  name: string;
  reason: "manual" | "auto-failed";
  addedAt: string;
}
```

## 5. WingetView Değişiklikleri

### Satır başına "Atla" butonu (kalıcı)

Pin toggle butonunun yanında yeni bir buton. Eject/XCircle tarzı ikon.
Tıklayınca `skipPackagePermanent(id, name)` → paket anında listeden kaybolur.

### "Atlananlar" erişim butonu

Başlık çubuğunda, sayaç rozetiyle.

### Mevcut SkipButton ile ilişki

| Buton | Nerede | Davranış |
|-------|--------|----------|
| SkipButton (mevcut, üst bar) | Upgrade sırasında | Çalışan paketi atla + sıradakine geç + kalıcı listeye ekle |
| Atla (satır, yeni) | Her satırda, update dışında | Kalıcı listeye ekle, anında gizle |

İkisi de aynı `skip_list`'e yazar.

## 6. Uygulama Açılış Akışı

```
App açılış
    │
    ├── refreshSkipped()  → skipped state doldurulur
    │
    └── refreshWinget()   → backend skip_list ile filtrelenmiş liste döner
                            (atlanan paketler kullanıcıya görünmez)
```

## 7. Platform Notları

- **Windows:** `%APPDATA%/UpdateFlow/skipped.json`
- **Linux:** `~/.local/share/UpdateFlow/skipped.json`
- Dosya yolu `dirs` crate veya Tauri `app_data_dir` ile çözümlenir
- Platforma özel kod yok — JSON oku/yaz her ikisinde aynı

## 8. Test Stratejisi

- `skip_list.rs` birim testleri: add/remove/contains/ids, bozuk JSON toleransı,
  atomik yazım
- Backend filtreleme testi: `list_upgrades_blocking` atlananları eleme uygular
- Otomatik pin: entegrasyon testi zor (winget gerekir) — manuel test
- Frontend: `npm run build` typecheck

## 9. Scope Dışı (YAGNI)

- **winget pin entegrasyonu** — Kalıcı atlama JSON'da; winget pin ayrı amaç korunur
- **Atlama sebebi metni** — Sadece "manual"/"auto-failed", serbest metin yok
- **Toplu atlama** — Tek tek atla butonu yeterli
- **Atlama geçmişi/silme onayı** — Geri getirme her zaman mümkün, onay gereksiz
- **İptal mekanizması değişikliği** — Mevcut 3'lü menü korunur (kullanıcı "geç" dedi)

## 10. Teknik Referanslar

- winget CLI `--exclude` bayrağı yok (GitHub #3851, #4498, #4651 açık)
- `dirs` crate: https://docs.rs/dirs/latest/dirs/
- Tauri 2 app_data_dir: https://v2.tauri.app/reference/javascript/api/namespacepath/
- Atomik dosya yazımı: yaz → fsync → rename
