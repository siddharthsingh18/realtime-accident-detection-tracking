import React, { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Shield, CheckCircle2 } from "lucide-react";
import { useSessionStore } from "../store/useSessionStore";

interface BootSequenceProps {
  onComplete: () => void;
}

export const BootSequence: React.FC<BootSequenceProps> = ({ onComplete }) => {
  const effectsQuality = useSessionStore((s) => s.effectsQuality);
  const [step, setStep] = useState(0);
  const [visible, setVisible] = useState(true);

  const finish = useCallback(() => {
    try {
      sessionStorage.setItem("rad_boot_shown", "true");
    } catch {
      // Ignore storage errors in sandbox/incognito
    }
    setVisible(false);
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    // Check bypass conditions: reduced motion, effects turned off, or already shown this session
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let alreadyShown = false;
    try {
      alreadyShown = sessionStorage.getItem("rad_boot_shown") === "true";
    } catch {
      alreadyShown = false;
    }

    if (effectsQuality === "off" || prefersReducedMotion || alreadyShown) {
      finish();
      return;
    }

    const t1 = setTimeout(() => setStep(1), 300);
    const t2 = setTimeout(() => setStep(2), 600);
    const t3 = setTimeout(() => setStep(3), 900);
    const t4 = setTimeout(() => finish(), 1250);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === " " || e.key === "Enter") {
        finish();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [effectsQuality, finish]);

  if (!visible) return null;

  const checks = [
    { id: 0, label: "MISSION CONTROL KERNEL", state: step >= 0 ? "INIT" : "PENDING" },
    { id: 1, label: "NEURAL INFERENCE (YOLO11n + BoT-SORT)", state: step >= 1 ? "ONLINE" : "PENDING" },
    { id: 2, label: "KINEMATICS & TIME-TO-COLLISION", state: step >= 2 ? "CALIBRATED" : "PENDING" },
    { id: 3, label: "CCTV SURVEILLANCE TELEMETRY MATRIX", state: step >= 3 ? "ARMED" : "PENDING" },
  ];

  return (
    <AnimatePresence>
      <motion.div
        role="dialog"
        aria-label="Mission Control System Initialization"
        initial={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        onClick={finish}
        className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-slate-950 text-slate-100 cursor-pointer select-none"
      >
        {/* Subtle tactical grid background */}
        <div
          className="absolute inset-0 opacity-15 pointer-events-none"
          style={{
            backgroundImage: `radial-gradient(circle at center, rgba(6, 182, 212, 0.15) 0%, transparent 70%),
              linear-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px),
              linear-gradient(90deg, rgba(255, 255, 255, 0.05) 1px, transparent 1px)`,
            backgroundSize: "100% 100%, 32px 32px, 32px 32px",
          }}
        />

        <div className="relative z-10 flex flex-col items-center max-w-sm w-full px-6">
          {/* Tactical animated reticle & icon */}
          <div className="relative mb-6 flex items-center justify-center w-20 h-20">
            {/* Spinning reticle border */}
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 3, ease: "linear" }}
              className="absolute inset-0 rounded-full border-2 border-dashed border-cyan-500/40"
            />
            {/* Pulsing ring */}
            <motion.div
              animate={{ scale: [1, 1.15, 1], opacity: [0.3, 0.7, 0.3] }}
              transition={{ repeat: Infinity, duration: 1.2, ease: "easeInOut" }}
              className="absolute inset-2 rounded-full border border-cyan-400/60 shadow-[0_0_15px_rgba(6,182,212,0.4)]"
            />
            <Shield className="w-8 h-8 text-cyan-400 drop-shadow-[0_0_8px_rgba(6,182,212,0.8)]" />
          </div>

          {/* Title */}
          <div className="text-center mb-6">
            <h1 className="font-display font-black tracking-widest text-base uppercase text-slate-100 flex items-center justify-center gap-2">
              <span>RAD SURVEILLANCE</span>
              <span className="text-cyan-400 font-mono text-xs">v2.4</span>
            </h1>
            <p className="text-[10px] font-mono tracking-wider text-slate-400 uppercase mt-0.5">
              Mission Control Tactical OS
            </p>
          </div>

          {/* Progressive system checks readout */}
          <div className="w-full bg-slate-900/80 border border-slate-800 rounded-lg p-3 space-y-2 font-mono text-[11px] shadow-lg">
            {checks.map((chk) => {
              const active = step >= chk.id;
              return (
                <div
                  key={chk.id}
                  className={`flex items-center justify-between transition-opacity duration-200 ${
                    active ? "opacity-100" : "opacity-30"
                  }`}
                >
                  <span className="truncate pr-2 text-slate-300">{chk.label}</span>
                  <span className="flex items-center gap-1.5 shrink-0 font-bold">
                    {active ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400">{chk.state}</span>
                      </>
                    ) : (
                      <span className="text-slate-500">...</span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Skip hint */}
          <div className="mt-6 text-[10px] font-mono tracking-widest text-slate-500 uppercase flex items-center gap-1.5 animate-pulse">
            <span>Click or press ESC to skip</span>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
};
