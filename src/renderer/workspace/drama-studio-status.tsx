import type { AppLocale, DramaDocument } from "@link-studio/core";
import {
  CircleAlert,
  CircleCheck,
  Clock3,
  FileText,
  ListTodo,
  LoaderCircle,
  RotateCw,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import type { ReactNode } from "react";
import { getLocale, t, useLocale } from "../i18n";
import "./drama-studio-status.css";

type Job = NonNullable<DramaDocument["jobs"]>[number];

const stepKeys: Record<Job["step"], Parameters<typeof t>[0]> = {
  breakdown: "dramaInternal.status.stepBreakdown",
  asset_prompts: "dramaInternal.status.stepAssetPrompts",
  scripts: "dramaInternal.status.stepScripts",
  storyboard: "dramaInternal.status.stepStoryboard",
  compose: "dramaInternal.status.stepCompose",
};

const statusKeys: Record<Job["status"], Parameters<typeof t>[0]> = {
  queued: "dramaInternal.status.queued",
  running: "dramaInternal.status.running",
  succeeded: "dramaInternal.status.succeeded",
  failed: "dramaInternal.status.failed",
  canceled: "dramaInternal.status.canceled",
};

export function localizedDramaBusyReason(doc: DramaDocument, locale: AppLocale = getLocale()) {
  const job = doc.jobs?.find((entry) => entry.status === "queued" || entry.status === "running");
  if (!job) return "";
  const name = t(
    job.step === "asset_prompts" ? "dramaInternal.busy.assetPrompts" : stepKeys[job.step],
    locale,
  );
  const scope =
    job.step === "asset_prompts" || !job.episodes.length
      ? ""
      : job.episodes.length === 1 && job.step !== "scripts"
        ? t("dramaInternal.busy.singleEpisode", locale).replace("{no}", String(job.episodes[0]))
        : t("dramaInternal.busy.episodeCount", locale).replace(
            "{count}",
            String(job.episodes.length),
          );
  return t("dramaInternal.busy.reason", locale).replace("{name}", name).replace("{scope}", scope);
}

export function localizedPlanningPauseReason(
  reason: string | undefined,
  locale: AppLocale = getLocale(),
) {
  switch (reason) {
    case "用户暂停":
      return t("dramaInternal.reading.pausedByUser", locale);
    case "自定义提示词或技能导致输出不合格（plan）":
      return t("dramaInternal.reading.customPromptFailure", locale);
    case "完整提示词超过模型上下文预算":
      return t("dramaInternal.reading.promptContextLimit", locale);
    case "模型任务失败，请检查模型后重试":
      return t("dramaInternal.reading.modelTaskFailed", locale);
    case "研读提示词超过输入预算，请在项目设置中选择上下文更大的模型":
      return t("dramaInternal.reading.promptBudgetTooSmall", locale);
    case "这个模型的上下文太小，放不下提示词，请换上下文更大的模型":
      return t("dramaInternal.reading.modelContextTooSmall", locale);
    case "本集原文超过模型上下文":
      return t("dramaInternal.reading.episodeContextTooLarge", locale);
    default: {
      const unit = /^「(.+)」的完整内容超过输入预算，请在项目设置中选择上下文更大的模型$/u.exec(
        reason ?? "",
      );
      if (unit)
        return t("dramaInternal.reading.sourceUnitOverBudget", locale).replace(
          "{title}",
          () => unit[1] ?? "",
        );
      const size =
        /^「(.+)」约 (\d+) 字，超过这个模型一次能读的 (\d+) 字，请换上下文更大的模型$/u.exec(
          reason ?? "",
        );
      if (size)
        return t("dramaInternal.reading.sourceUnitTooLarge", locale)
          .replace("{title}", () => size[1] ?? "")
          .replace("{chars}", size[2] ?? "")
          .replace("{budget}", size[3] ?? "");
      const code = /^模型任务失败 · ([\s\S]+)$/u.exec(reason ?? "")?.[1];
      return code
        ? t("dramaInternal.reading.modelTaskError", locale).replace("{code}", () => code)
        : t("dramaInternal.reading.unknownPauseReason", locale);
    }
  }
}

function statusIcon(status: Job["status"]) {
  if (status === "running") return <LoaderCircle className="drama-status-spin" size={16} />;
  if (status === "queued") return <Clock3 size={16} />;
  if (status === "succeeded") return <CircleCheck size={16} />;
  if (status === "failed") return <CircleAlert size={16} />;
  return <XCircle size={16} />;
}

export function DramaWorkspaceState({
  kind,
  title,
  description,
  action,
}: {
  kind: "loading" | "error";
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <section className="drama-workspace-state" data-kind={kind} aria-live="polite">
      <span className="drama-workspace-state-icon">
        {kind === "loading" ? (
          <LoaderCircle className="drama-status-spin" size={22} />
        ) : (
          <TriangleAlert size={22} />
        )}
      </span>
      <strong>{title}</strong>
      {description && <p>{description}</p>}
      {action && (
        <button type="button" onClick={action.onClick}>
          <RotateCw size={14} />
          {action.label}
        </button>
      )}
    </section>
  );
}

export function DramaEmptyState({
  icon = <FileText size={24} />,
  title,
  description,
  action,
  compact = false,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
  compact?: boolean;
}) {
  return (
    <section className="drama-empty-state" data-compact={compact || undefined}>
      <span className="drama-empty-state-icon">{icon}</span>
      <strong>{title}</strong>
      {description && <p>{description}</p>}
      {action && (
        <button type="button" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </section>
  );
}

export function DramaNotice({
  tone = "info",
  compact = false,
  children,
}: {
  tone?: "info" | "success" | "warning" | "error";
  compact?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className="drama-notice"
      data-compact={compact || undefined}
      data-tone={tone}
      role={tone === "error" ? "alert" : "status"}
    >
      {tone === "error" ? <CircleAlert size={15} /> : <ListTodo size={15} />}
      <span>{children}</span>
    </div>
  );
}

export function DramaTaskStatusStack({ jobs }: { jobs: readonly Job[] }) {
  const locale = useLocale();
  return (
    <section
      className="drama-task-status-stack"
      aria-label={t("dramaInternal.status.tasksLabel", locale)}
      aria-live="polite"
    >
      <header>
        <span className="drama-task-status-title">
          <ListTodo size={15} />
          {t("dramaInternal.status.progress", locale)}
        </span>
        <small>
          {t("dramaInternal.status.taskCount", locale).replace("{count}", String(jobs.length))}
        </small>
      </header>
      <div>
        {jobs.map((job) => (
          <article className="drama-task-status" data-status={job.status} key={job.id}>
            <span className="drama-task-status-icon">{statusIcon(job.status)}</span>
            <div className="drama-task-status-copy">
              <strong>{t(stepKeys[job.step], locale)}</strong>
              <span>
                {t(statusKeys[job.status], locale)}
                {job.error_message ? ` · ${job.error_message}` : ""}
              </span>
            </div>
            {job.status === "running" && typeof job.progress === "number" && <b>{job.progress}%</b>}
          </article>
        ))}
      </div>
    </section>
  );
}
