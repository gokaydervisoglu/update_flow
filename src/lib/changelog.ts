/** Sürüm tarihleri ve Türkçe notlar. İngilizce karşılıkları i18n/releases.en.json dosyasındadır. */
export interface ReleaseNotes {
  /** "0.5.1" biçiminde (başında "v" yok). */
  version: string;
  /** ISO tarih: "YYYY-AA-GG". */
  date: string;
  /** Tek cümlelik, teknik olmayan maddeler. */
  highlights: string[];
}

/**
 * Sürüm notları — en yeni sürüm en üstte. Kaynak: depo geçmişi (etiketler,
 * commit'ler ve PR'lar); her girişin yanında kaynağı yazılıdır.
 *
 * Bakım: yeni sürümde `package.json`, `src-tauri/tauri.conf.json` ve
 * `src-tauri/Cargo.toml` sürümü birlikte artar ve listeye yeni giriş eklenir.
 */
export const CHANGELOG: ReleaseNotes[] = [
  {
    version: "0.18.0",
    date: "2026-12-26",
    highlights: [
      "Linux’ta Geliştirici Araçları altında öncelikli AI & Kodlama Ortamları sekmesi, Genel Bakış güncelleme özeti ve sol menü sayısal güncelleme rozeti eklendi.",
      "Codex CLI, Claude Code, Gemini CLI, OpenCode, Antigravity CLI, T3 Code, Copilot CLI ile uv/pipx, bun, pnpm ve NVM dışı npm araçları için başlatıcı eşlemesi ve onaylı seçmeli güncelleme eklendi.",
      "0.x minor güncellemeler açık onay korunarak seçilebilir hale getirildi; isteğe bağlı başlangıç/zamanlanmış geliştirici taraması, kalıcı güncelleme geçmişi ve satırdan sürüm atlama veya 7 gün erteleme eklendi.",
    ],
  },
  {
    version: "0.17.0",
    date: "2026-12-24",
    highlights: [
      "Uygulama genelinde kurumsal tasarım yenilemesi yapıldı; Ayarlar › Görünüm altında bağımsız 4 zemin (Gece, Karbon, Saf OLED, Beyaz) ve 4 vurgu rengi (İndigo, Monokrom, Çelik Mavi, Mor) seçimi eklendi.",
      "Genel Bakış yalnızca özet durumu gösterecek şekilde sadeleştirildi; satır ve başlık ikincil işlemleri klavye erişilebilir 3 nokta (⋯) menüsünde toplandı.",
      "Gruplanmış sol menü, eşit boyutlu durum/işlem rozetleri, gizlenebilir Beta uyarısı, Türkçeleştirilmiş geliştirici sürüm değişim etiketleri ve yerel Inter / JetBrains Mono yazı tipleri eklendi.",
    ],
  },
  {
    version: "0.16.0",
    date: "2026-12-23",
    highlights: [
      "Linux ve Windows için sistem tepsisi ile Ayarlar › Otomatik Takip altında 'Pencere kapatılınca arka planda aktif et' tercihi (varsayılan kapalı) eklendi.",
      "İsteğe bağlı sistem başlangıcında başlatma, 6/12/24 saatlik salt okunur arka plan kontrolleri, çevrimdışı/pil tasarrufu duyarlılığı ve tekilleştirilmiş güvenlik bildirimleri eklendi.",
      "Son başarılı tarama göstergesi, kalıcı güncelleme geçmişi ekranı, sürüm bazlı atlama ve 7 gün erteleme eklendi.",
    ],
  },
  {
    version: "0.15.1",
    date: "2026-12-22",
    highlights: [
      "Kenar çubuğundaki sürüm numarasının yanında belirgin güncelleme işareti ve Linux (.deb) için tek tıkla kendini güncelleme eklendi.",
      "Önceki sürümde Geliştirici Araçları kapalı olan kurulumlarda Sol Menü anahtarının kilitli kalması düzeltildi.",
    ],
  },
  {
    version: "0.15.0",
    date: "2026-12-22",
    highlights: [
      "Linux’ta Flatpak, AppImage ve doğrulanmış GitHub Releases kaynakları ile Firmware, Kernel, NVIDIA ve Docker için salt okunur sürüm ve güncelleme bildirimi eklendi.",
      "Ayarlar sayfası kategorilere ayrıldı; Genel Bakış kartlarını, sol menü sekmelerini, görünüm yoğunluğunu ve varsayılan açılış ekranını özelleştirebilirsiniz.",
    ],
  },
  {
    version: "0.14.1",
    date: "2026-12-21",
    highlights: [
      "Windows ve AppImage kurulumlarında UpdateFlow yeni sürümleri bulur ve onayınızla yükler.",
      "Ubuntu ve Debian kurulumları UpdateFlow güncellemelerini imzalı APT deposundan alır.",
    ],
  },
  {
    version: "0.14.0",
    date: "2026-12-21",
    highlights: [
      "Node.js, Dart ve Flutter, Rust ve uv için kurulu sürümleri ve kullanılabilen güncellemeleri tek ekranda görebilirsiniz.",
      "Desteklenen araçlarda sürüm kurma, varsayılanı seçme ve kaldırma işlemlerini ayrı ayrı yönetebilirsiniz.",
    ],
  },
  {version:"0.13.0", date:"2026-12-13", highlights:[
    "Geliştirici araçlarını duruma göre filtreleyebilir, ayrıntıları satırdan açabilirsiniz.",
    "Flutter ve Rust kararlı sürümleri için ayrı onaylı güncelleme eklendi.",
  ]},
  {
    version: "0.12.0",
    date: "2026-12-12",
    highlights: [
      "UpdateFlow sistem dilini izler. Ayarlar’dan Türkçe veya İngilizce seçebilirsiniz.",
      "Dil tercihi kaydedilir ve Windows tepsi menüsü ile bildirimlere uygulanır.",
    ],
  },
  {
    version: "0.11.0",
    date: "2026-12-12",
    highlights: [
      "Tanı ekranında tarama durumlarını inceleyebilir ve JSON raporunu kaydedebilirsiniz.",
      "İşlem Günlüğü güncelleme aşamalarını ve WinGet kuyruğundaki ilerlemeyi gösterir.",
      "Güvenlik sayacı görünür APT paketlerinden yüksekse değişiklik yapmadan kontrol edebileceğiniz bir komut gösterilir.",
    ],
  },
  {
    version: "0.10.0",
    date: "2026-12-12",
    highlights: [
      "Linux’ta uygulamaları ve sistem paketlerini Atla ile gizleyebilir, Atlananlar’dan geri getirebilirsiniz.",
      "Aynı adlı APT ve Snap paketleri için ayrı atlama tercihleri tutulur.",
      "Uygulamalar ve Sistem Paketleri tek taramayı paylaşır. Simge araması ve paket eşleştirme daha az işlem gerektirir.",
    ],
  },
  {
    version: "0.9.0",
    date: "2026-12-12",
    highlights: [
      "Windows kurulumuna WebView2 önyükleyicisi eklendi. Eksik çalışma zamanı internetten alınır.",
      "Askıdaki uygulamalar güncelleme kuyruğuna alınmaz. Tekil işlemlerde gereksiz ön tarama kaldırıldı.",
      "Windows Update sistem ayarlarında yönetilir. NVIDIA App için resmî indirme sayfası açılır.",
    ],
  },
  {
    version: "0.8.0",
    date: "2026-12-12",
    highlights: [
      "Linux’ta APT ve Snap tek yetkilendirmeyle arayüzden bağımsız çalışır. Otomatik paket temizliği kaldırıldı.",
      "Kalan güvenlik paketleri, paket veritabanı uyarıları ve yeniden başlatma gereksinimi görünür.",
      "Windows’ta zorla durdurma yalnız UpdateFlow’un başlattığı winget ile sınırlı. Başarısız paketler görünür kalır.",
    ],
  },
  {
    version: "0.7.0",
    date: "2026-12-12",
    highlights: [
      "Linux’ta Geliştirici Araçları ekranı Node.js ailelerini ve her kuruluma ait global npm paketlerini ayrı gösterir.",
      "Claude Code Native için yerel otomatik güncelleme bilgisi ve onaylı manuel güncelleme eklendi.",
      "Sabit başlatıcı yolları ve riskli sürüm değişiklikleri için uyarılar eklendi.",
    ],
  },
  {
    version: "0.6.1",
    date: "2026-12-06",
    highlights: [
      "winget artık farklı PATH ve WindowsApps kurulum konumlarından otomatik olarak bulunur; çalıştırılamadığında gerçek hata ayrıntısı ve \"Tekrar Dene\" düğmesi gösterilir.",
      "\"Microsoft Store'dan kur\" bağlantısı artık doğrudan Microsoft Store App Installer sayfasını (açılamazsa tarayıcıyı) açar.",
    ],
  },
  {
    version: "0.6.0",
    date: "2026-11-25",
    highlights: [
      "Linux'taki siyah kare sorunu giderildi; İşlem Günlüğü fareyle seçilebilir ve \"Tümünü Kopyala\" düğmesiyle panoya kopyalanabilir.", // D6, D7.
      "Başarısız bir tarama artık \"her şey güncel\" gibi gösterilmez; Genel Bakış yalnız güvenilir sayıları verir.", // D5.1–D5.3, D5.5.
      "Windows'ta Windows Update güncellemeleri de uygulama açılışında denetlenir; Genel Bakış, Windows Update sayfası açılmadan bütün kaynakların sonucunu gösterir.", // D5.2.
      "Güncelleme sürerken pencere kapatılmak istenirse uygulama önce onay sorar; Linux'ta X düğmesi uygulamadan gerçekten çıkarır.", // D2.
      "Aynı anda ikinci bir UpdateFlow açılmaya çalışılırsa açık pencere öne gelir.", // D2 (tek örnek).
      "Kenar çubuğunda sürüm numarası ve sürüm notları; her bölümde, aynı işi terminalde elle yapmak için hazır komut.", // Sürüm notları, elle komutlar.
      "npm Global bölümü kaldırıldı; uzayan taramalar üç dakika sonra zaman aşımına uğrar ve hata olarak gösterilir.", // D9, D3.3.
    ],
  }, // Kaynak: Faz D (D0–D10, feat/phase-d-critical-fixes).
  {
    version: "0.5.1",
    date: "2026-09-01",
    highlights: [
      "Linux'ta npm global paketlerinin güncellenmesi düzeltildi; iptal düğmeleri artık yalnız Windows'ta görünüyor.",
    ],
  }, // Kaynak: etiket v0.5.1 (368e8e6), PR #13.
  {
    version: "0.5.0",
    date: "2026-07-22",
    highlights: [
      "\"Atla\" ile güncellenmekte olan paket atlanır, sıradakine geçilir.",
      "\"Askıya Al\" ile bir paket \"Tümünü Güncelle\" listesinden uzak tutulur; \"Sürdür\" ile geri gelir.",
      "Atlanan paketler kalıcı olarak saklanır ve \"Atlananlar\" penceresinden tek tek ya da toplu geri getirilebilir.",
      "Pencere X ile kapatılınca uygulama sistem tepsisinde çalışmaya devam eder ve güncelleme bitince bildirim gönderir.",
      "Uygulama listesinde paketlerin simgeleri gösterilir.",
    ],
  }, // Kaynak: PR #12 (a1ccccc).
  {
    version: "0.4.0",
    date: "2026-07-22",
    highlights: [
      "Linux \"Uygulamalar\" sekmesi tüm kullanıcılara sunuldu (önce 0.3.5 ön sürümünde çıkmıştı).",
      "Paketleri askıda tutma özelliğinin temeli hazırlandı; düğmesi bir sonraki sürümde eklendi.",
    ],
  }, // Kaynak: PR #10 (c9bf4da), PR #11 (77e657a); düğmeler PR #12'de (a1ccccc).
  {
    version: "0.3.5",
    date: "2026-06-17",
    highlights: [
      "Linux'ta yeni \"Uygulamalar\" sekmesi: Chrome, VS Code gibi masaüstü uygulamalarının güncellemeleri tek listede.",
    ],
  }, // Kaynak: etiket v0.3.5 (fcae08b; 76a5599).
  {
    version: "0.3.0",
    date: "2026-06-17",
    highlights: [
      "Linux (Ubuntu/Debian) desteği geldi: sistem paketleri, Snap paketleri ve npm global paketleri aynı pencereden güncellenir.",
      "Güvenlik güncellemeleri listede ayrıca işaretlenir.",
      "Yönetici izni gerektiren güncellemeler için şifre sistemin kendi penceresinde sorulur.",
      "Linux kurulum dosyaları (.deb ve AppImage) yayınlanır; kurulumdan sonra ek adım gerekmez.",
    ],
  }, // Kaynak: etiket v0.3.0 (e012d39), PR #5.
  {
    version: "0.2.5",
    date: "2026-06-10",
    highlights: [
      "Kurulum iyileştirmeleri: WebView2 eksikse otomatik indirilir, winget yoksa uygulama açılır ve üstte uyarı gösterir.",
    ],
  }, // Kaynak: etiket v0.2.5 (84687d0), PR #4 (574c597).
  {
    version: "0.2.0",
    date: "2026-06-10",
    highlights: [
      "Paketler sırayla tek tek güncellenir; her satırda sırada, güncelleniyor ya da bitti durumu gösterilir.",
      "Güncelleme iptal edilebilir: mevcut paket bitirilip sıra durdurulur ya da işlem hemen kesilir.",
      "\"Bu oturumda güncellendi\" listesi ve son çalıştırmanın özeti gösterilir.",
      "NVIDIA paketi güncellenince NVIDIA App otomatik açılır (kapatılabilir).",
      "İşlem günlüğündeki karışık karakterler temizlenir.",
    ],
  }, // Kaynak: etiket v0.2.0 (fbab33d), PR #3 (50ba11d, 27d73b2).
  {
    version: "0.1.0",
    date: "2026-06-10",
    highlights: [
      "İlk sürüm: winget uygulamaları, Windows Update ve ekran kartı sürücüsü tek pencerede toplandı.",
      "Uygulama listesinde arama, çoklu seçim ve toplu güncelleme.",
      "Windows Update taraması ve yüklemeyi başlatma.",
      "Her adım gerçek zamanlı İşlem Günlüğü'nde izlenir.",
      "Türkçe ve İngilizce kurulum dosyası.",
    ],
  }, // Kaynak: etiket v0.1.0 (6177f03), PR #1 ve #2.
];
