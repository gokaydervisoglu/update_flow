import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RuntimeVersionsView } from "./RuntimeVersionsView";
import { api } from "../lib/api";
import type { VersionsReport } from "../types";

vi.mock("../lib/api", () => ({
  api: {
    developerVersionsScan: vi.fn(),
    developerVersionSwitch: vi.fn(),
    developerProjectPathsPick: vi.fn(),
    developerProjectPathsAdd: vi.fn(),
    developerProjectPathsRemove: vi.fn(),
  },
}));

const sampleReport: VersionsReport = {
  projectScanIncluded: false,
  projectPaths: [],
  errors: ["Node.js · örnek kontrol uyarısı"],
  runtimes: [
    {
      runtime: "Node.js",
      manager: "NVM",
      activeVersion: "22.12.0",
      previousVersion: "20.18.0",
      checkFailed: false,
      note: "NVM varsayılan sürümü yeni terminallerde geçerli olur.",
      projects: [],
      versions: [
        {
          id: "ver-1-0",
          version: "22.12.0",
          label: "v22.12.0",
          channel: "Maintenance LTS",
          eolStatus: "maintenance",
          eolNote: "LTS · Destek sonu: 2027-04",
          isActive: true,
          unused: false,
          canSwitch: false,
          isRollback: false,
          command: "nvm alias default v22.12.0",
          compatibilityWarnings: [],
          packageDiff: null,
        },
        {
          id: "ver-1-1",
          version: "20.18.0",
          label: "v20.18.0",
          channel: "Maintenance LTS",
          eolStatus: "eol",
          eolNote: "Destek 2026-04 tarihinde sona erdi.",
          isActive: false,
          unused: true,
          canSwitch: true,
          isRollback: true,
          command: "nvm alias default v20.18.0",
          compatibilityWarnings: ["Hedef sürümün desteği sona ermiş."],
          packageDiff: {
            onlyInActive: ["typescript@5.7.2"],
            onlyInTarget: ["eslint@9.0.0"],
            versionDiffs: [],
          },
        },
      ],
    },
  ],
};

describe("RuntimeVersionsView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders installed runtimes, EOL/unused badges, diffs, errors and supports rollback", async () => {
    vi.mocked(api.developerVersionsScan).mockResolvedValue(sampleReport);
    vi.mocked(api.developerVersionSwitch).mockResolvedValue(
      "Node.js varsayılan sürümü 20.18.0 olarak ayarlandı.",
    );

    render(<RuntimeVersionsView busy={false} />);

    await waitFor(() => expect(api.developerVersionsScan).toHaveBeenCalledWith(false));
    expect(await screen.findByText("Node.js")).toBeInTheDocument();
    expect(screen.getByText("Node.js · örnek kontrol uyarısı")).toBeInTheDocument();
    expect(screen.getByText("Kullanımda")).toBeInTheDocument();
    expect(screen.getByText(/Kullanılmıyor/)).toBeInTheDocument();
    expect(screen.getByText("Destek sonu")).toBeInTheDocument();
    // Ayrıntılar varsayılan kapalıdır; uyarı/ayrıntı düğmesine basılınca global paket farkları açılır.
    expect(screen.queryByText(/Global paket farkları/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /1 uyarı/i }));
    expect(screen.getByText(/Global paket farkları/)).toBeInTheDocument();

    // Trigger rollback confirmation and confirm
    const rollbackButtons = screen.getAllByRole("button", { name: /Önceki sürüme dön/i });
    fireEvent.click(rollbackButtons[0]);
    expect(screen.getByText(/Sürüm geçişini onayla/i)).toBeInTheDocument();

    const confirmBtn = screen.getAllByRole("button", { name: /^Önceki sürüme dön$/i })[0];
    fireEvent.click(confirmBtn);

    await waitFor(() => expect(api.developerVersionSwitch).toHaveBeenCalledWith("ver-1-1"));
    expect(
      await screen.findByText("Node.js varsayılan sürümü 20.18.0 olarak ayarlandı."),
    ).toBeInTheDocument();
  });

  it("runs optional project scan and persists user-picked project directories", async () => {
    vi.mocked(api.developerProjectPathsPick).mockResolvedValue(["/home/test/Projects"]);
    vi.mocked(api.developerProjectPathsRemove).mockResolvedValue([]);
    vi.mocked(api.developerVersionsScan)
      .mockResolvedValueOnce(sampleReport)
      .mockResolvedValueOnce({ ...sampleReport, projectScanIncluded: true, projectPaths: [] })
      .mockResolvedValueOnce({
        ...sampleReport,
        projectScanIncluded: true,
        projectPaths: ["/home/test/Projects"],
        runtimes: [
          {
            ...sampleReport.runtimes[0],
            projects: [
              {
                project: "demo-app",
                file: ".nvmrc",
                required: "20",
                matchesActive: false,
              },
            ],
          },
        ],
      });

    render(<RuntimeVersionsView busy={false} />);
    await waitFor(() => expect(api.developerVersionsScan).toHaveBeenCalledWith(false));

    const checkbox = screen.getByRole("checkbox");
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);

    await waitFor(() => expect(api.developerVersionsScan).toHaveBeenCalledWith(true));

    fireEvent.click(screen.getByRole("button", { name: /Klasör seç/i }));

    await waitFor(() => expect(api.developerProjectPathsPick).toHaveBeenCalled());
    expect(await screen.findByText("/home/test/Projects")).toBeInTheDocument();
    expect(await screen.findByText(/demo-app/i)).toBeInTheDocument();
  });
});
