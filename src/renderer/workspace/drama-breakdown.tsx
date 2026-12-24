import {
  type AppLocale,
  type DramaDocument,
  dramaBusyReason,
  requirePresent,
} from "@link-studio/core";
import { motion } from "motion/react";
import { useState } from "react";
import { getLocale, t, useLocale } from "../i18n";
import { EpisodeProgress } from "./drama-episode-rail";
import { dramaJobFeedback } from "./drama-job-feedback";
import { DramaNotice } from "./drama-studio-status";

type Job = NonNullable<DramaDocument["jobs"]>[number];
const active = (job: Job) => job.status === "queued" || job.status === "running";
function rangeLabel(numbers: number[], locale: AppLocale) {
  const sorted = [...numbers].sort((left, right) => left - right);
  if (sorted.length === 1)
    return t("dramaInternal.breakdown.singleEpisode", locale).replace(
      "{episode}",
      String(sorted[0]),
    );
  if (
    sorted.every(
      (number, index) =>
        !index || number === requirePresent(sorted[index - 1], "sorted[index - 1]") + 1,
    )
  )
    return t("dramaInternal.breakdown.episodeRange", locale)
      .replace("{from}", String(sorted[0]))
      .replace("{to}", String(sorted.at(-1)));
  return t("dramaInternal.breakdown.episodeList", locale)
    .replace("{episodes}", sorted.slice(0, 4).join(t("dramaInternal.common.listSeparator", locale)))
    .replace(
      "{more}",
      sorted.length > 4
        ? t("dramaInternal.breakdown.moreEpisodes", locale).replace(
            "{count}",
            String(sorted.length),
          )
        : "",
    );
}
export function breakdownBlocked(doc: DramaDocument, locale: AppLocale = getLocale()) {
  const busy = dramaBusyReason(doc);
  if (busy) return busy;
  return doc.episodes.some(
    (ep) =>
      !ep.locked && (ep.script_status ?? (ep.script_md.trim() ? "ready" : "empty")) === "ready",
  )
    ? null
    : t("dramaInternal.breakdown.noneAvailable", locale);
}
function BreakdownRow({ job, cancel }: { job: Job; cancel: (id: string) => Promise<void> }) {
  const locale = useLocale();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const queued = job.status === "queued",
    { progress, detail } = dramaJobFeedback(job);
  return (
    <>
      <div role="status" className="drama-breakdown-row">
        <EpisodeProgress size={16} queued={queued} progress={progress ?? 0} />
        <span>
          {t("dramaInternal.breakdown.rowLabel", locale).replace(
            "{range}",
            rangeLabel(job.episodes, locale),
          )}
        </span>
        {!queued && (
          <div className="drama-breakdown-track">
            <motion.i
              initial={false}
              animate={{ scaleX: Math.max(0.03, (progress ?? 0) / 100) }}
              transition={{ type: "spring", stiffness: 500, damping: 38, mass: 0.8 }}
            />
          </div>
        )}
        <small>
          {queued
            ? t("dramaInternal.breakdown.queued", locale)
            : progress === null
              ? t("dramaInternal.breakdown.running", locale)
              : `${progress}%`}
        </small>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await cancel(job.id);
            } catch (failure) {
              setError(
                failure instanceof Error
                  ? failure.message
                  : t("dramaInternal.breakdown.cancelFailed", locale),
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {t("dramaInternal.common.cancel", locale)}
        </button>
      </div>
      {!queued && detail && <small>{detail}</small>}
      {error && <DramaNotice tone="error">{error}</DramaNotice>}
    </>
  );
}
export function BreakdownProgress({
  doc,
  cancel,
}: {
  doc: DramaDocument;
  cancel: (id: string) => Promise<void>;
}) {
  const jobs = doc.jobs?.filter((job) => job.step === "breakdown" && active(job));
  return jobs?.length ? (
    <div className="drama-breakdown-progress">
      {jobs.map((job) => (
        <BreakdownRow key={job.id} job={job} cancel={cancel} />
      ))}
    </div>
  ) : null;
}
