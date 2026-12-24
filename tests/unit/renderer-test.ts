import type { ReactElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, vi } from "vitest";

interface MountedRenderer {
  container: HTMLDivElement;
  rerender: (element: ReactElement) => void;
  click: (element: Element | null | undefined) => void;
  flush: () => Promise<void>;
  unmount: () => void;
}

interface MountedRecord {
  root: Root;
  container: HTMLDivElement;
}

interface StubRecord {
  target: object;
  key: PropertyKey;
  descriptor: PropertyDescriptor | undefined;
}

const mounted = new Set<MountedRecord>();
const stubs: StubRecord[] = [];

export function mountRenderer(element: ReactElement): MountedRenderer {
  if (!stubs.some(({ target, key }) => target === globalThis && key === "IS_REACT_ACT_ENVIRONMENT"))
    stubProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const record = { root, container };
  mounted.add(record);
  act(() => root.render(element));

  const unmount = () => {
    if (!mounted.delete(record)) return;
    act(() => root.unmount());
    container.remove();
  };

  return {
    container,
    rerender(next) {
      act(() => root.render(next));
    },
    click(target) {
      act(() => (target as HTMLElement | null | undefined)?.click());
    },
    async flush() {
      await act(async () => undefined);
    },
    unmount,
  };
}

export async function advanceRendererTimers(ms: number) {
  await act(async () => vi.advanceTimersByTime(ms));
}

export function stubProperty(
  target: object,
  key: PropertyKey,
  value: unknown,
  options: Omit<PropertyDescriptor, "value"> = {},
) {
  stubs.push({ target, key, descriptor: Object.getOwnPropertyDescriptor(target, key) });
  Object.defineProperty(target, key, {
    configurable: true,
    writable: true,
    ...options,
    value,
  });
}

export function cleanupRendererTests() {
  if (mounted.size > 0) {
    act(() => {
      for (const { root } of mounted) root.unmount();
    });
    for (const { container } of mounted) container.remove();
    mounted.clear();
  }

  for (const { target, key, descriptor } of stubs.splice(0).reverse()) {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else Reflect.deleteProperty(target, key);
  }

  vi.useRealTimers();
  vi.restoreAllMocks();
}

afterEach(cleanupRendererTests);
