# UpdateFlow ⚡

**Windows ve Linux için modern güncelleme merkezi.** Dağınık güncelleme deneyimini tek bir şık ve modern arayüzde toplar.

- **Windows**: `winget`, Windows Update, NVIDIA sürücüleri
- **Linux (Ubuntu/Debian)**: Masaüstü Uygulamaları, `apt` sistem paketleri + güvenlik güncellemeleri, Snap paketleri

> Tauri 2 + React + TypeScript + Tailwind CSS ile geliştirilmiştir. Electron yerine işletim sisteminin yerleşik WebView'ünü kullanır (Windows: WebView2, Linux: WebKitGTK). Uygulama açılışta işletim sistemini algılar ve platforma uygun panelleri gösterir.

## Özellikler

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
- ⏹ **İptal ve Atla** — süren güncelleme kademeli durdurulabilir (*Sırayı durdur*, *Zorla durdur*, *Tümünü durdur*) veya aktif paket **Atla** ile geçilir.
- 🔔 **Sistem tepsisi (tray)** — Windows'ta pencere X ile tepsiye gizlenir, güncelleme bitince bildirim gönderilir.
- 🚀 **NVIDIA App otomasyonu** — NVIDIA paketi güncellenince NVIDIA App otomatik açılır (kapatılabilir); Sürücüler sekmesinden tek tıkla da açılır.
- 🪟 **Windows Update** — Microsoft Update kataloğunu COM API üzerinden açılışta tarar (KB numarası, boyut, önem derecesi); yüklemeyi USO istemcisiyle tetikler veya Ayarlar sayfasını açar.
- 🎮 **Sürücüler / GPU** — ekran kartlarını ve sürücü sürümlerini gösterir; NVIDIA WDDM sürümünü bilinen `560.94` biçimine çevirir, NVIDIA App / GeForce Experience'ı winget üzerinden günceller.

### Linux (Ubuntu/Debian)

- 🖥️ **Uygulamalar** — Chrome, VS Code gibi `.desktop` girdili masaüstü uygulamalarının apt güncellemelerini simgeleriyle birlikte tek listede sunar.
- 🛡️ **Sistem paketleri (apt)** — `apt list --upgradable` ile güncellenebilir paketleri listeler; güvenlik güncellemelerini (`-security` origin) rozetle ayırt eder ve `/usr/lib/update-notifier/apt-check` bilgisini gösterir.
- 📦 **Snap paketleri** — `snap refresh --list` ile yenilenebilir snap'leri listeler; tekli veya toplu yeniler. `snapd` kurulu değilse sessizce boş liste gösterir.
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
│ v0.6.0     │  │ Uygulama│ │ apt     │ │ snap    │     │
└────────────┴─────────────────────────────────────────┘
```

## Gereksinimler

### Windows

- Windows 10 1809+ veya Windows 11
- [App Installer / winget](https://aka.ms/getwinget) (Windows 11'de yerleşik)
- [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) (Windows 11'de yerleşik; NSIS kurulumu gerekirse otomatik indirir)

### Linux (Ubuntu/Debian)

- Ubuntu 22.04+ / Debian 12+ (veya türevleri: Linux Mint, Pop!_OS)
- `policykit-1` (pkexec — GNOME/KDE masaüstlerinde varsayılan)
- `apt` (her zaman yüklü)
- `snapd` (opsiyonel — snap paketleri için; Ubuntu masaüstünde varsayılan)
- WebKitGTK (Tauri çalışma zamanı bağımlılığı; `.deb` kurulumuyla gelir)

> **Not:** Uygulama, çalıştığı sistemin yeteneklerini algılar. `snapd` yoksa Snap paneli sessizce boş kalır, hata vermez.

## Kurulum

En son sürümü [GitHub Releases](https://github.com/gokaydervisoglu/Update-flow/releases) sayfasından indirin.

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

- Her push/PR'da `frontend` işi `npm run build` ve `npm test` çalıştırır.
- **windows-latest** üzerinde Rust testleri koşar ve NSIS kurulum paketi artefakt olarak yüklenir.
- **ubuntu-22.04** üzerinde Rust testleri (Linux ayrıştırıcıları ve stream testleri dahil) koşar ve `.deb` + `.AppImage` paketleri artefakt olarak yüklenir.

## Mimari

```
src/                      React arayüzü (TypeScript + Tailwind v4)
 ├─ store.tsx             Paylaşılan durum (StoreContext + ayrı LogContext)
 ├─ lib/                  api.ts, scanStatus.ts, manualCommands.ts, changelog.ts, useEscape.ts
 └─ components/           Dashboard, Sidebar, platform view'ları, diyaloglar ve testler

src-tauri/                Rust backend (Tauri 2)
 ├─ src/lib.rs            Platforma göre tek invoke_handler, tek örnek kilidi, Windows tray
 ├─ src/process.rs        Tarama zaman aşımı (SCAN_TIMEOUT), gizli komut, aktif işlem sayacı
 ├─ src/skip_list.rs      Kalıcı atlama listesi deposu (Windows arayüzü + yalıtılmış testler)
 ├─ src/commands.rs       Windows komutları (winget, WUA COM, UsoClient, GPU)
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
- **Windows:** Windows Update taraması yönetici hakkı gerektirmez (`Microsoft.Update.Session` COM). Yükleme `UsoClient` ile tetiklenir.
- **Linux:** apt ve snap güncellemeleri root gerektirir; `/usr/share/updateflow/updateflow-helper` script'i `pkexec` ile tek şifre diyaloğunda çalışır. Paket adları Rust ve betik tarafında doğrulanır ve `--` ayırıcısından sonra geçirilir.

## Yetkilendirme (Linux)

Linux'ta sistem paketlerini (apt, snap) güncellemek root yetkisi gerektirir. UpdateFlow bunu `pkexec` + polkit ile çözer:

1. **Tarama root gerektirmez** — paket listesi okuma işlemidir.
2. **Güncelleme root gerektirir** — `pkexec` GNOME/KDE'nin yerel şifre penceresini açar.
3. **Tek şifre diyaloğu** — `.deb` ile kurulan `updateflow-helper` script'i tek `pkexec` çağrısında güncellemeleri yapar; polkit `auth_admin_keep` kuralı 5 dakika tekrar sormayı engeller.

Headless/sunucu ortamında (polkit yok) pkexec çalışmaz; bu durumda uygulama net bir hata mesajı gösterir.
