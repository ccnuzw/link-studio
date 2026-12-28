// @vitest-environment jsdom
import { expect, it } from "vitest";
import { clipboardImageFiles } from "../../src/renderer/workspace/assistant-clipboard";

it("剪贴板 files 为空时仍能从 image DataTransferItem 取得截图", () => {
  const screenshot = new File([new Uint8Array([1, 2, 3])], "截图.png", { type: "image/png" });
  const data = {
    files: [] as unknown as FileList,
    items: [
      { kind: "string", type: "text/plain", getAsFile: () => null },
      { kind: "file", type: "image/png", getAsFile: () => screenshot },
      { kind: "file", type: "application/pdf", getAsFile: () => new File([], "ignored.pdf") },
    ],
  } as unknown as DataTransfer;

  expect(clipboardImageFiles(data)).toEqual([screenshot]);
});
