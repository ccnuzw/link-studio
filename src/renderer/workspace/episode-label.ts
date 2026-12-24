import type { AppLocale } from "@link-studio/core";
import { getLocale, t } from "../i18n";

export function episodeLabel(numbers: readonly number[] | null, locale: AppLocale = getLocale()) {
  if (!numbers) return t("drama.episodeUncategorized", locale);
  if (!numbers.length) return t("drama.episodeAll", locale);
  const runs: number[][] = [];
  for (const no of [...new Set(numbers)].sort((first, second) => first - second)) {
    const last = runs.at(-1);
    if (last && last.at(-1) === no - 1) last.push(no);
    else runs.push([no]);
  }
  const values = runs
    .map((run) => (run.length === 1 ? String(run[0]) : `${run[0]}–${run.at(-1)}`))
    .join(locale === "en-US" ? ", " : "、");
  return t("drama.episodeRange", locale).replace("{episodes}", values);
}
