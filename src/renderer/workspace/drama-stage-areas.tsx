import {
  type DramaDocument,
  dramaAssetMeta,
  dramaBoardMeta,
  requirePresent,
} from "@link-studio/core";
import { Clapperboard, Play } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { getLocale, t, useLocale } from "../i18n";
import { useLocalPreview } from "./character-card-body";
import type { DramaAssetEditor } from "./drama-asset-browser";
import { DramaOverviewNext } from "./drama-overview-next";
import { boardSourceHash } from "./drama-segment-video";
import { DramaEmptyState } from "./drama-studio-status";
import type { Stage } from "./drama-workspace-nav";

type Snapshot = { freshBoards: Set<string> };

export function useStageCanvas(
  projectHandle: string,
  doc?: DramaDocument | null,
  canvasRevision?: number,
) {
  const [snapshot, setSnapshot] = useState<Snapshot>(),
    [problem, setProblem] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    if (!doc) return;
    async function load() {
      const [graph, assets] = await Promise.all([
        window.desktop.projects.getCanvas({ projectHandle }),
        window.desktop.projects.listAssets({ projectHandle }),
      ]);
      if (!graph.ok || !assets.ok)
        throw Error(t("dramaInternal.stage.canvasLoadFailed", getLocale()));
      const ready = new Set(
        assets.value.assets
          .filter((item) => item.availability === "ready" && item.mediaType === "image")
          .map((item) => item.assetId),
      );
      const boards = new Map<string, string>();
      for (const node of graph.value.canvas.nodes) {
        if (node.type !== "creative" || !node.data.assetId || !ready.has(node.data.assetId))
          continue;
        const board = dramaBoardMeta(node.data);
        if (board) boards.set(board.segmentId, board.sourceHash);
      }
      const freshBoards = new Set<string>();
      await Promise.all(
        (doc?.segments ?? [])
          .filter((item) => boards.has(item.id))
          .map(async (item) => {
            if ((await boardSourceHash(item.prompt)) === boards.get(item.id))
              freshBoards.add(item.id);
          }),
      );
      if (live) {
        setSnapshot({ freshBoards });
        setProblem("");
      }
    }
    void load().catch(() => {
      if (live) setProblem(t("dramaInternal.stage.canvasLoadFailed", getLocale()));
    });
    return () => {
      live = false;
    };
  }, [projectHandle, doc, retry, canvasRevision]);
  return { snapshot, problem, reload: () => setRetry((value) => value + 1) };
}

export function stageHints(doc: DramaDocument, fresh?: Set<string>) {
  const hints: Partial<Record<Stage, "run" | "todo">> = {},
    jobs = doc.jobs?.filter((item) => item.status === "running" || item.status === "queued") ?? [];
  const ready = (item: DramaDocument["episodes"][number]) =>
    (item.script_status ?? (item.script_md.trim() ? "ready" : "empty")) === "ready";
  if (doc.planning?.phase === "running" || jobs.some((job) => job.step === "scripts"))
    hints.script = "run";
  else if (doc.episodes.some((item) => !ready(item))) hints.script = "todo";
  if (jobs.some((job) => job.step === "breakdown" || job.step === "asset_prompts"))
    hints.assets = "run";
  else if (doc.episodes.some((item) => ready(item) && !item.locked)) hints.assets = "todo";
  if (
    jobs.some((job) => job.step === "storyboard") ||
    doc.episodes.some((item) => item.storyboard_status === "generating")
  )
    hints.studio = "run";
  else if (fresh) {
    const planned = new Set(
      doc.episodes
        .filter((item) => item.storyboard_status === "ready")
        .map((item) => item.episode_no),
    );
    if (doc.segments?.some((item) => planned.has(item.episode_no) && !fresh.has(item.id)))
      hints.studio = "todo";
  }
  if (jobs.some((job) => job.step === "compose")) hints.final = "run";
  return hints;
}

export function StageOverview({
  editor,
  projectHandle,
  doc,
  go,
  openOutline,
  openBreakdown,
  fresh,
}: {
  editor: DramaAssetEditor;
  projectHandle: string;
  doc: DramaDocument;
  go: (stage: Stage, no: number) => void;
  openOutline: () => void;
  openBreakdown: () => void;
  fresh?: Set<string>;
}) {
  const locale = useLocale();
  const rows = useMemo(() => {
    const counts = new Map<number, { total: number; done: number; boards: number }>();
    for (const segment of doc.segments ?? []) {
      const count = counts.get(segment.episode_no) ?? { total: 0, done: 0, boards: 0 };
      count.total++;
      if (segment.chosen_task_id) count.done++;
      if (fresh?.has(segment.id)) count.boards++;
      counts.set(segment.episode_no, count);
    }
    return doc.episodes.map((item) => {
      const { total, done, boards } = counts.get(item.episode_no) ?? {
        total: 0,
        done: 0,
        boards: 0,
      };
      const script =
        (item.script_status ?? (item.script_md.trim() ? "ready" : "empty")) === "ready";
      const shots = item.storyboard_status === "ready",
        hasShots = shots && total > 0;
      const stale = (item.segment_version ?? 0) !== (item.final_segment_version ?? 0);
      const next: Stage | null =
        !script || !item.locked
          ? "script"
          : !hasShots || done < total
            ? "studio"
            : !item.final_asset_id || stale
              ? "final"
              : null;
      const units =
        Number(script) +
        Number(!!item.locked) +
        Number(shots) +
        (hasShots ? done / total : 0) +
        Number(!!item.final_asset_id);
      const cells: [string, Stage, boolean, string, boolean?][] = [
        [t("dramaInternal.stage.script", locale), "script", true, script ? "✓" : "—"],
        [
          t("dramaInternal.stage.breakdown", locale),
          item.locked ? "assets" : "script",
          !!item.locked || script,
          item.locked ? "✓" : t("dramaInternal.stage.breakdownPending", locale),
        ],
        [
          t("dramaInternal.stage.storyboard", locale),
          "studio",
          !!item.locked || shots || item.storyboard_status === "generating",
          shots
            ? "✓"
            : item.storyboard_status === "generating"
              ? t("dramaInternal.stage.inProgress", locale)
              : t("dramaInternal.stage.pendingGeneration", locale),
          item.storyboard_status === "generating",
        ],
        [t("dramaInternal.stage.board", locale), "studio", hasShots, `${boards}/${total}`],
        [t("dramaInternal.stage.segments", locale), "studio", hasShots, `${done}/${total}`],
        [
          t("dramaInternal.stage.final", locale),
          "final",
          hasShots || !!item.final_asset_id,
          item.final_asset_id
            ? stale
              ? t("dramaInternal.stage.expired", locale)
              : "✓"
            : t("dramaInternal.stage.notComposed", locale),
          !!item.final_asset_id && stale,
        ],
      ];
      return { no: item.episode_no, title: item.title, next, units, cells };
    });
  }, [doc, fresh, locale]);
  const nextIndex = rows.findIndex((row) => row.next),
    resume = rows[nextIndex];
  const [index, setIndex] = useState(() => Math.floor(Math.max(0, nextIndex) / 10));
  const pages = Math.max(1, Math.ceil(rows.length / 10)),
    page = Math.min(index, pages - 1);
  const percent = rows.length
    ? Math.round((rows.reduce((sum, row) => sum + row.units, 0) * 20) / rows.length)
    : 0;
  return (
    <section aria-label={t("dramaInternal.stage.overview", locale)} className="dp-overview">
      <div className="dp-hero">
        <div>
          <small>
            {doc.ratio || t("dramaInternal.stage.ratioUnset", locale)} · {doc.episode_seconds ?? 90}{" "}
            {t("dramaInternal.stage.secondsPerEpisode", locale)}
          </small>
          <h2>{doc.title}</h2>
          {doc.outline_md && (
            <p>
              {Array.from(
                doc.outline_md
                  .replace(/[#*_>`]/g, "")
                  .trim()
                  .replace(/\s+/g, " "),
              )
                .slice(0, 110)
                .join("")}{" "}
              <button type="button" className="dp-link" onClick={openOutline}>
                {t("dramaInternal.stage.readOutline", locale)} →
              </button>
            </p>
          )}
          <div className="dp-chips">
            <span>
              {rows.length} {t("dramaInternal.stage.episodes", locale)}
            </span>
            <span>
              {
                editor.graph.nodes.filter(
                  (node) => node.type === "creative" && !dramaBoardMeta(node.data),
                ).length
              }{" "}
              {t("dramaInternal.stage.assets", locale)}
            </span>
          </div>
          <div className="dp-tools">
            {resume?.next ? (
              <button
                className="dp-action dp-primary"
                type="button"
                onClick={() => go(requirePresent(resume.next, "resume.next"), resume.no)}
              >
                <Play size={15} />
                {t("dramaInternal.stage.continueEpisode", locale).replace(
                  "{no}",
                  String(resume.no),
                )}
              </button>
            ) : (
              rows[0] && (
                <button
                  className="dp-action dp-primary"
                  type="button"
                  onClick={() => go("final", requirePresent(rows[0], "rows[0]").no)}
                >
                  {t("dramaInternal.stage.allDone", locale)}
                </button>
              )
            )}
            {resume && (
              <span>
                {resume.next === "script"
                  ? doc.episodes[nextIndex]?.locked
                    ? t("dramaInternal.stage.script", locale)
                    : doc.episodes[nextIndex]?.script_md
                      ? t("dramaInternal.stage.scriptNoAssets", locale)
                      : t("dramaInternal.stage.scriptMissing", locale)
                  : resume.next === "studio"
                    ? t("dramaInternal.stage.studioContinue", locale)
                    : t("dramaInternal.stage.finalPending", locale)}
              </span>
            )}
          </div>
        </div>
        <div className="dp-posters" aria-hidden="true">
          <Clapperboard size={72} strokeWidth={1} />
          {editor.graph.nodes
            .flatMap((node) =>
              node.type === "creative" &&
              (node.data.character || dramaAssetMeta(node.data)?.type === "character") &&
              node.data.assetId
                ? [{ id: node.id, assetId: node.data.assetId }]
                : [],
            )
            .slice(0, 3)
            .map(({ id, assetId }) => (
              <Portrait key={id} id={assetId} handle={projectHandle} />
            ))}
        </div>
      </div>
      <div className="drama-overview-details">
        <div>
          <h2>{t("dramaInternal.stage.productionProgress", locale)}</h2>
          <table aria-label={t("dramaInternal.stage.progressTable", locale)}>
            <thead>
              <tr>
                {[
                  t("dramaInternal.stage.episode", locale),
                  t("dramaInternal.stage.script", locale),
                  t("dramaInternal.stage.breakdown", locale),
                  t("dramaInternal.stage.storyboard", locale),
                  t("dramaInternal.stage.board", locale),
                  t("dramaInternal.stage.segments", locale),
                  t("dramaInternal.stage.final", locale),
                ].map((label) => (
                  <th key={label}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(page * 10, page * 10 + 10).map(({ no, title, cells }) => (
                <tr key={no}>
                  <th>
                    <button type="button" onClick={() => go("script", no)}>
                      {String(no).padStart(2, "0")} {title}
                    </button>
                  </th>
                  {cells.map(([label, target, enabled, text, active]) => (
                    <td key={label}>
                      <button
                        type="button"
                        disabled={!enabled}
                        data-state={matrixTone(enabled, text, active)}
                        aria-label={`${t("dramaInternal.stage.episodeLabel", locale).replace("{no}", String(no))} ${label}${enabled ? "" : t("dramaInternal.stage.prerequisite", locale)}`}
                        onClick={() => go(target, no)}
                      >
                        {enabled ? text : ""}
                      </button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && (
            <DramaEmptyState
              compact
              title={t("dramaInternal.stage.noEpisodes", locale)}
              description={t("dramaInternal.stage.noEpisodesHint", locale)}
            />
          )}
          {pages > 1 && (
            <nav aria-label={t("dramaInternal.stage.pagination", locale)}>
              <button type="button" disabled={!page} onClick={() => setIndex(page - 1)}>
                {t("dramaInternal.stage.previous", locale)}
              </button>{" "}
              <small>
                {t("dramaInternal.stage.range", locale)
                  .replace("{first}", String(page * 10 + 1))
                  .replace("{last}", String(Math.min(rows.length, (page + 1) * 10)))}
              </small>
              {[...new Set([0, page - 1, page, page + 1, pages - 1])]
                .filter((number) => number >= 0 && number < pages)
                .sort((left, right) => left - right)
                .map((number, position, numbers) => (
                  <span key={number}>
                    {position > 0 &&
                      number - requirePresent(numbers[position - 1], "numbers[position - 1]") > 1 &&
                      "…"}
                    <button
                      type="button"
                      aria-current={number === page ? "page" : undefined}
                      aria-label={t("dramaInternal.stage.page", locale).replace(
                        "{number}",
                        String(number + 1),
                      )}
                      onClick={() => setIndex(number)}
                    >
                      {number + 1}
                    </button>
                  </span>
                ))}
              <button
                type="button"
                disabled={page + 1 === pages}
                onClick={() => setIndex(page + 1)}
              >
                {t("dramaInternal.stage.next", locale)}
              </button>
            </nav>
          )}
        </div>
        <div>
          <h2>{t("dramaInternal.stage.completionTitle", locale)}</h2>
          <div className="dp-completion">
            <span
              className="dp-ring"
              role="progressbar"
              aria-label={t("dramaInternal.stage.completion", locale).replace(
                "{percent}",
                String(percent),
              )}
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              style={{
                background: `conic-gradient(var(--rail-primary) ${percent}%, var(--desk-inset) 0)`,
              }}
            >
              <b>{percent}%</b>
            </span>
            <div>
              {t("dramaInternal.stage.scriptsReady", locale).replace(
                "{count}",
                String(
                  doc.episodes.filter(
                    (item) =>
                      (item.script_status ?? (item.script_md.trim() ? "ready" : "empty")) ===
                      "ready",
                  ).length,
                ),
              )}
              <br />
              <small>
                {t("dramaInternal.stage.breakdownsReady", locale).replace(
                  "{count}",
                  String(doc.episodes.filter((item) => item.locked).length),
                )}{" "}
                ·{" "}
              </small>
              <small>
                {t("dramaInternal.stage.finalsReady", locale).replace(
                  "{count}",
                  String(doc.episodes.filter((item) => item.final_asset_id).length),
                )}
              </small>
            </div>
          </div>
          <DramaOverviewNext doc={doc} go={go} openBreakdown={openBreakdown} />
        </div>
      </div>
    </section>
  );
}

function Portrait({ id, handle }: { id: string; handle: string }) {
  const url = useLocalPreview(handle, id);
  return url ? <img src={url} alt="" /> : null;
}

function matrixTone(enabled: boolean, text: string, active?: boolean) {
  if (!enabled) return "none";
  const [completed, total] = text.split("/").map(Number);
  if (text === "✓" || (total && completed === total)) return "done";
  return active || (total && completed) ? "active" : "todo";
}
