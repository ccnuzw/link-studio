import { Popover } from "@base-ui/react/popover";
import { dramaStyles } from "@link-studio/core";
import { Check, ChevronDown, Pencil } from "lucide-react";
import { type ReactNode, type RefObject, useState } from "react";
import { t, useLocale } from "../i18n";
import { DramaNotice } from "./drama-studio-status";

const posters = import.meta.glob<string>("./drama-style-assets/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});
type Container = RefObject<HTMLDialogElement | null>;
function showFieldLayer(element: HTMLDivElement | null) {
  if (element?.isConnected && !element.matches(":popover-open")) element.showPopover();
}

export function FieldMenu({
  container,
  label,
  value,
  kind,
  icon,
  locked,
  title,
  changed,
  children,
}: {
  container: Container;
  label: string;
  value: string;
  kind: string;
  icon?: ReactNode;
  locked?: boolean;
  title?: string;
  changed?: (open: boolean) => void;
  children: (close: () => void) => ReactNode;
}) {
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  function toggle(next: boolean) {
    if (next !== open) changed?.(next);
    setOpen(next);
  }
  return (
    <Popover.Root open={open} onOpenChange={toggle}>
      <Popover.Trigger
        type="button"
        className="drama-field-trigger"
        aria-label={label}
        data-unconfirmed={
          (kind === "source" && value === t("dramaInternal.startStyle.choose", locale)) || undefined
        }
        disabled={locked}
        title={locked ? t("dramaInternal.startStyle.originalEpisodes", locale) : title}
      >
        {icon}
        <span>{value}</span>
        <ChevronDown size={16} />
      </Popover.Trigger>
      <Popover.Portal
        container={container}
        className="drama-field-portal"
        popover="manual"
        ref={showFieldLayer}
      >
        <Popover.Positioner
          className="drama-menu-position"
          align="start"
          sideOffset={6}
          positionMethod="absolute"
          collisionBoundary={document.documentElement}
          collisionAvoidance={{ side: "none", align: "shift", fallbackAxisSide: "none" }}
        >
          <Popover.Popup aria-label={label} className="drama-field-menu" data-kind={kind}>
            {children(() => toggle(false))}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function DramaStartStyle({
  container,
  genre,
  styleKey,
  custom,
  seconds,
  script,
  lockedUnits,
  onGenre,
  onStyle,
  onCustom,
  onSeconds,
}: {
  container: Container;
  genre: string;
  styleKey: string;
  custom: string;
  seconds: string;
  script: boolean;
  lockedUnits?: number;
  onGenre: (value: string) => void;
  onStyle: (value: string) => void;
  onCustom: (value: string) => void;
  onSeconds: (value: string) => void;
}) {
  const locale = useLocale();
  const [draft, setDraft] = useState(seconds);
  const [input, setInput] = useState(seconds);
  const valid = (value: string) =>
    Number.isInteger(Number(value)) && Number(value) >= 30 && Number(value) <= 180;
  function pickSeconds(value: string) {
    setInput(value);
    if (valid(value)) setDraft(String(Number(value)));
  }
  return (
    <div className="drama-start-field">
      <span>{t("dramaInternal.startStyle.style", locale)}</span>
      <div className="drama-start-chips">
        <FieldMenu
          container={container}
          label={t("dramaInternal.startStyle.genre", locale)}
          kind="genre"
          value={
            dramaStyles.genres.find((item) => item.key === genre)?.name ??
            t("dramaInternal.startStyle.genre", locale)
          }
        >
          {(close) => (
            <>
              <div className="drama-genre-grid">
                {dramaStyles.genres.map((item) => (
                  <button
                    type="button"
                    className="drama-menu-row"
                    key={item.key}
                    aria-pressed={genre === item.key}
                    onClick={() => {
                      onGenre(item.key);
                      close();
                    }}
                  >
                    {item.name}
                    {genre === item.key && <Check size={16} />}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="drama-menu-row"
                onClick={() => {
                  onGenre("");
                  close();
                }}
              >
                {t("dramaInternal.startStyle.unspecified", locale)}
              </button>
            </>
          )}
        </FieldMenu>
        <FieldMenu
          container={container}
          label={t("dramaInternal.startStyle.visualStyle", locale)}
          kind="style"
          value={
            styleKey === "custom"
              ? t("dramaInternal.startStyle.customVisualStyle", locale)
              : (dramaStyles.styles.find((item) => item.key === styleKey)?.name ??
                t("dramaInternal.startStyle.visualStyle", locale))
          }
        >
          {() => (
            <>
              <div className="drama-style-grid">
                {dramaStyles.styles.map((item) => (
                  <button
                    type="button"
                    key={item.key}
                    aria-pressed={styleKey === item.key}
                    title={item.prompt}
                    onClick={() => onStyle(item.key)}
                  >
                    <div className="drama-style-poster">
                      <img
                        src={posters[`./drama-style-assets/${item.key}.webp`]}
                        alt={t("dramaInternal.startStyle.previewAlt", locale).replace(
                          "{name}",
                          item.name,
                        )}
                        width={640}
                        height={400}
                        loading="lazy"
                        decoding="async"
                      />
                    </div>
                    <span>{item.name}</span>
                  </button>
                ))}
                <button
                  type="button"
                  aria-pressed={styleKey === "custom"}
                  onClick={() => onStyle("custom")}
                >
                  <i>
                    <Pencil size={16} />
                  </i>
                  <span>{t("dramaInternal.startStyle.custom", locale)}</span>
                </button>
              </div>
              {styleKey === "custom" && (
                <textarea
                  aria-label={t("dramaInternal.startStyle.customVisualStyle", locale)}
                  maxLength={500}
                  placeholder={t("dramaInternal.startStyle.customPlaceholder", locale)}
                  value={custom}
                  onChange={(event) => onCustom(event.currentTarget.value)}
                />
              )}
            </>
          )}
        </FieldMenu>
        <FieldMenu
          container={container}
          label={t("dramaInternal.startStyle.episodeDuration", locale)}
          kind="seconds"
          locked={lockedUnits !== undefined}
          value={
            lockedUnits !== undefined
              ? t("dramaInternal.startStyle.lockedDuration", locale).replace(
                  "{count}",
                  String(lockedUnits),
                )
              : t("dramaInternal.startStyle.durationValue", locale)
                  .replace("{seconds}", seconds)
                  .replace(
                    "{reference}",
                    script ? t("dramaInternal.startStyle.referenceSuffix", locale) : "",
                  )
          }
          changed={(open) => {
            if (open) {
              setDraft(seconds);
              setInput(seconds);
            } else onSeconds(draft);
          }}
        >
          {() => (
            <>
              <div className="drama-seconds-list">
                {[60, 90, 120, 180].map((value) => (
                  <button
                    type="button"
                    className="drama-menu-row"
                    aria-pressed={Number(draft) === value}
                    key={value}
                    onClick={() => pickSeconds(String(value))}
                  >
                    {t("dramaInternal.startStyle.secondsPerEpisode", locale).replace(
                      "{seconds}",
                      String(value),
                    )}
                    {Number(draft) === value && <Check size={16} />}
                  </button>
                ))}
              </div>
              <label className="drama-custom-seconds">
                {t("dramaInternal.startStyle.customDuration", locale)}
                <span>
                  <input
                    type="number"
                    aria-label={t("dramaInternal.startStyle.customDurationAria", locale)}
                    min={30}
                    max={180}
                    step={1}
                    aria-invalid={!!input && !valid(input)}
                    value={input}
                    onChange={(event) => pickSeconds(event.currentTarget.value)}
                  />{" "}
                  {t("dramaInternal.startStyle.secondsPerEpisodeSuffix", locale)}
                </span>
              </label>
              {!!input && !valid(input) && (
                <DramaNotice tone="error">
                  {t("dramaInternal.startStyle.durationInvalid", locale)}
                </DramaNotice>
              )}
            </>
          )}
        </FieldMenu>
      </div>
    </div>
  );
}
