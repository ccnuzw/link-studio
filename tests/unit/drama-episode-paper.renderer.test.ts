// @vitest-environment jsdom
import type { DramaDocument } from "@link-studio/core";
import { expect, it } from "vitest";
import { structuredDraftStateFromDocument } from "../../src/renderer/workspace/drama-episode-paper";

it("放弃冲突草稿时从服务端文档完整重建结构化剧本和实体", () => {
  const document = {
    revision: 7,
    title: "fresh",
    outline_md: "",
    characters_md: "",
    episodes: [
      {
        episode_no: 1,
        title: "episode",
        synopsis: "",
        script_md: "1-1 夜/内 · 新地点\n新人：新台词。",
        revision: 4,
        segment_version: 0,
      },
    ],
    structured_script: {
      schema_version: 1,
      next_id: 10,
      entities: [
        {
          id: "character-new",
          type: "character",
          name: "新人",
          aliases: [],
          note: "fresh",
          canvas_node_id: "",
          confirmed: true,
        },
      ],
      episodes: {
        "1": {
          scenes: [
            {
              id: "scene-new",
              int_ext: "interior",
              time_label: "夜",
              location_id: "",
              title: "新地点",
              summary: "",
              emotions: [],
              extra_character_ids: [],
              props: [],
              elements: [],
            },
          ],
          warnings: [],
        },
      },
    },
  } as DramaDocument;

  const fresh = structuredDraftStateFromDocument(document, 1);

  expect(fresh.episode?.scenes[0]?.id).toBe("scene-new");
  expect(fresh.entities.map((entity) => [entity.id, entity.name, entity.note])).toEqual([
    ["character-new", "新人", "fresh"],
  ]);
  expect(fresh.entities).not.toBe(document.structured_script?.entities);
});

it("放弃冲突草稿重建结构化剧本时把 characters_md 小传导入实体", () => {
  const document = {
    revision: 3,
    title: "fresh",
    outline_md: "",
    characters_md: "## 林舟\n旧港的年轻船工",
    episodes: [
      {
        episode_no: 1,
        title: "episode",
        synopsis: "",
        script_md: "1-1 夜/内 · 旧港\n林舟：来了。",
        revision: 1,
        segment_version: 0,
      },
    ],
    structured_script: {
      schema_version: 1,
      next_id: 5,
      entities: [
        {
          id: "character-lin",
          type: "character",
          name: "林舟",
          aliases: [],
          note: "",
          canvas_node_id: "",
          confirmed: false,
        },
      ],
      episodes: {},
    },
  } as DramaDocument;
  const fresh = structuredDraftStateFromDocument(document, 1);
  expect(fresh.entities.find((entity) => entity.name === "林舟")).toMatchObject({
    note: "旧港的年轻船工",
    confirmed: true,
  });
});
