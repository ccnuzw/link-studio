import { AlertDialog } from "@base-ui/react/alert-dialog";
import type { DramaDocument } from "@link-studio/core";
import { requirePresent } from "@link-studio/core";
import { useEffect, useRef, useState } from "react";
import { t, useLocale } from "../i18n";
import { DramaChoiceContent } from "./drama-choice-content";

type Segment = NonNullable<DramaDocument["segments"]>[number];
type Pick = "adapt" | "source" | "ready" | "continue";
type Question = {
  title: string;
  description?: string;
  stats?: { label: string; value: number }[];
  note?: string;
  options: { key: Pick; label: string; count?: number }[];
};

export function DramaBatchVideo({
  format,
  adapted,
  disabled,
  targets,
  hash,
  rewrite,
  plan,
  refresh,
  report,
}: {
  format: "h3" | "generic" | "seedance";
  adapted: boolean;
  disabled: boolean;
  targets: () => Promise<Segment[]>;
  hash: (text: string) => Promise<string>;
  rewrite: (item: Segment) => Promise<Segment>;
  plan: (item: Segment, prompt: string) => Promise<{ dead: string[]; submit: () => Promise<void> }>;
  refresh: () => Promise<void>;
  report: (message: string) => void;
}) {
  const locale = useLocale();
  const [question, setQuestion] = useState<Question>();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const live = useRef(false);
  const resolve = useRef<(pick?: Pick) => void>(undefined);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      resolve.current?.();
    };
  }, []);
  function decide(pick?: Pick) {
    resolve.current?.(pick);
    resolve.current = undefined;
    setQuestion(undefined);
  }
  function ask(view: Question) {
    if (!live.current) return Promise.resolve(undefined);
    setQuestion(view);
    return new Promise<Pick | undefined>((done) => {
      resolve.current = done;
    });
  }
  async function run() {
    if (disabled || pending.current) return;
    pending.current = true;
    setBusy(true);
    report("");
    const messages: string[] = [];
    try {
      const all = await targets();
      if (!all.length) {
        report(t("dramaInternal.batchVideo.nonePending", locale));
        return;
      }
      const prompts = new Map<string, string>();
      const current = new Map(all.map((item) => [item.id, item]));
      if (!adapted || format === "seedance") {
        for (const item of all) prompts.set(item.id, item.prompt);
      } else {
        const missing: Segment[] = [],
          stale: Segment[] = [];
        for (const item of all) {
          const text = item.adaptations?.[format];
          if (!text) missing.push(item);
          else if (text.source_hash !== (await hash(item.prompt))) stale.push(item);
          else prompts.set(item.id, text.prompt);
        }
        const queue = [...missing, ...stale];
        if (queue.length) {
          const options: Question["options"] = [
            {
              key: "adapt",
              label: t("dramaInternal.batchVideo.generateAfterAdapt", locale),
              count: all.length,
            },
            {
              key: "source",
              label: t("dramaInternal.batchVideo.generateSource", locale),
              count: all.length,
            },
          ];
          if (prompts.size)
            options.push({
              key: "ready",
              label: t("dramaInternal.batchVideo.onlyReady", locale),
              count: prompts.size,
            });
          const edited = stale.filter((item) => item.adaptations?.[format]?.edited).length;
          const stats = [
            { label: t("dramaInternal.batchVideo.ready", locale), value: prompts.size },
            { label: t("dramaInternal.batchVideo.missing", locale), value: missing.length },
            { label: t("dramaInternal.batchVideo.stale", locale), value: stale.length },
          ].filter((item) => item.value > 0);
          const pick = await ask({
            title: t("dramaInternal.batchVideo.notAdaptedTitle", locale)
              .replace("{count}", String(queue.length))
              .replace(
                "{format}",
                format === "h3" ? "H3" : t("dramaInternal.batchVideo.genericFormat", locale),
              ),
            stats,
            options,
            note: edited
              ? t("dramaInternal.batchVideo.editedNote", locale).replace("{count}", String(edited))
              : undefined,
          });
          if (!pick) return;
          if (pick === "source") for (const item of queue) prompts.set(item.id, item.prompt);
          if (pick === "adapt") {
            const failed: number[] = [];
            const worker = async () => {
              while (live.current && queue.length) {
                const item = requirePresent(queue.shift(), "queue.shift()");
                try {
                  const saved = await rewrite(item);
                  current.set(item.id, saved);
                  prompts.set(
                    item.id,
                    requirePresent(
                      requirePresent(saved.adaptations, "saved.adaptations")[format],
                      "saved.adaptations[format]",
                    ).prompt,
                  );
                } catch {
                  failed.push(item.seq + 1);
                }
              }
            };
            await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker));
            if (failed.length)
              messages.push(
                t("dramaInternal.batchVideo.rewriteFailed", locale)
                  .replace("{count}", String(failed.length))
                  .replace(
                    "{segments}",
                    failed
                      .sort((first, second) => first - second)
                      .map((no) => String(no).padStart(2, "0"))
                      .join(t("dramaInternal.common.listSeparator", locale)),
                  ),
              );
          }
        }
      }
      if (!live.current) return;
      const prepared = await Promise.allSettled(
        all
          .filter((item) => prompts.has(item.id))
          .map((item) =>
            plan(
              requirePresent(current.get(item.id), "current.get(item.id)"),
              requirePresent(prompts.get(item.id), "prompts.get(item.id)"),
            ),
          ),
      );
      const plans = prepared.flatMap((entry) =>
        entry.status === "fulfilled" ? [entry.value] : [],
      );
      const dead = [...new Set(plans.flatMap((entry) => entry.dead))];
      if (
        dead.length &&
        !(await ask({
          title: t("dramaInternal.batchVideo.deadRefsTitle", locale),
          description: t("dramaInternal.batchVideo.deadRefsDescription", locale).replace(
            "{refs}",
            dead.join(t("dramaInternal.batchVideo.refSeparator", locale)),
          ),
          options: [
            { key: "continue", label: t("dramaInternal.batchVideo.continueGenerate", locale) },
          ],
        }))
      )
        return;
      if (!live.current) return;
      const submitted = await Promise.allSettled(plans.map((entry) => entry.submit()));
      for (const entry of [...prepared, ...submitted])
        if (entry.status === "rejected")
          messages.push(
            entry.reason instanceof Error
              ? entry.reason.message
              : t("dramaInternal.batchVideo.requestFailed", locale),
          );
      await refresh();
    } catch (error) {
      messages.push(
        error instanceof Error
          ? error.message
          : t("dramaInternal.batchVideo.requestFailed", locale),
      );
    } finally {
      pending.current = false;
      if (live.current) {
        setBusy(false);
        if (messages.length) report([...new Set(messages)].join("；"));
      }
    }
  }
  return (
    <>
      <button
        className="studio-batch-video"
        type="button"
        disabled={disabled || busy}
        onClick={() => void run()}
      >
        {t("dramaInternal.batchVideo.generateAll", locale)}
      </button>
      {question && (
        <AlertDialog.Root
          open
          onOpenChange={(open) => {
            if (!open) decide();
          }}
        >
          <AlertDialog.Portal className="storyboard-layer drama-delete-layer">
            <AlertDialog.Backdrop className="shot-confirm-backdrop" />
            <AlertDialog.Popup
              className="shot-confirm drama-delete-confirm"
              data-batch-choice={question.stats ? true : undefined}
            >
              {question.stats ? (
                <DramaChoiceContent {...question} select={decide} cancel={() => decide()} />
              ) : (
                <>
                  <AlertDialog.Title>{question.title}</AlertDialog.Title>
                  <AlertDialog.Description>{question.description}</AlertDialog.Description>
                  <div>
                    <button type="button" onClick={() => decide()}>
                      {t("dramaInternal.common.cancel", locale)}
                    </button>
                    <button type="button" data-primary onClick={() => decide("continue")}>
                      {t("dramaInternal.batchVideo.continueGenerate", locale)}
                    </button>
                  </div>
                </>
              )}
            </AlertDialog.Popup>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      )}
    </>
  );
}
