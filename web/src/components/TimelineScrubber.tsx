import React, { useState } from "react";
import { TelemetryEvent, ZoneTelemetry } from "../api/types";
import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { Kbd } from "./ui/Kbd";

interface Props {
  totalFramesInBuffer: number;
  currentScrubIndex: number | null; // null means LIVE
  memoryUsageMB: number;
  events: TelemetryEvent[];
  zones: ZoneTelemetry[];
  isLive: boolean;
  onSeek: (frameIndex: number | null) => void;
}

export const TimelineScrubber: React.FC<Props> = ({
  totalFramesInBuffer,
  currentScrubIndex,
  memoryUsageMB,
  events,
  zones,
  isLive,
  onSeek,
}) => {
  const maxIdx = Math.max(0, totalFramesInBuffer - 1);
  const activeValue = currentScrubIndex !== null ? currentScrubIndex : maxIdx;
  const [hoverPosition, setHoverPosition] = useState<{ xPct: number; frame: number } | null>(null);

  const handleStepFrame = (delta: number) => {
    const next = Math.max(0, Math.min(maxIdx, activeValue + delta));
    onSeek(next >= maxIdx ? null : next);
  };

  return (
    <div className="bg-surface/90 dark:bg-slate-950/90 border border-[var(--border-base)] rounded-2xl p-3.5 space-y-2.5 shadow-xl font-sans select-none">
      {/* Top Status & Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <button
            onClick={() => onSeek(null)}
            className={`px-3 py-1 rounded-full text-[11px] font-bold tracking-wider uppercase transition-all duration-150 flex items-center gap-1.5 cursor-pointer shadow-sm ${
              isLive
                ? "bg-emerald-600 text-white shadow-[0_0_12px_rgba(16,185,129,0.4)]"
                : "bg-slate-800 text-slate-400 hover:text-white"
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isLive ? "bg-white animate-pulse" : "bg-slate-500"
              }`}
            />
            <span>LIVE</span>
          </button>

          {!isLive && (
            <span className="text-[11px] font-mono text-amber-400 bg-amber-950/60 px-2.5 py-0.5 rounded-lg border border-amber-800 flex items-center gap-1.5">
              <span>SCRUBBING BUFFER: #{activeValue}</span>
              <button
                onClick={() => onSeek(null)}
                className="hover:text-white"
                title="Reset to current"
                aria-label="Reset to current"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </span>
          )}

          {/* Frame Step Controls with Kbd Hints */}
          <div className="flex items-center gap-1 bg-slate-900/60 p-0.5 rounded-lg border border-slate-800">
            <button
              onClick={() => handleStepFrame(-1)}
              disabled={activeValue <= 0}
              className="p-1 rounded text-slate-400 hover:text-white disabled:opacity-30 transition"
              title="Step 1 Frame Back (Left Arrow)"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => handleStepFrame(1)}
              disabled={activeValue >= maxIdx && isLive}
              className="p-1 rounded text-slate-400 hover:text-white disabled:opacity-30 transition"
              title="Step 1 Frame Forward (Right Arrow)"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400">
          <span className="tabular-nums">Buffer: {totalFramesInBuffer} frames</span>
          <span>•</span>
          <span className="tabular-nums">RAM: {memoryUsageMB} MB / 60 MB</span>
        </div>
      </div>

      {/* Scrub Range Slider with Heat Strip and Markers */}
      <div
        className="relative pt-2 pb-1"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
          const frame = Math.round((xPct / 100) * maxIdx);
          setHoverPosition({ xPct, frame });
        }}
        onMouseLeave={() => setHoverPosition(null)}
      >
        {/* Heat strip background for hazardous zones */}
        <div className="absolute top-3 left-0 right-0 h-2.5 rounded-full bg-slate-800/80 overflow-hidden pointer-events-none">
          {zones && zones.length > 0 && (
            <div className="w-full h-full bg-gradient-to-r from-slate-800 via-rose-950/40 to-slate-800" />
          )}
        </div>

        {/* Hover preview tooltip */}
        {hoverPosition && (
          <div
            className="absolute -top-7 transform -translate-x-1/2 z-30 pointer-events-none px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 font-mono text-[10px] shadow-lg"
            style={{ left: `${hoverPosition.xPct}%` }}
          >
            Frame #{hoverPosition.frame}
          </div>
        )}

        {/* Event Pin Markers (Confirmed accident = red diamond, Tentative = yellow dot, Cleared = green) */}
        <div className="absolute top-0 left-0 right-0 h-4 pointer-events-none z-10">
          {events.map((ev, i) => {
            const pct = Math.min(100, Math.max(0, (i / Math.max(1, events.length)) * 100));
            return (
              <div
                key={i}
                style={{ left: `${pct}%` }}
                className={`absolute top-1 transform -translate-x-1/2 ${
                  ev.type === "confirmed"
                    ? "w-2.5 h-2.5 bg-rose-500 rotate-45 shadow-[0_0_8px_rgba(239,68,68,0.8)]"
                    : "w-2 h-2 rounded-full bg-emerald-400"
                }`}
                title={`${ev.type.toUpperCase()} at ${ev.timestamp_ms}ms`}
              />
            );
          })}
        </div>

        <input
          type="range"
          min={0}
          max={maxIdx}
          value={activeValue}
          disabled={totalFramesInBuffer <= 1}
          onChange={(e) => {
            const val = parseInt(e.target.value, 10);
            onSeek(val >= maxIdx ? null : val);
          }}
          className="relative z-20 w-full h-2.5 bg-transparent appearance-none cursor-pointer accent-[var(--accent-primary)] disabled:opacity-30"
        />
      </div>

      {/* Footer with Keycap Hints */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 font-mono">
        <span>-60s (Oldest Buffered)</span>
        <div className="hidden sm:flex items-center gap-3 text-slate-500">
          <span className="flex items-center gap-1">
            <Kbd size="sm">Space</Kbd> Play/Pause
          </span>
          <span className="flex items-center gap-1">
            <Kbd size="sm">←/→</Kbd> Step Frame
          </span>
          <span className="flex items-center gap-1">
            <Kbd size="sm">J/K/L</Kbd> Velocity
          </span>
        </div>
        <span>Now (Latest)</span>
      </div>
    </div>
  );
};
