import type { DramaDocument } from "@link-studio/core";
import { requirePresent } from "@link-studio/core";
import { Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t, useLocale } from "../i18n";
import { BackdropDialog } from "./backdrop-dialog";
import { DramaNotice } from "./drama-studio-status";

export function DramaContinueDialog({
  doc,
  projectHandle,
  close,
  saved,
}: {
  doc: DramaDocument;
  projectHandle: string;
  close: () => void;
  saved: (doc: DramaDocument) => void;
}) {
  const locale = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const { end: previousEnd } = requirePresent(doc.planning, "doc.planning");
  const { total, chars, kind } = requirePresent(doc.source, "doc.source");
  const word =
    (
      {
        chapter: t("dramaInternal.continueDialog.unitChapter", locale),
        episode: t("dramaInternal.continueDialog.unitEpisode", locale),
        scene: t("dramaInternal.continueDialog.unitScene", locale),
      } as Record<string, string>
    )[kind] ?? t("dramaInternal.continueDialog.unitSection", locale);
  const from = previousEnd + 1;
  const [all, setAll] = useState(true);
  const [draft, setDraft] = useState(String(Math.min(total, previousEnd + 120)));
  const end = all ? total : Math.min(total, Math.max(from, Math.floor(Number(draft)) || from));
  const rangeEnd = all ? 0 : end;
  const [quote, setQuote] = useState<{
    rangeEnd: number;
    value?: { minutes: number; credits: number; episodeMin: number; episodeMax: number };
    error?: string;
  }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const result = await window.desktop.projects.estimateDramaContinuation({
          projectHandle,
          rangeEnd,
        });
        if (active)
          setQuote(
            result.ok
              ? { rangeEnd, value: result.value }
              : { rangeEnd, error: result.error.message ?? result.error.code },
          );
      } catch {
        if (active)
          setQuote({ rangeEnd, error: t("dramaInternal.continueDialog.estimateFailed", locale) });
      }
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [projectHandle, rangeEnd, locale]);
  const current = quote?.rangeEnd === rangeEnd ? quote : undefined;
  const estimate = current?.value;
  const size = Math.round((chars / total) * (end - previousEnd));
  const digits = (value: number) => value.toLocaleString(locale);
  const episodeLabel =
    estimate &&
    (estimate.episodeMax === estimate.episodeMin
      ? digits(estimate.episodeMin)
      : `${digits(estimate.episodeMin)}–${digits(estimate.episodeMax)}`);
  const durationLabel =
    estimate &&
    (estimate.minutes < 60
      ? t("dramaInternal.continueDialog.minutes", locale).replace(
          "{count}",
          String(Math.max(1, Math.round(estimate.minutes))),
        )
      : t("dramaInternal.continueDialog.hours", locale).replace(
          "{count}",
          (estimate.minutes / 60).toFixed(1).replace(/\.0$/, ""),
        ));
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await window.desktop.projects.drama({
        projectHandle,
        extendPlanning: { rangeEnd, previousEnd },
      });
      if (!result.ok || !result.value)
        throw Error(
          result.ok
            ? t("dramaInternal.continueDialog.notCreated", locale)
            : (result.error.message ?? result.error.code),
        );
      saved(result.value);
      close();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : t("dramaInternal.continueDialog.startFailed", locale),
      );
      setBusy(false);
    }
  }
  return (
    <BackdropDialog
      ref={dialog}
      className="drama-scripts-dialog drama-continue-dialog"
      aria-label={t("dramaInternal.continueDialog.title", locale)}
      onClose={close}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      dismiss={busy ? undefined : close}
    >
      <h2>{t("dramaInternal.continueDialog.title", locale)}</h2>
      <div role="tablist" aria-label={t("dramaInternal.continueDialog.rangeLabel", locale)}>
        <button type="button" role="tab" aria-selected={all} onClick={() => setAll(true)}>
          {t("dramaInternal.continueDialog.allRemaining", locale)}
        </button>
        <button type="button" role="tab" aria-selected={!all} onClick={() => setAll(false)}>
          {t("dramaInternal.continueDialog.planToN", locale).replace("{unit}", word)}
        </button>
      </div>
      {!all && (
        <div className="continue-end">
          {t("dramaInternal.continueDialog.planToPrefix", locale)}{" "}
          <input
            type="number"
            aria-label={t("dramaInternal.continueDialog.planToAria", locale).replace(
              "{unit}",
              word,
            )}
            min={from}
            max={total}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />{" "}
          {word}
        </div>
      )}
      <div className="script-estimate continue-estimate">
        <span>
          {t("dramaInternal.continueDialog.rangeSummary", locale)
            .replace("{from}", digits(from))
            .replace("{to}", digits(end))
            .replace("{unit}", word)}{" "}
          {size >= 10000
            ? t("dramaInternal.continueDialog.tenThousandChars", locale).replace(
                "{count}",
                (size / 10000).toFixed(1).replace(/\.0$/, ""),
              )
            : t("dramaInternal.continueDialog.chars", locale).replace("{count}", digits(size))}
          {estimate && (
            <>
              {" "}
              {t("dramaInternal.continueDialog.estimateSummary", locale)
                .replace("{episodes}", episodeLabel ?? "")
                .replace("{duration}", durationLabel ?? "")}
            </>
          )}
        </span>
        <small>
          {estimate ? (
            <>
              {t("dramaInternal.continueDialog.creditsPrefix", locale)}{" "}
              <b>{digits(estimate.credits)}</b>{" "}
              {t("dramaInternal.continueDialog.creditsUnit", locale)}
            </>
          ) : (
            <span data-error={!!current?.error}>
              {current?.error || t("dramaInternal.continueDialog.estimating", locale)}
            </span>
          )}
        </small>
      </div>
      {error && <DramaNotice tone="error">{error}</DramaNotice>}
      <footer>
        <button type="button" onClick={close} disabled={busy}>
          {t("dramaInternal.common.cancel", locale)}
        </button>
        <button type="button" disabled={busy} onClick={() => void submit()}>
          {busy && <Loader2 size={16} />}
          {t("dramaInternal.continueDialog.startPlanning", locale)}
        </button>
      </footer>
      <button
        type="button"
        className="script-close"
        aria-label={t("dramaInternal.common.close", locale)}
        onClick={close}
        disabled={busy}
      >
        <X size={16} />
      </button>
    </BackdropDialog>
  );
}
