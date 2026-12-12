import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DiagnosticsView } from "./DiagnosticsView";
import { api } from "../lib/api";

vi.mock("../store", () => ({
  useStore: () => ({
    platform: "linux",
    apt: [{ name: "secret" }],
    snap: [],
    snapError: "private URL",
    linuxHealth: { auditPending: true },
    skipReady: true,
    sys: { computerName: "private" },
  }),
}));
vi.mock("../lib/api", () => ({
  api: {
    diagnostics: vi.fn(async (snapshot) => ({ timestamp: 42, snapshot, helper: "missing" })),
    exportDiagnostics: vi.fn(async () => "UpdateFlow-42.json"),
  },
}));

it("raporu kullanıcı isteğiyle oluşturur ve yalnız gösterilen durumları dışa aktarır", async () => {
  render(<DiagnosticsView />);
  expect(api.diagnostics).not.toHaveBeenCalled();
  const save = screen.getByText("JSON olarak kaydet");
  expect(save.closest("button")).toBeDisabled();
  fireEvent.click(screen.getByText("Tanıyı çalıştır"));
  expect(await screen.findByText("Bulunamadı")).toBeInTheDocument();
  const snapshot = { packages: "ok", secondary: "failed", system: "failed", preferences: "ok" };
  expect(api.diagnostics).toHaveBeenCalledWith(snapshot);
  expect(api.exportDiagnostics).not.toHaveBeenCalled();
  fireEvent.click(save);
  expect(await screen.findByText(/UpdateFlow-42.json/)).toBeInTheDocument();
  expect(api.exportDiagnostics).toHaveBeenCalledWith({
    timestamp: 42,
    snapshot,
    helper: "missing",
  });
});

it("Snap komutunu taramadan ayrı gösterir ve eksik işçiyi açıklar", async () => {
  vi.mocked(api.diagnostics).mockImplementationOnce(async (snapshot) => ({
    timestamp: 42,
    snapshot: { ...snapshot, secondary: "ok" },
    snap: "failed",
    worker: "missing",
  }));
  render(<DiagnosticsView />);
  fireEvent.click(screen.getByText("Tanıyı çalıştır"));
  expect((await screen.findByText("Snap komutu")).parentElement).toHaveTextContent(
    "Kontrol gerekli",
  );
  expect(screen.getByText("Snap taraması").parentElement).toHaveTextContent("Başarılı");
  expect(screen.getByText(/updateflow-worker/)).toBeVisible();
});
