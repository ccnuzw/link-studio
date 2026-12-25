import { Loader2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { BackdropDialog } from "./backdrop-dialog";

export type DramaCanvasImportContent = "script" | "assets" | "media" | "timeline";
export type DramaCanvasImportScope = {
  episodes: number[];
  content: DramaCanvasImportContent[];
};
export type DramaCanvasImportReport = {
  nodes: number;
  assets: number;
  gaps: string[];
  pending: string[];
};
export type DramaCanvasImportEpisode = { episodeNo: number; title: string };
export type DramaCanvasImportPreview = {
  report: DramaCanvasImportReport;
  sourceRevision: number;
};

const contentOptions: Array<{ key: DramaCanvasImportContent; label: string; detail: string }> = [
  { key: "script", label: "剧本", detail: "所选分集的当前剧本文本" },
  { key: "assets", label: "资产", detail: "共用与分集人物、场景、道具及历史" },
  { key: "media", label: "媒体", detail: "故事板、已选视频和最终成片" },
  { key: "timeline", label: "时间线", detail: "保存的剪辑配方及其引用素材" },
];

export function DramaCanvasImportDialog({
  episodes,
  preview,
  create,
  close,
}: {
  episodes: readonly DramaCanvasImportEpisode[];
  preview: (scope: DramaCanvasImportScope) => Promise<DramaCanvasImportPreview>;
  create: (
    scope: DramaCanvasImportScope,
    sourceRevision: number,
    allowGaps: boolean,
  ) => Promise<boolean>;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selectedEpisodes, setSelectedEpisodes] = useState(
    () => new Set(episodes.map((episode) => episode.episodeNo)),
  );
  const [content, setContent] = useState<DramaCanvasImportContent[]>(
    contentOptions.map(({ key }) => key),
  );
  const [current, setCurrent] = useState<DramaCanvasImportPreview>();
  const [previewError, setPreviewError] = useState("");
  const [allowGaps, setAllowGaps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const request = useRef(0);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const scope = useMemo<DramaCanvasImportScope>(() => {
    const selected = episodes.filter((episode) => selectedEpisodes.has(episode.episodeNo));
    return {
      episodes:
        selected.length === episodes.length ? [] : selected.map((episode) => episode.episodeNo),
      content,
    };
  }, [content, episodes, selectedEpisodes]);

  useEffect(() => {
    const id = ++request.current;
    setBusy(true);
    setPreviewError("");
    setAllowGaps(false);
    void preview(scope)
      .then((value) => {
        if (request.current === id) setCurrent(value);
      })
      .catch((failure) => {
        if (request.current !== id) return;
        setCurrent(undefined);
        setPreviewError(failure instanceof Error ? failure.message : "无法预览导入范围");
      })
      .finally(() => {
        if (request.current === id) setBusy(false);
      });
  }, [preview, scope]);

  const report = current?.report;
  const needsConfirmation = !!(report?.gaps.length || report?.pending.length);
  const nothingSelected = selectedEpisodes.size === 0 || content.length === 0;
  const canCreate =
    !busy &&
    !submitting &&
    !previewError &&
    !!current &&
    !nothingSelected &&
    (report?.nodes ?? 0) > 0 &&
    (!needsConfirmation || allowGaps);

  function toggleEpisode(no: number) {
    setSelectedEpisodes((previous) => {
      const next = new Set(previous);
      if (next.has(no)) next.delete(no);
      else next.add(no);
      return next;
    });
  }

  function toggleContent(key: DramaCanvasImportContent) {
    setContent((previous) =>
      previous.includes(key) ? previous.filter((item) => item !== key) : [...previous, key],
    );
  }

  async function submit() {
    if (!canCreate || !current) return;
    setSubmitting(true);
    setPreviewError("");
    try {
      if (await create(scope, current.sourceRevision, allowGaps)) close();
    } catch (failure) {
      setPreviewError(failure instanceof Error ? failure.message : "创建独立画布失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <BackdropDialog
      ref={dialog}
      className="drama-scripts-dialog drama-canvas-import-dialog"
      aria-label="转为独立画布"
      onClose={close}
      onCancel={(event) => {
        if (submitting) event.preventDefault();
      }}
      dismiss={submitting ? undefined : close}
    >
      <h2>转为独立画布</h2>
      <p style={{ margin: 0, color: "var(--soft)" }}>
        选择要带走的分集和内容。新画布与短剧完全独立，之后不会自动同步。
      </p>

      <fieldset>
        <legend>分集范围</legend>
        <div className="script-selection">
          <button
            type="button"
            aria-pressed={selectedEpisodes.size === episodes.length}
            onClick={() =>
              setSelectedEpisodes(new Set(episodes.map((episode) => episode.episodeNo)))
            }
          >
            全选
          </button>
          <button type="button" onClick={() => setSelectedEpisodes(new Set())}>
            清空
          </button>
          <small>
            {selectedEpisodes.size} / {episodes.length} 集
          </small>
        </div>
        <div className="script-episodes" style={{ maxHeight: 184 }}>
          <div
            style={{
              position: "static",
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              gap: 6,
            }}
          >
            {episodes.map((episode) => (
              <button
                key={episode.episodeNo}
                type="button"
                aria-pressed={selectedEpisodes.has(episode.episodeNo)}
                onClick={() => toggleEpisode(episode.episodeNo)}
                title={episode.title}
              >
                <span>{String(episode.episodeNo).padStart(2, "0")}</span>
                <span>{episode.title}</span>
              </button>
            ))}
          </div>
        </div>
      </fieldset>

      <fieldset>
        <legend>内容</legend>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 8,
          }}
        >
          {contentOptions.map((option) => {
            const selected = content.includes(option.key);
            return (
              <button
                key={option.key}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleContent(option.key)}
                style={{
                  minHeight: 52,
                  padding: "8px 10px",
                  textAlign: "left",
                  borderColor: selected ? "currentColor" : "var(--line)",
                  background: selected ? "var(--muted)" : "transparent",
                }}
              >
                <b style={{ display: "block", fontWeight: 600 }}>{option.label}</b>
                <small style={{ color: "var(--soft)" }}>{option.detail}</small>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="script-estimate" aria-live="polite">
        {busy ? (
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Loader2 size={16} aria-hidden="true" /> 正在预览…
          </span>
        ) : report ? (
          <span>
            将创建 <b>{report.nodes}</b> 个节点并复制 <b>{report.assets}</b> 个素材引用
          </span>
        ) : (
          <span>选择范围后会先预览，不会修改源短剧。</span>
        )}
      </div>

      {!!report?.pending.length && (
        <div role="note">
          <div>
            <b>仍在生成</b>
            {report.pending.map((item) => (
              <div key={item}>{item}</div>
            ))}
          </div>
        </div>
      )}

      {!!report?.gaps.length && (
        <div role="note">
          <div style={{ minWidth: 0 }}>
            <b>有 {report.gaps.length} 项无法完整带走</b>
            {report.gaps.map((item) => (
              <div key={item}>{item}</div>
            ))}
          </div>
        </div>
      )}

      {needsConfirmation && (
        <label style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
          <input
            type="checkbox"
            checked={allowGaps}
            onChange={(event) => setAllowGaps(event.target.checked)}
          />
          我已确认上述内容不会完整导入，仍创建独立画布
        </label>
      )}
      {previewError && <div role="alert">{previewError}</div>}
      {nothingSelected && <div role="alert">至少选择一集和一种内容。</div>}

      <footer>
        <button type="button" onClick={close} disabled={submitting}>
          取消
        </button>
        <button type="button" onClick={() => void submit()} disabled={!canCreate}>
          {submitting && <Loader2 size={16} aria-hidden="true" />}
          创建独立画布
        </button>
      </footer>
      <button
        type="button"
        className="script-close"
        aria-label="关闭"
        onClick={close}
        disabled={submitting}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </BackdropDialog>
  );
}
