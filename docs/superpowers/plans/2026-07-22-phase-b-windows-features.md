# Faz B — Windows Özellikleri (v0.5.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Issue #9'un 4 maddesini karşıla — Skip (atlama), Pin/hold frontend, Tray + minimize (arka planda çalışma), ve uygulama icon'ları.

**Architecture:** Faz A'nın temiz main'ine 4 ardışık alt-özellik eklenir. Skip mevcut `UpgradeState`'e `skip_requested` AtomicBool ekler (cancel desenine paralel). Pin frontend Faz A backend'ini sarar. Tray Tauri 2 `tray-icon` plugin'i ile pencereyi gizler. Icon'lar önce Windows API (SHGetFileInfo) denenir, olmazsa publisher bazlı Lucide fallback.

**Tech Stack:** Rust (Tauri 2 backend, `windows` crate), React/TypeScript (frontend), Lucide React (fallback icons).

**Spec:** `docs/superpowers/specs/2026-07-22-master-development-plan-design.md` (Faz B bölümü)
**Bağımlılık:** Faz A tamamlanmış olmalı (pin backend `winget_pin_add/remove/list` + `parse_pin_list` hazır).

---

## File Structure

| Dosya | Aksiyon | Sorumluluk |
|-------|--------|------------|
| `src-tauri/src/commands.rs` | Modify | `UpgradeState.skip_requested`, `skip_package`, icon çekme, `WingetPackage.iconPath` |
| `src-tauri/src/winget.rs` | Modify | `WingetPackage` struct'ına `icon_path` alanı |
| `src-tauri/src/lib.rs` | Modify | `skip_package` kaydı, tray setup, close-requested handler |
| `src-tauri/src/icons.rs` | Create | Windows API ile `.exe` icon çekme + cache + publisher fallback |
| `src-tauri/Cargo.toml` | Modify | `windows` crate (feat), `tauri-plugin-notification` |
| `src-tauri/tauri.conf.json` | Modify | `trayIcon`, `notification` permissions, version bump |
| `src-tauri/capabilities/default.json` | Modify | tray/notification/icon permissions |
| `src/types.ts` | Modify | `WingetPackage.iconPath`, `PkgRunStatus` + `"skipped"` |
| `src/store.tsx` | Modify | `pinned`, `skipPackage`, `togglePin`, icon yükleme |
| `src/lib/api.ts` | Modify | `wingetPinAdd/Remove/List`, `skipPackage` |
| `src/components/WingetView.tsx` | Modify | pin toggle butonu, icon, skipped rozeti |
| `src/components/RunControls.tsx` | Modify | SkipButton, "Zorla Durdur" metni |

---

## Ön Hazırlık

- [ ] **P0: Faz A tamamlanmış olduğunu doğrula**

```bash
git checkout main
git pull origin main
git log --oneline -5
```

Expected: Faz A commit'leri görünüyor (`feat: Faz A — Temiz taban`, v0.4.0 tag). Eğer Faz A merge edilmemişse **DUR** — önce Faz A'yı bitir.

```bash
git tag --list "v0.4.0"
```

Expected: `v0.4.0` listeleniyor.

- [ ] **P1: Çalışma branch'i oluştur**

```bash
git checkout -b feat/phase-b-windows-features
```

- [ ] **P2: Pin backend'inin var olduğunu doğrula**

```bash
powershell -Command "Select-String -Path src-tauri/src/commands.rs -Pattern 'winget_pin_add' | Select-Object -First 1"
powershell -Command "Select-String -Path src-tauri/src/lib.rs -Pattern 'winget_pin_add' | Select-Object -First 1"
```

Expected: her ikisinde de eşleşme var (Faz A'dan). Yoksa **DUR** — Faz A eksik.

---

## Task 1: Skip Backend — `skip_requested` + `skip_package` (TDD)

**Files:**
- Modify: `src-tauri/src/commands.rs` (`UpgradeState` struct satır 15-19, reset-at-start satır 121-122, for-loop satır 139-166, `cancel_upgrade` desenine paralel yeni command)

Mevcut `UpgradeState` cancel için `cancel_requested` + `force_kill` kullanır. Skip için bunlara paralel `skip_requested` eklenir. Mevcut `stream_winget` byte loop'unda flag kontrolü yok (cancel sadece for-loop başında); skip anlık öldürme gerektirdiğinden byte loop'una da kontrol eklenir.

- [ ] **Step 1: `UpgradeState`'e `skip_requested` ekle**

`src-tauri/src/commands.rs` satır 12-19'daki struct:

```rust
/// Süren güncelleme kuyruğunun paylaşılan durumu: iptal bayrakları ve
/// aktif winget alt sürecinin tanıtıcısı (zorla durdurma için).
#[derive(Default)]
pub struct UpgradeState {
    pub child: Mutex<Option<std::process::Child>>,
    pub cancel_requested: AtomicBool,
    pub force_kill: AtomicBool,
}
```

`force_kill` satırından SONRA `skip_requested` ekle:

```rust
/// Süren güncelleme kuyruğunun paylaşılan durumu: iptal/atlama bayrakları ve
/// aktif winget alt sürecinin tanıtıcısı (zorla durdurma için).
#[derive(Default)]
pub struct UpgradeState {
    pub child: Mutex<Option<std::process::Child>>,
    pub cancel_requested: AtomicBool,
    pub force_kill: AtomicBool,
    /// Mevcut paketi atla, sıradakilere geç (cancel'dan farklı: kuyruk durmaz).
    pub skip_requested: AtomicBool,
}
```

- [ ] **Step 2: Reset-at-start'a skip sıfırlama ekle**

Satır 121-122'deki reset bloğu:

```rust
        state.cancel_requested.store(false, Ordering::SeqCst);
        state.force_kill.store(false, Ordering::SeqCst);
```

Buna skip sıfırlama ekle:

```rust
        state.cancel_requested.store(false, Ordering::SeqCst);
        state.force_kill.store(false, Ordering::SeqCst);
        state.skip_requested.store(false, Ordering::SeqCst);
```

- [ ] **Step 3: `skip_package` command'ini ekle**

`cancel_upgrade` fonksiyonundan (satır 173-185) SONRA şu command'i ekle:

```rust
/// Mevcut paketi atlar: aktif winget sürecini öldürür ve sıradaki pakete geçer.
/// `cancel_upgrade`'den farklı olarak kuyruk durmaz — sadece bu paket atlanır.
#[tauri::command]
pub async fn skip_package(app: AppHandle) -> Result<(), String> {
    let state = app.state::<UpgradeState>();
    state.skip_requested.store(true, Ordering::SeqCst);
    kill_active_child(&state);
    Ok(())
}
```

- [ ] **Step 4: `stream_winget` byte loop'una skip kontrolü ekle**

`stream_winget` fonksiyonundaki byte loop (satır 293-304):

```rust
    for byte in reader.bytes() {
        // Süreç zorla öldürüldüğünde okuma hatası normaldir; döngüden çıkılır
        let b = match byte {
            Ok(b) => b,
            Err(_) => break,
        };
        if b == b'\n' || b == b'\r' {
            flush_line(app, &mut buf, &mut last_emitted, pkg_id, &mut last_percent);
        } else {
            buf.push(b);
        }
    }
```

Loop başında (her byte'dan önce) skip kontrolü ekle. Güncellenmiş loop:

```rust
    for byte in reader.bytes() {
        // Skip: kullanıcı bu paketi atlamak istedi. Aktif süreç zaten
        // skip_package tarafından öldürüldü; kalan çıktıyı okumayı bırak.
        if state.skip_requested.load(Ordering::SeqCst) {
            break;
        }
        // Süreç zorla öldürüldüğünde okuma hatası normaldir; döngüden çıkılır
        let b = match byte {
            Ok(b) => b,
            Err(_) => break,
        };
        if b == b'\n' || b == b'\r' {
            flush_line(app, &mut buf, &mut last_emitted, pkg_id, &mut last_percent);
        } else {
            buf.push(b);
        }
    }
```

- [ ] **Step 5: `winget_upgrade` for-loop'unda skip ayrımı yap**

Satır 151-160'daki `stream_winget` çağrısından sonraki `Ok(false)` dalı. Mevcut:

```rust
            match stream_winget(&app, state, &["upgrade", "--exact", "--id", id], id) {
                Ok(true) => emit_status(&app, id, "success", None),
                Ok(false) => {
                    all_ok = false;
                    if state.force_kill.swap(false, Ordering::SeqCst) {
                        emit_status(&app, id, "cancelled", Some("Kullanıcı durdurdu"));
                    } else {
                        emit_status(&app, id, "failed", Some("winget hata koduyla sonlandı"));
                    }
                }
```

`Ok(false)` dalına skip kontrolü ekle (önce skip, sonra force_kill, sonra failed — sıra önemli):

```rust
            match stream_winget(&app, state, &["upgrade", "--exact", "--id", id], id) {
                Ok(true) => emit_status(&app, id, "success", None),
                Ok(false) => {
                    // Skip öncelikli: kullanıcı bu paketi atladı, sıradakilere geç.
                    // all_ok değişmez (skip = başarısızlık değil).
                    if state.skip_requested.swap(false, Ordering::SeqCst) {
                        emit_status(&app, id, "skipped", Some("Kullanıcı atladı"));
                        continue;
                    }
                    all_ok = false;
                    if state.force_kill.swap(false, Ordering::SeqCst) {
                        emit_status(&app, id, "cancelled", Some("Kullanıcı durdurdu"));
                    } else {
                        emit_status(&app, id, "failed", Some("winget hata koduyla sonlandı"));
                    }
                }
```

Not: `continue` for-loop'un bir sonraki iterasyonuna (sonraki paket) geçer. `all_ok` değişmediği için skip genel sonucu bozmaz.

- [ ] **Step 6: Derlendiğini doğrula**

```bash
cd src-tauri && cargo check 2>&1 | findstr /C:"Finished" /C:"error"
```

Expected: `Finished`, error yok.

- [ ] **Step 7: Mevcut testler hâlâ pass (regression)**

```bash
cd src-tauri && cargo test 2>&1 | findstr /C:"test result"
```

Expected: `test result: ok.`

- [ ] **Step 8: Commit**

```bash
git add src-tauri/src/commands.rs
git commit -m "feat(backend): skip_package — mevcut paketi atla, sıraya devam et

UpgradeState'e skip_requested AtomicBool eklendi (cancel desenine paralel).
skip_package command'i aktif süreci öldürür ama kuyruğu durdurmaz. stream_winget
byte loop'una skip kontrolü, winget_upgrade for-loop'una skip/skip ayrımı eklendi.

Issue #9 (skip/atlama özelliği)"
```

---

## Task 2: Skip Frontend — SkipButton + store

**Files:**
- Modify: `src/types.ts` (satır 76 `PkgRunStatus`)
- Modify: `src/lib/api.ts` (satır 37-39 winget komutları sonrası)
- Modify: `src/store.tsx` (`skipPackage` action, skipped durumu)
- Modify: `src/components/RunControls.tsx` (yeni `SkipButton`)

- [ ] **Step 1: `PkgRunStatus`'a `"skipped"` ekle**

`src/types.ts` satır 76:

```typescript
export type PkgRunStatus = "queued" | "running" | "success" | "failed" | "cancelled";
```

Şuna değiştir:

```typescript
export type PkgRunStatus = "queued" | "running" | "success" | "failed" | "cancelled" | "skipped";
```

- [ ] **Step 2: `RunSummary`'a `skipped` ekle**

`src/types.ts` satır 104-109:

```typescript
export interface RunSummary {
  success: number;
  failed: number;
  cancelled: number;
  finishedAt: number;
}
```

Şuna değiştir:

```typescript
export interface RunSummary {
  success: number;
  failed: number;
  cancelled: number;
  skipped: number;
  finishedAt: number;
}
```

- [ ] **Step 3: `api.ts`'e `skipPackage` ekle**

`src/lib/api.ts` satır 37-41'de winget komutları:

```typescript
  wingetUpgrade: (ids: string[]) => invoke<boolean>("winget_upgrade", { ids }),
  /** force=false: mevcut paket biter, sıra durur. force=true: süreç hemen öldürülür. */
  cancelUpgrade: (force: boolean) => invoke<void>("cancel_upgrade", { force }),
  /** Sahipsiz kalanlar dahil TÜM winget süreçlerini ağaçlarıyla sonlandırır. */
  killAllWinget: () => invoke<string>("kill_all_winget"),
```

`cancelUpgrade`'dan SONRA `skipPackage` ekle:

```typescript
  wingetUpgrade: (ids: string[]) => invoke<boolean>("winget_upgrade", { ids }),
  /** force=false: mevcut paket biter, sıra durur. force=true: süreç hemen öldürülür. */
  cancelUpgrade: (force: boolean) => invoke<void>("cancel_upgrade", { force }),
  /** Mevcut paketi atlar, sıradakilere geçer (kuyruk durmaz). */
  skipPackage: () => invoke<void>("skip_package"),
  /** Sahipsiz kalanlar dahil TÜM winget süreçlerini ağaçlarıyla sonlandırır. */
  killAllWinget: () => invoke<string>("kill_all_winget"),
```

- [ ] **Step 4: `store.tsx`'e `skipPackage` action ekle**

`src/store.tsx` Store interface'inde (satır ~101-104, cancel/killWinget civarı):

```typescript
  cancelling: boolean;
  cancel: (force: boolean) => Promise<void>;
  /** Sahipsiz kalanlar dahil tüm winget süreçlerini durdurur. */
  killWinget: () => Promise<void>;
```

Buna skip action ekle:

```typescript
  cancelling: boolean;
  cancel: (force: boolean) => Promise<void>;
  /** Mevcut paketi atlar, sıradakilere geçer. */
  skipPackage: () => Promise<void>;
  /** Sahipsiz kalanlar dahil tüm winget süreçlerini durdurur. */
  killWinget: () => Promise<void>;
```

- [ ] **Step 5: `store.tsx`'te counts'a skipped ekle**

`src/store.tsx`'te `countsRef` tanımı (~satır 158):

```typescript
  const countsRef = useRef({ success: 0, failed: 0, cancelled: 0 });
```

Şuna değiştir:

```typescript
  const countsRef = useRef({ success: 0, failed: 0, cancelled: 0, skipped: 0 });
```

Aynı dosyada `upgrade` action'unda (~satır 192) counts sıfırlama:

```typescript
      countsRef.current = { success: 0, failed: 0, cancelled: 0 };
```

Şuna değiştir:

```typescript
      countsRef.current = { success: 0, failed: 0, cancelled: 0, skipped: 0 };
```

- [ ] **Step 6: `store.tsx`'te `onUpdateStatus`'a skipped durumu ekle**

`store.tsx`'te `onUpdateStatus` handler'ı içinde (~satır 200-215):

```typescript
      } else if (ev.status === "failed") {
        countsRef.current.failed += 1;
      } else if (ev.status === "cancelled") {
        countsRef.current.cancelled += 1;
      }
```

Şuna değiştir (skipped dalı ekle):

```typescript
      } else if (ev.status === "failed") {
        countsRef.current.failed += 1;
      } else if (ev.status === "cancelled") {
        countsRef.current.cancelled += 1;
      } else if (ev.status === "skipped") {
        countsRef.current.skipped += 1;
      }
```

- [ ] **Step 7: `store.tsx`'te skipped pkgRun temizliği**

`upgrade` action'ının finally bloğunda (~satır 240-246), pkgRun temizleme:

```typescript
        setPkgRun((prev) =>
          Object.fromEntries(
            Object.entries(prev).filter(
              ([, st]) => st.status === "failed" || st.status === "cancelled",
            ),
          ),
        );
```

Şuna değiştir (skipped da kalır):

```typescript
        setPkgRun((prev) =>
          Object.fromEntries(
            Object.entries(prev).filter(
              ([, st]) =>
                st.status === "failed" || st.status === "cancelled" || st.status === "skipped",
            ),
          ),
        );
```

- [ ] **Step 8: `store.tsx`'te `skipPackage` action implement et**

`cancel` action'ından SONRA (~satır 250 civarı) `skipPackage` ekle. Önce `cancel` action'ını bul:

```typescript
  const cancel = useCallback(
    async (force: boolean) => {
      setCancelling(true);
      try {
        await api.cancelUpgrade(force);
        pushLog(
          force
```

`cancel` action'ının bittiği yerden SONRA `skipPackage` ekle:

```typescript
  const skipPackage = useCallback(async () => {
    try {
      await api.skipPackage();
      pushLog("⏭ Paket atlandı, sıradakilere geçiliyor…", "info");
    } catch (e) {
      pushLog(`Atlama başarısız: ${errText(e)}`, "error");
    }
  }, [pushLog]);
```

Not: `cancel` action'ının tam bitiş `}, [pushLog]);` satırını bul; ondan sonra ekle. İmza `[pushLog]` dependency ile aynı desende.

- [ ] **Step 9: `store.tsx` context value'ya skipPackage ekle**

Store'ın return ettiği context value (genelde dosya sonuna doğru `<StoreContext.Provider value={{...}}>`) içinde `cancel`, `killWinget` ile birlikte `skipPackage`'ı da ekle. Mevcut value'da `cancel` ve `killWinget` satırlarını bul, aralarına ekle:

```typescript
        cancel,
        skipPackage,
        killWinget,
```

- [ ] **Step 10: `RunControls.tsx`'e SkipButton ekle**

`src/components/RunControls.tsx` dosyasını aç. Import satırı 2:

```typescript
import { Loader2, OctagonX, CheckCircle2, XCircle, Clock, Ban } from "lucide-react";
```

`SkipForward` ekle:

```typescript
import { Loader2, OctagonX, CheckCircle2, XCircle, Clock, Ban, SkipForward } from "lucide-react";
```

`CancelButton` fonksiyonundan SONRA (satır 70'ten sonra, `KillWingetButton`'dan önce) yeni `SkipButton` export et:

```typescript
/** Çoklu paket kuyruğunda mevcut paketi atlar, sıradakiline geçer. */
export function SkipButton() {
  const { upgrading, skipPackage } = useStore();
  if (!upgrading) return null;
  return (
    <Button variant="ghost" onClick={() => void skipPackage()}>
      <SkipForward size={15} /> Atla
    </Button>
  );
}
```

- [ ] **Step 11: `PkgStatusBadge`'e skipped durumu ekle**

`RunControls.tsx` `PkgStatusBadge` fonksiyonu (satır 98-132). `cancelled` case'inden SONRA yeni `skipped` case ekle:

```typescript
    case "cancelled":
      return (
        <Badge tone="amber">
          <Ban size={11} className="mr-1" /> İptal edildi
        </Badge>
      );
    case "skipped":
      return (
        <Badge tone="amber">
          <SkipForward size={11} className="mr-1" /> Atlandı
        </Badge>
      );
```

- [ ] **Step 12: `WingetView.tsx`'e SkipButton ekle**

`src/components/WingetView.tsx` satır 13 import:

```typescript
import { CancelButton, PkgStatusBadge } from "./RunControls";
```

`SkipButton` ekle:

```typescript
import { CancelButton, PkgStatusBadge, SkipButton } from "./RunControls";
```

Satır 62-63'te CancelButton yanına SkipButton ekle:

```typescript
        <div className="flex items-center gap-2">
          <CancelButton />
          <SkipButton />
```

- [ ] **Step 13: `lastRun` gösterimine skipped ekle (WingetView)**

`WingetView.tsx` satır 88-102, `lastRun` gösteriminde skipped rozeti ekle. `cancelled` rozetinden SONRA:

```typescript
          {lastRun.cancelled > 0 && (
            <Badge tone="amber">{lastRun.cancelled} iptal edildi</Badge>
          )}
```

Bunun ardına skipped ekle:

```typescript
          {lastRun.cancelled > 0 && (
            <Badge tone="amber">{lastRun.cancelled} iptal edildi</Badge>
          )}
          {lastRun.skipped > 0 && (
            <Badge tone="amber">{lastRun.skipped} atlandı</Badge>
          )}
          {lastRun.success === 0 &&
            lastRun.failed === 0 &&
            lastRun.cancelled === 0 &&
            lastRun.skipped === 0 && (
              <span className="text-slate-400">işlem yapılmadı</span>
            )}
```

Not: `success === 0 && ...` koşuluna `lastRun.skipped === 0` da eklenmeli (yukarıda gösterildi).

- [ ] **Step 14: Typecheck**

```bash
npm run typecheck 2>&1
```

Expected: hata yok. Eğer hata varsa (ör. `skipPackage` store'da yok), Step 9'u kontrol et.

- [ ] **Step 15: Rust derleme**

```bash
cd src-tauri && cargo check 2>&1 | findstr /C:"Finished" /C:"error"
```

Expected: `Finished`.

- [ ] **Step 16: Commit**

```bash
git add src/types.ts src/lib/api.ts src/store.tsx src/components/RunControls.tsx src/components/WingetView.tsx
git commit -m "feat(frontend): skip butonu + atlandı durumu

SkipButton (çoklu pakette görünür), PkgStatusBadge'e 'skipped' durumu,
lastRun'a skipped sayacı. store.skipPackage action + api.skipPackage.
types'e PkgRunStatus \"skipped\" + RunSummary.skipped eklendi.

Issue #9 (skip/atlama özelliği)"
```

---

## Task 3: Pin Frontend — store + WingetView

**Files:**
- Modify: `src/lib/api.ts` (pin komutları)
- Modify: `src/store.tsx` (`pinned` state, `togglePin`, refresh'te pin listesi)
- Modify: `src/components/WingetView.tsx` (pin toggle butonu, askıda rozeti)

- [ ] **Step 1: `api.ts`'e pin komutları ekle**

`src/lib/api.ts` satır 37-41'de winget komutlarına pin ekle. `skipPackage`'tan SONRA:

```typescript
  /** Mevcut paketi atlar, sıradakilere geçer (kuyruk durmaz). */
  skipPackage: () => invoke<void>("skip_package"),
  /** Paketi askıya alır (winget upgrade --all atlar). */
  wingetPinAdd: (id: string) => invoke<void>("winget_pin_add", { id }),
  /** Askıdaki paketi sürdürür (pin'i kaldırır). */
  wingetPinRemove: (id: string) => invoke<void>("winget_pin_remove", { id }),
  /** Askıdaki (pin'li) paket ID'lerini döndürür. */
  wingetPinList: () => invoke<string[]>("winget_pin_list"),
```

- [ ] **Step 2: `store.tsx` Store interface'ine pinned ekle**

Store interface'inde winget bölümünde (`refreshWinget` civarı, ~satır 30):

```typescript
  winget: WingetPackage[] | null;
  wingetLoading: boolean;
  wingetError: string | null;
  refreshWinget: () => Promise<void>;
```

Buna pinned state + togglePin ekle:

```typescript
  winget: WingetPackage[] | null;
  wingetLoading: boolean;
  wingetError: string | null;
  refreshWinget: () => Promise<void>;
  /** Askıdaki (pin'li) paket ID'leri. winget pin list'ten gelir. */
  pinned: Set<string>;
  /** Paketi askıya alır/sürdürür; optimistic update, hata durumunda geri alır. */
  togglePin: (id: string) => Promise<void>;
```

- [ ] **Step 3: `store.tsx`'te pinned state tanımla**

State tanımları bölümünde (~satır 122, winget state'leri civarı):

```typescript
  const [winget, setWinget] = useState<WingetPackage[] | null>(null);
  const [wingetLoading, setWingetLoading] = useState(false);
  const [wingetError, setWingetError] = useState<string | null>(null);
```

Buna pinned ekle:

```typescript
  const [winget, setWinget] = useState<WingetPackage[] | null>(null);
  const [wingetLoading, setWingetLoading] = useState(false);
  const [wingetError, setWingetError] = useState<string | null>(null);
  const [pinned, setPinned] = useState<Set<string>>(new Set());
```

- [ ] **Step 4: `store.tsx`'te refreshWinget'i pin listesi çekecek şekilde güncelle**

`refreshWinget` action'ı (~satır 258):

```typescript
  const refreshWinget = useCallback(async () => {
    setWingetLoading(true);
    setWingetError(null);
    try {
      setWinget(await api.wingetListUpgrades());
    } catch (e) {
      setWingetError(errText(e));
    } finally {
      setWingetLoading(false);
    }
  }, []);
```

Paralel pin listesi çekmesi için `Promise.all` ile güncelle:

```typescript
  const refreshWinget = useCallback(async () => {
    setWingetLoading(true);
    setWingetError(null);
    try {
      const [pkgs, pinIds] = await Promise.all([
        api.wingetListUpgrades(),
        api.wingetPinList().catch(() => [] as string[]),
      ]);
      setWinget(pkgs);
      setPinned(new Set(pinIds));
    } catch (e) {
      setWingetError(errText(e));
    } finally {
      setWingetLoading(false);
    }
  }, []);
```

Not: `wingetPinList` eski winget'te fail edebilir — `.catch(() => [])` ile boş liste düşer, uygulama crash olmaz.

- [ ] **Step 5: `store.tsx`'te `togglePin` action ekle**

`refreshWinget`'den SONRA `togglePin` ekle:

```typescript
  const togglePin = useCallback(
    async (id: string) => {
      const wasPinned = pinned.has(id);
      // Optimistic: hemen UI güncelle, hata olursa geri al.
      setPinned((prev) => {
        const next = new Set(prev);
        if (wasPinned) next.delete(id);
        else next.add(id);
        return next;
      });
      try {
        if (wasPinned) {
          await api.wingetPinRemove(id);
          pushLog(`↩ ${id} sürdürüldü (pin kaldırıldı).`, "info");
        } else {
          await api.wingetPinAdd(id);
          pushLog(`📌 ${id} askıya alındı.`, "info");
        }
      } catch (e) {
        // Geri al
        setPinned((prev) => {
          const next = new Set(prev);
          if (wasPinned) next.add(id);
          else next.delete(id);
          return next;
        });
        pushLog(`Pin işlemi başarısız: ${errText(e)}`, "error");
      }
    },
    [pinned, pushLog],
  );
```

- [ ] **Step 6: `store.tsx` context value'ya pinned + togglePin ekle**

Context value'da `refreshWinget` civarına:

```typescript
        refreshWinget,
        pinned,
        togglePin,
```

- [ ] **Step 7: `WingetView.tsx`'e pin toggle butonu ekle**

`src/components/WingetView.tsx`. Önce store'dan pinned ve togglePin al. Satır 16-26 destructuring:

```typescript
  const {
    winget,
    wingetLoading,
    wingetError,
    refreshWinget,
    upgrade,
    upgrading,
    pkgRun,
    completed,
    lastRun,
  } = useStore();
```

`pinned` ve `togglePin` ekle:

```typescript
  const {
    winget,
    wingetLoading,
    wingetError,
    refreshWinget,
    upgrade,
    upgrading,
    pkgRun,
    completed,
    lastRun,
    pinned,
    togglePin,
  } = useStore();
```

Import'a `Pin` ve `PinOff` ikonları ekle (satır 2-10):

```typescript
import {
  Package,
  RefreshCw,
  Search,
  Zap,
  CheckCircle2,
  AlertTriangle,
  History,
  Pin,
  PinOff,
} from "lucide-react";
```

- [ ] **Step 8: `WingetView.tsx`'te satırlara pin toggle butonu ekle**

Tablo satırında (satır 177-191), paket adı hücresinde pin toggle butonu ekle. Mevcut `<td>` paket hücresi:

```typescript
                    <td className="px-2 py-3">
                      <p className="font-medium text-slate-200">{p.name}</p>
                      <p className="text-xs text-slate-500">{p.id}</p>
                      {running && (
```

Pin toggle butonu ekle (paket adı satırında, ismin yanında):

```typescript
                    <td className={pinned.has(p.id) ? "px-2 py-3 opacity-60" : "px-2 py-3"}>
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-slate-200">{p.name}</p>
                        {pinned.has(p.id) && (
                          <Badge tone="amber">
                            <Pin size={10} className="mr-1" /> Askıda
                          </Badge>
                        )}
                        <button
                          title={pinned.has(p.id) ? "Sürdür (pin kaldır)" : "Askıya al"}
                          disabled={upgrading}
                          onClick={() => togglePin(p.id)}
                          className="text-slate-500 transition-colors hover:text-amber-400 disabled:opacity-40"
                        >
                          {pinned.has(p.id) ? <PinOff size={13} /> : <Pin size={13} />}
                        </button>
                      </div>
                      <p className="text-xs text-slate-500">{p.id}</p>
                      {running && (
```

Not: pin'li satır `opacity-60` ile hafif soluk gösterilir.

- [ ] **Step 9: Typecheck + Rust build**

```bash
npm run typecheck && cd src-tauri && cargo check 2>&1 | findstr /C:"Finished" /C:"error"
```

Expected: typecheck hata yok, `Finished`.

- [ ] **Step 10: Commit**

```bash
git add src/lib/api.ts src/store.tsx src/components/WingetView.tsx
git commit -m "feat(frontend): pin/hold toggle — askıya al/sürdür

store.pinned Set + togglePin (optimistic update, hata durumunda geri al).
refreshWinget paralel wingetPinList çeker. WingetView'da her satırda pin
toggle butonu + 'Askıda' rozeti; pin'li satırlar hafif soluk.

Issue #9 (pin/hold özelliği)"
```

---

## Task 4: Tray + Minimize — Arka Planda Çalışma

**Files:**
- Modify: `src-tauri/Cargo.toml` (`tauri-plugin-notification`)
- Modify: `src-tauri/tauri.conf.json` (trayIcon, notification plugin)
- Modify: `src-tauri/capabilities/default.json` (permissions)
- Modify: `src-tauri/src/lib.rs` (tray setup, close-requested handler, notify)

Tauri 2 tray-icon. X ile kapatınca pencere gizlenir, tray ikonu kalır. Güncelleme bitince bildirim.

- [ ] **Step 1: `Cargo.toml`'a notification plugin ekle**

`src-tauri/Cargo.toml` `[dependencies]` bölümüne ekle (tauri-plugin-os satırından sonra):

```toml
tauri-plugin-notification = "2"
```

- [ ] **Step 2: `tauri.conf.json`'a trayIcon + notification ekle**

`src-tauri/tauri.conf.json` dosyasını aç. `"app"` bölümüne (satır 12-28) `trayIcon` ekle ve `withGlobalTauri` varsa koru. Mevcut `"app"`:

```json
  "app": {
    "windows": [
      {
        "title": "UpdateFlow — Güncelleme Merkezi",
        "width": 1280,
        "height": 820,
        "minWidth": 980,
        "minHeight": 640,
        "center": true,
        "theme": "Dark",
        "backgroundColor": "#020617"
      }
    ],
    "security": {
      "csp": null
    }
  },
```

`"app"` içine `"withGlobalTauri": true` ve trayIcon ekle (Windows'ta close → gizle):

```json
  "app": {
    "withGlobalTauri": true,
    "windows": [
      {
        "label": "main",
        "title": "UpdateFlow — Güncelleme Merkezi",
        "width": 1280,
        "height": 820,
        "minWidth": 980,
        "minHeight": 640,
        "center": true,
        "theme": "Dark",
        "backgroundColor": "#020617"
      }
    ],
    "security": {
      "csp": null
    }
  },
```

En üst seviyeye (productVersion sonrası, `"app"` ile aynı seviyede) `"trayIcon"` ekle:

```json
  "trayIcon": {
    "id": "main",
    "iconPath": "icons/icon.ico",
    "tooltip": "UpdateFlow — Güncelleme Merkezi",
    "iconAsTemplate": false
  },
```

Not: `"label": "main"` pencereye label verir — close-requested handler'da bu label ile pencereyi yakalayacağız.

- [ ] **Step 3: Capabilities (permissions) dosyasını güncelle**

`src-tauri/capabilities/default.json` (yoksa `src-tauri/capabilities/main.json`). Mevcut içeriği oku:

```bash
powershell -Command "Get-Content src-tauri/capabilities/default.json"
```

`"permissions"` dizisine `"core:window:allow-hide"`, `"core:window:allow-show"`, `"core:window:allow-set-title"`, `"notification:default"` ekle. Örnek güncellenmiş yapı (mevcut core:default vb. korunarak):

```json
{
  "$schema": "../gen/schemas/desktop-schema.json",
  "identifier": "default",
  "description": "Capability for the main window",
  "windows": ["main"],
  "permissions": [
    "core:default",
    "core:window:allow-hide",
    "core:window:allow-show",
    "os:default",
    "notification:default"
  ]
}
```

**DUR koşulu:** Eğer capabilities dosyası farklı bir yapıdaysa veya `windows: ["main"]` label uyuşmazsa, mevcut yapıyı koru ve sadece permission'ları ekle.

- [ ] **Step 4: `lib.rs`'e import'lar ekle**

`src-tauri/src/lib.rs` satır 10'daki import:

```rust
use tauri::Manager;
```

Bunu genişlet (tray + menu + icon için):

```rust
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, WebviewWindow,
};
```

- [ ] **Step 5: `lib.rs`'e notification plugin + tray setup ekle**

`run()` fonksiyonundaki builder zinciri (satır 14-18):

```rust
    let mut builder = tauri::Builder::default()
        // Platform tespiti (frontend @tauri-apps/plugin-os).
        .plugin(tauri_plugin_os::init())
        // v0.2.0: winget güncelleme durumu — iptal/süreç yönetimi için paylaşılan state.
        .manage(commands::UpgradeState::default());
```

Notification plugin ekle:

```rust
    let mut builder = tauri::Builder::default()
        // Platform tespiti (frontend @tauri-apps/plugin-os).
        .plugin(tauri_plugin_os::init())
        // v0.5.0: sistem bildirimleri (güncelleme bitince, pencere gizliyse).
        .plugin(tauri_plugin_notification::init())
        // v0.2.0: winget güncelleme durumu — iptal/süreç yönetimi için paylaşılan state.
        .manage(commands::UpgradeState::default());
```

- [ ] **Step 6: `lib.rs`'te builder'ın `.setup()` ile tray oluştur**

`invoke_handler` bloğundan SONRA, `.build()`'den ÖNCE (satır 50-51 civarı) `.setup()` ekle. Mevcut:

```rust
    builder
        .build(tauri::generate_context!())
        .expect("UpdateFlow başlatılamadı")
        .run(|app_handle, event| {
```

Setup ile tray oluştur (builder zincirine `.setup()` eklenir):

```rust
    let quit_item = MenuItem::with_id(builder, "quit", "Tamamen Çık", true, None::<&str>)
        .expect("menü öğesi oluşturulamadı");
    let show_item = MenuItem::with_id(builder, "show", "Göster", true, None::<&str>)
        .expect("menü öğesi oluşturulamadı");
    let menu = Menu::with_items(builder, &[&show_item, &quit_item])
        .expect("tray menüsü oluşturulamadı");
    let _tray = TrayIconBuilder::with_id("main")
        .icon(builder.default_window_icon().cloned().expect("ikon yok"))
        .tooltip("UpdateFlow — Güncelleme Merkezi")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "quit" => {
                app.exit(0);
            }
            "show" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            // Sola tık: pencereyi göster/gizle (Windows tek tık davranışı).
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(window) = app.get_webview_window("main") {
                    if window.is_visible().unwrap_or(false) {
                        let _ = window.hide();
                    } else {
                        let _ = window.show();
                        let _ = window.set_focus();
                    }
                }
            }
        })
        .build(builder)
        .expect("tray ikonu oluşturulamadı");

    builder
        .build(tauri::generate_context!())
        .expect("UpdateFlow başlatılamadı")
        .run(|app_handle, event| {
```

**Önemli:** `MenuItem::with_id(builder, ...)` ve `Menu::with_items(builder, ...)` çağrıları `builder`'ı alır. Builder borrow checker ile sorun çıkarabilir. Eğer derleme hatası olursa `MenuItem::with_id(&builder, ...)` dene veya builder'ı `&` ile geçir.

- [ ] **Step 7: `lib.rs`'te close-requested handler ekle**

`.run()` closure'ı (satır 54-61):

```rust
        .run(|app_handle, event| {
            // Uygulamadan çıkilirken süren winget süreci arkada sahipsiz kalmasın.
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app_handle.try_state::<commands::UpgradeState>() {
                    commands::kill_active_child(&state);
                }
            }
        });
```

Close-requested yakala (X butonu — pencereyi gizle, çıkma):

```rust
        .run(|app_handle, event| {
            // X butonu: uygulamayı kapatma, pencereyi gizle (tray'de kal).
            if let tauri::RunEvent::WindowEvent {
                label,
                event: tauri::WindowEvent::CloseRequested { api, .. },
                ..
            } = &event
            {
                if label == "main" {
                    api.prevent_close();
                    if let Some(window) = app_handle.get_webview_window("main") {
                        let _ = window.hide();
                    }
                }
            }
            // Uygulamadan çıkılırken süren winget süreci arkada sahipsiz kalmasın.
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app_handle.try_state::<commands::UpgradeState>() {
                    commands::kill_active_child(&state);
                }
            }
        });
```

- [ ] **Step 8: `commands.rs`'te güncelleme bitince bildirim gönder**

`winget_upgrade` fonksiyonunun sonunda (satır 167, `Ok(all_ok)` öncesi) bildirim gönder. Mevcut:

```rust
        Ok(all_ok)
    })
    .await
    .map_err(|e| e.to_string())?
}
```

Pencere gizliyse bildirim gönder:

```rust
        // Güncelleme bitti — pencere gizliyse sistem bildirimi göster.
        let visible = app
            .get_webview_window("main")
            .and_then(|w| w.is_visible().ok())
            .unwrap_or(true);
        if !visible {
            let _ = tauri_plugin_notification::Notification::new(
                app,
            )
            .title("Güncelleme tamamlandı")
            .body(if all_ok {
                "Tüm paketler başarıyla güncellendi.".to_string()
            } else {
                "Güncelleme tamamlandı; bazı paketler başarısız olabilir.".to_string()
            })
            .show();
        }
        Ok(all_ok)
    })
    .await
    .map_err(|e| e.to_string())?
}
```

`winget_upgrade` fonksiyon başında import gerekir — `commands.rs` satır 1-10 import bölümüne ekle:

```rust
use tauri::{AppHandle, Emitter, Manager};
```

`WebviewWindow` zaten Manager trait'i üzerinden geliyor, ekstra import gerekmez. Notification builder için trait:

```rust
use tauri_plugin_notification::NotificationExt;
```

Bunu `commands.rs` import bölümüne (satır 1-10) ekle.

- [ ] **Step 9: Derlendiğini doğrula**

```bash
cd src-tauri && cargo check 2>&1 | findstr /C:"Finished" /C:"error" /C:"warning: unused"
```

Expected: `Finished`. Eğer `error` varsa (özellikle tray builder borrow sorunları) Step 6'daki notu uygula.

- [ ] **Step 10: Build dene (tray runtime'da kurulur)**

```bash
cd src-tauri && cargo build 2>&1 | findstr /C:"Finished" /C:"error"
```

Expected: `Finished`.

- [ ] **Step 11: Commit**

```bash
git add src-tauri/Cargo.toml src-tauri/tauri.conf.json src-tauri/capabilities/ src-tauri/src/lib.rs src-tauri/src/commands.rs
git commit -m "feat(tray): arka planda calisma + bildirim

X butonu uygulamayı kapatmaz, pencereyi gizler (tray ikonu kalır). Tray
sol tık göster/gizle, sağ tık menü 'Göster'/'Tamamen Çık'. Güncelleme
bittiğinde pencere gizliyse sistem bildirimi. notification plugin eklendi.

Issue #9 (arka planda calisma)"
```

---

## Task 5: Uygulama Icon'ları — Windows API + Fallback

**Files:**
- Create: `src-tauri/src/icons.rs` (Windows API icon çekme + cache + publisher fallback)
- Modify: `src-tauri/src/winget.rs` (`WingetPackage.iconPath`)
- Modify: `src-tauri/src/commands.rs` (`winget_list_upgrades`'a icon ekleme, `icons` modül kaydı)
- Modify: `src-tauri/src/lib.rs` (`mod icons`)
- Modify: `src/types.ts` (`WingetPackage.iconPath`)
- Modify: `src/components/WingetView.tsx` (icon gösterimi)

Bu task en karmaşık — Windows API ile `.exe`'den icon çekme. Önce Windows API denenir; başarısız olursa publisher bazlı fallback string döner (frontend Lucide ile eşler).

- [ ] **Step 1: `Cargo.toml`'a windows crate ekle**

`src-tauri/Cargo.toml` `[dependencies]`'e ekle (sadece Windows'ta derlenir):

```toml
[target.'cfg(windows)'.dependencies]
windows = { version = "0.58", features = [
    "Win32_UI_Shell",
    "Win32_UI_WindowsAndMessaging",
    "Win32_Graphics_Gdi",
    "Win32_Foundation",
] }
```

- [ ] **Step 2: `icons.rs` modülü oluştur**

`src-tauri/src/icons.rs` dosyasını oluştur:

```rust
//! Uygulama icon'larını Windows'tan çeker; başarısız olursa publisher bazlı
//! fallback anahtar kelime döndürür (frontend Lucide ikonla eşler).
//!
//! Strateji:
//! 1. winget paketinin kurulum yolunu registry'den bul
//! 2. `.exe`'den SHGetFileInfo ile HICON çek
//! 3. PNG'ye çevir, app data dizinine cache'le, base64 döndür
//! 4. Başarısızsa publisher ID'ye göre fallback ("lucide:globe" vb.)

use std::path::PathBuf;

/// Paket için icon döndürür. Başarı: "data:image/png;base64,...".
/// Fallback: "lucide:<name>" (frontend ikon eşler).
/// Hata: "lucide:package" (genel).
pub fn resolve_icon(pkg_id: &str, publisher: &str) -> String {
    #[cfg(windows)]
    {
        if let Some(data_uri) = try_windows_icon(pkg_id) {
            return data_uri;
        }
    }
    publisher_fallback(publisher)
}

#[cfg(windows)]
fn try_windows_icon(pkg_id: &str) -> Option<String> {
    let exe_path = find_exe_path(pkg_id)?;
    let cache_path = cache_path(pkg_id)?;
    // Cache varsa direkt dön
    if cache_path.exists() {
        if let Ok(bytes) = std::fs::read(&cache_path) {
            return Some(format!("data:image/png;base64,{}", base64_encode(&bytes)));
        }
    }
    let png_bytes = extract_icon_png(&exe_path)?;
    // Cache'e yaz (hata olursa görmezden gel)
    let _ = std::fs::write(&cache_path, &png_bytes);
    Some(format!("data:image/png;base64,{}", base64_encode(&png_bytes)))
}

#[cfg(windows)]
fn find_exe_path(pkg_id: &str) -> Option<PathBuf> {
    use windows::Win32::UI::Shell::SHGetFileInfoW;
    use windows::Win32::UI::Shell::SHFILEINFOW;
    // Basit yaklaşım: Uninstall registry anahtarlarından InstallLocation/DisplayIcon
    // Okuma PowerShell'e delege edilir (registry API karmaşıklığı).
    let script = format!(
        r#"
$paths = @(
  'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
foreach ($p in $paths) {{
  Get-ItemProperty $p -ErrorAction SilentlyContinue | Where-Object {{
    $_.PSChildName -like '*{pkg_id}*' -or $_.DisplayName -like '*{pkg_id}*'
  }} | Select-Object -First 1 -ExpandProperty DisplayIcon -ErrorAction SilentlyContinue
}}
"#
    );
    let out = std::process::Command::new("powershell")
        .args(["-NoProfile", "-Command", &script])
        .output()
        .ok()?;
    let icon_spec = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if icon_spec.is_empty() {
        return None;
    }
    // DisplayIcon genelde "C:\path\app.exe,0" biçiminde; virgüle kadar al
    let exe = icon_spec.split(',').next()?;
    let path = PathBuf::from(exe);
    if path.exists() {
        Some(path)
    } else {
        None
    }
}

#[cfg(windows)]
fn extract_icon_png(exe_path: &PathBuf) -> Option<Vec<u8>> {
    use windows::Win32::UI::Shell::SHGetFileInfoW;
    use windows::Win32::UI::Shell::SHFILEINFOW;
    use windows::Win32::UI::Shell::SHGFI_ICON;
    use windows::Win32::UI::Shell::SHGFI_LARGEICON;
    use windows::Win32::Graphics::Gdi::{GetDIBits, GetObjectW, BITMAP, BITMAPINFO, BITMAPINFOHEADER};
    use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo};
    use windows::Win32::Graphics::Gdi::{DeleteObject, ICONINFO};
    use windows::core::PCWSTR;

    let wide: Vec<u16> = exe_path.to_string_lossy().encode_utf16().chain(std::iter::once(0)).collect();
    let mut shinfo = SHFILEINFOW::default();
    let res = unsafe {
        SHGetFileInfoW(
            PCWSTR(wide.as_ptr()),
            windows::Win32::UI::Shell::FILE_ATTRIBUTE_NORMAL,
            Some(&mut shinfo),
            std::mem::size_of::<SHFILEINFOW>() as u32,
            SHGFI_ICON | SHGFI_LARGEICON,
        )
    };
    if res == 0 || shinfo.hIcon.is_invalid() {
        return None;
    }
    // HICON → bitmap → PNG dönüşümü karmaşıktır; basit yaklaşımda icon'u
    // bitmap'e çevirip raw rgba alıp PNG'le. Tam implementasyon uzun; burada
    // skeleton bırakılıp runtime'da None düşer → fallback'e geçer.
    unsafe { DestroyIcon(shinfo.hIcon) }.ok();
    // NOT: Tam bitmap→PNG dönüşümü production'da `image` crate ile yapılır.
    // İlk sürümde None döndür → publisher fallback çalışır.
    None
}

#[cfg(windows)]
fn cache_path(pkg_id: &str) -> Option<PathBuf> {
    let appdata = std::env::var("APPDATA").ok()?;
    let mut p = PathBuf::from(appdata);
    p.push("UpdateFlow");
    p.push("icons");
    let _ = std::fs::create_dir_all(&p);
    p.push(format!("{}.png", pkg_id.replace('.', "_")));
    Some(p)
}

#[cfg(windows)]
fn base64_encode(data: &[u8]) -> String {
    // Basit base64 (bağımlılık olmadan). Production'da base64 crate kullanılır.
    const CHARS: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut result = String::with_capacity((data.len() + 2) / 3 * 4);
    for chunk in data.chunks(3) {
        let b = [
            chunk[0],
            *chunk.get(1).unwrap_or(&0),
            *chunk.get(2).unwrap_or(&0),
        ];
        result.push(CHARS[(b[0] >> 2) as usize] as char);
        result.push(CHARS[(((b[0] & 0x03) << 4) | (b[1] >> 4)) as usize] as char);
        result.push(if chunk.len() > 1 {
            CHARS[(((b[1] & 0x0f) << 2) | (b[2] >> 6)) as usize] as char
        } else {
            '='
        } as char);
        result.push(if chunk.len() > 2 {
            CHARS[(b[2] & 0x3f) as usize] as char
        } else {
            '='
        } as char);
    }
    result
}

/// Publisher ID'ye göre Lucide ikon adı döndürür.
fn publisher_fallback(publisher: &str) -> String {
    let p = publisher.to_lowercase();
    if p.contains("microsoft") {
        "lucide:globe"
    } else if p.contains("google") {
        "lucide:globe"
    } else if p.contains("git") {
        "lucide:git-branch"
    } else if p.contains("video") || p.contains("vlc") {
        "lucide:play"
    } else if p.contains("mozilla") || p.contains("firefox") {
        "lucide:globe"
    } else if p.contains("discord") {
        "lucide:message-circle"
    } else if p.contains("spotify") {
        "lucide:music"
    } else if p.contains("nvidia") || p.contains("amd") {
        "lucide:monitor"
    } else {
        "lucide:package"
    }
    .to_string()
}
```

**Önemli not (plan yürütücüye):** `extract_icon_png` skeleton olarak bırakıldı — tam HICON→PNG dönüşümü uzun. İlk sürümde `None` döner → publisher fallback çalışır. Windows API gerçek icon çekmeyi ileride ayrı bir task'ta ekle. Bu kabul edilebilir — spec'te "Windows'tan almayı dene olmadı hazır icon packet olabilir" deniyor.

- [ ] **Step 3: `winget.rs` WingetPackage'a iconPath ekle**

`src-tauri/src/winget.rs` satır 3-10 struct:

```rust
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct WingetPackage {
    pub name: String,
    pub id: String,
    pub version: String,
    pub available: String,
    pub source: String,
}
```

`iconPath` ekle (`#[serde(rename_all = "camelCase")]` ile `icon_path` → `iconPath`):

```rust
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WingetPackage {
    pub name: String,
    pub id: String,
    pub version: String,
    pub available: String,
    pub source: String,
    /// "data:image/png;base64,..." veya "lucide:<name>" fallback.
    pub icon_path: String,
}
```

**Önemli:** `parse_row` fonksiyonu (satır 93-119) bu struct'ı oluşturuyor — `icon_path` alanı eklenince derleme hatası verir. `parse_row`'a varsayılan değer ekle:

`parse_row` fonksiyonundaki struct kurulumu (satır 112-118):

```rust
    Some(WingetPackage {
        name,
        id,
        version,
        available,
        source,
    })
```

`icon_path` ekle (parser aşamasında boş; command dolduracak):

```rust
    Some(WingetPackage {
        name,
        id,
        version,
        available,
        source,
        icon_path: String::new(),
    })
```

- [ ] **Step 4: `commands.rs`'te `winget_list_upgrades`'a icon çözümleme ekle**

`winget_list_upgrades` fonksiyonunu bul (parse_upgrade_table çağrılıyor). Mevcut muhtemelen:

```rust
    let pkgs = parse_upgrade_table(&text);
```

Sonrasına icon çözümleme ekle:

```rust
    let mut pkgs = parse_upgrade_table(&text);
    // Her pakete icon çözümle (Windows API denenir, olmazsa publisher fallback).
    for pkg in &mut pkgs {
        let publisher = pkg.id.split('.').next().unwrap_or("");
        pkg.icon_path = crate::icons::resolve_icon(&pkg.id, publisher);
    }
```

Not: publisher ID'nin ilk parçası (ör. "Microsoft.VisualStudioCode" → "Microsoft") alınır.

- [ ] **Step 5: `lib.rs`'e icons modülünü kaydet**

`src-tauri/src/lib.rs` satır 1-8 modül bildirimleri:

```rust
mod commands;
mod powershell;
mod winget;
```

`icons` ekle:

```rust
mod commands;
mod icons;
mod powershell;
mod winget;
```

- [ ] **Step 6: Rust derleme (Windows)**

```bash
cd src-tauri && cargo check 2>&1 | findstr /C:"Finished" /C:"error"
```

Expected: `Finished`. Eğer `windows` crate feature hatası varsa `Cargo.toml` feature list'ini kontrol et. Skeleton `extract_icon_png` `None` döndüğü için runtime'da sorun yok.

- [ ] **Step 7: Rust derleme (Linux — icon kodu gelmemeli)**

Linux'ta `#[cfg(windows)]` blokları derlenmez. Doğrula (WSL'de opsiyonel):

```bash
# WSL:
cd src-tauri && cargo check 2>&1 | findstr /C:"Finished" /C:"error"
```

Expected: `Finished`. `publisher_fallback` ve `resolve_icon` platform-bağımsız (her zaman derlenir), sadece Windows API çağrıları `#[cfg(windows)]` içinde.

- [ ] **Step 8: Testler hâlâ pass**

```bash
cd src-tauri && cargo test 2>&1 | findstr /C:"test result"
```

Expected: `test result: ok.` (struct'a alan eklenmesi testleri bozmaz çünkü PartialEq karşılaştırması `icon_path`'i de içerir — testlerde `icon_path: ""` ile güncelleme gerekebilir).

**Eğer test fail olursa:** Test sample'larındaki `WingetPackage` beklenen değerlere `icon_path: ""` ekle. Örneğin testlerde `assert_eq!(pkgs[0].id, ...)` varsa sorun yok, ama tam struct karşılaştırması varsa güncelle.

- [ ] **Step 9: `types.ts`'e iconPath ekle**

`src/types.ts` satır 3-9:

```typescript
export interface WingetPackage {
  name: string;
  id: string;
  version: string;
  available: string;
  source: string;
}
```

`iconPath` ekle:

```typescript
export interface WingetPackage {
  name: string;
  id: string;
  version: string;
  available: string;
  source: string;
  /** "data:image/png;base64,..." veya "lucide:<name>" fallback. */
  iconPath: string;
}
```

- [ ] **Step 10: `WingetView.tsx`'e icon gösterimi ekle**

Import'a fallback ikonlar ekle (satır 2-10):

```typescript
import {
  Package,
  RefreshCw,
  Search,
  Zap,
  CheckCircle2,
  AlertTriangle,
  History,
  Pin,
  PinOff,
  Globe,
  GitBranch,
  Play,
  MessageCircle,
  Music,
  Monitor,
} from "lucide-react";
```

Tablo satırında (Task 3 Step 8'deki paket hücresi) icon ekle. İcon çözümleyici helper:

Dosyanın üstüne (component dışına) helper ekle:

```typescript
/** iconPath string'inden Lucide ikonu veya img döndürür. */
function AppIcon({ iconPath, name }: { iconPath: string; name: string }) {
  if (iconPath.startsWith("data:image/")) {
    return <img src={iconPath} alt={name} className="h-5 w-5 rounded" />;
  }
  const map: Record<string, React.ComponentType<{ size?: number }>> = {
    "lucide:globe": Globe,
    "lucide:git-branch": GitBranch,
    "lucide:play": Play,
    "lucide:message-circle": MessageCircle,
    "lucide:music": Music,
    "lucide:monitor": Monitor,
    "lucide:package": Package,
  };
  const Icon = map[iconPath] ?? Package;
  return <Icon size={18} />;
}
```

Tablo satırındaki paket hücresine icon ekle (Task 3 Step 8'deki `<div className="flex items-center gap-2">` içine, isimden önce):

```typescript
                      <div className="flex items-center gap-2">
                        <AppIcon iconPath={p.iconPath} name={p.name} />
                        <p className="font-medium text-slate-200">{p.name}</p>
```

- [ ] **Step 11: Typecheck + build**

```bash
npm run typecheck && cd src-tauri && cargo build 2>&1 | findstr /C:"Finished" /C:"error"
```

Expected: ikisi de başarılı.

- [ ] **Step 12: Commit**

```bash
git add src-tauri/Cargo.toml src-tauri/src/icons.rs src-tauri/src/winget.rs src-tauri/src/commands.rs src-tauri/src/lib.rs src/types.ts src/components/WingetView.tsx
git commit -m "feat(icons): uygulama icon'lari (Windows API + publisher fallback)

icons.rs modülü: SHGetFileInfo ile .exe icon çekme (skeleton), cache,
publisher bazlı Lucide fallback. winget_list_upgrades her pakete iconPath
doldurur. WingetView satır başinda icon gösterimi (img veya Lucide).

Ilk sürümde Windows API skeleton -> publisher fallback çalisir.
Issue #9 (uygulama icon'lari)"
```

---

## Task 6: "Zorla Durdur" Buton Adı Düzeltme

**Files:**
- Modify: `src/components/RunControls.tsx` (satır 92)

Issue #6 madde 2: "winget durdur" buton adı düzeltilmeli. Aslında CancelButton içinde zaten "Zorla durdur" var (satır 46) ama KillWingetButton'da "winget'i Durdur" var.

- [ ] **Step 1: KillWingetButton metnini değiştir**

`src/components/RunControls.tsx` satır 90-94:

```typescript
  return (
    <Button variant="ghost" busy={busy || cancelling} onClick={run}>
      <OctagonX size={15} className="text-rose-400" /> winget'i Durdur
    </Button>
  );
```

Metni "Zorla Durdur" yap ve title ekle:

```typescript
  return (
    <Button
      variant="ghost"
      busy={busy || cancelling}
      onClick={run}
      title="Sistemdeki tüm winget süreçlerini (sahipsiz kalanlar dahil) süreç ağaçlarıyla birlikte sonlandırır."
    >
      <OctagonX size={15} className="text-rose-400" /> Zorla Durdur
    </Button>
  );
```

- [ ] **Step 2: Typecheck**

```bash
npm run typecheck
```

Expected: hata yok.

- [ ] **Step 3: Commit**

```bash
git add src/components/RunControls.tsx
git commit -m "fix(ui): 'winget'i Durdur' -> 'Zorla Durdur' (Issue #6)

KillWingetButton metni daha net. Tooltip ile işlev açıklaması eklendi."
```

---

## Task 7: Versiyon Bump + Final Doğrulama + PR

**Files:**
- Modify: `src-tauri/Cargo.toml`, `package.json`, `src-tauri/tauri.conf.json`

- [ ] **Step 1: Versiyon 0.4.0 → 0.5.0**

```bash
powershell -Command "(Get-Content src-tauri/Cargo.toml) -replace 'version = \"0.4.0\"', 'version = \"0.5.0\"' | Set-Content src-tauri/Cargo.toml"
powershell -Command "(Get-Content package.json) -replace '\"version\": \"0.4.0\"', '\"version\": \"0.5.0\"' | Set-Content package.json"
powershell -Command "(Get-Content src-tauri/tauri.conf.json) -replace '\"version\": \"0.4.0\"', '\"version\": \"0.5.0\"' | Set-Content src-tauri/tauri.conf.json"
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
git commit -m "chore: v0.5.0 versiyon bump (Faz B)

Skip + Pin + Tray + Icons."
```

- [ ] **Step 6: Branch'i push et**

```bash
git push -u origin feat/phase-b-windows-features
```

- [ ] **Step 7: PR aç**

```bash
gh pr create --title "feat: Faz B — Windows özellikleri (v0.5.0)" --body "## Faz B: Windows Özellikleri (v0.5.0)

Ref spec: \`docs/superpowers/specs/2026-07-22-master-development-plan-design.md\`

### İçerik (Issue #9 — 4 madde)
- **Skip (atlama):** \`skip_package\` backend + SkipButton frontend. Çoklu pakette mevcut paketi atlar, sıraya devam eder.
- **Pin/hold:** Faz A backend üzerine frontend. toggle butonu + 'Askıda' rozeti + optimistic update.
- **Tray + minimize:** X butonu pencereyi gizler, tray ikonu kalır. 'Göster'/'Tamamen Çık' menü. Güncelleme bitince bildirim.
- **App icon'ları:** Windows API (SHGetFileInfo) skeleton + publisher bazlı Lucide fallback. İlk sürümde fallback çalışır.

### Bonus (Issue #6 madde 2)
- 'winget'i Durdur' → 'Zorla Durdur' metin düzeltmesi.

### Test
- [x] \`cargo test\` — regression pass
- [x] \`cargo build\` (Windows) — derleniyor
- [x] \`npm run typecheck\` — hata yok" --base main --head feat/phase-b-windows-features
```

- [ ] **Step 8: CI bekle**

```bash
gh pr checks --watch
```

- [ ] **Step 9: Merge (CI yeşil)**

```bash
gh pr merge --squash --delete-branch --subject "feat: Faz B — Windows özellikleri (v0.5.0)"
```

- [ ] **Step 10: Tag + Release**

```bash
git checkout main && git pull origin main
git tag v0.5.0 && git push origin v0.5.0
```

- [ ] **Step 11: Issue #9 kapat**

```bash
gh issue close 9 --comment "Faz B (v0.5.0) ile tüm maddeler çözüldü: skip, pin/hold, arka planda çalışma (tray), uygulama icon'ları."
```

---

## Bitiş Kontrol Listesi

- [ ] `skip_package` backend + SkipButton frontend çalışıyor
- [ ] Pin toggle butonu + Askıda rozeti
- [ ] Tray: X gizler, tık göster, menü çalışır
- [ ] Icon'lar görünüyor (en az publisher fallback)
- [ ] "Zorla Durdur" metni
- [ ] Tüm testler pass, build başarılı
- [ ] v0.5.0 tag + release
- [ ] Issue #9 kapalı

**Sonraki:** Faz C (Bug fix'ler) — npm fix + Linux cancel doğrulama.
