import type {
  AppLocale,
  DramaDocument,
  DramaImageParams,
  DramaSourcePreview,
  DramaStartRatio,
  PluginView,
  ProviderView,
  RecentProject,
} from "@link-studio/core";
import {
  canvasAgentMediaModels,
  defaultDramaStyle,
  dramaAgentModels,
  dramaAssetMeta,
  dramaAssetSlots,
  dramaImageFields,
  dramaVideoModelIssue,
  episodeScriptPhase,
  requirePresent,
  settleDramaImageParams,
} from "@link-studio/core";
import { ArrowUp, Clapperboard, FileText, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAssistantAction } from "../assistant/use-assistant-session";
import { t, useLocale } from "../i18n";
import { keyedItems } from "../occurrence-keys";
import { settingsError } from "../settings/settings-page";
import { DramaStartModel } from "./drama-start-model";
import { DramaStartParams } from "./drama-start-params";
import { emptyStartImages, loadDramaStartPrefs, saveDramaStartPrefs } from "./drama-start-prefs";
import { PromptEditor, PromptRows, useStartPrompts } from "./drama-start-prompts";
import { DramaStartStyle, FieldMenu } from "./drama-start-style";
import "./drama-studio.css";
import { type DramaAssetEditor, DramaAssetViewToggle, StageAssets } from "./drama-asset-browser";
import { DramaAssistant } from "./drama-assistant";
import type { AutosaveStatus } from "./drama-autosave";
import { appendStudioClip, DramaClipRow } from "./drama-clip-row";
import { DramaContinueDialog } from "./drama-continue-dialog";
import { EpisodePaper } from "./drama-episode-paper";
import { type DramaPage, EpisodeRail } from "./drama-episode-rail";
import { DramaGenerateButton } from "./drama-generate-button";
import { DramaProjectSettings } from "./drama-project-settings";
import { DramaReadingRoom, DramaWorkspaceHeader, type PlanningAction } from "./drama-reading-room";
import { DramaFlushers, DramaSaveStatus } from "./drama-save-status";
import { DramaScriptNext, scriptNextStep } from "./drama-script-next";
import { DramaScriptsDialog } from "./drama-scripts-dialog";
import { DramaSegmentHeading } from "./drama-segment-heading";
import { editorAttempt } from "./drama-segment-status";
import { DramaSegmentVideo, useStudioAdaptations } from "./drama-segment-video";
import { StageOverview, stageHints, useStageCanvas } from "./drama-stage-areas";
import { DramaStageTabs } from "./drama-stage-tabs";
import { DramaStoryboardBatch } from "./drama-storyboard-batch";
import { StudioLibrary } from "./drama-studio-library";
import { StudioPanels } from "./drama-studio-panels";
import {
  DramaEmptyState,
  DramaNotice,
  DramaTaskStatusStack,
  DramaWorkspaceState,
} from "./drama-studio-status";
import "./drama-reading-room.css";
import { DramaFinalArea } from "./drama-final-area";
import { DramaScriptLayout } from "./drama-script-layout";
import { DramaStoryboardGate, studioVideoSelection } from "./drama-storyboard-gate";
import { DramaStudioGate, studioPrerequisite } from "./drama-studio-gate";
import { StudioSegmentSeconds } from "./drama-studio-seconds";
import { StudioVideoModel } from "./drama-studio-video-model";
import "./drama-production-pages.css";
import { type Stage, stages, useDramaNav } from "./drama-workspace-nav";

function sourceSignals(signals: string, locale: AppLocale) {
  const match = /找到 (\d+) 个分集标记、(\d+) 个章节标题、(\d+) 个场次头；对白行占 (\d+)%$/u.exec(
    signals,
  );
  if (!match) return signals;
  const [, episodes, chapters, scenes, percent] = match;
  const rules = t("dramaInternal.studio.signalsRules", locale)
    .replace("{episodes}", episodes ?? "")
    .replace("{chapters}", chapters ?? "")
    .replace("{scenes}", scenes ?? "")
    .replace("{percent}", percent ?? "");
  const guess = /^AI 判断为(剧本|小说)(?:（([\s\S]*)）)?；规则统计：/u.exec(signals);
  if (!guess) return rules;
  return t("dramaInternal.studio.signalsAi", locale)
    .replace(
      "{kind}",
      t(guess[1] === "剧本" ? "dramaInternal.studio.script" : "dramaInternal.studio.novel", locale),
    )
    .replace("{rules}", () => rules)
    .replace("{reason}", () =>
      guess[2]
        ? t("dramaInternal.studio.signalsAiReason", locale).replace(
            "{reason}",
            () => guess[2] ?? "",
          )
        : "",
    );
}

function sourceIssue(
  { kind, count, message }: DramaSourcePreview["issues"][number],
  locale: AppLocale,
) {
  switch (kind) {
    case "noise_removed":
      return t("dramaInternal.studio.issueNoiseRemoved", locale).replace("{count}", String(count));
    case "empty":
      return t("dramaInternal.studio.issueEmpty", locale);
    case "duplicate":
      return t("dramaInternal.studio.issueDuplicate", locale).replace("{title}", () =>
        message.replace(/^连续重复标题：/u, ""),
      );
    case "split_long":
      return t("dramaInternal.studio.issueSplitLong", locale).replace("{title}", () =>
        message.replace(/^超长章节已按段落拆分：/u, ""),
      );
    case "episode_too_long":
      return t("dramaInternal.studio.issueEpisodeTooLong", locale).replace("{title}", () =>
        message.replace(/超过 4 万字$/u, ""),
      );
  }
}

export function DramaStudio({
  projectTabs,
  activeRecentId,
  flushBeforeClose,
  navigateProject,
  projectHandle,
  projectId,
  withAssistant,
  toggleAssistant,
  providers,
  loadingModels,
  refreshModels,
  toggleTheme,
  plugins,
  assetEditor,
  returnLabel,
  close,
  makeIndependentCanvas,
}: {
  projectTabs?: RecentProject[];
  activeRecentId?: string;
  flushBeforeClose: React.RefObject<(() => Promise<boolean>) | null>;
  navigateProject?: (entry: RecentProject, remove: boolean) => Promise<void>;
  projectHandle: string;
  projectId: string;
  withAssistant: boolean;
  toggleAssistant?: () => void;
  providers: ProviderView[];
  loadingModels: boolean;
  refreshModels?: () => void;
  toggleTheme?: () => void;
  plugins: PluginView[];
  assetEditor: DramaAssetEditor;
  returnLabel: string;
  close: () => void;
  makeIndependentCanvas?: () => void;
}) {
  const locale = useLocale();
  const [doc, setDoc] = useState<DramaDocument | null>();
  const switching = useRef(false);
  async function visitTab(entry: RecentProject, remove: boolean) {
    if (switching.current || !navigateProject) return;
    switching.current = true;
    try {
      if ((!remove || entry.recentEntryId === activeRecentId) && !(await flushNavigation())) return;
      await navigateProject(entry, remove);
    } finally {
      switching.current = false;
    }
  }
  const acceptDocument = (next: DramaDocument) =>
    setDoc((current) => (current && current.revision > next.revision ? current : next));
  const [statuses, setStatuses] = useState<Record<string, AutosaveStatus>>({});
  const reportSave = useCallback(
    (id: string, status?: AutosaveStatus) =>
      setStatuses((previous) => {
        if (previous[id] === status) return previous;
        const next = { ...previous };
        if (status) next[id] = status;
        else delete next[id];
        return next;
      }),
    [],
  );
  const saveStates = Object.values(statuses);
  const saveStatus = saveStates.includes("conflict")
    ? "conflict"
    : saveStates.includes("error")
      ? "error"
      : saveStates.includes("saving")
        ? "saving"
        : saveStates.includes("dirty")
          ? "dirty"
          : "saved";
  const flushPaper = useRef<(() => Promise<void>) | null>(null);
  const [writers] = useState(() => new Set<() => Promise<void>>());
  const nav = useDramaNav(doc, projectId),
    { stage } = nav,
    page = nav.paper ?? nav.ep,
    [notice, setNotice] = useState("");
  const canvas = useStageCanvas(projectHandle, doc, assetEditor.canvasRevision);
  const blankAssetPrompts = useMemo(
    () =>
      assetEditor.ready
        ? new Set(
            assetEditor.graph.nodes.flatMap((node) =>
              node.type === "creative" && dramaAssetMeta(node.data) && !node.data.text?.trim()
                ? [node.id]
                : [],
            ),
          )
        : undefined,
    [assetEditor.ready, assetEditor.graph.nodes],
  );
  const extractingEpisodes =
    doc?.jobs
      ?.filter(
        (job) => job.step === "breakdown" && (job.status === "queued" || job.status === "running"),
      )
      .flatMap((job) => job.episodes) ?? [];
  const activeEpisode =
    typeof page === "number" ? doc?.episodes.find((item) => item.episode_no === page) : undefined;
  const scriptJob =
    activeEpisode && doc?.jobs?.find((job) => episodeScriptPhase(job, activeEpisode.episode_no));
  const prerequisite = stage === "studio" && doc ? studioPrerequisite(doc, activeEpisode) : null;
  const storyboardGate =
    stage === "studio" &&
    activeEpisode &&
    (activeEpisode.storyboard_status === "generating" ||
      (activeEpisode.locked &&
        activeEpisode.storyboard_status !== "ready" &&
        !doc?.segments?.some((segment) => segment.episode_no === activeEpisode.episode_no)));
  const [videoSegment, setVideoSegment] = useState("");
  const [assistantAsset, setAssistantAsset] = useState<{ id: string; selection: number }>();
  const [batchHost, setBatchHost] = useState<HTMLSpanElement | null>(null);
  const studioAdaptations = useStudioAdaptations();
  const [generateHost, setGenerateHost] = useState<HTMLDivElement | null>(null);
  const [editorHost, setEditorHost] = useState<HTMLElement | null>(null);
  const [previewHost, setPreviewHost] = useState<HTMLElement | null>(null);
  const productionKey =
    stage === "studio" && activeEpisode && !prerequisite && !storyboardGate
      ? `${projectHandle}:${doc?.episode_order ?? 0}:${activeEpisode.episode_no}`
      : "";
  const [studioFace, setStudioFace] = useState<{ key: string; canvas: boolean; target?: string }>();
  const showStudioCanvas =
    !!productionKey && studioFace?.key === productionKey && studioFace.canvas;
  const openStudioCanvas = (target?: string) =>
    setStudioFace({ key: productionKey, canvas: true, target });
  useEffect(() => {
    setStudioFace(undefined);
  }, [productionKey]);
  useEffect(() => {
    const target = studioFace?.target;
    if (!target || !showStudioCanvas) return;
    const frame = requestAnimationFrame(() => {
      if (assetEditor.focus(target))
        setStudioFace((previous) =>
          previous?.target === target ? { ...previous, target: undefined } : previous,
        );
      else if (assetEditor.ready && !assetEditor.graph.nodes.some((node) => node.id === target)) {
        setStudioFace(undefined);
        setNotice(t("dramaInternal.studio.boardRemoved", locale));
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [studioFace, showStudioCanvas, assetEditor, locale]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [scriptSelection, setScriptSelection] = useState<number[]>();
  const [breakdownSelection, setBreakdownSelection] = useState<number[]>();
  const setBreakdownOpen = (open: boolean) => setBreakdownSelection(open ? [] : undefined);
  const [batchOpen, setBatchOpen] = useState(false);
  const [continueOpen, setContinueOpen] = useState(false);
  const mediaModels = canvasAgentMediaModels({ providers, plugins });
  const imageModels = mediaModels
    .filter((entry) => entry.kind === "image")
    .map((entry) => entry.provider);
  const videoModels = mediaModels
    .filter((entry) => entry.kind === "video")
    .map((entry) => entry.provider);
  const preferenceKey = `drama-studio:${projectId}:video-model`;
  const boardPreference = `drama-studio:${projectId}:board-off`;
  const [boardOff, setBoardOff] = useState(() => {
    try {
      return localStorage.getItem(boardPreference) === "true";
    } catch {
      return false;
    }
  });
  function changeBoardReference(off: boolean) {
    setBoardOff(off);
    try {
      localStorage.setItem(boardPreference, String(off));
    } catch {}
  }
  const [providerId, setProviderId] = useState(() => {
    try {
      return localStorage.getItem(preferenceKey) ?? "";
    } catch {
      return "";
    }
  });
  function pickProvider(id: string) {
    setProviderId(id);
    try {
      localStorage.setItem(preferenceKey, id);
    } catch {}
  }
  const resolutionKey = `drama-studio:${projectId}:resolution`;
  const [resolution, setResolution] = useState(() => {
    try {
      return localStorage.getItem(resolutionKey) ?? "";
    } catch {
      return "";
    }
  });
  function pickResolution(value: string) {
    setResolution(value);
    try {
      localStorage.setItem(resolutionKey, value);
    } catch {}
  }
  const { model: studioModel, options } = studioVideoSelection(
    providerId,
    doc?.video_model,
    videoModels,
    plugins,
  );
  const modelLimit =
    options?.durationRange?.max ??
    (options?.durations.length ? Math.max(...options.durations) : 15);
  const field =
    options && !options.hiddenParameters.includes("resolution") && options.resolutions.length
      ? {
          label: options.parameterLabels.resolution || t("dramaInternal.studio.resolution", locale),
          choices: options.resolutions,
          defaultValue: studioModel?.config?.params?.resolution?.default,
        }
      : undefined;
  const storyboardAudios = options?.references.audio ?? 0;
  const storyboardLimit = Math.min(60, Math.max(4, Math.floor(modelLimit)));
  const episodeSegments = useMemo(
    () => doc?.segments?.filter((entry) => entry.episode_no === activeEpisode?.episode_no),
    [doc?.segments, activeEpisode?.episode_no],
  );
  const selectedSegment =
    episodeSegments?.find((entry) => entry.id === videoSegment) ??
    episodeSegments?.find((entry) => entry.seq === 0) ??
    episodeSegments?.[0];
  const selectedAssistantAsset =
    stage === "assets" || showStudioCanvas
      ? assetEditor.graph.nodes.find(
          (node) => node.id === (assistantAsset?.id || assetEditor.selected),
        )
      : undefined;
  const assistantAssetMeta =
    selectedAssistantAsset?.type === "creative" && dramaAssetMeta(selectedAssistantAsset.data);
  const attempt =
    selectedSegment &&
    editorAttempt(
      selectedSegment,
      assetEditor.jobs.get(`seg:${selectedSegment.id}`) ?? [],
      assetEditor.assets,
    );
  const videoIssues = new Map(
    videoModels.map((model) => {
      const issue = dramaVideoModelIssue(model, plugins);
      return [
        model.id,
        issue === "不支持参考图，片段里的 @ 资产会失效"
          ? t("dramaInternal.videoModel.noReferences", locale)
          : issue === "只支持文生视频，没有图生 / 参考图方式"
            ? t("dramaInternal.videoModel.textOnly", locale)
            : issue,
      ];
    }),
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const openSetup = useRef<HTMLButtonElement>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const prompts = useStartPrompts(setupOpen);
  const [sourceTab, setSourceTab] = useState<"file" | "paste">("file");
  const [paste, setPaste] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [draggingFile, setDraggingFile] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const filename = sourceTab === "file" ? (file?.name ?? "") : "source.txt";
  const title =
    filename.replace(/\.[^.]*$/u, "").trim() || t("dramaInternal.studio.untitled", locale);
  const pasteProblem =
    sourceTab !== "paste" || !paste
      ? ""
      : !paste.trim()
        ? t("dramaInternal.studio.pasteEmpty", locale)
        : paste.length > 5_000_000
          ? t("dramaInternal.studio.pasteTooLong", locale)
          : "";
  function selectFile(picked: File) {
    const problem = /\.pdf$/iu.test(picked.name)
      ? t("dramaInternal.studio.pdfUnsupported", locale)
      : !/\.(txt|md|docx)$/iu.test(picked.name)
        ? t("dramaInternal.studio.fileFormat", locale)
        : picked.size > 32 * 1024 * 1024
          ? t("dramaInternal.studio.fileTooLarge", locale)
          : "";
    changeSource(() => setFile(problem ? null : picked));
    setSourceProblem(problem);
  }
  const [seconds, setSeconds] = useState("60");
  const [ratio, setRatio] = useState<DramaStartRatio>("9:16");
  const [textModel, setTextModel] = useState("");
  const [videoPick, setVideoPick] = useState("");
  const [genre, setGenre] = useState("");
  const [styleKey, setStyleKey] = useState(defaultDramaStyle);
  const [styleCustom, setStyleCustom] = useState("");
  const videoModel = videoIssues.get(videoPick) === "" ? videoPick : "";
  const [preflight, setPreflight] = useState<DramaSourcePreview>();
  const [sourceKind, setSourceKind] = useState<"script" | "novel">();
  const [rangeEnd, setRangeEnd] = useState(0);
  const [imagePicks, setImagePicks] = useState(emptyStartImages);
  const [paramPicks, setParamPicks] = useState<DramaImageParams>({});
  const liveImage = (id: string) => (imageModels.some((model) => model.id === id) ? id : "");
  const startImages = {
    character: liveImage(imagePicks.character),
    scene: liveImage(imagePicks.scene),
    prop: liveImage(imagePicks.prop),
  };
  const imageRows = dramaAssetSlots.map((slot) => {
    const model = imageModels.find((item) => item.id === startImages[slot]) ?? imageModels[0];
    const fields = dramaImageFields(model, plugins);
    return {
      slot,
      label: {
        character: t("dramaInternal.studio.character", locale),
        scene: t("dramaInternal.studio.scene", locale),
        prop: t("dramaInternal.studio.prop", locale),
      }[slot],
      fields,
      params: settleDramaImageParams(fields, slot, paramPicks[slot]),
    };
  });
  const [sourceProblem, setSourceProblem] = useState("");
  const textModels = dramaAgentModels(providers);
  const sourceToken = preflight?.sourceToken;
  function changeSource(update: () => void) {
    setPreflight(undefined);
    setSourceProblem("");
    update();
  }
  const previewKey = JSON.stringify([
    projectHandle,
    sourceToken,
    seconds,
    textModel,
    sourceKind,
    rangeEnd,
  ]);
  const initialPreviewKey = JSON.stringify([
    projectHandle,
    sourceToken,
    "60",
    "",
    preflight?.kindGuess === "script" ? "script" : "novel",
    0,
  ]);
  const [preview, setPreview] = useState<{
    key: string;
    value?: DramaSourcePreview;
    error?: string;
    code?: string;
  }>();
  const matchesInitial = !!preflight && previewKey === initialPreviewKey;
  const currentPreview = matchesInitial
    ? { value: preflight, error: preflight?.estimateProblem, code: undefined }
    : preview?.key === previewKey
      ? preview
      : undefined;
  const sourceUnits = currentPreview?.value ?? preview?.value ?? preflight;
  const modelBlocked = currentPreview?.code === "DRAMA_CONTEXT";
  const startBlock = !textModels.length
    ? t("dramaInternal.studio.agentRequired", locale)
    : !sourceKind
      ? t("dramaInternal.studio.kindRequired", locale)
      : !styleKey
        ? t("dramaInternal.studio.styleRequired", locale)
        : modelBlocked
          ? t("dramaInternal.studio.contextBlocked", locale)
          : undefined;
  const [creditsBefore, creditsAfter] = t("dramaInternal.studio.creditEstimate", locale).split(
    "{credits}",
  );
  const previousEstimate = sourceUnits;
  const planning = previousEstimate?.planning;
  const countLabel =
    previousEstimate?.exactEpisodes?.toLocaleString(locale) ??
    (planning &&
      `${planning.episodeMin.toLocaleString(locale)}${planning.episodeMax === planning.episodeMin ? "" : `–${planning.episodeMax.toLocaleString(locale)}`}`);
  const unitWord =
    (
      {
        chapter: t("dramaInternal.studio.chapter", locale),
        episode: t("dramaInternal.studio.episodeUnit", locale),
        scene: t("dramaInternal.studio.sceneUnit", locale),
      } as Record<string, string>
    )[sourceUnits?.kind ?? ""] ?? t("dramaInternal.studio.sectionUnit", locale);
  const hasCurrentPreview = !!currentPreview;
  useEffect(() => {
    if (
      !setupOpen ||
      !sourceKind ||
      !sourceToken ||
      hasCurrentPreview ||
      !Number.isInteger(Number(seconds)) ||
      Number(seconds) < 30 ||
      Number(seconds) > 180
    )
      return;
    let live = true;
    const timer = window.setTimeout(async () => {
      try {
        const result = await window.desktop.projects.previewDramaSource({
          projectHandle,
          sourceToken,
          textModel,
          sourceKind,
          rangeEnd,
          episodeSeconds: Number(seconds),
        });
        if (live)
          setPreview((previous) =>
            result.ok
              ? { key: previewKey, value: result.value }
              : {
                  key: previewKey,
                  value: previous?.value,
                  code: result.error.code,
                  error: result.error.message ?? settingsError(result.error.code),
                },
          );
      } catch {
        if (live)
          setPreview((previous) => ({
            key: previewKey,
            value: previous?.value,
            error: t("dramaInternal.studio.estimateFailed", locale),
          }));
      }
    }, 300);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [
    setupOpen,
    hasCurrentPreview,
    projectHandle,
    sourceToken,
    seconds,
    textModel,
    sourceKind,
    rangeEnd,
    previewKey,
    locale,
  ]);
  const [error, setError] = useState("");
  const { busy, run } = useAssistantAction(setError);
  const read = useCallback(async () => {
    setError("");
    const response = await window.desktop.projects.drama({ projectHandle });
    if (response.ok)
      setDoc((current) =>
        current && response.value && current.revision > response.value.revision
          ? current
          : response.value,
      );
    else setError(response.error.code);
  }, [projectHandle]);
  useEffect(() => {
    void read();
  }, [read]);
  const hasActiveJobs =
    doc?.planning?.phase === "running" ||
    !!doc?.planning?.pending ||
    doc?.jobs?.some((job) => job.status === "queued" || job.status === "running");
  const scriptStep = doc && stage === "script" ? scriptNextStep(doc) : null;
  function openScriptAction(kind: "scripts" | "breakdown", rewrite = false) {
    void run(async () => {
      try {
        await flushPaper.current?.();
      } catch {
        setNotice(t("dramaInternal.studio.scriptNotSaved", locale));
        return;
      }
      const latest = await window.desktop.projects.drama({ projectHandle });
      if (!latest.ok || !latest.value) {
        setError(
          latest.ok
            ? t("dramaInternal.studio.missing", locale)
            : (latest.error.message ?? latest.error.code),
        );
        return;
      }
      const step = scriptNextStep(latest.value);
      setDoc(latest.value);
      if (step.blocked || (!rewrite && step.kind !== kind)) return;
      if (kind === "scripts") setScriptSelection([]);
      else setBreakdownOpen(true);
    });
  }
  const flushDrafts = useCallback(async () => {
    try {
      await flushPaper.current?.();
      for (const write of writers) await write();
      return true;
    } catch {
      setNotice(t("dramaInternal.studio.editNotSaved", locale));
      return false;
    }
  }, [writers, locale]);
  useEffect(() => {
    flushBeforeClose.current = flushDrafts;
    return () => {
      flushBeforeClose.current = null;
    };
  }, [flushBeforeClose, flushDrafts]);
  async function flushNavigation() {
    if (!(await flushDrafts())) return false;
    if (stage === "assets" || showStudioCanvas) {
      try {
        if (await assetEditor.save()) return true;
      } catch {}
      setNotice(t("dramaInternal.studio.canvasNotSaved", locale));
      return false;
    }
    return true;
  }
  async function go(target: Stage, no?: number) {
    if (!(await flushNavigation())) return;
    nav.go(target, no);
    setNotice("");
    setVideoSegment("");
    setAssistantAsset(undefined);
  }
  async function pick(next: DramaPage) {
    if (!(await flushNavigation())) return;
    nav.pick(next);
    setNotice("");
    setVideoSegment("");
    setAssistantAsset(undefined);
  }
  useEffect(() => {
    if (!doc) return;
    const keydown = (event: KeyboardEvent) => {
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.defaultPrevented ||
        (event.target as HTMLElement)?.closest(
          'input, textarea, select, [contenteditable="true"]',
        ) ||
        document.querySelector('dialog[open],[role="dialog"],[role="alertdialog"],[role="menu"]')
      )
        return;
      if (/^[1-5]$/.test(event.key))
        go(
          requirePresent(
            (Object.keys(stages) as Stage[])[Number(event.key) - 1],
            "(Object.keys(stages) as Stage[])[Number(event.key) - 1]",
          ),
        );
      if (event.key === "[" || event.key === "]") {
        const index = Math.max(
            0,
            doc.episodes.findIndex((item) => item.episode_no === nav.ep),
          ),
          next = doc.episodes[index + (event.key === "]" ? 1 : -1)];
        if (next) pick(next.episode_no);
      }
    };
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  });
  useEffect(() => {
    if (!hasActiveJobs) return;
    const timer = window.setInterval(() => {
      void read();
    }, 600);
    return () => window.clearInterval(timer);
  }, [hasActiveJobs, read]);
  async function planTask(action: PlanningAction) {
    const result = await window.desktop.projects.drama({ projectHandle, planningAction: action });
    if (!result.ok || !result.value)
      throw Error(
        result.ok
          ? t("dramaInternal.studio.missing", locale)
          : (result.error.message ?? result.error.code),
      );
    acceptDocument(result.value);
  }
  async function recoverTask(job: NonNullable<DramaDocument["jobs"]>[number]) {
    if (!(await flushNavigation())) throw Error(t("dramaInternal.studio.saveFirst", locale));
    const result = await window.desktop.projects.drama({ projectHandle });
    if (!result.ok || !result.value)
      throw Error(
        result.ok
          ? t("dramaInternal.studio.missing", locale)
          : (result.error.message ?? result.error.code),
      );
    const latest = result.value;
    acceptDocument(latest);
    if ((job.episode_order ?? 0) !== (latest.episode_order ?? 0))
      throw Error(t("dramaInternal.studio.orderChangedTask", locale));
    const episodes = latest.episodes.filter((ep) => job.episodes.includes(ep.episode_no));
    if (!episodes.length) throw Error(t("dramaInternal.studio.taskEpisodesRemoved", locale));
    const available = episodes.filter(
      (ep) => !ep.locked && !job.done_episodes?.includes(ep.episode_no),
    );
    if (job.step === "scripts" && available.length)
      setScriptSelection(available.map((ep) => ep.episode_no));
    else if (job.step === "breakdown" && available.length)
      setBreakdownSelection(available.map((ep) => ep.episode_no));
    else
      await go(
        job.step === "compose"
          ? "final"
          : job.step === "storyboard"
            ? "studio"
            : job.step === "scripts"
              ? "script"
              : "assets",
        requirePresent(episodes[0], "episodes[0]").episode_no,
      );
  }
  async function quoteTaskPrompts(job: NonNullable<DramaDocument["jobs"]>[number]) {
    if (!(await flushNavigation()) || !(await assetEditor.save()))
      throw Error(t("dramaInternal.studio.saveFirst", locale));
    if ((job.episode_order ?? 0) !== (doc?.episode_order ?? 0))
      throw Error(t("dramaInternal.studio.orderChanged", locale));
    const quote = await window.desktop.projects.estimateDramaBreakdown({
      projectHandle,
      episodes: job.episodes,
      promptsOnly: true,
    });
    if (!quote.ok) throw Error(quote.error.message ?? quote.error.code);
    const request = {
      episodes: job.episodes,
      episodeOrder: doc?.episode_order ?? 0,
      estimate: quote.value,
      operationId: crypto.randomUUID(),
    };
    return {
      estimate: quote.value,
      submit: async () => {
        const result = await window.desktop.projects.drama({
          projectHandle,
          repairPrompts: request,
        });
        if (!result.ok || !result.value)
          throw Error(
            result.ok
              ? t("dramaInternal.studio.missing", locale)
              : (result.error.message ?? result.error.code),
          );
        acceptDocument(result.value);
      },
    };
  }
  function planningAction(action: PlanningAction) {
    void run(async () => {
      await planTask(action);
    });
  }
  const planningModel = providers.find(
    (item) => item.id === (doc?.planning?.model.id ?? doc?.board_settings?.textModel),
  );
  return (
    <DramaFlushers.Provider value={writers}>
      <DramaSaveStatus.Provider value={reportSave}>
        <main className="drama-studio" aria-label={t("dramaInternal.studio.label", locale)}>
          {projectTabs && projectTabs.length > 1 && (
            <nav
              className="drama-project-tabs"
              aria-label={t("dramaInternal.studio.openProjects", locale)}
            >
              {projectTabs.map((entry) => (
                <div
                  key={entry.recentEntryId}
                  data-current={entry.recentEntryId === activeRecentId}
                >
                  <button
                    type="button"
                    aria-current={entry.recentEntryId === activeRecentId ? "page" : undefined}
                    title={entry.displayName}
                    onClick={() => void visitTab(entry, false)}
                  >
                    <Clapperboard size={13} />
                    <span>{entry.displayName}</span>
                    {entry.activity && <small>{entry.activity.label}</small>}
                  </button>
                  <button
                    type="button"
                    aria-label={t("dramaInternal.studio.closeTab", locale).replace(
                      "{title}",
                      () => entry.displayName,
                    )}
                    title={t("dramaInternal.studio.closeTabHint", locale)}
                    onClick={() => void visitTab(entry, true)}
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </nav>
          )}
          {doc ? (
            <DramaWorkspaceHeader
              doc={doc}
              controls={{
                projectId,
                saveStatus,
                access: {
                  projectHandle,
                  saved: acceptDocument,
                  flush: async () => {
                    await flushPaper.current?.();
                  },
                },
                toggleTheme,
                makeIndependentCanvas,
                assistant: toggleAssistant
                  ? { open: withAssistant, toggle: toggleAssistant }
                  : undefined,
                breakdown: () => openScriptAction("breakdown", true),
                rewriteScripts:
                  doc.planning &&
                  scriptStep?.kind === "breakdown" &&
                  !scriptStep.blocked &&
                  activeEpisode &&
                  !activeEpisode.locked
                    ? () => openScriptAction("scripts", true)
                    : undefined,
                tasks: {
                  blank: blankAssetPrompts,
                  quotePrompts: quoteTaskPrompts,
                  plan: planTask,
                  recover: recoverTask,
                  cancel: async (id) => {
                    const result = await window.desktop.projects.drama({
                      projectHandle,
                      cancelJob: id,
                    });
                    if (!result.ok || !result.value)
                      throw Error(
                        result.ok
                          ? t("dramaInternal.studio.missing", locale)
                          : (result.error.message ?? result.error.code),
                      );
                    acceptDocument(result.value);
                  },
                },
              }}
              go={go}
              model={planningModel?.config?.name ?? planningModel?.label}
              returnLabel={returnLabel}
              back={async () => {
                if (await flushNavigation()) close();
              }}
              settings={() => setSettingsOpen(true)}
              progress={() => pick("outline")}
            >
              <DramaStageTabs
                stage={stage}
                hints={stageHints(doc, canvas.snapshot?.freshBoards)}
                go={go}
              />
            </DramaWorkspaceHeader>
          ) : (
            <header className="drama-workspace-fallback-header">
              <button type="button" onClick={close}>
                {returnLabel}
              </button>
              <h1>{t("dramaInternal.studio.label", locale)}</h1>
            </header>
          )}
          {doc && settingsOpen && (
            <DramaProjectSettings
              projectHandle={projectHandle}
              document={doc}
              models={imageModels}
              onSaved={setDoc}
              onClose={() => setSettingsOpen(false)}
            />
          )}
          {doc && scriptSelection && (
            <DramaScriptsDialog
              projectHandle={projectHandle}
              doc={doc}
              initial={scriptSelection}
              saved={setDoc}
              close={() => setScriptSelection(undefined)}
            />
          )}
          {doc && activeEpisode && batchOpen && stage === "studio" && (
            <DramaStoryboardBatch
              key={`${projectHandle}:${doc.episode_order ?? 0}:${studioModel?.id}:${storyboardLimit}:${storyboardAudios}`}
              doc={doc}
              current={activeEpisode.episode_no}
              maxSeconds={storyboardLimit}
              videoModel={studioModel?.id}
              projectHandle={projectHandle}
              close={() => setBatchOpen(false)}
              started={(message) => {
                setBatchOpen(false);
                setNotice(message);
                void read();
              }}
            />
          )}
          {doc && breakdownSelection && (
            <DramaScriptsDialog
              mode="breakdown"
              projectHandle={projectHandle}
              doc={doc}
              initial={breakdownSelection}
              saved={(next) => {
                setDoc(next);
                go("assets", 0);
              }}
              close={() => setBreakdownOpen(false)}
            />
          )}
          {continueOpen && doc?.planning && doc.source && (
            <DramaContinueDialog
              projectHandle={projectHandle}
              doc={doc}
              saved={setDoc}
              close={() => setContinueOpen(false)}
            />
          )}
          {error && !setupOpen && doc !== undefined && (
            <DramaNotice tone="error">{settingsError(error)}</DramaNotice>
          )}
          {doc === undefined ? (
            error ? (
              <DramaWorkspaceState
                kind="error"
                title={t("dramaInternal.studio.loadFailed", locale)}
                description={settingsError(error)}
                action={{
                  label: t("dramaInternal.studio.retryLoad", locale),
                  onClick: () => void read(),
                }}
              />
            ) : (
              <DramaWorkspaceState
                kind="loading"
                title={t("dramaInternal.studio.loading", locale)}
                description={t("dramaInternal.studio.loadingHint", locale)}
              />
            )
          ) : doc === null ? (
            <div className="drama-source">
              <div className="drama-source-intro">
                <span className="drama-source-kicker">
                  <Clapperboard size={14} aria-hidden="true" />
                  {t("dramaInternal.studio.introLabel", locale)}
                </span>
                <h2>{t("dramaInternal.studio.introTitle", locale)}</h2>
                <p>{t("dramaInternal.studio.introHint", locale)}</p>
                <div className="drama-source-notes">
                  <span>{t("dramaInternal.studio.autoEpisodes", locale)}</span>
                  <span>{t("dramaInternal.studio.smartScenes", locale)}</span>
                  <span>{t("dramaInternal.studio.oneClickStoryboard", locale)}</span>
                </div>
              </div>
              <fieldset disabled={busy}>
                <div className="drama-source-panel-head">
                  <div>
                    <strong>{t("dramaInternal.studio.sourceTitle", locale)}</strong>
                    <small>{t("dramaInternal.studio.sourceHint", locale)}</small>
                  </div>
                  <span className="drama-source-step">01 / 03</span>
                </div>
                <fieldset data-ui-group aria-label={t("dramaInternal.studio.sourceLabel", locale)}>
                  <button
                    type="button"
                    aria-pressed={sourceTab === "file"}
                    onClick={() => sourceTab !== "file" && changeSource(() => setSourceTab("file"))}
                  >
                    {t("dramaInternal.studio.uploadSource", locale)}
                  </button>
                  <button
                    type="button"
                    aria-pressed={sourceTab === "paste"}
                    onClick={() =>
                      sourceTab !== "paste" && changeSource(() => setSourceTab("paste"))
                    }
                  >
                    {t("dramaInternal.studio.pasteLabel", locale)}
                  </button>
                </fieldset>
                {sourceTab === "file" ? (
                  <fieldset
                    data-ui-group
                    className="drama-file-drop"
                    data-dragging={draggingFile || undefined}
                    aria-label={t("dramaInternal.studio.scriptFile", locale)}
                    onDragOver={(event) => {
                      event.preventDefault();
                      if (!busy && event.dataTransfer.types.includes("Files"))
                        setDraggingFile(true);
                    }}
                    onDragLeave={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                        setDraggingFile(false);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      setDraggingFile(false);
                      const picked = event.dataTransfer.files[0];
                      if (!busy && picked) selectFile(picked);
                    }}
                  >
                    <input
                      type="file"
                      accept=".txt,.md,.docx"
                      aria-label={t("dramaInternal.studio.scriptFile", locale)}
                      ref={fileInput}
                      hidden
                      onChange={(event) => {
                        const picked = event.target.files?.[0];
                        if (picked) selectFile(picked);
                        event.target.value = "";
                      }}
                    />
                    <FileText size={26} aria-hidden="true" />
                    <span>{file?.name ?? t("dramaInternal.studio.dropSource", locale)}</span>
                    {file && (
                      <small>
                        {file.size >= 1024 * 1024
                          ? `${(file.size / 1024 / 1024).toFixed(1)} MB`
                          : `${(file.size / 1024).toFixed(1)} KB`}
                      </small>
                    )}
                    <button
                      type="button"
                      className="drama-file-pick"
                      onClick={() => fileInput.current?.click()}
                    >
                      {file
                        ? t("dramaInternal.studio.replaceFile", locale)
                        : t("dramaInternal.studio.chooseFile", locale)}
                    </button>
                    {file && (
                      <button type="button" onClick={() => changeSource(() => setFile(null))}>
                        {t("dramaInternal.studio.removeFile", locale)}
                      </button>
                    )}
                  </fieldset>
                ) : (
                  <label className="drama-paste-pane">
                    <textarea
                      rows={12}
                      required
                      aria-label={t("dramaInternal.studio.pasteLabel", locale)}
                      placeholder={t("dramaInternal.studio.pastePlaceholder", locale)}
                      value={paste}
                      onChange={(event) => changeSource(() => setPaste(event.target.value))}
                    />
                    {paste.length > 0 && (
                      <small>
                        {t("dramaInternal.studio.characterCount", locale)
                          .replace("{count}", paste.length.toLocaleString(locale))
                          .replace("{max}", (5_000_000).toLocaleString(locale))}
                      </small>
                    )}
                  </label>
                )}
                <footer>
                  <span>{t("dramaInternal.studio.sourceLimits", locale)}</span>
                  <button
                    ref={openSetup}
                    type="button"
                    aria-label={t("dramaInternal.studio.start", locale)}
                    title={t("dramaInternal.studio.preflightHint", locale)}
                    disabled={busy || (sourceTab === "file" ? !file : !paste || !!pasteProblem)}
                    onClick={() =>
                      void run(async () => {
                        const prefs = loadDramaStartPrefs();
                        if (!textModels.length) refreshModels?.();
                        const initialSeconds = String(prefs.seconds);
                        setSourceProblem("");
                        const result =
                          preflight?.estimateProblem && preflight.sourceToken
                            ? await window.desktop.projects
                                .previewDramaSource({
                                  projectHandle,
                                  sourceToken: preflight.sourceToken,
                                  textModel: prefs.textModel,
                                })
                                .then((retry) =>
                                  retry.ok
                                    ? {
                                        ...retry,
                                        value: {
                                          ...retry.value,
                                          sourceToken: preflight.sourceToken,
                                        },
                                      }
                                    : {
                                        ok: true as const,
                                        value: {
                                          ...preflight,
                                          estimateProblem:
                                            retry.error.message ?? settingsError(retry.error.code),
                                        },
                                      },
                                )
                            : preflight
                              ? { ok: true as const, value: preflight }
                              : await window.desktop.projects.previewDramaSource({
                                  projectHandle,
                                  ...(sourceTab === "file" && file
                                    ? { fileBytes: new Uint8Array(await file.arrayBuffer()) }
                                    : { script: paste }),
                                  filename,
                                  preflightOnly: true,
                                });
                        if (!result.ok) {
                          setSourceProblem(
                            result.error.message === "没有可读取的剧本正文"
                              ? t("dramaInternal.studio.noReadableScript", locale)
                              : (result.error.message ?? settingsError(result.error.code)),
                          );
                          return;
                        }
                        setPreview(undefined);
                        setRangeEnd(0);
                        setSourceKind(
                          result.value.kindGuess === "unknown" ? undefined : result.value.kindGuess,
                        );
                        setPreflight(result.value);
                        setVideoPick(prefs.videoModel ?? "");
                        setGenre(prefs.genre ?? "");
                        setStyleKey(prefs.styleKey ?? defaultDramaStyle);
                        setStyleCustom(prefs.styleCustom ?? "");
                        setTextModel(prefs.textModel ?? "");
                        setImagePicks(prefs.imageModels ?? emptyStartImages);
                        setParamPicks(prefs.imageParams ?? {});
                        prompts.setPicks(prefs.prompts ?? {});
                        setSeconds(initialSeconds);
                        setRatio(prefs.ratio);
                        setSetupOpen(true);
                        dialog.current?.showModal();
                      })
                    }
                  >
                    <ArrowUp size={18} />
                  </button>
                </footer>
              </fieldset>
              {(sourceProblem || pasteProblem) && !setupOpen && (
                <DramaNotice tone="error">{sourceProblem || pasteProblem}</DramaNotice>
              )}
              <dialog
                ref={dialog}
                aria-label={t("dramaInternal.studio.setup", locale)}
                className="drama-start-dialog"
                onClose={() => {
                  setSetupOpen(false);
                  setError("");
                  openSetup.current?.focus();
                }}
                onCancel={(event) => {
                  if (busy || prompts.draft) event.preventDefault();
                  if (prompts.draft) prompts.setDraft(undefined);
                }}
              >
                {setupOpen && (
                  <form
                    hidden={!!prompts.draft}
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (!sourceKind || !sourceToken || startBlock || busy || !prompts.ready)
                        return;
                      void run(async () => {
                        const imageParams = Object.fromEntries(
                          imageRows
                            .filter((row) => Object.keys(row.params).length)
                            .map((row) => [row.slot, row.params]),
                        );
                        const result = await window.desktop.projects.drama({
                          projectHandle,
                          create: {
                            title,
                            sourceToken,
                            sourceKind,
                            rangeEnd,
                            episodeSeconds: Number(seconds),
                            ratio,
                            genre,
                            styleKey,
                            styleCustom: styleKey === "custom" ? styleCustom.trim() : "",
                            textModel,
                            videoModel,
                            imageModels: startImages,
                            prompts: prompts.picks,
                            ...(Object.keys(imageParams).length && { imageParams }),
                          },
                        });
                        if (result.ok) {
                          saveDramaStartPrefs({
                            ratio,
                            seconds: Number(seconds),
                            genre,
                            styleKey,
                            styleCustom,
                            textModel,
                            videoModel,
                            imageModels: startImages,
                            imageParams: paramPicks,
                            prompts: prompts.picks,
                          });
                          dialog.current?.close();
                          setSetupOpen(false);
                          setDoc(result.value);
                        } else {
                          if (result.error.code === "DRAMA_SOURCE_EXPIRED") {
                            dialog.current?.close();
                            setSetupOpen(false);
                            setPreflight(undefined);
                          }
                          setSourceProblem(
                            result.error.message === "没有可读取的剧本正文"
                              ? t("dramaInternal.studio.noReadableScript", locale)
                              : (result.error.message ?? settingsError(result.error.code)),
                          );
                        }
                      });
                    }}
                  >
                    <h2>{t("dramaInternal.studio.setup", locale)}</h2>
                    <div className="drama-start-file">
                      <span aria-hidden="true">
                        <FileText size={20} />
                      </span>
                      <div>
                        <strong>{filename}</strong>
                        {sourceUnits && (
                          <small>
                            {locale === "zh-CN" && sourceUnits.chars >= 10000
                              ? t("dramaInternal.studio.charactersTenThousands", locale).replace(
                                  "{count}",
                                  (sourceUnits.chars / 10000).toFixed(1).replace(/\.0$/, ""),
                                )
                              : t("dramaInternal.studio.characters", locale).replace(
                                  "{count}",
                                  sourceUnits.chars.toLocaleString(locale),
                                )}{" "}
                            · {sourceUnits.units.toLocaleString(locale)} {unitWord}
                          </small>
                        )}
                      </div>
                      <FieldMenu
                        container={dialog}
                        label={t("dramaInternal.studio.sourceType", locale)}
                        kind="source"
                        value={
                          sourceKind === "novel"
                            ? t("dramaInternal.studio.novel", locale)
                            : sourceKind === "script"
                              ? t("dramaInternal.studio.script", locale)
                              : t("dramaInternal.studio.chooseSource", locale)
                        }
                      >
                        {(close) => (
                          <>
                            {(
                              [
                                [
                                  "novel",
                                  t("dramaInternal.studio.novel", locale),
                                  t("dramaInternal.studio.novelAction", locale),
                                ],
                                [
                                  "script",
                                  t("dramaInternal.studio.script", locale),
                                  t("dramaInternal.studio.scriptAction", locale),
                                ],
                              ] as const
                            ).map(([key, name, note]) => (
                              <button
                                type="button"
                                className="drama-menu-row"
                                aria-pressed={sourceKind === key}
                                key={key}
                                onClick={() => {
                                  setSourceKind(key);
                                  setRangeEnd(0);
                                  close();
                                }}
                              >
                                <span>
                                  {name}
                                  <small>{note}</small>
                                </span>
                              </button>
                            ))}
                          </>
                        )}
                      </FieldMenu>
                    </div>
                    {preflight && (
                      <>
                        <div className="drama-start-basis">
                          {t("dramaInternal.studio.detectionBasis", locale).replace(
                            "{signals}",
                            () => sourceSignals(preflight.kindSignals, locale),
                          )}
                          {sourceKind &&
                            ` · ${sourceKind === "novel" ? t("dramaInternal.studio.novelAction", locale) : sourceUnits?.kind === "episode" ? t("dramaInternal.studio.importEpisodes", locale) : t("dramaInternal.studio.splitScenes", locale)}`}
                          {preflight.issues.length > 0 && (
                            <>
                              {" "}
                              ·{" "}
                              <details>
                                <summary>
                                  {t("dramaInternal.studio.issuesHandled", locale).replace(
                                    "{count}",
                                    String(preflight.issues.length),
                                  )}
                                </summary>
                                <ul>
                                  {keyedItems(
                                    preflight.issues,
                                    (issue) => issue.kind + issue.message,
                                  ).map(({ item: issue, key }) => (
                                    <li key={key}>{sourceIssue(issue, locale)}</li>
                                  ))}
                                </ul>
                              </details>
                            </>
                          )}
                        </div>
                        <div className="drama-start-divider" />
                        <div className="drama-start-field">
                          <span>{t("dramaInternal.studio.planningRange", locale)}</span>
                          {sourceKind === "script" ? (
                            <span className="drama-start-episodes">
                              {t("dramaInternal.studio.scriptEpisodeCount", locale).replace(
                                "{count}",
                                countLabel ?? "",
                              )}
                            </span>
                          ) : (
                            <div className="drama-start-chips">
                              <FieldMenu
                                container={dialog}
                                label={t("dramaInternal.studio.planningRange", locale)}
                                kind="range"
                                value={
                                  rangeEnd
                                    ? t("dramaInternal.studio.rangeThrough", locale)
                                        .replace("{end}", String(rangeEnd))
                                        .replace("{unit}", unitWord)
                                    : t("dramaInternal.studio.allUnits", locale)
                                }
                              >
                                {(close) => (
                                  <>
                                    {[0, 20, 60, 120, 300]
                                      .filter((end) => end < (sourceUnits?.units ?? 1))
                                      .map((end) => (
                                        <button
                                          type="button"
                                          className="drama-menu-row"
                                          key={end}
                                          aria-pressed={rangeEnd === end}
                                          onClick={() => {
                                            setRangeEnd(end);
                                            close();
                                          }}
                                        >
                                          {end
                                            ? t("dramaInternal.studio.rangeThrough", locale)
                                                .replace("{end}", String(end))
                                                .replace("{unit}", unitWord)
                                            : t("dramaInternal.studio.allUnitCount", locale)
                                                .replace("{count}", String(sourceUnits?.units))
                                                .replace("{unit}", unitWord)}
                                        </button>
                                      ))}
                                    <label>
                                      {t("dramaInternal.studio.rangeInputPrefix", locale)}{" "}
                                      <input
                                        type="number"
                                        aria-label={t(
                                          "dramaInternal.studio.rangeInputLabel",
                                          locale,
                                        ).replace("{unit}", unitWord)}
                                        min={1}
                                        max={sourceUnits?.units}
                                        defaultValue={
                                          rangeEnd || Math.min(sourceUnits?.units ?? 1, 120)
                                        }
                                        onBlur={(event) => {
                                          const end = Math.floor(Number(event.target.value));
                                          setRangeEnd(
                                            Number.isFinite(end)
                                              ? Math.max(1, Math.min(end, sourceUnits?.units ?? 1))
                                              : 1,
                                          );
                                          close();
                                        }}
                                        onKeyDown={(event) => {
                                          if (event.key === "Enter") {
                                            event.preventDefault();
                                            event.currentTarget.blur();
                                          }
                                        }}
                                      />{" "}
                                      {unitWord}
                                    </label>
                                  </>
                                )}
                              </FieldMenu>
                              {planning && !currentPreview?.error && (
                                <div className="drama-range-estimate" aria-busy={!currentPreview}>
                                  <span>
                                    {t("dramaInternal.studio.episodeEstimate", locale).replace(
                                      "{count}",
                                      planning.episodeMin.toLocaleString(locale) +
                                        (planning.episodeMax === planning.episodeMin
                                          ? ""
                                          : `–${planning.episodeMax.toLocaleString(locale)}`),
                                    )}
                                  </span>
                                  <i aria-hidden="true">·</i>
                                  <span>
                                    {previousEstimate.priceUnavailable ? (
                                      t("dramaInternal.studio.priceMissing", locale)
                                    ) : (
                                      <>
                                        {creditsBefore}
                                        <em>{previousEstimate.credits.toLocaleString(locale)}</em>
                                        {creditsAfter}
                                      </>
                                    )}
                                  </span>
                                  <i aria-hidden="true">·</i>
                                  <span>
                                    {planning.minutes < 60
                                      ? t("dramaInternal.studio.minuteEstimate", locale).replace(
                                          "{count}",
                                          String(Math.max(1, planning.minutes)),
                                        )
                                      : t("dramaInternal.studio.hourEstimate", locale).replace(
                                          "{count}",
                                          (planning.minutes / 60).toFixed(1).replace(/\.0$/, ""),
                                        )}
                                  </span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </>
                    )}
                    <fieldset className="drama-ratio">
                      <legend>{t("dramaInternal.studio.aspectRatio", locale)}</legend>
                      <div>
                        {(
                          [
                            ["9:16", 12, 20],
                            ["16:9", 24, 14],
                            ["4:3", 20, 15],
                          ] as const
                        ).map(([key, width, height]) => (
                          <button
                            type="button"
                            key={key}
                            aria-pressed={ratio === key}
                            onClick={() => setRatio(key)}
                          >
                            <i aria-hidden="true" style={{ width, height }} />
                            {key}
                          </button>
                        ))}
                      </div>
                    </fieldset>
                    <DramaStartStyle
                      container={dialog}
                      genre={genre}
                      styleKey={styleKey}
                      custom={styleCustom}
                      seconds={seconds}
                      script={sourceKind === "script"}
                      lockedUnits={
                        sourceKind === "script" && sourceUnits?.kind === "episode"
                          ? sourceUnits.units
                          : undefined
                      }
                      onGenre={setGenre}
                      onStyle={setStyleKey}
                      onCustom={setStyleCustom}
                      onSeconds={setSeconds}
                    />
                    <div className="drama-start-field">
                      <span>{t("dramaInternal.studio.textModel", locale)}</span>
                      <DramaStartModel
                        container={dialog}
                        kind="text"
                        models={textModels}
                        plugins={plugins}
                        loading={loadingModels}
                        value={textModel}
                        change={(id) => {
                          setSourceProblem("");
                          setTextModel(id);
                        }}
                      />
                      {modelBlocked && (
                        <DramaNotice tone="error">{currentPreview.error}</DramaNotice>
                      )}
                    </div>
                    <div className="drama-start-field">
                      <span>{t("dramaInternal.studio.videoModel", locale)}</span>
                      <DramaStartModel
                        container={dialog}
                        kind="video"
                        models={videoModels}
                        plugins={plugins}
                        loading={loadingModels}
                        issues={videoIssues}
                        value={videoModel}
                        change={setVideoPick}
                      />
                    </div>
                    <div className="drama-start-field">
                      <span>{t("dramaInternal.studio.assetImages", locale)}</span>
                      {imageRows.map(({ slot, label, fields, params }) => (
                        <div key={slot} className="drama-start-chips">
                          <DramaStartModel
                            container={dialog}
                            kind="image"
                            prefix={label}
                            models={imageModels}
                            plugins={plugins}
                            loading={loadingModels}
                            value={startImages[slot]}
                            change={(id) => setImagePicks({ ...imagePicks, [slot]: id })}
                          />
                          <DramaStartParams
                            container={dialog}
                            label={label}
                            fields={fields}
                            params={params}
                            onPick={(change) =>
                              setParamPicks((previous) => ({
                                ...previous,
                                [slot]: { ...previous[slot], ...change },
                              }))
                            }
                          />
                        </div>
                      ))}
                    </div>
                    <div className="drama-start-divider" />
                    <PromptRows
                      library={prompts}
                      container={dialog}
                      script={sourceKind === "script"}
                    />
                    {!modelBlocked && currentPreview?.error && (
                      <DramaNotice tone="error">{currentPreview.error}</DramaNotice>
                    )}
                    {sourceProblem && <DramaNotice tone="error">{sourceProblem}</DramaNotice>}
                    {error && <DramaNotice tone="error">{settingsError(error)}</DramaNotice>}
                    <footer>
                      <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>
                        {t("dramaInternal.studio.cancel", locale)}
                      </button>
                      <button
                        type="submit"
                        title={startBlock}
                        disabled={busy || !!startBlock || !prompts.ready}
                      >
                        {t("dramaInternal.studio.start", locale)}
                      </button>
                    </footer>
                  </form>
                )}
                {setupOpen && prompts.draft && (
                  <PromptEditor draft={prompts.draft} library={prompts} />
                )}
              </dialog>
            </div>
          ) : (
            <div className="drama-columns">
              <article>
                {stage !== "overview" && (
                  <EpisodeRail
                    doc={doc}
                    stage={stage}
                    page={page}
                    pick={pick}
                    busy={busy}
                    extend={() => setContinueOpen(true)}
                    remove={async (target) => {
                      await flushPaper.current?.();
                      const result = await window.desktop.projects.drama({
                        projectHandle,
                        deleteEpisode: { episode_no: target.no, episodeOrder: target.order },
                      });
                      if (!result.ok || !result.value) {
                        await read();
                        throw Error(
                          result.ok
                            ? t("dramaInternal.studio.missing", locale)
                            : (result.error.message ?? result.error.code),
                        );
                      }
                      const remaining = result.value.episodes.length;
                      setDoc(result.value);
                      setScriptSelection(undefined);
                      setVideoSegment("");
                      setNotice(
                        t("dramaInternal.studio.deletedEpisode", locale).replace(
                          "{no}",
                          String(target.no),
                        ),
                      );
                      nav.afterDelete(target.no, remaining);
                    }}
                    add={() =>
                      void run(async () => {
                        const result = await window.desktop.projects.drama({
                          projectHandle,
                          addEpisode: {
                            revision: doc.revision,
                            title: t("dramaInternal.studio.newEpisode", locale),
                            script_md: "",
                          },
                        });
                        if (!result.ok || !result.value) {
                          if (!result.ok) {
                            if (result.error.code === "AGENT_APPROVAL_STALE") await read();
                            setError(result.error.message ?? result.error.code);
                          }
                          return;
                        }
                        const no = requirePresent(
                          result.value.episodes.at(-1),
                          "result.value.episodes.at(-1)",
                        ).episode_no;
                        setDoc(result.value);
                        nav.go("script", no);
                        setVideoSegment("");
                        setNotice(
                          t("dramaInternal.studio.addedEpisode", locale).replace(
                            "{no}",
                            String(no),
                          ),
                        );
                      })
                    }
                  />
                )}{" "}
                <div
                  className={
                    stage === "studio" && activeEpisode
                      ? "drama-studio-production"
                      : "drama-stage-frame"
                  }
                >
                  {stage === "studio" && activeEpisode && (
                    <div className="drama-studio-batch-bar">
                      {productionKey && (
                        <DramaAssetViewToggle
                          view={showStudioCanvas ? "canvas" : "list"}
                          change={(view) =>
                            view === "canvas"
                              ? openStudioCanvas()
                              : void assetEditor.save().then(
                                  (saved) => {
                                    if (saved) {
                                      setStudioFace({ key: productionKey, canvas: false });
                                      setNotice("");
                                    } else
                                      setNotice(t("dramaInternal.studio.canvasNotSaved", locale));
                                  },
                                  () =>
                                    setNotice(t("dramaInternal.studio.canvasSaveFailed", locale)),
                                )
                          }
                          listLabel={t("dramaInternal.studio.studio", locale)}
                          listIcon={Clapperboard}
                        />
                      )}
                      {showStudioCanvas && notice && (
                        <DramaNotice tone="warning">{notice}</DramaNotice>
                      )}
                      {!showStudioCanvas && (
                        <button data-batch type="button" onClick={() => setBatchOpen(true)}>
                          {t("dramaInternal.studio.batchScripts", locale)}
                        </button>
                      )}
                      {productionKey &&
                        !showStudioCanvas &&
                        activeEpisode.locked &&
                        (activeEpisode.storyboard_status === "ready" || !!selectedSegment) && (
                          <DramaStoryboardGate
                            toolbar
                            key={`${productionKey}:${studioModel?.id}:${storyboardLimit}:${storyboardAudios}`}
                            doc={doc}
                            episode={activeEpisode}
                            projectHandle={projectHandle}
                            maxSeconds={storyboardLimit}
                            videoModel={studioModel?.id}
                            saved={setDoc}
                          />
                        )}
                      {productionKey && !showStudioCanvas && selectedSegment && (
                        <StudioSegmentSeconds
                          key={selectedSegment.id}
                          seconds={selectedSegment.seconds}
                          max={modelLimit}
                          resolutionField={field}
                          resolution={resolution}
                          pickResolution={pickResolution}
                          ratio={doc.ratio}
                          disabled={busy}
                          change={(seconds) => {
                            if (seconds === selectedSegment.seconds) return;
                            void run(async () => {
                              const response = await window.desktop.projects.drama({
                                projectHandle,
                                setSegmentSeconds: {
                                  episodeOrder: doc.episode_order ?? 0,
                                  episodeNo: selectedSegment.episode_no,
                                  segmentId: selectedSegment.id,
                                  revision: selectedSegment.revision,
                                  seconds,
                                },
                              });
                              if (response.ok) setDoc(response.value);
                              else {
                                await read();
                                setError(response.error.message ?? response.error.code);
                              }
                            });
                          }}
                        />
                      )}
                      {productionKey && !showStudioCanvas && (
                        <div className="drama-studio-generate-controls">
                          <StudioVideoModel
                            model={studioModel}
                            models={videoModels}
                            loading={loadingModels}
                            issues={videoIssues}
                            plugins={plugins}
                            pick={pickProvider}
                          />
                          <div ref={setGenerateHost} className="drama-studio-generate-slot">
                            {!selectedSegment && (
                              <DramaGenerateButton
                                reason={t("dramaInternal.studio.noSegmentsReason", locale)}
                              />
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  {productionKey && activeEpisode && !activeEpisode.locked && (
                    <StudioLibrary
                      key={productionKey}
                      editor={assetEditor}
                      projectHandle={projectHandle}
                      episodeNo={activeEpisode.episode_no}
                      hidden={showStudioCanvas}
                      error={canvas.problem}
                      extracting={extractingEpisodes}
                    />
                  )}
                  {productionKey && (
                    <section
                      className="drama-studio-canvas-face"
                      data-shown={showStudioCanvas}
                      inert={!showStudioCanvas}
                      aria-label={t("dramaInternal.studio.studioCanvas", locale)}
                    >
                      <div className="drama-canvas-slot" ref={assetEditor.mount} />
                    </section>
                  )}
                  {stage === "studio" &&
                    activeEpisode &&
                    notice &&
                    (prerequisite || storyboardGate) && <DramaNotice>{notice}</DramaNotice>}
                  {prerequisite ? (
                    <DramaStudioGate
                      kind={prerequisite}
                      no={nav.ep}
                      go={go}
                      openBreakdown={() => setBreakdownOpen(true)}
                    />
                  ) : storyboardGate && activeEpisode ? (
                    <DramaStoryboardGate
                      key={`${projectHandle}:${doc.episode_order ?? 0}:${activeEpisode.episode_no}:${studioModel?.id}:${storyboardLimit}:${storyboardAudios}`}
                      doc={doc}
                      episode={activeEpisode}
                      projectHandle={projectHandle}
                      maxSeconds={storyboardLimit}
                      videoModel={studioModel?.id}
                      saved={setDoc}
                    />
                  ) : (
                    (() => {
                      const panels = !!productionKey && !!activeEpisode?.locked;
                      const content = (
                        <div className={scriptStep ? "drama-script-frame" : "drama-stage-frame"}>
                          <div
                            className="drama-script-area"
                            data-studio-list={productionKey && !panels ? true : undefined}
                            inert={showStudioCanvas}
                          >
                            {notice && <DramaNotice>{notice}</DramaNotice>}
                            {stage === "studio" && !panels && doc.jobs?.length ? (
                              <DramaTaskStatusStack jobs={doc.jobs} />
                            ) : null}
                            {(page === "outline" || page === "characters") && (
                              <DramaReadingRoom
                                key={page}
                                access={{ projectHandle, saved: acceptDocument }}
                                registerFlush={flushPaper}
                                refresh={read}
                                notify={setNotice}
                                doc={doc}
                                page={page}
                                busy={busy}
                                act={planningAction}
                                settings={() => setSettingsOpen(true)}
                              />
                            )}
                            {stage === "overview" && (
                              <StageOverview
                                editor={assetEditor}
                                projectHandle={projectHandle}
                                doc={doc}
                                go={go}
                                fresh={canvas.snapshot?.freshBoards}
                                openOutline={() => pick("outline")}
                                openBreakdown={() => setBreakdownOpen(true)}
                              />
                            )}
                            {stage === "assets" && (
                              <StageAssets
                                doc={doc}
                                ep={nav.ep}
                                handle={projectHandle}
                                editor={assetEditor}
                                enterCanvas={() => setAssistantAsset(undefined)}
                                askAssistant={
                                  toggleAssistant
                                    ? (id) => {
                                        setAssistantAsset((previous) => ({
                                          id,
                                          selection: (previous?.selection ?? 0) + 1,
                                        }));
                                        if (!withAssistant) toggleAssistant();
                                      }
                                    : undefined
                                }
                                saved={setDoc}
                                openBreakdown={() => setBreakdownOpen(true)}
                              />
                            )}
                            {!activeEpisode && (stage === "studio" || stage === "final") && (
                              <DramaEmptyState
                                title={t("dramaInternal.studio.noEpisodes", locale)}
                                description={t("dramaInternal.studio.noEpisodesHint", locale)}
                                action={{
                                  label: t("dramaInternal.studio.backToOutline", locale),
                                  onClick: () => pick("outline"),
                                }}
                              />
                            )}
                            {(stage !== "overview" && stage !== "assets" && activeEpisode
                              ? [activeEpisode]
                              : []
                            ).map((ep) => (
                              <section
                                key={`${doc.episode_order ?? 0}:${ep.episode_no}`}
                                aria-label={t("dramaInternal.studio.currentEpisode", locale)}
                              >
                                {stage === "studio" && !panels && (
                                  <header className="drama-studio-episode-heading">
                                    <small>{t("dramaInternal.studio.studioPrep", locale)}</small>
                                    <h2>
                                      {t("dramaInternal.studio.episodeTitle", locale)
                                        .replace("{no}", String(ep.episode_no))
                                        .replace("{title}", () => ep.title)}
                                    </h2>
                                  </header>
                                )}
                                {stage === "script" && (
                                  <DramaScriptLayout
                                    episode={ep}
                                    sourceKind={doc.source?.kind}
                                    order={doc.episode_order ?? 0}
                                    access={{
                                      projectHandle,
                                      saved: acceptDocument,
                                      flush: async () => {
                                        await flushPaper.current?.();
                                      },
                                    }}
                                    scriptJob={scriptJob}
                                  >
                                    {ep.unit_from &&
                                    !ep.script_md.trim() &&
                                    ep.script_status !== "ready" ? (
                                      <div className="dp-empty">
                                        <FileText size={32} />
                                        <h3>{t("dramaInternal.studio.missingScript", locale)}</h3>
                                        <p>{ep.synopsis}</p>
                                        <button
                                          type="button"
                                          onClick={() => setScriptSelection([ep.episode_no])}
                                        >
                                          {t("dramaInternal.studio.generateScript", locale)}
                                        </button>
                                      </div>
                                    ) : (
                                      <EpisodePaper
                                        projectHandle={projectHandle}
                                        episode={ep}
                                        episodeOrder={doc.episode_order ?? 0}
                                        registerFlush={flushPaper}
                                        saved={(next) =>
                                          setDoc((current) =>
                                            current && current.revision > next.revision
                                              ? current
                                              : next,
                                          )
                                        }
                                        refresh={read}
                                        notify={setNotice}
                                      />
                                    )}
                                  </DramaScriptLayout>
                                )}
                                {stage === "final" && (
                                  <DramaFinalArea
                                    doc={doc}
                                    episode={ep}
                                    editor={assetEditor}
                                    projectHandle={projectHandle}
                                    saved={acceptDocument}
                                    studio={async (id) => {
                                      if (!(await flushNavigation())) return;
                                      nav.go("studio", ep.episode_no);
                                      setVideoSegment(id ?? "");
                                      setNotice("");
                                    }}
                                    select={(no) => go("final", no)}
                                  />
                                )}
                                {stage === "studio" && (
                                  <>
                                    {!ep.locked && (
                                      <section
                                        className="drama-studio-draft"
                                        aria-label={t("dramaInternal.studio.editDraft", locale)}
                                      >
                                        <header className="drama-studio-draft-heading">
                                          <div>
                                            <small>
                                              {t("dramaInternal.studio.draftTitle", locale).replace(
                                                "{no}",
                                                String(ep.episode_no),
                                              )}
                                            </small>
                                            <h2>
                                              {t("dramaInternal.studio.shotSegments", locale)}
                                            </h2>
                                            <p>{t("dramaInternal.studio.draftHint", locale)}</p>
                                          </div>
                                          <span>{t("dramaInternal.studio.unlocked", locale)}</span>
                                        </header>
                                        {episodeSegments?.length ? (
                                          <ol className="drama-studio-draft-list">
                                            {episodeSegments.map((item, index) => (
                                              <li key={item.id}>
                                                <b>{String(index + 1).padStart(2, "0")}</b>
                                                <span>{item.prompt}</span>
                                                <small>{item.seconds}s</small>
                                              </li>
                                            ))}
                                          </ol>
                                        ) : (
                                          <div className="drama-studio-draft-empty">
                                            <FileText size={18} />
                                            <div>
                                              <strong>
                                                {t("dramaInternal.studio.noDraftSegments", locale)}
                                              </strong>
                                              <p>
                                                {t(
                                                  "dramaInternal.studio.noDraftSegmentsHint",
                                                  locale,
                                                )}
                                              </p>
                                            </div>
                                          </div>
                                        )}
                                        <form
                                          className="drama-studio-draft-form"
                                          onSubmit={(event) => {
                                            event.preventDefault();
                                            const form = event.currentTarget;
                                            const data = new FormData(form);
                                            void run(async () => {
                                              const result = await window.desktop.projects.drama({
                                                projectHandle,
                                                addSegment: {
                                                  episode_no: ep.episode_no,
                                                  revision: doc.revision,
                                                  prompt: String(data.get("prompt") ?? ""),
                                                  seconds: Number(data.get("seconds")),
                                                },
                                              });
                                              if (!result.ok) {
                                                if (result.error.code === "AGENT_APPROVAL_STALE")
                                                  await read();
                                                setError(result.error.code);
                                                return;
                                              }
                                              setDoc(result.value);
                                              form.reset();
                                            });
                                          }}
                                        >
                                          <label>
                                            <span>
                                              {t("dramaInternal.studio.segmentPrompt", locale)}
                                            </span>
                                            <textarea
                                              name="prompt"
                                              required
                                              maxLength={24000}
                                              rows={2}
                                              placeholder={t(
                                                "dramaInternal.studio.segmentPlaceholder",
                                                locale,
                                              )}
                                            />
                                          </label>
                                          <label className="drama-studio-draft-seconds">
                                            <span>
                                              {t("dramaInternal.studio.duration", locale)}
                                            </span>
                                            <div>
                                              <input
                                                name="seconds"
                                                type="number"
                                                min={1}
                                                max={86400}
                                                defaultValue={5}
                                                required
                                              />
                                              <small>
                                                {t("dramaInternal.studio.seconds", locale)}
                                              </small>
                                            </div>
                                          </label>
                                          <button type="submit" disabled={busy}>
                                            {t("dramaInternal.studio.addSegment", locale)}
                                          </button>
                                        </form>
                                      </section>
                                    )}
                                    {ep.locked ? (
                                      <DramaClipRow
                                        batchHost={setBatchHost}
                                        segments={episodeSegments ?? []}
                                        editor={assetEditor}
                                        handle={projectHandle}
                                        previewHost={showStudioCanvas ? null : previewHost}
                                        ratio={doc.ratio}
                                        fresh={canvas.snapshot?.freshBoards}
                                        selected={selectedSegment?.id}
                                        select={setVideoSegment}
                                        busy={busy}
                                        add={() =>
                                          void run(async () => {
                                            const result = await appendStudioClip(
                                              projectHandle,
                                              ep.episode_no,
                                              doc.revision,
                                              modelLimit,
                                            );
                                            if (!result.ok) {
                                              if (result.error.code === "AGENT_APPROVAL_STALE")
                                                await read();
                                              setError(result.error.code);
                                              return;
                                            }
                                            const saved = result.value;
                                            if (!saved) return;
                                            setDoc((current) =>
                                              current && current.revision > saved.revision
                                                ? current
                                                : saved,
                                            );
                                            const created = saved.segments?.findLast(
                                              (segment) => segment.episode_no === ep.episode_no,
                                            );
                                            if (created) setVideoSegment(created.id);
                                          })
                                        }
                                        save={async (previous, ids) => {
                                          if (selectedSegment) setVideoSegment(selectedSegment.id);
                                          try {
                                            const response = await window.desktop.projects.drama({
                                              projectHandle,
                                              reorderSegments: {
                                                episodeNo: ep.episode_no,
                                                episodeOrder: doc.episode_order ?? 0,
                                                previous,
                                                ids,
                                              },
                                            });
                                            if (!response.ok || !response.value)
                                              throw Error(
                                                t("dramaInternal.studio.sortFailed", locale),
                                              );
                                            const saved = response.value;
                                            setDoc((current) =>
                                              current && current.revision > saved.revision
                                                ? current
                                                : saved,
                                            );
                                          } catch {
                                            setNotice(
                                              t("dramaInternal.studio.sortRestored", locale),
                                            );
                                            await read();
                                          }
                                        }}
                                      />
                                    ) : null}
                                    {productionKey && selectedSegment && (
                                      <DramaSegmentVideo
                                        canvasVisible={showStudioCanvas}
                                        canvasRevision={assetEditor.canvasRevision}
                                        boardOff={boardOff}
                                        setBoardOff={changeBoardReference}
                                        adaptations={studioAdaptations}
                                        batchHost={showStudioCanvas ? null : batchHost}
                                        key={`${projectHandle}:${doc.episode_order ?? 0}:${selectedSegment.id}`}
                                        episodeOrder={doc.episode_order ?? 0}
                                        toolbar={showStudioCanvas ? null : generateHost}
                                        locked={!!ep.locked}
                                        loadingModels={loadingModels}
                                        editorHost={editorHost}
                                        previewHost={previewHost}
                                        expanded={panels || videoSegment === selectedSegment.id}
                                        openBoard={openStudioCanvas}
                                        projectHandle={projectHandle}
                                        model={studioModel}
                                        options={options}
                                        resolution={resolution}
                                        segment={selectedSegment}
                                        failure={
                                          attempt?.state === "failed" ? attempt.message : undefined
                                        }
                                        ratio={doc.ratio ?? "9:16"}
                                        plugins={plugins}
                                        episodeSegments={
                                          doc.segments?.filter(
                                            (entry) => entry.episode_no === ep.episode_no,
                                          ) ?? []
                                        }
                                        imageModels={imageModels}
                                        boardSettings={doc.board_settings}
                                        settingsRevision={doc.board_settings_revision ?? 1}
                                        reload={read}
                                      />
                                    )}
                                  </>
                                )}
                              </section>
                            ))}
                          </div>
                          {scriptStep && (
                            <DramaScriptNext
                              step={scriptStep}
                              projectHandle={projectHandle}
                              order={doc.episode_order ?? 0}
                              open={openScriptAction}
                            />
                          )}
                        </div>
                      );
                      if (!panels) return content;
                      return (
                        <StudioPanels
                          key={productionKey}
                          hidden={showStudioCanvas}
                          library={
                            <StudioLibrary
                              editor={assetEditor}
                              projectHandle={projectHandle}
                              episodeNo={activeEpisode.episode_no}
                              hidden={false}
                              error={canvas.problem}
                              extracting={extractingEpisodes}
                            />
                          }
                          preview={
                            <section
                              ref={setPreviewHost}
                              className="studio-panel-scroll studio-panel-preview"
                              aria-label={t("dramaInternal.studio.segmentPreview", locale)}
                            />
                          }
                          editor={
                            <section
                              ref={setEditorHost}
                              className="studio-panel-scroll studio-panel-editor"
                              aria-label={t("dramaInternal.studio.segmentEditor", locale)}
                            >
                              {selectedSegment && attempt ? (
                                <DramaSegmentHeading
                                  handle={projectHandle}
                                  segment={selectedSegment}
                                  attempt={attempt}
                                  order={doc.episode_order ?? 0}
                                  saved={(saved) =>
                                    setDoc((current) =>
                                      current && current.revision > saved.revision
                                        ? current
                                        : saved,
                                    )
                                  }
                                />
                              ) : (
                                <DramaEmptyState
                                  compact
                                  title={t("dramaInternal.studio.noSegments", locale)}
                                  description={t("dramaInternal.studio.noSegmentsHint", locale)}
                                />
                              )}
                            </section>
                          }
                        >
                          {content}
                        </StudioPanels>
                      );
                    })()
                  )}
                </div>
              </article>
              <DramaAssistant
                visible={withAssistant}
                close={toggleAssistant ?? close}
                loadingModels={loadingModels}
                projectHandle={projectHandle}
                models={textModels}
                providers={providers}
                plugins={plugins}
                refresh={read}
                beforeWrite={flushNavigation}
                document={doc}
                go={go}
                assetSelection={assistantAsset?.selection}
                context={{
                  stage,
                  ...(activeEpisode && { episodeNo: activeEpisode.episode_no }),
                  episodeOrder: doc.episode_order ?? 0,
                  ...(stage === "studio" &&
                    selectedSegment && {
                      segmentId: selectedSegment.id,
                      segmentNumber: selectedSegment.seq + 1,
                    }),
                  ...(selectedAssistantAsset &&
                    assistantAssetMeta && {
                      assetId: selectedAssistantAsset.id,
                      assetName: assistantAssetMeta.name,
                    }),
                }}
              />
            </div>
          )}
        </main>
      </DramaSaveStatus.Provider>
    </DramaFlushers.Provider>
  );
}
