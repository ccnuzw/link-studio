import {
  boardPrompt,
  type DramaDocument,
  dramaAssetMeta,
  dramaBoardMeta,
  jobIsTerminal,
  modelGenerationOptions,
  type PluginView,
  type ProviderView,
  requirePresent,
} from "@link-studio/core";
import { CircleX, Grid2X2, LoaderCircle, PanelsTopLeft, RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t, useLocale } from "../i18n";
import { composeLinkedPrompt } from "./compose-canvas-prompt";
import { boardSourceHash, type referenceContext } from "./drama-segment-video";
import { DramaNotice } from "./drama-studio-status";
import { promptRefIds } from "./prompt-tokens";

type Context = Awaited<ReturnType<typeof referenceContext>>;
type Segment = NonNullable<DramaDocument["segments"]>[number];
export function boardOf(context: Context, segmentId: string) {
  const node = context.graph.canvas.nodes.findLast(
    (node) => node.type === "creative" && dramaBoardMeta(node.data)?.segmentId === segmentId,
  );
  return node?.type === "creative" ? node : undefined;
}

function BoardImage({
  projectHandle,
  assetId,
  alt,
}: {
  projectHandle: string;
  assetId: string;
  alt: string;
}) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true;
    setUrl("");
    void window.desktop.projects.getAssetPreview({ projectHandle, assetId }).then((result) => {
      if (live && result.ok) setUrl(result.value.url);
    });
    return () => {
      live = false;
    };
  }, [projectHandle, assetId]);
  return url ? <img src={url} alt={alt} draggable={false} /> : null;
}

function needsBoard(context: Context, segment: Segment, hash: string) {
  if (!segment.prompt.trim()) return false;
  const node = boardOf(context, segment.id);
  if (!node) return true;
  const jobs = context.jobs.filter((job) => job.nodeId === node.id && job.kind === "image");
  if (jobs.some((job) => !jobIsTerminal(job.status))) return false;
  return (
    !node.data.assetId ||
    !context.assets.some(
      (asset) => asset.assetId === node.data.assetId && asset.availability === "ready",
    ) ||
    dramaBoardMeta(node.data)?.sourceHash !== hash
  );
}

export function DramaBoardStage({
  batchHost,
  hidden,
  openBoard,
  projectHandle,
  segment,
  episodeSegments,
  models,
  plugins,
  context,
  settings,
  settingsRevision,
  prepareSegments,
  draftPrompt,
  read,
  refresh,
}: {
  batchHost?: HTMLElement | null;
  hidden?: boolean;
  openBoard: (id: string) => void;
  projectHandle: string;
  segment: Segment;
  episodeSegments: Segment[];
  models: ProviderView[];
  plugins: PluginView[];
  context: Context;
  draftPrompt?: string;
  prepareSegments?: () => Promise<Segment[]>;
  read: (prompt?: string) => Promise<Context>;
  refresh: () => void;
  settings: DramaDocument["board_settings"];
  settingsRevision: number;
}) {
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [targets, setTargets] = useState<Segment[]>([]);
  const [confirmedList, setConfirmedList] = useState<Segment[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let live = true;
    void Promise.all(
      episodeSegments
        .map((entry) =>
          entry.id === segment.id && draftPrompt !== undefined
            ? { ...entry, prompt: draftPrompt }
            : entry,
        )
        .map(async (item) =>
          needsBoard(context, item, await boardSourceHash(item.prompt)) ? item : null,
        ),
    ).then((items) => {
      if (live) setTargets(items.filter((item): item is Segment => !!item));
    });
    return () => {
      live = false;
    };
  }, [context, episodeSegments, segment.id, draftPrompt]);
  const pointer = useRef<number | null>(null);
  const wheel = useRef({ distance: 0, next: 0 });
  const node = boardOf(context, segment.id);
  const meta = node && dramaBoardMeta(node.data);
  const outputs =
    node?.data.outputs?.filter((output) => output.kind === "image" && output.assetId) ?? [];
  const index = outputs.findIndex((output) => output.id === node?.data.activeOutputId);
  const latest = context.jobs.find((job) => job.nodeId === node?.id && job.kind === "image");
  const running = latest && !jobIsTerminal(latest.status);
  const model =
    models.find((model) => model.id === settings?.boardModel) ??
    models.find((model) => model.id === settings?.sceneModel) ??
    models[0];
  const built = boardPrompt(segment.prompt, settings?.template);
  const pricing = model?.config?.pricing;
  const credits =
    pricing && !pricing.pending && pricing.unit !== "token"
      ? Math.min(
          pricing.input,
          ...(pricing.tiers ?? []).filter((tier) => tier.on).map((tier) => tier.unit),
        )
      : 0;
  async function submit(
    item: Segment,
    model: ProviderView,
    fill: boolean,
    retries = 3,
  ): Promise<void> {
    const current = await read(item.prompt);
    if (fill && !needsBoard(current, item, current.sourceHash)) return;
    const built = boardPrompt(item.prompt, settings?.template);
    const adapter = plugins.find((plugin) => plugin.hash === model.pluginHash);
    const options = modelGenerationOptions(
      "image",
      adapter?.origin === "builtin" ? adapter.key : undefined,
      model.model,
      model.channel,
      model.config,
    );
    const sources = current.graph.canvas.nodes.flatMap((item) =>
      item.type === "creative" && dramaAssetMeta(item.data) ? [[item.id, item.data] as const] : [],
    );
    const byId = new Map(sources);
    const refs = promptRefIds(built.text)
      .filter((id) => byId.has(id))
      .slice(0, options.references.image ?? 0);
    const ids = [...new Set(refs.flatMap((id) => byId.get(id)?.assetId ?? []))];
    const attachments = ids.flatMap((id) =>
      current.assets.filter(
        (asset) =>
          asset.assetId === id && asset.mediaType === "image" && asset.availability === "ready",
      ),
    );
    const result = await window.desktop.projects.submitJob({
      projectHandle,
      operationId: crypto.randomUUID(),
      confirmed: true,
      generation: {
        purpose: "drama-board",
        board: { segmentId: item.id, sourceHash: current.sourceHash, refs, settingsRevision },
        nodeId: boardOf(current, item.id)?.id ?? crypto.randomUUID(),
        providerId: model.id,
        expectedProviderRevision: model.revision,
        expectedCanvasRevision: current.graph.canvasRevision,
        prompt: composeLinkedPrompt(built.text, byId, false, attachments),
        referenceAssetIds: attachments.map((asset) => asset.assetId),
        ...(options.ratios.includes("16:9") && { aspectRatio: "16:9" }),
      },
    });
    if (!result.ok && result.error.code === "CANVAS_REVISION_CONFLICT" && retries > 0)
      return submit(item, model, fill, retries - 1);
    if (!result.ok) throw Error(result.error.message);
  }
  async function generate(list: Segment[], fill: boolean) {
    if (!model || busy || !list.length) return;
    setBusy(true);
    setError("");
    const failures: string[] = [];
    try {
      const latest = prepareSegments ? await prepareSegments() : list;
      const byId = new Map(latest.map((item) => [item.id, item]));
      const queue = [...list];
      async function worker(provider: ProviderView) {
        for (let item = queue.shift(); item; item = queue.shift()) {
          try {
            const current = byId.get(item.id);
            if (!current) throw Error(t("dramaInternal.boardStage.segmentRemoved", locale));
            await submit(current, provider, fill);
          } catch (failure) {
            failures.push(
              t("dramaInternal.boardStage.segmentFailure", locale)
                .replace("{segment}", String(item.seq + 1))
                .replace(
                  "{error}",
                  failure instanceof Error
                    ? failure.message
                    : t("dramaInternal.boardStage.generateFailed", locale),
                ),
            );
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(3, list.length) }, () => worker(model)));
      if (failures.length)
        setError(
          t("dramaInternal.boardStage.startFailed", locale)
            .replace(
              "{count}",
              list.length > 1
                ? t("dramaInternal.boardStage.imageCount", locale).replace(
                    "{count}",
                    String(failures.length),
                  )
                : "",
            )
            .replace("{error}", failures[0] ?? ""),
        );
      refresh();
    } catch (issue) {
      setError(
        issue instanceof Error
          ? issue.message
          : t("dramaInternal.boardStage.readSourceFailed", locale),
      );
    } finally {
      setBusy(false);
    }
  }
  async function choose(id?: string) {
    if (!id || busy || running || id === node?.data.activeOutputId) return;
    setBusy(true);
    setError("");
    try {
      const current = await read();
      const target = boardOf(current, segment.id);
      const output = target?.data.outputs?.find((item) => item.id === id && item.kind === "image");
      if (!target || !output?.assetId)
        throw Error(t("dramaInternal.boardStage.versionChanged", locale));
      const result = await window.desktop.projects.applyCanvasOperations({
        projectHandle,
        operationId: crypto.randomUUID(),
        expectedCanvasRevision: current.graph.canvasRevision,
        operations: [
          {
            type: "putNode",
            node: {
              ...target,
              data: { ...target.data, assetId: output.assetId, activeOutputId: id },
            },
          },
        ],
      });
      if (!result.ok) throw Error(result.error.message);
      refresh();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : t("dramaInternal.boardStage.chooseVersionFailed", locale),
      );
    } finally {
      setBusy(false);
    }
  }
  const step = (delta: number) => void choose(outputs[index + delta]?.id);
  return (
    <>
      <section
        className="drama-board-stage"
        aria-label={t("dramaInternal.boardStage.preview", locale)}
        hidden={hidden}
      >
        <fieldset
          aria-label={
            outputs.length > 1
              ? t("dramaInternal.boardStage.versionLabel", locale)
                  .replace("{current}", String(index + 1))
                  .replace("{total}", String(outputs.length))
              : t("dramaInternal.boardStage.storyboard", locale)
          }
          // biome-ignore lint/a11y/noNoninteractiveTabindex: Arrow keys on the focused preview switch storyboard versions.
          tabIndex={0}
          onKeyDown={(event) => {
            if (["ArrowLeft", "ArrowRight"].includes(event.key)) {
              event.preventDefault();
              step(event.key === "ArrowLeft" ? -1 : 1);
            }
          }}
          onWheel={(event) => {
            if (
              Math.abs(event.deltaX) <= Math.abs(event.deltaY) ||
              performance.now() < wheel.current.next
            )
              return;
            wheel.current.distance += event.deltaX;
            if (Math.abs(wheel.current.distance) >= 60) {
              step(Math.sign(wheel.current.distance));
              wheel.current = { distance: 0, next: performance.now() + 260 };
            }
          }}
        >
          <div
            className="drama-board-frame"
            data-state={
              running
                ? "running"
                : node?.data.assetId
                  ? "ready"
                  : latest?.status === "failed"
                    ? "failed"
                    : "empty"
            }
            onPointerDown={(event) => {
              pointer.current = event.clientX;
            }}
            onPointerUp={(event) => {
              if (pointer.current !== null && Math.abs(event.clientX - pointer.current) >= 40)
                step(event.clientX < pointer.current ? 1 : -1);
              pointer.current = null;
            }}
          >
            {running ? (
              <div className="drama-board-placeholder" role="status">
                <LoaderCircle aria-hidden />
                <strong>
                  {latest.status === "queued"
                    ? t("dramaInternal.boardStage.queued", locale)
                    : t("dramaInternal.boardStage.generating", locale)}
                  {latest.progress > 0 && ` · ${latest.progress}%`}
                </strong>
              </div>
            ) : node?.data.assetId ? (
              <BoardImage
                projectHandle={projectHandle}
                assetId={node.data.assetId}
                alt={t("dramaInternal.boardStage.segmentAlt", locale).replace(
                  "{segment}",
                  String(segment.seq + 1),
                )}
              />
            ) : (
              <div className="drama-board-placeholder">
                {latest?.status === "failed" ? <CircleX aria-hidden /> : <Grid2X2 aria-hidden />}
                <strong>
                  {latest?.status === "failed"
                    ? t("dramaInternal.boardStage.failed", locale)
                    : t("dramaInternal.boardStage.empty", locale)}
                </strong>
              </div>
            )}
            {!running && node?.data.assetId && meta?.sourceHash !== context.sourceHash && (
              <small className="drama-board-stale">
                {t("dramaInternal.boardStage.sourceChanged", locale)}
              </small>
            )}
          </div>
          <div className="drama-board-strip">
            {outputs.length > 1 &&
              outputs.map((output) => (
                <button
                  type="button"
                  key={output.id}
                  aria-label={t("dramaInternal.boardStage.versionAria", locale).replace(
                    "{id}",
                    output.id,
                  )}
                  aria-current={output.id === node?.data.activeOutputId || undefined}
                  onClick={() => void choose(output.id)}
                >
                  <BoardImage
                    projectHandle={projectHandle}
                    assetId={requirePresent(output.assetId, "output.assetId")}
                    alt=""
                  />
                </button>
              ))}
          </div>
        </fieldset>
        <div className="drama-board-actions">
          {node?.data.assetId && meta && meta.shotCount > 0 && (
            <small>
              {t("dramaInternal.boardStage.shotCount", locale).replace(
                "{count}",
                String(meta.shotCount),
              )}{" "}
              · {meta.layout.replace("x", "×")} · 16:9
            </small>
          )}
          {!running && (
            <button
              type="button"
              disabled={!model || busy || !segment.prompt.trim()}
              title={[
                model?.config?.name ??
                  model?.label ??
                  t("dramaInternal.boardStage.configureImageModel", locale),
                built.notice,
              ]
                .filter(Boolean)
                .join(" · ")}
              onClick={() => void generate([segment], false)}
            >
              {node?.data.assetId || latest?.status === "failed" ? (
                <>
                  <RotateCw size={15} />
                  {t("dramaInternal.boardStage.regenerate", locale)}
                </>
              ) : (
                <>
                  <Grid2X2 size={15} />
                  {t("dramaInternal.boardStage.generate", locale)}
                </>
              )}
            </button>
          )}
          {node && (
            <button type="button" onClick={() => openBoard(node.id)}>
              <PanelsTopLeft size={15} />
              {t("dramaInternal.boardStage.openCanvas", locale)}
            </button>
          )}
        </div>
        {(error || (latest?.status === "failed" && latest.error)) && (
          <DramaNotice tone="error">{error || latest?.error}</DramaNotice>
        )}
      </section>
      {hidden &&
        error &&
        batchHost &&
        createPortal(
          <span role="alert" className="dp-task-error">
            {error}
          </span>,
          batchHost,
        )}
      {batchHost &&
        createPortal(
          <button
            type="button"
            className="studio-batch-video studio-batch-boards"
            disabled={!targets.length || !model || busy}
            onClick={() => {
              setConfirmedList(targets);
              dialog.current?.showModal();
            }}
          >
            {t("dramaInternal.boardStage.batchGenerate", locale)}
            {targets.length > 0 && ` · ${targets.length}`}
          </button>,
          batchHost,
        )}
      <dialog
        ref={dialog}
        className="drama-start-dialog"
        aria-label={t("dramaInternal.boardStage.confirmTitle", locale).replace(
          "{count}",
          String(confirmedList.length),
        )}
      >
        <form
          method="dialog"
          onSubmit={(event) => {
            event.preventDefault();
            dialog.current?.close();
            void generate(confirmedList, true);
          }}
        >
          <h2>
            {t("dramaInternal.boardStage.confirmTitle", locale).replace(
              "{count}",
              String(confirmedList.length),
            )}
          </h2>
          <p>
            {t("dramaInternal.boardStage.confirmSegments", locale).replace(
              "{segments}",
              confirmedList
                .map((item) => String(item.seq + 1).padStart(2, "0"))
                .join(t("dramaInternal.common.listSeparator", locale)),
            )}
            {credits > 0 &&
              t("dramaInternal.boardStage.estimatedCredits", locale).replace(
                "{credits}",
                String(credits * confirmedList.length),
              )}
          </p>
          <footer>
            <button type="button" onClick={() => dialog.current?.close()}>
              {t("dramaInternal.common.cancel", locale)}
            </button>
            <button type="submit">{t("dramaInternal.boardStage.startGenerate", locale)}</button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
