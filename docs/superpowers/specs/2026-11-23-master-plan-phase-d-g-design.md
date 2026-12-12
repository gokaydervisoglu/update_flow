> **Tarihsel tasarım, 12 Aralık 2026 güncellemesi.** Güncel sıralama [yol haritasında](../../../ROADMAP.md). Yeni E geliştirici araçlarını kapsıyor. Buradaki E, F ve G sırasıyla F, G ve H oldu. Linux durdurma iptal edildi. Otomatik onarım onaylanmadı.

# UpdateFlow — İkinci Dalga Master Planı (Faz D–G)

**Tarih:** 2026-11-23
**Durum:** Onaylandı (23.11.2026)
**Sahip:** Gökay DERVİŞOĞLU
**Kapsam:** Açık issue'lar #15, #17, #18, #19, #20, #21; kodda karşılığı olmayan iki kapalı issue:
#16 (karar: uygula) ve #14 (karar: kapsam dışı)
**Önceki plan:** `docs/superpowers/specs/2026-07-22-master-development-plan-design.md` (Faz A/B/C, tamamlandı)

## 1. Amaç

UpdateFlow'un Windows ve Linux'ta güvenilir ve tutarlı çalışmasını sağlamak. Bu dalga dört şey yapar:

1. Kullanıcıyı yanıltan durumları ve doğrulanmış hataları düzeltmek (#21).
2. Linux'taki siyah kare render hatasını çözmek (#17).
3. İşlem Günlüğü'nü her iki platformda seçilebilir ve kopyalanabilir yapmak (#15, #20).
4. Durdurmayı her iki platformda en güvenli biçimde tasarlamak ve güvenlik güncellemelerinin
   gerçekten kurulmasını sağlamak (#19); Windows 10 kurulum ve çalışma sorunlarını gidermek (#18).

## 2. Kaynaklar ve Doğrulama

Bu plan iki kaynağa dayanır:

- **Analiz raporu** (başka bir oturumda, salt-okunur incelemeyle üretilen): issue'lar, mimari,
  performans ve güvenlik bulguları, önerilen uygulama sırası.
- **Bağımsız kod doğrulaması** (bu oturum): rapordaki 71 iddia kodla tek tek karşılaştırıldı.

| Sonuç | Adet | Anlamı |
|---|---|---|
| Doğrulandı | 62 | Kod iddia ile uyuşuyor |
| Kısmen doğru | 3 | Mekanizma doğru, ayrıntı farklı (aşağıda) |
| Yanlış | 0 | — |
| Canlı test gerekir | 6 | Windows, NVIDIA ya da gerçek apt durumu istiyor |

**Kısmen doğru olan üç iddia:**

- "Tek şifre diyaloğu": `auth_admin_keep` kuralı var, ama "Tümünü Güncelle" iki-üç ayrı `pkexec`
  çağrısı yapıyor (`store.tsx:615-617`). Tek diyalog, Linux spec'indeki asıl tasarımdı.
- "Etkileşimli dpkg prompt'unda kilitlenme": helper etkileşimsiz modu zorunlu kılmıyor
  (`updateflow-helper:39,42,46`); kilitlenme yerine stdin dosya sonunda olduğunda dpkg hata verip çıkıyor.
- "150–250 `dpkg-query` alt süreci": mekanizma doğru, ama bu makinede en fazla 133 `.desktop` dosyası var.

**Doğrulamanın raporda olmayan 10 ek hatası** ve bu plandaki yeri:

| # | Hata | Kanıt | Nerede çözülür |
|---|---|---|---|
| 1 | Linux'ta alt süreçler çıkışta hiç sonlandırılmıyor; uygulama kapatılınca apt boruları kapalı halde koşuyor | `lib.rs:135-139`, `linux/stream.rs:33-38` | D2 (kapatma onayı), E (yapısal çözüm) |
| 2 | Başarısız tarama "Her şey güncel" olarak gösteriliyor: çıkış kodu hiç denetlenmiyor | `commands.rs:169-177`, `linux/mod.rs:80-87,158-163` | D5.1 |
| 3 | AppImage yetkili güncelleme yapamıyor: helper ve policy yalnız .deb ile kuruluyor | `tauri.conf.json:62-65`, `linux/polkit.rs:62-67` | D5.7 (uyarı), E (mimari kararı) |
| 4 | Dashboard taranmamış ya da hatalı kaynak için "Güncel" ve 0 gösteriyor | `Dashboard.tsx:83-86,110-113,234-239,262-266` | D5.2 |
| 5 | İptal ya da hata "güncelleme tamamlandı ama uyarılar olabilir" diye loglanıyor | `store.tsx:582-587` | D4.4 |
| 6 | Çıkış başarılıysa stderr tamamen atılıyor | `linux/stream.rs:61` | D3.2 |
| 7 | Tek örnek kilidi yok; pencere tray'e gizlenirken ikinci kopya açılabiliyor | `Cargo.toml:15-21`, `lib.rs:119-133` | D2 |
| 8 | Yalnız atlama olduysa "işlem yapılmadı" yazıyor | `Dashboard.tsx:136-138` | D5.3 |
| 9 | Bozuk atlama listesi sessizce siliniyor | `skip_list.rs:44-47`, `64-80` | D0.2 |
| 10 | `.desktop` girdileri için yerel ayarı Türkçe'ye sabit | `linux/applications.rs:148,151-152,174` | Kapsam dışı (uygulama dili Türkçe — Linux spec kararı) |

**Canlı test gerektiren bulgular** ve nerede kapanacağı:

| Bulgu | Nerede |
|---|---|
| NVIDIA + WebKitGTK siyah kare (donanım) | D6 — bu makinede yeniden üretilip doğrulanır (Ubuntu 24.04, X11, RTX 3050 Ti, WebKitGTK 2.52.6) |
| `linux-firmware`'in geri bırakılması (gerçek apt durumu) | E — bu makinede |
| Pin'li paketin açıkça istendiğinde winget'in hata vermesi | F — Windows'ta |
| StatusNotifier olmayan masaüstünde çökme | D2 tray'i yalnızca Windows'ta kurduğu için Linux'ta artık geçerli değil |
| v0.5.1 CI koşusunun yeşil olduğu, release dosya boyutları | Plan dışı; release adımında CI doğrular |

### 2.1 Geliştirme ortamı (bu makine)

| Öğe | Durum | Etkisi |
|---|---|---|
| Rust hedefi | Yalnız `x86_64-unknown-linux-gnu` kurulu | Windows'a dokunan kod yerelde derlenemez; CI doğrular |
| Tauri Linux ön koşulları | 23.11.2026'da kuruldu (Tauri'nin resmi listesi + `patchelf`; 117 paket). Kurulumdan önce `gtk+-3.0`, `webkit2gtk-4.1`, `javascriptcoregtk-4.1`, `libsoup-3.0`, `atk` gibi `.pc` dosyaları yoktu | Kurulum sudo ister; yeni bir makinede ilk adım budur |
| Temel test durumu | `cargo test`: 38 test geçti, 0 hata (ilk derleme yaklaşık 40 saniye). Gerçek `skipped.json` yedeklenip geri kondu | Rust tarafı yerelde doğrulanabilir |
| Sistemdeki helper | `/usr/share/updateflow/updateflow-helper` 17 Haziran tarihli; repodaki sürümde `npm-upgrade` da var | Elle testlerde güncellenmeli |
| npm | `~/.nvm` altında; masaüstünden açılan uygulamada PATH'te olmayabilir | npm Global kaldırılıyor (D9) |
| Siyah kare ortamı | Ubuntu 24.04.4, X11/GNOME, RTX 3050 Ti (sürücü 580.178.04), WebKitGTK 2.52.6 | #17 bu makinede yeniden üretilebilir |

## 3. Kararlar

| Konu | Karar | Kaynak |
|---|---|---|
| npm Global (#16) | Tamamen kaldırılır (Faz D) | Kullanıcı kararı, 23.11.2026 |
| Windows temizlik modülü (#14) | Kapsam dışı. #14 yeniden açıldı, backlog olarak izlenir | Kullanıcı kararı, 23.11.2026 |
| Linux'ta X ile kapatma | 22 Temmuz kararı geri yüklenir: Linux'ta X gerçekten kapatır, tray yalnızca Windows'ta | Kullanıcı kararı, 23.11.2026 |
| Linux paritesi (#21) | Atlama ve durdurma Linux'a gelir; paket bazlı canlı durum sonraya kalır | Kullanıcı kararı, 23.11.2026 |
| İşlem Günlüğü (#15, #20) | Ekranda seçilebilir + "Tümünü Kopyala". Filtre, dışa aktarma eklenmez | Kullanıcı kararı, 23.11.2026 |
| Durdurma | İki platformda da en güvenli biçimde; Faz E'de araştırmaya dayalı ayrı tasarım | Kullanıcı kararı, 23.11.2026 |
| Çalışma alanı | Worktree yok; mevcut dizinde branch üzerinde çalışılır | Kullanıcı kararı, 23.11.2026 |
| Faz modeli | D → E → F → G; her faz ayrı branch, PR ve release | Öneri — itiraz edilmedi |
| Adlandırma | A/B/C harf serisi sürdürülür. ROADMAP'deki eski "Faz 1–3" numaralandırması güncellenir | Öneri — itiraz edilmedi |
| Versiyonlama | D = v0.6.0, E = v0.7.0, F = v0.8.0, G = v0.9.0 | Öneri — itiraz edilmedi |
| Faz D kapsamı | Sunulan D0–D10 aynen kalır (tarama zaman aşımı ve D10 dahil) | Öneri — itiraz edilmedi |
| Başarısız paketin otomatik gizlenmesi (Windows) | 22 Temmuz'da onaylanan tasarım aynen kalır; Faz F tasarımında yeniden sorulur | Varsayılan — soru cevapsız kaldı |
| Ek özellikler (Ayarlar paneli, apt yenileme + yeniden başlatma göstergesi, kalıcı geçmiş, uygulamanın kendi güncellemesi) | Bu dalgada planlanmaz | Varsayılan — soru cevapsız kaldı |
| Test/CI standardı | Atlama listesi testleri yalıtılır, Vitest kurulur. clippy, fmt, ESLint eklenmez | Varsayılan — soru cevapsız kaldı |

Cevapsız kalan üç konu, ilgili fazın başında bir kez daha sorulur.

## 4. Faz D — Güvenlik Ağı ve Kritik Hatalar (v0.6.0)

**Hedef:** Test güvenlik ağını kurmak, kullanıcıyı yanıltan ya da veri/sistem bütünlüğünü
tehdit eden hataları düzeltmek, siyah kareyi çözmek, günlüğü kopyalanabilir yapmak ve npm Global'i kaldırmak.

**Branch:** `feat/phase-d-critical-fixes`
**Kapatır:** #17, #20, #15; #16'yı fiilen uygular; #21'in büyük kısmını.

### D0 — Güvenlik ağı (ilk görevler)

- **D0.1 Atlama listesi testleri yalıtılır.** `skip_list.rs` fonksiyonları dosya yolunu parametre
  olarak alır; testler geçici dizinde çalışır. `cargo test` artık gerçek
  `~/.local/share/UpdateFlow/skipped.json` dosyasına dokunmaz (`skip_list.rs:30-37,139-193`).
- **D0.2 Yazma güvenliği.** Yazma işlemi süreç genelinde bir `Mutex` ile korunur; sabit
  `skipped.json.tmp` yerine benzersiz geçici dosya adı kullanılır (`skip_list.rs:51-61`).
  Bozuk JSON geldiğinde dosya `skipped.json.bozuk-<zaman damgası>` olarak kopyalanır, boş listeyle
  devam edilir ve günlüğe bir satır yazılır (`skip_list.rs:44-47`).
- **D0.3 Frontend test altyapısı.** Vitest + Testing Library + jsdom kurulur, `npm test` betiği
  eklenir, CI'ın `frontend` işinde `npm test` koşar.

### D1 — Komut kaydı ve platform izolasyonu

**Sorun:** `lib.rs` `invoke_handler`'ı iki kez çağırıyor. Tauri 2.11.2 ikincisini birincinin yerine
koyuyor (`tauri-2.11.2 src/app.rs:1654`). Linux derlemesinde yalnız 9 Linux komutu kayıtlı; atlama
listesi ve `system_info` dahil 18 komut kayıtlı değil. Windows'a özel dört modül (`commands`,
`icons`, `powershell`, `winget`) Linux'ta koşulsuz derleniyor; `lib.rs:7-8` ve
`29-30` yorumları gerçeği yansıtmıyor.

**Çözüm:**

- Her platformda tek `invoke_handler` çağrısı, `#[cfg]` ile iki dal: Windows dalı ortak + Windows
  komutlarını, Linux dalı ortak + Linux komutlarını kaydeder.
- Ortak komutlar iki dalda da açıkça listelenir: `skip_list_add`, `skip_list_remove`, `skip_list_get`.
- Windows'a özel süreç kodu (`commands.rs`, `powershell.rs`) `#[cfg(windows)]` altına alınır;
  saf ayrıştırıcılar (`winget.rs`, `icons.rs`) test edilebilmek için iki platformda da derlenir;
  iki platformun kullandığı parçalar (olay yayma yardımcıları, süreç durumu) platformdan bağımsız
  bir modüle taşınır.
- Yorumlar düzeltilir.

**Doğrulama:** `cargo check` ve `cargo test` Linux'ta; Windows derlemesi CI'da.

### D2 — Kapatma, tray ve tek örnek

**Sorun:** Tray ve "X → gizle" her platformda etkin; 22 Temmuz master planı ("tray yalnızca
Windows; Linux'ta X = gerçek kapatma", `#[cfg(windows)]` ile korunacaktı) uygulanmamış. Tray
kurulumu `.expect` ile panikliyor (`lib.rs:70-112`). Tek örnek kilidi yok; Linux'ta tray ikonuna
sol tık olayı hiç gelmediği için (`tray-icon-0.23.1`) gizli pencere yalnızca menüden geri açılabiliyor.

**Çözüm:**

- **Windows:** tray ve "X → gizle" bugünkü gibi kalır. Tray kurulumundaki her hata günlüğe
  yazılır, uygulama kaldığı yerden devam eder; menü öğeleri de oluşturulamazsa tray'siz çalışılır.
- **Linux:** tray kurulmaz; `CloseRequested` engellenmez, X uygulamadan çıkarır.
- **Tek örnek kilidi:** `tauri-plugin-single-instance`. İkinci kopya açılırsa yeni süreç kapanır,
  mevcut pencere gösterilip odaklanır.
- **Kapatma onayı:** bir güncelleme sürerken pencere kapatılmak istenirse arka uç pencereyi
  açık tutar ve `close-requested` olayı yollar. Arayüz sorar: "Güncelleme sürüyor. Şimdi
  çıkarsanız yarım kalabilir." Seçenekler: "Bekleyeceğim" (varsayılan) ve "Yine de çık".
  Onaylanırsa `exit_app` komutu uygulamayı kapatır.
- Çıkışta hiçbir alt sürece sinyal gönderilmez. Salt-okunur taramalar D3.3'teki zaman aşımı
  sayesinde kendi kendine biter; güncelleme süreçlerine Faz E'ye kadar dokunulmaz.

**Doğrulama:** Rust derlemesi; elle Linux (X ile çıkış, güncelleme sırasında onay, ikinci kopya);
elle Windows (tray, gizle, "Tamamen Çık").

### D3 — Süreç okuma sağlamlığı

- **D3.1 stderr kilitlenmesi (iki platform).** `stderr` borulanıyor ama `stdout` kapandıktan sonra
  okunuyor (`commands.rs:400-401,449-457`; `linux/stream.rs:35-36,57-70`). stderr boru tamponunu
  doldurursa alt süreç bloke olur ve `stdout` hiç kapanmaz. Çözüm: stderr ayrı bir iş parçacığında
  okunup satır satır aynı günlük akışına karıştırılır.
- **D3.2 Linux akışı.** `BufReader` ile tamponlu okuma (`linux/stream.rs:47`); okuma hatası alt
  süreci yetim bırakmaz (bekle ya da sonlandır ve bekle); stderr başarılı çıkışta da günlüğe düşer
  (`linux/stream.rs:61`).
- **D3.3 Tarama zaman aşımı.** Salt-okunur komutlar (winget liste, apt liste, snap liste,
  `dpkg-query`, Windows Update taraması, `winget --version`, pin listesi) üç dakika zaman aşımına
  tabidir. Aşımında süreç sonlandırılır ve "tarama zaman aşımına uğradı, tekrar deneyin" hatası
  döner. Güncelleme komutları zaman aşımına tabi değildir.

**Doğrulama:** Birim testi: 100 KB'ı aşan stderr üreten sahte süreç kilitlenmeden tamamlanır;
zaman aşımı testi (kısa süreli beklemeyle).

### D4 — Depolama katmanı (`store.tsx`)

- **D4.1 Dinleyici ömrü.** `listen()` sözleri geç çözümlendiğinde dinleyici kaldırılamıyor
  (`store.tsx:204-265`); geliştirme modunda (StrictMode) çift günlük satırına yol açıyor. Çözüm:
  temizlik bir "iptal edildi" bayrağı koyar; geç çözümlenen dinleyiciler hemen kaldırılır.
- **D4.2 Açılış.** `platform === "unknown"` iken platforma özgü görünüm çizilmez; nötr yükleme
  iskeleti gösterilir. Windows menüsünün açılışta flaşlanması biter (`Sidebar.tsx:26-44`).
- **D4.3 Linux "Tümünü Güncelle" zinciri.** Tek bir `upgrading` durumu zincir boyunca korunur;
  adımlar arasında yanıp sönmez (`store.tsx:566,592`). npm kalkınca sıra: apt, sonra snap.
- **D4.4 Dürüst sonuç.** `Ok(false)` her zaman "tamamlandı ama uyarılar olabilir" yazıyor
  (`store.tsx:582-587`). Linux güncelleme komutları yapılandırılmış sonuç döner:
  `success` (başarılı), `failed` (hata), `cancelled` (şifre diyaloğu iptal edildi ya da yetki
  verilmedi). Zincir `cancelled` ya da `failed` adımda durur; günlük gerçeği yazar.

**Doğrulama:** Vitest: dinleyici ömrü, zincir davranışı, sonuç mesajları.

### D5 — Dürüst durum ve küçük düzeltmeler

- **D5.1 Başarısız tarama gizlenmez.** Tarama komutları çıkış kodunu denetler; sıfır değilse
  stderr'den kısa bir özetle hata döner. Arayüz "Taranamadı — tekrar deneyin" gösterir; "Her şey
  güncel" yalnız başarılı ve boş taramada görünür (`WingetView.tsx:191-200`, `AptView.tsx:127-134`).
- **D5.2 Dashboard.** "Güncel" rozeti yalnız tüm kaynaklar başarıyla tarandığında ve bekleyen
  güncelleme sıfırken görünür; taranmamış ya da hatalı kaynak "Taranamadı" tonuyla gösterilir.
  Başlık toplamı yalnız "Tümünü Güncelle"nin kapsadığı paketleri sayar. Linux'ta "Uygulamalar"
  kartının Sistem Paketleri'nin alt kümesi olduğu belirtilir (`Dashboard.tsx:83-86,110-113,239,262-266`).
- **D5.3 "Son çalıştırma" kartı.** `skipped` sayısı rozet olarak eklenir; "işlem yapılmadı" yalnız
  dört sayının da sıfır olduğu durumda yazılır (`Dashboard.tsx:128-146`).
- **D5.4 Bilgisayar adı.** `hostnamectl static` geçersiz bir komut; boş çıktı `/etc/hostname`
  geri dönüşünü devre dışı bırakıyor (`linux/system.rs:33-39,57-59`). Çözüm: `/etc/hostname`
  dosyası okunur (alt süreç yok); okunamazsa boş kalır.
- **D5.5 Güvenlik uyarısı.** `apt-check` yoksa `aptSec` null oluyor ve uyarı kartı tamamen
  kayboluyor (`AptView.tsx:82`). Uyarı kartı `secCount > 0` olduğunda `aptSec`'e bakılmaksızın gösterilir.
- **D5.6 Klavye.** `SkipModal` Esc ile kapanır; iptal menüsü Esc ve dışarı tıkla kapanır
  (`SkipModal.tsx:9-17`, `RunControls.tsx:23-31`).
- **D5.7 AppImage uyarısı.** Helper ya da policy yoksa yetkili güncelleme komutu net bir mesaj
  döner: "Bu kurulum yetkili güncelleme yapamaz. .deb paketini kurun." (`linux/polkit.rs:62-67`).

**Doğrulama:** Vitest (Dashboard durumları, AptView, SkipModal); elle Linux.

### D6 — #17 Siyah kare

**Sorun:** NVIDIA + WebKitGTK 4.1 ortamında sidebar'daki aktif öğe ve blur içeren kartlar siyah
dikdörtgen olarak çiziliyor (`ui.tsx:58` `backdrop-blur-sm`; `Dashboard.tsx:91-92,245-246`
`blur-3xl`). Hiçbir `WEBKIT_*` çözümü uygulanmamış.

**Çözüm:**

- `main.rs` içinde, Tauri başlamadan önce: Linux'ta ve kullanıcı `WEBKIT_DISABLE_DMABUF_RENDERER`
  ayarlamadıysa değişken `1` yapılır. Kullanıcının kendi ayarı her zaman önceliklidir.
- CSS (iki platformda aynı): `Card`'ın `backdrop-blur-sm`'ı kaldırılır; Dashboard'daki iki
  `blur-3xl` süs katmanı bulanıklaştırma filtresi kullanmayan yumuşak radyal degradeye dönüştürülür.

Tauri belgeleri bu ortam değişkenini, NVIDIA kaynaklı hatanın gerçekten görüldüğü durum için
önerir: DMA-BUF yerine daha yavaş bir çizim yolu kullanılır. Masaüstü güncelleme uygulamasında
gözle görülür fark beklenmiyor.

**Doğrulama (bu makinede, `npm run tauri dev`):** düzeltme öncesi hata yeniden üretilir (menüler
arasında geçiş, kaydırma, pencereyi yeniden boyutlandırma); düzeltme sonrası aynı adımlar ve beş
dakikalık gezinme temiz geçer. Hâlâ bozulma kalırsa aynı mekanizmayla
`WEBKIT_DISABLE_COMPOSITING_MODE=1` devreye alınır (kullanıcı ayarı yine öncelikli).

### D7 — İşlem Günlüğü (#15, #20)

- **Alt başlık platforma göre:** Windows'ta "winget çıktıları gerçek zamanlı akar" (mevcut ve doğru);
  Linux'ta "apt ve snap çıktıları gerçek zamanlı akar" (`LogView.tsx:20`).
- **Seçilebilir metin:** günlük alanı `select-text cursor-text` alır; fare ile seçme ve Ctrl+C çalışır.
  Uygulamanın geri kalanındaki `select-none` korunur (`index.css:13`, `LogView.tsx:50`).
- **"Tümünü Kopyala":** `tauri-plugin-clipboard-manager` ile tüm günlük panoya yazılır
  (izin: `clipboard-manager:allow-write-text`). Günlük boşken buton devre dışı; kopyalanınca
  kısa "Kopyalandı" geri bildirimi.

**Doğrulama:** Vitest (alt başlık, buton durumu); elle Linux'ta bir metin editörüne yapıştırma.

### D8 — Güvenlik sertleştirme

- **Argüman enjeksiyonu.** `polkit.rs::is_valid_pkg` baştaki `-` işaretini reddeder
  (`polkit.rs:31-36`); helper'da her `"$@"` öncesine `--` konur (`updateflow-helper:39,57`).
- **`UPDATEFLOW_HELPER`** ortam değişkeni yalnız debug derlemelerinde okunur; release'te sabit yol
  (`polkit.rs:26-28`).
- **CSP.** `app.security.csp` boş; Tauri'nin önerdiği politika tanımlanır, `asset:` yalnız
  `img-src` için açılır. Geliştirme sunucusu için ayrı `devCsp` (`tauri.conf.json:27`).
- **winget paket kimliği.** `winget_upgrade`, `winget_pin_add`, `winget_pin_remove` boş kimlik,
  `-` ile başlayan kimlik ve boşluk/kontrol karakteri içeren kimliği reddeder (`commands.rs:89,112,200,238`).

**Doğrulama:** Rust birim testleri; elle: geliştirme ve üretim derlemesi CSP ile açılır.

### D9 — npm Global kaldırılır (#16)

**Silinenler:** `src/components/NpmView.tsx`, `src-tauri/src/linux/npm.rs` (testleriyle),
`polkit.rs` içindeki npm belirtim doğrulaması, helper'daki `npm-upgrade` dalı, iki npm komutunun
kayıtları, `api.ts` ve `types.ts` içindeki npm parçaları, `store.tsx` npm durumu, Sidebar menüsü,
Dashboard npm kartı ve toplamı, .deb `recommends` içindeki `npm`, `Cargo.toml` açıklaması, README.

**Doğrulama:** `cargo test`, `tsc`, `npm run build`; koda `grep -ri npm` yalnız araç zinciri dosyalarında eşleşme verir.

### D10 — Günlük durumunun ayrı bağlamı

**Sorun:** Tüm durum tek `StoreContext`'te; sağlayıcı değeri her state değişiminde yeniden
oluşuyor, `useStore()` kullanan her bileşen yeniden çiziliyor (`store.tsx:124,635-695,207-215`).

**Çözüm:** Günlük satırları ve `pushLog`/`clearLogs` ayrı bir `LogContext`'e taşınır; yalnız
`LogView` ve günlük yazan eylemler abone olur. `StoreContext` değeri `useMemo` ile kararlı kılınır.

**Doğrulama:** Vitest: günlük satırı eklendiğinde Dashboard'un çizim sayısı artmaz; elle gezinme.

### Faz D test stratejisi

**Ön koşul:** Rust testleri, derleme ve `npm run tauri dev` Tauri'nin Linux ön koşul kitaplıklarını
ister; bu makinede kurulu (bkz. 2.1). `cargo test` D0.1'e kadar gerçek `skipped.json` dosyasına
yazar; o ana kadar her koşudan önce dosya yedeklenir, sonra geri konur.

- **Rust:** `cargo test` — mevcut 38 testin (npm testleri düşülerek) devamı + yeni testler
  (D0.1–D0.2, D3.1, D3.3, D5.1, D5.4, D8).
- **Frontend:** Vitest — LogView, store dinleyicileri, Linux zinciri, Dashboard durumları,
  AptView, SkipModal, D10 render sayacı.
- **CI:** `frontend` işine `npm test` eklenir; Windows ve Linux derlemeleri aynen koşar.
- **Elle, bu makine (Ubuntu 24.04, X11, NVIDIA):** siyah kare, X ile gerçek çıkış, güncelleme
  sırasında kapatma onayı, bilgisayar adı, tarama hatası görünümü, ikinci kopya, günlükte
  seçme/kopyalama, Dashboard durumları.
- **Elle, Windows (kullanıcı):** tray ve gizle, "Tamamen Çık", tek örnek, günlük kopyalama,
  atlama listesi komutları (artık tek kayıt), CSP ile açılış.
- **Yardımcı betik:** D8 ve D9 helper'ı değiştirdiği için bu makinedeki
  `/usr/share/updateflow/updateflow-helper` güncellenmelidir (sudo gerektirir; kullanıcı onayıyla).

### Faz D çıktıları

- Testler gerçek kullanıcı verisine dokunmuyor; frontend test koşucusu var.
- Her platformda tek ve doğru komut kaydı; Windows kodu Linux'ta derlenmiyor.
- Linux'ta X ile gerçek çıkış; tray yalnızca Windows'ta; tek örnek kilidi.
- Başarısız taramalar ve güncellemeler dürüstçe gösteriliyor.
- Siyah kare çözülmüş (#17); günlük seçilebilir ve kopyalanabilir (#15, #20).
- npm Global kaldırılmış (#16).
- ROADMAP.md bu plana göre güncellenmiş; sürüm numaraları 0.6.0.

### Faz D riskleri

| Risk | Azaltma |
|---|---|
| Windows'a dokunan kod bu makinede derlenemiyor (yalnız Linux hedefi kurulu) | Değişiklikler küçük ve mekanik; PR branch'ında CI'ın Windows işi derlemeyi doğrular; davranış testi kullanıcıda |
| Ön koşul kitaplıkları eksik bir makinede Rust hiç derlenemiyor | Bu makineye 23.11.2026'da kuruldu; başka bir makinede ilk adım kurulumdur, yoksa Rust doğrulaması CI'a kalır |
| CSP geliştirme ya da üretim derlemesini bozabilir | `devCsp` ayrı tanımlanır; iki mod da elle doğrulanır |
| DMA-BUF kapatmanın görünür yan etkisi | Masaüstü uygulamasında fark beklenmiyor; kullanıcı ayarı öncelikli; makinede doğrulanır |
| D10 çok bileşene dokunuyor | En son görev olarak yapılır; render sayacı testi + elle gezinme |
| Sistemdeki eski helper elle testi yanıltır | Test öncesi güncelleme |

## 5. Faz E — Güvenli Durdurma ve Güvenilir Güncelleme Akışı (v0.7.0)

**Hedef:** Durdurmayı iki platformda olası en güvenli biçimde tasarlamak; Linux'taki yetkili
güncelleme akışını arayüzün ömründen bağımsız ve kesintiye dayanıklı hale getirmek; güvenlik
güncellemelerinin gerçekten kurulmasını sağlamak (#19).

**Kapatır:** #19; #21'in durdurma ve tutarlılık parçası.

### Güvenlik değişmezleri

Herhangi bir tasarım seçeneği aşağıdakilerin hepsini sağlamalıdır:

- **İ1** apt/dpkg hiçbir zaman `SIGKILL` ile öldürülmez.
- **İ2** Uygulamanın kapanması ya da çökmesi sürmekte olan yetkili güncellemeyi kesmez.
- **İ3** Varsayılan durdurma "kalan adımları atla"dır: geçerli adım bitirilir, sonrakiler başlatılmaz.
- **İ4** Sert durdurma platformun desteklediği en nazik kesme yöntemini kullanır ve açık onay ister.
- **İ5** Yarım kalan durum bir sonraki çalışmada otomatik onarılır (Linux: `dpkg --configure -a`).
- **İ6** Windows'ta UpdateFlow'un başlatmadığı winget süreçleri öldürülmez (UpdateFlow'un başlatıp
  geride kalmış olanlar hariç).
- **İ7** "Tümünü Güncelle" güvenlik güncellemelerini kurar; kuramadıklarını açıkça belirtir ve
  kopyalanabilir terminal komutu sunar.
- **İ8** Etkileşimsiz mod zorunludur: conffile sorusu hiçbir zaman kilide yol açmaz.
- **İ9** Linux'ta "Tümünü Güncelle" tek şifre diyaloğu ister.

Bu değişmezler, Faz E tasarımının onayıyla kesinleşir.

### Kapsam

- **E1 Linux yetkili güncelleme akışı:** arayüzden bağımsız oturum, günlük dosyası, onarım adımı,
  tek `pkexec` çağrısı (Linux spec'indeki asıl tasarım; bugün `store.tsx:608-610` bunun
  yapılmadığını belirtiyor).
- **E2 Linux durdurma:** İ3 ve İ4'e göre iki kademe; arayüzde Linux'ta durdurma kontrolleri açılır.
- **E3 Windows durdurma:** mevcut üç mekanizmanın (güvenli iptal, zorla durdur, tümünü durdur)
  İ3, İ4 ve İ6 çerçevesinde yeniden değerlendirilmesi ve sertleştirilmesi.
- **E4 Güvenlik güncellemeleri (#19):** helper'ın apt çağrısı, geri bırakılan paketlerin
  belirlenmesi, kullanıcıya açıklayıcı kart ve terminal komutu, güvenlik sayısı tutarlılığı.
- **E5 Ortak arayüz:** iki platformda aynı etiketler, aynı kademeler, dürüst sonuç mesajları.

### Tasarım süreci

Faz E'nin teknik tasarımı, koda dokunulmadan önce ayrı bir belgede hazırlanır ve onaya sunulur:

1. **Platform araştırması:** apt/dpkg/snap'un sinyallere ve kapalı boruya tepkisi; `pkexec` ile
   başlatılan sürecin ömrü; winget'in ve kurulumcuların yarıda kesilmeye tepkisi.
2. **Mimari seçenekler (Linux):** (A) mevcut helper'ın sertleştirilmesi, (B) `systemd-run` geçici
   birimi, (C) PackageKit. Güvenlik, iptal edilebilirlik ve arayüzden bağımsızlık ölçütleriyle
   karşılaştırılır.
3. **Onay:** seçenekler takaslar ve öneriyle birlikte sunulur.
4. **Plan:** onaylanan tasarıma göre uygulama planı yazılır.

### Faz E başında sorulacak kararlar

- apt stratejisi: `apt-get upgrade --with-new-pkgs` + kalanlar için terminal komutu (raporun
  önerisi) ya da yalnız terminal komutu öneren muhafazakâr yaklaşım.
- `apt-get autoremove`ın kullanıcı tercihine bağlanması (bugün koşulsuz ve sessiz,
  `updateflow-helper:46`).
- Gerçek `apt update` ile taze tarama ve "yeniden başlatma gerekli" göstergesi (raporun ek önerisi;
  önceki soru cevapsız kaldı).
- Windows'ta "Zorla Durdur" ve "Tümünü Durdur"un yeni davranışı.
- Başarısız paketin otomatik gizlenmesi (önceki soru cevapsız kaldı).

## 6. Faz F — Windows 10 Uyumluluğu ve Winget Akışı (v0.8.0)

**Hedef:** Uygulamanın Windows 10'da sorunsuz kurulması ve çalışması (#18); winget akışındaki
tutarsızlıkları gidermek.

**Kapatır:** #18; #21'in Windows tarafındaki kalan maddeleri.

- **F1 Kurulum.** `downloadBootstrapper` yerine `embedBootstrapper` (`tauri.conf.json:48-50`);
  VC++ runtime bağımlılığının CI'da doğrulanması.
- **F2 winget sürümü ve yolu.** `winget --version` ayrıştırılır; `--disable-interactivity` sürüme
  göre seçilir; `winget.exe` PATH'te yoksa `%LOCALAPPDATA%\Microsoft\WindowsApps` denenir.
- **F3 Dış bağlantılar.** `tauri-plugin-opener`. `App.tsx:33-40`'taki `<a target="_blank">`
  tıklaması şu an sessizce düşüyor (`wry-0.55.1 src/webview2/mod.rs:781-783`).
- **F4 Windows Update kurulumu.** `UsoClient` yaklaşımının yeniden değerlendirilmesi: Windows
  Update COM API'si ya da dürüst yaklaşım (tarama + ayarlar sayfasını açma).
- **F5 pin ile atlama tutarlılığı.** Pin'li paketler "Tümünü Güncelle"de baştan "askıda" olarak
  atlanır (`commands.rs:82-87` yorumu ve `179-180` filtresi düzeltilir).
- **F6 Tablo ayrıştırıcı.** Uzun ad ve sütun kaymasına dayanıklılık + testler (`winget.rs:22-33,88-109`).
- **F7 Tekli güncelleme.** Kimlik verilmişken tam tarama yapılmaz (`commands.rs:209`).
- **F8 Sürücüler.** Kurulu olmayan `Nvidia.App` için `winget install` (`DriversView.tsx:157-168`).
- **F9 (karara bağlı)** Başarısız paketin otomatik gizlenmesi (`commands.rs:253-267`).

**Faz F başında sorulacak kararlar:** kurulum dosyası boyutu, Windows Update kurulum yaklaşımı,
otomatik gizlenme, clippy/fmt/ESLint'ın CI'a eklenmesi.

**Doğrulama:** CI Windows derlemesi; kullanıcının Windows 10 makinesinde elle test listesi
(temiz kurulum, WebView2 ve VC++ runtime yokken, eski winget sürümü).

## 7. Faz G — Linux'ta Atlama ve Performans (v0.9.0)

**Hedef:** Linux'a kalıcı atlama getirmek (#21) ve taramayı hızlandırmak.

- **G1 Kalıcı atlama.** Sistem Paketleri, Snap ve Uygulamalar tablolarında "Atla" ve Atlananlar
  modalı. Arka uç komutları D1'den beri Linux'ta kayıtlı.
- **G2 `dpkg-query`.** Her `.desktop` dosyası için ayrı süreç yerine tek `dpkg-query -S` çağrısı
  ya da yalnız güncellenebilir paketler için `dpkg-query -L` (`linux/applications.rs:75,197-209`).
  İkinci `apt list --upgradable` çağrısı kaldırılır (`linux/mod.rs:134-139`; store ikisini de çağırıyor).
- **G3 İkon taraması.** Eşleşmede erken çıkış ve tarama başına önbellek
  (`linux/applications.rs:245-293`).

**Doğrulama:** önce/sonra süre ölçümü; birim testleri.

## 8. Mimari Prensipler (Tüm Fazlar)

1. **Onaylı spec'lere uyum.** Bu belge ve önceki spec'lerdeki kararlar yalnız açık bir kararla değişir.
2. **Platform izolasyonu.** Windows kodu Linux'ta derlenmez; tersi de geçerli.
3. **Dürüst durum.** Hata hiçbir zaman "güncel" ya da "tamamlandı" gibi gösterilmez.
4. **Güvenlik değişmezleri.** Faz E'deki İ1–İ9, o fazın tüm koduna bağlayıcıdır.
5. **Test güdümlü geliştirme.** Her arka uç değişikliği Rust birim testi, her arayüz düzeltmesi
   Vitest testi ile başlar; ayrıştırıcılar için Türkçe ve İngilizce örnekler.
6. **YAGNI.** Kapsam dışı listelenenler eklenmez.
7. **Mevcut desenler korunur.** `UpgradeState` ve `store.tsx` desenleri üzerinde hedefli
   iyileştirmeler yapılır; gereksiz yeniden yazım yok.

## 9. Sıralama ve Bağımlılık

```
Faz D (v0.6.0) ── güvenlik ağı, kritik hatalar, #17, #15/#20, npm kaldırma
    │
    ▼
Faz E (v0.7.0) ── güvenli durdurma, güvenilir güncelleme akışı, #19   (D'nin süreç sağlamlığı ve
    │                                                                 tek komut kaydına dayanır)
    ▼
Faz F (v0.8.0) ── Windows 10 ve winget akışı, #18   (E'den bağımsız)
    │
    ▼
Faz G (v0.9.0) ── Linux atlama ve performans   (D1 komut kaydı, E akış motoru)
```

F ve G birbirinden bağımsızdır; Windows makinesine erişim zamanına göre sıraları değiştirilebilir.

## 10. Scope Dışı (YAGNI)

- Windows temizlik modülü ve ek güncelleme kaynağı araştırması (#14 açık, backlog).
- Flatpak desteği (Linux spec'i kararı).
- Ayarlar paneli, kalıcı güncelleme geçmişi, uygulamanın kendi güncellemesi (karar bekliyor).
- Linux'ta paket bazlı canlı durum ve oturum geçmişi (kullanıcı kararı: sonraya).
- i18n altyapısı.
- `.desktop` girdilerinde kullanıcı yerel ayarına göre ad seçimi.
- Birleşmiş yerel/remote branch'lerin temizliği (kod dışı iş; istenirse ayrıca yapılır).

## 11. Versiyon ve Release Planı

| Faz | Versiyon | İçerik | Issue'lar |
|---|---|---|---|
| D | v0.6.0 | Güvenlik ağı ve kritik hatalar, #17, #15/#20, npm kaldırma | #15, #17, #20, #21 (kısmi), #16 |
| E | v0.7.0 | Güvenli durdurma ve güvenilir güncelleme akışı | #19, #21 (kısmi) |
| F | v0.8.0 | Windows 10 uyumluluğu ve winget akışı | #18, #21 (kısmi) |
| G | v0.9.0 | Linux'ta atlama ve performans | #21 (kapanır) |

Her faz tag + GitHub Release (mevcut CI `v*` etiketinde Release yayınlıyor).

## 12. Teknik Referanslar

- Tauri 2 `Builder::invoke_handler` atama davranışı: `tauri-2.11.2` `src/app.rs:1650-1656`.
- Tauri 2 Linux grafik sorunları — WebKitGTK + NVIDIA için `WEBKIT_DISABLE_DMABUF_RENDERER`:
  https://v2.tauri.app/develop/debug/linux-graphics/
- Tauri 2 ön koşullar (Linux): https://v2.tauri.app/start/prerequisites/
- Tauri 2 single-instance eklentisi: https://v2.tauri.app/plugin/single-instance/
- Tauri 2 clipboard-manager eklentisi: https://v2.tauri.app/plugin/clipboard/
- Tauri 2 Content Security Policy: https://v2.tauri.app/security/csp/
- Vitest: https://vitest.dev/ · Testing Library: https://testing-library.com/docs/react-testing-library/intro/
- Önceki spec'ler: `2026-06-15-linux-support-design.md`, `2026-07-22-master-development-plan-design.md`,
  `2026-07-22-permanent-skip-autopin-design.md`.
- Analiz raporu ve doğrulama tablosu (bu oturumun çalışma dosyaları; repoda saklanmaz).
