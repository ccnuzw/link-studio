import { readdir, readFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";

const violations = [];
async function inspect(directory, scope) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = join(directory, entry.name);
    if (entry.isDirectory()) await inspect(filename, scope);
    else if (/\.tsx?$/.test(filename)) {
      const source = await readFile(filename, "utf8");
      for (const match of source.matchAll(/(?:from\s*|import\s*\()\s*["']([^"']+)["']/g)) {
        const dependency = match[1];
        if (
          dependency.startsWith("node:") ||
          dependency === "electron" ||
          /(?:^|\/)main\//.test(dependency)
        ) {
          violations.push(`${filename}: ${scope} 不得导入 ${dependency}`);
        }
      }
    }
  }
}
await inspect("src/renderer", "Renderer");
await inspect("packages/link-studio-core/src", "Core");

const rendererRoot = resolve("src/renderer");
const mainRendererAllowlist = new Set([
  "src/main/project/ipc.ts -> ../../renderer/settings/official-voices.json",
]);
const seenAllowlist = new Set();
async function inspectMain(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = join(directory, entry.name);
    if (entry.isDirectory()) await inspectMain(filename);
    else if (/\.tsx?$/.test(filename)) {
      const source = await readFile(filename, "utf8");
      for (const match of source.matchAll(/(?:from\s*|import\s*\()\s*["']([^"']+)["']/g)) {
        const dependency = match[1];
        if (!dependency.startsWith(".")) continue;
        const target = resolve(dirname(filename), dependency);
        if (target !== rendererRoot && !target.startsWith(`${rendererRoot}${sep}`)) continue;
        const key = `${relative(".", filename).replaceAll("\\", "/")} -> ${dependency}`;
        if (mainRendererAllowlist.has(key)) seenAllowlist.add(key);
        else violations.push(`${filename}: Main 不得反向导入 Renderer：${dependency}`);
      }
    }
  }
}
await inspectMain("src/main");
for (const key of mainRendererAllowlist)
  if (!seenAllowlist.has(key))
    violations.push(`Main→Renderer 遗留 allowlist 已失效，请删除或更新：${key}`);

if (violations.length) {
  console.error(violations.join("\n"));
  process.exitCode = 1;
} else console.log("Renderer/Core/Main 导入边界检查通过");
