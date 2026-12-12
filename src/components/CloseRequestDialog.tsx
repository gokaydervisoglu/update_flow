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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="close-request-title"
        aria-describedby="close-request-body"
        className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl"
      >
        <h2 id="close-request-title" className="text-lg font-semibold text-white">
          {t("updateInProgress")}
        </h2>
        <p id="close-request-body" className="mt-2 text-sm text-slate-400">
          {platform === "linux"
            ? t("aptAndSnapJobsHandedTo")
            : t("exitingNowCouldInterruptTheUpdate")}
        </p>
        <div className="mt-6 flex justify-end gap-2">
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
