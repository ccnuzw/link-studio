// @vitest-environment jsdom
import { expect, it } from "vitest";
import { localizedPlanningPauseReason } from "../../src/renderer/workspace/drama-studio-status";

it("localizes known context errors and hides unknown protocol text behind a translated fallback", () => {
  expect(
    localizedPlanningPauseReason(
      "「开场」的完整内容超过输入预算，请在项目设置中选择上下文更大的模型",
      "en-US",
    ),
  ).toContain("The full content of “开场” exceeds the input budget.");
  expect(
    localizedPlanningPauseReason(
      "「开场」约 42000 字，超过这个模型一次能读的 30000 字，请换上下文更大的模型",
      "en-US",
    ),
  ).toBe(
    "“开场” is about 42000 characters, above this model’s per-request limit of 30000. Choose a model with a larger context window.",
  );
  expect(localizedPlanningPauseReason("unknown", "en-US")).toBe(
    "Reading paused. Check the model or Project Settings.",
  );
  expect(
    localizedPlanningPauseReason(
      "「开场」的完整内容超过输入预算，请在项目设置中选择上下文更大的模型",
      "zh-CN",
    ),
  ).toBe("「开场」的完整内容超过输入预算，请在项目设置中选择上下文更大的模型");
});
