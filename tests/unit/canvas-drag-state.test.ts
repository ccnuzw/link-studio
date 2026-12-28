import type { Node } from "@xyflow/react";
import { expect, it } from "vitest";
import {
  newlyDragSelectedIds,
  pruneDragSelectedIds,
} from "../../src/renderer/workspace/canvas-drag-state";

const node = (id: string, selected = false): Node => ({
  id,
  type: "default",
  position: { x: 0, y: 0 },
  selected,
  data: {},
});

it("仅标记指针按下时未选中、随后随拖动选中的节点", () => {
  expect(newlyDragSelectedIds([node("already"), node("added")], new Set(["already"]))).toEqual([
    "added",
  ]);
});

it("节点取消选择或移除后清理拖动选择标记", () => {
  const ids = new Set(["deselected", "removed", "kept"]);
  pruneDragSelectedIds(ids, [
    { id: "deselected", type: "select", selected: false },
    { id: "removed", type: "remove" },
  ]);
  expect([...ids]).toEqual(["kept"]);
});
