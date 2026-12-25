import type { DramaClip, DramaTimeline, DramaTrack } from "@link-studio/core";
import { describe, expect, it } from "vitest";
import {
  clipsInRange,
  moveClip,
  removeClips,
  splitClip,
  trimClip,
} from "../../src/renderer/workspace/drama-final-timeline";

const clip = (id: string, startMs: number, outMs = 2000): DramaClip => ({
  id,
  type: "video",
  ref: id,
  startMs,
  inMs: 0,
  outMs,
  muted: false,
  volume: 100,
  fadeInMs: 0,
  fadeOutMs: 0,
  overlay: null,
  text: null,
  host: { kind: "asset", assetId: id },
});

const track = (id: string, kind: DramaTrack["kind"], clips: DramaClip[]): DramaTrack => ({
  id,
  kind,
  ...(kind === "audio" ? { role: "voice" as const } : {}),
  name: id,
  muted: false,
  hidden: false,
  locked: false,
  clips,
});

const timeline = (): DramaTimeline => ({
  revision: 3,
  tracks: [
    track("overlay", "overlay", []),
    track("main", "main", [clip("a", 0), clip("b", 2000)]),
    track("audio", "audio", []),
  ],
});

describe("成片时间线编辑模型", () => {
  it("支持主轨与叠加轨之间跨轨拖动，并吸附相邻边界", () => {
    const source = timeline();
    const moved = moveClip(source, "b", "overlay", 2180);

    expect(moved).not.toBe(source);
    expect(moved.revision).toBe(4);
    expect(moved.tracks.find((item) => item.id === "main")?.clips.map((item) => item.id)).toEqual([
      "a",
    ]);
    expect(moved.tracks.find((item) => item.id === "overlay")?.clips[0]).toMatchObject({
      id: "b",
      startMs: 2000,
    });
  });

  it("裁剪保持最小时长，拆分后主轨继续首尾相接", () => {
    const source = timeline();
    const trimmed = trimClip(source, "a", "end", -1800);
    const first = trimmed.tracks.find((item) => item.id === "main")?.clips[0];
    expect(first?.outMs).toBe(500);

    const split = splitClip(source, "a", 1000, "a2");
    const clips = split.tracks.find((item) => item.id === "main")?.clips;
    expect(clips?.map((item) => [item.id, item.startMs, item.inMs, item.outMs])).toEqual([
      ["a", 0, 0, 1000],
      ["a2", 1000, 1000, 2000],
      ["b", 2000, 0, 2000],
    ]);
  });

  it("框选返回所有与区间相交的片段", () => {
    const source = timeline();
    expect([...clipsInRange(source, 1500, 2500)]).toEqual(["a", "b"]);
  });

  it("删除或拆分短剧片段时标记原段，避免保存后被还原", () => {
    const source = timeline();
    const segmentTimeline: DramaTimeline = {
      ...source,
      tracks: source.tracks.map((item) =>
        item.kind === "main"
          ? {
              ...item,
              clips: item.clips.map((clip, index) =>
                index === 0
                  ? {
                      ...clip,
                      host: {
                        kind: "segment",
                        segmentId: "segment-a",
                        taskId: "task-a",
                        followChosen: true,
                      },
                    }
                  : clip,
              ),
            }
          : item,
      ),
    };
    const deleted = removeClips(segmentTimeline, new Set(["a"]));
    expect(deleted.removedSegmentIds).toContain("segment-a");

    const split = splitClip(segmentTimeline, "a", 1000, "a2");
    expect(split.removedSegmentIds).toContain("segment-a");
    expect(
      split.tracks
        .find((item) => item.kind === "main")
        ?.clips.slice(0, 2)
        .map((item) => item.host?.kind),
    ).toEqual(["asset", "asset"]);
  });
});
