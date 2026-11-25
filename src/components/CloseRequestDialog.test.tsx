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
