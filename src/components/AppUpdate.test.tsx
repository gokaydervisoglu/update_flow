import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { t } from "../i18n";
import { api } from "../lib/api";
import { AppUpdate } from "./AppUpdate";

vi.mock("../lib/api", () => ({ api: { checkUpdate: vi.fn(), installUpdate: vi.fn() } }));

it("yeni sürümde belirgin rozet gösterir, meşgulken kilitler ve tıklanınca günceller", async () => {
  vi.mocked(api.checkUpdate).mockResolvedValue("0.15.0");
  vi.mocked(api.installUpdate).mockRejectedValueOnce("changed");
  const view = render(<AppUpdate busy />);
  const install = await screen.findByRole("button", { name: t("installAppUpdate") });
  expect(install).toBeDisabled();
  expect(install).toHaveTextContent("v0.15.0");
  expect(api.installUpdate).not.toHaveBeenCalled();

  view.rerender(<AppUpdate busy={false} />);
  fireEvent.click(install);
  expect(api.installUpdate).toHaveBeenCalledWith("0.15.0");

  // Hata sonrası yeniden denetleme simgesi görünür ve hata ipucunu taşır.
  const retry = await screen.findByRole("button", { name: t("checkAppUpdate") });
  expect(retry).toHaveAttribute("title", t("updateChanged"));

  vi.mocked(api.checkUpdate).mockResolvedValueOnce(null);
  fireEvent.click(retry);
  const currentBtn = await screen.findByRole("button", { name: t("checkAppUpdate") });
  expect(currentBtn).toHaveAttribute("title", t("appCurrent"));
});

it("apt veya desteklenmeyen kanalda alt yazı göstermeden gizlenir", async () => {
  vi.mocked(api.checkUpdate).mockRejectedValueOnce("apt");
  const { container } = render(<AppUpdate busy={false} />);
  await vi.waitFor(() => {
    expect(container.firstChild).toBeNull();
  });
});
