import { type AppLocale, type DramaDocument, requirePresent } from "@link-studio/core";
import { Loader2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { t, useLocale } from "../i18n";
import { BackdropDialog } from "./backdrop-dialog";
import { DramaEpisodePicker } from "./drama-episode-picker";
import { DramaNotice, localizedDramaBusyReason } from "./drama-studio-status";

function choicesFor(doc: DramaDocument, locale: AppLocale) {
  const done = new Set(
    doc.segments?.filter((segment) => segment.chosen_task_id).map((segment) => segment.episode_no),
  );
  const jobs =
    doc.jobs?.filter(
      (job) =>
        ["queued", "running"].includes(job.status) && ["storyboard", "compose"].includes(job.step),
    ) ?? [];
  return doc.episodes
    .filter((episode) => episode.title.trim())
    .map((episode) => {
      const no = episode.episode_no;
      const reason = !episode.locked
        ? t("dramaInternal.storyboardBatch.notBrokenDown", locale)
        : episode.storyboard_status === "generating"
          ? t("dramaInternal.storyboardBatch.generating", locale)
          : episode.storyboard_status === "ready"
            ? t("dramaInternal.storyboardBatch.hasStoryboard", locale)
            : done.has(no)
              ? t("dramaInternal.storyboardBatch.hasVideo", locale)
              : localizedDramaBusyReason(
                  {
                    ...doc,
                    jobs: jobs.filter((job) => !job.episodes.length || job.episodes.includes(no)),
                  },
                  locale,
                );
      return { no, title: episode.title, reason };
    });
}

export function DramaStoryboardBatch({
  doc,
  current,
  maxSeconds,
  videoModel,
  projectHandle,
  close,
  started,
}: {
  doc: DramaDocument;
  current: number;
  maxSeconds: number;
  videoModel?: string;
  projectHandle: string;
  close: () => void;
  started: (message: string) => void;
}) {
  const locale = useLocale();
  const choices = choicesFor(doc, locale),
    available = new Set(choices.filter((item) => !item.reason).map((item) => item.no));
  const [selected, setSelected] = useState(() => (available.has(current) ? [current] : []));
  const selection = selected.filter((no) => available.has(no)).sort((left, right) => left - right),
    count = selection.length,
    valid = count > 0 && count <= 50;
  const [quote, setQuote] = useState<{ key: string; credits?: number; error?: string }>(),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const quotes = useRef(new Map<number, Promise<number>>()),
    operations = useRef(new Map<number, string>()),
    dialog = useRef<HTMLDialogElement>(null),
    locked = useRef(false);
  const key = valid ? selection.join(",") : "";
  const [quoteRevision, refreshQuote] = useState(0);
  const estimate = useCallback(
    (no: number) => {
      const previous = quotes.current.get(no);
      if (previous) return previous;
      const pending = window.desktop.projects
        .estimateDramaStoryboard({ projectHandle, episodeNo: no, maxSeconds, videoModel })
        .then((result) => {
          if (!result.ok) throw Error(result.error.message ?? result.error.code);
          return result.value.credits;
        })
        .catch((issue) => {
          quotes.current.delete(no);
          throw issue;
        });
      quotes.current.set(no, pending);
      return pending;
    },
    [maxSeconds, videoModel, projectHandle],
  );
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (!key) return;
    let active = true;
    const queue = key.split(",").map(Number);
    const timer = setTimeout(async () => {
      let credits = 0;
      try {
        await Promise.all(
          Array.from({ length: Math.min(6, queue.length) }, async () => {
            while (active && queue.length) {
              const no = requirePresent(queue.shift(), "queue.shift()");
              try {
                const price = await estimate(no);
                credits += price;
              } catch (issue) {
                throw Error(
                  t("dramaInternal.storyboardBatch.episodeError", locale)
                    .replace("{no}", String(no))
                    .replace(
                      "{message}",
                      issue instanceof Error
                        ? issue.message
                        : t("dramaInternal.storyboardBatch.estimateFailed", locale),
                    ),
                );
              }
            }
          }),
        );
        if (active) setQuote({ key, credits });
      } catch (issue) {
        if (active)
          setQuote({
            key,
            error:
              issue instanceof Error
                ? issue.message
                : t("dramaInternal.storyboardBatch.estimateFailed", locale),
          });
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [key, estimate, quoteRevision, locale]);
  async function submit() {
    if (!valid || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    const queue = [...selection],
      failures = new Map<number, string>();
    let submitted = 0;
    await Promise.all(
      Array.from({ length: Math.min(6, count) }, async () => {
        while (queue.length && dialog.current?.open) {
          const no = requirePresent(queue.shift(), "queue.shift()");
          try {
            const price = await estimate(no);
            if (!dialog.current?.open) return;
            const operationId = operations.current.get(no) ?? crypto.randomUUID();
            operations.current.set(no, operationId);
            const result = await window.desktop.projects.drama({
              projectHandle,
              storyboard: {
                batch: true,
                episodeNo: no,
                episodeOrder: doc.episode_order ?? 0,
                maxSeconds,
                videoModel,
                operationId,
                estimate: price,
              },
            });
            if (!result.ok) {
              if (result.error.code === "AGENT_APPROVAL_STALE") {
                quotes.current.delete(no);
                operations.current.delete(no);
              }
              throw Error(result.error.message ?? result.error.code);
            }
            submitted++;
          } catch (issue) {
            failures.set(
              no,
              t("dramaInternal.storyboardBatch.episodeError", locale)
                .replace("{no}", String(no))
                .replace(
                  "{message}",
                  issue instanceof Error
                    ? issue.message
                    : t("dramaInternal.storyboardBatch.submitFailed", locale),
                ),
            );
          }
        }
      }),
    );
    if (!dialog.current?.open) return;
    const details = selection.flatMap((no) =>
      failures.has(no) ? [requirePresent(failures.get(no), "failures.get(no)")] : [],
    );
    if (submitted) {
      started(
        details.length
          ? t("dramaInternal.storyboardBatch.partialFailed", locale)
              .replace("{count}", String(details.length))
              .replace("{message}", details[0] ?? "")
          : "",
      );
      return;
    }
    locked.current = false;
    setBusy(false);
    setError(details.join(locale === "zh-CN" ? "；" : "; "));
    setQuote(undefined);
    refreshQuote((revision) => revision + 1);
  }
  const shown = quote?.key === key ? quote : undefined;
  return (
    <BackdropDialog
      ref={dialog}
      aria-label={t("dramaInternal.storyboardBatch.label", locale)}
      className="drama-scripts-dialog"
      data-breakdown
      data-storyboard-batch
      onClose={close}
      onCancel={(event) => {
        if (locked.current) event.preventDefault();
      }}
      dismiss={() => {
        if (!locked.current) close();
      }}
    >
      <h2>{t("dramaInternal.storyboardBatch.title", locale)}</h2>
      <DramaEpisodePicker
        mode="storyboard"
        choices={choices}
        selection={selection}
        setSelected={setSelected}
        busy={busy}
      />
      <div className="script-estimate">
        <span>
          {t("dramaInternal.storyboardBatch.generateCountPrefix", locale)} <b>{count}</b>{" "}
          {t("dramaInternal.storyboardBatch.generateCountSuffix", locale)}
        </span>
        <small>
          {shown?.error ? (
            <span data-error>{shown.error}</span>
          ) : shown?.credits !== undefined ? (
            <>
              {t("dramaInternal.storyboardBatch.estimatePrefix", locale)} <b>{shown.credits}</b>{" "}
              {t("dramaInternal.storyboardBatch.credits", locale)}
            </>
          ) : valid ? (
            <span>{t("dramaInternal.storyboardBatch.estimating", locale)}</span>
          ) : null}
        </small>
      </div>
      {error && <DramaNotice tone="error">{error}</DramaNotice>}
      <footer>
        <button type="button" disabled={busy} onClick={close}>
          {t("dramaInternal.storyboardBatch.cancel", locale)}
        </button>
        <button type="button" disabled={!valid || busy} onClick={() => void submit()}>
          {busy && <Loader2 size={16} />}{" "}
          {!count
            ? t("dramaInternal.storyboardBatch.selectOne", locale)
            : count > 50
              ? t("dramaInternal.storyboardBatch.max50", locale)
              : t("dramaInternal.storyboardBatch.generateButton", locale).replace(
                  "{count}",
                  String(count),
                )}
        </button>
      </footer>
      <button
        type="button"
        className="script-close"
        aria-label={t("dramaInternal.storyboardBatch.close", locale)}
        disabled={busy}
        onClick={close}
      >
        <X size={16} />
      </button>
    </BackdropDialog>
  );
}
