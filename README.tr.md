# UpdateFlow

[English](README.md) · [Türkçe](README.tr.md)

<p>
  <a href="https://getupdateflow.vercel.app/tr/"><img alt="Web sitesi" src="https://img.shields.io/badge/Web%20sitesi-updateflow-7c5cff?style=for-the-badge&logo=vercel&logoColor=white"></a>
  <a href="https://github.com/gokaydervisoglu/update_flow/releases/latest"><img alt="Son sürüm" src="https://img.shields.io/github/v/release/gokaydervisoglu/update_flow?style=for-the-badge&label=S%C3%BCr%C3%BCm&color=18181b"></a>
</p>

UpdateFlow, Windows ve Debian tabanlı Linux için ücretsiz bir masaüstü güncelleme yöneticisidir. Bekleyen güncellemeleri tek pencerede gösterir, seçtiklerinizi tek izinle sırayla kurar ve çalıştırdığı her komutu günlüğe yazar.

![UpdateFlow v0.18.0 genel bakış ekranı — Linux, güvenlik ve AI araçları güncellemeleri](docs/overview.tr.png)

| Platform | Neler yapabilirsiniz |
| --- | --- |
| Windows | winget ile uygulamaları güncelleyin, paketleri askıya alın ya da atlayın, Windows Update sonuçlarını görün ve kurmak için Ayarlar'ı açın, GPU sürücüsünü kontrol edip NVIDIA App'i açın. |
| Linux | Masaüstü uygulamalarını, APT sistem paketlerini (güvenlik güncellemeleri işaretli) ve Snap paketlerini güncelleyin. Paketleri kaynağa göre atlayın. Geliştirici araçlarını ayrıca yönetin. |
| İkisi de | İlerlemeyi canlı günlükte izleyin, aynı işi yapan terminal komutunu kopyalayın, tanı çalıştırıp JSON raporu kaydedin. |

![UpdateFlow ekran görüntüleri kolajı: AI ve kodlama ortamları, Windows WinGet uygulamaları, Linux APT güvenlik güncellemeleri ve özelleştirilebilir açık/koyu temalar](docs/collage.tr.png)

Bu sayfa `main` dalını anlatır. Yayınlanmış sürümlerde bazı özellikler henüz olmayabilir.

## Kurulum

En son paketi [web sitesinden](https://getupdateflow.vercel.app/tr/) ya da [GitHub Releases](https://github.com/gokaydervisoglu/update_flow/releases) sayfasından indirin.

- **Windows 10 (1809+) veya 11.** `UpdateFlow_*_x64-setup.exe` dosyasını çalıştırın. [winget](https://aka.ms/getwinget) 1.2+ gerekir (askıya alma için 1.5+, [uyumluluk notları](docs/phase-g.md)). [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) eksikse kurulum onu indirir, bu yüzden internet gerekir. Temiz bir Windows 10 makinede kurulum henüz doğrulanmadı.
- **Ubuntu 22.04+ veya Debian 12+** (ve Linux Mint, Pop!_OS gibi türevleri). `.deb` paketini APT ile kurun, örnekteki adı indirdiğiniz dosyanın adıyla değiştirin:

  ```bash
  sudo apt install ./UpdateFlow_SURUM_amd64.deb
  ```

  Tek başına `dpkg -i` yerine `apt install` kullanın. APT, paketin ihtiyaç duyduklarını da kurar: `policykit-1` (pkexec) ve bir masaüstü kimlik doğrulama aracı, `apt`, `systemd` 240+ ve WebKitGTK, varsa `snapd`. `dpkg -i` bağımlılıkları çözmediği için "policykit-1 bulunamadı" benzeri hatalar verebilir. `.deb` root helper'ı, işçisini ve polkit eylem dosyasını da kurar, böylece sistem güncellemeleri ek adım olmadan çalışır. Uygulamayı menüde "UpdateFlow" olarak bulursunuz.
- **AppImage** güncellemeleri gösterebilir, ama `.deb` ile gelen helper olmadan sistem paketlerini kuramaz.

UpdateFlow sistemin neleri desteklediğini algılar. `snapd` yoksa Snap paneli hata vermeden boş kalır.

### UpdateFlow’u güncelleme

Güncellemeleri etkinleştirmek için 0.14.1 veya sonraki bir sürümü bir kez kurun. Windows ve yazma izniniz olan AppImage kurulumlarında uygulama açılışta yeni sürümleri kontrol eder. Kenar çubuğundan tekrar kontrol edebilir, diğer paket işlemleri bitince kurulumu ve yeniden başlatmayı onaylayabilirsiniz. Windows’ta bu işlem için uygulamayı normal kullanıcı olarak açın.

amd64 `.deb` paketi `/etc/apt/sources.list.d/updateflow.sources` dosyasına imzalı bir APT kaynağı ekler. APT dizinini yeniledikten sonra `update-flow` paketini sistem paket yöneticisinden güncelleyebilirsiniz. İmza anahtarı bu kaynağa özeldir. Kaynağı kapatmak için dosyaya `Enabled: no` ekleyin.

## Özellikler

### Her iki platformda

- 📊 **Genel Bakış** bekleyen güncellemeleri ve her taramanın durumunu (başarılı, başarısız, taranmamış) gösterir. **Tümünü Güncelle** kuyruğu başlatır.
- 📜 **Canlı İşlem Günlüğü** komut çıktısını indirme yüzdeleriyle birlikte akıtır. Metni seçebilir ya da **Tümünü Kopyala** ile kopyalayabilirsiniz.
- ⌨️ **Terminal komutları** her bölümde ve paket satırında gösterilir, aynı işi terminalde de yapabilirsiniz.
- 🩺 **Tanı** güncelleme bileşenlerini ve son taramaları denetler, JSON raporunu İndirilenler klasörüne kaydeder. Raporda bilgisayar adı, paket listesi, dosya yolları ve ham günlük yoktur. Kopyaladığınız günlüğü paylaşmadan önce kendiniz gözden geçirin.
- 🛡️ **Güvenli kapatma ve tek örnek.** Güncelleme sürerken kapatmak onay ister. UpdateFlow'u yeniden başlatırsanız açık pencere öne gelir.
- 🏷️ **Sürüm ve sürüm notları** kenar çubuğunun altındadır.
- 🎨 **Özelleştirilebilir kurumsal tema:** Bağımsız zemin (Gece, Karbon, Saf OLED, Beyaz) ve vurgu (İndigo, Monokrom, Çelik Mavi, Mor) seçenekleri ile sadeleştirilmiş 3 nokta (`⋯`) işlem menüleri.

### Windows

- 📦 **Uygulama güncellemeleri (winget).** Arama, tekli veya çoklu seçim, askıya alma (`winget pin`), kalıcı atlama ve toplu güncelleme. Türkçe ve İngilizce winget çıktısıyla çalışır.
- 🔐 **Kuyruk başına tek yönetici izni.** winget kuyruğu başlamadan önce izin bir kez sorulur (Uygulamalar sayfasından kapatılabilir). Onaylarsanız UpdateFlow aynı kuyrukla yönetici olarak yeniden açılır ve kurulumlar tek tek UAC sormaz. Reddederseniz kuyruk izinsiz çalışır.
- 🚦 **Paket bazlı canlı durum:** *Sırada → Güncelleniyor (%) → Güncellendi / Başarısız / İptal / Atlandı*. Biten paketler "Bu oturumda güncellendi" listesinde kalır.
- ⏹ **Durdur ve Atla.** Kuyruğu kademeli durdurun (*Sırayı durdur*, *Zorla durdur*) ya da etkin paketi **Atla** ile geçin. Yalnız UpdateFlow'un başlattığı winget işlemleri durur, bağımsız yükleyiciler çalışmaya devam edebilir. Başarısız paketler görünür kalır.
- 🔔 **Sistem tepsisi.** X ile kapatınca pencere tepsiye gizlenir, güncellemeler bitince bildirim gelir.
- 🪟 **Windows Update** açılışta taranır (KB numarası, boyut, önem derecesi). Kurulum ve yeniden başlatma Windows Ayarları'nda yapılır, UpdateFlow sayfayı sizin için açar.
- 🎮 **Sürücüler / GPU** ekran kartlarını ve sürücü sürümlerini gösterir (NVIDIA sürümünü bilinen `560.94` biçiminde), winget'in bulduğu NVIDIA paketlerini günceller ve NVIDIA App'in resmî indirme sayfasını açar.
- 🚀 **NVIDIA App** bir NVIDIA paketi güncellenince kendiliğinden açılır (kapatılabilir), Sürücüler sekmesinden de açılabilir.

### Linux (Ubuntu/Debian)

- 🖥️ **Uygulamalar** `.desktop` girdisi olan masaüstü uygulamalarının (Chrome, VS Code gibi) APT güncellemelerini simgeleriyle listeler.
- 🛡️ **Sistem Paketleri (APT)** güncellenebilir paketleri listeler, güvenlik güncellemelerini rozetle işaretler ve `apt-check` özetini gösterir.
- 📦 **Snap paketleri** tek tek ya da birlikte yenilenebilir.
- ⏭️ **Atla ve Atlananlar.** Uygulamalar ve Sistem Paketleri aynı APT atlama listesini paylaşır, Snap'in listesi ayrıdır. Atlamak paketi yalnız UpdateFlow'un hedeflerinden çıkarır. Sistem çapında sürüm kilidi oluşmaz, bağımlılıklar ve başka araçlar paketi yine değiştirebilir.
- 🧰 **Geliştirici Araçları ve AI Ortamları**'nın kendi seçimi ve onayı vardır, Ayarlar'dan gizlenebilir. AI kodlama ortamlarını öncelikli sekmede gösterir (Codex CLI, Claude Code, Gemini CLI, OpenCode, Antigravity CLI, T3 Code, Copilot CLI ve `uv`/`pipx` AI araçları); `codex-t3` gibi wrapper'ları `.env` dosyalarını okumadan ilgili kurulumla eşler; NVM ile Node.js (**Sürüm yönetimi** dahil), NVM dışı npm/`bun`/`pnpm` prefixlerini, kararlı Rust ve Flutter'ı (Dart, Flutter'ı izler) kapsar. `Minor (0.x)` güncellemeler açık onay korunarak tekil ya da toplu seçilebilir; ana sürüm geçişleri ayrı onay ister. Açılış/zamanlanmış salt okunur takip, geçmiş kaydı ve sürüm atlama/erteleme desteklenir. [Güvenlik sınırları ve destek tablosu](docs/developer-tools.md).
- 🔐 **Tek parola penceresi.** APT ve Snap güncellemeleri root ister, bu yüzden masaüstünüzün kendi parola penceresi (GNOME/KDE) pkexec ve polkit ile açılır. Linux'ta sistem tepsisi yoktur, X uygulamadan çıkar.

## Dil

UpdateFlow Türkçe sistemlerde Türkçe, diğerlerinde İngilizce açılır. **Ayarlar → Arayüz dili** bölümünden değiştirebilirsiniz (İngilizce arayüzde **Settings → Interface language**). Pencere başlığı, tepsi menüsü ve yeni bildirimler seçiminize uyar, önceki tarama mesajları bir sonraki taramada değişir. Kopyalanan günlükte ham komut çıktısı korunur.

## Linux'ta yetkilendirme

1. **Tarama root gerektirmez.** Yalnız paket listeleri okunur.
2. **Güncelleme root gerektirir.** APT ve Snap birlikte seçildiğinde tek bir `pkexec` çağrısı yapılır. Parola sorulup sorulmayacağı sistemin polkit politikasına bağlıdır.
3. **Pencere kapansa da sürer** (v0.8.0+ helper ve işçi). İş sistem hizmeti olarak çalışır, oturum günlükleri `/var/log/updateflow/` altında yalnız root erişimiyle saklanır, uygulama yeniden açılınca etkin işi kontrol eder.
4. **APT kapsamı.** Gerekli bağımlılıklar kurulabilir, paket kaldıracak işlemler reddedilir. Otomatik temizleme ve onarım yoktur. Güncelleme sonrası listede kalan paketler, güvenlik uyarıları ve salt okunur tanı komutları Sistem Paketleri ekranındadır. [Faz F kararları](docs/phase-f.md).
5. **APT ve Snap birlikte atlamayla** güncellenirken v0.10.0+ helper ve işçi gerekir, eski helper isteği reddeder. Atlanan bir paket bağımlılık olarak ya da sistemin kendi otomatik güncellemesiyle değişebilir. [Faz H](docs/phase-h.md).

polkit olmayan sunucularda pkexec çalışmaz, uygulama net bir hata gösterir.

## Geliştirme

UpdateFlow Tauri 2, React, TypeScript ve Tailwind CSS ile geliştirildi. Electron yerine sistemin WebView'ünü kullanır (Windows'ta WebView2, Linux'ta WebKitGTK). Node.js 22, npm, kararlı Rust ([rustup](https://rustup.rs)) ve işletim sisteminiz için [Tauri ön koşulları](https://v2.tauri.app/start/prerequisites/) gerekir. Ubuntu'da:

```bash
sudo apt install libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
```

```bash
npm ci
npm test                 # ön yüz testleri (Vitest + Testing Library)
npm run build            # tip denetimi ve ön yüz derlemesi
cargo test --locked --manifest-path src-tauri/Cargo.toml   # backend birim testleri
npm run tauri dev        # hot reload ile masaüstü penceresi
npm run tauri build      # yerel kurulum paketi (Windows'ta NSIS, Linux'ta .deb ve AppImage)
```

Linux'ta `python3 tests/apt-simulation.py`, paket kurmadan geçici bir test deposunda bağımlılık çözümünü denetler. `npm run dev` yalnız arayüzü tarayıcıda açar. Orada Tauri komutları çalışmadığı için veri alanları boş kalır ve platform "unknown" görünür.

### CI ve sürümler

`.github/workflows/build.yml` PR'larda, `main` dalına gönderimde, `v*` etiketlerinde ve elle başlatıldığında çalışır. Yalnız Markdown dosyalarına, `docs/`, `LICENSE` ya da web sitesine (`site/`) dokunan değişiklikler çalıştırmaz.

- **frontend:** `npm run build` ve `npm test`.
- **rust-tests:** `windows-latest` ve `ubuntu-22.04` üzerinde `cargo test`, Linux'ta ayrıca APT simülasyonu.
- **windows:** NSIS kurulum paketini derler, harici VC++ runtime gerektirmediğini ve ana pencerenin açıldığını denetler.
- **linux:** `ubuntu-22.04` üzerinde `.deb` ve AppImage derler.
- **publish:** `main` dalında dört iş geçince `src-tauri/tauri.conf.json` içindeki yeni kararlı sürümden `vX.Y.Z` etiketi ve GitHub Release oluşturur. Windows kurulum dosyası, `.deb` ve AppImage yüklenince sürüm herkese açılır. Sürümle eşleşen `vX.Y.Z` etiketiyle veya bu etiketle elle başlatılan bir çalışmayla da yayın yapılabilir.

Yeni sürüm için `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` ve `src-tauri/Cargo.lock` sürümlerini birlikte artırın. Site sürüm numarasını ve indirme bağlantılarını en güncel GitHub Release’ten alır.

### Mimari

```
src/                      React arayüzü (TypeScript + Tailwind v4)
 ├─ store.tsx             Paylaşılan durum (StoreContext + ayrı LogContext)
 ├─ i18n/                 Türkçe ve İngilizce metinler, sürüm notları
 ├─ lib/                  api, tarama durumu, elle komutlar, değişiklik günlüğü, etkinlik
 └─ components/           Dashboard, Sidebar, platform görünümleri, diyaloglar ve testler

src-tauri/                Rust backend (Tauri 2)
 ├─ src/lib.rs            Platforma göre invoke handler, tek örnek kilidi, Windows tepsisi
 ├─ src/process.rs        Tarama zaman aşımı, gizli komutlar, etkin işlem sayacı
 ├─ src/skip_list.rs      Kalıcı atlama listesi (Windows ve Linux)
 ├─ src/diagnostics.rs    Tanı raporu
 ├─ src/commands.rs       Windows komutları (winget, WUA COM, Ayarlar, GPU)
 ├─ src/elevation.rs      Güncelleme kuyruğu için Windows yönetici izni
 ├─ src/powershell.rs     PowerShell yürütücü (UTF-8 zorlamalı)
 ├─ src/winget.rs         winget tablo ayrıştırıcısı ve kimlik doğrulaması
 ├─ src/linux/            Linux komutları: apt, applications, snap, system, polkit,
 │                        stream, developer/ (NVM, npm, Claude Code, SDK'lar)
 └─ resources/            polkit politikası, root helper ve işçi, deb bakım betikleri
```

- Platform açılışta `@tauri-apps/plugin-os` ile algılanır ve uygun paneller gösterilir. Windows ve Linux kodu `#[cfg(target_os = ...)]` ile ayrılır, her platform binary'sine yalnız kendi kodu girer.
- winget çıktısı yerelleştirildiği için ayrıştırıcı sütun adlarına değil tablo yapısına dayanır.
- Komut çıktısı (`\r` tabanlı ilerleme dahil) satır satır `update-log` olayıyla arayüze gelir. Günlük ayrı bir `LogContext` içinde tutulduğu için yeni satırlar diğer panelleri yeniden çizmez.
- Windows Update, yönetici hakkı olmadan `Microsoft.Update.Session` COM API'si ile taranır.
- Linux'ta `/usr/share/updateflow/updateflow-helper`, `pkexec` ile çalışır. Paket adları Rust'ta ve betikte doğrulanır ve `--` ayırıcısından sonra geçirilir.

## Lisans

UpdateFlow [MIT Lisansı](LICENSE) ile yayınlanır.
