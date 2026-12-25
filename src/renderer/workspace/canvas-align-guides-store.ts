import { useSyncExternalStore } from "react";

export type CanvasAlignmentGuide = {
  axis: "x" | "y";
  value: number;
  from: number;
  to: number;
};

let guides: readonly CanvasAlignmentGuide[] = [];
const listeners = new Set<() => void>();

export function setCanvasAlignmentGuides(next: readonly CanvasAlignmentGuide[]) {
  guides = next;
  for (const listener of listeners) listener();
}

export function clearCanvasAlignmentGuides() {
  if (!guides.length) return;
  setCanvasAlignmentGuides([]);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshot() {
  return guides;
}

export function useCanvasAlignmentGuides() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
