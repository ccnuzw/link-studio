export type DramaStoryboardSegment = { seconds: number; prompt: string };
export type DramaStoryboardAsset = { node_id: string; has_voice: boolean };

const mention = /@\[([^\]\r\n]+)\]\(([^)\r\n]+)\)/gu;
const dialogue = /『[^』]*』/gu;

export function sanitizeDramaStoryboardReferences(
  segments: readonly DramaStoryboardSegment[],
  assets: readonly DramaStoryboardAsset[],
): DramaStoryboardSegment[] {
  const validIds = new Set(assets.map((asset) => asset.node_id));
  return segments.map((segment) => {
    const safeReferences = segment.prompt.replace(mention, (token, name: string, nodeId: string) =>
      validIds.has(nodeId) ? token : name,
    );
    return {
      ...segment,
      prompt: safeReferences.replace(dialogue, (line) =>
        line.replace(mention, (_token, name: string) => name),
      ),
    };
  });
}

export function dramaStoryboardProblem(
  segments: readonly DramaStoryboardSegment[],
  assets: readonly DramaStoryboardAsset[],
  maxSeconds: number,
  maxAudios: number,
): string | undefined {
  if (!segments.length) return "分镜没有生成任何片段";
  const voicedIds = new Set(
    assets.filter((asset) => asset.has_voice).map((asset) => asset.node_id),
  );
  for (const [index, segment] of segments.entries()) {
    if (!Number.isInteger(segment.seconds) || segment.seconds < 1 || segment.seconds > maxSeconds)
      return `第 ${index + 1} 段时长必须在 1 到 ${maxSeconds} 秒之间`;
    if (!segment.prompt.trim()) return `第 ${index + 1} 段提示词不能为空`;
    if (maxAudios <= 0) continue;
    const references = new Set<string>();
    for (const match of segment.prompt.matchAll(mention)) {
      const nodeId = match[2];
      if (nodeId && voicedIds.has(nodeId)) references.add(nodeId);
    }
    if (references.size > maxAudios)
      return `第 ${index + 1} 段引用了 ${references.size} 个带音色人物，超过 ${maxAudios} 个上限`;
  }
  return undefined;
}
