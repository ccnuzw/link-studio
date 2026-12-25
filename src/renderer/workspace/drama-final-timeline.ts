import type { DramaClip, DramaTimeline, DramaTrack, ProjectAsset } from "@link-studio/core";

export const FINAL_MIN_CLIP_MS = 500;
export const FINAL_SNAP_MS = 250;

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

export function snapMs(timeline: DramaTimeline, value: number, exceptId?: string) {
  const targets = new Set<number>([0]);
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
): DramaTimeline {
  const found = findClip(timeline, id);
  const target = timeline.tracks.find((track) => track.id === trackId);
  if (!found || !target || found.track.locked || !accepts(target, found.clip)) return timeline;
  const startMs =
    target.kind === "main"
      ? 0
      : snap
        ? snapMs(timeline, requestedStartMs, id)
        : Math.max(0, Math.round(requestedStartMs));
  if (target.kind !== "main" && occupied(target, found.clip, startMs, id)) return timeline;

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
      const clips = [...track.clips, { ...found.clip, startMs: 0 }].sort((a, b) => {
        if (a.id === found.clip.id) return requestedStartMs - b.startMs;
        if (b.id === found.clip.id) return a.startMs - requestedStartMs;
        return a.startMs - b.startMs;
      });
      return { ...track, clips };
    }
    return {
      ...track,
      clips: [...track.clips, { ...found.clip, startMs }].sort((a, b) => a.startMs - b.startMs),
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

export function trimClip(
  timeline: DramaTimeline,
  id: string,
  edge: "start" | "end",
  deltaMs: number,
): DramaTimeline {
  const found = findClip(timeline, id);
  if (!found || found.track.locked || found.clip.type === "text") return timeline;
  const clip = found.clip;
  const duration = clipDuration(clip);
  const roundedDeltaMs = Math.round(deltaMs);
  let next = clip;
  if (edge === "start") {
    const delta = Math.max(-clip.inMs, Math.min(roundedDeltaMs, duration - FINAL_MIN_CLIP_MS));
    next = {
      ...clip,
      inMs: clip.inMs + delta,
      startMs: found.track.kind === "main" ? clip.startMs : Math.max(0, clip.startMs + delta),
    };
  } else {
    const nextOut = Math.max(clip.inMs + FINAL_MIN_CLIP_MS, clip.outMs + roundedDeltaMs);
    next = { ...clip, outMs: nextOut };
  }
  const tracks = timeline.tracks.map((track) => ({
    ...track,
    clips: track.clips.map((item) => (item.id === id ? next : item)),
  }));
  return bumpTimeline(normalizeMain({ ...timeline, tracks }));
}

export function splitClip(timeline: DramaTimeline, id: string, atMs: number, newId: string) {
  const found = findClip(timeline, id);
  if (!found || found.track.locked) return timeline;
  const local = atMs - found.clip.startMs;
  if (local < FINAL_MIN_CLIP_MS || clipDuration(found.clip) - local < FINAL_MIN_CLIP_MS)
    return timeline;
  const segmentId = found.clip.host?.kind === "segment" ? found.clip.host.segmentId : undefined;
  const assetId = found.clip.host?.assetId ?? found.clip.ref?.replace(/^asset:/, "");
  const host = segmentId && assetId ? { kind: "asset" as const, assetId } : found.clip.host;
  const first = { ...found.clip, outMs: found.clip.inMs + local, host };
  const second = {
    ...found.clip,
    host,
    id: newId,
    startMs: atMs,
    inMs: found.clip.inMs + local,
  };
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
  return bumpTimeline({
    ...timeline,
    tracks: timeline.tracks.map((track) => ({
      ...track,
      clips: track.clips.map((clip) => (clip.id === id ? { ...clip, ...patch } : clip)),
    })),
  });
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
  const duration = Math.max(
    FINAL_MIN_CLIP_MS,
    Math.round(
      durationMs ??
        Number(asset.metadata.durationMs ?? (asset.mediaType === "image" ? 3000 : 5000)),
    ),
  );
  return {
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
        ? { x: 50, y: 50, scale: 100, opacity: 100 }
        : null,
    text: null,
    host: { kind: "asset", assetId: asset.assetId },
  };
}

export function insertAssetClip(
  timeline: DramaTimeline,
  trackId: string,
  clip: DramaClip,
  atMs = 0,
) {
  const target = timeline.tracks.find((track) => track.id === trackId);
  if (!target || !accepts(target, clip)) return timeline;
  const startMs = target.kind === "main" ? 0 : snapMs(timeline, atMs);
  if (target.kind !== "main" && occupied(target, clip, startMs)) return timeline;
  const tracks = timeline.tracks.map((track) =>
    track.id === trackId
      ? {
          ...track,
          clips: [...track.clips, { ...clip, startMs }].sort((a, b) => a.startMs - b.startMs),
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
