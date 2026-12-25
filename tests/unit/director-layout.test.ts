import { describe, expect, test } from "vitest";
import {
  COLLAPSED_TIMELINE_HEIGHT,
  DEFAULT_PANELS,
  HEADER_HEIGHT,
  MIN_VIEWPORT,
  NAV_WIDTH,
  resolveWorkbenchLayout,
} from "../../src/renderer/workspace/director-layout";

describe("director responsive workbench layout", () => {
  const minSizes = { assets: 200, sidebar: 240, timeline: 140, split: 0.5 };

  test("812x375 collapses assets and timeline while preserving requested sizes", () => {
    const input = {
      area: { width: 812, height: 375 },
      sizes: minSizes,
      assetsOpen: true,
    };
    const snapshot = structuredClone(input);
    const layout = resolveWorkbenchLayout(input);

    expect(layout.assetsOpen).toBe(false);
    expect(layout.sidebarOpen).toBe(true);
    expect(layout.timelineMode).toBe("compact");
    expect(layout.timelineHeight).toBe(COLLAPSED_TIMELINE_HEIGHT);
    expect(layout.viewport).toEqual({
      width: 812 - NAV_WIDTH - 240,
      height: 375 - HEADER_HEIGHT - COLLAPSED_TIMELINE_HEIGHT,
    });
    expect(layout.preview).toEqual({ limited: true, share: 0, maxShare: 0 });
    expect(layout.autoCollapsed).toEqual({ assets: true, sidebar: false, timeline: true });
    expect(layout.sizes).toEqual(minSizes);
    expect(input).toEqual(snapshot);
  });

  test("1360x900 clamps split share for current space without changing the persisted preference", () => {
    const sizes = { ...DEFAULT_PANELS, split: 0.75 };
    const layout = resolveWorkbenchLayout({
      area: { width: 1360, height: 900 },
      sizes,
      assetsOpen: true,
    });

    expect(layout.preview.share).toBe(layout.preview.maxShare);
    expect(layout.preview.share).toBeGreaterThan(0);
    expect(layout.viewport.width * (1 - layout.preview.share)).toBeCloseTo(MIN_VIEWPORT.width);
    expect(layout.sizes.split).toBe(0.75);
    expect(sizes.split).toBe(0.75);

    const roomy = resolveWorkbenchLayout({
      area: { width: 2400, height: 900 },
      sizes,
      assetsOpen: true,
    });
    expect(roomy.preview.share).toBe(0.75);
  });

  test("768x1024 releases hidden asset and preview width while retaining preferences", () => {
    const sizes = { ...DEFAULT_PANELS };
    const layout = resolveWorkbenchLayout({
      area: { width: 768, height: 1024 },
      sizes,
      assetsOpen: true,
    });

    expect(layout.assetsOpen).toBe(false);
    expect(layout.sidebarOpen).toBe(true);
    expect(layout.timelineMode).toBe("expanded");
    expect(layout.viewport).toEqual({
      width: 768 - NAV_WIDTH - DEFAULT_PANELS.sidebar,
      height: 1024 - HEADER_HEIGHT - DEFAULT_PANELS.timeline,
    });
    expect(layout.preview.limited).toBe(false);
    expect(layout.preview.share).toBe(0);
    expect(layout.preview.maxShare).toBe(0);
    expect(layout.sizes).toEqual(sizes);
  });

  test("height participates in docking decisions even on a wide viewport", () => {
    const layout = resolveWorkbenchLayout({
      area: { width: 1440, height: 290 },
      sizes: DEFAULT_PANELS,
      assetsOpen: true,
    });

    expect(layout.assetsOpen).toBe(false);
    expect(layout.sidebarOpen).toBe(false);
    expect(layout.timelineMode).toBe("overlay");
    expect(layout.timelineHeight).toBe(0);
    expect(layout.viewport.height).toBe(290 - HEADER_HEIGHT);
  });

  test("the exact panel minimum boundary docks everything", () => {
    const layout = resolveWorkbenchLayout({
      area: { width: 852, height: 408 },
      sizes: minSizes,
      assetsOpen: true,
    });

    expect(layout.assetsOpen).toBe(true);
    expect(layout.sidebarOpen).toBe(true);
    expect(layout.timelineMode).toBe("expanded");
    expect(layout.viewport).toEqual(MIN_VIEWPORT);
  });
});
