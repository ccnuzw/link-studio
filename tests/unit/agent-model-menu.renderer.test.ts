// @vitest-environment jsdom
import type { ProviderView } from "@link-studio/core";
import { createElement } from "react";
import { expect, it, vi } from "vitest";
import { AgentModelMenu } from "../../src/renderer/assistant/agent-model-menu";
import { mountRenderer } from "./renderer-test";

function provider(id: string): ProviderView {
  return {
    id,
    model: id,
    label: id,
    channelId: "channel",
    pluginHash: "plugin",
    agentEnabled: true,
    agentVision: true,
    channel: {},
    config: { kind: "text", name: `模型 ${id}`, sort: 1 },
  } as unknown as ProviderView;
}

it("选择 Agent 单选模型后自动关闭弹层并提交目标模型", () => {
  const models = [provider("a"), provider("b")];
  const current = models[0];
  if (!current) throw new Error("缺少当前模型");
  const select = vi.fn();
  const view = mountRenderer(
    createElement(AgentModelMenu, {
      current,
      models,
      locked: false,
      select,
    }),
  );

  const trigger = view.container.querySelector<HTMLButtonElement>(
    'button[aria-label="Agent 模型"]',
  );
  expect(trigger).not.toBeNull();
  view.click(trigger);

  const popup = document.querySelector<HTMLElement>('[aria-label="选择 Agent 模型"]');
  expect(popup).not.toBeNull();
  const options = [...document.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
  expect(options).toHaveLength(2);

  view.click(options[1]);

  expect(select).toHaveBeenCalledOnce();
  expect(select).toHaveBeenCalledWith("b");
  expect(document.querySelector('[aria-label="选择 Agent 模型"]')).toBeNull();
});
