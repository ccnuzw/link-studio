import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const temporary: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporary.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), "link-studio-dev-runtime-"));
  temporary.push(directory);
  return directory;
}

const checkArgs = (root: string) => [
  "scripts/prepare-dev-runtime.mjs",
  "--check",
  "--root",
  root,
  "--platform",
  "darwin",
  "--arch",
  "arm64",
];

describe("开发运行时准备门禁", () => {
  it("干净 checkout 明确列出缺失的 provider/media/agent 产物", async () => {
    const root = await fixture();
    const result = spawnSync(process.execPath, checkArgs(root), { encoding: "utf8" });
    expect(result.status).not.toBe(0);
    const output = `${result.stdout}\n${result.stderr}`;
    expect(output).toContain("provider: out/provider-runtime/runner");
    expect(output).toContain("media: out/media/darwin-arm64/ffmpeg");
    expect(output).toContain("agent: out/agent-runtime/worker.mjs");
  });

  it("完整运行时目录通过只读 smoke，不触发构建", async () => {
    const root = await fixture();
    const files = [
      "out/provider-runtime/runner",
      "out/media/darwin-arm64/ffmpeg",
      "out/media/darwin-arm64/ffprobe",
      "out/media/darwin-arm64/build-info.json",
      "out/media-runtime/index.cjs",
      "out/agent-runtime/worker.mjs",
      "out/agent-runtime/provenance.json",
      "out/agent-runtime/dependencies.json",
    ];
    for (const file of files) {
      await mkdir(join(root, file, ".."), { recursive: true });
      await writeFile(join(root, file), "fixture");
    }
    expect(() => execFileSync(process.execPath, checkArgs(root), { stdio: "pipe" })).not.toThrow();
  });
});
