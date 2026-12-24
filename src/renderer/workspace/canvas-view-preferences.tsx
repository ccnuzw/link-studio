import { type CanvasViewPreferences, defaultCanvasView } from "@link-studio/core";
import { Background, BackgroundVariant, useStore } from "@xyflow/react";
import { useCallback, useEffect, useRef, useState } from "react";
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

export function CanvasBackgroundLayer({ background }: Pick<ViewPreferences, "background">) {
  const dotSize = useStore((state) => (state.transform[2] < 0.5 ? null : 2 / state.transform[2]));
  if (background === "none" || (background === "dots" && dotSize === null)) return null;
  return (
    <Background
      variant={patterns[background]}
      gap={20}
      size={background === "dots" ? (dotSize ?? undefined) : undefined}
    />
  );
}
