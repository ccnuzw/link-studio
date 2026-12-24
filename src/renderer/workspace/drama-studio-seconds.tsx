import { Popover } from "@base-ui/react/popover";
import { ChevronDown, MonitorPlay, Timer } from "lucide-react";
import { type ReactNode, useState } from "react";
import { t, useLocale } from "../i18n";

const choices = [3, 4, 5, 6, 8, 10, 12, 15, 20, 30];

export function BarPicker({
  name,
  title,
  icon,
  label,
  disabled,
  modelMenu,
  resolutionMenu,
  children,
}: {
  name: string;
  title?: string;
  icon: ReactNode;
  label: string;
  disabled?: boolean;
  modelMenu?: boolean;
  resolutionMenu?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        className="studio-seconds-chip"
        data-model={modelMenu || undefined}
        disabled={disabled}
        title={title}
      >
        {icon}
        <span>{label}</span>
        <ChevronDown size={16} opacity={0.5} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          align="start"
          sideOffset={6}
          collisionAvoidance={{ side: "none", align: "shift", fallbackAxisSide: "none" }}
          className="studio-seconds-position"
          data-model={modelMenu || undefined}
        >
          <Popover.Popup
            className="studio-seconds-menu"
            aria-label={name}
            data-model={modelMenu || undefined}
            data-resolution={resolutionMenu || undefined}
          >
            {children(() => setOpen(false))}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function StudioSegmentSeconds({
  seconds,
  max,
  ratio,
  disabled,
  change,
  resolutionField,
  resolution,
  pickResolution,
}: {
  seconds: number;
  max: number;
  ratio?: string;
  disabled?: boolean;
  change: (seconds: number) => void;
  resolutionField?: { label: string; choices: readonly string[]; defaultValue?: string };
  resolution?: string;
  pickResolution?: (value: string) => void;
}) {
  const locale = useLocale();
  const hit = resolutionField?.choices.find(
    (value) => value === (resolution || resolutionField.defaultValue),
  );
  const options = [...new Set([...choices.filter((value) => value <= max), seconds])].sort(
    (left, right) => left - right,
  );
  return (
    <div className="drama-studio-seconds">
      <BarPicker
        name={t("dramaInternal.segmentSeconds.duration", locale)}
        icon={<Timer size={16} />}
        label={`${seconds}s`}
        disabled={disabled}
        title={t("dramaInternal.segmentSeconds.durationTitle", locale).replace(
          "{max}",
          String(max),
        )}
      >
        {(close) =>
          options.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={value === seconds}
              data-warning={value > max || undefined}
              onClick={() => {
                close();
                change(value);
              }}
            >
              {value}s
              {value > max && <small>{t("dramaInternal.segmentSeconds.overLimit", locale)}</small>}
            </button>
          ))
        }
      </BarPicker>
      {resolutionField && pickResolution && (
        <BarPicker
          resolutionMenu
          name={t("dramaInternal.segmentSeconds.resolution", locale)}
          label={
            hit ??
            resolutionField.defaultValue ??
            t("dramaInternal.segmentSeconds.resolution", locale)
          }
          icon={<MonitorPlay size={16} />}
        >
          {(close) => (
            <>
              <div className="studio-resolution-label">{resolutionField.label}</div>
              {resolutionField.choices.map((value) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={value === hit}
                  onClick={() => {
                    close();
                    pickResolution(value);
                  }}
                >
                  {value}
                </button>
              ))}
            </>
          )}
        </BarPicker>
      )}
      <span className="studio-ratio">
        {ratio || t("dramaInternal.segmentSeconds.ratioUnset", locale)}
      </span>
    </div>
  );
}
