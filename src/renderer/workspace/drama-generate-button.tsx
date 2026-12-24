import { Loader2 } from "lucide-react";
import { t, useLocale } from "../i18n";

export function DramaGenerateButton({
  reason,
  busy,
  again,
  credits,
  generate,
}: {
  reason?: string;
  busy?: boolean;
  again?: boolean;
  credits?: number;
  generate?: () => void;
}) {
  const locale = useLocale();
  return (
    <button
      className="drama-studio-generate"
      type="button"
      disabled={!!reason}
      title={reason || t("dramaInternal.generateButton.title", locale)}
      onClick={generate}
    >
      {busy && <Loader2 size={16} />}
      {again
        ? t("dramaInternal.generateButton.again", locale)
        : t("dramaInternal.generateButton.generate", locale)}
      {credits !== undefined && (
        <>
          <span aria-hidden="true">·</span>
          <b>{credits}</b>
        </>
      )}
    </button>
  );
}
