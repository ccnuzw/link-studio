import { applyNodeChanges, type Node, type NodeChange } from "@xyflow/react";

export function isTransientDragMove<NodeType extends Node>(
  change: NodeChange<NodeType>,
): change is Extract<NodeChange<NodeType>, { type: "position" }> & {
  position: NodeType["position"];
  dragging: true;
} {
  return change.type === "position" && change.dragging === true && change.position !== undefined;
}

export function newlyDragSelectedIds<NodeType extends Node>(
  dragged: readonly NodeType[],
  selectedBeforePointerDown: ReadonlySet<string>,
) {
  return dragged.map((node) => node.id).filter((id) => !selectedBeforePointerDown.has(id));
}

export function pruneDragSelectedIds(dragSelected: Set<string>, changes: readonly NodeChange[]) {
  for (const change of changes) {
    if ((change.type === "select" && !change.selected) || change.type === "remove")
      dragSelected.delete(change.id);
  }
}

export function applyCommittedNodeChanges<NodeType extends Node>(
  changes: NodeChange<NodeType>[],
  current: NodeType[],
  transient: Map<string, NodeType["position"]>,
) {
  const committed = changes.flatMap((change) => {
    if (isTransientDragMove(change)) {
      transient.set(change.id, change.position);
      return [];
    }
    if (change.type === "position" && change.dragging === false) {
      const live = transient.get(change.id);
      transient.delete(change.id);
      if (!change.position && live) return [{ ...change, position: live }];
    }
    if (change.type === "remove") transient.delete(change.id);
    return [change];
  });
  return committed.length ? applyNodeChanges(committed, current) : current;
}
