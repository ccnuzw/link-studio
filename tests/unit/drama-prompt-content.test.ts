import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "vitest";

test("角色四视图根据画幅比例切换分格布局", async () => {
  const prompt = await readFile(
    resolve(
      process.cwd(),
      "packages/provider-runtime/runner/dramaoutput/prompts/asset_prompts_draft.md",
    ),
    "utf8",
  );
  expect(prompt).toContain("`ratio` 是整部剧的画幅");
  expect(prompt).toContain("画幅宽大于高时：四画面不对称分栏构图");
  expect(prompt).toContain("画幅高大于宽时：2x2 四宫格构图");
  expect(prompt).toContain("左上");
  expect(prompt).toContain("右下");
  expect(prompt).not.toMatch(/横屏|竖屏|横版|竖版/u);
});
