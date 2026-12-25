const explicitScene =
  /^(?:\d+\s*[-－–.．]\s*\d+(?=$|[\s·•：:、])|\d+\s*[.．、]\s*(?:内外|内|外)景(?=$|[\s·•：:、])|场景(?:\s*[0-9一二三四五六七八九十百零]+)?(?=$|[：:、.．\s])|第\s*[0-9一二三四五六七八九十百零]+\s*[场幕](?=$|[：:、.．\s])|(?:INT|EXT)\.\s*.+?\s*[-–]\s*(?:DAY|NIGHT)$|(?:内外|内|外)景(?=[\s·•：:、])|(?:日|夜)[\s·/／])/iu;
const sceneTime =
  /^(?:日|夜|晨|晚|白天|夜晚|清晨|早晨|早上|上午|中午|午后|下午|傍晚|黄昏|深夜|凌晨|黎明)$/u;
const sceneInterior = /^(?:内外|内|外|内[/／]外|外[/／]内)$/u;

export function isDramaSceneHeading(line: string): boolean {
  if (explicitScene.test(line)) return true;
  if (/[：:,，。！？!?△【】“”"（）()]/u.test(line)) return false;
  const fields = /^.+?\s+(\S+)\s+(\S+)$/u.exec(line);
  if (!fields) return false;
  const [, before = "", last = ""] = fields;
  if (sceneInterior.test(last)) return before.split(/[/／]/u).every((word) => sceneTime.test(word));
  return sceneInterior.test(before) && last.split(/[/／]/u).every((word) => sceneTime.test(word));
}
