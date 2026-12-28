import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DramaClip, DramaTrack } from "@link-studio/core";
import { expect, test } from "vitest";
import { addDramaSegment, createDrama, dramaDocument } from "../../src/main/project/drama";
import { dramaTimeline, saveDramaTimeline } from "../../src/main/project/drama-timeline";
import { ProjectStore } from "../../src/main/project/store";
import { requireTestValue } from "../require-test-value";

test("短剧时间线缺省、修订保存、重开和冲突保护", async () => {
  const root = await mkdtemp(join(tmpdir(), "drama-timeline-"));
  let store = await ProjectStore.create(root, "时间线");
  try {
    let doc = await createDrama(store, { title: "两集", script: "第一集。第二集。" });
    doc = await addDramaSegment(store, {
      episode_no: 1,
      revision: doc.revision,
      seconds: 5,
      prompt: "开门",
    });
    const segment = requireTestValue(doc.segments?.[0]);
    const initial = dramaTimeline(store, 1, 0);
    expect(initial.revision).toBe(0);
    expect(initial.tracks.find((track) => track.kind === "main")?.clips).toMatchObject([
      {
        ref: null,
        outMs: 5000,
        host: { kind: "segment", segmentId: segment.id, followChosen: true },
      },
    ]);

    await expect(
      saveDramaTimeline(store, {
        episodeNo: 1,
        episodeOrder: 0,
        expectedRevision: initial.revision,
        timeline: {
          ...initial,
          tracks: initial.tracks.map((track) =>
            track.kind === "overlay"
              ? {
                  ...track,
                  clips: [
                    {
                      id: "audio-overlay",
                      type: "audio",
                      ref: "asset:missing",
                      startMs: 0,
                      inMs: 0,
                      outMs: 1000,
                      muted: false,
                      volume: 100,
                      fadeInMs: 0,
                      fadeOutMs: 0,
                      overlay: null,
                      text: null,
                      host: { kind: "asset", assetId: "missing" },
                    },
                  ],
                }
              : track,
          ),
        },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    const saved = await saveDramaTimeline(store, {
      episodeNo: 1,
      episodeOrder: 0,
      expectedRevision: 0,
      timeline: {
        ...initial,
        tracks: initial.tracks.map((track) =>
          track.kind === "main"
            ? { ...track, clips: track.clips.map((clip) => ({ ...clip, outMs: 4000 })) }
            : track,
        ),
      },
    });
    expect(saved.revision).toBe(1);
    const directory = store.directory;
    await store.close();
    store = await ProjectStore.open(directory);
    expect(dramaTimeline(store, 1, 0)).toEqual(saved);

    await expect(
      saveDramaTimeline(store, {
        episodeNo: 1,
        episodeOrder: 0,
        expectedRevision: 0,
        timeline: initial,
      }),
    ).rejects.toMatchObject({ code: "PROJECT_CONFLICT" });
    expect(dramaDocument(store.snapshot)?.episodes[0]?.timeline).toEqual(saved);
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("片段删除名单和重新加入片段在时间线对账时保持一致", async () => {
  const root = await mkdtemp(join(tmpdir(), "drama-timeline-reconcile-"));
  const store = await ProjectStore.create(root, "时间线对账");
  try {
    let doc = await createDrama(store, { title: "三段", script: "开场。" });
    doc = await addDramaSegment(store, {
      episode_no: 1,
      revision: doc.revision,
      seconds: 5,
      prompt: "一",
    });
    doc = await addDramaSegment(store, {
      episode_no: 1,
      revision: doc.revision,
      seconds: 6,
      prompt: "二",
    });
    const [first, second] = requireTestValue(doc.segments);
    const initial = dramaTimeline(store, 1, 0);
    const saved = await saveDramaTimeline(store, {
      episodeNo: 1,
      episodeOrder: 0,
      expectedRevision: 0,
      timeline: {
        ...initial,
        removedSegmentIds: [requireTestValue(second).id],
        tracks: initial.tracks.map((track) =>
          track.kind === "main"
            ? { ...track, clips: track.clips.filter((clip) => clip.host?.segmentId !== second?.id) }
            : track,
        ),
      },
    });
    expect(saved.removedSegmentIds).toEqual([requireTestValue(second).id]);
    doc = requireTestValue(dramaDocument(store.snapshot));
    doc = await addDramaSegment(store, {
      episode_no: 1,
      revision: doc.revision,
      seconds: 7,
      prompt: "三",
    });
    const reconciled = dramaTimeline(store, 1, 0);
    expect(
      reconciled.tracks
        .find((track) => track.kind === "main")
        ?.clips.map((clip) => clip.host?.segmentId),
    ).toEqual([requireTestValue(first).id, requireTestValue(doc.segments?.[2]).id]);
    expect(reconciled.removedSegmentIds).toEqual([requireTestValue(second).id]);
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});

const legacyTextClip = (id: string, startMs: number, over: Partial<DramaClip> = {}): DramaClip => ({
  id,
  type: "text",
  ref: null,
  startMs,
  inMs: 0,
  outMs: 2000,
  muted: false,
  volume: 100,
  fadeInMs: 0,
  fadeOutMs: 0,
  overlay: null,
  text: { text: id, style: "subtitle", pos: "bottom", size: 100 },
  host: null,
  ...over,
});

const emptyTrack = (kind: Exclude<DramaTrack["kind"], "main">, id: string): DramaTrack => ({
  id,
  kind,
  ...(kind === "audio" ? { role: "sfx" as const } : {}),
  name: kind,
  muted: false,
  hidden: false,
  locked: false,
  clips: [],
});

test("旧 schema-valid 时间线的编辑保存不受 editor-only 限制阻塞", async () => {
  const root = await mkdtemp(join(tmpdir(), "drama-timeline-roundtrip-"));
  const store = await ProjectStore.create(root, "时间线兼容");
  try {
    let doc = await createDrama(store, { title: "兼容", script: "第一集。" });
    doc = await addDramaSegment(store, {
      episode_no: 1,
      revision: doc.revision,
      seconds: 60,
      prompt: "开门",
    });
    const segment = requireTestValue(doc.segments?.[0]);
    const initial = dramaTimeline(store, 1, 0);
    const segmentHost = { kind: "segment" as const, segmentId: segment.id, followChosen: true };
    const overlayClip = (id: string, startMs: number): DramaClip => ({
      id,
      type: "video",
      ref: null,
      startMs,
      inMs: 0,
      outMs: 1000,
      muted: false,
      volume: 100,
      fadeInMs: 0,
      fadeOutMs: 0,
      overlay: { x: 90, y: 10, scale: 300, opacity: 100 },
      text: null,
      host: segmentHost,
    });
    const tracks: DramaTrack[] = [
      ...initial.tracks,
      emptyTrack("overlay", "overlay-extra-1"),
      emptyTrack("overlay", "overlay-extra-2"),
      emptyTrack("overlay", "overlay-extra-3"),
      emptyTrack("overlay", "overlay-extra-4"),
      emptyTrack("text", "text-extra-1"),
      emptyTrack("text", "text-extra-2"),
      emptyTrack("text", "text-extra-3"),
      emptyTrack("text", "text-extra-4"),
      emptyTrack("audio", "audio-extra-1"),
      emptyTrack("audio", "audio-extra-2"),
      emptyTrack("audio", "audio-extra-3"),
      emptyTrack("audio", "audio-extra-4"),
      emptyTrack("audio", "audio-extra-5"),
    ].map((track) => {
      if (track.kind === "main")
        return {
          ...track,
          clips: track.clips.map((clip) => ({
            ...clip,
            type: "image" as const,
            outMs: 31_000,
            fadeInMs: 4000,
            fadeOutMs: 3000,
          })),
        };
      if (track.kind === "overlay" && track.id === "overlay1")
        return { ...track, clips: [overlayClip("overlap-1", 0), overlayClip("overlap-2", 500)] };
      if (track.kind === "text" && track.id === "text1")
        return {
          ...track,
          clips: [
            legacyTextClip("legacy-text", 0, {
              text: { text: "旧字幕", style: "subtitle", pos: "bottom", size: 200 },
            }),
          ],
        };
      return track;
    });
    await store.updateGeneration((state) => {
      const current = dramaDocument(state);
      if (!current) throw new Error("缺少短剧内容");
      const episode = current.episodes.find((item) => item.episode_no === 1);
      if (!episode) throw new Error("缺少分集");
      episode.timeline = { ...initial, tracks };
      state.extensions["link-studio:drama"] = current;
      return { changed: true, result: null };
    });

    const read = dramaTimeline(store, 1, 0);
    expect(read.tracks).toHaveLength(18);
    expect(read.tracks.find((track) => track.kind === "main")?.clips[0]).toMatchObject({
      type: "image",
      outMs: 31_000,
      fadeInMs: 4000,
      fadeOutMs: 3000,
    });
    expect(read.tracks.find((track) => track.kind === "overlay")?.clips).toHaveLength(2);
    expect(read.tracks.find((track) => track.kind === "text")?.clips[0]?.text?.size).toBe(200);
    expect(read.tracks.find((track) => track.kind === "overlay")?.clips[0]?.overlay).toEqual({
      x: 90,
      y: 10,
      scale: 300,
      opacity: 100,
    });

    const unrelatedEdit = {
      ...read,
      tracks: read.tracks.map((track) =>
        track.id === "audio-extra-5" ? { ...track, muted: true } : track,
      ),
    };
    const saved = await saveDramaTimeline(store, {
      episodeNo: 1,
      episodeOrder: 0,
      expectedRevision: 0,
      timeline: unrelatedEdit,
    });
    expect(saved.revision).toBe(1);
    expect(saved.tracks).toHaveLength(18);
    expect(saved.tracks.find((track) => track.kind === "main")?.clips[0]).toMatchObject({
      type: "image",
      outMs: 31_000,
      fadeInMs: 4000,
      fadeOutMs: 3000,
    });
    expect(saved.tracks.find((track) => track.kind === "overlay")?.clips).toHaveLength(2);
    expect(saved.tracks.find((track) => track.kind === "text")?.clips[0]?.text?.size).toBe(200);
    expect(saved.tracks.find((track) => track.id === "audio-extra-5")?.muted).toBe(true);
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("旧 overlay=null 在读取和保存 round-trip 中保持原语义", async () => {
  const root = await mkdtemp(join(tmpdir(), "drama-timeline-overlay-null-"));
  const store = await ProjectStore.create(root, "叠加兼容");
  try {
    let doc = await createDrama(store, { title: "兼容", script: "第一集。" });
    doc = await addDramaSegment(store, {
      episode_no: 1,
      revision: doc.revision,
      seconds: 5,
      prompt: "开门",
    });
    const segment = requireTestValue(doc.segments?.[0]);
    const initial = dramaTimeline(store, 1, 0);
    const legacy = {
      ...initial,
      tracks: initial.tracks.map((track) =>
        track.kind === "overlay"
          ? {
              ...track,
              clips: [
                {
                  ...legacyTextClip("legacy-overlay", 0),
                  type: "video" as const,
                  text: null,
                  host: { kind: "segment" as const, segmentId: segment.id, followChosen: true },
                },
              ],
            }
          : track,
      ),
    };
    const saved = await saveDramaTimeline(store, {
      episodeNo: 1,
      episodeOrder: 0,
      expectedRevision: 0,
      timeline: legacy,
    });
    expect(saved.tracks.find((track) => track.kind === "overlay")?.clips[0]?.overlay).toBeNull();
    expect(
      dramaTimeline(store, 1, 0).tracks.find((track) => track.kind === "overlay")?.clips[0]
        ?.overlay,
    ).toBeNull();
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});
