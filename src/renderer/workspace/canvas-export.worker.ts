import { type CanvasExportInput, exportLinkStudioCanvas } from "@link-studio/core";

self.onmessage = ({ data }: MessageEvent<CanvasExportInput>) => {
  try {
    self.postMessage({ result: exportLinkStudioCanvas(...data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "画布导出失败" });
  }
};
