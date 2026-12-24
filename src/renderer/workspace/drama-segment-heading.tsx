import type { DramaDocument } from "@link-studio/core";
import { Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import { t, useLocale } from "../i18n";
import { DramaDeleteDialog } from "./drama-episode-delete";
import type { editorAttempt } from "./drama-segment-status";

type Segment = NonNullable<DramaDocument["segments"]>[number];

export function DramaSegmentHeading({
  handle,
  segment,
  order,
  saved,
  attempt,
}: {
  handle: string;
  segment: Segment;
  order: number;
  saved: (doc: DramaDocument) => void;
  attempt: ReturnType<typeof editorAttempt>;
}) {
  const locale = useLocale();
  const [target, setTarget] = useState<Segment>();
  return (
    <div className="studio-segment-heading">
      <h2>
        {t("dramaInternal.segmentHeading.title", locale)
          .replace("{episode}", String(segment.episode_no))
          .replace("{segment}", String(segment.seq + 1))}
      </h2>
      {attempt.state !== "idle" && (
        <span role="status" className="studio-segment-status" data-state={attempt.state}>
          {attempt.state === "running" && <Loader2 aria-hidden size={12} />}
          {attempt.state === "running"
            ? t("dramaInternal.segmentHeading.generating", locale)
            : attempt.state === "failed"
              ? t("dramaInternal.segmentHeading.failed", locale)
              : t("dramaInternal.segmentHeading.ready", locale)}
        </span>
      )}
      <button
        type="button"
        aria-label={t("dramaInternal.segmentHeading.delete", locale)}
        title={t("dramaInternal.segmentHeading.delete", locale)}
        onClick={() => setTarget(segment)}
      >
        <Trash2 size={16} />
      </button>
      {target && (
        <DramaDeleteDialog
          title={t("dramaInternal.segmentHeading.deleteTitle", locale).replace(
            "{segment}",
            String(target.seq + 1).padStart(2, "0"),
          )}
          description={t("dramaInternal.segmentHeading.deleteDescription", locale)}
          close={() => setTarget(undefined)}
          remove={async () => {
            const result = await window.desktop.projects.drama({
              projectHandle: handle,
              deleteSegment: {
                segmentId: target.id,
                episodeNo: target.episode_no,
                episodeOrder: order,
              },
            });
            if (!result.ok) throw Error(result.error.message);
            if (!result.value) throw Error(t("dramaInternal.segmentHeading.deleteFailed", locale));
            saved(result.value);
          }}
        />
      )}
    </div>
  );
}
