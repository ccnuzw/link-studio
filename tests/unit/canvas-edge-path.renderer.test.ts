// @vitest-environment jsdom
import { Position } from "@xyflow/react";
import { createElement } from "react";
import { expect, it, vi } from "vitest";
import { CanvasDragging, CanvasEdge } from "../../src/renderer/workspace/canvas-edge";
import { mountRenderer } from "./renderer-test";

let edgeCount = 1;
let draggingNodeIds = new Set<string>();

vi.mock("@xyflow/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@xyflow/react")>();
  return {
    ...actual,
    useReactFlow: () => ({ screenToFlowPosition: (point: unknown) => point }),
    useStore: (selector: (state: unknown) => unknown) =>
      selector({
        nodeLookup: new Map(
          ["source", "target"].map((id) => [id, { id, dragging: draggingNodeIds.has(id) }]),
        ),
        transform: [0, 0, 1],
        edges: Array(edgeCount),
      }),
  };
});

const edge = (sourceX: number, targetX: number) => ({
  id: "edge",
  source: "source",
  target: "target",
  sourceX,
  sourceY: 10,
  targetX,
  targetY: 20,
  sourcePosition: Position.Right,
  targetPosition: Position.Left,
  sourceHandleId: null,
  targetHandleId: null,
  markerStart: undefined,
  markerEnd: undefined,
  interactionWidth: 20,
  selected: false,
  animated: false,
  data: {},
});

function renderEdge(sourceX: number, dragging: boolean) {
  return createElement(
    "svg",
    null,
    createElement(
      CanvasDragging.Provider,
      { value: dragging },
      createElement(CanvasEdge, edge(sourceX, 100)),
    ),
  );
}

it("caches unaffected edge geometry during a large-canvas drag", () => {
  edgeCount = 800;
  draggingNodeIds = new Set(["other"]);
  const view = mountRenderer(renderEdge(10, false));
  const initial = view.container.querySelector("path")?.getAttribute("d");
  expect(initial).toBeTruthy();

  view.rerender(renderEdge(40, true));
  expect(view.container.querySelector("path")?.getAttribute("d")).toBe(initial);

  view.rerender(renderEdge(70, true));
  expect(view.container.querySelector("path")?.getAttribute("d")).toBe(initial);

  view.rerender(renderEdge(70, false));
  expect(view.container.querySelector("path")?.getAttribute("d")).not.toBe(initial);
});

it("keeps affected edge geometry live during a large-canvas drag", () => {
  edgeCount = 800;
  draggingNodeIds = new Set();
  const view = mountRenderer(renderEdge(10, false));
  const initial = view.container.querySelector("path")?.getAttribute("d");
  expect(initial).toBeTruthy();

  draggingNodeIds = new Set(["source"]);
  view.rerender(renderEdge(40, true));

  expect(view.container.querySelector("path")?.getAttribute("d")).not.toBe(initial);
});

it("keeps live edge geometry for ordinary drags", () => {
  edgeCount = 1;
  draggingNodeIds = new Set(["source"]);
  const view = mountRenderer(renderEdge(10, false));
  const initial = view.container.querySelector("path")?.getAttribute("d");

  view.rerender(renderEdge(40, true));

  expect(view.container.querySelector("path")?.getAttribute("d")).not.toBe(initial);
});
