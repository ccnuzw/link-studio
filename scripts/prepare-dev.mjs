import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const platform = process.platform;
const arch = process.arch;
const providerBinary = platform === "win32" ? "runner.exe" : "runner";

const steps = [
  {
    name: "Provider Runtime",
    artifacts: [join(root, "out/provider-runtime", providerBinary)],
    script: "build-provider-runner.mjs",
  },
  {
    name: "Media Runtime",
    artifacts: [
      join(
        root,
        "out/media",
        `${platform}-${arch}`,
        platform === "win32" ? "ffmpeg.exe" : "ffmpeg",
      ),
      join(
        root,
        "out/media",
        `${platform}-${arch}`,
        platform === "win32" ? "ffprobe.exe" : "ffprobe",
      ),
      join(root, "out/media-runtime/index.cjs"),
    ],
    script: "build-media.mjs",
  },
  {
    name: "Agent Runtime",
    artifacts: [join(root, "out/agent-runtime/worker.mjs")],
    script: "build-agent.mjs",
  },
];

for (const step of steps) {
  if (step.artifacts.every((artifact) => existsSync(artifact))) continue;
  console.log(`准备 ${step.name}…`);
  execFileSync(process.execPath, [join(root, "scripts", step.script)], {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });
  const missing = step.artifacts.filter((artifact) => !existsSync(artifact));
  if (missing.length)
    throw new Error(`${step.name} 构建完成后仍缺少运行时产物：${missing.join(", ")}`);
}

console.log("开发运行时已就绪");
