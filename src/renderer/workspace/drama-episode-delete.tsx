import { AlertDialog } from "@base-ui/react/alert-dialog";
import { ContextMenu } from "@base-ui/react/context-menu";
import { Loader2, Trash2 } from "lucide-react";
import { type ReactElement, useState } from "react";
import { t, useLocale } from "../i18n";
import { DramaNotice } from "./drama-studio-status";

export interface EpisodeDeletion {
  no: number;
  title: string;
  segments: number;
  total: number;
  order: number;
}

export function EpisodeMenu({
  button,
  blocked,
  select,
}: {
  button: ReactElement;
  blocked: string;
  select: () => void;
}) {
  const locale = useLocale();
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger render={button} />
      <ContextMenu.Portal>
        <ContextMenu.Positioner
          side="right"
          sideOffset={0}
          align="start"
          alignOffset={4}
          className="drama-episode-menu-position"
        >
          <ContextMenu.Popup className="drama-episode-menu">
            <ContextMenu.Item disabled={!!blocked} title={blocked || undefined} onClick={select}>
              <Trash2 size={16} />
              {t("dramaInternal.episodeDelete.delete", locale)}
            </ContextMenu.Item>
          </ContextMenu.Popup>
        </ContextMenu.Positioner>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

export function EpisodeDeleteDialog({
  target,
  blocked,
  remove,
  close,
}: {
  target: EpisodeDeletion;
  blocked: string;
  remove: () => Promise<void>;
  close: () => void;
}) {
  const locale = useLocale();
  const { no, title, segments, total } = target;
  const description =
    t("dramaInternal.episodeDelete.descriptionBase", locale) +
    (segments
      ? t("dramaInternal.episodeDelete.descriptionSegments", locale).replace(
          "{count}",
          String(segments),
        )
      : "") +
    (no === total
      ? ""
      : no + 1 === total
        ? t("dramaInternal.episodeDelete.descriptionShiftOne", locale)
            .replace("{from}", String(total))
            .replace("{to}", String(no))
        : t("dramaInternal.episodeDelete.descriptionShiftRange", locale)
            .replace("{fromStart}", String(no + 1))
            .replace("{fromEnd}", String(total))
            .replace("{toStart}", String(no))
            .replace("{toEnd}", String(total - 1)));
  return (
    <DramaDeleteDialog
      title={t("dramaInternal.episodeDelete.title", locale)
        .replace("{episode}", String(no))
        .replace(
          "{title}",
          title.trim()
            ? t("dramaInternal.episodeDelete.titleName", locale).replace("{title}", title.trim())
            : "",
        )}
      description={description}
      blocked={blocked}
      remove={remove}
      close={close}
    />
  );
}

export function DramaDeleteDialog({
  title,
  description,
  blocked,
  remove,
  close,
}: {
  title: string;
  description: string;
  blocked?: string;
  remove: () => Promise<void>;
  close: () => void;
}) {
  const locale = useLocale();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <AlertDialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <AlertDialog.Portal className="storyboard-layer drama-delete-layer">
        <AlertDialog.Backdrop className="shot-confirm-backdrop" />
        <AlertDialog.Popup className="shot-confirm drama-delete-confirm">
          <AlertDialog.Title render={(props) => <h3 {...props}>{props.children}</h3>}>
            {title}
          </AlertDialog.Title>
          <AlertDialog.Description>{description}</AlertDialog.Description>
          {(error || blocked) && <DramaNotice tone="error">{blocked || error}</DramaNotice>}
          <div>
            <AlertDialog.Close disabled={busy}>
              {t("dramaInternal.common.cancel", locale)}
            </AlertDialog.Close>
            <button
              type="button"
              data-destructive
              disabled={busy || !!blocked}
              onClick={async () => {
                if (busy) return;
                setBusy(true);
                setError("");
                try {
                  await remove();
                  close();
                } catch (failure) {
                  setError(
                    failure instanceof Error
                      ? failure.message
                      : t("dramaInternal.episodeDelete.deleteFailed", locale),
                  );
                  setBusy(false);
                }
              }}
            >
              {busy && <Loader2 size={16} aria-hidden="true" />}
              {t("dramaInternal.episodeDelete.delete", locale)}
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
