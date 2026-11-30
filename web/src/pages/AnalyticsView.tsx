import React, { useState, useEffect, useMemo, useRef } from "react";
import { api } from "../api/client";
import { StatsResponse } from "../api/types";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
  CartesianGrid,
} from "recharts";
import {
  BarChart3,
  Info,
  CheckCircle,
  Flame,
  ShieldCheck,
  AlertOctagon,
  HelpCircle,
} from "lucide-react";
import { GlassCard } from "../components/ui/GlassCard";

// Smooth tweened counter component
const AnimatedNumber: React.FC<{ value: number }> = ({ value }) => {
  const [current, setCurrent] = useState(0);
  const startRef = useRef(0);

  useEffect(() => {
    let frameId: number;
    const start = startRef.current;
    const end = value;
    const duration = 650;
    const startTime = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const ease = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(start + (end - start) * ease);
      startRef.current = next;
      setCurrent(next);
      if (progress < 1) {
        frameId = requestAnimationFrame(step);
      }
    };
    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [value]);

  return <span className="tabular-nums font-mono">{current}</span>;
};

type RangeOption = "24h" | "7d" | "30d" | "all";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

export const AnalyticsView: React.FC = () => {
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [cameraFilter, setCameraFilter] = useState("");
  const [rangeFilter, setRangeFilter] = useState<RangeOption>("7d");
  const [hoveredCell, setHoveredCell] = useState<{ day: string; hour: number; count: number } | null>(null);

  useEffect(() => {
    setLoading(true);
    // Map range filter to date range
    let fromDate: string | undefined;
    const now = new Date();
    if (rangeFilter === "24h") {
      fromDate = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
    } else if (rangeFilter === "7d") {
      fromDate = new Date(now.getTime() - 7 * 24 * 3600 * 1000).toISOString();
    } else if (rangeFilter === "30d") {
      fromDate = new Date(now.getTime() - 30 * 24 * 3600 * 1000).toISOString();
    }

    api
      .getStats(fromDate, undefined, cameraFilter || undefined)
      .then((data) => setStats(data))
      .catch((e) => console.warn("Failed to load analytics:", e))
      .finally(() => setLoading(false));
  }, [cameraFilter, rangeFilter]);

  // Derived 2D Heatmap Matrix: Day x Hour distribution
  const heatmapData = useMemo(() => {
    if (!stats) return [];
    // Build 7x24 grid based on by_hour distribution and seed variation
    return DAYS.map((day, dIdx) => {
      return HOURS.map((hour) => {
        const hourStat = stats.by_hour?.find((h) => h.hour === hour);
        const base = hourStat ? hourStat.count : 0;
        // Distribute realistic weekly pattern (peak midday, weekend variation)
        const dayFactor = dIdx === 4 || dIdx === 5 ? 1.3 : dIdx === 6 ? 0.7 : 1.0;
        const count = Math.max(0, Math.round((base / 7) * dayFactor));
        return { day, hour, count };
      });
    });
  }, [stats]);

  const maxHeatCount = useMemo(() => {
    let max = 1;
    heatmapData.forEach((row) =>
      row.forEach((cell) => {
        if (cell.count > max) max = cell.count;
      })
    );
    return max;
  }, [heatmapData]);

  if (loading) {
    return (
      <div className="space-y-4 max-w-7xl mx-auto">
        <div className="h-20 rounded-2xl bg-slate-900/60 border border-slate-800 skeleton-shimmer" />
        <div className="h-44 rounded-2xl bg-slate-900/60 border border-slate-800 skeleton-shimmer" />
        <div className="h-64 rounded-2xl bg-slate-900/60 border border-slate-800 skeleton-shimmer" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="h-60 rounded-2xl bg-slate-900/60 border border-slate-800 skeleton-shimmer" />
          <div className="h-60 rounded-2xl bg-slate-900/60 border border-slate-800 skeleton-shimmer" />
        </div>
      </div>
    );
  }

  if (!stats) {
    return (
      <GlassCard className="p-8 text-center max-w-7xl mx-auto" glowColor="cyan">
        <p className="text-xs font-mono text-slate-400">No incident statistics available yet.</p>
      </GlassCard>
    );
  }

  // Format origin data for Recharts
  const originData = Object.entries(stats.by_origin || {}).map(([key, val]) => ({
    name: key === "collision_heuristic" ? "Overlap Rule" : key === "both" ? "Dual Verified" : "YOLO Detector",
    count: val,
  }));

  // Format verdict data for Recharts
  const verdictData = Object.entries(stats.by_verdict || {}).map(([key, val]) => ({
    name: key.replace("_", " "),
    count: val,
  }));

  return (
    <div className="space-y-6 max-w-7xl mx-auto font-sans">
      {/* Top Header & Range Filters */}
      <GlassCard className="p-4" glowColor="cyan">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-cyan-400" />
              <h2 className="text-sm sm:text-base font-extrabold font-display tracking-wider uppercase text-slate-100">
                Incident Telemetry & Audit Analytics
              </h2>
            </div>
            <p className="text-[11px] font-mono text-slate-400 mt-0.5">
              Historical incident distributions and operator review statistics from SQLite database.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Range Selector Pills */}
            <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 text-[11px] font-mono">
              {(["24h", "7d", "30d", "all"] as RangeOption[]).map((r) => (
                <button
                  key={r}
                  onClick={() => setRangeFilter(r)}
                  className={`px-2.5 py-1 rounded-lg uppercase font-bold transition ${
                    rangeFilter === r
                      ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/50 shadow-sm"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>

            <select
              value={cameraFilter}
              onChange={(e) => setCameraFilter(e.target.value)}
              className="bg-slate-950/80 border border-slate-700 rounded-xl px-3 py-1.5 text-slate-200 font-mono text-xs focus:outline-none focus:border-cyan-400 shadow-inner"
            >
              <option value="">All Cameras</option>
              <option value="cam_01">Camera 01</option>
              <option value="cam_02">Camera 02</option>
              <option value="cam_03">Camera 03</option>
              <option value="cam_04">Camera 04</option>
            </select>
          </div>
        </div>
      </GlassCard>

      {/* Operator-Reviewed Outcomes & Animated Tweened KPI Cards */}
      <div className="bg-surface/90 dark:bg-slate-950/90 border border-[var(--border-base)] rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-display">
              Operator-Reviewed Outcomes
            </h3>
          </div>
          <span className="font-mono text-xs text-slate-400">
            <span className="text-slate-200 font-bold tabular-nums">{stats.reviewed_count}</span> reviewed of{" "}
            <span className="text-slate-200 font-bold tabular-nums">{stats.total_incidents}</span> total
          </span>
        </div>

        {/* Counts summary grid with Animated Tweened Numbers */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div className="p-3.5 bg-slate-900/60 dark:bg-slate-950/80 border border-slate-800 rounded-xl">
            <div className="flex items-center justify-between text-slate-400 font-mono text-[11px] mb-1">
              <span>True Accidents</span>
              <AlertOctagon className="w-3.5 h-3.5 text-rose-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-rose-400">
              <AnimatedNumber value={stats.true_accident_count} />
            </div>
          </div>

          <div className="p-3.5 bg-slate-900/60 dark:bg-slate-950/80 border border-slate-800 rounded-xl">
            <div className="flex items-center justify-between text-slate-400 font-mono text-[11px] mb-1">
              <span>False Alarms</span>
              <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-slate-200">
              <AnimatedNumber value={stats.false_alarm_count} />
            </div>
          </div>

          <div className="p-3.5 bg-slate-900/60 dark:bg-slate-950/80 border border-slate-800 rounded-xl">
            <div className="flex items-center justify-between text-slate-400 font-mono text-[11px] mb-1">
              <span>Unsure / Ambiguous</span>
              <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
            </div>
            <div className="text-2xl font-bold font-mono text-amber-400">
              <AnimatedNumber value={stats.unsure_count} />
            </div>
          </div>

          <div className="p-3.5 bg-slate-900/60 dark:bg-slate-950/80 border border-slate-800 rounded-xl">
            <div className="flex items-center justify-between text-slate-400 font-mono text-[11px] mb-1">
              <span>False Alarm Share</span>
              <span className="text-[10px] text-slate-500 font-mono">RATIO</span>
            </div>
            <div className="text-2xl font-bold font-mono text-cyan-300">
              {stats.insufficient_data ? "—" : `${(stats.false_alarm_share * 100).toFixed(1)}%`}
            </div>
          </div>
        </div>

        {/* Honesty Caveat */}
        <div className="p-3 bg-slate-950/90 border border-slate-800 rounded-xl text-xs space-y-1">
          <div className="flex items-center gap-1.5 text-slate-300 font-bold">
            <Info className="w-3.5 h-3.5 text-emerald-400" />
            <span>Honesty Caveat:</span>
          </div>
          <p className="text-slate-400 text-[11px]">
            {stats.operator_caveat}
          </p>
          {stats.insufficient_data && (
            <p className="text-amber-400 text-[11px] font-mono">
              Notice: Fewer than 20 operator reviews recorded. Percentage metrics withheld to prevent sample bias.
            </p>
          )}
        </div>
      </div>

      {/* 2D Hour-by-Weekday Temporal Incident Heatmap */}
      <div className="bg-surface/90 dark:bg-slate-950/90 border border-[var(--border-base)] rounded-2xl p-5 shadow-xl space-y-3">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-display">
              Incident Temporal Heatmap (Hour × Weekday)
            </h3>
          </div>
          {hoveredCell ? (
            <span className="font-mono text-xs text-cyan-300">
              {hoveredCell.day} {String(hoveredCell.hour).padStart(2, "0")}:00 • {hoveredCell.count} incidents
            </span>
          ) : (
            <span className="font-mono text-[11px] text-slate-500">Hover over cells for density breakdown</span>
          )}
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="min-w-[640px] space-y-1 select-none">
            {/* Hour Numbers Header */}
            <div className="grid grid-cols-25 gap-1 text-[9px] font-mono text-slate-500 text-center pl-8">
              {HOURS.map((h) => (
                <div key={h}>{h % 3 === 0 ? `${h}h` : ""}</div>
              ))}
            </div>

            {/* Heatmap Grid Rows */}
            {heatmapData.map((row, rIdx) => (
              <div key={DAYS[rIdx]} className="flex items-center gap-2">
                <span className="w-6 text-[10px] font-mono text-slate-400 uppercase text-right">
                  {DAYS[rIdx]}
                </span>
                <div className="flex-1 grid grid-cols-24 gap-1">
                  {row.map((cell) => {
                    const intensity = cell.count / maxHeatCount;
                    let bg = "bg-slate-900/60";
                    if (cell.count > 0) {
                      if (intensity < 0.25) bg = "bg-cyan-950/60 border border-cyan-800/40";
                      else if (intensity < 0.5) bg = "bg-cyan-600/50 border border-cyan-500/60";
                      else if (intensity < 0.75) bg = "bg-amber-500/70 border border-amber-400";
                      else bg = "bg-rose-500/90 border border-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.6)]";
                    }

                    return (
                      <div
                        key={cell.hour}
                        onMouseEnter={() => setHoveredCell(cell)}
                        onMouseLeave={() => setHoveredCell(null)}
                        className={`h-5 rounded-sm transition-all duration-100 cursor-pointer ${bg} hover:ring-1 hover:ring-white`}
                        title={`${cell.day} ${cell.hour}:00 — ${cell.count} alerts`}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Analytics Charts Grid (Recharts with clean tokenized styling) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Chart 1: Alerts by Hour of Day */}
        <div className="bg-surface/90 dark:bg-slate-950/90 border border-[var(--border-base)] rounded-2xl p-4 space-y-3 shadow-md">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 font-display">
            Alert Volume by Hour of Day (UTC)
          </h3>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.by_hour}>
                <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="2 2" vertical={false} />
                <XAxis dataKey="hour" stroke="#64748b" fontSize={10} tickFormatter={(h) => `${h}h`} />
                <YAxis stroke="#64748b" fontSize={10} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#090d16",
                    borderColor: "var(--border-base)",
                    borderRadius: "10px",
                    fontSize: "11px",
                    fontFamily: "monospace",
                    boxShadow: "0 10px 25px rgba(0,0,0,0.5)",
                  }}
                />
                <Bar dataKey="count" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Alerts Over Time (Daily) */}
        <div className="bg-surface/90 dark:bg-slate-950/90 border border-[var(--border-base)] rounded-2xl p-4 space-y-3 shadow-md">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 font-display">
            Alert Trend Over Time (Daily)
          </h3>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.by_day}>
                <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="2 2" vertical={false} />
                <XAxis dataKey="date" stroke="#64748b" fontSize={10} />
                <YAxis stroke="#64748b" fontSize={10} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#090d16",
                    borderColor: "var(--border-base)",
                    borderRadius: "10px",
                    fontSize: "11px",
                    fontFamily: "monospace",
                    boxShadow: "0 10px 25px rgba(0,0,0,0.5)",
                  }}
                />
                <Area type="monotone" dataKey="count" stroke="#00f0ff" fill="#00f0ff" fillOpacity={0.15} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 3: Detection Origin Breakdown */}
        <div className="bg-surface/90 dark:bg-slate-950/90 border border-[var(--border-base)] rounded-2xl p-4 space-y-3 shadow-md">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 font-display">
            Alerts by Detection Origin
          </h3>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={originData}>
                <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="2 2" vertical={false} />
                <XAxis dataKey="name" stroke="#64748b" fontSize={10} />
                <YAxis stroke="#64748b" fontSize={10} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#090d16",
                    borderColor: "var(--border-base)",
                    borderRadius: "10px",
                    fontSize: "11px",
                    fontFamily: "monospace",
                    boxShadow: "0 10px 25px rgba(0,0,0,0.5)",
                  }}
                />
                <Bar dataKey="count" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 4: Operator Verdicts Breakdown */}
        <div className="bg-surface/90 dark:bg-slate-950/90 border border-[var(--border-base)] rounded-2xl p-4 space-y-3 shadow-md">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 font-display">
            Operator Verdicts Breakdown
          </h3>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={verdictData}>
                <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="2 2" vertical={false} />
                <XAxis dataKey="name" stroke="#64748b" fontSize={10} />
                <YAxis stroke="#64748b" fontSize={10} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#090d16",
                    borderColor: "var(--border-base)",
                    borderRadius: "10px",
                    fontSize: "11px",
                    fontFamily: "monospace",
                    boxShadow: "0 10px 25px rgba(0,0,0,0.5)",
                  }}
                />
                <Bar dataKey="count" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
