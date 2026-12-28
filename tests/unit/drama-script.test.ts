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
