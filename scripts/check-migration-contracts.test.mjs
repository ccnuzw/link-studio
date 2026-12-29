import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

const source = await readFile(new URL("./check-migration-contracts.mjs", import.meta.url), "utf8");
const temporary = await mkdtemp(join(tmpdir(), "link-studio-migration-contracts-"));
const modulePath = join(temporary, "checker.mjs");

const start = source.indexOf("function channelMap");
const end = source.indexOf("\n\nfunction objectKeys", start);
assert.notEqual(start, -1);
assert.notEqual(end, -1);

await writeFile(
  modulePath,
  `${source.slice(0, source.indexOf("async function checkChannels"))}\nexport { channelMap };\n`,
);
const { channelMap } = await import(`${new URL(`file://${modulePath}`).href}?test=${Date.now()}`);

after(async () => {
  await rm(temporary, { recursive: true, force: true });
});

const expected = { create: "link-studio:projects:create", open: "link-studio:projects:open" };

test("projectChannels accepts a direct ProjectChannels alias", () => {
  const preload = `const projectChannels: Record<ProjectMethod, string> = ProjectChannels;`;
  assert.deepEqual(
    channelMap(preload, "projectChannels", "projectChannels", "ProjectChannels", expected),
    expected,
  );
});

test("settingsChannels accepts a direct SettingsChannels alias", () => {
  const preload = `const settingsChannels: Record<SettingsMethod, string> = SettingsChannels;`;
  assert.deepEqual(
    channelMap(preload, "settingsChannels", "settingsChannels", "SettingsChannels", expected),
    expected,
  );
});

test("projectChannels keeps accepting an explicit string map", () => {
  const preload = `const projectChannels: Record<ProjectMethod, string> = {
    create: "link-studio:projects:create",
    open: "link-studio:projects:open",
  };`;
  assert.deepEqual(
    channelMap(preload, "projectChannels", "projectChannels", "ProjectChannels", expected),
    expected,
  );
});

test("projectChannels rejects dynamic expressions", () => {
  for (const initializer of [
    "getProjectChannels()",
    "ProjectChannels.create",
    "ProjectChannels as Record<ProjectMethod, string>",
    "{ ...ProjectChannels }",
    '{ create: "link-studio:projects:create", open: "link-studio:projects:open" } satisfies Record<ProjectMethod, string>',
  ]) {
    assert.throws(
      () =>
        channelMap(
          `const projectChannels: Record<ProjectMethod, string> = ${initializer};`,
          "projectChannels",
          "projectChannels",
          "ProjectChannels",
          expected,
        ),
      /只能直接引用 ProjectChannels 或使用显式属性 map|只能包含显式属性/,
    );
  }
});
