import type { CreativeData, GenerationJob, ProjectCanvasView } from "@link-studio/core";
import { describe, expect, it } from "vitest";
import { generatedHistoryUpdate } from "../../src/renderer/workspace/generated-history";

const createdAt = "2026-12-29T00:00:00.000Z";
const previousOutput = {
  id: "previous:0",
  kind: "text" as const,
  text: "旧稿",
  model: "fixture",
  createdAt,
};
const script = {
  id: "script",
  type: "creative" as const,
  position: { x: 0, y: 0 },
  data: {
    kind: "script" as const,
    label: "脚本",
    text: "旧稿",
    textStatus: "error" as const,
    textError: "旧错误",
    textFailureTask: { id: "previous", reference: "previous-task" },
    outputs: [previousOutput],
    activeOutputId: previousOutput.id,
  },
};
const canvas: ProjectCanvasView = {
  nodes: [script],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
};

function job(
  status: GenerationJob["status"],
  outputs: GenerationJob["outputs"] = [],
  extra: Partial<GenerationJob> = {},
): GenerationJob {
  return {
    id: "job",
    nodeId: script.id,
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
    ...extra,
  };
}

function staged(data: CreativeData): CreativeData {
  const {
    textError: _textError,
    textFailureTask: _textFailureTask,
    activeOutputId: _activeOutputId,
    ...rest
  } = data;
  return { ...rest, text: "", textStatus: "idle" };
}

function withData(data: CreativeData): ProjectCanvasView {
  return { ...canvas, nodes: [{ ...script, data }] };
}

describe("生成同步不会切断画布撤销历史", () => {
  it("接受文本任务提交时的正文清空和状态重置", () => {
    expect(generatedHistoryUpdate(canvas, withData(staged(script.data)), [job("running")])).toEqual(
      new Map(),
    );
  });

  it.each(["cancelled", "outcome_unknown"] as const)(
    "接受文本任务 %s 后恢复提交前正文和采用版本",
    (status) => {
      expect(generatedHistoryUpdate(withData(staged(script.data)), canvas, [job(status)])).toEqual(
        new Map(),
      );
    },
  );

  it("接受文本任务失败回填，即使中间提交态未被 renderer 观察到", () => {
    const { activeOutputId: _activeOutputId, ...rest } = script.data;
    const data: CreativeData = {
      ...rest,
      text: "",
      textStatus: "error",
      textError: "生成失败",
      textFailureTask: { id: "job", reference: "remote-task" },
    };

    expect(generatedHistoryUpdate(canvas, withData(data), [job("failed")])).toEqual(new Map());
  });

  it("文本任务失败且没有远端任务时清除旧的失败任务引用", () => {
    const {
      activeOutputId: _activeOutputId,
      textFailureTask: _textFailureTask,
      ...rest
    } = script.data;
    const data: CreativeData = {
      ...rest,
      text: "",
      textStatus: "error",
      textError: "生成失败",
    };

    expect(generatedHistoryUpdate(canvas, withData(data), [job("failed")])).toEqual(new Map());
  });

  it("接受文本任务失败回填，即使 renderer 已观察到提交态", () => {
    const data: CreativeData = {
      ...staged(script.data),
      textStatus: "error",
      textError: "生成失败",
    };

    expect(
      generatedHistoryUpdate(withData(staged(script.data)), withData(data), [job("failed")]),
    ).toEqual(new Map());
  });

  it("接受文本任务成功回填，即使 renderer 已观察到提交态", () => {
    const output = { kind: "text" as const, text: "新稿" };
    const historyOutput = {
      id: "job:0",
      kind: "text" as const,
      text: output.text,
      model: "fixture",
      createdAt,
    };
    const data: CreativeData = {
      ...staged(script.data),
      text: output.text,
      textStatus: "done",
      outputs: [previousOutput, historyOutput],
      activeOutputId: historyOutput.id,
    };

    expect(
      generatedHistoryUpdate(withData(staged(script.data)), withData(data), [
        job("succeeded", [output]),
      ]),
    ).toEqual(
      new Map([
        [
          script.id,
          {
            current: [previousOutput.id, historyOutput.id],
            added: new Set([historyOutput.id]),
          },
        ],
      ]),
    );
  });

  it("接受文本任务成功回填并登记新增生成版本", () => {
    const output = { kind: "text" as const, text: "新稿" };
    const historyOutput = {
      id: "job:0",
      kind: "text" as const,
      text: output.text,
      model: "fixture",
      createdAt,
    };
    const { textError: _textError, textFailureTask: _textFailureTask, ...rest } = script.data;
    const data: CreativeData = {
      ...rest,
      text: output.text,
      textStatus: "done",
      outputs: [previousOutput, historyOutput],
      activeOutputId: historyOutput.id,
    };

    expect(generatedHistoryUpdate(canvas, withData(data), [job("succeeded", [output])])).toEqual(
      new Map([
        [
          script.id,
          {
            current: [previousOutput.id, historyOutput.id],
            added: new Set([historyOutput.id]),
          },
        ],
      ]),
    );
  });

  it("文本终态回填只接受普通脚本节点的正文变化", () => {
    const board: CreativeData = {
      ...script.data,
      storyboard: [
        { id: "shot", scene: "", shot: "", camera: "", action: "", dialogue: "", duration: 1 },
      ],
    };
    const directed: CreativeData = {
      ...script.data,
      director: { version: 1 } as unknown as CreativeData["director"],
    };
    for (const data of [
      { ...script.data, kind: "image" as const },
      { ...script.data, uploaded: true as const },
      board,
      directed,
    ] as CreativeData[]) {
      expect(
        generatedHistoryUpdate(withData(staged(data)), withData(data), [job("cancelled")]),
      ).toBeNull();
    }
  });

  it("不把带 purpose 或属于其他节点的文本任务当作节点正文生成", () => {
    expect(
      generatedHistoryUpdate(withData(staged(script.data)), canvas, [
        job("cancelled", [], { purpose: "storyboard-split" }),
      ]),
    ).toBeNull();
    expect(
      generatedHistoryUpdate(withData(staged(script.data)), canvas, [
        job("cancelled", [], { nodeId: "other" }),
      ]),
    ).toBeNull();
  });

  it("仍拒绝与生成状态无关的正文改写", () => {
    expect(
      generatedHistoryUpdate(canvas, withData({ ...script.data, text: "人工改稿" }), [
        job("running"),
      ]),
    ).toBeNull();
  });
});
