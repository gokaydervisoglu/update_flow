# UpdateFlow Yol Haritası

Kullanıcı geri bildirimlerine göre planlanan geliştirmeler. Her faz ayrı bir branch ve release ile teslim edilir (`D → E → F → G → H → I → J → K`).

---

## Tamamlanan Fazlar (v0.1.0 – v0.6.1)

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

- **v0.6.1** — Winget çözümleme ve Microsoft Store yönlendirmesi.

---

## Faz E — Geliştirici Araçları ve Bağımsız Paket Yöneticileri (v0.7.0)

[Devir ve yol haritası #24](https://github.com/gokaydervisoglu/update_flow/issues/24) · [Uygulama sınırları ve testler](docs/developer-tools.md)

- **E1** Linux menüsü, ayrı tarama, arama, seçim, komut önizleme, onay ve ortak işlem günlüğü.
- **E2** NVM sürüm aileleri, Node güvenlik verisi ve sabit başlatıcı uyarıları.
- **E3** Her Node kurulumunda bağımsız global npm envanteri ve doğrulanmış aktarım. Major ve 0.x minor geçişleri ayrı onaylı.
- **E4** Claude Code Native için yerel otomatik güncelleme, kanal ve elle güncelleme.
- **E5** Rust, uv Python ve Flutter/Dart için yerel envanter. Diğer kaynaklar güvenilir yöntem doğrulandıkça değerlendirilecek.
- **E6** Yalıtılmış başarısızlık, sürüm, seçim, yetki ve regresyon testleri.

## Faz F — Güncelleme Güvenilirliği ve Windows Durdurma (v0.8.0)

[Uygulama kararları](docs/phase-f.md) · Linux durdurma kapsam dışında. Yerel geliştirme tamamlandı, gerçek sistem kabulü ve yayın bekliyor.

- **F1** APT ve Snap için tek yetkilendirme, bağımsız systemd oturumu ve korumalı günlük. Salt okunur dpkg denetimi, elle onarım önerisi ve yeniden başlatma bildirimi.
- **F2** Windows durdurma yalnız UpdateFlow’un başlattığı winget sürecini hedefler. Hata alan paket otomatik gizlenmez.
- **F3** #19 kapsamında gerekli bağımlılıklara izin veren, kaldırma yapmayan APT stratejisi. Kalan paketler ve güvenlik durumu yeniden taranır. Simülasyon komutu kopyalanabilir.
- **F4** İptal, hata, eksik güncelleme ve doğrulanamayan sonuçlar ayrıştırılır.

---

## Faz G — Windows 10 Uyumluluğu ve Winget Akışı (v0.9.0)

**Hedef:** Uygulamanın Windows 10'da sorunsuz kurulması ve çalışması (#18); winget akışındaki tutarsızlıkların giderilmesi.

Yerel geliştirme yapıldı. Windows kurulum ve çalışma kontrolleri [Faz G doğrulama listesinde](docs/phase-g.md) bekliyor.

- **G1** WebView2 önyükleyicisi kurulum paketine gömüldü. CI, uygulamanın doğrudan VC++ bağımlılıklarını denetler.
- **G2** WinGet yolu ve sürümü önbelleğe alınır. Eski sürümlerde desteklenmeyen seçenekler kapatılır.
- **G3–G4** Store ve Windows Update sabit hedeflerle açılır. Yükleme ve yeniden başlatma kararını kullanıcı Ayarlar’da verir.
- **G5–G7** Askıdaki paketler kuyruktan çıkarılır. Uzun paket adları için tablo ayrıştırma güçlendirildi. Tekil işlem öncesi tam tarama kaldırıldı.
- **G8** `Nvidia.App` kimliği doğrulanamadığından NVIDIA App için resmî indirme sayfası açılır. WinGet’in listelediği güncellemeler korunur.

---

## Faz H — Linux'ta Atlama ve Performans (v0.10.0)

**Hedef:** Linux'a kalıcı atlama getirmek (#21) ve uygulama/paket taramasını hızlandırmak.

Yerel geliştirme ve yalıtılmış testler tamamlandı. Gerçek paket güncellemesi yapılmadı. [Doğrulama notları](docs/phase-h.md)

- **H1 Kalıcı atlama** — APT ve Snap tercihleri ayrı saklanır. Uygulamalar APT tercihini paylaşır. Atlananlar üzerinden geri getirme yeni tarama gerektirmez.
- **H2 Paket taraması** — İki görünüm tek APT listesini kullanır. Masaüstü dosyalarının paketleri en fazla 128 yol içeren gruplarla sorgulanır.
- **H3 Simge taraması** — Dizinler tarama başına paylaşılır. En yüksek öncelikli eşleşmeler bulunduğunda arama sonlandırılır.

---

## Faz I — Tanı ve işlem takibi (v0.11.0)

Yerel geliştirme dalı `feat/phase-i-diagnostics-progress`. Önceki fazların henüz commit edilmemiş dosyaları da bu çalışma ağacında yer alır.

- **#22 Tanı** — Kullanıcının isteğiyle son tarama durumlarını ve yerel kontrolleri gösterir. JSON aktarımı ayrı bir işlemdir. Sabit alanlar dışında veri kabul edilmez.
- **#23 İşlem Günlüğü** — Linux hizmetinin aşama bildirimleri ve paket doğrulaması, WinGet sıra sayacı ve geliştirici işlemlerinin sonucu görünür. Hareket azaltma tercihine uyulur.
- **#19 APT** — Yalıtılmış APT simülasyonunda güvenlik paketi ve bağımlılıkları seçildi. Kaldırma gerektiren paket bekledi. Güvenlik sayacı görünür satırlardan yüksekse terminal simülasyonu önerilir.
- **#18 ve #21** — Windows CI ana pencere açılış denetimi eklendi. Temiz Windows 10/11 kurulumu ve yetkili Linux oturumu doğrulaması bekliyor.

## Faz J — Türkçe ve İngilizce dil desteği (v0.12.0)

Yerel geliştirme dalı `feat/phase-j-localization`. Önceki fazların commit edilmemiş değişiklikleri korunuyor.

- **#25** — [İngilizce README](README.md), örnek verili Linux ekran görüntüsü, GitHub açıklaması ve konu etiketleri hazır.
- Sistem dilini izleme ve kalıcı dil seçimi eklendi. Uygulama metinleri, sürüm notları, Rust mesajları, Windows tepsi menüsü ve bildirimler iki dili destekliyor. Komutlar ve ham paket çıktıları korunuyor.
- Linux arayüzü yalıtılmış profilde açıldı. Gerçek Windows oturumunda tepsi menüsü, pencere başlığı ve bildirim doğrulaması bekliyor.

### Node.js sürüm yönetimi

Geliştirici Araçları yeni ana sürümleri ayrı kurar. Varsayılan değişikliği global paket karşılaştırması ve başlatıcı uyarılarıyla ayrıca onaylanır. Her iki işlem toplu güncellemenin dışında kalır.

## Faz K — Geliştirici araçlarını genişletme (v0.13.0)

Yerel dal `feat/phase-k-developer-tools`. Araç tablosunda durum filtresi ve tek satırda açılan ayrıntılar var. Kararlı Flutter SDK ve Rust araç zinciri için ayrı onay ve sürüm doğrulaması eklendi. Dart, Flutter ile yönetilir.

Supabase CLI, cloudflared, NVM, uv, Bun ve Deno için standart yollarda sürüm takibi var. Cargo, pipx ve uv uygulamaları yerel kayıtlardan okunur. T3 Code AppImage yalnızca tespit edilir. Bu kaynakların otomatik kurulumu ve güncellenmesi kapsam dışında kaldı. Gerçek SDK güncellemesi ve Windows kabul kontrolü yapılmadı.

## Faz N — Otomatik takip ve bildirimler (v0.16.0)

Yerel geliştirme dalı `feat/phase-n-auto-tracking` (#28).

- **Linux ve Windows sistem tepsisi + arka plan tercihi** — Ayarlar › Otomatik Takip altında varsayılanı kapalı olan "Pencere kapatılınca arka planda aktif et" ayarı hem Linux hem Windows'ta çalışır; tepsi menüsü (`Göster`, `Şimdi Tara`, `Tamamen Çık`) iki dili destekler.
- **Zamanlanmış ve başlangıç kontrolleri** — Hafif açılışta başlatma (Linux `.desktop` autostart, Windows `HKCU\...\Run`) ve 6 / 12 / 24 saatlik salt okunur arka plan tarama aralığı. Kurulum her zaman açık onay gerektirir.
- **Çevrimdışı ve pil tasarrufu duyarlılığı** — Çevrimdışıyken ve pil tasarrufunda arka plan kontrolleri ertelenir, pilde aralık iki katına çıkar ve durum açıkça raporlanır.
- **Güvenlik bildirimleri, son başarılı tarama ve kalıcı geçmiş** — Tekilleştirilmiş güvenlik/güncelleme bildirimleri, Genel Bakış ve Ayarlar'da son başarılı tarama bilgisi ve kalıcı `Geçmiş` görünümü (`history.json`).
- **Sürüm atlama ve erteleme** — Mevcut `skipped.json` ile geriye dönük uyumlu sürüm bazlı atlama (`skippedVersion`) ve 7 günlük erteleme (`snoozeUntil`).

## Tasarım Yenilemesi ve Web Sitesi Uyumu (v0.17.0 · #51, #52)

Yerel geliştirme dalı `feat/corporate-dark-redesign`.

- **Bağımsız zemin × vurgu tema sistemi (#51)** — Ayarlar › Görünüm altında 4 zemin (`Gece` varsayılan, `Karbon`, `Saf OLED`, `Beyaz`) ve 4 vurgu (`İndigo` varsayılan, `Monokrom`, `Çelik Mavi`, `Mor`) seçimi; açık tema terslemesi ve kontrast kalibrasyonu; yerel `Inter` + `JetBrains Mono` fontları.
- **Sadeleştirilmiş ekranlar ve 3 nokta (`⋯`) menüleri (#51)** — Yalnızca özet durum gösteren Genel Bakış, gruplanmış sol menü, klavye erişilebilir `ActionMenu` taşma menüleri, eşit boyutlu durum/işlem rozetleri ve yerelleştirilmiş geliştirici sürüm değişim etiketleri.
- **Tanıtım web sitesi uyumu (#52)** — Etkileşimli uygulama önizleme sahnesi (`StoryStage`) 4 zemin temasıyla güncellendi; logo, favicon ve bölüm kartları yeni kurumsal tasarımla hizalandı.

## AI ve Kodlama Ortamları (v0.18.0 · Linux · #54)

Yerel geliştirme dalı `feat/ai-coding-environments` (#54). Windows eşdeğeri ayrı takip kaydındadır (#55).

- **Öncelikli `AI & Kodlama Ortamları` sekmesi** — Geliştirici Araçları içinde AI araçlarını öne çıkarır; Genel Bakış'ta doğrudan güncelleme özetini ve sol menüde sayısal rozeti gösterir.
- **Başlatıcı ve wrapper eşlemesi** — `~/.local/bin`, `~/bin` ve `.desktop` girdilerini salt okunur çözerek (`codex-t3 → Node v24.11.0 / @openai/codex` gibi, `.env` okumadan) aktif ve pasif kurulumları ayırır.
- **Genişletilmiş seçmeli güncelleme** — NVM dışı npm (`~/.npm-global`, `fnm`, `mise`, yazılabilir `/usr/local`), `bun`/`pnpm` global, OpenCode (`opencode upgrade`), Antigravity CLI (`agy update`), T3 Code (`AppImage` SHA-256 + `/proc` denetimi veya `t3 update`), Copilot CLI (npm / VS Code APT shim) ve `uv`/`pipx` PyPI yükseltmelerini kapsar.
- **`0.x` politikası, takip, geçmiş ve erteleme** — `Minor (0.x)` güncellemeler açık onay korunarak seçmeli toplu güncellenebilir; açılış/zamanlanmış takip (Ayarlar › Otomatik Takip'ten kapatılabilir), `history.json` kayıtları ve satır `⋯` menüsünden sürüm atlama / 7 gün erteleme eklendi.

## Sonraki fazlar

- [Windows AI ve geliştirici araçları desteği (#55)](https://github.com/gokaydervisoglu/update_flow/issues/55)

- [Faz L · v0.14.0 — Akıllı sürüm yönetimi](https://github.com/gokaydervisoglu/update_flow/issues/26)
- [Faz M · v0.15.0 — Linux paket kaynakları](https://github.com/gokaydervisoglu/update_flow/issues/27)
- [Faz N · v0.16.0 — Otomatik takip ve bildirimler](https://github.com/gokaydervisoglu/update_flow/issues/28)

## Backlog (Kapsam Dışı)

- #14 [Windows depolama ve ek güncelleme kaynakları araştırması](docs/windows-cleanup-research.md) tamamlandı. Geliştirme kullanıcı kararıyla ertelendi.
- Otomatik uygulama güncelleme kanalı (Tauri updater) ve kalıcı güncelleme geçmişi
