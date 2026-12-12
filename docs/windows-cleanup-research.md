# #14 · Windows depolama ve ek güncelleme kaynakları

**Durum** — Araştırma tamamlandı. Uygulama geliştirmesi ertelendi. Windows üzerinde dosya taranmadı veya silinmedi.

## Önerilen ilk adım

Windows 10 ve 11 için kullanıcının açtığı bir depolama ekranı yeterli. İlk sürümde yalnızca Windows'un kendi ayarlarına yönlendirme ve isteğe bağlı, salt okunur bir önizleme öneriyorum. Açılış taramasına disk taraması eklemeyin.

[Microsoft’un depolama kılavuzu](https://support.microsoft.com/en-us/windows/experience/storage-filemanagement/free-up-drive-space-in-windows) geçici dosyaları, temizlik önerilerini ve Storage Sense’i açıklar. [Ayarlar URI listesi](https://learn.microsoft.com/en-us/windows/uwp/launch-resume/launch-settings-app) depolama için `ms-settings:storagesense` hedefini tanımlar. Mevcut sabit hedef açma yöntemi kullanılabilir. Protokol açılamazsa Ayarlar → Sistem → Depolama yolunu gösterin. Temizlik önerilerinin kullanılabilirliğini sürüm bazında kontrol edin.

| Alan | Öneri | Gerekçe |
|---|---|---|
| Kullanıcının geçici klasörü | Kullanıcı isteğiyle sınırlı önizleme | Eski dosya hâlâ kullanımda olabilir. Yaş tek başına silme ölçütü değildir. |
| Windows Update önbelleği, Windows.old ve sistem dosyaları | Windows Depolama ekranına yönlendir | Geri dönüş ve sistem bakımı etkilenebilir. |
| İndirilenler, Geri Dönüşüm Kutusu, OneDrive | Otomatik seçime alma | Kişisel veriler ve bulut eşitleme tercihleri korunur. |
| Tarayıcı profilleri, proje dizinleri ve paket yöneticisi önbellekleri | İlk kapsamdan çıkar | Oturum verileri ve çevrimdışı çalışma etkilenebilir. |

Önizlemede kategori, dosya yolu, son değişiklik zamanı ve boyut gösterilsin. Klasörü açma işlemi yalnızca listelenen konumlar için sunulsun. Tek seferde bir tarama, iptal, zaman sınırı ve sayfalama kullanılsın. Erişilemeyen dosyalar eksik sonuç olarak bildirilsin. Bağlantılar, junction ve diğer reparse noktaları izlenmesin. Tahmini boyut kesin geri kazanılacak alan olarak sunulmasın. Dosya adları tanı raporuna eklenmesin.

## İleride silme onaylanırsa

Ayrı bir karar gerekir. Önizlemeden sonra değişen dosya kimliklerini, kapsam dışı yolları ve kilitli öğeleri atlayın. Yönetici yetkisine geçmeyin. [IFileOperation bayrakları](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-ifileoperation-setoperationflags) geri dönüşüm isteğini ve kalıcı silme uyarısını destekler. Geri dönüşüm garantisi doğrulanamazsa işlem başlatmayın. [İptal kontrolünü](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-ifileoperation-getanyoperationsaborted) ve öğe bazında sonucu ayrı değerlendirin. Denemeler yalnızca sanal makinedeki örnek dosyalarla yapılmalı.

## Diğer güncelleme kaynakları

- [Microsoft Store](https://support.microsoft.com/en-us/windows/apps/turn-on-automatic-app-updates) kendi otomatik güncellemesini yönetebilir. İlk adım olarak Store kitaplığına yönlendirmeyi değerlendirin. WinGet ile aynı uygulamayı iki kez saymayın. Otomatik güncelleme ayarını değiştirmeyin.
- [İsteğe bağlı sürücüler](https://support.microsoft.com/en-au/windows/hardware/drivers/automatically-get-recommended-and-updated-hardware-drivers) için mevcut Windows Update ekranından Ayarlar’a yönlendirme yeterli. Önerilen ve isteğe bağlı sürücüleri aynı toplu işleme eklemeyin.
- Üreticiye özel BIOS ve firmware işlemlerini toplu güncelleme dışında tutun. Bu araştırmada model bazında güvenilir sürüm eşleştirmesi doğrulanmadı.
