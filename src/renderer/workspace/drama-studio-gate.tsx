import type { DramaDocument } from "@link-studio/core";
import { Clapperboard, Lock, ScrollText, Users } from "lucide-react";
import { t, useLocale } from "../i18n";
import "./drama-studio-gate.css";

export function studioPrerequisite(
  doc: DramaDocument,
  episode?: DramaDocument["episodes"][number],
) {
  if (!episode) return "empty";
  if (
    episode.storyboard_status === "ready" ||
    episode.storyboard_status === "generating" ||
    episode.locked
  )
    return null;
  if (
    doc.jobs?.some(
      (job) =>
        job.step === "breakdown" &&
        ["queued", "running"].includes(job.status) &&
        job.episodes.includes(episode.episode_no),
    )
  )
    return "breaking";
  if (
    (!episode.storyboard_status || episode.storyboard_status === "empty") &&
    doc.segments?.some((segment) => segment.episode_no === episode.episode_no)
  )
    return null;
  return (episode.script_status ?? (episode.script_md.trim() ? "ready" : "empty")) === "ready"
    ? "ready"
    : "missing";
}

export function DramaStudioGate({
  kind,
  no,
  go,
  openBreakdown,
}: {
  kind: NonNullable<ReturnType<typeof studioPrerequisite>>;
  no: number;
  go: (stage: "assets" | "script", no: number) => void;
  openBreakdown: () => void;
}) {
  const locale = useLocale();
  const empty = kind === "empty",
    breaking = kind === "breaking",
    ready = kind === "ready",
    Icon = empty ? Clapperboard : Lock,
    Action = breaking ? Users : ScrollText;
  const title = empty
    ? t("dramaInternal.studioGate.noEpisodes", locale)
    : breaking
      ? t("dramaInternal.studioGate.breakingTitle", locale).replace("{no}", String(no))
      : t("dramaInternal.studioGate.breakdownTitle", locale).replace("{no}", String(no));
  const text = empty
    ? t("dramaInternal.studioGate.noEpisodesHint", locale)
    : breaking
      ? t("dramaInternal.studioGate.breakingHint", locale)
      : t(
          ready
            ? "dramaInternal.studioGate.readyHint"
            : "dramaInternal.studioGate.missingScriptHint",
          locale,
        );
  return (
    <section className="drama-studio-gate" aria-label={t("dramaInternal.studioGate.label", locale)}>
      <span>
        <Icon />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
      {!empty && (
        <button
          type="button"
          data-outline={breaking || undefined}
          onClick={ready ? openBreakdown : () => go(breaking ? "assets" : "script", no)}
        >
          <Action />
          {breaking
            ? t("dramaInternal.studioGate.goAssets", locale)
            : ready
              ? t("dramaInternal.studioGate.goBreakdown", locale)
              : t("dramaInternal.studioGate.goScript", locale)}
        </button>
      )}
    </section>
  );
}
