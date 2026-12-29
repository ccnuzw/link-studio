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

it("实体墙跟随项目文档更新而刷新，不保留旧快照", async () => {
  const first = {
    id: "location-first",
    type: "location" as const,
    name: "旧港",
    aliases: [],
    note: "旧描述",
    canvas_node_id: "",
    confirmed: true,
  };
  const makeDoc = (entity: typeof first, revision: number): DramaDocument =>
    ({
      revision,
      title: "来信",
      outline_md: "",
      characters_md: "",
      episodes: [],
      structured_script: { schema_version: 1, next_id: 2, entities: [entity], episodes: {} },
    }) as DramaDocument;
  stubProperty(window, "desktop", {
    projects: {
      drama: vi.fn(),
      getCanvas: async () => ({ ok: true as const, value: { canvas: { nodes: [] } } }),
      listAssets: async () => ({ ok: true as const, value: { assets: [] } }),
    },
  });
  const mounted = mountRenderer(
    createElement(DramaReadingRoom, {
      access: { projectHandle: "project", saved: vi.fn() },
      registerFlush: createRef<(() => Promise<void>) | null>(),
      refresh: async () => undefined,
      notify: () => undefined,
      doc: makeDoc(first, 1),
      page: "locations",
      busy: false,
      act: () => undefined,
      settings: () => undefined,
    }),
  );
  expect(
    mounted.container.querySelector<HTMLInputElement>('input[aria-label="地点名称"]')?.value,
  ).toBe("旧港");

  const updated = { ...first, name: "灯塔", note: "新描述" };
  mounted.rerender(
    createElement(DramaReadingRoom, {
      access: { projectHandle: "project", saved: vi.fn() },
      registerFlush: createRef<(() => Promise<void>) | null>(),
      refresh: async () => undefined,
      notify: () => undefined,
      doc: makeDoc(updated, 2),
      page: "locations",
      busy: false,
      act: () => undefined,
      settings: () => undefined,
    }),
  );
  await mounted.flush();
  expect(
    mounted.container.querySelector<HTMLInputElement>('input[aria-label="地点名称"]')?.value,
  ).toBe("灯塔");
  expect(
    mounted.container.querySelector<HTMLTextAreaElement>('textarea[aria-label="地点描述"]')?.value,
  ).toBe("新描述");
});

it("实体保存进行中发生后续修改时不会丢失最后一次修改", async () => {
  const location = {
    id: "location-one",
    type: "location" as const,
    name: "旧港",
    aliases: [],
    note: "",
    canvas_node_id: "",
    confirmed: true,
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
      entities: [location],
      episodes: {},
    },
  } as DramaDocument;
  let releaseFirst: (() => void) | undefined;
  const first = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  const calls: string[][] = [];
  const drama = vi.fn(
    async (request: { saveEntities?: { revision: number; entities: (typeof location)[] } }) => {
      const entities = request.saveEntities?.entities ?? [location];
      calls.push(entities.map((entity) => entity.name));
      if (calls.length === 1) await first;
      expect(request.saveEntities?.revision).toBe(calls.length);
      return {
        ok: true as const,
        value: {
          ...doc,
          revision: doc.revision + calls.length,
          structured_script: { ...doc.structured_script, entities },
        },
      };
    },
  );
  stubProperty(window, "desktop", {
    projects: {
      drama,
      getCanvas: async () => ({ ok: true as const, value: { canvas: { nodes: [] } } }),
      listAssets: async () => ({ ok: true as const, value: { assets: [] } }),
    },
  });
  const mounted = mountRenderer(
    createElement(DramaReadingRoom, {
      access: { projectHandle: "project", saved: vi.fn() },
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

  const name = mounted.container.querySelector<HTMLInputElement>('input[aria-label="地点名称"]');
  expect(name).not.toBeNull();
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(name, "旧港区");
    name?.dispatchEvent(new Event("input", { bubbles: true }));
    name?.dispatchEvent(new Event("focusout", { bubbles: true }));
  });
  expect(calls).toEqual([["旧港区"]]);
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(name, "旧港新址");
    name?.dispatchEvent(new Event("input", { bubbles: true }));
    name?.dispatchEvent(new Event("focusout", { bubbles: true }));
  });
  releaseFirst?.();
  await mounted.flush();
  await mounted.flush();
  expect(calls).toEqual([["旧港区"], ["旧港新址"]]);
});

it("人物与地点页面切换时不会复用另一类实体的本地状态", async () => {
  const character = {
    id: "character-one",
    type: "character" as const,
    name: "林舟",
    aliases: ["阿舟"],
    note: "信使。",
    canvas_node_id: "",
    confirmed: true,
  };
  const location = {
    id: "location-one",
    type: "location" as const,
    name: "旧港",
    aliases: ["潮汐码头"],
    note: "雾天的码头。",
    canvas_node_id: "",
    confirmed: true,
  };
  const doc = {
    revision: 1,
    title: "来信",
    outline_md: "",
    characters_md: "",
    episodes: [],
    structured_script: {
      schema_version: 1,
      next_id: 3,
      entities: [character, location],
      episodes: {},
    },
  } as DramaDocument;
  const requests: Array<{
    saveEntities?: { entities: Array<typeof character | typeof location> };
  }> = [];
  const drama = vi.fn(
    async (request: { saveEntities?: { entities: Array<typeof character | typeof location> } }) => {
      requests.push(request);
      const entities = request.saveEntities?.entities ?? [character, location];
      return {
        ok: true as const,
        value: {
          ...doc,
          revision: 2,
          structured_script: { ...doc.structured_script, entities },
        },
      };
    },
  );
  stubProperty(window, "desktop", {
    projects: {
      drama,
      getCanvas: async () => ({ ok: true as const, value: { canvas: { nodes: [] } } }),
      listAssets: async () => ({ ok: true as const, value: { assets: [] } }),
    },
  });
  const access: FieldAccess = { projectHandle: "project", saved: vi.fn() };
  const props = {
    access,
    registerFlush: createRef<(() => Promise<void>) | null>(),
    refresh: async () => undefined,
    notify: () => undefined,
    doc,
    busy: false,
    act: () => undefined,
    settings: () => undefined,
  };
  const mounted = mountRenderer(createElement(DramaReadingRoom, { ...props, page: "characters" }));

  mounted.rerender(createElement(DramaReadingRoom, { ...props, page: "locations" }));
  const add = [...mounted.container.querySelectorAll("button")].find((button) =>
    button.textContent?.includes("新增地点"),
  );
  mounted.click(add);
  await mounted.flush();

  expect(requests).toHaveLength(1);
  expect(requests[0]?.saveEntities?.entities).toEqual(
    expect.arrayContaining([
      character,
      location,
      expect.objectContaining({ type: "location", name: "未命名地点" }),
    ]),
  );
  expect(
    requests[0]?.saveEntities?.entities.filter((entity) => entity.id === character.id),
  ).toHaveLength(1);
  expect(
    requests[0]?.saveEntities?.entities.filter((entity) => entity.id === location.id),
  ).toHaveLength(1);
});

it("人物墙在实体存在时显示小传，新增实体不会清空其他人物小传", async () => {
  const lin = {
    id: "character-lin",
    type: "character" as const,
    name: "林舟",
    aliases: [],
    note: "旧港的年轻船工",
    canvas_node_id: "",
    confirmed: true,
  };
  const su = {
    id: "character-su",
    type: "character" as const,
    name: "苏晚",
    aliases: [],
    note: "码头的账房",
    canvas_node_id: "",
    confirmed: true,
  };
  const doc = {
    revision: 1,
    title: "来信",
    outline_md: "",
    characters_md: "## 林舟\n旧港的年轻船工\n## 苏晚\n码头的账房",
    episodes: [],
    structured_script: {
      schema_version: 1,
      next_id: 4,
      entities: [lin, su],
      episodes: {},
    },
  } as DramaDocument;
  const drama = vi.fn(
    async (request: { saveEntities?: { entities: (typeof lin | typeof su)[] } }) => {
      const entities = request.saveEntities?.entities ?? [lin, su];
      return {
        ok: true as const,
        value: {
          ...doc,
          revision: 2,
          structured_script: { ...doc.structured_script, entities },
        },
      };
    },
  );
  stubProperty(window, "desktop", {
    projects: {
      drama,
      getCanvas: async () => ({ ok: true as const, value: { canvas: { nodes: [] } } }),
      listAssets: async () => ({ ok: true as const, value: { assets: [] } }),
    },
  });
  const mounted = mountRenderer(
    createElement(DramaReadingRoom, {
      access: { projectHandle: "project", saved: vi.fn() },
      registerFlush: createRef<(() => Promise<void>) | null>(),
      refresh: async () => undefined,
      notify: () => undefined,
      doc,
      page: "characters",
      busy: false,
      act: () => undefined,
      settings: () => undefined,
    }),
  );
  const notes = () =>
    [
      ...mounted.container.querySelectorAll<HTMLTextAreaElement>('textarea[aria-label="人物小传"]'),
    ].map((field) => field.value);
  expect(notes()).toEqual(["旧港的年轻船工", "码头的账房"]);

  const add = [...mounted.container.querySelectorAll("button")].find((button) =>
    button.textContent?.includes("新增人物"),
  );
  mounted.click(add);
  await mounted.flush();
  expect(drama).toHaveBeenCalledWith({
    projectHandle: "project",
    saveEntities: {
      revision: 1,
      entities: expect.arrayContaining([
        expect.objectContaining({ id: lin.id, note: "旧港的年轻船工" }),
        expect.objectContaining({ id: su.id, note: "码头的账房" }),
        expect.objectContaining({ type: "character", name: "未命名人物" }),
      ]),
    },
  });
});

it("没有人物实体时人物墙用 characters_md 的小传作为只读展示", async () => {
  const doc = {
    revision: 1,
    title: "来信",
    outline_md: "",
    characters_md: "## 林舟（外号：阿舟）\n旧港的年轻船工\n## 苏晚\n码头的账房",
    episodes: [],
    structured_script: { schema_version: 1, next_id: 1, entities: [], episodes: {} },
  } as DramaDocument;
  stubProperty(window, "desktop", {
    projects: {
      drama: vi.fn(),
      getCanvas: async () => ({ ok: true as const, value: { canvas: { nodes: [] } } }),
      listAssets: async () => ({ ok: true as const, value: { assets: [] } }),
    },
  });
  const mounted = mountRenderer(
    createElement(DramaReadingRoom, {
      access: { projectHandle: "project", saved: vi.fn() },
      registerFlush: createRef<(() => Promise<void>) | null>(),
      refresh: async () => undefined,
      notify: () => undefined,
      doc,
      page: "characters",
      busy: false,
      act: () => undefined,
      settings: () => undefined,
    }),
  );
  const names = [
    ...mounted.container.querySelectorAll<HTMLInputElement>('input[aria-label="人物名称"]'),
  ].map((field) => field.value);
  const notes = [
    ...mounted.container.querySelectorAll<HTMLTextAreaElement>('textarea[aria-label="人物小传"]'),
  ].map((field) => field.value);
  expect(names).toEqual(["林舟", "苏晚"]);
  expect(notes).toEqual(["旧港的年轻船工", "码头的账房"]);
});
