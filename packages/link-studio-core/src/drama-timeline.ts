import { type Static, Type } from "@sinclair/typebox";

const strict = { additionalProperties: false };
const id = Type.String({ minLength: 1, maxLength: 128 });
const milliseconds = Type.Integer({ minimum: 0, maximum: 86_400_000 });
const percent = Type.Integer({ minimum: 0, maximum: 200 });

export const DramaExportSpec = Type.Object(
  {
    resolution: Type.Union([Type.Literal(360), Type.Literal(720), Type.Literal(1080)]),
    fps: Type.Union([Type.Literal(24), Type.Literal(25), Type.Literal(30), Type.Literal(60)]),
  },
  strict,
);
export type DramaExportSpec = Static<typeof DramaExportSpec>;

export const DramaClipHost = Type.Object(
  {
    kind: Type.Union([Type.Literal("segment"), Type.Literal("asset")]),
    segmentId: Type.Optional(Type.String({ minLength: 1, maxLength: 128 })),
    taskId: Type.Optional(Type.String({ minLength: 1, maxLength: 128 })),
    assetId: Type.Optional(Type.String({ minLength: 1, maxLength: 128 })),
    followChosen: Type.Optional(Type.Boolean()),
  },
  strict,
);
export type DramaClipHost = Static<typeof DramaClipHost>;

const overlay = Type.Object(
  {
    x: Type.Integer({ minimum: 0, maximum: 100 }),
    y: Type.Integer({ minimum: 0, maximum: 100 }),
    scale: Type.Integer({ minimum: 1, maximum: 400 }),
    opacity: Type.Integer({ minimum: 0, maximum: 100 }),
  },
  strict,
);
const text = Type.Object(
  {
    text: Type.String({ minLength: 1, maxLength: 4000 }),
    style: Type.Union([Type.Literal("subtitle"), Type.Literal("title")]),
    pos: Type.Union([Type.Literal("top"), Type.Literal("middle"), Type.Literal("bottom")]),
    size: Type.Integer({ minimum: 50, maximum: 200 }),
  },
  strict,
);

export const DramaClip = Type.Object(
  {
    id,
    type: Type.Union([
      Type.Literal("video"),
      Type.Literal("image"),
      Type.Literal("audio"),
      Type.Literal("text"),
    ]),
    ref: Type.Union([Type.String({ minLength: 1, maxLength: 256 }), Type.Null()]),
    startMs: milliseconds,
    inMs: milliseconds,
    outMs: milliseconds,
    muted: Type.Boolean(),
    volume: percent,
    fadeInMs: milliseconds,
    fadeOutMs: milliseconds,
    overlay: Type.Union([overlay, Type.Null()]),
    text: Type.Union([text, Type.Null()]),
    host: Type.Union([DramaClipHost, Type.Null()]),
  },
  strict,
);
export type DramaClip = Static<typeof DramaClip>;

export const DramaTrack = Type.Object(
  {
    id,
    kind: Type.Union([
      Type.Literal("main"),
      Type.Literal("overlay"),
      Type.Literal("audio"),
      Type.Literal("text"),
    ]),
    role: Type.Optional(
      Type.Union([Type.Literal("voice"), Type.Literal("music"), Type.Literal("sfx")]),
    ),
    name: Type.String({ maxLength: 80 }),
    muted: Type.Boolean(),
    hidden: Type.Boolean(),
    locked: Type.Boolean(),
    clips: Type.Array(DramaClip, { maxItems: 10000 }),
  },
  strict,
);
export type DramaTrack = Static<typeof DramaTrack>;

export const DramaTimeline = Type.Object(
  {
    revision: Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
    tracks: Type.Array(DramaTrack, { minItems: 1, maxItems: 128 }),
    removedSegmentIds: Type.Optional(
      Type.Array(Type.String({ minLength: 1, maxLength: 128 }), { maxItems: 5000 }),
    ),
    imports: Type.Optional(
      Type.Array(Type.String({ minLength: 1, maxLength: 128 }), { maxItems: 200 }),
    ),
  },
  strict,
);
export type DramaTimeline = Static<typeof DramaTimeline>;

/** 每段至少 0.5 秒 */
export const DRAMA_MIN_CLIP_MS = 500;
/** 图片默认 3 秒 */
export const DRAMA_IMAGE_DEFAULT_MS = 3000;
/** 图片最长 30 秒 */
export const DRAMA_MAX_IMAGE_MS = 30_000;
/** 淡入或淡出最长 3 秒 */
export const DRAMA_MAX_FADE_MS = 3000;
/** 新字幕默认 2 秒 */
export const DRAMA_TEXT_DEFAULT_MS = 2000;
/** 各类附属轨最多几条 */
export const DRAMA_TRACK_LIMIT = { overlay: 4, text: 4, audio: 6 } as const;
/** 叠加画面的缩放范围（百分比） */
export const DRAMA_OVERLAY_SCALE = { min: 10, max: 100 } as const;
/** 文字字号范围 */
export const DRAMA_TEXT_SIZE = { min: 60, max: 180 } as const;
/** 叠加轨片段的默认位置：铺满画面 */
export const DRAMA_DEFAULT_OVERLAY: NonNullable<DramaClip["overlay"]> = {
  x: 50,
  y: 50,
  scale: 100,
  opacity: 100,
};

function clampInt(value: number, min: number, max: number): number {
  const rounded = Number.isFinite(value) ? Math.round(value) : min;
  return Math.min(max, Math.max(min, rounded));
}

/**
 * 夹住一段的各项参数：音量 0–200，淡入淡出各不超过 3 秒且总和不超过时长，
 * 叠加大小 10–100，字号 60–180；与上游 timeline-editor 的 clampClip 对齐。
 * 只用于编辑/交互入口（新建、拖放、属性修改、裁剪、拆分），不用于读取旧项目：
 * 不重置 flat 片段（图片/文字）的入点，也不截断图片时长，避免静默改写既有项目语义。
 */
export function clampDramaClip(clip: DramaClip): DramaClip {
  const startMs = Math.max(0, Number.isFinite(clip.startMs) ? Math.round(clip.startMs) : 0);
  const inMs = Math.max(0, Number.isFinite(clip.inMs) ? Math.round(clip.inMs) : 0);
  const outMs = Math.max(inMs, Number.isFinite(clip.outMs) ? Math.round(clip.outMs) : inMs);
  const length = Math.max(0, outMs - inMs);
  const fadeInMs = clampInt(clip.fadeInMs, 0, Math.min(DRAMA_MAX_FADE_MS, length));
  const fadeOutMs = clampInt(clip.fadeOutMs, 0, Math.min(DRAMA_MAX_FADE_MS, length - fadeInMs));
  return {
    ...clip,
    startMs,
    inMs,
    outMs,
    volume: clampInt(clip.volume, 0, 200),
    fadeInMs,
    fadeOutMs,
    overlay: clip.overlay && {
      x: clampInt(clip.overlay.x, 0, 100),
      y: clampInt(clip.overlay.y, 0, 100),
      scale: clampInt(clip.overlay.scale, DRAMA_OVERLAY_SCALE.min, DRAMA_OVERLAY_SCALE.max),
      opacity: clampInt(clip.overlay.opacity, 0, 100),
    },
    text: clip.text && {
      ...clip.text,
      size: clampInt(clip.text.size, DRAMA_TEXT_SIZE.min, DRAMA_TEXT_SIZE.max),
    },
  };
}
