// @vitest-environment jsdom
import type { DesktopAPI, DramaDocument, DramaTimeline } from "@link-studio/core";
import { act, createElement, type ReactNode } from "react";
import { expect, it, vi } from "vitest";
import type { DramaAssetEditor } from "../../src/renderer/workspace/drama-asset-browser";
import { DramaFinalArea } from "../../src/renderer/workspace/drama-final-area";
import { DramaFlushers } from "../../src/renderer/workspace/drama-save-status";
import { advanceRendererTimers, mountRenderer, stubProperty } from "./renderer-test";

vi.mock("react-resizable-panels", () => ({
  Group: ({
    children,
    className,
    orientation,
  }: {
    children: ReactNode;
    className?: string;
    orientation: string;
  }) => createElement("div", { className, "data-orientation": orientation }, children),
  Panel: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  Separator: ({ "aria-label": label }: { "aria-label": string }) =>
    createElement("div", { role: "separator", "aria-label": label }),
  useDefaultLayout: () => ({ defaultLayout: undefined, onLayoutChanged: () => undefined }),
}));

const doc = {
  revision: 1,
  title: "Sample project",
  outline_md: "",
  characters_md: "",
  episodes: [
    {
      episode_no: 1,
      title: "First scene",
      synopsis: "",
      script_md: "",
      segment_version: 0,
    },
  ],
  segments: [],
  jobs: [],
} as DramaDocument;
const docEpisode = doc.episodes[0] as DramaDocument["episodes"][number];

const editor = {
  assets: [],
  graph: { nodes: [], edges: [] },
  ready: true,
  jobs: new Map(),
  progress: new Map(),
  mount: () => undefined,
  focus: () => false,
  save: async () => true,
  clearSelection: () => undefined,
  classify: () => undefined,
  create: () => undefined,
  canCreate: false,
  prompt: () => null,
  character: () => undefined,
  fill: () => undefined,
  drop: () => undefined,
  generate: async () => undefined,
  estimate: () => 0,
  voiceUnit: 0,
  batching: false,
} as unknown as DramaAssetEditor;

function view() {
  return mountRenderer(
    createElement(DramaFinalArea, {
      doc,
      episode: docEpisode,
      editor,
      projectHandle: "project",
      saved: () => undefined,
      studio: () => undefined,
      select: () => undefined,
    }),
  );
}

it("拖动片段时只更新预览，松手后只提交并持久化一次", async () => {
  vi.useFakeTimers();
  localStorage.setItem("link-studio:drama-final-tour-v1", "seen");
  const timeline: DramaTimeline = {
    revision: 1,
    tracks: [
      {
        id: "overlay",
        kind: "overlay",
        name: "overlay",
        muted: false,
        hidden: false,
        locked: false,
        clips: [
          {
            id: "clip-1",
            type: "video",
            ref: "asset-1",
            startMs: 1000,
            inMs: 0,
            outMs: 2000,
            muted: false,
            volume: 100,
            fadeInMs: 0,
            fadeOutMs: 0,
            overlay: null,
            text: null,
            host: { kind: "asset", assetId: "asset-1" },
          },
        ],
      },
      {
        id: "main",
        kind: "main",
        name: "main",
        muted: false,
        hidden: false,
        locked: false,
        clips: [],
      },
    ],
  };
  const timelineDoc = {
    ...doc,
    episodes: [{ ...docEpisode, timeline }],
  } as DramaDocument;
  const timelineEpisode = timelineDoc.episodes[0] as DramaDocument["episodes"][number];
  const drama = vi.fn().mockResolvedValue({
    ok: true,
    requestId: "request",
    value: {
      ...timelineDoc,
      episodes: [{ ...timelineEpisode, timeline: { ...timeline, revision: 2 } }],
    },
  });
  stubProperty(window, "desktop", { projects: { drama } } as unknown as DesktopAPI);
  const mounted = mountRenderer(
    createElement(DramaFinalArea, {
      doc: timelineDoc,
      episode: timelineEpisode,
      editor,
      projectHandle: "project",
      saved: () => undefined,
      studio: () => undefined,
      select: () => undefined,
    }),
  );
  const clip = mounted.container.querySelector<HTMLElement>(".df-clip");
  const lane = mounted.container.querySelector<HTMLElement>('[data-track-id="overlay"]');
  if (!clip || !lane) throw new Error("缺少时间线测试节点");
  stubProperty(document, "elementFromPoint", () => lane);
  const pointer = (type: string, clientX: number) => {
    const event = new Event(type, { bubbles: true });
    Object.defineProperties(event, {
      clientX: { value: clientX },
      clientY: { value: 20 },
    });
    return event;
  };

  act(() => clip.dispatchEvent(pointer("pointerdown", 100)));
  act(() => window.dispatchEvent(pointer("pointermove", 144)));

  expect(clip.style.left).toBe("88px");
  expect(drama).not.toHaveBeenCalled();
  expect(
    mounted.container.querySelector<HTMLButtonElement>('button[aria-label="撤销"]')?.disabled,
  ).toBe(true);

  act(() => window.dispatchEvent(pointer("pointerup", 144)));
  expect(
    mounted.container.querySelector<HTMLButtonElement>('button[aria-label="撤销"]')?.disabled,
  ).toBe(false);
  expect(drama).not.toHaveBeenCalled();

  await advanceRendererTimers(420);
  await mounted.flush();
  expect(drama).toHaveBeenCalledTimes(1);
  expect(drama.mock.calls[0]?.[0]?.saveTimeline?.timeline.tracks[0]?.clips[0]?.startMs).toBe(2000);
});

it("裁剪片段时实时预览，连续拖动只在松手后提交一次", async () => {
  vi.useFakeTimers();
  localStorage.setItem("link-studio:drama-final-tour-v1", "seen");
  const timeline: DramaTimeline = {
    revision: 1,
    tracks: [
      {
        id: "overlay",
        kind: "overlay",
        name: "overlay",
        muted: false,
        hidden: false,
        locked: false,
        clips: [
          {
            id: "clip-1",
            type: "video",
            ref: "asset-1",
            startMs: 1000,
            inMs: 0,
            outMs: 3000,
            muted: false,
            volume: 100,
            fadeInMs: 0,
            fadeOutMs: 0,
            overlay: null,
            text: null,
            host: { kind: "asset", assetId: "asset-1" },
          },
        ],
      },
    ],
  };
  const timelineDoc = {
    ...doc,
    episodes: [{ ...docEpisode, timeline }],
  } as DramaDocument;
  const timelineEpisode = timelineDoc.episodes[0] as DramaDocument["episodes"][number];
  const drama = vi.fn().mockResolvedValue({
    ok: true,
    requestId: "request",
    value: {
      ...timelineDoc,
      episodes: [{ ...timelineEpisode, timeline: { ...timeline, revision: 2 } }],
    },
  });
  stubProperty(window, "desktop", { projects: { drama } } as unknown as DesktopAPI);
  const mounted = mountRenderer(
    createElement(DramaFinalArea, {
      doc: timelineDoc,
      episode: timelineEpisode,
      editor,
      projectHandle: "project",
      saved: () => undefined,
      studio: () => undefined,
      select: () => undefined,
    }),
  );
  const trim = mounted.container.querySelector<HTMLElement>('[data-trim="start"]');
  const clip = mounted.container.querySelector<HTMLElement>(".df-clip");
  if (!trim || !clip) throw new Error("缺少裁剪测试节点");
  const pointer = (type: string, clientX: number) => {
    const event = new Event(type, { bubbles: true });
    Object.defineProperties(event, {
      clientX: { value: clientX },
      clientY: { value: 20 },
    });
    return event;
  };

  act(() => trim.dispatchEvent(pointer("pointerdown", 100)));
  act(() => window.dispatchEvent(pointer("pointermove", 122)));
  expect(clip.style.left).toBe("66px");
  act(() => window.dispatchEvent(pointer("pointermove", 144)));
  expect(clip.style.left).toBe("88px");
  expect(drama).not.toHaveBeenCalled();
  expect(
    mounted.container.querySelector<HTMLButtonElement>('button[aria-label="撤销"]')?.disabled,
  ).toBe(true);

  act(() => window.dispatchEvent(pointer("pointerup", 144)));
  expect(
    mounted.container.querySelector<HTMLButtonElement>('button[aria-label="撤销"]')?.disabled,
  ).toBe(false);
  expect(drama).not.toHaveBeenCalled();

  await advanceRendererTimers(420);
  await mounted.flush();
  expect(drama).toHaveBeenCalledTimes(1);
  const savedClip = drama.mock.calls[0]?.[0]?.saveTimeline?.timeline.tracks[0]?.clips[0];
  expect(savedClip?.startMs).toBe(2000);
  expect(savedClip?.inMs).toBe(1000);
});

it("时间线快捷键不拦截聚焦按钮的原生键盘操作", () => {
  localStorage.setItem("link-studio:drama-final-tour-v1", "seen");
  const mounted = view();
  const textButton = [...mounted.container.querySelectorAll("button")].find((button) =>
    button.textContent?.includes("文字"),
  );
  if (!textButton) throw new Error("缺少添加文字按钮");
  textButton.focus();
  const event = new KeyboardEvent("keydown", {
    key: " ",
    code: "Space",
    bubbles: true,
    cancelable: true,
  });
  act(() => textButton.dispatchEvent(event));
  expect(event.defaultPrevented).toBe(false);
});

it("时间线支持 N 切换吸附与 Esc 取消片段选择", () => {
  localStorage.setItem("link-studio:drama-final-tour-v1", "seen");
  const mounted = view();
  const snap = mounted.container.querySelector<HTMLButtonElement>('button[aria-label="吸附"]');
  expect(snap?.getAttribute("aria-pressed")).toBe("true");

  act(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "n", bubbles: true })));
  expect(snap?.getAttribute("aria-pressed")).toBe("false");

  const clip = mounted.container.querySelector<HTMLElement>(".df-clip");
  if (clip) {
    act(() => clip.click());
    act(() =>
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
    );
    expect(mounted.container.querySelector('.df-clip[data-selected="true"]')).toBeNull();
  }
});
it("Q/W 按播放头裁剪，且拒绝最短片段、锁定轨道和片段外位置", () => {
  localStorage.setItem("link-studio:drama-final-tour-v1", "seen");
  const timeline: DramaTimeline = {
    revision: 1,
    tracks: [
      {
        id: "overlay",
        kind: "overlay",
        name: "overlay",
        muted: false,
        hidden: false,
        locked: false,
        clips: [
          {
            id: "clip-1",
            type: "video",
            ref: "asset-1",
            startMs: 1000,
            inMs: 0,
            outMs: 5000,
            muted: false,
            volume: 100,
            fadeInMs: 0,
            fadeOutMs: 0,
            overlay: null,
            text: null,
            host: { kind: "asset", assetId: "asset-1" },
          },
        ],
      },
    ],
  };
  const timelineDoc = { ...doc, episodes: [{ ...docEpisode, timeline }] } as DramaDocument;
  const timelineEpisode = timelineDoc.episodes[0] as DramaDocument["episodes"][number];
  stubProperty(window, "desktop", { projects: { drama: vi.fn() } } as unknown as DesktopAPI);
  const mounted = mountRenderer(
    createElement(DramaFinalArea, {
      doc: timelineDoc,
      episode: timelineEpisode,
      editor,
      projectHandle: "project",
      saved: () => undefined,
      studio: () => undefined,
      select: () => undefined,
    }),
  );
  const clip = mounted.container.querySelector<HTMLElement>(".df-clip");
  const select = mounted.container.querySelector<HTMLButtonElement>(".df-clip-select");
  const playhead = mounted.container.querySelector<HTMLInputElement>(
    'input[aria-label="播放位置"]',
  );
  if (!clip || !select || !playhead) throw new Error("缺少 Q/W 快捷键测试节点");
  const seek = (input: HTMLInputElement, ms: number) => {
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      if (!setter) throw new Error("缺少 range value setter");
      setter.call(input, String(ms));
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };
  const press = (key: string) =>
    act(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));

  act(() => select.click());
  const initialWidth = Number.parseFloat(clip.style.width);
  seek(playhead, 2000);
  press("q");
  expect(Number.parseFloat(clip.style.width)).toBeCloseTo(initialWidth * 0.8);

  const afterStartCut = clip.style.width;
  seek(playhead, 5700);
  press("q");
  expect(clip.style.width).toBe(afterStartCut);

  seek(playhead, 3000);
  press("w");
  expect(Number.parseFloat(clip.style.width)).toBeCloseTo(initialWidth * 0.2);

  const afterValidCuts = clip.style.width;
  seek(playhead, 500);
  press("q");
  press("w");
  expect(clip.style.width).toBe(afterValidCuts);

  const lockedTimeline: DramaTimeline = {
    ...timeline,
    tracks: timeline.tracks.map((track) => ({ ...track, locked: true })),
  };
  const lockedDoc = {
    ...doc,
    episodes: [{ ...docEpisode, timeline: lockedTimeline }],
  } as DramaDocument;
  const lockedEpisode = lockedDoc.episodes[0] as DramaDocument["episodes"][number];
  const lockedView = mountRenderer(
    createElement(DramaFinalArea, {
      doc: lockedDoc,
      episode: lockedEpisode,
      editor,
      projectHandle: "project",
      saved: () => undefined,
      studio: () => undefined,
      select: () => undefined,
    }),
  );
  const lockedClip = lockedView.container.querySelector<HTMLElement>(".df-clip");
  const lockedSelect = lockedView.container.querySelector<HTMLButtonElement>(".df-clip-select");
  const lockedPlayhead = lockedView.container.querySelector<HTMLInputElement>(
    'input[aria-label="播放位置"]',
  );
  if (!lockedClip || !lockedSelect || !lockedPlayhead) throw new Error("缺少锁定轨道 Q/W 测试节点");
  act(() => lockedSelect.click());
  act(() => {
    lockedPlayhead.value = "2000";
    lockedPlayhead.dispatchEvent(new Event("input", { bubbles: true }));
    lockedPlayhead.dispatchEvent(new Event("change", { bubbles: true }));
  });
  const originalWidth = lockedClip.style.width;
  act(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "q", bubbles: true })));
  act(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "w", bubbles: true })));
  expect(lockedClip.style.width).toBe(originalWidth);
});

it("卸载前通过短剧 flusher 立即保存防抖中的时间线修改", async () => {
  vi.useFakeTimers();
  localStorage.setItem("link-studio:drama-final-tour-v1", "seen");
  const timeline: DramaTimeline = {
    revision: 1,
    tracks: [
      {
        id: "overlay",
        kind: "overlay",
        name: "overlay",
        muted: false,
        hidden: false,
        locked: false,
        clips: [
          {
            id: "clip-1",
            type: "video",
            ref: "asset-1",
            startMs: 1000,
            inMs: 0,
            outMs: 2000,
            muted: false,
            volume: 100,
            fadeInMs: 0,
            fadeOutMs: 0,
            overlay: null,
            text: null,
            host: { kind: "asset", assetId: "asset-1" },
          },
        ],
      },
      {
        id: "main",
        kind: "main",
        name: "main",
        muted: false,
        hidden: false,
        locked: false,
        clips: [],
      },
    ],
  };
  const timelineDoc = { ...doc, episodes: [{ ...docEpisode, timeline }] } as DramaDocument;
  const timelineEpisode = timelineDoc.episodes[0] as DramaDocument["episodes"][number];
  const drama = vi.fn().mockResolvedValue({
    ok: true,
    requestId: "request",
    value: {
      ...timelineDoc,
      episodes: [{ ...timelineEpisode, timeline: { ...timeline, revision: 2 } }],
    },
  });
  stubProperty(window, "desktop", { projects: { drama } } as unknown as DesktopAPI);
  const writers = new Set<() => Promise<void>>();
  const mounted = mountRenderer(
    createElement(
      DramaFlushers.Provider,
      { value: writers },
      createElement(DramaFinalArea, {
        doc: timelineDoc,
        episode: timelineEpisode,
        editor,
        projectHandle: "project",
        saved: () => undefined,
        studio: () => undefined,
        select: () => undefined,
      }),
    ),
  );
  const clip = mounted.container.querySelector<HTMLElement>(".df-clip");
  const lane = mounted.container.querySelector<HTMLElement>('[data-track-id="overlay"]');
  if (!clip || !lane) throw new Error("缺少时间线测试节点");
  stubProperty(document, "elementFromPoint", () => lane);
  const pointer = (type: string, clientX: number) => {
    const event = new Event(type, { bubbles: true });
    Object.defineProperties(event, { clientX: { value: clientX }, clientY: { value: 20 } });
    return event;
  };
  act(() => clip.dispatchEvent(pointer("pointerdown", 100)));
  act(() => window.dispatchEvent(pointer("pointermove", 144)));
  act(() => window.dispatchEvent(pointer("pointerup", 144)));
  expect(drama).not.toHaveBeenCalled();
  await act(async () => {
    for (const flush of writers) await flush();
  });
  expect(drama).toHaveBeenCalledTimes(1);
  expect(drama.mock.calls[0]?.[0]?.saveTimeline?.timeline.tracks[0]?.clips[0]?.startMs).toBe(2000);
});

it("初次打开提供上手说明，并允许之后重新打开", () => {
  localStorage.removeItem("link-studio:drama-final-tour-v1");
  const mounted = view();
  expect(mounted.container.querySelector('[role="dialog"] h2')?.textContent).toBe("四步完成整集");
  mounted.click(mounted.container.querySelector(".df-tour button"));
  expect(mounted.container.querySelector('[role="dialog"]')).toBeNull();
  mounted.click(
    [...mounted.container.querySelectorAll(".df-topbar button")].find((button) =>
      button.textContent?.includes("快速上手"),
    ),
  );
  expect(mounted.container.querySelector('[role="dialog"] h2')?.textContent).toBe("四步完成整集");
});

it("成片工作台提供可调分栏、素材属性切换和导出入口", () => {
  localStorage.setItem("link-studio:drama-final-tour-v1", "seen");
  const mounted = view();
  expect(mounted.container.querySelectorAll("[role=separator]").length).toBeGreaterThan(0);
  expect(mounted.container.querySelector(".df-export-trigger")?.textContent).toContain("导出");
  expect(mounted.container.querySelector(".df-export")).toBeNull();
  expect(
    mounted.container.querySelector('.df-panel-tabs button[aria-pressed="true"]')?.textContent,
  ).toBe("素材");
  mounted.click(mounted.container.querySelector(".df-panel-tabs button:nth-child(2)"));
  expect(
    mounted.container.querySelector('.df-panel-tabs button[aria-pressed="true"]')?.textContent,
  ).toBe("属性");
});

it("导出入口打开规格和成片摘要面板", () => {
  localStorage.setItem("link-studio:drama-final-tour-v1", "seen");
  const timeline: DramaTimeline = {
    revision: 0,
    tracks: [
      {
        id: "main",
        kind: "main",
        name: "主画面",
        muted: false,
        hidden: false,
        locked: false,
        clips: [
          {
            id: "clip",
            type: "video",
            ref: "asset:video",
            startMs: 0,
            inMs: 0,
            outMs: 5000,
            muted: false,
            volume: 100,
            fadeInMs: 0,
            fadeOutMs: 0,
            overlay: null,
            text: null,
            host: { kind: "asset", assetId: "video" },
          },
        ],
      },
    ],
  };
  const episode = { ...docEpisode, timeline };
  const project = { ...doc, episodes: [episode] } as DramaDocument;
  const mounted = mountRenderer(
    createElement(DramaFinalArea, {
      doc: project,
      episode,
      editor,
      projectHandle: "project",
      saved: () => undefined,
      studio: () => undefined,
      select: () => undefined,
    }),
  );
  mounted.click(mounted.container.querySelector(".df-export-trigger"));
  expect(mounted.container.querySelector('[role="dialog"] h2')?.textContent).toBe("导出成片");
  expect(mounted.container.querySelectorAll(".df-export-dialog-spec select")).toHaveLength(2);
  expect(mounted.container.querySelector(".df-export-dialog-body")?.textContent).toContain("00:05");
});

it("片场采用变化后同步跟随片段，并允许撤销同步", async () => {
  vi.useFakeTimers();
  localStorage.setItem("link-studio:drama-final-tour-v1", "seen");
  const timeline: DramaTimeline = {
    revision: 1,
    tracks: [
      {
        id: "main",
        kind: "main",
        name: "main",
        muted: false,
        hidden: false,
        locked: false,
        clips: [
          {
            id: "segment-clip",
            type: "video",
            ref: "take:old-task",
            startMs: 0,
            inMs: 0,
            outMs: 1000,
            muted: false,
            volume: 100,
            fadeInMs: 0,
            fadeOutMs: 0,
            overlay: null,
            text: null,
            host: {
              kind: "segment",
              segmentId: "segment-1",
              taskId: "old-task",
              assetId: "old-asset",
              followChosen: true,
            },
          },
        ],
      },
    ],
  };
  const segment = {
    id: "segment-1",
    episode_no: 1,
    seq: 0,
    title: "镜头一",
    chosen_task_id: "old-task",
  };
  const timelineDoc = {
    ...doc,
    segments: [segment],
    episodes: [{ ...docEpisode, timeline }],
  } as unknown as DramaDocument;
  const nextDoc = {
    ...timelineDoc,
    revision: 2,
    segments: [{ ...segment, chosen_task_id: "new-task" }],
  } as unknown as DramaDocument;
  const asset = {
    assetId: "new-asset",
    kind: "video",
    availability: "ready",
    metadata: { durationMs: 2400 },
  };
  const nextEditor = {
    ...editor,
    assets: [asset],
    jobs: new Map([
      [
        "seg:segment-1",
        [
          {
            id: "new-task",
            status: "succeeded",
            outputs: [{ kind: "video", assetId: "new-asset" }],
          },
        ],
      ],
    ]),
  } as unknown as DramaAssetEditor;
  const drama = vi.fn().mockResolvedValue({
    ok: true,
    requestId: "request",
    value: nextDoc,
  });
  stubProperty(window, "desktop", {
    projects: {
      drama,
      getAssetPreview: vi.fn().mockResolvedValue({
        ok: true,
        requestId: "preview",
        value: { url: "data:video/mp4;base64," },
      }),
    },
  } as unknown as DesktopAPI);
  const initialEpisode = timelineDoc.episodes[0] as DramaDocument["episodes"][number];
  const nextEpisode = nextDoc.episodes[0] as DramaDocument["episodes"][number];
  const mounted = mountRenderer(
    createElement(DramaFinalArea, {
      doc: timelineDoc,
      episode: initialEpisode,
      editor: nextEditor,
      projectHandle: "project",
      saved: () => undefined,
      studio: () => undefined,
      select: () => undefined,
    }),
  );

  mounted.rerender(
    createElement(DramaFinalArea, {
      doc: nextDoc,
      episode: nextEpisode,
      editor: nextEditor,
      projectHandle: "project",
      saved: () => undefined,
      studio: () => undefined,
      select: () => undefined,
    }),
  );
  await mounted.flush();

  expect(mounted.container.textContent).toContain("片场采用已更新，已同步跟随片段");
  const undoSync = Array.from(mounted.container.querySelectorAll("button")).find(
    (button) => button.textContent === "撤销同步",
  );
  expect(undoSync).toBeTruthy();
  act(() => undoSync?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  expect(mounted.container.textContent).not.toContain("片场采用已更新，已同步跟随片段");
});

it("裁剪片段时按素材全长夹紧终点", async () => {
  vi.useFakeTimers();
  localStorage.setItem("link-studio:drama-final-tour-v1", "seen");
  const timeline: DramaTimeline = {
    revision: 1,
    tracks: [
      {
        id: "overlay",
        kind: "overlay",
        name: "overlay",
        muted: false,
        hidden: false,
        locked: false,
        clips: [
          {
            id: "clip-1",
            type: "video",
            ref: "asset:asset-1",
            startMs: 1000,
            inMs: 0,
            outMs: 2000,
            muted: false,
            volume: 100,
            fadeInMs: 0,
            fadeOutMs: 0,
            overlay: { x: 50, y: 50, scale: 100, opacity: 100 },
            text: null,
            host: { kind: "asset", assetId: "asset-1" },
          },
        ],
      },
    ],
  };
  const timelineDoc = { ...doc, episodes: [{ ...docEpisode, timeline }] } as DramaDocument;
  const timelineEpisode = timelineDoc.episodes[0] as DramaDocument["episodes"][number];
  const drama = vi.fn().mockResolvedValue({
    ok: true,
    requestId: "request",
    value: {
      ...timelineDoc,
      episodes: [{ ...timelineEpisode, timeline: { ...timeline, revision: 2 } }],
    },
  });
  stubProperty(window, "desktop", { projects: { drama } } as unknown as DesktopAPI);
  const nextEditor = {
    ...editor,
    assets: [
      {
        assetId: "asset-1",
        mediaType: "video",
        availability: "ready",
        metadata: { durationMs: 2500 },
      },
    ],
  } as unknown as DramaAssetEditor;
  const mounted = mountRenderer(
    createElement(DramaFinalArea, {
      doc: timelineDoc,
      episode: timelineEpisode,
      editor: nextEditor,
      projectHandle: "project",
      saved: () => undefined,
      studio: () => undefined,
      select: () => undefined,
    }),
  );
  const trim = mounted.container.querySelector<HTMLElement>('[data-trim="end"]');
  const clip = mounted.container.querySelector<HTMLElement>(".df-clip");
  if (!trim || !clip) throw new Error("缺少裁剪测试节点");
  const pointer = (type: string, clientX: number) => {
    const event = new Event(type, { bubbles: true });
    Object.defineProperties(event, { clientX: { value: clientX }, clientY: { value: 20 } });
    return event;
  };

  act(() => trim.dispatchEvent(pointer("pointerdown", 100)));
  act(() => window.dispatchEvent(pointer("pointermove", 400)));
  expect(clip.style.width).toBe("110px");
  act(() => window.dispatchEvent(pointer("pointerup", 400)));

  await advanceRendererTimers(420);
  await mounted.flush();
  expect(drama).toHaveBeenCalledTimes(1);
  const savedClip = drama.mock.calls[0]?.[0]?.saveTimeline?.timeline.tracks[0]?.clips[0];
  expect(savedClip?.outMs).toBe(2500);
});

it("播放头处已有字幕时不再叠加新字幕并给出提示", () => {
  localStorage.setItem("link-studio:drama-final-tour-v1", "seen");
  const mounted = view();
  const textButton = mounted.container.querySelector<HTMLButtonElement>(
    'button[aria-label="文字"]',
  );
  if (!textButton) throw new Error("缺少添加文字按钮");
  mounted.click(textButton);
  expect(mounted.container.querySelectorAll(".df-clip")).toHaveLength(1);
  mounted.click(textButton);
  expect(mounted.container.querySelectorAll(".df-clip")).toHaveLength(1);
  expect(mounted.container.textContent).toContain("播放头处已有字幕，请换一个位置");
});
