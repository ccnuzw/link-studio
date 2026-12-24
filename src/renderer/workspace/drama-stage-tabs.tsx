import { motion } from "motion/react";
import { t, useLocale } from "../i18n";
import { type Stage, stages } from "./drama-workspace-nav";

export function DramaStageTabs({
  stage,
  hints,
  go,
}: {
  stage: Stage;
  hints: Partial<Record<Stage, "run" | "todo">>;
  go: (stage: Stage) => void;
}) {
  const locale = useLocale();
  const labels: Record<Stage, string> = {
    overview: t("drama.stageOverview", locale),
    script: t("drama.stageScript", locale),
    assets: t("drama.stageAssets", locale),
    studio: t("drama.stageStudio", locale),
    final: t("drama.stageFinal", locale),
  };
  return (
    <div role="tablist" aria-label={t("drama.stageTabs", locale)} className="drama-stage-tabs">
      {(Object.keys(stages) as Stage[]).map((key, index) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={stage === key}
          aria-label={labels[key]}
          title={`${labels[key]}（${index + 1}）`}
          onClick={() => go(key)}
        >
          {stage === key && (
            <motion.i
              layoutId="drama-stage-active"
              transition={{ type: "spring", stiffness: 500, damping: 38, mass: 0.8 }}
            />
          )}
          <span>{labels[key]}</span>
          {hints[key] && <b aria-hidden="true" data-hint={hints[key]} />}
        </button>
      ))}
    </div>
  );
}
