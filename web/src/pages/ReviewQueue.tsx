import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useSessionStore } from "../store/useSessionStore";
import { api } from "../api/client";
import { IncidentItem } from "../api/types";
import { GlassCard } from "../components/ui/GlassCard";
import { Badge, Button, Kbd } from "../components/ui";
import {
  Download,
  Filter,
  Search,
  ChevronRight,
  Info,
  ShieldAlert,
  Copy,
  Check,
  ExternalLink,
  Camera,
  CheckCircle2,
  XCircle,
  HelpCircle,
} from "lucide-react";

export const ReviewQueue: React.FC = () => {
  const navigate = useNavigate();
  const addToast = useSessionStore((s) => s.addToast);

  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  // Filters
  const [cameraFilter, setCameraFilter] = useState<string>("");
  const [verdictFilter, setVerdictFilter] = useState<string>("");
  const [originFilter, setOriginFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch((prev) => (prev !== searchQuery ? searchQuery : prev));
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Keyboard cursor selection
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Evidence carousel slide in detail pane
  const [evidenceTab, setEvidenceTab] = useState<"frame" | "kinematics" | "audit">("frame");

  const fetchIncidents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getIncidents({
        camera_id: cameraFilter || undefined,
        verdict: verdictFilter || undefined,
        origin: originFilter || undefined,
        search: debouncedSearch || undefined,
        limit: 100,
      });
      setIncidents(res.items);
      setTotal(res.total);
    } catch (e) {
      console.warn("Failed to load incidents:", e);
    } finally {
      setLoading(false);
    }
  }, [cameraFilter, verdictFilter, originFilter, debouncedSearch]);

  useEffect(() => {
    fetchIncidents();
  }, [fetchIncidents]);

  // Optimistic verdict update
  const applyVerdict = useCallback(
    async (id: string, verdict: "true_accident" | "false_alarm" | "unsure") => {
      // Optimistic update
      setIncidents((prev) =>
        prev.map((item) => (item.id === id ? { ...item, verdict } : item))
      );

      try {
        const updated = await api.updateIncidentVerdict(id, verdict);
        setIncidents((prev) =>
          prev.map((item) => (item.id === id ? updated : item))
        );
        addToast({
          type: "info",
          title: "Verdict Recorded",
          message: `Incident marked as ${verdict.replace("_", " ")}.`,
        });
      } catch (err) {
        console.error("Failed to update verdict:", err);
        // Rollback on failure
        fetchIncidents();
        addToast({
          type: "cleared",
          title: "Update Failed",
          message: "Failed to persist verdict to backend.",
        });
      }
    },
    [addToast, fetchIncidents]
  );

  // Selected incident object
  const selectedIncident = useMemo(
    () => incidents[selectedIndex] || null,
    [incidents, selectedIndex]
  );

  // Keyboard navigation & verdict shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement;
      if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) return;

      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((i) => Math.min(incidents.length - 1, i + 1));
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((i) => Math.max(0, i - 1));
      } else if (e.key === "Enter" && incidents[selectedIndex]) {
        e.preventDefault();
        navigate(`/incidents/${incidents[selectedIndex].id}`);
      } else if (e.key.toLowerCase() === "t" && incidents[selectedIndex]) {
        e.preventDefault();
        applyVerdict(incidents[selectedIndex].id, "true_accident");
      } else if (e.key.toLowerCase() === "f" && incidents[selectedIndex]) {
        e.preventDefault();
        applyVerdict(incidents[selectedIndex].id, "false_alarm");
      } else if (e.key.toLowerCase() === "u" && incidents[selectedIndex]) {
        e.preventDefault();
        applyVerdict(incidents[selectedIndex].id, "unsure");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedIndex, incidents, navigate, applyVerdict]);

  const handleBulkVerdict = async (verdict: "true_accident" | "false_alarm") => {
    if (selectedIds.size === 0) return;
    for (const id of selectedIds) {
      await api.updateIncidentVerdict(id, verdict);
    }
    fetchIncidents();
    setSelectedIds(new Set());
  };

  const handleCopyId = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    navigator.clipboard?.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Counts for filter pills
  const counts = useMemo(() => {
    return {
      all: total,
      unreviewed: incidents.filter((i) => !i.verdict).length,
      confirmed: incidents.filter((i) => i.verdict === "true_accident").length,
      falseAlarm: incidents.filter((i) => i.verdict === "false_alarm").length,
    };
  }, [incidents, total]);

  return (
    <div className="space-y-4">
      {/* Header & Global Actions */}
      <GlassCard className="p-4 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4" glowColor="cyan">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-extrabold font-display tracking-tight uppercase text-slate-100 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-cyan-400" />
              <span>Incident Review Queue</span>
            </h2>
            <span className="font-mono text-xs px-2 py-0.5 rounded-lg bg-slate-800 text-slate-300 border border-slate-700 tabular-nums">
              {total} Total
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 mt-1 font-mono">
            <span>Keyboard triage:</span>
            <span className="flex items-center gap-1"><Kbd size="sm">J</Kbd>/<Kbd size="sm">K</Kbd> Navigate</span>
            <span>•</span>
            <span className="flex items-center gap-1"><Kbd size="sm">T</Kbd> Crash</span>
            <span>•</span>
            <span className="flex items-center gap-1"><Kbd size="sm">F</Kbd> False</span>
            <span>•</span>
            <span className="flex items-center gap-1"><Kbd size="sm">U</Kbd> Unsure</span>
            <span>•</span>
            <span className="flex items-center gap-1"><Kbd size="sm">↵</Kbd> Inspect</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.size > 0 && (
            <div className="flex items-center gap-1.5 mr-2">
              <span className="text-xs font-mono text-slate-400 tabular-nums">{selectedIds.size} selected</span>
              <Button
                variant="danger"
                size="sm"
                onClick={() => handleBulkVerdict("true_accident")}
              >
                Mark Accident
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => handleBulkVerdict("false_alarm")}
              >
                Mark False Alarm
              </Button>
            </div>
          )}

          <a
            href={`${import.meta.env.VITE_API_URL || ""}/api/incidents/export.csv`}
            download
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition shadow-sm"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>Export CSV</span>
          </a>
        </div>
      </GlassCard>

      {/* Filter Bar with Filter Pills & Debounced Search */}
      <GlassCard className="p-3 flex flex-wrap items-center gap-2 text-xs" glowColor="cyan">
        <div className="flex items-center gap-1.5 text-slate-400 mr-2">
          <Filter className="w-3.5 h-3.5 text-cyan-400" />
          <span className="font-mono">Filters:</span>
        </div>

        {/* Quick Filter Pills */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => setVerdictFilter("")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition flex items-center gap-1.5 ${
              verdictFilter === ""
                ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-bold"
                : "bg-slate-800/80 text-slate-400 border border-slate-700/80 hover:text-white"
            }`}
          >
            <span>All</span>
            <span className="tabular-nums font-bold text-[10px] opacity-80">({counts.all})</span>
          </button>
          <button
            onClick={() => setVerdictFilter("unreviewed")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition flex items-center gap-1.5 ${
              verdictFilter === "unreviewed"
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold"
                : "bg-slate-800/80 text-slate-400 border border-slate-700/80 hover:text-white"
            }`}
          >
            <span>Unreviewed</span>
            <span className="tabular-nums font-bold text-[10px] opacity-80">({counts.unreviewed})</span>
          </button>
          <button
            onClick={() => setVerdictFilter("true_accident")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition flex items-center gap-1.5 ${
              verdictFilter === "true_accident"
                ? "bg-rose-500/20 text-rose-300 border border-rose-500/40 font-bold"
                : "bg-slate-800/80 text-slate-400 border border-slate-700/80 hover:text-white"
            }`}
          >
            <span>Accidents</span>
            <span className="tabular-nums font-bold text-[10px] opacity-80">({counts.confirmed})</span>
          </button>
          <button
            onClick={() => setVerdictFilter("false_alarm")}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition flex items-center gap-1.5 ${
              verdictFilter === "false_alarm"
                ? "bg-slate-700 text-slate-200 border border-slate-600 font-bold"
                : "bg-slate-800/80 text-slate-400 border border-slate-700/80 hover:text-white"
            }`}
          >
            <span>False Alarms</span>
            <span className="tabular-nums font-bold text-[10px] opacity-80">({counts.falseAlarm})</span>
          </button>
        </div>

        {/* Dropdowns for test & deep query compatibility */}
        <select
          value={verdictFilter}
          onChange={(e) => setVerdictFilter(e.target.value)}
          className="bg-slate-800/90 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-200 focus:outline-none focus:border-cyan-500 text-xs font-mono"
        >
          <option value="">All Verdicts</option>
          <option value="unreviewed">Unreviewed Only</option>
          <option value="true_accident">True Accident</option>
          <option value="false_alarm">False Alarm</option>
          <option value="unsure">Unsure</option>
        </select>

        {/* Origin Filter */}
        <select
          value={originFilter}
          onChange={(e) => setOriginFilter(e.target.value)}
          className="bg-slate-800/90 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-200 focus:outline-none focus:border-cyan-500 text-xs font-mono"
        >
          <option value="">All Origins</option>
          <option value="detector">YOLO Detector</option>
          <option value="collision_heuristic">Collision Heuristic</option>
          <option value="both">Dual Verified</option>
        </select>

        {/* Camera Filter */}
        <select
          value={cameraFilter}
          onChange={(e) => setCameraFilter(e.target.value)}
          className="bg-slate-800/90 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-200 focus:outline-none focus:border-cyan-500 text-xs font-mono"
        >
          <option value="">All Cameras</option>
          <option value="cam_01">Camera 01</option>
          <option value="cam_02">Camera 02</option>
          <option value="cam_03">Camera 03</option>
          <option value="cam_04">Camera 04</option>
        </select>

        {/* Search */}
        <div className="flex-1 min-w-[180px] relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
          <input
            type="text"
            placeholder="Search incident ID or notes..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-800/90 border border-slate-700 rounded-lg pl-8 pr-3 py-1 text-slate-200 placeholder-slate-500 text-xs font-mono focus:outline-none focus:border-cyan-500"
          />
        </div>
      </GlassCard>

      {/* Master-Detail Layout: Table on left, Detailed inspection on right on desktop >=1024px */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Left: Incident Table List (col-span-7) */}
        <div className="lg:col-span-7 space-y-3">
          <GlassCard className="overflow-hidden p-0 shadow-lg" glowColor="cyan">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/90 border-b border-slate-800 font-mono text-[11px] text-slate-400 uppercase tracking-wider">
                  <tr>
                    <th className="p-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.size === incidents.length && incidents.length > 0}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedIds(new Set(incidents.map((i) => i.id)));
                          else setSelectedIds(new Set());
                        }}
                        className="rounded border-slate-700 bg-slate-800 text-cyan-500 focus:ring-cyan-400"
                      />
                    </th>
                    <th className="p-3">Incident</th>
                    <th className="p-3">Camera</th>
                    <th className="p-3">Time</th>
                    <th className="p-3">Conf</th>
                    <th className="p-3">Verdict</th>
                    <th className="p-3 text-right">Triage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-sans">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="p-12 text-center text-slate-500 font-mono">
                        Loading incident queue...
                      </td>
                    </tr>
                  ) : incidents.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-12 text-center text-slate-500 font-mono">
                        No incidents matching selected filters.
                      </td>
                    </tr>
                  ) : (
                    incidents.map((inc, idx) => {
                      const isCurrent = idx === selectedIndex;
                      const isChecked = selectedIds.has(inc.id);

                      let verdictBadge = (
                        <Badge variant="neutral" size="sm">
                          Unreviewed
                        </Badge>
                      );
                      if (inc.verdict === "true_accident") {
                        verdictBadge = (
                          <Badge variant="critical" size="sm" pulse>
                            Crash
                          </Badge>
                        );
                      } else if (inc.verdict === "false_alarm") {
                        verdictBadge = (
                          <Badge variant="neutral" size="sm">
                            False Alarm
                          </Badge>
                        );
                      } else if (inc.verdict === "unsure") {
                        verdictBadge = (
                          <Badge variant="warning" size="sm">
                            Unsure
                          </Badge>
                        );
                      }

                      return (
                        <tr
                          key={inc.id}
                          onClick={() => setSelectedIndex(idx)}
                          onDoubleClick={() => navigate(`/incidents/${inc.id}`)}
                          className={`cursor-pointer transition select-none ${
                            isCurrent
                              ? "bg-cyan-950/25 ring-1 ring-inset ring-cyan-400/80 shadow-[inset_0_0_12px_rgba(6,182,212,0.15)]"
                              : "hover:bg-slate-800/40"
                          }`}
                        >
                          <td className="p-3 text-center" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                const next = new Set(selectedIds);
                                if (e.target.checked) next.add(inc.id);
                                else next.delete(inc.id);
                                setSelectedIds(next);
                              }}
                              className="rounded border-slate-700 bg-slate-800 text-cyan-500 focus:ring-cyan-400"
                            />
                          </td>

                          <td className="p-3">
                            <div className="font-bold text-slate-100 flex items-center gap-1.5 font-mono">
                              <span>{inc.id}</span>
                              {inc.peak_conf > 0.8 && (
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shadow-[0_0_6px_#f43f5e]" />
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              Zone #{inc.zone_id} • {inc.involved_vehicle_ids.length} veh
                            </div>
                          </td>

                          <td className="p-3 font-mono text-cyan-300 uppercase font-bold text-[11px]">
                            {inc.camera_id}
                          </td>

                          <td className="p-3 font-mono text-slate-400 text-[11px] tabular-nums">
                            {new Date(inc.confirmed_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                          </td>

                          <td className="p-3 font-mono font-bold text-slate-200 tabular-nums">
                            {(inc.peak_conf * 100).toFixed(0)}%
                          </td>

                          <td className="p-3">{verdictBadge}</td>

                          <td className="p-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  applyVerdict(inc.id, "false_alarm");
                                }}
                                className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-[10px] text-slate-300 font-semibold transition border border-slate-700 flex items-center gap-1"
                                title="Mark as False Alarm (F)"
                              >
                                <span>False</span>
                                <Kbd size="sm">F</Kbd>
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  applyVerdict(inc.id, "true_accident");
                                }}
                                className="px-2 py-0.5 rounded-md bg-rose-600 hover:bg-rose-500 text-[10px] text-white font-bold transition shadow-sm flex items-center gap-1"
                                title="Mark as True Accident (T)"
                              >
                                <span>Crash</span>
                                <Kbd size="sm">T</Kbd>
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigate(`/incidents/${inc.id}`);
                                }}
                                className="p-1 text-slate-400 hover:text-cyan-400 transition"
                                title="Open full incident record (Enter)"
                              >
                                <ChevronRight className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </GlassCard>

          <div className="text-[11px] text-slate-400 flex items-center gap-1.5 px-2">
            <Info className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
            <span>Verdicts are operator assessments logged for compliance and analytics audits.</span>
          </div>
        </div>

        {/* Right: Master-Detail Triage Panel (col-span-5) */}
        <div className="lg:col-span-5 space-y-4">
          {selectedIncident ? (
            <GlassCard className="p-4 space-y-4 border-cyan-500/30 shadow-xl" glowColor="cyan">
              {/* Detail Header & Quick-Copy ID Pill */}
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleCopyId(selectedIncident.id)}
                      className="px-2.5 py-1 rounded-lg bg-slate-950/80 border border-slate-700 hover:border-cyan-500 text-slate-200 font-mono text-xs font-bold flex items-center gap-1.5 transition group"
                      title="Click to copy incident ID"
                    >
                      <span>#{selectedIncident.id}</span>
                      {copiedId === selectedIncident.id ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3 text-slate-400 group-hover:text-cyan-300" />
                      )}
                    </button>
                    <Badge variant={selectedIncident.verdict === "true_accident" ? "critical" : "neutral"} size="sm">
                      {selectedIncident.verdict ? selectedIncident.verdict.replace("_", " ") : "unreviewed"}
                    </Badge>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 mt-1">
                    Camera: <span className="text-cyan-300 font-bold uppercase">{selectedIncident.camera_id}</span> • Zone #{selectedIncident.zone_id}
                  </div>
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate(`/incidents/${selectedIncident.id}`)}
                  className="flex items-center gap-1 text-cyan-400 hover:text-cyan-300"
                >
                  <span>Full Record</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Button>
              </div>

              {/* Evidence Stage / Carousel */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[10px] font-mono">
                    <button
                      onClick={() => setEvidenceTab("frame")}
                      className={`px-2 py-0.5 rounded transition ${
                        evidenceTab === "frame" ? "bg-slate-800 text-cyan-300 font-bold" : "text-slate-400"
                      }`}
                    >
                      Optical Frame
                    </button>
                    <button
                      onClick={() => setEvidenceTab("kinematics")}
                      className={`px-2 py-0.5 rounded transition ${
                        evidenceTab === "kinematics" ? "bg-slate-800 text-cyan-300 font-bold" : "text-slate-400"
                      }`}
                    >
                      Kinematics
                    </button>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">
                    Peak Conf: <span className="text-slate-200 font-bold">{(selectedIncident.peak_conf * 100).toFixed(0)}%</span>
                  </span>
                </div>

                {/* Simulated / Real Evidence Frame Viewport */}
                <div className="relative aspect-video rounded-xl bg-slate-950 border border-slate-800 overflow-hidden flex items-center justify-center">
                  {evidenceTab === "frame" ? (
                    <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
                      <Camera className="w-8 h-8 text-cyan-500/40 mb-2" />
                      <div className="text-xs font-mono text-slate-300 font-bold">
                        Optical Snapshot: Zone #{selectedIncident.zone_id}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 mt-1">
                        Bounding Box: [{selectedIncident.bbox.map((v) => Math.round(v)).join(", ")}]
                      </div>
                    </div>
                  ) : (
                    <div className="w-full h-full p-4 flex flex-col justify-between bg-slate-950 text-slate-300 font-mono text-xs">
                      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                        <span className="text-slate-400">Involved Entities:</span>
                        <span className="text-cyan-400 font-bold">{selectedIncident.involved_vehicle_ids.length} Vehicles</span>
                      </div>
                      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                        <span className="text-slate-400">Candidate Origin:</span>
                        <span className="text-slate-200 font-bold">{selectedIncident.origin}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Recorded Timestamp:</span>
                        <span className="text-slate-200 tabular-nums">
                          {new Date(selectedIncident.confirmed_at).toISOString()}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Triage Decision Action Bar with Visible Kbd Hints */}
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <span className="text-xs font-mono font-bold text-slate-400 uppercase tracking-wider">
                  Operator Verdict Triage
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    onClick={() => applyVerdict(selectedIncident.id, "true_accident")}
                    className="p-2.5 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-700/80 text-rose-200 font-mono text-xs font-bold transition flex flex-col items-center justify-center gap-1 shadow-sm"
                  >
                    <CheckCircle2 className="w-4 h-4 text-rose-400" />
                    <span>True Crash</span>
                    <Kbd size="sm">T</Kbd>
                  </button>

                  <button
                    onClick={() => applyVerdict(selectedIncident.id, "false_alarm")}
                    className="p-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-300 font-mono text-xs font-bold transition flex flex-col items-center justify-center gap-1"
                  >
                    <XCircle className="w-4 h-4 text-slate-400" />
                    <span>False Alarm</span>
                    <Kbd size="sm">F</Kbd>
                  </button>

                  <button
                    onClick={() => applyVerdict(selectedIncident.id, "unsure")}
                    className="p-2.5 rounded-xl bg-amber-950/80 hover:bg-amber-900 border border-amber-700/80 text-amber-200 font-mono text-xs font-bold transition flex flex-col items-center justify-center gap-1"
                  >
                    <HelpCircle className="w-4 h-4 text-amber-400" />
                    <span>Unsure</span>
                    <Kbd size="sm">U</Kbd>
                  </button>
                </div>
              </div>
            </GlassCard>
          ) : (
            <GlassCard className="p-8 text-center space-y-2 border-dashed border-slate-800">
              <ShieldAlert className="w-8 h-8 text-slate-600 mx-auto" />
              <div className="text-xs font-mono text-slate-400">No incident selected</div>
              <p className="text-[11px] text-slate-500">
                Click any row or use <Kbd size="sm">J</Kbd>/<Kbd size="sm">K</Kbd> keys to preview incident details.
              </p>
            </GlassCard>
          )}
        </div>
      </div>
    </div>
  );
};
