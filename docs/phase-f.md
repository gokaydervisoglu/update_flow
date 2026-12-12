# Faz F · Güncelleme güvenilirliği ve Windows durdurma

Tasarım kararı · 12 Aralık 2026 · #19, #21, #24

## F1 · Linux oturumu

Tekil APT, tekil Snap ve birleşik APT → Snap için tek bir pkexec çağrısı yapılır. Sabit adlı geçici systemd hizmeti aynı anda ikinci oturumu engeller. İşçi, arayüz borularından bağımsız olarak kök kullanıcıya özel bir dosyaya yazar. İzleyici kaybolsa bile hizmet devam eder. systemd yoksa işlem başlamaz. Linux durdurma, otomatik dpkg onarımı, paket kaldırma ve otomatik temizlik kapsam dışıdır. APT adımı hata verirse Snap başlamaz.

Tarama yerel listeleri okur. Paket dizini yalnız onaylı APT işleminde yenilenir. dpkg denetimi bir tutarsızlık bildirirse yetkili işlem öncesinde inceleme önerilir. Yeniden başlatma yalnız sistem işaretine göre bildirilir.

## F2 · Windows

Önerilen seçenek mevcut paketin bitmesini bekler. Zorla durdurma yalnız saklanan Child tanıtıcısını kullanır. Adla veya PID ağacıyla toplu sonlandırma yoktur. Bağımsız yükleyiciler devam edebilir. Hata halinde paket görünür kalır. Kalıcı atlama yalnız açık kullanıcı eylemidir.

## F3 ve F4 · Sonuçlar

APT upgrade --with-new-pkgs gerekli yeni bağımlılıklara izin verir. --no-remove kaldırma gerektiren planı reddeder. Etkileşimsiz işlemlerde yerel yapılandırmalar korunur. İşlem sonrası taramada kalanlar ve güvenlik sayısı açıklanır. Neden doğrulanmadan paketlere kesin olarak kilitli denmez. Önce salt okunur simülasyon önerilir. İptal, işlem hatası ve doğrulama hatası ayrı gösterilir.

Testlerde yalnız geçici dizinler, sahte paket komutları ve IPC taklitleri kullanılır. Canlı pkexec, sistem hizmeti ve gerçek güncelleme çalıştırılmaz.

## İşletim sınırları

- Kullanıcı oturumu tek bir polkit isteği gönderir. Sistem politikası gerektiğinde yeniden kimlik doğrulama isteyebilir. Eski helper yeni oturum eylemlerini tanımaz. Yeni .deb ile gelen helper ve işçi birlikte kurulmalıdır.
- Hizmet devralmadan önce pencere kapatılırsa işlem başlamayabilir. Devraldıktan sonra systemd hizmeti istemciden bağımsızdır. Devam eden işlem yeniden açılışta algılanır ve beş saniyede bir kontrol edilir. Önceki oturuma ait kesin çıkış kodu sonradan çıkarılmaz.
- APT işlemi hata verirse Snap adımına geçilmez. Başlamış bir işlemin yaptığı değişiklikler geri alınmaz. Kök kullanıcı günlüklerinin otomatik temizliği bu sürümde yoktur.
- Windows'ta “Atla” etkin winget sürecini durdurur ve paketi kalıcı listeye ekler. Önceden otomatik gizlenmiş paketler korunur. Atlananlar ekranından geri alınabilir.
- Ayrı yükleyicilerin sonlandığı varsayılmaz. Yerel Windows masaüstünde ve gerçek yetkili Linux oturumunda uçtan uca kabul yapılmadan yayın kararı verilmemelidir.

## Referanslar

[systemd-run](https://manpages.debian.org/bookworm/systemd/systemd-run.1.en.html), [apt-get](https://manpages.debian.org/bookworm/apt/apt-get.8.en.html), [dpkg](https://manpages.debian.org/bookworm/dpkg/dpkg.1.en.html), [Rust Child](https://doc.rust-lang.org/std/process/struct.Child.html).
