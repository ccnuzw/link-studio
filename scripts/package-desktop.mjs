import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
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
if (target === "win") {
  const media = JSON.parse(await readFile(join(root, "resources/media/build.json"), "utf8"));
  if (media.target !== `${env.LINK_STUDIO_MEDIA_PLATFORM}-${env.LINK_STUDIO_MEDIA_ARCH}`)
    throw new Error(
      `无法在当前主机交叉构建 Windows 包：媒体运行时仅验证 ${media.target}，缺少 win32-x64 FFmpeg/ffprobe。请在 Windows x64 上执行 pnpm package:win。`,
    );
}
function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, env, stdio: "inherit" });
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
