import {
  boardTemplateError,
  type DramaDocument,
  dramaAgentModels,
  type PromptChanges,
  type PromptPicks,
  type ProviderView,
  promptSteps,
} from "@link-studio/core";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getLocale, t, useLocale } from "../i18n";
import { DramaStartModel } from "./drama-start-model";
import { legacyBoardPick, PromptEditor, PromptRows, useStartPrompts } from "./drama-start-prompts";
import { DramaNotice } from "./drama-studio-status";

export function DramaProjectSettings({
  projectHandle,
  document,
  models,
  onSaved,
  onClose,
}: {
  projectHandle: string;
  document: DramaDocument;
  models: ProviderView[];
  onSaved: (doc: DramaDocument) => void;
  onClose: () => void;
}) {
  const locale = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const [revision] = useState(document.board_settings_revision ?? 1);
  const initial = document.board_settings;
  const [agents, setAgents] = useState<ProviderView[]>([]);
  const [textModel, setTextModel] = useState(initial?.textModel ?? "");
  const [characterModel, setCharacterModel] = useState(initial?.characterModel ?? "");
  const [sceneModel, setSceneModel] = useState(initial?.sceneModel ?? "");
  const [propModel, setPropModel] = useState(initial?.propModel ?? "");
  const [boardModel, setBoardModel] = useState(initial?.boardModel ?? "");
  const [original] = useState<PromptPicks>(() => {
    const picks: PromptPicks = {};
    for (const step of promptSteps) picks[step] = document.prompt_snapshots?.[step]?.id;
    if (!picks.board && initial?.template) picks.board = legacyBoardPick;
    return picks;
  });
  const library = useStartPrompts(true, original);
  const legacy = library.picks.board === legacyBoardPick;
  const [template, setTemplate] = useState(initial?.template ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const templateProblem = legacy ? boardTemplateError(template) : undefined;
  const unknown = templateProblem?.match(/^不认识的占位符 (.+)$/s)?.[1];
  const problem = unknown
    ? t("dramaInternal.projectSettings.unknownPlaceholder", locale).replace(
        "{placeholder}",
        () => unknown,
      )
    : templateProblem === "占位符没写完整，花括号要成对写成 {{名字}}"
      ? t("dramaInternal.projectSettings.incompletePlaceholder", locale)
      : templateProblem === "故事板提示词必须保留 {{画面}}"
        ? t("dramaInternal.projectSettings.requiredPlaceholder", locale)
        : templateProblem;
  useEffect(() => {
    dialog.current?.showModal();
    let live = true;
    void window.desktop.settings
      .list({})
      .then((result) => {
        if (!live) return;
        if (result.ok) setAgents(dramaAgentModels(result.value.providers));
        else
          setError(
            t("dramaInternal.projectSettings.modelListFailedCode", getLocale()).replace(
              "{code}",
              result.code,
            ),
          );
      })
      .catch(() => {
        if (live) setError(t("dramaInternal.projectSettings.modelListFailed", getLocale()));
      });
    return () => {
      live = false;
    };
  }, []);
  async function save() {
    if (saving || problem) return;
    const prompts: PromptChanges = {};
    for (const step of promptSteps) {
      if (library.picks[step] !== original[step]) prompts[step] = library.picks[step] ?? null;
    }
    if (
      textModel === (initial?.textModel ?? "") &&
      characterModel === (initial?.characterModel ?? "") &&
      sceneModel === (initial?.sceneModel ?? "") &&
      propModel === (initial?.propModel ?? "") &&
      boardModel === (initial?.boardModel ?? "") &&
      !Object.keys(prompts).length &&
      (!legacy || template === initial?.template)
    ) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      const result = await window.desktop.projects.drama({
        projectHandle,
        boardSettings: {
          revision,
          prompts,
          settings: {
            textModel,
            characterModel,
            sceneModel,
            propModel,
            boardModel,
            ...(legacy && { template }),
          },
        },
      });
      if (!result.ok || !result.value)
        throw Error(
          result.ok ? t("dramaInternal.projectSettings.readFailed", locale) : result.error.message,
        );
      onSaved(result.value);
      onClose();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : t("dramaInternal.projectSettings.saveFailed", locale),
      );
    } finally {
      setSaving(false);
    }
  }
  const imageFields = [
    [t("dramaInternal.projectSettings.character", locale), characterModel, setCharacterModel],
    [t("dramaInternal.projectSettings.scene", locale), sceneModel, setSceneModel],
    [t("dramaInternal.projectSettings.prop", locale), propModel, setPropModel],
  ] as const;
  return (
    <dialog
      className="drama-start-dialog drama-project-settings"
      ref={dialog}
      aria-label={t("dramaInternal.projectSettings.label", locale)}
      onCancel={(event) => {
        event.preventDefault();
        if (library.draft) library.setDraft(undefined);
        else if (!saving) onClose();
      }}
    >
      <form
        hidden={!!library.draft}
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <header className="project-settings-heading">
          <h2>{t("dramaInternal.projectSettings.title", locale)}</h2>
          <button
            type="button"
            aria-label={t("dramaInternal.projectSettings.close", locale)}
            disabled={saving}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </header>
        <div className="project-settings-scroll">
          <p className="project-settings-note">{t("dramaInternal.projectSettings.note", locale)}</p>
          <section
            className="project-model-section"
            aria-label={t("dramaInternal.projectSettings.agentSection", locale)}
          >
            <h3>{t("dramaInternal.projectSettings.agentModel", locale)}</h3>
            <DramaStartModel
              container={dialog}
              label={t("dramaInternal.projectSettings.agentModel", locale)}
              kind="text"
              models={agents}
              plugins={[]}
              loading={false}
              value={textModel}
              change={setTextModel}
            />
          </section>
          <section
            className="project-model-section"
            aria-label={t("dramaInternal.projectSettings.assetImages", locale)}
          >
            <h3>{t("dramaInternal.projectSettings.assetImages", locale)}</h3>
            {imageFields.map(([prefix, value, change]) => (
              <DramaStartModel
                key={prefix}
                container={dialog}
                kind="image"
                prefix={prefix}
                models={models}
                plugins={[]}
                loading={false}
                value={value}
                change={change}
              />
            ))}
          </section>
          <section
            className="project-model-section"
            aria-label={t("dramaInternal.projectSettings.storyboard", locale)}
          >
            <h3>{t("dramaInternal.projectSettings.storyboard", locale)}</h3>
            <DramaStartModel
              container={dialog}
              kind="image"
              prefix={t("dramaInternal.projectSettings.storyboard", locale)}
              models={models}
              plugins={[]}
              loading={false}
              value={boardModel}
              change={setBoardModel}
              defaultLabel={t("dramaInternal.projectSettings.followScene", locale)}
              fallback={models.find((model) => model.id === sceneModel)}
            />
          </section>
          <PromptRows
            library={library}
            container={dialog}
            saved={document.prompt_snapshots}
            script={!document.planning}
          />
          {legacy && (
            <section className="project-settings-legacy-field">
              <label htmlFor="legacy-storyboard-template">
                {t("dramaInternal.projectSettings.legacyTemplate", locale)}
              </label>
              <small>{t("dramaInternal.projectSettings.legacyTemplateHint", locale)}</small>
              <textarea
                id="legacy-storyboard-template"
                rows={8}
                maxLength={24000}
                value={template}
                onChange={(event) => setTemplate(event.currentTarget.value)}
              />
            </section>
          )}
          {(problem || error) && <DramaNotice tone="error">{problem || error}</DramaNotice>}
        </div>
        <footer>
          <button type="button" disabled={saving} onClick={onClose}>
            {t("dramaInternal.projectSettings.cancel", locale)}
          </button>
          <button disabled={saving || !!problem} type="submit">
            {t("dramaInternal.projectSettings.done", locale)}
          </button>
        </footer>
      </form>
      {library.draft && <PromptEditor draft={library.draft} library={library} />}
    </dialog>
  );
}
