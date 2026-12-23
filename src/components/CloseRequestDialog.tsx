import { t } from "../i18n";
import { useStore } from "../store";
import { useEscape } from "../lib/useEscape";
import { Button } from "./ui";

/**
 * Güncelleme sürerken pencere kapatılmak istenince arka uç pencereyi açık
 * tutar ve `close-requested` yollar; bu diyalog onay sorar (D2). Varsayılan
 * seçenek beklemektir: odak "Bekleyeceğim" düğmesindedir, Esc de onu seçer.
 */
export function CloseRequestDialog() {
  const { platform, closeRequested, dismissCloseRequest, confirmCloseRequest } = useStore();
  // Kancalar erken dönüşten önce çağrılır.
  useEscape(closeRequested, dismissCloseRequest);

  if (!closeRequested) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="close-request-title"
        aria-describedby="close-request-body"
        className="w-full max-w-md rounded-card border border-edge-strong bg-surface-2 p-5 shadow-[0_20px_48px_var(--uf-shadow)]"
      >
        <h2 id="close-request-title" className="text-base font-semibold text-ink">
          {t("updateInProgress")}
        </h2>
        <p id="close-request-body" className="mt-2 text-[13px] leading-5 text-ink-secondary">
          {platform === "linux"
            ? t("aptAndSnapJobsHandedTo")
            : t("exitingNowCouldInterruptTheUpdate")}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => void confirmCloseRequest()}>
            {t("exitAnyway")}
          </Button>
          <Button autoFocus onClick={dismissCloseRequest}>
            {t("wait")}
          </Button>
        </div>
      </div>
    </div>
  );
}
