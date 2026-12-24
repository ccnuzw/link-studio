import type { DramaJobRecord } from "@link-studio/core";
import { getLocale, t } from "../i18n";

export function dramaJobFeedback(job: DramaJobRecord) {
  const locale = getLocale();
  const progress = job.progress || null;
  if (job.status !== "running") return { progress, detail: job.error_message };
  if (job.step === "storyboard") {
    return {
      progress,
      detail: progress
        ? t("dramaInternal.jobFeedback.storyboardOrganizing", locale)
        : t("dramaInternal.jobFeedback.storyboardGenerating", locale),
    };
  }
  const written = job.prompted_nodes?.length ?? 0;
  const assets = job.new_nodes?.length ?? 0;
  const episodes = job.done_episodes?.length ?? 0;
  const deferred = job.deferred_nodes?.length;
  if (job.step === "breakdown") {
    const detail = episodes
      ? t("dramaInternal.jobFeedback.breakdownProgress", locale)
          .replace("{episodes}", String(episodes))
          .replace("{totalEpisodes}", String(job.episodes.length))
          .replace("{written}", String(written))
          .replace("{assets}", String(assets))
      : progress
        ? t("dramaInternal.jobFeedback.breakdownOrganizing", locale)
        : t("dramaInternal.jobFeedback.breakdownExtracting", locale);
    return {
      progress,
      detail: deferred
        ? `${detail} · ${t("dramaInternal.jobFeedback.deferredPrompts", locale).replace(
            "{count}",
            String(deferred),
          )}`
        : detail,
    };
  }
  if (job.step === "asset_prompts" && assets)
    return {
      progress: Math.round((100 * written) / assets),
      detail: t("dramaInternal.jobFeedback.promptProgress", locale)
        .replace("{written}", String(written))
        .replace("{assets}", String(assets)),
    };
  if (episodes && job.episodes.length)
    return {
      progress: Math.max(progress ?? 0, Math.round((100 * episodes) / job.episodes.length)),
      detail: t("dramaInternal.jobFeedback.episodeProgress", locale)
        .replace("{episodes}", String(episodes))
        .replace("{total}", String(job.episodes.length)),
    };
  return { progress, detail: undefined };
}
