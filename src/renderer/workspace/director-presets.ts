import type { DirectorCamera, DirectorScene } from "@link-studio/core";
import { requirePresent } from "@link-studio/core";
import { t } from "../i18n";
import type { CameraPose } from "./director-sample";

type CameraKey = DirectorCamera["keys"][number];

const roundKeyTime = (time: number) => Math.round(Math.max(time, 0) * 100) / 100;

import { forwardOf, lookAngles, rightOf, sampleCamera, sampleCharacter } from "./director-sample";

const TARGET_HEIGHT = 1.3;

export type CameraPresetId =
  | "fixed"
  | "dollyIn"
  | "dollyOut"
  | "panLeft"
  | "panRight"
  | "tiltUp"
  | "tiltDown"
  | "truckLeft"
  | "truckRight"
  | "craneUp"
  | "craneDown"
  | "orbit"
  | "follow";

export type CameraPreset = {
  id: CameraPresetId;
  label: string;
  description: string;
  unit: "" | "%" | "°" | "m";
  defaultStrength: number;
  min: number;
  max: number;
  step: number;
};

export const CAMERA_PRESETS: readonly CameraPreset[] = [
  {
    id: "fixed",
    get label() {
      return t("directorAssets.presets.fixedLabel");
    },
    get description() {
      return t("directorAssets.presets.fixedDescription");
    },
    unit: "",
    defaultStrength: 0,
    min: 0,
    max: 0,
    step: 1,
  },
  {
    id: "dollyIn",
    get label() {
      return t("directorAssets.presets.dollyInLabel");
    },
    get description() {
      return t("directorAssets.presets.dollyInDescription");
    },
    unit: "%",
    defaultStrength: 40,
    min: 10,
    max: 80,
    step: 5,
  },
  {
    id: "dollyOut",
    get label() {
      return t("directorAssets.presets.dollyOutLabel");
    },
    get description() {
      return t("directorAssets.presets.dollyOutDescription");
    },
    unit: "%",
    defaultStrength: 40,
    min: 10,
    max: 150,
    step: 5,
  },
  {
    id: "panLeft",
    get label() {
      return t("directorAssets.presets.panLeftLabel");
    },
    get description() {
      return t("directorAssets.presets.panLeftDescription");
    },
    unit: "°",
    defaultStrength: 30,
    min: 5,
    max: 90,
    step: 5,
  },
  {
    id: "panRight",
    get label() {
      return t("directorAssets.presets.panRightLabel");
    },
    get description() {
      return t("directorAssets.presets.panRightDescription");
    },
    unit: "°",
    defaultStrength: 30,
    min: 5,
    max: 90,
    step: 5,
  },
  {
    id: "tiltUp",
    get label() {
      return t("directorAssets.presets.tiltUpLabel");
    },
    get description() {
      return t("directorAssets.presets.tiltUpDescription");
    },
    unit: "°",
    defaultStrength: 15,
    min: 5,
    max: 60,
    step: 5,
  },
  {
    id: "tiltDown",
    get label() {
      return t("directorAssets.presets.tiltDownLabel");
    },
    get description() {
      return t("directorAssets.presets.tiltDownDescription");
    },
    unit: "°",
    defaultStrength: 15,
    min: 5,
    max: 60,
    step: 5,
  },
  {
    id: "truckLeft",
    get label() {
      return t("directorAssets.presets.truckLeftLabel");
    },
    get description() {
      return t("directorAssets.presets.truckLeftDescription");
    },
    unit: "m",
    defaultStrength: 2,
    min: 0.5,
    max: 6,
    step: 0.5,
  },
  {
    id: "truckRight",
    get label() {
      return t("directorAssets.presets.truckRightLabel");
    },
    get description() {
      return t("directorAssets.presets.truckRightDescription");
    },
    unit: "m",
    defaultStrength: 2,
    min: 0.5,
    max: 6,
    step: 0.5,
  },
  {
    id: "craneUp",
    get label() {
      return t("directorAssets.presets.craneUpLabel");
    },
    get description() {
      return t("directorAssets.presets.craneUpDescription");
    },
    unit: "m",
    defaultStrength: 1.5,
    min: 0.5,
    max: 5,
    step: 0.5,
  },
  {
    id: "craneDown",
    get label() {
      return t("directorAssets.presets.craneDownLabel");
    },
    get description() {
      return t("directorAssets.presets.craneDownDescription");
    },
    unit: "m",
    defaultStrength: 1.5,
    min: 0.5,
    max: 5,
    step: 0.5,
  },
  {
    id: "orbit",
    get label() {
      return t("directorAssets.presets.orbitLabel");
    },
    get description() {
      return t("directorAssets.presets.orbitDescription");
    },
    unit: "°",
    defaultStrength: 90,
    min: 15,
    max: 360,
    step: 15,
  },
  {
    id: "follow",
    get label() {
      return t("directorAssets.presets.followLabel");
    },
    get description() {
      return t("directorAssets.presets.followDescription");
    },
    unit: "",
    defaultStrength: 0,
    min: 0,
    max: 0,
    step: 1,
  },
];

const BAKE_STEP = 0.5;
const MIN_HEIGHT = 0.2;
const MAX_PITCH = 85;
const FALLBACK_DISTANCE = 4;

type Vec3 = [number, number, number];

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function presetTarget(scene: DirectorScene, camera: DirectorCamera, start: CameraPose) {
  const chest = (id: string) => {
    const character = scene.characters.find((c) => c.id === id);
    if (!character) return undefined;
    const pose = sampleCharacter(character, 0);
    return { character, point: [pose.x, TARGET_HEIGHT * character.scale, pose.z] as Vec3 };
  };
  if (camera.lookAt) {
    const target = chest(camera.lookAt);
    if (target) return target;
  }
  const forward = forwardOf(start);
  const right = rightOf(start);
  const up: Vec3 = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  let best: { depth: number; target: NonNullable<ReturnType<typeof chest>> } | undefined;
  for (const character of scene.characters) {
    const target = requirePresent(chest(character.id), "chest(character.id)");
    const d: Vec3 = [
      target.point[0] - start.x,
      target.point[1] - start.y,
      target.point[2] - start.z,
    ];
    const depth = dot(d, forward);
    if (depth <= 0) continue;
    const off = Math.hypot(dot(d, right), dot(d, up)) / depth;
    if (off < 0.84 && (!best || depth < best.depth)) best = { depth, target };
  }
  if (best) return best.target;
  return {
    character: undefined,
    point: [
      start.x + forward[0] * FALLBACK_DISTANCE,
      start.y + forward[1] * FALLBACK_DISTANCE,
      start.z + forward[2] * FALLBACK_DISTANCE,
    ] as Vec3,
  };
}

const key = (t: number, pose: CameraPose, ease: CameraKey["ease"]): CameraKey => ({
  t: roundKeyTime(t),
  x: pose.x,
  y: pose.y,
  z: pose.z,
  yaw: pose.yaw,
  pitch: pose.pitch,
  fov: pose.fov,
  ease,
});

const clampPitch = (pitch: number) => Math.min(MAX_PITCH, Math.max(-MAX_PITCH, pitch));

function presetKeys(
  scene: DirectorScene,
  camera: DirectorCamera,
  preset: CameraPresetId,
  strength: number,
): { keys: CameraKey[]; warning?: string } {
  const duration = scene.duration;
  const start = sampleCamera(camera, 0);
  const target = presetTarget(scene, camera, start);
  const end: CameraPose = { ...start };
  const bakeTimes = () => {
    const times: number[] = [];
    for (let t = 0; t < duration - 1e-6; t += BAKE_STEP) times.push(t);
    times.push(duration);
    return times;
  };

  switch (preset) {
    case "fixed":
      return { keys: [key(0, start, "smooth")] };
    case "dollyIn":
    case "dollyOut": {
      const p = target.point;
      const distance = Math.hypot(p[0] - start.x, p[1] - start.y, p[2] - start.z);
      const move = ((preset === "dollyIn" ? 1 : -1) * distance * strength) / 100;
      const forward = forwardOf(start);
      end.x += forward[0] * move;
      end.y = Math.max(MIN_HEIGHT, end.y + forward[1] * move);
      end.z += forward[2] * move;
      break;
    }
    case "panLeft":
      end.yaw -= strength;
      break;
    case "panRight":
      end.yaw += strength;
      break;
    case "tiltUp":
      end.pitch = clampPitch(end.pitch + strength);
      break;
    case "tiltDown":
      end.pitch = clampPitch(end.pitch - strength);
      break;
    case "truckLeft":
    case "truckRight": {
      const sign = preset === "truckRight" ? 1 : -1;
      const right = rightOf(start);
      end.x += right[0] * strength * sign;
      end.z += right[2] * strength * sign;
      break;
    }
    case "craneUp":
    case "craneDown": {
      end.y = Math.max(MIN_HEIGHT, end.y + (preset === "craneUp" ? strength : -strength));
      const look = lookAngles([end.x, end.y, end.z], target.point);
      end.yaw = look.yaw;
      end.pitch = clampPitch(look.pitch);
      break;
    }
    case "orbit": {
      const [tx, , tz] = target.point;
      const rx = start.x - tx;
      const rz = start.z - tz;
      const yawOffset = start.yaw - lookAngles([start.x, start.y, start.z], target.point).yaw;
      const keys = bakeTimes().map((t) => {
        const angle = ((strength * t) / duration) * (Math.PI / 180);
        const x = tx + rx * Math.cos(angle) - rz * Math.sin(angle);
        const z = tz + rx * Math.sin(angle) + rz * Math.cos(angle);
        const look = lookAngles([x, start.y, z], target.point);
        return key(t, { ...start, x, z, yaw: look.yaw + yawOffset }, "linear");
      });
      return { keys };
    }
    case "follow": {
      const character = target.character;
      if (!character) {
        return {
          keys: [key(0, start, "smooth")],
          warning: t("directorAssets.presets.followNoTarget"),
        };
      }
      const origin = sampleCharacter(character, 0);
      const keys = bakeTimes().map((t) => {
        const now = sampleCharacter(character, t);
        return key(
          t,
          { ...start, x: start.x + now.x - origin.x, z: start.z + now.z - origin.z },
          "linear",
        );
      });
      const warning =
        character.keys.length < 2
          ? t("directorAssets.presets.followNoMovement").replace("{name}", character.name)
          : undefined;
      return { keys, warning };
    }
  }
  return { keys: [key(0, start, "smooth"), key(duration, end, "smooth")] };
}

export function applyPreset(
  scene: DirectorScene,
  cameraId: string,
  preset: CameraPresetId,
  strength?: number,
): { scene: DirectorScene; warning?: string } {
  const camera = scene.cameras.find((c) => c.id === cameraId);
  const meta = CAMERA_PRESETS.find((p) => p.id === preset);
  if (!camera || !meta) return { scene };
  const amount = strength ?? meta.defaultStrength;
  const { keys, warning } = presetKeys(scene, camera, preset, amount);
  return {
    scene: {
      ...scene,
      cameras: scene.cameras.map((c) => (c.id === cameraId ? { ...c, keys } : c)),
    },
    warning,
  };
}
