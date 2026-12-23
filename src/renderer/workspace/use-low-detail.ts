import { useStoreApi } from "@xyflow/react";
import { useSyncExternalStore } from "react";

export type FlowSnapshot = { transform: [number, number, number] };
type FlowStore = {
  getState: () => FlowSnapshot;
  subscribe: (listener: (state: FlowSnapshot, previous: FlowSnapshot) => void) => () => void;
};
type DetailBand = {
  read: () => boolean;
  subscribe: (listener: () => void) => () => void;
};

const SETTLE_MS = 200;
const LOW_ENTER_ZOOM = 0.55;
const LOW_EXIT_ZOOM = 0.65;
const bands = new WeakMap<FlowStore, DetailBand>();

export function nextLowDetail(low: boolean, zoom: number) {
  return low ? zoom < LOW_EXIT_ZOOM : zoom < LOW_ENTER_ZOOM;
}

function detailBand(store: FlowStore): DetailBand {
  const existing = bands.get(store);
  if (existing) return existing;

  let low = store.getState().transform[2] < LOW_ENTER_ZOOM;
  let timer: number | undefined;
  let unsubscribe: (() => void) | undefined;
  const listeners = new Set<() => void>();
  const settle = () => {
    timer = undefined;
    const next = nextLowDetail(low, store.getState().transform[2]);
    if (next === low) return;
    low = next;
    for (const listener of listeners) listener();
  };
  const band: DetailBand = {
    read: () => low,
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) {
        low = nextLowDetail(low, store.getState().transform[2]);
        unsubscribe = store.subscribe((state, previous) => {
          const zoom = state.transform[2];
          if (zoom === previous.transform[2]) return;
          if (!low && zoom < LOW_ENTER_ZOOM) {
            window.clearTimeout(timer);
            timer = undefined;
            low = true;
            for (const subscriber of listeners) subscriber();
            return;
          }
          window.clearTimeout(timer);
          timer = low && zoom >= LOW_EXIT_ZOOM ? window.setTimeout(settle, SETTLE_MS) : undefined;
        });
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size) return;
        unsubscribe?.();
        unsubscribe = undefined;
        window.clearTimeout(timer);
        timer = undefined;
      };
    },
  };
  bands.set(store, band);
  return band;
}

/** Shared per-canvas image quality state; updates once after zoom settles. */
export function useLowDetail() {
  const store = useStoreApi();
  const band = detailBand(store);
  return useSyncExternalStore(band.subscribe, band.read, band.read);
}
