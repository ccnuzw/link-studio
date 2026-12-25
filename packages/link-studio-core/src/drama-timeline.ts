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
