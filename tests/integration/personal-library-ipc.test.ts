import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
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
    dialog: { showOpenDialog: vi.fn() },
    ipcMain: Object.assign(new EventEmitter(), { handle: vi.fn(), removeHandler: vi.fn() }),
  };
});

const png = new Uint8Array(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAC0lEQVR4nGNgwAIAABUAAapll8QAAAAASUVORK5CYII=",
    "base64",
  ),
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

test("个人库选择授权：另一项目删除源文件夹后已选素材仍可引入，新选择继续拒绝", async () => {
  const root = await mkdtemp(join(tmpdir(), "link-library-selection-ipc-"));
  roots.push(root);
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
  const sourceClient = makeWindow(51, "file:///library-selection-source.html");
  const targetClient = makeWindow(52, "file:///library-selection-target.html");
  ipc.registerWindow(sourceClient.window, sourceClient.frame.url);
  ipc.registerWindow(targetClient.window, targetClient.frame.url);
  const invokeFor =
    (client: ReturnType<typeof makeWindow>) =>
    (method: ProjectMethod, input: Record<string, unknown> = {}) => {
      const handler = requireTestValue(
        vi
          .mocked(ipcMain.handle)
          .mock.calls.find(([channel]) => channel === ProjectChannels[method]),
      )[1];
      return handler({ sender: client.sender, senderFrame: client.frame } as never, {
        requestId: randomUUID(),
        ...input,
      });
    };
  const sourceInvoke = invokeFor(sourceClient);
  const targetInvoke = invokeFor(targetClient);
  const ok = async (
    invoke: ReturnType<typeof invokeFor>,
    method: ProjectMethod,
    input: Record<string, unknown> = {},
  ) => {
    const response = await invoke(method, input);
    expect(response, method).toMatchObject({ ok: true });
    return response.value;
  };

  vi.mocked(dialog.showOpenDialog).mockResolvedValue({ canceled: false, filePaths: [root] });
  const sourceParent = await ok(sourceInvoke, "selectProjectParent");
  const targetParent = await ok(targetInvoke, "selectProjectParent");
  const source = await ok(sourceInvoke, "create", {
    directoryToken: sourceParent.directoryToken,
    operationId: randomUUID(),
    name: "来源",
    projectKind: "canvas",
  });
  const target = await ok(targetInvoke, "create", {
    directoryToken: targetParent.directoryToken,
    operationId: randomUUID(),
    name: "目标",
    projectKind: "canvas",
  });
  try {
    const imported = await ok(sourceInvoke, "attachImage", {
      projectHandle: source.projectHandle,
      operationId: randomUUID(),
      name: "源.png",
      bytes: png,
    });
    const folder = await ok(sourceInvoke, "createLibraryFolder", {
      projectHandle: source.projectHandle,
      name: "同步",
    });
    const libraryItem = await ok(sourceInvoke, "registerLibrary", {
      projectHandle: source.projectHandle,
      assetId: imported.asset.assetId,
      folderId: folder.id,
    });

    const selection = await ok(targetInvoke, "authorizeLibrarySelection", {
      projectHandle: target.projectHandle,
      itemId: libraryItem.assetId,
    });
    expect(
      await ok(sourceInvoke, "deleteLibraryFolder", {
        projectHandle: source.projectHandle,
        folderId: folder.id,
      }),
    ).toEqual({ removed: 1 });

    expect(
      await targetInvoke("authorizeLibrarySelection", {
        projectHandle: target.projectHandle,
        itemId: libraryItem.assetId,
      }),
    ).toMatchObject({ ok: false, error: { code: "ASSET_NOT_FOUND" } });
    expect(
      await targetInvoke("attachLibrary", {
        projectHandle: target.projectHandle,
        itemId: libraryItem.assetId,
        operationId: randomUUID(),
      }),
    ).toMatchObject({ ok: false, error: { code: "ASSET_NOT_FOUND" } });

    expect(
      await ok(targetInvoke, "attachLibrary", {
        projectHandle: target.projectHandle,
        itemId: libraryItem.assetId,
        operationId: randomUUID(),
        selectionToken: selection.selectionToken,
      }),
    ).toMatchObject({ asset: { metadata: { libraryItemId: libraryItem.assetId } } });

    const retryItem = await ok(sourceInvoke, "registerLibrary", {
      projectHandle: source.projectHandle,
      assetId: imported.asset.assetId,
    });
    const retrySelection = await ok(targetInvoke, "authorizeLibrarySelection", {
      projectHandle: target.projectHandle,
      itemId: retryItem.assetId,
    });
    const library = (
      ipc as unknown as {
        library: { attach: (...args: unknown[]) => Promise<unknown> };
      }
    ).library;
    const attach = library.attach;
    library.attach = vi.fn().mockRejectedValue(new Error("simulated copy failure"));
    try {
      expect(
        await targetInvoke("attachLibrary", {
          projectHandle: target.projectHandle,
          itemId: retryItem.assetId,
          operationId: randomUUID(),
          selectionToken: retrySelection.selectionToken,
        }),
      ).toMatchObject({ ok: false });
    } finally {
      library.attach = attach;
    }
    expect(
      await targetInvoke("attachLibrary", {
        projectHandle: target.projectHandle,
        itemId: retryItem.assetId,
        operationId: randomUUID(),
        selectionToken: retrySelection.selectionToken,
      }),
    ).toMatchObject({ ok: false, error: { code: "ASSET_NOT_FOUND" } });
  } finally {
    await ok(targetInvoke, "close", { projectHandle: target.projectHandle });
    await ok(sourceInvoke, "close", { projectHandle: source.projectHandle });
  }
});
