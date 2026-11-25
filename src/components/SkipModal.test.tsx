import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SkipModal } from "./SkipModal";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

/** SkipModal'ın okuduğu store alanları. */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    skipped: [],
    unskipPackage: vi.fn(),
    unskipAll: vi.fn(),
    ...patch,
  };
}

describe("SkipModal (D5.6)", () => {
  it("Esc kapatmayı (onClose) çağırır", () => {
    setState();
    const onClose = vi.fn();
    render(<SkipModal onClose={onClose} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Belirgin adı Atlanan Paketler olan kalıcı bir diyalogdur", () => {
    setState();
    render(<SkipModal onClose={() => {}} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleName("Atlanan Paketler");
  });
});
