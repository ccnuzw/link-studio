import type {
  CanvasOperation,
  ProjectCanvasView,
  ProjectErrorCode,
  ProjectSession,
  ProjectValues,
} from "@link-studio/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { canvasDiff, rebaseCanvas } from "./canvas-model";

type PendingSave = {
  epoch: number;
  input: Parameters<typeof window.desktop.projects.applyCanvasOperations>[0];
  canvas: ProjectCanvasView;
};

type SaveOutcome = "saved" | "failed" | "stale";

type InFlightSave = {
  epoch: number;
  work: Promise<SaveOutcome>;
};

const AUTO_RETRY_DELAYS = [1000, 2000, 4000] as const;

export interface CanvasSaveState {
  beginLoad(projectHandle: string): void;
  load(
    projectHandle: string | null,
    next: ProjectValues["getCanvas"] | null,
    initial?: ProjectCanvasView,
  ): void;
  save(active: ProjectSession, drain?: boolean): Promise<ProjectSession | null>;
  recover(
    active: ProjectSession,
    discard: boolean,
    expectedCanvasRevision?: number,
  ): Promise<ProjectCanvasView | null>;
  canvasRevision: number | undefined;
  loaded: boolean;
  dirty: boolean;
  saving: boolean;
  error: ProjectErrorCode | null;
}

export function useCanvasSave(
  session: ProjectSession | null,
  canvas: ProjectCanvasView,
  editing: boolean,
  projectBusy: boolean,
  updateRevision: (projectHandle: string, revision: number) => void,
): CanvasSaveState {
  const [base, setBase] = useState<ProjectValues["getCanvas"] | null>(null);
  const [pristine, setPristine] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ProjectErrorCode | null>(null);
  const inFlight = useRef<InFlightSave | null>(null);
  const pending = useRef<PendingSave | null>(null);
  const epoch = useRef(0);
  const loadedProject = useRef<string | null>(null);
  const loading = useRef(false);
  const retryAttempts = useRef(0);
  const retryTimer = useRef<number | null>(null);
  const [retrySignal, setRetrySignal] = useState(0);
  const consumedRetrySignal = useRef(0);
  const key = JSON.stringify(canvas);
  const dirtyKey =
    base !== null &&
    (pending.current || (pristine !== key && canvasDiff(base.canvas, canvas).length > 0))
      ? key
      : null;
  const latest = useRef({ base, pristine, canvas, key });
  latest.current = { base, pristine, canvas, key };

  const clearRetryTimer = useCallback(() => {
    if (retryTimer.current === null) return;
    window.clearTimeout(retryTimer.current);
    retryTimer.current = null;
  }, []);

  const scheduleRetry = useCallback((saveEpoch: number) => {
    if (
      epoch.current !== saveEpoch ||
      retryTimer.current !== null ||
      retryAttempts.current >= AUTO_RETRY_DELAYS.length
    )
      return;
    retryTimer.current = window.setTimeout(() => {
      retryTimer.current = null;
      if (epoch.current === saveEpoch) setRetrySignal((value) => value + 1);
    }, AUTO_RETRY_DELAYS[retryAttempts.current]);
  }, []);

  const resetLoad = (projectHandle: string | null) => {
    epoch.current += 1;
    loadedProject.current = projectHandle;
    loading.current = false;
    clearRetryTimer();
    retryAttempts.current = 0;
    consumedRetrySignal.current = retrySignal;
    pending.current = null;
    inFlight.current = null;
    setSaving(false);
    setError(null);
  };

  const beginLoad = (projectHandle: string) => {
    resetLoad(projectHandle);
    loading.current = true;
    latest.current = { ...latest.current, base: null, pristine: null };
    setBase(null);
    setPristine(null);
  };

  const load = (
    projectHandle: string | null,
    next: ProjectValues["getCanvas"] | null,
    initial?: ProjectCanvasView,
  ) => {
    resetLoad(projectHandle);
    const initialKey = initial ? JSON.stringify(initial) : null;
    const syncedCanvas = initial ?? next?.canvas ?? latest.current.canvas;
    latest.current = {
      base: next,
      pristine: initialKey,
      canvas: syncedCanvas,
      key: JSON.stringify(syncedCanvas),
    };
    setBase(next);
    setPristine(initialKey);
  };

  const save = useCallback(
    async (active: ProjectSession, drain = true): Promise<ProjectSession | null> => {
      if (loading.current || loadedProject.current !== active.projectHandle) return null;
      const saveEpoch = epoch.current;
      clearRetryTimer();
      consumedRetrySignal.current = retrySignal;
      while (inFlight.current?.epoch === saveEpoch) {
        const activeSave = inFlight.current;
        const outcome = await activeSave.work;
        if (epoch.current !== saveEpoch) return null;
        if (outcome === "failed") return null;
      }
      const current = latest.current;
      if (!current.base) return active;
      const { projectHandle } = active;
      const write = async (): Promise<SaveOutcome> => {
        let baseline = current.base;
        try {
          if (!baseline) return "saved";
          for (;;) {
            if (epoch.current !== saveEpoch) return "stale";
            const draft = latest.current;
            const operations: CanvasOperation[] =
              draft.pristine === draft.key ? [] : canvasDiff(baseline.canvas, draft.canvas);
            const batch: PendingSave | null =
              (pending.current?.epoch === saveEpoch ? pending.current : null) ??
              (operations.length
                ? {
                    epoch: saveEpoch,
                    input: {
                      projectHandle,
                      operationId: crypto.randomUUID(),
                      operations,
                      expectedCanvasRevision: baseline.canvasRevision,
                    },
                    canvas: draft.canvas,
                  }
                : null);
            if (!batch) {
              retryAttempts.current = 0;
              setError(null);
              return "saved";
            }
            pending.current = batch;
            setSaving(true);
            const result = await window.desktop.projects.applyCanvasOperations(batch.input);
            if (epoch.current !== saveEpoch) return "stale";
            if (!result.ok) {
              if (result.error.code !== "PROJECT_SAVE_FAILED") pending.current = null;
              setError(result.error.code);
              if (result.error.code === "PROJECT_SAVE_FAILED") scheduleRetry(saveEpoch);
              return "failed";
            }
            pending.current = null;
            baseline = { ...result.value, canvas: batch.canvas };
            latest.current = { ...latest.current, base: baseline, pristine: null };
            setBase(baseline);
            setPristine(null);
            retryAttempts.current = 0;
            clearRetryTimer();
            updateRevision(projectHandle, baseline.revision);
            if (!drain) {
              setError(null);
              return "saved";
            }
          }
        } catch {
          if (epoch.current !== saveEpoch) return "stale";
          setError("PROJECT_SAVE_FAILED");
          scheduleRetry(saveEpoch);
          return "failed";
        }
      };
      const work = write();
      const activeSave = { epoch: saveEpoch, work };
      inFlight.current = activeSave;
      try {
        if ((await work) !== "saved" || epoch.current !== saveEpoch) return null;
        return {
          ...active,
          revision: Math.max(active.revision, latest.current.base?.revision ?? 1),
        };
      } finally {
        if (inFlight.current === activeSave) inFlight.current = null;
        if (epoch.current === saveEpoch) setSaving(false);
      }
    },
    [clearRetryTimer, retrySignal, scheduleRetry, updateRevision],
  );

  useEffect(() => {
    if (!session || dirtyKey === null || editing || projectBusy || saving) return;
    if (error) {
      if (
        error !== "PROJECT_SAVE_FAILED" ||
        consumedRetrySignal.current === retrySignal ||
        retryAttempts.current >= AUTO_RETRY_DELAYS.length
      )
        return;
      consumedRetrySignal.current = retrySignal;
      retryAttempts.current += 1;
      void save(session, false);
      return;
    }
    const timer = window.setTimeout(() => void save(session, false), 450);
    return () => window.clearTimeout(timer);
  }, [session, dirtyKey, editing, projectBusy, saving, error, retrySignal, save]);

  useEffect(() => {
    if (error !== "PROJECT_SAVE_FAILED" || dirtyKey === null) return;
    const retryOnFocus = () => {
      if (retryAttempts.current >= AUTO_RETRY_DELAYS.length) return;
      clearRetryTimer();
      setRetrySignal((value) => value + 1);
    };
    window.addEventListener("focus", retryOnFocus);
    return () => window.removeEventListener("focus", retryOnFocus);
  }, [clearRetryTimer, dirtyKey, error]);

  useEffect(() => () => clearRetryTimer(), [clearRetryTimer]);

  const recover = async (
    active: ProjectSession,
    discard: boolean,
    expectedCanvasRevision?: number,
  ) => {
    if (loading.current || loadedProject.current !== active.projectHandle) return null;
    const recoverEpoch = epoch.current;
    const result = await window.desktop.projects.getCanvas({ projectHandle: active.projectHandle });
    if (epoch.current !== recoverEpoch) return null;
    if (
      !result.ok ||
      (expectedCanvasRevision !== undefined &&
        result.value.canvasRevision !== expectedCanvasRevision)
    )
      return null;
    const current = latest.current;
    const merged = discard
      ? result.value.canvas
      : current.base && rebaseCanvas(current.base.canvas, current.canvas, result.value.canvas);
    if (!merged) return null;
    load(active.projectHandle, result.value);
    updateRevision(active.projectHandle, result.value.revision);
    return merged;
  };

  return {
    beginLoad,
    load,
    save,
    recover,
    canvasRevision: base?.canvasRevision,
    loaded: base !== null,
    dirty: dirtyKey !== null,
    saving,
    error,
  };
}
