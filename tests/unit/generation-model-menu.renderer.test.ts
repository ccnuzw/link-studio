// @vitest-environment jsdom
import type { ProviderView } from "@link-studio/core";
import { createElement, createRef } from "react";
import { expect, it, vi } from "vitest";
import { GenerationModelMenu } from "../../src/renderer/workspace/generation-model-menu";
import { mountRenderer, stubProperty } from "./renderer-test";

function provider(id: string): ProviderView {
  return {
    id,
    model: id,
    label: id,
    channelId: "channel",
    pluginHash: "plugin",
    agentEnabled: false,
    channel: {},
    config: { kind: "video", name: `模型 ${id}`, description: `说明 ${id}`, sort: 1 },
  } as unknown as ProviderView;
}

it("模型菜单保留 dialog portal，并让横向宽度受可用视口约束", () => {
  const dialogRef = createRef<HTMLDialogElement>();
  const models = [provider("a"), provider("b")];
  const view = mountRenderer(
    createElement(
      "dialog",
      { ref: dialogRef },
      createElement(GenerationModelMenu, {
        models,
        plugins: [],
        current: models[0],
        status: "ready",
        offline: false,
        choose: () => false,
        disabled: false,
        container: dialogRef,
      }),
    ),
  );

  const trigger = view.container.querySelector<HTMLButtonElement>('button[aria-label="选择模型"]');
  expect(trigger).not.toBeNull();
  view.click(trigger);

  const popup = dialogRef.current?.querySelector<HTMLElement>(
    '.generation-model-menu[aria-label="选择模型"]',
  );
  expect(popup).not.toBeNull();
  expect(popup?.style.maxWidth).toBe("var(--available-width)");
  expect(popup?.closest("dialog")).toBe(dialogRef.current);
  expect(popup?.parentElement?.getAttribute("data-side")).not.toBeNull();
});

it("键盘焦点移动到模型选项时把该选项滚入可见区域", () => {
  const scrollIntoView = vi.fn();
  stubProperty(Element.prototype, "scrollIntoView", scrollIntoView);
  const models = Array.from({ length: 12 }, (_, index) => provider(String(index)));
  const view = mountRenderer(
    createElement(GenerationModelMenu, {
      models,
      plugins: [],
      current: models[0],
      status: "ready",
      offline: false,
      choose: () => false,
      disabled: false,
    }),
  );

  const trigger = view.container.querySelector<HTMLButtonElement>('button[aria-label="选择模型"]');
  view.click(trigger);
  const items = [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
  expect(items).toHaveLength(12);
  items.at(-1)?.focus();
  expect(scrollIntoView).toHaveBeenCalledWith({
    block: "nearest",
    inline: "nearest",
    behavior: "instant",
  });
});
