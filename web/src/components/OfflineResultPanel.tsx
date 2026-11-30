import React, { useEffect, useState } from "react";
import { Film } from "lucide-react";
import { api } from "../api/client";
import { useSessionStore } from "../store/useSessionStore";
import { useShallow } from "zustand/react/shallow";
import { GlassCard } from "./ui/GlassCard";

export const OfflineResultPanel: React.FC = () => {
  const { source, status, sessionId, telemetry } = useSessionStore(
    useShallow((state) => ({
      source: state.source,
      status: state.status,
      sessionId: state.sessionId,
      telemetry: state.telemetry,
    }))
  );
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (source !== "upload" || status !== "finished" || !sessionId) {
      setVideoUrl(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setLoading(true);
    setError(null);
    api
      .getProcessedSessionOutput(sessionId)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setVideoUrl(objectUrl);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [sessionId, source, status]);

  if (source !== "upload" || !sessionId) return null;

  if (status !== "finished") {
    const frame = telemetry?.frame_idx ?? 0;
    const total = telemetry?.total_frames ?? null;
    const progress = total && total > 0 ? Math.min(100, Math.round((frame / total) * 100)) : null;
    return (
      <GlassCard className="p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Film className="h-4 w-4 text-cyan-400" />
          Processing every video frame offline
        </div>
        <div className="mt-2 text-xs text-slate-400">
          {progress === null ? `Analyzed frame ${frame}` : `Frame ${frame} of ${total} (${progress}%)`}
        </div>
        {progress !== null && (
          <div
            className="mt-2 h-2 overflow-hidden rounded-full bg-slate-900"
            role="progressbar"
            aria-label="Offline video processing progress"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-cyan-400 transition-[width]"
              style={{ width: `${progress}%` }}
            />
          </div>
        )}
      </GlassCard>
    );
  }

  return (
    <GlassCard className="p-4">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
        <Film className="h-4 w-4 text-cyan-400" />
        Annotated offline result
      </div>
      {loading && <p className="text-sm text-slate-400">Preparing processed video...</p>}
      {error && <p className="text-sm text-rose-300">Could not load the processed video: {error}</p>}
      {videoUrl && (
        <video
          className="w-full rounded-lg bg-black"
          controls
          playsInline
          src={videoUrl}
          aria-label="Annotated processed video"
        />
      )}
    </GlassCard>
  );
};
