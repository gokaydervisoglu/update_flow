/** Bir sürümün notları. Tek veri kaynağı budur (ayrı CHANGELOG.md yok). */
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
 * Yayından önce `DOĞRULANACAK` işaretli satırlar kullanıcı tarafından doğrulanır.
 */
export const CHANGELOG: ReleaseNotes[] = [
  {
    // YER TUTUCU — 0.6.0 henüz yayınlanmadı. Kaynak: Faz D planları (BP = bu plan;
    // P1 = docs/superpowers/plans/2026-11-23-phase-d1-backend-hardening.md).
    version: "0.6.0",
    // DOĞRULANACAK (kullanıcı): tarih yer tutucudur; yayın günüyle değiştirilir (Plan 3).
    date: "2026-11-23",
    highlights: [
      "Linux'taki siyah kare sorunu giderildi; İşlem Günlüğü fareyle seçilebilir ve \"Tümünü Kopyala\" düğmesiyle panoya kopyalanabilir.", // BP Görev 3, BP Görev 2.
      "Başarısız bir tarama artık \"her şey güncel\" gibi gösterilmez; Genel Bakış yalnız güvenilir sayıları verir.", // BP Görev 5.
      "Windows'ta Windows Update güncellemeleri de uygulama açılışında denetlenir; Genel Bakış, Windows Update sayfası açılmadan bütün kaynakların sonucunu gösterir.", // BP Görev 10.
      "Güncelleme sürerken pencere kapatılmak istenirse uygulama önce onay sorar; Linux'ta X düğmesi uygulamadan gerçekten çıkarır.", // BP Görev 4 (onay); P1 Görev 7 (X ile çıkış).
      "Aynı anda ikinci bir UpdateFlow açılmaya çalışılırsa açık pencere öne gelir.", // P1 Görev 7 (tek örnek).
      "Kenar çubuğunda sürüm numarası ve sürüm notları; her bölümde, aynı işi terminalde elle yapmak için hazır komut.", // BP Görev 8, BP Görev 9.
      // DOĞRULANACAK (kullanıcı): npm Global bölümünün kaldırılması Plan 3'te (henüz yazılmadı;
      // karar: master spec D9). Üç dakika zaman aşımı: P1 Görev 2 (SCAN_TIMEOUT = 180 saniye).
      "npm Global bölümü kaldırıldı; uzayan taramalar üç dakika sonra zaman aşımına uğrar ve hata olarak gösterilir.",
    ],
  }, // Kaynak: Faz D planları (madelerin yanındaki yorumlar); tarih ve npm maddesi DOĞRULANACAK.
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
