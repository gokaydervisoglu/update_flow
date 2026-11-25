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
