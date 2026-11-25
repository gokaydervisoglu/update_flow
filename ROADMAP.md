# UpdateFlow Yol Haritası

Kullanıcı geri bildirimlerine göre planlanan geliştirmeler. Her faz ayrı bir branch ve release ile teslim edilir (`D → E → F → G`).

---

## Tamamlanan Fazlar (v0.1.0 – v0.6.0)

- **v0.1.0** — İlk sürüm: winget, Windows Update ve GPU sürücüleri.
- **v0.2.0** — Paket bazlı canlı durum, kademeli iptal, oturum özeti, NVIDIA App otomasyonu.
- **v0.3.0 / v0.3.5 / v0.4.0** — Linux desteği (`apt`, `snap`), `.deb`/AppImage paketleme, masaüstü Uygulamalar sekmesi ve askıya alma temeli.
- **Faz A / B / C (v0.4.0 – v0.5.1)** — `winget pin`, paket atlama (`skip`), kalıcı atlama listesi, Windows sistem tepsisi ve masaüstü bildirimleri, uygulama simgeleri, platform bazlı iptal kontrolleri.
- **Faz D (v0.6.0) — Güvenlik Ağı ve Kritik Hatalar:**
  - Yalıtılmış `skip_list` testleri ve Frontend Vitest test altyapısı (CI dahil).
  - Tarama zaman aşımı (`SCAN_TIMEOUT`), boru kilitlenmesini önleyen akış, başarısız taramaların dürüstçe raporlanması ("Taranamadı" ve Genel Bakış doğrulaması).
  - Linux'ta X ile gerçek çıkış (tray yalnız Windows'ta), tek örnek kilidi, güncelleme sürerken kapatma onayı (`close-requested`), CSP politikası, argüman enjeksiyonu sertleştirmesi.
  - Linux WebKitGTK + NVIDIA siyah kare çözümü (`WEBKIT_DISABLE_DMABUF_RENDERER`), seçilebilir ve kopyalanabilir İşlem Günlüğü.
  - Kenar çubuğunda sürüm numarası ve sürüm notları, bölüm/satır bazında elle terminal komutları, açılışta Windows Update taraması.
  - `npm Global` bölümünün kaldırılması; `LogContext` ayrımı ve `StoreContext` `useMemo` optimizasyonu.

---

## Faz E — Güvenli Durdurma ve Güvenilir Güncelleme Akışı (v0.7.0)

**Hedef:** Durdurmayı iki platformda olası en güvenli biçimde tasarlamak; Linux'taki yetkili güncelleme akışını arayüzün ömründen bağımsız ve kesintiye dayanıklı hale getirmek; güvenlik güncellemelerinin gerçekten kurulmasını sağlamak (#19).

- **E1 Linux yetkili güncelleme akışı:** arayüzden bağımsız oturum, günlük dosyası, yarım kalan durum için otomatik onarım (`dpkg --configure -a`), tek `pkexec` çağrısı; apt/dpkg hiçbir zaman `SIGKILL` ile öldürülmez ve etkileşimsiz mod zorunludur.
- **E2 Linux durdurma:** varsayılan "kalan adımları atla" + onaylı nazik kesme; Linux'ta durdurma kontrollerinin açılması.
- **E3 Windows durdurma:** mevcut üç iptal mekanizmasının, yalnız UpdateFlow'un başlattığı winget süreçlerini hedefleyecek şekilde sertleştirilmesi.
- **E4 Güvenlik güncellemeleri (#19):** helper'ın apt stratejisi, geri bırakılan paketlerin belirlenmesi ve kopyalanabilir terminal komutuyla gösterilmesi.
- **E5 Ortak arayüz:** iki platformda tutarlı etiketler, kademeler ve dürüst sonuç mesajları.

---

## Faz F — Windows 10 Uyumluluğu ve Winget Akışı (v0.8.0)

**Hedef:** Uygulamanın Windows 10'da sorunsuz kurulması ve çalışması (#18); winget akışındaki tutarsızlıkların giderilmesi.

- **F1 Kurulum:** WebView2 için `embedBootstrapper` ve VC++ runtime bağımlılığının CI'da doğrulanması.
- **F2 winget sürümü ve yolu:** `winget --version` ayrıştırması, eski sürümlerde bayrak uyumluluğu ve PATH dışı fallback (`%LOCALAPPDATA%\Microsoft\WindowsApps`).
- **F3 Dış bağlantılar:** `tauri-plugin-opener` ile harici bağlantıların açılması.
- **F4 Windows Update kurulumu:** `UsoClient` yaklaşımının yeniden değerlendirilmesi.
- **F5–F8 Winget akışı:** pin'li paketlerin baştan atlanması, uzun adlara dayanıklı tablo ayrıştırıcı, tekli güncellemede tam taramanın kaldırılması ve kurulu olmayan `Nvidia.App` için kurulum desteği.

---

## Faz G — Linux'ta Atlama ve Performans (v0.9.0)

**Hedef:** Linux'a kalıcı atlama getirmek (#21) ve uygulama/paket taramasını hızlandırmak.

- **G1 Kalıcı atlama:** Sistem Paketleri, Snap ve Uygulamalar tablolarında "Atla" ve Atlananlar modalı (arka uç komutları Faz D'den beri ortak kayıtlıdır).
- **G2 `dpkg-query` optimizasyonu:** her `.desktop` dosyası için ayrı süreç yerine toplu sorgu ve yinelenen `apt list --upgradable` çağrısının kaldırılması.
- **G3 İkon taraması:** eşleşmede erken çıkış ve tarama başına önbellek.

---

## Backlog (Kapsam Dışı)

- Windows temizlik modülü ve ek güncelleme kaynağı araştırması (#14)
- Otomatik uygulama güncelleme kanalı (Tauri updater) ve kalıcı güncelleme geçmişi
