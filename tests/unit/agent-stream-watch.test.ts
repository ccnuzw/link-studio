import { expect, it } from "vitest";
import { estimatePromptTokens, stallBudget } from "../../src/main/settings/agent-model";

it("按请求正文估算输入 token，并只为长上下文增加正文停滞预算", () => {
  expect(estimatePromptTokens("abcd 中文🌷")).toBe(5);
  expect(stallBudget(180_000, 49_999)).toBe(180_000);
  expect(stallBudget(180_000, 50_000)).toBe(240_000);
  expect(stallBudget(180_000, 100_000)).toBe(300_000);
  expect(stallBudget(600_000, 100_000)).toBe(600_000);
  expect(stallBudget(1_000_000, 10)).toBe(900_000);
});
