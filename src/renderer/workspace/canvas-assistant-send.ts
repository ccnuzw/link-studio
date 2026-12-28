export function canSendCanvasMessage(message: string, imageCount: number) {
  return Boolean(message.trim()) || imageCount > 0;
}

export function canvasAssistantMessage(message: string, imageCount: number) {
  const prompt = message.trim();
  return prompt || (imageCount > 0 ? "请查看图片附件。" : "");
}
