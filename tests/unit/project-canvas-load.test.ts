import { expect, it } from "vitest";
import { createProjectCanvasLoadEpoch } from "../../src/renderer/workspace/project-canvas-load";

it("项目 A→B 时 A 迟到的 getCanvas 结果不再应用", async () => {
  const epoch = createProjectCanvasLoadEpoch();
  const applied: string[] = [];
  let resolveA!: (value: string) => void;
  const a = new Promise<string>((resolve) => {
    resolveA = resolve;
  });
  const aEpoch = epoch.begin("project-a");
  const bEpoch = epoch.begin("project-b");

  const applyA = a.then((value) => {
    if (epoch.isCurrent(aEpoch)) applied.push(value);
  });
  if (epoch.isCurrent(bEpoch)) applied.push("B canvas");
  resolveA("A canvas");
  await applyA;

  expect(applied).toEqual(["B canvas"]);
});

it("项目 A→B→A 时第一次 A 的迟到 getCanvas 结果不再应用", async () => {
  const epoch = createProjectCanvasLoadEpoch();
  const applied: string[] = [];
  let resolveFirstA!: (value: string) => void;
  const firstA = new Promise<string>((resolve) => {
    resolveFirstA = resolve;
  });
  const firstAEpoch = epoch.begin("project-a");
  epoch.begin("project-b");
  const latestAEpoch = epoch.begin("project-a");

  const applyOldA = firstA.then((value) => {
    if (epoch.isCurrent(firstAEpoch)) applied.push(value);
  });
  if (epoch.isCurrent(latestAEpoch)) applied.push("latest A canvas");
  resolveFirstA("old A canvas");
  await applyOldA;

  expect(applied).toEqual(["latest A canvas"]);
});

it("当前 load token 同时绑定 epoch 与 projectHandle", () => {
  const epoch = createProjectCanvasLoadEpoch();
  const a = epoch.begin("project-a");
  const b = epoch.begin("project-b");

  expect(epoch.current()).toEqual(b);
  expect(epoch.isCurrent(a)).toBe(false);
  expect(epoch.isCurrent(b)).toBe(true);
  expect(epoch.isCurrent({ ...b, projectHandle: "project-a" })).toBe(false);
});

it("isCurrent 只接受当前 load 返回的 token 本身", () => {
  const epoch = createProjectCanvasLoadEpoch();
  const token = epoch.begin("project-a");

  expect(epoch.isCurrent(token)).toBe(true);
  expect(epoch.isCurrent({ ...token })).toBe(false);
  expect(epoch.isCurrent(null)).toBe(false);
});

it("isCurrentSession 拒绝同一项目旧 load epoch 的 session token", () => {
  const epoch = createProjectCanvasLoadEpoch();
  const sessionA = { projectHandle: "project-a" };
  const oldToken = epoch.begin("project-a");
  expect(epoch.isCurrentSession(oldToken, sessionA)).toBe(true);

  const newToken = epoch.begin("project-a");
  expect(epoch.isCurrentSession(oldToken, sessionA)).toBe(false);
  expect(epoch.isCurrentSession(newToken, sessionA)).toBe(true);
  expect(epoch.isCurrentSession(newToken, { projectHandle: "project-b" })).toBe(false);
  expect(epoch.isCurrentSession(null, sessionA)).toBe(false);
  expect(epoch.isCurrentSession(newToken, null)).toBe(false);
});
