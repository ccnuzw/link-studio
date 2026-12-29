import { expect, test } from "vitest";
import {
  cleanDramaScriptAliases,
  dramaScriptEntityCollision,
  ensureStructuredDramaScript,
  exportDramaScriptMarkdown,
  importDramaScriptMarkdown,
  mergeDramaScriptEntity,
  type StructuredDramaDocumentLike,
  type StructuredDramaScript,
  syncStructuredDramaEpisode,
} from "../../packages/link-studio-core/src/drama-script";

test("Markdown 导入生成稳定实体场次元素 ID，重复同步保留 ID 与未知字段", () => {
  const document: StructuredDramaDocumentLike = {
    episodes: [
      {
        episode_no: 1,
        script_md:
          "第 1 集 夜航\n\n开场旁白：旧港只剩一盏灯。\n## 1-1 夜/外 · 码头\n阿遥（VO）：船要开了。\n△ 风很大。",
      },
    ],
  };
  expect(ensureStructuredDramaScript(document)).toBe(true);
  const first = document.structured_script?.episodes["1"];
  expect(first).toMatchObject({
    heading: "第 1 集 夜航",
    preface: "开场旁白：旧港只剩一盏灯。",
  });
  expect(first?.scenes).toHaveLength(1);
  const sceneId = first?.scenes[0]?.id;
  const elementIds = first?.scenes[0]?.elements.map((item) => item.id);
  if (!first?.scenes[0]) throw new Error("缺少场次");
  Object.assign(first.scenes[0], { vendor_scene_meta: { beat: "opening" } });
  Object.assign(first.scenes[0].elements[0] ?? {}, { vendor_element_meta: "keep" });

  syncStructuredDramaEpisode(
    document,
    1,
    "第 1 集 夜航\n\n开场旁白：旧港只剩一盏灯。\n## 1-1 夜/外 · 码头\n阿遥（VO）：船马上要开了。\n△ 风很大。",
  );
  const second = document.structured_script?.episodes["1"];
  expect(second?.scenes[0]?.id).toBe(sceneId);
  expect(second?.scenes[0]).toMatchObject({ vendor_scene_meta: { beat: "opening" } });
  expect(second?.scenes[0]?.elements[0]).toMatchObject({
    id: elementIds?.[0],
    vendor_element_meta: "keep",
  });
  expect(second?.scenes[0]?.elements[1]?.id).toBe(elementIds?.[1]);
});

test("结构化场次保留本地元数据与 timing，导出 Markdown 不泄露作者备注", () => {
  const script: StructuredDramaScript = {
    schema_version: 1,
    next_id: 20,
    entities: [
      {
        id: "ls_entity_1",
        type: "character",
        name: "阿遥",
        aliases: [],
        note: "",
        canvas_node_id: "",
        confirmed: true,
      },
      {
        id: "ls_entity_2",
        type: "location",
        name: "码头",
        aliases: [],
        note: "",
        canvas_node_id: "",
        confirmed: true,
      },
    ],
    episodes: {},
  };
  const episode = importDramaScriptMarkdown("1-1 夜/外 · 码头\n阿遥：走。", script);
  const scene = episode.scenes[0];
  if (!scene) throw new Error("缺少场次");
  Object.assign(scene, {
    in_point: 1.25,
    out_point: 4.5,
    duration: 3.25,
    local_scene_field: { camera: "wide" },
  });
  const note = {
    id: "ls_element_note",
    type: "note" as const,
    text: "只给作者看",
    character_id: "",
    extension: "" as const,
  };
  Object.assign(note, { local_note_field: true });
  scene.elements.push(note);
  script.episodes["1"] = episode;

  expect(scene).toMatchObject({
    in_point: 1.25,
    out_point: 4.5,
    duration: 3.25,
    local_scene_field: { camera: "wide" },
  });
  episode.heading = "第 1 集 夜航";
  episode.preface = "开场旁白：旧港只剩一盏灯。";
  const markdown = exportDramaScriptMarkdown(1, episode, script);
  expect(markdown).toContain("第 1 集 夜航\n\n开场旁白：旧港只剩一盏灯。\n\n1-1 夜/外 · 码头");
  expect(markdown).toContain("阿遥：走。");
  expect(markdown).not.toContain("只给作者看");
});

test("实体改名自动保留旧名为别名，清理重复并拒绝跨实体别名碰撞", () => {
  expect(cleanDramaScriptAliases("阿遥", [" 阿遥 ", "小遥", "小遥", " "])).toEqual(["小遥"]);
  const entities: StructuredDramaScript["entities"] = [
    {
      id: "a",
      type: "character",
      name: "阿遥",
      aliases: ["小遥"],
      note: "",
      canvas_node_id: "",
      confirmed: false,
    },
    {
      id: "b",
      type: "character",
      name: "周叔",
      aliases: ["老周"],
      note: "",
      canvas_node_id: "",
      confirmed: true,
    },
  ];
  const first = entities[0];
  if (!first) throw new Error("缺少人物");
  expect(mergeDramaScriptEntity(entities, first, { name: "遥遥" })).toMatchObject({
    name: "遥遥",
    aliases: ["阿遥", "小遥"],
    confirmed: true,
  });
  expect(() => mergeDramaScriptEntity(entities, first, { aliases: [" 老周 "] })).toThrow(/冲突/u);
  expect(dramaScriptEntityCollision(entities, "character", "a", "阿遥", ["小遥", " 小遥 "])).toBe(
    first,
  );
  expect(dramaScriptEntityCollision(entities, "character", "a", "阿遥", ["阿遥"])).toBe(first);
});

test("剧本导入识别空格场次标题和地点时间字段", () => {
  const script: StructuredDramaScript = {
    schema_version: 1,
    next_id: 1,
    entities: [],
    episodes: {},
  };
  const episode = importDramaScriptMarkdown(
    [
      "第 1 集",
      "",
      "1-1 大唐 立政殿 日/黄昏 内",
      "李明：等等。",
      "",
      "2-1 小兕子寝宫 夜 外",
      "△ 门开了。",
    ].join("\n"),
    script,
  );
  expect(episode.scenes).toHaveLength(2);
  expect(episode.scenes[0]).toMatchObject({ int_ext: "interior", time_label: "日/黄昏" });
  expect(
    script.entities.filter((entity) => entity.type === "location").map((item) => item.name),
  ).toEqual(["大唐·立政殿", "小兕子寝宫"]);
  expect(episode.scenes[1]).toMatchObject({ int_ext: "exterior", time_label: "夜" });
});

test("剧本导入识别外景地点长横线时间标题", () => {
  const script: StructuredDramaScript = {
    schema_version: 1,
    next_id: 1,
    entities: [],
    episodes: {},
  };
  const episode = importDramaScriptMarkdown(
    ["第 8 集", "", "1. 外景 · 南城老街 —— 黄昏", "陈亦：有人来了。", "切至屋内。"].join("\n"),
    script,
  );
  expect(episode.scenes).toHaveLength(1);
  expect(episode.scenes[0]).toMatchObject({ int_ext: "exterior", time_label: "黄昏" });
  expect(script.entities.find((entity) => entity.type === "location")?.name).toBe("南城老街");
  expect(episode.scenes[0]?.elements.map((element) => element.text)).toContain("切至屋内。");
});

test("剧本文头字段和转场不会登记成角色或正文起点", () => {
  const script: StructuredDramaScript = {
    schema_version: 1,
    next_id: 1,
    entities: [],
    episodes: {},
  };
  const episode = importDramaScriptMarkdown(
    [
      "剧名：夜航",
      "大纲：旧港风波",
      "主要人物：林舟",
      "",
      "1-1 夜/外 · 旧港",
      "切至：仓库",
      "林舟：来了。",
    ].join("\n"),
    script,
  );
  expect(episode.preface).toContain("剧名：夜航");
  expect(episode.scenes[0]?.elements[0]).toMatchObject({ type: "transition", text: "切至：仓库" });
  expect(
    script.entities.filter((entity) => entity.type === "character").map((item) => item.name),
  ).toEqual(["林舟"]);
});

import {
  dramaScriptElementCanDelete,
  dramaScriptElementCanType,
  dramaScriptEntityReferenced,
  dramaScriptEntityReferences,
  importDramaBios,
  mergeDramaEpisode,
  mergeDramaScenes,
  parseDramaBios,
  repairDramaScenes,
  validateDramaScenes,
} from "../../packages/link-studio-core/src/drama-script";

const emptyScript = (): StructuredDramaScript => ({
  schema_version: 1,
  next_id: 1,
  entities: [],
  episodes: {},
});

test("人物小传解析覆盖标题、列表、分组、占位别名和混写姓名", () => {
  expect(
    parseDramaBios(
      [
        "## 主要人物",
        "",
        "- **迅哥儿／少年“我”**：十一二岁的周家少爷，好奇心重。",
        "- **闰土/少年闰土**：海边农家少年。",
        "* **林阳：** 外卖员",
        "- 苏晚（晚晚）：富家女。",
        "- 这是一句很长的说明文字，并不是名字：不该识别",
      ].join("\n"),
    ),
  ).toEqual([
    { name: "迅哥儿", aliases: ["少年“我”"], text: "十一二岁的周家少爷，好奇心重。" },
    { name: "闰土", aliases: ["少年闰土"], text: "海边农家少年。" },
    { name: "林阳", aliases: [], text: "外卖员" },
    { name: "苏晚", aliases: ["晚晚"], text: "富家女。" },
  ]);

  expect(
    parseDramaBios(
      [
        "## 林阳（外号：壕天帝）",
        "- 身份：外卖员",
        "  - **性格**：嘴硬心软",
        "  他总是迟到。",
        "",
        "他白天送外卖，晚上直播。",
        "",
        "## 主角阵营",
        "- **赵强**：债主",
        "## 人物关系",
        "林阳欠赵强钱。",
        "### 2. 苏晚",
        "富家女。",
        "## 林阳（男主，25岁）",
        "外卖员。",
      ].join("\n"),
    ),
  ).toEqual([
    {
      name: "林阳",
      aliases: ["壕天帝"],
      text: "身份：外卖员\n性格：嘴硬心软\n他总是迟到。\n他白天送外卖，晚上直播。",
    },
    { name: "赵强", aliases: [], text: "债主" },
    { name: "苏晚", aliases: [], text: "富家女。" },
    { name: "林阳", aliases: [], text: "男主，25岁\n外卖员。" },
  ]);

  expect(
    parseDramaBios(
      [
        "### 大壮",
        "- **正式名称**：大壮",
        "- **别称**：无",
        "### 嘟嘟",
        "- **别名**：暂无",
        "## 无／无名／n/a",
        "- 别称：N/A、无心、None、空",
        "## 小云（外号：N/A、云儿）",
        "- 身份：学生。",
        "## 小N/A姐／N／A",
        "- 别称：小N/A哥、N ／ A、N、A",
        "## 阿南（别称：N／A、南哥）",
        "- 身份：同事。",
      ].join("\n"),
    ),
  ).toEqual([
    { name: "大壮", aliases: [], text: "正式名称：大壮\n别称：无" },
    { name: "嘟嘟", aliases: [], text: "别名：暂无" },
    { name: "无", aliases: ["无名", "无心", "空"], text: "别称：N/A、无心、None、空" },
    { name: "小云", aliases: ["云儿"], text: "身份：学生。" },
    { name: "小N", aliases: ["A姐", "A哥", "N", "A"], text: "别称：小N/A哥、N ／ A、N、A" },
    { name: "阿南", aliases: ["南哥"], text: "身份：同事。" },
  ]);
});

test("人物小传导入实体：按名字与别名匹配，保留已有小传并跳过被占用的别名", () => {
  const script = emptyScript();
  script.entities.push(
    {
      id: "character-one",
      type: "character",
      name: "林舟",
      aliases: ["老林"],
      note: "已有小传",
      canvas_node_id: "",
      confirmed: false,
    },
    {
      id: "character-two",
      type: "character",
      name: "周叔",
      aliases: ["小舟"],
      note: "",
      canvas_node_id: "",
      confirmed: false,
    },
  );
  const changed = importDramaBios(
    script,
    [
      "## 林舟（外号：阿舟）",
      "新小传不应覆盖。",
      "- 别名：老林、阿舟、小舟",
      "## 老周",
      "- 别名：周叔",
      "周叔的小传。",
    ].join("\n"),
  );
  expect(changed).toBe(true);
  expect(script.entities.find((entity) => entity.name === "林舟")).toMatchObject({
    note: "已有小传",
    aliases: ["老林", "阿舟"],
    confirmed: true,
  });
  expect(script.entities.find((entity) => entity.name === "周叔")).toMatchObject({
    aliases: ["小舟", "老周"],
    note: "别名：周叔\n周叔的小传。",
    confirmed: true,
  });
  expect(importDramaBios(script, "")).toBe(false);
});

test("ensureStructuredDramaScript 导入 characters_md 到人物实体并记录标记", () => {
  const document: StructuredDramaDocumentLike & { characters_md: string } = {
    episodes: [{ episode_no: 1, script_md: "1-1 夜/外 · 旧港\n林舟：来了。" }],
    characters_md: "## 林舟\n旧港的年轻船工。",
  };
  expect(ensureStructuredDramaScript(document)).toBe(true);
  const character = document.structured_script?.entities.find(
    (entity) => entity.type === "character" && entity.name === "林舟",
  );
  expect(character).toMatchObject({ note: "旧港的年轻船工。", confirmed: true });
  expect(document.script_bios_imported).toBe(true);
  expect(ensureStructuredDramaScript(document)).toBe(false);
});

test("校验场内顺序并定位到具体场次与元素", () => {
  const script = emptyScript();
  const make = (source: string) => importDramaScriptMarkdown(source, script);
  const valid = make("1-1 夜/外 · 旧港\n林舟（压低声音）：来了。\n△ 风很大。");
  expect(validateDramaScenes(valid.scenes)).toBeNull();
  const bare = {
    ...emptyScript(),
    episodes: {},
  };
  const scenes = make("1-1 夜/外 · 旧港\n林舟：来了。").scenes;
  const scene = scenes[0];
  if (!scene) throw new Error("缺少场次");
  const elements = scene.elements;
  const character = elements[0];
  const speech = elements[1];
  if (!character || !speech) throw new Error("缺少角色行或对白");
  expect(
    validateDramaScenes([
      {
        ...scene,
        elements: [
          { id: "e1", type: "action", text: "门开了。", character_id: "", extension: "" },
          speech,
        ],
      },
    ]),
  ).toEqual({
    scene: 0,
    element: 1,
    message: "台词前面没有角色行",
  });
  expect(
    validateDramaScenes([
      {
        ...scene,
        elements: [
          character,
          { id: "e2", type: "action", text: "走。", character_id: "", extension: "" },
        ],
      },
    ]),
  ).toEqual({ scene: 0, element: 0, message: "角色行后面没有台词" });
  expect(
    validateDramaScenes([
      {
        ...scene,
        elements: [{ id: "e1", type: "character", text: "", character_id: "", extension: "" }],
      },
    ]),
  ).toEqual({ scene: 0, element: 0, message: "角色行没有选人物" });
  expect(validateDramaScenes(make("1-1 夜/外 · 旧港\n【闪回】\n△ 十年前。").scenes)).toEqual({
    scene: 0,
    element: 0,
    message: "闪回没有结束",
  });
  expect(validateDramaScenes(make("1-1 夜/外 · 旧港\n△ 门开了。\n【闪回结束】").scenes)).toEqual({
    scene: 0,
    element: 1,
    message: "闪回结束前没有闪回",
  });
  expect(
    validateDramaScenes(make("1-1 夜/外 · 旧港\n【闪回】\n【闪回】\n△ 梦。\n【闪回结束】").scenes),
  ).toEqual({ scene: 0, element: 1, message: "闪回不能嵌套" });
  expect(bare.entities).toEqual([]);
});

test("修复闪回只丢弃不成对的标记，嵌套保留最近的一对", () => {
  const script = emptyScript();
  const scenes = importDramaScriptMarkdown(
    "1-1 夜/外 · 旧港\n【闪回】\n【闪回】\n△ 梦。\n【闪回结束】",
    script,
  ).scenes;
  const repaired = repairDramaScenes(scenes);
  expect(validateDramaScenes(repaired)).toBeNull();
  expect(repaired[0]?.elements.map((item) => item.type)).toEqual([
    "flashback_start",
    "action",
    "flashback_end",
  ]);
  expect(scenes[0]?.elements).toHaveLength(4);
  const orphan = importDramaScriptMarkdown(
    "1-1 夜/外 · 旧港\n△ 门开了。\n【闪回结束】",
    emptyScript(),
  ).scenes;
  expect(repairDramaScenes(orphan)[0]?.elements.map((item) => item.type)).toEqual(["action"]);
});

test("解析器补齐续行、段落标签、带说明闪回、编号场次、镜头说明与紧贴画外音", () => {
  const script = emptyScript();
  const episode = importDramaScriptMarkdown(
    [
      "第一场：海边沙地 · 夜 · 外（意象镜头）",
      "【画面】",
      "黑屏渐亮。",
      "动作特写：那黑影极其伶俐。",
      "成年“我”（画外音）：",
      "（低沉）这少年便是闰土。",
      "他回头看了一眼。",
      "",
      "【闪回 / 幻想画面：旧日重现】",
      "【回到现实：雨声落下】",
      "林牧OS：唉，爷爷啊。",
      "老周vo：少爷。",
      "人物：苏晚、林牧、老周。",
      "画面一：",
      "△ 小兕子坐在椅子上。",
    ].join("\n"),
    script,
  );
  expect(episode.scenes).toHaveLength(1);
  const scene = episode.scenes[0];
  expect(scene).toMatchObject({
    int_ext: "exterior",
    time_label: "夜",
    title: "意象镜头",
  });
  expect(script.entities.find((entity) => entity.id === scene?.location_id)?.name).toBe("海边沙地");
  expect(scene?.elements.map((item) => item.type)).toEqual([
    "action",
    "action",
    "character",
    "parenthetical",
    "dialogue",
    "flashback_start",
    "action",
    "flashback_end",
    "action",
    "character",
    "dialogue",
    "character",
    "dialogue",
    "action",
    "action",
  ]);
  const elements = scene?.elements ?? [];
  expect(elements[0]?.text).toBe("黑屏渐亮。");
  expect(elements[1]?.text).toBe("动作特写：那黑影极其伶俐。");
  expect(elements[2]).toMatchObject({ extension: "VO" });
  expect(elements[3]?.text).toBe("低沉");
  expect(elements[4]?.text).toBe("这少年便是闰土。他回头看了一眼。");
  expect(elements[6]?.text).toBe("【闪回 / 幻想画面：旧日重现】");
  expect(elements[9]).toMatchObject({ extension: "OS" });
  expect(elements[11]).toMatchObject({ extension: "VO" });
  expect(elements[13]?.text).toBe("画面一：");
  expect(
    scene?.extra_character_ids.map(
      (id) => script.entities.find((entity) => entity.id === id)?.name,
    ),
  ).toEqual(["苏晚"]);
});

test("解析器识别点号场次并排除普通编号句子与镜头说明说话人", () => {
  const script = emptyScript();
  const episode = importDramaScriptMarkdown(
    [
      "1. 外景 · 老街 · 面馆门口 —— 清晨 【30 秒】",
      "△ 老张推开门。",
      "老张：早。",
      "2. 内景 · 屋里 —— 夜",
      "△ 灯亮了。",
      "3. 他走进房间。",
      "特写：门缝里透出光。",
      "全景：空无一人。",
    ].join("\n"),
    script,
  );
  expect(episode.scenes).toHaveLength(2);
  expect(episode.scenes[0]).toMatchObject({
    int_ext: "exterior",
    time_label: "清晨",
  });
  expect(script.entities.find((entity) => entity.id === episode.scenes[0]?.location_id)?.name).toBe(
    "老街·面馆门口",
  );
  expect(episode.scenes[1]).toMatchObject({ int_ext: "interior", time_label: "夜" });
  const actions = episode.scenes[1]?.elements.filter((item) => item.type === "action") ?? [];
  expect(actions.map((item) => item.text)).toEqual([
    "灯亮了。",
    "3. 他走进房间。",
    "特写：门缝里透出光。",
    "全景：空无一人。",
  ]);
  expect(
    script.entities.filter((entity) => entity.type === "character").map((entity) => entity.name),
  ).toEqual(["老张"]);
});

test("解析器给警告带行号，没等到台词的说话人原样保存为动作", () => {
  const script = emptyScript();
  const episode = importDramaScriptMarkdown(
    "1-1 夜/外 · 旧港\n画面一：\n△ 门开了。\n这是一行无法识别的描述。",
    script,
  );
  expect(episode.scenes[0]?.elements.map((item) => item.text)).toEqual([
    "画面一：",
    "门开了。",
    "这是一行无法识别的描述。",
  ]);
  expect(episode.warnings).toContain("第 4 行：未识别的行已作为动作保存");
  expect(
    script.entities.filter((entity) => entity.type === "character").map((entity) => entity.name),
  ).toEqual([]);
});

test("导出人物行包含本场说话人与额外出场人物，往返稳定", () => {
  const script = emptyScript();
  const episode = importDramaScriptMarkdown(
    "第 1 集\n\n1-1 夜/外 · 旧港\n人物：林舟、苏晚\n苏晚：走吧。\n△ 风停了。",
    script,
  );
  const markdown = exportDramaScriptMarkdown(1, episode, script);
  expect(markdown).toContain("人物：苏晚、林舟");
  const roundTrip = importDramaScriptMarkdown(markdown, script);
  expect(exportDramaScriptMarkdown(1, roundTrip, script)).toBe(markdown);
});

test("整集合并按 LCS 保留 ID、把修改配对到旧行并把备注挂回原位", () => {
  const script = emptyScript();
  const oldEpisode = importDramaScriptMarkdown(
    "1-1 夜/外 · 旧港\n林舟：你瞒了我什么？\n【备注：更冷一点】\n苏晚：别让她知道。",
    script,
  );
  const scene = oldEpisode.scenes[0];
  if (!scene) throw new Error("缺少场次");
  scene.title = "码头对峙";
  scene.summary = "逼问";
  scene.emotions = ["紧张"];
  const note = scene.elements.find((item) => item.type === "note");
  const oldDialogue = scene.elements.find((item) => item.type === "dialogue");
  const oldElements = scene.elements.map((item) => ({ ...item }));
  // 重新解析同一文本得到新元素（带新 ID），改一句对白，去掉备注
  const parsed = importDramaScriptMarkdown(
    "1-1 夜/外 · 旧港\n林舟：你瞒了我什么？\n苏晚：别让任何人知道。",
    script,
  );
  const merged = mergeDramaScenes([{ ...scene, elements: oldElements }], parsed.scenes);
  expect(merged.stats).toEqual({ kept: 4, modified: 1, added: 0, deleted: 0 });
  expect(merged.warnings).toEqual([]);
  const result = merged.scenes[0];
  expect(result).toMatchObject({ id: scene.id, title: "码头对峙", summary: "逼问" });
  expect(result?.emotions).toEqual(["紧张"]);
  expect(result?.elements.map((item) => item.type)).toEqual([
    "character",
    "dialogue",
    "note",
    "character",
    "dialogue",
  ]);
  expect(result?.elements[0]?.id).toBe(oldElements[0]?.id);
  expect(result?.elements[1]?.id).toBe(oldElements[1]?.id);
  expect(result?.elements[2]?.id).toBe(note?.id);
  expect(result?.elements[4]?.text).toBe("别让任何人知道。");
  expect(result?.elements[4]?.id).toBe(oldElements[4]?.id);
  expect(result?.elements[1]?.id).toBe(oldDialogue?.id);
  if (!result) throw new Error("缺少合并结果");
  expect(validateDramaScenes([result])).toBeNull();
});

test("整集合并保留被删场次的备注并移到第一场开头", () => {
  const script = emptyScript();
  const oldEpisode = importDramaScriptMarkdown(
    [
      "1-1 夜/外 · 旧港",
      "林舟：走。",
      "",
      "1-2 日/内 · 客厅",
      "苏晚：来了。",
      "【备注：保留这条】",
    ].join("\n"),
    script,
  );
  const parsed = importDramaScriptMarkdown("1-1 夜/外 · 旧港\n林舟：走。", script);
  const merged = mergeDramaScenes(oldEpisode.scenes, parsed.scenes);
  expect(merged.stats.deleted).toBe(2);
  expect(merged.warnings).toEqual(["1 条备注的原位置已删除，已移到第一场开头"]);
  expect(merged.scenes[0]?.elements[0]).toMatchObject({ type: "note", text: "保留这条" });
});

test("合并不会把备注插到角色行与对白之间", () => {
  const scene = (
    elements: StructuredDramaScript["episodes"][string]["scenes"][number]["elements"],
  ) => ({
    id: "scene-1",
    int_ext: "exterior" as const,
    time_label: "夜",
    location_id: "",
    title: "",
    summary: "",
    emotions: [],
    extra_character_ids: [],
    props: [],
    elements,
  });
  const oldScene = scene([
    { id: "a", type: "action", text: "雨。", character_id: "", extension: "" },
    { id: "n", type: "note", text: "备注", character_id: "", extension: "" },
    { id: "c", type: "character", text: "", character_id: "林舟", extension: "" },
    { id: "d", type: "dialogue", text: "走。", character_id: "", extension: "" },
  ]);
  const newScene = scene([
    { id: "a2", type: "action", text: "雨。", character_id: "", extension: "" },
    { id: "c2", type: "character", text: "", character_id: "林舟", extension: "" },
    { id: "d2", type: "dialogue", text: "走。", character_id: "", extension: "" },
  ]);
  const merged = mergeDramaScenes([oldScene], [newScene]);
  expect(validateDramaScenes(merged.scenes)).toBeNull();
  expect(merged.scenes[0]?.elements.map((item) => item.type)).toEqual([
    "action",
    "note",
    "character",
    "dialogue",
  ]);
});

test("mergeDramaEpisode 保留旧标题与场次信息，未知字段不丢失", () => {
  const script = emptyScript();
  const previous = importDramaScriptMarkdown("1-1 夜/外 · 旧港\n林舟：走。", script);
  const scene = previous.scenes[0];
  if (!scene) throw new Error("缺少场次");
  Object.assign(scene, { title: "旧标题", vendor_meta: { keep: true } });
  const parsed = importDramaScriptMarkdown("1-1 夜/外 · 旧港\n林舟：快走。", script);
  const merged = mergeDramaEpisode(previous, parsed);
  expect(merged.episode.scenes[0]).toMatchObject({ title: "旧标题", vendor_meta: { keep: true } });
  expect(merged.stats.modified).toBe(1);
});

test("实体引用检查覆盖地点、额外出场人物与元素人物引用", () => {
  const script = emptyScript();
  const episode = importDramaScriptMarkdown(
    "1-1 夜/外 · 旧港\n人物：林舟、苏晚\n苏晚：走吧。",
    script,
  );
  script.episodes["1"] = episode;
  const location = script.entities.find((entity) => entity.type === "location");
  const lin = script.entities.find((entity) => entity.name === "林舟");
  const su = script.entities.find((entity) => entity.name === "苏晚");
  if (!location || !lin || !su) throw new Error("缺少实体");
  expect(dramaScriptEntityReferences(script, location.id)).toEqual([{ episode: 1, scene: 0 }]);
  expect(dramaScriptEntityReferenced(script, lin.id)).toBe(true);
  expect(dramaScriptEntityReferenced(script, su.id)).toBe(true);
  const unused: StructuredDramaScript["entities"][number] = {
    id: "unused",
    type: "character",
    name: "路人",
    aliases: [],
    note: "",
    canvas_node_id: "",
    confirmed: true,
  };
  expect(dramaScriptEntityReferenced(script, unused.id)).toBe(false);
});

test("编辑器类型切换与删除限制保持角色行和对白相邻", () => {
  const elements: StructuredDramaScript["episodes"][string]["scenes"][number]["elements"] = [
    { id: "c", type: "character", text: "", character_id: "lin", extension: "" },
    { id: "d", type: "dialogue", text: "走。", character_id: "", extension: "" },
  ];
  expect(dramaScriptElementCanType(elements, 0, "action")).toBe("后面还挂着台词，先改掉台词");
  expect(dramaScriptElementCanType(elements, 0, "dialogue")).toBe("前面要先有角色行");
  expect(dramaScriptElementCanType(elements, 1, "action")).toBe("");
  expect(dramaScriptElementCanDelete(elements, 0)).toBe("后面还挂着台词，先删掉台词");
  expect(dramaScriptElementCanDelete(elements, 1)).toBe("");
  expect(dramaScriptElementCanDelete(elements.slice(0, 1), 0)).toBe("一场至少保留一行");
});
