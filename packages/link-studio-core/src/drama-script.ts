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
  characters_md?: string;
  script_bios_imported?: boolean;
};

type EntityType = StructuredDramaScriptEntity["type"];
type EntityPatch = Partial<
  Pick<StructuredDramaScriptEntity, "name" | "aliases" | "note" | "canvas_node_id" | "confirmed">
>;

const markdownHeading = /^#{1,6}\s+/u;
const markdownBold = /^\*\*(.+)\*\*$/u;
const englishHeading = /^(INT|EXT)\.\s*(.+?)\s*[-–]\s*(DAY|NIGHT)$/iu;
const dottedHeading = /^\d+\s*[.．、]\s*(.+)$/u;
const headingDuration = /\s*【[^】]*】\s*$/u;
const headingDash = /\s*(?:——|—|--|–)\s*/u;
const numberedSpacedHeading = /^\d+\s*[-–－]\s*\d+\s+(.+)$/u;
const dottedNumberedHeading = /^\d+\s*[-–－]\s*\d+\s*(?:(.+?)\s*)?[·•]\s*(.+)$/u;
const bareSceneNumber = /^\d+\s*[-–－]\s*\d+$/u;
const numberedSceneHeading =
  /^(?:第\s*[\d一二三四五六七八九十百零]+\s*[场幕]|场景\s*[\d一二三四五六七八九十百零]+)(?:\s*[:：、.．]\s*|\s+|$)(.*)$/u;
const headingNote = /\s*[（(]([^）)]*)[）)]\s*$/u;
const headingSplit = /[·•｜|\s]+/u;
const timeSplit = /[/／\s]+/u;
const episodeLine = /^第\s*[\d一二三四五六七八九十百零]+\s*集/u;
const castLine = /^人物\s*[:：]\s*(.+)$/u;
const propsLine = /^道具\s*[:：]\s*(.+)$/u;
const subtitleMarker = /^【字幕[:：](.+)】$/u;
const shotMarker = /^【空镜】\s*(.*)$/u;
const noteMarker = /^【备注[:：](.+)】$/u;
const actionMarker = /^△\s*(.+)$/u;
const transition = /^(?:切至|切回|淡入|淡出|叠化|黑场)/u;
const screenMarker = /^【(?:画面|镜头|镜头语言|镜头转换)】\s*(.*)$/u;
const flashbackIn = /^【闪回[^】]+】/u;
const flashbackOut = /^【(?:回到现实|闪回结束)[^】]*】/u;
const dialogue =
  /^([\p{Script=Han}A-Za-z·“”"「」]{1,10})\s*(?:[（(]([^）)]*)[）)])?\s*[:：]\s*(.+)$/u;
const standaloneSpeaker =
  /^([\p{Script=Han}A-Za-z·“”"「」]{1,10})\s*(?:[（(]([^）)]*)[）)])?\s*[:：]$/u;
const shotLabel = /(?:特写|镜头|画面|全景|中景|近景|远景|空镜|蒙太奇|转场)$/u;
const leadParenthetical = /^[（(]([^）)]*)[）)]\s*(.*)$/u;
const listSplit = /[、，,\s]+/u;
const propSplit = /[、，,]+/u;
const headingWrap = /^#{1,6}\s+/u;
const boldWrap = /^\*\*(.+)\*\*$/u;
const intExtValues = new Set(["内", "外", "内外"]);
const timeWords = new Set([
  "日",
  "夜",
  "晨",
  "晚",
  "白天",
  "夜晚",
  "清晨",
  "早晨",
  "早上",
  "上午",
  "中午",
  "午后",
  "下午",
  "傍晚",
  "黄昏",
  "深夜",
  "凌晨",
  "黎明",
]);

// 剧本里常见的「字段名：内容」字段名，它们不是说话人。
const reservedLabels = new Set([
  "剧名",
  "片名",
  "标题",
  "题材",
  "类型",
  "风格",
  "画风",
  "时代背景",
  "背景",
  "核心视觉基调",
  "视觉基调",
  "主题",
  "简介",
  "梗概",
  "大纲",
  "概述",
  "总述",
  "主要人物",
  "人物",
  "人物设定",
  "人物小传",
  "角色",
  "场景",
  "地点",
  "时间",
  "道具",
  "画面",
  "镜头",
  "备注",
  "说明",
  "注",
  "提示",
  "要求",
  "对标剧",
  "对标",
  "核心梗",
  "一句话故事",
  "一句话梗概",
  "故事梗概",
  "卖点",
  "看点",
  "亮点",
  "集数",
  "时长",
  "场次",
]);

function runeLength(value: string): number {
  return Array.from(value).length;
}

function cleanMarkdownLine(raw: string): string {
  let value = raw.trim();
  value = value.replace(markdownHeading, "").trim();
  const bold = markdownBold.exec(value);
  return (bold?.[1] ?? value).trim();
}

function normalizeLine(raw: string): string {
  let value = raw.trim();
  value = value.replace(headingWrap, "");
  const bold = boldWrap.exec(value);
  if (bold) value = bold[1] ?? "";
  return value.trim();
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

// ---- 人物小传（characters_md）解析与导入 ----

export type DramaBio = { name: string; aliases: string[]; text: string };

const bioHeading = /^#{1,6}\s+(.+?)\s*#*$/u;
const bioBullet = /^(?:[-*+]|\d+[.、．)）])\s+(.*)$/u;
const bioBold = /^\*\*([^*]+?)\s*[:：]?\s*\*\*\s*(.*)$/u;
const bioOrdinal = /^(?:\d+|[一二三四五六七八九十]+)\s*[.、．)）]\s*/u;
const bioParen = /[（(]([^）)]*)[）)]/gu;
const bioNameSep = /\s*[／/]\s*/u;
const bioAliasSep = /\s*[、，,;；]\s*/u;
const bioNA = /^n\s*[／/]\s*a$/iu;
const bioAliasTag =
  /^(?:外号|又名|别名|别称|绰号|昵称|小名|本名|原名|化名|艺名|曾用名|也叫|人称|又称)\s*[:：]?\s*/u;
const bioGroup = /人物|角色|主角|配角|反派|群像|其他|阵营|家族|势力|关系/u;
const bioPunct = /[，。、！？；,.!?;：:…—]/u;
const bioRole = /^(?:男主|女主|男配|女配|主角|配角|反派|男一|女一|男二|女二|主人公)/u;
const bioPlainNameMax = 20;
const bioAliasMax = 12;

const bioFieldLabels = new Set([
  "身份",
  "年龄",
  "性别",
  "性格",
  "外貌",
  "外形",
  "形象",
  "动机",
  "目标",
  "关系",
  "人物关系",
  "背景",
  "经历",
  "特点",
  "特征",
  "职业",
  "外号",
  "别名",
  "别称",
  "绰号",
  "又名",
  "昵称",
  "小名",
  "简介",
  "小传",
  "弧光",
  "人物弧光",
  "口头禅",
  "能力",
  "设定",
  "声线",
  "音色",
  "定位",
  "作用",
  "立场",
  "阶段",
  "成长",
  "结局",
  "秘密",
  "弱点",
]);
const bioAliasLabels = new Set(["外号", "别名", "别称", "绰号", "又名", "昵称", "小名"]);

function stripParens(value: string): string {
  return value.replace(bioParen, "");
}

function stripBold(value: string): string {
  return value.replaceAll("**", "").trim();
}

function isPlaceholderAlias(alias: string): boolean {
  switch (alias.toLowerCase()) {
    case "无":
    case "暂无":
    case "没有":
    case "暂时没有":
    case "无别名":
    case "暂无别名":
    case "无别称":
    case "暂无别称":
    case "无外号":
    case "暂无外号":
    case "无小名":
    case "-":
    case "–":
    case "—":
    case "——":
    case "none":
    case "null":
    case "nil":
      return true;
  }
  return bioNA.test(alias);
}

function splitBioAliases(value: string): string[] {
  const aliases: string[] = [];
  for (const group of value.trim().split(bioAliasSep)) {
    let parts = group.split(bioNameSep);
    while (parts.length > 0) {
      if (
        parts.length >= 2 &&
        (parts[0] ?? "").toLowerCase() === "n" &&
        (parts[1] ?? "").toLowerCase() === "a"
      ) {
        parts = parts.slice(2);
        continue;
      }
      aliases.push(parts[0] ?? "");
      parts = parts.slice(1);
    }
  }
  return aliases;
}

function colonOutsideParen(value: string): number {
  let depth = 0;
  for (let index = 0; index < value.length; index++) {
    const char = value[index];
    if (char === "（" || char === "(") depth++;
    else if (char === "）" || char === ")") depth = Math.max(0, depth - 1);
    else if ((char === ":" || char === "：") && depth === 0) return index;
  }
  return -1;
}

function splitBioEntry(body: string): {
  label: string;
  rest: string;
  bold: boolean;
  ok: boolean;
} {
  const match = bioBold.exec(body);
  if (match) {
    let rest = (match[2] ?? "").trim();
    const head = match[0].slice(0, match[0].length - (match[2] ?? "").length);
    if (rest !== "" && !/[:：]/u.test(head)) {
      const trimmed = rest.replace(/^[:：—–\- ]+/u, "");
      if (trimmed === rest) return { label: "", rest: "", bold: false, ok: false };
      rest = trimmed;
    }
    rest = rest.replace(/^[:：]+/u, "").trim();
    return { label: (match[1] ?? "").trim(), rest, bold: true, ok: true };
  }
  const index = colonOutsideParen(body);
  if (index < 0) return { label: "", rest: "", bold: false, ok: false };
  return {
    label: body.slice(0, index).trim(),
    rest: body.slice(index + 1).trim(),
    bold: false,
    ok: true,
  };
}

function parseBioName(
  segment: string,
  limit: number,
): { bio: DramaBio; extra: string } | undefined {
  const extras: string[] = [];
  const parenAliases: string[] = [];
  const plain = segment.replace(bioParen, (whole) => {
    const inner = whole.slice(1, -1).trim();
    if (inner === "") return "";
    if (bioAliasTag.test(inner)) {
      parenAliases.push(...splitBioAliases(inner.replace(bioAliasTag, "")));
    } else if (
      runeLength(inner) <= bioAliasMax &&
      !bioPunct.test(inner) &&
      !bioRole.test(inner) &&
      !/[0123456789岁]/u.test(inner)
    ) {
      parenAliases.push(inner);
    } else {
      extras.push(inner);
    }
    return "";
  });
  const trimmedPlain = plain.trim();
  const separator = bioNameSep.exec(trimmedPlain);
  const name = (separator ? trimmedPlain.slice(0, separator.index) : trimmedPlain).trim();
  if (!name || runeLength(name) > limit) return undefined;
  const rest = separator ? trimmedPlain.slice(separator.index + separator[0].length) : "";
  const candidates = rest ? [...splitBioAliases(rest), ...parenAliases] : parenAliases;
  const aliases: string[] = [];
  const seen = new Set([name]);
  for (const raw of candidates) {
    const alias = raw.trim();
    if (!alias || seen.has(alias) || isPlaceholderAlias(alias)) continue;
    seen.add(alias);
    aliases.push(alias);
  }
  return { bio: { name, aliases, text: "" }, extra: extras.join("\n") };
}

function bioIndent(raw: string): number {
  let width = 0;
  for (const char of raw) {
    if (char === " ") width++;
    else if (char === "\t") width += 4;
    else return width;
  }
  return width;
}

function joinLabel(label: string, rest: string): string {
  return rest === "" ? label : `${label}：${rest}`;
}

/**
 * 从研读生成的人物传记（characters_md）里认出每个人物：正式名、别名和小传正文。
 * 认两类写法：「- **正式名／别名**：小传」列表写法，以及「## 正式名（外号：别名）」标题写法。
 */
export function parseDramaBios(markdown: string): DramaBio[] {
  const out: DramaBio[] = [];
  let current: DramaBio | undefined;
  let lines: string[] = [];
  let block = false;

  const flush = () => {
    if (current) current.text = lines.join("\n");
    current = undefined;
    lines = [];
    block = false;
  };
  const start = (bio: DramaBio, isBlock: boolean) => {
    out.push(bio);
    current = bio;
    lines = [];
    block = isBlock;
  };
  const add = (value: string) => {
    const trimmed = value.trim();
    if (trimmed !== "" && current) lines.push(trimmed);
  };
  const alias = (raw: string) => {
    const value = raw.trim();
    if (
      !current ||
      value === "" ||
      value === current.name ||
      isPlaceholderAlias(value) ||
      runeLength(value) > bioAliasMax ||
      bioPunct.test(value)
    )
      return;
    if (current.aliases.includes(value)) return;
    current.aliases.push(value);
  };
  const field = (label: string, rest: string, ok: boolean, body: string) => {
    if (!current) return;
    if (!ok) {
      add(stripBold(body));
      return;
    }
    if (bioAliasLabels.has(label)) {
      for (const value of splitBioAliases(rest)) alias(value);
    }
    add(joinLabel(label, rest));
  };
  const heading = (rawTitle: string) => {
    flush();
    const title = rawTitle.trim().replace(bioOrdinal, "").trim();
    if (title === "" || bioGroup.test(stripParens(title))) return;
    const parsed = parseBioName(title, 64);
    if (!parsed) return;
    start(parsed.bio, true);
    add(parsed.extra);
  };
  const entry = (body: string, indented: boolean) => {
    const { label, rest, bold, ok } = splitBioEntry(body);
    if (indented || (block && current)) {
      field(label, rest, ok, body);
      return;
    }
    if (ok && (bioFieldLabels.has(label) || reservedLabels.has(label))) {
      field(label, rest, ok, body);
      return;
    }
    if (ok && bioGroup.test(stripParens(label)) && rest === "") {
      flush();
      return;
    }
    const limit = bold ? 64 : bioPlainNameMax;
    if (ok) {
      const parsed = parseBioName(label, limit);
      if (parsed && (bold || !bioPunct.test(stripParens(label)))) {
        flush();
        start(parsed.bio, false);
        add(parsed.extra);
        add(rest);
        return;
      }
    }
    // 顶层的普通句子不属于任何人，结束当前人物，免得把分组说明拼进上一个人。
    flush();
  };
  for (const raw of markdown.replaceAll("\r\n", "\n").split("\n")) {
    const line = raw.trim();
    if (line === "") continue;
    const headingMatch = bioHeading.exec(line);
    if (headingMatch) {
      heading(stripBold(headingMatch[1] ?? ""));
      continue;
    }
    const boldMatch = bioBold.exec(line);
    if (boldMatch && (boldMatch[2] ?? "") === "" && !/[:：]/u.test(line)) {
      heading(boldMatch[1] ?? "");
      continue;
    }
    const indented = bioIndent(raw) >= 2;
    let body = line;
    let bullet = false;
    const bulletMatch = bioBullet.exec(line);
    if (bulletMatch) {
      body = bulletMatch[1] ?? "";
      bullet = true;
    }
    if (bullet || bioBold.test(body)) {
      entry(body, indented);
      continue;
    }
    add(stripBold(line));
  }
  flush();
  return out;
}

function bioNote(value: string): string {
  return Array.from(value).slice(0, 500).join("");
}

function validEntityName(value: string): boolean {
  const trimmed = value.trim();
  return trimmed !== "" && runeLength(trimmed) <= 64;
}

function bioNameTaken(script: StructuredDramaScript, selfId: string, candidate: string): boolean {
  const key = normalizedName(candidate);
  return script.entities.some(
    (entity) =>
      entity.type === "character" &&
      entity.id !== selfId &&
      [entity.name, ...entity.aliases].some((name) => normalizedName(name) === key),
  );
}

/**
 * 把 characters_md 的人物小传导入人物表：按正式名、再按别名匹配已有人物；
 * 已有条目的正式名不动，传记里的正式名和别名并入别名（被别的条目占用的跳过），
 * 小传为空才填 note，条目设为已确认；匹配不到的新建为已确认。
 */
export function importDramaBios(script: StructuredDramaScript, charactersMd: string): boolean {
  let changed = false;
  for (const bio of parseDramaBios(charactersMd)) {
    const name = bio.name.trim();
    if (!validEntityName(name)) continue;
    let entity: StructuredDramaScriptEntity | undefined;
    for (const want of [name, ...bio.aliases]) {
      const key = normalizedName(want);
      entity = script.entities.find(
        (candidate) =>
          candidate.type === "character" &&
          [candidate.name, ...candidate.aliases].some(
            (existing) => normalizedName(existing) === key,
          ),
      );
      if (entity) break;
    }
    if (!entity) {
      const aliases = cleanDramaScriptAliases(
        name,
        bio.aliases.filter((alias) => validEntityName(alias)),
      ).slice(0, 20);
      script.entities.push({
        id: allocateId(script, "entity"),
        type: "character",
        name,
        aliases,
        note: bioNote(bio.text),
        canvas_node_id: "",
        confirmed: true,
      });
      changed = true;
      continue;
    }
    const candidates = [...entity.aliases];
    for (const alias of [name, ...bio.aliases]) {
      if (!validEntityName(alias) || bioNameTaken(script, entity.id, alias)) continue;
      candidates.push(alias);
    }
    const aliases = cleanDramaScriptAliases(entity.name, candidates).slice(0, 20);
    if (JSON.stringify(aliases) !== JSON.stringify(entity.aliases)) {
      entity.aliases = aliases;
      changed = true;
    }
    if (entity.note.trim() === "" && bio.text.trim() !== "") {
      entity.note = bioNote(bio.text);
      changed = true;
    }
    if (!entity.confirmed) {
      entity.confirmed = true;
      changed = true;
    }
  }
  return changed;
}

// ---- 场次标题解析 ----

type ParsedHeading = {
  int_ext: StructuredDramaScriptScene["int_ext"];
  time_label: string;
  location: string;
  title: string;
};

function parseIntroIntExt(value: string): StructuredDramaScriptScene["int_ext"] {
  if (value === "内") return "interior";
  if (value === "外") return "exterior";
  if (value === "内外") return "interior_exterior";
  return "";
}

function setHeadingIntExt(heading: ParsedHeading, token: string): boolean {
  const value = parseIntroIntExt(token);
  if (!value) return false;
  heading.int_ext = value;
  return true;
}

function setHeadingSegment(heading: ParsedHeading, segment: string): boolean {
  if (["内/外", "外/内", "内／外", "外／内"].includes(segment)) {
    heading.int_ext = "interior_exterior";
    return true;
  }
  const tokens = segment.split(timeSplit);
  if (tokens.some((token) => !intExtValues.has(token) && !timeWords.has(token))) return false;
  for (const token of tokens) {
    if (!setHeadingIntExt(heading, token)) heading.time_label = token;
  }
  return true;
}

function parseNumberedHeading(rawBody: string): ParsedHeading {
  const heading: ParsedHeading = { int_ext: "", time_label: "", location: "", title: "" };
  let body = rawBody.trim();
  const note = headingNote.exec(body);
  if (note) {
    heading.title = (note[1] ?? "").trim();
    body = body.slice(0, body.length - note[0].length).trim();
  }
  const location: string[] = [];
  for (const segment of body.split(headingSplit)) {
    if (segment === "" || setHeadingSegment(heading, segment)) continue;
    location.push(segment);
  }
  heading.location = location.join("·");
  return heading;
}

function parseDottedHeading(source: string): ParsedHeading | undefined {
  const match = dottedHeading.exec(source);
  if (!match) return undefined;
  const body = (match[1] ?? "").replace(headingDuration, "");
  if (/[：:，,。！!？?△“”"（）()]/u.test(body)) return undefined;
  const dash = headingDash.exec(body);
  const left = dash ? body.slice(0, dash.index) : body;
  const right = dash ? body.slice(dash.index + dash[0].length) : undefined;
  const tokens = left.trim().split(headingSplit);
  const first = (tokens[0] ?? "").replace(/景$/u, "");
  const heading: ParsedHeading = { int_ext: "", time_label: "", location: "", title: "" };
  if (!setHeadingIntExt(heading, first)) return undefined;
  heading.location = tokens
    .slice(1)
    .filter((token) => token !== "")
    .join("·");
  if (right !== undefined) heading.time_label = right.trim();
  return heading;
}

function setSpacedSegment(heading: ParsedHeading, segment: string): boolean {
  const tokens = segment.split(timeSplit);
  if (tokens.every((token) => timeWords.has(token))) {
    if (heading.time_label !== "") return false;
    heading.time_label = segment;
    return true;
  }
  if (heading.int_ext !== "") return false;
  return setHeadingSegment(heading, segment);
}

function parseSpacedHeading(source: string): ParsedHeading | undefined {
  let body = source;
  let numbered = false;
  const match = numberedSpacedHeading.exec(source);
  if (match) {
    body = match[1] ?? "";
    numbered = true;
  }
  if (/[：:，,。！!？?△【】“”"（）()]/u.test(body)) return undefined;
  const tokens = body.trim().split(/\s+/u).filter(Boolean);
  let count = tokens.length;
  const heading: ParsedHeading = { int_ext: "", time_label: "", location: "", title: "" };
  while (
    count > 1 &&
    (heading.time_label === "" || heading.int_ext === "") &&
    setSpacedSegment(heading, tokens[count - 1] ?? "")
  ) {
    count--;
  }
  if (
    count === tokens.length ||
    (!numbered && (heading.time_label === "" || heading.int_ext === ""))
  )
    return undefined;
  heading.location = tokens.slice(0, count).join("·");
  return heading;
}

function parseHeading(source: string): ParsedHeading | undefined {
  const english = englishHeading.exec(source);
  if (english) {
    return {
      int_ext: english[1]?.toUpperCase() === "EXT" ? "exterior" : "interior",
      time_label: english[3]?.toUpperCase() === "NIGHT" ? "夜" : "日",
      location: (english[2] ?? "").trim(),
      title: "",
    };
  }
  const numbered = dottedNumberedHeading.exec(source);
  if (numbered) {
    const heading: ParsedHeading = { int_ext: "", time_label: "", location: "", title: "" };
    for (const token of (numbered[1] ?? "").trim().split(timeSplit)) {
      if (!setHeadingIntExt(heading, token) && token !== "") heading.time_label = token;
    }
    heading.location = (numbered[2] ?? "").trim();
    return heading;
  }
  const sceneNumber = numberedSceneHeading.exec(source);
  if (sceneNumber) return parseNumberedHeading(sceneNumber[1] ?? "");
  if (bareSceneNumber.test(source)) {
    return { int_ext: "", time_label: "", location: "", title: "" };
  }
  const dotted = parseDottedHeading(source);
  if (dotted) return dotted;
  return parseSpacedHeading(source);
}

function notSpeaker(name: string): boolean {
  return reservedLabels.has(name) || shotLabel.test(name);
}

function splitNameExt(name: string): { name: string; ext: "" | "OS" | "VO" } {
  if (runeLength(name) <= 2) return { name, ext: "" };
  const tail = name.slice(-2);
  const upper = tail.toUpperCase();
  if (upper !== "OS" && upper !== "VO") return { name, ext: "" };
  const rest = name.slice(0, -2);
  const last = Array.from(rest).at(-1) ?? "";
  const code = last.codePointAt(0) ?? 0;
  if (code >= 0x80 || !/\p{L}/u.test(last)) return { name: rest, ext: upper };
  return { name, ext: "" };
}

function splitTags(value: string): { ext: "" | "OS" | "VO"; paren: string } {
  let ext: "" | "OS" | "VO" = "";
  const rest: string[] = [];
  for (const raw of value.split(/[，,]/u)) {
    const tag = raw.trim();
    const upper = tag.toUpperCase();
    if (tag === "") continue;
    if (upper === "OS" || upper === "VO") ext = upper;
    else if (tag === "画外音" || tag === "旁白") ext = "VO";
    else if (tag === "内心独白" || tag === "心声" || tag === "内心") ext = "OS";
    else rest.push(tag);
  }
  return { ext, paren: rest.join("，") };
}

function splitList(value: string): string[] {
  return value
    .split(listSplit)
    .map((item) => item.replace(/^[。.．；;：:！!？?]+|[。.．；;：:！!？?]+$/gu, "").trim())
    .filter(Boolean);
}

function isStructural(line: string): boolean {
  if (
    line.startsWith("【") ||
    actionMarker.test(line) ||
    transition.test(line) ||
    castLine.test(line) ||
    propsLine.test(line)
  )
    return true;
  const speech = dialogue.exec(line);
  if (speech && !notSpeaker(speech[1] ?? "")) return true;
  const speaker = standaloneSpeaker.exec(line);
  return Boolean(speaker && !notSpeaker(speaker[1] ?? ""));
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

export function importDramaScriptMarkdown(
  markdown: string,
  script: StructuredDramaScript,
): StructuredDramaEpisodeScript {
  const scenes: StructuredDramaScriptScene[] = [];
  const warnings: string[] = [];
  const lines = markdown.replace(/\r\n?/gu, "\n").split("\n");
  const firstScene = lines.findIndex((raw) => Boolean(parseHeading(normalizeLine(raw))));
  let heading: string | undefined;
  let preface: string | undefined;
  if (firstScene >= 0) {
    const prefaceLines: string[] = [];
    for (const raw of lines.slice(0, firstScene)) {
      const line = cleanMarkdownLine(raw);
      if (!line && !prefaceLines.length) continue;
      if (!heading && episodeLine.test(line)) {
        heading = line;
        continue;
      }
      prefaceLines.push(raw);
    }
    while (prefaceLines.length && !prefaceLines.at(-1)?.trim()) prefaceLines.pop();
    if (prefaceLines.some((line) => line.trim())) preface = prefaceLines.join("\n");
  }
  let current: StructuredDramaScriptScene | undefined;
  let extraNames: string[] = [];
  let pending: { raw: string; name: string; ext: "" | "OS" | "VO"; paren: string } | undefined;
  let speaking = false;
  const warn = (lineNo: number, message: string) => {
    if (warnings.length < 100) warnings.push(`第 ${lineNo} 行：${message}`.slice(0, 500));
  };
  const add = (
    type: DramaScriptElementType,
    textValue = "",
    characterId = "",
    extension: "" | "OS" | "VO" = "",
  ) => {
    current?.elements.push(element(script, type, textValue, characterId, extension));
  };
  const closeScene = () => {
    if (!current) return;
    const speakers = new Set(
      current.elements
        .filter((item) => item.type === "character" && item.character_id)
        .map((item) => item.character_id),
    );
    const seen = new Set<string>();
    for (const name of extraNames) {
      if (!name) continue;
      const characterId = resolveEntity(script, "character", name);
      if (!characterId || speakers.has(characterId) || seen.has(characterId)) continue;
      seen.add(characterId);
      current.extra_character_ids.push(characterId);
    }
    scenes.push(current);
    current = undefined;
    extraNames = [];
  };
  const openScene = (parsed: ParsedHeading) => {
    closeScene();
    current = {
      id: allocateId(script, "scene"),
      int_ext: parsed.int_ext,
      time_label: parsed.time_label,
      location_id: parsed.location ? resolveEntity(script, "location", parsed.location) : "",
      title: parsed.title,
      summary: "",
      emotions: [],
      extra_character_ids: [],
      props: [],
      elements: [],
    };
  };
  const ensureScene = (lineNo: number) => {
    if (current) return current;
    openScene({ int_ext: "", time_label: "", location: "", title: "" });
    warn(lineNo, "场次标题之前的内容已放进一个没有地点的场次");
    return current;
  };
  const flushPending = () => {
    if (!pending) return;
    add("action", pending.raw);
    pending = undefined;
  };
  const continueSpeech = (line: string): boolean => {
    if (!pending && !speaking) return false;
    if (isStructural(line)) return false;
    if (pending) {
      const speaker = pending;
      const characterId = resolveEntity(script, "character", speaker.name);
      if (!characterId) {
        flushPending();
        return false;
      }
      pending = undefined;
      add("character", "", characterId, speaker.ext);
      if (speaker.paren) add("parenthetical", speaker.paren);
      let text = line;
      const lead = leadParenthetical.exec(line);
      if (lead && (lead[2] ?? "").trim() !== "") {
        add("parenthetical", (lead[1] ?? "").trim());
        text = lead[2] ?? "";
      }
      add("dialogue", text.trim());
      speaking = true;
      return true;
    }
    const elements = current?.elements;
    const last = elements?.[elements.length - 1];
    if (last) last.text += line;
    return true;
  };
  const meta = (line: string): boolean => {
    const cast = castLine.exec(line);
    if (cast) {
      extraNames.push(...splitList(cast[1] ?? ""));
      return true;
    }
    const props = propsLine.exec(line);
    if (props) {
      for (const name of (props[1] ?? "").split(propSplit)) {
        const trimmed = name.trim();
        if (trimmed && current) current.props.push(trimmed);
      }
      return true;
    }
    return false;
  };
  const marker = (line: string): boolean => {
    if (line === "【闪回】") {
      add("flashback_start");
      return true;
    }
    if (line === "【闪回结束】") {
      add("flashback_end");
      return true;
    }
    if (flashbackOut.test(line)) {
      add("flashback_end");
      add("action", line);
      return true;
    }
    if (flashbackIn.test(line)) {
      add("flashback_start");
      add("action", line);
      return true;
    }
    const screen = screenMarker.exec(line);
    if (screen) {
      const rest = (screen[1] ?? "").trim();
      if (rest) add("action", rest);
      return true;
    }
    const subtitle = subtitleMarker.exec(line);
    if (subtitle) {
      add("subtitle", (subtitle[1] ?? "").trim());
      return true;
    }
    const shot = shotMarker.exec(line);
    if (shot) {
      add("shot", (shot[1] ?? "").trim());
      return true;
    }
    const note = noteMarker.exec(line);
    if (note) {
      add("note", (note[1] ?? "").trim());
      return true;
    }
    const action = actionMarker.exec(line);
    if (action) {
      add("action", (action[1] ?? "").trim());
      return true;
    }
    if (transition.test(line)) {
      add("transition", line);
      return true;
    }
    return false;
  };
  const speech = (line: string): boolean => {
    const match = dialogue.exec(line);
    if (!match || notSpeaker(match[1] ?? "")) return false;
    const { name, ext: suffix } = splitNameExt(match[1] ?? "");
    const characterId = resolveEntity(script, "character", name);
    if (!characterId) return false;
    const { ext: tagExt, paren } = splitTags(match[2] ?? "");
    add("character", "", characterId, tagExt || suffix);
    if (paren) add("parenthetical", paren);
    add("dialogue", (match[3] ?? "").trim());
    return true;
  };
  const speaker = (line: string): boolean => {
    const match = standaloneSpeaker.exec(line);
    if (!match || notSpeaker(match[1] ?? "")) return false;
    const { name, ext: suffix } = splitNameExt(match[1] ?? "");
    const { ext: tagExt, paren } = splitTags(match[2] ?? "");
    pending = { raw: line, name, ext: tagExt || suffix, paren };
    return true;
  };
  for (const [lineIndex, raw] of lines.entries()) {
    const no = lineIndex + 1;
    if (firstScene >= 0 && lineIndex < firstScene) continue;
    const line = normalizeLine(raw);
    if (!line) {
      speaking = false;
      continue;
    }
    if (episodeLine.test(line)) continue;
    const parsedHeading = parseHeading(line);
    if (parsedHeading) {
      flushPending();
      speaking = false;
      openScene(parsedHeading);
      continue;
    }
    ensureScene(no);
    if (continueSpeech(line)) continue;
    flushPending();
    speaking = false;
    if (meta(line) || marker(line) || speech(line) || speaker(line)) continue;
    add("action", line);
    warn(no, "未识别的行已作为动作保存");
  }
  flushPending();
  closeScene();
  return { ...(heading && { heading }), ...(preface && { preface }), scenes, warnings };
}

// ---- 场内顺序校验与闪回修复 ----

export type DramaScriptValidationError = {
  scene: number;
  element: number;
  message: string;
};

function isSpeechType(type: DramaScriptElementType): boolean {
  return type === "character" || type === "parenthetical" || type === "dialogue";
}

function followedByDialogue(
  elements: readonly StructuredDramaScriptElement[],
  index: number,
): boolean {
  for (let next = index + 1; next < elements.length; next++) {
    const item = elements[next];
    if (!item) continue;
    if (item.type === "parenthetical") continue;
    return item.type === "dialogue";
  }
  return false;
}

function speechProblem(
  elements: readonly StructuredDramaScriptElement[],
  index: number,
  item: StructuredDramaScriptElement,
): string {
  if (item.type === "character") {
    if (!item.character_id) return "角色行没有选人物";
    if (!followedByDialogue(elements, index)) return "角色行后面没有台词";
  }
  if (item.type === "parenthetical" || item.type === "dialogue") {
    const previous = elements[index - 1];
    if (index === 0 || !previous || !isSpeechType(previous.type)) return "台词前面没有角色行";
    if (item.type === "parenthetical" && !followedByDialogue(elements, index))
      return "括号后面没有台词";
  }
  return "";
}

function flashbackProblem(
  elements: readonly StructuredDramaScriptElement[],
): { element: number; message: string } | null {
  let open = -1;
  for (let index = 0; index < elements.length; index++) {
    const item = elements[index];
    if (!item) continue;
    if (item.type === "flashback_start") {
      if (open >= 0) return { element: index, message: "闪回不能嵌套" };
      open = index;
    } else if (item.type === "flashback_end") {
      if (open < 0) return { element: index, message: "闪回结束前没有闪回" };
      open = -1;
    }
  }
  if (open >= 0) return { element: open, message: "闪回没有结束" };
  return null;
}

export function validateDramaScenes(
  scenes: readonly StructuredDramaScriptScene[],
): DramaScriptValidationError | null {
  for (let sceneIndex = 0; sceneIndex < scenes.length; sceneIndex++) {
    const elements = scenes[sceneIndex]?.elements ?? [];
    for (let elementIndex = 0; elementIndex < elements.length; elementIndex++) {
      const item = elements[elementIndex];
      if (!item) continue;
      const message = speechProblem(elements, elementIndex, item);
      if (message) return { scene: sceneIndex, element: elementIndex, message };
    }
    const flashback = flashbackProblem(elements);
    if (flashback) return { scene: sceneIndex, ...flashback };
  }
  return null;
}

function repairFlashbacks(
  elements: readonly StructuredDramaScriptElement[],
): StructuredDramaScriptElement[] {
  const drop = new Set<number>();
  let open = -1;
  for (let index = 0; index < elements.length; index++) {
    const item = elements[index];
    if (!item) continue;
    if (item.type === "flashback_start") {
      if (open >= 0) drop.add(open);
      open = index;
    } else if (item.type === "flashback_end") {
      if (open < 0) drop.add(index);
      else open = -1;
    }
  }
  if (open >= 0) drop.add(open);
  return elements.filter((_, index) => !drop.has(index)).map((item) => ({ ...item }));
}

/** 丢掉不成对的闪回标记（只有开始、只有结束、嵌套的外层开始），返回新数组，不改入参。 */
export function repairDramaScenes(
  scenes: readonly StructuredDramaScriptScene[],
): StructuredDramaScriptScene[] {
  return scenes.map((scene) => ({ ...scene, elements: repairFlashbacks(scene.elements) }));
}

/** 编辑器用：第 index 行能否改成目标类型，返回不能的原因（空串表示可以）。 */
export function dramaScriptElementCanType(
  elements: readonly StructuredDramaScriptElement[],
  index: number,
  type: DramaScriptElementType,
): string {
  const previous = elements[index - 1];
  const next = elements[index + 1];
  if (
    (type === "parenthetical" || type === "dialogue") &&
    !(previous && isSpeechType(previous.type))
  )
    return "前面要先有角色行";
  if (next && (next.type === "parenthetical" || next.type === "dialogue") && !isSpeechType(type))
    return "后面还挂着台词，先改掉台词";
  return "";
}

/** 编辑器用：第 index 行能否删除，返回不能的原因（空串表示可以）。 */
export function dramaScriptElementCanDelete(
  elements: readonly StructuredDramaScriptElement[],
  index: number,
): string {
  const previous = elements[index - 1];
  const next = elements[index + 1];
  if (elements.length === 1) return "一场至少保留一行";
  if (
    next &&
    (next.type === "parenthetical" || next.type === "dialogue") &&
    !(previous && isSpeechType(previous.type))
  )
    return "后面还挂着台词，先删掉台词";
  return "";
}

// ---- 实体引用 ----

export function dramaScriptEntityReferences(
  script: StructuredDramaScript,
  entityId: string,
): { episode: number; scene: number }[] {
  const out: { episode: number; scene: number }[] = [];
  if (!entityId) return out;
  for (const [key, episode] of Object.entries(script.episodes)) {
    const episodeNo = Number(key);
    for (let sceneIndex = 0; sceneIndex < episode.scenes.length; sceneIndex++) {
      const scene = episode.scenes[sceneIndex];
      if (!scene) continue;
      const referenced =
        scene.location_id === entityId ||
        scene.extra_character_ids.includes(entityId) ||
        scene.elements.some((item) => item.character_id === entityId);
      if (referenced) out.push({ episode: episodeNo, scene: sceneIndex });
    }
  }
  return out;
}

export function dramaScriptEntityReferenced(
  script: StructuredDramaScript,
  entityId: string,
): boolean {
  return dramaScriptEntityReferences(script, entityId).length > 0;
}

// ---- 整集重写合并（LCS 配对与备注锚点） ----

export type DramaScriptMergeStats = {
  kept: number;
  modified: number;
  added: number;
  deleted: number;
};

function sceneKey(scene: StructuredDramaScriptScene): string {
  return `${scene.int_ext}\u0000${scene.time_label}\u0000${scene.location_id}`;
}

function elementKey(item: StructuredDramaScriptElement): string {
  return `${item.type}\u0000${item.character_id}\u0000${item.text}`;
}

function lcsPairs(
  oldElements: readonly StructuredDramaScriptElement[],
  newElements: readonly StructuredDramaScriptElement[],
): [number, number][] {
  const rows = oldElements.length;
  const cols = newElements.length;
  const width = cols + 1;
  const dp = new Uint16Array((rows + 1) * width);
  for (let i = rows - 1; i >= 0; i--) {
    const oldItem = oldElements[i];
    if (!oldItem) continue;
    for (let j = cols - 1; j >= 0; j--) {
      const newItem = newElements[j];
      if (!newItem) continue;
      dp[i * width + j] =
        elementKey(oldItem) === elementKey(newItem)
          ? (dp[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(dp[(i + 1) * width + j] ?? 0, dp[i * width + j + 1] ?? 0);
    }
  }
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    const oldItem = oldElements[i];
    const newItem = newElements[j];
    if (!oldItem || !newItem) break;
    if (elementKey(oldItem) === elementKey(newItem)) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if ((dp[(i + 1) * width + j] ?? 0) >= (dp[i * width + j + 1] ?? 0)) {
      i++;
    } else {
      j++;
    }
  }
  return pairs;
}

function pairGap(
  oldElements: readonly StructuredDramaScriptElement[],
  out: StructuredDramaScriptElement[],
  usedOld: boolean[],
  matched: boolean[],
  from: [number, number],
  to: [number, number],
  stats: DramaScriptMergeStats,
) {
  for (let j = from[1] + 1; j < to[1]; j++) {
    const next = out[j];
    if (!next) continue;
    for (let i = from[0] + 1; i < to[0]; i++) {
      const oldItem = oldElements[i];
      if (!oldItem || usedOld[i]) continue;
      if (oldItem.type !== next.type || oldItem.character_id !== next.character_id) continue;
      out[j] = { ...oldItem, ...next, id: oldItem.id };
      usedOld[i] = true;
      matched[j] = true;
      stats.modified++;
      break;
    }
  }
}

function mergeElements(
  oldElements: readonly StructuredDramaScriptElement[],
  newElements: readonly StructuredDramaScriptElement[],
  stats: DramaScriptMergeStats,
): StructuredDramaScriptElement[] {
  const out = newElements.map((item) => ({ ...item }));
  const pairs = lcsPairs(oldElements, newElements);
  const usedOld = new Array<boolean>(oldElements.length).fill(false);
  const matched = new Array<boolean>(out.length).fill(false);
  for (const [oldIndex, newIndex] of pairs) {
    const oldItem = oldElements[oldIndex];
    const next = out[newIndex];
    if (!oldItem || !next) continue;
    out[newIndex] = { ...oldItem, ...next, id: oldItem.id };
    usedOld[oldIndex] = true;
    matched[newIndex] = true;
    stats.kept++;
  }
  const bounds: [number, number][] = [[-1, -1], ...pairs, [oldElements.length, out.length]];
  for (let index = 0; index + 1 < bounds.length; index++) {
    const from = bounds[index];
    const to = bounds[index + 1];
    if (from && to) pairGap(oldElements, out, usedOld, matched, from, to, stats);
  }
  for (let index = 0; index < out.length; index++) {
    if (!matched[index]) stats.added++;
  }
  for (let index = 0; index < oldElements.length; index++) {
    if (!usedOld[index]) stats.deleted++;
  }
  return out;
}

function mergeScene(
  oldScene: StructuredDramaScriptScene,
  newScene: StructuredDramaScriptScene,
  stats: DramaScriptMergeStats,
): StructuredDramaScriptScene {
  const oldElements = oldScene.elements.filter((item) => item.type !== "note");
  return {
    ...oldScene,
    ...newScene,
    id: oldScene.id,
    title: oldScene.title,
    summary: oldScene.summary,
    emotions: oldScene.emotions,
    elements: mergeElements(oldElements, newScene.elements, stats),
  };
}

function insertAfterAnchor(
  scene: StructuredDramaScriptScene,
  before: readonly StructuredDramaScriptElement[],
  note: StructuredDramaScriptElement,
): boolean {
  for (let index = before.length - 1; index >= 0; index--) {
    const anchor = before[index];
    if (!anchor || anchor.type === "note" || !anchor.id) continue;
    const at = scene.elements.findIndex((item) => item.id === anchor.id);
    if (at < 0) continue;
    let position = at + 1;
    while (position < scene.elements.length) {
      const item = scene.elements[position];
      if (!item || !["parenthetical", "dialogue", "note"].includes(item.type)) break;
      position++;
    }
    scene.elements.splice(position, 0, { ...note });
    return true;
  }
  return false;
}

function placeNotes(
  oldScene: StructuredDramaScriptScene,
  matchedScene: boolean,
  out: StructuredDramaScriptScene[],
  stats: DramaScriptMergeStats,
): number {
  let target = -1;
  if (matchedScene) target = out.findIndex((scene) => scene.id === oldScene.id);
  let lost = 0;
  let head = 0;
  for (let index = 0; index < oldScene.elements.length; index++) {
    const item = oldScene.elements[index];
    if (item?.type !== "note") continue;
    if (target >= 0) {
      const scene = out[target];
      if (!scene) continue;
      if (!insertAfterAnchor(scene, oldScene.elements.slice(0, index), item)) {
        scene.elements.splice(head, 0, { ...item });
        head++;
      }
    } else if (out.length > 0) {
      out[0]?.elements.splice(head, 0, { ...item });
      head++;
      lost++;
    } else {
      continue;
    }
    stats.kept++;
  }
  return lost;
}

export function mergeDramaScenes(
  oldScenes: readonly StructuredDramaScriptScene[],
  newScenes: readonly StructuredDramaScriptScene[],
): {
  scenes: StructuredDramaScriptScene[];
  stats: DramaScriptMergeStats;
  warnings: string[];
} {
  const stats: DramaScriptMergeStats = { kept: 0, modified: 0, added: 0, deleted: 0 };
  const used = new Array<boolean>(oldScenes.length).fill(false);
  const out: StructuredDramaScriptScene[] = new Array(newScenes.length);
  for (let index = 0; index < newScenes.length; index++) {
    const next = newScenes[index];
    if (!next) continue;
    const oldIndex = oldScenes.findIndex(
      (candidate, candidateIndex) =>
        !used[candidateIndex] && sceneKey(candidate) === sceneKey(next),
    );
    if (oldIndex < 0) {
      out[index] = { ...next, elements: next.elements.map((item) => ({ ...item })) };
      stats.added += next.elements.length;
      continue;
    }
    used[oldIndex] = true;
    const oldScene = oldScenes[oldIndex];
    out[index] = oldScene ? mergeScene(oldScene, next, stats) : next;
  }
  let lost = 0;
  for (let oldIndex = 0; oldIndex < oldScenes.length; oldIndex++) {
    const oldScene = oldScenes[oldIndex];
    if (!oldScene) continue;
    if (!used[oldIndex])
      stats.deleted += oldScene.elements.filter((item) => item.type !== "note").length;
    lost += placeNotes(oldScene, used[oldIndex] ?? false, out, stats);
  }
  const warnings = lost > 0 ? [`${lost} 条备注的原位置已删除，已移到第一场开头`] : [];
  return { scenes: out, stats, warnings };
}

export function mergeDramaEpisode(
  previous: StructuredDramaEpisodeScript | undefined,
  parsed: StructuredDramaEpisodeScript,
): {
  episode: StructuredDramaEpisodeScript;
  stats: DramaScriptMergeStats;
  warnings: string[];
} {
  if (!previous) {
    return {
      episode: parsed,
      stats: { kept: 0, modified: 0, added: 0, deleted: 0 },
      warnings: [],
    };
  }
  const merged = mergeDramaScenes(previous.scenes, parsed.scenes);
  const warnings = [...parsed.warnings];
  for (const warning of merged.warnings) {
    if (warnings.length < 100) warnings.push(warning.slice(0, 500));
  }
  return {
    episode: { ...previous, ...parsed, scenes: merged.scenes, warnings },
    stats: merged.stats,
    warnings: merged.warnings,
  };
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
  const repaired = { ...parsed, scenes: repairDramaScenes(parsed.scenes) };
  script.episodes[key] = mergeDramaEpisode(before, repaired).episode;
  return true;
}

export function ensureStructuredDramaScript(document: StructuredDramaDocumentLike): boolean {
  let changed = false;
  if (!document.structured_script) {
    document.structured_script = { schema_version: 1, next_id: 1, entities: [], episodes: {} };
    for (const episode of document.episodes) {
      syncStructuredDramaEpisode(document, episode.episode_no, episode.script_md);
    }
    changed = true;
  }
  if (!document.script_bios_imported) {
    if (importDramaBios(document.structured_script, document.characters_md ?? "")) changed = true;
    document.script_bios_imported = true;
    changed = true;
  }
  return changed;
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
    const castIds: string[] = [];
    const seen = new Set<string>();
    for (const item of scene.elements) {
      if (item.type === "character" && item.character_id && !seen.has(item.character_id)) {
        seen.add(item.character_id);
        castIds.push(item.character_id);
      }
    }
    for (const value of scene.extra_character_ids) {
      if (!seen.has(value)) {
        seen.add(value);
        castIds.push(value);
      }
    }
    const castNames = castIds.map((value) => entityName(script, value)).filter(Boolean);
    if (castNames.length) lines.push(`人物：${castNames.join("、")}`);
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
