import { t } from "../i18n";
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
  if (state === "failed") return t("scanFailed");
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
  if (states.includes("loading")) return { fresh: false, text: t("checkingForUpdates") };

  if (states.length > 0 && states.every((s) => s === "empty")) {
    return { fresh: true, text: t("yourSystemAppearsUpToDate") };
  }

  const parts: string[] = [];
  const failed = states.filter((s) => s === "failed").length;
  const unscanned = states.filter((s) => s === "unscanned").length;
  if (failed > 0) parts.push(t("failedScans0", failed));
  if (unscanned > 0) parts.push(t("sourcesNotYetScanned0", unscanned));
  if (updatable > 0) parts.push(t("pendingUpdates0", updatable));
  // Tutarlı olmayan bir anlık görüntüde (kapsanan paket yok) mesaj boş kalmaz.
  return { fresh: false, text: parts.length ? parts.join(" ") : t("scanComplete") };
}
