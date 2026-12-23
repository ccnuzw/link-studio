// @vitest-environment jsdom
import type { ProviderView } from "@link-studio/core";
import { act, createElement, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { GenerationModelMenu } from "../../src/renderer/workspace/generation-model-menu";

const roots: Root[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  vi.restoreAllMocks();
});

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
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  const dialogRef = createRef<HTMLDialogElement>();
  const models = [provider("a"), provider("b")];

  act(() =>
    root.render(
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
    ),
  );
  const trigger = host.querySelector<HTMLButtonElement>('button[aria-label="选择模型"]');
  expect(trigger).not.toBeNull();
  act(() => trigger?.click());

  const popup = dialogRef.current?.querySelector<HTMLElement>(
    '.generation-model-menu[aria-label="选择模型"]',
  );
  expect(popup).not.toBeNull();
  expect(popup?.style.maxWidth).toBe("var(--available-width)");
  expect(popup?.closest("dialog")).toBe(dialogRef.current);
  expect(popup?.parentElement?.getAttribute("data-side")).not.toBeNull();

  host.remove();
});

it("键盘焦点移动到模型选项时把该选项滚入可见区域", () => {
  const scrollIntoView = vi.fn();
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value: scrollIntoView,
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  const models = Array.from({ length: 12 }, (_, index) => provider(String(index)));

  act(() =>
    root.render(
      createElement(GenerationModelMenu, {
        models,
        plugins: [],
        current: models[0],
        status: "ready",
        offline: false,
        choose: () => false,
        disabled: false,
      }),
    ),
  );
  const trigger = host.querySelector<HTMLButtonElement>('button[aria-label="选择模型"]');
  act(() => trigger?.click());
  const items = [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
  expect(items).toHaveLength(12);
  act(() => items.at(-1)?.focus());
  expect(scrollIntoView).toHaveBeenCalledWith({
    block: "nearest",
    inline: "nearest",
    behavior: "instant",
  });

  host.remove();
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
});
