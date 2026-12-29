import { createHash, randomUUID } from "node:crypto";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { applyCanvas, projectCanvas } from "../../src/main/project/canvas";
import {
  addDramaSegment,
  createDrama,
  deleteDramaEpisode,
  deleteDramaSegment,
  dramaDocument,
  editDramaField,
  reorderDramaSegments,
  saveDramaEntities,
  saveDramaScript,
} from "../../src/main/project/drama";
import { syncDramaSegmentVideoCanvas } from "../../src/main/project/drama-segment-canvas";
import { ProjectStore } from "../../src/main/project/store";
import { requireTestValue } from "../require-test-value";

test("文稿与分集元数据独立保存，重开可读，旧稿与锁定的分集不能覆盖", async () => {
  const root = await mkdtemp(join(tmpdir(), "drama-field-"));
  const source = process.env.LINK_DRAMA_SAMPLE;
  const directory = join(root, "项目副本.linkstudio");
  if (source) await cp(source, directory, { recursive: true });
  let store = source ? await ProjectStore.open(directory) : await ProjectStore.create(root, "小说");
  try {
    const doc =
      dramaDocument(store.snapshot) ??
      (await createDrama(store, { title: "来信", script: "来信。" }));
    const episode = requireTestValue(doc.episodes.find((item) => !item.locked));
    const rename = { field: "title", previous: doc.title, value: "渡口" };
    await editDramaField(store, rename);
    await expect(editDramaField(store, rename)).rejects.toMatchObject({
      code: "AGENT_APPROVAL_STALE",
    });
    await expect(
      editDramaField(store, { ...rename, previous: "渡口", value: "  " }),
    ).rejects.toThrow();
    const outline = { field: "outline_md", previous: doc.outline_md, value: "## 测试大纲" };
    await editDramaField(store, outline);
    await expect(editDramaField(store, outline)).rejects.toMatchObject({
      code: "AGENT_APPROVAL_STALE",
    });
    const hook = {
      field: "hook",
      episode_no: episode.episode_no,
      episodeOrder: doc.episode_order ?? 0,
      previous: episode.hook ?? "",
      value: "一封来信",
    };
    await editDramaField(store, hook);
    await editDramaField(store, {
      field: "characters_md",
      previous: doc.characters_md,
      value: "## 信使",
    });
    await expect(
      editDramaField(store, { ...hook, previous: hook.value, episodeOrder: hook.episodeOrder + 1 }),
    ).rejects.toMatchObject({ code: "AGENT_APPROVAL_STALE" });
    const actual = store.directory;
    await store.close();
    store = await ProjectStore.open(actual);
    const restored = requireTestValue(dramaDocument(store.snapshot));
    expect(restored.title).toBe("渡口");
    expect(restored.outline_md).toBe(outline.value);
    expect(restored.characters_md).toBe("## 信使");
    expect(restored.episodes.find((item) => item.episode_no === episode.episode_no)?.hook).toBe(
      hook.value,
    );
    await store.updateGeneration((state) => {
      requireTestValue(
        requireTestValue(dramaDocument(state)).episodes.find(
          (item) => item.episode_no === episode.episode_no,
        ),
      ).locked = true;
      return { changed: true, result: null };
    });
    await expect(
      editDramaField(store, { ...hook, previous: hook.value, value: "覆盖" }),
    ).rejects.toMatchObject({ code: "DRAMA_STEP_NOT_READY" });
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("结构化剧本中新建地点后保存并重开仍保留实体与场次引用", async () => {
  const root = await mkdtemp(join(tmpdir(), "drama-script-entity-save-"));
  let store = await ProjectStore.create(root, "场次地点");
  try {
    await createDrama(store, {
      title: "来信",
      script: "第 1 集\n\n1-1 夜/外 · 旧港\n林舟：来了。",
    });
    const before = requireTestValue(dramaDocument(store.snapshot));
    const episode = requireTestValue(before.episodes[0]);
    const script = requireTestValue(before.structured_script);
    const location = {
      id: "ls_entity_new_location",
      type: "location" as const,
      name: "灯塔码头",
      aliases: ["旧灯塔"],
      note: "退潮后露出黑色礁石。",
      canvas_node_id: "",
      confirmed: true,
    };
    const structured = structuredClone(
      requireTestValue(script.episodes[String(episode.episode_no)]),
    );
    requireTestValue(structured.scenes[0]).location_id = location.id;
    const saved = await saveDramaScript(store, {
      episode_no: episode.episode_no,
      episodeOrder: before.episode_order ?? 0,
      revision: episode.revision ?? 1,
      structured,
      entity_values: [...script.entities, location],
    });
    expect(saved.structured_script?.entities).toContainEqual(location);
    expect(
      saved.structured_script?.episodes[String(episode.episode_no)]?.scenes[0]?.location_id,
    ).toBe(location.id);
    const bound = projectCanvas(store.snapshot.canvas).nodes.find(
      (node) => node.type === "creative" && node.id === `script_episode-${episode.episode_no}`,
    );
    expect(bound).toMatchObject({
      type: "creative",
      data: {
        kind: "script",
        drama: {
          episodes: [episode.episode_no],
          scriptDocument: {
            key: `episode-${episode.episode_no}`,
            doc: "episode",
            episode: episode.episode_no,
          },
        },
      },
    });
    const directory = store.directory;
    await store.close();
    store = await ProjectStore.open(directory);
    const reopened = requireTestValue(dramaDocument(store.snapshot));
    expect(reopened.structured_script?.entities).toContainEqual(location);
    expect(
      reopened.structured_script?.episodes[String(episode.episode_no)]?.scenes[0]?.location_id,
    ).toBe(location.id);
    expect(reopened.episodes[0]?.script_md).toContain("灯塔码头");
    await deleteDramaEpisode(store, {
      episode_no: episode.episode_no,
      episodeOrder: reopened.episode_order ?? 0,
    });
    expect(
      projectCanvas(store.snapshot.canvas).nodes.some(
        (node) => node.type === "creative" && node.id === `script_episode-${episode.episode_no}`,
      ),
    ).toBe(false);
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("分镜片段视频同步到画布，画布改稿同步回片场片段", async () => {
  const root = await mkdtemp(join(tmpdir(), "drama-video-canvas-sync-"));
  const store = await ProjectStore.create(root, "片段画布同步");
  try {
    await createDrama(store, {
      title: "来信",
      script: "第 1 集\n\n1-1 夜/外 · 旧港\n林舟：来了。",
    });
    await store.updateGeneration((state) => {
      const doc = requireTestValue(dramaDocument(state));
      const episode = requireTestValue(doc.episodes[0]);
      episode.locked = true;
      doc.segments = [
        {
          id: "a".repeat(32),
          episode_no: 1,
          seq: 0,
          prompt: "@[林舟](character)走进旧港。",
          seconds: 5,
          revision: 1,
          take_ids: [],
        },
      ];
      syncDramaSegmentVideoCanvas(state);
      return { changed: true, result: null };
    });
    const id = `drama-segment-video:${"a".repeat(32)}`;
    const initial = projectCanvas(store.snapshot.canvas).nodes.find(
      (node) => node.type === "creative" && node.id === id,
    );
    expect(initial).toMatchObject({
      type: "creative",
      data: { kind: "video", text: "@[林舟](character)走进旧港。" },
    });
    if (initial?.type !== "creative") throw new Error("缺少片段视频节点");
    await store.applyCanvasOperations({
      operationId: randomUUID(),
      expectedCanvasRevision: store.snapshot.canvas.revision,
      operations: [
        {
          type: "putNode",
          node: { ...initial, data: { ...initial.data, text: "林舟回头看向灯塔。" } },
        },
      ],
    });
    const doc = requireTestValue(dramaDocument(store.snapshot));
    expect(doc.segments?.[0]).toMatchObject({
      prompt: "林舟回头看向灯塔。",
      revision: 2,
    });
    expect(doc.episodes[0]?.segment_version).toBe(1);
    const node = projectCanvas(store.snapshot.canvas).nodes.find(
      (entry) => entry.type === "creative" && entry.id === id,
    );
    expect(
      node?.type === "creative" && node.data.drama && "segmentVideo" in node.data.drama
        ? node.data.drama.segmentVideo.sourceHash
        : "",
    ).toBe(createHash("sha256").update("林舟回头看向灯塔。").digest("hex"));
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("片段新增、排序与删除会立即同步视频画布节点", async () => {
  const root = await mkdtemp(join(tmpdir(), "drama-segment-canvas-lifecycle-"));
  const store = await ProjectStore.create(root, "片段画布生命周期");
  try {
    let doc = await createDrama(store, { title: "来信", script: "敲门。" });
    doc = await addDramaSegment(store, {
      episode_no: 1,
      revision: doc.revision,
      prompt: "第一个镜头",
      seconds: 5,
    });
    doc = await addDramaSegment(store, {
      episode_no: 1,
      revision: doc.revision,
      prompt: "第二个镜头",
      seconds: 5,
    });
    const [first, second] = requireTestValue(doc.segments);
    const firstId = `drama-segment-video:${requireTestValue(first).id}`;
    const secondId = `drama-segment-video:${requireTestValue(second).id}`;
    expect(projectCanvas(store.snapshot.canvas).nodes.map((node) => node.id)).toEqual(
      expect.arrayContaining([firstId, secondId]),
    );

    doc = await reorderDramaSegments(store, {
      episodeNo: 1,
      episodeOrder: doc.episode_order ?? 0,
      previous: [requireTestValue(first).id, requireTestValue(second).id],
      ids: [requireTestValue(second).id, requireTestValue(first).id],
    });
    const labels = Object.fromEntries(
      projectCanvas(store.snapshot.canvas).nodes.flatMap((node) =>
        node.type === "creative" ? [[node.id, node.data.label]] : [],
      ),
    );
    expect(labels[secondId]).toContain("片段 01");
    expect(labels[firstId]).toContain("片段 02");

    await deleteDramaSegment(store, {
      segmentId: requireTestValue(first).id,
      episodeNo: 1,
      episodeOrder: doc.episode_order ?? 0,
    });
    expect(projectCanvas(store.snapshot.canvas).nodes.some((node) => node.id === firstId)).toBe(
      false,
    );
    expect(projectCanvas(store.snapshot.canvas).nodes.some((node) => node.id === secondId)).toBe(
      true,
    );
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("删集补位时保留幸存剧本文稿节点的边归属", async () => {
  const root = await mkdtemp(join(tmpdir(), "drama-script-edge-renumber-"));
  const store = await ProjectStore.create(root, "剧本文稿边补位");
  try {
    const doc = await createDrama(store, {
      title: "两集",
      script: "第一集 初见\n敲门。\n第二集 离开\n出门。",
    });
    expect(doc.episodes).toHaveLength(2);
    await store.updateGeneration((state) => {
      state.canvas = applyCanvas(state, [
        {
          type: "putNode",
          node: {
            id: "script-anchor",
            type: "creative",
            position: { x: 0, y: 0 },
            data: { kind: "script", label: "锚点", text: "anchor" },
          },
        },
        {
          type: "putEdge",
          edge: { id: "edge-episode-1", source: "script_episode-1", target: "script-anchor" },
        },
        {
          type: "putEdge",
          edge: { id: "edge-episode-2", source: "script_episode-2", target: "script-anchor" },
        },
      ]);
      return { changed: true, result: null };
    });

    await deleteDramaEpisode(store, { episode_no: 1, episodeOrder: doc.episode_order ?? 0 });
    const graph = projectCanvas(store.snapshot.canvas);
    expect(
      graph.nodes.some((node) => node.type === "creative" && node.id === "script_episode-1"),
    ).toBe(true);
    expect(
      graph.nodes.some((node) => node.type === "creative" && node.id === "script_episode-2"),
    ).toBe(false);
    expect(graph.edges).toEqual([
      { id: "edge-episode-2", source: "script_episode-1", target: "script-anchor" },
    ]);
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("人物与地点实体支持项目级保存并保护锁定剧集引用", async () => {
  const root = await mkdtemp(join(tmpdir(), "drama-entities-"));
  const store = await ProjectStore.create(root, "剧本实体");
  try {
    await createDrama(store, {
      title: "来信",
      script: "第 1 集\n\n1-1 夜/外 · 旧港\n林舟：来了。",
    });
    const before = requireTestValue(dramaDocument(store.snapshot));
    const entities = requireTestValue(before.structured_script).entities;
    expect(entities.map((item) => [item.type, item.name])).toEqual([
      ["location", "旧港"],
      ["character", "林舟"],
    ]);
    const updated = await saveDramaEntities(store, {
      revision: before.revision,
      entities: entities.map((item) =>
        item.type === "location"
          ? { ...item, note: "潮湿的旧码头，远处有黄色航标灯。", aliases: ["老港口"] }
          : item,
      ),
    });
    expect(
      updated.structured_script?.entities.find((item) => item.type === "location"),
    ).toMatchObject({
      aliases: ["老港口"],
      note: "潮湿的旧码头，远处有黄色航标灯。",
    });
    await expect(
      saveDramaEntities(store, { revision: before.revision, entities }),
    ).rejects.toMatchObject({
      code: "AGENT_APPROVAL_STALE",
    });
    await store.updateGeneration((state) => {
      requireTestValue(requireTestValue(dramaDocument(state)).episodes[0]).locked = true;
      return { changed: true, result: null };
    });
    const locked = requireTestValue(dramaDocument(store.snapshot));
    const renamed = requireTestValue(locked.structured_script).entities.map((item) =>
      item.type === "location" ? { ...item, name: "旧港区" } : item,
    );
    await expect(
      saveDramaEntities(store, { revision: locked.revision, entities: renamed }),
    ).rejects.toMatchObject({
      code: "DRAMA_EPISODE_LOCKED",
    });
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("编辑 characters_md 时把人物小传导入实体，旧快照重开也会补导入", async () => {
  const root = await mkdtemp(join(tmpdir(), "drama-bios-import-"));
  let store = await ProjectStore.create(root, "人物小传");
  try {
    await createDrama(store, {
      title: "来信",
      script: "第 1 集\n\n1-1 夜/外 · 旧港\n林舟：来了。",
    });
    const before = requireTestValue(dramaDocument(store.snapshot));
    const updated = await editDramaField(store, {
      field: "characters_md",
      previous: before.characters_md,
      value: "## 林舟\n旧港的年轻船工。\n## 苏晚\n码头的账房。",
    });
    const lin = updated.structured_script?.entities.find(
      (entity) => entity.type === "character" && entity.name === "林舟",
    );
    const su = updated.structured_script?.entities.find(
      (entity) => entity.type === "character" && entity.name === "苏晚",
    );
    expect(lin).toMatchObject({ note: "旧港的年轻船工。", confirmed: true });
    expect(su).toMatchObject({ note: "码头的账房。", confirmed: true });
    expect(updated.script_bios_imported).toBe(true);

    // 模拟旧项目快照：已有结构化剧本与 characters_md，但没有导入标记和人物小传。
    await store.updateGeneration((state) => {
      const doc = requireTestValue(dramaDocument(state));
      delete doc.script_bios_imported;
      for (const entity of doc.structured_script?.entities ?? []) {
        if (entity.type === "character") {
          entity.note = "";
          entity.confirmed = false;
        }
      }
      return { changed: true, result: null };
    });
    const directory = store.directory;
    await store.close();
    store = await ProjectStore.open(directory);
    const reopened = requireTestValue(dramaDocument(store.snapshot));
    expect(reopened.script_bios_imported).toBe(true);
    expect(
      reopened.structured_script?.entities.find(
        (entity) => entity.type === "character" && entity.name === "林舟",
      ),
    ).toMatchObject({ note: "旧港的年轻船工。", confirmed: true });
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("保存结构化剧本前校验场内顺序，不合法整集不写入", async () => {
  const root = await mkdtemp(join(tmpdir(), "drama-script-validate-"));
  const store = await ProjectStore.create(root, "校验剧本");
  try {
    await createDrama(store, {
      title: "来信",
      script: "第 1 集\n\n1-1 夜/外 · 旧港\n林舟：来了。",
    });
    const before = requireTestValue(dramaDocument(store.snapshot));
    const episode = requireTestValue(before.episodes[0]);
    const structured = structuredClone(
      requireTestValue(
        requireTestValue(before.structured_script).episodes[String(episode.episode_no)],
      ),
    );
    const scene = requireTestValue(structured.scenes[0]);
    scene.elements = [
      {
        id: "ls_element_bad",
        type: "dialogue",
        text: "没有说话人。",
        character_id: "",
        extension: "",
      },
    ];
    await expect(
      saveDramaScript(store, {
        episode_no: episode.episode_no,
        episodeOrder: before.episode_order ?? 0,
        revision: episode.revision ?? 1,
        structured,
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      message: expect.stringContaining("第 1 场第 1 个元素：台词前面没有角色行"),
    });
    const after = requireTestValue(dramaDocument(store.snapshot));
    expect(after.episodes[0]?.script_md).toBe(episode.script_md);
    expect(after.revision).toBe(before.revision);
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("结构化剧本的实体引用按最终实体集合校验，悬空或错类型时整集不写入", async () => {
  const root = await mkdtemp(join(tmpdir(), "drama-script-entity-reference-validation-"));
  const store = await ProjectStore.create(root, "实体引用校验");
  try {
    await createDrama(store, {
      title: "来信",
      script: "第 1 集\n\n1-1 夜/外 · 旧港\n林舟：来了。",
    });
    const before = requireTestValue(dramaDocument(store.snapshot));
    const episode = requireTestValue(before.episodes[0]);
    const script = requireTestValue(before.structured_script);
    const structured = requireTestValue(script.episodes[String(episode.episode_no)]);
    const scene = requireTestValue(structured.scenes[0]);
    const location = requireTestValue(script.entities.find((entity) => entity.type === "location"));
    const character = requireTestValue(
      script.entities.find((entity) => entity.type === "character"),
    );
    const cases = [
      {
        name: "dangling location_id",
        mutate: (next: typeof structured) => {
          requireTestValue(next.scenes[0]).location_id = "missing-location";
        },
      },
      {
        name: "wrong-type location_id",
        mutate: (next: typeof structured) => {
          requireTestValue(next.scenes[0]).location_id = character.id;
        },
      },
      {
        name: "dangling extra_character_ids",
        mutate: (next: typeof structured) => {
          requireTestValue(next.scenes[0]).extra_character_ids = ["missing-character"];
        },
      },
      {
        name: "wrong-type extra_character_ids",
        mutate: (next: typeof structured) => {
          requireTestValue(next.scenes[0]).extra_character_ids = [location.id];
        },
      },
      {
        name: "dangling character element",
        mutate: (next: typeof structured) => {
          const element = requireTestValue(
            requireTestValue(next.scenes[0]).elements.find((item) => item.type === "character"),
          );
          element.character_id = "missing-speaker";
        },
      },
      {
        name: "wrong-type character element",
        mutate: (next: typeof structured) => {
          const element = requireTestValue(
            requireTestValue(next.scenes[0]).elements.find((item) => item.type === "character"),
          );
          element.character_id = location.id;
        },
      },
    ];
    for (const testCase of cases) {
      const next = structuredClone(structured);
      testCase.mutate(next);
      await expect(
        saveDramaScript(store, {
          episode_no: episode.episode_no,
          episodeOrder: before.episode_order ?? 0,
          revision: episode.revision ?? 1,
          structured: next,
        }),
        testCase.name,
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
      const after = requireTestValue(dramaDocument(store.snapshot));
      expect(after.revision, testCase.name).toBe(before.revision);
      expect(after.episodes[0]?.revision, testCase.name).toBe(episode.revision);
      expect(after.episodes[0]?.script_md, testCase.name).toBe(episode.script_md);
    }

    const next = structuredClone(structured);
    requireTestValue(next.scenes[0]).location_id = location.id;
    const entities = script.entities.map((entity) =>
      entity.id === location.id ? { ...entity, type: "character" as const } : entity,
    );
    await expect(
      saveDramaScript(store, {
        episode_no: episode.episode_no,
        episodeOrder: before.episode_order ?? 0,
        revision: episode.revision ?? 1,
        structured: next,
        entity_values: entities,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    const after = requireTestValue(dramaDocument(store.snapshot));
    expect(after.revision).toBe(before.revision);
    expect(after.episodes[0]?.revision).toBe(episode.revision);
    expect(after.episodes[0]?.script_md).toBe(episode.script_md);
    expect(after.structured_script?.entities).toEqual(script.entities);
    expect(scene.location_id).toBe(location.id);
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("实体保存不能把已引用地点或人物改成另一实体类型", async () => {
  const root = await mkdtemp(join(tmpdir(), "drama-entity-type-reference-validation-"));
  const store = await ProjectStore.create(root, "实体类型引用校验");
  try {
    await createDrama(store, {
      title: "来信",
      script: "第 1 集\n\n1-1 夜/外 · 旧港\n林舟：来了。",
    });
    const before = requireTestValue(dramaDocument(store.snapshot));
    const script = requireTestValue(before.structured_script);
    const location = requireTestValue(script.entities.find((entity) => entity.type === "location"));
    const character = requireTestValue(
      script.entities.find((entity) => entity.type === "character"),
    );
    const episode = requireTestValue(before.episodes[0]);

    for (const [name, id, type] of [
      ["location reference", location.id, "character"],
      ["character reference", character.id, "location"],
    ] as const) {
      const entities = script.entities.map((entity) =>
        entity.id === id ? { ...entity, type } : entity,
      );
      await expect(
        saveDramaEntities(store, { revision: before.revision, entities }),
        name,
      ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
      const after = requireTestValue(dramaDocument(store.snapshot));
      expect(after.revision, name).toBe(before.revision);
      expect(after.episodes[0]?.revision, name).toBe(episode.revision);
      expect(after.episodes[0]?.script_md, name).toBe(episode.script_md);
      expect(after.structured_script?.entities, name).toEqual(script.entities);
    }
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("删除仍被剧本场次引用的实体被拒绝，未引用实体可正常删除", async () => {
  const root = await mkdtemp(join(tmpdir(), "drama-entity-refs-"));
  const store = await ProjectStore.create(root, "实体引用");
  try {
    await createDrama(store, {
      title: "来信",
      script: "第 1 集\n\n1-1 夜/外 · 旧港\n林舟：来了。",
    });
    const before = requireTestValue(dramaDocument(store.snapshot));
    const script = requireTestValue(before.structured_script);
    const lin = requireTestValue(script.entities.find((entity) => entity.name === "林舟"));
    await expect(
      saveDramaEntities(store, {
        revision: before.revision,
        entities: script.entities.filter((entity) => entity.id !== lin.id),
      }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      message: expect.stringContaining("仍被第 1 集剧本引用"),
    });

    const added = await saveDramaEntities(store, {
      revision: before.revision,
      entities: [
        ...script.entities,
        {
          id: "ls_entity_unused",
          type: "character",
          name: "路人",
          aliases: [],
          note: "尚未出场。",
          canvas_node_id: "",
          confirmed: true,
        },
      ],
    });
    expect(
      added.structured_script?.entities.some((entity) => entity.id === "ls_entity_unused"),
    ).toBe(true);
    const removed = await saveDramaEntities(store, {
      revision: added.revision,
      entities: added.structured_script?.entities.filter(
        (entity) => entity.id !== "ls_entity_unused",
      ),
    });
    expect(
      removed.structured_script?.entities.some((entity) => entity.id === "ls_entity_unused"),
    ).toBe(false);
  } finally {
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});
