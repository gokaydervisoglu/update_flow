import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ActionMenu } from "./ActionMenu";
import { useEscape } from "../lib/useEscape";
import { Card } from "./ui";

describe("ui — siyah kare düzeltmesi (#17) ve ActionMenu", () => {
  it("Card bulanıklaştırma filtresi kullanmaz", () => {
    const { container } = render(<Card>İçerik</Card>);
    const root = container.firstElementChild;
    expect(root).not.toBeNull();
    expect(root?.className ?? "").not.toMatch(/backdrop-blur|\bblur-/);
  });

  it("ActionMenu açılır, klavyeyle gezinir, Esc ile odağı tetikleyiciye döndürür", () => {
    const onCopy = vi.fn();
    const onSkip = vi.fn();
    render(
      <div>
        <button type="button">Dışarı</button>
        <ActionMenu
          label="Paket işlemleri"
          items={[
            { id: "copy", label: "Komutu kopyala", onSelect: onCopy },
            { id: "disabled", label: "Devre dışı", disabled: true, onSelect: vi.fn() },
            { id: "skip", label: "Atla", tone: "danger", dividerBefore: true, onSelect: onSkip },
          ]}
        />
      </div>,
    );

    const trigger = screen.getByRole("button", { name: "Paket işlemleri" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu")).toBeNull();

    // Açıldığında ilk etkin öğeye odaklanır ve yön tuşlarıyla gezinir.
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const copyItem = screen.getByRole("menuitem", { name: "Komutu kopyala" });
    const skipItem = screen.getByRole("menuitem", { name: "Atla" });
    expect(copyItem).toHaveFocus();

    fireEvent.keyDown(screen.getByRole("menu"), { key: "ArrowDown" });
    expect(skipItem).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "ArrowUp" });
    expect(copyItem).toHaveFocus();

    // Esc menüyü kapatır ve odağı tetikleyiciye geri verir.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(trigger).toHaveFocus();

    // Öğe seçimi çalışır ve menüyü kapatır.
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: "Komutu kopyala" }));
    expect(onCopy).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).toBeNull();

    // Dışarı tıklama kapatır.
    fireEvent.click(trigger);
    fireEvent.mouseDown(screen.getByRole("button", { name: "Dışarı" }));
    expect(screen.queryByRole("menu")).toBeNull();
    expect(onSkip).not.toHaveBeenCalled();
  });

  it("ActionMenu kapalıyken kopyalama geri bildirimini tetikleyicide ve status alanında gösterir", () => {
    render(
      <ActionMenu
        label="Paket işlemleri"
        feedback="Kopyalandı"
        items={[{ id: "copy", label: "Komutu kopyala", onSelect: vi.fn() }]}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Kopyalandı");
    expect(screen.getByRole("button", { name: "Paket işlemleri · Kopyalandı" })).toBeVisible();
  });

  it("useEscape aynı anda açık katmanlardan yalnızca en üsttekini kapatır", () => {
    const closePanel = vi.fn();
    const closeMenu = vi.fn();
    function Layers({ menuOpen }: { menuOpen: boolean }) {
      useEscape(true, closePanel);
      useEscape(menuOpen, closeMenu);
      return null;
    }
    const { rerender } = render(<Layers menuOpen={true} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(closeMenu).toHaveBeenCalledOnce();
    expect(closePanel).not.toHaveBeenCalled();

    rerender(<Layers menuOpen={false} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(closePanel).toHaveBeenCalledOnce();
  });

  it("ActionMenu öğe listesi boşsa tetikleyici çizmez", () => {
    const { container } = render(<ActionMenu label="Boş menü" items={[]} />);
    expect(container.firstChild).toBeNull();
  });
});
