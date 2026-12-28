import { Value } from "@sinclair/typebox/value";
import type { DramaDocument } from "../../../packages/link-studio-core/src/drama.ts";
import {
  DRAMA_MIN_CLIP_MS,
  type DramaClip,
  DramaTimeline,
  type DramaTimeline as DramaTimelineValue,
  type DramaTrack,
} from "../../../packages/link-studio-core/src/drama-timeline.ts";
import type { ProjectState } from "../../../packages/link-studio-core/src/project.ts";
import { dramaDocument, segmentTakes } from "./drama.ts";
import { ProjectError } from "./errors.ts";
import type { ProjectStore } from "./store.ts";

const names: Record<DramaTrack["kind"], string> = {
  main: "主轨",
  overlay: "叠加",
  audio: "音频",
  text: "字幕",
};

function assetRef(assetId: string) {
  return `asset:${assetId}`;
}

type DramaSegment = NonNullable<DramaDocument["segments"]>[number];

function takeAsset(state: ProjectState, segment: DramaSegment, taskId: string) {
  return segmentTakes(state, segment).find(
    (take) => take.task_id === taskId && take.status === "succeeded",
  )?.asset;
}

function assetDurationMs(asset: { duration_ms: unknown } | null | undefined, fallback: number) {
  return typeof asset?.duration_ms === "number" && Number.isFinite(asset.duration_ms)
    ? asset.duration_ms
    : fallback;
}

function segmentClip(state: ProjectState, segment: DramaSegment): DramaClip {
  const selected = segment.chosen_task_id
    ? takeAsset(state, segment, segment.chosen_task_id)
    : undefined;
  const duration = assetDurationMs(selected, segment.seconds * 1000);
  return {
    id: `segment-${segment.id}`,
    type: "video",
    ref: selected ? assetRef(selected.id) : null,
    startMs: 0,
    inMs: 0,
    outMs: duration,
    muted: false,
    volume: 100,
    fadeInMs: 0,
    fadeOutMs: 0,
    overlay: null,
    text: null,
    host: {
      kind: "segment",
      segmentId: segment.id,
      ...(segment.chosen_task_id ? { taskId: segment.chosen_task_id } : {}),
      followChosen: true,
    },
  };
}

function placeMainClips(clips: DramaClip[]) {
  let startMs = 0;
  return clips.map((clip) => {
    const placed = clip.startMs === startMs ? clip : { ...clip, startMs };
    startMs += clip.outMs - clip.inMs;
    return placed;
  });
}

export function defaultDramaTimeline(state: ProjectState, episodeNo: number): DramaTimelineValue {
  const doc = dramaDocument(state);
  const clips = placeMainClips(
    (doc?.segments ?? [])
      .filter((segment) => segment.episode_no === episodeNo)
      .sort((a, b) => a.seq - b.seq)
      .map((segment) => segmentClip(state, segment)),
  );
  return {
    revision: 0,
    tracks: [
      {
        id: "text1",
        kind: "text",
        name: "字幕",
        muted: false,
        hidden: false,
        locked: false,
        clips: [],
      },
      {
        id: "overlay1",
        kind: "overlay",
        name: "叠加",
        muted: false,
        hidden: false,
        locked: false,
        clips: [],
      },
      { id: "main", kind: "main", name: "主轨", muted: false, hidden: false, locked: false, clips },
      {
        id: "voice1",
        kind: "audio",
        role: "voice",
        name: "配音",
        muted: false,
        hidden: false,
        locked: false,
        clips: [],
      },
      {
        id: "music1",
        kind: "audio",
        role: "music",
        name: "BGM",
        muted: false,
        hidden: false,
        locked: false,
        clips: [],
      },
    ],
    removedSegmentIds: [],
    imports: [],
  };
}

function normalizeTrack(track: DramaTrack): DramaTrack {
  const role = track.kind === "audio" ? (track.role ?? "sfx") : undefined;
  return {
    ...track,
    ...(role ? { role } : {}),
    name: track.name.trim() || names[track.kind],
    clips: track.clips.map((clip) => ({
      ...clip,
      ...(track.kind !== "overlay" ? { overlay: null } : {}),
      ...(track.kind !== "text" ? { text: null } : {}),
      ...(track.kind === "text" ? { ref: null, host: null, muted: false, volume: 100 } : {}),
    })),
  };
}

function validateTimeline(state: ProjectState, episodeNo: number, timeline: DramaTimelineValue) {
  if (!Value.Check(DramaTimeline, timeline))
    throw new ProjectError("VALIDATION_FAILED", "时间线格式不对");
  const mains = timeline.tracks.filter((track) => track.kind === "main");
  if (mains.length !== 1) throw new ProjectError("VALIDATION_FAILED", "时间线必须有且只有一条主轨");
  const doc = dramaDocument(state);
  const segments = new Map(
    (doc?.segments ?? [])
      .filter((segment) => segment.episode_no === episodeNo)
      .map((segment) => [segment.id, segment]),
  );
  const seenTrack = new Set<string>();
  const seenClip = new Set<string>();
  for (const track of timeline.tracks) {
    if (seenTrack.has(track.id)) throw new ProjectError("VALIDATION_FAILED", "时间线轨道 ID 重复");
    seenTrack.add(track.id);
    if (track.kind === "main" && track.hidden)
      throw new ProjectError("VALIDATION_FAILED", "主轨不能隐藏");
    for (const clip of track.clips) {
      if (seenClip.has(clip.id)) throw new ProjectError("VALIDATION_FAILED", "时间线片段 ID 重复");
      seenClip.add(clip.id);
      if (clip.outMs <= clip.inMs || clip.outMs - clip.inMs < DRAMA_MIN_CLIP_MS)
        throw new ProjectError("VALIDATION_FAILED", `${track.name || track.id}：每段至少 0.5 秒`);
      if (clip.fadeInMs + clip.fadeOutMs > clip.outMs - clip.inMs)
        throw new ProjectError(
          "VALIDATION_FAILED",
          `${track.name || track.id}：淡入淡出超过片段长度`,
        );
      if (track.kind === "text") {
        if (clip.type !== "text" || !clip.text?.text.trim())
          throw new ProjectError("VALIDATION_FAILED", `${track.name || track.id}：字幕内容无效`);
        continue;
      }
      if (track.kind === "overlay" && !["video", "image"].includes(clip.type))
        throw new ProjectError(
          "VALIDATION_FAILED",
          `${track.name || track.id}：叠加轨只能放视频或图片`,
        );
      if (track.kind === "audio" && clip.type !== "audio")
        throw new ProjectError("VALIDATION_FAILED", `${track.name || track.id}：音频轨只能放音频`);
      if (track.kind === "main" && !["video", "image"].includes(clip.type))
        throw new ProjectError("VALIDATION_FAILED", "主轨只能放视频或图片");
      const host = clip.host;
      if (host?.kind === "segment") {
        const segment = host.segmentId ? segments.get(host.segmentId) : undefined;
        if (!segment)
          throw new ProjectError("VALIDATION_FAILED", `${track.name || track.id}：片段不存在`);
        const selected = host.taskId ? takeAsset(state, segment, host.taskId) : undefined;
        if (clip.ref !== (selected ? `asset:${selected.id}` : null))
          throw new ProjectError(
            "VALIDATION_FAILED",
            `${track.name || track.id}：素材引用与片段版本不一致`,
          );
        if (host.taskId) {
          const asset = takeAsset(state, segment, host.taskId);
          if (!asset)
            throw new ProjectError(
              "VALIDATION_FAILED",
              `${track.name || track.id}：这个版本不可用`,
            );
          if (clip.outMs > assetDurationMs(asset, segment.seconds * 1000))
            throw new ProjectError("VALIDATION_FAILED", `${track.name || track.id}：超出素材长度`);
        } else if (!host.followChosen) {
          throw new ProjectError("VALIDATION_FAILED", `${track.name || track.id}：片段版本无效`);
        }
      } else if (host?.kind === "asset") {
        const asset = host.assetId ? state.assets[host.assetId] : undefined;
        if (asset?.availability !== "ready" || asset.mediaType !== clip.type)
          throw new ProjectError("VALIDATION_FAILED", `${track.name || track.id}：素材不存在`);
        if (clip.ref !== `asset:${asset.assetId}`)
          throw new ProjectError("VALIDATION_FAILED", `${track.name || track.id}：素材引用无效`);
        const rawDuration = asset.metadata.durationMs;
        const duration = typeof rawDuration === "number" ? rawDuration : 0;
        if (clip.type !== "image" && duration > 0 && clip.outMs > duration)
          throw new ProjectError("VALIDATION_FAILED", `${track.name || track.id}：超出素材长度`);
      } else if (clip.type !== "text") {
        throw new ProjectError("VALIDATION_FAILED", `${track.name || track.id}：素材引用无效`);
      }
    }
  }
}

export function reconcileDramaTimeline(
  state: ProjectState,
  episodeNo: number,
  timeline?: DramaTimelineValue,
): DramaTimelineValue {
  if (!timeline) return defaultDramaTimeline(state, episodeNo);
  const doc = dramaDocument(state);
  const segments = (doc?.segments ?? [])
    .filter((segment) => segment.episode_no === episodeNo)
    .sort((a, b) => a.seq - b.seq);
  const removed = new Set(timeline.removedSegmentIds ?? []);
  const tracks = timeline.tracks.map(normalizeTrack);
  const main = tracks.find((track) => track.kind === "main");
  if (!main) return defaultDramaTimeline(state, episodeNo);
  const existing = new Map(segments.map((segment) => [segment.id, segment]));
  const placed = new Set<string>();
  for (const track of tracks) {
    track.clips = track.clips.flatMap((clip) => {
      if (clip.host?.kind !== "segment") return [clip];
      const segment = clip.host.segmentId && existing.get(clip.host.segmentId);
      if (!segment) return [];
      if (track === main) placed.add(segment.id);
      if (!clip.host.followChosen) return [clip];
      const selected = segment.chosen_task_id
        ? takeAsset(state, segment, segment.chosen_task_id)
        : undefined;
      const maxOut = assetDurationMs(selected, segment.seconds * 1000);
      const outMs = Math.min(clip.outMs, maxOut);
      const inMs = Math.min(clip.inMs, Math.max(0, outMs - 500));
      const fadeInMs = Math.min(clip.fadeInMs, outMs - inMs);
      return [
        {
          ...clip,
          ref: selected ? assetRef(selected.id) : null,
          inMs,
          outMs,
          fadeInMs,
          fadeOutMs: Math.min(clip.fadeOutMs, outMs - inMs - fadeInMs),
          host: {
            kind: "segment",
            segmentId: segment.id,
            ...(selected && segment.chosen_task_id && { taskId: segment.chosen_task_id }),
            followChosen: true,
          },
        },
      ];
    });
  }
  for (const segment of segments) {
    if (!placed.has(segment.id) && !removed.has(segment.id))
      main.clips.push(segmentClip(state, segment));
  }
  main.clips = placeMainClips(main.clips);
  const imports = [...new Set(timeline.imports ?? [])]
    .filter((assetId) => {
      const asset = state.assets[assetId];
      return (
        asset?.availability === "ready" && ["image", "video", "audio"].includes(asset.mediaType)
      );
    })
    .slice(0, 200);
  return {
    revision: timeline.revision,
    tracks,
    removedSegmentIds: [...removed].filter((segmentId) => existing.has(segmentId)),
    imports,
  };
}

export async function saveDramaTimeline(
  store: ProjectStore,
  input: {
    episodeNo: number;
    episodeOrder: number;
    expectedRevision: number;
    timeline: DramaTimelineValue;
  },
) {
  return store.updateGeneration((state) => {
    const doc = dramaDocument(state);
    const episode = doc?.episodes.find((entry) => entry.episode_no === input.episodeNo);
    if (!doc || !episode || (doc.episode_order ?? 0) !== input.episodeOrder)
      throw new ProjectError("AGENT_APPROVAL_STALE", "分集已变化，请重新读取");
    const current = episode.timeline?.revision ?? 0;
    if (current !== input.expectedRevision || input.timeline.revision !== input.expectedRevision)
      throw new ProjectError("PROJECT_CONFLICT", "时间线已在其他位置修改，请重新读取");
    validateTimeline(state, input.episodeNo, input.timeline);
    const reconciled = reconcileDramaTimeline(state, input.episodeNo, input.timeline);
    const saved = { ...reconciled, revision: current + 1 };
    episode.timeline = saved;
    episode.revision = (episode.revision ?? 1) + 1;
    doc.overview_revision ??= doc.revision;
    doc.revision++;
    return { changed: true, result: saved };
  });
}

export function dramaTimeline(store: ProjectStore, episodeNo: number, episodeOrder: number) {
  const state = store.snapshot;
  const doc = dramaDocument(state);
  const episode = doc?.episodes.find((entry) => entry.episode_no === episodeNo);
  if (!doc || !episode || (doc.episode_order ?? 0) !== episodeOrder)
    throw new ProjectError("AGENT_APPROVAL_STALE", "分集已变化，请重新读取");
  return reconcileDramaTimeline(state, episodeNo, episode.timeline);
}
