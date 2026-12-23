// @vitest-environment jsdom
import type { DesktopAPI, ProjectResult, ProjectValues } from "@link-studio/core";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { LocalVideoPoster } from "../../src/renderer/workspace/local-video-poster";

const roots: Root[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, "desktop");
});

function failure(
  code: "ASSET_READ_FAILED" | "ASSET_NOT_FOUND" = "ASSET_READ_FAILED",
  retryable = false,
): ProjectResult<ProjectValues["getAssetPreview"]> {
  return {
    ok: false,
    requestId: "request",
    error: { code, retryable, messageKey: `project.${code}` },
  };
}

function success(
  url = "data:image/png;base64,poster",
): ProjectResult<ProjectValues["getAssetPreview"]> {
  return { ok: true, requestId: "request", value: { url, mimeType: "image/png" } };
}

function installPreviewMock(getAssetPreview: ReturnType<typeof vi.fn>) {
  Object.defineProperty(window, "desktop", {
    configurable: true,
    value: { projects: { getAssetPreview } } as unknown as DesktopAPI,
  });
}

async function flush() {
  await act(async () => undefined);
}

it("本地视频封面暂时不可用时按 100/250/500ms 有界退避重试", async () => {
  vi.useFakeTimers();
  const getAssetPreview = vi
    .fn()
    .mockResolvedValueOnce(failure())
    .mockResolvedValueOnce(failure())
    .mockResolvedValueOnce(failure())
    .mockResolvedValueOnce(success());
  installPreviewMock(getAssetPreview);
  const settled = vi.fn();
  const container = document.createElement("div");
  const root = createRoot(container);
  roots.push(root);

  act(() =>
    root.render(
      createElement(LocalVideoPoster, {
        assetId: "video-a",
        projectHandle: "project",
        onSettledChange: settled,
      }),
    ),
  );
  await flush();
  expect(getAssetPreview).toHaveBeenCalledTimes(1);
  expect(settled).toHaveBeenLastCalledWith(false);

  await act(async () => vi.advanceTimersByTime(100));
  await flush();
  expect(getAssetPreview).toHaveBeenCalledTimes(2);
  await act(async () => vi.advanceTimersByTime(250));
  await flush();
  expect(getAssetPreview).toHaveBeenCalledTimes(3);
  await act(async () => vi.advanceTimersByTime(500));
  await flush();
  expect(getAssetPreview).toHaveBeenCalledTimes(4);
  expect(container.querySelector("img")?.getAttribute("src")).toBe("data:image/png;base64,poster");
});

it("封面重试耗尽后停止，永久错误立即停止", async () => {
  vi.useFakeTimers();
  const getAssetPreview = vi.fn().mockResolvedValue(failure());
  installPreviewMock(getAssetPreview);
  const settled = vi.fn();
  const container = document.createElement("div");
  const root = createRoot(container);
  roots.push(root);

  act(() =>
    root.render(
      createElement(LocalVideoPoster, {
        assetId: "video-a",
        projectHandle: "project",
        onSettledChange: settled,
      }),
    ),
  );
  await flush();
  await act(async () => vi.advanceTimersByTime(100));
  await flush();
  await act(async () => vi.advanceTimersByTime(250));
  await flush();
  await act(async () => vi.advanceTimersByTime(500));
  await flush();
  expect(getAssetPreview).toHaveBeenCalledTimes(4);
  expect(settled).toHaveBeenLastCalledWith(true);
  await act(async () => vi.advanceTimersByTime(10_000));
  expect(getAssetPreview).toHaveBeenCalledTimes(4);

  getAssetPreview.mockClear();
  getAssetPreview.mockResolvedValue(failure("ASSET_NOT_FOUND"));
  act(() =>
    root.render(
      createElement(LocalVideoPoster, {
        assetId: "video-b",
        projectHandle: "project",
        onSettledChange: settled,
      }),
    ),
  );
  await flush();
  await act(async () => vi.advanceTimersByTime(10_000));
  expect(getAssetPreview).toHaveBeenCalledTimes(1);
});

it("素材切换和卸载都会取消旧封面的待重试计时器", async () => {
  vi.useFakeTimers();
  const getAssetPreview = vi
    .fn()
    .mockResolvedValueOnce(failure())
    .mockResolvedValueOnce(success("data:image/png;base64,new"));
  installPreviewMock(getAssetPreview);
  const container = document.createElement("div");
  const root = createRoot(container);
  roots.push(root);

  const render = (assetId: string) =>
    createElement(LocalVideoPoster, { assetId, projectHandle: "project" });
  act(() => root.render(render("video-a")));
  await flush();
  act(() => root.render(render("video-b")));
  await flush();
  await act(async () => vi.advanceTimersByTime(10_000));
  expect(getAssetPreview).toHaveBeenCalledTimes(2);
  expect(getAssetPreview.mock.calls.map(([request]) => request.assetId)).toEqual([
    "video-a",
    "video-b",
  ]);

  act(() => root.unmount());
  roots.pop();
  await act(async () => vi.advanceTimersByTime(10_000));
  expect(getAssetPreview).toHaveBeenCalledTimes(2);
});
