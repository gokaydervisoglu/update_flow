# Faz G · Windows doğrulaması

Bu kontroller Windows 10 ve 11 için yayın öncesi yapılmalıdır. Linux birim testleri kurulum, COM ve Windows protokol işleyicilerini doğrulamaz.

- [ ] Temiz bir Windows 10 sanal makinesinde NSIS kurulumunu WebView2 mevcutken ve eksikken dene. [Tauri önyükleyicisi](https://v2.tauri.app/distribute/windows-installer/) eksik runtime için internet kullanır. Bağlantı yoksa kurulumu başarılı sayma. CI çıktısında uygulamanın doğrudan VC++ DLL bağımlılıklarını kontrol et.
- [ ] WinGet yokken Store bağlantısını ve Store erişilemediğinde web bağlantısını dene. PATH dışında WindowsApps ve App Installer konumlarını doğrula. App Installer değişince sürümü yeniden denetle.
- [ ] WinGet 1.2 öncesinde güncelleme uyarısını, 1.5 öncesinde askıya alma düğmesinin kapalı olduğunu, 1.6 öncesinde `--disable-interactivity` gönderilmediğini doğrula. Bunlar uygulamanın uyumluluk eşikleridir.
- [ ] Türkçe ve İngilizce örneklerde uzun ad, kesilmiş kimlik, boş liste ve askıya alma sorgu hatasını dene. Aynı pakete iki işlem başlamamalı. Tekli işlemde tam liste yalnız işlem sonrasında yenilenmeli. Paket işlemlerini sahte WinGet ile dene.
- [ ] [Windows Update](https://learn.microsoft.com/en-us/windows/uwp/launch-resume/launch-settings-app) düğmesi yalnız Ayarlar’ı açmalı. Protokol eksikse hata görünmeli. Yükleme veya yeniden başlatma tetiklenmemeli.
- [ ] NVIDIA GPU ile ve olmadan sürücüler panelini dene. [WinGet kataloğunda](https://github.com/microsoft/winget-pkgs/tree/master/manifests/n/Nvidia) doğrulanamayan bir kimlikle kurulum başlatılmaz. Kullanıcı isterse [NVIDIA App sayfası](https://www.nvidia.com/en-us/software/nvidia-app/) açılır.
