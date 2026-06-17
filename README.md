# UpdateFlow ⚡

**Windows ve Linux için modern güncelleme merkezi.** Dağınık güncelleme deneyimini tek bir şık ve modern arayüzde toplar.

- **Windows**: `winget upgrade --all`, Windows Update, NVIDIA sürücüleri
- **Linux (Ubuntu/Debian)**: `apt` paketleri + güvenlik güncellemeleri, Snap paketleri, npm global paketleri

> Tauri 2 + React + TypeScript + Tailwind CSS ile geliştirilmiştir. Kurulum boyutu ~10 MB'dir; Electron yerine işletim sisteminin yerleşik WebView'ünü kullanır (Windows: WebView2, Linux: WebKitGTK). Uygulama açılışta işletim sistemini algılar ve platforma uygun panelleri gösterir.

## Özellikler

### Her iki platformda ortak

- 📊 **Genel Bakış paneli** — bekleyen tüm güncellemeleri tek bakışta görün, **Tümünü Güncelle** ile tek tıkla kurun.
- 📜 **Canlı işlem günlüğü** — komut çıktısı (indirme yüzdesi dahil) gerçek zamanlı olarak arayüze akar.
- 🌙 **Modern koyu tema** — Fluent'ten ilham alan, camsı kartlar ve degrade vurgulu bir arayüz.

### Windows

- 📦 **Uygulama güncellemeleri (winget)** — yüklü paketlerin yeni sürümlerini listeler; arama, tekli/çoklu seçim veya toplu güncelleme. Türkçe ve İngilizce winget çıktısıyla uyumludur.
- 🚦 **Paket bazlı canlı durum** — toplu güncellemede her paket sırayla işlenir; satırında *Sırada → Güncelleniyor (% ilerleme) → Güncellendi/Başarısız* rozeti görünür, biten paketler "Bu oturumda güncellendi" listesinde kalır.
- ⏹ **İptal** — süren güncelleme kademeli durdurulabilir: *Sırayı durdur* (mevcut paket biter, güvenli), *Zorla durdur* (aktif süreç hemen kesilir) veya *Tümünü durdur* (sahipsiz kalanlar dahil sistemdeki bütün winget süreçleri ağaçlarıyla sonlandırılır — günlük ekranındaki **winget'i Durdur** butonuyla her an erişilir). Uygulamadan çıkılırken süren winget süreci de otomatik sonlandırılır, arkada açık kalmaz.
- 🚀 **NVIDIA App otomasyonu** — NVIDIA paketi güncellenince NVIDIA App otomatik açılır (kapatılabilir); Sürücüler sekmesinden tek tıkla da açılır.
- 🪟 **Windows Update** — Microsoft Update kataloğunu COM API üzerinden tarar (KB numarası, boyut, önem derecesi); yüklemeyi USO istemcisiyle tetikler veya sizi doğru Ayarlar sayfasına götürür.
- 🎮 **Sürücüler / GPU** — ekran kartlarını ve sürücü sürümlerini gösterir; NVIDIA WDDM sürümünü bilinen `560.94` biçimine çevirir, NVIDIA App / GeForce Experience'ı winget üzerinden günceller.

### Linux (Ubuntu/Debian)

- 🛡️ **Sistem paketleri (apt)** — `apt list --upgradable` ile güncellenebilir paketleri listeler; güvenlik güncellemelerini (`-security` origin) rozetle ayırt eder. `/usr/lib/update-notifier/apt-check` ile toplam/güvenlik güncellemesi sayısını gösterir.
- 📦 **Snap paketleri** — `snap refresh --list` ile yenilenebilir snap'leri listeler; tekli veya toplu yeniler. snapd kurulu değilse sessizce boş liste gösterir.
- 🌐 **npm global paketleri** — `npm outdated -g` ile güncellenebilir global paketleri listeler (current/wanted/latest). **Kullanıcı yetkisiyle** günceller (root değil — npm root ile çalıştırılmamalı).
- 🔐 **pkexec + polkit yetkilendirmesi** — apt ve snap güncellemeleri root gerektirir; GNOME/KDE'nin yerel şifre penceresi açılır (Yazılım Güncelleyici'deki gibi). `auth_admin_keep` sayesinde 5 dakika boyunca tekrar şifre sorulmaz.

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
│            │  │ 12 (2)  │ │ 5       │ │ 3       │     │  (Linux)
│            │  │ apt     │ │ snap    │ │ npm     │     │
│            │  └─────────┘ └─────────┘ └─────────┘     │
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
- `npm` (opsiyonel — npm global paketleri için)
- WebKitGTK (Tauri çalışma zamanı bağımlılığı; `.deb` kurulumuyla gelir)

> **Not:** Uygulama, çalıştığı sistemin yeteneklerini algılar. snapd/npm yoksa ilgili paneller boş kalır, uygulama hata vermez.

## Kurulum

En son sürümü [GitHub Releases](https://github.com/gokaydervisoglu/Update-flow/releases) sayfasından indirin.

### Windows

NSIS kurulum paketini (`UpdateFlow_*_x64-setup.exe`) çalıştırın. WebView2 runtime eksikse kurulum otomatik olarak indirir.

### Linux (Ubuntu/Debian)

`.deb` paketini indirin ve `apt` ile kurun:

```bash
sudo apt install ./UpdateFlow_0.3.0_amd64.deb
```

> **Neden `apt install` ve tek başına `dpkg -i` değil?** `apt`, `.deb`'in beyan
> ettiği bağımlılıkları otomatik kurar: `policykit-1` (pkexec) zorunlu bağımlılık;
> `snapd` ve `npm` *önerilen* bağımlılıklar (mevcutsa kurulur, değilse ilgili
> paneller sessizce boş kalır). `dpkg -i` bağımlılıkları çözümlemediği için tek
> başına kullanılırsa "policykit-1 bulunamadı" benzeri hatalar verebilir.

Kurulum sırasında `.deb`, root helper script'ini (`updateflow-helper`) ve polkit
eylem dosyasını doğru izinlerle kurar; uygulama ek bir adım olmadan sistem
paketlerini (apt/snap) güncellemeye hazırdır. Uygulamayı menüden
"UpdateFlow" olarak bulabilirsiniz.

## Geliştirme

```bash
# Bağımlılıklar
npm install

# Geliştirme modu (hot-reload ile masaüstü penceresi açar)
npm run tauri dev        # Windows'ta winget/WU, Linux'ta apt/snap/npm panelleri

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

Ayrıştırıcı birim testleri (winget + apt + snap + npm parser'ları):

```bash
cd src-tauri && cargo test
```

## CI / Sürüm

`.github/workflows/build.yml`:

- Her push/PR'da frontend typecheck + build çalışır.
- **windows-latest** üzerinde Rust testleri koşar ve NSIS kurulum paketi artefakt olarak yüklenir.
- **ubuntu-22.04** üzerinde Rust testleri (Linux parser'ları dahil) koşar ve `.deb` + `.AppImage` paketleri artefakt olarak yüklenir.

## Mimari

```
src/                      React arayüzü (TypeScript + Tailwind v4)
 ├─ store.tsx             Paylaşılan durum: platform, tarama sonuçları, günlük
 ├─ lib/api.ts            Tauri invoke köprüsü + platform tespiti
 └─ components/           Dashboard, Sidebar, platform view'ları (WingetView,
                          AptView, SnapView, NpmView, …)

src-tauri/                Rust backend (Tauri 2)
 ├─ src/commands.rs       Windows komutları (winget, WUA COM, UsoClient, GPU)
 ├─ src/powershell.rs     Gizli pencereli PowerShell yürütücü (UTF-8 zorlamalı)
 ├─ src/winget.rs         winget tablo ayrıştırıcısı (yerelleştirmeden bağımsız)
 └─ src/linux/            Linux komutları (cfg(target_os = "linux") ile korumalı)
     ├─ apt.rs            apt list --upgradable + apt-check ayrıştırıcısı
     ├─ snap.rs           snap refresh --list ayrıştırıcısı
     ├─ npm.rs            npm outdated -g --json ayrıştırıcısı
     ├─ system.rs         /etc/os-release + hostnamectl + uptime
     ├─ polkit.rs         pkexec wrapper (paket adı doğrulamalı)
     └─ stream.rs         stdout -> update-log event akışı (jenerik)
```

**Tasarım notları**

- Uygulama açılışta `@tauri-apps/plugin-os` ile platformu algılar; Sidebar ve Dashboard ilgili panelleri gösterir. Windows ve Linux kodları birbirinden `#[cfg(target_os = ...)]` ile yalıtılmıştır; her platform binary'sine yalnızca kendi kodu girer.
- winget çıktısı yerelleştirildiği için ayrıştırıcı sütun *adlarına* değil tablo *yapısına* dayanır.
- Güncelleme sırasında komut çıktısı (`\r` tabanlı ilerleme dahil) satırlara bölünüp `update-log` Tauri olayı olarak arayüze yayınlanır; arayüz ardışık ilerleme satırlarını tek satırda günceller. Bu olay her iki platformda da ortaktır.
- **Windows:** Windows Update taraması yönetici hakkı gerektirmez (`Microsoft.Update.Session` COM). Yükleme `UsoClient` ile tetiklenir.
- **Linux:** apt ve snap güncellemeleri root gerektirir; `/usr/share/updateflow/updateflow-helper` script'i `pkexec` ile tek şifre diyaloğunda çalışır. npm güncellemeleri kullanıcı yetkisiyle çalışır (root ile npm bozucudur). Paket adları regex ile doğrulanır — komut enjeksiyonu önlenir.

## Yetkilendirme (Linux)

Linux'ta sistem paketlerini (apt, snap) güncellemek root yetkisi gerektirir. UpdateFlow bunu `pkexec` + polkit ile çözer:

1. **Tarama root gerektirmez** — paket listesi okuma işlemidir.
2. **Güncelleme root gerektirir** — `pkexec` GNOME/KDE'nin yerel şifre penceresini açar.
3. **Tek şifre diyaloğu** — `.deb` ile kurulan `updateflow-helper` script'i tek `pkexec` çağrısında tüm güncellemeleri yapar; polkit `auth_admin_keep` kuralı 5 dakika tekrar sormayı engeller.

Headless/sunucu ortamında (polkit yok) pkexec çalışmaz; bu durumda uygulama net bir hata mesajı gösterir.
