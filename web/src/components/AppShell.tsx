import React, { useEffect, useRef, useState } from "react";
import { Outlet, NavLink, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSessionStore } from "../store/useSessionStore";
import { api } from "../api/client";
import { playAlertChime } from "../utils/audio";
import { showSystemNotification } from "../utils/notifications";

import {
  Monitor,
  Eye,
  AlertCircle,
  BarChart3,
  Camera,
  Settings,
  Bell,
  Volume2,
  VolumeX,
  Moon,
  Sun,
  Shield,
  Sparkles,
  Command,
  HelpCircle,
  Clock,
  Cpu,
  Map as MapIcon,
  FlaskConical,
} from "lucide-react";

import { AlertDrawer } from "./AlertDrawer";
import { ToastContainer } from "./ToastContainer";
import { CommandPalette } from "./CommandPalette";
import { KeyboardHelpModal } from "./KeyboardHelpModal";
import { AmbientMeshBackground } from "./ui/AmbientMeshBackground";
import { RadarStatusRing } from "./ui/RadarStatusRing";
import { PerformanceOverlay } from "./dev/PerformanceOverlay";
import { perfMonitor } from "../utils/perfMonitor";
import { useShallow } from "zustand/react/shallow";
import { motion } from "framer-motion";

export const AppShell: React.FC = () => {
  perfMonitor.recordAppShellRender();
  const { t, i18n } = useTranslation();
  const location = useLocation();

  const {
    theme,
    setTheme,
    density,
    isMuted,
    toggleMute,
    isMock,
    setIsMock,
    unreviewedCount,
    setUnreviewedCount,
    setAlertDrawerOpen,
    setCommandPaletteOpen,
    setKeyboardHelpOpen,
    addToast,
    activeCameraId,
    effectsQuality,
    setEffectsQuality,
    devToolsEnabled,
  } = useSessionStore(
    useShallow((s) => ({
      theme: s.theme,
      setTheme: s.setTheme,
      density: s.density,
      isMuted: s.isMuted,
      toggleMute: s.toggleMute,
      isMock: s.isMock,
      setIsMock: s.setIsMock,
      unreviewedCount: s.unreviewedCount,
      setUnreviewedCount: s.setUnreviewedCount,
      setAlertDrawerOpen: s.setAlertDrawerOpen,
      setCommandPaletteOpen: s.setCommandPaletteOpen,
      setKeyboardHelpOpen: s.setKeyboardHelpOpen,
      addToast: s.addToast,
      activeCameraId: s.activeCameraId,
      effectsQuality: s.effectsQuality,
      setEffectsQuality: s.setEffectsQuality,
      devToolsEnabled: s.devToolsEnabled,
    }))
  );

  // Sync theme to root element
  useEffect(() => {
    if (theme === "light") {
      document.documentElement.classList.remove("dark");
      document.documentElement.classList.add("light");
    } else {
      document.documentElement.classList.remove("light");
      document.documentElement.classList.add("dark");
    }
  }, [theme]);

  // Sync document title to active route label
  useEffect(() => {
    const path = location.pathname;
    let pageLabel = "Live Wall";
    if (path === "/map") pageLabel = "Tactical Map";
    else if (path.startsWith("/camera")) pageLabel = "Focus View";
    else if (path.startsWith("/incidents")) pageLabel = "Incident Queue";
    else if (path === "/analytics") pageLabel = "Traffic Intel";
    else if (path === "/cameras") pageLabel = "Cameras";
    else if (path === "/settings") pageLabel = "Settings";
    else if (path.startsWith("/analyze")) pageLabel = "Analyze (Lab)";
    else if (path.startsWith("/compare")) pageLabel = "A/B Compare (Lab)";
    else if (path.startsWith("/evaluation")) pageLabel = "Evaluation (Lab)";

    document.title = `${pageLabel} • Incident Command Console`;
  }, [location.pathname]);

  const [utcTime, setUtcTime] = useState("");
  const [localTime, setLocalTime] = useState("");
  const [systemInfo, setSystemInfo] = useState<{ device: string; active_sessions: number } | null>(null);
  const [serviceStatus, setServiceStatus] = useState<"checking" | "online" | "offline">("checking");
  const [alertStreamStatus, setAlertStreamStatus] = useState<"connecting" | "connected" | "reconnecting">("connecting");
  const [incidentCountUnavailable, setIncidentCountUnavailable] = useState(false);
  const isMutedRef = useRef(isMuted);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  // Update clocks every second
  useEffect(() => {
    const updateClocks = () => {
      const now = new Date();
      setUtcTime(now.toUTCString().slice(17, 25) + " UTC");
      setLocalTime(now.toLocaleTimeString() + " Local");
    };
    updateClocks();
    const interval = setInterval(updateClocks, 1000);
    return () => clearInterval(interval);
  }, []);

  // Poll system health & unreviewed incidents count
  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const sys = await api.getSystemStatus();
        setSystemInfo({ device: sys.device, active_sessions: sys.active_sessions });
        setServiceStatus("online");
      } catch {
        setSystemInfo(null);
        setServiceStatus("offline");
      }

      try {
        const incs = await api.getIncidents({ verdict: "unreviewed", limit: 1 });
        setUnreviewedCount(incs.total);
        setIncidentCountUnavailable(false);
      } catch {
        setIncidentCountUnavailable(true);
      }
    };
    fetchStatus();
    const interval = setInterval(fetchStatus, 8000);
    return () => clearInterval(interval);
  }, [setUnreviewedCount]);

  // Connect to SSE alert stream across all cameras
  useEffect(() => {
    const sseUrl = `${import.meta.env.VITE_API_URL || ""}/api/alerts/stream`;
    if (typeof EventSource === "undefined") {
      setAlertStreamStatus("reconnecting");
      return;
    }

    let eventSource: EventSource;
    try {
      eventSource = new EventSource(sseUrl);
      eventSource.onopen = () => setAlertStreamStatus("connected");
      eventSource.onerror = () => setAlertStreamStatus("reconnecting");
      eventSource.addEventListener("confirmed", (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data);
          // Play WebAudio alarm chime
          playAlertChime(isMutedRef.current);

          // Trigger toast
          addToast({
            type: "confirmed",
            title: `Accident Confirmed [${data.camera_id || "Camera"}]`,
            message: `Hazard zone #${data.zone_id} sustained confirmation hits.`,
            cameraId: data.camera_id,
            zoneId: data.zone_id,
          });

          // System notification
          showSystemNotification(
            `ALERT: Accident on ${data.camera_id || "Camera"}`,
            `Hazard confirmed in Zone #${data.zone_id}`
          );

          const currentCount = useSessionStore.getState().unreviewedCount;
          setUnreviewedCount(currentCount + 1);
        } catch (error) {
          console.error("Could not process a confirmed-incident alert:", error);
        }
      });
    } catch (error) {
      setAlertStreamStatus("reconnecting");
      console.error("Could not start the incident alert stream:", error);
      return;
    }

    return () => {
      eventSource.close();
    };
  }, [addToast, setUnreviewedCount]);

  interface NavItem {
    to: string;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }

  interface NavGroup {
    id: string;
    label: string;
    items: NavItem[];
  }

  const mainGroups: NavGroup[] = [
    {
      id: "surveillance",
      label: t("nav.group_surveillance", "SURVEILLANCE"),
      items: [
        { to: "/", label: t("nav.live_wall", "Live Wall"), icon: <Monitor className="w-4 h-4" /> },
        { to: "/map", label: t("nav.map", "Tactical Map"), icon: <MapIcon className="w-4 h-4" /> },
        { to: `/camera/${activeCameraId}`, label: t("nav.focus_view", "Focus View"), icon: <Eye className="w-4 h-4" /> },
      ],
    },
    {
      id: "incidents",
      label: t("nav.group_incidents", "INCIDENTS"),
      items: [
        { to: "/incidents", label: t("nav.review_queue", "Incident Queue"), icon: <AlertCircle className="w-4 h-4" />, badge: unreviewedCount },
        { to: "/analytics", label: t("nav.analytics", "Traffic Intel"), icon: <BarChart3 className="w-4 h-4" /> },
      ],
    },
  ];

  const adminGroup: NavGroup = {
    id: "admin",
    label: t("nav.group_admin", "ADMINISTRATION"),
    items: [
      { to: "/cameras", label: t("nav.cameras", "Cameras"), icon: <Camera className="w-4 h-4" /> },
      { to: "/settings", label: t("nav.settings", "Settings"), icon: <Settings className="w-4 h-4" /> },
    ],
  };

  const isDevToolRoute = ["/analyze", "/compare", "/evaluation"].some(
    (p) => location.pathname === p || location.pathname.startsWith(`${p}/`)
  );

  return (
    <div
      className={`min-h-screen flex flex-col font-sans transition-colors duration-200 relative ${
        theme === "dark"
          ? "bg-slate-950 text-slate-100"
          : theme === "high-contrast"
          ? "bg-black text-white"
          : "bg-slate-100 text-slate-900"
      }`}
    >
      {/* Dynamic Ambient Mesh & Grid Background */}
      <AmbientMeshBackground />

      {/* Top Bar */}
      <header className={`border-b border-slate-800 sticky top-0 z-30 px-3 sm:px-6 py-2.5 flex items-center justify-between gap-4 shadow-xl relative overflow-hidden ${
        effectsQuality === "high" ? "bg-slate-950/85 backdrop-blur-xl" : "bg-slate-950"
      }`}>
        {/* Subtle Scanlines Overlay */}
        <div className="absolute inset-0 scanlines opacity-15 pointer-events-none" />

        <div className="flex items-center gap-3 relative z-10">
          <RadarStatusRing status={serviceStatus === "online" ? "normal" : serviceStatus === "offline" ? "warning" : "idle"}>
            <div className="p-2 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-700 text-slate-950 shadow-[0_0_15px_rgba(0,240,255,0.4)]">
              <Shield className="w-4 h-4 fill-slate-950 stroke-slate-950" />
            </div>
          </RadarStatusRing>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xs sm:text-sm font-extrabold font-display tracking-wider uppercase text-slate-100">
                {t("app_title")}
              </h1>
              {isMock && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-black tracking-wider bg-amber-950 text-amber-300 border border-amber-600 animate-pulse">
                  MOCK DATA
                </span>
              )}
            </div>
            <p className="text-[10px] text-slate-400 font-mono hidden md:block">
              {t("app_subtitle")}
            </p>
            <span
              role="status"
              aria-live="polite"
              className={`text-[10px] font-mono ${
                serviceStatus === "online"
                  ? "text-emerald-400"
                  : serviceStatus === "offline"
                  ? "text-amber-300"
                  : "text-slate-400"
              }`}
            >
              {serviceStatus === "online"
                ? `Backend connected · Alerts ${alertStreamStatus}${incidentCountUnavailable ? " · Alert count unavailable" : ""}`
                : serviceStatus === "offline"
                ? "Backend unavailable · Alerts reconnecting"
                : "Connecting to backend…"}
            </span>
          </div>
        </div>

        {/* Global Controls & Tools */}
        <div className="flex items-center gap-1.5 sm:gap-2 text-xs relative z-10">
          {/* Visual Effects Quality Toggle */}
          <button
            onClick={() => {
              const next = effectsQuality === "high" ? "low" : effectsQuality === "low" ? "off" : "high";
              setEffectsQuality(next);
            }}
            className="px-2 py-1 rounded-lg border border-slate-700 bg-slate-800/90 text-[11px] font-mono font-bold text-cyan-300 hover:text-white hover:border-cyan-500/50 flex items-center gap-1.5 transition shadow-sm"
            title={`Visual Effects Mode: ${effectsQuality.toUpperCase()}. Click to cycle (High / Low / Off)`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                effectsQuality === "high"
                  ? "bg-cyan-400 animate-pulse shadow-[0_0_6px_rgba(0,240,255,0.8)]"
                  : effectsQuality === "low"
                  ? "bg-amber-400"
                  : "bg-slate-500"
              }`}
            />
            <span>FX: {effectsQuality.toUpperCase()}</span>
          </button>

          {/* Command Palette Trigger */}
          <button
            onClick={() => setCommandPaletteOpen(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-300 hover:text-white hover:border-cyan-500/40 transition"
            title="Open Command Palette (⌘K)"
          >
            <Command className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-[11px] font-mono">⌘K</span>
          </button>

          {/* Keyboard Map Trigger */}
          <button
            onClick={() => setKeyboardHelpOpen(true)}
            className="p-1.5 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-400 hover:text-white transition"
            title="Keyboard Shortcuts Map (?)"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          {/* Alert Bell */}
          <button
            onClick={() => setAlertDrawerOpen(true)}
            className="relative p-1.5 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-300 hover:text-white transition"
            title="Open Unreviewed Alerts Drawer"
          >
            <Bell className="w-4 h-4" />
            {unreviewedCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white font-mono text-[9px] font-black flex items-center justify-center animate-ping">
                {unreviewedCount > 9 ? "9+" : unreviewedCount}
              </span>
            )}
          </button>

          {/* Audio Chime Mute */}
          <button
            onClick={toggleMute}
            className={`p-1.5 rounded-lg border transition ${
              isMuted
                ? "bg-slate-800 text-slate-500 border-slate-700"
                : "bg-emerald-950/60 text-emerald-300 border-emerald-700"
            }`}
            title={isMuted ? "Alarm sound is muted" : "Alarm sound is active"}
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {/* Mock Mode Toggle */}
          <button
            onClick={() => setIsMock(!isMock)}
            className={`p-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 transition ${
              isMock
                ? "bg-amber-950 text-amber-300 border-amber-600 shadow-[0_0_10px_rgba(245,158,11,0.3)]"
                : "bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200"
            }`}
            title="Toggle Standalone Mock Mode"
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>

          {/* Language Toggle */}
          <button
            onClick={() => i18n.changeLanguage(i18n.language === "en" ? "hi" : "en")}
            className="px-2 py-1 rounded-lg border border-slate-700 bg-slate-800 text-[11px] font-bold text-slate-300 hover:text-white"
            title="Toggle Language (English / Hindi)"
          >
            {i18n.language === "en" ? "हिन्दी" : "EN"}
          </button>

          {/* Theme Selector */}
          <button
            onClick={() => setTheme(theme === "dark" ? "light" : theme === "light" ? "high-contrast" : "dark")}
            className="p-1.5 rounded-lg border border-slate-700 bg-slate-800 text-slate-300 hover:text-white"
            title={`Current theme: ${theme}. Click to switch.`}
          >
            {theme === "dark" ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-slate-400" />}
          </button>
        </div>
      </header>

      {/* Main Body with Left Nav & Content */}
      <div className="flex-1 flex overflow-hidden relative z-10">
        {/* Left Navigation */}
        <aside className={`w-14 sm:w-56 border-r border-slate-800 flex flex-col justify-between py-3 px-2 sm:px-3 shadow-2xl ${
          effectsQuality === "high" ? "bg-slate-950/70 backdrop-blur-xl" : "bg-slate-950"
        }`}>
          <div className="flex-1 overflow-y-auto space-y-3 pr-0.5 custom-scrollbar">
            {mainGroups.map((group) => (
              <div key={group.id} className="space-y-1">
                <div className="hidden sm:flex items-center justify-between px-3 pt-1.5 pb-1 text-[10px] font-mono font-bold tracking-wider text-slate-500 uppercase">
                  <span>{group.label}</span>
                </div>
                <div className="sm:hidden border-t border-slate-800/80 my-1" />
                <nav className="space-y-0.5">
                  {group.items.map((item) => {
                    const isActive = location.pathname === item.to || (item.to.startsWith("/camera") && location.pathname.startsWith("/camera"));
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold font-display tracking-wide uppercase transition-all duration-200 ${
                          isActive
                            ? "bg-cyan-500/15 text-cyan-300 border border-cyan-400/40 shadow-[0_0_15px_rgba(0,240,255,0.25)] font-bold"
                            : "text-slate-400 hover:text-slate-200 hover:bg-slate-900/60 border border-transparent"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span className={isActive ? "text-cyan-400 drop-shadow-[0_0_8px_rgba(0,240,255,0.6)]" : ""}>
                            {item.icon}
                          </span>
                          <span className="hidden sm:inline">{item.label}</span>
                        </div>
                        {item.badge !== undefined && item.badge > 0 && (
                          <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded-full text-[10px] font-mono font-black bg-rose-600 text-white">
                            {item.badge}
                          </span>
                        )}
                      </NavLink>
                    );
                  })}
                </nav>
              </div>
            ))}
          </div>

          {/* Administration Section pinned at bottom */}
          <div className="pt-2 border-t border-slate-800/80 space-y-1 shrink-0">
            <div className="hidden sm:block px-3 pt-1 pb-1 text-[10px] font-mono font-bold tracking-wider text-slate-500 uppercase">
              {adminGroup.label}
            </div>
            <div className="sm:hidden border-t border-slate-800/80 my-1" />
            <nav className="space-y-0.5">
              {adminGroup.items.map((item) => {
                const isActive = location.pathname === item.to;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={`flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold font-display tracking-wide uppercase transition-all duration-200 ${
                      isActive
                        ? "bg-cyan-500/15 text-cyan-300 border border-cyan-400/40 shadow-[0_0_15px_rgba(0,240,255,0.25)] font-bold"
                        : "text-slate-400 hover:text-slate-200 hover:bg-slate-900/60 border border-transparent"
                    }`}
                  >
                    <span className={isActive ? "text-cyan-400 drop-shadow-[0_0_8px_rgba(0,240,255,0.6)]" : ""}>
                      {item.icon}
                    </span>
                    <span className="hidden sm:inline">{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>

            <div className="hidden sm:block mt-2 p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-[10px] text-slate-500 font-mono shadow-inner">
              <div className="text-cyan-400 font-bold tracking-wider">COMMAND NODE 01</div>
              <div className="text-slate-400 mt-0.5">Press ? for shortcuts</div>
            </div>
          </div>
        </aside>

        {/* Content View with Page Transition */}
        <main className={`flex-1 overflow-y-auto ${density === "compact" ? "p-2 sm:p-4" : "p-4 sm:p-6"}`}>
          {isDevToolRoute && !devToolsEnabled && (
            <div className="mb-4 px-3.5 py-2.5 bg-slate-900/95 border border-purple-500/50 text-purple-200 text-xs rounded-xl flex items-center justify-between shadow-lg font-mono animate-fade-in">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-purple-400 shrink-0" />
                <span>
                  <strong>Developer tool.</strong> Enable Developer tools in Settings to show it in the command palette.
                </span>
              </div>
              <NavLink
                to="/settings"
                className="px-2.5 py-1 bg-purple-900/90 hover:bg-purple-800 text-purple-200 hover:text-white border border-purple-600 rounded-lg text-[11px] font-semibold transition shrink-0"
              >
                Settings
              </NavLink>
            </div>
          )}
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="w-full h-full"
          >
            <Outlet />
          </motion.div>
        </main>
      </div>

      {/* Bottom Status Bar */}
      <footer className="border-t border-slate-800 bg-slate-900/90 py-1.5 px-4 text-[11px] font-mono text-slate-400 flex flex-col sm:flex-row items-center justify-between gap-2 z-20">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5 text-slate-300">
            <Cpu className="w-3.5 h-3.5 text-emerald-400" />
            <span>Device: <span className="uppercase font-bold text-white">{systemInfo?.device || "unavailable"}</span></span>
          </div>
          <span>•</span>
          <div>Active Concurrency: <span className="text-white font-bold">{systemInfo ? `${systemInfo.active_sessions}/4` : "unavailable"}</span></div>
          <span>•</span>
          <div className="text-slate-500 hidden md:block">
            {t("disclaimer")}
          </div>
        </div>

        <div className="flex items-center gap-3 text-slate-400">
          <div className="flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-slate-500" />
            <span>{utcTime}</span>
          </div>
          <span>•</span>
          <span>{localTime}</span>
        </div>
      </footer>

      {/* Global Modals & Notifications */}
      <ToastContainer />
      <AlertDrawer />
      <CommandPalette />
      <KeyboardHelpModal />
      <PerformanceOverlay />
    </div>
  );
};
