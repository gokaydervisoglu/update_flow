# UpdateFlow Yol Haritası

Kullanıcı geri bildirimlerine göre planlanan geliştirmeler. Fazlar bağımsız
teslim edilebilir; her faz sonunda çalışan bir sürüm etiketlenir.

---

## Faz 1 — Güncelleme deneyimi iyileştirmeleri (v0.2.0)

### 1.1 Paket bazlı canlı durum takibi
**Sorun:** Güncelleme sırasında çıktı yalnızca İşlem Günlüğü'nde akıyor; Uygulamalar
panelinde hangi paketin işlendiği, hangilerinin bittiği görünmüyor.

**Çözüm:**
- **Backend:** "Tümünü güncelle" artık `winget upgrade --all` yerine paketleri
  **sırayla** (`--id` ile tek tek) günceller. Böylece o an hangi paketin işlendiği
  kesin olarak bilinir ve her geçişte yapılandırılmış bir Tauri olayı yayınlanır:
  `update-status` → `{ id, status: "queued" | "running" | "success" | "failed", message? }`
- Mevcut `update-log` akışından yüzde satırları yakalanıp aktif pakete bağlanır
  (`update-progress` → `{ id, percent }`).
- **Frontend (Uygulamalar paneli):** Her satırda durum rozeti:
  - ⏳ *Sırada* → 🔄 *Güncelleniyor* (satır içi ilerleme çubuğu) → ✅ *Güncellendi* / ❌ *Başarısız*
  - Başarısız satırda hata özeti (son hata satırı) gösterilir.
  - Tamamlanan paketler listeden anında kaybolmaz; oturum boyunca "Bu oturumda
    güncellendi" bölümünde kalır.
- **Dashboard:** Çalışma bitince özet kartı: "5 paket güncellendi, 1 başarısız".

**Dokunulacak dosyalar:** `src-tauri/src/commands.rs` (durum olayları, sıralı kuyruk),
`src/store.tsx` (paket durum haritası), `src/components/WingetView.tsx`,
`src/components/Dashboard.tsx`.

### 1.2 Güncellemeyi iptal etme
**Sorun:** "Tümünü Güncelle" başlatılınca durdurma imkânı yok.

**Çözüm:**
- **Backend:** Çalışan winget alt sürecinin tanıtıcısı Tauri managed state'te tutulur
  (`Mutex<Option<Child>>` + iptal bayrağı `AtomicBool`). Yeni komut: `cancel_upgrade`.
- İki kademe:
  1. **Nazik iptal (varsayılan):** Mevcut paketin kurulumu bitirilir, kuyruktaki
     paketlere geçilmez (yarım kurulum riski yok).
  2. **Zorla durdur:** Aktif winget süreci `kill` edilir (o paketin kurulumu yarım
     kalabilir; onay diyaloğunda uyarılır).
- **Frontend:** Güncelleme sürerken Uygulamalar panelinde ve günlük ekranında
  "İptal" butonu; iptal edilen paketler "Sırada" durumundan "İptal edildi"ye düşer.

**Dokunulacak dosyalar:** `src-tauri/src/commands.rs`, `src-tauri/src/lib.rs`
(state kaydı), `src/lib/api.ts`, `src/store.tsx`, ilgili görünümler.

### 1.3 NVIDIA güncellemesi sonrası NVIDIA App'i otomatik aç
- NVIDIA paketi (`Nvidia.App` / GeForce Experience) başarıyla güncellenince
  NVIDIA App otomatik başlatılır
  (`%ProgramFiles%\NVIDIA Corporation\NVIDIA App\CEF\NVIDIA App.exe`,
  bulunamazsa Başlat menüsü araması üzerinden).
- Sürücüler sekmesine ayrıca her zaman görünür bir **"NVIDIA App'i Aç"** butonu eklenir.
- Davranış kapatılabilir: ayar anahtarı "NVIDIA güncellemesinden sonra uygulamayı aç".

**Dokunulacak dosyalar:** `src-tauri/src/commands.rs` (`launch_nvidia_app`),
`src/components/DriversView.tsx`.

---

## Faz 2 — Bakım / Temizlik modülü (v0.3.0)

Yeni kenar çubuğu sekmesi: **"Temizlik"**. İlke: **önce tara ve öner, kullanıcı
seçmeden hiçbir şey silme.** Her kategori ne silineceğini açıkça gösterir.

### Tarama kategorileri
| Kategori | Yöntem | Yönetici? | Risk |
|---|---|---|---|
| Kullanıcı geçici dosyaları (`%TEMP%`) | Boyut taraması; kilitli dosyalar atlanır | Hayır | Düşük |
| Sistem geçici dosyaları (`C:\Windows\Temp`) | Aynı | Evet | Düşük |
| Windows Update önbelleği (`SoftwareDistribution\Download`) | `wuauserv` durdurularak temizlik | Evet | Orta |
| Teslimat İyileştirme önbelleği | `Delete-DeliveryOptimizationCache` | Evet | Düşük |
| Geri Dönüşüm Kutusu | `Clear-RecycleBin` | Hayır | Düşük |
| Küçük resim (thumbnail) önbelleği | Explorer önbellek dosyaları | Hayır | Düşük |
| DISM bileşen deposu | Önce `AnalyzeComponentStore` ile **öneri**, onayla `StartComponentCleanup` | Evet | Orta |

### Akış
1. **Tara:** Her kategori için PowerShell betiği JSON döndürür:
   `{ category, sizeMb, itemCount, requiresAdmin, risk, description }`.
2. **Öner:** Kartlarda kategori başına kazanılacak alan + toplam; "Önerilenleri seç"
   yalnızca düşük riskli kategorileri işaretler.
3. **Temizle:** Seçilenler sırayla çalışır, çıktı mevcut canlı günlüğe akar;
   sonunda "X GB alan kazanıldı" özeti.
- Yönetici gerektiren kategorilerde rozet gösterilir; temizlik `Start-Process -Verb RunAs`
  ile UAC onayı alınarak yükseltilmiş PowerShell'de koşar.

### Güvenlik ilkeleri
- Kullanıcı belgelerine/profil verilerine (İndirilenler, tarayıcı profilleri vb.) **asla** dokunulmaz.
- Varsayılan görünüm önizlemedir (ne silineceği listelenir), silme yalnızca açık onayla.
- Her temizlik kategorisi bağımsız hata yönetimine sahiptir; biri başarısız olursa diğerleri sürer.

**Yeni dosyalar:** `src-tauri/src/cleanup.rs`, `src/components/CleanupView.tsx`.

---

## Faz 3 — Gelecek fikirleri (kapsam dışı, ihtiyaca göre)
- Sistem tepsisi modu + zamanlanmış arka plan taraması ve Windows bildirimi
- Güncelleme geçmişinin kalıcı saklanması (JSON dosyası) ve geçmiş ekranı
- Paket sabitleme/hariç tutma listesi (`winget pin` entegrasyonu)
- Otomatik güncelleme kanalı (Tauri updater + GitHub Releases)
