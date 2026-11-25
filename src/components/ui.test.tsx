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
