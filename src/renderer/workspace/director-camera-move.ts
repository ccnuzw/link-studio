import type { DirectorScene } from "@link-studio/core";
import { sampleCamera } from "./director-sample";

export type CameraMove = { from: string; to: string; duration: number };
export const DIRECTOR_FPS = 24;
export const frameTime = (frame: number) => frame / DIRECTOR_FPS;
export const frameCount = (duration: number) => Math.round(duration * DIRECTOR_FPS);
export const cameraMoveDuration = (duration: number) =>
  Math.max(1, Math.min(15, Math.round(duration * 2) / 2));

/** 构造仅供预览/导出的临时场景；不改变原有机位、关键帧或人物轨道。 */
export function cameraMoveScene(scene: DirectorScene, move: CameraMove): DirectorScene | null {
  const from = scene.cameras.find(({ id }) => id === move.from);
  const to = scene.cameras.find(({ id }) => id === move.to);
  if (
    !from ||
    !to ||
    from === to ||
    !Number.isFinite(move.duration) ||
    move.duration < 1 ||
    move.duration > 15 ||
    Math.round(move.duration * 2) !== move.duration * 2
  )
    return null;
  const start = sampleCamera(from, 0);
  const end = sampleCamera(to, move.duration);
  const lastFrameTime = frameTime(frameCount(move.duration) - 1);
  return {
    ...scene,
    duration: move.duration,
    activeCameraId: from.id,
    cameras: [
      {
        ...from,
        ...start,
        name: `${from.name} → ${to.name}`,
        keys: [
          { ...start, t: 0, ease: "smooth" },
          { ...end, t: lastFrameTime, ease: "smooth" },
        ],
      },
    ],
  };
}
