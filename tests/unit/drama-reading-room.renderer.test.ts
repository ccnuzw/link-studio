// @vitest-environment jsdom
import type { DramaDocument } from "@link-studio/core";
import { act, createElement, createRef } from "react";
import { expect, it, vi } from "vitest";
import type { FieldAccess } from "../../src/renderer/workspace/drama-field-editor";
import { DramaReadingRoom } from "../../src/renderer/workspace/drama-reading-room";
import { mountRenderer, stubProperty } from "./renderer-test";

it("地点墙按名称和别名搜索，并将新增地点保存到项目实体", async () => {
  const location = {
    id: "location-one",
    type: "location" as const,
    name: "旧港",
    aliases: ["潮汐码头"],
    note: "雾天的码头。",
    canvas_node_id: "",
    confirmed: false,
  };
  const otherLocation = {
    ...location,
    id: "location-two",
    name: "灯塔",
    aliases: [],
  };
  const doc = {
    revision: 1,
    title: "来信",
    outline_md: "",
    characters_md: "",
    episodes: [],
    structured_script: {
      schema_version: 1,
      next_id: 2,
      entities: [location, otherLocation],
      episodes: {},
    },
  } as DramaDocument;
  const saved = vi.fn();
  const drama = vi.fn(async (request: { saveEntities?: { entities: (typeof location)[] } }) => {
    const entities = request.saveEntities?.entities ?? [location, otherLocation];
    return {
      ok: true as const,
      value: {
        ...doc,
        revision: 2,
        structured_script: { ...doc.structured_script, entities },
      },
    };
  });
  stubProperty(window, "desktop", {
    projects: {
      drama,
      getCanvas: async () => ({ ok: true as const, value: { canvas: { nodes: [] } } }),
      listAssets: async () => ({ ok: true as const, value: { assets: [] } }),
    },
  });
  const access: FieldAccess = { projectHandle: "project", saved };
  const mounted = mountRenderer(
    createElement(DramaReadingRoom, {
      access,
      registerFlush: createRef<(() => Promise<void>) | null>(),
      refresh: async () => undefined,
      notify: () => undefined,
      doc,
      page: "locations",
      busy: false,
      act: () => undefined,
      settings: () => undefined,
    }),
  );

  const search = mounted.container.querySelector<HTMLInputElement>(
    'input[aria-label="搜索地点或别名"]',
  );
  expect(search).not.toBeNull();
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(search, "潮汐码头");
    search?.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await mounted.flush();
  expect(mounted.container.querySelectorAll(".drama-entity-card")).toHaveLength(1);

  mounted.click(mounted.container.querySelector("button"));
  await mounted.flush();
  expect(drama).toHaveBeenCalledWith({
    projectHandle: "project",
    saveEntities: {
      revision: 1,
      entities: expect.arrayContaining([
        expect.objectContaining({ type: "location", name: "未命名地点" }),
      ]),
    },
  });
  expect(saved).toHaveBeenCalledOnce();
});
