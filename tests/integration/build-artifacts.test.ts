import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("Electron 构建边界", () => {
  it("产出 Main、CJS preload 和带生产 CSP 的 Renderer", async () => {
    const [main, preload, html] = await Promise.all([
      readFile("out/main/index.js", "utf8"),
      readFile("out/preload/index.cjs", "utf8"),
      readFile("out/renderer/index.html", "utf8"),
    ]);
    expect(main).toContain("contextIsolation: true");
    expect(main).toContain("sandbox: true");
    expect(preload).toContain("exposeInMainWorld");
    expect(preload).not.toMatch(/require\(["']@link-studio/);
    expect(html).toContain("connect-src 'none'");
    expect(html).toContain("media-src 'self' link-media: blob:;");
    expect(html).not.toContain("__CONNECT_SRC__");
  });

  it("包含开发与打包依赖的 Provider、Media、Agent 运行时", async () => {
    const suffix = process.platform === "win32" ? ".exe" : "";
    const mediaTarget = `${process.platform}-${process.arch}`;
    const files = [
      join("out/provider-runtime", process.platform === "win32" ? "runner.exe" : "runner"),
      join("out/media", mediaTarget, `ffmpeg${suffix}`),
      join("out/media", mediaTarget, `ffprobe${suffix}`),
      join("out/media", mediaTarget, "build-info.json"),
      join("out/media-runtime", "index.cjs"),
      join("out/agent-runtime", "worker.mjs"),
      join("out/agent-runtime", "provenance.json"),
      join("out/agent-runtime", "dependencies.json"),
    ];
    await Promise.all(files.map((file) => access(file)));

    const mediaInfo = JSON.parse(
      await readFile(join("out/media", mediaTarget, "build-info.json"), "utf8"),
    );
    expect(mediaInfo.target).toBe(mediaTarget);
    const agentProvenance = JSON.parse(await readFile("out/agent-runtime/provenance.json", "utf8"));
    expect(agentProvenance.commit).toMatch(/^[a-f0-9]{40}$/);
  });
});
