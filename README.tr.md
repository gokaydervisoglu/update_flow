# UpdateFlow

[English](README.md) · [Türkçe](README.tr.md)

<p>
  <a href="https://updateflow-opal.vercel.app/tr/"><img alt="Web sitesi" src="https://img.shields.io/badge/Web%20sitesi-updateflow-7c5cff?style=for-the-badge&logo=vercel&logoColor=white"></a>
  <a href="https://github.com/gokaydervisoglu/update_flow/releases/latest"><img alt="Son sürüm" src="https://img.shields.io/github/v/release/gokaydervisoglu/update_flow?style=for-the-badge&label=S%C3%BCr%C3%BCm&color=18181b"></a>
</p>

**Windows ve Linux için modern güncelleme merkezi.** Dağınık güncelleme deneyimini tek bir şık ve modern arayüzde toplar.

- **Windows**: `winget`, Windows Update, NVIDIA sürücüleri
- **Linux (Ubuntu/Debian)**: Masaüstü Uygulamaları, `apt` sistem paketleri + güvenlik güncellemeleri, Snap paketleri

> Tauri 2 + React + TypeScript + Tailwind CSS ile geliştirilmiştir. Electron yerine işletim sisteminin yerleşik WebView'ünü kullanır (Windows: WebView2, Linux: WebKitGTK). Uygulama açılışta işletim sistemini algılar ve platforma uygun panelleri gösterir.

## Dil seçimi

UpdateFlow Türkçe sistemlerde Türkçe, diğer sistemlerde İngilizce açılır. **Ayarlar → Arayüz dili** bölümünden sistem dilini izleyebilir veya Türkçe ve İngilizce arasında seçim yapabilirsiniz. İngilizce arayüzde **Settings → Interface language → Türkçe** yolunu izleyin. Tercihiniz sonraki açılışlar için saklanır. Önceki tarama mesajları yeniden taramaya kadar ilk dilinde kalır. Kopyalanan günlükte ham komut çıktısı korunur.

## Özellikler

**Tanı** ekranı son tarama durumlarını ve yerel bileşenleri denetler. JSON raporunu İndirilenler klasörüne kaydedebilirsiniz. **İşlem Günlüğü** güncelleme aşamalarını ve sonucu gösterir.

### Her iki platformda ortak

- 📊 **Genel Bakış paneli** — bekleyen güncellemeleri ve tarama durumlarını (başarılı, başarısız, taranmamış) dürüstçe gösterir; **Tümünü Güncelle** ile tek tıkla kurulum başlatır.
- 📜 **Canlı işlem günlüğü** — komut çıktısı (indirme yüzdesi dahil) gerçek zamanlı akar; metin fareyle seçilebilir ve **Tümünü Kopyala** düğmesiyle panoya kopyalanır.
- ⌨️ **Elle terminal komutu** — her güncelleme bölümünde ve paket satırında aynı işi terminalde yapacak hazır komut görüntülenir ve kopyalanır.
- 🛡️ **Güvenli kapatma ve tek örnek** — güncelleme sürerken pencere kapatılmak istendiğinde onay diyaloğu açılır; ikinci bir UpdateFlow başlatılırsa mevcut pencere öne getirilir.
- 🏷️ **Sürüm ve sürüm notları** — kenar çubuğunun altında kurulu sürüm gösterilir ve sürüm notları penceresi açılır.
- 🌙 **Modern koyu tema** — Fluent'ten ilham alan koyu kartlar ve degrade vurgulu arayüz.

### Windows

- 📦 **Uygulama güncellemeleri (winget)** — yüklü paketlerin yeni sürümlerini listeler; arama, tekli/çoklu seçim, askıya alma (`pin`), kalıcı atlama veya toplu güncelleme. Türkçe ve İngilizce winget çıktısıyla uyumludur.
- 🚦 **Paket bazlı canlı durum** — toplu güncellemede her paket sırayla işlenir; satırında *Sırada → Güncelleniyor (% ilerleme) → Güncellendi/Başarısız/İptal/Atlandı* rozeti görünür, biten paketler "Bu oturumda güncellendi" listesinde kalır.
- ⏹ **İptal ve Atla** — süren güncelleme kademeli durdurulabilir (*Sırayı durdur*, *Zorla durdur*) veya aktif paket **Atla** ile geçilir. Yalnız UpdateFlow’un başlattığı winget durdurulur. Bağımsız yükleyiciler çalışmaya devam edebilir. Başarısız paketler otomatik gizlenmez.
- 🔔 **Sistem tepsisi (tray)** — Windows'ta pencere X ile tepsiye gizlenir, güncelleme bitince bildirim gönderilir.
- 🚀 **NVIDIA App otomasyonu** — NVIDIA paketi güncellenince NVIDIA App otomatik açılır (kapatılabilir); Sürücüler sekmesinden tek tıkla da açılır.
- 🪟 **Windows Update** — Microsoft Update kataloğunu COM API üzerinden açılışta tarar (KB numarası, boyut, önem derecesi); yükleme ve yeniden başlatma için Windows Ayarları’nı açar.
- 🎮 **Sürücüler / GPU** — ekran kartlarını ve sürücü sürümlerini gösterir; NVIDIA WDDM sürümünü bilinen `560.94` biçimine çevirir, WinGet’in bulduğu NVIDIA paketlerini günceller ve NVIDIA App’in resmî indirme sayfasını açabilir.

### Linux (Ubuntu/Debian)

- 🖥️ **Uygulamalar** — Chrome, VS Code gibi `.desktop` girdili masaüstü uygulamalarının apt güncellemelerini simgeleriyle birlikte tek listede sunar.
- 🛡️ **Sistem paketleri (apt)** — `apt list --upgradable` ile güncellenebilir paketleri listeler; güvenlik güncellemelerini (`-security` origin) rozetle ayırt eder ve `/usr/lib/update-notifier/apt-check` bilgisini gösterir.
- 📦 **Snap paketleri** — `snap refresh --list` ile yenilenebilir snap'leri listeler; tekli veya toplu yeniler. `snapd` kurulu değilse sessizce boş liste gösterir.
- **Atla ve Atlananlar** — Uygulamalar ve Sistem Paketleri aynı APT tercihini paylaşır. Snap bağımsızdır. Atlanan paketler UpdateFlow’un doğrudan hedeflerinden çıkar. Sistem çapında sürüm kilidi oluşmaz.
- **Geliştirici Araçları** — Linux’ta Ayarlar’dan açıp kapatabilirsiniz. Sürüm yönetimi sekmesinde Node.js sürümünü seçip geçişi inceleyebilirsiniz. NVM, runtime başına global npm ve Claude Code Native için ayrı tarama ve onaylı işlemler. Kararlı Rust ve Flutter için ayrı onaylı güncelleme, bağlı Dart sürümü ve diğer araçlar için sürüm takibi. [Güvenlik sınırları ve destek tablosu](docs/developer-tools.md).
- 🔐 **pkexec + polkit yetkilendirmesi** — apt ve snap güncellemeleri root gerektirir; GNOME/KDE'nin yerel şifre penceresi açılır. Linux'ta sistem tepsisi yoktur; X düğmesi uygulamadan gerçekten çıkarır.

## Ekran Yapısı

```
┌────────────┬─────────────────────────────────────────┐
│  UpdateFlow│  Merhaba 👋             [Tümünü Güncelle] │
│            │  ┌─────────┐ ┌─────────┐ ┌─────────┐     │
│ Genel Bakış│  │ 12      │ │ 3       │ │ 560.94  │     │  (Windows)
│ Uygulamalar│  │ uygulama│ │ Windows │ │ GPU     │     │
│ Win Update │  └─────────┘ └─────────┘ └─────────┘     │
│ Sürücüler  │                                            │
│ Günlük     │  ┌─────────┐ ┌─────────┐ ┌─────────┐     │
│            │  │ 4       │ │ 12      │ │ 2       │     │  (Linux)
│ v0.13.0    │  │ Uygulama│ │ apt     │ │ snap    │     │
└────────────┴─────────────────────────────────────────┘
```

## Gereksinimler

### Windows

- Windows 10 1809+ veya Windows 11
- [App Installer / winget](https://aka.ms/getwinget) 1.2+ (askıya alma için 1.5+, [uyumluluk notları](docs/phase-g.md))
- [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) — NSIS paketine önyükleyici dahildir. Runtime eksikse internet gerekir.

### Linux (Ubuntu/Debian)

- Ubuntu 22.04+ / Debian 12+ (veya türevleri: Linux Mint, Pop!_OS)
- `policykit-1` (pkexec — GNOME/KDE masaüstlerinde varsayılan)
- `apt` ve çalışan `systemd` (240 veya üzeri, yetkili güncellemeler için)
- `snapd` (opsiyonel — snap paketleri için; Ubuntu masaüstünde varsayılan)
- WebKitGTK (Tauri çalışma zamanı bağımlılığı; `.deb` kurulumuyla gelir)

> **Not:** Uygulama, çalıştığı sistemin yeteneklerini algılar. `snapd` yoksa Snap paneli sessizce boş kalır, hata vermez.

## Kurulum

En son sürümü [GitHub Releases](https://github.com/gokaydervisoglu/update_flow/releases) sayfasından indirin.

### Windows

NSIS kurulum paketini (`UpdateFlow_*_x64-setup.exe`) çalıştırın. WebView2 runtime eksikse kurulum otomatik olarak indirir.

### Linux (Ubuntu/Debian)

`.deb` paketini indirin ve `apt` ile kurun:

```bash
sudo apt install ./UpdateFlow_0.6.0_amd64.deb
```

> **Neden `apt install` ve tek başına `dpkg -i` değil?** `apt`, `.deb`'in beyan
> ettiği bağımlılıkları otomatik kurar: `policykit-1` (pkexec) zorunlu bağımlılık;
> `snapd` *önerilen* bağımlılıktır (mevcutsa kurulur, değilse Snap paneli
> sessizce boş kalır). `dpkg -i` bağımlılıkları çözümlemediği için tek başına
> kullanılırsa "policykit-1 bulunamadı" benzeri hatalar verebilir.

Kurulum sırasında `.deb`, root helper script'ini (`updateflow-helper`) ve polkit
eylem dosyasını doğru izinlerle kurar; uygulama ek bir adım olmadan sistem
paketlerini (apt/snap) güncellemeye hazırdır. Uygulamayı menüden
"UpdateFlow" olarak bulabilirsiniz.

## Geliştirme

```bash
# Bağımlılıklar
npm install

# Geliştirme modu (hot-reload ile masaüstü penceresi açar)
npm run tauri dev        # Windows'ta winget/WU, Linux'ta Uygulamalar/apt/snap panelleri

# Üretim paketi (platforma göre: NSIS / .deb + AppImage)
npm run tauri build
```

Ek olarak Rust toolchain (stable) gerekir: <https://rustup.rs>

**Linux'ta geliştirme** için sistem kütüphaneleri gerekir:

```bash
sudo apt install libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
```

Yalnızca arayüz üzerinde çalışmak için `npm run dev` ile tarayıcıda da açabilirsiniz (Tauri komutları kullanılamayacağı için veri alanları boş kalır; platform "unknown" görünür).

### Testler

```bash
# Frontend (Vitest + Testing Library) ve tip/paket derlemesi
npm test
npm run build

# Backend birim testleri (skip_list, process, winget, apt, snap, polkit, stream, applications, system)
cd src-tauri && cargo test
```

## CI / Sürüm

`.github/workflows/build.yml`:

- PR’larda, ana dala veya v* etiketine gönderimde ve elle başlatıldığında `frontend` işi `npm run build` ve `npm test` çalıştırır.
- Yalnız doküman değişen gönderim ve PR’larda (Markdown dosyaları, `docs/`, `LICENSE`) iş başlamaz.
- **windows-latest** üzerinde Rust testleri koşar ve NSIS kurulum paketi artefakt olarak yüklenir.
- **ubuntu-22.04** üzerinde Rust testleri (Linux ayrıştırıcıları ve stream testleri dahil) koşar ve `.deb` + `.AppImage` paketleri artefakt olarak yüklenir.
- Rust testleri ve paketleme ayrı işlerde paralel yürür. Yayın için her iki platformun ve ön yüzün kontrolleri geçmelidir.

## Mimari

```
src/                      React arayüzü (TypeScript + Tailwind v4)
 ├─ store.tsx             Paylaşılan durum (StoreContext + ayrı LogContext)
 ├─ lib/                  api.ts, scanStatus.ts, manualCommands.ts, changelog.ts, useEscape.ts
 └─ components/           Dashboard, Sidebar, platform view'ları, diyaloglar ve testler

src-tauri/                Rust backend (Tauri 2)
 ├─ src/lib.rs            Platforma göre tek invoke_handler, tek örnek kilidi, Windows tray
 ├─ src/process.rs        Tarama zaman aşımı (SCAN_TIMEOUT), gizli komut, aktif işlem sayacı
 ├─ src/skip_list.rs      Kalıcı atlama listesi deposu (Windows ve Linux + yalıtılmış testler)
 ├─ src/commands.rs       Windows komutları (winget, WUA COM, Ayarlar, GPU)
 ├─ src/powershell.rs     PowerShell yürütücü (UTF-8 zorlamalı)
 ├─ src/winget.rs         winget tablo ayrıştırıcısı ve kimlik doğrulaması
 └─ src/linux/            Linux komutları (cfg(target_os = "linux") ile korumalı)
     ├─ apt.rs            apt list --upgradable ayrıştırıcısı
     ├─ applications.rs   .desktop eşleştirme ve uygulama simgeleri
     ├─ snap.rs           snap refresh --list ayrıştırıcısı
     ├─ system.rs         /etc/os-release + hostnamectl + uptime
     ├─ polkit.rs         pkexec wrapper (paket adı doğrulamalı, yapılandırılmış sonuç)
     └─ stream.rs         parça/satır bazlı -> update-log event akışı
```

**Tasarım notları**

- Uygulama açılışta `@tauri-apps/plugin-os` ile platformu algılar; Sidebar ve Dashboard ilgili panelleri gösterir. Windows ve Linux kodları birbirinden `#[cfg(target_os = ...)]` ile yalıtılmıştır; her platform binary'sine yalnızca kendi kodu girer.
- winget çıktısı yerelleştirildiği için ayrıştırıcı sütun *adlarına* değil tablo *yapısına* dayanır.
- Güncelleme sırasında komut çıktısı (`\r` tabanlı ilerleme dahil) satırlara bölünüp `update-log` Tauri olayı olarak arayüze yayınlanır; günlük durumu `LogContext` içinde ayrı tutulduğundan yeni satırlar diğer panelleri yeniden çizmez.
- **Windows:** Windows Update taraması yönetici hakkı gerektirmez (`Microsoft.Update.Session` COM). Yükleme kullanıcı tarafından Windows Ayarları’nda başlatılır.
- **Windows yönetici izni:** winget kuyruğu başlamadan önce yönetici izni bir kez istenir (Uygulamalar sayfasındaki seçenekle kapatılabilir). Onaylanırsa UpdateFlow aynı kuyrukla yönetici olarak yeniden açılır; winget ve kurulum programları bu yetkiyi devraldığı için paketler tek tek UAC sormaz. Reddedilirse kuyruk eskisi gibi izinsiz çalışır.
- **Linux:** apt ve snap güncellemeleri root gerektirir; `/usr/share/updateflow/updateflow-helper` script'i `pkexec` ile tek şifre diyaloğunda çalışır. Paket adları Rust ve betik tarafında doğrulanır ve `--` ayırıcısından sonra geçirilir.

## Yetkilendirme (Linux)

Linux'ta sistem paketlerini (apt, snap) güncellemek root yetkisi gerektirir. UpdateFlow bunu `pkexec` + polkit ile çözer:

1. **Tarama root gerektirmez** — paket listesi okuma işlemidir.
2. **Güncelleme root gerektirir** — `pkexec` GNOME/KDE'nin yerel şifre penceresini açar.
3. **Tek yetkilendirme isteği** — APT ve Snap birlikte seçildiğinde tek bir `pkexec` çağrısı yapılır. Parola istemi sistemin polkit politikasına bağlıdır.
4. **Bağımsız oturum** — v0.8.0 ile gelen helper ve işçi gerekir. İş sistem hizmetine aktarıldıktan sonra pencere kapansa da devam eder. Oturum günlükleri `/var/log/updateflow/` altında yalnız root erişimiyle saklanır. Uygulama yeniden açıldığında etkin hizmet kontrol edilir.
5. **APT kapsamı** — Gerekli bağımlılıklar kurulabilir. Kaldırma gerektiren işlemler reddedilir. Otomatik temizleme ve onarım yoktur. Güncelleme sonrası listede kalan paketler, güvenlik uyarıları ve salt okunur tanı komutları Sistem Paketleri ekranındadır. [Faz F kararları](docs/phase-f.md).
6. **Atlama tercihleri** — APT ve Snap birlikte güncellenirken atlama kaydı varsa v0.10.0 ile gelen helper ve işçi gerekir. İki kaynak için de yalnız görünür hedefler tek oturuma iletilir. Eski helper bu isteği reddeder. Atlanan bir paket başka bir paketin bağımlılığı olarak veya sistemin kendi otomatik güncellemesiyle değişebilir. [Faz H davranışı ve testleri](docs/phase-h.md).

Headless/sunucu ortamında (polkit yok) pkexec çalışmaz; bu durumda uygulama net bir hata mesajı gösterir.

## Lisans

UpdateFlow [MIT Lisansı](LICENSE) ile yayınlanır.
