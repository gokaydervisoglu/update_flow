import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CancelButton } from "./RunControls";

const mocks = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => mocks.state }));

/** CancelButton'ın okuduğu store alanları. */
function setState(patch: Record<string, unknown> = {}) {
  mocks.state = {
    upgrading: true,
    cancelling: false,
    cancel: vi.fn(),
    killWinget: vi.fn(),
    ...patch,
  };
}

/** Menünün ilk öğesi ("Sırayı durdur"); menü kapalıysa null. */
const queueStop = () => screen.queryByRole("button", { name: /Sırayı durdur/ });

const openMenu = () => fireEvent.click(screen.getByRole("button", { name: "İptal" }));

describe("CancelButton (D5.6)", () => {
  it("İptal düğmesi menüyü açar", () => {
    setState();
    render(<CancelButton />);
    expect(queueStop()).toBeNull();
    openMenu();
    expect(queueStop()).not.toBeNull();
  });

  it("Esc açık menüyü kapatır; iptal eylemi başlatmaz", () => {
    const cancel = vi.fn();
    setState({ cancel });
    render(<CancelButton />);
    openMenu();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(queueStop()).toBeNull();
    expect(cancel).not.toHaveBeenCalled();
  });

  it("menünün dışına basılınca kapanır; menünün içine basılmak kapatmaz", () => {
    setState();
    render(<CancelButton />);
    openMenu();
    fireEvent.mouseDown(screen.getByRole("button", { name: /Sırayı durdur/ }));
    expect(queueStop()).not.toBeNull();

    fireEvent.mouseDown(document.body);
    expect(queueStop()).toBeNull();
  });

  it("güncelleme bitince açık menü kapanır; sonraki güncelleme kapalı başlar", () => {
    setState();
    const { rerender } = render(<CancelButton />);
    openMenu();
    expect(queueStop()).not.toBeNull();

    // Güncelleme biter: bileşen null çizer ama menü açık kalmamalı.
    setState({ upgrading: false });
    rerender(<CancelButton />);
    expect(screen.queryByRole("button", { name: "İptal" })).toBeNull();

    // Yeni güncelleme: menü kapalı başlar.
    setState({ upgrading: true });
    rerender(<CancelButton />);
    expect(screen.getByRole("button", { name: "İptal" })).toBeInTheDocument();
    expect(queueStop()).toBeNull();
  });
});

it("sistem genelinde durdurma sunmaz ve zorla durdurmayı tek kuyruğa iletir", () => {
  const cancel = vi.fn();
  const killWinget = vi.fn();
  setState({ cancel, killWinget });
  render(<CancelButton />);
  openMenu();
  expect(screen.queryByText(/Tümünü durdur/)).toBeNull();
  fireEvent.click(screen.getByText("Zorla durdur"));
  expect(cancel).toHaveBeenCalledWith(true);
  expect(killWinget).not.toHaveBeenCalled();
});
