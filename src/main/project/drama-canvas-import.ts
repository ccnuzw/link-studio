import type {
  CanvasEdge,
  CanvasOperation,
  CreativeData,
  EditableCanvasNode,
} from "../../../packages/link-studio-core/src/canvas.ts";
import { dramaAssetMeta, dramaBoardMeta } from "../../../packages/link-studio-core/src/canvas.ts";
import type { DramaDocument } from "../../../packages/link-studio-core/src/drama.ts";
import type { DramaTimeline } from "../../../packages/link-studio-core/src/drama-timeline.ts";
import type { ProjectState } from "../../../packages/link-studio-core/src/project.ts";
import { projectCanvas } from "./canvas.ts";
import { dramaDocument } from "./drama.ts";

export type DramaCanvasImportContent = "script" | "assets" | "media" | "timeline";
export type DramaCanvasImportScope = {
  episodes: number[];
  content: DramaCanvasImportContent[];
};
export type DramaCanvasImportReport = {
  nodes: number;
  assets: number;
  gaps: string[];
  pending: string[];
};
export type DramaCanvasImportPlan = {
  operations: CanvasOperation[];
  assetIds: string[];
  report: DramaCanvasImportReport;
};

type CreativeNode = Extract<EditableCanvasNode, { type: "creative" }>;
type TimelineProjection = { episodeNo: number; timeline: DramaTimeline };

type Planner = {
  state: ProjectState;
  doc: DramaDocument;
  episodes: DramaDocument["episodes"];
  episodeSet: Set<number>;
  allEpisodes: boolean;
  content: Set<DramaCanvasImportContent>;
  nodes: Map<string, CreativeNode>;
  edges: Map<string, CanvasEdge>;
  assetIds: Set<string>;
  assetNodes: Map<string, string>;
  segmentNodes: Map<string, string>;
  gaps: string[];
  pending: string[];
};

const clone = <T>(value: T): T => structuredClone(value);

function includeEpisode(planner: Planner, episodes: number[] | null | undefined) {
  if (planner.allEpisodes || episodes == null || episodes.length === 0) return true;
  return episodes.some((episode) => planner.episodeSet.has(episode));
}

function assetReady(state: ProjectState, assetId: string, mediaType?: string) {
  const asset = state.assets[assetId];
  return asset?.availability === "ready" && (!mediaType || asset.mediaType === mediaType);
}

function noteMissing(planner: Planner, label: string, assetId: string) {
  planner.gaps.push(`${label} 引用的素材 ${assetId} 不可用，已从独立画布排除`);
}

function rememberAsset(planner: Planner, assetId: string, label: string, mediaType?: string) {
  if (!assetReady(planner.state, assetId, mediaType)) {
    noteMissing(planner, label, assetId);
    return false;
  }
  planner.assetIds.add(assetId);
  return true;
}

function cleanCreativeNode(planner: Planner, source: CreativeNode): CreativeNode {
  const node = clone(source);
  delete node.parentId;
  const data = node.data;
  const outputs = data.outputs?.filter((output) => {
    if (!output.assetId) return true;
    return rememberAsset(planner, output.assetId, `${data.label} 的历史产物`, output.kind);
  });
  if (outputs) data.outputs = outputs;
  if (data.assetId && !rememberAsset(planner, data.assetId, data.label, data.kind)) {
    delete data.assetId;
    delete data.activeOutputId;
  }
  if (data.activeOutputId && !data.outputs?.some((output) => output.id === data.activeOutputId)) {
    delete data.activeOutputId;
    delete data.assetId;
  }
  if (data.manualReferenceIds) {
    data.manualReferenceIds = data.manualReferenceIds.filter((assetId) =>
      rememberAsset(planner, assetId, `${data.label} 的手工参考`),
    );
  }
  if (data.character) {
    data.character.extraAssetIds = data.character.extraAssetIds.filter((assetId) =>
      rememberAsset(planner, assetId, `${data.label} 的角色附加素材`, "image"),
    );
    if (
      data.character.voice &&
      !rememberAsset(planner, data.character.voice.assetId, `${data.label} 的角色音色`, "audio")
    ) {
      delete data.character.voice;
    }
  }
  if (
    data.directorThumbnailId &&
    !rememberAsset(planner, data.directorThumbnailId, `${data.label} 的导演台缩略图`, "image")
  ) {
    delete data.directorThumbnailId;
  }
  if (data.storyboard) {
    data.storyboard = data.storyboard.map((shot) => {
      if (
        shot.imageAssetId &&
        !rememberAsset(planner, shot.imageAssetId, `${data.label} 的分镜图片`, "image")
      ) {
        const { imageAssetId: _missing, ...rest } = shot;
        return rest;
      }
      return shot;
    });
  }
  return node;
}

function addNode(planner: Planner, node: CreativeNode) {
  planner.nodes.set(node.id, node);
  if (node.data.assetId) planner.assetNodes.set(node.data.assetId, node.id);
  for (const output of node.data.outputs ?? []) {
    if (output.assetId) planner.assetNodes.set(output.assetId, node.id);
  }
}

function mediaNode(
  planner: Planner,
  id: string,
  label: string,
  assetId: string,
  mediaType: "image" | "video" | "audio",
  position: { x: number; y: number },
): string | undefined {
  const existing = planner.assetNodes.get(assetId);
  if (existing) return existing;
  if (!rememberAsset(planner, assetId, label, mediaType)) return;
  const asset = planner.state.assets[assetId];
  const node: CreativeNode = {
    id,
    type: "creative",
    position,
    data: {
      kind: mediaType,
      text: "",
      label,
      assetId,
      outputs: [
        {
          id: `import:${assetId}`,
          kind: mediaType,
          assetId,
          createdAt: asset?.createdAt ?? "",
        },
      ],
      activeOutputId: `import:${assetId}`,
    },
  };
  addNode(planner, node);
  return id;
}

function addEdge(planner: Planner, source: string, target: string, suffix: string) {
  if (source === target || !planner.nodes.has(source) || !planner.nodes.has(target)) return;
  const id = `drama-import-edge:${suffix}`.slice(0, 250);
  planner.edges.set(id, { id, source, target });
}

function selectedEpisodes(doc: DramaDocument, scope: DramaCanvasImportScope) {
  const unique = [...new Set(scope.episodes)].sort((a, b) => a - b);
  if (unique.length === 0) return { episodes: doc.episodes, all: true };
  const wanted = new Set(unique);
  return { episodes: doc.episodes.filter((episode) => wanted.has(episode.episode_no)), all: false };
}

function addScripts(planner: Planner) {
  if (!planner.content.has("script")) return;
  for (const [index, episode] of planner.episodes.entries()) {
    addNode(planner, {
      id: `drama-import-script:${episode.episode_no}`,
      type: "creative",
      position: { x: 0, y: index * 430 },
      data: {
        kind: "script",
        text: episode.script_md,
        textStatus: episode.script_status === "failed" ? "error" : "done",
        label: `第 ${episode.episode_no} 集 · ${episode.title}`,
      },
    });
  }
}

function addExistingCanvasNodes(planner: Planner) {
  const source = projectCanvas(planner.state.canvas);
  for (const node of source.nodes) {
    if (node.type === "unknown") {
      planner.gaps.push(`兼容节点「${node.data.label}」不是当前版本可编辑节点，未导入`);
      continue;
    }
    if (node.type !== "creative") continue;
    const asset = dramaAssetMeta(node.data);
    const board = dramaBoardMeta(node.data);
    const includeAsset =
      !!asset && planner.content.has("assets") && includeEpisode(planner, asset.episodes);
    const includeBoard =
      !!board &&
      planner.content.has("media") &&
      includeEpisode(planner, node.data.drama?.episodes ?? null);
    if (!includeAsset && !includeBoard) continue;
    addNode(planner, cleanCreativeNode(planner, node));
  }
  for (const edge of source.edges) {
    if (edge.readOnly) continue;
    if (!planner.nodes.has(edge.source) || !planner.nodes.has(edge.target)) {
      planner.gaps.push(`原连线 ${edge.id} 的一端不在导入范围，已移除悬空连线`);
      continue;
    }
    planner.edges.set(edge.id, { id: edge.id, source: edge.source, target: edge.target });
  }
}

function chosenVideoAsset(
  planner: Planner,
  segment: NonNullable<DramaDocument["segments"]>[number],
) {
  const taskId = segment.chosen_task_id;
  if (!taskId) return;
  const job = planner.state.jobs[taskId];
  if (!job || typeof job !== "object" || Array.isArray(job)) {
    planner.gaps.push(`第 ${segment.episode_no} 集 · 片段 ${segment.seq + 1} 的已选视频任务不存在`);
    return;
  }
  const status = typeof job.status === "string" ? job.status : "";
  if (["queued", "submitting", "running", "downloading"].includes(status)) {
    planner.pending.push(
      `第 ${segment.episode_no} 集 · 片段 ${segment.seq + 1} 的已选视频仍在生成`,
    );
    return;
  }
  if (status !== "succeeded") {
    planner.gaps.push(
      `第 ${segment.episode_no} 集 · 片段 ${segment.seq + 1} 的已选视频没有可用产物`,
    );
    return;
  }
  const outputs = Array.isArray(job.outputs) ? job.outputs : [];
  const video = outputs.find(
    (output) =>
      output &&
      typeof output === "object" &&
      !Array.isArray(output) &&
      output.kind === "video" &&
      typeof output.assetId === "string",
  ) as { assetId: string } | undefined;
  if (!video) {
    planner.gaps.push(`第 ${segment.episode_no} 集 · 片段 ${segment.seq + 1} 的已选视频缺少产物`);
    return;
  }
  return video.assetId;
}

function addSelectedMedia(planner: Planner) {
  if (!planner.content.has("media") && !planner.content.has("timeline")) return;
  const segments = (planner.doc.segments ?? [])
    .filter((segment) => planner.episodeSet.has(segment.episode_no))
    .sort((a, b) => a.episode_no - b.episode_no || a.seq - b.seq);
  for (const segment of segments) {
    const assetId = chosenVideoAsset(planner, segment);
    if (!assetId) continue;
    const nodeId = mediaNode(
      planner,
      `drama-import-video:${segment.id}`,
      `第 ${segment.episode_no} 集 · 片段 ${String(segment.seq + 1).padStart(2, "0")} · 已选视频`,
      assetId,
      "video",
      { x: 760 + segment.seq * 460, y: (segment.episode_no - 1) * 430 },
    );
    if (nodeId) planner.segmentNodes.set(segment.id, nodeId);
  }
  if (!planner.content.has("media")) return;
  for (const [index, episode] of planner.episodes.entries()) {
    const candidates = (planner.doc.jobs ?? [])
      .filter(
        (job) =>
          job.step === "compose" &&
          job.status === "succeeded" &&
          job.episodes.includes(episode.episode_no) &&
          !!job.final_asset_id,
      )
      .map((job) => ({ assetId: job.final_asset_id as string, createdAt: job.created_at }));
    if (
      episode.final_asset_id &&
      !candidates.some(({ assetId }) => assetId === episode.final_asset_id)
    ) {
      candidates.push({ assetId: episode.final_asset_id, createdAt: "" });
    }
    const outputs = candidates.flatMap(({ assetId, createdAt }) =>
      rememberAsset(planner, assetId, `第 ${episode.episode_no} 集 · 最终成片`, "video")
        ? [
            {
              id: `final:${assetId}`,
              kind: "video" as const,
              assetId,
              createdAt,
            },
          ]
        : [],
    );
    if (!outputs.length) continue;
    const active = episode.final_asset_id
      ? outputs.find((output) => output.assetId === episode.final_asset_id)
      : undefined;
    const node: CreativeNode = {
      id: `drama-import-final:${episode.episode_no}`,
      type: "creative",
      position: { x: 1240, y: index * 430 },
      data: {
        kind: "video",
        text: "",
        label: `第 ${episode.episode_no} 集 · 最终成片`,
        outputs: outputs.slice(-50),
        ...(active && { assetId: active.assetId, activeOutputId: active.id }),
      },
    };
    addNode(planner, node);
  }
}

function timelineSummary(episodeNo: number, timeline: DramaTimeline) {
  const clips = timeline.tracks.reduce((count, track) => count + track.clips.length, 0);
  return [
    `第 ${episodeNo} 集时间线`,
    `版本：${timeline.revision}`,
    `轨道：${timeline.tracks.length}`,
    `片段：${clips}`,
    `导入素材：${timeline.imports?.length ?? 0}`,
    "可在独立画布中编辑此文本说明；完整时间线配方保存在节点的原生 dramaTimeline 字段。",
  ].join("\n");
}

function cleanTimeline(planner: Planner, episodeNo: number, source: DramaTimeline) {
  const timeline = clone(source);
  const label = `第 ${episodeNo} 集时间线`;
  timeline.imports = (timeline.imports ?? []).filter((assetId) =>
    rememberAsset(planner, assetId, label),
  );
  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      if (typeof clip.ref === "string" && clip.ref.startsWith("asset:")) {
        const assetId = clip.ref.slice(6);
        if (!rememberAsset(planner, assetId, label, clip.type === "text" ? undefined : clip.type))
          clip.ref = null;
      }
      if (clip.host?.kind === "asset" && clip.host.assetId) {
        if (
          !rememberAsset(
            planner,
            clip.host.assetId,
            label,
            clip.type === "text" ? undefined : clip.type,
          )
        )
          clip.host = null;
      }
    }
  }
  return timeline;
}

function addTimelines(planner: Planner) {
  if (!planner.content.has("timeline")) return;
  for (const [index, episode] of planner.episodes.entries()) {
    const sourceTimeline = episode.timeline;
    if (!sourceTimeline) continue;
    const timeline = cleanTimeline(planner, episode.episode_no, sourceTimeline);
    const id = `drama-import-timeline:${episode.episode_no}`;
    const data = {
      kind: "script",
      text: timelineSummary(episode.episode_no, timeline),
      textStatus: "done",
      label: `第 ${episode.episode_no} 集 · 时间线`,
      dramaTimeline: { episodeNo: episode.episode_no, timeline: clone(timeline) },
    } as CreativeData & { dramaTimeline: TimelineProjection };
    addNode(planner, {
      id,
      type: "creative",
      position: { x: 1760, y: index * 430 },
      data,
    });
    let refIndex = 0;
    const timelineAssets = new Set(timeline.imports ?? []);
    for (const track of timeline.tracks)
      for (const clip of track.clips) {
        if (typeof clip.ref === "string" && clip.ref.startsWith("asset:"))
          timelineAssets.add(clip.ref.slice(6));
        if (clip.host?.kind === "asset" && clip.host.assetId) timelineAssets.add(clip.host.assetId);
      }
    for (const assetId of timelineAssets) {
      const asset = planner.state.assets[assetId];
      const mediaType = asset?.mediaType;
      if (mediaType !== "image" && mediaType !== "video" && mediaType !== "audio") continue;
      const media = mediaNode(
        planner,
        `drama-import-timeline-media:${episode.episode_no}:${refIndex++}`,
        `第 ${episode.episode_no} 集 · 时间线素材`,
        assetId,
        mediaType,
        { x: 2260 + (refIndex % 3) * 420, y: index * 430 + Math.floor(refIndex / 3) * 280 },
      );
      if (media) addEdge(planner, media, id, `timeline:${episode.episode_no}:${refIndex}`);
    }
    for (const track of timeline.tracks) {
      for (const clip of track.clips) {
        const segmentId = clip.host?.kind === "segment" ? clip.host.segmentId : undefined;
        const media = segmentId ? planner.segmentNodes.get(segmentId) : undefined;
        if (media) addEdge(planner, media, id, `segment:${episode.episode_no}:${clip.id}`);
      }
    }
  }
}

function collectNodeAssets(planner: Planner) {
  for (const node of planner.nodes.values()) {
    const data = node.data;
    if (data.assetId) planner.assetIds.add(data.assetId);
    for (const output of data.outputs ?? [])
      if (output.assetId) planner.assetIds.add(output.assetId);
    for (const assetId of data.manualReferenceIds ?? []) planner.assetIds.add(assetId);
    for (const assetId of data.character?.extraAssetIds ?? []) planner.assetIds.add(assetId);
    if (data.character?.voice?.assetId) planner.assetIds.add(data.character.voice.assetId);
    if (data.directorThumbnailId) planner.assetIds.add(data.directorThumbnailId);
    for (const shot of data.storyboard ?? [])
      if (shot.imageAssetId) planner.assetIds.add(shot.imageAssetId);
  }
}

function groupedOperations(nodes: CreativeNode[]): CanvasOperation[] {
  const buckets = new Map<string, { label: string; nodes: CreativeNode[] }>();
  for (const node of nodes) {
    const key = node.id.startsWith("drama-import-script:")
      ? "script"
      : node.id.startsWith("drama-import-timeline")
        ? "timeline"
        : node.id.startsWith("drama-import-video:") || node.id.startsWith("drama-import-final:")
          ? "media"
          : node.data.drama && "type" in node.data.drama
            ? "assets"
            : "other";
    const label = {
      script: "剧本文稿",
      assets: "短剧资产",
      media: "片场媒体",
      timeline: "剪辑时间线",
      other: "其他内容",
    }[key];
    const bucket = buckets.get(key) ?? { label, nodes: [] };
    bucket.nodes.push(node);
    buckets.set(key, bucket);
  }
  const operations: CanvasOperation[] = [];
  for (const [key, bucket] of buckets) {
    if (bucket.nodes.length < 2) {
      operations.push(...bucket.nodes.map((node) => ({ type: "putNode" as const, node })));
      continue;
    }
    const minX = Math.min(...bucket.nodes.map((node) => node.position.x));
    const minY = Math.min(...bucket.nodes.map((node) => node.position.y));
    const maxX = Math.max(...bucket.nodes.map((node) => node.position.x + 360));
    const maxY = Math.max(...bucket.nodes.map((node) => node.position.y + 260));
    const group: Extract<EditableCanvasNode, { type: "group" }> = {
      id: `drama-import-group:${key}`,
      type: "group",
      position: { x: minX - 80, y: minY - 70 },
      width: Math.max(420, maxX - minX + 160),
      height: Math.max(330, maxY - minY + 140),
      data: { label: bucket.label },
    };
    operations.push({ type: "putNode", node: group });
    operations.push(
      ...bucket.nodes.map((node) => ({
        type: "putNode" as const,
        node: {
          ...node,
          parentId: group.id,
          position: { x: node.position.x - minX + 80, y: node.position.y - minY + 70 },
        },
      })),
    );
  }
  return operations;
}

export function planDramaCanvasImport(
  state: ProjectState,
  scope: DramaCanvasImportScope,
): DramaCanvasImportPlan {
  const doc = dramaDocument(state);
  if (!doc) {
    return {
      operations: [],
      assetIds: [],
      report: { nodes: 0, assets: 0, gaps: ["项目不是短剧"], pending: [] },
    };
  }
  const selection = selectedEpisodes(doc, scope);
  const requested = new Set(scope.episodes);
  const found = new Set(selection.episodes.map((episode) => episode.episode_no));
  const content = new Set(scope.content);
  const planner: Planner = {
    state,
    doc,
    episodes: selection.episodes,
    episodeSet: new Set(selection.episodes.map((episode) => episode.episode_no)),
    allEpisodes: selection.all,
    content,
    nodes: new Map(),
    edges: new Map(),
    assetIds: new Set(),
    assetNodes: new Map(),
    segmentNodes: new Map(),
    gaps: [...requested]
      .filter((episode) => !found.has(episode))
      .map((episode) => `第 ${episode} 集不存在，未导入`),
    pending: [],
  };
  if (content.size === 0) planner.gaps.push("未选择要导入的内容");
  addScripts(planner);
  addExistingCanvasNodes(planner);
  addSelectedMedia(planner);
  addTimelines(planner);
  collectNodeAssets(planner);
  const operations: CanvasOperation[] = [
    ...groupedOperations([...planner.nodes.values()]),
    ...Array.from(planner.edges.values(), (edge) => ({ type: "putEdge" as const, edge })),
  ];
  const assetIds = [...planner.assetIds].sort();
  return {
    operations,
    assetIds,
    report: {
      nodes: planner.nodes.size,
      assets: assetIds.length,
      gaps: [...new Set(planner.gaps)],
      pending: [...new Set(planner.pending)],
    },
  };
}
