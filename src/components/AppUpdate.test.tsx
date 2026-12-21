import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { t } from "../i18n";
import { api } from "../lib/api";
import { AppUpdate } from "./AppUpdate";

vi.mock("../lib/api", () => ({ api: { checkUpdate: vi.fn(), installUpdate: vi.fn() } }));

it("requires explicit approval for the displayed version after the package queue finishes", async () => {
  vi.mocked(api.checkUpdate).mockResolvedValue("0.15.0");
  vi.mocked(api.installUpdate).mockRejectedValueOnce("changed");
  const view = render(<AppUpdate busy />);
  const install = await screen.findByRole("button", { name: t("installAppUpdate") });
  expect(install).toBeDisabled();
  expect(api.installUpdate).not.toHaveBeenCalled();
  view.rerender(<AppUpdate busy={false} />);
  fireEvent.click(install);
  expect(api.installUpdate).toHaveBeenCalledWith("0.15.0");
  expect(await screen.findByText(t("updateChanged"))).toBeVisible();
  vi.mocked(api.checkUpdate).mockResolvedValueOnce(null);
  fireEvent.click(screen.getByRole("button", { name: t("checkAppUpdate") }));
  expect(await screen.findByText(t("appCurrent"))).toBeVisible();
});

it("keeps Debian installations on the system package channel", async () => {
  vi.mocked(api.checkUpdate).mockRejectedValueOnce("apt");
  render(<AppUpdate busy={false} />);
  expect(await screen.findByText(t("appUpdateApt"))).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
});
