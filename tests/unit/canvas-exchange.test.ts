import { describe, expect, it } from "vitest";
import type { ProjectCanvasView } from "../../packages/link-studio-core/src/canvas";
import {
  mergeCanvasExchange,
  parseCanvasExchange,
  prepareCanvasExchange,
  serializeCanvasExchange,
} from "../../packages/link-studio-core/src/canvas-exchange";
import {
  exportLinkStudioCanvas,
  prepareCanvasImport,
} from "../../packages/link-studio-core/src/canvas-transfer";
import {
  defaultDirectorScene,
  retimeDirectorScene,
} from "../../packages/link-studio-core/src/director";
import type { DramaTimeline } from "../../packages/link-studio-core/src/drama-timeline";
import { isAssetCanvasTransfer } from "../../packages/link-studio-core/src/index";
import type { ProjectAsset } from "../../packages/link-studio-core/src/projects-api";
import upstreamFile from "../fixtures/canvas-reference.canvas.json";
import storyboardFile from "../fixtures/storyboard.canvas.json";
import { requireTestValue } from "../require-test-value";

const canvas: ProjectCanvasView = {
  nodes: [
    {
      id: "group",
      type: "group",
      position: { x: 0, y: 0 },
      width: 500,
      height: 300,
      data: { label: "一组" },
    },
    {
      id: "image",
      type: "creative",
      parentId: "group",
      position: { x: 20, y: 20 },
      data: {
        kind: "image",
        label: "图片",
        text: "",
        assetId: "11111111-1111-4111-8111-111111111111",
      },
    },
  ],
  edges: [],
  viewport: { x: 1, y: 2, zoom: 1 },
};

describe("画布交换", () => {
  it("新画布 API 只导出 Link Studio 格式，并兼容读取历史格式", () => {
    const wire = JSON.parse(exportLinkStudioCanvas(canvas, "新版导出", []).json);
    expect(wire.format).toBe("link-studio/canvas");
    expect(isAssetCanvasTransfer(wire)).toBe(true);
    expect(prepareCanvasImport(wire, []).document.nodes).toHaveLength(canvas.nodes.length);

    const legacyWire = { ...wire, format: "video-canvas/canvas" };
    expect(isAssetCanvasTransfer(legacyWire)).toBe(true);
    expect(prepareCanvasImport(legacyWire, []).document.nodes).toHaveLength(canvas.nodes.length);
  });
  it("失败文本节点往返保留可复制的任务引用，缺少任务或已成功时隐藏引用", () => {
    const makeNode = (id: string, extra: object) => ({
      id,
      position: { x: 0, y: 0 },
      type: "canvas",
      data: {
        kind: "script",
        label: id,
        text: "旧稿",
        status: "error",
        errorTaskRef: "task-ref",
        ...extra,
      },
    });
    const file = {
      format: "link-studio/canvas",
      version: 1,
      assets: {},
      canvas: {
        edges: [],
        nodes: [
          makeNode("failed", { taskId: "job-id" }),
          makeNode("missing", {}),
          makeNode("done", { taskId: "old", status: "done" }),
        ],
      },
    };
    const { nodes } = prepareCanvasImport(file, []).document;
    expect(nodes[0]?.data).toMatchObject({
      textFailureTask: { id: "job-id", reference: "task-ref" },
    });
    expect(nodes.slice(1).every((node) => !("textFailureTask" in node.data))).toBe(true);
    const exported = JSON.parse(
      exportLinkStudioCanvas({ ...canvas, nodes, edges: [] }, "任务引用", []).json,
    );
    expect(exported.canvas.nodes[0].data).toMatchObject({
      taskId: "job-id",
      errorTaskRef: "task-ref",
    });
    expect(prepareCanvasImport(exported, []).document.nodes).toEqual(nodes);
  });
  it("旧拉线锚点只换算一次，用未测量的默认尺寸，不移动组和普通左上角节点", () => {
    const position = { x: 500, y: 300 };
    const raw = (id: string, kind: string, extra: object = {}) => ({
      id,
      type: "canvas",
      position,
      data: { kind, label: id },
      ...extra,
    });
    const nodes = [
      raw("group", "group", { type: "group", origin: [1, 0.5] }),
      raw("left", "image", { origin: [0, 0.5] }),
      raw("right", "audio", { origin: [1, 0.5], width: 324, parentId: "group" }),
      raw("plain", "video"),
      raw("invalid", "image", { origin: [0, "0.5"] }),
    ];
    const file = {
      format: "link-studio/canvas",
      version: 1,
      assets: {},
      canvas: { nodes, edges: [{ id: "linked", source: "left", target: "right" }] },
    };
    const restored = prepareCanvasImport(file, []).document;
    expect(restored.nodes.map((node) => node.position)).toEqual([
      position,
      { x: 500, y: 138 },
      { x: -76, y: 138 },
      position,
      position,
    ]);
    expect(restored.nodes[2]).toMatchObject({ parentId: "group" });
    expect(restored.edges).toEqual(file.canvas.edges);
    const exchanged = JSON.parse(
      exportLinkStudioCanvas(
        { ...canvas, nodes: restored.nodes, edges: restored.edges },
        "落点",
        [],
      ).json,
    );
    expect(exchanged.canvas.nodes.every((node: object) => !("origin" in node))).toBe(true);
    expect(prepareCanvasImport(exchanged, []).document.nodes).toEqual(restored.nodes);
  });
  it("文本节点的本地模型键随原版文件往返，未选模型不写入文件", () => {
    const providerId = "11111111-1111-4111-8111-111111111111";
    const data = { kind: "script" as const, label: "正文", text: "第一镜" };
    const node = { id: "text", type: "creative" as const, position: { x: 0, y: 0 }, data };
    const nodes = [node, { ...node, id: "chosen", data: { ...data, generation: { providerId } } }];
    const file = JSON.parse(exportLinkStudioCanvas({ ...canvas, nodes }, "文本模型", []).json);
    expect(file.format).toBe("link-studio/canvas");
    expect(file.canvas.nodes.map((entry: typeof node) => entry.data)).toEqual([
      data,
      { ...data, model: providerId },
    ]);
    const restored = prepareCanvasImport(file, []).document.nodes;
    expect(restored[0]?.data).not.toHaveProperty("generation");
    expect(restored[1]?.data).toMatchObject({ ...data, generation: { modelKey: providerId } });
    expect(
      JSON.parse(exportLinkStudioCanvas({ ...canvas, nodes: restored }, "文本模型", []).json).canvas
        .nodes,
    ).toEqual(file.canvas.nodes);
  });
  it("文本交换保留失败和正文，提示词不能代替正文，也不能带回原任务", () => {
    const fixtures = [
      { status: "error", error: "服务暂时不可用", text: "上一版" },
      { status: "error", params: { prompt: "隐藏提示词" } },
      { status: "running", taskId: "旧任务", prompt: "旧提示词" },
      { status: "done", text: "已完成" },
    ];
    const nodes = fixtures.map((fields, index) => ({
      id: `text-${index}`,
      type: "canvas",
      position: { x: index * 600, y: 10 },
      data: { kind: "script", label: "对白", ...fields },
    }));
    const file = {
      format: "link-studio/canvas",
      version: 1,
      assets: {},
      canvas: { nodes, edges: [] },
    };
    const restored = prepareCanvasImport(file, []).document.nodes;
    const output = JSON.parse(
      exportLinkStudioCanvas({ ...canvas, nodes: restored }, "对白", []).json,
    );
    expect(output.canvas.nodes.map((node: { data: object }) => node.data)).toEqual([
      { kind: "script", label: "对白", status: "error", text: "上一版", error: "服务暂时不可用" },
      { kind: "script", label: "对白", status: "error", text: "" },
      { kind: "script", label: "对白", status: "idle", text: "" },
      { kind: "script", label: "对白", status: "done", text: "已完成" },
    ]);
    expect(prepareCanvasImport(output, []).document.nodes).toEqual(restored);
  });
  it("上传失败节点保留位置和错误，不携带本地重试文件", () => {
    const node = {
      id: "failed",
      type: "creative" as const,
      position: { x: 155, y: 200 },
      data: {
        kind: "video" as const,
        label: "素材",
        text: "",
        uploaded: true as const,
        uploadFailed: true as const,
      },
    };
    const exported = JSON.parse(
      exportLinkStudioCanvas({ ...canvas, nodes: [node] }, "上传", []).json,
    );
    expect(exported.canvas.nodes[0].data).toMatchObject({
      kind: "video",
      uploaded: true,
      status: "error",
      error: "上传失败，请重试",
    });
    expect(prepareCanvasImport(exported, []).document.nodes).toMatchObject([node]);
  });
  it("导演台缩略图按哈希重新绑定，缺图时仍保留场景", () => {
    const original = defaultDirectorScene();
    requireTestValue(original.characters[0]).keys = [0.01, 0.02].map((t, index) => ({
      t,
      x: index,
      z: 0,
      yaw: 0,
      ease: "linear",
    }));
    const director = retimeDirectorScene(original, 1),
      assetId = "11111111-1111-4111-8111-111111111111",
      sha256 = "a".repeat(64);
    expect(requireTestValue(director.characters[0]).keys.map(({ t, x }) => [t, x])).toEqual([
      [0, 0],
      [0, 1],
    ]);
    const image: ProjectAsset = {
      assetId,
      sha256,
      displayName: "director-thumb.jpg",
      mediaType: "image",
      mimeType: "image/jpeg",
      importMode: "copy",
      sizeBytes: 100,
      storage: { kind: "blob", hash: sha256 },
      metadata: {},
      availability: "ready",
    };
    const graph: ProjectCanvasView = {
      ...canvas,
      nodes: [
        {
          id: "director",
          position: { x: 0, y: 0 },
          type: "creative",
          data: {
            kind: "script",
            label: "导演台",
            text: "",
            director,
            directorThumbnailId: assetId,
          },
        },
      ],
    };
    const file = JSON.parse(exportLinkStudioCanvas(graph, "场景", [image]).json);
    expect(file.canvas.nodes[0].data.scene).toEqual({ ...director, thumbHash: sha256 });
    const newId = "22222222-2222-4222-8222-222222222222";
    expect(
      prepareCanvasImport(file, [{ ...image, assetId: newId }]).document.nodes[0],
    ).toMatchObject({ data: { director, directorThumbnailId: newId } });
    const absent = prepareCanvasImport(file, []);
    expect(absent.document.nodes[0]).toMatchObject({ data: { director } });
    expect(absent.document.nodes[0]?.data).not.toHaveProperty("directorThumbnailId");
    const native = prepareCanvasExchange(
      parseCanvasExchange(JSON.parse(serializeCanvasExchange(graph, "场景"))),
      new Set(),
    );
    expect(native.report.missingAssetIds).toEqual([assetId]);
    expect(native.document.nodes[0]?.data).toMatchObject({
      director,
    });
    expect(native.document.nodes[0]?.data).not.toHaveProperty("directorThumbnailId");
  });
  it.each([undefined, "upload", "generated", "library"] as const)(
    "角色音色来源 %s 导入导出往返",
    (origin) => {
      const assetId = "22222222-2222-4222-8222-222222222222";
      const sha256 = "2".repeat(64);
      const audio: ProjectAsset = {
        assetId,
        sha256,
        displayName: "角色音色.wav",
        mediaType: "audio",
        mimeType: "audio/wav",
        importMode: "copy",
        sizeBytes: 10,
        storage: { kind: "blob", hash: sha256 },
        metadata: {},
        availability: "ready",
      };
      const character = {
        name: "林舟",
        look: "夜班",
        description: "",
        extraAssetIds: [],
        voice: { assetId, ...(origin && { origin, name: "角色录音.wav" }) },
      };
      const nodes = canvas.nodes.map((node) =>
        node.type === "creative"
          ? { ...node, data: { kind: "image" as const, label: "角色卡", text: "", character } }
          : node,
      );
      const exported = JSON.parse(
        exportLinkStudioCanvas({ ...canvas, nodes }, "角色", [audio]).json,
      );
      const expected = {
        mode: "audio",
        assetHash: sha256,
        origin: origin ?? "upload",
        ...(origin && { name: "角色录音.wav" }),
      };
      expect(exported.canvas.nodes[1].data.character.voice).toEqual(expected);
      const imported = prepareCanvasImport(exported, [audio]).document;
      expect(imported.nodes[1]).toMatchObject({
        data: { character: { voice: { assetId, origin: expected.origin } } },
      });
      const roundTrip = JSON.parse(
        exportLinkStudioCanvas({ ...canvas, nodes: imported.nodes }, "角色", [audio]).json,
      );
      expect(roundTrip.canvas.nodes[1].data.character.voice).toEqual(expected);
    },
  );
  it("原版格式往返保留分镜视频的模式、时长和镜头关联", () => {
    const fixture = structuredClone(storyboardFile);
    const video = fixture.canvas.nodes.find((node) => node.data.kind === "video");
    if (!video?.data.params) throw new Error("缺少分镜视频");
    Object.assign(video.data.params, { duration: 8, op: "i2v" });
    const imported = prepareCanvasImport(fixture, []).document;
    const originalParams = { prompt: "列车进站", duration: 8, op: "i2v" };
    const exported = JSON.parse(
      exportLinkStudioCanvas({ ...imported, viewport: canvas.viewport }, "分镜", []).json,
    );
    const savedVideo = exported.canvas.nodes.find((node: { id: string }) => node.id === video.id);
    expect(savedVideo.data.params).toEqual(originalParams);
    const restored = prepareCanvasImport(exported, []).document;
    expect(restored.nodes.find((node) => node.id === video.id)).toMatchObject({
      data: { text: originalParams.prompt, videoMode: "i2v", videoDuration: 8 },
    });
    expect(restored.nodes[0]).toMatchObject({
      data: { storyboard: [expect.objectContaining({ videoNodeId: video.id }), expect.anything()] },
    });
  });
  it.each([-1, 8, 60])(
    "原版参数往返保留自动和镜头时长 %s、零与布尔值，忽略非生成字段",
    (duration) => {
      const params = {
        duration,
        aspect_ratio: "9:16",
        resolution: "720p",
        generate_audio: false,
        seed: 0,
        count: 2,
      };
      const fixture = structuredClone(storyboardFile);
      const video = requireTestValue(
        fixture.canvas.nodes.find((node) => node.data.kind === "video"),
      );
      Object.assign(video.data, { mediaAspect: 9 / 16, model: "remote-artist-v2" });
      Object.assign(requireTestValue(video.data.params), params, {
        endpoint: "https://example.invalid",
        sample_rate: 5,
      });
      const imported = prepareCanvasImport(fixture, []).document;
      expect(imported.nodes.find((node) => node.id === video.id)).toMatchObject({
        data: {
          generation: {
            modelKey: "remote-artist-v2",
            params: { aspectRatio: "9:16", generateAudio: false, seed: 0 },
          },
        },
      });
      const exported = JSON.parse(
        exportLinkStudioCanvas({ ...imported, viewport: canvas.viewport }, "参数", []).json,
      );
      expect(
        exported.canvas.nodes.find((node: { id: string }) => node.id === video.id).data,
      ).toMatchObject({ mediaAspect: 9 / 16, model: "remote-artist-v2" });
      expect(
        exported.canvas.nodes.find((node: { id: string }) => node.id === video.id).data.params,
      ).toEqual({ prompt: "列车进站", ...params });
    },
  );
  it.each([
    [undefined, 8],
    ["12", 12],
    ["2.", undefined],
  ] as const)("导出采用当前时长，不覆盖为旧镜头时长：%s", (durationInput, expected) => {
    const nodes = canvas.nodes.map((node) =>
      node.type === "creative"
        ? {
            ...node,
            data: {
              ...node.data,
              kind: "video" as const,
              videoDuration: 5,
              generation: { params: { duration: 8 }, durationInput },
            },
          }
        : node,
    );
    const exported = JSON.parse(exportLinkStudioCanvas({ ...canvas, nodes }, "时长", []).json);
    expect(exported.canvas.nodes[1].data.params.duration).toBe(expected);
  });
  it("两版生成结果只导出当前选中版本，导回后保留模型、时间和选中状态", () => {
    const chosenId = "11111111-1111-4111-8111-111111111111";
    const laterId = "22222222-2222-4222-8222-222222222222";
    const createdAt = "2026-01-02T03:04:05.000Z";
    const outputs = [chosenId, laterId].map((assetId, index) => ({
      id: `v${index}`,
      kind: "image" as const,
      assetId,
      createdAt,
      model: "画布模型",
    }));
    const nodes = canvas.nodes.map((node) =>
      node.type === "creative"
        ? { ...node, data: { ...node.data, outputs, activeOutputId: "v0" } }
        : node,
    );
    const assets: ProjectAsset[] = [chosenId, laterId].map((assetId, index) => ({
      assetId,
      displayName: `第${index}版.png`,
      mediaType: "image",
      mimeType: "image/png",
      importMode: "copy",
      sizeBytes: 10,
      sha256: String(index).repeat(64),
      storage: { kind: "blob", hash: String(index).repeat(64) },
      metadata: {},
      availability: "ready",
    }));
    const result = JSON.parse(
      exportLinkStudioCanvas({ ...canvas, nodes }, "历史版本", assets).json,
    );
    expect(Object.keys(result.assets)).toEqual([requireTestValue(assets[0]).sha256]);
    expect(result.canvas.nodes[1].data.outputs).toEqual([
      {
        assetHash: requireTestValue(assets[0]).sha256,
        mediaType: "image",
        model: "画布模型",
        createdAt: Date.parse(createdAt),
      },
    ]);
    const restored = prepareCanvasImport(result, assets);
    expect(restored.document.nodes[1]).toMatchObject({
      data: {
        activeOutputId: chosenId,
        outputs: [{ id: chosenId, assetId: chosenId, model: "画布模型", createdAt }],
      },
    });
    const pending = nodes.map((node) =>
      node.type === "creative"
        ? {
            ...node,
            data: {
              ...node.data,
              assetId: undefined,
              activeOutputId: undefined,
              pendingMediaVersion: { batchId: laterId, outputId: "v0" },
            },
          }
        : node,
    );
    const detached = parseCanvasExchange(
      JSON.parse(serializeCanvasExchange({ ...canvas, nodes: pending }, "跨项目")),
    );
    expect(detached.nodes[1]?.data).toMatchObject({
      activeOutputId: "v0",
      assetId: chosenId,
      outputs,
    });
    expect(detached.nodes[1]?.data).not.toHaveProperty("pendingMediaVersion");
    expect(
      JSON.parse(exportLinkStudioCanvas({ ...canvas, nodes: pending }, "历史版本", assets).json)
        .canvas.nodes[1].data,
    ).toEqual(result.canvas.nodes[1].data);
  });
  it("报告原版清单中本地缺失的素材，保留提示词、节点和连线", () => {
    const result = prepareCanvasImport(upstreamFile, []);
    expect(result.report.missingAssetIds.sort()).toEqual(Object.keys(upstreamFile.assets).sort());
    expect(result.document.nodes).toHaveLength(2);
    expect(result.document.nodes[1]).toMatchObject({
      data: { text: "沿着 @[主图](im) 推进 #[固定镜头](motion/static_shot)" },
    });
    expect(result.document.edges).toEqual([{ id: "im-vid", source: "im", target: "vid" }]);
  });
  it("拒绝新版本及清单不完整的原版文件", () => {
    expect(() => prepareCanvasImport({ ...upstreamFile, version: 2 }, [])).toThrow("版本");
    expect(() => prepareCanvasImport({ ...upstreamFile, assets: {} }, [])).toThrow("清单");
  });
  it("保留可用的手动参考素材，报告缺失的引用", () => {
    const available = "11111111-1111-4111-8111-111111111111";
    const missing = "22222222-2222-4222-8222-222222222222";
    const nodes = canvas.nodes.map((node) =>
      node.type === "creative"
        ? { ...node, data: { ...node.data, manualReferenceIds: [available, missing] } }
        : node,
    );
    const exported = parseCanvasExchange(
      JSON.parse(serializeCanvasExchange({ ...canvas, nodes }, "参考素材")),
    );
    const prepared = prepareCanvasExchange(exported, new Set([available]));
    expect(prepared.document.nodes[1]).toMatchObject({ data: { manualReferenceIds: [available] } });
    expect(prepared.report.missingAssetIds).toEqual([missing]);
  });
  it("导出过滤只读/未知记录并保持格式版本", () => {
    const parsed = parseCanvasExchange(JSON.parse(serializeCanvasExchange(canvas, "测试")));
    expect(parsed.format).toBe("link-studio.canvas");
    expect(parsed.nodes).toHaveLength(2);
    expect(parsed.edges).toHaveLength(0);
  });

  it("缺失素材清空引用，合并时重映射节点、父组和连线", () => {
    const parsed = parseCanvasExchange(
      JSON.parse(serializeCanvasExchange({ ...canvas, edges: [] }, "测试")),
    );
    const prepared = prepareCanvasExchange(parsed, new Set());
    expect(prepared.report.missingAssetIds).toEqual(["11111111-1111-4111-8111-111111111111"]);
    expect(prepared.document.nodes[1]).not.toHaveProperty("data.assetId");
    expect(prepared.document).toStrictEqual(JSON.parse(JSON.stringify(prepared.document)));
    const withEdge = { ...prepared.document, edges: [] };
    const merged = mergeCanvasExchange(
      { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } },
      withEdge,
      (() => {
        let index = 0;
        return () => `new-${++index}`;
      })(),
    );
    expect(merged.nodes[1]).toMatchObject({ parentId: "new-1" });
    expect(merged.edges).toEqual([]);
  });

  it("拒绝组端点、重复端点、悬空父组和无序父组", () => {
    const base = parseCanvasExchange(JSON.parse(serializeCanvasExchange(canvas, "测试")));
    expect(() =>
      parseCanvasExchange({
        ...base,
        edges: [{ id: "edge", source: "group", target: "image" }],
      }),
    ).toThrow("无效连线");
    expect(
      parseCanvasExchange({
        ...base,
        nodes: [base.nodes[1], base.nodes[0]],
      }).nodes,
    ).toHaveLength(2);
    expect(() =>
      parseCanvasExchange({
        ...base,
        nodes: base.nodes.map((node) =>
          node.type === "creative" ? { ...node, parentId: "missing" } : node,
        ),
      }),
    ).toThrow("无效父组");
    const second = {
      id: "image-2",
      type: "creative" as const,
      position: { x: 20, y: 20 },
      data: {
        ...(base.nodes[1]?.data ?? { kind: "image", label: "图片", text: "" }),
        assetId: undefined,
      },
    };
    expect(() =>
      parseCanvasExchange({
        ...base,
        nodes: [...base.nodes, second],
        edges: [
          { id: "edge-1", source: "image", target: "image-2" },
          { id: "edge-2", source: "image", target: "image-2" },
        ],
      }),
    ).toThrow("无效连线");
  });

  const readyAsset = (
    assetId: string,
    sha256: string,
    mediaType: ProjectAsset["mediaType"],
    displayName: string,
  ): ProjectAsset => ({
    assetId,
    sha256,
    displayName,
    mediaType,
    mimeType: `${mediaType}/test`,
    importMode: "copy",
    sizeBytes: 12,
    storage: { kind: "blob", hash: sha256 },
    metadata: {},
    availability: "ready",
  });

  it("角色、分镜、导演节点往返保留提示词、模型、生成参数与手工参考", () => {
    const referenceId = "33333333-3333-4333-8333-333333333333";
    const remappedId = "44444444-4444-4444-8444-444444444444";
    const sha256 = "3".repeat(64);
    const reference = readyAsset(referenceId, sha256, "image", "参考图.png");
    const director = defaultDirectorScene();
    const nodes: ProjectCanvasView["nodes"] = [
      {
        id: "character",
        type: "creative",
        position: { x: 0, y: 0 },
        data: {
          kind: "image",
          label: "角色卡",
          text: "雨夜短发女孩",
          imageMode: "i2i",
          generation: {
            modelKey: "seedream-4",
            params: { aspectRatio: "4:5", seed: 0, customParams: { ratio: "4:5" } },
          },
          manualReferenceIds: [referenceId],
          character: { name: "林夏", look: "基础形象", description: "短发", extraAssetIds: [] },
        },
      },
      {
        id: "storyboard",
        type: "creative",
        position: { x: 600, y: 0 },
        data: {
          kind: "script",
          label: "分镜表",
          text: "拆成四个镜头",
          generation: { modelKey: "text-model", params: { aspectRatio: "16:9", seed: 7 } },
          manualReferenceIds: [referenceId],
          storyboard: [],
        },
      },
      {
        id: "director",
        type: "creative",
        position: { x: 1200, y: 0 },
        data: {
          kind: "script",
          label: "导演台",
          text: "镜头推近",
          generation: { modelKey: "text-model", params: { aspectRatio: "16:9" } },
          manualReferenceIds: [referenceId],
          director,
        },
      },
    ];
    const exported = JSON.parse(
      exportLinkStudioCanvas({ ...canvas, nodes }, "节点配置", [reference]).json,
    );
    const [characterWire, storyboardWire, directorWire] = exported.canvas.nodes;
    expect(characterWire.data).toMatchObject({
      kind: "character",
      model: "seedream-4",
      params: {
        prompt: "雨夜短发女孩",
        images: [sha256],
        aspect_ratio: "4:5",
        seed: 0,
        ratio: "4:5",
        op: "i2i",
      },
      paramAssets: { [sha256]: { fileName: "参考图.png", mediaType: "image" } },
    });
    expect(storyboardWire.data).toMatchObject({
      kind: "storyboard",
      model: "text-model",
      params: { prompt: "拆成四个镜头", images: [sha256], aspect_ratio: "16:9", seed: 7 },
      storyboard: { shots: [] },
    });
    expect(directorWire.data).toMatchObject({
      kind: "director",
      model: "text-model",
      params: { prompt: "镜头推近", images: [sha256], aspect_ratio: "16:9" },
      scene: director,
    });
    const remapped = { ...reference, assetId: remappedId };
    const imported = prepareCanvasImport(exported, [remapped]).document;
    expect(imported.nodes[0]).toMatchObject({
      data: {
        kind: "image",
        text: "雨夜短发女孩",
        imageMode: "i2i",
        generation: {
          modelKey: "seedream-4",
          params: { aspectRatio: "4:5", seed: 0, customParams: { ratio: "4:5" } },
        },
        manualReferenceIds: [remappedId],
        character: { name: "林夏", look: "基础形象", description: "短发", extraAssetIds: [] },
      },
    });
    expect(imported.nodes[1]).toMatchObject({
      data: {
        kind: "script",
        text: "拆成四个镜头",
        generation: { modelKey: "text-model", params: { aspectRatio: "16:9", seed: 7 } },
        manualReferenceIds: [remappedId],
        storyboard: [],
      },
    });
    expect(imported.nodes[2]).toMatchObject({
      data: {
        kind: "script",
        text: "镜头推近",
        generation: { modelKey: "text-model", params: { aspectRatio: "16:9" } },
        manualReferenceIds: [remappedId],
        director,
      },
    });
    expect(
      JSON.parse(
        exportLinkStudioCanvas({ ...canvas, nodes: imported.nodes }, "节点配置", [remapped]).json,
      ).canvas.nodes,
    ).toEqual(exported.canvas.nodes);
  });

  it("原版角色、分镜、导演节点文件导入保留提示词、模型、参数和手工参考", () => {
    const sha256 = "5".repeat(64);
    const asset = readyAsset("55555555-5555-4555-8555-555555555555", sha256, "image", "参考.png");
    const director = defaultDirectorScene();
    const file = {
      format: "video-canvas/canvas",
      version: 1,
      assets: {
        [sha256]: {
          kind: "image",
          mimeType: "image/png",
          byteSize: asset.sizeBytes,
          width: 1,
          height: 1,
          durationMs: 0,
          fileName: "参考.png",
        },
      },
      canvas: {
        edges: [],
        nodes: [
          {
            id: "character",
            type: "canvas",
            position: { x: 0, y: 0 },
            data: {
              kind: "character",
              label: "角色",
              model: "seedream-4",
              params: { prompt: "角色提示词", images: [sha256], aspect_ratio: "4:5" },
              character: {
                name: "林夏",
                look: "基础形象",
                description: "",
                extras: [],
                voice: null,
              },
            },
          },
          {
            id: "storyboard",
            type: "canvas",
            position: { x: 400, y: 0 },
            data: {
              kind: "storyboard",
              label: "分镜",
              model: "text-model",
              params: { prompt: "分镜提示词", images: [sha256], seed: 3 },
              storyboard: { shots: [] },
            },
          },
          {
            id: "director",
            type: "canvas",
            position: { x: 800, y: 0 },
            data: {
              kind: "director",
              label: "导演台",
              model: "text-model",
              params: { prompt: "导演提示词", images: [sha256], aspect_ratio: "16:9" },
              scene: director,
            },
          },
        ],
      },
    };
    const { nodes } = prepareCanvasImport(file, [asset]).document;
    expect(nodes[0]).toMatchObject({
      data: {
        text: "角色提示词",
        manualReferenceIds: [asset.assetId],
        generation: { modelKey: "seedream-4", params: { aspectRatio: "4:5" } },
      },
    });
    expect(nodes[1]).toMatchObject({
      data: {
        text: "分镜提示词",
        manualReferenceIds: [asset.assetId],
        generation: { modelKey: "text-model", params: { seed: 3 } },
      },
    });
    expect(nodes[2]).toMatchObject({
      data: {
        text: "导演提示词",
        manualReferenceIds: [asset.assetId],
        generation: { modelKey: "text-model", params: { aspectRatio: "16:9" } },
        director,
      },
    });
  });

  it("独立画布往返保留 drama、shotId 与 dramaTimeline，并按哈希重映射时间线素材", () => {
    const imageId = "11111111-1111-4111-8111-111111111111";
    const videoId = "22222222-2222-4222-8222-222222222222";
    const audioId = "33333333-3333-4333-8333-333333333333";
    const newImageId = "44444444-4444-4444-8444-444444444444";
    const newVideoId = "55555555-5555-4555-8555-555555555555";
    const newAudioId = "66666666-6666-4666-8666-666666666666";
    const imageSha = "1".repeat(64);
    const videoSha = "2".repeat(64);
    const audioSha = "3".repeat(64);
    const image = readyAsset(imageId, imageSha, "image", "角色图.png");
    const video = readyAsset(videoId, videoSha, "video", "片段.mp4");
    const audio = readyAsset(audioId, audioSha, "audio", "配乐.mp3");
    const segmentId = "a".repeat(32);
    const sourceHash = "b".repeat(64);
    const clipBase = {
      startMs: 0,
      inMs: 0,
      outMs: 2000,
      muted: false,
      volume: 100,
      fadeInMs: 0,
      fadeOutMs: 0,
      overlay: null,
      text: null,
    };
    const timeline: DramaTimeline = {
      revision: 3,
      imports: [audioId],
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
              ...clipBase,
              id: "segment-clip",
              type: "video",
              ref: `asset:${videoId}`,
              host: { kind: "segment", segmentId, taskId: "task-1", followChosen: true },
            },
            {
              ...clipBase,
              id: "asset-clip",
              type: "video",
              ref: `asset:${videoId}`,
              startMs: 2000,
              outMs: 1000,
              host: { kind: "asset", assetId: videoId },
            },
          ],
        },
        {
          id: "audio-track",
          kind: "audio",
          name: "音频",
          muted: false,
          hidden: false,
          locked: false,
          clips: [
            {
              ...clipBase,
              id: "audio-clip",
              type: "audio",
              ref: `asset:${audioId}`,
              host: { kind: "asset", assetId: audioId },
            },
          ],
        },
      ],
    };
    const nodes: ProjectCanvasView["nodes"] = [
      {
        id: "media",
        type: "creative",
        position: { x: 0, y: 0 },
        data: {
          kind: "image",
          label: "角色图",
          text: "",
          assetId: imageId,
          shotId: "shot-1",
          drama: {
            type: "character",
            name: "林夏",
            look: "基础形象",
            description: "短发",
            aliases: ["夏"],
            episodes: [1],
          },
        },
      },
      {
        id: "board",
        type: "creative",
        position: { x: 400, y: 0 },
        data: {
          kind: "script",
          label: "分镜表",
          text: "",
          storyboard: [
            {
              id: "shot-1",
              scene: "月台",
              shot: "远景",
              camera: "固定",
              action: "",
              dialogue: "",
              duration: 3.5,
              imageNodeId: "media",
            },
          ],
          drama: {
            episodes: [1],
            board: { segmentId, sourceHash, layout: "2x2", shotCount: 3 },
          },
        },
      },
      {
        id: "timeline",
        type: "creative",
        position: { x: 800, y: 0 },
        data: {
          kind: "script",
          label: "第 1 集 · 时间线",
          text: "第 1 集时间线",
          textStatus: "done",
          dramaTimeline: { episodeNo: 1, timeline },
        },
      },
    ];
    const exported = JSON.parse(
      exportLinkStudioCanvas({ ...canvas, nodes }, "短剧独立画布", [image, video, audio]).json,
    );
    expect(Object.keys(exported.assets).sort()).toEqual([imageSha, videoSha, audioSha].sort());
    const wire = new Map<string, Record<string, unknown>>(
      exported.canvas.nodes.map((node: { id: string; data: Record<string, unknown> }) => [
        node.id,
        node.data,
      ]),
    );
    expect(wire.get("media")).toMatchObject({
      assetHash: imageSha,
      shotId: "shot-1",
      drama: { type: "character", name: "林夏", aliases: ["夏"], episodes: [1] },
    });
    expect(wire.get("board")).toMatchObject({
      drama: { episodes: [1], board: { segmentId, sourceHash, layout: "2x2", shotCount: 3 } },
    });
    const wireTimelineNode = wire.get("timeline");
    if (!wireTimelineNode?.dramaTimeline) throw new Error("缺少时间线节点");
    const wireTimeline = (wireTimelineNode.dramaTimeline as { timeline: DramaTimeline }).timeline;
    expect(wireTimeline.imports).toEqual([audioSha]);
    expect(wireTimeline.tracks[0]?.clips[0]).toMatchObject({
      ref: `asset:${videoSha}`,
      host: { kind: "segment", segmentId, taskId: "task-1", followChosen: true },
    });
    expect(wireTimeline.tracks[0]?.clips[1]).toMatchObject({
      ref: `asset:${videoSha}`,
      host: { kind: "asset", assetId: videoSha },
    });
    expect(wireTimeline.tracks[1]?.clips[0]).toMatchObject({
      ref: `asset:${audioSha}`,
      host: { kind: "asset", assetId: audioSha },
    });
    const remapped = [
      { ...image, assetId: newImageId },
      { ...video, assetId: newVideoId },
      { ...audio, assetId: newAudioId },
    ];
    const imported = prepareCanvasImport(exported, remapped).document;
    const importedById = new Map(imported.nodes.map((node) => [node.id, node]));
    expect(importedById.get("media")).toMatchObject({
      data: {
        assetId: newImageId,
        shotId: "shot-1",
        drama: { type: "character", name: "林夏", aliases: ["夏"], episodes: [1] },
      },
    });
    expect(importedById.get("board")).toMatchObject({
      data: {
        drama: { episodes: [1], board: { segmentId, sourceHash, layout: "2x2", shotCount: 3 } },
        storyboard: [{ id: "shot-1", imageNodeId: "media" }],
      },
    });
    const importedTimeline = importedById.get("timeline");
    if (importedTimeline?.type !== "creative" || !importedTimeline.data.dramaTimeline)
      throw new Error("缺少时间线节点");
    expect(importedTimeline.data.dramaTimeline).toEqual({
      episodeNo: 1,
      timeline: {
        ...timeline,
        imports: [newAudioId],
        tracks: [
          {
            ...timeline.tracks[0],
            clips: [
              { ...timeline.tracks[0]?.clips[0], ref: `asset:${newVideoId}` },
              {
                ...timeline.tracks[0]?.clips[1],
                ref: `asset:${newVideoId}`,
                host: { kind: "asset", assetId: newVideoId },
              },
            ],
          },
          {
            ...timeline.tracks[1],
            clips: [
              {
                ...timeline.tracks[1]?.clips[0],
                ref: `asset:${newAudioId}`,
                host: { kind: "asset", assetId: newAudioId },
              },
            ],
          },
        ],
      },
    });
    expect(
      JSON.parse(
        exportLinkStudioCanvas({ ...canvas, nodes: imported.nodes }, "短剧独立画布", remapped).json,
      ).canvas.nodes,
    ).toEqual(exported.canvas.nodes);
  });

  it("dramaTimeline 的缺失素材在导出时移除并计入跳过数，导入缺失时报告并清空引用", () => {
    const videoId = "22222222-2222-4222-8222-222222222222";
    const audioId = "33333333-3333-4333-8333-333333333333";
    const videoSha = "2".repeat(64);
    const audioSha = "3".repeat(64);
    const video = readyAsset(videoId, videoSha, "video", "片段.mp4");
    const audio = readyAsset(audioId, audioSha, "audio", "配乐.mp3");
    const clipBase = {
      id: "clip",
      type: "audio" as const,
      ref: `asset:${audioId}`,
      startMs: 0,
      inMs: 0,
      outMs: 1000,
      muted: false,
      volume: 100,
      fadeInMs: 0,
      fadeOutMs: 0,
      overlay: null,
      text: null,
    };
    const nodes: ProjectCanvasView["nodes"] = [
      {
        id: "timeline",
        type: "creative",
        position: { x: 0, y: 0 },
        data: {
          kind: "script",
          label: "时间线",
          text: "时间线",
          dramaTimeline: {
            episodeNo: 1,
            timeline: {
              revision: 1,
              imports: [audioId],
              tracks: [
                {
                  id: "audio-track",
                  kind: "audio",
                  name: "音频",
                  muted: false,
                  hidden: false,
                  locked: false,
                  clips: [
                    { ...clipBase, host: { kind: "asset", assetId: audioId } },
                    {
                      ...clipBase,
                      id: "segment-clip",
                      type: "video",
                      ref: `asset:${videoId}`,
                      host: {
                        kind: "segment",
                        segmentId: "a".repeat(32),
                        assetId: videoId,
                        followChosen: false,
                      },
                    },
                  ],
                },
              ],
            },
          },
        },
      },
    ];
    const exported = exportLinkStudioCanvas({ ...canvas, nodes }, "缺失素材", [video]);
    expect(exported.skippedAssets).toBe(1);
    const wire = JSON.parse(exported.json);
    const wireTimeline = wire.canvas.nodes[0].data.dramaTimeline.timeline;
    expect(wireTimeline.imports).toEqual([]);
    expect(wireTimeline.tracks[0].clips[0]).toMatchObject({ ref: null, host: null });
    expect(wireTimeline.tracks[0].clips[1]).toMatchObject({
      ref: `asset:${videoSha}`,
      host: {
        kind: "segment",
        segmentId: "a".repeat(32),
        assetId: videoSha,
        followChosen: false,
      },
    });
    const imported = prepareCanvasImport(wire, [video]);
    expect(imported.report.missingAssetIds).toEqual([]);
    const node = imported.document.nodes[0];
    if (node?.type !== "creative" || !node.data.dramaTimeline) throw new Error("缺少时间线节点");
    expect(node.data.dramaTimeline.timeline.imports).toEqual([]);
    expect(node.data.dramaTimeline.timeline.tracks[0]?.clips[0]).toMatchObject({
      ref: null,
      host: null,
    });
    const absent = prepareCanvasImport(
      JSON.parse(exportLinkStudioCanvas({ ...canvas, nodes }, "缺失素材", [video, audio]).json),
      [],
    );
    expect(absent.report.missingAssetIds.sort()).toEqual([audioSha, videoSha].sort());
    const absentNode = absent.document.nodes[0];
    if (absentNode?.type !== "creative" || !absentNode.data.dramaTimeline)
      throw new Error("缺少时间线节点");
    expect(absentNode.data.dramaTimeline.timeline.imports).toEqual([]);
    expect(absentNode.data.dramaTimeline.timeline.tracks[0]?.clips[0]).toMatchObject({
      ref: null,
      host: null,
    });
    expect(absentNode.data.dramaTimeline.timeline.tracks[0]?.clips[1]).toMatchObject({
      ref: null,
      host: { kind: "segment", segmentId: "a".repeat(32), followChosen: false },
    });
    expect(absentNode.data.dramaTimeline.timeline.tracks[0]?.clips[1]?.host).not.toHaveProperty(
      "assetId",
    );
  });

  it("短剧项目画布的剧本文稿与片段绑定拒绝导出并给出明确错误", () => {
    const scriptNode: ProjectCanvasView["nodes"][number] = {
      id: "script_episode-1",
      type: "creative",
      position: { x: 0, y: 0 },
      data: {
        kind: "script",
        label: "第 1 集",
        text: "正文",
        textStatus: "done",
        drama: {
          episodes: [1],
          scriptDocument: { key: "episode-1", doc: "episode", episode: 1, locked: false },
        },
      },
    };
    expect(() => exportLinkStudioCanvas({ ...canvas, nodes: [scriptNode] }, "短剧", [])).toThrow(
      "短剧画布不支持导出为画布交换文件",
    );
    const segmentNode: ProjectCanvasView["nodes"][number] = {
      id: "drama-segment-video:abc",
      type: "creative",
      position: { x: 0, y: 0 },
      data: {
        kind: "video",
        label: "片段",
        text: "",
        drama: {
          episodes: [1],
          segmentVideo: { segmentId: "a".repeat(32), sourceHash: "b".repeat(64) },
        },
      },
    };
    expect(() => exportLinkStudioCanvas({ ...canvas, nodes: [segmentNode] }, "短剧", [])).toThrow(
      "短剧画布不支持导出为画布交换文件",
    );
  });

  const nativeNodes = (ids: {
    imageId: string;
    extraId: string;
    voiceId: string;
    thumbId: string;
    videoId: string;
    audioId: string;
  }): ProjectCanvasView["nodes"] => {
    const segmentId = "a".repeat(32);
    const clipBase = {
      startMs: 0,
      inMs: 0,
      outMs: 2000,
      muted: false,
      volume: 100,
      fadeInMs: 0,
      fadeOutMs: 0,
      overlay: null,
      text: null,
      host: null,
    };
    const timeline: DramaTimeline = {
      revision: 4,
      removedSegmentIds: ["segment-old"],
      imports: [ids.audioId, ids.videoId],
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
              ...clipBase,
              id: "segment-clip",
              type: "video",
              ref: `asset:${ids.videoId}`,
              host: {
                kind: "segment",
                segmentId,
                taskId: "task-1",
                assetId: ids.videoId,
                followChosen: true,
              },
            },
            {
              ...clipBase,
              id: "asset-clip",
              type: "video",
              ref: `asset:${ids.videoId}`,
              host: { kind: "asset", assetId: ids.videoId },
            },
          ],
        },
        {
          id: "overlay-track",
          kind: "overlay",
          name: "叠加",
          muted: false,
          hidden: false,
          locked: false,
          clips: [
            {
              ...clipBase,
              id: "overlay-clip",
              type: "image",
              ref: `asset:${ids.imageId}`,
              overlay: { x: 50, y: 50, scale: 100, opacity: 100 },
            },
          ],
        },
        {
          id: "audio-track",
          kind: "audio",
          role: "music",
          name: "配乐",
          muted: false,
          hidden: false,
          locked: false,
          clips: [
            {
              ...clipBase,
              id: "audio-clip",
              type: "audio",
              ref: `asset:${ids.audioId}`,
              host: { kind: "asset", assetId: ids.audioId },
            },
          ],
        },
        {
          id: "text-track",
          kind: "text",
          name: "字幕",
          muted: false,
          hidden: false,
          locked: false,
          clips: [
            {
              ...clipBase,
              id: "text-clip",
              type: "text",
              ref: `asset:${ids.imageId}`,
              text: { text: "字幕", style: "subtitle", pos: "bottom", size: 100 },
            },
          ],
        },
      ],
    };
    return [
      {
        id: "image",
        type: "creative",
        position: { x: 0, y: 0 },
        data: { kind: "image", label: "角色图", text: "", assetId: ids.imageId },
      },
      {
        id: "video",
        type: "creative",
        position: { x: 200, y: 0 },
        data: { kind: "video", label: "片段", text: "", assetId: ids.videoId },
      },
      {
        id: "character",
        type: "creative",
        position: { x: 400, y: 0 },
        data: {
          kind: "image",
          label: "角色卡",
          text: "雨夜短发女孩",
          imageMode: "i2i",
          generation: { modelKey: "seedream-4", params: { aspectRatio: "4:5", seed: 0 } },
          manualReferenceIds: [ids.imageId],
          character: {
            name: "林夏",
            look: "基础形象",
            description: "短发",
            voicePrompt: "低声",
            voiceModel: "voice-model",
            extraAssetIds: [ids.extraId],
            voice: { assetId: ids.voiceId, origin: "library", name: "音色.wav" },
          },
        },
      },
      {
        id: "board",
        type: "creative",
        position: { x: 600, y: 0 },
        data: {
          kind: "script",
          label: "分镜表",
          text: "拆成两个镜头",
          generation: { modelKey: "text-model", params: { aspectRatio: "16:9", seed: 7 } },
          manualReferenceIds: [ids.imageId],
          storyboard: [
            {
              id: "shot-1",
              scene: "月台",
              shot: "远景",
              camera: "固定",
              action: "人物回头",
              dialogue: "台词",
              duration: 3.5,
              imageAssetId: ids.imageId,
              imageNodeId: "image",
              videoNodeId: "video",
            },
          ],
        },
      },
      {
        id: "director",
        type: "creative",
        position: { x: 800, y: 0 },
        data: {
          kind: "script",
          label: "导演台",
          text: "镜头推近",
          generation: { modelKey: "text-model", params: { aspectRatio: "16:9" } },
          manualReferenceIds: [ids.imageId],
          director: defaultDirectorScene(),
          directorThumbnailId: ids.thumbId,
        },
      },
      {
        id: "timeline",
        type: "creative",
        position: { x: 1000, y: 0 },
        data: {
          kind: "script",
          label: "第 1 集 · 时间线",
          text: "第 1 集时间线",
          textStatus: "done",
          dramaTimeline: { episodeNo: 1, timeline },
        },
      },
    ];
  };

  const nativeIds = {
    imageId: "11111111-1111-4111-8111-111111111111",
    extraId: "22222222-2222-4222-8222-222222222222",
    voiceId: "33333333-3333-4333-8333-333333333333",
    thumbId: "44444444-4444-4444-8444-444444444444",
    videoId: "55555555-5555-4555-8555-555555555555",
    audioId: "66666666-6666-4666-8666-666666666666",
  };

  it("原生 .canvas 往返保留角色、分镜、导演与 dramaTimeline 的素材引用", () => {
    const view: ProjectCanvasView = {
      ...canvas,
      nodes: nativeNodes(nativeIds),
      edges: [
        { id: "board-image", source: "board", target: "image" },
        { id: "timeline-video", source: "timeline", target: "video" },
      ],
      viewport: { x: 3, y: 4, zoom: 1.5 },
    };
    const wire = JSON.parse(serializeCanvasExchange(view, "原生往返"));
    const parsed = parseCanvasExchange(wire);
    const prepared = prepareCanvasExchange(parsed, new Set(Object.values(nativeIds)));
    expect(prepared.report).toEqual({ missingAssetIds: [], droppedEdgeCount: 0 });
    expect(prepared.document.nodes).toEqual(parsed.nodes);
    expect(prepared.document.edges).toEqual(parsed.edges);
    expect(prepared.document.viewport).toEqual({ x: 3, y: 4, zoom: 1.5 });
    const reserialized = JSON.parse(
      serializeCanvasExchange(
        {
          nodes: prepared.document.nodes,
          edges: prepared.document.edges,
          viewport: prepared.document.viewport,
        },
        "原生往返",
      ),
    );
    expect(reserialized.nodes).toEqual(wire.nodes);
    expect(reserialized.edges).toEqual(wire.edges);
  });

  it("原生 .canvas 导入按 availableAssetIds 报告并清理时间线等缺失素材引用", () => {
    const view: ProjectCanvasView = { ...canvas, nodes: nativeNodes(nativeIds), edges: [] };
    const parsed = parseCanvasExchange(JSON.parse(serializeCanvasExchange(view, "缺失素材")));
    const nodesById = (document: typeof parsed) =>
      new Map(document.nodes.map((node) => [node.id, node]));

    const partial = prepareCanvasExchange(parsed, new Set([nativeIds.imageId, nativeIds.videoId]));
    expect([...partial.report.missingAssetIds].sort()).toEqual(
      [nativeIds.audioId, nativeIds.extraId, nativeIds.thumbId, nativeIds.voiceId].sort(),
    );
    expect(partial.report.droppedEdgeCount).toBe(0);
    const partialNodes = nodesById(partial.document);
    expect(requireTestValue(partialNodes.get("character")).data).toMatchObject({
      manualReferenceIds: [nativeIds.imageId],
      character: {
        name: "林夏",
        look: "基础形象",
        description: "短发",
        voicePrompt: "低声",
        voiceModel: "voice-model",
        extraAssetIds: [],
      },
    });
    expect(requireTestValue(partialNodes.get("character")).data).not.toHaveProperty(
      "character.voice",
    );
    expect(requireTestValue(partialNodes.get("board")).data).toMatchObject({
      storyboard: [
        {
          id: "shot-1",
          imageAssetId: nativeIds.imageId,
          imageNodeId: "image",
          videoNodeId: "video",
        },
      ],
    });
    expect(requireTestValue(partialNodes.get("director")).data).not.toHaveProperty(
      "directorThumbnailId",
    );
    expect(requireTestValue(partialNodes.get("director")).data).toHaveProperty("director");
    const partialTimeline = requireTestValue(partialNodes.get("timeline"));
    if (partialTimeline.type !== "creative" || !partialTimeline.data.dramaTimeline)
      throw new Error("缺少时间线节点");
    expect(partialTimeline.data.dramaTimeline.timeline.imports).toEqual([nativeIds.videoId]);
    const partialTracks = partialTimeline.data.dramaTimeline.timeline.tracks;
    expect(partialTracks[0]?.clips[0]).toMatchObject({
      ref: `asset:${nativeIds.videoId}`,
      host: { kind: "segment", segmentId: "a".repeat(32), assetId: nativeIds.videoId },
    });
    expect(partialTracks[0]?.clips[1]).toMatchObject({
      ref: `asset:${nativeIds.videoId}`,
      host: { kind: "asset", assetId: nativeIds.videoId },
    });
    expect(partialTracks[1]?.clips[0]).toMatchObject({
      ref: `asset:${nativeIds.imageId}`,
      host: null,
    });
    expect(partialTracks[2]?.clips[0]).toMatchObject({ ref: null, host: null });
    expect(partialTracks[3]?.clips[0]).toMatchObject({
      ref: `asset:${nativeIds.imageId}`,
      host: null,
    });

    const absent = prepareCanvasExchange(parsed, new Set());
    expect([...absent.report.missingAssetIds].sort()).toEqual(Object.values(nativeIds).sort());
    const absentNodes = nodesById(absent.document);
    expect(requireTestValue(absentNodes.get("image")).data).not.toHaveProperty("assetId");
    expect(requireTestValue(absentNodes.get("video")).data).not.toHaveProperty("assetId");
    expect(requireTestValue(absentNodes.get("character")).data).toMatchObject({
      manualReferenceIds: [],
      character: { extraAssetIds: [] },
    });
    expect(requireTestValue(absentNodes.get("character")).data).not.toHaveProperty(
      "character.voice",
    );
    expect(requireTestValue(absentNodes.get("board")).data).toMatchObject({
      manualReferenceIds: [],
      storyboard: [{ id: "shot-1", imageNodeId: "image", videoNodeId: "video" }],
    });
    expect(requireTestValue(absentNodes.get("board")).data).not.toHaveProperty(
      "storyboard.0.imageAssetId",
    );
    expect(requireTestValue(absentNodes.get("director")).data).not.toHaveProperty(
      "directorThumbnailId",
    );
    expect(requireTestValue(absentNodes.get("director")).data).toHaveProperty("director");
    const absentTimeline = requireTestValue(absentNodes.get("timeline"));
    if (absentTimeline.type !== "creative" || !absentTimeline.data.dramaTimeline)
      throw new Error("缺少时间线节点");
    expect(absentTimeline.data.dramaTimeline.timeline).toMatchObject({
      revision: 4,
      removedSegmentIds: ["segment-old"],
      imports: [],
    });
    const absentTracks = absentTimeline.data.dramaTimeline.timeline.tracks;
    expect(absentTracks[0]?.clips[0]).toMatchObject({
      id: "segment-clip",
      ref: null,
      host: { kind: "segment", segmentId: "a".repeat(32), taskId: "task-1", followChosen: true },
    });
    expect(absentTracks[0]?.clips[0]?.host).not.toHaveProperty("assetId");
    expect(absentTracks[0]?.clips[1]).toMatchObject({ id: "asset-clip", ref: null, host: null });
    expect(absentTracks[1]?.clips[0]).toMatchObject({
      id: "overlay-clip",
      ref: null,
      host: null,
      overlay: { x: 50, y: 50, scale: 100, opacity: 100 },
    });
    expect(absentTracks[2]?.clips[0]).toMatchObject({ id: "audio-clip", ref: null, host: null });
    expect(absentTracks[3]?.clips[0]).toMatchObject({
      id: "text-clip",
      ref: null,
      text: { text: "字幕", style: "subtitle", pos: "bottom", size: 100 },
    });
  });

  it("原版时间线素材媒体类型不匹配时按缺失报告并清空引用", () => {
    const imageId = "11111111-1111-4111-8111-111111111111";
    const imageSha = "1".repeat(64);
    const swappedSha = "2".repeat(64);
    const unknownSha = "3".repeat(64);
    const image = readyAsset(imageId, imageSha, "image", "图.png");
    const swapped = readyAsset(
      "22222222-2222-4222-8222-222222222222",
      swappedSha,
      "video",
      "视频.mp4",
    );
    const clipBase = {
      startMs: 0,
      inMs: 0,
      outMs: 2000,
      muted: false,
      volume: 100,
      fadeInMs: 0,
      fadeOutMs: 0,
      overlay: null,
      text: null,
      host: null,
    };
    const manifestEntry = (kind: string, byteSize: number, fileName: string) => ({
      kind,
      mimeType: `${kind}/test`,
      byteSize,
      width: 1,
      height: 1,
      durationMs: 0,
      fileName,
    });
    const file = {
      format: "link-studio/canvas",
      version: 1,
      assets: {
        [imageSha]: manifestEntry("image", image.sizeBytes, "图.png"),
        [swappedSha]: manifestEntry("image", swapped.sizeBytes, "错类型"),
      },
      canvas: {
        title: "媒体类型",
        edges: [],
        nodes: [
          {
            id: "timeline",
            type: "canvas",
            position: { x: 0, y: 0 },
            data: {
              kind: "script",
              label: "时间线",
              text: "时间线",
              dramaTimeline: {
                episodeNo: 1,
                timeline: {
                  revision: 1,
                  imports: [imageSha, swappedSha],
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
                          ...clipBase,
                          id: "video-ref-image",
                          type: "video",
                          ref: `asset:${imageSha}`,
                          host: { kind: "asset", assetId: imageSha },
                        },
                        {
                          ...clipBase,
                          id: "audio-ref-image",
                          type: "audio",
                          ref: `asset:${imageSha}`,
                          host: {
                            kind: "segment",
                            segmentId: "a".repeat(32),
                            assetId: imageSha,
                            followChosen: false,
                          },
                        },
                        {
                          ...clipBase,
                          id: "video-ref-swapped",
                          type: "video",
                          ref: `asset:${swappedSha}`,
                        },
                      ],
                    },
                  ],
                },
              },
            },
          },
        ],
      },
    };
    const result = prepareCanvasImport(file, [image, swapped]);
    expect([...result.report.missingAssetIds].sort()).toEqual([imageSha, swappedSha].sort());
    const node = requireTestValue(result.document.nodes[0]);
    if (node.type !== "creative" || !node.data.dramaTimeline) throw new Error("缺少时间线节点");
    expect(node.data.dramaTimeline.timeline.imports).toEqual([imageId]);
    const clips = requireTestValue(node.data.dramaTimeline.timeline.tracks[0]).clips;
    expect(clips[0]).toMatchObject({ id: "video-ref-image", ref: null, host: null });
    expect(clips[1]).toMatchObject({
      id: "audio-ref-image",
      ref: null,
      host: { kind: "segment", segmentId: "a".repeat(32), followChosen: false },
    });
    expect(clips[1]?.host).not.toHaveProperty("assetId");
    expect(clips[2]).toMatchObject({ id: "video-ref-swapped", ref: null, host: null });

    const unknownRef = {
      ...file,
      canvas: {
        ...file.canvas,
        nodes: [
          {
            ...requireTestValue(file.canvas.nodes[0]),
            data: {
              ...requireTestValue(file.canvas.nodes[0]).data,
              dramaTimeline: {
                episodeNo: 1,
                timeline: {
                  revision: 1,
                  imports: [],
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
                          ...clipBase,
                          id: "unknown-ref",
                          type: "video",
                          ref: `asset:${unknownSha}`,
                        },
                      ],
                    },
                  ],
                },
              },
            },
          },
        ],
      },
    };
    expect(() => prepareCanvasImport(unknownRef, [image, swapped])).toThrow(
      "节点引用的素材不在文件清单中",
    );
  });

  it("malformed dramaTimeline 在两条导入路径中丢弃且不影响其余字段", () => {
    const imageId = "11111111-1111-4111-8111-111111111111";
    const imageSha = "1".repeat(64);
    const image = readyAsset(imageId, imageSha, "image", "图.png");
    const malformedTimeline = { episodeNo: 1, timeline: { revision: -1, tracks: [] } };
    const wire = {
      format: "link-studio/canvas",
      version: 1,
      assets: {
        [imageSha]: {
          kind: "image",
          mimeType: "image/png",
          byteSize: image.sizeBytes,
          width: 1,
          height: 1,
          durationMs: 0,
          fileName: "图.png",
        },
      },
      canvas: {
        title: "格式",
        edges: [],
        nodes: [
          {
            id: "timeline",
            type: "canvas",
            position: { x: 0, y: 0 },
            data: {
              kind: "script",
              label: "时间线",
              text: "正文",
              status: "done",
              dramaTimeline: malformedTimeline,
            },
          },
        ],
      },
    };
    const imported = prepareCanvasImport(wire, [image]);
    expect(imported.report.missingAssetIds).toEqual([]);
    const importedNode = requireTestValue(imported.document.nodes[0]);
    expect(importedNode.data).toMatchObject({ kind: "script", text: "正文", textStatus: "done" });
    expect(importedNode.data).not.toHaveProperty("dramaTimeline");

    const nativeDocument = {
      format: "link-studio.canvas",
      version: 1,
      title: "格式",
      exportedAt: "2026-01-01T00:00:00.000Z",
      nodes: [
        {
          id: "timeline",
          type: "creative",
          position: { x: 0, y: 0 },
          data: {
            kind: "script",
            label: "时间线",
            text: "正文",
            dramaTimeline: malformedTimeline,
          },
        },
      ],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    };
    expect(() => parseCanvasExchange(nativeDocument)).toThrow("画布交换文件格式无效或版本不支持");
    const prepared = prepareCanvasExchange(JSON.parse(JSON.stringify(nativeDocument)), new Set());
    expect(prepared.report).toEqual({ missingAssetIds: [], droppedEdgeCount: 0 });
    const preparedNode = requireTestValue(prepared.document.nodes[0]);
    expect(preparedNode.data).toMatchObject({ kind: "script", text: "正文" });
    expect(preparedNode.data).not.toHaveProperty("dramaTimeline");
  });
});
