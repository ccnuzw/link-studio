import {
  clampDramaClip,
  type DramaClip,
  type DramaTimeline,
  type DramaTrack,
  type ProjectAsset,
} from "@link-studio/core";
import { describe, expect, it } from "vitest";
import {
  clipFromAsset,
  clipsInRange,
  insertAssetClip,
  moveClip,
  removeClips,
  snapMs,
  splitClip,
  trimClip,
  updateClip,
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

const asset = (over: Partial<ProjectAsset>): ProjectAsset =>
  ({
    assetId: "asset-1",
    mediaType: "video",
    availability: "ready",
    metadata: {},
    ...over,
  }) as ProjectAsset;

const textClip = (id: string, startMs: number, over: Partial<DramaClip> = {}): DramaClip => ({
  ...clip(id, startMs),
  type: "text",
  ref: null,
  text: { text: id, style: "subtitle", pos: "bottom", size: 100 },
  host: null,
  ...over,
});

describe("时间线属性夹取与边界（对齐上游 timeline-editor 模型）", () => {
  it("updateClip 把音量、淡入淡出、叠加大小和字号夹到范围内", () => {
    const source = timeline();
    const loud = updateClip(source, "a", { volume: 999 });
    expect(loud.tracks.find((item) => item.id === "main")?.clips[0]?.volume).toBe(200);
    const quiet = updateClip(source, "a", { volume: -20 });
    expect(quiet.tracks.find((item) => item.id === "main")?.clips[0]?.volume).toBe(0);

    const faded = updateClip(source, "a", { fadeInMs: 10_000, fadeOutMs: 10_000 });
    const fadedClip = faded.tracks.find((item) => item.id === "main")?.clips[0];
    expect(fadedClip?.fadeInMs).toBe(2000);
    expect(fadedClip?.fadeOutMs).toBe(0);

    const long = timeline();
    long.tracks = long.tracks.map((item) =>
      item.id === "main"
        ? { ...item, clips: [clip("a", 0, 10_000)] }
        : item.id === "overlay"
          ? {
              ...item,
              clips: [
                {
                  ...clip("o", 0, 10_000),
                  overlay: { x: 50, y: 50, scale: 300, opacity: 100 },
                },
              ],
            }
          : item,
    );
    const clamped = updateClip(long, "a", { fadeInMs: 5000, fadeOutMs: 5000 });
    const longClip = clamped.tracks.find((item) => item.id === "main")?.clips[0];
    expect([longClip?.fadeInMs, longClip?.fadeOutMs]).toEqual([3000, 3000]);
    const overlay = updateClip(long, "o", {
      overlay: { x: 150, y: -3, scale: 300, opacity: 120 },
    });
    expect(overlay.tracks.find((item) => item.id === "overlay")?.clips[0]?.overlay).toEqual({
      x: 100,
      y: 0,
      scale: 100,
      opacity: 100,
    });
  });

  it("文字字号夹到 60–180，编辑不重置既有图片入点", () => {
    const source: DramaTimeline = {
      revision: 1,
      tracks: [
        track("text", "text", [textClip("t", 0, { outMs: 2000 })]),
        track("main", "main", [
          {
            ...clip("i", 0, 3000),
            type: "image",
            inMs: 1000,
            outMs: 4000,
          },
        ]),
      ],
    };
    const big = updateClip(source, "t", {
      text: { text: "t", style: "subtitle", pos: "bottom", size: 250 },
    });
    expect(big.tracks.find((item) => item.id === "text")?.clips[0]?.text?.size).toBe(180);
    const small = updateClip(source, "t", {
      text: { text: "t", style: "subtitle", pos: "bottom", size: 20 },
    });
    expect(small.tracks.find((item) => item.id === "text")?.clips[0]?.text?.size).toBe(60);
    const image = updateClip(source, "i", { volume: 80 });
    const imageClip = image.tracks.find((item) => item.id === "main")?.clips[0];
    expect([imageClip?.inMs, imageClip?.outMs, imageClip?.volume]).toEqual([1000, 4000, 80]);
  });

  it("拖动吸附包含播放头目标", () => {
    const source = timeline();
    expect(snapMs(source, 3940, undefined, 3900)).toBe(3900);
    expect(snapMs(source, 3940)).toBe(4000);
    const moved = moveClip(source, "a", "overlay", 3940, true, 3900);
    expect(moved.tracks.find((item) => item.id === "overlay")?.clips[0]?.startMs).toBe(3900);
    const withoutPlayhead = moveClip(source, "a", "overlay", 3940, true);
    expect(withoutPlayhead.tracks.find((item) => item.id === "overlay")?.clips[0]?.startMs).toBe(
      4000,
    );
  });

  it("跨轨移动时补齐或清理叠加参数", () => {
    const source = timeline();
    const toOverlay = moveClip(source, "a", "overlay", 4000, false);
    expect(toOverlay.tracks.find((item) => item.id === "overlay")?.clips[0]?.overlay).toEqual({
      x: 50,
      y: 50,
      scale: 100,
      opacity: 100,
    });
    const withOverlay: DramaTimeline = {
      ...source,
      tracks: source.tracks.map((item) =>
        item.id === "overlay"
          ? {
              ...item,
              clips: [{ ...clip("o", 0), overlay: { x: 20, y: 30, scale: 60, opacity: 80 } }],
            }
          : item,
      ),
    };
    const toMain = moveClip(withOverlay, "o", "main", 0, false);
    expect(toMain.tracks.find((item) => item.id === "main")?.clips[1]?.overlay).toBeNull();
  });

  it("裁剪不超出素材全长，图片最长 30 秒，附属轨不压到相邻片段", () => {
    const source = timeline();
    const capped = trimClip(source, "a", "end", 9000, 3000);
    expect(capped.tracks.find((item) => item.id === "main")?.clips[0]?.outMs).toBe(3000);
    const uncapped = trimClip(source, "a", "end", 9000);
    expect(uncapped.tracks.find((item) => item.id === "main")?.clips[0]?.outMs).toBe(11_000);

    const imageTimeline: DramaTimeline = {
      revision: 1,
      tracks: [track("main", "main", [{ ...clip("i", 0, 3000), type: "image" }])],
    };
    const imageEnd = trimClip(imageTimeline, "i", "end", 999_999);
    expect(imageEnd.tracks[0]?.clips[0]).toMatchObject({ inMs: 0, outMs: 30_000 });
    const imageStart = trimClip(imageTimeline, "i", "start", 1000);
    expect(imageStart.tracks[0]?.clips[0]).toMatchObject({ inMs: 0, outMs: 2000 });

    const attached: DramaTimeline = {
      revision: 1,
      tracks: [
        track("main", "main", []),
        track("overlay", "overlay", [
          clip("o1", 0, 2000),
          { ...clip("o2", 3000, 3000), inMs: 1000 },
        ]),
      ],
    };
    const grown = trimClip(attached, "o1", "end", 5000, 10_000);
    expect(grown.tracks.find((item) => item.id === "overlay")?.clips[0]?.outMs).toBe(3000);
    const shifted = trimClip(attached, "o2", "start", -5000, 10_000);
    expect(shifted.tracks.find((item) => item.id === "overlay")?.clips[1]).toMatchObject({
      startMs: 2000,
      inMs: 0,
    });

    const withIn: DramaTimeline = {
      revision: 1,
      tracks: [
        track("main", "main", []),
        track("overlay", "overlay", [
          clip("o1", 0, 1000),
          { ...clip("o2", 3000, 3000), inMs: 1000 },
        ]),
      ],
    };
    const inBounded = trimClip(withIn, "o2", "start", -5000, 10_000);
    expect(inBounded.tracks.find((item) => item.id === "overlay")?.clips[1]).toMatchObject({
      startMs: 2000,
      inMs: 0,
      outMs: 3000,
    });
  });

  it("裁剪缩短后淡入淡出跟着夹紧，文字片段只改时长", () => {
    const faded: DramaTimeline = {
      revision: 1,
      tracks: [track("main", "main", [{ ...clip("a", 0, 4000), fadeInMs: 2000, fadeOutMs: 2000 }])],
    };
    const short = trimClip(faded, "a", "end", -3500);
    expect(short.tracks[0]?.clips[0]).toMatchObject({
      outMs: 500,
      fadeInMs: 500,
      fadeOutMs: 0,
    });
    const text: DramaTimeline = {
      revision: 1,
      tracks: [track("text", "text", [textClip("t", 0, { outMs: 2000 })])],
    };
    const longer = trimClip(text, "t", "end", 1000);
    expect(longer.tracks[0]?.clips[0]).toMatchObject({ inMs: 0, outMs: 3000 });
    const shorter = trimClip(text, "t", "start", 500);
    expect(shorter.tracks[0]?.clips[0]).toMatchObject({ inMs: 0, outMs: 1500 });
  });

  it("图片拆分后两段入点都为 0，拆分不保留跨段淡入淡出", () => {
    const source: DramaTimeline = {
      revision: 1,
      tracks: [
        track("main", "main", [
          { ...clip("i", 0, 2000), type: "image", fadeInMs: 500, fadeOutMs: 500 },
        ]),
      ],
    };
    const split = splitClip(source, "i", 1000.4, "i2");
    const clips = split.tracks[0]?.clips;
    expect(clips?.map((item) => [item.id, item.startMs, item.inMs, item.outMs])).toEqual([
      ["i", 0, 0, 1000],
      ["i2", 1000, 0, 1000],
    ]);
    expect([clips?.[0]?.fadeOutMs, clips?.[1]?.fadeInMs]).toEqual([0, 0]);
  });

  it("素材片段默认时长、图片上限 30 秒、最短 0.5 秒", () => {
    const image = clipFromAsset(asset({ mediaType: "image", metadata: {} }));
    expect(image.outMs).toBe(3000);
    const longImage = clipFromAsset(
      asset({ mediaType: "image", metadata: { durationMs: 40_000 } }),
    );
    expect(longImage.outMs).toBe(30_000);
    const tiny = clipFromAsset(asset({ metadata: { durationMs: 120 } }));
    expect(tiny.outMs).toBe(500);
    const video = clipFromAsset(asset({ metadata: { durationMs: 8000 } }));
    expect(video.outMs).toBe(8000);
  });

  it("放入片段时补齐叠加参数、清理非叠加轨的叠加参数，并夹住范围", () => {
    const source: DramaTimeline = {
      revision: 1,
      tracks: [track("main", "main", []), track("overlay", "overlay", [])],
    };
    const image = {
      ...clip("o", 0, 40_000),
      type: "image" as const,
      overlay: null,
    };
    const placed = insertAssetClip(source, "overlay", image, 1980, 2000);
    expect(placed.tracks.find((item) => item.id === "overlay")?.clips[0]).toMatchObject({
      startMs: 2000,
      outMs: 30_000,
      overlay: { x: 50, y: 50, scale: 100, opacity: 100 },
    });
    const onMain = insertAssetClip(source, "main", { ...clip("m", 0), overlay: null }, 0);
    expect(onMain.tracks.find((item) => item.id === "main")?.clips[0]?.overlay).toBeNull();
  });

  it("拆分和裁剪保持每段最短 0.5 秒，附属轨起点不越过前一段", () => {
    const source = timeline();
    expect(splitClip(source, "a", 400, "a2")).toBe(source);
    expect(splitClip(source, "a", 1600, "a2")).toBe(source);
    const split = splitClip(source, "a", 500, "a2");
    expect(split.tracks.find((item) => item.id === "main")?.clips.map((item) => item.id)).toEqual([
      "a",
      "a2",
      "b",
    ]);
    const shortEnd = trimClip(source, "a", "end", -99_999);
    expect(shortEnd.tracks.find((item) => item.id === "main")?.clips[0]?.outMs).toBe(500);
    const shortStart = trimClip(source, "a", "start", 99_999);
    expect(shortStart.tracks.find((item) => item.id === "main")?.clips[0]).toMatchObject({
      inMs: 1500,
      outMs: 2000,
    });
    const attached: DramaTimeline = {
      revision: 1,
      tracks: [
        track("main", "main", []),
        track("overlay", "overlay", [
          clip("o1", 0, 2500),
          { ...clip("o2", 4000, 4000), inMs: 3000 },
        ]),
      ],
    };
    const bounded = trimClip(attached, "o2", "start", -5000, 10_000);
    expect(bounded.tracks.find((item) => item.id === "overlay")?.clips[1]).toMatchObject({
      startMs: 2500,
      inMs: 1500,
      outMs: 4000,
    });
  });

  it("移动或放入片段不能与同轨片段重叠，紧贴边界可以", () => {
    const source: DramaTimeline = {
      revision: 1,
      tracks: [
        track("main", "main", [clip("a", 0, 2000)]),
        track("overlay", "overlay", [
          {
            ...clip("o1", 0, 2000),
            overlay: { x: 50, y: 50, scale: 100, opacity: 100 },
          },
        ]),
      ],
    };
    expect(moveClip(source, "a", "overlay", 1000, false)).toBe(source);
    const touching = moveClip(source, "a", "overlay", 2000, false);
    expect(
      touching.tracks.find((item) => item.id === "overlay")?.clips.map((item) => item.id),
    ).toEqual(["o1", "a"]);
    const incoming = {
      ...clip("o2", 0, 1000),
      overlay: { x: 50, y: 50, scale: 100, opacity: 100 },
    };
    expect(insertAssetClip(source, "overlay", incoming, 1000)).toBe(source);
    const placed = insertAssetClip(source, "overlay", incoming, 2000);
    expect(
      placed.tracks.find((item) => item.id === "overlay")?.clips.map((item) => item.id),
    ).toEqual(["o1", "o2"]);
  });

  it("clampDramaClip 只夹参数，不重置 flat 入点、不截断图片时长", () => {
    const image = clampDramaClip({
      ...clip("i", 0, 40_000),
      type: "image",
      inMs: 1000,
      fadeInMs: 2500,
      fadeOutMs: 2500,
      volume: 300,
      overlay: { x: 120, y: -10, scale: 300, opacity: 150 },
    });
    expect([image.inMs, image.outMs]).toEqual([1000, 40_000]);
    expect([image.volume, image.fadeInMs, image.fadeOutMs]).toEqual([200, 2500, 2500]);
    expect(image.overlay).toEqual({ x: 100, y: 0, scale: 100, opacity: 100 });
    const short = clampDramaClip({
      ...clip("c", 0, 4000),
      fadeInMs: 2500,
      fadeOutMs: 2500,
    });
    expect([short.fadeInMs, short.fadeOutMs]).toEqual([2500, 1500]);
    const text = clampDramaClip({
      ...textClip("t", 0, { outMs: 2000 }),
      text: { text: "旧字幕", style: "subtitle", pos: "bottom", size: 220 },
    });
    expect([text.inMs, text.outMs, text.text?.size]).toEqual([0, 2000, 180]);
  });
});
