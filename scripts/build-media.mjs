import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build as buildRuntime } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const specification = await readFile(join(root, "resources/media/build.json"), "utf8");
const build = JSON.parse(specification);
const requestedPlatform = process.env.LINK_STUDIO_MEDIA_PLATFORM || process.platform;
const requestedArch = process.env.LINK_STUDIO_MEDIA_ARCH || process.arch;
const target = `${requestedPlatform}-${requestedArch}`;
const targetBuild = build.targets[target];
if (!targetBuild)
  throw new Error(
    `媒体构建尚未验证平台 ${target}；当前支持 ${Object.keys(build.targets).join(", ")}`,
  );
const configure = [...build.configure, ...targetBuild.configure];
const executableSuffix = requestedPlatform === "win32" ? ".exe" : "";
const cache = join(root, ".cache/media");
const destination = join(root, "out/media", target);
await mkdir(cache, { recursive: true });
await mkdir(destination, { recursive: true });
const sourceArchive = join(cache, `ffmpeg-${build.version}.tar.xz`);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
let archive = await readFile(sourceArchive).catch(() => null);
if (!archive || hash(archive) !== build.sourceSha256) {
  const response = await fetch(build.sourceUrl);
  if (!response.ok) throw new Error(`FFmpeg 源码下载失败 ${response.status}`);
  archive = Buffer.from(await response.arrayBuffer());
  if (hash(archive) !== build.sourceSha256) throw new Error("FFmpeg 源码 SHA-256 不匹配");
  await writeFile(sourceArchive, archive);
}
const sourceDirectory = join(cache, target, `ffmpeg-${build.version}`);
const stamp = join(sourceDirectory, ".link-studio-build");
const fingerprint = hash(`${specification}\n${target}\n${configure.join("\n")}`);
if ((await readFile(stamp, "utf8").catch(() => "")) !== fingerprint) {
  const targetCache = join(cache, target);
  await mkdir(targetCache, { recursive: true });
  execFileSync("tar", ["-xf", sourceArchive, "-C", targetCache], { stdio: "inherit" });
  execFileSync("sh", ["configure", ...configure], { cwd: sourceDirectory, stdio: "inherit" });
  execFileSync("make", ["-j", String(Math.min(availableParallelism(), 6))], {
    cwd: sourceDirectory,
    stdio: "inherit",
  });
  await writeFile(stamp, fingerprint);
}
const binaries = {};
for (const name of ["ffmpeg", "ffprobe"]) {
  const filename = `${name}${executableSuffix}`;
  const path = join(destination, filename);
  await copyFile(join(sourceDirectory, filename), path);
  if (requestedPlatform !== "win32") await chmod(path, 0o755);
  const version = execFileSync(path, ["-version"], { encoding: "utf8" });
  if (version.includes("--enable-gpl") || version.includes("--enable-nonfree"))
    throw new Error("拒绝 GPL/nonfree 媒体构建");
  let dependencies;
  if (requestedPlatform === "win32") {
    dependencies = execFileSync("objdump", ["-p", path], { encoding: "utf8" });
    const unexpected = [...dependencies.matchAll(/DLL Name:\s*(\S+)/gi)]
      .map((match) => match[1].toLowerCase())
      .filter((dependency) =>
        /^(?:libgcc_s_.+|libstdc\+\+-6|libwinpthread-1|zlib1)\.dll$/.test(dependency),
      );
    if (unexpected.length)
      throw new Error(`媒体二进制包含不可随系统提供的动态库依赖：${unexpected.join(", ")}`);
  } else {
    dependencies = execFileSync("otool", ["-L", path], { encoding: "utf8" });
    if (
      dependencies
        .split("\n")
        .slice(1)
        .filter((line) => line.trim())
        .some((line) => !/^\s+\/(?:usr\/lib|System\/Library)\//.test(line))
    )
      throw new Error("媒体二进制包含非系统动态库依赖");
  }
  binaries[name] = { sha256: hash(await readFile(path)), version, dependencies };
}
await copyFile(sourceArchive, join(destination, `ffmpeg-${build.version}-source.tar.xz`));
for (const name of ["COPYING.LGPLv2.1", "LICENSE.md"])
  await copyFile(join(sourceDirectory, name), join(destination, name));
await copyFile(join(root, "resources/media/README.md"), join(destination, "README.md"));
await writeFile(
  join(destination, "build-info.json"),
  `${JSON.stringify({ ...build, target, configure, fingerprint, binaries }, null, 2)}\n`,
);
console.log(`媒体构建可用：${destination}`);
await buildRuntime({
  configFile: false,
  logLevel: "warn",
  build: {
    ssr: join(root, "packages/media-runtime/src/composition.ts"),
    outDir: join(root, "out/media-runtime"),
    emptyOutDir: true,
    rollupOptions: { output: { entryFileNames: "index.cjs", format: "cjs" } },
  },
});
