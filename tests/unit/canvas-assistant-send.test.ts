import { describe, expect, it } from "vitest";
import {
  canSendCanvasMessage,
  canvasAssistantMessage,
} from "../../src/renderer/workspace/canvas-assistant-send";

describe("画布 Agent 发送输入判定", () => {
  it("允许仅图片附件发送，并为纯图片消息提供非空正文", () => {
    expect(canSendCanvasMessage("", 1)).toBe(true);
    expect(canvasAssistantMessage("", 1)).toBe("请查看图片附件。");
  });

  it("允许图文消息并保留用户正文", () => {
    expect(canSendCanvasMessage("  看一下这张图  ", 1)).toBe(true);
    expect(canvasAssistantMessage("  看一下这张图  ", 1)).toBe("看一下这张图");
  });

  it("纯空白且没有图片附件时不可发送", () => {
    expect(canSendCanvasMessage(" \n\t ", 0)).toBe(false);
    expect(canvasAssistantMessage(" \n\t ", 0)).toBe("");
  });
});
