import React, { useState, useEffect, useCallback } from "react";
import { api, getStoredApiToken, saveApiToken } from "../api/client";
import { SystemStatusResponse, NotificationSettingsResponse } from "../api/types";
import { SettingsSidebar } from "../components/SettingsSidebar";
import { useSessionStore } from "../store/useSessionStore";
import { GlassCard } from "../components/ui/GlassCard";
import { SectionHeader } from "../components/ui/SectionHeader";
import { StatusPill } from "../components/ui/StatusPill";
import { Button } from "../components/ui";
import {
  Settings,
  Key,
  Cpu,
  Bell,
  Send,
  Clock,
  Sparkles,
  Zap,
  Gauge,
  Eye,
  FlaskConical,
  RefreshCw,
} from "lucide-react";

export const SettingsView: React.FC = () => {
  const effectsQuality = useSessionStore((s) => s.effectsQuality);
  const setEffectsQuality = useSessionStore((s) => s.setEffectsQuality);
  const devToolsEnabled = useSessionStore((s) => s.devToolsEnabled);
  const setDevToolsEnabled = useSessionStore((s) => s.setDevToolsEnabled);
  const [systemStatus, setSystemStatus] = useState<SystemStatusResponse | null>(null);
  const [systemError, setSystemError] = useState<string | null>(null);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [warmingModels, setWarmingModels] = useState(false);
  const [warmupError, setWarmupError] = useState<string | null>(null);
  const [apiToken, setApiToken] = useState("");
  const [tokenSaved, setTokenSaved] = useState(false);
  const [notifSettings, setNotifSettings] = useState<NotificationSettingsResponse | null>(null);
  const [cooldown, setCooldown] = useState(60);
  const [testStatus, setTestStatus] = useState<Record<string, string>>({});

  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4;
  const prefersReduced =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const loadSettings = useCallback(async () => {
    setLoadingSettings(true);
    setSystemError(null);
    setNotificationError(null);
    const [systemResult, notificationResult] = await Promise.allSettled([
      api.getSystemStatus(),
      api.getNotificationSettings(),
    ]);

    if (systemResult.status === "fulfilled") {
      setSystemStatus(systemResult.value);
    } else {
      setSystemStatus(null);
      setSystemError(
        systemResult.reason instanceof Error
          ? systemResult.reason.message
          : "Could not load backend status."
      );
    }

    if (notificationResult.status === "fulfilled") {
      setNotifSettings(notificationResult.value);
      setCooldown(notificationResult.value?.cooldown_seconds ?? 60);
    } else {
      setNotifSettings(null);
      setNotificationError(
        notificationResult.reason instanceof Error
          ? notificationResult.reason.message
          : "Could not load notification settings."
      );
    }
    setLoadingSettings(false);
  }, []);

  useEffect(() => {
    loadSettings();
    try {
      setApiToken(getStoredApiToken() ?? "");
    } catch (error) {
      setTestStatus((prev) => ({
        ...prev,
        token: error instanceof Error ? error.message : "Browser storage is unavailable.",
      }));
    }
  }, [loadSettings]);

  const handleSaveCooldown = async () => {
    try {
      await api.updateNotificationSettings({ cooldown_seconds: cooldown });
      setTestStatus((prev) => ({ ...prev, cooldown: "Saved cooldown window!" }));
      setTimeout(() => setTestStatus((prev) => ({ ...prev, cooldown: "" })), 3000);
    } catch (e) {
      setTestStatus((prev) => ({
        ...prev,
        cooldown: `Could not save cooldown: ${e instanceof Error ? e.message : "Unknown error"}`,
      }));
    }
  };

  const handleSendTestAlert = async (channel: string) => {
    setTestStatus((prev) => ({ ...prev, [channel]: "Sending test alert..." }));
    try {
      const res = await api.sendTestNotification(channel);
      setTestStatus((prev) => ({ ...prev, [channel]: res.message || "Test alert enqueued!" }));
      setTimeout(() => setTestStatus((prev) => ({ ...prev, [channel]: "" })), 4000);
    } catch (e: any) {
      setTestStatus((prev) => ({ ...prev, [channel]: `Error: ${e.message || "Failed"}` }));
    }
  };

  const handleSaveToken = () => {
    try {
      saveApiToken(apiToken);
      setTestStatus((prev) => ({ ...prev, token: "" }));
      setTokenSaved(true);
      setTimeout(() => setTokenSaved(false), 3000);
    } catch (error) {
      setTestStatus((prev) => ({
        ...prev,
        token: error instanceof Error ? error.message : "Could not save token in this browser.",
      }));
    }
  };

  const handleWarmupModels = async () => {
    setWarmingModels(true);
    setWarmupError(null);
    try {
      await api.warmupModels();
      await loadSettings();
    } catch (error) {
      setWarmupError(error instanceof Error ? error.message : "Model initialization failed.");
      await loadSettings();
    } finally {
      setWarmingModels(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <GlassCard className="p-4 flex items-center justify-between" glowColor="cyan">
        <div>
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-cyan-400" />
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-100">
              System Configuration & Control Center Settings
            </h2>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Backend readiness, visual rendering preferences, notification channels, and pipeline parameters.
          </p>
        </div>
        <StatusPill
          status={
            loadingSettings
              ? "idle"
              : !systemStatus
              ? "warning"
              : systemStatus.inference_status === "ready"
              ? "online"
              : "warning"
          }
          label={
            loadingSettings
              ? "Checking backend"
              : !systemStatus
              ? "Backend unavailable"
              : `Backend online · Inference ${(systemStatus.inference_status ?? "not_initialized").replace(/_/g, " ")}`
          }
        />
      </GlassCard>

      {systemError && (
        <div role="alert" className="rounded-xl border border-amber-700 bg-amber-950/50 p-3 text-xs text-amber-200">
          <div className="flex items-center justify-between gap-3">
            <span>Could not load backend status: {systemError}</span>
            <button onClick={loadSettings} className="inline-flex shrink-0 items-center gap-1 underline">
              <RefreshCw className="h-3 w-3" /> Retry
            </button>
          </div>
        </div>
      )}

      <GlassCard className="p-4 flex flex-wrap items-center justify-between gap-3" glowColor="cyan">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-200">Inference models</h3>
          <p className="mt-1 text-[11px] text-slate-400">
            Status checks do not load models. Initialize them explicitly before starting a live session.
          </p>
          {warmupError && <p role="alert" className="mt-2 text-[11px] text-rose-300">{warmupError}</p>}
        </div>
        <Button
          variant="primary"
          onClick={handleWarmupModels}
          disabled={warmingModels || systemStatus?.inference_status === "ready"}
          className="inline-flex items-center gap-2"
        >
          <Cpu className="h-3.5 w-3.5" />
          {warmingModels
            ? "Initializing…"
            : systemStatus?.inference_status === "ready"
            ? "Models ready"
            : "Initialize models"}
        </Button>
      </GlassCard>

      {/* Visual Effects & GPU Rendering Budget */}
      <GlassCard className="p-5 space-y-4" glowColor="cyan">
        <SectionHeader
          title="Visual Effects & GPU Rendering Budget"
          subtitle="Strict performance budget controls: toggle 3D scene, ambient light mesh, and cursor spotlight to protect video throughput."
          icon={<Sparkles className="w-4 h-4 text-cyan-400" />}
          badge={`FX: ${effectsQuality.toUpperCase()}`}
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            onClick={() => setEffectsQuality("high")}
            className={`p-3.5 rounded-xl border text-left transition relative overflow-hidden ${
              effectsQuality === "high"
                ? "bg-cyan-950/40 border-cyan-500 shadow-[0_0_15px_rgba(6,182,212,0.3)] ring-1 ring-cyan-400"
                : "bg-slate-900/40 border-slate-800 hover:border-slate-700 hover:bg-slate-800/40"
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-bold text-xs uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> High (Cinematic)
              </span>
              {effectsQuality === "high" && (
                <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_6px_#06b6d4]" />
              )}
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              Interactive 3D low-poly traffic scene, dynamic ambient mesh blobs, pointer spotlight, and neon edge glow.
            </p>
          </button>

          <button
            onClick={() => setEffectsQuality("low")}
            className={`p-3.5 rounded-xl border text-left transition relative overflow-hidden ${
              effectsQuality === "low"
                ? "bg-amber-950/40 border-amber-500 shadow-[0_0_15px_rgba(245,158,11,0.3)] ring-1 ring-amber-400"
                : "bg-slate-900/40 border-slate-800 hover:border-slate-700 hover:bg-slate-800/40"
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-bold text-xs uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5" /> Low (Balanced)
              </span>
              {effectsQuality === "low" && (
                <span className="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_6px_#f59e0b]" />
              )}
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              2D schematic hero fallback, static ambient gradient, limited blur backdrops. Ideal for laptops.
            </p>
          </button>

          <button
            onClick={() => setEffectsQuality("off")}
            className={`p-3.5 rounded-xl border text-left transition relative overflow-hidden ${
              effectsQuality === "off"
                ? "bg-emerald-950/40 border-emerald-500 shadow-[0_0_15px_rgba(16,185,129,0.3)] ring-1 ring-emerald-400"
                : "bg-slate-900/40 border-slate-800 hover:border-slate-700 hover:bg-slate-800/40"
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-bold text-xs uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5" /> Off (Zero WebGL)
              </span>
              {effectsQuality === "off" && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#10b981]" />
              )}
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              Flat solid panels, zero 3D/canvas effects, no pointer spotlight. Minimal battery & CPU consumption.
            </p>
          </button>
        </div>

        {/* Telemetry and Hardware Environment */}
        <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 text-[11px] flex flex-wrap items-center justify-between gap-3 text-slate-400">
          <div className="flex items-center gap-2">
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            <span>Detected CPU Cores: <strong className="text-slate-200 font-mono">{cores}</strong></span>
          </div>
          <div className="flex items-center gap-2">
            <Eye className="w-3.5 h-3.5 text-amber-400" />
            <span>Reduced Motion Preference: <strong className="text-slate-200 font-mono">{prefersReduced ? "Active (Reduced)" : "Standard"}</strong></span>
          </div>
          <div className="text-slate-500 text-[10px] font-mono">
            Effects preferences control decorative motion, not video inference performance.
          </div>
        </div>
      </GlassCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Master Pipeline Parameters */}
        <div>
          <SettingsSidebar />
        </div>

        {/* Right: Evidence Retention & Security */}
        <div className="space-y-6">
          {/* Hardware Concurrency & Resource Status */}
          <GlassCard className="p-5 space-y-3 text-xs" glowColor="cyan">
            <SectionHeader
              title="Multi-Camera Concurrency & Load"
              icon={<Cpu className="w-4 h-4 text-emerald-400" />}
            />

            <div className="space-y-2 font-mono text-[11px] text-slate-300">
              <div className="flex justify-between py-1 border-b border-slate-800">
                <span className="text-slate-500">Active Sessions:</span>
                <span className="text-emerald-400 font-bold">
                  {systemStatus
                    ? `${systemStatus.active_sessions} / ${systemStatus.max_concurrent_sessions}`
                    : "Unavailable"}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800">
                <span className="text-slate-500">Inference Device:</span>
                <span className="uppercase">{systemStatus?.device || "unavailable"}</span>
              </div>
            </div>

            <div className="p-3 bg-slate-950/80 rounded-xl text-slate-400 text-[11px] space-y-1 border border-slate-800/80">
              <div className="font-bold text-slate-300">Hardware Contention Notice:</div>
              <p>
                {systemStatus
                  ? `The backend reports a limit of ${systemStatus.max_concurrent_sessions} concurrent camera sessions.`
                  : "The backend concurrency limit is unavailable until system status loads."}
              </p>
            </div>
          </GlassCard>

          <GlassCard className="p-5 space-y-3 text-xs" glowColor="cyan">
            <SectionHeader
              title="Evidence storage"
              subtitle="Retention and storage limits are managed by the deployment, not by this frontend."
              icon={<Cpu className="w-4 h-4 text-sky-400" />}
            />
            <p className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-[11px] text-slate-400">
              This frontend does not configure evidence retention. Confirm the deployment’s storage, backup, and retention policy before relying on automatic deletion.
            </p>
          </GlassCard>

          {/* Automated Incident Alert Dispatch Channels */}
          <GlassCard className="p-5 space-y-4 text-xs" glowColor="crimson">
            <div className="flex items-center justify-between">
              <h3 className="font-bold uppercase tracking-wider text-slate-200 flex items-center gap-2">
                <Bell className="w-4 h-4 text-rose-400" />
                <span>Automated Incident Alert Dispatch</span>
              </h3>
              <span className="font-mono text-[10px] text-slate-400 bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                Background Queue
              </span>
            </div>

            {/* Cooldown setting */}
            <div className="p-3 bg-slate-950/80 rounded-xl space-y-2 border border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-bold flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  <span>Per-Camera Cooldown Window</span>
                </span>
                <span className="font-mono text-emerald-400 font-bold">{cooldown}s</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Minimum delay between alerts from the same camera to prevent crash spam.
              </p>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min="10"
                  max="300"
                  step="5"
                  value={cooldown ?? 60}
                  onChange={(e) => setCooldown(parseInt(e.target.value, 10))}
                  className="flex-1 h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-rose-500"
                />
                <button
                  onClick={handleSaveCooldown}
                  className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-lg text-xs"
                >
                  Save Cooldown
                </button>
              </div>
              {testStatus.cooldown && (
                <div
                  role={testStatus.cooldown.startsWith("Could not") ? "alert" : "status"}
                  className={`text-[11px] font-bold ${
                    testStatus.cooldown.startsWith("Could not") ? "text-rose-300" : "text-emerald-400"
                  }`}
                >
                  {testStatus.cooldown.startsWith("Could not") ? "" : "✓ "}
                  {testStatus.cooldown}
                </div>
              )}
            </div>

            {/* Channels List */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Notification Channels & Test Triggers
              </div>
              {notificationError && (
                <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-amber-700 bg-amber-950/50 p-2 text-[11px] text-amber-200">
                  <span>Could not load notification settings: {notificationError}</span>
                  <button onClick={loadSettings} className="shrink-0 underline">Retry</button>
                </div>
              )}

              {[
                {
                  id: "telegram",
                  name: "Telegram Bot",
                  envHelp: "TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID",
                },
                {
                  id: "slack",
                  name: "Slack Webhook",
                  envHelp: "SLACK_WEBHOOK_URL",
                },
                {
                  id: "webhook",
                  name: "Generic JSON Webhook",
                  envHelp: "GENERIC_WEBHOOK_URL & GENERIC_WEBHOOK_SECRET",
                },
                {
                  id: "email",
                  name: "SMTP Email",
                  envHelp: "SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_TO",
                },
              ].map((ch) => {
                const info = notifSettings?.channels?.[ch.id];
                const isConfigured = info?.configured;
                const statusMsg = testStatus[ch.id];

                return (
                  <div
                    key={ch.id}
                    className="p-3 bg-slate-950/80 rounded-xl border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-200">{ch.name}</span>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                            isConfigured
                              ? "bg-emerald-950/80 text-emerald-300 border-emerald-800"
                              : "bg-slate-800 text-slate-400 border-slate-700"
                          }`}
                        >
                          {!notifSettings ? "Status unavailable" : isConfigured ? "Configured" : "Not configured"}
                        </span>
                      </div>
                      <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                        Env: {ch.envHelp}
                      </p>
                      {statusMsg && (
                        <p className="text-[11px] font-semibold text-rose-300 mt-1">
                          {statusMsg}
                        </p>
                      )}
                    </div>

                    <button
                      onClick={() => handleSendTestAlert(ch.id)}
                      className="flex items-center gap-1.5 px-3 py-1 bg-slate-800 hover:bg-slate-700 active:bg-slate-650 text-slate-200 font-semibold rounded-lg text-xs transition"
                    >
                      <Send className="w-3 h-3 text-rose-400" />
                      <span>Send Test Alert</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </GlassCard>

          {/* Security & Optional Bearer Token */}
          <GlassCard className="p-5 space-y-3 text-xs" glowColor="cyan">
            <SectionHeader
              title="API Authorization Bearer Token"
              icon={<Key className="w-4 h-4 text-amber-400" />}
            />

            <div className="space-y-2">
              <p className="text-[11px] text-slate-400">
                If the backend is launched with <code className="text-amber-300">API_TOKEN</code> configured, enter your bearer token here. It is stored for this browser session only; script injection could still access it.
              </p>

              <div className="flex items-center gap-2">
                <input
                  type="password"
                  placeholder="Enter API Bearer Token..."
                  value={apiToken || ""}
                  onChange={(e) => setApiToken(e.target.value)}
                  className="flex-1 bg-slate-800/80 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 font-mono"
                />
                <Button
                  onClick={handleSaveToken}
                  variant="primary"
                  size="sm"
                >
                  Save Token
                </Button>
              </div>

              {tokenSaved && (
                <div className="text-[11px] text-emerald-400 font-bold">
                  ✓ Token saved for this browser session
                </div>
              )}
              {testStatus.token && (
                <p role="alert" className="text-[11px] text-rose-300">{testStatus.token}</p>
              )}
            </div>
          </GlassCard>

          {/* Advanced: Developer Tools Switch */}
          <GlassCard className="p-5 space-y-3 text-xs" glowColor="cyan">
            <div className="flex items-center justify-between">
              <SectionHeader
                title="Advanced: Developer Tools (Lab)"
                icon={<FlaskConical className="w-4 h-4 text-purple-400" />}
              />
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider border ${
                  devToolsEnabled
                    ? "bg-purple-950/80 text-purple-300 border-purple-700 shadow-[0_0_8px_rgba(168,85,247,0.3)]"
                    : "bg-slate-900 text-slate-400 border-slate-700"
                }`}
              >
                {devToolsEnabled ? "ENABLED" : "DISABLED"}
              </span>
            </div>

            <div className="space-y-3">
              <p className="text-[11px] text-slate-400 leading-relaxed font-sans">
                Controls visibility of engineering and evaluation tools: <strong>Analyze Studio (video drag-and-drop)</strong>, <strong>A/B Model Comparison</strong>, and the <strong>Automated Benchmark Evaluation Suite</strong>.
              </p>
              <div className="p-2.5 bg-slate-950/60 rounded-xl border border-slate-800 text-[11px] font-mono text-slate-400 space-y-1">
                <div>• Default: <span className="text-slate-200">OFF in production builds, ON in development</span>.</div>
                <div>• Override via env: <code className="text-cyan-300">VITE_ENABLE_DEV_TOOLS="true"</code></div>
                <div>• Direct URL deep links work even when disabled, showing a helper banner.</div>
              </div>

              <div className="pt-1 flex items-center justify-between">
                <span className="font-semibold text-slate-200">Show Developer Tools in Command Palette</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={devToolsEnabled}
                  onClick={() => setDevToolsEnabled(!devToolsEnabled)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    devToolsEnabled ? "bg-purple-600 shadow-[0_0_12px_rgba(168,85,247,0.5)]" : "bg-slate-800 border-slate-700"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                      devToolsEnabled ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            </div>
          </GlassCard>
        </div>
      </div>
    </div>
  );
};
