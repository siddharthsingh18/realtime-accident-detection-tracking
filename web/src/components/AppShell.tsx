import React, { useState, useEffect, useMemo, useRef } from "react";
import { Outlet, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion, AnimatePresence } from "framer-motion";
import { useSessionStore } from "../store/useSessionStore";
import { useShallow } from "zustand/react/shallow";
import { api } from "../api/client";
import { AlertStreamStatus, connectAlertStream } from "../api/alertStream";
import { playAlertChime } from "../utils/audio";
import { showSystemNotification } from "../utils/notifications";
import {
  Shield,
  Monitor,
  Eye,
  AlertCircle,
  BarChart3,
  Camera,
  Settings,
  Bell,
  Volume2,
  VolumeX,
  Command,
  HelpCircle,
  Moon,
  Sun,
  Map as MapIcon,
  Cpu,
  Clock,
  Sparkles,
  FlaskConical,
  Menu,
  X,
  PanelLeftClose,
  PanelLeft,
} from "lucide-react";

import {
  RadarStatusRing,
  AmbientMeshBackground,
  Tooltip,
  Badge,
  Kbd,
} from "./ui";
import { ToastContainer } from "./ToastContainer";
import { AlertDrawer } from "./AlertDrawer";
import { CommandPalette } from "./CommandPalette";
import { KeyboardHelpModal } from "./KeyboardHelpModal";
import { PerformanceOverlay } from "./dev/PerformanceOverlay";
import { BootSequence } from "./BootSequence";

export const AppShell: React.FC = () => {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();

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
    tileCameras,
    incidentFlashActive,
    triggerIncidentAlert,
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
      tileCameras: s.tileCameras,
      incidentFlashActive: s.incidentFlashActive,
      triggerIncidentAlert: s.triggerIncidentAlert,
    }))
  );

  const [bootSequenceActive, setBootSequenceActive] = useState(true);

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("rad_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("rad_sidebar_collapsed", String(next));
      } catch {}
      return next;
    });
  };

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
  const [systemInfo, setSystemInfo] = useState<{
    device: string;
    active_sessions: number;
    inference_status?: "not_initialized" | "loading" | "ready" | "failed";
    is_connected?: boolean;
  }>({
    device: "cpu",
    active_sessions: 0,
    inference_status: "ready",
    is_connected: true,
  });
  const [serviceStatus, setServiceStatus] = useState<"checking" | "online" | "offline">("checking");
  const [alertStreamStatus, setAlertStreamStatus] = useState<AlertStreamStatus>("connecting");
  const [incidentCountUnavailable, setIncidentCountUnavailable] = useState(false);
  const isMutedRef = useRef(isMuted);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  // Clocks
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

  // Poll system status & incident count
  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const sys = await api.getSystemStatus();
        const sys = await api.getSystemStatus();
        setSystemInfo({
          device: sys.device,
          active_sessions: sys.active_sessions,
          inference_status: sys.inference_status,
          is_connected: true,
        });
        setServiceStatus("online");
      } catch {
        setSystemInfo((prev) => ({ ...prev, is_connected: false }));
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

  // Connect to the authenticated alert stream across all cameras.
  useEffect(() => {
    return connectAlertStream(({ event, data: rawData }) => {
      if (event !== "confirmed") return;
      try {
        const data = JSON.parse(rawData);
        playAlertChime(isMutedRef.current);
        triggerIncidentAlert(data.camera_id);
        addToast({
          type: "confirmed",
          title: `Accident Confirmed [${data.camera_id || "Camera"}]`,
          message: `Hazard zone #${data.zone_id} sustained confirmation hits.`,
          cameraId: data.camera_id,
          zoneId: data.zone_id,
        });
        showSystemNotification(
          `ALERT: Accident on ${data.camera_id || "Camera"}`,
          `Hazard confirmed in Zone #${data.zone_id}`
        );
        const currentCount = useSessionStore.getState().unreviewedCount;
        setUnreviewedCount(currentCount + 1);
      } catch (error) {
        console.error("Could not process a confirmed-incident alert:", error);
      }
    }, setAlertStreamStatus);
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

  const mainGroups: NavGroup[] = useMemo(
    () => [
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
    ],
    [activeCameraId, t, unreviewedCount]
  );

  const adminGroup: NavGroup = useMemo(
    () => ({
      id: "admin",
      label: t("nav.group_admin", "ADMINISTRATION"),
      items: [
        { to: "/cameras", label: t("nav.cameras", "Cameras"), icon: <Camera className="w-4 h-4" /> },
        { to: "/settings", label: t("nav.settings", "Settings"), icon: <Settings className="w-4 h-4" /> },
      ],
    }),
    [t]
  );

  // Dynamic context breadcrumb line
  const breadcrumbText = useMemo(() => {
    const p = location.pathname;
    if (p === "/") return "SURVEILLANCE / LIVE WALL";
    if (p === "/map") return "SURVEILLANCE / TACTICAL GIS MAP";
    if (p.startsWith("/camera")) return `SURVEILLANCE / FOCUS VIEW [${activeCameraId.toUpperCase()}]`;
    if (p.startsWith("/incidents")) return "INCIDENT RESPONSE / QUEUE & EVIDENCE";
    if (p === "/analytics") return "INTEL & ANOMALY / TRAFFIC ANALYTICS";
    if (p === "/cameras") return "ADMIN / SENSOR TOPOLOGY";
    if (p === "/settings") return "ADMIN / SYSTEM CONFIGURATION";
    if (p.startsWith("/analyze")) return "LAB / VIDEO INGESTION";
    if (p.startsWith("/compare")) return "LAB / A-B MODEL COMPARISON";
    if (p.startsWith("/evaluation")) return "LAB / BENCHMARK EVALUATION";
    return "SURVEILLANCE NODE";
  }, [location.pathname, activeCameraId]);

  const isDevToolRoute = ["/analyze", "/compare", "/evaluation"].some(
    (p) => location.pathname === p || location.pathname.startsWith(`${p}/`)
  );

  return (
    <div
      className={`min-h-screen flex flex-col font-sans transition-colors duration-200 relative ${
        theme === "dark"
          ? "bg-[var(--bg-app)] text-slate-100"
          : theme === "high-contrast"
          ? "bg-black text-white"
          : "bg-slate-50 text-slate-900"
      }`}
    >
      {/* Background Mesh and Subtle Grid */}
      <AmbientMeshBackground />

      {/* Slim Consistent Page Header */}
      <header
        className={`border-b border-[var(--border-subtle)] sticky top-0 z-30 px-3 sm:px-6 py-2.5 flex items-center justify-between gap-3 shadow-lg relative overflow-hidden ${
          effectsQuality === "high"
            ? "bg-surface/85 backdrop-blur-xl"
            : "bg-surface/95"
        }`}
      >
        <div className="absolute inset-0 scanlines opacity-10 pointer-events-none" />

        {/* Brand & Context Breadcrumb */}
        <div className="flex items-center gap-3 relative z-10 min-w-0">
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="sm:hidden min-h-[44px] min-w-[44px] flex items-center justify-center p-2 rounded-xl border border-[var(--border-base)] bg-slate-800/80 text-slate-300 hover:text-white"
            aria-label="Toggle navigation menu"
            title="Toggle Mobile Navigation"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>

          <RadarStatusRing status={
            unreviewedCount > 0
              ? "critical"
              : serviceStatus === "offline" || systemInfo?.inference_status === "failed"
              ? "warning"
              : serviceStatus === "online"
              ? "normal"
              : "idle"
          }>
            <div className="p-2 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-700 text-slate-950 shadow-[0_0_15px_rgba(0,240,255,0.4)] shrink-0">
              <Shield className="w-4 h-4 fill-slate-950 stroke-slate-950" />
            </div>
          </RadarStatusRing>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-xs sm:text-sm font-extrabold font-display tracking-wider uppercase text-slate-100 truncate">
                {t("app_title")}
              </h1>
              {isMock && (
                <Badge variant="warning" size="sm" pulse>
                  MOCK
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-mono tracking-wider truncate">
              <span className="text-[var(--accent-primary)] font-bold shrink-0">{breadcrumbText}</span>
              <span className="text-slate-600 hidden md:inline">•</span>
              <span
                role="status"
                aria-live="polite"
                className={`hidden md:inline ${
                  serviceStatus === "online" && systemInfo?.inference_status === "ready"
                    ? "text-emerald-400"
                    : serviceStatus === "offline" || systemInfo?.inference_status === "failed"
                    ? "text-amber-300"
                    : "text-slate-400"
                }`}
              >
                {serviceStatus === "online"
                  ? `Connected · Inference ${systemInfo?.inference_status?.replace(/_/g, " ") || "ready"} · Alerts ${alertStreamStatus}${incidentCountUnavailable ? " · Count unavailable" : ""}`
                  : serviceStatus === "offline"
                  ? "Backend unavailable · Alerts reconnecting"
                  : "Connecting…"}
              </span>
            </div>
          </div>
        </div>

        {/* Global Telemetry Cluster & Action Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 text-xs relative z-10 shrink-0">
          {/* Status Cluster: Engine & Feeds */}
          <div className="hidden lg:flex items-center gap-2 px-2.5 py-1 rounded-xl bg-slate-900/60 dark:bg-slate-950/80 border border-slate-800 text-[11px] font-mono">
            <div className="flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  serviceStatus === "online" ? "bg-emerald-400 animate-pulse" : "bg-rose-500"
                }`}
              />
              <span className="text-slate-300 uppercase font-bold">
                {serviceStatus === "offline" ? "OFFLINE" : systemInfo.device}
              </span>
            </div>
            <span className="text-slate-600">•</span>
            <div className="text-slate-400">
              <span className="text-slate-200 font-bold">{tileCameras.length}</span> Cams
            </div>
            <span className="text-slate-600">•</span>
            <div className="text-slate-400">
              <span className="text-slate-200 font-bold">
                {serviceStatus === "offline" ? "0" : systemInfo.active_sessions}
              </span>
              /4 Stream
            </div>
          </div>

          {/* Quick Action: Effects Mode Cycle */}
          <button
            onClick={() => {
              const next = effectsQuality === "high" ? "low" : effectsQuality === "low" ? "off" : "high";
              setEffectsQuality(next);
            }}
            className="px-2.5 py-1 rounded-lg border border-[var(--border-base)] bg-slate-800/80 hover:bg-slate-800 text-[11px] font-mono font-bold text-cyan-300 hover:text-white transition shadow-sm flex items-center gap-1.5"
            title={`Effects Quality: ${effectsQuality.toUpperCase()}. Click to cycle.`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                effectsQuality === "high"
                  ? "bg-cyan-400 animate-pulse"
                  : effectsQuality === "low"
                  ? "bg-amber-400"
                  : "bg-slate-500"
              }`}
            />
            <span>FX: {effectsQuality.toUpperCase()}</span>
          </button>

          {/* Quick Action: Command Palette (⌘K) */}
          <Tooltip content="Command Palette (⌘K)">
            <button
              onClick={() => setCommandPaletteOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800/80 border border-[var(--border-base)] text-slate-300 hover:text-white transition"
            >
              <Command className="w-3.5 h-3.5 text-slate-400" />
              <Kbd size="sm">⌘K</Kbd>
            </button>
          </Tooltip>

          {/* Alert Drawer Trigger */}
          <Tooltip content="Unreviewed Incident Alerts">
            <button
              onClick={() => setAlertDrawerOpen(true)}
              className="relative p-1.5 rounded-lg bg-slate-800/80 border border-[var(--border-base)] text-slate-300 hover:text-white transition"
            >
              <Bell className="w-4 h-4" />
              {unreviewedCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white font-mono text-[9px] font-black flex items-center justify-center animate-ping">
                  {unreviewedCount > 9 ? "9+" : unreviewedCount}
                </span>
              )}
            </button>
          </Tooltip>

          {/* Keyboard Help */}
          <Tooltip content="Keyboard Shortcuts (?)">
            <button
              onClick={() => setKeyboardHelpOpen(true)}
              className="p-1.5 rounded-lg bg-slate-800/80 border border-[var(--border-base)] text-slate-400 hover:text-white transition"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          </Tooltip>

          {/* Audio Chime Mute */}
          <Tooltip content={isMuted ? "Unmute Alarm Chime" : "Mute Alarm Chime"}>
            <button
              onClick={toggleMute}
              className={`p-1.5 rounded-lg border transition ${
                isMuted
                  ? "bg-slate-800 text-slate-500 border-slate-700"
                  : "bg-emerald-950/60 text-emerald-300 border-emerald-700"
              }`}
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </Tooltip>

          {/* Standalone Mock Toggle */}
          <Tooltip content="Toggle Standalone Mock Mode">
            <button
              onClick={() => setIsMock(!isMock)}
              className={`p-1.5 rounded-lg border text-xs transition ${
                isMock
                  ? "bg-amber-950 text-amber-300 border-amber-600"
                  : "bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
            </button>
          </Tooltip>

          {/* Language Toggle */}
          <button
            onClick={() => i18n.changeLanguage(i18n.language === "en" ? "hi" : "en")}
            className="px-2 py-1 rounded-lg border border-[var(--border-base)] bg-slate-800 text-[11px] font-bold text-slate-300 hover:text-white"
            title="Toggle Language"
          >
            {i18n.language === "en" ? "हिन्दी" : "EN"}
          </button>

          {/* Theme Selector */}
          <button
            onClick={() => setTheme(theme === "dark" ? "light" : theme === "light" ? "high-contrast" : "dark")}
            className="p-1.5 rounded-lg border border-[var(--border-base)] bg-slate-800 text-slate-300 hover:text-white"
            title={`Current theme: ${theme}. Click to switch.`}
          >
            {theme === "dark" ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-slate-400" />}
          </button>
        </div>
      </header>

      {/* Main Workspace Frame */}
      <div className="flex-1 flex overflow-hidden relative z-10">
        {/* Left Navigation Sidebar */}
        <aside
          className={`hidden sm:flex flex-col justify-between py-3 px-2 sm:px-3 border-r border-[var(--border-subtle)] shadow-xl transition-all duration-200 ${
            sidebarCollapsed ? "w-16" : "w-56"
          } ${effectsQuality === "high" ? "bg-surface/80 backdrop-blur-xl" : "bg-surface/95"}`}
        >
          <div className="flex-1 overflow-y-auto space-y-4 pr-0.5 custom-scrollbar">
            {/* Collapse / Expand Toggle Button */}
            <div className="flex items-center justify-between px-2 pb-1">
              {!sidebarCollapsed && (
                <span className="text-[10px] font-mono font-bold tracking-wider text-slate-500 uppercase">
                  Navigation
                </span>
              )}
              <button
                onClick={toggleSidebarCollapse}
                className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80 transition ml-auto"
                title={sidebarCollapsed ? "Expand Sidebar" : "Collapse Sidebar"}
              >
                {sidebarCollapsed ? <PanelLeft className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
              </button>
            </div>

            {/* Nav Groups */}
            {mainGroups.map((group) => (
              <div key={group.id} className="space-y-1">
                {!sidebarCollapsed ? (
                  <div className="flex items-center justify-between px-3 pt-1.5 pb-1 text-[10px] font-mono font-bold tracking-wider text-slate-500 uppercase">
                    <span>{group.label}</span>
                  </div>
                ) : (
                  <div className="border-t border-slate-800/80 my-1 mx-1" />
                )}

                <nav className="space-y-0.5">
                  {group.items.map((item) => {
                    const isActive =
                      location.pathname === item.to ||
                      (item.to.startsWith("/camera") && location.pathname.startsWith("/camera"));

                    const navLinkContent = (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        className={`relative flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold font-display tracking-wide uppercase transition-all duration-150 ${
                          isActive
                            ? "text-[var(--accent-primary)] font-bold shadow-[0_0_15px_rgba(0,240,255,0.18)]"
                            : "text-slate-400 hover:text-slate-100 hover:bg-slate-900/60"
                        }`}
                      >
                        {/* Gliding Active Indicator Background */}
                        {isActive && (
                          <motion.div
                            layoutId="activeNavIndicator"
                            className="absolute inset-0 bg-cyan-500/15 border border-cyan-400/40 rounded-xl"
                            transition={{ type: "spring", stiffness: 400, damping: 32 }}
                          />
                        )}

                        <div className="relative z-10 flex items-center gap-3">
                          <span className={isActive ? "text-[var(--accent-primary)]" : ""}>
                            {item.icon}
                          </span>
                          {!sidebarCollapsed && <span>{item.label}</span>}
                        </div>

                        {!sidebarCollapsed && item.badge !== undefined && item.badge > 0 && (
                          <motion.span
                            key={item.badge}
                            initial={{ scale: 0.7 }}
                            animate={{ scale: [1, 1.45, 0.95, 1.1, 1] }}
                            transition={{ type: "spring", stiffness: 450, damping: 20 }}
                            className="relative z-10 px-1.5 py-0.5 rounded-full text-[10px] font-mono font-black bg-rose-600 text-white shadow-[0_0_8px_rgba(244,63,94,0.6)]"
                          >
                            {item.badge}
                          </motion.span>
                        )}
                        {sidebarCollapsed && item.badge !== undefined && item.badge > 0 && (
                          <motion.span
                            key={`collapsed-${item.badge}`}
                            initial={{ scale: 0.6 }}
                            animate={{ scale: [1, 1.3, 1] }}
                            className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.8)]"
                          />
                        )}
                      </NavLink>
                    );

                    return sidebarCollapsed ? (
                      <Tooltip key={item.to} content={item.label} position="right">
                        {navLinkContent}
                      </Tooltip>
                    ) : (
                      navLinkContent
                    );
                  })}
                </nav>
              </div>
            ))}
          </div>

          {/* Administration Section pinned at bottom */}
          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1 shrink-0">
            {!sidebarCollapsed ? (
              <div className="px-3 pt-1 pb-1 text-[10px] font-mono font-bold tracking-wider text-slate-500 uppercase">
                {adminGroup.label}
              </div>
            ) : (
              <div className="border-t border-slate-800/80 my-1 mx-1" />
            )}

            <nav className="space-y-0.5">
              {adminGroup.items.map((item) => {
                const isActive = location.pathname === item.to;
                const adminLinkContent = (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={`relative flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-semibold font-display tracking-wide uppercase transition-all duration-150 ${
                      isActive
                        ? "text-[var(--accent-primary)] font-bold shadow-[0_0_15px_rgba(0,240,255,0.18)]"
                        : "text-slate-400 hover:text-slate-100 hover:bg-slate-900/60"
                    }`}
                  >
                    {isActive && (
                      <motion.div
                        layoutId="activeNavIndicator"
                        className="absolute inset-0 bg-cyan-500/15 border border-cyan-400/40 rounded-xl"
                        transition={{ type: "spring", stiffness: 400, damping: 32 }}
                      />
                    )}
                    <span className={`relative z-10 ${isActive ? "text-[var(--accent-primary)]" : ""}`}>
                      {item.icon}
                    </span>
                    {!sidebarCollapsed && <span className="relative z-10">{item.label}</span>}
                  </NavLink>
                );

                return sidebarCollapsed ? (
                  <Tooltip key={item.to} content={item.label} position="right">
                    {adminLinkContent}
                  </Tooltip>
                ) : (
                  adminLinkContent
                );
              })}
            </nav>

            {!sidebarCollapsed && (
              <div className="mt-2 p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-[10px] text-slate-500 font-mono shadow-inner">
                <div className="text-[var(--accent-primary)] font-bold tracking-wider">COMMAND NODE 01</div>
                <div className="text-slate-400 mt-0.5 flex items-center justify-between">
                  <span>Press ? for keys</span>
                  <Kbd size="sm">?</Kbd>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Mobile Slide-down Navigation Menu */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="sm:hidden absolute inset-x-0 top-0 z-40 bg-surface/95 backdrop-blur-xl border-b border-slate-800 p-4 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <span className="text-xs font-mono font-bold uppercase text-slate-400">Navigation Menu</span>
                <button onClick={() => setMobileMenuOpen(false)} className="p-1 text-slate-400">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3">
                {[...mainGroups, adminGroup].map((group) => (
                  <div key={group.id} className="space-y-1">
                    <div className="text-[10px] font-mono font-bold text-slate-500 uppercase px-2">
                      {group.label}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {group.items.map((item) => (
                        <button
                          key={item.to}
                          onClick={() => {
                            setMobileMenuOpen(false);
                            navigate(item.to);
                          }}
                          className={`flex items-center gap-2.5 p-2.5 min-h-[44px] rounded-xl text-xs font-semibold ${
                            location.pathname === item.to
                              ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/50"
                              : "bg-slate-900/60 text-slate-300 border border-slate-800"
                          }`}
                        >
                          {item.icon}
                          <span className="truncate">{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Primary Page Canvas */}
        <main
          className={`flex-1 overflow-y-auto ${
            density === "compact" ? "p-2 sm:p-4" : "p-3 sm:p-5 lg:p-6"
          } custom-scrollbar`}
        >
          {/* Helper Banner for Lab Tools */}
          {isDevToolRoute && !devToolsEnabled && (
            <div className="mb-4 px-3.5 py-2.5 bg-slate-900/95 dark:bg-slate-950/95 border border-purple-500/50 text-purple-200 text-xs rounded-xl flex items-center justify-between shadow-lg font-mono animate-fade-in max-w-7xl mx-auto">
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
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="w-full h-full"
          >
            <Outlet />
          </motion.div>
        </main>
      </div>

      {/* Refined Bottom Status Bar (Theme-aware, accessible) */}
      <footer className="border-t border-[var(--border-subtle)] bg-surface/90 dark:bg-surface/95 py-2 px-4 text-[11px] font-mono text-slate-400 flex flex-col sm:flex-row items-center justify-between gap-2 z-20 shrink-0">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5 text-slate-300">
            <Cpu className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              Device:{" "}
              <span className="uppercase font-bold text-slate-100">
                {serviceStatus === "offline" ? "unavailable" : systemInfo.device || "cpu"}
              </span>
            </span>
          </div>
          <span>•</span>
          <div>
            Active Concurrency:{" "}
            <span className="text-slate-100 font-bold">
              {serviceStatus === "offline" ? "unavailable" : `${systemInfo.active_sessions}/4`}
            </span>
          </div>
          <span>•</span>
          <div className="text-slate-500 hidden md:block">{t("disclaimer")}</div>
        </div>

        <div className="flex items-center gap-3 text-slate-400">
          <div className="flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-slate-500" />
            <span className="tabular-nums">{utcTime}</span>
          </div>
          <span>•</span>
          <span className="tabular-nums">{localTime}</span>
        </div>
      </footer>

      {/* Incident Moment Screen Edge Glow */}
      <AnimatePresence>
        {incidentFlashActive && (
          <motion.div
            key="incident-edge-glow"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="pointer-events-none fixed inset-0 z-50 ring-inset ring-8 ring-rose-500/60 shadow-[inset_0_0_90px_rgba(244,63,94,0.45)]"
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* Hero Boot Sequence */}
      {bootSequenceActive && (
        <BootSequence onComplete={() => setBootSequenceActive(false)} />
      )}

      {/* Global Modals & Notifications */}
      <ToastContainer />
      <AlertDrawer />
      <CommandPalette />
      <KeyboardHelpModal />
      <PerformanceOverlay />
    </div>
  );
};
