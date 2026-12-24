import { requirePresent } from "@link-studio/core";
import { AudioLines, Box, Grid2x2, Image as ImageIcon, User, X } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { t, useLocale } from "../i18n";
import { DramaNotice } from "./drama-studio-status";
import type { dramaVideoInput } from "./drama-video-input";

type Plan = ReturnType<typeof dramaVideoInput>;

function ReferenceIcon({
  item,
  projectHandle,
}: {
  item: { kind: string; thumbnail?: string };
  projectHandle: string;
}) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true;
    setUrl("");
    if (item.thumbnail)
      void window.desktop.projects
        .getAssetPreview({ projectHandle, assetId: item.thumbnail })
        .then((result) => {
          if (live && result.ok) setUrl(result.value.url);
        });
    return () => {
      live = false;
    };
  }, [item.thumbnail, projectHandle]);
  const Icon =
    item.kind === "board"
      ? Grid2x2
      : item.kind === "audio"
        ? AudioLines
        : item.kind === "character"
          ? User
          : item.kind === "prop"
            ? Box
            : ImageIcon;
  return (
    <i aria-hidden="true">
      {url ? <img src={url} alt="" draggable={false} /> : <Icon size={14} />}
    </i>
  );
}

export function DramaReferenceBar({
  plan,
  projectHandle,
  setBoardOff,
}: {
  plan: Plan;
  projectHandle: string;
  setBoardOff: (off: boolean) => void;
}) {
  const locale = useLocale();
  const player = useRef<HTMLAudioElement | null>(null);
  const request = useRef(0);
  const [problem, setProblem] = useState("");
  useEffect(
    () => () => {
      request.current++;
      player.current?.pause();
    },
    [projectHandle],
  );
  async function listen(assetId: string) {
    const sequence = ++request.current;
    player.current?.pause();
    setProblem("");
    try {
      const result = await window.desktop.projects.getAssetPreview({ projectHandle, assetId });
      if (sequence !== request.current) return;
      if (!result.ok) throw Error(result.error.message);
      const audio = new Audio(result.value.url);
      player.current = audio;
      await audio.play();
    } catch {
      if (sequence === request.current)
        setProblem(t("dramaInternal.reference.listenFailed", locale));
    }
  }
  return (
    <section className="drama-ref-bar" aria-label={t("dramaInternal.reference.label", locale)}>
      <header>
        {t("dramaInternal.reference.title", locale)}{" "}
        {plan.counts.imageMax > 0 && (
          <small>
            {t("dramaInternal.reference.images", locale)} {plan.counts.images}/
            {plan.counts.imageMax}
          </small>
        )}
        {plan.counts.audios > 0 && (
          <small>
            {t("dramaInternal.reference.audio", locale)} {plan.counts.audios}/{plan.counts.audioMax}
          </small>
        )}
      </header>
      <div>
        {plan.board.state === "none" ? (
          <span className="drama-board-empty">
            <Grid2x2 size={14} />
            {t("dramaInternal.reference.boardUnused", locale)}
          </span>
        ) : (
          <span
            className="drama-board-chip"
            data-state={plan.board.state}
            title={plan.board.reason || undefined}
          >
            <ReferenceIcon
              item={{ kind: "board", thumbnail: plan.board.thumbnail }}
              projectHandle={projectHandle}
            />
            {t("dramaInternal.reference.board", locale)}
            {plan.board.state === "stale" && (
              <small>{t("dramaInternal.reference.expired", locale)}</small>
            )}
            {plan.board.state === "unsupported" && (
              <small>{t("dramaInternal.reference.notIncluded", locale)}</small>
            )}
            {plan.board.state === "off" ? (
              <button type="button" onClick={() => setBoardOff(false)}>
                {t("dramaInternal.reference.include", locale)}
              </button>
            ) : (
              <button
                type="button"
                aria-label={t("dramaInternal.reference.excludeBoard", locale)}
                title={t("dramaInternal.reference.excludeBoard", locale)}
                onClick={() => setBoardOff(true)}
              >
                <X size={12} />
              </button>
            )}
          </span>
        )}
        {plan.refs.map((item) => (
          <Fragment key={item.id}>
            <span
              role="img"
              aria-label={`${item.label} · ${item.state}`}
              data-dead={item.stateKey === "invalid"}
            >
              <ReferenceIcon item={item} projectHandle={projectHandle} />
              <span>{item.label}</span>
              {item.stateKey === "audio" ? (
                <AudioLines size={14} aria-label={t("dramaInternal.reference.audioRef", locale)} />
              ) : (
                item.stateKey !== "image" && <small>{item.state}</small>
              )}
              {item.truncated && <small>{t("dramaInternal.reference.truncated", locale)}</small>}
              {item.voice && !item.voiceId && <small>{item.voice}</small>}
            </span>
            {item.voiceId && (
              <button
                type="button"
                aria-label={t("dramaInternal.reference.listenLabel", locale).replace(
                  "{name}",
                  () => item.label,
                )}
                title={t("dramaInternal.reference.listenHint", locale)}
                onClick={() => void listen(requirePresent(item.voiceId, "item.voiceId"))}
              >
                <i aria-hidden="true">
                  <AudioLines size={14} />
                </i>
                {item.label} · {t("dramaInternal.reference.voice", locale)}
              </button>
            )}
          </Fragment>
        ))}
      </div>
      {problem && <DramaNotice tone="error">{problem}</DramaNotice>}
    </section>
  );
}
