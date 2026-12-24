import { type DirectorScene, requirePresent, sameDirectorKeyTime } from "@link-studio/core";
import {
  ArrowRightLeft,
  Diamond,
  Pause,
  Play,
  SkipBack,
  Trash2,
  UserRound,
  Video,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t as translate, useLocale } from "../i18n";
import { DIRECTOR_FPS } from "./director-camera-move";
import { applyPreset, CAMERA_PRESETS, type CameraPresetId } from "./director-presets";
import type { PendingPoses } from "./director-sample";
import type { DirectorCameraMove } from "./use-director-camera-move";
import "./director-time-track.css";

const DURATIONS = Array.from({ length: 29 }, (_, index) => 1 + index / 2);
const ROW = 28,
  RULER = 24,
  FIELD_CLASS = "dt-field";
const cn = (...classes: (string | false)[]) => classes.filter(Boolean).join(" ");
const PRESET_LABEL_KEYS: Record<CameraPresetId, Parameters<typeof translate>[0]> = {
  fixed: "directorTimeline.presetFixedLabel",
  dollyIn: "directorTimeline.presetDollyInLabel",
  dollyOut: "directorTimeline.presetDollyOutLabel",
  panLeft: "directorTimeline.presetPanLeftLabel",
  panRight: "directorTimeline.presetPanRightLabel",
  tiltUp: "directorTimeline.presetTiltUpLabel",
  tiltDown: "directorTimeline.presetTiltDownLabel",
  truckLeft: "directorTimeline.presetTruckLeftLabel",
  truckRight: "directorTimeline.presetTruckRightLabel",
  craneUp: "directorTimeline.presetCraneUpLabel",
  craneDown: "directorTimeline.presetCraneDownLabel",
  orbit: "directorTimeline.presetOrbitLabel",
  follow: "directorTimeline.presetFollowLabel",
};
const PRESET_DESCRIPTION_KEYS: Record<CameraPresetId, Parameters<typeof translate>[0]> = {
  fixed: "directorTimeline.presetFixedDescription",
  dollyIn: "directorTimeline.presetDollyInDescription",
  dollyOut: "directorTimeline.presetDollyOutDescription",
  panLeft: "directorTimeline.presetPanLeftDescription",
  panRight: "directorTimeline.presetPanRightDescription",
  tiltUp: "directorTimeline.presetTiltUpDescription",
  tiltDown: "directorTimeline.presetTiltDownDescription",
  truckLeft: "directorTimeline.presetTruckLeftDescription",
  truckRight: "directorTimeline.presetTruckRightDescription",
  craneUp: "directorTimeline.presetCraneUpDescription",
  craneDown: "directorTimeline.presetCraneDownDescription",
  orbit: "directorTimeline.presetOrbitDescription",
  follow: "directorTimeline.presetFollowDescription",
};
type Selection = { id: string; time: number };
export type DirectorTimelineProps = {
  scene: DirectorScene;
  t: number;
  selectedId: string;
  selectedKey?: Selection;
  pending: PendingPoses;
  playing: boolean;
  toggle: () => void;
  setTime: (time: number) => void;
  setDuration: (duration: number) => void;
  recordKey: (id: string) => void;
  select: (id: string) => void;
  selectKey: (key?: Selection) => void;
  change: (id: string, from: number, to: number, ease?: "linear" | "smooth") => void;
  deleteSelectedKey: () => void;
  write: (scene: DirectorScene) => void;
  move: DirectorCameraMove;
};

export function DirectorTimeline(props: DirectorTimelineProps) {
  if (props.move.config) return <CameraMoveTimeline move={props.move} scene={props.scene} />;
  return <DirectorTimelineEditor {...props} />;
}

function DirectorTimelineEditor({
  scene,
  t,
  selectedId,
  selectedKey,
  pending,
  playing,
  toggle,
  setTime,
  setDuration,
  recordKey,
  select,
  selectKey,
  change,
  deleteSelectedKey,
  write,
  move,
}: DirectorTimelineProps) {
  const locale = useLocale();
  const [notice, notify] = useState<{ text: string }>();
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(undefined), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  const stop = useRef<() => void>(() => {});
  useEffect(() => () => stop.current(), []);
  function track(
    event: React.PointerEvent,
    move: (event: PointerEvent) => void,
    finish?: () => void,
    cancel?: () => void,
  ) {
    stop.current();
    const pointer = event.pointerId;
    function cleanup() {
      window.removeEventListener("pointermove", drag);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", abort);
      window.removeEventListener("blur", reset);
      stop.current = () => {};
    }
    function drag(event: PointerEvent) {
      if (event.pointerId === pointer) move(event);
    }
    function up(event: PointerEvent) {
      if (event.pointerId !== pointer) return;
      cleanup();
      finish?.();
    }
    function reset() {
      cleanup();
      cancel?.();
    }
    function abort(event: PointerEvent) {
      if (event.pointerId === pointer) reset();
    }
    window.addEventListener("pointermove", drag);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", abort);
    window.addEventListener("blur", reset);
    stop.current = reset;
  }
  const [presetId, setPresetId] = useState<CameraPresetId>("dollyIn");
  const preset = requirePresent(
    CAMERA_PRESETS.find((p) => p.id === presetId),
    "CAMERA_PRESETS.find((p) => p.id === presetId)",
  );
  const [strength, setStrength] = useState(preset.defaultStrength);
  const lanesRef = useRef<HTMLDivElement>(null);

  const isCamera = !!selectedId && scene.cameras.some((c) => c.id === selectedId);
  const keyable = isCamera || (!!selectedId && scene.characters.some((c) => c.id === selectedId));
  const rows = [
    ...scene.cameras.map((item) => ({ item, icon: <Video className="dt-small-icon" /> })),
    ...scene.characters.map((item) => ({ item, icon: <UserRound className="dt-small-icon" /> })),
  ];
  const pct = (time: number) => `${(time / scene.duration) * 100}%`;

  const timeAt = (clientX: number) => {
    const rect = lanesRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * scene.duration;
  };

  const scrub = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    selectKey(undefined);
    setTime(timeAt(event.clientX));
    const move = (e: PointerEvent) => setTime(timeAt(e.clientX));
    track(event, move);
  };

  const grabKey = (event: React.PointerEvent, id: string, keyTime: number) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    selectKey({ id, time: keyTime });
    setTime(keyTime);
    let target = keyTime;
    const element = event.currentTarget as HTMLElement;
    const move = (e: PointerEvent) => {
      target = Math.round(timeAt(e.clientX) * 100) / 100;
      element.style.left = pct(target);
    };
    const up = () => {
      if (Math.abs(target - keyTime) >= 0.01) {
        change(id, keyTime, target);
        selectKey({ id, time: target });
        setTime(target);
      }
    };
    track(event, move, up, () => {
      element.style.left = pct(keyTime);
    });
  };

  const runPreset = () => {
    if (!isCamera || !selectedId) return;
    const { scene: next, warning } = applyPreset(
      scene,
      selectedId,
      presetId,
      preset.unit ? strength : undefined,
    );
    write(next);
    const localizedWarning = warning?.startsWith("没有可跟随的人物")
      ? translate("directorTimeline.followNoCharacter", locale)
      : warning?.includes("还没有走位关键帧")
        ? translate("directorTimeline.followNoKeys", locale).replace(
            "{name}",
            warning.slice(1, warning.indexOf("」")),
          )
        : warning;
    notify({
      text:
        localizedWarning ??
        translate("directorTimeline.presetApplied", locale).replace(
          "{preset}",
          translate(PRESET_LABEL_KEYS[preset.id], locale),
        ),
    });
  };

  return (
    <section className="dt-timeline" aria-label={translate("directorTimeline.title", locale)}>
      <div className="dt-bar">
        <IconButton
          title={
            playing
              ? translate("directorTimeline.pause", locale)
              : translate("directorTimeline.play", locale)
          }
          onClick={() => toggle()}
        >
          {playing ? <Pause className="dt-icon" /> : <Play className="dt-icon" />}
        </IconButton>
        <IconButton
          title={translate("directorTimeline.backStart", locale)}
          onClick={() => setTime(0)}
        >
          <SkipBack className="dt-icon" />
        </IconButton>
        <button
          type="button"
          className="dt-action"
          disabled={scene.cameras.length < 2}
          title={
            scene.cameras.length < 2
              ? translate("directorTimeline.needTwoCameras", locale)
              : translate("directorTimeline.previewAB", locale)
          }
          onClick={() => {
            if (playing) toggle();
            move.enter();
          }}
        >
          {translate("directorTimeline.abMove", locale)}
        </button>
        <span className="dt-clock">
          {translate("directorTimeline.clock", locale)
            .replace("{frame}", String(Math.round(t * 24)))
            .replace("{current}", t.toFixed(2))
            .replace("{duration}", scene.duration.toFixed(1))}
        </span>
        <label className="dt-label">
          {translate("directorTimeline.duration", locale)}
          <select
            aria-label={translate("directorTimeline.duration", locale)}
            className={FIELD_CLASS}
            value={scene.duration}
            onChange={(event) => setDuration(Number(event.target.value))}
          >
            {DURATIONS.map((d) => (
              <option key={d} value={d}>
                {translate("directorTimeline.seconds", locale).replace("{value}", String(d))}
              </option>
            ))}
          </select>
        </label>
        <Divider />
        <button
          type="button"
          disabled={!keyable}
          title={
            keyable
              ? translate("directorTimeline.recordHint", locale)
              : translate("directorTimeline.selectKeyable", locale)
          }
          onClick={() => selectedId && recordKey(selectedId)}
          className="dt-action"
        >
          <Diamond className="dt-small-icon" />
          {translate("directorTimeline.recordKey", locale)}
        </button>
        <Divider />
        <select
          className={FIELD_CLASS}
          aria-label={translate("directorTimeline.preset", locale)}
          value={presetId}
          disabled={!isCamera}
          title={
            isCamera
              ? translate(PRESET_DESCRIPTION_KEYS[preset.id], locale)
              : translate("directorTimeline.selectCamera", locale)
          }
          onChange={(event) => {
            const next = requirePresent(
              CAMERA_PRESETS.find((p) => p.id === event.target.value),
              "CAMERA_PRESETS.find((p) => p.id === event.target.value)",
            );
            setPresetId(next.id);
            setStrength(next.defaultStrength);
          }}
        >
          {CAMERA_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {translate("directorTimeline.movePrefix", locale)}
              {translate(PRESET_LABEL_KEYS[p.id], locale)}
            </option>
          ))}
        </select>
        {preset.unit && (
          <label className="dt-label">
            <input
              aria-label={translate("directorTimeline.strength", locale)}
              type="number"
              className={cn(FIELD_CLASS, "dt-strength")}
              disabled={!isCamera}
              min={preset.min}
              max={preset.max}
              step={preset.step}
              value={strength}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (Number.isFinite(value))
                  setStrength(Math.min(preset.max, Math.max(preset.min, value)));
              }}
            />
            {preset.unit}
          </label>
        )}
        <button type="button" disabled={!isCamera} onClick={runPreset} className="dt-action">
          {translate("directorTimeline.apply", locale)}
        </button>
        {selectedKey && (
          <button
            type="button"
            title={translate("directorTimeline.deleteKeyHint", locale)}
            onClick={() => deleteSelectedKey()}
            className="dt-delete"
          >
            <Trash2 className="dt-small-icon" />
            {translate("directorTimeline.deleteKey", locale)}
          </button>
        )}
      </div>

      <div className="dt-body">
        <div className="dt-row-names">
          <div style={{ height: RULER }} />
          {rows.map(({ item, icon }) => (
            <button
              key={item.id}
              type="button"
              onClick={() => select(item.id)}
              className={cn("dt-name", selectedId === item.id && "dt-selected")}
              style={{ height: ROW }}
            >
              {icon}
              <span className="dt-truncate">{item.name}</span>
            </button>
          ))}
        </div>
        <div ref={lanesRef} className="dt-lanes" onPointerDown={scrub}>
          <div className="dt-ruler" style={{ height: RULER }}>
            {Array.from({ length: Math.floor(scene.duration) + 1 }, (_, second) => second).map(
              (s) => (
                <span key={s} className="dt-tick" style={{ left: pct(s) }}>
                  {translate("directorTimeline.seconds", locale).replace("{value}", String(s))}
                </span>
              ),
            )}
          </div>
          {rows.map(({ item }) => (
            <div
              key={item.id}
              className={cn("dt-row", selectedId === item.id && "dt-active")}
              style={{ height: ROW }}
            >
              {item.keys.map((key, index) => {
                const chosen =
                  selectedKey?.id === item.id && Math.abs(selectedKey.time - key.t) < 0.005;
                const occurrence = item.keys
                  .slice(0, index)
                  .filter((frame) => frame.t === key.t).length;
                return (
                  <button
                    key={`${key.t}:${occurrence}`}
                    type="button"
                    onClick={(event) => {
                      if (event.detail === 0) {
                        selectKey({ id: item.id, time: key.t });
                        setTime(key.t);
                      }
                    }}
                    aria-label={translate("directorTimeline.keyAt", locale)
                      .replace("{name}", item.name)
                      .replace("{time}", String(key.t))}
                    title={translate("directorTimeline.keyTitle", locale)
                      .replace("{time}", key.t.toFixed(2))
                      .replace(
                        "{ease}",
                        key.ease === "linear"
                          ? translate("directorTimeline.linear", locale)
                          : translate("directorTimeline.smooth", locale),
                      )}
                    onPointerDown={(event) => grabKey(event, item.id, key.t)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      const first = item.keys.find((frame) => sameDirectorKeyTime(frame.t, key.t));
                      change(item.id, key.t, key.t, first?.ease === "linear" ? "smooth" : "linear");
                    }}
                    className={cn(
                      "dt-key",
                      chosen ? "dt-chosen" : "dt-smooth",
                      key.ease === "linear" && !chosen && "dt-linear",
                    )}
                    style={{ left: pct(key.t) }}
                  />
                );
              })}
              {(pending.characters.has(item.id) || pending.cameras.has(item.id)) && (
                <span
                  title={translate("directorTimeline.pending", locale)}
                  className="dt-pending"
                  style={{ left: pct(t) }}
                />
              )}
            </div>
          ))}
          <div className="dt-head" style={{ left: pct(t) }}>
            <span className="dt-knob" />
          </div>
          {rows.every(({ item }) => item.keys.length === 0) && (
            <p className="dt-empty">{translate("directorTimeline.emptyHint", locale)}</p>
          )}
        </div>
      </div>
      {notice && <output className="dt-notice">{notice.text}</output>}
    </section>
  );
}

function CameraMoveTimeline({ move, scene }: { move: DirectorCameraMove; scene: DirectorScene }) {
  const locale = useLocale();
  const config = move.config;
  if (!config) return null;
  const picker = (key: "from" | "to") => {
    const other = config[key === "from" ? "to" : "from"];
    return (
      <label className="dt-label">
        {key === "from"
          ? translate("directorTimeline.cameraA", locale)
          : translate("directorTimeline.cameraB", locale)}
        <select
          className={FIELD_CLASS}
          aria-label={
            key === "from"
              ? translate("directorTimeline.cameraA", locale)
              : translate("directorTimeline.cameraB", locale)
          }
          value={scene.cameras.some(({ id }) => id === config[key]) ? config[key] : ""}
          onChange={(event) => move.change({ ...config, [key]: event.target.value })}
        >
          <option disabled value="">
            {translate("directorTimeline.choose", locale)}
          </option>
          {scene.cameras.map((camera) => (
            <option key={camera.id} value={camera.id} disabled={camera.id === other}>
              {camera.name}
            </option>
          ))}
        </select>
      </label>
    );
  };
  return (
    <section className="dt-timeline" aria-label={translate("directorTimeline.title", locale)}>
      <div className="dt-bar">
        <button type="button" className="dt-action" onClick={() => move.change(null)}>
          {translate("directorTimeline.originalTrack", locale)}
        </button>
        <button type="button" className="dt-action" aria-pressed="true">
          {translate("directorTimeline.abMove", locale)}
        </button>
        <Divider />
        {picker("from")}
        <IconButton
          title={translate("directorTimeline.swapAB", locale)}
          onClick={() => move.change({ ...config, from: config.to, to: config.from })}
        >
          <ArrowRightLeft className="dt-small-icon" />
        </IconButton>
        {picker("to")}
        <label className="dt-label">
          {translate("directorTimeline.duration", locale)}
          <select
            className={FIELD_CLASS}
            aria-label={translate("directorTimeline.moveDuration", locale)}
            value={config.duration}
            onChange={(event) => move.change({ ...config, duration: Number(event.target.value) })}
          >
            {DURATIONS.map((duration) => (
              <option key={duration} value={duration}>
                {translate("directorTimeline.seconds", locale).replace("{value}", String(duration))}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="dt-body dt-move-body">
        {move.shot ? (
          <>
            <IconButton
              title={
                move.playing
                  ? translate("directorTimeline.pauseMove", locale)
                  : translate("directorTimeline.playMove", locale)
              }
              onClick={move.toggle}
            >
              {move.playing ? <Pause className="dt-icon" /> : <Play className="dt-icon" />}
            </IconButton>
            <IconButton
              title={translate("directorTimeline.backMoveStart", locale)}
              onClick={() => move.seek(0)}
            >
              <SkipBack className="dt-icon" />
            </IconButton>
            <span className="dt-clock">{translate("directorTimeline.cameraALabel", locale)}</span>
            <input
              type="range"
              aria-label={translate("directorTimeline.movePosition", locale)}
              min={0}
              max={move.last}
              value={move.frame}
              onChange={(event) => move.seek(Number(event.target.value))}
            />
            <span className="dt-clock">{translate("directorTimeline.cameraBLabel", locale)}</span>
            <span className="dt-clock">
              {translate("directorTimeline.clock", locale)
                .replace("{frame}", String(move.frame))
                .replace("{current}", (move.frame / DIRECTOR_FPS).toFixed(2))
                .replace("{duration}", config.duration.toFixed(1))}
            </span>
          </>
        ) : (
          <p role="status">{translate("directorTimeline.needTwoPreview", locale)}</p>
        )}
      </div>
    </section>
  );
}

function IconButton({
  title,
  onClick,
  children,
}: {
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button type="button" title={title} onClick={onClick} className="dt-icon-button">
      {children}
    </button>
  );
}

function Divider() {
  return <span className="dt-rule" />;
}
