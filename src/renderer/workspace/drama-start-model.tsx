import {
  type AppLocale,
  modelGenerationOptions,
  type PluginView,
  type ProviderView,
} from "@link-studio/core";
import { Check } from "lucide-react";
import type { RefObject } from "react";
import { getLocale, t, useLocale } from "../i18n";
import { FieldMenu } from "./drama-start-style";
import { ShotModelLogo } from "./shot-model-picker";

export function videoNote(
  model: ProviderView,
  plugins: PluginView[],
  locale: AppLocale = getLocale(),
) {
  const plugin = plugins.find((item) => item.hash === model.pluginHash);
  const options = modelGenerationOptions(
    "video",
    plugin?.origin === "builtin" ? plugin.key : undefined,
    model.model,
    model.channel,
    model.config,
  );
  const seconds = options.durationRange?.max ?? Math.max(0, ...options.durations);
  return [
    model.config?.promptFormat === "seedance"
      ? "Seedance"
      : model.config?.promptFormat === "h3"
        ? "MiniMax H3"
        : "",
    options.references.image &&
      t("dramaInternal.startModel.referenceImages", locale).replace(
        "{count}",
        String(options.references.image),
      ),
    options.references.audio && t("dramaInternal.startModel.referenceAudio", locale),
    seconds && `≤${seconds}s`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function DramaStartModel({
  container,
  kind,
  prefix,
  label,
  defaultLabel,
  fallback,
  models,
  plugins,
  issues,
  loading,
  value,
  change,
}: {
  container: RefObject<HTMLDialogElement | null>;
  kind: "text" | "video" | "image";
  prefix?: string;
  label?: string;
  defaultLabel?: string;
  fallback?: ProviderView;
  models: ProviderView[];
  plugins: PluginView[];
  issues?: Map<string, string>;
  loading: boolean;
  value: string;
  change: (id: string) => void;
}) {
  const locale = useLocale();
  const effectiveDefaultLabel = defaultLabel ?? t("dramaInternal.startModel.followDefault", locale);
  const text = kind === "text";
  const kindLabel =
    kind === "text"
      ? t("dramaInternal.startModel.kindText", locale)
      : kind === "video"
        ? t("dramaInternal.startModel.kindVideo", locale)
        : t("dramaInternal.startModel.kindImage", locale);
  const selected = models.find((model) => model.id === value);
  const shown =
    selected ??
    (text && value ? undefined : (fallback ?? models.find((model) => !issues?.get(model.id))));
  const name =
    shown?.config?.name ??
    shown?.label ??
    (text
      ? value
        ? `${value}${loading ? "" : t("dramaInternal.startModel.disabledSuffix", locale)}`
        : t("dramaInternal.startModel.agentModel", locale)
      : loading
        ? t("dramaInternal.startModel.loadingModels", locale)
        : effectiveDefaultLabel);
  return (
    <FieldMenu
      container={container}
      label={
        label ??
        t("dramaInternal.startModel.modelLabel", locale)
          .replace("{prefix}", prefix ?? "")
          .replace("{kind}", kindLabel)
      }
      kind={text ? "agent" : "media"}
      value={prefix ? `${prefix} · ${name}` : name}
      icon={shown && <ShotModelLogo logo={shown.config?.logo} />}
    >
      {(close) => {
        function choose(id: string) {
          change(id);
          close();
        }
        return (
          <>
            {!text && (
              <button
                type="button"
                className="drama-menu-row"
                aria-pressed={!selected}
                onClick={() => choose("")}
              >
                {effectiveDefaultLabel}
                {!selected && <Check size={16} />}
              </button>
            )}
            {!models.length && (
              <p className="drama-model-empty">
                {loading
                  ? t("dramaInternal.startModel.loading", locale)
                  : t("dramaInternal.startModel.noneAvailable", locale).replace(
                      "{kind}",
                      text ? "Agent" : kindLabel,
                    )}
              </p>
            )}
            {models.map((model, index) => {
              const title = model.config?.name ?? model.label;
              const active = text ? shown?.id === model.id : selected?.id === model.id;
              const issue = issues?.get(model.id);
              const note = issue || (kind === "video" ? videoNote(model, plugins, locale) : "");
              return (
                <button
                  key={model.id}
                  type="button"
                  className="drama-menu-row"
                  aria-label={title}
                  aria-pressed={active}
                  disabled={!!issue}
                  title={issue || undefined}
                  onClick={() => choose(text && index === 0 ? "" : model.id)}
                >
                  <ShotModelLogo logo={model.config?.logo} />
                  <span className="drama-model-name">
                    {title}
                    {note && <small>{note}</small>}
                  </span>
                  {text && index === 0 && (
                    <small>{t("dramaInternal.startModel.default", locale)}</small>
                  )}
                  {active && <Check size={16} />}
                </button>
              );
            })}
          </>
        );
      }}
    </FieldMenu>
  );
}
