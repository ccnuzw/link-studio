import type { DirectorScene } from "@link-studio/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type CameraMove,
  cameraMoveDuration,
  cameraMoveScene,
  DIRECTOR_FPS,
  frameCount,
} from "./director-camera-move";

export function useDirectorCameraMove(scene: DirectorScene) {
  const [config, setConfig] = useState<CameraMove | null>(null);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const frameRef = useRef(0);
  const shot = useMemo(() => (config ? cameraMoveScene(scene, config) : null), [scene, config]);
  const last = shot ? frameCount(shot.duration) - 1 : 0;
  const seek = useCallback(
    (next: number) => {
      setPlaying(false);
      const value = Math.max(0, Math.min(last, Math.round(next)));
      frameRef.current = value;
      setFrame(value);
    },
    [last],
  );
  const change = useCallback((next: CameraMove | null) => {
    setPlaying(false);
    frameRef.current = 0;
    setFrame(0);
    setConfig(next);
  }, []);
  const enter = useCallback(() => {
    const from = scene.activeCameraId || scene.cameras[0]?.id || "";
    change({
      from,
      to: scene.cameras.find(({ id }) => id !== from)?.id ?? "",
      duration: cameraMoveDuration(scene.duration),
    });
  }, [change, scene]);
  const toggle = useCallback(() => {
    if (!last) return;
    if (frame >= last) {
      frameRef.current = 0;
      setFrame(0);
    }
    setPlaying((value) => !value);
  }, [frame, last]);
  useEffect(() => {
    if (!playing || !last) return;
    let start: number | undefined;
    const offset = frameRef.current;
    let id = requestAnimationFrame(function tick(now) {
      start ??= now;
      const next = Math.min(last, offset + Math.floor(((now - start) * DIRECTOR_FPS) / 1000));
      frameRef.current = next;
      setFrame((current) => (current === next ? current : next));
      if (next >= last) setPlaying(false);
      else id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [last, playing]);
  return { config, shot, frame, last, playing, seek, change, enter, toggle };
}
export type DirectorCameraMove = ReturnType<typeof useDirectorCameraMove>;
