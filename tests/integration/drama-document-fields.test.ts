import { createHash, randomUUID } from "node:crypto";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { projectCanvas } from "../../src/main/project/canvas";
import {
  createDrama,
  deleteDramaEpisode,
  dramaDocument,
  editDramaField,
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
