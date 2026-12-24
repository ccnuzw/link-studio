// @vitest-environment jsdom
import { createElement } from "react";
import { expect, it, vi } from "vitest";
import { cleanupRendererTests, mountRenderer, stubProperty } from "./renderer-test";

it("cleanup 会兜底卸载遗漏 root 并移除容器", () => {
  const view = mountRenderer(createElement("div", null, "fixture"));
  expect(document.body.contains(view.container)).toBe(true);

  cleanupRendererTests();

  expect(document.body.contains(view.container)).toBe(false);
});

it("cleanup 会恢复 prototype property 的原 descriptor", () => {
  const original = Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView");
  const replacement = vi.fn();
  stubProperty(Element.prototype, "scrollIntoView", replacement);
  expect(Element.prototype.scrollIntoView).toBe(replacement);

  cleanupRendererTests();

  expect(Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView")).toEqual(original);
});

it("显式 unmount 后 cleanup 可重复调用且不会残留容器", () => {
  const view = mountRenderer(createElement("span", null, "fixture"));
  view.unmount();
  expect(document.body.contains(view.container)).toBe(false);

  expect(() => cleanupRendererTests()).not.toThrow();
});
