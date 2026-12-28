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
