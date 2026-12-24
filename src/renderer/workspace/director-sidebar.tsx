import { type DirectorScene, directorAspects } from "@link-studio/core";
import {
  Box,
  ChevronDown,
  Eye,
  EyeOff,
  Layers,
  SlidersHorizontal,
  Users,
  Video,
  X,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { t, useLocale } from "../i18n";
import { PROP_PRESETS } from "./director-prop-presets";
import type { CameraPose, CharacterPose } from "./director-sample";
import "./director-sidebar.css";

type DirectorCharacter = DirectorScene["characters"][number];
type DirectorProp = DirectorScene["props"][number];
type DirectorCamera = DirectorScene["cameras"][number];
type PoseId = DirectorCharacter["pose"];
type FigureModel = NonNullable<DirectorCharacter["model"]>;
type PropShape = DirectorProp["shape"];
type DirectorAspect = DirectorCamera["aspect"];
type DirectorAddKind = "character" | "camera" | "prop";
export type ObjectPatch = Partial<
  Pick<DirectorCharacter, "name" | "model" | "pose" | "color" | "scale" | "hidden"> &
    Pick<DirectorProp, "shape" | "w" | "h" | "d"> &
    Pick<DirectorCamera, "aspect" | "lookAt"> &
    CameraPose
>;
type SidebarProps = {
  scene: DirectorScene;
  selectedId: string;
  pending: boolean;
  t: number;
  pose: CharacterPose | CameraPose | undefined;
  select: (id: string) => void;
  removeObject: (id: string) => void;
  updateObject: (id: string, patch: ObjectPatch) => void;
  commitTransform: (
    id: string,
    patch: Partial<CameraPose> & Partial<Pick<DirectorProp, "w" | "h" | "d">>,
  ) => void;
  add: (kind: DirectorAddKind) => void;
};
const PROP_CATEGORIES = ["geometry", "object"] as const;
const cn = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" ");
const POSE_KEYS: Record<PoseId, Parameters<typeof t>[0]> = {
  stand: "directorAssets.pose.stand",
  walk: "directorAssets.pose.walk",
  run: "directorAssets.pose.run",
  sit: "directorAssets.pose.sit",
  crouch: "directorAssets.pose.crouch",
  point: "directorAssets.pose.point",
  armsCrossed: "directorAssets.pose.armsCrossed",
  wave: "directorAssets.pose.wave",
  talk: "directorAssets.pose.talk",
  raiseHand: "directorAssets.pose.raiseHand",
  lookBack: "directorAssets.pose.lookBack",
  lying: "directorAssets.pose.lying",
};
const PROP_LABEL_KEYS: Record<PropShape, Parameters<typeof t>[0]> = {
  box: "directorAssets.prop.box",
  cylinder: "directorAssets.prop.cylinder",
  sphere: "directorAssets.prop.sphere",
  plane: "directorAssets.prop.plane",
  table: "directorAssets.prop.table",
  chair: "directorAssets.prop.chair",
  sofa: "directorAssets.prop.sofa",
  bed: "directorAssets.prop.bed",
  cabinet: "directorAssets.prop.cabinet",
  door: "directorAssets.prop.door",
  wall: "directorAssets.prop.wall",
  stairs: "directorAssets.prop.stairs",
  car: "directorAssets.prop.car",
  tree: "directorAssets.prop.tree",
};
const LENSES = [24, 35, 50, 85, 135].map((mm) => ({
  mm,
  fov: Math.round(((2 * Math.atan(12 / mm)) / Math.PI) * 180 * 10) / 10,
}));

const FIELD_CLASS = "ds-field";

export function DirectorSidebar(props: SidebarProps) {
  const locale = useLocale();
  const [tab, setTab] = useState<"layers" | "props">("layers");
  const { selectedId } = props;

  const [seen, setSeen] = useState(selectedId);
  if (selectedId !== seen) {
    setSeen(selectedId);
    if (selectedId) setTab("props");
  }

  return (
    <aside className="ds-sidebar" aria-label={t("directorAssets.sidebar.title", locale)}>
      <div className="ds-tabs">
        <TabButton active={tab === "layers"} onClick={() => setTab("layers")}>
          <Layers className="ds-icon" />
          {t("directorAssets.sidebar.layers", locale)}
        </TabButton>
        <TabButton active={tab === "props"} onClick={() => setTab("props")}>
          <SlidersHorizontal className="ds-icon" />
          {t("directorAssets.sidebar.properties", locale)}
        </TabButton>
      </div>
      <div className="ds-scroll">
        {tab === "layers" ? <LayerList {...props} /> : <Properties {...props} />}
      </div>
      <AddBar {...props} />
    </aside>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" onClick={onClick} className={cn("ds-tab", active && "ds-active")}>
      {children}
    </button>
  );
}

function AddBar({ scene, add }: SidebarProps) {
  const counts = {
    character: scene.characters.length,
    prop: scene.props.length,
    camera: scene.cameras.length,
  };
  const limits = { character: 8, prop: 30, camera: 6 };
  const locale = useLocale();
  const button = (kind: DirectorAddKind, label: string) => {
    const allowed = counts[kind] < limits[kind];
    return (
      <button
        type="button"
        disabled={!allowed}
        title={
          allowed
            ? undefined
            : t("directorAssets.sidebar.limit", locale)
                .replace("{count}", String(limits[kind]))
                .replace("{label}", label)
        }
        onClick={() => add(kind)}
        className="ds-add"
      >
        + {label}
      </button>
    );
  };
  return (
    <div className="ds-addbar">
      {button("character", t("directorAssets.sidebar.character", locale))}
      {button("prop", t("directorAssets.sidebar.prop", locale))}
      {button("camera", t("directorAssets.sidebar.camera", locale))}
    </div>
  );
}

function LayerList({ scene, selectedId, select, updateObject, removeObject }: SidebarProps) {
  const locale = useLocale();
  const group = (
    title: string,
    icon: ReactNode,
    items: (DirectorCharacter | DirectorProp | DirectorCamera)[],
    swatch: (item: DirectorCharacter | DirectorProp | DirectorCamera) => string,
  ) => (
    <div className="ds-group">
      <div className="ds-group-name">
        <ChevronDown className="ds-icon" />
        {icon}
        {title} ({items.length})
      </div>
      {items.map((item) => {
        const keys = "keys" in item ? item.keys.length : 0;
        const hidden = "hidden" in item && item.hidden;
        return (
          // biome-ignore lint/a11y/useSemanticElements: This keyboard-selectable row also contains separate visibility and delete buttons.
          <div
            key={item.id}
            role="button"
            tabIndex={0}
            onClick={() => select(item.id)}
            onKeyDown={(event) => {
              if (
                event.target === event.currentTarget &&
                (event.key === "Enter" || event.key === " ")
              ) {
                event.preventDefault();
                select(item.id);
              }
            }}
            className={cn("ds-item", selectedId === item.id && "ds-active", hidden && "ds-dim")}
          >
            <span className="ds-swatch" style={{ background: swatch(item) }} />
            <span className="ds-name">{item.name}</span>
            {keys > 0 && (
              <span className="ds-count">
                {t("directorAssets.sidebar.frames", locale).replace("{count}", String(keys))}
              </span>
            )}
            <span className="ds-actions">
              {!("fov" in item) && (
                <RowAction
                  title={
                    hidden
                      ? t("directorAssets.sidebar.show", locale)
                      : t("directorAssets.sidebar.hide", locale)
                  }
                  onClick={() => updateObject(item.id, { hidden: !hidden })}
                >
                  {hidden ? <EyeOff className="ds-icon" /> : <Eye className="ds-icon" />}
                </RowAction>
              )}
              <RowAction
                title={t("directorAssets.common.delete", locale)}
                onClick={() => removeObject(item.id)}
              >
                <X className="ds-icon" />
              </RowAction>
            </span>
          </div>
        );
      })}
    </div>
  );
  return (
    <>
      {group(
        t("directorAssets.sidebar.character", locale),
        <Users className="ds-icon" />,
        scene.characters,
        (item) => ("color" in item ? item.color : ""),
      )}
      {group(
        t("directorAssets.sidebar.prop", locale),
        <Box className="ds-icon" />,
        scene.props,
        () => "var(--muted-foreground)",
      )}
      {group(
        t("directorAssets.sidebar.camera", locale),
        <Video className="ds-icon" />,
        scene.cameras,
        (item) =>
          item.id === scene.activeCameraId ? "var(--foreground)" : "var(--muted-foreground)",
      )}
    </>
  );
}

function RowAction({
  title,
  onClick,
  children,
}: {
  title: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className="ds-action"
    >
      {children}
    </button>
  );
}

function Properties({
  scene,
  selectedId,
  pose,
  pending,
  t: time,
  updateObject,
  commitTransform,
}: SidebarProps) {
  const locale = useLocale();
  if (!selectedId) {
    return <p className="ds-empty">{t("directorAssets.sidebar.selectObjectHint", locale)}</p>;
  }
  const character = scene.characters.find((c) => c.id === selectedId);
  const prop = scene.props.find((p) => p.id === selectedId);
  const camera = scene.cameras.find((c) => c.id === selectedId);
  const update = (patch: ObjectPatch) => updateObject(selectedId, patch);
  const item = character ?? prop ?? camera;
  if (!item) return null;

  const keyHint = (keys: number) => (
    <p className={cn("ds-hint", pending ? "ds-running" : "ds-dim")}>
      {keys > 0
        ? pending
          ? t("directorAssets.sidebar.pendingKeyHint", locale).replace("{time}", time.toFixed(2))
          : t("directorAssets.sidebar.existingKeysHint", locale)
              .replace("{count}", String(keys))
              .replace("{time}", time.toFixed(2))
        : t("directorAssets.sidebar.noKeysHint", locale)}
    </p>
  );

  return (
    <div className="ds-properties">
      <Row label={t("directorAssets.sidebar.name", locale)}>
        <TextField
          key={item.id}
          value={item.name}
          onCommit={(name) => update({ name: name.slice(0, 20) })}
        />
      </Row>
      {character && (
        <>
          <Row label={t("directorAssets.sidebar.model", locale)}>
            <select
              className={FIELD_CLASS}
              value={character.model ?? "male"}
              onChange={(event) => update({ model: event.target.value as FigureModel })}
            >
              {(["male", "female"] as FigureModel[]).map((model) => (
                <option key={model} value={model}>
                  {t(
                    model === "male"
                      ? "directorAssets.figure.male"
                      : "directorAssets.figure.female",
                    locale,
                  )}
                </option>
              ))}
            </select>
          </Row>
          <Row label={t("directorAssets.sidebar.pose", locale)}>
            <select
              className={FIELD_CLASS}
              value={character.pose}
              onChange={(event) => update({ pose: event.target.value as PoseId })}
            >
              {(Object.keys(POSE_KEYS) as PoseId[]).map((id) => (
                <option key={id} value={id}>
                  {t(POSE_KEYS[id], locale)}
                </option>
              ))}
            </select>
          </Row>
          <Row label={t("directorAssets.sidebar.color", locale)}>
            <input
              type="color"
              value={character.color}
              onChange={(event) => update({ color: event.target.value })}
              className="ds-color"
            />
          </Row>
          <NumberRow
            label={t("directorAssets.sidebar.positionX", locale)}
            unit="m"
            step={0.05}
            value={(pose as CharacterPose).x}
            onCommit={(x) => commitTransform(item.id, { x })}
          />
          <NumberRow
            label={t("directorAssets.sidebar.positionZ", locale)}
            unit="m"
            step={0.05}
            value={(pose as CharacterPose).z}
            onCommit={(z) => commitTransform(item.id, { z })}
          />
          <NumberRow
            label={t("directorAssets.sidebar.facing", locale)}
            unit="°"
            step={1}
            value={(pose as CharacterPose).yaw}
            onCommit={(yaw) => commitTransform(item.id, { yaw })}
          />
          <NumberRow
            label={t("directorAssets.sidebar.scale", locale)}
            step={0.05}
            min={0.8}
            max={1.2}
            value={character.scale}
            onCommit={(scale) => update({ scale })}
          />
          <p className="ds-note">{t("directorAssets.sidebar.poseNote", locale)}</p>
          {keyHint(character.keys.length)}
        </>
      )}
      {prop && (
        <>
          <Row label={t("directorAssets.sidebar.shape", locale)}>
            <select
              className={FIELD_CLASS}
              value={prop.shape}
              onChange={(event) => update({ shape: event.target.value as PropShape })}
            >
              {PROP_CATEGORIES.map((category) => (
                <optgroup
                  key={category}
                  label={t(
                    category === "geometry"
                      ? "directorAssets.assets.geometry"
                      : "directorAssets.assets.objects",
                    locale,
                  )}
                >
                  {(Object.keys(PROP_PRESETS) as PropShape[])
                    .filter((shape) => PROP_PRESETS[shape].category === category)
                    .map((shape) => (
                      <option key={shape} value={shape}>
                        {t(PROP_LABEL_KEYS[shape], locale)}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </Row>
          <NumberRow
            label={t("directorAssets.sidebar.positionX", locale)}
            unit="m"
            step={0.05}
            value={prop.x}
            onCommit={(x) => commitTransform(prop.id, { x })}
          />
          <NumberRow
            label={t("directorAssets.sidebar.positionZ", locale)}
            unit="m"
            step={0.05}
            value={prop.z}
            onCommit={(z) => commitTransform(prop.id, { z })}
          />
          <NumberRow
            label={t("directorAssets.sidebar.rotation", locale)}
            unit="°"
            step={1}
            value={prop.yaw}
            onCommit={(yaw) => commitTransform(prop.id, { yaw })}
          />
          <NumberRow
            label={t("directorAssets.sidebar.width", locale)}
            unit="m"
            step={0.1}
            min={0.05}
            max={20}
            value={prop.w}
            onCommit={(w) => commitTransform(prop.id, { w })}
          />
          <NumberRow
            label={t("directorAssets.sidebar.height", locale)}
            unit="m"
            step={0.1}
            min={0.05}
            max={10}
            value={prop.h}
            onCommit={(h) => commitTransform(prop.id, { h })}
          />
          <NumberRow
            label={t("directorAssets.sidebar.depth", locale)}
            unit="m"
            step={0.1}
            min={0.02}
            max={20}
            value={prop.d}
            onCommit={(d) => commitTransform(prop.id, { d })}
          />
          <p className="ds-note ds-space">{t("directorAssets.sidebar.propNote", locale)}</p>
        </>
      )}
      {camera && (
        <>
          <Row label={t("directorAssets.sidebar.aspect", locale)}>
            <select
              className={FIELD_CLASS}
              value={camera.aspect}
              onChange={(event) => update({ aspect: event.target.value as DirectorAspect })}
            >
              {directorAspects.map((aspect) => (
                <option key={aspect} value={aspect}>
                  {aspect}
                </option>
              ))}
            </select>
          </Row>
          <Row label={t("directorAssets.sidebar.focalLength", locale)}>
            <select
              className={FIELD_CLASS}
              value=""
              onChange={(event) => {
                const fov = Number(event.target.value);
                if (fov) commitTransform(camera.id, { fov });
              }}
            >
              <option value="">{t("directorAssets.sidebar.chooseLens", locale)}</option>
              {LENSES.map((lens) => (
                <option key={lens.mm} value={lens.fov}>
                  {t("directorAssets.sidebar.lensOption", locale)
                    .replace("{mm}", String(lens.mm))
                    .replace("{fov}", String(lens.fov))}
                </option>
              ))}
            </select>
          </Row>
          <Row label={t("directorAssets.sidebar.lookAt", locale)}>
            <select
              className={FIELD_CLASS}
              value={camera.lookAt ?? ""}
              onChange={(event) => update({ lookAt: event.target.value || undefined })}
            >
              <option value="">{t("directorAssets.sidebar.none", locale)}</option>
              {scene.characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Row>
          <NumberRow
            label={t("directorAssets.sidebar.fov", locale)}
            unit="°"
            step={1}
            min={10}
            max={120}
            value={(pose as CameraPose).fov}
            onCommit={(fov) => commitTransform(camera.id, { fov })}
          />
          <NumberRow
            label={t("directorAssets.sidebar.positionX", locale)}
            unit="m"
            step={0.05}
            value={(pose as CameraPose).x}
            onCommit={(x) => commitTransform(camera.id, { x })}
          />
          <NumberRow
            label={t("directorAssets.sidebar.cameraHeight", locale)}
            unit="m"
            step={0.05}
            min={0.1}
            value={(pose as CameraPose).y}
            onCommit={(y) => commitTransform(camera.id, { y })}
          />
          <NumberRow
            label={t("directorAssets.sidebar.positionZ", locale)}
            unit="m"
            step={0.05}
            value={(pose as CameraPose).z}
            onCommit={(z) => commitTransform(camera.id, { z })}
          />
          <NumberRow
            label={t("directorAssets.sidebar.yaw", locale)}
            unit="°"
            step={1}
            value={(pose as CameraPose).yaw}
            onCommit={(yaw) => commitTransform(camera.id, { yaw })}
          />
          <NumberRow
            label={t("directorAssets.sidebar.pitch", locale)}
            unit="°"
            step={1}
            min={-85}
            max={85}
            value={(pose as CameraPose).pitch}
            onCommit={(pitch) => commitTransform(camera.id, { pitch })}
          />
          {keyHint(camera.keys.length)}
        </>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: Every Row wraps one labelable input or select supplied by its caller.
    <label className="ds-fieldrow">
      <span className="ds-dim">{label}</span>
      {children}
    </label>
  );
}

function TextField({ value, onCommit }: { value: string; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const next = draft?.trim();
    setDraft(null);
    if (next && next !== value) onCommit(next);
  };
  return (
    <input
      className={FIELD_CLASS}
      value={draft ?? value}
      maxLength={20}
      onFocus={() => setDraft(value)}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => event.key === "Enter" && (event.target as HTMLInputElement).blur()}
    />
  );
}

function NumberRow({
  label,
  value,
  unit,
  step,
  min,
  max,
  onCommit,
}: {
  label: string;
  value: number;
  unit?: string;
  step: number;
  min?: number;
  max?: number;
  onCommit: (value: number) => void;
}) {
  const decimals = step < 0.1 ? 2 : step < 1 ? 1 : 0;
  const shown = value.toFixed(decimals);
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const parsed = Number(draft);
    setDraft(null);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, parsed));
    if (clamped.toFixed(decimals) !== shown) onCommit(clamped);
  };
  return (
    <Row label={label}>
      <span className="ds-unitrow">
        <input
          aria-label={label}
          type="number"
          inputMode="decimal"
          step={step}
          min={min}
          max={max}
          className={cn(FIELD_CLASS, "ds-number")}
          value={draft ?? shown}
          onFocus={() => setDraft(shown)}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => event.key === "Enter" && (event.target as HTMLInputElement).blur()}
        />
        {unit && <span className="ds-unit">{unit}</span>}
      </span>
    </Row>
  );
}
