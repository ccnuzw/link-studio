import type { DramaDocument } from "@link-studio/core";
import { requirePresent } from "@link-studio/core";
import { Link2Off, Loader2, Lock, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { t, useLocale } from "../i18n";
import { BackdropDialog } from "./backdrop-dialog";
import { DramaEpisodePicker } from "./drama-episode-picker";
import { DramaNotice } from "./drama-studio-status";

export function DramaScriptsDialog({
  projectHandle,
  doc,
  initial,
  close,
  saved,
  mode = "scripts",
}: {
  projectHandle: string;
  doc: DramaDocument;
  initial: number[];
  mode?: "scripts" | "breakdown";
  close: () => void;
  saved: (doc: DramaDocument) => void;
}) {
  const locale = useLocale();
  const breakdown = mode === "breakdown",
    title = breakdown
      ? t("dramaInternal.scriptsDialog.breakdownTitle", locale)
      : t("dramaInternal.scriptsDialog.scriptsTitle", locale);
  const dialog = useRef<HTMLDialogElement>(null);
  const active = (doc.jobs ?? []).filter(
    (job) => job.status === "queued" || job.status === "running",
  );
  const options = doc.episodes
    .filter((ep) => ep.title.trim())
    .map((ep) => ({
      no: ep.episode_no,
      title: ep.title,
      ready: (ep.script_status ?? (ep.script_md.trim() ? "ready" : "empty")) === "ready",
      reason: ep.locked
        ? t("dramaInternal.scriptsDialog.reasonBrokenDown", locale)
        : active.some((job) => job.step === "breakdown" && job.episodes.includes(ep.episode_no))
          ? t("dramaInternal.scriptsDialog.reasonBreakingDown", locale)
          : active.some((job) => job.step === "scripts" && job.episodes.includes(ep.episode_no))
            ? t("dramaInternal.scriptsDialog.reasonGenerating", locale)
            : "",
    }));
  const choices = options.map((item) =>
    breakdown
      ? {
          ...item,
          reason:
            item.reason === t("dramaInternal.scriptsDialog.reasonGenerating", locale) ||
            (!item.ready && !item.reason)
              ? t("dramaInternal.scriptsDialog.reasonNoScript", locale)
              : item.reason,
        }
      : item,
  );
  const available = choices.filter((item) => !item.reason);
  const availableNos = new Set(available.map((item) => item.no));
  const unscripted = available
    .filter((item) => !item.ready)
    .slice(0, 200)
    .map((item) => item.no);
  const [selected, setSelected] = useState(() => {
    const usable = initial.filter((no) => availableNos.has(no));
    return usable.length
      ? usable
      : breakdown
        ? available.slice(0, 1).map((item) => item.no)
        : unscripted;
  });
  const selection = selected
    .filter((no) => availableNos.has(no))
    .sort((left, right) => left - right);
  const chosen = new Set(selection);
  const ready = new Set(
    options
      .filter(
        (item) =>
          item.ready || item.reason === t("dramaInternal.scriptsDialog.reasonBrokenDown", locale),
      )
      .map((item) => item.no),
  );
  const [quote, setQuote] = useState<{ key: string; estimate?: number; error?: string }>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const operation = useRef(""),
    episodeOrder = doc.episode_order ?? 0;
  const pendingQuote = useRef<{ key: string; promise: Promise<number> } | null>(null);
  const tooMany = selection.length > 200;
  const numbersKey = tooMany ? "" : JSON.stringify(selection),
    key = `${projectHandle}:${mode}:${episodeOrder}:${numbersKey}`;
  const loadQuote = useCallback(() => {
    if (pendingQuote.current?.key === key) return pendingQuote.current.promise;
    const request = {
      key,
      promise: window.desktop.projects[
        breakdown ? "estimateDramaBreakdown" : "estimateDramaScripts"
      ]({ projectHandle, episodes: JSON.parse(numbersKey) }).then((result) => {
        if (!result.ok) throw Error(result.error.message ?? result.error.code);
        return result.value;
      }),
    };
    pendingQuote.current = request;
    return request.promise;
  }, [key, numbersKey, projectHandle, breakdown]);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    operation.current = crypto.randomUUID();
    setError("");
    if (!numbersKey || numbersKey === "[]") return;
    let live = true;
    const timer = window.setTimeout(async () => {
      try {
        const price = await loadQuote();
        if (live) setQuote({ key, estimate: price });
      } catch (failure) {
        if (live)
          setQuote({
            key,
            error:
              failure instanceof Error
                ? failure.message
                : t("dramaInternal.scriptsDialog.estimateFailed", locale),
          });
      }
    }, 250);
    return () => {
      live = false;
      pendingQuote.current = null;
      window.clearTimeout(timer);
    };
  }, [key, numbersKey, loadQuote, locale]);
  const estimate = quote?.key === key ? quote : undefined;
  const gaps = selection.filter((no) => no > 1 && !chosen.has(no - 1) && !ready.has(no - 1));
  const overwrite = available.filter((item) => item.ready && chosen.has(item.no)).length;
  const [overwriteBefore, overwriteAfter] = t(
    "dramaInternal.scriptsDialog.overwriteMessage",
    locale,
  ).split("{count}");
  async function submit() {
    if (busy || tooMany || !selection.length || !estimate) return;
    setBusy(true);
    setError("");
    const operationId = operation.current;
    try {
      if (estimate.estimate === undefined) {
        pendingQuote.current = null;
        setQuote({ key, estimate: await loadQuote() });
        setBusy(false);
        return;
      }
      const price = estimate.estimate;
      if (!dialog.current?.open || operation.current !== operationId)
        throw Error(t("dramaInternal.scriptsDialog.episodesChanged", locale));
      setQuote({ key, estimate: price });
      const result = await window.desktop.projects.drama({
        projectHandle,
        [breakdown ? "breakdown" : "writeScripts"]: {
          episodes: selection,
          episodeOrder,
          estimate: price,
          operationId,
        },
      });
      if (!result.ok) {
        if (breakdown && result.error.code === "AGENT_APPROVAL_STALE") {
          pendingQuote.current = null;
          try {
            setQuote({ key, estimate: await loadQuote() });
          } catch {
            setQuote({ key, error: t("dramaInternal.scriptsDialog.estimateFailed", locale) });
          }
        }
        throw Error(result.error.message ?? result.error.code);
      }
      if (!result.value) throw Error(t("dramaInternal.scriptsDialog.dramaMissing", locale));
      saved(result.value);
      close();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : t("dramaInternal.scriptsDialog.submitFailed", locale),
      );
      setBusy(false);
    }
  }
  return (
    <BackdropDialog
      className="drama-scripts-dialog"
      aria-label={title}
      data-breakdown={breakdown || undefined}
      ref={dialog}
      onClose={close}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      dismiss={busy ? undefined : close}
    >
      <h2>{title}</h2>
      <DramaEpisodePicker
        choices={choices}
        selection={selection}
        setSelected={setSelected}
        busy={busy}
        mode={mode}
      />
      {!breakdown && !!gaps.length && (
        <div role="note">
          <Link2Off size={16} />
          {gaps.length === 1
            ? t("dramaInternal.scriptsDialog.singleGap", locale)
                .replace("{previous}", String(requirePresent(gaps[0], "gaps[0]") - 1))
                .replace("{episode}", String(gaps[0]))
            : t("dramaInternal.scriptsDialog.multipleGaps", locale).replace(
                "{episodes}",
                `${gaps.slice(0, 6).join(t("dramaInternal.common.listSeparator", locale))}${
                  gaps.length > 6 ? t("dramaInternal.scriptsDialog.moreSuffix", locale) : ""
                }`,
              )}
        </div>
      )}
      <div className="script-estimate" data-overwrite={breakdown || !!overwrite}>
        {breakdown && <Lock size={16} />}
        <span>
          {breakdown ? (
            <>
              {t("dramaInternal.scriptsDialog.breakdownWarningPrefix", locale)}{" "}
              <b>{selection.length}</b>{" "}
              {t("dramaInternal.scriptsDialog.breakdownWarningMiddle", locale)}
              <b>{t("dramaInternal.scriptsDialog.lockedWord", locale)}</b>
              {t("dramaInternal.scriptsDialog.breakdownWarningSuffix", locale)}
            </>
          ) : overwrite ? (
            <>
              {overwriteBefore}
              <b>{overwrite}</b>
              {overwriteAfter}
            </>
          ) : (
            <>
              {t("dramaInternal.scriptsDialog.generatePrefix", locale)} <b>{selection.length}</b>{" "}
              {t("dramaInternal.scriptsDialog.episodeUnit", locale)}
            </>
          )}
        </span>
        <small>
          {estimate?.error ? (
            <span data-error="true">{estimate.error}</span>
          ) : estimate?.estimate !== undefined ? (
            <>
              {t("dramaInternal.scriptsDialog.creditsPrefix", locale)} <b>{estimate.estimate}</b>{" "}
              {t("dramaInternal.scriptsDialog.creditsUnit", locale)}
            </>
          ) : selection.length && !tooMany ? (
            <span>{t("dramaInternal.scriptsDialog.estimating", locale)}</span>
          ) : null}
        </small>
      </div>
      {breakdown && estimate?.estimate !== undefined && (
        <div role="note">{t("dramaInternal.scriptsDialog.breakdownEstimateNote", locale)}</div>
      )}
      {error && <DramaNotice tone="error">{error}</DramaNotice>}
      <footer>
        <button type="button" disabled={busy} onClick={close}>
          {t("dramaInternal.common.cancel", locale)}
        </button>
        <button
          type="button"
          disabled={busy || tooMany || !selection.length || !estimate}
          onClick={() => void submit()}
        >
          {breakdown && busy && <Loader2 size={16} />}
          {tooMany
            ? t("dramaInternal.scriptsDialog.maxEpisodes", locale)
            : selection.length
              ? estimate?.error
                ? t("dramaInternal.scriptsDialog.reestimate", locale)
                : breakdown
                  ? t("dramaInternal.scriptsDialog.startBreakdown", locale)
                  : t("dramaInternal.scriptsDialog.generateScripts", locale).replace(
                      "{count}",
                      String(selection.length),
                    )
              : t("dramaInternal.scriptsDialog.selectAtLeastOne", locale)}
        </button>
      </footer>
      <button
        type="button"
        className="script-close"
        aria-label={t("dramaInternal.common.close", locale)}
        disabled={busy}
        onClick={close}
      >
        <X size={16} />
      </button>
    </BackdropDialog>
  );
}
