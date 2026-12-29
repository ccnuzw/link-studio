import type { ProjectSession } from "@link-studio/core";
import { type RefObject, useEffect } from "react";
import type { ProjectCanvasLoadEpoch, ProjectCanvasLoadToken } from "./project-canvas-load";

interface CloseCanvasOptions {
  session: ProjectSession | null;
  loadToken: ProjectCanvasLoadToken | null;
  loads: Pick<ProjectCanvasLoadEpoch, "isCurrentSession">;
  busy: boolean;
  flushDrama: (() => Promise<boolean>) | null;
  saveCanvas: (session: ProjectSession) => Promise<ProjectSession | null>;
  setWriting: (writing: boolean) => void;
  setProjectError: (message: string) => void;
}

export async function closeCanvasBeforeWindowClose({
  session,
  loadToken,
  loads,
  busy,
  flushDrama,
  saveCanvas,
  setWriting,
  setProjectError,
}: CloseCanvasOptions): Promise<boolean> {
  if (!session) return true;
  if (busy) {
    setProjectError("请完成当前操作后关闭窗口");
    return false;
  }
  const active = session;
  const isCurrentSession = () => loads.isCurrentSession(loadToken, active);
  if (!isCurrentSession()) return false;
  if (flushDrama && !(await flushDrama())) return false;
  if (!isCurrentSession()) return false;
  setWriting(true);
  const saved = await saveCanvas(active);
  if (!saved || saved.projectHandle !== active.projectHandle || !isCurrentSession()) {
    setWriting(false);
    return false;
  }
  return true;
}

export function useCanvasCloseHandshake(closeCanvas: RefObject<() => Promise<boolean>>) {
  useEffect(
    () => window.desktop.canvasWindow.onSaveBeforeClose(() => closeCanvas.current()),
    [closeCanvas],
  );
}
