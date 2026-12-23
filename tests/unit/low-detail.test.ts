import { describe, expect, it } from "vitest";
import { nextLowDetail } from "../../src/renderer/workspace/use-low-detail";

describe("canvas media detail band", () => {
  it("enters low detail below 55% zoom and exits only at 65%", () => {
    expect(nextLowDetail(false, 0.55)).toBe(false);
    expect(nextLowDetail(false, 0.54)).toBe(true);
    expect(nextLowDetail(true, 0.6)).toBe(true);
    expect(nextLowDetail(true, 0.65)).toBe(false);
  });
});
