import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createSettingsGateway } from "../../packages/agent-runtime/src/settings-gateway";
import { SpikeTargets } from "../../packages/agent-runtime/src/targets";

const directories: string[] = [];
const targets: SpikeTargets[] = [];

afterEach(async () => {
  for (const target of targets.splice(0)) target.close();
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

it("Settings Agent 新 run 的回复语言进入 system prompt，不暴露为用户 page context", async () => {
  const directory = await mkdtemp(join(tmpdir(), "link-settings-locale-"));
  directories.push(directory);
  const authority = new SpikeTargets(join(directory, "targets.sqlite"));
  targets.push(authority);
  const settings = { kind: "settings" } as const;
  const { engineId } = authority.scope(settings);
  authority.bindSession("session-a", settings);
  const gateway = createSettingsGateway(authority, async (command) => {
    if (command === "model") return { name: "fixture", context_window: 32768, max_tokens: 1024 };
    throw new Error(`unexpected bridge: ${command}`);
  });
  const setup = await gateway.prepare(
    {
      user_id: "1",
      run_id: "run-a",
      session_id: "session-a",
      canvas_id: engineId,
      mode: "admin",
      locale: "en-US",
      model_key: "fixture",
    },
    {
      message: "Summarize these settings.",
      page_context: { reply_locale: "zh-CN", route: "providers" },
    },
  );

  expect(setup.system_prompt).toContain("Reply in English");
  expect(setup.first_message).toContain('"route":"providers"');
  expect(setup.first_message).not.toContain("reply_locale");
});
