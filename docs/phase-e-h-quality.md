# Faz E–H birleşik kalite kontrolü · 12 Aralık 2026

Kontrol edilen çalışma ağacı `feat/phase-h-linux-skip-performance`, sürüm 0.10.0. Dört dalın Git tabanı `68001ac`. Fazlar henüz commit edilmediği için Git dal karşılaştırması tek başına yeterli değildir. Çalışma ağaçları izlenmeyen proje dosyalarıyla birlikte karşılaştırıldı. E dizinindeki yerel Serena ayarları dışında önceki aşamalara ait eksik dosya bulunmadı.

## Bulgular ve düzeltmeler

- Geliştirici araçları güncellenirken çıkış onayı tetiklenmiyordu. Ortak işlem sayacı tüm güncelleme ve doğrulama sırasını kapsıyor. Başarı ve hata sonrasında sayaç eski değerine dönüyor. İlk başarısız adımda kuyruk duruyor.
- WinGet, standart hata akışına metin yazmadan başarısız olduğunda boş liste gösterebiliyordu. Boş sonuçta yalnız başarı ve [Microsoft’un belgelediği](https://github.com/microsoft/winget-cli/blob/master/doc/windows/package-manager/winget/returnCodes.md) iki özel kod kabul ediliyor. Bunlar paket bulunamaması (`0x8A150014`) ve uygulanabilir güncelleme bulunamaması (`0x8A15002B`). Özel kodda hata metni varsa tarama başarısız sayılıyor. Kısmi sonuçlarda günlükte uyarı veriliyor.

## Doğrulama

- 20 arayüz test dosyasında 103 test geçti. Yeni senaryolar geliştirici ve sistem kuyruklarının birbirini engellediğini, bir kaynağın diğerini gereksiz taramadığını doğruluyor.
- Rust tarafında 111 kütüphane ve 3 uygulama testi geçti. WinGet’in 22 testi bu toplama dahildir. Linux’ta geçici kaynak kopyasında Windows komut modülleri ve Tauri komut kayıtları da derlendi.
- TypeScript, Vite üretim derlemesi, bağımlılık listesi, sürüm tutarlılığı, shell sözdizimi ve Git boşluk denetimi başarılı.
- AMD64 Debian paketi kurulmadan açıldı. Yardımcı betik, işçi, polkit dosyası ve kurulum betikleri kaynakla eşleşti. Polkit hedefi, dosya sahipliği ve izinler kontrol edildi.
- AMD64 AppImage başarıyla paketlendi ve geçici dizine çıkararak çalıştırma modunda açıldı. FUSE bağlama davranışı sınanmadı.
- Her iki paketin açılışında sanal ekran, ayrı D-Bus oturumu ve geçici kullanıcı dizini kullanıldı. Sahte APT ve Snap tarayıcıları birer kez çağrıldı. Sahte dpkg-query ile iki grup işlendi. Atlama dosyası oluşturulmadı. Bu test tam sistem sanal makinesi değildir. Yerel sağlık ve güvenlik sayacı sorguları salt okunurdur.

## Yerel test paketlerinin SHA-256 değerleri

| Paket | SHA-256 |
| --- | --- |
| Debian amd64 | `43bdf85e37b001db723d6aa7909460b574b01909a14bd59ca4ecb11528ea6689` |
| AppImage amd64 | `2d412c3ca20adf234cb92ddfb968ddfeb47c82bfff8c9a70213a18682efb03a8` |

## Yayın öncesi kalanlar

- Windows 10 ve 11 üzerinde [kurulum, WinGet ve protokol testleri](phase-g.md) yapılmalı. NSIS ve Windows CI çalıştırılmadı.
- Yalıtılmış Linux sanal makinesinde kurulum, polkit ve systemd üzerinden yetkilendirilmiş iş akışı, pencere kapatılıp açıldıktan sonra oturum takibi kontrol edilmeli. Mevcut bilgisayarda bu işlemler yapılmadı.
- NVM, npm ve Claude Code güncellemeleri gerçek kullanıcı profilinde denenmedi. Sürüm ve hata senaryoları sahte verilerle sınandı.
- Gerçek yayına geçmeden önce önceki fazların izlenmeyen dosyaları da dahil olmak üzere sürüm içeriği gözden geçirilmeli. Bu kontrol yayın onayı vermez.
