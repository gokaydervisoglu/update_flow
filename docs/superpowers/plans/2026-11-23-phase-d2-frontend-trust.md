# Faz D (2/3) — Arayüzde Güven Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Arayüzün kullanıcıyı yanıltan durumlarını düzeltmek: frontend test altyapısı, dürüst tarama durumu ("Taranamadı"), açılışta nötr iskelet, güncelleme zincirinde tek `upgrading`, kapatma onayı, Linux'taki siyah kare, seçilebilir ve kopyalanabilir İşlem Günlüğü, Esc ile kapanma. Ek olarak (onaylı iki tasarım): kenar çubuğunda sürüm numarası ve sürüm notları; her güncelleme bölümünde terminalde elle çalıştırılacak komut. Ek olarak (kullanıcı kararı, 24.11.2026): Windows'ta Windows Update taramasının da açılışta yapılması.

**Architecture:** Bu plan Plan 1'in (arka uç) ürettiği arayüzleri tüketir: `close-requested` olayı, `exit_app` komutu, `UpgradeOutcome`/`UpgradeStatus` tipleri. Karar veren mantık saf işlevlere alınır ve birim testlenir (`src/lib/scanStatus.ts`, `src/lib/manualCommands.ts`, `src/lib/changelog.ts`); bileşenler bu işlevlerin sonucunu yalnız çizer. Testler kodun yanındadır (`src/**/*.test.ts(x)`), Vitest + jsdom + Testing Library ile koşar. Bileşen testlerinde store `vi.mock` ile sahtelenir; Tauri köprüsü (`src/lib/api.ts`) gerçek modül olarak kalır (jsdom altında import yan etkisi yoktur); pano eklentisi yalnız kullandığı test dosyalarında mock'lanır. Rust'a dokunan iki değişiklik küçüktür: pano eklentisinin kaydı (Görev 2) ve WebKit DMABUF ortam değişkeni (Görev 3).

**Tech Stack:** TypeScript 5.6 (strict, `noUnusedLocals`, `noUnusedParameters`; testler dahil), React 18.3, Tailwind 4, Vitest 5 + `@testing-library/react` 16 + jsdom 29 (yeni, devDependency), Tauri 2.11.2 (kilitli), `tauri-plugin-clipboard-manager` 2.3.x (yeni), Rust 2021, `cargo test`.

**Spec:** `docs/superpowers/specs/2026-11-23-master-plan-phase-d-g-design.md` — Faz D, maddeler D0.3, D2 (arayüz), D4.1, D4.2, D4.3, D5.1 (arayüz), D5.2, D5.3, D5.5, D5.6, D6, D7. Ek görevler: `docs/superpowers/specs/2026-11-23-app-version-and-release-notes-design.md` (Görev 8), `docs/superpowers/specs/2026-11-23-manual-update-commands-design.md` (Görev 9). Görev 10 spec'ten değil kullanıcı kararından gelir (24.11.2026; bkz. Görev 10 "Karar" satırı).

## Global Constraints

- Branch `feat/phase-d-critical-fixes`. Asla `main`'e commit atma; hiçbir yere push yapma.
- Plan 1'den bağımsız olan Görev 1 ve Görev 3 erken koşar (sıra 1 → 3); kalan görevler (2, 4, 5, 6, 7, 8, 9, 10) Plan 1'in (`docs/superpowers/plans/2026-11-23-phase-d1-backend-hardening.md`) 8 görevi dalda tamamlandıktan sonra sırayla koşar ve Plan 1'in ürettiği arayüzleri kullanır (`close-requested` olayı, `exit_app` komutu, `UpgradeOutcome`/`UpgradeStatus` tipleri).
- Yorumlar ve kullanıcıya görünen metinler Türkçe; düzenlediğin dosyanın üslubunu izle.
- Yeni bağımlılıklar yalnız şunlar ve yalnız şu aralıklarla: `vitest ^5.1.1`, `jsdom ^29.1.1`, `@testing-library/react ^16.3.3`, `@testing-library/dom ^10.4.2`, `@testing-library/jest-dom ^8.0.0` (devDependency); `@tauri-apps/plugin-clipboard-manager ~2.3.3` (dependency); Rust `tauri-plugin-clipboard-manager = ">=2.3.3, <2.4.0"`. Tauri 2.11.2'de kilitli kalır: eklentinin 2.4.0 ve sonraki sürümleri `tauri ^2.12` ister; `Cargo.lock`'ta `tauri` sürümü değişmemeli.
- `npm install` yalnız Görev 1 ve Görev 2'de, bu briefte verilen komutlarla yapılır. Başka paket yöneticisi komutu yok; `sudo` yok.
- Tüm npm komutları depo kökünden, tüm Rust komutları `src-tauri/` dizininden koşar. `npm test` = `vitest run` (izlemesiz).
- Windows'a özgü kod bu makinede derlenemez; `cargo check`/`cargo test` yalnız Linux yolunu doğrular.
- Rust test çıktısında birden fazla `test result:` satırı olur (lib, bin, doc-test); beklenen sayılar lib hedefi içindir.
- Test dosyaları kodun yanında: `src/**/*.test.ts(x)`. Testler gerçek davranışı doğrular; mock'lar yalnız Tauri köprüsü ve store içindir.
- Commit mesajleri mevcut geçmiş gibi ASCII Türkçe ve önekli (`test:`, `fix:`, `feat:`, `refactor:`).
- Elle görsel doğrulama (siyah kare, günlükte seçme) denetleyici tarafından görevlerin sonunda yapılır; uygulayıcı yalnız belirtilen açılış testini yapar.

**Bu plandaki her görev için ortak kurallar:**

- Görev sırası: erken adım 1 → 3; Plan 1 tamamlandıktan sonra 2 → 4 → 5 → 6 → 7 → 8 → 9 → 10. Her görev bir öncekinin kodu üzerine yazılır; "şu bloğu değiştir" talimatları önceki görevlerin *sonrasındaki* kodu alıntılar.
- Beklenen frontend test sayıları (`npm test` → `Tests  N passed`) — iki durum ayrı ayrı: Görev 1 → 4; erken Görev 3 → 6; Görev 2 → 12 (Görev 3 erken koştuğu için; görev başına eklenen test sayıları değişmez: 2 → +6, 3 → +2); Görev 4 → 19, 5 → 40, 6 → 46, 7 → 52, 8 → 59, 9 → 74, 10 → 77.
- Tek test dosyası koşmak: `npm test -- <dosya>` (ör. `npm test -- src/lib/scanStatus.test.ts`). Beklenen satırlar `Test Files` ve `Tests` özet satırlarıdır; çıktıda `Warning` satırı olmamalı.
- Test çıktısındaki uyarılar (React `act(...)` uyarısı, `not wrapped in act`, kullanımdan kalkmış API) hata sayılır: susturma (`eslint-disable`, `@ts-ignore`, `#[allow]`) yasak; nedenini düzelt.
- Bileşen testinde store sahte (mock) durumudur. Bileşenin `useStore()`'dan ayırdığı **her** alan sahte durumda bulunmak zorunda; eksik alan render'da çökme demektir. Her test dosyasında bu alanlar listelenmiştir.
- `restoreMocks: true` her testten sonra yalnız `vi.spyOn` ile kurulan casusları geri alır; `vi.fn()` örneklerinin durumu kendiliğinden sıfırlanmaz. Bu yüzden hiçbir test önceki testin mock kurulumuna güvenmez: her test (ya da `beforeEach`/`afterEach`'i) kendi kurulumunu yapar; store testleri her `describe` sonunda `vi.resetAllMocks()` çağırır.
- `src/**/*.test.ts(x)` dosyaları `tsc` tarafından denetlenir (`noUnusedLocals`, `noUnusedParameters`): kullanılmayan import ya da değişken bırakma; kullanılmayan parametreyi `_` önekiyle adlandır.

## Dosya Yapısı

| Dosya | Sorumluluk | Görev |
|---|---|---|
| `package.json`, `package-lock.json` | `test` betiği; Vitest/Testing Library/jsdom (devDependency); `@tauri-apps/plugin-clipboard-manager` | 1, 2 |
| `vitest.config.ts` (yeni), `src/test/setup.ts` (yeni) | Vitest yapılandırması (jsdom); jest-dom eşleyicileri ve her testten sonra `cleanup()` | 1 |
| `.github/workflows/build.yml` | `frontend` işinde `npm test` | 1 |
| `src/lib/api.test.ts` (yeni) | Saf yardımcıların ilk birim testleri | 1 |
| `src/components/LogView.tsx` | Platforma göre alt başlık, seçilebilir günlük alanı, "Tümünü Kopyala" | 2 |
| `src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`, `src-tauri/capabilities/default.json` | Pano eklentisi (yalnız yazma izni) | 2 |
| `src-tauri/src/main.rs` | Linux'ta `WEBKIT_DISABLE_DMABUF_RENDERER` (kullanıcı ayarı öncelikli) | 3 |
| `src/components/ui.tsx` | `Card` bulanıklıksız; yeni `HeroGlow` | 3 |
| `src/components/Dashboard.tsx` | Bulanıklıksız süs katmanı; dürüst başlık, rozet ve kart tonları; `skipped` rozeti | 3, 5 |
| `src/lib/useEscape.ts` (yeni) | Esc ile kapatma kancası | 4 (7, 8, 9'da yeniden kullanılır) |
| `src/components/CloseRequestDialog.tsx` (yeni) | Kapatma onayı diyaloğu (D2) | 4 |
| `src/lib/api.ts` | `onCloseRequested`, `api.exitApp` (Görev 4); `appVersion()` (Görev 8) | 4, 8 |
| `src/store.tsx` | Dinleyici ömrü ve `closeRequested` (Görev 4); `runLinuxStep` ve tek `upgrading` (Görev 6); `appVersion` (Görev 8); açılışta Windows Update taraması (Görev 10) | 4, 6, 8, 10 |
| `src/App.tsx` | Diyalogun bağlanması (Görev 4); `StartupSkeleton` ve platforma göre görünüm kapısı (Görev 6) | 4, 6 |
| `src/lib/scanStatus.ts` (yeni) | Saf tarama durumu: `scanState`, `countLabel`, `cardTone`, `headline` | 5 |
| `src/components/AptView.tsx` | "Taranamadı" dalı, güvenlik kartı (Görev 5); "Komut" düğmesi ve satır simgesi (Görev 9) | 5, 9 |
| `src/components/WingetView.tsx`, `SnapView.tsx`, `LinuxApplicationsView.tsx` | "Taranamadı" dalı (Görev 5); "Komut" düğmesi ve satır simgesi (Görev 9) | 5, 9 |
| `src/components/Sidebar.tsx` | Bilinmeyen platformda yalnız ortak menü (Görev 6); sürüm düğmesi (Görev 8) | 6, 8 |
| `src/components/SkipModal.tsx`, `src/components/RunControls.tsx` | Esc ve dışarı tıklama ile kapanma (D5.6) | 7 |
| `src/lib/changelog.ts` (yeni), `src/components/ReleaseNotesDialog.tsx` (yeni) | Sürüm notları verisi ve diyaloğu | 8 |
| `src/lib/manualCommands.ts` (yeni), `src/components/ManualCommandButton.tsx` (yeni) | Elle güncelleme komutları: saf üretim, "Komut" düğmesi, satır simgesi | 9 |
| `src/components/WindowsUpdateView.tsx` | Yalnız bölüm düğmesi ("Komut") | 9 |

Test dosyaları her görevin **Files** bölümünde listelenir: `src/test/setup.ts`, `src/lib/{api,scanStatus,changelog,manualCommands}.test.ts`, `src/store.test.tsx`, `src/App.test.tsx`, `src/components/{LogView,ui,CloseRequestDialog,Dashboard,AptView,WingetView,SnapView,LinuxApplicationsView,SkipModal,RunControls,ReleaseNotesDialog,ManualCommandButton}.test.tsx`.

---

### Task 1: Vitest test altyapısı (D0.3)

**Files:**
- Modify: `package.json` (`scripts`, `devDependencies`), `package-lock.json`
- Modify: `.github/workflows/build.yml` (`frontend` işi)
- Create: `vitest.config.ts`, `src/test/setup.ts`, `src/lib/api.test.ts`

**Interfaces:**
- Consumes: `src/lib/api.ts` içindeki mevcut saf yardımcılar (değişmez): `nvidiaFriendlyVersion(driverVersion: string): string | null`, `localIconSrc(path: string): string | null`.
- Produces:
  - npm betiği `test` = `vitest run` (izlemesiz). `npm test -- <dosya>` yalnız o dosyayı koşar.
  - Vitest yapılandırması: `environment: "jsdom"`, `setupFiles: ["./src/test/setup.ts"]`, `include: ["src/**/*.test.{ts,tsx}"]`, `restoreMocks: true`.
  - Kurulum dosyası: jest-dom eşleyicileri (`toBeInTheDocument`, `toHaveClass`, `toBeDisabled`, `toHaveFocus`, …) ve her testten sonra Testing Library `cleanup()`.
  - Sonraki görevlerde kullanılan iki test kalıbı:
    - Bileşen testinde store sahtelenir; dosyanın en üstünde:

      ```ts
      const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
      vi.mock("../store", () => ({ useStore: () => mocks.state }));
      ```

      Test, `render`'dan önce `mocks.state`'e bileşenin okuduğu tüm alanları içeren bir nesle atar.
    - Tauri köprüsü (`src/lib/api.ts`, `@tauri-apps/api/*`) mock'lanmaz; jsdom altında importun yan etkisi yoktur, `convertFileSrc` ise `localIconSrc` içinde yakalanır.
  - Beklenen frontend test sayısı görev sonunda: **4**.

Plan 1 gerekmez: bu görev yalnız test altyapısı kurar.

- [ ] **Step 1: RED — `npm test` betiği yok**

Run: `npm test 2>&1 | head -8`
Expected: npm hata verir, çıkış kodu 1; satır: `npm error Missing script: "test"`.

- [ ] **Step 2: Test bağımlılıklarını kur**

Run: `npm install -D vitest@^5.1.1 jsdom@^29.1.1 @testing-library/react@^16.3.3 @testing-library/dom@^10.4.2 @testing-library/jest-dom@^8.0.0 2>&1 | tail -6`
Expected: `added 151 packages` satırı; kurulum hatasız biter (npm'in `vulnerabilities`/audit özeti bir hata sayılmaz).

`package.json`'da `devDependencies` farkı (alfabetik; npm yerleştirir):

```diff
   "devDependencies": {
     "@tailwindcss/vite": "^4.1.3",
     "@tauri-apps/cli": "^2.4.0",
+    "@testing-library/dom": "^10.4.2",
+    "@testing-library/jest-dom": "^8.0.0",
+    "@testing-library/react": "^16.3.3",
     "@types/react": "^18.3.12",
     "@types/react-dom": "^18.3.1",
     "@vitejs/plugin-react": "^4.3.4",
+    "jsdom": "^29.1.1",
     "tailwindcss": "^4.1.3",
     "typescript": "~5.6.3",
-    "vite": "^6.2.5"
+    "vite": "^6.2.5",
+    "vitest": "^5.1.1"
   }
```

`package-lock.json`'da mevcut paketlerden yalnız ikisi değişir. Run: `grep -A1 '"node_modules/@jridgewell/sourcemap-codec"' package-lock.json | grep version && grep -A1 '"node_modules/picomatch"' package-lock.json | grep version`
Expected: `"version": "1.6.0"` ve `"version": "4.0.7"` (önceden 1.5.5 ve 4.0.4). Başka bir mevcut paketin sürümü değiştiyse DUR ve BLOCKED olarak bildir.

- [ ] **Step 3: `test` betiğini ekle**

`package.json` — `scripts` bloğunun tamamını şununla değiştir:

```json
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "test": "vitest run",
    "preview": "vite preview",
    "tauri": "tauri"
  },
```

Run: `grep -n '"test": "vitest run"' package.json`
Expected: `9:    "test": "vitest run",` (bugünkü `package.json`'da `"build"` 8. satırdadır; `"test"` hemen altına gelir).

- [ ] **Step 4: Vitest yapılandırması ve kurulum dosyası**

`vitest.config.ts` (yeni, depo kökünde) — olduğu gibi yaz (dosya adı satırı yalnız bu belgede etikettir; dosyaya yazılmaz):

```ts
import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      setupFiles: ["./src/test/setup.ts"],
      include: ["src/**/*.test.{ts,tsx}"],
      restoreMocks: true,
    },
  }),
);
```

`src/test/setup.ts` (yeni) — olduğu gibi yaz:

```ts
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
});
```

Not: `tsconfig.json` yalnız `src` dizinini denetler; `vitest.config.ts` `tsc`'nin dışındadır, `src/test/setup.ts` içindedir.

Run: `npm test 2>&1 | tail -8`
Expected: yapılandırma ve kurulum dosyası hatasız yüklenir; test dosyası henüz yok: `No test files found, exiting with code 1`. (`Failed to load url` ya da `Cannot find module` görürsen yapılandırma yolu yanlıştır: düzelt.)

- [ ] **Step 5: İlk birim testleri yaz ve geçtiğini gör**

`src/lib/api.test.ts` (yeni):

```ts
import { describe, expect, it } from "vitest";
import { localIconSrc, nvidiaFriendlyVersion } from "./api";

describe("nvidiaFriendlyVersion", () => {
  it("WDDM sürümünü bilinen biçime çevirir", () => {
    expect(nvidiaFriendlyVersion("32.0.15.6094")).toBe("560.94");
  });

  it("kısa sürüm dizisi için null döner", () => {
    expect(nvidiaFriendlyVersion("1.2")).toBeNull();
  });
});

describe("localIconSrc", () => {
  it("boş yol için null döner", () => {
    expect(localIconSrc("")).toBeNull();
  });

  it("Tauri ortamı yoksa (jsdom) null döner", () => {
    expect(localIconSrc("/usr/share/icons/foo.png")).toBeNull();
  });
});
```

Run: `npm test -- src/lib/api.test.ts 2>&1 | tail -10`
Expected: `Tests  4 passed (4)`; `Warning` satırı yok.

- [ ] **Step 6: Tüm testleri koş**

Run: `npm test 2>&1 | tail -10`
Expected: `src/lib/api.test.ts (4 tests)` geçer; özet satırları `Test Files  1 passed (1)` ve `Tests  4 passed (4)`; `Warning` satırı yok.

- [ ] **Step 7: Derleme temiz mi?**

Run: `npm run build 2>&1 | tail -8`
Expected: `tsc` hata ve uyarı satırı yok; `✓ built in` satırı (vite).

- [ ] **Step 8: CI'da `npm test`**

`.github/workflows/build.yml` — `frontend` işindeki şu iki satırı:

```yaml
      - run: npm ci
      - run: npm run build
```

şununla değiştir (yalnız `frontend` işinde; `windows` ve `linux` işlerindeki `npm ci` satırlarına dokunma):

```yaml
      - run: npm ci
      - run: npm run build
      - run: npm test
```

Run: `grep -c 'run: npm test' .github/workflows/build.yml`
Expected: `1`.

- [ ] **Step 9: Commit**

Run: `git status --short` — yalnız bu görevin dosyaları görünmeli; yabancı değişiklik varsa DUR (NEEDS_CONTEXT), hiçbir şey stage etme.
Expected: listede yalnız `package.json`, `package-lock.json`, `.github/workflows/build.yml`, `vitest.config.ts`, `src/test/` (içinde `setup.ts`) ve `src/lib/api.test.ts` vardır. Liste bundan farklıysa dur; hiçbir `git add` koşma.

```bash
git add package.json package-lock.json .github/workflows/build.yml vitest.config.ts src/test/setup.ts src/lib/api.test.ts
git commit -m "test: vitest altyapisi, ilk birim testler, CI'da npm test"
```

Run: `git log --oneline -1`
Expected: `<kısa sha> test: vitest altyapisi, ilk birim testler, CI'da npm test`.

---

### Task 2: İşlem Günlüğü — alt başlık, seçilebilir metin, "Tümünü Kopyala" (D7)

**Files:**
- Modify: `package.json`, `package-lock.json` (`dependencies`)
- Modify: `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/src/lib.rs` (eklenti kaydı), `src-tauri/capabilities/default.json`
- Modify: `src/components/LogView.tsx` (dosyanın tamamı)
- Create: `src/components/LogView.test.tsx`

Çapalar (değiştirilecek mevcut kod blokları) Plan 1 Görev 7 sonrası dosyalara göredir.

**Interfaces:**
- Consumes: store alanları `logs`, `clearLogs`, `upgrading`, `platform`; `Button`, `Card`, `EmptyState`, `cx` (`./ui`); `CancelButton`, `KillWingetButton` (`./RunControls`).
- Produces:
  - JS bağımlılığı `@tauri-apps/plugin-clipboard-manager` ~2.3.3; kullanılan işlev `writeText(text: string): Promise<void>` (Görev 9'daki `ManualCommandButton` da kullanır).
  - Rust: `tauri-plugin-clipboard-manager = ">=2.3.3, <2.4.0"` ve `lib.rs` içinde `.plugin(tauri_plugin_clipboard_manager::init())`.
  - İzin: capability dosyasında `clipboard-manager:allow-write-text` (yalnız yazma).
  - `LogView`: alt başlık platforma göre; günlük alanı `select-text cursor-text`; "Tümünü Kopyala" düğmesi, iki saniyelik "Kopyalandı"/"Kopyalanamadı" geri bildirimi (`COPY_FEEDBACK_MS = 2000`).
- Beklenen frontend test sayısı görev sonunda: erken Görev 3 koştuysa (normal durum) **12** (bu görev +6 ekler); Görev 3'ten önce koşuyorsa **10**.

- [ ] **Step 0: Ön koşul kapısı — Plan 1 tamamlandı mı?**

Bu görev Plan 1'in bıraktığı kod üzerine yazılır (`lib.rs` eklenti zinciri, `Cargo.toml`). Kapı geçmeden hiçbir adımı uygulama.

Run: (aşağıdaki dört komut, depo kökünden)

```bash
grep -c '^Task 8: complete' .superpowers/sdd/2026-11-23-phase-d1-backend-hardening/progress.md
grep -q 'fn exit_app' src-tauri/src/lib.rs && echo "exit_app: var"
grep -q '"close-requested"' src-tauri/src/lib.rs && echo "close-requested: var"
grep -q 'export interface UpgradeOutcome' src/types.ts && echo "UpgradeOutcome: var"
```

Expected: `1`, ardından üç `…: var` satırı. Beklenmeyen herhangi bir çıktıda DUR (NEEDS_CONTEXT): Plan 1 henüz tamamlanmamıştır; hiçbir adımı uygulamadan raporla.

- [ ] **Step 1: Pano eklentisini kur ve kaydet (JS + Rust + izin)**

JS paketi. Run: `npm install @tauri-apps/plugin-clipboard-manager@~2.3.3 > /tmp/updateflow-task2-install.log 2>&1; echo "exit=$?"; grep -E '^(added|removed|changed|up to date)|ERR' /tmp/updateflow-task2-install.log`
Expected: `exit=0` ve bir `added …` satırı (kurulum hatasız biter; paketin kendisi ve varsa alt bağımlılıkları). Not: çıktı dosyaya yazılıp süzülür, çünkü npm'in denetim özeti `added` satırını `tail`'in kestiği yerde bırakabilir. `package.json` farkı:

```diff
   "dependencies": {
     "@tauri-apps/api": "^2.4.0",
+    "@tauri-apps/plugin-clipboard-manager": "~2.3.3",
     "@tauri-apps/plugin-os": "^2.0.0",
```

Rust crate'i — `src-tauri/Cargo.toml`. Plan 1'in eklediği `tauri-plugin-single-instance` satırını çapa olarak kullan; şu üç satırı:

```toml
# 2.5.x sürümleri tauri ^2.12 ister; proje 2.11.2'de kilitli (Tauri yükseltmesi ayrı bir iş).
tauri-plugin-single-instance = ">=2.4.5, <2.5.0"
serde = { version = "1", features = ["derive"] }
```

şununla değiştir:

```toml
# 2.5.x sürümleri tauri ^2.12 ister; proje 2.11.2'de kilitli (Tauri yükseltmesi ayrı bir iş).
tauri-plugin-single-instance = ">=2.4.5, <2.5.0"
# 2.4.0 ve sonraki sürümler tauri ^2.12 ister; proje 2.11.2'de kilitli.
# Uygulama panoya yalnız yazar (İşlem Günlüğü "Tümünü Kopyala", elle komutlar).
tauri-plugin-clipboard-manager = ">=2.3.3, <2.4.0"
serde = { version = "1", features = ["derive"] }
```

Eklenti kaydı — `src-tauri/src/lib.rs`, `run()` içindeki plugin zinciri (Plan 1 sonrası hali). Şu bloğu:

```rust
    builder = builder
        // Platform tespiti (frontend @tauri-apps/plugin-os).
        .plugin(tauri_plugin_os::init())
        // v0.5.0: sistem bildirimleri (güncelleme bitince, pencere gizliyse).
        .plugin(tauri_plugin_notification::init());
```

şununla değiştir (noktalı virgül son satıra taşınır):

```rust
    builder = builder
        // Platform tespiti (frontend @tauri-apps/plugin-os).
        .plugin(tauri_plugin_os::init())
        // v0.5.0: sistem bildirimleri (güncelleme bitince, pencere gizliyse).
        .plugin(tauri_plugin_notification::init())
        // D7: İşlem Günlüğü'ndeki "Tümünü Kopyala" panoya yazar.
        .plugin(tauri_plugin_clipboard_manager::init());
```

İzin — `src-tauri/capabilities/default.json`. `permissions` dizisinin tamamını şununla değiştir (son öğedeki virgülle birlikte):

```json
  "permissions": [
    "core:default",
    "core:window:allow-hide",
    "core:window:allow-show",
    "core:window:allow-set-focus",
    "os:default",
    "notification:default",
    "clipboard-manager:allow-write-text"
  ]
```

Derle ve kilidi denetle. Run: `cd /home/gokay/Desktop/Update-flow/src-tauri && cargo build 2>&1 | tail -6`
Expected: `Finished` ve uyarı yok.

Run: `cd /home/gokay/Desktop/Update-flow && grep -A1 '^name = "tauri"$' src-tauri/Cargo.lock`
Expected: `version = "2.11.2"` (Tauri yükselmemiş). Değişmişse DUR ve BLOCKED olarak bildir.

- [ ] **Step 2: RED — başarısız testleri yaz**

`src/components/LogView.test.tsx` (yeni):

```tsx
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import type { LogLine } from "../types";
import { LogView } from "./LogView";

// Pano eklentisi mock'lanır; Tauri köprüsü (src/lib/api.ts) gerçek kalır.
vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({ writeText: vi.fn() }));

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

const LINES: LogLine[] = [
  { line: "a", kind: "info" },
  { line: "b", kind: "progress" },
  { line: "c", kind: "done" },
];

/**
 * LogView'un okuduğu store alanları: logs, clearLogs, upgrading, platform.
 * Windows'ta ayrıca CancelButton (upgrading, cancelling, cancel, killWinget)
 * ve KillWingetButton (killWinget, cancelling) çizilir.
 */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    logs: [],
    clearLogs: vi.fn(),
    upgrading: false,
    platform: "linux",
    cancelling: false,
    cancel: vi.fn(),
    killWinget: vi.fn(),
    ...patch,
  };
}

/** Tıklar ve `await writeText(...)` tamamlanana (microtask'lar bitene) kadar bekler. */
async function clickAndSettle(element: HTMLElement) {
  await act(async () => {
    fireEvent.click(element);
  });
}

describe("LogView", () => {
  beforeAll(() => {
    // jsdom scrollIntoView'u gerçekleştirmez; LogView her yeni satırda çağırıyor.
    Element.prototype.scrollIntoView = () => {};
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("Linux'ta alt başlık apt ve snap çıktılarından bahseder", () => {
    setState({ platform: "linux" });
    render(<LogView />);
    expect(screen.getByText("apt ve snap çıktıları gerçek zamanlı akar")).toBeInTheDocument();
    expect(screen.queryByText("winget çıktıları gerçek zamanlı akar")).toBeNull();
  });

  it("Windows'ta alt başlık winget çıktılarından bahseder", () => {
    setState({ platform: "windows" });
    render(<LogView />);
    expect(screen.getByText("winget çıktıları gerçek zamanlı akar")).toBeInTheDocument();
    expect(screen.queryByText("apt ve snap çıktıları gerçek zamanlı akar")).toBeNull();
  });

  it("günlük boşken Tümünü Kopyala devre dışıdır", () => {
    setState({ logs: [] });
    render(<LogView />);
    expect(screen.getByText("Günlük boş")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tümünü Kopyala" })).toBeDisabled();
  });

  it("Tümünü Kopyala günlüğü satır sonlarıyla panoya yazar ve iki saniye Kopyalandı gösterir", async () => {
    vi.useFakeTimers();
    vi.mocked(writeText).mockResolvedValue(undefined);
    setState({ logs: LINES });
    render(<LogView />);
    await clickAndSettle(screen.getByRole("button", { name: "Tümünü Kopyala" }));
    expect(writeText).toHaveBeenCalledWith("a\nb\nc");
    expect(screen.getByRole("button", { name: "Kopyalandı" })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("button", { name: "Tümünü Kopyala" })).toBeInTheDocument();
  });

  it("pano yazılamazsa Kopyalanamadı gösterir; iki saniye sonra düğme geri döner", async () => {
    vi.useFakeTimers();
    vi.mocked(writeText).mockRejectedValue(new Error("pano yok"));
    setState({ logs: LINES });
    render(<LogView />);
    await clickAndSettle(screen.getByRole("button", { name: "Tümünü Kopyala" }));
    expect(screen.getByRole("button", { name: "Kopyalanamadı" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Kopyalandı" })).toBeNull();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("button", { name: "Tümünü Kopyala" })).toBeInTheDocument();
  });

  it("günlük satırları seçilebilir metin alanının içinde görünür", () => {
    setState({ logs: LINES });
    render(<LogView />);
    const holder = screen.getByText("b").parentElement;
    expect(holder).toHaveClass("select-text");
    expect(holder).toHaveClass("cursor-text");
  });
});
```

Run: `npm test -- src/components/LogView.test.tsx 2>&1 | tail -25`
Expected: `Tests  5 failed | 1 passed (6)`. Geçen tek test "Windows'ta alt başlık…" (mevcut doğru davranış sabitlenir); kalan beşi şu nedenlerle düşer: Linux alt başlığı yok, "Tümünü Kopyala" düğmesi yok, günlük alanında `select-text` yok.

- [ ] **Step 3: `LogView.tsx`'i güncelle ve testlerin geçtiğini gör**

`src/components/LogView.tsx` dosyasının tamamını şununla değiştir:

```tsx
import { useEffect, useRef, useState } from "react";
import { Check, Copy, ScrollText, Trash2 } from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { useStore } from "../store";
import { Button, Card, EmptyState, cx } from "./ui";
import { CancelButton, KillWingetButton } from "./RunControls";

/** "Kopyalandı" / "Kopyalanamadı" geri bildiriminin ekranda kaldığı süre (ms). */
const COPY_FEEDBACK_MS = 2000;

export function LogView() {
  const { logs, clearLogs, upgrading, platform } = useStore();
  const endRef = useRef<HTMLDivElement>(null);
  const [copyState, setCopyState] = useState<"idle" | "done" | "failed">("idle");
  // Geri bildirim zamanlayıcısı ref'te tutulur: bileşen kapanınca temizlenir.
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [logs.length]);

  useEffect(
    () => () => {
      if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    },
    [],
  );

  const copyAll = async () => {
    try {
      await writeText(logs.map((l) => l.line).join("\n"));
      setCopyState("done");
    } catch {
      setCopyState("failed");
    }
    if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopyState("idle"), COPY_FEEDBACK_MS);
  };

  return (
    <div className="flex h-full flex-col space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-white">İşlem Günlüğü</h1>
          <p className="text-sm text-slate-400">
            {platform === "linux"
              ? "apt ve snap çıktıları gerçek zamanlı akar"
              : "winget çıktıları gerçek zamanlı akar"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {/* CancelButton/KillWingetButton Windows winget cancel'ı çağırır.
              Linux'ta (apt/snap) bu komutlar çalışmaz — gizlenir. */}
          {platform === "windows" ? (
            <>
              <CancelButton />
              <KillWingetButton />
            </>
          ) : (
            <span className="text-xs text-slate-500">
              Linux güncellemeleri (apt/snap; npm öneki root'a aitse o da) yetki
              ister; çalışırken iptal desteklenmez.
            </span>
          )}
          {/* D7: tüm günlük panoya. Sonuç ekran okuyucuya da bildirilir. */}
          <span aria-live="polite">
            <Button variant="ghost" onClick={copyAll} disabled={logs.length === 0}>
              {copyState === "done" ? <Check size={15} /> : <Copy size={15} />}
              {copyState === "done"
                ? "Kopyalandı"
                : copyState === "failed"
                  ? "Kopyalanamadı"
                  : "Tümünü Kopyala"}
            </Button>
          </span>
          <Button variant="ghost" onClick={clearLogs} disabled={logs.length === 0}>
            <Trash2 size={15} /> Temizle
          </Button>
        </div>
      </div>

      <Card className="flex-1 overflow-hidden">
        {logs.length === 0 ? (
          <EmptyState
            icon={<ScrollText size={22} />}
            title="Günlük boş"
            description="Bir güncelleme başlattığınızda çıktılar burada görünür."
          />
        ) : (
          // select-text: gövdedeki select-none burada geçersiz kılınır; fareyle
          // seçme ve Ctrl+C çalışır (D7).
          <div className="h-full max-h-[calc(100vh-220px)] overflow-y-auto p-4 font-mono text-xs leading-6 select-text cursor-text">
            {logs.map((l, i) => (
              <p
                key={i}
                className={cx(
                  "whitespace-pre-wrap break-all",
                  l.kind === "error" && "text-rose-400",
                  l.kind === "done" && "text-emerald-400",
                  l.kind === "info" && "font-semibold text-indigo-300",
                  l.kind === "progress" && "text-slate-400",
                )}
              >
                {l.line}
              </p>
            ))}
            {upgrading && <p className="animate-pulse text-slate-500">▌</p>}
            <div ref={endRef} />
          </div>
        )}
      </Card>
    </div>
  );
}
```

Run: `npm test -- src/components/LogView.test.tsx 2>&1 | tail -12`
Expected: `Tests  6 passed (6)`; `Warning` satırı yok (React `act` uyarısı varsa testi susturmadan düzelt ve BLOCKED olarak bildir).

- [ ] **Step 4: Tüm testleri koş**

Run: `npm test 2>&1 | tail -10`
Expected: erken Görev 3 koştuysa (normal durum): `Test Files  3 passed (3)`, `Tests  12 passed (12)`; aksi halde `Test Files  2 passed (2)`, `Tests  10 passed (10)`. Her iki durumda da uyarı yok.

- [ ] **Step 5: Derleme**

Run: `npm run build 2>&1 | tail -8`
Expected: `tsc` hata ve uyarı satırı yok; `✓ built in` satırı.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/capabilities/default.json src-tauri/src/lib.rs src/components/LogView.tsx src/components/LogView.test.tsx
git commit -m "feat(log): platforma gore alt baslik, secilebilir metin, Tumunu Kopyala"
```

Run: `git log --oneline -1`
Expected: `<kısa sha> feat(log): platforma gore alt baslik, secilebilir metin, Tumunu Kopyala`.

---

### Task 3: Siyah kare (D6)

Plan 1 gerekmez (Plan 1 `main.rs`'e, `ui.tsx`'e ve `Dashboard.tsx`'e dokunmaz).

**Files:**
- Modify: `src-tauri/src/main.rs` (dosyanın tamamı)
- Modify: `src/components/ui.tsx` (`Card`, yeni `HeroGlow`), `src/components/Dashboard.tsx` (iki süs katmanı çifti, import satırı)
- Create: `src/components/ui.test.tsx`

**Interfaces:**
- Consumes: yok (Plan 1 `main.rs`'e dokunmaz; güncel hali 6 satırdır).
- Produces:
  - Rust: `fn should_disable_dmabuf(is_linux: bool, user_set: bool) -> bool` (saf; gövdesi `is_linux && !user_set`) ve `fn apply_webkit_workarounds()`; `main()` Tauri başlamadan önce onu çağırır. Bin hedefinde 3 birim testi.
  - TS: `export function HeroGlow()` (`src/components/ui.tsx`) — Dashboard başlık kartının bulanıklıksız süs katmanı. `Card` artık `backdrop-blur-sm` içermiyor.
- Beklenen test sayıları: Rust bin hedefi `3 passed`; frontend — erken koşuyorsa (normal durum: Görev 2 henüz yapılmadı) görev sonunda **6** (+2), Görev 2'den sonra koşuyorsa **12** (+2).

- [ ] **Step 1: RED — Rust birim testlerini yaz**

`src-tauri/src/main.rs` dosyasının sonuna ekle (mevcut `fn main()` bloğunun kapanış süslü parantezinden sonra):

```rust
#[cfg(test)]
mod tests {
    use super::should_disable_dmabuf;

    #[test]
    fn linux_without_user_setting_disables_dmabuf() {
        assert!(should_disable_dmabuf(true, false));
    }

    #[test]
    fn user_setting_always_wins() {
        assert!(!should_disable_dmabuf(true, true));
    }

    #[test]
    fn other_platforms_are_untouched() {
        assert!(!should_disable_dmabuf(false, false));
    }
}
```

Run: `cd /home/gokay/Desktop/Update-flow/src-tauri && cargo test --bin updateflow 2>&1 | tail -12`
Expected: derleme hatası — `error[E0432]: unresolved import 'super::should_disable_dmabuf'`.

- [ ] **Step 2: Ortam değişkeni yardımcılarını ekle**

`src-tauri/src/main.rs` dosyasının tamamını şununla değiştir (Step 1'deki test modülü en sonda kalır):

```rust
// Windows'ta release derlemede konsol penceresi açılmasını engeller
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

/// NVIDIA + WebKitGTK ortamında blur içeren öğeler siyah dikdörtgen
/// çiziyor (#17). Linux'ta WebKit'in DMA-BUF çizim yolu kapatılır; daha yavaş
/// ama doğru çizen yol kullanılır. Kullanıcı `WEBKIT_DISABLE_DMABUF_RENDERER`'ı
/// kendisi ayarladıysa o ayar her zaman kazanır; uygulamaya dokunulmaz.
fn apply_webkit_workarounds() {
    let is_linux = cfg!(target_os = "linux");
    let user_set = std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_some();
    if should_disable_dmabuf(is_linux, user_set) {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
}

/// DMABUF yolu yalnız Linux'ta ve kullanıcı değişkeni ayarlamadıysa kapatılır.
fn should_disable_dmabuf(is_linux: bool, user_set: bool) -> bool {
    is_linux && !user_set
}

fn main() {
    // Tauri (ve WebKit süreci) başlamadan önce uygulanmalı.
    apply_webkit_workarounds();
    updateflow_lib::run()
}

#[cfg(test)]
mod tests {
    use super::should_disable_dmabuf;

    #[test]
    fn linux_without_user_setting_disables_dmabuf() {
        assert!(should_disable_dmabuf(true, false));
    }

    #[test]
    fn user_setting_always_wins() {
        assert!(!should_disable_dmabuf(true, true));
    }

    #[test]
    fn other_platforms_are_untouched() {
        assert!(!should_disable_dmabuf(false, false));
    }
}
```

Run: `cd /home/gokay/Desktop/Update-flow/src-tauri && cargo test --bin updateflow 2>&1 | tail -12`
Expected: üç test de geçer ve uyarı yok:

```
test tests::linux_without_user_setting_disables_dmabuf ... ok
test tests::other_platforms_are_untouched ... ok
test tests::user_setting_always_wins ... ok

test result: ok. 3 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.00s
```

(Bin hedefi `updateflow`; `cargo test` çıktısındaki lib ve doc-test hedeflerinin `test result:` satırları bu adımda denetlenmez.)

- [ ] **Step 3: RED — arayüz testlerini yaz**

`src/components/ui.test.tsx` (yeni):

```tsx
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Card, HeroGlow } from "./ui";

// Store kullanılmaz: Card ve HeroGlow saf görünümlü bileşenlerdir.
describe("ui — siyah kare düzeltmesi (D6)", () => {
  it("Card bulanıklaştırma filtresi kullanmaz", () => {
    const { container } = render(<Card>İçerik</Card>);
    const root = container.firstElementChild;
    expect(root).not.toBeNull();
    expect(root?.className ?? "").not.toMatch(/backdrop-blur/);
  });

  it("HeroGlow bulanıklıksız iki radyal degrade çizer; hiçbir öğe blur sınıfı taşımaz", () => {
    const { container } = render(<HeroGlow />);
    const elements = Array.from(container.querySelectorAll("*"));
    expect(elements).toHaveLength(2);
    for (const el of elements) {
      expect(el.className).not.toMatch(/\bblur-/);
      // Süs katmanı ekran okuyucuya okunmaz, tıklamayı yutmaz.
      expect(el).toHaveAttribute("aria-hidden", "true");
      expect(el).toHaveClass("pointer-events-none", "absolute", "rounded-full", "h-64", "w-64");
      // Bulanıklaştırma filtresi yerine kenara doğru saydamlaşan degrade.
      expect(el).toHaveClass("bg-radial", "to-transparent");
    }
    // İki leke: aynı yerleşim, farklı renk.
    expect(elements[0]).toHaveClass("-right-24", "-top-24", "from-indigo-600/20");
    expect(elements[1]).toHaveClass("-bottom-32", "right-32", "from-violet-600/10");
  });
});
```

Run: `npm test -- src/components/ui.test.tsx 2>&1 | tail -25`
Expected: `Tests  2 failed (2)` — "Card bulanıklaştırma filtresi kullanmaz": sınıf `backdrop-blur-sm` içerdiği için `/backdrop-blur/` eşleşir; "HeroGlow bulanıklıksız…": `Element type is invalid … but got: undefined` (dışa aktarım henüz yok).

- [ ] **Step 4: `Card`'ı bulanıklıksız yap, `HeroGlow`'u ekle; testlerin geçtiğini gör**

`src/components/ui.tsx` — `Card` fonksiyonunun tamamını (`export function Card({` ile kapanış `}` dahil) ve hemen ardından gelen `export function Badge({` satırını çapa olarak kullan. Şu bloğu:

```tsx
export function Card({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cx(
        "rounded-2xl border border-slate-800/80 bg-slate-900/50 backdrop-blur-sm",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Badge({
```

şununla değiştir (`Badge` satırı aynı kalır; araya `HeroGlow` girer):

```tsx
export function Card({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  // #17: backdrop-blur, WebKitGTK + NVIDIA'da siyah dikdörtgen çiziyor.
  return (
    <div className={cx("rounded-2xl border border-slate-800/80 bg-slate-900/50", className)}>
      {children}
    </div>
  );
}

/**
 * Dashboard başlık kartının süs katmanı (iki yumuşak renk lekesi).
 *
 * #17: WebKitGTK + NVIDIA'da `blur` filtresi siyah dikdörtgen çizdiği için
 * burada bulanıklaştırma filtresi kullanılmaz; aynı yumuşaklığı kenara doğru
 * saydamlaşan radyal degrade verir. CSS her iki platformda aynıdır.
 */
export function HeroGlow() {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-radial from-indigo-600/20 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 right-32 h-64 w-64 rounded-full bg-radial from-violet-600/10 to-transparent"
      />
    </>
  );
}

export function Badge({
```

`src/components/Dashboard.tsx`:
1. Import satırını değiştir:

```tsx
// önce
import { Badge, Button, Card } from "./ui";
// sonra
import { Badge, Button, Card, HeroGlow } from "./ui";
```

2. Aşağıdaki iki satırlık blok dosyada **iki kez** geçer (Windows başlık kartında ve `LinuxDashboard` başlık kartında; ikisi de birebir aynı). İkisini de tek satırlık `<HeroGlow />` ile değiştir:

```tsx
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-indigo-600/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 right-32 h-64 w-64 rounded-full bg-violet-600/10 blur-3xl" />
```

```tsx
        <HeroGlow />
```

Çevre çapaları (iki yerde de aynıdır): bir önceki satır `<Card className="relative overflow-hidden p-6">`, bir sonraki satır `<div className="relative flex flex-wrap items-center justify-between gap-4">`.

Run: `grep -c 'blur-3xl' src/components/Dashboard.tsx; grep -c '<HeroGlow />' src/components/Dashboard.tsx; grep -rn 'blur-' src/components src/index.css | grep -v test | wc -l`
Expected: `0`, `2`, `0` (uygulamanın hiçbir yerinde bulanıklaştırma sınıfı kalmadı).

Run: `npm test -- src/components/ui.test.tsx 2>&1 | tail -12`
Expected: `Tests  2 passed (2)`.

- [ ] **Step 5: Tüm frontend testlerini koş ve derle**

Run: `npm test 2>&1 | tail -10`
Expected: erken koşuyorsa (normal durum: Görev 2 henüz yapılmadı): `Test Files  2 passed (2)`, `Tests  6 passed (6)`. Görev 2'den sonra koşuyorsa: `Test Files  3 passed (3)`, `Tests  12 passed (12)`. Her iki durumda da uyarı yok.

Run: `npm run build 2>&1 | tail -8`
Expected: `tsc` hata ve uyarı satırı yok; `✓ built in` satırı.

- [ ] **Step 6: Açılış testi (etkileşimsiz)**

Neden `npm run tauri build`: düz `cargo run` hata ayıklama derlemesinde `devUrl`'ı yükler; geliştirme sunucusu yoksa pencere boş kalır (projede `custom-protocol` özelliği yoktur). `tauri build --debug --no-bundle` ön ucu ikili dosyaya gömer ve yalnız hata ayıklama derlemesini üretir.

Run: `pgrep -af '[t]arget/debug/updateflow' || true` — bu satırı kendi bash çağrısında, tek başına koş.

Expected: çıktı yok — çalışan UpdateFlow örneği yok. Bir satır basılırsa bir örnek çalışıyor demektir (pencere araması yanlış örneği bulabilirdi): DUR (NEEDS_CONTEXT), hiçbir şey başlatma.

Desendeki `[t]` bilerek vardır: kalıp kendi komut satırıyla eşleşmesin diye (`pgrep`/`pkill` kendisini dışlar, sarmalayan kabuğu dışlar). Ön denetim bu yüzden kendi çağrısındadır: aşağıdaki bloğun başlatma satırı ikilinin adını yazılı içerir ve bloğun tamamı tek bir `bash -c` olarak çalıştırıldığı için aynı çağrıdaki `pgrep` sarmalayan kabuğu bulurdu.

Run: (aşağıdaki blok, tek bash çağrısında; çıktıyı not et)

```bash
cd /home/gokay/Desktop/Update-flow && npm run tauri build -- --debug --no-bundle 2>&1 | tail -3
(src-tauri/target/debug/updateflow > /tmp/updateflow-smoke-task3.log 2>&1 &)
timeout 60 bash -c 'until xwininfo -root -tree 2>/dev/null | grep -q "UpdateFlow — Güncelleme Merkezi"; do sleep 2; done'; echo "exit=$?"
import -window root /tmp/updateflow-smoke-task3.png
tail -5 /tmp/updateflow-smoke-task3.log
```

Expected: Derlemenin son satırlarında `Finished` var. `exit=0` (124 değil). `tail -5` çıktısında `error` ya da `panicked` satırı yok. Ardından `/tmp/updateflow-smoke-task3.png` dosyasını Read aracıyla aç: "UpdateFlow — Güncelleme Merkezi" başlıklı pencere içerikle birlikte çizilmiş. Siyah karenin gerçekten kaybolduğunu görsel olarak denetleyici doğrular; uygulayıcı yalnız bu açılış testini yapar.

Temizlik — Run: (aşağıdaki blok, kendi bash çağrısında; ikilinin adını yazılı içeren başka satır yok, bu yüzden köşeli ayraçlı kalıp yeter)

```bash
pkill -f '[t]arget/debug/updateflow' || true
pgrep -f '[t]arget/debug/updateflow' || true
```

Expected: ikinci komut çıktı vermez (süreç kalmadı).

- [ ] **Step 7: Commit**

Run: `git status --short` — yalnız bu görevin dosyaları görünmeli; yabancı değişiklik varsa DUR (NEEDS_CONTEXT), hiçbir şey stage etme.
Expected: listede yalnız `src-tauri/src/main.rs`, `src/components/ui.tsx`, `src/components/Dashboard.tsx` ve `src/components/ui.test.tsx` vardır. Liste bundan farklıysa dur; hiçbir `git add` koşma.

```bash
git add src-tauri/src/main.rs src/components/ui.tsx src/components/Dashboard.tsx src/components/ui.test.tsx
git commit -m "fix(ui): siyah kare - DMABUF kapatmasi ve bulaniksiz sus katmani (#17)"
```

Run: `git log --oneline -1`
Expected: `<kısa sha> fix(ui): siyah kare - DMABUF kapatmasi ve bulaniksiz sus katmani (#17)`.

---

### Task 4: Store dinleyici ömrü ve kapatma onayı (D4.1 + D2)

**Files:**
- Create: `src/lib/useEscape.ts`, `src/components/CloseRequestDialog.tsx`
- Modify: `src/lib/api.ts` (yeni `onCloseRequested`, `api.exitApp`), `src/store.tsx` (import, `Store` arayüzü, state, iki eylem, dinleyici `useEffect`'i, provider değeri), `src/App.tsx` (import, `AppShell`)
- Create: `src/store.test.tsx`, `src/components/CloseRequestDialog.test.tsx`

**Interfaces:**
- Consumes: Plan 1 sonrası `store.tsx` (dinleyici `useEffect`'i Plan 1'de değişmedi; `errText`, `pushLog`, `api` mevcut); `Button` (`./ui`).
- Produces:
  - `useEscape(active: boolean, onClose: () => void): void` (`src/lib/useEscape.ts`) — `active` iken belgedeki `keydown` dinleyicisi `Escape` için `onClose`'u çağırır; temizlikte kaldırılır. Görev 7, 8 ve 9'da yeniden kullanılır.
  - `api.ts`: `export function onCloseRequested(handler: () => void): Promise<UnlistenFn>` (olay `"close-requested"`); `api.exitApp: () => Promise<void>` (komut `exit_app`, `api` nesnesinde yeni `// ─── Ortak` bölümünde).
  - `store.tsx`: `closeRequested: boolean`, `dismissCloseRequest: () => void`, `confirmCloseRequest: () => Promise<void>`. Dinleyici etkisi `cancelled` bayrağı ve `track(registration)` yardımcısı kullanır; mevcut üç geri çağırmanın davranışı değişmez.
  - `CloseRequestDialog` (`src/components/CloseRequestDialog.tsx`), `AppShell` içinde bağlanır.
- Beklenen frontend test sayısı görev sonunda: **19** (`store.test.tsx` 3, `CloseRequestDialog.test.tsx` 4).

- [ ] **Step 1: RED — store dinleyici testleri**

`src/store.test.tsx` (yeni). Bu dosya GERÇEK `StoreProvider`'ı render eder; yalnız Tauri köprüsü (`./lib/api`) `vi.hoisted` ile sahtelenir. `detectPlatform` `"unknown"` çözer: açılışta hiçbir tarama başlamaz.

```tsx
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StoreProvider, useStore } from "./store";
import type { AptPackage, NpmPackage, SnapPackage, UpgradeOutcome } from "./types";

// GERÇEK StoreProvider koşar; yalnız Tauri köprüsü (src/lib/api.ts) sahtelenir.
const mocks = vi.hoisted(() => {
  const resolved = <T,>(value: T) => vi.fn(() => Promise.resolve(value));
  const listening = () => vi.fn((_handler: () => void) => Promise.resolve(() => {}));
  const sys = {
    osName: "Ubuntu",
    osVersion: "24.04",
    build: "6.8",
    computerName: "ev",
    lastBoot: "",
  };
  return {
    // "unknown" → açılışta hiçbir tarama başlamaz.
    detectPlatform: resolved("unknown"),
    onUpdateLog: listening(),
    onUpdateStatus: listening(),
    onUpdateProgress: listening(),
    onCloseRequested: listening(),
    api: {
      systemInfo: resolved(sys),
      gpuInfo: resolved([]),
      wingetVersion: resolved("1.8"),
      systemInfoLinux: resolved(sys),
      exitApp: vi.fn(() => Promise.resolve()),
      wingetListUpgrades: resolved([]),
      wingetPinList: resolved([]),
      skipListGet: resolved([]),
      windowsUpdatesScan: resolved([]),
      // Tipli varsayılanlar: testler bu mock'ları kendi değerleriyle ezer.
      aptListUpgrades: resolved<AptPackage[]>([]),
      aptSecurityCount: resolved(null),
      applicationListUpdates: resolved([]),
      snapList: resolved<SnapPackage[]>([]),
      npmListOutdated: resolved<NpmPackage[]>([]),
      aptUpgrade: resolved<UpgradeOutcome>({ status: "success" }),
      snapRefresh: resolved<UpgradeOutcome>({ status: "success" }),
      npmUpgrade: resolved(true),
    },
  };
});

vi.mock("./lib/api", () => ({
  api: mocks.api,
  detectPlatform: mocks.detectPlatform,
  onUpdateLog: mocks.onUpdateLog,
  onUpdateStatus: mocks.onUpdateStatus,
  onUpdateProgress: mocks.onUpdateProgress,
  onCloseRequested: mocks.onCloseRequested,
}));

/** Sonradan elle sonuçlandırılabilen söz (askıda bekleyen kayıt ya da komut taklidi). */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** Store'dan okunan kapatma durumunu ekrana yazan ölçüm bileşeni. */
function CloseProbe() {
  const { closeRequested, dismissCloseRequest, confirmCloseRequest } = useStore();
  return (
    <div>
      <span>{closeRequested ? "AÇIK" : "KAPALI"}</span>
      <button onClick={dismissCloseRequest}>Bekleyeceğim</button>
      <button onClick={() => void confirmCloseRequest()}>Yine de çık</button>
    </div>
  );
}

/** Dört dinleyicinin kayıt sözlerini verilen kaldırma işlevlerine bağlar. */
function listenWith(un: {
  log: () => void;
  status: () => void;
  progress: () => void;
  close: () => void;
}) {
  mocks.onUpdateLog.mockReturnValue(Promise.resolve(un.log));
  mocks.onUpdateStatus.mockReturnValue(Promise.resolve(un.status));
  mocks.onUpdateProgress.mockReturnValue(Promise.resolve(un.progress));
  mocks.onCloseRequested.mockReturnValue(Promise.resolve(un.close));
}

describe("StoreProvider", () => {
  afterEach(() => {
    // Her test kendi mock kurulumunu yapar; geçersiz kılmalar sonraki teste taşınmaz.
    vi.resetAllMocks();
  });

  it("temizlikten sonra çözülen dinleyici hemen ve yalnız bir kez kaldırılır (D4.1)", async () => {
    const late = vi.fn();
    const others = { status: vi.fn(), progress: vi.fn(), close: vi.fn() };
    const registration = deferred<() => void>();
    listenWith({ log: late, ...others });
    mocks.onUpdateLog.mockReturnValue(registration.promise);

    const { unmount } = render(
      <StoreProvider>
        <CloseProbe />
      </StoreProvider>,
    );
    unmount();
    // Henüz hiçbir kayıt sözü çözülmedi: hiçbir dinleyici kaldırılmadı.
    expect(late).not.toHaveBeenCalled();

    await act(async () => {
      registration.resolve(late);
    });
    // Geç çözülen (log) ve unmount'tan sonra çözülen diğerleri: her biri bir kez.
    expect(late).toHaveBeenCalledTimes(1);
    expect(others.status).toHaveBeenCalledTimes(1);
    expect(others.progress).toHaveBeenCalledTimes(1);
    expect(others.close).toHaveBeenCalledTimes(1);
  });

  it("temizlikten önce çözülen dinleyiciler unmount'ta birer kez kaldırılır", async () => {
    const un = { log: vi.fn(), status: vi.fn(), progress: vi.fn(), close: vi.fn() };
    listenWith(un);
    const { unmount } = render(
      <StoreProvider>
        <CloseProbe />
      </StoreProvider>,
    );
    // Kayıt sözlerinin çözülmesini bekle.
    await act(async () => {});
    for (const fn of Object.values(un)) expect(fn).not.toHaveBeenCalled();

    unmount();
    for (const fn of Object.values(un)) expect(fn).toHaveBeenCalledTimes(1);
  });

  it("close-requested diyalogu açar; Bekleyeceğim kapatır (D2)", async () => {
    listenWith({ log: vi.fn(), status: vi.fn(), progress: vi.fn(), close: vi.fn() });
    render(
      <StoreProvider>
        <CloseProbe />
      </StoreProvider>,
    );
    await act(async () => {});
    expect(screen.getByText("KAPALI")).toBeInTheDocument();

    // Arka ucun olayı taklit edilir: store'un kaydettiği geri çağırma çağrılır.
    const calls = mocks.onCloseRequested.mock.calls;
    const onCloseRequested = calls[calls.length - 1][0];
    act(() => {
      onCloseRequested();
    });
    expect(screen.getByText("AÇIK")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Bekleyeceğim" }));
    expect(screen.getByText("KAPALI")).toBeInTheDocument();
  });
});
```

Run: `npm test -- src/store.test.tsx 2>&1 | tail -25`
Expected: `Tests  3 failed (3)`. Düşme nedenleri: test 1 — geç çözülen dinleyici hiç kaldırılmıyor (`expected 1, received 0`); test 2 — `close` için kayıt yok; test 3 — `onCloseRequested` hiç çağrılmadı (`calls` boş).

- [ ] **Step 2: `api.ts` ve `store.tsx`'i güncelle; store testlerinin geçtiğini gör**

Önce `src/lib/api.ts` — iki ekleme. Dosyanın sonundaki `onUpdateProgress` fonksiyonunu çapa olarak kullan; şu bloğu:

```ts
export function onUpdateProgress(
  handler: (ev: UpdateProgressEvent) => void,
): Promise<UnlistenFn> {
  return listen<UpdateProgressEvent>("update-progress", (e) => handler(e.payload));
}
```

şununla değiştir (fonksiyon aynen kalır, arkasına yenisi eklenir):

```ts
export function onUpdateProgress(
  handler: (ev: UpdateProgressEvent) => void,
): Promise<UnlistenFn> {
  return listen<UpdateProgressEvent>("update-progress", (e) => handler(e.payload));
}

/** Arka uç, güncelleme sürerken pencere kapatılmak istenince yollar (yüksüz
 *  olay). Arayüz onay diyaloğunu açar (D2). */
export function onCloseRequested(handler: () => void): Promise<UnlistenFn> {
  return listen("close-requested", () => handler());
}
```

`src/lib/api.ts` — `api` nesnesinin sonu. Şu iki satırı:

```ts
  systemInfoLinux: () => invoke<SystemInfo>("system_info_linux"),
};
```

şununla değiştir:

```ts
  systemInfoLinux: () => invoke<SystemInfo>("system_info_linux"),

  // ─── Ortak ───────────────────────────────────────────────────────────────
  /** Kapatma onay diyaloğunun "Yine de çık" düğmesi; uygulamayı kapatır. */
  exitApp: () => invoke<void>("exit_app"),
};
```

Ardından `src/store.tsx` — altı ayrı blok (a–f). Hepsi Plan 1 sonrası koddaki halleriyle alıntılanır.

(a) Import satırını değiştir:

```ts
// önce
import { api, detectPlatform, onUpdateLog, onUpdateProgress, onUpdateStatus } from "./lib/api";
// sonra
import {
  api,
  detectPlatform,
  onCloseRequested,
  onUpdateLog,
  onUpdateProgress,
  onUpdateStatus,
} from "./lib/api";
```

(b) `Store` arayüzünde `// ─── Ortak ───` bölümü. Şu üç satırı:

```ts
  // ─── Ortak ───────────────────────────────────────────────────────────────
  logs: LogLine[];
  clearLogs: () => void;
```

şununla değiştir:

```ts
  // ─── Ortak ───────────────────────────────────────────────────────────────
  logs: LogLine[];
  clearLogs: () => void;

  /** Güncelleme sürerken pencere kapatılmak istendi (arka uç `close-requested`). */
  closeRequested: boolean;
  /** "Bekleyeceğim": diyalogu kapatır, güncelleme sürer. */
  dismissCloseRequest: () => void;
  /** "Yine de çık": `exit_app` çağırır. Başarısızsa diyalog kapatılır ve sebep günlüğe yazılır. */
  confirmCloseRequest: () => Promise<void>;
```

(c) State. Şu üç satırı:

```ts
  // Ortak state
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [upgrading, setUpgrading] = useState(false);
```

şununla değiştir:

```ts
  // Ortak state
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [upgrading, setUpgrading] = useState(false);
  // Güncelleme sürerken kapatma isteği geldi mi (onay diyaloğu açık mı).
  const [closeRequested, setCloseRequested] = useState(false);
```

(d) Eylemler. `pushLog` tanımını çapa olarak kullan; şu bloğu:

```ts
  const pushLog = useCallback((line: string, kind: LogLine["kind"]) => {
    setLogs((prev) => [...prev, { line, kind }]);
  }, []);
```

şununla değiştir (`pushLog` aynen kalır, arkasına iki eylem eklenir):

```ts
  const pushLog = useCallback((line: string, kind: LogLine["kind"]) => {
    setLogs((prev) => [...prev, { line, kind }]);
  }, []);

  const dismissCloseRequest = useCallback(() => setCloseRequested(false), []);

  const confirmCloseRequest = useCallback(async () => {
    try {
      await api.exitApp();
    } catch (e) {
      // Uygulama kapatılamadı: diyalog kapanır, sebep günlükte kalır.
      setCloseRequested(false);
      pushLog(`Uygulama kapatılamadı: ${errText(e)}`, "error");
    }
  }, [pushLog]);
```

(e) Dinleyici etkisi. `// update-log + update-status + update-progress dinleyicileri.` yorumuyla başlayan ve `}, [pushLog]);` satırıyla biten `useEffect` bloğunun tamamını (üç geri çağırma dahil) şununla değiştir. Çevre çapaları: bir önceki blok (d)'deki `confirmCloseRequest`, bir sonraki yorum `// Platform tespiti — uygulama açılışında bir kez.`

```ts
  // update-log + update-status + update-progress dinleyicileri. Log her iki
  // platformda ortak; status/progress yalnızca Windows winget güncellemesinde
  // (paket bazlı canlı durum) backend tarafından yayınlanır. close-requested:
  // güncelleme sürerken kapatma isteği (onay diyaloğu, D2).
  useEffect(() => {
    const unlisteners: Array<() => void> = [];
    // D4.1: temizlik koştuysa sonra çözülen kayıt hemen kaldırılır; önce
    // çözülenler dizide bekler ve temizlikte kaldırılır. StrictMode'un çift
    // kurulumunda ilk kopyanın dinleyicisi böylece geride kalmaz.
    let cancelled = false;
    const track = (registration: Promise<() => void>) => {
      registration
        .then((fn) => {
          if (cancelled) fn();
          else unlisteners.push(fn);
        })
        .catch(() => {});
    };

    track(
      onUpdateLog((line) => {
        setLogs((prev) => {
          // Ardışık ilerleme satırlarını (% / indirme çubuğu) tek satırda güncelle
          const last = prev[prev.length - 1];
          if (last && PROGRESS_RE.test(last.line) && PROGRESS_RE.test(line.line)) {
            return [...prev.slice(0, -1), line];
          }
          return prev.length > 800 ? [...prev.slice(-600), line] : [...prev, line];
        });
      }),
    );

    track(
      onUpdateStatus((ev) => {
        setPkgRun((prev) => ({
          ...prev,
          [ev.id]: { status: ev.status, message: ev.message, percent: prev[ev.id]?.percent },
        }));
        if (ev.status === "success") {
          countsRef.current.success += 1;
          const pkg = wingetRef.current?.find((p) => p.id === ev.id);
          setCompleted((prev) => [
            ...prev,
            {
              id: ev.id,
              name: pkg?.name ?? ev.id,
              from: pkg?.version ?? "",
              to: pkg?.available ?? "",
              at: Date.now(),
            },
          ]);
          if (/nvidia/i.test(ev.id) && nvidiaOpenRef.current) {
            api
              .launchNvidiaApp()
              .then(() => pushLog("🚀 NVIDIA App açıldı.", "info"))
              .catch((e) => pushLog(`NVIDIA App açılamadı: ${errText(e)}`, "error"));
          }
        } else if (ev.status === "failed") {
          countsRef.current.failed += 1;
        } else if (ev.status === "cancelled") {
          countsRef.current.cancelled += 1;
        } else if (ev.status === "skipped") {
          countsRef.current.skipped += 1;
        }
      }),
    );

    track(
      onUpdateProgress((ev) => {
        setPkgRun((prev) => {
          const cur = prev[ev.id] ?? { status: "running" as const };
          return { ...prev, [ev.id]: { ...cur, percent: ev.percent } };
        });
      }),
    );

    track(onCloseRequested(() => setCloseRequested(true)));

    return () => {
      cancelled = true;
      unlisteners.forEach((fn) => fn());
    };
  }, [pushLog]);
```

Üç mevcut geri çağırmanın gövdeleri değişmedi; değişen yalnız `track(...)` sarmalayıcısı, `cancelled`/`track` tanımları ve temizlik.

(f) Provider değeri. Şu üç satırı:

```ts
        logs,
        clearLogs,
        upgrading,
```

şununla değiştir:

```ts
        logs,
        clearLogs,
        closeRequested,
        dismissCloseRequest,
        confirmCloseRequest,
        upgrading,
```

Run: `npm test -- src/store.test.tsx 2>&1 | tail -12`
Expected: `Tests  3 passed (3)`; uyarı yok.

- [ ] **Step 3: `useEscape`'i ekle; RED — diyalog testleri**

`src/lib/useEscape.ts` (yeni):

```ts
import { useEffect } from "react";

/**
 * `active` iken belgede basılan Esc, `onClose`'u çağırır. Diyalogların ve
 * açılır menülerin ortak kapatma kısayolu (D5.6). Dinleyici temizlikte kaldırılır.
 * Erken dönüşü olan bileşenlerde kancayı return'den önce çağır.
 */
export function useEscape(active: boolean, onClose: () => void) {
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, onClose]);
}
```

`src/components/CloseRequestDialog.test.tsx` (yeni). Store mock'lanır; `useEscape` gerçek çalışır (belgeye gerçek `keydown` yollanır).

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CloseRequestDialog } from "./CloseRequestDialog";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

/** CloseRequestDialog'un okuduğu store alanları. */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    closeRequested: false,
    dismissCloseRequest: vi.fn(),
    confirmCloseRequest: vi.fn(),
    ...patch,
  };
}

describe("CloseRequestDialog", () => {
  it("odak varsayılan seçenek olan Bekleyeceğim düğmesindedir", () => {
    setState({ closeRequested: true });
    render(<CloseRequestDialog />);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Güncelleme sürüyor" })).toBeInTheDocument();
    expect(screen.getByText("Şimdi çıkarsanız yarım kalabilir.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bekleyeceğim" })).toHaveFocus();
  });

  it("Bekleyeceğim yalnız kapatmayı çağırır; onayı çağırmaz", () => {
    const dismiss = vi.fn();
    const confirm = vi.fn();
    setState({ closeRequested: true, dismissCloseRequest: dismiss, confirmCloseRequest: confirm });
    render(<CloseRequestDialog />);
    fireEvent.click(screen.getByRole("button", { name: "Bekleyeceğim" }));
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("Yine de çık onayı bir kez çağırır", () => {
    const confirm = vi.fn();
    setState({ closeRequested: true, confirmCloseRequest: confirm });
    render(<CloseRequestDialog />);
    fireEvent.click(screen.getByRole("button", { name: "Yine de çık" }));
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("Esc, Bekleyeceğim ile aynı şeyi yapar", () => {
    const dismiss = vi.fn();
    setState({ closeRequested: true, dismissCloseRequest: dismiss });
    render(<CloseRequestDialog />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(dismiss).toHaveBeenCalledTimes(1);
  });
});
```

Run: `npm test -- src/components/CloseRequestDialog.test.tsx 2>&1 | tail -15`
Expected: `FAIL  src/components/CloseRequestDialog.test.tsx` — `Failed to load url ./CloseRequestDialog … Does the file exist?` (sürüme göre `Cannot find module './CloseRequestDialog'`); `Test Files  1 failed (1)`.

- [ ] **Step 4: Diyalogu yaz ve `AppShell`'e bağla; testlerin geçtiğini gör**

`src/components/CloseRequestDialog.tsx` (yeni):

```tsx
import { useStore } from "../store";
import { useEscape } from "../lib/useEscape";
import { Button } from "./ui";

/**
 * Güncelleme sürerken pencere kapatılmak istenince arka uç pencereyi açık
 * tutar ve `close-requested` yollar; bu diyalog onay sorar (D2). Varsayılan
 * seçenek beklemektir: odak "Bekleyeceğim" düğmesindedir, Esc de onu seçer.
 */
export function CloseRequestDialog() {
  const { closeRequested, dismissCloseRequest, confirmCloseRequest } = useStore();
  // Kancalar erken dönüşten önce çağrılır.
  useEscape(closeRequested, dismissCloseRequest);

  if (!closeRequested) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="close-request-title"
        aria-describedby="close-request-body"
        className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl"
      >
        <h2 id="close-request-title" className="text-lg font-semibold text-white">
          Güncelleme sürüyor
        </h2>
        <p id="close-request-body" className="mt-2 text-sm text-slate-400">
          Şimdi çıkarsanız yarım kalabilir.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => void confirmCloseRequest()}>
            Yine de çık
          </Button>
          <Button autoFocus onClick={dismissCloseRequest}>
            Bekleyeceğim
          </Button>
        </div>
      </div>
    </div>
  );
}
```

`src/App.tsx` — iki değişiklik. Import: `import { Sidebar } from "./components/Sidebar";` satırından sonra ekle:

```tsx
import { CloseRequestDialog } from "./components/CloseRequestDialog";
```

`AppShell`'in dönüşünün sonu. Şu bloğu:

```tsx
            {/* Ortak */}
            {view === "log" && <LogView />}
          </div>
        </main>
      </div>
    </div>
  );
}
```

şununla değiştir:

```tsx
            {/* Ortak */}
            {view === "log" && <LogView />}
          </div>
        </main>
      </div>
      {/* Güncelleme sürerken kapatma isteği gelirse onay sorar (D2). */}
      <CloseRequestDialog />
    </div>
  );
}
```

Run: `npm test -- src/components/CloseRequestDialog.test.tsx 2>&1 | tail -12`
Expected: `Tests  4 passed (4)`; uyarı yok.

- [ ] **Step 5: Tüm testleri koş ve derle**

Run: `npm test 2>&1 | tail -10`
Expected: `Test Files  5 passed (5)`, `Tests  19 passed (19)`; uyarı yok.

Run: `npm run build 2>&1 | tail -8`
Expected: `tsc` hata ve uyarı satırı yok; `✓ built in` satırı.

- [ ] **Step 6: Commit**

```bash
git add src/lib/useEscape.ts src/components/CloseRequestDialog.tsx src/components/CloseRequestDialog.test.tsx src/lib/api.ts src/store.tsx src/App.tsx src/store.test.tsx
git commit -m "fix(store): gec cozumlenen dinleyiciler hemen kaldirilir; kapatma onay diyalogu"
```

Run: `git log --oneline -1`
Expected: `<kısa sha> fix(store): gec cozumlenen dinleyiciler hemen kaldirilir; kapatma onay diyalogu`.

---

### Task 5: Dürüst tarama durumu (D5.1 arayüz, D5.2, D5.3, D5.5)

**Files:**
- Create: `src/lib/scanStatus.ts`
- Modify: `src/components/Dashboard.tsx` (dosyanın tamamı), `src/components/AptView.tsx`, `src/components/WingetView.tsx`, `src/components/SnapView.tsx`, `src/components/LinuxApplicationsView.tsx`
- Create: `src/lib/scanStatus.test.ts`, `src/components/Dashboard.test.tsx`, `src/components/AptView.test.tsx`, `src/components/WingetView.test.tsx`, `src/components/SnapView.test.tsx`, `src/components/LinuxApplicationsView.test.tsx`

**Interfaces:**
- Consumes: Dashboard'un okuduğu tarama alanları — Windows: `winget`, `wingetLoading`, `wingetError`, `wu`, `wuLoading`, `wuError`; Linux: `apt`, `aptLoading`, `aptError`, `linuxApps`, `linuxAppsLoading`, `linuxAppsError`, `snap`, `snapLoading`, `snapError`, `npm`, `npmLoading`, `npmError`. (Dashboard bugüne dek `*Error` ve `wuLoading` alanlarını okumuyordu; yalnız görünüm listeleri kendi hata alanlarını okuyordu. Tam alan listesi `Dashboard.test.tsx`'in açıklamasındadır.)
- Produces (`src/lib/scanStatus.ts`, hepsi saf):

  ```ts
  export interface SourceScan { count: number | null; loading: boolean; error: string | null }
  export type ScanState = "loading" | "failed" | "unscanned" | "pending" | "empty";
  export type CardTone = "error" | "warn" | "ok" | "neutral";
  export interface Headline { fresh: boolean; text: string }
  export function scanState(s: SourceScan): ScanState
  export function countLabel(state: ScanState, count: number | null): string
  export function cardTone(state: ScanState): CardTone
  export function headline(states: ScanState[], updatable: number): Headline
  ```

  - `scanState` öncelik sırası: `loading` → `failed` → `unscanned` (`count === null`) → `pending` (`count > 0`) → `empty`.
  - `countLabel`: `loading` → `"…"`, `failed` → `"Taranamadı"`, `unscanned` → `"—"`, aksi halde sayı.
  - `cardTone`: `failed` → `"error"`, `pending` → `"warn"`, `empty` → `"ok"`, diğerleri `"neutral"`.
  - `headline`: bir kaynak bile taranıyorsa `"Güncellemeler taranıyor…"`; tüm kaynaklar `empty` ise `{ fresh: true, text: "Sistem güncel görünüyor." }`; aksi halde sırayla `"<n> kaynak taranamadı."`, `"<n> kaynak henüz taranmadı."`, `"<n> bekleyen güncelleme bulundu."` parçalarından geçerli olanlar boşlukla birleştirilir (`fresh: false`). `updatable` = "Tümünü Güncelle"nin kapsadığı paket sayısı.
- UI sonucu: Windows başlık toplamı yalnız winget; Linux başlık toplamı apt + snap + npm (Uygulamalar ayrı sayılmaz); "Güncel" rozeti yalnız `headline.fresh && !upgrading`; `StatCard` için `"error"` tonu; "Son çalıştırma" kartında `"<n> atlandı"` rozeti; dört görünümde liste kartında "Taranamadı" dalı; `AptView` güvenlik kartı `secCount > 0` iken gösterilir.
- Beklenen frontend test sayısı görev sonunda: **40** (+21: `scanStatus` 8, `Dashboard` 8, `WingetView` 1, `AptView` 2, `SnapView` 1, `LinuxApplicationsView` 1).

- [ ] **Step 1: RED — `scanStatus` birim testleri**

`src/lib/scanStatus.test.ts` (yeni):

```ts
import { describe, expect, it } from "vitest";
import { cardTone, countLabel, headline, scanState } from "./scanStatus";

describe("scanState", () => {
  it("öncelik sırası: loading, failed, unscanned, pending, empty", () => {
    expect(scanState({ count: null, loading: true, error: "hata" })).toBe("loading");
    expect(scanState({ count: 0, loading: false, error: "hata" })).toBe("failed");
    expect(scanState({ count: null, loading: false, error: null })).toBe("unscanned");
    expect(scanState({ count: 2, loading: false, error: null })).toBe("pending");
    expect(scanState({ count: 0, loading: false, error: null })).toBe("empty");
  });
});

describe("countLabel", () => {
  it("her durum için kart değeri", () => {
    expect(countLabel("loading", 3)).toBe("…");
    expect(countLabel("failed", 3)).toBe("Taranamadı");
    expect(countLabel("unscanned", null)).toBe("—");
    expect(countLabel("pending", 3)).toBe("3");
    expect(countLabel("empty", 0)).toBe("0");
    // Sayı yoksa asla "null" yazılmaz.
    expect(countLabel("pending", null)).toBe("—");
  });
});

describe("cardTone", () => {
  it("her durum için kart tonu", () => {
    expect(cardTone("loading")).toBe("neutral");
    expect(cardTone("failed")).toBe("error");
    expect(cardTone("unscanned")).toBe("neutral");
    expect(cardTone("pending")).toBe("warn");
    expect(cardTone("empty")).toBe("ok");
  });
});

describe("headline", () => {
  it("taranan kaynak varken tek mesaj: Güncellemeler taranıyor…", () => {
    expect(headline(["loading", "failed", "empty"], 0)).toEqual({
      fresh: false,
      text: "Güncellemeler taranıyor…",
    });
  });

  it("tüm kaynaklar boşsa sistem güncel (fresh)", () => {
    expect(headline(["empty", "empty"], 0)).toEqual({ fresh: true, text: "Sistem güncel görünüyor." });
  });

  it("taranamayan kaynaklar sayılır; güncel denmez", () => {
    expect(headline(["failed", "pending", "failed"], 2)).toEqual({
      fresh: false,
      text: "2 kaynak taranamadı. 2 bekleyen güncelleme bulundu.",
    });
  });

  it("henüz taranmamış kaynaklar taranamayanlardan sonra anılır", () => {
    expect(headline(["unscanned", "failed", "empty"], 0)).toEqual({
      fresh: false,
      text: "1 kaynak taranamadı. 1 kaynak henüz taranmadı.",
    });
  });

  it("bekleyen güncelleme sayısı yalnız kapsanan paketleri gösterir", () => {
    expect(headline(["pending", "empty"], 2)).toEqual({
      fresh: false,
      text: "2 bekleyen güncelleme bulundu.",
    });
    // Tutarlı olmayan bir anlık görüntüde (kapsanan paket yok) mesaj boş kalmaz.
    expect(headline(["pending", "empty"], 0)).toEqual({ fresh: false, text: "Tarama tamamlandı." });
  });
});
```

Run: `npm test -- src/lib/scanStatus.test.ts 2>&1 | tail -15`
Expected: `FAIL  src/lib/scanStatus.test.ts` — `Failed to load url ./scanStatus … Does the file exist?`; `Test Files  1 failed (1)`.

- [ ] **Step 2: `scanStatus.ts`'i yaz**

`src/lib/scanStatus.ts` (yeni):

```ts
/** Tek kaynağın tarama durumu. `count === null`: henüz hiç sonuç yok (taranmadı). */
export interface SourceScan {
  count: number | null;
  loading: boolean;
  error: string | null;
}

/** Tarama durumları. Öncelik sırası: loading, failed, unscanned, pending, empty. */
export type ScanState = "loading" | "failed" | "unscanned" | "pending" | "empty";

/** Kart tonu. `error` (gül) başarısız tarama içindir. */
export type CardTone = "error" | "warn" | "ok" | "neutral";

/** Başlık cümlesi ve "Güncel" rozetinin gösterilip gösterilmeyeceği. */
export interface Headline {
  /** Yalnız her kaynak başarıyla tarandıysa ve bekleyen güncelleme yoksa true. */
  fresh: boolean;
  text: string;
}

export function scanState(s: SourceScan): ScanState {
  if (s.loading) return "loading";
  if (s.error) return "failed";
  if (s.count === null) return "unscanned";
  return s.count > 0 ? "pending" : "empty";
}

/** Kartta gösterilecek değer. Hata hiçbir zaman sayı ya da "güncel" gibi gizlenmez. */
export function countLabel(state: ScanState, count: number | null): string {
  if (state === "loading") return "…";
  if (state === "failed") return "Taranamadı";
  if (state === "unscanned" || count === null) return "—";
  return String(count);
}

export function cardTone(state: ScanState): CardTone {
  switch (state) {
    case "failed":
      return "error";
    case "pending":
      return "warn";
    case "empty":
      return "ok";
    default:
      return "neutral";
  }
}

/**
 * Genel Bakış başlığı. Dürüstlük kuralı (D5.2): "güncel" denmesi için her kaynağın
 * başarılı ve boş taraması gerekir; hatalı ve taranmamış kaynaklar adediyle anılır.
 * `updatable`, "Tümünü Güncelle"nin kapsadığı paket sayısıdır.
 */
export function headline(states: ScanState[], updatable: number): Headline {
  if (states.includes("loading")) return { fresh: false, text: "Güncellemeler taranıyor…" };

  if (states.length > 0 && states.every((s) => s === "empty")) {
    return { fresh: true, text: "Sistem güncel görünüyor." };
  }

  const parts: string[] = [];
  const failed = states.filter((s) => s === "failed").length;
  const unscanned = states.filter((s) => s === "unscanned").length;
  if (failed > 0) parts.push(`${failed} kaynak taranamadı.`);
  if (unscanned > 0) parts.push(`${unscanned} kaynak henüz taranmadı.`);
  if (updatable > 0) parts.push(`${updatable} bekleyen güncelleme bulundu.`);
  // Tutarlı olmayan bir anlık görüntüde (kapsanan paket yok) mesaj boş kalmaz.
  return { fresh: false, text: parts.length ? parts.join(" ") : "Tarama tamamlandı." };
}
```

Run: `npm test -- src/lib/scanStatus.test.ts 2>&1 | tail -12`
Expected: `Tests  8 passed (8)`.

- [ ] **Step 3: RED — Dashboard testleri**

`src/components/Dashboard.test.tsx` (yeni):

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  AptPackage,
  LinuxApplicationUpdate,
  RunSummary,
  SnapPackage,
  WingetPackage,
  WindowsUpdateItem,
} from "../types";
import { Dashboard } from "./Dashboard";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

const aptPkg = (name: string): AptPackage => ({
  name,
  current: "1",
  available: "2",
  origin: "jammy",
  security: false,
});

const snapPkg: SnapPackage = { name: "firefox", publisher: "mozilla", current: "", available: "1" };

const app = (name: string): LinuxApplicationUpdate => ({
  name,
  packageName: name,
  current: "1",
  available: "2",
  origin: "jammy",
  security: false,
  source: "apt",
  desktopId: `${name}.desktop`,
  iconName: name,
  iconPath: "",
  summary: "",
  categories: [],
});

const wingetPkg = (id: string): WingetPackage => ({
  name: id,
  id,
  version: "1",
  available: "2",
  source: "winget",
  iconPath: "lucide:package",
});

const wuItem = (kb: string): WindowsUpdateItem => ({
  title: `Güncelleştirme ${kb}`,
  kb,
  sizeMb: 0,
  severity: "",
  mandatory: false,
});

/**
 * Dashboard'un okuduğu store alanları.
 * Dashboard (Windows dalı): platform, winget, wingetLoading, wingetError, wu, wuLoading,
 *   wuError, gpus, sys, upgrading, upgrade, wingetVer, lastRun, pkgRun.
 * LinuxDashboard: apt, aptLoading, aptError, aptSec, linuxApps, linuxAppsLoading,
 *   linuxAppsError, snap, snapLoading, snapError, npm, npmLoading, npmError, sys,
 *   upgrading, upgradeAllLinux.
 * CancelButton (yalnız Windows dalında çizilir): upgrading, cancelling, cancel, killWinget.
 */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    platform: "linux",
    // Windows dalı + CancelButton
    winget: [],
    wingetLoading: false,
    wingetError: null,
    wu: [],
    wuLoading: false,
    wuError: null,
    gpus: [],
    sys: null,
    upgrading: false,
    upgrade: vi.fn(),
    wingetVer: null,
    lastRun: null,
    pkgRun: {},
    cancelling: false,
    cancel: vi.fn(),
    killWinget: vi.fn(),
    // LinuxDashboard
    apt: [],
    aptLoading: false,
    aptError: null,
    aptSec: null,
    linuxApps: [],
    linuxAppsLoading: false,
    linuxAppsError: null,
    snap: [],
    snapLoading: false,
    snapError: null,
    npm: [],
    npmLoading: false,
    npmError: null,
    upgradeAllLinux: vi.fn(),
    ...patch,
  };
}

const renderDashboard = () => render(<Dashboard onNavigate={() => {}} />);

describe("Dashboard — Linux (D5.2)", () => {
  it("tüm kaynaklar boşsa Güncel rozeti ve Sistem güncel görünür mesajı", () => {
    setState();
    renderDashboard();
    expect(screen.getByText("Güncel")).toBeInTheDocument();
    expect(screen.getByText("Sistem güncel görünüyor.")).toBeInTheDocument();
  });

  it("apt taranamazsa Güncel denmez; başlık ve kart taranamadı der", () => {
    setState({ apt: null, aptError: "apt: kilitli" });
    renderDashboard();
    expect(screen.queryByText("Güncel")).toBeNull();
    expect(screen.getByText("1 kaynak taranamadı.")).toBeInTheDocument();
    const aptCard = screen.getByText("Taranamadı").closest(".rounded-2xl");
    expect(aptCard).toHaveClass("border-rose-500/30");
  });

  it("Uygulamalar henüz taranmadıysa Güncel denmez", () => {
    setState({ linuxApps: null });
    renderDashboard();
    expect(screen.queryByText("Güncel")).toBeNull();
    expect(screen.getByText("1 kaynak henüz taranmadı.")).toBeInTheDocument();
  });

  it("başlıktaki toplam Uygulamalar'ı ayrı saymaz", () => {
    setState({ linuxApps: [app("chrome"), app("code")], apt: [aptPkg("curl")], snap: [snapPkg] });
    renderDashboard();
    expect(screen.getByText(/^2 bekleyen güncelleme bulundu/)).toBeInTheDocument();
    expect(screen.queryByText(/^4 bekleyen/)).toBeNull();
  });

  it("Uygulamalar kartı Sistem Paketleri'nin alt kümesi olduğunu söyler", () => {
    setState();
    renderDashboard();
    expect(screen.getByText(/Sistem Paketleri'nin bir alt kümesi/)).toBeInTheDocument();
  });
});

describe("Dashboard — Windows (D5.2, D5.3)", () => {
  it("başlıktaki toplam yalnız winget paketlerini sayar; Windows Update sayılmaz", () => {
    setState({
      platform: "windows",
      winget: [wingetPkg("Git.Git"), wingetPkg("VideoLAN.VLC")],
      wu: [wuItem("KB1"), wuItem("KB2"), wuItem("KB3")],
    });
    renderDashboard();
    expect(screen.getByText("2 bekleyen güncelleme bulundu.")).toBeInTheDocument();
    expect(screen.queryByText(/^5 bekleyen/)).toBeNull();
  });

  it("Windows Update henüz taranmadıysa Güncel denmez", () => {
    setState({ platform: "windows", wu: null });
    renderDashboard();
    expect(screen.queryByText("Güncel")).toBeNull();
    expect(screen.getByText("1 kaynak henüz taranmadı.")).toBeInTheDocument();
    expect(screen.getByText("Tara")).toBeInTheDocument();
  });

  it("Son çalıştırma kartı atlananları rozetle gösterir; işlem yapılmadı yazmaz", () => {
    const lastRun: RunSummary = { success: 0, failed: 0, cancelled: 0, skipped: 2, finishedAt: 1 };
    setState({ platform: "windows", lastRun });
    renderDashboard();
    expect(screen.getByText("2 atlandı")).toBeInTheDocument();
    expect(screen.queryByText("işlem yapılmadı")).toBeNull();
  });
});
```

Run: `npm test -- src/components/Dashboard.test.tsx 2>&1 | tail -40`
Expected: `Tests  6 failed | 2 passed (8)`. Geçen iki test mevcut doğru davranışı sabitler ("tüm kaynaklar boşsa…" ve "başlıktaki toplam Uygulamalar'ı ayrı saymaz"). Düşenler: apt hatasında ve Uygulamalar taranmamışken "Güncel" gösteriliyor; Uygulamalar ipucu alt kümeden bahsetmiyor; Windows toplamı 5; "atlandı" rozeti yok ve "işlem yapılmadı" yazıyor.

- [ ] **Step 4: `Dashboard.tsx`'i dürüst duruma geçir**

`src/components/Dashboard.tsx` dosyasının tamamını şununla değiştir (Görev 3'ün `<HeroGlow />` değişikliği içeridedir):

```tsx
import {
  Package,
  MonitorCog,
  Cpu,
  ArrowRight,
  Zap,
  CheckCircle2,
  RefreshCw,
  HardDrive,
  Boxes,
  Globe,
  ShieldAlert,
  AppWindow,
} from "lucide-react";
import { useStore } from "../store";
import { nvidiaFriendlyVersion } from "../lib/api";
import { cardTone, countLabel, headline, scanState, type CardTone } from "../lib/scanStatus";
import { Badge, Button, Card, HeroGlow } from "./ui";
import { CancelButton } from "./RunControls";
import type { ViewId } from "../types";

function StatCard({
  icon,
  title,
  value,
  hint,
  tone,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  value: string;
  hint: string;
  tone: CardTone;
  onClick?: () => void;
}) {
  // "error" tonu: başarısız tarama — gül çerçeve ve gül renkli değer (D5.2).
  const ring =
    tone === "error"
      ? "border-rose-500/30"
      : tone === "warn"
        ? "border-amber-500/30"
        : tone === "ok"
          ? "border-emerald-500/30"
          : "border-slate-800/80";
  return (
    <Card className={`group cursor-pointer p-5 transition-colors hover:bg-slate-900/80 ${ring}`}>
      <button onClick={onClick} className="w-full text-left">
        <div className="mb-3 flex items-center justify-between">
          <div className="rounded-xl bg-slate-800/70 p-2.5 text-slate-300">{icon}</div>
          <ArrowRight
            size={16}
            className="text-slate-600 transition-transform group-hover:translate-x-1 group-hover:text-slate-400"
          />
        </div>
        <p
          className={
            tone === "error"
              ? "text-2xl font-semibold text-rose-300"
              : "text-2xl font-semibold text-white"
          }
        >
          {value}
        </p>
        <p className="mt-0.5 text-sm text-slate-400">{title}</p>
        <p className="mt-2 text-xs text-slate-500">{hint}</p>
      </button>
    </Card>
  );
}

export function Dashboard({ onNavigate }: { onNavigate: (v: ViewId) => void }) {
  const {
    platform,
    winget,
    wingetLoading,
    wingetError,
    wu,
    wuLoading,
    wuError,
    gpus,
    sys,
    upgrading,
    upgrade,
    wingetVer,
    lastRun,
    pkgRun,
  } = useStore();

  if (platform === "linux") {
    return <LinuxDashboard onNavigate={onNavigate} />;
  }

  // ─── Windows (v0.2.0: paket bazlı canlı durum + iptal) ─────────────────────
  const runningId = Object.entries(pkgRun).find(([, st]) => st.status === "running")?.[0];
  const runningPct = runningId ? pkgRun[runningId]?.percent : undefined;

  const wingetCount = winget?.length ?? null;
  const wuCount = wu?.length ?? null;
  const wingetScan = scanState({ count: wingetCount, loading: wingetLoading, error: wingetError });
  const wuScan = scanState({ count: wuCount, loading: wuLoading, error: wuError });
  // Başlıktaki toplam yalnız "Tümünü Güncelle"nin kapsadığı paketleri sayar:
  // winget. Windows Update bu düğmeyle güncellenmez, toplama girmez (D5.2).
  const head = headline([wingetScan, wuScan], wingetCount ?? 0);
  const nvidia = gpus.find((g) => /nvidia/i.test(g.name));

  return (
    <div className="space-y-6">
      <Card className="relative overflow-hidden p-6">
        <HeroGlow />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-white">
              Merhaba 👋 {sys ? sys.computerName : ""}
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              {upgrading && runningId
                ? `Güncelleniyor: ${runningId}${runningPct !== undefined ? ` (%${runningPct})` : ""}`
                : head.text}
            </p>
            {wingetVer && <p className="mt-1 text-xs text-slate-500">winget {wingetVer}</p>}
          </div>
          <div className="flex items-center gap-3">
            {/* "Güncel" yalnız her kaynak başarıyla tarandıysa ve bekleyen güncelleme
                yoksa (head.fresh); güncelleme sürerken asla. */}
            {head.fresh && !upgrading && (
              <Badge tone="green">
                <CheckCircle2 size={13} className="mr-1" /> Güncel
              </Badge>
            )}
            <CancelButton />
            <Button
              busy={upgrading}
              disabled={wingetLoading || (wingetCount ?? 0) === 0}
              onClick={() => upgrade([])}
            >
              <Zap size={15} />
              Tümünü Güncelle
            </Button>
          </div>
        </div>
      </Card>

      {lastRun && !upgrading && (
        <Card className="flex flex-wrap items-center gap-3 p-4 text-sm">
          <span className="font-medium text-slate-200">Son çalıştırma:</span>
          {lastRun.success > 0 && <Badge tone="green">{lastRun.success} güncellendi</Badge>}
          {lastRun.failed > 0 && <Badge tone="rose">{lastRun.failed} başarısız</Badge>}
          {lastRun.cancelled > 0 && (
            <Badge tone="amber">{lastRun.cancelled} iptal edildi</Badge>
          )}
          {/* D5.3: yalnız atlama olduysa "işlem yapılmadı" denmez. */}
          {lastRun.skipped > 0 && <Badge tone="amber">{lastRun.skipped} atlandı</Badge>}
          {lastRun.success === 0 &&
            lastRun.failed === 0 &&
            lastRun.cancelled === 0 &&
            lastRun.skipped === 0 && (
              <span className="text-slate-400">işlem yapılmadı</span>
            )}
          <button
            onClick={() => onNavigate("winget")}
            className="ml-auto text-xs text-indigo-400 hover:text-indigo-300"
          >
            Ayrıntılar →
          </button>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          icon={<Package size={18} />}
          title="Uygulama güncellemesi"
          value={countLabel(wingetScan, wingetCount)}
          hint="winget kaynaklı paketler"
          tone={cardTone(wingetScan)}
          onClick={() => onNavigate("winget")}
        />
        <StatCard
          icon={<MonitorCog size={18} />}
          title="Windows güncellemesi"
          value={wuScan === "unscanned" ? "Tara" : countLabel(wuScan, wuCount)}
          hint="Microsoft Update kataloğu"
          tone={cardTone(wuScan)}
          onClick={() => onNavigate("windows-update")}
        />
        <StatCard
          icon={<Cpu size={18} />}
          title="GPU sürücüsü"
          value={
            nvidia
              ? (nvidiaFriendlyVersion(nvidia.driverVersion) ?? nvidia.driverVersion)
              : gpus[0]
                ? gpus[0].driverVersion
                : "—"
          }
          hint={nvidia?.name ?? gpus[0]?.name ?? "Ekran kartı bilgisi"}
          tone="neutral"
          onClick={() => onNavigate("drivers")}
        />
      </div>

      {winget && winget.length > 0 && (
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-200">
              Bekleyen uygulama güncellemeleri
            </h2>
            <Button
              variant="ghost"
              className="!px-3 !py-1.5 text-xs"
              onClick={() => onNavigate("winget")}
            >
              Tümünü gör <ArrowRight size={13} />
            </Button>
          </div>
          <ul className="divide-y divide-slate-800/70">
            {winget.slice(0, 5).map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-4 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm text-slate-200">{p.name}</p>
                  <p className="truncate text-xs text-slate-500">{p.id}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-xs">
                  <span className="text-slate-500">{p.version}</span>
                  <RefreshCw size={11} className="text-slate-600" />
                  <span className="font-medium text-emerald-400">{p.available}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

// ─── Linux Dashboard ─────────────────────────────────────────────────────────

function LinuxDashboard({ onNavigate }: { onNavigate: (v: ViewId) => void }) {
  const {
    apt,
    aptLoading,
    aptError,
    aptSec,
    linuxApps,
    linuxAppsLoading,
    linuxAppsError,
    snap,
    snapLoading,
    snapError,
    npm,
    npmLoading,
    npmError,
    sys,
    upgrading,
    upgradeAllLinux,
  } = useStore();

  const appCount = linuxApps?.length ?? null;
  const aptCount = apt?.length ?? null;
  const snapCount = snap?.length ?? null;
  const npmCount = npm?.length ?? null;
  const appsScan = scanState({
    count: appCount,
    loading: linuxAppsLoading,
    error: linuxAppsError,
  });
  const aptScan = scanState({ count: aptCount, loading: aptLoading, error: aptError });
  const snapScan = scanState({ count: snapCount, loading: snapLoading, error: snapError });
  const npmScan = scanState({ count: npmCount, loading: npmLoading, error: npmError });
  // Başlıktaki toplam yalnız "Tümünü Güncelle"nin kapsadığı paketleri sayar.
  // Uygulamalar, Sistem Paketleri'nin alt kümesidir; toplamda ayrı sayılmaz (D5.2).
  const updatable = (aptCount ?? 0) + (snapCount ?? 0) + (npmCount ?? 0);
  const coveredLoading =
    aptScan === "loading" || snapScan === "loading" || npmScan === "loading";
  const head = headline([appsScan, aptScan, snapScan, npmScan], updatable);
  const secCount = aptSec?.security ?? apt?.filter((p) => p.security).length ?? 0;

  return (
    <div className="space-y-6">
      <Card className="relative overflow-hidden p-6">
        <HeroGlow />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-white">
              Merhaba 👋 {sys ? sys.computerName : ""}
            </h1>
            <p className="mt-1 text-sm text-slate-400">{head.text}</p>
            {sys && <p className="mt-1 text-xs text-slate-500">{sys.osName}</p>}
          </div>
          <div className="flex items-center gap-3">
            {/* "Güncel" yalnız dört kaynağın hepsi başarıyla tarandıysa ve boşsa. */}
            {head.fresh && !upgrading && (
              <Badge tone="green">
                <CheckCircle2 size={13} className="mr-1" /> Güncel
              </Badge>
            )}
            <Button
              busy={upgrading}
              disabled={coveredLoading || updatable === 0}
              onClick={() => upgradeAllLinux()}
            >
              <Zap size={15} />
              Tümünü Güncelle
            </Button>
          </div>
        </div>
      </Card>

      {/* Güvenlik özeti — bekleyen security update varsa öne çıkar */}
      {secCount > 0 && !aptLoading && (
        <Card className="flex items-center gap-3 border-rose-500/30 p-4">
          <div className="rounded-xl bg-rose-500/15 p-2.5 text-rose-300">
            <ShieldAlert size={20} />
          </div>
          <div className="text-sm">
            <p className="font-medium text-rose-200">{secCount} güvenlik güncellemesi bekliyor</p>
            <p className="mt-0.5 text-rose-300/70">
              Güvenlik güncellemeleri öncelikli olarak uygulanması önerilir.
            </p>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          icon={<AppWindow size={18} />}
          title="Uygulama güncellemesi"
          value={countLabel(appsScan, appCount)}
          hint="Sistem Paketleri'nin bir alt kümesi; apt ile güncellenir, toplamda ayrı sayılmaz"
          tone={cardTone(appsScan)}
          onClick={() => onNavigate("linux-apps")}
        />
        <StatCard
          icon={<HardDrive size={18} />}
          title="Sistem paketi (apt)"
          value={countLabel(aptScan, aptCount)}
          hint={secCount > 0 ? `${secCount} güvenlik güncellemesi` : "apt kaynaklı paketler"}
          tone={cardTone(aptScan)}
          onClick={() => onNavigate("apt")}
        />
        <StatCard
          icon={<Boxes size={18} />}
          title="Snap paketi"
          value={countLabel(snapScan, snapCount)}
          hint="snap refresh ile yenilenebilir"
          tone={cardTone(snapScan)}
          onClick={() => onNavigate("snap")}
        />
        <StatCard
          icon={<Globe size={18} />}
          title="npm global paketi"
          value={countLabel(npmScan, npmCount)}
          hint="kullanıcı yetkisiyle güncellenir"
          tone={cardTone(npmScan)}
          onClick={() => onNavigate("npm")}
        />
      </div>

      {linuxApps && linuxApps.length > 0 && (
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-200">
              Bekleyen uygulama güncellemeleri
            </h2>
            <Button
              variant="ghost"
              className="!px-3 !py-1.5 text-xs"
              onClick={() => onNavigate("linux-apps")}
            >
              Tümünü gör <ArrowRight size={13} />
            </Button>
          </div>
          <ul className="divide-y divide-slate-800/70">
            {linuxApps.slice(0, 5).map((app) => (
              <li key={app.packageName} className="flex items-center justify-between gap-4 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm text-slate-200">{app.name}</p>
                  <p className="truncate text-xs text-slate-500">{app.packageName}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-xs">
                  <span className="text-slate-500">{app.current || "—"}</span>
                  <RefreshCw size={11} className="text-slate-600" />
                  <span className="font-medium text-emerald-400">{app.available}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {apt && apt.length > 0 && (
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-200">
              Bekleyen sistem paketleri
            </h2>
            <Button
              variant="ghost"
              className="!px-3 !py-1.5 text-xs"
              onClick={() => onNavigate("apt")}
            >
              Tümünü gör <ArrowRight size={13} />
            </Button>
          </div>
          <ul className="divide-y divide-slate-800/70">
            {apt
              .slice()
              .sort((a, b) => Number(b.security) - Number(a.security))
              .slice(0, 5)
              .map((p) => (
                <li key={p.name} className="flex items-center justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-slate-200">{p.name}</p>
                    <p className="truncate text-xs text-slate-500">{p.origin}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-xs">
                    {p.security && (
                      <Badge tone="rose">güvenlik</Badge>
                    )}
                    <span className="text-slate-500">{p.current || "—"}</span>
                    <RefreshCw size={11} className="text-slate-600" />
                    <span className="font-medium text-emerald-400">{p.available}</span>
                  </div>
                </li>
              ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
```

Run: `npm test -- src/components/Dashboard.test.tsx 2>&1 | tail -12`
Expected: `Tests  8 passed (8)`.

- [ ] **Step 5: RED — görünüm testleri**

Dört test dosyası. Her biri yalnız kendi görünümünü store mock'uyla render eder.

`src/components/WingetView.test.tsx` (yeni):

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WingetView } from "./WingetView";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

/**
 * WingetView'un okuduğu store alanları: winget, wingetLoading, wingetError, refreshWinget,
 * upgrade, upgrading, pkgRun, completed, lastRun, pinned, togglePin, skipped,
 * skipPackagePermanent. Ayrıca CancelButton (upgrading, cancelling, cancel, killWinget)
 * ve SkipButton (upgrading, skipPackage).
 */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    winget: null,
    wingetLoading: false,
    wingetError: null,
    refreshWinget: vi.fn(),
    upgrade: vi.fn(),
    upgrading: false,
    pkgRun: {},
    completed: [],
    lastRun: null,
    pinned: new Set<string>(),
    togglePin: vi.fn(),
    skipped: [],
    skipPackagePermanent: vi.fn(),
    cancelling: false,
    cancel: vi.fn(),
    killWinget: vi.fn(),
    skipPackage: vi.fn(),
    ...patch,
  };
}

describe("WingetView", () => {
  it("tarama başarısızsa liste kartında Taranamadı gösterilir; Her şey güncel gösterilmez (D5.1)", () => {
    setState({ wingetError: "winget: kaynak açılamadı" });
    render(<WingetView />);
    expect(screen.getByText("Taranamadı")).toBeInTheDocument();
    expect(
      screen.getByText("Tarama tamamlanamadı. Yeniden Tara ile tekrar deneyin."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Her şey güncel/)).toBeNull();
    // Listedeki hata kartı yerinde kalır.
    expect(screen.getByText("winget çalıştırılamadı")).toBeInTheDocument();
  });
});
```

`src/components/AptView.test.tsx` (yeni):

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AptPackage } from "../types";
import { AptView } from "./AptView";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

/** AptView'un okuduğu store alanları. */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    apt: null,
    aptLoading: false,
    aptError: null,
    aptSec: null,
    refreshApt: vi.fn(),
    upgradeLinux: vi.fn(),
    upgrading: false,
    busyIds: new Set<string>(),
    ...patch,
  };
}

const curl: AptPackage = {
  name: "curl",
  current: "7.81",
  available: "8.5",
  origin: "jammy-security",
  security: true,
};

describe("AptView", () => {
  it("tarama başarısızsa liste kartında Taranamadı gösterilir; Her şey güncel gösterilmez (D5.1)", () => {
    setState({ aptError: "apt: kilitli" });
    render(<AptView />);
    expect(screen.getByText("Taranamadı")).toBeInTheDocument();
    expect(
      screen.getByText("Tarama tamamlanamadı. Yeniden Tara ile tekrar deneyin."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Her şey güncel/)).toBeNull();
    // Listedeki hata kartı yerinde kalır.
    expect(screen.getByText("apt çalıştırılamadı")).toBeInTheDocument();
  });

  it("aptSec yokken güvenlik kartı listedeki güvenlik paketlerinden gösterilir (D5.5)", () => {
    setState({ apt: [curl], aptSec: null });
    render(<AptView />);
    expect(screen.getByText("1 güvenlik güncellemesi bekliyor")).toBeInTheDocument();
  });
});
```

`src/components/SnapView.test.tsx` (yeni):

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SnapView } from "./SnapView";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

/** SnapView'un okuduğu store alanları. */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    snap: null,
    snapLoading: false,
    snapError: null,
    refreshSnap: vi.fn(),
    upgradeLinux: vi.fn(),
    upgrading: false,
    busyIds: new Set<string>(),
    ...patch,
  };
}

describe("SnapView", () => {
  it("tarama başarısızsa liste kartında Taranamadı gösterilir; Her şey güncel gösterilmez (D5.1)", () => {
    setState({ snapError: "snap: iletişim hatası" });
    render(<SnapView />);
    expect(screen.getByText("Taranamadı")).toBeInTheDocument();
    expect(
      screen.getByText("Tarama tamamlanamadı. Yeniden Tara ile tekrar deneyin."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Her şey güncel/)).toBeNull();
    // Listedeki hata kartı yerinde kalır.
    expect(screen.getByText("snap çalıştırılamadı")).toBeInTheDocument();
  });
});
```

`src/components/LinuxApplicationsView.test.tsx` (yeni):

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LinuxApplicationsView } from "./LinuxApplicationsView";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

/** LinuxApplicationsView'un okuduğu store alanları. */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    linuxApps: null,
    linuxAppsLoading: false,
    linuxAppsError: null,
    refreshLinuxApps: vi.fn(),
    upgradeLinux: vi.fn(),
    upgrading: false,
    busyIds: new Set<string>(),
    ...patch,
  };
}

describe("LinuxApplicationsView", () => {
  it("tarama başarısızsa liste kartında Taranamadı gösterilir; güncel görünmez (D5.1)", () => {
    setState({ linuxAppsError: "dpkg-query çalıştırılamadı" });
    render(<LinuxApplicationsView />);
    expect(screen.getByText("Taranamadı")).toBeInTheDocument();
    expect(
      screen.getByText("Tarama tamamlanamadı. Yeniden Tara ile tekrar deneyin."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/güncel görünüy/)).toBeNull();
    // Listedeki hata kartı yerinde kalır.
    expect(screen.getByText("Uygulamalar taranamadı")).toBeInTheDocument();
  });
});
```

Run: `npm test -- src/components/WingetView.test.tsx src/components/AptView.test.tsx src/components/SnapView.test.tsx src/components/LinuxApplicationsView.test.tsx 2>&1 | tail -40`
Expected: `Test Files  4 failed (4)`, `Tests  5 failed (5)` — dört "Taranamadı" testi (liste kartında `Taranamadı` başlığı henüz yok) ve `aptSec: null` güvenlik kartı testi (kart çizilmiyor).

- [ ] **Step 6: Dört görünüme "Taranamadı" dalını ekle; `AptView` güvenlik kartını düzelt**

Her görünümde liste kartının dallanmasına, yükleme dalından **sonra** ve boş/taranmamış dalından **önce** başarısız-tarama dalı girer. Böylece "Her şey güncel" yalnız liste null değil, boş VE hatasızken görünür. Listelerin üstündeki mevcut hata kartına dokunulmaz.

`src/components/AptView.tsx` — (1) şu satırlar arasındaki geçişi değiştir. Önce:

```tsx
            description="apt paket listesi alınıyor, bu birkaç saniye sürebilir."
          />
        ) : !apt || apt.length === 0 ? (
```

Sonra:

```tsx
            description="apt paket listesi alınıyor, bu birkaç saniye sürebilir."
          />
        ) : aptError ? (
          // Başarısız tarama "güncel" gibi gösterilmez (D5.1).
          <EmptyState
            icon={<AlertTriangle size={22} />}
            title="Taranamadı"
            description="Tarama tamamlanamadı. Yeniden Tara ile tekrar deneyin."
          />
        ) : !apt || apt.length === 0 ? (
```

(2) Güvenlik kartı. Şu iki satırı:

```tsx
      {/* Güvenlik özeti kartı */}
      {apt && aptSec && (aptSec.security > 0 || secCount > 0) && (
```

şununla değiştir:

```tsx
      {/* Güvenlik özeti kartı — apt-check yoksa da (aptSec null) listedeki
          güvenlik paketlerinden gösterilir (D5.5). */}
      {secCount > 0 && (
```

ve kartın içindeki şu satırı:

```tsx
              {aptSec.security || secCount} güvenlik güncellemesi bekliyor
```

şununla değiştir:

```tsx
              {aptSec?.security || secCount} güvenlik güncellemesi bekliyor
```

`src/components/WingetView.tsx` — şu satırlar arasındaki geçişi değiştir. Önce:

```tsx
            description="winget paket listesi alınıyor, bu birkaç saniye sürebilir."
          />
        ) : !winget || winget.length === 0 ? (
```

Sonra:

```tsx
            description="winget paket listesi alınıyor, bu birkaç saniye sürebilir."
          />
        ) : wingetError ? (
          // Başarısız tarama "güncel" gibi gösterilmez (D5.1).
          <EmptyState
            icon={<AlertTriangle size={22} />}
            title="Taranamadı"
            description="Tarama tamamlanamadı. Yeniden Tara ile tekrar deneyin."
          />
        ) : !winget || winget.length === 0 ? (
```

`src/components/SnapView.tsx` — önce:

```tsx
            description="snap paket listesi alınıyor."
          />
        ) : !snap || snap.length === 0 ? (
```

Sonra:

```tsx
            description="snap paket listesi alınıyor."
          />
        ) : snapError ? (
          // Başarısız tarama "güncel" gibi gösterilmez (D5.1).
          <EmptyState
            icon={<AlertTriangle size={22} />}
            title="Taranamadı"
            description="Tarama tamamlanamadı. Yeniden Tara ile tekrar deneyin."
          />
        ) : !snap || snap.length === 0 ? (
```

`src/components/LinuxApplicationsView.tsx` — önce:

```tsx
            description="Masaüstü uygulamaları apt güncellemeleriyle eşleştiriliyor."
          />
        ) : !linuxApps || linuxApps.length === 0 ? (
```

Sonra:

```tsx
            description="Masaüstü uygulamaları apt güncellemeleriyle eşleştiriliyor."
          />
        ) : linuxAppsError ? (
          // Başarısız tarama "güncel" gibi gösterilmez (D5.1).
          <EmptyState
            icon={<AlertTriangle size={22} />}
            title="Taranamadı"
            description="Tarama tamamlanamadı. Yeniden Tara ile tekrar deneyin."
          />
        ) : !linuxApps || linuxApps.length === 0 ? (
```

`AlertTriangle` dört görünümde de zaten import edilmiştir; yeni import gerekmez.

Run: `npm test -- src/components/WingetView.test.tsx src/components/AptView.test.tsx src/components/SnapView.test.tsx src/components/LinuxApplicationsView.test.tsx 2>&1 | tail -12`
Expected: `Test Files  4 passed (4)`, `Tests  5 passed (5)`.

- [ ] **Step 7: Tüm testleri koş ve derle**

Run: `npm test 2>&1 | tail -10`
Expected: `Test Files  11 passed (11)`, `Tests  40 passed (40)`; uyarı yok.

Run: `npm run build 2>&1 | tail -8`
Expected: `tsc` hata ve uyarı satırı yok; `✓ built in` satırı.

- [ ] **Step 8: Commit**

```bash
git add src/lib/scanStatus.ts src/lib/scanStatus.test.ts src/components/Dashboard.tsx src/components/Dashboard.test.tsx src/components/AptView.tsx src/components/AptView.test.tsx src/components/WingetView.tsx src/components/WingetView.test.tsx src/components/SnapView.tsx src/components/SnapView.test.tsx src/components/LinuxApplicationsView.tsx src/components/LinuxApplicationsView.test.tsx
git commit -m "fix(ui): basarisiz tarama gizlenmez - Taranamadi durumu ve durust Dashboard"
```

Run: `git log --oneline -1`
Expected: `<kısa sha> fix(ui): basarisiz tarama gizlenmez - Taranamadi durumu ve durust Dashboard`.

---

### Task 6: Açılış iskeleti ve tek `upgrading` (D4.2, D4.3)

**Files:**
- Modify: `src/components/Sidebar.tsx` (`navItems`), `src/App.tsx` (yeni `StartupSkeleton`, `AppShell`), `src/store.tsx` (`upgradeLinux` → `runLinuxStep` + `upgradeLinux`; `upgradeAllLinux`)
- Create: `src/App.test.tsx`
- Modify (genişlet): `src/store.test.tsx`

**Interfaces:**
- Consumes: Plan 1 sonrası `store.tsx` — `upgradeLinux(...): Promise<UpgradeOutcome | null>` (kendi başına `upgrading` açıp kapatır), `upgradeAllLinux` (apt'ta `success` dışı sonuçta durur; npm sonucunu denetlemez).
- Produces:
  - `Sidebar.navItems(platform: string)`: `"linux"` ve `"windows"` listeleri aynı kalır; **diğer her değer için** (açılıştaki `"unknown"` dahil) yalnız iki ortak öğe döner.
  - `App.tsx`: `AppShell` `platform` okur; `"unknown"` iken ana alanda `StartupSkeleton` (`role="status"`, `aria-label="Platform algılanıyor"`, nötr `animate-pulse` blokları); platforma özgü görünümler `platform === "windows" && view === "winget"` biçiminde kapıya bağlı.
  - `store.tsx` (yalnız iç yapı; `Store` arayüzünün imzası değişmez): `runLinuxStep(source, pkgs, privilege): Promise<UpgradeOutcome>` (başlangıç satırı, çalıştırma, dürüst sonuç satırı, o kaynağın yeniden taranması; fırlatılan hata `{ status: "failed", message }` olur; `upgrading`'e dokunmaz). `upgradeLinux` tek kaynak için `upgrading`'in sahibidir. `upgradeAllLinux` `upgrading`'i zincir için bir kez açar, npm → apt → snap adımlarını `runLinuxStep` ile koşar, `status !== "success"` olan ilk adımda durur, bayrağı `finally`'de kapatır; `busyIds` her adımın başında konur ve sonda bir kez temizlenir.
- Beklenen frontend test sayısı görev sonunda: **46** (+3 `App.test.tsx`, +3 `store.test.tsx`).
- Test tasarım notu: tek bir macrotask içindeki state değişimleri React tarafından birleştirilir. Bu yüzden ara render sayısına değil, askıda bir sözün etrafında gözlenebilen durumlara bakılır (`upgrading` zincir başlarken açık, bitince kapalı).

- [ ] **Step 1: RED — açılış testleri**

`src/App.test.tsx` (yeni). `App` gerçek `StoreProvider` ile render edildiği için store mock'u ikinci bir dışa aktarım da sağlar: `StoreProvider` çocukları olduğu gibi geçiren bir bileşendir.

```tsx
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import App from "./App";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("./store", () => ({
  useStore: () => mocks.state,
  StoreProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

/**
 * App içinde render olan bileşenlerin okuduğu store alanları:
 * AppShell: platform. WingetMissingBanner: wingetAvailable.
 * Sidebar: platform, winget, wu, linuxApps, apt, snap, npm, upgrading, sys.
 * Dashboard (Windows dalı): winget, wingetLoading, wingetError, wu, wuLoading, wuError,
 *   gpus, sys, upgrading, upgrade, wingetVer, lastRun, pkgRun.
 * Dashboard (Linux dalı): apt, aptLoading, aptError, aptSec, linuxApps, linuxAppsLoading,
 *   linuxAppsError, snap, snapLoading, snapError, npm, npmLoading, npmError, sys,
 *   upgrading, upgradeAllLinux.
 * CancelButton (yalnız Windows Dashboard'unda): upgrading, cancelling, cancel, killWinget.
 * CloseRequestDialog: closeRequested, dismissCloseRequest, confirmCloseRequest.
 */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    platform: "unknown",
    wingetAvailable: null,
    // Sidebar
    winget: [],
    wu: [],
    linuxApps: [],
    apt: [],
    snap: [],
    npm: [],
    upgrading: false,
    sys: null,
    // Dashboard — Windows dalı + CancelButton
    wingetLoading: false,
    wingetError: null,
    wuLoading: false,
    wuError: null,
    gpus: [],
    upgrade: vi.fn(),
    wingetVer: null,
    lastRun: null,
    pkgRun: {},
    cancelling: false,
    cancel: vi.fn(),
    killWinget: vi.fn(),
    // Dashboard — Linux dalı
    aptLoading: false,
    aptError: null,
    aptSec: null,
    linuxAppsLoading: false,
    linuxAppsError: null,
    snapLoading: false,
    snapError: null,
    npmLoading: false,
    npmError: null,
    upgradeAllLinux: vi.fn(),
    // CloseRequestDialog
    closeRequested: false,
    dismissCloseRequest: vi.fn(),
    confirmCloseRequest: vi.fn(),
    ...patch,
  };
}

const renderApp = () => render(<App />);

describe("App — açılış (D4.2)", () => {
  it("platform bilinmiyorken nötr iskelet görünür; platforma özgü menü çizilmez", () => {
    setState({ platform: "unknown" });
    renderApp();
    expect(screen.getByRole("status", { name: "Platform algılanıyor" })).toBeInTheDocument();
    expect(screen.getByText("Genel Bakış")).toBeInTheDocument();
    expect(screen.queryByText("Windows Update")).toBeNull();
    expect(screen.queryByText("Sistem Paketleri")).toBeNull();
  });

  it("Linux'ta Sistem Paketleri menüsü vardır; Windows menüsü yoktur", () => {
    setState({ platform: "linux" });
    renderApp();
    expect(screen.getByText("Sistem Paketleri")).toBeInTheDocument();
    expect(screen.queryByText("Windows Update")).toBeNull();
    expect(screen.queryByRole("status", { name: "Platform algılanıyor" })).toBeNull();
  });

  it("Windows'ta Windows Update menüsü vardır; Linux menüsü yoktur", () => {
    setState({ platform: "windows" });
    renderApp();
    expect(screen.getByText("Windows Update")).toBeInTheDocument();
    expect(screen.queryByText("Sistem Paketleri")).toBeNull();
  });
});
```

Run: `npm test -- src/App.test.tsx 2>&1 | tail -25`
Expected: `Tests  1 failed | 2 passed (3)`. Düşen: "platform bilinmiyorken…" (`status` rolü yok ve Windows menüsü çiziliyor). Geçen ikisi mevcut doğru davranışı sabitler.

- [ ] **Step 2: Menüyü ve ana alanı platforma bağla**

`src/components/Sidebar.tsx` — `navItems` fonksiyonunun tamamını (başındaki `/** Platform'a göre nav öğelerini döndürür. */` yorumu dahil) şununla değiştir:

```tsx
/** Platform'a göre nav öğelerini döndürür. Platform henüz bilinmiyorsa
 *  (açılış) yalnız ortak öğeler gösterilir: Windows menüsü bir Linux
 *  makinesinde açılışta yanıp sönmez (D4.2). */
function navItems(platform: string): NavItem[] {
  const common: NavItem[] = [
    { id: "dashboard", label: "Genel Bakış", icon: LayoutDashboard },
    { id: "log", label: "İşlem Günlüğü", icon: ScrollText },
  ];

  if (platform === "linux") {
    return [
      common[0],
      { id: "linux-apps", label: "Uygulamalar", icon: AppWindow },
      { id: "apt", label: "Sistem Paketleri", icon: HardDrive },
      { id: "snap", label: "Snap", icon: Boxes },
      { id: "npm", label: "npm Global", icon: Globe },
      common[1],
    ];
  }

  if (platform === "windows") {
    return [
      common[0],
      { id: "winget", label: "Uygulamalar", icon: Package },
      { id: "windows-update", label: "Windows Update", icon: MonitorCog },
      { id: "drivers", label: "Sürücüler / GPU", icon: Cpu },
      common[1],
    ];
  }

  // Bilinmeyen platform (açılış) ve diğerleri: yalnız ortak öğeler.
  return common;
}
```

`src/App.tsx` — `function AppShell() {` ile başlayan ve `export default function App() {` satırından bir önceki `}` ile biten bloğun tamamını şununla değiştir (Görev 4'ün `<CloseRequestDialog />` satırı içeride kalır):

```tsx
/** Platform algılanana kadar ana alanı dolduran nötr yükleme iskeleti (D4.2):
 *  platforma özgü hiçbir görünüm çizilmez. */
function StartupSkeleton() {
  return (
    <div role="status" aria-label="Platform algılanıyor" className="space-y-4">
      <div className="h-7 w-48 animate-pulse rounded-lg bg-slate-800/60" />
      <div className="h-4 w-72 animate-pulse rounded-lg bg-slate-800/40" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="h-32 animate-pulse rounded-2xl bg-slate-800/40" />
        <div className="h-32 animate-pulse rounded-2xl bg-slate-800/40" />
        <div className="h-32 animate-pulse rounded-2xl bg-slate-800/40" />
      </div>
    </div>
  );
}

function AppShell() {
  const [view, setView] = useState<ViewId>("dashboard");
  const { platform } = useStore();

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <WingetMissingBanner />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar view={view} onSelect={setView} />
        <main className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-5xl">
            {platform === "unknown" ? (
              <StartupSkeleton />
            ) : (
              <>
                {view === "dashboard" && <Dashboard onNavigate={setView} />}
                {/* Windows — yalnız Windows'ta çizilir */}
                {platform === "windows" && view === "winget" && <WingetView />}
                {platform === "windows" && view === "windows-update" && <WindowsUpdateView />}
                {platform === "windows" && view === "drivers" && <DriversView />}
                {/* Linux — yalnız Linux'ta çizilir */}
                {platform === "linux" && view === "linux-apps" && <LinuxApplicationsView />}
                {platform === "linux" && view === "apt" && <AptView />}
                {platform === "linux" && view === "snap" && <SnapView />}
                {platform === "linux" && view === "npm" && <NpmView />}
                {/* Ortak */}
                {view === "log" && <LogView />}
              </>
            )}
          </div>
        </main>
      </div>
      {/* Güncelleme sürerken kapatma isteği gelirse onay sorar (D2). */}
      <CloseRequestDialog />
    </div>
  );
}
```

Run: `npm test -- src/App.test.tsx 2>&1 | tail -12`
Expected: `Tests  3 passed (3)`.

- [ ] **Step 3: RED — zincir testleri**

`src/store.test.tsx` dosyasında iki ekleme. Önce `listenWith` fonksiyonunun kapanışından sonra — şu satırları çapa olarak kullan:

```tsx
  mocks.onCloseRequested.mockReturnValue(Promise.resolve(un.close));
}
```

Bu bloğun hemen ardından şunu ekle:

```tsx

const APT: AptPackage[] = [
  { name: "curl", current: "7.81", available: "8.5", origin: "jammy", security: false },
];
const SNAP: SnapPackage[] = [
  { name: "firefox", publisher: "mozilla", current: "", available: "1" },
];
const NPM: NpmPackage[] = [
  { name: "typescript", current: "5.5.0", wanted: "5.6.3", latest: "5.6.3" },
];

/** Linux "Tümünü Güncelle" zincirini tetikleyen ve `upgrading`'i yazan ölçüm bileşeni. */
function ChainProbe() {
  const { upgrading, upgradeAllLinux } = useStore();
  return (
    <div>
      <span>upgrading: {String(upgrading)}</span>
      <button onClick={() => void upgradeAllLinux()}>Zinciri başlat</button>
    </div>
  );
}

/** Linux platformunda mağazayı açar ve açılış taramalarının bitmesini bekler:
 *  apt ve snap listelerine birer paket, npm listesine `npmOutdated` konur. */
async function mountLinuxChain(npmOutdated: NpmPackage[] = []) {
  mocks.detectPlatform.mockResolvedValue("linux");
  mocks.api.aptListUpgrades.mockResolvedValue(APT);
  mocks.api.snapList.mockResolvedValue(SNAP);
  mocks.api.npmListOutdated.mockResolvedValue(npmOutdated);
  render(
    <StoreProvider>
      <ChainProbe />
    </StoreProvider>,
  );
  await act(async () => {});
}

const clickStart = () => fireEvent.click(screen.getByRole("button", { name: "Zinciri başlat" }));
```

Sonra dosyanın sonundaki şu satırları çapa olarak kullan:

```tsx
    fireEvent.click(screen.getByRole("button", { name: "Bekleyeceğim" }));
    expect(screen.getByText("KAPALI")).toBeInTheDocument();
  });
});
```

Şununla değiştir (mevcut `describe("StoreProvider", …)` aynen kalır, ardına yeni blok eklenir):

```tsx
    fireEvent.click(screen.getByRole("button", { name: "Bekleyeceğim" }));
    expect(screen.getByText("KAPALI")).toBeInTheDocument();
  });
});

describe("StoreProvider — Linux güncelleme zinciri (D4.3)", () => {
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("upgrading zincir boyunca açık kalır ve zincir bitince kapanır", async () => {
    const aptRun = deferred<UpgradeOutcome>();
    mocks.api.aptUpgrade.mockReturnValue(aptRun.promise);
    mocks.api.snapRefresh.mockResolvedValue({ status: "success" });
    await mountLinuxChain();
    expect(screen.getByText("upgrading: false")).toBeInTheDocument();

    clickStart();
    // apt adımı askıda: zincir sürüyor, snap'e geçilmedi.
    expect(screen.getByText("upgrading: true")).toBeInTheDocument();
    expect(mocks.api.snapRefresh).not.toHaveBeenCalled();

    await act(async () => {
      aptRun.resolve({ status: "success" });
    });
    // apt başarılı → snap koştu → zincir bitti.
    expect(mocks.api.snapRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByText("upgrading: false")).toBeInTheDocument();
  });

  it("zincirin ilk adımı (npm) hata ile bitince zincir durur; apt ve snap başlatılmaz", async () => {
    mocks.api.npmUpgrade.mockResolvedValue(false);
    await mountLinuxChain(NPM);
    clickStart();
    await act(async () => {});

    expect(mocks.api.npmUpgrade).toHaveBeenCalledTimes(1);
    expect(mocks.api.aptUpgrade).not.toHaveBeenCalled();
    expect(mocks.api.snapRefresh).not.toHaveBeenCalled();
    expect(screen.getByText("upgrading: false")).toBeInTheDocument();
  });

  it("iptal edilen adımdan sonra zincir durur; snap başlatılmaz", async () => {
    mocks.api.aptUpgrade.mockResolvedValue({
      status: "cancelled",
      message: "Şifre diyaloğu kapatıldı; güncelleme başlatılmadı.",
    });
    await mountLinuxChain(NPM);
    clickStart();
    await act(async () => {});

    expect(mocks.api.npmUpgrade).toHaveBeenCalledTimes(1);
    expect(mocks.api.aptUpgrade).toHaveBeenCalledTimes(1);
    expect(mocks.api.snapRefresh).not.toHaveBeenCalled();
    expect(screen.getByText("upgrading: false")).toBeInTheDocument();
  });
});
```

Run: `npm test -- src/store.test.tsx 2>&1 | tail -25`
Expected: `Tests  1 failed | 5 passed (6)`. Düşen: "zincirin ilk adımı (npm) hata ile bitince…" — Plan 1'in kodu npm sonucunu denetlemeden apt'a geçiyor (`aptUpgrade` çağrıldı, beklenen 0). Diğer beşi Plan 1 kodunda da geçer: üç eski test ve askıda sözün etrafında gözlenen durumu sabitleyen iki yeni test (yeniden düzenlemede korunacak davranış).

- [ ] **Step 4: Zinciri tek `upgrading` ile yeniden kur**

`src/store.tsx` — Plan 1 sonrası `upgradeLinux` fonksiyonunun tamamını (`const upgradeLinux = useCallback(` ile `[pushLog, refreshApt, refreshLinuxApps, refreshSnap, refreshNpm],` + `);` dahil) şununla değiştir. Çevre çapaları: bir önceki blok `refreshNpm` tanımının kapanışı `}, []);`, bir sonraki blok `const upgradeAllLinux = useCallback(async () => {`.

Değiştirilen blok (Plan 1'den gelen hali):

```ts
  const upgradeLinux = useCallback(
    async (
      source: "apt" | "snap" | "npm",
      pkgs: string[],
      privilege: LinuxPrivilege,
    ): Promise<UpgradeOutcome | null> => {
      if (upgradingRef.current) return null;
      upgradingRef.current = true;
      setUpgrading(true);
      setBusyIds(new Set(pkgs.length ? pkgs : ["__all__"]));
      const label = source;
      pushLog(
        pkgs.length === 0
          ? `▶ ${label}: tüm paketler güncelleniyor${privilege === "root" ? " (şifre gerekli)…" : "…"}`
          : `▶ ${label}: ${pkgs.join(", ")}${privilege === "root" ? " (şifre gerekli)" : ""}`,
        "info",
      );
      let result: UpgradeOutcome | null = null;
      try {
        const outcome: UpgradeOutcome =
          source === "apt"
            ? await api.aptUpgrade(pkgs)
            : source === "snap"
              ? await api.snapRefresh(pkgs)
              : { status: (await api.npmUpgrade(pkgs)) ? "success" : "failed" };
        // Günlük gerçeği yazar: iptal "tamamlandı" diye gösterilmez.
        if (outcome.status === "success") {
          pushLog(`✔ ${label} güncelleme tamamlandı.`, "done");
        } else if (outcome.status === "cancelled") {
          pushLog(`⏹ ${label}: ${outcome.message ?? "güncelleme iptal edildi."}`, "info");
        } else {
          pushLog(`✖ ${label}: ${outcome.message ?? "güncelleme hata ile sonlandı."}`, "error");
        }
        result = outcome;
      } catch (e) {
        pushLog(`✖ ${label} hatası: ${errText(e)}`, "error");
      } finally {
        upgradingRef.current = false;
        setUpgrading(false);
        setBusyIds(new Set());
        // İlgili kaynağı yeniden tara.
        if (source === "apt") {
          refreshApt().catch(() => {});
          refreshLinuxApps().catch(() => {});
        } else if (source === "snap") refreshSnap().catch(() => {});
        else refreshNpm().catch(() => {});
      }
      return result;
    },
    [pushLog, refreshApt, refreshLinuxApps, refreshSnap, refreshNpm],
  );
```

Yeni hali:

```ts
  /** Zincirin tek adımı (iç): başlangıç satırını yazar, kaynağı çalıştırır,
   *  sonucu olduğu gibi günlüğe yazar ve o kaynağı yeniden tarar. `upgrading`'e
   *  dokunmaz; komut başlatılamadıysa (fırlatılan hata) sonuç "failed" olur. */
  const runLinuxStep = useCallback(
    async (
      source: "apt" | "snap" | "npm",
      pkgs: string[],
      privilege: LinuxPrivilege,
    ): Promise<UpgradeOutcome> => {
      pushLog(
        pkgs.length === 0
          ? `▶ ${source}: tüm paketler güncelleniyor${privilege === "root" ? " (şifre gerekli)…" : "…"}`
          : `▶ ${source}: ${pkgs.join(", ")}${privilege === "root" ? " (şifre gerekli)" : ""}`,
        "info",
      );
      let outcome: UpgradeOutcome;
      try {
        outcome =
          source === "apt"
            ? await api.aptUpgrade(pkgs)
            : source === "snap"
              ? await api.snapRefresh(pkgs)
              : { status: (await api.npmUpgrade(pkgs)) ? "success" : "failed" };
      } catch (e) {
        // Komut hiç başlatılamadı (ör. helper kurulu değil): sonuç "failed".
        outcome = { status: "failed", message: errText(e) };
      }
      // Günlük gerçeği yazar: iptal "tamamlandı" diye gösterilmez.
      if (outcome.status === "success") {
        pushLog(`✔ ${source} güncelleme tamamlandı.`, "done");
      } else if (outcome.status === "cancelled") {
        pushLog(`⏹ ${source}: ${outcome.message ?? "güncelleme iptal edildi."}`, "info");
      } else {
        pushLog(`✖ ${source}: ${outcome.message ?? "güncelleme hata ile sonlandı."}`, "error");
      }
      // İlgili kaynağı yeniden tara.
      if (source === "apt") {
        refreshApt().catch(() => {});
        refreshLinuxApps().catch(() => {});
      } else if (source === "snap") refreshSnap().catch(() => {});
      else refreshNpm().catch(() => {});
      return outcome;
    },
    [pushLog, refreshApt, refreshLinuxApps, refreshSnap, refreshNpm],
  );

  const upgradeLinux = useCallback(
    async (
      source: "apt" | "snap" | "npm",
      pkgs: string[],
      privilege: LinuxPrivilege,
    ): Promise<UpgradeOutcome | null> => {
      if (upgradingRef.current) return null;
      upgradingRef.current = true;
      setUpgrading(true);
      setBusyIds(new Set(pkgs.length ? pkgs : ["__all__"]));
      try {
        return await runLinuxStep(source, pkgs, privilege);
      } finally {
        upgradingRef.current = false;
        setUpgrading(false);
        setBusyIds(new Set());
      }
    },
    [runLinuxStep],
  );
```

`src/store.tsx` — `upgradeAllLinux` fonksiyonunun tamamını şununla değiştir. Çevre çapaları: bir önceki blok `upgradeLinux` tanımının kapanışı `[runLinuxStep],\n  );`, bir sonraki satır `const clearLogs = useCallback(() => setLogs([]), []);`.

Değiştirilen blok (Plan 1'den gelen hali):

```ts
  const upgradeAllLinux = useCallback(async () => {
    if (upgradingRef.current) return;
    const doNpm = npm && npm.length > 0;
    const doApt = apt && apt.length > 0;
    const doSnap = snap && snap.length > 0;

    if (doNpm) await upgradeLinux("npm", [], "user");
    // Bir adım hata ile bittiğinde ya da şifre diyaloğu kapatıldığında zincir
    // durur: sonraki kaynak için yeniden şifre sorulmaz.
    if (doApt) {
      const r = await upgradeLinux("apt", [], "root");
      if (r && r.status !== "success") return;
    }
    if (doSnap) await upgradeLinux("snap", [], "root");
  }, [npm, apt, snap, upgradeLinux]);
```

Yeni hali:

```ts
  /** Linux "Tümünü Güncelle": önce kullanıcı yetkisindeki (npm), sonra root
   *  gerektiren (apt, snap) kaynaklar sıralı koşar. `upgrading` zincir boyunca
   *  bir kez açılır (adımlar arasında yanıp sönmez, D4.3). `success` dışı ilk
   *  adımda zincir durur: sonraki kaynak için yeniden şifre sorulmaz. */
  const upgradeAllLinux = useCallback(async () => {
    if (upgradingRef.current) return;
    const steps: Array<["apt" | "snap" | "npm", LinuxPrivilege]> = [];
    if (npm && npm.length > 0) steps.push(["npm", "user"]);
    if (apt && apt.length > 0) steps.push(["apt", "root"]);
    if (snap && snap.length > 0) steps.push(["snap", "root"]);
    if (steps.length === 0) return;

    upgradingRef.current = true;
    setUpgrading(true);
    try {
      for (const [source, privilege] of steps) {
        // busyIds her adımın başında konur, zincirin sonunda bir kez temizlenir.
        setBusyIds(new Set(["__all__"]));
        if ((await runLinuxStep(source, [], privilege)).status !== "success") break;
      }
    } finally {
      upgradingRef.current = false;
      setUpgrading(false);
      setBusyIds(new Set());
    }
  }, [npm, apt, snap, runLinuxStep]);
```

Run: `npm test -- src/store.test.tsx 2>&1 | tail -12`
Expected: `Tests  6 passed (6)`.

- [ ] **Step 5: Tüm testleri koş ve derle**

Run: `npm test 2>&1 | tail -10`
Expected: `Test Files  12 passed (12)`, `Tests  46 passed (46)`; uyarı yok.

Run: `npm run build 2>&1 | tail -8`
Expected: `tsc` hata ve uyarı satırı yok; `✓ built in` satırı.

- [ ] **Step 6: Commit**

```bash
git add src/components/Sidebar.tsx src/App.tsx src/store.tsx src/App.test.tsx src/store.test.tsx
git commit -m "fix(app): platform algilanana kadar notr iskelet; guncelleme zincirinde tek upgrading"
```

Run: `git log --oneline -1`
Expected: `<kısa sha> fix(app): platform algilanana kadar notr iskelet; guncelleme zincirinde tek upgrading`.

---

### Task 7: Klavye (D5.6)

**Files:**
- Modify: `src/components/SkipModal.tsx` (import, `useEscape`, diyalog rolü ve başlık kimliği), `src/components/RunControls.tsx` (import, `CancelButton`)
- Create: `src/components/SkipModal.test.tsx`, `src/components/RunControls.test.tsx`

**Interfaces:**
- Consumes: `useEscape` (Görev 4). Store alanları — `SkipModal`: `skipped`, `unskipPackage`, `unskipAll`; `CancelButton`: `upgrading`, `cancelling`, `cancel`, `killWinget`.
- Produces:
  - `SkipModal`: iç panel `role="dialog"`, `aria-modal="true"`, `aria-labelledby="skip-modal-title"` (başlık `Atlanan Paketler`); `useEscape(true, onClose)` — bileşen yalnız açıkken mount edildiği için her zaman etkindir.
  - `CancelButton`: menü açıkken Esc kapatır (`useEscape`) ve bileşen kökünün dışında bir `mousedown` kapatır; iki dinleyici de temizlikte kaldırılır. Menünün içine basmak kapatmaz. Güncelleme bitince (`upgrading` false olunca) açık menü kapanır; bileşen null çizerken dinleyiciler takılı kalmaz, sonraki güncelleme menü kapalı başlar.
  - **Dışarı tıklama kalıbı** (Görev 8 ve 9'da aynı kodla yeniden kullanılır): kök öğe bir ref'te tutulur; `open` iken `document`'a `mousedown` dinleyicisi eklenir; hedef kökün içinde değilse kapatılır.

  ```ts
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [open]);
  ```

- Beklenen frontend test sayısı görev sonunda: **52** (+2 `SkipModal`, +4 `RunControls`).

- [ ] **Step 1: RED — klavye testleri**

`src/components/SkipModal.test.tsx` (yeni):

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SkipModal } from "./SkipModal";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

/** SkipModal'ın okuduğu store alanları. */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    skipped: [],
    unskipPackage: vi.fn(),
    unskipAll: vi.fn(),
    ...patch,
  };
}

describe("SkipModal (D5.6)", () => {
  it("Esc kapatmayı (onClose) çağırır", () => {
    setState();
    const onClose = vi.fn();
    render(<SkipModal onClose={onClose} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Belirgin adı Atlanan Paketler olan kalıcı bir diyalogdur", () => {
    setState();
    render(<SkipModal onClose={() => {}} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleName("Atlanan Paketler");
  });
});
```

`src/components/RunControls.test.tsx` (yeni):

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CancelButton } from "./RunControls";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

/** CancelButton'ın okuduğu store alanları. */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    upgrading: true,
    cancelling: false,
    cancel: vi.fn(),
    killWinget: vi.fn(),
    ...patch,
  };
}

/** Menünün ilk öğesi ("Sırayı durdur"); menü kapalıysa null. */
const queueStop = () => screen.queryByRole("button", { name: /Sırayı durdur/ });

const openMenu = () => fireEvent.click(screen.getByRole("button", { name: "İptal" }));

describe("CancelButton (D5.6)", () => {
  it("İptal düğmesi menüyü açar", () => {
    setState();
    render(<CancelButton />);
    expect(queueStop()).toBeNull();
    openMenu();
    expect(queueStop()).not.toBeNull();
  });

  it("Esc açık menüyü kapatır; iptal eylemi başlatmaz", () => {
    const cancel = vi.fn();
    setState({ cancel });
    render(<CancelButton />);
    openMenu();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(queueStop()).toBeNull();
    expect(cancel).not.toHaveBeenCalled();
  });

  it("menünün dışına basılınca kapanır; menünün içine basılmak kapatmaz", () => {
    setState();
    render(<CancelButton />);
    openMenu();
    fireEvent.mouseDown(screen.getByRole("button", { name: /Sırayı durdur/ }));
    expect(queueStop()).not.toBeNull();

    fireEvent.mouseDown(document.body);
    expect(queueStop()).toBeNull();
  });

  it("güncelleme bitince açık menü kapanır; sonraki güncelleme kapalı başlar", () => {
    setState();
    const { rerender } = render(<CancelButton />);
    openMenu();
    expect(queueStop()).not.toBeNull();

    // Güncelleme biter: bileşen null çizer ama menü açık kalmamalı.
    setState({ upgrading: false });
    rerender(<CancelButton />);
    expect(screen.queryByRole("button", { name: "İptal" })).toBeNull();

    // Yeni güncelleme: menü kapalı başlar.
    setState({ upgrading: true });
    rerender(<CancelButton />);
    expect(screen.getByRole("button", { name: "İptal" })).toBeInTheDocument();
    expect(queueStop()).toBeNull();
  });
});
```

Run: `npm test -- src/components/SkipModal.test.tsx src/components/RunControls.test.tsx 2>&1 | tail -40`
Expected: `Test Files  2 failed (2)`, `Tests  5 failed | 1 passed (6)` — `SkipModal` 2 failed (Esc kapatmıyor; `dialog` rolü yok); `RunControls` 3 failed | 1 passed (geçen: "İptal düğmesi menüyü açar" — mevcut davranış; düşenler: Esc, dışarı tıklama ve "güncelleme bitince açık menü kapanır…" — `open` hiç sıfırlanmadığı için menü yeniden açık başlar).

- [ ] **Step 2: `SkipModal`'ı ve iptal menüsünü düzelt; testlerin geçtiğini gör**

`src/components/SkipModal.tsx` — üç değişiklik.

(1) Import satırlarını değiştir:

```tsx
// önce
import { Ban, RotateCcw, X } from "lucide-react";
import { useStore } from "../store";
// sonra
import { Ban, RotateCcw, X } from "lucide-react";
import { useStore } from "../store";
import { useEscape } from "../lib/useEscape";
```

(2) Bileşenin başını değiştir. Şu üç satırı:

```tsx
export function SkipModal({ onClose }: { onClose: () => void }) {
  const { skipped, unskipPackage, unskipAll } = useStore();

```

şununla değiştir (boş satır dahil):

```tsx
export function SkipModal({ onClose }: { onClose: () => void }) {
  const { skipped, unskipPackage, unskipAll } = useStore();
  // D5.6: Esc kapatır. Bileşen yalnız açıkken mount edilir.
  useEscape(true, onClose);

```

(3) İç paneli diyalog yap. Şu bloğu:

```tsx
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Başlık */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Ban size={18} className="text-amber-400" />
            <h2 className="text-base font-semibold text-white">Atlanan Paketler</h2>
```

şununla değiştir:

```tsx
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="skip-modal-title"
        className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Başlık */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Ban size={18} className="text-amber-400" />
            <h2 id="skip-modal-title" className="text-base font-semibold text-white">
              Atlanan Paketler
            </h2>
```

`src/components/RunControls.tsx` — iki değişiklik.

(1) Import satırlarını değiştir:

```tsx
// önce
import { useState } from "react";
import {
  Loader2,
// sonra
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Loader2,
```

ve `import { Badge, Button } from "./ui";` satırından sonra ekle:

```tsx
import { useEscape } from "../lib/useEscape";
```

(2) `CancelButton` fonksiyonunun başını değiştir. Şu bloğu (dosyanın başındaki `/** Güncelleme sürerken görünen kademeli iptal butonu. */` yorumundan `root` div'inin kapanışına kadar):

```tsx
/** Güncelleme sürerken görünen kademeli iptal butonu. */
export function CancelButton() {
  const { upgrading, cancelling, cancel, killWinget } = useStore();
  const [open, setOpen] = useState(false);

  if (!upgrading) return null;

  return (
    <div className="relative">
      <Button
        variant="danger"
        busy={cancelling}
        onClick={() => setOpen((o) => !o)}
      >
        <OctagonX size={15} /> İptal
      </Button>
```

şununla değiştir (menü öğeleri ve fonksiyonun kalanı aynı kalır):

```tsx
/** Güncelleme sürerken görünen kademeli iptal butonu. Menü açıkken Esc ve
 *  menünün dışına basma kapatır (D5.6). */
export function CancelButton() {
  const { upgrading, cancelling, cancel, killWinget } = useStore();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => setOpen(false), []);

  // Kancalar erken dönüşten önce çağrılır.
  useEscape(open, closeMenu);
  // Dışarı tıklama kalıbı: hedef kökün içinde değilse menü kapanır.
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [open]);
  // Güncelleme bitince bileşen null çizer ama `open` yerinde kalırdı: Esc ve
  // dışarı tıklama dinleyicileri takılı kalır, sonraki güncelleme menü açık başlar.
  useEffect(() => {
    if (!upgrading) setOpen(false);
  }, [upgrading]);

  if (!upgrading) return null;

  return (
    <div className="relative" ref={rootRef}>
      <Button
        variant="danger"
        busy={cancelling}
        onClick={() => setOpen((o) => !o)}
      >
        <OctagonX size={15} /> İptal
      </Button>
```

Run: `npm test -- src/components/SkipModal.test.tsx src/components/RunControls.test.tsx 2>&1 | tail -12`
Expected: `Test Files  2 passed (2)`, `Tests  6 passed (6)`; uyarı yok.

- [ ] **Step 3: Tüm testleri koş ve derle**

Run: `npm test 2>&1 | tail -10`
Expected: `Test Files  14 passed (14)`, `Tests  52 passed (52)`; uyarı yok.

Run: `npm run build 2>&1 | tail -8`
Expected: `tsc` hata ve uyarı satırı yok; `✓ built in` satırı.

- [ ] **Step 4: Commit**

```bash
git add src/components/SkipModal.tsx src/components/RunControls.tsx src/components/SkipModal.test.tsx src/components/RunControls.test.tsx
git commit -m "fix(ui): Esc ve disari tiklamayla kapanma (SkipModal, iptal menusu)"
```

Run: `git log --oneline -1`
Expected: `<kısa sha> fix(ui): Esc ve disari tiklamayla kapanma (SkipModal, iptal menusu)`.

---

### Task 8: Sürüm ve sürüm notları

**Files:**
- Create: `src/lib/changelog.ts`, `src/components/ReleaseNotesDialog.tsx`
- Modify: `src/lib/api.ts` (yeni `appVersion()`), `src/store.tsx` (import, `Store` arayüzü, state, açılış etkisi, provider değeri), `src/components/Sidebar.tsx` (import, state, kaptın ref'i, sürüm düğmesi)
- Create: `src/lib/changelog.test.ts`, `src/components/ReleaseNotesDialog.test.tsx`
- Modify: `src/store.test.tsx` (zorunlu: `./lib/api` mock'una `appVersion` eklenir — store artık onu import eder), `src/App.test.tsx` (mock durumuna `appVersion` eklenir)

**Spec:** `docs/superpowers/specs/2026-11-23-app-version-and-release-notes-design.md` — veri, yerleşim ve davranış bu belgeden gelir.

**Interfaces:**
- Consumes: `useEscape` (Görev 4); dışarı tıklama kalıbı (Görev 7); `Badge` (`./ui`); `getVersion()` (`@tauri-apps/api/app`, mevcut bağımlılık `@tauri-apps/api` içinde). Yeni izin gerekmez: `core:default` kümesi `core:app:default`'u, o da `allow-version`'ı içerir.
- Produces:
  - `api.ts`: `export async function appVersion(): Promise<string | null>` — `getVersion()`'ı sarmalar; fırlatırsa (tarayıcıda geliştirme modu) `null`.
  - `store.tsx`: `appVersion: string | null` (başlangıç `null`; açılışta bir kez okunur).
  - `changelog.ts`: `export interface ReleaseNotes { version: string; date: string; highlights: string[] }`, `export const CHANGELOG: ReleaseNotes[]` (en yeni en üstte).
  - `ReleaseNotesDialog({ version, onClose, containerRef })` (`src/components/ReleaseNotesDialog.tsx`). `containerRef`: açan düğme ile pencerenin birlikte durduğu kaptır. Dışarı tıklama yalnız bu kaptan *dışarıda* basılınca kapatır (düğmeye basmak "dışarı" sayılmaz); dinleyici, kapatma işlevi her render'da yeniden oluşsa da yalnız bir kez abone olur (en son işlev ref'te tutulur).
  - `Sidebar`: sistem bilgisi kartının altında `v{appVersion}` gösteren düğme; belirgin adı "Sürüm notları"; `appVersion` null ise hiçbir şey çizilmez. Düğme ile pencere tek bir kap (`<div ref={notesRef} className="contents">`) içindedir; düğme kenar çubuğunun esnek öğesi olarak kalır, yerleşim değişmez.
- Beklenen frontend test sayısı görev sonunda: **59** (+2 `changelog`, +5 `ReleaseNotesDialog`; Görev 7'nin eklenen testi toplamdadır).

- [ ] **Step 1: RED — veri testleri**

`src/lib/changelog.test.ts` (yeni):

```ts
import { describe, expect, it } from "vitest";
import { CHANGELOG } from "./changelog";

function parts(version: string): [number, number, number] {
  return version.split(".").map(Number) as [number, number, number];
}

function isNewer(a: string, b: string): boolean {
  const [aMajor, aMinor, aPatch] = parts(a);
  const [bMajor, bMinor, bPatch] = parts(b);
  if (aMajor !== bMajor) return aMajor > bMajor;
  if (aMinor !== bMinor) return aMinor > bMinor;
  return aPatch > bPatch;
}

describe("CHANGELOG", () => {
  it("azalan sırada; sürümler benzersiz; her girişte en az bir madde", () => {
    expect(CHANGELOG.length).toBeGreaterThan(1);
    for (let i = 1; i < CHANGELOG.length; i++) {
      expect(isNewer(CHANGELOG[i - 1].version, CHANGELOG[i].version)).toBe(true);
    }
    expect(new Set(CHANGELOG.map((release) => release.version)).size).toBe(CHANGELOG.length);
    for (const release of CHANGELOG) {
      expect(release.highlights.length).toBeGreaterThan(0);
    }
  });

  it("sürüm ve tarih alanları beklenen biçimdedir", () => {
    for (const release of CHANGELOG) {
      expect(release.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(release.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});
```

Run: `npm test -- src/lib/changelog.test.ts 2>&1 | tail -15`
Expected: `FAIL  src/lib/changelog.test.ts` — `Failed to load url ./changelog … Does the file exist?`; `Test Files  1 failed (1)`.

- [ ] **Step 2: `changelog.ts`'i yaz**

`src/lib/changelog.ts` (yeni). Tek kaynak depo geçmişidir: `git tag -l`; her etiket için `git log -1 --format='%H %cs %s' <etiket>`; sürümler arası `git log --oneline <eski>..<yeni>`; PR'lar için `gh pr view <n> --json title,body,mergedAt`. Her girişin kapanışının yanında kaynağı yazılıdır. Kaynağı olmayan ya da henüz uygulanmamış madde `// DOĞRULANACAK (kullanıcı)` ile işaretlenir; bu satırlar yayınlanmadan önce kullanıcı tarafından doğrulanır. 0.6.0 girişi yer tutucudur.

```ts
/** Bir sürümün notları. Tek veri kaynağı budur (ayrı CHANGELOG.md yok). */
export interface ReleaseNotes {
  /** "0.5.1" biçiminde (başında "v" yok). */
  version: string;
  /** ISO tarih: "YYYY-AA-GG". */
  date: string;
  /** Tek cümlelik, teknik olmayan maddeler. */
  highlights: string[];
}

/**
 * Sürüm notları — en yeni sürüm en üstte. Kaynak: depo geçmişi (etiketler,
 * commit'ler ve PR'lar); her girişin yanında kaynağı yazılıdır.
 *
 * Bakım: yeni sürümde `package.json`, `src-tauri/tauri.conf.json` ve
 * `src-tauri/Cargo.toml` sürümü birlikte artar ve listeye yeni giriş eklenir.
 * Yayından önce `DOĞRULANACAK` işaretli satırlar kullanıcı tarafından doğrulanır.
 */
export const CHANGELOG: ReleaseNotes[] = [
  {
    // YER TUTUCU — 0.6.0 henüz yayınlanmadı. Kaynak: Faz D planları (BP = bu plan;
    // P1 = docs/superpowers/plans/2026-11-23-phase-d1-backend-hardening.md).
    version: "0.6.0",
    // DOĞRULANACAK (kullanıcı): tarih yer tutucudur; yayın günüyle değiştirilir (Plan 3).
    date: "2026-11-23",
    highlights: [
      "Linux'taki siyah kare sorunu giderildi; İşlem Günlüğü fareyle seçilebilir ve \"Tümünü Kopyala\" düğmesiyle panoya kopyalanabilir.", // BP Görev 3, BP Görev 2.
      "Başarısız bir tarama artık \"her şey güncel\" gibi gösterilmez; Genel Bakış yalnız güvenilir sayıları verir.", // BP Görev 5.
      "Windows'ta Windows Update güncellemeleri de uygulama açılışında denetlenir; Genel Bakış, Windows Update sayfası açılmadan bütün kaynakların sonucunu gösterir.", // BP Görev 10.
      "Güncelleme sürerken pencere kapatılmak istenirse uygulama önce onay sorar; Linux'ta X düğmesi uygulamadan gerçekten çıkarır.", // BP Görev 4 (onay); P1 Görev 7 (X ile çıkış).
      "Aynı anda ikinci bir UpdateFlow açılmaya çalışılırsa açık pencere öne gelir.", // P1 Görev 7 (tek örnek).
      "Kenar çubuğunda sürüm numarası ve sürüm notları; her bölümde, aynı işi terminalde elle yapmak için hazır komut.", // BP Görev 8, BP Görev 9.
      // DOĞRULANACAK (kullanıcı): npm Global bölümünün kaldırılması Plan 3'te (henüz yazılmadı;
      // karar: master spec D9). Üç dakika zaman aşımı: P1 Görev 2 (SCAN_TIMEOUT = 180 saniye).
      "npm Global bölümü kaldırıldı; uzayan taramalar üç dakika sonra zaman aşımına uğrar ve hata olarak gösterilir.",
    ],
  }, // Kaynak: Faz D planları (madelerin yanındaki yorumlar); tarih ve npm maddesi DOĞRULANACAK.
  {
    version: "0.5.1",
    date: "2026-09-01",
    highlights: [
      "Linux'ta npm global paketlerinin güncellenmesi düzeltildi; iptal düğmeleri artık yalnız Windows'ta görünüyor.",
    ],
  }, // Kaynak: etiket v0.5.1 (368e8e6), PR #13.
  {
    version: "0.5.0",
    date: "2026-07-22",
    highlights: [
      "\"Atla\" ile güncellenmekte olan paket atlanır, sıradakine geçilir.",
      "\"Askıya Al\" ile bir paket \"Tümünü Güncelle\" listesinden uzak tutulur; \"Sürdür\" ile geri gelir.",
      "Atlanan paketler kalıcı olarak saklanır ve \"Atlananlar\" penceresinden tek tek ya da toplu geri getirilebilir.",
      "Pencere X ile kapatılınca uygulama sistem tepsisinde çalışmaya devam eder ve güncelleme bitince bildirim gönderir.",
      "Uygulama listesinde paketlerin simgeleri gösterilir.",
    ],
  }, // Kaynak: PR #12 (a1ccccc).
  {
    version: "0.4.0",
    date: "2026-07-22",
    highlights: [
      "Linux \"Uygulamalar\" sekmesi tüm kullanıcılara sunuldu (önce 0.3.5 ön sürümünde çıkmıştı).",
      "Paketleri askıda tutma özelliğinin temeli hazırlandı; düğmesi bir sonraki sürümde eklendi.",
    ],
  }, // Kaynak: PR #10 (c9bf4da), PR #11 (77e657a); düğmeler PR #12'de (a1ccccc).
  {
    version: "0.3.5",
    date: "2026-06-17",
    highlights: [
      "Linux'ta yeni \"Uygulamalar\" sekmesi: Chrome, VS Code gibi masaüstü uygulamalarının güncellemeleri tek listede.",
    ],
  }, // Kaynak: etiket v0.3.5 (fcae08b; 76a5599).
  {
    version: "0.3.0",
    date: "2026-06-17",
    highlights: [
      "Linux (Ubuntu/Debian) desteği geldi: sistem paketleri, Snap paketleri ve npm global paketleri aynı pencereden güncellenir.",
      "Güvenlik güncellemeleri listede ayrıca işaretlenir.",
      "Yönetici izni gerektiren güncellemeler için şifre sistemin kendi penceresinde sorulur.",
      "Linux kurulum dosyaları (.deb ve AppImage) yayınlanır; kurulumdan sonra ek adım gerekmez.",
    ],
  }, // Kaynak: etiket v0.3.0 (e012d39), PR #5.
  {
    version: "0.2.5",
    date: "2026-06-10",
    highlights: [
      "Kurulum iyileştirmeleri: WebView2 eksikse otomatik indirilir, winget yoksa uygulama açılır ve üstte uyarı gösterir.",
    ],
  }, // Kaynak: etiket v0.2.5 (84687d0), PR #4 (574c597).
  {
    version: "0.2.0",
    date: "2026-06-10",
    highlights: [
      "Paketler sırayla tek tek güncellenir; her satırda sırada, güncelleniyor ya da bitti durumu gösterilir.",
      "Güncelleme iptal edilebilir: mevcut paket bitirilip sıra durdurulur ya da işlem hemen kesilir.",
      "\"Bu oturumda güncellendi\" listesi ve son çalıştırmanın özeti gösterilir.",
      "NVIDIA paketi güncellenince NVIDIA App otomatik açılır (kapatılabilir).",
      "İşlem günlüğündeki karışık karakterler temizlenir.",
    ],
  }, // Kaynak: etiket v0.2.0 (fbab33d), PR #3 (50ba11d, 27d73b2).
  {
    version: "0.1.0",
    date: "2026-06-10",
    highlights: [
      "İlk sürüm: winget uygulamaları, Windows Update ve ekran kartı sürücüsü tek pencerede toplandı.",
      "Uygulama listesinde arama, çoklu seçim ve toplu güncelleme.",
      "Windows Update taraması ve yüklemeyi başlatma.",
      "Her adım gerçek zamanlı İşlem Günlüğü'nde izlenir.",
      "Türkçe ve İngilizce kurulum dosyası.",
    ],
  }, // Kaynak: etiket v0.1.0 (6177f03), PR #1 ve #2.
];
```

Tarihler kaynakları (depo geçmişi; her etiket için `git log -1 --format='%cs' <etiket>`): v0.1.0, v0.2.0 ve v0.2.5 → 2026-06-10; v0.3.0 ve v0.3.5 → 2026-06-17; v0.5.1 → 2026-09-01. 0.4.0 ve 0.5.0 için etiket ve GitHub Release yoktur (`git tag -l` altı etiket gösterir; `gh release list` altı yayın): tarih, sürüm numarasını yükselten PR'nin birleşme tarihidir (0.4.0 → PR #11, 0.5.0 → PR #12; ikisi de 2026-07-22) ve bu değişiklikleri içeren ilk yayın v0.5.1'dir. 0.6.0'ın tarihi yer tutucudur (Plan 3).

Run: `npm test -- src/lib/changelog.test.ts 2>&1 | tail -12`
Expected: `Tests  2 passed (2)`.

- [ ] **Step 3: RED — arayüz testleri**

`src/components/ReleaseNotesDialog.test.tsx` (yeni). Diyalog `Sidebar` üzerinden açılır (spec 3.3).

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Sidebar } from "./Sidebar";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

/** Sidebar'ın okuduğu store alanları. */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    platform: "linux",
    winget: [],
    wu: [],
    linuxApps: [],
    apt: [],
    snap: [],
    npm: [],
    upgrading: false,
    sys: null,
    appVersion: "0.5.1",
    ...patch,
  };
}

const onSelect = () => {};
const renderSidebar = () => render(<Sidebar view="dashboard" onSelect={onSelect} />);
const versionButton = () => screen.queryByRole("button", { name: "Sürüm notları" });
const openNotes = () => fireEvent.click(screen.getByRole("button", { name: "Sürüm notları" }));

describe("Sürüm düğmesi ve ReleaseNotesDialog", () => {
  it("pencere kapalı başlar; sürüm okunduysa düğme vardır", () => {
    setState();
    renderSidebar();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(versionButton()).not.toBeNull();
  });

  it("sürüm okunamazsa (null) düğme çizilmez", () => {
    setState({ appVersion: null });
    renderSidebar();
    expect(versionButton()).toBeNull();
  });

  it("düğme numarayı gösterir ve tıklanınca pencereyi açar", () => {
    setState();
    renderSidebar();
    expect(screen.getByRole("button", { name: "Sürüm notları" })).toHaveTextContent("v0.5.1");
    openNotes();
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Sürüm Notları");
  });

  it("kurulu sürüm Bu sürüm rozetini taşır; listede olmayan sürümde geliştirme satırı gösterilir", () => {
    setState();
    const { rerender } = renderSidebar();
    openNotes();
    expect(screen.getAllByText("Bu sürüm")).toHaveLength(1);
    expect(screen.getByText("Bu sürüm").parentElement).toHaveTextContent("v0.5.1");

    // Geliştirme derlemesi: kurulu sürüm listede yok.
    setState({ appVersion: "0.0.0-dev" });
    rerender(<Sidebar view="dashboard" onSelect={onSelect} />);
    expect(screen.queryByText("Bu sürüm")).toBeNull();
    expect(screen.getByText("Geliştirme sürümü v0.0.0-dev")).toBeInTheDocument();
  });

  it("Esc, arka plan ve dışarı basma kapatır; düğmeye ya da pencereye basmak kapatmaz", () => {
    setState();
    renderSidebar();
    openNotes();
    // Sürüm düğmesi ile pencere aynı kaptadır: düğmeye basmak "dışarı" sayılmaz,
    // pencere kapanıp yeniden açılmaz.
    fireEvent.mouseDown(screen.getByRole("button", { name: "Sürüm notları" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    // Pencerenin içine basmak da kapatmaz (metin seçilebilir).
    fireEvent.mouseDown(screen.getByRole("dialog"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Kaptan dışarı: kapatır.
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();

    // Arka plan (pencere panelinin üst öğesi): kapatır.
    openNotes();
    fireEvent.mouseDown(screen.getByRole("dialog").parentElement as HTMLElement);
    expect(screen.queryByRole("dialog")).toBeNull();

    // Esc: kapatır.
    openNotes();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
```

Run: `npm test -- src/components/ReleaseNotesDialog.test.tsx 2>&1 | tail -30`
Expected: `Tests  4 failed | 1 passed (5)`. Geçen: "sürüm okunamazsa (null) düğme çizilmez" (bugün hiç düğme yok). Düşenler: "Sürüm notları" düğmesi bulunamıyor.

- [ ] **Step 4: Sürümü oku, veriyi göster; testlerin geçtiğini gör**

`src/lib/api.ts` — iki ekleme. (1) `import { platform as tauriPlatform } from "@tauri-apps/plugin-os";` satırından sonra ekle:

```ts
import { getVersion } from "@tauri-apps/api/app";
```

(2) `export const api = {` satırından hemen önce (yani `detectPlatform` fonksiyonundan sonra) ekle:

```ts
/** Kurulu uygulamanın sürümü (`tauri.conf.json` → `version`). Okunamazsa
 *  (tarayıcıda geliştirme modu) null. */
export async function appVersion(): Promise<string | null> {
  try {
    return await getVersion();
  } catch {
    return null;
  }
}

```

`src/store.tsx` — beş blok.

(a) Import listesine bir satır:

```ts
// önce
import {
  api,
  detectPlatform,
  onCloseRequested,
// sonra
import {
  api,
  appVersion as readAppVersion,
  detectPlatform,
  onCloseRequested,
```

(`import` listesinin geri kalanı aynı. Store içindeki `appVersion` state'iyle ad çakışmasın diye işlev `readAppVersion` adıyla içe alınır.)

(b) `Store` arayüzü. Şu iki satırı:

```ts
  // Platform
  platform: Platform;
```

şununla değiştir:

```ts
  // Platform
  platform: Platform;
  /** Kurulu uygulamanın sürümü; okunamazsa (tarayıcıda geliştirme) null. */
  appVersion: string | null;
```

(c) State. Şu satırı:

```ts
  const [platform, setPlatform] = useState<Platform>("unknown");
```

şununla değiştir:

```ts
  const [platform, setPlatform] = useState<Platform>("unknown");
  const [appVersion, setAppVersion] = useState<string | null>(null);
```

(d) Açılış etkisi. Şu bloğu:

```ts
  // Platform tespiti — uygulama açılışında bir kez.
  useEffect(() => {
    detectPlatform().then(setPlatform).catch(() => setPlatform("unknown"));
  }, []);
```

şununla değiştir (mevcut etki aynı kalır, ardına yenisi eklenir):

```ts
  // Platform tespiti — uygulama açılışında bir kez.
  useEffect(() => {
    detectPlatform().then(setPlatform).catch(() => setPlatform("unknown"));
  }, []);

  // Kurulu uygulama sürümü — açılışta bir kez okunur (sürüm notları düğmesi).
  useEffect(() => {
    readAppVersion().then(setAppVersion).catch(() => {});
  }, []);
```

(e) Provider değeri. Şu iki satırı:

```ts
        platform,
        winget,
```

şununla değiştir:

```ts
        platform,
        appVersion,
        winget,
```

`src/components/ReleaseNotesDialog.tsx` (yeni):

```tsx
import { useCallback, useEffect, useRef } from "react";
import type { RefObject } from "react";
import { X } from "lucide-react";
import { CHANGELOG } from "../lib/changelog";
import { useEscape } from "../lib/useEscape";
import { Badge } from "./ui";

/**
 * Sürüm notları penceresi: en yeni sürüm en üstte. Kurulu sürümün girişinde
 * "Bu sürüm" rozeti; kurulu sürüm listede yoksa (geliştirme derlemesi) en üstte
 * "Geliştirme sürümü" satırı. Esc ve pencerenin dışına basma kapatır.
 *
 * `containerRef`: açan düğme ile bu pencerenin birlikte durduğu kap (Sidebar).
 * Dışarı tıklama kalıbı bu kaptan dışarıyı "dışarı" sayar; düğmeye basmak
 * pencereyi kapatıp yeniden açmaz.
 */
export function ReleaseNotesDialog({
  version,
  onClose,
  containerRef,
}: {
  version: string;
  onClose: () => void;
  containerRef: RefObject<HTMLDivElement>;
}) {
  // En son kapatma işlevi ref'te tutulur: `onClose` her render'da yeniden oluşsa
  // dinleyiciler yalnız bir kez abone olur.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  const close = useCallback(() => onCloseRef.current(), []);

  useEscape(true, close);
  // Dışarı tıklama kalıbı (Görev 7): hedef kaptın içinde değilse kapat.
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current?.contains(e.target as Node)) return;
      close();
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [containerRef, close]);

  const known = CHANGELOG.some((release) => release.version === version);

  // Arka plan kaptın içinde kaldığı için (pencere kapta çizilir) belge dinleyicisi
  // onu "dışarı" saymaz; arka plana basma burada kapatır.
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={close}
    >
      {/* Pencereye basma arka plana sıçramaz (kapatmaz); metin seçilebilir. */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="release-notes-title"
        className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <h2 id="release-notes-title" className="text-base font-semibold text-white">
            Sürüm Notları
          </h2>
          <button
            onClick={close}
            aria-label="Kapat"
            className="text-slate-500 transition-colors hover:text-slate-300"
          >
            <X size={18} />
          </button>
        </div>
        <div className="max-h-[65vh] space-y-5 overflow-y-auto p-5">
          {!known && (
            <p className="text-sm text-indigo-300">Geliştirme sürümü v{version}</p>
          )}
          {CHANGELOG.map((release) => (
            <div key={release.version}>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-white">v{release.version}</p>
                <span className="text-xs text-slate-500">{release.date}</span>
                {release.version === version && <Badge tone="green">Bu sürüm</Badge>}
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">
                {release.highlights.map((highlight, i) => (
                  <li key={i}>{highlight}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
```

`src/components/Sidebar.tsx` — üç değişiklik.

(1) Import: dosyanın en başına (`lucide-react` importundan önce) ekle:

```tsx
import { useRef, useState } from "react";
```

ve `import { cx } from "./ui";` satırından sonra ekle:

```tsx
import { ReleaseNotesDialog } from "./ReleaseNotesDialog";
```

(2) Bileşenin başı. Şu üç satırı:

```tsx
  const { platform, winget, wu, linuxApps, apt, snap, npm, upgrading, sys } = useStore();

  const items = navItems(platform);
```

şununla değiştir:

```tsx
  const { platform, winget, wu, linuxApps, apt, snap, npm, upgrading, sys, appVersion } =
    useStore();
  const [notesOpen, setNotesOpen] = useState(false);
  // Sürüm düğmesi ile sürüm notları penceresinin birlikte durduğu kap: dışarı tıklama
  // kalıbı (Görev 7) bu kaptan dışarıyı "dışarı" sayar.
  const notesRef = useRef<HTMLDivElement>(null);

  const items = navItems(platform);
```

(3) Sistem bilgisi kartından sonra sürüm düğmesi. Yine `Sidebar.tsx` içinde, `<aside>`'ın kapanışındaki şu bloğu (sistem bilgisi kartının sonu):

```tsx
          {platform === "windows" ? (
            <p>Derleme {sys.build}</p>
          ) : (
            <p>Çekirdek {sys.build}</p>
          )}
        </div>
      )}
    </aside>
```

şununla değiştir:

```tsx
          {platform === "windows" ? (
            <p>Derleme {sys.build}</p>
          ) : (
            <p>Çekirdek {sys.build}</p>
          )}
        </div>
      )}

      {/* Kurulu sürüm ve sürüm notları. Tarayıcıda (vite dev) sürüm okunamaz:
          appVersion null olur ve düğme çizilmez. Düğme ile pencere tek bir kaptadır;
          kap `display: contents` olduğundan düğme kenar çubuğunun esnek öğesi olarak
          kalır (yerleşim değişmez). */}
      {appVersion && (
        <div ref={notesRef} className="contents">
          <button
            onClick={() => setNotesOpen(true)}
            aria-label="Sürüm notları"
            className="mt-3 w-full rounded-xl border border-slate-800/80 bg-slate-900/40 px-3 py-2 text-left text-xs text-slate-500 transition-colors hover:border-slate-600 hover:text-slate-300"
          >
            v{appVersion}
          </button>
          {notesOpen && (
            <ReleaseNotesDialog
              version={appVersion}
              onClose={() => setNotesOpen(false)}
              containerRef={notesRef}
            />
          )}
        </div>
      )}
    </aside>
```

`src/store.test.tsx` — store artık `./lib/api`'dan `appVersion` içe aktarıyor; mock'ta yoksa mağaza testleri çöker. (1) `vi.hoisted` bloğunda şu satırı:

```ts
    detectPlatform: resolved("unknown"),
```

şununla değiştir:

```ts
    detectPlatform: resolved("unknown"),
    // null → sürüm düğmesi çizilmez; mağaza testleri sürüme bakmaz.
    appVersion: resolved(null),
```

(2) `vi.mock("./lib/api", …)` fabrikasında şu satırı:

```ts
  api: mocks.api,
  detectPlatform: mocks.detectPlatform,
```

şununla değiştir:

```ts
  api: mocks.api,
  appVersion: mocks.appVersion,
  detectPlatform: mocks.detectPlatform,
```

`src/App.test.tsx` — `App` içinde `Sidebar` render edildiği için mock duruma `appVersion` eklenir. İki küçük ekleme. (1) `setState` üstündeki açıklama bloğunda şu satırı:

```tsx
 * Sidebar: platform, winget, wu, linuxApps, apt, snap, npm, upgrading, sys.
```

şununla değiştir:

```tsx
 * Sidebar: platform, appVersion, winget, wu, linuxApps, apt, snap, npm, upgrading, sys.
```

(2) `setState` gövdesinde şu dört satırı:

```tsx
    platform: "unknown",
    wingetAvailable: null,
    // Sidebar
    winget: [],
```

şununla değiştir:

```tsx
    platform: "unknown",
    wingetAvailable: null,
    // Sidebar
    appVersion: null,
    winget: [],
```

Run: `npm test -- src/components/ReleaseNotesDialog.test.tsx src/store.test.tsx src/App.test.tsx 2>&1 | tail -12`
Expected: `Test Files  3 passed (3)`, `Tests  14 passed (14)` (5 + 6 + 3); uyarı yok.

- [ ] **Step 5: Tüm testleri koş ve derle**

Run: `npm test 2>&1 | tail -10`
Expected: `Test Files  16 passed (16)`, `Tests  59 passed (59)`; uyarı yok.

Run: `npm run build 2>&1 | tail -8`
Expected: `tsc` hata ve uyarı satırı yok; `✓ built in` satırı.

- [ ] **Step 6: Commit**

```bash
git add src/lib/changelog.ts src/lib/changelog.test.ts src/components/ReleaseNotesDialog.tsx src/components/ReleaseNotesDialog.test.tsx src/lib/api.ts src/store.tsx src/components/Sidebar.tsx src/store.test.tsx src/App.test.tsx
git commit -m "feat(ui): surum numarasi ve surum notlari"
```

Run: `git log --oneline -1`
Expected: `<kısa sha> feat(ui): surum numarasi ve surum notlari`.

---

### Task 9: Elle güncelleme komutları

**Files:**
- Create: `src/lib/manualCommands.ts`, `src/components/ManualCommandButton.tsx`
- Modify: `src/components/AptView.tsx`, `src/components/LinuxApplicationsView.tsx`, `src/components/SnapView.tsx`, `src/components/WingetView.tsx`, `src/components/WindowsUpdateView.tsx`
- Create: `src/lib/manualCommands.test.ts`, `src/components/ManualCommandButton.test.tsx`
- Modify (genişlet): `src/components/AptView.test.tsx`, `src/components/WingetView.test.tsx` (Görev 5'ten)

**Spec:** `docs/superpowers/specs/2026-11-23-manual-update-commands-design.md` — komut tablosu (bölüm 3), güvenlik kuralları (4.2) ve arayüz (4.3). Komut dizileri bu belgeden karakter for karakter alınır.

**Interfaces:**
- Consumes: `writeText` (`@tauri-apps/plugin-clipboard-manager`, Görev 2); `useEscape` (Görev 4); dışarı tıklama kalıbı (Görev 7); `Button` (`./ui`). Görünümlerin mevcut state'i: `selected: Set<string>` (AptView, LinuxApplicationsView, SnapView, WingetView).
- Produces (`src/lib/manualCommands.ts`, saf):

  ```ts
  export type ManualSource = "apt" | "snap" | "winget" | "windows-update";
  export function manualCommand(source: ManualSource, selection: readonly string[]): string;
  ```

  Komutlar (seçim yok → seçili paketler; karakter for karakter):

  | Kaynak | Seçim yokken | Seçili paketler |
  |---|---|---|
  | `apt` (Sistem Paketleri, Uygulamalar) | `sudo apt update && sudo apt upgrade` | `sudo apt update && sudo apt install --only-upgrade <paket>` |
  | `snap` | `sudo snap refresh` | `sudo snap refresh <paket>` |
  | `winget` (Windows Uygulamalar) | `winget upgrade --all` | `winget upgrade --id <Id> --exact` |
  | `windows-update` | `UsoClient StartInteractiveScan` | yok (seçim yok sayılır) |

  Birden çok paket seçilirse adlar aralarında bir boşlukla, seçildikleri sırayla yan yana yazılır. `^[A-Za-z0-9][A-Za-z0-9._+-]*$` kalıbına uyan ad olduğu gibi yazılır; uymayan ad Linux kaynaklarında (`apt`, `snap`) bash'e göre tek tırnaklanır (içindeki tek tırnak `'\''`), `winget`'te PowerShell'e göre çift tırnaklanır (içindeki çift tırnak `` `" ``). Uygulama bu komutları hiçbir zaman çalıştırmaz.

- Produces (`src/components/ManualCommandButton.tsx`):
  - `ManualCommandButton({ source, selection, label? })` — kapalıyken yalnız düğme (belirgin ad "Komut"); açıkken düğmenin altında komut (`select-text`, `font-mono`), "Kopyala" düğmesi, açıklama satırı, kapsam ("Tüm paketler" ya da "Seçili N paket"). "Kopyala" panoya yazar ve iki saniye "Kopyalandı" gösterir. Esc ve kutunun dışına basma kapatır.
  - `CopyCommandIcon({ source, name })` — satır sonundaki simge düğmesi (belirgin ad "Terminal komutunu kopyala"); `manualCommand(source, [name])` değerini panoya yazar ve iki saniye "Kopyalandı" gösterir.
  - Açıklama satırları: `apt`/`snap` → "Bu komutu bir terminalde çalıştırın; şifreniz istenir."; `winget` → "PowerShell veya Komut İstemi'nde çalıştırın."; `windows-update` → "Windows Update taramasını başlatır; sonuçlar Ayarlar > Windows Update'te görünür."
  - Bağlantı: Sistem Paketleri, Uygulamalar (Linux), Snap ve Windows Uygulamalar → bölüm düğmesi + satır simgesi; Windows Update → yalnız bölüm düğmesi. npm Global'e (D9 ile kalkıyor) eklenmez.
- Beklenen frontend test sayısı görev sonunda: **74** (+7 `manualCommands`, +6 `ManualCommandButton`, +2 görünüm testi).

- [ ] **Step 1: RED — komut üretiminin birim testleri**

`src/lib/manualCommands.test.ts` (yeni):

```ts
import { describe, expect, it } from "vitest";
import { manualCommand } from "./manualCommands";

describe("manualCommand", () => {
  it("apt: seçim yokken tümü, seçim olunca yalnız seçilenler", () => {
    expect(manualCommand("apt", [])).toBe("sudo apt update && sudo apt upgrade");
    expect(manualCommand("apt", ["curl", "vim"])).toBe(
      "sudo apt update && sudo apt install --only-upgrade curl vim",
    );
  });

  it("snap: seçim yokken tümü, seçim olunca yalnız seçilenler", () => {
    expect(manualCommand("snap", [])).toBe("sudo snap refresh");
    expect(manualCommand("snap", ["firefox"])).toBe("sudo snap refresh firefox");
  });

  it("winget: seçim yokken tümü, seçim olunca tek paket", () => {
    expect(manualCommand("winget", [])).toBe("winget upgrade --all");
    expect(manualCommand("winget", ["Git.Git"])).toBe("winget upgrade --id Git.Git --exact");
  });

  it("seçim sırası korunur; adlar aralarında bir boşlukla yan yana yazılır", () => {
    expect(manualCommand("apt", ["zsh", "curl", "vim"])).toBe(
      "sudo apt update && sudo apt install --only-upgrade zsh curl vim",
    );
    expect(manualCommand("snap", ["b", "a"])).toBe("sudo snap refresh b a");
  });

  it("windows-update seçimi yok sayar; komut hep aynıdır", () => {
    expect(manualCommand("windows-update", [])).toBe("UsoClient StartInteractiveScan");
    expect(manualCommand("windows-update", ["KB5001"])).toBe("UsoClient StartInteractiveScan");
  });

  it("güvenli olmayan ad Linux kaynaklarında (bash) tek tırnakla yazılır", () => {
    expect(manualCommand("apt", ["curl; rm -rf /"])).toBe(
      "sudo apt update && sudo apt install --only-upgrade 'curl; rm -rf /'",
    );
    // Adın içindeki tek tırnak '\'' biçiminde kaçılır.
    expect(manualCommand("snap", ["it's"])).toBe("sudo snap refresh 'it'\\''s'");
  });

  it("güvenli olmayan ad winget'te (PowerShell) çift tırnakla yazılır", () => {
    expect(manualCommand("winget", ["Bad Name"])).toBe('winget upgrade --id "Bad Name" --exact');
    expect(manualCommand("winget", ['He said "hi"'])).toBe(
      'winget upgrade --id "He said `"hi`"" --exact',
    );
  });
});
```

Run: `npm test -- src/lib/manualCommands.test.ts 2>&1 | tail -15`
Expected: `FAIL  src/lib/manualCommands.test.ts` — `Failed to load url ./manualCommands … Does the file exist?`; `Test Files  1 failed (1)`.

- [ ] **Step 2: `manualCommands.ts`'i yaz**

`src/lib/manualCommands.ts` (yeni):

```ts
export type ManualSource = "apt" | "snap" | "winget" | "windows-update";

/** Bu kalıba uyan ad komuta olduğu gibi yazılır (komut satırı enjeksiyonu riski yok). */
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;

/** bash'te tek tırnak: adın içindeki her tek tırnak `'\''` olur. */
function singleQuote(name: string): string {
  return `'${name.replace(/'/g, "'\\''")}'`;
}

/** PowerShell'de çift tırnak: adın içindeki her çift tırnak, geri tırnak + tırnak olur. */
function doubleQuote(name: string): string {
  return `"${name.replace(/"/g, '`"')}"`;
}

/** Paket adını kabuk için güvenli bir argüman yapar. */
function argument(source: ManualSource, name: string): string {
  if (SAFE_NAME.test(name)) return name;
  return source === "winget" ? doubleQuote(name) : singleQuote(name);
}

/**
 * Bölümün (`source`) işini terminalde elle yapan komut. `selection` boşsa
 * "tümü" komutu; doluysa komut yalnız seçilenleri kapsar — adlar seçildikleri
 * sırayla, aralarında bir boşlukla yan yana yazılır. `windows-update` için
 * seçim yok sayılır.
 *
 * Uygulama bu komutları hiçbir zaman çalıştırmaz; yalnız gösterir ve panoya
 * yazar. Komutlar bilinçli olarak tanıdık biçimdedir (uygulamanın kendi
 * çalıştırdığı `-y`'li komutlar gösterilmez).
 */
export function manualCommand(source: ManualSource, selection: readonly string[]): string {
  if (source === "windows-update") return "UsoClient StartInteractiveScan";
  const names = selection.map((name) => argument(source, name)).join(" ");
  if (source === "apt") {
    return names
      ? `sudo apt update && sudo apt install --only-upgrade ${names}`
      : "sudo apt update && sudo apt upgrade";
  }
  if (source === "snap") {
    return names ? `sudo snap refresh ${names}` : "sudo snap refresh";
  }
  return names ? `winget upgrade --id ${names} --exact` : "winget upgrade --all";
}
```

Run: `npm test -- src/lib/manualCommands.test.ts 2>&1 | tail -12`
Expected: `Tests  7 passed (7)`.

- [ ] **Step 3: RED — düğme testleri**

`src/components/ManualCommandButton.test.tsx` (yeni). Bileşen store okumaz; pano eklentisi mock'lanır.

```tsx
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { ManualCommandButton } from "./ManualCommandButton";

vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({ writeText: vi.fn() }));

const ALL = "sudo apt update && sudo apt upgrade";
const CURL = "sudo apt update && sudo apt install --only-upgrade curl";

const renderButton = () => render(<ManualCommandButton source="apt" selection={[]} />);
const trigger = () => screen.getByRole("button", { name: "Komut" });
const copyButton = () => screen.queryByRole("button", { name: "Kopyala" });
const openBox = () => fireEvent.click(trigger());

describe("ManualCommandButton", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("kapalıyken yalnız düğme görünür; kutu yoktur", () => {
    renderButton();
    expect(trigger()).toBeInTheDocument();
    expect(copyButton()).toBeNull();
    expect(screen.queryByText(ALL)).toBeNull();
  });

  it("tıklanınca açılır ve doğru komutu yazar", () => {
    renderButton();
    openBox();
    expect(screen.getByText(ALL)).toBeInTheDocument();
    expect(screen.getByText("Kopyala")).toBeInTheDocument();
    expect(screen.getByText("Tüm paketler")).toBeInTheDocument();
    expect(
      screen.getByText("Bu komutu bir terminalde çalıştırın; şifreniz istenir."),
    ).toBeInTheDocument();
  });

  it("Kopyala komutu panoya yazar ve iki saniye Kopyalandı gösterir", async () => {
    vi.useFakeTimers();
    vi.mocked(writeText).mockResolvedValue(undefined);
    renderButton();
    openBox();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Kopyala" }));
    });
    expect(writeText).toHaveBeenCalledWith(ALL);
    expect(screen.getByRole("button", { name: "Kopyalandı" })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("button", { name: "Kopyala" })).toBeInTheDocument();
  });

  it("seçim değişince komut değişir", () => {
    const { rerender } = renderButton();
    openBox();
    rerender(<ManualCommandButton source="apt" selection={["curl"]} />);
    expect(screen.getByText(CURL)).toBeInTheDocument();
    expect(screen.queryByText(ALL)).toBeNull();
    expect(screen.getByText("Seçili 1 paket")).toBeInTheDocument();
  });

  it("Esc kutuyu kapatır", () => {
    renderButton();
    openBox();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(copyButton()).toBeNull();
  });

  it("kutunun dışına basılınca kapanır", () => {
    renderButton();
    openBox();
    fireEvent.mouseDown(document.body);
    expect(copyButton()).toBeNull();
  });
});
```

Run: `npm test -- src/components/ManualCommandButton.test.tsx 2>&1 | tail -15`
Expected: `FAIL  src/components/ManualCommandButton.test.tsx` — `Failed to load url ./ManualCommandButton … Does the file exist?`; `Test Files  1 failed (1)`.

- [ ] **Step 4: `ManualCommandButton.tsx`'i yaz**

`src/components/ManualCommandButton.tsx` (yeni):

```tsx
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { manualCommand, type ManualSource } from "../lib/manualCommands";
import { useEscape } from "../lib/useEscape";
import { Button } from "./ui";

/** "Kopyalandı" geri bildiriminin ekranda kaldığı süre (ms). */
const COPY_FEEDBACK_MS = 2000;

/** Kaynağa göre açıklama satırı. */
const DESCRIPTIONS: Record<ManualSource, string> = {
  apt: "Bu komutu bir terminalde çalıştırın; şifreniz istenir.",
  snap: "Bu komutu bir terminalde çalıştırın; şifreniz istenir.",
  winget: "PowerShell veya Komut İstemi'nde çalıştırın.",
  "windows-update":
    "Windows Update taramasını başlatır; sonuçlar Ayarlar > Windows Update'te görünür.",
};

/** Panoya yazar; başarılıysa `copied` iki saniye true kalır. Pano yazılamazsa
 *  hiçbir şey yapılmaz: "Kopyalandı" yanlışlıkla asla gösterilmez. */
function useCopyFeedback() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Bileşen kapanınca bekleyen zamanlayıcı temizlenir.
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  const copy = async (text: string) => {
    try {
      await writeText(text);
    } catch {
      return;
    }
    setCopied(true);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), COPY_FEEDBACK_MS);
  };

  return { copied, copy };
}

/**
 * Bölüm başlığındaki "Komut" düğmesi: bu bölümün işini terminalde elle yapan
 * komutu gösterir ve panoya kopyalar. Kapalıyken yalnız düğme görünür.
 * Uygulama bu komutu hiçbir zaman çalıştırmaz.
 */
export function ManualCommandButton({
  source,
  selection,
  label,
}: {
  source: ManualSource;
  selection: readonly string[];
  /** Düğmede görünen yazı (varsayılan "Komut"). Belirgin ad her zaman "Komut". */
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const closeBox = useCallback(() => setOpen(false), []);
  const { copied, copy } = useCopyFeedback();
  const command = manualCommand(source, selection);

  useEscape(open, closeBox);
  // Dışarı tıklama kalıbı (Görev 7): hedef kökün içinde değilse kapat.
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [open]);

  return (
    <div className="relative" ref={rootRef}>
      <Button variant="ghost" onClick={() => setOpen((o) => !o)} aria-label="Komut">
        <Terminal size={15} /> {label ?? "Komut"}
      </Button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-2 w-96 rounded-xl border border-slate-700 bg-slate-900 p-3 shadow-2xl shadow-black/50">
          <code className="block select-text break-all rounded-lg bg-slate-950 px-3 py-2 font-mono text-xs leading-5 text-slate-200">
            {command}
          </code>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span aria-live="polite">
              <Button
                variant="subtle"
                className="!px-3 !py-1.5 text-xs"
                onClick={() => void copy(command)}
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? "Kopyalandı" : "Kopyala"}
              </Button>
            </span>
            <span className="text-xs text-slate-500">
              {selection.length === 0 ? "Tüm paketler" : `Seçili ${selection.length} paket`}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-400">{DESCRIPTIONS[source]}</p>
        </div>
      )}
    </div>
  );
}

/**
 * Paket satırının sonundaki simge düğmesi: o paketin komutunu panoya yazar ve
 * iki saniye "Kopyalandı" gösterir. Belirgin adı "Terminal komutunu kopyala".
 */
export function CopyCommandIcon({ source, name }: { source: ManualSource; name: string }) {
  const { copied, copy } = useCopyFeedback();

  return (
    <button
      type="button"
      onClick={() => void copy(manualCommand(source, [name]))}
      aria-label="Terminal komutunu kopyala"
      title="Terminal komutunu kopyala"
      className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-slate-500 transition-colors hover:text-indigo-300"
    >
      {copied ? <Check size={14} className="text-emerald-400" /> : <Terminal size={14} />}
      {copied && <span className="text-xs text-emerald-400">Kopyalandı</span>}
    </button>
  );
}
```

Run: `npm test -- src/components/ManualCommandButton.test.tsx 2>&1 | tail -12`
Expected: `Tests  6 passed (6)`.

- [ ] **Step 5: RED — görünüm testlerini genişlet**

`src/components/AptView.test.tsx` — dört ekleme.

(1) İlk import satırını değiştir:

```tsx
// önce
import { render, screen } from "@testing-library/react";
// sonra
import { act, fireEvent, render, screen } from "@testing-library/react";
```

(2) `import { AptView } from "./AptView";` satırından sonra ekle:

```tsx
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
```

(3) `vi.mock("../store", () => ({ useStore: () => mocks.state }));` satırından sonra ekle:

```tsx
// Satır simgesi pano eklentisini kullanır.
vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({ writeText: vi.fn() }));
```

(4) Dosyanın sonundaki şu bloğu:

```tsx
    render(<AptView />);
    expect(screen.getByText("1 güvenlik güncellemesi bekliyor")).toBeInTheDocument();
  });
});
```

şununla değiştir:

```tsx
    render(<AptView />);
    expect(screen.getByText("1 güvenlik güncellemesi bekliyor")).toBeInTheDocument();
  });

  it("satırdaki simge o paketin komutunu panoya yazar", async () => {
    vi.mocked(writeText).mockResolvedValue(undefined);
    setState({ apt: [curl] });
    render(<AptView />);
    const icons = screen.getAllByRole("button", { name: "Terminal komutunu kopyala" });
    expect(icons).toHaveLength(1);
    await act(async () => {
      fireEvent.click(icons[0]);
    });
    expect(writeText).toHaveBeenCalledWith(
      "sudo apt update && sudo apt install --only-upgrade curl",
    );
  });
});
```

`src/components/WingetView.test.tsx` — dört ekleme.

(1) İlk import satırını değiştir:

```tsx
// önce
import { render, screen } from "@testing-library/react";
// sonra
import { act, fireEvent, render, screen } from "@testing-library/react";
```

(2) `import { WingetView } from "./WingetView";` satırından sonra ekle:

```tsx
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import type { WingetPackage } from "../types";
```

(3) `vi.mock("../store", () => ({ useStore: () => mocks.state }));` satırından sonra ekle:

```tsx
// Satır simgesi pano eklentisini kullanır.
vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({ writeText: vi.fn() }));
```

(4) Dosyanın sonundaki şu bloğu:

```tsx
    // Listedeki hata kartı yerinde kalır.
    expect(screen.getByText("winget çalıştırılamadı")).toBeInTheDocument();
  });
});
```

şununla değiştir:

```tsx
    // Listedeki hata kartı yerinde kalır.
    expect(screen.getByText("winget çalıştırılamadı")).toBeInTheDocument();
  });

  it("satırdaki simge o paketin komutunu panoya yazar", async () => {
    const gitPkg: WingetPackage = {
      name: "Git",
      id: "Git.Git",
      version: "2.45.0",
      available: "2.46.0",
      source: "winget",
      iconPath: "lucide:git-branch",
    };
    vi.mocked(writeText).mockResolvedValue(undefined);
    setState({ winget: [gitPkg] });
    render(<WingetView />);
    const icons = screen.getAllByRole("button", { name: "Terminal komutunu kopyala" });
    expect(icons).toHaveLength(1);
    await act(async () => {
      fireEvent.click(icons[0]);
    });
    expect(writeText).toHaveBeenCalledWith("winget upgrade --id Git.Git --exact");
  });
});
```

Run: `npm test -- src/components/AptView.test.tsx src/components/WingetView.test.tsx 2>&1 | tail -30`
Expected: `Tests  2 failed | 3 passed (5)` — iki yeni test düşer (`Terminal komutunu kopyala` adlı düğme yok).

- [ ] **Step 6: Görünümlere düğmeyi ve satır simgesini bağla**

Beş görünüm. Her birinde: import satırı, başlık eylem satırının başına "Komut" düğmesi, (tablolarda) satır eylem hücresine simge. Tabloların boş başlıklı son sütunu (`w-32`) simgeye yer açmak için genişletilir. Görev 5'in eklediği liste dalları bu adımda değişmez.

`src/components/AptView.tsx` — dört değişiklik.

(1) `import { Badge, Button, Card, EmptyState } from "./ui";` satırından sonra ekle:

```tsx
import { CopyCommandIcon, ManualCommandButton } from "./ManualCommandButton";
```

(2) Başlık eylem satırı. Şu bloğu:

```tsx
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={() => refreshApt()} busy={aptLoading} disabled={upgrading}>
            <RefreshCw size={15} /> Yeniden Tara
          </Button>
```

şununla değiştir:

```tsx
        <div className="flex items-center gap-2">
          <ManualCommandButton source="apt" selection={[...selected]} />
          <Button variant="ghost" onClick={() => refreshApt()} busy={aptLoading} disabled={upgrading}>
            <RefreshCw size={15} /> Yeniden Tara
          </Button>
```

(3) Sütun genişliği. Şu satırı:

```tsx
                <th className="w-32 px-4 py-3" />
```

şununla değiştir:

```tsx
                <th className="w-44 px-4 py-3" />
```

(4) Satır eylem hücresi. Şu bloğu:

```tsx
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="subtle"
                        className="!px-3 !py-1.5 text-xs"
                        busy={busy}
                        disabled={upgrading}
                        onClick={() => upgradeLinux("apt", [p.name], "root")}
                      >
                        Güncelle
                      </Button>
                    </td>
```

şununla değiştir:

```tsx
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <CopyCommandIcon source="apt" name={p.name} />
                        <Button
                          variant="subtle"
                          className="!px-3 !py-1.5 text-xs"
                          busy={busy}
                          disabled={upgrading}
                          onClick={() => upgradeLinux("apt", [p.name], "root")}
                        >
                          Güncelle
                        </Button>
                      </div>
                    </td>
```

`src/components/LinuxApplicationsView.tsx` — dört değişiklik.

(1) `import { Badge, Button, Card, EmptyState } from "./ui";` satırından sonra ekle:

```tsx
import { CopyCommandIcon, ManualCommandButton } from "./ManualCommandButton";
```

(2) Başlık eylem satırı. Şu bloğu:

```tsx
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            onClick={() => refreshLinuxApps()}
            busy={linuxAppsLoading}
            disabled={upgrading}
          >
```

şununla değiştir:

```tsx
        <div className="flex items-center gap-2">
          <ManualCommandButton source="apt" selection={[...selected]} />
          <Button
            variant="ghost"
            onClick={() => refreshLinuxApps()}
            busy={linuxAppsLoading}
            disabled={upgrading}
          >
```

(3) Sütun genişliği. Şu satırı:

```tsx
                <th className="w-32 px-4 py-3" />
```

şununla değiştir:

```tsx
                <th className="w-44 px-4 py-3" />
```

(4) Satır eylem hücresi. Şu bloğu:

```tsx
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="subtle"
                        className="!px-3 !py-1.5 text-xs"
                        busy={busy}
                        disabled={upgrading}
                        onClick={() => upgradeLinux("apt", [app.packageName], "root")}
                      >
                        Güncelle
                      </Button>
                    </td>
```

şununla değiştir:

```tsx
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <CopyCommandIcon source="apt" name={app.packageName} />
                        <Button
                          variant="subtle"
                          className="!px-3 !py-1.5 text-xs"
                          busy={busy}
                          disabled={upgrading}
                          onClick={() => upgradeLinux("apt", [app.packageName], "root")}
                        >
                          Güncelle
                        </Button>
                      </div>
                    </td>
```

`src/components/SnapView.tsx` — dört değişiklik.

(1) `import { Badge, Button, Card, EmptyState } from "./ui";` satırından sonra ekle:

```tsx
import { CopyCommandIcon, ManualCommandButton } from "./ManualCommandButton";
```

(2) Başlık eylem satırı. Şu bloğu:

```tsx
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={() => refreshSnap()} busy={snapLoading} disabled={upgrading}>
            <RefreshCw size={15} /> Yeniden Tara
          </Button>
```

şununla değiştir:

```tsx
        <div className="flex items-center gap-2">
          <ManualCommandButton source="snap" selection={[...selected]} />
          <Button variant="ghost" onClick={() => refreshSnap()} busy={snapLoading} disabled={upgrading}>
            <RefreshCw size={15} /> Yeniden Tara
          </Button>
```

(3) Sütun genişliği. Şu satırı:

```tsx
                <th className="w-32 px-4 py-3" />
```

şununla değiştir:

```tsx
                <th className="w-44 px-4 py-3" />
```

(4) Satır eylem hücresi. Şu bloğu:

```tsx
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="subtle"
                        className="!px-3 !py-1.5 text-xs"
                        busy={busy}
                        disabled={upgrading}
                        onClick={() => upgradeLinux("snap", [p.name], "root")}
                      >
                        Yenile
                      </Button>
                    </td>
```

şununla değiştir:

```tsx
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <CopyCommandIcon source="snap" name={p.name} />
                        <Button
                          variant="subtle"
                          className="!px-3 !py-1.5 text-xs"
                          busy={busy}
                          disabled={upgrading}
                          onClick={() => upgradeLinux("snap", [p.name], "root")}
                        >
                          Yenile
                        </Button>
                      </div>
                    </td>
```

`src/components/WingetView.tsx` — dört değişiklik.

(1) `import { SkipModal } from "./SkipModal";` satırından sonra ekle:

```tsx
import { CopyCommandIcon, ManualCommandButton } from "./ManualCommandButton";
```

(2) Başlık eylem satırı. Şu bloğu:

```tsx
        <div className="flex items-center gap-2">
          {skipped.length > 0 && (
```

şununla değiştir:

```tsx
        <div className="flex items-center gap-2">
          <ManualCommandButton source="winget" selection={[...selected]} />
          {skipped.length > 0 && (
```

(3) Sütun genişliği. Şu satırı:

```tsx
                <th className="w-44 px-4 py-3 text-right font-medium">Durum</th>
```

şununla değiştir:

```tsx
                <th className="w-60 px-4 py-3 text-right font-medium">Durum</th>
```

(4) "Durum" hücresi. Şu bloğu:

```tsx
                    <td className="px-4 py-3 text-right">
                      {run ? (
                        <span className="inline-flex items-center gap-2">
                          <PkgStatusBadge state={run} />
                          {run.status === "failed" && !upgrading && (
                            <Button
                              variant="subtle"
                              className="!px-2.5 !py-1 text-xs"
                              onClick={() => upgrade([p.id])}
                            >
                              Tekrar dene
                            </Button>
                          )}
                        </span>
                      ) : (
                        <Button
                          variant="subtle"
                          className="!px-3 !py-1.5 text-xs"
                          disabled={upgrading}
                          onClick={() => upgrade([p.id])}
                        >
                          Güncelle
                        </Button>
                      )}
                    </td>
```

şununla değiştir:

```tsx
                    <td className="px-4 py-3 text-right">
                      <span className="inline-flex items-center gap-2">
                        <CopyCommandIcon source="winget" name={p.id} />
                        {run ? (
                          <>
                            <PkgStatusBadge state={run} />
                            {run.status === "failed" && !upgrading && (
                              <Button
                                variant="subtle"
                                className="!px-2.5 !py-1 text-xs"
                                onClick={() => upgrade([p.id])}
                              >
                                Tekrar dene
                              </Button>
                            )}
                          </>
                        ) : (
                          <Button
                            variant="subtle"
                            className="!px-3 !py-1.5 text-xs"
                            disabled={upgrading}
                            onClick={() => upgrade([p.id])}
                          >
                            Güncelle
                          </Button>
                        )}
                      </span>
                    </td>
```

`src/components/WindowsUpdateView.tsx` — iki değişiklik (yalnız bölüm düğmesi; satır simgesi yok).

(1) `import { Badge, Button, Card, EmptyState } from "./ui";` satırından sonra ekle:

```tsx
import { ManualCommandButton } from "./ManualCommandButton";
```

(2) Başlık eylem satırı. Şu bloğu:

```tsx
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={() => api.openWindowsUpdateSettings()}>
            <ExternalLink size={15} /> Ayarları Aç
          </Button>
```

şununla değiştir:

```tsx
        <div className="flex items-center gap-2">
          <ManualCommandButton source="windows-update" selection={[]} />
          <Button variant="ghost" onClick={() => api.openWindowsUpdateSettings()}>
            <ExternalLink size={15} /> Ayarları Aç
          </Button>
```

Run: `npm test -- src/components/AptView.test.tsx src/components/WingetView.test.tsx 2>&1 | tail -12`
Expected: `Test Files  2 passed (2)`, `Tests  5 passed (5)`.

- [ ] **Step 7: Tüm testleri koş ve derle**

Run: `npm test 2>&1 | tail -10`
Expected: `Test Files  18 passed (18)`, `Tests  74 passed (74)`; uyarı yok.

Run: `npm run build 2>&1 | tail -8`
Expected: `tsc` hata ve uyarı satırı yok; `✓ built in` satırı.

- [ ] **Step 8: Commit**

```bash
git add src/lib/manualCommands.ts src/lib/manualCommands.test.ts src/components/ManualCommandButton.tsx src/components/ManualCommandButton.test.tsx src/components/AptView.tsx src/components/AptView.test.tsx src/components/LinuxApplicationsView.tsx src/components/SnapView.tsx src/components/WingetView.tsx src/components/WingetView.test.tsx src/components/WindowsUpdateView.tsx
git commit -m "feat(ui): elle guncelleme komutlari - bolum dugmesi ve satir simgesi"
```

Run: `git log --oneline -1`
Expected: `<kısa sha> feat(ui): elle guncelleme komutlari - bolum dugmesi ve satir simgesi`.

---

### Task 10: Windows Update taraması açılışta yapılır (D5.2)

**Files:**
- Modify: `src/store.tsx` (yalnız açılış taraması etkisi: Windows dalına bir çağrı, bağımlılık dizisine bir ad)
- Modify (genişlet): `src/store.test.tsx` (+3 test; import satırları, `vi.hoisted` bloğu ve `vi.mock("./lib/api", …)` fabrikası değişmez)

**Karar:** Kullanıcı kararı (24.11.2026): Windows'ta Windows Update taraması da uygulama açılışında yapılır. Neden: Görev 5'ten sonra Dashboard bir kaynak taranmadan "Güncel" demez; Windows Update ise bugüne dek yalnız Windows Update sayfasındaki "Tara" düğmesiyle tarandığı için her açılışta Genel Bakış başlığı "1 kaynak henüz taranmadı" derdi. Spec'te yeni madde yok: bu görev D5.2'nin Windows'ta işlemesini tamamlar.

**`src/App.test.tsx` DEĞİŞMEZ.** O dosya `./store`'u topluca sahteler (`useStore: () => mocks.state`) ve `StoreProvider`'ı çocukları olduğu gibi geçiren bir bileşenle değiştirir (Görev 6 Step 1); gerçek `StoreProvider` hiç koşmadığı için açılış etkisi orada yürütülmez. Ayrıca o dosyada `./lib/api` sahtesi yoktur (bileşenler gerçek köprü modülünü içe aktarır), yani "toplu `./lib/api` mock'unda işlev eksik" durumu söz konusu değildir. Bu görev yeni store alanı eklemediği için mock durumu listesi de aynı kalır. `Dashboard.test.tsx` değişmez: oradaki "Windows Update henüz taranmadıysa Güncel denmez" testi store'u sahteler (`setState({ platform: "windows", wu: null })`), gerçek açılışı koşturmaz.

**Interfaces:**
- Consumes: `refreshWindowsUpdates` (mevcut; Görev 9 sonrası kodda da bugünkü haliyle durur ve Windows Update sayfasındaki "Tara" düğmesinin çağırdığı işlevdir): `setWuLoading(true)`, `setWuError(null)`, `setWu(await api.windowsUpdatesScan())`; hata yakalanır → `setWuError(errText(e))`; `finally` → `setWuLoading(false)`. Görev 5'in Dashboard'unun `scanState`'e verdiği `wu`, `wuLoading`, `wuError` alanları.
- Produces:
  - `platform === "windows"` olduğunda açılış etkisi, `refreshWinget` ve `refreshSkipped` çağrılarının yanında `refreshWindowsUpdates().catch(() => {})` çağrısını bir kez yapar (üçü de birbirini beklemeden başlar; Linux dalındaki dört çağrı gibi). `"linux"` ve `"unknown"` dallarına dokunulmaz.
  - `Store` arayüzü, state'ler ve provider değeri değişmez; yeni alan, yeni eylem ya da yeni günlük satırı eklenmez. Yeni hata alanı gerekmez: `wuError` zaten vardır ve `scanState` hata doluyken `"failed"` döner.
  - Başarısız açılış taraması: `refreshWindowsUpdates`'in kendi `catch`'i `wuError`'ı doldurur; `wu` `null`, `wuLoading` `false` kalır → `scanState` sonucu `"failed"` → kartta "Taranamadı", başlıkta "1 kaynak taranamadı." (arka ucun zaman aşımı hatası da bu yoldan geçer). Uygulama açık kalır; yakalanmamış söz reddi oluşmaz.
  - Kullanıcının gördüğü: Windows Update taraması bitene kadar Genel Bakış başlığı "Güncellemeler taranıyor…" der (tarama uzun sürebilir; `WindowsUpdateView`'daki mevcut metin "bir dakikaya kadar sürebilir" der). Windows Update sayfası açıldığında tarama sürüyorsa "Windows Update taranıyor…" görünür ve "Tara" düğmesi meşguldür; bittiyse sonuç ya da hata kartı görünür. `WindowsUpdateView` değişmez: "Henüz tarama yapılmadı" boş durumu kodda yerinde kalır (normal kullanımda artık görünmez) ve bu görünüme "Taranamadı" dalı eklenmez.
- Beklenen frontend test sayısı görev sonunda: **77** (+3 `store.test.tsx`: 6 → 9).
- Elle doğrulama (uygulayıcı yapmaz): davranış Windows'a özgüdür ve bu makinede koşamaz. Windows'ta açılış denetleyici ya da kullanıcı tarafından yapılır: Windows Update sayfası açılmadan Genel Bakış başlığı "Güncellemeler taranıyor…" ile başlar, Windows Update taraması bitince "Sistem güncel görünüyor." ya da bekleyen güncelleme sayısına döner; "1 kaynak henüz taranmadı" cümlesi görünmez.

- [ ] **Step 1: RED — açılışta Windows Update taraması testleri**

`src/store.test.tsx` dosyasında tek ekleme. Dosyanın sonundaki şu satırları çapa olarak kullan:

```tsx
    expect(mocks.api.npmUpgrade).toHaveBeenCalledTimes(1);
    expect(mocks.api.aptUpgrade).toHaveBeenCalledTimes(1);
    expect(mocks.api.snapRefresh).not.toHaveBeenCalled();
    expect(screen.getByText("upgrading: false")).toBeInTheDocument();
  });
});
```

Şununla değiştir (mevcut `describe("StoreProvider — Linux güncelleme zinciri (D4.3)", …)` aynen kalır, ardına yeni blok eklenir):

```tsx
    expect(mocks.api.npmUpgrade).toHaveBeenCalledTimes(1);
    expect(mocks.api.aptUpgrade).toHaveBeenCalledTimes(1);
    expect(mocks.api.snapRefresh).not.toHaveBeenCalled();
    expect(screen.getByText("upgrading: false")).toBeInTheDocument();
  });
});

/** Windows Update tarama alanlarını ekrana yazan ölçüm bileşeni. */
function WuProbe() {
  const { wu, wuLoading, wuError } = useStore();
  return (
    <div>
      <span>wu: {wu === null ? "null" : `${wu.length}`}</span>
      <span>wuLoading: {String(wuLoading)}</span>
      <span>wuError: {wuError ?? "null"}</span>
    </div>
  );
}

/** Mağazayı verilen platformda açar ve açılış taramalarının başlamasını bekler. */
async function mountOnPlatform(platform: "windows" | "linux") {
  mocks.detectPlatform.mockResolvedValue(platform);
  render(
    <StoreProvider>
      <WuProbe />
    </StoreProvider>,
  );
  await act(async () => {});
}

describe("StoreProvider — açılışta Windows Update taraması (D5.2)", () => {
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("Windows'ta açılış Windows Update taramasını bir kez başlatır", async () => {
    await mountOnPlatform("windows");
    expect(mocks.api.windowsUpdatesScan).toHaveBeenCalledTimes(1);
    // Mevcut iki açılış taraması yerinde kalır; aynı zamanda etkinin koştuğunun kanıtıdır.
    expect(mocks.api.wingetListUpgrades).toHaveBeenCalledTimes(1);
    expect(mocks.api.skipListGet).toHaveBeenCalledTimes(1);
  });

  it("Linux'ta açılış Windows Update taramasını hiç başlatmaz", async () => {
    await mountOnPlatform("linux");
    // Linux taraması başladı (etkinin koştuğunun kanıtı); Windows taraması hiç çağrılmadı.
    expect(mocks.api.aptListUpgrades).toHaveBeenCalledTimes(1);
    expect(mocks.api.windowsUpdatesScan).not.toHaveBeenCalled();
  });

  it("Windows'ta başarısız açılış taraması wuError'ı doldurur (Taranamadı durumu)", async () => {
    mocks.api.windowsUpdatesScan.mockRejectedValue("Windows Update hizmetine erişilemedi.");
    await mountOnPlatform("windows");
    expect(screen.getByText("wuError: Windows Update hizmetine erişilemedi.")).toBeInTheDocument();
    expect(screen.getByText("wuLoading: false")).toBeInTheDocument();
    expect(screen.getByText("wu: null")).toBeInTheDocument();
  });
});
```

Üçüncü test şunu sabitler: açılış taraması doğrudan bir `api.windowsUpdatesScan` çağrısı değil, `refreshWindowsUpdates` üzerinden yapılır. Doğrudan çağrı olsaydı başarısızlık yutulur, `wuError` boş kalır ve Dashboard "henüz taranmadı" derdi — Görev 5'in kaldırdığı yanıltıcı durum geri gelirdi.

Import eklemeye gerek yok: `act`, `render`, `screen`, `afterEach`, `describe`, `expect`, `it`, `vi`, `StoreProvider` ve `useStore` dosyanın başında zaten içe aktarılmıştır (Görev 4 Step 1). Toplu `./lib/api` sahtesi de değişmez: `windowsUpdatesScan: resolved([])` Görev 4 Step 1'den beri sahtenin içinde. Platform, Görev 6'daki `mountLinuxChain`'in yaptığı gibi test başına verilir (`mocks.detectPlatform.mockResolvedValue(...)`); `afterEach`'teki `vi.resetAllMocks()` (dosyadaki iki `describe` bloğunda olduğu gibi) `detectPlatform`'ı `"unknown"` varsayılanına döndürür, hiçbir test sıraya bağımlı değildir.

Run: `npm test -- src/store.test.tsx 2>&1 | tail -40`
Expected: `Tests  2 failed | 7 passed (9)`. Düşenler: "Windows'ta açılış Windows Update taramasını bir kez başlatır" — `windowsUpdatesScan` hiç çağrılmıyor (`expected 1, received 0`); "Windows'ta başarısız açılış taraması wuError'ı doldurur (Taranamadı durumu)" — `Unable to find an element with the text: wuError: Windows Update hizmetine erişilemedi.` (tarama başlamadığı için `wuError` `null` kalır). Geçen yedisi: üç dinleyici/kapatma testi, üç zincir testi ve "Linux'ta açılış …" — mevcut doğru davranışı sabitler. Uyarı yok.

- [ ] **Step 2: Açılış etkisine Windows Update taramasını ekle; testlerin geçtiğini gör**

`src/store.tsx` — tek değişiklik. Açılış taraması etkisinin tamamını şununla değiştir. Çevre çapaları: bir önceki kod satırı `const clearLogs = useCallback(() => setLogs([]), []);`, bir sonraki kod satırı `return (`.

Önce (Görev 9 sonrası kod; Görev 4, 6 ve 8 bu etkiye dokunmaz, bugünkü `src/store.tsx`'tekiyle satır satır aynı — yaklaşık satır 709–720):

```ts
  // İlk açılışta platform'a göre ilgili taramayı başlat.
  useEffect(() => {
    if (platform === "windows") {
      refreshWinget().catch(() => {});
      refreshSkipped().catch(() => {});
    } else if (platform === "linux") {
      refreshApt().catch(() => {});
      refreshLinuxApps().catch(() => {});
      refreshSnap().catch(() => {});
      refreshNpm().catch(() => {});
    }
  }, [platform, refreshWinget, refreshSkipped, refreshApt, refreshLinuxApps, refreshSnap, refreshNpm]);
```

Sonra (Linux dalı aynen kalır; Windows dalına bir satır, bağımlılık dizisine bir ad eklenir; bağımlılık dizisi tek satıra sığmadığı için satır satır yazılır):

```ts
  // İlk açılışta platform'a göre ilgili taramayı başlat. Windows'ta Windows Update
  // de açılışta taranır (D5.2): her kaynağın sonucu bilinmeden Genel Bakış
  // "güncel" diyemez; tarama yalnız "Tara" düğmesine bağlı kalsaydı başlık Windows
  // Update sayfası açılana kadar "1 kaynak henüz taranmadı" derdi.
  useEffect(() => {
    if (platform === "windows") {
      refreshWinget().catch(() => {});
      refreshSkipped().catch(() => {});
      refreshWindowsUpdates().catch(() => {});
    } else if (platform === "linux") {
      refreshApt().catch(() => {});
      refreshLinuxApps().catch(() => {});
      refreshSnap().catch(() => {});
      refreshNpm().catch(() => {});
    }
  }, [
    platform,
    refreshWinget,
    refreshSkipped,
    refreshWindowsUpdates,
    refreshApt,
    refreshLinuxApps,
    refreshSnap,
    refreshNpm,
  ]);
```

`refreshWindowsUpdates` bu etkiden önce tanımlıdır (`useCallback(..., [])`, kimliği sabit); tanımına dokunulmaz. Etkideki `.catch(() => {})` kardeş çağrılarındaki ile aynı biçimdedir: `refreshWindowsUpdates` hatayı kendi içinde yakaladığı için bu `catch` normalde hiç çalışmaz.

Run: `npm test -- src/store.test.tsx 2>&1 | tail -12`
Expected: `Tests  9 passed (9)`; uyarı yok.

- [ ] **Step 3: Tüm testleri koş ve derle**

Run: `npm test 2>&1 | tail -10`
Expected: `Test Files  18 passed (18)`, `Tests  77 passed (77)`; uyarı yok.

Run: `npm run build 2>&1 | tail -8`
Expected: `tsc` hata ve uyarı satırı yok; `✓ built in` satırı.

- [ ] **Step 4: Commit**

Run: `git status --short` — yalnız bu görevin dosyaları görünmeli; yabancı değişiklik varsa DUR (NEEDS_CONTEXT), hiçbir şey stage etme.
Expected: listede yalnız `src/store.tsx` ve `src/store.test.tsx` vardır. Liste bundan farklıysa dur; hiçbir `git add` koşma.

```bash
git add src/store.tsx src/store.test.tsx
git commit -m "feat(store): Windows Update taramasi acilista yapilir"
```

Run: `git log --oneline -1`
Expected: `<kısa sha> feat(store): Windows Update taramasi acilista yapilir`.

---

## Doğrulama Özeti

Tüm npm komutları depo kökünden, Rust komutları `src-tauri/` dizininden koşar. Beklenen sayılar görev sırasına göredir (erken adımlar 1 → 3; Plan 1 bittikten sonra 2 → 4 → 5 → 6 → 7 → 8 → 9 → 10).

| Görev | Ne doğrulanır | Komut → beklenen | Nerede |
|---|---|---|---|
| 1 | `npm test` çalışır; CI'da koşar | `npm test` → `Tests  4 passed (4)`; `npm run build` temiz; `grep -c 'run: npm test' .github/workflows/build.yml` → `1` | yerelde, CI'da |
| 2 | Günlük: alt başlık, seçilebilir metin, "Tümünü Kopyala" | `npm test` → erken Görev 3 koştuysa (normal durum) `Tests  12 passed (12)`, aksi halde `Tests  10 passed (10)`; `cargo build` uyarısız; `Cargo.lock` `tauri 2.11.2` | yerelde; elle Linux'ta yapıştırma (denetleyici) |
| 3 | Siyah kare (#17) | `cargo test --bin updateflow` → `test result: ok. 3 passed`; `npm test` → erken koşuyorsa (normal durum: Görev 2 henüz yapılmadı) `Tests  6 passed (6)`, Görev 2'den sonra koşuyorsa `Tests  12 passed (12)`; açılış testi ekran görüntüsü | yerelde; görsel doğrulama (denetleyici) |
| 4 | Dinleyici ömrü, kapatma onayı diyaloğu | `npm test` → `Tests  19 passed (19)` | yerelde |
| 5 | Dürüst tarama durumu, "Taranamadı", Dashboard, güvenlik kartı | `npm test` → `Tests  40 passed (40)` | yerelde; elle tarama hatası görünümü |
| 6 | Açılış iskeleti, tek `upgrading` | `npm test` → `Tests  46 passed (46)` | yerelde |
| 7 | Esc ve dışarı tıklama (SkipModal, iptal menüsü); güncelleme bitince iptal menüsünün kapanması | `npm test` → `Tests  52 passed (52)` | yerelde |
| 8 | Sürüm numarası ve sürüm notları | `npm test` → `Tests  59 passed (59)` | yerelde; elle kurulu .deb ile |
| 9 | Elle güncelleme komutları | `npm test` → `Tests  74 passed (74)` | yerelde; elle Linux terminalinde |
| 10 | Windows Update taraması açılışta yapılır (yalnız Windows'ta) | `npm test` → `Tests  77 passed (77)` | yerelde; elle Windows'ta açılış (kullanıcı) |

Plan sonu: `npm test` → `Test Files  18 passed (18)`, `Tests  77 passed (77)`; `npm run build` temiz; `cd src-tauri && cargo build` uyarısız.

## Bu Planın Kapsamı Dışında

- npm Global'in kaldırılması (D9) — Plan 3. Bu plan npm komutlarını, `NpmView`'ı ve Dashboard'daki npm kartını olduğu gibi korur.
- Günlük durumunun ayrı bağlamı (D10) — Plan 3.
- Sürüm numarasının 0.6.0 yapılması, `CHANGELOG`'daki 0.6.0 tarihi, ROADMAP ve README güncellemesi — Plan 3.
- Arka uç tarafı: `close-requested`/`exit_app`, `UpgradeOutcome`, tek komut kaydı, taramaların hata döndürmesi (D1, D2, D4.4, D5.1 arka uç) — Plan 1.
- Durdurma tasarımı ve yetkili güncelleme akışı — Faz E.
- Windows Update görünümünün liste kartına "Taranamadı" dalı eklenmez: spec D5.1 yalnız `WingetView` ve `AptView`'ı adlandırır; bu görünümde hata kartı ve "Henüz tarama yapılmadı" durumu yerinde kalır. Görev 10'dan sonra "Henüz tarama yapılmadı" durumu açılış taraması yüzünden normal kullanımda görünmez; kodu yerinde kalır.
