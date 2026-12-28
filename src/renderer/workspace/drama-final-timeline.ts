import {
  clampDramaClip,
  DRAMA_DEFAULT_OVERLAY,
  DRAMA_IMAGE_DEFAULT_MS,
  DRAMA_MAX_FADE_MS,
  DRAMA_MAX_IMAGE_MS,
  DRAMA_MIN_CLIP_MS,
  DRAMA_TRACK_LIMIT,
  type DramaClip,
  type DramaTimeline,
  type DramaTrack,
  type ProjectAsset,
} from "@link-studio/core";

export const FINAL_MIN_CLIP_MS = DRAMA_MIN_CLIP_MS;
export const FINAL_SNAP_MS = 250;
export const FINAL_MAX_IMAGE_MS = DRAMA_MAX_IMAGE_MS;
export const FINAL_MAX_FADE_MS = DRAMA_MAX_FADE_MS;
export const FINAL_TRACK_LIMIT = DRAMA_TRACK_LIMIT;

export function clipDuration(clip: DramaClip) {
  return Math.max(0, clip.outMs - clip.inMs);
}

export function clipEnd(clip: DramaClip) {
  return clip.startMs + clipDuration(clip);
}

export function timelineDuration(timeline: DramaTimeline) {
  return timeline.tracks.reduce(
    (end, track) => track.clips.reduce((max, clip) => Math.max(max, clipEnd(clip)), end),
    0,
  );
}

export function mainTrack(timeline: DramaTimeline) {
  return timeline.tracks.find((track) => track.kind === "main");
}

export function normalizeMain(timeline: DramaTimeline): DramaTimeline {
  let cursor = 0;
  return {
    ...timeline,
    tracks: timeline.tracks.map((track) => {
      if (track.kind !== "main")
        return { ...track, clips: [...track.clips].sort((a, b) => a.startMs - b.startMs) };
      const clips = track.clips.map((clip) => {
        const next = { ...clip, startMs: cursor };
        cursor += clipDuration(next);
        return next;
      });
      return { ...track, clips };
    }),
  };
}

export function bumpTimeline(timeline: DramaTimeline): DramaTimeline {
  return { ...timeline, revision: timeline.revision + 1 };
}

export function findClip(timeline: DramaTimeline, id: string) {
  for (const track of timeline.tracks) {
    const index = track.clips.findIndex((clip) => clip.id === id);
    const clip = index >= 0 ? track.clips[index] : undefined;
    if (clip) return { track, clip, index };
  }
  return null;
}

/** 把数值夹到 [lo, hi]；hi 小于 lo 时取 hi，避免出现反向区间 */
function clampRange(value: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, value));
}

/** 一段能拉长到的最大素材长度：文字不限，图片 30 秒，视频和音频取素材全长 */
export function sourceMaxMs(clip: DramaClip, durationMs?: number) {
  if (clip.type === "text") return Number.POSITIVE_INFINITY;
  if (clip.type === "image") return DRAMA_MAX_IMAGE_MS;
  return typeof durationMs === "number" && Number.isFinite(durationMs) && durationMs > 0
    ? durationMs
    : Number.POSITIVE_INFINITY;
}

/** 附属轨上离这一段最近的前后边界：前一段的结束点（没有为 0）和后一段的起点（没有为 Infinity） */
function neighbors(track: DramaTrack, clip: DramaClip) {
  let prevEnd = 0;
  let nextStart = Number.POSITIVE_INFINITY;
  const end = clipEnd(clip);
  for (const other of track.clips) {
    if (other.id === clip.id) continue;
    const otherEnd = clipEnd(other);
    if (otherEnd <= clip.startMs) prevEnd = Math.max(prevEnd, otherEnd);
    else if (other.startMs >= end) nextStart = Math.min(nextStart, other.startMs);
  }
  return { prevEnd, nextStart };
}

/** 吸附目标：0、播放头、所有片段（除 exceptId）的起点和终点 */
export function snapMs(
  timeline: DramaTimeline,
  value: number,
  exceptId?: string,
  playheadMs?: number,
) {
  const targets = new Set<number>([0]);
  if (typeof playheadMs === "number" && Number.isFinite(playheadMs) && playheadMs >= 0)
    targets.add(Math.round(playheadMs));
  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      if (clip.id === exceptId) continue;
      targets.add(clip.startMs);
      targets.add(clipEnd(clip));
    }
  }
  let best = Math.max(0, Math.round(value));
  let distance = FINAL_SNAP_MS + 1;
  for (const target of targets) {
    const nextDistance = Math.abs(target - value);
    if (nextDistance <= FINAL_SNAP_MS && nextDistance < distance) {
      best = target;
      distance = nextDistance;
    }
  }
  return best;
}

export function accepts(track: DramaTrack, clip: DramaClip) {
  if (track.locked) return false;
  if (track.kind === "main") return clip.type === "video" || clip.type === "image";
  if (track.kind === "overlay") return clip.type === "video" || clip.type === "image";
  if (track.kind === "audio") return clip.type === "audio";
  return clip.type === "text";
}

function occupied(track: DramaTrack, clip: DramaClip, startMs: number, exceptId?: string) {
  const end = startMs + clipDuration(clip);
  return track.clips.some(
    (other) => other.id !== exceptId && startMs < clipEnd(other) && end > other.startMs,
  );
}

export function moveClip(
  timeline: DramaTimeline,
  id: string,
  trackId: string,
  requestedStartMs: number,
  snap = true,
  playheadMs?: number,
): DramaTimeline {
  const found = findClip(timeline, id);
  const target = timeline.tracks.find((track) => track.id === trackId);
  if (!found || !target || found.track.locked || !accepts(target, found.clip)) return timeline;
  const startMs =
    target.kind === "main"
      ? 0
      : snap
        ? snapMs(timeline, requestedStartMs, id, playheadMs)
        : Math.max(0, Math.round(requestedStartMs));
  const adapted = clampDramaClip({
    ...found.clip,
    startMs,
    overlay:
      target.kind === "overlay" ? (found.clip.overlay ?? { ...DRAMA_DEFAULT_OVERLAY }) : null,
  });
  if (target.kind !== "main" && occupied(target, adapted, startMs, id)) return timeline;

  const removed = timeline.tracks.map((track) => ({
    ...track,
    clips: track.clips.filter((clip) => clip.id !== id),
  }));
  const movedSegmentId =
    found.track.kind === "main" && target.kind !== "main" && found.clip.host?.kind === "segment"
      ? found.clip.host.segmentId
      : undefined;
  const removedSegmentIds = new Set(timeline.removedSegmentIds ?? []);
  if (movedSegmentId) removedSegmentIds.add(movedSegmentId);
  if (target.kind === "main" && found.clip.host?.kind === "segment")
    removedSegmentIds.delete(found.clip.host.segmentId ?? "");
  const tracks = removed.map((track) => {
    if (track.id !== target.id) return track;
    if (track.kind === "main") {
      const clips = [...track.clips, { ...adapted, startMs: 0 }].sort((a, b) => {
        if (a.id === adapted.id) return requestedStartMs - b.startMs;
        if (b.id === adapted.id) return a.startMs - requestedStartMs;
        return a.startMs - b.startMs;
      });
      return { ...track, clips };
    }
    return {
      ...track,
      clips: [...track.clips, adapted].sort((a, b) => a.startMs - b.startMs),
    };
  });
  return bumpTimeline(
    normalizeMain({
      ...timeline,
      tracks,
      removedSegmentIds: [...removedSegmentIds],
    }),
  );
}

/**
 * 拖边裁剪：按 deltaMs 调整起点或终点，结果统一夹到合法范围。
 * 主轨片段不超出素材全长（durationMs；图片最长 30 秒，文字不限），每段至少 0.5 秒；
 * 附属轨片段还不能压到相邻片段；图片和文字只改时长，入点保持 0。
 */
export function trimClip(
  timeline: DramaTimeline,
  id: string,
  edge: "start" | "end",
  deltaMs: number,
  durationMs?: number,
): DramaTimeline {
  const found = findClip(timeline, id);
  if (!found || found.track.locked) return timeline;
  const clip = found.clip;
  const flat = clip.type === "image" || clip.type === "text";
  const max = sourceMaxMs(clip, durationMs);
  const delta = Number.isFinite(deltaMs) ? Math.round(deltaMs) : 0;
  const duration = clipDuration(clip);
  const end = clipEnd(clip);
  let next: DramaClip;
  if (found.track.kind === "main") {
    if (flat) {
      const len = edge === "start" ? duration - delta : duration + delta;
      next = { ...clip, inMs: 0, outMs: clampRange(len, DRAMA_MIN_CLIP_MS, max) };
    } else if (edge === "start") {
      const hi = Math.max(0, clip.outMs - DRAMA_MIN_CLIP_MS);
      next = { ...clip, inMs: clampRange(clip.inMs + delta, 0, hi) };
    } else {
      const lo = clip.inMs + DRAMA_MIN_CLIP_MS;
      next = { ...clip, outMs: clampRange(clip.outMs + delta, lo, Math.max(lo, max)) };
    }
  } else {
    const { prevEnd, nextStart } = neighbors(found.track, clip);
    if (edge === "start") {
      const hi = end - DRAMA_MIN_CLIP_MS;
      const lo = flat ? Math.max(prevEnd, end - max) : Math.max(prevEnd, clip.startMs - clip.inMs);
      const start = clampRange(clip.startMs + delta, Math.min(lo, hi), hi);
      next = flat
        ? { ...clip, startMs: start, inMs: 0, outMs: end - start }
        : { ...clip, startMs: start, inMs: clip.inMs + (start - clip.startMs) };
    } else {
      const lo = clip.startMs + DRAMA_MIN_CLIP_MS;
      const room = flat ? max : max - clip.inMs;
      const hi = Math.max(lo, Math.min(nextStart, clip.startMs + room));
      const stop = clampRange(end + delta, lo, hi);
      next = flat
        ? { ...clip, inMs: 0, outMs: stop - clip.startMs }
        : { ...clip, outMs: clip.inMs + (stop - clip.startMs) };
    }
  }
  const clamped = clampDramaClip(next);
  const tracks = timeline.tracks.map((track) => ({
    ...track,
    clips: track.clips.map((item) => (item.id === id ? clamped : item)),
  }));
  return bumpTimeline(normalizeMain({ ...timeline, tracks }));
}

export function splitClip(timeline: DramaTimeline, id: string, atMs: number, newId: string) {
  const found = findClip(timeline, id);
  if (!found || found.track.locked) return timeline;
  const at = Number.isFinite(atMs) ? Math.round(atMs) : found.clip.startMs;
  const local = at - found.clip.startMs;
  if (local < FINAL_MIN_CLIP_MS || clipDuration(found.clip) - local < FINAL_MIN_CLIP_MS)
    return timeline;
  const segmentId = found.clip.host?.kind === "segment" ? found.clip.host.segmentId : undefined;
  const assetId = found.clip.host?.assetId ?? found.clip.ref?.replace(/^asset:/, "");
  const host = segmentId && assetId ? { kind: "asset" as const, assetId } : found.clip.host;
  const flat = found.clip.type === "image" || found.clip.type === "text";
  const first = clampDramaClip({
    ...found.clip,
    ...(flat ? { inMs: 0, outMs: local } : { outMs: found.clip.inMs + local }),
    fadeOutMs: 0,
    host,
  });
  const second = clampDramaClip({
    ...found.clip,
    host,
    id: newId,
    startMs: at,
    ...(flat
      ? { inMs: 0, outMs: clipDuration(found.clip) - local }
      : { inMs: found.clip.inMs + local }),
    fadeInMs: 0,
  });
  const tracks = timeline.tracks.map((track) => {
    if (track.id !== found.track.id) return track;
    const clips = [...track.clips];
    clips.splice(found.index, 1, first, second);
    return { ...track, clips };
  });
  return bumpTimeline(
    normalizeMain({
      ...timeline,
      tracks,
      removedSegmentIds: segmentId
        ? [...new Set([...(timeline.removedSegmentIds ?? []), segmentId])]
        : timeline.removedSegmentIds,
    }),
  );
}

export function removeClips(timeline: DramaTimeline, ids: ReadonlySet<string>) {
  if (!ids.size) return timeline;
  const removedSegments = timeline.tracks
    .filter((track) => track.kind === "main" && !track.locked)
    .flatMap((track) => track.clips)
    .filter((clip) => ids.has(clip.id) && clip.host?.kind === "segment")
    .flatMap((clip) =>
      clip.host?.kind === "segment" && clip.host.segmentId ? [clip.host.segmentId] : [],
    );
  const tracks = timeline.tracks.map((track) => ({
    ...track,
    clips: track.locked ? track.clips : track.clips.filter((clip) => !ids.has(clip.id)),
  }));
  return bumpTimeline(
    normalizeMain({
      ...timeline,
      tracks,
      removedSegmentIds: [...new Set([...(timeline.removedSegmentIds ?? []), ...removedSegments])],
    }),
  );
}

export function updateClip(
  timeline: DramaTimeline,
  id: string,
  patch: Partial<DramaClip>,
): DramaTimeline {
  const found = findClip(timeline, id);
  if (!found || found.track.locked) return timeline;
  const next = clampDramaClip({ ...found.clip, ...patch });
  const tracks = timeline.tracks.map((track) => ({
    ...track,
    clips: track.clips.map((clip) => (clip.id === id ? next : clip)),
  }));
  return bumpTimeline(normalizeMain({ ...timeline, tracks }));
}

export function defaultTimeline(
  clips: readonly { id: string; assetId: string; duration: number }[],
): DramaTimeline {
  let startMs = 0;
  const main: DramaTrack = {
    id: "main",
    kind: "main",
    name: "主画面",
    muted: false,
    hidden: false,
    locked: false,
    clips: clips.map((clip) => {
      const durationMs = Math.max(FINAL_MIN_CLIP_MS, Math.round(clip.duration * 1000));
      const item: DramaClip = {
        id: clip.id,
        type: "video",
        ref: `asset:${clip.assetId}`,
        startMs,
        inMs: 0,
        outMs: durationMs,
        muted: false,
        volume: 100,
        fadeInMs: 0,
        fadeOutMs: 0,
        overlay: null,
        text: null,
        host: { kind: "segment", segmentId: clip.id, assetId: clip.assetId, followChosen: true },
      };
      startMs += durationMs;
      return item;
    }),
  };
  return {
    revision: 0,
    tracks: [
      {
        id: "text-1",
        kind: "text",
        name: "字幕",
        muted: false,
        hidden: false,
        locked: false,
        clips: [],
      },
      {
        id: "overlay-1",
        kind: "overlay",
        name: "叠加",
        muted: false,
        hidden: false,
        locked: false,
        clips: [],
      },
      main,
      {
        id: "audio-1",
        kind: "audio",
        role: "voice",
        name: "音频",
        muted: false,
        hidden: false,
        locked: false,
        clips: [],
      },
    ],
  };
}

export function clipFromAsset(asset: ProjectAsset, durationMs?: number): DramaClip {
  const raw = durationMs ?? asset.metadata.durationMs;
  const parsed = typeof raw === "number" ? raw : Number(raw);
  const fallback = asset.mediaType === "image" ? DRAMA_IMAGE_DEFAULT_MS : 5000;
  const rounded = Math.max(
    FINAL_MIN_CLIP_MS,
    Math.round(Number.isFinite(parsed) ? parsed : fallback),
  );
  const duration = asset.mediaType === "image" ? Math.min(FINAL_MAX_IMAGE_MS, rounded) : rounded;
  return clampDramaClip({
    id: crypto.randomUUID(),
    type: asset.mediaType,
    ref: `asset:${asset.assetId}`,
    startMs: 0,
    inMs: 0,
    outMs: duration,
    muted: false,
    volume: 100,
    fadeInMs: 0,
    fadeOutMs: 0,
    overlay:
      asset.mediaType === "image" || asset.mediaType === "video"
        ? { ...DRAMA_DEFAULT_OVERLAY }
        : null,
    text: null,
    host: { kind: "asset", assetId: asset.assetId },
  });
}

export function insertAssetClip(
  timeline: DramaTimeline,
  trackId: string,
  clip: DramaClip,
  atMs = 0,
  playheadMs?: number,
) {
  const target = timeline.tracks.find((track) => track.id === trackId);
  if (!target || !accepts(target, clip)) return timeline;
  const startMs = target.kind === "main" ? 0 : snapMs(timeline, atMs, undefined, playheadMs);
  const limited =
    clip.type === "image" && clipDuration(clip) > FINAL_MAX_IMAGE_MS
      ? { ...clip, outMs: clip.inMs + FINAL_MAX_IMAGE_MS }
      : clip;
  const adapted = clampDramaClip({
    ...limited,
    startMs,
    overlay: target.kind === "overlay" ? (clip.overlay ?? { ...DRAMA_DEFAULT_OVERLAY }) : null,
  });
  if (target.kind !== "main" && occupied(target, adapted, startMs)) return timeline;
  const tracks = timeline.tracks.map((track) =>
    track.id === trackId
      ? {
          ...track,
          clips: [...track.clips, adapted].sort((a, b) => a.startMs - b.startMs),
        }
      : track,
  );
  return bumpTimeline(
    normalizeMain({
      ...timeline,
      tracks,
      imports: clip.host?.assetId
        ? [...new Set([...(timeline.imports ?? []), clip.host.assetId])]
        : timeline.imports,
    }),
  );
}

export function clipsInRange(timeline: DramaTimeline, startMs: number, endMs: number) {
  const lo = Math.min(startMs, endMs);
  const hi = Math.max(startMs, endMs);
  const ids = new Set<string>();
  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      if (clip.startMs <= hi && clipEnd(clip) >= lo) ids.add(clip.id);
    }
  }
  return ids;
}
