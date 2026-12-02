import React, { useState, useEffect, useRef, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { CameraCalibrationData, CameraItem } from "../api/types";
import { useSessionStore } from "../store/useSessionStore";
import { GlassCard } from "../components/ui/GlassCard";
import { CameraLocationPicker } from "../components/CameraLocationPicker";
import { PublicCameraImportModal } from "../components/PublicCameraImportModal";
import {
  FeedKindBadge,
  resolveCameraAttribution,
  resolveFeedKind,
} from "../components/FeedKindBadge";
import { Button, SkeletonRow, EmptyState } from "../components/ui";
import {
  Camera,
  MapPin,
  Trash2,
  Undo2,
  Redo2,
  Magnet,
  ShieldAlert,
  Crosshair,
  CheckCircle2,
  RotateCcw,
  Plus,
  Globe,
  Save,
  Radio,
} from "lucide-react";

const CANVAS_WIDTH = 640;
const CANVAS_HEIGHT = 360;
const VERTEX_RADIUS = 7;
const HIT_RADIUS = 12;

type EditorMode = "ignore" | "detection";

export const CamerasView: React.FC = () => {
  const [searchParams] = useSearchParams();
  const requestedCameraId = searchParams.get("camera");
  const [cameras, setCameras] = useState<CameraItem[]>([]);
  const [selectedCam, setSelectedCam] = useState<CameraItem | null>(null);
  const [loading, setLoading] = useState(true);

  // Polygon editor state (stored in canvas pixel coordinates [0..CANVAS_WIDTH, 0..CANVAS_HEIGHT])
  const [points, setPoints] = useState<[number, number][]>([]);
  const [undoStack, setUndoStack] = useState<[number, number][][]>([]);
  const [redoStack, setRedoStack] = useState<[number, number][][]>([]);
  const [snapToEdge, setSnapToEdge] = useState(true);
  const [isDirty, setIsDirty] = useState(false);

  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [mode, setMode] = useState<EditorMode>("ignore");
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  // Add camera form state
  const [newCamId, setNewCamId] = useState("");
  const [newCamName, setNewCamName] = useState("");
  const [newCamSource, setNewCamSource] = useState("");
  const [newCamLat, setNewCamLat] = useState("");
  const [newCamLng, setNewCamLng] = useState("");
  const [newCamHeading, setNewCamHeading] = useState("");
  const [newCamNotes, setNewCamNotes] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Selected camera stream/name edit state
  const [editName, setEditName] = useState("");
  const [editSource, setEditSource] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [metaSaving, setMetaSaving] = useState(false);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [calibration, setCalibration] = useState<CameraCalibrationData | null>(null);
  const [calibImageJson, setCalibImageJson] = useState("[[200, 400], [1080, 400], [1200, 700], [80, 700]]");
  const [calibGroundJson, setCalibGroundJson] = useState("[[0, 0], [12, 0], [12, 20], [0, 20]]");
  const [calibError, setCalibError] = useState<string | null>(null);
  const [calibSaving, setCalibSaving] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraTelemetry = useSessionStore((s) => s.cameraTelemetry);
  const setActiveAttributions = useSessionStore((s) => s.setActiveAttributions);

  useEffect(() => {
    const attrs = cameras
      .map((c) => resolveCameraAttribution(c))
      .filter((a): a is string => Boolean(a));
    setActiveAttributions(attrs);
    return () => setActiveAttributions([]);
  }, [cameras, setActiveAttributions]);

  // Convert incoming coordinates (normalized [0..1] or legacy pixels) to canvas pixels
  const parseIncomingPoints = useCallback((raw: any[]): [number, number][] => {
    if (!raw || !Array.isArray(raw) || raw.length === 0) return [];
    const isNormalized = raw.every(
      (p) =>
        Array.isArray(p) &&
        p.length >= 2 &&
        Number(p[0]) >= 0 &&
        Number(p[0]) <= 1.0 &&
        Number(p[1]) >= 0 &&
        Number(p[1]) <= 1.0
    );

    return raw.map((p) => {
      const px = Number(p[0]);
      const py = Number(p[1]);
      if (isNormalized) {
        return [
          Math.round(px * CANVAS_WIDTH),
          Math.round(py * CANVAS_HEIGHT),
        ];
      }
      return [Math.round(px), Math.round(py)];
    });
  }, []);

  const syncSelectedEditor = useCallback(
    (cam: CameraItem | null) => {
      if (!cam) return;
      setEditName(cam.name);
      setEditSource(cam.source);
      setEditNotes(cam.notes || "");
      setMetaError(null);
    },
    []
  );

  const fetchCameras = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getCameras();
      setCameras(data);
      if (data.length > 0 && !selectedCam) {
        const initialCam =
          (requestedCameraId && data.find((c) => c.id === requestedCameraId)) || data[0];
        setSelectedCam(initialCam);
        syncSelectedEditor(initialCam);
        setPoints(parseIncomingPoints((initialCam.ignore_region as any) || []));
      }
    } catch (e) {
      console.warn("Could not load cameras:", e);
    } finally {
      setLoading(false);
    }
  }, [selectedCam, requestedCameraId, parseIncomingPoints, syncSelectedEditor]);

  useEffect(() => {
    fetchCameras();
  }, [fetchCameras]);

  useEffect(() => {
    if (!selectedCam) {
      setCalibration(null);
      return;
    }
    let cancelled = false;
    api
      .getCameraCalibration(selectedCam.id)
      .then((cal) => {
        if (cancelled) return;
        setCalibration(cal);
        if (cal) {
          setCalibImageJson(JSON.stringify(cal.image_points));
          setCalibGroundJson(JSON.stringify(cal.ground_points));
        }
        setCalibError(null);
      })
      .catch(() => {
        if (!cancelled) setCalibration(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCam]);

  const handleSaveCalibration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCam) return;
    setCalibSaving(true);
    setCalibError(null);
    try {
      const imagePoints = JSON.parse(calibImageJson);
      const groundPoints = JSON.parse(calibGroundJson);
      const saved = await api.setCameraCalibration(selectedCam.id, {
        image_points: imagePoints,
        ground_points: groundPoints,
      });
      setCalibration(saved);
      setSaveStatus(`Saved homography calibration for ${selectedCam.name}`);
      setTimeout(() => setSaveStatus(null), 3000);
    } catch (err: any) {
      setCalibError(err?.message || "Invalid calibration points (need 4 [x, y] pairs).");
    } finally {
      setCalibSaving(false);
    }
  };

  const handleSelectCamera = (cam: CameraItem) => {
    setSelectedCam(cam);
    syncSelectedEditor(cam);
    const parsed = parseIncomingPoints(cam.ignore_region as any || []);
    setPoints(parsed);
    setUndoStack([]);
    setRedoStack([]);
    setIsDirty(false);
    setSelectedIndex(null);
    setHoverIndex(null);
    setSaveStatus(null);
  };

  const handleCreateCamera = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = newCamId.trim().replace(/\s+/g, "_");
    const name = newCamName.trim();
    const source = newCamSource.trim();
    if (!id || !name || !source) {
      setCreateError("Camera ID, name, and live stream URL or source are required.");
      return;
    }
    const lat = newCamLat.trim() === "" ? null : Number(newCamLat);
    const lng = newCamLng.trim() === "" ? null : Number(newCamLng);
    const heading = newCamHeading.trim() === "" ? null : Number(newCamHeading);
    if ((lat !== null && Number.isNaN(lat)) || (lng !== null && Number.isNaN(lng)) || (heading !== null && Number.isNaN(heading))) {
      setCreateError("Latitude, longitude, and heading must be valid numbers.");
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const created = await api.updateCamera(id, {
        name,
        source,
        lat,
        lng,
        heading,
        notes: newCamNotes.trim(),
        settings_profile: {},
        ignore_region: [],
      });
      setCameras((prev) => {
        const exists = prev.some((c) => c.id === created.id);
        return exists ? prev.map((c) => (c.id === created.id ? created : c)) : [...prev, created];
      });
      handleSelectCamera(created);
      setCreateOpen(false);
      setNewCamId("");
      setNewCamName("");
      setNewCamSource("");
      setNewCamLat("");
      setNewCamLng("");
      setNewCamHeading("");
      setNewCamNotes("");
      setSaveStatus(`Registered camera ${created.name}`);
      setTimeout(() => setSaveStatus(null), 3000);
    } catch (err: any) {
      setCreateError(err?.message || "Failed to register camera.");
    } finally {
      setCreating(false);
    }
  };

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCam) return;
    if (!editName.trim() || !editSource.trim()) {
      setMetaError("Camera name and source URL are required.");
      return;
    }
    setMetaSaving(true);
    setMetaError(null);
    try {
      const updated = await api.updateCamera(selectedCam.id, {
        name: editName.trim(),
        source: editSource.trim(),
        lat: selectedCam.lat ?? null,
        lng: selectedCam.lng ?? null,
        heading: selectedCam.heading ?? null,
        notes: editNotes.trim(),
        settings_profile: selectedCam.settings_profile,
        ignore_region: selectedCam.ignore_region,
      });
      setSelectedCam(updated);
      setCameras((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setSaveStatus("Updated camera stream & metadata!");
      setTimeout(() => setSaveStatus(null), 3000);
    } catch (err: any) {
      setMetaError(err?.message || "Failed to update camera.");
    } finally {
      setMetaSaving(false);
    }
  };

  const handleDeleteCamera = async () => {
    if (!selectedCam) return;
    if (!window.confirm(`Remove camera '${selectedCam.name}' (${selectedCam.id})?`)) return;
    try {
      await api.deleteCamera(selectedCam.id);
      const remaining = cameras.filter((c) => c.id !== selectedCam.id);
      setCameras(remaining);
      const next = remaining[0] || null;
      setSelectedCam(next);
      syncSelectedEditor(next);
      setPoints(next ? parseIncomingPoints((next.ignore_region as any) || []) : []);
    } catch (err: any) {
      setMetaError(err?.message || "Failed to delete camera.");
    }
  };

  const handleSaveLocation = async (lat: number | null, lng: number | null, heading: number | null) => {
    if (!selectedCam) return;
    const updated = await api.updateCamera(selectedCam.id, {
      name: selectedCam.name,
      source: selectedCam.source,
      lat,
      lng,
      heading,
      notes: selectedCam.notes,
      settings_profile: selectedCam.settings_profile,
      ignore_region: selectedCam.ignore_region,
    });
    setSelectedCam(updated);
    setCameras((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  // Find nearest vertex index within hit radius
  const getVertexAtPosition = (
    x: number,
    y: number
  ): number | null => {
    for (let i = 0; i < points.length; i++) {
      const [vx, vy] = points[i];
      const dist = Math.hypot(vx - x, vy - y);
      if (dist <= HIT_RADIUS) {
        return i;
      }
    }
    return null;
  };

  // Snap calculation
  const applySnap = useCallback(
    (px: number, py: number): [number, number] => {
      if (!snapToEdge) return [px, py];
      const SNAP_THRESHOLD = 14;
      let sx = px;
      let sy = py;
      if (Math.abs(px - 0) <= SNAP_THRESHOLD) sx = 0;
      else if (Math.abs(px - CANVAS_WIDTH) <= SNAP_THRESHOLD) sx = CANVAS_WIDTH;
      if (Math.abs(py - 0) <= SNAP_THRESHOLD) sy = 0;
      else if (Math.abs(py - CANVAS_HEIGHT) <= SNAP_THRESHOLD) sy = CANVAS_HEIGHT;
      return [sx, sy];
    },
    [snapToEdge]
  );

  // Draw polygon, grid, and interactive vertex handles
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // 1. Draw subtle background coordinate grid
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(100, 116, 139, 0.15)";
    const step = 40;
    for (let x = 0; x <= CANVAS_WIDTH; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CANVAS_HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y <= CANVAS_HEIGHT; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_WIDTH, y);
      ctx.stroke();
    }

    // 2. Draw mock road vanishing lines
    ctx.strokeStyle = "rgba(148, 163, 184, 0.12)";
    ctx.beginPath();
    ctx.moveTo(0, CANVAS_HEIGHT);
    ctx.lineTo(CANVAS_WIDTH / 2, CANVAS_HEIGHT * 0.35);
    ctx.lineTo(CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.stroke();

    // 3. Draw Polygon (if 2 or more vertices exist)
    if (points.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(points[0][0], points[0][1]);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i][0], points[i][1]);
      }
      ctx.closePath();

      // Theme-dependent fill & stroke
      if (mode === "ignore") {
        ctx.fillStyle = "rgba(239, 68, 68, 0.22)";
        ctx.strokeStyle = "#f43f5e";
      } else {
        ctx.fillStyle = "rgba(16, 185, 129, 0.22)";
        ctx.strokeStyle = "#10b981";
      }
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
    }

    // 4. Draw interactive Vertex Handles
    points.forEach(([px, py], i) => {
      const isHover = hoverIndex === i;
      const isSel = selectedIndex === i;

      ctx.beginPath();
      ctx.arc(px, py, VERTEX_RADIUS + (isHover ? 2 : 0), 0, Math.PI * 2);

      if (isSel) {
        ctx.fillStyle = "#38bdf8";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 3;
      } else if (isHover) {
        ctx.fillStyle = "#facc15";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
      } else {
        ctx.fillStyle = mode === "ignore" ? "#e11d48" : "#059669";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
      }

      ctx.fill();
      ctx.stroke();

      // Vertex label P1, P2...
      ctx.fillStyle = isSel ? "#38bdf8" : "#cbd5e1";
      ctx.font = "bold 10px monospace";
      const label = `P${i + 1}`;
      ctx.fillText(label, px + 9, py - 6);
    });
  }, [points, hoverIndex, selectedIndex, isDragging, dragIndex, mode]);

  // Canvas Mouse Handlers
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const rawX = Math.round(e.clientX - rect.left);
    const rawY = Math.round(e.clientY - rect.top);
    const [x, y] = applySnap(rawX, rawY);

    if (e.button !== 0) return;

    const hit = getVertexAtPosition(x, y);
    if (hit !== null) {
      setIsDragging(true);
      setDragIndex(hit);
      setSelectedIndex(hit);
    } else {
      if (points.length >= 12) {
        alert("Maximum 12 vertices allowed for exclusion polygon.");
        return;
      }
      setUndoStack((prev) => [...prev, points]);
      setRedoStack([]);
      setIsDirty(true);
      const newPoints: [number, number][] = [...points, [x, y]];
      setPoints(newPoints);
      setSelectedIndex(newPoints.length - 1);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const rawX = Math.max(0, Math.min(CANVAS_WIDTH, Math.round(e.clientX - rect.left)));
    const rawY = Math.max(0, Math.min(CANVAS_HEIGHT, Math.round(e.clientY - rect.top)));
    const [x, y] = applySnap(rawX, rawY);

    if (isDragging && dragIndex !== null) {
      const updated = [...points];
      updated[dragIndex] = [x, y];
      setPoints(updated);
      setIsDirty(true);
    } else {
      const hit = getVertexAtPosition(rawX, rawY);
      setHoverIndex(hit);
    }
  };

  const handleMouseUp = () => {
    if (isDragging) {
      setUndoStack((prev) => [...prev, points]);
      setRedoStack([]);
    }
    setIsDragging(false);
    setDragIndex(null);
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.round(e.clientX - rect.left);
    const y = Math.round(e.clientY - rect.top);

    const hit = getVertexAtPosition(x, y);
    if (hit !== null) {
      deleteVertex(hit);
    }
  };

  const deleteVertex = (idx: number) => {
    setUndoStack((prev) => [...prev, points]);
    setRedoStack([]);
    setIsDirty(true);
    const updated = points.filter((_, i) => i !== idx);
    setPoints(updated);
    if (selectedIndex === idx) {
      setSelectedIndex(null);
    } else if (selectedIndex !== null && selectedIndex > idx) {
      setSelectedIndex(selectedIndex - 1);
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0) {
      if (points.length > 0) {
        setRedoStack((prev) => [...prev, points]);
        setPoints(points.slice(0, -1));
        setIsDirty(true);
      }
      return;
    }
    const previous = undoStack[undoStack.length - 1];
    setRedoStack((prev) => [...prev, points]);
    setUndoStack((prev) => prev.slice(0, -1));
    setPoints(previous);
    setIsDirty(true);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((prev) => [...prev, points]);
    setRedoStack((prev) => prev.slice(0, -1));
    setPoints(next);
    setIsDirty(true);
  };

  const handleClear = () => {
    if (points.length > 0) {
      setUndoStack((prev) => [...prev, points]);
      setRedoStack([]);
      setIsDirty(true);
    }
    setPoints([]);
    setSelectedIndex(null);
    setHoverIndex(null);
  };

  // Presets
  const applyPreset = (presetType: "overhead" | "left_sidewalk" | "right_shoulder" | "center_median") => {
    setUndoStack((prev) => [...prev, points]);
    setRedoStack([]);
    setIsDirty(true);

    switch (presetType) {
      case "overhead":
        setPoints([
          [0, 0],
          [CANVAS_WIDTH, 0],
          [CANVAS_WIDTH, Math.round(CANVAS_HEIGHT * 0.28)],
          [0, Math.round(CANVAS_HEIGHT * 0.28)],
        ]);
        break;
      case "left_sidewalk":
        setPoints([
          [0, 0],
          [Math.round(CANVAS_WIDTH * 0.22), 0],
          [Math.round(CANVAS_WIDTH * 0.28), CANVAS_HEIGHT],
          [0, CANVAS_HEIGHT],
        ]);
        break;
      case "right_shoulder":
        setPoints([
          [Math.round(CANVAS_WIDTH * 0.78), 0],
          [CANVAS_WIDTH, 0],
          [CANVAS_WIDTH, CANVAS_HEIGHT],
          [Math.round(CANVAS_WIDTH * 0.72), CANVAS_HEIGHT],
        ]);
        break;
      case "center_median":
        setPoints([
          [Math.round(CANVAS_WIDTH * 0.44), Math.round(CANVAS_HEIGHT * 0.40)],
          [Math.round(CANVAS_WIDTH * 0.56), Math.round(CANVAS_HEIGHT * 0.40)],
          [Math.round(CANVAS_WIDTH * 0.58), CANVAS_HEIGHT],
          [Math.round(CANVAS_WIDTH * 0.42), CANVAS_HEIGHT],
        ]);
        break;
    }
    setSelectedIndex(null);
  };

  const handleSaveRegion = async () => {
    if (!selectedCam) return;
    try {
      const normalizedCoordinates = points.map(([x, y]) => [
        Number((x / CANVAS_WIDTH).toFixed(4)),
        Number((y / CANVAS_HEIGHT).toFixed(4)),
      ]);

      const updated = await api.updateCamera(selectedCam.id, {
        ignore_region: normalizedCoordinates,
      });

      setSelectedCam(updated);
      setCameras((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setIsDirty(false);
      setSaveStatus("Saved & normalized to [0..1]!");
      setTimeout(() => setSaveStatus(null), 3000);
    } catch (err) {
      console.error("Failed to save ignore region:", err);
      alert("Failed to save region to server.");
    }
  };

  return (
    <div className="space-y-6 relative">
      {/* Header */}
      <GlassCard className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3" glowColor="cyan">
        <div>
          <div className="flex items-center gap-2">
            <Camera className="w-5 h-5 text-cyan-400" />
            <h2 className="text-sm font-extrabold font-display uppercase tracking-wider text-slate-100">
              CCTV Camera Inventory & Interactive ROI Editor
            </h2>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5 font-sans">
            Register live RTSP/HLS/HTTP road CCTV streams, assign GPS coordinates, or draw normalized ROI masks.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setImportOpen(true)}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Import Road Cams</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setCreateOpen((prev) => !prev)}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Live Camera</span>
          </Button>
        </div>
      </GlassCard>

      {createOpen && (
        <GlassCard className="p-4 space-y-3" glowColor="cyan">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300 font-display">
              <Radio className="w-4 h-4" />
              <span>Register New Road CCTV Stream</span>
            </div>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>
          <form onSubmit={handleCreateCamera} className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <input
              type="text"
              value={newCamId}
              onChange={(e) => setNewCamId(e.target.value)}
              placeholder="Camera ID (e.g. road_cam_05)"
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 font-mono"
            />
            <input
              type="text"
              value={newCamName}
              onChange={(e) => setNewCamName(e.target.value)}
              placeholder="Name (e.g. NH-48 Flyover North)"
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500"
            />
            <input
              type="text"
              value={newCamSource}
              onChange={(e) => setNewCamSource(e.target.value)}
              placeholder="rtsp://, https://...m3u8, .mp4, or .jpg"
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 font-mono"
            />
            <input
              type="text"
              value={newCamLat}
              onChange={(e) => setNewCamLat(e.target.value)}
              placeholder="Latitude (optional, e.g. 51.5096)"
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 font-mono"
            />
            <input
              type="text"
              value={newCamLng}
              onChange={(e) => setNewCamLng(e.target.value)}
              placeholder="Longitude (optional, e.g. -0.1348)"
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 font-mono"
            />
            <input
              type="text"
              value={newCamHeading}
              onChange={(e) => setNewCamHeading(e.target.value)}
              placeholder="Heading 0-360° (optional)"
              className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 font-mono"
            />
            <input
              type="text"
              value={newCamNotes}
              onChange={(e) => setNewCamNotes(e.target.value)}
              placeholder="Location notes (optional)"
              className="md:col-span-2 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500"
            />
            <div className="flex items-center justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={creating}>
                <Save className="w-3.5 h-3.5" />
                <span>{creating ? "Saving..." : "Save Camera"}</span>
              </Button>
            </div>
            {createError && (
              <div className="md:col-span-3 p-2 rounded-lg bg-rose-950/80 border border-rose-700 text-rose-200 font-mono text-[11px]">
                {createError}
              </div>
            )}
          </form>
        </GlassCard>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left: Camera List */}
        <div className="space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-300 font-display">
            Registered Cameras ({cameras.length})
          </div>

          {loading && (
            <div className="space-y-2">
              <SkeletonRow />
              <SkeletonRow />
              <SkeletonRow />
            </div>
          )}

          {!loading && cameras.length === 0 && (
            <EmptyState
              icon={Camera}
              title="No Cameras Registered"
              description="No active CCTV cameras detected on the network. Configure streams or add cameras in backend."
            />
          )}

          {cameras.map((cam) => {
            const isSelected = selectedCam?.id === cam.id;
            const tel = cameraTelemetry[cam.id];
            const isAlert = tel && tel.confirmed_accidents > 0;

            return (
              <div
                key={cam.id}
                onClick={() => handleSelectCamera(cam)}
                className={`p-3.5 rounded-xl border cursor-pointer transition flex items-start justify-between ${
                  isSelected
                    ? "bg-cyan-950/30 border-cyan-400/80 shadow-lg ring-1 ring-cyan-400/50"
                    : "bg-surface/60 border-[var(--border-subtle)] hover:border-slate-700 hover:bg-slate-850"
                }`}
              >
                <div className="space-y-1 min-w-0 flex-1 pr-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isAlert ? "bg-red-500 animate-ping" : "bg-emerald-400"
                      }`}
                    />
                    <span className="text-xs font-bold text-slate-100 truncate">{cam.name}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono truncate" title={cam.source}>
                    ID: {cam.id} • Source: {cam.source}
                  </div>
                  {cam.notes && <p className="text-[11px] text-slate-500 font-sans truncate">{cam.notes}</p>}
                </div>

                <div className="flex flex-col items-end gap-1">
                  <FeedKindBadge feedKind={resolveFeedKind(cam)} />
                  <span className="font-mono text-[10px] bg-slate-950 px-2 py-0.5 rounded border border-slate-800 text-slate-400 uppercase">
                    {cam.ignore_region?.length ? `${cam.ignore_region.length} pts ROI` : "Full Frame"}
                  </span>
                  {cam.id === "cam_01" && (
                    <span className="font-mono text-[9px] bg-emerald-950/60 border border-emerald-800 text-emerald-400 px-1.5 py-0.5 rounded">
                      Calibrated km/h
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Interactive Polygon Editor Canvas */}
        <div className="lg:col-span-2 space-y-4">
          <GlassCard className="p-4 shadow-xl space-y-3" glowColor="cyan">
            {/* Top Editor Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 flex items-center gap-2 font-display">
                  <span>Interactive ROI Polygon Editor:</span>
                  <span className="text-cyan-400">{selectedCam?.name}</span>
                </h3>
                <p className="text-[11px] text-slate-400 font-sans">
                  Left-click to add/drag vertices • Right-click on vertex to delete
                </p>
              </div>

              {/* Mode Toggle & Snap Button */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSnapToEdge(!snapToEdge)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono transition ${
                    snapToEdge
                      ? "bg-cyan-950 text-cyan-300 border-cyan-700 font-bold"
                      : "bg-slate-900 text-slate-400 border-slate-800"
                  }`}
                  title="Snap vertices within 14px of canvas edge"
                >
                  <Magnet className="w-3.5 h-3.5" />
                  <span>Snap: {snapToEdge ? "ON" : "OFF"}</span>
                </button>

                <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800">
                  <button
                    onClick={() => setMode("ignore")}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition ${
                      mode === "ignore"
                        ? "bg-rose-600 text-white shadow"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Ignore Region</span>
                  </button>
                  <button
                    onClick={() => setMode("detection")}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition ${
                      mode === "detection"
                        ? "bg-emerald-600 text-white shadow"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>Detection Zone</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Canvas Viewport */}
            <div className="relative aspect-video bg-black rounded-xl overflow-hidden border border-slate-800 flex items-center justify-center select-none shadow-2xl">
              <canvas
                ref={canvasRef}
                width={CANVAS_WIDTH}
                height={CANVAS_HEIGHT}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onContextMenu={handleContextMenu}
                className="w-full h-full object-contain cursor-crosshair"
                style={{
                  cursor: isDragging
                    ? "grabbing"
                    : hoverIndex !== null
                    ? "grab"
                    : "crosshair",
                }}
              />

              {/* Status pill overlay */}
              <div className="absolute top-2 left-2 flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase border ${
                    mode === "ignore"
                      ? "bg-rose-950/90 border-rose-800 text-rose-300"
                      : "bg-emerald-950/90 border-emerald-800 text-emerald-300"
                  }`}
                >
                  {mode === "ignore" ? "Exclusion Zone (Alerts Suppressed)" : "Detection Zone (ROI)"}
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-black/80 border border-slate-800 text-slate-300">
                  {points.length} vertices
                </span>
              </div>
            </div>

            {/* Presets and Editor Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-mono text-slate-500 mr-1">Presets:</span>
                <button
                  onClick={() => applyPreset("overhead")}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] rounded-lg font-medium transition"
                >
                  Overhead Sign
                </button>
                <button
                  onClick={() => applyPreset("left_sidewalk")}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] rounded-lg font-medium transition"
                >
                  Left Sidewalk
                </button>
                <button
                  onClick={() => applyPreset("right_shoulder")}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] rounded-lg font-medium transition"
                >
                  Right Shoulder
                </button>
                <button
                  onClick={() => applyPreset("center_median")}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] rounded-lg font-medium transition"
                >
                  Median Barrier
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleUndo}
                  disabled={points.length === 0 && undoStack.length === 0}
                  title="Undo last vertex edit"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo</span>
                </Button>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleRedo}
                  disabled={redoStack.length === 0}
                  title="Redo vertex edit"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                  <span>Redo</span>
                </Button>

                {selectedIndex !== null && (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => deleteVertex(selectedIndex)}
                    title="Delete selected vertex"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Del P{selectedIndex + 1}</span>
                  </Button>
                )}

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleClear}
                  disabled={points.length === 0}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </Button>

                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleSaveRegion}
                  disabled={points.length > 0 && points.length < 3}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Save ROI</span>
                </Button>
              </div>
            </div>

            {saveStatus && (
              <div className="p-2 bg-emerald-950/70 border border-emerald-800 text-emerald-300 text-xs rounded-lg flex items-center gap-2 animate-fade-in font-mono">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>{saveStatus}</span>
              </div>
            )}

            {/* Normalized Coordinates Inspector Table */}
            {points.length > 0 && (
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-1.5">
                <div className="flex justify-between items-center text-[10px] font-mono uppercase text-slate-400">
                  <span>Polygon Vertex Table (Pixel & Normalized Coordinates)</span>
                  <span>Normalized: [0.0000, 1.0000]</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {points.map(([px, py], i) => {
                    const normX = (px / CANVAS_WIDTH).toFixed(3);
                    const normY = (py / CANVAS_HEIGHT).toFixed(3);
                    const isSelected = selectedIndex === i;
                    return (
                      <div
                        key={i}
                        onClick={() => setSelectedIndex(i)}
                        className={`p-2 rounded-lg border text-[11px] font-mono cursor-pointer flex items-center justify-between transition ${
                          isSelected
                            ? "bg-cyan-950/80 border-cyan-500 text-cyan-200"
                            : "bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700"
                        }`}
                      >
                        <span className="font-bold text-slate-300">P{i + 1}:</span>
                        <span className="tabular-nums">
                          [{normX}, {normY}]
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteVertex(i);
                          }}
                          className="text-slate-500 hover:text-rose-400 ml-1"
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </GlassCard>

          {/* Stationary CCTV Stream Config, Placement & Heading Map */}
          {selectedCam && (
            <GlassCard className="p-4 space-y-4" glowColor="cyan">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 flex items-center gap-1.5 font-display">
                  <Radio className="w-4 h-4 text-cyan-400" />
                  <span>Stream Source & Metadata ({selectedCam.id})</span>
                </h3>
                <button
                  type="button"
                  onClick={handleDeleteCamera}
                  className="text-[11px] font-mono text-rose-400 hover:text-rose-300 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Camera</span>
                </button>
              </div>
              <form onSubmit={handleSaveMetadata} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="space-y-1">
                  <label className="block font-mono text-[10px] uppercase text-slate-400">Camera Name</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-mono text-[10px] uppercase text-slate-400">Stream URL / Source</label>
                  <input
                    type="text"
                    value={editSource}
                    onChange={(e) => setEditSource(e.target.value)}
                    placeholder="rtsp://, https://...m3u8, .mp4, .jpg, or sample1"
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 font-mono"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2 flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
                  <div className="flex-1 space-y-1">
                    <label className="block font-mono text-[10px] uppercase text-slate-400">Notes</label>
                    <input
                      type="text"
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100"
                    />
                  </div>
                  <Button type="submit" variant="primary" size="sm" disabled={metaSaving}>
                    <Save className="w-3.5 h-3.5" />
                    <span>{metaSaving ? "Saving..." : "Update Stream"}</span>
                  </Button>
                </div>
                {metaError && (
                  <div className="sm:col-span-2 p-2 rounded-lg bg-rose-950/80 border border-rose-700 text-rose-200 font-mono text-[11px]">
                    {metaError}
                  </div>
                )}
              </form>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 flex items-center gap-1.5 font-display">
                  <MapPin className="w-4 h-4 text-emerald-400" />
                  <span>Geospatial Placement & Heading ({selectedCam.name})</span>
                </h3>
                <span className="text-[10px] font-mono text-cyan-400">Interactive Pinning</span>
              </div>

              <CameraLocationPicker
                camera={selectedCam}
                onSaveLocation={handleSaveLocation}
              />

              {/* Road-Plane Homography Calibration Section */}
              <div id="calibration" className="pt-3 border-t border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-display">
                    Road-Plane Homography Calibration ({selectedCam.id})
                  </h4>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                      calibration
                        ? "bg-emerald-950/70 border-emerald-700 text-emerald-300"
                        : "bg-amber-950/70 border-amber-700 text-amber-300"
                    }`}
                  >
                    {calibration ? "Calibrated (km/h active)" : "Uncalibrated (px/s only)"}
                  </span>
                </div>
                <form onSubmit={handleSaveCalibration} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className="space-y-1">
                    <label className="block font-mono text-[10px] text-slate-400">
                      4 Image Points (px)
                    </label>
                    <input
                      type="text"
                      value={calibImageJson}
                      onChange={(e) => setCalibImageJson(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 font-mono text-[11px]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-mono text-[10px] text-slate-400">
                      4 Ground Points (meters)
                    </label>
                    <input
                      type="text"
                      value={calibGroundJson}
                      onChange={(e) => setCalibGroundJson(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-100 font-mono text-[11px]"
                    />
                  </div>
                  {calibError && (
                    <div className="sm:col-span-2 text-[11px] font-mono text-rose-300">
                      {calibError}
                    </div>
                  )}
                  <div className="sm:col-span-2 flex justify-end">
                    <Button type="submit" variant="secondary" size="sm" disabled={calibSaving}>
                      <Save className="w-3.5 h-3.5" />
                      <span>{calibSaving ? "Saving..." : "Save Homography Calibration"}</span>
                    </Button>
                  </div>
                </form>
              </div>
            </GlassCard>
          )}
        </div>
      </div>

      {/* Sticky Unsaved Changes Bar */}
      {isDirty && (
        <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-50 bg-slate-950/95 border border-cyan-500/50 px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-4 animate-fade-in backdrop-blur-xl">
          <div className="text-xs font-mono text-slate-200">
            Unsaved ROI modifications for <span className="text-cyan-400 font-bold">{selectedCam?.name}</span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                if (selectedCam) {
                  setPoints(parseIncomingPoints(selectedCam.ignore_region as any || []));
                  setIsDirty(false);
                }
              }}
            >
              Discard
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleSaveRegion}
              disabled={points.length > 0 && points.length < 3}
            >
              Save Changes
            </Button>
          </div>
        </div>
      )}
      <PublicCameraImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={async (imported) => {
          const updatedList = await api.getCameras();
          setCameras(updatedList);
          if (imported.length > 0) {
            handleSelectCamera(imported[0]);
            setSaveStatus(`Imported ${imported.length} road CCTV camera(s)!`);
            setTimeout(() => setSaveStatus(null), 4000);
          }
        }}
      />
      {cameras.some((c) => resolveCameraAttribution(c)) && (
        <footer className="text-[11px] font-mono text-slate-400 px-1 flex flex-wrap items-center justify-between gap-2">
          <span>
            {Array.from(
              new Set(
                cameras
                  .map((c) => resolveCameraAttribution(c))
                  .filter((a): a is string => Boolean(a))
              )
            ).join(" • ")}
          </span>
          <span>Idle - open to start analysis • Max 4 concurrent sessions</span>
        </footer>
      )}
    </div>
  );
};
