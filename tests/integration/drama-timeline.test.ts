import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
