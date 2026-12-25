export type Frame = { width: number; height: number };

export const FLOATING_FRAME = { width: 296, maxHeight: 236 } as const;

export function fitFrame(boxWidth: number, boxHeight: number, ratio: number): Frame {
  if (!(boxWidth > 0) || !(boxHeight > 0) || !(ratio > 0)) return { width: 0, height: 0 };
  if (boxWidth / boxHeight > ratio) {
    return { width: Math.round(boxHeight * ratio), height: Math.round(boxHeight) };
  }
  return { width: Math.round(boxWidth), height: Math.round(boxWidth / ratio) };
}

export function floatingFrame(ratio: number): Frame {
  const width = FLOATING_FRAME.width;
  const height = Math.round(width / ratio);
  if (height <= FLOATING_FRAME.maxHeight) return { width, height };
  return {
    width: Math.round(FLOATING_FRAME.maxHeight * ratio),
    height: FLOATING_FRAME.maxHeight,
  };
}

export type PanelKind = "assets" | "sidebar" | "timeline" | "split";

export type PanelSizes = Record<PanelKind, number>;

export const PANEL_LIMITS: Record<PanelKind, { min: number; max: number; default: number }> = {
  assets: { min: 200, max: 480, default: 272 },
  sidebar: { min: 240, max: 480, default: 280 },
  timeline: { min: 140, max: 480, default: 200 },
  split: { min: 0.25, max: 0.75, default: 0.5 },
};

export const DEFAULT_PANELS: PanelSizes = {
  assets: PANEL_LIMITS.assets.default,
  sidebar: PANEL_LIMITS.sidebar.default,
  timeline: PANEL_LIMITS.timeline.default,
  split: PANEL_LIMITS.split.default,
};

export const NAV_WIDTH = 52;
export const HEADER_HEIGHT = 48;

export const MIN_VIEWPORT = { width: 360, height: 220 } as const;

export function clampPanel(kind: PanelKind, value: number): number {
  const { min, max, default: fallback } = PANEL_LIMITS[kind];
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function fitPanels(
  sizes: PanelSizes,
  area: { width: number; height: number },
  assetsOpen: boolean,
): PanelSizes {
  let assets = clampPanel("assets", sizes.assets);
  let sidebar = clampPanel("sidebar", sizes.sidebar);
  let timeline = clampPanel("timeline", sizes.timeline);
  let overflow = NAV_WIDTH + (assetsOpen ? assets : 0) + sidebar + MIN_VIEWPORT.width - area.width;
  if (overflow > 0 && assetsOpen) {
    const cut = Math.min(overflow, assets - PANEL_LIMITS.assets.min);
    assets -= cut;
    overflow -= cut;
  }
  if (overflow > 0) {
    sidebar -= Math.min(overflow, sidebar - PANEL_LIMITS.sidebar.min);
  }
  const maxTimeline = area.height - HEADER_HEIGHT - MIN_VIEWPORT.height;
  timeline = Math.max(PANEL_LIMITS.timeline.min, Math.min(timeline, maxTimeline));
  return { assets, sidebar, timeline, split: clampPanel("split", sizes.split) };
}

export function panelMax(
  kind: PanelKind,
  sizes: PanelSizes,
  area: { width: number; height: number },
  assetsOpen: boolean,
): number {
  const { min, max } = PANEL_LIMITS[kind];
  let room = max;
  if (kind === "assets") room = area.width - NAV_WIDTH - sizes.sidebar - MIN_VIEWPORT.width;
  if (kind === "sidebar") {
    room = area.width - NAV_WIDTH - (assetsOpen ? sizes.assets : 0) - MIN_VIEWPORT.width;
  }
  if (kind === "timeline") room = area.height - HEADER_HEIGHT - MIN_VIEWPORT.height;
  return Math.max(min, Math.min(max, room));
}

export const COMPACT_LAYOUT_WIDTH = 768;
export const COLLAPSED_TIMELINE_HEIGHT = 44;

export type TimelineLayoutMode = "expanded" | "compact" | "overlay";

export interface WorkbenchLayoutInput {
  area: { width: number; height: number };
  sizes: PanelSizes;
  assetsOpen: boolean;
  sidebarOpen?: boolean;
  timelineOpen?: boolean;
}

export interface WorkbenchLayout {
  preview: { limited: boolean; share: number; maxShare: number };
  sizes: PanelSizes;
  canDockAssets: boolean;
  assetsOpen: boolean;
  sidebarOpen: boolean;
  timelineMode: TimelineLayoutMode;
  timelineHeight: number;
  viewport: Frame;
  autoCollapsed: { assets: boolean; sidebar: boolean; timeline: boolean };
}

export function resolveWorkbenchLayout(input: WorkbenchLayoutInput): WorkbenchLayout {
  const width = Number.isFinite(input.area.width) ? Math.max(0, input.area.width) : 0;
  const height = Number.isFinite(input.area.height) ? Math.max(0, input.area.height) : 0;
  const sizes: PanelSizes = {
    assets: clampPanel("assets", input.sizes.assets),
    sidebar: clampPanel("sidebar", input.sizes.sidebar),
    timeline: clampPanel("timeline", input.sizes.timeline),
    split: clampPanel("split", input.sizes.split),
  };
  const compact = width < COMPACT_LAYOUT_WIDTH;
  const sidebarRequested = input.sidebarOpen ?? true;
  const timelineRequested = input.timelineOpen ?? true;
  const fitsWidth = (assets: number, sidebar: number) =>
    NAV_WIDTH + assets + sidebar + MIN_VIEWPORT.width <= width;

  const roomForPanels =
    !compact && height >= HEADER_HEIGHT + MIN_VIEWPORT.height + COLLAPSED_TIMELINE_HEIGHT;
  const canDockAssets =
    roomForPanels &&
    height >= HEADER_HEIGHT + MIN_VIEWPORT.height + sizes.timeline &&
    fitsWidth(sizes.assets, sidebarRequested ? sizes.sidebar : 0);
  const assetsOpen = input.assetsOpen && canDockAssets;
  const sidebarOpen = sidebarRequested && roomForPanels && fitsWidth(0, sizes.sidebar);

  const bodyHeight = Math.max(0, height - HEADER_HEIGHT);
  let timelineMode: TimelineLayoutMode;
  if (!timelineRequested) {
    timelineMode =
      bodyHeight >= MIN_VIEWPORT.height + COLLAPSED_TIMELINE_HEIGHT ? "compact" : "overlay";
  } else if (!compact && bodyHeight >= sizes.timeline + MIN_VIEWPORT.height) {
    timelineMode = "expanded";
  } else if (bodyHeight >= MIN_VIEWPORT.height + COLLAPSED_TIMELINE_HEIGHT) {
    timelineMode = "compact";
  } else {
    timelineMode = "overlay";
  }
  const timelineHeight =
    timelineMode === "expanded"
      ? sizes.timeline
      : timelineMode === "compact"
        ? COLLAPSED_TIMELINE_HEIGHT
        : 0;
  const viewport: Frame = {
    width: Math.max(
      0,
      width - NAV_WIDTH - (assetsOpen ? sizes.assets : 0) - (sidebarOpen ? sizes.sidebar : 0),
    ),
    height: Math.max(0, bodyHeight - timelineHeight),
  };

  const limited = compact || viewport.height < 330;
  const available = viewport.width > 0 ? 1 - MIN_VIEWPORT.width / viewport.width : 0;
  const maxShare =
    limited || available < PANEL_LIMITS.split.min ? 0 : Math.min(available, PANEL_LIMITS.split.max);

  return {
    preview: { limited, maxShare, share: Math.min(sizes.split, maxShare) },
    sizes,
    canDockAssets,
    assetsOpen,
    sidebarOpen,
    timelineMode,
    timelineHeight,
    viewport,
    autoCollapsed: {
      assets: input.assetsOpen && !assetsOpen,
      sidebar: sidebarRequested && !sidebarOpen,
      timeline: timelineRequested && timelineMode !== "expanded",
    },
  };
}
