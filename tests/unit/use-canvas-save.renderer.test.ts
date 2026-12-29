// @vitest-environment jsdom
import type {
  ProjectCanvasView,
  ProjectResult,
  ProjectSession,
  ProjectValues,
} from "@link-studio/core";
import { act, createElement } from "react";
import { expect, it, vi } from "vitest";
import { closeCanvasBeforeWindowClose } from "../../src/renderer/workspace/canvas-close-handshake";
import { createProjectCanvasLoadEpoch } from "../../src/renderer/workspace/project-canvas-load";
import { type CanvasSaveState, useCanvasSave } from "../../src/renderer/workspace/use-canvas-save";
import { advanceRendererTimers, mountRenderer, stubProperty } from "./renderer-test";

type ApplyResult = ProjectResult<ProjectValues["applyCanvasOperations"]>;
type GetCanvasResult = ProjectResult<ProjectValues["getCanvas"]>;

const script = {
  id: "script",
  type: "creative" as const,
  position: { x: 0, y: 0 },
  data: { kind: "script" as const, label: "脚本", text: "初稿" },
};

const canvas = (text: string): ProjectCanvasView => ({
  nodes: [{ ...script, data: { ...script.data, text } }],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
});

const persisted = (
  text: string,
  revision: number,
  canvasRevision: number,
): ProjectValues["getCanvas"] => ({ canvas: canvas(text), revision, canvasRevision });

const session = (projectHandle: string, revision: number): ProjectSession => ({
  projectHandle,
  projectId: `${projectHandle}-id`,
  name: projectHandle,
  schemaVersion: 1,
  revision,
  recoveredFromPrevious: false,
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function failed(): ApplyResult {
  return {
    ok: false,
    requestId: "request-failed",
    error: {
      code: "PROJECT_SAVE_FAILED",
      retryable: true,
      messageKey: "PROJECT_SAVE_FAILED",
    },
  };
}

function saved(revision: number, canvasRevision: number): ApplyResult {
  return {
    ok: true,
    requestId: `request-${revision}`,
    value: { revision, canvasRevision },
  };
}

type HarnessProps = {
  session: ProjectSession;
  canvas: ProjectCanvasView;
  updateRevision: (projectHandle: string, revision: number) => void;
  capture: (state: CanvasSaveState) => void;
};

function SaveHarness({ session, canvas: currentCanvas, updateRevision, capture }: HarnessProps) {
  capture(useCanvasSave(session, currentCanvas, false, false, updateRevision));
  return null;
}

function harness(
  initialSession: ProjectSession,
  initialCanvas: ProjectCanvasView,
  updateRevision = vi.fn(),
) {
  let currentSession = initialSession;
  let currentCanvas = initialCanvas;
  let state!: CanvasSaveState;
  const capture = (next: CanvasSaveState) => {
    state = next;
  };
  const render = () =>
    createElement(SaveHarness, {
      session: currentSession,
      canvas: currentCanvas,
      updateRevision,
      capture,
    });

  const mounted = mountRenderer(render());
  return {
    mounted,
    updateRevision,
    get state() {
      return state;
    },
    rerender(nextSession: ProjectSession, nextCanvas: ProjectCanvasView) {
      currentSession = nextSession;
      currentCanvas = nextCanvas;
      mounted.rerender(render());
    },
  };
}

function installDesktop(
  applyCanvasOperations: typeof window.desktop.projects.applyCanvasOperations,
  getCanvas: typeof window.desktop.projects.getCanvas = vi.fn(),
) {
  stubProperty(window, "desktop", {
    projects: { applyCanvasOperations, getCanvas },
  });
  stubProperty(
    globalThis.crypto,
    "randomUUID",
    vi.fn(() => "00000000-0000-4000-8000-000000000001"),
  );
}

it("保存失败后按有限退避自动重试，服务恢复后清除 dirty/error", async () => {
  vi.useFakeTimers();
  const apply = vi
    .fn<typeof window.desktop.projects.applyCanvasOperations>()
    .mockResolvedValueOnce(failed())
    .mockResolvedValueOnce(saved(2, 2));
  installDesktop(apply);

  const active = session("project-a", 1);
  const view = harness(active, canvas("初稿"));
  act(() => view.state.load("project-a", persisted("初稿", 1, 1), canvas("初稿")));
  view.rerender(active, canvas("改稿"));

  await advanceRendererTimers(450);
  await view.mounted.flush();
  expect(apply).toHaveBeenCalledTimes(1);
  expect(view.state.error).toBe("PROJECT_SAVE_FAILED");
  expect(view.state.dirty).toBe(true);

  await advanceRendererTimers(1000);
  await view.mounted.flush();
  expect(apply).toHaveBeenCalledTimes(2);
  expect(view.state.error).toBeNull();
  expect(view.state.dirty).toBe(false);
  expect(view.state.canvasRevision).toBe(2);
});

it("持续失败后关闭握手明确失败，服务恢复后显式 close/save 成功", async () => {
  vi.useFakeTimers();
  const apply = vi
    .fn<typeof window.desktop.projects.applyCanvasOperations>()
    .mockResolvedValue(failed());
  installDesktop(apply);

  const active = session("project-a", 1);
  const view = harness(active, canvas("初稿"));
  act(() => view.state.load("project-a", persisted("初稿", 1, 1), canvas("初稿")));
  view.rerender(active, canvas("改稿"));

  await advanceRendererTimers(450);
  await view.mounted.flush();
  await advanceRendererTimers(1000);
  await view.mounted.flush();
  await advanceRendererTimers(2000);
  await view.mounted.flush();
  await advanceRendererTimers(4000);
  await view.mounted.flush();
  expect(apply).toHaveBeenCalledTimes(4);
  expect(view.state.error).toBe("PROJECT_SAVE_FAILED");
  expect(view.state.dirty).toBe(true);

  const setWriting = vi.fn();
  const loads = createProjectCanvasLoadEpoch();
  const loadToken = loads.begin(active.projectHandle);
  let failedClose = true;
  await act(async () => {
    failedClose = await closeCanvasBeforeWindowClose({
      session: active,
      loadToken,
      loads,
      busy: false,
      flushDrama: null,
      saveCanvas: view.state.save,
      setWriting,
      setProjectError: vi.fn(),
    });
  });
  expect(failedClose).toBe(false);
  expect(setWriting.mock.calls).toEqual([[true], [false]]);
  expect(apply).toHaveBeenCalledTimes(5);

  apply.mockResolvedValueOnce(saved(2, 2));
  let successfulClose = false;
  await act(async () => {
    successfulClose = await closeCanvasBeforeWindowClose({
      session: active,
      loadToken,
      loads,
      busy: false,
      flushDrama: null,
      saveCanvas: view.state.save,
      setWriting,
      setProjectError: vi.fn(),
    });
  });
  expect(successfulClose).toBe(true);
  expect(apply).toHaveBeenCalledTimes(6);
  await view.mounted.flush();
  expect(view.state.error).toBeNull();
  expect(view.state.dirty).toBe(false);
});

it("持续失败最多执行三次自动重试，不形成无限循环", async () => {
  vi.useFakeTimers();
  const apply = vi
    .fn<typeof window.desktop.projects.applyCanvasOperations>()
    .mockResolvedValue(failed());
  installDesktop(apply);

  const active = session("project-a", 1);
  const view = harness(active, canvas("初稿"));
  act(() => view.state.load("project-a", persisted("初稿", 1, 1), canvas("初稿")));
  view.rerender(active, canvas("改稿"));

  await advanceRendererTimers(450);
  await view.mounted.flush();
  await advanceRendererTimers(1000);
  await view.mounted.flush();
  await advanceRendererTimers(2000);
  await view.mounted.flush();
  await advanceRendererTimers(4000);
  await view.mounted.flush();
  await advanceRendererTimers(30000);
  await view.mounted.flush();

  expect(apply).toHaveBeenCalledTimes(4);
  expect(view.state.error).toBe("PROJECT_SAVE_FAILED");
  expect(view.state.dirty).toBe(true);
});

it("窗口重新激活可提前触发失败保存的重试", async () => {
  vi.useFakeTimers();
  const apply = vi
    .fn<typeof window.desktop.projects.applyCanvasOperations>()
    .mockResolvedValueOnce(failed())
    .mockResolvedValueOnce(saved(2, 2));
  installDesktop(apply);

  const active = session("project-a", 1);
  const view = harness(active, canvas("初稿"));
  act(() => view.state.load("project-a", persisted("初稿", 1, 1), canvas("初稿")));
  view.rerender(active, canvas("改稿"));

  await advanceRendererTimers(450);
  await view.mounted.flush();
  act(() => window.dispatchEvent(new Event("focus")));
  await view.mounted.flush();

  expect(apply).toHaveBeenCalledTimes(2);
  expect(view.state.error).toBeNull();
  expect(view.state.dirty).toBe(false);
});

it("显式 retry 会复用失败批次并取消已排自动重试", async () => {
  vi.useFakeTimers();
  const apply = vi
    .fn<typeof window.desktop.projects.applyCanvasOperations>()
    .mockResolvedValueOnce(failed())
    .mockResolvedValueOnce(saved(2, 2));
  installDesktop(apply);

  const active = session("project-a", 1);
  const view = harness(active, canvas("初稿"));
  act(() => view.state.load("project-a", persisted("初稿", 1, 1), canvas("初稿")));
  view.rerender(active, canvas("改稿"));

  await advanceRendererTimers(450);
  await view.mounted.flush();
  const first = apply.mock.calls[0]?.[0];
  expect(first).toBeDefined();
  expect(view.state.error).toBe("PROJECT_SAVE_FAILED");

  await act(async () => {
    expect(await view.state.save(active)).toEqual({ ...active, revision: 2 });
  });
  expect(apply).toHaveBeenCalledTimes(2);
  expect(apply.mock.calls[1]?.[0]).toEqual(first);
  expect(view.state.error).toBeNull();
  expect(view.state.dirty).toBe(false);

  await advanceRendererTimers(10000);
  expect(apply).toHaveBeenCalledTimes(2);
});

it("显式 recover 会清除失败状态并取消已排自动重试", async () => {
  vi.useFakeTimers();
  const apply = vi
    .fn<typeof window.desktop.projects.applyCanvasOperations>()
    .mockResolvedValueOnce(failed());
  const getCanvas = vi.fn<typeof window.desktop.projects.getCanvas>().mockResolvedValue({
    ok: true,
    requestId: "recover-a",
    value: persisted("服务端版本", 3, 4),
  });
  installDesktop(apply, getCanvas);

  const active = session("project-a", 1);
  const view = harness(active, canvas("初稿"));
  act(() => view.state.load("project-a", persisted("初稿", 1, 1), canvas("初稿")));
  view.rerender(active, canvas("改稿"));
  await advanceRendererTimers(450);
  await view.mounted.flush();
  expect(view.state.error).toBe("PROJECT_SAVE_FAILED");

  let recovered: ProjectCanvasView | null = null;
  await act(async () => {
    recovered = await view.state.recover(active, true);
  });
  expect(recovered).toEqual(canvas("服务端版本"));
  expect(view.state.error).toBeNull();
  expect(view.state.canvasRevision).toBe(4);
  expect(view.updateRevision).toHaveBeenCalledWith("project-a", 3);
  view.rerender(active, canvas("服务端版本"));
  expect(view.state.dirty).toBe(false);

  await advanceRendererTimers(10000);
  expect(apply).toHaveBeenCalledTimes(1);
});

it("失败后已排的 retry timer 在项目切换后失效", async () => {
  vi.useFakeTimers();
  const apply = vi
    .fn<typeof window.desktop.projects.applyCanvasOperations>()
    .mockResolvedValueOnce(failed());
  installDesktop(apply);

  const a = session("project-a", 1);
  const b = session("project-b", 10);
  const view = harness(a, canvas("A0"));
  act(() => view.state.load("project-a", persisted("A0", 1, 1), canvas("A0")));
  view.rerender(a, canvas("A1"));
  await advanceRendererTimers(450);
  await view.mounted.flush();
  expect(apply).toHaveBeenCalledTimes(1);

  act(() => view.state.load("project-b", persisted("B0", 10, 7), canvas("B0")));
  view.rerender(b, canvas("B0"));
  await advanceRendererTimers(10000);

  expect(apply).toHaveBeenCalledTimes(1);
  expect(view.state.error).toBeNull();
  expect(view.state.canvasRevision).toBe(7);
});

it("卸载会取消失败后已排的 retry timer", async () => {
  vi.useFakeTimers();
  const apply = vi
    .fn<typeof window.desktop.projects.applyCanvasOperations>()
    .mockResolvedValueOnce(failed());
  installDesktop(apply);

  const active = session("project-a", 1);
  const view = harness(active, canvas("初稿"));
  act(() => view.state.load("project-a", persisted("初稿", 1, 1), canvas("初稿")));
  view.rerender(active, canvas("改稿"));
  await advanceRendererTimers(450);
  await view.mounted.flush();
  expect(apply).toHaveBeenCalledTimes(1);

  view.mounted.unmount();
  await advanceRendererTimers(10000);
  expect(apply).toHaveBeenCalledTimes(1);
});

it("A 的迟到成功不会污染已切换到 B 的 revision/base/pristine", async () => {
  vi.useFakeTimers();
  const lateA = deferred<ApplyResult>();
  const apply = vi
    .fn<typeof window.desktop.projects.applyCanvasOperations>()
    .mockImplementationOnce(() => lateA.promise)
    .mockResolvedValueOnce(saved(12, 8));
  installDesktop(apply);

  const a = session("project-a", 1);
  const b = session("project-b", 10);
  const view = harness(a, canvas("A0"));
  act(() => view.state.load("project-a", persisted("A0", 1, 1), canvas("A0")));
  view.rerender(a, canvas("A1"));
  await advanceRendererTimers(450);
  expect(apply).toHaveBeenCalledTimes(1);

  act(() => view.state.load("project-b", persisted("B0", 10, 7), canvas("B0")));
  view.rerender(b, canvas("B0"));
  lateA.resolve(saved(2, 2));
  await view.mounted.flush();

  expect(view.state.canvasRevision).toBe(7);
  expect(view.state.dirty).toBe(false);
  expect(view.state.error).toBeNull();
  expect(view.updateRevision).not.toHaveBeenCalledWith("project-a", expect.any(Number));

  view.rerender(b, canvas("B1"));
  await act(async () => {
    const result = await view.state.save(b);
    expect(result?.revision).toBe(12);
  });
  expect(apply).toHaveBeenLastCalledWith(
    expect.objectContaining({ projectHandle: "project-b", expectedCanvasRevision: 7 }),
  );
  expect(view.state.canvasRevision).toBe(8);
  expect(view.state.dirty).toBe(false);
});

it("A→B→A 时旧 A 的迟到失败不会覆盖新 A 的状态", async () => {
  vi.useFakeTimers();
  const oldA = deferred<ApplyResult>();
  const apply = vi
    .fn<typeof window.desktop.projects.applyCanvasOperations>()
    .mockImplementationOnce(() => oldA.promise)
    .mockResolvedValueOnce(saved(21, 5));
  installDesktop(apply);

  const a1 = session("project-a", 1);
  const b = session("project-b", 10);
  const a2 = session("project-a", 20);
  const view = harness(a1, canvas("A0"));
  act(() => view.state.load("project-a", persisted("A0", 1, 1), canvas("A0")));
  view.rerender(a1, canvas("A-old-edit"));
  await advanceRendererTimers(450);
  expect(apply).toHaveBeenCalledTimes(1);

  act(() => view.state.load("project-b", persisted("B0", 10, 3), canvas("B0")));
  view.rerender(b, canvas("B0"));
  act(() => view.state.load("project-a", persisted("A-new", 20, 4), canvas("A-new")));
  view.rerender(a2, canvas("A-new"));

  oldA.resolve(failed());
  await view.mounted.flush();
  expect(view.state.error).toBeNull();
  expect(view.state.canvasRevision).toBe(4);
  expect(view.state.dirty).toBe(false);

  view.rerender(a2, canvas("A-new-edit"));
  await act(async () => {
    await view.state.save(a2);
  });
  expect(apply).toHaveBeenLastCalledWith(
    expect.objectContaining({ projectHandle: "project-a", expectedCanvasRevision: 4 }),
  );
  expect(view.state.error).toBeNull();
  expect(view.state.canvasRevision).toBe(5);
});

it("旧项目 recover 的迟到结果不会覆盖新项目", async () => {
  const getA = deferred<GetCanvasResult>();
  const getCanvas = vi.fn<typeof window.desktop.projects.getCanvas>(() => getA.promise);
  installDesktop(vi.fn(), getCanvas);

  const a = session("project-a", 1);
  const b = session("project-b", 10);
  const view = harness(a, canvas("A0"));
  act(() => view.state.load("project-a", persisted("A0", 1, 1), canvas("A0")));

  const recovering = view.state.recover(a, true);
  act(() => view.state.load("project-b", persisted("B0", 10, 7), canvas("B0")));
  view.rerender(b, canvas("B0"));
  getA.resolve({ ok: true, requestId: "get-a", value: persisted("A-server", 2, 2) });

  expect(await recovering).toBeNull();
  await view.mounted.flush();
  expect(view.state.canvasRevision).toBe(7);
  expect(view.state.dirty).toBe(false);
  expect(view.updateRevision).not.toHaveBeenCalledWith("project-a", 2);
});

it("项目切换加载期间旧 session 的 save 被拒绝，也不会用新项目基线写入", async () => {
  vi.useFakeTimers();
  const apply = vi
    .fn<typeof window.desktop.projects.applyCanvasOperations>()
    .mockResolvedValue(saved(12, 8));
  installDesktop(apply);

  const a = session("project-a", 1);
  const b = session("project-b", 10);
  const view = harness(a, canvas("A0"));
  act(() => view.state.load("project-a", persisted("A0", 1, 1), canvas("A0")));
  view.rerender(a, canvas("A1"));

  act(() => view.state.beginLoad("project-b"));
  await act(async () => {
    expect(await view.state.save(a)).toBeNull();
  });
  expect(apply).not.toHaveBeenCalled();

  act(() => view.state.load("project-b", persisted("B0", 10, 7), canvas("B0")));
  view.rerender(b, canvas("B0"));
  await act(async () => {
    expect(await view.state.save(a)).toBeNull();
  });
  expect(apply).not.toHaveBeenCalled();

  view.rerender(b, canvas("B1"));
  await act(async () => {
    expect(await view.state.save(b)).toEqual({ ...b, revision: 12 });
  });
  expect(apply).toHaveBeenCalledWith(
    expect.objectContaining({ projectHandle: "project-b", expectedCanvasRevision: 7 }),
  );
});

it("卸载项目后旧 session 的 save 不会误报成功", async () => {
  const apply = vi.fn<typeof window.desktop.projects.applyCanvasOperations>();
  installDesktop(apply);

  const a = session("project-a", 1);
  const view = harness(a, canvas("A0"));
  act(() => view.state.load("project-a", persisted("A0", 1, 1), canvas("A0")));
  act(() => view.state.load(null, null));

  await act(async () => {
    expect(await view.state.save(a)).toBeNull();
  });
  expect(apply).not.toHaveBeenCalled();
});

it("同项目重新加载期间旧 session 的 save 不会写入新 load epoch", async () => {
  vi.useFakeTimers();
  const apply = vi.fn<typeof window.desktop.projects.applyCanvasOperations>();
  installDesktop(apply);

  const a = session("project-a", 1);
  const view = harness(a, canvas("A0"));
  act(() => view.state.load("project-a", persisted("A0", 1, 1), canvas("A0")));

  act(() => view.state.beginLoad("project-a"));
  await act(async () => {
    expect(await view.state.save(a)).toBeNull();
  });
  expect(apply).not.toHaveBeenCalled();
});

it("加载失败后项目仍可关闭，不会因为 save 返回 null 卡住关闭", async () => {
  const apply = vi.fn<typeof window.desktop.projects.applyCanvasOperations>();
  installDesktop(apply);

  const b = session("project-b", 10);
  const view = harness(b, canvas("B0"));
  act(() => view.state.beginLoad("project-b"));
  act(() => view.state.load("project-b", null));

  await act(async () => {
    expect(await view.state.save(b)).toEqual(b);
  });
  expect(apply).not.toHaveBeenCalled();
});
