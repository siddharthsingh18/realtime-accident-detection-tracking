import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { useSessionStore } from "../store/useSessionStore";
import { useShallow } from "zustand/react/shallow";
import { api } from "../api/client";
import { CameraItem } from "../api/types";
import { StreamWebSocket } from "../api/websocket";
import { ClientFrameRingBuffer } from "../utils/frameBuffer";
import { perfMonitor } from "../utils/perfMonitor";
import { MOCK_TELEMETRY_SEQUENCE, createMockFrameBlob } from "../mock/mockData";

import { VectorOverlayCanvas } from "../components/VectorOverlayCanvas";
import { TimelineScrubber } from "../components/TimelineScrubber";
import { InspectorPopover } from "../components/InspectorPopover";
import { AlertBanner } from "../components/AlertBanner";
import { KpiCards } from "../components/KpiCards";
import { Controls } from "../components/Controls";
import { SourceTabs } from "../components/SourceTabs";
import { UploadDropzone } from "../components/UploadDropzone";
import { WebcamPanel } from "../components/WebcamPanel";
import { DemoGallery } from "../components/DemoGallery";
import { SettingsSidebar } from "../components/SettingsSidebar";
import { EventLog } from "../components/EventLog";
import { VideoHudOverlay } from "../components/ui/VideoHudOverlay";
import { GlassCard } from "../components/ui/GlassCard";
import { Badge, Button } from "../components/ui";
import {
  FeedKindBadge,
  resolveCameraAttribution,
  resolveFeedKind,
} from "../components/FeedKindBadge";

import {
  Activity,
  Layers,
  Sliders,
  ListFilter,
  Camera,
  AlertTriangle,
  ArrowUpRight,
  ArrowRight,
  ArrowDownRight,
  ArrowDown,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpLeft,
  ArrowUp,
  Car,
  Truck,
  Bike,
  Gauge,
  Zap,
  Radio,
} from "lucide-react";

// Helper for track direction arrow icon
function getDirectionIcon(deg?: number) {
  if (deg === undefined) return <ArrowRight className="w-3 h-3 text-cyan-400" />;
  const normalized = ((deg % 360) + 360) % 360;
  if (normalized >= 337.5 || normalized < 22.5) return <ArrowUp className="w-3 h-3 text-cyan-400" />;
  if (normalized < 67.5) return <ArrowUpRight className="w-3 h-3 text-cyan-400" />;
  if (normalized < 112.5) return <ArrowRight className="w-3 h-3 text-cyan-400" />;
  if (normalized < 157.5) return <ArrowDownRight className="w-3 h-3 text-cyan-400" />;
  if (normalized < 202.5) return <ArrowDown className="w-3 h-3 text-cyan-400" />;
  if (normalized < 247.5) return <ArrowDownLeft className="w-3 h-3 text-cyan-400" />;
  if (normalized < 292.5) return <ArrowLeft className="w-3 h-3 text-cyan-400" />;
  return <ArrowUpLeft className="w-3 h-3 text-cyan-400" />;
}

// Vehicle class color mapping
function getVehicleBadge(className?: string) {
  const c = className?.toLowerCase() || "";
  if (c.includes("truck") || c.includes("bus")) {
    return { bg: "bg-amber-950/70 border-amber-800 text-amber-300", icon: <Truck className="w-3 h-3" /> };
  }
  if (c.includes("motorcycle") || c.includes("bike") || c.includes("bicycle")) {
    return { bg: "bg-emerald-950/70 border-emerald-800 text-emerald-300", icon: <Bike className="w-3 h-3" /> };
  }
  return { bg: "bg-blue-950/70 border-blue-800 text-blue-300", icon: <Car className="w-3 h-3" /> };
}

// Sparkline SVG component
const SpeedSparkline: React.FC<{ data: number[]; maxVal?: number; color?: string }> = ({
  data,
  maxVal = 100,
  color = "#00f0ff",
}) => {
  if (data.length < 2) return <div className="h-9 w-full bg-slate-900/40 rounded flex items-center justify-center text-[10px] text-slate-500 font-mono">Calibrating telemetry…</div>;

  const width = 220;
  const height = 36;
  const padding = 2;

  const points = data
    .map((val, idx) => {
      const x = (idx / (data.length - 1)) * (width - padding * 2) + padding;
      const y = height - padding - (Math.min(val, maxVal) / maxVal) * (height - padding * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-9 overflow-visible">
      <defs>
        <linearGradient id={`grad-${color}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.4" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      {/* Area fill */}
      <polygon
        points={`${padding},${height} ${points} ${width - padding},${height}`}
        fill={`url(#grad-${color})`}
      />
      {/* Line */}
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
};

export const FocusView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const cameraId = id || "cam_01";

  const {
    status,
    source,
    uploadedFile,
    settings,
    isMock,
    telemetry,
    error,
    setStatus,
    setSessionId,
    setTelemetry,
    setError,
    setSource,
    setActiveCameraId,
    addToast,
    setActiveAttributions,
    toggleOverlay,
    showZoneBoxes,
    showVehicleBoxes,
    showMotionTrails,
    showGhostOutlines,
    showSpeedVectors,
  } = useSessionStore(
    useShallow((s) => ({
      status: s.status,
      source: s.source,
      uploadedFile: s.uploadedFile,
      settings: s.settings,
      isMock: s.isMock,
      telemetry: s.telemetry,
      error: s.error,
      setStatus: s.setStatus,
      setSessionId: s.setSessionId,
      setTelemetry: s.setTelemetry,
      setError: s.setError,
      setSource: s.setSource,
      setActiveCameraId: s.setActiveCameraId,
      addToast: s.addToast,
      setActiveAttributions: s.setActiveAttributions,
      toggleOverlay: s.toggleOverlay,
      showZoneBoxes: s.showZoneBoxes,
      showVehicleBoxes: s.showVehicleBoxes,
      showMotionTrails: s.showMotionTrails,
      showGhostOutlines: s.showGhostOutlines,
      showSpeedVectors: s.showSpeedVectors,
    }))
  );

  const [activeTab, setActiveTab] = useState<"telemetry" | "zones" | "tuning" | "events">("telemetry");
  const [latestFrame, setLatestFrame] = useState<Blob | null>(null);
  const [hoverTarget, setHoverTarget] = useState<any>(null);
  const [cameraProfileSaved, setCameraProfileSaved] = useState(false);
  const [cameraMeta, setCameraMeta] = useState<CameraItem | null>(null);
  const [isCalibrated, setIsCalibrated] = useState<boolean | null>(null);
  const [sessionStreamKind, setSessionStreamKind] = useState<
    "file" | "live" | "looping_clip" | "snapshot" | null
  >(null);

  // Speed and Latency rolling histories for sparklines
  const [speedHistory, setSpeedHistory] = useState<number[]>([42, 45, 48, 50, 47, 52, 49, 53, 56, 54]);
  const [latencyHistory, setLatencyHistory] = useState<number[]>([52, 55, 48, 53, 50, 49, 58, 62, 59, 60]);

  // Scrubber ring buffer
  const ringBufferRef = useRef(new ClientFrameRingBuffer(60));
  const [bufferCount, setBufferCount] = useState(0);
  const [memoryMB, setMemoryMB] = useState(0);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ w: 800, h: 450 });

  const wsRef = useRef<StreamWebSocket | null>(null);
  const mockTimerRef = useRef<any>(null);

  useEffect(() => {
    setActiveCameraId(cameraId);
    setSessionStreamKind(null);
    let cancelled = false;
    api
      .getCamera(cameraId)
      .then((cam) => {
        if (cancelled) return;
        setCameraMeta(cam);
        const lower = (cam.source || "").toLowerCase();
        if (
          lower.startsWith("rtsp://") ||
          lower.startsWith("rtsps://") ||
          lower.startsWith("http://") ||
          lower.startsWith("https://")
        ) {
          setSource("stream");
        } else if (cam.source === "sample1" || cam.source === "sample2" || cam.source === "webcam") {
          setSource(cam.source);
        }
      })
      .catch(() => {
        if (!cancelled) setCameraMeta(null);
      });
    api
      .getCameraCalibration(cameraId)
      .then((cal) => {
        if (!cancelled) setIsCalibrated(Boolean(cal));
      })
      .catch(() => {
        if (!cancelled) setIsCalibrated(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cameraId, setActiveCameraId, setSource]);

  // Track container sizing
  useEffect(() => {
    const updateSize = () => {
      if (stageContainerRef.current) {
        setStageSize({
          w: stageContainerRef.current.clientWidth,
          h: stageContainerRef.current.clientHeight,
        });
      }
    };
    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  // Frame processing and ring buffering
  const lastBufferUpdateRef = useRef<number>(0);
  const handleFrameArrived = useCallback((blob: Blob, frameIdx: number, timestampMs: number) => {
    ringBufferRef.current.push(frameIdx, timestampMs, blob);

    const now = performance.now();
    if (now - lastBufferUpdateRef.current >= 500) {
      lastBufferUpdateRef.current = now;
      setBufferCount(ringBufferRef.current.getCount());
      setMemoryMB(ringBufferRef.current.getMemoryUsageMB());
    }

    if (scrubIndex === null) {
      setLatestFrame(blob);
    }
  }, [scrubIndex]);

  // Update sparklines when telemetry changes
  useEffect(() => {
    if (!telemetry) return;
    if (telemetry.inference_ms?.total) {
      setLatencyHistory((prev) => [...prev.slice(-19), telemetry.inference_ms!.total!]);
    }
    const maxSpeed = telemetry.tracks?.reduce((max, t) => Math.max(max, t.speed_px_s || 0), 0);
    if (maxSpeed && maxSpeed > 0) {
      setSpeedHistory((prev) => [...prev.slice(-19), maxSpeed]);
    }
  }, [telemetry]);

  // Real session runner
  const startRealSession = useCallback(async () => {
    try {
      if (source === "demos") return;
      if (source === "upload" && !uploadedFile) {
        setError("Please choose or drag & drop a video file first (.mp4, .avi, .mov, .mkv).");
        setStatus("idle");
        return;
      }
      setStatus("connecting");
      setError(null);
      const res = await api.createSession(source as any, settings, uploadedFile || undefined, cameraId);
      setSessionId(res.session_id);
      if (res.stream_kind) {
        setSessionStreamKind(res.stream_kind);
      }

      const streamWs = new StreamWebSocket(res.session_id, {
        onTelemetry: (msg) => {
          if (msg.finished) {
            setTelemetry({
              ...msg,
              confirmed_accidents:
                msg.confirmed_accidents > 0
                  ? msg.confirmed_accidents
                  : (telemetry?.confirmed_accidents ?? 0),
              zones:
                msg.zones && msg.zones.length > 0
                  ? msg.zones
                  : (telemetry?.zones ?? []),
              tracks:
                msg.tracks && msg.tracks.length > 0
                  ? msg.tracks
                  : (telemetry?.tracks ?? []),
            });
          } else {
            setTelemetry(msg);
          }
        },
        onFrame: (blob) => {
          handleFrameArrived(blob, telemetry?.frame_idx || 0, Date.now());
        },
        onStatus: (wsStatus) => {
          if (wsStatus === "connected") setStatus("running");
          else if (wsStatus === "disconnected") setStatus("finished");
          else if (wsStatus === "error") {
            setError("Stream connection failed. Server might be busy.");
            setStatus("idle");
          }
        },
      });

      wsRef.current = streamWs;
      streamWs.connect();
    } catch (err: any) {
      const msg = err?.message || "Failed to start session";
      setError(msg);
      if (err?.status === 409 || err?.status === 429) {
        addToast({
          type: "info",
          title: "Session Capacity Reached",
          message: msg,
          cameraId,
        });
      }
      setStatus("idle");
    }
  }, [source, settings, uploadedFile, cameraId, telemetry, setStatus, setError, setSessionId, setTelemetry, handleFrameArrived, addToast]);

  // Mock session runner
  const startMockSession = useCallback(() => {
    setStatus("running");
    let step = 0;

    const runStep = async () => {
      if (step >= MOCK_TELEMETRY_SEQUENCE.length) {
        setStatus("finished");
        clearInterval(mockTimerRef.current);
        return;
      }
      const msg = MOCK_TELEMETRY_SEQUENCE[step];
      setTelemetry(msg);
      const blob = await createMockFrameBlob(
        `Focus View: ${cameraId} [Frame #${msg.frame_idx}]`,
        msg.confirmed_accidents > 0
      );
      handleFrameArrived(blob, msg.frame_idx, msg.timestamp_ms);
      step++;
    };

    runStep();
    mockTimerRef.current = setInterval(runStep, 450);
  }, [cameraId, setStatus, setTelemetry, handleFrameArrived]);

  const handleStart = () => {
    if (isMock) startMockSession();
    else startRealSession();
  };

  const handleStop = () => {
    if (isMock && mockTimerRef.current) clearInterval(mockTimerRef.current);
    if (wsRef.current) {
      wsRef.current.stop();
      wsRef.current.close();
    }
    setStatus("idle");
  };

  // Draw frame on canvas
  useEffect(() => {
    if (!latestFrame || !canvasRef.current) return;
    const t0 = performance.now();
    createImageBitmap(latestFrame).then((bmp) => {
      const canvas = canvasRef.current;
      if (canvas) {
        if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
          canvas.width = bmp.width;
          canvas.height = bmp.height;
        }
        const ctx = canvas.getContext("2d");
        if (ctx) ctx.drawImage(bmp, 0, 0);
        perfMonitor.recordFrameDrawn(performance.now() - t0);
      }
      bmp.close();
    });
  }, [latestFrame]);

  // Handle scrubber seek
  const handleScrubSeek = (frameIdx: number | null) => {
    setScrubIndex(frameIdx);
    if (frameIdx === null) {
      const frames = ringBufferRef.current.getFrames();
      if (frames.length > 0) {
        setLatestFrame(frames[frames.length - 1].blob);
      }
    } else {
      const frameItem = ringBufferRef.current.getFrame(frameIdx);
      if (frameItem) {
        setLatestFrame(frameItem.blob);
      }
    }
  };

  const handleSaveProfile = async () => {
    try {
      await api.updateCamera(cameraId, {
        name: cameraMeta?.name || cameraId,
        source: cameraMeta?.source || source,
        lat: cameraMeta?.lat ?? null,
        lng: cameraMeta?.lng ?? null,
        heading: cameraMeta?.heading ?? null,
        notes: cameraMeta?.notes ?? "",
        settings_profile: { ...(cameraMeta?.settings_profile || {}), ...settings },
        ignore_region: cameraMeta?.ignore_region || [],
      });
      setCameraProfileSaved(true);
      setTimeout(() => setCameraProfileSaved(false), 3000);
    } catch (e) {
      console.warn("Failed to save camera profile:", e);
    }
  };

  const hasAccident = (telemetry?.confirmed_accidents ?? 0) > 0;
  const effectiveCalibrated =
    typeof telemetry?.is_calibrated === "boolean" ? telemetry.is_calibrated : isCalibrated;

  const inferredStreamKind = useMemo(() => {
    if (telemetry?.stream_kind && telemetry.stream_kind !== "file") return telemetry.stream_kind;
    if (sessionStreamKind && sessionStreamKind !== "file") return sessionStreamKind;
    if (source === "stream" && cameraMeta?.source) {
      const cleanPath = cameraMeta.source.toLowerCase().split("?")[0];
      if (/\.(jpg|jpeg|png|webp|bmp)$/.test(cleanPath)) return "snapshot";
      if (/\.(mp4|mov|avi|mkv)$/.test(cleanPath)) return "looping_clip";
      return "live";
    }
    return null;
  }, [telemetry?.stream_kind, sessionStreamKind, source, cameraMeta?.source]);

  const isSnapshotMode = inferredStreamKind === "snapshot";
  const isLoopingClip = inferredStreamKind === "looping_clip";
  const effectiveFeedKind = resolveFeedKind(
    cameraMeta
      ? {
          source: cameraMeta.source,
          feed_kind: cameraMeta.feed_kind,
        }
      : null
  );
  const cameraAttribution = resolveCameraAttribution(cameraMeta);

  useEffect(() => {
    setActiveAttributions(cameraAttribution ? [cameraAttribution] : []);
    return () => setActiveAttributions([]);
  }, [cameraAttribution, setActiveAttributions]);

  // Active tracks summary
  const tracks = useMemo(() => telemetry?.tracks || [], [telemetry?.tracks]);

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Top Banner */}
      <AlertBanner />

      {/* Control Strip & Vector Layer Toggles */}
      <GlassCard className="p-3.5 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 shadow-md" glowColor={hasAccident ? "crimson" : "cyan"}>
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-cyan-400">
            <Camera className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-extrabold font-display uppercase tracking-wider flex flex-wrap items-center gap-2 text-slate-100">
              <span>{cameraMeta?.name || `${cameraId} Focus Console`}</span>
              {!cameraProfileSaved && (
                <Badge variant="neutral" size="sm">
                  Untuned Defaults
                </Badge>
              )}
              <FeedKindBadge feedKind={isSnapshotMode ? "snapshot" : isLoopingClip ? "looping_clip" : effectiveFeedKind} />
              {status === "idle" && (
                <Badge variant="neutral" size="sm">
                  Idle - open to start analysis
                </Badge>
              )}
              {isSnapshotMode && (
                <Badge variant="warning" size="sm">
                  Single-frame detections only
                </Badge>
              )}
            </div>
            <div className="text-[11px] text-slate-400 font-sans">
              Stationary CCTV Surveillance Stage with Sub-frame Vector Overlay
            </div>
          </div>
        </div>

        {/* Vector Overlay Layer Toggles as Grouped Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            onClick={() => toggleOverlay("showZoneBoxes")}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold transition ${
              showZoneBoxes ? "bg-red-950/80 text-red-300 border-red-700 shadow-sm" : "bg-slate-800/80 text-slate-400 border-slate-700 hover:text-white"
            }`}
          >
            Zones: <span className="font-bold">{showZoneBoxes ? "ON" : "OFF"}</span>
          </button>
          <button
            onClick={() => toggleOverlay("showVehicleBoxes")}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold transition ${
              showVehicleBoxes ? "bg-blue-950/80 text-blue-300 border-blue-700 shadow-sm" : "bg-slate-800/80 text-slate-400 border-slate-700 hover:text-white"
            }`}
          >
            Vehicles: <span className="font-bold">{showVehicleBoxes ? "ON" : "OFF"}</span>
          </button>
          <button
            onClick={() => toggleOverlay("showMotionTrails")}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold transition ${
              showMotionTrails ? "bg-cyan-950/80 text-cyan-300 border-cyan-700 shadow-sm" : "bg-slate-800/80 text-slate-400 border-slate-700 hover:text-white"
            }`}
          >
            Trails: <span className="font-bold">{showMotionTrails ? "ON" : "OFF"}</span>
          </button>
          <button
            onClick={() => toggleOverlay("showGhostOutlines")}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold transition ${
              showGhostOutlines ? "bg-rose-950/80 text-rose-300 border-rose-700 shadow-sm" : "bg-slate-800/80 text-slate-400 border-slate-700 hover:text-white"
            }`}
          >
            Ghosts: <span className="font-bold">{showGhostOutlines ? "ON" : "OFF"}</span>
          </button>
          <button
            onClick={() => toggleOverlay("showSpeedVectors")}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold transition ${
              showSpeedVectors ? "bg-amber-950/80 text-amber-300 border-amber-700 shadow-sm" : "bg-slate-800/80 text-slate-400 border-slate-700 hover:text-white"
            }`}
          >
            Vectors: <span className="font-bold">{showSpeedVectors ? "ON" : "OFF"}</span>
          </button>
        </div>
      </GlassCard>

      {/* KPI Cards */}
      <KpiCards />

      {/* Main Focus Grid: Stage (2 cols) vs Tabs (1 col) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 items-start">
        {/* Left: Large Video Stage + Scrubber */}
        <div className="lg:col-span-2 space-y-4">
          <div
            ref={stageContainerRef}
            className={`relative w-full aspect-video bg-black rounded-2xl overflow-hidden border shadow-2xl flex items-center justify-center group transition-colors duration-500 select-none ${
              hasAccident
                ? "border-red-600/90 shadow-[0_0_30px_rgba(239,68,68,0.35)]"
                : "border-slate-800"
            }`}
          >
            {/* Raw Video Canvas */}
            <canvas ref={canvasRef} className="w-full h-full object-contain" />

            {/* Tactical Corner HUD Brackets */}
            <div className="absolute top-3 left-3 w-4 h-4 border-t-2 border-l-2 border-cyan-500/50 pointer-events-none" />
            <div className="absolute top-3 right-3 w-4 h-4 border-t-2 border-r-2 border-cyan-500/50 pointer-events-none" />
            <div className="absolute bottom-3 left-3 w-4 h-4 border-b-2 border-l-2 border-cyan-500/50 pointer-events-none" />
            <div className="absolute bottom-3 right-3 w-4 h-4 border-b-2 border-r-2 border-cyan-500/50 pointer-events-none" />

            {/* High-Tech HUD Overlay */}
            <VideoHudOverlay
              cameraId={cameraId}
              fps={telemetry?.fps}
              activeTracks={telemetry?.tracks?.length}
              hasAccident={hasAccident}
            />

            {/* Sub-frame Vector Overlay Canvas */}
            <VectorOverlayCanvas
              telemetry={telemetry}
              width={stageSize.w}
              height={stageSize.h}
              onHoverTarget={(t) => setHoverTarget(t)}
            />

            {/* Hover Inspector Popover */}
            <InspectorPopover target={hoverTarget} />

            {/* Status Overlays */}
            {status === "idle" && !latestFrame && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-500 text-xs font-mono">
                Stage Inactive. Press Start Stream below.
              </div>
            )}
          </div>

          {/* Timeline Scrubber */}
          <TimelineScrubber
            totalFramesInBuffer={bufferCount}
            currentScrubIndex={scrubIndex}
            memoryUsageMB={memoryMB}
            events={telemetry?.events || []}
            zones={telemetry?.zones || []}
            isLive={scrubIndex === null}
            onSeek={handleScrubSeek}
          />

          {/* Controls & Source Selection Bar */}
          <GlassCard className="p-2.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3" glowColor="cyan">
            <SourceTabs />
            <Controls
              onStart={handleStart}
              onStop={handleStop}
              onPause={() => wsRef.current?.pause()}
              onResume={() => wsRef.current?.resume()}
            />
          </GlassCard>

          {/* Active Error Banner */}
          {error && (
            <div role="alert" className="p-3 bg-rose-950/80 border border-rose-700 text-rose-200 text-xs rounded-xl flex items-center justify-between shadow-lg animate-fade-in">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0" />
                <span>{error}</span>
              </div>
              <button
                onClick={() => setError(null)}
                className="text-rose-400 hover:text-white text-xs font-semibold px-2 py-0.5 rounded bg-rose-900/50 hover:bg-rose-900"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Uncalibrated Camera Warning Banner */}
          {effectiveCalibrated === false && (
            <div
              role="status"
              className="p-3 bg-amber-950/75 border border-amber-600/70 text-amber-200 text-xs rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
                <span>
                  This camera is not calibrated. Speed and kinematic alerts may be inaccurate.
                </span>
              </div>
              <Link
                to={`/cameras?camera=${encodeURIComponent(cameraId)}#calibration`}
                className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200 font-semibold whitespace-nowrap text-center transition"
              >
                Calibrate Camera
              </Link>
            </div>
          )}

          {/* Source Specific Configuration Area */}
          {source === "upload" && (
            <GlassCard className="p-3.5" glowColor="cyan">
              <UploadDropzone />
            </GlassCard>
          )}
          {source === "webcam" && (
            <GlassCard className="p-3.5" glowColor="cyan">
              <WebcamPanel />
            </GlassCard>
          )}
          {source === "demos" && (
            <GlassCard className="p-3.5" glowColor="cyan">
              <DemoGallery />
            </GlassCard>
          )}
          {source === "stream" && (
            <GlassCard className="p-3.5" glowColor="cyan">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 font-bold text-cyan-300 uppercase tracking-wider font-display">
                    <Radio className="w-4 h-4" />
                    <span>Road CCTV Stream ({cameraMeta?.name || cameraId})</span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-300 truncate">
                    {cameraMeta?.source && /^(rtsp|rtsps|http|https):\/\//i.test(cameraMeta.source)
                      ? cameraMeta.source
                      : `Current source '${cameraMeta?.source || "sample1"}' is not an external stream URL. Set an RTSP/HLS/HTTP URL in Cameras first.`}
                  </div>
                  {typeof cameraMeta?.lat === "number" && typeof cameraMeta?.lng === "number" && (
                    <div className="font-mono text-[10px] text-slate-400">
                      GPS: {cameraMeta.lat.toFixed(5)}, {cameraMeta.lng.toFixed(5)}
                      {typeof cameraMeta.heading === "number" ? ` • Heading ${cameraMeta.heading}°` : ""}
                    </div>
                  )}
                </div>
                <Link
                  to="/cameras"
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 font-semibold whitespace-nowrap text-center transition"
                >
                  Configure Camera URL
                </Link>
              </div>
            </GlassCard>
          )}
        </div>

        {/* Right: Telemetry & Intel Side Panel */}
        <GlassCard className="space-y-4 p-4" glowColor="cyan">
          {/* Tab Selector */}
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-mono">
            <button
              onClick={() => setActiveTab("telemetry")}
              className={`flex-1 py-1.5 rounded-lg font-bold transition flex items-center justify-center gap-1 ${
                activeTab === "telemetry" ? "bg-slate-800 text-cyan-300 shadow-sm" : "text-slate-400 hover:text-white"
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Telemetry</span>
            </button>
            <button
              onClick={() => setActiveTab("zones")}
              className={`flex-1 py-1.5 rounded-lg font-bold transition flex items-center justify-center gap-1 ${
                activeTab === "zones" ? "bg-slate-800 text-cyan-300 shadow-sm" : "text-slate-400 hover:text-white"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Zones ({telemetry?.zones?.length || 0})</span>
            </button>
            <button
              onClick={() => setActiveTab("tuning")}
              className={`flex-1 py-1.5 rounded-lg font-bold transition flex items-center justify-center gap-1 ${
                activeTab === "tuning" ? "bg-slate-800 text-cyan-300 shadow-sm" : "text-slate-400 hover:text-white"
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Tuning</span>
            </button>
            <button
              onClick={() => setActiveTab("events")}
              className={`flex-1 py-1.5 rounded-lg font-bold transition flex items-center justify-center gap-1 ${
                activeTab === "events" ? "bg-slate-800 text-cyan-300 shadow-sm" : "text-slate-400 hover:text-white"
              }`}
            >
              <ListFilter className="w-3.5 h-3.5" />
              <span>Events</span>
            </button>
          </div>

          {/* Tab 1: Telemetry with Sparklines and Vehicle Track Chips */}
          {activeTab === "telemetry" && (
            <div className="space-y-4">
              {/* Latency Telemetry + Sparkline */}
              <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800/80 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Inference Pipeline</span>
                  </span>
                  <span className="text-cyan-400 font-bold tabular-nums">
                    {telemetry?.inference_ms?.total ? `${telemetry.inference_ms.total.toFixed(1)}ms` : "0.0ms"}
                  </span>
                </div>
                <SpeedSparkline data={latencyHistory} maxVal={100} color="#00f0ff" />
              </div>

              {/* Kinematics Speed + Sparkline */}
              <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800/80 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <Gauge className="w-3.5 h-3.5 text-emerald-400" />
                    <span>
                      Peak Velocity
                      {effectiveCalibrated === false && !isSnapshotMode ? " (approx)" : ""}
                    </span>
                  </span>
                  <span className="text-emerald-400 font-bold tabular-nums">
                    {isSnapshotMode
                      ? "Suppressed (snapshot mode)"
                      : `${effectiveCalibrated === false ? "~" : ""}${Math.max(0, ...(tracks.map((t) => t.speed_px_s || 0))).toFixed(1)} px/s`}
                  </span>
                </div>
                <SpeedSparkline data={speedHistory} maxVal={200} color="#10b981" />
              </div>

              {/* Core Telemetry Numerical Table */}
              <div className="space-y-2 font-mono text-[11px] text-slate-400 bg-slate-950/50 p-3 rounded-xl border border-slate-800/60">
                <div className="flex justify-between py-1 border-b border-slate-800/80">
                  <span>Frame Counter:</span>
                  <span className="text-slate-200 tabular-nums font-bold">#{telemetry?.frame_idx ?? 0}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-800/80">
                  <span>Active Vehicle Tracks:</span>
                  <span className="text-cyan-400 font-bold tabular-nums">{tracks.length}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-800/80">
                  <span>Confirmed Accidents:</span>
                  <span
                    className={
                      (telemetry?.confirmed_accidents ?? 0) > 0
                        ? "text-red-400 font-bold tabular-nums"
                        : "text-emerald-400 font-bold tabular-nums"
                    }
                  >
                    {telemetry?.confirmed_accidents ?? 0}
                  </span>
                </div>
              </div>

              {/* Vehicle Track Chips with Direction & Speed */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-mono font-bold text-slate-400 uppercase tracking-wider px-1">
                  <span>Active Track Identities</span>
                  <span className="text-[10px] text-slate-500">{tracks.length} In-Frame</span>
                </div>

                {tracks.length === 0 ? (
                  <p className="text-slate-500 italic py-3 text-center text-xs">
                    No active vehicle tracks in optical frame.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1 custom-scrollbar">
                    {tracks.map((trk) => {
                      const badge = getVehicleBadge(trk.cls);
                      // Derive heading angle from last 2 trail points if present
                      let headingDeg: number | undefined;
                      if (trk.trail && trk.trail.length >= 2) {
                        const p1 = trk.trail[trk.trail.length - 2];
                        const p2 = trk.trail[trk.trail.length - 1];
                        headingDeg = (Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) * 180) / Math.PI;
                      }

                      return (
                        <div
                          key={trk.track_id}
                          className="flex items-center justify-between p-2 rounded-xl bg-slate-950/90 border border-slate-800 text-xs font-mono hover:border-slate-700 transition"
                        >
                          <div className="flex items-center gap-2">
                            <span className={`p-1 rounded-md border ${badge.bg}`}>
                              {badge.icon}
                            </span>
                            <div>
                              <div className="font-bold text-slate-200">
                                #{trk.track_id}{" "}
                                <span className="font-normal text-slate-400 text-[10px] uppercase">
                                  {trk.cls || "vehicle"}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 text-right">
                            <div className="flex items-center gap-1">
                              {getDirectionIcon(headingDeg)}
                              {isSnapshotMode ? (
                                <span className="text-[10px] text-amber-300">snapshot</span>
                              ) : (
                                <>
                                  <span className="tabular-nums text-slate-200 font-bold">
                                    {effectiveCalibrated === false ? "~" : ""}
                                    {trk.speed_px_s ? `${trk.speed_px_s.toFixed(0)}` : "0"}
                                  </span>
                                  <span className="text-[10px] text-slate-500">
                                    px/s{effectiveCalibrated === false ? " (approx)" : ""}
                                  </span>
                                </>
                              )}
                            </div>
                            {trk.suppressed && (
                              <Badge variant="warning" size="sm">
                                SUP
                              </Badge>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "zones" && (
            <div className="space-y-2 text-xs">
              {(telemetry?.zones ?? []).length === 0 ? (
                <p className="text-slate-500 italic py-4 text-center">No active detection zones registered.</p>
              ) : (
                telemetry?.zones?.map((z) => (
                  <div key={z.zone_id} className="p-2.5 bg-slate-950/80 border border-slate-800 rounded-xl flex items-center justify-between">
                    <div>
                      <span className="font-bold text-slate-200 font-mono">Zone #{z.zone_id}</span>
                      <span className="text-[10px] text-slate-400 ml-2 font-mono">Conf: {(z.conf * 100).toFixed(0)}%</span>
                    </div>
                    <span className="font-mono text-[10px] text-cyan-400 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800">
                      {z.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === "tuning" && (
            <div className="space-y-3 text-xs">
              <SettingsSidebar />
              <Button
                variant="primary"
                size="md"
                className="w-full"
                onClick={handleSaveProfile}
              >
                {cameraProfileSaved ? "Profile Saved!" : "Save Profile for Camera"}
              </Button>
            </div>
          )}

          {activeTab === "events" && (
            <div className="space-y-2">
              <EventLog />
            </div>
          )}
        </GlassCard>
      </div>
      {cameraAttribution && (
        <footer className="text-[11px] font-mono text-slate-400 px-1 flex flex-wrap items-center justify-between gap-2">
          <span>{cameraAttribution}</span>
          <span>Automated detection • Unverified • External footage is not stored</span>
        </footer>
      )}
    </div>
  );
};
