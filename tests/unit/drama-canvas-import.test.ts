import { expect, test } from "vitest";
import type { DramaDocument } from "../../packages/link-studio-core/src/drama";
import type { DramaTimeline } from "../../packages/link-studio-core/src/drama-timeline";
import type { ProjectState } from "../../packages/link-studio-core/src/project";
import { planDramaCanvasImport } from "../../src/main/project/drama-canvas-import";

const projectId = "11111111-1111-4111-8111-111111111111";
const chosenAsset = "22222222-2222-4222-8222-222222222222";
const otherAsset = "33333333-3333-4333-8333-333333333333";
const finalAsset = "44444444-4444-4444-8444-444444444444";
const importAsset = "55555555-5555-4555-8555-555555555555";
const sharedAsset = "66666666-6666-4666-8666-666666666666";
const segmentId = "1234567890abcdef1234567890abcdef";

function asset(assetId: string, mediaType: "image" | "video" | "audio") {
  return {
    assetId,
    createdAt: "2026-12-24T00:00:00.000Z",
    origin: "generated" as const,
    displayName: `${assetId}.${mediaType}`,
    mediaType,
    mimeType: mediaType === "image" ? "image/png" : `${mediaType}/mp4`,
    sha256: "a".repeat(64),
    sizeBytes: 1,
    importMode: "copy" as const,
    storage: { kind: "blob" as const, hash: "b".repeat(64) },
    metadata: {},
    availability: "ready" as const,
  };
}

function state(): ProjectState {
  return {
    schemaVersion: 1,
    projectId,
    name: "短剧",
    createdAt: "2026-12-24T00:00:00.000Z",
    updatedAt: "2026-12-24T00:00:00.000Z",
    revision: 7,
    parentHash: null,
    commitHash: "c".repeat(64),
    assets: {
      [chosenAsset]: asset(chosenAsset, "video"),
      [otherAsset]: asset(otherAsset, "video"),
      [finalAsset]: asset(finalAsset, "video"),
      [importAsset]: asset(importAsset, "audio"),
      [sharedAsset]: asset(sharedAsset, "image"),
    },
    canvas: {
      schemaVersion: 1,
      revision: 3,
      viewport: { x: 0, y: 0, zoom: 1 },
      nodes: [
        {
          id: "shared-character",
          type: "creative",
          position: { x: 0, y: 0 },
          data: {
            kind: "image",
            text: "",
            label: "共用人物",
            assetId: sharedAsset,
            outputs: [
              { id: "v1", kind: "image", assetId: sharedAsset, createdAt: "2026-12-24" },
              {
                id: "missing",
                kind: "image",
                assetId: "77777777-7777-4777-8777-777777777777",
                createdAt: "2026-12-24",
              },
            ],
            activeOutputId: "v1",
            drama: {
              type: "character",
              name: "林默",
              look: "默认",
              description: "",
              aliases: [],
              episodes: [],
            },
            character: {
              name: "林默",
              look: "默认",
              description: "",
              extraAssetIds: [],
            },
          },
        },
        {
          id: "episode-two-prop",
          type: "creative",
          position: { x: 0, y: 400 },
          data: {
            kind: "image",
            text: "",
            label: "第二集道具",
            drama: {
              type: "prop",
              name: "钥匙",
              look: "",
              description: "",
              aliases: [],
              episodes: [2],
            },
          },
        },
        {
          id: "legacy",
          type: "future-node",
          position: { x: 2, y: 2 },
          data: { label: "未来节点" },
        },
      ],
      edges: [{ id: "dangling", source: "shared-character", target: "episode-two-prop" }],
    },
    compositions: {},
    jobs: {
      chosen: {
        id: "chosen",
        kind: "video",
        nodeId: `seg:${segmentId}`,
        status: "succeeded",
        outputs: [{ kind: "video", assetId: chosenAsset }],
      },
      alternate: {
        id: "alternate",
        kind: "video",
        nodeId: `seg:${segmentId}`,
        status: "succeeded",
        outputs: [{ kind: "video", assetId: otherAsset }],
      },
    },
    operationReceipts: {},
    extensions: {
      "link-studio:drama": {
        revision: 4,
        title: "短剧",
        outline_md: "",
        characters_md: "",
        segments: [
          {
            id: segmentId,
            episode_no: 1,
            seq: 0,
            prompt: "镜头",
            seconds: 5,
            revision: 1,
            take_ids: ["chosen", "alternate"],
            chosen_task_id: "chosen",
          },
        ],
        jobs: [
          {
            id: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            step: "compose",
            episodes: [1],
            request: { step: "compose", episodes: [1] },
            status: "succeeded",
            frozen_credits: 0,
            created_at: "2026-12-23T00:00:00.000Z",
            final_asset_id: otherAsset,
            approval_id: "approval-old",
            approval_hash: "d".repeat(64),
          },
          {
            id: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
            step: "compose",
            episodes: [1],
            request: { step: "compose", episodes: [1] },
            status: "succeeded",
            frozen_credits: 0,
            created_at: "2026-12-24T00:00:00.000Z",
            final_asset_id: finalAsset,
            approval_id: "approval-final",
            approval_hash: "e".repeat(64),
          },
        ],
        episodes: [
          {
            episode_no: 1,
            title: "第一集",
            synopsis: "",
            script_md: "第一集正文",
            final_asset_id: finalAsset,
            timeline: {
              revision: 2,
              imports: [importAsset],
              removedSegmentIds: [],
              tracks: [
                {
                  id: "main",
                  kind: "main",
                  name: "主轨",
                  muted: false,
                  hidden: false,
                  locked: false,
                  clips: [
                    {
                      id: "clip1",
                      type: "video",
                      ref: `asset:${chosenAsset}`,
                      startMs: 0,
                      inMs: 0,
                      outMs: 5000,
                      muted: false,
                      volume: 100,
                      fadeInMs: 0,
                      fadeOutMs: 0,
                      overlay: null,
                      text: null,
                      host: {
                        kind: "segment",
                        segmentId,
                        taskId: "chosen",
                        followChosen: true,
                      },
                    },
                  ],
                },
              ],
            },
          },
          { episode_no: 2, title: "第二集", synopsis: "", script_md: "第二集正文" },
        ],
      },
    },
  } as ProjectState;
}

test("按分集和内容精确规划，共用资产保留、分集外资产及悬空边排除且源状态不变", () => {
  const source = state();
  const before = structuredClone(source);
  const plan = planDramaCanvasImport(source, { episodes: [1], content: ["script", "assets"] });
  const nodes = plan.operations.flatMap((operation) =>
    operation.type === "putNode" ? [operation.node] : [],
  );
  const edges = plan.operations.filter((operation) => operation.type === "putEdge");
  expect(nodes.map((node) => node.id)).toEqual(
    expect.arrayContaining(["drama-import-script:1", "shared-character"]),
  );
  expect(nodes.map((node) => node.id)).not.toContain("episode-two-prop");
  expect(edges).toHaveLength(0);
  expect(plan.report.gaps).toEqual(expect.arrayContaining([expect.stringContaining("悬空连线")]));
  expect(plan.assetIds).toEqual([sharedAsset]);
  expect(plan.report.gaps).toEqual(expect.arrayContaining([expect.stringContaining("历史产物")]));
  expect(source).toEqual(before);
});

test("批量导入多集剧本时自动分组且组内位置保持有效", () => {
  const source = state();
  const drama = source.extensions["link-studio:drama"] as DramaDocument;
  drama.episodes.push({
    episode_no: 3,
    title: "第三集",
    synopsis: "",
    script_md: "第三集正文",
    script_status: "ready",
    locked: false,
    revision: 1,
  });
  const plan = planDramaCanvasImport(source, { episodes: [], content: ["script"] });
  const nodes = plan.operations.flatMap((operation) =>
    operation.type === "putNode" ? [operation.node] : [],
  );
  const group = nodes.find((node) => node.type === "group" && node.data.label === "剧本文稿");
  expect(group).toBeDefined();
  expect(
    nodes.filter((node) => node.type === "creative" && node.parentId === group?.id),
  ).toHaveLength(3);
});

test("媒体仅保留已选主视频，保留最终成片；不会带入未采用候选", () => {
  const plan = planDramaCanvasImport(state(), { episodes: [1], content: ["media"] });
  expect(plan.assetIds).toEqual(expect.arrayContaining([chosenAsset, finalAsset]));
  expect(plan.assetIds).toEqual(expect.arrayContaining([chosenAsset, otherAsset, finalAsset]));
  const serialized = JSON.stringify(plan.operations);
  expect(serialized).toContain(chosenAsset);
  expect(serialized).toContain(finalAsset);
  const finalNode = plan.operations
    .flatMap((operation) => (operation.type === "putNode" ? [operation.node] : []))
    .find((node) => node.id === "drama-import-final:1");
  if (finalNode?.type !== "creative") throw new Error("missing final output node");
  expect(finalNode.data.outputs?.map((output) => output.assetId)).toEqual([otherAsset, finalAsset]);
  expect(finalNode.data.assetId).toBe(finalAsset);
  expect(
    JSON.stringify(
      plan.operations.filter((operation) =>
        operation.type === "putNode"
          ? operation.node.id === `drama-import-video:${segmentId}`
          : false,
      ),
    ),
  ).not.toContain(otherAsset);
});

test("时间线用可编辑文本投影保存原生配方，并为 imports 与片段媒体建立引用节点", () => {
  const plan = planDramaCanvasImport(state(), { episodes: [1], content: ["timeline"] });
  const node = plan.operations
    .flatMap((operation) => (operation.type === "putNode" ? [operation.node] : []))
    .find((entry) => entry.id === "drama-import-timeline:1");
  expect(node?.type).toBe("creative");
  if (node?.type !== "creative") throw new Error("missing timeline node");
  expect(node.data.kind).toBe("script");
  expect(node.data.text).toContain("完整时间线配方");
  expect(
    (
      node.data as typeof node.data & {
        dramaTimeline?: { episodeNo: number; timeline: unknown };
      }
    ).dramaTimeline,
  ).toMatchObject({ episodeNo: 1, timeline: { revision: 2, imports: [importAsset] } });
  expect(plan.assetIds).toEqual(expect.arrayContaining([chosenAsset, importAsset]));
  expect(
    plan.operations.filter((operation) => operation.type === "putEdge").length,
  ).toBeGreaterThan(0);
});

test("时间线缺失素材作为缺口清理，投影不再携带未复制的素材引用", () => {
  const source = state();
  const document = source.extensions["link-studio:drama"] as DramaDocument;
  const episode = document.episodes[0];
  if (!episode?.timeline) throw new Error("missing timeline");
  const missing = "77777777-7777-4777-8777-777777777777";
  episode.timeline.imports = [importAsset, missing];
  episode.timeline.tracks[0]?.clips.push({
    id: "missing-clip",
    type: "video",
    ref: `asset:${missing}`,
    startMs: 5000,
    inMs: 0,
    outMs: 1000,
    muted: false,
    volume: 100,
    fadeInMs: 0,
    fadeOutMs: 0,
    overlay: null,
    text: null,
    host: { kind: "asset", assetId: missing },
  });
  const plan = planDramaCanvasImport(source, { episodes: [1], content: ["timeline"] });
  const node = plan.operations
    .flatMap((operation) => (operation.type === "putNode" ? [operation.node] : []))
    .find((entry) => entry.id === "drama-import-timeline:1");
  if (node?.type !== "creative") throw new Error("missing timeline node");
  const projection = (
    node.data as typeof node.data & {
      dramaTimeline?: { timeline: DramaTimeline };
    }
  ).dramaTimeline?.timeline;
  if (!projection) throw new Error("missing timeline projection");
  expect(projection.imports).toEqual([importAsset]);
  expect(projection.tracks[0]?.clips.find((clip) => clip.id === "missing-clip")).toMatchObject({
    ref: null,
    host: null,
  });
  expect(plan.assetIds).toEqual(expect.arrayContaining([chosenAsset, importAsset]));
  expect(plan.assetIds).not.toContain(missing);
  expect(plan.report.gaps).toEqual(expect.arrayContaining([expect.stringContaining(missing)]));
  expect(JSON.stringify(node.data)).not.toContain(missing);
});
