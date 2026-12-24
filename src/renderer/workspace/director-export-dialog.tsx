import { type DirectorScene, requirePresent, sanitizeFileName } from "@link-studio/core";
import { X } from "lucide-react";
import "./director-export-dialog.css";
import { useEffect, useRef, useState } from "react";
import { t, useLocale } from "../i18n";
import { exportDirectorTake } from "./director-export";
import { directorFrameSize } from "./director-frame-size";
import type { DirectorTake } from "./director-take-placement";

export function DirectorExportDialog({
  scene,
  label,
  projectHandle,
  close,
  back,
  place,
  checkCapacity,
}: {
  scene: DirectorScene;
  label: string;
  projectHandle: string;
  close: () => void;
  back: () => void;
  place: (takes: DirectorTake[]) => void;
  checkCapacity: (count: number) => void;
}) {
  const locale = useLocale();
  const dialog = useRef<HTMLDialogElement>(null),
    job = useRef<AbortController>(undefined);
  const [ids, setIds] = useState([scene.activeCameraId || scene.cameras[0]?.id || ""]);
  const [longSide, setLongSide] = useState<1280 | 1920>(1280),
    [first, setFirst] = useState(true);
  const [phase, setPhase] = useState<"idle" | "rendering" | "publishing" | "done">("idle");
  const [progress, setProgress] = useState<Record<string, number>>({}),
    [errors, setErrors] = useState<Record<string, string>>({}),
    [message, setMessage] = useState("");
  const published = useRef(new Set<string>());
  const running = phase === "rendering" || phase === "publishing",
    locked = running || phase === "done";
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    if (element) element.scrollLeft = 0;
    return () => {
      job.current?.abort();
      element?.close();
    };
  }, []);
  const total = Math.round(scene.duration * 24),
    chosen = scene.cameras.filter((camera) => ids.includes(camera.id));
  const estimate = chosen.reduce((sum, camera) => {
    const { width, height } = directorFrameSize(camera.aspect, longSide, longSide);
    return sum + (width * height * 0.45 * scene.duration) / 1024 / 1024;
  }, 0);
  async function run(selected: string[]) {
    const cameras = selected
      .filter((id) => !published.current.has(id))
      .map((id) =>
        requirePresent(
          scene.cameras.find((camera) => camera.id === id),
          "scene.cameras.find((camera) => camera.id === id)",
        ),
      );
    if (!cameras.length || job.current) return;
    const controller = new AbortController();
    job.current = controller;
    setPhase("rendering");
    setMessage("");
    const failures = { ...errors };
    for (const camera of cameras) delete failures[camera.id];
    setErrors({ ...failures });
    const encoded: {
      camera: (typeof cameras)[number];
      output: Awaited<ReturnType<typeof exportDirectorTake>>;
    }[] = [];
    try {
      checkCapacity(cameras.length * (first ? 2 : 1));
      for (const camera of cameras) {
        try {
          setProgress((current) => ({ ...current, [camera.id]: 0 }));
          const output = await exportDirectorTake(
            { ...scene, activeCameraId: camera.id },
            controller.signal,
            (frames) => setProgress((current) => ({ ...current, [camera.id]: frames })),
            longSide,
            first,
          );
          if (output.mp4.byteLength > 200 * 1024 * 1024)
            throw Error(t("directorAssets.export.errorTooLarge", locale));
          encoded.push({ camera, output });
        } catch (error) {
          controller.signal.throwIfAborted();
          failures[camera.id] =
            error instanceof Error ? error.message : t("directorAssets.export.errorFailed", locale);
        }
      }
      controller.signal.throwIfAborted();
      setPhase("publishing");
      const takes: DirectorTake[] = [],
        success: string[] = [];
      for (const { camera, output } of encoded) {
        controller.signal.throwIfAborted();
        const stem = (prefix: string) =>
          sanitizeFileName(`${prefix}_${camera.name}`, "-").slice(0, 251);
        try {
          const result = await window.desktop.projects.attachDirectorTake({
            projectHandle,
            operationId: crypto.randomUUID(),
            name: stem(label),
            ...(output.png && {
              frameName: stem(`${label}_${t("directorAssets.export.firstFrameSuffix", locale)}`),
            }),
            ...output,
          });
          if (!result.ok) throw Error(t("directorAssets.export.errorPublishRetry", locale));
          const [width, height] = camera.aspect.split(":").map(Number);
          takes.push({
            ...result.value,
            cameraName: camera.name,
            aspect: requirePresent(width, "width") / requirePresent(height, "height"),
          });
          success.push(camera.id);
        } catch (error) {
          failures[camera.id] =
            error instanceof Error
              ? error.message
              : t("directorAssets.export.errorPublish", locale);
        }
      }
      controller.signal.throwIfAborted();
      if (takes.length) place(takes);
      for (const id of success) published.current.add(id);
      setErrors(failures);
      setPhase(Object.keys(failures).length ? "idle" : "done");
    } catch (error) {
      setMessage(
        controller.signal.aborted
          ? t("directorAssets.export.cancelledDiscarded", locale)
          : error instanceof Error
            ? error.message
            : t("directorAssets.export.errorFailed", locale),
      );
      setPhase("idle");
      setProgress((current) =>
        Object.fromEntries(Object.entries(current).filter(([id]) => published.current.has(id))),
      );
    } finally {
      job.current = undefined;
    }
  }
  return (
    <dialog
      ref={dialog}
      className="director-export-dialog"
      aria-label={t("directorAssets.export.title", locale)}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!running) close();
      }}
    >
      <div className="director-export-panel">
        <div className="director-export-heading">
          <h3>{t("directorAssets.export.title", locale)}</h3>
          {!running && (
            <button
              type="button"
              aria-label={t("directorAssets.common.close", locale)}
              title={t("directorAssets.common.close", locale)}
              onClick={close}
            >
              <X size={16} />
            </button>
          )}
        </div>
        <p>
          {t("directorAssets.export.description", locale)
            .replace("{duration}", scene.duration.toFixed(1))
            .replace("{frames}", String(total))}
        </p>
        <div className="director-export-cameras">{t("directorAssets.export.cameras", locale)}</div>
        {scene.cameras.map((camera) => {
          const on = ids.includes(camera.id),
            size = directorFrameSize(camera.aspect, longSide, longSide),
            frames = progress[camera.id];
          return (
            <div className="director-export-camera" data-checked={on} key={camera.id}>
              <label>
                <input
                  type="checkbox"
                  aria-label={camera.name}
                  checked={on}
                  disabled={locked}
                  onChange={() =>
                    setIds((current) =>
                      on ? current.filter((id) => id !== camera.id) : [...current, camera.id],
                    )
                  }
                />
                <span>
                  <strong>{camera.name}</strong>
                  <small>
                    {camera.aspect} · {size.width}×{size.height} ·{" "}
                    {camera.keys.length
                      ? t("directorAssets.export.keyframeCount", locale).replace(
                          "{count}",
                          String(camera.keys.length),
                        )
                      : t("directorAssets.export.fixedCamera", locale)}
                  </small>
                  {frames !== undefined && (
                    <>
                      <progress value={frames} max={total} />
                      <small>
                        {errors[camera.id] ??
                          (frames >= total
                            ? t("directorAssets.export.complete", locale)
                            : t("directorAssets.export.renderingFrames", locale)
                                .replace("{current}", String(frames))
                                .replace("{total}", String(total)))}
                      </small>
                    </>
                  )}
                </span>
              </label>
              {errors[camera.id] && !running && (
                <button type="button" onClick={() => void run([camera.id])}>
                  {t("directorAssets.export.retryCamera", locale)}
                </button>
              )}
            </div>
          );
        })}
        <div className="director-export-options">
          <strong>{t("directorAssets.export.resolution", locale)}</strong>
          {([1280, 1920] as const).map((value) => (
            <label key={value}>
              <input
                type="radio"
                checked={value === longSide}
                name="director-resolution"
                disabled={locked}
                onChange={() => setLongSide(value)}
              />
              {value === 1280 ? "720p" : "1080p"}
            </label>
          ))}
          <label>
            <input
              type="checkbox"
              checked={first}
              disabled={locked}
              onChange={(event) => setFirst(event.target.checked)}
            />
            {t("directorAssets.export.includeFirstFrame", locale)}
          </label>
        </div>
        <p className="director-export-estimate">
          {running
            ? t("directorAssets.export.keepForeground", locale)
            : t("directorAssets.export.estimate", locale).replace("{size}", estimate.toFixed(1))}
        </p>
        {message && <p role="status">{message}</p>}
        <div className="director-export-actions">
          {running ? (
            <button
              type="button"
              disabled={phase === "publishing"}
              onClick={() => job.current?.abort()}
            >
              {t("directorAssets.export.cancelExport", locale)}
            </button>
          ) : phase === "done" ? (
            <>
              <button type="button" onClick={back}>
                {t("directorAssets.export.backToCanvas", locale)}
              </button>
              <button type="button" onClick={close}>
                {t("directorAssets.export.continueEditing", locale)}
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={close}>
                {published.current.size
                  ? t("directorAssets.export.complete", locale)
                  : t("directorAssets.common.cancel", locale)}
              </button>
              <button
                type="button"
                disabled={!chosen.some((camera) => !published.current.has(camera.id))}
                title={!chosen.length ? t("directorAssets.export.selectCamera", locale) : undefined}
                onClick={() => void run(ids)}
              >
                {t("directorAssets.export.start", locale).replace("{count}", String(chosen.length))}
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
