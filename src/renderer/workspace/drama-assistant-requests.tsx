import type { DramaDocument, DramaJobRecord, SettingsApproval } from "@link-studio/core";
import { Clapperboard, GitPullRequest } from "lucide-react";
import { useId, useState } from "react";
import { focusOnMount } from "../focus-on-mount";
import { t, useLocale } from "../i18n";
import { settingsError } from "../settings/settings-page";
import {
  AssistantRequestReceipt,
  CanvasRequestDetails,
  RequestHeading,
} from "./canvas-request-cards";
import { dramaJobFeedback } from "./drama-job-feedback";
import { episodeScope } from "./drama-task-recovery";
import type { Stage } from "./drama-workspace-nav";

const steps = {
  scripts: ["scripts", "script"],
  breakdown: ["breakdown", "assets"],
  asset_prompts: ["assetPrompts", "assets"],
  storyboard: ["storyboard", "studio"],
  compose: ["compose", "final"],
} as const;

export function DramaAssistantRequest({
  approval,
  busy,
  decide,
}: {
  approval: SettingsApproval;
  busy: boolean;
  decide: (approved: boolean, answer?: string) => void;
}) {
  const locale = useLocale();
  const id = useId();
  const [explanation, setExplanation] = useState<string>();
  const payload = approval.payload as {
    title: string;
    reason?: string;
    args?: DramaJobRecord["request"];
    episodes?: number[];
    before?: Record<string, string | number> | string;
    after?: Record<string, string | number> | string;
    estimate?: number;
  };
  const job = approval.kind === "drama_run_job" ? payload.args : undefined;
  const before = typeof payload.before === "object" ? payload.before : {};
  const after = typeof payload.after === "object" ? payload.after : undefined;
  return (
    <section className="canvas-request-card" aria-labelledby={id}>
      <RequestHeading
        id={id}
        icon={job ? Clapperboard : GitPullRequest}
        title={payload.title}
        meta={t("dramaInternal.assistantRequest.needsConfirmation", locale)}
      />
      {payload.reason && <p className="canvas-request-copy">{payload.reason}</p>}
      {job && (
        <p className="canvas-request-copy">
          {[
            episodeScope(payload.episodes ?? job.episodes),
            t("dramaInternal.assistantRequest.estimatedCredits", locale).replace(
              "{credits}",
              String(payload.estimate ?? 0),
            ),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      {job && (job.ratio || job.max_seconds || job.max_audios !== undefined) ? (
        <CanvasRequestDetails label={t("dramaInternal.assistantRequest.viewDetails", locale)}>
          {job.ratio && (
            <p>{t("dramaInternal.assistantRequest.ratio", locale).replace("{ratio}", job.ratio)}</p>
          )}
          {job.max_seconds && (
            <p>
              {t("dramaInternal.assistantRequest.maxSeconds", locale).replace(
                "{seconds}",
                String(job.max_seconds),
              )}
            </p>
          )}
          {job.max_audios !== undefined && (
            <p>
              {t("dramaInternal.assistantRequest.maxAudios", locale).replace(
                "{count}",
                String(job.max_audios),
              )}
            </p>
          )}
        </CanvasRequestDetails>
      ) : after ? (
        <ul className="canvas-request-list canvas-request-operations">
          {Object.entries(after).map(([field, value]) => (
            <li key={field}>
              <strong>
                {field === "title"
                  ? t("dramaInternal.assistantRequest.fieldTitle", locale)
                  : field === "script_md"
                    ? t("dramaInternal.assistantRequest.fieldScript", locale)
                    : field === "synopsis"
                      ? t("dramaInternal.assistantRequest.fieldSynopsis", locale)
                      : field === "outline_md"
                        ? t("dramaInternal.assistantRequest.fieldOutline", locale)
                        : field === "characters_md"
                          ? t("dramaInternal.assistantRequest.fieldCharacters", locale)
                          : field === "prompt"
                            ? t("dramaInternal.assistantRequest.fieldPrompt", locale)
                            : field === "seconds"
                              ? t("dramaInternal.assistantRequest.fieldSeconds", locale)
                              : field}
              </strong>
              <del className="canvas-request-copy">
                {before[field] || t("dramaInternal.assistantRequest.empty", locale)}
              </del>
              <ins className="canvas-request-copy">
                {value || t("dramaInternal.assistantRequest.empty", locale)}
              </ins>
            </li>
          ))}
        </ul>
      ) : null}
      {explanation !== undefined && (
        <input
          aria-label={t("dramaInternal.assistantRequest.rejectionExplanation", locale)}
          ref={focusOnMount}
          maxLength={2000}
          value={explanation}
          placeholder={t("dramaInternal.assistantRequest.rejectionPlaceholder", locale)}
          onChange={(event) => setExplanation(event.target.value)}
        />
      )}
      <div className="canvas-request-actions">
        <button type="button" disabled={busy} onClick={() => decide(false)}>
          {job
            ? t("dramaInternal.assistantRequest.noThanks", locale)
            : t("dramaInternal.assistantRequest.keepOriginal", locale)}
        </button>
        {job && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              explanation === undefined
                ? setExplanation("")
                : decide(false, explanation.trim() || undefined)
            }
          >
            {explanation === undefined
              ? t("dramaInternal.assistantRequest.noThanksExplain", locale)
              : t("dramaInternal.assistantRequest.submitExplanation", locale)}
          </button>
        )}
        <button type="button" data-primary disabled={busy} onClick={() => decide(true)}>
          {job
            ? t("dramaInternal.assistantRequest.approveRun", locale)
            : t("dramaInternal.assistantRequest.approveEdit", locale)}
          {!!payload.estimate && ` ✦ ${payload.estimate}`}
        </button>
      </div>
    </section>
  );
}

export function DramaAssistantReceipt({
  data,
  document,
  go,
}: {
  data: Record<string, unknown>;
  document: DramaDocument;
  go: (stage: Stage, episode?: number) => void;
}) {
  const locale = useLocale();
  const result = data.result as { id?: string; code?: string } | null;
  const job = data.kind === "drama_run_job" && document.jobs?.find(({ id }) => id === result?.id);
  if (job) {
    const [nameKey, stage] = steps[job.step];
    const name = t(`dramaInternal.assistantRequest.step.${nameKey}` as const, locale);
    const { progress, detail } = dramaJobFeedback(job);
    const current = (job.episode_order ?? 0) === (document.episode_order ?? 0);
    return (
      <AssistantRequestReceipt
        status={job.status}
        text={[
          name,
          episodeScope(job.episodes),
          t(`dramaInternal.assistantRequest.status.${job.status}` as const, locale),
          job.status === "running" && progress !== null ? `${progress}%` : undefined,
        ]
          .filter(Boolean)
          .join(" · ")}
        detail={detail ?? job.prompt_error}
        open={current ? () => go(stage, job.episodes[0]) : undefined}
      />
    );
  }
  const status = data.status;
  const title =
    (data.payload as { title?: string } | null)?.title ||
    t("dramaInternal.assistantRequest.defaultTitle", locale);
  const labels: Record<string, string> = {
    failed: t("dramaInternal.assistantRequest.receiptFailed", locale).replace("{title}", title),
    expired: t("dramaInternal.assistantRequest.receiptExpired", locale).replace("{title}", title),
    rejected:
      data.kind === "drama_run_job"
        ? t("dramaInternal.assistantRequest.taskRejected", locale)
        : t("dramaInternal.assistantRequest.originalKept", locale),
    executed:
      data.kind === "drama_run_job"
        ? t("dramaInternal.assistantRequest.taskSubmitted", locale)
        : t("dramaInternal.assistantRequest.written", locale),
    approved: t("dramaInternal.assistantRequest.approvedWaiting", locale),
  };
  const text = labels[String(status)] ?? t("dramaInternal.assistantRequest.unavailable", locale);
  return (
    <AssistantRequestReceipt
      status={status}
      text={text}
      detail={status === "failed" && result?.code ? settingsError(result.code) : undefined}
    />
  );
}
