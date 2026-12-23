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
          className="!border-rose-500/35 !px-2.5 !py-1 text-xs !text-rose-300 hover:!bg-rose-500/12"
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
    <div className="space-y-3 rounded-card border border-rose-500/35 bg-rose-500/8 p-4">
      <h3 className="font-semibold text-rose-200">{t("removeTitle", row.current)}</h3>
      <p className="text-ink-secondary">{t("removeImpact", row.current, row.target)}</p>
      <p className="text-ink-muted">{t("removeScope")}</p>
      {review.note && <p className="whitespace-pre-line text-amber-300">{review.note}</p>}
      {review.command ? (
        <label className="block text-ink">
          {t("typeVersion", row.current)}
          <input
            className="ml-2 rounded-control border border-edge-strong bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink focus:border-accent-border focus:outline-none"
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
