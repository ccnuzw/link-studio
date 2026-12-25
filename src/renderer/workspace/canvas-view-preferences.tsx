import { type CanvasViewPreferences, defaultCanvasView } from "@link-studio/core";
import { Background, BackgroundVariant, useStoreApi } from "@xyflow/react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { setLocale } from "../i18n";

const patterns = {
  dots: BackgroundVariant.Dots,
  lines: BackgroundVariant.Lines,
  cross: BackgroundVariant.Cross,
};
export type ViewPreferences = CanvasViewPreferences;

export function useCanvasViewPreferences() {
  const [preferences, setPreferences] = useState(defaultCanvasView);
  const [failed, setFailed] = useState(false);
  const saved = useRef(defaultCanvasView);
  const pending = useRef<Partial<ViewPreferences>[]>([]);
  const queue = useRef(Promise.resolve());
  const change = useCallback((patch: Partial<ViewPreferences>) => {
    function refresh() {
      const next = pending.current.length
        ? Object.assign({ ...saved.current }, ...pending.current)
        : saved.current;
      setPreferences(next);
      setLocale(next.locale);
    }

    pending.current.push(patch);
    refresh();
    queue.current = queue.current.then(async () => {
      try {
        const result = await window.desktop.settings.canvasView(patch);
        if (result.ok) saved.current = result.value;
        setFailed(!result.ok);
      } catch {
        setFailed(true);
      } finally {
        pending.current.shift();
        refresh();
      }
    });
  }, []);
  useEffect(() => {
    change({});
  }, [change]);
  return [preferences, change, failed] as const;
}

export function canvasTileOffset(position: number, gap: number) {
  const remainder = position % gap;
  return remainder > 0 ? remainder - gap : remainder;
}

export function canvasDotGap(zoom: number) {
  const grid = 20 * zoom;
  const multiplier = Math.max(1, 10 / grid);
  return grid * 2 ** Math.ceil(Math.log2(multiplier));
}

function CanvasDots() {
  const id = useId();
  const store = useStoreApi();
  const layer = useRef<SVGSVGElement>(null);
  const pattern = useRef<SVGPatternElement>(null);

  useLayoutEffect(() => {
    const svg = layer.current;
    const tile = pattern.current;
    if (!svg || !tile) return;
    let gap = 0;
    const update = ([x, y, zoom]: readonly [number, number, number]) => {
      const grid = 20 * zoom;
      const nextGap = canvasDotGap(zoom);
      if (gap !== nextGap) {
        gap = nextGap;
        tile.setAttribute("width", String(gap));
        tile.setAttribute("height", String(gap));
        svg.style.width = svg.style.height = `calc(100% + ${gap}px)`;
      }
      svg.style.transform = `translate3d(${canvasTileOffset(x - grid / 2, gap)}px, ${canvasTileOffset(y - grid / 2, gap)}px, 0)`;
    };
    update(store.getState().transform);
    return store.subscribe((state, previous) => {
      if (state.transform !== previous.transform) update(state.transform);
    });
  }, [store]);

  return (
    <div className="react-flow__background canvas-dot-background" data-testid="rf__background">
      <svg ref={layer} role="img" aria-label="画布点阵背景">
        <pattern ref={pattern} id={id} patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="1" className="react-flow__background-pattern dots" />
        </pattern>
        <rect width="100%" height="100%" fill={`url(#${id})`} />
      </svg>
    </div>
  );
}

export function CanvasBackgroundLayer({ background }: Pick<ViewPreferences, "background">) {
  if (background === "none") return null;
  if (background === "dots") return <CanvasDots />;
  return <Background variant={patterns[background]} gap={20} />;
}

const RULER_MIN = 0.14;
const RULER_MAX = 2;
const RULER_IDLE_MS = 700;

export function canvasRulerPosition(zoom: number) {
  const scale = Math.max(RULER_MIN, Math.min(RULER_MAX, zoom));
  return `${(Math.log(scale / RULER_MIN) / Math.log(RULER_MAX / RULER_MIN)) * 100}%`;
}

export function CanvasZoomRuler() {
  const store = useStoreApi();
  const ruler = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLDivElement>(null);
  const percentage = useRef<HTMLOutputElement>(null);

  useLayoutEffect(() => {
    const root = ruler.current;
    const handle = indicator.current;
    const label = percentage.current;
    if (!root || !handle || !label) return;
    let idleTimer: number | undefined;
    const unsubscribe = store.subscribe((state, previous) => {
      const zoom = state.transform[2];
      if (zoom === previous.transform[2]) return;
      handle.style.left = canvasRulerPosition(zoom);
      label.textContent = `${Math.round(zoom * 100)}%`;
      root.dataset.visible = "true";
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        root.dataset.visible = "false";
      }, RULER_IDLE_MS);
    });
    return () => {
      window.clearTimeout(idleTimer);
      unsubscribe();
    };
  }, [store]);

  return (
    <div
      ref={ruler}
      className="canvas-zoom-ruler"
      data-zoom-ruler
      data-visible="false"
      aria-hidden="true"
    >
      <div className="canvas-zoom-ruler-track">
        <div ref={indicator} className="canvas-zoom-ruler-indicator">
          <output ref={percentage} />
        </div>
      </div>
    </div>
  );
}
