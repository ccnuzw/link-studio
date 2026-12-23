import { defaultDirectorScene, modelGenerationOptions } from "@link-studio/core";
import { describe, expect, it } from "vitest";
import {
  cameraMoveDuration,
  cameraMoveScene,
  frameCount,
  frameTime,
} from "../../src/renderer/workspace/director-camera-move";
import { requireTestValue } from "../require-test-value";

function pair() {
  const scene = defaultDirectorScene();
  const first = requireTestValue(scene.cameras[0]);
  scene.cameras.push({ ...first, id: "camera-b", name: "机位2", x: 8, yaw: 170, keys: [] });
  first.yaw = -170;
  return scene;
}

describe("Seedance 2.6 模型能力", () => {
  it("列出正式型号的图片/视频/音频上限、分辨率与整数秒时长", () => {
    const options = modelGenerationOptions("video", "doubao-video", "doubao-seedance-2-6-261215");
    expect(options.references).toEqual({ image: 30, video: 10, audio: 10 });
    expect(options.resolutions).toEqual(["720p", "1080p", "4k"]);
    expect(options.durationRange).toEqual({ min: 4, max: 30 });
    expect(options.audio).toBe(true);
  });
});

describe("导演台 A→B 临时运镜", () => {
  it("以 24fps 把两机位构图映射到端点，角度沿最短路径，且不改原场景", () => {
    const scene = pair();
    const before = structuredClone(scene);
    const shot = cameraMoveScene(scene, {
      from: requireTestValue(scene.cameras[0]).id,
      to: "camera-b",
      duration: 2.5,
    });
    expect(shot).not.toBeNull();
    expect(shot?.cameras).toHaveLength(1);
    expect(shot?.cameras[0]?.keys).toHaveLength(2);
    expect(shot?.cameras[0]?.keys[1]?.t).toBe(frameTime(frameCount(2.5) - 1));
    expect(shot?.cameras[0]?.keys[0]?.yaw).toBe(-170);
    expect(shot?.cameras[0]?.keys[1]?.yaw).toBe(170);
    expect(scene).toEqual(before);
  });

  it("进入运镜时把场景时长规范到合法的半秒步进", () => {
    expect(cameraMoveDuration(0.2)).toBe(1);
    expect(cameraMoveDuration(5.2)).toBe(5);
    expect(cameraMoveDuration(5.3)).toBe(5.5);
    expect(cameraMoveDuration(16)).toBe(15);
  });

  it("拒绝缺失/相同机位和超范围时长，原始人物轨道不变", () => {
    const scene = pair();
    const valid = { from: requireTestValue(scene.cameras[0]).id, to: "camera-b", duration: 5 };
    expect(cameraMoveScene(scene, { ...valid, to: valid.from })).toBeNull();
    expect(cameraMoveScene(scene, { ...valid, from: "missing" })).toBeNull();
    expect(cameraMoveScene(scene, { ...valid, duration: 5.2 })).toBeNull();
    expect(cameraMoveScene(scene, { ...valid, duration: 16 })).toBeNull();
    expect(cameraMoveScene(scene, valid)?.characters).toEqual(scene.characters);
  });
});
