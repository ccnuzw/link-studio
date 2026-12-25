import {
  boardLine,
  dramaAssetMeta,
  dramaBoardMeta,
  type GenerationJob,
  generationDurationRange,
  jobIsTerminal,
  modelGenerationModes,
  type modelGenerationOptions,
  type ProjectAsset,
  type ProjectCanvasView,
  promptLang,
  requirePresent,
} from "@link-studio/core";
import { MOTION_PRESETS, STYLE_PRESETS, TEMPLATE_PRESETS } from "../../shared/media-preset-data";
import { getLocale, t } from "../i18n";
import { composeLinkedPrompt } from "./compose-canvas-prompt";
import { expandPrompt, parsePrompt } from "./prompt-tokens";

type CreativeData = Extract<ProjectCanvasView["nodes"][number], { type: "creative" }>["data"];
type Options = ReturnType<typeof modelGenerationOptions>;
type BoardSelection = { segmentId: string; sourceHash: string; off: boolean };
type BoardView = {
  state: "none" | "off" | "unsupported" | "stale" | "image";
  reason: string;
  thumbnail?: string;
  shotCount?: number;
};

function boardView(
  graph: ProjectCanvasView,
  ready: Map<string, ProjectAsset>,
  modes: readonly string[],
  imageLimit: number,
  selection?: BoardSelection,
): BoardView {
  const locale = getLocale();
  if (!selection) return { state: "none", reason: "" };
  const node = graph.nodes.findLast(
    (item) =>
      item.type === "creative" && dramaBoardMeta(item.data)?.segmentId === selection.segmentId,
  );
  const thumbnail = node?.type === "creative" && node.data.assetId;
  if (!thumbnail || ready.get(thumbnail)?.mediaType !== "image")
    return { state: "none", reason: "" };
  if (selection.off)
    return { state: "off", reason: t("dramaInternal.videoInput.boardOff", locale), thumbnail };
  if (!modes.includes("omni") || imageLimit <= 0)
    return {
      state: "unsupported",
      thumbnail,
      reason:
        modes.includes("i2v") && imageLimit > 0
          ? t("dramaInternal.videoInput.boardFirstFrame", locale)
          : t("dramaInternal.videoInput.boardNoImages", locale),
    };
  return {
    state: dramaBoardMeta(node.data)?.sourceHash === selection.sourceHash ? "image" : "stale",
    thumbnail,
    shotCount: dramaBoardMeta(node.data)?.shotCount,
    reason: "",
  };
}

const subjectStart = /^\s*<Subject (\d+)>/;
const h3Headers =
  /^(subject_definitions|summary|retention_analysis|detailed_description|overall_soundscape|non_diegetic_music):[ \t]*/gm;
const presets = { style: STYLE_PRESETS, motion: MOTION_PRESETS, tpl: TEMPLATE_PRESETS };

type H3Reference = {
  lines: string[];
  subjectById: Map<string, string>;
  voiceDefinitions: Set<string>;
};

function h3ReferencePlan(prompt: string): H3Reference | undefined {
  if (!/^subject_definitions:/m.test(prompt)) return undefined;
  const lines = prompt
    .replace(
      h3Headers,
      (header, name: string, offset: number) =>
        `${name}:${prompt[offset + header.length] === "\n" ? "" : "\n"}`,
    )
    .split("\n");
  const definitions = lines.indexOf("subject_definitions:");
  const summary = lines.indexOf("summary:");
  const subjectById = new Map<string, string>();
  const voiceDefinitions = new Set<string>();
  for (const line of lines.slice(definitions + 1, summary < 0 ? undefined : summary)) {
    const subject = subjectStart.exec(line)?.[1];
    for (const part of parsePrompt(line)) {
      if (part.type !== "ref") continue;
      if (subject) subjectById.set(part.id, subject);
      else voiceDefinitions.add(part.id);
    }
  }
  return { lines, subjectById, voiceDefinitions };
}

function composeH3Reference(
  reference: H3Reference,
  sources: ReadonlyMap<string, CreativeData>,
  chosen: ProjectAsset[],
  board: BoardView,
  ratio: string,
  errors: string[],
) {
  const locale = getLocale();
  const indices = { image: new Map<string, string>(), audio: new Map<string, string>() };
  for (const asset of chosen) {
    if (asset.mediaType !== "image" && asset.mediaType !== "audio") continue;
    const index = indices[asset.mediaType];
    index.set(
      asset.assetId,
      `<${asset.mediaType === "image" ? "Picture" : "Audio"} ${index.size + 1}>`,
    );
  }
  const picture = board.thumbnail && indices.image.get(board.thumbnail);
  const useBoard = picture && (board.state === "image" || board.state === "stale");
  const storyboard = useBoard
    ? `${picture} is a storyboard reference. ${boardLine(board.shotCount ?? 0, ratio, "en").replace(/^Image 1 is the storyboard grid for this segment\. /, "")}`
    : "";
  const speakerMatches = /<Subject (\d+)>\s*\((S\d+)\)/g;
  const speakers = new Map<string, string>();
  for (const [, subject, speaker] of reference.lines.join("\n").matchAll(speakerMatches)) {
    if (subject && speaker && !speakers.has(subject)) speakers.set(subject, speaker);
  }
  const storyboardRetention = useBoard
    ? `${picture}: partially_preserved - follow the composition, blocking, shot sizes and continuity, not its colors, linework, borders or annotations.`
    : "";
  const voiceDefs: string[] = [];
  const voiceRetention: string[] = [];
  for (const [id, subject] of reference.subjectById) {
    const voice = sources.get(id)?.character?.voice?.assetId;
    const audio = voice && indices.audio.get(voice);
    if (!audio || reference.voiceDefinitions.has(id)) continue;
    const speaker = speakers.get(subject);
    voiceDefs.push(
      `${audio} is the voice-timbre reference for <Subject ${subject}>${speaker ? ` (${speaker})` : ""}.`,
    );
    voiceRetention.push(
      `${audio}: reference - <Subject ${subject}> speaks with this timbre; sample dialogue is not reused.`,
    );
  }
  let section = "";
  const lines: string[] = [];
  for (const line of reference.lines) {
    if (
      /^(subject_definitions|summary|retention_analysis|detailed_description|overall_soundscape|non_diegetic_music):$/.test(
        line,
      )
    ) {
      if (section === "subject_definitions" && voiceDefs.length) lines.push(...voiceDefs, "");
      if (section === "retention_analysis" && voiceRetention.length)
        lines.push(...voiceRetention, "");
      section = line.slice(0, -1);
      lines.push(line);
      if (section === "subject_definitions" && storyboard) lines.push(storyboard);
      if (section === "retention_analysis" && storyboardRetention) lines.push(storyboardRetention);
      continue;
    }
    lines.push(
      expandPrompt(
        line,
        (id, label) => {
          const source = sources.get(id);
          const voice =
            section === "retention_analysis" ||
            (section === "subject_definitions"
              ? !subjectStart.test(line)
              : !reference.subjectById.has(id));
          if (voice) {
            const asset =
              source?.kind === "audio" ? source.assetId : source?.character?.voice?.assetId;
            const tag = asset && indices.audio.get(asset);
            if (tag) return tag;
          } else {
            const images = new Set<string>();
            for (const asset of [source?.assetId, ...(source?.character?.extraAssetIds ?? [])]) {
              const tag = asset && indices.image.get(asset);
              if (tag) images.add(tag);
            }
            if (images.size) return [...images].join(" and ");
          }
          errors.push(
            t(
              voice
                ? "dramaInternal.videoInput.h3VoiceMissing"
                : "dramaInternal.videoInput.h3ImageMissing",
              locale,
            ).replace("{label}", () => label),
          );
          return label;
        },
        (kind, id) => presets[kind].find((preset) => preset.id === id)?.prompt,
      ),
    );
  }
  return {
    prompt: lines.join("\n").trim(),
    boardLine: [storyboard, storyboardRetention].filter(Boolean).join(" "),
  };
}

export function dramaVideoInput(
  prompt: string,
  seconds: number,
  ratio: string,
  options: Options,
  graph: ProjectCanvasView,
  assets: ProjectAsset[],
  jobs: GenerationJob[],
  selection?: BoardSelection,
  resolution?: string,
) {
  const locale = getLocale();
  const h3 = h3ReferencePlan(prompt);
  const sources = new Map<string, CreativeData>();
  const labels = new Map(
    parsePrompt(prompt).flatMap((part) =>
      part.type === "ref" ? [[part.id, part.label] as const] : [],
    ),
  );
  const ready = new Map(
    assets.filter((asset) => asset.availability === "ready").map((asset) => [asset.assetId, asset]),
  );
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const ordinary: string[] = [];
  const portraits: string[] = [];
  const voices: string[] = [];
  const extras: string[] = [];
  const notices: string[] = [];
  const errors: string[] = [];
  for (const [id, label] of labels) {
    const node = nodes.get(id);
    const meta = node?.type === "creative" && dramaAssetMeta(node.data);
    if (
      node?.type !== "creative" ||
      (!meta && node.data.kind !== "audio") ||
      (meta && meta.type === "character" && !node.data.character)
    ) {
      notices.push(
        t("dramaInternal.videoInput.invalidReference", locale).replace("{label}", () => label),
      );
      continue;
    }
    const data = node.data;
    const voiceOnly = h3 && !h3.subjectById.has(id);
    const running = jobs.filter((job) => job.nodeId === id && !jobIsTerminal(job.status));
    const assetId = running.some((job) => job.purpose !== "character-voice")
      ? undefined
      : data.assetId;
    sources.set(id, { ...data, assetId });
    if (data.character) {
      if (!voiceOnly) {
        if (assetId && ready.get(assetId)?.mediaType === "image") portraits.push(assetId);
        else if (!h3 && data.character.voice)
          errors.push(
            t("dramaInternal.videoInput.portraitMissing", locale).replace("{label}", () => label),
          );
        extras.push(
          ...data.character.extraAssetIds.filter(
            (extra) => ready.get(extra)?.mediaType === "image",
          ),
        );
      }
      const voice = data.character.voice?.assetId;
      if (voice && ready.get(voice)?.mediaType === "audio") voices.push(voice);
      else if (voice)
        errors.push(
          t("dramaInternal.videoInput.voiceUnavailable", locale).replace("{label}", () => label),
        );
      if (running.some((job) => job.purpose === "character-voice"))
        errors.push(
          t("dramaInternal.videoInput.voiceGenerating", locale).replace("{label}", () => label),
        );
    } else if (
      assetId &&
      (!h3 || (voiceOnly ? data.kind === "audio" : data.kind === "image")) &&
      ready.get(assetId)?.mediaType === data.kind
    ) {
      ordinary.push(assetId);
    }
  }
  const modes = options.modes ?? modelGenerationModes("video", options);
  const board = boardView(graph, ready, modes, options.references.image ?? 0, selection);
  const withBoard = board.state === "image" || board.state === "stale";
  if (board.state === "stale") notices.push(t("dramaInternal.videoInput.staleBoard", locale));
  const required = [
    ...new Set([
      ...(withBoard && board.thumbnail ? [board.thumbnail] : []),
      ...ordinary,
      ...portraits,
      ...voices,
    ]),
  ];
  const hasImage = required.some((id) => ready.get(id)?.mediaType === "image");
  const hasAudio = required.some((id) => ready.get(id)?.mediaType === "audio");
  const desired =
    (hasImage || hasAudio) && modes.includes("omni")
      ? "omni"
      : hasImage && modes.includes("i2v")
        ? "i2v"
        : modes.includes("t2v")
          ? "t2v"
          : modes[0];
  const op = desired === "t2v" || desired === "i2v" || desired === "omni" ? desired : undefined;
  const chosen: ProjectAsset[] = [];
  const imageLimit =
    op === "i2v" ? options.frameLimit : op === "omni" ? (options.references.image ?? 0) : 0;
  const audioLimit = op === "omni" ? (options.references.audio ?? 0) : 0;
  for (const id of new Set([...required, ...extras])) {
    const asset = requirePresent(ready.get(id), "ready.get(id)");
    const limit = asset.mediaType === "audio" ? audioLimit : imageLimit;
    if (
      chosen.length >= options.referenceLimit ||
      chosen.filter((entry) => entry.mediaType === asset.mediaType).length >= limit
    ) {
      if (asset.mediaType === "audio")
        errors.push(t("dramaInternal.videoInput.audioLimit", locale));
      else if (portraits.includes(id) || (ordinary.includes(id) && imageLimit > 0)) {
        const reason = portraits.includes(id)
          ? t("dramaInternal.videoInput.portraitLimit", locale)
          : t("dramaInternal.videoInput.imageLimit", locale).replace("{limit}", String(imageLimit));
        errors.push(
          withBoard
            ? t("dramaInternal.videoInput.limitWithBoard", locale).replace("{reason}", () => reason)
            : reason,
        );
      } else
        notices.push(
          t("dramaInternal.videoInput.imagesOmitted", locale).replace(
            "{limit}",
            String(imageLimit),
          ),
        );
    } else chosen.push(asset);
  }
  if (hasAudio && options.defaultParameters.generateAudio === false)
    errors.push(t("dramaInternal.videoInput.enableAudio", locale));
  const durations = options.durations
    .filter((value) => value > 0)
    .sort((left, right) => left - right);
  const range = options.durationRange;
  const duration = durations.length
    ? (durations.find((value) => value >= seconds) ?? durations.at(-1))
    : range
      ? Math.max(range.min, Math.min(range.max, seconds))
      : options.manualDuration
        ? Math.min(generationDurationRange.max, seconds)
        : undefined;
  if (!prompt.trim()) errors.push(t("dramaInternal.videoInput.promptRequired", locale));
  if (op === "omni" && !chosen.length)
    errors.push(t("dramaInternal.videoInput.referenceRequired", locale));
  if (
    (op === "i2v" || options.requiresImage) &&
    !chosen.some((asset) => asset.mediaType === "image")
  )
    errors.push(t("dramaInternal.videoInput.imageRequired", locale));
  if (duration && duration !== seconds)
    notices.push(
      t("dramaInternal.videoInput.durationAdjusted", locale)
        .replace("{seconds}", String(seconds))
        .replace("{duration}", String(duration)),
    );
  const chosenIds = new Set(chosen.map((asset) => asset.assetId));
  const refs = [...labels].map(([id, label]) => {
    const source = sources.get(id);
    const used = source?.assetId && chosenIds.has(source.assetId);
    const voice = source?.character?.voice?.assetId;
    const stateKey = !source
      ? "invalid"
      : !used
        ? "text"
        : source.kind === "audio"
          ? "audio"
          : "image";
    return {
      id,
      label,
      kind:
        (source && dramaAssetMeta(source)?.type) ?? (source?.kind === "audio" ? "audio" : "scene"),
      thumbnail:
        source?.assetId && ready.get(source.assetId)?.mediaType === "image"
          ? source.assetId
          : undefined,
      voiceId: voice && chosenIds.has(voice) ? voice : undefined,
      stateKey,
      state: t(
        {
          invalid: "dramaInternal.reference.invalid",
          text: "dramaInternal.videoInput.textOnly",
          audio: "dramaInternal.reference.audioRef",
          image: "dramaInternal.reference.imageRef",
        }[stateKey] as Parameters<typeof t>[0],
        locale,
      ),
      truncated: source?.character?.extraAssetIds.some(
        (extra) => ready.has(extra) && !chosenIds.has(extra),
      ),
      voice: voice
        ? chosenIds.has(voice)
          ? t("dramaInternal.videoInput.voice", locale)
          : t("dramaInternal.videoInput.voiceOmitted", locale)
        : undefined,
    };
  });
  const counts = {
    images: chosen.filter((asset) => asset.mediaType === "image").length,
    imageMax: options.references.image ?? 0,
    audios: chosen.filter((asset) => asset.mediaType === "audio").length,
    audioMax: options.references.audio ?? 0,
  };
  const line =
    withBoard && chosen[0]?.assetId === board.thumbnail
      ? boardLine(board.shotCount ?? 0, ratio, promptLang(prompt))
      : "";
  if (h3 && (op !== "omni" || chosen.length === 0))
    errors.push(t("dramaInternal.videoInput.h3ReferenceRequired", locale));
  const h3Composed = h3 && composeH3Reference(h3, sources, chosen, board, ratio, errors);
  return {
    boardLine: h3Composed ? h3Composed.boardLine : line,
    board,
    refs,
    counts,
    notices: [...new Set(notices)],
    errors: [...new Set(errors)],
    input: {
      prompt: h3Composed
        ? h3Composed.prompt
        : composeLinkedPrompt(line ? `${line}\n${prompt}` : prompt, sources, true, chosen),
      referenceAssetIds: chosen.map((asset) => asset.assetId),
      op,
      ...(duration && { duration }),
      ...(resolution &&
        !options.hiddenParameters.includes("resolution") &&
        options.resolutions.includes(resolution) && { resolution }),
      ...(options.ratios.includes(ratio) && { aspectRatio: ratio }),
    },
  };
}
