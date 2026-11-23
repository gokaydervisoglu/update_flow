# Uygulama Sürümü ve Sürüm Notları — Tasarım

**Tarih:** 2026-11-23
**Durum:** Onaylandı (23.11.2026)
**Sahip:** Gökay DERVİŞOĞLU
**Kapsam:** Kurulu uygulama sürümünün uygulama içinde gösterilmesi ve geçmiş sürümlerdeki
yeniliklerin kısaca listelenmesi
**Girdiği yer:** Faz D, arayüz planı (Plan 2) — ek görev. 0.6.0 maddesi, sürüm numarasının
0.6.0 yapıldığı Plan 3'te tamamlanır.
**Üst plan:** `docs/superpowers/specs/2026-11-23-master-plan-phase-d-g-design.md`

## 1. Amaç

Kullanıcı hangi sürümü kullandığını uygulamadan görsün ve yeni bir sürüme geçtiğinde "ne
değişti" sorusunun yanıtını uygulama içinde, kısa yoldan bulabilsin.

## 2. Kararlar (kullanıcı, 23.11.2026)

| Konu | Karar |
|---|---|
| Sürümün yeri | Kenar çubuğu, sistem bilgisi kartının altında |
| Yeniliklerin kapsamı | Geçmişe dönük: v0.1.0'dan itibaren her sürüm, birkaç maddle |
| Komut satırı komutları | Bu belgenin kapsamı dışında; bkz. `2026-11-23-manual-update-commands-design.md` |

## 3. Tasarım

### 3.1 Sürüm numarası

- Kaynak Tauri'nin `getVersion()` işlevidir (`@tauri-apps/api/app`); değer `tauri.conf.json`
  içindeki `version` alanından gelir, yani kurulu paketin sürümüdür. Ayrı bir sabit tutulmaz.
- Store'da `appVersion: string | null`; uygulama açılışında bir kez okunur.
- İzin: mevcut `core:default` kümesi `core:app:default`'u içerir; yeni izin eklenmez
  (`src-tauri/gen/schemas/desktop-schema.json`'da doğrulandı).
- Okunamazsa (tarayıcıda geliştirme modu) sürüm düğmesi gösterilmez.

### 3.2 Yenilik listesi (veri)

- Tek veri kaynağı: `src/lib/changelog.ts`.
  - `export interface ReleaseNotes { version: string; date: string; highlights: string[] }`
  - `export const CHANGELOG: ReleaseNotes[]` — en yeni sürüm en üstte.
- Kapsam: v0.1.0'dan v0.6.0'ya. Yama sürümleri (0.2.5, 0.3.5, 0.5.1) tek kısa maddeyle yer alır.
- Kaynak: GitHub Release notları, birleştirilen PR başlıkları ve onaylı tasarım belgeleri.
  Liste ilk kez yazıldığında kullanıcıya gözden geçirtilir.
- Biçim: sürüm başına 2–6 madde, tek cümle, teknik olmayan Türkçe.

### 3.3 Görünüm

- Kenar çubuğunda sistem bilgisi kartının altında bir düğme: `v0.6.0`. Belirgin adı
  ("accessible name") "Sürüm notları"dır.
- Tıklanınca `ReleaseNotesDialog` açılır (yeni bileşen):
  - `role="dialog"`, `aria-modal="true"`, başlık "Sürüm Notları".
  - Sürümler en yeni en üstte; her satırda sürüm numarası, tarih ve maddeler.
  - Kurulu sürümün girişinde "Bu sürüm" rozeti.
  - Kurulu sürüm listede yoksa (geliştirme derlemesi) en üstte "Geliştirme sürümü vX.Y.Z"
    satırı gösterilir.
  - Esc ve dışarı tıklama kapatır (Plan 2'deki `useEscape` ve dışarı tıklama kalıbı).

### 3.4 Yapılmayacaklar (YAGNI)

- Güncelleme sonrası ilk açılışta pencerenin kendiliğinden açılması.
- Ayrı bir `CHANGELOG.md` dosyası ve sürüm notlarının otomatik üretilmesi.

## 4. Bakım

Yeni sürüm çıkarılırken sürüm numarası üç yerde birlikte artar (`package.json`,
`src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`) ve `CHANGELOG`'a yeni giriş eklenir.
Bu adım Plan 3'ün sürüm görevine yazılır.

## 5. Doğrulama

- Vitest — veri: `CHANGELOG` azalan sırada, sürümler benzersiz, her girişte en az bir madde.
- Vitest — arayüz: sürüm okunduğunda düğme görünür ve numarayı gösterir; okunamadığında düğme
  yok; tıklanınca pencere açılır; kurulu sürüm rozetli; Esc kapatır.
- Elle: kurulu .deb ile açılıp sürümün paket sürümüyle aynı olduğu.

## 6. Riskler

| Risk | Azaltma |
|---|---|
| Liste elle bakım ister, unutulur | Sürüm görevine kontrol maddesi; veri testi boş girişi reddeder |
| Üç sürüm alanı birbirinden ayrışır | Sürüm görevi üçünü birden değiştirir; uygulama yalnız `tauri.conf.json`'ı okur |
