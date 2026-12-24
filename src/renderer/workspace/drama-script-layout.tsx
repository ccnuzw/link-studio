import { type DramaDocument, type DramaJobRecord, episodeScriptPhase } from "@link-studio/core";
import { Clock3, LoaderCircle, Lock } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { t, useLocale } from "../i18n";
import { DramaFieldEditor, type FieldAccess } from "./drama-field-editor";
import { extractScenes, normalizeSceneTitle } from "./drama-scenes";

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
  const paper = useRef<HTMLDivElement>(null);
  const scenes = extractScenes(episode.script_md);
  const phase = scriptJob && episodeScriptPhase(scriptJob, episode.episode_no);
  return (
    <div className="dp-script">
      <div ref={paper}>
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
          children
        )}
      </div>
      <aside aria-label={t("dramaInternal.scriptLayout.episodeInfo", locale)}>
        {!phase && episode.script_md && (
          <>
            <h3>{t("dramaInternal.scriptLayout.scenes", locale)}</h3>
            {scenes.length ? (
              <ol>
                {scenes.map((title, index) => {
                  const occurrence = scenes
                    .slice(0, index)
                    .filter((scene) => scene === title).length;
                  return (
                    <li key={`${title}:${occurrence}`}>
                      <button
                        type="button"
                        className="dp-link"
                        onClick={() => {
                          const matches = Array.from(
                            paper.current?.querySelectorAll(".drama-paper-prose :is(h2,h3,h4,p)") ??
                              [],
                          ).filter((node) => normalizeSceneTitle(node.textContent ?? "") === title);
                          matches[occurrence]?.scrollIntoView({
                            block: "start",
                            behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
                              ? "auto"
                              : "smooth",
                          });
                        }}
                      >
                        {title}
                      </button>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p>{t("dramaInternal.scriptLayout.noScenes", locale)}</p>
            )}
          </>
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
