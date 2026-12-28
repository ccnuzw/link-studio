import { expect, test } from "vitest";
import {
  dramaStoryboardProblem,
  sanitizeDramaStoryboardReferences,
} from "../../src/main/project/drama-storyboard";

const assets = [
  { node_id: "n_a", has_voice: true },
  { node_id: "n_b", has_voice: true },
  { node_id: "n_scene", has_voice: false },
];

test("台词中的资产引用还原为名字，台词外保留合法引用并清理虚构节点", () => {
  const [segment] = sanitizeDramaStoryboardReferences(
    [
      {
        seconds: 5,
        prompt: "@[阿禾](n_a)推门，看向@[陈主簿](fake)。『@[陈主簿](n_b)来了！』",
      },
    ],
    assets,
  );
  expect(segment?.prompt).toBe("@[阿禾](n_a)推门，看向陈主簿。『陈主簿来了！』");
});

test("说话人（语气）：『台词』整句保留，只清理台词里的引用", () => {
  const [segment] = sanitizeDramaStoryboardReferences(
    [
      {
        seconds: 5,
        prompt: "@[阿禾](n_a)（压低声）：『@[陈主簿](n_b)来了！』她转身看向@[陈主簿](fake)。",
      },
    ],
    assets,
  );
  expect(segment?.prompt).toBe("@[阿禾](n_a)（压低声）：『陈主簿来了！』她转身看向陈主簿。");
});

test("分镜格式校验时按时长和去重后的有声角色引用数检查", () => {
  expect(dramaStoryboardProblem([{ seconds: 16, prompt: "动作" }], assets, 15, 1)).toContain(
    "时长",
  );
  expect(
    dramaStoryboardProblem(
      [{ seconds: 5, prompt: "@[阿禾](n_a)再看向@[阿禾](n_a)和@[陈主簿](n_b)" }],
      assets,
      15,
      1,
    ),
  ).toContain("超过 1 个上限");
  expect(
    dramaStoryboardProblem([{ seconds: 5, prompt: "@[阿禾](n_a)和@[阿禾](n_a)" }], assets, 15, 1),
  ).toBeUndefined();
  expect(dramaStoryboardProblem([{ seconds: 5, prompt: "   " }], assets, 15, 1)).toContain(
    "不能为空",
  );
});
