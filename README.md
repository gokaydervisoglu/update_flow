# UpdateFlow ⚡

**Windows için modern güncelleme merkezi.** Dağınık güncelleme deneyimini — `winget upgrade --all`, Windows Update, NVIDIA sürücüleri — tek bir şık ve modern arayüzde toplar.

> Tauri 2 + React + TypeScript + Tailwind CSS ile geliştirilmiştir. Kurulum boyutu ~10 MB'dir; Electron yerine Windows'un yerleşik WebView2'sini kullanır.

## Özellikler

- 📊 **Genel Bakış paneli** — bekleyen tüm güncellemeleri (uygulama + Windows + sürücü) tek bakışta görün, **Tümünü Güncelle** ile tek tıkla kurun.
- 📦 **Uygulama güncellemeleri (winget)** — yüklü paketlerin yeni sürümlerini listeler; arama, tekli/çoklu seçim veya toplu güncelleme. Türkçe ve İngilizce winget çıktısıyla uyumludur.
- 🚦 **Paket bazlı canlı durum** — toplu güncellemede her paket sırayla işlenir; satırında *Sırada → Güncelleniyor (% ilerleme) → Güncellendi/Başarısız* rozeti görünür, biten paketler "Bu oturumda güncellendi" listesinde kalır.
- ⏹ **İptal** — süren güncelleme kademeli durdurulabilir: *Sırayı durdur* (mevcut paket biter, güvenli), *Zorla durdur* (aktif süreç hemen kesilir) veya *Tümünü durdur* (sahipsiz kalanlar dahil sistemdeki bütün winget süreçleri ağaçlarıyla sonlandırılır — günlük ekranındaki **winget'i Durdur** butonuyla her an erişilir). Uygulamadan çıkılırken süren winget süreci de otomatik sonlandırılır, arkada açık kalmaz.
- 🚀 **NVIDIA App otomasyonu** — NVIDIA paketi güncellenince NVIDIA App otomatik açılır (kapatılabilir); Sürücüler sekmesinden tek tıkla da açılır.
- 🪟 **Windows Update** — Microsoft Update kataloğunu COM API üzerinden tarar (KB numarası, boyut, önem derecesi); yüklemeyi USO istemcisiyle tetikler veya sizi doğru Ayarlar sayfasına götürür.
- 🎮 **Sürücüler / GPU** — ekran kartlarını ve sürücü sürümlerini gösterir; NVIDIA WDDM sürümünü bilinen `560.94` biçimine çevirir, NVIDIA App / GeForce Experience'ı winget üzerinden günceller.
- 📜 **Canlı işlem günlüğü** — winget çıktısı (indirme yüzdesi dahil) gerçek zamanlı olarak arayüze akar.
- 🌙 **Modern koyu tema** — Fluent'ten ilham alan, camsı kartlar ve degrade vurgulu bir arayüz.

## Ekran Yapısı

```
┌────────────┬─────────────────────────────────────────┐
│  UpdateFlow│  Merhaba 👋             [Tümünü Güncelle] │
│            │  ┌─────────┐ ┌─────────┐ ┌─────────┐     │
│ Genel Bakış│  │ 12      │ │ 3       │ │ 560.94  │     │
│ Uygulamalar│  │ uygulama│ │ Windows │ │ GPU     │     │
│ Win Update │  └─────────┘ └─────────┘ └─────────┘     │
│ Sürücüler  │  Bekleyen güncellemeler…                 │
│ Günlük     │                                          │
└────────────┴─────────────────────────────────────────┘
```

## Gereksinimler

- Windows 10 1809+ veya Windows 11
- [App Installer / winget](https://aka.ms/getwinget) (Windows 11'de yerleşik)
- [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) (Windows 11'de yerleşik; NSIS kurulumu gerekirse otomatik indirir)

## Geliştirme

```bash
# Bağımlılıklar
npm install

# Geliştirme modu (hot-reload ile masaüstü penceresi açar — Windows'ta çalıştırın)
npm run tauri dev

# Üretim paketi (NSIS kurulum sihirbazı üretir)
npm run tauri build
```

Ek olarak Rust toolchain (stable) gerekir: <https://rustup.rs>

Yalnızca arayüz üzerinde çalışmak için `npm run dev` ile tarayıcıda da açabilirsiniz (Tauri komutları kullanılamayacağı için veri alanları boş kalır).

### Testler

winget tablo ayrıştırıcısının birim testleri:

```bash
cd src-tauri && cargo test
```

## CI / Sürüm

`.github/workflows/build.yml`:

- Her push/PR'da frontend typecheck + build çalışır.
- `v*` etiketi atıldığında veya elle tetiklendiğinde **windows-latest** üzerinde Rust testleri koşar ve NSIS kurulum paketi artefakt olarak yüklenir.

## Mimari

```
src/                      React arayüzü (TypeScript + Tailwind v4)
 ├─ store.tsx             Paylaşılan durum: tarama sonuçları, canlı günlük
 ├─ lib/api.ts            Tauri invoke köprüsü + NVIDIA sürüm çevirici
 └─ components/           Dashboard, WingetView, WindowsUpdateView, …

src-tauri/                Rust backend (Tauri 2)
 ├─ src/winget.rs         winget tablo ayrıştırıcısı (yerelleştirmeden bağımsız)
 ├─ src/powershell.rs     Gizli pencereli PowerShell yürütücü (UTF-8 zorlamalı)
 └─ src/commands.rs       Tauri komutları: tarama, güncelleme (canlı log
                          olaylarıyla), Windows Update COM taraması, GPU/sistem
                          bilgisi
```

**Tasarım notları**

- winget çıktısı yerelleştirildiği için ayrıştırıcı sütun *adlarına* değil tablo *yapısına* (başlık + `---` ayracı + sütun hizaları) dayanır.
- Güncelleme sırasında winget'in `\r` tabanlı ilerleme çıktısı satırlara bölünüp `update-log` Tauri olayı olarak arayüze yayınlanır; arayüz ardışık ilerleme satırlarını tek satırda günceller.
- Windows Update taraması yönetici hakkı gerektirmez (`Microsoft.Update.Session` COM). Yükleme `UsoClient` ile tetiklenir; ayrıntılı ilerleme için Ayarlar sayfası bağlantısı sunulur.
