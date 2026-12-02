import React, { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useSessionStore } from "../store/useSessionStore";
import { useShallow } from "zustand/react/shallow";
import { api } from "../api/client";
import { StreamWebSocket } from "../api/websocket";
import { TelemetryMessage, CameraItem, FeedKind } from "../api/types";
import {
  FeedKindBadge,
  resolveCameraAttribution,
  resolveFeedKind,
} from "../components/FeedKindBadge";
import {
  Monitor,
  Maximize2,
  AlertOctagon,
  Car,
  Cpu,
  ArrowUpDown,
  Play,
  Pause,
  Camera,
  Grid2X2,
  Square,
  LayoutGrid,
  Grid3X3,
} from "lucide-react";
import {
  MOCK_TELEMETRY_SEQUENCE,
  createMockFrameBlob,
} from "../mock/mockData";
import { GlassCard, Button, Badge } from "../components/ui";
import { VideoHudOverlay } from "../components/ui/VideoHudOverlay";
import { perfMonitor } from "../utils/perfMonitor";

export const LiveWall: React.FC = () => {
  const navigate = useNavigate();
  const {
    wallLayout,
    setWallLayout,
    tileCameras,
    setTileCameras,
    setActiveCameraId,
    cameraTelemetry,
    isMock,
    devToolsEnabled,
    setDevToolsEnabled,
    setCameraStatus,
    addToast,
    setActiveAttributions,
  } = useSessionStore(
    useShallow((s) => ({
      wallLayout: s.wallLayout,
      setWallLayout: s.setWallLayout,
      tileCameras: s.tileCameras,
      setTileCameras: s.setTileCameras,
      setActiveCameraId: s.setActiveCameraId,
      cameraTelemetry: s.cameraTelemetry,
      isMock: s.isMock,
      devToolsEnabled: s.devToolsEnabled,
      setDevToolsEnabled: s.setDevToolsEnabled,
      setCameraStatus: s.setCameraStatus,
      addToast: s.addToast,
      setActiveAttributions: s.setActiveAttributions,
    }))
  );

  const [cameras, setCameras] = useState<CameraItem[]>([]);
  const [alertsFirst, setAlertsFirst] = useState(true);
  const [selectedTileIndex, setSelectedTileIndex] = useState<number>(0);
  const [maxActiveFeeds, setMaxActiveFeeds] = useState<number>(4);
  const [pausedFeeds, setPausedFeeds] = useState<Record<string, boolean>>({});
  const [wallError, setWallError] = useState<string | null>(null);

  const togglePauseFeed = (camId: string) => {
    setPausedFeeds((prev) => ({ ...prev, [camId]: !prev[camId] }));
  };

  // Load cameras list from API
  useEffect(() => {
    api
      .getCameras()
      .then((cams) => {
        setCameras(cams);
        if (cams.length === 0) {
          setTileCameras([]);
        }
      })
      .catch((e) => console.warn("Failed to load cameras for Live Wall:", e));
  }, [setTileCameras]);

  useEffect(() => {
    const attrs = cameras
      .filter((c) => tileCameras.includes(c.id))
      .map((c) => resolveCameraAttribution(c))
      .filter((a): a is string => Boolean(a));
    setActiveAttributions(attrs);
    return () => setActiveAttributions([]);
  }, [cameras, tileCameras, setActiveAttributions]);

  useEffect(() => {
    let cancelled = false;
    const refreshHealth = async () => {
      try {
        const system = await api.getSystemStatus();
        if (cancelled) return;
        system.sessions.forEach((session) => {
          const health = session.health_state as
            | "connected"
            | "reconnecting"
            | "offline"
            | "running";
          setCameraStatus(session.camera_id, health);
        });
      } catch {
        // Leave the last known camera state in place if status polling fails.
      }
    };
    refreshHealth();
    const interval = window.setInterval(refreshHealth, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [setCameraStatus]);

  // Keyboard navigation for Live Wall
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement;
      if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) return;

      if (e.key === "1") setWallLayout("1");
      else if (e.key === "2") setWallLayout("2");
      else if (e.key === "4") setWallLayout("4");
      else if (e.key === "9") setWallLayout("9");
      else if (e.key === "Enter") {
        const camId = tileCameras[selectedTileIndex];
        if (camId) {
          setActiveCameraId(camId);
          navigate(`/camera/${camId}`);
        }
      } else if (e.key === "ArrowRight") {
        setSelectedTileIndex((i) => (i + 1) % Math.max(1, tileCameras.length));
      } else if (e.key === "ArrowLeft") {
        setSelectedTileIndex((i) => (i - 1 + tileCameras.length) % Math.max(1, tileCameras.length));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedTileIndex, tileCameras, setWallLayout, setActiveCameraId, navigate]);

  // Sliced & sorted camera feed IDs
  const limitCount = wallLayout === "1" ? 1 : wallLayout === "2" ? 2 : wallLayout === "4" ? 4 : 9;
  const displayedCameras = [...tileCameras]
    .slice(0, limitCount)
    .sort((a, b) => {
      if (!alertsFirst) return 0;
      const telA = cameraTelemetry[a];
      const telB = cameraTelemetry[b];
      const alertA = telA && telA.confirmed_accidents > 0 ? 1 : 0;
      const alertB = telB && telB.confirmed_accidents > 0 ? 1 : 0;
      return alertB - alertA;
    });

  return (
    <div className="space-y-4 max-w-7xl mx-auto font-sans">
      {/* Wall Header & Layout Bar */}
      <GlassCard variant="cyan" glow={false} className="p-3.5 sm:p-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-cyan-950/80 border border-cyan-500/30 text-[var(--accent-primary)] shadow-sm">
              <Monitor className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs sm:text-sm font-extrabold font-display tracking-wider uppercase text-slate-100">
                SURVEILLANCE GRID WALL
              </h2>
              <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                Multi-camera tactical surveillance. Double-click or press Enter to isolate camera.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Alerts First Toggle */}
            <button
              onClick={() => setAlertsFirst(!alertsFirst)}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-display uppercase tracking-wider font-semibold flex items-center gap-1.5 transition ${
                alertsFirst
                  ? "bg-rose-950/80 text-rose-300 border-rose-500/60 shadow-[0_0_12px_rgba(239,68,68,0.3)]"
                  : "bg-surface/80 text-slate-400 border-[var(--border-base)] hover:text-white"
              }`}
              title="Float cameras with active confirmed alerts to the top"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>Priority Sort: {alertsFirst ? "ALERTS" : "DEFAULT"}</span>
            </button>

            {/* Max Active Feeds Limit Selector */}
            <div className="flex items-center gap-1.5 bg-slate-950/80 p-1 rounded-xl border border-slate-800 text-xs font-mono">
              <span className="text-[10px] text-slate-400 font-bold px-1 uppercase">Concurrency:</span>
              {[1, 2, 4].map((num) => (
                <button
                  key={num}
                  onClick={() => setMaxActiveFeeds(num)}
                  className={`px-2 py-0.5 rounded-lg font-bold text-xs transition ${
                    maxActiveFeeds === num
                      ? "bg-[var(--accent-primary)] text-slate-950 shadow-[var(--accent-primary-glow)]"
                      : "text-slate-400 hover:text-white"
                  }`}
                  title={`Limit to ${num} active concurrent stream${num > 1 ? "s" : ""}`}
                >
                  {num}
                </button>
              ))}
            </div>

            {/* Layout Grid Buttons (1, 2, 4, 9) */}
            <div className="flex items-center gap-1 bg-slate-950/80 p-1 rounded-xl border border-slate-800">
              <button
                onClick={() => setWallLayout("1")}
                className={`p-1.5 rounded-lg text-xs font-bold transition ${
                  wallLayout === "1"
                    ? "bg-[var(--accent-primary)] text-slate-950 shadow-sm"
                    : "text-slate-400 hover:text-white"
                }`}
                title="Single Camera View (1)"
              >
                <Square className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setWallLayout("2")}
                className={`p-1.5 rounded-lg text-xs font-bold transition ${
                  wallLayout === "2"
                    ? "bg-[var(--accent-primary)] text-slate-950 shadow-sm"
                    : "text-slate-400 hover:text-white"
                }`}
                title="Dual Camera View (2)"
              >
                <Grid2X2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setWallLayout("4")}
                className={`p-1.5 rounded-lg text-xs font-bold transition ${
                  wallLayout === "4"
                    ? "bg-[var(--accent-primary)] text-slate-950 shadow-sm"
                    : "text-slate-400 hover:text-white"
                }`}
                title="Quad Grid View (4)"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setWallLayout("9")}
                className={`p-1.5 rounded-lg text-xs font-bold transition ${
                  wallLayout === "9"
                    ? "bg-[var(--accent-primary)] text-slate-950 shadow-sm"
                    : "text-slate-400 hover:text-white"
                }`}
                title="9-Camera Matrix View (9)"
              >
                <Grid3X3 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </GlassCard>

      {wallError && (
        <div
          role="alert"
          className="p-3 bg-rose-950/85 border border-rose-700 text-rose-200 text-xs rounded-xl flex items-center justify-between gap-2 shadow-lg font-mono"
        >
          <span>{wallError}</span>
          <button
            type="button"
            onClick={() => setWallError(null)}
            className="text-rose-300 hover:text-white underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Camera Grid Tiles with FLIP animation or Empty State */}
      {displayedCameras.length === 0 ? (
        <div className="p-10 text-center bg-slate-900/60 dark:bg-slate-950/70 border border-slate-800/80 rounded-2xl space-y-4 max-w-lg mx-auto shadow-xl font-sans my-6 animate-fade-in">
          <div className="w-12 h-12 rounded-2xl bg-slate-800/90 text-[var(--accent-primary)] flex items-center justify-center mx-auto border border-slate-700 shadow-md">
            <Camera className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-sm font-bold text-slate-100 font-display uppercase tracking-wider">
              No Cameras Connected
            </h3>
            <p className="text-xs text-slate-400 font-mono leading-relaxed">
              No cameras connected. Add a camera in Cameras, or enable Developer tools to analyze an uploaded video.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              onClick={() => navigate("/cameras")}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs font-mono transition shadow-lg"
            >
              Add Camera in Cameras
            </button>
            <button
              onClick={() => {
                if (!devToolsEnabled) setDevToolsEnabled(true);
                navigate("/analyze");
              }}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs font-mono transition"
            >
              {devToolsEnabled ? "Go to Analyze Studio" : "Enable Developer Tools & Analyze"}
            </button>
          </div>
        </div>
      ) : (
        <motion.div
          layout
          className={`grid gap-4 ${
            wallLayout === "1"
              ? "grid-cols-1 max-w-4xl mx-auto"
              : wallLayout === "2"
              ? "grid-cols-1 lg:grid-cols-2"
              : wallLayout === "4"
              ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-4"
              : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3"
          }`}
        >
          <AnimatePresence>
            {(() => {
              let activeRunningCount = 0;
              return displayedCameras.map((camId, idx) => {
                const cam = cameras.find((c) => c.id === camId);
                const name = cam?.name || `Camera ${idx + 1} (${camId})`;
                const telemetry = cameraTelemetry[camId] || null;
                const isConfirmedAlert = telemetry && telemetry.confirmed_accidents > 0;
                const isMaintained = telemetry && telemetry.zones?.some((z) => z.status === "MAINTAINED");
                const isSelected = idx === selectedTileIndex;

                const explicitlyPaused = Boolean(pausedFeeds[camId]);
                let isPaused = explicitlyPaused;
                if (!explicitlyPaused) {
                  if (activeRunningCount < maxActiveFeeds) {
                    activeRunningCount++;
                    isPaused = false;
                  } else {
                    isPaused = true;
                  }
                }

                return (
                  <motion.div
                    key={camId}
                    layout
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={{ type: "spring", stiffness: 350, damping: 30 }}
                  >
                    <CameraTile
                      cameraId={camId}
                      name={name}
                      source={cam?.source || "sample1"}
                      feedKind={resolveFeedKind(cam)}
                      isSelected={isSelected}
                      isConfirmedAlert={isConfirmedAlert}
                      isMaintained={isMaintained}
                      telemetry={telemetry}
                      isMock={isMock}
                      isPaused={isPaused}
                      onTogglePause={() => togglePauseFeed(camId)}
                      onClick={() => setSelectedTileIndex(idx)}
                      onDoubleClick={() => {
                        setActiveCameraId(camId);
                        navigate(`/camera/${camId}`);
                      }}
                      onExpand={() => {
                        setActiveCameraId(camId);
                        navigate(`/camera/${camId}`);
                      }}
                      onStreamError={(msg) => {
                        setWallError(msg);
                        addToast({
                          type: "info",
                          title: `Camera ${camId} Stream Error`,
                          message: msg,
                          cameraId: camId,
                        });
                      }}
                    />
                  </motion.div>
                );
              });
            })()}
          </AnimatePresence>
        </motion.div>
      )}
      {cameras.some((c) => tileCameras.includes(c.id) && resolveCameraAttribution(c)) && (
        <footer className="text-[11px] font-mono text-slate-400 px-1 flex flex-wrap items-center justify-between gap-2">
          <span>
            {Array.from(
              new Set(
                cameras
                  .filter((c) => tileCameras.includes(c.id))
                  .map((c) => resolveCameraAttribution(c))
                  .filter((a): a is string => Boolean(a))
              )
            ).join(" • ")}
          </span>
          <span>Max 4 concurrent sessions</span>
        </footer>
      )}
    </div>
  );
};

// Subcomponent for each camera tile
interface TileProps {
  cameraId: string;
  name: string;
  source: string;
  feedKind: FeedKind;
  isSelected: boolean;
  isConfirmedAlert: boolean;
  isMaintained: boolean;
  telemetry: TelemetryMessage | null;
  isMock: boolean;
  isPaused: boolean;
  onTogglePause: () => void;
  onClick: () => void;
  onDoubleClick: () => void;
  onExpand: () => void;
  onStreamError?: (message: string) => void;
}

const CameraTile: React.FC<TileProps> = ({
  cameraId,
  name,
  source,
  feedKind,
  isSelected,
  isConfirmedAlert,
  isMaintained,
  telemetry,
  isMock,
  isPaused,
  onTogglePause,
  onClick,
  onDoubleClick,
  onExpand,
  onStreamError,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [latestFrame, setLatestFrame] = useState<Blob | null>(null);
  const setCameraTelemetry = useSessionStore((s) => s.setCameraTelemetry);
  const setCameraStatus = useSessionStore((s) => s.setCameraStatus);
  const cameraStatus = useSessionStore((s) => s.cameraStatus[cameraId] || "idle");
  const recentIncidentCameraId = useSessionStore((s) => s.recentIncidentCameraId);
  const isRecentIncident = recentIncidentCameraId === cameraId;

  // Run mock or real loop for this tile
  useEffect(() => {
    if (isPaused) {
      setCameraStatus(cameraId, "paused");
      return;
    }

    let ws: StreamWebSocket | null = null;
    let mockInterval: any = null;

    if (isMock) {
      let step = 0;
      mockInterval = setInterval(async () => {
        const msg = MOCK_TELEMETRY_SEQUENCE[step % MOCK_TELEMETRY_SEQUENCE.length];
        setCameraTelemetry(cameraId, msg);
        setCameraStatus(cameraId, "running");
        const blob = await createMockFrameBlob(
          `${name} [Frame #${msg.frame_idx}]`,
          msg.confirmed_accidents > 0
        );
        setLatestFrame(blob);
        step++;
      }, 500);
    } else {
      const lowerSource = source.toLowerCase();
      const sessionSource =
        source === "sample1" || source === "sample2" || source === "webcam"
          ? source
          : lowerSource.startsWith("rtsp://") ||
            lowerSource.startsWith("rtsps://") ||
            lowerSource.startsWith("http://") ||
            lowerSource.startsWith("https://")
          ? "stream"
          : "sample1";
      api
        .createSession(sessionSource, undefined, undefined, cameraId)
        .then((res) => {
          ws = new StreamWebSocket(res.session_id, {
            onTelemetry: (msg) => {
              setCameraTelemetry(cameraId, msg);
              setCameraStatus(cameraId, "running");
            },
            onFrame: (blob) => setLatestFrame(blob),
            onStatus: (st) => setCameraStatus(cameraId, st as any),
          });
          ws.connect();
        })
        .catch((e: any) => {
          const msg = e?.message || `Could not start stream for ${cameraId}.`;
          console.warn(`Could not start stream for tile ${cameraId}:`, e);
          setCameraStatus(cameraId, "error");
          onStreamError?.(msg);
        });
    }

    return () => {
      if (ws) ws.close();
      if (mockInterval) clearInterval(mockInterval);
    };
  }, [cameraId, name, source, isMock, isPaused, setCameraTelemetry, setCameraStatus, onStreamError]);

  // Draw bitmap on canvas
  useEffect(() => {
    if (!latestFrame || !canvasRef.current) return;
    let cancelled = false;

    createImageBitmap(latestFrame)
      .then((bmp) => {
        if (cancelled) {
          bmp.close();
          return;
        }
        const canvas = canvasRef.current;
        if (canvas) {
          const t0 = performance.now();
          if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
            canvas.width = bmp.width;
            canvas.height = bmp.height;
          }
          const ctx = canvas.getContext("2d");
          if (ctx) ctx.drawImage(bmp, 0, 0);
          perfMonitor.recordFrameDrawn(performance.now() - t0);
        }
        bmp.close();
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [latestFrame]);

  return (
    <div
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      className={`group relative rounded-2xl overflow-hidden bg-surface/80 dark:bg-slate-900 border transition-all duration-200 cursor-pointer flex flex-col justify-between shadow-xl ${
        isRecentIncident
          ? "ring-4 ring-rose-500 shadow-[0_0_35px_rgba(244,63,94,0.6)] border-rose-500 animate-pulse"
          : isSelected
          ? "ring-2 ring-[var(--accent-primary)] shadow-[var(--accent-primary-glow)]"
          : ""
      } ${
        isConfirmedAlert
          ? "border-rose-500/80 shadow-[0_0_24px_rgba(239,68,68,0.25)]"
          : isMaintained
          ? "border-amber-500/70 shadow-[0_0_15px_rgba(245,158,11,0.2)]"
          : "border-[var(--border-subtle)] hover:border-[var(--border-prominent)]"
      }`}
    >
      {/* Tile Header: Name, Pill, FPS in tabular mono */}
      <div className="p-3 bg-slate-900/90 dark:bg-slate-950/90 border-b border-slate-800/80 flex items-center justify-between z-10">
        <div className="flex items-center gap-2 truncate">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              isConfirmedAlert
                ? "bg-rose-500 animate-ping"
                : isMaintained
                ? "bg-amber-400"
                : "bg-emerald-400"
            }`}
          />
          <span className="text-xs font-bold font-display uppercase tracking-wide text-slate-100 truncate">
            {name}
          </span>
          <span className="text-[10px] font-mono text-slate-500 uppercase">{cameraId}</span>
          <span
            className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded border ${
              cameraStatus === "connected" || cameraStatus === "running"
                ? "text-emerald-300 border-emerald-700 bg-emerald-950/40"
                : cameraStatus === "reconnecting"
                ? "text-amber-300 border-amber-700 bg-amber-950/40"
                : cameraStatus === "offline"
                ? "text-rose-300 border-rose-700 bg-rose-950/40"
                : "text-slate-400 border-slate-700 bg-slate-900/40"
            }`}
          >
            {cameraStatus === "idle" ? "Idle" : cameraStatus}
          </span>
          <FeedKindBadge feedKind={feedKind} size="sm" />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Pause / Resume Button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onTogglePause();
            }}
            className={`px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold flex items-center gap-1 transition ${
              isPaused
                ? "bg-amber-950/80 text-amber-300 border border-amber-600 hover:bg-amber-900"
                : "bg-slate-800 text-slate-300 border border-slate-700 hover:text-white"
            }`}
            title={isPaused ? "Resume video stream" : "Pause feed"}
          >
            {isPaused ? <Play className="w-2.5 h-2.5 fill-current" /> : <Pause className="w-2.5 h-2.5" />}
            <span>{isPaused ? "Resume" : "Pause"}</span>
          </button>

          {isConfirmedAlert && (
            <Badge variant="critical" size="sm" pulse>
              <AlertOctagon className="w-3 h-3 mr-1 inline" />
              CRASH
            </Badge>
          )}

          {/* Expand to Focus View Button */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onExpand();
            }}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
            title="Expand to Focus View (Enter)"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Video Feed Stage with Corner HUD Brackets */}
      <div className="relative aspect-video bg-black flex items-center justify-center overflow-hidden select-none">
        <canvas ref={canvasRef} className="w-full h-full object-contain" />
        <VideoHudOverlay cameraId={cameraId} fps={telemetry?.fps} isAlert={isConfirmedAlert} />

        {/* Tactical Corner HUD Brackets */}
        <div className="absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-cyan-500/40 pointer-events-none" />
        <div className="absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-cyan-500/40 pointer-events-none" />
        <div className="absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-cyan-500/40 pointer-events-none" />
        <div className="absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-cyan-500/40 pointer-events-none" />

        {!latestFrame && !isPaused && (
          <div className="text-[11px] text-slate-500 font-mono tracking-wider animate-pulse">
            Connecting tactical stream...
          </div>
        )}

        {/* Paused Feed Standby Overlay */}
        {isPaused && (
          <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-sm flex flex-col items-center justify-center gap-2 z-10">
            <Pause className="w-6 h-6 text-amber-400" />
            <span className="text-xs font-semibold text-slate-300">Feed Standby / Paused</span>
            <Button size="xs" variant="primary" onClick={onTogglePause}>
              Resume Feed
            </Button>
          </div>
        )}
      </div>

      {/* Tile Mini KPI Strip with Tabular Mono Numerals */}
      <div className="p-2.5 bg-slate-900/80 dark:bg-slate-950/80 border-t border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-400">
        <div className="flex items-center gap-1.5">
          <Car className="w-3.5 h-3.5 text-sky-400" />
          <span className="tabular-nums font-bold text-slate-200">
            {telemetry?.vehicles_in_frame ?? "0"}
          </span>
          <span>vehicles</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Cpu className="w-3.5 h-3.5 text-amber-400" />
          <span className="tabular-nums font-bold text-slate-200">
            {telemetry?.fps ? telemetry.fps.toFixed(1) : "0.0"}
          </span>
          <span>FPS</span>
        </div>
      </div>
    </div>
  );
};
