import { randomUUID } from "node:crypto";
import { parentPort, workerData } from "node:worker_threads";
import { CodemodeSandbox } from "@earendil-works/pi-codemode";
import { Value } from "@sinclair/typebox/value";
import { feedbackValue } from "../../link-studio-core/src/agent-feedback.ts";
import { isAgentBudget } from "../../link-studio-core/src/agent-generation-quote.ts";
import { canvasNoticeKind } from "../../link-studio-core/src/agent-notice.ts";
import type { AttachmentCheck } from "../runtime-core/src/attachments.ts";
import { AgentError } from "../runtime-core/src/engine/errors.ts";
import type { ApprovalDecision } from "../runtime-core/src/platform-client.ts";
import { LocalAgentRuntime, type RuntimeOptions } from "./runtime.ts";
import { type AgentScope, LocalAgentError } from "./targets.ts";

function canvasBudget(scope: AgentScope, value: unknown) {
  if (value === undefined) return 0;
  if (scope.kind !== "canvas") throw new LocalAgentError("AGENT_SCOPE_DENIED");
  if (!isAgentBudget(value)) throw new LocalAgentError("AGENT_ARGUMENT_INVALID");
  return value;
}

const port = parentPort;
if (!port) throw new Error("Agent runtime requires a Worker");
let runtime: LocalAgentRuntime;
const settingsCalls = new Map<
  string,
  {
    resolve: (result: unknown) => void;
    reject: (reason: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }
>();

function settings(command: string, args: unknown) {
  const settingsId = randomUUID();
  return new Promise<unknown>((resolve, reject) => {
    const timer = setTimeout(
      () => {
        settingsCalls.delete(settingsId);
        reject(new LocalAgentError("SETTINGS_ACTION_TIMEOUT"));
      },
      command === "approvedTest" ? 120000 : 12000,
    );
    settingsCalls.set(settingsId, { resolve, reject, timer });
    port?.postMessage({ settingsId, command, args });
  });
}

async function initialize() {
  const options = workerData as RuntimeOptions & {
    crashAfterEffect?: boolean;
    desktopSettings?: boolean;
  };
  runtime = await LocalAgentRuntime.open({
    ...options,
    settings: options.desktopSettings ? settings : undefined,
    onEvent: (event) => {
      port?.postMessage({ event });
      const kind = canvasNoticeKind(event.type, event.payload);
      if (!runtime || !options.desktopSettings || !kind || event.userId !== "1") return;
      let target: string;
      try {
        target = runtime.targets.assertContext(event.sessionId, event.canvasId);
      } catch {
        return;
      }
      if (target.startsWith("canvas:"))
        port?.postMessage({ notice: { project: target.slice(7), kind } });
    },
    onEffectCommitted: () => {
      if (options.crashAfterEffect) process.exit(73);
    },
  });
  port?.postMessage({ ready: true });
}

async function dispatch(command: string, args: Record<string, unknown>) {
  const scope = args.scope as AgentScope;
  const sessionId = String(args.sessionId);
  switch (command) {
    case "recoverCanvas":
      return runtime.recoverCanvas(scope, settings);
    case "closeCanvas":
      return runtime.closeCanvas(scope);
    case "create":
      return runtime.createSession(scope);
    case "start":
      return runtime.start(
        scope,
        sessionId,
        String(args.message),
        typeof args.modelKey === "string" ? args.modelKey : undefined,
        args.pageContext,
        Array.isArray(args.selection) ? (args.selection as string[]) : undefined,
        Array.isArray(args.attachments) ? (args.attachments as AttachmentCheck[]) : undefined,
        args.allowWebResearch === true,
        canvasBudget(scope, args.budgetCredits),
        args.replyLocale === "en-US" ? "en-US" : "zh-CN",
      );
    case "sessions":
      return runtime.sessions(scope);
    case "renameSession":
      return runtime.renameSession(scope, sessionId, args.title);
    case "removeSession":
      return runtime.removeSession(scope, sessionId);
    case "cancelWatches":
      return runtime.cancelWatches(scope, sessionId);
    case "page":
      return runtime.page(
        scope,
        sessionId,
        Number(args.after),
        typeof args.before === "number" ? args.before : undefined,
      );
    case "state":
      return runtime.state(scope, sessionId);
    case "diagnostics":
      return runtime.diagnostics(scope, sessionId, String(args.runId));
    case "feedback":
      if (!Value.Check(feedbackValue, args.value))
        throw new LocalAgentError("AGENT_ARGUMENT_INVALID");
      return runtime.feedback(scope, sessionId, String(args.runId), args.value);
    case "idle":
      await runtime.engine.idle();
      return null;
    case "canvasAnswer":
    case "decide": {
      const approval = runtime.store.getApproval("1", String(args.approvalId));
      if (args.sessionId && approval.sessionId !== sessionId)
        throw new LocalAgentError("AGENT_SCOPE_DENIED");
      const projectScope = scope.kind === "canvas" || scope.kind === "drama";
      if (projectScope && (command === "canvasAnswer") !== (approval.kind === "ask"))
        throw new LocalAgentError("AGENT_APPROVAL_STALE");
      if (command === "canvasAnswer" && !projectScope)
        throw new LocalAgentError("AGENT_SCOPE_DENIED");
      const decision = args.decision as ApprovalDecision;
      canvasBudget(scope, decision.add_budget);
      return runtime.decide(scope, String(args.approvalId), decision);
    }
    case "pendingApproval": {
      runtime.targets.assertSession(sessionId, scope);
      const approval = runtime.store.getApproval("1", String(args.approvalId));
      const run = runtime.store.getRun("1", approval.runId);
      if (
        approval.sessionId !== sessionId ||
        approval.status !== "pending" ||
        approval.expiresAt <= Date.now() ||
        run.status !== (approval.kind === "ask" ? "waiting_input" : "waiting_approval")
      )
        throw new LocalAgentError("AGENT_APPROVAL_STALE");
      return { kind: approval.kind, payload: approval.payload };
    }
    case "approvals": {
      runtime.targets.assertSession(sessionId, scope);
      const run = runtime.store.getRun("1", String(args.runId));
      if (run.sessionId !== sessionId) throw new LocalAgentError("AGENT_SCOPE_DENIED");
      return runtime.store.listApprovals(run.id);
    }
    case "interject": {
      return runtime.interject(
        scope,
        sessionId,
        String(args.runId),
        String(args.message),
        (args.attachmentAssetIds ?? []) as string[],
        settings,
      );
    }
    case "cancel": {
      runtime.targets.assertSession(sessionId, scope);
      const run = runtime.store.getRun("1", String(args.runId));
      if (run.sessionId !== sessionId) throw new LocalAgentError("AGENT_SCOPE_DENIED");
      return runtime.engine.cancel("1", run.id);
    }
    case "canvasUndo": {
      runtime.targets.assertSession(sessionId, scope);
      if (scope.kind !== "canvas") throw new LocalAgentError("AGENT_SCOPE_DENIED");
      const run = runtime.store.getRun("1", String(args.runId));
      if (run.sessionId !== sessionId) throw new LocalAgentError("AGENT_SCOPE_DENIED");
      return settings("canvas:undo", { project: scope.projectId, runId: run.id });
    }
    case "resume": {
      runtime.targets.assertSession(sessionId, scope);
      const run = runtime.store.getRun("1", String(args.runId));
      if (run.sessionId !== sessionId) throw new LocalAgentError("AGENT_SCOPE_DENIED");
      if (
        scope.kind === "settings" &&
        (workerData as { desktopSettings?: boolean }).desktopSettings
      )
        await settings("model", { key: runtime.store.getSession("1", sessionId).modelKey });
      return runtime.engine.resume("1", run.id, canvasBudget(scope, args.addBudget));
    }
    case "sandbox": {
      const sandbox = new CodemodeSandbox({ timeoutMs: 500, memoryLimitBytes: 16 * 1024 * 1024 });
      try {
        return await sandbox.execute(String(args.code));
      } finally {
        await sandbox.close();
      }
    }
    case "close":
      await runtime.close();
      return null;
    default:
      throw new LocalAgentError("AGENT_COMMAND_INVALID");
  }
}

port.on(
  "message",
  async (message: {
    id: string;
    command: string;
    args: Record<string, unknown>;
    settingsId?: string;
    error?: string;
    result?: unknown;
  }) => {
    if (message.settingsId) {
      const call = settingsCalls.get(message.settingsId);
      if (!call) return;
      settingsCalls.delete(message.settingsId);
      clearTimeout(call.timer);
      if (message.error) call.reject(new LocalAgentError(message.error));
      else call.resolve(message.result);
      return;
    }
    try {
      const result = await dispatch(message.command, message.args);
      port.postMessage({ id: message.id, result });
      if (message.command === "close") port.close();
    } catch (error) {
      const codes: Record<number, string> = {
        60001: "AGENT_RUN_BUSY",
        60002: "AGENT_MODEL_UNAVAILABLE",
        60003: "AGENT_RUN_STATE_INVALID",
        60004: "AGENT_APPROVAL_STALE",
        60008: "AGENT_OVER_BUDGET",
        60011: "AGENT_SCOPE_DENIED",
        60012: "AGENT_SCOPE_DENIED",
        60013: "AGENT_APPROVAL_STALE",
      };
      port.postMessage({
        id: message.id,
        error:
          error instanceof LocalAgentError
            ? error.code
            : error instanceof AgentError
              ? (codes[error.code] ?? "AGENT_RUNTIME_FAILED")
              : "AGENT_RUNTIME_FAILED",
      });
    }
  },
);
initialize().catch(() => {
  port.postMessage({ error: "AGENT_INITIALIZATION_FAILED" });
  port.close();
});
