import React, { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useSessionStore } from "../store/useSessionStore";
import { useShallow } from "zustand/react/shallow";
import {
  Search,
  Monitor,
  AlertCircle,
  BarChart3,
  GitCompare,
  Camera,
  Settings,
  Eye,
  Volume2,
  VolumeX,
  Moon,
  Sun,
  Film,
  Sparkles,
  ClipboardCheck,
  MapPin,
} from "lucide-react";
import { Kbd } from "./ui/Kbd";

interface CommandItem {
  id: string;
  category: "Navigation" | "Cameras" | "Overlays & Audio" | "System Controls";
  title: string;
  shortcut?: string;
  icon: React.ReactNode;
  run: () => void;
}

export const CommandPalette: React.FC = () => {
  const {
    isCommandPaletteOpen,
    setCommandPaletteOpen,
    toggleOverlay,
    toggleMute,
    isMuted,
    theme,
    setTheme,
    effectsQuality,
    setEffectsQuality,
    setActiveCameraId,
    devToolsEnabled,
  } = useSessionStore(
    useShallow((s) => ({
      isCommandPaletteOpen: s.isCommandPaletteOpen,
      setCommandPaletteOpen: s.setCommandPaletteOpen,
      toggleOverlay: s.toggleOverlay,
      toggleMute: s.toggleMute,
      isMuted: s.isMuted,
      theme: s.theme,
      setTheme: s.setTheme,
      effectsQuality: s.effectsQuality,
      setEffectsQuality: s.setEffectsQuality,
      setActiveCameraId: s.setActiveCameraId,
      devToolsEnabled: s.devToolsEnabled,
    }))
  );

  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const actions: CommandItem[] = useMemo(
    () => [
      // Navigation
      {
        id: "nav_wall",
        category: "Navigation",
        title: "Go to Live Wall",
        shortcut: "1",
        icon: <Monitor className="w-4 h-4 text-cyan-400" />,
        run: () => navigate("/"),
      },
      {
        id: "nav_map",
        category: "Navigation",
        title: "Go to Tactical Map",
        icon: <MapPin className="w-4 h-4 text-emerald-400" />,
        run: () => navigate("/map"),
      },
      ...(devToolsEnabled
        ? [
            {
              id: "nav_analyze",
              category: "Navigation" as const,
              title: "Go to Analyze (Studio)",
              icon: <Film className="w-4 h-4 text-cyan-400" />,
              run: () => navigate("/analyze"),
            },
          ]
        : []),
      {
        id: "nav_review",
        category: "Navigation",
        title: "Go to Incident Queue",
        icon: <AlertCircle className="w-4 h-4 text-rose-400" />,
        run: () => navigate("/incidents"),
      },
      {
        id: "nav_analytics",
        category: "Navigation",
        title: "Go to Traffic Intel (Analytics)",
        icon: <BarChart3 className="w-4 h-4 text-amber-400" />,
        run: () => navigate("/analytics"),
      },
      ...(devToolsEnabled
        ? [
            {
              id: "nav_compare",
              category: "Navigation" as const,
              title: "Go to A/B Comparison",
              icon: <GitCompare className="w-4 h-4 text-cyan-400" />,
              run: () => navigate("/compare"),
            },
          ]
        : []),
      {
        id: "nav_cameras",
        category: "Navigation",
        title: "Go to Cameras",
        icon: <Camera className="w-4 h-4 text-emerald-400" />,
        run: () => navigate("/cameras"),
      },
      ...(devToolsEnabled
        ? [
            {
              id: "nav_evaluation",
              category: "Navigation" as const,
              title: "Go to Model Evaluation",
              icon: <ClipboardCheck className="w-4 h-4 text-purple-400" />,
              run: () => navigate("/evaluation"),
            },
          ]
        : []),
      {
        id: "nav_settings",
        category: "Navigation",
        title: "Go to System Settings",
        icon: <Settings className="w-4 h-4 text-slate-300" />,
        run: () => navigate("/settings"),
      },

      // Cameras
      {
        id: "cam_1",
        category: "Cameras",
        title: "Switch to Camera 01 (North Intersection)",
        icon: <Camera className="w-4 h-4 text-cyan-400" />,
        run: () => {
          setActiveCameraId("cam_01");
          navigate("/camera/cam_01");
        },
      },
      {
        id: "cam_2",
        category: "Cameras",
        title: "Switch to Camera 02 (Highway Overhead)",
        icon: <Camera className="w-4 h-4 text-cyan-400" />,
        run: () => {
          setActiveCameraId("cam_02");
          navigate("/camera/cam_02");
        },
      },

      // Overlays & Audio
      {
        id: "toggle_mute",
        category: "Overlays & Audio",
        title: isMuted ? "Unmute Alarm Chime" : "Mute Alarm Chime",
        shortcut: "M",
        icon: isMuted ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-amber-400" />,
        run: () => toggleMute(),
      },
      {
        id: "toggle_trails",
        category: "Overlays & Audio",
        title: "Toggle Motion Trails Overlay",
        icon: <Eye className="w-4 h-4 text-cyan-400" />,
        run: () => toggleOverlay("showMotionTrails"),
      },
      {
        id: "toggle_ghosts",
        category: "Overlays & Audio",
        title: "Toggle Ghost Outlines Overlay",
        icon: <Eye className="w-4 h-4 text-cyan-400" />,
        run: () => toggleOverlay("showGhostOutlines"),
      },

      // System Controls
      {
        id: "toggle_fx",
        category: "System Controls",
        title: `Visual Effects Quality: ${effectsQuality.toUpperCase()} (Cycle)`,
        icon: <Sparkles className="w-4 h-4 text-cyan-400" />,
        run: () =>
          setEffectsQuality(effectsQuality === "high" ? "low" : effectsQuality === "low" ? "off" : "high"),
      },
      {
        id: "toggle_theme",
        category: "System Controls",
        title: `Switch Theme (Current: ${theme})`,
        icon: theme === "dark" ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-cyan-400" />,
        run: () => setTheme(theme === "dark" ? "light" : theme === "light" ? "high-contrast" : "dark"),
      },
    ],
    [devToolsEnabled, effectsQuality, isMuted, navigate, setActiveCameraId, setEffectsQuality, setTheme, theme, toggleMute, toggleOverlay]
  );

  const filtered = useMemo(
    () => actions.filter((a) => a.title.toLowerCase().includes(query.toLowerCase())),
    [actions, query]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen(!isCommandPaletteOpen);
      } else if (e.key === "Escape" && isCommandPaletteOpen) {
        setCommandPaletteOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCommandPaletteOpen, setCommandPaletteOpen]);

  if (!isCommandPaletteOpen) return null;

  return (
    <div
      onClick={() => setCommandPaletteOpen(false)}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-start justify-center pt-20 p-4 animate-fade-in font-sans"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-surface/95 dark:bg-slate-950/95 border border-[var(--border-prominent)] w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden backdrop-blur-2xl flex flex-col"
      >
        {/* Search Input Bar */}
        <div className="flex items-center px-4 py-3.5 border-b border-slate-800/80 bg-slate-900/40">
          <Search className="w-4 h-4 text-[var(--accent-primary)] mr-3 shrink-0" />
          <input
            autoFocus
            type="text"
            placeholder="Type a command or jump to screen... (Esc to close)"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIndex((i) => (i + 1) % Math.max(1, filtered.length));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIndex((i) => (i - 1 + filtered.length) % Math.max(1, filtered.length));
              } else if (e.key === "Enter" && filtered[selectedIndex]) {
                e.preventDefault();
                filtered[selectedIndex].run();
                setCommandPaletteOpen(false);
              }
            }}
            className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none font-mono"
          />
          <Kbd size="sm">ESC</Kbd>
        </div>

        {/* Action List */}
        <div className="max-h-96 overflow-y-auto p-2 space-y-1 custom-scrollbar">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 font-mono">No matching commands found.</div>
          ) : (
            filtered.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <div
                  key={item.id}
                  onClick={() => {
                    item.run();
                    setCommandPaletteOpen(false);
                  }}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`flex items-center justify-between px-3 py-2 rounded-xl cursor-pointer text-xs transition duration-150 ${
                    isSelected
                      ? "bg-cyan-500/15 text-cyan-200 border border-cyan-500/40 shadow-sm"
                      : "text-slate-300 hover:bg-slate-900/60 border border-transparent"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className={isSelected ? "text-[var(--accent-primary)]" : "text-slate-400"}>
                      {item.icon}
                    </span>
                    <span className="font-semibold">{item.title}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {item.shortcut && <Kbd size="sm">{item.shortcut}</Kbd>}
                    {isSelected && <span className="text-[10px] font-mono text-cyan-400 font-bold">↵ Select</span>}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer with key hints */}
        <div className="px-4 py-2 border-t border-slate-800/80 bg-slate-950/80 text-[10px] font-mono text-slate-500 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <Kbd size="sm">↑↓</Kbd> Navigate
            </span>
            <span className="flex items-center gap-1">
              <Kbd size="sm">↵</Kbd> Execute
            </span>
          </div>
          <span>Incident Command Node</span>
        </div>
      </div>
    </div>
  );
};
