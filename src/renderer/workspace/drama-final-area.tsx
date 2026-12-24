import type { DramaDocument } from "@link-studio/core";
import { requirePresent } from "@link-studio/core";
import { Clapperboard, Download, Film } from "lucide-react";
import { useRef, useState } from "react";
import { t, useLocale } from "../i18n";
import type { DramaAssetEditor } from "./drama-asset-browser";
import { playableClips } from "./drama-playback";
import { DramaEmptyState, DramaNotice } from "./drama-studio-status";
import { TakeVideo } from "./drama-take-carousel";
import { LocalVideoPoster } from "./local-video-poster";

export function DramaFinalArea({
  doc,
  episode,
  editor,
  projectHandle,
  saved,
  studio,
  select,
}: {
  doc: DramaDocument;
  episode: DramaDocument["episodes"][number];
  editor: DramaAssetEditor;
  projectHandle: string;
  saved: (doc: DramaDocument) => void;
  studio: (segmentId?: string) => void;
  select: (no: number) => void;
}) {
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const submitting = useRef(false);
  const no = episode.episode_no;
  const segments = (doc.segments ?? [])
    .filter((item) => item.episode_no === no)
    .sort((a, b) => a.seq - b.seq);
  const clips = playableClips(segments, editor.jobs, editor.assets);
  const byId = new Map(clips.map((clip) => [clip.id, clip]));
  const skipped = segments.filter((item) => !item.chosen_task_id).length;
  const invalid = segments.length - skipped - clips.length;
  const seconds = Math.round(clips.reduce((total, clip) => total + clip.duration, 0));
  const latest = doc.jobs
    ?.filter((job) => job.step === "compose" && job.episodes.includes(no))
    .at(-1);
  const running = latest?.status === "queued" || latest?.status === "running";
  const final = episode.final_asset_id;
  const stale = (episode.final_segment_version ?? 0) !== (episode.segment_version ?? 0);
  const others = doc.episodes.filter((item) => item.episode_no !== no && item.final_asset_id);
  const reason = invalid
    ? t("dramaInternal.final.invalidChosen", locale)
    : !clips.length
      ? t("dramaInternal.final.needChosen", locale)
      : "";
  async function perform(exporting: boolean) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setMessage("");
    try {
      if (exporting && final) {
        const result = await window.desktop.projects.saveAssetCopy({
          projectHandle,
          assetId: final,
        });
        if (!result.ok) throw Error(result.error.message || result.error.code);
        if (result.value.saved) setMessage(t("dramaInternal.final.exported", locale));
      } else {
        const result = await window.desktop.projects.drama({
          projectHandle,
          compose: {
            episodeNo: no,
            episodeOrder: doc.episode_order ?? 0,
            operationId: crypto.randomUUID(),
          },
        });
        if (!result.ok || !result.value)
          throw Error(
            result.ok
              ? t("dramaInternal.final.dramaMissing", locale)
              : result.error.message || result.error.code,
          );
        saved(result.value);
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : t("dramaInternal.final.operationFailed", locale),
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="dp-final">
      <section
        className="dp-final-preview"
        aria-label={t("dramaInternal.final.previewLabel", locale)}
      >
        <small>
          {t("dramaInternal.final.episodeTitle", locale)
            .replace("{no}", String(no))
            .replace("{title}", episode.title)}
        </small>
        {final ? (
          <>
            <header className="dp-paper-head">
              <h3>
                {stale
                  ? t("dramaInternal.final.stale", locale)
                  : t("dramaInternal.final.composed", locale)}
              </h3>
              <button
                type="button"
                className="dp-action"
                disabled={busy}
                onClick={() => void perform(true)}
              >
                <Download size={15} />
                {t("dramaInternal.final.exportMp4", locale)}
              </button>
            </header>
            <div
              className="dp-screen"
              style={{ aspectRatio: (doc.ratio || "9:16").replace(":", " / ") }}
            >
              <TakeVideo key={final} asset={{ projectHandle, assetId: final }} />
            </div>
          </>
        ) : (
          <div className="dp-empty">
            <Film size={36} />
            <h3>{t("dramaInternal.final.noFinal", locale).replace("{no}", String(no))}</h3>
            <p>
              {clips.length
                ? t("dramaInternal.final.canComposeHint", locale)
                : t("dramaInternal.final.needStudioHint", locale)}
            </p>
            <button type="button" className="dp-action" onClick={() => studio()}>
              {t("dramaInternal.final.goStudio", locale)}
            </button>
          </div>
        )}
        {!!others.length && (
          <div className="dp-other">
            <h4>{t("dramaInternal.final.otherEpisodes", locale)}</h4>
            {others.map((item) => (
              <button
                type="button"
                key={item.episode_no}
                className="dp-action"
                aria-label={t("dramaInternal.final.otherEpisodeLabel", locale).replace(
                  "{no}",
                  String(item.episode_no),
                )}
                onClick={() => select(item.episode_no)}
              >
                <LocalVideoPoster
                  projectHandle={projectHandle}
                  assetId={requirePresent(item.final_asset_id, "item.final_asset_id")}
                />
                {t("dramaInternal.final.episodeOnly", locale).replace(
                  "{no}",
                  String(item.episode_no),
                )}
              </button>
            ))}
          </div>
        )}
      </section>
      <section className="dp-compose" aria-label={t("dramaInternal.final.composeLabel", locale)}>
        <h3>
          <Clapperboard size={18} /> {t("dramaInternal.final.composeTitle", locale)}
        </h3>
        <p>{t("dramaInternal.final.composeHint", locale)}</p>
        <div className="dp-compose-body">
          <div className="dp-stats">
            {[
              [`${clips.length}/${segments.length}`, t("dramaInternal.final.statChosen", locale)],
              [
                `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`,
                t("dramaInternal.final.statDuration", locale),
              ],
              [
                final
                  ? stale
                    ? t("dramaInternal.final.statusExpired", locale)
                    : t("dramaInternal.final.statusLatest", locale)
                  : "—",
                t("dramaInternal.final.statStatus", locale),
              ],
            ].map(([value, label]) => (
              <div key={label}>
                <strong>{value}</strong>
                <small>{label}</small>
              </div>
            ))}
          </div>
          {skipped > 0 && (
            <p className="dp-skipped">
              {t("dramaInternal.final.skippedHint", locale).replace(
                "{segments}",
                segments
                  .filter((item) => !item.chosen_task_id)
                  .map((item) => String(item.seq + 1).padStart(2, "0"))
                  .join(locale === "zh-CN" ? "、" : ", "),
              )}{" "}
              <button
                type="button"
                className="dp-link"
                onClick={() => studio(segments.find((item) => !item.chosen_task_id)?.id)}
              >
                {t("dramaInternal.final.completeMissing", locale)}
              </button>
            </p>
          )}
          <ol>
            {segments.map((segment) => {
              const clip = byId.get(segment.id);
              return (
                <li key={segment.id}>
                  {clip ? (
                    <LocalVideoPoster projectHandle={projectHandle} assetId={clip.assetId} />
                  ) : (
                    <Film size={20} />
                  )}
                  <b>
                    {t("dramaInternal.final.segment", locale).replace(
                      "{number}",
                      String(segment.seq + 1).padStart(2, "0"),
                    )}
                    <small>{segment.seconds}s</small>
                  </b>
                  <span>
                    {clip
                      ? t("dramaInternal.final.segmentChosen", locale)
                      : segment.chosen_task_id
                        ? t("dramaInternal.final.segmentUnavailable", locale)
                        : editor.jobs
                              .get(`seg:${segment.id}`)
                              ?.some((job) => ["running", "queued"].includes(job.status))
                          ? t("dramaInternal.final.segmentGenerating", locale)
                          : t("dramaInternal.final.segmentSkipped", locale)}
                  </span>
                </li>
              );
            })}
          </ol>
          {!segments.length && (
            <DramaEmptyState
              compact
              title={t("dramaInternal.final.noSegments", locale)}
              description={t("dramaInternal.final.noSegmentsHint", locale)}
              action={{ label: t("dramaInternal.final.goStudio", locale), onClick: () => studio() }}
            />
          )}
        </div>
        <footer>
          {running && (
            <progress
              aria-label={t("dramaInternal.final.composeProgress", locale)}
              max={100}
              value={latest.progress ?? 0}
            />
          )}
          <button
            type="button"
            className="dp-action dp-primary"
            disabled={busy || running || !!reason}
            onClick={() => void perform(false)}
          >
            {running
              ? t("dramaInternal.final.composing", locale).replace(
                  "{progress}",
                  String(latest.progress ?? 0),
                )
              : final
                ? t("dramaInternal.final.recompose", locale)
                : t("dramaInternal.final.composeEpisode", locale).replace("{no}", String(no))}
          </button>
          {(message ||
            (!running &&
              (latest?.status === "failed"
                ? latest.error_message || t("dramaInternal.final.composeFailed", locale)
                : reason))) && (
            <DramaNotice tone={message || latest?.status === "failed" ? "error" : "warning"}>
              {message ||
                (!running &&
                  (latest?.status === "failed"
                    ? latest.error_message || t("dramaInternal.final.composeFailed", locale)
                    : reason))}
            </DramaNotice>
          )}
        </footer>
      </section>
    </div>
  );
}
