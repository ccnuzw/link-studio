import { expect, test } from "vitest";
import type { DramaDocument } from "../../packages/link-studio-core/src/drama";
import type { ProjectState } from "../../packages/link-studio-core/src/project";
import { dramaEntitiesMarkdown, dramaKnownCast } from "../../src/main/project/drama-cast";

test("结构化人物与地点进入 AI 上下文并保留别名描述", () => {
  const doc = {
    title: "夜航",
    characters_md: "旧人物资料",
    structured_script: {
      schema_version: 1,
      next_id: 3,
      episodes: {},
      entities: [
        {
          id: "character-1",
          type: "character",
          name: "林舟",
          aliases: ["阿舟"],
          note: "旧港的年轻船工",
          canvas_node_id: "",
          confirmed: true,
        },
        {
          id: "location-1",
          type: "location",
          name: "旧港",
          aliases: ["老港口"],
          note: "潮湿的木栈桥",
          canvas_node_id: "",
          confirmed: true,
        },
      ],
    },
  } as DramaDocument;
  const state = {
    canvas: {
      schemaVersion: 1,
      revision: 1,
      nodes: [],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    },
  } as unknown as ProjectState;
  expect(dramaEntitiesMarkdown(doc, "character")).toContain("## 林舟（别名：阿舟）");
  expect(dramaEntitiesMarkdown(doc, "location")).toContain("潮湿的木栈桥");
  expect(
    dramaKnownCast(state, doc).map((entry) => [entry.type, entry.name, entry.aliases]),
  ).toEqual([
    ["character", "林舟", ["阿舟"]],
    ["location", "旧港", ["老港口"]],
  ]);
});

test("人物实体存在时仍合并 characters_md 中未导入的小传，地点只列有描述的条目", () => {
  const doc = {
    title: "夜航",
    characters_md: ["## 林舟", "旧港的年轻船工", "## 苏晚", "码头的账房"].join("\n"),
    structured_script: {
      schema_version: 1,
      next_id: 10,
      episodes: {},
      entities: [
        {
          id: "character-1",
          type: "character",
          name: "林舟",
          aliases: ["阿舟"],
          note: "实体里维护的小传",
          canvas_node_id: "",
          confirmed: true,
        },
        {
          id: "character-2",
          type: "character",
          name: "未确认角色",
          aliases: [],
          note: "",
          canvas_node_id: "",
          confirmed: false,
        },
        {
          id: "location-1",
          type: "location",
          name: "旧港",
          aliases: [],
          note: "潮湿的木栈桥",
          canvas_node_id: "",
          confirmed: true,
        },
        {
          id: "location-2",
          type: "location",
          name: "空地点",
          aliases: [],
          note: "",
          canvas_node_id: "",
          confirmed: true,
        },
      ],
    },
  } as DramaDocument;
  const characters = dramaEntitiesMarkdown(doc, "character");
  expect(characters).toContain("## 林舟（别名：阿舟）\n实体里维护的小传");
  expect(characters).toContain("## 苏晚\n码头的账房");
  expect(characters).not.toContain("未确认角色");
  const locations = dramaEntitiesMarkdown(doc, "location");
  expect(locations).toBe("## 旧港\n潮湿的木栈桥");
  expect(locations).not.toContain("空地点");
});

test("没有已确认人物时退回 characters_md，无法解析的传记也保留原文", () => {
  const doc = {
    revision: 1,
    title: "夜航",
    outline_md: "",
    characters_md: "当前文本未发现明确人物。",
    episodes: [],
    structured_script: {
      schema_version: 1,
      next_id: 1,
      episodes: {},
      entities: [],
    },
  } as DramaDocument;
  expect(dramaEntitiesMarkdown(doc, "character")).toBe("当前文本未发现明确人物。");
});
