import React, { useEffect } from "react";
import { useSessionStore } from "../store/useSessionStore";
import { useShallow } from "zustand/react/shallow";
import { Keyboard, X } from "lucide-react";
import { Kbd } from "./ui/Kbd";

interface ShortcutGroup {
  category: string;
  items: Array<{ key: string; desc: string }>;
}

export const KeyboardHelpModal: React.FC = () => {
  const { isKeyboardHelpOpen, setKeyboardHelpOpen } = useSessionStore(
    useShallow((s) => ({
      isKeyboardHelpOpen: s.isKeyboardHelpOpen,
      setKeyboardHelpOpen: s.setKeyboardHelpOpen,
    }))
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "?" && !e.metaKey && !e.ctrlKey) {
        const active = document.activeElement;
        if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) return;
        setKeyboardHelpOpen(!isKeyboardHelpOpen);
      } else if (e.key === "Escape" && isKeyboardHelpOpen) {
        setKeyboardHelpOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isKeyboardHelpOpen, setKeyboardHelpOpen]);

  if (!isKeyboardHelpOpen) return null;

  const groups: ShortcutGroup[] = [
    {
      category: "Global & Navigation",
      items: [
        { key: "⌘/Ctrl + K", desc: "Open Command Palette search" },
        { key: "?", desc: "Toggle this Keyboard Shortcuts cheat sheet" },
        { key: "M", desc: "Toggle audible alarm chime mute state" },
        { key: "Esc", desc: "Dismiss open drawers / modals / overlays" },
      ],
    },
    {
      category: "Live Wall & Cameras",
      items: [
        { key: "1 / 2 / 4", desc: "Switch Wall layout (Single, Dual, Quad)" },
        { key: "← / →", desc: "Navigate selected camera tile" },
        { key: "Enter", desc: "Isolate selected camera into Focus View" },
      ],
    },
    {
      category: "Incident Queue Triage",
      items: [
        { key: "J / K", desc: "Navigate Up / Down through queue" },
        { key: "T", desc: "Mark selected incident as True Accident" },
        { key: "F", desc: "Mark selected incident as False Alarm" },
        { key: "Enter", desc: "Open incident evidence dossier" },
      ],
    },
    {
      category: "Video Scrubber & Player",
      items: [
        { key: "Space", desc: "Play / Pause active video feed" },
        { key: "← / →", desc: "Step 1 frame backward / forward" },
        { key: "J / L", desc: "Reverse / Fast-forward playback" },
      ],
    },
  ];

  return (
    <div
      onClick={() => setKeyboardHelpOpen(false)}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in font-sans"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-surface/95 dark:bg-slate-950/95 border border-[var(--border-prominent)] w-full max-w-lg rounded-2xl shadow-2xl p-6 overflow-hidden backdrop-blur-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800/80 pb-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-cyan-950 text-[var(--accent-primary)] border border-cyan-800/50">
              <Keyboard className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold font-display uppercase tracking-wider text-slate-100">
                Operator Keyboard Shortcuts
              </h3>
              <p className="text-[11px] font-mono text-slate-400">High-velocity command console keybindings</p>
            </div>
          </div>
          <button
            onClick={() => setKeyboardHelpOpen(false)}
            className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1 custom-scrollbar">
          {groups.map((group) => (
            <div key={group.category} className="space-y-1.5">
              <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--accent-primary)]">
                {group.category}
              </div>
              <div className="space-y-1 bg-slate-900/60 dark:bg-slate-900/40 rounded-xl p-2.5 border border-slate-800/60">
                {group.items.map((sc) => (
                  <div
                    key={sc.key}
                    className="flex items-center justify-between text-xs py-1 px-1.5 hover:bg-slate-800/40 rounded-lg transition"
                  >
                    <span className="text-slate-300 font-sans">{sc.desc}</span>
                    <Kbd size="sm">{sc.key}</Kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
