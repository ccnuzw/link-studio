import { type Static, Type } from "@sinclair/typebox";

const open = { additionalProperties: true } as const;
const id = Type.String({ minLength: 1, maxLength: 128 });
const short = Type.String({ maxLength: 255 });
const text = Type.String({ maxLength: 20000 });

export const DramaScriptElementType = Type.Union(
  (
    [
      "action",
      "character",
      "parenthetical",
      "dialogue",
      "transition",
      "subtitle",
      "shot",
      "flashback_start",
      "flashback_end",
      "note",
    ] as const
  ).map((value) => Type.Literal(value)),
);
export type DramaScriptElementType = Static<typeof DramaScriptElementType>;

export const StructuredDramaScriptElement = Type.Object(
  {
    id,
    type: DramaScriptElementType,
    text,
    character_id: Type.String({ maxLength: 128 }),
    extension: Type.Union([Type.Literal(""), Type.Literal("OS"), Type.Literal("VO")]),
  },
  open,
);
export type StructuredDramaScriptElement = Static<typeof StructuredDramaScriptElement>;

export const StructuredDramaScriptScene = Type.Object(
  {
    id,
    int_ext: Type.Union([
      Type.Literal(""),
      Type.Literal("interior"),
      Type.Literal("exterior"),
      Type.Literal("interior_exterior"),
    ]),
    time_label: Type.String({ maxLength: 32 }),
    location_id: Type.String({ maxLength: 128 }),
    title: short,
    summary: Type.String({ maxLength: 4000 }),
    in_point: Type.Optional(Type.Number({ minimum: 0 })),
    out_point: Type.Optional(Type.Number({ minimum: 0 })),
    duration: Type.Optional(Type.Number({ minimum: 0 })),
    emotions: Type.Array(Type.String({ maxLength: 32 }), { maxItems: 12 }),
    extra_character_ids: Type.Array(id, { maxItems: 60, uniqueItems: true }),
    props: Type.Array(Type.String({ maxLength: 64 }), { maxItems: 60 }),
    elements: Type.Array(StructuredDramaScriptElement, { maxItems: 3000 }),
  },
  open,
);
export type StructuredDramaScriptScene = Static<typeof StructuredDramaScriptScene>;

export const StructuredDramaScriptEntity = Type.Object(
  {
    id,
    type: Type.Union([Type.Literal("character"), Type.Literal("location")]),
    name: Type.String({ minLength: 1, maxLength: 64 }),
    aliases: Type.Array(Type.String({ minLength: 1, maxLength: 64 }), {
      maxItems: 20,
      uniqueItems: true,
    }),
    note: Type.String({ maxLength: 500 }),
    canvas_node_id: Type.String({ maxLength: 128 }),
    confirmed: Type.Boolean(),
  },
  open,
);
export type StructuredDramaScriptEntity = Static<typeof StructuredDramaScriptEntity>;
export const StructuredDramaScriptEntityPatch = Type.Object(
  {
    id,
    previous: StructuredDramaScriptEntity,
    value: StructuredDramaScriptEntity,
  },
  open,
);
export type StructuredDramaScriptEntityPatch = Static<typeof StructuredDramaScriptEntityPatch>;

export const StructuredDramaEpisodeScript = Type.Object(
  {
    heading: Type.Optional(Type.String({ maxLength: 255 })),
    preface: Type.Optional(Type.String({ maxLength: 20000 })),
    scenes: Type.Array(StructuredDramaScriptScene, { maxItems: 300 }),
    warnings: Type.Array(Type.String({ maxLength: 500 }), { maxItems: 100 }),
  },
  open,
);
export type StructuredDramaEpisodeScript = Static<typeof StructuredDramaEpisodeScript>;

export const StructuredDramaScript = Type.Object(
  {
    schema_version: Type.Literal(1),
    next_id: Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
    entities: Type.Array(StructuredDramaScriptEntity, { maxItems: 10000 }),
    episodes: Type.Record(Type.String({ pattern: "^[1-9][0-9]*$" }), StructuredDramaEpisodeScript),
  },
  open,
);
export type StructuredDramaScript = Static<typeof StructuredDramaScript>;

type EpisodeLike = { episode_no: number; script_md: string };
export type StructuredDramaDocumentLike = {
  episodes: EpisodeLike[];
  structured_script?: StructuredDramaScript;
};

type EntityType = StructuredDramaScriptEntity["type"];
type EntityPatch = Partial<
  Pick<StructuredDramaScriptEntity, "name" | "aliases" | "note" | "canvas_node_id" | "confirmed">
>;

const markdownHeading = /^#{1,6}\s+/u;
const markdownBold = /^\*\*(.+)\*\*$/u;
const sceneNumber =
  /^(?:\d+\s*[-－–.．]\s*\d+|第\s*[0-9一二三四五六七八九十百零]+\s*[场幕]|场景(?:\s*[0-9一二三四五六七八九十百零]+)?|场次)(?:\s*[：:、.．]\s*|\s+)?/u;
const englishHeading = /^(INT|EXT)\.\s*(.+?)\s*[-–]\s*(DAY|NIGHT)$/iu;
const dottedHeading =
  /^\d+\s*[.．、]\s*((?:内外|内|外)景)\s*[·•]?\s*(.*?)(?:\s*(?:——|—|--|–)\s*(.*?))?(?:\s*【[^】]*】)?$/u;
const numberedSpacedHeading = /^\d+\s*[-－–.]\s*\d+\s+(.+)$/u;
const intExtToken = /^(?:内外|内|外)(?:景)?$/u;
const transition = /^(?:切至|切回|淡入|淡出|叠化|黑场)/u;
const dialogue = /^([^：:]{1,64}?)(?:[（(]([^）)]*)[）)])?\s*[：:]\s*(.+)$/u;
const standaloneSpeaker = /^([^：:]{1,64}?)(?:[（(]([^）)]*)[）)])?\s*[：:]$/u;
const reservedSpeaker = new Set([
  "人物",
  "道具",
  "地点",
  "场景",
  "时间",
  "备注",
  "说明",
  "字幕",
  "画面",
  "镜头",
  "标题",
  "剧名",
  "片名",
  "类型",
  "风格",
  "画风",
  "背景",
  "时代背景",
  "主题",
  "简介",
  "梗概",
  "大纲",
  "概述",
  "总述",
  "人物设定",
  "人物小传",
  "主要人物",
  "角色",
  "场景",
  "卖点",
  "看点",
  "亮点",
]);

function cleanMarkdownLine(raw: string): string {
  let value = raw.trim();
  value = value.replace(markdownHeading, "").trim();
  const bold = markdownBold.exec(value);
  return (bold?.[1] ?? value).trim();
}

function normalizedName(value: string): string {
  return value.trim().toLocaleLowerCase();
}

export function cleanDramaScriptAliases(name: string, aliases: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set([normalizedName(name)]);
  for (const raw of aliases) {
    const alias = raw.trim();
    const key = normalizedName(alias);
    if (!alias || seen.has(key)) continue;
    seen.add(key);
    out.push(alias);
  }
  return out;
}

export function dramaScriptEntityCollision(
  all: readonly StructuredDramaScriptEntity[],
  type: EntityType,
  selfId: string,
  name: string,
  aliases: readonly string[],
): StructuredDramaScriptEntity | undefined {
  const ownNameKeys = [name, ...aliases].map(normalizedName);
  const duplicateName = ownNameKeys.some((key, index) => ownNameKeys.indexOf(key) !== index);
  if (duplicateName) return all.find((entity) => entity.id === selfId && entity.type === type);
  const mine = new Set(ownNameKeys);
  return all.find(
    (entity) =>
      entity.type === type &&
      entity.id !== selfId &&
      [entity.name, ...entity.aliases].some((candidate) => mine.has(normalizedName(candidate))),
  );
}

export function mergeDramaScriptEntity(
  all: readonly StructuredDramaScriptEntity[],
  entity: StructuredDramaScriptEntity,
  patch: EntityPatch,
): StructuredDramaScriptEntity {
  const previousName = entity.name;
  const name = patch.name === undefined ? entity.name : patch.name.trim();
  if (!name) throw new Error("剧本实体名称不能为空");
  const renamed = name !== previousName;
  const aliases = cleanDramaScriptAliases(
    name,
    patch.aliases === undefined
      ? renamed
        ? [previousName, ...entity.aliases]
        : entity.aliases
      : patch.aliases,
  );
  const collision = dramaScriptEntityCollision(all, entity.type, entity.id, name, aliases);
  if (collision) throw new Error(`剧本实体名称或别名与「${collision.name}」冲突`);
  return {
    ...entity,
    ...patch,
    name,
    aliases,
    confirmed:
      patch.confirmed ??
      (renamed || patch.aliases !== undefined || patch.note !== undefined
        ? true
        : entity.confirmed),
  };
}

function allIds(script: StructuredDramaScript): Set<string> {
  const ids = new Set(script.entities.map((entity) => entity.id));
  for (const episode of Object.values(script.episodes)) {
    for (const scene of episode.scenes) {
      ids.add(scene.id);
      for (const element of scene.elements) ids.add(element.id);
    }
  }
  return ids;
}

function allocateId(script: StructuredDramaScript, prefix: "entity" | "scene" | "element"): string {
  const ids = allIds(script);
  for (;;) {
    const value = `ls_${prefix}_${script.next_id.toString(36)}`;
    script.next_id++;
    if (!ids.has(value)) return value;
  }
}

function findEntity(script: StructuredDramaScript, type: EntityType, name: string) {
  const key = normalizedName(name);
  return script.entities.find(
    (entity) =>
      entity.type === type &&
      [entity.name, ...entity.aliases].some((candidate) => normalizedName(candidate) === key),
  );
}

function resolveEntity(script: StructuredDramaScript, type: EntityType, raw: string): string {
  const name = raw.trim();
  if (!name) return "";
  const existing = findEntity(script, type, name);
  if (existing) return existing.id;
  const entity: StructuredDramaScriptEntity = {
    id: allocateId(script, "entity"),
    type,
    name,
    aliases: [],
    note: "",
    canvas_node_id: "",
    confirmed: false,
  };
  script.entities.push(entity);
  return entity.id;
}

function parseIntExt(value: string): StructuredDramaScriptScene["int_ext"] {
  const token = value.replace(/景$/u, "");
  if (token === "内") return "interior";
  if (token === "外") return "exterior";
  if (token === "内外" || token === "内/外" || token === "外/内") return "interior_exterior";
  return "";
}

function parseSceneHeading(
  script: StructuredDramaScript,
  raw: string,
): Omit<StructuredDramaScriptScene, "id" | "elements"> | undefined {
  const source = cleanMarkdownLine(raw);
  const en = englishHeading.exec(source);
  if (en) {
    return {
      int_ext: en[1]?.toUpperCase() === "INT" ? "interior" : "exterior",
      time_label: en[3]?.toUpperCase() === "DAY" ? "日" : "夜",
      location_id: resolveEntity(script, "location", en[2] ?? ""),
      title: "",
      summary: "",
      emotions: [],
      extra_character_ids: [],
      props: [],
    };
  }
  const dotted = dottedHeading.exec(source);
  if (dotted) {
    return {
      int_ext: parseIntExt(dotted[1] ?? ""),
      time_label: (dotted[3] ?? "").trim(),
      location_id: resolveEntity(script, "location", dotted[2] ?? ""),
      title: "",
      summary: "",
      emotions: [],
      extra_character_ids: [],
      props: [],
    };
  }
  const spaced = numberedSpacedHeading.exec(source);
  if (spaced) {
    const tokens = (spaced[1] ?? "").trim().split(/\s+/u);
    let int_ext: StructuredDramaScriptScene["int_ext"] = "";
    let time_label = "";
    const location: string[] = [];
    for (const token of tokens) {
      if (!int_ext && /^(?:内外|内|外)(?:景)?$/u.test(token)) {
        int_ext = parseIntExt(token);
        continue;
      }
      const times = token
        .split(/[/／]/u)
        .filter((part) =>
          /^(?:日|夜|晨|晚|白天|夜晚|清晨|早晨|早上|上午|中午|午后|下午|傍晚|黄昏|深夜|凌晨|黎明)$/u.test(
            part,
          ),
        );
      if (!time_label && times.length === token.split(/[/／]/u).filter(Boolean).length) {
        time_label = times.join("/");
        continue;
      }
      location.push(token);
    }
    if (int_ext || time_label)
      return {
        int_ext,
        time_label,
        location_id: resolveEntity(script, "location", location.join("·")),
        title: "",
        summary: "",
        emotions: [],
        extra_character_ids: [],
        props: [],
      };
  }
  const explicit =
    markdownHeading.test(raw.trim()) || markdownBold.test(raw.trim()) || sceneNumber.test(source);
  const body = source.replace(sceneNumber, "").trim();
  if (!explicit && !/(?:内外|内|外)景/u.test(body) && !/\s(?:内外|内|外)(?:\s|$)/u.test(body))
    return;
  const segments = body
    .split(/[·•]/u)
    .map((part) => part.trim())
    .filter(Boolean);
  let int_ext: StructuredDramaScriptScene["int_ext"] = "";
  let time_label = "";
  const location: string[] = [];
  for (const segment of segments.length ? segments : body.split(/\s+/u)) {
    const parts = segment.split(/[/／]/u).filter(Boolean);
    const intExtPart = parts.find((part) => intExtToken.test(part));
    const timeParts = parts.filter((part) =>
      /^(?:日|夜|晨|晚|白天|夜晚|清晨|早晨|早上|上午|中午|午后|下午|傍晚|黄昏|深夜|凌晨|黎明)$/u.test(
        part,
      ),
    );
    if (!int_ext && intExtPart) int_ext = parseIntExt(intExtPart);
    if (!time_label && timeParts.length) time_label = timeParts.join("/");
    if (!intExtPart && !timeParts.length) location.push(segment);
  }
  return {
    int_ext,
    time_label,
    location_id: resolveEntity(script, "location", location.join("·")),
    title: "",
    summary: "",
    emotions: [],
    extra_character_ids: [],
    props: [],
  };
}

function element(
  script: StructuredDramaScript,
  type: DramaScriptElementType,
  textValue = "",
  character_id = "",
  extension: "" | "OS" | "VO" = "",
): StructuredDramaScriptElement {
  return { id: allocateId(script, "element"), type, text: textValue, character_id, extension };
}

function speakerParts(raw: string) {
  let name = raw.trim();
  let extension: "" | "OS" | "VO" = "";
  const extensionMatch = /(?:^|[,，\s])(OS|VO)(?:$|[,，\s])/iu.exec(name);
  if (extensionMatch) {
    extension = (extensionMatch[1]?.toUpperCase() ?? "") as "OS" | "VO";
    name = name.replace(extensionMatch[0], " ").trim();
  }
  return { name, extension };
}

export function importDramaScriptMarkdown(
  markdown: string,
  script: StructuredDramaScript,
): StructuredDramaEpisodeScript {
  const scenes: StructuredDramaScriptScene[] = [];
  const warnings: string[] = [];
  const lines = markdown.replace(/\r\n?/gu, "\n").split("\n");
  const firstScene = lines.findIndex((raw) => Boolean(parseSceneHeading(script, raw)));
  let heading: string | undefined;
  let preface: string | undefined;
  if (firstScene >= 0) {
    const prefaceLines: string[] = [];
    for (const raw of lines.slice(0, firstScene)) {
      const line = cleanMarkdownLine(raw);
      if (!line && !prefaceLines.length) continue;
      if (!heading && /^第\s*[0-9一二三四五六七八九十百零]+\s*集/u.test(line)) {
        heading = line;
        continue;
      }
      prefaceLines.push(raw);
    }
    while (prefaceLines.length && !prefaceLines.at(-1)?.trim()) prefaceLines.pop();
    if (prefaceLines.some((line) => line.trim())) preface = prefaceLines.join("\n");
  }
  let current: StructuredDramaScriptScene | undefined;
  let pending:
    | { characterId: string; extension: "" | "OS" | "VO"; parenthetical: string }
    | undefined;
  const ensureScene = () => {
    current ??= {
      id: allocateId(script, "scene"),
      int_ext: "",
      time_label: "",
      location_id: "",
      title: "",
      summary: "",
      emotions: [],
      extra_character_ids: [],
      props: [],
      elements: [],
    };
    if (!scenes.includes(current)) scenes.push(current);
    return current;
  };
  for (const [lineIndex, raw] of lines.entries()) {
    if (firstScene >= 0 && lineIndex < firstScene) continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const heading = parseSceneHeading(script, raw);
    if (heading) {
      pending = undefined;
      current = { id: allocateId(script, "scene"), ...heading, elements: [] };
      scenes.push(current);
      continue;
    }
    const line = cleanMarkdownLine(raw);
    if (/^第\s*[0-9一二三四五六七八九十百零]+\s*集/u.test(line)) continue;
    const scene = ensureScene();
    const cast = /^人物\s*[：:]\s*(.+)$/u.exec(line);
    if (cast) {
      for (const name of (cast[1] ?? "")
        .split(/[、，,]/u)
        .map((item) => item.trim())
        .filter(Boolean)) {
        const characterId = resolveEntity(script, "character", name);
        if (!scene.extra_character_ids.includes(characterId))
          scene.extra_character_ids.push(characterId);
      }
      continue;
    }
    const props = /^道具\s*[：:]\s*(.+)$/u.exec(line);
    if (props) {
      scene.props = (props[1] ?? "")
        .split(/[、，,]/u)
        .map((item) => item.trim())
        .filter(Boolean);
      continue;
    }
    const note = /^【备注[：:]([^】]+)】$/u.exec(line);
    if (note) {
      scene.elements.push(element(script, "note", note[1]?.trim() ?? ""));
      continue;
    }
    const subtitle = /^【字幕[：:]([^】]+)】$/u.exec(line);
    if (subtitle) {
      scene.elements.push(element(script, "subtitle", subtitle[1]?.trim() ?? ""));
      continue;
    }
    const shot = /^【空镜】\s*(.*)$/u.exec(line);
    if (shot) {
      scene.elements.push(element(script, "shot", shot[1]?.trim() ?? ""));
      continue;
    }
    if (/^【闪回】$/u.test(line)) {
      scene.elements.push(element(script, "flashback_start"));
      continue;
    }
    if (/^【(?:闪回结束|回到现实)】$/u.test(line)) {
      scene.elements.push(element(script, "flashback_end"));
      continue;
    }
    if (transition.test(line)) {
      scene.elements.push(element(script, "transition", line));
      continue;
    }
    if (/^△\s*/u.test(line)) {
      scene.elements.push(element(script, "action", line.replace(/^△\s*/u, "")));
      continue;
    }
    const standalone = standaloneSpeaker.exec(line);
    if (standalone && !reservedSpeaker.has((standalone[1] ?? "").trim())) {
      const { name, extension } = speakerParts(
        [standalone[1], standalone[2]].filter(Boolean).join(" "),
      );
      const characterId = resolveEntity(
        script,
        "character",
        extension ? name : (standalone[1]?.trim() ?? ""),
      );
      const parenthetical =
        standalone[2]?.replace(/^(?:OS|VO)\s*(?:[，,]\s*|$)/iu, "").trim() ?? "";
      pending = { characterId, extension, parenthetical };
      continue;
    }
    const speech = dialogue.exec(line);
    if (speech && !reservedSpeaker.has((speech[1] ?? "").trim())) {
      const tags = speech[2]?.trim() ?? "";
      const { name, extension } = speakerParts(speech[1] ?? "");
      const tagged = /^(OS|VO)(?:\s*[，,]\s*|$)/iu.exec(tags);
      const voice = tagged ? (tagged[1]?.toUpperCase() as "OS" | "VO") : extension;
      const characterId = resolveEntity(script, "character", name);
      scene.elements.push(element(script, "character", "", characterId, voice));
      const parenthetical = tagged ? tags.slice(tagged[0].length) : tags;
      if (parenthetical) scene.elements.push(element(script, "parenthetical", parenthetical));
      scene.elements.push(element(script, "dialogue", speech[3]?.trim() ?? ""));
      pending = undefined;
      continue;
    }
    if (pending) {
      scene.elements.push(element(script, "character", "", pending.characterId, pending.extension));
      if (pending.parenthetical)
        scene.elements.push(element(script, "parenthetical", pending.parenthetical));
      scene.elements.push(element(script, "dialogue", line));
      pending = undefined;
      continue;
    }
    scene.elements.push(element(script, "action", line));
    warnings.push(`未识别的行已作为动作保存：${line.slice(0, 80)}`);
  }
  if (pending) warnings.push("末尾说话人没有台词，未生成孤立角色行");
  return { ...(heading && { heading }), ...(preface && { preface }), scenes, warnings };
}

function sceneKey(scene: StructuredDramaScriptScene): string {
  return `${scene.int_ext}\u0000${scene.time_label}\u0000${scene.location_id}`;
}

function elementKey(element: StructuredDramaScriptElement): string {
  return `${element.type}\u0000${element.character_id}\u0000${element.text}`;
}

function mergeElements(
  oldElements: readonly StructuredDramaScriptElement[],
  parsed: readonly StructuredDramaScriptElement[],
): StructuredDramaScriptElement[] {
  const old = oldElements.filter((item) => item.type !== "note");
  const result = parsed.map((item) => ({ ...item }));
  const used = new Set<number>();
  let cursor = 0;
  for (let index = 0; index < result.length; index++) {
    const next = result[index];
    if (!next) continue;
    let exact = -1;
    for (let oldIndex = cursor; oldIndex < old.length; oldIndex++) {
      const candidate = old[oldIndex];
      if (!candidate || used.has(oldIndex)) continue;
      if (elementKey(candidate) === elementKey(next)) {
        exact = oldIndex;
        break;
      }
    }
    if (exact < 0) {
      for (let oldIndex = cursor; oldIndex < old.length; oldIndex++) {
        const candidate = old[oldIndex];
        if (!candidate || used.has(oldIndex)) continue;
        if (candidate.type === next.type && candidate.character_id === next.character_id) {
          exact = oldIndex;
          break;
        }
      }
    }
    if (exact >= 0) {
      const candidate = old[exact];
      if (candidate) result[index] = { ...candidate, ...next, id: candidate.id };
      used.add(exact);
      cursor = exact + 1;
    }
  }
  const notes = oldElements.filter((item) => item.type === "note");
  if (notes.length) result.push(...notes.map((item) => ({ ...item })));
  return result;
}

function mergeEpisode(
  previous: StructuredDramaEpisodeScript | undefined,
  parsed: StructuredDramaEpisodeScript,
): StructuredDramaEpisodeScript {
  if (!previous) return parsed;
  const used = new Set<number>();
  const scenes = parsed.scenes.map((next) => {
    const index = previous.scenes.findIndex(
      (candidate, candidateIndex) =>
        !used.has(candidateIndex) && sceneKey(candidate) === sceneKey(next),
    );
    if (index < 0) return next;
    used.add(index);
    const old = previous.scenes[index];
    if (!old) return next;
    return {
      ...old,
      ...next,
      id: old.id,
      title: old.title || next.title,
      summary: old.summary,
      emotions: old.emotions,
      elements: mergeElements(old.elements, next.elements),
    };
  });
  return { ...previous, ...parsed, scenes };
}

export function syncStructuredDramaEpisode(
  document: StructuredDramaDocumentLike,
  episodeNo: number,
  markdown: string,
): boolean {
  let script = document.structured_script;
  if (!script) {
    script = {
      schema_version: 1,
      next_id: 1,
      entities: [],
      episodes: {},
    };
    document.structured_script = script;
  }
  const key = String(episodeNo);
  const before = script.episodes[key];
  const parsed = importDramaScriptMarkdown(markdown, script);
  script.episodes[key] = mergeEpisode(before, parsed);
  return true;
}

export function ensureStructuredDramaScript(document: StructuredDramaDocumentLike): boolean {
  if (document.structured_script) return false;
  document.structured_script = { schema_version: 1, next_id: 1, entities: [], episodes: {} };
  for (const episode of document.episodes) {
    syncStructuredDramaEpisode(document, episode.episode_no, episode.script_md);
  }
  return true;
}

function entityName(script: StructuredDramaScript, idValue: string): string {
  return script.entities.find((entity) => entity.id === idValue)?.name ?? "";
}

export function exportDramaScriptMarkdown(
  episodeNo: number,
  episode: StructuredDramaEpisodeScript,
  script: StructuredDramaScript,
): string {
  const lines: string[] = [episode.heading?.trim() || `第${episodeNo}集`];
  if (episode.preface?.trim()) lines.push("", episode.preface.trim());
  for (const [index, scene] of episode.scenes.entries()) {
    const location = entityName(script, scene.location_id);
    const details = [
      scene.time_label,
      scene.int_ext === "interior"
        ? "内"
        : scene.int_ext === "exterior"
          ? "外"
          : scene.int_ext === "interior_exterior"
            ? "内外"
            : "",
    ].filter(Boolean);
    let heading = `${episodeNo}-${index + 1}`;
    if (details.length) heading += ` ${details.join("/")}`;
    if (location) heading += ` · ${location}`;
    lines.push("", heading);
    if (scene.extra_character_ids.length) {
      const names = scene.extra_character_ids
        .map((value) => entityName(script, value))
        .filter(Boolean);
      if (names.length) lines.push(`人物：${names.join("、")}`);
    }
    if (scene.props.length) lines.push(`道具：${scene.props.join("、")}`);
    let speaker: StructuredDramaScriptElement | undefined;
    let parenthetical: string[] = [];
    for (const item of scene.elements) {
      switch (item.type) {
        case "character":
          speaker = item;
          parenthetical = [];
          break;
        case "parenthetical":
          if (item.text) parenthetical.push(item.text);
          break;
        case "dialogue": {
          if (!item.text) break;
          let name = speaker ? entityName(script, speaker.character_id) : "未知";
          const tags = [...(speaker?.extension ? [speaker.extension] : []), ...parenthetical];
          if (tags.length) name += `（${tags.join("，")}）`;
          lines.push(`${name}：${item.text}`);
          parenthetical = [];
          break;
        }
        case "action":
          if (item.text) lines.push(`△ ${item.text}`);
          break;
        case "transition":
          if (item.text) lines.push(item.text);
          break;
        case "subtitle":
          if (item.text) lines.push(`【字幕：${item.text}】`);
          break;
        case "shot":
          lines.push(`【空镜】${item.text}`);
          break;
        case "flashback_start":
          lines.push("【闪回】");
          break;
        case "flashback_end":
          lines.push("【闪回结束】");
          break;
        case "note":
          break;
      }
    }
  }
  return lines.join("\n");
}
