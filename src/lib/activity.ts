import { language, t } from "../i18n";
export type Activity = {
  source: string;
  stage: string;
  state: "running" | "checking" | "success" | "failed" | "cancelled";
};

const milestones = new Map<string, Parameters<typeof t>[0]>([
  ["▶ APT · Paket veritabanı denetleniyor.", "checkingThePackageDatabase"],
  ["▶ APT · Paket dizini yenileniyor.", "refreshingPackageLists"],
  ["▶ APT · Paketler yükseltiliyor.", "upgradingAptPackages"],
  ["▶ Snap · Paketler yenileniyor.", "refreshingSnapPackages"],
]);

export function milestone(activity: Activity | null, line: string) {
  if (activity?.state !== "running" || !["APT", "Snap", "APT + Snap"].includes(activity.source))
    return activity;
  const stage = milestones.get(line.trim());
  return stage ? { ...activity, stage: t(stage) } : activity;
}

// Yardımcının sabit olaylarını yalnız görünümde çevir. Ham günlük ve
// paket yöneticilerinin çıktıları kopyalama sırasında aynen korunur.
export function displayLine(line: string): string {
  if (language === "tr") return line;
  const stage = milestones.get(line);
  if (stage) return "▶ " + t(stage);
  if (line === "✔ APT komutu tamamlandı.") return t("aptDone");
  if (line === "✔ Snap komutu tamamlandı.") return t("snapDone");
  if (line === "dpkg tutarsızlık bildirdi. Önce dpkg --audit çıktısını inceleyin.")
    return t("dpkgCheck");
  if (line === "Bağımsız güncelleme için systemd gerekli. İşlem başlatılmadı.")
    return t("systemdRequired");
  if (line === "Geçersiz güncelleme işlemi.") return t("invalidOperation");
  const prefix = "Oturum günlüğü: ";
  return line.startsWith(prefix) ? t("sessionLog", line.slice(prefix.length)) : line;
}
