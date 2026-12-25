// @vitest-environment jsdom
import type { DesktopAPI, ProjectResult, ProjectValues } from "@link-studio/core";
import { createElement } from "react";
import { expect, it, type Mock, vi } from "vitest";
import { LocalVideoPoster } from "../../src/renderer/workspace/local-video-poster";
import { advanceRendererTimers, mountRenderer, stubProperty } from "./renderer-test";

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

function installPreviewMock(getAssetPreview: Mock) {
  stubProperty(window, "desktop", { projects: { getAssetPreview } } as unknown as DesktopAPI);
}

it("本地视频封面暂时不可用时按 2/4/8/16/25 秒有界退避重试", async () => {
  vi.useFakeTimers();
  const getAssetPreview = vi
    .fn()
    .mockResolvedValueOnce(failure())
    .mockResolvedValueOnce(failure())
    .mockResolvedValueOnce(failure())
    .mockResolvedValueOnce(failure())
    .mockResolvedValueOnce(failure())
    .mockResolvedValueOnce(success());
  installPreviewMock(getAssetPreview);
  const settled = vi.fn();
  const view = mountRenderer(
    createElement(LocalVideoPoster, {
      assetId: "video-a",
      projectHandle: "project",
      onSettledChange: settled,
    }),
  );

  await view.flush();
  expect(getAssetPreview).toHaveBeenCalledTimes(1);
  expect(settled).toHaveBeenLastCalledWith(false);

  await advanceRendererTimers(2000);
  await view.flush();
  expect(getAssetPreview).toHaveBeenCalledTimes(2);
  await advanceRendererTimers(4000);
  await view.flush();
  expect(getAssetPreview).toHaveBeenCalledTimes(3);
  await advanceRendererTimers(8000);
  await view.flush();
  expect(getAssetPreview).toHaveBeenCalledTimes(4);
  await advanceRendererTimers(16000);
  await view.flush();
  expect(getAssetPreview).toHaveBeenCalledTimes(5);
  await advanceRendererTimers(25000);
  await view.flush();
  expect(getAssetPreview).toHaveBeenCalledTimes(6);
  expect(view.container.querySelector("img")?.getAttribute("src")).toBe(
    "data:image/png;base64,poster",
  );
});

it("封面重试耗尽后停止，永久错误立即停止", async () => {
  vi.useFakeTimers();
  const getAssetPreview = vi.fn().mockResolvedValue(failure());
  installPreviewMock(getAssetPreview);
  const settled = vi.fn();
  const view = mountRenderer(
    createElement(LocalVideoPoster, {
      assetId: "video-a",
      projectHandle: "project",
      onSettledChange: settled,
    }),
  );

  await view.flush();
  await advanceRendererTimers(2000);
  await view.flush();
  await advanceRendererTimers(4000);
  await view.flush();
  await advanceRendererTimers(8000);
  await view.flush();
  await advanceRendererTimers(16000);
  await view.flush();
  await advanceRendererTimers(25000);
  await view.flush();
  expect(getAssetPreview).toHaveBeenCalledTimes(6);
  expect(settled).toHaveBeenLastCalledWith(true);
  await advanceRendererTimers(30_000);
  expect(getAssetPreview).toHaveBeenCalledTimes(6);

  getAssetPreview.mockClear();
  getAssetPreview.mockResolvedValue(failure("ASSET_NOT_FOUND"));
  view.rerender(
    createElement(LocalVideoPoster, {
      assetId: "video-b",
      projectHandle: "project",
      onSettledChange: settled,
    }),
  );
  await view.flush();
  await advanceRendererTimers(10_000);
  expect(getAssetPreview).toHaveBeenCalledTimes(1);
});

it("素材切换和卸载都会取消旧封面的待重试计时器", async () => {
  vi.useFakeTimers();
  const getAssetPreview = vi
    .fn()
    .mockResolvedValueOnce(failure())
    .mockResolvedValueOnce(success("data:image/png;base64,new"));
  installPreviewMock(getAssetPreview);
  const render = (assetId: string) =>
    createElement(LocalVideoPoster, { assetId, projectHandle: "project" });
  const view = mountRenderer(render("video-a"));

  await view.flush();
  view.rerender(render("video-b"));
  await view.flush();
  await advanceRendererTimers(10_000);
  expect(getAssetPreview).toHaveBeenCalledTimes(2);
  expect(getAssetPreview.mock.calls.map(([request]) => request.assetId)).toEqual([
    "video-a",
    "video-b",
  ]);

  view.unmount();
  await advanceRendererTimers(10_000);
  expect(getAssetPreview).toHaveBeenCalledTimes(2);
});
