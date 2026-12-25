import { Popover } from "@base-ui/react/popover";
import {
  type CreativeData,
  type DramaDocument,
  dramaAssetMeta,
  dramaBoardMeta,
  type GenerationJob,
  type ProjectAsset,
  type ProjectCanvasView,
  pendingDramaPromptIds,
} from "@link-studio/core";
import {
  AudioLines,
  CalendarRange,
  Check,
  CircleX,
  FolderOpen,
  Frame,
  Gem,
  History,
  Image,
  LayoutGrid,
  Loader2,
  Mountain,
  PencilLine,
  Plus,
  Search,
  Sparkles,
  Type,
  Upload,
  UserRound,
  Video,
} from "lucide-react";
import { motion } from "motion/react";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { t, useLocale } from "../i18n";
import { useLocalPreviewResult } from "./character-card-body";
import { characterShowsGenerator } from "./character-pick";
import { useAssetMarquee } from "./drama-asset-marquee";
import { assetPoster, dramaAssetStatus } from "./drama-asset-status";
import { BreakdownProgress, breakdownBlocked } from "./drama-breakdown";
import {
  DramaEmptyState,
  DramaNotice,
  DramaWorkspaceState,
  localizedDramaBusyReason,
} from "./drama-studio-status";
import { episodeLabel } from "./episode-label";
import { ImagePlaceholderShape } from "./media-node-placeholder";
import "./drama-asset-browser.css";

const types = {
  character: "dramaInternal.asset.character",
  scene: "dramaInternal.asset.scene",
  prop: "dramaInternal.asset.prop",
  text: "dramaInternal.asset.text",
  image: "dramaInternal.asset.image",
  video: "dramaInternal.asset.video",
  audio: "dramaInternal.asset.audio",
} as const;
const icons = {
  character: UserRound,
  scene: Mountain,
  prop: Gem,
  text: Type,
  image: Image,
  video: Video,
  audio: AudioLines,
};
type AssetType = keyof typeof types;
const keys = Object.keys(types) as AssetType[];
type Creative = Extract<ProjectCanvasView["nodes"][number], { type: "creative" }>;
export type DramaAssetEditor = {
  assets: readonly ProjectAsset[];
  enroll?: (asset: ProjectAsset) => void;
  graph: ProjectCanvasView;
  canvasRevision?: number;
  ready: boolean;
  selected?: string;
  jobs: ReadonlyMap<string, GenerationJob[]>;
  progress: ReadonlyMap<string, number | "interrupted">;
  activeImport?: { id: string; percent: number };
  mount: (element: HTMLDivElement | null) => void;
  focus: (id: string) => boolean;
  save: () => Promise<boolean>;
  clearSelection: () => void;
  classify: (id: string, patch: CreativeData["drama"]) => void;
  create: (type: AssetType, episode: number) => void;
  canCreate: boolean;
  prompt: (id: string, close: () => void, locate: (id: string) => void) => ReactNode;
  character: (id: string) => void;
  history: (id: string) => void;
  fill: (node: Creative, source: "upload" | "library") => void;
  drop: (
    type: Exclude<AssetType, "text">,
    episode: number,
    files: File[],
    target?: Creative,
  ) => void;
  generate: (ids: string[], withVoice: boolean) => Promise<void>;
  estimate: (node: Creative) => number;
  voiceUnit: number;
  batching: boolean;
};

export function DramaAssetViewToggle({
  view,
  change,
  listLabel,
  listIcon = LayoutGrid,
}: {
  view: "list" | "canvas";
  change: (view: "list" | "canvas") => void;
  listLabel?: string;
  listIcon?: typeof LayoutGrid;
}) {
  const locale = useLocale();
  return (
    <fieldset
      data-ui-group
      className="drama-asset-toggle"
      aria-label={t("dramaInternal.asset.view", locale)}
    >
      {(
        [
          ["list", listLabel ?? t("dramaInternal.asset.list", locale), listIcon],
          ["canvas", t("dramaInternal.asset.canvas", locale), Frame],
        ] as const
      ).map(([key, label, Icon]) => (
        <button key={key} type="button" aria-pressed={key === view} onClick={() => change(key)}>
          <Icon size={16} />
          {label}
        </button>
      ))}
    </fieldset>
  );
}

export function DramaNodeEpisodes({
  node,
  episodes,
  change,
}: {
  node: Creative;
  episodes: DramaDocument["episodes"];
  change: (patch: CreativeData["drama"]) => void;
}) {
  const locale = useLocale();
  const { data } = node,
    meta = dramaAssetMeta(data),
    numbers = data.drama?.episodes ?? null;
  const choices: [string, string][] = data.character
    ? [["character", t("dramaInternal.asset.character", locale)]]
    : data.kind === "image"
      ? [
          ["", t("dramaInternal.asset.image", locale)],
          ["scene", t("dramaInternal.asset.scene", locale)],
          ["prop", t("dramaInternal.asset.prop", locale)],
        ]
      : [["", t("dramaInternal.asset.classified", locale)]];
  function classify(type: string) {
    if (!type) return change({ episodes: numbers ?? [] });
    if (type === "prop" || type === "character" || type === "scene")
      change({
        name: meta?.name || data.character?.name || data.label.slice(0, 64),
        look: meta?.look ?? "",
        description: meta?.description ?? "",
        aliases: meta?.aliases ?? [],
        type,
        episodes: numbers ?? [],
      });
  }
  return (
    <Popover.Root>
      <Popover.Trigger
        className="drama-asset-episodes"
        aria-label={t("dramaInternal.asset.episodeAppearances", locale)}
        title={t("dramaInternal.asset.episodeAppearances", locale)}
      >
        <CalendarRange size={16} />
        {t("dramaInternal.asset.episodeAppearances", locale)} · {episodeLabel(numbers, locale)}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side="top"
          align="start"
          sideOffset={10}
          className="drama-asset-pop-position"
        >
          <Popover.Popup
            className="drama-asset-pop"
            aria-label={t("dramaInternal.asset.editEpisodes", locale)}
          >
            <span>{t("dramaInternal.asset.assetType", locale)}</span>
            <div>
              {choices.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={!!numbers && (meta?.type ?? "") === key}
                  onClick={() => classify(key)}
                >
                  {label}
                </button>
              ))}
              <button type="button" aria-pressed={!numbers} onClick={() => change(undefined)}>
                {t("dramaInternal.asset.unclassified", locale)}
              </button>
            </div>
            <span>{t("dramaInternal.asset.episodeRule", locale)}</span>
            <div className="drama-asset-ep-grid">
              {episodes.map((ep) => (
                <button
                  key={ep.episode_no}
                  type="button"
                  disabled={!numbers}
                  title={numbers ? ep.title : t("dramaInternal.asset.chooseTypeFirst", locale)}
                  aria-pressed={numbers?.includes(ep.episode_no) ?? false}
                  onClick={() => {
                    if (!numbers || !data.drama) return;
                    change({
                      ...data.drama,
                      episodes: numbers.includes(ep.episode_no)
                        ? numbers.filter((no) => no !== ep.episode_no)
                        : [...numbers, ep.episode_no].sort((first, second) => first - second),
                    });
                  }}
                >
                  {ep.episode_no}
                </button>
              ))}
            </div>
            {!episodes.length && <span>{t("dramaInternal.asset.noEpisodesYet", locale)}</span>}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function assetItem(node: Creative) {
  const data = node.data,
    meta = dramaAssetMeta(data),
    type: AssetType =
      meta?.type ?? (data.character ? "character" : data.kind === "script" ? "text" : data.kind);
  return {
    node,
    type,
    name: meta?.name || data.label,
    look: meta?.look,
    numbers: data.drama?.episodes ?? null,
  };
}
type Item = ReturnType<typeof assetItem>;
function CoverImage({ url, name }: { url: string | null | undefined; name: string }) {
  const [phase, setPhase] = useState<"pending" | "loaded" | "failed">("pending");
  if (url === null || phase === "failed")
    return (
      <div role="img" aria-label={name} className="drama-cover-broken">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <ImagePlaceholderShape />
        </svg>
      </div>
    );
  return (
    <>
      {url && (
        <img
          alt={name}
          src={url}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setPhase("loaded")}
          onError={() => setPhase("failed")}
          data-loaded={phase === "loaded"}
        />
      )}
      {phase === "pending" && <div className="drama-cover-skeleton" aria-hidden />}
    </>
  );
}

function assetState(editor: DramaAssetEditor, node: Creative, analyzing: boolean) {
  return dramaAssetStatus(
    node.id,
    node.data,
    editor.jobs.get(node.id) ?? [],
    analyzing,
    editor.activeImport?.id === node.id
      ? editor.activeImport.percent
      : editor.progress.get(node.id),
  );
}
function canReceiveFile(data: CreativeData, state: ReturnType<typeof assetState>["state"]) {
  return (
    data.kind !== "script" &&
    !data.assetId &&
    !data.outputs?.length &&
    state !== "uploading" &&
    state !== "running"
  );
}

export function AssetFileOverlay() {
  const locale = useLocale();
  return (
    <div aria-hidden className="drama-asset-file-overlay">
      <span>
        <Upload size={16} />
        {t("dramaInternal.asset.dropUpload", locale)}
      </span>
    </div>
  );
}

export function AssetBatchToolbar({
  count,
  selectAll,
  cancel,
  run,
  character,
  estimate,
  voiceEstimate,
  busy,
}: {
  count: number;
  selectAll?: () => void;
  cancel: () => void;
  run: (voice: boolean) => void;
  character: boolean;
  estimate: number;
  voiceEstimate: number;
  busy: boolean;
}) {
  const locale = useLocale();
  const [selectedBefore, selectedAfter] = t("dramaInternal.asset.selectedCount", locale).split(
    "{count}",
  );
  const credits = (value: number) =>
    value > 0 ? (
      <>
        {t("dramaInternal.asset.estimateFrom", locale)} <span>{value}</span>{" "}
        {t("dramaInternal.asset.creditsStart", locale)}
      </>
    ) : null;
  return (
    <div className="drama-batch-position">
      <div
        className="drama-asset-batch"
        role="toolbar"
        aria-label={t("dramaInternal.asset.batchToolbar", locale)}
      >
        <span>
          {selectedBefore}
          <b>{count}</b>
          {selectedAfter}
        </span>
        {selectAll && (
          <button type="button" onClick={selectAll}>
            {t("dramaInternal.asset.selectAll", locale)}
          </button>
        )}
        <button type="button" onClick={cancel}>
          {t("dramaInternal.asset.cancel", locale)}
        </button>
        {character ? (
          <>
            <button
              type="button"
              data-outline
              disabled={busy}
              title={t("dramaInternal.asset.characterOnlyHint", locale)}
              onClick={() => run(false)}
            >
              {t("dramaInternal.asset.generateCharacter", locale)}
              {credits(estimate)}
            </button>
            <button
              type="button"
              data-primary
              disabled={busy}
              title={t("dramaInternal.asset.generateCharacterVoiceHint", locale)}
              onClick={() => run(true)}
            >
              {t("dramaInternal.asset.generateWithVoice", locale)}
              {credits(voiceEstimate)}
            </button>
          </>
        ) : (
          <button type="button" data-primary disabled={busy} onClick={() => run(false)}>
            {t("dramaInternal.asset.generateCount", locale).replace("{count}", String(count))}
            {credits(estimate)}
          </button>
        )}
      </div>
    </div>
  );
}

export function AssetCard({
  item,
  handle,
  editor,
  open,
  edit,
  analyzing,
  multi = false,
  checked = false,
  toggle,
  askAssistant,
  index = 0,
}: {
  item: Item;
  handle: string;
  editor: DramaAssetEditor;
  open: () => void;
  edit: () => void;
  analyzing: boolean;
  multi?: boolean;
  checked?: boolean;
  toggle?: () => void;
  askAssistant?: () => void;
  index?: number;
}) {
  const locale = useLocale();
  const { node, type, name, look, numbers } = item,
    Icon = icons[type],
    { data } = node;
  const status = assetState(editor, node, analyzing);
  const url = useLocalPreviewResult(
    handle,
    status.state === "done" && data.kind !== "audio" ? data.assetId : undefined,
  );
  const uploaded = data.uploaded || (!!data.character && !characterShowsGenerator(data));
  const filingAsset =
    type === "character" && status.state === "done" && data.kind === "image"
      ? editor.assets.find((asset) => asset.assetId === data.assetId)
      : undefined;
  const fillable = canReceiveFile(data, status.state);
  const replaceable =
    !multi &&
    status.state === "done" &&
    (type === "scene" || type === "prop") &&
    data.kind === "image" &&
    !!data.assetId &&
    !data.character;
  return (
    <motion.li
      data-asset-id={node.id}
      data-status={status.state}
      aria-label={name}
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, delay: Math.min(index, 6) * 0.03 }}
    >
      <motion.div
        className="drama-asset-cover"
        data-checked={checked || undefined}
        whileTap={multi && toggle ? { scale: 0.985 } : undefined}
      >
        {status.state === "done" ? (
          <>
            {data.kind === "script" ? (
              <div className="drama-cover-script">{data.text.slice(0, 160)}</div>
            ) : data.kind === "image" ? (
              <CoverImage key={data.assetId} url={url} name={name} />
            ) : url && data.kind === "video" ? (
              <video src={url} muted preload="metadata" />
            ) : (
              <div
                className="drama-cover-poster"
                style={{ backgroundImage: assetPoster(name + (look ?? "")) }}
              />
            )}
            {uploaded && (
              <span className="drama-cover-uploaded">
                {t("dramaInternal.asset.uploaded", locale)}
              </span>
            )}
            <div className="drama-cover-scrim">
              <strong>{name}</strong>
            </div>
          </>
        ) : (
          <div className="drama-cover-empty" data-error={status.state === "error" || undefined}>
            <div>
              {status.state === "idle" ? (
                <Icon size={20} />
              ) : status.state === "error" ? (
                <CircleX size={20} />
              ) : (
                <Loader2 size={20} className="drama-cover-spin" />
              )}
              {status.state === "idle" ? (
                type === "character" ? (
                  t("dramaInternal.asset.pendingCharacter", locale)
                ) : (
                  t("dramaInternal.asset.pending", locale)
                )
              ) : status.state === "running" ? (
                t("dramaInternal.asset.generating", locale)
              ) : status.state === "analyzing" ? (
                t("dramaInternal.asset.analyzing", locale)
              ) : status.state === "uploading" ? (
                <span className="drama-cover-progress">
                  {t("dramaInternal.asset.uploading", locale).replace(
                    "{percent}",
                    String(status.progress),
                  )}
                </span>
              ) : status.upload ? (
                t("dramaInternal.asset.uploadFailed", locale)
              ) : (
                t("dramaInternal.asset.generationFailed", locale)
              )}
              {status.state === "error" && (
                <small>
                  {status.message?.slice(0, 24) || t("dramaInternal.asset.retryHint", locale)}
                </small>
              )}
            </div>
          </div>
        )}
        {!multi && (fillable || replaceable) && (
          <div className="drama-asset-fill-anchor">
            <div className="drama-asset-fill">
              <button type="button" onClick={() => editor.fill(node, "upload")}>
                <Upload size={14} />
                {replaceable ? "上传替换" : t("dramaInternal.asset.upload", locale)}
              </button>
              <i />
              <button type="button" onClick={() => editor.fill(node, "library")}>
                <FolderOpen size={14} />
                {replaceable ? "素材库替换" : t("dramaInternal.asset.library", locale)}
              </button>
            </div>
          </div>
        )}
        {multi && toggle && (
          <button
            type="button"
            className="drama-asset-check"
            aria-pressed={checked}
            aria-label={
              checked
                ? t("dramaInternal.asset.deselect", locale)
                : t("dramaInternal.asset.select", locale)
            }
            onClick={toggle}
          >
            <span>{checked && <Check size={14} />}</span>
          </button>
        )}
        {!multi && (
          <button
            type="button"
            title={t("dramaInternal.asset.openCanvas", locale)}
            aria-label={t("dramaInternal.asset.openCanvasItem", locale).replace(
              "{name}",
              () => name,
            )}
            onClick={open}
          />
        )}
      </motion.div>
      <div className="drama-asset-title">
        <div className="drama-asset-caption">
          {name}
          {look && <span> · {look}</span>}
        </div>
        {!uploaded && ["character", "scene", "prop"].includes(type) && (
          <button
            type="button"
            aria-label={t("dramaInternal.asset.editPromptItem", locale).replace(
              "{name}",
              () => name,
            )}
            title={t("dramaInternal.asset.promptSettings", locale)}
            onClick={edit}
          >
            <PencilLine size={14} />
          </button>
        )}
        {data.outputs &&
          data.outputs.length > 1 &&
          !multi &&
          (type === "scene" || type === "prop") && (
            <button
              type="button"
              aria-label={`查看 ${name} 的历史版本`}
              title="历史版本"
              onClick={() => editor.history(node.id)}
            >
              <History size={14} />
            </button>
          )}
        {data.character && (
          <button
            type="button"
            aria-label={t("dramaInternal.asset.editCharacterItem", locale).replace(
              "{name}",
              () => name,
            )}
            title={t("dramaInternal.asset.characterSettings", locale)}
            onClick={() => editor.character(node.id)}
          >
            <AudioLines size={14} />
          </button>
        )}
        {askAssistant && !multi && (
          <button
            type="button"
            aria-label={t("dramaInternal.asset.askAssistant", locale).replace("{name}", () => name)}
            title={t("dramaInternal.asset.askAssistantTitle", locale)}
            onClick={askAssistant}
          >
            <Sparkles size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="drama-asset-badges">
        {typeof filingAsset?.metadata.filingHumanName === "string" ? (
          <span title={t("dramaInternal.asset.filingAdded", locale)}>
            {t("dramaInternal.asset.filingHuman", locale)} · {filingAsset.metadata.filingHumanName}
          </span>
        ) : (
          filingAsset?.metadata.filingEnabled === true &&
          !multi &&
          editor.enroll && (
            <button type="button" onClick={() => editor.enroll?.(filingAsset)}>
              {t("dramaInternal.asset.addToFiling", locale)}
            </button>
          )
        )}
        {data.character?.voice && (
          <AudioLines size={12} aria-label={t("dramaInternal.asset.voiceSet", locale)} />
        )}
        {numbers?.length ? (
          numbers.map((no) => <i key={no}>{no}</i>)
        ) : (
          <span className={numbers ? "drama-cover-all" : "drama-cover-none"}>
            {episodeLabel(numbers, locale)}
          </span>
        )}
      </div>
    </motion.li>
  );
}

export function StageAssets({
  saved,
  openBreakdown,
  doc,
  ep,
  editor,
  handle,
  askAssistant,
  enterCanvas,
}: {
  doc: DramaDocument;
  ep: number;
  editor: DramaAssetEditor;
  handle: string;
  saved: (doc: DramaDocument) => void;
  openBreakdown: () => void;
  askAssistant?: (id: string) => void;
  enterCanvas: () => void;
}) {
  const locale = useLocale();
  const blocked = localizedDramaBusyReason(doc, locale) || breakdownBlocked(doc, locale);
  const [view, setView] = useState<"list" | "canvas">("list"),
    [type, setType] = useState<AssetType>("character"),
    [query, setQuery] = useState(""),
    [pending, setPending] = useState(""),
    [editing, setEditing] = useState("");
  const items = useMemo(
    () =>
      editor.graph.nodes.flatMap((node) =>
        node.type === "creative" && !node.data.director && !dramaBoardMeta(node.data)
          ? [assetItem(node)]
          : [],
      ),
    [editor.graph.nodes],
  );
  const filtered = items.filter(
    (item) => !ep || (item.numbers && (!item.numbers.length || item.numbers.includes(ep))),
  );
  const visible = filtered.filter((item) => item.type === type);
  const [fileOver, setFileOver] = useState(false);
  const [repairBusy, setRepairBusy] = useState(false);
  const [repairError, setRepairError] = useState("");
  const [repairQuote, setRepairQuote] = useState<{
    key: string;
    estimate: number;
    operationId: string;
  }>();
  const blank = new Set(
    items
      .filter((item) => dramaAssetMeta(item.node.data) && !item.node.data.text?.trim())
      .map((item) => item.node.id),
  );
  const jobs = (doc.jobs ?? []).filter(
    (job) => (job.episode_order ?? 0) === (doc.episode_order ?? 0),
  );
  const repair = jobs.find(
    (job) =>
      job.step === "breakdown" &&
      (!ep || job.episodes.includes(ep)) &&
      pendingDramaPromptIds(
        [job, ...jobs.filter((other) => other.step === "asset_prompts")],
        job.episodes,
        blank,
      ).length,
  );
  const missing = repair ? pendingDramaPromptIds(jobs, repair.episodes, blank) : [];
  const repairKey = JSON.stringify([repair?.id, missing, doc.episode_order]);
  async function repairMissing() {
    if (!repair || repairBusy) return;
    setRepairBusy(true);
    setRepairError("");
    try {
      if (!(await editor.save())) throw Error(t("dramaInternal.asset.canvasNotSaved", locale));
      if (repairQuote?.key !== repairKey) {
        const quote = await window.desktop.projects.estimateDramaBreakdown({
          projectHandle: handle,
          episodes: repair.episodes,
          promptsOnly: true,
        });
        if (!quote.ok) throw Error(quote.error.message ?? quote.error.code);
        setRepairQuote({ key: repairKey, estimate: quote.value, operationId: crypto.randomUUID() });
        return;
      }
      const result = await window.desktop.projects.drama({
        projectHandle: handle,
        repairPrompts: {
          episodes: repair.episodes,
          episodeOrder: doc.episode_order,
          estimate: repairQuote.estimate,
          operationId: repairQuote.operationId,
        },
      });
      if (!result.ok) throw Error(result.error.message ?? result.error.code);
      if (result.value) saved(result.value);
      setRepairQuote(undefined);
    } catch (error) {
      setRepairQuote(undefined);
      setRepairError(
        error instanceof Error ? error.message : t("dramaInternal.asset.repairFailed", locale),
      );
    } finally {
      setRepairBusy(false);
    }
  }
  const analyzing = !!doc.jobs?.some(
    (job) =>
      (job.step === "asset_prompts" || job.step === "breakdown") &&
      (job.status === "queued" || job.status === "running"),
  );
  const selected = items.find((item) => item.node.id === editor.selected);
  const [multi, setMulti] = useState(false),
    [checked, setChecked] = useState<Set<string>>(() => new Set());
  const clear = useCallback(() => {
    setMulti(false);
    setChecked(new Set());
  }, []);
  const candidates = items.filter((item) => {
    if (
      item.type !== type ||
      !["character", "scene", "prop"].includes(type) ||
      item.numbers === null
    )
      return false;
    const data = item.node.data;
    return (
      !data.uploaded &&
      (!data.character || characterShowsGenerator(data)) &&
      ["idle", "error", "done"].includes(assetState(editor, item.node, analyzing).state)
    );
  });
  const pendingCards = candidates.filter(
    (item) => assetState(editor, item.node, analyzing).state !== "done",
  );
  const selectedItems = candidates.filter((item) => checked.has(item.node.id));
  const visibleIds = new Set(visible.map((item) => item.node.id));
  const selectable = new Set(
    candidates.map((item) => item.node.id).filter((id) => visibleIds.has(id)),
  );
  const marquee = useAssetMarquee(
    selectable,
    checked,
    (next) => {
      if (next.size) setMulti(true);
      setChecked(next);
    },
    clear,
  );
  const estimate = selectedItems.reduce((sum, item) => sum + editor.estimate(item.node), 0);
  const run = (voice: boolean) => {
    const ids = selectedItems.map((item) => item.node.id);
    clear();
    void editor.generate(ids, voice);
  };
  useEffect(() => {
    if (!multi) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector('dialog[open],[role="dialog"]'))
        clear();
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [multi, clear]);
  const library = items.filter(
    (item) =>
      (!ep || item.numbers !== null) &&
      (item.name + (item.look ?? "")).toLowerCase().includes(query.trim().toLowerCase()),
  );
  useLayoutEffect(() => {
    if (!pending || view !== "canvas") return;
    const frame = requestAnimationFrame(() => {
      if (editor.focus(pending)) setPending("");
    });
    return () => cancelAnimationFrame(frame);
  }, [view, pending, editor]);
  const showCanvas = (id = "") => {
    if (view !== "canvas") enterCanvas();
    setView("canvas");
    setPending(id);
  };
  return (
    <section
      className="drama-asset-browser"
      aria-label={t("dramaInternal.asset.listLabel", locale)}
    >
      <h2 className="sr-only">
        {t("dramaInternal.asset.managementTitle", locale)} ·{" "}
        {ep
          ? t("dramaInternal.asset.episode", locale).replace("{no}", String(ep))
          : t("dramaInternal.asset.allEpisodes", locale)}
      </h2>
      {editing && (
        <div className="canvas-workspace drama-asset-prompt-host">
          {editor.prompt(
            editing,
            () => setEditing(""),
            (id) => {
              setEditing("");
              showCanvas(id);
            },
          )}
        </div>
      )}
      <div className="drama-asset-bar">
        <DramaAssetViewToggle
          view={view}
          change={(next) => {
            clear();
            setQuery("");
            if (next === "canvas") showCanvas();
            else {
              setView("list");
              setPending("");
              editor.clearSelection();
            }
          }}
        />
        {view === "canvas" && selected && (
          <DramaNodeEpisodes
            key={selected.node.id}
            node={selected.node}
            episodes={doc.episodes}
            change={(patch) => editor.classify(selected.node.id, patch)}
          />
        )}
        <span className="drama-asset-bar-spacer" />
        {!!missing.length && !analyzing && (
          <button
            className="drama-generate-all"
            type="button"
            disabled={repairBusy}
            onClick={repairMissing}
          >
            {repairQuote?.key === repairKey
              ? t("dramaInternal.asset.confirmRepair", locale).replace(
                  "{credits}",
                  String(repairQuote.estimate),
                )
              : t("dramaInternal.asset.continueRepair", locale).replace(
                  "{count}",
                  String(missing.length),
                )}
          </button>
        )}
        {repairError && <DramaNotice tone="error">{repairError}</DramaNotice>}
        <BreakdownProgress
          doc={doc}
          cancel={async (id) => {
            const result = await window.desktop.projects.drama({
              projectHandle: handle,
              cancelBreakdown: id,
            });
            if (!result.ok) throw Error(result.error.message ?? result.error.code);
            if (result.value) saved(result.value);
          }}
        />
        <div className="drama-asset-generate-slot">
          {view === "list" && !multi && pendingCards.length > 0 && (
            <button
              type="button"
              className="drama-generate-all"
              onClick={() => {
                setMulti(true);
                setChecked(new Set(pendingCards.map((item) => item.node.id)));
              }}
            >
              {t("dramaInternal.asset.generateAll", locale)}
            </button>
          )}
        </div>
        <button
          className="drama-generate-all"
          type="button"
          disabled={!!blocked}
          title={blocked ?? t("dramaInternal.asset.breakdownHint", locale)}
          onClick={openBreakdown}
        >
          {t("dramaInternal.asset.breakdown", locale)}
        </button>
      </div>
      {view === "canvas" ? (
        <div className="drama-asset-surface">
          <div className="drama-canvas-slot" ref={editor.mount} />
          <aside
            aria-label={t("dramaInternal.asset.canvasLocator", locale)}
            className="drama-asset-float"
          >
            <div className="drama-asset-float-heading">
              <strong>{t("dramaInternal.asset.library", locale)}</strong>
              <span>{items.length}</span>
            </div>
            <label>
              <Search size={14} />
              <input
                aria-label={t("dramaInternal.asset.search", locale)}
                placeholder={t("dramaInternal.asset.search", locale)}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            {keys.map((key) => {
              const group = library.filter((item) => item.type === key);
              return (
                group.length > 0 && (
                  <div key={key}>
                    <small>
                      {t(types[key], locale)} {group.length}
                    </small>
                    {group.map((item) => (
                      <button
                        type="button"
                        key={item.node.id}
                        onClick={() => setPending(item.node.id)}
                      >
                        {item.name}
                        {item.look && ` · ${item.look}`}
                        {assetState(editor, item.node, analyzing).state !== "done" && (
                          <span className="drama-cover-missing">
                            {t("dramaInternal.asset.missingImage", locale)}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )
              );
            })}
            {editor.ready && !library.length && query.trim() && (
              <DramaEmptyState
                compact
                icon={<Search size={18} />}
                title={t("dramaInternal.asset.noMatch", locale)}
                description={t("dramaInternal.asset.noMatchHint", locale)}
              />
            )}
          </aside>
        </div>
      ) : (
        <>
          <div role="tablist" aria-label={t("dramaInternal.asset.types", locale)}>
            {keys.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={type === key}
                onClick={() => {
                  setType(key);
                  clear();
                }}
              >
                {t(types[key], locale)}{" "}
                <small>{filtered.filter((item) => item.type === key).length}</small>
              </button>
            ))}
          </div>
          {!editor.ready ? (
            <DramaWorkspaceState
              kind="loading"
              title={t("dramaInternal.asset.loading", locale)}
              description={t("dramaInternal.asset.loadingHint", locale)}
            />
          ) : (
            <div className="drama-asset-drop-scroll">
              {/* biome-ignore lint/a11y/noStaticElementInteractions: File drops and marquee selection supplement the asset picker and selection controls. */}
              <div
                className="drama-asset-drop-zone"
                {...marquee.handlers}
                data-selecting={marquee.box ? true : undefined}
                data-batch={selectedItems.length ? true : undefined}
                onDragOver={(event) => {
                  if (!event.dataTransfer.types.includes("Files")) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = type === "text" ? "none" : "copy";
                  setFileOver(type !== "text");
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                    setFileOver(false);
                }}
                onDrop={(event) => {
                  setFileOver(false);
                  if (!event.dataTransfer.types.includes("Files")) return;
                  event.preventDefault();
                  const files = Array.from(event.dataTransfer.files);
                  if (type === "text" || !files.length) return;
                  const targetId = (event.target as Element)
                    .closest("[data-asset-id]")
                    ?.getAttribute("data-asset-id");
                  const node =
                    files.length === 1
                      ? visible.find((item) => item.node.id === targetId)?.node
                      : undefined;
                  editor.drop(
                    type,
                    ep,
                    files,
                    node && canReceiveFile(node.data, assetState(editor, node, analyzing).state)
                      ? node
                      : undefined,
                  );
                }}
              >
                <ul>
                  {visible.map((item, index) => (
                    <AssetCard
                      key={item.node.id}
                      index={index}
                      item={item}
                      analyzing={analyzing}
                      editor={editor}
                      multi={multi}
                      checked={checked.has(item.node.id)}
                      toggle={
                        selectable.has(item.node.id)
                          ? () => {
                              const next = new Set(checked);
                              if (!next.delete(item.node.id)) next.add(item.node.id);
                              if (next.size) setChecked(next);
                              else clear();
                            }
                          : undefined
                      }
                      handle={handle}
                      askAssistant={
                        askAssistant && dramaAssetMeta(item.node.data)
                          ? () => askAssistant(item.node.id)
                          : undefined
                      }
                      edit={() => setEditing(item.node.id)}
                      open={() => showCanvas(item.node.id)}
                    />
                  ))}
                  <li>
                    <button
                      type="button"
                      className="drama-asset-add"
                      disabled={!editor.canCreate}
                      onClick={() => editor.create(type, ep)}
                    >
                      <Plus size={20} />
                      {type === "character"
                        ? t("dramaInternal.asset.importCharacter", locale)
                        : t("dramaInternal.asset.createType", locale).replace(
                            "{type}",
                            t(types[type], locale),
                          )}
                      <span>
                        {ep
                          ? t("dramaInternal.asset.appearsInEpisode", locale).replace(
                              "{no}",
                              String(ep),
                            )
                          : t("dramaInternal.asset.appearsAll", locale)}
                      </span>
                    </button>
                  </li>
                </ul>
                {fileOver && type !== "text" && <AssetFileOverlay />}
                {marquee.box && (
                  <div aria-hidden className="drama-asset-marquee" style={marquee.box} />
                )}
              </div>
            </div>
          )}
        </>
      )}
      {multi && selectedItems.length > 0 && (
        <AssetBatchToolbar
          count={selectedItems.length}
          character={type === "character"}
          estimate={estimate}
          voiceEstimate={estimate + selectedItems.length * editor.voiceUnit}
          busy={editor.batching}
          run={run}
          cancel={clear}
          selectAll={
            selectedItems.length < selectable.size
              ? () => setChecked(new Set([...checked, ...selectable]))
              : undefined
          }
        />
      )}
    </section>
  );
}
