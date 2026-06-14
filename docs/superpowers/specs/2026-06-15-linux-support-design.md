# UpdateFlow — Linux/Ubuntu Desteği Tasarımı

**Tarih:** 2026-06-15
**Durum:** Onaylandı
**Branch:** `feat/linux-support`

## 1. Amaç

UpdateFlow, şu an yalnızca Windows'ta çalışan (winget, Windows Update, NVIDIA sürücüleri) bir güncelleme merkezi. Bu tasarım, uygulamayı **Linux/Ubuntu** platformunda da kullanılabilir hale getiriyor: apt/deb paketleri (+ güvenlik güncellemeleri), Snap paketleri ve npm global paketleri.

İşletim sistemi runtime'da tespit edilir; arayüz platforma göre ilgili panelleri gösterir.

## 2. Kararlar

| Konu | Karar | Gerekçe |
|---|---|---|
| Distro kapsamı | **Sadece Ubuntu/Debian** (apt tabanlı) | En temiz soyutlama; ilk sürüm için ideal |
| Yetki modeli | **pkexec + polkit** (sistem paketleri), npm kullanıcı yetkisinde | Native GNOME/KDE şifre diyaloğu; Software Updater ile tutarlı UX |
| Güncelleme kaynakları | **apt/deb + güvenlik, Snap, npm global** | Kullanıcı tercihi (Flatpak hariç) |
| UI/i18n | **Türkçe kalır, platforma göre panel değişir** | En az değişiklik; i18n ayrı iterasyon |
| Mimari | **`cfg!(target_os)` ile komut içi dallanma** | 2 platform için trait soyutlaması YAGNI; deyimsel Rust |
| Komut adlandırma | **Platform-prefix'li ayrı komutlar** | Windows koduna sıfır dokunuş |

## 3. Mimari Yaklaşım

**Seçilen: `cfg!(target_os)` ile komut içi dallanma.**

Diğer değerlendirilen yaklaşımlar:
- **Trait tabanlı soyutlama (`trait PackageManager`)** — en temiz ama 2 platform için YAGNI; büyük refactor.
- **Çalışma zamanı OS tespiti (Box<dyn Trait>)** — Tauri binary'leri platforma göre derlenir; runtime dispatch'in avantajı yok.

Seçilen yaklaşımda her Tauri command'inin gövdesinde `#[cfg(windows)]` / `#[cfg(target_os = "linux")]` ile platform kodu seçilir. Derleme zamanında yalnızca hedef platformun kodu binary'ye girer.

## 4. Rust Backend (Linux)

### Modül yapısı

```
src-tauri/src/
├── main.rs                    (değişmez)
├── lib.rs                     (cfg ile Linux komut kayıtları eklenir)
├── commands.rs                (Windows komutları — dokunulmaz)
├── powershell.rs              (Windows — dokunulmaz)
├── winget.rs                  (Windows — dokunulmaz)
└── linux/                     (YENİ)
    ├── mod.rs                 (Tauri command wrapper'ları + kayıtlar)
    ├── polkit.rs              (pkexec wrapper + yetki yardımcıları)
    ├── stream.rs              (stdout -> update-log event, jenerik)
    ├── apt.rs                 (apt tespit + güncelleme)
    ├── snap.rs                (snap tespit + güncelleme)
    ├── npm.rs                 (npm global tespit + güncelleme)
    └── system.rs              (Linux SystemInfo)
```

### Linux Tauri komutları

| Komut | Yetki | Ne yapar |
|---|---|---|
| `linux_apt_list_upgrades` | kullanıcı | `apt list --upgradable` parse |
| `linux_apt_security_count` | kullanıcı | `/usr/lib/update-notifier/apt-check` → toplam/security |
| `linux_apt_upgrade` | **pkexec** (root) | `updateflow-helper apt-upgrade <pkgs>` |
| `linux_snap_list` | kullanıcı | `snap refresh --list` parse |
| `linux_snap_refresh` | **pkexec** (root) | `updateflow-helper snap-refresh <pkgs>` |
| `linux_npm_list_outdated` | kullanıcı | `npm outdated -g --depth=0 --json` parse |
| `linux_npm_upgrade` | kullanıcı (root DEĞİL) | `npm update -g <pkgs>` |
| `linux_system_info` | kullanıcı | `/etc/os-release`, `hostnamectl`, `uptime` |

### DTO struct'ları

```rust
pub struct AptPackage {
    pub name: String,
    pub current: String,
    pub available: String,
    pub origin: String,
    pub security: bool,  // origin "-security" içerirse true
}
pub struct SnapPackage { pub name: String, pub publisher: String, pub current: String, pub available: String }
pub struct NpmPackage { pub name: String, pub current: String, pub wanted: String, pub latest: String }
pub struct SecurityCount { pub total: i32, pub security: i32 }
```

## 5. Yetki Yükseltme: pkexec + polkit

**Sorun:** `pkexec` her çağrıda şifre ister; "tümünü güncelle" birden fazla çağrı kötü UX.

**Çözüm:** Küçük bir **root helper script** (`updateflow-helper`) yazılır, `.deb` ile `/usr/share/updateflow/` altına kurulur. Bu script tek pkexec çağrısıyla tüm güncellemeleri yapar = tek şifre diyaloğu.

```
pkexec /usr/share/updateflow/updateflow-helper apt-upgrade <pkgs...>
pkexec /usr/share/updateflow/updateflow-helper snap-refresh <pkgs...>
```

**Polkit action** (`/usr/share/polkit-1/actions/com.gokaydervisoglu.updateflow.policy`): helper script için tanımlı, `auth_admin_keep` (5dk hafıza) ile arka arkaya işlemlerde tekrar şifre istemez.

### Güvenlik

- **npm asla root ile çalışmaz** — `npm update -g` kullanıcının kendi prefix'inde çalışır.
- **Komut enjeksiyonu yok** — paket adları regex ile doğrulanır (`^[a-zA-Z0-9._+-]+$`), `shell=false` ile argüman olarak geçirilir.
- **apt scan root istemez** — sadece `apt upgrade` root ister.

## 6. Frontend (React)

### OS detection

`@tauri-apps/plugin-os` eklenir. `store.tsx`'te mount'ta `platform()` çağrılır → `platform: "windows" | "linux"`. Tüm component'ler `useStore().platform` ile erişir.

### api.ts (Linux komutları eklenir)

```typescript
linuxAptListUpgrades, linuxAptSecurityCount, linuxAptUpgrade,
linuxSnapList, linuxSnapRefresh,
linuxNpmListOutdated, linuxNpmUpgrade, linuxSystemInfo
```

### Yeni tipler

```typescript
interface AptPackage { name; current; available; origin; security: boolean }
interface SnapPackage { name; publisher; current; available }
interface NpmPackage { name; current; wanted; latest }
interface SecurityCount { total: number; security: number }
type Platform = "windows" | "linux" | "macos";
type ViewId = "dashboard" | "log" | "winget" | "windows-update" | "drivers"
            | "apt" | "snap" | "npm";
```

### Yeni component'ler

```
src/components/
├── AptView.tsx   (tablo + security rozetleri + "Tümünü Güncelle" pkexec)
├── SnapView.tsx  (snap tablosu + refresh)
├── NpmView.tsx   (outdated tablosu, current/wanted/latest)
```

### Sidebar & Dashboard platform dallanması

- **Sidebar:** Windows → winget/WU/drivers; Linux → apt/snap/npm
- **Dashboard:** Windows → winget/WU/GPU stat kartları; Linux → apt(toplam+security)/snap/npm stat kartları
- **"Tümünü Güncelle":** Linux'ta kullanıcı paketleri (npm) hemen + root paketleri (apt+snap) pkexec ile tek diyalog
- **LogView değişmez** — `update-log` event her platformda ortak

## 7. Paketleme

### tauri.conf.json

- `bundle.targets`: `"all"` (platforma göre NSIS / deb+appimage)
- `bundle.linux.deb.depends`: `["policykit-1", "apt", "snapd | snapd-adi"]`
- Linux ikonları: `512x512.png` eklenir

### .deb içeriği (resources)

```
/usr/share/updateflow/updateflow-helper                              (root helper)
/usr/share/polkit-1/actions/com.gokaydervisoglu.updateflow.policy    (polkit action)
/usr/share/applications/updateflow.desktop                           (.desktop entry)
```

### Capabilities

`os:default` permission eklenir (OS detection için).

## 8. CI

`.github/workflows/build.yml`'e `linux` job:
- `ubuntu-22.04` runner
- rust-cache + npm ci + `cargo test` + `npm run tauri build`
- Artifact: `bundle/deb/*.deb`, `bundle/appimage/*.AppImage`

CI'da snap/flatpak sandbox yok → gerçek güncelleme komutları çalışmaz; sadece derleme + parser birim testleri doğrulanır. Elle test Ubuntu'da yapılır.

## 9. Test Stratejisi

- **Rust birim testleri:** `apt.rs`, `snap.rs`, `npm.rs` parser'ları örnek çıktılarla (`cargo test` CI'da)
- **Elle test (Ubuntu 22.04/24.04):** tarama + güncelleme + polkit diyalog + log akışı
- **Frontend:** `tsc` typecheck

## 10. Bilinen Riskler ve Azaltıcı Önlemler

| Risk | Etki | Azaltma |
|---|---|---|
| `apt list --upgradable` yavaş (10-30sn) | UX | Loading state; "yeniden tara" manuel |
| snapd kurulu değil | Komut bulunamadı | `linux_snap_list` snap yoksa `[]` + uyarı |
| npm global prefix root'a ait | npm update -g izin hatası | Uyarı göster, nvm/volta tavsiye et |
| pkexec headless'te çalışmaz | GUI diyalog açılmaz | Net hata mesajı + "terminalde çalıştır" fallback |
| AppImage polkit erişimi zor | Yetkilendirme | **.deb ana dağıtım formatı**; AppImage best-effort |

## 11. Scope Dışı (YAGNI)

- Flatpak desteği
- Fedora/dnf, Arch/pacman desteği
- Linux GPU/sürücü güncellemeleri (kernel, NVIDIA .run, PPA)
- i18n altyapısı (TR + EN)
- macOS desteği
- Snap/Flatpak formatında paketleme (uygulamayı snap/flatpak olarak dağıtmak)

## 12. Teknoloji Referansları

- Tauri 2 Linux bundle: https://v2.tauri.app/distribute/debian/, https://v2.tauri.app/distribute/appimage/
- apt detection: `apt list --upgradable`, `/usr/lib/update-notifier/apt-check --human-readable`
- snap: `snap refresh --list`
- npm: `npm outdated -g --depth=0 --json`
- Yetki: pkexec + polkit (CVE-2021-4034 patchli sistemlerde güvenli)
