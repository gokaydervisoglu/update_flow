# UpdateFlow — Toplu Geliştirme Planı (Master Plan)

**Tarih:** 2026-07-22
**Durum:** Onaylandı
**Sahip:** Gökay DERVİŞOĞLU
**Kapsam:** Tüm açık issue'lar (#6, #7, #9), açık PR (#10) ve dead branch'lerin yönetimi

## 1. Amaç

Uygulamada yarıda kalmış geliştirmeleri toparlamak. Mevcut tüm branch'ler,
PR'lar ve issue'lar incelendi; bu doküman tümünü 3 faza ayrılmış tek bir
geliştirme planında birleştirir.

Her faz ayrı branch + PR + release ile çıkar. Fazlar ardışıktır (A → B → C)
çünkü her biri bir öncekinin temiz main'ine dayanır.

## 2. Mevcut Durum Tespiti (İnceleme Özeti)

### Branch durumu (inceleme anı)

| Branch | Remote | main ile ilişki | Durum |
|--------|--------|-----------------|-------|
| `main` | ✅ origin/main (e012d39, v0.3.0) | — | Güncel |
| `feat/linux-applications-tab` | ✅ origin'de | 2 ahead / 0 behind | PR #10 MERGEABLE, CI yeşil |
| `feat/winget-pin` | ❌ Remote silinmiş | 3 ahead / 22 behind | Diverged + orphan |
| `feat/winget-cancel-skip` | ❌ Remote silinmiş | 3 ahead / 22 behind | Diverged + orphan |
| `feat/linux-support` | ❌ Remote silinmiş | PR #5 merged | Çöp (silinmeli) |

### Kritik keşif: Cancel zaten main'de

`feat/winget-cancel-skip` branch'i rebase'e dirençli çünkü **mevcut main (PR #4
/ Faz 1) cancel mekanizmasını çoktan içeriyor** — dahası branch'dekinden daha
gelişmiş:

```rust
// MEVCUT MAİN — commands.rs
pub struct UpgradeState {
    pub child: Mutex<Option<std::process::Child>>,
    pub cancel_requested: AtomicBool,
    pub force_kill: AtomicBool,
}
pub async fn cancel_upgrade(app, force: bool)   // force/non-force ayrımı
pub async fn kill_all_winget(app)                // sahipsiz süreç temizliği
// + per-package status tracking (queued/running/success/failed/cancelled)
// + update-progress olayları (yüzde takibi)
```

Bu yüzden `feat/winget-cancel-skip`'in cancel kısmı **gereksiz**. Sadece
**skip** kısmı değerli ve Faz B'de mevcut main mimarisine göre yeniden yazılacak.

### Özellik bazında main durumu

| Özellik | main'de var mı? | Aksiyon |
|---------|-----------------|---------|
| Cancel (iptal) | ✅ Evet (gelişmiş) | Branch gereksiz |
| Skip (atlama) | ❌ Yok | Faz B'de yeniden yaz |
| Pin/hold | ❌ Yok | Backend kurtar + frontend Faz B'de |
| Linux uygulamalar sekmesi | ❌ Yok | PR #10 Faz A'da merge |
| npm global güncelleme | ✅ Var ama BUG | Faz C'de fix |
| Tray/arka plan | ❌ Yok | Faz B'de ekle |
| App icon'ları | ❌ Yok | Faz B'de ekle |

### PR'lar

- **#10** (Açık) `feat/linux-applications-tab` → Linux uygulamalar sekmesi,
  +766 satır, MERGEABLE, CI pass
- #5, #4, #3, #2, #1 → Hepsi MERGED

### Issue'lar

- **#9** (Windows Panel - OPEN): winget skip ⬜, arka planda çalışma ⬜,
  app icon'ları ⬜ + pin/hold ✅ (yanlış işaretli, main'de yok)
- **#8** (Uygulamalar Sekmesi - CLOSED): PR #10 bunu yapıyor, merge sonrası bağla
- **#7** (npm Global Paneli - OPEN): npm global paketleri güncellenmiyor (BUG)
- **#6** (Linux Panel - OPEN): İptal gerçekten iptal ediyor mu? + buton adı

## 3. Kararlar

| Konu | Karar |
|------|-------|
| İlerleme modeli | Faz bazlı (A → B → C), her faz ayrı branch + PR + release |
| Branch temizliği | Dead branch'ler (linux-support, winget-cancel-skip, winget-pin) Faz A'da silinir |
| Pin backend | `feat/winget-pin`'in `parse_pin_list` + testleri kurtarılır, frontend Faz B'de |
| Skip özelliği | Mevcut `UpgradeState`'e kooperatif skip eklenir (branch'den değil, main mimarisine göre) |
| Arka plan | Tray + minimize (X → gizle, tray ikonu, bildirim) |
| App icon'ları | Önce Windows API (SHGetFileInfo) ile `.exe` icon çek, olmazsa publisher bazlı Lucide fallback |
| Linux cancel | Sadece doğrula + çalışmıyorsa butonu gizle (Linux'e cancel eklenmez) |
| Buton adı | "winget durdur" → "Zorla Durdur" |
| Versiyonlama | A=v0.4.0, B=v0.5.0, C=v0.5.1 (semantic versioning) |

## 4. Faz A — Temiz Taban (v0.4.0)

**Hedef:** Tüm sonraki çalışma için temiz, güncel bir main oluşturmak.

**Branch:** `feat/phase-a-clean-base`

### A1 — PR #10 Merge

- `feat/linux-applications-tab` doğrudan merge (MERGEABLE + CI yeşil)
- İçerik: `linux/applications.rs` (360 satır) + `LinuxApplicationsView.tsx`
  (257 satır) + Sidebar/Dashboard entegrasyonu
- Merge commit message: `fixes #8` → Issue #8 otomatik kapanır
- CI Linux deb/AppImage + Windows NSIS + Frontend typecheck/build hepsi yeşil

### A2 — Dead Branch Temizliği

Local'den silinecek:
- `feat/linux-support` (PR #5 merged, gereksiz)
- `feat/winget-cancel-skip` (cancel main'de, skip Faz B'de yeniden yazılır)
- `feat/winget-pin` (backend'i A3 sonrası silinecek)

### A3 — Pin Backend Port

`feat/winget-pin`'den mevcut main mimarisine **port edilen kod**:

**`winget.rs`:**
- `parse_pin_list(output: &str) -> Vec<String>` — 60 satır, `winget pin list`
  çıktısını ayrıştırır (header + `-----` ayraç + ID sütunu)
- 4 birim testi: `parses_pin_list_english`, `parses_pin_list_turkish`,
  `pin_list_empty_when_no_pins`, `pin_list_ignores_summary_lines`

**`commands.rs` — 3 yeni command:**
```rust
pub async fn winget_pin_add(id: String) -> Result<(), String>
pub async fn winget_pin_remove(id: String) -> Result<(), String>
pub async fn winget_pin_list() -> Result<Vec<String>, String>
```
Hepsi `hidden_command` + `WINGET_COMMON_ARGS` kullanır (mevcut desen).

**`lib.rs`:** `invoke_handler`'a 3 command kaydı.

**Kurtarılmayan (Faz B'de yeniden yazılır):** `WingetView.tsx`, `store.tsx`
pinned state, `api.ts` — mevcut main UI/API desenlerine göre.

### Faz A Test Stratejisi

- `cargo test` — `parse_pin_list` testleri geçer
- `cargo check` (Windows + Linux) — derleme
- `tsc --noEmit` — frontend tip kontrolü (pin backend frontend değişikliği yok)
- PR #10 CI zaten yeşil

### Faz A Çıktıları

- ✅ Linux uygulamalar sekmesi canlıda
- ✅ Temiz branch listesi
- ✅ Pin backend hazır (frontend Faz B'de)
- ✅ Issue #8 kapalı

## 5. Faz B — Windows Özellikleri (v0.5.0)

**Hedef:** Issue #9'un 4 maddesi.

**Branch:** `feat/phase-b-windows-features`

### B1 — Skip (Atlama) Özelliği

Mevcut `UpgradeState`'e kooperatif skip eklenir. Mevcut `cancel_requested` /
`force_kill` desenine paralel.

**`commands.rs` değişiklikleri:**
```rust
pub struct UpgradeState {
    // ... mevcut alanlar ...
    pub skip_requested: AtomicBool,  // YENİ
}

pub async fn skip_package(app: AppHandle) -> Result<(), String> {
    state.skip_requested.store(true, Ordering::SeqCst);
    kill_active_child(&state);  // aktif installer'ı öldür
    Ok(())
}
```

**`stream_winget` byte loop:** cancel kontrolünün yanına skip kontrolü eklenir.
Skip yakalanınca: `child` öldür, `state.child` temizle, `return false`.

`stream_winget`'in dönüşü (`bool`) tek başına skip'i ayırt edemez (hem skip hem
failed `false` döner). Bu yüzden **skip ayrımı `winget_upgrade` for-loop'unda
`skip_requested` flag'ini kontrolle** yapılır:

```rust
// winget_upgrade for-loop (stream_winget çağrısından sonra):
if state.skip_requested.swap(false, Ordering::SeqCst) {
    emit_status(&app, id, "skipped", Some("Kullanıcı atladı"));
    continue;  // sonraki paket — all_ok değişmez
}
// skip değilse, stream_winget'in false dönüşü = failed
all_ok = false;
emit_status(&app, id, "failed", ...);
```

Skip tek seferlik — flag `swap` ile okunurken sıfırlanır, böylece sonraki paket
etkilenmez.

**Frontend:**
- `store.tsx`: `skipPackage()` action, `multiPackage` (queue.length > 1) state
- `RunControls.tsx`: `SkipButton` — sadece çoklu pakette görünür, `SkipForward`
  ikonu
- `upgrade()` içinde `setMultiPackage(ids.length > 1)`, finally'de reset

### B2 — Pin/Hold Özelliği (Frontend)

A3'teki backend üzerine frontend.

**`store.tsx`:**
- `pinned: Set<string>` state
- `refreshWinget` paralel `wingetPinList()` çağırır (`Promise.all`)
- `togglePin(id)` — pinned ise `wingetPinRemove`, değilse `wingetPinAdd`; hata
  olursa toggle geri al + log

**`WingetView.tsx`:** Her satırda pin toggle butonu:
- Pin'li değilse: "Askıya Al" butonu
- Pin'li ise: "Sürdür" butonu + `Badge tone="amber"` "askıda" rozeti, satır
  hafif soluk
- Tekil "Güncelle" pin'li pakette hala çalışır (`winget upgrade --id` pin'i
  geçersiz kılar)

### B3 — Tray + Minimize (Arka Planda Çalışma)

Tauri 2 `tray-icon` + `notification` plugin'leri.

**`tauri.conf.json`:** `trayIcon` config (icon dosyası, tooltip).

**`lib.rs`:**
- `tauri::RunEvent::CloseRequested` yakala → `api.prevent_exit()` + window gizle
- Tray ikonu oluştur: tık → `window.show()`, sağ tık menü → "Göster" / "Tamamen Çık"
- Güncelleme tamamlanınca `tauri_plugin_notification` ile sistem bildirimi
  (sadece pencere gizliyse)

**Platform koruması:** Tray Windows'ta çalışır; Linux'ta close = gerçek kapatma
(Faz C'de Linux cancel gizlendiği için tutarlı). `#[cfg(windows)]` ile koru.

**Frontend:** `useTray` hook'u opsiyonel — tray davranışı tamamen backend'de.

### B4 — Uygulama Icon'ları

**Strateji:** Önce Windows API, olmazsa publisher bazlı Lucide fallback.

**Backend (`commands.rs` + yeni `icons.rs` modülü):**
- `winget_list_upgrades` çıktısını zenginleştir: her pakete `icon_path: Option<String>`
- Windows API ile `.exe`'den icon çek:
  - `winget list` çıktısından veya registry'den (`HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall`)
    paketin kurulum yolunu bul
  - `SHGetFileInfo` veya `ExtractIconExW` ile `.exe`'den HICON al
  - PNG'ye çevir, app data dizinine (`%APPDATA%/UpdateFlow/icons/`) cache'le
  - Base64 veya asset protocol ile frontend'e ver
- Async + cache → UI bloklanmaz

**Fallback (Windows API başarısızsa):**
- Publisher ID'ye göre Lucide ikonu eşleştir:
  - `Microsoft.*` → Shield/Globe, `Google.*` → Globe, `Git.Git` → GitBranch,
    `VideoLAN.*` → Play, vs.
- Eşleşme yoksa genel `Package` ikonu

**Frontend (`WingetView.tsx`):** Satır başında `<img>` (base64) veya Lucide ikonu.

### Faz B Test Stratejisi

- `cargo test` + `cargo check` (Windows'ta icon çekme kodu `#[cfg(windows)]`)
- `tsc --noEmit`
- Elle test:
  - Çoklu paket → upgrade → Skip ile atla → Cancel ile durdur
  - Paket → Askıya Al → "Tümünü Güncelle" → atlandı → Sürdür
  - X ile kapat → tray ikonu → tıkla geri aç → "Tamamen Çık"
  - WingetView satırlarında icon'lar görünür

### Faz B Riskleri

| Risk | Azaltma |
|------|---------|
| Skip + cancel race | Reset-at-start (mevcut) + `SeqCst` ordering |
| Tray Linux'ta yok | `#[cfg(windows)]` ile koru; Linux'ta close = gerçek kapatma |
| Icon çekme yavaş | Async + disk cache, UI bloklanmaz |
| `taskkill /F /T` yarım installer | winget `--silent` rollback dener; kabul edilebilir |
| Windows API karmaşıklığı | Fallback Lucide her zaman çalışır |

### Faz B Çıktıları

- ✅ Skip + Pin özellikleri (Issue #9 maddeleri)
- ✅ Arka planda çalışma + bildirim (Issue #9)
- ✅ App icon'ları (Issue #9)
- ✅ Issue #9 tamamen kapatılabilir

## 6. Faz C — Bug Fix'ler (v0.5.1)

**Hedef:** Issue #7 (npm bug) + Issue #6 (Linux cancel + buton adı).

**Branch:** `fix/phase-c-bugs`

### C1 — npm Global Paketleri Güncellenmiyor (Issue #7)

**Sorun:** `npm_upgrade` backend'i var (`linux/mod.rs`) ama "npm Global
Paketleri güncellenmiyor".

**Investigasyon (systematic-debugging yaklaşımı):**
1. **Kodu oku:** `npm_upgrade` → `npm update -g <pkgs>` çağırır
2. **Hipotezler:**
   - `npm update -g` eski npm sürümlerinde `install -g pkg@latest` gerektirir
   - `stream::run_and_stream` çıktıyı doğru stream etmiyor olabilir
   - Yetki sorunu (npm global dizini izinleri — root ile bozulabilir)
   - `parse_npm_outdated` yanlış paket adları döndürüyor
3. **Test:** Gerçek npm global paketi ile manuel test, log akışını izle
4. **Fix:** Root cause'a göre — `npm install -g pkg@latest`'e geçiş, yetki
   düzeltmesi, veya parser düzeltmesi

### C2 — Linux İptal Doğrulama (Issue #6 Madde 1)

**Sorun:** `cancel_upgrade` / `kill_active_child` Windows-specific
(`taskkill /F /T`). Linux'ta apt/snap/npm süreci için cancel mekanizması yok.
Kullanıcı Linux'ta İptal'e basınca muhtemelen hiçbir şey olmaz.

**Karar:** Sadece doğrula + gizle (Linux'e cancel eklenmez, scope dışı).

**Aksiyon:**
- Test et: Linux'ta İptal butonu ne yapıyor? (muhtemelen no-op)
- `RunControls.tsx`: Linux platformunda İptal/Zorla Durdur butonlarını gizle
  (cancel Windows-specific). `platform === "windows"` kontrolü.
- Kullanıcıya net mesaj: Linux güncellemeleri (apt/snap) root işlemi olduğundan
  cancel desteklenmez.

### C3 — "Zorla Durdur" Buton Adı (Issue #6 Madde 2)

**Sorun:** `killWinget` → "winget durdur" butonu adı düzeltilmeli.

**Aksiyon:** `RunControls.tsx` / `Dashboard.tsx` içindeki buton metnini
"Zorla Durdur" yap. Tooltip: "Tüm winget süreçlerini (sahipsiz kalanlar dahil)
süreç ağaçlarıyla birlikte sonlandırır."

### Faz C Test Stratejisi

- `tsc --noEmit`
- Linux'ta elle test: İptal butonu gizli, npm güncelleme çalışıyor
- Windows'ta elle test: "Zorla Durdur" butonu doğru metin

### Faz C Çıktıları

- ✅ npm global güncelleme çalışıyor (Issue #7)
- ✅ Linux İptal butonu gizli veya doğru mesaj (Issue #6 madde 1)
- ✅ "Zorla Durdur" buton adı (Issue #6 madde 2)
- ✅ Issue #6, #7 kapatılabilir

## 7. Mimari Prensipler (Tüm Fazlar)

1. **Mevcut main mimarisine uyum** — `UpgradeState` (Rust) ve `store.tsx` (React)
   desenlerine sadık kal. Branch'lerin aksine mevcut yapıyı değiştirme.
2. **Platform izolasyonu** — `#[cfg(windows)]` / `#[cfg(target_os="linux")]`
   korumaları korunacak. Windows binary'sine Linux kodu girmeyecek (ve tersi).
3. **Kooperatif iptal/skip** — mevcut `cancel_requested` / `force_kill`
   AtomicBool desenini genişlet (`skip_requested` ekle).
4. **TDD** — her backend değişikliğinde Rust birim testleri, parser'lar için
   TR+EN örnekleri (mevcut `winget.rs` test deseni).
5. **YAGNI** — scope dışı özellikler eklenmez (Linux cancel, pin notu, vb.).
6. **Reset-at-start** — `winget_upgrade` başında flag'leri sıfırla (mevcut desen).

## 8. Sıralama ve Bağımlılıklar

```
Faz A (v0.4.0) ── PR #10 merge + temizlik + pin backend
    │
    ▼
Faz B (v0.5.0) ── Skip + Pin frontend + Tray + Icon'lar  (Faz A'nın pin backend'ine bağımlı)
    │
    ▼
Faz C (v0.5.1) ── npm fix + Linux cancel doğrulama + buton adı  (bağımsız)
```

Faz A ön koşul: pin backend olmadan B2 (Pin frontend) yapılamaz. Faz C bağımsız
ama en sona bırakıldı çünkü özellik önceliği daha yüksek.

## 9. Scope Dışı (YAGNI)

- **Linux cancel altyapısı** — Karar: doğrula + gizle. Linux'e cancel eklenmez.
- **Pin notu/sebebi** — İleride eklenebilir.
- **Windows Update (UsoClient) cancel** — UsoClient kontrol dışı çalışır.
- **GPU/NVIDIA driver cancel** — winget sürecinden ayrı.
- **Pin sırasında ilerleme gösterimi** — pin anlık işlem, ilerleme yok.

## 10. Versiyon ve Release Planı

| Faz | Versiyon | İçerik | Issue'lar |
|-----|----------|--------|-----------|
| A | v0.4.0 | PR #10 + temizlik + pin backend | #8 |
| B | v0.5.0 | Skip + Pin + Tray + Icon'lar | #9 |
| C | v0.5.1 | npm fix + Linux cancel + buton adı | #6, #7 |

Her faz tag + GitHub Release (mevcut CI `v*` etiketinde Release yayınlıyor).

## 11. Teknik Referanslar

- Tauri 2 tray-icon: https://v2.tauri.app/learn/system-tray/
- Tauri 2 notifications: https://v2.tauri.app/plugin/notification/
- Windows SHGetFileInfo: https://learn.microsoft.com/en-us/windows/win32/api/shellapi/nf-shellapi-shgetfileinfow
- winget pin komutu: https://learn.microsoft.com/en-us/windows/package-manager/winget/pinning
- spawn_blocking abort edilemez: https://docs.rs/tokio/latest/tokio/task/index.html
- npm update vs install: https://docs.npmjs.com/cli/v10/commands/npm-update
