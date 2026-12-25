import { useEffect, useState } from "react";

const previewRetryDelays = [2000, 4000, 8000, 16000, 25000] as const;

export function LocalVideoPoster({
  assetId,
  projectHandle,
  library = false,
  onSettledChange,
}: {
  assetId: string;
  projectHandle: string;
  library?: boolean;
  onSettledChange?: (settled: boolean) => void;
}) {
  const [image, setImage] = useState<string>();
  useEffect(() => {
    let current = true;
    let retryTimer: number | undefined;
    setImage(undefined);
    onSettledChange?.(false);

    const stop = () => {
      if (!current) return;
      setImage(undefined);
      onSettledChange?.(true);
    };
    const request = (attempt: number) => {
      void window.desktop.projects
        .getAssetPreview({
          projectHandle,
          assetId,
          variant: "poster",
          ...(library && { library: true }),
        })
        .then(
          (result) => {
            if (!current) return;
            if (result.ok) {
              setImage(result.value.url);
              return;
            }
            const transient = result.error.retryable || result.error.code === "ASSET_READ_FAILED";
            const delay = previewRetryDelays[attempt];
            if (!transient || delay === undefined) {
              stop();
              return;
            }
            retryTimer = window.setTimeout(() => request(attempt + 1), delay);
          },
          () => {
            if (!current) return;
            const delay = previewRetryDelays[attempt];
            if (delay === undefined) {
              stop();
              return;
            }
            retryTimer = window.setTimeout(() => request(attempt + 1), delay);
          },
        );
    };
    request(0);
    return () => {
      current = false;
      clearTimeout(retryTimer);
    };
  }, [assetId, projectHandle, onSettledChange, library]);
  if (image)
    return (
      <img
        className="local-video-poster"
        src={image}
        alt=""
        draggable={false}
        onLoad={() => onSettledChange?.(true)}
        onError={() => {
          setImage(undefined);
          onSettledChange?.(true);
        }}
      />
    );
  return (
    <span className="local-video-placeholder">
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M3 7.2A2.2 2.2 0 0 1 5.2 5h9.6A2.2 2.2 0 0 1 17 7.2v9.6A2.2 2.2 0 0 1 14.8 19H5.2A2.2 2.2 0 0 1 3 16.8V7.2Z" />
        <path d="m19.4 9.3 1.6-1.1v7.6l-1.6-1.1a1.6 1.6 0 0 1-.7-1.3v-2.8c0-.5.3-1 .7-1.3Z" />
      </svg>
    </span>
  );
}
