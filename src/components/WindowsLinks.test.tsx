import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DriversView } from "./DriversView";
import { WindowsUpdateView } from "./WindowsUpdateView";
import { api } from "../lib/api";

vi.mock("../store", () => ({
  useStore: () => ({
    gpus: [{ name: "NVIDIA GPU", driverVersion: "1" }],
    winget: [], pinned: new Set(), wu: [],
  }),
}));
vi.mock("../lib/api", () => ({
  api: { openWindowsUpdateSettings: vi.fn(), openNvidiaDownload: vi.fn() },
  nvidiaFriendlyVersion: () => null,
}));

it("Windows Update yüklemesini kullanıcıya bırakır", async () => {
  render(<WindowsUpdateView />);
  fireEvent.click(screen.getByRole("button", { name: /Windows Update’i Aç/ }));
  expect(await screen.findByText(/Windows Ayarları’ndan yönetin/)).toBeTruthy();
  expect(api.openWindowsUpdateSettings).toHaveBeenCalledOnce();
});

it("Ayarlar açılamazsa hata gösterir", async () => {
  vi.mocked(api.openWindowsUpdateSettings).mockRejectedValueOnce("izin yok");
  render(<WindowsUpdateView />);
  fireEvent.click(screen.getByRole("button", { name: /Windows Update’i Aç/ }));
  expect(await screen.findByText(/Ayarlar açılamadı: izin yok/)).toBeTruthy();
});

it("NVIDIA için yalnızca istek üzerine indirme sayfasını açar", () => {
  render(<DriversView />);
  expect(api.openNvidiaDownload).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /NVIDIA App indirme/ }));
  expect(api.openNvidiaDownload).toHaveBeenCalledOnce();
});
