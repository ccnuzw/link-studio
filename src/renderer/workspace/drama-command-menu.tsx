import type { DramaDocument } from "@link-studio/core";
import { Search } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { t, useLocale } from "../i18n";
import { BackdropDialog } from "./backdrop-dialog";
import { canvasModifier } from "./canvas-keys";
import { DramaEmptyState } from "./drama-studio-status";
import type { Stage } from "./drama-workspace-nav";

export function DramaCommandMenu({
  doc,
  go,
  settings,
  breakdown,
  rewriteScripts,
  toggleTheme,
  assistant,
  makeIndependentCanvas,
}: {
  doc: DramaDocument;
  go: (stage: Stage, episode?: number) => void;
  settings: () => void;
  breakdown: () => void;
  rewriteScripts?: () => void;
  toggleTheme?: () => void;
  assistant?: { open: boolean; toggle: () => void };
  makeIndependentCanvas?: () => void;
}) {
  const locale = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const list = useId();
  const open = useCallback(() => {
    setQuery("");
    setIndex(0);
    dialog.current?.showModal();
    search.current?.focus();
  }, []);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k" || event.isComposing)
        return;
      if (document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]')) return;
      event.preventDefault();
      open();
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [open]);
  const stageLabels: Record<Stage, string> = {
    overview: t("drama.stageOverview", locale),
    script: t("drama.stageScript", locale),
    assets: t("drama.stageAssets", locale),
    studio: t("drama.stageStudio", locale),
    final: t("drama.stageFinal", locale),
  };
  const options = [
    ...Object.entries(stageLabels).map(([stage, label]) => ({
      label,
      group: t("drama.groupStage", locale),
      run: () => go(stage as Stage),
    })),
    {
      label: t("drama.projectSettings", locale),
      group: t("drama.groupAction", locale),
      run: settings,
    },
    { label: t("drama.breakdown", locale), group: t("drama.groupAction", locale), run: breakdown },
    ...(makeIndependentCanvas
      ? [
          {
            label: t("drama.independentCanvas", locale),
            group: t("drama.groupAction", locale),
            run: makeIndependentCanvas,
          },
        ]
      : []),
    ...(rewriteScripts
      ? [
          {
            label: t("drama.regenerateScripts", locale),
            group: t("drama.groupAction", locale),
            run: rewriteScripts,
          },
        ]
      : []),
    ...(toggleTheme
      ? [
          {
            label: t("drama.toggleTheme", locale),
            group: t("drama.groupAction", locale),
            run: toggleTheme,
          },
        ]
      : []),
    ...(assistant
      ? [
          {
            label: t(assistant.open ? "drama.closeAssistant" : "drama.openAssistant", locale),
            group: t("drama.groupAction", locale),
            run: assistant.toggle,
          },
        ]
      : []),
    ...doc.episodes.map((ep) => ({
      label: t("drama.episodeOption", locale)
        .replace("{episode}", String(ep.episode_no))
        .replace("{title}", ep.title),
      group: t("drama.groupEpisode", locale),
      run: () =>
        go(
          ep.storyboard_status === "ready" || ep.storyboard_status === "generating"
            ? "studio"
            : "script",
          ep.episode_no,
        ),
    })),
  ].filter((option) =>
    (option.group + option.label)
      .replace(/\s/g, "")
      .toLowerCase()
      .includes(query.replace(/\s/g, "").toLowerCase()),
  );
  const active = Math.min(index, Math.max(0, options.length - 1));
  function choose(position: number) {
    if (!options[position]) return;
    dialog.current?.close();
    options[position].run();
  }
  useEffect(() => {
    document.getElementById(`${list}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, list, query]);
  return (
    <>
      <button
        type="button"
        aria-label={t("drama.commandPalette", locale)}
        title={t("drama.commandPaletteShortcut", locale)}
        onClick={open}
      >
        <Search size={16} />
        <kbd>{canvasModifier}K</kbd>
      </button>
      <BackdropDialog
        ref={dialog}
        className="dp-dialog dp-commands"
        aria-label={t("drama.commandPalette", locale)}
        dismiss={() => dialog.current?.close()}
      >
        <input
          ref={search}
          role="combobox"
          aria-label={t("drama.commandSearch", locale)}
          aria-expanded
          aria-controls={list}
          aria-autocomplete="list"
          aria-activedescendant={options.length ? `${list}-${active}` : undefined}
          placeholder={t("drama.commandPlaceholder", locale)}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter") {
              event.preventDefault();
              choose(active);
            }
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setIndex(
                Math.max(
                  0,
                  Math.min(options.length - 1, active + (event.key === "ArrowDown" ? 1 : -1)),
                ),
              );
            }
          }}
        />
        <div role="listbox" id={list} aria-label={t("drama.commandMatches", locale)}>
          {options.map((option, position) => (
            <button
              key={option.group + option.label}
              id={`${list}-${position}`}
              role="option"
              aria-selected={active === position}
              tabIndex={-1}
              type="button"
              onClick={() => choose(position)}
            >
              {option.label}
              <small>{option.group}</small>
            </button>
          ))}
        </div>
        {!options.length && (
          <DramaEmptyState
            compact
            icon={<Search size={18} />}
            title={t("drama.noCommandMatch", locale)}
            description={t("drama.noCommandMatchHint", locale)}
          />
        )}
      </BackdropDialog>
    </>
  );
}
