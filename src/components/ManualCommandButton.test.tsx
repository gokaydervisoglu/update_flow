import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { ManualCommandButton } from "./ManualCommandButton";

vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({ writeText: vi.fn() }));

const ALL = "sudo apt-get update && sudo apt-get upgrade --no-remove --no-install-recommends --with-new-pkgs";
const CURL = "sudo apt-get update && sudo apt-get install --no-remove --no-install-recommends --only-upgrade -- curl";

const renderButton = () => render(<ManualCommandButton source="apt" selection={[]} />);
const trigger = () => screen.getByRole("button", { name: "Komut" });
const copyButton = () => screen.queryByRole("button", { name: "Kopyala" });
const openBox = () => fireEvent.click(trigger());

describe("ManualCommandButton", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("kapalıyken yalnız düğme görünür; kutu yoktur", () => {
    renderButton();
    expect(trigger()).toBeInTheDocument();
    expect(copyButton()).toBeNull();
    expect(screen.queryByText(ALL)).toBeNull();
  });

  it("tıklanınca açılır ve doğru komutu yazar", () => {
    renderButton();
    openBox();
    expect(screen.getByText(ALL)).toBeInTheDocument();
    expect(screen.getByText("Kopyala")).toBeInTheDocument();
    expect(screen.getByText("Tüm paketler")).toBeInTheDocument();
    expect(
      screen.getByText("Bu komutu bir terminalde çalıştırın; şifreniz istenir."),
    ).toBeInTheDocument();
  });

  it("Kopyala komutu panoya yazar ve iki saniye Kopyalandı gösterir", async () => {
    vi.useFakeTimers();
    vi.mocked(writeText).mockResolvedValue(undefined);
    renderButton();
    openBox();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Kopyala" }));
    });
    expect(writeText).toHaveBeenCalledWith(ALL);
    expect(screen.getByRole("button", { name: "Kopyalandı" })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("button", { name: "Kopyala" })).toBeInTheDocument();
  });

  it("seçim değişince komut değişir", () => {
    const { rerender } = renderButton();
    openBox();
    rerender(<ManualCommandButton source="apt" selection={["curl"]} />);
    expect(screen.getByText(CURL)).toBeInTheDocument();
    expect(screen.queryByText(ALL)).toBeNull();
    expect(screen.getByText("Seçili 1 paket")).toBeInTheDocument();
  });

  it("Esc kutuyu kapatır", () => {
    renderButton();
    openBox();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(copyButton()).toBeNull();
  });

  it("kutunun dışına basılınca kapanır", () => {
    renderButton();
    openBox();
    fireEvent.mouseDown(document.body);
    expect(copyButton()).toBeNull();
  });
});
