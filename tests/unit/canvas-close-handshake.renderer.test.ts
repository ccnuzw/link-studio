// @vitest-environment jsdom
import type { ProjectSession } from "@link-studio/core";
import { act, createElement, useRef } from "react";
import { expect, it, vi } from "vitest";
import {
  closeCanvasBeforeWindowClose,
  useCanvasCloseHandshake,
} from "../../src/renderer/workspace/canvas-close-handshake";
import { createProjectCanvasLoadEpoch } from "../../src/renderer/workspace/project-canvas-load";
import { mountRenderer, stubProperty } from "./renderer-test";

type HandshakeHarnessProps = {
  close: () => Promise<boolean>;
};

function HandshakeHarness({ close }: HandshakeHarnessProps) {
  const ref = useRef(close);
  ref.current = close;
  useCanvasCloseHandshake(ref);
  return null;
}

const active: ProjectSession = {
  projectHandle: "project-a",
  projectId: "project-a-id",
  name: "project-a",
  schemaVersion: 1,
  revision: 1,
  recoveredFromPrevious: false,
};

it("关闭握手保存成功时允许关闭，并保持 writing 交给后续关闭流程", async () => {
  const loads = createProjectCanvasLoadEpoch();
  const loadToken = loads.begin(active.projectHandle);
  const setWriting = vi.fn();
  const saveCanvas = vi.fn().mockResolvedValue({ ...active, revision: 2 });
  const result = await closeCanvasBeforeWindowClose({
    session: active,
    loadToken,
    loads,
    busy: false,
    flushDrama: null,
    saveCanvas,
    setWriting,
    setProjectError: vi.fn(),
  });

  expect(result).toBe(true);
  expect(setWriting).toHaveBeenCalledWith(true);
  expect(setWriting).not.toHaveBeenCalledWith(false);
  expect(saveCanvas).toHaveBeenCalledWith(active);
});

it("关闭握手保存失败时拒绝关闭并恢复 writing", async () => {
  const loads = createProjectCanvasLoadEpoch();
  const loadToken = loads.begin(active.projectHandle);
  const setWriting = vi.fn();
  const saveCanvas = vi.fn().mockResolvedValue(null);
  const result = await closeCanvasBeforeWindowClose({
    session: active,
    loadToken,
    loads,
    busy: false,
    flushDrama: null,
    saveCanvas,
    setWriting,
    setProjectError: vi.fn(),
  });

  expect(result).toBe(false);
  expect(setWriting.mock.calls).toEqual([[true], [false]]);
});

it("drama flush 期间同项目开始新的 load 时关闭握手不保存旧项目", async () => {
  let resolveFlush!: (result: boolean) => void;
  const flush = new Promise<boolean>((resolve) => {
    resolveFlush = resolve;
  });
  const loads = createProjectCanvasLoadEpoch();
  const loadToken = loads.begin(active.projectHandle);
  const saveCanvas = vi.fn().mockResolvedValue({ ...active, revision: 2 });
  const setWriting = vi.fn();
  const closing = closeCanvasBeforeWindowClose({
    session: active,
    loadToken,
    loads,
    busy: false,
    flushDrama: () => flush,
    saveCanvas,
    setWriting,
    setProjectError: vi.fn(),
  });

  loads.begin(active.projectHandle);
  resolveFlush(true);
  expect(await closing).toBe(false);
  expect(saveCanvas).not.toHaveBeenCalled();
  expect(setWriting).not.toHaveBeenCalled();
});

it("关闭握手在 busy 或 drama flush 拒绝时不会保存", async () => {
  const loads = createProjectCanvasLoadEpoch();
  const loadToken = loads.begin(active.projectHandle);
  const saveCanvas = vi.fn();
  const setProjectError = vi.fn();
  expect(
    await closeCanvasBeforeWindowClose({
      session: active,
      loadToken,
      loads,
      busy: true,
      flushDrama: null,
      saveCanvas,
      setWriting: vi.fn(),
      setProjectError,
    }),
  ).toBe(false);
  expect(setProjectError).toHaveBeenCalledWith("请完成当前操作后关闭窗口");

  expect(
    await closeCanvasBeforeWindowClose({
      session: active,
      loadToken,
      loads,
      busy: false,
      flushDrama: vi.fn().mockResolvedValue(false),
      saveCanvas,
      setWriting: vi.fn(),
      setProjectError,
    }),
  ).toBe(false);
  expect(saveCanvas).not.toHaveBeenCalled();
});

it("项目 B 正在加载时发起 close，不会用旧的 A session 误报允许关闭", async () => {
  const loads = createProjectCanvasLoadEpoch();
  const loadToken = loads.begin(active.projectHandle);
  loads.begin("project-b");
  const saveCanvas = vi.fn().mockResolvedValue(active);
  const setWriting = vi.fn();

  const result = await closeCanvasBeforeWindowClose({
    session: active,
    loadToken,
    loads,
    busy: false,
    flushDrama: null,
    saveCanvas,
    setWriting,
    setProjectError: vi.fn(),
  });

  expect(result).toBe(false);
  expect(saveCanvas).not.toHaveBeenCalled();
  expect(setWriting).not.toHaveBeenCalled();
});

it("同一项目重新加载时旧 session 的 token 已失效，关闭握手拒绝保存", async () => {
  const loads = createProjectCanvasLoadEpoch();
  const staleToken = loads.begin(active.projectHandle);
  const currentToken = loads.begin(active.projectHandle);
  const saveCanvas = vi.fn().mockResolvedValue({ ...active, revision: 2 });
  const setWriting = vi.fn();

  const result = await closeCanvasBeforeWindowClose({
    session: active,
    loadToken: staleToken,
    loads,
    busy: false,
    flushDrama: null,
    saveCanvas,
    setWriting,
    setProjectError: vi.fn(),
  });

  expect(currentToken).not.toBe(staleToken);
  expect(result).toBe(false);
  expect(saveCanvas).not.toHaveBeenCalled();
  expect(setWriting).not.toHaveBeenCalled();
});

it("只凭当前 projectHandle 构造的 token 不能冒充旧 session 的 load token", async () => {
  const loads = createProjectCanvasLoadEpoch();
  const currentToken = loads.begin(active.projectHandle);
  const forgedToken = { ...currentToken };
  const saveCanvas = vi.fn().mockResolvedValue({ ...active, revision: 2 });

  const result = await closeCanvasBeforeWindowClose({
    session: active,
    loadToken: forgedToken,
    loads,
    busy: false,
    flushDrama: null,
    saveCanvas,
    setWriting: vi.fn(),
    setProjectError: vi.fn(),
  });

  expect(result).toBe(false);
  expect(saveCanvas).not.toHaveBeenCalled();
});

it("保存期间同项目开始新的 load 时关闭握手仍拒绝关闭", async () => {
  const loads = createProjectCanvasLoadEpoch();
  const loadToken = loads.begin(active.projectHandle);
  const saveCanvas = vi.fn().mockImplementation(async () => {
    loads.begin(active.projectHandle);
    return { ...active, revision: 2 };
  });
  const setWriting = vi.fn();

  const result = await closeCanvasBeforeWindowClose({
    session: active,
    loadToken,
    loads,
    busy: false,
    flushDrama: null,
    saveCanvas,
    setWriting,
    setProjectError: vi.fn(),
  });

  expect(result).toBe(false);
  expect(setWriting.mock.calls).toEqual([[true], [false]]);
});

it("onSaveBeforeClose 始终调用 closeCanvas ref 的最新实现", async () => {
  let registered!: () => Promise<boolean>;
  const unsubscribe = vi.fn();
  const onSaveBeforeClose = vi.fn((handler: () => Promise<boolean>) => {
    registered = handler;
    return unsubscribe;
  });
  stubProperty(window, "desktop", {
    canvasWindow: { onSaveBeforeClose },
  });

  const first = vi.fn().mockResolvedValue(false);
  const second = vi.fn().mockResolvedValue(true);

  const mounted = mountRenderer(createElement(HandshakeHarness, { close: first }));
  expect(onSaveBeforeClose).toHaveBeenCalledTimes(1);
  expect(await registered()).toBe(false);
  expect(first).toHaveBeenCalledOnce();

  mounted.rerender(createElement(HandshakeHarness, { close: second }));
  await act(async () => undefined);
  expect(onSaveBeforeClose).toHaveBeenCalledTimes(1);
  expect(await registered()).toBe(true);
  expect(second).toHaveBeenCalledOnce();

  mounted.unmount();
  expect(unsubscribe).toHaveBeenCalledOnce();
});
