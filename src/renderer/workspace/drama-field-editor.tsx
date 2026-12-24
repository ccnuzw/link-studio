import type { DramaDocument, ProjectRequest } from "@link-studio/core";
import { Pencil } from "lucide-react";
import { useRef, useState } from "react";
import { t, useLocale } from "../i18n";
import { DramaNotice } from "./drama-studio-status";

export type FieldAccess = {
  projectHandle: string;
  saved: (doc: DramaDocument) => void;
  flush?: () => Promise<void>;
};

export function DramaFieldEditor({
  projectHandle,
  saved,
  flush,
  label,
  target,
}: FieldAccess & {
  label: string;
  target: NonNullable<ProjectRequest<"drama">["editField"]>;
}) {
  const locale = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const [base, setBase] = useState(target.previous);
  const [draft, setDraft] = useState(base);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function save() {
    setBusy(true);
    try {
      await flush?.();
      const result = await window.desktop.projects.drama({
        projectHandle,
        editField: { ...target, previous: base, value: draft },
      });
      if (!result.ok || !result.value) {
        if (!result.ok && result.error.code === "AGENT_APPROVAL_STALE") {
          const latest = await window.desktop.projects.drama({ projectHandle });
          if (latest.ok && latest.value) saved(latest.value);
          throw Error(t("dramaInternal.fieldEditor.stale", locale));
        }
        throw Error(
          result.ok
            ? t("dramaInternal.fieldEditor.dramaMissing", locale)
            : result.error.message || result.error.code,
        );
      }
      saved(result.value);
      dialog.current?.close();
    } catch (error) {
      setProblem(
        error instanceof Error ? error.message : t("dramaInternal.fieldEditor.saveFailed", locale),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="dp-action"
        type="button"
        aria-label={t("dramaInternal.fieldEditor.editLabel", locale).replace("{label}", label)}
        onClick={() => {
          setBase(target.previous);
          setDraft(target.previous);
          setProblem("");
          dialog.current?.showModal();
        }}
      >
        <Pencil size={14} />
        {t("dramaInternal.fieldEditor.edit", locale)}
      </button>
      <dialog
        className="dp-dialog"
        ref={dialog}
        aria-label={t("dramaInternal.fieldEditor.editLabel", locale).replace("{label}", label)}
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <h2>{t("dramaInternal.fieldEditor.editLabel", locale).replace("{label}", label)}</h2>
        <textarea
          aria-label={label}
          maxLength={24000}
          value={draft}
          disabled={busy}
          onChange={(event) => setDraft(event.target.value)}
        />
        {problem && <DramaNotice tone="error">{problem}</DramaNotice>}
        <footer>
          <button
            type="button"
            className="dp-action"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            {t("dramaInternal.common.cancel", locale)}
          </button>
          <button
            type="button"
            className="dp-action dp-primary"
            disabled={busy}
            onClick={() => void save()}
          >
            {busy
              ? t("dramaInternal.fieldEditor.saving", locale)
              : t("dramaInternal.fieldEditor.save", locale)}
          </button>
        </footer>
      </dialog>
    </>
  );
}
