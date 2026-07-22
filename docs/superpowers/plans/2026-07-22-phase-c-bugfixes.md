# Faz C — Bug Fix'ler (v0.5.1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Issue #7 (npm global paketleri güncellenmiyor) ve Issue #6 (Linux İptal butonu davranışı + "Zorla Durdur" buton adı) çözülür.

**Architecture:** İki bağımsız bug fix. (1) npm: `npm update -g` yerine `npm install -g pkg@latest` kullanılır (semver aralığı sorunu). (2) LogView'daki CancelButton/KillWingetButton Linux'ta gizlenir (Windows-specific), KillWingetButton metni zaten Faz B'de düzeltilmişti.

**Tech Stack:** Rust (Linux backend), React/TypeScript (frontend).

**Spec:** `docs/superpowers/specs/2026-07-22-master-development-plan-design.md` (Faz C bölümü)
**Bağımlılık:** Faz B tamamlanmış olmalı.

---

## Root Cause Analizi

### Bug 1 — npm global güncellenmiyor (Issue #7)

**Kod** (`src-tauri/src/linux/mod.rs:168-177`):
```rust
pub async fn npm_upgrade(app: AppHandle, pkgs: Vec<String>) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut args: Vec<String> = vec!["update".into(), "-g".into()];
        args.extend(pkgs);
        ...
        stream::run_and_stream(&app, "npm", &arg_refs)
    })
```

**Root cause:** `npm update -g <pkg>` paketi **en son sürüme** (latest) güncellemez. npm'in `update` komutu `package.json`'daki semver aralığına göre "wanted" sürümüne günceller. Global paketlerde semver aralığı genellikle `^x.y.z` olduğundan, major sürüm atlamaları yapmaz. Kullanıcı "güncellenmiyor" görür çünkü `latest` ile `wanted` farklıdır (NpmView'da "Wanted" ve "Latest" sütunları ayrı gösterilir).

**Fix:** `npm install -g pkg@latest` kullan. `install` semver aralığını yok sayar, `@latest` en son sürüme kurar. Boş liste (tümü) durumunda önce `npm outdated --json` ile paket listesi çekilir, her birine `install -g pkg@latest` uygulanır.

### Bug 2 — Linux İptal butonu (Issue #6)

**Kod** (`src/components/LogView.tsx:5,23-24`):
```tsx
import { CancelButton, KillWingetButton } from "./RunControls";
...
<CancelButton />
<KillWingetButton />
```

**Root cause:** `CancelButton` ve `KillWingetButton` Windows winget cancel'ı (`cancel_upgrade` → `kill_active_child` → `taskkill`) çağırır. Bu komutlar Windows-specific. LogView'da **platform kontrolü olmadan** gösteriliyor — Linux'ta da görünür ama basınca hiçbir şey yapmaz (taskkill yok, winget yok).

**Fix:** LogView'da `CancelButton` ve `KillWingetButton`'u `platform === "windows"` ile koşullu göster.

---

## File Structure

| Dosya | Aksiyon | Sorumluluk |
|-------|--------|------------|
| `src-tauri/src/linux/mod.rs` | Modify (satır 168-177 `npm_upgrade`) | `npm install -g pkg@latest` kullanımı |
| `src/components/LogView.tsx` | Modify (satır 5, 23-24) | Platform kontrolü ile buton gizleme |

---

## Ön Hazırlık

- [ ] **P0: Faz B tamamlanmış olduğunu doğrula**

```bash
git checkout main
git pull origin main
git log --oneline -5
git tag --list "v0.5.0"
```

Expected: Faz B commit'leri + `v0.5.0` tag. Yoksa **DUR** — önce Faz B'yi bitir.

- [ ] **P1: Çalışma branch'i oluştur**

```bash
git checkout -b fix/phase-c-bugs
```

---

## Task 1: npm Global Fix — `install -g pkg@latest` (TDD)

**Files:**
- Modify: `src-tauri/src/linux/mod.rs` (satır 168-177 `npm_upgrade`)

- [ ] **Step 1: Mevcut npm_upgrade davranışını anla**

```bash
powershell -Command "Get-Content src-tauri/src/linux/mod.rs | Select-Object -Index (167..176)"
```

Expected: mevcut `npm_upgrade` — `["update", "-g"] + pkgs` argümanları.

- [ ] **Step 2: `npm_upgrade`'ı `install -g pkg@latest` kullanacak şekilde değiştir**

`src-tauri/src/linux/mod.rs` satır 165-177'deki `npm_upgrade` fonksiyonu:

```rust
/// Global npm paketlerini KULLANICI yetkisiyle günceller (root DEĞİL).
/// npm root ile çalıştırılmamalı — izin yapısını bozar.
#[tauri::command]
pub async fn npm_upgrade(app: AppHandle, pkgs: Vec<String>) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut args: Vec<String> = vec!["update".into(), "-g".into()];
        args.extend(pkgs);
        let arg_refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
        stream::run_and_stream(&app, "npm", &arg_refs)
    })
    .await
    .map_err(|e| e.to_string())?
}
```

Şununla değiştir (`install -g pkg@latest`, boş liste → tüm outdated paketler):

```rust
/// Global npm paketlerini en son sürüme (latest) günceller (KULLANICI yetkisi).
///
/// Önemli: `npm update -g` paketleri "latest" değil semver aralığındaki "wanted"
/// sürümüne günceller — major atlamaları yapmaz, bu yüzden "güncellenmiyor"
/// görünür. Bunun yerine `npm install -g pkg@latest` kullanırız: semver aralığını
/// yok sayar, her paketi en son sürüme kurar.
///
/// `pkgs` boşsa önce `npm outdated --json` ile güncellenebilir paket listesi
/// çekilir, her birine `install -g pkg@latest` uygulanır.
#[tauri::command]
pub async fn npm_upgrade(app: AppHandle, pkgs: Vec<String>) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let names = if pkgs.is_empty() {
            // Boş istek: güncellenebilir tüm global paketleri bul.
            list_outdated_npm_names()?
        } else {
            pkgs
        };
        if names.is_empty() {
            return Ok(true);
        }
        let mut all_ok = true;
        for name in &names {
            emit(&app, format!("— {name} —"), "info");
            // install -g <name>@latest: semver aralığını yok say, en son sürüme kur.
            let args: Vec<&str> = vec!["install", "-g", &format!("{name}@latest")];
            let ok = stream::run_and_stream(&app, "npm", &args)?;
            if !ok {
                emit(&app, format!("{name} güncellenemedi."), "error");
                all_ok = false;
            }
        }
        Ok(all_ok)
    })
    .await
    .map_err(|e| e.to_string())?
}
```

- [ ] **Step 3: `list_outdated_npm_names` helper ekle**

`npm_upgrade`'dan ÖNCE (npm komutları bölümünde) helper ekle:

```rust
/// `npm outdated -g --json` çıktısından güncellenebilir paket adlarını döndürür.
fn list_outdated_npm_names() -> Result<Vec<String>, String> {
    check_binary("npm")?;
    let out = std::process::Command::new("npm")
        .args(["outdated", "-g", "--depth=0", "--json"])
        .output()
        .map_err(|e| format!("npm çalıştırılamadı: {e}"))?;
    let text = String::from_utf8_lossy(&out.stdout).to_string();
    Ok(parse_npm_outdated(&text)
        .into_iter()
        .map(|p| p.name)
        .collect())
}
```

Not: `parse_npm_outdated` zaten `npm.rs`'te tanımlı ve `mod.rs` satır 26'da import edilmiş (`use self::npm::{parse_npm_outdated, NpmPackage};`).

- [ ] **Step 4: `emit` helper'ı var mı doğrula**

`mod.rs`'te `emit` fonksiyonu tanımlı değil — `stream.rs`'te kendi `emit`'i var (private). `mod.rs`'e bir `emit` helper ekle (npm_upgrade log satırları için). `npm_list_outdated` fonksiyonundan ÖNCE ekle:

```rust
/// `update-log` olayıyla arayüze bir satır gönderir.
fn emit(app: &AppHandle, line: String, kind: &str) {
    use tauri::Emitter;
    let _ = app.emit(
        "update-log",
        serde_json::json!({ "line": line, "kind": kind }),
    );
}
```

**DUR koşulu:** Eğer `AppHandle` zaten import değilse (satır 21 `use tauri::AppHandle;` mevcut), `Emitter` trait'ini import et. `serde_json` da dependency olarak mevcut olmalı (Cargo.toml'de zaten var — npm.rs kullanıyor).

- [ ] **Step 5: Linux derleme doğrula**

Bu kod `#[cfg(target_os="linux")]` modülünde. Windows'ta derlenmez. WSL erişimin varsa:

```bash
# WSL:
cd src-tauri && cargo check 2>&1 | grep -E "Finished|error"
```

Expected: `Finished`.

Eğer WSL yoksa, kodu dikkatlice gözden geçir — `check_binary`, `parse_npm_outdated`, `stream::run_and_stream` hepsi mevcut. `emit` helper Step 4'te eklendi.

- [ ] **Step 6: Windows derleme doğrulaması (modül derlenmemeli)**

Windows'ta `linux/mod.rs` derlenmez (`#[cfg(target_os="linux")] mod linux;` lib.rs satır 7-8). Doğrula:

```bash
cd src-tauri && cargo check 2>&1 | findstr /C:"Finished" /C:"error"
```

Expected: `Finished`, linux modülüyle ilgili error yok.

- [ ] **Step 7: Commit**

```bash
git add src-tauri/src/linux/mod.rs
git commit -m "fix(npm): npm install -g pkg@latest kullan (Issue #7)

npm update -g paketleri 'latest' değil semver aralığındaki 'wanted' sürümüne
günceller — major atlamaları yapmaz, bu yüzden 'güncellenmiyor' görünür.
npm install -g pkg@latest semver aralığını yok sayar, en son sürüme kurar.
Boş istekte önce npm outdated ile paket listesi çekilir, her birine install
uygulanır.

Issue #7 (npm global paketleri güncellenmiyor)"
```

---

## Task 2: LogView'da Linux'ta İptal Butonunu Gizle (Issue #6)

**Files:**
- Modify: `src/components/LogView.tsx` (satır 5, 23-24)

`CancelButton` ve `KillWingetButton` Windows winget cancel'ı çağırır. LogView'da platform kontrolü olmadan gösteriliyor — Linux'ta işe yaramaz. Platform kontrolü ile gizlenir.

- [ ] **Step 1: LogView.tsx'i oku**

```bash
powershell -Command "Get-Content src/components/LogView.tsx | Select-Object -First 40"
```

Mevcut yapıyı gör (import satır 5, butonlar 23-24).

- [ ] **Step 2: LogView.tsx'e platform kontrolü ekle**

`src/components/LogView.tsx`. Önce store'dan `platform` al. Mevcut component destructuring'i bul (muhtemelen `const { ... } = useStore();`). `platform` ekle.

Eğer LogView `useStore` kullanmıyorsa, import ve kullan ekle:

```typescript
import { useStore } from "../store";
```

Component içinde:

```typescript
export function LogView() {
  const { platform } = useStore();
  // ... mevcut kod ...
```

- [ ] **Step 3: CancelButton ve KillWingetButton'u platform ile sar**

Mevcut (satır 23-24):

```tsx
          <CancelButton />
          <KillWingetButton />
```

Platform kontrolü ile sar (sadece Windows'ta göster):

```tsx
          {platform === "windows" && (
            <>
              <CancelButton />
              <KillWingetButton />
            </>
          )}
```

- [ ] **Step 4: Linux'ta bilgilendirme mesajı ekle (opsiyonel ama iyi UX)**

Linux'ta İptal butonu yok; bunun yerine kısa açıklama göster. CancelButton/KillWingetButton gizlenen bloğun `else` dalında:

```tsx
          {platform === "windows" ? (
            <>
              <CancelButton />
              <KillWingetButton />
            </>
          ) : (
            <span className="text-xs text-slate-500">
              Linux güncellemeleri (apt/snap) root işlemidir; çalışırken iptal
              desteklenmez.
            </span>
          )}
```

- [ ] **Step 5: Typecheck**

```bash
npm run typecheck
```

Expected: hata yok. Eğer `platform` store'da tanımsızsa, store.tsx Store interface'inde `platform: Platform` olduğunu doğrula (zaten var, satır 28).

- [ ] **Step 6: Commit**

```bash
git add src/components/LogView.tsx
git commit -m "fix(ui): Linux'ta winget iptal butonlarini gizle (Issue #6)

CancelButton ve KillWingetButton Windows winget cancel'ı çağırır (taskkill).
Linux'ta (apt/snap) bu komutlar çalışmaz — butonlar no-op'dı. Platform
kontrolü ile Linux'ta gizlenip yerine bilgilendirme mesajı konuldu.

Issue #6 (İptal işlemi gerçekten iptal ediyor mu — Linux tarafı)"
```

---

## Task 3: Versiyon Bump + Final Doğrulama + PR

**Files:**
- Modify: `src-tauri/Cargo.toml`, `package.json`, `src-tauri/tauri.conf.json`

- [ ] **Step 1: Versiyon 0.5.0 → 0.5.1**

```bash
powershell -Command "(Get-Content src-tauri/Cargo.toml) -replace 'version = \"0.5.0\"', 'version = \"0.5.1\"' | Set-Content src-tauri/Cargo.toml"
powershell -Command "(Get-Content package.json) -replace '\"version\": \"0.5.0\"', '\"version\": \"0.5.1\"' | Set-Content package.json"
powershell -Command "(Get-Content src-tauri/tauri.conf.json) -replace '\"version\": \"0.5.0\"', '\"version\": \"0.5.1\"' | Set-Content src-tauri/tauri.conf.json"
```

- [ ] **Step 2: Tüm testler pass**

```bash
cd src-tauri && cargo test 2>&1 | findstr /C:"test result"
```

Expected: `test result: ok.`

- [ ] **Step 3: Windows derleme**

```bash
cd src-tauri && cargo build 2>&1 | findstr /C:"Finished" /C:"error"
```

Expected: `Finished`.

- [ ] **Step 4: Frontend typecheck + build**

```bash
npm run typecheck && npm run build 2>&1 | findstr /C:"error" /C:"built"
```

Expected: hata yok, build başarılı.

- [ ] **Step 5: Versiyon commit**

```bash
git add src-tauri/Cargo.toml package.json src-tauri/tauri.conf.json
git commit -m "chore: v0.5.1 versiyon bump (Faz C)

npm global fix + Linux cancel buton gizleme."
```

- [ ] **Step 6: Branch'i push et**

```bash
git push -u origin fix/phase-c-bugs
```

- [ ] **Step 7: PR aç**

```bash
gh pr create --title "fix: Faz C — Bug fix'ler (v0.5.1)" --body "## Faz C: Bug Fix'ler (v0.5.1)

Ref spec: \`docs/superpowers/specs/2026-07-22-master-development-plan-design.md\`

### İçerik
- **#7 (npm global güncellenmiyor):** \`npm update -g\` → \`npm install -g pkg@latest\`. \`update\` semver aralığındaki 'wanted' sürümüne günceller (major atlama yok); \`install@latest\` en son sürüme kurar.
- **#6 (Linux İptal butonu):** LogView'da CancelButton/KillWingetButton Linux'ta gizlendi (Windows winget cancel'ı çağırıyor, Linux'ta no-op). Yerine bilgilendirme mesajı.
- **#6 (buton adı):** 'winget'i Durdur' → 'Zorla Durdur' (Faz B'de yapıldı, burada sadece Issue bağlantısı).

### Test
- [x] \`cargo test\` — regression pass
- [x] \`cargo build\` (Windows) — derleniyor
- [x] \`npm run typecheck\` — hata yok

### Not
npm fix'in gerçek ortamda doğrulanması (Linux makinede gerçek npm global paketi ile test) gereklidir. Windows'ta linux modülü derlenmediği için burada sadece derleme doğrulanır." --base main --head fix/phase-c-bugs
```

- [ ] **Step 8: CI bekle**

```bash
gh pr checks --watch
```

- [ ] **Step 9: Merge (CI yeşil)**

```bash
gh pr merge --squash --delete-branch --subject "fix: Faz C — Bug fix'ler (v0.5.1)"
```

- [ ] **Step 10: Tag + Release**

```bash
git checkout main && git pull origin main
git tag v0.5.1 && git push origin v0.5.1
```

- [ ] **Step 11: Issue'ları kapat**

```bash
gh issue close 6 --comment "Faz C (v0.5.1) ile çözüldü: Linux'ta winget iptal butonları gizlendi (Windows-specific), 'Zorla Durdur' metni düzeltildi."
gh issue close 7 --comment "Faz C (v0.5.1) ile çözüldü: npm install -g pkg@latest kullanılarak paketler en son sürüme güncelleniyor (npm update semver sınırlaması kaldırıldı)."
```

---

## Bitiş Kontrol Listesi

- [ ] `npm_upgrade` `install -g pkg@latest` kullanıyor
- [ ] Boş istekte tüm outdated paketler güncelleniyor
- [ ] LogView'da CancelButton/KillWingetButton Linux'ta gizli
- [ ] Linux'ta bilgilendirme mesajı görünüyor
- [ ] Tüm testler pass, build başarılı
- [ ] v0.5.1 tag + release
- [ ] Issue #6, #7 kapalı

**Tüm fazlar (A, B, C) tamamlandı.** Issue #6, #7, #8, #9 çözüldü.
