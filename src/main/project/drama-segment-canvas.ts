import { createHash } from "node:crypto";
import type {
  CanvasOperation,
  EditableCanvasNode,
} from "../../../packages/link-studio-core/src/canvas.ts";
import type { ProjectState } from "../../../packages/link-studio-core/src/project.ts";
import { applyCanvas, projectCanvas } from "./canvas.ts";
import { dramaDocument } from "./drama.ts";

const nodeId = (segmentId: string) => `drama-segment-video:${segmentId}`;

export function syncDramaSegmentVideoCanvas(state: ProjectState) {
  const doc = dramaDocument(state);
  if (!doc?.segments) return;
  const graph = projectCanvas(state.canvas);
  const wanted = new Set(doc.segments.map((segment) => nodeId(segment.id)));
  const operations: CanvasOperation[] = [];
  const removed = new Set<string>();
  for (const node of graph.nodes) {
    if (
      node.type === "creative" &&
      node.id.startsWith("drama-segment-video:") &&
      !wanted.has(node.id)
    ) {
      removed.add(node.id);
      operations.push({ type: "removeNode", id: node.id });
    }
  }
  for (const edge of graph.edges) {
    if (removed.has(edge.source) || removed.has(edge.target))
      operations.push({ type: "removeEdge", id: edge.id });
  }
  for (const segment of doc.segments) {
    const id = nodeId(segment.id);
    const current = graph.nodes.find((node) => node.type === "creative" && node.id === id);
    const outputs = (segment.take_ids ?? []).flatMap((taskId) => {
      const task = state.jobs[taskId];
      if (!task || typeof task !== "object" || Array.isArray(task) || !Array.isArray(task.outputs))
        return [];
      const output = task.outputs.find(
        (entry) =>
          entry &&
          typeof entry === "object" &&
          !Array.isArray(entry) &&
          entry.kind === "video" &&
          typeof entry.assetId === "string" &&
          state.assets[entry.assetId]?.availability === "ready" &&
          state.assets[entry.assetId]?.mediaType === "video",
      );
      return output && typeof output === "object" && !Array.isArray(output)
        ? [
            {
              id: taskId,
              kind: "video" as const,
              assetId: output.assetId as string,
              createdAt: String(task.createdAt ?? ""),
            },
          ]
        : [];
    });
    const chosen = outputs.find((output) => output.id === segment.chosen_task_id);
    const data = {
      ...(current?.type === "creative" ? current.data : {}),
      kind: "video" as const,
      label: `第 ${segment.episode_no} 集 · 片段 ${String(segment.seq + 1).padStart(2, "0")}`,
      text: segment.prompt,
      ...(outputs.length > 0 && { outputs: outputs.slice(-50) }),
      ...(chosen && { assetId: chosen.assetId, activeOutputId: chosen.id }),
      ...(current?.type === "creative" && !chosen && current.data.assetId
        ? { assetId: current.data.assetId, activeOutputId: current.data.activeOutputId }
        : {}),
      drama: {
        episodes: [segment.episode_no],
        segmentVideo: {
          segmentId: segment.id,
          sourceHash: createHash("sha256").update(segment.prompt).digest("hex"),
          ...(segment.chosen_task_id && { chosenTaskId: segment.chosen_task_id }),
        },
      },
    };
    const node: Extract<EditableCanvasNode, { type: "creative" }> =
      current?.type === "creative"
        ? { ...current, data }
        : {
            id,
            type: "creative",
            position: {
              x: 1250 + (segment.seq % 3) * 480,
              y: (segment.episode_no - 1) * 460 + Math.floor(segment.seq / 3) * 320,
            },
            data,
          };
    operations.push({ type: "putNode", node });
  }
  if (operations.length) state.canvas = applyCanvas(state, operations);
}
