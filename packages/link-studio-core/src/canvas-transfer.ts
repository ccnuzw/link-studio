import { Value } from "@sinclair/typebox/value";
import {
  CanvasGroup,
  CreativeCanvasNode,
  type CreativeData,
  type ProjectCanvasView,
  restoreMediaVersion,
} from "./canvas.ts";
import { parseCanvasExchange } from "./canvas-exchange.ts";
import { mapCanvas } from "./canvas-mapper.ts";
import { exportCanvasParameters } from "./canvas-parameters.ts";
import type { ProjectAsset } from "./projects-api.ts";

export type CanvasExportInput = [
  canvas: ProjectCanvasView,
  title: string,
  assets: readonly ProjectAsset[],
];
export interface CanvasExportResult {
  json: string;
  skippedAssets: number;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

type RegisterAsset = (id?: string) => ProjectAsset | undefined;

function exportDramaTimeline(
  value: NonNullable<CreativeData["dramaTimeline"]>,
  register: RegisterAsset,
): Record<string, unknown> {
  const digest = (id: string) => register(id)?.sha256;
  const { timeline } = value;
  return {
    episodeNo: value.episodeNo,
    timeline: {
      ...timeline,
      ...(timeline.imports && {
        imports: timeline.imports.flatMap((id) => {
          const hash = digest(id);
          return hash ? [hash] : [];
        }),
      }),
      tracks: timeline.tracks.map((track) => ({
        ...track,
        clips: track.clips.map((clip) => {
          let ref = clip.ref;
          if (typeof ref === "string" && ref.startsWith("asset:")) {
            const hash = digest(ref.slice(6));
            ref = hash ? `asset:${hash}` : null;
          }
          let host = clip.host;
          if (host && typeof host.assetId === "string") {
            const hash = digest(host.assetId);
            if (hash) host = { ...host, assetId: hash };
            else if (host.kind === "asset") host = null;
            else {
              const { assetId: _missing, ...rest } = host;
              host = rest;
            }
          }
          return { ...clip, ref, host };
        }),
      })),
    },
  };
}

function isDramaProjectCanvas(canvas: ProjectCanvasView) {
  return canvas.nodes.some(
    (node) =>
      node.type === "creative" &&
      node.data.drama &&
      ("scriptDocument" in node.data.drama || "segmentVideo" in node.data.drama),
  );
}

function exportCanvasTransfer(
  format: typeof LINK_STUDIO_CANVAS_FORMAT,
  ...[canvas, title, assets]: CanvasExportInput
): CanvasExportResult {
  if (isDramaProjectCanvas(canvas))
    throw new Error("短剧画布不支持导出为画布交换文件；请先在短剧工作区转为独立画布后再导出");
  const byId = new Map(
    assets.filter((asset) => asset.availability === "ready").map((asset) => [asset.assetId, asset]),
  );
  const manifest: Record<string, unknown> = {};
  const skipped = new Set<string>();
  function register(id?: string) {
    if (!id) return;
    const asset = byId.get(id);
    if (!asset) {
      skipped.add(id);
      return;
    }
    const dimension = (key: string) => {
      const value = asset.metadata[key];
      return typeof value === "number" && Number.isFinite(value)
        ? Math.max(0, Math.round(value))
        : 0;
    };
    manifest[asset.sha256] ??= {
      kind: asset.mediaType,
      mimeType: asset.mimeType,
      byteSize: asset.sizeBytes,
      width: dimension("width"),
      height: dimension("height"),
      durationMs: dimension("durationMs"),
      fileName: asset.displayName,
    };
    return asset;
  }
  const ids = new Set<string>();
  const byNode = new Map(canvas.nodes.map((node) => [node.id, node]));
  const legacyTargets = new Map<string, string>();
  for (const edge of canvas.edges) {
    const target = byNode.get(edge.target);
    if (!edge.readOnly && target?.type === "creative" && target.data.shotId)
      legacyTargets.set(`${edge.source}/${target.data.shotId}/${target.data.kind}`, target.id);
  }
  const nodes: Record<string, unknown>[] = [];
  for (const node of canvas.nodes) {
    if (node.type === "unknown") throw new Error("画布含有无法导出为原版格式的节点");
    ids.add(node.id);
    if (node.type === "group") {
      nodes.push(node);
      continue;
    }
    const source = restoreMediaVersion(node.data);
    const role = source.character;
    const kind = role
      ? "character"
      : source.director
        ? "director"
        : source.storyboard
          ? "storyboard"
          : source.kind;
    const capability = role
      ? "image"
      : source.director || source.storyboard
        ? "script"
        : source.kind;
    const data: Record<string, unknown> = { kind, label: source.label };
    const modelKey = source.generation?.modelKey ?? source.generation?.providerId;
    if (modelKey) data.model = modelKey;
    if (source.uploaded) data.uploaded = true;
    if (source.uploadFailed) Object.assign(data, { status: "error", error: "上传失败，请重试" });
    if (source.mediaAspect !== undefined) data.mediaAspect = source.mediaAspect;
    if (source.assetId) data.assetHash = register(source.assetId)?.sha256;
    if (kind === "script") {
      data.text = source.text;
      if (source.textStatus) data.status = source.textStatus;
      if (source.textStatus === "error" && source.textError !== undefined)
        data.error = source.textError;
      if (source.textStatus === "error" && source.textFailureTask) {
        data.taskId = source.textFailureTask.id;
        data.errorTaskRef = source.textFailureTask.reference;
      }
    } else {
      const refs: Record<string, string[]> = {};
      const paramAssets: Record<string, unknown> = {};
      for (const id of source.manualReferenceIds ?? []) {
        const asset = register(id);
        if (!asset) continue;
        const category = `${asset.mediaType}s`;
        refs[category] ??= [];
        refs[category].push(asset.sha256);
        paramAssets[asset.sha256] = { fileName: asset.displayName, mediaType: asset.mediaType };
      }
      data.params = {
        prompt: source.text,
        ...refs,
        ...exportCanvasParameters(source),
        ...((source.videoMode || source.imageMode) && { op: source.videoMode ?? source.imageMode }),
      };
      if (Object.keys(paramAssets).length) data.paramAssets = paramAssets;
    }
    if (role) {
      const { extraAssetIds, voice, ...details } = role;
      const voiceAsset = register(voice?.assetId);
      data.character = {
        ...details,
        extras: extraAssetIds.flatMap((id) => {
          const asset = register(id);
          return asset ? [{ assetHash: asset.sha256 }] : [];
        }),
        voice: voiceAsset
          ? {
              mode: "audio",
              assetHash: voiceAsset.sha256,
              origin: voice?.origin ?? "upload",
              ...(voice?.name && { name: voice.name }),
            }
          : null,
      };
    }
    if (source.director)
      data.scene = { ...source.director, thumbHash: register(source.directorThumbnailId)?.sha256 };
    if (source.storyboard)
      data.storyboard = {
        shots: source.storyboard.map(({ imageAssetId, imageNodeId, videoNodeId, ...shot }) => {
          const image = register(imageAssetId);
          const target = (kind: "image" | "video", explicit?: string) => {
            const id = explicit ?? legacyTargets.get(`${node.id}/${shot.id}/${kind}`);
            const media = id && byNode.get(id);
            return media && media.type === "creative" && media.data.kind === kind ? id : undefined;
          };
          return {
            ...shot,
            imageNodeId: target("image", imageNodeId),
            videoNodeId: target("video", videoNodeId),
            ...(image && { image: { assetHash: image.sha256 } }),
          };
        }),
      };
    if (source.drama) data.drama = source.drama;
    if (source.shotId && (capability === "image" || capability === "video"))
      data.shotId = source.shotId;
    if (source.dramaTimeline)
      data.dramaTimeline = exportDramaTimeline(source.dramaTimeline, register);
    const active =
      source.outputs?.find((item) => item.id === source.activeOutputId) ?? source.outputs?.at(-1);
    const output = register(active?.assetId);
    if (active && output)
      data.outputs = [
        {
          assetHash: output.sha256,
          mediaType: output.mediaType,
          model: active.model,
          createdAt: Date.parse(active.createdAt) || 0,
        },
      ];
    nodes.push({
      id: node.id,
      type: "canvas",
      position: node.position,
      parentId: node.parentId,
      data,
    });
  }
  const edges = canvas.edges
    .filter((edge) => !edge.readOnly && ids.has(edge.source) && ids.has(edge.target))
    .map(({ id, source, target }) => ({ id, source, target }));
  if (
    Object.keys(manifest).length > 200 ||
    Object.keys(manifest).reduce((sum, hash) => sum + Number(record(manifest[hash]).byteSize), 0) >
      2 ** 30
  )
    throw new Error("画布素材超出导出限制");
  const json = JSON.stringify(
    {
      format,
      version: 1,
      exportedAt: new Date().toISOString(),
      appVersion: "link-studio",
      canvas: { title, nodes, edges },
      assets: manifest,
    },
    null,
    2,
  );
  if (new TextEncoder().encode(json).byteLength > 10 * 1024 * 1024)
    throw new Error("文件过大，上限 10 MB");
  return { json, skippedAssets: skipped.size };
}

const LEGACY_CANVAS_FORMAT = "video-canvas/canvas";
const LINK_STUDIO_CANVAS_FORMAT = "link-studio/canvas";

export function exportLinkStudioCanvas(...input: CanvasExportInput): CanvasExportResult {
  return exportCanvasTransfer(LINK_STUDIO_CANVAS_FORMAT, ...input);
}

export function isAssetCanvasTransfer(value: unknown): boolean {
  const format = record(value).format;
  return format === LINK_STUDIO_CANVAS_FORMAT || format === LEGACY_CANVAS_FORMAT;
}

export function prepareCanvasImport(value: unknown, assets: readonly ProjectAsset[]) {
  const envelope = record(value);
  if (!isAssetCanvasTransfer(value)) throw new Error("不是灵可支持的画布交换文件");
  if (envelope.version !== 1) throw new Error("画布文件版本不支持");
  const graph = record(envelope.canvas);
  if (!Array.isArray(graph.nodes) || !Array.isArray(graph.edges))
    throw new Error("画布节点或连线格式无效");
  if (graph.nodes.length > 1000 || graph.edges.length > 4000)
    throw new Error("画布节点或连线超过项目上限");
  const manifest = record(envelope.assets);
  const entries = Object.entries(manifest);
  if (entries.length > 200) throw new Error("素材数量超过 200 个上限");
  let totalBytes = 0;
  for (const [hash, info] of entries) {
    const bytes = record(info).byteSize;
    if (
      !/^[0-9a-f]{64}$/.test(hash) ||
      typeof bytes !== "number" ||
      !Number.isSafeInteger(bytes) ||
      bytes < 0
    )
      throw new Error("素材清单格式无效");
    totalBytes += bytes;
    if (totalBytes > 2 ** 30) throw new Error("素材总大小超过 1 GB 上限");
  }
  const available = new Map(
    assets.filter((asset) => asset.availability === "ready").map((asset) => [asset.sha256, asset]),
  );
  const missing = new Set<string>();
  const lookup = (hash: string, kind: ProjectAsset["mediaType"] | "any") => {
    if (!Object.hasOwn(manifest, hash)) throw new Error("节点引用的素材不在文件清单中");
    const info = record(manifest[hash]);
    const asset = available.get(hash);
    const kindMatches =
      kind === "any"
        ? (info.kind === "image" || info.kind === "video" || info.kind === "audio") &&
          asset?.mediaType === info.kind
        : asset?.mediaType === kind && info.kind === kind;
    if (asset && kindMatches && asset.sizeBytes === info.byteSize) return asset.assetId;
    missing.add(hash);
    return undefined;
  };
  const nodes = graph.nodes.map((raw) => {
    const node = record(raw);
    const data = record(node.data);
    const character = record(data.character);
    const extras = Array.isArray(character.extras)
      ? character.extras.map((raw) => ({ assetId: record(raw).assetHash }))
      : [];
    const voice = record(character.voice);
    const shots = record(data.storyboard).shots;
    return {
      ...node,
      data: {
        ...data,
        assetId: data.assetHash,
        ...(data.kind === "director" && {
          scene: { ...record(data.scene), thumb: { assetId: record(data.scene).thumbHash } },
        }),
        ...(Array.isArray(shots) && {
          storyboard: {
            shots: shots.map((raw) => {
              const shot = record(raw);
              return { ...shot, image: { assetId: record(shot.image).assetHash } };
            }),
          },
        }),
        character: {
          ...character,
          extras,
          voice: {
            assetId: voice.mode === "audio" ? voice.assetHash : undefined,
            origin: voice.origin,
            ...(typeof voice.name === "string" && voice.name.length <= 255 && { name: voice.name }),
          },
        },
      },
    };
  });
  const originalData = new Map(
    graph.nodes.map((raw) => {
      const node = record(raw);
      return [node.id, record(node.data)] as const;
    }),
  );
  const mapped = mapCanvas({ ...graph, nodes }, lookup);
  const editable = mapped.nodes.filter(
    (node) => Value.Check(CreativeCanvasNode, node) || Value.Check(CanvasGroup, node),
  );
  if (editable.length !== nodes.length) throw new Error("文件中含有无法导入的节点");
  const document = parseCanvasExchange({
    format: "link-studio.canvas",
    version: 1,
    title:
      typeof graph.title === "string"
        ? graph.title.trim().slice(0, 200) || "未命名画布"
        : "未命名画布",
    exportedAt: envelope.exportedAt ?? new Date().toISOString(),
    nodes: editable.map((node) => {
      if (node.type !== "creative" || !node.data.assetId || node.data.kind === "script")
        return node;
      const source = originalData.get(node.id);
      const output = Array.isArray(source?.outputs) ? record(source.outputs.at(-1)) : {};
      if (
        typeof output.assetHash !== "string" ||
        lookup(output.assetHash, node.data.kind) !== node.data.assetId
      )
        return node;
      const timestamp =
        typeof output.createdAt === "number" ? new Date(output.createdAt) : undefined;
      const active = {
        id: node.data.assetId,
        assetId: node.data.assetId,
        kind: node.data.kind,
        createdAt: timestamp && Number.isFinite(timestamp.valueOf()) ? timestamp.toISOString() : "",
        ...(typeof output.model === "string" && { model: output.model.slice(0, 200) }),
      };
      return { ...node, data: { ...node.data, activeOutputId: active.id, outputs: [active] } };
    }),
    edges: mapped.edges,
    viewport: mapped.viewport,
  });
  return {
    document,
    report: {
      missingAssetIds: [...missing],
      droppedEdgeCount: graph.edges.length - mapped.edges.length,
    },
  };
}
