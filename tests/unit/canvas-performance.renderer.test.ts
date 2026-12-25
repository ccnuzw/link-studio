import type { Node, NodeChange } from "@xyflow/react";
import { describe, expect, it } from "vitest";
import {
  applyCommittedNodeChanges,
  isTransientDragMove,
} from "../../src/renderer/workspace/canvas-drag-state";
import {
  canvasDotGap,
  canvasRulerPosition,
  canvasTileOffset,
} from "../../src/renderer/workspace/canvas-view-preferences";

type TestNode = Node<{ label: string }>;

const node = (x = 10, y = 20): TestNode => ({
  id: "node",
  position: { x, y },
  data: { label: "node" },
});

describe("canvas transient drag state", () => {
  it("keeps high-frequency drag frames out of authoritative nodes", () => {
    const current = [node()];
    const transient = new Map<string, TestNode["position"]>();
    const move: NodeChange<TestNode> = {
      type: "position",
      id: "node",
      position: { x: 80, y: 90 },
      dragging: true,
    };

    expect(isTransientDragMove(move)).toBe(true);
    expect(applyCommittedNodeChanges([move], current, transient)).toBe(current);
    expect(current[0]?.position).toEqual({ x: 10, y: 20 });
    expect(transient.get("node")).toEqual({ x: 80, y: 90 });
  });

  it("commits the last transient position when drag stop omits coordinates", () => {
    const current = [node()];
    const transient = new Map([["node", { x: 80, y: 90 }]]);
    const stop: NodeChange<TestNode> = {
      type: "position",
      id: "node",
      dragging: false,
    };

    const next = applyCommittedNodeChanges([stop], current, transient);
    expect(next[0]?.position).toEqual({ x: 80, y: 90 });
    expect(transient.size).toBe(0);
  });
});

describe("canvas zoom hot-path helpers", () => {
  it("keeps tiled background offsets within one gap", () => {
    expect(canvasTileOffset(37, 20)).toBe(-3);
    expect(canvasTileOffset(-37, 20)).toBe(-17);
    expect(canvasTileOffset(40, 20)).toBe(0);
  });

  it("thins dots as zoom decreases while preserving a usable screen gap", () => {
    expect(canvasDotGap(1)).toBe(20);
    expect(canvasDotGap(0.5)).toBe(10);
    expect(canvasDotGap(0.2)).toBe(16);
  });

  it("clamps ruler positions to the supported zoom range", () => {
    expect(canvasRulerPosition(0.01)).toBe("0%");
    expect(canvasRulerPosition(2)).toBe("100%");
    expect(canvasRulerPosition(9)).toBe("100%");
  });
});
