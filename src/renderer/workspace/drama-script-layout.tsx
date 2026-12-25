import { type DramaDocument, type DramaJobRecord, episodeScriptPhase } from "@link-studio/core";
import { Clock3, LoaderCircle, Lock } from "lucide-react";
import { createContext, type ReactNode, useState } from "react";
import { t, useLocale } from "../i18n";
import { DramaFieldEditor, type FieldAccess } from "./drama-field-editor";

export const DramaScriptSceneRailContext = createContext<HTMLDivElement | null>(null);

export function DramaScriptLayout({
  episode,
  order,
  access,
  scriptJob,
  children,
  sourceKind,
}: {
  episode: DramaDocument["episodes"][number];
  order: number;
  access: FieldAccess;
  scriptJob?: DramaJobRecord;
  children: ReactNode;
  sourceKind?: string;
}) {
  const locale = useLocale();
  const [sceneRailTarget, setSceneRailTarget] = useState<HTMLDivElement | null>(null);
  const phase = scriptJob && episodeScriptPhase(scriptJob, episode.episode_no);
  return (
    <div className="dp-script">
      <div>
        <header className="dp-paper-head">
          <h2>
            {t("dramaInternal.scriptLayout.episodeTitle", locale)
              .replace("{no}", String(episode.episode_no))
              .replace("{title}", episode.title)}
          </h2>
          {(episode.locked || (!phase && !episode.script_md)) && (
            <small data-locked={episode.locked}>
              {episode.locked && <Lock size={12} />}{" "}
              {episode.locked
                ? t("dramaInternal.scriptLayout.locked", locale)
                : t("dramaInternal.scriptLayout.pendingScript", locale)}
            </small>
          )}
        </header>
        {episode.locked && (
          <div className="dp-lock-banner">
            <Lock size={16} />
            {t("dramaInternal.scriptLayout.lockedHint", locale)}
          </div>
        )}
        {phase && scriptJob ? (
          <section className="dp-script-wait" role="status">
            {phase === "writing" ? (
              <LoaderCircle className="drama-reading-spinner" size={24} aria-hidden />
            ) : (
              <Clock3 size={24} aria-hidden />
            )}
            <strong>
              {phase === "writing"
                ? t("dramaInternal.scriptLayout.generating", locale)
                : t("dramaInternal.scriptLayout.queued", locale)}
            </strong>
            <small>
              {t("dramaInternal.scriptLayout.batchProgress", locale)
                .replace("{done}", String(scriptJob.done_episodes?.length ?? 0))
                .replace("{total}", String(scriptJob.episodes.length))}
            </small>
            <progress
              aria-label={t("dramaInternal.scriptLayout.batchProgressLabel", locale)}
              value={scriptJob.done_episodes?.length ?? 0}
              max={scriptJob.episodes.length}
            />
            <div className="dp-script-lines" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
          </section>
        ) : (
          <DramaScriptSceneRailContext.Provider value={sceneRailTarget}>
            {children}
          </DramaScriptSceneRailContext.Provider>
        )}
      </div>
      <aside aria-label={t("dramaInternal.scriptLayout.episodeInfo", locale)}>
        {!phase && episode.script_md && (
          <div ref={setSceneRailTarget} className="dp-script-scene-slot" />
        )}
        <h3>{t("dramaInternal.scriptLayout.synopsis", locale)}</h3>
        <p>{episode.synopsis || t("dramaInternal.scriptLayout.noSynopsis", locale)}</p>
        {(
          [
            ["hook", "dramaInternal.scriptLayout.hook"],
            ["cliffhanger", "dramaInternal.scriptLayout.cliffhanger"],
          ] as const
        ).map(([field, labelKey]) => {
          const label = t(labelKey, locale);
          return (
            <div key={field}>
              <header className="dp-paper-head">
                <h3>{label}</h3>
                {!episode.locked && !phase && (
                  <DramaFieldEditor
                    {...access}
                    label={label}
                    target={{
                      field,
                      episode_no: episode.episode_no,
                      episodeOrder: order,
                      previous: episode[field] ?? "",
                      value: episode[field] ?? "",
                    }}
                  />
                )}
              </header>
              <p>{episode[field] || t("dramaInternal.scriptLayout.notFilled", locale)}</p>
            </div>
          );
        })}
        {episode.unit_from && (
          <>
            <h3>{t("dramaInternal.scriptLayout.source", locale)}</h3>
            <p>
              {t("dramaInternal.scriptLayout.sourceRange", locale)
                .replace("{from}", String(episode.unit_from))
                .replace(
                  "{to}",
                  episode.unit_to && episode.unit_to !== episode.unit_from
                    ? `–${episode.unit_to}`
                    : "",
                )
                .replace(
                  "{unit}",
                  t(
                    sourceKind === "chapter"
                      ? "dramaInternal.scriptLayout.unitChapter"
                      : sourceKind === "scene"
                        ? "dramaInternal.scriptLayout.unitScene"
                        : sourceKind === "episode"
                          ? "dramaInternal.scriptLayout.unitEpisode"
                          : "dramaInternal.scriptLayout.unitSegment",
                    locale,
                  ),
                )}
            </p>
          </>
        )}
      </aside>
    </div>
  );
}
