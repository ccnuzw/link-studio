import type {
  CanvasOperation,
  EditableCanvasNode,
} from "../../../packages/link-studio-core/src/canvas.ts";
import type { DramaDocument } from "../../../packages/link-studio-core/src/drama.ts";
import { ensureStructuredDramaScript } from "../../../packages/link-studio-core/src/drama-script.ts";
import type { ProjectState } from "../../../packages/link-studio-core/src/project.ts";
import { applyCanvas, projectCanvas } from "./canvas.ts";

/** Keep the structured episode text visible on its bound canvas node. */
export function syncDramaScriptCanvas(
  state: ProjectState,
  document: DramaDocument,
  additionalOperations: CanvasOperation[] = [],
) {
  ensureStructuredDramaScript(document);
  const graph = projectCanvas(state.canvas);
  const existing = new Map(
    graph.nodes.flatMap((node) =>
      node.type === "creative" &&
      node.data.kind === "script" &&
      node.data.drama &&
      "scriptDocument" in node.data.drama
        ? [[node.id, node] as const]
        : [],
    ),
  );
  const operations: CanvasOperation[] = additionalOperations.filter(
    (operation) =>
      operation.type !== "putNode" ||
      operation.node.type !== "creative" ||
      !operation.node.id.startsWith("script_episode-"),
  );
  const episodeKeys = new Set(document.episodes.map((episode) => `episode-${episode.episode_no}`));
  const removed = new Set<string>();
  for (const [id, node] of existing) {
    const binding = node.data.drama;
    if (binding && "scriptDocument" in binding && !episodeKeys.has(binding.scriptDocument.key)) {
      removed.add(id);
      operations.push({ type: "removeNode", id });
    }
  }
  const touchedEdges = new Set(
    additionalOperations.flatMap((operation) => {
      if (operation.type === "putEdge") return [operation.edge.id];
      if (operation.type === "removeEdge") return [operation.id];
      return [];
    }),
  );
  for (const edge of graph.edges) {
    if (!touchedEdges.has(edge.id) && (removed.has(edge.source) || removed.has(edge.target)))
      operations.push({ type: "removeEdge", id: edge.id });
  }
  for (const episode of document.episodes) {
    const key = `episode-${episode.episode_no}`;
    const id = `script_${key}`;
    const current = removed.has(id) ? undefined : existing.get(id);
    const structured = document.structured_script?.episodes[String(episode.episode_no)];
    const lines = episode.script_md.split(/\r?\n/u);
    const sectionStarts = (structured?.scenes ?? []).flatMap((scene, index) => {
      const heading = `${episode.episode_no}-${index + 1}`;
      const start = lines.findIndex((line) => {
        const trimmed = line.trim();
        return trimmed === heading || trimmed.startsWith(`${heading} `);
      });
      if (start < 0) return [];
      const location = document.structured_script?.entities.find(
        (entity) => entity.type === "location" && entity.id === scene.location_id,
      )?.name;
      return [{ key: scene.id, label: `${heading}${location ? ` · ${location}` : ""}`, start }];
    });
    const sections = sectionStarts.map((section, index) => ({
      ...section,
      end: sectionStarts[index + 1]?.start ?? lines.length,
    }));
    const binding = {
      key,
      doc: "episode" as const,
      episode: episode.episode_no,
      locked: episode.locked ?? false,
      ...(sections.length > 0 && { sections }),
    };
    const node: Extract<EditableCanvasNode, { type: "creative" }> = current
      ? {
          ...current,
          data: {
            ...current.data,
            kind: "script",
            text: episode.script_md.slice(0, 40000),
            textStatus: episode.script_status === "failed" ? "error" : "done",
            label: `第 ${episode.episode_no} 集 · ${episode.title}`,
            drama: {
              episodes: [episode.episode_no],
              scriptDocument: binding,
            },
          },
        }
      : {
          id,
          type: "creative",
          position: { x: -820, y: (episode.episode_no - 1) * 440 },
          data: {
            kind: "script",
            text: episode.script_md.slice(0, 40000),
            textStatus: episode.script_status === "failed" ? "error" : "done",
            label: `第 ${episode.episode_no} 集 · ${episode.title}`,
            drama: {
              episodes: [episode.episode_no],
              scriptDocument: binding,
            },
          },
        };
    operations.push({ type: "putNode", node });
  }
  if (operations.length) state.canvas = applyCanvas(state, operations);
}
