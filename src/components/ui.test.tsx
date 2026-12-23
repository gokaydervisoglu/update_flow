import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ActionMenu } from "./ActionMenu";
import { Card } from "./ui";

describe("ui — siyah kare düzeltmesi (#17) ve ActionMenu", () => {
  it("Card bulanıklaştırma filtresi kullanmaz", () => {
    const { container } = render(<Card>İçerik</Card>);
    const root = container.firstElementChild;
    expect(root).not.toBeNull();
    expect(root?.className ?? "").not.toMatch(/backdrop-blur|\bblur-/);
  });

  it("ActionMenu açılır, öğeyi çalıştırıp kapanır; Esc ve dışarı tıklama ile kapanır", () => {
    const onCopy = vi.fn();
    const onSkip = vi.fn();
    render(
      <div>
        <button type="button">Dışarı</button>
        <ActionMenu
          label="Paket işlemleri"
          items={[
            { id: "copy", label: "Komutu kopyala", onSelect: onCopy },
            { id: "skip", label: "Atla", tone: "danger", dividerBefore: true, onSelect: onSkip },
          ]}
        />
      </div>,
    );

    const trigger = screen.getByRole("button", { name: "Paket işlemleri" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu")).toBeNull();

    // Aç ve öğeyi seç.
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("menuitem", { name: "Komutu kopyala" }));
    expect(onCopy).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).toBeNull();

    // Tekrar aç ve Esc ile kapat.
    fireEvent.click(trigger);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();

    // Tekrar aç ve dışarı tıklayarak kapat.
    fireEvent.click(trigger);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("button", { name: "Dışarı" }));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(onSkip).not.toHaveBeenCalled();
  });

  it("ActionMenu öğe listesi boşsa tetikleyici çizmez", () => {
    const { container } = render(<ActionMenu label="Boş menü" items={[]} />);
    expect(container.firstChild).toBeNull();
  });
});
