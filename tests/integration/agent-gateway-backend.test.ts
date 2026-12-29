import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import type { Run } from "../../packages/agent-runtime/runtime-core/src/store/types";
import { fakeGo } from "../../packages/agent-runtime/runtime-core/test/fake-go";
import { addCanvasGateway } from "../../packages/agent-runtime/src/canvas-gateway";
import { AgentWorkerClient } from "../../packages/agent-runtime/src/client";
import { createLocalGateway } from "../../packages/agent-runtime/src/gateway";
import { SpikeTargets } from "../../packages/agent-runtime/src/targets";
import { CanvasAgentService } from "../../src/main/project/canvas-agent";
import { ProjectStore } from "../../src/main/project/store";

const clients: AgentWorkerClient[] = [];
const servers: Awaited<ReturnType<typeof fakeGo>>[] = [];
const directories: string[] = [];
const workerPath =
  process.env.LINK_STUDIO_AGENT_WORKER ?? join(process.cwd(), "out/agent-runtime/worker.mjs");

afterEach(async () => {
  for (const client of clients.splice(0)) await client.close().catch(() => undefined);
  for (const server of servers.splice(0)) await server.close();
  for (const directory of directories.splice(0))
    await rm(directory, { recursive: true, force: true });
});

it("inspect 数组参数经过 Worker、Gateway 和真实 CanvasAgentService", async () => {
  const root = await mkdtemp(join(tmpdir(), "link-agent-real-backend-"));
  directories.push(root);
  const store = await ProjectStore.create(root, "Agent inspect backend");
  const assetA = randomUUID();
  const assetB = randomUUID();
  const videoAsset = randomUUID();
  const foreignVideoAsset = randomUUID();
  const missingAsset = randomUUID();
  const pngA = "QUJD";
  const pngB = "REVG";
  const asset = (assetId: string, hash: string, mediaType: "image" | "video" = "image") => ({
    assetId,
    createdAt: new Date().toISOString(),
    displayName: assetId,
    mediaType,
    mimeType: mediaType === "video" ? "video/mp4" : "image/png",
    sha256: hash.repeat(64),
    sizeBytes: 3,
    importMode: "copy" as const,
    storage: { kind: "blob" as const, hash: hash.repeat(64) },
    metadata: {},
    availability: "ready" as const,
    origin: "generated" as const,
  });
  await store.updateGeneration((state) => {
    state.assets[assetA] = asset(assetA, "a");
    state.assets[assetB] = asset(assetB, "b");
    state.assets[videoAsset] = asset(videoAsset, "c", "video");
    state.assets[foreignVideoAsset] = asset(foreignVideoAsset, "d", "video");
    return { changed: true, result: undefined };
  });
  await store.applyCanvasOperations({
    operationId: randomUUID(),
    expectedCanvasRevision: store.getCanvas().canvasRevision,
    operations: [
      {
        type: "putNode",
        node: {
          id: "node-a",
          type: "creative",
          position: { x: 0, y: 0 },
          data: { kind: "image", label: "A", text: "A", assetId: assetA },
        },
      },
      {
        type: "putNode",
        node: {
          id: "node-b",
          type: "creative",
          position: { x: 100, y: 0 },
          data: { kind: "image", label: "B", text: "B", assetId: assetB },
        },
      },
    ],
  });
  const media = {
    inspect: async (_store: ProjectStore, current: { assetId: string }) => ({
      assetId: current.assetId,
      mime: "image/png",
      data: current.assetId === assetA ? pngA : pngB,
    }),
    attachment: async (_store: ProjectStore, current: { assetId: string }) => ({
      asset_id: current.assetId,
      kind: "image" as const,
      name: current.assetId,
      mime_type: "image/png",
      byte_size: 3,
      image: {
        mime_type: "image/png",
        data: current.assetId === assetA ? pngA : pngB,
      },
    }),
    sampleVideo: async (_store: ProjectStore, current: { assetId: string }) => {
      return {
        duration: 1,
        frames: [{ at: 0.5, mime_type: "image/png", data: current.assetId }],
      };
    },
  };
  const registry = {
    redactor: () => ({ redact: (value: string) => value }),
    list: () => ({ providers: [], plugins: [] }),
  };
  const agent = new CanvasAgentService(
    null as never,
    async () => registry as never,
    media as never,
  );
  agent.attach(store);
  const projectId = agent.key(store);
  const scope = { kind: "canvas" as const, projectId };
  const bridge = async (command: string, args: unknown) => {
    if (command === "model")
      return { name: "fixture", vision: true, context_window: 32768, max_tokens: 1024 };
    return agent.command(command.slice("canvas:".length), args);
  };

  try {
    await expect(
      agent.command("inspect", {
        project: projectId,
        runId: "fresh-main",
        media: "image",
        input: { nodeId: "node-a" },
      }),
    ).rejects.toMatchObject({ code: "AGENT_READ_REQUIRED" });

    const targets = new SpikeTargets(":memory:");
    try {
      const { engineId } = targets.scope(scope);
      targets.bindSession("gateway-session", scope);
      const gateway = addCanvasGateway(createLocalGateway({ targets }), targets, bridge, () => [
        assetA,
        videoAsset,
      ]);
      const context = {
        user_id: "1",
        mode: "all",
        canvas_id: engineId,
        session_id: "gateway-session",
        run_id: "gateway-run",
      };

      const inspected = await gateway.tool(
        context,
        "canvas_inspect_image",
        { nodeIds: ["node-a"] },
        { toolCallId: "gateway-node" },
      );
      expect(inspected).toMatchObject({ is_error: false, images: [{ data: pngA }] });

      const attached = await gateway.tool(
        context,
        "canvas_inspect_image",
        { assetIds: [assetA] },
        { toolCallId: "gateway-asset" },
      );
      expect(attached).toMatchObject({ is_error: false, images: [{ data: pngA }] });

      const foreignAsset = await gateway.tool(
        context,
        "canvas_inspect_image",
        { assetIds: [assetB] },
        { toolCallId: "gateway-foreign-asset" },
      );
      expect(foreignAsset).toMatchObject({
        is_error: true,
        content: "AGENT_MEDIA_UNAVAILABLE",
      });

      const inspectedVideo = await gateway.tool(
        context,
        "canvas_inspect_video",
        { assetIds: [videoAsset] },
        { toolCallId: "gateway-video" },
      );
      expect(inspectedVideo).toMatchObject({
        is_error: false,
        images: [{ mime_type: "image/png", data: videoAsset }],
      });

      const foreignVideo = await gateway.tool(
        context,
        "canvas_inspect_video",
        { assetIds: [foreignVideoAsset] },
        { toolCallId: "gateway-foreign-video" },
      );
      expect(foreignVideo).toMatchObject({
        is_error: true,
        content: "AGENT_MEDIA_UNAVAILABLE",
      });

      const unavailable = await gateway.tool(
        context,
        "canvas_inspect_image",
        { assetIds: [missingAsset] },
        { toolCallId: "gateway-missing" },
      );
      expect(unavailable).toMatchObject({
        is_error: true,
        content: "AGENT_MEDIA_UNAVAILABLE",
      });
    } finally {
      targets.close();
    }

    const server = await fakeGo({
      turns: [
        {
          tools: [{ id: "scalar", name: "canvas_inspect_image", args: { nodeIds: "node-a" } }],
        },
        {
          tools: [
            {
              id: "multi",
              name: "canvas_inspect_image",
              args: { nodeIds: ["node-a", "node-b"] },
            },
          ],
        },
        {
          tools: [
            {
              id: "attachment",
              name: "canvas_inspect_image",
              args: { assetIds: [assetB] },
            },
          ],
        },
        { text: "看完了" },
      ],
    });
    servers.push(server);
    const directory = await mkdtemp(join(tmpdir(), "link-agent-real-worker-"));
    directories.push(directory);
    const worker = await AgentWorkerClient.open({
      workerPath,
      directory,
      modelBridgeUrl: server.url,
      settings: bridge,
    });
    clients.push(worker);
    await worker.request("recoverCanvas", { scope });
    const { sessionId } = await worker.request<{ sessionId: string }>("create", { scope });
    const run = await worker.request<Run>("start", {
      scope,
      sessionId,
      message: "检查两张图片",
      attachments: [
        {
          asset_id: assetB,
          kind: "image",
          name: "本轮附件",
          mime_type: "image/png",
          url: `asset:${assetB}`,
          image: { mime_type: "image/png", data: pngB },
        },
      ],
    });
    await worker.request("idle");

    const requests = JSON.stringify(server.modelRequests.map(({ body }) => body.messages));
    expect(requests).toContain(`data:image/png;base64,${pngA}`);
    expect(requests).toContain(`data:image/png;base64,${pngB}`);
    const last = server.modelRequests.at(-1);
    if (!last) throw new Error("没有模型请求");
    const toolResults = (last.body.messages as { role: string; content?: unknown }[])
      .filter(({ role }) => role === "tool")
      .map(({ content }) => String(content));
    expect(toolResults.slice(0, 3).map((content) => JSON.parse(content))).toEqual([
      { assetIds: [assetA] },
      { assetIds: [assetA, assetB] },
      { assetIds: [assetB] },
    ]);
    const state = await worker.request<{ runs: Run[] }>("state", {
      scope,
      sessionId,
      runId: run.id,
    });
    expect(state.runs).toContainEqual(expect.objectContaining({ id: run.id, status: "succeeded" }));
  } finally {
    agent.detach(store);
    await store.close();
  }
});
