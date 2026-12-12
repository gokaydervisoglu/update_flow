import { useState } from "react";
import { api } from "../lib/api";
import { useStore } from "../store";
import { t } from "../i18n";
import type { DeveloperItem } from "../types";
import { Button } from "./ui";

export function NodeRemoval({ row, busy }: { row: DeveloperItem; busy: boolean }) {
  const { runDeveloper } = useStore();
  const [review, setReview] = useState<DeveloperItem>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [typed, setTyped] = useState("");
  async function inspect() {
    setLoading(true);
    setError("");
    setTyped("");
    try {
      setReview(await api.reviewRemoval(row.id));
    } catch (e) {
      setError(typeof e === "string" ? e : t("removeUnknown"));
    } finally {
      setLoading(false);
    }
  }
  if (!review)
    return (
      <div className="space-y-2">
        <Button
          variant="ghost"
          className="text-rose-300"
          busy={loading}
          disabled={busy}
          onClick={inspect}
        >
          {t("removeOld")}
        </Button>
        {error && (
          <p role="alert" className="text-amber-300">
            {error}
          </p>
        )}
      </div>
    );
  return (
    <div className="space-y-3 rounded-xl border border-rose-400/30 bg-rose-500/5 p-4">
      <h3 className="font-semibold text-rose-200">{t("removeTitle", row.current)}</h3>
      <p>{t("removeImpact", row.current, row.target)}</p>
      <p className="text-slate-400">{t("removeScope")}</p>
      {review.note && <p className="whitespace-pre-line text-amber-300">{review.note}</p>}
      {review.command ? (
        <label className="block">
          {t("typeVersion", row.current)}
          <input
            className="ml-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
            autoComplete="off"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
      ) : (
        <p role="alert" className="font-medium text-rose-300">
          {t("removeBlocked")}
        </p>
      )}
      <div className="flex gap-2">
        <Button variant="ghost" onClick={() => setReview(undefined)}>
          {t("cancel")}
        </Button>
        {review.command && (
          <Button
            variant="danger"
            disabled={busy || typed !== row.current}
            onClick={() => {
              setReview(undefined);
              void runDeveloper([review], typed);
            }}
          >
            {t("removeConfirm", row.current)}
          </Button>
        )}
      </div>
    </div>
  );
}
