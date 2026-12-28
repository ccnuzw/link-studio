import { spawnSync } from "node:child_process";
import { access } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const workspace = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
const checkOnly = args.includes("--check");

function option(name) {
  const index = args.indexOf(name);
  if (index < 0) return;
  const value = args[index + 1];
  if (!value || value.startsWith("--")) throw new Error(`${name} 缺少值`);
  return value;
}

const root = resolve(option("--root") ?? workspace);
const platform = option("--platform") ?? process.platform;
const arch = option("--arch") ?? process.arch;
if (!checkOnly && root !== workspace) throw new Error("--root 仅可与 --check 一起使用");
const known = new Set(["--check", "--root", "--platform", "--arch"]);
for (let index = 0; index < args.length; index++) {
  const arg = args[index];
  if (!known.has(arg)) throw new Error(`未知参数：${arg}`);
  if (["--root", "--platform", "--arch"].includes(arg)) index++;
}

const suffix = platform === "win32" ? ".exe" : "";
const mediaTarget = `${platform}-${arch}`;
const groups = {
  provider: [join("out/provider-runtime", platform === "win32" ? "runner.exe" : "runner")],
  media: [
    join("out/media", mediaTarget, `ffmpeg${suffix}`),
    join("out/media", mediaTarget, `ffprobe${suffix}`),
    join("out/media", mediaTarget, "build-info.json"),
    join("out/media-runtime", "index.cjs"),
  ],
  agent: [
    join("out/agent-runtime", "worker.mjs"),
    join("out/agent-runtime", "provenance.json"),
    join("out/agent-runtime", "dependencies.json"),
  ],
};

async function missingFiles(files) {
  const missing = [];
  for (const path of files) {
    try {
      await access(join(root, path));
    } catch {
      missing.push(path);
    }
  }
  return missing;
}

async function missingGroups() {
  const result = {};
  for (const [group, files] of Object.entries(groups)) {
    const missing = await missingFiles(files);
    if (missing.length) result[group] = missing;
  }
  return result;
}

function run(script) {
  const result = spawnSync("pnpm", [script], {
    cwd: workspace,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`pnpm ${script} 退出：${result.signal ?? result.status}`);
}

let missing = await missingGroups();
if (!Object.keys(missing).length) {
  console.log(`开发运行时已就绪：${platform}-${arch}`);
  process.exit(0);
}
if (checkOnly) {
  const details = Object.entries(missing)
    .flatMap(([group, files]) => files.map((path) => `${group}: ${path}`))
    .join("\n");
  throw new Error(`开发运行时未准备完整：\n${details}`);
}

const commands = { provider: "provider:build", media: "media:build", agent: "agent:build" };
for (const group of Object.keys(missing)) run(commands[group]);
missing = await missingGroups();
if (Object.keys(missing).length)
  throw new Error(`开发运行时构建后仍缺失：${JSON.stringify(missing)}`);
console.log(`开发运行时准备完成：${platform}-${arch}`);
