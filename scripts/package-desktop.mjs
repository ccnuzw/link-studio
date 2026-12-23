import { spawnSync } from "node:child_process";

import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const target = process.argv[2];
if (!["mac", "win"].includes(target))
  throw new Error("用法：node scripts/package-desktop.mjs mac|win");
const env = {
  ...process.env,
  LINK_STUDIO_PROVIDER_GOOS: target === "win" ? "windows" : "darwin",
  LINK_STUDIO_PROVIDER_GOARCH:
    target === "win" ? "amd64" : process.arch === "x64" ? "amd64" : "arm64",
  LINK_STUDIO_MEDIA_PLATFORM: target === "win" ? "win32" : "darwin",
  LINK_STUDIO_MEDIA_ARCH: target === "win" ? "x64" : process.arch === "x64" ? "x64" : "arm64",
};
if (target === "win" && (process.platform !== "win32" || process.arch !== "x64"))
  throw new Error("Windows x64 包必须在 Windows x64 主机上执行 pnpm package:win");
function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: root,
    env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
run("pnpm", ["build"]);
run("pnpm", [
  "exec",
  "electron-builder",
  target === "win" ? "--win" : "--mac",
  "dir",
  ...(target === "win" ? ["--x64"] : []),
  "--publish",
  "never",
]);
