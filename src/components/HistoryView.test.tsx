import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { HistoryView } from "./HistoryView";
import type { HistoryEntry } from "../types";

const clearHistory = vi.fn().mockResolvedValue(undefined);
let mockHistory: HistoryEntry[] = [];

vi.mock("../store", () => ({
  useStore: () => ({
    history: mockHistory,
    clearHistory,
    upgrading: false,
  }),
}));

describe("HistoryView", () => {
  it("renders empty state when no history exists", () => {
    mockHistory = [];
    render(<HistoryView />);
    expect(screen.getByText(/Henüz güncelleme geçmişi yok/i)).toBeInTheDocument();
  });

  it("lists entries, filters by status, and clears history", () => {
    mockHistory = [
      {
        id: "1",
        timestamp: 1_700_000_000,
        source: "apt",
        packageId: "curl",
        packageName: "curl",
        fromVersion: "8.0",
        toVersion: "8.1",
        status: "success",
      },
      {
        id: "2",
        timestamp: 1_700_000_100,
        source: "winget",
        packageId: "Git.Git",
        packageName: "Git",
        fromVersion: "2.44",
        toVersion: "2.45",
        status: "failed",
        message: "timeout",
      },
    ];
    render(<HistoryView />);
    expect(screen.getByText("curl")).toBeInTheDocument();
    expect(screen.getByText("Git")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Başarısız$/i }));
    expect(screen.queryByText("curl")).not.toBeInTheDocument();
    expect(screen.getByText("Git")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Geçmişi Temizle/i }));
    expect(clearHistory).toHaveBeenCalledTimes(1);
  });
});
