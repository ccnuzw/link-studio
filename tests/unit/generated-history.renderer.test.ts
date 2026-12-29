// @vitest-environment jsdom
import type { CreativeData, GenerationJob, ProjectCanvasView } from "@link-studio/core";
import { act, createElement, useState } from "react";
import { describe, expect, it } from "vitest";
import { useCanvasHistory } from "../../src/renderer/workspace/use-canvas-history";
import { mountRenderer } from "./renderer-test";

const createdAt = "2026-12-29T00:00:00.000Z";
const previousOutput = {
  id: "previous:0",
  kind: "text" as const,
  text: "旧稿",
  model: "fixture",
  createdAt,
};
const original: CreativeData = {
  kind: "script",
  label: "脚本",
  text: "旧稿",
  textStatus: "done",
  outputs: [previousOutput],
  activeOutputId: previousOutput.id,
};

function canvas(data: CreativeData): ProjectCanvasView {
  return {
    nodes: [{ id: "script", type: "creative", position: { x: 0, y: 0 }, data }],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

function staged(data: CreativeData): CreativeData {
  const { activeOutputId: _activeOutputId, ...rest } = data;
  return { ...rest, text: "", textStatus: "idle" };
}

function job(
  status: GenerationJob["status"],
  outputs: GenerationJob["outputs"] = [],
): GenerationJob {
  return {
    id: "job",
    nodeId: "script",
    providerId: "provider",
    providerRevision: 1,
    providerLabel: "provider",
    model: "fixture",
    kind: "text",
    status,
    progress: status === "succeeded" ? 100 : 0,
    outputs,
    createdAt,
    updatedAt: createdAt,
    error: status === "failed" ? "生成失败" : undefined,
    canCancelRemote: false,
    canRecheck: false,
  };
}

let control:
  | {
      canUndo: boolean;
      canRedo: boolean;
      edit: (next: ProjectCanvasView) => void;
      sync: (next: ProjectCanvasView, jobs: GenerationJob[]) => void;
      restore: (direction: "undo" | "redo") => void;
    }
  | undefined;

function Harness({ initial, jobs }: { initial: ProjectCanvasView; jobs: GenerationJob[] }) {
  const [current, setCurrent] = useState(initial);
  const history = useCanvasHistory(current, (next) => setCurrent(next), false, jobs);
  control = {
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    edit: setCurrent,
    sync: (next, nextJobs) => {
      history.syncGenerated(next, nextJobs);
      setCurrent(next);
    },
    restore: history.restore,
  };
  return null;
}

function mount() {
  control = undefined;
  const view = mountRenderer(createElement(Harness, { initial: canvas(original), jobs: [] }));
  return {
    view,
    // 先做一次人工改稿，确保撤销栈里有可保留的步骤。
    edit() {
      const edited = { ...original, text: "人工改稿" };
      act(() => control?.edit(canvas(edited)));
      expect(control?.canUndo).toBe(true);
      return edited;
    },
    apply(next: ProjectCanvasView, jobs: GenerationJob[]) {
      view.rerender(createElement(Harness, { initial: canvas(original), jobs }));
      act(() => control?.sync(next, jobs));
    },
  };
}

describe("生成同步保留画布撤销栈", () => {
  it.each(["cancelled", "outcome_unknown"] as const)(
    "文本任务 %s 恢复提交前正文时不清空撤销栈",
    (status) => {
      const { edit, apply } = mount();
      const edited = edit();
      const running = job("running");
      apply(canvas(staged(edited)), [running]);
      expect(control?.canUndo).toBe(true);

      const terminal = job(status);
      apply(canvas(edited), [terminal]);
      expect(control?.canUndo).toBe(true);
      expect(control?.canRedo).toBe(false);

      act(() => control?.restore("undo"));
      expect(control?.canUndo).toBe(false);
      expect(control?.canRedo).toBe(true);
    },
  );

  it("文本任务失败与成功回填都不清空撤销栈", () => {
    const { edit, apply } = mount();
    const edited = edit();
    apply(canvas(staged(edited)), [job("running")]);
    apply(canvas({ ...staged(edited), textStatus: "error", textError: "生成失败" }), [
      job("failed"),
    ]);
    expect(control?.canUndo).toBe(true);

    const output = { kind: "text" as const, text: "新稿" };
    const historyOutput = {
      id: "job:0",
      kind: "text" as const,
      text: output.text,
      model: "fixture",
      createdAt,
    };
    apply(
      canvas({
        ...staged(edited),
        text: output.text,
        textStatus: "done",
        outputs: [previousOutput, historyOutput],
        activeOutputId: historyOutput.id,
      }),
      [job("succeeded", [output])],
    );
    expect(control?.canUndo).toBe(true);
  });

  it("与生成任务无关的节点变化仍会重置撤销栈", () => {
    const { edit, apply } = mount();
    const edited = edit();
    apply(canvas(staged(edited)), [job("running")]);
    apply(canvas({ ...edited, label: "新标题" }), [job("cancelled")]);
    expect(control?.canUndo).toBe(false);
  });
});
