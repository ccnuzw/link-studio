// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, expect, it } from "vitest";
import {
  errorMessage,
  formatDate,
  formatNumber,
  setLocale,
  t,
  useLocale,
} from "../../src/renderer/i18n";
import { episodeLabel } from "../../src/renderer/workspace/episode-label";
import { mountRenderer } from "./renderer-test";

function LocaleProbe() {
  return createElement("output", null, useLocale());
}

afterEach(() => act(() => setLocale("zh-CN")));
it("locale store 通知订阅者并解析对应文案和 Intl 格式", () => {
  const view = mountRenderer(createElement(LocaleProbe));
  expect(view.container.textContent).toBe("zh-CN");
  expect(t("settings.language")).toBe("应用语言");

  act(() => setLocale("en-US"));
  expect(view.container.textContent).toBe("en-US");
  expect(t("settings.language")).toBe("Language");
  expect(t("home.workspace")).toBe("Creation workspace");
  expect(t("toolbar.undo")).toBe("Undo");
  expect(t("drama.commandPalette")).toBe("Command palette");
  expect(t("drama.next")).toBe("Next steps");
  expect(t("drama.charactersTitle")).toBe("Character biographies");
  expect(t("dramaInternal.episodePaper.saved")).toBe("Saved");
  expect(t("dramaInternal.boardStage.generate")).toBe("Generate storyboard");
  expect(
    t("dramaInternal.scriptLayout.episodeTitle").replace("{no}", "2").replace("{title}", "Return"),
  ).toBe("Episode 2 · Return");
  expect(t("dramaInternal.segmentVideo.stale")).toBe("Stale");
  expect(t("dramaInternal.assetGeneration.voiceNeedsSound")).toBe(
    "Enable audio generation to use character voices",
  );
  expect(t("dramaInternal.reading.unknownPauseReason")).toBe(
    "Reading paused. Check the model or Project Settings.",
  );
  expect(t("directorAssets.export.firstFrameSuffix")).toBe("first-frame");
  expect(t("directorAssets.assets.newCamera")).toBe("New Camera");
  expect(t("directorTimeline.presetDollyInLabel")).toBe("Dolly in");
  expect(episodeLabel([1, 2, 4], "en-US")).toBe("Episodes 1–2, 4");
  expect(errorMessage("PROJECT_CONFLICT")).toBe("The project changed. Try again.");
  expect(formatNumber(12345.6)).toBe("12,345.6");
  expect(formatDate(0)).toContain("Jan");
  act(() => setLocale("zh-CN"));
  expect(t("settings.language")).toBe("应用语言");
  expect(t("drama.commandPalette")).toBe("命令面板");
  expect(t("drama.next")).toBe("下一步");
  expect(t("dramaInternal.episodePaper.saved")).toBe("已保存");
  expect(t("dramaInternal.boardStage.generate")).toBe("生成故事板");
  expect(
    t("dramaInternal.scriptLayout.episodeTitle").replace("{no}", "2").replace("{title}", "回信"),
  ).toBe("第 2 集 · 回信");
  expect(t("dramaInternal.segmentVideo.stale")).toBe("已过期");
  expect(t("dramaInternal.assetGeneration.voiceNeedsSound")).toBe("使用角色音色时请开启声音生成");
  expect(t("dramaInternal.reading.unknownPauseReason")).toBe("研读已暂停，请检查模型或项目设置");
  expect(t("directorAssets.export.firstFrameSuffix")).toBe("首帧");
  expect(t("directorAssets.assets.newCamera")).toBe("新建机位");
  expect(t("directorTimeline.presetDollyInLabel")).toBe("推近");
  expect(episodeLabel([1, 2, 4], "zh-CN")).toBe("第 1–2、4 集");
  expect(errorMessage("PROJECT_CONFLICT")).toBe("项目已更新，请重试。");
});
