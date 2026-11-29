import React from "react";
import { useSessionStore } from "../store/useSessionStore";
import { useShallow } from "zustand/react/shallow";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, RotateCcw, X, ShieldAlert } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useSessionStore(
    useShallow((s) => ({
      toasts: s.toasts,
      removeToast: s.removeToast,
    }))
  );
  const navigate = useNavigate();

  // Max 3 visible toasts
  const visibleToasts = toasts.slice(0, 3);

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed bottom-12 right-4 z-50 flex flex-col items-end gap-2.5 max-w-sm w-full pointer-events-none"
    >
      <AnimatePresence mode="popLayout">
        {visibleToasts.map((toast, index) => {
          const isAlert = toast.type === "confirmed";
          const isUndo = toast.type === "undo";
          const durationSec = isUndo ? 10 : 7;

          // Depth styling
          const scale = 1 - index * 0.04;
          const translateY = index * 4;
          const zIndex = 30 - index;

          return (
            <motion.div
              key={toast.id}
              role="alert"
              layout
              initial={{ opacity: 0, x: 50, scale: 0.9 }}
              animate={{
                opacity: 1 - index * 0.12,
                x: 0,
                scale,
                y: translateY,
              }}
              exit={{ opacity: 0, x: 40, scale: 0.85 }}
              transition={{ type: "spring", stiffness: 400, damping: 28 }}
              style={{ zIndex }}
              className={`relative overflow-hidden pointer-events-auto p-3.5 rounded-xl border shadow-2xl backdrop-blur-xl w-full transition-shadow ${
                isAlert
                  ? "bg-slate-950/95 border-rose-500/80 text-white shadow-[0_0_25px_rgba(244,63,94,0.35)] ring-1 ring-rose-500/40"
                  : isUndo
                  ? "bg-slate-950/95 border-cyan-500/80 text-white shadow-[0_0_20px_rgba(6,182,212,0.25)]"
                  : "bg-slate-950/95 border-slate-700/80 text-slate-100 shadow-xl"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="mt-0.5 shrink-0">
                    {isAlert ? (
                      <div className="p-1 rounded-md bg-rose-500/20 text-rose-400">
                        <ShieldAlert className="w-4 h-4 animate-pulse" />
                      </div>
                    ) : (
                      <div className="p-1 rounded-md bg-emerald-500/20 text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold uppercase tracking-wider font-display truncate">
                      {toast.title}
                    </div>
                    <div className="text-[11px] text-slate-300 mt-0.5 leading-snug line-clamp-2">
                      {toast.message}
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => removeToast(toast.id)}
                  aria-label="Dismiss notification"
                  className="text-slate-400 hover:text-white p-1 rounded-md hover:bg-slate-800/60 transition shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {isAlert && (
                <div className="mt-2.5 pt-2 border-t border-rose-900/60 flex items-center justify-end gap-2">
                  <button
                    onClick={() => removeToast(toast.id)}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-[10px] font-semibold text-slate-300 border border-slate-800 transition"
                  >
                    Snooze
                  </button>
                  <button
                    onClick={() => {
                      removeToast(toast.id);
                      navigate("/incidents");
                    }}
                    className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold font-mono uppercase shadow-md transition"
                  >
                    Review Incident
                  </button>
                </div>
              )}

              {isUndo && toast.undoAction && (
                <div className="mt-2 pt-2 border-t border-cyan-900/60 flex items-center justify-end">
                  <button
                    onClick={() => {
                      toast.undoAction!();
                      removeToast(toast.id);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-bold transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Undo</span>
                  </button>
                </div>
              )}

              {/* Auto-dismiss progress bar */}
              <motion.div
                initial={{ width: "100%" }}
                animate={{ width: "0%" }}
                transition={{ duration: durationSec, ease: "linear" }}
                className={`absolute bottom-0 left-0 h-[2px] ${
                  isAlert ? "bg-rose-500" : isUndo ? "bg-cyan-400" : "bg-slate-400/60"
                }`}
              />
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
