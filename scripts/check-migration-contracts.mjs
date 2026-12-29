import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

function fail(message) {
  throw new Error(`迁移契约检查失败：${message}`);
}

function hash(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function source(path) {
  return readFile(join(root, path), "utf8");
}

function objectBody(text, marker, label) {
  const start = text.indexOf(marker);
  if (start < 0) fail(`${label} 缺失`);
  const brace = text.indexOf("{", start + marker.length);
  if (brace < 0) fail(`${label} 不是对象字面量`);
  let depth = 0;
  let quote = "";
  let escaped = false;
  for (let index = brace; index < text.length; index++) {
    const char = text[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      continue;
    }
    if (char === "{") depth++;
    else if (char === "}") {
      depth--;
      if (depth === 0) return text.slice(brace + 1, index);
    }
  }
  fail(`${label} 对象未闭合`);
}

function topLevelEntries(body, label) {
  const entries = [];
  let start = 0;
  let depth = 0;
  let quote = "";
  let escaped = false;
  for (let index = 0; index <= body.length; index++) {
    const char = body[index] ?? ",";
    if (quote) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      continue;
    }
    if (char === "{" || char === "[" || char === "(") depth++;
    else if (char === "}" || char === "]" || char === ")") depth--;
    else if (char === "," && depth === 0) {
      const entry = body.slice(start, index).trim();
      if (entry) entries.push(entry);
      start = index + 1;
    }
  }
  if (!entries.length) fail(`${label} 没有显式属性`);
  return entries;
}

function entryKey(entry, label) {
  const match = /^(?:([A-Za-z_$][\w$]*)|["']([^"']+)["'])\s*:/.exec(entry);
  if (!match) fail(`${label} 只能包含显式属性：${entry.slice(0, 80)}`);
  return match[1] ?? match[2];
}

function stringMap(text, marker, label) {
  const result = {};
  for (const entry of topLevelEntries(objectBody(text, marker, label), label)) {
    const key = entryKey(entry, label);
    const value = /^\s*(?:[A-Za-z_$][\w$]*|["'][^"']+["'])\s*:\s*["']([^"']+)["']\s*$/.exec(
      entry,
    )?.[1];
    if (!value) fail(`${label}.${key} 必须是字符串字面量`);
    result[key] = value;
  }
  return result;
}

function channelMap(text, declaration, label, alias, aliasMap) {
  const match = new RegExp(`const\\s+${declaration}\\s*(?::[^=]+)?=\\s*([^;]+);`).exec(text);
  if (!match) fail(`${label} 缺失`);
  const initializer = match[1].trim();
  if (initializer === alias) return { ...aliasMap };
  if (!initializer.startsWith("{") || !initializer.endsWith("}"))
    fail(`${label} 只能直接引用 ${alias} 或使用显式属性 map`);
  return stringMap(match[0], `const ${declaration}`, label);
}

function objectKeys(text, marker, label) {
  return topLevelEntries(objectBody(text, marker, label), label).map((entry) =>
    entryKey(entry, label),
  );
}

function sameEntries(left, right, label) {
  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  if (JSON.stringify(leftKeys) !== JSON.stringify(rightKeys))
    fail(`${label} key 不一致：core=${leftKeys.join(",")} preload=${rightKeys.join(",")}`);
  for (const key of leftKeys) if (left[key] !== right[key]) fail(`${label}.${key} 通道不一致`);
}

async function checkChannels() {
  const [projects, settings, preload, projectIpc, settingsIpc] = await Promise.all([
    source("packages/link-studio-core/src/projects-api.ts"),
    source("packages/link-studio-core/src/settings-api.ts"),
    source("src/preload/index.ts"),
    source("src/main/project/ipc.ts"),
    source("src/main/settings/ipc.ts"),
  ]);
  const coreProject = stringMap(projects, "export const ProjectChannels =", "ProjectChannels");
  const preloadProject = channelMap(
    preload,
    "projectChannels",
    "projectChannels",
    "ProjectChannels",
    coreProject,
  );
  sameEntries(coreProject, preloadProject, "Project channel");

  const settingsMethods = objectKeys(
    settings,
    "export const settingsRequests =",
    "settingsRequests",
  ).sort();
  const expectedSettings = Object.fromEntries(
    settingsMethods.map((method) => [method, `link-studio:settings:${method}`]),
  );
  const preloadSettings = channelMap(
    preload,
    "settingsChannels",
    "settingsChannels",
    "SettingsChannels",
    expectedSettings,
  );
  sameEntries(expectedSettings, preloadSettings, "Settings channel");

  if (
    !projectIpc.includes("for (const method of Object.keys(ProjectRequests) as ProjectMethod[])") ||
    !projectIpc.includes("const channel = ProjectChannels[method]")
  )
    fail("Project Main 注册未从 ProjectRequests/ProjectChannels 同步派生");
  if (
    !settingsIpc.includes(
      "for (const method of Object.keys(settingsRequests) as SettingsMethod[])",
    ) ||
    !settingsIpc.includes("ipcMain.handle(SettingsChannels[method]")
  )
    fail("Settings Main 注册未从 settingsRequests/SettingsChannels 同步派生");

  return { project: Object.keys(coreProject).length, settings: settingsMethods.length };
}

function pluginIdentity(text, path) {
  const meta = objectBody(text, "meta:", `${path} meta`);
  const key = /(?:^|,)\s*key\s*:\s*["']([^"']+)["']/.exec(meta)?.[1];
  const version = /(?:^|,)\s*version\s*:\s*["']([^"']+)["']/.exec(meta)?.[1];
  const apiVersion = /(?:^|,)\s*apiVersion\s*:\s*(\d+)/.exec(meta)?.[1];
  if (!key) fail(`${path} meta.key 必须是字符串字面量`);
  if (!version || !semver.test(version)) fail(`${path} meta.version 必须是 SemVer`);
  if (apiVersion !== "1") fail(`${path} meta.apiVersion 必须为 1`);
  return { key, version };
}

async function checkProviderProvenance() {
  const provenance = JSON.parse(await source("resources/provider-plugins/provenance.json"));
  const directory = join(root, "resources/provider-plugins");
  const files = (await readdir(directory)).filter((name) => name.endsWith(".js")).sort();
  const recorded = Object.keys(provenance.sha256)
    .filter((path) => path.endsWith(".js"))
    .map((path) => basename(path))
    .sort();
  if (JSON.stringify(files) !== JSON.stringify(recorded))
    fail(
      `Provider provenance 文件集合不一致：files=${files.join(",")} recorded=${recorded.join(",")}`,
    );

  const identities = new Map();
  for (const name of files) {
    const path = `resources/provider-plugins/${name}`;
    const bytes = await readFile(join(root, path));
    const expected = provenance.localPatches?.[path]?.sha256 ?? provenance.sha256[path];
    if (!expected || hash(bytes) !== expected) fail(`Provider 来源指纹不符：${path}`);
    const identity = pluginIdentity(bytes.toString("utf8"), path);
    const previous = identities.get(identity.key);
    if (previous) fail(`Provider meta.key 重复：${identity.key} (${previous}, ${name})`);
    identities.set(identity.key, `${identity.version}@${expected}`);
  }
  return files.length;
}

async function checkAgentProvenance() {
  const directory = join(root, "packages/agent-runtime/runtime-core");
  const provenance = JSON.parse(await readFile(join(directory, "provenance.json"), "utf8"));
  for (const [path, original] of Object.entries(provenance.sha256)) {
    const actual = hash(await readFile(join(directory, path)));
    const expected = provenance.localPatches?.[path]?.sha256 ?? original;
    if (actual !== expected) fail(`Agent 上游来源指纹不符：${path}`);
  }
  for (const [path, addition] of Object.entries(provenance.localAdditions ?? {})) {
    const expected = typeof addition === "string" ? addition : addition.sha256;
    if (!expected || hash(await readFile(join(directory, path))) !== expected)
      fail(`Agent 本地新增来源指纹不符：${path}`);
  }
  return (
    Object.keys(provenance.sha256).length + Object.keys(provenance.localAdditions ?? {}).length
  );
}

const channels = await checkChannels();
const [providers, agentFiles] = await Promise.all([
  checkProviderProvenance(),
  checkAgentProvenance(),
]);
console.log(
  `迁移契约检查通过：Project ${channels.project}、Settings ${channels.settings}、Provider ${providers}、Agent ${agentFiles}`,
);
