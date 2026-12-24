import { type CSSProperties, useRef, useState } from "react";
import { t, useLocale } from "../i18n";

export const NUDGE_STEP = 16;

export function ResizeHandle({
  orientation,
  value,
  limits,
  label,
  style,
  onStart,
  onMove,
  onEnd,
  onReset,
  onNudge,
}: {
  orientation: "vertical" | "horizontal";
  value: number;
  limits: { min: number; max: number };
  label: string;
  style: CSSProperties;
  onStart: () => number;
  onMove: (start: number, delta: number) => void;
  onEnd: () => void;
  onReset: () => void;
  onNudge: (direction: -1 | 1) => void;
}) {
  const locale = useLocale();
  const vertical = orientation === "vertical";
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ origin: number; start: number } | null>(null);
  const position = (event: { clientX: number; clientY: number }) =>
    vertical ? event.clientX : event.clientY;

  return (
    <>
      <hr
        aria-orientation={vertical ? "vertical" : "horizontal"}
        aria-valuemin={limits.min}
        aria-valuemax={limits.max}
        aria-valuenow={value}
        aria-label={label}
        title={t("directorTimeline.resizeHint", locale).replace("{label}", label)}
        tabIndex={0}
        style={style}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { origin: position(event), start: onStart() };
          setDragging(true);
        }}
        onPointerMove={(event) => {
          if (drag.current) onMove(drag.current.start, position(event) - drag.current.origin);
        }}
        onPointerUp={(event) => {
          if (!drag.current) return;
          drag.current = null;
          setDragging(false);
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
          onEnd();
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDragging(false);
          onEnd();
        }}
        onDoubleClick={onReset}
        onKeyDown={(event) => {
          const back = vertical ? "ArrowLeft" : "ArrowUp";
          const forward = vertical ? "ArrowRight" : "ArrowDown";
          if (event.key !== back && event.key !== forward) return;
          event.preventDefault();
          event.stopPropagation();
          onNudge(event.key === back ? -1 : 1);
          onEnd();
        }}
        className={`director-divider ${orientation}`}
        data-dragging={dragging}
      />

      {dragging && <div className={`director-divider-cover ${orientation}`} />}
    </>
  );
}
