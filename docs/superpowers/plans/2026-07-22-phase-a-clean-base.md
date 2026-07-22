# Faz A — Temiz Taban (v0.4.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PR #10 (Linux uygulamalar sekmesi) merge ederek, dead branch'leri temizleyerek ve pin backend'ini kurtararak Faz B için temiz bir main tabanı oluşturmak.

**Architecture:** Üç ardışık adım: (1) hazır PR #10'u doğrudan merge et, (2) dead local branch'leri sil, (3) `feat/winget-pin`'in `parse_pin_list` parser'ı + 3 command'i mevcut main mimarisine TDD ile port et. Frontend dokunulmaz — Faz B'de yapılacak.

**Tech Stack:** Rust (Tauri 2 backend), Git/GitHub CLI (`gh`), `winget` CLI (Windows).

**Spec:** `docs/superpowers/specs/2026-07-22-master-development-plan-design.md` (Faz A bölümü)

---

## File Structure

Bu planda değişecek/dokunulacak dosyalar:

| Dosya | Aksiyon | Sorumluluk |
|-------|--------|------------|
| `src-tauri/src/winget.rs` | Modify (satır 211 öncesi fonksiyon + test modülüne 4 test) | `parse_pin_list` parser'ı + testleri |
| `src-tauri/src/commands.rs` | Modify (satır 10 import + yeni 3 command ekleme) | `winget_pin_add/remove/list` command'leri |
| `src-tauri/src/lib.rs` | Modify (satır 20-34 invoke_handler'a 3 kayıt) | Command kaydı |

**Dokunulmayacak** (Faz B'ye bırakılır): `src/store.tsx`, `src/lib/api.ts`, `src/components/WingetView.tsx`, `src/types.ts`.

---

## Ön Hazırlık

Bu planın başında şu ön koşullar sağlanmalı:

- [ ] **P0: Çalışma branch'i oluştur**

```bash
git checkout main
git pull origin main
git checkout -b feat/phase-a-clean-base
```

Doğrula:

```bash
git branch --show-current
```

Expected: `feat/phase-a-clean-base`

- [ ] **P1: Pin branch'inden kurtarılacak kodu referans dosyalara çıkar**

Pin branch'inin backend kodunu geçici dosyalara çıkarıp bu plan boyunca referans alacağız:

```bash
git show feat/winget-pin:src-tauri/src/winget.rs > .ref-pin-winget.rs
git show feat/winget-pin:src-tauri/src/commands.rs > .ref-pin-commands.rs
```

Doğrula:

```bash
git status --short
```

Expected: `.ref-pin-winget.rs` ve `.ref-pin-commands.rs` "Untracked" listesinde (commit etmeyeceğiz, sonunda sileceğiz).

---

## Task 1: PR #10 Merge (Linux Uygulamalar Sekmesi)

**Files:**
- Hiçbir dosyayı elle değiştirmiyoruz — `gh` ile merge.

Bu task bir ön koşul: PR #10 (`feat/linux-applications-tab`) hazır, MERGEABLE ve CI yeşil. Doğrudan merge edip Issue #8'i kapatıyoruz.

- [ ] **Step 1: PR #10 durumunu doğrula**

```bash
gh pr view 10 --json title,mergeable,mergeStateStatus,state,baseRefName,headRefName
```

Expected JSON içinde:
- `"state": "OPEN"`
- `"mergeable": "MERGEABLE"`
- `"mergeStateStatus": "CLEAN"` (veya `BEHIND` — bu durumda Step 2'de `--auto` kullan)
- `"baseRefName": "main"`, `"headRefName": "feat/linux-applications-tab"`

Eğer `mergeStateStatus` `"DIRTY"` veya `mergeable` `"CONFLICT"` ise **DUR** — kanka'ya sor. Manuel çakışma çözümü gerekir.

- [ ] **Step 2: CI check'lerini doğrula**

```bash
gh pr checks 10
```

Expected: tüm satırlar `pass` (yeşil). Eğer `fail` varsa **DUR** — kanka'ya sor.

- [ ] **Step 3: PR #10'u merge et (Issue #8'i kapatarak)**

```bash
gh pr merge 10 --squash --delete-branch --subject "feat: Linux uygulamalar sekmesi (PR #10, closes #8)" --body "Closes #8

Linux uygulamalar (apt/snap/npm) için merkezi panel.
 feat/linux-applications-tab branch'inden squashed merge."
```

Not: `--squash` tek temiz commit üretir; `--delete-branch` remote branch'i de siler; `closes #8` Issue #8'i otomatik kapatır.

- [ ] **Step 4: Local main'i güncelle**

```bash
git checkout main
git pull origin main
git log --oneline -3
```

Expected: en üst commit Linux uygulamalar sekmesiyle ilgili (PR #10 içeriği).

- [ ] **Step 5: Issue #8'in kapandığını doğrula**

```bash
gh issue view 8 --json state,closedAt
```

Expected: `"state": "CLOSED"`, `closedAt` dolu.

Eğer Issue #8 otomatik kapanmadıysa manuel kapat:

```bash
gh issue close 8 --comment "PR #10 ile çözüldü."
```

- [ ] **Step 6: Faz A branch'ini güncel main'e rebase et**

Ön hazırlıkta oluşturduğumuz `feat/phase-a-clean-base` branch'i PR #10 öncesi main'den çatallandı. Şimdi güncel main'e getirmem lazım:

```bash
git checkout feat/phase-a-clean-base
git rebase main
git log --oneline -3
```

Expected: branch'in en üst commit'i Linux uygulamalar sekmesi merge commit'i (PR #10 içeriği) ile aynı tabanda.

- [ ] **Step 7: Commit (bu task'ta kod yok, sadece git durumu)**

Bu task'ta commit yok — merge işlemleri PR #10 commit'ini zaten oluşturdu. Devam et.

---

## Task 2: Dead Branch Temizliği

**Files:**
- Hiçbir dosya — sadece git branch silme.

Dead branch'ler (remote'ları zaten silinmiş, sadece local kaldı) sileceğiz. `feat/winget-pin`'in backend kodunu P1'de referans dosyalara çıkardığımız için güvenle silebiliriz.

- [ ] **Step 1: Silinecek branch'leri doğrula**

```bash
git branch -vv
```

Expected listede (sıralama farklı olabilir):
```
  feat/linux-support      [gone] ...    (PR #5 ile merged)
  feat/winget-pin         [gone] ...    (backend P1'de kurtarıldı)
  feat/winget-cancel-skip [gone] ...    (cancel main'de, skip Faz B'de)
* feat/phase-a-clean-base
  main
```

`[gone]` remote'u silinmiş demektir. Bu üçü dead branch'tir.

**DUR koşulu:** Eğer listede `[gone]` yerine hâlâ tracking remote varsa (ör. `[origin/feat/...]`) **DUR** — remote'ta hâlâ branch var demektir, kanka'ya sor.

- [ ] **Step 2: `feat/linux-support` sil**

```bash
git branch -D feat/linux-support
```

Expected: `Deleted branch feat/linux-support (was <hash>).`

- [ ] **Step 3: `feat/winget-cancel-skip` sil**

```bash
git branch -D feat/winget-cancel-skip
```

Expected: `Deleted branch feat/winget-cancel-skip (was <hash>).`

- [ ] **Step 4: `feat/winget-pin` sil**

```bash
git branch -D feat/winget-pin
```

Expected: `Deleted branch feat/winget-pin (was <hash>).`

- [ ] **Step 5: Temizliği doğrula**

```bash
git branch -vv
```

Expected: sadece `feat/phase-a-clean-base` (current) ve `main` kalmış. Diğer dead branch'ler yok.

- [ ] **Step 6: Referans dosyaların hâlâ mevcut olduğunu doğrula (P1'den)**

```bash
git status --short
```

Expected: `.ref-pin-winget.rs` ve `.ref-pin-commands.rs` hâlâ "Untracked" listesinde. Task 3 bunları kullanacak.

Eğer yoksa **DUR** — P1'i tekrar çalıştır.

- [ ] **Step 7: Commit (yok)**

Bu task'ta commit yok — branch silme working tree'i değiştirmez.

---

## Task 3: `parse_pin_list` Parser'ını Port Et (TDD)

**Files:**
- Modify: `src-tauri/src/winget.rs` (yeni fonksiyon satır ~209'a, testler test modülüne ~satır 293'e)
- Reference: `.ref-pin-winget.rs` (satır 133-176 fonksiyon, satır 222-267 testler)

Bu task `winget pin list` komutunun çıktısını ayrıştıran parser'ı ekler. TDD: önce testler, sonra implementasyon.

- [ ] **Step 1: Failing testleri yaz**

`src-tauri/src/winget.rs` dosyasını aç. Test modülü `mod tests {` (satır 211) ile başlar, dosya sonu `}` (satır 295) ile biter. **Dosyanın son `}`'ından (satır 294, `extracts_percent_from_progress_lines` testini kapatmadan biri önce = `mod tests`'i kapatandan) iki satır önce** — yani `mod tests` bloğunun içinde son test olan `extracts_percent_from_progress_lines`'in kapanış `}``ından SONRA — şu testleri ekle:

Görsel rehber (mevcut dosya sonu):
```rust
    #[test]
    fn extracts_percent_from_progress_lines() {
        // ... mevcut test gövdesi ...
        assert_eq!(extract_percent("%"), None);
    }
}  // ← mod tests'i kapanış `}` (satır 295)
```

Sonra şu hâli almalı (yeni testler `extracts_percent_from_progress_lines` ile `mod tests` kapanış `}` arasında):
```rust
    #[test]
    fn extracts_percent_from_progress_lines() {
        // ...
        assert_eq!(extract_percent("%"), None);
    }

    // ── parse_pin_list testleri ────────────────────────────────────────
    // ... yeni testler buraya ...
}  // ← mod tests kapanış `}`
```

```rust
    // ── parse_pin_list testleri ────────────────────────────────────────────

    const PIN_SAMPLE_EN: &str = "\
Id                        Version
----------------------------------------------------
Microsoft.Edge            120.0.2210.91
Git.Git                   2.43.0
Mozilla.Firefox           127.0.2";

    const PIN_SAMPLE_TR: &str = "\
Kimlik                    Sürüm
----------------------------------------------------
Microsoft.Edge            120.0.2210.91
Discord.Discord           1.0.9155";

    const PIN_NONE: &str = "No pinned package was found.";

    #[test]
    fn parses_pin_list_english() {
        let ids = parse_pin_list(PIN_SAMPLE_EN);
        assert_eq!(ids, vec!["Microsoft.Edge", "Git.Git", "Mozilla.Firefox"]);
    }

    #[test]
    fn parses_pin_list_turkish() {
        let ids = parse_pin_list(PIN_SAMPLE_TR);
        assert_eq!(ids, vec!["Microsoft.Edge", "Discord.Discord"]);
    }

    #[test]
    fn pin_list_empty_when_no_pins() {
        assert!(parse_pin_list(PIN_NONE).is_empty());
        assert!(parse_pin_list("").is_empty());
    }

    #[test]
    fn pin_list_ignores_summary_lines() {
        // Özet satırları ("2 pinned packages.") eleme içinde kalmalı.
        let sample = "\
Id                        Version
----------------------------------------------------
Microsoft.Edge            120.0.2210.91
2 pinned packages.";
        let ids = parse_pin_list(sample);
        assert_eq!(ids, vec!["Microsoft.Edge"]);
    }
```

- [ ] **Step 2: Testlerin fail ettiğini doğrula**

```bash
cd src-tauri && cargo test parse_pin_list -- --nocapture 2>&1 | findstr /C:"error" /C:"cannot find"
```

Expected: `cannot find function `parse_pin_list` in this scope` veya benzeri compile error. Testler henüz implementasyon olmadığı için derlenemez → fail.

Not: Windows `findstr` kullanıyoruz. Eğer çıktıda `error[E0425]: cannot find function` veya `error[E0433]` varsa bu beklenen fail'dir.

- [ ] **Step 3: `parse_pin_list` fonksiyonunu implement et**

`src-tauri/src/winget.rs` dosyasında, `extract_percent` fonksiyonundan SONRA (satır ~208, `#[cfg(test)]` satırından HEMEN ÖNCE) şu fonksiyonu ekle:

```rust
/// `winget pin list` çıktısını ayrıştırır ve pin'lenmiş paket ID'lerini döndürür.
///
/// Çıktı biçimi:
/// ```text
/// Id                        Version
/// ------------------------------------
/// Microsoft.Edge            120.0.2210.91
/// Git.Git                   2.43.0
/// ```
///
/// Yerelleştirilmiş olduğundan ("Id" / "Kimlik") başlık adına değil yapıya
/// güveniriz: `-----` ayraç satırının üstündeki başlıktan sütun başlangıçları
/// bulunur. Pin listesinde ilk sütun ID'dir (upgrade tablosundaki gibi Ad değil).
/// Askıdaki paket yoksa winget bilgi mesajı basar; bu durumda boş vektör döner.
pub fn parse_pin_list(output: &str) -> Vec<String> {
    let lines: Vec<Vec<char>> = output
        .lines()
        .map(|l| {
            let last = l.rsplit('\r').next().unwrap_or(l);
            last.chars().filter(|c| !c.is_control()).collect()
        })
        .collect();

    let mut ids: Vec<String> = Vec::new();
    let mut i = 0;

    while i < lines.len() {
        // Başlık + ----- ayraç yapısını ara.
        if is_separator(&lines[i]) && i > 0 {
            let header = &lines[i - 1];
            let cols = column_starts(header);
            if !cols.is_empty() {
                let id_col = cols[0];
                let id_end = cols.get(1).copied();
                let mut j = i + 1;
                while j < lines.len() {
                    let row = &lines[j];
                    if row.iter().all(|c| c.is_whitespace()) || row.len() <= id_col {
                        break;
                    }
                    let id = slice(row, id_col, id_end);
                    // Geçerli winget ID'si: boş değil, boşluk içermiyor
                    // (Publisher.App biçimi) ve nokta içeriyor. Özet/bilgi
                    // satırlarını ("2 pinned packages.") ele.
                    if !id.is_empty() && !id.contains(' ') && id.contains('.') {
                        ids.push(id);
                    }
                    j += 1;
                }
                i = j;
                continue;
            }
        }
        i += 1;
    }

    ids
}
```

**Önemli:** `is_separator`, `column_starts`, `slice` helper'ları zaten mevcut main'de tanımlı (satır 64-91) — tekrar tanımlama. `parse_pin_list` bunları kullanır.

- [ ] **Step 4: Testlerin pass ettiğini doğrula**

```bash
cd src-tauri && cargo test parse_pin_list -- --nocapture
```

Expected: `test result: ok. 4 passed; 0 failed` — dört test de geçmeli:
- `parses_pin_list_english`
- `parses_pin_list_turkish`
- `pin_list_empty_when_no_pins`
- `pin_list_ignores_summary_lines`

Eğer `0 passed; 4 failed` veya compile error varsa, fonksiyonu referans dosyayla karşılaştır:

```bash
git diff --no-index .ref-pin-winget.rs src-tauri/src/winget.rs
```

Farkları gider ve tekrar test et.

- [ ] **Step 5: Tüm testlerin hâlâ pass ettiğini doğrula (regression)**

```bash
cd src-tauri && cargo test
```

Expected: `test result: ok.` — mevcut testler (`parses_english_table`, `parses_turkish_table_with_progress_garbage`, vb.) artı 4 yeni test hepsi geçmeli.

- [ ] **Step 6: Commit**

```bash
git add src-tauri/src/winget.rs
git commit -m "feat(winget): parse_pin_list parser'ı + testleri

winget pin list çıktısını ayrıştıran parser. Yerelleştirilmiş çıktıya
(EN \"Id\" / TR \"Kimlik\") karşı sağlam: başlık adına değil yapıya güvenilir.
feat/winget-pin branch'inden kurtarıldı (Faz A hazırlığı).

Refs: docs/superpowers/specs/2026-07-22-master-development-plan-design.md"
```

---

## Task 4: Pin Command'lerini Port Et (commands.rs)

**Files:**
- Modify: `src-tauri/src/commands.rs` (satır 10 import güncellemesi + yeni 3 command)
- Reference: `.ref-pin-commands.rs` (satır 76-145)

Parser hazır; şimdi 3 Tauri command'i ekleyeceğiz: `winget_pin_add`, `winget_pin_remove`, `winget_pin_list`. Bunlar `winget pin add/remove/list` CLI'larını sarar ve mevcut `hidden_command` + `WINGET_COMMON_ARGS` desenlerini kullanır.

- [ ] **Step 1: Import satırını güncelle**

`src-tauri/src/commands.rs` satır 10'da şu import var:

```rust
use crate::winget::{clean_log_line, extract_percent, parse_upgrade_table, WingetPackage};
```

Bunu şu şekilde güncelle (alfabetik sıraya `parse_pin_list` ekle):

```rust
use crate::winget::{clean_log_line, extract_percent, parse_pin_list, parse_upgrade_table, WingetPackage};
```

- [ ] **Step 2: 3 command'i ekle**

`commands.rs`'de mevcut yapı lineerdir. `WINGET_COMMON_ARGS` sabiti (satır 72-75) ile ilk command olan `winget_version` (satır 77, `#[tauri::command]`) arasında boş bir satır vardır. **`WINGET_COMMON_ARGS` bloğunun kapanış `];`'undan (satır 75) SONRA, `winget_version`'un `#[tauri::command]`'undan (satır 77) ÖNCE** şu bloğu ekle:

Görsel rehber (mevcut):
```rust
const WINGET_COMMON_ARGS: &[&str] = &[
    "--accept-source-agreements",
    "--disable-interactivity",
];
                                              // ← buraya ekle
#[tauri::command]
pub async fn winget_version() -> Result<String, String> {
```

Sonrası:
```rust
const WINGET_COMMON_ARGS: &[&str] = &[
    "--accept-source-agreements",
    "--disable-interactivity",
];

// ── Askıya alma (pin/hold) ─────────────────────────────────────────────────
// ... yeni command bloğu buraya ...

#[tauri::command]
pub async fn winget_version() -> Result<String, String> {
```

```rust
// ── Askıya alma (pin/hold) ─────────────────────────────────────────────────
//
// winget'in native `pin` komutunu sarmalar. Pin'lenen paketler `winget
// upgrade --all` tarafından otomatik olarak atlanır; bu yüzden `winget_upgrade`
// ve `stream_winget` kodu dokunulmaz. Pin kalıcılığını winget kendi saklar,
// ekstra bir veri katmanı gerekmez.

/// Bir paketi askıya alır. `winget upgrade --all` bu paketi atlar.
#[tauri::command]
pub async fn winget_pin_add(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let out = hidden_command("winget")
            .args(["pin", "add", "--id", &id])
            .args(WINGET_COMMON_ARGS)
            .output()
            .map_err(|e| format!("winget pin add çalıştırılamadı: {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                format!("{id} askıya alınamadı.")
            } else {
                err
            });
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Askıdaki paketi sürdürür (pin'i kaldırır).
#[tauri::command]
pub async fn winget_pin_remove(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let out = hidden_command("winget")
            .args(["pin", "remove", "--id", &id])
            .args(WINGET_COMMON_ARGS)
            .output()
            .map_err(|e| format!("winget pin remove çalıştırılamadı: {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            return Err(if err.is_empty() {
                format!("{id} sürdürülemiyor (pin kaldırılamadı).")
            } else {
                err
            });
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Askıdaki (pin'li) paket ID'lerini döndürür. `winget pin` komutu eski
/// winget sürümlerinde yoksa boş vektör döner — uygulama crash olmaz.
#[tauri::command]
pub async fn winget_pin_list() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let out = hidden_command("winget")
            .args(["pin", "list"])
            .args(WINGET_COMMON_ARGS)
            .output()
            .map_err(|e| format!("winget pin list çalıştırılamadı: {e}"))?;
        // Komut başarısızsa (ör. eski winget'te pin yok) boş kabul et.
        let text = String::from_utf8_lossy(&out.stdout).to_string();
        Ok(parse_pin_list(&text))
    })
    .await
    .map_err(|e| e.to_string())?
}
```

- [ ] **Step 3: Derlendiğini doğrula (Windows)**

```bash
cd src-tauri && cargo check 2>&1
```

Expected: `Finished` — warning olabilir ama error olmamalı.

Eğer `unused import: parse_pin_list` uyarısı varsa problem yok (Task 5'te command kaydı sonrası kullanılacak). Eğer `cannot find value/function` error varsa import veya fonksiyon adını kontrol et.

- [ ] **Step 4: Derlendiğini doğrula (Linux uyumluluğu — opsiyonel)**

Eğer WSL erişimin varsa Linux'ta da derlendiğini doğrula (pin command'leri Windows-only ama gövdeleri `hidden_command("winget")` çağırdığı için Linux'ta derleme hatası vermemeli — winget runtime'da yok ama compile'da sorun değil):

```bash
# WSL'de:
cd src-tauri && cargo check 2>&1
```

Expected: `Finished`. (Bu adım opsiyonel — Windows'ta derlendiyse Linux'ta da derlenir, çünkü platforma özel kod içermiyor.)

- [ ] **Step 5: Testler hâlâ pass (regression check)**

```bash
cd src-tauri && cargo test 2>&1 | findstr /C:"test result"
```

Expected: `test result: ok.`

- [ ] **Step 6: Commit**

```bash
git add src-tauri/src/commands.rs
git commit -m "feat(commands): winget_pin_add/remove/list command'leri

winget pin komutunu sarmalayan 3 Tauri command. hidden_command +
WINGET_COMMON_ARGS desenini kullanır (mevcut yapıyla uyumlu). Pin kalıcılığını
winget kendi saklar, ekstra veri katmanı yok. feat/winget-pin branch'inden
port edildi.

Refs: docs/superpowers/specs/2026-07-22-master-development-plan-design.md"
```

---

## Task 5: Command'leri invoke_handler'a Kaydet (lib.rs)

**Files:**
- Modify: `src-tauri/src/lib.rs` (satır 20-34 invoke_handler bloğu)

3 command yazıldı ama Tauri'ye kaydedilmedi. Frontend henüz çağırmayacak (Faz B), ama command'ler derlenip runtime'da erişilebilir olmalı.

- [ ] **Step 1: invoke_handler bloğuna 3 command ekle**

`src-tauri/src/lib.rs` dosyasını aç. Satır 20-34'teki invoke_handler bloğunu bul:

```rust
    builder = builder.invoke_handler(tauri::generate_handler![
        // Windows komutları — platforma bakılmaksızın kaydedilir; gövdeleri
        // #[cfg(windows)] ile korunduğu için Linux'ta compile error vermez.
        commands::winget_version,
        commands::winget_list_upgrades,
        commands::winget_upgrade,
        commands::cancel_upgrade,
        commands::kill_all_winget,
        commands::launch_nvidia_app,
        commands::windows_updates_scan,
        commands::windows_update_start_install,
        commands::open_windows_update_settings,
        commands::gpu_info,
        commands::system_info,
    ]);
```

`commands::kill_all_winget,` satırından SONRA 3 pin command'i ekle:

```rust
    builder = builder.invoke_handler(tauri::generate_handler![
        // Windows komutları — platforma bakılmaksızın kaydedilir; gövdeleri
        // #[cfg(windows)] ile korunduğu için Linux'ta compile error vermez.
        commands::winget_version,
        commands::winget_list_upgrades,
        commands::winget_upgrade,
        commands::cancel_upgrade,
        commands::kill_all_winget,
        commands::winget_pin_add,
        commands::winget_pin_remove,
        commands::winget_pin_list,
        commands::launch_nvidia_app,
        commands::windows_updates_scan,
        commands::windows_update_start_install,
        commands::open_windows_update_settings,
        commands::gpu_info,
        commands::system_info,
    ]);
```

- [ ] **Step 2: Derlendiğini doğrula**

```bash
cd src-tauri && cargo check 2>&1
```

Expected: `Finished` — artık `unused` uyarısı da olmamalı (command'ler kaydedildi).

- [ ] **Step 3: Full build (Tauri) derlendiğini doğrula**

```bash
cd src-tauri && cargo build 2>&1 | findstr /C:"Finished" /C:"error"
```

Expected: `Finished` satırı, `error` yok.

- [ ] **Step 4: Frontend typecheck (command kaydı frontend'i etkilemez ama doğrula)**

```bash
npm run typecheck 2>&1
```

Expected: hata yok (frontend dokunulmadı).

Not: Eğer `npm run typecheck` yoksa `npx tsc --noEmit` dene.

- [ ] **Step 5: Commit**

```bash
git add src-tauri/src/lib.rs
git commit -m "feat(lib): pin command'leri invoke_handler'a kaydet

winget_pin_add, winget_pin_remove, winget_pin_list Tauri runtime'ına
kaydedildi. Frontend Faz B'de kullanacak.

Refs: docs/superpowers/specs/2026-07-22-master-development-plan-design.md"
```

---

## Task 6: Referans Dosyaları Temizle + Versiyon Bump

**Files:**
- Delete: `.ref-pin-winget.rs`, `.ref-pin-commands.rs`
- Modify: `src-tauri/Cargo.toml` (versiyon) + `package.json` (versiyon) + `tauri.conf.json` (versiyon) + `tauri.linux.conf.json` (varsa)

- [ ] **Step 1: Referans dosyalarını sil**

```bash
del .ref-pin-winget.rs .ref-pin-commands.rs
git status --short
```

Expected: dosyalar yok, `git status` temiz (zaten untracked idi, silinince listeden düşer).

- [ ] **Step 2: Mevcut versiyonu doğrula**

```bash
powershell -Command "Select-String -Path src-tauri/Cargo.toml -Pattern '^version' | Select-Object -First 1"
```

Expected: `version = "0.3.0"` (v0.3.0 — son release).

Eğer farklıysa, planı o versiyona göre güncelle.

- [ ] **Step 3: Cargo.toml versiyonunu 0.4.0 yap**

`src-tauri/Cargo.toml` dosyasını aç, `version` satırını `0.3.0` → `0.4.0` yap.

```bash
powershell -Command "(Get-Content src-tauri/Cargo.toml) -replace 'version = \"0.3.0\"', 'version = \"0.4.0\"' | Set-Content src-tauri/Cargo.toml"
```

- [ ] **Step 4: package.json versiyonunu 0.4.0 yap**

```bash
powershell -Command "(Get-Content package.json) -replace '\"version\": \"0.3.0\"', '\"version\": \"0.4.0\"' | Set-Content package.json"
```

- [ ] **Step 5: tauri.conf.json versiyonunu 0.4.0 yap**

```bash
powershell -Command "(Get-Content src-tauri/tauri.conf.json) -replace '\"version\": \"0.3.0\"', '\"version\": \"0.4.0\"' | Set-Content src-tauri/tauri.conf.json"
```

- [ ] **Step 6: tauri.linux.conf.json varsa güncelle**

```bash
if exist src-tauri/tauri.linux.conf.json powershell -Command "(Get-Content src-tauri/tauri.linux.conf.json) -replace '\"version\": \"0.3.0\"', '\"version\": \"0.4.0\"' | Set-Content src-tauri/tauri.linux.conf.json"
```

- [ ] **Step 7: Tüm versiyonların tutarlı olduğunu doğrula**

```bash
powershell -Command "Write-Host '--- Cargo.toml ---'; Select-String -Path src-tauri/Cargo.toml -Pattern 'version' | Select-Object -First 1; Write-Host '--- package.json ---'; Select-String -Path package.json -Pattern '\"version\"' | Select-Object -First 1; Write-Host '--- tauri.conf.json ---'; Select-String -Path src-tauri/tauri.conf.json -Pattern '\"version\"' | Select-Object -First 1"
```

Expected: üçünde de `0.4.0`.

- [ ] **Step 8: Versiyon bump sonrası hâlâ derlendiğini doğrula**

```bash
cd src-tauri && cargo check 2>&1 | findstr /C:"Finished"
```

Expected: `Finished`.

- [ ] **Step 9: Commit**

```bash
git add src-tauri/Cargo.toml package.json src-tauri/tauri.conf.json
if exist src-tauri/tauri.linux.conf.json git add src-tauri/tauri.linux.conf.json
git commit -m "chore: v0.4.0 versiyon bump (Faz A)

Linux uygulamalar sekmesi (PR #10) + winget pin backend."
```

---

## Task 7: Final Doğrulama + PR Aç

**Files:**
- Yok — doğrulama + PR.

- [ ] **Step 1: Tüm testler pass**

```bash
cd src-tauri && cargo test 2>&1 | findstr /C:"test result"
```

Expected: `test result: ok.`

- [ ] **Step 2: Windows derleme**

```bash
cd src-tauri && cargo build 2>&1 | findstr /C:"Finished" /C:"error"
```

Expected: `Finished`, `error` yok.

- [ ] **Step 3: Frontend typecheck + build**

```bash
npm run typecheck && npm run build 2>&1 | findstr /C:"error" /C:"built"
```

Expected: hata yok, build başarılı.

Eğer `npm run typecheck` komutu yoksa `package.json`'daki scripts'i kontrol et; muhtemelen `tsc --noEmit`.

- [ ] **Step 4: Branch'i push et**

```bash
git push -u origin feat/phase-a-clean-base
```

- [ ] **Step 5: PR aç**

```bash
gh pr create --title "feat: Faz A — Temiz taban (v0.4.0)" --body "## Faz A: Temiz Taban (v0.4.0)

Ref spec: \`docs/superpowers/specs/2026-07-22-master-development-plan-design.md\`

### İçerik
- **Task 1:** PR #10 (Linux uygulamalar sekmesi) merge edildi, Issue #8 kapandı ✅
- **Task 2:** Dead branch'ler temizlendi (\`feat/linux-support\`, \`feat/winget-cancel-skip\`, \`feat/winget-pin\`) ✅
- **Task 3-5:** \`winget pin\` backend'i port edildi:
  - \`parse_pin_list\` parser + 4 birim testi (TR/EN/empty/summary)
  - \`winget_pin_add\`, \`winget_pin_remove\`, \`winget_pin_list\` command'leri
  - invoke_handler kaydı
- **Task 6:** v0.4.0 versiyon bump

### Frontend dokunulmadı
Pin frontend (toggle butonları, store state) Faz B'de gelecek.

### Test
- [x] \`cargo test\` — 4 yeni pin testi + mevcut testler pass
- [x] \`cargo build\` (Windows) — derleniyor
- [x] \`npm run typecheck\` — hata yok" --base main --head feat/phase-a-clean-base
```

- [ ] **Step 6: PR CI'larını bekle ve doğrula**

```bash
gh pr checks --watch
```

Expected: tüm check'ler yeşil.

Eğer CI fail olursa, hatayı oku ve düzelt. Tekrar push et.

- [ ] **Step 7: PR merge (CI yeşil sonrası)**

```bash
gh pr merge --squash --delete-branch --subject "feat: Faz A — Temiz taban (v0.4.0)"
```

- [ ] **Step 8: Tag + Release**

```bash
git checkout main
git pull origin main
git tag v0.4.0
git push origin v0.4.0
```

CI `v*` etiketinde otomatik GitHub Release yayınlıyor (mevcut workflow).

- [ ] **Step 9: Release oluştuğunu doğrula**

```bash
gh release view v0.4.0
```

Expected: release mevcut, assets (NSIS installer + deb + AppImage) yükleniyor/yüklendi.

- [ ] **Step 10: Issue #9 güncelle (pin backend hazır notu)**

Issue #9'da "pin/hold ✅" yanlış işaretliydi. Şimdi backend gerçekten hazır. Yorum bırak:

```bash
gh issue comment 9 --body "Faz A (v0.4.0) ile \`winget pin\` backend hazır (parser + 3 command). Frontend toggle'ları Faz B'de gelecek."
```

---

## Bitiş Kontrol Listesi

Task 7 bittiğinde şunlar sağlanmalı:

- [ ] PR #10 merge edildi, Issue #8 kapalı
- [ ] Dead branch'ler silindi (sadece main + faz branch'leri kaldı)
- [ ] `parse_pin_list` + 4 test ekildi, tüm `cargo test` pass
- [ ] 3 pin command'i (`winget_pin_add/remove/list`) yazıldı, invoke_handler'a kaydedildi
- [ ] `cargo build` (Windows) başarılı
- [ ] `npm run typecheck` + `npm run build` başarılı
- [ ] v0.4.0 tag + release yayınlandı
- [ ] Faz A PR merge edildi, branch silindi

**Sonraki:** Faz B (Windows özellikleri) — Skip + Pin frontend + Tray + Icon'lar. Bu plan tamamlandıktan sonra kanka'ya haber ver, birlikte Faz B planını yazalım.
