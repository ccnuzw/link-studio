import { describe, expect, it } from "vitest";
import { timelineComposeDimensions } from "../../src/main/project/canvas-media";

describe("时间线合成输出尺寸", () => {
  it.each([
    [360, { width: 640, height: 360 }],
    [720, { width: 1280, height: 720 }],
    [1080, { width: 1920, height: 1080 }],
  ] as const)("16:9 的 %ip 输出对应横版尺寸", (resolution, expected) => {
    expect(timelineComposeDimensions("16:9", resolution)).toEqual(expected);
  });

  it.each([
    [360, { width: 360, height: 640 }],
    [720, { width: 720, height: 1280 }],
    [1080, { width: 1080, height: 1920 }],
  ] as const)("9:16 的 %ip 输出对应竖版尺寸", (resolution, expected) => {
    expect(timelineComposeDimensions("9:16", resolution)).toEqual(expected);
  });

  it.each([
    [360, { width: 480, height: 360 }],
    [720, { width: 960, height: 720 }],
    [1080, { width: 1440, height: 1080 }],
  ] as const)("4:3 的 %ip 输出对应横版尺寸", (resolution, expected) => {
    expect(timelineComposeDimensions("4:3", resolution)).toEqual(expected);
  });

  it("其他比例沿用时间线现有的方形回退约定", () => {
    expect(timelineComposeDimensions("1:1", 720)).toEqual({ width: 720, height: 720 });
    expect(timelineComposeDimensions("21:9", 720)).toEqual({ width: 720, height: 720 });
  });
});
