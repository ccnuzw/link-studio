import {
  CloudCheck,
  Download,
  Grid2x2,
  LoaderCircle,
  Redo2,
  TriangleAlert,
  Type,
  Undo2,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { t, useLocale } from "../i18n";

const tap = { scale: 0.96 };

export function DirectorTool({
  title,
  active,
  wide,
  disabled,
  onClick,
  children,
}: {
  title: string;
  active?: boolean;
  wide?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <motion.button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      whileTap={disabled ? undefined : tap}
      className={wide ? "director-tool wide" : "director-tool"}
      onClick={onClick}
    >
      {children}
    </motion.button>
  );
}

export function DirectorHeader({
  label,
  undo,
  redo,
  snap,
  labels,
  toggleSnap,
  toggleLabels,
  status,
  blocked,
  onExport,
  close,
}: {
  label: string;
  undo?: () => void;
  redo?: () => void;
  snap: boolean;
  labels: boolean;
  toggleSnap: () => void;
  toggleLabels: () => void;
  status: string;
  blocked: string | null;
  onExport: () => void;
  close: () => void;
}) {
  const locale = useLocale();
  const saving = status === t("directorAssets.status.saving", locale),
    oversize = !saving && status !== t("directorAssets.status.saved", locale);
  return (
    <header className="director-header">
      <span className="director-title">{label}</span>
      <DirectorTool
        title={t("directorAssets.header.undo", locale)}
        disabled={!undo}
        onClick={() => undo?.()}
      >
        <Undo2 />
      </DirectorTool>
      <DirectorTool
        title={t("directorAssets.header.redo", locale)}
        disabled={!redo}
        onClick={() => redo?.()}
      >
        <Redo2 />
      </DirectorTool>
      <span className="director-tool-rule" />
      <DirectorTool
        title={t("directorAssets.header.snapHint", locale)}
        active={snap}
        wide
        onClick={toggleSnap}
      >
        <Grid2x2 />
        {t("directorAssets.header.snap", locale)}
      </DirectorTool>
      <DirectorTool
        title={t("directorAssets.header.labelsHint", locale)}
        active={labels}
        wide
        onClick={toggleLabels}
      >
        <Type />
        {t("directorAssets.header.labels", locale)}
      </DirectorTool>
      <span className="director-header-spacer" />
      <span
        role="status"
        data-oversize={oversize || undefined}
        title={oversize ? status : undefined}
      >
        {saving ? (
          <LoaderCircle className="director-saving" />
        ) : oversize ? (
          <TriangleAlert />
        ) : (
          <CloudCheck />
        )}
        {oversize ? t("directorAssets.status.tooLargeUnsaved", locale) : status}
      </span>
      <motion.button
        type="button"
        className="director-open-export"
        disabled={!!blocked}
        whileTap={blocked ? undefined : tap}
        onClick={onExport}
        title={blocked ?? t("directorAssets.export.title", locale)}
      >
        <Download />
        {t("directorAssets.header.export", locale)}
      </motion.button>
      <DirectorTool title={t("directorAssets.header.closeAutoSave", locale)} onClick={close}>
        <X />
      </DirectorTool>
    </header>
  );
}
