import type { SkillItem } from "@link-studio/core";
import {
  boardTemplate,
  type DramaPromptEntry,
  dramaPromptProblem,
  type PromptPicks,
  type PromptSnapshots,
  type PromptStep,
  promptSteps,
  type SettingsInput,
} from "@link-studio/core";
import { ArrowLeft, Check, ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { type RefObject, useEffect, useState } from "react";
import assets from "../../../packages/provider-runtime/runner/dramaoutput/prompts/asset_prompts_draft.md?raw";
import breakdown from "../../../packages/provider-runtime/runner/dramaoutput/prompts/breakdown_draft.md?raw";
import planning from "../../../packages/provider-runtime/runner/dramaoutput/prompts/plan_draft.md?raw";
import scripts from "../../../packages/provider-runtime/runner/dramaoutput/prompts/scripts_draft.md?raw";
import video from "../../../packages/provider-runtime/runner/dramaoutput/prompts/storyboard_draft.md?raw";
import { focusOnMount } from "../focus-on-mount";
import { t, useLocale } from "../i18n";
import { PlaceholderEditor } from "./drama-placeholder-editor";
import { FieldMenu } from "./drama-start-style";
import { DramaNotice } from "./drama-studio-status";

function stageSkills(skills: SkillItem[], step: string) {
  return skills.flatMap((item) => {
    if (!item.scopes.some((scope) => scope === step)) return [];
    const version = item.versions.find((version) => version.version === item.activeVersion);
    return version
      ? [{ id: `skill:${item.name}`, title: item.title, description: version.description }]
      : [];
  });
}

function editableSection(template: string) {
  return template.match(/^## 提示词正文\n([\s\S]*?)\n## /m)?.[1]?.trim() ?? "";
}
const builtin = {
  plan: editableSection(planning),
  scripts: editableSection(scripts),
  assets: editableSection(breakdown),
  asset_prompts: editableSection(assets),
  video: editableSection(video),
  board: boardTemplate,
};
type Draft = { step: PromptStep; item?: DramaPromptEntry };
const errorKeys = {
  SETTINGS_PROMPT_CONFLICT: "dramaInternal.startPrompts.errorConflict",
  SETTINGS_PROMPT_DUPLICATE: "dramaInternal.startPrompts.errorDuplicate",
  SETTINGS_PROMPT_INVALID: "dramaInternal.startPrompts.errorInvalid",
} as const;

export function useStartPrompts(open: boolean, projectPicks?: PromptPicks) {
  const locale = useLocale();
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [entries, setEntries] = useState<DramaPromptEntry[]>([]),
    [picks, setPicks] = useState<PromptPicks>(projectPicks ?? {});
  const [draft, setDraft] = useState<Draft>(),
    [error, setError] = useState(""),
    [ready, setReady] = useState(false);
  function choose(step: PromptStep, id?: string) {
    setPicks((previous) => {
      const next = { ...previous };
      if (id) next[step] = id;
      else delete next[step];
      return next;
    });
  }
  useEffect(() => {
    if (!open) {
      setDraft(undefined);
      setReady(false);
      setError("");
      return;
    }
    let live = true;
    void Promise.all([
      window.desktop.settings.dramaPromptLibrary({ action: "list" }),
      window.desktop.skills.list({}),
    ])
      .then(([result, catalog]) => {
        if (!live) return;
        if (!result.ok || !catalog.ok) {
          setError(t("dramaInternal.startPrompts.loadFailed", locale));
          return;
        }
        setSkills(catalog.value);
        setEntries(result.value.entries);
        setReady(true);
        if (!projectPicks)
          setPicks((previous) =>
            Object.fromEntries(
              Object.entries(previous).filter(
                ([step, id]) =>
                  result.value.entries.some((entry) => entry.step === step && entry.id === id) ||
                  stageSkills(catalog.value, step).some((skill) => skill.id === id),
              ),
            ),
          );
      })
      .catch(() => {
        if (live) setError(t("dramaInternal.startPrompts.loadFailed", locale));
      });
    return () => {
      live = false;
    };
  }, [open, projectPicks, locale]);
  async function mutate(input: SettingsInput<"dramaPromptLibrary">) {
    const result = await window.desktop.settings.dramaPromptLibrary(input);
    if (!result.ok)
      throw Error(
        result.code in errorKeys
          ? t(errorKeys[result.code as keyof typeof errorKeys], locale)
          : t("dramaInternal.startPrompts.saveFailedLater", locale),
      );
    setEntries(result.value.entries);
    return result.value.saved;
  }
  return {
    entries,
    skills,
    picks,
    setPicks,
    choose,
    draft,
    setDraft,
    error,
    setError,
    ready,
    mutate,
  };
}
type Library = ReturnType<typeof useStartPrompts>;

export const legacyBoardPick = "project-template";
export function PromptRows({
  library,
  container,
  saved,
  script = true,
}: {
  library: Library;
  container: RefObject<HTMLDialogElement | null>;
  saved?: PromptSnapshots;
  script?: boolean;
}) {
  const locale = useLocale();
  const promptName = (step: PromptStep) =>
    t(`dramaInternal.startPrompts.step.${step}` as const, locale);
  return (
    <div className="drama-prompts">
      <span>{t("dramaInternal.startPrompts.prompts", locale)}</span>
      <div>
        {promptSteps.map((step) => {
          const label = promptName(step);
          if (script && (step === "plan" || step === "scripts"))
            return (
              <div className="drama-prompt-row" key={step}>
                <span>{label}</span>
                <button
                  type="button"
                  className="drama-field-trigger"
                  disabled
                  title={t("dramaInternal.startPrompts.directImportTitle", locale)}
                >
                  {t("dramaInternal.startPrompts.directImport", locale)}
                  <ChevronDown size={16} />
                </button>
              </div>
            );
          const entries = library.entries.filter((entry) => entry.step === step),
            selected = entries.find((entry) => entry.id === library.picks[step]);
          const pick = library.picks[step];
          const snapshot = saved?.[step];
          const skills = stageSkills(library.skills, step);
          const skill = skills.find((item) => item.id === pick);
          const displayName =
            snapshot && pick === snapshot.id ? snapshot.name : (selected?.name ?? skill?.title);
          const missing = !!displayName && library.ready && !selected && !skill;
          const value = displayName
            ? `${
                pick?.startsWith("skill:")
                  ? t("dramaInternal.startPrompts.skill", locale)
                  : t("dramaInternal.startPrompts.mine", locale)
              } · ${displayName}`
            : pick === legacyBoardPick
              ? t("dramaInternal.startPrompts.projectTemplate", locale)
              : t("dramaInternal.startPrompts.builtin", locale);
          return (
            <div className="drama-prompt-row" key={step} data-missing={missing || undefined}>
              <span>{label}</span>
              <FieldMenu
                container={container}
                kind="prompt"
                label={label}
                value={value}
                title={missing ? t("dramaInternal.startPrompts.sourceMissing", locale) : undefined}
              >
                {(close) => (
                  <>
                    <button
                      type="button"
                      className="drama-menu-row"
                      aria-pressed={!pick}
                      onClick={() => {
                        library.choose(step);
                        close();
                      }}
                    >
                      {t("dramaInternal.startPrompts.builtin", locale)}{" "}
                      <small>{t("dramaInternal.startPrompts.recommended", locale)}</small>
                      {!pick && <Check size={16} />}
                    </button>
                    <small>{t("dramaInternal.startPrompts.myPrompts", locale)}</small>
                    {entries.map((entry) => (
                      <div className="drama-prompt-choice" key={entry.id}>
                        <button
                          type="button"
                          className="drama-menu-row"
                          aria-pressed={entry.id === selected?.id}
                          onClick={() => {
                            library.choose(step, entry.id);
                            close();
                          }}
                        >
                          {entry.name}
                          {entry.id === selected?.id && <Check size={16} />}
                        </button>
                        <button
                          type="button"
                          aria-label={t("dramaInternal.startPrompts.editAria", locale).replace(
                            "{name}",
                            entry.name,
                          )}
                          onClick={() => {
                            close();
                            library.setDraft({ step, item: entry });
                          }}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          aria-label={t("dramaInternal.startPrompts.deleteAria", locale).replace(
                            "{name}",
                            entry.name,
                          )}
                          onClick={async () => {
                            try {
                              await library.mutate({
                                action: "delete",
                                id: entry.id,
                                revision: entry.revision,
                              });
                              if (selected?.id === entry.id) library.choose(step);
                            } catch (error) {
                              library.setError(String(error));
                            }
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      disabled={!library.ready}
                      className="drama-menu-row"
                      onClick={() => {
                        close();
                        library.setDraft({ step });
                      }}
                    >
                      <Plus size={16} />
                      {t("dramaInternal.startPrompts.new", locale)}
                    </button>
                    <small>{t("dramaInternal.startPrompts.skills", locale)}</small>
                    {skills.length ? (
                      skills.map((item) => (
                        <button
                          type="button"
                          key={item.id}
                          className="drama-menu-row drama-skill-choice"
                          aria-pressed={pick === item.id}
                          onClick={() => {
                            library.choose(step, item.id);
                            close();
                          }}
                        >
                          <span>
                            <span>{item.title}</span>
                            <small>{item.description}</small>
                          </span>
                          {pick === item.id && <Check size={16} />}
                        </button>
                      ))
                    ) : (
                      <button
                        type="button"
                        className="drama-menu-row"
                        disabled
                        title={t("dramaInternal.startPrompts.noSkillTitle", locale)}
                      >
                        {t("dramaInternal.startPrompts.noSkills", locale)}
                      </button>
                    )}
                  </>
                )}
              </FieldMenu>
            </div>
          );
        })}
      </div>
      {library.error && <DramaNotice tone="error">{library.error}</DramaNotice>}
    </div>
  );
}

export function PromptEditor({ draft, library }: { draft: Draft; library: Library }) {
  const locale = useLocale();
  const { step, item } = draft;
  const [name, setName] = useState(item?.name ?? ""),
    [body, setBody] = useState(item?.body ?? builtin[step]),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false);
  async function save() {
    const problem = dramaPromptProblem(step, name, body);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      const id = await library.mutate({
        action: "save",
        ...(item && { id: item.id }),
        revision: item?.revision ?? 0,
        step,
        name: name.trim(),
        body,
      });
      library.choose(step, id);
      library.setDraft(undefined);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : t("dramaInternal.startPrompts.saveFailed", locale),
      );
      setSaving(false);
    }
  }
  return (
    <div className="drama-prompt-editor">
      <header>
        <button
          type="button"
          disabled={saving}
          aria-label={t("dramaInternal.startPrompts.back", locale)}
          onClick={() => library.setDraft(undefined)}
        >
          <ArrowLeft size={16} />
        </button>
        <strong>
          {t(`dramaInternal.startPrompts.step.${step}` as const, locale)} ·{" "}
          {item
            ? t("dramaInternal.startPrompts.edit", locale)
            : t("dramaInternal.startPrompts.new", locale)}
        </strong>
      </header>
      <input
        ref={focusOnMount}
        aria-label={t("dramaInternal.startPrompts.name", locale)}
        placeholder={t("dramaInternal.startPrompts.name", locale)}
        maxLength={40}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <div>
        {step === "board" ? (
          <PlaceholderEditor
            ariaLabel={t("dramaInternal.startPrompts.body", locale)}
            value={body}
            onChange={setBody}
            className="drama-prompt-body"
          />
        ) : (
          <textarea
            aria-label={t("dramaInternal.startPrompts.body", locale)}
            className="drama-prompt-body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />
        )}
        <small>
          {body.length.toLocaleString(locale)} / {(20_000).toLocaleString(locale)}
        </small>
      </div>
      {error && <DramaNotice tone="error">{error}</DramaNotice>}
      <footer>
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            setBody(builtin[step]);
            setError("");
          }}
        >
          {t("dramaInternal.startPrompts.restoreBuiltin", locale)}
        </button>
        <button type="button" disabled={saving} onClick={() => void save()}>
          {t("dramaInternal.startPrompts.save", locale)}
        </button>
      </footer>
    </div>
  );
}
