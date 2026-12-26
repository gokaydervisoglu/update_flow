import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DeveloperToolsView } from "./DeveloperToolsView";
import { api } from "../lib/api";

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

it("yeni aile kurulumu ayrı onay ister ve toplu seçime girmez", async () => {
  vi.spyOn(api, "developerVersionsScan").mockResolvedValue({
    projectScanIncluded: false,
    projectPaths: [],
    errors: [],
    runtimes: [
      {
        runtime: "Node.js",
        manager: "NVM",
        activeVersion: "24.11.0",
        previousVersion: null,
        checkFailed: false,
        note: "NVM varsayılan sürümü yeni terminallerde geçerli olur.",
        projects: [],
        versions: [
          {
            id: "ver-1-0",
            version: "24.11.0",
            label: "v24.11.0",
            channel: "Active LTS",
            eolStatus: "supported",
            eolNote: "Destekleniyor.",
            isActive: true,
            unused: false,
            canSwitch: false,
            isRollback: false,
            command: "nvm alias default v24.11.0",
            compatibilityWarnings: [],
            packageDiff: null,
          },
        ],
      },
    ],
  });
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
  const install = {
    ...node,
    id: "d",
    single: true,
    nodeAction: "installMajor",
    target: "27.2.0",
    command: "nvm install -b --skip-default-packages 27.2.0",
  };
  const run = setup([node, install]);
  expect(screen.queryByRole("checkbox")).toBeNull();
  fireEvent.click(screen.getByText("Sürüm yönetimi"));
  const select = await screen.findByRole("combobox");
  fireEvent.change(select, { target: { value: "d" } });
  fireEvent.click(screen.getByText("Kurulumu incele"));
  expect(screen.getByText("Onayla ve ayrı kur")).toBeVisible();
  expect(run).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Onayla ve ayrı kur"));
  expect(run).toHaveBeenCalledWith([install]);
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
  expect(screen.getByRole("button", { name: "Güncel sürüm zaten kurulu" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Güvenli sürüm zaten kurulu" }));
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

it("sürüm değişim etiketlerini Türkçeleştirerek gösterir", () => {
  setup([
    { ...regular, id: "p1", name: "ToolA", change: "Major", single: true },
    { ...regular, id: "p2", name: "ToolB", change: "Minor", single: false },
    { ...regular, id: "p3", name: "ToolC", change: "Patch", single: false },
    { ...regular, id: "p4", name: "ToolD", change: "Minor · 0.x riskli", single: true },
  ]);
  expect(screen.getByText("Ana sürüm")).toBeVisible();
  expect(screen.getByText("Ara sürüm")).toBeVisible();
  expect(screen.getByText("Düzeltme")).toBeVisible();
  expect(screen.getByText("Uyumluluk riski")).toBeVisible();
  expect(screen.queryByText("Major")).toBeNull();
  expect(screen.queryByText("Minor")).toBeNull();
  expect(screen.queryByText("Patch")).toBeNull();
});

it("AI sekmesini varsayılan açar, başlatıcı ve pasif rozetlerini gösterir, Minor (0.x) seçilebilir", () => {
  const skipPackagePermanent = vi.fn();
  const codexActive = {
    ...regular,
    id: "ai-1",
    name: "@openai/codex",
    source: "npm · Node 24.11.0",
    current: "0.177.4",
    target: "0.180.0",
    change: "Minor (0.x)",
    single: false,
    category: "ai",
    active: true,
    launchers: ["codex-t3"],
    installPath: "/home/demo/.nvm/versions/node/v24.11.0/lib/node_modules/@openai/codex",
    skipKey: "dev:npm:24.11.0:@openai/codex",
  };
  const codexInactive = {
    ...codexActive,
    id: "ai-2",
    source: "npm · Node 24.24.0",
    current: "0.175.0",
    active: false,
    launchers: [],
    skipKey: "dev:npm:24.24.0:@openai/codex",
  };
  const runDeveloper = vi.fn();
  state.data = {
    developer: { items: [regular, codexInactive, codexActive], errors: [] },
    runDeveloper,
    refreshDeveloper: vi.fn(),
    skipPackagePermanent,
    skipped: [],
    busyIds: new Set(),
  };
  render(<DeveloperToolsView />);

  // AI sekmesi varsayılan açık; non-AI Vercel bu sekmede gizli.
  expect(screen.getByRole("button", { name: /AI & Kodlama Ortamları/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.queryByText("Vercel")).toBeNull();
  expect(screen.getByText("codex-t3")).toBeVisible();
  expect(screen.getByText("Pasif kurulum")).toBeVisible();
  expect(screen.getAllByText("Minor (0.x)")).toHaveLength(2);

  // Minor (0.x) seçilebilir ve aktif satır önce gelir.
  const boxes = screen.getAllByRole("checkbox");
  expect(boxes).toHaveLength(2);
  fireEvent.click(boxes[0]);
  fireEvent.click(screen.getByText(/Seçilenleri Güncelle/));
  fireEvent.click(screen.getByText("Onayla ve güncelle"));
  expect(runDeveloper).toHaveBeenCalledWith([codexActive]);

  // 3 nokta menüsünden sürüm atlama çağrılır.
  const menus = screen.getAllByRole("button", { name: /@openai\/codex · Paket işlemleri/ });
  fireEvent.click(menus[0]);
  fireEvent.click(screen.getByRole("menuitem", { name: /Sürümü atla/ }));
  expect(skipPackagePermanent).toHaveBeenCalledWith(
    "dev:npm:24.11.0:@openai/codex",
    "@openai/codex",
    { skippedVersion: "0.180.0" },
  );
});
