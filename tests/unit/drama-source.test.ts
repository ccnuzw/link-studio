import { expect, test } from "vitest";
import { importPastedDrama } from "../../src/main/project/drama-source";
import { extractScenes } from "../../src/renderer/workspace/drama-scenes";

test("序言保留在原文范围而非编辑正文，空集和短插入语移除", () => {
  const result = importPastedDrama(
    "\uFEFF序言\r\n第一集 初见\r\n内景：家中\r\n你好\r\n求月票\r\n第二集\r\n第三集 离开\r\n外景：路口\r\n再见",
  );
  expect(result.source).toMatchObject({ kind: "episode", total: 3 });
  expect(result.source.text).toContain("序言\n第一集 初见");
  expect(result.episodes).toMatchObject([
    {
      episode_no: 1,
      unit_from: 1,
      unit_to: 2,
      title: "第一集 初见",
      script_md: "第一集 初见\n**内景：家中**\n你好",
    },
    {
      episode_no: 2,
      unit_from: 3,
      unit_to: 3,
      title: "第三集 离开",
      script_md: "第三集 离开\n**外景：路口**\n再见",
    },
  ]);
});

test("无分集标记时先累计整场再切集，字符数按 Unicode 码点计算", () => {
  const result = importPastedDrama(
    `场景：入口\n${"🌳".repeat(600)}\n场景：大厅\n${"🔥".repeat(600)}\n场景：出口\n落幕`,
  );
  expect(result.source).toMatchObject({ kind: "scene", total: 3 });
  expect(result.episodes).toMatchObject([
    { unit_from: 1, unit_to: 2 },
    { unit_from: 3, unit_to: 3 },
  ]);
});

test("识别编号内外景场次头并保留其后的场次正文", () => {
  const result = importPastedDrama(
    "第一集 夜归\n1. 外景 · 老街 —— 清晨【30 秒】\n甲：别怕。\n叠化转场：天亮。\n2. 内景 · 客厅 —— 日\n乙：我回来了。\n3. 外景 · 天台 —— 夜\n甲：结束了。",
  );
  expect(result.source.kind).toBe("scene");
  expect(result.episodes[0]?.script_md).toContain("1. 外景 · 老街 —— 清晨【30 秒】");
  expect(result.episodes[0]?.script_md).toContain("叠化转场：天亮。");
  expect(result.episodes[0]?.script_md).toContain("2. 内景 · 客厅 —— 日");
  expect(result.episodes.at(-1)?.script_md).toContain("3. 外景 · 天台 —— 夜");
});

test("识别空格场次与 Markdown 标题，保留原著集号和转场正文", () => {
  const intro = "# 主创手记\n对标剧：同类型\n一句话故事：幼儿园来了新孩子。";
  const opening = "△ 风筝落在院子里。\n小兕子：风来了。";
  const scene = "小兕子寝宫 日 内\n人物：小兕子\n△ 她趴着窗沿。";
  const result = importPastedDrama(
    `${intro}\n\n${opening}\n${scene}\n# 第 12 集 回来\n**INT. KITCHEN - DAY**\n4-1 大唐 立政殿 日/黄昏 内\n阿遥：出发吧。\n## 第13集 走吧\n第一场：港口 · 夜 · 外\n阿遥：船要开了。`,
  );
  expect(result.source.text).toContain(intro);
  expect(result.episodes).toMatchObject([
    { episode_no: 1, title: "第 12 集 回来", unit_from: 1, unit_to: 2 },
    { episode_no: 2, title: "第13集 走吧", unit_from: 3, unit_to: 3 },
  ]);
  expect(result.episodes[0]?.script_md).toMatch(
    /^△ 风筝落在院子里。\n小兕子：风来了。\n\*\*小兕子寝宫 日 内\*\*/u,
  );
  expect(result.episodes[0]?.script_md).toContain(
    "**INT. KITCHEN - DAY**\n**4-1 大唐 立政殿 日/黄昏 内**",
  );
  expect(result.episodes[1]?.script_md).toContain("**第一场：港口 · 夜 · 外**");
  expect(extractScenes(result.episodes[0]?.script_md ?? "")).toEqual([
    "小兕子寝宫 日 内",
    "INT. KITCHEN - DAY",
    "4-1 大唐 立政殿 日/黄昏 内",
  ]);
});

test("转场不单独划定正文起点，纯对白片段完整保留", () => {
  for (const script of [
    "老街清晨，面馆开门。\n叠化转场：同机位切换为黑白老照片。\n老张：早。",
    "阿遥：船要开了。\n小舟：等等我。",
  ]) {
    expect(importPastedDrama(script).episodes[0]?.script_md).toBe(script);
  }
});

test("清理后空稿与非文本控制字符拒绝创建", () => {
  for (const text of ["   ", "求月票\n本章完", "开场\u0000结束"]) {
    expect(() => importPastedDrama(text)).toThrow();
  }
});
