import { jobIsTerminal, requirePresent } from "@link-studio/core";
import { AudioLines, Box, GripVertical, Image, User } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { t, useLocale } from "../i18n";
import { useThumbURL } from "./canvas-prompt-editor";
import type { DramaAssetEditor } from "./drama-asset-browser";
import { studioAssetDragType, studioAssets } from "./drama-studio-assets";
import { DramaEmptyState } from "./drama-studio-status";
import "./drama-studio-library.css";

const categories = [
  ["character", "dramaInternal.library.character", User],
  ["scene", "dramaInternal.library.scene", Image],
  ["prop", "dramaInternal.library.prop", Box],
  ["audio", "dramaInternal.library.audio", AudioLines],
] as const;
type Asset = ReturnType<typeof studioAssets>[number];

function LibraryItem({
  asset,
  projectHandle,
  running,
}: {
  asset: Asset;
  projectHandle: string;
  running: boolean;
}) {
  const locale = useLocale();
  const Icon = requirePresent(
    categories.find(([type]) => type === asset.type),
    "categories.find(([type]) => type === asset.type)",
  )[2];
  const preview = useThumbURL(asset.source, projectHandle);
  return (
    <li
      className="studio-lib-item"
      title={t("dramaInternal.library.dragHint", locale)}
      draggable
      onDragStart={(event) => {
        const { id, label } = asset.source;
        event.dataTransfer.setData(studioAssetDragType, JSON.stringify({ id, label }));
        event.dataTransfer.setData("text/plain", label);
        event.dataTransfer.effectAllowed = "copy";
      }}
    >
      <span className="studio-lib-thumb">
        {preview && asset.type !== "audio" ? (
          <img src={preview} alt="" draggable={false} />
        ) : (
          <Icon />
        )}
      </span>
      <span className="studio-lib-label">{asset.source.label}</span>
      {asset.voice && (
        <small>{asset.voice.name?.trim() || t("dramaInternal.library.voice", locale)}</small>
      )}
      {(!asset.source.assetId || running) && (
        <small data-warning>
          {running
            ? t("dramaInternal.library.generating", locale)
            : asset.type === "audio"
              ? t("dramaInternal.library.noAudio", locale)
              : t("dramaInternal.library.noImage", locale)}
        </small>
      )}
      <GripVertical />
    </li>
  );
}

export function StudioLibrary({
  editor,
  projectHandle,
  episodeNo,
  hidden,
  error,
  extracting,
}: {
  editor: DramaAssetEditor;
  projectHandle: string;
  episodeNo: number;
  hidden: boolean;
  error: string;
  extracting: readonly number[];
}) {
  const locale = useLocale();
  const [all, setAll] = useState(false);
  const [limit, setLimit] = useState(14);
  const available = useMemo(
    () => studioAssets(editor.graph, episodeNo, locale),
    [editor.graph, episodeNo, locale],
  );
  const groups = useMemo(() => {
    const assets = available.filter((asset) => all || asset.here);
    return categories.map(([type, labelKey, Icon]) => ({
      type,
      label: t(labelKey, locale),
      Icon,
      items: assets.filter((asset) => asset.type === type),
    }));
  }, [available, all, locale]);
  const count = groups.reduce((total, group) => total + group.items.length, 0);
  useEffect(() => {
    if (limit >= count) return;
    const frame = requestAnimationFrame(() => setLimit(Math.min(count, limit + 10)));
    return () => cancelAnimationFrame(frame);
  }, [limit, count]);
  let left = limit;
  return (
    <aside
      aria-label={t("dramaInternal.library.label", locale)}
      className="studio-lib"
      hidden={hidden}
    >
      <header>
        <b>{t("dramaInternal.library.title", locale)}</b>
        <fieldset data-ui-group aria-label={t("dramaInternal.library.scope", locale)}>
          {[false, true].map((scope) => (
            <button
              type="button"
              key={String(scope)}
              aria-pressed={scope === all}
              onClick={() => setAll(scope)}
            >
              {scope === all && (
                <motion.span
                  className="studio-lib-selection"
                  layoutId="studio-lib-scope"
                  transition={{ type: "spring", stiffness: 500, damping: 38, mass: 0.8 }}
                />
              )}
              <span>
                {scope
                  ? t("dramaInternal.library.allEpisodes", locale)
                  : t("dramaInternal.library.thisEpisode", locale)}
              </span>
            </button>
          ))}
        </fieldset>
      </header>
      <div className="studio-lib-scroll">
        {groups.map(({ type, label, Icon, items }) => {
          const shown = items.slice(0, Math.max(left, 0));
          left -= shown.length;
          return shown.length ? (
            <div key={type}>
              <div className="studio-lib-group">
                <Icon />
                {label}
                <span>{items.length}</span>
              </div>
              <ul className="studio-lib-items" aria-label={label}>
                {shown.map((asset) => (
                  <LibraryItem
                    key={asset.source.id}
                    asset={asset}
                    projectHandle={projectHandle}
                    running={
                      editor.jobs
                        .get(asset.source.id)
                        ?.some(
                          (job) => job.purpose !== "character-voice" && !jobIsTerminal(job.status),
                        ) ?? false
                    }
                  />
                ))}
              </ul>
            </div>
          ) : null;
        })}
        {!count && (
          <DramaEmptyState
            compact
            title={
              error
                ? t("dramaInternal.library.loadFailed", locale)
                : !editor.ready
                  ? t("dramaInternal.library.loadingAssets", locale)
                  : extracting.includes(episodeNo) || (all && extracting.length > 0)
                    ? t("dramaInternal.library.extracting", locale)
                    : available.length > 0 && !all
                      ? t("dramaInternal.library.noEpisodeAssets", locale)
                      : t("dramaInternal.library.empty", locale)
            }
            description={
              error
                ? t("dramaInternal.library.loadFailedHint", locale)
                : !editor.ready
                  ? t("dramaInternal.library.loadingHint", locale)
                  : extracting.includes(episodeNo) || (all && extracting.length > 0)
                    ? t("dramaInternal.library.extractingHint", locale)
                    : available.length > 0 && !all
                      ? t("dramaInternal.library.noEpisodeAssetsHint", locale)
                      : t("dramaInternal.library.emptyHint", locale)
            }
          />
        )}
      </div>
    </aside>
  );
}
