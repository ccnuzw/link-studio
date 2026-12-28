import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { app, type BrowserWindow, dialog, ipcMain } from "electron";
import { afterEach, expect, test, vi } from "vitest";
import {
  ProjectChannels,
  type ProjectMethod,
} from "../../packages/link-studio-core/src/projects-api";
import { ProjectIpc } from "../../src/main/project/ipc";
import { requireTestValue } from "../require-test-value";

vi.mock("electron", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    app: Object.assign(new EventEmitter(), { isPackaged: false, getAppPath: () => process.cwd() }),
    dialog: { showOpenDialog: vi.fn(), showSaveDialog: vi.fn() },
    ipcMain: Object.assign(new EventEmitter(), { handle: vi.fn(), removeHandler: vi.fn() }),
  };
});

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAC0lEQVR4nGNgwAIAABUAAapll8QAAAAASUVORK5CYII=",
  "base64",
);

const roots: string[] = [];

afterEach(async () => {
  app.removeAllListeners();
  ipcMain.removeAllListeners();
  vi.clearAllMocks();
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

function makeWindow(id: number, url: string) {
  const frame = { url };
  const sender = Object.assign(new EventEmitter(), {
    id,
    mainFrame: frame,
    session: { protocol: { handle: vi.fn(), unhandle: vi.fn() } },
    isCrashed: () => false,
    isDestroyed: () => false,
    send: vi.fn(),
  });
  const window = Object.assign(new EventEmitter(), {
    webContents: sender,
    isDestroyed: () => false,
  });
  return { frame, sender, window: window as unknown as BrowserWindow };
}

function invokeFor(sender: ReturnType<typeof makeWindow>["sender"], frame: { url: string }) {
  return (method: ProjectMethod, input: Record<string, unknown> = {}) => {
    const handler = requireTestValue(
      vi.mocked(ipcMain.handle).mock.calls.find(([channel]) => channel === ProjectChannels[method]),
    )[1];
    return handler({ sender, senderFrame: frame } as never, { requestId: randomUUID(), ...input });
  };
}

test("批量导出：取消、碰撞命名、无效/不可用素材和项目授权", async () => {
  const root = await mkdtemp(join(tmpdir(), "link-batch-export-"));
  const destination = await mkdtemp(join(tmpdir(), "link-batch-export-target-"));
  roots.push(root, destination);
  const settings = {
    agent: { openCanvas: vi.fn(), closeCanvas: vi.fn() },
    registry: { reconcileJobPins: vi.fn(), indexFilingReferences: vi.fn() },
  };
  const ipc = new ProjectIpc(
    root,
    join(process.cwd(), "out/media"),
    async () => settings as never,
    {} as never,
    "",
  );
  const first = makeWindow(41, "file:///batch-export-a.html");
  const second = makeWindow(42, "file:///batch-export-b.html");
  ipc.registerWindow(first.window, first.frame.url);
  ipc.registerWindow(second.window, second.frame.url);
  const invoke = invokeFor(first.sender, first.frame);
  const invokeOther = invokeFor(second.sender, second.frame);

  vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({ canceled: false, filePaths: [root] });
  const selected = await invoke("selectProjectParent");
  expect(selected).toMatchObject({ ok: true, value: { cancelled: false } });
  const created = await invoke("create", {
    directoryToken: selected.value.directoryToken,
    operationId: randomUUID(),
    name: "批量导出",
    projectKind: "canvas",
  });
  expect(created).toMatchObject({ ok: true });
  const projectHandle = created.value.projectHandle;
  const image = await invoke("attachImage", {
    projectHandle,
    operationId: randomUUID(),
    name: "镜头.png",
    bytes: new Uint8Array(png),
  });
  expect(image).toMatchObject({ ok: true });
  const assetId = image.value.asset.assetId;

  vi.mocked(dialog.showSaveDialog).mockResolvedValueOnce({ canceled: true, filePath: "" });
  expect(
    await invoke("saveAssetCopy", { projectHandle, assetId, fileName: "自定义版本.png" }),
  ).toMatchObject({ ok: true, value: { saved: false } });

  const customCopy = join(destination, "自定义版本.png");
  vi.mocked(dialog.showSaveDialog).mockResolvedValueOnce({ canceled: false, filePath: customCopy });
  expect(
    await invoke("saveAssetCopy", { projectHandle, assetId, fileName: "自定义版本.png" }),
  ).toMatchObject({ ok: true, value: { saved: true } });
  expect(await readFile(customCopy)).toEqual(png);

  const blockedTarget = join(destination, "blocked.png");
  await mkdir(blockedTarget);
  vi.mocked(dialog.showSaveDialog).mockResolvedValueOnce({
    canceled: false,
    filePath: blockedTarget,
  });
  expect(await invoke("saveAssetCopy", { projectHandle, assetId })).toMatchObject({
    ok: false,
    error: { code: "EXPORT_TARGET_BUSY" },
  });

  const exchange = join(destination, "画布.canvas.json");
  vi.mocked(dialog.showSaveDialog).mockResolvedValueOnce({ canceled: true, filePath: "" });
  expect(
    await invoke("saveCanvasExchange", {
      projectHandle,
      fileName: "画布.canvas.json",
      json: '{"format":"link-studio/canvas"}',
    }),
  ).toMatchObject({ ok: true, value: { saved: false } });
  vi.mocked(dialog.showSaveDialog).mockResolvedValueOnce({ canceled: false, filePath: exchange });
  expect(
    await invoke("saveCanvasExchange", {
      projectHandle,
      fileName: "画布.canvas.json",
      json: '{"format":"link-studio/canvas"}',
    }),
  ).toMatchObject({ ok: true, value: { saved: true } });
  expect(await readFile(exchange, "utf8")).toBe('{"format":"link-studio/canvas"}');
  vi.mocked(dialog.showSaveDialog).mockResolvedValueOnce({
    canceled: false,
    filePath: join(destination, "missing", "画布.canvas.json"),
  });
  expect(
    await invoke("saveCanvasExchange", {
      projectHandle,
      fileName: "画布.canvas.json",
      json: '{"format":"link-studio/canvas"}',
    }),
  ).toMatchObject({ ok: false, error: { code: "PROJECT_SAVE_FAILED" } });

  vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({ canceled: true, filePaths: [] });
  expect(await invoke("exportAssets", { projectHandle, assetIds: [assetId] })).toMatchObject({
    ok: true,
    value: { cancelled: true, exported: [], skipped: [] },
  });

  await writeFile(join(destination, "镜头.png"), "existing");
  vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({
    canceled: false,
    filePaths: [destination],
  });
  const collision = await invoke("exportAssets", { projectHandle, assetIds: [assetId] });
  expect(collision).toMatchObject({
    ok: true,
    value: {
      cancelled: false,
      exported: [{ assetId, fileName: "镜头 (2).png" }],
      skipped: [],
    },
  });
  expect(await readFile(join(destination, "镜头.png"), "utf8")).toBe("existing");
  expect(await readFile(join(destination, "镜头 (2).png"))).toEqual(png);

  const upper = await invoke("attachImage", {
    projectHandle,
    operationId: randomUUID(),
    name: "SHOT.PNG",
    bytes: new Uint8Array(png),
  });
  const lower = await invoke("attachImage", {
    projectHandle,
    operationId: randomUUID(),
    name: "shot.png",
    bytes: new Uint8Array(png),
  });
  vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({
    canceled: false,
    filePaths: [destination],
  });
  expect(
    await invoke("exportAssets", {
      projectHandle,
      assetIds: [upper.value.asset.assetId, lower.value.asset.assetId],
    }),
  ).toMatchObject({
    ok: true,
    value: {
      exported: [{ fileName: "SHOT.PNG" }, { fileName: "shot (2).png" }],
    },
  });

  const projectDirectory = join(
    root,
    requireTestValue((await readdir(root)).find((entry) => entry.endsWith(".linkstudio"))),
  );
  const sha256 = image.value.asset.sha256;
  await rm(join(projectDirectory, "assets", "sha256", sha256.slice(0, 2), sha256));
  const missingId = randomUUID();
  vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({
    canceled: false,
    filePaths: [destination],
  });
  expect(
    await invoke("exportAssets", { projectHandle, assetIds: [missingId, assetId] }),
  ).toMatchObject({
    ok: true,
    value: {
      cancelled: false,
      exported: [],
      skipped: [
        { assetId: missingId, reason: "not-found" },
        { assetId, reason: "unavailable" },
      ],
    },
  });

  vi.mocked(dialog.showOpenDialog).mockClear();
  expect(await invokeOther("exportAssets", { projectHandle, assetIds: [assetId] })).toMatchObject({
    ok: false,
    error: { code: "PROJECT_NOT_OPEN" },
  });
  expect(dialog.showOpenDialog).not.toHaveBeenCalled();

  await invoke("close", { projectHandle });
});
