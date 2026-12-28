import type {
  DramaClip,
  DramaDocument,
  DramaExportSpec,
  DramaTimeline,
  DramaTrack,
  GenerationJob,
  ProjectAsset,
} from "@link-studio/core";
import { DRAMA_MIN_CLIP_MS, DRAMA_TEXT_DEFAULT_MS, DRAMA_TRACK_LIMIT } from "@link-studio/core";
import {
  AudioLines,
  Captions,
  Download,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  HelpCircle,
  Layers,
  Lock,
  LockKeyhole,
  LockKeyholeOpen,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Redo2,
  Scissors,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  type CSSProperties,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Group, Panel, Separator, useDefaultLayout } from "react-resizable-panels";
import { t, useLocale } from "../i18n";
import { useLocalPreviewResult } from "./character-card-body";
import type { DramaAssetEditor } from "./drama-asset-browser";
import {
  clipDuration,
  clipEnd,
  clipFromAsset,
  clipsInRange,
  defaultTimeline,
  FINAL_MIN_CLIP_MS,
  findClip,
  insertAssetClip,
  mainTrack,
  moveClip,
  removeClips,
  splitClip,
  timelineDuration,
  trimClip,
  updateClip,
} from "./drama-final-timeline";
import { playableClips } from "./drama-playback";
import { useDramaFlush } from "./drama-save-status";
import { DramaNotice } from "./drama-studio-status";

const TOUR_KEY = "link-studio:drama-final-tour-v1";
const TRACK_HEIGHT: Record<DramaTrack["kind"], number> = {
  text: 32,
  overlay: 46,
  main: 64,
  audio: 44,
};
const RULER_HEIGHT = 28;
const LABEL_WIDTH = 168;
const RULER_TAIL = 80;
const MIN_PX_PER_SECOND = 16;
const MAX_PX_PER_SECOND = 120;
const SPEC_KEY = "link-studio:drama-final-export-spec-v1";
const FULLSCREEN_KEY = "link-studio:drama-final-fullscreen-v1";

function clock(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function assetForClip(clip: DramaClip, assets: readonly ProjectAsset[]) {
  const ref = clip.host?.assetId ?? clip.ref;
  const id = ref?.startsWith("asset:") ? ref.slice("asset:".length) : ref;
  return id ? assets.find((asset) => asset.assetId === id) : undefined;
}

function activeAt(timeline: DramaTimeline, timeMs: number) {
  const active: { clip: DramaClip; trackId: string; kind: string }[] = [];
  for (const track of timeline.tracks) {
    if (track.hidden) continue;
    for (const clip of track.clips) {
      if (timeMs >= clip.startMs && timeMs < clipEnd(clip)) {
        active.push({ clip, trackId: track.id, kind: track.kind });
        if (track.kind === "main") break;
      }
    }
  }
  return active;
}

function TimelineMedia({
  projectHandle,
  assetId,
  kind,
  muted,
  volume,
  playing,
  localTimeMs,
  className,
}: {
  projectHandle: string;
  assetId: string;
  kind: "video" | "image" | "audio";
  muted: boolean;
  volume: number;
  playing: boolean;
  localTimeMs: number;
  className?: string;
}) {
  const url = useLocalPreviewResult(projectHandle, assetId);
  const media = useRef<HTMLVideoElement | HTMLAudioElement>(null);
  useEffect(() => {
    const node = media.current;
    if (!node) return;
    const seconds = Math.max(0, localTimeMs / 1000);
    if (Number.isFinite(node.duration) && Math.abs(node.currentTime - seconds) > 0.2)
      node.currentTime = Math.min(seconds, Math.max(0, node.duration - 0.03));
    node.muted = muted;
    node.volume = Math.max(0, Math.min(1, volume / 100));
    if (playing) void node.play().catch(() => undefined);
    else node.pause();
  }, [localTimeMs, muted, playing, volume]);
  if (!url) return null;
  if (kind === "image") return <img className={className} src={url} alt="" draggable={false} />;
  if (kind === "audio")
    return (
      <audio
        ref={media as React.RefObject<HTMLAudioElement>}
        src={url}
        preload="auto"
        aria-label="时间线音频"
      >
        <track kind="captions" src="data:text/vtt,WEBVTT%0A%0A" srcLang="zh" label="字幕" />
      </audio>
    );
  return (
    <video
      ref={media as React.RefObject<HTMLVideoElement>}
      className={className}
      src={url}
      preload="auto"
      playsInline
      muted={muted}
    >
      <track kind="captions" src="data:text/vtt,WEBVTT%0A%0A" srcLang="zh" label="字幕" />
    </video>
  );
}

function FinalPreview({
  timeline,
  assets,
  projectHandle,
  ratio,
  playheadMs,
  playing,
  onPlay,
  onSeek,
  onToggleMainMute,
}: {
  timeline: DramaTimeline;
  assets: readonly ProjectAsset[];
  projectHandle: string;
  ratio: string;
  playheadMs: number;
  playing: boolean;
  onPlay: (playing: boolean) => void;
  onSeek: (ms: number) => void;
  onToggleMainMute: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const duration = timelineDuration(timeline);
  const active = activeAt(timeline, playheadMs);
  const main = active.find((item) => item.kind === "main");
  const overlays = active.filter((item) => item.kind === "overlay");
  const audios = active.filter((item) => item.kind === "audio");
  const texts = active.filter((item) => item.kind === "text");
  const mainAsset = main ? assetForClip(main.clip, assets) : undefined;

  return (
    <section className="df-preview" aria-label="成片预览">
      <div
        ref={root}
        className="df-preview-stage"
        style={{ aspectRatio: ratio.replace(":", " / ") }}
      >
        {main && mainAsset ? (
          <TimelineMedia
            projectHandle={projectHandle}
            assetId={mainAsset.assetId}
            kind={main.clip.type === "image" ? "image" : "video"}
            muted={
              main.clip.muted ||
              timeline.tracks.find((track) => track.id === main.trackId)?.muted === true
            }
            volume={main.clip.volume}
            playing={playing}
            localTimeMs={main.clip.inMs + playheadMs - main.clip.startMs}
            className="df-preview-main"
          />
        ) : (
          <div className="df-preview-empty">
            <Film size={34} aria-hidden="true" />
            <span>播放头所在位置没有画面</span>
          </div>
        )}
        {overlays.map(({ clip, trackId }) => {
          const asset = assetForClip(clip, assets);
          if (!asset || !clip.overlay) return null;
          return (
            <div
              className="df-preview-overlay"
              key={clip.id}
              style={{
                left: `${clip.overlay.x}%`,
                top: `${clip.overlay.y}%`,
                width: `${clip.overlay.scale}%`,
                opacity: clip.overlay.opacity / 100,
              }}
            >
              <TimelineMedia
                projectHandle={projectHandle}
                assetId={asset.assetId}
                kind={clip.type === "image" ? "image" : "video"}
                muted={
                  clip.muted ||
                  timeline.tracks.find((track) => track.id === trackId)?.muted === true
                }
                volume={clip.volume}
                playing={playing}
                localTimeMs={clip.inMs + playheadMs - clip.startMs}
              />
            </div>
          );
        })}
        {texts.map(({ clip }) =>
          clip.text ? (
            <div
              key={clip.id}
              className={`df-preview-text df-preview-text-${clip.text.pos}`}
              data-style={clip.text.style}
              style={{ fontSize: `${clip.text.size}%` }}
            >
              {clip.text.text}
            </div>
          ) : null,
        )}
        {audios.map(({ clip, trackId }) => {
          const asset = assetForClip(clip, assets);
          if (!asset) return null;
          return (
            <TimelineMedia
              key={clip.id}
              projectHandle={projectHandle}
              assetId={asset.assetId}
              kind="audio"
              muted={
                clip.muted || timeline.tracks.find((track) => track.id === trackId)?.muted === true
              }
              volume={clip.volume}
              playing={playing}
              localTimeMs={clip.inMs + playheadMs - clip.startMs}
            />
          );
        })}
        <button
          type="button"
          className="df-fullscreen"
          aria-label="全屏预览"
          onClick={() => void root.current?.requestFullscreen?.()}
        >
          <Maximize2 size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="df-player-controls">
        <button
          type="button"
          onClick={() => onPlay(!playing)}
          aria-label={playing ? "暂停" : "播放"}
        >
          {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
        </button>
        <span>{clock(playheadMs)}</span>
        <input
          type="range"
          min={0}
          max={Math.max(1, duration)}
          value={Math.min(playheadMs, Math.max(1, duration))}
          onChange={(event) => onSeek(Number(event.target.value))}
          aria-label="播放位置"
        />
        <span>{clock(duration)}</span>
        <button type="button" aria-label="主轨静音" onClick={onToggleMainMute}>
          {timeline.tracks.find((track) => track.kind === "main")?.muted ? (
            <VolumeX size={16} aria-hidden="true" />
          ) : (
            <Volume2 size={16} aria-hidden="true" />
          )}
        </button>
      </div>
    </section>
  );
}

function Inspector({
  timeline,
  selectedId,
  update,
}: {
  timeline: DramaTimeline;
  selectedId: string | null;
  update: (next: DramaTimeline) => void;
}) {
  const found = selectedId ? findClip(timeline, selectedId) : null;
  if (!found)
    return (
      <aside className="df-inspector" aria-label="属性检查器">
        <h3>属性</h3>
        <p>选择一个片段后可调整音量、叠加位置或文字样式。</p>
      </aside>
    );
  const { clip, track } = found;
  const overlay = clip.overlay;
  const text = clip.text;
  const overlayValue = overlay ?? { x: 50, y: 50, scale: 100, opacity: 100 };
  const textValue = text ?? {
    text: " ",
    style: "subtitle" as const,
    pos: "bottom" as const,
    size: 100,
  };
  const patch = (value: Partial<DramaClip>) => update(updateClip(timeline, clip.id, value));
  return (
    <aside className="df-inspector" aria-label="属性检查器">
      <header>
        <div>
          <small>{track.name}</small>
          <h3>{clip.type === "text" ? clip.text?.text || "文字" : clip.ref || clip.id}</h3>
        </div>
        {track.locked && <Lock size={15} aria-label="轨道已锁定" />}
      </header>
      <label>
        音量
        <input
          type="range"
          min={0}
          max={200}
          value={clip.volume}
          disabled={clip.type === "image" || clip.type === "text"}
          onChange={(event) => patch({ volume: Number(event.target.value) })}
        />
      </label>
      {clip.overlay && (
        <fieldset>
          <legend>叠加画面</legend>
          <label>
            横向位置
            <input
              type="range"
              min={0}
              max={100}
              value={clip.overlay.x}
              onChange={(event) =>
                patch({ overlay: { ...overlayValue, x: Number(event.target.value) } })
              }
            />
          </label>
          <label>
            纵向位置
            <input
              type="range"
              min={0}
              max={100}
              value={clip.overlay.y}
              onChange={(event) =>
                patch({ overlay: { ...overlayValue, y: Number(event.target.value) } })
              }
            />
          </label>
          <label>
            大小
            <input
              type="range"
              min={10}
              max={100}
              value={clip.overlay.scale}
              onChange={(event) =>
                patch({ overlay: { ...overlayValue, scale: Number(event.target.value) } })
              }
            />
          </label>
          <label>
            不透明度
            <input
              type="range"
              min={0}
              max={100}
              value={clip.overlay.opacity}
              onChange={(event) =>
                patch({ overlay: { ...overlayValue, opacity: Number(event.target.value) } })
              }
            />
          </label>
        </fieldset>
      )}
      {clip.text && (
        <fieldset>
          <legend>文字</legend>
          <label>
            内容
            <textarea
              value={clip.text.text}
              onChange={(event) =>
                patch({ text: { ...textValue, text: event.target.value || " " } })
              }
            />
          </label>
          <label>
            位置
            <select
              value={clip.text.pos}
              onChange={(event) =>
                patch({
                  text: { ...textValue, pos: event.target.value as "top" | "middle" | "bottom" },
                })
              }
            >
              <option value="top">顶部</option>
              <option value="middle">中间</option>
              <option value="bottom">底部</option>
            </select>
          </label>
          <label>
            字号
            <input
              type="range"
              min={60}
              max={180}
              value={clip.text.size}
              onChange={(event) =>
                patch({ text: { ...textValue, size: Number(event.target.value) } })
              }
            />
          </label>
        </fieldset>
      )}
    </aside>
  );
}

function MediaShelf({
  assets,
  segments,
  jobs,
  projectHandle,
  onAdd,
  onAddTake,
  onImport,
  makeTakeClip,
}: {
  assets: readonly ProjectAsset[];
  segments: NonNullable<DramaDocument["segments"]>;
  jobs: ReadonlyMap<string, GenerationJob[]>;
  projectHandle: string;
  onAdd: (asset: ProjectAsset) => void;
  onAddTake: (
    segmentId: string,
    taskId: string,
    asset: ProjectAsset,
    followChosen: boolean,
  ) => void;
  onImport: () => void;
  makeTakeClip: (
    segmentId: string,
    taskId: string,
    asset: ProjectAsset,
    followChosen: boolean,
  ) => DramaClip;
}) {
  const [mode, setMode] = useState<"segments" | "assets">("segments");
  const usable = assets.filter(
    (asset) =>
      asset.availability === "ready" && ["video", "image", "audio"].includes(asset.mediaType),
  );
  return (
    <section className="df-media" aria-label="项目素材">
      <div className="df-media-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "segments"}
          onClick={() => setMode("segments")}
        >
          片段
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "assets"}
          onClick={() => setMode("assets")}
        >
          画布素材
        </button>
        <span />
        {mode === "assets" && (
          <button type="button" className="df-media-import" onClick={onImport}>
            <FolderOpen size={14} aria-hidden="true" /> 导入
          </button>
        )}
      </div>
      <div className="df-media-scroll">
        {mode === "segments" ? (
          segments.map((segment) => {
            const takes = (jobs.get(`seg:${segment.id}`) ?? [])
              .filter((job) => job.status === "succeeded")
              .flatMap((job) =>
                job.outputs.flatMap((output) => {
                  if (output.kind !== "video") return [];
                  const asset = assets.find(
                    (item) =>
                      item.assetId === output.assetId &&
                      item.availability === "ready" &&
                      item.mediaType === "video",
                  );
                  return asset ? [{ job, asset }] : [];
                }),
              );
            if (!takes.length) return null;
            return (
              <section className="df-media-section" key={segment.id}>
                <h4>
                  镜头 {String(segment.seq + 1).padStart(2, "0")} ·{" "}
                  {segment.seconds ? `${segment.seconds}s` : "片段"}
                </h4>
                <div className="df-media-grid">
                  {takes.map(({ job, asset }, index) => (
                    <MediaCard
                      key={`${segment.id}:${job.id}`}
                      asset={asset}
                      projectHandle={projectHandle}
                      label={`版本 ${index + 1}`}
                      badge={segment.chosen_task_id === job.id ? "已采用" : undefined}
                      onAdd={() =>
                        onAddTake(segment.id, job.id, asset, segment.chosen_task_id === job.id)
                      }
                      dragClip={makeTakeClip(
                        segment.id,
                        job.id,
                        asset,
                        segment.chosen_task_id === job.id,
                      )}
                    />
                  ))}
                </div>
              </section>
            );
          })
        ) : (
          <div className="df-media-grid">
            {usable.map((asset) => (
              <MediaCard
                key={asset.assetId}
                asset={asset}
                projectHandle={projectHandle}
                onAdd={() => onAdd(asset)}
              />
            ))}
            {!usable.length && (
              <p className="df-media-empty">项目里还没有可用的视频、图片或音频。</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function MediaCard({
  asset,
  projectHandle,
  label,
  badge,
  onAdd,
  dragClip,
}: {
  asset: ProjectAsset;
  projectHandle: string;
  label?: string;
  badge?: string;
  onAdd: () => void;
  dragClip?: DramaClip;
}) {
  const thumb = useLocalPreviewResult(projectHandle, asset.assetId, "thumb");
  return (
    <article
      className="df-media-card"
      draggable
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "copy";
        if (dragClip)
          event.dataTransfer.setData("application/x-link-drama-clip", JSON.stringify(dragClip));
        event.dataTransfer.setData("application/x-link-drama-asset", asset.assetId);
      }}
    >
      <div>
        {badge && <b className="df-media-badge">{badge}</b>}
        {thumb ? (
          <img src={thumb} alt="" draggable={false} />
        ) : asset.mediaType === "audio" ? (
          <AudioLines />
        ) : (
          <Film />
        )}
      </div>
      <span title={label ?? asset.displayName}>{label ?? asset.displayName}</span>
      <small>
        {asset.mediaType === "video" ? "视频" : asset.mediaType === "image" ? "图片" : "音频"}
      </small>
      <button type="button" onClick={onAdd} aria-label={`添加 ${asset.displayName} 到时间线`}>
        <Plus size={14} aria-hidden="true" />
      </button>
    </article>
  );
}

function Timeline({
  timeline,
  selected,
  playheadMs,
  zoom,
  assets,
  onSelect,
  onChange,
  onSeek,
  onMarquee,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSplit,
  onRemove,
  onAddText,
  onZoomChange,
  snapEnabled,
  onToggleSnap,
  onToggleTrack,
  onAddTrack,
  onRemoveTrack,
}: {
  timeline: DramaTimeline;
  selected: ReadonlySet<string>;
  playheadMs: number;
  zoom: number;
  assets: readonly ProjectAsset[];
  onSelect: (ids: Set<string>) => void;
  onChange: (timeline: DramaTimeline) => void;
  onSeek: (ms: number) => void;
  onMarquee: (ids: Set<string>) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSplit: () => void;
  onRemove: () => void;
  onAddText: (trackId?: string) => void;
  onZoomChange: (value: number) => void;
  snapEnabled: boolean;
  onToggleSnap: () => void;
  onToggleTrack: (trackId: string, key: "muted" | "hidden" | "locked") => void;
  onAddTrack: (kind: Exclude<DramaTrack["kind"], "main">) => void;
  onRemoveTrack: (trackId: string) => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const pxPerMs = zoom / 1000;
  const duration = Math.max(15_000, timelineDuration(timeline) + 3000);
  const [viewportWidth, setViewportWidth] = useState(0);
  useEffect(() => {
    const node = area.current;
    if (!node) return;
    const update = () => setViewportWidth(node.clientWidth);
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const width = Math.max(
    240,
    viewportWidth - LABEL_WIDTH,
    Math.ceil(duration * pxPerMs) + RULER_TAIL,
  );
  const gridStep = `${Math.max(1, 2000 * pxPerMs)}px`;
  const drag = useRef<{
    id: string;
    x: number;
    startMs: number;
    trackId: string;
    original: DramaTimeline;
    next: DramaTimeline;
  } | null>(null);
  const trim = useRef<{
    id: string;
    edge: "start" | "end";
    x: number;
    original: DramaTimeline;
    next: DramaTimeline;
  } | null>(null);
  const marquee = useRef<{ x: number; startMs: number } | null>(null);
  const [dragPreview, setDragPreview] = useState<DramaTimeline | null>(null);
  const [marqueeBox, setMarqueeBox] = useState<{ left: number; width: number }>();
  const [shortcutOpen, setShortcutOpen] = useState(false);
  const [addTrackOpen, setAddTrackOpen] = useState(false);
  const [trackMenu, setTrackMenu] = useState<string | null>(null);
  const displayedTimeline = dragPreview ?? timeline;

  const timeAt = (clientX: number) => {
    const rect = area.current?.getBoundingClientRect();
    if (!rect || !area.current) return 0;
    return Math.max(0, (clientX - rect.left + area.current.scrollLeft - LABEL_WIDTH) / pxPerMs);
  };

  function pointerMove(event: PointerEvent) {
    if (drag.current) {
      const delta = (event.clientX - drag.current.x) / pxPerMs;
      const hover = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>("[data-track-id]");
      const targetId = hover?.dataset.trackId ?? drag.current.trackId;
      drag.current.next = moveClip(
        drag.current.original,
        drag.current.id,
        targetId,
        drag.current.startMs + delta,
        snapEnabled,
        playheadMs,
      );
      setDragPreview(drag.current.next);
      return;
    }
    if (trim.current) {
      const deltaMs = (event.clientX - trim.current.x) / pxPerMs;
      const trimmed = findClip(trim.current.original, trim.current.id)?.clip;
      const asset = trimmed ? assetForClip(trimmed, assets) : undefined;
      const rawDuration = asset?.metadata.durationMs;
      const durationMs = typeof rawDuration === "number" ? rawDuration : undefined;
      trim.current.next = trimClip(
        trim.current.original,
        trim.current.id,
        trim.current.edge,
        deltaMs,
        durationMs,
      );
      setDragPreview(trim.current.next);
      return;
    }
    if (marquee.current) {
      const current = timeAt(event.clientX);
      const left = Math.min(marquee.current.startMs, current) * pxPerMs;
      const rangeWidth = Math.abs(current - marquee.current.startMs) * pxPerMs;
      setMarqueeBox({ left, width: rangeWidth });
      onMarquee(clipsInRange(timeline, marquee.current.startMs, current));
    }
  }
  function pointerUp() {
    if (drag.current && drag.current.next !== drag.current.original) onChange(drag.current.next);
    if (trim.current && trim.current.next !== trim.current.original) onChange(trim.current.next);
    drag.current = null;
    trim.current = null;
    setDragPreview(null);
    marquee.current = null;
    setMarqueeBox(undefined);
    window.removeEventListener("pointermove", pointerMove);
    window.removeEventListener("pointerup", pointerUp);
  }

  return (
    <section className="df-timeline" aria-label="多轨时间线">
      <div className="df-timeline-toolbar" role="toolbar" aria-label="时间线工具">
        <button type="button" aria-label="撤销" disabled={!canUndo} onClick={onUndo}>
          <Undo2 size={16} />
        </button>
        <button type="button" aria-label="重做" disabled={!canRedo} onClick={onRedo}>
          <Redo2 size={16} />
        </button>
        <i />
        <button type="button" aria-label="拆分" disabled={selected.size !== 1} onClick={onSplit}>
          <Scissors size={15} />
        </button>
        <button type="button" aria-label="删除" disabled={!selected.size} onClick={onRemove}>
          <Trash2 size={15} />
        </button>
        <button type="button" aria-label="文字" onClick={() => onAddText()}>
          <Plus size={15} />
          <span className="sr-only">文字</span>
        </button>
        <span className="df-timeline-toolbar-spacer" />
        <button
          type="button"
          aria-label="吸附"
          aria-pressed={snapEnabled}
          className={snapEnabled ? "df-toolbar-active" : undefined}
          onClick={onToggleSnap}
        >
          <Lock size={15} />
        </button>
        <i />
        <button
          type="button"
          aria-label="缩小"
          onClick={() => onZoomChange(Math.max(MIN_PX_PER_SECOND, zoom - 8))}
        >
          <ZoomOut size={15} />
        </button>
        <input
          aria-label="缩放"
          type="range"
          min={MIN_PX_PER_SECOND}
          max={MAX_PX_PER_SECOND}
          value={zoom}
          onChange={(event) => onZoomChange(Number(event.target.value))}
        />
        <button
          type="button"
          aria-label="放大"
          onClick={() => onZoomChange(Math.min(MAX_PX_PER_SECOND, zoom + 8))}
        >
          <ZoomIn size={15} />
        </button>
        <button
          type="button"
          aria-label="适配宽度"
          onClick={() => {
            const available = Math.max(320, (area.current?.clientWidth ?? 720) - LABEL_WIDTH);
            const fitted = (available / Math.max(15_000, timelineDuration(timeline) + 3000)) * 1000;
            onZoomChange(
              Math.max(MIN_PX_PER_SECOND, Math.min(MAX_PX_PER_SECOND, Math.round(fitted))),
            );
          }}
        >
          <Maximize2 size={15} />
        </button>
        <button
          type="button"
          aria-label="快捷键"
          aria-expanded={shortcutOpen}
          onClick={() => setShortcutOpen((value) => !value)}
        >
          <HelpCircle size={15} />
        </button>
        {shortcutOpen && (
          <div className="df-shortcut-popover" role="note">
            Space 播放/暂停 · ⌘/Ctrl+Z 撤销 · Delete 删除 · S 拆分 · N 吸附 · Q/W 裁到播放头 · Esc
            取消选择
          </div>
        )}
      </div>
      <section
        ref={area}
        className="df-timeline-scroll"
        aria-label="时间线编辑区域"
        onPointerDown={(event) => {
          if ((event.target as HTMLElement).closest(".df-clip, .df-track-head")) return;
          const startMs = timeAt(event.clientX);
          if (event.shiftKey) {
            marquee.current = { x: event.clientX, startMs };
            onSelect(new Set());
            window.addEventListener("pointermove", pointerMove);
            window.addEventListener("pointerup", pointerUp);
          } else onSeek(startMs);
        }}
      >
        <div className="df-timeline-inner" style={{ width: LABEL_WIDTH + width }}>
          <div className="df-ruler-head">
            <button
              type="button"
              aria-label="新增轨道"
              aria-expanded={addTrackOpen}
              onClick={() => setAddTrackOpen((open) => !open)}
            >
              <Plus size={12} /> 轨道
            </button>
            {addTrackOpen && (
              <div className="df-add-track-menu" role="menu">
                {(
                  [
                    ["overlay", "叠加轨道", Layers],
                    ["text", "字幕轨道", Captions],
                    ["audio", "音频轨道", AudioLines],
                  ] as const
                ).map(([kind, label, Icon]) => (
                  <button
                    type="button"
                    role="menuitem"
                    key={kind}
                    disabled={
                      displayedTimeline.tracks.filter((track) => track.kind === kind).length >=
                      DRAMA_TRACK_LIMIT[kind]
                    }
                    onClick={() => {
                      onAddTrack(kind);
                      setAddTrackOpen(false);
                    }}
                  >
                    <Icon size={14} /> {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="df-ruler" style={{ width }}>
            {Array.from({ length: Math.ceil(duration / 2000) + 1 }, (_, index) => index * 2000).map(
              (timeMs) => (
                <span key={timeMs} style={{ left: timeMs * pxPerMs }}>
                  {clock(timeMs)}
                </span>
              ),
            )}
          </div>
          {displayedTimeline.tracks.map((track, trackIndex) => (
            <div
              className="df-track-row"
              key={track.id}
              style={{ minHeight: TRACK_HEIGHT[track.kind] }}
            >
              <div className="df-track-head">
                <b>
                  {track.kind === "main"
                    ? "V1"
                    : track.kind === "overlay"
                      ? "V2"
                      : track.kind === "text"
                        ? "T1"
                        : `A${
                            displayedTimeline.tracks
                              .slice(0, trackIndex + 1)
                              .filter((item) => item.kind === "audio").length
                          }`}
                </b>
                <span>{track.name}</span>
                {track.kind === "main" && <Lock size={12} aria-label="首尾相接" />}
                {track.kind === "text" && (
                  <button
                    type="button"
                    title="在播放头处加字幕"
                    aria-label="在播放头处加字幕"
                    onClick={() => onAddText(track.id)}
                  >
                    <Plus size={13} />
                  </button>
                )}
                {(track.kind === "overlay" || track.kind === "text") && (
                  <button
                    type="button"
                    title={track.hidden ? "显示" : "隐藏"}
                    aria-label={track.hidden ? "显示" : "隐藏"}
                    aria-pressed={track.hidden}
                    onClick={() => onToggleTrack(track.id, "hidden")}
                  >
                    {track.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                )}
                {track.kind !== "text" && (
                  <button
                    type="button"
                    title={track.muted ? "取消静音" : track.kind === "main" ? "整轨静音" : "静音"}
                    aria-label={
                      track.muted ? "取消静音" : track.kind === "main" ? "整轨静音" : "静音"
                    }
                    aria-pressed={track.muted}
                    onClick={() => onToggleTrack(track.id, "muted")}
                  >
                    {track.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                  </button>
                )}
                {track.kind !== "main" && (
                  <button
                    type="button"
                    title={track.locked ? "解锁" : "锁定"}
                    aria-label={track.locked ? "解锁" : "锁定"}
                    aria-pressed={track.locked}
                    onClick={() => onToggleTrack(track.id, "locked")}
                  >
                    {track.locked ? <LockKeyhole size={13} /> : <LockKeyholeOpen size={13} />}
                  </button>
                )}
                {track.kind !== "main" && (
                  <div className="df-track-more">
                    <button
                      type="button"
                      title="更多"
                      aria-label="更多"
                      aria-expanded={trackMenu === track.id}
                      onClick={() => setTrackMenu((id) => (id === track.id ? null : track.id))}
                    >
                      <MoreHorizontal size={14} />
                    </button>
                    {trackMenu === track.id && (
                      <div role="menu">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onRemoveTrack(track.id);
                            setTrackMenu(null);
                          }}
                        >
                          删除轨道
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              <fieldset
                className="df-track-lane"
                data-track-id={track.id}
                style={{ width, "--df-grid-step": gridStep } as CSSProperties}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event: DragEvent<HTMLFieldSetElement>) => {
                  event.preventDefault();
                  const assetId = event.dataTransfer.getData("application/x-link-drama-asset");
                  const asset = assets.find((item) => item.assetId === assetId);
                  if (!asset) return;
                  let clip = clipFromAsset(asset);
                  const serialized = event.dataTransfer.getData("application/x-link-drama-clip");
                  if (serialized) {
                    try {
                      const parsed = JSON.parse(serialized) as DramaClip;
                      if (parsed.host?.assetId === asset.assetId) clip = parsed;
                    } catch {
                      // Fall back to a regular asset clip when the drag payload is invalid.
                    }
                  }
                  onChange(
                    insertAssetClip(timeline, track.id, clip, timeAt(event.clientX), playheadMs),
                  );
                }}
              >
                <legend>{track.name}轨道</legend>
                {track.clips.map((clip) => {
                  const left = clip.startMs * pxPerMs;
                  const clipWidth = Math.max(18, clipDuration(clip) * pxPerMs);
                  const asset = assetForClip(clip, assets);
                  return (
                    <div
                      key={clip.id}
                      className="df-clip"
                      data-kind={clip.type}
                      data-selected={selected.has(clip.id) || undefined}
                      style={{ left, width: clipWidth }}
                      title={asset?.displayName ?? clip.text?.text ?? clip.ref ?? clip.id}
                      onPointerDown={(event: ReactPointerEvent<HTMLDivElement>) => {
                        if ((event.target as HTMLElement).closest("[data-trim]")) return;
                        event.stopPropagation();
                        drag.current = {
                          id: clip.id,
                          x: event.clientX,
                          startMs: clip.startMs,
                          trackId: track.id,
                          original: timeline,
                          next: timeline,
                        };
                        setDragPreview(timeline);
                        window.addEventListener("pointermove", pointerMove);
                        window.addEventListener("pointerup", pointerUp);
                      }}
                    >
                      <button
                        type="button"
                        data-trim="start"
                        className="df-trim df-trim-start"
                        aria-label="调整片段起点"
                        onPointerDown={(event) => {
                          event.stopPropagation();
                          trim.current = {
                            id: clip.id,
                            edge: "start",
                            x: event.clientX,
                            original: timeline,
                            next: timeline,
                          };
                          setDragPreview(timeline);
                          window.addEventListener("pointermove", pointerMove);
                          window.addEventListener("pointerup", pointerUp);
                        }}
                      />
                      <button
                        type="button"
                        className="df-clip-select"
                        aria-pressed={selected.has(clip.id)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            onSeek(clip.startMs);
                          }
                        }}
                        onClick={(event) => {
                          event.stopPropagation();
                          const next =
                            event.metaKey || event.ctrlKey ? new Set(selected) : new Set<string>();
                          if (next.has(clip.id)) next.delete(clip.id);
                          else next.add(clip.id);
                          onSelect(next);
                        }}
                      >
                        <span>{asset?.displayName ?? clip.text?.text ?? clip.type}</span>
                        <small>{(clipDuration(clip) / 1000).toFixed(1)}s</small>
                      </button>
                      <button
                        type="button"
                        data-trim="end"
                        className="df-trim df-trim-end"
                        aria-label="调整片段终点"
                        onPointerDown={(event) => {
                          event.stopPropagation();
                          trim.current = {
                            id: clip.id,
                            edge: "end",
                            x: event.clientX,
                            original: timeline,
                            next: timeline,
                          };
                          setDragPreview(timeline);
                          window.addEventListener("pointermove", pointerMove);
                          window.addEventListener("pointerup", pointerUp);
                        }}
                      />
                    </div>
                  );
                })}
              </fieldset>
            </div>
          ))}
          <div
            className="df-playhead"
            style={{ left: LABEL_WIDTH + playheadMs * pxPerMs }}
            aria-hidden="true"
          />
          {marqueeBox && (
            <div
              className="df-marquee"
              style={{
                left: LABEL_WIDTH + marqueeBox.left,
                width: marqueeBox.width,
                top: RULER_HEIGHT,
                bottom: 0,
              }}
            />
          )}
        </div>
      </section>
    </section>
  );
}

function Tour({ close }: { close: () => void }) {
  return (
    <div className="df-tour" role="dialog" aria-modal="true" aria-labelledby="df-tour-title">
      <div>
        <small>成片编辑器</small>
        <h2 id="df-tour-title">四步完成整集</h2>
        <ol>
          <li>
            <b>1</b>
            <span>
              <strong>挑素材</strong> 从项目素材拖到对应轨道。
            </span>
          </li>
          <li>
            <b>2</b>
            <span>
              <strong>精剪</strong> 拖动片段、裁边，播放头处可拆分。
            </span>
          </li>
          <li>
            <b>3</b>
            <span>
              <strong>预览</strong> 画面、叠加、字幕和已有音频同步播放。
            </span>
          </li>
          <li>
            <b>4</b>
            <span>
              <strong>导出</strong> 选择清晰度和帧率，再合成整集。
            </span>
          </li>
        </ol>
        <p>
          快捷键：Space 播放/暂停，⌘/Ctrl+Z 撤销，Delete 删除，S 在播放头拆分，N 切换吸附，Q/W
          裁到播放头，Esc 取消选择。
        </p>
        <button type="button" className="dp-action dp-primary" onClick={close}>
          开始编辑
        </button>
      </div>
    </div>
  );
}

export function DramaFinalArea({
  doc,
  episode,
  editor,
  projectHandle,
  saved,
  studio,
  select: _select,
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
  const ratio = (doc.ratio || "9:16").split(":").map(Number);
  const portrait = ratio.length !== 2 || (ratio[0] ?? 0) <= (ratio[1] ?? 0);
  const no = episode.episode_no;
  const segments = useMemo(
    () =>
      (doc.segments ?? []).filter((item) => item.episode_no === no).sort((a, b) => a.seq - b.seq),
    [doc.segments, no],
  );
  const chosen = useMemo(
    () => playableClips(segments, editor.jobs, editor.assets),
    [segments, editor.jobs, editor.assets],
  );
  const initial = useMemo(
    () => episode.timeline ?? defaultTimeline(chosen),
    [episode.timeline, chosen],
  );
  const [timeline, setTimeline] = useState<DramaTimeline>(initial);
  const [undo, setUndo] = useState<DramaTimeline[]>([]);
  const [redo, setRedo] = useState<DramaTimeline[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [playheadMs, setPlayheadMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(44);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [spec, setSpec] = useState<DramaExportSpec>(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem(SPEC_KEY) ?? "null",
      ) as Partial<DramaExportSpec> | null;
      return saved &&
        [360, 720, 1080].includes(saved.resolution ?? 0) &&
        [24, 25, 30, 60].includes(saved.fps ?? 0)
        ? {
            resolution: saved.resolution as DramaExportSpec["resolution"],
            fps: saved.fps as DramaExportSpec["fps"],
          }
        : (episode.final_spec ?? { resolution: 720, fps: 30 });
    } catch {
      return episode.final_spec ?? { resolution: 720, fps: 30 };
    }
  });
  const [message, setMessage] = useState("");
  const [, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tour, setTour] = useState(() => localStorage.getItem(TOUR_KEY) !== "seen");
  const [mediaMode, setMediaMode] = useState<"media" | "props">("media");
  const [exportOpen, setExportOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(
    () => localStorage.getItem(FULLSCREEN_KEY) === "true",
  );
  const [exportPhase, setExportPhase] = useState<
    "idle" | "saving" | "composing" | "downloading" | "done" | "failed"
  >("idle");
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const operationId = useRef<string | undefined>(undefined);
  const exportDialogRef = useRef<HTMLElement>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  const latestTimeline = useRef(timeline);
  const previewClock = useRef<number | undefined>(undefined);
  const timelineRevision = useRef(episode.timeline?.revision ?? 0);
  const activeEpisode = useRef(no);
  const timelineDirty = useRef(false);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const handledComposeJob = useRef<string | null>(null);
  const expectedComposeJob = useRef<string | null>(null);
  const portraitColumns = useDefaultLayout({
    id: "link-drama-final-portrait-v2",
    panelIds: ["edit", "preview"],
  });
  const portraitRows = useDefaultLayout({
    id: "link-drama-final-portrait-rows-v2",
    panelIds: ["media", "timeline"],
  });
  const landscapeColumns = useDefaultLayout({
    id: "link-drama-final-landscape-v3",
    panelIds: ["edit", "preview"],
  });
  useDramaFlush(async () => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    if (!timelineDirty.current) return;
    if (!(await saveTimeline(latestTimeline.current)))
      throw new Error("时间线尚未保存；请处理错误后再离开。");
  });

  const latestJob = doc.jobs
    ?.filter((job) => job.step === "compose" && job.episodes.includes(no))
    .at(-1);
  const running = latestJob?.status === "queued" || latestJob?.status === "running";
  useEffect(() => {
    if (!exportOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    exportDialogRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExportOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("keydown", closeOnEscape);
      previous?.focus();
    };
  }, [exportOpen]);
  const chosenSignature = segments
    .map((segment) => `${segment.id}:${segment.chosen_task_id ?? ""}`)
    .join("|");
  const previousChosenSignature = useRef(chosenSignature);
  useEffect(() => {
    if (exportPhase !== "composing" || !latestJob || latestJob.id !== expectedComposeJob.current)
      return;
    if (latestJob.status === "failed" || latestJob.status === "canceled") {
      setExportPhase("failed");
      setMessage(
        latestJob.error_message ||
          (latestJob.status === "canceled" ? "合成已取消。" : "合成失败，请重试。"),
      );
      return;
    }
    if (latestJob.status !== "succeeded" || handledComposeJob.current === latestJob.id) return;
    handledComposeJob.current = latestJob.id;
    setExportPhase("downloading");
    const finalAssetId = doc.episodes.find((item) => item.episode_no === no)?.final_asset_id;
    if (!finalAssetId) {
      setExportPhase("failed");
      setMessage("合成已完成，但没有找到成片素材。");
      return;
    }
    void window.desktop.projects
      .saveAssetCopy({ projectHandle, assetId: finalAssetId })
      .then((result) => {
        if (!result.ok) {
          setMessage(result.error.message || result.error.code);
          setExportPhase("failed");
        } else {
          setExportPhase("done");
        }
      })
      .catch((error: unknown) => {
        setMessage(error instanceof Error ? error.message : "下载成片失败，请重试。");
        setExportPhase("failed");
      });
  }, [doc.episodes, exportPhase, latestJob, no, projectHandle]);
  const invalidChosen = segments.some(
    (segment) => segment.chosen_task_id && !chosen.some((clip) => clip.id === segment.id),
  );
  const hasMain = !!mainTrack(timeline)?.clips.length;
  const exportReason = invalidChosen
    ? t("dramaInternal.final.invalidChosen", locale)
    : !hasMain
      ? "主画面轨还没有片段。"
      : "";

  useEffect(() => {
    setSyncNotice(null);
  }, [episode.episode_no]);

  useEffect(() => {
    if (activeEpisode.current === episode.episode_no && timelineDirty.current) return;
    activeEpisode.current = episode.episode_no;
    timelineDirty.current = false;
    setTimeline(initial);
    latestTimeline.current = initial;
    timelineRevision.current = initial.revision;
    setUndo([]);
    setRedo([]);
    setSelected(new Set());
  }, [doc.revision, episode.episode_no, initial]);

  const saveTimeline = useCallback(
    async (next: DramaTimeline) => {
      let succeeded = false;
      setSaving(true);
      saveQueue.current = saveQueue.current
        .catch(() => undefined)
        .then(async () => {
          const expectedRevision = timelineRevision.current;
          try {
            const result = await window.desktop.projects.drama({
              projectHandle,
              saveTimeline: {
                episodeNo: no,
                episodeOrder: doc.episode_order ?? 0,
                expectedRevision,
                timeline: { ...next, revision: expectedRevision },
              },
            });
            if (result.ok && result.value) {
              const savedEpisode = result.value.episodes.find((item) => item.episode_no === no);
              timelineRevision.current = savedEpisode?.timeline?.revision ?? expectedRevision + 1;
              if (latestTimeline.current === next && savedEpisode?.timeline) {
                latestTimeline.current = savedEpisode.timeline;
                setTimeline(savedEpisode.timeline);
                timelineDirty.current = false;
              }
              saved(result.value);
              succeeded = true;
            } else {
              setMessage(
                result.ok ? "时间线保存失败，请重试。" : result.error.message || result.error.code,
              );
            }
          } catch (error) {
            setMessage(error instanceof Error ? error.message : "时间线保存失败，请重试。");
          } finally {
            setSaving(false);
          }
        });
      await saveQueue.current;
      return succeeded;
    },
    [doc.episode_order, no, projectHandle, saved],
  );

  const commit = useCallback(
    (next: DramaTimeline) => {
      if (next === latestTimeline.current) return;
      setUndo((items) => [...items.slice(-49), latestTimeline.current]);
      setRedo([]);
      latestTimeline.current = next;
      timelineDirty.current = true;
      setTimeline(next);
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => void saveTimeline(next), 420);
    },
    [saveTimeline],
  );
  useEffect(() => {
    if (previousChosenSignature.current === chosenSignature) return;
    previousChosenSignature.current = chosenSignature;
    const chosenBySegment = new Map(
      segments.flatMap((segment) => {
        const taskId = segment.chosen_task_id;
        if (!taskId) return [];
        const job = editor.jobs
          .get(`seg:${segment.id}`)
          ?.find((item) => item.id === taskId && item.status === "succeeded");
        const output = job?.outputs.find((item) => item.kind === "video");
        if (output?.kind !== "video") return [];
        const asset = editor.assets.find(
          (item) => item.assetId === output.assetId && item.availability === "ready",
        );
        return asset ? [[segment.id, { taskId, asset }] as const] : [];
      }),
    );
    const current = latestTimeline.current;
    let changed = false;
    const tracks = current.tracks.map((track) => {
      if (track.kind !== "main") return track;
      const clips = track.clips.map((clip) => {
        if (clip.host?.kind !== "segment" || !clip.host.followChosen) return clip;
        const next = chosenBySegment.get(clip.host.segmentId ?? "");
        if (!next || clip.host.taskId === next.taskId) return clip;
        changed = true;
        return {
          ...clip,
          ref: `take:${next.taskId}`,
          inMs: 0,
          outMs: Math.max(500, Number(next.asset.metadata.durationMs ?? clip.outMs)),
          host: {
            kind: "segment" as const,
            segmentId: clip.host.segmentId,
            taskId: next.taskId,
            assetId: next.asset.assetId,
            followChosen: true,
          },
        };
      });
      return changed ? { ...track, clips } : track;
    });
    if (changed) {
      commit({ ...current, revision: current.revision + 1, tracks });
      setSyncNotice("片场采用已更新，已同步跟随片段");
    }
  }, [chosenSignature, commit, editor.assets, editor.jobs, segments]);

  useEffect(() => () => window.clearTimeout(saveTimer.current), []);

  const undoOnce = useCallback(() => {
    const previous = undo.at(-1);
    if (!previous) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    setUndo((items) => items.slice(0, -1));
    setRedo((items) => [...items, latestTimeline.current]);
    latestTimeline.current = previous;
    setTimeline(previous);
    void saveTimeline(previous);
  }, [saveTimeline, undo]);
  const redoOnce = useCallback(() => {
    const next = redo.at(-1);
    if (!next) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    setRedo((items) => items.slice(0, -1));
    setUndo((items) => [...items, latestTimeline.current]);
    latestTimeline.current = next;
    setTimeline(next);
    void saveTimeline(next);
  }, [redo, saveTimeline]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (
        event.defaultPrevented ||
        target?.closest(
          "input, textarea, select, button, [contenteditable='true'], [role='button'], [role='dialog'], [role='menu'], [role='menuitem']",
        )
      )
        return;
      if (event.code === "Space") {
        event.preventDefault();
        setPlaying((value) => !value);
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        event.shiftKey ? redoOnce() : undoOnce();
      } else if ((event.key === "Delete" || event.key === "Backspace") && selected.size) {
        event.preventDefault();
        commit(removeClips(latestTimeline.current, selected));
        setSelected(new Set());
      } else if (event.key.toLowerCase() === "s" && selected.size === 1) {
        event.preventDefault();
        const id = selected.values().next().value;
        if (!id) return;
        const next = splitClip(latestTimeline.current, id, playheadMs, crypto.randomUUID());
        commit(next);
      } else if (
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        event.key.toLowerCase() === "n"
      ) {
        setSnapEnabled((value) => !value);
      } else if (
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        (event.key.toLowerCase() === "q" || event.key.toLowerCase() === "w") &&
        selected.size === 1
      ) {
        const id = selected.values().next().value;
        if (!id) return;
        const found = findClip(latestTimeline.current, id);
        if (!found || found.clip.type === "text") return;
        const local = playheadMs - found.clip.startMs;
        if (local < FINAL_MIN_CLIP_MS || clipDuration(found.clip) - local < FINAL_MIN_CLIP_MS)
          return;
        event.preventDefault();
        const next =
          event.key.toLowerCase() === "q"
            ? trimClip(latestTimeline.current, id, "start", local)
            : trimClip(
                latestTimeline.current,
                id,
                "end",
                found.clip.inMs + local - found.clip.outMs,
              );
        commit(next);
      } else if (event.key === "Escape" && selected.size) {
        setSelected(new Set());
      } else if (event.key === "ArrowLeft")
        setPlayheadMs((value) => Math.max(0, value - (event.shiftKey ? 1000 : 100)));
      else if (event.key === "ArrowRight")
        setPlayheadMs((value) =>
          Math.min(timelineDuration(latestTimeline.current), value + (event.shiftKey ? 1000 : 100)),
        );
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [commit, playheadMs, redoOnce, selected, undoOnce]);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const tick = (now: number) => {
      const end = timelineDuration(latestTimeline.current);
      setPlayheadMs((value) => {
        const next = value + (now - last);
        if (next >= end) {
          setPlaying(false);
          return end;
        }
        return next;
      });
      last = now;
      previewClock.current = requestAnimationFrame(tick);
    };
    previewClock.current = requestAnimationFrame(tick);
    return () => {
      if (previewClock.current !== undefined) cancelAnimationFrame(previewClock.current);
    };
  }, [playing]);

  async function importMedia() {
    setMessage("");
    const pick = await window.desktop.dialogs.selectMedia({ projectHandle, multiSelect: true });
    if (!pick.ok || pick.value.cancelled) return;
    let revision = doc.revision;
    for (const file of pick.value.files) {
      const result = await window.desktop.projects.importAsset({
        projectHandle,
        operationId: crypto.randomUUID(),
        expectedRevision: revision,
        fileToken: file.fileToken,
      });
      if (!result.ok) {
        setMessage(result.error.message || result.error.code);
        return;
      }
      revision = result.value.revision;
      if ("asset" in result.value) editor.enroll?.(result.value.asset);
    }
  }

  function makeTakeClip(
    segmentId: string,
    taskId: string,
    asset: ProjectAsset,
    followChosen: boolean,
  ): DramaClip {
    const duration = asset.metadata.durationMs;
    return {
      ...clipFromAsset(asset),
      ref: `take:${taskId}`,
      outMs: Math.max(500, typeof duration === "number" && duration > 0 ? duration : 5000),
      host: { kind: "segment", segmentId, taskId, assetId: asset.assetId, followChosen },
    };
  }

  function commitAdded(next: DramaTimeline, clipId: string) {
    if (next === latestTimeline.current || !findClip(next, clipId)) return;
    commit(next);
    setSelected(new Set([clipId]));
    setMediaMode("props");
  }

  function addAsset(asset: ProjectAsset) {
    const target =
      asset.mediaType === "audio"
        ? timeline.tracks.find((track) => track.kind === "audio")
        : asset.mediaType === "video"
          ? mainTrack(timeline)
          : (timeline.tracks.find((track) => track.kind === "overlay") ?? mainTrack(timeline));
    if (!target) return;
    const clip = clipFromAsset(asset);
    commitAdded(insertAssetClip(timeline, target.id, clip, playheadMs, playheadMs), clip.id);
  }

  function addTake(segmentId: string, taskId: string, asset: ProjectAsset, followChosen: boolean) {
    const target = mainTrack(timeline);
    if (!target) return;
    const clip: DramaClip = {
      ...makeTakeClip(segmentId, taskId, asset, followChosen),
      startMs: target.clips.reduce((end, item) => Math.max(end, clipEnd(item)), 0),
    };
    commitAdded(insertAssetClip(timeline, target.id, clip, clip.startMs, playheadMs), clip.id);
  }

  async function compose() {
    if (busy || running || exportReason) return;
    setBusy(true);
    setMessage("");
    setExportPhase("saving");
    window.clearTimeout(saveTimer.current);
    try {
      if (!(await saveTimeline(latestTimeline.current))) {
        setExportPhase("failed");
        return;
      }
      const id = crypto.randomUUID();
      operationId.current = id;
      const result = await window.desktop.projects.drama({
        projectHandle,
        compose: {
          episodeNo: no,
          episodeOrder: doc.episode_order ?? 0,
          operationId: id,
          timelineRevision: timelineRevision.current,
          spec,
        },
      });
      if (!result.ok || !result.value) {
        setMessage(result.ok ? "合成未返回项目状态。" : result.error.message || result.error.code);
        setExportPhase("failed");
      } else {
        const composeJob = result.value.jobs
          ?.filter((job) => job.step === "compose" && job.episodes.includes(no))
          .at(-1);
        expectedComposeJob.current = composeJob?.id ?? null;
        if (!composeJob) {
          setMessage("合成任务未能进入项目状态，请重新导出。");
          setExportPhase("failed");
          return;
        }
        saved(result.value);
        setExportPhase("composing");
        setExportOpen(true);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "合成失败，请重试。");
      setExportPhase("failed");
    } finally {
      setBusy(false);
    }
  }

  async function cancelCompose() {
    if (!latestJob) return;
    try {
      const result = await window.desktop.projects.drama({
        projectHandle,
        cancelJob: latestJob.id,
      });
      if (!result.ok || !result.value)
        setMessage(result.ok ? "取消失败。" : result.error.message || result.error.code);
      else saved(result.value);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "取消失败。");
    }
  }

  async function exportFinal() {
    if (!episode.final_asset_id) return false;
    setBusy(true);
    try {
      const result = await window.desktop.projects.saveAssetCopy({
        projectHandle,
        assetId: episode.final_asset_id,
      });
      if (!result.ok) {
        setMessage(result.error.message || result.error.code);
        return false;
      }
      if (result.value.saved) setMessage(t("dramaInternal.final.exported", locale));
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "导出失败，请重试。");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function addText(trackId?: string) {
    setMessage("");
    const track = trackId
      ? timeline.tracks.find((item) => item.id === trackId && item.kind === "text")
      : timeline.tracks.find((item) => item.kind === "text");
    if (trackId && !track) return;
    if (track?.locked) {
      setMessage("字幕轨已锁定，请先解锁再添加字幕。");
      return;
    }
    const startMs = Math.max(0, Math.round(playheadMs));
    let duration = DRAMA_TEXT_DEFAULT_MS;
    if (track) {
      const blocked = track.clips.some(
        (item) => startMs < clipEnd(item) && item.startMs < startMs + DRAMA_MIN_CLIP_MS,
      );
      if (blocked) {
        setMessage("播放头处已有字幕，请换一个位置。");
        return;
      }
      const nextStart = track.clips
        .filter((item) => item.startMs > startMs)
        .reduce((nearest, item) => Math.min(nearest, item.startMs), Number.POSITIVE_INFINITY);
      duration = Math.max(DRAMA_MIN_CLIP_MS, Math.min(DRAMA_TEXT_DEFAULT_MS, nextStart - startMs));
    }
    const textTrack = track ?? {
      id: `text-${crypto.randomUUID()}`,
      kind: "text" as const,
      name: "字幕",
      muted: false,
      hidden: false,
      locked: false,
      clips: [],
    };
    const clip: DramaClip = {
      id: crypto.randomUUID(),
      type: "text",
      ref: null,
      startMs,
      inMs: 0,
      outMs: duration,
      muted: false,
      volume: 100,
      fadeInMs: 0,
      fadeOutMs: 0,
      overlay: null,
      text: { text: "输入文字", style: "subtitle", pos: "bottom", size: 100 },
      host: null,
    };
    const next = track
      ? {
          ...timeline,
          revision: timeline.revision + 1,
          tracks: timeline.tracks.map((item) =>
            item.id === track.id
              ? { ...item, clips: [...item.clips, clip].sort((a, b) => a.startMs - b.startMs) }
              : item,
          ),
        }
      : {
          ...timeline,
          revision: timeline.revision + 1,
          tracks: [{ ...textTrack, clips: [clip] }, ...timeline.tracks],
        };
    commit(next);
    setSelected(new Set([clip.id]));
    setMediaMode("props");
  }
  function changeSpec(next: DramaExportSpec) {
    setSpec(next);
    try {
      localStorage.setItem(SPEC_KEY, JSON.stringify(next));
    } catch {
      // The current choice remains available for this editor session.
    }
  }
  function toggleFullscreen() {
    const next = !fullscreen;
    setFullscreen(next);
    try {
      localStorage.setItem(FULLSCREEN_KEY, String(next));
    } catch {
      // Fullscreen still works until the editor closes.
    }
  }
  async function startExport() {
    setMessage("");
    if (
      episode.final_asset_id &&
      episode.final_spec?.resolution === spec.resolution &&
      episode.final_spec.fps === spec.fps &&
      episode.final_timeline_revision === timeline.revision
    ) {
      setExportPhase("downloading");
      setExportPhase((await exportFinal()) ? "done" : "failed");
      return;
    }
    await compose();
  }

  const selectedId = selected.size === 1 ? (selected.values().next().value ?? null) : null;
  const editPanel = (
    <div className="df-edit-panel">
      <div className="df-panel-tabs">
        <button
          type="button"
          aria-pressed={mediaMode === "media"}
          onClick={() => setMediaMode("media")}
        >
          素材
        </button>
        <button
          type="button"
          aria-pressed={mediaMode === "props"}
          onClick={() => setMediaMode("props")}
        >
          属性
        </button>
      </div>
      {mediaMode === "media" ? (
        <MediaShelf
          segments={segments}
          jobs={editor.jobs}
          assets={editor.assets}
          projectHandle={projectHandle}
          onAdd={addAsset}
          onAddTake={addTake}
          onImport={() => void importMedia()}
          makeTakeClip={makeTakeClip}
        />
      ) : (
        <Inspector timeline={timeline} selectedId={selectedId} update={commit} />
      )}
    </div>
  );
  const timelinePanel = (
    <Timeline
      timeline={timeline}
      selected={selected}
      playheadMs={playheadMs}
      zoom={zoom}
      assets={editor.assets}
      onSelect={(ids) => {
        setSelected(ids);
        if (ids.size === 1) setMediaMode("props");
      }}
      onMarquee={(ids) => setSelected(ids)}
      onChange={commit}
      onSeek={setPlayheadMs}
      canUndo={undo.length > 0}
      canRedo={redo.length > 0}
      onUndo={undoOnce}
      onRedo={redoOnce}
      onSplit={() => {
        if (selectedId) commit(splitClip(timeline, selectedId, playheadMs, crypto.randomUUID()));
      }}
      onRemove={() => {
        commit(removeClips(timeline, selected));
        setSelected(new Set());
      }}
      onAddText={addText}
      onZoomChange={setZoom}
      snapEnabled={snapEnabled}
      onToggleSnap={() => setSnapEnabled((value) => !value)}
      onToggleTrack={(trackId, key) => {
        const track = timeline.tracks.find((item) => item.id === trackId);
        if (track)
          commit({
            ...timeline,
            revision: timeline.revision + 1,
            tracks: timeline.tracks.map((item) =>
              item.id === trackId ? { ...item, [key]: !item[key] } : item,
            ),
          });
      }}
      onAddTrack={(kind) => {
        if (
          timeline.tracks.filter((track) => track.kind === kind).length >= DRAMA_TRACK_LIMIT[kind]
        )
          return;
        const index =
          kind === "overlay"
            ? timeline.tracks.findIndex((track) => track.kind === "main")
            : kind === "text"
              ? timeline.tracks.map((track) => track.kind).lastIndexOf("text") + 1
              : timeline.tracks.length;
        const added: DramaTrack = {
          id: crypto.randomUUID(),
          kind,
          ...(kind === "audio" ? { role: "sfx" as const } : {}),
          name: kind === "overlay" ? "叠加" : kind === "text" ? "字幕" : "音频",
          muted: false,
          hidden: false,
          locked: false,
          clips: [],
        };
        const tracks = [...timeline.tracks];
        tracks.splice(index < 0 ? tracks.length : index, 0, added);
        commit({ ...timeline, revision: timeline.revision + 1, tracks });
      }}
      onRemoveTrack={(trackId) => {
        commit({
          ...timeline,
          revision: timeline.revision + 1,
          tracks: timeline.tracks.filter((track) => track.id !== trackId),
        });
        setSelected(
          (current) =>
            new Set([...current].filter((id) => findClip(timeline, id)?.track.id !== trackId)),
        );
      }}
    />
  );
  const previewPanel = (
    <FinalPreview
      timeline={timeline}
      assets={editor.assets}
      projectHandle={projectHandle}
      ratio={doc.ratio || "9:16"}
      playheadMs={playheadMs}
      playing={playing}
      onPlay={setPlaying}
      onSeek={setPlayheadMs}
      onToggleMainMute={() => {
        const current = latestTimeline.current;
        const next: DramaTimeline = {
          ...current,
          tracks: current.tracks.map((track) =>
            track.kind === "main" ? { ...track, muted: !track.muted } : track,
          ),
        };
        commit(next);
      }}
    />
  );
  return (
    <div
      className={`dp-final df-editor${fullscreen ? " df-fullscreen-editor" : ""}${syncNotice ? " has-sync-notice" : ""}`}
    >
      <header className="df-topbar">
        <h1>
          第 {no} 集 · {episode.title}
        </h1>
        <nav aria-label="成片工具">
          <button
            type="button"
            aria-label="新手引导"
            title="新手引导"
            onClick={() => setTour(true)}
          >
            <HelpCircle size={16} />
            <span className="sr-only">快速上手</span>
          </button>
          <button
            type="button"
            aria-label={fullscreen ? "退出全屏" : "全屏"}
            aria-pressed={fullscreen}
            onClick={toggleFullscreen}
          >
            {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button
            type="button"
            className="df-export-trigger"
            onClick={() => setExportOpen(true)}
            disabled={
              !!exportReason &&
              !running &&
              exportPhase !== "saving" &&
              exportPhase !== "downloading"
            }
          >
            {exportPhase === "saving" ? (
              "保存中…"
            ) : exportPhase === "downloading" ? (
              "下载中…"
            ) : running ? (
              `合成中 ${latestJob?.progress ?? 0}%`
            ) : (
              <>
                <Download size={16} /> 导出
              </>
            )}
          </button>
        </nav>
      </header>

      {syncNotice && (
        <div className="df-sync-notice" role="status">
          <span>{syncNotice}</span>
          <div>
            <button type="button" onClick={() => setSyncNotice(null)}>
              知道了
            </button>
            <button
              type="button"
              onClick={() => {
                undoOnce();
                setSyncNotice(null);
              }}
            >
              撤销同步
            </button>
          </div>
        </div>
      )}

      {message && exportPhase === "idle" && (
        <div className="df-sync-notice" role="status">
          <span>{message}</span>
          <div>
            <button type="button" onClick={() => setMessage("")}>
              知道了
            </button>
          </div>
        </div>
      )}

      <main className="df-main">
        {portrait ? (
          <Group
            key="portrait"
            orientation="horizontal"
            className="df-workspace"
            defaultLayout={portraitColumns.defaultLayout}
            onLayoutChanged={portraitColumns.onLayoutChanged}
          >
            <Panel id="edit" defaultSize="67.2%" minSize="38%">
              <Group
                orientation="vertical"
                className="df-edit-column"
                defaultLayout={portraitRows.defaultLayout}
                onLayoutChanged={portraitRows.onLayoutChanged}
              >
                <Panel id="media" defaultSize="55.2%" minSize="22%">
                  {editPanel}
                </Panel>
                <Separator aria-label="调整素材和时间线高度" />
                <Panel id="timeline" defaultSize="44.8%" minSize="26%">
                  {timelinePanel}
                </Panel>
              </Group>
            </Panel>
            <Separator aria-label="调整编辑区和预览宽度" />
            <Panel id="preview" defaultSize="32.8%" minSize="25%">
              {previewPanel}
            </Panel>
          </Group>
        ) : (
          <Group
            key="landscape"
            orientation="horizontal"
            className="df-workspace"
            defaultLayout={landscapeColumns.defaultLayout}
            onLayoutChanged={landscapeColumns.onLayoutChanged}
          >
            <Panel id="edit" defaultSize="67.2%" minSize="38%">
              <Group
                orientation="vertical"
                className="df-edit-column"
                defaultLayout={portraitRows.defaultLayout}
                onLayoutChanged={portraitRows.onLayoutChanged}
              >
                <Panel id="media" defaultSize="55.2%" minSize="22%">
                  {editPanel}
                </Panel>
                <Separator aria-label="调整素材和时间线高度" />
                <Panel id="timeline" defaultSize="44.8%" minSize="26%">
                  {timelinePanel}
                </Panel>
              </Group>
            </Panel>
            <Separator aria-label="调整编辑区和预览宽度" />
            <Panel id="preview" defaultSize="32.8%" minSize="25%">
              {previewPanel}
            </Panel>
          </Group>
        )}
      </main>

      {exportOpen && (
        <div className="df-export-dialog-backdrop">
          <section
            ref={exportDialogRef}
            className="df-export-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="df-export-title"
            tabIndex={-1}
          >
            <header>
              <div>
                <h2 id="df-export-title">导出成片</h2>
                <p>
                  第 {no} 集 · {episode.title}
                </p>
              </div>
              <button type="button" aria-label="关闭导出" onClick={() => setExportOpen(false)}>
                ×
              </button>
            </header>
            {exportPhase === "idle" || exportPhase === "failed" || exportPhase === "done" ? (
              <div className="df-export-dialog-body">
                <dl>
                  <div>
                    <dt>时长</dt>
                    <dd>{clock(timelineDuration(timeline))}</dd>
                  </div>
                  <div>
                    <dt>主画面</dt>
                    <dd>{mainTrack(timeline)?.clips.length ?? 0} 段</dd>
                  </div>
                  <div>
                    <dt>画面比例</dt>
                    <dd>{doc.ratio || "9:16"}</dd>
                  </div>
                  <div>
                    <dt>输出</dt>
                    <dd>
                      {spec.resolution}p · {spec.fps} fps
                    </dd>
                  </div>
                </dl>
                <div className="df-export-dialog-spec">
                  <label>
                    清晰度
                    <select
                      value={spec.resolution}
                      onChange={(event) =>
                        changeSpec({
                          ...spec,
                          resolution: Number(event.target.value) as DramaExportSpec["resolution"],
                        })
                      }
                    >
                      <option value={360}>360p</option>
                      <option value={720}>720p</option>
                      <option value={1080}>1080p</option>
                    </select>
                  </label>
                  <label>
                    帧率
                    <select
                      value={spec.fps}
                      onChange={(event) =>
                        changeSpec({
                          ...spec,
                          fps: Number(event.target.value) as DramaExportSpec["fps"],
                        })
                      }
                    >
                      <option value={24}>24 fps</option>
                      <option value={25}>25 fps</option>
                      <option value={30}>30 fps</option>
                      <option value={60}>60 fps</option>
                    </select>
                  </label>
                </div>
                {exportPhase === "failed" && message && (
                  <DramaNotice tone="error">{message}</DramaNotice>
                )}
                {exportPhase === "done" && <DramaNotice tone="success">成片已保存。</DramaNotice>}
                <div className="df-export-dialog-actions">
                  <button type="button" onClick={() => setExportOpen(false)}>
                    关闭
                  </button>
                  {exportReason && (
                    <button type="button" onClick={() => void studio()} title={exportReason}>
                      返回片场
                    </button>
                  )}
                  <button
                    type="button"
                    className="dp-action dp-primary"
                    disabled={busy || running || !!exportReason}
                    onClick={() => void startExport()}
                  >
                    {episode.final_asset_id ? "重新合成并导出" : "合成并导出"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="df-export-dialog-body">
                <p>
                  {exportPhase === "saving"
                    ? "正在保存时间线"
                    : exportPhase === "composing"
                      ? `正在合成 ${latestJob?.progress ?? 0}%`
                      : "正在导出成片"}
                </p>
                <progress
                  max={100}
                  value={
                    exportPhase === "saving"
                      ? 5
                      : exportPhase === "composing"
                        ? (latestJob?.progress ?? 0)
                        : 100
                  }
                />
                <div className="df-export-dialog-actions">
                  <button type="button" onClick={() => setExportOpen(false)}>
                    在后台继续
                  </button>
                  {running && (
                    <button type="button" onClick={() => void cancelCompose()}>
                      取消合成
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {tour && (
        <Tour
          close={() => {
            localStorage.setItem(TOUR_KEY, "seen");
            setTour(false);
          }}
        />
      )}
    </div>
  );
}
