type BoardLayout = "2x2" | "3x2" | "3x3";
export function boardTemplateError(body: string): string | undefined {
  const placeholders = /\{\{([^{}]*)\}\}/g;
  for (const match of body.matchAll(placeholders)) {
    if (!["格数", "列数", "行数", "比例", "画面"].includes(match[1] ?? ""))
      return `不认识的占位符 ${match[0]}`;
  }
  if (/\{\{|\}\}/.test(body.replace(placeholders, "")))
    return "占位符没写完整，花括号要成对写成 {{名字}}";
  if (!body.includes("{{画面}}")) return "故事板提示词必须保留 {{画面}}";
}
const BOARD_SHOTS_PLACEHOLDER = "{{画面}}";
export const boardTemplate = `请根据下面的片段内容，生成一张手绘风格分镜稿。
该分镜稿使用 {{列数}} 列 {{行数}} 行的布局，共 {{格数}} 格，整图比例 {{比例}}，从左到右、从上到下依次对应下面的镜头，格与格之间用细线隔开，没用到的格子留白。
要求
1. 铅笔单线条线稿，不追求精细光影和色彩，重点突出角色动作与镜头节奏。
2. 每个镜头都标注镜头类型（如低角度、极端广角、手持近景）、表演提示、音效说明，写在对应的格子里，并在格子右上角标出编号。
3. 这些镜头要完整串联，顺序通顺、逻辑严密，通过镜头切换和动作衔接构建出流畅的动作逻辑。
{{画面}}
保持人物与参考图完全一致，面部特征100%相同，保持相同的骨骼结构、眼间距和下颚几何形状，禁止美化，禁止改变年龄`;
export const BOARD_RATIO = "16:9";

const MAX_CELLS = 9;

export type PromptLang = "zh" | "en";
export function promptLang(prompt: string): PromptLang {
  const body = prompt
    .replace(/<d>[\s\S]*?<\/d>/g, "")
    .replace(/@\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/"[^"\n]*"|“[^”\n]*”/g, "");
  const han = body.match(/\p{Script=Han}/gu)?.length ?? 0;
  const latin = body.match(/[A-Za-z]/g)?.length ?? 0;
  return latin > han * 3 ? "en" : "zh";
}
export function boardLine(shots: number, ratio: string, lang: PromptLang = "zh"): string {
  const { cols, rows } = boardLayout(shots);
  const cells = cols * rows;
  const counted = shots > 0 && shots <= MAX_CELLS;
  const spare = counted && shots < cells;
  const reframe = ratio && ratio !== BOARD_RATIO ? ratio : "";
  if (lang === "en") {
    const order = !counted
      ? "the panels correspond to the shots below in order"
      : shots === 1
        ? "panel 1 corresponds to the shot below"
        : `panels 1-${shots} correspond to shots 1-${shots} below`;
    const rest = !spare
      ? ""
      : shots + 1 === cells
        ? `; ignore panel ${cells}`
        : `; ignore panels ${shots + 1}-${cells}`;
    return (
      `Image 1 is the storyboard grid for this segment. Read it left to right, top to bottom: ${order}${rest}. ` +
      "Use each panel only for composition, character blocking, shot size and continuity between shots; " +
      "character appearance, costumes and set details follow the other reference images and the text. " +
      (reframe ? `Reframe for ${reframe}. ` : "") +
      "The video is continuous footage in the style described below, with no grid lines, borders, panel numbers or annotation text, " +
      "and does not copy the storyboard's own linework or colors."
    );
  }
  const order = !counted
    ? "各格依次对应下面的各个镜头"
    : shots === 1
      ? "第1格对应下面的镜头"
      : `第1到第${shots}格依次对应下面的第1到第${shots}个镜头`;
  const rest = !spare
    ? ""
    : `，${shots + 1 === cells ? `第${cells}格` : `第${shots + 1}到第${cells}格`}不用`;
  return (
    `图片1是本段的分镜宫格图，按从左到右、从上到下的编号顺序，${order}${rest}；` +
    "只参考每格的构图、人物站位、景别和镜头衔接，人物形象、服装和场景细节以其他参考图和文字描述为准。" +
    `${reframe ? `成片按 ${reframe} 画幅重新构图，` : "成片"}是完整连续的画面，画风按下面写的生成，` +
    "不出现宫格线、边框、格子编号和批注文字，也不沿用宫格图本身的笔触和色调。"
  );
}

const SHOT_RE = /^\s*\d+(?:\.\d+)?\s*[-–~]\s*\d+(?:\.\d+)?\s*秒\s*[:：]\s*(.*)$/;
const SPOKEN_RE = /^(台词|对白|旁白|画外音|声音|音效|环境声)/;
/**
 * 完整台词：「说话人（语气）：『原文』」。括号整体属于说话人，因此括号里的逗号不会截断匹配。
 * 用句号替换整段台词，确保台词后的终点画面仍能作为下一句保留。
 */
const SPEECH_RE = /(?:[^。！？!?；;，,（(]|[（(][^）)]*[）)])*[:：]\s*『[^』]*』/g;

function section(prompt: string, name: string): string {
  const line = prompt.split("\n").find((item) => item.trim().startsWith(`【${name}】`));
  return line
    ? line
        .trim()
        .slice(name.length + 2)
        .trim()
    : "";
}

function visual(text: string): string {
  return text
    .replace(SPEECH_RE, "。")
    .split("。")
    .map((part) => part.trim().replace(/[，,、；;]+$/, ""))
    .filter((part) => part && !/[『』]/.test(part) && !SPOKEN_RE.test(part))
    .map((part) => `${part}。`)
    .join("");
}

export function shotLines(prompt: string): string[] {
  const lines = prompt.split("\n");
  const start = lines.findIndex((line) => line.trim().startsWith("【时间轴】"));
  if (start < 0) return [];
  const out: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim().startsWith("【")) break;
    const match = line.match(SHOT_RE);
    if (match) out.push(visual(match[1] ?? ""));
  }
  return out;
}

export function boardLayout(shots: number): { layout: BoardLayout; cols: number; rows: number } {
  if (shots <= 4) return { layout: "2x2", cols: 2, rows: 2 };
  if (shots <= 6) return { layout: "3x2", cols: 3, rows: 2 };
  return { layout: "3x3", cols: 3, rows: 3 };
}

/** 故事板覆盖的镜头：[Shot 1] / [Shot 1] to [Shot N]；镜头数不明或多于宫格时为 null */
function h3ShotScope(shots: number): string | null {
  if (shots <= 0 || shots > 9) return null;
  return shots === 1 ? "[Shot 1]" : `[Shot 1] to [Shot ${shots}]`;
}

/**
 * H3 全参考写法下故事板的两行说明：subject_definitions 里的定义行和 retention_analysis 里的保留说明。
 * 宫格按从左到右、从上到下一格一镜，镜头比格子少时点明多出的格子不用；宫格固定横版，成片画幅不同时写明重新构图；
 * 画风按 detailed_description，宫格线、边框、编号、批注和宫格本身的笔触色调不进成片。
 * @param shots 出图时数出的镜头数；0 = 没识别到
 * @param ratio 成片画幅
 * @param picture 故事板在参考图里的编号（从 1 起）
 */
export function h3BoardLines(
  shots: number,
  ratio: string,
  picture: number,
): { definition: string; retention: string } {
  const label = `<Picture ${picture}>`;
  const scope = h3ShotScope(shots);
  const { cols, rows } = boardLayout(shots);
  const cells = cols * rows;
  let definition: string;
  if (!scope) {
    definition = `${label} is a storyboard reference for the shots of this video, defining their viewpoint, subject placement, shot size, shot order and continuity between shots; its panels read left to right, top to bottom in shot order.`;
  } else {
    const spare =
      shots + 1 === cells
        ? `; panel ${cells} is unused`
        : shots < cells
          ? `; panels ${shots + 1}-${cells} are unused`
          : "";
    definition =
      shots === 1
        ? `${label} is a storyboard reference for [Shot 1], defining its viewpoint, subject placement and shot size; panel 1 maps to [Shot 1]${spare}.`
        : `${label} is a storyboard reference for ${scope}, defining their viewpoint, subject placement, shot size, shot order and continuity between shots; its panels read left to right, top to bottom, with panel N mapping to [Shot N]${spare}.`;
  }
  const reframe = ratio && ratio !== BOARD_RATIO ? `, reframed for ${ratio}` : "";
  const retention =
    `${label} (storyboard for ${scope ?? "all shots"}): partially_preserved - viewpoint, subject placement, shot size, shot order and continuity between shots follow the panels${reframe}; ` +
    "character appearance, costumes and set details follow the subject definitions, the video is rendered in the style described in detailed_description, " +
    "and the storyboard's grid lines, borders, panel numbers, annotation text, linework and colors do not appear in the video.";
  return { definition, retention };
}

export function boardPrompt(
  prompt: string,
  template: string = boardTemplate,
): {
  text: string;
  layout: BoardLayout;
  shotCount: number;
  notice: string;
} {
  const shots = shotLines(prompt);
  const { layout, cols, rows } = boardLayout(shots.length);
  const cells = cols * rows;
  let notice = "";
  let body: string;
  if (shots.length === 0) {
    notice = "没识别到时间轴，按 4 格生成";
    body = `按下面的片段内容拆成 ${cells} 个镜头：\n${prompt.trim()}`;
  } else {
    const shown =
      shots.length > MAX_CELLS
        ? [...shots.slice(0, MAX_CELLS - 1), shots.slice(MAX_CELLS - 1).join("；")]
        : shots;
    if (shots.length > MAX_CELLS) {
      notice = `镜头过多（${shots.length} 个），第 9 格合并了剩下的镜头，建议拆段`;
    }
    body = [
      ...[
        ["画面风格", section(prompt, "画幅风格")],
        ["场景与光", section(prompt, "场景与光")],
        ["人物与道具", section(prompt, "参考与人物")],
        ["站位", section(prompt, "站位")],
      ]
        .filter(([, value]) => value)
        .map(([name, value]) => `${name}：${value}`),
      "镜头：",
      ...shown.map((shot, index) => `${index + 1}. ${shot}`),
    ].join("\n");
  }
  const values: Record<string, string> = {
    格数: String(cells),
    列数: String(cols),
    行数: String(rows),
    比例: BOARD_RATIO,
  };
  const base = template.trim() || BOARD_SHOTS_PLACEHOLDER;
  const filled = base.split(BOARD_SHOTS_PLACEHOLDER).join("\u0000");
  const text = filled
    .replace(/\{\{(格数|列数|行数|比例)\}\}/g, (token, name: string) => values[name] ?? token)
    .split("\u0000")
    .join(body);
  return {
    text: base.includes(BOARD_SHOTS_PLACEHOLDER) ? text : `${text}\n${body}`,
    layout,
    shotCount: shots.length,
    notice,
  };
}
