# Elle Güncelleme Komutları — Tasarım

**Tarih:** 2026-11-23
**Durum:** Onaylandı (23.11.2026)
**Sahip:** Gökay DERVİŞOĞLU
**Kapsam:** Her güncelleme bölümünde, aynı işi terminalde elle yapmak için kullanılacak
komutu göstermek ve panoya kopyalamak
**Girdiği yer:** Faz D, arayüz planı (Plan 2) — ek görev
**Üst plan:** `docs/superpowers/specs/2026-11-23-master-plan-phase-d-g-design.md`

## 1. Amaç

Kullanıcı bir güncellemeyi uygulama dışında, kendi terminalinde yapmak isterse komutu aramasın:
uygulama her bölüm ve her paket için hazır komutu göstersin, tek tıkla kopyalatsın.

## 2. Kararlar (kullanıcı, 23.11.2026)

| Konu | Karar |
|---|---|
| Bölüm düğmesi | Her görünümün başlığında "Komut" düğmesi; komut seçilebilir kutuda, yanında "Kopyala" |
| Satır düğmesi | Her paket satırında terminal simgesi; o paketin komutunu kopyalar |
| Komut biçimi | Tanıdık, onay soran biçim. Uygulamanın kendi `-y`'li komutları gösterilmez |
| Linux'ta gizleme | Bu belgenin kapsamı dışında; Faz G'de kalır (kullanıcı kararı) |

## 3. Komutlar

| Bölüm | Seçim yokken (tümü) | Seçili paketler ya da tek paket |
|---|---|---|
| Linux: Sistem Paketleri, Uygulamalar | `sudo apt update && sudo apt upgrade` | `sudo apt update && sudo apt install --only-upgrade <paket>` |
| Snap | `sudo snap refresh` | `sudo snap refresh <paket>` |
| Windows: Uygulamalar | `winget upgrade --all` | `winget upgrade --id <Id> --exact` |
| Windows Update | `UsoClient StartInteractiveScan` | yok (satır düğmesi yok) |

Birden çok paket seçilirse adlar aralarında bir boşlukla, seçildikleri sırayla yan yana yazılır.

Not: uygulamanın kendi çalıştırdığı komutlar farklıdır (`apt-get … -y --no-install-recommends`,
ardından `autoremove`). Gösterilen komutlar bilinçli olarak tanıdık biçimdedir.

## 4. Tasarım

### 4.1 Komut üretimi — `src/lib/manualCommands.ts` (saf işlev, platformdan bağımsız)

```ts
export type ManualSource = "apt" | "snap" | "winget" | "windows-update";
export function manualCommand(source: ManualSource, selection: readonly string[]): string;
```

- Boş seçim "tümü" komutunu verir; seçim varsa komut yalnız seçilenleri kapsar.
- `windows-update` için seçim yok sayılır; komut hep aynıdır.

### 4.2 Güven

- Komutlara yalnız paket adları girer. Bir ad `^[A-Za-z0-9][A-Za-z0-9._+-]*$` kalıbına
  uyuyorsa olduğu gibi yazılır.
- Uymayan ad tırnak içine alınır: Linux kaynaklarında (`apt`, `snap`) bash'e göre tek tırnak
  (içindeki tek tırnak `'\''`), `winget`'te PowerShell'e göre çift tırnak (içindeki çift
  tırnak `` `" ``).
- Uygulama bu komutları hiçbir zaman çalıştırmaz; yalnız gösterir ve panoya yazar.

### 4.3 Arayüz

- `ManualCommandButton` (`src/components/ManualCommandButton.tsx`): özellikleri `source`,
  `selection` ve isteğe bağlı `label`.
  - Kapalıyken yalnız düğme görünür.
  - Açıkken düğmenin altında bir kutu: komut (`select-text`, eş genişlikli yazı tipi),
    "Kopyala" düğmesi, bir açıklama satırı ve kapsam ("Tüm paketler" ya da "Seçili N paket").
  - "Kopyala" panoya yazar (İşlem Günlüğü'ndeki "Tümünü Kopyala" ile aynı pano eklentisi) ve
    iki saniye "Kopyalandı" gösterir.
  - Esc ve kutunun dışına tıklama kapatır (Plan 2'deki `useEscape` ve dışarı tıklama kalıbı).
- `CopyCommandIcon` (aynı dosyada): satır sonundaki simge düğmesi. Belirgin adı
  "Terminal komutunu kopyala"dır. Tıklanınca `manualCommand(source, [ad])` panoya yazılır ve
  iki saniye "Kopyalandı" görünür.
- Bağlandığı yerler:
  - Sistem Paketleri: bölüm düğmesi + satır simgesi (ad: paket adı).
  - Uygulamalar (Linux): bölüm düğmesi + satır simgesi (ad: `packageName`).
  - Snap: bölüm düğmesi + satır simgesi (ad: snap adı).
  - Uygulamalar (Windows): bölüm düğmesi + satır simgesi (ad: paket `Id`'si).
  - Windows Update: yalnız bölüm düğmesi.
  - npm Global: D9 ile kaldırılıyor; eklenmez.
- Açıklama satırları:
  - `apt`, `snap`: "Bu komutu bir terminalde çalıştırın; şifreniz istenir."
  - `winget`: "PowerShell veya Komut İstemi'nde çalıştırın."
  - `windows-update`: "Windows Update taramasını başlatır; sonuçlar Ayarlar > Windows Update'te görünür."

## 5. Doğrulama

- Vitest — `manualCommands`: her kaynak için "tümü" ve "seçim" komutu; seçim sırası korunur;
  güvenli olmayan ad doğru tırnaklanır; `windows-update` seçimi yok sayar.
- Vitest — `ManualCommandButton`: kapalıyken kutu yok; tıklanınca açılır ve doğru komut
  yazar; "Kopyala" panoya doğru metni yazar ve "Kopyalandı" gösterir; seçim değişince komut
  değişir; Esc ve dışarı tıklama kapatır.
- Vitest — görünümler: Sistem Paketleri ve Windows Uygulamalar tablosunda satır simgesi var;
  tıklanınca o paketin komutu kopyalanır.
- Elle: Linux'ta Sistem Paketleri ve Snap komutları bir terminalde olduğu gibi çalışır.

## 6. Riskler

| Risk | Azaltma |
|---|---|
| Paket adı komut enjeksiyonuna yol açar | Sıkı karakter denetimi ve tırnaklama (4.2) |
| Gösterilen komut uygulamanın yaptığıyla birebir aynı değil | Kullanıcı kararı: tanıdık biçim |
| Windows Update için güvenilir komut satırı yok | Yalnız uygulamanın kullandığı `UsoClient` gösterilir; açıklamada sonuçların Ayarlar'da görüneceği söylenir |
