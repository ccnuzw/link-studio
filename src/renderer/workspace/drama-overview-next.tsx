import type { DramaDocument } from "@link-studio/core";
import { requirePresent } from "@link-studio/core";
import { ArrowRight, Clapperboard, ScanSearch, ScrollText } from "lucide-react";
import { t, useLocale } from "../i18n";
import { scriptNextStep } from "./drama-script-next";
import type { Stage } from "./drama-workspace-nav";
import "./drama-overview-next.css";

const kindIcons = {
  scripts: ScrollText,
  breakdown: ScanSearch,
  shoot: Clapperboard,
};

function NextItem({
  kind,
  title,
  hint,
  blocked,
  activate,
}: {
  kind: keyof typeof kindIcons;
  title: string;
  hint: string;
  blocked?: string;
  activate: () => void;
}) {
  const locale = useLocale();
  const Icon = kindIcons[kind];
  const label = t(
    kind === "scripts"
      ? "drama.goScripts"
      : kind === "breakdown"
        ? "drama.goBreakdown"
        : "drama.goShoot",
    locale,
  );
  return (
    <div className="drama-next-item" data-kind={kind}>
      <span>
        <Icon size={16} />
      </span>
      <p>
        {title}
        <small>{hint}</small>
      </p>
      <button type="button" disabled={!!blocked} title={blocked || undefined} onClick={activate}>
        {label}
      </button>
    </div>
  );
}

export function DramaOverviewNext({
  doc,
  go,
  openBreakdown,
}: {
  doc: DramaDocument;
  go: (stage: Stage, no: number) => void;
  openBreakdown: () => void;
}) {
  const locale = useLocale();
  const step = scriptNextStep(doc),
    toShoot: number[] = [];
  const pending = new Set(
    doc.segments?.filter((segment) => !segment.chosen_task_id).map((segment) => segment.episode_no),
  );
  const segmented = new Set(doc.segments?.map((segment) => segment.episode_no));
  for (const ep of doc.episodes) {
    const no = ep.episode_no;
    if (ep.locked && (!segmented.has(no) || pending.has(no))) toShoot.push(no);
  }
  return (
    <section className="drama-overview-next" aria-label={t("drama.next", locale)}>
      <h2>{t("drama.next", locale)}</h2>
      <div>
        {step.kind === "scripts" ? (
          <NextItem
            kind="scripts"
            title={t("drama.scriptsMissing", locale).replace(
              "{count}",
              String(step.episodes.length),
            )}
            hint={t("drama.episodeList", locale).replace(
              "{episodes}",
              step.episodes.join(locale === "en-US" ? ", " : "、"),
            )}
            activate={() => go("script", requirePresent(step.episodes[0], "step.episodes[0]"))}
          />
        ) : (
          step.kind === "breakdown" && (
            <NextItem
              kind="breakdown"
              title={t("drama.scriptsReady", locale).replace(
                "{count}",
                String(step.episodes.length),
              )}
              hint={t("drama.breakdownHint", locale)}
              blocked={step.blocked}
              activate={openBreakdown}
            />
          )
        )}
        {toShoot.length > 0 && (
          <NextItem
            kind="shoot"
            title={t("drama.waitingShoot", locale).replace("{count}", String(toShoot.length))}
            hint={t("drama.episodeList", locale).replace(
              "{episodes}",
              toShoot.join(locale === "en-US" ? ", " : "、"),
            )}
            activate={() => go("studio", requirePresent(toShoot[0], "toShoot[0]"))}
          />
        )}
        {step.kind === "none" && !toShoot.length && (
          <p className="drama-next-empty">
            <ArrowRight size={14} />
            {t("drama.noNext", locale)}
          </p>
        )}
      </div>
    </section>
  );
}
