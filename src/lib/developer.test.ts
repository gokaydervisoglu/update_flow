import { describe, expect, it } from "vitest";
import { developerSkipId, isDeveloperUpdateRow, sortDeveloperItems } from "./developer";
import type { DeveloperItem } from "../types";

const base = (patch: Partial<DeveloperItem>): DeveloperItem => ({
  id: "1",
  name: "tool",
  source: "npm",
  current: "1.0.0",
  target: "",
  channel: "",
  change: "",
  security: false,
  advisory: null,
  note: "",
  command: "",
  single: false,
  ...patch,
});

describe("developer helpers", () => {
  it("uses skipKey when present and falls back deterministically", () => {
    expect(developerSkipId(base({ skipKey: "dev:npm:24.11.0:@openai/codex" }))).toBe(
      "dev:npm:24.11.0:@openai/codex",
    );
    expect(developerSkipId(base({ source: "Native", name: "OpenCode" }))).toBe(
      "dev:native:opencode",
    );
  });

  it("identifies actionable developer update rows", () => {
    expect(isDeveloperUpdateRow(base({ target: "1.1.0" }))).toBe(true);
    expect(isDeveloperUpdateRow(base({ target: "1.1.0", targetInstalled: true }))).toBe(false);
    expect(isDeveloperUpdateRow(base({ target: "1.1.0", nodeAction: "installMajor" }))).toBe(false);
    expect(isDeveloperUpdateRow(base({ target: "" }))).toBe(false);
  });

  it("sorts active updates before inactive updates and up-to-date rows", () => {
    const rows = [
      base({ id: "inactive-ok", active: false }),
      base({ id: "active-ok", active: true }),
      base({ id: "inactive-upd", target: "2.0.0", active: false }),
      base({ id: "active-upd", target: "2.0.0", active: true }),
    ];
    expect(sortDeveloperItems(rows).map((r) => r.id)).toEqual([
      "active-upd",
      "inactive-upd",
      "active-ok",
      "inactive-ok",
    ]);
  });
});
