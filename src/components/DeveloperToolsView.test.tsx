import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DeveloperToolsView } from "./DeveloperToolsView";

const state = vi.hoisted(() => ({ data: {} as Record<string, unknown> }));
vi.mock("../store", () => ({ useStore: () => state.data }));
const regular = {
  id: "1",
  name: "Vercel",
  source: "npm · Node 24.11.0",
  current: "1.0.0",
  target: "1.0.1",
  change: "Patch",
  command: "npm …",
  single: false,
};
const risky = {
  ...regular,
  id: "2",
  name: "Codex",
  change: "Minor · 0.x riskli",
  single: true,
};
const native = {
  ...regular,
  id: "3",
  name: "Claude Code",
  source: "Native",
  note: "Otomatik güncelleme: Açık",
  single: true,
  command: "claude update",
};
function setup(items: unknown[], errors: string[] = []) {
  const runDeveloper = vi.fn();
  state.data = {
    developer: { items, errors },
    runDeveloper,
    refreshDeveloper: vi.fn(),
    busyIds: new Set(),
  };
  render(<DeveloperToolsView />);
  return runDeveloper;
}
it("riskli ve native işlemleri topluya katmaz, onay bekler", () => {
  const run = setup([regular, risky, native]);
  expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText(/Seçilenleri Güncelle/));
  expect(run).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Onayla ve güncelle"));
  expect(run).toHaveBeenCalledWith([regular]);
});
it("otomatik açıkken manuel Claude güncellemesine izin verir", () => {
  const run = setup([native]);
  fireEvent.click(screen.getByText("Elle güncelle"));
  fireEvent.click(screen.getByText("Vazgeç"));
  expect(run).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Elle güncelle"));
  fireEvent.click(screen.getByText("Onayla ve güncelle"));
  expect(run).toHaveBeenCalledWith([native]);
});
it("aynı paketi runtime ile filtreler ve kısmi ağ hatasını korur", () => {
  setup(
    [regular, { ...regular, id: "4", source: "npm · Node 26.14.0", security: true }],
    ["Ağ kesildi"],
  );
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "26.14" } });
  expect(screen.getAllByText("Vercel")).toHaveLength(1);
  expect(screen.getByText("Ağ kesildi")).toBeInTheDocument();
  expect(screen.getByText("Güvenlik düzeltmesi", { selector: "span" })).toBeInTheDocument();
});

it("yeni aile ve varsayılan değişikliği ayrı onay ister ve toplu seçime girmez", () => {
  const node = {
    ...regular,
    id: "a",
    name: "Node.js",
    source: "NVM",
    current: "24.11.0",
    isDefault: true,
    target: "",
    command: "",
  };
  const other = { ...node, id: "b", current: "26.15.0", isDefault: false };
  const change = {
    ...node,
    id: "c",
    single: true,
    nodeAction: "setDefault",
    target: other.current,
    command: "nvm alias default 26.15.0",
    note: "codex-t3",
  };
  const install = {
    ...change,
    id: "d",
    nodeAction: "installMajor",
    target: "27.2.0",
    command: "nvm install -b --skip-default-packages 27.2.0",
  };
  const run = setup([node, other, change, install]);
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByRole("combobox", { name: "Node.js sürümü" })).toBeNull();
  fireEvent.click(screen.getByText("Sürüm yönetimi"));
  const select = screen.getByRole("combobox");
  fireEvent.change(select, { target: { value: "d" } });
  fireEvent.click(screen.getByText("Kurulumu incele"));
  expect(screen.getByText("Onayla ve ayrı kur")).toBeVisible();
  expect(run).not.toHaveBeenCalled();
  fireEvent.change(select, { target: { value: "c" } });
  expect(screen.getByText(/codex-t3/)).toBeVisible();
  expect(screen.queryByText("Onayla ve ayrı kur")).toBeNull();
  fireEvent.click(screen.getByText("Geçişi incele"));
  expect(run).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Onayla ve varsayılanı değiştir"));
  expect(run).toHaveBeenCalledWith([change]);
});

it("sadece açılan satırın ayrıntılarını gösterir ve gizlenen seçimi çalıştırmaz", () => {
  setup([
    { ...regular, note: "Vercel ayrıntısı" },
    { ...native, automatic: true, checked: true, target: "", note: "/private/claude" },
  ]);
  expect(screen.queryByText("/private/claude")).toBeNull();
  fireEvent.click(screen.getByText("Claude Code"));
  expect(screen.getByText("/private/claude")).toBeVisible();
  fireEvent.click(screen.getByText("Vercel"));
  expect(screen.queryByText("/private/claude")).toBeNull();
  expect(screen.getByText("Vercel ayrıntısı")).toBeVisible();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "upToDate" } });
  expect(screen.queryByText("Vercel")).toBeNull();
  expect(screen.getByText("Otomatik açık")).toBeVisible();
  expect(screen.getByText(/Seçilenleri Güncelle/)).toBeDisabled();
});

it("kurulu hedefi güncelleme olarak sunmaz ve kaldırma için tam sürüm ister", async () => {
  const { api } = await import("../lib/api");
  const old = {
    ...regular,
    name: "Node.js",
    source: "NVM",
    current: "24.11.0",
    target: "24.24.0",
    targetInstalled: true,
    security: true,
    command: "",
    single: true,
  };
  const removal = {
    ...old,
    nodeAction: "remove" as const,
    id: "remove-1",
    channel: "LTS",
    advisory: null,
    note: "",
    command: "nvm uninstall 24.11.0",
  };
  const inspect = vi.spyOn(api, "reviewRemoval").mockResolvedValue(removal);
  const run = setup([old, { ...old, id: "b", security: false }]);
  expect(screen.getByText("Güncel sürüm zaten kurulu")).toBeVisible();
  fireEvent.click(screen.getByText("Güvenli sürüm zaten kurulu"));
  expect(screen.queryByText("Elle güncelle")).toBeNull();
  fireEvent.click(screen.getByText("Eski sürümü kaldır"));
  const confirm = await screen.findByText("24.11.0 sürümünü kalıcı olarak kaldır");
  expect(confirm).toBeDisabled();
  const input = screen.getByLabelText(/Onay için/);
  fireEvent.change(input, { target: { value: "24.24.0" } });
  expect(confirm).toBeDisabled();
  fireEvent.change(input, { target: { value: "24.11.0" } });
  expect(run).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  expect(run).toHaveBeenCalledWith([removal], "24.11.0");
  inspect.mockRestore();
});
