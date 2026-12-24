import { AlertDialog } from "@base-ui/react/alert-dialog";
import { t, useLocale } from "../i18n";

export function DramaChoiceContent<Key extends string>({
  title,
  description,
  stats,
  note,
  options,
  select,
  cancel,
}: {
  title: string;
  description?: string;
  stats?: { label: string; value: number }[];
  note?: string;
  options: { key: Key; label: string; count?: number }[];
  select: (key: Key) => void;
  cancel: () => void;
}) {
  const locale = useLocale();
  return (
    <>
      <header>
        <AlertDialog.Title>{title}</AlertDialog.Title>
        <AlertDialog.Description render={<section />}>
          {description}
          {stats && (
            <span className="studio-batch-stats">
              {stats.map((item) => (
                <span key={item.label}>
                  {item.label} <b>{item.value}</b>
                </span>
              ))}
            </span>
          )}
          {note && <small>{note}</small>}
        </AlertDialog.Description>
      </header>
      <section className="studio-batch-choices">
        {options.map((option, index) => (
          <button
            type="button"
            data-primary={index === 0 || undefined}
            key={option.key}
            onClick={() => select(option.key)}
          >
            <span>{option.label}</span>
            {option.count !== undefined && (
              <small>
                {t("dramaInternal.choice.count", locale).replace("{count}", String(option.count))}
              </small>
            )}
          </button>
        ))}
      </section>
      <footer>
        <button type="button" onClick={cancel}>
          {t("dramaInternal.choice.cancel", locale)}
        </button>
      </footer>
    </>
  );
}
