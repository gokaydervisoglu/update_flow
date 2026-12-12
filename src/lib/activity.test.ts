import { expect, it } from "vitest";
import { milestone } from "./activity";

it("geç gelen günlük satırları doğrulamayı veya hata sonucunu geri alamaz", () => {
  const activity = { source: "APT + Snap", state: "running", stage: "Hazırlık" } as const;
  const line = "▶ Snap · Paketler yenileniyor.";
  expect(milestone(activity, line)?.stage).toBe("Snap paketleri yenileniyor");
  expect(milestone(activity, "✔ APT komutu tamamlandı.")).toBe(activity);
  for (const state of ["checking", "failed", "cancelled", "success"] as const) {
    const done = { ...activity, state };
    expect(milestone(done, line)).toBe(done);
  }
});
