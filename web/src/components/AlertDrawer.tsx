import React, { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useSessionStore } from "../store/useSessionStore";
import { useShallow } from "zustand/react/shallow";
import { api } from "../api/client";
import { IncidentItem } from "../api/types";
import { Bell, X, CheckCircle, ChevronRight, AlertTriangle, ShieldAlert } from "lucide-react";
import { Badge, Button } from "./ui";

export const AlertDrawer: React.FC = () => {
  const { isAlertDrawerOpen, setAlertDrawerOpen, setUnreviewedCount } = useSessionStore(
    useShallow((s) => ({
      isAlertDrawerOpen: s.isAlertDrawerOpen,
      setAlertDrawerOpen: s.setAlertDrawerOpen,
      setUnreviewedCount: s.setUnreviewedCount,
    }))
  );
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const fetchUnreviewed = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getIncidents({ verdict: "unreviewed", limit: 20 });
      setIncidents(res.items);
      setUnreviewedCount(res.total);
    } catch (e) {
      console.warn("Could not load unreviewed alerts:", e);
    } finally {
      setLoading(false);
    }
  }, [setUnreviewedCount]);

  useEffect(() => {
    if (isAlertDrawerOpen) {
      fetchUnreviewed();
    }
  }, [isAlertDrawerOpen, fetchUnreviewed]);

  if (!isAlertDrawerOpen) return null;

  const handleQuickVerdict = async (id: string, verdict: "true_accident" | "false_alarm") => {
    try {
      await api.updateIncidentVerdict(id, verdict);
      setIncidents((prev) => prev.filter((i) => i.id !== id));
      setUnreviewedCount(Math.max(0, incidents.length - 1));
    } catch (err) {
      console.error("Failed to update verdict:", err);
    }
  };

  const hasEscalated = incidents.some((inc) => {
    const ageMs = Date.now() - new Date(inc.confirmed_at).getTime();
    return ageMs > 5 * 60 * 1000;
  });

  return (
    <div
      onClick={() => setAlertDrawerOpen(false)}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex justify-end animate-fade-in font-sans"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-surface/95 dark:bg-slate-950/95 border-l border-[var(--border-prominent)] h-full flex flex-col shadow-2xl backdrop-blur-2xl"
      >
        {/* Header */}
        <div className="p-4 border-b border-slate-800/80 flex items-center justify-between bg-slate-900/40">
          <div className="flex items-center gap-2.5">
            <div className="relative p-1.5 rounded-lg bg-rose-950 text-rose-400 border border-rose-800/50">
              <Bell className="w-4 h-4" />
              {incidents.length > 0 && (
                <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-rose-500 animate-ping" />
              )}
            </div>
            <div>
              <h3 className="text-xs font-bold font-display uppercase tracking-wider text-slate-100">
                Unreviewed Alerts ({incidents.length})
              </h3>
              <p className="text-[10px] font-mono text-slate-400">Live priority triage queue</p>
            </div>
          </div>
          <button
            onClick={() => setAlertDrawerOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {hasEscalated && (
          <div className="bg-rose-950/80 border-b border-rose-800/80 p-3 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 animate-bounce" />
            <span className="text-[11px] font-mono">Escalation: Incidents pending review &gt; 5m!</span>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
          {loading ? (
            <div className="text-center py-12 text-xs text-slate-500 font-mono">Loading active alerts...</div>
          ) : incidents.length === 0 ? (
            <div className="text-center py-16 text-slate-500 text-xs flex flex-col items-center space-y-2">
              <CheckCircle className="w-10 h-10 text-emerald-400 mb-1 stroke-1" />
              <span className="font-semibold text-slate-300">All incidents reviewed!</span>
              <span className="text-[11px] font-mono text-slate-500">Zero pending alerts in queue.</span>
            </div>
          ) : (
            incidents.map((inc) => (
              <div
                key={inc.id}
                className="bg-slate-900/60 dark:bg-slate-900/40 border border-slate-800/80 rounded-xl p-3 space-y-2.5 hover:border-cyan-500/40 transition shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-bold text-xs text-rose-400 flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Zone #{inc.zone_id} [{inc.camera_id}]</span>
                    </span>
                    <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                      {new Date(inc.confirmed_at).toLocaleTimeString()} • {(inc.peak_conf * 100).toFixed(0)}% conf
                    </div>
                  </div>
                  <Badge variant="neutral" size="sm">
                    {inc.origin}
                  </Badge>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800/60 text-xs">
                  <button
                    onClick={() => {
                      setAlertDrawerOpen(false);
                      navigate(`/incidents/${inc.id}`);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 hover:text-[var(--accent-primary)] transition"
                  >
                    <span>Inspect</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>

                  <div className="flex items-center gap-1.5">
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => handleQuickVerdict(inc.id, "false_alarm")}
                    >
                      False Alarm
                    </Button>
                    <Button
                      size="xs"
                      variant="danger"
                      onClick={() => handleQuickVerdict(inc.id, "true_accident")}
                    >
                      Accident
                    </Button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
